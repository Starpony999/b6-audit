import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHarness, objectsFrom } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import { canOpenScreen } from "../js/roles.js";
import {
  bindTodoCreatePeoplePicker,
  bindTodoCreateStorePicker,
  canAssignTodoTo,
  canCreateStandaloneTodo,
  clearTodoCreatePeople,
  clearTodoCreateStores,
  closeTodoCreatePeoplePicker,
  closeTodoCreateStorePicker,
  filterTodoAssignees,
  isTodoCreatePeoplePickerOpen,
  isTodoCreateStorePickerOpen,
  openTodoCreatePeoplePicker,
  openTodoCreateStorePicker,
  paintTodoCreateForm,
  peopleForSelectedStores,
  readTodoCreateForm,
  refreshTodoCreateRepeat,
  schedulePayloadFromTodoCreate,
  todoCreateUsesSchedule,
  refreshTodoCreateAssignees,
  removeTodoCreatePerson,
  removeTodoCreateStore,
  searchTodoCreatePeople,
  storesForTodoCreate,
  toggleTodoCreatePerson,
  toggleTodoCreatePeoplePicker,
  toggleTodoCreateStore,
  toggleTodoCreateStorePicker,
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
  h.emails.length = 0;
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

function makeCreateForm() {
  installDom();
  const form = document.createElement("form");
  const wrap = document.createElement("p");
  wrap.id = "todoCreateStoreWrap";
  const storeRoot = document.createElement("span");
  storeRoot.id = "todoCreateStore";
  const storeStatic = document.createElement("span");
  storeStatic.id = "todoCreateStoreStatic";
  storeStatic.hidden = true;
  wrap.append(storeRoot, storeStatic);
  const storeMode = document.createElement("fieldset");
  storeMode.id = "todoCreateStoreMode";
  storeMode.hidden = true;
  const storeAny = document.createElement("input");
  storeAny.type = "radio";
  storeAny.name = "todoCreateStoreMode";
  storeAny.value = "any";
  const storeEach = document.createElement("input");
  storeEach.type = "radio";
  storeEach.name = "todoCreateStoreMode";
  storeEach.value = "each";
  storeEach.checked = true;
  storeMode.append(storeAny, storeEach);
  const title = document.createElement("input");
  title.id = "todoCreateTitleInput";
  const details = document.createElement("textarea");
  details.id = "todoCreateDetails";
  const assign = document.createElement("span");
  assign.id = "todoCreateAssign";
  const peopleMode = document.createElement("fieldset");
  peopleMode.id = "todoCreatePeopleMode";
  peopleMode.hidden = true;
  const peopleAny = document.createElement("input");
  peopleAny.type = "radio";
  peopleAny.name = "todoCreatePeopleMode";
  peopleAny.value = "anyone";
  peopleAny.checked = true;
  const peopleEach = document.createElement("input");
  peopleEach.type = "radio";
  peopleEach.name = "todoCreatePeopleMode";
  peopleEach.value = "everyone";
  peopleMode.append(peopleAny, peopleEach);
  const due = document.createElement("input");
  due.id = "todoCreateDue";
  const dueLocked = document.createElement("input");
  dueLocked.type = "checkbox";
  dueLocked.id = "todoCreateDueLocked";
  const kind = document.createElement("select");
  kind.id = "todoCreateKind";
  ["task", "audit"].forEach((value) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    kind.appendChild(option);
  });
  const frequency = document.createElement("select");
  frequency.id = "todoCreateFrequency";
  ["once", "daily", "weekly", "monthly"].forEach((value) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    frequency.appendChild(option);
  });
  const weekday = document.createElement("select");
  weekday.id = "todoCreateWeekday";
  ["0", "1", "2", "3", "4", "5", "6"].forEach((value) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    weekday.appendChild(option);
  });
  const monthDay = document.createElement("select");
  monthDay.id = "todoCreateMonthDay";
  const start = document.createElement("input");
  start.id = "todoCreateStart";
  const dueIn = document.createElement("input");
  dueIn.id = "todoCreateDueInDays";
  dueIn.value = "0";
  const template = document.createElement("select");
  template.id = "todoCreateTemplate";
  const weekdayWrap = document.createElement("p");
  weekdayWrap.id = "todoCreateWeekdayWrap";
  weekdayWrap.appendChild(weekday);
  const monthWrap = document.createElement("p");
  monthWrap.id = "todoCreateMonthDayWrap";
  monthWrap.appendChild(monthDay);
  const startWrap = document.createElement("p");
  startWrap.id = "todoCreateStartWrap";
  startWrap.appendChild(start);
  const dueInWrap = document.createElement("p");
  dueInWrap.id = "todoCreateDueInWrap";
  dueInWrap.appendChild(dueIn);
  const templateWrap = document.createElement("p");
  templateWrap.id = "todoCreateTemplateWrap";
  templateWrap.appendChild(template);
  form.append(kind, templateWrap, wrap, storeMode, title, details, assign, peopleMode, due, dueLocked, frequency, weekdayWrap, monthWrap, startWrap, dueInWrap);
  document.body.appendChild(form);
  return form;
}

function peopleEmails(form) {
  return Array.from(form.querySelectorAll("#todoCreatePeopleList input"))
    .map((node) => node.getAttribute("data-email"))
    .filter(Boolean);
}

function storeCodes(form) {
  return Array.from(form.querySelectorAll("#todoCreateStoreList input"))
    .map((node) => node.getAttribute("data-store"))
    .filter(Boolean);
}

function pickPerson(form, email) {
  toggleTodoCreatePerson(form, email);
}

function pickStore(form, code) {
  toggleTodoCreateStore(form, code);
}

function triggerText(form) {
  return String((form.querySelector("#todoCreatePeopleTriggerText") || {}).textContent || "");
}

function storeTriggerText(form) {
  return String((form.querySelector("#todoCreateStoreTriggerText") || {}).textContent || "");
}

function storeChipLabels(form) {
  return Array.from(form.querySelectorAll(".todo-store-chip"))
    .map((chip) => String((chip.querySelector("span") || chip).textContent || "").replace("×", "").trim());
}

test("the To-Dos page has an Add To-Do button and a create form", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(html, /id="addTodoBtn"/);
  assert.match(html, /\+ Add To-Do/);
  assert.match(html, /id="todoCreateModal"/);
  assert.match(html, /id="todoCreateStore"/);
  assert.match(html, /id="todoCreateStoreTrigger"/);
  assert.match(html, /Select stores…/);
  assert.match(html, /id="todoCreateAssign"/);
  assert.match(html, /id="todoCreatePeopleTrigger"/);
  assert.match(html, /Anyone at store \(optional\)/);
  assert.match(html, /placeholder="Search people…"/);
  assert.match(html, /<textarea id="todoCreateDetails" rows="5"/);
  assert.match(html, /id="todoCreateDueLocked"/);
  assert.match(html, /Lock due date \(cannot be edited\)/);
  assert.match(html, /id="todoCreateRepeat"/);
  assert.match(html, /id="todoCreateKind"/);
  assert.match(html, /Scheduled audit/);
  assert.match(html, /Every day/);
  assert.match(app, /saveSchedule/);
  assert.match(html, /Anyone can finish it/);
  assert.match(html, /Everyone must finish it/);
  assert.match(html, /Any store can finish it/);
  assert.match(html, /Each store must finish it/);
  assert.equal(html.includes("level or below"), false);
  assert.match(app, /createStandaloneTodo/);
  assert.match(app, /listTodoCreateForm/);
  assert.match(app, /isTodoCreateStorePickerOpen/);
  assert.match(app, /bindTodoCreateStorePicker/);
  assert.equal(canOpenScreen({ role: "team", storeRoles: { WPR: "team" } }, "mytodos"), true);
  assert.equal(canCreateStandaloneTodo({ role: "team", storeRoles: { WPR: "team" } }), false);
  assert.equal(canCreateStandaloneTodo({ role: "manager", storeRoles: { WPR: "manager" } }), true);
  assert.equal(viewAsBlocks("createStandaloneTodo"), true);
  assert.equal(viewAsBlocks("listTodoCreateForm"), false);
  assert.match(VIEW_AS_BLOCKED_MESSAGE, /looking at the app as someone else/);
});

test("assignee filtering keeps anyone at the selected store, including higher levels", () => {
  const manager = { role: "manager", storeRoles: { WPR: "manager", CPR: "manager" } };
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
    "gina@example.com",
    "cassidy@example.com",
  ]);
  assert.equal(canAssignTodoTo(manager, people[3], "WPR"), true);
  assert.equal(canAssignTodoTo(manager, people[4], "WPR"), true);
  assert.deepEqual(
    peopleForSelectedStores({
      WPR: [people[0], people[3]],
      CPR: [people[0], people[4]],
    }, ["WPR", "CPR"]).map((person) => person.email),
    ["cassidy@example.com", "gina@example.com", "pat@example.com"],
  );
  assert.deepEqual(
    storesForTodoCreate(manager, [{ code: "WPR" }, { code: "SPZ" }]).map((store) => store.code),
    ["WPR"],
  );
});

test("the create form locks a single store and refreshes assignees", () => {
  const form = makeCreateForm();
  const manager = { role: "manager", storeRoles: { SPZ: "manager" } };
  form.querySelector("#todoCreateDueLocked").checked = true;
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
  assert.equal(form.querySelector("#todoCreateDueLocked").checked, false);
  assert.equal(form.querySelector("#todoCreateStore").hidden, true);
  assert.equal(form.querySelector("#todoCreateStoreStatic").hidden, false);
  assert.match(form.querySelector("#todoCreateStoreStatic").textContent, /SPZ/);
  assert.deepEqual(peopleEmails(form), [
    "cassidy@example.com",
    "omar@example.com",
  ]);
  assert.equal(triggerText(form), "Anyone at store (optional)");

  paintTodoCreateForm(form, {
    user: { role: "admin", admin: true },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }, { code: "CPR", label: "Pizza Ranch Cottleville" }],
    assigneesByStore: {
      WPR: [{ name: "Brian", email: "brian@example.com", roleAtStore: "manager" }],
      CPR: [{ name: "Gina", email: "gina@example.com", roleAtStore: "gm" }],
    },
  });
  assert.equal(form.querySelector("#todoCreateStore").hidden, false);
  pickStore(form, "WPR");
  pickStore(form, "CPR");
  assert.deepEqual(peopleEmails(form), ["gina@example.com"]);
  assert.equal(form.querySelector("#todoCreateStoreMode").hidden, true);
});

test("choosing two people or two stores shows the plain-language finish choice", () => {
  const form = makeCreateForm();
  const spec = {
    user: { role: "admin", admin: true },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }, { code: "CPR", label: "Pizza Ranch Cottleville" }],
    assigneesByStore: {
      WPR: [
        { name: "Pat", email: "pat@example.com", roleAtStore: "team" },
        { name: "Tess", email: "tess@example.com", roleAtStore: "trainer" },
      ],
      CPR: [
        { name: "Pat", email: "pat@example.com", roleAtStore: "team" },
        { name: "Gina", email: "gina@example.com", roleAtStore: "gm" },
      ],
    },
  };
  paintTodoCreateForm(form, spec);
  pickStore(form, "CPR");
  assert.equal(form.querySelector("#todoCreateStoreMode").hidden, false);
  pickPerson(form, "pat@example.com");
  pickPerson(form, "gina@example.com");
  refreshTodoCreateAssignees(form, spec);
  assert.equal(form.querySelector("#todoCreatePeopleMode").hidden, false);
  assert.equal(triggerText(form), "2 people selected");
  const fields = readTodoCreateForm(form);
  assert.deepEqual(fields.stores.sort(), ["CPR", "WPR"]);
  assert.equal(fields.storeMode, "each");
  assert.equal(fields.due_date_locked, false);
  form.querySelector("#todoCreateDueLocked").checked = true;
  assert.equal(readTodoCreateForm(form).due_date_locked, true);
});

test("managers can assign to Senior Management and admins, and store scope is enforced", () => {
  const { h, admin, brian, gina, pat } = setupPeople();
  const form = h.call({ action: "listTodoCreateForm", token: brian.token });
  assert.equal(form.ok, true, form.message);
  assert.deepEqual(form.stores.map((store) => store.code).sort(), ["CPR", "WPR"]);
  const wpr = form.assigneesByStore.WPR.map((person) => person.email).sort();
  assert.deepEqual(wpr, [
    "brian@example.com",
    "cassidy@example.com",
    "gina@example.com",
    "pat@example.com",
    "riley@example.com",
    "tess@example.com",
  ]);
  assert.equal(wpr.includes("idle@example.com"), false);
  assert.equal(wpr.includes("omar@example.com"), false);

  const seniorForm = h.call({ action: "listTodoCreateForm", token: gina.token });
  const seniorWpr = seniorForm.assigneesByStore.WPR.map((person) => person.email);
  assert.equal(seniorWpr.includes("gina@example.com"), true);
  assert.equal(seniorWpr.includes("cassidy@example.com"), true);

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
    title: "Ask Gina",
    assignedTo: "gina@example.com",
  });
  assert.equal(toSenior.ok, true, toSenior.message);
  assert.equal(toSenior.todo.assignedTo, "gina@example.com");

  const toAdmin = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    store: "WPR",
    title: "Ask Cassidy",
    assignedTo: "cassidy@example.com",
  });
  assert.equal(toAdmin.ok, true, toAdmin.message);

  const seniorToAdmin = h.call({
    action: "createStandaloneTodo",
    token: gina.token,
    store: "WPR",
    title: "Senior asks admin",
    assignedTo: "cassidy@example.com",
  });
  assert.equal(seniorToAdmin.ok, true, seniorToAdmin.message);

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

test("shared and separate multi-person to-dos save and complete as chosen", () => {
  const { h, brian, pat, tess } = setupPeople();
  const shared = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    stores: ["WPR"],
    title: "Wipe the glass",
    assignees: ["pat@example.com", "tess@example.com"],
    peopleMode: "anyone",
  });
  assert.equal(shared.ok, true, shared.message);
  assert.equal(shared.count, 1);
  assert.equal(shared.todo.assignedTo, "pat@example.com,tess@example.com");
  const patSees = h.call({ action: "listMyTodos", token: pat.token });
  const tessSees = h.call({ action: "listMyTodos", token: tess.token });
  assert.equal(patSees.todos.some((todo) => todo.title === "Wipe the glass"), true);
  assert.equal(tessSees.todos.some((todo) => todo.title === "Wipe the glass"), true);
  const finished = h.call({ action: "markTodoDone", token: tess.token, todoId: shared.todo.todoId });
  assert.equal(finished.ok, true, finished.message);
  const patAfter = h.call({ action: "listMyTodos", token: pat.token });
  assert.equal(patAfter.todos.some((todo) => todo.title === "Wipe the glass"), false);

  const separate = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    store: "WPR",
    title: "Count the till",
    assignees: ["pat@example.com", "tess@example.com"],
    peopleMode: "everyone",
  });
  assert.equal(separate.ok, true, separate.message);
  assert.equal(separate.count, 2);
  const rows = objectsFrom(h.sheets.Todos).filter((todo) => todo.title === "Count the till");
  assert.deepEqual(rows.map((todo) => todo.assignedTo).sort(), ["pat@example.com", "tess@example.com"]);
  const patOwn = h.call({ action: "listMyTodos", token: pat.token }).todos.find((todo) => todo.title === "Count the till");
  const tessOwn = h.call({ action: "listMyTodos", token: tess.token }).todos.find((todo) => todo.title === "Count the till");
  assert.equal(patOwn.assignedTo, "pat@example.com");
  assert.equal(tessOwn.assignedTo, "tess@example.com");
  assert.notEqual(patOwn.todoId, tessOwn.todoId);
});

test("shared and separate multi-store to-dos follow the finish choice", () => {
  const { h, brian, pat } = setupPeople();
  const shared = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    stores: ["WPR", "CPR"],
    title: "Update the poster",
    assignees: ["pat@example.com"],
    storeMode: "any",
    peopleMode: "anyone",
  });
  assert.equal(shared.ok, true, shared.message);
  assert.equal(shared.count, 1);
  assert.equal(shared.todo.store, "WPR,CPR");
  const listed = h.call({ action: "listMyTodos", token: pat.token });
  const sharedRow = listed.todos.find((todo) => todo.title === "Update the poster");
  assert.equal(sharedRow.store, "WPR,CPR");

  const separate = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    stores: ["WPR", "CPR"],
    title: "Check the safe",
    assignees: ["pat@example.com"],
    storeMode: "each",
  });
  assert.equal(separate.ok, true, separate.message);
  assert.equal(separate.count, 2);
  assert.deepEqual(separate.created.map((todo) => todo.store).sort(), ["CPR", "WPR"]);
});

test("combined store and people modes create the matching rows", () => {
  const { h, brian } = setupPeople();
  const eachStoreAnyone = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    stores: ["WPR", "CPR"],
    title: "Sweep lobby",
    assignees: ["pat@example.com", "tess@example.com"],
    storeMode: "each",
    peopleMode: "anyone",
  });
  assert.equal(eachStoreAnyone.ok, true, eachStoreAnyone.message);
  assert.equal(eachStoreAnyone.count, 2);
  const sweep = objectsFrom(h.sheets.Todos).filter((todo) => todo.title === "Sweep lobby");
  const wprSweep = sweep.find((todo) => todo.store === "WPR");
  const cprSweep = sweep.find((todo) => todo.store === "CPR");
  assert.equal(wprSweep.assignedTo, "pat@example.com,tess@example.com");
  assert.equal(cprSweep.assignedTo, "pat@example.com");

  const eachStoreEveryone = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    stores: ["WPR", "CPR"],
    title: "Reset pastry case",
    assignees: ["pat@example.com", "tess@example.com"],
    storeMode: "each",
    peopleMode: "everyone",
  });
  assert.equal(eachStoreEveryone.ok, true, eachStoreEveryone.message);
  assert.equal(eachStoreEveryone.count, 3);
  const pastry = objectsFrom(h.sheets.Todos).filter((todo) => todo.title === "Reset pastry case");
  assert.deepEqual(
    pastry.map((todo) => todo.store + ":" + todo.assignedTo).sort(),
    ["CPR:pat@example.com", "WPR:pat@example.com", "WPR:tess@example.com"],
  );

  const anyStoreEveryone = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    stores: ["WPR", "CPR"],
    title: "Read the memo",
    assignees: ["pat@example.com", "tess@example.com"],
    storeMode: "any",
    peopleMode: "everyone",
  });
  assert.equal(anyStoreEveryone.ok, true, anyStoreEveryone.message);
  assert.equal(anyStoreEveryone.count, 2);
  const memo = objectsFrom(h.sheets.Todos).filter((todo) => todo.title === "Read the memo");
  const patMemo = memo.find((todo) => todo.assignedTo === "pat@example.com");
  const tessMemo = memo.find((todo) => todo.assignedTo === "tess@example.com");
  assert.equal(patMemo.store, "WPR,CPR");
  assert.equal(tessMemo.store, "WPR");

  const anyStoreAnyone = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    stores: ["WPR", "CPR"],
    title: "Shared close",
    assignees: ["pat@example.com", "tess@example.com"],
    storeMode: "any",
    peopleMode: "anyone",
  });
  assert.equal(anyStoreAnyone.ok, true, anyStoreAnyone.message);
  assert.equal(anyStoreAnyone.count, 1);
  assert.equal(anyStoreAnyone.todo.store, "WPR,CPR");
  assert.equal(anyStoreAnyone.todo.assignedTo, "pat@example.com,tess@example.com");
});

test("view as can load the create form and cannot save a standalone to-do", () => {
  const { h, admin, brian } = setupPeople();
  const previewForm = h.call({
    action: "listTodoCreateForm",
    token: admin.token,
    viewAs: { userId: brian.user.userId },
  });
  assert.equal(previewForm.ok, true, previewForm.message);
  assert.equal(previewForm.assigneesByStore.WPR.some((person) => person.email === "gina@example.com"), true);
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

test("the people picker opens, searches, and keeps a compact selection summary", () => {
  const form = makeCreateForm();
  const spec = {
    user: { role: "admin", admin: true },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    assigneesByStore: {
      WPR: [
        { name: "Pat", email: "pat@example.com", roleAtStore: "team" },
        { name: "Tess", email: "tess@example.com", roleAtStore: "trainer" },
        { name: "Brian", email: "brian@example.com", roleAtStore: "manager" },
        { name: "Gina", email: "gina@example.com", roleAtStore: "gm" },
      ],
    },
  };
  paintTodoCreateForm(form, spec);
  bindTodoCreatePeoplePicker(form);
  assert.equal(isTodoCreatePeoplePickerOpen(form), false);
  assert.equal(form.querySelector("#todoCreatePeoplePanel").hidden, true);
  assert.equal(triggerText(form), "Anyone at store (optional)");

  form.querySelector("#todoCreatePeopleTrigger").click();
  assert.equal(isTodoCreatePeoplePickerOpen(form), true);
  assert.equal(form.querySelector("#todoCreatePeopleTrigger").getAttribute("aria-expanded"), "true");
  assert.equal(form.querySelector("#todoCreatePeopleSearch").getAttribute("placeholder"), "Search people…");

  const search = form.querySelector("#todoCreatePeopleSearch");
  search.value = "tess";
  search.dispatchEvent({ type: "input", target: search });
  assert.deepEqual(peopleEmails(form), ["tess@example.com"]);
  search.value = "senior";
  search.dispatchEvent({ type: "input", target: search });
  assert.deepEqual(peopleEmails(form), ["gina@example.com"]);
  searchTodoCreatePeople(form, "");
  assert.deepEqual(peopleEmails(form), [
    "brian@example.com",
    "gina@example.com",
    "pat@example.com",
    "tess@example.com",
  ]);

  pickPerson(form, "pat@example.com");
  assert.equal(triggerText(form), "Pat");
  assert.equal(form.querySelector("#todoCreatePeopleChips").hidden, false);
  assert.match(form.querySelector("#todoCreatePeopleChips").textContent, /Pat/);
  pickPerson(form, "tess@example.com");
  pickPerson(form, "brian@example.com");
  assert.equal(triggerText(form), "3 people selected");
  assert.equal(form.querySelector("#todoCreatePeopleMode").hidden, false);
  assert.equal(form.querySelector("#todoCreatePeopleClear").hidden, false);

  pickPerson(form, "tess@example.com");
  assert.equal(isTodoCreatePeoplePickerOpen(form), true);
  assert.equal(triggerText(form), "2 people selected");
  assert.deepEqual(readTodoCreateForm(form).assignees.sort(), ["brian@example.com", "pat@example.com"]);

  const remove = Array.from(form.querySelectorAll(".todo-people-chip-remove"))
    .find((node) => node.getAttribute("data-email") === "pat@example.com");
  remove.click();
  assert.deepEqual(readTodoCreateForm(form).assignees, ["brian@example.com"]);
  assert.equal(triggerText(form), "Brian");

  form.querySelector("#todoCreatePeopleClear").click();
  assert.deepEqual(readTodoCreateForm(form).assignees, []);
  assert.equal(triggerText(form), "Anyone at store (optional)");
  assert.equal(form.querySelector("#todoCreatePeopleChips").hidden, true);
  assert.equal(form.querySelector("#todoCreatePeopleMode").hidden, true);

  form.querySelector("#todoCreatePeopleTrigger").click();
  assert.equal(isTodoCreatePeoplePickerOpen(form), false);

  openTodoCreatePeoplePicker(form);
  document.dispatchEvent({ type: "click", target: document.body });
  assert.equal(isTodoCreatePeoplePickerOpen(form), false);

  openTodoCreatePeoplePicker(form);
  const escape = { type: "keydown", key: "Escape", target: document, preventDefault() {}, stopPropagation() {} };
  document.dispatchEvent(escape);
  assert.equal(isTodoCreatePeoplePickerOpen(form), false);

  openTodoCreatePeoplePicker(form);
  form.querySelector("#todoCreatePeopleSearch").click();
  assert.equal(isTodoCreatePeoplePickerOpen(form), true);
  closeTodoCreatePeoplePicker(form);
  toggleTodoCreatePeoplePicker(form);
  assert.equal(isTodoCreatePeoplePickerOpen(form), true);
});

test("selecting two people in the checkbox dropdown keeps the same save payload", () => {
  const form = makeCreateForm();
  const spec = {
    user: { role: "admin", admin: true },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    assigneesByStore: {
      WPR: [
        { name: "Pat", email: "pat@example.com", roleAtStore: "team" },
        { name: "Tess", email: "tess@example.com", roleAtStore: "trainer" },
      ],
    },
  };
  paintTodoCreateForm(form, spec);
  form.querySelector("#todoCreateTitleInput").value = "Wipe the glass";
  form.querySelector("#todoCreateDetails").value = "Front door";
  form.querySelector("#todoCreateDue").value = "2026-05-15";
  openTodoCreatePeoplePicker(form);
  pickPerson(form, "pat@example.com");
  pickPerson(form, "tess@example.com");
  assert.equal(form.querySelector("#todoCreatePeopleMode").hidden, false);
  const anyone = readTodoCreateForm(form);
  assert.deepEqual(anyone, {
    store: "WPR",
    stores: ["WPR"],
    title: "Wipe the glass",
    details: "Front door",
    assignedTo: "pat@example.com",
    assignees: ["pat@example.com", "tess@example.com"],
    dueDate: "2026-05-15",
    due_date_locked: false,
    peopleMode: "anyone",
    storeMode: "any",
    kind: "task",
    frequency: "once",
    weekday: "1",
    monthDay: "1",
    startDate: "",
    dueInDays: 0,
    templateId: "",
    createsSchedule: false,
  });
  const everyone = Array.from(form.querySelectorAll("input"))
    .find((input) => input.name === "todoCreatePeopleMode" && input.value === "everyone");
  everyone.checked = true;
  const separate = readTodoCreateForm(form);
  assert.equal(separate.peopleMode, "everyone");
  assert.deepEqual(separate.assignees, ["pat@example.com", "tess@example.com"]);
  removeTodoCreatePerson(form, "tess@example.com");
  clearTodoCreatePeople(form);
  paintTodoCreateForm(form, spec);
  assert.equal(triggerText(form), "Anyone at store (optional)");
  assert.equal(isTodoCreatePeoplePickerOpen(form), false);
});

test("changing stores drops people who are no longer available", () => {
  const form = makeCreateForm();
  const spec = {
    user: { role: "admin", admin: true },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }, { code: "CPR", label: "Pizza Ranch Cottleville" }],
    assigneesByStore: {
      WPR: [
        { name: "Pat", email: "pat@example.com", roleAtStore: "team" },
        { name: "Tess", email: "tess@example.com", roleAtStore: "trainer" },
      ],
      CPR: [{ name: "Gina", email: "gina@example.com", roleAtStore: "gm" }],
    },
  };
  paintTodoCreateForm(form, spec);
  pickPerson(form, "pat@example.com");
  pickPerson(form, "tess@example.com");
  pickStore(form, "WPR");
  pickStore(form, "CPR");
  assert.deepEqual(peopleEmails(form), ["gina@example.com"]);
  assert.deepEqual(readTodoCreateForm(form).assignees, []);
  assert.equal(triggerText(form), "Anyone at store (optional)");
});

test("a mixed-level manager can assign across levels at either store", () => {
  const { h, riley } = setupPeople();
  const form = h.call({ action: "listTodoCreateForm", token: riley.token });
  assert.equal(form.ok, true, form.message);
  const wpr = form.assigneesByStore.WPR.map((person) => person.email);
  const cpr = form.assigneesByStore.CPR.map((person) => person.email);
  assert.equal(wpr.includes("gina@example.com"), true);
  assert.equal(cpr.includes("gina@example.com"), true);
  const atWpr = h.call({
    action: "createStandaloneTodo",
    token: riley.token,
    store: "WPR",
    title: "WPR follow-up",
    assignedTo: "gina@example.com",
  });
  assert.equal(atWpr.ok, true, atWpr.message);
  const allowed = h.call({
    action: "createStandaloneTodo",
    token: riley.token,
    store: "CPR",
    title: "CPR follow-up",
    assignedTo: "gina@example.com",
  });
  assert.equal(allowed.ok, true, allowed.message);
});

test("Details is a tall scrollable box and saved lists keep their line breaks", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(html, /<textarea id="todoCreateDetails" rows="5"/);
  assert.match(css, /#todoCreateDetails \{[\s\S]*min-height:\s*140px/);
  assert.match(css, /#todoCreateDetails \{[\s\S]*overflow-y:\s*auto/);
  assert.match(css, /#todoCreateDetails \{[\s\S]*resize:\s*vertical/);
  assert.match(css, /\.todo-details \{[^}]*white-space:\s*pre-wrap/);
  assert.match(app, /todo-details/);

  const form = makeCreateForm();
  paintTodoCreateForm(form, {
    user: { role: "admin", admin: true },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    assigneesByStore: { WPR: [{ name: "Pat", email: "pat@example.com", roleAtStore: "team" }] },
  });
  const notes = "Close list:\n- Sweep lobby\n- Wipe tables\n- Lock back door";
  form.querySelector("#todoCreateTitleInput").value = "Closing list";
  form.querySelector("#todoCreateDetails").value = notes;
  assert.equal(readTodoCreateForm(form).details, notes);

  const { h, brian, pat } = setupPeople();
  const created = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    store: "WPR",
    title: "Closing list",
    details: notes,
    assignedTo: "pat@example.com",
  });
  assert.equal(created.ok, true, created.message);
  assert.equal(created.todo.details, notes);
  const listed = h.call({ action: "listMyTodos", token: pat.token });
  const row = listed.todos.find((todo) => todo.title === "Closing list");
  assert.equal(row.details, notes);
  assert.match(row.details, /\n- Sweep lobby\n- Wipe tables\n- Lock back door/);
});

test("the store picker opens, checks stores, and keeps abbreviation chips", () => {
  const form = makeCreateForm();
  const spec = {
    user: { role: "admin", admin: true },
    stores: [
      { code: "WPR", label: "Pizza Ranch Wentzville" },
      { code: "CPR", label: "Pizza Ranch Cottleville" },
      { code: "WZ", label: "Ziggi's Wentzville" },
      { code: "SPZ", label: "Ziggi's St. Peters" },
    ],
    assigneesByStore: {
      WPR: [
        { name: "Pat", email: "pat@example.com", roleAtStore: "team" },
        { name: "Tess", email: "tess@example.com", roleAtStore: "trainer" },
      ],
      CPR: [{ name: "Gina", email: "gina@example.com", roleAtStore: "gm" }],
      WZ: [{ name: "Omar", email: "omar@example.com", roleAtStore: "manager" }],
      SPZ: [{ name: "Omar", email: "omar@example.com", roleAtStore: "manager" }],
    },
  };
  paintTodoCreateForm(form, spec);
  bindTodoCreateStorePicker(form);
  bindTodoCreatePeoplePicker(form);
  assert.equal(form.querySelector("#todoCreateStore").hidden, false);
  assert.equal(form.querySelector("#todoCreateStoreStatic").hidden, true);
  assert.equal(isTodoCreateStorePickerOpen(form), false);
  assert.equal(storeTriggerText(form), "Pizza Ranch Wentzville");
  assert.deepEqual(storeChipLabels(form), ["WPR"]);
  assert.equal(form.querySelector(".todo-store-chip").getAttribute("title"), "Pizza Ranch Wentzville");
  assert.equal(
    form.querySelector(".todo-store-chip-remove").getAttribute("aria-label"),
    "Remove Pizza Ranch Wentzville",
  );
  assert.deepEqual(storeCodes(form), ["WPR", "CPR", "WZ", "SPZ"]);
  assert.match(form.querySelector("#todoCreateStoreList").textContent, /Pizza Ranch Wentzville/);
  assert.match(form.querySelector("#todoCreateStoreList").textContent, /WPR/);
  assert.match(form.querySelector("#todoCreateStoreList").textContent, /Ziggi's St. Peters/);

  form.querySelector("#todoCreateStoreTrigger").click();
  assert.equal(isTodoCreateStorePickerOpen(form), true);
  assert.equal(form.querySelector("#todoCreateStoreTrigger").getAttribute("aria-expanded"), "true");

  pickStore(form, "CPR");
  pickStore(form, "WZ");
  pickStore(form, "SPZ");
  assert.equal(storeTriggerText(form), "4 stores selected");
  assert.deepEqual(storeChipLabels(form), ["WPR", "CPR", "WZ", "SPZ"]);
  assert.equal(form.querySelector("#todoCreateStoreMode").hidden, false);
  assert.equal(form.querySelector("#todoCreateStoreClear").hidden, false);
  assert.deepEqual(readTodoCreateForm(form).stores, ["WPR", "CPR", "WZ", "SPZ"]);

  pickStore(form, "WZ");
  assert.equal(isTodoCreateStorePickerOpen(form), true);
  assert.equal(storeTriggerText(form), "3 stores selected");
  assert.deepEqual(storeChipLabels(form), ["WPR", "CPR", "SPZ"]);

  pickPerson(form, "pat@example.com");
  pickPerson(form, "gina@example.com");
  const remove = Array.from(form.querySelectorAll(".todo-store-chip-remove"))
    .find((node) => node.getAttribute("data-store") === "WPR");
  remove.click();
  assert.deepEqual(readTodoCreateForm(form).stores, ["CPR", "SPZ"]);
  assert.deepEqual(storeChipLabels(form), ["CPR", "SPZ"]);
  assert.deepEqual(peopleEmails(form).sort(), ["gina@example.com", "omar@example.com"]);
  assert.deepEqual(readTodoCreateForm(form).assignees, ["gina@example.com"]);
  assert.equal(storeTriggerText(form), "2 stores selected");

  form.querySelector("#todoCreateStoreClear").click();
  assert.deepEqual(readTodoCreateForm(form).stores, []);
  assert.equal(storeTriggerText(form), "Select stores…");
  assert.equal(form.querySelector("#todoCreateStoreChips").hidden, true);
  assert.equal(form.querySelector("#todoCreateStoreMode").hidden, true);
  assert.deepEqual(peopleEmails(form), []);
  assert.deepEqual(readTodoCreateForm(form).assignees, []);

  form.querySelector("#todoCreateStoreTrigger").click();
  assert.equal(isTodoCreateStorePickerOpen(form), false);

  openTodoCreateStorePicker(form);
  document.dispatchEvent({ type: "click", target: document.body });
  assert.equal(isTodoCreateStorePickerOpen(form), false);

  openTodoCreateStorePicker(form);
  const escape = { type: "keydown", key: "Escape", target: document, preventDefault() {}, stopPropagation() {} };
  document.dispatchEvent(escape);
  assert.equal(isTodoCreateStorePickerOpen(form), false);

  openTodoCreatePeoplePicker(form);
  assert.equal(isTodoCreatePeoplePickerOpen(form), true);
  openTodoCreateStorePicker(form);
  assert.equal(isTodoCreateStorePickerOpen(form), true);
  assert.equal(isTodoCreatePeoplePickerOpen(form), false);
  openTodoCreatePeoplePicker(form);
  assert.equal(isTodoCreatePeoplePickerOpen(form), true);
  assert.equal(isTodoCreateStorePickerOpen(form), false);
  closeTodoCreatePeoplePicker(form);
  closeTodoCreateStorePicker(form);
  toggleTodoCreateStorePicker(form);
  assert.equal(isTodoCreateStorePickerOpen(form), true);
});

test("a single-store user still sees the plain store label", () => {
  const form = makeCreateForm();
  paintTodoCreateForm(form, {
    user: { role: "manager", storeRoles: { SPZ: "manager" } },
    stores: [{ code: "SPZ", label: "Ziggi's St. Peters" }],
    assigneesByStore: {
      SPZ: [{ name: "Omar", email: "omar@example.com", roleAtStore: "manager" }],
    },
  });
  assert.equal(form.querySelector("#todoCreateStore").hidden, true);
  assert.equal(form.querySelector("#todoCreateStoreStatic").hidden, false);
  assert.equal(form.querySelector("#todoCreateStoreStatic").textContent, "SPZ — Ziggi's St. Peters");
  assert.equal(isTodoCreateStorePickerOpen(form), false);
  assert.deepEqual(readTodoCreateForm(form).stores, ["SPZ"]);
});

test("selecting two stores keeps the same save payload", () => {
  const form = makeCreateForm();
  const spec = {
    user: { role: "admin", admin: true },
    stores: [
      { code: "WPR", label: "Pizza Ranch Wentzville" },
      { code: "CPR", label: "Pizza Ranch Cottleville" },
    ],
    assigneesByStore: {
      WPR: [{ name: "Pat", email: "pat@example.com", roleAtStore: "team" }],
      CPR: [{ name: "Gina", email: "gina@example.com", roleAtStore: "gm" }],
    },
  };
  paintTodoCreateForm(form, spec);
  form.querySelector("#todoCreateTitleInput").value = "Update the poster";
  form.querySelector("#todoCreateDetails").value = "Front door";
  form.querySelector("#todoCreateDue").value = "2026-05-15";
  pickStore(form, "CPR");
  pickPerson(form, "pat@example.com");
  assert.equal(form.querySelector("#todoCreateStoreMode").hidden, false);
  assert.match(fs.readFileSync(new URL("../index.html", import.meta.url), "utf8"), /Any store can finish it/);
  assert.match(fs.readFileSync(new URL("../index.html", import.meta.url), "utf8"), /Each store must finish it/);
  const each = readTodoCreateForm(form);
  assert.deepEqual(each, {
    store: "WPR",
    stores: ["WPR", "CPR"],
    title: "Update the poster",
    details: "Front door",
    assignedTo: "pat@example.com",
    assignees: ["pat@example.com"],
    dueDate: "2026-05-15",
    due_date_locked: false,
    peopleMode: "anyone",
    storeMode: "each",
    kind: "task",
    frequency: "once",
    weekday: "1",
    monthDay: "1",
    startDate: "",
    dueInDays: 0,
    templateId: "",
    createsSchedule: false,
  });
  const any = Array.from(form.querySelectorAll("input"))
    .find((input) => input.name === "todoCreateStoreMode" && input.value === "any");
  any.checked = true;
  const shared = readTodoCreateForm(form);
  assert.equal(shared.storeMode, "any");
  assert.deepEqual(shared.stores, ["WPR", "CPR"]);
  removeTodoCreateStore(form, "CPR");
  clearTodoCreateStores(form);
  paintTodoCreateForm(form, spec);
  assert.equal(storeTriggerText(form), "Pizza Ranch Wentzville");
  assert.equal(isTodoCreateStorePickerOpen(form), false);
  assert.deepEqual(storeChipLabels(form), ["WPR"]);
});

test("Add To-Do can save a repeating task or a scheduled audit", () => {
  const form = makeCreateForm();
  paintTodoCreateForm(form, {
    user: { role: "admin", admin: true },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    assigneesByStore: { WPR: [{ name: "Pat", email: "pat@example.com", roleAtStore: "team" }] },
    templates: [{ templateId: "tpl-open", name: "Opening" }],
  });
  form.querySelector("#todoCreateTitleInput").value = "Weekly floors";
  form.querySelector("#todoCreateFrequency").value = "weekly";
  form.querySelector("#todoCreateWeekday").value = "1";
  form.querySelector("#todoCreateStart").value = "2026-04-06";
  form.querySelector("#todoCreateDueInDays").value = "2";
  refreshTodoCreateRepeat(form);
  const weekly = readTodoCreateForm(form);
  assert.equal(weekly.createsSchedule, true);
  assert.equal(todoCreateUsesSchedule(weekly), true);
  assert.deepEqual(schedulePayloadFromTodoCreate(weekly), {
    scheduleId: "",
    kind: "task",
    frequency: "weekly",
    weekday: "1",
    monthDay: "1",
    title: "Weekly floors",
    details: "",
    templateId: "",
    stores: ["WPR"],
    assigneeEmail: "",
    assignees: [],
    dueInDays: 2,
    startDate: "2026-04-06",
    due_date_locked: false,
    peopleMode: "anyone",
    active: true,
  });

  form.querySelector("#todoCreateKind").value = "audit";
  form.querySelector("#todoCreateFrequency").value = "once";
  form.querySelector("#todoCreateTemplate").value = "tpl-open";
  refreshTodoCreateRepeat(form);
  const audit = readTodoCreateForm(form);
  assert.equal(audit.kind, "audit");
  assert.equal(audit.createsSchedule, true);
  assert.equal(audit.templateId, "tpl-open");
});
