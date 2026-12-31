import test from "node:test";
import assert from "node:assert/strict";
import { installDom } from "./dom-harness.js";
import { paintHome } from "../js/home.js";
import { HOME_LAYOUTS, buildHomeModel } from "../js/home-layout.js";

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
];

const manager = {
  name: "Abbey Stone",
  role: "manager",
  email: "abbey@example.com",
  storeRoles: { WPR: "manager", CPR: "manager" },
};

const admin = {
  name: "Cassidy",
  role: "admin",
  admin: true,
  email: "cassidy@example.com",
};

function todayModel(extras) {
  return buildHomeModel(Object.assign({
    user: manager,
    stores,
    today: "2026-12-23",
    hour: 9,
    canCerts: true,
    canTodos: true,
    canAudits: true,
    canLogs: true,
    canPastDue: false,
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
        todoId: "other-1",
        title: "Sam mats",
        store: "WPR",
        dueDate: "2026-12-23",
        dueState: "today",
        assignedTo: "sam@example.com",
      },
      {
        todoId: "open-1",
        title: "Store sweep",
        store: "WPR",
        dueDate: "2026-12-24",
        dueState: "upcoming",
        assignedTo: "",
      },
    ],
    paused: [{ auditId: "paused-1", templateName: "Paused opening", store: "WPR" }],
    certs: [{ sessionId: "sess-1", employeeFirst: "Maya", employeeLast: "Lee", certName: "Dish", store: "WPR", status: "passed", scorePct: 100, latestDate: "2026-12-23" }],
    logs: [{ templateId: "temps", name: "Buffet / Line Temps", store: "WPR", status: "due", dayKey: "2026-12-23", slotKey: "1000" }],
  }, extras || {}));
}

function paint(layout, model, user) {
  installDom();
  const root = document.createElement("div");
  paintHome(root, model, {
    layout,
    storage: memory(),
    user: user || manager,
    stores,
  });
  return root;
}

function headings(root) {
  return Array.from(root.querySelectorAll("h2")).map((node) => node.textContent);
}

function panelByHeading(root, title) {
  return Array.from(root.querySelectorAll(".home-panel")).find((panel) => {
    const heading = panel.querySelector("h2");
    return heading && heading.textContent === title;
  });
}

function columnPanels(column) {
  return Array.from(column.querySelectorAll(".home-panel")).map((panel) => panel.querySelector("h2").textContent);
}

test("Today Dashboard puts checklists and This Week's To-Do's on the left, audits and Past due on the right", () => {
  const root = paint("today", todayModel());
  const split = root.querySelector(".home-today-split");
  assert.ok(split);
  const columns = split.querySelectorAll(".home-today-col");
  assert.equal(columns.length, 2);
  assert.deepEqual(columnPanels(columns[0]), ["Today's checklists", "This Week's To-Do's"]);
  assert.deepEqual(columnPanels(columns[1]), ["Today's audits", "Past due"]);
  assert.equal(root.textContent.includes("Buffet / Line Temps"), true);
  assert.equal(headings(root).includes("Recent certifications"), false);
  assert.equal(root.querySelector(".home-cert"), null);
});

test("Today Dashboard This Week's To-Do's matches the Store Scorecard widget", () => {
  const model = todayModel();
  const today = paint("today", model);
  const scorecard = paint("scorecard", model);
  const todayPanel = panelByHeading(today, "This Week's To-Do's");
  const scorePanel = panelByHeading(scorecard, "This Week's To-Do's");
  assert.ok(todayPanel);
  assert.ok(scorePanel);
  assert.equal(todayPanel.querySelector("h2").textContent, "This Week's To-Do's");

  const todayLinks = Array.from(todayPanel.querySelectorAll("a.week-line"));
  const scoreLinks = Array.from(scorePanel.querySelectorAll("a.week-line"));
  assert.ok(todayLinks.length > 0);
  assert.deepEqual(
    todayLinks.map((link) => link.getAttribute("href")),
    scoreLinks.map((link) => link.getAttribute("href")),
  );
  todayLinks.forEach((link) => {
    assert.match(link.getAttribute("href") || "", /^#\/my-todos\?todo=/);
    assert.equal(link.getAttribute("data-nav"), "mytodos");
    assert.ok(link.querySelector(".week-line-chevron"));
    assert.equal(link.querySelector(".week-line-chevron").getAttribute("aria-hidden"), "true");
  });
  const hrefs = todayLinks.map((link) => link.getAttribute("href"));
  assert.equal(hrefs.includes("#/my-todos?todo=past-1"), true);
  assert.equal(hrefs.includes("#/my-todos?todo=today-1"), true);
  assert.equal(hrefs.some((href) => /other-1|open-1/.test(href)), false);
  assert.equal(todayPanel.textContent.includes("Sam mats"), false);
  assert.equal(todayPanel.textContent.includes("Store sweep"), false);
});

test("Today Dashboard This Week's To-Do's keeps the empty line when nothing is due", () => {
  const root = paint("today", todayModel({ todos: [], paused: [], certs: [], logs: [] }));
  const panel = panelByHeading(root, "This Week's To-Do's");
  assert.ok(panel);
  assert.equal(panel.textContent.includes("Nothing due this week."), true);
  assert.equal(panel.querySelector("a.week-line"), null);
});

test("Today Dashboard Past due keeps View all and stays under audits", () => {
  const managerRoot = paint("today", todayModel({ canPastDue: false }));
  const managerPast = panelByHeading(managerRoot, "Past due");
  assert.ok(managerPast);
  const managerView = managerPast.querySelector("a.home-see");
  assert.equal(managerView.textContent, "View all");
  assert.equal(managerView.href || managerView.getAttribute("href"), "#/my-todos");

  const adminRoot = paint("today", todayModel({
    user: admin,
    canPastDue: true,
    todos: [{
      todoId: "mine-1",
      title: "Cassidy order",
      store: "CPR",
      dueDate: "2026-12-21",
      dueState: "past",
      assignedTo: "cassidy@example.com",
    }],
  }), admin);
  const adminPast = panelByHeading(adminRoot, "Past due");
  assert.ok(adminPast);
  const adminView = adminPast.querySelector("a.home-see");
  assert.equal(adminView.textContent, "View all");
  assert.equal(adminView.href || adminView.getAttribute("href"), "#/reports");
});

test("Today Dashboard hides This Week's To-Do's when todos is false and Past due when pastdue work is unavailable", () => {
  const noTodos = paint("today", todayModel({
    canTodos: false,
    canPastDue: false,
    todos: [{ todoId: "t1", title: "Mats", store: "WPR", dueDate: "2026-12-21", dueState: "past", assignedTo: "abbey@example.com" }],
  }));
  assert.equal(headings(noTodos).includes("This Week's To-Do's"), false);
  assert.equal(headings(noTodos).includes("Past due"), false);
  assert.equal(noTodos.querySelector("a.week-line"), null);
  const split = noTodos.querySelector(".home-today-split");
  assert.ok(split);
  const columns = split.querySelectorAll(".home-today-col");
  assert.equal(columns.length, 2);
  assert.deepEqual(columnPanels(columns[0]), ["Today's checklists"]);
  assert.deepEqual(columnPanels(columns[1]), ["Today's audits"]);
  columns.forEach((column) => {
    assert.ok(column.childElementCount > 0);
  });
});

test("Today Dashboard still shows Past due for a manager who cannot open Reports", () => {
  const root = paint("today", todayModel({ canPastDue: false }));
  assert.equal(headings(root).includes("Past due"), true);
  const viewAll = panelByHeading(root, "Past due").querySelector("a.home-see");
  assert.equal(viewAll.href || viewAll.getAttribute("href"), "#/my-todos");
});

test("Today Dashboard columns stay filled when one permission is missing", () => {
  const noLogs = paint("today", todayModel({ canLogs: false, logs: [] }));
  const noLogsCols = noLogs.querySelector(".home-today-split").querySelectorAll(".home-today-col");
  assert.deepEqual(columnPanels(noLogsCols[0]), ["This Week's To-Do's"]);
  assert.deepEqual(columnPanels(noLogsCols[1]), ["Today's audits", "Past due"]);

  const noAudits = paint("today", todayModel({ canAudits: false, paused: [] }));
  const noAuditsCols = noAudits.querySelector(".home-today-split").querySelectorAll(".home-today-col");
  assert.deepEqual(columnPanels(noAuditsCols[0]), ["Today's checklists", "This Week's To-Do's"]);
  assert.deepEqual(columnPanels(noAuditsCols[1]), ["Past due"]);

  const onlyLogs = paint("today", todayModel({
    canTodos: false,
    canAudits: false,
    canCerts: false,
    canPastDue: false,
  }));
  const onlySplit = onlyLogs.querySelector(".home-today-split");
  assert.equal(onlySplit.classList.contains("is-single"), true);
  assert.equal(onlySplit.querySelectorAll(".home-today-col").length, 1);
  assert.deepEqual(columnPanels(onlySplit.querySelector(".home-today-col")), ["Today's checklists"]);
});

test("Store Scorecard still keeps Certifications and This Week's To-Do's", () => {
  const root = paint("scorecard", todayModel());
  assert.equal(headings(root).includes("This Week's To-Do's"), true);
  assert.equal(headings(root).includes("Certifications"), true);
  assert.equal(headings(root).includes("Recent certifications"), false);
  assert.ok(root.querySelector("a.week-line"));
});

test("Action-First Launcher layout picker blurb names Quick apps", () => {
  const launcher = HOME_LAYOUTS.find((item) => item.id === "launcher");
  assert.ok(launcher);
  assert.match(launcher.blurb, /Quick apps/);
  assert.equal(/\blinks\b/i.test(launcher.blurb), false);
});

test("Today Dashboard layout picker blurb no longer mentions certifications", () => {
  const today = HOME_LAYOUTS.find((item) => item.id === "today");
  assert.ok(today);
  assert.equal(/certif/i.test(today.blurb), false);
  assert.match(today.blurb, /This Week's To-Do's/);
  assert.match(today.blurb, /past due/i);
});
