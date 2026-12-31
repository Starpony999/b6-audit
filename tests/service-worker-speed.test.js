import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const source = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const ORIGIN = "https://app.example.test";

function makeResponse(body, version, status = 200) {
  const headers = new Map([["etag", version]]);
  return {
    body, status, type: "basic",
    headers: { get: (name) => headers.get(String(name).toLowerCase()) || null },
    clone() { return makeResponse(this.body, version, this.status); },
  };
}

function makeWorker(server) {
  const listeners = {};
  const stores = new Map();
  const keyOf = (req) => (typeof req === "string" ? new URL(req, ORIGIN + "/").href : req.url);
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        async match(req) { const hit = store.get(keyOf(req)); return hit ? hit.clone() : undefined; },
        async put(req, res) { store.set(keyOf(req), res.clone()); },
        async delete(req) { return store.delete(keyOf(req)); },
        async keys() { return [...store.keys()].map((url) => ({ url })); },
      };
    },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
  };
  const fetches = [];
  const self = {
    location: { origin: ORIGIN },
    registration: { scope: ORIGIN + "/" },
    clients: { claim: async () => {} },
    skipWaiting() {},
    addEventListener(type, fn) { listeners[type] = fn; },
  };
  const fetch = async (req, opts) => {
    const url = keyOf(req);
    fetches.push({ url, cache: opts && opts.cache });
    const entry = server.get(url);
    if (!entry) throw new Error("offline");
    return makeResponse(entry.body, entry.version);
  };
  vm.runInNewContext(source, { self, caches, fetch, URL, Promise, console });
  async function get(url, init = {}) {
    let responded = null;
    const waits = [];
    const request = { url, method: init.method || "GET", mode: init.mode || "cors", cache: "default" };
    listeners.fetch({ request, respondWith(p) { responded = Promise.resolve(p); }, waitUntil(p) { waits.push(p); } });
    if (!responded) return { handled: false };
    const response = await responded;
    await Promise.all(waits);
    await new Promise((r) => setTimeout(r, 0));
    return { handled: true, response };
  }
  async function activate() {
    let p = null;
    listeners.activate({ waitUntil(x) { p = x; } });
    await p;
  }
  return { get, activate, fetches, stores };
}

test("repeat loads serve scripts from the cache instead of downloading them again", async () => {
  const server = new Map([[ORIGIN + "/js/app.js", { body: "v1", version: "a" }]]);
  const w = makeWorker(server);
  const first = await w.get(ORIGIN + "/js/app.js");
  assert.equal(first.handled, true);
  assert.equal(first.response.body, "v1");
  assert.equal(w.fetches[0].cache, "no-cache", "revalidates with the server");
  const second = await w.get(ORIGIN + "/js/app.js");
  assert.equal(second.response.body, "v1");
  assert.equal(w.fetches.length, 2, "background refresh still runs");
});

test("a changed script reaches the next load", async () => {
  const server = new Map([[ORIGIN + "/js/app.js", { body: "v1", version: "a" }]]);
  const w = makeWorker(server);
  await w.get(ORIGIN + "/js/app.js");
  server.set(ORIGIN + "/js/app.js", { body: "v2", version: "b" });
  await w.get(ORIGIN + "/js/app.js"); // serves v1, refreshes in background
  const next = await w.get(ORIGIN + "/js/app.js");
  assert.equal(next.response.body, "v2");
});

test("a new publish of the page clears saved scripts so the new page never loads old code", async () => {
  const server = new Map([
    [ORIGIN + "/index.html", { body: "page1", version: "p1" }],
    [ORIGIN + "/js/app.js", { body: "v1", version: "a" }],
  ]);
  const w = makeWorker(server);
  await w.get(ORIGIN + "/index.html", { mode: "navigate" });
  await w.get(ORIGIN + "/js/app.js");
  server.set(ORIGIN + "/index.html", { body: "page2", version: "p2" });
  server.set(ORIGIN + "/js/app.js", { body: "v2", version: "b" });
  const page = await w.get(ORIGIN + "/index.html", { mode: "navigate" });
  assert.equal(page.response.body, "page2");
  const script = await w.get(ORIGIN + "/js/app.js");
  assert.equal(script.response.body, "v2");
});

test("an unchanged page keeps saved scripts", async () => {
  const server = new Map([
    [ORIGIN + "/bills/", { body: "bills", version: "b1" }],
    [ORIGIN + "/bills/js/app.js", { body: "v1", version: "a" }],
  ]);
  const w = makeWorker(server);
  await w.get(ORIGIN + "/bills/", { mode: "navigate" });
  await w.get(ORIGIN + "/bills/js/app.js");
  await w.get(ORIGIN + "/bills/", { mode: "navigate" });
  const before = w.fetches.length;
  const script = await w.get(ORIGIN + "/bills/js/app.js");
  assert.equal(script.response.body, "v1");
  assert.equal(w.fetches.length, before + 1);
});

test("offline loads fall back to the saved page", async () => {
  const server = new Map([[ORIGIN + "/index.html", { body: "page1", version: "p1" }]]);
  const w = makeWorker(server);
  await w.get(ORIGIN + "/index.html", { mode: "navigate" });
  server.clear();
  const page = await w.get(ORIGIN + "/index.html", { mode: "navigate" });
  assert.equal(page.response.body, "page1");
});

test("other sites and non-GET requests are not handled", async () => {
  const w = makeWorker(new Map());
  assert.equal((await w.get("https://script.google.com/macros/s/x/exec")).handled, false);
  assert.equal((await w.get(ORIGIN + "/js/app.js", { method: "POST" })).handled, false);
});

test("activating keeps the current cache and removes older ones", async () => {
  const server = new Map([[ORIGIN + "/js/app.js", { body: "v1", version: "a" }]]);
  const w = makeWorker(server);
  await w.get(ORIGIN + "/js/app.js");
  w.stores.set("old-cache", new Map());
  await w.activate();
  assert.equal(w.stores.has("old-cache"), false);
  assert.equal(w.stores.has("b6-static-v13"), true);
});
