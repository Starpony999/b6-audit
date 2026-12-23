import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import { paintHome } from "../js/home.js";
import { buildHomeModel } from "../js/home-layout.js";
import { routeFromHash } from "../js/routes.js";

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

function feedModel(extras) {
  return buildHomeModel(Object.assign({
    user: manager,
    stores,
    today: "2026-12-23",
    hour: 9,
    canCerts: true,
    canTodos: true,
    canLogs: true,
    canAudits: true,
    todos: [
      {
        todoId: "past-1",
        title: "Restroom Check",
        store: "WPR",
        dueDate: "2026-12-21",
        dueState: "past",
        assignedTo: "abbey@example.com",
      },
      {
        todoId: "today-1",
        title: "Buffet Temp Log",
        store: "CPR",
        dueDate: "2026-12-23",
        dueState: "today",
        assignedTo: "abbey@example.com",
      },
      {
        todoId: "soon-1",
        title: "Order Menu's",
        store: "CPR",
        dueDate: "2026-12-24",
        dueState: "upcoming",
        assignedTo: "abbey@example.com",
      },
      {
        todoId: "soon-2",
        title: "Test 1",
        store: "WPR",
        dueDate: "2026-12-25",
        dueState: "upcoming",
        assignedTo: "abbey@example.com",
      },
      {
        todoId: "sam-soon",
        title: "Sam mats",
        store: "WPR",
        dueDate: "2026-12-26",
        dueState: "upcoming",
        assignedTo: "sam@example.com",
      },
    ],
    logs: [
      { templateId: "temps", name: "Buffet / Line Temps", store: "WPR", status: "due", slotLabel: "10:00 AM–12:00 PM", dayKey: "2026-12-23", slotKey: "1000" },
    ],
    certs: [
      { sessionId: "c1", employeeFirst: "Maya", employeeLast: "Lee", certName: "Chicken Buffet", store: "WPR", status: "passed", scorePct: 100, latestDate: "2026-12-23" },
    ],
  }, extras || {}));
}

function paintLayout(layout, model, user) {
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

function weekPanel(root) {
  return Array.from(root.querySelectorAll(".home-panel")).find((panel) => panel.textContent.indexOf("This Week's To-Do's") === 0);
}

test("Alert Feed replaces Upcoming with This Week's To-Do's and keeps the other sections", () => {
  const model = feedModel();
  assert.equal(model.feed.some((item) => item.kind === "upcoming" && item.title === "Order Menu's"), true);
  const root = paintLayout("feed", model);
  const titles = headings(root);
  assert.equal(titles.includes("Upcoming"), false);
  assert.equal(titles.includes("This Week's To-Do's"), true);
  assert.equal(titles.includes("Past due"), true);
  assert.equal(titles.includes("Due today"), true);
  assert.equal(titles.includes("Checklists"), true);
  assert.equal(titles.includes("Completed"), true);
  assert.equal(root.textContent.includes("Restroom Check"), true);
  assert.equal(root.textContent.includes("Buffet Temp Log"), true);
  assert.equal(root.textContent.includes("Buffet / Line Temps"), true);
  assert.equal(root.textContent.includes("Maya Lee passed Chicken Buffet"), true);
  const panel = weekPanel(root);
  assert.ok(panel);
  assert.equal(panel.querySelector("h2").textContent, "This Week's To-Do's");
  assert.equal(root.querySelector(".home-feed-list h2") && Array.from(root.querySelectorAll(".home-feed-list h2")).some((node) => node.textContent === "Upcoming"), false);
});

test("Alert Feed This Week's To-Do's uses personal-only assignedPersonally filtering", () => {
  const model = buildHomeModel({
    user: admin,
    stores,
    today: "2026-12-23",
    hour: 10,
    canPastDue: true,
    canTodos: true,
    pastDueReport: {
      items: [
        {
          todoId: "sam-1",
          title: "Sam mats",
          store: "WPR",
          dueDate: "2026-12-24",
          daysFromToday: 1,
          assignedTo: "sam@example.com",
          displayName: "Sam",
        },
        {
          todoId: "open-1",
          title: "Store sweep",
          store: "WPR",
          dueDate: "2026-12-25",
          daysFromToday: 2,
          assignedTo: "",
          displayName: "Unassigned",
        },
        {
          todoId: "mine-1",
          title: "Cassidy order",
          store: "CPR",
          dueDate: "2026-12-24",
          daysFromToday: 1,
          assignedTo: "cassidy@example.com",
          displayName: "Cassidy",
        },
        {
          todoId: "shared-1",
          title: "Shared close",
          store: "WPR",
          dueDate: "2026-12-25",
          daysFromToday: 2,
          assignedTo: "cassidy@example.com,sam@example.com",
          displayName: "Cassidy, Sam",
        },
      ],
    },
  });
  assert.deepEqual(model.weekLines.map((line) => line.id).sort(), ["mine-1", "shared-1"]);
  const root = paintLayout("feed", model, admin);
  const panel = weekPanel(root);
  assert.ok(panel);
  const titles = Array.from(panel.querySelectorAll("a.week-line")).map((link) => link.textContent);
  assert.equal(titles.some((text) => text.includes("Cassidy order")), true);
  assert.equal(titles.some((text) => text.includes("Shared close")), true);
  assert.equal(panel.textContent.includes("Sam mats"), false);
  assert.equal(panel.textContent.includes("Store sweep"), false);
  assert.equal(root.textContent.includes("Upcoming"), false);
  const layoutSource = fs.readFileSync(new URL("../js/home-layout.js", import.meta.url), "utf8");
  assert.match(layoutSource, /function assignedPersonally\(item, email\)/);
  assert.match(layoutSource, /open\.filter\(\(item\) => assignedPersonally\(item, user\.email\)\)/);
});

test("Alert Feed This Week's To-Do's rows deep-link to the matching to-do card", () => {
  const model = feedModel();
  const root = paintLayout("feed", model);
  const panel = weekPanel(root);
  const links = Array.from(panel.querySelectorAll("a.week-line"));
  assert.ok(links.length > 0);
  links.forEach((link) => {
    assert.equal(link.tagName, "A");
    assert.ok(link.querySelector(".week-line-chevron"));
    assert.equal(link.querySelector(".week-line-chevron").getAttribute("aria-hidden"), "true");
    assert.match(link.getAttribute("aria-label") || "", /^Open /);
    assert.equal(link.getAttribute("data-nav"), "mytodos");
    const href = link.getAttribute("href");
    const parsed = routeFromHash(href);
    assert.equal(parsed.name, "mytodos");
    assert.ok(parsed.todoId);
    assert.equal(link.getAttribute("data-week-todo"), parsed.todoId);
    assert.match(href, /^#\/my-todos\?todo=/);
  });
  const hrefs = links.map((link) => link.getAttribute("href")).sort();
  assert.equal(hrefs.includes("#/my-todos?todo=soon-1"), true);
  assert.equal(hrefs.includes("#/my-todos?todo=soon-2"), true);
  assert.equal(hrefs.includes("#/my-todos?todo=sam-soon"), false);
});

test("Today Dashboard and Action-first Launcher stay unchanged by the Alert Feed widget swap", () => {
  const model = feedModel();
  const today = paintLayout("today", model);
  const launcher = paintLayout("launcher", model);
  assert.equal(headings(today).includes("This Week's To-Do's"), false);
  assert.equal(today.querySelector("a.week-line"), null);
  assert.equal(headings(launcher).includes("This Week's To-Do's"), false);
  assert.equal(launcher.querySelector("a.week-line"), null);
  assert.equal(headings(launcher).includes("Up next today"), true);
  const home = fs.readFileSync(new URL("../js/home.js", import.meta.url), "utf8");
  const todayFn = home.slice(home.indexOf("function todayView"), home.indexOf("function actionCard"));
  const launcherFn = home.slice(home.indexOf("function launcherView"), home.indexOf("function feedView"));
  assert.doesNotMatch(todayFn, /This Week's To-Do's/);
  assert.doesNotMatch(launcherFn, /This Week's To-Do's/);
  assert.match(home, /function feedView[\s\S]*weekTodosPanel/);
});

test("people who cannot use to-dos do not get This Week's To-Do's on Alert Feed", () => {
  const model = buildHomeModel({
    user: { name: "Pat Lee", role: "team", email: "pat@example.com" },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    today: "2026-12-23",
    hour: 9,
    canTodos: false,
    canAudits: false,
    canCerts: false,
    todos: [{ todoId: "t1", title: "Mats", store: "WPR", dueDate: "2026-12-24", dueState: "upcoming", assignedTo: "pat@example.com" }],
  });
  const root = paintLayout("feed", model, { email: "pat@example.com" });
  assert.equal(headings(root).includes("This Week's To-Do's"), false);
  assert.equal(headings(root).includes("Upcoming"), false);
  assert.equal(root.querySelector("a.week-line"), null);
});
