// Inventory / Order math and CSV files. No page code here.
// apps-script/Code.gs has the same math and is what gets saved on submit.
// tests/inventory.test.js compares the two.

import { calendarDayKey } from "./dates.js";

export const INVENTORY_MODES = [
  { id: "both", label: "Inventory + Truck Order", detail: "Count everything, then build the truck order." },
  { id: "inventory", label: "Inventory Only", detail: "Count everything. No order." },
  { id: "order", label: "Truck Order Only", detail: "Count only the items on the order guide, then build the order." },
];

export const RANCH_INVENTORY_STORES = ["WPR", "CPR"];

export function modeLabel(mode) {
  const found = INVENTORY_MODES.find((item) => item.id === mode);
  return found ? found.label : "";
}

export function numberOrNull(value) {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

// Reads what someone typed. Blank gives null; anything that is not a number
// from 0 to 9999 gives NaN so the screen can flag it.
export function readTypedQty(text, wholeOnly) {
  const raw = String(text == null ? "" : text).trim().replace(",", ".");
  if (!raw) return null;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(raw)) return NaN;
  const n = Number(raw);
  if (n > 9999 || (wholeOnly && !Number.isInteger(n))) return NaN;
  return Math.round(n * 1000) / 1000;
}

// How many of the inner item are in one case. "24 / 250 CNT" is 24.
// A pack size without a leading count is treated as one.
export function caseCount(packSize) {
  const match = /^\s*(\d+)\s*\//.exec(String(packSize || ""));
  const n = match ? Number(match[1]) : 1;
  return n > 0 ? n : 1;
}

// Pars are written like "2.5 cs", "12 ea", or "20 lbs". No unit means cases.
export function parsePar(text) {
  const match = /^\s*(\d*\.?\d+)\s*([a-z]*)\.?\s*$/i.exec(String(text == null ? "" : text));
  if (!match) return null;
  let unit = match[2].toLowerCase();
  if (!unit || unit === "cs" || unit === "case" || unit === "cases") unit = "cs";
  else if (unit === "ea" || unit === "each") unit = "ea";
  else if (unit === "lb" || unit === "lbs") unit = "lb";
  else return null;
  return { qty: Number(match[1]), unit };
}

function round6(value) {
  return Math.round(value * 1000000) / 1000000;
}

export function martinItem(itemNo) {
  return String(itemNo || "").slice(2, 8);
}

export function itemKey(item) {
  // Ziggi's extra storage locations are separate rows of the same item.
  return item.area + "|" + (item.extraLoc ? item.itemNo + "~" + item.extraLoc : item.itemNo);
}

function isOrderable(item) {
  return /^\d{6}$/.test(martinItem(item.itemNo)) && !!parsePar(item.par);
}

export function isEntered(entry) {
  return !!entry && (numberOrNull(entry.c) !== null || numberOrNull(entry.e) !== null);
}

// A blank box counts as 0. An item is left blank when its Cases box is blank,
// or when it has an Each box and that is blank.
export function isBlankCount(item, entry) {
  const e = entry || {};
  if (numberOrNull(e.c) === null) return true;
  return caseCount(item.packSize) > 1 && numberOrNull(e.e) === null;
}

export function blankCountItems(items, counts) {
  return items.filter((item) => isBlankCount(item, (counts || {})[itemKey(item)]));
}

// Rows that must be counted. A truck order needs only the items it can order.
export function requiredItems(items, mode) {
  if (mode !== "order") return items.slice();
  const orderable = new Set(items.filter(isOrderable).map((item) => item.itemNo));
  return items.filter((item) => orderable.has(item.itemNo));
}

export function areaProgress(items, counts) {
  const areas = [];
  const byCode = {};
  items.forEach((item) => {
    let area = byCode[item.area];
    if (!area) {
      area = { code: item.area, name: item.areaName, total: 0, counted: 0 };
      byCode[item.area] = area;
      areas.push(area);
    }
    area.total += 1;
    if (isEntered(counts[itemKey(item)])) area.counted += 1;
  });
  return areas;
}

// The next item without a count, starting after the given item and wrapping
// back to the top. With no starting item, this is the first one.
export function nextUncounted(items, counts, afterKey) {
  const start = items.findIndex((item) => itemKey(item) === afterKey) + 1;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[(start + i) % items.length];
    if (!isEntered(counts[itemKey(item)])) return item;
  }
  return null;
}

export function orderLines(items, counts, orders) {
  const lines = [];
  const byItem = {};
  items.forEach((item) => {
    let line = byItem[item.itemNo];
    if (!line) {
      line = {
        itemNo: item.itemNo, martinItem: martinItem(item.itemNo), description: item.description,
        packSize: item.packSize, price: null, par: "", orderArea: "", areas: [], onHand: 0,
      };
      byItem[item.itemNo] = line;
      lines.push(line);
    }
    if (line.price === null) line.price = numberOrNull(item.price);
    if (!parsePar(line.par) && parsePar(item.par)) line.par = String(item.par).trim();
    if (item.orderArea && !line.orderArea) line.orderArea = item.area;
    line.areas.push(item.area);
    const entry = (counts || {})[itemKey(item)] || {};
    line.onHand += (numberOrNull(entry.c) || 0) + (numberOrNull(entry.e) || 0) / caseCount(item.packSize);
  });
  return lines.filter((line) => /^\d{6}$/.test(line.martinItem) && !!parsePar(line.par)).map((line) => {
    const par = parsePar(line.par);
    line.onHand = round6(line.onHand);
    line.orderArea = line.orderArea || line.areas[0];
    // Pounds can't be turned into cases from the pack size, so those are typed in.
    line.parCases = par.unit === "lb" ? null : round6(par.unit === "ea" ? par.qty / caseCount(line.packSize) : par.qty);
    line.suggested = line.parCases === null ? null : Math.max(0, Math.ceil(round6(line.parCases - line.onHand)));
    const typed = numberOrNull((orders || {})[line.itemNo]);
    line.orderQty = typed === null ? line.suggested : typed;
    line.adjusted = typed !== null && typed !== line.suggested;
    line.lineTotal = line.price === null || line.orderQty === null ? null : Math.round(line.price * line.orderQty * 100) / 100;
    return line;
  });
}

export function orderTotals(lines) {
  let total = 0;
  let cases = 0;
  let count = 0;
  let unpriced = 0;
  lines.forEach((line) => {
    if (!(line.orderQty > 0)) return;
    count += 1;
    cases += line.orderQty;
    if (line.lineTotal === null) unpriced += 1;
    else total += line.lineTotal;
  });
  return { total: Math.round(total * 100) / 100, cases, count, unpriced };
}

export function money(value) {
  if (numberOrNull(value) === null) return "No price";
  return Number(value).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function shortQty(value) {
  const n = numberOrNull(value);
  return n === null ? "–" : String(Math.round(n * 100) / 100);
}

// ---- CSV files ------------------------------------------------------------

function csvCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  // A spreadsheet runs text that starts with one of these as a formula.
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function toCsv(rows) {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function countSheetCsv(record) {
  const names = {};
  (record.areas || []).forEach((area) => { names[area.code] = area.name; });
  return toCsv([["Area", "Area Name", "Item #", "Description", "Pack Size", "Case Qty", "Each Qty"]].concat(
    (record.countRows || []).map((row) => [
      row.area, names[row.area] || "", row.itemNo, row.description, row.packSize, row.cases,
      caseCount(row.packSize) > 1 ? row.each : "N/A",
    ]),
  ));
}

export function martinOrderCsv(record) {
  return toCsv([["Item #", "Description", "Pack Size", "Order Qty (cases)", "Price", "Line Total"]].concat(
    (record.orderLines || []).filter((line) => line.orderQty > 0).map((line) => [
      line.martinItem, line.description, line.packSize, line.orderQty,
      line.price === null ? "" : line.price, line.lineTotal === null ? "" : line.lineTotal.toFixed(2),
    ]),
  ));
}

export function csvName(session, kind) {
  const day = calendarDayKey(session.submittedAt) || "draft";
  return session.store + "-" + (kind === "order" ? "Martin-Bros-Order" : "Count-Sheet") + "-" + day + ".csv";
}

// ---- item list file -------------------------------------------------------

// Checks an item list file before an Admin loads it. The backend checks again.
export function readCatalogFile(text, store) {
  let data;
  try { data = JSON.parse(text); } catch (err) { throw new Error("That file is not an item list."); }
  const items = Array.isArray(data) ? data : data && data.items;
  if (!Array.isArray(items) || !items.length) throw new Error("That file has no items.");
  if (data.store && String(data.store).toUpperCase() !== store) {
    throw new Error("That file is for " + data.store + ", not " + store + ".");
  }
  return { items, areas: new Set(items.map((item) => item.area)).size };
}
