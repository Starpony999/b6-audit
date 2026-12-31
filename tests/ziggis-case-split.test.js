// Ziggi's Monthly Inventory items counted as cases plus a smaller unit.
// Every person, item, and price here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import { sampleCatalog } from "./ziggis-fixture.js";
import * as Z from "../js/ziggis-inventory-math.js";
import { monthlySheetRows } from "../js/ziggis-inventory-xlsx.js";

const plain = (v) => JSON.parse(JSON.stringify(v));
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };

function setup() {
  const h = createHarness();
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const login = (email, password) => h.call({ action: "login", email, password }).token;
  const admin = login("admin@example.com", "correct-horse");
  const person = (name, storeRoles) => {
    const email = name + "@example.com";
    ok(h.call({ action: "addUser", token: admin, name, email, storeRoles, password: "shared-secret", mustChangePassword: false }));
    return login(email, "shared-secret");
  };
  const call = (action, body = {}, token = admin) => h.call(Object.assign({ action, token }, body));
  const catalog = sampleCatalog("SPZ");
  catalog.monthly[0].uom = "Case";
  catalog.monthly[0].price = 10;
  for (const store of ["SPZ", "WZ"]) ok(call("importZiggisCatalog", { store, catalog: Object.assign({}, catalog, { store }) }));
  const manager = person("manager", { SPZ: "manager" });
  const team = person("team", { SPZ: "team" });
  const sheets = () => Object.fromEntries(Object.keys(h.sheets).sort().map((name) => [name, plain(h.sheets[name]._rows || [])]));
  const draft = (store = "SPZ") => ok(call("saveZiggisDraft", { store, workflow: "monthly", period: "2026 03" }, manager)).session;
  const counts = (id) => plain(ok(call("getZiggisSession", { sessionId: id }, manager)).counts);
  return { h, admin, manager, team, call, sheets, draft, counts };
}

test("cases plus smaller units convert to cases, to 4 places", () => {
  assert.equal(Z.splitCases(2, 5, 20), 2.25);
  assert.equal(Z.splitCases(0, 25, 20), 1.25);
  assert.equal(Z.splitCases(null, 5, 20), 0.25);
  assert.equal(Z.splitCases(3, null, 20), 3);
  assert.equal(Z.splitCases(null, null, 20), null);
  assert.equal(Z.splitCases(0, 1, 3), 0.3333);
  assert.equal(Z.splitCases(0, 2, 3), 0.6667);
  assert.equal(Z.showCases(2.25), "2.25");
  assert.equal(Z.showCases(0.3333), "0.33");
  assert.equal(Z.showCases(3), "3");
});

test("an older single number shows as cases, and raw entries re-display", () => {
  const split = { on: true, label: "Sleeves", perCase: 20 };
  assert.deepEqual(Z.splitBoxes({ c: 4, e: null }, "storage", split), { cases: 4, parts: null });
  assert.deepEqual(Z.splitBoxes({ c: 2.25, e: null, sc: 2, sp: 5 }, "storage", split), { cases: 2, parts: 5 });
  assert.deepEqual(Z.splitBoxes({ c: 2.25, e: 0.5, sc: 2, sp: 5, fc: 0, fp: 10 }, "floor", split), { cases: 0, parts: 10 });
  // Changing per-case recomputes from the raw entries.
  assert.equal(Z.sideCases({ c: 2.25, sc: 2, sp: 5 }, "storage", { on: true, label: "Sleeves", perCase: 10 }), 2.5);
  // Turned off: the stored cases are used.
  assert.equal(Z.sideCases({ c: 2.25, sc: 2, sp: 5 }, "storage", null), 2.25);
});

test("monthly totals use converted cases, and value is quantity times cost", () => {
  const catalog = sampleCatalog("SPZ");
  catalog.monthly[0].price = 10;
  const counts = { i1: { c: 2.25, e: 0.1, sc: 2, sp: 5, fc: 0, fp: 2 }, l1: { c: 1, e: 1, sc: 1, sp: 10, fc: 1, fp: 0 } };
  const splits = { i1: { on: true, label: "Sleeves", perCase: 20 }, l1: { on: true, label: "Packs", perCase: 10 } };
  const snap = Z.monthlySnapshot(catalog, counts, "2026 03", {}, splits);
  const row = snap.rows.find((r) => r.id === "i1");
  assert.equal(row.storage, 2.25);
  assert.equal(row.floor, 0.1);
  assert.equal(row.qty, 2.35);
  assert.equal(row.value, 23.5);
  const local = snap.local.find((r) => r.id === "l1");
  assert.equal(local.storage, 2);
  assert.equal(local.floor, 1);
  assert.equal(local.qty, 3);
  // Without the setting, stored numbers are used as they are.
  const off = Z.monthlySnapshot(catalog, { i1: { c: 2, e: 1 } }, "2026 03", {});
  assert.equal(off.rows.find((r) => r.id === "i1").qty, 3);
});

test("a manager turns two-unit counting on per item and per store, with the same permission as other Edit actions", () => {
  const s = setup();
  assert.deepEqual(ok(s.call("getZiggisInventory", { store: "SPZ" })).caseSplits, {});
  const saved = ok(s.call("saveZiggisCaseSplit", { store: "SPZ", id: "i1", on: true, label: "  Sleeves ", perCase: "20" }, s.manager));
  assert.deepEqual(saved.caseSplits, { i1: { on: true, caseLabel: "Case", label: "Sleeves", perCase: 20, sheetUnit: "larger" } });
  assert.deepEqual(ok(s.call("getZiggisInventory", { store: "WZ" })).caseSplits, {});
  ok(s.call("saveZiggisCaseSplit", { store: "SPZ", id: "l1", on: true, label: "Packs", perCase: 10 }, s.manager));
  assert.deepEqual(Object.keys(ok(s.call("getZiggisInventory", { store: "SPZ" }, s.manager)).caseSplits).sort(), ["i1", "l1"]);

  const before = JSON.stringify(s.h.sheets.ZiggisInventory._rows);
  for (const action of ["saveZiggisCaseSplit", "saveZiggisUnitName"]) {
    const body = action === "saveZiggisCaseSplit" ? { id: "i1", on: false } : { unit: 1, name: "A" };
    assert.equal(s.call(action, Object.assign({ store: "WZ" }, body), s.manager).error, "forbidden");
    assert.equal(s.call(action, Object.assign({ store: "SPZ" }, body), s.team).error, "forbidden");
  }
  for (const body of [
    { store: "SPZ", id: "i1", on: true, label: "", perCase: 20 },
    { store: "SPZ", id: "i2", on: true, perCase: 20 },
    { store: "SPZ", id: "i2", on: true, label: "Bags" },
    { store: "SPZ", id: "i2", on: true, label: "Bags", perCase: 0 },
    { store: "SPZ", id: "i2", on: true, label: "Bags", perCase: 2.5 },
    { store: "SPZ", id: "i2", on: true, label: "Bags", perCase: "abc" },
    { store: "SPZ", id: "i2", on: true, label: "x".repeat(21), perCase: 4 },
    { store: "SPZ", id: "nope", on: true, label: "Bags", perCase: 4 },
    { store: "SPZ", id: "d1", on: true, label: "Bags", perCase: 4 },
    { store: "SPZ", id: "i2", on: "yes", label: "Bags", perCase: 4 },
    { store: "WPR", id: "i1", on: false },
  ]) assert.equal(s.call("saveZiggisCaseSplit", body).error, "bad-request", JSON.stringify(body));
  assert.equal(JSON.stringify(s.h.sheets.ZiggisInventory._rows), before);

  // Turning off keeps the label and per-case for next time.
  const off = ok(s.call("saveZiggisCaseSplit", { store: "SPZ", id: "i1", on: false }, s.manager));
  assert.deepEqual(off.caseSplits.i1, { on: false, caseLabel: "Case", label: "Sleeves", perCase: 20, sheetUnit: "larger" });
});

test("reads never write, and other edits leave the settings alone", () => {
  const s = setup();
  const session = s.draft();
  ok(s.call("saveZiggisCaseSplit", { store: "SPZ", id: "i1", on: true, label: "Sleeves", perCase: 20 }, s.manager));
  ok(s.call("getZiggisInventory", { store: "SPZ" }, s.manager));
  const readAll = () => {
    const before = JSON.stringify(s.sheets());
    const props = JSON.stringify(s.h.props);
    ok(s.call("getZiggisInventory", { store: "SPZ" }, s.manager));
    ok(s.call("getZiggisInventory", { store: "WZ" }));
    ok(s.call("getZiggisSession", { sessionId: session.id }, s.manager));
    ok(s.call("batch", { reads: [{ action: "getZiggisInventory", store: "SPZ" }] }, s.manager));
    assert.equal(JSON.stringify(s.sheets()), before);
    assert.equal(JSON.stringify(s.h.props), props);
  };
  readAll();
  ok(s.call("saveZiggisUnitName", { store: "SPZ", unit: 1, name: "Back Wall Rack" }, s.manager));
  ok(s.call("saveZiggisItems", { store: "SPZ", changes: [{ id: "i2", location: "1310" }] }, s.manager));
  ok(s.call("saveZiggisFloorOrder", { store: "SPZ", ids: ["i1"], removed: [] }, s.manager));
  ok(s.call("importZiggisCatalog", { store: "SPZ", catalog: sampleCatalog("SPZ") }));
  assert.equal(ok(s.call("getZiggisInventory", { store: "SPZ" })).caseSplits.i1.label, "Sleeves");
  readAll();
  delete s.h.sheets.ZiggisInventory;
  const names = Object.keys(s.h.sheets).sort();
  assert.deepEqual(ok(s.call("getZiggisInventory", { store: "WZ" })).caseSplits, {});
  assert.deepEqual(Object.keys(s.h.sheets).sort(), names);
});

test("draft round-trip keeps raw entries, and older screens keep working", () => {
  const s = setup();
  const session = s.draft();
  // Counted before the switch was on: a single number of cases.
  ok(s.call("saveZiggisDraft", { sessionId: session.id, revision: 1, counts: { "001|i1": { c: 4, e: 1 }, "001|i2": { c: 7, e: null } } }, s.manager));
  ok(s.call("saveZiggisCaseSplit", { store: "SPZ", id: "i1", on: true, label: "Sleeves", perCase: 20 }, s.manager));
  assert.deepEqual(s.counts(session.id).i1, { c: 4, e: 1, sc: 4, sp: null, fc: 1, fp: null });

  // New screen: 2 cases + 5 sleeves in Storage, 10 sleeves on the floor.
  ok(s.call("saveZiggisDraft", { sessionId: session.id, revision: 1, counts: {
    "001|i1": { c: 2.25, e: 0.5, sc: 2, sp: 5, fc: 0, fp: 10, caseSplit: true },
  } }, s.manager));
  assert.deepEqual(s.counts(session.id).i1, { c: 2.25, e: 0.5, sc: 2, sp: 5, fc: 0, fp: 10 });

  // Older screen saves the same cases it showed: raw entries stay.
  ok(s.call("saveZiggisDraft", { sessionId: session.id, revision: 1, counts: { "001|i1": { c: 2.25, e: 0.5 }, "001|i2": { c: 8, e: null } } }, s.manager));
  assert.deepEqual(s.counts(session.id).i1, { c: 2.25, e: 0.5, sc: 2, sp: 5, fc: 0, fp: 10 });
  assert.deepEqual(s.counts(session.id).i2, { c: 8, e: null });

  // Older screen changes Storage to 3 cases: Storage becomes 3 cases, floor raw stays.
  ok(s.call("saveZiggisDraft", { sessionId: session.id, revision: 1, counts: { "001|i1": { c: 3, e: 0.5 } } }, s.manager));
  assert.deepEqual(s.counts(session.id).i1, { c: 3, e: 0.5, sc: 3, sp: null, fc: 0, fp: 10 });

  // Older screen clears the item.
  ok(s.call("saveZiggisDraft", { sessionId: session.id, revision: 1, counts: { "001|i1": { c: null, e: null } } }, s.manager));
  assert.equal(s.counts(session.id).i1, undefined);
});

test("changing per-case or turning the switch off mid-count keeps what was entered", () => {
  const s = setup();
  const session = s.draft();
  ok(s.call("saveZiggisCaseSplit", { store: "SPZ", id: "i1", on: true, label: "Sleeves", perCase: 20 }, s.manager));
  ok(s.call("saveZiggisDraft", { sessionId: session.id, revision: 1, counts: {
    "001|i1": { c: 2.25, e: 0.5, sc: 2, sp: 5, fc: 0, fp: 10, caseSplit: true }, "001|i2": { c: 7, e: 2 },
  } }, s.manager));

  ok(s.call("saveZiggisCaseSplit", { store: "SPZ", id: "i1", on: true, label: "Sleeves", perCase: 10 }, s.manager));
  let c = s.counts(session.id);
  assert.deepEqual(c.i1, { c: 2.5, e: 1, sc: 2, sp: 5, fc: 0, fp: 10 });
  assert.deepEqual(c.i2, { c: 7, e: 2 });

  ok(s.call("saveZiggisCaseSplit", { store: "SPZ", id: "i1", on: false }, s.manager));
  c = s.counts(session.id);
  assert.deepEqual(c.i1, { c: 2.5, e: 1, sc: 2, sp: 5, fc: 0, fp: 10 });

  // Counted as cases while off, without changing it: raw entries stay.
  ok(s.call("saveZiggisDraft", { sessionId: session.id, revision: 1, counts: { "001|i1": { c: 2.5, e: 1, sc: 2, sp: 5, fc: 0, fp: 10, caseSplit: true } } }, s.manager));
  assert.deepEqual(s.counts(session.id).i1, { c: 2.5, e: 1, sc: 2, sp: 5, fc: 0, fp: 10 });

  // Back on: raw entries show again and cases are recomputed.
  ok(s.call("saveZiggisCaseSplit", { store: "SPZ", id: "i1", on: true }, s.manager));
  assert.deepEqual(s.counts(session.id).i1, { c: 2.5, e: 1, sc: 2, sp: 5, fc: 0, fp: 10 });

  // A new screen that loaded an old per-case still gets the server's math.
  ok(s.call("saveZiggisCaseSplit", { store: "SPZ", id: "i1", on: true, perCase: 20 }, s.manager));
  ok(s.call("saveZiggisDraft", { sessionId: session.id, revision: 1, counts: {
    "001|i1": { c: 9, e: 9, sc: 2, sp: 5, fc: 0, fp: 10, caseSplit: true },
  } }, s.manager));
  assert.deepEqual(s.counts(session.id).i1, { c: 2.25, e: 0.5, sc: 2, sp: 5, fc: 0, fp: 10 });
});

test("the monthly sheet and workbook get converted cases for Storage, On Floor, and Location Specific Items", () => {
  const s = setup();
  const session = s.draft();
  ok(s.call("saveZiggisCaseSplit", { store: "SPZ", id: "i1", on: true, label: "Sleeves", perCase: 20 }, s.manager));
  ok(s.call("saveZiggisCaseSplit", { store: "SPZ", id: "l1", on: true, label: "Packs", perCase: 10 }, s.manager));
  const done = ok(s.call("submitZiggisSession", { sessionId: session.id, counts: {
    "001|i1": { c: 0, e: 0, sc: 2, sp: 5, fc: null, fp: 25, caseSplit: true },
    "998|l1": { c: 0, e: 0, sc: 1, sp: 5, fc: 1, fp: 0, caseSplit: true, localSplit: true },
    "003|i2": { c: 3, e: 1 },
  } }, s.manager));
  const row = done.snapshot.rows.find((r) => r.id === "i1");
  assert.equal(row.storage, 2.25);
  assert.equal(row.floor, 1.25);
  assert.equal(row.qty, 3.5);
  assert.equal(row.value, 35);
  const plainRow = done.snapshot.rows.find((r) => r.id === "i2");
  assert.equal(plainRow.qty, 4);
  const local = done.snapshot.local.find((r) => r.id === "l1");
  assert.equal(local.storage, 1.5);
  assert.equal(local.floor, 1);
  assert.equal(local.qty, 2.5);

  const sheet = monthlySheetRows(done.snapshot, null, "Sample Store");
  const line = sheet.find((r) => r[3] === "Sample Syrup");
  assert.deepEqual(line.slice(4, 7), [2.25, 1.25, 3.5]);
  const localLine = sheet.find((r) => r[1] === "Sample Milk");
  assert.deepEqual([localLine[2], localLine[6], localLine[7]], [2.5, 1.5, 1]);
});
