import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import { invalidateHome, paintHome } from "../js/home.js";
import {
  CUSTOM_LAYOUT_CAP_MESSAGE,
  DEFAULT_HOME_LAYOUT_ID,
  HOME_LAYOUTS,
  MAX_CUSTOM_LAYOUTS,
  buildHomeModel,
  defaultHomeLayout,
  emptyHomeLayoutConfig,
  homeLayoutConfigKey,
  homeLayoutKey,
  moveWidget,
  parseHomeLayoutConfig,
  readHomeLayout,
  readHomeLayoutConfig,
  starterWidgets,
  validateHomeLayoutConfig,
  validateLayoutName,
  widgetAllowed,
  writeHomeLayoutConfig,
} from "../js/home-layout.js";

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  };
}

const stores = [
  { code: "WPR", label: "Pizza Ranch Wentzville" },
  { code: "CPR", label: "Pizza Ranch Cottleville" },
];

function managerUser() {
  return {
    name: "Abbey Stone",
    role: "manager",
    email: "abbey@example.com",
  };
}

function adminUser() {
  return {
    name: "Cassidy",
    role: "admin",
    admin: true,
    email: "cassidy@example.com",
  };
}

function modelFor(user, extras) {
  return buildHomeModel(Object.assign({
    user,
    stores: user.role === "admin" ? stores.concat([{ code: "WZ", label: "Ziggi's Coffee Wentzville" }]) : stores,
    today: "2026-12-23",
    hour: 9,
    canCerts: true,
    canTodos: true,
    canAudits: true,
    canLogs: true,
    canPastDue: user.role === "admin",
    canManageUsers: user.role === "admin",
    todos: [
      {
        todoId: "mine-1",
        title: "Buffet Temp Log",
        store: "WPR",
        dueDate: "2026-12-23",
        dueState: "today",
        assignedTo: user.email,
      },
      {
        todoId: "sam-1",
        title: "Sam mats",
        store: "WPR",
        dueDate: "2026-12-23",
        dueState: "today",
        assignedTo: "sam@example.com",
      },
    ],
    paused: [{ auditId: "a1", templateName: "Opening", store: "WPR", storeLabel: "Pizza Ranch Wentzville" }],
    certs: [{ sessionId: "c1", employeeFirst: "Maya", employeeLast: "Lee", certName: "Dish", store: "WPR", status: "passed", scorePct: 100, latestDate: "2026-12-23" }],
    logs: [{ templateId: "temps", name: "Buffet / Line Temps", store: "WPR", status: "due", slotLabel: "10:00 AM", dayKey: "2026-12-23", slotKey: "1000" }],
  }, extras || {}));
}

function paint(user, extras, ctx) {
  installDom();
  invalidateHome();
  const root = document.createElement("div");
  const storage = (ctx && ctx.storage) || memory();
  paintHome(root, modelFor(user, extras), Object.assign({
    layout: readHomeLayout(storage, user, stores),
    layoutConfig: readHomeLayoutConfig(storage, user),
    storage,
    user,
    stores,
  }, ctx || {}));
  return { root, storage };
}

function openMenu(root) {
  const button = Array.from(root.querySelectorAll("button")).find((node) => node.textContent === "Home layout");
  button.click();
  return root.querySelector(".home-layout-panel");
}

function clickText(root, text) {
  const node = Array.from(root.querySelectorAll("button")).find((item) => item.textContent === text || (item.querySelector("strong") && item.querySelector("strong").textContent === text));
  assert.ok(node, text);
  node.click();
  return node;
}

test("Store Scorecard is the first preset and the default for every role", () => {
  assert.equal(HOME_LAYOUTS[0].id, "scorecard");
  assert.equal(HOME_LAYOUTS[0].title, "Store Scorecard");
  [
    { role: "admin", stores: [{ code: "WPR" }] },
    { role: "manager", stores },
    { role: "gm", stores: [{ code: "CPR" }] },
    { role: "team", stores: [{ code: "WZ" }] },
  ].forEach((entry) => {
    assert.equal(defaultHomeLayout(entry, entry.stores), "scorecard");
    assert.equal(readHomeLayout(memory(), { email: "pat@example.com", role: entry.role }, entry.stores), "scorecard");
  });
});

test("legacy and unknown saved layout IDs fall back to Store Scorecard", () => {
  const storage = memory();
  const user = { email: "abbey@example.com", role: "manager" };
  ["today", "launcher", "feed", "deleted-layout", "nope"].forEach((id) => {
    storage.setItem(homeLayoutKey(user.email), id);
    assert.equal(readHomeLayout(storage, user, stores), "scorecard", id);
  });
  storage.setItem(homeLayoutConfigKey(user.email), "{not json");
  assert.deepEqual(readHomeLayoutConfig(storage, user), emptyHomeLayoutConfig());
  assert.equal(parseHomeLayoutConfig({ activeId: "today", layouts: [] }).activeId, "scorecard");
  assert.equal(parseHomeLayoutConfig({ activeId: "missing", layouts: [{ id: "custom-1", name: "Mine", starter: "today", widgets: [] }] }).activeId, "scorecard");
});

test("the Home layout menu lists Store Scorecard first, then custom layouts, then New custom layout", () => {
  const storage = memory();
  const user = managerUser();
  writeHomeLayoutConfig(storage, user.email, {
    activeId: "scorecard",
    layouts: [{ id: "custom-morning", name: "Morning shift", starter: "today", widgets: starterWidgets("today") }],
  });
  const { root } = paint(user, {}, { storage, user });
  const panel = openMenu(root);
  const titles = Array.from(panel.querySelectorAll("strong")).map((node) => node.textContent);
  assert.equal(titles[0], "Store Scorecard");
  assert.equal(titles.includes("Morning shift"), true);
  assert.equal(titles.includes("New custom layout"), true);
  assert.equal(titles.includes("Today Dashboard"), false);
  assert.equal(titles.includes("Action-First Launcher"), false);
  assert.equal(titles.includes("Alert Feed"), false);
  assert.equal(root.querySelector(".home-score") != null, true);
});

test("creating a custom layout requires a trimmed name and can start from each template", () => {
  const user = managerUser();
  const { root, storage } = paint(user);
  openMenu(root);
  clickText(root, "New custom layout");
  assert.equal(root.querySelector(".home-layout-editor h2").textContent, "New custom layout");
  const starters = Array.from(root.querySelectorAll(".home-starter-list strong")).map((node) => node.textContent);
  assert.deepEqual(starters, ["Store Scorecard", "Today Dashboard", "Action-First Launcher", "Alert Feed", "Start from scratch"]);
  const selected = root.querySelector(".home-starter-list .home-layout-choice.is-current strong");
  assert.equal(selected && selected.textContent, "Store Scorecard");
  clickText(root, "Save");
  assert.equal(root.querySelector(".home-layout-error").hidden, false);
  assert.match(root.querySelector(".home-layout-error").textContent, /name/i);
  root.querySelector("#homeLayoutName").value = "   ";
  clickText(root, "Save");
  assert.match(root.querySelector(".home-layout-error").textContent, /name/i);
  root.querySelector("#homeLayoutName").value = "  Close checklist  ";
  clickText(root, "Today Dashboard");
  const weekWidget = Array.from(root.querySelectorAll(".home-custom-widget")).find((node) => node.dataset.widget === "weekTodos");
  assert.ok(weekWidget);
  assert.equal(weekWidget.textContent.includes("This Week's To-Do's"), true);
  clickText(root, "Save");
  const saved = readHomeLayoutConfig(storage, user);
  assert.equal(saved.layouts.length, 1);
  assert.equal(saved.layouts[0].name, "Close checklist");
  assert.equal(saved.activeId, saved.layouts[0].id);
  assert.equal(saved.layouts[0].starter, "today");
  assert.equal(saved.layouts[0].widgets.some((item) => item.id === "weekTodos" && item.enabled), true);
});

test("a saved custom layout renders This Week's To-Do's with personal-only filtering and deep links", () => {
  const storage = memory();
  const user = managerUser();
  writeHomeLayoutConfig(storage, user.email, {
    activeId: "custom-week",
    layouts: [{
      id: "custom-week",
      name: "My week",
      starter: "today",
      widgets: starterWidgets("today"),
    }],
  });
  const { root } = paint(user, {}, { storage, user, layout: "custom-week" });
  const panel = Array.from(root.querySelectorAll(".home-panel")).find((node) => node.textContent.indexOf("This Week's To-Do's") === 0);
  assert.ok(panel);
  assert.equal(panel.querySelector("h2").textContent, "This Week's To-Do's");
  assert.equal(panel.textContent.includes("Buffet Temp Log"), true);
  assert.equal(panel.textContent.includes("Sam mats"), false);
  const link = panel.querySelector("a.week-line");
  assert.equal(link.getAttribute("href"), "#/my-todos?todo=mine-1");
  const source = fs.readFileSync(new URL("../js/home.js", import.meta.url), "utf8");
  assert.equal((source.match(/function weekTodosPanel\(model, ctx\)/g) || []).length, 1);
  assert.match(source, /if \(id === "weekTodos"\) return weekTodosPanel\(model, ctx\)/);
});

test("edit, rename, and delete keep Store Scorecard as the fallback", () => {
  const storage = memory();
  const user = managerUser();
  writeHomeLayoutConfig(storage, user.email, {
    activeId: "custom-week",
    layouts: [{ id: "custom-week", name: "My week", starter: "launcher", widgets: starterWidgets("launcher") }],
  });
  let view = paint(user, {}, { storage, user, layout: "custom-week" });
  openMenu(view.root);
  clickText(view.root, "Rename");
  const rename = view.root.querySelector(".home-layout-rename input");
  rename.value = "Weekend open";
  view.root.querySelector(".home-layout-rename").dispatchEvent({ type: "submit", preventDefault() {}, target: view.root.querySelector(".home-layout-rename") });
  assert.equal(readHomeLayoutConfig(storage, user).layouts[0].name, "Weekend open");

  view = paint(user, {}, { storage, user, layout: "custom-week" });
  openMenu(view.root);
  clickText(view.root, "Edit");
  assert.equal(view.root.querySelector("#homeLayoutName").value, "Weekend open");
  const name = view.root.querySelector("#homeLayoutName");
  name.value = "Weekend open";
  const reset = Array.from(view.root.querySelectorAll("button")).find((node) => node.textContent === "Reset to starter template");
  assert.ok(reset);
  const first = view.root.querySelector(".home-custom-widget");
  const down = Array.from(first.querySelectorAll("button")).find((node) => node.getAttribute("aria-label") === "Move down");
  down.click();
  clickText(view.root, "Cancel");
  assert.equal(readHomeLayoutConfig(storage, user).layouts[0].widgets[0].id, starterWidgets("launcher")[0].id);

  view = paint(user, {}, { storage, user, layout: "custom-week" });
  openMenu(view.root);
  clickText(view.root, "Delete");
  const after = readHomeLayoutConfig(storage, user);
  assert.equal(after.layouts.length, 0);
  assert.equal(after.activeId, DEFAULT_HOME_LAYOUT_ID);
});

test("people can save at most 3 custom layouts", () => {
  const storage = memory();
  const user = managerUser();
  writeHomeLayoutConfig(storage, user.email, {
    activeId: "scorecard",
    layouts: [1, 2, 3].map((n) => ({ id: "custom-" + n, name: "Layout " + n, starter: "scratch", widgets: starterWidgets("scratch") })),
  });
  const { root } = paint(user, {}, { storage, user });
  const panel = openMenu(root);
  assert.match(panel.textContent, /You can save up to 3 custom layouts/);
  const add = Array.from(panel.querySelectorAll("button")).find((node) => node.textContent.includes("New custom layout"));
  assert.equal(add.disabled, true);
  const tooMany = validateHomeLayoutConfig({
    activeId: "scorecard",
    layouts: [1, 2, 3, 4].map((n) => ({ id: "custom-" + n, name: "Layout " + n, starter: "scratch", widgets: [{ id: "weekTodos", enabled: true, column: "full" }] })),
  });
  assert.equal(tooMany.ok, false);
  assert.equal(tooMany.message, CUSTOM_LAYOUT_CAP_MESSAGE);
  assert.equal(MAX_CUSTOM_LAYOUTS, 3);
});

test("permission-gated widgets are offered and rendered only when the person can use them", () => {
  const teamModel = modelFor({ name: "Pat", role: "team", email: "pat@example.com" }, {
    canAudits: false,
    canTodos: false,
    canCerts: false,
    canLogs: false,
    canPastDue: false,
  });
  assert.equal(widgetAllowed("weekTodos", teamModel), false);
  assert.equal(widgetAllowed("audits", teamModel), false);
  assert.equal(widgetAllowed("certifications", teamModel), false);
  assert.equal(widgetAllowed("links", teamModel), true);
  const storage = memory();
  const team = { name: "Pat", role: "team", email: "pat@example.com" };
  writeHomeLayoutConfig(storage, team.email, {
    activeId: "custom-team",
    layouts: [{
      id: "custom-team",
      name: "Team board",
      starter: "today",
      widgets: starterWidgets("today"),
    }],
  });
  installDom();
  invalidateHome();
  const root = document.createElement("div");
  paintHome(root, teamModel, {
    layout: "custom-team",
    layoutConfig: readHomeLayoutConfig(storage, team),
    storage,
    user: team,
    stores,
  });
  const headings = Array.from(root.querySelectorAll("h2")).map((node) => node.textContent);
  assert.equal(headings.includes("This Week's To-Do's"), false);
  assert.equal(headings.includes("Today's audits"), false);
  openMenu(root);
  clickText(root, "Edit");
  const unused = Array.from(root.querySelectorAll(".home-unused-widget")).map((node) => node.textContent);
  const canvas = Array.from(root.querySelectorAll(".home-custom-widget")).map((node) => node.dataset.widget);
  assert.equal(unused.some((text) => text.includes("This Week's To-Do's")), false);
  assert.equal(unused.some((text) => text.includes("Today's audits")), false);
  assert.equal(canvas.includes("weekTodos"), false);
  assert.equal(canvas.includes("audits"), false);
  assert.equal(canvas.includes("links") || unused.some((text) => text.includes("Links")), true);
});

test("Up and Down reorder widgets and Left Right Full columns are saved", () => {
  const widgets = starterWidgets("today");
  const checklistsAt = widgets.findIndex((item) => item.id === "checklists");
  const moved = moveWidget(widgets, "checklists", 1);
  assert.equal(moved[checklistsAt].id, "weekTodos");
  assert.equal(moved[checklistsAt + 1].id, "checklists");
  const storage = memory();
  const user = managerUser();
  writeHomeLayoutConfig(storage, user.email, {
    activeId: "custom-cols",
    layouts: [{
      id: "custom-cols",
      name: "Columns",
      starter: "scratch",
      widgets: [
        { id: "weekTodos", enabled: true, column: "left" },
        { id: "audits", enabled: true, column: "right" },
        { id: "summaryTiles", enabled: true, column: "full" },
      ],
    }],
  });
  const { root } = paint(user, {}, { storage, user, layout: "custom-cols" });
  assert.ok(root.querySelector(".home-custom"));
  assert.equal(root.querySelector('[data-widget="weekTodos"]').dataset.size, "one");
  assert.equal(root.querySelector('[data-widget="audits"]').dataset.size, "one");
  assert.equal(root.querySelector('[data-widget="summaryTiles"]').dataset.size, "two");
  const parsed = parseHomeLayoutConfig({
    activeId: "custom-cols",
    layouts: [{
      id: "custom-cols",
      name: "Columns",
      starter: "scratch",
      widgets: [
        { id: "weekTodos", enabled: true, column: "left" },
        { id: "nope", enabled: true, column: "left" },
        { id: "audits", enabled: true, column: "sideways" },
      ],
    }],
  });
  assert.equal(parsed.layouts[0].widgets.some((item) => item.id === "nope"), false);
  assert.equal(parsed.layouts[0].widgets.find((item) => item.id === "weekTodos").column, "one");
  assert.equal(parsed.layouts[0].widgets.find((item) => item.id === "audits").column, "two");
  assert.equal(parsed.layouts[0].widgets.find((item) => item.id === "audits").style, "default");
});

test("required names are trimmed and blank names are rejected", () => {
  assert.equal(validateLayoutName("   "), "Give this layout a name.");
  assert.equal(validateLayoutName("  Night close  "), "");
  assert.equal(validateLayoutName("x".repeat(41)), "Use 40 characters or fewer for the name.");
});

test("starter templates keep This Week's To-Do's on the shared personal list", () => {
  ["today", "launcher", "feed", "scorecard"].forEach((starter) => {
    assert.equal(starterWidgets(starter).some((item) => item.id === "weekTodos" && item.enabled), true, starter);
  });
  const source = fs.readFileSync(new URL("../js/home-layout.js", import.meta.url), "utf8");
  assert.match(source, /function assignedPersonally\(item, email\)/);
});

test("admins also land on Store Scorecard by default", () => {
  const { root } = paint(adminUser());
  assert.ok(root.querySelector(".home-score"));
  const panel = openMenu(root);
  assert.equal(panel.querySelector("strong").textContent, "Store Scorecard");
});
