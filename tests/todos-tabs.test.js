import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import {
  canSeeOtherTodos,
  canSeeRecurringTodos,
  emptyTodoTabMessage,
  filterTodosByStatus,
  isMineTodo,
  isOtherTodo,
  mineTodos,
  otherTodos,
  paintTodoStatusFilter,
  paintTodoTabs,
  resolveTodoTab,
  showAssignedByYou,
  todoTabCounts,
  todosForTab,
} from "../js/todos.js";

const MANAGER = {
  email: "brian@example.com",
  role: "manager",
  storeRoles: { WPR: "manager" },
};
const TEAM = {
  email: "pat@example.com",
  role: "team",
  storeRoles: { WPR: "team" },
};

const SAMPLE = [
  {
    todoId: "1",
    title: "Brian own",
    assignedTo: "brian@example.com",
    assignedBy: "gina@example.com",
    status: "todo",
    dueState: "upcoming",
    store: "WPR",
  },
  {
    todoId: "2",
    title: "Shared wipe",
    assignedTo: "brian@example.com,pat@example.com",
    assignedBy: "gina@example.com",
    status: "in_progress",
    dueState: "today",
    store: "WPR",
  },
  {
    todoId: "3",
    title: "WPR unassigned",
    assignedTo: "",
    assignedBy: "brian@example.com",
    status: "todo",
    dueState: "past",
    store: "WPR",
  },
  {
    todoId: "4",
    title: "Pat mats",
    assignedTo: "pat@example.com",
    assignedBy: "cassidy@example.com",
    status: "todo",
    dueState: "upcoming",
    store: "WPR",
  },
  {
    todoId: "5",
    title: "Ask Cassidy",
    assignedTo: "cassidy@example.com",
    assignedBy: "Brian@Example.com",
    status: "in_progress",
    dueState: "past",
    store: "WPR",
  },
  {
    todoId: "6",
    title: "Tess trainer",
    assignedTo: "tess@example.com",
    assignedBy: "gina@example.com",
    status: "todo",
    dueState: "today",
    store: "WPR",
  },
];

test("the To-Dos page has My To-Dos, Other To-Dos, and Recurring tabs", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(html, /id="myTodosTabs"/);
  assert.match(html, /id="myTodosStatus"/);
  assert.match(html, /id="todoCreateRepeat"/);
  assert.match(html, /id="todoCreateFrequency"/);
  assert.equal(html.includes("#/schedules"), false);
  assert.equal(html.includes("view-schedules"), false);
  assert.equal(html.includes(">Schedules<"), false);
  assert.match(app, /paintTodoTabs\(/);
  assert.match(app, /todosForTab\(/);
  assert.match(app, /Assigned by you/);
  assert.match(app, /renderRecurringTodos/);
  assert.match(app, /canonicalSchedulesHash/);
  assert.equal(app.includes("renderSchedules"), false);
});

test("My To-Dos keeps assigned and unassigned work, and Other To-Dos keeps the rest", () => {
  assert.equal(isMineTodo(SAMPLE[0], MANAGER.email), true);
  assert.equal(isMineTodo(SAMPLE[1], MANAGER.email), true);
  assert.equal(isMineTodo(SAMPLE[2], MANAGER.email), true);
  assert.equal(isOtherTodo(SAMPLE[3], MANAGER.email), true);
  assert.equal(isOtherTodo(SAMPLE[4], MANAGER.email), true);
  assert.deepEqual(mineTodos(SAMPLE, MANAGER.email).map((todo) => todo.title), [
    "Brian own",
    "Shared wipe",
    "WPR unassigned",
  ]);
  assert.deepEqual(otherTodos(SAMPLE, MANAGER.email).map((todo) => todo.title), [
    "Pat mats",
    "Ask Cassidy",
    "Tess trainer",
  ]);
  assert.deepEqual(todoTabCounts(SAMPLE, MANAGER.email, 2), { mine: 3, other: 3, recurring: 2 });
  assert.equal(showAssignedByYou(SAMPLE[4], MANAGER.email), true);
  assert.equal(showAssignedByYou(SAMPLE[2], MANAGER.email), false);
  assert.equal(showAssignedByYou(SAMPLE[3], MANAGER.email), false);
  assert.equal(canSeeOtherTodos(MANAGER), true);
  assert.equal(canSeeOtherTodos(TEAM), false);
  assert.equal(canSeeRecurringTodos(MANAGER), true);
  assert.equal(canSeeRecurringTodos(TEAM), false);
  assert.equal(resolveTodoTab("other", TEAM), "mine");
  assert.equal(resolveTodoTab("other", MANAGER), "other");
  assert.equal(resolveTodoTab("recurring", TEAM), "mine");
  assert.equal(resolveTodoTab("recurring", MANAGER), "recurring");
});

test("status pills filter the active tab without mixing My and Other", () => {
  const mine = todosForTab(SAMPLE, "mine", MANAGER.email);
  const other = todosForTab(SAMPLE, "other", MANAGER.email);
  assert.deepEqual(filterTodosByStatus(mine, "todo").map((todo) => todo.title), [
    "Brian own",
    "WPR unassigned",
  ]);
  assert.deepEqual(filterTodosByStatus(mine, "in_progress").map((todo) => todo.title), ["Shared wipe"]);
  assert.deepEqual(filterTodosByStatus(mine, "past").map((todo) => todo.title), ["WPR unassigned"]);
  assert.deepEqual(filterTodosByStatus(other, "all").map((todo) => todo.title), [
    "Pat mats",
    "Ask Cassidy",
    "Tess trainer",
  ]);
  assert.deepEqual(filterTodosByStatus(other, "past").map((todo) => todo.title), ["Ask Cassidy"]);
  assert.deepEqual(filterTodosByStatus(other, "in progress").map((todo) => todo.title), ["Ask Cassidy"]);
  assert.equal(emptyTodoTabMessage("other", "No open to-dos.", 0), "No other to-dos.");
  assert.equal(emptyTodoTabMessage("recurring", "No open to-dos.", 0), "No recurring to-dos or scheduled audits.");
  assert.equal(emptyTodoTabMessage("mine", "No open to-dos.", 0), "No open to-dos.");
});

test("tab buttons switch views and keep counts on each tab", () => {
  installDom();
  const tabs = document.createElement("div");
  const status = document.createElement("div");
  document.body.append(tabs, status);
  let pickedTab = "";
  let pickedStatus = "";
  paintTodoTabs(tabs, {
    user: MANAGER,
    tab: "mine",
    counts: todoTabCounts(SAMPLE, MANAGER.email, 2),
    onChange: (id) => { pickedTab = id; },
  });
  const labels = Array.from(tabs.querySelectorAll("button")).map((button) => button.textContent);
  assert.deepEqual(labels, ["My To-Dos (3)", "Other To-Dos (3)", "Recurring (2)"]);
  assert.equal(tabs.querySelector('[data-todo-tab="mine"]').getAttribute("aria-current"), "page");
  tabs.querySelector('[data-todo-tab="other"]').click();
  assert.equal(pickedTab, "other");

  paintTodoTabs(tabs, {
    user: MANAGER,
    tab: "other",
    counts: todoTabCounts(SAMPLE, MANAGER.email, 2),
    onChange: (id) => { pickedTab = id; },
  });
  assert.equal(tabs.querySelector('[data-todo-tab="other"]').getAttribute("aria-current"), "page");
  assert.match(tabs.textContent, /Other To-Dos \(3\)/);

  paintTodoTabs(tabs, {
    user: TEAM,
    tab: "mine",
    counts: { mine: 1, other: 0 },
  });
  assert.deepEqual(Array.from(tabs.querySelectorAll("button")).map((button) => button.textContent), [
    "My To-Dos (1)",
  ]);

  paintTodoStatusFilter(status, {
    choice: "all",
    onChange: (id) => { pickedStatus = id; },
  });
  assert.deepEqual(
    Array.from(status.querySelectorAll("button")).map((button) => button.textContent),
    ["All", "To Do", "In Progress", "Past Due"],
  );
  status.querySelector('[data-todo-status="past"]').click();
  assert.equal(pickedStatus, "past");
});
