import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { api, setToken } from "../js/api.js";
import { createHarness } from "./gas-harness.js";
import { clearApiReadCache } from "../js/api-cache.js";
import {
  applyTodoListPatches,
  clearScreenCaches,
  dropCachedTodo,
  mergeTodoListPatch,
  patchCachedTodo,
  readScreenCache,
  reconcileTodoListPatches,
  scopedTodosMemoryPaint,
  screenScope,
  todosForImmediatePaint,
  upsertCachedTodo,
  writeScreenCache,
} from "../js/screen-cache.js";
import { writeViewAs, clearViewAs } from "../js/view-as.js";
import { invalidateHome, renderHome } from "../js/home.js";
import {
  createTodoStatusControl,
  myTodosResumeAfterEdit,
  todosListStillLoading,
} from "../js/todos.js";
import { restoreValuesById } from "../js/refresh-guard.js";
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
  assert.match(app, /function rememberMyTodosFromServer\(todos\)/);
  assert.match(app, /myTodosRequest \+= 1;/);
  assert.match(app, /invalidateHome\(\)/);
  assert.match(app, /syncMyTodosCacheFromItem\(todo, saved\)/);
  assert.match(app, /syncMyTodosCacheFromItem\(Object\.assign\(\{\}, item, \{ status: next \}\)\)/);
  assert.match(app, /applyTodoListPatches/);
  assert.match(app, /patchMyTodosAfterEdit\(todo\.todoId, \{ dueDate: todo\.dueDate, dueTime: todo\.dueTime, dueState: todo\.dueState \}\)/);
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
    discardedInFlight: true,
    viewOpen: true,
    stillLoading: true,
  }), "reload");
  assert.equal(myTodosResumeAfterEdit({
    discardedInFlight: true,
    viewOpen: true,
    stillLoading: true,
    tab: "recurring",
  }), "reload", "Recurring cannot stay on Loading after the discarded load");

  const resumedLoad = ++myTodosRequest;
  assert.equal(resumedLoad, myTodosRequest, "the fresh load is allowed to paint");

  assert.equal(myTodosResumeAfterEdit({
    discardedInFlight: false,
    viewOpen: true,
    stillLoading: false,
  }), "none", "a normal in-place edit does not rebuild the list");
  assert.equal(myTodosResumeAfterEdit({
    discardedInFlight: true,
    viewOpen: true,
    stillLoading: false,
  }), "reload", "a discarded refresh cannot leave a painted To-Dos list on the pre-edit status");
  assert.equal(myTodosResumeAfterEdit({
    discardedInFlight: true,
    viewOpen: false,
    stillLoading: true,
  }), "none", "leaving To-Dos does not start a hidden reload");

  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /function noteMyTodosEdit\(\)/);
  assert.match(app, /myTodosResumeAfterEdit\(/);
  assert.match(app, /if \(action !== "reload"\) return;/);
  assert.match(app, /loadMyTodos\(routeFromHash\(location\.hash \|\| "#\/my-todos"\)\);/);
  assert.match(app, /function redrawMyTodosPreservingDrafts\(\)/);
  assert.match(app, /restoreValuesById\(box, todoDrafts\)/);
  assert.doesNotMatch(app, /if \(action === "render"\) renderMyTodos\(myTodosCache\);/);
  assert.match(app, /view-mytodos/);
});

test("an edit on one To-Do does not wipe an unsent note on another To-Do", () => {
  const box = document.createElement("div");
  box.id = "myTodosList";
  document.body.appendChild(box);

  const first = document.createElement("div");
  first.className = "card todo-card";
  first.setAttribute("data-todo-id", "t1");
  const second = document.createElement("div");
  second.className = "card todo-card";
  second.setAttribute("data-todo-id", "t2");
  const draft = document.createElement("textarea");
  draft.id = "todo-update-t2";
  draft.value = "Still typing this note";
  second.appendChild(draft);
  box.append(first, second);

  const action = myTodosResumeAfterEdit({
    discardedInFlight: false,
    viewOpen: true,
    stillLoading: todosListStillLoading(box),
  });
  assert.equal(action, "none");
  assert.equal(box.querySelector("#todo-update-t2").value, "Still typing this note");

  const savedDrafts = { "todo-update-t2": box.querySelector("#todo-update-t2").value };
  box.innerHTML = "";
  const rebuilt = document.createElement("textarea");
  rebuilt.id = "todo-update-t2";
  rebuilt.value = "";
  box.appendChild(rebuilt);
  restoreValuesById(box, savedDrafts);
  assert.equal(box.querySelector("#todo-update-t2").value, "Still typing this note");

  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  const noteAt = app.indexOf("function noteMyTodosEdit()");
  const noteEnd = app.indexOf("function rememberMyTodosAfterEdit(", noteAt);
  const noteFn = app.slice(noteAt, noteEnd);
  assert.match(noteFn, /if \(action !== "reload"\) return;/);
  assert.equal(noteFn.includes("renderMyTodos("), false);
  assert.match(app, /redrawMyTodosPreservingDrafts\(\)/);
  assert.match(app, /restoreValuesById\(box, instantDrafts\)/);
});

test("create WPR To-Do, set In progress, visit Home, and return still paints In progress", async () => {
  installStores();
  const user = { email: "cassidy@example.com", role: "admin" };
  const created = {
    todoId: "wpr-1",
    title: "Restock the line",
    status: "todo",
    store: "WPR",
    dueDate: "2026-12-28",
    dueState: "today",
    assignedTo: "cassidy@example.com",
    updates: [],
  };
  writeScreenCache(user, "myTodos", { todos: [created] });

  const original = globalThis.fetch;
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    if (body.action === "createStandaloneTodo") {
      return { text: async () => JSON.stringify({
        ok: true,
        todo: created,
        todos: [created],
      }) };
    }
    if (body.action === "setTodoStatus") {
      return { text: async () => JSON.stringify({ ok: true, todoId: body.todoId, status: body.status }) };
    }
    if (body.action === "listMyTodos" || body.action === "batch") {
      const todos = [{ ...created, status: "todo" }];
      if (body.action === "batch") {
        return { text: async () => JSON.stringify({
          ok: true,
          results: [{ ok: true, todos }, { ok: true, schedules: [] }],
        }) };
      }
      return { text: async () => JSON.stringify({ ok: true, todos }) };
    }
    if (body.action === "getHome") {
      return { text: async () => JSON.stringify({
        ok: true,
        home: { paused: [], todos: [{ ...created, status: "in_progress" }], sessions: [], logs: [], pastDue: null },
      }) };
    }
    return { text: async () => JSON.stringify({ ok: true }) };
  };

  try {
    const saved = await api("createStandaloneTodo", { title: created.title, stores: ["WPR"] });
    writeScreenCache(user, "myTodos", { todos: saved.todos });
    await api("setTodoStatus", { todoId: created.todoId, status: "in_progress" });

    const pending = { [created.todoId]: { status: "in_progress" } };
    const memoryState = {
      scope: screenScope(user),
      ready: true,
      todos: applyTodoListPatches(saved.todos, pending),
    };
    writeScreenCache(user, "myTodos", { todos: memoryState.todos });

    invalidateHome();
    const homeRoot = document.createElement("div");
    document.body.appendChild(homeRoot);
    await renderHome(homeRoot, {
      user: Object.assign({ name: "Cassidy", admin: true }, user),
      stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
      storage: globalThis.localStorage,
      api(action) {
        if (action === "getHome") {
          return Promise.resolve({
            home: {
              paused: [],
              todos: [{ ...created, status: "in_progress" }],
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
    });

    const painted = applyTodoListPatches(
      scopedTodosMemoryPaint(readScreenCache(user, "myTodos"), memoryState, user),
      pending,
    );
    assert.equal(painted[0].status, "in_progress", "returning from Home paints In progress immediately");
    assert.equal(painted[0].store, "WPR");

    const staleRefresh = [{ ...created, status: "todo" }];
    const kept = applyTodoListPatches(staleRefresh, pending);
    assert.equal(kept[0].status, "in_progress", "a stale background refresh cannot put To do back on screen");
    const confirmed = reconcileTodoListPatches([{ ...created, status: "in_progress" }], pending);
    assert.deepEqual(confirmed, {});
    const afterFresh = applyTodoListPatches([{ ...created, status: "in_progress" }], confirmed);
    assert.equal(afterFresh[0].status, "in_progress", "In progress stays after the background refresh");
  } finally {
    globalThis.fetch = original;
    clearApiReadCache();
    clearScreenCaches();
  }

  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /rememberMyTodosFromServer\(data\.todos \|\| \[\]\)/);
  assert.match(app, /applyTodoListPatches\(\s*paintedTodos, myTodosPending\)/);
  assert.match(app, /if \(homeViewOpen\(\)\)/);
});

test("listMyTodos returns In progress immediately after a WPR To-Do status save", () => {
  const h = createHarness();
  const admin = h.call({
    action: "bootstrapAdmin",
    name: "Cassidy",
    email: "cassidy@example.com",
    password: "correct-horse",
    passwordConfirm: "correct-horse",
    bootstrapSecret: "setup-phrase-for-tests-only",
  });
  assert.equal(admin.ok, true, admin.message);
  h.call({ action: "ensureSchema", token: admin.token });
  const created = h.call({
    action: "createStandaloneTodo",
    token: admin.token,
    title: "Restock the line",
    stores: ["WPR"],
    store: "WPR",
  });
  assert.equal(created.ok, true, created.message);
  const todo = (created.todos || []).find((row) => row.title === "Restock the line") || created.todo;
  assert.ok(todo && todo.todoId);
  assert.equal(todo.status, "todo");
  const saved = h.call({
    action: "setTodoStatus",
    token: admin.token,
    todoId: todo.todoId,
    status: "in_progress",
  });
  assert.equal(saved.ok, true, saved.message);
  const listed = h.call({ action: "listMyTodos", token: admin.token });
  const row = (listed.todos || []).find((item) => item.todoId === todo.todoId);
  assert.ok(row);
  assert.equal(row.status, "in_progress");
  const home = h.call({ action: "getHome", token: admin.token });
  const homeRow = ((home.home && home.home.todos) || []).find((item) => item.todoId === todo.todoId);
  assert.ok(homeRow);
  assert.equal(homeRow.status, "in_progress");
});

function sampleOpenTodo(status) {
  return {
    todoId: "wpr-undo",
    title: "Restock the line",
    status: status || "todo",
    store: "WPR",
    dueDate: "2026-12-28",
    assignedTo: "cassidy@example.com",
    updates: [],
  };
}

function paintTodoStatus(listEl, todos) {
  listEl.textContent = "";
  (todos || []).forEach((todo) => {
    const card = document.createElement("div");
    card.className = "card todo-card";
    card.setAttribute("data-todo-id", todo.todoId);
    card.appendChild(createTodoStatusControl(todo));
    listEl.appendChild(card);
  });
}

function statusText(listEl, todoId) {
  const card = listEl.querySelector('[data-todo-id="' + todoId + '"]');
  const label = card && card.querySelector(".status-pill-label");
  return label ? label.textContent : "";
}

test("Undo then a later status change keeps the newer status over the saved copy", () => {
  const restored = sampleOpenTodo("todo");
  let pending = {};
  pending[restored.todoId] = mergeTodoListPatch(pending[restored.todoId], { drop: true });
  pending[restored.todoId] = mergeTodoListPatch(pending[restored.todoId], { todo: restored });
  pending[restored.todoId] = mergeTodoListPatch(pending[restored.todoId], { status: "in_progress" });

  const stale = applyTodoListPatches([sampleOpenTodo("todo")], pending);
  assert.equal(stale[0].status, "in_progress", "a stale To do list cannot hide the later In progress edit");
  const missing = applyTodoListPatches([], pending);
  assert.equal(missing[0].status, "in_progress", "the restored card keeps the later status even if the server list is still empty");
  assert.equal(missing[0].title, "Restock the line");

  const fresh = [{ ...restored, status: "in_progress" }];
  const cleared = reconcileTodoListPatches(fresh, pending);
  assert.deepEqual(cleared, {});
  assert.equal(applyTodoListPatches(fresh, cleared)[0].status, "in_progress");
});

test("a status change followed by Undo restores the saved copy", () => {
  const restored = sampleOpenTodo("todo");
  let pending = {};
  pending[restored.todoId] = mergeTodoListPatch(pending[restored.todoId], { status: "complete" });
  pending[restored.todoId] = mergeTodoListPatch(pending[restored.todoId], { drop: true });
  pending[restored.todoId] = mergeTodoListPatch(pending[restored.todoId], { todo: restored });

  const staleClosed = applyTodoListPatches([], pending);
  assert.equal(staleClosed.length, 1);
  assert.equal(staleClosed[0].status, "todo");
  const staleOpen = applyTodoListPatches([sampleOpenTodo("complete")], pending);
  assert.equal(staleOpen[0].status, "todo");

  const fresh = [sampleOpenTodo("todo")];
  const cleared = reconcileTodoListPatches(fresh, pending);
  assert.deepEqual(cleared, {});
  assert.equal(applyTodoListPatches(fresh, cleared)[0].status, "todo");
});

test("two quick status changes keep the latest status", () => {
  const todo = sampleOpenTodo("todo");
  let pending = {};
  pending[todo.todoId] = mergeTodoListPatch(pending[todo.todoId], { status: "in_progress" });
  pending[todo.todoId] = mergeTodoListPatch(pending[todo.todoId], { status: "todo" });

  const stale = applyTodoListPatches([sampleOpenTodo("in_progress")], pending);
  assert.equal(stale[0].status, "todo");
  const fresh = [sampleOpenTodo("todo")];
  const cleared = reconcileTodoListPatches(fresh, pending);
  assert.deepEqual(cleared, {});
  assert.equal(applyTodoListPatches(fresh, cleared)[0].status, "todo");
});

test("To-Dos render path paints In progress after create, Home, and return", async () => {
  installStores();
  const user = { email: "cassidy@example.com", role: "admin" };
  const created = sampleOpenTodo("todo");
  created.todoId = "wpr-1";
  writeScreenCache(user, "myTodos", { todos: [created] });

  const box = document.createElement("div");
  box.id = "myTodosList";
  document.body.appendChild(box);

  const original = globalThis.fetch;
  let serverStatus = "todo";
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    if (body.action === "setTodoStatus") {
      serverStatus = body.status;
      return { text: async () => JSON.stringify({ ok: true, todoId: body.todoId, status: body.status }) };
    }
    if (body.action === "listMyTodos" || body.action === "batch") {
      const todos = [{ ...created, status: serverStatus }];
      if (body.action === "batch") {
        return { text: async () => JSON.stringify({
          ok: true,
          results: [{ ok: true, todos }, { ok: true, schedules: [] }],
        }) };
      }
      return { text: async () => JSON.stringify({ ok: true, todos }) };
    }
    return { text: async () => JSON.stringify({ ok: true }) };
  };

  try {
    await api("setTodoStatus", { todoId: created.todoId, status: "in_progress" });
    const pending = { [created.todoId]: mergeTodoListPatch(null, { status: "in_progress" }) };
    const memory = {
      scope: screenScope(user),
      ready: true,
      todos: applyTodoListPatches([created], pending),
    };
    writeScreenCache(user, "myTodos", { todos: memory.todos });

    invalidateHome();

    const painted = applyTodoListPatches(
      scopedTodosMemoryPaint(readScreenCache(user, "myTodos"), memory, user),
      pending,
    );
    paintTodoStatus(box, painted);
    assert.equal(statusText(box, created.todoId), "In progress", "returning from Home paints In progress immediately");

    serverStatus = "todo";
    const stale = applyTodoListPatches([{ ...created, status: "todo" }], pending);
    paintTodoStatus(box, stale);
    assert.equal(statusText(box, created.todoId), "In progress", "a stale refresh cannot repaint To do");

    serverStatus = "in_progress";
    const confirmed = reconcileTodoListPatches([{ ...created, status: "in_progress" }], pending);
    const fresh = applyTodoListPatches([{ ...created, status: "in_progress" }], confirmed);
    paintTodoStatus(box, fresh);
    assert.equal(statusText(box, created.todoId), "In progress", "In progress stays after the background refresh");
  } finally {
    globalThis.fetch = original;
    clearApiReadCache();
    clearScreenCaches();
    box.remove();
  }

  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /mergeTodoListPatch\(myTodosPending\[id\], patch\)/);
  assert.match(app, /createTodoStatusControl\(todo/);
  assert.match(app, /renderMyTodos\(myTodosCache\)/);
  assert.match(app, /loadMyTodos\(route\)/);
});
