import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import {
  TODO_STATUS_BUTTON_TITLE,
  applyTodoStatus,
  createTodoStatusControl,
  paintTodoStatusButton,
  todoStatusButtonAriaLabel,
} from "../js/todos.js";
import {
  applyPastDueItemStatus,
  dropPastDueItem,
  pastDueItemMatchesFilters,
  pastDueResultSummary,
} from "../js/pastdue.js";
import { DEFAULT_PAST_DUE_FILTERS } from "../js/past-due-filters.js";

const appCss = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
const appJs = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
const todosJs = fs.readFileSync(new URL("../js/todos.js", import.meta.url), "utf8");
const pastdueJs = fs.readFileSync(new URL("../js/pastdue.js", import.meta.url), "utf8");

function rule(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp("(?:^|\\n)" + escaped + "\\s*\\{([^}]+)\\}"));
  assert.ok(match, "missing rule " + selector);
  return match[1];
}

function sampleTodo(status) {
  return { todoId: "todo-1", title: "Wipe the line", status: status || "todo" };
}

test("the status button looks and reads like a clickable control", () => {
  installDom();
  const button = document.createElement("button");
  paintTodoStatusButton(button, "todo");
  assert.equal(button.getAttribute("title"), TODO_STATUS_BUTTON_TITLE);
  assert.equal(button.getAttribute("title"), "Click to change status");
  assert.equal(button.getAttribute("aria-label"), todoStatusButtonAriaLabel("todo"));
  assert.match(button.getAttribute("aria-label"), /Click to change status/);
  assert.equal(button.querySelector(".status-pill-label").textContent, "To do");
  assert.equal(button.querySelector(".status-pill-cue").textContent, "▾");
  assert.equal(button.className, "status-pill status-todo");

  paintTodoStatusButton(button, "in_progress");
  assert.equal(button.querySelector(".status-pill-label").textContent, "In progress");
  assert.equal(button.className, "status-pill status-in_progress");
  assert.match(button.getAttribute("aria-label"), /In progress/);

  paintTodoStatusButton(button, "complete");
  assert.equal(button.querySelector(".status-pill-label").textContent, "Complete");
  assert.equal(button.className, "status-pill status-complete");
});

test("To-Do and Reports status buttons share clickable styling and keep the action-row size", () => {
  const shared = appCss.match(/#view-pastdue \.past-due-actions button\.status-pill,\s*\.todo-card-status button\.status-pill,\s*\.todo-card-actions button\.status-pill\s*\{([^}]+)\}/g) || [];
  assert.ok(shared.length >= 1);
  const styled = shared[shared.length - 1];
  assert.match(styled, /display:\s*inline-flex/);
  assert.match(styled, /align-items:\s*center/);
  assert.match(styled, /min-height:\s*44px/);
  assert.match(styled, /padding:\s*10px 14px/);
  assert.match(styled, /line-height:\s*1\.2/);
  assert.match(styled, /cursor:\s*pointer/);
  assert.match(styled, /border:\s*2px solid/);
  assert.match(styled, /box-shadow:/);
  assert.match(appCss, /button\.status-pill:hover/);
  assert.match(appCss, /button\.status-pill:active/);
  assert.match(appCss, /transform:\s*translateY\(-1px\)/);
  assert.match(appCss, /transform:\s*translateY\(1px\)/);
  assert.match(rule(appCss, ".status-todo"), /border-color:/);
  assert.match(rule(appCss, ".status-in_progress"), /border-color:/);
  assert.match(rule(appCss, ".status-complete"), /border-color:/);
  const row = appCss.match(/\.todo-card-actions,\s*#view-pastdue \.past-due-actions\s*\{([^}]+)\}/);
  assert.ok(row);
  assert.match(row[1], /gap:\s*8px/);
});

test("To-Do cards park the status dropdown in the upper-right corner", () => {
  assert.match(appJs, /card\.className = "card todo-card"/);
  assert.match(appJs, /statusWrap\.className = "todo-card-status"/);
  assert.match(appJs, /statusWrap\.appendChild\(statusMenu\(todo, "todos"\)\)/);
  assert.match(appJs, /top\.append\(topMain, statusWrap\)/);
  assert.doesNotMatch(appJs, /actions\.appendChild\(statusMenu\(todo, "todos"\)\)/);
  assert.match(appCss, /\.todo-card-top \{[^}]*justify-content:\s*space-between/);
  assert.match(appCss, /\.todo-card-status \{[^}]*margin-left:\s*auto/);
  assert.match(rule(appCss, ".todo-card-status .status-menu"), /right:\s*0/);
  assert.match(rule(appCss, ".todo-card-status .status-menu"), /left:\s*auto/);
  assert.match(rule(appCss, ".todo-card-top"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".todo-card-top-main"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".todo-card-meta"), /flex-wrap:\s*wrap/);
});

test("clicking a status option updates that button in place and keeps the same node", async () => {
  installDom();
  const todo = sampleTodo("todo");
  const host = document.createElement("div");
  host.id = "myTodosList";
  const card = document.createElement("div");
  card.className = "card";
  card.setAttribute("data-todo-id", todo.todoId);
  const marker = document.createElement("strong");
  marker.textContent = todo.title;
  card.appendChild(marker);
  let saved = null;
  const control = createTodoStatusControl(todo, {
    async saveStatus(todoId, status) {
      saved = { todoId, status };
    },
  });
  card.appendChild(control);
  host.appendChild(card);
  document.body.appendChild(host);

  const button = control.querySelector("button.status-pill");
  const listBefore = host;
  control.querySelector("button.status-pill").click();
  assert.equal(control.querySelector(".status-menu").hidden, false);
  await control.chooseStatus("in_progress");

  assert.deepEqual(saved, { todoId: "todo-1", status: "in_progress" });
  assert.equal(todo.status, "in_progress");
  assert.equal(button.querySelector(".status-pill-label").textContent, "In progress");
  assert.equal(button.className, "status-pill status-in_progress");
  assert.match(button.getAttribute("aria-label"), /In progress/);
  assert.equal(button.getAttribute("title"), "Click to change status");
  assert.equal(document.getElementById("myTodosList"), listBefore);
  assert.equal(host.querySelector(".card"), card);
  assert.equal(card.querySelector("strong").textContent, "Wipe the line");
  assert.equal(control.querySelector(".status-menu").hidden, true);
});

test("a failed status save reverts the button and leaves the rest of the card alone", async () => {
  installDom();
  const todo = sampleTodo("todo");
  const card = document.createElement("div");
  card.className = "card";
  const title = document.createElement("strong");
  title.textContent = "Keep me";
  card.appendChild(title);
  let error = null;
  const control = createTodoStatusControl(todo, {
    async saveStatus() {
      throw new Error("Could not save that status.");
    },
    onError(err) { error = err; },
  });
  card.appendChild(control);
  document.body.appendChild(card);

  const button = control.querySelector("button.status-pill");
  await control.chooseStatus("complete");

  assert.equal(todo.status, "todo");
  assert.equal(button.querySelector(".status-pill-label").textContent, "To do");
  assert.equal(button.className, "status-pill status-todo");
  assert.equal(button.disabled, false);
  assert.equal(error && error.message, "Could not save that status.");
  assert.equal(card.querySelector("strong").textContent, "Keep me");
});

test("Reports status helpers update the in-memory item and counts without rebuilding groups from scratch", () => {
  const item = { todoId: "r1", title: "Restock lids", status: "todo", dueDate: "2026-03-01", assignedTo: "pat@example.com" };
  const report = {
    today: "2026-03-10",
    timezone: "America/Chicago",
    items: [item],
    groups: [{ email: "pat@example.com", items: [item], count: 1 }],
  };
  applyPastDueItemStatus(report, "r1", "in_progress");
  assert.equal(item.status, "in_progress");
  assert.equal(report.items[0].status, "in_progress");
  assert.equal(report.groups[0].items[0].status, "in_progress");
  assert.equal(pastDueItemMatchesFilters(item, DEFAULT_PAST_DUE_FILTERS, "2026-03-10"), true);

  applyPastDueItemStatus(report, "r1", "complete");
  assert.equal(pastDueItemMatchesFilters(item, DEFAULT_PAST_DUE_FILTERS, "2026-03-10"), false);
  dropPastDueItem(report, "r1");
  assert.equal(report.items.length, 0);
  assert.equal(report.groups.length, 0);
  assert.equal(pastDueResultSummary(0, "2026-03-10", "America/Chicago", ""), "As of 2026-03-10 (America/Chicago). 0 results.");
});

test("To-Dos and Reports save status in place instead of reloading the page or list", () => {
  assert.match(todosJs, /export function createTodoStatusControl/);
  assert.match(pastdueJs, /export function applyPastDueItemStatus/);
  assert.match(appJs, /createTodoStatusControl/);
  assert.match(appJs, /applyMyTodoStatusInPlace/);
  assert.match(appJs, /applyPastDueStatusInPlace/);
  assert.match(appJs, /normalizeTodoStatus/);
  assert.match(appJs, /from "\.\/past-due-filters\.js"/);
  assert.match(appJs, /statusWrap\.appendChild\(statusMenu\(todo, "todos"\)\)/);
  assert.match(appJs, /actions\.appendChild\(statusMenu\(item, "pastdue"\)\)/);
  assert.doesNotMatch(appJs, /statusMenu\(todo, \(\) => loadMyTodos\(\)\)/);
  assert.doesNotMatch(appJs, /statusMenu\(item, loadPastDue\)/);
  assert.doesNotMatch(appJs, /if \(afterChange\) await afterChange\(\)/);
  assert.match(appJs, /card\.setAttribute\("data-todo-id", todo\.todoId\)/);
  assert.match(appJs, /row\.setAttribute\("data-todo-id", item\.todoId\)/);
});

test("applyTodoStatus writes the canonical status onto the item", () => {
  const todo = sampleTodo("open");
  assert.equal(applyTodoStatus(todo, "In progress"), "in_progress");
  assert.equal(todo.status, "in_progress");
});
