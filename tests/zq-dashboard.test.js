import test from "node:test";
import assert from "node:assert/strict";
import { dailyCompletion, mostMissed, spotChecks } from "../ziggis-quiz/js/dashboard.js";

const roster = [
  { id: "amy", name: "Amy A", store: "WZ" }, { id: "ben", name: "Ben B", store: "SPZ" },
  { id: "cat", name: "Cat C", store: "BOTH" }, { id: "dan", name: "Dan D", store: "WZ", active: false }
];
const bank = [{ id: "q1", drink: "Latte", prompt: "P1" }, { id: "q2", drink: "Mocha", prompt: "P2" }, { id: "q3", drink: "Turtle", prompt: "P3" }];
const at = (who, store, date, missed, extra = {}) => ({ barista_id: who, barista_name: who, store, date, question_ids: ["q1", "q2", "q3"], missed_ids: missed,
  first_pass_correct: 3 - missed.length, total: 3, mastered: true, rounds: missed.length ? 2 : 1, duration_sec: 100, completed_at: date + "T10:00", ...extra });
const attempts = [at("amy", "WZ", "2026-12-17", ["q1"]), at("cat", "SPZ", "2026-12-17", []), at("amy", "WZ", "2026-12-12", ["q1", "q2"]), at("ben", "SPZ", "2026-11-01", ["q3"])];

test("daily completion by store, pending first, inactive hidden", () => {
  const all = dailyCompletion(attempts, roster, "ALL", "2026-12-17");
  assert.equal(all.total, 3); assert.equal(all.done, 2);
  assert.equal(all.rows[0].name, "Ben B", "not-done rows on top");
  const wz = dailyCompletion(attempts, roster, "WZ", "2026-12-17");
  assert.deepEqual(wz.rows.map(r => r.name).sort(), ["Amy A", "Cat C"]);
  const amy = wz.rows.find(r => r.name === "Amy A");
  assert.equal(amy.score, "2/3"); assert.equal(amy.mastered, true); assert.equal(amy.duration_sec, 100);
  const cat = wz.rows.find(r => r.name === "Cat C");
  assert.equal(cat.done, true, "Cat is on both rosters; her SPZ quiz counts at WZ too");
  assert.equal(cat.quiz_store, "SPZ");
});

test("most missed respects store and 7/30-day windows", () => {
  const m7 = mostMissed(attempts, bank, "ALL", "2026-12-17", 7);
  assert.equal(m7[0].id, "q1"); assert.equal(m7[0].missed, 2); assert.equal(m7[0].asked, 3);
  assert.ok(!m7.some(x => x.id === "q3"), "Nov miss is outside 7 days");
  assert.equal(mostMissed(attempts, bank, "SPZ", "2026-12-17", 7).length, 0);
  assert.equal(mostMissed(attempts, bank, "SPZ", "2026-12-17", 60)[0].id, "q3");
});

test("spot checks list drinks and baristas under 90%", () => {
  const sc = spotChecks(attempts, bank, "ALL", "2026-12-17", 7);
  assert.equal(sc.drinks[0].drink, "Latte");
  assert.equal(sc.baristas.length, 1);
  assert.equal(sc.baristas[0].barista_id, "amy"); assert.equal(sc.baristas[0].avgPct, 50);
});
