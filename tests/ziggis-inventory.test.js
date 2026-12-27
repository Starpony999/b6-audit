// Ziggi's Inventory / Order math. Every item here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import * as Z from "../js/ziggis-inventory-math.js";
import { INVENTORY_STORES, INVENTORY_STORE_TYPES, inventoryStoreConfig, inventoryWorkflows } from "../js/inventory-stores.js";
import { createInventoryLoader, lastLoadedText, readLoaded, writeLoaded, clearLoaded } from "../js/inventory-load.js";
import { buildXlsx, monthlySheetRows, monthlyXlsxName } from "../js/ziggis-inventory-xlsx.js";
import { readZipEntries } from "../js/past-due-export.js";
import { countItems, editChanges } from "../js/ziggis-inventory-app.js";
import { sampleCatalog } from "./ziggis-fixture.js";

const at = (iso) => new Date(iso);
const WZ = () => Z.normalizeZiggisSettings("WZ");
const SPZ = () => Z.normalizeZiggisSettings("SPZ");
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + " != " + b);

test("store types are separate from stores and can take a food truck later", () => {
  assert.equal(inventoryStoreConfig("WPR").type, "pizza-ranch");
  assert.equal(inventoryStoreConfig("WZ").type, "ziggis-cafe");
  assert.equal(inventoryStoreConfig("SPZ").type, "ziggis-drivethru");
  assert.equal(inventoryStoreConfig("ZZ"), null);
  assert.deepEqual(inventoryWorkflows("WZ").map((w) => w.id), ["dry", "frozen", "milk", "pepsi", "monthly"]);
  assert.deepEqual(inventoryWorkflows("WPR"), []);
  assert.ok(!Object.values(INVENTORY_STORES).some((s) => s.type === "ziggis-foodtruck"));
  const truck = inventoryStoreConfig("TRK", { TRK: { type: "ziggis-foodtruck" } }, INVENTORY_STORE_TYPES);
  assert.equal(truck.family, "ziggis");
});

test("defaults per store and editable settings", () => {
  assert.deepEqual([WZ().frozenMin, WZ().frozenMax, WZ().daysToSecondDelivery, WZ().bufferPct], [170, 190, 11, 10]);
  assert.deepEqual([SPZ().frozenMin, SPZ().frozenMax, SPZ().daysToSecondDelivery, SPZ().bufferPct], [120, 140, 17, 10]);
  const s = Z.normalizeZiggisSettings("WZ", { frozenMin: 150, frozenMax: 160, daysToSecondDelivery: 9, bufferPct: 0 });
  assert.deepEqual([s.frozenMin, s.frozenMax, s.daysToSecondDelivery, s.bufferPct], [150, 160, 9, 0]);
  assert.throws(() => Z.normalizeZiggisSettings("WZ", { frozenMin: 200, frozenMax: 100 }), /minimum/);
  assert.throws(() => Z.normalizeZiggisSettings("WZ", { bufferPct: 150 }), /Buffer/);
  assert.throws(() => Z.normalizeZiggisSettings("WZ", { holiday: { rundown: "02-30" } }), /month and day/);
});

test("dry order uses days, par floor, buffer, and manual override", () => {
  const item = sampleCatalog().dry[0];
  // (8 + 2*11 - 6) / 12 * 1.1 = 2.2 -> 3
  const line = Z.dryOrderLine(item, 6, null, WZ());
  assert.equal(line.suggested, 3);
  assert.equal(line.orderQty, 3);
  // SPZ: (8 + 34 - 6) / 12 * 1.1 = 3.3 -> 4
  assert.equal(Z.dryOrderLine(item, 6, null, SPZ()).suggested, 4);
  assert.equal(Z.dryOrderLine(item, 100, null, WZ()).suggested, 0);
  assert.equal(Z.dryOrderLine(item, null, null, WZ()).suggested, 3, "blank on hand is 0");
  const zero = Z.dryOrderLine(item, 6, 0, WZ());
  assert.equal(zero.orderQty, 0);
  assert.equal(zero.overridden, true);
  assert.equal(Z.dryOrderLine({ id: "x", name: "x", caseQty: 10, par: 10, dailyUsage: 0 }, 0, null, { daysToSecondDelivery: 7, bufferPct: 0 }).suggested, 1);
  assert.equal(Z.dryOrderLine({ id: "x", name: "x", par: 10 }, 0, null, WZ()).suggested, 0, "no case size");
  const ids = Z.dryItems(sampleCatalog(), WZ(), at("2026-06-01T17:00:00Z")).map((i) => i.id);
  assert.deepEqual(ids, ["d1", "d4", "d2"], "walk order, frozen and holiday cups left out");
});

test("daily usage and par from two counts at least 7 days apart", () => {
  const items = sampleCatalog().dry;
  const a = { at: "2026-06-01T15:00:00Z", counts: { d1: 20, d4: 5 }, received: { d1: 12 } };
  const b = { at: "2026-06-08T15:00:00Z", counts: { d1: 18, d4: 9 } };
  const res = Z.dailyUsageFromCounts(items, b, a);
  assert.equal(res.days, 7);
  assert.equal(res.rows[0].dailyUsage, 2);
  assert.equal(res.rows[0].par, 8);
  assert.equal(res.rows[1].dailyUsage, 0, "never negative");
  close(Z.dailyUsageFromCounts(items, a, b, { includeReceived: false }).rows[0].dailyUsage, Math.round(2 / 7 * 1e6) / 1e6);
  assert.throws(() => Z.dailyUsageFromCounts(items, a, { at: "2026-06-07T15:00:00Z", counts: {} }), /7 days/);
});

test("frozen order is driven by target weeks", () => {
  const item = sampleCatalog().frozen[0];
  const opts = { revelDays: 28, targetWeeks: 6 };
  const line = Z.frozenOrderLine(item, { unitsSold: 96, casesOnHand: 4 }, opts);
  close(line.casesPerWeek, 2);
  close(line.weeksOnHand, 2);
  assert.equal(line.suggested, 8);
  assert.equal(line.low, true);
  assert.equal(line.cubicFeet, 4);
  assert.equal(Z.frozenOrderLine(item, { unitsSold: 96, casesOnHand: 4 }, { revelDays: 28, targetWeeks: 8 }).suggested, 12);
  assert.equal(Z.frozenOrderLine(item, { unitsSold: 192, casesOnHand: 4 }, opts).suggested, 20, "scales with sales");
  assert.equal(Z.frozenOrderLine(item, { unitsSold: 100, casesOnHand: 3 }, { revelDays: 30, targetWeeks: 5 }).suggested, 7);
  assert.equal(Z.frozenOrderLine(item, { unitsSold: 96, casesOnHand: 40 }, opts).suggested, 0);
  const none = Z.frozenOrderLine(item, { unitsSold: 0, casesOnHand: 3 }, opts);
  assert.equal(none.weeksOnHand, null);
  assert.equal(none.suggested, 0);
  assert.equal(Z.frozenOrderLine(item, { unitsSold: 0, casesOnHand: 3, manual: 5 }, opts).orderQty, 5);
});

test("café items show for WZ only", () => {
  const cat = sampleCatalog();
  assert.deepEqual(Z.frozenItems(cat, "WZ").map((i) => i.id), ["f1", "f2", "f3", "f4"]);
  assert.deepEqual(Z.frozenItems(cat, "SPZ").map((i) => i.id), ["f1", "f2", "f4"]);
});

test("pallet meter counts cases against the store range and 73 cu ft", () => {
  const lines = [{ orderQty: 100, cubicFeet: 50 }, { orderQty: 30, cubicFeet: 15.5 }, { orderQty: 0, cubicFeet: 0 }];
  const spz = Z.palletMeter(lines, SPZ());
  assert.equal(spz.cases, 130);
  assert.equal(spz.status, "in-range");
  assert.equal(spz.capacity, 73);
  assert.equal(spz.cubicFeet, 65.5);
  assert.equal(spz.cubePct, 89.7);
  assert.equal(spz.pallets, 1);
  assert.equal(Z.palletMeter(lines, WZ()).status, "under");
  assert.equal(Z.palletMeter([{ orderQty: 180, cubicFeet: 80 }], WZ()).status, "in-range");
  assert.equal(Z.palletMeter([{ orderQty: 180, cubicFeet: 80 }], WZ()).pallets, 2);
  assert.equal(Z.palletMeter([{ orderQty: 141, cubicFeet: null }], SPZ()).status, "over");
  assert.equal(Z.palletMeter([{ orderQty: 1, cubicFeet: null }], SPZ()).missingCube, 1);
});

test("frozen countdown finds the first item out and the Monday cutoff", () => {
  // Tuesday Dec 29, 2026 11:00 CT
  const now = at("2026-12-29T17:00:00Z");
  const lines = [
    { id: "a", name: "Sample Burrito", casesPerDay: 1, casesOnHand: 34 },
    { id: "b", name: "Sample Sandwich", casesPerDay: 1, casesOnHand: 60 },
    { id: "c", name: "Idle", casesPerDay: 0, casesOnHand: 0 },
  ];
  const cd = Z.frozenCountdown(lines, now, now);
  assert.equal(cd.item.id, "a");
  // 34 - 14 = 20 days -> Mon Jan 18 11:00 CT exactly
  assert.equal(cd.cutoffDay, "2027-01-18");
  assert.equal(cd.cutoffAt, "2027-01-18T17:00:00.000Z");
  assert.equal(cd.daysUntil, 20);
  assert.equal(cd.level, "green");
  assert.equal(cd.text, "Next Frozen Order due in 20 days — by Mon, Jan 18 at 11:00 AM CT; Sample Burrito hits 2 weeks left first");
  // Counted 13 days ago: 21 days left -> lead point Jan 5 -> Monday Jan 4.
  const later = Z.frozenCountdown(lines, at("2026-12-16T17:00:00Z"), now);
  assert.equal(later.elapsedDays, 13);
  assert.equal(later.cutoffDay, "2027-01-04");
  assert.equal(later.daysUntil, 6);
  assert.equal(later.level, "amber");
  const soon = Z.frozenCountdown([{ id: "a", name: "X", casesPerDay: 1, casesOnHand: 20 }], now, now);
  assert.equal(soon.level, "amber");
  const red = Z.frozenCountdown([{ id: "a", name: "X", casesPerDay: 1, casesOnHand: 15 }], at("2027-01-03T17:00:00Z"), at("2027-01-03T17:00:00Z"));
  assert.equal(red.daysUntil, 1);
  assert.equal(red.level, "red");
  const over = Z.frozenCountdown([{ id: "a", name: "X", casesPerDay: 1, casesOnHand: 5 }], now, now);
  assert.equal(over.overdue, true);
  assert.equal(over.level, "red");
  assert.equal(over.cutoffDay, "2027-01-04");
  assert.equal(Z.frozenCountdown([], now, now), null);
  // Summer: 11:00 CDT is 16:00 UTC.
  assert.equal(new Date(Z.cutoffOnOrBefore(Date.parse("2026-07-08T12:00:00Z")).at).toISOString(), "2026-07-06T16:00:00.000Z");
  assert.equal(Z.cutoffOnOrBefore(Date.parse("2026-07-06T15:59:00Z")).day, "2026-06-29");
});

test("Revel CSV import fills units sold", () => {
  const items = Z.frozenItems(sampleCatalog(), "SPZ");
  const got = Z.readRevelCsv("Product Mix\nProduct,Qty\n\"Burrito Sample\",40\nSample Sandwich,\"1,200\"\nOther,3\n", items);
  assert.deepEqual(got.sold, { f1: 40, f2: 1200 });
  assert.deepEqual(got.missing, ["Sample Foam"]);
  assert.throws(() => Z.readRevelCsv("a,b\n1,2", items), /Product Mix/);
});

test("milk and pepsi orders", () => {
  const cat = sampleCatalog();
  const milk = Z.vendorOrder(cat.milk, { m1: 8 }, {}, 3)[0];
  assert.equal(milk.suggested, 17);
  assert.equal(Z.vendorOrder(cat.milk, { m1: 8 }, { m1: 12 }, 3)[0].orderQty, 12);
  const pepsi = Z.vendorOrder(cat.pepsi, { p1: 0.5 }, {}, 7)[0];
  assert.equal(pepsi.suggested, 2);
  assert.equal(Z.vendorOrder(cat.pepsi, { p1: 3 }, {}, 7)[0].orderQty, 0);
  assert.equal(Z.orderCaseTotal([milk, pepsi]), 19);
});

test("holiday cups switch on their dates, can be edited, and can be overridden", () => {
  const s = WZ();
  const stage = (d, set) => Z.holidayStage(set || s, at(d + "T17:00:00Z"));
  assert.equal(stage("2026-09-24"), "regular");
  assert.equal(stage("2026-09-25"), "rundown");
  assert.equal(stage("2026-10-11"), "rundown");
  assert.equal(stage("2026-10-12"), "holiday");
  assert.equal(stage("2026-12-14"), "holiday");
  assert.equal(stage("2026-12-15"), "regular");
  assert.equal(stage("2027-01-10"), "regular");
  const edited = Z.normalizeZiggisSettings("WZ", { holiday: { rundown: "10-01", holiday: "10-19", regular: "01-02" } });
  assert.equal(stage("2026-09-28", edited), "regular");
  assert.equal(stage("2026-10-15", edited), "rundown");
  assert.equal(stage("2027-01-01", edited), "holiday");
  assert.equal(stage("2027-01-02", edited), "regular");
  const forced = Z.normalizeZiggisSettings("WZ", { holiday: { override: "holiday" } });
  assert.equal(stage("2026-06-01", forced), "holiday");
});

test("holiday cup swap and run-down callout", () => {
  const items = sampleCatalog().dry;
  const regular = Z.applyHolidayCups(items, "regular").map((i) => i.id);
  assert.ok(regular.includes("d2") && !regular.includes("d3"));
  const run = Z.applyHolidayCups(items, "rundown").find((i) => i.id === "d2");
  assert.equal(run.callout, "Holiday cups coming soon — order lean");
  assert.equal(Z.dryOrderLine(run, 0, null, WZ()).bufferPct, 0);
  const hol = Z.applyHolidayCups(items, "holiday");
  assert.ok(!hol.some((i) => i.id === "d2"));
  const cup = hol.find((i) => i.id === "d3");
  assert.equal(cup.location, "2110");
  assert.equal(cup.par, 2);
  assert.equal(cup.dailyUsage, 1);
  assert.equal(hol.indexOf(cup), 1);
  assert.equal(Z.cupKey({ name: "Cold Cup Lid - 16oz" }), "");
});

test("locations parse and renumber in 10/20/30 steps", () => {
  assert.deepEqual(Z.parseLocation("1210"), { unit: 1, shelf: 2, position: 10, code: "1210" });
  assert.deepEqual(Z.parseLocation(12340), { unit: 12, shelf: 3, position: 40, code: "12340" });
  assert.equal(Z.parseLocation("99999"), null);
  assert.equal(Z.parseLocation(""), null);
  assert.equal(Z.parseLocation("12"), null);
  assert.equal(Z.formatLocation(12, 3, 40), "12340");
  assert.throws(() => Z.formatLocation(100, 1, 10));
  assert.deepEqual(Z.renumberShelf(1, 2, ["c", "a", "b"]), { c: "1210", a: "1220", b: "1230" });
  const many = Z.renumberShelf(2, 1, Array.from({ length: 12 }, (_, i) => "x" + i));
  assert.equal(new Set(Object.values(many)).size, 12);
  assert.deepEqual(Z.renumberLocations([{ id: "a", unit: 1, shelf: 1 }, { id: "b", unit: 2, shelf: 3 }, { id: "c", unit: 1, shelf: 1 }, { id: "d", unit: "" }]),
    { d: "", a: "1110", c: "1120", b: "2310" });
  assert.deepEqual(Z.sortByLocation([{ location: "" }, { location: "10110" }, { location: "9210" }]).map((i) => i.location), ["9210", "10110", ""]);
});

test("edit mode moves items between shelves and saves pars", () => {
  const row = (id, unit, shelf, par) => ({ id, item: { id }, unit, shelf, par, usage: "", start: { unit, shelf, par, usage: "" } });
  const rows = [row("a", "1", "1", "4"), row("b", "1", "1", "2")];
  assert.deepEqual(editChanges(rows, "a,b", []), []);
  rows[1].par = "6";
  assert.deepEqual(editChanges(rows, "a,b", []), [{ id: "b", par: 6 }]);
  rows[1].par = "2";
  const swapped = editChanges([rows[1], rows[0]], "a,b", []);
  assert.deepEqual(swapped, [{ id: "b", location: "1110" }, { id: "a", location: "1120" }]);
  rows[0].unit = "2"; rows[0].shelf = "3";
  const moved = Object.fromEntries(editChanges(rows, "a,b", [{ id: "z", location: "2310" }]).map((c) => [c.id, c.location]));
  assert.deepEqual(moved, { z: "2310", a: "2320", b: "1110" });
});

test("count screens label each workflow's boxes", () => {
  const cat = sampleCatalog();
  assert.deepEqual(countItems("dry", cat.dry)[0].fields, ["On hand"]);
  assert.deepEqual(countItems("frozen", cat.frozen)[0].fields, ["Unopened cases"]);
  assert.equal(countItems("frozen", cat.frozen)[3].callout, Z.COLD_FOAM_REMINDER);
  assert.deepEqual(countItems("monthly", cat.monthly)[0].fields, ["Storage", "On Floor"]);
  assert.equal(countItems("dry", cat.dry)[0].areaName, "Unit 1");
});

test("monthly snapshot locks prices and finds last month", () => {
  assert.equal(Z.monthPeriod(at("2026-12-01T03:00:00Z")), "2026 11", "Central time");
  assert.equal(Z.previousPeriod("2027 01"), "2026 12");
  const counts = { i1: { c: 2, e: 1 }, i2: { c: 10 }, i3: { c: 1, e: 1 }, i4: { c: 100 }, l1: { c: 5 }, l2: { c: 9 } };
  const snap = Z.monthlySnapshot(sampleCatalog(), counts, "2026 12");
  assert.deepEqual(snap.totals, { beverage: 35, food: 20, retail: 20, total: 75 });
  assert.equal(snap.rows.find((r) => r.id === "i1").price, 5);
  const fed = Z.monthlySnapshot(sampleCatalog(), counts, "2026 12", { feed: { l1: { price: 6 } } });
  assert.equal(fed.totals.beverage, 45);
  const over = Z.monthlySnapshot(sampleCatalog(), counts, "2026 12", { feed: { l1: { price: 6 } }, overrides: { l1: 2 } });
  assert.equal(over.totals.beverage, 25);
  const history = [{ period: "2026 10", totals: { beverage: 1, food: 1, retail: 1, total: 3 } }, { period: "2026 11", totals: { beverage: 30, food: 25, retail: 20, total: 75 } }, { period: "2026 12", totals: snap.totals }];
  const last = Z.lastMonthTotals(history, "2026 12");
  assert.equal(last.period, "2026 11");
  assert.equal(Z.lastMonthTotals(history, "2027 02").period, "2026 12");
  assert.equal(Z.lastMonthTotals(history, "2026 10"), null);
  const j = Z.monthlyJournal(snap.totals, last);
  assert.equal(j[0].diff, 5);
  assert.equal(j[0].entries[0].debit, 5);
  assert.equal(j[1].entries[0].credit, 5);
  const bytes = buildXlsx("2026 12", monthlySheetRows(snap, last, "Sample Store"));
  const entries = readZipEntries(bytes);
  assert.match(entries.find((e) => e.name === "xl/workbook.xml").text, /name="2026 12"/);
  const sheet = entries.find((e) => e.name === "xl/worksheets/sheet1.xml").text;
  assert.match(sheet, /Sample Syrup/);
  assert.match(sheet, /<v>75<\/v>/);
  assert.equal(monthlyXlsxName("WZ", "2026 12"), "WZ-Monthly-Inventory-2026-12.xlsx");
});

test("Gold Seal CSV export", () => {
  const lines = [{ productId: "9001", orderQty: 3, name: "a" }, { productId: "9002", orderQty: 0, name: "b" }, { productId: "", orderQty: 2, name: "c" }, { productId: "9001", orderQty: 1, name: "a" }];
  assert.equal(Z.goldSealCsv(lines), "Product ID,NumUnits\r\n9001,4\r\n");
  assert.deepEqual(Z.missingProductIds(lines), ["c"]);
  assert.equal(Z.goldSealCsvName("WZ", "frozen", at("2026-12-28T15:00:00Z")), "WZ-Gold-Seal-Frozen-2026-12-28.csv");
});

test("portal sends wait for confirmation", async () => {
  const seen = [];
  let polls = 0;
  const end = await Z.waitForPortal(async () => ({ status: "pending" }), async () => (++polls < 2 ? { status: "pending" } : { status: "confirmed", confirmation: "Cart ready" }),
    { intervalMs: 0, onState: (s) => seen.push(s.phase) });
  assert.equal(end.ok, true);
  assert.deepEqual(seen, ["waiting", "waiting", "confirmed"]);
  const timeout = await Z.waitForPortal(async () => ({ status: "pending" }), async () => ({ status: "pending" }), { intervalMs: 0, tries: 2 });
  assert.equal(timeout.phase, "failed");
  assert.equal(Z.portalState({ status: "not-connected" }).phase, "unavailable");
});

function memoryStorage() {
  const m = new Map();
  return { get length() { return m.size; }, key: (i) => Array.from(m.keys())[i], getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

for (const store of ["WPR", "WZ"]) {
  test("Last loaded and Load now for " + store, async () => {
    const storage = memoryStorage();
    const user = { email: "manager@example.com" };
    const shown = [];
    const make = () => createInventoryLoader({
      user, store, storage,
      fetchData: async () => ({ store, loadedAt: "2026-12-27T12:00:00Z" }),
      refreshData: async () => ({ store, loadedAt: "2026-12-27T19:30:00Z" }),
      onData: (d) => shown.push(d.loadedAt),
    });
    await make().open();
    shown.length = 0;
    const again = make();
    const opening = again.open();
    assert.deepEqual(shown, ["2026-12-27T12:00:00Z"], "saved copy shows before the network answers");
    await opening;
    await again.loadNow();
    assert.equal(lastLoadedText(again.state.data.loadedAt), "Last loaded: Dec 27, 1:30 PM CT");
    assert.equal(readLoaded(user, store, storage).loadedAt, "2026-12-27T19:30:00Z");
    assert.equal(readLoaded({ email: "other@example.com" }, store, storage), null);
    clearLoaded(storage);
    assert.equal(readLoaded(user, store, storage), null);
    writeLoaded(user, store, { a: 1 }, storage, 1000);
    assert.equal(readLoaded(user, store, storage, 1000 + 25 * 3600 * 1000), null);
    assert.equal(lastLoadedText(""), "Last loaded: not yet");
  });
}
