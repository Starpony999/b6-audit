import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import { invalidateHome, paintHome } from "../js/home.js";
import {
  DEFAULT_CUSTOM_STARTER,
  HOME_STARTERS,
  HOME_WIDGET_DEFAULT_SIZE,
  HOME_WIDGET_DESIGN_WIDTH,
  HOME_WIDGET_SIZE_LABELS,
  HOME_WIDGET_TYPE_MAX,
  HOME_WIDGET_TYPE_MIN,
  buildHomeModel,
  cleanColumn,
  homeWidgetBoxScale,
  homeWidgetColumnWidth,
  homeWidgetDefaultSize,
  homeWidgetScale,
  homeWidgetScaleForSize,
  homeWidgetScaledHeight,
  homeWidgetTypeScale,
  parseHomeLayoutConfig,
  readHomeLayoutConfig,
  starterWidgets,
  writeHomeLayoutConfig,
} from "../js/home-layout.js";

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

const stores = [
  { code: "WPR", label: "Pizza Ranch Wentzville" },
  { code: "CPR", label: "Pizza Ranch Cottleville" },
];

function managerUser() {
  return { name: "Abbey Stone", role: "manager", email: "abbey@example.com" };
}

function modelFor(user) {
  return buildHomeModel({
    user,
    stores,
    today: "2026-12-23",
    hour: 9,
    canCerts: true,
    canTodos: true,
    canAudits: true,
    canLogs: true,
    canSales: true,
    todos: [],
    paused: [],
    certs: [],
    logs: [],
  });
}

function paint(user, extras, ctx) {
  installDom();
  invalidateHome();
  const root = document.createElement("div");
  const storage = (ctx && ctx.storage) || memory();
  paintHome(root, modelFor(user), Object.assign({
    layoutConfig: readHomeLayoutConfig(storage, user),
    storage,
    user,
    stores,
    canSales: true,
    salesData: { ok: true, configured: false, stores: {}, comments: [] },
  }, extras || {}, ctx || {}));
  return { root, storage };
}

function openMenu(root) {
  Array.from(root.querySelectorAll("button")).find((node) => node.textContent === "Home layout").click();
}

function clickText(root, text) {
  const node = Array.from(root.querySelectorAll("button")).find((item) => item.textContent === text || (item.querySelector("strong") && item.querySelector("strong").textContent === text) || String(item.textContent || "").includes(text));
  assert.ok(node, text);
  node.click();
  return node;
}

test("widget size labels are Small, Medium, and Large while saved columns stay half/one/two", () => {
  assert.deepEqual(HOME_WIDGET_SIZE_LABELS, { half: "Small", one: "Medium", two: "Large" });
  assert.equal(cleanColumn("half"), "half");
  assert.equal(cleanColumn("one"), "one");
  assert.equal(cleanColumn("two"), "two");
  assert.equal(cleanColumn("small"), "half");
  assert.equal(cleanColumn("medium"), "one");
  assert.equal(cleanColumn("large"), "two");
  assert.equal(cleanColumn("1/2 col"), "half");
  assert.equal(cleanColumn("1 col"), "one");
  assert.equal(cleanColumn("2 cols"), "two");
});

test("each widget scales from its own default width, and type stays in a modest clamp", () => {
  assert.equal(HOME_WIDGET_DESIGN_WIDTH, 440);
  assert.equal(HOME_WIDGET_TYPE_MIN, 0.85);
  assert.equal(HOME_WIDGET_TYPE_MAX, 1.2);
  assert.equal(homeWidgetDefaultSize("scorecards"), "two");
  assert.equal(homeWidgetDefaultSize("links"), "two");
  assert.equal(homeWidgetDefaultSize("weekTodos"), "one");
  assert.equal(homeWidgetDefaultSize("certifications"), "one");
  assert.deepEqual(HOME_WIDGET_DEFAULT_SIZE.salesLabor, "two");
  const canvas = 860;
  const small = homeWidgetColumnWidth("half", canvas);
  const medium = homeWidgetColumnWidth("one", canvas);
  const large = homeWidgetColumnWidth("two", canvas);
  assert.equal(Math.round(large), 860);
  assert.ok(homeWidgetBoxScale(small, large) < 0.3);
  assert.equal(homeWidgetTypeScale(0.5), 0.85);
  assert.equal(homeWidgetTypeScale(1), 1);
  assert.equal(homeWidgetTypeScale(2), 1.2);
  assert.equal(homeWidgetScale(small, { viewportWidth: 1100, widgetId: "scorecards", canvasWidth: canvas }), homeWidgetBoxScale(small, large));
  assert.equal(homeWidgetScale(medium, { viewportWidth: 1100, widgetId: "weekTodos", canvasWidth: canvas }), 1);
  assert.equal(homeWidgetScale(220, { viewportWidth: 390 }), 1);
  assert.equal(homeWidgetScaledHeight(300, 0.5), 150);
  assert.equal(homeWidgetScaledHeight(300, 2), 600);
  assert.equal(homeWidgetScaleForSize("half", "scorecards"), 0.25);
  assert.equal(homeWidgetScaleForSize("one", "weekTodos"), 1);
  assert.equal(homeWidgetScaleForSize("two", "links"), 1);
});

test("custom Home widgets wrap contents in a scale frame and keep saved style values", () => {
  const user = managerUser();
  const storage = memory();
  writeHomeLayoutConfig(storage, user.email, {
    activeId: "custom-scale",
    layouts: [{
      id: "custom-scale",
      name: "Scale board",
      starter: "today",
      widgets: starterWidgets("today").map((item) => item.id === "summaryTiles" ? Object.assign({}, item, { column: "half", style: "compact" }) : item),
    }],
  });
  const { root } = paint(user, {}, { storage, user, layout: "custom-scale" });
  const widget = Array.from(root.querySelectorAll(".home-custom-widget")).find((node) => node.dataset.widget === "summaryTiles");
  assert.ok(widget);
  assert.equal(widget.dataset.size, "half");
  assert.equal(widget.dataset.style, "compact");
  assert.ok(widget.querySelector(".home-custom-widget-body .home-custom-widget-scale"));
  const saved = parseHomeLayoutConfig(readHomeLayoutConfig(storage, user));
  assert.equal(saved.layouts[0].widgets.find((item) => item.id === "summaryTiles").column, "half");
  assert.equal(saved.layouts[0].widgets.find((item) => item.id === "summaryTiles").style, "compact");
  assert.equal(saved.layouts[0].starter, "today");
});

test("Sales & Labor is one card with a Collapse/Expand chevron", () => {
  const user = managerUser();
  const { root } = paint(user);
  const shell = root.querySelector(".home-sales-shell");
  assert.ok(shell);
  assert.equal(shell.querySelectorAll(".home-sales-collapse").length, 1);
  assert.ok(shell.querySelector("#homeSalesDashboard"));
  assert.equal(shell.querySelector(".home-sales-title").textContent, "Sales & Labor");
  const toggle = shell.querySelector(".home-sales-collapse-btn");
  assert.equal(toggle.getAttribute("aria-label"), "Collapse");
  assert.equal(toggle.textContent, "");
  toggle.click();
  const collapsed = root.querySelector(".home-sales-shell");
  assert.equal(collapsed.classList.contains("is-collapsed"), true);
  assert.equal(collapsed.querySelector(".home-sales-collapse-btn").getAttribute("aria-label"), "Expand");
  assert.equal(root.querySelector("#homeSalesDashboard").hidden, true);
  assert.equal(collapsed.querySelector(".home-sales-title").textContent, "Sales & Labor");
});

test("new layouts default to Store Scorecard, keep saved starters, and reset to the chosen template", () => {
  assert.equal(DEFAULT_CUSTOM_STARTER, "scorecard");
  assert.deepEqual(HOME_STARTERS.map((item) => item.id), ["scorecard", "today", "launcher", "feed", "scratch"]);
  const user = managerUser();
  const { root, storage } = paint(user);
  openMenu(root);
  clickText(root, "New custom layout");
  const selected = root.querySelector(".home-starter-list .home-layout-choice.is-current strong");
  assert.equal(selected.textContent, "Store Scorecard");
  assert.ok(Array.from(root.querySelectorAll(".home-custom-widget")).some((node) => node.dataset.widget === "scorecards"));
  const first = root.querySelector(".home-custom-widget");
  Array.from(first.querySelectorAll("button")).find((node) => node.getAttribute("aria-label") === "Move down").click();
  clickText(root, "Reset to starter template");
  assert.equal(root.querySelector(".home-custom-widget").dataset.widget, starterWidgets("scorecard").find((item) => item.enabled).id);

  clickText(root, "Start from scratch");
  clickText(root, "Reset to starter template");
  const scratchIds = Array.from(root.querySelectorAll(".home-custom-widget")).map((node) => node.dataset.widget);
  assert.deepEqual(scratchIds, ["salesLabor"]);

  const existing = memory();
  writeHomeLayoutConfig(existing, user.email, {
    activeId: "custom-today",
    layouts: [{ id: "custom-today", name: "Today board", starter: "today", widgets: starterWidgets("today") }],
  });
  const edited = paint(user, {}, { storage: existing, user, layout: "custom-today" });
  openMenu(edited.root);
  clickText(edited.root, "Edit");
  assert.equal(edited.root.querySelector(".home-starter-list"), null);
  const todayFirst = edited.root.querySelector(".home-custom-widget");
  Array.from(todayFirst.querySelectorAll("button")).find((node) => node.getAttribute("aria-label") === "Move down").click();
  clickText(edited.root, "Reset to starter template");
  assert.equal(edited.root.querySelector(".home-custom-widget").dataset.widget, "salesLabor");
  clickText(edited.root, "Cancel");
  assert.equal(readHomeLayoutConfig(existing, user).layouts[0].starter, "today");
});

test("editor toolbar uses Move up, Move down, and Drag to move icon buttons with keyboard reorder", () => {
  const user = managerUser();
  const storage = memory();
  writeHomeLayoutConfig(storage, user.email, {
    activeId: "custom-tools",
    layouts: [{ id: "custom-tools", name: "Tools", starter: "today", widgets: starterWidgets("today") }],
  });
  const { root } = paint(user, {}, { storage, user, layout: "custom-tools" });
  openMenu(root);
  clickText(root, "Edit");
  const widgets = Array.from(root.querySelectorAll(".home-custom-widget"));
  const second = widgets[1];
  const handle = second.querySelector(".home-widget-handle");
  const up = second.querySelector(".home-widget-move-up");
  const down = second.querySelector(".home-widget-move-down");
  assert.equal(handle.getAttribute("aria-label"), "Drag to move");
  assert.equal(up.getAttribute("aria-label"), "Move up");
  assert.equal(down.getAttribute("aria-label"), "Move down");
  assert.equal(handle.textContent, "");
  assert.equal(up.textContent, "");
  assert.equal(down.textContent, "");
  assert.equal(Array.from(root.querySelectorAll("button")).some((node) => node.textContent === "Up" || node.textContent === "Down" || node.textContent === "Drag"), false);
  const before = widgets.map((node) => node.dataset.widget);
  up.click();
  const afterClick = Array.from(root.querySelectorAll(".home-custom-widget")).map((node) => node.dataset.widget);
  assert.equal(afterClick[0], before[1]);
  const moved = Array.from(root.querySelectorAll(".home-custom-widget"))[0];
  moved.querySelector(".home-widget-handle").dispatchEvent({ type: "keydown", key: "ArrowDown", preventDefault() {} });
  const afterKey = Array.from(root.querySelectorAll(".home-custom-widget")).map((node) => node.dataset.widget);
  assert.equal(afterKey[1], before[1]);
  const focused = Array.from(root.querySelectorAll(".home-custom-widget")).find((node) => node.dataset.widget === before[1]);
  assert.equal(document.activeElement, focused.querySelector(".home-widget-handle"));
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  assert.match(css, /\.home-widget-handle[\s\S]*border:\s*2px solid var\(--maroon\)/);
});
