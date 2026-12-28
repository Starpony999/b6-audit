import test from "node:test";
import assert from "node:assert/strict";
import { api, apiBatch, peekApiRead, setToken } from "../js/api.js";
import { clearApiReadCache } from "../js/api-cache.js";
import {
  clearScreenCaches,
  readScreenCache,
  screenScope,
  writeScreenCache,
} from "../js/screen-cache.js";
import { writeViewAs, clearViewAs } from "../js/view-as.js";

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

function installStores() {
  globalThis.localStorage = memory();
  globalThis.sessionStorage = memory();
  setToken("token-a");
  clearScreenCaches();
}

function jsonResponse(body) {
  return { text: async () => JSON.stringify(body) };
}

test("identical reads share one in-flight Apps Script call", async () => {
  installStores();
  let calls = 0;
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    calls += 1;
    await held;
    return jsonResponse({ ok: true, todos: [{ todoId: "t1" }] });
  };
  try {
    const first = api("listMyTodos");
    const second = api("listMyTodos");
    release();
    const [a, b] = await Promise.all([first, second]);
    assert.equal(calls, 1);
    assert.deepEqual(a.todos, b.todos);
  } finally {
    globalThis.fetch = original;
    clearApiReadCache();
  }
});

test("a finished read is a cache hit until a save clears it", async () => {
  installStores();
  const original = globalThis.fetch;
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    if (body.action === "listMyTodos") return jsonResponse({ ok: true, todos: [{ todoId: "cached" }] });
    return jsonResponse({ ok: true });
  };
  try {
    const fresh = await api("listMyTodos");
    assert.equal(fresh.todos[0].todoId, "cached");
    assert.equal(peekApiRead("listMyTodos").todos[0].todoId, "cached");
    const hit = await api("listMyTodos", {}, { cached: true });
    assert.equal(hit.todos[0].todoId, "cached");
    await api("setTodoStatus", { todoId: "cached", status: "complete" });
    assert.equal(peekApiRead("listMyTodos"), null);
  } finally {
    globalThis.fetch = original;
    clearApiReadCache();
  }
});

test("screen cache stays inside one person and one View-as choice", () => {
  installStores();
  const admin = { email: "admin@example.test", role: "admin" };
  writeScreenCache(admin, "myTodos", { todos: [{ title: "Admin only" }] });
  assert.equal(readScreenCache(admin, "myTodos").todos[0].title, "Admin only");
  writeViewAs(sessionStorage, "token-a", { mode: "user", userId: "pat-1" });
  assert.equal(readScreenCache(admin, "myTodos"), null, "View as does not reuse the admin list");
  const viewScope = screenScope(admin);
  clearViewAs(sessionStorage);
  assert.notEqual(viewScope, screenScope(admin));
  writeScreenCache(admin, "myTodos", { todos: [{ title: "Admin again" }] });
  setToken("token-b");
  const other = { email: "pat@example.test", role: "manager" };
  assert.equal(readScreenCache(other, "myTodos"), null, "another sign-in cannot read the first cache");
  clearScreenCaches();
  assert.equal(readScreenCache(admin, "myTodos"), null);
});

test("clearing caches on sign-out also drops the in-memory read cache", async () => {
  installStores();
  const original = globalThis.fetch;
  globalThis.fetch = async () => jsonResponse({ ok: true, user: { email: "admin@example.test" } });
  try {
    await api("me");
    assert.ok(peekApiRead("me"));
    clearScreenCaches();
    assert.equal(peekApiRead("me"), null);
  } finally {
    globalThis.fetch = original;
  }
});

test("batch falls back to parallel reads when the script does not know batch yet", async () => {
  installStores();
  const actions = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    actions.push(body.action);
    if (body.action === "batch") {
      return jsonResponse({ ok: false, error: "unknown-action", message: "Unknown action." });
    }
    if (body.action === "listMyTodos") return jsonResponse({ ok: true, todos: [] });
    if (body.action === "listSchedules") return jsonResponse({ ok: true, schedules: [] });
    return jsonResponse({ ok: true });
  };
  try {
    const results = await apiBatch([
      { action: "listMyTodos" },
      { action: "listSchedules" },
    ]);
    assert.equal(results[0].ok, true);
    assert.equal(results[1].ok, true);
    assert.ok(actions.includes("batch"));
    assert.ok(actions.includes("listMyTodos"));
    assert.ok(actions.includes("listSchedules"));
  } finally {
    globalThis.fetch = original;
    clearApiReadCache();
  }
});

test("batch uses one round-trip when the script returns every read", async () => {
  installStores();
  let calls = 0;
  const original = globalThis.fetch;
  globalThis.fetch = async (_url, opts) => {
    calls += 1;
    const body = JSON.parse(opts.body);
    assert.equal(body.action, "batch");
    assert.equal(body.reads.length, 2);
    return jsonResponse({
      ok: true,
      results: [
        { ok: true, todos: [{ todoId: "t1" }] },
        { ok: true, schedules: [{ scheduleId: "s1" }] },
      ],
    });
  };
  try {
    const results = await apiBatch([
      { action: "listMyTodos" },
      { action: "listSchedules" },
    ]);
    assert.equal(calls, 1);
    assert.equal(results[0].todos[0].todoId, "t1");
    assert.equal(results[1].schedules[0].scheduleId, "s1");
  } finally {
    globalThis.fetch = original;
    clearApiReadCache();
  }
});
