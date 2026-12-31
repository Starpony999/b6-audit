// Unit 0 naming and compatibility with earlier drafts. All data is made up.
// Location-specific items: sheet refresh and split counts. Every item is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import { sampleCatalog } from "./ziggis-fixture.js";
import { monthlySheetRows } from "../js/ziggis-inventory-xlsx.js";
import * as Z from "../js/ziggis-inventory-math.js";
import { createDraftSaver } from "../js/inventory-draft.js";

const plain = (v) => JSON.parse(JSON.stringify(v));
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };

function setup(store = "SPZ") {
  const h = createHarness();
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const token = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" }).token;
  const cat = sampleCatalog(store);
  cat.local = [
    { id: "l1", name: "Sample Milk", type: "", uom: "Gallon", price: 4, location: "1110", prairieFarms: true },
    { id: "l2", name: "Sample Removed", type: "J", price: 1 },
    { id: "l3", name: "Sample Counted", type: "J", price: 1 },
    { id: "l4", name: "Sample Zero", type: "F", price: 1 },
    { id: "l5", name: "Sample Floor Only", type: "B", price: 1 },
  ];
  for (const st of ["SPZ", "WZ"]) ok(h.call({ action: "importZiggisCatalog", token, store: st, catalog: Object.assign({}, cat, { store: st }) }));
  const call = (action, body = {}) => h.call(Object.assign({ action, token }, body));
  const session = ok(call("saveZiggisDraft", { store, workflow: "monthly", period: "2026 03" })).session.id;
  return { h, call, session, store, inventory: () => ok(call("getZiggisInventory", { store })) };
}

function monthlyTab(items) {
  const side = (values) => Array(15).fill("").concat(values);
  return [
    ["MONTHLY INVENTORY FORM"],
    side(["", "Quickbooks Inventory Journal Entry"]),
    side(["Inventory: Beverage"]),
    [],
    side(["Location Specific Items"]),
    side(["B/F/R", "Product Description", "Qty:", "UOM:", "Cost:", "Total"]),
    ...items.map((i) => side(i)),
  ];
}

test("Unit 0 uses the shared unit-names record without changing items, counts, or floor order", () => {
  const s = setup("WZ");
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 1, counts: {
    "998|l1": { c: 3, e: 2, localSplit: true },
    "998|l3": { c: 0, e: null, localSplit: true },
  } }));
  const floor = { ids: ["i1", "l3", "l1"], removed: ["l5"] };
  ok(s.call("saveZiggisFloorOrder", { store: "WZ", ...floor }));
  ok(s.call("saveZiggisUnitName", { store: "WZ", unit: 1, name: "Back Wall Rack" }));
  const counts = plain(ok(s.call("getZiggisSession", { sessionId: s.session })).counts);
  const catalog = plain(s.inventory().catalog);

  assert.deepEqual(ok(s.call("saveZiggisUnitName", { store: "WZ", unit: 0, name: "Fridges" })).unitNames, { 0: "Fridges", 1: "Back Wall Rack" });
  assert.deepEqual(plain(s.h.context.zigGet_("WZ", "unitNames").names), { 0: "Fridges", 1: "Back Wall Rack" });
  assert.deepEqual(ok(s.call("getZiggisInventory", { store: "SPZ" })).unitNames, {});
  assert.deepEqual(plain(ok(s.call("getZiggisSession", { sessionId: s.session })).counts), counts);
  assert.deepEqual(plain(s.inventory().catalog), catalog);
  assert.deepEqual(s.inventory().floorOrder, floor);

  // Both the current code and the code sent by older cached screens map to the same item.
  ok(s.call("saveZiggisDraft", { sessionId: s.session, counts: { "000|l1": { c: 4, e: null } } }));
  assert.deepEqual(ok(s.call("getZiggisSession", { sessionId: s.session })).counts.l1, { c: 4, e: 2 });
  ok(s.call("saveZiggisDraft", { sessionId: s.session, counts: { "998|l1": { c: 5, e: 1, localSplit: true } } }));
  assert.deepEqual(ok(s.call("getZiggisSession", { sessionId: s.session })).counts.l1, { c: 5, e: 1 });

  const side = (values) => Array(15).fill("").concat(values);
  s.h.addExternalBook("sample-book", { "2026 03": [
    ["MONTHLY INVENTORY FORM"],
    side(["Location Specific Items"]),
    side(["B/F/R", "Product Description", "Qty:", "UOM:", "Cost:", "Total"]),
    side(["B", "Sample Milk", 1, "Gallon", 4]),
    side(["F", "Sample New Item", 1, "Each", 2]),
  ] });
  s.h.props.ZIGGIS_SOURCE_SHEET_WZ = "sample-book";
  const refreshed = ok(s.call("refreshInventory", { store: "WZ" }));
  assert.equal(refreshed.catalog.local[0].id, "l1");
  assert.equal(refreshed.catalog.local.some((i) => i.name === "Sample New Item"), true);

  const done = ok(s.call("submitZiggisSession", { sessionId: s.session, counts: {} }));
  const tabs = {};
  const book = { getSheetByName: (name) => tabs[name] || null, insertSheet(name) {
    const sh = { name, rows: [], getRange() { return { setValues(rows) { sh.rows = rows; } }; } };
    tabs[name] = sh; return sh;
  } };
  s.h.props.ZIGGIS_WRITE_MONTHLY_TAB = "yes";
  const original = s.h.context.SpreadsheetApp.openById;
  s.h.context.SpreadsheetApp.openById = () => book;
  try { s.h.context.zigWriteMonthlyTab_("WZ", done.snapshot); }
  finally { s.h.context.SpreadsheetApp.openById = original; }
  assert.deepEqual(plain(tabs["2026 03"].rows.find((r) => r[3] === "Sample Milk").slice(1, 8)), ["B", "Location Specific", "Sample Milk", 5, 1, 6, "Gallon"]);
  const sheet = monthlySheetRows(done.snapshot, null, "Sample Store");
  const at = sheet.findIndex((r) => r[0] === "Location Specific Items");
  assert.ok(at >= 0);
  assert.deepEqual([sheet[at + 2][1], sheet[at + 2][2]], ["Sample Milk", 6]);
});

test("unsent counts and the remembered area move from the old area code to Unit 0", async () => {
  const m = new Map();
  const storage = { getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  const session = { id: "fake", revision: 1 };
  const user = { email: "manager@example.com" };
  const sent = [];
  const send = async (payload) => { sent.push(payload); return { session: { revision: 2 } }; };
  storage.setItem("b6inventory.draft.v1:manager@example.com:fake", JSON.stringify({
    counts: {
      "998|l1": { c: 0, e: 2, localSplit: true },
      "998|l2": null,
      "998|l3": { c: 147, e: null, sc: 6, sp: 3, sv: 2, localSplit: true },
      "001|i1": { c: 4, e: 1 },
    },
    orders: {}, lastArea: "998", splitVersion: 2,
  }));
  const saved = { "000|l1": { c: 3, e: 1 }, "000|l2": { c: 2, e: 1 }, "000|l4": { c: 8, e: null } };
  const current = createDraftSaver({ storage, session, user, counts: saved, orders: {}, send, localSplit: true });
  try {
    assert.equal(current.lastArea, "000");
    assert.deepEqual(current.counts, {
      "000|l1": { c: 0, e: 2 },
      "000|l3": { c: 147, e: null, sc: 6, sp: 3, sv: 2 },
      "000|l4": { c: 8, e: null },
      "001|i1": { c: 4, e: 1 },
    });
    await current.flush();
    assert.equal(sent[0].lastArea, "000");
    assert.deepEqual(Object.keys(sent[0].counts).sort(), ["000|l1", "000|l2", "000|l3", "001|i1"]);
    assert.equal(sent[0].counts["000|l2"], null);
    current.setCount("000|l4", { c: 9, e: null });
    await current.flush();
    assert.deepEqual(sent[1].counts["000|l4"], { c: 9, e: null, localSplit: true });
  } finally { current.stop(); }

  // Other inventories keep their own area codes.
  storage.setItem("b6inventory.draft.v1:manager@example.com:fake", JSON.stringify({ counts: { "998|x": { c: 1, e: null } }, orders: {}, lastArea: "998" }));
  const other = createDraftSaver({ storage, session, user, counts: {}, orders: {}, send });
  try {
    assert.equal(other.lastArea, "998");
    assert.deepEqual(other.counts, { "998|x": { c: 1, e: null } });
  } finally { other.stop(); }
});
