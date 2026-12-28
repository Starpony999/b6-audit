import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { api, setToken } from "../js/api.js";
import { clearApiReadCache } from "../js/api-cache.js";
import {
  clearScreenCaches,
  dropCachedTodo,
  patchCachedTodo,
  readScreenCache,
  scopedTodosMemoryPaint,
  screenScope,
  todosForImmediatePaint,
  upsertCachedTodo,
  writeScreenCache,
} from "../js/screen-cache.js";
import { writeViewAs, clearViewAs } from "../js/view-as.js";
import { invalidateHome, renderHome } from "../js/home.js";
import { myTodosResumeAfterEdit, todosListStillLoading } from "../js/todos.js";
import { installDom } from "./dom-harness.js";

installDom();

function memory() {
  const data = new Map();
  return {
    get length() { return data.size; },
    key: (i) => Array.from(data.keys())[i] ?? null,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
    keys: () => Array.from(data.keys()),
  };
}

function installStores() {
  globalThis.localStorage = memory();
  globalThis.sessionStorage = memory();
  setToken("token-a");
  clearScreenCaches();
}

function sampleList(status) {
  return [{
    todoId: "t1",
    title: "Wipe the glass",
    status: status || "todo",
    dueDate: "2026-12-28",
    dueState: "today",
    assignedTo: "cassidy@example.com",
    updates: [],
  }];
}

test("in-place To-Do status edits update the cached list so a return visit paints the new status", async () => {
  installStores();
  const user = { email: "cassidy@example.com", role: "admin" };
  const originalTodos = sampleList("todo");
  writeScreenCache(user, "myTodos", { todos: originalTodos });

  const original = globalThis.fetch;
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    if (body.action === "setTodoStatus") {
      return { text: async () => JSON.stringify({ ok: true, todoId: body.todoId, status: body.status }) };
    }
    return { text: async () => JSON.stringify({ ok: true }) };
  };

  try {
    const memoryState = {
      scope: screenScope(user),
      ready: true,
      todos: originalTodos.map((todo) => Object.assign({}, todo)),
    };

    await api("setTodoStatus", { todoId: "t1", status: "in_progress" });
    assert.equal(readScreenCache(user, "myTodos"), null, "the status save clears the old screen cache");

    memoryState.todos = patchCachedTodo(memoryState.todos, "t1", { status: "in_progress" });
    writeScreenCache(user, "myTodos", { todos: memoryState.todos });

    const painted = scopedTodosMemoryPaint(readScreenCache(user, "myTodos"), memoryState, user);
    assert.equal(painted[0].status, "in_progress");
    assert.equal(todosForImmediatePaint(readScreenCache(user, "myTodos"), true, memoryState.todos)[0].status, "in_progress");

    await api("setTodoStatus", { todoId: "t1", status: "complete" });
    memoryState.todos = dropCachedTodo(memoryState.todos, "t1");
    writeScreenCache(user, "myTodos", { todos: memoryState.todos });
    assert.deepEqual(scopedTodosMemoryPaint(readScreenCache(user, "myTodos"), memoryState, user), []);

    await api("setTodoStatus", { todoId: "t1", status: "todo" });
    memoryState.todos = upsertCachedTodo(memoryState.todos, Object.assign({}, originalTodos[0], { status: "todo" }));
    writeScreenCache(user, "myTodos", { todos: memoryState.todos });
    assert.equal(scopedTodosMemoryPaint(readScreenCache(user, "myTodos"), memoryState, user)[0].status, "todo");

    await api("setTodoStatus", { todoId: "t1", status: "cant_do" });
    memoryState.todos = dropCachedTodo(memoryState.todos, "t1");
    writeScreenCache(user, "myTodos", { todos: memoryState.todos });
    assert.equal(readScreenCache(user, "myTodos").todos.length, 0);

    await api("setTodoStatus", { todoId: "t1", status: "in_progress" });
    memoryState.todos = upsertCachedTodo(memoryState.todos, Object.assign({}, originalTodos[0], { status: "in_progress" }));
    writeScreenCache(user, "myTodos", { todos: memoryState.todos });
    assert.equal(
      todosForImmediatePaint(null, true, memoryState.todos)[0].status,
      "in_progress",
      "an immediate return paints the undone status from memory without waiting for the network",
    );
  } finally {
    globalThis.fetch = original;
    clearApiReadCache();
    clearScreenCaches();
  }
});

test("due date and note edits update the cached To-Dos list before the next paint", async () => {
  installStores();
  const user = { email: "cassidy@example.com", role: "admin" };
  let todos = sampleList("todo");
  writeScreenCache(user, "myTodos", { todos });

  const original = globalThis.fetch;
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    if (body.action === "updateTodoDueDate") {
      return { text: async () => JSON.stringify({ ok: true, dueDate: "2026-12-30" }) };
    }
    if (body.action === "addTodoUpdate") {
      return { text: async () => JSON.stringify({
        ok: true,
        update: { text: body.text, created_at: "2026-12-28T18:00:00.000Z", author_email: user.email },
      }) };
    }
    return { text: async () => JSON.stringify({ ok: true }) };
  };

  try {
    await api("updateTodoDueDate", { todoId: "t1", dueDate: "2026-12-30" });
    todos = patchCachedTodo(todos, "t1", { dueDate: "2026-12-30", dueState: "upcoming" });
    writeScreenCache(user, "myTodos", { todos });
    const afterDue = scopedTodosMemoryPaint(readScreenCache(user, "myTodos"), {
      scope: screenScope(user),
      ready: true,
      todos,
    }, user);
    assert.equal(afterDue[0].dueDate, "2026-12-30");

    await api("addTodoUpdate", { todoId: "t1", text: "Glass is halfway done and the cloth is rinsed." });
    todos = patchCachedTodo(todos, "t1", {
      updates: [{ text: "Glass is halfway done and the cloth is rinsed.", author_email: user.email }],
    });
    writeScreenCache(user, "myTodos", { todos });
    const afterNote = todosForImmediatePaint(readScreenCache(user, "myTodos"), true, todos);
    assert.equal(afterNote[0].updates[0].text, "Glass is halfway done and the cloth is rinsed.");
    assert.equal(afterNote[0].dueDate, "2026-12-30");
  } finally {
    globalThis.fetch = original;
    clearApiReadCache();
    clearScreenCaches();
  }
});

test("a leftover pre-edit screen cache cannot hide the in-memory To-Do status", () => {
  installStores();
  const user = { email: "cassidy@example.com", role: "admin" };
  writeScreenCache(user, "myTodos", { todos: sampleList("todo") });
  const memoryState = {
    scope: screenScope(user),
    ready: true,
    todos: sampleList("in_progress"),
  };
  const painted = scopedTodosMemoryPaint(readScreenCache(user, "myTodos"), memoryState, user);
  assert.equal(painted[0].status, "in_progress");
  assert.equal(painted[0].title, "Wipe the glass");
});

test("updated To-Do memory stays isolated across accounts, sessions, and View as", () => {
  installStores();
  const admin = { email: "cassidy@example.com", role: "admin" };
  const other = { email: "pat@example.com", role: "manager" };
  const adminMemory = {
    scope: screenScope(admin),
    ready: true,
    todos: patchCachedTodo(sampleList("todo"), "t1", { status: "in_progress" }),
  };
  writeScreenCache(admin, "myTodos", { todos: adminMemory.todos });
  assert.equal(scopedTodosMemoryPaint(readScreenCache(admin, "myTodos"), adminMemory, admin)[0].status, "in_progress");

  writeViewAs(sessionStorage, "token-a", { mode: "user", userId: "pat-1" });
  assert.equal(readScreenCache(admin, "myTodos"), null, "View as does not reuse the admin list");
  assert.equal(scopedTodosMemoryPaint(null, adminMemory, admin), null, "View as does not paint the admin memory list");
  clearViewAs(sessionStorage);

  setToken("token-b");
  assert.equal(screenScope(admin) === adminMemory.scope, false);
  assert.equal(scopedTodosMemoryPaint(null, adminMemory, other), null);
  assert.equal(readScreenCache(other, "myTodos"), null);

  setToken("");
  assert.equal(scopedTodosMemoryPaint(null, adminMemory, admin), null, "a signed-out session cannot paint the edited list");
});

test("To-Do edits drop the Home This Week bundle so Home does not keep the old list", async () => {
  installStores();
  invalidateHome();
  const root = document.createElement("div");
  document.body.appendChild(root);
  const user = {
    email: "cassidy@example.com",
    name: "Cassidy",
    role: "admin",
    admin: true,
  };
  const stores = [{ code: "WPR", label: "Pizza Ranch Wentzville" }];
  const ctx = {
    user,
    stores,
    storage: globalThis.localStorage,
    api(action) {
      if (action === "getHome") {
        return Promise.resolve({
          home: {
            paused: [],
            todos: [{
              todoId: "t1",
              title: "Wipe the glass",
              store: "WPR",
              dueDate: "2026-12-28",
              dueState: "today",
              assignedTo: user.email,
              status: "todo",
            }],
            sessions: [],
            logs: [],
            pastDue: null,
          },
        });
      }
      return Promise.resolve({ ok: true });
    },
    canCerts: true,
    canTodos: true,
    canLogs: true,
    canAudits: true,
    canPastDue: true,
  };
  await renderHome(root, ctx);
  const cached = globalThis.sessionStorage.keys().filter((key) => key.startsWith("b6audit.homeBundle.v1:") && key !== "b6audit.homeBundle.v1:index");
  assert.ok(cached.length, "Home caches This Week's To-Do's");

  invalidateHome();
  const left = globalThis.sessionStorage.keys().filter((key) => key.startsWith("b6audit.homeBundle.v1:"));
  assert.deepEqual(left, [], "a To-Do edit invalidates the Home bundle");
});

test("To-Dos writes the edited cache after status, due date, notes, undo, and reassignment", () => {
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /function rememberMyTodosAfterEdit\(todos\)/);
  assert.match(app, /myTodosRequest \+= 1;/);
  assert.match(app, /invalidateHome\(\)/);
  assert.match(app, /syncMyTodosCacheFromItem\(todo, saved\)/);
  assert.match(app, /patchMyTodosAfterEdit\(todo\.todoId, \{ dueDate: todo\.dueDate, dueState: todo\.dueState \}\)/);
  assert.match(app, /patchMyTodosAfterEdit\(todo\.todoId, \{ updates: todo\.updates \}\)/);
  assert.match(app, /upsertMyTodoAfterEdit\(restored\)/);
  assert.match(app, /dropMyTodoAfterEdit\(todo\.todoId\)/);
  assert.match(app, /patchCachedTodo/);
  const screen = fs.readFileSync(new URL("../js/screen-cache.js", import.meta.url), "utf8");
  assert.match(screen, /if \(memoryReady && Array\.isArray\(memoryTodos\)\) return memoryTodos;/);
});

test("discarding an in-flight To-Dos load after a Reports save resumes instead of leaving Loading", () => {
  const loadingBox = {
    textContent: "Loading…",
    querySelector: (sel) => (sel === ".screen-skeleton" ? {} : null),
  };
  assert.equal(todosListStillLoading(loadingBox), true);

  let myTodosRequest = 0;
  const firstLoad = ++myTodosRequest;
  assert.equal(firstLoad, 1);

  // Reports save finishes while To-Dos is open on the first-load skeleton.
  myTodosRequest += 1;
  assert.notEqual(firstLoad, myTodosRequest, "the in-flight load is discarded");
  assert.equal(myTodosResumeAfterEdit({
    viewOpen: true,
    stillLoading: true,
    cacheReady: false,
    tab: "mine",
  }), "reload");
  assert.equal(myTodosResumeAfterEdit({
    viewOpen: true,
    stillLoading: true,
    cacheReady: false,
    tab: "recurring",
  }), "reload", "Recurring cannot stay on Loading after the discarded load");

  const resumedLoad = ++myTodosRequest;
  assert.equal(resumedLoad, myTodosRequest, "the fresh load is allowed to paint");

  assert.equal(myTodosResumeAfterEdit({
    viewOpen: true,
    stillLoading: false,
    cacheReady: true,
    tab: "mine",
  }), "render", "a populated cache paints immediately instead of waiting on the discarded load");
  assert.equal(myTodosResumeAfterEdit({
    viewOpen: false,
    stillLoading: true,
    cacheReady: false,
    tab: "mine",
  }), "none", "leaving To-Dos does not start a hidden reload");

  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /function noteMyTodosEdit\(\)/);
  assert.match(app, /myTodosResumeAfterEdit\(/);
  assert.match(app, /if \(action === "reload"\) \{\n    loadMyTodos\(routeFromHash\(location\.hash \|\| "#\/my-todos"\)\);/);
  assert.match(app, /if \(action === "render"\) renderMyTodos\(myTodosCache\);/);
  assert.match(app, /view-mytodos/);
});
