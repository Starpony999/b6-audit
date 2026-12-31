// Search across areas on the Ziggi's counting screen. All people and items are made up.
import test from "node:test";
import assert from "node:assert/strict";
import { installDom } from "./dom-harness.js";
import { sampleCatalog } from "./ziggis-fixture.js";
import { createDraftSaver } from "../js/inventory-draft.js";
import { renderInventory, resetInventory, pauseInventoryRefresh } from "../js/inventory-app.js";
import { clearApiReadCache } from "../js/api-cache.js";
import { writeCountLayout } from "../js/inventory-count-mode.js";

const clone = (v) => JSON.parse(JSON.stringify(v));
function storage() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: (i) => Array.from(m.keys())[i] ?? null,
    getItem: (k) => m.has(k) ? m.get(k) : null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

async function settle() {
  for (let i = 0; i < 12; i++) await new Promise((resolve) => setImmediate(resolve));
}

const ITEMS = [
  { area: "001", areaName: "Sample Dry", itemNo: "00100001", description: "Sample Napkins", packSize: "1 / 50", price: 2, par: "2 cs", orderArea: true },
  { area: "001", areaName: "Sample Dry", itemNo: "00100002", description: "Sample Cups", packSize: "1 / 50", price: 2, par: "2 cs", orderArea: true },
];

async function open(t, brand = "pizza", opts = {}) {
  const names = ["document", "window", "localStorage", "sessionStorage", "fetch"];
  const saved = Object.fromEntries(names.map((n) => [n, globalThis[n]]));
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: new Date("2026-12-31T09:00:00-06:00").getTime() });
  const doc = installDom();
  doc.visibilityState = "visible";
  const proto = Object.getPrototypeOf(doc.body);
  const setAttribute = proto.setAttribute;
  proto.setAttribute = function (name, value) {
    setAttribute.call(this, name, value);
    if (name === "class") this.className = value;
  };
  proto.insertAdjacentHTML = function () {};
  proto.replaceWith = function (node) {
    const parent = this.parentElement;
    if (!parent) return;
    parent.insertBefore(node, this);
    parent.removeChild(this);
  };
  proto.removeEventListener = function (type, fn) {
    this._listeners[type] = (this._listeners[type] || []).filter((f) => f !== fn);
  };
    Object.defineProperty(proto, "options", { get() { return this.children; }, configurable: true });
  Object.defineProperty(proto, "isConnected", { get() { return doc.documentElement.contains(this); }, configurable: true });

  const createElement = doc.createElement;
  doc.createElement = function (tag) {
    const node = createElement.call(doc, tag);
    const add = node.classList.add;
    node.classList.add = (...names) => names.forEach((name) => add(name));
    return node;
  };

  const windowListeners = {};
  const win = {
    scrollX: 0, scrollY: 0,
    scrollTo(x, y) { this.scrollX = x; this.scrollY = y; },
    confirm() { return true; },
    addEventListener(type, fn) { (windowListeners[type] ||= []).push(fn); },
    removeEventListener(type, fn) { windowListeners[type] = (windowListeners[type] || []).filter((f) => f !== fn); },
  };
  globalThis.window = win;
  globalThis.localStorage = storage();
  globalThis.sessionStorage = storage();
  clearApiReadCache();

  const zig = brand === "ziggis";
  const store = zig ? "WZ" : "WPR";
  const user = { name: "Sample Manager", email: "manager@example.com", role: "manager", storeRoles: { [store]: "manager" } };
  if (opts.focus) writeCountLayout(user, "focus");
  const session = { id: "fake-session", store, mode: opts.mode || "inventory", workflow: opts.workflow || "dry", status: "draft", revision: 1 };
  const state = {
    doc, win, session, counts: {}, orders: {}, calls: [], routes: [], failRead: false, holdRead: null, holdSave: null, failSave: false,
    first: zig ? "d1" : "001|00100001",
    second: zig ? "d4" : "001|00100002",
  };
  const view = doc.createElement("section");
  view.className = "view active";
  state.host = doc.createElement("div");
  doc.body.append(view);
  view.append(state.host);

  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    state.calls.push(body.action);
    let reply;
    if (body.action === "getInventorySession" || body.action === "getZiggisSession") {
      if (state.holdRead) await state.holdRead;
      if (state.failRead) throw new Error("offline");
      reply = { ok: true, session: clone(session), items: clone(ITEMS), areas: [], counts: clone(state.counts), orders: clone(state.orders) };
      if (!zig && session.status === "discarded") reply = { ok: false, error: "session-closed", message: "That count was thrown away. Start a new one." };
    } else if (body.action === "getZiggisInventory") {
      const catalog = sampleCatalog(store);
      if (opts.extra) {
        catalog.milk.push({ id: "m2", productId: "9002", name: "Sample Cream", location: "3110" });
        catalog.pepsi.push({ id: "p2", name: "Sample Lemon Soda", location: "3110" });
        catalog.monthly.find((i) => i.id === "i2").productId = "9200";
        for (let i = 0; i < 8; i++) catalog.monthly.push({ id: "extra" + i, name: "Common Item " + i, location: "3110" });
      }
      reply = { ok: true, store, catalog, settings: {}, feed: {}, drafts: {}, monthlyHistory: [] };
    } else if (body.action === "getInventoryHome") {
      reply = { ok: true, store, draft: null, itemCount: 0 };
    } else if (body.action === "saveInventoryDraft" || body.action === "saveZiggisDraft") {
      if (state.holdSave) await state.holdSave;
      if (state.failSave) throw new Error("offline");
      for (const [key, value] of Object.entries(body.counts || {})) {
        const k = zig ? key.slice(key.indexOf("|") + 1) : key;
        state.counts[k] = value;
      }
      Object.assign(state.orders, body.orders || {});
      session.revision += 1;
      reply = { ok: true, session: clone(session) };
    } else if (body.action === "submitInventorySession" || body.action === "submitZiggisSession") {
      session.status = "submitted";
      reply = { ok: true, session: clone(session) };
    } else {
      reply = { ok: true };
    }
    return { text: async () => JSON.stringify(reply) };
  };

  const context = { user, go(route) { state.routes.push(route); render(route); } };
  function render(route) { renderInventory(state.host, route, context); }
  state.render = (inventoryView) => render({ name: "inventory", store, inventoryView, sessionId: session.id });
  state.reads = () => state.calls.filter((a) => a === "getInventorySession" || a === "getZiggisSession").length - 1;
  state.advance = async (ms) => {
    // Step in small pieces so timers created along the way also run.
    let left = ms;
    while (left > 0) {
      const step = Math.min(left, 500);
      t.mock.timers.tick(step);
      left -= step;
      await settle();
    }
  };
  state.remote = (key, c) => { state.counts[key] = { c, e: null }; session.revision += 1; };
  state.all = () => {
    const out = [];
    const walk = (n) => { out.push(n); (n.children || []).forEach(walk); };
    walk(state.host);
    return out;
  };
  state.card = (key) => {
    const screenKey = zig ? state.all().find((n) => n.getAttribute && (n.getAttribute("data-key") || "").endsWith("|" + key))?.getAttribute("data-key") : key;
    return state.all().find((n) => (n.classList.contains("inv-item") || n.classList.contains("inv-focus-card")) && n.getAttribute("data-key") === screenKey);
  };
  state.value = (key) => {
    const card = state.card(key);
    if (!card) return null;
    const n = card.querySelector(".inv-qty-value") || card.querySelector(".inv-focus-value");
    return n ? n.textContent : null;
  };
  state.visible = async (visible) => {
    doc.visibilityState = visible ? "visible" : "hidden";
    doc.dispatchEvent({ type: "visibilitychange" });
    await settle();
  };
  state.listeners = () => Object.values(doc._listeners).reduce((n, l) => n + l.length, 0) +
    Object.values(windowListeners).reduce((n, l) => n + l.length, 0);

  t.after(() => {
    resetInventory();
    t.mock.timers.reset();
    clearApiReadCache();
    names.forEach((n) => { if (saved[n] === undefined) delete globalThis[n]; else globalThis[n] = saved[n]; });
  });

  state.render(opts.view || "count");
  await settle();
  assert.equal(state.calls.filter((a) => a === "getInventorySession" || a === "getZiggisSession").length, 1, state.host.textContent);
  return state;
}

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

function assertSearchClosed(s) {
  assert.equal(s.host.querySelector(".inv-count-search").hidden, true);
  assert.equal(s.host.querySelector("#invCountFindOpen").hidden, false);
  assert.equal(s.host.querySelector("#invCountFindOpen").getAttribute("aria-expanded"), "false");
  assert.equal(s.host.querySelector(".inv").classList.contains("inv-searching"), false);
}

function typeSearch(s, text) {
  const input = s.host.querySelector("#invCountFind");
  assert.ok(input, s.host.textContent);
  if (s.host.querySelector(".inv-count-search").hidden) {
    s.host.querySelector("#invCountFindOpen").click();
    assert.equal(s.doc.activeElement, input);
  }
  assert.equal(s.host.querySelector(".inv-count-search").hidden, false);
  input.focus();
  input.value = text;
  const event = { type: "input", target: input, preventDefault() {} };
  s.doc.dispatchEvent(event);
  input.dispatchEvent(event);
  return input;
}
const results = (s) => Array.from(s.host.querySelectorAll(".inv-count-search-result"));

for (const [workflow, query, target] of [
  ["dry", "COLD cup", "d2"],
  ["frozen", "sandwich", "f2"],
  ["milk", "9002", "m2"],
  ["pepsi", "lemon", "p2"],
  ["monthly", "BURRITO", "i2"],
]) {
  for (const focus of [false, true]) {
    test(workflow + (focus ? " Focus" : " List") + ": search finds an item and jumps to its count box", async (t) => {
      const s = await open(t, "ziggis", { workflow, focus, extra: true });
      assertSearchClosed(s);
      const toggle = s.host.querySelector("#invCountFindOpen");
      assert.equal(toggle.getAttribute("aria-label"), "Find an item");
      assert.equal(s.host.querySelector(focus ? ".inv-focus-pad-bar" : ".inv-list-status").contains(toggle), true);
      const input = typeSearch(s, query);
      document.dispatchEvent({ type: "keydown", key: "3", target: input, preventDefault() { assert.fail("search key was blocked"); } });
      const found = results(s);
      assert.ok(found.length >= 1, s.host.textContent);
      const chosen = found.find((n) => n.getAttribute("data-search-key").endsWith("|" + target));
      assert.ok(chosen, found.map((n) => n.textContent).join("; "));
      assert.equal(s.calls.filter((a) => a.startsWith("save")).length, 0);

      let scrolled = null;
      const proto = Object.getPrototypeOf(s.doc.body);
      proto.scrollIntoView = function () { scrolled = this; };
      chosen.click();
      assertSearchClosed(s);
      assert.equal(s.host.querySelector("#invCountFind").value, "");
      assert.equal(results(s).length, 0);
      const card = s.card(target);
      assert.ok(card, s.host.textContent);
      assert.equal(scrolled === card, true);
      assert.equal(s.doc.activeElement, card.querySelector(".inv-qty-box") || card.querySelector(".inv-focus-box"));
      assert.equal(s.host.querySelector("#invAreaPick").value, card.getAttribute("data-key").split("|")[0]);
      await s.advance(2000);
      assert.equal(s.calls.filter((a) => a.startsWith("save")).length, 0, "searching and jumping do not save counts");
    });
  }
}

test("search spans areas, matches names and item numbers, and limits results", async (t) => {
  const s = await open(t, "ziggis", { workflow: "monthly", extra: true });
  typeSearch(s, "SAMPLE");
  const areas = new Set(results(s).map((n) => n.getAttribute("data-search-key").split("|")[0]));
  assert.ok(areas.size > 1);
  assert.ok(results(s).length <= 6);
  assert.match(results(s).find((n) => n.textContent.includes("Sample Burrito")).textContent, /Unit 3/);

  typeSearch(s, "9200");
  assert.equal(results(s)[0].textContent.includes("Sample Burrito"), true);

  typeSearch(s, "common");
  assert.equal(results(s).length, 6);
  assert.match(s.host.querySelector(".inv-count-search-status").textContent, /Showing 6 of 8/);

  typeSearch(s, "nothing matches this");
  assert.equal(results(s).length, 0);
  assert.match(s.host.querySelector(".inv-count-search-status").textContent, /No items found/);
  s.host.querySelector(".inv-count-search-clear").click();
  assertSearchClosed(s);
  assert.equal(s.host.querySelector("#invCountFind").value, "");
  assert.equal(s.host.querySelector("#invCountFindPanel").hidden, true);

  const input = typeSearch(s, "burrito");
  input.dispatchEvent({ type: "keydown", key: "Enter", target: input, preventDefault() {} });
  assert.equal(s.host.querySelector("#invAreaTitle").textContent, "Unit 3");
  assert.equal(s.host.querySelector("#invCountFind").value, "");
});

test("search pauses live refresh while typing, keeps the query, and does not save", async (t) => {
  const s = await open(t, "ziggis", { workflow: "monthly" });
  const area = s.all().find((n) => n.id === "invAreaPick");
  area.value = "001";
  area.dispatchEvent({ type: "change", target: area });
  const input = typeSearch(s, "sample");
  await s.advance(10000);
  assert.equal(s.reads(), 0);
  assert.equal(s.host.querySelector("#invCountFind"), input);
  assert.equal(input.value, "sample");
  assert.equal(s.calls.filter((a) => a.startsWith("save")).length, 0);

  s.render("count");
  await settle();
  assert.equal(s.host.querySelector("#invCountFind").value, "sample");
  assert.ok(results(s).length > 1);

  s.doc.activeElement = s.doc.body;
  s.host.querySelector("#invCountFind").dispatchEvent({ type: "blur" });
  s.remote("i1", 5);
  await s.advance(10000);
  assert.ok(s.reads() >= 1);
  assert.equal(s.value("i1"), "5");
  assert.equal(s.host.querySelector("#invCountFind").value, "sample");
  assert.ok(results(s).length > 1);
  assert.equal(s.calls.filter((a) => a.startsWith("save")).length, 0);

  results(s).find((n) => n.getAttribute("data-search-key").endsWith("|i1")).click();
  assert.equal((s.doc.activeElement && s.doc.activeElement.getAttribute("aria-label")), "Storage for Sample Syrup");
  assert.equal(s.value("i1"), "5");
  await s.advance(2000);
  assert.equal(s.calls.filter((a) => a.startsWith("save")).length, 0);
});

test("Pizza Ranch counting screen is unchanged", async (t) => {
  const s = await open(t, "pizza");
  assert.equal(s.host.querySelector("#invCountFind"), null);
  assert.equal(s.host.querySelector("#invCountFindOpen"), null);
  assert.ok(s.host.querySelector(".inv-list"));
});

test("choosing a count box directly clears the search and restores the keypad", async (t) => {
  for (const focus of [false, true]) {
    await t.test(focus ? "Focus" : "List", async (t) => {
      const s = await open(t, "ziggis", { workflow: "monthly", focus });
      typeSearch(s, "syrup");
      assert.equal(s.host.querySelector(".inv").classList.contains("inv-searching"), true);
      const box = s.host.querySelector(focus ? ".inv-focus-box" : ".inv-qty-box");
      box.click();
      assert.equal(s.host.querySelector("#invCountFind").value, "");
      assert.equal(results(s).length, 0);
      assert.equal(s.host.querySelector(".inv").classList.contains("inv-searching"), false);
      assert.equal(s.calls.filter((a) => a.startsWith("save")).length, 0);
    });
  }
});

test("search closes when opened without text, and with Escape", async (t) => {
  const s = await open(t, "ziggis", { workflow: "monthly" });
  const toggle = s.host.querySelector("#invCountFindOpen");
  toggle.click();
  assert.equal(s.doc.activeElement, s.host.querySelector("#invCountFind"));
  s.host.querySelector(".inv-count-search-clear").click();
  assertSearchClosed(s);
  assert.equal(s.doc.activeElement, toggle);

  const input = typeSearch(s, "sample");
  input.dispatchEvent({ type: "keydown", key: "Escape", target: input, preventDefault() {} });
  assertSearchClosed(s);
  assert.equal(input.value, "");
  assert.equal(s.calls.filter((a) => a.startsWith("save")).length, 0);
});
