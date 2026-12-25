// Drink Quiz rules with no page code, so tests can run them directly.
// Picking, seasonal dates, and the redo rounds come from ziggis-quiz/js.
// The questions come from ziggis-quiz/data/questions.json and nowhere else.

import { mostMissed } from "../ziggis-quiz/js/dashboard.js";
import { displayQuestion, stats } from "../ziggis-quiz/js/quiz-engine.js";
import { addDays, centralDate, seededRng, shuffle } from "../ziggis-quiz/js/util.js";
import { buildHistory, pickQuestions, seasonalFactor } from "../ziggis-quiz/js/weighting.js";

export const QUICK_COUNT = 10;
// A full quiz can be ended early and still count once this many are answered.
export const EARLY_FINISH_MIN = 10;

export const MODE_LABELS = {
  quick: "Quick 10",
  category: "Category practice",
  seasonal: "Seasonal drinks",
  full: "Full quiz",
};

function isSeasonal(question) {
  return question.menu_type === "seasonal" || !!question.start_date || !!question.end_date;
}

/** Questions that can be asked today: active, and not outside their season. */
export function liveQuestions(bank, today) {
  return (bank || []).filter((q) => q.active !== false && seasonalFactor(q, today) > 0);
}

export function seasonalQuestions(bank, today) {
  return liveQuestions(bank, today).filter(isSeasonal);
}

export function liveCategories(bank, today) {
  const counts = {};
  liveQuestions(bank, today).forEach((q) => { counts[q.category] = (counts[q.category] || 0) + 1; });
  return Object.keys(counts).sort().map((name) => ({ name, count: counts[name] }));
}

/** Saved attempts in the shape the weighting and dashboard code reads. */
export function engineAttempts(attempts) {
  return (attempts || []).map((a) => ({
    date: centralDate(new Date(a.completedAt)),
    completed_at: a.completedAt,
    store: a.store,
    barista_id: a.userId,
    barista_name: a.userName,
    first_pass_correct: a.score,
    total: a.total,
    question_ids: a.questionIds || [],
    missed_ids: a.missedIds || [],
  }));
}

export function buildQuiz(bank, opts) {
  const today = opts.today;
  const seed = String(opts.seed);
  if (opts.mode === "full") return shuffle(liveQuestions(bank, today), seededRng(seed));
  if (opts.mode === "seasonal") return shuffle(seasonalQuestions(bank, today), seededRng(seed));
  const pool = opts.mode === "category" ? bank.filter((q) => q.category === opts.category) : bank;
  const history = buildHistory(engineAttempts(opts.attempts), today);
  return pickQuestions(pool, { today, store: opts.store, boosts: [], history, seed }, QUICK_COUNT);
}

export function answeredCount(session) {
  return session.questionIds.filter((id) => session.results[id].firstCorrect !== null).length;
}

/** Ends the first round now and scores only what was answered. */
export function finishEarly(session) {
  session.questionIds = session.questionIds.filter((id) => session.results[id].firstCorrect !== null);
  const missed = session.questionIds.filter((id) => session.results[id].firstCorrect === false);
  session.answered = null;
  session.missedThisRound = [];
  session.pos = 0;
  session.round = 2;
  session.queue = shuffle(missed, session.rng);
  session.done = missed.length === 0;
  session.current = missed.length ? displayQuestion(session.byId[session.queue[0]], session.rng) : null;
}

/** What gets saved once every question is right. The score is the first try, never the redo. */
export function attemptPayload(session, info) {
  return {
    id: info.id,
    store: info.store || "",
    mode: info.mode,
    category: info.mode === "category" ? info.category : "",
    questionIds: session.questionIds.slice(),
    missedIds: stats(session).missedIds,
    mastered: stats(session).masteredAll,
  };
}

function percent(part, whole) {
  return whole ? Math.round((100 * part) / whole) : 0;
}

/** Team numbers for one store or all of them ("ALL"), over the last N days. */
export function teamReport(team, bank, filter) {
  const store = filter.store || "ALL";
  const from = addDays(filter.today, -filter.days);
  const inStore = (code) => store === "ALL" || code === store;
  const attempts = team.attempts.filter((a) => {
    const day = centralDate(new Date(a.completedAt));
    return inStore(a.store) && day > from && day <= filter.today;
  }).sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt)));
  const people = team.roster.filter((p) => p.stores.some(inStore)).map((p) => {
    const mine = attempts.filter((a) => a.userId === p.userId);
    return {
      userId: p.userId,
      name: p.name,
      stores: p.stores,
      count: mine.length,
      best: mine.length ? Math.max(...mine.map((a) => a.pct)) : null,
      passed: mine.some((a) => a.passed),
      last: mine.length ? mine[0].completedAt : "",
    };
  }).sort((a, b) => (a.count ? 1 : 0) - (b.count ? 1 : 0) || a.name.localeCompare(b.name));

  const byId = Object.fromEntries((bank || []).map((q) => [q.id, q]));
  const categories = {};
  attempts.forEach((a) => {
    const missed = new Set(a.missedIds);
    a.questionIds.forEach((id) => {
      if (!byId[id]) return;
      const row = categories[byId[id].category] || (categories[byId[id].category] = { asked: 0, missed: 0 });
      row.asked += 1;
      if (missed.has(id)) row.missed += 1;
    });
  });
  const took = people.filter((p) => p.count).length;
  return {
    people,
    attempts,
    took,
    completionPct: percent(took, people.length),
    perfectPct: percent(attempts.filter((a) => a.pct === 100).length, attempts.length),
    averagePct: percent(attempts.reduce((sum, a) => sum + a.score, 0), attempts.reduce((sum, a) => sum + a.total, 0)),
    missedQuestions: mostMissed(engineAttempts(attempts), bank, store, filter.today, filter.days, 5),
    missedCategories: Object.keys(categories).filter((name) => categories[name].missed).map((name) => ({
      name, asked: categories[name].asked, missed: categories[name].missed, rate: percent(categories[name].missed, categories[name].asked),
    })).sort((a, b) => b.rate - a.rate || b.missed - a.missed),
  };
}
