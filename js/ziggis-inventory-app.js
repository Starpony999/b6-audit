// Ziggi's Inventory / Order screens. Counting uses the shared List and Focus
// screen from inventory-app.js through the bridge it passes in.

import { api } from "./api.js";
import { storeChoiceLabel } from "./roles.js";
import { formatChicagoWhen, formatFriendlyDate } from "./dates.js";
import { skeletonHtml } from "./screen-cache.js";
import { createDraftSaver } from "./inventory-draft.js";
import { money, shortQty } from "./inventory-math.js";
import { inventoryStoreConfig, inventoryWorkflows, ZIGGIS_WORKFLOWS } from "./inventory-stores.js";
import { createInventoryLoader, writeLoaded } from "./inventory-load.js";
import * as Z from "./ziggis-inventory-math.js";
import { buildXlsx, monthlySheetRows, monthlyXlsxName, bytesToBase64 } from "./ziggis-inventory-xlsx.js";

let B = null;
let loader = null;
let data = null;
let autoSend = "";

const workflowOf = (id) => ZIGGIS_WORKFLOWS.find((w) => w.id === id) || { id, label: id, vendor: "" };

export function resetZiggisInventory() {
  B = null; loader = null; data = null; autoSend = ""; parDraft = null; knownUnitNames = {};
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
      data = newestUnitNames(next);
      if (data !== next && loader) {
        loader.state.data = data;
        if (!bridge.readOnly()) writeLoaded(user, store, data);
      }
      if (view === "home") { paintHub(); painted = true; }
      else applyUnitNamesToScreen();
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
    const ok = raw === "" || (attrs && attrs.allowNegative ? /^-?(\d+\.?\d*|\.\d+)$/ : /^(\d+\.?\d*|\.\d+)$/).test(raw);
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
  if (workflow === "monthly") return cat.local.map((item) => Object.assign({}, item, { isLocal: true })).concat(Z.sortByLocation(cat.monthly));
  return Z.sortByLocation(cat[workflow] || []);
}

export function countItems(workflow, items, milkWindow) {
  const out = items.map((item) => {
    let area = Z.locationArea(item.location, data && data.unitNames);
    const shownUnit = Z.parseLocation(item.location);
    if (shownUnit && savedUnitName(shownUnit.unit)) area = Object.assign({}, area, { name: unitLabel(shownUnit.unit) });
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
      fields = ["Storage", "On Floor"];
      if (item.isLocal) area = { code: "000", name: unitLabel(0) };
      if (item.uom) meta.push(item.uom);
    }
    const savedSplits = workflow === "monthly" ? caseSplits() : {};
    const split = workflow === "monthly" ? Z.caseSplitFor(savedSplits, item.id) : null;
    const savedSplit = Object.prototype.hasOwnProperty.call(savedSplits, item.id) ? savedSplits[item.id] : null;
    return {
      area: area.code, areaName: area.name, itemNo: item.id, description: item.name, fields, meta: meta.join(" · "),
      splitSheetUnit: savedSplit ? savedSplit.sheetUnit : null,
      caseSplit: split ? Object.assign({ label: split.label, perCase: split.perCase, caseLabel: split.caseLabel || "Case", sheetUnit: split.sheetUnit }, split.legacy ? { legacy: true } : {}) : null,
      par: workflow !== "monthly" && workflow !== "frozen" && Z.num(shownPar(workflow, item, milkWindow)) !== null ? shortQty(shownPar(workflow, item, milkWindow)) : "",
      callout: item.callout || (item.coldFoam ? Z.COLD_FOAM_REMINDER : ""), source: item,
    };
  });
  if (workflow === "monthly") return withCountBoxes(orderUnitZero(withExtraLocations(withFloorSection(out, data && data.floorOrder))));
  return out;
}


// Review totals include default counts for entries still blank, matching submit.
function countsWithDefaults(counts) {
  const defaults = countDefaults();
  if (!Object.keys(defaults).length) return counts;
  const boxes = countBoxes();
  const extras = extraLocations();
  const out = Object.assign({}, counts);
  const blank = (v) => v === null || v === undefined || v === "";
  const sideBlank = (e, floor) => floor
    ? blank(e.e) && blank(e.fc) && blank(e.fp)
    : blank(e.c) && blank(e.sc) && blank(e.sp);
  const fill = (holder, mapKey, sumKey, defs, list, split) => {
    if (!defs) return holder;
    const copy = Object.assign({}, holder);
    if (list && list.length >= 2) {
      const map = Object.assign({}, copy[mapKey] || {});
      let changed = false;
      list.forEach((b) => {
        const cur = map[b.id];
        if (cur && typeof cur === "object" && (!blank(cur.c) || !blank(cur.sc) || !blank(cur.sp))) return;
        const d = defs[b.id];
        if (!d) return;
        map[b.id] = Object.assign({}, d);
        changed = true;
      });
      if (changed) {
        copy[mapKey] = map;
        copy[sumKey] = Z.boxesSum(map, split);
      }
      return copy;
    }
    if (!sideBlank(copy, sumKey === "e")) return copy;
    const d = defs[""];
    if (!d) return copy;
    if (d.c !== undefined) copy[sumKey] = d.c;
    if (d.sc !== undefined) copy[sumKey === "e" ? "fc" : "sc"] = d.sc;
    if (d.sp !== undefined) copy[sumKey === "e" ? "fp" : "sp"] = d.sp;
    if (copy[sumKey] === undefined && (d.sc !== undefined || d.sp !== undefined) && split) copy[sumKey] = Z.splitQuantity(d.sc ?? null, d.sp ?? null, split);
    return copy;
  };
  const splits = caseSplits();
  Object.keys(defaults).forEach((id) => {
    const defs = defaults[id];
    const splitSetting = splits[id];
    const split = splitSetting && splitSetting.on && splitSetting.label && splitSetting.perCase > 0 ? splitSetting : null;
    let entry = out[id] && typeof out[id] === "object" ? Object.assign({}, out[id]) : { c: null, e: null };
    const item = (data.catalog.monthly || []).find((i) => String(i.id) === id);
    const local = (data.catalog.local || []).some((i) => String(i.id) === id);
    let spot = "999";
    if (local) spot = "000";
    else if (item) {
      const loc = Z.parseLocation(item.location);
      spot = loc ? String(loc.unit).padStart(3, "0") : "999";
    }
    entry = fill(entry, "b", "c", defs[spot], boxes[id] && boxes[id][spot], split);
    entry = fill(entry, "fb", "e", defs.FLOOR, boxes[id] && boxes[id].FLOOR, split);
    (extras[id] || []).forEach((x) => {
      const espot = Z.extraAreaCode(x) + "~" + x.slot;
      if (!defs[espot]) return;
      const xmap = Object.assign({}, entry.x || {});
      xmap[x.slot] = fill(xmap[x.slot] && typeof xmap[x.slot] === "object" ? xmap[x.slot] : { c: null }, "b", "c", defs[espot], boxes[id] && boxes[id][espot], split);
      entry.x = xmap;
    });
    out[id] = entry;
  });
  return out;
}

function countBoxes() {
  return Z.normalizeCountBoxes(data && data.countBoxes);
}

function boxSpotOf(item) {
  if (item.floorOnly) return "FLOOR";
  if (item.extraLoc) return item.area + "~" + item.extraLoc;
  return item.area;
}

function countDefaults() {
  const saved = data && data.countDefaults;
  return saved && typeof saved === "object" ? saved : {};
}

function withCountBoxes(out) {
  const boxes = countBoxes();
  const defaults = countDefaults();
  if (!Object.keys(boxes).length && !Object.keys(defaults).length) return out;
  return out.map((item) => {
    const id = String(item.itemNo);
    const spot = boxSpotOf(item);
    const list = boxes[id] && boxes[id][spot];
    const defs = defaults[id] && defaults[id][spot];
    let next = item;
    if (list && list.length >= 2) next = Object.assign({}, next, { countBoxes: list, boxSpot: spot });
    if (defs && typeof defs === "object" && Object.keys(defs).length) next = Object.assign({}, next, { countDefaults: defs, boxSpot: spot });
    return next;
  });
}


// ---- count boxes and default counts ---------------------------------------
// Per item and spot, stored with the extra-locations settings.

function editSpotOf(state, row) {
  if (state.floor) return "FLOOR";
  if (row.extraLoc) return state.area + "~" + row.extraLoc;
  return state.area;
}

function editItemId(row) {
  return String(row.item && row.item.id ? row.item.id : row.id);
}

function spotKey(id, spot) {
  return id + "|" + spot;
}

function initSpotSettings(state) {
  state.spotBoxes = {};
  state.spotDefaults = {};
  const boxes = countBoxes();
  const defaults = countDefaults();
  const spots = state.floor ? ["FLOOR"] : null;
  state.rows.forEach((row) => {
    const id = editItemId(row);
    const spot = editSpotOf(state, row);
    const key = spotKey(id, spot);
    const list = boxes[id] && boxes[id][spot];
    state.spotBoxes[key] = list ? list.map((b) => ({ id: b.id, label: b.label || "" })) : [];
    const defs = defaults[id] && defaults[id][spot];
    state.spotDefaults[key] = defs ? JSON.parse(JSON.stringify(defs)) : {};
  });
  state.spotStart = JSON.stringify({ b: state.spotBoxes, d: state.spotDefaults });
  void spots;
}

function spotSettingsChanged(state) {
  if (!state.spotBoxes) return false;
  return JSON.stringify({ b: state.spotBoxes, d: state.spotDefaults }) !== state.spotStart;
}

function boxEntryFilled(entry, floor, boxId) {
  if (!entry || typeof entry !== "object") return false;
  const map = floor ? entry.fb : entry.b;
  if (boxId && map && typeof map === "object") {
    const part = map[boxId];
    return !!(part && typeof part === "object" && ["c", "sc", "sp"].some((k) => part[k] !== null && part[k] !== undefined && part[k] !== ""));
  }
  if (floor) return ["e", "fc", "fp"].some((k) => entry[k] !== null && entry[k] !== undefined && entry[k] !== "");
  return ["c", "sc", "sp"].some((k) => entry[k] !== null && entry[k] !== undefined && entry[k] !== "");
}

function spotCountEntry(state, row) {
  const open = B.count();
  if (!open || !open.saver) return {};
  const id = editItemId(row);
  if (state.floor) {
    const base = open.items.find((i) => !i.floorOnly && String(i.itemNo) === id);
    return open.saver.counts[base ? base.area + "|" + id : ""] || {};
  }
  if (row.extraLoc) return open.saver.counts[state.area + "|" + Z.extraRowId(id, row.extraLoc)] || {};
  const base = open.items.find((i) => !i.floorOnly && !i.extraLoc && String(i.itemNo) === id);
  return open.saver.counts[base ? base.area + "|" + id : state.area + "|" + id] || {};
}

function splitForEdit(id) {
  const setting = caseSplits()[id];
  return setting && setting.on && setting.label && setting.perCase > 0 ? setting : null;
}

function countBoxEditor(session, state, row) {
  const { el, button } = B;
  const id = editItemId(row);
  const spot = editSpotOf(state, row);
  const key = spotKey(id, spot);
  const box = el("div", { class: "zig-box-edit", "data-boxes-for": key });
  const split = splitForEdit(id);
  const draw = () => {
    box.textContent = "";
    const list = state.spotBoxes[key] || (state.spotBoxes[key] = []);
    const defs = state.spotDefaults[key] || (state.spotDefaults[key] = {});
    const boxIds = list.length >= 2 ? list.map((b) => b.id) : [""];
    if (list.length >= 2) box.append(el("p", { class: "zig-extra-title", text: "Count boxes" }));
    list.forEach((b, index) => {
      const label = el("input", {
        type: "text", class: "zig-box-label", maxlength: "15", value: b.label || "",
        placeholder: "Box " + (index + 1), "aria-label": "Label for count box " + (index + 1) + " of " + row.name,
      });
      label.addEventListener("input", () => { b.label = label.value.slice(0, 15); });
      const remove = button("Remove", () => {
        const entry = spotCountEntry(state, row);
        if (boxEntryFilled(entry, !!state.floor, b.id) || (list.length === 2 && boxEntryFilled(entry, !!state.floor, list[1 - index].id) && false)) {
          if (!window.confirm(row.name + " already has a count in this box. Remove the box and drop only that count?")) return;
        }
        list.splice(index, 1);
        if (defs[b.id]) delete defs[b.id];
        if (list.length < 2) {
          const kept = list[0];
          if (kept && defs[kept.id]) { defs[""] = defs[kept.id]; delete defs[kept.id]; }
          state.spotBoxes[key] = kept ? [kept] : [];
          state.spotCollapse = state.spotCollapse || {};
          state.spotCollapse[key] = kept ? kept.id : "";
        }
        draw();
      }, "secondary zig-box-remove");
      box.append(el("div", { class: "zig-box-row", "data-box-id": b.id || "new" }, [label, remove]));
    });
    box.append(button("Add another count box", () => {
      const nextId = () => {
        let n = 1;
        const used = new Set(list.map((b) => b.id));
        while (used.has("b" + n)) n += 1;
        return "b" + n;
      };
      if (list.length < 2) {
        list.push({ id: "b1", label: "" }, { id: "b2", label: "" });
        if (defs[""]) { defs.b1 = defs[""]; delete defs[""]; }
      } else list.push({ id: nextId(), label: "" });
      draw();
    }, "secondary zig-box-add"));
    box.append(el("p", { class: "zig-extra-title", text: "Default count" }));
    boxIds.forEach((bid, index) => {
      const d = defs[bid] || {};
      const name = bid ? Z.boxLabel(list[index], index) : "";
      const fields = [];
      const num = (field, labelText, value) => {
        const input = el("input", { type: "text", inputmode: "decimal", class: "zig-default-input", value: value === undefined || value === null ? "" : String(value), "aria-label": labelText + " default for " + row.name + (name ? " " + name : "") });
        input.addEventListener("input", () => {
          const cur = Object.assign({}, defs[bid] || {});
          const v = input.value.trim();
          if (v === "") delete cur[field]; else cur[field] = v;
          if (Object.keys(cur).length) defs[bid] = cur; else delete defs[bid];
        });
        fields.push(el("label", { class: "inv-edit-field" }, [el("span", { text: labelText }), input]));
      };
      if (split) {
        num("sc", split.caseLabel || "Case", d.sc);
        num("sp", split.label, d.sp);
      } else num("c", state.floor ? "On Floor" : "Storage", d.c);
      box.append(el("div", { class: "zig-default-row", "data-default-box": bid || "one" }, [
        name ? el("span", { class: "zig-count-box-label", text: name }) : null,
        ...fields,
      ].filter(Boolean)));
    });
  };
  draw();
  return box;
}

async function saveSpotSettings(state) {
  if (!spotSettingsChanged(state)) return;
  const start = JSON.parse(state.spotStart || "{\"b\":{},\"d\":{}}");
  const keys = new Set(Object.keys(state.spotBoxes).concat(Object.keys(start.b || {})));
  for (const key of keys) {
    const now = JSON.stringify({ b: state.spotBoxes[key] || [], d: state.spotDefaults[key] || {} });
    const was = JSON.stringify({ b: (start.b || {})[key] || [], d: (start.d || {})[key] || {} });
    if (now === was) continue;
    const at = key.indexOf("|");
    const id = key.slice(0, at);
    const spot = key.slice(at + 1);
    const boxes = (state.spotBoxes[key] || []).map((b) => ({ id: b.id || "", label: b.label || "" }));
    const defaults = {};
    Object.keys(state.spotDefaults[key] || {}).forEach((bid) => {
      const d = state.spotDefaults[key][bid] || {};
      const one = {};
      ["c", "sc", "sp"].forEach((k) => { if (d[k] !== undefined && d[k] !== "") one[k] = Number(d[k]); });
      defaults[bid] = one;
    });
    const reply = await api("saveZiggisCountBoxes", { store: store(), id, spot, boxes, defaults });
    remember({ extraLocations: reply.extraLocations || {}, unit0Order: reply.unit0Order || [], countBoxes: reply.countBoxes || {}, countDefaults: reply.countDefaults || {}, extraLocationsRevision: reply.extraLocationsRevision });
  }
}

// ---- extra storage locations ----------------------------------------------
// An item can have extra storage locations. Each extra is its own row in the
// walk of the area it is in, with its own Storage entry (screen key
// area|id~slot). The item's own row keeps the primary location and its entry.

function extraLocations() {
  return Z.normalizeExtraLocations(data && data.extraLocations);
}

function unit0Order() {
  return data && Array.isArray(data.unit0Order) ? data.unit0Order.map(String) : [];
}

function rowIdOf(item) {
  return item.extraLoc ? Z.extraRowId(item.itemNo, item.extraLoc) : String(item.itemNo);
}

function extraPlaces(items) {
  const places = {};
  items.forEach((item) => { if (item.extraLoc && !item.floorOnly) places[rowIdOf(item)] = item.area; });
  return places;
}

function withExtraLocations(out) {
  const extras = extraLocations();
  if (!Object.keys(extras).length) return out;
  const base = new Map();
  out.forEach((item) => { if (!item.floorOnly && !base.has(String(item.itemNo))) base.set(String(item.itemNo), item); });
  const rows = [];
  Object.keys(extras).forEach((id) => {
    const item = base.get(id);
    if (!item) return;
    extras[id].forEach((x) => {
      const area = Z.extraAreaCode(x);
      rows.push(Object.assign({}, item, {
        area, areaName: unitLabel(x.unit), extraLoc: x.slot, extra: x, storageOnly: true,
        meta: ["#" + Z.extraLocationCode(x) + " · Shelf " + x.shelf].concat(item.source && item.source.uom ? [item.source.uom] : []).join(" · "),
      }));
    });
  });
  if (!rows.length) return out;
  // Numbered units: each extra sits at its own location number.
  const numbered = rows.filter((r) => r.area !== "000").sort((a, b) => Z.extraSortKey(a.extra) - Z.extraSortKey(b.extra));
  numbered.forEach((row) => {
    let at = -1;
    for (let i = 0; i < out.length; i += 1) {
      const item = out[i];
      if (item.floorOnly || item.extraLoc || item.area !== row.area) continue;
      if (Z.locationSortKey(item.source && item.source.location) > Z.extraSortKey(row.extra)) { at = i; break; }
    }
    if (at === -1) {
      for (let i = out.length - 1; i >= 0; i -= 1) {
        if (!out[i].floorOnly && out[i].area === row.area) { at = i + 1; break; }
      }
    }
    if (at === -1) {
      // A unit that has no items of its own yet: keep units in number order.
      at = out.length;
      const unit = Number(row.area);
      for (let i = 0; i < out.length; i += 1) {
        const item = out[i];
        if (item.floorOnly) { if (unit < 99) { at = i; break; } continue; }
        const a = Number(item.area);
        if (item.area === "999" || item.area === FLOOR_AREA || a > unit || (a === 99 && unit !== 99)) { at = i; break; }
      }
    }
    // Keep extras already placed at the same spot in order.
    while (at < out.length && out[at].extraLoc && out[at].area === row.area && Z.extraSortKey(out[at].extra) <= Z.extraSortKey(row.extra)) at += 1;
    out = out.slice(0, at).concat([row], out.slice(at));
  });
  // Unit 0: the saved Unit 0 order, otherwise after the Unit 0 items.
  const zero = rows.filter((r) => r.area === "000");
  if (zero.length) {
    const inZero = out.filter((item) => !item.floorOnly && item.area === "000" && !item.extraLoc);
    const byKey = new Map();
    inZero.forEach((item) => byKey.set(String(item.itemNo), item));
    zero.forEach((row) => byKey.set(rowIdOf(row), row));
    const ordered = [];
    unit0Order().forEach((key) => { if (byKey.has(key) && !ordered.includes(byKey.get(key))) ordered.push(byKey.get(key)); });
    inZero.forEach((item) => { if (!ordered.includes(item)) ordered.push(item); });
    zero.sort((a, b) => Z.extraSortKey(a.extra) - Z.extraSortKey(b.extra)).forEach((row) => { if (!ordered.includes(row)) ordered.push(row); });
    const rest = out.filter((item) => !(!item.floorOnly && item.area === "000"));
    out = ordered.concat(rest);
  }
  return out;
}

// Monthly Inventory: Storage and On Floor are two separate counts of the same
// item (c and e). Storage areas show only Storage; the On Floor section, after
// the regular units and before Unit 99, shows only On Floor, in its own order.
// The floor order is kept by item id, so moving shelves never changes it.
export const FLOOR_AREA = "FLOOR";

export function floorEligible(items) {
  return items.filter((item) => !item.floorOnly && !item.extraLoc && item.fields && item.fields.length === 2 && item.fields[1] === "On Floor");
}

export function floorListIds(items, floorOrder) {
  const eligible = floorEligible(items).map((item) => item.itemNo);
  if (!floorOrder || !Array.isArray(floorOrder.ids)) return eligible;
  const known = new Set(eligible);
  const removed = new Set((floorOrder.removed || []).map(String));
  const saved = floorOrder.ids.map(String).filter((id, i, all) => known.has(id) && all.indexOf(id) === i);
  const extra = eligible.filter((id) => saved.indexOf(id) === -1 && !removed.has(id));
  return saved.concat(extra);
}

function withFloorSection(out, floorOrder) {
  // Unit 0 starts the monthly walk at every store.
  out = out.filter((item) => item.area === "000").concat(out.filter((item) => item.area !== "000"));
  out.forEach((item) => { if (item.fields.length === 2) item.storageOnly = true; });
  const byId = new Map(floorEligible(out).map((item) => [item.itemNo, item]));
  const floor = floorListIds(out, floorOrder).map((id) => {
    const base = byId.get(id);
    return Object.assign({}, base, { area: FLOOR_AREA, areaName: "On Floor", floorOnly: true, storageOnly: false });
  });
  if (!floor.length) return out;
  let at = out.findIndex((item) => item.area === "099");
  if (at === -1) at = out.findIndex((item) => item.area === "999");
  if (at === -1) at = out.length;
  return out.slice(0, at).concat(floor, out.slice(at));
}


// Unit 0 mixes the P-U items with regular items and extra locations placed in
// Unit 0. P-U items without a location number keep their sheet order first;
// everything with a Unit 0 location number follows by shelf and position.
// A saved Unit 0 order (from reordering in Edit) wins where it lists rows.
function orderUnitZero(out) {
  const zero = out.filter((item) => !item.floorOnly && item.area === "000");
  if (zero.length < 2) return out;
  const located = (item) => (item.extraLoc ? true : !!Z.parseLocation(item.source && item.source.location));
  const sortKey = (item) => (item.extraLoc ? Z.extraSortKey(item.extra) : Z.locationSortKey(item.source && item.source.location));
  const unlocated = zero.filter((item) => !located(item));
  const placed = zero.map((item, i) => ({ item, i })).filter((x) => located(x.item))
    .sort((a, b) => (sortKey(a.item) - sortKey(b.item)) || (a.i - b.i)).map((x) => x.item);
  let ordered = unlocated.concat(placed);
  const saved = unit0Order();
  if (saved.length) {
    const byKey = new Map(ordered.map((item) => [rowIdOf(item), item]));
    const fromSaved = [];
    saved.forEach((key) => { const item = byKey.get(key); if (item && !fromSaved.includes(item)) fromSaved.push(item); });
    ordered = fromSaved.concat(ordered.filter((item) => !fromSaved.includes(item)));
  }
  let at = 0;
  return out.map((item) => (!item.floorOnly && item.area === "000" ? ordered[at++] : item));
}

// Milk shows the Par for the order window picked on that Milk Order.
function shownPar(workflow, item, milkWindow) {
  return workflow === "milk" ? Z.milkPar(item, milkWindow || Z.nextMilkWindow(new Date())) : item.par;
}

// The milk order window for the open count: the one saved with the draft, or
// the next upcoming order day.
function milkWindowNow() {
  const open = B && B.count();
  return Z.milkWindowFromOrders(open && open.saver ? open.saver.orders : null, new Date());
}

function milkItems(session) {
  return countItems(session.workflow, sourceItems(session.workflow), session.workflow === "milk" ? milkWindowNow() : undefined);
}

function milkWindowPicker(session, onPick) {
  const { el } = B;
  const active = milkWindowNow();
  const group = el("div", { class: "zig-milk-window", role: "group", "aria-label": "Milk order day" });
  Z.MILK_WINDOWS.forEach((w) => {
    group.append(el("button", {
      type: "button", class: "zig-milk-window-btn", "data-milk-window": w.id, "aria-pressed": String(w.id === active), text: w.label,
      disabled: B.readOnly(),
      onclick: () => (onPick ? onPick(w.id) : pickMilkWindow(session, w.id)),
    }));
  });
  return el("div", { class: "zig-milk-window-box" }, [
    group,
    el("p", { class: "muted zig-milk-window-copy", text: Z.milkWindow(active).copy + "." }),
  ]);
}

function pickMilkWindow(session, id) {
  const open = B.count();
  if (!open || !open.saver || session.workflow !== "milk") return;
  if (milkWindowNow() === id && Z.num(open.saver.orders[Z.MILK_WINDOW_KEY]) !== null) return;
  open.saver.setOrder(Z.MILK_WINDOW_KEY, Z.milkWindow(id).code);
  const items = milkItems(session);
  const activeId = String(open.activeKey || "").split("|")[1];
  open.saver.map = keyMap(items);
  B.setItems(items);
  if (activeId && open.saver.map[activeId]) open.activeKey = open.saver.map[activeId];
  B.paintCount();
}

function keyMap(items) {
  const map = {};
  items.forEach((item) => { if (!item.floorOnly && !item.extraLoc) map[item.itemNo] = item.area + "|" + item.itemNo; });
  return map;
}

// places: extra row -> area, for the monthly count. Other lists have none.
let screenPlaces = {};

function toScreen(counts, map) {
  return Z.countsToScreen(counts, map, screenPlaces);
}

function byId(counts) {
  return Z.countsFromScreen(counts);
}

// Moves screen counts to the keys their rows use now (after a location change).
function remapScreenCounts(counts, map, items) {
  const places = extraPlaces(items);
  const fixed = {};
  Object.keys(counts || {}).forEach((key) => {
    const rowId = key.slice(key.indexOf("|") + 1);
    const parsed = Z.splitRowId(rowId);
    if (parsed.slot) {
      if (places[rowId] !== undefined) fixed[places[rowId] + "|" + rowId] = counts[key];
      return;
    }
    if (map[rowId]) fixed[map[rowId]] = counts[key];
  });
  return fixed;
}

async function openSession(id) {
  const bridge = B;
  if (!id) { B.go("home", null, { replace: true }); return; }
  const reply = await api("getZiggisSession", { sessionId: id });
  if (!bridge.alive()) return;
  if (reply.session.status === "submitted") { B.go("record", { sessionId: id }, { replace: true }); return; }
  if (reply.session.status !== "draft") { B.go("home", null, { replace: true }); return; }
  const session = Object.assign({}, reply.session, { mode: reply.session.workflow === "monthly" ? "inventory" : "order" });
  let items = countItems(session.workflow, sourceItems(session.workflow));
  screenPlaces = session.workflow === "monthly" ? extraPlaces(items) : {};
  const saver = createDraftSaver({
    session, user: B.ctx.user, localSplit: session.workflow === "monthly", counts: toScreen(reply.counts, keyMap(items)), orders: reply.orders,
    restoreLegacy: session.workflow === "monthly" ? (name, entry) => {
      const id = Z.splitRowId(name.slice(name.indexOf("|") + 1)).id;
      const splits = caseSplits();
      const setting = Object.prototype.hasOwnProperty.call(splits, id) ? splits[id] : null;
      if (!setting || !(setting.perCase > 0) || !entry || !["sc", "sp", "fc", "fp"].some((k) => entry[k] !== undefined)) return entry;
      const item = (data.catalog.monthly || []).concat(data.catalog.local || []).find((i) => String(i.id) === id);
      const out = Object.assign({}, entry);
      delete out.legacySplitEntry;
      if (setting.sheetUnit === "smaller" && item && !Z.isCaseUnit(item.uom)) {
        const server = (reply.counts || {})[id] || {};
        [["storage", "sc", "sp", "sv"], ["floor", "fc", "fp", "fv"]].forEach(([side, a, b, marker]) => {
          const raw = Z.rawSide(entry, side);
          if (!raw || entry[marker] === 2) return;
          const currentRaw = Z.rawSide(server, side);
          // A side already shown to the earlier screen in migrated form stays as it is.
          if (currentRaw && currentRaw.cases === raw.cases && currentRaw.parts === raw.parts) return;
          out[a] = null;
          out[b] = Z.splitCases(raw.cases, raw.parts, setting.perCase);
        });
      }
      return out;
    } : null,
    send: B.readOnly() ? null : async (payload, opts) => {
      const r = await api("saveZiggisDraft", Object.assign({}, payload, { splitVersion: 2 }), opts);
      if (r.counts) r.counts = toScreen(r.counts, saver.map);
      return r;
    },
    onStatus: B.paintSaveStatus, onRemote: B.showRemote,
    onClosed: (err) => { if (B) { B.closeCount(true); B.paintError("Count", err, back()); } },
  });
  saver.readSession = async () => {
    const r = await api("getZiggisSession", { sessionId: id }, { fresh: true, background: true });
    if (r && r.counts) return Object.assign({}, r, { counts: toScreen(r.counts, saver.map) });
    return r;
  };
  if (session.workflow === "milk") items = countItems("milk", sourceItems("milk"), Z.milkWindowFromOrders(saver.orders, new Date()));
  saver.map = keyMap(items);
  screenPlaces = session.workflow === "monthly" ? extraPlaces(items) : {};
  // Unsent numbers saved on this device may carry an old unit.
  saver.counts = remapScreenCounts(saver.counts, saver.map, items);
  B.openCount({ session, items, saver, custom: customFor(session) });
}

function customFor(session) {
  const w = workflowOf(session.workflow);
  return {
    title: w.label,
    search: true,
    banner: () => {
      const nodes = [B.el("p", { class: "zig-count-title", text: w.label + (session.period ? " · " + session.period : "") })];
      if (session.workflow === "frozen") {
        const cd = liveCountdown();
        if (cd) nodes.push(countdownBanner(cd));
        nodes.push(B.notice(Z.COLD_FOAM_REMINDER + ".", "warn"));
      }
      if (session.workflow === "dry" && Z.holidayStage(settings(), new Date()) === "rundown") nodes.push(B.notice(Z.RUNDOWN_CALLOUT + ".", "warn"));
      if (session.workflow === "milk") nodes.push(milkWindowPicker(session));
      return B.el("div", { class: "zig-count-banner" }, nodes);
    },
    startEdit: (area) => startEdit(session, area === "998" && session.workflow === "monthly" ? "000" : area),
    editFound: (key) => {
      const open = B && B.count();
      if (!open || B.readOnly()) return false;
      const found = open.items.find((i) => i.area + "|" + rowIdOf(i) === key);
      if (!found) return false;
      // On Floor repeats the storage items. Location edits open the item's storage area
      // when it has no location; otherwise the On Floor editor stays on that item.
      if (found.floorOnly && Z.parseLocation(found.source && found.source.location)) {
        open.area = FLOOR_AREA;
        open.edit = startEdit(session, FLOOR_AREA);
        open.edit.focusId = found.itemNo;
        paintEdit(session, open.edit);
        const row = Array.from(B.host.querySelectorAll("[data-floor-id]")).find((n) => n.getAttribute("data-floor-id") === String(found.itemNo));
        if (row) revealEditRow(row);
        return true;
      }
      const item = open.items.find((i) => !i.floorOnly && i.itemNo === found.itemNo);
      return item ? showInEdit(session, item, null) : false;
    },
    jumpEdit: (key) => {
      const open = B && B.count();
      if (!open || !open.edit || B.readOnly()) return "Edit is not open.";
      const item = open.items.find((i) => !i.floorOnly && i.area + "|" + rowIdOf(i) === key);
      if (!item) return "That item is no longer here.";
      const state = open.edit;
      const id = editIdOf(item);
      if (state.area === item.area && (state.removed || []).indexOf(id) !== -1) return "This item is marked for removal here. Save or cancel those changes first.";
      if (showInEdit(session, item, state)) {
        open.searchedKey = key;
        return "";
      }
      return state.saving ? "Wait for this area to finish saving." : "You have unsaved changes in this area. Save or cancel them before opening another area.";
    },
    paintEdit: (state) => paintEdit(session, state),
    paintReview: (blank) => paintReview(session, blank),
    remoteChanged: (changes) => {
      if (!changes || !changes.background || session.workflow !== "milk" || !B) return;
      if ((changes.orders || []).indexOf(Z.MILK_WINDOW_KEY) === -1) return;
      const open = B.count();
      if (!open) return;
      const next = milkItems(session);
      open.items = next;
      open.required = next;
      open.saver.map = keyMap(next);
      const win = milkWindowNow();
      Array.from(B.host.querySelectorAll("[data-milk-window]")).forEach((n) => n.setAttribute("aria-pressed", String(n.getAttribute("data-milk-window") === win)));
      Array.from(B.host.querySelectorAll(".zig-milk-window-copy")).forEach((n) => { n.textContent = Z.milkWindow(win).copy + "."; });
      const byKey = new Map(next.map((item) => [item.area + "|" + item.itemNo, item]));
      Array.from(B.host.querySelectorAll(".inv-item, .inv-focus-card")).forEach((card) => {
        const item = byKey.get(card.getAttribute("data-key"));
        const meta = card.querySelector(".inv-item-meta");
        if (!item || !meta) return;
        let tag = meta.querySelector(".inv-par");
        if (!item.par) { if (tag) tag.remove(); return; }
        if (!tag) { tag = B.el("span", { class: "inv-par" }); meta.append(tag); }
        tag.textContent = "Par " + item.par;
      });
    },
  };
}

// ---- storage unit names ----------------------------------------------------
// Labels only. Nothing here changes a unit number, a location, or a count.
const UNIT_NAME_MAX = 30;
let knownUnitNames = {};

function cleanUnitName(value) {
  return String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f]/g, " ").trim();
}

function caseSplits() {
  return Z.normalizeCaseSplits(data && data.caseSplits, data && data.catalog);
}

function savedUnitName(unit) {
  const names = data && data.unitNames;
  const key = String(unit);
  if (!names || typeof names !== "object" || !Object.prototype.hasOwnProperty.call(names, key)) return "";
  return typeof names[key] === "string" ? names[key].trim() : "";
}

function areaUnit(area) {
  const text = String(area == null ? "" : area);
  if (!/^0\d\d$/.test(text)) return 0;
  return Number(text);
}

function unitLabel(unit) {
  const name = savedUnitName(unit);
  return "Unit " + Number(unit) + (name ? " \u00b7 " + name : "");
}

function namedUnitForLocation(location) {
  const loc = Z.parseLocation(location);
  return loc && savedUnitName(loc.unit) ? unitLabel(loc.unit) : "";
}

// An older answer that arrives after a newer save must not bring back the old name.
function newestUnitNames(next) {
  if (!next || !next.store || !next.unitNames || typeof next.unitNames !== "object") return next;
  const revision = Number(next.unitNamesRevision) || 0;
  const known = knownUnitNames[next.store];
  if (known && revision < known.revision) {
    return Object.assign({}, next, { unitNames: known.names, unitNamesRevision: known.revision });
  }
  knownUnitNames[next.store] = { names: next.unitNames, revision };
  return next;
}

// Change only the labels on the open screen. The count, its saver, and the
// inputs a counter is using are left exactly as they are.
function applyUnitNamesToScreen(session) {
  if (!B || !data) return;
  const host = B.host;
  const open = B.count();
  const changes = [];
  if (open && open.custom && open.session.store === data.store && (!session || open.session.id === session.id)) {
    const seen = {};
    (open.items || []).concat(open.required || []).forEach((item) => {
      const unit = areaUnit(item.area);
      if ((!unit && item.area !== "000") || item.floorOnly) return;
      const before = item.areaName || "";
      const after = unitLabel(unit);
      if (before !== after) {
        if (!seen[item.area]) { changes.push({ code: item.area, before, after }); seen[item.area] = true; }
        item.areaName = after;
      }
    });
  }
  if (!host) return;
  const swap = (node, rules) => {
    if (!node) return;
    const text = node.textContent || "";
    for (const rule of rules) {
      if (text.indexOf(rule[0]) === 0 && (rule[2] ? text.length === rule[0].length || text.slice(rule[0].length).indexOf(rule[2]) === 0 : true)) {
        node.textContent = rule[1] + text.slice(rule[0].length);
        return;
      }
    }
  };
  if (open && changes.length) {
    const current = changes.find((c) => c.code === open.area);
    if (current) {
      const title = host.querySelector("#invAreaTitle");
      if (title) { title.textContent = current.after; title.classList.toggle("zig-named-unit", !!savedUnitName(areaUnit(current.code))); }
    }
    const pick = host.querySelector("#invAreaPick");
    if (pick) Array.from(pick.children || []).forEach((option) => {
      const c = changes.find((x) => x.code === option.getAttribute("value"));
      if (c) swap(option, [[c.before, c.after, " \u00b7 "]]);
    });
    const areas = [];
    (open.required || open.items || []).forEach((item) => { if (areas.indexOf(item.area) === -1) areas.push(item.area); });
    const nextCode = areas[areas.indexOf(open.area) + 1];
    const next = changes.find((c) => c.code === nextCode);
    const nextButton = host.querySelector(".inv-next-area");
    if (next && nextButton) nextButton.textContent = "Next area: " + next.after + " \u2192";

    Array.from(host.querySelectorAll(".inv-count-search-result")).forEach((result) => {
      const key = result.getAttribute("data-search-key") || "";
      const c = changes.find((x) => x.code === key.split("|")[0]);
      const span = result.querySelector("span");
      if (c && span) swap(span, [[c.before, c.after]]);
    });
    Array.from(host.querySelectorAll("[data-strip]")).forEach((strip) => {
      const key = strip.getAttribute("data-strip") || "";
      const c = changes.find((x) => x.code === key.split("|")[0]);
      const span = strip.querySelector(".inv-strip-count");
      if (c && span && (span.textContent === c.before || span.textContent === c.code + " " + c.before)) {
        span.textContent = span.textContent === c.before ? c.after : c.code + " " + c.after;
      }
    });
  }
  Array.from(host.querySelectorAll("[data-unit-label]")).forEach((node) => {
    const base = node.getAttribute("data-unit-base") || "";
    const location = node.getAttribute("data-unit-label") || "";
    const kind = node.getAttribute("data-unit-kind") || "";
    const name = kind === "floor-local" ? (savedUnitName(0) ? unitLabel(0) : "Unit 0") : namedUnitForLocation(location);
    if (kind === "order") {
      node.textContent = name;
      node.hidden = !name;
    } else {
      node.textContent = base + (name ? " \u00b7 " + name : "");
    }
  });
  Array.from(host.querySelectorAll("[data-edit-unit-option]")).forEach((option) => {
    option.textContent = unitLabel(Number(option.getAttribute("data-edit-unit-option")));
  });
  const editPanel = host.querySelector(".zig-unit-name");
  if (editPanel && editPanel.syncUnitName) editPanel.syncUnitName();
}

function unitNamePanel(session, state, unit) {
  const { el, button } = B;
  const panel = el("div", { class: "zig-unit-name card" });
  const code = store();
  const bridge = B;

  const draw = (focus) => {
    panel.textContent = "";
    const draft = state.unitRename;
    if (!draft || B.readOnly()) {
      if (B.readOnly()) {
        panel.append(el("strong", { class: "zig-unit-title", text: unitLabel(unit) }));
        return;
      }
      const name = savedUnitName(unit);
      const toggle = el("button", {
        type: "button", class: "zig-unit-toggle", "aria-expanded": "false",
        "aria-label": unitLabel(unit) + ". Tap to rename",
        onclick: () => {
          state.unitRename = { value: savedUnitName(unit), saving: false, error: "" };
          draw(true);
        },
      }, [
        el("strong", { text: unitLabel(unit) }),
        el("span", { class: "zig-unit-toggle-hint", text: name ? "Tap to rename" : "Tap to add a name" }),
      ]);
      panel.append(toggle);
      if (draft === undefined && panel.savedNote) panel.append(el("p", { class: "zig-unit-status", role: "status", text: panel.savedNote }));
      if (focus && toggle.focus) toggle.focus();
      return;
    }

    const status = el("p", { class: "zig-unit-status", role: "status", text: draft.error || "" });
    const counter = el("small", { class: "muted zig-unit-count" });
    const input = el("input", {
      type: "text", id: "zigUnitNameInput", class: "zig-unit-input", autocomplete: "off",
      autocapitalize: "words", enterkeyhint: "done", maxlength: "60",
      placeholder: "For example, Back Wall Rack", value: draft.value, disabled: draft.saving,
    });
    input.value = draft.value;
    const count = () => {
      const n = Array.from(cleanUnitName(input.value)).length;
      counter.textContent = n + "/" + UNIT_NAME_MAX + " characters";
      counter.classList.toggle("zig-unit-over", n > UNIT_NAME_MAX);
      input.setAttribute("aria-invalid", String(n > UNIT_NAME_MAX));
    };
    input.addEventListener("input", () => {
      draft.value = input.value;
      draft.error = "";
      status.textContent = "";
      count();
    });
    count();

    const cancel = button("Cancel", () => {
      if (draft.saving) return;
      delete state.unitRename;
      panel.savedNote = "";
      draw(true);
    }, "secondary zig-unit-cancel", { disabled: draft.saving });

    const saveName = button(draft.saving ? "Saving\u2026" : "Save name", async () => {
      if (draft.saving || bridge.readOnly()) return;
      const name = cleanUnitName(input.value);
      if (Array.from(name).length > UNIT_NAME_MAX) {
        draft.error = "A unit name can be up to " + UNIT_NAME_MAX + " characters.";
        status.textContent = draft.error;
        return;
      }
      if (name === savedUnitName(unit)) {
        delete state.unitRename;
        panel.savedNote = "";
        draw(true);
        return;
      }
      draft.value = input.value;
      draft.saving = true;
      draft.error = "";
      input.disabled = true;
      saveName.disabled = true;
      cancel.disabled = true;
      saveName.textContent = "Saving\u2026";
      status.textContent = "";
      try {
        const reply = await api("saveZiggisUnitName", { store: code, unit, name });
        if (!reply || !reply.unitNames || reply.store !== code) throw new Error("The unit name was not saved.");
        const fresh = newestUnitNames({ store: code, unitNames: reply.unitNames, unitNamesRevision: reply.unitNamesRevision });
        if (B && loader && data && data.store === code) {
          const newest = fresh;
          remember({ unitNames: newest.unitNames, unitNamesRevision: newest.unitNamesRevision });
        }
        delete state.unitRename;
        panel.savedNote = name ? "Name saved" : "Name cleared. This is Unit " + unit + " again.";
        if (data && data.store === code && B && B.route && B.route.store === code) {
          applyUnitNamesToScreen(session);
        }
        if (panel.parentElement) draw(true);
      } catch (err) {
        draft.saving = false;
        draft.error = err && err.code === "unknown-action"
          ? "Unit names aren't available on the server yet. Your counts are unchanged."
          : ((err && err.message) || "The unit name was not saved.");
        if (panel.parentElement) draw(false);
      }
    }, "zig-unit-save", { disabled: draft.saving });

    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); saveName.click(); }
      else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); cancel.click(); }
    });

    panel.append(
      el("label", { class: "zig-field", for: "zigUnitNameInput" }, [
        el("span", { text: "Name for Unit " + unit }),
        input,
      ]),
      el("div", { class: "zig-unit-help" }, [
        el("small", { class: "muted", text: "Saves on its own right away. Leave blank to show \u201cUnit " + unit + "\u201d. The unit number, shelf order, and counts stay the same." }),
        counter,
      ]),
      status,
      el("div", { class: "inv-row zig-unit-actions" }, [cancel, saveName]),
    );
    if (focus && input.focus) {
      input.focus();
      if (input.select) input.select();
    }
  };
  panel.syncUnitName = () => { if (!state.unitRename) draw(false); };
  draw(false);
  return panel;
}

// ---- edit locations -------------------------------------------------------

const VENDOR_FIELDS = ["name", "uom", "productId", "caseQty"];
const amountText = (v) => (Z.num(v) === null ? "" : String(Math.round(v * 100) / 100));

// An extra location shown in the Edit list of the area it is in.
function extraEditRow(item) {
  const x = item.extra;
  const row = {
    id: rowIdOf(item), item: item.source, name: item.source.name, extraLoc: x.slot, extraItem: item,
    unit: String(x.unit), shelf: String(x.shelf), pos: x.pos,
    par: "", usage: "", uom: "", productId: "", caseQty: "", parWed: "", parFri: "",
  };
  row.start = { unit: row.unit, shelf: row.shelf, par: "", parWed: "", parFri: "", usage: "", name: row.name, uom: "", productId: "", caseQty: "" };
  return row;
}

function editRow(src) {
  const loc = Z.parseLocation(src.location);
  const row = {
    id: src.replaces || src.id, item: src, name: src.name,
    unit: loc ? String(loc.unit) : "", shelf: loc ? String(loc.shelf) : "",
    par: amountText(src.par), usage: amountText(src.dailyUsage),
    uom: src.uom || "", productId: src.productId || "", caseQty: amountText(src.caseQty),
  };
  const milk = Z.milkPars(src);
  row.parWed = amountText(milk.wed);
  row.parFri = amountText(milk.fri);
  row.start = { unit: row.unit, shelf: row.shelf, par: row.par, parWed: row.parWed, parFri: row.parFri, usage: row.usage, name: row.name, uom: row.uom, productId: row.productId, caseQty: row.caseQty };
  return row;
}

function editHasChanges(state) {
  const open = B.count();
  if (state.saving) return true;
  if (state.unitRename) {
    if (state.unitRename.saving) return true;
    if (cleanUnitName(state.unitRename.value) !== savedUnitName(areaUnit(state.area))) return true;
  }
  if (state.floor) {
    const initial = open.items.filter((item) => item.floorOnly).map((item) => item.itemNo).join(",");
    const savedRemoved = data.floorOrder && Array.isArray(data.floorOrder.removed) ? data.floorOrder.removed.map(String) : [];
    const present = new Set(initial ? initial.split(",") : []);
    const removed = savedRemoved.filter((id) => present.has(id));
    return state.rows.map((r) => r.id).join(",") !== initial || state.removed.join(",") !== removed.join(",") || spotSettingsChanged(state);
  }
  if ((state.removed || []).length) return true;
  if (state.extras && (JSON.stringify(state.extras) !== state.extrasStart || (state.extraDrops || []).length)) return true;
  if (spotSettingsChanged(state)) return true;
  if (state.rows.some((r) => r.extraLoc && (r.unit !== r.start.unit || r.shelf !== r.start.shelf))) return true;
  if (state.rows.some((r) => r.isNew)) return true;
  if (state.rows.map((r) => r.id).join(",") !== state.order) return true;
  return state.rows.some((r) => (r.enteringUnit && r.unit === "") || Object.keys(r.start).some((k) => r[k] !== r.start[k]));
}

function editAreaName(session, code) {
  const open = B.count();
  if (code === FLOOR_AREA) return "On Floor";
  if (code === "999") {
    const item = open.items.find((i) => i.area === code && !i.floorOnly);
    return item ? item.areaName : "No location";
  }
  if (session.workflow === "monthly" && (code === "000" || code === "998")) return unitLabel(0);
  if (session.workflow !== "frozen" && areaUnit(code)) return unitLabel(areaUnit(code));
  const item = open.items.find((i) => i.area === code);
  return item ? item.areaName : String(code);
}

function editIdOf(item) {
  if (item.extraLoc) return rowIdOf(item);
  return item.source.replaces || item.source.id;
}

// Jump to one item in Edit, opening the area that holds it. Only the screen changes.
function showInEdit(session, item, fromState) {
  const open = B.count();
  if (!open || !item || B.readOnly()) return false;
  if (fromState && fromState.area === item.area && !fromState.floor) {
    fromState.focusId = editIdOf(item);
  } else {
    if (fromState && editHasChanges(fromState)) return false;
    open.area = item.area;
    open.edit = startEdit(session, item.area);
    open.edit.focusId = item.source.replaces || item.source.id;
    paintEdit(session, open.edit);
  }
  const host = B.host;
  Array.from(host.querySelectorAll(".zig-edit-found")).forEach((node) => node.classList.remove("zig-edit-found"));
  const row = Array.from(host.querySelectorAll("[data-edit-id]")).find((node) => node.getAttribute("data-edit-id") === String(editIdOf(item)));
  if (row) {
    row.classList.add("zig-edit-found");
    row.setAttribute("tabindex", "-1");
    if (row.scrollIntoView) {
      try { row.scrollIntoView({ block: "center", behavior: "auto" }); } catch (err) { row.scrollIntoView(); }
    }
    if (row.focus) row.focus({ preventScroll: true });
  }
  return true;
}

function revealEditRow(row) {
  row.classList.add("zig-edit-found");
  row.setAttribute("tabindex", "-1");
  if (row.scrollIntoView) {
    try { row.scrollIntoView({ block: "center", behavior: "auto" }); } catch (err) { row.scrollIntoView(); }
  }
  if (row.focus) row.focus({ preventScroll: true });
}

function attachEditSearch() {
  B.host.querySelector(".inv").classList.add("inv-counting", "inv-editing");
  if (typeof B.addEditSearch === "function" && !B.readOnly()) B.addEditSearch();
}

function switchEditArea(session, state, code) {
  const open = B.count();
  if (!open || B.readOnly()) return false;
  if (state.area === code) return true;
  if (editHasChanges(state)) return false;
  open.searchedKey = "";
  open.countSearch = "";
  open.countSearchOpen = false;
  open.area = code;
  open.edit = startEdit(session, code);
  paintEdit(session, open.edit);
  window.scrollTo(0, 0);
  return true;
}

function editNavigation(session, state) {
  const { el, button } = B;
  const open = B.count();
  const areas = [];
  open.items.forEach((item) => { if (!item.floorOnly && areas.indexOf(item.area) === -1) areas.push(item.area); });
  const message = el("p", { class: "zig-edit-nav-message", role: "status" });
  const blocked = () => {
    message.textContent = state.saving ? "Wait for this area to finish saving." : "You have unsaved changes in this area. Save or cancel them before opening another area.";
  };

  const select = el("select", { id: "zigEditArea", class: "zig-edit-area", "aria-label": "Area to edit" });
  areas.forEach((code) => {
    const count = open.items.filter((item) => !item.floorOnly && item.area === code).length;
    select.append(el("option", { value: code, text: editAreaName(session, code) + " (" + count + ")" }));
  });
  if (open.items.some((item) => item.floorOnly)) select.append(el("option", { value: FLOOR_AREA, text: "On Floor order" }));
  if (areas.indexOf(state.area) === -1 && state.area !== FLOOR_AREA) select.append(el("option", { value: state.area, text: editAreaName(session, state.area) }));
  select.value = state.area;
  select.addEventListener("change", () => {
    message.textContent = "";
    if (!switchEditArea(session, state, select.value)) {
      select.value = state.area;
      blocked();
    }
  });

  const unlocated = open.items.filter((item) => !item.floorOnly && item.area === "999").length;
  return el("div", { class: "zig-edit-nav" }, [
    el("div", { class: "zig-edit-nav-row" }, [
      el("label", { class: "zig-edit-area-label", for: "zigEditArea" }, [el("span", { text: "Area" }), select]),
      unlocated && state.area !== "999" ? button("No location (" + unlocated + ")", () => {
        message.textContent = "";
        if (!switchEditArea(session, state, "999")) blocked();
      }, "secondary zig-edit-unlocated") : null,
    ]),
    message,
  ]);
}

function startEdit(session, area) {
  const open = B.count();
  if (area === FLOOR_AREA) {
    const rows = open.items.filter((item) => item.floorOnly).map((item) => ({ id: item.itemNo, name: item.description, item }));
    const off = floorEligible(open.items).filter((item) => !rows.some((r) => r.id === item.itemNo)).map((item) => ({ id: item.itemNo, name: item.description }));
    const savedRemoved = data.floorOrder && Array.isArray(data.floorOrder.removed) ? data.floorOrder.removed.map(String) : [];
    const floorState = { area, floor: true, rows, off, removed: savedRemoved.filter((id) => off.some((item) => item.id === id)) };
    if (session.workflow === "monthly") initSpotSettings(floorState);
    return floorState;
  }
  const rows = open.items.filter((item) => item.area === area).map((item) => (item.extraLoc ? extraEditRow(item) : editRow(item.source)));
  const state = { area, rows, order: rows.map((r) => r.id).join(","), removed: [], added: 0 };
  if (session.workflow === "monthly") {
    state.extras = {};
    state.extraDrops = [];
    const saved = extraLocations();
    rows.forEach((r) => {
      const id = String(r.item.id);
      state.extras[id] = (saved[id] || []).map((x) => ({ slot: x.slot, unit: String(x.unit), shelf: String(x.shelf), pos: x.pos }));
    });
    state.extrasStart = JSON.stringify(state.extras);
    initSpotSettings(state);
  }
  return state;
}

// An item moved across a shelf boundary takes the shelf of the items it now
// sits among: the item above it, or the one below if it is at the very top.
// Only the item that was moved changes shelf; its neighbours keep theirs.
export function adoptMovedShelves(rows) {
  rows.forEach((row, i) => {
    if (!row.movedByUser) return;
    if (row.unit !== row.start.unit || row.shelf !== row.start.shelf) return;
    const placed = (n) => n && n.unit !== "";
    const neighbour = placed(rows[i - 1]) ? rows[i - 1] : (i === 0 && placed(rows[1]) ? rows[1] : null);
    if (!neighbour) return;
    row.unit = neighbour.unit;
    row.shelf = neighbour.shelf === "" ? "1" : neighbour.shelf;
  });
  return rows;
}

// Works out what an Edit save changes. Exported for tests.
export function editChanges(rows, startOrder, others) {
  adoptMovedShelves(rows);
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

const amountOrNull = (v) => (v === "" || v === undefined ? null : Number(v));

// Splits a Milk or Pepsi Edit into changes, new items, and removals.
export function vendorEditPayload(list, state, others) {
  const changes = editChanges(state.rows, state.order, others);
  const byId = {};
  changes.forEach((c) => { byId[c.id] = c; });
  const milk = list === "milk";
  const add = [];
  state.rows.forEach((r) => {
    if (r.isNew) {
      const c = byId[r.id] || {};
      delete byId[r.id];
      const item = {
        list, name: r.name.trim(), uom: r.uom.trim(), productId: r.productId.trim(), location: c.location || "",
        caseQty: r.caseQty === "" ? null : Number(r.caseQty), par: r.par === "" ? null : Number(r.par), dailyUsage: r.usage === "" ? null : Number(r.usage),
      };
      if (milk) {
        item.parWed = amountOrNull(r.parWed);
        item.parFri = amountOrNull(r.parFri);
        // Keep the older single Par filled in for anything that still reads it.
        if (item.par === null) item.par = item.parWed !== null ? item.parWed : item.parFri;
      }
      add.push(item);
      return;
    }
    if (milk) {
      ["parWed", "parFri"].forEach((k) => {
        if (r[k] === undefined || r[k] === r.start[k]) return;
        (byId[r.id] = byId[r.id] || { id: r.id })[k] = amountOrNull(r[k]);
      });
    }
    VENDOR_FIELDS.forEach((k) => {
      if (r[k] === r.start[k]) return;
      (byId[r.id] = byId[r.id] || { id: r.id })[k] = k === "caseQty" ? (r[k] === "" ? null : Number(r[k])) : r[k].trim();
    });
  });
  return { changes: Object.values(byId), add, remove: (state.removed || []).slice() };
}


// Works out the Edit save for Monthly Inventory when extra locations are
// involved: catalog location changes, extra location changes, and the Unit 0 order.
function monthlyEditPlan(session, state) {
  const saved = extraLocations();
  const extras = {};
  Object.keys(saved).forEach((id) => { extras[id] = saved[id].map((x) => Object.assign({}, x)); });
  // Extras edited on the item's own row.
  Object.keys(state.extras || {}).forEach((id) => {
    extras[id] = state.extras[id].map((x) => ({ slot: x.slot || "", unit: x.unit, shelf: x.shelf, pos: x.pos || 0, isNew: !x.slot }));
  });
  // Extra rows in this area: their dropdowns win.
  state.rows.forEach((r) => {
    if (!r.extraLoc) return;
    const list = extras[String(r.item.id)] || [];
    const x = list.find((e) => e.slot === r.extraLoc);
    if (x) { x.unit = r.unit; x.shelf = r.shelf; }
  });
  Object.keys(extras).forEach((id) => {
    extras[id].forEach((x) => {
      if (x.unit === "" || x.unit === null || x.unit === undefined) throw new Error("Pick a unit for each extra location.");
      x.unit = Number(x.unit);
      x.shelf = x.shelf === "" || x.shelf === null || x.shelf === undefined ? 1 : Number(x.shelf);
    });
    if (!extras[id].length) delete extras[id];
  });

  const monthly = data.catalog.monthly || [];
  const local = data.catalog.local || [];
  const primaryOf = (id) => {
    const m = monthly.find((i) => String(i.id) === id);
    if (m) {
      const loc = Z.parseLocation(m.location);
      return loc ? { unit: loc.unit, shelf: loc.shelf, pos: loc.position } : null;
    }
    return local.some((i) => String(i.id) === id) ? { unit: 0, shelf: null, pos: 0 } : null;
  };
  // An extra location can't repeat the item's own spot or another extra.
  Object.keys(extras).forEach((id) => {
    const primary = primaryOf(id);
    const name = (monthly.concat(local).find((i) => String(i.id) === id) || {}).name || "This item";
    const spots = [];
    extras[id].forEach((x) => {
      if (primary && primary.unit === x.unit && (primary.unit === 0 || primary.shelf === x.shelf)) {
        throw new Error(name + " is already kept in " + unitLabel(x.unit) + (primary.unit === 0 ? "" : " shelf " + x.shelf) + ". Pick another spot for its extra location.");
      }
      const key = x.unit + ":" + x.shelf;
      if (spots.indexOf(key) !== -1) throw new Error(name + " has two extra locations in the same spot.");
      spots.push(key);
    });
  });

  const primaryRows = state.rows.filter((r) => !r.extraLoc);
  const startIds = String(state.order || "").split(",").filter(Boolean);
  const startPrimary = startIds.filter((id) => id.indexOf("~") === -1).join(",");
  const baseChanges = editChanges(primaryRows, startPrimary, otherItems(session, state));
  const locationOf = {};
  monthly.forEach((i) => { locationOf[String(i.id)] = i.location || ""; });
  baseChanges.forEach((c) => { if (c.location !== undefined) locationOf[c.id] = c.location; });

  const reordered = state.rows.map((r) => r.id).join(",") !== state.order;
  const extrasChanged = JSON.stringify(state.extras || {}) !== state.extrasStart || (state.extraDrops || []).length > 0
    || state.rows.some((r) => r.extraLoc && (r.unit !== r.start.unit || r.shelf !== r.start.shelf));
  const primaryMoved = primaryRows.some((r) => r.unit !== r.start.unit || r.shelf !== r.start.shelf);

  // Numbered units: place extras on their shelves.
  const shelfMembers = (unit, shelf) => {
    const list = [];
    monthly.forEach((i) => {
      const loc = Z.parseLocation(locationOf[String(i.id)]);
      if (loc && loc.unit === unit && loc.shelf === shelf) list.push({ kind: "p", id: String(i.id), pos: loc.position });
    });
    Object.keys(extras).forEach((id) => {
      extras[id].forEach((x) => {
        if (!x.slot || x.unit !== unit || x.shelf !== shelf) return;
        const was = (saved[id] || []).find((s) => s.slot === x.slot);
        list.push({ kind: "x", id, slot: x.slot, pos: was ? was.pos : 0 });
      });
    });
    return list.sort((a, b) => a.pos - b.pos);
  };
  const keyOf = (m) => (m.kind === "x" ? Z.extraRowId(m.id, m.slot) : m.id);
  const rowKey = (r) => (r.extraLoc ? Z.extraRowId(r.item.id, r.extraLoc) : String(r.id));
  const areaUnitNow = state.area === "000" ? 0 : areaUnit(state.area);
  const shelves = {};
  const addShelf = (unit, shelf) => { if (unit >= 1) shelves[unit + ":" + shelf] = true; };
  if (reordered || primaryMoved || extrasChanged) {
    state.rows.forEach((r) => {
      if (r.extraLoc) {
        const x = (extras[String(r.item.id)] || []).find((e) => e.slot === r.extraLoc);
        if (x) addShelf(x.unit, x.shelf);
        addShelf(Number(r.start.unit), Number(r.start.shelf));
      } else {
        if (r.unit !== "") addShelf(Number(r.unit), Number(r.shelf || 1));
        if (r.start.unit !== "") addShelf(Number(r.start.unit), Number(r.start.shelf));
      }
    });
    Object.keys(state.extras || {}).forEach((id) => {
      state.extras[id].forEach((x) => { if (x.unit !== "") addShelf(Number(x.unit), Number(x.shelf || 1)); });
      (saved[id] || []).forEach((x) => addShelf(x.unit, x.shelf));
    });
  }
  const placements = {};
  Object.keys(shelves).forEach((key) => {
    const [unit, shelf] = key.split(":").map(Number);
    const members = shelfMembers(unit, shelf);
    const here = [];
    state.rows.forEach((r) => {
      let unit2, shelf2;
      if (r.extraLoc) {
        const x = (extras[String(r.item.id)] || []).find((e) => e.slot === r.extraLoc);
        if (!x) return;
        unit2 = x.unit; shelf2 = x.shelf;
      } else {
        if (r.unit === "") return;
        unit2 = Number(r.unit); shelf2 = Number(r.shelf || 1);
      }
      if (unit2 === unit && shelf2 === shelf) here.push(rowKey(r));
    });
    const known = new Set(members.map(keyOf));
    const inHere = new Set(here);
    const ordered = members.map(keyOf).filter((k) => !inHere.has(k));
    here.forEach((k) => ordered.push(k));
    // New extras on this shelf go at the end.
    const fresh = [];
    Object.keys(extras).forEach((id) => extras[id].forEach((x) => {
      if (x.unit !== unit || x.shelf !== shelf) return;
      if (x.isNew) { fresh.push({ id, x }); return; }
      const k = Z.extraRowId(id, x.slot);
      // Moved here from another shelf or unit, and not a row in this area.
      if (!known.has(k) && !inHere.has(k)) fresh.push({ id, x });
    }));
    const step = ordered.length + fresh.length <= 9 ? 10 : Math.max(1, Math.floor(99 / (ordered.length + fresh.length)));
    ordered.forEach((k, i) => { placements[k] = { unit, shelf, pos: Math.min(99, step * (i + 1)) }; });
    fresh.forEach((f, i) => { f.x.pos = Math.min(99, step * (ordered.length + i + 1)); });
    void known;
  });
  // Apply placements.
  const changes = baseChanges.map((c) => Object.assign({}, c));
  const changeFor = (id) => { let c = changes.find((x) => x.id === id); if (!c) { c = { id }; changes.push(c); } return c; };
  Object.keys(placements).forEach((k) => {
    if (k.indexOf("~") !== -1) return;
    const p = placements[k];
    const code = Z.formatLocation(p.unit, p.shelf, p.pos);
    if ((locationOf[k] || "") !== code) changeFor(k).location = code;
  });
  Object.keys(extras).forEach((id) => {
    extras[id].forEach((x) => {
      if (!x.slot) return;
      const p = placements[Z.extraRowId(id, x.slot)];
      if (p) { x.shelf = p.shelf; x.pos = p.pos; }
      if (x.unit === 0 && !x.pos) x.pos = 10;
    });
  });
  const finalChanges = changes.filter((c) => Object.keys(c).length > 1);

  // Extra location changes per item.
  const extraChanges = [];
  const ids = new Set(Object.keys(saved).concat(Object.keys(extras)));
  ids.forEach((id) => {
    const before = (saved[id] || []).map((x) => ({ slot: x.slot, unit: x.unit, shelf: x.shelf, pos: x.pos }));
    const after = (extras[id] || []).map((x) => ({ slot: x.slot, unit: x.unit, shelf: x.shelf, pos: x.pos || 0 }));
    if (JSON.stringify(before) !== JSON.stringify(after)) extraChanges.push({ id, extras: after });
  });

  // Unit 0 order.
  let unit0 = null;
  const zeroExtras = [];
  Object.keys(extras).forEach((id) => extras[id].forEach((x) => { if (x.unit === 0) zeroExtras.push({ id, x }); }));
  if (state.area === "000" && (reordered || extrasChanged)) {
    unit0 = state.rows.map((r) => (r.extraLoc ? Z.extraRowId(r.item.id, r.extraLoc) : String(r.id)));
    zeroExtras.forEach(({ id, x }) => { if (x.isNew) unit0.push(Z.extraRowId(id, "new:" + id)); });
  } else if (zeroExtras.some(({ x }) => x.isNew)) {
    unit0 = unit0Order().slice();
    const open = B.count();
    (open ? open.items : []).forEach((item) => {
      if (item.floorOnly || item.area !== "000") return;
      const key = rowIdOf(item);
      if (unit0.indexOf(key) === -1) unit0.push(key);
    });
    zeroExtras.forEach(({ id, x }) => { if (x.isNew) unit0.push(Z.extraRowId(id, "new:" + id)); });
  }
  if (unit0) {
    // Give new Unit 0 extras their slot ids after the server assigns them; send a placeholder resolved below.
    unit0 = unit0.filter((k) => k.indexOf("~") === -1 || zeroExtras.some(({ id, x }) => Z.extraRowId(id, x.slot) === k) || k.indexOf("~new:") !== -1);
  }
  return { changes: finalChanges, extraChanges, unit0, extras, zeroExtras };
}


async function saveExtraPlan(plan) {
  const before = extraLocations();
  const open = B.count();
  if (open && open.saver) await open.saver.flush();
  let reply = await api("saveZiggisExtraLocations", { store: store(), changes: plan.extraChanges });
  const drops = reply.dropped || [];
  remember({ extraLocations: reply.extraLocations || {}, unit0Order: reply.unit0Order || [], extraLocationsRevision: reply.extraLocationsRevision });
  if (plan.unit0) {
    const after = Z.normalizeExtraLocations(reply.extraLocations || {});
    const unit0 = [];
    plan.unit0.forEach((key) => {
      const at = key.indexOf("~new:");
      if (at === -1) { unit0.push(key); return; }
      const id = key.slice(0, at);
      const old = new Set((before[id] || []).map((x) => x.slot));
      const fresh = (after[id] || []).filter((x) => !old.has(x.slot) && x.unit === 0);
      fresh.forEach((x) => unit0.push(Z.extraRowId(id, x.slot)));
    });
    reply = await api("saveZiggisExtraLocations", { store: store(), changes: [], unit0 });
    remember({ extraLocations: reply.extraLocations || {}, unit0Order: reply.unit0Order || [], extraLocationsRevision: reply.extraLocationsRevision });
  }
  // Dropped extra locations lose only their own entry.
  if (open && open.saver && drops.length) {
    const counts = Object.assign({}, open.saver.counts);
    drops.forEach((d) => {
      Object.keys(counts).forEach((key) => { if (key.slice(key.indexOf("|") + 1) === Z.extraRowId(d.id, d.slot)) delete counts[key]; });
    });
    open.saver.counts = counts;
  }
  if (open && open.saver && drops.length) {
    try {
      const fresh = await api("getZiggisSession", { sessionId: open.session.id });
      if (fresh && fresh.counts) open.saver.mergeRemote(Object.assign({}, fresh, { counts: toScreen(fresh.counts, open.saver.map) }));
    } catch (err) {}
  }
}

function paintEdit(session, state) {
  if (state.floor) { paintFloorEdit(session, state); return; }
  const { el, button } = B;
  const status = el("p", { id: "invEditStatus", class: "inv-save", role: "status" });
  const list = el("ol", { class: "inv-edit-list" });
  const hasPar = session.workflow !== "monthly" && session.workflow !== "frozen";
  const vendor = Z.isVendorList(session.workflow);
  const preview = () => {
    try {
      const others = otherItems(session, state);
      const changes = editChanges(state.rows, state.order, others);
      const at = {};
      changes.forEach((c) => { if (c.location !== undefined) at[c.id] = c.location; });
      state.rows.forEach((r, i) => {
        const tag = list.querySelector('[data-loc="' + i + '"]');
        if (tag) {
          const location = (at[r.id] !== undefined ? at[r.id] : r.item.location) || "";
          const base = "Location " + (location || "none");
          const named = session.workflow === "frozen" ? "" : namedUnitForLocation(location);
          if (session.workflow !== "frozen") {
            tag.setAttribute("data-unit-label", location);
            tag.setAttribute("data-unit-base", base);
            tag.setAttribute("data-unit-kind", "edit");
          }
          tag.textContent = base + (named ? " · " + named : "");
        }
      });
      status.textContent = "";
    } catch (err) { status.textContent = err.message; }
  };
  const storeUnits = new Set();
  Object.keys(data.catalog || {}).forEach((name) => {
    const entries = data.catalog[name];
    if (Array.isArray(entries)) entries.forEach((item) => {
      const loc = item && typeof item === "object" ? Z.parseLocation(item.location) : null;
      if (loc) storeUnits.add(loc.unit);
    });
  });
  Object.keys(data.unitNames || {}).forEach((key) => {
    if (/^(0|[1-9][0-9]?)$/.test(key) && savedUnitName(Number(key))) storeUnits.add(Number(key));
  });
  if (session.workflow !== "frozen") storeUnits.add(0);

  const locationSyncs = [];
  state.rows.forEach((row, index) => {
    const handle = el("button", { type: "button", class: "inv-drag", "aria-label": "Drag to move " + row.name, text: "≡" });
    const label = row.name || "new item";
    const isMilk = session.workflow === "milk";
    const box = (key, text, max, mode) => {
      const input = el("input", { type: "text", inputmode: mode || (key === "unit" || key === "shelf" ? "numeric" : "decimal"), maxlength: String(max), value: row[key],
        class: (mode === "text" ? "zig-edit-text" : "inv-edit-par") + " zig-edit-" + key,         "aria-label": text + " for " + label,
        oninput: () => { row[key] = mode === "text" ? input.value : input.value.trim(); preview(); } });
      return el("label", { class: "inv-edit-field" }, [el("span", { text }), input]);
    };
    const unitSelect = el("select", { class: "zig-edit-unit", "aria-label": "Unit for " + label });
    const shelfSelect = el("select", { class: "zig-edit-shelf", "aria-label": "Shelf for " + label });
    const newUnit = el("input", {
      type: "text", inputmode: "numeric", maxlength: "2", value: row.enteringUnit ? row.unit : "",
      class: "zig-edit-new-unit", "aria-label": "New unit number for " + label, placeholder: "0–99",
    });
    const newUnitField = el("label", { class: "inv-edit-field zig-edit-new-unit-field", hidden: true }, [el("span", { text: "New unit number (0–99)" }), newUnit]);
    const syncLocation = () => {
      const units = new Set(storeUnits);
      state.rows.forEach((r) => {
        if (/^\d{1,2}$/.test(r.unit)) units.add(Number(r.unit));
      });
      const unlocated = row.start.unit === "";
      const unitKey = Array.from(units).sort((a, b) => a - b).map((u) => u + ":" + unitLabel(u)).join("|");
      if (unitSelect.unitKey !== unitKey) {
        unitSelect.unitKey = unitKey;
        unitSelect.textContent = "";
        unitSelect.append(el("option", { value: "", text: unlocated ? "Pick a unit" : "No location" }));
        Array.from(units).sort((a, b) => a - b).forEach((u) => {
          unitSelect.append(el("option", { value: String(u), text: unitLabel(u), "data-edit-unit-option": String(u) }));
        });
        unitSelect.append(el("option", { value: "new", text: "New unit…" }));
      }
      unitSelect.value = row.enteringUnit ? "new" : row.unit === "" ? "" : /^\d{1,2}$/.test(row.unit) ? String(Number(row.unit)) : "";
      newUnitField.hidden = !row.enteringUnit;

      const shelves = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(String);
      // Keep a shelf 0 that an item already had, unless the manager changes it.
      if (row.start.shelf === "0" || row.shelf === "0") shelves.unshift("0");
      const shelfKey = shelves.join(",");
      if (shelfSelect.shelfKey !== shelfKey) {
        shelfSelect.shelfKey = shelfKey;
        shelfSelect.textContent = "";
        shelfSelect.append(el("option", { value: "", text: "Pick a unit" }));
        shelves.forEach((n) => shelfSelect.append(el("option", { value: n, text: n })));
      }
      shelfSelect.value = row.shelf !== "" ? row.shelf : row.unit !== "" ? "1" : "";
      const blankShelf = shelfSelect.children[0];
      blankShelf.hidden = row.unit !== "";
      blankShelf.disabled = row.unit !== "";
    };
    const syncAllLocations = () => locationSyncs.forEach((sync) => sync());
    const changeUnit = () => {
      const value = unitSelect.value;
      if (value === "new") {
        if (row.enteringUnit) return;
        row.enteringUnit = true;
        row.unit = "";
        newUnit.value = "";
        preview();
        syncAllLocations();
        newUnit.focus();
        return;
      }
      if (!row.enteringUnit) {
        const shown = row.unit === "" ? "" : /^\d{1,2}$/.test(row.unit) ? String(Number(row.unit)) : "";
        if (value === shown) return;
      }
      delete row.enteringUnit;
      row.unit = value;
      if (row.unit !== "" && row.shelf === "") row.shelf = "1";
      preview();
      syncAllLocations();
    };
    unitSelect.addEventListener("input", changeUnit);
    unitSelect.addEventListener("change", changeUnit);
    newUnit.addEventListener("input", () => {
      row.unit = newUnit.value.trim();
      if (row.unit !== "" && row.shelf === "") row.shelf = "1";
      else if (row.unit === "" && row.shelf === "1" && row.start.shelf === "") row.shelf = "";
      preview();
      syncAllLocations();
    });
    const changeShelf = () => {
      const value = shelfSelect.value;
      const shown = row.shelf !== "" ? row.shelf : row.unit !== "" ? "1" : "";
      if (value === shown) return;
      row.shelf = value;
      preview();
      syncAllLocations();
    };
    shelfSelect.addEventListener("input", changeShelf);
    shelfSelect.addEventListener("change", changeShelf);
    locationSyncs.push(syncLocation);
    const li = el("li", {
      class: "inv-edit-row zig-edit-location-row" + (state.focusId === row.id ? " zig-edit-found" : ""),
      "data-edit-index": String(index), "data-edit-id": String(row.id),
    }, [
      handle,
      el("div", { class: "inv-edit-info" }, [
        vendor ? box("name", "Item name", 120, "text") : el("strong", { text: row.name }),
        row.extraLoc ? el("p", { class: "zig-extra-badge", text: "Extra location" }) : null,
        el("p", { class: "inv-item-meta", "data-loc": String(index), text: "Location " + (row.item.location || "none") }),
        vendor ? el("div", { class: "inv-edit-fields" }, [box("uom", "Unit of measure", 40, "text"), box("productId", "Vendor item #", 40, "text"), box("caseQty", "Per case", 6)]) : null,
        el("div", { class: "zig-edit-location" }, [
          el("label", { class: "inv-edit-field" }, [el("span", { text: "Unit" }), unitSelect]),
          el("label", { class: "inv-edit-field" }, [el("span", { text: "Shelf" }), shelfSelect]),
          newUnitField,
        ]),
        hasPar ? el("div", { class: "inv-edit-fields" }, [
          hasPar && !isMilk ? box("par", "Par / safety floor", 8) : null,
          isMilk ? box("parWed", Z.milkWindow("wed").parLabel, 8) : null,
          isMilk ? box("parFri", Z.milkWindow("fri").parLabel, 8) : null,
          hasPar ? box("usage", "Daily usage", 8) : null,
        ]) : null,
        session.workflow === "monthly" && !row.isNew ? caseSplitEditor(session, row) : null,
        session.workflow === "monthly" && !row.isNew && !row.extraLoc && state.extras ? extraLocationEditor(session, state, row, status) : null,
        session.workflow === "monthly" && !row.isNew && state.spotBoxes ? countBoxEditor(session, state, row) : null,
        row.extraLoc && state.extras ? button("Remove this extra location", () => {
          const id = String(row.item.id);
          if (extraCountEntered(session, id, row.extraLoc)) {
            if (!window.confirm(row.name + " already has a count at this location. Remove the location and drop only that count?")) return;
          }
          state.extras[id] = (state.extras[id] || []).filter((x) => x.slot !== row.extraLoc);
          state.extraDrops.push({ id, slot: row.extraLoc });
          state.rows = state.rows.filter((r) => r !== row);
          paintEdit(session, state);
        }, "secondary zig-extra-remove") : null,
        vendor ? el("div", { class: "inv-row zig-edit-tools" }, [
          button("Par from usage", () => {
            const par = Z.suggestedPar(row.usage);
            if (par === null) { status.textContent = "Enter daily usage for " + label + " first."; return; }
            row.par = String(par);
            const parInput = li.querySelector(".zig-edit-par");
            if (parInput) parInput.value = row.par;
            if (isMilk) {
              row.parWed = String(par);
              row.parFri = String(par);
              li.querySelector(".zig-edit-parWed").value = row.parWed;
              li.querySelector(".zig-edit-parFri").value = row.parFri;
            }
            status.textContent = "Par set to " + Z.PAR_DAYS + " days of usage.";
          }, "secondary zig-par-help"),
          button("Remove", () => {
            if (state.rows.length === 1 && !otherItems(session, state).length) { status.textContent = "Keep at least one item on this list."; return; }
            if (!window.confirm("Remove " + label + " from this list?")) return;
            if (!row.isNew) state.removed.push(row.id);
            state.rows.splice(index, 1);
            paintEdit(session, state);
          }, "secondary zig-remove-item"),
        ]) : null,
      ]),
      el("div", { class: "inv-edit-moves" }, [
        el("button", { type: "button", class: "secondary inv-move", "data-move": "up", "aria-label": "Move " + label + " up", text: "▲", disabled: index === 0, onclick: () => B.moveEditRow(index, -1) }),
        el("button", { type: "button", class: "secondary inv-move", "data-move": "down", "aria-label": "Move " + label + " down", text: "▼", disabled: index === state.rows.length - 1, onclick: () => B.moveEditRow(index, 1) }),
      ]),
    ]);
    B.addDrag(handle, li, list);
    list.append(li);
  });
  const syncLocationControls = () => locationSyncs.forEach((sync) => sync());
  syncLocationControls();
  const addItem = vendor ? button("+ Add " + (session.workflow === "milk" ? "Milk" : "Pepsi") + " item", () => {
    state.added += 1;
    const last = state.rows[state.rows.length - 1];
    const row = editRow({ id: "new_" + state.added, name: "", location: "" });
    row.isNew = true;
    if (last && last.unit !== "") { row.unit = last.unit; row.shelf = last.shelf; }
    state.rows.push(row);
    paintEdit(session, state);
    const input = B.host.querySelector('[data-edit-index="' + (state.rows.length - 1) + '"] .zig-edit-name');
    if (input) input.focus();
  }, "secondary zig-add-item") : null;
  const save = button("Save", async () => {
    if (state.unitRename) {
      if (state.unitRename.saving) { status.textContent = "Wait for the unit name to finish saving."; return; }
      const unit = areaUnit(state.area);
      if (cleanUnitName(state.unitRename.value) !== savedUnitName(unit)) {
        status.textContent = "Save or cancel the unit name above first.";
        return;
      }
    }
    for (const r of state.rows) {
      if (vendor && !r.name.trim()) { status.textContent = "Give each item a name."; return; }
      if (r.enteringUnit && r.unit === "") { status.textContent = "Enter a new unit number for " + r.name + ", or pick a unit."; return; }
      if (r.unit === "" && r.start.unit === "" && r.shelf !== "") { status.textContent = "Pick a unit for " + r.name + "."; return; }
      if (r.extraLoc) {
        if (r.unit === "" || !/^\d{1,2}$/.test(r.unit) || !/^\d?$/.test(r.shelf)) { status.textContent = "Pick a unit and shelf for the extra location of " + r.name + "."; return; }
        continue;
      }
      if (r.unit !== "" && (!/^\d{1,2}$/.test(r.unit) || Number(r.unit) < 0 || !/^\d?$/.test(r.shelf))) { status.textContent = "Unit for " + r.name + " should be 0–99 and shelf 0–9."; return; }
      for (const k of ["par", "parWed", "parFri", "usage", "caseQty"]) if (r[k] !== "" && !/^(\d+\.?\d*|\.\d+)$/.test(r[k])) { status.textContent = "Check the numbers for " + r.name + "."; return; }
    }
    let payload;
    let plan = null;
    try {
      const others = otherItems(session, state);
      if (session.workflow === "monthly" && state.extras) {
        plan = monthlyEditPlan(session, state);
        payload = { changes: plan.changes };
      } else payload = vendor ? vendorEditPayload(session.workflow, state, others) : { changes: editChanges(state.rows, state.order, others) };
    } catch (err) { status.textContent = err.message; return; }
    const extraWork = !!(plan && (plan.extraChanges.length || plan.unit0)) || spotSettingsChanged(state);
    if (!payload.changes.length && !(payload.add || []).length && !(payload.remove || []).length && !extraWork) { B.leaveEdit(); return; }
    save.disabled = true;
    state.saving = true;
    status.textContent = "Saving…";
    try {
      if (payload.changes.length || (payload.add || []).length || (payload.remove || []).length || !extraWork) {
        const reply = await api("saveZiggisItems", Object.assign({ store: store() }, payload));
        remember({ catalog: reply.catalog });
      }
      if (plan && (plan.extraChanges.length || plan.unit0)) await saveExtraPlan(plan);
      if (spotSettingsChanged(state)) await saveSpotSettings(state);
      const open = B.count();
      const items = milkItems(session);
      const before = byId(open.saver.counts);
      await open.saver.flush();
      open.saver.map = keyMap(items);
      screenPlaces = session.workflow === "monthly" ? extraPlaces(items) : {};
      open.saver.counts = toScreen(before, open.saver.map);
      const activeId = String(open.activeKey || "").split("|")[1];
      open.activeKey = open.saver.map[activeId] || "";
      // After giving an item a place, show the unit it moved to. Counts stay as they are.
      const assigned = state.rows.filter((r) => !r.isNew && r.start.unit === "" && r.unit !== "");
      const moved = assigned.find((r) => r.id === state.focusId) || (state.area === "999" ? assigned[0] : null);
      if (moved && session.workflow !== "frozen") {
        const target = items.find((i) => !i.floorOnly && i.itemNo === moved.item.id);
        if (target) {
          open.area = target.area;
          open.activeKey = target.area + "|" + target.itemNo;
          open.field = "c";
        }
      }
      state.saving = false;
      B.setItems(items);
      B.leaveEdit();
      B.flashSaved("Saved");
    } catch (err) { state.saving = false; save.disabled = false; status.textContent = err.message; }
  }, "inv-save-edit");
  B.paint([
    el("div", { class: "inv-count-bar" }, [button("← Cancel", B.leaveEdit, "secondary inv-back"),
      el("div", { class: "inv-count-head" }, [el("div", { class: "inv-count-title" }, [el("strong", { text: vendor ? "Edit " + workflowOf(session.workflow).label + " items" : "Edit locations" })])])]),
    editNavigation(session, state),
    session.workflow !== "frozen" && (areaUnit(state.area) || (session.workflow === "monthly" && state.area === "000")) ? unitNamePanel(session, state, areaUnit(state.area)) : null,
    state.area === "999" ? el("div", { class: "zig-edit-group card" }, [
      el("strong", { text: editAreaName(session, "999") }),
      session.workflow !== "frozen" ? el("p", { class: "muted", text: "To place an item, choose its Unit and Shelf and tap Save. Shelf 1 is the top. If no shelf is picked, the item goes on shelf 1." }) : null,
    ]) : null,
    el("p", { class: "muted inv-hint", text: session.workflow === "milk" ? "Add, rename, or remove items and set each Par for the Wednesday order (Friday delivery) and the Friday order (Tuesday delivery). \"Par from usage\" fills in " + Z.PAR_DAYS + " days of daily usage for both." : vendor ? "Add, rename, or remove items and set each Par. \"Par from usage\" fills in " + Z.PAR_DAYS + " days of daily usage." : "Locations are Unit, Shelf (1 = top), then position 10, 20, 30… Reorder or change the unit and shelf; positions renumber on Save." }),
    list,
    addItem,
    el("div", { class: "inv-bar inv-edit-bar" }, [status, button("Cancel", B.leaveEdit, "secondary"), save]),
  ]);
  attachEditSearch();
  preview();
}


// Edit: extra storage locations for one Monthly Inventory item.
function extraUnitChoices(state) {
  const units = new Set([0]);
  Object.keys(data.catalog || {}).forEach((name) => {
    const entries = data.catalog[name];
    if (Array.isArray(entries)) entries.forEach((item) => {
      const loc = item && typeof item === "object" ? Z.parseLocation(item.location) : null;
      if (loc) units.add(loc.unit);
    });
  });
  Object.keys(data.unitNames || {}).forEach((key) => { if (/^(0|[1-9][0-9]?)$/.test(key)) units.add(Number(key)); });
  (state.rows || []).forEach((r) => { if (/^\d{1,2}$/.test(r.unit)) units.add(Number(r.unit)); });
  return Array.from(units).sort((a, b) => a - b);
}

function extraShelfChoices(shelf) {
  const shelves = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
  if (String(shelf) === "0") shelves.unshift("0");
  return shelves;
}

function extraCountEntered(session, id, slot) {
  const open = B.count();
  if (!open || !open.saver) return false;
  const places = extraPlaces(open.items);
  const rowId = Z.extraRowId(id, slot);
  const area = places[rowId];
  if (area === undefined) return false;
  const entry = open.saver.counts[area + "|" + rowId] || {};
  return ["c", "sc", "sp"].some((k) => entry[k] !== null && entry[k] !== undefined && entry[k] !== "");
}

function extraLocationEditor(session, state, row, status) {
  const { el, button } = B;
  const id = String(row.item.id);
  const box = el("div", { class: "zig-extra-edit", "data-extra-for": id });
  const list = () => state.extras[id] || (state.extras[id] = []);
  const primarySpot = () => {
    const loc = Z.parseLocation(row.item.location);
    if (loc) return { unit: loc.unit, shelf: loc.shelf };
    return row.item.isLocal || (data.catalog.local || []).some((i) => String(i.id) === id) ? { unit: 0, shelf: null } : null;
  };
  const draw = () => {
    box.textContent = "";
    const extras = list();
    if (extras.length) box.append(el("p", { class: "zig-extra-title", text: "Also counted in" }));
    extras.forEach((x, index) => {
      const unitSelect = el("select", { class: "zig-extra-unit", "aria-label": "Extra location unit for " + row.name });
      unitSelect.append(el("option", { value: "", text: "Pick a unit" }));
      extraUnitChoices(state).forEach((u) => unitSelect.append(el("option", { value: String(u), text: unitLabel(u) })));
      unitSelect.value = x.unit === "" ? "" : String(Number(x.unit));
      const shelfSelect = el("select", { class: "zig-extra-shelf", "aria-label": "Extra location shelf for " + row.name });
      extraShelfChoices(x.shelf).forEach((n) => shelfSelect.append(el("option", { value: n, text: n })));
      shelfSelect.value = x.shelf !== "" ? String(x.shelf) : "1";
      const syncRow = () => {
        state.rows.forEach((r) => {
          if (r.extraLoc && String(r.item.id) === id && r.extraLoc === x.slot) { r.unit = x.unit; r.shelf = x.shelf; }
        });
      };
      unitSelect.addEventListener("change", () => { x.unit = unitSelect.value; if (x.shelf === "") x.shelf = "1"; syncRow(); });
      shelfSelect.addEventListener("change", () => { x.shelf = shelfSelect.value; syncRow(); });
      const remove = button("Remove", () => {
        if (x.slot && extraCountEntered(session, id, x.slot)) {
          if (!window.confirm(row.name + " already has a count at this location. Remove the location and drop only that count?")) return;
        }
        if (x.slot) state.extraDrops.push({ id, slot: x.slot });
        extras.splice(index, 1);
        state.rows = state.rows.filter((r) => !(r.extraLoc && String(r.item.id) === id && r.extraLoc === x.slot));
        paintEdit(session, state);
      }, "secondary zig-extra-remove");
      box.append(el("div", { class: "zig-extra-row", "data-extra-slot": x.slot || "new" }, [
        el("label", { class: "inv-edit-field" }, [el("span", { text: "Unit" }), unitSelect]),
        el("label", { class: "inv-edit-field" }, [el("span", { text: "Shelf" }), shelfSelect]),
        remove,
      ]));
    });
    box.append(button("Add another location", () => {
      extras.push({ slot: "", unit: "", shelf: "1", pos: 0, isNew: true });
      draw();
    }, "secondary zig-extra-add"));
    box.primarySpot = primarySpot;
  };
  draw();
  return box;
}

// Edit: turn on counting an item as cases plus a smaller unit, such as sleeves.
const CASE_SPLIT_LABEL_MAX = Z.CASE_SPLIT_LABEL_MAX;

function caseSplitEditor(session, row) {
  const { el, button } = B;
  const originalUnit = Z.defaultSheetUnit(row.item);
  const uom = String(row.item.uom == null ? "" : row.item.uom).trim();
  const saved = caseSplits()[row.id] || { on: false, caseLabel: "Case", label: "", perCase: null, sheetUnit: originalUnit };
  const fresh = !saved.on && !saved.label && !saved.perCase;
  const draft = {
    on: !!saved.on, caseLabel: saved.caseLabel || "Case", label: saved.label || "",
    perCase: saved.perCase ? String(saved.perCase) : "", sheetUnit: saved.sheetUnit || originalUnit,
    sheetUnitChosen: saved.sheetUnitChosen === true, chooseSheet: false,
  };
  const fillLabels = () => {
    const fromUom = Z.splitLabelFor(row.item);
    if (!fromUom) return;
    if (originalUnit === "larger") { if (fresh) draft.caseLabel = fromUom; }
    else if (!draft.label) { if (fresh) draft.caseLabel = "Case"; draft.label = fromUom; }
  };
  if (draft.on) fillLabels();
  const box = el("div", { class: "zig-split-edit", "data-split-id": String(row.id) });
  const status = el("p", { class: "zig-split-status", role: "status" });
  const clean = (v) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim();

  const draw = () => {
    box.textContent = "";
    const toggle = el("input", {
      type: "checkbox", role: "switch", class: "zig-split-switch", "aria-label": "Count " + row.name + " in two units",
      disabled: B.readOnly() || null,
    });
    toggle.checked = draft.on;
    toggle.addEventListener("change", () => { draft.on = toggle.checked; if (draft.on) fillLabels(); status.textContent = ""; draw(); });
    box.append(el("label", { class: "zig-split-toggle" }, [toggle, el("span", { text: "Count in two units" })]));
    if (draft.on) {
      const bigger = el("input", {
        type: "text", class: "zig-edit-text zig-split-case-label", maxlength: "40", value: draft.caseLabel,
        placeholder: "Case", autocomplete: "off", "aria-label": "Larger unit name for " + row.name,
      });
      bigger.value = draft.caseLabel;
      const label = el("input", {
        type: "text", class: "zig-edit-text zig-split-label", maxlength: "40", value: draft.label,
        placeholder: "Sleeves", autocomplete: "off", "aria-label": "Smaller unit name for " + row.name,
      });
      label.value = draft.label;
      const per = el("input", {
        type: "text", inputmode: "numeric", class: "inv-edit-par zig-split-per", maxlength: "6", value: draft.perCase,
        "aria-label": "How many smaller units make one larger unit for " + row.name,
      });
      per.value = draft.perCase;
      const perText = el("span");
      const largerOption = el("option", { value: "larger" });
      const smallerOption = el("option", { value: "smaller" });
      const sheet = el("select", { class: "zig-split-sheet", "aria-label": "Sheet counts in for " + row.name, disabled: B.readOnly() || null },
        [el("option", { value: "", text: "Choose the unit for the sheet" }), largerOption, smallerOption]);
      const summary = el("p", { class: "zig-split-sheet-summary", role: "status" });
      const choice = el("label", { class: "inv-edit-field zig-split-sheet-choice" }, [el("span", { text: "Choose which unit goes on the sheet" }), sheet]);
      choice.hidden = !draft.chooseSheet;
      const change = button("Change sheet unit", () => {
        draft.chooseSheet = true;
        choice.hidden = false;
        change.hidden = true;
        sheet.focus();
      }, "secondary zig-split-sheet-change");
      change.hidden = !!draft.chooseSheet;
      const help = el("p", { class: "muted zig-split-help" });
      const update = () => {
        const big = clean(draft.caseLabel) || "Case";
        const small = clean(draft.label) || "the smaller unit";
        perText.textContent = "How many in one " + big;
        largerOption.textContent = big;
        smallerOption.textContent = clean(draft.label) || "Smaller unit";
        sheet.value = "";
        const n = Number(draft.perCase);
        summary.textContent = "Sheet counts in: " + (draft.sheetUnit === "smaller" ? small : big) + (draft.sheetUnit === originalUnit
          ? " (same as today)" : " (changed from " + (uom || "the item's unit") + ")");
        help.textContent = Number.isInteger(n) && n > 0 ? "1 " + big + " = " + n + " " + small + "." : "";
      };
      bigger.addEventListener("input", () => { draft.caseLabel = bigger.value; status.textContent = ""; update(); });
      label.addEventListener("input", () => { draft.label = label.value; status.textContent = ""; update(); });
      per.addEventListener("input", () => { draft.perCase = per.value.trim(); status.textContent = ""; update(); });
      sheet.addEventListener("change", () => {
        const next = sheet.value;
        if (next !== "larger" && next !== "smaller") return;
        if (next !== draft.sheetUnit && next !== originalUnit) {
          const to = next === "smaller" ? (clean(draft.label) || "the smaller unit") : (clean(draft.caseLabel) || "Case");
          if (!window.confirm("This changes what goes on the sheet from " + (uom || "the item's unit") + " to " + to + ".")) {
            sheet.value = "";
            return;
          }
        }
        if (next !== draft.sheetUnit) {
          draft.sheetUnit = next;
          draft.sheetUnitChosen = true;
        }
        draft.chooseSheet = false;
        choice.hidden = true;
        change.hidden = false;
        status.textContent = "";
        update();
      });
      update();
      box.append(
        el("div", { class: "inv-edit-fields zig-split-fields" }, [
          el("label", { class: "inv-edit-field" }, [el("span", { text: "Larger unit name" }), bigger]),
          el("label", { class: "inv-edit-field" }, [el("span", { text: "Smaller unit name" }), label]),
          el("label", { class: "inv-edit-field" }, [perText, per]),
        ]),
        summary,
        ...(B.readOnly() ? [] : [change, choice]),
        help,
      );
    }
    const save = button("Save two-unit setting", async () => {
      const label = clean(draft.label);
      const caseLabel = clean(draft.caseLabel) || "Case";
      if (draft.on && !label) { status.textContent = "Name the smaller unit, such as Sleeves."; return; }
      if (draft.on && Array.from(caseLabel).length > CASE_SPLIT_LABEL_MAX) { status.textContent = "The larger unit name can be up to " + CASE_SPLIT_LABEL_MAX + " characters."; return; }
      if (draft.on && Array.from(label).length > CASE_SPLIT_LABEL_MAX) { status.textContent = "The smaller unit name can be up to " + CASE_SPLIT_LABEL_MAX + " characters."; return; }
      if (draft.on && !/^\d+$/.test(draft.perCase)) { status.textContent = "Enter how many " + (label || "smaller units") + " make one " + caseLabel + ", as a whole number."; return; }
      if (draft.on && Number(draft.perCase) < 1) { status.textContent = "How many in one " + caseLabel + " should be 1 or more."; return; }
      save.disabled = true;
      status.textContent = "Saving…";
      try {
        const body = { store: store(), id: row.id, on: draft.on };
        if (draft.on || label) body.label = label;
        if (draft.on) {
          body.perCase = Number(draft.perCase);
          body.caseLabel = caseLabel;
          if (draft.sheetUnitChosen && (saved.sheetUnitChosen !== true || draft.sheetUnit !== saved.sheetUnit)) {
            body.sheetUnit = draft.sheetUnit;
            body.sheetUnitChosen = true;
          }
        }
        // Send counts typed before this change first, under the previous setting.
        const openBefore = B.count();
        if (openBefore && openBefore.session && openBefore.session.workflow === "monthly") await openBefore.saver.flush();
        const reply = await api("saveZiggisCaseSplit", body);
        remember({ caseSplits: reply.caseSplits || {}, caseSplitsRevision: reply.caseSplitsRevision });
        const open = B.count();
        if (open && open.session && open.session.workflow === "monthly") {
          await open.saver.flush();
          const fresh = await api("getZiggisSession", { sessionId: open.session.id });
          if (fresh && fresh.counts) open.saver.mergeRemote(Object.assign({}, fresh, { counts: toScreen(fresh.counts, open.saver.map || keyMap(open.items)) }));
          const items = countItems(session.workflow, sourceItems(session.workflow));
          const before = byId(open.saver.counts);
          open.saver.map = keyMap(items);
          screenPlaces = session.workflow === "monthly" ? extraPlaces(items) : {};
          open.saver.counts = toScreen(before, open.saver.map);
          B.setItems(items);
        }
        status.textContent = draft.on ? "Saved. Counters see " + caseLabel + " and " + label + "." : "Saved. This item is counted in one unit.";
      } catch (err) {
        save.disabled = false;
        status.textContent = err.message;
      }
    }, "secondary zig-split-save");
    if (!B.readOnly()) box.append(save);
    box.append(status);
  };
  draw();
  return box;
}

function otherItems(session, state) {
  const here = new Set(state.rows.map((r) => r.id).concat(state.removed || []));
  const names = new Set(state.rows.map((r) => r.item.name.toLowerCase()));
  const list = session.workflow === "dry" ? data.catalog.dry : data.catalog[session.workflow] || [];
  return Z.sortByLocation(list.filter((item) => !here.has(item.id) && !names.has(item.name.toLowerCase())));
}

function floorLocationLine(row, index) {
  const base = (index + 1) + " · " + (row.item.meta || row.item.areaName || "");
  const location = row.item.source ? row.item.source.location || "" : "";
  const local = !!(row.item.source && row.item.source.isLocal);
  const named = local ? (savedUnitName(0) ? unitLabel(0) : "Unit 0") : namedUnitForLocation(location);
  return B.el("p", {
    class: "inv-item-meta", text: base + (named ? " · " + named : ""),
    "data-unit-label": named ? location : location || null, "data-unit-base": base, "data-unit-kind": local ? "floor-local" : "floor",
  });
}

// Edit for the On Floor section: its own order, and which items are on the floor list.
function paintFloorEdit(session, state) {
  const { el, button } = B;
  const status = el("p", { id: "invEditStatus", class: "inv-save", role: "status" });
  const list = el("ol", { class: "inv-edit-list zig-floor-edit" });
  state.rows.forEach((row, index) => {
    const handle = el("button", { type: "button", class: "inv-drag", "aria-label": "Drag to move " + row.name, text: "≡" });
    const li = el("li", { class: "inv-edit-row" + (state.focusId === row.id ? " zig-edit-found" : ""), "data-edit-index": String(index), "data-floor-id": String(row.id) }, [
      handle,
      el("div", { class: "inv-edit-info" }, [
        el("strong", { text: row.name }),
        floorLocationLine(row, index),
        state.spotBoxes ? countBoxEditor(session, state, row) : null,
      ]),
      el("div", { class: "inv-edit-moves" }, [
        el("button", { type: "button", class: "secondary inv-move", "data-move": "up", "aria-label": "Move " + row.name + " up", text: "▲", disabled: index === 0, onclick: () => B.moveEditRow(index, -1) }),
        el("button", { type: "button", class: "secondary inv-move", "data-move": "down", "aria-label": "Move " + row.name + " down", text: "▼", disabled: index === state.rows.length - 1, onclick: () => B.moveEditRow(index, 1) }),
        button("Remove", () => {
          state.rows.splice(index, 1);
          state.off.push({ id: row.id, name: row.name });
          if (!state.removed.includes(row.id)) state.removed.push(row.id);
          paintFloorEdit(session, state);
        }, "secondary zig-floor-remove", { "aria-label": "Remove " + row.name + " from the On Floor list" }),
      ]),
    ]);
    B.addDrag(handle, li, list);
    list.append(li);
  });
  const offList = el("ul", { class: "zig-floor-off" }, state.off.map((item) => el("li", {}, [
    el("span", { text: item.name }),
    button("Add", () => {
      state.off = state.off.filter((other) => other.id !== item.id);
      state.removed = state.removed.filter((id) => id !== item.id);
      const base = floorEligible(B.count().items).find((other) => other.itemNo === item.id);
      state.rows.push({ id: item.id, name: item.name, item: base || { meta: "" } });
      paintFloorEdit(session, state);
    }, "secondary zig-floor-add", { "aria-label": "Add " + item.name + " to the On Floor list" }),
  ])));
  const save = button("Save", async () => {
    save.disabled = true;
    status.textContent = "Saving…";
    try {
      const open = B.count();
      await open.saver.flush();
      const ids = state.rows.map((r) => r.id);
      await saveSpotSettings(state);
      const reply = await api("saveZiggisFloorOrder", { store: store(), ids, removed: state.removed });
      remember({ floorOrder: reply.floorOrder || { ids, removed: state.removed } });
      const items = milkItems(session);
      const before = byId(open.saver.counts);
      open.saver.map = keyMap(items);
      screenPlaces = session.workflow === "monthly" ? extraPlaces(items) : {};
      open.saver.counts = toScreen(before, open.saver.map);
      B.setItems(items);
      B.leaveEdit();
      B.flashSaved("Saved");
    } catch (err) { save.disabled = false; status.textContent = err.message; }
  }, "inv-save-edit");
  B.paint([
    el("div", { class: "inv-count-bar" }, [button("← Cancel", B.leaveEdit, "secondary inv-back"),
      el("div", { class: "inv-count-head" }, [el("div", { class: "inv-count-title" }, [el("strong", { text: "Edit On Floor order" })])])]),
    editNavigation(session, state),
    el("p", { class: "muted inv-hint", text: "Put the floor items in the order you walk them. Remove items that are not counted on the floor, or add them back below. Counts are not changed." }),
    state.rows.length ? list : el("p", { class: "muted", text: "No items are on the On Floor list." }),
    el("h3", { class: "zig-floor-off-title", text: "Not on the On Floor list" }),
    state.off.length ? offList : el("p", { class: "muted", text: "Every item is on the On Floor list." }),
    el("div", { class: "inv-bar inv-edit-bar" }, [status, button("Cancel", B.leaveEdit, "secondary"), save]),
  ]);
  attachEditSearch();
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
  if (session.workflow === "milk") {
    const win = Z.milkWindowFromOrders(orders, new Date());
    return Z.vendorOrder(items.map((i) => Z.milkItemForWindow(i, win)), hand, orders, s.milkDays);
  }
  return Z.vendorOrder(items, hand, orders, s.pepsiDays);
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

  const ensureSaved = async () => {
    if (saved) return saved;
    const release = saver.holdRefresh();
    try { return await submitSaved(); }
    finally { release(); }
  };
  let saved = null;
  const submitSaved = async () => {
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
    saved = await api("submitZiggisSession", { sessionId: session.id, counts: batch.counts, orders, splitVersion: 2, countDefaults: session.workflow === "monthly" ? 1 : undefined });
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
    const release = saver.holdRefresh();
    try { await api("saveZiggisDraft", { sessionId: session.id, discard: true }); B.closeCount(true); B.go("home"); }
    catch (err) { status.append(B.notice(err.message, "error")); }
    finally { release(); }
  }, "secondary zig-discard", { disabled: B.readOnly() }));
  B.paint(parts);
}

function simpleReview(session, saver) {
  const fed = (data.feed && data.feed.prices) || {};
  const invoice = session.workflow === "milk" && data.feed && data.feed.prairie ? data.feed.prairie : null;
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
    const locationOf = {};
    (B.count() ? B.count().items : []).forEach((item) => { if (item.source && item.source.location) locationOf[item.itemNo] = item.source.location; });
    const orderUnit = (l) => namedUnitForLocation(locationOf[l.id]);
    const shown = lines.filter((l) => (showAll || l.orderQty > 0 || l.callout) && (!q || l.name.toLowerCase().includes(q) || orderUnit(l).toLowerCase().includes(q)));
    shown.forEach((l) => {
      const ctl = orderControl(l, saver, refresh);
      const unit = orderUnit(l);
      list.append(el("article", { class: "inv-line", "data-item": l.id }, [
        el("div", { class: "inv-item-head" }, [el("h3", { text: l.name }), ctl.badge]),
        locationOf[l.id] ? el("p", { class: "inv-item-meta zig-order-unit", "data-unit-label": locationOf[l.id], "data-unit-kind": "order", hidden: !unit, text: unit }) : null,
        l.callout ? el("p", { class: "zig-callout", text: l.callout + " (buffer " + l.bufferPct + "%)" }) : null,
        el("div", { class: "inv-facts" }, [fact("On hand", shortQty(l.onHand)), fact("Par", shortQty(l.par)), fact("Suggested", String(l.suggested))]),
        el("p", { class: "inv-item-meta", text: "Daily usage " + shortQty(l.dailyUsage) + (l.caseQty ? " · " + l.caseQty + " per case" : "") + (l.uom ? " · " + l.uom : "") + (invoice && fed[l.id] ? " · " + money(fed[l.id].price) + " each" : "") }),
        ctl.node,
      ]));
    });
    if (!shown.length) list.append(el("p", { class: "muted", text: "Nothing to order." }));
  }
  fill();
  const pickOnReview = (id) => {
    if (B.readOnly()) return;
    saver.setOrder(Z.MILK_WINDOW_KEY, Z.milkWindow(id).code);
    const win = milkWindowNow();
    milkTop.querySelectorAll("[data-milk-window]").forEach((o) => o.setAttribute("aria-pressed", String(o.dataset.milkWindow === win)));
    milkTop.querySelector(".zig-milk-window-copy").textContent = Z.milkWindow(win).copy + ".";
    const open = B.count();
    const items = milkItems(session);
    open.saver.map = keyMap(items);
    B.setItems(items);
    fill();
  };
  const milkTop = session.workflow === "milk" ? milkWindowPicker(session, pickOnReview) : null;
  const extra = session.workflow === "dry" ? button("Daily Usage / Par Calculator", () => B.go("usage"), "secondary")
    : invoice ? el("p", { class: "muted zig-invoice", text: "Prairie Farms prices from the " + formatFriendlyDate(invoice.invoiceDate || invoice.at) + " invoice." }) : null;
  return [milkTop, top, extra, filters, search, list];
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
      const card = el("article", { class: "inv-line", "data-item": l.id }, [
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
    el("p", { class: "muted", text: revel ? "Loaded from Revel " + formatChicagoWhen(revel.at) + " CT" + (revel.from && revel.to ? " (" + formatFriendlyDate(revel.from) + " – " + formatFriendlyDate(revel.to) + ")" : "") + ". Change any item that ran out early." : "Enter Units Sold from the Revel Product Mix report, or import its CSV." }),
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
    return Z.monthlySnapshot(data.catalog, countsWithDefaults(byId(saver.counts)), session.period, { feed, overrides }, caseSplits());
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

function portalPanel(w, sessionId, lines, existing) {
  const { el, button } = B;
  const bridge = B;
  const portal = Z.PORTALS[w.vendor];
  const status = el("div", { "aria-live": "polite", class: "zig-portal-status" });
  const progress = el("progress", { class: "inv-progress", hidden: true, "aria-label": "Sending to " + portal.name });
  const steps = el("ol", { class: "zig-steps", hidden: true, "aria-label": portal.name + " progress" },
    [["queued", "Queued"], ["processing", "Sending"], ["confirmed", "Confirmed"]].map(([id, label]) => el("li", { "data-step": id, text: label })));
  let job = existing || null;
  const saveCsv = () => {
    const now = lines();
    const file = Z.orderCsv(store(), w.id, now, new Date());
    download(file.name, new Blob([file.text], { type: "text/csv;charset=utf-8" }));
    const missing = Z.isVendorList(w.id) ? [] : Z.missingProductIds(now);
    if (missing.length) status.append(B.notice("Left out, no Gold Seal product ID: " + missing.join(", "), "warn"));
  };
  const send = button(portal.action, () => {
    if (job && (job.status === "queued" || job.status === "processing")) { watch(); return; }
    if (!lines().some((l) => l.orderQty > 0)) { status.textContent = ""; status.append(B.notice("There is nothing to order.", "warn")); return; }
    if (!window.confirm(portal.action + "? Wait here until it confirms.")) return;
    run();
  }, "zig-portal", { disabled: B.readOnly() });

  function show(st) {
    if (st.job) job = st.job;
    status.textContent = "";
    card.setAttribute("data-phase", st.phase);
    const at = st.phase === "confirmed" ? 2 : st.step === "processing" ? 1 : 0;
    steps.hidden = !(st.phase === "waiting" || st.phase === "confirmed");
    Array.from(steps.children).forEach((li, i) => {
      li.classList.toggle("is-done", i < at || st.phase === "confirmed");
      li.classList.toggle("is-now", i === at && st.phase === "waiting");
    });
    if (st.phase === "waiting") {
      status.append(el("p", { class: "inv-notice zig-waiting", role: "status" }, [el("span", { class: "zig-spinner", "aria-hidden": "true" }), el("span", { text: st.text })]));
    } else if (st.phase === "confirmed") {
      const j = st.job || {};
      const r = j.receipt || {};
      const rows = [fact("Confirmation", j.confirmation || st.text.replace(/^Confirmed\. /, ""))];
      if (j.completedAt) rows.push(fact("Confirmed at", formatChicagoWhen(j.completedAt) + " CT"));
      if (r.deliveryDate) rows.push(fact("Delivery", r.deliveryDate));
      if (r.items) rows.push(fact("Items", r.items));
      if (r.total) rows.push(fact("Total", r.total));
      status.append(el("div", { class: "inv-notice inv-notice-good zig-receipt", role: "status" }, [
        el("strong", { text: portal.name + " confirmed this order." }),
        el("div", { class: "inv-facts" }, rows),
        r.note ? el("p", { text: r.note }) : null,
      ]));
    } else if (st.timedOut) {
      status.append(B.notice(st.text, "warn"));
    } else {
      status.append(el("div", { class: "inv-notice inv-notice-error zig-portal-failed", role: "alert" }, [
        el("p", { text: portal.name + " did not confirm this order. " + st.text }),
        el("p", { text: "You can download the order as a CSV and enter it on the " + portal.name + " site." }),
        button("Download CSV", saveCsv, "secondary zig-csv-fallback"),
      ]));
    }
  }

  async function follow(start) {
    send.disabled = true;
    progress.hidden = false;
    show({ phase: "waiting", step: job && job.status === "processing" ? "processing" : "queued", text: "Sending to " + portal.name + "… please wait for confirmation." });
    try {
      const end = await Z.waitForPortal(start, (prev) => api("getZiggisOrderJob", { jobId: prev.job.id }), {
        onState: show, alive: () => bridge.alive() && card.isConnected,
      });
      if (end.phase === "left") return;
      if (end.timedOut) { send.textContent = "Check status"; send.disabled = false; }
      else if (!end.ok) { send.textContent = "Try again"; send.disabled = B.readOnly(); }
      else send.hidden = true;
    } catch (err) {
      send.disabled = B.readOnly();
      const open = job && (job.status === "queued" || job.status === "processing");
      if (open) send.textContent = "Check status";
      show({ phase: "failed", text: err.message, timedOut: open });
    }
    progress.hidden = true;
  }
  async function run() {
    send.disabled = true;
    let id;
    try { id = await sessionId(); } catch (err) { send.disabled = false; status.textContent = ""; status.append(B.notice(err.message, "error")); return; }
    if (!id) return;
    job = null;
    await follow(() => api("submitZiggisPortal", { sessionId: id }));
  }
  function watch() {
    const id = job.id;
    return follow(() => api("getZiggisOrderJob", { jobId: id }));
  }
  const csv = w.vendor === "goldseal" ? button("Download CSV", saveCsv, "secondary zig-csv") : null;
  const card = el("div", { class: "card zig-portal-card" }, [el("div", { class: "inv-row" }, [send, csv]), steps, progress, status]);
  card.runNow = () => run();
  if (existing) {
    const st = Z.portalState(Z.portalReply(existing));
    if (st.done) {
      show(st);
      if (st.ok) send.hidden = true; else send.textContent = "Try again";
    } else {
      send.disabled = true;
      setTimeout(() => { if (bridge.alive()) watch(); }, 0);
    }
  }
  return card;
}

// ---- history and records --------------------------------------------------

function paintHistory() {
  const { el } = B;
  const rows = (data.history || []).map((h) => el("button", { type: "button", class: "inv-mode", onclick: () => B.go("record", { sessionId: h.id }) }, [
    el("span", { class: "inv-mode-name", text: workflowOf(h.workflow).label + (h.period ? " " + h.period : "") }),
    el("span", { class: "inv-mode-detail", text: formatChicagoWhen(h.submittedAt) + " CT · " + (h.submittedByName || "") + " · " + (h.totals ? money(h.totals.total) : h.cases + " ordered") + (h.portal ? " · " + ({ queued: "Queued", processing: "Sending", confirmed: "Confirmed", failed: "Not sent" }[h.portal] || h.portal) : "") }),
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
  if (s.workflow === "milk" && (snap.milkWindow === "wed" || snap.milkWindow === "fri")) parts.push(el("p", { class: "muted zig-milk-window-copy", text: Z.milkWindow(snap.milkWindow).copy + "." }));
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
      const panel = portalPanel(w, async () => s.id, () => lines, reply.job);
      parts.push(panel);
      if (autoSend === s.id) { autoSend = ""; setTimeout(() => panel.runNow(), 0); }
    }
    parts.push(el("div", { class: "card" }, lines.map((l) => el("p", { class: "inv-area-row" }, [el("span", { text: l.name }), el("strong", { text: String(l.orderQty) })]))));
  }
  B.paint(parts);
}

// ---- daily usage ----------------------------------------------------------

// The Par Sheet workspace. It always shows the store's Dry Order items with the
// Par Sheet inputs (from the store sheet's "Par Sheet to Find Daily Usage" tab,
// or saved in the app), so it works before any count is saved in the app.
let parDraft = null;

function parSheetState() {
  const saved = data.parSheet || {};
  return {
    startDate: saved.startDate || "",
    endDate: saved.endDate || "",
    days: Z.num(saved.days) || Z.DEFAULT_PAR_SHEET_DAYS,
    rows: JSON.parse(JSON.stringify(saved.rows || {})),
  };
}

function paintUsage() {
  const { el, button } = B;
  const items = (data.catalog && data.catalog.dry) || [];
  // Unsaved typing survives leaving and coming back; otherwise show the latest saved Par Sheet.
  if (!parDraft || parDraft.store !== store() || !parDraft.dirty) parDraft = Object.assign({ store: store(), dirty: false }, parSheetState());
  const draft = parDraft;
  const parts = [B.pageTop("Daily Usage / Par Calculator", back())];
  parts.push(el("p", { class: "muted inv-hint", text: "Works like the store sheet's \"Par Sheet to Find Daily Usage\" tab. Enter the count after the order arrived (Start), anything received in between, and the count before the next order (End). Daily usage is (Start + Received − End) ÷ days, and the suggested Par is " + Z.PAR_DAYS + " days of usage." }));
  if (!items.length) {
    parts.push(B.notice("No Dry Order items yet. Add this store's item list in Inventory Settings."));
    B.paint(parts);
    return;
  }

  const startDate = el("input", { type: "date", id: "zigParStart", value: draft.startDate, disabled: B.readOnly() });
  const endDate = el("input", { type: "date", id: "zigParEnd", value: draft.endDate, disabled: B.readOnly() });
  const daysInput = numberInput(draft.days, (v) => { draft.days = v; draft.dirty = true; recalc(); }, { id: "zigParDays", "aria-label": "Days between counts" });
  const daysField = field("Days between counts", daysInput, "From the store sheet");
  const daysNote = el("p", { class: "muted", id: "zigParDaysNote", "aria-live": "polite" });
  const onDate = () => { draft.startDate = startDate.value || ""; draft.endDate = endDate.value || ""; draft.dirty = true; recalc(); };
  startDate.addEventListener("change", onDate);
  endDate.addEventListener("change", onDate);
  parts.push(el("div", { class: "card zig-grid zig-par-dates" }, [field("Start date", startDate), field("End date", endDate), daysField, daysNote]));

  const counts = data.dryCounts || [];
  if (counts.length >= 2) {
    const pick = (id, chosen) => {
      const sel = el("select", { id }, counts.map((c) => el("option", { value: c.id, text: formatChicagoWhen(c.at) + " CT" })));
      sel.value = chosen;
      return sel;
    };
    const older = counts.find((c) => Z.daysBetween(c.at, counts[0].at) >= Z.MIN_USAGE_DAYS) || counts[counts.length - 1];
    const a = pick("zigUsageA", older.id);
    const b = pick("zigUsageB", counts[0].id);
    const fill = button("Fill from saved Dry Order counts", () => {
      try {
        const got = Z.parSheetFromCounts(items, counts.find((c) => c.id === a.value), counts.find((c) => c.id === b.value));
        draft.rows = got.rows;
        draft.startDate = got.startDate;
        draft.endDate = got.endDate;
        draft.dirty = true;
        paintUsage();
      } catch (err) { status.textContent = ""; status.append(B.notice(err.message, "warn")); }
    }, "secondary", { disabled: B.readOnly() });
    parts.push(el("div", { class: "card zig-par-fill" }, [el("strong", { text: "Optional: fill from saved Dry Order counts" }),
      el("div", { class: "zig-grid" }, [field("First count", a), field("Second count", b)]), el("div", { class: "inv-row" }, [fill])]));
  }

  const status = el("div", { "aria-live": "polite", id: "zigParStatus" });
  const cells = {};
  const body = el("tbody");
  items.forEach((item) => {
    const row = draft.rows[item.id] || (draft.rows[item.id] = { start: null, received: null, end: null });
    const input = (key, label) => {
      const box = numberInput(row[key], (v) => { row[key] = v; draft.dirty = true; recalcRow(item.id); }, { "aria-label": label + " for " + item.name, ["data-par-" + key]: item.id, allowNegative: true });
      box.className = "zig-par-input";
      return box;
    };
    const now = el("td", { class: "zig-par-now" });
    const usage = el("td", { "data-par-usage": item.id });
    const par = el("td", { "data-par-par": item.id });
    cells[item.id] = { now, usage, par };
    body.append(el("tr", { "data-par-row": item.id }, [
      el("td", { text: item.name }), now,
      el("td", {}, [input("start", "Start count")]),
      el("td", {}, [input("received", "Received")]),
      el("td", {}, [input("end", "End count")]),
      usage, par,
    ]));
  });
  const head = ["Item", "Current / day · Par", "Start count", "Received", "End count", "New / day", "Suggested Par (" + Z.PAR_DAYS + " days)"];
  parts.push(el("div", { class: "card zig-scroll" }, [el("table", { class: "zig-table zig-par-table" }, [
    el("thead", {}, [el("tr", {}, head.map((t) => el("th", { text: t })))]), body,
  ])]));

  const save = button("Save Par Sheet", async () => {
    save.disabled = true;
    status.textContent = "";
    try {
      const reply = await api("saveZiggisParSheet", { store: store(), parSheet: { startDate: draft.startDate, endDate: draft.endDate, days: draft.days, rows: draft.rows } });
      remember({ parSheet: reply.parSheet });
      draft.dirty = false;
      status.append(B.notice("Par Sheet saved.", "good"));
    } catch (err) { status.append(B.notice(err.message, "error")); }
    save.disabled = false;
  }, null, { disabled: B.readOnly() });
  const apply = button("Apply New Usage & Pars", async () => {
    const days = Z.parSheetDays(draft);
    const changes = items.map((item) => Object.assign({ id: item.id }, Z.parSheetRow(draft.rows[item.id], days)))
      .filter((c) => c.dailyUsage !== null)
      .map((c) => ({ id: c.id, dailyUsage: c.dailyUsage, par: c.par }));
    if (!changes.length) { status.textContent = ""; status.append(B.notice("Enter a Start count and an End count for at least one item first.", "warn")); return; }
    if (!window.confirm("Update daily usage and Par for " + changes.length + " items?")) return;
    apply.disabled = true;
    status.textContent = "";
    try {
      if (draft.dirty) {
        const savedSheet = await api("saveZiggisParSheet", { store: store(), parSheet: { startDate: draft.startDate, endDate: draft.endDate, days: draft.days, rows: draft.rows } });
        remember({ parSheet: savedSheet.parSheet });
        draft.dirty = false;
      }
      const reply = await api("saveZiggisItems", { store: store(), changes });
      remember({ catalog: reply.catalog });
      items.forEach((item) => {
        const fresh = (reply.catalog.dry || []).find((d) => d.id === item.id);
        if (fresh) { item.dailyUsage = fresh.dailyUsage; item.par = fresh.par; }
      });
      recalc();
      status.append(B.notice("Updated daily usage and Par for " + changes.length + " items.", "good"));
    } catch (err) { status.append(B.notice(err.message, "error")); }
    apply.disabled = false;
  }, "secondary", { disabled: B.readOnly() });
  parts.push(el("div", { class: "inv-row zig-par-actions" }, [save, apply]), status);

  function recalcRow(id) {
    const item = items.find((i) => i.id === id);
    const c = cells[id];
    const calc = Z.parSheetRow(draft.rows[id], Z.parSheetDays(draft));
    c.now.textContent = shortQty(Z.num(item.dailyUsage)) + " · " + shortQty(Z.num(item.par));
    c.usage.textContent = calc.dailyUsage === null ? "—" : shortQty(calc.dailyUsage);
    c.par.textContent = calc.par === null ? "—" : shortQty(calc.par);
  }
  function recalc() {
    const bothDates = !!(draft.startDate && draft.endDate);
    const days = Z.parSheetDays(draft);
    daysInput.disabled = bothDates || B.readOnly();
    if (bothDates) daysInput.value = days ? String(days) : "";
    daysNote.textContent = "";
    daysNote.className = "muted";
    if (bothDates && Z.daysBetween(draft.startDate, draft.endDate) <= 0) {
      daysNote.textContent = "The end date should be after the start date.";
      daysNote.className = "zig-par-warn";
    } else if (days > 0 && days < Z.MIN_USAGE_DAYS) {
      daysNote.textContent = "Only " + days + " days between counts. " + Z.MIN_USAGE_DAYS + " or more gives a steadier daily usage.";
      daysNote.className = "zig-par-warn";
    } else if (days > 0) {
      daysNote.textContent = days + " days between counts.";
    }
    items.forEach((item) => recalcRow(item.id));
  }
  recalc();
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
    vendorListCard(),
    el("section", { class: "card" }, [el("h2", { class: "zig-h2", text: "Pre-load schedule" }),
      el("p", { class: "muted", text: "Fresh items and prices load before these count or order days." }),
      el("div", { class: "zig-days" }, days), field("Time", hour)]),
    status, save,
  ];
  if (data.canManage && !B.readOnly()) parts.push(importCard());
  B.paint(parts);
}

function vendorListCard() {
  const { el, button } = B;
  const status = el("div", { "aria-live": "polite" });
  const which = el("select", { id: "zigVendorList", disabled: B.readOnly() }, [el("option", { value: "milk", text: "Milk (Prairie Farms)" }), el("option", { value: "pepsi", text: "Pepsi" })]);
  const name = el("input", { type: "text", id: "zigVendorName", maxlength: "120", disabled: B.readOnly() });
  const uom = el("input", { type: "text", id: "zigVendorUom", maxlength: "40", disabled: B.readOnly() });
  const vals = { par: null, dailyUsage: null };
  const par = numberInput("", (v) => { vals.par = v; }, { id: "zigVendorPar" });
  const usage = numberInput("", (v) => { vals.dailyUsage = v; }, { id: "zigVendorUsage" });
  const summary = el("p", { class: "muted" });
  const describe = () => { summary.textContent = (data.catalog.milk || []).length + " Milk items · " + (data.catalog.pepsi || []).length + " Pepsi items. Open a Milk or Pepsi order and tap Edit to change items and Pars."; };
  describe();
  const add = button("Add item", async () => {
    status.textContent = "";
    if (!name.value.trim()) { status.append(B.notice("Give the item a name.", "warn")); return; }
    add.disabled = true;
    try {
      const reply = await api("saveZiggisItems", { store: store(), add: [{ list: which.value, name: name.value.trim(), uom: uom.value.trim(), par: vals.par, dailyUsage: vals.dailyUsage }] });
      remember({ catalog: reply.catalog });
      status.append(B.notice("Added " + name.value.trim() + ".", "good"));
      [name, uom, par, usage].forEach((i) => { i.value = ""; });
      vals.par = null; vals.dailyUsage = null;
      describe();
    } catch (err) { status.append(B.notice(err.message, "error")); }
    add.disabled = false;
  }, "secondary zig-vendor-add", { disabled: B.readOnly() });
  return el("section", { class: "card" }, [el("h2", { class: "zig-h2", text: "Milk and Pepsi items" }), summary,
    el("div", { class: "zig-grid" }, [field("List", which), field("Item name", name), field("Unit of measure", uom), field("Par", par), field("Daily usage", usage)]),
    add, status]);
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
