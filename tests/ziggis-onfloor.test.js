// On Floor section of Ziggi's Monthly Inventory. All people and items are made up.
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
      catalog.monthly.push({ id: "i9", name: "Sample Jar", type: "B", category: "Food", uom: "Each", price: 1, location: "99110" });
      if (opts.shelves) {
        catalog.monthly = [
          { id: "a", name: "Sample A", type: "B", category: "Food", uom: "Each", price: 1, location: "1210" },
          { id: "b", name: "Sample B", type: "B", category: "Food", uom: "Each", price: 1, location: "1220" },
          { id: "c", name: "Sample C", type: "B", category: "Food", uom: "Each", price: 1, location: "1310" },
          { id: "d", name: "Sample D", type: "B", category: "Food", uom: "Each", price: 1, location: "1320" },
        ];
      }
      // These tests cover regular items; tests/ziggis-local-first-ui.test.js covers local items.
      catalog.local = [];
      state.catalog = catalog;
      reply = { ok: true, store, catalog, settings: {}, feed: {}, drafts: {}, monthlyHistory: [], floorOrder: opts.floorOrder || null };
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

for (const focus of [false, true]) {
  test((focus ? "Focus" : "List") + ": On Floor is its own area before Unit 99, with one box each", async (t) => {
    const s = await open(t, "ziggis", { workflow: "monthly", focus });
    const opts = options(s);
    const floorAt = opts.findIndex((o) => o.startsWith("FLOOR:"));
    const unit99 = opts.findIndex((o) => o.startsWith("099:"));
    assert.ok(floorAt > 0, opts.join(" | "));
    assert.ok(unit99 > floorAt, opts.join(" | "));
    assert.match(opts[floorAt], /^FLOOR:On Floor/);
    for (const card of cards(s)) assert.deepEqual(labels(card), ["Storage"], card.textContent);

    await typeInto(s, cards(s)[0].querySelector('[data-field="c"]'), ["3"]);
    pick(s, "FLOOR");
    await typeInto(s, cards(s)[0].querySelector('[data-field="e"]'), [".", "5"]);
    const floorCards = cards(s);
    assert.equal(floorCards.length, focus ? 1 : 5, s.host.textContent);
    if (!focus) assert.deepEqual(floorCards.map((c) => c.getAttribute("data-key")), ["FLOOR|i1", "FLOOR|i4", "FLOOR|i2", "FLOOR|i9", "FLOOR|i3"]);
    else assert.equal(floorCards[0].getAttribute("data-key"), "FLOOR|i1");
    for (const card of floorCards) assert.deepEqual(labels(card), ["On Floor"], card.textContent);
    const syrup = floorCards[0].querySelector(".inv-qty-value") || floorCards[0].querySelector(".inv-focus-value");
    assert.equal(syrup.textContent, "0.5");
  });

  test((focus ? "Focus" : "List") + ": typing a decimal On Floor saves e and keeps Storage", async (t) => {
    const s = await open(t, "ziggis", { workflow: "monthly", focus });
    await typeInto(s, cards(s)[0].querySelector('[data-field="c"]'), ["4"]);
    pick(s, "FLOOR");
    const card = cards(s)[0];
    const box = card.querySelector('[data-field="e"]');
    assert.ok(box, card.textContent);
    await typeInto(s, box, [".", "5"]);
    assert.deepEqual(s.counts.i1, { c: 4, e: 0.5 });
    pick(s, "001");
    const storage = cards(s).find((c) => c.getAttribute("data-key") === "001|i1");
    if (!storage) {
      assert.equal(focus, true);
      assert.deepEqual(s.counts.i1, { c: 4, e: 0.5 });
      await s.advance(2500);
      return;
    }
    assert.deepEqual(labels(storage), ["Storage"], storage.textContent);
    await typeInto(s, storage.querySelector('[data-field="c"]'), ["6"]);
    assert.deepEqual(s.counts.i1, { c: 6, e: 0.5 });
  });
}

test("progress and next uncounted look only at the box shown in each area", async (t) => {
  const s = await open(t, "ziggis", { workflow: "monthly" });
  pick(s, "FLOOR");
  await typeInto(s, cards(s)[0].querySelector('[data-field="e"]'), ["2"]);
  pick(s, "001");
  await typeInto(s, cards(s)[1].querySelector('[data-field="c"]'), ["1"]);
  assert.match(s.host.querySelector("#invAreaProgress").textContent, /1\/2/);
  pick(s, "FLOOR");
  assert.match(s.host.querySelector("#invAreaProgress").textContent, /1\/5/);
  pick(s, "FLOOR");
  const jump = s.host.querySelector("#invJump");
  jump.click();
  const active = cards(s).find((c) => c.classList.contains("is-active"));
  assert.equal(active.getAttribute("data-key"), "FLOOR|i4");
});

test("saving an On Floor order stores item ids and keeps counts", async (t) => {
  const s = await open(t, "ziggis", { workflow: "monthly", floorOrder: { ids: ["i2", "i1"], removed: ["i3"] } });
  await typeInto(s, cards(s)[0].querySelector('[data-field="c"]'), ["2"]);
  pick(s, "FLOOR");
  await typeInto(s, cards(s).find((c) => c.getAttribute("data-key") === "FLOOR|i1").querySelector('[data-field="e"]'), [".", "5"]);
  assert.deepEqual(cards(s).map((c) => c.getAttribute("data-key")), ["FLOOR|i2", "FLOOR|i1", "FLOOR|i4", "FLOOR|i9"]);
  s.host.querySelector(".inv-edit-open").click();
  assert.match(s.host.textContent, /Edit On Floor order/);
  const rows = () => Array.from(s.host.querySelectorAll(".zig-floor-edit .inv-edit-row"));
  assert.equal(rows().length, 4);
  rows()[1].querySelector('[data-move="up"]').click();
  const remove = Array.from(s.host.querySelectorAll(".zig-floor-remove")).find((b) => b.getAttribute("aria-label").includes("Sample Lid"));
  remove.click();
  const add = Array.from(s.host.querySelectorAll(".zig-floor-add")).find((b) => b.getAttribute("aria-label").includes("Sample Mug"));
  add.click();
  s.host.querySelector(".inv-save-edit").click();
  await settle();
  assert.deepEqual(s.floorSaved, { ids: ["i1", "i2", "i9", "i3"], removed: ["i4"] });
  assert.deepEqual(s.counts.i1, { c: 2, e: 0.5 });
  assert.equal(s.calls.includes("saveZiggisItems"), false);
});

const editNames = (s) => Array.from(s.host.querySelectorAll(".inv-edit-row")).map((row) => row.querySelector("strong").textContent);
const countNames = (s) => cards(s).map((c) => c.getAttribute("data-key") + " " + (c.querySelector("strong") ? c.querySelector("strong").textContent : ""));

test("moving an item up from shelf 3 into shelf 2 keeps it there after save", async (t) => {
  const s = await open(t, "ziggis", { workflow: "monthly", shelves: true });
  await typeInto(s, cards(s).find((c) => c.getAttribute("data-key").endsWith("|c")).querySelector('[data-field="c"]'), ["4"]);
  pick(s, "FLOOR");
  await typeInto(s, cards(s).find((c) => c.getAttribute("data-key") === "FLOOR|c").querySelector('[data-field="e"]'), [".", "5"]);
  pick(s, "001");
  s.host.querySelector(".inv-edit-open").click();
  assert.deepEqual(editNames(s), ["Sample A", "Sample B", "Sample C", "Sample D"]);
  const row = (name) => Array.from(s.host.querySelectorAll(".inv-edit-row")).find((r) => r.querySelector("strong").textContent === name);
  row("Sample C").querySelector('[data-move="up"]').click();
  assert.deepEqual(editNames(s), ["Sample A", "Sample C", "Sample B", "Sample D"]);
  s.host.querySelector(".inv-save-edit").click();
  await settle();
  const loc = Object.fromEntries(s.catalog.monthly.map((i) => [i.id, i.location]));
  assert.equal(String(loc.c).slice(0, 2), "12", JSON.stringify(loc));
  const order = cards(s).map((c) => c.getAttribute("data-key").split("|")[1]);
  assert.deepEqual(order, ["a", "c", "b", "d"], JSON.stringify(loc) + " " + countNames(s).join(" | "));
  assert.deepEqual(s.counts.c, { c: 4, e: 0.5 });
});

test("moving an item to the very top takes the shelf of the item below it", async (t) => {
  const s = await open(t, "ziggis", { workflow: "monthly", shelves: true });
  s.host.querySelector(".inv-edit-open").click();
  const row = (name) => Array.from(s.host.querySelectorAll(".inv-edit-row")).find((r) => r.querySelector("strong").textContent === name);
  row("Sample C").querySelector('[data-move="up"]').click();
  row("Sample C").querySelector('[data-move="up"]').click();
  assert.deepEqual(editNames(s), ["Sample C", "Sample A", "Sample B", "Sample D"]);
  s.host.querySelector(".inv-save-edit").click();
  await settle();
  const loc = Object.fromEntries(s.catalog.monthly.map((i) => [i.id, i.location]));
  const order = cards(s).map((c) => c.getAttribute("data-key").split("|")[1]);
  assert.deepEqual(order, ["c", "a", "b", "d"], JSON.stringify(loc));
  assert.equal(String(loc.c).slice(0, 2), "12", JSON.stringify(loc));
});

test("changing an item shelf does not clear its Storage or On Floor count", async (t) => {
  const s = await open(t, "ziggis", { workflow: "monthly", shelves: true });
  await typeInto(s, cards(s).find((c) => c.getAttribute("data-key").endsWith("|c")).querySelector('[data-field="c"]'), ["3"]);
  pick(s, "FLOOR");
  await typeInto(s, cards(s).find((c) => c.getAttribute("data-key") === "FLOOR|c").querySelector('[data-field="e"]'), ["2"]);
  pick(s, "001");
  s.host.querySelector(".inv-edit-open").click();
  const shelf = Array.from(s.host.querySelectorAll(".inv-edit-row")).find((r) => r.querySelector("strong").textContent === "Sample C");
  const inputs = Array.from(shelf.querySelectorAll("select"));
  const shelfInput = inputs.find((n) => (n.getAttribute("aria-label") || "").toLowerCase().includes("shelf"));
  assert.ok(shelfInput, inputs.map((n) => n.getAttribute("aria-label")).join(","));
  shelfInput.value = "2";
  shelfInput.dispatchEvent({ type: "input", target: shelfInput });
  s.host.querySelector(".inv-save-edit").click();
  await settle();
  assert.deepEqual(s.counts.c, { c: 3, e: 2 });
  pick(s, "FLOOR");
  const floor = cards(s).find((c) => c.getAttribute("data-key") === "FLOOR|c");
  const shown = floor.querySelector(".inv-qty-value");
  assert.equal(shown.textContent, "2");
});
