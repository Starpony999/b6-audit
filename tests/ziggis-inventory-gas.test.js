// Ziggi's Inventory / Order backend. Every item here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import * as Z from "../js/ziggis-inventory-math.js";
import { INVENTORY_STORES, INVENTORY_STORE_TYPES } from "../js/inventory-stores.js";
import { buildXlsx, bytesToBase64 } from "../js/ziggis-inventory-xlsx.js";
import { sampleCatalog } from "./ziggis-fixture.js";

function setup() {
  const h = createHarness();
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const login = (email, password) => h.call({ action: "login", email, password }).token;
  const admin = login("admin@example.com", "correct-horse");
  const person = (name, storeRoles) => {
    const email = name + "@example.com";
    assert.equal(h.call({ action: "addUser", token: admin, name, email, storeRoles, password: "shared-secret", mustChangePassword: false }).ok, true);
    return login(email, "shared-secret");
  };
  const call = (token, action, body) => h.call(Object.assign({ action, token }, body));
  for (const store of ["WZ", "SPZ"]) {
    const r = call(admin, "importZiggisCatalog", { store, catalog: sampleCatalog(store) });
    assert.equal(r.ok, true, r.message);
  }
  const mgr = person("manager", { WZ: "manager" });
  const order = (workflow, counts, orders, token, store) => {
    const who = token || mgr;
    const made = call(who, "saveZiggisDraft", { store: store || "WZ", workflow });
    assert.equal(made.ok, true, made.message);
    const done = call(who, "submitZiggisSession", { sessionId: made.session.id, counts, orders });
    assert.equal(done.ok, true, done.message);
    return done;
  };
  return { h, admin, mgr, person, call, order };
}

test("backend store config and defaults match the page", () => {
  const h = createHarness();
  assert.deepEqual(Object.keys(h.context.INVENTORY_STORES_), Object.keys(INVENTORY_STORES));
  assert.deepEqual(Object.keys(h.context.INVENTORY_STORE_TYPES_), Object.keys(INVENTORY_STORE_TYPES));
  for (const code of Object.keys(INVENTORY_STORES)) assert.equal(h.context.INVENTORY_STORES_[code].type, INVENTORY_STORES[code].type);
  for (const code of ["WZ", "SPZ"]) assert.deepEqual(JSON.parse(JSON.stringify(h.context.zigNormalizeSettings_(code, null))), Z.normalizeZiggisSettings(code));
});

test("access stays at the person's own store", () => {
  const s = setup();
  assert.equal(s.call(s.mgr, "getZiggisInventory", { store: "WZ" }).ok, true);
  assert.equal(s.call(s.mgr, "getZiggisInventory", { store: "SPZ" }).error, "forbidden");
  assert.equal(s.call(s.mgr, "refreshInventory", { store: "SPZ" }).error, "forbidden");
  assert.equal(s.call(s.mgr, "importZiggisCatalog", { store: "WZ", catalog: sampleCatalog() }).error, "forbidden");
  assert.equal(s.call(s.admin, "getZiggisInventory", { store: "WPR" }).error, "bad-request");
  assert.equal(s.call(s.admin, "importZiggisCatalog", { store: "WZ", catalog: sampleCatalog("SPZ") }).error, "bad-request");
  const team = s.person("team", { WZ: "team" });
  assert.equal(s.call(team, "getZiggisInventory", { store: "WZ" }).error, "forbidden");
  const other = s.call(s.admin, "saveZiggisDraft", { store: "SPZ", workflow: "dry" });
  assert.equal(s.call(s.mgr, "getZiggisSession", { sessionId: other.session.id }).error, "forbidden");
  assert.equal(s.h.context.isReadAction_("getZiggisInventory"), true);
});

test("settings save per store and are validated", () => {
  const s = setup();
  const saved = s.call(s.mgr, "saveZiggisSettings", { store: "WZ", settings: { frozenMin: 160, frozenMax: 200, daysToSecondDelivery: 12, bufferPct: 5, holiday: { rundown: "09-20", holiday: "10-10", regular: "12-20", override: "holiday" } } });
  assert.equal(saved.ok, true, saved.message);
  const home = s.call(s.mgr, "getZiggisInventory", { store: "WZ" });
  assert.equal(home.settings.frozenMax, 200);
  assert.equal(home.settings.holiday.override, "holiday");
  assert.equal(s.call(s.admin, "getZiggisInventory", { store: "SPZ" }).settings.frozenMax, 140);
  assert.equal(s.call(s.mgr, "saveZiggisSettings", { store: "WZ", settings: { frozenMin: 300, frozenMax: 100 } }).error, "bad-request");
});

test("dry drafts merge and submit the same numbers as the page", () => {
  const s = setup();
  const made = s.call(s.mgr, "saveZiggisDraft", { store: "WZ", workflow: "dry" });
  const id = made.session.id;
  assert.equal(s.call(s.mgr, "saveZiggisDraft", { store: "WZ", workflow: "dry" }).session.id, id, "one open dry count");
  const r1 = s.call(s.mgr, "saveZiggisDraft", { sessionId: id, revision: 1, counts: { "001|d1": { c: 6, e: null } } });
  assert.equal(r1.session.revision, 2);
  const r2 = s.call(s.mgr, "saveZiggisDraft", { sessionId: id, revision: 1, counts: { "001|d4": { c: 0, e: null } } });
  assert.deepEqual(Object.keys(r2.counts).sort(), ["d1", "d4"]);
  const done = s.call(s.mgr, "submitZiggisSession", { sessionId: id, orders: { d4: 2 } });
  assert.equal(done.ok, true, done.message);
  const settings = Z.normalizeZiggisSettings("WZ");
  const page = Z.dryOrder(Z.dryItems(sampleCatalog(), settings, new Date(s.h.context.B6_TEST_NOW)), { d1: 6, d4: 0 }, { d4: 2 }, settings);
  const want = Object.fromEntries(page.filter((l) => l.orderQty > 0).map((l) => [l.id, l.orderQty]));
  assert.deepEqual(Object.fromEntries(done.snapshot.lines.map((l) => [l.id, l.orderQty])), want);
  assert.equal(done.snapshot.received.d1, 36);
  assert.equal(s.call(s.mgr, "submitZiggisSession", { sessionId: id }).alreadySubmitted, true);
  const home = s.call(s.mgr, "getZiggisInventory", { store: "WZ" });
  assert.equal(home.dryCounts.length, 1);
  assert.equal(home.dryCounts[0].counts.d2, 0, "blank is saved as 0");
});

test("holiday swap is applied on the backend too", () => {
  const s = setup();
  s.h.context.B6_TEST_NOW = "2026-11-01T15:00:00.000Z";
  const admin = s.h.call({ action: "login", email: "admin@example.com", password: "correct-horse" }).token;
  const done = s.order("dry", {}, {}, admin);
  assert.ok("d3" in done.snapshot.counts);
  assert.ok(!("d2" in done.snapshot.counts));
});

test("frozen, milk, and pepsi orders save", () => {
  const s = setup();
  assert.equal(s.call(s.admin, "saveZiggisFeed", { store: "WZ", revel: { days: 28, sold: { f1: 96, f2: 96 } } }).ok, true);
  const frozen = s.order("frozen", { f1: { c: 4, e: null }, f2: { c: 0, e: null } }, { _weeks: 6, "s:f2": 0, f4: 2 });
  const byId = Object.fromEntries(frozen.snapshot.lines.map((l) => [l.id, l.orderQty]));
  assert.deepEqual(byId, { f1: 8, f4: 2 });
  assert.equal(frozen.snapshot.cubicFeet, 4.6);
  const home = s.call(s.mgr, "getZiggisInventory", { store: "WZ" });
  assert.equal(home.lastFrozen.inputs.f1.casesOnHand, 4);
  assert.ok(!("f5" in home.lastFrozen.inputs));
  const spz = s.order("frozen", {}, {}, s.admin, "SPZ");
  assert.ok(!("f3" in spz.snapshot.counts), "no café items at the drive-thru");
  assert.equal(s.order("milk", { m1: { c: 8, e: null } }, {}).snapshot.lines[0].orderQty, 17);
  assert.equal(s.order("pepsi", { p1: { c: 0.5, e: null } }, {}).snapshot.lines[0].orderQty, 2);
});

test("monthly inventory locks totals and feeds next month", () => {
  const s = setup();
  s.call(s.admin, "saveZiggisFeed", { store: "WZ", prices: { l1: 6 } });
  const made = s.call(s.mgr, "saveZiggisDraft", { store: "WZ", workflow: "monthly", period: "2026 03" });
  const counts = { i1: { c: 2, e: 1 }, i2: { c: 10, e: null }, l1: { c: 5, e: null } };
  const done = s.call(s.mgr, "submitZiggisSession", { sessionId: made.session.id, counts });
  const page = Z.monthlySnapshot(sampleCatalog(), counts, "2026 03", { feed: { l1: { price: 6 } } });
  assert.deepEqual(done.snapshot.totals, page.totals);
  const changed = sampleCatalog("WZ");
  changed.monthly[0].price = 99;
  s.call(s.admin, "importZiggisCatalog", { store: "WZ", catalog: changed });
  const again = s.call(s.mgr, "getZiggisSession", { sessionId: made.session.id });
  assert.equal(again.snapshot.rows.find((r) => r.id === "i1").price, 5);
  const home = s.call(s.mgr, "getZiggisInventory", { store: "WZ" });
  assert.equal(Z.lastMonthTotals(home.monthlyHistory, "2026 04").period, "2026 03");
  assert.equal(s.call(s.mgr, "saveZiggisDraft", { store: "WZ", workflow: "monthly" }).session.period, "2026 04");
});

test("monthly email needs confirmation and configured recipients", () => {
  const s = setup();
  const done = s.order("monthly", {}, {});
  const xlsx = bytesToBase64(buildXlsx("2026 04", [["a", 1]]));
  const before = s.h.emails.length;
  assert.equal(s.call(s.mgr, "emailZiggisMonthly", { sessionId: done.session.id, xlsx }).error, "confirm-needed");
  assert.equal(s.call(s.mgr, "emailZiggisMonthly", { sessionId: done.session.id, xlsx, confirmed: true }).error, "not-configured");
  assert.equal(s.h.emails.length, before);
  s.h.props.ZIGGIS_MONTHLY_EMAIL_TO = "office@example.com";
  const sent = s.call(s.mgr, "emailZiggisMonthly", { sessionId: done.session.id, xlsx, confirmed: true });
  assert.equal(sent.ok, true, sent.message);
  const mail = s.h.emails[s.h.emails.length - 1];
  assert.equal(mail.to, "office@example.com");
  assert.equal(mail.attachments[0].name, "WZ-Monthly-Inventory-2026-04.xlsx");
});

test("portal submission reports not connected until Phase 2", () => {
  const s = setup();
  for (const w of ["dry", "frozen", "milk", "pepsi"]) {
    const done = s.order(w, {}, {});
    assert.equal(s.call(s.mgr, "submitZiggisPortal", { sessionId: done.session.id }).status, "not-connected", w);
  }
  s.h.context.zigPortalAdapter_ = () => ({ send: () => ({ status: "pending", ref: "r1" }), status: () => ({ status: "confirmed", confirmation: "ok" }) });
  const done = s.order("milk", {}, {});
  assert.equal(s.call(s.mgr, "submitZiggisPortal", { sessionId: done.session.id }).status, "pending");
  assert.equal(s.call(s.mgr, "submitZiggisPortal", { sessionId: done.session.id }).status, "confirmed");
});

test("location edits follow the item into the monthly list", () => {
  const s = setup();
  const r = s.call(s.mgr, "saveZiggisItems", { store: "WZ", changes: [{ id: "d1", location: "2210", par: 10 }] });
  assert.equal(r.ok, true, r.message);
  assert.equal(r.catalog.monthly[0].location, "2210");
  assert.equal(r.catalog.dry[0].par, 10);
  assert.equal(s.call(s.mgr, "saveZiggisItems", { store: "WZ", changes: [{ id: "d1", location: "abc" }] }).error, "bad-request");
});

test("Load now refreshes and stamps both Pizza Ranch and Ziggi's", () => {
  const s = setup();
  s.call(s.admin, "importInventoryCatalog", { store: "WPR", items: [{ area: "001", areaName: "Sample", itemNo: "00100001", description: "Sample", packSize: "1 / 1", price: 1, par: "1 cs" }] });
  const first = s.call(s.admin, "getInventoryHome", { store: "WPR" });
  assert.equal(first.loadedAt, "2026-04-01T15:00:00.000Z");
  s.h.context.B6_TEST_NOW = "2026-04-01T15:30:00.000Z";
  assert.equal(s.call(s.admin, "getInventoryHome", { store: "WPR" }).loadedAt, first.loadedAt, "a normal open keeps the stamp");
  const ranch = s.call(s.admin, "refreshInventory", { store: "WPR" });
  assert.equal(ranch.loadedAt, "2026-04-01T15:30:00.000Z");
  assert.equal(ranch.itemCount, 1);

  const guide = [["Product ID", "NumUnits"], [], [], [9001, 0, "Syrup", "", "Sample Syrup", "", 12, 8, 2], [9009, 0, "Tea", "", "Sample Tea", "", 6, 3, 1], ["REMOVE", 0, "Tea", "", "Gone", "", 1]];
  const master = [[], [], [], [], [], [], ["", "", "B", "Syrup", "", "Sample Syrup", "", "", "Each", 7]];
  s.h.addExternalBook("sample-book", { "Gold Seal Order & Par Sheet": guide, "DT Inventory Master": master, Locations: [["Item", "Location#"], ["Sample Tea", 3210]] });
  s.h.props.ZIGGIS_SOURCE_SHEET_WZ = "sample-book";
  s.call(s.mgr, "saveZiggisItems", { store: "WZ", changes: [{ id: "d1", par: 20 }] });
  const zig = s.call(s.mgr, "refreshInventory", { store: "WZ" });
  assert.equal(zig.ok, true, zig.message);
  assert.equal(zig.loadedAt, "2026-04-01T15:30:00.000Z");
  assert.deepEqual(zig.catalog.dry.map((i) => i.id), ["d1", "d9009"]);
  assert.equal(zig.catalog.dry[0].par, 20, "app edits are kept");
  assert.equal(zig.catalog.dry[0].price, 7);
  assert.equal(zig.catalog.dry[1].location, "3210");
  assert.equal(zig.catalog.monthly[0].id, "i1");
  assert.equal(zig.catalog.frozen.length, 5);
});

test("scheduled pre-load refreshes only the stores due that hour", () => {
  const s = setup();
  // 2026-04-01 is a Wednesday, 10:00 CT.
  s.call(s.mgr, "saveZiggisSettings", { store: "WZ", settings: { preload: { days: [3], hour: 10 } } });
  s.h.props.INVENTORY_PRELOAD_SCHEDULE = JSON.stringify({ WPR: { days: [3], hour: 10 }, CPR: { days: [4], hour: 10 } });
  assert.deepEqual(Array.from(s.h.context.inventoryPreloadTick().refreshed).sort(), ["WPR", "WZ"]);
  assert.match(s.h.context.installInventoryPreloadTrigger(), /installed/);
});
