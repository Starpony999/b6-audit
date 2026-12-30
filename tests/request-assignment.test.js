import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHarness, objectsFrom } from "./gas-harness.js";

function sample(name) {
  return fs.readFileSync(new URL("./fixtures/email-samples/" + name, import.meta.url), "utf8");
}

function boot(h) {
  const created = h.call({
    action: "bootstrapAdmin",
    name: "Cassidy",
    email: "cassidy@example.com",
    password: "correct-horse",
    passwordConfirm: "correct-horse",
    bootstrapSecret: "setup-phrase-for-tests-only",
    store: "ALL",
  });
  assert.equal(created.ok, true, created.message);
  return created;
}

function addUser(h, token, fields) {
  const added = h.call(Object.assign({
    action: "addUser",
    token,
    password: "shared-secret",
    mustChangePassword: false,
  }, fields));
  assert.equal(added.ok, true, added.message);
  return added;
}

function login(h, email) {
  const session = h.call({ action: "login", email, password: "shared-secret" });
  assert.equal(session.ok, true, session.message);
  return session;
}

function donation(id, date) {
  return {
    id,
    from: "Cottleville <Cottleville@pizzaranch.com>",
    subject: "FW: Donation / Sponsorship Request Form Submission",
    html: sample("outlook-desktop-forward.html"),
    date: date || "2026-12-29T18:00:00.000Z",
  };
}

test("a store request to-do goes to the chosen manager and the GM, due 48 hours after receipt", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-12-30T15:00:00.000Z";
  const admin = boot(h);
  addUser(h, admin.token, { name: "Morgan", email: "morgan@example.com", role: "gm", store: "CPR" });
  addUser(h, admin.token, { name: "Riley", email: "riley@example.com", role: "manager", store: "CPR" });
  addUser(h, admin.token, { name: "Blair", email: "blair@example.com", role: "manager", store: "CPR" });
  const saved = h.call({
    action: "setRequestAssignmentSettings",
    token: admin.token,
    stores: { CPR: { donation: ["riley@example.com", "morgan@example.com"] } },
  });
  assert.equal(saved.ok, true, saved.message);
  const first = h.context.ingestEmailPayloadForTests_(donation("assign-1", "2026-12-29T05:30:00.000Z"));
  assert.equal(first.kind, "request");
  const again = h.context.ingestEmailPayloadForTests_(donation("assign-1"));
  assert.equal(again.skipped, true);
  const todos = objectsFrom(h.sheets.Todos).filter((todo) => todo.kind === "request");
  assert.equal(todos.length, 1);
  const assignees = String(todos[0].assignedTo).split(",").map((email) => email.trim().toLowerCase()).sort();
  assert.deepEqual(assignees, ["morgan@example.com", "riley@example.com"]);
  assert.equal(todos[0].dueDate, "2026-12-30");
  const riley = login(h, "riley@example.com");
  const morgan = login(h, "morgan@example.com");
  const blair = login(h, "blair@example.com");
  assert.equal(h.call({ action: "listMyTodos", token: riley.token }).todos.some((todo) => todo.todoId === todos[0].todoId), true);
  assert.equal(h.call({ action: "listMyTodos", token: morgan.token }).todos.some((todo) => todo.todoId === todos[0].todoId), true);
  assert.equal(h.call({ action: "listMyTodos", token: blair.token }).todos.some((todo) => todo.todoId === todos[0].todoId), false);
  const done = h.call({ action: "setTodoStatus", token: riley.token, todoId: todos[0].todoId, status: "complete" });
  assert.equal(done.ok, true, done.message);
  const closed = objectsFrom(h.sheets.Todos).find((todo) => todo.todoId === todos[0].todoId);
  assert.equal(closed.status, "complete");
  assert.equal(closed.completedByName, "Riley");
  const gmList = h.call({ action: "listMyTodos", token: morgan.token });
  assert.equal(gmList.todos.some((todo) => todo.todoId === todos[0].todoId), false);
  const seen = (gmList.completedRequests || []).find((todo) => todo.todoId === todos[0].todoId);
  assert.equal(!!seen, true);
  assert.equal(seen.completedByName, "Riley");
  assert.equal(!!seen.completedAt, true);
  const managerList = h.call({ action: "listMyTodos", token: riley.token });
  assert.equal((managerList.completedRequests || []).some((todo) => todo.todoId === todos[0].todoId), true);
  const outsider = h.call({ action: "listMyTodos", token: blair.token });
  assert.equal((outsider.completedRequests || []).some((todo) => todo.todoId === todos[0].todoId), false);
  assert.equal(outsider.todos.some((todo) => todo.todoId === todos[0].todoId), false);
});

test("request assignment settings are limited to admins and each store GM", () => {
  const h = createHarness();
  const admin = boot(h);
  addUser(h, admin.token, { name: "Willa", email: "willa@example.com", storeRoles: { WPR: "gm", CPR: "manager" } });
  addUser(h, admin.token, { name: "Riley", email: "riley@example.com", role: "manager", store: "CPR" });
  addUser(h, admin.token, { name: "Terry", email: "terry@example.com", role: "team", store: "CPR" });
  const willa = login(h, "willa@example.com");
  const visible = h.call({ action: "getRequestAssignmentSettings", token: willa.token });
  assert.equal(visible.ok, true, visible.message);
  assert.deepEqual(visible.stores.map((store) => store.code), ["WPR"]);
  const deniedStore = h.call({
    action: "setRequestAssignmentSettings",
    token: willa.token,
    stores: { CPR: { donation: ["riley@example.com"] } },
  });
  assert.equal(deniedStore.ok, false);
  const riley = login(h, "riley@example.com");
  assert.equal(h.call({ action: "getRequestAssignmentSettings", token: riley.token }).ok, false);
  const badPerson = h.call({
    action: "setRequestAssignmentSettings",
    token: admin.token,
    stores: { CPR: { catering: ["terry@example.com"] } },
  });
  assert.equal(badPerson.ok, false);
  const preview = h.call({
    action: "setRequestAssignmentSettings",
    token: admin.token,
    viewAs: { mode: "user", userId: willa.user && willa.user.userId },
    stores: { WPR: { donation: [] } },
  });
  assert.equal(preview.ok, false);
});

test("inactive choices fall back to the GM, and a store with no GM stays visible to managers", () => {
  const h = createHarness();
  const admin = boot(h);
  addUser(h, admin.token, { name: "Morgan", email: "morgan@example.com", role: "gm", store: "CPR" });
  addUser(h, admin.token, { name: "Riley", email: "riley@example.com", role: "manager", store: "CPR" });
  addUser(h, admin.token, { name: "Casey", email: "casey@example.com", role: "manager", store: "WPR" });
  assert.equal(h.call({
    action: "setRequestAssignmentSettings",
    token: admin.token,
    stores: { CPR: { donation: ["riley@example.com"] }, WPR: { donation: ["casey@example.com"] } },
  }).ok, true);
  const users = objectsFrom(h.sheets.Users);
  const rileyRow = users.find((row) => String(row.email).toLowerCase() === "riley@example.com");
  h.context.writeSheetFields_("Users", "userId", rileyRow.userId, { active: "FALSE" });
  h.context.ingestEmailPayloadForTests_(donation("fallback-gm"));
  const cpr = objectsFrom(h.sheets.Todos).find((todo) => todo.questionId === "fallback-gm");
  assert.equal(String(cpr.assignedTo).toLowerCase(), "morgan@example.com");

  const casey = users.find((row) => String(row.email).toLowerCase() === "casey@example.com");
  h.context.writeSheetFields_("Users", "userId", casey.userId, { active: "FALSE" });
  h.context.ingestEmailPayloadForTests_({
    id: "fallback-store",
    from: "Wentzville <wentzville@pizzaranch.com>",
    subject: "FW: Donation / Sponsorship Request Form Submission",
    html: sample("outlook-desktop-forward.html").replace(/Cottleville/g, "Wentzville"),
    date: "2026-12-29T18:00:00.000Z",
  });
  const wpr = objectsFrom(h.sheets.Todos).find((todo) => todo.questionId === "fallback-store");
  assert.equal(wpr.store, "WPR");
  assert.equal(String(wpr.assignedTo || ""), "");
});

test("needs review requests use the same assignees and 48 hour due date", () => {
  const h = createHarness();
  const admin = boot(h);
  addUser(h, admin.token, { name: "Morgan", email: "morgan@example.com", role: "gm", store: "WPR" });
  addUser(h, admin.token, { name: "Riley", email: "riley@example.com", role: "manager", store: "WPR" });
  h.call({
    action: "setRequestAssignmentSettings",
    token: admin.token,
    stores: { WPR: { catering: ["riley@example.com"] } },
  });
  const result = h.context.ingestEmailPayloadForTests_({
    id: "review-1",
    from: "Wentzville <wentzville@pizzaranch.com>",
    subject: "Catering Request Form Submission",
    html: "From: Pizza Ranch Admin <no-reply@mailgun.clickrain.net>\nSent: Monday, December 29, 2026 12:04 PM\nTo: Wentzville <wentzville@pizzaranch.com>\nSubject: Catering Request Form Submission\n<p>The form vendor changed this layout.</p>",
    date: "2026-12-29T18:00:00.000Z",
  });
  assert.equal(result.kind, "request");
  const todo = objectsFrom(h.sheets.Todos).find((row) => row.questionId === "review-1");
  assert.equal(todo.kind, "request_review");
  assert.match(String(todo.assignedTo), /riley@example.com/);
  assert.match(String(todo.assignedTo), /morgan@example.com/);
  assert.equal(todo.dueDate, "2026-12-31");
});
