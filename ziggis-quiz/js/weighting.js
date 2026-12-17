// Smart weighting engine for the daily quiz. Pure functions only.
import { daysBetween, seededRng } from "./util.js";

export const DEFAULTS = {
  questionsPerQuiz: 10,
  preLaunchDays: 7,       // ramp window before a seasonal start_date
  seasonalBoost: 2.5,     // multiplier while a seasonal drink is live
  missBoost: 4,           // extra weight per recent miss (before decay)
  missMaxCount: 3,        // misses beyond this don't add more
  missDecayDays: 30,      // a miss fades to nothing after this many days
  masteredAfter: 2,       // first-try correct answers after a miss that clear the boost
  repeatPenalty: 0.1,     // weight multiplier for yesterday's questions (when not excluded)
  maxPerCategory: 3,      // category variety cap in a 10-question quiz
  maxPerDrink: 2,
  simpleBuildFloor: 0.2
};

/**
 * Seasonal / LTO factor.
 * - core (no dates): 1
 * - past end_date: 0 (excluded automatically)
 * - before the pre-launch window: 0 (not on menu yet)
 * - inside the pre-launch window: ramps linearly from 1 up toward seasonal_boost
 * - between start_date and end_date: seasonal_boost
 */
export function seasonalFactor(q, today, opts = DEFAULTS) {
  const start = q.start_date || null, end = q.end_date || null;
  if (end && daysBetween(end, today) > 0) return 0;
  const isSeasonal = q.menu_type === "seasonal" || !!start || !!end;
  if (!isSeasonal) return 1;
  const boost = Number(q.seasonal_boost) > 1 ? Number(q.seasonal_boost) : opts.seasonalBoost;
  if (start) {
    const until = daysBetween(today, start); // days until launch
    if (until > 0) {
      const win = q.pre_launch_days == null || q.pre_launch_days === "" ? opts.preLaunchDays : Number(q.pre_launch_days);
      if (!(win > 0) || until > win) return 0;
      return 1 + (boost - 1) * ((win - until + 1) / (win + 1));
    }
  }
  return boost;
}

export function salesFactor(q, opts = DEFAULTS) {
  const w = Number(q.sales_weight);
  if (!isFinite(w) || w <= 0) return 1;
  return Math.max(opts.simpleBuildFloor, w);
}

/**
 * Personal history per question, from this barista's past attempts (oldest first or any order).
 * Each attempt: { date, question_ids: [...], missed_ids: [...] }  (missed = wrong on the first try)
 * Returns { byQuestion: { [id]: { missCount, lastMiss, correctSince } }, lastQuizIds: Set, lastQuizDate }
 */
export function buildHistory(attempts, today) {
  const sorted = (attempts || []).filter(a => a && a.date && (!today || a.date < today || a.date === today))
    .slice().sort((a, b) => (a.date + (a.completed_at || "")).localeCompare(b.date + (b.completed_at || "")));
  const byQuestion = {};
  let lastQuizIds = new Set(), lastQuizDate = null;
  for (const a of sorted) {
    const missed = new Set(a.missed_ids || []);
    for (const id of a.question_ids || []) {
      const h = byQuestion[id] || (byQuestion[id] = { missCount: 0, lastMiss: null, correctSince: 0 });
      if (missed.has(id)) { h.missCount += 1; h.lastMiss = a.date; h.correctSince = 0; }
      else if (h.lastMiss) h.correctSince += 1;
    }
    if (!today || a.date < today) { lastQuizIds = new Set(a.question_ids || []); lastQuizDate = a.date; }
  }
  return { byQuestion, lastQuizIds, lastQuizDate };
}

/** Spaced-repetition factor: recent misses are boosted until answered right twice. */
export function missFactor(q, history, today, opts = DEFAULTS) {
  const h = history && history.byQuestion && history.byQuestion[q.id];
  if (!h || !h.lastMiss || h.missCount === 0) return 1;
  if (h.correctSince >= opts.masteredAfter) return 1;
  const age = Math.max(0, daysBetween(h.lastMiss, today));
  if (age >= opts.missDecayDays) return 1;
  const decay = 1 - age / opts.missDecayDays;
  const count = Math.min(h.missCount, opts.missMaxCount);
  return (1 + opts.missBoost * count * decay) / (1 + h.correctSince);
}

/** Is a GM boost live for this store today? */
export function boostIsActive(b, store, today) {
  if (!b || b.cleared) return false;
  const s = String(b.store || "").toUpperCase();
  if (!(s === "BOTH" || s === store)) return false;
  if (b.expires && daysBetween(b.expires, today) > 0) return false;
  if (b.starts && daysBetween(today, b.starts) > 0) return false;
  return true;
}

export function boostMatches(b, q) {
  if (b.target_type === "question") return b.target === q.id;
  return String(b.target || "").trim().toLowerCase() === String(q.drink || "").trim().toLowerCase();
}

/** Store-specific GM boost factor (largest matching active boost wins). */
export function boostFactor(q, boosts, store, today) {
  let f = 1;
  for (const b of boosts || []) {
    if (boostIsActive(b, store, today) && boostMatches(b, q)) f = Math.max(f, Number(b.multiplier) || 1);
  }
  return f;
}

export function questionWeight(q, ctx, opts = DEFAULTS) {
  if (!q || q.active === false) return 0;
  const sf = seasonalFactor(q, ctx.today, opts);
  if (sf === 0) return 0;
  return salesFactor(q, opts) * sf * missFactor(q, ctx.history, ctx.today, opts) * boostFactor(q, ctx.boosts, ctx.store, ctx.today);
}

/** All eligible questions with their weight and the parts that made it (for the dashboard). */
export function explainWeights(bank, ctx, opts = DEFAULTS) {
  return bank.map(q => ({
    id: q.id, drink: q.drink, category: q.category,
    sales: salesFactor(q, opts), seasonal: seasonalFactor(q, ctx.today, opts),
    miss: missFactor(q, ctx.history, ctx.today, opts), boost: boostFactor(q, ctx.boosts, ctx.store, ctx.today),
    weight: questionWeight(q, ctx, opts)
  }));
}

/**
 * Pick the day's questions. ctx = { today, store, boosts, history, seed }
 * Weighted sampling without replacement, with category/drink variety caps, and
 * yesterday's questions excluded whenever enough other questions are eligible.
 */
export function pickQuestions(bank, ctx, n = DEFAULTS.questionsPerQuiz, opts = DEFAULTS) {
  const rng = ctx.rng || seededRng(ctx.seed || (ctx.store + "|" + ctx.today));
  const last = (ctx.history && ctx.history.lastQuizIds) || new Set();
  let pool = bank.map(q => ({ q, w: questionWeight(q, ctx, opts) })).filter(x => x.w > 0);
  const fresh = pool.filter(x => !last.has(x.q.id));
  if (fresh.length >= n * 3) pool = fresh;
  else pool = pool.map(x => last.has(x.q.id) ? { q: x.q, w: x.w * opts.repeatPenalty } : x);

  const picked = [], perCat = {}, perDrink = {};
  const capFor = (relaxed) => ({ cat: relaxed ? Infinity : opts.maxPerCategory, drink: relaxed ? Infinity : opts.maxPerDrink });
  for (const relaxed of [false, true]) {
    const cap = capFor(relaxed);
    while (picked.length < n) {
      const cands = pool.filter(x => !picked.includes(x.q) && (perCat[x.q.category] || 0) < cap.cat && (perDrink[x.q.drink] || 0) < cap.drink);
      if (!cands.length) break;
      const total = cands.reduce((s, x) => s + x.w, 0);
      let r = rng() * total, chosen = cands[cands.length - 1];
      for (const x of cands) { r -= x.w; if (r <= 0) { chosen = x; break; } }
      picked.push(chosen.q);
      perCat[chosen.q.category] = (perCat[chosen.q.category] || 0) + 1;
      perDrink[chosen.q.drink] = (perDrink[chosen.q.drink] || 0) + 1;
    }
    if (picked.length >= n) break;
  }
  return picked;
}
