import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHarness, objectsFrom } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import { canOpenScreen } from "../js/roles.js";
import {
  canAssignTodoTo,
  canCreateStandaloneTodo,
  fillAssigneeSelect,
  filterTodoAssignees,
  paintTodoCreateForm,
  storesForTodoCreate,
} from "../js/todo-create.js";
import { VIEW_AS_BLOCKED_MESSAGE, viewAsBlocks } from "../js/view-as.js";

function bootAdmin(h) {
  const admin = h.call({
    action: "bootstrapAdmin",
    name: "Cassidy",
    email: "cassidy@example.com",
    password: "correct-horse",
    passwordConfirm: "correct-horse",
    bootstrapSecret: "setup-phrase-for-tests-only",
  });
  assert.equal(admin.ok, true, admin.message);
  return admin;
}

function addUser(h, token, fields) {
  const added = h.call(Object.assign({
    action: "addUser",
    token,
    password: "shared-secret",
    mustChangePassword: false,
  }, fields));
  assert.equal(added.ok, true, added.message);
  return added;
}

function login(h, email) {
  const session = h.call({ action: "login", email, password: "shared-secret" });
  assert.equal(session.ok, true, session.message);
  return session;
}

function setupPeople() {
  const h = createHarness();
  const admin = bootAdmin(h);
  addUser(h, admin.token, { name: "Pat", email: "pat@example.com", storeRoles: { WPR: "team", CPR: "team" } });
  addUser(h, admin.token, { name: "Tess", email: "tess@example.com", storeRoles: { WPR: "trainer" } });
  addUser(h, admin.token, { name: "Brian", email: "brian@example.com", storeRoles: { WPR: "manager", CPR: "manager" } });
  addUser(h, admin.token, { name: "Gina", email: "gina@example.com", storeRoles: { WPR: "gm", CPR: "gm" } });
  addUser(h, admin.token, { name: "Omar", email: "omar@example.com", storeRoles: { SPZ: "manager" } });
  addUser(h, admin.token, {
    name: "Riley",
    email: "riley@example.com",
    storeRoles: { WPR: "manager", CPR: "gm" },
  });
  const inactive = addUser(h, admin.token, { name: "Idle", email: "idle@example.com", storeRoles: { WPR: "manager" } });
  h.call({ action: "setUserActive", token: admin.token, userId: inactive.user.userId, active: false });
  return {
    h,
    admin,
    pat: login(h, "pat@example.com"),
    tess: login(h, "tess@example.com"),
    brian: login(h, "brian@example.com"),
    gina: login(h, "gina@example.com"),
    omar: login(h, "omar@example.com"),
    riley: login(h, "riley@example.com"),
  };
}

test("the To-Dos page has an Add To-Do button and a create form", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(html, /id="addTodoBtn"/);
  assert.match(html, /\+ Add To-Do/);
  assert.match(html, /id="todoCreateModal"/);
  assert.match(html, /id="todoCreateStore"/);
  assert.match(html, /id="todoCreateAssign"/);
  assert.match(app, /createStandaloneTodo/);
  assert.match(app, /listTodoCreateForm/);
  assert.equal(canOpenScreen({ role: "team", storeRoles: { WPR: "team" } }, "mytodos"), true);
  assert.equal(canCreateStandaloneTodo({ role: "team", storeRoles: { WPR: "team" } }), false);
  assert.equal(canCreateStandaloneTodo({ role: "manager", storeRoles: { WPR: "manager" } }), true);
  assert.equal(viewAsBlocks("createStandaloneTodo"), true);
  assert.equal(viewAsBlocks("listTodoCreateForm"), false);
  assert.match(VIEW_AS_BLOCKED_MESSAGE, /looking at the app as someone else/);
});

test("assignee filtering follows role rank and the selected store", () => {
  const manager = { role: "manager", storeRoles: { WPR: "manager", CPR: "manager" } };
  const senior = { role: "gm", storeRoles: { WPR: "gm" } };
  const admin = { role: "admin", admin: true, storeRoles: {} };
  const mixed = { role: "gm", storeRoles: { WPR: "manager", CPR: "gm" } };
  const people = [
    { name: "Pat", email: "pat@example.com", roleAtStore: "team" },
    { name: "Tess", email: "tess@example.com", roleAtStore: "trainer" },
    { name: "Brian", email: "brian@example.com", roleAtStore: "manager" },
    { name: "Gina", email: "gina@example.com", roleAtStore: "gm" },
    { name: "Cassidy", email: "cassidy@example.com", role: "admin", admin: true },
  ];
  assert.deepEqual(filterTodoAssignees(manager, people, "WPR").map((person) => person.email), [
    "pat@example.com",
    "tess@example.com",
    "brian@example.com",
  ]);
  assert.equal(canAssignTodoTo(manager, people[3], "WPR"), false);
  assert.equal(canAssignTodoTo(manager, people[4], "WPR"), false);
  assert.deepEqual(filterTodoAssignees(senior, people, "WPR").map((person) => person.email), [
    "pat@example.com",
    "tess@example.com",
    "brian@example.com",
    "gina@example.com",
  ]);
  assert.equal(canAssignTodoTo(senior, people[4], "WPR"), false);
  assert.equal(filterTodoAssignees(admin, people, "WPR").length, 5);
  assert.equal(canAssignTodoTo(mixed, people[3], "WPR"), false);
  assert.equal(canAssignTodoTo(mixed, people[3], "CPR"), true);
  assert.deepEqual(
    storesForTodoCreate(manager, [{ code: "WPR" }, { code: "SPZ" }]).map((store) => store.code),
    ["WPR"],
  );
});

test("the create form locks a single store and refreshes assignees", () => {
  installDom();
  const form = document.createElement("form");
  const wrap = document.createElement("p");
  wrap.id = "todoCreateStoreWrap";
  const storeSelect = document.createElement("select");
  storeSelect.id = "todoCreateStore";
  const storeStatic = document.createElement("span");
  storeStatic.id = "todoCreateStoreStatic";
  storeStatic.hidden = true;
  wrap.append(storeSelect, storeStatic);
  const title = document.createElement("input");
  title.id = "todoCreateTitleInput";
  const details = document.createElement("input");
  details.id = "todoCreateDetails";
  const assign = document.createElement("select");
  assign.id = "todoCreateAssign";
  const due = document.createElement("input");
  due.id = "todoCreateDue";
  form.append(wrap, title, details, assign, due);
  document.body.appendChild(form);
  const manager = { role: "manager", storeRoles: { SPZ: "manager" } };
  paintTodoCreateForm(form, {
    user: manager,
    stores: [{ code: "SPZ", label: "Ziggi's St. Peters" }],
    assigneesByStore: {
      SPZ: [
        { name: "Omar", email: "omar@example.com", roleAtStore: "manager" },
        { name: "Cassidy", email: "cassidy@example.com", role: "admin", admin: true },
      ],
    },
  });
  assert.equal(form.querySelector("#todoCreateStore").hidden, true);
  assert.equal(form.querySelector("#todoCreateStoreStatic").hidden, false);
  assert.match(form.querySelector("#todoCreateStoreStatic").textContent, /SPZ/);
  const emails = form.querySelector("#todoCreateAssign").querySelectorAll("option").map((option) => option.value);
  assert.deepEqual(emails, ["", "omar@example.com"]);

  paintTodoCreateForm(form, {
    user: { role: "admin", admin: true },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }, { code: "CPR", label: "Pizza Ranch Cottleville" }],
    assigneesByStore: {
      WPR: [{ name: "Brian", email: "brian@example.com", roleAtStore: "manager" }],
      CPR: [{ name: "Gina", email: "gina@example.com", roleAtStore: "gm" }],
    },
  });
  assert.equal(form.querySelector("#todoCreateStore").hidden, false);
  form.querySelector("#todoCreateStore").value = "CPR";
  fillAssigneeSelect(
    form.querySelector("#todoCreateAssign"),
    filterTodoAssignees(
      { role: "admin", admin: true },
      [{ name: "Gina", email: "gina@example.com", roleAtStore: "gm" }],
      "CPR",
    ),
    "",
  );
  assert.equal(form.querySelector("#todoCreateAssign").querySelectorAll("option")[1].value, "gina@example.com");
});

test("managers cannot assign above their level, and store scope is enforced", () => {
  const { h, admin, brian, gina, pat } = setupPeople();
  const form = h.call({ action: "listTodoCreateForm", token: brian.token });
  assert.equal(form.ok, true, form.message);
  assert.deepEqual(form.stores.map((store) => store.code).sort(), ["CPR", "WPR"]);
  const wpr = form.assigneesByStore.WPR.map((person) => person.email).sort();
  assert.deepEqual(wpr, ["brian@example.com", "pat@example.com", "riley@example.com", "tess@example.com"]);
  assert.equal(wpr.includes("gina@example.com"), false);
  assert.equal(wpr.includes("cassidy@example.com"), false);
  assert.equal(wpr.includes("idle@example.com"), false);
  assert.equal(wpr.includes("omar@example.com"), false);

  const seniorForm = h.call({ action: "listTodoCreateForm", token: gina.token });
  const seniorWpr = seniorForm.assigneesByStore.WPR.map((person) => person.email);
  assert.equal(seniorWpr.includes("gina@example.com"), true);
  assert.equal(seniorWpr.includes("cassidy@example.com"), false);

  const adminForm = h.call({ action: "listTodoCreateForm", token: admin.token });
  assert.equal(adminForm.stores.length, 4);
  assert.equal(adminForm.assigneesByStore.WPR.some((person) => person.email === "cassidy@example.com"), true);

  const created = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    store: "WPR",
    title: "Restock lids",
    details: "Front counter",
    assignedTo: "pat@example.com",
    dueDate: "2026-05-15",
  });
  assert.equal(created.ok, true, created.message);
  assert.equal(created.todo.kind, "manual");
  assert.equal(created.todo.auditId, "");
  assert.equal(created.todo.assignedTo, "pat@example.com");
  assert.equal(created.todo.dueDate, "2026-05-15");
  const row = objectsFrom(h.sheets.Todos).find((todo) => todo.title === "Restock lids");
  assert.equal(row.kind, "manual");
  assert.equal(String(row.auditId || ""), "");
  assert.equal(h.emails.length, 1);
  assert.equal(h.emails[0].to, "pat@example.com");

  const mine = h.call({ action: "listMyTodos", token: pat.token });
  assert.equal(mine.ok, true, mine.message);
  assert.equal(mine.todos.some((todo) => todo.title === "Restock lids"), true);
  const done = h.call({ action: "markTodoDone", token: pat.token, todoId: created.todo.todoId });
  assert.equal(done.ok, true, done.message);

  const toSenior = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    store: "WPR",
    title: "Nope",
    assignedTo: "gina@example.com",
  });
  assert.equal(toSenior.ok, false);
  assert.match(toSenior.message, /level or below/);
  assert.match(toSenior.message, /Senior Management/);

  const toAdmin = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    store: "WPR",
    title: "Nope",
    assignedTo: "cassidy@example.com",
  });
  assert.equal(toAdmin.ok, false);
  assert.match(toAdmin.message, /Admin/);

  const seniorToAdmin = h.call({
    action: "createStandaloneTodo",
    token: gina.token,
    store: "WPR",
    title: "Nope",
    assignedTo: "cassidy@example.com",
  });
  assert.equal(seniorToAdmin.ok, false);
  assert.match(seniorToAdmin.message, /level or below/);

  const adminOk = h.call({
    action: "createStandaloneTodo",
    token: admin.token,
    store: "WPR",
    title: "Admin task",
    assignedTo: "gina@example.com",
  });
  assert.equal(adminOk.ok, true, adminOk.message);

  const wrongStore = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    store: "SPZ",
    title: "Nope",
    assignedTo: "omar@example.com",
  });
  assert.equal(wrongStore.ok, false);

  const outsider = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    store: "WPR",
    title: "Nope",
    assignedTo: "omar@example.com",
  });
  assert.equal(outsider.ok, false);
  assert.match(outsider.message, /store access|inactive/);

  const teamCreate = h.call({
    action: "createStandaloneTodo",
    token: pat.token,
    store: "WPR",
    title: "Nope",
  });
  assert.equal(teamCreate.error, "forbidden");
});

test("view as can load the create form and cannot save a standalone to-do", () => {
  const { h, admin, brian } = setupPeople();
  const previewForm = h.call({
    action: "listTodoCreateForm",
    token: admin.token,
    viewAs: { userId: brian.user.userId },
  });
  assert.equal(previewForm.ok, true, previewForm.message);
  assert.equal(previewForm.assigneesByStore.WPR.some((person) => person.email === "gina@example.com"), false);
  const blocked = h.call({
    action: "createStandaloneTodo",
    token: admin.token,
    viewAs: { userId: brian.user.userId },
    store: "WPR",
    title: "Preview task",
    assignedTo: "pat@example.com",
  });
  assert.equal(blocked.error, "view-as-readonly");
  assert.equal(blocked.message, VIEW_AS_BLOCKED_MESSAGE);
  assert.equal(objectsFrom(h.sheets.Todos).length, 0);
});

test("a mixed-level manager uses the rank at the chosen store", () => {
  const { h, riley } = setupPeople();
  const form = h.call({ action: "listTodoCreateForm", token: riley.token });
  assert.equal(form.ok, true, form.message);
  const wpr = form.assigneesByStore.WPR.map((person) => person.email);
  const cpr = form.assigneesByStore.CPR.map((person) => person.email);
  assert.equal(wpr.includes("gina@example.com"), false);
  assert.equal(cpr.includes("gina@example.com"), true);
  const blocked = h.call({
    action: "createStandaloneTodo",
    token: riley.token,
    store: "WPR",
    title: "Nope",
    assignedTo: "gina@example.com",
  });
  assert.equal(blocked.ok, false);
  const allowed = h.call({
    action: "createStandaloneTodo",
    token: riley.token,
    store: "CPR",
    title: "CPR follow-up",
    assignedTo: "gina@example.com",
  });
  assert.equal(allowed.ok, true, allowed.message);
});
