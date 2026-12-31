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

for (const store of ["SPZ", "WZ"]) {
  test(store + ": refresh falls back to the latest monthly tab and keeps ids and counts", () => {
    const s = setup(store);
    const counts = {
      "998|l1": { c: 3, e: null },
      "998|l3": { c: 2, e: null },
      "998|l4": { c: 0, e: null },
      "998|l5": { c: null, e: 0.5, localSplit: true },
    };
    ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 1, counts }));
    const floor = { ids: ["l1", "i1", "l3"], removed: ["l4"] };
    ok(s.call("saveZiggisFloorOrder", { store, ...floor }));
    const before = s.inventory();
    const other = store === "SPZ" ? "WZ" : "SPZ";
    const otherBefore = ok(s.call("getZiggisInventory", { store: other })).catalog.local;
    s.h.addExternalBook("sample-book", {
      "2026 10": monthlyTab([["R", "Old Item", 1, "Each", 1]]),
      "2026 11": monthlyTab([
        ["B", "  sample milk ", 99, "Gallon", "$5.50"],
        ["", "", "", "", ""],
        ["F", "Sample Creamer", "", "32 oz", 2],
        ["R", "Sample Creamer", "", "32 oz", 8],
      ]),
      "2026 09": monthlyTab([["R", "Older Item", 1, "Each", 1]]),
      "Copy of 2023 Inventory Form": monthlyTab([["R", "Template Copy Item", 1, "Each", 1]]),
    });
    s.h.props["ZIGGIS_SOURCE_SHEET_" + store] = "sample-book";
    const got = ok(s.call("refreshInventory", { store }));
    const local = got.catalog.local;
    assert.deepEqual(local.map((i) => i.name), ["Sample Milk", "Sample Counted", "Sample Zero", "Sample Floor Only", "Sample Creamer"]);
    assert.deepEqual(local[0], Object.assign({}, before.catalog.local[0], { type: "B", price: 5.5 }));
    assert.deepEqual(local.slice(1, 4).map((i) => i.id), ["l3", "l4", "l5"]);
    assert.equal(local[4].type, "F");
    assert.equal(local[4].uom, "32 oz");
    assert.equal(local[4].price, 2);
    assert.match(local[4].id, /^l[a-z0-9_]+$/);
    assert.deepEqual(got.floorOrder, floor);
    assert.deepEqual(ok(s.call("getZiggisSession", { sessionId: s.session })).counts, {
      l1: { c: 3, e: null }, l3: { c: 2, e: null }, l4: { c: 0, e: null }, l5: { c: null, e: 0.5 },
    });
    assert.deepEqual(ok(s.call("getZiggisInventory", { store: other })).catalog.local, otherBefore);
    const again = ok(s.call("refreshInventory", { store }));
    assert.deepEqual(again.catalog.local, local);
  });
}

test("refresh leaves local items alone when the sheet has no local section or an empty one", () => {
  const s = setup();
  const before = s.inventory().catalog.local;
  s.h.props.ZIGGIS_SOURCE_SHEET_SPZ = "sample-book";
  s.h.addExternalBook("sample-book", { "2026 11": [["MONTHLY INVENTORY FORM"]] });
  assert.deepEqual(ok(s.call("refreshInventory", { store: "SPZ" })).catalog.local, before);
  s.h.addExternalBook("sample-book", { "2026 11": monthlyTab([]) });
  assert.deepEqual(ok(s.call("refreshInventory", { store: "SPZ" })).catalog.local, before);
});

test("local counts add Storage and On Floor, keep old quantities, and protect floor counts from old screens", () => {
  const s = setup();
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 1, counts: {
    "998|l1": { c: 3, e: null },
    "998|l3": { c: 2, e: null },
  } }));
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 2, counts: {
    "998|l1": { c: 3, e: 0.5, localSplit: true },
  } }));
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 3, counts: {
    "998|l1": { c: 4, e: null },
  } }));
  let saved = ok(s.call("getZiggisSession", { sessionId: s.session })).counts;
  assert.deepEqual(saved.l1, { c: 4, e: 0.5 });
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 4, counts: {
    "998|l3": { c: 2, e: 1, localSplit: true },
  } }));
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 5, counts: {
    "998|l3": { c: 2, e: null, localSplit: true },
  } }));
  saved = ok(s.call("getZiggisSession", { sessionId: s.session })).counts;
  assert.deepEqual(saved.l3, { c: 2, e: null }, "the current screen can clear an On Floor count");

  const done = ok(s.call("submitZiggisSession", { sessionId: s.session, counts: { "998|l1": { c: 6, e: null } } }));
  const l1 = done.snapshot.local.find((r) => r.id === "l1");
  const l3 = done.snapshot.local.find((r) => r.id === "l3");
  assert.deepEqual([l1.storage, l1.floor, l1.qty, l1.value], [6, 0.5, 6.5, 26]);
  assert.deepEqual([l3.storage, l3.floor, l3.qty], [2, 0, 2]);

  const cat = sampleCatalog("SPZ");
  cat.monthly = [];
  cat.local = [{ id: "l1", name: "Sample Milk", type: "B", price: 4 }];
  const page = Z.monthlySnapshot(cat, saved, "2026 03");
  assert.deepEqual([page.local[0].storage, page.local[0].floor, page.local[0].qty], [4, 0.5, 4.5]);

  const tabs = {};
  const book = { getSheetByName: (name) => tabs[name] || null, insertSheet(name) {
    const sh = { name, rows: [], getRange() { return { setValues(rows) { sh.rows = rows; } }; } };
    tabs[name] = sh; return sh;
  } };
  s.h.props.ZIGGIS_SOURCE_SHEET_SPZ = "sample-book";
  s.h.props.ZIGGIS_WRITE_MONTHLY_TAB = "yes";
  const original = s.h.context.SpreadsheetApp.openById;
  s.h.context.SpreadsheetApp.openById = () => book;
  try {
    s.h.context.zigWriteMonthlyTab_("SPZ", done.snapshot);
  } finally {
    s.h.context.SpreadsheetApp.openById = original;
  }
  const row = tabs["2026 03"].rows.find((r) => r[2] === "Location Specific" && r[3] === "Sample Milk");
  assert.deepEqual(plain(row.slice(4, 7)), [6, 0.5, 6.5]);

  const sheet = monthlySheetRows(done.snapshot, null, "Sample Store");
  const at = sheet.findIndex((r) => r[0] === "Location Specific Items");
  assert.deepEqual(sheet[at + 1], ["B/F/R", "Product Description", "Qty", "UOM", "Cost", "Total", "Storage", "On Floor"]);
  assert.deepEqual([sheet[at + 2][2], sheet[at + 2][6], sheet[at + 2][7]], [6.5, 6, 0.5]);

  // A month tab written by the app is also readable on the next refresh.
  s.h.addExternalBook("sample-book", { "2026 03": plain(tabs["2026 03"].rows) });
  const refreshed = ok(s.call("refreshInventory", { store: "SPZ" }));
  assert.deepEqual(refreshed.catalog.local.map((i) => i.id), ["l1", "l2", "l3", "l4", "l5"]);
});

test("an unsent local quantity from an older screen keeps the saved On Floor count", async () => {
  const m = new Map();
  const storage = { getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  const session = { id: "fake", revision: 1 };
  const user = { email: "manager@example.com" };
  const sent = [];
  const send = async (payload) => { sent.push(payload); return { session: { revision: 2 } }; };
  const old = createDraftSaver({ storage, session, user, counts: {}, orders: {}, send });
  old.setCount("998|l1", { c: 7, e: null });
  old.stop();
  const current = createDraftSaver({ storage, session, user, counts: { "000|l1": { c: 3, e: 0.5 } }, orders: {}, send, localSplit: true });
  assert.deepEqual(current.counts["000|l1"], { c: 7, e: 0.5 });
  await current.flush();
  assert.deepEqual(sent[0].counts["000|l1"], { c: 7, e: 0.5, localSplit: true });
  current.stop();
});


for (const store of ["SPZ", "WZ"]) {
  test(store + ": refresh reads local items from 2023 Inventory Form before monthly tabs", () => {
    const s = setup(store);
    ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 1, counts: {
      "998|l1": { c: 3, e: null },
      "998|l3": { c: 0, e: null },
      "998|l5": { c: null, e: 0.5, localSplit: true },
    } }));
    const floor = { ids: ["l1", "i1"], removed: ["l3"] };
    ok(s.call("saveZiggisFloorOrder", { store, ...floor }));
    const before = s.inventory().catalog.local;
    const countsBefore = ok(s.call("getZiggisSession", { sessionId: s.session })).counts;
    s.h.addExternalBook("sample-book", {
      "2026 11": monthlyTab([["R", "Monthly Only Item", 1, "Each", 1]]),
      "Copy of 2023 Inventory Form": monthlyTab([["R", "Copy Only Item", 1, "Each", 1]]),
      "2027 Inventory Form": monthlyTab([["R", "Other Template Item", 1, "Each", 1]]),
      "2023 Inventory Form": monthlyTab([
        ["B", "Sample Milk", "", "Gallon", 5],
        ["F", "Sample Template Item", "", "Each", ""],
      ]),
    });
    s.h.props["ZIGGIS_SOURCE_SHEET_" + store] = "sample-book";
    const got = ok(s.call("refreshInventory", { store }));
    const local = got.catalog.local;
    assert.deepEqual(local.map((i) => i.name), ["Sample Milk", "Sample Counted", "Sample Floor Only", "Sample Template Item"]);
    assert.deepEqual(local[0], Object.assign({}, before[0], { type: "B", price: 5 }));
    assert.deepEqual(local.slice(1, 3).map((i) => i.id), ["l3", "l5"]);
    assert.equal(local[3].price, undefined);
    assert.deepEqual(got.floorOrder, floor);
    assert.deepEqual(ok(s.call("getZiggisSession", { sessionId: s.session })).counts, countsBefore);
  });
}

test("refresh falls back from a template without a local section to monthly tabs, newest first", () => {
  const s = setup();
  s.h.props.ZIGGIS_SOURCE_SHEET_SPZ = "sample-book";
  s.h.addExternalBook("sample-book", {
    "2023 Inventory Form": [["MONTHLY INVENTORY FORM"]],
    "2023 Inventory Form.OLD": monthlyTab([["R", "Old Template Item", 1, "Each", 1]]),
    "2026 10": monthlyTab([["B", "October Item", 1, "Each", 1]]),
    "2026 11": [["MONTHLY INVENTORY FORM"]],
    "2026 09": monthlyTab([["B", "September Item", 1, "Each", 1]]),
  });
  assert.deepEqual(ok(s.call("refreshInventory", { store: "SPZ" })).catalog.local.map((i) => i.name), ["October Item"]);

  s.h.addExternalBook("sample-book", {
    "2026 12": monthlyTab([["B", "December Item", 1, "Each", 1]]),
    "2024 Inventory Form": monthlyTab([["B", "Alternate Template Item", 1, "Each", 1]]),
    "Copy of 2024 Inventory Form": monthlyTab([["B", "Copy Item", 1, "Each", 1]]),
  });
  assert.deepEqual(ok(s.call("refreshInventory", { store: "SPZ" })).catalog.local.map((i) => i.name), ["Alternate Template Item"]);
});

for (const store of ["SPZ", "WZ"]) {
  test(store + ": refresh falls back when the master local section is present but empty", () => {
    const s = setup(store);
    ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 1, counts: {
      "998|l1": { c: 3, e: 0.5, localSplit: true },
    } }));
    const before = s.inventory().catalog.local;
    const countsBefore = ok(s.call("getZiggisSession", { sessionId: s.session })).counts;
    s.h.props["ZIGGIS_SOURCE_SHEET_" + store] = "sample-book";
    s.h.addExternalBook("sample-book", {
      "2023 Inventory Form": monthlyTab([]),
      "2026 10": monthlyTab([["R", "October Item", 1, "Each", 1]]),
      "2026 11": monthlyTab([
        ["", "Sample Milk", 99, "Gallon", ""],
        ["B", "November Item", 42, "Each", 2],
      ]),
    });
    const local = ok(s.call("refreshInventory", { store })).catalog.local;
    assert.deepEqual(local.map((i) => i.name), ["Sample Milk", "November Item"]);
    assert.deepEqual(local[0], Object.assign({}, before[0], { type: "" }));
    assert.deepEqual(Object.keys(local[1]).sort(), ["id", "name", "price", "type", "uom"]);
    assert.deepEqual(ok(s.call("getZiggisSession", { sessionId: s.session })).counts, countsBefore);

    s.h.addExternalBook("sample-book", {
      "2023 Inventory Form": monthlyTab([
        ["", "Sample Milk", 99, "Gallon", ""],
        ["B", "Master Item", 42, "Each", 3],
      ]),
      "2026 11": monthlyTab([["R", "Monthly Only Item", 1, "Each", 1]]),
    });
    const master = ok(s.call("refreshInventory", { store })).catalog.local;
    assert.deepEqual(master.map((i) => i.name), ["Sample Milk", "Master Item"]);
    assert.deepEqual(master[0], Object.assign({}, before[0], { type: "" }));
    assert.deepEqual(Object.keys(master[1]).sort(), ["id", "name", "price", "type", "uom"]);
    assert.deepEqual(ok(s.call("getZiggisSession", { sessionId: s.session })).counts, countsBefore);

    s.h.addExternalBook("sample-book", {
      "2023 Inventory Form": monthlyTab([]),
      "2026 12": monthlyTab([]),
      "2026 11": monthlyTab([["R", "Older Monthly Item", 1, "Each", 1]]),
    });
    assert.deepEqual(ok(s.call("refreshInventory", { store })).catalog.local, master);
    assert.deepEqual(ok(s.call("getZiggisSession", { sessionId: s.session })).counts, countsBefore);
  });
}
