import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHarness, objectsFrom } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import { api, setToken } from "../js/api.js";
import { clearApiReadCache } from "../js/api-cache.js";
import {
  clearScreenCaches,
  readScreenCache,
  scopedTodosMemoryPaint,
  screenScope,
  todosForImmediatePaint,
  writeScreenCache,
} from "../js/screen-cache.js";
import { renderViewAsCard } from "../js/view-as.js";
import { renderSettings, settingsPeopleRefreshNeeded } from "../js/settings.js";
import { STORE_LEVELS } from "../js/roles.js";

installDom();

const MORNING = "2026-12-15T14:00:00.000Z";
const LATE = "2026-12-15T17:00:00.000Z";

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

test("Checklists first load is a read that skips reminder scans and still lists today accurately", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = MORNING;
  const admin = bootAdmin(h);
  addUser(h, admin.token, { name: "Morgan", email: "morgan@example.com", storeRoles: { WPR: "manager" } });
  h.call({ action: "ensureSchema", token: admin.token });
  h.call({ action: "setIncompleteChecklistEmails", token: admin.token, enabled: true });

  const missing = createHarness();
  missing.context.B6_TEST_NOW = MORNING;
  const fresh = bootAdmin(missing);
  const setupNeeded = missing.call({ action: "listLogsToday", token: fresh.token, store: "WPR" });
  assert.equal(setupNeeded.ok, true, setupNeeded.message);
  assert.equal(setupNeeded.needsSetup, true);
  assert.deepEqual(setupNeeded.items, []);
  const created = missing.call({ action: "ensureChecklistSheets", token: fresh.token });
  assert.equal(created.ok, true, created.message);
  const afterSetup = missing.call({ action: "listLogsToday", token: fresh.token, store: "WPR" });
  assert.equal(afterSetup.ok, true, afterSetup.message);
  assert.equal(afterSetup.needsSetup, undefined);
  assert.ok(afterSetup.items.some((item) => item.name === "Pizza Ranch Opening"));

  h.context.B6_TEST_NOW = LATE;
  const entries = h.sheets.LogEntries;
  const headers = entries._rows[0];
  for (let i = 0; i < 80; i += 1) {
    const row = headers.map(() => "");
    row[headers.indexOf("entryId")] = "old-" + i;
    row[headers.indexOf("templateId")] = "old-template";
    row[headers.indexOf("templateName")] = "Old log";
    row[headers.indexOf("logType")] = "check";
    row[headers.indexOf("store")] = "WPR";
    row[headers.indexOf("dayKey")] = "2026-01-0" + ((i % 9) + 1);
    row[headers.indexOf("windowKey")] = "old|" + i;
    row[headers.indexOf("slotKey")] = "daily";
    row[headers.indexOf("status")] = "done";
    entries._rows.push(row);
  }

  h.emails.length = 0;
  const today = h.call({ action: "listLogsToday", token: admin.token, store: "WPR" });
  assert.equal(today.ok, true, today.message);
  assert.equal(h.context.isReadAction_("listLogsToday"), true);
  assert.equal(h.emails.length, 0, "opening Checklists does not wait on reminder mail");
  const opening = today.items.find((item) => item.name === "Pizza Ranch Opening" && item.store === "WPR");
  assert.ok(opening);
  assert.equal(opening.status, "overdue");
  assert.equal(today.items.every((item) => item.store === "WPR"), true);
  assert.equal(today.items.some((item) => String(item.windowKey || "").indexOf("old|") === 0), false);

  const reminded = h.call({ action: "runChecklistReminders", token: admin.token });
  assert.equal(reminded.ok, true, reminded.message);
  assert.equal(reminded.ran, true);
  assert.equal(h.emails.some((mail) => /overdue logs/.test(mail.subject)), true);

  const logsJs = fs.readFileSync(new URL("../js/logs.js", import.meta.url), "utf8");
  assert.match(logsJs, /api\("runChecklistReminders"\)\.catch/);
  assert.match(logsJs, /needsSetup/);
  const paintAt = logsJs.indexOf("drawToday(root, data, user, extras, store)");
  const remindAt = logsJs.indexOf('api("runChecklistReminders")');
  assert.ok(paintAt !== -1 && remindAt > paintAt, "reminders start after today's list is drawn");
});

test("To-Dos paint the saved list after create or edit instead of a blank Loading screen", async () => {
  globalThis.localStorage = memory();
  globalThis.sessionStorage = memory();
  setToken("token-a");
  clearScreenCaches();
  const user = { email: "cassidy@example.com", role: "admin" };
  writeScreenCache(user, "myTodos", { todos: [{ todoId: "t1", title: "Wipe the glass" }] });

  const original = globalThis.fetch;
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    if (body.action === "createStandaloneTodo") {
      return { text: async () => JSON.stringify({
        ok: true,
        todo: { todoId: "t2", title: "Restock cups" },
        todos: [
          { todoId: "t1", title: "Wipe the glass" },
          { todoId: "t2", title: "Restock cups" },
        ],
      }) };
    }
    if (body.action === "updateTodoDueDate") {
      return { text: async () => JSON.stringify({ ok: true, dueDate: "2026-12-30" }) };
    }
    if (body.action === "deleteTodo") {
      return { text: async () => JSON.stringify({ ok: true, todoId: "t1" }) };
    }
    return { text: async () => JSON.stringify({ ok: true }) };
  };

  try {
    const created = await api("createStandaloneTodo", { title: "Restock cups" });
    assert.equal(readScreenCache(user, "myTodos"), null, "the create itself clears the old screen cache");
    writeScreenCache(user, "myTodos", { todos: created.todos });
    const afterCreate = readScreenCache(user, "myTodos");
    assert.equal(afterCreate.todos.some((todo) => todo.title === "Restock cups"), true);
    assert.deepEqual(
      todosForImmediatePaint(afterCreate, true, afterCreate.todos).map((todo) => todo.todoId),
      ["t1", "t2"],
    );
    assert.deepEqual(
      todosForImmediatePaint(null, true, created.todos).map((todo) => todo.title),
      ["Wipe the glass", "Restock cups"],
    );

    await api("updateTodoDueDate", { todoId: "t2", dueDate: "2026-12-30" });
    assert.equal(readScreenCache(user, "myTodos"), null);
    const edited = created.todos.map((todo) => todo.todoId === "t2" ? Object.assign({}, todo, { dueDate: "2026-12-30" }) : todo);
    writeScreenCache(user, "myTodos", { todos: edited });
    assert.equal(readScreenCache(user, "myTodos").todos.find((todo) => todo.todoId === "t2").dueDate, "2026-12-30");
    assert.equal(todosForImmediatePaint(null, true, edited)[1].dueDate, "2026-12-30");
    assert.equal(todosForImmediatePaint(null, false, edited), null, "a signed-out memory list is not painted");

    await api("deleteTodo", { todoId: "t1" });
    writeScreenCache(user, "myTodos", { todos: edited.filter((todo) => todo.todoId !== "t1") });
    assert.deepEqual(readScreenCache(user, "myTodos").todos.map((todo) => todo.todoId), ["t2"]);
  } finally {
    globalThis.fetch = original;
    clearApiReadCache();
    clearScreenCaches();
  }

  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /rememberMyTodosFromServer\(payload\.todos\)/);
  assert.match(app, /scopedTodosMemoryPaint\(cachedTodos, myTodosMemory\(\), state\.user\)/);
  assert.match(app, /function rememberMyTodos\(todos\)/);
  assert.match(app, /function rememberMyTodosAfterEdit\(todos\)/);
  assert.match(app, /function clearMyTodosMemory\(\)/);
});

test("Settings View as shows Loading people until the list arrives, then the empty state only when it is empty", () => {
  const loadingRoot = document.createElement("div");
  document.body.appendChild(loadingRoot);
  loadingRoot.appendChild(renderViewAsCard(document, {
    people: [],
    peopleLoading: true,
    levels: STORE_LEVELS,
    storeChoices: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
  }));
  assert.match(loadingRoot.querySelector("#viewAsPeople").textContent, /Loading people…/);
  assert.equal(loadingRoot.textContent.includes("No one else is on the list yet."), false);

  const emptyRoot = document.createElement("div");
  document.body.appendChild(emptyRoot);
  emptyRoot.appendChild(renderViewAsCard(document, {
    people: [],
    peopleLoading: false,
    levels: STORE_LEVELS,
    storeChoices: [{ code: "WPR" }],
  }));
  assert.match(emptyRoot.querySelector("#viewAsPeople").textContent, /No one else is on the list yet\./);
  assert.equal(emptyRoot.textContent.includes("Loading people…"), false);

  const readyRoot = document.createElement("div");
  document.body.appendChild(readyRoot);
  renderSettings(readyRoot, {
    user: { name: "Cassidy", email: "cassidy@example.com", role: "admin", admin: true },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    storage: memory(),
    api() { return Promise.resolve({}); },
    canViewAs: true,
    section: "view-as",
    peopleLoading: true,
    people: [],
    levels: STORE_LEVELS,
    storeChoices: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
  });
  assert.match(readyRoot.querySelector("#viewAsPeople").textContent, /Loading people…/);
  assert.equal(readyRoot.textContent.includes("No one else is on the list yet."), false);

  renderSettings(readyRoot, {
    user: { name: "Cassidy", email: "cassidy@example.com", role: "admin", admin: true },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    storage: memory(),
    api() { return Promise.resolve({}); },
    canViewAs: true,
    section: "view-as",
    peopleLoading: false,
    people: [{ userId: "brian-1", name: "Brian", email: "brian@example.com", active: true }],
    levels: STORE_LEVELS,
    storeChoices: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
  });
  assert.match(readyRoot.querySelector("#viewAsPeople").textContent, /Brian/);
  assert.equal(readyRoot.textContent.includes("Loading people…"), false);
  assert.equal(readyRoot.textContent.includes("No one else is on the list yet."), false);

  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /peopleLoading: peopleLoading === true/);
  assert.match(app, /canViewAs && !peopleLoaded/);
  assert.match(app, /settingsPeopleRefreshNeeded/);
});

test("Settings repaints from Loading people to the empty state when the loaded list is empty", () => {
  const before = {
    peopleJson: "[]",
    layoutJson: "null",
    peopleLoaded: false,
  };
  const afterEmpty = {
    peopleJson: "[]",
    layoutJson: "null",
    peopleError: "",
    peopleLoaded: true,
  };
  assert.equal(settingsPeopleRefreshNeeded(before, afterEmpty), true);

  const root = document.createElement("div");
  document.body.appendChild(root);
  const ctx = {
    user: { name: "Cassidy", email: "cassidy@example.com", role: "admin", admin: true },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    storage: memory(),
    api() { return Promise.resolve({}); },
    canViewAs: true,
    section: "view-as",
    people: [],
    levels: STORE_LEVELS,
    storeChoices: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
  };
  renderSettings(root, Object.assign({}, ctx, { peopleLoading: true }));
  assert.match(root.querySelector("#viewAsPeople").textContent, /Loading people…/);
  assert.equal(root.textContent.includes("No one else is on the list yet."), false);

  renderSettings(root, Object.assign({}, ctx, { peopleLoading: false }));
  assert.match(root.querySelector("#viewAsPeople").textContent, /No one else is on the list yet\./);
  assert.equal(root.textContent.includes("Loading people…"), false);

  assert.equal(settingsPeopleRefreshNeeded(
    { peopleJson: "[]", layoutJson: "null", peopleLoaded: true },
    { peopleJson: "[]", layoutJson: "null", peopleError: "", peopleLoaded: true },
  ), false);
});

test("To-Dos never paint a previous account's in-memory list after session expiry or a new sign-in", async () => {
  globalThis.localStorage = memory();
  globalThis.sessionStorage = memory();
  setToken("token-admin");
  clearScreenCaches();

  const admin = { email: "cassidy@example.com", role: "admin" };
  const other = { email: "pat@example.com", role: "manager" };
  const adminMemory = {
    scope: screenScope(admin),
    ready: true,
    todos: [{ todoId: "admin-1", title: "Admin only task" }],
  };
  assert.deepEqual(
    scopedTodosMemoryPaint(null, adminMemory, admin).map((todo) => todo.title),
    ["Admin only task"],
  );

  const original = globalThis.fetch;
  const previousWindow = globalThis.window;
  const listeners = {};
  globalThis.window = {
    addEventListener(type, fn) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(fn);
    },
    removeEventListener(type, fn) {
      listeners[type] = (listeners[type] || []).filter((item) => item !== fn);
    },
    dispatchEvent(event) {
      (listeners[event.type] || []).forEach((fn) => fn(event));
      return true;
    },
  };
  globalThis.fetch = async () => ({
    text: async () => JSON.stringify({ ok: false, error: "session-expired", message: "Sign in again." }),
  });
  let expired = false;
  const onExpired = () => { expired = true; };
  globalThis.window.addEventListener("b6-session-expired", onExpired);
  try {
    await assert.rejects(() => api("listMyTodos"), /Sign in again/);
    assert.equal(expired, true);
  } finally {
    globalThis.window.removeEventListener("b6-session-expired", onExpired);
    globalThis.window = previousWindow;
    globalThis.fetch = original;
    clearApiReadCache();
  }

  assert.equal(screenScope(admin), "", "session expiry drops the token that scopes the memory list");
  assert.equal(scopedTodosMemoryPaint(null, adminMemory, admin), null);
  assert.equal(scopedTodosMemoryPaint(null, adminMemory, other), null);

  setToken("token-pat");
  assert.equal(scopedTodosMemoryPaint(null, adminMemory, other), null, "a new sign-in cannot paint the previous account");
  const otherMemory = {
    scope: screenScope(other),
    ready: true,
    todos: [{ todoId: "pat-1", title: "Pat only task" }],
  };
  assert.deepEqual(
    scopedTodosMemoryPaint(null, otherMemory, other).map((todo) => todo.title),
    ["Pat only task"],
  );
  assert.equal(scopedTodosMemoryPaint(null, otherMemory, admin), null);

  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /function acceptSession\(data\) \{\n  clearViewAs\(sessionStorage\);\n  myTodosRequest \+= 1;\n  clearMyTodosMemory\(\);/);
  assert.match(app, /b6-session-expired/);
  assert.match(app, /clearMyTodosMemory\(\);/);
  const apiJs = fs.readFileSync(new URL("../js/api.js", import.meta.url), "utf8");
  assert.match(apiJs, /b6-session-expired/);
});

test("View as cannot run checklist reminders, and people lists still hide password fields", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = MORNING;
  const admin = bootAdmin(h);
  h.call({ action: "ensureSchema", token: admin.token });
  const trainer = addUser(h, admin.token, {
    name: "Riley",
    email: "riley@example.com",
    storeRoles: { WPR: "trainer" },
  });
  const blocked = h.call({
    action: "runChecklistReminders",
    token: admin.token,
    viewAs: { userId: trainer.user.userId },
  });
  assert.equal(blocked.error, "view-as-readonly");
  const setupBlocked = h.call({
    action: "ensureChecklistSheets",
    token: admin.token,
    viewAs: { userId: trainer.user.userId },
  });
  assert.equal(setupBlocked.error, "view-as-readonly");
  const listed = h.call({ action: "listViewAsTargets", token: admin.token });
  assert.equal(listed.ok, true, listed.message);
  const dumped = JSON.stringify(listed);
  assert.equal(dumped.includes("passwordHash"), false);
  assert.equal(dumped.includes("salt"), false);
  assert.equal(dumped.includes("passwordIterations"), false);
  assert.equal(objectsFrom(h.sheets.Users).some((row) => row.passwordHash), true);
});
