import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import { viewAsBlocks } from "../js/view-as.js";
import {
  applyTodoDueDate,
  canSaveTodoDueDate,
  createTodoDueDateConfirmController,
  hideTodoDueDateConfirm,
  isTodoDueDateLocked,
  paintTodoDueDateConfirm,
  todoDueDateCanEdit,
  todoDueDateChangeDecision,
  todoDueDateConfirmCopy,
  todoDueDateNeedsConfirm,
  todoDueDatesMatch,
  todoDueStateForDate,
} from "../js/todos.js";

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
const todosJs = fs.readFileSync(new URL("../js/todos.js", import.meta.url), "utf8");

function makeConfirmModal() {
  installDom();
  const modal = document.createElement("div");
  modal.id = "todoDueConfirmModal";
  modal.className = "modal";
  modal.hidden = true;
  const card = document.createElement("div");
  card.className = "modal-card";
  const title = document.createElement("h2");
  title.id = "todoDueConfirmTitle";
  const body = document.createElement("p");
  body.id = "todoDueConfirmText";
  const yes = document.createElement("button");
  yes.id = "todoDueConfirmYes";
  yes.type = "button";
  yes.textContent = "Yes";
  const cancel = document.createElement("button");
  cancel.id = "todoDueConfirmCancel";
  cancel.type = "button";
  cancel.textContent = "Cancel";
  card.append(title, body, yes, cancel);
  modal.appendChild(card);
  document.body.appendChild(modal);
  const confirm = createTodoDueDateConfirmController(modal);
  yes.addEventListener("click", () => confirm.accept());
  cancel.addEventListener("click", () => confirm.cancel());
  modal.addEventListener("click", (event) => {
    if (event.target === modal) confirm.cancel();
  });
  return { modal, yes, cancel, title, body, confirm };
}

test("To-Do cards no longer show an Update due date button", () => {
  assert.equal(html.includes("Update due date"), false);
  assert.equal(app.includes("Update due date"), false);
  assert.equal(todosJs.includes("Update due date"), false);
  assert.match(html, /id="todoDueConfirmModal"/);
  assert.match(html, /id="todoDueConfirmYes"/);
  assert.match(html, />Yes</);
  assert.match(html, /id="todoDueConfirmCancel"/);
  assert.match(html, />Cancel</);
  assert.match(app, /todoDueDateEditor\(todo\)/);
  assert.match(app, /todoDueDateChangeDecision/);
  assert.match(app, /createTodoDueDateConfirmController/);
  assert.match(app, /applyTodoDueDateInPlace/);
  assert.doesNotMatch(app, /saveDueDate\(todo\.todoId\)/);
  const saveStart = app.indexOf("async function saveDueDate(");
  const saveEnd = app.indexOf("async function completeTodo(");
  assert.ok(saveStart >= 0 && saveEnd > saveStart);
  const saveDue = app.slice(saveStart, saveEnd);
  assert.match(saveDue, /applyTodoDueDateInPlace/);
  assert.equal(saveDue.includes("loadMyTodos"), false);
  assert.match(saveDue, /Due date updated\./);
});

test("changing a due date asks for confirmation unless the date is unchanged", () => {
  assert.equal(todoDueDatesMatch("2026-05-15", "2026-05-15"), true);
  assert.equal(todoDueDateNeedsConfirm("2026-05-15", "2026-05-15"), false);
  assert.equal(todoDueDateNeedsConfirm("2026-05-15", "2026-05-22"), true);
  assert.equal(todoDueDateNeedsConfirm("2026-05-15", ""), false);

  const copy = todoDueDateConfirmCopy("2026-05-15", "2026-05-22");
  assert.equal(copy.title, "Change due date?");
  assert.equal(copy.yes, "Yes");
  assert.equal(copy.cancel, "Cancel");
  assert.match(copy.body, /Are you sure you want to change the due date/);
  assert.match(copy.body, /May 15, 2026/);
  assert.match(copy.body, /May 22, 2026/);

  const todo = { todoId: "t1", dueDate: "2026-05-15" };
  assert.deepEqual(todoDueDateChangeDecision(todo, "2026-05-15", false), {
    action: "ignore",
    previous: "2026-05-15",
    next: "2026-05-15",
  });
  assert.equal(todoDueDateChangeDecision(todo, "2026-05-22", false).action, "confirm");
  assert.equal(todoDueDateChangeDecision(todo, "", false).reason, "empty");
});

test("locked due dates and View as cannot save a due date change", () => {
  const locked = { todoId: "t2", dueDate: "2026-05-15", due_date_locked: true };
  const open = { todoId: "t3", dueDate: "2026-05-15", due_date_locked: false };
  assert.equal(isTodoDueDateLocked(locked), true);
  assert.equal(todoDueDateCanEdit(locked), false);
  assert.equal(canSaveTodoDueDate(locked, false), false);
  assert.equal(canSaveTodoDueDate(open, false), true);
  assert.equal(canSaveTodoDueDate(open, { mode: "user" }), false);
  assert.equal(todoDueDateChangeDecision(locked, "2026-05-22", false).reason, "locked");
  assert.equal(todoDueDateChangeDecision(open, "2026-05-22", { mode: "user" }).reason, "view-as");
  assert.equal(viewAsBlocks("updateTodoDueDate"), true);
  assert.match(app, /canSaveTodoDueDate\(todo, state\.viewingAs\)/);
  assert.match(app, /input\.disabled = true/);
  assert.match(app, /noteViewAsBlocked\(\)/);
});

test("Yes saves the new due date and Cancel restores the previous date", async () => {
  const { modal, yes, cancel, title, body, confirm } = makeConfirmModal();
  const input = document.createElement("input");
  input.type = "date";
  input.value = "2026-05-22";
  const todo = { todoId: "t4", dueDate: "2026-05-15", dueState: "upcoming" };

  const pendingCancel = confirm.ask(todo.dueDate, input.value);
  assert.equal(modal.hidden, false);
  assert.equal(title.textContent, "Change due date?");
  assert.match(body.textContent, /May 15, 2026/);
  assert.match(body.textContent, /May 22, 2026/);
  assert.equal(yes.textContent, "Yes");
  assert.equal(cancel.textContent, "Cancel");
  cancel.click();
  assert.equal(await pendingCancel, false);
  assert.equal(modal.hidden, true);
  input.value = todo.dueDate;
  assert.equal(input.value, "2026-05-15");
  assert.equal(todo.dueDate, "2026-05-15");

  input.value = "2026-05-22";
  const pendingYes = confirm.ask(todo.dueDate, input.value);
  yes.click();
  assert.equal(await pendingYes, true);
  assert.equal(modal.hidden, true);
  applyTodoDueDate(todo, input.value, "2026-05-20");
  assert.equal(todo.dueDate, "2026-05-22");
  assert.equal(todo.dueState, "upcoming");
  assert.equal(todoDueStateForDate("2026-05-20", "2026-05-20"), "today");
  assert.equal(todoDueStateForDate("2026-05-19", "2026-05-20"), "past");
});

test("dismissing the due date prompt counts as Cancel", async () => {
  const { modal, confirm } = makeConfirmModal();
  paintTodoDueDateConfirm(modal, "2026-06-01", "2026-06-08");
  assert.equal(confirm.isOpen(), true);
  const pending = confirm.ask("2026-06-01", "2026-06-08");
  confirm.cancel();
  assert.equal(await pending, false);
  hideTodoDueDateConfirm(modal);
  assert.equal(modal.hidden, true);
  assert.match(app, /if \(!accepted\) \{\s*input\.value = decision\.previous;/);
  assert.match(app, /confirm\.cancel\(\)/);
  assert.match(css, /\.todo-card-actions \.todo-due-edit/);
});
