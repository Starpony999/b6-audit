// Inventory / Order screens: pick a store, count area by area, review the
// truck order, submit, and look back at past ones.

import { api, apiBusy } from "./api.js";
import { hasCapabilityAtStore, storeChoiceLabel, STORE_CHOICES } from "./roles.js";
import { formatChicagoWhen } from "./dates.js";
import { readScreenCache, writeScreenCache, skeletonHtml } from "./screen-cache.js";
import {
  INVENTORY_MODES, RANCH_INVENTORY_STORES, areaProgress, caseCount, countSheetCsv, csvName, isEntered, itemKey,
  martinItem, martinOrderCsv, modeLabel, money, nextUncounted, orderLines, orderTotals, readCatalogFile, blankCountItems,
  readTypedQty, requiredItems, shortQty,
} from "./inventory-math.js";
import { createDraftSaver } from "./inventory-draft.js";
import * as ZS from "./ziggis-inventory-math.js";
import { ENTRY_QUIET_MS, HINT_MS } from "./inventory-refresh.js";
import { inventoryStoreConfig } from "./inventory-stores.js";
import { createInventoryLoader, lastLoadedText } from "./inventory-load.js";
import { renderZiggisInventory, resetZiggisInventory } from "./ziggis-inventory-app.js";
import {
  keypadPress, keypadValue, nextListStop, nextFocusStop, previousFocusStop, readCountLayout, writeCountLayout,
} from "./inventory-count-mode.js";

const STORE_KEY = "b6inventory.store";

let host = null;
let ctx = null;
let route = null;
let visit = 0;
let current = null; // the open count: { session, areas, items, required, area, saver }
let reviewShowAll = false;

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  Object.keys(attrs || {}).forEach((name) => {
    const value = attrs[name];
    if (value === null || value === undefined || value === false) return;
    if (name === "text") node.textContent = value;
    else if (name.slice(0, 2) === "on") node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value === true ? "" : value);
  });
  (children || []).forEach((child) => { if (child) node.append(child); });
  return node;
}

function button(label, onclick, className, attrs) {
  return el("button", Object.assign({ type: "button", class: className || null, text: label, onclick }, attrs || {}));
}

function rememberedStore() {
  try { return localStorage.getItem(STORE_KEY) || ""; } catch (err) { return ""; }
}

function rememberStore(code) {
  try { localStorage.setItem(STORE_KEY, code); } catch (err) {}
}

function readOnly() {
  return !!(ctx && ctx.viewingAs);
}

export function inventoryStoresFor(user) {
  return STORE_CHOICES.filter((store) => hasCapabilityAtStore(user, store.code, "inventory"));
}

// One store opens straight away. With several, the address wins, then the last one used here.
export function pickInventoryStore(user, asked, remembered) {
  const codes = inventoryStoresFor(user).map((store) => store.code);
  if (asked) return codes.indexOf(asked) !== -1 ? asked : "";
  if (codes.length === 1) return codes[0];
  return codes.indexOf(remembered) !== -1 ? remembered : "";
}

function go(view, extra, opts) {
  ctx.go(Object.assign({ name: "inventory", store: route.store, inventoryView: view }, extra || {}), opts);
}

function notice(text, kind) {
  return el("p", { class: "inv-notice" + (kind ? " inv-notice-" + kind : ""), role: kind === "error" ? "alert" : "status", text });
}

function pageTop(title, back) {
  return el("div", { class: "inv-top" }, [
    back ? button("← " + back.label, back.run, "secondary inv-back") : null,
    el("h1", { text: title }),
  ]);
}

function paint(nodes) {
  const previousSearch = host.querySelector && host.querySelector(".inv-count-search");
  if (previousSearch && previousSearch.dispose) previousSearch.dispose();
  host.textContent = "";
  host.append(el("div", { class: "inv" }, nodes));
}

function paintError(title, err, back) {
  paint([pageTop(title, back), notice(err && err.message ? err.message : "That did not load.", "error"),
    button("Try again", () => renderInventory(host, route, ctx))]);
}

// ---- entry ----------------------------------------------------------------

export function renderInventory(target, nextRoute, context) {
  pauseInventoryRefresh();
  host = target;
  ctx = context;
  route = Object.assign({}, nextRoute);
  visit += 1;
  const mine = visit;
  const stores = inventoryStoresFor(ctx.user);
  if (!stores.length) {
    paint([pageTop("Inventory / Order"), notice("Your account does not have Inventory / Order.", "error")]);
    return;
  }
  const store = pickInventoryStore(ctx.user, route.store, rememberedStore());
  route.store = store;
  if (!store) {
    paint([pageTop("Inventory / Order"), storePicker(stores, ""), notice("Pick a store to start.")]);
    return;
  }
  rememberStore(store);
  const config = inventoryStoreConfig(store);
  if (config && config.family === "ziggis") {
    if (current && !current.custom) { current.saver.flush(); current.saver.stop(); current = null; }
    renderZiggisInventory(ziggisBridge(stores, mine));
    return;
  }
  if (current && current.custom) { current.saver.flush(); current.saver.stop(); current = null; }
  if (RANCH_INVENTORY_STORES.indexOf(store) === -1) {
    paint([
      pageTop("Inventory / Order"), storePicker(stores, store),
      el("div", { class: "card inv-soon" }, [
        el("strong", { text: "Ziggi's Inventory & Ordering is coming soon" }),
        el("p", { class: "muted", text: "Pizza Ranch stores can use it now. Ziggi's stores will open here when theirs is ready." }),
      ]),
    ]);
    return;
  }
  if (route.inventoryView === "count" || route.inventoryView === "review") openDraft(mine);
  else if (route.inventoryView === "history") openHistory(mine);
  else if (route.inventoryView === "record") openRecord(mine);
  else openHome(mine, stores);
}

// What the Ziggi's screens borrow from the shared counting screen.
function ziggisBridge(stores, mine) {
  return {
    host, ctx, route, stores, el, button, notice, pageTop, paint, paintError, go, readOnly, storePicker,
    alive: () => mine === visit,
    loadBar: (loader) => loadBar(loader),
    openCount(spec) {
      if (current && current.session.id !== spec.session.id) { current.saver.flush(); current.saver.stop(); current = null; }
      if (!current) {
        current = { session: spec.session, items: spec.items, required: spec.items, saver: spec.saver, area: "", custom: spec.custom };
        const codes = areaProgressRows(spec.items, spec.saver.counts).map((area) => area.code);
        const first = nextUncounted(spec.items, spec.saver.counts, "");
        current.area = codes.indexOf(spec.saver.lastArea) !== -1 ? spec.saver.lastArea : (first ? first.area : codes[0]);
        spec.saver.resume();
      } else {
        current.custom = spec.custom;
      }
      paintDraft();
      return current;
    },
    count: () => current,
    closeCount(forget) {
      if (!current) return;
      if (forget) current.saver.forget(); else { current.saver.flush(); current.saver.stop(); }
      current = null;
      unbindListKeys();
    },
    setItems(items) {
      if (!current) return;
      current.items = items;
      current.required = items;
      current.listDraft = null;
      if (!items.some((item) => item.area === current.area)) current.area = items[0] ? items[0].area : "";
    },
    saveLine, paintSaveStatus, showRemote, blankSummary, addDrag, moveEditRow, leaveEdit, paintCount, flashSaved,
    addEditSearch() {
      if (!current || !current.edit || !host) return;
      const root = host.querySelector(".inv");
      const bar = root && root.querySelector(".inv-edit-bar");
      if (!bar) return;
      const searchBox = countSearch(true);
      root.append(searchBox);
      bar.classList.add("has-count-search");
      bar.append(searchBox.toggle);
      searchBox.syncSearching();
    },
  };
}

function loadBar(loader) {
  const stamp = el("span", { class: "inv-loaded", role: "status", text: lastLoadedText(loader.state.data && loader.state.data.loadedAt) });
  // Quiet inline "Refresh" link: an optional exception, not a step to take first.
  const refresh = button("Refresh", async () => {
    if (refresh.disabled) return;
    refresh.disabled = true;
    refresh.textContent = "Refreshing…";
    refresh.setAttribute("aria-busy", "true");
    try { await loader.loadNow(); }
    catch (err) {
      refresh.disabled = false;
      refresh.textContent = "Refresh";
      refresh.removeAttribute("aria-busy");
      stamp.textContent = err.message || "That did not load.";
    }
  }, "inv-load-now inv-refresh-link", { disabled: readOnly(), "aria-label": "Refresh inventory data" });
  const sep = el("span", { class: "inv-refresh-sep", "aria-hidden": "true", text: "·" });
  return el("div", { class: "inv-load-bar" }, [stamp, sep, refresh]);
}

export function resetInventory() {
  visit += 1;
  resetZiggisInventory();
  unbindListKeys();
  if (current) current.saver.stop();
  current = null;
  ctx = null;
  reviewShowAll = false;
}

function storePicker(stores, selected) {
  if (stores.length < 2) return el("p", { class: "muted inv-store-name", text: storeChoiceLabel(selected) });
  const select = el("select", { id: "invStore", onchange: () => {
    if (select.value) { rememberStore(select.value); ctx.go({ name: "inventory", store: select.value }); }
  } });
  if (!selected) select.append(el("option", { value: "", text: "Pick a store" }));
  stores.forEach((store) => select.append(el("option", { value: store.code, text: store.label })));
  select.value = selected;
  return el("div", { class: "inv-store" }, [el("label", { for: "invStore", text: "Store" }), select]);
}

function tabs(active) {
  const tab = (id, label, view) => button(label, () => go(view), "inv-tab", { "aria-current": active === id ? "page" : null });
  return el("div", { class: "inv-tabs" }, [tab("home", "Count & order", "home"), tab("history", "History", "history")]);
}

// ---- first page -----------------------------------------------------------

async function openHome(mine, stores) {
  const store = route.store;
  const user = ctx.user;
  const loader = createInventoryLoader({
    user, store, persist: !readOnly(),
    fetchData: async (code) => {
      if (current && current.session.store === code) await current.saver.flush();
      const data = await api("getInventoryHome", { store: code });
      writeScreenCache(user, "inventory-home", data, code);
      return data;
    },
    refreshData: async (code) => {
      const data = await api("refreshInventory", { store: code });
      writeScreenCache(user, "inventory-home", data, code);
      return data;
    },
    onData: (data) => { if (mine === visit) paintHome(data, stores, loader); },
  });
  const saved = readScreenCache(user, "inventory-home", store);
  if (saved) loader.state.data = saved;
  if (!loader.state.data) {
    paint([pageTop("Inventory / Order"), storePicker(stores, store), tabs("home")]);
    host.firstChild.insertAdjacentHTML("beforeend", skeletonHtml("Loading…", 3));
  }
  try {
    await loader.open();
  } catch (err) {
    if (mine === visit) paintError("Inventory / Order", err);
  }
}

function paintHome(data, stores, loader) {
  const store = route.store;
  const status = el("div", { "aria-live": "polite" });
  const parts = [pageTop("Inventory / Order"), storePicker(stores, store), loader ? loadBar(loader) : null, tabs("home")];
  const draft = data.draft;
  const start = async (mode, node) => {
    node.disabled = true;
    status.textContent = "";
    try {
      const made = await api("saveInventoryDraft", { store, mode });
      ctx.go({ name: "inventory", store, inventoryView: "count", sessionId: made.session.id });
    } catch (err) {
      node.disabled = false;
      status.append(notice(err.message, "error"));
    }
  };
  if (draft) {
    const throwAway = button("Throw away", async () => {
      if (!window.confirm("Throw away this count? Everything entered so far will be gone.")) return;
      throwAway.disabled = true;
      try {
        await api("saveInventoryDraft", { sessionId: draft.id, discard: true });
        createDraftSaver({ session: draft, user: ctx.user }).forget();
        if (current && current.session.id === draft.id) { current.saver.stop(); current = null; }
        renderInventory(host, route, ctx);
      } catch (err) {
        throwAway.disabled = false;
        status.append(notice(err.message, "error"));
      }
    }, "secondary");
    parts.push(el("div", { class: "card inv-resume" }, [
      el("strong", { text: "In progress: " + modeLabel(draft.mode) }),
      el("p", { text: draft.counted + " of " + draft.required + " items counted" }),
      progressBar(draft.counted, draft.required),
      el("p", { class: "muted", text: "Started by " + (draft.startedByName || "someone") + ", " + formatChicagoWhen(draft.startedAt) +
        ". Last saved " + formatChicagoWhen(draft.updatedAt) + "." }),
      el("div", { class: "inv-row" }, [
        button("Resume", () => ctx.go({ name: "inventory", store, inventoryView: "count", sessionId: draft.id })),
        throwAway,
      ]),
      el("p", { class: "muted", text: "Finish this one or throw it away before starting another." }),
    ]));
  } else if (!data.itemCount) {
    parts.push(el("div", { class: "card" }, [
      el("strong", { text: "No item list yet" }),
      el("p", { class: "muted", text: data.canManage ? "Add this store's item list below to start counting." : "An Admin needs to add this store's item list before you can count." }),
    ]));
  } else {
    parts.push(el("h2", { text: "What are you doing today?" }));
    parts.push(el("div", { class: "inv-modes" }, INVENTORY_MODES.map((mode) => {
      const node = el("button", { type: "button", class: "inv-mode", disabled: readOnly(), onclick: () => start(mode.id, node) }, [
        el("span", { class: "inv-mode-name", text: mode.label }), el("span", { class: "inv-mode-detail", text: mode.detail }),
      ]);
      return node;
    })));
  }
  parts.push(status);
  const settings = data.settings || {};
  const schedule = el("div", { class: "card" }, [el("strong", { text: "Schedule" }),
    el("p", { class: "inv-note", text: "Inventory: " + (settings.inventoryNote || "Not set") }),
    el("p", { class: "inv-note", text: "Truck order: " + (settings.orderNote || "Not set") })]);
  parts.push(schedule);
  if (data.canManage && !readOnly()) {
    schedule.append(button("Edit schedule", () => editSchedule(schedule, settings), "secondary"));
    parts.push(catalogCard(data));
  }
  paint(parts);
}

function editSchedule(card, settings) {
  card.textContent = "";
  const field = (id, label, value) => {
    const input = el("input", { id, type: "text", maxlength: "200", value: value || "" });
    return { input, node: el("div", { class: "field" }, [el("label", { for: id, text: label }), input]) };
  };
  const count = field("invNoteCount", "Inventory", settings.inventoryNote);
  const order = field("invNoteOrder", "Truck order", settings.orderNote);
  const save = button("Save", async () => {
    save.disabled = true;
    try {
      await api("saveInventorySettings", { store: route.store, inventoryNote: count.input.value, orderNote: order.input.value });
      renderInventory(host, route, ctx);
    } catch (err) {
      save.disabled = false;
      card.append(notice(err.message, "error"));
    }
  });
  card.append(el("strong", { text: "Schedule" }), count.node, order.node,
    el("div", { class: "inv-row" }, [save, button("Cancel", () => renderInventory(host, route, ctx), "secondary")]));
  count.input.focus();
}

function catalogCard(data) {
  const status = el("div", { "aria-live": "polite" });
  const input = el("input", { id: "invCatalogFile", type: "file", accept: ".json,application/json", onchange: async () => {
    status.textContent = "";
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      const found = readCatalogFile(await file.text(), route.store);
      const load = button("Replace the item list", async () => {
        load.disabled = true;
        try {
          const done = await api("importInventoryCatalog", { store: route.store, items: found.items });
          status.textContent = "";
          status.append(notice("Loaded " + done.itemCount + " items in " + done.areaCount + " areas.", "good"));
          setTimeout(() => { if (ctx && route.inventoryView === "home") renderInventory(host, route, ctx); }, 1500);
        } catch (err) {
          load.disabled = false;
          status.append(notice(err.message, "error"));
        }
      });
      status.append(el("p", { text: file.name + ": " + found.items.length + " items in " + found.areas + " areas." }), load);
    } catch (err) {
      status.append(notice(err.message, "error"));
    }
  } });
  return el("div", { class: "card" }, [
    el("strong", { text: "Item list (Admin)" }),
    el("p", { class: "muted", text: data.itemCount ? data.itemCount + " items in " + data.areaCount + " areas. Loading a new file replaces all of them." : "Choose this store's item list file." }),
    el("label", { for: "invCatalogFile", text: "Item list file" }), input, status,
  ]);
}

function progressBar(done, total) {
  return el("progress", { class: "inv-progress", max: String(Math.max(total, 1)), value: String(done), "aria-label": done + " of " + total + " counted" });
}

// ---- open the count in progress -------------------------------------------

async function openDraft(mine) {
  const review = route.inventoryView === "review";
  const title = review ? "Review" : "Count";
  const back = { label: "Back", run: () => go("home") };
  if (current && current.session.store === route.store && (!route.sessionId || current.session.id === route.sessionId)) {
    paintDraft();
    return;
  }
  if (current) { current.saver.flush(); current.saver.stop(); current = null; }
  paint([pageTop(title, back)]);
  host.firstChild.insertAdjacentHTML("beforeend", skeletonHtml("Loading…", 4));
  try {
    let id = route.sessionId;
    if (!id) {
      const home = await api("getInventoryHome", { store: route.store });
      if (mine !== visit) return;
      if (!home.draft) { go("home", null, { replace: true }); return; }
      id = home.draft.id;
    }
    const data = await api("getInventorySession", { sessionId: id });
    if (mine !== visit) return;
    if (data.session.status === "submitted") { go("record", { sessionId: id }, { replace: true }); return; }
    const saver = createDraftSaver({
      session: data.session, user: ctx.user, counts: data.counts, orders: data.orders,
      send: readOnly() ? null : (payload, opts) => api("saveInventoryDraft", payload, opts),
      onStatus: paintSaveStatus, onRemote: showRemote,
      onClosed: paintClosed,
    });
    saver.readSession = () => api("getInventorySession", { sessionId: id }, { fresh: true, background: true });
    const required = requiredItems(data.items, data.session.mode);
    current = { session: data.session, items: data.items, required, saver, area: "" };
    const codes = areaProgressRows(required, saver.counts).map((area) => area.code);
    const last = saver.lastArea || data.session.lastArea;
    const first = nextUncounted(required, saver.counts, "");
    current.area = codes.indexOf(last) !== -1 ? last : (first ? first.area : codes[0]);
    paintDraft();
    saver.resume();
  } catch (err) {
    if (mine === visit) paintError(title, err, back);
  }
}

function paintDraft() {
  if (!current || !ctx) return;
  if (current.edit && route.inventoryView === "count") paintEdit();
  else if (route.inventoryView === "review") paintReview();
  else if (route.inventoryView === "count") paintCount();
  startInventoryRefresh();
  paintRemoteHints();
}

// ---- background refresh ---------------------------------------------------

let lastEntryAt = 0;
let pointerDownAt = 0;

function noteEntry() { lastEntryAt = Date.now(); }

function descendants(root) {
  const out = [];
  const walk = (node) => { Array.from((node && node.children) || []).forEach((child) => { out.push(child); walk(child); }); };
  walk(root);
  return out;
}

function hasAncestorClass(node, className) {
  for (let n = node; n; n = n.parentElement) {
    if (n.classList && n.classList.contains(className)) return true;
  }
  return false;
}

function viewHidden() {
  for (let n = host; n; n = n.parentElement) {
    if (n.classList && n.classList.contains("view") && !n.classList.contains("active")) return true;
  }
  return false;
}

function onEntryEvent(event) {
  if (!current || !host || restoringReview) return;
  const target = event.target;
  if (event.type === "pointerup" || event.type === "pointercancel") { pointerDownAt = 0; return; }
  if (event.type === "keydown") {
    const key = String(event.key || "");
    if (key.length === 1 || key === "Backspace" || key === "Delete" || key === "Enter") noteEntry();
    return;
  }
  if (!target || !host.contains(target)) return;
  if (event.type === "input") { noteEntry(); return; }
  if (event.type === "pointerdown" || event.type === "click") {
    if (event.type === "pointerdown") pointerDownAt = Date.now();
    if (hasAncestorClass(target, "inv-keypad") || hasAncestorClass(target, "inv-qty-box") ||
        hasAncestorClass(target, "inv-focus-box") || hasAncestorClass(target, "inv-order")) noteEntry();
  }
}

const ENTRY_EVENTS = ["keydown", "input", "pointerdown", "pointerup", "pointercancel", "click"];

function countEntryBusy() {
  if (!current || !host) return true;
  if (current.edit || openModal()) return true;
  const active = document.activeElement;
  if (active && host.contains(active)) {
    const tag = String(active.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || active.isContentEditable) return true;
  }
  const now = Date.now();
  // The number keypad is docked on the count screen by default. Treat it as
  // open for entry while it is in use, so an idle screen still gets updates.
  if (lastEntryAt && now - lastEntryAt < ENTRY_QUIET_MS) return true;
  if (pointerDownAt && now - pointerDownAt < ENTRY_QUIET_MS) return true;
  return apiBusy();
}

export function pauseInventoryRefresh() {
  if (current && current.saver && current.saver.stopRefresh) current.saver.stopRefresh();
}

function startInventoryRefresh() {
  const open = current;
  if (!open || !ctx || !open.saver.readSession || open.saver.refreshing() || viewHidden()) return;
  if (route.inventoryView !== "count" && route.inventoryView !== "review") return;
  const immediate = !!open.liveStarted;
  open.liveStarted = true;
  ENTRY_EVENTS.forEach((type) => document.addEventListener(type, onEntryEvent, true));
  open.saver.startRefresh({
    immediate,
    read: open.saver.readSession,
    discardedMessage: open.custom ? "This count was thrown away. Start a new one." : undefined,
    isOpen: () => current === open && !!ctx && !!route &&
      (route.inventoryView === "count" || route.inventoryView === "review") && !viewHidden(),
    busy: countEntryBusy,
    onStop: () => {
      ENTRY_EVENTS.forEach((type) => document.removeEventListener(type, onEntryEvent, true));
      pointerDownAt = 0;
      lastEntryAt = 0;
      clearRemoteHints(open);
    },
  });
}

function clearRemoteHints(open) {
  if (open.hintTimer) clearTimeout(open.hintTimer);
  open.hintTimer = null;
  open.hintCounts = new Set();
  open.hintOrders = new Set();
  if (host) removeRemoteHints();
}

function removeRemoteHints() {
  descendants(host).forEach((node) => {
    if (node.classList && node.classList.contains("inv-remote-updated")) node.classList.remove("inv-remote-updated");
    if (node.classList && node.classList.contains("inv-remote-hint")) node.remove();
  });
}

function paintRemoteHints() {
  if (!host) return;
  removeRemoteHints();
  if (!current) return;
  const counts = current.hintCounts || new Set();
  const orders = current.hintOrders || new Set();
  if (!counts.size && !orders.size) return;
  descendants(host).forEach((node) => {
    if (!node.classList) return;
    let changed = false;
    if (node.classList.contains("inv-item") || node.classList.contains("inv-focus-card")) {
      changed = counts.has(node.getAttribute("data-key")) || counts.has(countKeyOf(node.getAttribute("data-key")));
    } else if (node.classList.contains("inv-line") && node.getAttribute("data-item") !== null) {
      const id = node.getAttribute("data-item");
      // Pizza Ranch review groups the same item across areas.
      changed = orders.has(id) || Array.from(counts).some((key) => key.slice(key.indexOf("|") + 1) === id);
    }
    if (!changed) return;
    node.classList.add("inv-remote-updated");
    const heading = descendants(node).find((child) => child.tagName === "H2" || child.tagName === "H3");
    (heading || node).append(el("span", { class: "inv-remote-hint", text: "Updated" }));
  });
}

function rememberRemoteHints(changes) {
  if (!current || !changes) return;
  const counts = changes.counts || [];
  const orders = changes.orders || [];
  if (!counts.length && !orders.length) return;
  const open = current;
  if (!open.hintCounts) open.hintCounts = new Set();
  if (!open.hintOrders) open.hintOrders = new Set();
  counts.forEach((key) => open.hintCounts.add(key));
  orders.forEach((key) => open.hintOrders.add(String(key).replace(/^(s|p):/, "")));
  clearTimeout(open.hintTimer);
  open.hintTimer = setTimeout(() => {
    open.hintTimer = null;
    open.hintCounts = new Set();
    open.hintOrders = new Set();
    if (current === open) paintRemoteHints();
  }, HINT_MS);
}

function showCountRemoteInPlace(changes) {
  const counts = changes && changes.counts ? changes.counts : null;
  const show = (v) => (v === null || v === undefined ? "" : String(v));
  if (layout() === "focus" && host.querySelector(".inv-focus")) {
    if (current.focusRemote) current.focusRemote(counts);
    refreshLocationNotes();
    updateProgress();
    return;
  }
  if (current.listDraft && (!counts || counts.indexOf(current.listDraft.key) !== -1)) {
    current.listDraft = null;
    current.listReplace = true;
  }
  const items = new Map(current.required.map((item) => [itemKey(item), item]));
  Array.from(host.querySelectorAll(".inv-list .inv-item")).forEach((card) => {
    const key = card.getAttribute("data-key");
    if (!items.has(key)) return;
    const entry = countOf(key);
    const draft = current.listDraft && current.listDraft.key === key ? current.listDraft : null;
    card.classList.toggle("is-counted", rowCounted(items.get(key), current.saver.counts));
    Array.from(card.querySelectorAll(".inv-qty-box")).forEach((box) => {
      const field = box.dataset.field;
      const value = draft ? draft[field] : show(entry[field]);
      const node = box.querySelector(".inv-qty-value");
      if (node && node.textContent !== value) node.textContent = value;
    });
    const totalNode = card.querySelector(".zig-split-total");
    if (totalNode) {
      const shown = splitTotalText(items.get(key), key);
      totalNode.textContent = shown;
      totalNode.hidden = !shown;
    }
  });
  refreshLocationNotes();
  updateProgress();
}

function refreshReviewKeepingPlace() {
  const active = document.activeElement;
  const focused = active && host.contains(active) ? active : null;
  const x = typeof window !== "undefined" ? window.scrollX || 0 : 0;
  const y = typeof window !== "undefined" ? window.scrollY || 0 : 0;
  const before = descendants(host);
  const isSearch = (n) => n.tagName === "INPUT" && (n.getAttribute("type") === "search" || n.type === "search");
  const oldSearch = before.find(isSearch);
  const searchText = oldSearch ? oldSearch.value : "";
  const filtersBefore = before.filter((n) => n.classList.contains("inv-filter"));
  const filterAt = filtersBefore.findIndex((n) => n.getAttribute("aria-pressed") === "true");
  const detailsBefore = before.filter((n) => n.tagName === "DETAILS").map((n) => ({ key: n.className, open: !!n.open }));
  const scrolls = before.filter((n) => n.scrollTop || n.scrollLeft).map((n) => ({ index: before.indexOf(n), tag: n.tagName, top: n.scrollTop, left: n.scrollLeft }));
  const focusables = (nodes) => nodes.filter((n) => ["BUTTON", "INPUT", "SELECT", "TEXTAREA", "SUMMARY", "A"].indexOf(n.tagName) !== -1);
  const oldFocusables = focusables(before);
  const focusIndex = focused ? oldFocusables.indexOf(focused) : -1;
  const errors = before.filter((n) => n.classList.contains("inv-notice-error")).map((n) => n.textContent);

  paintDraft();

  let after = descendants(host);
  const filtersAfter = after.filter((n) => n.classList.contains("inv-filter"));
  if (filterAt !== -1 && filtersAfter[filterAt] && filtersAfter[filterAt].getAttribute("aria-pressed") !== "true") {
    filtersAfter[filterAt].click();
  }
  const newSearch = descendants(host).find(isSearch);
  if (newSearch && searchText) {
    newSearch.value = searchText;
    restoringReview = true;
    try { newSearch.dispatchEvent(new Event("input", { bubbles: true })); }
    finally { restoringReview = false; }
  }
  if (errors.length) {
    const statusNodes = descendants(host);
    const submit = statusNodes.find((n) => n.classList.contains("inv-submit"));
    const previous = submit && submit.parentElement ? submit.parentElement.children[submit.parentElement.children.indexOf(submit) - 1] : null;
    if (previous && previous.getAttribute("aria-live") && !previous.textContent) {
      errors.forEach((message) => previous.append(notice(message, "error")));
    }
  }
  after = descendants(host);
  const detailsAfter = after.filter((n) => n.tagName === "DETAILS");
  detailsBefore.forEach((old, i) => {
    if (detailsAfter[i] && detailsAfter[i].className === old.key) detailsAfter[i].open = old.open;
  });
  scrolls.forEach((old) => {
    const n = after[old.index];
    if (n && n.tagName === old.tag) { n.scrollTop = old.top; n.scrollLeft = old.left; }
  });
  if (focused) {
    const nextFocusables = focusables(after);
    let target = null;
    if (focused.id) target = after.find((n) => n.id === focused.id) || null;
    else if (focused.getAttribute("aria-label")) target = nextFocusables.find((n) => n.tagName === focused.tagName && n.getAttribute("aria-label") === focused.getAttribute("aria-label")) || null;
    if (!target) {
      const candidates = oldFocusables.filter((n) => n.tagName === focused.tagName && n.textContent === focused.textContent);
      const at = candidates.indexOf(focused);
      if (at !== -1 && focused.textContent) {
        target = nextFocusables.filter((n) => n.tagName === focused.tagName && n.textContent === focused.textContent)[at] || null;
      }
    }
    if (!target && focusIndex !== -1) target = nextFocusables[focusIndex] || null;
    if (target && target.focus) target.focus({ preventScroll: true });
  }
  if (typeof window !== "undefined" && window.scrollTo) window.scrollTo(x, y);
}

let restoringReview = false;

// Someone else counted something. Leave the box being typed in alone.
function showRemote(changes) {
  if (!current || !ctx) return;
  rememberRemoteHints(changes);
  try {
    if (current.custom && current.custom.remoteChanged) current.custom.remoteChanged(changes);
    if (changes && changes.background) {
      if (current.edit && route.inventoryView === "count") return;
      if (route.inventoryView === "count" && (host.querySelector(".inv-list") || host.querySelector(".inv-focus"))) {
        showCountRemoteInPlace(changes);
      } else if (route.inventoryView === "review") {
        refreshReviewKeepingPlace();
      }
      return;
    }
    if (route.inventoryView === "count" && !current.edit && layout() === "focus" && host.querySelector(".inv-focus") && changes) {
      showCountRemoteInPlace(changes);
      return;
    }
    showSavedRemote();
  } finally {
    paintRemoteHints();
  }
}

function showSavedRemote() {
  const active = document.activeElement;
  if (route.inventoryView === "count" && !current.edit && layout() !== "focus" && host.querySelector(".inv-list")) {
    current.listDraft = null;
    current.required.forEach((item) => {
      const card = host.querySelector('.inv-item[data-key="' + itemKey(item) + '"]');
      if (card) card.replaceWith(countCard(item));
    });
    fitAllAlsoIn();
    markActiveRow();
    updateProgress();
    return;
  }
  if (!host.contains(active) || active.tagName !== "INPUT") paintDraft();
}

function paintClosed(err) {
  const wasOpen = current && ctx && (route.inventoryView === "count" || route.inventoryView === "review");
  const id = current && current.session.id;
  if (current) current.saver.stop();
  current = null;
  unbindListKeys();
  if (!wasOpen) return;
  const actions = [button("Back to Inventory / Order", () => go("home"))];
  if (err.code === "already-submitted") actions.unshift(button("See what was submitted", () => go("record", { sessionId: id })));
  paint([pageTop("Count"), notice(err.message, "error"), el("div", { class: "inv-row" }, actions)]);
}

function saveText(status) {
  if (readOnly()) return "Preview only. Nothing you type is saved.";
  if (status === "saving") return "Saving…";
  if (status === "waiting") return "Kept on this device. Will save when the connection is back.";
  return "Saved";
}

function paintSaveStatus(status) {
  const node = document.getElementById("invSave");
  if (!node) return;
  node.textContent = saveText(status);
  node.classList.toggle("is-waiting", status === "waiting");
}

function saveLine() {
  return el("p", { id: "invSave", class: "inv-save" + (current.saver.status === "waiting" ? " is-waiting" : ""), role: "status", text: saveText(current.saver.status) });
}

// ---- count, one area at a time, in List or Focus --------------------------

function splits(item) {
  if (item && item.storageOnly) return false;
  if (item && item.floorOnly) return true;
  if (item.fields) return item.fields.length > 1;
  return caseCount(item.packSize) > 1;
}

function layout() {
  return current.layout || "list";
}

// Monthly Inventory keeps Storage in c and On Floor in e of the same item.
// A floor row shows only e, read and written through the item's storage key,
// which follows the item id when its shelf or area changes.
function countKeyOf(key) {
  if (!current || !current.required) return key;
  const item = current.required.find((entry) => itemKey(entry) === key);
  if (!item || !item.floorOnly) return key;
  const base = current.required.find((entry) => !entry.floorOnly && !entry.extraLoc && entry.itemNo === item.itemNo);
  return base ? itemKey(base) : key;
}

function sameAmount(a, b) {
  if (missingCount(a) || missingCount(b)) return missingCount(a) && missingCount(b);
  return Number(a) === Number(b);
}

function storedCountOf(key) {
  return current.saver.counts[countKeyOf(key)] || {};
}

// Monthly Inventory items counted in two units show their raw cases and
// smaller units. c and e stay the same counts in cases.
function splitSideOf(item) {
  if (!item || !item.caseSplit) return "";
  return item.floorOnly ? "floor" : item.storageOnly ? "storage" : "";
}


// Default counts: a blank entry shows the saved default, styled as a default.
// The draft keeps the blank, so clearing a typed value shows the default again.
function defaultFor(item, boxId) {
  if (!item || !item.countDefaults) return null;
  const d = item.countDefaults[boxId || ""];
  return d && typeof d === "object" ? d : null;
}

function defaultShown(item, d, side) {
  if (!d) return null;
  if (side) {
    const part = {};
    if (d.c !== undefined) part.c = d.c;
    if (d.sc !== undefined) part.sc = d.sc;
    if (d.sp !== undefined) part.sp = d.sp;
    const boxes = ZS.splitBoxes(part, "storage", item.caseSplit);
    return { a: boxes.cases, b: boxes.parts };
  }
  if (d.c !== undefined && d.c !== null) return { a: d.c, b: null };
  if (d.sc !== undefined || d.sp !== undefined) return { a: d.sc ?? null, b: d.sp ?? null };
  return null;
}

function sideBlank(entry, side) {
  if (side === "floor") return missingCount(entry.e) && missingCount(entry.fc) && missingCount(entry.fp);
  return missingCount(entry.c) && missingCount(entry.sc) && missingCount(entry.sp);
}

// Fields that are showing a default rather than a typed value.
function defaultFields(key) {
  const item = current && current.required ? current.required.find((row) => itemKey(row) === key) : null;
  const out = {};
  if (!item || !item.countDefaults) return out;
  const entry = storedCountOf(key);
  const side = splitSideOf(item);
  if (countBoxFields(item)) {
    const map = boxMapOf(entry, item);
    item.countBoxes.forEach((box) => {
      const part = map[box.id] && typeof map[box.id] === "object" ? map[box.id] : {};
      if (!missingCount(part.c) || !missingCount(part.sc) || !missingCount(part.sp)) return;
      if (!defaultShown(item, defaultFor(item, box.id), side)) return;
      out["bx~" + box.id] = true;
      if (side) out["bx~" + box.id + "~p"] = true;
    });
    return out;
  }
  const d = defaultShown(item, defaultFor(item, ""), side);
  if (!d) return out;
  if (item.floorOnly) {
    if (!sideBlank(entry, "floor")) return out;
    out.e = true;
    if (side) out.fp = true;
    return out;
  }
  if (!sideBlank(entry, "storage")) return out;
  out.c = true;
  if (side) out.sp = true;
  return out;
}

function applyDefaults(shown, key) {
  const item = current && current.required ? current.required.find((row) => itemKey(row) === key) : null;
  if (!item || !item.countDefaults) return shown;
  const entry = storedCountOf(key);
  const side = splitSideOf(item);
  const out = Object.assign({}, shown);
  if (countBoxFields(item)) {
    const map = boxMapOf(entry, item);
    item.countBoxes.forEach((box) => {
      const part = map[box.id] && typeof map[box.id] === "object" ? map[box.id] : {};
      if (!missingCount(part.c) || !missingCount(part.sc) || !missingCount(part.sp)) return;
      const d = defaultShown(item, defaultFor(item, box.id), side);
      if (!d) return;
      out["bx~" + box.id] = d.a;
      if (side) out["bx~" + box.id + "~p"] = d.b;
    });
    return out;
  }
  const d = defaultShown(item, defaultFor(item, ""), side);
  if (!d) return out;
  if (item.floorOnly) {
    if (!sideBlank(entry, "floor")) return out;
    if (side) { out.e = d.a; out.fp = d.b; }
    else out.e = d.a;
    return out;
  }
  if (!sideBlank(entry, "storage")) return out;
  if (side) { out.c = d.a; out.sp = d.b; }
  else out.c = d.a;
  return out;
}

function paintDefaultMarks() {
  if (!host || !current) return;
  host.querySelectorAll(".inv-qty-box[data-field], .inv-focus-box[data-field]").forEach((box) => {
    const card = box.closest("[data-key]");
    if (!card) return;
    const key = card.getAttribute("data-key");
    const marks = defaultFields(key);
    const on = !!marks[box.dataset.field];
    box.classList.toggle("is-default", on);
    const wrap = box.parentElement;
    let tag = wrap && wrap.querySelector(":scope > .zig-default-tag");
    if (on && wrap && !tag) {
      tag = el("span", { class: "zig-default-tag", text: "default" });
      wrap.append(tag);
    }
    if (tag) tag.hidden = !on;
  });
}

function countOf(key) {
  const entry = storedCountOf(key);
  const item = current && current.required ? current.required.find((row) => itemKey(row) === key) : null;
  if (countBoxFields(item)) return applyDefaults(withBoxFields(entry, item), key);
  const side = splitSideOf(item);
  if (!side) return applyDefaults(entry, key);
  const boxes = ZS.splitBoxes(entry, side, item.caseSplit);
  const show = (v) => (v === null || v === undefined ? null : v);
  return applyDefaults(side === "floor"
    ? Object.assign({}, entry, { e: show(boxes.cases), fp: show(boxes.parts) })
    : Object.assign({}, entry, { c: show(boxes.cases), sp: show(boxes.parts) }), key);
}

// The boxes a row shows, in order.
function countBoxFields(item) {
  if (!item || !item.countBoxes || item.countBoxes.length < 2) return null;
  const two = !!splitSideOf(item);
  const fields = [];
  item.countBoxes.forEach((box) => {
    fields.push("bx~" + box.id);
    if (two) fields.push("bx~" + box.id + "~p");
  });
  return fields;
}

function boxMapOf(entry, item) {
  const map = item && item.floorOnly ? entry && entry.fb : entry && entry.b;
  return map && typeof map === "object" ? map : {};
}

function withBoxFields(entry, item) {
  const fields = countBoxFields(item);
  if (!fields) return entry;
  const map = boxMapOf(entry, item);
  const out = Object.assign({}, entry);
  const side = splitSideOf(item);
  item.countBoxes.forEach((box) => {
    const part = map[box.id] && typeof map[box.id] === "object" ? map[box.id] : {};
    if (side) {
      const shown = ZS.splitBoxes(part, "storage", item.caseSplit);
      out["bx~" + box.id] = shown.cases === undefined ? null : shown.cases;
      out["bx~" + box.id + "~p"] = shown.parts === undefined ? null : shown.parts;
    } else {
      out["bx~" + box.id] = part.c === undefined ? null : part.c;
    }
  });
  return out;
}

function boxCaption(item, field) {
  const id = String(field).split("~")[1];
  const index = item.countBoxes.findIndex((box) => box.id === id);
  const name = ZS.boxLabel(item.countBoxes[index], index < 0 ? 0 : index);
  if (String(field).endsWith("~p")) return item.caseSplit.label || "";
  if (splitSideOf(item)) return item.caseSplit.caseLabel || "Case";
  if (item.floorOnly) return "On Floor";
  if (item.unitLabel && !splitSideOf(item)) return item.unitLabel;
  return item.fields ? item.fields[0] : "Storage";
}

function boxesTotalText(item, key) {
  const entry = storedCountOf(key);
  const map = boxMapOf(entry, item);
  const split = splitSideOf(item) ? item.caseSplit : null;
  const sum = ZS.boxesSum(map, split);
  if (sum === null) return "";
  const unit = split ? " " + ZS.sheetUnitLabel(item.caseSplit) : "";
  return "Combined total " + ZS.showCases(sum) + unit;
}

function writeBoxes(key, item, read) {
  const stored = countKeyOf(key);
  const prev = current.saver.counts[stored] || {};
  const next = Object.assign({}, prev);
  const mapKey = item.floorOnly ? "fb" : "b";
  const map = Object.assign({}, boxMapOf(prev, item));
  const side = splitSideOf(item);
  item.countBoxes.forEach((box) => {
    const cases = read("bx~" + box.id);
    if (cases === undefined && (!side || read("bx~" + box.id + "~p") === undefined)) return;
    if (side) {
      const parts = read("bx~" + box.id + "~p");
      const part = { c: ZS.splitQuantity(cases, parts, item.caseSplit), sc: cases, sp: parts };
      map[box.id] = part;
    } else {
      const old = map[box.id] && typeof map[box.id] === "object" ? Object.assign({}, map[box.id]) : {};
      old.c = cases;
      map[box.id] = old;
    }
  });
  next[mapKey] = map;
  const sum = ZS.boxesSum(map, side ? item.caseSplit : null);
  if (item.floorOnly) {
    next.e = sum;
    if (next.c === undefined) next.c = null;
  } else {
    next.c = sum;
    if (next.e === undefined) next.e = null;
  }
  current.saver.setCount(stored, next);
}

function rowFields(item) {
  const boxes = countBoxFields(item);
  if (boxes) return boxes;
  const side = splitSideOf(item);
  if (side === "floor") return ["e", "fp"];
  if (side === "storage") return ["c", "sp"];
  if (item && item.floorOnly) return ["e"];
  return splits(item) ? ["c", "e"] : ["c"];
}

function fieldLabel(item, field) {
  if (field === "sp" || field === "fp") return item.caseSplit.label;
  if (splitSideOf(item)) return item.caseSplit.caseLabel || "Case";
  if (field === "e") return item.fields ? item.fields[1] : "Each";
  if (field === "c" && item.unitLabel && item.storageOnly) return item.unitLabel;
  return item.fields ? item.fields[0] : "Cases";
}

function splitTotalText(item, key) {
  const side = splitSideOf(item);
  if (!side) return "";
  const total = ZS.sideCases(storedCountOf(key), side, item.caseSplit);
  if (total === null) return "";
  return "= " + ZS.showCases(total) + " " + ZS.sheetUnitLabel(item.caseSplit);
}

// Saves the two boxes of a two-unit row and keeps the other side as it was.
function writeSplit(key, item, cases, parts) {
  const stored = countKeyOf(key);
  const prev = current.saver.counts[stored] || {};
  const next = Object.assign({}, ZS.migrateSplitEntry(prev, item.caseSplit));
  delete next.legacySplitEntry;
  const side = splitSideOf(item);
  const total = ZS.splitQuantity(cases, parts, item.caseSplit);
  if (side === "floor") {
    next.fc = cases; next.fp = parts; next.e = total;
    if (next.c === undefined) next.c = null;
  } else {
    next.sc = cases; next.sp = parts; next.c = total;
    if (next.e === undefined) next.e = null;
  }
  current.saver.setCount(stored, next);
}

function draftNumber(draft, field) {
  return keypadValue(draft[field] === undefined ? "" : draft[field]);
}

function missingCount(v) {
  return v === null || v === undefined || v === "";
}


// Ziggi's items kept in more than one storage location: each location row has
// its own entry, and the item's total adds them all, plus On Floor.
function alsoInSpots(item) {
  if (!item || !current || !current.required || !current.custom || typeof current.custom.monthlyItemTotals !== "function") return [];
  if (!item.floorOnly && !item.storageOnly) return [];
  const id = String(item.itemNo);
  const rows = current.required.filter((row) => (row.floorOnly || row.storageOnly) && String(row.itemNo) === id);
  const rank = (row) => (row.floorOnly ? 2 : row.extraLoc ? 1 : 0);
  return rows.sort((x, y) => rank(x) - rank(y));
}

function alsoTotalText(item, totals) {
  const row = totals.get(String(item.itemNo));
  const total = row ? row.qty : 0;
  const sheet = row && row.uom ? String(row.uom).trim() : "";
  const unit = sheet || (item.caseSplit ? ZS.sheetUnitLabel(item.caseSplit) : "");
  return " · Total " + ZS.showCases(total) + (unit ? " " + unit : "");
}

// Rendering several rows uses one calculation, the same one Review uses.
// The calculation is shared only within a single render.
let alsoBatch = null;
function alsoTotals() {
  if (!alsoBatch) return current.custom.monthlyItemTotals(current.saver.counts);
  if (!alsoBatch.map) alsoBatch.map = current.custom.monthlyItemTotals(current.saver.counts);
  return alsoBatch.map;
}
function withAlsoBatch(run) {
  const previous = alsoBatch;
  alsoBatch = { map: null };
  try { return run(); } finally { alsoBatch = previous; }
}

function jumpToAlso(key) {
  if (!current || !host) return;
  const target = current.required.find((row) => itemKey(row) === key);
  if (!target) return;
  commitFocus();
  clearCountSearch();
  current.listDraft = null;
  current.listReplace = true;
  setArea(target.area, key);
  const card = Array.from(host.querySelectorAll(".inv-item")).concat(Array.from(host.querySelectorAll(".inv-focus-card")))
    .find((node) => node.getAttribute("data-key") === key);
  if (!card) return;
  card.classList.add("inv-search-found");
  if (card.scrollIntoView) card.scrollIntoView({ block: "center" });
}

let alsoResizeBound = false;

function renderAlsoPlaces(node, shown) {
  const info = node.alsoInfo;
  if (info.shown === shown) return;
  info.shown = shown;
  const others = info.others;
  info.places.textContent = "";
  info.places.append(el("span", { text: "Also in " }));
  const jumpButton = (row, text) => el("button", {
    type: "button", class: "zig-also-jump", text,
    title: "Go to " + (row.floorOnly ? "On Floor" : row.areaName),
    onclick: (event) => { if (event && event.stopPropagation) event.stopPropagation(); jumpToAlso(itemKey(row)); },
  });
  others.slice(0, shown).forEach((row, index) => {
    if (index) info.places.append(el("span", { text: ", " }));
    info.places.append(jumpButton(row, row.floorOnly ? "On Floor" : (row.areaName || "No location")));
  });
  info.more.textContent = "";
  if (shown < others.length) {
    info.more.append(el("span", { text: " " }));
    info.more.append(jumpButton(others[shown], "+" + (others.length - shown) + " more"));
  }
}

function fitAlsoIn(node) {
  const info = node.alsoInfo;
  if (!info || !node.clientWidth) return;
  const over = () => info.places.scrollWidth > info.places.clientWidth || node.scrollWidth > node.clientWidth;
  const all = info.others.length;
  renderAlsoPlaces(node, all);
  if (!over()) return;
  for (let shown = all - 1; shown >= 1; shown -= 1) {
    renderAlsoPlaces(node, shown);
    if (!over()) return;
  }
}

function fitAllAlsoIn() {
  if (!host) return;
  host.querySelectorAll("[data-also-in]").forEach(fitAlsoIn);
}

function setAlsoTotal(node, item, totals) {
  const info = node.alsoInfo;
  info.total.textContent = alsoTotalText(item, totals);
  const names = info.others.map((row) => (row.floorOnly ? "On Floor" : (row.areaName || "No location")));
  node.setAttribute("title", "Also in " + names.join(", ") + info.total.textContent);
}

function locationNoteNodes(item) {
  const rows = alsoInSpots(item);
  if (rows.length < 2) return [];
  const key = itemKey(item);
  const others = rows.filter((row) => itemKey(row) !== key);
  const places = el("span", { class: "zig-also-places" });
  const more = el("span", { class: "zig-also-more" });
  const total = el("span", { class: "zig-also-total" });
  const node = el("div", { class: "zig-also-in", "data-also-in": key }, [places, more, total]);
  node.alsoInfo = { others, places, more, total, shown: -1 };
  renderAlsoPlaces(node, others.length);
  setAlsoTotal(node, item, alsoTotals());
  if (!alsoResizeBound && typeof window !== "undefined" && typeof window.addEventListener === "function") {
    alsoResizeBound = true;
    window.addEventListener("resize", fitAllAlsoIn);
    if (typeof document !== "undefined" && document.fonts && document.fonts.ready && typeof document.fonts.ready.then === "function") {
      document.fonts.ready.then(fitAllAlsoIn);
    }
  }
  return [node];
}

function refreshLocationNotes() {
  return withAlsoBatch(refreshLocationNotesNow);
}
function refreshLocationNotesNow() {
  if (!host || !current || !current.required) return;
  const nodes = host.querySelectorAll("[data-also-in]");
  if (!nodes.length) return;
  const items = new Map(current.required.map((item) => [itemKey(item), item]));
  nodes.forEach((node) => {
    const item = items.get(node.getAttribute("data-also-in"));
    if (item && node.alsoInfo) {
      setAlsoTotal(node, item, alsoTotals());
      fitAlsoIn(node);
    }
  });
}

// Counted means the box this row shows has a number.
function defaultCountsRow(item) {
  if (!item || !item.countDefaults) return false;
  const side = splitSideOf(item);
  if (countBoxFields(item)) return item.countBoxes.some((box) => !!defaultShown(item, defaultFor(item, box.id), side));
  return !!defaultShown(item, defaultFor(item, ""), side);
}

function rowCounted(item, counts) {
  if (defaultCountsRow(item)) {
    const base = item.floorOnly ? current.required.find((entry) => !entry.floorOnly && !entry.extraLoc && entry.itemNo === item.itemNo) : null;
    const entry = (counts || {})[item.floorOnly ? (base ? itemKey(base) : itemKey(item)) : itemKey(item)] || {};
    if (countBoxFields(item)) {
      const map = boxMapOf(entry, item);
      const anyTyped = item.countBoxes.some((box) => {
        const part = map[box.id];
        return part && typeof part === "object" && (!missingCount(part.c) || !missingCount(part.sc) || !missingCount(part.sp));
      });
      if (anyTyped) return true;
      // Any box with a default makes this location counted.
      return true;
    }
    if (item.floorOnly ? sideBlank(entry, "floor") : sideBlank(entry, "storage")) return true;
  }
  if (item.floorOnly) {
    const base = current.required.find((entry) => !entry.floorOnly && !entry.extraLoc && entry.itemNo === item.itemNo);
    const entry = (counts || {})[base ? itemKey(base) : itemKey(item)] || {};
    return !missingCount(entry.e);
  }
  const entry = (counts || {})[itemKey(item)] || {};
  if (item.storageOnly) return !missingCount(entry.c);
  return isEntered(entry);
}

// Ziggi's Monthly Inventory items with no location are optional: they are left
// out of the remaining counts and the jump button, but can still be counted.
function optionalNoLocation(item) {
  return !!(current && current.custom && current.session && current.session.workflow === "monthly" && item.area === "999");
}

function nextUncountedRow(items, afterKey) {
  const start = items.findIndex((item) => itemKey(item) === afterKey) + 1;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[(start + i) % items.length];
    if (optionalNoLocation(item)) continue;
    if (!rowCounted(item, current.saver.counts)) return item;
  }
  return null;
}

function areaProgressRows(items, counts) {
  const areas = areaProgress(items, counts);
  if (!items.some((item) => item.floorOnly || item.storageOnly)) return areas;
  areas.forEach((area) => { area.counted = 0; });
  items.forEach((item) => {
    const area = areas.find((a) => a.code === item.area);
    if (area && rowCounted(item, counts)) area.counted += 1;
  });
  return areas;
}

function writeCount(key, c, e) {
  const item = current.required.find((entry) => itemKey(entry) === key);
  const stored = countKeyOf(key);
  const prev = current.saver.counts[stored] || {};
  const keepRaw = (next, fields) => {
    fields.concat(["sv", "fv"]).forEach((k) => { if (prev[k] !== undefined) next[k] = prev[k]; });
    return next;
  };
  const smaller = !!(item && item.splitSheetUnit === "smaller");
  if (item && item.floorOnly) {
    const next = keepRaw({ c: missingCount(prev.c) ? null : prev.c, e }, ["sc", "sp"]);
    // Counted in one unit: a changed number replaces the raw floor entries.
    if ((prev.fc !== undefined || prev.fp !== undefined) && !sameAmount(e, prev.e)) {
      next.fc = smaller ? null : e; next.fp = smaller ? e : null;
    }
    current.saver.setCount(stored, next);
    return;
  }
  if (item && item.storageOnly) {
    const next = keepRaw({ c, e: missingCount(prev.e) ? null : prev.e }, ["fc", "fp"]);
    if ((prev.sc !== undefined || prev.sp !== undefined) && !sameAmount(c, prev.c)) {
      next.sc = smaller ? null : c; next.sp = smaller ? c : null;
    }
    current.saver.setCount(stored, next);
    return;
  }
  current.saver.setCount(key, { c, e });
}

function requiredIndex(key) {
  return current.required.findIndex((item) => itemKey(item) === key);
}

function areaItems(code) {
  return current.required.filter((item) => item.area === code);
}

// The item being counted. It stays the same when switching List and Focus.
function activeItem() {
  const items = current.required;
  let at = requiredIndex(current.activeKey);
  if (at === -1 || items[at].area !== current.area) {
    const inArea = areaItems(current.area);
    const open = inArea.find((item) => !rowCounted(item, current.saver.counts));
    const pick = open || inArea[0];
    current.activeKey = pick ? itemKey(pick) : "";
    current.field = pick && pick.floorOnly ? "e" : "c";
    at = requiredIndex(current.activeKey);
  }
  return at === -1 ? null : items[at];
}

function setActive(key, field) {
  current.activeKey = key;
  const item = current.required[requiredIndex(key)];
  current.field = item && rowFields(item).indexOf(field) !== -1 ? field : (item && item.floorOnly ? "e" : "c");
  if (item) current.area = item.area;
}

function commitFocus() {
  if (current && current.focusCommit) current.focusCommit();
}

function setArea(code, focusKey) {
  commitFocus();
  current.searchedKey = "";
  current.area = code;
  current.activeKey = focusKey || "";
  const picked = focusKey ? current.required[requiredIndex(focusKey)] : null;
  current.field = picked && picked.floorOnly ? "e" : "c";
  current.saver.setArea(code);
  current.saver.flush();
  paintCount(!!focusKey);
  if (!focusKey) window.scrollTo(0, 0);
}

function switchLayout(next) {
  if (layout() === next) return;
  commitFocus();
  const active = document.activeElement;
  if (active && active.closest && active.closest("[data-key]") && active.dataset.field) {
    setActive(active.closest("[data-key]").getAttribute("data-key"), active.dataset.field);
  }
  current.layout = writeCountLayout(ctx.user, next);
  current.saver.flush();
  paintCount(true);
}

function reviewLabel() {
  if (current.custom) return "Review " + current.custom.title;
  return current.session.mode === "inventory" ? "Review and submit inventory" : "Review and submit the order";
}

// Review is always one tap away. Blank items are submitted as 0.
function openReview() {
  commitFocus();
  current.saver.flush();
  go("review", { sessionId: current.session.id });
}

function areaTitle(area) {
  return current && current.custom ? area.name : area.code + " " + area.name;
}

function countHeader(area) {
  const areas = areaProgressRows(current.required, current.saver.counts);
  const here = areas.find((item) => item.code === area.code) || { counted: 0, total: 0 };
  const select = el("select", { id: "invAreaPick", class: "inv-area-pick", "aria-label": "Storage area", onchange: () => setArea(select.value) });
  areas.forEach((item) => select.append(el("option", { value: item.code, text: areaTitle(item) + " · " + item.counted + "/" + item.total })));
  select.value = area.code;
  const pick = (id, label) => el("button", {
    type: "button", class: "inv-layout", "data-layout": id, "aria-pressed": String(layout() === id), text: label, onclick: () => switchLayout(id),
  });
  const progress = layout() === "focus"
    ? "Item " + (areaItems(area.code).findIndex((item) => itemKey(item) === current.activeKey) + 1) + " of " + here.total
    : here.counted + "/" + here.total;
  return el("div", { class: "inv-count-head" }, [
    el("div", { class: "inv-count-title" }, [
      el("strong", { id: "invAreaTitle", class: current.custom && /^Unit \d+ · /.test(area.name || "") ? "zig-named-unit" : null, text: areaTitle(area) }),
      el("span", { id: "invAreaProgress", text: " · " + progress }),
    ]),
    el("div", { class: "inv-area-switch" }, [el("span", { class: "inv-area-switch-label", "aria-hidden": "true", text: "Areas ▾" }), select]),
    el("div", { class: "inv-layouts", role: "group", "aria-label": "Counting layout" }, [pick("list", "List"), pick("focus", "Focus")]),
    readOnly() ? null : el("button", { type: "button", class: "inv-edit-open", text: "Edit", "aria-label": current.custom ? "Edit locations and Pars for this unit" : "Edit shelf order, Pars, and Each meanings for this area", onclick: startEdit }),
    el("button", { type: "button", class: "inv-review-open", text: "Review", "aria-label": reviewLabel(), onclick: openReview }),
  ]);
}

// ---- search the whole count -----------------------------------------------

function countSearch(editing) {
  const open = current;
  const input = el("input", {
    id: "invCountFind", type: "search", placeholder: "Find an item in any area", "aria-label": "Find an item",
    autocomplete: "off", autocorrect: "off", autocapitalize: "none", spellcheck: "false", enterkeyhint: "search",
    "aria-controls": "invCountFindPanel",
  });
  input.value = open.countSearch || "";
  const list = el("ul", { class: "inv-count-search-list", id: "invCountFindResults", "aria-label": "Matching items" });
  const status = el("p", { class: "inv-count-search-status", role: "status", "aria-live": "polite" });
  const clear = button("Close", () => closeSearch(true), "secondary inv-count-search-clear", { "aria-label": "Close search" });
  const panel = el("div", { class: "inv-count-search-panel", id: "invCountFindPanel" }, [status, list]);
  const wrap = el("div", { class: "inv-count-search", id: "invCountSearch", role: "search", hidden: !open.countSearchOpen }, [
    el("div", { class: "inv-count-search-row" }, [input, clear]),
    panel,
  ]);
  wrap.hidden = !open.countSearchOpen;
  const toggle = el("button", {
    type: "button", id: "invCountFindOpen", class: "inv-count-search-toggle", "aria-label": "Find an item",
    title: "Find an item", "aria-controls": "invCountSearch", "aria-expanded": String(!!open.countSearchOpen),
    hidden: !!open.countSearchOpen,
  });
  toggle.hidden = !!open.countSearchOpen;
  if (document.createElementNS) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "22");
    svg.setAttribute("height", "22");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("aria-hidden", "true");
    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("cx", "10.5");
    circle.setAttribute("cy", "10.5");
    circle.setAttribute("r", "6.5");
    const handle = document.createElementNS("http://www.w3.org/2000/svg", "path");
    handle.setAttribute("d", "M16 16l5 5");
    svg.append(circle, handle);
    toggle.append(svg);
  } else toggle.textContent = "⌕";
  let shown = [];
  let focused = false;

  const viewport = typeof window !== "undefined" && window.visualViewport ? window.visualViewport : null;
  let viewportBound = false;

  function placeSearch() {
    if (!viewportBound) return;
    if (!rootContains()) { unbindViewport(); return; }
    const bottom = Math.max(0, window.innerHeight - (viewport.height + viewport.offsetTop));
    const keyboard = bottom > 100;
    wrap.style.bottom = keyboard ? (bottom + 8) + "px" : "";
    wrap.style.maxHeight = Math.max(120, viewport.height - 16) + "px";
  }
  function rootContains() { return !!wrap.closest(".inv") && !!host && host.contains(wrap); }
  function unbindViewport() {
    if (!viewportBound) return;
    viewport.removeEventListener("resize", placeSearch);
    viewport.removeEventListener("scroll", placeSearch);
    viewportBound = false;
    wrap.style.bottom = "";
    wrap.style.maxHeight = "";
  }
  function syncSearch() {
    const expanded = !!open.countSearchOpen;
    wrap.hidden = !expanded;
    toggle.hidden = expanded;
    if (expanded) { wrap.removeAttribute("hidden"); toggle.setAttribute("hidden", ""); }
    else { wrap.setAttribute("hidden", ""); toggle.removeAttribute("hidden"); }
    toggle.setAttribute("aria-expanded", String(expanded));
    const root = wrap.closest(".inv");
    if (root) root.classList.toggle("inv-searching", expanded);
    if (expanded && viewport && !viewportBound) {
      viewport.addEventListener("resize", placeSearch);
      viewport.addEventListener("scroll", placeSearch);
      viewportBound = true;
    } else if (!expanded) unbindViewport();
  }
  const markSearching = syncSearch;

  function closeSearch(returnFocus) {
    open.countSearch = "";
    open.countSearchOpen = false;
    input.value = "";
    focused = false;
    if (input.blur) input.blur();
    fill();
    if (returnFocus) toggle.focus({ preventScroll: true });
  }

  toggle.addEventListener("click", () => {
    if (current !== open) return;
    open.countSearchOpen = true;
    syncSearch();
    placeSearch();
    // Focus during the tap itself so iPhone and iPad open the keyboard.
    input.focus({ preventScroll: true });
  });

  function jump(key) {
    if (current !== open) return;
    if (editing) {
      if (!open.edit || !open.custom || typeof open.custom.jumpEdit !== "function") return;
      const previousQuery = open.countSearch;
      const previousOpen = open.countSearchOpen;
      open.countSearch = "";
      open.countSearchOpen = false;
      const problem = open.custom.jumpEdit(key);
      if (problem) {
        open.countSearch = previousQuery;
        open.countSearchOpen = previousOpen;
        status.textContent = problem;
        return;
      }
      unbindViewport();
      // Jumping within the same area keeps this search panel on the page.
      if (input.blur) input.blur();
      input.value = "";
      if (host && host.contains(wrap)) fill();
      return;
    }
    const item = open.required.find((entry) => itemKey(entry) === key);
    if (!item) { fill(); return; }
    open.countSearch = "";
    open.countSearchOpen = false;
    input.value = "";
    unbindViewport();
    const entry = countOf(key);
    const missing = (v) => v === null || v === undefined || v === "";
    const field = item.floorOnly ? "e" : (splits(item) && !missing(entry.c) && missing(entry.e) ? "e" : "c");
    commitFocus();
    setActive(key, field);
    open.searchedKey = key;
    open.listDraft = null;
    open.listReplace = true;
    open.saver.setArea(open.area);
    open.saver.flush();
    paintCount(false);
    const card = descendants(host).find((node) =>
      (node.classList.contains("inv-item") || node.classList.contains("inv-focus-card")) && node.getAttribute("data-key") === key);
    if (!card) return;
    const box = descendants(card).filter((node) => node.classList.contains("inv-qty-box") || node.classList.contains("inv-focus-box"))
      .find((node) => node.dataset.field === field && !node.disabled);
    let target = box;
    if (!target) {
      card.setAttribute("tabindex", "-1");
      target = card;
    }
    card.classList.add("inv-search-found");
    if (card.scrollIntoView) {
      try { card.scrollIntoView({ block: "center", behavior: "auto" }); } catch (err) { card.scrollIntoView(); }
    }
    target.focus({ preventScroll: true });
  }

  function fill() {
    if (current !== open) return;
    const query = String(open.countSearch || "").trim().toLowerCase();
    list.textContent = "";
    status.textContent = "";
    shown = [];
    panel.hidden = !query;
    if (query) panel.removeAttribute("hidden"); else panel.setAttribute("hidden", "");
    markSearching();
    if (!query) return;

    const has = (v) => v !== null && v !== undefined && String(v).trim() !== "";
    const words = query.split(/\s+/);
    const matches = [];
    (editing ? open.items : open.required).forEach((item, index) => {
      // On Floor rows repeat storage items. Search the list for the walk you are on.
      if (editing ? item.floorOnly : open.area === "FLOOR" ? !item.floorOnly : item.floorOnly) return;
      const name = String(has(item.description) ? item.description : "").toLowerCase();
      const src = item.source || {};
      const numbers = [item.itemNo, src.productId, src.itemNumber, src.itemNo, src.sku].filter(has).map((v) => String(v).toLowerCase());
      const texts = [name].concat(numbers);
      if (open.custom && /^Unit \d+ · /.test(item.areaName || "")) texts.push(String(item.areaName).toLowerCase());
      if (!words.every((word) => texts.some((text) => text.indexOf(word) !== -1))) return;
      let rank = 3;
      if (numbers.indexOf(query) !== -1 || name === query) rank = 0;
      else if (name.indexOf(query) === 0) rank = 1;
      else if (name.indexOf(query) !== -1) rank = 2;
      matches.push({ item, index, rank });
    });
    matches.sort((a, b) => a.rank - b.rank || a.index - b.index);
    shown = matches.slice(0, 6).map((m) => m.item);
    shown.forEach((item) => {
      const key = itemKey(item);
      const src = item.source || {};
      const number = has(src.productId) ? String(src.productId) : (has(item.itemNo) && words.some((w) => String(item.itemNo).toLowerCase().indexOf(w) !== -1 && String(item.description || "").toLowerCase().indexOf(w) === -1) ? String(item.itemNo) : "");
      const assign = !editing && !readOnly() && open.custom && typeof open.custom.editFound === "function" && !item.floorOnly && item.area === "999" && item.areaName === "No location";
      const area = assign ? "No location, tap Edit to assign" : areaTitle({ code: item.area, name: item.areaName || "" });
      list.append(el("li", {}, [
        el("button", { type: "button", class: "inv-count-search-result", "data-search-key": key,
          onmousedown: (event) => event.preventDefault(),
          onclick: () => jump(key) }, [
          el("strong", { text: item.description }),
          el("span", { text: area + (number ? " · Item " + number : "") }),
        ]),
      ]));
    });
    if (!matches.length) status.textContent = "No items found. Try another name or item number.";
    else if (matches.length > shown.length) status.textContent = "Showing " + shown.length + " of " + matches.length + " items. Keep typing to see fewer.";
    else status.textContent = matches.length === 1 ? "1 item found" : matches.length + " items found";
  }

  const changed = () => {
    if (current !== open) return;
    open.countSearch = input.value;
    fill();
  };
  input.addEventListener("input", changed);
  input.addEventListener("search", changed);
  input.addEventListener("focus", () => { focused = true; markSearching(); });
  input.addEventListener("blur", () => { focused = false; markSearching(); });
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (shown.length) jump(itemKey(shown[0]));
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeSearch(true);
    } else if (event.key === "ArrowDown") {
      const first = list.querySelector("button");
      if (first) { event.preventDefault(); first.focus(); }
    }
  });
  fill();
  wrap.syncSearching = markSearching;
  wrap.clearSearch = () => closeSearch(false);
  wrap.toggle = toggle;
  wrap.dispose = unbindViewport;
  return wrap;
}

// Going straight to a count box ends the search and brings the keypad back.
function clearCountSearch() {
  if (!current || (!current.countSearch && !current.countSearchOpen)) return;
  const wrap = host && host.querySelector(".inv-count-search");
  if (wrap && wrap.clearSearch) wrap.clearSearch();
  current.countSearch = "";
  current.countSearchOpen = false;
}

function paintCount(focusActive) {
  return withAlsoBatch(() => paintCountNow(focusActive));
}
function paintCountNow(focusActive) {
  const previousSearch = host && host.querySelector(".inv-count-search");
  if (previousSearch && previousSearch.dispose) previousSearch.dispose();
  const { required, saver } = current;
  if (!current.layout) current.layout = readCountLayout(ctx.user);
  const item = activeItem();
  const areas = areaProgressRows(required, saver.counts);
  const area = areas.find((a) => a.code === current.area);
  if (!area || !item) {
    paint([pageTop("Count", { label: "Back", run: () => go("home") }), notice("This store's item list is empty.", "error")]);
    return;
  }
  const focus = layout() === "focus";
  const searchBox = current.custom && current.custom.search ? countSearch() : null;
  paint([
    el("div", { class: "inv-count-bar" }, [
      button("← Back", () => { commitFocus(); go("home"); }, "secondary inv-back"),
      countHeader(area),
      saveLine(),
    ]),
    current.custom && current.custom.banner ? current.custom.banner() : null,
    current.custom && current.custom.search ? searchBox : null,
    focus ? focusView(item) : listView(area),
    focus ? null : listBar(),
  ].filter(Boolean));
  const root = host.querySelector(".inv");
  root.classList.toggle("inv-counting", true);
  if (searchBox) {
    const bar = root.querySelector(".inv-list-status") || root.querySelector(".inv-focus-pad-bar");
    if (bar) {
      bar.classList.add("has-count-search");
      bar.append(searchBox.toggle);
    }
    searchBox.syncSearching();
  }
  root.classList.toggle("inv-focus-mode", focus);
  root.classList.toggle("inv-list-mode", !focus);
  root.classList.toggle("inv-list-pad-hidden", !focus && !!current.listPadHidden);
  updateProgress();
  fitAllAlsoIn();
  if (focus) { bindListKeys(); paintDefaultMarks(); return; }
  bindListKeys();
  markActiveRow();
  paintDefaultMarks();
  if (focusActive) scrollListActive(false);
}

// ---- List -----------------------------------------------------------------
// List view uses the same built-in keypad as Focus. The Cases and Each boxes
// are buttons, not text boxes, so tapping one on an iPhone or iPad never opens
// the software keyboard. A hardware keyboard still types straight into the
// active box, and hides the docked keypad so the list gets the full height.

let listKeysBound = false;

function listView(area) {
  const items = areaItems(area.code);
  const areas = areaProgressRows(current.required, current.saver.counts);
  const next = areas[areas.findIndex((a) => a.code === area.code) + 1];
  return el("div", { class: "inv-list" }, [
    el("p", { class: "muted inv-hint", text: "Leave blank for 0. Next moves to the next box." }),
    el("div", { class: "inv-items" }, items.map(countCard)),
    next ? button("Next area: " + areaTitle(next) + " →", () => setArea(next.code), "inv-next-area secondary") : null,
  ]);
}

function listBar() {
  const hidden = !!current.listPadHidden;
  const prevStop = previousFocusStop(current.required, splits, current.activeKey, current.field);
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"];
  const toggle = el("button", {
    type: "button", id: "invPadToggle", class: "secondary inv-pad-toggle",
    text: hidden ? "Show keypad" : "Hide keypad", "aria-expanded": String(!hidden), "aria-controls": "invListPad",
    onclick: () => setListPadHidden(!current.listPadHidden),
  });
  return el("div", { class: "inv-bar inv-list-dock" + (hidden ? " is-pad-hidden" : ""), id: "invListDock" }, [
    el("div", { class: "inv-list-dock-inner" }, [
      el("div", { class: "inv-list-status" }, [
        el("div", { class: "inv-bar-text" }, [el("span", { id: "invLeft" }), el("div", { id: "invBarProgress" })]),
        el("button", { type: "button", id: "invJump", class: "secondary", onclick: barAction }),
        toggle,
      ]),
      el("div", { class: "inv-keypad inv-list-keypad", id: "invListPad", role: "group", "aria-label": "Number keypad", hidden: hidden || null }, [
        el("div", { class: "inv-keys" }, keys.map((k) => el("button", {
          type: "button", class: "inv-key" + (k === "back" ? " inv-key-back" : ""), "data-key-press": k,
          "aria-label": k === "back" ? "Delete" : k, text: k === "back" ? "⌫" : k, disabled: readOnly(),
          onmousedown: (event) => event.preventDefault(),
          onclick: () => listPress(k),
        }))),
        el("div", { class: "inv-key-actions" }, [
          el("button", { type: "button", id: "invPrev", class: "inv-prev-item", text: "← Previous", disabled: !prevStop, onclick: listPrevious }),
          el("button", { type: "button", id: "invNext", class: "inv-next-item inv-bar-next", text: "Next →", onclick: listNext }),
        ]),
      ]),
    ]),
  ]);
}

function setListPadHidden(hidden) {
  if (!current) return;
  current.listPadHidden = !!hidden;
  const dock = document.getElementById("invListDock");
  if (dock) {
    dock.classList.toggle("is-pad-hidden", current.listPadHidden);
    const pad = dock.querySelector("#invListPad");
    if (pad) pad.hidden = current.listPadHidden;
    const toggle = dock.querySelector("#invPadToggle");
    if (toggle) {
      toggle.textContent = current.listPadHidden ? "Show keypad" : "Hide keypad";
      toggle.setAttribute("aria-expanded", String(!current.listPadHidden));
    }
  }
  const root = host && host.querySelector(".inv");
  if (root) root.classList.toggle("inv-list-pad-hidden", current.listPadHidden);
}

function focusStop(stop) {
  if (stop.area !== current.area) {
    current.area = stop.area;
    current.saver.setArea(stop.area);
    current.saver.flush();
  }
  setActive(stop.key, stop.field);
  paintCount(true);
}

// The text in each List box while it is being typed, so "2." stays "2." on screen.
function listDraftFor(key) {
  if (current.listDraft && current.listDraft.key === key) return current.listDraft;
  const entry = countOf(key);
  const show = (v) => (v === null || v === undefined ? "" : String(v));
  current.listDraft = { key, c: show(entry.c), e: show(entry.e), sp: show(entry.sp), fp: show(entry.fp) };
  const boxItem = current.required[requiredIndex(key)];
  (countBoxFields(boxItem) || []).forEach((field) => { current.listDraft[field] = show(entry[field]); });
  return current.listDraft;
}

function activeListField() {
  const item = current.required[requiredIndex(current.activeKey)];
  if (item && rowFields(item).indexOf(current.field) !== -1) return current.field;
  if (item && item.floorOnly) return "e";
  return "c";
}


function defaultUntouched(key, field, touched) {
  return !!defaultFields(key)[field] && !(touched && touched[field]);
}

function saveListDraft() {
  const draft = current.listDraft;
  if (readOnly() || !draft) return;
  const item = current.required[requiredIndex(draft.key)];
  if (!item) return;
  const keep = (field) => defaultUntouched(draft.key, field, draft.touched);
  if (countBoxFields(item)) {
    writeBoxes(draft.key, item, (field) => {
      const pair = field.endsWith("~p") ? field.slice(0, -2) : field + "~p";
      if (keep(field) && keep(pair)) return undefined;
      return draftNumber(draft, field);
    }, true);
  } else if (splitSideOf(item)) {
    const fields = rowFields(item);
    if (!(keep(fields[0]) && keep(fields[1]))) {
      writeSplit(draft.key, item, keep(fields[0]) ? null : draftNumber(draft, fields[0]), keep(fields[1]) ? null : draftNumber(draft, fields[1]));
    }
  } else if (item.floorOnly) {
    if (!keep("e")) writeCount(draft.key, null, keypadValue(draft.e));
  } else if (!(keep("c") && (!splits(item) || keep("e")))) {
    writeCount(draft.key, keep("c") ? storedCountOf(draft.key).c ?? null : keypadValue(draft.c), splits(item) ? (keep("e") ? storedCountOf(draft.key).e ?? null : keypadValue(draft.e)) : null);
  }
  const boxTotal = cardBoxTotal(draft.key);
  if (boxTotal) {
    const shown = boxesTotalText(item, draft.key);
    boxTotal.textContent = shown;
    boxTotal.hidden = !shown;
  }
  const card = host.querySelector('.inv-item[data-key="' + draft.key + '"]');
  if (card) card.classList.toggle("is-counted", rowCounted(item, current.saver.counts));
  const totalNode = card && card.querySelector(".zig-split-total");
  if (totalNode) {
    const shown = splitTotalText(item, draft.key);
    totalNode.textContent = shown;
    totalNode.hidden = !shown;
  }
  refreshLocationNotes();
  updateProgress();
}

// Show the typed text and which box is active, without redrawing the list.
function paintListBoxes() {
  if (!host) return;
  paintDefaultMarks();
  const field = activeListField();
  host.querySelectorAll(".inv-list .inv-qty-box").forEach((box) => {
    const key = box.closest("[data-key]").getAttribute("data-key");
    const on = key === current.activeKey && box.dataset.field === field;
    box.classList.toggle("is-on", on);
    box.setAttribute("aria-pressed", String(on));
    if (current.listDraft && current.listDraft.key === key) {
      box.querySelector(".inv-qty-value").textContent = current.listDraft[box.dataset.field] || "";
    }
  });
  const prev = document.getElementById("invPrev");
  if (prev) prev.disabled = !previousFocusStop(current.required, splits, current.activeKey, field);
}

function pickListBox(key, field) {
  clearCountSearch();
  noteEntry();
  setActive(key, field);
  listDraftFor(key);
  // Picking a box selects what is there, so the first press replaces it.
  current.listReplace = true;
  markActiveRow();
  paintListBoxes();
  scrollListActive(true);
}

function listPress(k) {
  if (readOnly() || !current || !host || !host.querySelector(".inv-list")) return;
  clearCountSearch();
  noteEntry();
  const key = current.activeKey;
  if (!key) return;
  const field = activeListField();
  const draft = listDraftFor(key);
  draft[field] = keypadPress(draft[field], k, current.listReplace !== false && k !== "back");
  draft.touched = Object.assign({}, draft.touched, { [field]: true });
  current.listReplace = false;
  paintListBoxes();
  saveListDraft();
}

// Next → moves Cases → Each → the next item's Cases, and on to the next area.
function listNext() {
  const stop = nextListStop(current.required, splits, current.activeKey, activeListField());
  current.listReplace = true;
  if (!stop) { openReview(); return; }
  focusStop(stop);
}

// ← Previous moves back Each → Cases → the previous item, and into the previous area.
function listPrevious() {
  const stop = previousFocusStop(current.required, splits, current.activeKey, activeListField());
  if (!stop) return;
  current.listReplace = true;
  focusStop(stop);
}

function barAction() {
  const items = current.required;
  const at = requiredIndex(current.activeKey);
  const next = items.some((item) => item.floorOnly || item.storageOnly)
    ? nextUncountedRow(items, at > 0 ? itemKey(items[at - 1]) : "")
    : nextUncounted(items, current.saver.counts, at > 0 ? itemKey(items[at - 1]) : (at === 0 ? "" : ""));
  current.listReplace = true;
  if (!next) { current.saver.flush(); go("review", { sessionId: current.session.id }); return; }
  setArea(next.area, itemKey(next));
}

// A hardware keyboard types into the active List box.
// Modals stay in the page while closed (hidden), so only a visible one counts.
function openModal() {
  return Array.from(document.querySelectorAll("dialog[open], [aria-modal='true']")).some((node) => {
    if (node.closest("[hidden]")) return false;
    return !node.getClientRects || node.getClientRects().length > 0;
  });
}

function onListKey(event) {
  if (!current || !ctx || !host || !route) return;
  if (route.inventoryView !== "count" || current.edit) return;
  if (layout() === "focus") { onFocusKey(event); return; }
  if (!host.querySelector(".inv-list")) return;
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  const tag = target && target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (target && target.isContentEditable)) return;
  if (openModal()) return;
  const key = event.key;
  const shiftTab = key === "Tab" && event.shiftKey;
  if (key === "Tab" && !event.shiftKey) return;
  const digit = /^[0-9]$/.test(key) || key === "." || key === "Decimal";
  const previous = key === "ArrowUp" || key === "ArrowDown" || shiftTab;
  if (!digit && key !== "Backspace" && key !== "Enter" && !previous) return;
  // Enter or Space on a focused button presses that button, as usual.
  if ((key === "Enter" || key === " ") && tag === "BUTTON" && !target.classList.contains("inv-qty-box")) return;
  event.preventDefault();
  if (digit || key === "Backspace" || key === "Enter") setListPadHidden(true);
  if (digit) listPress(key === "Decimal" ? "." : key);
  else if (key === "Backspace") listPress("back");
  else if (key === "Enter") listNext();
  else listPrevious();
}

function bindListKeys() {
  if (listKeysBound || typeof document === "undefined" || !document.addEventListener) return;
  document.addEventListener("keydown", onListKey);
  listKeysBound = true;
}

function unbindListKeys() {
  if (!listKeysBound) return;
  if (typeof document !== "undefined" && document.removeEventListener) document.removeEventListener("keydown", onListKey);
  listKeysBound = false;
}

function updateProgress() {
  if (!current || !host) return;
  const { required, saver, session } = current;
  const areas = areaProgressRows(required, saver.counts);
  let left = 0;
  let requiredTotal = required.length;
  areas.forEach((area) => {
    if (optionalNoLocation({ area: area.code })) { requiredTotal -= area.total; return; }
    left += area.total - area.counted;
  });
  const here = areas.find((area) => area.code === current.area);
  const progress = document.getElementById("invAreaProgress");
  if (progress && here) {
    progress.textContent = " · " + (layout() === "focus"
      ? "Item " + (areaItems(here.code).findIndex((item) => itemKey(item) === current.activeKey) + 1) + " of " + here.total
      : here.counted + "/" + here.total);
  }
  const pick = document.getElementById("invAreaPick");
  if (pick) areas.forEach((area, i) => { if (pick.options[i]) pick.options[i].text = areaTitle(area) + " · " + area.counted + "/" + area.total; });
  const text = document.getElementById("invLeft");
  if (text) text.textContent = left ? left + (left === 1 ? " item left" : " items left") : "Everything is counted";
  const bar = document.getElementById("invBarProgress");
  if (bar) { bar.textContent = ""; bar.append(progressBar(requiredTotal - left, requiredTotal)); }
  const jump = document.getElementById("invJump");
  if (jump) jump.textContent = left ? "Jump to next uncounted" : (session.mode === "inventory" ? "Review & submit" : "Review order");
}


function cardBoxTotal(key) {
  if (!host) return null;
  return host.querySelector('.inv-item[data-key="' + key + '"] [data-box-total]');
}

function countBoxNodes(item, make) {
  const nodes = [];
  item.countBoxes.forEach((box, index) => {
    const name = ZS.boxLabel(box, index);
    const group = el("div", { class: "zig-count-box" }, [
      el("span", { class: "zig-count-box-label", text: name }),
    ]);
    const inputs = el("div", { class: "zig-count-box-inputs" });
    inputs.append(make("bx~" + box.id, boxCaption(item, "bx~" + box.id)).node);
    if (splitSideOf(item)) inputs.append(make("bx~" + box.id + "~p", boxCaption(item, "bx~" + box.id + "~p")).node);
    group.append(inputs);
    nodes.push(group);
  });
  return nodes;
}

function countCard(item) {
  const key = itemKey(item);
  const entry = countOf(key);
  const draft = current.listDraft && current.listDraft.key === key ? current.listDraft : null;
  const card = el("article", { class: "inv-item inv-compact", "data-key": key });
  const make = (field, label) => {
    const id = "inv-" + field + "-" + key.replace("|", "-");
    const saved = entry[field] === null || entry[field] === undefined ? "" : String(entry[field]);
    const box = el("button", {
      id, type: "button", class: "inv-qty-box", "data-field": field, "aria-pressed": "false",
      "aria-label": label + " for " + item.description, disabled: readOnly(),
      onclick: () => pickListBox(key, field),
    }, [el("span", { class: "inv-qty-value", text: draft ? draft[field] : saved })]);
    return { box, node: el("div", { class: "inv-qty" }, [el("span", { class: "inv-qty-label", text: label }), box]) };
  };
  const cases = make("c", item.fields ? fieldLabel(item, "c") : "Cases");
  const each = splits(item) ? make("e", item.fields ? item.fields[1] : "Each") : null;
  card.classList.toggle("is-counted", rowCounted(item, current.saver.counts));
  card.classList.toggle("is-active", key === current.activeKey);
  if (item.fields) {
    card.classList.add("zig-item");
    let boxes = item.floorOnly ? [each.node] : [cases.node, each ? each.node : null];
    let total = null;
    let boxTotal = null;
    if (countBoxFields(item)) {
      boxes = countBoxNodes(item, make);
      const text = boxesTotalText(item, key);
      boxTotal = el("p", { class: "zig-box-total", "data-box-total": key, text });
      boxTotal.hidden = !text;
      card.classList.add("zig-count-boxes");
    } else if (splitSideOf(item)) {
      boxes = rowFields(item).map((field) => make(field, fieldLabel(item, field)).node);
      const text = splitTotalText(item, key);
      total = el("p", { class: "zig-split-total", "data-split-total": key, text });
      total.hidden = !text;
      card.classList.add("zig-split-item");
    }
    card.append(
      el("div", { class: "inv-compact-info" }, [
        el("h3", {}, [el("span", { text: item.description })]),
        el("p", { class: "inv-item-meta" }, [el("span", { text: item.meta || "" }), parTag(item)]),
        item.callout ? el("p", { class: "zig-callout", text: item.callout }) : null,
      ].filter(Boolean)),
      el("div", { class: "inv-entry" }, boxes),
    );
    locationNoteNodes(item).forEach((node) => card.append(node));
    if (total) card.append(total);
    if (boxTotal) card.append(boxTotal);
    return card;
  }
  card.append(
    el("div", { class: "inv-compact-info" }, [
      el("h3", {}, [el("span", { text: item.description }), item.highlight ? el("span", { class: "inv-badge", text: "Highlighted" }) : null]),
      el("p", { class: "inv-item-meta" }, [el("span", { text: "Pack " + (item.packSize || "not listed") }), parTag(item), eachHint(item, false)]),
    ]),
    el("div", { class: "inv-entry" }, [cases.node,
      each ? each.node : el("div", { class: "inv-qty inv-qty-na" }, [el("span", { class: "inv-qty-label", text: "Each" }), el("span", { class: "inv-na", text: "N/A" })])]),
  );
  return card;
}

function markActiveRow() {
  if (!host || !current) return;
  host.querySelectorAll(".inv-item.is-active").forEach((node) => node.classList.remove("is-active"));
  const card = host.querySelector('.inv-item[data-key="' + current.activeKey + '"]');
  if (card) card.classList.add("is-active");
  if (host.querySelector(".inv-list")) paintListBoxes();
}

// Keep the active row in view above the docked keypad.
function scrollListActive(smooth) {
  const card = host && host.querySelector('.inv-item[data-key="' + current.activeKey + '"]');
  if (!card || !card.scrollIntoView) return;
  try { card.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" }); } catch (err) { card.scrollIntoView(); }
}

// ---- Focus ----------------------------------------------------------------

// The item's par, next to its pack size. Items without a par show nothing.
// Read-only while counting: Pars and shelf order change only in Edit mode.
function parText(item) {
  const par = String(item.par || "").trim();
  return !par || par.charAt(0) === "#" ? "" : par;
}

function parTag(item) {
  const par = parText(item);
  return par ? el("span", { class: "inv-par", text: "Par " + par }) : null;
}

// What 1 Each is, like "Sleeve". The input labels always stay "Cases" and "Each".
function eachLabel(item) {
  return String(item.eachLabel || "").trim();
}

function eachHint(item, focus) {
  const label = eachLabel(item);
  if (!label || !splits(item)) return null;
  return el("span", { class: "inv-each-hint", text: focus ? "1 Each = " + label : "Each = " + label });
}

function parParts(item) {
  const match = /^(\d*\.?\d+)\s*([a-z]*)\.?$/i.exec(parText(item));
  let unit = match ? match[2].toLowerCase() : "cs";
  if (unit.startsWith("e")) unit = "ea";
  else if (unit.startsWith("l")) unit = "lb";
  else unit = "cs";
  return { qty: match ? match[1] : "", unit };
}

function parFromParts(qty, unit) {
  const typed = String(qty || "").trim();
  return typed ? typed + " " + (unit === "lb" ? "lbs" : unit) : "";
}

// Take the saved item list. Counts follow an item that moved to another area.
function applyCatalog(items) {
  if (!current || !Array.isArray(items)) return;
  const oldKeys = {};
  current.items.forEach((item) => { (oldKeys[item.itemNo] = oldKeys[item.itemNo] || []).push(item.area); });
  current.items = items;
  current.required = requiredItems(items, current.session.mode);
  const counts = current.saver.counts;
  items.forEach((item) => {
    const key = itemKey(item);
    if (counts[key] !== undefined) return;
    const from = (oldKeys[item.itemNo] || []).find((area) => area !== item.area && counts[area + "|" + item.itemNo] !== undefined
      && !items.some((other) => other.itemNo === item.itemNo && other.area === area));
    if (from) {
      counts[key] = counts[from + "|" + item.itemNo];
      delete counts[from + "|" + item.itemNo];
    }
  });
  if (current.activeKey && !current.required.some((item) => itemKey(item) === current.activeKey)) {
    const itemNo = current.activeKey.split("|")[1];
    const moved = current.required.find((item) => item.itemNo === itemNo);
    current.activeKey = moved ? itemKey(moved) : "";
  }
}

function flashSaved(text) {
  const line = document.getElementById("invSave");
  if (!line) return;
  line.textContent = text;
  setTimeout(() => { if (current && line.isConnected) line.textContent = saveText(current.saver.status); }, 2000);
}

// ---- Edit: shelf order, area, Par, and what 1 Each means, for one area ------

function startEdit() {
  if (readOnly()) return;
  commitFocus();
  current.saver.flush();
  if (current.custom) {
    const found = current.searchedKey ? current.items.find((item) => itemKey(item) === current.searchedKey) : null;
    current.countSearch = "";
    current.countSearchOpen = false;
    if (found && found.area === current.area && typeof current.custom.editFound === "function") {
      const previousSearch = host && host.querySelector(".inv-count-search");
      if (previousSearch && previousSearch.dispose) previousSearch.dispose();
      window.scrollTo(0, 0);
      if (current.custom.editFound(current.searchedKey)) return;
    }
    current.edit = current.custom.startEdit(current.area);
    paintEdit();
    window.scrollTo(0, 0);
    return;
  }
  const rows = current.items.filter((item) => item.area === current.area);
  current.edit = {
    area: current.area,
    rows: rows.map((item) => {
      const parts = parParts(item);
      return { item, toArea: item.area, qty: parts.qty, unit: parts.unit, each: eachLabel(item) };
    }),
  };
  paintEdit();
  window.scrollTo(0, 0);
}

function leaveEdit() {
  current.edit = null;
  current.countSearch = "";
  current.countSearchOpen = false;
  paintCount();
}

function moveEditRow(index, step) {
  const rows = current.edit.rows;
  const to = index + step;
  if (to < 0 || to >= rows.length) return;
  [rows[index], rows[to]] = [rows[to], rows[index]];
  rows[to].movedByUser = true;
  paintEdit();
  const again = host.querySelector('[data-edit-index="' + to + '"] [data-move="' + (step < 0 ? "up" : "down") + '"]');
  if (again && !again.disabled) again.focus({ preventScroll: true });
}

function paintEdit() {
  const state = current.edit;
  if (current.custom) { current.custom.paintEdit(state); return; }
  const areaName = (current.items.find((item) => item.area === state.area) || {}).areaName || "";
  const areas = [];
  current.items.forEach((item) => { if (!areas.some((a) => a.code === item.area)) areas.push({ code: item.area, name: item.areaName }); });
  const status = el("p", { id: "invEditStatus", class: "inv-save", role: "status" });
  const list = el("ol", { class: "inv-edit-list" });
  state.rows.forEach((row, index) => {
    const item = row.item;
    const id = "inv-edit-" + index;
    const handle = el("button", { type: "button", class: "inv-drag", "aria-label": "Drag to move " + item.description, text: "≡" });
    const pick = el("select", { id: id + "-area", class: "inv-move-area", "aria-label": "Area for " + item.description, onchange: () => {
      row.toArea = pick.value;
      li.classList.toggle("is-moving", row.toArea !== state.area);
    } });
    areas.forEach((a) => pick.append(el("option", { value: a.code, text: a.code === state.area ? a.code + " " + a.name : "Move to " + a.code + " " + a.name })));
    pick.value = row.toArea;
    const qty = el("input", {
      id: id + "-par", class: "inv-edit-par", type: "text", inputmode: "decimal", autocomplete: "off", maxlength: "7", value: row.qty,
      "aria-label": "Par for " + item.description, oninput: () => { row.qty = qty.value; },
    });
    const unit = el("select", { class: "inv-edit-unit", "aria-label": "Par unit for " + item.description, onchange: () => { row.unit = unit.value; } },
      [["cs", "cs"], ["ea", "ea"], ["lb", "lbs"]].map(([value, label]) => el("option", { value, text: label })));
    unit.value = row.unit;
    const each = el("input", {
      id: id + "-each", class: "inv-edit-each", type: "text", autocomplete: "off", maxlength: "24", value: row.each,
      placeholder: "Sleeve, Bag…", "aria-label": "What 1 Each means for " + item.description, oninput: () => { row.each = each.value; },
    });
    const li = el("li", { class: "inv-edit-row" + (row.toArea !== state.area ? " is-moving" : ""), "data-edit-index": String(index) }, [
      handle,
      el("div", { class: "inv-edit-info" }, [
        el("strong", { text: item.description }),
        el("p", { class: "inv-item-meta", text: "Pack " + (item.packSize || "not listed") }),
        el("div", { class: "inv-edit-fields" }, [
          el("label", { class: "inv-edit-field", for: id + "-area" }, [el("span", { text: "Area" }), pick]),
          el("div", { class: "inv-edit-field" }, [el("label", { for: id + "-par", text: "Par" }), el("div", { class: "inv-edit-par-pair" }, [qty, unit])]),
          splits(item) || row.each ? el("label", { class: "inv-edit-field", for: id + "-each" }, [el("span", { text: "Each means" }), each]) : null,
        ]),
      ]),
      el("div", { class: "inv-edit-moves" }, [
        el("button", { type: "button", class: "secondary inv-move", "data-move": "up", "aria-label": "Move " + item.description + " up", text: "▲", disabled: index === 0, onclick: () => moveEditRow(index, -1) }),
        el("button", { type: "button", class: "secondary inv-move", "data-move": "down", "aria-label": "Move " + item.description + " down", text: "▼", disabled: index === state.rows.length - 1, onclick: () => moveEditRow(index, 1) }),
      ]),
    ]);
    addDrag(handle, li, list);
    list.append(li);
  });
  const save = button("Save", () => saveEdit(save, status), "inv-save-edit");
  paint([
    el("div", { class: "inv-count-bar" }, [
      button("← Cancel", leaveEdit, "secondary inv-back"),
      el("div", { class: "inv-count-head" }, [
        el("div", { class: "inv-count-title" }, [el("strong", { text: "Edit · " + state.area + " " + areaName })]),
      ]),
    ]),
    el("p", { class: "muted inv-hint", text: "Drag ≡ or use ▲ ▼ to change the shelf order. Change an item's area, Par, or what 1 Each means. Nothing changes until you tap Save." }),
    list,
    el("div", { class: "inv-bar inv-edit-bar" }, [status, button("Cancel", leaveEdit, "secondary"), save]),
  ]);
  host.querySelector(".inv").classList.add("inv-counting", "inv-editing");
}

// Drag a row by its handle with a finger, pen, or mouse.
function addDrag(handle, li, list) {
  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    li.classList.add("is-dragging");
    const move = (e) => {
      const rows = [...list.children];
      if (list.classList && list.classList.contains("zig-unit-edit-list")) {
        if (!rows.length) return;
        const first = rows[0].getBoundingClientRect();
        const last = rows[rows.length - 1];
        if (e.clientY < first.top) { if (rows[0] !== li) list.insertBefore(li, rows[0]); return; }
        if (e.clientY > last.getBoundingClientRect().bottom) { if (last !== li) list.append(li); return; }
        const overRow = rows.find((row) => {
          const box = row.getBoundingClientRect();
          return e.clientY < box.top + box.height / 2;
        });
        if (!overRow) { if (last !== li) list.append(li); return; }
        if (overRow !== li) list.insertBefore(li, overRow);
        return;
      }
      const over = rows.find((row) => {
        const box = row.getBoundingClientRect();
        return e.clientY >= box.top && e.clientY <= box.bottom;
      });
      if (!over || over === li) return;
      const box = over.getBoundingClientRect();
      list.insertBefore(li, e.clientY < box.top + box.height / 2 ? over : over.nextSibling);
    };
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      li.classList.remove("is-dragging");
      const order = [...list.children].map((row) => Number(row.getAttribute("data-edit-index")));
      const rows = current.edit.rows;
      const dragged = Number(li.getAttribute("data-edit-index"));
      if (rows[dragged] && order.indexOf(dragged) !== dragged) rows[dragged].movedByUser = true;
      current.edit.rows = order.map((i) => rows[i]);
      paintEdit();
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  });
}

async function saveEdit(save, status) {
  const state = current.edit;
  for (const row of state.rows) {
    if (row.qty.trim() && !/^\d*\.?\d+$/.test(row.qty.trim())) {
      status.textContent = "The Par for " + row.item.description + " should be a number, or blank for no Par.";
      status.classList.add("is-waiting");
      return;
    }
    if (row.each.trim() && !/^[A-Za-z][A-Za-z .\-\/]*$/.test(row.each.trim())) {
      status.textContent = "What 1 Each means for " + row.item.description + " should be a short word, like Sleeve or Bag.";
      status.classList.add("is-waiting");
      return;
    }
  }
  const changed = state.rows.filter((row) => {
    const parts = parParts(row.item);
    return parFromParts(row.qty, row.unit) !== parFromParts(parts.qty, parts.unit) || row.each.trim() !== eachLabel(row.item);
  });
  const startOrder = current.items.filter((item) => item.area === state.area).map((item) => item.itemNo).join(",");
  const orderChanged = state.rows.map((row) => row.item.itemNo).join(",") !== startOrder || state.rows.some((row) => row.toArea !== state.area);
  save.disabled = true;
  status.classList.remove("is-waiting");
  status.textContent = "Saving…";
  try {
    const store = current.session.store;
    for (const row of changed) {
      const data = await api("updateInventoryItem", {
        store, area: row.item.area, itemNo: row.item.itemNo,
        par: parFromParts(row.qty, row.unit), eachLabel: row.each.trim(),
      });
      applyCatalog(data.items);
    }
    if (orderChanged) {
      const data = await api("saveInventoryShelfOrder", {
        store, area: state.area,
        order: state.rows.filter((row) => row.toArea === state.area).map((row) => row.item.itemNo),
        moves: state.rows.filter((row) => row.toArea !== state.area).map((row) => ({ itemNo: row.item.itemNo, toArea: row.toArea })),
      });
      applyCatalog(data.items);
    }
    current.edit = null;
    if (!current.required.some((item) => item.area === current.area)) {
      const first = current.required[0];
      current.area = first ? first.area : current.area;
    }
    paintCount();
    flashSaved(changed.length || orderChanged ? "Saved" : saveText(current.saver.status));
  } catch (err) {
    save.disabled = false;
    status.textContent = err.message || "That did not save. Try again.";
    status.classList.add("is-waiting");
  }
}

// Slide the new card in from the side it came from.
function slideIn(card, direction) {
  if (!card || !direction) return;
  card.classList.add(direction === "prev" ? "inv-slide-prev" : "inv-slide-next");
}

// A sideways swipe on the Focus card moves to the next or previous item.
function addSwipe(card, onSwipe) {
  let start = null;
  card.addEventListener("touchstart", (event) => {
    const t = event.touches[0];
    start = t ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
  }, { passive: true });
  card.addEventListener("touchend", (event) => {
    const t = event.changedTouches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const quick = Date.now() - start.at < 800;
    start = null;
    if (!quick || Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    onSwipe(dx < 0 ? 1 : -1);
  }, { passive: true });
}

function countText(item) {
  const entry = countOf(itemKey(item));
  if (!rowCounted(item, current.saver.counts)) return "";
  const c = entry.c === null || entry.c === undefined ? 0 : entry.c;
  const e = entry.e === null || entry.e === undefined ? 0 : entry.e;
  if (item.floorOnly) return e + " ✓";
  if (item.storageOnly) return c + " ✓";
  if (item.fields) return c + (splits(item) ? " + " + e : "") + " ✓";
  return c + " cs" + (splits(item) ? ", " + e + " ea" : "") + " ✓";
}

function strip(label, item, onclick, next) {
  if (!item) return el("div", { class: "inv-strip inv-strip-empty", "aria-hidden": "true" });
  const name = el("span", { class: "inv-strip-name", text: item.description });
  const count = el("span", { class: "inv-strip-count", text: countText(item) || (item.area !== current.area ? (current.custom && /^Unit \d+ · /.test(item.areaName || "") ? item.areaName : item.area + " " + item.areaName) : "") });
  const word = el("span", { class: "inv-strip-label", text: label });
  // The Next strip mirrors the Previous strip: name first, "Next ›" on the far right.
  return el("button", { type: "button", class: "inv-strip" + (next ? " inv-strip-next" : ""), "data-strip": itemKey(item), onclick },
    next ? [name, count, word] : [word, name, count]);
}

// A sliver of the neighbouring card, to show the card can be swiped.
function peekEdge(side, item, onclick) {
  if (!item) return null;
  return el("button", {
    type: "button", class: "inv-edge inv-edge-" + side, tabindex: "-1", "aria-hidden": "true",
    "data-peek": item.description, onclick,
  });
}

function focusView(item) {
  const items = current.required;
  const at = requiredIndex(current.activeKey);
  const key = current.activeKey;
  const saved = countOf(key);
  const text = {
    c: saved.c === null || saved.c === undefined ? "" : String(saved.c),
    e: saved.e === null || saved.e === undefined ? "" : String(saved.e),
    sp: saved.sp === null || saved.sp === undefined ? "" : String(saved.sp),
    fp: saved.fp === null || saved.fp === undefined ? "" : String(saved.fp),
  };
  (countBoxFields(item) || []).forEach((field) => { text[field] = saved[field] === null || saved[field] === undefined ? "" : String(saved[field]); });
  const splitSide = splitSideOf(item);
  const focusField = () => (rowFields(item).indexOf(current.field) !== -1 ? current.field : (item.floorOnly ? "e" : "c"));
  let replace = true;
  const boxes = {};
  const box = (field, label) => {
    if (field === "e" && !splits(item)) {
      return el("div", { class: "inv-focus-box is-na" }, [el("span", { class: "inv-focus-label", text: "Each" }), el("span", { class: "inv-focus-value", text: "N/A" })]);
    }
    const node = el("button", {
      type: "button", class: "inv-focus-box", "data-field": field, "aria-pressed": String(current.field === field), disabled: readOnly(),
      onclick: () => { clearCountSearch(); noteEntry(); current.field = field; replace = true; showBoxes(); },
    }, [el("span", { class: "inv-focus-label", text: label }), el("span", { class: "inv-focus-value" })]);
    boxes[field] = node;
    return node;
  };
  function showBoxes() {
    paintDefaultMarks();
    Object.keys(boxes).forEach((field) => {
      boxes[field].querySelector(".inv-focus-value").textContent = text[field];
      boxes[field].setAttribute("aria-pressed", String(current.field === field));
      boxes[field].classList.toggle("is-on", current.field === field);
    });
  }
  function save() {
    if (readOnly()) return;
    const keepFocus = (field) => defaultUntouched(key, field, text.touched);
    if (countBoxFields(item)) {
      writeBoxes(key, item, (field) => {
        const pair = field.endsWith("~p") ? field.slice(0, -2) : field + "~p";
        if (keepFocus(field) && keepFocus(pair)) return undefined;
        return keypadValue(text[field] === undefined ? "" : text[field]);
      });
      const totalNode = view.querySelector("[data-box-total]");
      if (totalNode) {
        const shown = boxesTotalText(item, key);
        totalNode.textContent = shown;
        totalNode.hidden = !shown;
      }
      refreshLocationNotes();
      updateProgress();
      return;
    }
    if (splitSide) {
      const fields = rowFields(item);
      if (!(keepFocus(fields[0]) && keepFocus(fields[1]))) {
        writeSplit(key, item, keepFocus(fields[0]) ? null : keypadValue(text[fields[0]]), keepFocus(fields[1]) ? null : keypadValue(text[fields[1]]));
      }
      const totalNode = view.querySelector(".zig-split-total");
      if (totalNode) {
        const shown = splitTotalText(item, key);
        totalNode.textContent = shown;
        totalNode.hidden = !shown;
      }
      refreshLocationNotes();
      updateProgress();
      return;
    }
    if (item.floorOnly) {
      if (!keepFocus("e")) writeCount(key, null, keypadValue(text.e));
    } else if (!(keepFocus("c") && (!splits(item) || keepFocus("e")))) {
      const c = keepFocus("c") ? storedCountOf(key).c ?? null : keypadValue(text.c);
      const e = splits(item) ? (keepFocus("e") ? storedCountOf(key).e ?? null : keypadValue(text.e)) : null;
      writeCount(key, c, e);
    }
    refreshLocationNotes();
    updateProgress();
  }
  current.focusCommit = () => { if (text.c !== "" || text.e !== "") save(); current.focusCommit = null; };

  const goTo = (index, direction) => {
    if (index < 0 || index >= items.length) return;
    commitFocus();
    current.slide = direction || (index < at ? "prev" : "next");
    setActive(itemKey(items[index]), "c");
    current.saver.setArea(current.area);
    paintCount();
    window.scrollTo(0, 0);
  };
  // Next and Previous on the keypad move one box at a time.
  const stepTo = (stop, direction) => {
    commitFocus();
    if (stop.key !== key) current.slide = direction;
    setActive(stop.key, stop.field);
    current.saver.setArea(current.area);
    paintCount();
    if (stop.key !== key) window.scrollTo(0, 0);
  };
  const nextStop = nextFocusStop(items, splits, key, focusField());
  const prevStop = previousFocusStop(items, splits, key, focusField());
  const advance = () => {
    if (nextStop) { stepTo(nextStop, "next"); return; }
    commitFocus();
    current.saver.flush();
    go("review", { sessionId: current.session.id });
  };
  const press = (k) => {
    noteEntry();
    const field = focusField();
    text[field] = keypadPress(text[field], k, replace && k !== "back");
    text.touched = Object.assign({}, text.touched, { [field]: true });
    replace = false;
    showBoxes();
    save();
  };
  // Previous goes back one item, into the previous area when this is the first item of an area.
  const previous = () => { if (prevStop) stepTo(prevStop, "prev"); };

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"];
  const pad = el("div", { class: "inv-keypad", id: "invFocusPad", role: "group", "aria-label": "Number keypad", hidden: current.focusPadHidden || null }, [
    el("div", { class: "inv-keys" }, keys.map((k) => el("button", {
      type: "button", class: "inv-key" + (k === "back" ? " inv-key-back" : ""), "data-key-press": k,
      "aria-label": k === "back" ? "Delete" : k, text: k === "back" ? "⌫" : k, disabled: readOnly(),
      // Keep focus where it is; these are not text boxes.
      onmousedown: (event) => event.preventDefault(),
      onclick: () => press(k),
    }))),
    el("div", { class: "inv-key-actions" }, [
      el("button", { type: "button", class: "inv-prev-item", text: "← Previous", disabled: !prevStop, onclick: previous }),
      el("button", { type: "button", class: "inv-next-item", text: nextStop ? "Next →" : (current.session.mode === "inventory" ? "Review & submit →" : "Review order →"), onclick: advance }),
    ]),
  ]);

  const view = el("div", { class: "inv-focus" }, [
    strip("‹ Previous", items[at - 1], () => goTo(at - 1, "prev")),
    el("div", { class: "inv-carousel" }, [
    peekEdge("prev", items[at - 1], () => goTo(at - 1, "prev")),
    el("section", { class: "inv-focus-card", "data-key": key }, [
      el("div", { class: "inv-item-head" }, [
        el("h2", { text: item.description }),
        item.highlight ? el("span", { class: "inv-badge", text: "Highlighted" }) : null,
      ]),
      ...locationNoteNodes(item),
      item.fields ? el("p", { class: "inv-item-meta" }, [el("span", { text: item.meta || "" }), parTag(item)])
        : el("p", { class: "inv-item-meta" }, [el("span", { text: "Item " + item.itemNo + "  ·  Pack " + (item.packSize || "not listed") }), parTag(item)]),
      item.callout ? el("p", { class: "zig-callout", text: item.callout }) : null,
      // The Each note sits in the right column, directly above the Each box.
      countBoxFields(item) ? el("div", { class: "inv-focus-boxes zig-count-box-focus" }, countBoxNodes(item, (field, label) => ({ node: box(field, label) })))
        : splitSide ? el("div", { class: "inv-focus-boxes zig-split-boxes" }, rowFields(item).map((field) => box(field, fieldLabel(item, field))))
        : item.floorOnly ? el("div", { class: "inv-focus-boxes zig-one-box" }, [box("e", "On Floor")])
        : item.fields ? el("div", { class: "inv-focus-boxes" + (splits(item) ? "" : " zig-one-box") }, [box("c", fieldLabel(item, "c")), splits(item) ? box("e", item.fields[1]) : null])
        : el("div", { class: "inv-focus-boxes" }, [eachHint(item, true), box("c", "Cases"), box("e", "Each")]),
      countBoxFields(item) ? el("p", { class: "zig-box-total", "data-box-total": key, text: boxesTotalText(item, key), hidden: !boxesTotalText(item, key) })
        : splitSide ? el("p", { class: "zig-split-total", text: splitTotalText(item, key), hidden: !splitTotalText(item, key) }) : null,
    ]),
    peekEdge("next", items[at + 1], () => goTo(at + 1, "next")),
    ]),
    strip("Next ›", items[at + 1], () => goTo(at + 1, "next"), true),
    el("div", { class: "inv-focus-pad-bar" }, [
      el("button", { type: "button", id: "invFocusPadToggle", class: "secondary inv-pad-toggle", "aria-controls": "invFocusPad",
        "aria-expanded": String(!current.focusPadHidden), text: current.focusPadHidden ? "Show keypad" : "Hide keypad",
        onclick: () => setFocusPadHidden(!current.focusPadHidden) }),
    ]),
    pad,
  ]);
  current.focusRemote = (keysChanged) => {
    if (!keysChanged || keysChanged.indexOf(key) !== -1 || keysChanged.indexOf(countKeyOf(key)) !== -1) {
      const entry = countOf(key);
      text.c = entry.c === null || entry.c === undefined ? "" : String(entry.c);
      text.e = entry.e === null || entry.e === undefined ? "" : String(entry.e);
      text.sp = entry.sp === null || entry.sp === undefined ? "" : String(entry.sp);
      text.fp = entry.fp === null || entry.fp === undefined ? "" : String(entry.fp);
      replace = true;
      showBoxes();
    }
    [[view.children[0], items[at - 1]], [view.children[2], items[at + 1]]].forEach(([node, neighbor]) => {
      if (!node || !neighbor) return;
      const shown = node.querySelector(".inv-strip-count");
      if (shown) shown.textContent = countText(neighbor) || (neighbor.area !== current.area ? (current.custom && /^Unit \d+ · /.test(neighbor.areaName || "") ? neighbor.areaName : neighbor.area + " " + neighbor.areaName) : "");
    });
  };
  current.focusKeys = { press(k) { clearCountSearch(); press(k); }, advance, previous };
  showBoxes();
  const card = view.querySelector(".inv-focus-card");
  addSwipe(card, (step) => goTo(at + step));
  if (current.slide) { slideIn(card, current.slide); current.slide = ""; }
  return view;
}

// ---- review and submit ----------------------------------------------------

function setFocusPadHidden(hidden) {
  if (!current) return;
  current.focusPadHidden = !!hidden;
  const pad = document.getElementById("invFocusPad");
  if (pad) pad.hidden = current.focusPadHidden;
  const toggle = document.getElementById("invFocusPadToggle");
  if (toggle) {
    toggle.textContent = current.focusPadHidden ? "Show keypad" : "Hide keypad";
    toggle.setAttribute("aria-expanded", String(!current.focusPadHidden));
  }
}

// A hardware keyboard types into the active Focus box and hides the keypad.
function onFocusKey(event) {
  const keys = current.focusKeys;
  if (!keys || !host.querySelector(".inv-focus")) return;
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  const tag = target && target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (target && target.isContentEditable)) return;
  if (openModal()) return;
  const key = event.key;
  const digit = /^[0-9]$/.test(key) || key === "." || key === "Decimal";
  const previous = key === "ArrowUp" || key === "ArrowLeft" || (key === "Tab" && event.shiftKey);
  if (!digit && key !== "Backspace" && key !== "Enter" && !previous) return;
  if (key === "Enter" && tag === "BUTTON" && !target.classList.contains("inv-focus-box")) return;
  event.preventDefault();
  if (!previous) setFocusPadHidden(true);
  if (digit) { if (!readOnly()) keys.press(key === "Decimal" ? "." : key); }
  else if (key === "Backspace") { if (!readOnly()) keys.press("back"); }
  else if (key === "Enter") keys.advance();
  else keys.previous();
}

function paintReview() {
  if (current.custom) {
    unbindListKeys();
    const onFloor = new Set(current.required.filter((item) => item.floorOnly).map((item) => item.itemNo));
    const blank = current.required.filter((item) => {
      if (optionalNoLocation(item)) return false;
      const e = countOf(itemKey(item));
      if (item.floorOnly) return missingCount(e.e);
      if (item.storageOnly) return missingCount(e.c) || (missingCount(e.e) && !onFloor.has(item.itemNo));
      return e.c === null || e.c === undefined || (splits(item) && (e.e === null || e.e === undefined));
    });
    current.custom.paintReview(blank.length ? blankSummary(blank) : null);
    return;
  }
  const { required, items, saver, session } = current;
  const areas = areaProgressRows(required, saver.counts);
  const left = areas.reduce((sum, area) => sum + area.total - area.counted, 0);
  const ordering = session.mode !== "inventory";
  const status = el("div", { "aria-live": "polite" });
  const blank = blankCountItems(required, saver.counts);
  const submit = button(ordering ? "Submit order" : "Submit inventory", async () => {
    submit.disabled = true;
    status.textContent = "";
    const release = saver.holdRefresh();
    try {
      await saver.flush();
      const batch = saver.pending();
      await api("submitInventorySession", { sessionId: session.id, counts: batch.counts, orders: batch.orders });
      saver.forget();
      current = null;
      unbindListKeys();
      go("record", { sessionId: session.id }, { replace: true });
    } catch (err) {
      if (err.code === "session-closed") { paintClosed(err); return; }
      submit.disabled = false;
      status.append(notice(err.message, "error"));
    } finally {
      release();
    }
  }, "inv-submit", { disabled: readOnly() });
  const parts = [
    pageTop(ordering ? "Review truck order" : "Review inventory", { label: "Back to count", run: () => go("count", { sessionId: session.id }) }),
    el("p", { class: "muted inv-store-name", text: storeChoiceLabel(session.store) + " · " + modeLabel(session.mode) }),
    saveLine(),
  ];
  if (blank.length) parts.push(blankSummary(blank));
  if (ordering) parts.push(...orderReview(items, saver, submit, left));
  else {
    parts.push(el("div", { class: "card" }, areas.map((area) => el("p", { class: "inv-area-row" }, [
      el("span", { text: area.code + " " + area.name }),
      el("strong", { text: (area.counted === area.total ? "✓ " : "") + area.counted + "/" + area.total }),
    ]))));
  }
  parts.push(status, submit);
  paint(parts);
}

// Blank items and blank boxes are submitted as 0. The list opens to check them,
// and tapping one goes back to that box in the count.
function blankSummary(blank) {
  const jump = (item) => {
    const key = itemKey(item);
    const entry = countOf(key);
    const field = item.floorOnly ? "e" : (entry.c === null || entry.c === undefined ? "c" : "e");
    current.area = item.area;
    setActive(key, field);
    current.listReplace = true;
    go("count", { sessionId: current.session.id });
  };
  return el("details", { class: "inv-notice inv-notice-warn inv-blank", role: "status" }, [
    el("summary", { text: blank.length + (blank.length === 1 ? " item" : " items") + " left blank will be submitted as 0" }),
    el("p", { class: "inv-blank-hint", text: "Tap an item to go back and enter a count." }),
    el("ul", { class: "inv-blank-list" }, blank.map((item) => el("li", {}, [
      el("button", { type: "button", class: "inv-blank-item", onclick: () => jump(item) }, [
        el("span", { text: item.description }),
        el("span", { class: "inv-item-meta", text: item.fields ? (item.areaName || "") + "  ·  " + (item.meta || "") : item.area + " " + (item.areaName || "") + "  ·  Pack " + (item.packSize || "not listed") }),
      ]),
    ]))),
  ]);
}

function orderReview(items, saver, submit, left) {
  const lines = () => orderLines(items, saver.counts, saver.orders);
  const list = el("div", { class: "inv-lines" });
  const tops = [0, 1].map(() => el("div", { class: "inv-total" }));
  const search = el("input", { id: "invFind", type: "search", placeholder: "Find an item", "aria-label": "Find an item", oninput: () => fill() });
  const blocked = el("p", { class: "inv-notice inv-notice-warn", role: "status", hidden: true });
  const refresh = () => {
    const now = lines();
    const sum = orderTotals(now);
    tops.forEach((node) => {
      node.textContent = "";
      node.append(
        el("span", { text: "Estimated order total" }), el("strong", { text: money(sum.total) }),
        el("span", { class: "inv-total-detail", text: sum.count + (sum.count === 1 ? " item, " : " items, ") + sum.cases + (sum.cases === 1 ? " case" : " cases") +
          (sum.unpriced ? ". " + sum.unpriced + " without a price not included." : "") }),
      );
    });
    const unset = now.filter((line) => line.orderQty === null);
    blocked.hidden = !unset.length;
    blocked.textContent = unset.length + (unset.length === 1 ? " item has its par in pounds, so it needs" : " items have their par in pounds, so they need") +
      " an order quantity from you. Enter 0 to skip.";
    submit.disabled = unset.length > 0 || readOnly();
    return now;
  };
  const filter = (label, all) => button(label, () => { reviewShowAll = all; fill(); }, "inv-filter", { "data-all": String(all) });
  const filters = el("div", { class: "inv-filters", role: "group", "aria-label": "Which items to show" }, [
    filter("Ordering (> 0)", false), filter("All orderable items", true)]);
  function fill() {
    const words = search.value.trim().toLowerCase();
    const now = refresh();
    filters.querySelectorAll("button").forEach((node) => node.setAttribute("aria-pressed", String((node.dataset.all === "true") === reviewShowAll)));
    const shown = now.filter((line) => (reviewShowAll || line.orderQty === null || line.orderQty > 0) &&
      (!words || (line.description + " " + line.itemNo).toLowerCase().indexOf(words) !== -1));
    list.textContent = "";
    shown.forEach((line) => list.append(orderCard(line, saver, refresh)));
    if (!shown.length) list.append(el("p", { class: "muted", text: words ? "No items match." : "Nothing to order. Every item is at par." }));
  }
  fill();
  return [tops[0], blocked, filters, search, list, tops[1]];
}

function orderCard(line, saver, refresh) {
  const id = "inv-order-" + line.itemNo;
  const adjusted = el("span", { class: "inv-badge inv-badge-adjusted", text: "Adjusted" });
  const undo = button("Use suggested", () => { set(null); input.value = line.suggested === null ? "" : String(line.suggested); }, "inv-undo");
  const total = el("strong", {});
  const error = el("p", { class: "inv-item-error", role: "alert", hidden: true, text: "Enter whole cases, 0 to 9999." });
  const input = el("input", {
    id, type: "text", inputmode: "numeric", autocomplete: "off", maxlength: "4", disabled: readOnly(),
    value: line.orderQty === null ? "" : String(line.orderQty), onfocus: () => input.select(),
    oninput: () => {
      const qty = readTypedQty(input.value, true);
      error.hidden = !Number.isNaN(qty);
      input.setAttribute("aria-invalid", String(Number.isNaN(qty)));
      if (!Number.isNaN(qty)) set(qty);
    },
    // A blank or unreadable box goes back to the number that will be ordered.
    onblur: () => { error.hidden = true; input.setAttribute("aria-invalid", "false"); input.value = now.orderQty === null ? "" : String(now.orderQty); },
  });
  let now = line;
  const show = () => {
    adjusted.hidden = !now.adjusted;
    undo.hidden = !now.adjusted || line.suggested === null || readOnly();
    total.textContent = now.orderQty === null ? "–" : money(now.lineTotal);
  };
  function set(qty) {
    saver.setOrder(line.itemNo, qty === line.suggested ? null : qty);
    now = refresh().find((item) => item.itemNo === line.itemNo) || line;
    show();
  }
  const step = (by) => () => {
    const qty = Math.min(9999, Math.max(0, (now.orderQty || 0) + by));
    input.value = String(qty);
    set(qty);
  };
  show();
  const fact = (label, value) => el("div", { class: "inv-fact" }, [el("span", { text: label }), el("strong", { text: value })]);
  return el("article", { class: "inv-line", "data-item": line.itemNo }, [
    el("div", { class: "inv-item-head" }, [el("h3", { text: line.description }), adjusted]),
    el("p", { class: "inv-item-meta", text: "Martin Bros " + martinItem(line.itemNo) + "  ·  Pack " + line.packSize +
      (line.areas.length > 1 ? "  ·  Counted in " + line.areas.length + " areas" : "") }),
    el("div", { class: "inv-facts" }, [fact("On hand", shortQty(line.onHand) + " cs"), fact("Par", line.par),
      fact("Suggested", line.suggested === null ? "Enter it" : line.suggested + " cs")]),
    el("div", { class: "inv-order" }, [
      el("label", { for: id, text: "Order" }),
      button("−", step(-1), "secondary inv-step", { "aria-label": "One less " + line.description, disabled: readOnly() }), input,
      button("+", step(1), "secondary inv-step", { "aria-label": "One more " + line.description, disabled: readOnly() }),
      el("div", { class: "inv-line-total" }, [el("span", { text: line.price === null ? "No price" : money(line.price) + " each case" }), total]),
    ]),
    error, undo,
  ]);
}

// ---- history --------------------------------------------------------------

function syncText(session) {
  return session.portalSync === "synced" ? "Entered in the ordering sites" : "Not entered in the ordering sites yet";
}

async function openHistory(mine) {
  const store = route.store;
  const stores = inventoryStoresFor(ctx.user);
  const top = () => [pageTop("Inventory / Order"), storePicker(stores, store), tabs("history")];
  const show = (data) => paint(top().concat(data.sessions.length ? data.sessions.map(historyCard) :
    [notice("Nothing submitted yet. Counts and orders show up here after you submit them.")]));
  const saved = readScreenCache(ctx.user, "inventory-history", store);
  if (saved) show(saved);
  else {
    paint(top());
    host.firstChild.insertAdjacentHTML("beforeend", skeletonHtml("Loading…", 3));
  }
  try {
    const data = await api("listInventoryHistory", { store });
    writeScreenCache(ctx && ctx.user, "inventory-history", data, store);
    if (mine === visit) show(data);
  } catch (err) {
    if (mine === visit) paintError("Inventory / Order", err);
  }
}

function historyCard(session) {
  const ordering = session.mode !== "inventory";
  return el("article", { class: "card inv-past" }, [
    el("strong", { text: formatChicagoWhen(session.submittedAt) + " · " + modeLabel(session.mode) }),
    el("p", { text: "By " + (session.submittedByName || "someone") + ". " + session.itemCount + " items counted" +
      (ordering ? ", " + session.orderCases + " cases ordered, " + money(session.orderTotal) : "") + "." }),
    el("p", { class: "muted", text: syncText(session) }),
    el("div", { class: "inv-row" }, [
      button("Open", () => go("record", { sessionId: session.id }), "secondary"),
      csvButton(session, null, "count"), ordering ? csvButton(session, null, "order") : null,
    ]),
  ]);
}

function downloadText(name, text) {
  const url = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" }));
  const link = el("a", { href: url, download: name });
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvButton(session, record, kind) {
  const label = kind === "order" ? "Martin Bros order CSV" : "Count sheet CSV";
  const node = button(label, async () => {
    node.disabled = true;
    try {
      const data = record || await api("getInventorySession", { sessionId: session.id });
      downloadText(csvName(data.session, kind), kind === "order" ? martinOrderCsv(data) : countSheetCsv(data));
      node.textContent = label;
    } catch (err) {
      node.textContent = "Did not download. Try again.";
    }
    node.disabled = false;
  }, "secondary");
  return node;
}

async function openRecord(mine) {
  const back = { label: "History", run: () => go("history") };
  paint([pageTop("Submitted", back)]);
  host.firstChild.insertAdjacentHTML("beforeend", skeletonHtml("Loading…", 3));
  try {
    const data = await api("getInventorySession", { sessionId: route.sessionId });
    if (mine !== visit) return;
    if (data.session.status !== "submitted") { go("count", { sessionId: route.sessionId }, { replace: true }); return; }
    paintRecord(data, back);
  } catch (err) {
    if (mine === visit) paintError("Submitted", err, back);
  }
}

function paintRecord(data, back) {
  const session = data.session;
  const ordering = session.mode !== "inventory";
  const parts = [
    pageTop("Submitted", back),
    el("p", { class: "muted inv-store-name", text: storeChoiceLabel(session.store) + " · " + modeLabel(session.mode) }),
    notice("Submitted by " + (session.submittedByName || "someone") + ", " + formatChicagoWhen(session.submittedAt) + ".", "good"),
  ];
  if (session.portalSync !== "synced") {
    parts.push(notice(ordering ? "This is saved in B6 only. It has not been sent to Martin Bros, so the order still has to be placed there."
      : "This is saved in B6 only. It still has to be entered in the inventory site.", "warn"));
  }
  parts.push(el("div", { class: "inv-row" }, [csvButton(session, data, "count"), ordering ? csvButton(session, data, "order") : null]));
  if (ordering) {
    const lines = data.orderLines.filter((line) => line.orderQty > 0);
    parts.push(el("div", { class: "inv-total" }, [el("span", { text: "Estimated order total" }), el("strong", { text: money(session.orderTotal) }),
      el("span", { class: "inv-total-detail", text: lines.length + (lines.length === 1 ? " item, " : " items, ") + session.orderCases + " cases" })]));
    parts.push(el("div", { class: "card" }, lines.length ? lines.map((line) => recordRow(line.description,
      line.martinItem + " · " + line.packSize + (line.adjusted ? " · Adjusted" : ""), line.orderQty + " cs")) : [el("p", { class: "muted", text: "Nothing was ordered." })]));
  }
  data.areas.forEach((area) => {
    const rows = data.countRows.filter((row) => row.area === area.code);
    parts.push(el("details", { class: "card inv-past-area" }, [
      el("summary", { text: area.code + " " + area.name + " (" + rows.length + ")" }),
    ].concat(rows.map((row) => recordRow(row.description, row.itemNo + " · " + row.packSize,
      shortQty(row.cases) + " cs" + (caseCount(row.packSize) > 1 ? ", " + shortQty(row.each) + " ea" : ""))))));
  });
  paint(parts);
}

function recordRow(name, meta, value) {
  return el("div", { class: "inv-past-row" }, [el("div", {}, [el("span", { text: name }), el("span", { class: "inv-item-meta", text: meta })]), el("strong", { text: value })]);
}
