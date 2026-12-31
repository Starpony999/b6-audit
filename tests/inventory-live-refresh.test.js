// Background refresh of open counts. All people, items, and counts are made up.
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
  const session = { id: "fake-session", store, mode: opts.mode || "inventory", workflow: "dry", status: "draft", revision: 1 };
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
      reply = { ok: true, store, catalog: sampleCatalog(store), settings: {}, feed: {}, drafts: {}, monthlyHistory: [] };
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

for (const brand of ["pizza", "ziggis"]) {
  test(brand + ": reads every 10 seconds, keeps focus and rows, and shows a brief hint", async (t) => {
    const s = await open(t, brand);
    const first = s.card(s.first);
    const second = s.card(s.second);
    assert.ok(first && second, s.host.textContent);
    const box = first.querySelector(".inv-qty-box");
    box.focus();
    s.win.scrollY = 240;

    await s.advance(9500);
    assert.equal(s.reads(), 0);
    s.remote(s.second, 4);
    await s.advance(500);
    assert.equal(s.reads(), 1);
    assert.equal(s.value(s.second), "4");
    assert.equal(s.card(s.first), first);
    assert.equal(s.card(s.second), second);
    assert.equal(s.doc.activeElement, box);
    assert.equal(s.win.scrollY, 240);
    assert.equal(second.classList.contains("inv-remote-updated"), true);
    assert.equal(second.querySelector(".inv-remote-hint").textContent, "Updated");
    assert.equal(first.classList.contains("inv-remote-updated"), false);

    await s.advance(4000);
    assert.equal(second.classList.contains("inv-remote-updated"), false);
    assert.equal(second.querySelector(".inv-remote-hint"), null);
    await s.advance(6000);
    assert.equal(s.reads(), 2);
    assert.equal(second.querySelector(".inv-remote-hint"), null, "unchanged values get no new hint");
  });

  test(brand + ": Focus view keeps showing the same item", async (t) => {
    const s = await open(t, brand, { focus: true });
    const card = s.card(s.first);
    assert.ok(card, s.host.textContent);
    s.remote(s.first, 7);
    await s.advance(10000);
    assert.equal(s.card(s.first), card);
    assert.equal(s.value(s.first), "7");
    assert.equal(card.querySelector(".inv-remote-hint").textContent, "Updated");

    // Moving on must not send the old Focus value back over the other person's count.
    const next = s.all().find((n) => n.classList.contains("inv-next-item"));
    next.click();
    await s.advance(2000);
    assert.equal(s.counts[s.first].c, 7);
  });

  test(brand + ": skips while typing or editing", async (t) => {
    const s = await open(t, brand);
    await s.advance(8000);
    const edit = s.all().find((n) => n.classList.contains("inv-edit-open"));
    edit.click();
    assert.ok(s.host.querySelector(".inv-editing"));
    await s.advance(2000);
    assert.equal(s.reads(), 0, "edit mode is open");
    const cancel = s.all().find((n) => n.tagName === "BUTTON" && n.textContent === "Cancel");
    cancel.click();

    await s.advance(8000);
    // Pressing a keypad key counts as typing even before anything else happens.
    const key = s.host.querySelector(".inv-keypad").querySelector(".inv-key");
    key.dispatchEvent({ type: "pointerdown" });
    s.doc.dispatchEvent({ type: "keydown", key: "3", target: s.doc.body, defaultPrevented: true, preventDefault() {} });
    // The background tracker sees events that reach the document.
    s.doc._listeners.pointerdown.forEach((fn) => fn({ type: "pointerdown", target: key }));
    await s.advance(2000);
    assert.equal(s.reads(), 0);
    s.doc._listeners.pointerup.forEach((fn) => fn({ type: "pointerup", target: key }));

    const saveCalls = s.calls.filter((a) => a.indexOf("save") === 0).length;
    await s.advance(10000);
    assert.equal(s.reads(), 1);
    assert.equal(s.calls.filter((a) => a.indexOf("save") === 0).length, saveCalls);
  });

  test(brand + ": skips pending saves, failed saves, and reads still running", async (t) => {
    const s = await open(t, brand);
    await s.advance(9000);
    const save = deferred();
    s.holdSave = save.promise;
    const card = s.card(s.first);
    card.querySelector(".inv-qty-box").click();
    const one = s.all().find((n) => n.classList.contains("inv-key") && n.textContent === "1");
    one.click();
    await s.advance(1000);
    assert.equal(s.reads(), 0, "local change is waiting to be sent");

    await s.advance(10000);
    assert.equal(s.calls.some((a) => a === "saveInventoryDraft" || a === "saveZiggisDraft"), true);
    assert.equal(s.reads(), 0, "save is running");
    s.holdSave = null;
    save.resolve();
    await settle();

    const read = deferred();
    s.holdRead = read.promise;
    await s.advance(10000);
    assert.equal(s.reads(), 1);
    await s.advance(10000);
    assert.equal(s.reads(), 1, "no second read while the first is running");
    s.holdRead = null;
    read.resolve();
    await settle();

    s.failSave = true;
    const two = s.all().find((n) => n.classList.contains("inv-key") && n.textContent === "2");
    two.click();
    await s.advance(30000);
    assert.equal(s.reads(), 1, "unsent change stays and refresh waits");
    assert.equal(s.value(s.first), "12");
  });

  test(brand + ": an answer arriving after the person typed does not replace their entry", async (t) => {
    const s = await open(t, brand);
    const read = deferred();
    s.holdRead = read.promise;
    await s.advance(10000);
    const five = s.all().find((n) => n.classList.contains("inv-key") && n.textContent === "5");
    five.click();
    await s.advance(1500); // the entry is saved before the old read returns
    s.holdRead = null;
    s.remote(s.second, 3);
    read.resolve();
    await settle();
    assert.equal(s.value(s.first), "5");
    await s.advance(10000);
    assert.equal(s.value(s.first), "5");
    assert.equal(s.value(s.second), "3");
  });

  test(brand + ": failures are quiet and the next tick tries again", async (t) => {
    const s = await open(t, brand);
    s.failRead = true;
    await s.advance(10000);
    assert.equal(s.reads(), 1);
    assert.equal(s.all().some((n) => n.classList.contains("inv-notice-error")), false);
    s.failRead = false;
    s.remote(s.second, 8);
    await s.advance(10000);
    assert.equal(s.reads(), 2);
    assert.equal(s.value(s.second), "8");
  });

  test(brand + ": pauses when hidden and refreshes immediately when visible", async (t) => {
    const s = await open(t, brand);
    await s.visible(false);
    await s.advance(30000);
    assert.equal(s.reads(), 0);
    s.remote(s.second, 6);
    await s.visible(true);
    assert.equal(s.reads(), 1);
    assert.equal(s.value(s.second), "6");
    await s.advance(10000);
    assert.equal(s.reads(), 2);
  });

  test(brand + ": stops when the count is left, closed, or submitted", async (t) => {
    const s = await open(t, brand);
    s.render("home");
    await settle();
    await s.advance(20000);
    assert.equal(s.reads(), 0);
    assert.equal((s.doc._listeners.pointerdown || []).length, 0);

    s.render("count");
    await settle();
    assert.equal(s.reads(), 1, "coming back reads the count right away");
    pauseInventoryRefresh();
    await s.advance(20000);
    assert.equal(s.reads(), 1);

    s.render("review");
    await settle();
    await s.advance(6000);
    const submit = s.host.querySelector(".inv-submit");
    assert.ok(submit, s.host.textContent);
    submit.click();
    await settle();
    assert.equal(s.session.status, "submitted", s.host.textContent);
    const before = s.reads(); // opening the submitted record reads it once
    await s.advance(20000);
    assert.equal(s.reads(), before);
    assert.equal(s.listeners(), 0);
  });

  for (const status of ["submitted", "discarded"]) {
    test(brand + ": shows the existing closed message when someone else " + (status === "submitted" ? "submits" : "discards") + " the count", async (t) => {
      const s = await open(t, brand);
      s.session.status = status;
      await s.advance(10000);
      assert.match(s.host.textContent, status === "submitted" ? /already submitted/ : /thrown away/);
      assert.equal(s.host.querySelector(".inv-list"), null);
      await s.advance(30000);
      assert.equal(s.reads(), 1);
      assert.equal(s.listeners(), 0);
    });
  }

  test(brand + ": review updates orders and keeps its search and scroll position", async (t) => {
    const s = await open(t, brand, { view: "review", mode: "both" });
    let search = s.all().find((n) => n.tagName === "INPUT" && n.getAttribute("type") === "search");
    assert.ok(search, s.host.textContent);
    const showAll = s.all().filter((n) => n.classList.contains("inv-filter"))[1];
    showAll.click();
    s.win.scrollY = 120;

    search.focus();
    await s.advance(10000);
    assert.equal(s.reads(), 0, "a focused edit box skips the refresh");
    s.doc.activeElement = null;

    search.value = brand === "ziggis" ? "Syrup" : "Napkins";
    search.dispatchEvent(new Event("input"));
    s.remote(s.first, 1);
    await s.advance(10000);
    assert.equal(s.reads(), 1);
    search = s.all().find((n) => n.tagName === "INPUT" && n.getAttribute("type") === "search");
    assert.equal(search.value, brand === "ziggis" ? "Syrup" : "Napkins");
    assert.equal(s.win.scrollY, 120);
    const lines = s.all().filter((n) => n.classList.contains("inv-line"));
    assert.equal(lines.length, 1);
    assert.ok(lines[0].querySelector(".inv-remote-hint"));
  });
}

test("remote values merge under local unsent changes using the existing overlay", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1000 });
  const events = [];
  const saver = createDraftSaver({
    storage: storage(), session: { id: "fake", revision: 1 }, user: { email: "manager@example.com" },
    counts: { a: { c: 1, e: null }, b: { c: 1, e: null } }, orders: { a: 1 },
    send: async () => ({ session: { revision: 10 } }),
    onRemote: (changes) => events.push(changes),
  });
  t.after(() => saver.stop());
  saver.setCount("a", { c: 9, e: null });
  saver.setCount("b", { c: null, e: null });
  saver.setOrder("a", 5);
  saver.setOrder("remove", null);
  saver.mergeRemote({
    session: { id: "fake", revision: 2 },
    counts: { a: { c: 2, e: null }, b: { c: 3, e: null }, c: { c: 4, e: null } },
    orders: { a: 2, remove: 7, other: 3 },
  });
  assert.deepEqual(saver.counts, { a: { c: 9, e: null }, c: { c: 4, e: null } });
  assert.deepEqual(saver.orders, { a: 5, other: 3 });
  assert.deepEqual(events[0].counts, ["c"]);
  assert.deepEqual(saver.pending().counts.a, { c: 9, e: null });
});
