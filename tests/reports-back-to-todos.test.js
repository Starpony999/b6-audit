import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import { canOpenScreen, hasCapability } from "../js/roles.js";
import { hashForRoute, routeFromHash } from "../js/routes.js";
import {
  canSeeTodosPage,
  paintReportsHeader,
  reportsHeaderState,
} from "../js/todo-create.js";

function person(role, extras) {
  const user = Object.assign({
    role,
    name: role + " Person",
    email: role + "@example.com",
  }, extras || {});
  if (role === "admin") user.admin = true;
  else user.storeRoles = extras && extras.storeRoles ? extras.storeRoles : { WPR: role };
  return user;
}

function mountReportsHeader() {
  const document = installDom();
  const section = document.createElement("section");
  section.id = "view-pastdue";
  const toolbar = document.createElement("p");
  toolbar.className = "past-due-toolbar";
  const back = document.createElement("a");
  back.id = "reportsBackToTodos";
  back.className = "button secondary";
  back.setAttribute("href", "#/todos");
  back.setAttribute("data-nav", "mytodos");
  back.setAttribute("data-cap", "todos");
  back.hidden = true;
  back.textContent = "Back to To-Dos";
  const refresh = document.createElement("button");
  refresh.id = "refreshPastDue";
  refresh.type = "button";
  refresh.textContent = "Refresh";
  toolbar.append(back, refresh);
  section.appendChild(toolbar);
  document.body.appendChild(section);
  return document;
}

function headerAfterPaint(user) {
  const document = mountReportsHeader();
  paintReportsHeader(user, document);
  return {
    back: document.getElementById("reportsBackToTodos"),
    refresh: document.getElementById("refreshPastDue"),
  };
}

test("the Reports page has a Back to To-Dos link beside Refresh that points at #/todos", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  assert.match(html, /class="past-due-toolbar"[\s\S]*id="reportsBackToTodos"[\s\S]*id="refreshPastDue"[\s\S]*id="pastDueExportBtn"/);
  assert.match(html, /id="reportsBackToTodos"[^>]*href="#\/todos"/);
  assert.match(html, /id="reportsBackToTodos"[^>]*data-cap="todos"/);
  assert.match(html, /id="reportsBackToTodos"[^>]*>Back to To-Dos</);
  assert.match(html, /class="button secondary"[^>]*id="reportsBackToTodos"|id="reportsBackToTodos"[^>]*class="button secondary"/);
  assert.equal(routeFromHash("#/todos").name, "mytodos");
  assert.equal(routeFromHash("#/my-todos").name, "mytodos");
  assert.equal(hashForRoute({ name: "mytodos" }), "#/my-todos");
  assert.match(app, /paintReportsHeader\(state\.user\)/);
  assert.match(css, /\.past-due-toolbar \{[^}]*flex-wrap:\s*wrap/);
  assert.match(css, /\.past-due-toolbar \.button \{[^}]*margin:\s*0/);
});

test("an admin, senior manager, or manager sees Back to To-Dos on Reports", () => {
  ["admin", "gm", "manager"].forEach((role) => {
    const user = person(role);
    assert.equal(hasCapability(user, "todos"), true, role);
    assert.equal(canSeeTodosPage(user), true, role);
    assert.equal(canOpenScreen(user, "pastdue"), role === "admin", role);
    const header = reportsHeaderState(user);
    assert.equal(header.showBackToTodos, true, role);
    const painted = headerAfterPaint(user);
    assert.equal(painted.back.hidden, false, role);
    assert.equal(painted.back.getAttribute("href"), "#/todos");
    assert.equal(painted.back.textContent, "Back to To-Dos");
  });
});

test("a trainer or team member without todos does not see Back to To-Dos", () => {
  ["trainer", "team"].forEach((role) => {
    const user = person(role);
    assert.equal(hasCapability(user, "todos"), false, role);
    const header = reportsHeaderState(user);
    assert.equal(header.showBackToTodos, false, role);
    const painted = headerAfterPaint(user);
    assert.equal(painted.back.hidden, true, role);
  });
});

test("custom todos access shows Back to To-Dos, and pastdue without todos hides it", () => {
  const granted = person("trainer", { extraPermissions: ["todos"] });
  assert.equal(hasCapability(granted, "todos"), true);
  assert.equal(hasCapability(granted, "pastdue"), false);
  const grantedPaint = headerAfterPaint(granted);
  assert.equal(grantedPaint.back.hidden, false);
  assert.equal(grantedPaint.back.getAttribute("href"), "#/todos");

  const reportsOnly = person("trainer", { extraPermissions: ["pastdue"] });
  assert.equal(hasCapability(reportsOnly, "pastdue"), true);
  assert.equal(hasCapability(reportsOnly, "todos"), false);
  assert.equal(canOpenScreen(reportsOnly, "pastdue"), true);
  const reportsOnlyPaint = headerAfterPaint(reportsOnly);
  assert.equal(reportsOnlyPaint.back.hidden, true);

  const stripped = person("admin", { removedPermissions: ["todos"] });
  assert.equal(hasCapability(stripped, "todos"), false);
  assert.equal(hasCapability(stripped, "pastdue"), true);
  const strippedPaint = headerAfterPaint(stripped);
  assert.equal(strippedPaint.back.hidden, true);

  const document = mountReportsHeader();
  paintReportsHeader(person("admin"), document);
  assert.equal(document.getElementById("reportsBackToTodos").hidden, false);
  paintReportsHeader(person("trainer", { extraPermissions: ["pastdue"] }), document);
  assert.equal(document.getElementById("reportsBackToTodos").hidden, true);
  paintReportsHeader(person("manager"), document);
  assert.equal(document.getElementById("reportsBackToTodos").hidden, false);
});
