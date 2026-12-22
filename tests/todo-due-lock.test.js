import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHarness, objectsFrom } from "./gas-harness.js";
import {
  isTodoDueDateLocked,
  todoDueDateCanEdit,
  todoDueDateLockedHtml,
  todoDueDateText,
} from "../js/todos.js";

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
  return {
    h,
    admin,
    pat: login(h, "pat@example.com"),
    tess: login(h, "tess@example.com"),
    brian: login(h, "brian@example.com"),
  };
}

function headersOf(sheet) {
  return (sheet._rows[0] || []).map((header) => String(header || "").trim());
}

test("due date lock helpers treat missing values as editable", () => {
  assert.equal(isTodoDueDateLocked(null), false);
  assert.equal(isTodoDueDateLocked({}), false);
  assert.equal(isTodoDueDateLocked({ due_date_locked: false }), false);
  assert.equal(isTodoDueDateLocked({ due_date_locked: "false" }), false);
  assert.equal(isTodoDueDateLocked({ due_date_locked: true }), true);
  assert.equal(isTodoDueDateLocked({ due_date_locked: "TRUE" }), true);
  assert.equal(isTodoDueDateLocked({ dueDateLocked: "yes" }), true);
  assert.equal(todoDueDateCanEdit({ due_date_locked: true }), false);
  assert.equal(todoDueDateCanEdit({ due_date_locked: false }), true);
  assert.equal(todoDueDateText({ dueDate: "2026-12-31" }, "Dec 31, 2026"), "Due: Dec 31, 2026");
  assert.equal(
    todoDueDateText({ due_date_locked: true }, "Dec 31, 2026"),
    "Due: Dec 31, 2026 · Due date locked",
  );
  const html = todoDueDateLockedHtml({ due_date_locked: true }, "Dec 31, 2026", (value) => value);
  assert.match(html, /todo-due-locked/);
  assert.match(html, /todo-due-lock-icon/);
  assert.match(html, /Due: Dec 31, 2026 · Due date locked/);
  assert.equal(html.includes('type="date"'), false);
  assert.equal(html.includes("Update due date"), false);
});

test("locked due dates hide the edit controls on To-Do cards and Reports", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  assert.match(html, /id="todoCreateDueLocked"/);
  assert.match(html, /Lock due date \(cannot be edited\)/);
  assert.match(app, /isTodoDueDateLocked/);
  assert.match(app, /todoDueDateCanEdit/);
  assert.match(app, /todoDueDateCanEdit\(todo\)/);
  assert.match(app, /todoDueDateLockedHtml/);
  assert.match(app, /todoDueDateText\(item, dueText\)/);
  assert.match(app, /This To-Do's due date is locked and cannot be edited\./);
  assert.equal(app.includes("Update due date"), false);
  assert.match(app, /todoDueDateEditor\(todo\)/);
  assert.match(css, /\.todo-due-locked/);
  assert.match(css, /\.todo-due-lock-icon/);
  assert.match(css, /\.todo-create-lock/);
});

test("creating a to-do stores due_date_locked and lists it as a boolean", () => {
  const { h, admin, brian, pat } = setupPeople();
  const unlocked = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    store: "WPR",
    title: "Open lids",
    assignedTo: "pat@example.com",
    dueDate: "2026-05-15",
    due_date_locked: false,
  });
  assert.equal(unlocked.ok, true, unlocked.message);
  assert.equal(unlocked.todo.due_date_locked, false);
  assert.equal(headersOf(h.sheets.Todos).includes("due_date_locked"), true);

  const locked = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    store: "WPR",
    title: "Locked lids",
    assignedTo: "pat@example.com",
    dueDate: "2026-05-20",
    due_date_locked: true,
  });
  assert.equal(locked.ok, true, locked.message);
  assert.equal(locked.todo.due_date_locked, true);
  const lockedRow = objectsFrom(h.sheets.Todos).find((todo) => todo.title === "Locked lids");
  assert.equal(String(lockedRow.due_date_locked).toLowerCase() === "true" || lockedRow.due_date_locked === true, true);

  const listed = h.call({ action: "listMyTodos", token: pat.token });
  const openTodo = listed.todos.find((todo) => todo.title === "Open lids");
  const lockedTodo = listed.todos.find((todo) => todo.title === "Locked lids");
  assert.equal(openTodo.due_date_locked, false);
  assert.equal(lockedTodo.due_date_locked, true);

  const report = h.call({ action: "getPastDueReport", token: admin.token });
  assert.equal(report.ok, true, report.message);
  const reportOpen = (report.items || []).find((item) => item.title === "Open lids");
  const reportLocked = (report.items || []).find((item) => item.title === "Locked lids");
  assert.equal(reportOpen.due_date_locked, false);
  assert.equal(reportLocked.due_date_locked, true);
});

test("separate completion copies keep the locked due date", () => {
  const { h, brian, pat, tess } = setupPeople();
  const separatePeople = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    store: "WPR",
    title: "Count the till",
    assignees: ["pat@example.com", "tess@example.com"],
    peopleMode: "everyone",
    dueDate: "2026-06-01",
    due_date_locked: true,
  });
  assert.equal(separatePeople.ok, true, separatePeople.message);
  assert.equal(separatePeople.count, 2);
  separatePeople.created.forEach((todo) => assert.equal(todo.due_date_locked, true));
  const peopleRows = objectsFrom(h.sheets.Todos).filter((todo) => todo.title === "Count the till");
  assert.equal(peopleRows.length, 2);
  peopleRows.forEach((row) => {
    assert.equal(row.due_date_locked === true || String(row.due_date_locked).toLowerCase() === "true", true);
  });

  const separateStores = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    stores: ["WPR", "CPR"],
    title: "Check the safe",
    assignees: ["pat@example.com"],
    storeMode: "each",
    dueDate: "2026-06-02",
    due_date_locked: true,
  });
  assert.equal(separateStores.ok, true, separateStores.message);
  assert.equal(separateStores.count, 2);
  separateStores.created.forEach((todo) => assert.equal(todo.due_date_locked, true));

  const shared = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    stores: ["WPR"],
    title: "Wipe the glass",
    assignees: ["pat@example.com", "tess@example.com"],
    peopleMode: "anyone",
    dueDate: "2026-06-03",
    due_date_locked: true,
  });
  assert.equal(shared.ok, true, shared.message);
  assert.equal(shared.count, 1);
  assert.equal(shared.todo.due_date_locked, true);
  const patSees = h.call({ action: "listMyTodos", token: pat.token }).todos.find((todo) => todo.title === "Wipe the glass");
  const tessSees = h.call({ action: "listMyTodos", token: tess.token }).todos.find((todo) => todo.title === "Wipe the glass");
  assert.equal(patSees.due_date_locked, true);
  assert.equal(tessSees.due_date_locked, true);
});

test("a locked due date cannot be edited, including by an admin", () => {
  const { h, admin, brian, pat } = setupPeople();
  const locked = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    store: "WPR",
    title: "Do not move",
    assignedTo: "pat@example.com",
    dueDate: "2026-05-15",
    due_date_locked: true,
  });
  assert.equal(locked.ok, true, locked.message);

  const byAssignee = h.call({
    action: "updateTodoDueDate",
    token: pat.token,
    todoId: locked.todo.todoId,
    dueDate: "2026-05-22",
  });
  assert.equal(byAssignee.ok, false);
  assert.equal(byAssignee.message, "This To-Do's due date is locked and cannot be edited.");
  assert.equal(objectsFrom(h.sheets.Todos).find((todo) => todo.title === "Do not move").dueDate, "2026-05-15");

  const byAdmin = h.call({
    action: "updateTodoDueDate",
    token: admin.token,
    todoId: locked.todo.todoId,
    dueDate: "2026-05-30",
  });
  assert.equal(byAdmin.ok, false);
  assert.equal(byAdmin.message, "This To-Do's due date is locked and cannot be edited.");
  assert.equal(objectsFrom(h.sheets.Todos).find((todo) => todo.title === "Do not move").dueDate, "2026-05-15");

  const unlocked = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    store: "WPR",
    title: "Can move",
    assignedTo: "pat@example.com",
    dueDate: "2026-05-15",
  });
  assert.equal(unlocked.todo.due_date_locked, false);
  const moved = h.call({
    action: "updateTodoDueDate",
    token: pat.token,
    todoId: unlocked.todo.todoId,
    dueDate: "2026-05-22",
  });
  assert.equal(moved.ok, true, moved.message);
  assert.equal(moved.dueDate, "2026-05-22");
  assert.equal(moved.due_date_locked, false);
  assert.equal(objectsFrom(h.sheets.Todos).find((todo) => todo.title === "Can move").dueDate, "2026-05-22");
});

test("sheet values TRUE and true both lock the due date", () => {
  const { h, brian, pat } = setupPeople();
  const created = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    store: "WPR",
    title: "Sheet lock",
    assignedTo: "pat@example.com",
    dueDate: "2026-05-15",
    due_date_locked: true,
  });
  const headers = headersOf(h.sheets.Todos);
  const lockCol = headers.indexOf("due_date_locked");
  const idCol = headers.indexOf("todoId");
  assert.ok(lockCol >= 0);
  const row = h.sheets.Todos._rows.find((cells, index) => index > 0 && String(cells[idCol]) === created.todo.todoId);
  row[lockCol] = "TRUE";
  const listed = h.call({ action: "listMyTodos", token: pat.token }).todos.find((todo) => todo.title === "Sheet lock");
  assert.equal(listed.due_date_locked, true);
  const blocked = h.call({
    action: "updateTodoDueDate",
    token: pat.token,
    todoId: created.todo.todoId,
    dueDate: "2026-05-18",
  });
  assert.equal(blocked.message, "This To-Do's due date is locked and cannot be edited.");
});
