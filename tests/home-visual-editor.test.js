import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import { invalidateHome, paintHome } from "../js/home.js";
import {
  addWidget,
  buildHomeModel,
  cleanColumn,
  isSalesLaborCollapsed,
  localCalendarDate,
  movePlacedWidget,
  parseHomeLayoutConfig,
  readHomeLayoutConfig,
  removeWidget,
  resizeWidget,
  salesLaborCollapseKey,
  setSalesLaborCollapsed,
  starterWidgets,
  unusedWidgets,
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
  return {
    name: "Abbey Stone",
    role: "manager",
    email: "abbey@example.com",
  };
}

function modelFor(user, extras) {
  return buildHomeModel(Object.assign({
    user,
    stores,
    today: "2026-12-23",
    hour: 9,
    canCerts: true,
    canTodos: true,
    canAudits: true,
    canLogs: true,
    canSales: extras && extras.canSales,
    todos: [{
      todoId: "mine-1",
      title: "Buffet Temp Log",
      store: "WPR",
      dueDate: "2026-12-23",
      dueState: "today",
      assignedTo: user.email,
    }],
    paused: [],
    certs: [],
    logs: [],
  }, extras || {}));
}

function paint(user, extras, ctx) {
  installDom();
  invalidateHome();
  const root = document.createElement("div");
  const storage = (ctx && ctx.storage) || memory();
  paintHome(root, modelFor(user, extras), Object.assign({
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

function widgetCard(root, id) {
  return Array.from(root.querySelectorAll(".home-custom-widget")).find((node) => node.dataset.widget === id);
}

test("legacy left/right/full sizes normalize to 1 col and 2 cols and keep a default style", () => {
  assert.equal(cleanColumn("left"), "one");
  assert.equal(cleanColumn("right"), "one");
  assert.equal(cleanColumn("full"), "two");
  assert.equal(cleanColumn("half"), "half");
  assert.equal(cleanColumn("1/2 col"), "half");
  const parsed = parseHomeLayoutConfig({
    activeId: "custom-legacy",
    layouts: [{
      id: "custom-legacy",
      name: "Legacy",
      starter: "today",
      widgets: [
        { id: "weekTodos", enabled: true, column: "left" },
        { id: "audits", enabled: true, column: "right", style: "compact" },
        { id: "links", enabled: true, column: "full" },
        { id: "summaryTiles", enabled: true, column: "half" },
      ],
    }],
  });
  const widgets = parsed.layouts[0].widgets;
  assert.equal(widgets.find((item) => item.id === "weekTodos").column, "one");
  assert.equal(widgets.find((item) => item.id === "audits").column, "one");
  assert.equal(widgets.find((item) => item.id === "links").column, "two");
  assert.equal(widgets.find((item) => item.id === "summaryTiles").column, "half");
  assert.equal(widgets.find((item) => item.id === "weekTodos").style, "default");
  assert.equal(widgets.find((item) => item.id === "audits").style, "compact");
  assert.equal(widgets.find((item) => item.id === "links").style, "default");
});

test("normalization always keeps Sales & Labor on scratch, starters, and legacy layouts", () => {
  ["scratch", "today", "launcher", "feed", "scorecard"].forEach((starter) => {
    const widgets = starterWidgets(starter);
    const sales = widgets.find((item) => item.id === "salesLabor");
    assert.ok(sales, starter);
    assert.equal(sales.enabled, true, starter);
    assert.equal(sales.column, "two", starter);
    assert.equal(sales.style, "default", starter);
  });
  const parsed = parseHomeLayoutConfig({
    activeId: "custom-old",
    layouts: [{
      id: "custom-old",
      name: "Old",
      starter: "scratch",
      widgets: [{ id: "links", enabled: true, column: "full" }],
    }],
  });
  const sales = parsed.layouts[0].widgets.find((item) => item.id === "salesLabor");
  assert.equal(sales.enabled, true);
  assert.equal(sales.column, "two");
  assert.equal(parsed.layouts[0].widgets[0].id, "salesLabor");
  const disabled = parseHomeLayoutConfig({
    activeId: "custom-off",
    layouts: [{
      id: "custom-off",
      name: "Off",
      starter: "scratch",
      widgets: [{ id: "salesLabor", enabled: false, column: "half" }],
    }],
  });
  assert.equal(disabled.layouts[0].widgets.find((item) => item.id === "salesLabor").enabled, true);
});

test("editor add, remove, reorder, and resize update the live canvas and unused tray", () => {
  const user = managerUser();
  const { root, storage } = paint(user);
  openMenu(root);
  clickText(root, "New custom layout");
  assert.ok(root.querySelector(".home-layout-editor"));
  assert.ok(root.querySelector(".home-unused-tray"));
  assert.ok(root.querySelector(".home-custom.is-editing"));
  root.querySelector("#homeLayoutName").value = "Live board";
  const unusedBefore = Array.from(root.querySelectorAll(".home-unused-widget")).map((node) => node.dataset.widget);
  assert.equal(unusedBefore.includes("checklists"), true);
  assert.equal(unusedBefore.includes("salesLabor"), false);
  const addChecklists = Array.from(root.querySelectorAll(".home-unused-widget")).find((node) => node.dataset.widget === "checklists");
  addChecklists.querySelector(".home-unused-add").click();
  assert.ok(widgetCard(root, "checklists"));
  assert.equal(Array.from(root.querySelectorAll(".home-unused-widget")).some((node) => node.dataset.widget === "checklists"), false);

  const addAudits = Array.from(root.querySelectorAll(".home-unused-widget")).find((node) => node.dataset.widget === "audits");
  addAudits.querySelector(".home-unused-add").click();
  const checklists = widgetCard(root, "checklists");
  Array.from(checklists.querySelectorAll("button")).find((node) => node.getAttribute("aria-label") === "Move down").click();
  const order = Array.from(root.querySelectorAll(".home-custom-widget")).map((node) => node.dataset.widget);
  assert.ok(order.indexOf("audits") < order.indexOf("checklists"));

  const sizeBtn = Array.from(widgetCard(root, "checklists").querySelectorAll(".home-widget-size")).find((node) => node.textContent === "Small");
  sizeBtn.click();
  assert.equal(widgetCard(root, "checklists").dataset.size, "half");
  Array.from(widgetCard(root, "checklists").querySelectorAll(".home-widget-size")).find((node) => node.textContent === "Large").click();
  assert.equal(widgetCard(root, "checklists").dataset.size, "two");

  Array.from(widgetCard(root, "audits").querySelectorAll("button")).find((node) => node.textContent === "Remove").click();
  assert.equal(widgetCard(root, "audits"), undefined);
  assert.equal(Array.from(root.querySelectorAll(".home-unused-widget")).some((node) => node.dataset.widget === "audits"), true);

  clickText(root, "Save");
  const saved = readHomeLayoutConfig(storage, user);
  assert.equal(saved.layouts[0].name, "Live board");
  assert.equal(saved.layouts[0].widgets.find((item) => item.id === "checklists").enabled, true);
  assert.equal(saved.layouts[0].widgets.find((item) => item.id === "checklists").column, "two");
  assert.equal(saved.layouts[0].starter, "scorecard");
  assert.equal(saved.layouts[0].widgets.find((item) => item.id === "audits").enabled, false);
  assert.equal(saved.layouts[0].widgets.find((item) => item.id === "salesLabor").enabled, true);
});

test("Sales & Labor cannot be removed and never appears in Unused widgets", () => {
  const user = managerUser();
  const storage = memory();
  writeHomeLayoutConfig(storage, user.email, {
    activeId: "custom-sales",
    layouts: [{
      id: "custom-sales",
      name: "Sales board",
      starter: "scratch",
      widgets: starterWidgets("scratch"),
    }],
  });
  const { root } = paint(user, { canSales: true }, { storage, user, layout: "custom-sales", canSales: true });
  assert.ok(root.querySelector("#homeSalesDashboard"));
  openMenu(root);
  clickText(root, "Edit");
  const sales = widgetCard(root, "salesLabor");
  assert.ok(sales);
  assert.equal(Array.from(sales.querySelectorAll("button")).some((node) => node.textContent === "Remove"), false);
  assert.equal(sales.textContent.includes("Always on"), true);
  assert.equal(Array.from(root.querySelectorAll(".home-unused-widget")).some((node) => node.dataset.widget === "salesLabor"), false);
  const widgets = removeWidget(starterWidgets("scratch"), "salesLabor");
  assert.equal(widgets.find((item) => item.id === "salesLabor").enabled, true);
});

test("unused widgets lists only allowed widgets that are not on the canvas", () => {
  const model = modelFor(managerUser(), { canSales: true });
  const widgets = [
    { id: "salesLabor", enabled: true, column: "two", style: "default" },
    { id: "weekTodos", enabled: true, column: "one", style: "default" },
    { id: "links", enabled: false, column: "two", style: "default" },
  ];
  const unused = unusedWidgets(widgets, model).map((item) => item.id);
  assert.equal(unused.includes("weekTodos"), false);
  assert.equal(unused.includes("salesLabor"), false);
  assert.equal(unused.includes("links"), true);
  const team = modelFor({ name: "Pat", role: "team", email: "pat@example.com" }, {
    canTodos: false,
    canAudits: false,
    canCerts: false,
    canLogs: false,
    canSales: false,
  });
  const teamUnused = unusedWidgets(starterWidgets("scratch"), team).map((item) => item.id);
  assert.equal(teamUnused.includes("weekTodos"), false);
  assert.equal(teamUnused.includes("salesLabor"), false);
  assert.equal(teamUnused.includes("links"), true);
});

test("helper operations add, remove, reorder, and resize widgets", () => {
  let widgets = starterWidgets("scratch");
  widgets = addWidget(widgets, "weekTodos");
  assert.equal(widgets.find((item) => item.id === "weekTodos").enabled, true);
  widgets = addWidget(widgets, "links");
  widgets = resizeWidget(widgets, "weekTodos", "half");
  assert.equal(widgets.find((item) => item.id === "weekTodos").column, "half");
  widgets = movePlacedWidget(widgets, "weekTodos", 1);
  const placed = widgets.filter((item) => item.enabled).map((item) => item.id);
  assert.ok(placed.indexOf("links") < placed.indexOf("weekTodos") || placed.indexOf("weekTodos") > 0);
  widgets = removeWidget(widgets, "links");
  assert.equal(widgets.find((item) => item.id === "links").enabled, false);
});

test("Sales & Labor collapse stays for the local calendar day and expands the next day", () => {
  const storage = memory();
  const user = managerUser();
  const today = new Date(2026, 11, 28, 15, 0, 0);
  const tomorrow = new Date(2026, 11, 29, 8, 0, 0);
  assert.equal(localCalendarDate(today), "2026-12-28");
  setSalesLaborCollapsed(storage, user, null, true, today);
  assert.equal(isSalesLaborCollapsed(storage, user, null, today), true);
  assert.equal(storage.getItem(salesLaborCollapseKey(user, null)), "2026-12-28");
  assert.equal(isSalesLaborCollapsed(storage, user, null, tomorrow), false);

  const other = { email: "sam@example.com" };
  setSalesLaborCollapsed(storage, user, null, true, today);
  assert.equal(isSalesLaborCollapsed(storage, other, null, today), false);
  const viewingAs = { mode: "user", userId: "brian-1" };
  setSalesLaborCollapsed(storage, user, viewingAs, true, today);
  assert.equal(isSalesLaborCollapsed(storage, user, viewingAs, today), true);
  assert.equal(isSalesLaborCollapsed(storage, user, null, today), true);

  setSalesLaborCollapsed(storage, user, null, false, today);
  const { root } = paint(user, { canSales: true }, {
    storage,
    user,
    canSales: true,
    now: today,
    salesData: { ok: true, configured: false, stores: {}, comments: [] },
  });
  const collapse = root.querySelector(".home-sales-collapse-btn");
  assert.ok(collapse);
  assert.equal(collapse.getAttribute("aria-label"), "Collapse");
  collapse.click();
  assert.equal(root.querySelector(".home-sales-shell").classList.contains("is-collapsed"), true);
  assert.equal(root.querySelector(".home-sales-collapse-btn").getAttribute("aria-label"), "Expand");
  assert.equal(root.querySelector("#homeSalesDashboard").hidden, true);
  assert.equal(isSalesLaborCollapsed(storage, user, null, today), true);

  paintHome(root, modelFor(user, { canSales: true }), {
    storage,
    user,
    stores,
    canSales: true,
    now: tomorrow,
    salesData: { ok: true, configured: false, stores: {}, comments: [] },
  });
  assert.equal(root.querySelector(".home-sales-collapse-btn").getAttribute("aria-label"), "Collapse");
  assert.equal(root.querySelector("#homeSalesDashboard").hidden, false);
});

test("View as cannot edit or save Home layouts", () => {
  const user = managerUser();
  const storage = memory();
  writeHomeLayoutConfig(storage, user.email, {
    activeId: "custom-week",
    layouts: [{ id: "custom-week", name: "My week", starter: "today", widgets: starterWidgets("today") }],
  });
  const { root } = paint(user, {}, {
    storage,
    user,
    layout: "custom-week",
    viewingAs: { mode: "user", readOnly: true, userId: "brian-1" },
  });
  openMenu(root);
  assert.equal(Array.from(root.querySelectorAll("button")).some((node) => node.textContent === "Edit"), false);
  assert.equal(Array.from(root.querySelectorAll("button")).some((node) => node.textContent === "New custom layout"), false);
  assert.match(root.querySelector(".home-layout-panel").textContent, /looking at the app as someone else/);
  assert.equal(readHomeLayoutConfig(storage, user).layouts[0].name, "My week");
});

test("desktop Home grid CSS uses 4 tracks and phones stack widgets in one column", () => {
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  const salesCss = fs.readFileSync(new URL("../css/sales-dashboard.css", import.meta.url), "utf8");
  assert.match(css, /\.home-custom\s*\{[^}]*grid-template-columns:\s*1fr;/);
  assert.equal(css.includes(".home-custom { grid-template-columns: 1fr; }") || /\.home-custom\s*\{[^}]*grid-template-columns:\s*1fr;/.test(css), true);
  assert.equal(/@media \(max-width: 420px\) \{\s*\.home-custom/.test(css), false);
  assert.match(css, /@media \(min-width: 800px\)[\s\S]*\.home-custom\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /\.home-custom-widget\.is-half\s*\{\s*grid-column:\s*1 \/ -1;/);
  assert.match(css, /@media \(min-width: 800px\)[\s\S]*\.home-custom-widget\.is-half\s*\{\s*grid-column:\s*span 1;/);
  assert.match(css, /\.home-custom-widget\.is-one\s*\{\s*grid-column:\s*span 2;/);
  assert.match(css, /\.home-custom-widget\.is-two\s*\{\s*grid-column:\s*span 4;/);
  assert.match(css, /\.home-custom-widget\s*\{[^}]*container-type:\s*inline-size/);
  assert.match(css, /@container home-widget \(max-width: 279px\)[\s\S]*\.sales-kpi-grid[\s\S]*grid-template-columns:\s*1fr/);
  assert.match(css, /@container home-widget \(min-width: 280px\) and \(max-width: 519px\)[\s\S]*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /@container home-widget \(min-width: 520px\)[\s\S]*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
  assert.equal(/zoom:\s*calc\(100cqw \/ var\(--home-widget-ref\)\)/.test(css), false);
  assert.match(css, /--home-widget-box-scale/);
  assert.match(css, /--home-widget-type-comp/);
  assert.match(css, /@container home-widget \(min-width: 520px\)[\s\S]*\.score-cards[\s\S]*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /\.home-custom-widget \.score-cards[\s\S]*grid-template-columns:\s*1fr/);
  assert.match(css, /\.home-sales-collapse-btn[\s\S]*min-width:\s*44px/);
  assert.match(css, /\.home-widget-handle[\s\S]*min-width:\s*44px/);
  assert.match(css, /\.home-widget-move[\s\S]*min-height:\s*44px/);
  assert.match(css, /@media \(min-width: 1380px\)[\s\S]*\.home-unused-tray[\s\S]*position:\s*sticky/);
  assert.match(css, /main:has\(\.home\),\s*main:has\(\.home-layout-workspace\)\s*\{\s*max-width:\s*1132px;/);
  assert.match(css, /main:has\(\.home-layout-workspace\)\s*\{\s*max-width:\s*1364px;/);
  assert.match(css, /\.home-custom-widget-scale \.home-widget-type/);
  assert.match(css, /\.home-unused-list[\s\S]*overflow-x:\s*auto/);
  assert.match(css, /\.home-unused-tray\.is-drop-target/);
  assert.match(salesCss, /\.sales-kpi-label[\s\S]*overflow-wrap:\s*break-word/);
});

test("dragging a removable widget onto Unused widgets removes it, and Sales & Labor cannot be dropped there", () => {
  const user = managerUser();
  const storage = memory();
  writeHomeLayoutConfig(storage, user.email, {
    activeId: "custom-drop",
    layouts: [{
      id: "custom-drop",
      name: "Drop board",
      starter: "today",
      widgets: starterWidgets("today"),
    }],
  });
  const { root } = paint(user, { canSales: true }, { storage, user, layout: "custom-drop", canSales: true });
  openMenu(root);
  clickText(root, "Edit");
  const tray = root.querySelector(".home-unused-tray");
  const week = widgetCard(root, "weekTodos");
  week.dispatchEvent({
    type: "dragstart",
    preventDefault() {},
    dataTransfer: { setData() {}, getData() { return "weekTodos"; } },
  });
  tray.dispatchEvent({
    type: "dragover",
    preventDefault() {},
    dataTransfer: { getData() { return "weekTodos"; } },
  });
  assert.equal(tray.classList.contains("is-drop-target"), true);
  tray.dispatchEvent({
    type: "drop",
    preventDefault() {},
    dataTransfer: { getData() { return "weekTodos"; } },
  });
  assert.equal(widgetCard(root, "weekTodos"), undefined);
  assert.equal(Array.from(root.querySelectorAll(".home-unused-widget")).some((node) => node.dataset.widget === "weekTodos"), true);

  const sales = widgetCard(root, "salesLabor");
  sales.dispatchEvent({
    type: "dragstart",
    preventDefault() {},
    dataTransfer: { setData() {}, getData() { return "salesLabor"; } },
  });
  root.querySelector(".home-unused-tray").dispatchEvent({
    type: "drop",
    preventDefault() {},
    dataTransfer: { getData() { return "salesLabor"; } },
  });
  assert.ok(widgetCard(root, "salesLabor"));
  assert.equal(Array.from(root.querySelectorAll(".home-unused-widget")).some((node) => node.dataset.widget === "salesLabor"), false);
});
