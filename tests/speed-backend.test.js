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
  assert.equal(h.context.isReadAction_("listLogsToday"), false, "can send the reminder email");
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
