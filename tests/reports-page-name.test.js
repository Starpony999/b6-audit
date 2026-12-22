import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import { CAPABILITY_COPY, canOpenScreen, hasCapability } from "../js/roles.js";
import { hashForRoute, routeFromHash } from "../js/routes.js";
import { DUE_MODES, statusLabel } from "../js/past-due-filters.js";
import { TODO_STATUS_FILTERS } from "../js/todos.js";
import { paintHome } from "../js/home.js";
import { buildHomeModel } from "../js/home-layout.js";
import { todoMarksRow } from "../js/todo-store-filter.js";

function memory() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) || null,
    setItem: (key, value) => data.set(key, value),
  };
}

test("the Reports page name is used in nav, heading, To-Dos, and custom permissions", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const roles = fs.readFileSync(new URL("../js/roles.js", import.meta.url), "utf8");
  assert.match(html, /<a class="menu-item" href="#\/reports" data-nav="pastdue" data-admin-item="reports" hidden>Reports<\/a>/);
  assert.doesNotMatch(html, /href="#\/past-due"/);
  assert.match(html, /<section id="view-pastdue"[\s\S]*<h1>Reports<\/h1>/);
  assert.match(html, /id="myTodosPastDue"[^>]*>Reports</);
  assert.doesNotMatch(html, /data-nav="pastdue">Past due</);
  assert.doesNotMatch(html, /<h1>Past due<\/h1>/);
  assert.equal(CAPABILITY_COPY.pastdue.label, "Reports");
  assert.equal(CAPABILITY_COPY.pastdue.description, "Open the Reports page.");
  assert.match(roles, /pastdue: \{ label: "Reports", description: "Open the Reports page\." \}/);
  assert.match(roles, /"builder", "pastdue", "certs.edit"/);
  const admin = { role: "admin", admin: true };
  assert.equal(hasCapability(admin, "pastdue"), true);
  assert.equal(canOpenScreen(admin, "pastdue"), true);
});

test("old past-due bookmarks and the Reports alias open the same page", () => {
  assert.equal(routeFromHash("#/past-due").name, "pastdue");
  assert.equal(routeFromHash("#/pastdue").name, "pastdue");
  assert.equal(routeFromHash("#/reports").name, "pastdue");
  assert.equal(routeFromHash("#/report").name, "report");
  assert.equal(hashForRoute({ name: "pastdue" }), "#/reports");
});

test("Past due stays the overdue task status, not the Reports page name", () => {
  assert.equal(DUE_MODES.find((mode) => mode.id === "past").label, "Past due");
  assert.equal(TODO_STATUS_FILTERS.find((mode) => mode.id === "past").label, "Past Due");
  assert.equal(statusLabel("complete"), "Complete");
  installDom();
  const marks = todoMarksRow({ store: "WPR", dueState: "past" });
  assert.match(marks.textContent, /Past due/);
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="view-mytodos"[\s\S]*<h1>To-Dos<\/h1>/);
});

test("home cards that open the Reports page use the Reports name", () => {
  installDom();
  const admin = { role: "admin", admin: true, name: "Cassidy", email: "cassidy@example.com" };
  const stores = [{ code: "WPR", label: "Pizza Ranch Wentzville" }];
  const model = buildHomeModel({
    user: admin,
    stores,
    today: "2026-12-22",
    hour: 9,
    canPastDue: true,
    canBuilder: true,
    canManageUsers: true,
    todos: [],
    paused: [],
    certs: [],
  });
  const launcher = document.createElement("div");
  paintHome(launcher, model, { layout: "launcher", storage: memory(), user: admin, stores });
  const reportsCard = Array.from(launcher.querySelectorAll("a.home-action")).find((card) => card.href === "#/reports");
  assert.ok(reportsCard);
  assert.equal(reportsCard.querySelector("strong").textContent, "Reports");
  assert.equal(Array.from(launcher.querySelectorAll("a.home-action")).some((card) => card.href === "#/past-due"), false);

  const scorecard = document.createElement("div");
  paintHome(scorecard, model, { layout: "scorecard", storage: memory(), user: admin, stores });
  const shortcut = Array.from(scorecard.querySelectorAll("a.home-action")).find((card) => card.href === "#/reports");
  assert.ok(shortcut);
  assert.equal(shortcut.querySelector("strong").textContent, "Reports");

  const today = document.createElement("div");
  paintHome(today, model, { layout: "today", storage: memory(), user: admin, stores });
  assert.match(today.textContent, /Past Due/);
  assert.match(today.textContent, /Past due/);
});

test("Reports task rows keep text and actions on one wrapping line", () => {
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  assert.match(app, /copy\.className = "past-due-copy"/);
  assert.match(app, /actions\.className = "past-due-actions"/);
  assert.match(app, /actions\.appendChild\(statusMenu\(item, "pastdue"\)\)/);
  assert.doesNotMatch(app, /statusMenu\(item, loadPastDue\)/);
  assert.match(app, /appendRecordDelete\(actions, state\.user/);
  assert.match(app, /row\.append\(copy, actions\)/);
  assert.match(css, /#view-pastdue \.past-due-item \{[^}]*display:\s*flex/);
  assert.match(css, /#view-pastdue \.past-due-item \{[^}]*align-items:\s*center/);
  assert.match(css, /#view-pastdue \.past-due-item \{[^}]*justify-content:\s*space-between/);
  assert.match(css, /#view-pastdue \.past-due-item \{[^}]*flex-wrap:\s*wrap/);
  assert.match(css, /#view-pastdue \.past-due-actions \{[^}]*justify-content:\s*flex-end/);
});
