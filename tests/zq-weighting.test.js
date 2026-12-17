import test from "node:test";
import assert from "node:assert/strict";
import { seasonalFactor, salesFactor, missFactor, boostFactor, boostIsActive, buildHistory, questionWeight, pickQuestions, DEFAULTS } from "../ziggis-quiz/js/weighting.js";
import { seededRng } from "../ziggis-quiz/js/util.js";

const core = (id, extra = {}) => ({ id, drink: "Drink " + id, category: "Shots", menu_type: "core", sales_weight: 1, start_date: null, end_date: null, active: true, ...extra });
const lto = { id: "s1", drink: "Candy Cane Crunch", category: "Syrup Pumps", menu_type: "seasonal", sales_weight: 1, start_date: "2026-11-03", end_date: "2027-01-05", pre_launch_days: 7, seasonal_boost: 2.5, active: true };

test("sales weight scales the question and has a floor", () => {
  assert.equal(salesFactor(core("a", { sales_weight: 3 })), 3);
  assert.equal(salesFactor(core("a", { sales_weight: 0.05 })), DEFAULTS.simpleBuildFloor);
  assert.equal(salesFactor(core("a", { sales_weight: undefined })), 1);
  const ctx = { today: "2026-12-17", store: "WZ", boosts: [], history: null };
  assert.equal(questionWeight(core("a", { sales_weight: 3 }), ctx) / questionWeight(core("b", { sales_weight: 1 }), ctx), 3);
});

test("seasonal: active gets boost, expired is excluded, far-future is excluded", () => {
  assert.equal(seasonalFactor(lto, "2026-12-17"), 2.5);
  assert.equal(seasonalFactor(lto, "2026-11-03"), 2.5, "start day counts");
  assert.equal(seasonalFactor(lto, "2027-01-05"), 2.5, "end day still counts");
  assert.equal(seasonalFactor(lto, "2027-01-06"), 0, "day after end_date is out");
  assert.equal(seasonalFactor(lto, "2026-10-01"), 0, "before pre-launch window");
});

test("seasonal: pre-launch window ramps up toward the boost", () => {
  const d7 = seasonalFactor(lto, "2026-10-27"); // 7 days before
  const d1 = seasonalFactor(lto, "2026-11-02"); // 1 day before
  assert.ok(d7 > 1 && d7 < d1 && d1 < 2.5, d7 + " " + d1);
  assert.equal(seasonalFactor(lto, "2026-10-26"), 0, "8 days before is outside a 7-day window");
  assert.equal(seasonalFactor({ ...lto, pre_launch_days: 0 }, "2026-11-02"), 0);
});

test("seasonal with no end_date stays active; core with an end_date expires", () => {
  assert.equal(seasonalFactor({ ...lto, end_date: null }, "2027-06-01"), 2.5);
  assert.equal(seasonalFactor(core("x", { end_date: "2026-12-01" }), "2026-12-17"), 0);
});

test("personal misses are boosted, decay, and clear after two right answers", () => {
  const today = "2026-12-17";
  const attempts = [{ date: "2026-12-15", question_ids: ["a", "b"], missed_ids: ["a"] }];
  const h = buildHistory(attempts, today);
  assert.ok(missFactor(core("a"), h, today) > 4);
  assert.equal(missFactor(core("b"), h, today), 1);
  const older = missFactor(core("a"), buildHistory([{ date: "2026-11-25", question_ids: ["a"], missed_ids: ["a"] }], today), today);
  assert.ok(older > 1 && older < missFactor(core("a"), h, today), "older miss counts less");
  assert.equal(missFactor(core("a"), buildHistory([{ date: "2026-10-01", question_ids: ["a"], missed_ids: ["a"] }], today), today), 1, "very old miss expired");
  const healed = buildHistory(attempts.concat([{ date: "2026-12-16", question_ids: ["a"], missed_ids: [] }]), today);
  const half = missFactor(core("a"), healed, today);
  assert.ok(half > 1 && half < missFactor(core("a"), h, today));
  const mastered = buildHistory(attempts.concat([{ date: "2026-12-16", question_ids: ["a"], missed_ids: [] }, { date: "2026-12-16", completed_at: "z", question_ids: ["a"], missed_ids: [] }]), today);
  assert.equal(missFactor(core("a"), mastered, today), 1);
});

test("history remembers yesterday's quiz for the no-repeat rule", () => {
  const h = buildHistory([{ date: "2026-12-15", question_ids: ["x"], missed_ids: [] }, { date: "2026-12-16", question_ids: ["a", "b"], missed_ids: [] }], "2026-12-17");
  assert.deepEqual([...h.lastQuizIds].sort(), ["a", "b"]);
});

test("GM boosts: store isolation, BOTH, expiry, clear, drink vs question", () => {
  const q = core("q1", { drink: "Turtle" });
  const today = "2026-12-17";
  const wz = { id: "b1", store: "WZ", target_type: "drink", target: "turtle", multiplier: 3, expires: "2026-12-31" };
  assert.equal(boostFactor(q, [wz], "WZ", today), 3);
  assert.equal(boostFactor(q, [wz], "SPZ", today), 1, "WZ boost doesn't touch SPZ");
  assert.equal(boostFactor(q, [{ ...wz, store: "BOTH" }], "SPZ", today), 3);
  assert.equal(boostFactor(q, [{ ...wz, expires: "2026-12-16" }], "WZ", today), 1, "expired");
  assert.equal(boostFactor(q, [{ ...wz, expires: today }], "WZ", today), 3, "expires end of day");
  assert.equal(boostFactor(q, [{ ...wz, expires: null }], "WZ", today), 3, "no expiry");
  assert.equal(boostFactor(q, [{ ...wz, cleared: true }], "WZ", today), 1);
  assert.equal(boostFactor(q, [{ ...wz, target_type: "question", target: "q1" }], "WZ", today), 3);
  assert.equal(boostFactor(q, [{ ...wz, target_type: "question", target: "q2" }], "WZ", today), 1);
  assert.equal(boostFactor(q, [wz, { ...wz, id: "b2", multiplier: 5 }], "WZ", today), 5, "largest wins, not multiplied");
  assert.equal(boostIsActive(wz, "WZ", "2027-01-01"), false);
});

test("inactive and expired questions are never picked", () => {
  const bank = [core("a", { active: false }), { ...lto, end_date: "2026-12-01" }, ...Array.from({ length: 40 }, (_, i) => core("c" + i, { category: ["Shots", "Rules", "Ingredients", "Syrup Pumps"][i % 4] }))];
  for (let s = 0; s < 20; s++) {
    const picked = pickQuestions(bank, { today: "2026-12-17", store: "WZ", boosts: [], history: null, seed: "s" + s }, 10);
    assert.equal(picked.length, 10);
    assert.ok(!picked.some(q => q.id === "a" || q.id === "s1"));
    assert.equal(new Set(picked.map(q => q.id)).size, 10, "no duplicates");
  }
});

test("picking is deterministic for the same seed", () => {
  const bank = Array.from({ length: 60 }, (_, i) => core("c" + i, { category: "C" + (i % 6), drink: "D" + (i % 15) }));
  const ctx = { today: "2026-12-17", store: "WZ", boosts: [], history: null, seed: "x" };
  assert.deepEqual(pickQuestions(bank, ctx).map(q => q.id), pickQuestions(bank, ctx).map(q => q.id));
});

test("category variety cap: at most 3 per category when there are enough categories", () => {
  const bank = Array.from({ length: 80 }, (_, i) => core("c" + i, { category: "C" + (i % 5), drink: "D" + i, sales_weight: i % 5 === 0 ? 3 : 1 }));
  for (let s = 0; s < 20; s++) {
    const counts = {};
    pickQuestions(bank, { today: "2026-12-17", store: "WZ", boosts: [], history: null, seed: s }).forEach(q => counts[q.category] = (counts[q.category] || 0) + 1);
    assert.ok(Math.max(...Object.values(counts)) <= 3, JSON.stringify(counts));
  }
});

test("yesterday's questions are skipped when plenty of others exist", () => {
  const bank = Array.from({ length: 60 }, (_, i) => core("c" + i, { category: "C" + (i % 6), drink: "D" + i }));
  const yesterday = new Set(bank.slice(0, 10).map(q => q.id));
  for (let s = 0; s < 20; s++) {
    const p = pickQuestions(bank, { today: "2026-12-17", store: "WZ", boosts: [], history: { byQuestion: {}, lastQuizIds: yesterday }, seed: s });
    assert.ok(!p.some(q => yesterday.has(q.id)));
  }
  const small = bank.slice(0, 15);
  const p = pickQuestions(small, { today: "2026-12-17", store: "WZ", boosts: [], history: { byQuestion: {}, lastQuizIds: yesterday }, seed: 1 });
  assert.equal(p.length, 10, "small bank still fills the quiz");
});

test("boosts, seasonal and misses really change how often a question shows up", () => {
  const bank = Array.from({ length: 50 }, (_, i) => core("c" + i, { category: "C" + (i % 7), drink: "D" + i }));
  const target = bank[7];
  const run = (ctx) => { let hits = 0; for (let s = 0; s < 400; s++) if (pickQuestions(bank, { ...ctx, seed: "r" + s }).includes(target)) hits++; return hits; };
  const base = run({ today: "2026-12-17", store: "WZ", boosts: [], history: null });
  const boosted = run({ today: "2026-12-17", store: "WZ", boosts: [{ id: "b", store: "WZ", target_type: "drink", target: target.drink, multiplier: 5 }], history: null });
  const otherStore = run({ today: "2026-12-17", store: "SPZ", boosts: [{ id: "b", store: "WZ", target_type: "drink", target: target.drink, multiplier: 5 }], history: null });
  const missed = run({ today: "2026-12-17", store: "WZ", boosts: [], history: buildHistory([{ date: "2026-12-10", question_ids: [target.id], missed_ids: [target.id] }, { date: "2026-12-16", question_ids: ["c0"], missed_ids: [] }], "2026-12-17") });
  assert.ok(boosted > base * 2, base + " vs " + boosted);
  assert.ok(missed > base * 2, base + " vs missed " + missed);
  assert.ok(Math.abs(otherStore - base) < base * 0.5 + 10, "other store unaffected " + base + " " + otherStore);
});
