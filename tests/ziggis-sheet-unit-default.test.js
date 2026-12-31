// Two-unit counting keeps the item's own sheet unit. Every item and price is made up.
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
  Object.assign(catalog.monthly[0], { name: "Sample Hot Cups", uom: "Sleeve", price: 1.5 });
  Object.assign(catalog.monthly[1], { uom: "Case", price: 10 });
  Object.assign(catalog.monthly[2], { name: "Sample Drink", uom: "Each", price: 2 });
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
const raw = () => ({ c: 2.25, e: 1, sc: 2, sp: 5, fc: 1, fp: 0 });

test("Hot Cups in sleeves, a Case item, and an Each item keep their own UOM", () => {
  const s = setup();
  assert.equal(Z.splitLabelFor({ uom: "Sleeve" }), "Sleeves");
  assert.equal(s.setting("i1", { label: "Sleeves", perCase: 20 }).caseSplits.i1.sheetUnit, "smaller");
  assert.equal(s.setting("i2", { label: "Packs", perCase: 20 }).caseSplits.i2.sheetUnit, "larger");
  assert.equal(s.setting("i3", { caseLabel: "Cases", label: "Cans", perCase: 20 }).caseSplits.i3.sheetUnit, "smaller");
  s.save({ "001|i1": raw(), "001|i2": raw(), "001|i3": raw() });
  const local = s.inv();
  const front = Z.monthlySnapshot(local.catalog, s.counts(), "2026 03", {}, local.caseSplits);
  const done = ok(s.call("submitZiggisSession", { sessionId: s.session.id, splitVersion: 2 }));
  for (const snap of [front, done.snapshot]) {
    const got = ["i1", "i2", "i3"].map((id) => {
      const r = snap.rows.find((x) => x.id === id);
      return [r.storage, r.floor, r.qty, r.uom, r.value];
    });
    assert.deepEqual(got, [
      [45, 20, 65, "Sleeve", 97.5],
      [2.25, 1, 3.25, "Case", 32.5],
      [45, 20, 65, "Each", 130],
    ]);
  }
  const split = local.caseSplits.i1;
  assert.equal("= " + Z.showCases(Z.sideCases(raw(), "storage", split)) + " " + Z.sheetUnitLabel(split), "= 45 Sleeves");
});

test("saved settings without an explicit choice migrate to the item's UOM and keep raw entries", () => {
  const s = setup();
  s.legacy({
    i1: { on: true, caseLabel: "Case", label: "Sleeves", perCase: 20, sheetUnit: "larger" },
    i2: { on: true, caseLabel: "Case", label: "Packs", perCase: 20, sheetUnit: "larger" },
    i3: { on: true, caseLabel: "Cases", label: "Cans", perCase: 24, sheetUnit: "smaller" },
    i4: { on: false, caseLabel: "Case", label: "Pieces", perCase: 20, sheetUnit: "larger" },
    l1: { on: true, caseLabel: "Case", label: "Bottles", perCase: 4, sheetUnit: "larger" },
  });
  const original = {
    i1: raw(), i2: raw(),
    i3: { c: 147, e: null, sc: 6, sp: 3 },
    i4: raw(),
    l1: { c: 1.5, e: null, sc: 1, sp: 2 },
  };
  s.setStored(original);
  const before = JSON.stringify(s.h.sheets.ZiggisInventory._rows);
  const local = s.inv();
  assert.deepEqual(
    ["i1", "i2", "i3", "i4", "l1"].map((id) => [local.caseSplits[id].sheetUnit, local.caseSplits[id].sheetUnitChosen]),
    [["smaller", undefined], ["larger", undefined], ["smaller", undefined], ["smaller", undefined], ["smaller", undefined]]);
  assert.equal(Z.sheetUnitLabel(local.caseSplits.i3), "Cans");
  const c = s.counts();
  assert.deepEqual(c.i1, { c: 45, e: 20, sc: 2, sp: 5, fc: 1, fp: 0 });
  assert.deepEqual(c.i2, original.i2);
  assert.equal(c.i3.c, 147);
  assert.deepEqual(c.i4, c.i1);
  assert.equal(c.l1.c, 6);
  assert.equal(JSON.stringify(s.h.sheets.ZiggisInventory._rows), before);
  assert.deepEqual(s.stored(), original);

  // Cached settings from the earlier server are read the same way.
  const cached = { i1: { on: true, caseLabel: "Case", label: "Sleeves", perCase: 20, sheetUnit: "larger" } };
  assert.equal(Z.normalizeCaseSplits(cached, local.catalog).i1.sheetUnit, "smaller");

  // An older single-count screen sends back the corrected quantity it saw.
  s.save({ "001|i1": { c: 45, e: 20 } }, false);
  assert.deepEqual(s.counts().i1, c.i1);

  // Saving another item, including from an older screen, keeps every migration.
  s.setting("i2", { perCase: 20, label: "Bundles", sheetUnit: "smaller" });
  assert.equal(s.inv().caseSplits.i2.sheetUnit, "larger");
  assert.equal(s.counts().i4.c, 45);

  const done = ok(s.call("submitZiggisSession", { sessionId: s.session.id, splitVersion: 2 }));
  assert.deepEqual(["i1", "i2", "i3", "i4"].map((id) => done.snapshot.rows.find((r) => r.id === id).qty), [65, 3.25, 147, 65]);
  assert.equal(done.snapshot.local.find((r) => r.id === "l1").qty, 6);
});

test("only an explicit choice changes the sheet unit, and that choice persists", () => {
  const s = setup();
  s.legacy({ i1: { on: true, caseLabel: "Case", label: "Sleeves", perCase: 20, sheetUnit: "larger" } });
  s.setStored({ i1: raw() });

  // An older screen sending a sheet unit without the flag cannot change it.
  let r = s.setting("i1", { caseLabel: "Case", label: "Sleeves", perCase: 20, sheetUnit: "larger" });
  assert.equal(r.caseSplits.i1.sheetUnit, "smaller");
  assert.equal(r.caseSplits.i1.sheetUnitChosen, undefined);
  assert.deepEqual(s.counts().i1, { c: 45, e: 20, sc: 2, sp: 5, fc: 1, fp: 0 });

  r = s.setting("i1", { sheetUnit: "larger", sheetUnitChosen: true });
  assert.deepEqual([r.caseSplits.i1.sheetUnit, r.caseSplits.i1.sheetUnitChosen], ["larger", true]);
  assert.deepEqual(s.counts().i1, raw());

  s.setting("i2", { label: "Packs", perCase: 4 });
  r = s.setting("i1", { label: "Wraps", perCase: 10 });
  assert.deepEqual([r.caseSplits.i1.sheetUnit, r.caseSplits.i1.sheetUnitChosen], ["larger", true]);
  s.setting("i1", { on: false });
  assert.equal(s.inv().caseSplits.i1.sheetUnitChosen, true);
  s.setting("i1", { on: true });
  r = s.setting("i1", { sheetUnit: "smaller", sheetUnitChosen: true });
  assert.deepEqual([r.caseSplits.i1.sheetUnit, r.caseSplits.i1.sheetUnitChosen], ["smaller", true]);
  assert.deepEqual(s.counts().i1, { c: 25, e: 10, sc: 2, sp: 5, fc: 1, fp: 0 });
});

test("first-version settings for sleeves keep what their first box recorded", () => {
  const s = setup();
  s.legacy({ i1: { on: true, label: "Sleeves", perCase: 20 } });
  s.setStored({ i1: { c: 45, e: null, sc: 45, sp: null } });
  assert.deepEqual(s.counts().i1, { c: 45, e: null, sc: null, sp: 45, sv: 2 });
  const done = ok(s.call("submitZiggisSession", { sessionId: s.session.id, splitVersion: 2 }));
  assert.equal(done.snapshot.rows.find((r) => r.id === "i1").qty, 45);
});
