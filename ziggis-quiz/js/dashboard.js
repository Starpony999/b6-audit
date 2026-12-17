// Dashboard numbers (pure). Same code runs in demo mode and live mode.
import { addDays } from "./util.js";

export function rosterForStore(roster, store) {
  return (roster || []).filter(p => p.active !== false && (store === "ALL" || p.store === store || p.store === "BOTH"));
}

/** Who finished on a date. One row per active barista (best attempt that day). */
export function dailyCompletion(attempts, roster, store, date) {
  // A barista on both rosters counts as done no matter which store they quizzed at.
  const day = (attempts || []).filter(a => a.date === date);
  const rows = rosterForStore(roster, store).map(p => {
    const mine = day.filter(a => a.barista_id === p.id).sort((a, b) => String(a.completed_at).localeCompare(String(b.completed_at)));
    const a = mine[0];
    return { barista_id: p.id, name: p.name, store: p.store, done: !!a,
      score: a ? a.first_pass_correct + "/" + a.total : "", first_pass_correct: a ? a.first_pass_correct : null, total: a ? a.total : null,
      mastered: a ? !!a.mastered : false, rounds: a ? a.rounds : null, duration_sec: a ? a.duration_sec : null,
      completed_at: a ? a.completed_at : null, quiz_store: a ? a.store : null };
  });
  rows.sort((x, y) => (x.done === y.done ? x.name.localeCompare(y.name) : x.done ? 1 : -1));
  const done = rows.filter(r => r.done).length;
  return { rows, done, total: rows.length, pct: rows.length ? Math.round(100 * done / rows.length) : 0 };
}

function inWindow(a, store, today, days) {
  return (store === "ALL" || a.store === store) && a.date <= today && a.date > addDays(today, -days);
}

/** Most-missed questions (first-try misses / times asked) in the last N days. */
export function mostMissed(attempts, bank, store, today, days = 7, limit = 15) {
  const byId = Object.fromEntries((bank || []).map(q => [q.id, q]));
  const tally = {};
  for (const a of attempts || []) {
    if (!inWindow(a, store, today, days)) continue;
    const missed = new Set(a.missed_ids || []);
    for (const id of a.question_ids || []) {
      const t = tally[id] || (tally[id] = { id, asked: 0, missed: 0, baristas: new Set() });
      t.asked++; if (missed.has(id)) { t.missed++; t.baristas.add(a.barista_name || a.barista_id); }
    }
  }
  return Object.values(tally).filter(t => t.missed > 0)
    .map(t => ({ id: t.id, drink: byId[t.id] ? byId[t.id].drink : "(removed)", prompt: byId[t.id] ? byId[t.id].prompt : t.id,
      asked: t.asked, missed: t.missed, rate: Math.round(100 * t.missed / t.asked), baristas: [...t.baristas] }))
    .sort((a, b) => b.missed - a.missed || b.rate - a.rate).slice(0, limit);
}

/** Drinks to spot-check on bar, and baristas to watch. */
export function spotChecks(attempts, bank, store, today, days = 7) {
  const byId = Object.fromEntries((bank || []).map(q => [q.id, q]));
  const drinks = {}, people = {};
  for (const a of attempts || []) {
    if (!inWindow(a, store, today, days)) continue;
    const p = people[a.barista_id] || (people[a.barista_id] = { barista_id: a.barista_id, name: a.barista_name, store: a.store, quizzes: 0, correct: 0, total: 0, missedDrinks: {} });
    p.quizzes++; p.correct += a.first_pass_correct; p.total += a.total;
    for (const id of a.missed_ids || []) {
      const d = byId[id] ? byId[id].drink : "(removed)";
      drinks[d] = (drinks[d] || 0) + 1;
      p.missedDrinks[d] = (p.missedDrinks[d] || 0) + 1;
    }
  }
  const drinkList = Object.entries(drinks).map(([drink, misses]) => ({ drink, misses })).sort((a, b) => b.misses - a.misses).slice(0, 8);
  const baristaList = Object.values(people).map(p => ({ barista_id: p.barista_id, name: p.name, store: p.store, quizzes: p.quizzes,
    avgPct: p.total ? Math.round(100 * p.correct / p.total) : 0,
    topMisses: Object.entries(p.missedDrinks).sort((a, b) => b[1] - a[1]).slice(0, 3).map(e => e[0]) }))
    .filter(p => p.avgPct < 90).sort((a, b) => a.avgPct - b.avgPct).slice(0, 8);
  return { drinks: drinkList, baristas: baristaList };
}
