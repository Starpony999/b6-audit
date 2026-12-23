import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import { paintHome } from "../js/home.js";
import { buildHomeModel } from "../js/home-layout.js";
import { hashForRoute, routeFromHash } from "../js/routes.js";
import {
  MISSING_TODO_MESSAGE,
  hashForScheduleItem,
  hashForTodoItem,
  missingFocusNotice,
  planTodoDeepLink,
  revealScheduleCard,
  revealTodoCard,
} from "../js/todos.js";

function memory() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) || null,
    setItem: (key, value) => data.set(key, value),
  };
}

const stores = [
  { code: "WPR", label: "Pizza Ranch Wentzville" },
  { code: "CPR", label: "Pizza Ranch Cottleville" },
  { code: "WZ", label: "Ziggi's Coffee Wentzville" },
];

const manager = {
  name: "Abbey Stone",
  role: "manager",
  email: "abbey@example.com",
  storeRoles: { WPR: "manager", CPR: "manager", WZ: "manager" },
};

const admin = {
  name: "Cassidy",
  role: "admin",
  admin: true,
  email: "cassidy@example.com",
};

function weekModel(extras) {
  return buildHomeModel(Object.assign({
    user: manager,
    stores,
    today: "2026-12-23",
    hour: 9,
    canCerts: true,
    canTodos: true,
    canLogs: true,
    todos: [
      {
        todoId: "past-1",
        title: "Order Menu's",
        store: "CPR",
        dueDate: "2026-12-21",
        dueState: "past",
        assignedTo: "abbey@example.com",
      },
      {
        todoId: "today-1",
        title: "Buffet Temp Log",
        store: "WPR",
        dueDate: "2026-12-23",
        dueState: "today",
        assignedTo: "abbey@example.com",
      },
      {
        todoId: "soon-1",
        title: "Fun Zone",
        store: "WZ",
        dueDate: "2026-12-24",
        dueState: "upcoming",
        assignedTo: "",
      },
      {
        todoId: "repeat-1",
        title: "Weekly wipe",
        store: "WPR",
        dueDate: "2026-12-23",
        dueState: "today",
        assignedTo: "abbey@example.com",
        scheduleId: "sch-wipe",
      },
      {
        todoId: "audit-1",
        title: "Opening audit",
        store: "CPR",
        dueDate: "2026-12-23",
        dueState: "today",
        assignedTo: "abbey@example.com",
        kind: "audit",
        templateId: "tpl-open",
      },
      {
        todoId: "cert-1",
        title: "Fix cert question",
        store: "WPR",
        dueDate: "2026-12-24",
        dueState: "upcoming",
        assignedTo: "abbey@example.com",
        kind: "cert_report",
      },
    ],
    paused: [{ auditId: "paused-1", templateName: "Paused opening", store: "WPR" }],
    certs: [{ sessionId: "sess-1", employeeFirst: "Maya", employeeLast: "Lee", certName: "Dish", store: "WPR", status: "passed", scorePct: 100, latestDate: "2026-12-23" }],
    logs: [{ templateId: "temps", name: "Buffet / Line Temps", store: "WPR", status: "due", dayKey: "2026-12-23", slotKey: "1000" }],
  }, extras || {}));
}

function paintScorecard(model, user) {
  installDom();
  const root = document.createElement("div");
  paintHome(root, model, {
    layout: "scorecard",
    storage: memory(),
    user: user || manager,
    stores,
  });
  return root;
}

function weekPanel(root) {
  return Array.from(root.querySelectorAll(".home-panel")).find((panel) => panel.textContent.indexOf("This week") === 0);
}

test("This week is filled only by open to-dos, including repeating work and scheduled audits", () => {
  const model = weekModel();
  assert.ok(model.weekLines.length > 0);
  assert.ok(model.weekLines.length <= 4);
  model.weekLines.forEach((line) => {
    assert.ok(line.id, line.title);
    assert.match(line.title, / · /);
  });
  const ids = model.weekLines.map((line) => line.id);
  assert.equal(ids.includes("paused-1"), false);
  assert.equal(ids.includes("sess-1"), false);
  assert.equal(ids.includes("temps"), false);
  assert.equal(model.weekLines.some((line) => /Paused opening|Maya Lee|Buffet \/ Line Temps/.test(line.title)), false);
  assert.equal(model.weekLines.some((line) => line.id === "past-1"), true);
});

test("This week rows are accessible links, and the empty state stays plain text", () => {
  const filled = paintScorecard(weekModel());
  const panel = weekPanel(filled);
  assert.ok(panel);
  const links = Array.from(panel.querySelectorAll("a.week-line"));
  assert.ok(links.length > 0);
  links.forEach((link) => {
    assert.equal(link.tagName, "A");
    assert.ok(link.getAttribute("href"));
    assert.match(link.getAttribute("aria-label") || "", /^Open /);
    assert.equal(link.getAttribute("data-nav"), "mytodos");
    assert.ok(link.querySelector(".week-line-chevron"));
    assert.equal(link.querySelector(".week-line-chevron").getAttribute("aria-hidden"), "true");
  });
  assert.equal(panel.querySelector("p.week-line"), null);

  const empty = paintScorecard(weekModel({ todos: [], paused: [], certs: [], logs: [] }));
  const emptyPanel = weekPanel(empty);
  assert.equal(emptyPanel.textContent.includes("Nothing due this week."), true);
  assert.equal(emptyPanel.querySelector("a.week-line"), null);
  assert.equal(emptyPanel.querySelector("a"), null);
});

function modelWithTodo(todo) {
  return weekModel({
    todos: [todo],
    paused: [],
    certs: [],
    logs: [],
  });
}

test("clicking each This week item type opens that specific to-do", () => {
  const cases = [
    {
      todo: {
        todoId: "past-1",
        title: "Order Menu's",
        store: "CPR",
        dueDate: "2026-12-21",
        dueState: "past",
        assignedTo: "abbey@example.com",
      },
      href: "#/my-todos?todo=past-1",
    },
    {
      todo: {
        todoId: "today-1",
        title: "Buffet Temp Log",
        store: "WPR",
        dueDate: "2026-12-23",
        dueState: "today",
        assignedTo: "abbey@example.com",
      },
      href: "#/my-todos?todo=today-1",
    },
    {
      todo: {
        todoId: "soon-1",
        title: "Fun Zone",
        store: "WZ",
        dueDate: "2026-12-24",
        dueState: "upcoming",
        assignedTo: "",
      },
      href: "#/my-todos?todo=soon-1",
    },
    {
      todo: {
        todoId: "repeat-1",
        title: "Weekly wipe",
        store: "WPR",
        dueDate: "2026-12-23",
        dueState: "today",
        assignedTo: "abbey@example.com",
        scheduleId: "sch-wipe",
      },
      href: "#/my-todos?todo=repeat-1",
    },
    {
      todo: {
        todoId: "audit-1",
        title: "Opening audit",
        store: "CPR",
        dueDate: "2026-12-23",
        dueState: "today",
        assignedTo: "abbey@example.com",
        kind: "audit",
        templateId: "tpl-open",
      },
      href: "#/my-todos?todo=audit-1",
    },
    {
      todo: {
        todoId: "cert-1",
        title: "Fix cert question",
        store: "WPR",
        dueDate: "2026-12-24",
        dueState: "upcoming",
        assignedTo: "abbey@example.com",
        kind: "cert_report",
      },
      href: "#/my-todos?todo=cert-1",
    },
  ];

  cases.forEach((entry) => {
    const model = modelWithTodo(entry.todo);
    assert.equal(model.weekLines.length, 1, entry.todo.todoId);
    assert.equal(model.weekLines[0].id, entry.todo.todoId);
    const root = paintScorecard(model);
    const link = root.querySelector("a.week-line");
    assert.ok(link, entry.todo.todoId);
    assert.equal(link.getAttribute("href"), entry.href);
    assert.equal(link.getAttribute("data-week-todo"), entry.todo.todoId);
    const parsed = routeFromHash(link.getAttribute("href"));
    assert.equal(parsed.name, "mytodos");
    assert.equal(parsed.todoId, entry.todo.todoId);
    assert.equal(String(link.getAttribute("href")).indexOf("#/issues"), -1);
    assert.equal(String(link.getAttribute("href")).indexOf("#/schedules"), -1);
    assert.equal(String(link.getAttribute("href")).indexOf("tab=recurring"), -1);
  });
});

test("an admin This week row for someone else's to-do opens Other To-Dos", () => {
  const model = buildHomeModel({
    user: admin,
    stores,
    today: "2026-12-23",
    hour: 10,
    canPastDue: true,
    canTodos: true,
    pastDueReport: {
      items: [{
        todoId: "other-1",
        title: "Pat mats",
        store: "WPR",
        dueDate: "2026-12-22",
        daysFromToday: -1,
        assignedTo: "pat@example.com",
        displayName: "Pat",
      }],
    },
  });
  assert.equal(model.weekLines[0].id, "other-1");
  assert.equal(hashForTodoItem(model.weekLines[0], admin.email), "#/todos?tab=other&todo=other-1");
  const root = paintScorecard(model, admin);
  const link = root.querySelector("a.week-line");
  assert.equal(link.getAttribute("href"), "#/todos?tab=other&todo=other-1");
  assert.equal(routeFromHash(link.getAttribute("href")).tab, "other");
  assert.equal(routeFromHash(link.getAttribute("href")).todoId, "other-1");
});

test("a deep link switches tab, store, and status so the to-do card can show", () => {
  const todos = [
    { todoId: "mine-1", title: "Mine", assignedTo: "abbey@example.com", store: "WPR", status: "todo", dueState: "today" },
    { todoId: "other-1", title: "Other", assignedTo: "pat@example.com", store: "CPR", status: "in_progress", dueState: "upcoming" },
    { todoId: "repeat-1", title: "Repeat", assignedTo: "abbey@example.com", store: "WZ", status: "todo", dueState: "today", scheduleId: "sch-1" },
    { todoId: "audit-1", title: "Audit", assignedTo: "abbey@example.com", store: "CPR", status: "todo", dueState: "today", kind: "audit", templateId: "tpl-open" },
  ];
  const mine = planTodoDeepLink({
    todos,
    todoId: "mine-1",
    email: manager.email,
    user: manager,
    stores,
    storeChoice: "all",
    statusFilter: "all",
  });
  assert.equal(mine.found, true);
  assert.equal(mine.tab, "mine");

  const other = planTodoDeepLink({
    todos,
    todoId: "other-1",
    email: manager.email,
    user: manager,
    stores,
    storeChoice: "WPR",
    statusFilter: "todo",
  });
  assert.equal(other.found, true);
  assert.equal(other.tab, "other");
  assert.equal(other.storeChoice, "CPR");
  assert.equal(other.statusFilter, "all");

  const repeating = planTodoDeepLink({
    todos,
    todoId: "repeat-1",
    email: manager.email,
    user: manager,
    stores,
    storeChoice: "ranch",
    statusFilter: "all",
  });
  assert.equal(repeating.tab, "mine");
  assert.equal(repeating.storeChoice, "WZ");

  const missing = planTodoDeepLink({
    todos,
    todoId: "gone-9",
    email: manager.email,
    user: manager,
    stores,
    storeChoice: "all",
    statusFilter: "all",
  });
  assert.equal(missing.found, false);
  assert.equal(missing.message, MISSING_TODO_MESSAGE);

  const hidden = planTodoDeepLink({
    todos: todos.filter((todo) => todo.todoId !== "other-1"),
    todoId: "other-1",
    email: "pat@example.com",
    user: { email: "pat@example.com", role: "team", storeRoles: { WPR: "team" } },
    stores,
    storeChoice: "all",
    statusFilter: "all",
  });
  assert.equal(hidden.found, false);
});

test("focus helpers highlight the matching card and report a missing item", () => {
  const document = installDom();
  const list = document.createElement("div");
  const card = document.createElement("div");
  card.className = "card";
  card.setAttribute("data-todo-id", "mine-1");
  list.appendChild(card);
  const schedule = document.createElement("div");
  schedule.className = "card";
  schedule.setAttribute("data-schedule", "sch-1");
  list.appendChild(schedule);
  document.body.appendChild(list);

  assert.equal(revealTodoCard(list, "mine-1"), true);
  assert.equal(card.classList.contains("is-focused"), true);
  assert.equal(card.getAttribute("tabindex"), "-1");
  assert.equal(revealTodoCard(list, "missing"), false);
  assert.equal(revealScheduleCard(list, "sch-1"), true);
  assert.equal(schedule.classList.contains("is-focused"), true);

  const notice = missingFocusNotice(MISSING_TODO_MESSAGE);
  assert.equal(notice.getAttribute("role"), "status");
  assert.equal(notice.textContent, MISSING_TODO_MESSAGE);
  assert.equal(hashForScheduleItem("sch-1"), "#/todos?tab=recurring&schedule=sch-1");
  assert.equal(hashForRoute({ name: "mytodos", todoId: "mine-1" }), "#/my-todos?todo=mine-1");
});

test("This week clickable styles keep a tap target, chevron, and focus state", () => {
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  const home = fs.readFileSync(new URL("../js/home.js", import.meta.url), "utf8");
  assert.match(css, /a\.week-line \{[^}]*min-height:\s*44px/);
  assert.match(css, /a\.week-line \{[^}]*cursor:\s*pointer/);
  assert.match(css, /a\.week-line:hover/);
  assert.match(css, /a\.week-line:focus-visible/);
  assert.match(css, /\.week-line-chevron::before \{ content: "›"; \}/);
  assert.match(css, /\.card\.is-focused \{/);
  assert.match(home, /hashForTodoItem/);
  assert.match(app, /planTodoDeepLink/);
  assert.match(app, /revealTodoCard/);
  assert.match(app, /pendingTodoFocus/);
  assert.doesNotMatch(home, /#\/issues/);
  assert.doesNotMatch(home, /#\/schedules/);
});

test("people who cannot use to-dos do not get a This week card", () => {
  const model = buildHomeModel({
    user: { name: "Pat Lee", role: "team", email: "pat@example.com" },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    today: "2026-12-23",
    hour: 9,
    canTodos: false,
    canAudits: false,
    canCerts: false,
    todos: [{ todoId: "t1", title: "Mats", store: "WPR", dueDate: "2026-12-23", dueState: "today" }],
  });
  const root = paintScorecard(model, { email: "pat@example.com" });
  assert.equal(root.textContent.includes("This week"), false);
  assert.equal(root.querySelector("a.week-line"), null);
});
