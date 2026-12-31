// Ziggi's extra storage locations. All data is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import { sampleCatalog } from "./ziggis-fixture.js";
import { monthlySheetRows } from "../js/ziggis-inventory-xlsx.js";
import * as Z from "../js/ziggis-inventory-math.js";

const plain = (v) => JSON.parse(JSON.stringify(v));
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };

function setup(store = "SPZ") {
  const h = createHarness();
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const token = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" }).token;
  const cat = sampleCatalog(store);
  cat.monthly.find((i) => i.id === "i2").location = "5110";
  for (const st of ["SPZ", "WZ"]) ok(h.call({ action: "importZiggisCatalog", token, store: st, catalog: Object.assign({}, cat, { store: st }) }));
  const call = (action, body = {}) => h.call(Object.assign({ action, token }, body));
  const session = ok(call("saveZiggisDraft", { store, workflow: "monthly", period: "2026 12" })).session.id;
  return { h, call, session, store, inventory: () => ok(call("getZiggisInventory", { store })), counts: () => ok(call("getZiggisSession", { sessionId: session })).counts };
}

test("extra locations are saved per store, keyed by item, and reads never write", () => {
  const s = setup("SPZ");
  const before = s.inventory();
  assert.deepEqual(plain(before.extraLocations), {});
  const saved = ok(s.call("saveZiggisExtraLocations", { store: "SPZ", changes: [{ id: "i2", extras: [{ unit: 0, shelf: 1 }] }] }));
  assert.deepEqual(plain(saved.extraLocations), { i2: [{ slot: "x1", unit: 0, shelf: 1, pos: 0 }] });
  const inv = s.inventory();
  assert.deepEqual(plain(inv.extraLocations.i2), [{ slot: "x1", unit: 0, shelf: 1, pos: 0 }]);
  assert.deepEqual(plain(s.inventory().extraLocations), plain(inv.extraLocations));
  assert.equal(inv.extraLocationsRevision, saved.extraLocationsRevision);
  // Other store untouched.
  assert.deepEqual(plain(ok(s.call("getZiggisInventory", { store: "WZ" })).extraLocations), {});
  // Unit 0 can be an extra location; a bad unit is refused.
  assert.equal(s.call("saveZiggisExtraLocations", { store: "SPZ", changes: [{ id: "i2", extras: [{ slot: "x1", unit: 0, shelf: 2 }, { unit: 120, shelf: 1 }] }] }).ok, false);
  assert.equal(s.call("saveZiggisExtraLocations", { store: "SPZ", changes: [{ id: "nope", extras: [] }] }).ok, false);
  // Unit 0 primary items can have extras too.
  ok(s.call("saveZiggisExtraLocations", { store: "SPZ", changes: [{ id: "l1", extras: [{ unit: 3, shelf: 1, pos: 40 }] }] }));
  assert.equal(s.inventory().extraLocations.l1[0].unit, 3);
});

test("each location keeps its own entry; totals add every location plus On Floor", () => {
  const s = setup("SPZ");
  ok(s.call("saveZiggisExtraLocations", { store: "SPZ", changes: [{ id: "i2", extras: [{ unit: 0, shelf: 1 }] }] }));
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 1, splitVersion: 2, counts: {
    "005|i2": { c: 4, e: 2 },
    "000|i2~x1": { c: 3 },
  } }));
  const counts = plain(s.counts());
  assert.equal(counts.i2.c, 4);
  assert.equal(counts.i2.e, 2);
  assert.deepEqual(counts.i2.x, { x1: { c: 3 } });
  // Draft round trip: reading again gives the same entries.
  assert.deepEqual(plain(s.counts()), counts);
  const screen = Z.countsToScreen(counts, { i2: "005|i2" }, { "i2~x1": "000" });
  assert.deepEqual(plain(screen), { "005|i2": { c: 4, e: 2 }, "000|i2~x1": { c: 3 } });
  assert.deepEqual(plain(Z.countsFromScreen(screen)), counts);

  const snap = Z.monthlySnapshot(s.inventory().catalog, counts, "2026 12", {}, {});
  const row = snap.rows.find((r) => r.id === "i2");
  assert.equal(row.storage, 7);
  assert.equal(row.floor, 2);
  assert.equal(row.qty, 9);
  const submitted = ok(s.call("submitZiggisSession", { sessionId: s.session, counts: {}, orders: {}, splitVersion: 2 }));
  const srow = submitted.snapshot.rows.find((r) => r.id === "i2");
  assert.equal(srow.storage, 7);
  assert.equal(srow.floor, 2);
  assert.equal(srow.qty, 9);
  const sheet = monthlySheetRows(submitted.snapshot, null, "Sample Store");
  const line = sheet.find((r) => r[3] === "Sample Burrito");
  assert.deepEqual(plain(line.slice(4, 7)), [7, 2, 9]);
});

test("two-unit counting converts each location before summing", () => {
  const s = setup("SPZ");
  ok(s.call("saveZiggisCaseSplit", { store: "SPZ", id: "i2", on: true, caseLabel: "Cases", label: "Bags", perCase: 4, sheetUnit: "larger", sheetUnitChosen: true }));
  ok(s.call("saveZiggisExtraLocations", { store: "SPZ", changes: [{ id: "i2", extras: [{ unit: 0, shelf: 1 }] }] }));
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 1, splitVersion: 2, counts: {
    "005|i2": { c: 2.25, e: 1, sc: 2, sp: 1, fc: 1, fp: 0 },
    "000|i2~x1": { c: 0.5, sc: 0, sp: 2 },
  } }));
  const counts = plain(s.counts());
  const snap = Z.monthlySnapshot(s.inventory().catalog, counts, "2026 12", {}, s.inventory().caseSplits);
  const row = snap.rows.find((r) => r.id === "i2");
  assert.equal(row.storage, 2.75);
  assert.equal(row.qty, 3.75);
  assert.equal(Z.combinedTotal(counts.i2, Z.caseSplitFor(Z.normalizeCaseSplits(s.inventory().caseSplits, s.inventory().catalog), "i2")), 3.75);
  const submitted = ok(s.call("submitZiggisSession", { sessionId: s.session, counts: {}, orders: {}, splitVersion: 2 }));
  const srow = submitted.snapshot.rows.find((r) => r.id === "i2");
  assert.equal(srow.storage, 2.75);
  assert.equal(srow.qty, 3.75);
});

test("an older screen sending one Storage number keeps the other locations' entries", () => {
  const s = setup("SPZ");
  ok(s.call("saveZiggisExtraLocations", { store: "SPZ", changes: [{ id: "i2", extras: [{ unit: 0, shelf: 1 }] }] }));
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 1, splitVersion: 2, counts: { "005|i2": { c: 4, e: 2 }, "000|i2~x1": { c: 3 } } }));
  // Old client: no splitVersion, single storage number, and it sends the On Floor it saw.
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 2, counts: { "005|i2": { c: 5, e: 2 } } }));
  let counts = plain(s.counts());
  assert.equal(counts.i2.c, 5);
  assert.deepEqual(counts.i2.x, { x1: { c: 3 } });
  // Old client clearing the item keeps the extra location's entry.
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 3, counts: { "005|i2": { c: null, e: null } } }));
  counts = plain(s.counts());
  assert.deepEqual(counts.i2.x, { x1: { c: 3 } });
  const snap = Z.monthlySnapshot(s.inventory().catalog, counts, "2026 12", {}, {});
  assert.equal(snap.rows.find((r) => r.id === "i2").storage, 3);
});

test("removing an extra location drops only that location's entry", () => {
  const s = setup("SPZ");
  ok(s.call("saveZiggisExtraLocations", { store: "SPZ", changes: [{ id: "i2", extras: [{ unit: 0, shelf: 1 }, { unit: 2, shelf: 1, pos: 50 }] }] }));
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 1, splitVersion: 2, counts: {
    "005|i2": { c: 4, e: 2 }, "000|i2~x1": { c: 3 }, "002|i2~x2": { c: 1 },
  } }));
  const removed = ok(s.call("saveZiggisExtraLocations", { store: "SPZ", changes: [{ id: "i2", extras: [{ slot: "x2", unit: 2, shelf: 1, pos: 50 }] }] }));
  assert.deepEqual(plain(removed.dropped), [{ id: "i2", slot: "x1" }]);
  const counts = plain(s.counts());
  assert.equal(counts.i2.c, 4);
  assert.equal(counts.i2.e, 2);
  assert.deepEqual(counts.i2.x, { x2: { c: 1 } });
  // A new extra location starts blank.
  const again = ok(s.call("saveZiggisExtraLocations", { store: "SPZ", changes: [{ id: "i2", extras: [{ slot: "x2", unit: 2, shelf: 1, pos: 50 }, { unit: 0, shelf: 1 }] }] }));
  const fresh = again.extraLocations.i2[1].slot;
  assert.equal(plain(s.counts()).i2.x[fresh], undefined);
  assert.deepEqual(plain(s.counts()).i2.x, { x2: { c: 1 } });
});
