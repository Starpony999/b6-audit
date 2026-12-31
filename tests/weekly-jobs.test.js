// Weekly checklists and per-job sign-off, with made-up people and jobs only.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";

const plain = (x) => JSON.parse(JSON.stringify(x));

function setup(now) {
  const h = createHarness();
  h.context.B6_TEST_NOW = now || "2026-12-28T18:00:00.000Z"; // Monday Dec 28, noon Chicago
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const admin = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" }).token;
  const people = {};
  const add = (key, name, storeRoles) => {
    const email = key + "@example.com";
    const res = h.call({ action: "addUser", token: admin, name, email, storeRoles, password: "shared-secret", mustChangePassword: false });
    assert.equal(res.ok, true, res.message);
    people[key] = { email, token: h.call({ action: "login", email, password: "shared-secret" }).token, userId: String(res.user && res.user.userId || "") };
  };
  add("gm", "Senior Sample", { WZ: "gm" });
  add("mgr", "Manager Sample", { WZ: "manager" });
  add("alpha", "Avery Sample", { WZ: "team" });
  add("bravo", "Blake Sample", { WZ: "team" });
  // Team Members use checklists on the store iPad, so sign them in there.
  const dev = h.call({ action: "enableStoreIpad", token: admin, store: "WZ", label: "Test iPad" });
  assert.equal(dev.ok, true, dev.message);
  const users = h.call({ action: "listUsers", token: admin }).users;
  const signIn = (key) => {
    const userId = String(users.find((u) => u.email === key + "@example.com").userId);
    const signed = h.call({ action: "storeIpadSignIn", deviceToken: dev.deviceToken, userId });
    assert.equal(signed.ok, true, signed.message);
    people[key].token = signed.token;
  };
  ["alpha", "bravo"].forEach(signIn);
  // iPad sign-ins last 30 minutes, so sign in again after the clock moves.
  return { h, admin, people, at: (iso) => { h.context.B6_TEST_NOW = iso; ["alpha", "bravo"].forEach(signIn);
    // Normal sign-ins last 12 hours, so sign managers in again too.
    ["gm", "mgr"].forEach((key) => { people[key].token = h.call({ action: "login", email: people[key].email, password: "shared-secret" }).token; });
  } };
}

function jobs(n) {
  return Array.from({ length: n }, (_, i) => ({ label: "Sample job " + (i + 1) }));
}

function makeWeekly(s, extra) {
  const res = s.h.call(Object.assign({
    action: "saveLogTemplate",
    token: s.admin,
    name: "Sample weekly cleaning",
    kind: "cleaning",
    appliesTo: "WZ",
    scheduleKind: "weekly",
    weeklyDay: 4,
    items: jobs(5),
  }, extra || {}));
  assert.equal(res.ok, true, res.message);
  return res.template;
}

function form(s, token, tpl, dayKey) {
  return s.h.call({ action: "getLogForm", token, templateId: tpl.templateId, store: "WZ", dayKey: dayKey || "", slotKey: "week" });
}

function check(s, token, tpl, itemId, checked, dayKey) {
  return s.h.call({ action: "saveLogJob", token, templateId: tpl.templateId, store: "WZ", dayKey: dayKey || "", slotKey: "week", itemId, checked });
}

test("Builder can save a weekly checklist with a complete-by day, and sign-off is on by default", () => {
  const s = setup();
  const tpl = makeWeekly(s);
  assert.equal(tpl.scheduleKind, "weekly");
  assert.equal(Number(tpl.weeklyDay), 4);
  assert.equal(tpl.jobSignoff, true);
  const off = s.h.call({ action: "saveLogTemplate", token: s.admin, templateId: tpl.templateId, name: tpl.name, kind: "cleaning", appliesTo: "WZ", scheduleKind: "weekly", weeklyDay: 4, jobSignoff: false, items: tpl.items.map((i) => ({ itemId: i.itemId, label: i.label })) });
  assert.equal(off.ok, true, off.message);
  assert.equal(off.template.jobSignoff, false);
  const missing = s.h.call({ action: "saveLogTemplate", token: s.admin, name: "No day", kind: "cleaning", appliesTo: "WZ", scheduleKind: "weekly", items: jobs(1) });
  assert.equal(missing.ok, false);
  // A 48-job list fits now.
  const big = makeWeekly(s, { name: "Big list", items: jobs(48) });
  assert.equal(big.items.length, 48);
});

test("daily checklists keep sign-off off unless it is turned on", () => {
  const s = setup();
  const res = s.h.call({ action: "saveLogTemplate", token: s.admin, name: "Daily sample", kind: "opening", appliesTo: "WZ", scheduleKind: "daily", dueTime: "10:00", items: jobs(2) });
  assert.equal(res.ok, true, res.message);
  assert.equal(res.template.jobSignoff, false);
  const on = s.h.call({ action: "saveLogTemplate", token: s.admin, name: "Daily signed", kind: "cleaning", appliesTo: "WZ", scheduleKind: "daily", dueTime: "22:00", jobSignoff: true, items: jobs(2) });
  assert.equal(on.template.jobSignoff, true);
});

test("a weekly checklist covers Friday through Thursday and starts a new copy each week", () => {
  const s = setup("2026-12-28T18:00:00.000Z"); // Monday
  const tpl = makeWeekly(s);
  const today = s.h.call({ action: "listLogsToday", token: s.people.mgr.token, store: "WZ" });
  const row = today.items.find((i) => i.templateId === tpl.templateId);
  assert.ok(row, "weekly checklist is on today's list");
  assert.equal(row.dayKey, "2026-12-31");
  assert.equal(row.weekStart, "2026-12-25");
  assert.match(row.slotLabel, /Complete by Thursday/);
  // Thursday still belongs to this week.
  s.at("2026-12-31T20:00:00.000Z");
  assert.equal(form(s, s.people.alpha.token, tpl).dayKey, "2026-12-31");
  // Friday starts the next week.
  s.at("2027-01-01T20:00:00.000Z");
  const next = form(s, s.people.alpha.token, tpl);
  assert.equal(next.dayKey, "2027-01-07");
  assert.equal(next.weekStart, "2027-01-01");
  assert.equal(next.jobsDone, 0);
});

test("each checked job saves who did it and when, and partial progress stays across sessions", () => {
  const s = setup("2026-12-28T18:00:00.000Z");
  const tpl = makeWeekly(s);
  const f = form(s, s.people.alpha.token, tpl);
  assert.equal(f.jobSignoff, true);
  const a = check(s, s.people.alpha.token, tpl, f.items[0].itemId, true);
  assert.equal(a.ok, true, a.message);
  assert.equal(a.items[0].checked, true);
  assert.equal(a.items[0].checkedByName, "Avery Sample");
  assert.equal(a.items[0].checkedAt, "2026-12-28T18:00:00.000Z");
  // Next day, a different person does another job. The first stays.
  s.at("2026-12-29T19:30:00.000Z");
  const b = check(s, s.people.bravo.token, tpl, f.items[1].itemId, true);
  assert.equal(b.ok, true, b.message);
  assert.equal(b.items[0].checkedByName, "Avery Sample");
  assert.equal(b.items[1].checkedByName, "Blake Sample");
  assert.equal(b.items[1].checkedAt, "2026-12-29T19:30:00.000Z");
  assert.equal(b.jobsDone, 2);
  assert.equal(b.jobsLeft, 3);
  assert.deepEqual(plain(b.openJobs), ["Sample job 3", "Sample job 4", "Sample job 5"]);
  // Signing in again later still shows the same progress.
  const again = form(s, s.people.mgr.token, tpl);
  assert.equal(again.jobsDone, 2);
  assert.equal(again.periodEnded, false);
});

test("people can uncheck their own job; only managers can uncheck someone else's", () => {
  const s = setup();
  const tpl = makeWeekly(s);
  const f = form(s, s.people.alpha.token, tpl);
  check(s, s.people.alpha.token, tpl, f.items[0].itemId, true);
  const other = check(s, s.people.bravo.token, tpl, f.items[0].itemId, false);
  assert.equal(other.error, "forbidden");
  const view = form(s, s.people.bravo.token, tpl);
  assert.equal(view.items[0].canUncheck, false);
  const own = check(s, s.people.alpha.token, tpl, f.items[0].itemId, false);
  assert.equal(own.ok, true, own.message);
  assert.equal(own.items[0].checked, false);
  check(s, s.people.alpha.token, tpl, f.items[0].itemId, true);
  const mgr = check(s, s.people.mgr.token, tpl, f.items[0].itemId, false);
  assert.equal(mgr.ok, true, mgr.message);
  assert.equal(mgr.items[0].checked, false);
});

test("managers see done and left counts on today's list and in history; unfinished jobs are missed after the week", () => {
  const s = setup("2026-12-28T18:00:00.000Z");
  const tpl = makeWeekly(s);
  const f = form(s, s.people.alpha.token, tpl);
  check(s, s.people.alpha.token, tpl, f.items[0].itemId, true);
  check(s, s.people.bravo.token, tpl, f.items[2].itemId, true);
  const today = s.h.call({ action: "listLogsToday", token: s.people.mgr.token, store: "WZ" });
  const row = today.items.find((i) => i.templateId === tpl.templateId);
  assert.equal(row.jobsDone, 2);
  assert.equal(row.jobsLeft, 3);
  assert.equal(row.status, "due");
  // The following week, last week shows in history with missed jobs.
  s.at("2027-01-04T18:00:00.000Z");
  const hist = s.h.call({ action: "listLogReport", token: s.people.mgr.token, store: "WZ", from: "2026-12-25", to: "2027-01-07" });
  assert.equal(hist.ok, true, hist.message);
  const past = hist.entries.find((e) => e.templateId === tpl.templateId && e.dayKey === "2026-12-31");
  assert.ok(past, "last week kept in history");
  assert.equal(past.status, "missed");
  assert.equal(past.jobsDone, 2);
  assert.equal(past.missedJobs, 3);
  assert.equal(past.jobs.filter((j) => j.missed).length, 3);
  assert.equal(past.jobs[0].checkedByName, "Avery Sample");
  const current = hist.entries.find((e) => e.templateId === tpl.templateId && e.dayKey === "2027-01-07");
  assert.ok(current, "a week nobody touched still shows");
  assert.equal(current.jobsDone, 0);
  assert.equal(current.status, "due");
  // Last week's jobs can no longer be changed.
  const late = check(s, s.people.alpha.token, tpl, f.items[1].itemId, true, "2026-12-31");
  assert.equal(late.ok, false);
});

test("a finished weekly checklist is done", () => {
  const s = setup();
  const tpl = makeWeekly(s, { items: jobs(2) });
  const f = form(s, s.people.alpha.token, tpl);
  check(s, s.people.alpha.token, tpl, f.items[0].itemId, true);
  const last = check(s, s.people.bravo.token, tpl, f.items[1].itemId, true);
  assert.equal(last.jobsLeft, 0);
  const today = s.h.call({ action: "listLogsToday", token: s.people.mgr.token, store: "WZ" });
  assert.equal(today.items.find((i) => i.templateId === tpl.templateId).status, "done");
});

test("Team Members can check jobs on the store iPad, credited to the name they tapped", () => {
  const s = setup();
  const tpl = makeWeekly(s);
  const dev = s.h.call({ action: "enableStoreIpad", token: s.admin, store: "WZ", label: "Test iPad" });
  assert.equal(dev.ok, true, dev.message);
  const users = s.h.call({ action: "listUsers", token: s.admin }).users;
  const alphaId = String(users.find((u) => u.email === "alpha@example.com").userId);
  const signed = s.h.call({ action: "storeIpadSignIn", deviceToken: dev.deviceToken, userId: alphaId });
  assert.equal(signed.ok, true, signed.message);
  const today = s.h.call({ action: "listLogsToday", token: signed.token, store: "WZ" });
  assert.equal(today.ok, true, today.message);
  assert.ok(today.items.some((i) => i.templateId === tpl.templateId));
  const f = form(s, signed.token, tpl);
  assert.equal(f.ok, true, f.message);
  const saved = check(s, signed.token, tpl, f.items[0].itemId, true);
  assert.equal(saved.ok, true, saved.message);
  assert.equal(saved.items[0].checkedByName, "Avery Sample");
  // History stays off the iPad.
  assert.equal(s.h.call({ action: "listLogReport", token: signed.token, store: "WZ" }).ok, false);
});
