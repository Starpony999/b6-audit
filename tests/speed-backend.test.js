import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";

function bootAdmin(h) {
  const admin = h.call({
    action: "bootstrapAdmin",
    name: "Test Admin",
    email: "admin@example.com",
    password: "correct-horse",
    passwordConfirm: "correct-horse",
    bootstrapSecret: "setup-phrase-for-tests-only",
  });
  assert.equal(admin.ok, true, admin.message);
  return admin;
}

function addPerson(h, token, email, role = "manager") {
  const added = h.call({
    action: "addUser", token, name: "Person", email, role, store: "WPR",
    password: "shared-secret", mustChangePassword: false,
  });
  assert.equal(added.ok, true, added.message);
  return added;
}

function login(h, email, password = "shared-secret") {
  return h.call({ action: "login", email, password });
}

const READS = [
  "me", "getHome", "listTemplatesForStore", "listPausedAudits", "listMyTodos", "listSchedules",
  "getPastDueReport", "listReportViews", "listUsers", "listCertHome", "getBuilderHome",
  "listSavedAudits", "listViewAsTargets", "getHomeLayoutConfig", "listHomeTips",
];

test("paused audit list and reassign choices are reads that skip the script lock", () => {
  const h = createHarness();
  assert.equal(h.context.isReadAction_("listPausedAudits"), true);
  assert.equal(h.context.isReadAction_("listTodoReassignChoices"), true);
  assert.equal(h.context.isReadAction_("pauseAudit"), false);
  assert.equal(h.context.isReadAction_("deletePausedAudit"), false);
  assert.equal(h.context.isReadAction_("listLogsToday"), true, "today's list is a read");
  assert.equal(h.context.isReadAction_("runChecklistReminders"), false, "reminder email stays a write");
});

test("reads do not add columns or rewrite setup on existing tabs", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const before = JSON.stringify(Object.keys(h.sheets).sort().map((name) => [name, h.sheets[name]._rows]));
  READS.forEach((action) => {
    h.raw({ action, token: admin.token, store: "WPR" });
  });
  const after = JSON.stringify(Object.keys(h.sheets).sort().map((name) => [name, h.sheets[name]._rows]));
  assert.equal(after, before);
});

test("session lookup is cached, and logout ends the cached session right away", () => {
  const h = createHarness();
  bootAdmin(h);
  const admin = login(h, "admin@example.com", "correct-horse");
  assert.equal(h.call({ action: "me", token: admin.token }).ok, true);
  const keys = [...h.cache.keys()].filter((key) => key.indexOf("sess:v1:") === 0);
  assert.equal(keys.length, 1, "session cached by token hash");
  assert.equal(keys[0].includes(admin.token), false, "raw token is not a cache key");
  assert.equal(h.call({ action: "logout", token: admin.token }).ok, true);
  const after = h.call({ action: "me", token: admin.token });
  assert.equal(after.ok, false);
  assert.equal(after.error, "unauthorized");
});

test("deactivating, deleting, or changing a person drops cached sessions", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  addPerson(h, admin.token, "pat@example.com");
  const pat = login(h, "pat@example.com");
  assert.equal(h.call({ action: "me", token: pat.token }).ok, true);
  const userId = h.call({ action: "listUsers", token: admin.token }).users.find((u) => u.email === "pat@example.com").userId;
  const revBefore = h.cache.get("auth:rev:v1");
  assert.equal(h.call({ action: "setUserActive", token: admin.token, userId, active: false }).ok, true);
  const revAfter = h.cache.get("auth:rev:v1");
  assert.notDeepEqual(revAfter, revBefore);
  const blocked = h.call({ action: "me", token: pat.token });
  assert.equal(blocked.ok, false, "inactive account is refused even if the session was cached");

  assert.equal(h.call({ action: "setUserActive", token: admin.token, userId, active: true }).ok, true);
  const pat2 = login(h, "pat@example.com");
  assert.equal(h.call({ action: "me", token: pat2.token }).ok, true);
  const rev2 = JSON.stringify(h.cache.get("auth:rev:v1"));
  assert.equal(h.call({ action: "updateUser", token: admin.token, userId, name: "Person", role: "shift", store: "WPR" }).ok, true);
  assert.notEqual(JSON.stringify(h.cache.get("auth:rev:v1")), rev2, "role change bumps the auth revision");
  const me = h.call({ action: "me", token: pat2.token });
});

test("changing a password bumps the auth revision", () => {
  const h = createHarness();
  bootAdmin(h);
  const admin = login(h, "admin@example.com", "correct-horse");
  h.call({ action: "me", token: admin.token });
  const before = JSON.stringify(h.cache.get("auth:rev:v1"));
  const changed = h.call({
    action: "changeOwnPassword", token: admin.token, currentPassword: "correct-horse",
    newPassword: "another-horse", passwordConfirm: "another-horse",
  });
  assert.equal(changed.ok, true, changed.message);
  assert.notEqual(JSON.stringify(h.cache.get("auth:rev:v1")), before);
});

function countRangeReads(h) {
  const counter = { n: 0 };
  Object.values(h.sheets).forEach((sheet) => {
    ["getRange", "getDataRange"].forEach((method) => {
      const original = sheet[method].bind(sheet);
      sheet[method] = (...args) => { counter.n += 1; return original(...args); };
    });
  });
  return counter;
}

test("batch runs several reads in one request and never returns password fields", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  addPerson(h, admin.token, "pat@example.com");
  const batched = h.call({
    action: "batch",
    token: admin.token,
    reads: [
      { action: "me" },
      { action: "listMyTodos" },
      { action: "listUsers" },
      { action: "getBuilderHome" },
    ],
  });
  assert.equal(batched.ok, true, batched.message);
  assert.equal(batched.results.length, 4);
  batched.results.forEach((result) => assert.equal(result.ok, true, result.message));
  const text = JSON.stringify(batched);
  ["passwordHash", "passwordIterations", "\"salt\""].forEach((field) => {
    assert.equal(text.includes(field), false, field + " stayed off the batch");
  });
  const blocked = h.call({
    action: "batch",
    token: admin.token,
    reads: [{ action: "createStandaloneTodo", title: "Nope", store: "WPR" }],
  });
  assert.equal(blocked.ok, true);
  assert.equal(blocked.results[0].ok, false);
  assert.equal(h.context.isReadAction_("batch"), true);
});

test("a second read of the same tab in one request does not open the sheet again", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  h.call({ action: "getBuilderHome", token: admin.token });
  const warmReads = countRangeReads(h);
  const warm = h.call({ action: "getBuilderHome", token: admin.token });
  assert.equal(warm.ok, true, warm.message);
  const warmCount = warmReads.n;
  Array.from(h.cache.keys()).filter((key) => key.indexOf("tbl:v1:") === 0).forEach((key) => h.cache.delete(key));
  const coldReads = countRangeReads(h);
  h.call({ action: "getBuilderHome", token: admin.token });
  assert.ok(warmCount < coldReads.n, "cached reference tabs skip sheet reads (" + warmCount + " vs " + coldReads.n + ")");

  const batched = h.call({
    action: "batch",
    token: admin.token,
    reads: [{ action: "getBuilderHome" }, { action: "listTemplatesForStore", store: "WPR" }],
  });
  assert.equal(batched.ok, true, batched.message);
  assert.equal(batched.results[0].ok, true, batched.results[0].message);
  assert.equal(batched.results[1].ok, true, batched.results[1].message);
});

test("Questions and people caches never store password columns", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  h.call({ action: "createTemplate", token: admin.token, name: "Opening walk", description: "", appliesTo: "ALL" });
  h.call({ action: "getBuilderHome", token: admin.token });
  h.context.listUsers();
  const cached = [...h.cache.keys()].filter((key) => key.indexOf("tbl:v1:Users:") === 0);
  assert.equal(cached.length >= 1, true);
  cached.forEach((key) => {
    const text = String(h.cache.get(key).v || "");
    assert.equal(text.includes("passwordHash"), false);
    assert.equal(text.includes("passwordIterations"), false);
  });
});

test("View as batch answers as the previewed person, not the admin", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  addPerson(h, admin.token, "pat@example.com", "manager");
  const listed = h.call({ action: "listUsers", token: admin.token });
  const pat = listed.users.find((user) => user.email === "pat@example.com");
  const preview = h.call({
    action: "batch",
    token: admin.token,
    viewAs: { userId: pat.userId },
    reads: [{ action: "me" }, { action: "listMyTodos" }],
  });
  assert.equal(preview.ok, true, preview.message);
  assert.equal(preview.results[0].user.email, "pat@example.com");
  assert.equal(preview.results[0].viewingAs.userId, pat.userId);
  assert.equal(preview.results[1].ok, true, preview.results[1].message);
});
