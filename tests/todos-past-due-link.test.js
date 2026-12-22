import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import { canOpenScreen, hasCapability } from "../js/roles.js";
import { hashForRoute } from "../js/routes.js";
import {
  canSeePastDuePage,
  myTodosHeaderState,
  paintMyTodosHeader,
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

function mountTodosHeader() {
  const document = installDom();
  const section = document.createElement("section");
  section.id = "view-mytodos";
  const actions = document.createElement("p");
  actions.id = "myTodosActions";
  actions.className = "nav-row";
  actions.hidden = true;
  const add = document.createElement("button");
  add.id = "addTodoBtn";
  add.type = "button";
  add.textContent = "+ Add To-Do";
  const pastDue = document.createElement("a");
  pastDue.id = "myTodosPastDue";
  pastDue.className = "button secondary";
  pastDue.setAttribute("href", "#/reports");
  pastDue.setAttribute("data-nav", "pastdue");
  pastDue.setAttribute("data-cap", "pastdue");
  pastDue.hidden = true;
  pastDue.textContent = "Reports";
  actions.append(add, pastDue);
  section.appendChild(actions);
  document.body.appendChild(section);
  return document;
}

function headerAfterPaint(user) {
  const document = mountTodosHeader();
  paintMyTodosHeader(user, document);
  return {
    actions: document.getElementById("myTodosActions"),
    add: document.getElementById("addTodoBtn"),
    pastDue: document.getElementById("myTodosPastDue"),
  };
}

test("the To-Dos page has a Reports link beside Add To-Do that points at #/reports", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  assert.match(html, /id="myTodosActions"[\s\S]*id="addTodoBtn"[\s\S]*id="myTodosPastDue"/);
  assert.match(html, /id="myTodosPastDue"[^>]*href="#\/reports"/);
  assert.match(html, /id="myTodosPastDue"[^>]*data-cap="pastdue"/);
  assert.match(html, /id="myTodosPastDue"[^>]*>Reports</);
  assert.doesNotMatch(html, /id="myTodosPastDue"[^>]*>Past Due</);
  assert.doesNotMatch(html, /id="myTodosPastDue"[^>]*href="#\/past-due"/);
  assert.match(html, /class="button secondary"[^>]*id="myTodosPastDue"|id="myTodosPastDue"[^>]*class="button secondary"/);
  assert.equal(hashForRoute({ name: "pastdue" }), "#/reports");
  assert.match(app, /paintMyTodosHeader\(state\.user\)/);
  assert.match(css, /#myTodosActions \{[^}]*align-items:\s*center/);
  assert.match(css, /\.nav-row \{[^}]*flex-wrap:\s*wrap/);
});

test("an admin sees the Reports link on To-Dos and it uses the reports route", () => {
  const admin = person("admin");
  assert.equal(hasCapability(admin, "pastdue"), true);
  assert.equal(canSeePastDuePage(admin), true);
  assert.equal(canOpenScreen(admin, "pastdue"), true);
  const header = myTodosHeaderState(admin);
  assert.equal(header.showPastDue, true);
  assert.equal(header.showAdd, true);
  assert.equal(header.showActions, true);
  const painted = headerAfterPaint(admin);
  assert.equal(painted.pastDue.hidden, false);
  assert.equal(painted.actions.hidden, false);
  assert.equal(painted.pastDue.getAttribute("href"), "#/reports");
  assert.equal(painted.pastDue.textContent, "Reports");
});

test("a manager, senior manager, or trainer without pastdue does not see the Reports link", () => {
  ["manager", "gm", "trainer"].forEach((role) => {
    const user = person(role);
    assert.equal(hasCapability(user, "pastdue"), false, role);
    assert.equal(canOpenScreen(user, "pastdue"), false, role);
    const header = myTodosHeaderState(user);
    assert.equal(header.showPastDue, false, role);
    const painted = headerAfterPaint(user);
    assert.equal(painted.pastDue.hidden, true, role);
  });
  const manager = headerAfterPaint(person("manager"));
  assert.equal(manager.add.hidden, false);
  assert.equal(manager.actions.hidden, false);
  const trainer = headerAfterPaint(person("trainer"));
  assert.equal(trainer.add.hidden, true);
  assert.equal(trainer.actions.hidden, true);
});

test("custom pastdue permissions and View as control the To-Dos Reports link", () => {
  const granted = person("manager", { extraPermissions: ["pastdue"] });
  assert.equal(hasCapability(granted, "pastdue"), true);
  assert.equal(canOpenScreen(granted, "pastdue"), true);
  const grantedPaint = headerAfterPaint(granted);
  assert.equal(grantedPaint.pastDue.hidden, false);
  assert.equal(grantedPaint.actions.hidden, false);

  const trainerGranted = person("trainer", { extraPermissions: ["pastdue"] });
  const trainerPaint = headerAfterPaint(trainerGranted);
  assert.equal(trainerPaint.pastDue.hidden, false);
  assert.equal(trainerPaint.add.hidden, true);
  assert.equal(trainerPaint.actions.hidden, false);

  const stripped = person("admin", { removedPermissions: ["pastdue"] });
  assert.equal(hasCapability(stripped, "pastdue"), false);
  assert.equal(canOpenScreen(stripped, "pastdue"), false);
  const strippedPaint = headerAfterPaint(stripped);
  assert.equal(strippedPaint.pastDue.hidden, true);
  assert.equal(strippedPaint.add.hidden, false);

  const document = mountTodosHeader();
  paintMyTodosHeader(person("admin"), document);
  assert.equal(document.getElementById("myTodosPastDue").hidden, false);
  paintMyTodosHeader(person("manager"), document);
  assert.equal(document.getElementById("myTodosPastDue").hidden, true);
  paintMyTodosHeader(person("admin"), document);
  assert.equal(document.getElementById("myTodosPastDue").hidden, false);
});
