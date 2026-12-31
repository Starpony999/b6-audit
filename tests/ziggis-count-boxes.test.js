// Count boxes, default counts, and Unit 0 as a primary location. Made-up data.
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

test("Unit 0 is a normal primary location: 0110 and 110", () => {
  assert.deepEqual(plain(Z.parseLocation("0110")), { unit: 0, shelf: 1, position: 10, code: "0110" });
  assert.deepEqual(plain(Z.parseLocation("110")), { unit: 0, shelf: 1, position: 10, code: "110" });
  assert.equal(Z.parseLocation("1210").unit, 1);
  assert.equal(Z.parseLocation("99999"), null);
  assert.equal(Z.formatLocation(0, 1, 10), "0110");
});

test("count boxes add together as one location, including On Floor", () => {
  const s = setup();
  const saved = ok(s.call("saveZiggisCountBoxes", { store: "SPZ", id: "i2", spot: "FLOOR", boxes: [{ id: "b1", label: "Hot bar" }, { id: "b2", label: "Cold bar" }] }));
  assert.deepEqual(plain(saved.countBoxes.i2.FLOOR), [{ id: "b1", label: "Hot bar" }, { id: "b2", label: "Cold bar" }]);
  assert.deepEqual(plain(ok(s.call("getZiggisInventory", { store: "WZ" })).countBoxes || {}), {});
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 1, splitVersion: 2, counts: {
    "005|i2": { c: 4, e: 5, fb: { b1: { c: 2 }, b2: { c: 3 } } },
  } }));
  let counts = plain(s.counts());
  assert.equal(counts.i2.e, 5);
  assert.deepEqual(counts.i2.fb, { b1: { c: 2 }, b2: { c: 3 } });
  const snap = Z.monthlySnapshot(s.inventory().catalog, counts, "2026 12", {}, {});
  const row = snap.rows.find((r) => r.id === "i2");
  assert.equal(row.floor, 5);
  assert.equal(row.storage, 4);

  // Older screen sends one On Floor number and does not send boxes.
  const rev = ok(s.call("getZiggisSession", { sessionId: s.session })).session.revision;
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: rev, counts: { "005|i2": { c: 4, e: 5 } } }));
  counts = plain(s.counts());
  assert.deepEqual(counts.i2.fb, { b1: { c: 2 }, b2: { c: 3 } });
  assert.equal(counts.i2.e, 5);

  // Older screen changes the sum: the difference goes on the first box.
  const rev2 = ok(s.call("getZiggisSession", { sessionId: s.session })).session.revision;
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: rev2, counts: { "005|i2": { c: 4, e: 6 } } }));
  counts = plain(s.counts());
  assert.equal(counts.i2.fb.b2.c, 3);
  assert.equal(counts.i2.fb.b1.c, 3);
  assert.equal(counts.i2.e, 6);
});

test("removing a count box drops only that box", () => {
  const s = setup();
  ok(s.call("saveZiggisCountBoxes", { store: "SPZ", id: "i2", spot: "FLOOR", boxes: [{ id: "b1", label: "Hot bar" }, { id: "b2", label: "Cold bar" }] }));
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 1, splitVersion: 2, counts: {
    "005|i2": { c: 1, e: 5, fb: { b1: { c: 2 }, b2: { c: 3 } } },
  } }));
  ok(s.call("saveZiggisCountBoxes", { store: "SPZ", id: "i2", spot: "FLOOR", boxes: [{ id: "b1", label: "Hot bar" }] }));
  const counts = plain(s.counts());
  assert.equal(counts.i2.fb, undefined);
  assert.equal(counts.i2.e, 2);
  assert.equal(counts.i2.c, 1);
  assert.deepEqual(plain(s.inventory().countBoxes), {});
});

test("two-unit count boxes convert each box, then sum", () => {
  const s = setup();
  ok(s.call("saveZiggisCaseSplit", { store: "SPZ", id: "i2", on: true, caseLabel: "Cases", label: "Bags", perCase: 4, sheetUnit: "larger", sheetUnitChosen: true }));
  ok(s.call("saveZiggisCountBoxes", { store: "SPZ", id: "i2", spot: "FLOOR", boxes: [{ id: "b1", label: "Hot bar" }, { id: "b2", label: "Cold bar" }] }));
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 1, splitVersion: 2, counts: {
    "005|i2": { c: 0, e: null, fb: { b1: { c: null, sc: 1, sp: 0 }, b2: { c: null, sc: 0, sp: 2 } } },
  } }));
  const counts = plain(s.counts());
  assert.equal(counts.i2.e, 1.5);
  const eff = Z.effectiveCounts(counts, { i2: { on: true, caseLabel: "Cases", label: "Bags", perCase: 4, sheetUnit: "larger", sheetUnitChosen: true } });
  assert.equal(eff.i2.e, 1.5);
});

test("default counts fill blanks only when a new screen submits", () => {
  const s = setup();
  ok(s.call("saveZiggisCountBoxes", { store: "SPZ", id: "i2", spot: "FLOOR", defaults: { "": { c: 1 } } }));
  assert.deepEqual(plain(s.inventory().countDefaults.i2.FLOOR), { "": { c: 1 } });
  ok(s.call("saveZiggisDraft", { sessionId: s.session, revision: 1, splitVersion: 2, counts: { "005|i2": { c: 2, e: null } } }));
  assert.equal(plain(s.counts()).i2.e, null);

  const old = setup();
  ok(old.call("saveZiggisCountBoxes", { store: "SPZ", id: "i2", spot: "FLOOR", defaults: { "": { c: 1 } } }));
  const oldSubmit = ok(old.call("submitZiggisSession", { sessionId: old.session, counts: { "005|i2": { c: 2, e: null } }, orders: {}, splitVersion: 2 }));
  assert.equal(oldSubmit.snapshot.rows.find((r) => r.id === "i2").floor, 0);

  const submitted = ok(s.call("submitZiggisSession", { sessionId: s.session, counts: {}, orders: {}, splitVersion: 2, countDefaults: 1 }));
  const row = submitted.snapshot.rows.find((r) => r.id === "i2");
  assert.equal(row.floor, 1);
  assert.equal(row.storage, 2);
  const sheet = monthlySheetRows(submitted.snapshot, null, "Sample Store");
  const line = sheet.find((r) => r[3] === row.name);
  assert.equal(line[5], 1);
});

test("an explicit 0 overrides a default count", () => {
  const s = setup();
  ok(s.call("saveZiggisCountBoxes", { store: "SPZ", id: "i2", spot: "FLOOR", defaults: { "": { c: 1 } } }));
  const submitted = ok(s.call("submitZiggisSession", { sessionId: s.session, counts: { "005|i2": { c: 2, e: 0 } }, orders: {}, splitVersion: 2, countDefaults: 1 }));
  assert.equal(submitted.snapshot.rows.find((r) => r.id === "i2").floor, 0);
});

test("a regular item can use Unit 0 as its primary location", () => {
  const s = setup();
  const reply = s.call("saveZiggisItems", { store: "SPZ", workflow: "monthly", changes: [{ id: "i2", location: "0110" }] });
  assert.equal(reply.ok, true, JSON.stringify(reply));
  const item = s.inventory().catalog.monthly.find((i) => i.id === "i2");
  assert.equal(String(item.location), "0110");
});
