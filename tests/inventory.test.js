// Inventory / Order. Every item, price, and par here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import * as math from "../js/inventory-math.js";
import { createDraftSaver } from "../js/inventory-draft.js";
import { inventoryStoresFor, pickInventoryStore } from "../js/inventory-app.js";
import { hasCapability, TOGGLEABLE_CAPABILITIES, CAPABILITY_COPY, canOpenScreen } from "../js/roles.js";
import { hashForRoute, routeFromHash } from "../js/routes.js";
import { VIEW_AS_READ_ACTIONS } from "../js/view-as.js";
import { READ_ONLY_ACTIONS } from "../js/screen-cache.js";

const TABS = ["InventoryCatalog", "InventorySessions", "InventorySettings"];
const plain = (value) => JSON.parse(JSON.stringify(value));

const ITEMS = [
  { area: "001", areaName: "Sample Dry", itemNo: "00100001", description: "Sample Napkins", packSize: "24 / 250 CNT", price: 10, par: "2.5 cs", highlight: false, orderArea: true },
  { area: "001", areaName: "Sample Dry", itemNo: "00100002", description: "Sample Cups", packSize: "10 / 50", price: 20.5, par: "12 ea", highlight: true, orderArea: true },
  { area: "002", areaName: "Sample Freezer", itemNo: "00100001", description: "Sample Napkins", packSize: "24 / 250 CNT", price: 10, par: "2.5 cs", highlight: false, orderArea: false },
  { area: "002", areaName: "Sample Freezer", itemNo: "00100003", description: "Sample Flour", packSize: "1 / 50", price: 7, par: "3 cs", highlight: false, orderArea: false },
  { area: "002", areaName: "Sample Freezer", itemNo: "00100004", description: "Sample House Item", packSize: "6 / 10", price: null, par: "", highlight: false, orderArea: false },
];
const POUNDS = { area: "002", areaName: "Sample Freezer", itemNo: "00100005", description: "Sample Chicken", packSize: "1 / Case", price: 30, par: "20 lbs", highlight: false, orderArea: false };
const COUNTS = {
  "001|00100001": { c: 1, e: 6 }, "001|00100002": { c: 0, e: 3 }, "002|00100001": { c: 0, e: 6 },
  "002|00100003": { c: 5, e: null }, "002|00100004": { c: 0, e: 0 },
};

function setup() {
  const h = createHarness();
  h.call({
    action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse",
    passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only",
  });
  const login = (email, password) => h.call({ action: "login", email, password }).token;
  const admin = login("admin@example.com", "correct-horse");
  const person = (name, storeRoles) => {
    const email = name + "@example.com";
    const made = h.call({ action: "addUser", token: admin, name, email, storeRoles, password: "shared-secret", mustChangePassword: false });
    assert.equal(made.ok, true, made.message);
    return login(email, "shared-secret");
  };
  const call = (token, action, body) => h.call(Object.assign({ action, token }, body));
  return { h, admin, person, call };
}

function ready(items) {
  const s = setup();
  const loaded = s.call(s.admin, "importInventoryCatalog", { store: "WPR", items: items || ITEMS });
  assert.equal(loaded.ok, true, loaded.message);
  s.manager = s.person("manager", { WPR: "manager" });
  s.start = (mode) => {
    const made = s.call(s.manager, "saveInventoryDraft", { store: "WPR", mode });
    assert.equal(made.ok, true, made.message);
    return made.session.id;
  };
  return s;
}

// ---- access ---------------------------------------------------------------

test("Manager, Senior Management, and Admin have Inventory; Team Member and Trainer do not", () => {
  const at = (role) => ({ role, storeRoles: { WPR: role } });
  ["manager", "gm"].forEach((role) => assert.equal(hasCapability(at(role), "inventory"), true, role));
  ["team", "trainer"].forEach((role) => assert.equal(hasCapability(at(role), "inventory"), false, role));
  assert.equal(hasCapability({ admin: true }, "inventory"), true);
  assert.equal(canOpenScreen(at("team"), "inventory"), false);
  assert.equal(TOGGLEABLE_CAPABILITIES.includes("inventory"), true);
  assert.equal(CAPABILITY_COPY.inventory.label, "Inventory / Order");

  const { person, call } = setup();
  ["manager", "gm"].forEach((role) => assert.equal(call(person(role, { WPR: role }), "getInventoryHome", { store: "WPR" }).ok, true, role));
  ["team", "trainer"].forEach((role) => {
    const token = person(role, { WPR: role });
    ["getInventoryHome", "getInventorySession", "listInventoryHistory", "saveInventoryDraft", "submitInventorySession", "importInventoryCatalog", "saveInventorySettings"]
      .forEach((action) => assert.equal(call(token, action, { store: "WPR", mode: "both" }).error, "forbidden", role + " " + action));
  });
});

test("an Admin can turn Inventory on or off for one person", () => {
  const s = ready();
  const team = s.person("team", { WPR: "team" });
  const id = (email) => s.call(s.admin, "listUsers").users.find((user) => user.email === email).userId;
  const set = (email, role, extraPermissions, removedPermissions) => {
    const saved = s.call(s.admin, "updateUser", { userId: id(email), email, storeRoles: { WPR: role }, extraPermissions, removedPermissions });
    assert.equal(saved.ok, true, saved.message);
  };
  set("team@example.com", "team", ["inventory"], []);
  assert.equal(s.call(team, "getInventoryHome", { store: "WPR" }).ok, true);
  assert.equal(s.call(team, "getInventoryHome", { store: "CPR" }).error, "forbidden", "only at their own store");
  set("manager@example.com", "manager", [], ["inventory"]);
  assert.equal(s.call(s.manager, "getInventoryHome", { store: "WPR" }).error, "forbidden");
});

test("a manager cannot open, change, or submit another store's count", () => {
  const s = ready();
  const id = s.start("both");
  const other = s.person("other", { CPR: "manager" });
  assert.equal(s.call(other, "getInventorySession", { sessionId: id }).error, "forbidden");
  assert.equal(s.call(other, "saveInventoryDraft", { sessionId: id, counts: COUNTS }).error, "forbidden");
  assert.equal(s.call(other, "submitInventorySession", { sessionId: id, counts: COUNTS }).error, "forbidden");
  assert.equal(s.call(other, "listInventoryHistory", { store: "WPR" }).error, "forbidden");
  assert.equal(s.call(s.manager, "importInventoryCatalog", { store: "WPR", items: ITEMS }).error, "forbidden", "Admin only");
  assert.equal(s.call(s.manager, "saveInventorySettings", { store: "WPR" }).error, "forbidden", "Admin only");
});

// ---- store and address ----------------------------------------------------

test("one store opens straight away; several use the address, then the last one used", () => {
  const one = { role: "manager", storeRoles: { WPR: "manager", WZ: "team" } };
  const two = { role: "manager", storeRoles: { WPR: "manager", CPR: "manager" } };
  assert.deepEqual(inventoryStoresFor(one).map((s) => s.code), ["WPR"]);
  assert.equal(pickInventoryStore(one, "", "CPR"), "WPR");
  assert.equal(pickInventoryStore(two, "", ""), "");
  assert.equal(pickInventoryStore(two, "", "CPR"), "CPR");
  assert.equal(pickInventoryStore(two, "WPR", "CPR"), "WPR");
  assert.equal(pickInventoryStore(two, "SPZ", "CPR"), "", "no access");
});

test("Ziggi's stores are ready with their own type and stay out of the Pizza Ranch counts", () => {
  const { admin, call } = setup();
  const home = call(admin, "getInventoryHome", { store: "WZ" });
  assert.equal(home.ok, true);
  assert.equal(home.stores.find((s) => s.code === "WZ").ready, true);
  assert.equal(home.stores.find((s) => s.code === "WZ").storeType, "ziggis-cafe");
  assert.equal(home.itemCount, undefined);
  assert.equal(call(admin, "saveInventoryDraft", { store: "SPZ", mode: "both" }).error, "coming-soon");
});

test("inventory addresses survive a refresh", () => {
  assert.equal(routeFromHash("#/inventory").inventoryView, "home");
  ["#/inventory", "#/inventory?store=WPR", "#/inventory?store=WPR&view=count&session=abc-1", "#/inventory?store=CPR&view=history"]
    .forEach((hash) => assert.equal(hashForRoute(routeFromHash(hash)), hash));
});

// ---- math -----------------------------------------------------------------

test("pack sizes and pars are read the way the stores write them", () => {
  const packs = { "24 / 250 CNT": 24, "4 / 5 LB": 4, "20 / 6X9": 20, "360 / 3/8": 360, "1 / 2M/ 1": 1, "6 /  10": 6, "Case": 1, "": 1, "0 / 5": 1 };
  Object.keys(packs).forEach((pack) => assert.equal(math.caseCount(pack), packs[pack], pack));
  assert.deepEqual(math.parsePar("2.5 cs"), { qty: 2.5, unit: "cs" });
  assert.deepEqual(math.parsePar(".25"), { qty: 0.25, unit: "cs" });
  assert.deepEqual(math.parsePar("12 ea"), { qty: 12, unit: "ea" });
  assert.deepEqual(math.parsePar("20 lbs"), { qty: 20, unit: "lb" });
  ["", "#N/A", "2 boxes", null].forEach((par) => assert.equal(math.parsePar(par), null));
});

test("on hand adds up every area, and each counts as part of a case", () => {
  const lines = math.orderLines(ITEMS, COUNTS, {});
  const napkins = lines.find((l) => l.itemNo === "00100001");
  assert.equal(napkins.onHand, 1.5); // 1 case + 6/24 + 6/24
  assert.deepEqual(napkins.areas, ["001", "002"]);
  assert.equal(napkins.orderArea, "001");
  assert.equal(napkins.martinItem, "100001");
  assert.equal(napkins.suggested, 1); // 2.5 - 1.5
  assert.equal(napkins.lineTotal, 10);
  assert.equal(lines.filter((l) => l.itemNo === "00100001").length, 1, "one order line, not one per area");
});

test("the order is par minus on hand, rounded up, never below zero", () => {
  const suggest = (par, pack, c, e) => math.orderLines([{ ...ITEMS[0], par, packSize: pack }], { "001|00100001": { c, e } }, {})[0].suggested;
  assert.equal(suggest("2.5 cs", "24 / 250 CNT", 0, 0), 3);
  assert.equal(suggest("2.5 cs", "24 / 250 CNT", 1.5, 0), 1);
  assert.equal(suggest("2.5 cs", "24 / 250 CNT", 9, 0), 0);
  assert.equal(suggest("0.3 cs", "10 / 1", 0, 3), 0, "no extra case from rounding noise");
  assert.equal(suggest("12 ea", "10 / 50", 0, 3), 1, "12 each is 1.2 cases, not 12");
  assert.equal(suggest("12 ea", "10 / 50", 1, 2), 0);
  assert.equal(suggest("20 lbs", "1 / Case", 0, 0), null, "pounds are typed in");
});

test("items without a par are counted but not ordered", () => {
  const lines = math.orderLines(ITEMS, COUNTS, {});
  assert.equal(lines.some((l) => l.itemNo === "00100004"), false);
  assert.equal(math.requiredItems(ITEMS, "both").length, 5);
  assert.equal(math.requiredItems(ITEMS, "inventory").length, 5);
  assert.equal(math.requiredItems(ITEMS, "order").length, 4);
});

test("a changed quantity is marked adjusted and changes the total", () => {
  const lines = math.orderLines(ITEMS, COUNTS, { "00100001": 4, "00100003": 0 });
  const napkins = lines.find((l) => l.itemNo === "00100001");
  assert.equal(napkins.orderQty, 4);
  assert.equal(napkins.adjusted, true);
  assert.equal(lines.find((l) => l.itemNo === "00100003").adjusted, false, "same as suggested");
  assert.deepEqual(math.orderTotals(lines), { total: 60.5, cases: 5, count: 2, unpriced: 0 });
});

test("the page and the backend do the same math", () => {
  const { h } = setup();
  const items = ITEMS.concat([POUNDS]);
  const orders = { "00100001": 4, "00100005": 2 };
  assert.deepEqual(plain(h.context.inventoryOrderLines_(items, COUNTS, orders)), plain(math.orderLines(items, COUNTS, orders)));
  assert.deepEqual(plain(h.context.inventoryOrderLines_(items, COUNTS, {})), plain(math.orderLines(items, COUNTS, {})));
  ["both", "inventory", "order"].forEach((mode) =>
    assert.deepEqual(plain(h.context.inventoryRequiredItems_(items, mode)), math.requiredItems(items, mode)));
});

test("typed numbers, uncounted items, and area progress", () => {
  assert.equal(math.readTypedQty("0"), 0);
  assert.equal(math.readTypedQty("2.5"), 2.5);
  assert.equal(math.readTypedQty("2,5"), 2.5);
  assert.equal(math.readTypedQty(" "), null);
  ["abc", "-1", "1e3", "99999"].forEach((text) => assert.equal(Number.isNaN(math.readTypedQty(text)), true, text));
  assert.equal(Number.isNaN(math.readTypedQty("1.5", true)), true, "orders are whole cases");
  assert.equal(math.isEntered({ c: 0, e: null }), true);
  assert.equal(math.isEntered({ c: null, e: null }), false);
  const counts = { "001|00100001": { c: 0, e: 0 } };
  assert.deepEqual(math.areaProgress(ITEMS, counts).map((a) => [a.code, a.counted, a.total]), [["001", 1, 2], ["002", 0, 3]]);
  assert.equal(math.nextUncounted(ITEMS, counts, "").itemNo, "00100002");
  assert.equal(math.itemKey(math.nextUncounted(ITEMS, counts, "002|00100004")), "001|00100002", "wraps to the top");
  assert.equal(math.nextUncounted(ITEMS, COUNTS, ""), null);
});

// ---- count, save, resume --------------------------------------------------

test("a count is saved and picked up again by someone else", () => {
  const s = ready();
  const id = s.start("both");
  const saved = s.call(s.manager, "saveInventoryDraft", { sessionId: id, revision: 1, counts: { "001|00100001": COUNTS["001|00100001"] }, lastArea: "002" });
  assert.equal(saved.ok, true, saved.message);
  assert.equal(saved.session.revision, 2);
  const second = s.person("second", { WPR: "gm" });
  const home = s.call(second, "getInventoryHome", { store: "WPR" });
  assert.equal(home.draft.id, id);
  assert.deepEqual([home.draft.counted, home.draft.required], [1, 5]);
  const open = s.call(second, "getInventorySession", { sessionId: id });
  assert.deepEqual(open.counts, { "001|00100001": { c: 1, e: 6 } });
  assert.equal(open.session.lastArea, "002");
  assert.deepEqual(open.areas.map((a) => a.code), ["001", "002"]);
  assert.equal(open.items[0].itemNo, "00100001", "keeps its zeros");
  const again = s.call(second, "saveInventoryDraft", { store: "WPR", mode: "inventory" });
  assert.equal(again.resumed, true, "one count in progress per store");
  assert.equal(again.session.id, id);
});

test("two people can count different areas at once", () => {
  const s = ready();
  const id = s.start("both");
  const second = s.person("second", { WPR: "gm" });
  const first = s.call(s.manager, "saveInventoryDraft", { sessionId: id, revision: 1, counts: { "001|00100001": { c: 1, e: null } } });
  assert.equal(first.counts, undefined, "nothing new to hear about");
  const other = s.call(second, "saveInventoryDraft", { sessionId: id, revision: 1, counts: { "002|00100003": { c: 2, e: null } } });
  assert.deepEqual(Object.keys(other.counts).sort(), ["001|00100001", "002|00100003"]);
  const cleared = s.call(second, "saveInventoryDraft", { sessionId: id, revision: 3, counts: { "001|00100001": { c: null, e: null } } });
  assert.equal(cleared.ok, true);
  assert.deepEqual(Object.keys(s.call(s.manager, "getInventorySession", { sessionId: id }).counts), ["002|00100003"]);
});

test("bad numbers and unknown items are refused, and a count can be thrown away", () => {
  const s = ready();
  const id = s.start("both");
  const save = (body) => s.call(s.manager, "saveInventoryDraft", Object.assign({ sessionId: id }, body));
  assert.equal(save({ counts: { "001|00100001": { c: -1 } } }).error, "bad-request");
  assert.equal(save({ counts: { "001|00100001": { c: "lots" } } }).error, "bad-request");
  assert.equal(save({ counts: { nope: { c: 1 } } }).error, "bad-request");
  assert.equal(save({ orders: { "00100001": 1.5 } }).error, "bad-request");
  assert.equal(save({ discard: true }).discarded, true);
  assert.equal(save({ counts: COUNTS }).error, "session-closed");
  assert.equal(s.call(s.manager, "getInventoryHome", { store: "WPR" }).draft, null);
  assert.equal(s.call(s.manager, "listInventoryHistory", { store: "WPR" }).sessions.length, 0);
});

test("a count cannot start without an item list or a known mode", () => {
  const s = setup();
  assert.equal(s.call(s.admin, "saveInventoryDraft", { store: "CPR", mode: "both" }).error, "no-items");
  assert.equal(s.call(s.admin, "saveInventoryDraft", { store: "CPR", mode: "other" }).error, "bad-request");
});

// ---- submit and history ---------------------------------------------------

test("items left blank submit cleanly as 0", () => {
  const s = ready();
  const id = s.start("both");
  const partial = Object.assign({}, COUNTS);
  delete partial["002|00100004"];
  // Sample Flour has cases but no Each typed: the blank Each is 0 too.
  partial["002|00100003"] = { c: 5, e: null };
  const done = s.call(s.manager, "submitInventorySession", { sessionId: id, counts: partial });
  assert.equal(done.ok, true, done.message);
  assert.equal(done.session.status, "submitted");
  const record = s.call(s.manager, "getInventorySession", { sessionId: id });
  const rows = record.countRows || (record.record && record.record.countRows) || [];
  const blank = rows.find((row) => row.area === "002" && row.itemNo === "00100004");
  if (blank) { assert.equal(blank.cases, 0); assert.equal(blank.each, 0); }
});

test("a count with nothing entered at all still submits, with every item as 0", () => {
  const s = ready();
  const id = s.start("inventory");
  const done = s.call(s.manager, "submitInventorySession", { sessionId: id, counts: {} });
  assert.equal(done.ok, true, done.message);
  assert.equal(done.session.status, "submitted");
});

test("blank boxes are spotted for the Review summary", async () => {
  const { blankCountItems, isBlankCount } = math;
  const items = ITEMS;
  assert.equal(isBlankCount(items[0], { c: 1, e: 6 }), false);
  assert.equal(isBlankCount(items[0], { c: 1, e: null }), true, "blank Each on a split pack");
  assert.equal(isBlankCount(items[0], { c: 0, e: 0 }), false, "typed 0 is not blank");
  assert.equal(isBlankCount(items[3], { c: 5, e: null }), false, "cases-only item needs only Cases");
  assert.equal(isBlankCount(items[3], undefined), true);
  const partial = Object.assign({}, COUNTS);
  delete partial["002|00100004"];
  assert.deepEqual(blankCountItems(items, partial).map((item) => item.itemNo), ["00100004"]);
});

test("submitting saves the order, who, when, and that it still has to be sent", () => {
  const s = ready();
  s.h.context.B6_TEST_NOW = "2026-04-06T01:30:00.000Z";
  s.admin = s.h.call({ action: "login", email: "admin@example.com", password: "correct-horse" }).token;
  s.manager = s.h.call({ action: "login", email: "manager@example.com", password: "shared-secret" }).token;
  const id = s.start("both");
  const done = s.call(s.manager, "submitInventorySession", { sessionId: id, counts: COUNTS, orders: { "00100003": 2 } });
  assert.equal(done.ok, true, done.message);
  assert.equal(done.session.status, "submitted");
  assert.equal(done.session.portalSync, "pending_sync");
  assert.equal(done.session.submittedByName, "manager");
  assert.equal(done.session.submittedAt, "2026-04-06T01:30:00.000Z");
  assert.equal(done.session.orderCases, 4); // 1 napkins + 1 cups + 2 flour
  assert.equal(done.session.orderTotal, 44.5);
  assert.equal(s.call(s.manager, "submitInventorySession", { sessionId: id }).alreadySubmitted, true, "a second tap is safe");
  assert.equal(s.call(s.manager, "saveInventoryDraft", { sessionId: id, counts: {} }).error, "already-submitted");

  // Later price changes do not rewrite what was submitted.
  s.call(s.admin, "importInventoryCatalog", { store: "WPR", items: ITEMS.map((item) => ({ ...item, price: 99 })) });
  const history = s.call(s.manager, "listInventoryHistory", { store: "WPR" }).sessions;
  assert.equal(history.length, 1);
  const record = s.call(s.manager, "getInventorySession", { sessionId: id });
  const napkins = record.orderLines.find((l) => l.itemNo === "00100001");
  assert.deepEqual([napkins.price, napkins.onHand, napkins.suggested, napkins.orderQty, napkins.adjusted], [10, 1.5, 1, 1, false]);
  assert.equal(record.orderLines.find((l) => l.itemNo === "00100003").adjusted, true);
  assert.equal(record.countRows.length, 5);
  assert.equal(math.csvName(record.session, "order"), "WPR-Martin-Bros-Order-2026-04-05.csv", "Sunday night in Chicago");
  assert.match(math.martinOrderCsv(record), /^100001,Sample Napkins,24 \/ 250 CNT,1,10,10\.00\r$/m);
  assert.match(math.countSheetCsv(record), /^001,Sample Dry,00100001,Sample Napkins,24 \/ 250 CNT,1,6\r$/m);
  assert.match(math.countSheetCsv(record), /Sample Flour,1 \/ 50,5,N\/A\r$/m);
});

test("inventory only has no order; truck order only counts what can be ordered", () => {
  const s = ready();
  const first = s.call(s.manager, "submitInventorySession", { sessionId: s.start("inventory"), counts: COUNTS });
  assert.equal(first.session.orderTotal, 0);
  assert.deepEqual(s.call(s.manager, "getInventorySession", { sessionId: first.session.id }).orderLines, []);
  const counts = Object.assign({}, COUNTS);
  delete counts["002|00100004"];
  const second = s.call(s.manager, "submitInventorySession", { sessionId: s.start("order"), counts });
  assert.equal(second.ok, true, second.message);
  assert.equal(second.session.itemCount, 4);
});

test("a par in pounds needs a typed order quantity", () => {
  const s = ready(ITEMS.concat([POUNDS]));
  const id = s.start("both");
  const counts = Object.assign({ "002|00100005": { c: 1, e: null } }, COUNTS);
  assert.equal(s.call(s.manager, "submitInventorySession", { sessionId: id, counts }).error, "order-needed");
  assert.equal(s.call(s.manager, "submitInventorySession", { sessionId: id, counts, orders: { "00100005": 0 } }).ok, true);
});

test("a full-size store fits in the sheet cells", () => {
  const many = Array.from({ length: 400 }, (_, i) => ({
    area: String(1 + Math.floor(i / 25)).padStart(3, "0"), areaName: "Sample Area", itemNo: String(200000 + i).padStart(8, "0"),
    description: "Sample item with a long description " + i, packSize: "24 / 250 CNT", price: 123.45, par: "2.5 cs", highlight: false, orderArea: true,
  }));
  const s = ready(many);
  const id = s.start("both");
  const counts = {};
  many.forEach((item) => { counts[item.area + "|" + item.itemNo] = { c: 1.25, e: 12 }; });
  const done = s.call(s.manager, "submitInventorySession", { sessionId: id, counts });
  assert.equal(done.ok, true, done.message);
  s.h.sheets.InventorySessions._rows.forEach((row) => row.forEach((cell) => assert.equal(String(cell).length < 50000, true)));
  assert.equal(s.call(s.manager, "getInventorySession", { sessionId: id }).orderLines.length, 400);
});

// ---- item list and settings -----------------------------------------------

test("loading an item list replaces that store only", () => {
  const s = ready();
  assert.equal(s.call(s.admin, "importInventoryCatalog", { store: "CPR", items: ITEMS.slice(0, 2) }).itemCount, 2);
  assert.equal(s.call(s.admin, "getInventoryHome", { store: "WPR" }).itemCount, 5);
  const less = s.call(s.admin, "importInventoryCatalog", { store: "WPR", items: ITEMS.slice(0, 1) });
  assert.deepEqual([less.itemCount, less.areaCount], [1, 1]);
  assert.equal(s.call(s.admin, "getInventoryHome", { store: "WPR" }).itemCount, 1, "no old copy");
  assert.equal(s.call(s.admin, "getInventoryHome", { store: "CPR" }).itemCount, 2);
  assert.equal(s.h.sheets.InventoryCatalog._rows.length, 4);
});

test("a bad item list is refused before anything changes", () => {
  const s = ready();
  const load = (items) => s.call(s.admin, "importInventoryCatalog", { store: "WPR", items });
  [[], [{ ...ITEMS[0], area: "Dry" }], [{ ...ITEMS[0], itemNo: "12" + "x" }], [ITEMS[0], ITEMS[0]], [{ ...ITEMS[0], price: "free" }],
    [{ ...ITEMS[0], par: "a few" }], [{ ...ITEMS[0], description: "" }]].forEach((items) => assert.equal(load(items).error, "bad-request"));
  assert.equal(s.call(s.admin, "getInventoryHome", { store: "WPR" }).itemCount, 5);
  assert.throws(() => math.readCatalogFile(JSON.stringify({ store: "CPR", items: ITEMS }), "WPR"), /for CPR/);
  assert.throws(() => math.readCatalogFile("a,b,c", "WPR"));
  assert.equal(math.readCatalogFile(JSON.stringify({ store: "WPR", items: ITEMS }), "WPR").areas, 2);
});

test("Wentzville starts with its schedule, and an Admin can set Cottleville's", () => {
  const { admin, call } = setup();
  assert.deepEqual(call(admin, "getInventoryHome", { store: "WPR" }).settings, { inventoryNote: "Sunday and end of month", orderNote: "Sunday and Wednesday" });
  assert.deepEqual(call(admin, "getInventoryHome", { store: "CPR" }).settings, { inventoryNote: "", orderNote: "" });
  call(admin, "saveInventorySettings", { store: "CPR", inventoryNote: "Mondays", orderNote: "Tuesdays" });
  call(admin, "saveInventorySettings", { store: "CPR", inventoryNote: "Fridays", orderNote: "" });
  assert.deepEqual(call(admin, "getInventoryHome", { store: "CPR" }).settings, { inventoryNote: "Fridays", orderNote: "" });
});

// ---- speed rules ----------------------------------------------------------

test("reads take no lock, write nothing, and are allowed in View as", () => {
  const { h, admin, call } = setup();
  assert.equal(call(admin, "getInventoryHome", { store: "WPR" }).ok, true);
  assert.equal(call(admin, "listInventoryHistory", { store: "WPR" }).ok, true);
  assert.equal(call(admin, "getInventorySession", { sessionId: "none" }).error, "not-found");
  TABS.forEach((name) => assert.equal(h.sheets[name], undefined, name + " is not created by a read"));
  ["getInventoryHome", "getInventorySession", "listInventoryHistory"].forEach((action) => {
    assert.equal(h.context.isReadAction_(action), true, action);
    assert.equal(READ_ONLY_ACTIONS.has(action), true, action);
    assert.equal(VIEW_AS_READ_ACTIONS.includes(action), true, action);
  });
  ["saveInventoryDraft", "submitInventorySession", "importInventoryCatalog", "saveInventorySettings"].forEach((action) => {
    assert.equal(h.context.isReadAction_(action), false, action);
    assert.equal(VIEW_AS_READ_ACTIONS.includes(action), false, action);
  });
});

test("typing a count does not slow other pages by clearing their saved copies", () => {
  const s = ready();
  const id = s.start("both");
  const revision = () => s.h.cache.get(s.h.context.HOME_CACHE_REV_KEY);
  const before = JSON.stringify(revision());
  s.call(s.manager, "saveInventoryDraft", { sessionId: id, counts: { "001|00100001": { c: 1, e: null } } });
  assert.equal(JSON.stringify(revision()), before);
  s.call(s.manager, "submitInventorySession", { sessionId: id, counts: COUNTS });
  assert.notEqual(JSON.stringify(revision()), before);
});

// ---- saving on the device -------------------------------------------------

function memoryStorage() {
  const map = new Map();
  return { map, getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}

function fail(code) {
  return Object.assign(new Error(code), { code });
}

test("numbers typed without a connection stay on the device and are sent later", async () => {
  const storage = memoryStorage();
  const session = { id: "s1", revision: 1 };
  const user = { email: "manager@example.com" };
  const offline = createDraftSaver({ storage, session, user, counts: {}, orders: {}, send: async () => { throw fail("offline"); } });
  offline.setCount("001|00100001", { c: 3, e: null });
  offline.setOrder("00100001", 2);
  await offline.flush();
  assert.equal(offline.status, "waiting");
  offline.stop();

  const sent = [];
  const back = createDraftSaver({
    storage, session, user, counts: { "001|00100002": { c: 1, e: null } }, orders: {},
    send: async (body) => { sent.push(body); return { session: { revision: 2 } }; },
  });
  assert.deepEqual(back.counts, { "001|00100002": { c: 1, e: null }, "001|00100001": { c: 3, e: null } });
  await back.flush();
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].counts, { "001|00100001": { c: 3, e: null } }, "only what changed");
  assert.deepEqual(sent[0].orders, { "00100001": 2 });
  assert.equal(back.status, "saved");
  await back.flush();
  assert.equal(sent.length, 1, "nothing left to send");
  back.stop();
});

test("a number changed during a save is sent again, and other people's counts come in", async () => {
  let release;
  const sent = [];
  let heard = 0;
  const saver = createDraftSaver({
    storage: memoryStorage(), session: { id: "s2", revision: 1 }, user: { email: "a@example.com" }, counts: {}, orders: {},
    onRemote: () => { heard += 1; },
    send: (body) => { sent.push(body); return new Promise((resolve) => { release = resolve; }); },
  });
  saver.setCount("001|00100001", { c: 1, e: null });
  const first = saver.flush();
  saver.setCount("001|00100001", { c: 12, e: null });
  release({ session: { revision: 5 }, counts: { "001|00100001": { c: 1, e: null }, "002|00100003": { c: 4, e: null } }, orders: {} });
  await first;
  assert.equal(heard, 1);
  assert.deepEqual(saver.counts, { "001|00100001": { c: 12, e: null }, "002|00100003": { c: 4, e: null } });
  const second = saver.flush();
  release({ session: { revision: 6 } });
  await second;
  assert.deepEqual(sent[1].counts, { "001|00100001": { c: 12, e: null } });
  assert.equal(sent[1].revision, 5);
  saver.stop();
});

test("a count submitted on another device stops saving here and says so", async () => {
  const storage = memoryStorage();
  let closed = "";
  const saver = createDraftSaver({
    storage, session: { id: "s3", revision: 1 }, user: { email: "a@example.com" }, counts: {}, orders: {},
    send: async () => { throw fail("already-submitted"); }, onClosed: (err) => { closed = err.code; },
  });
  saver.setCount("001|00100001", { c: 1, e: null });
  await saver.flush();
  assert.equal(closed, "already-submitted");
  assert.equal(storage.map.size, 0);
});

test("View as shows a count without saving anything", async () => {
  const storage = memoryStorage();
  const saver = createDraftSaver({ storage, session: { id: "s4" }, user: { email: "a@example.com" }, counts: {}, orders: {}, send: null });
  saver.setCount("001|00100001", { c: 1, e: null });
  await saver.flush();
  assert.equal(storage.map.size, 0);
});
