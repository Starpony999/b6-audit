// Two-unit counting with editable labels and a choice of sheet unit.
// Every person, item, and price here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import { sampleCatalog } from "./ziggis-fixture.js";
import * as Z from "../js/ziggis-inventory-math.js";

const plain = (v) => JSON.parse(JSON.stringify(v));
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };

function setup() {
  const h = createHarness();
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const admin = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" }).token;
  const call = (action, body = {}) => h.call(Object.assign({ action, token: admin }, body));
  const catalog = sampleCatalog("SPZ");
  Object.assign(catalog.monthly[0], { name: "Sample Drink", uom: "Each", price: 2 });
  Object.assign(catalog.monthly[1], { uom: "Case", price: 10 });
  Object.assign(catalog.monthly[2], { uom: " ea ", price: 3 });
  Object.assign(catalog.monthly[3], { uom: "Unit" });
  Object.assign(catalog.local[0], { uom: "EACH", price: 1.5, prairieFarms: false });
  ok(call("importZiggisCatalog", { store: "SPZ", catalog }));
  const session = ok(call("saveZiggisDraft", { store: "SPZ", workflow: "monthly", period: "2026 03" })).session;
  const save = (counts, current = true) => ok(call("saveZiggisDraft", Object.assign({ sessionId: session.id, revision: 1, counts }, current ? { splitVersion: 2 } : {})));
  const setting = (id, body) => ok(call("saveZiggisCaseSplit", Object.assign({ store: "SPZ", id, on: true }, body)));
  const counts = () => plain(ok(call("getZiggisSession", { sessionId: session.id })).counts);
  const inv = () => plain(ok(call("getZiggisInventory", { store: "SPZ" })));
  const stored = () => plain(h.context.zigData_(h.context.zigFind_(session.id)).counts);
  const setStored = (c) => {
    const e = h.context.zigFind_(session.id);
    const d = h.context.zigData_(e);
    d.counts = c;
    h.context.zigWrite_(e, {}, d);
  };
  const legacy = (items) => h.context.zigPut_("SPZ", "caseSplit", { items }, null, {});
  return { h, call, catalog, session, save, setting, counts, inv, stored, setStored, legacy };
}

test("sheet unit defaults to the item's UOM unless it is a case-type unit", () => {
  for (const uom of ["Each", "each", "EACH", "Ea", "EA", " ea. ", "Unit", "UNIT", "pc", "Can", "Sleeve", "Bag", "Pack", "Bottle", "Gallon", "", undefined]) {
    assert.equal(Z.defaultSheetUnit({ uom }), "smaller", uom);
  }
  for (const uom of ["Case", "CS", "cases", "Box", "bx", "Carton", "CTN"]) {
    assert.equal(Z.defaultSheetUnit({ uom }), "larger", String(uom));
  }
  const s = setup();
  assert.deepEqual(s.setting("i1", { label: "Cans", perCase: 24 }).caseSplits.i1,
    { on: true, caseLabel: "Case", label: "Cans", perCase: 24, sheetUnit: "smaller" });
  assert.equal(s.setting("i2", { label: "Packs", perCase: 10 }).caseSplits.i2.sheetUnit, "larger");
  assert.equal(s.setting("i3", { label: "Pieces", perCase: 10 }).caseSplits.i3.sheetUnit, "smaller");
  assert.equal(s.setting("i4", { label: "Pieces", perCase: 10 }).caseSplits.i4.sheetUnit, "smaller");
  assert.equal(s.setting("l1", { label: "Pieces", perCase: 10 }).caseSplits.l1.sheetUnit, "smaller");
});

test("both labels and the sheet unit are editable, saved per item, and validated", () => {
  const s = setup();
  const saved = s.setting("i1", { caseLabel: "  Boxes ", label: " Cans ", perCase: 24, sheetUnit: "larger", sheetUnitChosen: true });
  assert.deepEqual(saved.caseSplits.i1, { on: true, caseLabel: "Boxes", label: "Cans", perCase: 24, sheetUnit: "larger", sheetUnitChosen: true });
  assert.equal(s.setting("i1", { caseLabel: "" }).caseSplits.i1.caseLabel, "Case");
  const before = JSON.stringify(s.h.sheets.ZiggisInventory._rows);
  for (const bad of [
    { caseLabel: "x".repeat(21) }, { caseLabel: 4 }, { label: "" },
    { sheetUnit: "both" }, { sheetUnit: 1 }, { perCase: 0 }, { perCase: 1.5 },
  ]) {
    assert.equal(s.call("saveZiggisCaseSplit", Object.assign({ store: "SPZ", id: "i1", on: true }, bad)).error, "bad-request", JSON.stringify(bad));
  }
  assert.equal(JSON.stringify(s.h.sheets.ZiggisInventory._rows), before);
  assert.deepEqual(ok(s.call("getZiggisInventory", { store: "WZ" })).caseSplits, {});
});

test("smaller-unit sheet counts convert Storage and On Floor, and value uses item cost", () => {
  const small = { on: true, caseLabel: "Cases", label: "Cans", perCase: 24, sheetUnit: "smaller" };
  const large = Object.assign({}, small, { sheetUnit: "larger" });
  assert.equal(Z.splitQuantity(6, 3, small), 147);
  assert.equal(Z.splitQuantity(6, 6, large), 6.25);
  assert.equal(Z.splitQuantity(0, 1, Object.assign({}, large, { perCase: 3 })), 0.3333);
  assert.equal(Z.splitQuantity(null, null, small), null);
  assert.equal(Z.sheetUnitLabel(small), "Cans");
  assert.equal(Z.sheetUnitLabel(large), "Cases");

  const s = setup();
  s.setting("i1", { caseLabel: "Cases", label: "Cans", perCase: 24 });
  s.setting("l1", { label: "Cartons", perCase: 12 });
  s.setting("i2", { label: "Packs", perCase: 4, sheetUnit: "larger" });
  s.save({
    "001|i1": { c: 0, e: 0, sc: 6, sp: 3, fc: 1, fp: 2 },
    "998|l1": { c: 0, e: 0, sc: 2, sp: 1, fc: null, fp: 5, localSplit: true },
    "003|i2": { c: 0, e: 0, sc: 2, sp: 1, fc: null, fp: 2 },
  });
  const c = s.counts();
  assert.equal(c.i1.c, 147);
  assert.equal(c.i1.e, 26);
  const local = s.inv();
  const front = Z.monthlySnapshot(local.catalog, c, "2026 03", {}, local.caseSplits);
  assert.equal(front.rows.find((r) => r.id === "i1").qty, 173);

  const done = ok(s.call("submitZiggisSession", { sessionId: s.session.id, splitVersion: 2 }));
  const row = done.snapshot.rows.find((r) => r.id === "i1");
  assert.deepEqual([row.storage, row.floor, row.qty, row.value, row.uom], [147, 26, 173, 346, "Each"]);
  const loc = done.snapshot.local.find((r) => r.id === "l1");
  assert.deepEqual([loc.storage, loc.floor, loc.qty, loc.value], [25, 5, 30, 45]);
  const big = done.snapshot.rows.find((r) => r.id === "i2");
  assert.deepEqual([big.storage, big.floor, big.qty, big.value], [2.25, 0.5, 2.75, 27.5]);
});

test("changing labels, per-case, or sheet unit mid-count keeps and recomputes raw entries", () => {
  const s = setup();
  // A single number counted before turning the switch on is in the sheet's unit.
  s.save({ "001|i1": { c: 9, e: null } });
  s.setting("i1", { label: "Cans", perCase: 24 });
  assert.deepEqual(s.counts().i1, { c: 9, e: null, sc: null, sp: 9 });
  assert.deepEqual(Z.splitBoxes({ c: 9, e: null }, "storage", s.inv().caseSplits.i1), { cases: null, parts: 9 });

  s.save({ "001|i1": { c: 0, e: 0, sc: 6, sp: 3, fc: 1, fp: 0 } });
  s.setting("i1", { caseLabel: "Cases", label: "Cans" });
  assert.deepEqual(s.counts().i1, { c: 147, e: 24, sc: 6, sp: 3, fc: 1, fp: 0 });
  s.setting("i1", { sheetUnit: "larger", sheetUnitChosen: true });
  assert.deepEqual(s.counts().i1, { c: 6.125, e: 1, sc: 6, sp: 3, fc: 1, fp: 0 });
  s.setting("i1", { sheetUnit: "smaller", sheetUnitChosen: true, perCase: 12 });
  assert.deepEqual(s.counts().i1, { c: 75, e: 12, sc: 6, sp: 3, fc: 1, fp: 0 });
  s.setting("i1", { on: false });
  assert.deepEqual([s.counts().i1.c, s.counts().i1.e], [75, 12]);
  s.setting("i1", { on: true });
  assert.deepEqual(s.counts().i1, { c: 75, e: 12, sc: 6, sp: 3, fc: 1, fp: 0 });
});

test("earlier settings migrate without writing on read or changing written quantities", () => {
  const s = setup();
  s.legacy({
    i1: { on: true, label: "Cans", perCase: 24 },
    i2: { on: true, label: "Packs", perCase: 4 },
    i3: { on: false, label: "Pieces", perCase: 10 },
    l1: { on: true, label: "Cartons", perCase: 12 },
  });
  const original = {
    i1: { c: 163, e: 8, sc: 163, sp: null, fc: null, fp: 192 },
    i2: { c: 2.25, e: null, sc: 2, sp: 1 },
    i3: { c: 5, e: null, sc: 5, sp: null },
    l1: { c: 20, e: null },
  };
  s.setStored(original);
  const before = JSON.stringify(s.h.sheets.ZiggisInventory._rows);

  const settings = s.inv().caseSplits;
  assert.deepEqual(settings.i1, { on: true, caseLabel: "Case", label: "Cans", perCase: 24, sheetUnit: "smaller", legacy: true });
  assert.deepEqual(settings.i2, { on: true, caseLabel: "Case", label: "Packs", perCase: 4, sheetUnit: "larger", legacy: true });
  const c = s.counts();
  assert.equal(c.i1.c, 163);
  assert.equal(c.i1.sc, null);
  assert.equal(c.i1.sp, 163);
  assert.equal(c.i1.fp, 8);
  assert.deepEqual(c.i2, original.i2);
  assert.equal(c.i3.sp, 5);
  assert.deepEqual(Z.splitBoxes(original.i1, "storage", settings.i1), { cases: null, parts: 163 });
  assert.deepEqual(Z.splitBoxes(original.l1, "storage", settings.l1), { cases: null, parts: 20 });
  const front = Z.monthlySnapshot(s.inv().catalog, original, "2026 03", {}, settings);
  assert.equal(front.rows.find((r) => r.id === "i1").storage, 163);
  assert.equal(JSON.stringify(s.h.sheets.ZiggisInventory._rows), before);
  assert.deepEqual(s.stored(), original);

  // A new entry before the manager saves the setting is not migrated a second time.
  s.save({ "998|l1": { c: 20, e: 0, sc: null, sp: 20, fc: 1, fp: 2, localSplit: true } });
  assert.deepEqual([s.counts().l1.c, s.counts().l1.e], [20, 14]);

  // Saving another item leaves this item's migration intact.
  s.setting("i4", { label: "Pieces", perCase: 6 });
  assert.equal(s.counts().i1.sp, 163);

  // Saving the migrated item persists the moved values once.
  s.setting("i1", { caseLabel: "Case", label: "Cans", perCase: 24, sheetUnit: "smaller" });
  assert.deepEqual([s.stored().i1.c, s.stored().i1.e, s.stored().i1.sc, s.stored().i1.sp], [163, 8, null, 163]);
  assert.equal(s.inv().caseSplits.i1.legacy, undefined);

  s.save({ "001|i1": Object.assign({}, s.counts().i1, { sc: 1, sp: 163 }) });
  assert.equal(s.counts().i1.c, 187);

  const done = ok(s.call("submitZiggisSession", { sessionId: s.session.id, splitVersion: 2 }));
  assert.deepEqual(
    ["i1", "i2", "i3"].map((id) => done.snapshot.rows.find((r) => r.id === id).qty),
    [195, 2.25, 5]);
  assert.equal(done.snapshot.local.find((r) => r.id === "l1").qty, 34);
});

test("submitting an unmigrated draft writes the same quantity as before", () => {
  const s = setup();
  s.legacy({ i1: { on: true, label: "Cans", perCase: 24 } });
  s.setStored({ i1: { c: 163, e: null, sc: 163, sp: null } });
  const done = ok(s.call("submitZiggisSession", { sessionId: s.session.id, splitVersion: 2 }));
  const row = done.snapshot.rows.find((r) => r.id === "i1");
  assert.equal(row.qty, 163);
  assert.equal(row.value, 326);
});

test("older cached screens keep working with single and two-unit entries", () => {
  const s = setup();
  s.setting("i1", { caseLabel: "Cases", label: "Cans", perCase: 24 });
  s.setting("i2", { label: "Packs", perCase: 4 });

  // Earlier two-unit screen labels the first box with the item's UOM (Each).
  s.save({ "001|i1": { c: 163, e: null, sc: 163, sp: null } }, false);
  assert.deepEqual([s.counts().i1.c, s.counts().i1.sc, s.counts().i1.sp], [163, null, 163]);
  s.save({ "003|i2": { c: 2.25, e: null, sc: 2, sp: 1 } }, false);
  assert.deepEqual([s.counts().i2.c, s.counts().i2.sc, s.counts().i2.sp], [2.25, 2, 1]);

  // New screen enters cases and cans.
  s.save({ "001|i1": { c: 0, e: 0, sc: 6, sp: 3, fc: 1, fp: 0 } });
  assert.deepEqual(s.counts().i1, { c: 147, e: 24, sc: 6, sp: 3, fc: 1, fp: 0 });

  // Earlier two-unit screen changes only the floor side.
  s.save({ "001|i1": { c: 6.125, e: 10, sc: 6, sp: 3, fc: 10, fp: null } }, false);
  assert.deepEqual(s.counts().i1, { c: 147, e: 10, sc: 6, sp: 3, fc: null, fp: 10 });

  // Screen from before two-unit counting writes the sheet quantity.
  s.save({ "001|i1": { c: 147, e: 12 } }, false);
  assert.deepEqual(s.counts().i1, { c: 147, e: 12, sc: 6, sp: 3, fc: null, fp: 12 });
  s.save({ "001|i1": { c: 150, e: 12 } }, false);
  assert.deepEqual(s.counts().i1, { c: 150, e: 12, sc: null, sp: 150, fc: null, fp: 12 });

  // Earlier screen saving settings keeps the new fields.
  const changed = s.setting("i1", { label: "Cans", perCase: 12 });
  assert.deepEqual(changed.caseSplits.i1, { on: true, caseLabel: "Cases", label: "Cans", perCase: 12, sheetUnit: "smaller" });
});
