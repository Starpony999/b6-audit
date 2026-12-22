import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHarness, objectsFrom } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import { VIEW_AS_BLOCKED_MESSAGE, viewAsBlocks } from "../js/view-as.js";
import {
  canPostTodoUpdate,
  renderReportTodoUpdates,
  renderTodoUpdates,
  shouldShowTodoUpdates,
} from "../js/todo-updates.js";
import { isMineTodo, isOtherTodo } from "../js/todos.js";

installDom();

function bootAdmin(h) {
  const admin = h.call({
    action: "bootstrapAdmin",
    name: "Cassidy",
    email: "cassidy@example.com",
    password: "correct-horse",
    passwordConfirm: "correct-horse",
    bootstrapSecret: "setup-phrase-for-tests-only",
  });
  assert.equal(admin.ok, true, admin.message);
  return admin;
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

function setupPeople() {
  const h = createHarness();
  const admin = bootAdmin(h);
  addUser(h, admin.token, { name: "Pat", email: "pat@example.com", storeRoles: { WPR: "team", CPR: "team" } });
  addUser(h, admin.token, { name: "Tess", email: "tess@example.com", storeRoles: { WPR: "trainer" } });
  addUser(h, admin.token, { name: "Brian", email: "brian@example.com", storeRoles: { WPR: "manager", CPR: "manager" } });
  addUser(h, admin.token, { name: "Gina", email: "gina@example.com", storeRoles: { WPR: "gm", CPR: "gm" } });
  addUser(h, admin.token, { name: "Omar", email: "omar@example.com", storeRoles: { SPZ: "manager" } });
  return {
    h,
    admin,
    pat: login(h, "pat@example.com"),
    tess: login(h, "tess@example.com"),
    brian: login(h, "brian@example.com"),
    gina: login(h, "gina@example.com"),
    omar: login(h, "omar@example.com"),
  };
}

function createTodo(h, token, fields) {
  const created = h.call(Object.assign({
    action: "createStandaloneTodo",
    token,
    dueDate: "2026-03-15",
  }, fields));
  assert.equal(created.ok, true, created.message);
  return created.todo;
}

function listedTodo(h, token, title) {
  const listed = h.call({ action: "listMyTodos", token });
  assert.equal(listed.ok, true, listed.message);
  return listed.todos.find((todo) => todo.title === title);
}

test("TodoUpdates is created with the append-only headers, and list calls attach updates once", () => {
  const { h, brian, pat } = setupPeople();
  const todo = createTodo(h, brian.token, { store: "WPR", title: "Restock lids", assignedTo: "pat@example.com" });
  const listed = h.call({ action: "listMyTodos", token: pat.token });
  assert.equal(listed.ok, true, listed.message);
  assert.ok(h.sheets.TodoUpdates);
  const headers = h.sheets.TodoUpdates._rows[0].map((cell) => String(cell || "").trim());
  ["id", "todo_id", "author_email", "author_name", "text", "created_at"].forEach((header) => {
    assert.equal(headers.includes(header), true, header);
  });
  const row = listed.todos.find((item) => item.todoId === todo.todoId);
  assert.deepEqual(row.updates, []);
  assert.equal(row.canPostUpdate, true);
});

test("only assigned people can post, including shared and store-wide to-dos", () => {
  const { h, admin, brian, pat, tess, omar } = setupPeople();
  const own = createTodo(h, brian.token, { store: "WPR", title: "Pat lids", assignedTo: "PAT@example.com" });
  const shared = createTodo(h, brian.token, {
    store: "WPR",
    title: "Shared wipe",
    assignees: ["pat@example.com", "tess@example.com"],
    peopleMode: "anyone",
  });
  const storeWide = createTodo(h, brian.token, { store: "WPR", title: "WPR unassigned", assignedTo: "" });

  const posted = h.call({
    action: "addTodoUpdate",
    token: pat.token,
    todoId: own.todoId,
    text: "  Counted the lids.  ",
    created_at: "1999-01-01T00:00:00.000Z",
    author_email: "someone-else@example.com",
    author_name: "Not Pat",
  });
  assert.equal(posted.ok, true, posted.message);
  assert.equal(posted.update.text, "Counted the lids.");
  assert.equal(posted.update.author_email, "pat@example.com");
  assert.equal(posted.update.author_name, "Pat");
  assert.equal(posted.update.todo_id, own.todoId);
  assert.equal(posted.update.created_at, "2026-04-01T15:00:00.000Z");
  assert.equal(posted.update.id.length > 0, true);

  const tessShared = h.call({
    action: "addTodoUpdate",
    token: tess.token,
    todoId: shared.todoId,
    text: "Glass is done.",
  });
  assert.equal(tessShared.ok, true, tessShared.message);

  const managerStore = h.call({
    action: "addTodoUpdate",
    token: brian.token,
    todoId: storeWide.todoId,
    text: "Store walk started.",
  });
  assert.equal(managerStore.ok, true, managerStore.message);

  const managerOnPat = h.call({
    action: "addTodoUpdate",
    token: brian.token,
    todoId: own.todoId,
    text: "I am not assigned.",
  });
  assert.equal(managerOnPat.error, "forbidden");
  assert.match(managerOnPat.message, /assigned to this to-do/);

  const otherStore = h.call({
    action: "addTodoUpdate",
    token: omar.token,
    todoId: own.todoId,
    text: "Wrong store.",
  });
  assert.equal(otherStore.ok, false);

  const adminOnPat = h.call({
    action: "addTodoUpdate",
    token: admin.token,
    todoId: own.todoId,
    text: "Admin is not assigned.",
  });
  assert.equal(adminOnPat.error, "forbidden");

  const listed = listedTodo(h, brian.token, "Pat lids");
  assert.equal(listed.canPostUpdate, false);
  assert.equal(listed.updates.length, 1);
  assert.equal(listed.updates[0].text, "Counted the lids.");
  assert.equal(isOtherTodo(listed, "brian@example.com"), true);
  assert.equal(isMineTodo(listedTodo(h, pat.token, "Pat lids"), "pat@example.com"), true);
});

test("posted updates stay immutable, server-dated, and visible on Reports", () => {
  const { h, admin, brian, pat } = setupPeople();
  const todo = createTodo(h, brian.token, { store: "WPR", title: "Fix mats", assignedTo: "pat@example.com" });
  h.context.B6_TEST_NOW = "2026-04-01T15:00:00.000Z";
  const first = h.call({ action: "addTodoUpdate", token: pat.token, todoId: todo.todoId, text: "Started." });
  h.context.B6_TEST_NOW = "2026-04-01T16:30:00.000Z";
  const second = h.call({
    action: "addTodoUpdate",
    token: pat.token,
    todoId: todo.todoId,
    text: "Line one\nLine two",
  });
  assert.equal(first.ok, true, first.message);
  assert.equal(second.ok, true, second.message);
  assert.equal(first.update.created_at, "2026-04-01T15:00:00.000Z");
  assert.equal(second.update.created_at, "2026-04-01T16:30:00.000Z");

  const empty = h.call({ action: "addTodoUpdate", token: pat.token, todoId: todo.todoId, text: "   " });
  assert.equal(empty.error, "bad-request");
  const tooLong = h.call({
    action: "addTodoUpdate",
    token: pat.token,
    todoId: todo.todoId,
    text: "x".repeat(2001),
  });
  assert.equal(tooLong.error, "bad-request");

  ["updateTodoUpdate", "editTodoUpdate", "deleteTodoUpdate"].forEach((action) => {
    const denied = h.call({ action, token: pat.token, id: first.update.id, text: "changed" });
    assert.equal(denied.error, "unknown-action", action);
  });

  const rows = objectsFrom(h.sheets.TodoUpdates);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].text, "Started.");
  assert.equal(rows[1].text, "Line one\nLine two");

  const listed = listedTodo(h, pat.token, "Fix mats");
  assert.deepEqual(listed.updates.map((item) => item.text), ["Started.", "Line one\nLine two"]);

  const report = h.call({ action: "getPastDueReport", token: admin.token });
  assert.equal(report.ok, true, report.message);
  const item = (report.items || []).find((row) => row.todoId === todo.todoId);
  assert.equal(item.updates.length, 2);
  assert.equal(item.updates[1].text, "Line one\nLine two");
});

test("View as can read updates and cannot post them", () => {
  const { h, admin, brian, pat } = setupPeople();
  const todo = createTodo(h, brian.token, { store: "WPR", title: "Pat lids", assignedTo: "pat@example.com" });
  const posted = h.call({ action: "addTodoUpdate", token: pat.token, todoId: todo.todoId, text: "On it." });
  assert.equal(posted.ok, true, posted.message);
  assert.equal(viewAsBlocks("addTodoUpdate"), true);

  const brianId = objectsFrom(h.sheets.Users).find((row) => row.email === "brian@example.com").userId;
  const preview = h.call({
    action: "listMyTodos",
    token: admin.token,
    viewAs: { userId: brianId },
  });
  assert.equal(preview.ok, true, preview.message);
  const seen = preview.todos.find((row) => row.todoId === todo.todoId);
  assert.equal(seen.updates[0].text, "On it.");

  const blocked = h.call({
    action: "addTodoUpdate",
    token: admin.token,
    viewAs: { userId: brianId },
    todoId: todo.todoId,
    text: "Preview should not save.",
  });
  assert.equal(blocked.error, "view-as-readonly");
  assert.equal(blocked.message, VIEW_AS_BLOCKED_MESSAGE);
  assert.equal(objectsFrom(h.sheets.TodoUpdates).length, 1);
});

test("To-Do cards and Reports render dated read-only updates, and only assignees get the composer", () => {
  const assigned = {
    todoId: "todo-1",
    assignedTo: "pat@example.com",
    canPostUpdate: true,
    updates: [{
      id: "u1",
      todo_id: "todo-1",
      author_email: "pat@example.com",
      author_name: "Pat",
      text: "Need <b>lids</b>\nAisle 2",
      created_at: "2026-12-22T00:30:00.000Z",
    }],
  };
  const other = Object.assign({}, assigned, { canPostUpdate: false, assignedTo: "pat@example.com" });
  const user = { email: "pat@example.com" };
  const manager = { email: "brian@example.com" };

  assert.equal(shouldShowTodoUpdates(assigned, user, false), true);
  assert.equal(canPostTodoUpdate(assigned, user, false), true);
  assert.equal(canPostTodoUpdate(assigned, user, { mode: "user" }), false);
  assert.equal(canPostTodoUpdate(other, manager, false), false);
  assert.equal(shouldShowTodoUpdates(other, manager, false), true);

  const host = document.createElement("div");
  const mine = renderTodoUpdates(assigned, { canPost: true });
  host.appendChild(mine);
  assert.match(mine.textContent, /Updates \(1\)/);
  assert.match(mine.textContent, /Pat/);
  assert.match(mine.textContent, /Dec 21, 2026 · 6:30 PM/);
  assert.match(mine.textContent, /Need <b>lids<\/b>/);
  assert.equal(mine.querySelector(".todo-update-text").textContent, "Need <b>lids</b>\nAisle 2");
  assert.equal(mine.querySelector("textarea") != null, true);
  assert.equal(mine.querySelector("button").textContent, "Post update");
  assert.equal(mine.textContent.includes("Edit"), false);
  assert.equal(mine.textContent.includes("Delete"), false);

  const preview = renderTodoUpdates(assigned, { canPost: false });
  assert.equal(preview.querySelector("textarea"), null);
  assert.equal(preview.querySelector("button"), null);

  const report = renderReportTodoUpdates(assigned);
  assert.equal(report.tagName, "DETAILS");
  assert.match(report.textContent, /1 update/);
  assert.equal(report.querySelector("textarea"), null);
  assert.equal(renderReportTodoUpdates({ updates: [] }), null);

  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  const code = fs.readFileSync(new URL("../apps-script/Code.gs", import.meta.url), "utf8");
  assert.match(app, /renderTodoUpdates\(/);
  assert.match(app, /renderReportTodoUpdates\(/);
  assert.match(app, /addTodoUpdate/);
  assert.match(css, /\.todo-update-text \{[^}]*white-space:\s*pre-wrap/);
  assert.match(css, /\.todo-updates \{[^}]*box-sizing:\s*border-box/);
  assert.doesNotMatch(code, /function updateTodoUpdate_|function deleteTodoUpdate_|function editTodoUpdate_/);
});
