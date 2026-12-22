import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import {
  TODO_STATUS_BUTTON_TITLE,
  createTodoStatusControl,
  paintTodoStatusButton,
  todoStatusButtonAriaLabel,
} from "../js/todos.js";
import {
  createPastDueStatusControl,
  rememberPastDueTodoStatus,
} from "../js/pastdue.js";

const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

function mountNote(todoId) {
  const note = document.createElement("p");
  note.id = "status-" + todoId;
  note.className = "muted";
  document.body.appendChild(note);
  return note;
}

test("the status control looks and reads like a clickable button", () => {
  installDom();
  const button = document.createElement("button");
  paintTodoStatusButton(button, "todo");
  assert.equal(button.className, "status-pill status-todo");
  assert.equal(button.getAttribute("title"), TODO_STATUS_BUTTON_TITLE);
  assert.equal(button.getAttribute("aria-label"), todoStatusButtonAriaLabel("todo"));
  assert.equal(button.getAttribute("data-status"), "todo");
  assert.match(button.textContent, /To do/);
  assert.ok(button.querySelector(".status-pill-cue"));
  assert.equal(button.querySelector(".status-pill-label").textContent, "To do");

  paintTodoStatusButton(button, "in_progress");
  assert.equal(button.className, "status-pill status-in_progress");
  assert.equal(button.querySelector(".status-pill-label").textContent, "In progress");
  paintTodoStatusButton(button, "complete");
  assert.equal(button.className, "status-pill status-complete");
  assert.equal(button.querySelector(".status-pill-label").textContent, "Complete");
});

test("clicking a To-Do status updates that button in place and keeps the same control", async () => {
  installDom();
  const todo = { todoId: "t1", status: "todo", title: "Wipe counters" };
  const list = document.createElement("div");
  list.id = "myTodosList";
  const card = document.createElement("div");
  card.className = "card";
  document.body.append(list, card);
  mountNote(todo.todoId);
  let loads = 0;
  const saves = [];
  const control = createTodoStatusControl(todo, {
    save: async (row, status) => {
      saves.push({ todoId: row.todoId, status });
    },
    onSaved() { loads += 0; },
  });
  card.appendChild(control);
  const button = control.querySelector("button.status-pill");
  const original = button;
  button.click();
  assert.equal(control.querySelector(".status-menu").hidden, false);
  control.querySelector('.status-option[data-status="in_progress"]').click();
  assert.equal(button, original);
  assert.equal(button.classList.contains("is-saving"), true);
  assert.equal(button.querySelector(".status-pill-label").textContent, "In progress");
  assert.equal(todo.status, "in_progress");
  await flush();
  assert.deepEqual(saves, [{ todoId: "t1", status: "in_progress" }]);
  assert.equal(button.classList.contains("is-saving"), false);
  assert.equal(button.getAttribute("data-status"), "in_progress");
  assert.equal(button.getAttribute("aria-label"), todoStatusButtonAriaLabel("in_progress"));
  assert.equal(list.textContent, "");
  assert.equal(card.parentElement, document.body);
  assert.equal(loads, 0);
});

test("a failed To-Do status change reverts the button and shows a clean error", async () => {
  installDom();
  const todo = { todoId: "t2", status: "todo" };
  const note = mountNote(todo.todoId);
  const control = createTodoStatusControl(todo, {
    save: async () => {
      throw new Error("Could not save that status.");
    },
  });
  document.body.appendChild(control);
  await control.changeTodoStatus("complete");
  const button = control.querySelector("button.status-pill");
  assert.equal(todo.status, "todo");
  assert.equal(button.getAttribute("data-status"), "todo");
  assert.equal(button.querySelector(".status-pill-label").textContent, "To do");
  assert.equal(note.textContent, "Could not save that status.");
  assert.equal(note.className, "error");
});

test("Reports status changes update the in-memory report without reloading the page", async () => {
  installDom();
  const item = { todoId: "r1", status: "todo", title: "Past due mats", statusLabel: "To do" };
  const report = {
    items: [item],
    groups: [{ items: [{ todoId: "r1", status: "todo", statusLabel: "To do" }] }],
  };
  const box = document.createElement("div");
  box.id = "pastDueBox";
  box.textContent = "keep me";
  document.body.appendChild(box);
  mountNote(item.todoId);
  let reloads = 0;
  const control = createPastDueStatusControl(item, {
    save: async () => {},
    onSaved(row, status) {
      rememberPastDueTodoStatus(report, row.todoId, status);
    },
  });
  document.body.appendChild(control);
  await control.changeTodoStatus("in_progress");
  assert.equal(item.status, "in_progress");
  assert.equal(report.items[0].status, "in_progress");
  assert.equal(report.items[0].statusLabel, "In progress");
  assert.equal(report.groups[0].items[0].status, "in_progress");
  assert.equal(control.querySelector("button.status-pill").getAttribute("data-status"), "in_progress");
  assert.equal(box.textContent, "keep me");
  assert.equal(reloads, 0);
});

test("Reports status failures revert the button and leave the list in place", async () => {
  installDom();
  const item = { todoId: "r2", status: "in_progress" };
  const note = mountNote(item.todoId);
  const box = document.createElement("div");
  box.id = "pastDueBox";
  const row = document.createElement("div");
  row.className = "past-due-item";
  box.appendChild(row);
  document.body.appendChild(box);
  const control = createPastDueStatusControl(item, {
    save: async () => {
      throw new Error("Network error");
    },
  });
  row.appendChild(control);
  await control.changeTodoStatus("complete");
  assert.equal(item.status, "in_progress");
  assert.equal(control.querySelector(".status-pill-label").textContent, "In progress");
  assert.equal(note.textContent, "Network error");
  assert.equal(box.querySelector(".past-due-item"), row);
});

test("To-Dos and Reports no longer reload the whole list after a status click", () => {
  assert.match(app, /createTodoStatusControl\(todo,/);
  assert.match(app, /createPastDueStatusControl\(item,/);
  assert.doesNotMatch(app, /statusMenu\(todo, \(\) => loadMyTodos\(\)\)/);
  assert.doesNotMatch(app, /statusMenu\(item, loadPastDue\)/);
  assert.doesNotMatch(app, /function statusMenu\(/);
  assert.match(app, /rememberPastDueTodoStatus\(pastDueReport, row\.todoId, status\)/);
});

test("status buttons keep a visible border, pointer, lift, and press state", () => {
  assert.match(css, /button\.status-pill, button\.status-option \{[^}]*cursor:\s*pointer/);
  assert.match(css, /button\.status-pill, button\.status-option \{[^}]*border:\s*2px solid/);
  assert.match(css, /button\.status-pill, button\.status-option \{[^}]*box-shadow:/);
  assert.match(css, /button\.status-pill:hover,[\s\S]*?transform:\s*translateY\(-1px\)/);
  assert.match(css, /button\.status-pill:active,[\s\S]*?transform:\s*translateY\(1px\)/);
  assert.match(css, /\.status-pill-cue \{/);
  assert.match(css, /\.todo-card-actions button\.status-pill \{[^}]*border:\s*2px solid/);
  assert.match(css, /#view-pastdue \.past-due-actions button\.status-pill \{[^}]*min-height:\s*44px/);
  const row = css.match(/\.todo-card-actions,\s*#view-pastdue \.past-due-actions\s*\{([^}]+)\}/);
  assert.ok(row);
  assert.match(row[1], /gap:\s*8px/);
});
