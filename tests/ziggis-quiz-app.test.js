// Drink Quiz inside the main app. Every person here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHarness } from "./gas-harness.js";
import { canOpenScreen, canUseDrinkQuiz, quizStoresFor, quizTeamStoresFor } from "../js/roles.js";
import { hashForRoute, routeFromHash } from "../js/routes.js";
import { VIEW_AS_READ_ACTIONS, viewAsBlocks } from "../js/view-as.js";
import { READ_ONLY_ACTIONS } from "../js/screen-cache.js";
import {
  answeredCount, attemptPayload, buildQuiz, finishEarly, liveQuestions, seasonalQuestions, teamReport,
} from "../js/ziggis-quiz-data.js";
import { CATEGORIES } from "../ziggis-quiz/js/importer.js";
import { answer, createSession, next, stats } from "../ziggis-quiz/js/quiz-engine.js";
import { seededRng } from "../ziggis-quiz/js/util.js";

const file = (path) => fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");
const bank = JSON.parse(file("ziggis-quiz/data/questions.json"));
const plain = (value) => JSON.parse(JSON.stringify(value));
const TEN = bank.slice(0, 10).map((q) => q.id);

function setup() {
  const h = createHarness();
  h.call({
    action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse",
    passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only",
  });
  const login = (email, password) => h.call({ action: "login", email, password });
  const admin = login("admin@example.com", "correct-horse").token;
  const people = {};
  const person = (name, storeRoles) => {
    const made = h.call({ action: "addUser", token: admin, name, email: name + "@example.com", storeRoles, password: "shared-secret", mustChangePassword: false });
    assert.equal(made.ok, true, made.message);
    const session = login(name + "@example.com", "shared-secret");
    people[name] = session.user.userId;
    return session.token;
  };
  const call = (token, action, body) => h.call(Object.assign({ action, token }, body));
  let n = 0;
  const attempt = (over) => Object.assign({ id: "q-test-" + String(n += 1).padStart(6, "0"), store: "WZ", mode: "quick", questionIds: TEN, missedIds: [], mastered: true }, over);
  const save = (token, over) => {
    const saved = call(token, "saveQuizAttempt", attempt(over));
    assert.equal(saved.ok, true, saved.message);
    return saved.attempt;
  };
  return { h, admin, person, people, call, attempt, save };
}

const at = (storeRoles, role) => ({ userId: "u", role: role || Object.values(storeRoles)[0], storeRoles });

// ---- who sees it ----------------------------------------------------------

test("Ziggi's people, Senior Management, and Admins can open Drink Quiz; other Pizza Ranch people can't", () => {
  ["team", "trainer", "manager", "gm"].forEach((role) => assert.equal(canUseDrinkQuiz(at({ WZ: role })), true, role));
  ["team", "trainer", "manager"].forEach((role) => assert.equal(canOpenScreen(at({ WPR: role, CPR: role }), "ziggis-quiz"), false, role));
  assert.equal(canUseDrinkQuiz(at({ WPR: "gm" })), true);
  assert.equal(canUseDrinkQuiz({ admin: true, role: "admin", storeRoles: {} }), true);
  assert.equal(canUseDrinkQuiz(at({ WPR: "manager", SPZ: "team" })), true);
  assert.equal(canUseDrinkQuiz(null), false);
});

test("Team Progress shows only for Ziggi's stores where the person is Manager or higher", () => {
  assert.deepEqual(quizTeamStoresFor(at({ WZ: "team" })), []);
  assert.deepEqual(quizTeamStoresFor(at({ WZ: "trainer" })), []);
  assert.deepEqual(quizTeamStoresFor(at({ WZ: "manager", SPZ: "team" })), ["WZ"]);
  assert.deepEqual(quizTeamStoresFor(at({ WPR: "manager", SPZ: "team" })), []);
  assert.deepEqual(quizTeamStoresFor(at({ WPR: "gm" })), []);
  assert.deepEqual(quizTeamStoresFor({ admin: true, storeRoles: {} }), ["WZ", "SPZ"]);
});

test("the page and the script agree on who has access", () => {
  const { h } = setup();
  const levels = ["", "team", "trainer", "manager", "gm"];
  levels.forEach((ranch) => levels.forEach((wz) => levels.forEach((spz) => {
    const roles = {};
    if (ranch) roles.WPR = ranch;
    if (wz) roles.WZ = wz;
    if (spz) roles.SPZ = spz;
    if (!Object.keys(roles).length) return;
    const user = at(roles);
    const script = plain(h.context.quizAccess_({ role: user.role, store_roles: JSON.stringify(roles) }));
    assert.deepEqual(script, { allowed: canUseDrinkQuiz(user), stores: quizStoresFor(user), teamStores: quizTeamStoresFor(user) }, JSON.stringify(roles));
  })));
  const admin = { role: "admin", store: "WPR", storeRoles: {} };
  assert.deepEqual(plain(h.context.quizAccess_(admin)), { allowed: true, stores: quizStoresFor(admin), teamStores: quizTeamStoresFor(admin) });
});

test("the menu link, both addresses, and the tabs work", () => {
  assert.match(file("index.html"), /<a href="#\/ziggis-quiz" data-nav="ziggis-quiz" hidden>Drink Quiz<\/a>/);
  assert.match(file("index.html"), /id="view-ziggis-quiz"/);
  assert.match(file("js/app.js"), /quizLink\.hidden = !canOpenScreen\(state\.user, "ziggis-quiz"\)/);
  assert.deepEqual(routeFromHash("#/ziggis-quiz"), { name: "ziggis-quiz", quizTab: "take" });
  assert.deepEqual(routeFromHash("#/drink-quiz?tab=team"), { name: "ziggis-quiz", quizTab: "team" });
  assert.equal(routeFromHash("#/ziggis-quiz?tab=other").quizTab, "take");
  ["take", "history", "team"].forEach((quizTab) => {
    assert.equal(routeFromHash(hashForRoute({ name: "ziggis-quiz", quizTab })).quizTab, quizTab);
  });
});

test("the old quiz address forwards to the app and has no login of its own", () => {
  const html = file("ziggis-quiz/index.html");
  assert.match(html, /location\.replace\("\.\.\/#\/ziggis-quiz"\)/);
  assert.match(html, /<a href="\.\.\/#\/ziggis-quiz">/);
  assert.doesNotMatch(html, /js\/app\.js/);
});

// ---- the script -----------------------------------------------------------

test("a finished quiz is saved under the signed-in person, and the tab is made on the first save", () => {
  const s = setup();
  const barista = s.person("barista", { WZ: "team" });
  assert.equal(s.call(barista, "getQuizData").ok, true);
  assert.equal(s.h.sheets.QuizAttempts, undefined, "opening the page must not make the tab");
  const saved = s.save(barista, { userId: "someone-else", userName: "Someone Else", score: 10, missedIds: TEN.slice(0, 2) });
  assert.equal(saved.userId, s.people.barista);
  assert.equal(saved.userName, "barista");
  assert.deepEqual([saved.score, saved.total, saved.pct, saved.passed], [8, 10, 80, true]);
  assert.deepEqual(plain(saved.missedIds), TEN.slice(0, 2));
  assert.equal(s.save(barista, { missedIds: TEN.slice(0, 1) }).passed, true);
  assert.deepEqual(plain(s.h.sheets.QuizAttempts._rows[0].slice(0, 12)),
    ["id", "userId", "userName", "store", "mode", "category", "score", "total", "pct", "passed", "missedIds", "completedAt"]);
  assert.equal(s.call(barista, "getQuizData").passPct, 100);
  const mine = s.call(barista, "getQuizData");
  assert.equal(mine.attemptCount, 2);
  assert.equal(mine.bestPct, 90);
});

test("a quiz that isn't finished to 100% can't be saved", () => {
  const s = setup();
  const barista = s.person("barista", { WZ: "team" });
  [undefined, false, "true", 1].forEach((mastered) => {
    assert.equal(s.call(barista, "saveQuizAttempt", s.attempt({ mastered })).ok, false, String(mastered));
  });
  assert.equal(s.call(barista, "getQuizData").attemptCount, 0);
});

test("a completed quiz is passed, and still keeps the first-try score and misses", () => {
  const s = setup();
  const barista = s.person("barista", { WZ: "team" });
  const ids = bank.slice(0, 201).map((q) => q.id);
  const saved = s.save(barista, { mode: "full", questionIds: ids, missedIds: ids.slice(0, 41) });
  assert.equal(saved.pct, 80);
  assert.equal(saved.passed, true);
  assert.equal(saved.missedIds.length, 41);
});

test("saving the same quiz twice keeps one row", () => {
  const s = setup();
  const barista = s.person("barista", { WZ: "team" });
  const body = s.attempt({ missedIds: [TEN[0]] });
  assert.equal(s.call(barista, "saveQuizAttempt", body).ok, true);
  assert.equal(s.call(barista, "saveQuizAttempt", body).attempt.id, body.id);
  assert.equal(s.call(barista, "getQuizData").attemptCount, 1);
});

test("people without Ziggi's access are refused; Senior Management elsewhere can take it but sees no team", () => {
  const s = setup();
  const ranch = s.person("ranch", { WPR: "manager" });
  assert.equal(s.call(ranch, "getQuizData").error, "forbidden");
  assert.equal(s.call(ranch, "saveQuizAttempt", s.attempt()).error, "forbidden");
  assert.equal(s.call("", "getQuizData").ok, false);
  const senior = s.person("senior", { WPR: "gm" });
  assert.equal(s.save(senior, { store: "" }).store, "");
  assert.equal(s.call(senior, "getQuizData").team, null);
  assert.equal(s.call(senior, "saveQuizAttempt", s.attempt({ store: "WZ" })).error, "bad-store");
});

test("bad quiz data is refused", () => {
  const s = setup();
  const barista = s.person("barista", { WZ: "team" });
  [
    { id: "" }, { id: "=1+1" }, { mode: "constructor" }, { mode: "category", category: "=IMPORTXML(1)" },
    { questionIds: [] }, { questionIds: "zq-001" }, { questionIds: ["=1"] }, { questionIds: ["zq-001", "zq-001"] },
    { missedIds: ["zq-999"] }, { missedIds: null }, { store: "SPZ" }, { store: "" }, { store: "WPR" },
    { questionIds: Array.from({ length: 501 }, (_, i) => "zq-" + i) },
  ].forEach((over) => assert.equal(s.call(barista, "saveQuizAttempt", s.attempt(over)).ok, false, JSON.stringify(over).slice(0, 80)));
  assert.equal(s.call(barista, "getQuizData").attemptCount, 0);
});

test("a team member sees only their own scores", () => {
  const s = setup();
  const one = s.person("one", { WZ: "team" });
  const two = s.person("two", { WZ: "team" });
  s.save(one);
  s.save(two);
  const mine = s.call(one, "getQuizData");
  assert.equal(mine.team, null);
  assert.deepEqual(mine.attempts.map((a) => a.userId), [s.people.one]);
  assert.equal(JSON.stringify(mine).includes(s.people.two), false);
});

test("a manager sees only their Ziggi's stores, without bots, inactive people, or admins", () => {
  const s = setup();
  const wz = s.person("wz", { WZ: "team" });
  const spz = s.person("spz", { SPZ: "team" });
  const both = s.person("both", { WZ: "team", SPZ: "team" });
  const gone = s.person("gone", { WZ: "team" });
  const manager = s.person("manager", { WZ: "manager", SPZ: "team" });
  s.person("ranch", { WPR: "team" });
  const bot = s.call(s.admin, "addUser", { bot: true, name: "Test Bot", storeRoles: { WZ: "team" } });
  assert.equal(bot.ok, true, bot.message);
  s.save(wz);
  s.save(spz, { store: "SPZ" });
  s.save(both, { store: "WZ" });
  s.save(both, { store: "SPZ" });
  s.save(gone);
  s.save(s.admin, { store: "WZ" });
  assert.equal(s.call(s.admin, "setUserActive", { userId: s.people.gone, active: false }).ok, true);

  const team = s.call(manager, "getQuizData").team;
  assert.deepEqual(plain(team.stores), ["WZ"]);
  assert.deepEqual(team.roster.map((p) => p.name).sort(), ["both", "manager", "wz"]);
  assert.deepEqual(plain(team.roster.find((p) => p.name === "both").stores), ["WZ"]);
  assert.deepEqual(team.attempts.map((a) => a.userName + " " + a.store).sort(), ["both WZ", "wz WZ"]);

  const all = s.call(s.admin, "getQuizData").team;
  assert.deepEqual(plain(all.stores), ["WZ", "SPZ"]);
  assert.deepEqual(all.roster.map((p) => p.name).sort(), ["both", "manager", "spz", "wz"]);
  assert.equal(all.attempts.length, 4);
});

test("team data never carries contact or password fields", () => {
  const s = setup();
  s.save(s.person("barista", { WZ: "team" }));
  const answerData = s.call(s.person("manager", { WZ: "manager" }), "getQuizData");
  assert.deepEqual(Object.keys(answerData.team.roster[0]).sort(), ["name", "stores", "userId"]);
  assert.doesNotMatch(JSON.stringify(answerData), /@|password|salt|hash|mobile|avatar/i);
});

test("View As shows that person's quiz page and can't save", () => {
  const s = setup();
  s.save(s.person("barista", { WZ: "team" }));
  s.person("ranch", { WPR: "team" });
  const preview = (viewAs) => s.call(s.admin, "getQuizData", { viewAs });
  assert.equal(preview({ userId: s.people.barista }).attemptCount, 1);
  assert.equal(preview({ userId: s.people.barista }).team, null);
  assert.equal(preview({ userId: s.people.ranch }).error, "forbidden");
  assert.deepEqual(plain(preview({ role: "manager", stores: ["SPZ"] }).team.stores), ["SPZ"]);
  assert.equal(s.call(s.admin, "saveQuizAttempt", s.attempt({ viewAs: { userId: s.people.barista } })).error, "view-as-readonly");
  assert.ok(VIEW_AS_READ_ACTIONS.includes("getQuizData"));
  assert.equal(viewAsBlocks("saveQuizAttempt"), true);
  assert.equal(READ_ONLY_ACTIONS.has("getQuizData"), true);
  assert.equal(READ_ONLY_ACTIONS.has("saveQuizAttempt"), false);
});

test("the script knows every category in the question bank", () => {
  const { h } = setup();
  assert.deepEqual(plain(h.context.QUIZ_CATEGORIES_).sort(), CATEGORIES.slice().sort());
  bank.forEach((q) => assert.ok(CATEGORIES.includes(q.category), q.id));
});

// ---- picking and scoring --------------------------------------------------

test("all 322 questions are there, and seasonal ones come and go by date", () => {
  assert.equal(bank.length, 322);
  const starts = (today) => [...new Set(seasonalQuestions(bank, today).map((q) => q.start_date))].sort();
  assert.deepEqual(starts("2026-10-01"), []);
  assert.deepEqual(starts("2026-12-25"), ["2026-11-03", "2026-12-01"]);
  assert.deepEqual(starts("2027-01-10"), ["2027-01-04"]);
  assert.deepEqual(starts("2027-03-01"), []);
  assert.equal(liveQuestions(bank, "2026-10-01").length, 298);
});

test("each quiz type picks the right questions", () => {
  const pick = (mode, extra) => buildQuiz(bank, Object.assign({ mode, store: "WZ", today: "2026-12-25", attempts: [], seed: "s" }, extra));
  assert.equal(pick("quick").length, 10);
  const shots = pick("category", { category: "Shots" });
  assert.equal(shots.length, 10);
  assert.ok(shots.every((q) => q.category === "Shots"));
  assert.equal(pick("seasonal").length, seasonalQuestions(bank, "2026-12-25").length);
  const full = pick("full").map((q) => q.id);
  assert.equal(new Set(full).size, liveQuestions(bank, "2026-12-25").length);
});

test("missed questions come back more often, using the saved scores", () => {
  const missed = bank.find((q) => q.sales_weight === 1.5 && q.menu_type === "core").id;
  const history = [{ userId: "u", store: "WZ", completedAt: "2026-12-23T18:00:00.000Z", questionIds: [missed], missedIds: [missed], score: 0, total: 1 },
    { userId: "u", store: "WZ", completedAt: "2026-12-24T18:00:00.000Z", questionIds: ["zq-300"], missedIds: [], score: 1, total: 1 }];
  const seen = (attempts) => Array.from({ length: 200 }, (_, i) => buildQuiz(bank, { mode: "quick", store: "WZ", today: "2026-12-25", attempts, seed: "s" + i }))
    .filter((quiz) => quiz.some((q) => q.id === missed)).length;
  assert.ok(seen(history) > seen([]) * 2);
});

function play(count, wrong) {
  const session = createSession({ questions: bank.slice(0, count), store: "WZ", baristaId: "u", baristaName: "U", date: "2026-12-25", rng: seededRng("r") });
  return { session, step: (i) => {
    const right = session.current.answer_index;
    answer(session, wrong.includes(i) ? (right + 1) % 4 : right);
  } };
}

test("the saved score is the first try, even after the redo", () => {
  const { session, step } = play(4, [1]);
  for (let i = 0; i < 4; i += 1) { step(i); next(session); }
  const info = { id: "q-1", store: "WZ", mode: "quick", category: "Shots" };
  const before = attemptPayload(session, info);
  step(9);
  assert.equal(next(session).done, true);
  assert.deepEqual(attemptPayload(session, info), Object.assign({}, before, { mastered: true }));
  assert.equal(before.mastered, false);
  assert.deepEqual(before.missedIds, [bank[1].id]);
  assert.equal(before.category, "");
});

test("finishing a full quiz early scores only the answered questions, then redoes the missed ones", () => {
  const { session, step } = play(20, [2]);
  for (let i = 0; i < 12; i += 1) { step(i); if (i < 11) next(session); }
  assert.equal(answeredCount(session), 12);
  finishEarly(session);
  assert.deepEqual([stats(session).firstPassCorrect, stats(session).total], [11, 12]);
  assert.equal(session.current.id, bank[2].id);
  step(99);
  assert.equal(next(session).done, true);
  const perfect = play(20, []);
  for (let i = 0; i < 10; i += 1) { perfect.step(i); next(perfect.session); }
  finishEarly(perfect.session);
  assert.equal(perfect.session.done, true);
  assert.equal(stats(perfect.session).total, 10);
});

test("team numbers follow the store and date filters", () => {
  const make = (userId, storeCode, day, missedIds) => ({
    id: userId + day, userId, userName: userId, store: storeCode, mode: "quick", category: "", questionIds: TEN, missedIds,
    score: 10 - missedIds.length, total: 10, pct: 100 - 10 * missedIds.length, passed: missedIds.length <= 2, completedAt: day + "T18:00:00.000Z",
  });
  const team = {
    stores: ["WZ", "SPZ"],
    roster: [{ userId: "a", name: "A", stores: ["WZ"] }, { userId: "b", name: "B", stores: ["SPZ"] }, { userId: "c", name: "C", stores: ["WZ", "SPZ"] }],
    attempts: [make("a", "WZ", "2026-12-24", [TEN[0]]), make("a", "WZ", "2026-12-23", TEN.slice(0, 4)), make("b", "SPZ", "2026-12-10", [])],
  };
  const week = teamReport(team, bank, { store: "ALL", days: 7, today: "2026-12-25" });
  assert.deepEqual([week.took, week.people.length, week.completionPct, week.perfectPct, week.averagePct], [1, 3, 33, 0, 75]);
  assert.deepEqual(week.people.map((p) => p.name), ["B", "C", "A"]);
  assert.deepEqual([week.missedQuestions[0].id, week.missedQuestions[0].missed, week.missedQuestions[0].asked], [TEN[0], 2, 2]);
  assert.ok(week.missedCategories.length > 0);
  const month = teamReport(team, bank, { store: "SPZ", days: 30, today: "2026-12-25" });
  assert.deepEqual([month.took, month.people.length, month.perfectPct], [1, 2, 100]);
});

test("missed questions keep coming back until every one is right, and only then is the quiz done", () => {
  const wrong = new Set([bank[1].id, bank[3].id]);
  const session = createSession({ questions: bank.slice(0, 5), store: "WZ", baristaId: "u", baristaName: "U", date: "2026-12-25", rng: seededRng("r") });
  const step = (miss) => {
    const right = session.current.answer_index;
    answer(session, miss ? (right + 1) % 4 : right);
  };
  for (let i = 0; i < 5; i += 1) { step(wrong.has(session.current.id)); next(session); }
  assert.equal(session.done, false);
  assert.equal(session.round, 2);
  assert.deepEqual(session.queue.slice().sort(), [...wrong].sort());
  // Miss one again in the redo: it comes back once more.
  const again = session.current.id;
  step(true);
  next(session);
  step(false);
  assert.equal(next(session).newRound, true);
  assert.equal(session.done, false);
  assert.deepEqual(session.queue, [again]);
  step(false);
  assert.equal(next(session).done, true);
  const score = stats(session);
  assert.deepEqual([score.masteredAll, score.firstPassCorrect, score.total, score.rounds], [true, 3, 5, 3]);
  assert.deepEqual(score.missedIds.slice().sort(), [...wrong].sort());
});
test("the quiz page saves only after the last redo, and never calls a first-try score a pass", () => {
  const app = file("js/ziggis-quiz-app.js");
  assert.match(app, /if \(session\.done\) \{\s*quiz\.screen = "result";\s*save\(\);/);
  assert.match(file("js/ziggis-quiz-data.js"), /mastered: stats\(session\)\.masteredAll/);
  assert.doesNotMatch(app, /Passed|Not passed|Pass rate|passPct/);
  assert.match(app, /You need every question right to finish/);
});

test("FunZone Inventory is in the main menu for Pizza Ranch people and Admins, not in the APPS list", () => {
  const html = file("index.html");
  assert.match(html, /<a href="https:\/\/starpony999\.github\.io\/funzone-inventory\/" data-nav="funzone" target="_blank" rel="noopener noreferrer" hidden>FunZone Inventory<\/a>/);
  assert.match(file("js/app.js"), /paintFunZoneMenu\(state\.user/);
  assert.match(file("js/header-chrome.js"), /funzone: '<svg/);
});
