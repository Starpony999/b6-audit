import test from "node:test";
import assert from "node:assert/strict";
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
    canAudits: true,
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
        todoId: "sam-1",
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
        dueDate: "2026-12-23",
        dueState: "today",
        assignedTo: "",
      },
      {
        todoId: "soon-1",
        title: "Fun Zone",
        store: "WZ",
        dueDate: "2026-12-24",
        dueState: "upcoming",
        assignedTo: "abbey@example.com",
      },
    ],
    paused: [{ auditId: "paused-1", templateName: "Paused opening", store: "WPR", storeLabel: "Pizza Ranch Wentzville", updatedAt: "2026-12-23T15:00:00.000Z", auditorName: "Maya Lee" }],
    certs: [{ sessionId: "sess-1", employeeFirst: "Maya", employeeLast: "Lee", certName: "Dish", store: "WPR", status: "passed", scorePct: 100, latestDate: "2026-12-23" }],
    logs: [{ templateId: "temps", name: "Buffet / Line Temps", store: "WPR", status: "due", dayKey: "2026-12-23", slotKey: "1000" }],
  }, extras || {}));
}

function paintLayout(model, layout, user) {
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

function weekPanel(root) {
  return Array.from(root.querySelectorAll(".home-panel")).find((panel) => panel.textContent.indexOf("This Week's To-Do's") === 0);
}

function activityPanel(root) {
  return Array.from(root.querySelectorAll(".home-panel")).find((panel) => panel.textContent.indexOf("Recent activity") === 0);
}

test("Action-first Launcher replaces Up next today with This Week's To-Do's", () => {
  const root = paintLayout(weekModel(), "launcher");
  assert.equal(root.querySelector(".home-launcher") != null, true);
  assert.equal(root.textContent.includes("Up next today"), false);
  assert.equal(root.textContent.includes("Nothing else is scheduled."), false);
  const panel = weekPanel(root);
  assert.ok(panel);
  assert.equal(panel.querySelector("h2").textContent, "This Week's To-Do's");
  assert.ok(activityPanel(root));
  const tiles = Array.from(root.querySelectorAll("a.home-action")).map((card) => card.querySelector("strong").textContent);
  assert.deepEqual(tiles, ["Checklists", "Start Audit", "Certify Employee", "Past Due", "Links"]);
});

test("Action-first Launcher This Week's To-Do's uses the same personal rows and deep links as Home", () => {
  const model = weekModel();
  const launcher = paintLayout(model, "launcher");
  const scorecard = paintLayout(model, "scorecard");
  const launcherLinks = Array.from(weekPanel(launcher).querySelectorAll("a.week-line"));
  const scorecardLinks = Array.from(weekPanel(scorecard).querySelectorAll("a.week-line"));
  assert.ok(launcherLinks.length > 0);
  assert.deepEqual(
    launcherLinks.map((link) => [link.getAttribute("href"), link.getAttribute("data-week-todo"), link.textContent]),
    scorecardLinks.map((link) => [link.getAttribute("href"), link.getAttribute("data-week-todo"), link.textContent]),
  );
  launcherLinks.forEach((link) => {
    assert.equal(link.tagName, "A");
    assert.match(link.getAttribute("aria-label") || "", /^Open /);
    assert.equal(link.getAttribute("data-nav"), "mytodos");
    assert.ok(link.querySelector(".week-line-chevron"));
    const parsed = routeFromHash(link.getAttribute("href"));
    assert.equal(parsed.name, "mytodos");
    assert.equal(parsed.todoId, link.getAttribute("data-week-todo"));
    assert.match(link.getAttribute("href"), /^#\/(my-todos|todos)\?todo=/);
  });
  assert.equal(weekPanel(launcher).querySelector("p.week-line"), null);
  assert.equal(weekPanel(launcher).querySelector("a.button"), null);
});

test("Action-first Launcher This Week's To-Do's only lists work assigned personally to the signed-in user", () => {
  const model = buildHomeModel({
    user: admin,
    stores,
    today: "2026-12-23",
    hour: 10,
    canPastDue: true,
    canTodos: true,
    canCerts: true,
    canAudits: true,
    pastDueReport: {
      items: [
        {
          todoId: "sam-1",
          title: "Sam mats",
          store: "WPR",
          dueDate: "2026-12-22",
          daysFromToday: -1,
          assignedTo: "sam@example.com",
          displayName: "Sam",
        },
        {
          todoId: "open-1",
          title: "Store sweep",
          store: "WPR",
          dueDate: "2026-12-23",
          daysFromToday: 0,
          assignedTo: "",
          displayName: "Unassigned",
        },
        {
          todoId: "mine-1",
          title: "Cassidy order",
          store: "CPR",
          dueDate: "2026-12-23",
          daysFromToday: 0,
          assignedTo: "cassidy@example.com",
          displayName: "Cassidy",
        },
        {
          todoId: "shared-1",
          title: "Shared close",
          store: "WPR",
          dueDate: "2026-12-24",
          daysFromToday: 1,
          assignedTo: "cassidy@example.com,sam@example.com",
          displayName: "Cassidy, Sam",
        },
      ],
    },
  });
  const root = paintLayout(model, "launcher", admin);
  const panel = weekPanel(root);
  const hrefs = Array.from(panel.querySelectorAll("a.week-line")).map((link) => link.getAttribute("href"));
  assert.deepEqual(hrefs.sort(), ["#/my-todos?todo=mine-1", "#/my-todos?todo=shared-1"]);
  assert.equal(panel.textContent.includes("Sam mats"), false);
  assert.equal(panel.textContent.includes("Store sweep"), false);
  assert.equal(root.textContent.includes("Up next today"), false);
});

test("Action-first Launcher keeps Recent activity and does not change Today Dashboard", () => {
  const model = weekModel();
  const launcher = paintLayout(model, "launcher");
  const activity = activityPanel(launcher);
  assert.ok(activity);
  assert.equal(activity.querySelector("h2").textContent, "Recent activity");
  assert.equal(activity.textContent.includes("Maya Lee passed Dish"), true);

  const today = paintLayout(model, "today");
  assert.equal(today.querySelector(".home-today") != null, true);
  assert.equal(today.querySelector(".home-today-split") != null, true);
  assert.equal(Array.from(today.querySelectorAll("h2")).some((node) => node.textContent === "This Week's To-Do's"), true);
  assert.equal(Array.from(today.querySelectorAll("h2")).some((node) => node.textContent === "Past due"), true);
  assert.equal(today.textContent.includes("Up next today"), false);
  assert.equal(today.textContent.includes("Recent activity"), false);
});

test("Action-first Launcher empty This Week's To-Do's stays plain text", () => {
  const root = paintLayout(weekModel({ todos: [], paused: [], certs: [], logs: [] }), "launcher");
  const panel = weekPanel(root);
  assert.ok(panel);
  assert.equal(panel.textContent.includes("Nothing due this week."), true);
  assert.equal(panel.querySelector("a.week-line"), null);
});
