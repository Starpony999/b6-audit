// Naming Ziggi's storage units. Every person and item here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import { sampleCatalog } from "./ziggis-fixture.js";
import { editChanges } from "../js/ziggis-inventory-app.js";
import * as Z from "../js/ziggis-inventory-math.js";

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
  for (const store of ["SPZ", "WZ"]) ok(call("importZiggisCatalog", { store, catalog: sampleCatalog(store) }));
  const manager = person("manager", { SPZ: "manager" });
  const team = person("team", { SPZ: "team" });
  const sheets = () => Object.fromEntries(Object.keys(h.sheets).sort().map((name) => [name, plain(h.sheets[name]._rows || [])]));
  const otherRows = () => plain(h.sheets.ZiggisInventory._rows).filter((row) => !/^[A-Z]+:unitNames$/.test(String(row[0] || "")));
  return { h, admin, manager, team, call, sheets, otherRows };
}

test("labels show the unit number and its name, or only the number", () => {
  assert.deepEqual(Z.locationArea("1110", { 1: "Back Wall Rack" }), { code: "001", name: "Unit 1 · Back Wall Rack" });
  assert.deepEqual(Z.locationArea("1110", {}), { code: "001", name: "Unit 1" });
  assert.deepEqual(Z.locationArea("1110", { 1: "   " }), { code: "001", name: "Unit 1" });
  assert.deepEqual(Z.locationArea("12110", { 12: "Sample Cooler" }), { code: "012", name: "Unit 12 · Sample Cooler" });
  assert.deepEqual(Z.locationArea("", { 1: "Back Wall Rack" }), { code: "999", name: "No location" });
});

test("a manager saves, renames, and clears names separately for each store", () => {
  const s = setup();
  assert.deepEqual(ok(s.call("getZiggisInventory", { store: "SPZ" })).unitNames, {});
  assert.deepEqual(ok(s.call("saveZiggisUnitName", { store: "SPZ", unit: 1, name: "  Back Wall Rack  " }, s.manager)).unitNames, { 1: "Back Wall Rack" });
  ok(s.call("saveZiggisUnitName", { store: "SPZ", unit: "12", name: "Sample Cooler" }, s.manager));
  ok(s.call("saveZiggisUnitName", { store: "WZ", unit: 1, name: "Sample Front Rack" }));
  assert.deepEqual(ok(s.call("getZiggisInventory", { store: "SPZ" }, s.manager)).unitNames, { 1: "Back Wall Rack", 12: "Sample Cooler" });
  assert.deepEqual(ok(s.call("getZiggisInventory", { store: "WZ" })).unitNames, { 1: "Sample Front Rack" });

  ok(s.call("saveZiggisUnitName", { store: "SPZ", unit: 1, name: "x".repeat(30) }, s.manager));
  assert.equal(ok(s.call("getZiggisInventory", { store: "SPZ" })).unitNames[1], "x".repeat(30));
  ok(s.call("saveZiggisUnitName", { store: "SPZ", unit: 1, name: "   " }, s.manager));
  assert.deepEqual(ok(s.call("getZiggisInventory", { store: "SPZ" })).unitNames, { 12: "Sample Cooler" });

  // Other edits, by new or older screens, leave the names alone.
  ok(s.call("saveZiggisSettings", { store: "SPZ", settings: {} }));
  ok(s.call("saveZiggisItems", { store: "SPZ", changes: [{ id: "d1", location: "1310" }] }, s.manager));
  ok(s.call("saveZiggisFloorOrder", { store: "SPZ", ids: ["i1"], removed: [] }, s.manager));
  ok(s.call("importZiggisCatalog", { store: "SPZ", catalog: sampleCatalog("SPZ") }));
  assert.deepEqual(ok(s.call("getZiggisInventory", { store: "SPZ" })).unitNames, { 12: "Sample Cooler" });
});

test("the same permissions as other Edit actions apply, and bad names are refused", () => {
  const s = setup();
  const before = JSON.stringify(s.h.sheets.ZiggisInventory._rows);
  for (const action of ["saveZiggisUnitName", "saveZiggisItems"]) {
    const body = action === "saveZiggisUnitName" ? { unit: 1, name: "Back Wall Rack" } : { changes: [{ id: "d1", location: "1310" }] };
    assert.equal(s.call(action, Object.assign({ store: "WZ" }, body), s.manager).error, "forbidden");
    assert.equal(s.call(action, Object.assign({ store: "SPZ" }, body), s.team).error, "forbidden");
  }
  assert.equal(s.call("saveZiggisUnitName", { store: "SPZ", unit: 1, name: "Back Wall Rack" }, "").ok, false);
  for (const body of [
    { store: "SPZ", unit: -1, name: "A" },
    { store: "SPZ", unit: 100, name: "A" },
    { store: "SPZ", unit: "FLOOR", name: "A" },
    { store: "SPZ", unit: "__proto__", name: "A" },
    { store: "SPZ", unit: 1, name: "x".repeat(31) },
    { store: "SPZ", unit: 1 },
    { store: "SPZ", unit: 1, name: { text: "A" } },
    { store: "WPR", unit: 1, name: "A" },
  ]) {
    assert.equal(s.call("saveZiggisUnitName", body).error, "bad-request", JSON.stringify(body));
  }
  assert.equal(JSON.stringify(s.h.sheets.ZiggisInventory._rows), before);
});

test("reads never write, and renaming never changes counts, locations, or an older client's count", () => {
  const s = setup();
  const session = ok(s.call("saveZiggisDraft", { store: "SPZ", workflow: "monthly", period: "2026 03" }, s.manager)).session;
  ok(s.call("saveZiggisDraft", { sessionId: session.id, revision: 1, counts: {
    "001|i1": { c: 3, e: 2 }, "998|l1": { c: 4, e: 1, localSplit: true },
  } }, s.manager));
  ok(s.call("saveZiggisFloorOrder", { store: "SPZ", ids: ["i1", "i4"], removed: [] }, s.manager));

  const readAll = () => {
    const before = JSON.stringify(s.sheets());
    const beforeProps = JSON.stringify(s.h.props);
    ok(s.call("getZiggisInventory", { store: "SPZ" }, s.manager));
    ok(s.call("getZiggisInventory", { store: "WZ" }));
    ok(s.call("getZiggisSession", { sessionId: session.id }, s.manager));
    ok(s.call("batch", { reads: [{ action: "getZiggisInventory", store: "SPZ" }] }, s.manager));
    assert.equal(JSON.stringify(s.sheets()), before);
    assert.equal(JSON.stringify(s.h.props), beforeProps);
  };
  // Warm up the read paths once, then check both before and after names exist.
  ok(s.call("getZiggisInventory", { store: "SPZ" }, s.manager));
  readAll();

  const before = s.otherRows();
  const countBefore = plain(ok(s.call("getZiggisSession", { sessionId: session.id }, s.manager)));
  ok(s.call("saveZiggisUnitName", { store: "SPZ", unit: 1, name: "Back Wall Rack" }, s.manager));
  assert.deepEqual(s.otherRows(), before);
  assert.deepEqual(plain(ok(s.call("getZiggisSession", { sessionId: session.id }, s.manager))), countBefore);
  readAll();

  const unchanged = JSON.stringify(s.h.sheets.ZiggisInventory._rows);
  ok(s.call("saveZiggisUnitName", { store: "SPZ", unit: 1, name: " Back Wall Rack " }, s.manager));
  assert.equal(JSON.stringify(s.h.sheets.ZiggisInventory._rows), unchanged, "saving the same name writes nothing");

  // An older cached screen keeps sending the same unit-based keys and merges.
  const old = ok(s.call("saveZiggisDraft", { sessionId: session.id, revision: 1, counts: {
    "001|i4": { c: 6, e: null }, "998|l1": { c: 5, e: null },
  } }, s.manager));
  assert.deepEqual(old.counts.i1, { c: 3, e: 2 });
  assert.deepEqual(old.counts.i4, { c: 6, e: null });
  assert.deepEqual(old.counts.l1, { c: 5, e: 1 });

  const between = s.otherRows();
  ok(s.call("saveZiggisUnitName", { store: "SPZ", unit: 1, name: "" }, s.manager));
  assert.deepEqual(s.otherRows(), between);
  readAll();

  const refused = s.call("batch", { reads: [{ action: "saveZiggisUnitName", store: "SPZ", unit: 1, name: "A" }] });
  assert.equal(refused.results ? refused.results[0].ok : refused.ok, false);
});

test("reading a store with no inventory tab creates nothing", () => {
  const s = setup();
  delete s.h.sheets.ZiggisInventory;
  const before = Object.keys(s.h.sheets).sort();
  const r = ok(s.call("getZiggisInventory", { store: "WZ" }));
  assert.deepEqual(r.unitNames, {});
  assert.deepEqual(Object.keys(s.h.sheets).sort(), before);
});

test("an item with no location moves onto the end of a unit without changing its saved count", () => {
  const s = setup();
  const session = ok(s.call("saveZiggisDraft", { store: "SPZ", workflow: "monthly", period: "2026 03" }, s.manager)).session;
  ok(s.call("saveZiggisDraft", { sessionId: session.id, revision: 1, counts: { "999|i3": { c: 4, e: 1 } } }, s.manager));
  const before = plain(ok(s.call("getZiggisSession", { sessionId: session.id }, s.manager)));
  const inv = ok(s.call("getZiggisInventory", { store: "SPZ" }, s.manager));
  const item = inv.catalog.monthly.find((i) => i.id === "i3");
  assert.equal(Z.locationArea(item.location).code, "999");
  const row = { id: item.id, item, name: item.name, unit: "12", shelf: "0", par: "", usage: "",
    start: { unit: "", shelf: "", par: "", usage: "" } };
  const changes = editChanges([row], item.id, inv.catalog.monthly.filter((i) => i.id !== item.id));
  assert.deepEqual(changes, [{ id: "i3", location: "12110" }]);
  ok(s.call("saveZiggisItems", { store: "SPZ", changes }, s.manager));
  assert.equal(ok(s.call("getZiggisInventory", { store: "SPZ" }, s.manager)).catalog.monthly.find((i) => i.id === "i3").location, "12110");
  assert.deepEqual(plain(ok(s.call("getZiggisSession", { sessionId: session.id }, s.manager))), before);
});
