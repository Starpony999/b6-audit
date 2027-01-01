import { listStops } from "../js/inventory-count-mode.js";
import { floorListIds } from "../js/ziggis-inventory-app.js";
import { countItems } from "../js/ziggis-inventory-app.js";
// Location-specific items in Ziggi's Monthly Inventory. All people and items are made up.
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
  const store = zig ? (opts.store || "WZ") : "WPR";
  const user = { name: "Sample Manager", email: "manager@example.com", role: "manager", storeRoles: { [store]: "manager" } };
  if (opts.focus) writeCountLayout(user, "focus");
  const session = { id: "fake-session", store, mode: opts.mode || "inventory", workflow: opts.workflow || "dry", status: "draft", revision: 1 };
  const state = {
    doc, win, session, counts: clone(opts.counts || {}), orders: {}, calls: [], routes: [], failRead: false, holdRead: null, holdSave: null, failSave: false,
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
      if (!opts.no99) catalog.monthly.push({ id: "i9", name: "Sample Jar", type: "B", category: "Food", uom: "Each", price: 1, location: "99110" });
      if (opts.shelves) {
        catalog.monthly = [
          { id: "a", name: "Sample A", type: "B", category: "Food", uom: "Each", price: 1, location: "1210" },
          { id: "b", name: "Sample B", type: "B", category: "Food", uom: "Each", price: 1, location: "1220" },
          { id: "c", name: "Sample C", type: "B", category: "Food", uom: "Each", price: 1, location: "1310" },
          { id: "d", name: "Sample D", type: "B", category: "Food", uom: "Each", price: 1, location: "1320" },
        ];
      }
      state.catalog = catalog;
      reply = { ok: true, store, catalog, settings: {}, feed: {}, drafts: {}, monthlyHistory: [], floorOrder: opts.floorOrder || null };
    } else if (body.action === "getInventoryHome") {
      reply = { ok: true, store, draft: null, itemCount: 0 };
    } else if (body.action === "saveInventoryDraft" || body.action === "saveZiggisDraft") {
      if (state.holdSave) await state.holdSave;
      if (state.failSave) throw new Error("offline");
      for (const [key, value] of Object.entries(body.counts || {})) {
        const k = zig ? key.slice(key.indexOf("|") + 1) : key;
        state.counts[k] = { c: value.c, e: value.e };
      }
      Object.assign(state.orders, body.orders || {});
      session.revision += 1;
      reply = { ok: true, session: clone(session) };
    } else if (body.action === "saveZiggisItems") {
      state.itemSaves = (state.itemSaves || []).concat([body.changes || []]);
      for (const change of body.changes || []) {
        const item = state.catalog.monthly.find((i) => i.id === change.id);
        if (item && change.location !== undefined) item.location = change.location;
      }
      reply = { ok: true, store, catalog: clone(state.catalog) };
    } else if (body.action === "saveZiggisFloorOrder") {
      state.floorSaved = { ids: body.ids, removed: body.removed };
      reply = { ok: true, store, floorOrder: state.floorSaved };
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


const options = (s) => { const sel = s.all().find((n) => n.id === "invAreaPick"); return sel ? sel.children.map((o) => o.getAttribute("value") + ":" + o.textContent) : []; };
const cards = (s) => s.all().filter((n) => n.classList.contains("inv-item") || n.classList.contains("inv-focus-card"));
const labels = (card) => Array.from(card.querySelectorAll(".inv-qty-label")).concat(Array.from(card.querySelectorAll(".inv-focus-label"))).map((n) => n.textContent);
const pick = (s, code) => { const sel = s.all().find((n) => n.id === "invAreaPick"); sel.value = code; sel.dispatchEvent({ type: "change", target: sel }); };
async function typeInto(s, box, keys) {
  box.click();
  for (const k of keys) {
    const pad = s.host.querySelector(".inv-keypad");
    const btn = Array.from(pad.querySelectorAll(".inv-key")).find((n) => n.getAttribute("data-key-press") === k);
    btn.click();
  }
  await s.advance(2500);
}


for (const store of ["SPZ", "WZ"]) {
  test(store + ": Unit 0 comes first and local items have a separate On Floor count", async (t) => {
    const s = await open(t, "ziggis", { workflow: "monthly", store, counts: { l1: { c: 3, e: null } } });
    assert.deepEqual(options(s).map((o) => o.split(":")[0]), ["000", "001", "003", "FLOOR", "099", "999"]);
    assert.equal(s.host.querySelector("#invAreaTitle").textContent, "Unit 0");
    assert.deepEqual(cards(s).map((c) => c.getAttribute("data-key")), ["000|l1", "000|l2"]);
    for (const card of cards(s)) assert.deepEqual(labels(card), [card.getAttribute("data-key") === "000|l2" ? "Quart" : "Gallon"]);
    assert.equal(cards(s)[0].querySelector(".inv-qty-value").textContent, "3");

    s.host.querySelector("#invJump").click();
    assert.equal(cards(s).find((c) => c.classList.contains("is-active")).getAttribute("data-key"), "000|l2");

    pick(s, "FLOOR");
    assert.deepEqual(cards(s).map((c) => c.getAttribute("data-key")), ["FLOOR|l1", "FLOOR|l2", "FLOOR|i1", "FLOOR|i4", "FLOOR|i2", "FLOOR|i9", "FLOOR|i3"]);
    const first = cards(s)[0];
    assert.deepEqual(labels(first), ["On Floor"]);
    await typeInto(s, first.querySelector('[data-field="e"]'), [".", "5"]);
    assert.deepEqual(s.counts.l1, { c: 3, e: 0.5 });

    s.host.querySelector(".inv-edit-open").click();
    const rows = () => Array.from(s.host.querySelectorAll(".zig-floor-edit .inv-edit-row"));
    rows()[0].querySelector('[data-move="down"]').click();
    Array.from(s.host.querySelectorAll(".zig-floor-remove")).find((b) => b.getAttribute("aria-label").includes("Sample Uncategorized")).click();
    s.host.querySelector(".inv-save-edit").click();
    await settle();
    assert.deepEqual(s.floorSaved, { ids: ["l1", "i1", "i4", "i2", "i9", "i3"], removed: ["l2"] });
    assert.deepEqual(s.counts.l1, { c: 3, e: 0.5 });

    pick(s, "000");
    await typeInto(s, cards(s)[0].querySelector('[data-field="c"]'), ["4"]);
    assert.deepEqual(s.counts.l1, { c: 4, e: 0.5 });
    await typeInto(s, cards(s)[1].querySelector('[data-field="c"]'), ["1"]);
    cards(s)[1].querySelector('[data-field="c"]').click();
    s.host.querySelector("#invNext").click();
    assert.equal(s.host.querySelector("#invAreaTitle").textContent, "Unit 1");
  });

  test(store + ": saved floor order gains local items, and On Floor stays before No location", () => {
    const cat = sampleCatalog(store);
    const items = cat.monthly.concat(cat.local.map((i) => Object.assign({}, i, { isLocal: true })));
    const out = countItems("monthly", items);
    assert.equal(out[0].area, "000");
    const areas = out.map((i) => i.area).filter((a, i, all) => all.indexOf(a) === i);
    assert.deepEqual(areas, ["000", "001", "003", "FLOOR", "999"]);
    const stops = listStops(out, () => false);
    assert.deepEqual(stops.slice(0, 3).map((x) => x.key), ["000|l1", "000|l2", "001|i1"]);
    assert.deepEqual(floorListIds(out, { ids: ["i2", "i1"], removed: ["l2", "i3"] }), ["i2", "i1", "l1", "i4"]);
  });
}
