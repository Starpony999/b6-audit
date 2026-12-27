// Ziggi's Inventory / Order screens. Counting uses the shared List and Focus
// screen from inventory-app.js through the bridge it passes in.

import { api } from "./api.js";
import { storeChoiceLabel } from "./roles.js";
import { formatChicagoWhen, formatFriendlyDate } from "./dates.js";
import { skeletonHtml } from "./screen-cache.js";
import { createDraftSaver } from "./inventory-draft.js";
import { money, shortQty } from "./inventory-math.js";
import { inventoryStoreConfig, inventoryWorkflows, ZIGGIS_WORKFLOWS } from "./inventory-stores.js";
import { createInventoryLoader } from "./inventory-load.js";
import * as Z from "./ziggis-inventory-math.js";
import { buildXlsx, monthlySheetRows, monthlyXlsxName, bytesToBase64 } from "./ziggis-inventory-xlsx.js";

let B = null;
let loader = null;
let data = null;
let autoSend = "";

const workflowOf = (id) => ZIGGIS_WORKFLOWS.find((w) => w.id === id) || { id, label: id, vendor: "" };

export function resetZiggisInventory() {
  B = null; loader = null; data = null; autoSend = "";
}

export async function renderZiggisInventory(bridge) {
  B = bridge;
  const store = B.route.store;
  const view = B.route.inventoryView;
  const open = B.count();
  if ((view === "count" || view === "review") && open && open.custom && open.session.store === store && open.session.id === B.route.sessionId && data && data.store === store) {
    B.openCount({ session: open.session, custom: customFor(open.session) });
    return;
  }
  if (open) B.closeCount(false);
  const user = B.ctx.user;
  let painted = false;
  loader = createInventoryLoader({
    user, store, persist: !B.readOnly(),
    fetchData: (code) => api("getZiggisInventory", { store: code }),
    refreshData: (code) => api("refreshInventory", { store: code }),
    onData: (next) => {
      if (!bridge.alive()) return;
      data = next;
      if (view === "home") { paintHub(); painted = true; }
    },
  });
  data = loader.state.data;
  if (!data || view !== "home") {
    B.paint([B.pageTop("Inventory / Order"), B.storePicker(B.stores, store)]);
    B.host.firstChild.insertAdjacentHTML("beforeend", skeletonHtml("Loading…", 3));
  }
  try {
    if (view === "home" || !data) await loader.open();
    else loader.open().catch(() => {});
    if (!bridge.alive()) return;
    if (view === "count" || view === "review") await openSession(B.route.sessionId);
    else if (view === "settings") paintSettings();
    else if (view === "usage") paintUsage();
    else if (view === "history") paintHistory();
    else if (view === "record") await openRecord(B.route.sessionId);
    else if (!painted) paintHub();
  } catch (err) {
    if (bridge.alive()) B.paintError("Inventory / Order", err, view === "home" ? null : back());
  }
}

const back = () => ({ label: "Back", run: () => B.go("home") });
const settings = () => Z.normalizeZiggisSettings(data.store, data.settings);
const store = () => data.store;

function remember(patch) {
  data = Object.assign({}, data, patch);
  loader.state.data = data;
  if (!B.readOnly()) loader.update(data);
}

function field(label, input, hint) {
  return B.el("label", { class: "zig-field" }, [B.el("span", { text: label }), input, hint ? B.el("small", { class: "muted", text: hint }) : null]);
}

function numberInput(value, onchange, attrs) {
  const input = B.el("input", Object.assign({ type: "text", inputmode: "decimal", autocomplete: "off", value: value === null || value === undefined ? "" : String(value), disabled: B.readOnly() }, attrs || {}));
  input.addEventListener("input", () => {
    const raw = input.value.trim();
    const ok = raw === "" || /^(\d+\.?\d*|\.\d+)$/.test(raw);
    input.setAttribute("aria-invalid", String(!ok));
    if (ok) onchange(raw === "" ? null : Number(raw));
  });
  return input;
}

function fact(label, value) {
  return B.el("div", { class: "inv-fact" }, [B.el("span", { text: label }), B.el("strong", { text: value })]);
}

function download(name, blob) {
  const url = URL.createObjectURL(blob);
  const link = B.el("a", { href: url, download: name });
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---- hub ------------------------------------------------------------------

function hubCountdown() {
  const last = data.lastFrozen;
  if (!last) return null;
  const s = settings();
  const revel = (data.feed && data.feed.revel) || null;
  const items = Z.frozenItems(data.catalog, store());
  const inputs = {};
  const fresh = revel && revel.at && revel.at > last.at;
  items.forEach((item) => {
    const prev = last.inputs[item.id];
    if (!prev) return;
    inputs[item.id] = { unitsSold: fresh && revel.sold[item.id] !== undefined ? revel.sold[item.id] : prev.unitsSold, casesOnHand: prev.casesOnHand };
  });
  const lines = Z.frozenOrder(items, inputs, { revelDays: fresh ? revel.days : (last.revelDays || s.revelDays), targetWeeks: s.targetWeeks });
  return Z.frozenCountdown(lines, last.at, new Date());
}

function countdownBanner(cd) {
  if (!cd) return B.el("div", { class: "zig-countdown zig-countdown-none", role: "status", text: "Frozen Order countdown starts after the first frozen count with Units Sold." });
  return B.el("div", { class: "zig-countdown zig-countdown-" + cd.level, role: "status", "data-level": cd.level, text: cd.text });
}

function paintHub() {
  const { el, button } = B;
  const s = settings();
  const config = inventoryStoreConfig(store());
  const status = el("div", { "aria-live": "polite" });
  const hasItems = ZIGGIS_WORKFLOWS.some((w) => (data.catalog[w.id] || []).length);
  const parts = [B.pageTop("Inventory / Order"), B.storePicker(B.stores, store()), B.loadBar(loader)];
  if (data.loadNote) parts.push(el("p", { class: "muted", text: data.loadNote }));
  if (!hasItems) {
    parts.push(el("div", { class: "card" }, [el("strong", { text: "No item list yet" }),
      el("p", { class: "muted", text: data.canManage ? "Add this store's item list in Inventory Settings." : "An Admin needs to add this store's item list before you can count." })]));
  } else {
    parts.push(countdownBanner(hubCountdown()));
    const stage = Z.holidayStage(s, new Date());
    parts.push(el("p", { class: "muted zig-stage", text: config.label + " · Cups: " + Z.holidayStageLabel(stage) + (s.holiday.override ? " (set by hand)" : "") }));
    parts.push(el("div", { class: "inv-modes zig-modes" }, inventoryWorkflows(store()).map((w) => {
      const draft = data.drafts && data.drafts[w.id];
      const count = (data.catalog[w.id] || []).length;
      const node = el("button", { type: "button", class: "inv-mode", "data-workflow": w.id, disabled: !count || (B.readOnly() && !draft), onclick: async () => {
        if (draft) { B.go("count", { sessionId: draft.id }); return; }
        node.disabled = true;
        status.textContent = "";
        try {
          const made = await api("saveZiggisDraft", { store: store(), workflow: w.id, period: w.id === "monthly" ? Z.monthPeriod(new Date()) : undefined });
          B.go("count", { sessionId: made.session.id });
        } catch (err) { node.disabled = false; status.append(B.notice(err.message, "error")); }
      } }, [
        el("span", { class: "inv-mode-name", text: w.label }),
        el("span", { class: "inv-mode-detail", text: !count ? "No items yet." : draft ? "In progress · tap to resume" : w.detail }),
      ]);
      return node;
    })));
  }
  parts.push(status);
  parts.push(el("div", { class: "inv-row" }, [
    button("Inventory Settings", () => B.go("settings"), "secondary"),
    button("Daily Usage / Par Calculator", () => B.go("usage"), "secondary"),
    button("History", () => B.go("history"), "secondary"),
  ]));
  B.paint(parts);
}

// ---- counting -------------------------------------------------------------

function sourceItems(workflow) {
  const s = settings();
  const cat = data.catalog;
  if (workflow === "dry") return Z.dryItems(cat, s, new Date());
  if (workflow === "frozen") return Z.frozenItems(cat, store());
  if (workflow === "monthly") return Z.sortByLocation(cat.monthly).concat(cat.local.map((item) => Object.assign({}, item, { isLocal: true })));
  return Z.sortByLocation(cat[workflow] || []);
}

export function countItems(workflow, items) {
  const out = items.map((item) => {
    let area = Z.locationArea(item.location);
    let fields = ["On hand"];
    let meta = [];
    const loc = Z.parseLocation(item.location);
    if (loc) meta.push("#" + loc.code + " · Shelf " + loc.shelf);
    if (workflow === "dry") meta.push((item.caseQty || "?") + "/case" + (item.uom ? " · " + item.uom : ""));
    if (workflow === "frozen") {
      area = { code: "F" + String(item.category || "Frozen"), name: item.category || "Frozen" };
      fields = ["Unopened cases"];
      meta = [item.unitsPerCase + " per case"];
    }
    if (workflow === "milk" || workflow === "pepsi") {
      if (!loc) area = { code: "999", name: workflow === "milk" ? "Milk & Dairy" : "Pepsi" };
      if (item.uom) meta.push(item.uom);
    }
    if (workflow === "monthly") {
      fields = item.isLocal ? ["Qty"] : ["Storage", "On Floor"];
      if (item.isLocal) area = { code: "998", name: "Location Specific Items" };
      if (item.uom) meta.push(item.uom);
    }
    return {
      area: area.code, areaName: area.name, itemNo: item.id, description: item.name, fields, meta: meta.join(" · "),
      par: workflow !== "monthly" && workflow !== "frozen" && Z.num(item.par) !== null ? shortQty(item.par) : "",
      callout: item.callout || (item.coldFoam ? Z.COLD_FOAM_REMINDER : ""), source: item,
    };
  });
  return out;
}

function keyMap(items) {
  const map = {};
  items.forEach((item) => { map[item.itemNo] = item.area + "|" + item.itemNo; });
  return map;
}

function toScreen(counts, map) {
  const out = {};
  Object.keys(counts || {}).forEach((id) => { if (map[id]) out[map[id]] = counts[id]; });
  return out;
}

function byId(counts) {
  const out = {};
  Object.keys(counts || {}).forEach((key) => { out[key.slice(key.indexOf("|") + 1)] = counts[key]; });
  return out;
}

async function openSession(id) {
  const bridge = B;
  if (!id) { B.go("home", null, { replace: true }); return; }
  const reply = await api("getZiggisSession", { sessionId: id });
  if (!bridge.alive()) return;
  if (reply.session.status === "submitted") { B.go("record", { sessionId: id }, { replace: true }); return; }
  if (reply.session.status !== "draft") { B.go("home", null, { replace: true }); return; }
  const session = Object.assign({}, reply.session, { mode: reply.session.workflow === "monthly" ? "inventory" : "order" });
  const items = countItems(session.workflow, sourceItems(session.workflow));
  const saver = createDraftSaver({
    session, user: B.ctx.user, counts: toScreen(reply.counts, keyMap(items)), orders: reply.orders,
    send: B.readOnly() ? null : async (payload, opts) => {
      const r = await api("saveZiggisDraft", payload, opts);
      if (r.counts) r.counts = toScreen(r.counts, saver.map);
      return r;
    },
    onStatus: B.paintSaveStatus, onRemote: B.showRemote,
    onClosed: (err) => { if (B) { B.closeCount(true); B.paintError("Count", err, back()); } },
  });
  saver.map = keyMap(items);
  // Unsent numbers saved on this device may carry an old unit.
  const fixed = {};
  Object.keys(saver.counts).forEach((key) => {
    const itemId = key.slice(key.indexOf("|") + 1);
    if (saver.map[itemId]) fixed[saver.map[itemId]] = saver.counts[key];
  });
  saver.counts = fixed;
  B.openCount({ session, items, saver, custom: customFor(session) });
}

function customFor(session) {
  const w = workflowOf(session.workflow);
  return {
    title: w.label,
    banner: () => {
      const nodes = [B.el("p", { class: "zig-count-title", text: w.label + (session.period ? " · " + session.period : "") })];
      if (session.workflow === "frozen") {
        const cd = liveCountdown();
        if (cd) nodes.push(countdownBanner(cd));
        nodes.push(B.notice(Z.COLD_FOAM_REMINDER + ".", "warn"));
      }
      if (session.workflow === "dry" && Z.holidayStage(settings(), new Date()) === "rundown") nodes.push(B.notice(Z.RUNDOWN_CALLOUT + ".", "warn"));
      return B.el("div", { class: "zig-count-banner" }, nodes);
    },
    startEdit: (area) => startEdit(session, area),
    paintEdit: (state) => paintEdit(session, state),
    paintReview: (blank) => paintReview(session, blank),
  };
}

// ---- edit locations -------------------------------------------------------

function startEdit(session, area) {
  const open = B.count();
  const rows = open.items.filter((item) => item.area === area).map((item) => {
    const src = item.source;
    const loc = Z.parseLocation(src.location);
    return {
      id: src.replaces || src.id, item: src, name: src.name,
      unit: loc ? String(loc.unit) : "", shelf: loc ? String(loc.shelf) : "",
      par: Z.num(src.par) === null ? "" : String(Math.round(src.par * 100) / 100),
      usage: Z.num(src.dailyUsage) === null ? "" : String(Math.round(src.dailyUsage * 100) / 100),
    };
  });
  rows.forEach((r) => { r.start = { unit: r.unit, shelf: r.shelf, par: r.par, usage: r.usage }; });
  return { area, rows, order: rows.map((r) => r.id).join(",") };
}

// Works out what an Edit save changes. Exported for tests.
export function editChanges(rows, startOrder, others) {
  const touched = new Set();
  const shelfKey = (u, s) => Number(u) + ":" + Number(s);
  const reordered = rows.map((r) => r.id).join(",") !== startOrder;
  rows.forEach((r) => {
    const moved = r.unit !== r.start.unit || r.shelf !== r.start.shelf;
    if (reordered || moved) {
      if (r.start.unit !== "") touched.add(shelfKey(r.start.unit, r.start.shelf));
      if (r.unit !== "") touched.add(shelfKey(r.unit, r.shelf));
    }
  });
  const all = [];
  // Items already on a shelf this one moves into stay in front of it.
  (others || []).forEach((o) => {
    const loc = Z.parseLocation(o.location);
    if (loc && touched.has(shelfKey(loc.unit, loc.shelf))) all.push({ id: o.id, unit: loc.unit, shelf: loc.shelf });
  });
  rows.forEach((r) => {
    if (r.unit === "") { if (r.start.unit !== "") all.push({ id: r.id, unit: "" }); return; }
    all.push({ id: r.id, unit: Number(r.unit), shelf: Number(r.shelf || 1) });
  });
  const locations = Z.renumberLocations(all, Array.from(touched));
  const changes = {};
  const put = (id, k, v) => { (changes[id] = changes[id] || { id })[k] = v; };
  Object.keys(locations).forEach((id) => put(id, "location", locations[id]));
  rows.forEach((r) => {
    const target = r.item.id;
    if (r.par !== r.start.par) put(target, "par", r.par === "" ? null : Number(r.par));
    if (r.usage !== r.start.usage) put(target, "dailyUsage", r.usage === "" ? null : Number(r.usage));
  });
  return Object.values(changes);
}

function paintEdit(session, state) {
  const { el, button } = B;
  const status = el("p", { id: "invEditStatus", class: "inv-save", role: "status" });
  const list = el("ol", { class: "inv-edit-list" });
  const hasPar = session.workflow !== "monthly" && session.workflow !== "frozen";
  const preview = () => {
    try {
      const others = otherItems(session, state);
      const changes = editChanges(state.rows, state.order, others);
      const at = {};
      changes.forEach((c) => { if (c.location !== undefined) at[c.id] = c.location; });
      state.rows.forEach((r, i) => {
        const tag = list.querySelector('[data-loc="' + i + '"]');
        if (tag) tag.textContent = "Location " + ((at[r.id] !== undefined ? at[r.id] : r.item.location) || "none");
      });
      status.textContent = "";
    } catch (err) { status.textContent = err.message; }
  };
  state.rows.forEach((row, index) => {
    const handle = el("button", { type: "button", class: "inv-drag", "aria-label": "Drag to move " + row.name, text: "≡" });
    const box = (key, label, max) => {
      const input = el("input", { type: "text", inputmode: key === "unit" || key === "shelf" ? "numeric" : "decimal", maxlength: String(max), value: row[key],
        class: "inv-edit-par zig-edit-" + key, "aria-label": label + " for " + row.name, oninput: () => { row[key] = input.value.trim(); preview(); } });
      return el("label", { class: "inv-edit-field" }, [el("span", { text: label }), input]);
    };
    const li = el("li", { class: "inv-edit-row", "data-edit-index": String(index) }, [
      handle,
      el("div", { class: "inv-edit-info" }, [
        el("strong", { text: row.name }),
        el("p", { class: "inv-item-meta", "data-loc": String(index), text: "Location " + (row.item.location || "none") }),
        el("div", { class: "inv-edit-fields" }, [
          box("unit", "Unit", 2), box("shelf", "Shelf", 1),
          hasPar ? box("par", "Par / safety floor", 8) : null,
          hasPar ? box("usage", "Daily usage", 8) : null,
        ]),
      ]),
      el("div", { class: "inv-edit-moves" }, [
        el("button", { type: "button", class: "secondary inv-move", "data-move": "up", "aria-label": "Move " + row.name + " up", text: "▲", disabled: index === 0, onclick: () => B.moveEditRow(index, -1) }),
        el("button", { type: "button", class: "secondary inv-move", "data-move": "down", "aria-label": "Move " + row.name + " down", text: "▼", disabled: index === state.rows.length - 1, onclick: () => B.moveEditRow(index, 1) }),
      ]),
    ]);
    B.addDrag(handle, li, list);
    list.append(li);
  });
  const save = button("Save", async () => {
    for (const r of state.rows) {
      if (r.unit !== "" && (!/^\d{1,2}$/.test(r.unit) || Number(r.unit) < 1 || !/^\d?$/.test(r.shelf))) { status.textContent = "Unit for " + r.name + " should be 1–99 and shelf 0–9."; return; }
      for (const k of ["par", "usage"]) if (r[k] !== "" && !/^(\d+\.?\d*|\.\d+)$/.test(r[k])) { status.textContent = "Check the numbers for " + r.name + "."; return; }
    }
    let changes;
    try { changes = editChanges(state.rows, state.order, otherItems(session, state)); } catch (err) { status.textContent = err.message; return; }
    if (!changes.length) { B.leaveEdit(); return; }
    save.disabled = true;
    status.textContent = "Saving…";
    try {
      const reply = await api("saveZiggisItems", { store: store(), changes });
      remember({ catalog: reply.catalog });
      const open = B.count();
      const items = countItems(session.workflow, sourceItems(session.workflow));
      const before = byId(open.saver.counts);
      await open.saver.flush();
      open.saver.map = keyMap(items);
      open.saver.counts = toScreen(before, open.saver.map);
      const activeId = String(open.activeKey || "").split("|")[1];
      open.activeKey = open.saver.map[activeId] || "";
      B.setItems(items);
      B.leaveEdit();
      B.flashSaved("Saved");
    } catch (err) { save.disabled = false; status.textContent = err.message; }
  }, "inv-save-edit");
  B.paint([
    el("div", { class: "inv-count-bar" }, [button("← Cancel", B.leaveEdit, "secondary inv-back"),
      el("div", { class: "inv-count-head" }, [el("div", { class: "inv-count-title" }, [el("strong", { text: "Edit locations" })])])]),
    el("p", { class: "muted inv-hint", text: "Locations are Unit, Shelf (1 = top), then position 10, 20, 30… Reorder or change the unit and shelf; positions renumber on Save." }),
    list,
    el("div", { class: "inv-bar inv-edit-bar" }, [status, button("Cancel", B.leaveEdit, "secondary"), save]),
  ]);
  B.host.querySelector(".inv").classList.add("inv-counting", "inv-editing");
  preview();
}

function otherItems(session, state) {
  const here = new Set(state.rows.map((r) => r.id));
  const names = new Set(state.rows.map((r) => r.item.name.toLowerCase()));
  const list = session.workflow === "dry" ? data.catalog.dry : data.catalog[session.workflow] || [];
  return Z.sortByLocation(list.filter((item) => !here.has(item.id) && !names.has(item.name.toLowerCase())));
}

// ---- review ---------------------------------------------------------------

function frozenInputs(items, counts, orders) {
  const revel = (data.feed && data.feed.revel) || {};
  const last = data.lastFrozen || {};
  const inputs = {};
  items.forEach((item) => {
    const typed = Z.num(orders["s:" + item.id]);
    const fed = Z.num((revel.sold || {})[item.id]);
    const prev = last.inputs && last.inputs[item.id] ? last.inputs[item.id].unitsSold : null;
    inputs[item.id] = {
      unitsSold: typed !== null ? typed : fed !== null ? fed : (prev || 0),
      casesOnHand: Z.num((counts[item.id] || {}).c) || 0,
      manual: Z.num(orders[item.id]),
    };
  });
  return inputs;
}

function frozenOpts(orders) {
  const s = settings();
  const revel = (data.feed && data.feed.revel) || {};
  return { revelDays: Z.num(orders._days) || revel.days || s.revelDays, targetWeeks: Z.num(orders._weeks) || s.targetWeeks };
}

function liveCountdown() {
  const open = B.count();
  if (!open) return null;
  const items = Z.frozenItems(data.catalog, store());
  const counts = byId(open.saver.counts);
  if (!Object.keys(counts).length) return hubCountdown();
  const lines = Z.frozenOrder(items.filter((i) => counts[i.id]), frozenInputs(items, counts, open.saver.orders), frozenOpts(open.saver.orders));
  return Z.frozenCountdown(lines, new Date(), new Date());
}

function linesFor(session) {
  const open = B.count();
  const counts = byId(open.saver.counts);
  const orders = open.saver.orders;
  const s = settings();
  const items = open.items.map((i) => i.source);
  const hand = {};
  items.forEach((i) => { hand[i.id] = Z.num((counts[i.id] || {}).c) || 0; });
  if (session.workflow === "dry") return Z.dryOrder(items, hand, orders, s);
  if (session.workflow === "frozen") return Z.frozenOrder(items, frozenInputs(items, counts, orders), frozenOpts(orders));
  return Z.vendorOrder(items, hand, orders, session.workflow === "milk" ? s.milkDays : s.pepsiDays);
}

function orderControl(line, saver, refresh) {
  const { el, button } = B;
  const badge = el("span", { class: "inv-badge inv-badge-adjusted", text: "Manual" });
  let now = line;
  const input = numberInput(line.orderQty, (v) => set(v === null ? null : Math.ceil(v)), { inputmode: "numeric", "aria-label": "Order for " + line.name, maxlength: "5" });
  input.addEventListener("blur", () => { input.value = String(now.orderQty); });
  const undo = button("Use suggested", () => { set(null); input.value = String(now.orderQty); }, "inv-undo");
  const show = () => { badge.hidden = !now.overridden; undo.hidden = !now.overridden || B.readOnly(); };
  function set(v) {
    saver.setOrder(line.id, v === line.suggested && v !== null ? null : v);
    now = refresh().find((l) => l.id === line.id) || line;
    show();
  }
  const step = (by) => () => { const v = Math.max(0, now.orderQty + by); input.value = String(v); set(v); };
  show();
  return {
    badge, node: el("div", {}, [el("div", { class: "inv-order" }, [
      el("span", { class: "zig-order-label", text: "Order" }),
      button("−", step(-1), "secondary inv-step", { "aria-label": "One less " + line.name, disabled: B.readOnly() }), input,
      button("+", step(1), "secondary inv-step", { "aria-label": "One more " + line.name, disabled: B.readOnly() }),
    ]), undo]),
    sync(next) { now = next; line = Object.assign({}, line, { suggested: next.suggested }); if (document.activeElement !== input) input.value = String(next.orderQty); show(); },
  };
}

function paintReview(session, blank) {
  const { el, button } = B;
  const w = workflowOf(session.workflow);
  const open = B.count();
  const saver = open.saver;
  const parts = [
    B.pageTop("Review " + w.label, { label: "Back to count", run: () => B.go("count", { sessionId: session.id }) }),
    el("p", { class: "muted inv-store-name", text: storeChoiceLabel(store()) + (session.period ? " · " + session.period : "") }),
    B.saveLine(),
  ];
  if (blank) parts.push(blank);
  const status = el("div", { "aria-live": "polite" });
  if (session.workflow === "monthly") parts.push(...monthlyReview(session, saver));
  else if (session.workflow === "frozen") parts.push(...frozenReview(session, saver));
  else parts.push(...simpleReview(session, saver));

  let saved = null;
  const ensureSaved = async () => {
    if (saved) return saved;
    await saver.flush();
    const batch = saver.pending();
    const orders = Object.assign({}, batch.orders);
    if (session.workflow === "frozen") {
      // Lock in the sales and weeks this order was built from.
      const opts = frozenOpts(saver.orders);
      orders._days = opts.revelDays;
      orders._weeks = opts.targetWeeks;
      linesFor(session).forEach((l) => { orders["s:" + l.id] = l.unitsSold; });
    }
    saved = await api("submitZiggisSession", { sessionId: session.id, counts: batch.counts, orders });
    saver.forget();
    return saved;
  };
  const finish = () => { B.closeCount(true); B.go("record", { sessionId: session.id }, { replace: true }); };
  const submit = button(session.workflow === "monthly" ? "Save " + session.period + " inventory" : "Save order", async () => {
    submit.disabled = true;
    status.textContent = "";
    try { await ensureSaved(); finish(); }
    catch (err) { submit.disabled = false; status.append(B.notice(err.message, "error")); }
  }, "inv-submit", { disabled: B.readOnly() });
  if (w.vendor) {
    parts.push(portalPanel(w, async () => {
      const done = await ensureSaved();
      autoSend = done.session.id;
      finish();
      return null;
    }, () => linesFor(session)));
  }
  parts.push(status, submit);
  parts.push(button("Throw away this count", async () => {
    if (!window.confirm("Throw away this count? Everything entered so far will be gone.")) return;
    try { await api("saveZiggisDraft", { sessionId: session.id, discard: true }); B.closeCount(true); B.go("home"); }
    catch (err) { status.append(B.notice(err.message, "error")); }
  }, "secondary zig-discard", { disabled: B.readOnly() }));
  B.paint(parts);
}

function simpleReview(session, saver) {
  const { el, button } = B;
  const s = settings();
  const top = el("div", { class: "inv-total" });
  const list = el("div", { class: "inv-lines" });
  let showAll = session.workflow !== "dry";
  const search = el("input", { type: "search", placeholder: "Find an item", "aria-label": "Find an item", oninput: () => fill() });
  const refresh = () => {
    const lines = linesFor(session);
    const ordered = lines.filter((l) => l.orderQty > 0);
    top.textContent = "";
    top.append(el("span", { text: session.workflow === "dry" ? "Cases to order" : "Units to order" }), el("strong", { text: String(Z.orderCaseTotal(lines)) }),
      el("span", { class: "inv-total-detail", text: ordered.length + (ordered.length === 1 ? " item" : " items") +
        (session.workflow === "dry" ? " · " + s.daysToSecondDelivery + " days to 2nd delivery · " + s.bufferPct + "% buffer" : "") }));
    return lines;
  };
  const filters = el("div", { class: "inv-filters" }, [
    button("Ordering (> 0)", () => { showAll = false; fill(); }, "inv-filter"),
    button("All items", () => { showAll = true; fill(); }, "inv-filter"),
  ]);
  function fill() {
    const lines = refresh();
    filters.children[0].setAttribute("aria-pressed", String(!showAll));
    filters.children[1].setAttribute("aria-pressed", String(showAll));
    const q = search.value.trim().toLowerCase();
    list.textContent = "";
    const shown = lines.filter((l) => (showAll || l.orderQty > 0 || l.callout) && (!q || l.name.toLowerCase().includes(q)));
    shown.forEach((l) => {
      const ctl = orderControl(l, saver, refresh);
      list.append(el("article", { class: "inv-line" }, [
        el("div", { class: "inv-item-head" }, [el("h3", { text: l.name }), ctl.badge]),
        l.callout ? el("p", { class: "zig-callout", text: l.callout + " (buffer " + l.bufferPct + "%)" }) : null,
        el("div", { class: "inv-facts" }, [fact("On hand", shortQty(l.onHand)), fact("Par", shortQty(l.par)), fact("Suggested", String(l.suggested))]),
        el("p", { class: "inv-item-meta", text: "Daily usage " + shortQty(l.dailyUsage) + (l.caseQty ? " · " + l.caseQty + " per case" : "") + (l.uom ? " · " + l.uom : "") }),
        ctl.node,
      ]));
    });
    if (!shown.length) list.append(el("p", { class: "muted", text: "Nothing to order." }));
  }
  fill();
  const extra = session.workflow === "dry" ? button("Daily Usage / Par Calculator", () => B.go("usage"), "secondary") : null;
  return [top, extra, filters, search, list];
}

function palletNode(lines) {
  const { el } = B;
  const m = Z.palletMeter(lines, settings());
  const label = { under: "Below target", "in-range": "In target range", over: "Above target" }[m.status];
  const bar = (value, max, cls) => el("div", { class: "zig-meter-track" }, [el("div", { class: "zig-meter-fill " + cls, style: "width:" + Math.min(100, (value / max) * 100).toFixed(1) + "%" })]);
  return el("div", { class: "card zig-pallet zig-pallet-" + m.status, role: "status" }, [
    el("strong", { text: "Full Pallet Meter" }),
    el("p", { text: "Total Cases: " + m.cases + " · target " + m.min + "–" + m.max + " · " + label }),
    bar(m.cases, m.max, ""),
    el("p", { text: "Total Cubic Feet: " + m.cubicFeet + " of " + m.capacity + " cu ft (" + m.cubePct + "%)" + (m.pallets > 1 ? " · " + m.pallets + " pallets" : "") }),
    bar(m.cubicFeet, m.capacity, m.cubePct > 100 ? "is-over" : ""),
    m.missingCube ? el("p", { class: "muted", text: m.missingCube + " items have no cubic-foot size." }) : null,
  ]);
}

function frozenReview(session, saver) {
  const { el, button } = B;
  const items = B.count().items.map((i) => i.source);
  const opts = frozenOpts(saver.orders);
  const bannerBox = el("div");
  const meterBox = el("div");
  const list = el("div", { class: "inv-lines" });
  const cards = {};
  const refresh = () => {
    const lines = linesFor(session);
    bannerBox.textContent = "";
    bannerBox.append(countdownBanner(Z.frozenCountdown(lines, new Date(), new Date())));
    meterBox.textContent = "";
    meterBox.append(palletNode(lines));
    lines.forEach((l) => { if (cards[l.id]) cards[l.id](l); });
    return lines;
  };
  const weeks = numberInput(opts.targetWeeks, (v) => { if (v > 0) { saver.setOrder("_weeks", v); refresh(); } }, { id: "zigTargetWeeks" });
  const days = numberInput(opts.revelDays, (v) => { if (v > 0) { saver.setOrder("_days", Math.round(v)); refresh(); } }, { id: "zigRevelDays" });
  const revel = data.feed && data.feed.revel;
  const importStatus = el("div", { "aria-live": "polite" });
  const file = el("input", { type: "file", accept: ".csv,text/csv", id: "zigRevelFile", disabled: B.readOnly(), onchange: async () => {
    importStatus.textContent = "";
    const f = file.files && file.files[0];
    if (!f) return;
    try {
      const got = Z.readRevelCsv(await f.text(), items);
      Object.keys(got.sold).forEach((id) => saver.setOrder("s:" + id, got.sold[id]));
      draw();
      importStatus.append(B.notice("Filled in " + got.matched + " items." + (got.missing.length ? " Not found: " + got.missing.join(", ") + "." : ""), got.matched ? "good" : "warn"));
    } catch (err) { importStatus.append(B.notice(err.message, "error")); }
  } });
  function draw() {
    list.textContent = "";
    Object.keys(cards).forEach((k) => delete cards[k]);
    let category = null;
    linesFor(session).forEach((l) => {
      if (l.category !== category) { category = l.category; list.append(el("h2", { class: "zig-cat", text: category || "Frozen" })); }
      const facts = el("div", { class: "inv-facts" });
      const ctl = orderControl(l, saver, refresh);
      const sold = numberInput(l.unitsSold, (v) => { saver.setOrder("s:" + l.id, v === null ? 0 : v); refresh(); }, { "aria-label": "Units sold for " + l.name, class: "zig-sold" });
      const card = el("article", { class: "inv-line" }, [
        el("div", { class: "inv-item-head" }, [el("h3", { text: l.name }), ctl.badge]),
        el("p", { class: "inv-item-meta", text: l.unitsPerCase + " per case · " + shortQty(l.casesOnHand) + " unopened cases on hand" }),
        l.coldFoam ? el("p", { class: "zig-callout", text: Z.COLD_FOAM_REMINDER }) : null,
        field("Units Sold", sold),
        facts, ctl.node,
      ]);
      cards[l.id] = (n) => {
        facts.textContent = "";
        facts.append(fact("Cases/week", shortQty(n.casesPerWeek)), fact("Weeks on hand", n.weeksOnHand === null ? "–" : shortQty(n.weeksOnHand)), fact("Suggested", String(n.suggested)));
        card.classList.toggle("zig-low", n.low);
        ctl.sync(n);
      };
      list.append(card);
    });
    refresh();
  }
  draw();
  const controls = el("div", { class: "card zig-grid" }, [
    field("Target Weeks", weeks, "Weeks of product to have after this order."),
    field("Days in Revel", days),
  ]);
  const sales = el("div", { class: "card" }, [
    el("strong", { text: "Units Sold" }),
    el("p", { class: "muted", text: revel ? "Loaded from Revel " + formatChicagoWhen(revel.at) + " CT. Change any item that ran out early." : "Enter Units Sold from the Revel Product Mix report, or import its CSV." }),
    el("label", { for: "zigRevelFile", text: "Import Revel Product Mix CSV" }), file, importStatus,
  ]);
  return [bannerBox, controls, meterBox, sales, list];
}

function monthlyReview(session, saver) {
  const { el } = B;
  const feed = (data.feed && data.feed.prices) || {};
  const last = Z.lastMonthTotals(data.monthlyHistory, session.period);
  const totalsBox = el("div");
  const snap = () => {
    const overrides = {};
    data.catalog.local.forEach((i) => { const v = Z.num(saver.orders["p:" + i.id]); if (v !== null) overrides[i.id] = v; });
    return Z.monthlySnapshot(data.catalog, byId(saver.counts), session.period, { feed, overrides });
  };
  const refresh = () => { totalsBox.textContent = ""; totalsBox.append(totalsTable(snap().totals, last)); };
  const local = el("div", { class: "card" }, [
    el("strong", { text: "Location-Specific / Prairie Farms Milk Prices" }),
    el("p", { class: "muted", text: Object.keys(feed).length ? "Prices come from the latest store invoices. Type over one to override it." : "Invoice prices will fill in here once store email is connected. Type over any price to override it." }),
  ]);
  data.catalog.local.forEach((item) => {
    const priced = Z.localPrice(item, feed, saver.orders["p:" + item.id]);
    const input = numberInput(priced.price, (v) => { saver.setOrder("p:" + item.id, v); refresh(); }, { "aria-label": "Price for " + item.name });
    const src = priced.source === "invoice" ? "Invoice " + formatFriendlyDate(priced.at) : priced.source === "manual" ? "Overridden" : "Saved price";
    local.append(field(item.name + (item.uom ? " (" + item.uom + ")" : ""), input, src + (item.type ? "" : " · no category, not in totals")));
  });
  refresh();
  return [totalsBox, data.catalog.local.length ? local : null, el("p", { class: "muted", text: "Saving locks these prices and totals for " + session.period + ". You can export or email the workbook next." })];
}

function totalsTable(totals, last) {
  const { el } = B;
  const journal = Z.monthlyJournal(totals, last);
  const row = (cells, tag) => el("tr", {}, cells.map((c) => el(tag || "td", { text: c })));
  const body = journal.map((j) => row([j.label, money(j.current), last ? money(j.last) : "–", last ? money(j.diff) : "–"]));
  body.push(row(["Total", money(totals.total), last ? money(last.totals.total) : "–", last ? money(Math.round((totals.total - last.totals.total) * 100) / 100) : "–"], "th"));
  return el("div", { class: "card zig-scroll" }, [el("table", { class: "zig-table" }, [
    el("thead", {}, [row(["", "This Month", "Last Month" + (last ? " (" + last.period + ")" : ""), "Difference"], "th")]),
    el("tbody", {}, body),
  ])]);
}

// ---- portals and CSV ------------------------------------------------------

function portalPanel(w, sessionId, lines) {
  const { el, button } = B;
  const portal = Z.PORTALS[w.vendor];
  const status = el("div", { "aria-live": "polite", class: "zig-portal-status" });
  const progress = el("progress", { class: "inv-progress", hidden: true, "aria-label": "Sending to " + portal.name });
  const send = button(portal.action, () => {
    if (!lines().some((l) => l.orderQty > 0)) { status.textContent = ""; status.append(B.notice("There is nothing to order.", "warn")); return; }
    if (!window.confirm(portal.action + "? Wait here until it confirms.")) return;
    run();
  }, "zig-portal", { disabled: B.readOnly() });
  async function run() {
    send.disabled = true;
    progress.hidden = false;
    status.textContent = "";
    status.append(B.notice("Sending to " + portal.name + "… please wait for confirmation."));
    try {
      const id = await sessionId();
      if (!id) return;
      const end = await Z.waitForPortal(() => api("submitZiggisPortal", { sessionId: id }), () => api("submitZiggisPortal", { sessionId: id }), {
        onState: (st) => { status.textContent = ""; status.append(B.notice(st.text + (st.phase === "unavailable" && w.vendor === "goldseal" ? " Use Download CSV for now." : ""), st.ok ? "good" : st.done ? "warn" : "")); },
      });
      if (!end.ok) send.disabled = false;
    } catch (err) { send.disabled = false; status.textContent = ""; status.append(B.notice(err.message, "error")); }
    progress.hidden = true;
  }
  const csv = w.vendor === "goldseal" ? button("Download CSV", () => {
    const now = lines();
    download(Z.goldSealCsvName(store(), w.id, new Date()), new Blob([Z.goldSealCsv(now)], { type: "text/csv;charset=utf-8" }));
    const missing = Z.missingProductIds(now);
    if (missing.length) { status.textContent = ""; status.append(B.notice("Left out, no Gold Seal product ID: " + missing.join(", "), "warn")); }
  }, "secondary zig-csv") : null;
  const card = el("div", { class: "card zig-portal-card" }, [el("div", { class: "inv-row" }, [send, csv]), progress, status]);
  card.runNow = () => run();
  return card;
}

// ---- history and records --------------------------------------------------

function paintHistory() {
  const { el } = B;
  const rows = (data.history || []).map((h) => el("button", { type: "button", class: "inv-mode", onclick: () => B.go("record", { sessionId: h.id }) }, [
    el("span", { class: "inv-mode-name", text: workflowOf(h.workflow).label + (h.period ? " " + h.period : "") }),
    el("span", { class: "inv-mode-detail", text: formatChicagoWhen(h.submittedAt) + " CT · " + (h.submittedByName || "") + " · " + (h.totals ? money(h.totals.total) : h.cases + " ordered") }),
  ]));
  B.paint([B.pageTop("History", back()), rows.length ? el("div", { class: "inv-modes" }, rows) : B.notice("Nothing saved yet.")]);
}

async function openRecord(id) {
  const bridge = B;
  const reply = await api("getZiggisSession", { sessionId: id });
  if (!bridge.alive()) return;
  const { el, button } = B;
  const s = reply.session;
  const snap = reply.snapshot || {};
  const w = workflowOf(s.workflow);
  const parts = [B.pageTop(w.label + (s.period ? " " + s.period : ""), back()),
    el("p", { class: "muted", text: "Saved " + formatChicagoWhen(s.submittedAt) + " CT by " + (s.submittedByName || "someone") })];
  if (s.workflow === "monthly") {
    const last = Z.lastMonthTotals(data.monthlyHistory, s.period);
    snap.rows = Z.sortByLocation(snap.rows || []);
    parts.push(totalsTable(snap.totals, last));
    const bytes = () => buildXlsx(s.period, monthlySheetRows(snap, last, storeChoiceLabel(store())));
    const status = el("div", { "aria-live": "polite" });
    const exp = button("Export .xlsx", () => download(monthlyXlsxName(store(), s.period), new Blob([bytes()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })), "secondary");
    const mail = button("Email Corporate + Evan", () => {
      status.textContent = "";
      if (!data.emailReady) { status.append(B.notice("Email recipients aren't set up yet. Use Export .xlsx for now.", "warn")); return; }
      const yes = button("Yes, send email", async () => {
        yes.disabled = true;
        try {
          const r = await api("emailZiggisMonthly", { sessionId: s.id, confirmed: true, xlsx: bytesToBase64(bytes()) });
          status.textContent = "";
          status.append(B.notice("Emailed " + formatChicagoWhen(r.emailedAt) + " CT.", "good"));
        } catch (err) { yes.disabled = false; status.append(B.notice(err.message, "error")); }
      });
      status.append(el("div", { class: "inv-notice inv-notice-warn", role: "alertdialog", "aria-label": "Confirm email" }, [
        el("p", { text: "Email the " + s.period + " monthly inventory workbook to corporate and Evan?" + (s.emailedAt ? " It was already emailed " + formatChicagoWhen(s.emailedAt) + " CT." : "") }),
        el("div", { class: "inv-row" }, [yes, button("Cancel", () => { status.textContent = ""; }, "secondary")]),
      ]));
    }, null, { disabled: B.readOnly() });
    parts.push(el("div", { class: "card" }, [el("div", { class: "inv-row" }, [exp, mail]), status]));
  } else {
    const lines = snap.lines || [];
    parts.push(el("div", { class: "inv-total" }, [el("span", { text: "Ordered" }), el("strong", { text: String(s.cases) }),
      el("span", { class: "inv-total-detail", text: lines.length + " items" + (snap.cubicFeet !== undefined ? " · " + snap.cubicFeet + " cu ft" : "") })]));
    if (w.vendor) {
      const panel = portalPanel(w, async () => s.id, () => lines);
      parts.push(panel);
      if (autoSend === s.id) { autoSend = ""; setTimeout(() => panel.runNow(), 0); }
    }
    parts.push(el("div", { class: "card" }, lines.map((l) => el("p", { class: "inv-area-row" }, [el("span", { text: l.name }), el("strong", { text: String(l.orderQty) })]))));
  }
  B.paint(parts);
}

// ---- daily usage ----------------------------------------------------------

function paintUsage() {
  const { el, button } = B;
  const counts = data.dryCounts || [];
  const parts = [B.pageTop("Daily Usage / Par Calculator", back())];
  if (counts.length < 2) {
    parts.push(B.notice("Save at least two Dry Order counts, 7 or more days apart, to work out daily usage."));
    B.paint(parts);
    return;
  }
  const pick = (id, chosen) => {
    const sel = el("select", { id, onchange: () => draw() }, counts.map((c) => el("option", { value: c.id, text: formatChicagoWhen(c.at) + " CT" })));
    sel.value = chosen;
    return sel;
  };
  const older = counts.find((c) => Z.daysBetween(c.at, counts[0].at) >= Z.MIN_USAGE_DAYS) || counts[counts.length - 1];
  const a = pick("zigUsageA", older.id);
  const b = pick("zigUsageB", counts[0].id);
  const recv = el("input", { type: "checkbox", checked: true, onchange: () => draw() });
  const out = el("div");
  parts.push(el("div", { class: "card zig-grid" }, [field("First count", a), field("Second count", b),
    el("label", { class: "zig-check" }, [recv, el("span", { text: "Add what was ordered on the first count" })])]), out);
  function draw() {
    out.textContent = "";
    try {
      const res = Z.dailyUsageFromCounts(data.catalog.dry, counts.find((c) => c.id === a.value), counts.find((c) => c.id === b.value), { includeReceived: recv.checked });
      const status = el("div", { "aria-live": "polite" });
      const apply = (withPar) => async () => {
        if (!window.confirm("Update " + res.rows.length + " items?")) return;
        try {
          const reply = await api("saveZiggisItems", { store: store(), changes: res.rows.map((r) => Object.assign({ id: r.id, dailyUsage: r.dailyUsage }, withPar ? { par: r.par } : {})) });
          remember({ catalog: reply.catalog });
          status.textContent = "";
          status.append(B.notice("Updated.", "good"));
        } catch (err) { status.append(B.notice(err.message, "error")); }
      };
      out.append(el("p", { text: res.days + " days between counts. Suggested Par is " + Z.PAR_DAYS + " days of usage." }),
        el("div", { class: "inv-row" }, [button("Apply daily usage", apply(false), null, { disabled: B.readOnly() }), button("Apply usage and Par", apply(true), "secondary", { disabled: B.readOnly() })]),
        status,
        el("div", { class: "card zig-scroll" }, [el("table", { class: "zig-table" }, [
          el("thead", {}, [el("tr", {}, ["Item", "Now/day", "New/day", "New Par"].map((t) => el("th", { text: t })))]),
          el("tbody", {}, res.rows.map((r) => el("tr", {}, [r.name, shortQty(r.currentUsage), shortQty(r.dailyUsage), shortQty(r.par)].map((t) => el("td", { text: t }))))),
        ])]));
    } catch (err) { out.append(B.notice(err.message, "warn")); }
  }
  draw();
  B.paint(parts);
}

// ---- settings -------------------------------------------------------------

function paintSettings() {
  const { el, button } = B;
  const s = JSON.parse(JSON.stringify(settings()));
  const numField = (label, key, hint, obj) => {
    const target = obj || s;
    return field(label, numberInput(target[key], (v) => { target[key] = v === null ? "" : v; }, { "data-setting": key }), hint);
  };
  const dateField = (label, key) => {
    const input = el("input", { type: "date", value: "2026-" + s.holiday[key], "data-setting": "holiday-" + key, disabled: B.readOnly(),
      onchange: () => { s.holiday[key] = input.value.slice(5); } });
    return field(label, input, "Month and day repeat every year.");
  };
  const override = el("select", { id: "zigHolidayOverride", disabled: B.readOnly(), onchange: () => { s.holiday.override = override.value; } },
    [el("option", { value: "", text: "Automatic (use the dates)" })].concat(Z.HOLIDAY_STAGES.map((st) => el("option", { value: st.id, text: "Override: " + st.label }))));
  override.value = s.holiday.override;
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((name, i) => {
    const box = el("input", { type: "checkbox", checked: s.preload.days.includes(i), disabled: B.readOnly(), onchange: () => {
      s.preload.days = box.checked ? s.preload.days.concat(i) : s.preload.days.filter((d) => d !== i);
    } });
    return el("label", { class: "zig-check" }, [box, el("span", { text: name })]);
  });
  const hour = el("select", { disabled: B.readOnly(), onchange: () => { s.preload.hour = Number(hour.value); } },
    Array.from({ length: 24 }, (_, h) => el("option", { value: String(h), text: ((h % 12) || 12) + ":00 " + (h < 12 ? "AM" : "PM") + " CT" })));
  hour.value = String(s.preload.hour);
  const inc = el("input", { type: "checkbox", checked: s.includeFrozenInDry, disabled: B.readOnly(), onchange: () => { s.includeFrozenInDry = inc.checked; } });
  const status = el("div", { "aria-live": "polite" });
  const save = button("Save settings", async () => {
    status.textContent = "";
    save.disabled = true;
    try {
      const clean = Z.normalizeZiggisSettings(store(), s);
      const reply = await api("saveZiggisSettings", { store: store(), settings: clean });
      remember({ settings: reply.settings });
      status.append(B.notice("Settings saved.", "good"));
    } catch (err) { status.append(B.notice(err.message, "error")); }
    save.disabled = false;
  }, "inv-submit", { disabled: B.readOnly() });
  const section = (title, kids) => el("section", { class: "card" }, [el("h2", { class: "zig-h2", text: title }), el("div", { class: "zig-grid" }, kids)]);
  const parts = [
    B.pageTop("Inventory Settings", back()),
    el("p", { class: "muted", text: storeChoiceLabel(store()) + " · Cups now: " + Z.holidayStageLabel(Z.holidayStage(settings(), new Date())) }),
    section("Holiday Cups", [
      dateField("Pre-Holiday Run-Down starts", "rundown"), dateField("Holiday Active starts", "holiday"), dateField("Back to Regular", "regular"),
      field("Manual override", override),
      numField("Run-down buffer %", "rundownBufferPct", "Buffer used on regular cups during run-down.", s.holiday),
    ]),
    section("Frozen Order", [
      numField("Target cases, minimum", "frozenMin"), numField("Target cases, maximum", "frozenMax"),
      numField("Default Target Weeks", "targetWeeks"), numField("Default days in Revel", "revelDays"),
    ]),
    section("Dry Order", [
      numField("Days to 2nd Delivery", "daysToSecondDelivery"), numField("Buffer %", "bufferPct"),
      el("label", { class: "zig-check" }, [inc, el("span", { text: "Also show frozen items on the Dry Order" })]),
    ]),
    section("Milk and Pepsi", [numField("Milk order covers (days)", "milkDays"), numField("Pepsi order covers (days)", "pepsiDays")]),
    el("section", { class: "card" }, [el("h2", { class: "zig-h2", text: "Pre-load schedule" }),
      el("p", { class: "muted", text: "Fresh items and prices load before these count or order days." }),
      el("div", { class: "zig-days" }, days), field("Time", hour)]),
    status, save,
  ];
  if (data.canManage && !B.readOnly()) parts.push(importCard());
  B.paint(parts);
}

function importCard() {
  const { el, button } = B;
  const status = el("div", { "aria-live": "polite" });
  const input = el("input", { id: "zigCatalogFile", type: "file", accept: ".json,application/json", onchange: async () => {
    status.textContent = "";
    const f = input.files && input.files[0];
    if (!f) return;
    try {
      const catalog = JSON.parse(await f.text());
      const summary = ["dry", "frozen", "milk", "pepsi", "monthly", "local"].map((k) => (catalog[k] || []).length + " " + k).join(", ");
      const load = button("Replace the item list", async () => {
        load.disabled = true;
        try {
          await api("importZiggisCatalog", { store: store(), catalog });
          remember(await api("getZiggisInventory", { store: store() }));
          status.textContent = "";
          status.append(B.notice("Item list loaded.", "good"));
        } catch (err) { load.disabled = false; status.append(B.notice(err.message, "error")); }
      });
      status.append(el("p", { text: f.name + ": " + summary }), load);
    } catch (err) { status.append(B.notice("That file is not an item list.", "error")); }
  } });
  return el("div", { class: "card" }, [el("strong", { text: "Item list (Admin)" }), el("label", { for: "zigCatalogFile", text: "Item list file" }), input, status]);
}
