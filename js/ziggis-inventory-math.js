// Ziggi's Inventory / Order math. No page code and no store data here.
// Item lists come from the backend at run time.

import { addCalendarDays, calendarDayKey, calendarParts } from "./dates.js";
import { inventoryStoreConfig } from "./inventory-stores.js";

export const PALLET_CUBIC_FEET = 73;
export const FROZEN_LEAD_DAYS = 14;
export const FROZEN_CUTOFF_HOUR = 11; // 10:00 AM Mountain = 11:00 AM Central
export const PAR_DAYS = 4;
export const MIN_USAGE_DAYS = 7;
export const RUNDOWN_CALLOUT = "Holiday cups coming soon — order lean";
export const COLD_FOAM_REMINDER = "Don't forget Sweet Cream Cold Foam";

const DAY_MS = 86400000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function num(value) {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
const n0 = (value) => num(value) || 0;
const round6 = (value) => Math.round(value * 1000000) / 1000000;
const cents = (value) => Math.round(value * 100) / 100;
// Spreadsheet ROUNDUP(x, 0) for positive numbers.
export function roundUp(value) {
  return Math.max(0, Math.ceil(round6(value)));
}

// ---- settings -------------------------------------------------------------

export const HOLIDAY_STAGES = [
  { id: "regular", label: "Regular" },
  { id: "rundown", label: "Pre-Holiday Run-Down" },
  { id: "holiday", label: "Holiday Active" },
];

export function defaultZiggisSettings(store) {
  const config = inventoryStoreConfig(store) || { defaults: {} };
  const d = config.defaults || {};
  return {
    holiday: { rundown: "09-25", holiday: "10-12", regular: "12-15", override: "", rundownBufferPct: 0 },
    frozenMin: d.frozenMin || 120,
    frozenMax: d.frozenMax || 140,
    targetWeeks: 6,
    revelDays: 30,
    daysToSecondDelivery: d.daysToSecondDelivery || 14,
    bufferPct: 10,
    milkDays: 3,
    pepsiDays: 7,
    includeFrozenInDry: false,
    preload: { days: [], hour: 5 },
  };
}

export function validMonthDay(text) {
  const m = /^(\d{2})-(\d{2})$/.exec(String(text || ""));
  if (!m) return false;
  const month = Number(m[1]);
  const day = Number(m[2]);
  const max = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return !!max && day >= 1 && day <= max;
}

function inRange(value, min, max, label, whole) {
  const n = num(value);
  if (n === null || n < min || n > max || (whole && !Number.isInteger(n))) {
    throw new Error(label + " should be " + (whole ? "a whole number" : "a number") + " from " + min + " to " + max + ".");
  }
  return n;
}

export function normalizeZiggisSettings(store, saved) {
  const base = defaultZiggisSettings(store);
  const s = saved || {};
  const h = Object.assign({}, base.holiday, s.holiday || {});
  ["rundown", "holiday", "regular"].forEach((key) => {
    if (!validMonthDay(h[key])) throw new Error("Holiday cup dates should be a month and day.");
  });
  if (h.rundown === h.holiday || h.holiday === h.regular || h.rundown === h.regular) throw new Error("Each holiday cup stage needs its own date.");
  const override = HOLIDAY_STAGES.some((st) => st.id === h.override) ? h.override : "";
  const pick = (key) => (s[key] === undefined || s[key] === null || s[key] === "" ? base[key] : s[key]);
  const out = {
    holiday: {
      rundown: h.rundown, holiday: h.holiday, regular: h.regular, override,
      rundownBufferPct: inRange(h.rundownBufferPct, 0, 100, "Run-down buffer"),
    },
    frozenMin: inRange(pick("frozenMin"), 1, 1000, "Frozen minimum cases", true),
    frozenMax: inRange(pick("frozenMax"), 1, 1000, "Frozen maximum cases", true),
    targetWeeks: inRange(pick("targetWeeks"), 1, 26, "Target weeks"),
    revelDays: inRange(pick("revelDays"), 1, 365, "Days in Revel", true),
    daysToSecondDelivery: inRange(pick("daysToSecondDelivery"), 1, 60, "Days to 2nd delivery"),
    bufferPct: inRange(pick("bufferPct"), 0, 100, "Buffer"),
    milkDays: inRange(pick("milkDays"), 1, 30, "Milk order days"),
    pepsiDays: inRange(pick("pepsiDays"), 1, 60, "Pepsi order days"),
    includeFrozenInDry: s.includeFrozenInDry === true,
    preload: { days: [], hour: 5 },
  };
  if (out.frozenMin > out.frozenMax) throw new Error("Frozen minimum cases can't be more than the maximum.");
  const pre = s.preload || base.preload;
  out.preload.days = (Array.isArray(pre.days) ? pre.days : []).map(Number).filter((d, i, all) => Number.isInteger(d) && d >= 0 && d <= 6 && all.indexOf(d) === i).sort();
  out.preload.hour = inRange(pre.hour === undefined ? 5 : pre.hour, 0, 23, "Pre-load hour", true);
  return out;
}

// ---- holiday cups ---------------------------------------------------------

export function scheduledHolidayStage(holiday, when) {
  const parts = calendarParts(when instanceof Date ? when : new Date(when));
  const today = String(parts.m).padStart(2, "0") + "-" + String(parts.d).padStart(2, "0");
  const marks = ["rundown", "holiday", "regular"].map((id) => ({ id, at: holiday[id] })).sort((a, b) => (a.at < b.at ? -1 : 1));
  // Before the first date of the year, last year's final stage still applies.
  let stage = marks[marks.length - 1].id;
  marks.forEach((mark) => { if (today >= mark.at) stage = mark.id; });
  return stage;
}

export function holidayStage(settings, when) {
  const holiday = (settings && settings.holiday) || defaultZiggisSettings("").holiday;
  if (holiday.override) return holiday.override;
  return scheduledHolidayStage(holiday, when || new Date());
}

export function holidayStageLabel(stage) {
  const found = HOLIDAY_STAGES.find((s) => s.id === stage);
  return found ? found.label : "";
}

// "Holiday Cold Cup - 16oz." pairs with "Cold Cup - 16oz.".
export function cupKey(item) {
  if (item.cupKey) return String(item.cupKey);
  const name = String(item.name || "").toLowerCase();
  if (/\blids?\b/.test(name)) return "";
  if (/cup sleeve/.test(name)) return "sleeve";
  const m = /\b(cold|hot)\s*cup\s*-?\s*(\d+)\s*oz/.exec(name);
  return m ? m[1] + "-" + m[2] : "";
}

export function isHolidayCup(item) {
  if (item.holidayCup === true || item.holidayCup === false) return item.holidayCup;
  return /holiday/i.test(String(item.name || ""));
}

// Regular and run-down show regular cups. Holiday Active puts each holiday cup
// in its regular cup's spot and hides the regular one.
export function applyHolidayCups(items, stage) {
  const pairs = {};
  items.forEach((item) => {
    const key = cupKey(item);
    if (!key) return;
    pairs[key] = pairs[key] || { regular: null, holiday: null };
    const side = isHolidayCup(item) ? "holiday" : "regular";
    if (!pairs[key][side]) pairs[key][side] = item;
  });
  const out = [];
  items.forEach((item) => {
    const pair = pairs[cupKey(item)];
    if (!pair || !pair.regular || !pair.holiday) { out.push(item); return; }
    if (item === pair.holiday) return;
    if (item !== pair.regular) {
      if (!isHolidayCup(item)) out.push(item);
      return;
    }
    if (stage === "holiday") {
      const h = pair.holiday;
      out.push(Object.assign({}, h, {
        location: item.location,
        par: num(h.par) ? h.par : item.par,
        dailyUsage: num(h.dailyUsage) ? h.dailyUsage : item.dailyUsage,
        replaces: item.id,
        cupStage: "holiday",
      }));
      return;
    }
    out.push(stage === "rundown" ? Object.assign({}, item, { cupStage: "rundown", callout: RUNDOWN_CALLOUT }) : item);
  });
  return out;
}

// ---- locations ------------------------------------------------------------

// [Unit 1-2 digits][Shelf 1 digit][Position 2 digits]. 99999 means no spot.
export function parseLocation(value) {
  const text = String(value == null ? "" : value).trim().replace(/\.0+$/, "");
  if (!text || text === "99999") return null;
  // Unit 0 uses 0 + shelf + position (0110). Sheets may drop the leading
  // zero, so a 3-digit number is Unit 0 too (110 = Unit 0, shelf 1, position 10).
  const short = /^(\d)(\d{2})$/.exec(text);
  if (short) return { unit: 0, shelf: Number(short[1]), position: Number(short[2]), code: text };
  const m = /^(\d{1,2})(\d)(\d{2})$/.exec(text);
  if (!m) return null;
  const unit = Number(m[1]);
  return { unit, shelf: Number(m[2]), position: Number(m[3]), code: text };
}

export function formatLocation(unit, shelf, position) {
  const u = Number(unit);
  const s = Number(shelf);
  const p = Number(position);
  if (!Number.isInteger(u) || u < 0 || u > 99) throw new Error("Unit should be 0 to 99.");
  if (!Number.isInteger(s) || s < 0 || s > 9) throw new Error("Shelf should be 0 to 9.");
  if (!Number.isInteger(p) || p < 0 || p > 99) throw new Error("Position should be 0 to 99.");
  const code = String(u) + String(s) + String(p).padStart(2, "0");
  if (code === "99999") throw new Error("That location is reserved.");
  return code;
}

export function locationSortKey(value) {
  const loc = parseLocation(value);
  return loc ? loc.unit * 1000 + loc.shelf * 100 + loc.position : 1e9;
}

export function sortByLocation(items) {
  return items.map((item, i) => ({ item, i })).sort((a, b) => (locationSortKey(a.item.location) - locationSortKey(b.item.location)) || (a.i - b.i)).map((x) => x.item);
}

// Positions 10, 20, 30… in the given order. A shelf with more than nine
// items is spaced evenly instead, since a position has two digits.
export function renumberShelf(unit, shelf, ids) {
  const step = ids.length <= 9 ? 10 : Math.floor(99 / ids.length);
  if (step < 1) throw new Error("That shelf has too many items.");
  const out = {};
  ids.forEach((id, i) => { out[id] = formatLocation(unit, shelf, step * (i + 1)); });
  return out;
}

// rows: [{ id, unit, shelf }] in the wanted order. Returns id -> location.
// Only shelves named in touched are renumbered when touched is given.
export function renumberLocations(rows, touched) {
  const shelves = {};
  const out = {};
  rows.forEach((row) => {
    if (row.unit === "" || row.unit === null || row.unit === undefined) { out[row.id] = ""; return; }
    const key = Number(row.unit) + ":" + Number(row.shelf);
    (shelves[key] = shelves[key] || []).push(row.id);
  });
  Object.keys(shelves).forEach((key) => {
    if (touched && touched.indexOf(key) === -1) return;
    const [unit, shelf] = key.split(":").map(Number);
    Object.assign(out, renumberShelf(unit, shelf, shelves[key]));
  });
  return out;
}

// A unit is one ordered list. The middle digit only rolls over every nine items.
export function unitLocation(unit, n) {
  if (n < 0 || n >= 81) throw new Error("Unit " + Number(unit) + " can hold up to 81 items.");
  return formatLocation(unit, Math.floor(n / 9) + 1, ((n % 9) + 1) * 10);
}

export function locationArea(value, unitNames) {
  const loc = parseLocation(value);
  if (!loc) return { code: "999", name: "No location" };
  const key = String(loc.unit);
  const given = unitNames && typeof unitNames === "object" && Object.prototype.hasOwnProperty.call(unitNames, key) ? unitNames[key] : "";
  const name = typeof given === "string" ? given.trim() : "";
  return { code: String(loc.unit).padStart(3, "0"), name: "Unit " + loc.unit + (name ? " · " + name : "") };
}

// ---- dry order ------------------------------------------------------------

export function dryOrderLine(item, onHand, manual, settings) {
  const caseQty = num(item.caseQty);
  const par = n0(item.par);
  const usage = n0(item.dailyUsage);
  const days = n0(settings.daysToSecondDelivery);
  const bufferPct = item.cupStage === "rundown" ? n0(settings.holiday && settings.holiday.rundownBufferPct) : n0(settings.bufferPct);
  const hand = n0(onHand);
  const need = par + usage * days - hand;
  const suggested = caseQty > 0 ? roundUp((need / caseQty) * (1 + bufferPct / 100)) : 0;
  const typed = num(manual);
  return {
    id: item.id, productId: item.productId, name: item.name, caseQty, par, dailyUsage: usage, onHand: hand,
    bufferPct, suggested, orderQty: typed === null ? suggested : roundUp(typed), overridden: typed !== null,
    callout: item.callout || "",
  };
}

export function dryItems(catalog, settings, when) {
  const frozen = new Set(((catalog && catalog.frozen) || []).map((f) => String(f.productId || "")).filter(Boolean));
  const items = ((catalog && catalog.dry) || []).filter((item) => /^\d+$/.test(String(item.productId || "")) &&
    (settings.includeFrozenInDry || !frozen.has(String(item.productId))));
  return sortByLocation(applyHolidayCups(items, holidayStage(settings, when)));
}

export function dryOrder(items, counts, orders, settings) {
  return items.map((item) => dryOrderLine(item, (counts || {})[item.id], (orders || {})[item.id], settings));
}

// ---- daily usage ----------------------------------------------------------

export function daysBetween(a, b) {
  const ka = calendarDayKey(a);
  const kb = calendarDayKey(b);
  if (!ka || !kb) return 0;
  return Math.round((Date.parse(kb + "T00:00:00Z") - Date.parse(ka + "T00:00:00Z")) / DAY_MS);
}

// Two saved counts: { at, counts: {id: qty}, received: {id: units} }.
export function dailyUsageFromCounts(items, first, second, options) {
  const opts = options || {};
  let [a, b] = [first, second];
  if (!a || !b) throw new Error("Pick two saved counts.");
  if (daysBetween(a.at, b.at) < 0) [a, b] = [b, a];
  const days = daysBetween(a.at, b.at);
  if (days < MIN_USAGE_DAYS) throw new Error("Pick two counts at least " + MIN_USAGE_DAYS + " days apart.");
  const addReceived = opts.includeReceived !== false;
  const parDays = num(opts.parDays) || PAR_DAYS;
  const rows = items.filter((item) => num((a.counts || {})[item.id]) !== null && num((b.counts || {})[item.id]) !== null).map((item) => {
    const start = n0(a.counts[item.id]);
    const end = n0(b.counts[item.id]);
    const received = addReceived ? n0((a.received || {})[item.id]) : 0;
    const usage = round6(Math.max(0, (start + received - end) / days));
    return { id: item.id, name: item.name, start, end, received, dailyUsage: usage, par: round6(usage * parDays), currentUsage: num(item.dailyUsage), currentPar: num(item.par) };
  });
  return { days, from: a.at, to: b.at, rows };
}

// The store's "Par Sheet to Find Daily Usage" tab: days between the two counts
// (F2), and per item the count after the order arrived (E) and the count before
// the next order (F). Daily usage = MAX((start + received - end) / days, 0).
// The sheet has no Received column, so received is blank (0) unless filled in.
export const DEFAULT_PAR_SHEET_DAYS = 7;

export function parSheetDays(sheet) {
  const s = sheet || {};
  if (s.startDate && s.endDate) {
    const days = daysBetween(s.startDate, s.endDate);
    return days > 0 ? days : 0;
  }
  const days = num(s.days);
  return days !== null && days > 0 ? days : DEFAULT_PAR_SHEET_DAYS;
}

export function parSheetRow(row, days, parDays) {
  const r = row || {};
  const start = num(r.start);
  const end = num(r.end);
  const received = num(r.received);
  const span = num(days);
  if (start === null || end === null || span === null || span <= 0) return { dailyUsage: null, par: null };
  const usage = round6(Math.max(0, (start + (received || 0) - end) / span));
  return { dailyUsage: usage, par: round6(usage * (num(parDays) || PAR_DAYS)) };
}

// Every Dry Order item, with its saved Par Sheet inputs (blank when the sheet had none).
export function parSheetRows(items, sheet, options) {
  const s = sheet || {};
  const days = parSheetDays(s);
  const saved = s.rows || {};
  return (items || []).map((item) => {
    const row = saved[item.id] || {};
    const calc = parSheetRow(row, days, options && options.parDays);
    return {
      id: item.id, name: item.name, type: item.type || "",
      start: num(row.start), received: num(row.received), end: num(row.end),
      dailyUsage: calc.dailyUsage, par: calc.par,
      currentUsage: num(item.dailyUsage), currentPar: num(item.par),
    };
  });
}

// Fills Start / Received / End from two saved Dry Order counts.
export function parSheetFromCounts(items, first, second) {
  let [a, b] = [first, second];
  if (!a || !b || a.id === b.id) throw new Error("Pick two different saved counts.");
  if (daysBetween(a.at, b.at) < 0) [a, b] = [b, a];
  const rows = {};
  (items || []).forEach((item) => {
    const start = num((a.counts || {})[item.id]);
    const end = num((b.counts || {})[item.id]);
    if (start === null && end === null) return;
    rows[item.id] = { start, received: num((a.received || {})[item.id]), end };
  });
  return { startDate: calendarDayKey(a.at), endDate: calendarDayKey(b.at), rows };
}

// ---- frozen ---------------------------------------------------------------

export function frozenItems(catalog, store) {
  const config = inventoryStoreConfig(store) || {};
  return ((catalog && catalog.frozen) || []).filter((item) => (!item.cafeOnly || config.cafeItems) && (!item.deliveredOnly || config.deliveredItems));
}

export function frozenOrderLine(item, input, opts) {
  const perCase = num(item.unitsPerCase);
  const days = num(opts.revelDays);
  const target = n0(opts.targetWeeks);
  const sold = n0(input.unitsSold);
  const onHand = n0(input.casesOnHand);
  const perDay = perCase > 0 && days > 0 ? (sold / perCase) / days : 0;
  const perWeek = perDay * 7;
  const weeksOnHand = perWeek > 0 ? onHand / perWeek : null;
  const suggested = perWeek > 0 ? roundUp((target - weeksOnHand) * perWeek) : 0;
  const typed = num(input.manual);
  const orderQty = typed === null ? suggested : roundUp(typed);
  const cube = num(item.cubicFeet);
  return {
    id: item.id, productId: item.productId, name: item.name, category: item.category || "", unitsPerCase: perCase,
    unitsSold: sold, casesOnHand: onHand, casesPerDay: perDay, casesPerWeek: perWeek, weeksOnHand,
    low: weeksOnHand !== null && weeksOnHand <= FROZEN_LEAD_DAYS / 7,
    suggested, orderQty, overridden: typed !== null, cubicFeet: cube === null ? null : round6(cube * orderQty),
    coldFoam: !!item.coldFoam,
  };
}

export function frozenOrder(items, inputs, opts) {
  return items.map((item) => frozenOrderLine(item, (inputs || {})[item.id] || {}, opts));
}

export function palletMeter(lines, settings) {
  let cases = 0;
  let cubes = 0;
  let missingCube = 0;
  lines.forEach((line) => {
    if (!(line.orderQty > 0)) return;
    cases += line.orderQty;
    if (line.cubicFeet === null) missingCube += 1;
    else cubes += line.cubicFeet;
  });
  const min = settings.frozenMin;
  const max = settings.frozenMax;
  cubes = Math.round(cubes * 100) / 100;
  const pct = cubes / PALLET_CUBIC_FEET;
  return {
    cases, min, max, status: cases < min ? "under" : cases > max ? "over" : "in-range",
    cubicFeet: cubes, capacity: PALLET_CUBIC_FEET, cubePct: Math.round(pct * 1000) / 10,
    pallets: cubes > 0 ? Math.ceil(round6(pct)) : 0, missingCube,
  };
}

// The instant of a Central clock time on a calendar day.
export function chicagoInstant(dayKey, hour, minute) {
  const [y, m, d] = dayKey.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, hour, minute || 0);
  let t = guess;
  for (let i = 0; i < 2; i += 1) {
    const p = calendarParts(new Date(t));
    const shown = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm);
    t += guess - shown;
  }
  return t;
}

function weekday(dayKey) {
  return new Date(dayKey + "T00:00:00Z").getUTCDay();
}

// The latest Monday cutoff at or before the instant.
export function cutoffOnOrBefore(ms) {
  let day = calendarDayKey(new Date(ms));
  day = addCalendarDays(day, -((weekday(day) + 6) % 7));
  let at = chicagoInstant(day, FROZEN_CUTOFF_HOUR, 0);
  if (at > ms) { day = addCalendarDays(day, -7); at = chicagoInstant(day, FROZEN_CUTOFF_HOUR, 0); }
  return { day, at };
}

export function nextCutoff(ms) {
  const last = cutoffOnOrBefore(ms);
  if (last.at === ms) return last;
  const day = addCalendarDays(last.day, 7);
  return { day, at: chicagoInstant(day, FROZEN_CUTOFF_HOUR, 0) };
}

function cutoffText(day) {
  const [, m, d] = day.split("-").map(Number);
  return "Mon, " + MONTHS[m - 1] + " " + d + " at 11:00 AM CT";
}

// lines from frozenOrder; countedAt is when those on-hand counts were taken.
export function frozenCountdown(lines, countedAt, now) {
  const nowMs = new Date(now || Date.now()).getTime();
  const countedMs = countedAt ? new Date(countedAt).getTime() : nowMs;
  const elapsedDays = Math.max(0, (nowMs - countedMs) / DAY_MS);
  let first = null;
  lines.forEach((line) => {
    if (!(line.casesPerDay > 0)) return;
    const left = Math.max(0, line.casesOnHand - elapsedDays * line.casesPerDay);
    const daysLeft = left / line.casesPerDay;
    if (!first || daysLeft < first.daysLeft) first = { id: line.id, name: line.name, casesLeft: left, daysLeft };
  });
  if (!first) return null;
  const leadAt = nowMs + (first.daysLeft - FROZEN_LEAD_DAYS) * DAY_MS;
  const due = cutoffOnOrBefore(leadAt);
  const overdue = due.at < nowMs;
  const cutoff = overdue ? nextCutoff(nowMs) : due;
  const daysUntil = daysBetween(new Date(nowMs), cutoff.day);
  const level = overdue || daysUntil <= 2 ? "red" : daysUntil <= 7 ? "amber" : "green";
  const when = daysUntil === 0 ? "today" : "in " + daysUntil + (daysUntil === 1 ? " day" : " days");
  const head = overdue
    ? "Frozen Order is overdue — next cutoff " + cutoffText(cutoff.day)
    : "Next Frozen Order due " + when + " — by " + cutoffText(cutoff.day);
  const tail = first.daysLeft <= FROZEN_LEAD_DAYS ? first.name + " already has 2 weeks or less left" : first.name + " hits 2 weeks left first";
  return {
    item: first, elapsedDays, leadAt: new Date(leadAt).toISOString(), dueDay: due.day,
    cutoffDay: cutoff.day, cutoffAt: new Date(cutoff.at).toISOString(), daysUntil, overdue, level,
    text: head + "; " + tail,
  };
}

// ---- Revel CSV fallback ---------------------------------------------------

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  const src = String(text || "").replace(/^\ufeff/, "");
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function readRevelCsv(text, items) {
  const rows = parseCsv(text);
  const headAt = rows.findIndex((r) => r.some((c) => /^(product|product name|item|item name|name)$/i.test(c.trim())) &&
    r.some((c) => /^(qty|quantity|qty sold|quantity sold|units sold|sold|count|# sold)$/i.test(c.trim())));
  if (headAt === -1) throw new Error("That file doesn't look like a Revel Product Mix CSV.");
  const head = rows[headAt].map((c) => c.trim().toLowerCase());
  const nameCol = head.findIndex((c) => /^(product|product name|item|item name|name)$/.test(c));
  const qtyCol = head.findIndex((c) => /^(qty|quantity|qty sold|quantity sold|units sold|sold|count|# sold)$/.test(c));
  const lookup = {};
  items.forEach((item) => {
    [item.name].concat(item.revelNames || []).forEach((alias) => { if (norm(alias)) lookup[norm(alias)] = item.id; });
  });
  const sold = {};
  rows.slice(headAt + 1).forEach((r) => {
    const id = lookup[norm(r[nameCol])];
    const qty = num(String(r[qtyCol] || "").replace(/,/g, ""));
    if (id && qty !== null && qty >= 0) sold[id] = (sold[id] || 0) + qty;
  });
  return { sold, matched: Object.keys(sold).length, missing: items.filter((item) => sold[item.id] === undefined).map((item) => item.name) };
}

// ---- milk and pepsi -------------------------------------------------------

// Milk is ordered twice a week: Wednesday for a Friday delivery, and Friday
// for a Tuesday delivery. Each milk item can have its own Par for each order.
// An item that only has the older single Par uses it for both orders.
export const MILK_WINDOWS = [
  { id: "wed", label: "Wed order (Fri delivery)", copy: "Order Wednesday for Friday delivery", parLabel: "Wed (Fri del.) Par", code: 1 },
  { id: "fri", label: "Fri order (Tue delivery)", copy: "Order Friday for Tuesday delivery", parLabel: "Fri (Tue del.) Par", code: 2 },
];
export const MILK_WINDOW_KEY = "_milkWindow";

export function milkWindow(id) {
  return MILK_WINDOWS.find((w) => w.id === id) || MILK_WINDOWS[0];
}

// The next upcoming milk order day: Sat, Sun, Mon, Tue, Wed -> Wednesday;
// Thu, Fri -> Friday. Uses the device's local day of the week.
export function nextMilkWindow(when) {
  const day = (when instanceof Date ? when : new Date()).getDay();
  return day === 4 || day === 5 ? "fri" : "wed";
}

// The window saved with a draft (1 = Wed, 2 = Fri), or the next one today.
export function milkWindowFromOrders(orders, when) {
  const saved = num((orders || {})[MILK_WINDOW_KEY]);
  const hit = MILK_WINDOWS.find((w) => w.code === saved);
  return hit ? hit.id : nextMilkWindow(when);
}

export function milkPars(item) {
  const legacy = num(item && item.par);
  const wed = num(item && item.parWed);
  const fri = num(item && item.parFri);
  return { wed: wed !== null ? wed : legacy, fri: fri !== null ? fri : legacy };
}

export function milkPar(item, window) {
  return milkPars(item)[window === "fri" ? "fri" : "wed"];
}

// A copy of a milk item whose Par is the one for this order window.
export function milkItemForWindow(item, window) {
  const par = milkPar(item, window);
  const out = Object.assign({}, item);
  if (par === null) delete out.par; else out.par = par;
  return out;
}

export function vendorOrderLine(item, onHand, entered, coverDays) {
  const caseQty = num(item.caseQty) > 0 ? num(item.caseQty) : 1;
  const par = n0(item.par);
  const usage = n0(item.dailyUsage);
  const hand = n0(onHand);
  const suggested = roundUp((par + usage * n0(coverDays) - hand) / caseQty);
  const typed = num(entered);
  return {
    id: item.id, productId: item.productId || "", name: item.name, uom: item.uom || "", par, dailyUsage: usage, onHand: hand,
    suggested, orderQty: typed === null ? suggested : roundUp(typed), overridden: typed !== null,
  };
}

export function vendorOrder(items, counts, orders, coverDays) {
  return items.map((item) => vendorOrderLine(item, (counts || {})[item.id], (orders || {})[item.id], coverDays));
}

export function orderCaseTotal(lines) {
  return lines.reduce((sum, line) => sum + (line.orderQty > 0 ? line.orderQty : 0), 0);
}

// ---- Gold Seal CSV --------------------------------------------------------

export function goldSealCsv(lines) {
  const totals = new Map();
  lines.forEach((line) => {
    const id = String(line.productId || "");
    if (!(line.orderQty > 0) || !/^\d+$/.test(id)) return;
    totals.set(id, (totals.get(id) || 0) + line.orderQty);
  });
  return ["Product ID,NumUnits"].concat(Array.from(totals, ([id, qty]) => id + "," + qty)).join("\r\n") + "\r\n";
}

export function missingProductIds(lines) {
  return lines.filter((line) => line.orderQty > 0 && !/^\d+$/.test(String(line.productId || ""))).map((line) => line.name);
}

export function goldSealCsvName(store, workflow, when) {
  return store + "-Gold-Seal-" + (workflow === "frozen" ? "Frozen" : "Dry") + "-" + calendarDayKey(when || new Date()) + ".csv";
}

// ---- monthly --------------------------------------------------------------

export function monthPeriod(when) {
  const p = calendarParts(when || new Date());
  return p.y + " " + String(p.m).padStart(2, "0");
}

export function validPeriod(period) {
  return /^\d{4} (0[1-9]|1[0-2])$/.test(String(period || ""));
}

export function previousPeriod(period) {
  const [y, m] = period.split(" ").map(Number);
  return m === 1 ? (y - 1) + " 12" : y + " " + String(m - 1).padStart(2, "0");
}

export const MONTHLY_CATEGORIES = [
  { type: "B", key: "beverage", label: "Beverage", account: "Beverage" },
  { type: "F", key: "food", label: "Food and Snacks", account: "Food and Snacks" },
  { type: "R", key: "retail", label: "Retail", account: "Retail" },
];

export function localPrice(item, feed, override) {
  const typed = num(override);
  if (typed !== null) return { price: typed, source: "manual" };
  const fed = feed && feed[item.id];
  const fedPrice = fed ? num(fed.price) : null;
  if (fedPrice !== null) return { price: fedPrice, source: "invoice", at: fed.invoiceDate || fed.at || "" };
  return { price: num(item.price), source: "catalog" };
}

// counts: { id: { c: storage, e: onFloor } }. Supplies (J) are not valued.
export function monthlySnapshot(catalog, counts, period, prices, caseSplits) {
  const splits = normalizeCaseSplits(caseSplits, catalog);
  counts = effectiveCounts(counts, splits);
  const p = prices || {};
  const totals = { beverage: 0, food: 0, retail: 0 };
  const add = (type, value) => {
    const cat = MONTHLY_CATEGORIES.find((c) => c.type === type);
    if (cat) totals[cat.key] += value;
  };
  const splitsAll = splits;
  const storageOf = (item, e) => (e && e.x ? storageTotal(e, caseSplitFor(splitsAll, item.id)).total : n0(e.c));
  const rows = sortByLocation((catalog && catalog.monthly) || []).map((item) => {
    const e = (counts || {})[item.id] || {};
    const storage = storageOf(item, e);
    const floor = n0(e.e);
    const price = n0(item.price);
    const qty = (caseSplitFor(splits, item.id) ? round4 : round6)(storage + floor);
    const value = qty * price;
    add(item.type, value);
    return { id: item.id, location: item.location || "", type: item.type || "", category: item.category || "", name: item.name, storage, floor, qty, uom: item.uom || "", price, value: cents(value) };
  });
  const local = ((catalog && catalog.local) || []).map((item) => {
    const e = (counts || {})[item.id] || {};
    const storage = storageOf(item, e), floor = n0(e.e);
    const qty = (caseSplitFor(splits, item.id) ? round4 : round6)(storage + floor);
    const priced = localPrice(item, p.feed, (p.overrides || {})[item.id]);
    const price = n0(priced.price);
    const value = qty * price;
    add(item.type, value);
    return { id: item.id, type: item.type || "", name: item.name, storage, floor, qty, uom: item.uom || "", price, source: priced.source, value: cents(value) };
  });
  Object.keys(totals).forEach((k) => { totals[k] = cents(totals[k]); });
  totals.total = cents(totals.beverage + totals.food + totals.retail);
  return { period, rows, local, totals };
}

// The saved month just before this one, or the latest earlier one if a month was skipped.
export function lastMonthTotals(history, period) {
  const earlier = (history || []).filter((h) => validPeriod(h.period) && h.period < period && h.totals)
    .sort((a, b) => (a.period < b.period ? 1 : -1));
  return earlier[0] ? { period: earlier[0].period, totals: earlier[0].totals } : null;
}

export function monthlyJournal(totals, last) {
  const before = (last && last.totals) || {};
  return MONTHLY_CATEGORIES.map((cat) => {
    const diff = cents(n0(totals[cat.key]) - n0(before[cat.key]));
    return {
      key: cat.key, label: cat.label, current: n0(totals[cat.key]), last: n0(before[cat.key]), diff,
      entries: [
        { account: "Inventory: " + cat.account, debit: diff > 0 ? diff : null, credit: diff < 0 ? -diff : null },
        { account: "Cost of Goods Sold: " + cat.account, debit: diff < 0 ? -diff : null, credit: diff > 0 ? diff : null },
      ],
    };
  });
}

// ---- portal submission state ---------------------------------------------

export const PORTALS = {
  goldseal: { name: "Gold Seal", action: "Upload to Gold Seal" },
  prairie: { name: "Prairie Farms", action: "Submit to Prairie Farms" },
  pepsi: { name: "Pepsi", action: "Submit to Pepsi" },
};

export function portalState(reply) {
  const r = reply || {};
  const status = r.status;
  const job = r.job || null;
  if (status === "confirmed") return { phase: "confirmed", done: true, ok: true, job, text: "Confirmed. " + (r.confirmation || "The order is in.") };
  if (status === "queued") return { phase: "waiting", step: "queued", done: false, ok: false, job, text: r.message || "Queued. Please wait for confirmation." };
  if (status === "processing" || status === "pending" || status === "sending") return { phase: "waiting", step: "processing", done: false, ok: false, job, text: (status === "processing" && r.message) || "Sending… please wait for confirmation." };
  if (status === "not-connected") return { phase: "unavailable", done: true, ok: false, job, text: r.message || "Live ordering isn't connected yet." };
  return { phase: "failed", done: true, ok: false, job, text: r.message || "The order was not confirmed." };
}

export function portalReply(job) {
  return job ? { status: job.status, confirmation: job.confirmation, message: job.message, job } : { status: "none" };
}

// Waits until the portal gives a final answer. A dropped poll is retried.
export async function waitForPortal(start, poll, opts) {
  const o = opts || {};
  const sleep = o.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const tries = o.tries || 100;
  let reply = await start();
  let state = portalState(reply);
  if (o.onState) o.onState(state);
  let misses = 0;
  for (let i = 0; !state.done && i < tries; i += 1) {
    await sleep(o.intervalMs === undefined ? 3000 : o.intervalMs);
    if (o.alive && !o.alive()) return Object.assign({}, state, { phase: "left", done: true });
    try {
      reply = await poll(reply);
      misses = 0;
    } catch (err) {
      misses += 1;
      if (misses >= 4) throw err;
      continue;
    }
    state = portalState(reply);
    if (o.onState) o.onState(state);
  }
  if (!state.done) {
    state = { phase: "failed", done: true, ok: false, timedOut: true, job: state.job, text: "No confirmation came back yet. Check the status before sending it again." };
    if (o.onState) o.onState(state);
  }
  return state;
}

// ---- milk and pepsi items -------------------------------------------------

export function isVendorList(workflow) {
  return workflow === "milk" || workflow === "pepsi";
}

export function suggestedPar(dailyUsage, days) {
  const usage = num(dailyUsage);
  if (usage === null || usage <= 0) return null;
  return Math.round(usage * (num(days) || PAR_DAYS) * 100) / 100;
}

const csvCell = (v) => {
  let s = String(v === null || v === undefined ? "" : v);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

// A plain order list for Milk and Pepsi, used when the vendor send fails.
export function vendorCsv(lines) {
  const rows = [["Product ID", "Item", "Unit", "Quantity"]];
  lines.filter((l) => l.orderQty > 0).forEach((l) => rows.push([l.productId || "", l.name, l.uom || "", l.orderQty]));
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function vendorCsvName(store, workflow, when) {
  return store + "-" + (workflow === "pepsi" ? "Pepsi" : "Milk") + "-Order-" + calendarDayKey(when || new Date()) + ".csv";
}

export function orderCsv(store, workflow, lines, when) {
  if (isVendorList(workflow)) return { name: vendorCsvName(store, workflow, when), text: vendorCsv(lines) };
  return { name: goldSealCsvName(store, workflow, when), text: goldSealCsv(lines) };
}

// ---- two-unit counts (cases plus a smaller unit) -----------------------------
// Some Monthly Inventory items are counted as whole cases plus a smaller unit,
// such as sleeves. Managers set the smaller unit's label and how many make one
// case. The draft keeps the raw entries (sc/sp for Storage, fc/fp for On Floor)
// and c/e hold the same counts in cases, so older screens keep working.

export const CASE_SPLIT_LABEL_MAX = 20;
export const CASE_SPLIT_FIELDS = ["sc", "sp", "fc", "fp"];

export function round4(value) {
  return Math.round(value * 10000) / 10000;
}

export function isCaseUnit(uom) {
  const u = String(uom == null ? "" : uom).trim().toLowerCase().replace(/[.]$/, "").trim();
  return /^(case|cs|cases|box|bx|carton|ctn)$/.test(u);
}

export function defaultSheetUnit(item) {
  return item && isCaseUnit(item.uom) ? "larger" : "smaller";
}

// The label for the side that matches the item's current UOM.
export function splitLabelFor(item) {
  const u = String(item && item.uom != null ? item.uom : "").trim();
  const plural = {
    sleeve: "Sleeves", bag: "Bags", pack: "Packs", bottle: "Bottles", can: "Cans",
    unit: "Units", piece: "Pieces", gallon: "Gallons", quart: "Quarts", pint: "Pints",
    roll: "Rolls", tub: "Tubs", jar: "Jars", pouch: "Pouches", bucket: "Buckets",
  };
  const key = u.toLowerCase();
  return Object.prototype.hasOwnProperty.call(plural, key) ? plural[key] : Array.from(u).slice(0, CASE_SPLIT_LABEL_MAX).join("");
}

// Settings as saved: { id: { on, caseLabel, label, perCase, sheetUnit } }.
// Earlier settings get the larger label "Case" and the default sheet unit.
export function normalizeCaseSplits(saved, catalog) {
  const out = {};
  const source = saved && typeof saved === "object" ? saved : {};
  const items = catalog ? ((catalog.monthly || []).concat(catalog.local || [])) : [];
  Object.keys(source).forEach((id) => {
    const s = source[id];
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || !s || typeof s !== "object") return;
    const label = typeof s.label === "string" ? s.label.trim() : "";
    const caseLabel = typeof s.caseLabel === "string" && s.caseLabel.trim() ? s.caseLabel.trim() : "Case";
    const perCase = Number(s.perCase);
    const whole = Number.isInteger(perCase) && perCase > 0;
    const legacy = s.legacy === true || (s.sheetUnit !== "larger" && s.sheetUnit !== "smaller");
    const item = items.find((i) => String(i.id) === id);
    const valid = s.sheetUnit === "larger" || s.sheetUnit === "smaller";
    const chosen = s.sheetUnitChosen === true && valid;
    const sheetUnit = !chosen && item ? defaultSheetUnit(item) : valid ? s.sheetUnit : defaultSheetUnit(item);
    out[id] = { on: s.on === true && !!label && whole, caseLabel, label, perCase: whole ? perCase : null, sheetUnit };
    if (chosen) out[id].sheetUnitChosen = true;
    if (legacy && (s.legacy === true || catalog)) out[id].legacy = true;
  });
  return out;
}

export function caseSplitFor(splits, id) {
  const s = splits && Object.prototype.hasOwnProperty.call(splits, id) ? splits[id] : null;
  return s && s.on && s.label && s.perCase > 0 ? s : null;
}

const blank = (v) => v === null || v === undefined || v === "";

// Raw entries for one side ("storage" or "floor"), or null when that side was
// never entered in two units.
export function rawSide(entry, side) {
  const e = entry || {};
  const a = side === "floor" ? "fc" : "sc";
  const b = side === "floor" ? "fp" : "sp";
  if (e[a] === undefined && e[b] === undefined) return null;
  return { cases: blank(e[a]) ? null : num(e[a]), parts: blank(e[b]) ? null : num(e[b]) };
}

// Cases plus smaller units, in cases, to 4 places. Blank when both are blank.
export function splitCases(cases, parts, perCase) {
  if (blank(cases) && blank(parts)) return null;
  return round4(n0(cases) + n0(parts) / perCase);
}

// The quantity for the sheet: decimal larger units, or whole smaller units
// (larger × per case + smaller).
export function splitQuantity(cases, parts, split) {
  if (blank(cases) && blank(parts)) return null;
  if (split.sheetUnit === "smaller") return round4(n0(cases) * split.perCase + n0(parts));
  return splitCases(cases, parts, split.perCase);
}

// Earlier entries for an item whose sheet counts in the smaller unit: what
// they wrote moves into the smaller unit, keeping the written quantity.
export function migrateSplitEntry(entry, split) {
  if (!entry || typeof entry !== "object" || !split || !split.legacy || split.sheetUnit !== "smaller" || !(split.perCase > 0)) return entry;
  let out = entry;
  [["storage", "sc", "sp", "sv"], ["floor", "fc", "fp", "fv"]].forEach(([side, a, b, marker]) => {
    const raw = rawSide(entry, side);
    if (!raw || entry[marker] === 2) return;
    if (out === entry) out = Object.assign({}, entry);
    out[a] = null;
    out[b] = splitCases(raw.cases, raw.parts, split.perCase);
    out[marker] = 2;
  });
  return out;
}

// The sheet quantity for one side under the current setting.
export function sideCases(entry, side, split) {
  const e = migrateSplitEntry(entry || {}, split);
  const stored = side === "floor" ? e.e : e.c;
  const raw = split ? rawSide(e, side) : null;
  if (!raw) return blank(stored) ? null : num(stored);
  return splitQuantity(raw.cases, raw.parts, split);
}

// What the two boxes show. An earlier single number is in the sheet's unit.
export function splitBoxes(entry, side, split) {
  const e = migrateSplitEntry(entry || {}, split);
  const raw = rawSide(e, side);
  if (raw) return raw;
  const stored = sideCases(e, side, null);
  return split && split.sheetUnit === "smaller" ? { cases: null, parts: stored } : { cases: stored, parts: null };
}

export function sheetUnitLabel(split) {
  return split.sheetUnit === "smaller" ? split.label : (split.caseLabel || "Case");
}

// Counts with c/e recomputed from the raw entries for items counted in two units.
export function effectiveCounts(counts, splits) {
  const out = {};
  Object.keys(counts || {}).forEach((id) => {
    const entry = counts[id];
    const split = caseSplitFor(splits, id);
    if (!split || !entry || typeof entry !== "object") { out[id] = entry; return; }
    const next = Object.assign({}, entry, { c: sideCases(entry, "storage", split), e: sideCases(entry, "floor", split) });
    if (entry.b && typeof entry.b === "object") next.c = boxesSum(entry.b, split);
    if (entry.fb && typeof entry.fb === "object") next.e = boxesSum(entry.fb, split);
    if (entry.x && typeof entry.x === "object") {
      next.x = {};
      Object.keys(entry.x).forEach((slot) => {
        const part = entry.x[slot];
        next.x[slot] = part && typeof part === "object" && part.b && typeof part.b === "object"
          ? Object.assign({}, part, { c: boxesSum(part.b, split) })
          : part;
      });
    }
    out[id] = next;
  });
  return out;
}

// "2.25" style text for a converted total, 2 places.
export function showCases(value) {
  const n = num(value);
  if (n === null) return "";
  return String(Math.round(n * 100) / 100);
}

// ---- extra storage locations ----------------------------------------------

// Extra locations are counted on their own rows. Their screen keys end in
// ~slot (for example "000|i2~x1"); the item's own row keeps its usual key.
export const EXTRA_KEY = /^([A-Za-z0-9_-]{1,40})~(x[0-9]{1,4})$/;

export function extraRowId(id, slot) {
  return String(id) + "~" + String(slot);
}

export function splitRowId(rowId) {
  const m = EXTRA_KEY.exec(String(rowId));
  return m ? { id: m[1], slot: m[2] } : { id: String(rowId), slot: "" };
}

// Saved extras: { id: [{ slot, unit, shelf, pos }] }.
export function normalizeExtraLocations(saved) {
  const out = {};
  const source = saved && typeof saved === "object" ? saved : {};
  Object.keys(source).forEach((id) => {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || !Array.isArray(source[id])) return;
    const seen = new Set();
    const list = [];
    source[id].forEach((x) => {
      if (!x || typeof x !== "object") return;
      const slot = String(x.slot || "");
      const unit = Number(x.unit), shelf = Number(x.shelf), pos = Number(x.pos);
      if (!/^x[0-9]{1,4}$/.test(slot) || seen.has(slot)) return;
      if (!Number.isInteger(unit) || unit < 0 || unit > 99) return;
      if (!Number.isInteger(shelf) || shelf < 0 || shelf > 9) return;
      seen.add(slot);
      list.push({ slot, unit, shelf, pos: Number.isInteger(pos) && pos >= 0 && pos <= 99 ? pos : 0 });
    });
    if (list.length) out[id] = list;
  });
  return out;
}

export function extrasFor(extras, id) {
  return extras && Object.prototype.hasOwnProperty.call(extras, id) ? extras[id] : [];
}

// Location code of an extra location. Unit 0 codes start with 0 (shelf, position).
export function extraLocationCode(x) {
  return String(Number(x.unit)) + String(Number(x.shelf)) + String(Number(x.pos) || 0).padStart(2, "0");
}

export function extraAreaCode(x) {
  return String(Number(x.unit)).padStart(3, "0");
}

// Sort position of an extra location among a numbered unit's items.
export function extraSortKey(x) {
  return Number(x.unit) * 1000 + Number(x.shelf) * 100 + (Number(x.pos) || 0);
}

// One extra location's Storage entry, as a storage-side entry.
export function extraEntry(entry, slot) {
  const x = entry && entry.x && typeof entry.x === "object" ? entry.x[slot] : null;
  return x && typeof x === "object" ? x : {};
}

// Storage total: the primary location plus every extra location, each
// converted on its own when the item is counted in two units.
export function storageTotal(entry, split) {
  const e = entry || {};
  let total = n0(split ? sideCases(e, "storage", split) : e.c);
  let any = !blank(split ? sideCases(e, "storage", split) : e.c);
  if (e.x && typeof e.x === "object") {
    Object.keys(e.x).forEach((slot) => {
      const part = e.x[slot];
      if (!part || typeof part !== "object") return;
      const v = split ? sideCases(part, "storage", split) : part.c;
      if (!blank(v)) any = true;
      total += n0(v);
    });
  }
  return { total: (split ? round4 : round6)(total), any };
}

// The item's combined count: all storage locations plus On Floor.
export function combinedTotal(entry, split) {
  const e = entry || {};
  const storage = storageTotal(e, split).total;
  const floor = n0(split ? sideCases(e, "floor", split) : e.e);
  return (split ? round4 : round6)(storage + floor);
}

// Server counts (by item id, extras under x) -> screen counts (by screen key).
// places: { "id~slot": area } for extra rows that are shown.
export function countsToScreen(counts, map, places) {
  const out = {};
  Object.keys(counts || {}).forEach((id) => {
    const entry = counts[id];
    if (map[id]) {
      if (entry && typeof entry === "object" && entry.x !== undefined) {
        const rest = Object.assign({}, entry);
        delete rest.x;
        out[map[id]] = rest;
      } else out[map[id]] = entry;
    }
    if (entry && typeof entry === "object" && entry.x && typeof entry.x === "object") {
      Object.keys(entry.x).forEach((slot) => {
        const area = places ? places[extraRowId(id, slot)] : undefined;
        if (area === undefined) return;
        out[area + "|" + extraRowId(id, slot)] = Object.assign({}, entry.x[slot]);
      });
    }
  });
  return out;
}

// Screen counts -> server counts, folding extra rows back under their item.
export function countsFromScreen(counts) {
  const out = {};
  const extras = [];
  Object.keys(counts || {}).forEach((key) => {
    const suffix = key.slice(key.indexOf("|") + 1);
    const parsed = splitRowId(suffix);
    if (parsed.slot) { extras.push([parsed.id, parsed.slot, counts[key]]); return; }
    const entry = counts[key];
    if (entry && typeof entry === "object") {
      const rest = Object.assign({}, entry);
      delete rest.x;
      delete rest.localSplit;
      out[parsed.id] = rest;
    } else out[parsed.id] = entry;
  });
  extras.forEach(([id, slot, entry]) => {
    if (!entry || typeof entry !== "object") return;
    const part = {};
    ["c", "sc", "sp", "sv"].forEach((k) => { if (entry[k] !== undefined) part[k] = entry[k]; });
    if (entry.b && typeof entry.b === "object") part.b = entry.b;
    if (!part.b && blank(part.c) && blank(part.sc) && blank(part.sp)) return;
    const base = out[id] && typeof out[id] === "object" ? out[id] : { c: null, e: null };
    base.x = Object.assign({}, base.x || {});
    base.x[slot] = part;
    out[id] = base;
  });
  return out;
}

// Count boxes: one item at one spot can have 2 or more entry boxes that add
// together as one location. Settings: { itemId: { spot: [{ id, label }] } }.
// spot is "FLOOR", the area code, or area~slot for an extra location.
export function normalizeCountBoxes(saved) {
  const out = {};
  const source = saved && typeof saved === "object" ? saved : {};
  Object.keys(source).forEach((id) => {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || !source[id] || typeof source[id] !== "object") return;
    const spots = {};
    Object.keys(source[id]).forEach((spot) => {
      const list = source[id][spot];
      if (!/^(FLOOR|[0-9]{3}(~x[0-9]{1,4})?)$/.test(spot) || !Array.isArray(list)) return;
      const seen = new Set();
      const clean = [];
      list.forEach((b) => {
        if (!b || typeof b !== "object") return;
        const bid = String(b.id || "");
        if (!/^b[0-9]{1,3}$/.test(bid) || seen.has(bid)) return;
        seen.add(bid);
        clean.push({ id: bid, label: typeof b.label === "string" ? b.label.trim().slice(0, 15) : "" });
      });
      if (clean.length >= 2) spots[spot] = clean;
    });
    if (Object.keys(spots).length) out[id] = spots;
  });
  return out;
}

export function boxLabel(box, index) {
  const label = box && typeof box.label === "string" ? box.label.trim() : "";
  return label || "Box " + (index + 1);
}

// Sum of the box entries on one side, converted first when counted in two units.
export function boxesSum(map, split) {
  let total = 0;
  let any = false;
  Object.keys(map || {}).forEach((bid) => {
    const b = map[bid];
    if (!b || typeof b !== "object") return;
    const v = split ? sideCases(b, "storage", split) : b.c;
    if (blank(v)) return;
    any = true;
    total += n0(v);
  });
  if (!any) return null;
  return (split ? round4 : round6)(total);
}

export function boxesAny(map) {
  return Object.keys(map || {}).some((bid) => {
    const b = map[bid];
    return b && typeof b === "object" && (!blank(b.c) || !blank(b.sc) || !blank(b.sp));
  });
}
