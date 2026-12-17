import test from "node:test";
import assert from "node:assert/strict";
import { createSession, answer, next, progress, stats, toAttempt, displayQuestion } from "../ziggis-quiz/js/quiz-engine.js";
import { seededRng } from "../ziggis-quiz/js/util.js";

const qs = Array.from({ length: 10 }, (_, i) => ({ id: "q" + i, drink: "D", category: "Shots", prompt: "P" + i, choices: ["a" + i, "b" + i, "c" + i, "d" + i], answer_index: i % 4, explanation: "E" + i }));
const right = s => s.current.answer_index;
const wrong = s => (s.current.answer_index + 1) % 4;
const mk = () => createSession({ questions: qs, store: "WZ", baristaId: "jo", baristaName: "Jo", date: "2026-12-17", rng: seededRng(1), now: 1000 });

test("display shuffles choices but keeps the right answer pointing at the right text", () => {
  for (let s = 0; s < 30; s++) {
    const d = displayQuestion(qs[3], seededRng(s));
    assert.equal(d.choices[d.answer_index], qs[3].choices[qs[3].answer_index]);
    assert.deepEqual([...d.choices].sort(), [...qs[3].choices].sort());
  }
});

test("perfect run: 10 questions, one round, 10/10", () => {
  const s = mk();
  for (let i = 0; i < 10; i++) { assert.equal(progress(s).index, i + 1); assert.ok(answer(s, right(s)).correct); next(s, 61000); }
  assert.ok(s.done);
  const st = stats(s);
  assert.equal(st.firstPassCorrect, 10); assert.equal(st.mastered, 10); assert.equal(st.rounds, 1); assert.ok(st.masteredAll);
  assert.equal(st.durationSec, 60);
});

test("wrong answers show the right answer + explanation right away", () => {
  const s = mk();
  const correctText = s.current.choices[s.current.answer_index];
  const r = answer(s, wrong(s));
  assert.equal(r.correct, false); assert.equal(r.correctText, correctText); assert.equal(r.explanation, "E0");
  assert.deepEqual(answer(s, right(s)), r, "can't change an answer once given");
});

test("retry rounds contain ONLY missed questions, until 100% mastered", () => {
  const s = mk();
  const missFirst = new Set(["q2", "q5"]);
  for (let i = 0; i < 10; i++) { answer(s, missFirst.has(s.current.id) ? wrong(s) : right(s)); next(s); }
  assert.equal(s.done, false);
  assert.equal(s.round, 2);
  assert.deepEqual([...s.queue].sort(), ["q2", "q5"]);
  assert.equal(progress(s).of, 2); assert.ok(progress(s).isRetry);
  // miss q5 again in round 2
  for (let i = 0; i < 2; i++) { answer(s, s.current.id === "q5" ? wrong(s) : right(s)); next(s); }
  assert.equal(s.round, 3);
  assert.deepEqual(s.queue, ["q5"]);
  answer(s, right(s)); const r = next(s);
  assert.ok(r.done && s.done);
  const st = stats(s);
  assert.equal(st.firstPassCorrect, 8, "first pass stays 8/10");
  assert.equal(st.mastered, 10);
  assert.equal(st.rounds, 3);
  assert.deepEqual(st.missedIds.sort(), ["q2", "q5"]);
  assert.equal(s.results.q5.attempts, 3);
});

test("attempt record has what the dashboard needs", () => {
  const s = mk();
  for (let i = 0; i < 10; i++) { answer(s, s.current.id === "q1" ? wrong(s) : right(s)); next(s, 1000 + 90000); }
  answer(s, right(s)); next(s, 1000 + 95000);
  const a = toAttempt(s);
  assert.equal(a.first_pass_correct, 9); assert.equal(a.total, 10); assert.equal(a.mastered, true); assert.equal(a.rounds, 2);
  assert.equal(a.duration_sec, 95); assert.deepEqual(a.missed_ids, ["q1"]); assert.equal(a.question_ids.length, 10);
  assert.equal(a.store, "WZ"); assert.equal(a.date, "2026-12-17"); assert.ok(a.id.includes("jo"));
});

test("next() before answering is refused; empty quiz refused", () => {
  const s = mk();
  assert.throws(() => next(s));
  assert.throws(() => createSession({ questions: [], store: "WZ" }));
});
