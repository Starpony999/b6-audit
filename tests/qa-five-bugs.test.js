import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHarness, objectsFrom } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import {
  canonicalReportsHash,
  hashForRoute,
  routeFromHash,
} from "../js/routes.js";
import { defaultDueDate } from "../js/audit-ui.js";
import {
  captureTodoCreateDraft,
  paintTodoCreateForm,
  resetTodoCreateForm,
  restoreTodoCreateDraft,
  selectedTodoCreateAssignees,
  selectedTodoCreateStores,
  toggleTodoCreatePerson,
  toggleTodoCreateStore,
} from "../js/todo-create.js";
import { generateNowNotice } from "../js/schedules.js";
import { recurringBadgeCount, todosListStillLoading } from "../js/todos.js";
import { VIEW_AS_READ_ACTIONS, viewAsBlocks } from "../js/view-as.js";
import { screenScope, writeScreenCache, readScreenCache, clearScreenCaches } from "../js/screen-cache.js";
import { writeViewAs, clearViewAs } from "../js/view-as.js";
import { setToken } from "../js/api.js";

const root = new URL("..", import.meta.url);

function read(rel) {
  return fs.readFileSync(new URL(rel, root), "utf8");
}

function memory() {
  const data = new Map();
  return {
    get length() { return data.size; },
    key: (i) => Array.from(data.keys())[i] ?? null,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
  };
}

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

function makeTodoCreateForm() {
  installDom();
  const form = document.createElement("form");
  form.id = "todoCreateForm";
  const store = document.createElement("span");
  store.id = "todoCreateStore";
  const storeStatic = document.createElement("span");
  storeStatic.id = "todoCreateStoreStatic";
  storeStatic.hidden = true;
  const storeWrap = document.createElement("p");
  storeWrap.id = "todoCreateStoreWrap";
  const title = document.createElement("input");
  title.id = "todoCreateTitleInput";
  const details = document.createElement("textarea");
  details.id = "todoCreateDetails";
  const assign = document.createElement("span");
  assign.id = "todoCreateAssign";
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
    kind.appendChild(option);
  });
  const frequency = document.createElement("select");
  frequency.id = "todoCreateFrequency";
  ["once", "daily", "weekly", "monthly"].forEach((value) => {
    const option = document.createElement("option");
    option.value = value;
    frequency.appendChild(option);
  });
  const weekday = document.createElement("select");
  weekday.id = "todoCreateWeekday";
  const monthDay = document.createElement("select");
  monthDay.id = "todoCreateMonthDay";
  const start = document.createElement("input");
  start.id = "todoCreateStart";
  const dueIn = document.createElement("input");
  dueIn.id = "todoCreateDueInDays";
  const template = document.createElement("select");
  template.id = "todoCreateTemplate";
  const storeMode = document.createElement("fieldset");
  storeMode.id = "todoCreateStoreMode";
  const peopleMode = document.createElement("fieldset");
  peopleMode.id = "todoCreatePeopleMode";
  const weekdayWrap = document.createElement("p");
  weekdayWrap.id = "todoCreateWeekdayWrap";
  const monthWrap = document.createElement("p");
  monthWrap.id = "todoCreateMonthDayWrap";
  const startWrap = document.createElement("p");
  startWrap.id = "todoCreateStartWrap";
  const dueInWrap = document.createElement("p");
  dueInWrap.id = "todoCreateDueInWrap";
  const templateWrap = document.createElement("p");
  templateWrap.id = "todoCreateTemplateWrap";
  form.append(
    kind, templateWrap, storeWrap, store, storeStatic, storeMode, title, details,
    assign, peopleMode, due, dueLocked, frequency, weekdayWrap, weekday, monthWrap,
    monthDay, startWrap, start, dueInWrap, dueIn,
  );
  document.body.appendChild(form);
  return form;
}

test("Reports keeps the Saved Views and Filters panel instead of wiping it before refresh", () => {
  const app = read("js/app.js");
  assert.match(app, /Saved Views/);
  assert.match(app, /function renderSavedViewsBar/);
  assert.match(app, /function renderPastDueFilters/);
  assert.doesNotMatch(app, /pastDueFilters"\);\s*if \(filters\) filters\.innerHTML = ""/);
  assert.doesNotMatch(app, /getElementById\("pastDueFilters"\);\s*if \(filters\) filters\.innerHTML = ""/);
  assert.match(app, /pastDueFiltersPanelVisible/);
  assert.match(app, /if \(!unchanged \|\| !pastDueFiltersPanelVisible\(\)\)/);
  assert.match(app, /Save view/);
  assert.match(app, /viewingPastDueAsOther/);
  assert.match(app, /blockPastDueViewAsWrite/);
  assert.equal(VIEW_AS_READ_ACTIONS.includes("listReportViews"), true);
  assert.equal(viewAsBlocks("saveReportView"), true);
  assert.equal(viewAsBlocks("deleteReportView"), true);
});

test("View as can still list Reports, and saved views stay private to each owner", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  h.call({
    action: "addUser", token: admin.token, name: "Riley", email: "riley@example.com",
    role: "admin", store: "ALL", password: "shared-secret", mustChangePassword: false,
  });
  const riley = h.call({ action: "login", email: "riley@example.com", password: "shared-secret" });
  const cassidyView = h.call({
    action: "saveReportView", token: admin.token, name: "Cassidy week",
    filters: { people: [], due: "past", statuses: ["todo"], hideClosed: true },
  });
  const rileyView = h.call({
    action: "saveReportView", token: riley.token, name: "Riley today",
    filters: { people: [], due: "today", statuses: ["todo"], hideClosed: true },
  });
  assert.equal(cassidyView.ok, true, cassidyView.message);
  assert.equal(rileyView.ok, true, rileyView.message);

  const users = objectsFrom(h.sheets.Users);
  const rileyId = users.find((row) => String(row.email).toLowerCase() === "riley@example.com").userId;
  const preview = h.call({
    action: "listReportViews",
    token: admin.token,
    viewAs: { userId: rileyId },
  });
  assert.equal(preview.ok, true, preview.message);
  assert.deepEqual(preview.views.map((view) => view.name), ["Riley today"]);
  assert.equal(preview.views.some((view) => view.name === "Cassidy week"), false);

  const previewSave = h.call({
    action: "saveReportView",
    token: admin.token,
    viewAs: { userId: rileyId },
    name: "Nope",
    filters: { people: [], due: "past", statuses: ["todo"], hideClosed: true },
  });
  assert.equal(previewSave.error, "view-as-readonly");

  const cassidyList = h.call({ action: "listReportViews", token: admin.token });
  assert.deepEqual(cassidyList.views.map((view) => view.name), ["Cassidy week"]);
  const blob = JSON.stringify({ preview, cassidyList, rileyView, cassidyView });
  assert.equal(blob.includes("passwordHash"), false);
  assert.equal(blob.includes("passwordIterations"), false);
  assert.equal(/\bsalt\b/.test(blob), false);
});

test("Reports screen cache stays inside one View-as choice", () => {
  globalThis.localStorage = memory();
  globalThis.sessionStorage = memory();
  setToken("token-a");
  clearScreenCaches();
  const admin = { email: "cassidy@example.com", role: "admin" };
  writeScreenCache(admin, "pastDue", { report: { today: "2026-12-28" }, views: [{ name: "Cassidy week" }] });
  writeViewAs(sessionStorage, "token-a", { mode: "user", userId: "riley-1" });
  assert.equal(readScreenCache(admin, "pastDue"), null);
  const viewScope = screenScope(admin);
  clearViewAs(sessionStorage);
  assert.notEqual(viewScope, screenScope(admin));
  assert.equal(readScreenCache(admin, "pastDue").views[0].name, "Cassidy week");
});

test("#/past-due?store=WPR rewrites to #/reports?store=WPR and keeps the store", () => {
  assert.equal(canonicalReportsHash("#/past-due?store=WPR"), "#/reports?store=WPR");
  assert.equal(canonicalReportsHash("#/pastdue?store=WPR&due=past"), "#/reports?store=WPR&due=past");
  assert.equal(routeFromHash("#/reports?store=WPR").name, "pastdue");
  assert.equal(routeFromHash("#/reports?store=WPR").store, "WPR");
  assert.equal(hashForRoute(routeFromHash("#/past-due?store=wpr")), "#/reports?store=WPR");
  const app = read("js/app.js");
  assert.match(app, /function reportsRouteStore/);
  assert.match(app, /function reportsSourceItems/);
  assert.match(app, /Showing " \+ reportsRouteStore\(\) \+ "\. "/);
  assert.match(app, /function refreshPastDueExportPayload\(\) \{\n  pastDueExportPayload = buildReportsExport\(pastDueReport \|\| \{\}, pastDueFilters, reportsExportOptions\(\)\);/);
  assert.match(app, /store: reportsRouteStore\(\)|const store = reportsRouteStore\(\)/);
});

test("Generate now restores a deleted weekly task and reports a clear notice", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-04-01T15:00:00.000Z";
  const admin = bootAdmin(h);
  const saved = h.call({
    action: "saveSchedule",
    token: admin.token,
    kind: "task",
    title: "Weekly floors",
    stores: ["WPR"],
    frequency: "weekly",
    weekday: "3",
    dueInDays: 0,
    startDate: "2026-04-01",
  });
  assert.equal(saved.ok, true, saved.message);
  const scheduleId = saved.schedules[0].scheduleId;
  const first = h.call({ action: "generateSchedules", token: admin.token, scheduleId });
  assert.equal(first.created, 1, first.message);
  const todo = objectsFrom(h.sheets.Todos)[0];
  assert.equal(todo.title, "Weekly floors");

  const stillThere = h.call({ action: "generateSchedules", token: admin.token, scheduleId });
  assert.equal(stillThere.created, 0);
  assert.equal(stillThere.alreadyPresent, true);
  assert.equal(generateNowNotice(stillThere), "This period's task is already on To-Dos.");

  const removed = h.call({ action: "deleteTodo", token: admin.token, todoId: todo.todoId });
  assert.equal(removed.ok, true, removed.message);
  assert.equal(objectsFrom(h.sheets.Todos).length, 0);

  const daily = h.call({ action: "generateSchedules", token: admin.token });
  assert.equal(daily.created, 0);
  assert.equal(objectsFrom(h.sheets.Todos).length, 0);

  const restored = h.call({ action: "generateSchedules", token: admin.token, scheduleId });
  assert.equal(restored.ok, true, restored.message);
  assert.equal(restored.created, 1);
  assert.equal(restored.restored, true);
  assert.equal(generateNowNotice(restored), "Restored 1 missing item for this period.");
  assert.equal(objectsFrom(h.sheets.Todos).length, 1);
  assert.equal(objectsFrom(h.sheets.Todos)[0].title, "Weekly floors");
  assert.equal(objectsFrom(h.sheets.Schedules)[0].next_run_date, "2026-04-08");
});

test("Generate now still says when a weekly item is not due yet", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-04-01T15:00:00.000Z";
  const admin = bootAdmin(h);
  const saved = h.call({
    action: "saveSchedule",
    token: admin.token,
    kind: "task",
    title: "Monday floors",
    stores: ["WPR"],
    frequency: "weekly",
    weekday: "1",
    startDate: "2026-04-01",
  });
  const scheduleId = saved.schedules[0].scheduleId;
  const generated = h.call({ action: "generateSchedules", token: admin.token, scheduleId });
  assert.equal(generated.created, 0);
  assert.equal(generated.nextRunDate, "2026-04-06");
  assert.equal(generateNowNotice(generated), "Nothing is due until 2026-04-06.");
});

test("Recurring tab badge count uses the listed schedules and does not collapse to 0", () => {
  assert.equal(recurringBadgeCount({ schedules: [{}, {}] }, null, 0), 2);
  assert.equal(recurringBadgeCount({ schedules: [{}] }, { schedules: [{}, {}, {}] }, 1), 3);
  assert.equal(recurringBadgeCount(null, null, 4), 4);
  assert.equal(recurringBadgeCount(null, { schedules: [] }, 4), 0);
  const app = read("js/app.js");
  assert.doesNotMatch(app, /if \(!wantsRecurring\) \{\s*myRecurringCount = 0;/);
  assert.match(app, /myRecurringCount = recurringBadgeCount/);
  assert.match(app, /readScreenCache\(state\.user, "schedules"\)/);
  const schedules = read("js/schedules.js");
  assert.match(schedules, /if \(scheduleOnChange\) scheduleOnChange\(cached\)/);
});

test("Add To-Do keeps in-progress entries while stores and people finish loading", () => {
  const form = makeTodoCreateForm();
  const stores = [
    { code: "WPR", label: "Pizza Ranch Wentzville" },
    { code: "CPR", label: "Pizza Ranch Cottleville" },
  ];
  resetTodoCreateForm(form);
  paintTodoCreateForm(form, { stores, assigneesByStore: {}, templates: [] });
  const title = form.querySelector("#todoCreateTitleInput");
  const details = form.querySelector("#todoCreateDetails");
  title.value = "Wipe the";
  details.value = "Front counter";
  form.querySelector("#todoCreateDue").value = "2026-12-31";
  form.querySelector("#todoCreateKind").value = "task";
  form.querySelector("#todoCreateFrequency").value = "weekly";
  form.querySelector("#todoCreateDueLocked").checked = true;
  toggleTodoCreateStore(form, "CPR");
  title.focus();
  title.setSelectionRange = (start, end) => {
    title.selectionStart = start;
    title.selectionEnd = end;
  };
  title.selectionStart = 4;
  title.selectionEnd = 4;
  const draft = captureTodoCreateDraft(form);
  assert.equal(draft.title, "Wipe the");
  paintTodoCreateForm(form, {
    stores,
    assigneesByStore: {
      WPR: [{ email: "brian@example.com", name: "Brian" }],
      CPR: [{ email: "gina@example.com", name: "Gina" }],
    },
    templates: [],
    preserve: true,
  });
  restoreTodoCreateDraft(form, draft);
  toggleTodoCreatePerson(form, "gina@example.com");
  const afterPeople = captureTodoCreateDraft(form);
  paintTodoCreateForm(form, {
    stores,
    assigneesByStore: {
      WPR: [{ email: "brian@example.com", name: "Brian" }],
      CPR: [{ email: "gina@example.com", name: "Gina" }],
    },
    templates: [],
    preserve: true,
  });
  restoreTodoCreateDraft(form, afterPeople);
  assert.equal(form.querySelector("#todoCreateTitleInput").value, "Wipe the");
  assert.equal(form.querySelector("#todoCreateDetails").value, "Front counter");
  assert.equal(form.querySelector("#todoCreateDue").value, "2026-12-31");
  assert.equal(form.querySelector("#todoCreateFrequency").value, "weekly");
  assert.equal(form.querySelector("#todoCreateDueLocked").checked, true);
  assert.equal(selectedTodoCreateStores(form).includes("CPR"), true);
  assert.equal(selectedTodoCreateAssignees(form).includes("gina@example.com"), true);
  assert.equal(document.activeElement && document.activeElement.id, "todoCreateTitleInput");

  const app = read("js/app.js");
  assert.match(app, /resetTodoCreateForm\(form\)/);
  assert.match(app, /captureTodoCreateDraft\(form\)/);
  assert.match(app, /preserve: true/);
  assert.match(app, /restoreTodoCreateDraft\(form, draft\)/);
  assert.match(app, /todoCreateOpenId/);
});

test("reopening Add To-Do starts from clean defaults", () => {
  const form = makeTodoCreateForm();
  const stores = [
    { code: "WPR", label: "Pizza Ranch Wentzville" },
    { code: "CPR", label: "Pizza Ranch Cottleville" },
  ];
  paintTodoCreateForm(form, {
    stores,
    assigneesByStore: {
      WPR: [{ email: "brian@example.com", name: "Brian" }],
      CPR: [{ email: "gina@example.com", name: "Gina" }],
    },
    templates: [{ templateId: "tpl-1", name: "Opening" }],
  });
  form.querySelector("#todoCreateTitleInput").value = "Old title";
  form.querySelector("#todoCreateDetails").value = "Old details";
  form.querySelector("#todoCreateDue").value = "2026-01-15";
  form.querySelector("#todoCreateDueLocked").checked = true;
  form.querySelector("#todoCreateKind").value = "audit";
  form.querySelector("#todoCreateFrequency").value = "monthly";
  form.querySelector("#todoCreateMonthDay").value = "15";
  form.querySelector("#todoCreateStart").value = "2026-02-01";
  form.querySelector("#todoCreateDueInDays").value = "4";
  toggleTodoCreateStore(form, "CPR");
  toggleTodoCreatePerson(form, "gina@example.com");

  resetTodoCreateForm(form);
  paintTodoCreateForm(form, { stores, assigneesByStore: {}, templates: [] });

  assert.equal(form.querySelector("#todoCreateTitleInput").value, "");
  assert.equal(form.querySelector("#todoCreateDetails").value, "");
  assert.equal(form.querySelector("#todoCreateDue").value, defaultDueDate());
  assert.equal(form.querySelector("#todoCreateDueLocked").checked, false);
  assert.equal(form.querySelector("#todoCreateKind").value, "task");
  assert.equal(form.querySelector("#todoCreateFrequency").value, "once");
  assert.equal(form.querySelector("#todoCreateStart").value, "");
  assert.equal(form.querySelector("#todoCreateDueInDays").value, "0");
  assert.deepEqual(selectedTodoCreateStores(form), ["WPR"]);
  assert.deepEqual(selectedTodoCreateAssignees(form), []);

  const app = read("js/app.js");
  assert.match(app, /async function openTodoCreateModal\(\) \{[\s\S]*resetTodoCreateForm\(form\);[\s\S]*paintTodoCreateForm\(form, \{[\s\S]*preserve: true/);
});

test("direct #/todos loads the To-Dos page instead of stalling on Loading", () => {
  assert.equal(routeFromHash("#/todos").name, "mytodos");
  assert.equal(routeFromHash("#/my-todos").name, "mytodos");
  assert.equal(routeFromHash("#/todos?tab=recurring").tab, "recurring");
  const app = read("js/app.js");
  const html = read("index.html");
  assert.match(html, /id="myTodosList">Loading…/);
  assert.match(app, /if \(route\.name === "mytodos"\) loadMyTodos\(route\)/);
  assert.match(app, /else myTodosTab = "mine"/);
  assert.match(app, /todosListStillLoading\(box\)/);
  assert.match(app, /state\.pendingHashRoute = true/);
  assert.match(app, /function applyPendingHashRoute/);
  assert.match(app, /routeFromHash\(location\.hash \|\| "#\/home"\)/);
  assert.equal(todosListStillLoading({ textContent: "Loading…", querySelector: () => null }), true);
  assert.equal(todosListStillLoading({
    textContent: "",
    querySelector: (sel) => (sel === ".screen-skeleton" ? {} : null),
  }), true);
  assert.equal(todosListStillLoading({ textContent: "Weekly floors", querySelector: () => null }), false);
});
