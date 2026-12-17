// Mastery quiz engine: first pass, then retry rounds of ONLY the missed questions until 100%.
import { shuffle } from "./util.js";

export function displayQuestion(q, rng = Math.random) {
  const order = shuffle(q.choices.map((_, i) => i), rng);
  return { id: q.id, drink: q.drink, category: q.category, prompt: q.prompt,
    choices: order.map(i => q.choices[i]), answer_index: order.indexOf(Number(q.answer_index)), explanation: q.explanation, source_ref: q.source_ref || "" };
}

export function createSession({ questions, store, baristaId, baristaName, date, rng = Math.random, now = Date.now() }) {
  if (!questions || !questions.length) throw new Error("No questions for this quiz.");
  return {
    store, baristaId, baristaName, date, startedAt: now, completedAt: null,
    byId: Object.fromEntries(questions.map(q => [q.id, q])),
    questionIds: questions.map(q => q.id),
    round: 1, queue: questions.map(q => q.id), pos: 0, missedThisRound: [],
    results: Object.fromEntries(questions.map(q => [q.id, { firstCorrect: null, attempts: 0, mastered: false }])),
    current: displayQuestion(questions[0], rng), answered: null, done: false, rng
  };
}

export function currentQuestion(s) { return s.done ? null : s.current; }

/** Record an answer for the shown question. Returns feedback; call next() to move on. */
export function answer(s, choiceIndex) {
  if (s.done) throw new Error("Quiz already finished.");
  if (s.answered) return s.answered;
  const d = s.current, r = s.results[d.id];
  const correct = Number(choiceIndex) === d.answer_index;
  r.attempts += 1;
  if (r.firstCorrect === null) r.firstCorrect = correct;
  if (correct) r.mastered = true; else s.missedThisRound.push(d.id);
  s.answered = { correct, chosen: Number(choiceIndex), correctIndex: d.answer_index, correctText: d.choices[d.answer_index], explanation: d.explanation };
  return s.answered;
}

/** Move to the next question, start a retry round of misses, or finish. */
export function next(s, now = Date.now()) {
  if (!s.answered) throw new Error("Answer the question first.");
  s.answered = null;
  s.pos += 1;
  if (s.pos >= s.queue.length) {
    if (s.missedThisRound.length) {
      s.round += 1;
      s.queue = shuffle(s.missedThisRound, s.rng);
      s.missedThisRound = [];
      s.pos = 0;
    } else {
      s.done = true; s.completedAt = now; s.current = null;
      return { done: true };
    }
  }
  s.current = displayQuestion(s.byId[s.queue[s.pos]], s.rng);
  return { done: false, round: s.round, newRound: s.pos === 0 && s.round > 1 };
}

export function progress(s) {
  return { round: s.round, index: s.pos + 1, of: s.queue.length, isRetry: s.round > 1 };
}

export function stats(s) {
  const ids = s.questionIds;
  const firstPassCorrect = ids.filter(id => s.results[id].firstCorrect === true).length;
  const mastered = ids.filter(id => s.results[id].mastered).length;
  return {
    total: ids.length, firstPassCorrect, firstPassPct: Math.round(100 * firstPassCorrect / ids.length),
    mastered, masteredAll: mastered === ids.length && s.done, rounds: s.round,
    missedIds: ids.filter(id => s.results[id].firstCorrect === false),
    durationSec: s.completedAt ? Math.round((s.completedAt - s.startedAt) / 1000) : null
  };
}

/** The record saved to the Attempts log. */
export function toAttempt(s) {
  const st = stats(s);
  return {
    id: s.store + "-" + s.baristaId + "-" + s.date + "-" + s.startedAt,
    date: s.date, store: s.store, barista_id: s.baristaId, barista_name: s.baristaName,
    first_pass_correct: st.firstPassCorrect, total: st.total, mastered: st.masteredAll, rounds: st.rounds,
    duration_sec: st.durationSec, started_at: new Date(s.startedAt).toISOString(),
    completed_at: s.completedAt ? new Date(s.completedAt).toISOString() : null,
    question_ids: s.questionIds.slice(), missed_ids: st.missedIds
  };
}
