import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHarness, objectsFrom } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import {
  CANT_DO_MIN_CHARS,
  buildClosedUndoNotice,
  cantDoCommentReady,
  cantDoCounterText,
  openCantDoPrompt,
  replaceInPlace,
} from "../js/todo-status.js";

installDom();

const SHORT_REASON = "Too short to explain the block.";
const LONG_REASON = "The walk-in cooler is locked and nobody on shift has the key.";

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
  addUser(h, admin.token, { name: "Pat", email: "pat@example.com", storeRoles: { WPR: "team" } });
  addUser(h, admin.token, { name: "Brian", email: "brian@example.com", storeRoles: { WPR: "manager" } });
  return {
    h,
    admin,
    pat: login(h, "pat@example.com"),
    brian: login(h, "brian@example.com"),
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

function submitForm(form) {
  const event = {
    type: "submit",
    preventDefault() { this.defaultPrevented = true; },
  };
  form.dispatchEvent(event);
  return event;
}

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

test("Can't do comments under 50 trimmed characters are rejected on the page", () => {
  assert.equal(CANT_DO_MIN_CHARS, 50);
  assert.equal(cantDoCommentReady(""), false);
  assert.equal(cantDoCommentReady("   "), false);
  assert.equal(cantDoCommentReady(SHORT_REASON), false);
  assert.equal(cantDoCommentReady("x".repeat(49)), false);
  assert.equal(cantDoCommentReady("  " + "x".repeat(49) + "  "), false);
  assert.equal(cantDoCommentReady("x".repeat(50)), true);
  assert.equal(cantDoCommentReady("  " + LONG_REASON + "  "), true);
  assert.equal(cantDoCounterText("short"), "5 / 50 characters minimum");
  assert.equal(cantDoCounterText("  " + "abcd" + "  "), "4 / 50 characters minimum");
});

test("the Can't do prompt stays closed to save until the reason is long enough, and Cancel leaves status alone", async () => {
  const host = document.createElement("div");
  host.className = "card";
  document.body.appendChild(host);
  let confirmed = "";
  let cancelled = false;
  const form = openCantDoPrompt(host, {
    todo: { todoId: "todo-1", title: "Fix mats", status: "in_progress" },
    onConfirm(comment) { confirmed = comment; },
    onCancel() { cancelled = true; },
  });
  const input = form.querySelector("textarea");
  const save = form.querySelector(".cant-do-confirm");
  const cancel = form.querySelector(".cant-do-cancel");
  const counter = form.querySelector(".cant-do-count");
  assert.equal(save.disabled, true);
  assert.equal(counter.textContent, "0 / 50 characters minimum");

  input.value = "  " + SHORT_REASON + "  ";
  input.dispatchEvent({ type: "input" });
  assert.equal(save.disabled, true);
  assert.match(counter.textContent, /\/ 50 characters minimum/);
  submitForm(form);
  await settle();
  assert.equal(confirmed, "");
  assert.equal(host.querySelector(".cant-do-prompt") != null, true);

  input.value = LONG_REASON;
  input.dispatchEvent({ type: "input" });
  assert.equal(save.disabled, false);
  assert.equal(counter.textContent, LONG_REASON.length + " / 50 characters minimum");

  cancel.click();
  assert.equal(cancelled, true);
  assert.equal(confirmed, "");
  assert.equal(host.querySelector(".cant-do-prompt"), null);
  host.remove();
});

test("a 50-character Can't do reason is sent from the prompt", async () => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  let confirmed = "";
  const form = openCantDoPrompt(host, {
    todo: { todoId: "todo-2", title: "Restock lids" },
    onConfirm(comment) { confirmed = comment; },
  });
  const input = form.querySelector("textarea");
  input.value = "  " + LONG_REASON + "  ";
  input.dispatchEvent({ type: "input" });
  submitForm(form);
  await settle();
  assert.equal(confirmed, LONG_REASON);
  assert.equal(host.querySelector(".cant-do-prompt"), null);
  host.remove();
});

test("closing a task leaves a one-line notice with the name, status, and Undo, and Undo restores the card in place", async () => {
  const list = document.createElement("div");
  list.id = "todoStatusList";
  document.body.appendChild(list);

  const card = document.createElement("div");
  card.className = "card";
  card.setAttribute("data-todo-id", "todo-3");
  card.textContent = "Full card for Sweep lobby";
  list.appendChild(card);

  let restored = false;
  const notice = buildClosedUndoNotice({
    todo: { todoId: "todo-3", title: "Sweep lobby" },
    status: "complete",
    async onUndo() {
      restored = true;
      const back = document.createElement("div");
      back.className = "card";
      back.setAttribute("data-todo-id", "todo-3");
      back.textContent = "Full card for Sweep lobby";
      replaceInPlace(notice, back);
    },
  });
  replaceInPlace(card, notice);

  assert.equal(list.querySelector(".card[data-todo-id=todo-3]"), null);
  assert.equal(list.querySelector(".todo-closed-notice .todo-closed-name").textContent, "Sweep lobby");
  assert.equal(list.querySelector(".todo-closed-status").textContent, "Complete");
  assert.equal(list.querySelector(".todo-closed-undo").textContent, "Undo");
  assert.match(list.textContent, /Sweep lobby/);
  assert.match(list.textContent, /Complete/);
  assert.match(list.textContent, /Undo/);

  list.querySelector(".todo-closed-undo").click();
  await settle();
  assert.equal(restored, true);
  assert.equal(list.querySelector(".todo-closed-notice"), null);
  assert.equal(list.querySelector("[data-todo-id=todo-3]").textContent, "Full card for Sweep lobby");

  const cantNotice = buildClosedUndoNotice({
    todo: { todoId: "todo-4", title: "Fix mats" },
    status: "cant_do",
  });
  assert.equal(cantNotice.querySelector(".todo-closed-status").textContent, "Can't do");
  list.remove();
});

test("the backend rejects a short Can't do comment and saves a long one", () => {
  const { h, admin, pat, brian } = setupPeople();
  const todo = createTodo(h, brian.token, {
    store: "WPR",
    title: "Fix mats",
    assignedTo: "pat@example.com",
  });
  h.call({ action: "setTodoStatus", token: pat.token, todoId: todo.todoId, status: "in_progress" });

  const missing = h.call({ action: "setTodoStatus", token: pat.token, todoId: todo.todoId, status: "cant_do" });
  assert.equal(missing.ok, false);
  assert.match(String(missing.message || ""), /50 characters/);
  assert.equal(String(objectsFrom(h.sheets.Todos)[0].status), "in_progress");

  const short = h.call({
    action: "setTodoStatus",
    token: pat.token,
    todoId: todo.todoId,
    status: "Can't do",
    comment: "  " + SHORT_REASON + "  ",
  });
  assert.equal(short.ok, false);
  assert.match(String(short.message || ""), /50 characters/);
  assert.equal(String(objectsFrom(h.sheets.Todos)[0].status), "in_progress");

  const saved = h.call({
    action: "setTodoStatus",
    token: pat.token,
    todoId: todo.todoId,
    status: "cant_do",
    comment: "  " + LONG_REASON + "  ",
  });
  assert.equal(saved.ok, true, saved.message);
  assert.equal(saved.status, "cant_do");
  assert.equal(saved.cantDoReason, LONG_REASON);
  const row = objectsFrom(h.sheets.Todos)[0];
  assert.equal(String(row.status), "cant_do");
  assert.equal(String(row.cantDoReason), LONG_REASON);

  const updates = objectsFrom(h.sheets.TodoUpdates);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].todo_id, todo.todoId);
  assert.match(String(updates[0].text), /Can't do:/);
  assert.match(String(updates[0].text), new RegExp(LONG_REASON.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

  const report = h.call({ action: "getPastDueReport", token: admin.token });
  assert.equal(report.ok, true, report.message);
  const closed = (report.items || []).find((item) => item.todoId === todo.todoId);
  assert.equal(closed.status, "cant_do");
  assert.equal(closed.cantDoReason, LONG_REASON);
  assert.equal((closed.updates || []).some((update) => String(update.text).indexOf(LONG_REASON) !== -1), true);

  const undone = h.call({
    action: "setTodoStatus",
    token: pat.token,
    todoId: todo.todoId,
    status: "in_progress",
  });
  assert.equal(undone.ok, true, undone.message);
  assert.equal(String(objectsFrom(h.sheets.Todos)[0].status), "in_progress");
});

test("undoing Complete on a reported-question to-do reopens the linked report", () => {
  const { h, admin } = setupPeople();
  h.call({ action: "listMyTodos", token: admin.token });
  if (!h.sheets.CertReports) {
    h.sheets.CertReports = h.seed("CertReports", [
      "report_id", "cert_id", "cert_name", "question_id", "question_text", "answer_key",
      "reason", "details", "reporter_email", "reporter_name", "store", "created_at",
      "status", "resolved_by", "resolved_at", "todo_id",
    ]);
  }
  const headers = h.sheets.Todos._rows[0];
  ["kind", "reportId", "assignedRole"].forEach((name) => {
    if (headers.indexOf(name) === -1) headers.push(name);
  });
  const row = headers.map(() => "");
  const set = (name, value) => { row[headers.indexOf(name)] = value; };
  set("todoId", "cert-todo-1");
  set("title", "Review reported question");
  set("assignedRole", "admin");
  set("store", "WPR");
  set("status", "todo");
  set("kind", "cert_report");
  set("reportId", "report-1");
  h.sheets.Todos._rows.push(row);
  const reportHeaders = h.sheets.CertReports._rows[0];
  const report = reportHeaders.map(() => "");
  const setReport = (name, value) => { report[reportHeaders.indexOf(name)] = value; };
  setReport("report_id", "report-1");
  setReport("status", "open");
  setReport("todo_id", "cert-todo-1");
  h.sheets.CertReports._rows.push(report);

  const done = h.call({ action: "setTodoStatus", token: admin.token, todoId: "cert-todo-1", status: "complete" });
  assert.equal(done.ok, true, done.message);
  assert.equal(objectsFrom(h.sheets.CertReports)[0].status, "resolved");

  const undone = h.call({ action: "setTodoStatus", token: admin.token, todoId: "cert-todo-1", status: "todo" });
  assert.equal(undone.ok, true, undone.message);
  assert.equal(String(objectsFrom(h.sheets.Todos).find((item) => item.todoId === "cert-todo-1").status), "todo");
  assert.equal(objectsFrom(h.sheets.CertReports)[0].status, "open");
  assert.equal(String(objectsFrom(h.sheets.CertReports)[0].resolved_by || ""), "");
});

test("Complete still saves without a Can't do comment", () => {
  const { h, pat, brian } = setupPeople();
  const todo = createTodo(h, brian.token, {
    store: "WPR",
    title: "Sweep lobby",
    assignedTo: "pat@example.com",
  });
  const done = h.call({ action: "setTodoStatus", token: pat.token, todoId: todo.todoId, status: "complete" });
  assert.equal(done.ok, true, done.message);
  assert.equal(String(objectsFrom(h.sheets.Todos)[0].status), "complete");
});

test("To-Dos and Reports ask for the Can't do reason and replace a closed card with Undo", () => {
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  const todos = fs.readFileSync(new URL("../js/todos.js", import.meta.url), "utf8");
  assert.match(app, /openCantDoPrompt\(/);
  assert.match(app, /buildClosedUndoNotice\(/);
  assert.match(app, /comment/);
  assert.match(app, /requestCantDo/);
  assert.match(app, /todo-closed-notice|buildMyTodoUndoNotice/);
  assert.match(css, /\.todo-closed-notice \{[^}]*flex-wrap:\s*wrap/);
  assert.match(css, /\.cant-do-prompt textarea \{[^}]*min-height:\s*96px/);
  assert.match(todos, /TODO_STATUS_FILTERS/);
});
