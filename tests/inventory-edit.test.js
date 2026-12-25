// Editing Pars, what 1 Each means, and shelf order. Every item here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";

const ITEMS = [
  { area: "001", areaName: "Sample Dry", itemNo: "00100001", description: "Sample Napkins", packSize: "24 / 250 CNT", price: 10, par: "2.5 cs", orderArea: true },
  { area: "001", areaName: "Sample Dry", itemNo: "00100002", description: "Sample Cups", packSize: "10 / 50", price: 20, par: "12 ea", eachLabel: "Sleeve" },
  { area: "001", areaName: "Sample Dry", itemNo: "00100003", description: "Sample Flour", packSize: "1 / 50", price: 15, par: "3 cs" },
  { area: "002", areaName: "Sample Freezer", itemNo: "00100001", description: "Sample Napkins", packSize: "24 / 250 CNT", price: 10, par: "2.5 cs" },
  { area: "002", areaName: "Sample Freezer", itemNo: "00100004", description: "Sample Cheese", packSize: "4 / 5 LB", price: 40, par: "6 cs" },
];

function ready() {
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
  assert.equal(call(admin, "importInventoryCatalog", { store: "WPR", items: ITEMS }).ok, true);
  return { h, admin, person, call, manager: person("manager", { WPR: "manager" }) };
}

const catalog = (h) => {
  const rows = h.sheets.InventoryCatalog._rows;
  const head = rows[0];
  return rows.slice(1).filter((r) => r[0]).map((r) => Object.fromEntries(head.map((name, i) => [name, r[i]])));
};
const order = (items) => items.map((item) => item.area + "|" + item.itemNo).join(" ");

test("the item list keeps what 1 Each means", () => {
  const s = ready();
  const items = s.call(s.manager, "getInventoryHome", { store: "WPR" });
  const session = s.call(s.manager, "saveInventoryDraft", { store: "WPR", mode: "both" });
  const open = s.call(s.manager, "getInventorySession", { sessionId: session.session.id });
  assert.equal(items.ok, true);
  assert.equal(open.items.find((item) => item.itemNo === "00100002").eachLabel, "Sleeve");
  assert.equal(open.items.find((item) => item.itemNo === "00100001").eachLabel, "");
});

test("a manager with Inventory access can change a Par and what 1 Each means", () => {
  const s = ready();
  const saved = s.call(s.manager, "updateInventoryItem", { store: "WPR", area: "001", itemNo: "00100002", par: "15 ea", eachLabel: "Bag" });
  assert.equal(saved.ok, true, saved.message);
  const cups = saved.items.find((item) => item.area === "001" && item.itemNo === "00100002");
  assert.equal(cups.par, "15 ea");
  assert.equal(cups.eachLabel, "Bag");
  const row = catalog(s.h).find((r) => r.area === "001" && r.itemNo === "00100002");
  assert.equal(row.parSyncPending, "yes", "Part 2 can see the Par changed");
  assert.equal(row.updatedBy, "manager@example.com");
  assert.ok(row.updatedAt);

  // The same item in another area gets the same Par.
  const both = s.call(s.manager, "updateInventoryItem", { store: "WPR", area: "002", itemNo: "00100001", par: "4 cs" });
  assert.equal(both.ok, true, both.message);
  assert.deepEqual(both.items.filter((item) => item.itemNo === "00100001").map((item) => item.par), ["4 cs", "4 cs"]);

  assert.equal(s.call(s.manager, "updateInventoryItem", { store: "WPR", area: "001", itemNo: "00100002", par: "lots" }).error, "bad-request");
  assert.equal(s.call(s.manager, "updateInventoryItem", { store: "WPR", area: "001", itemNo: "00100002", eachLabel: "<b>" }).error, "bad-request");
  assert.equal(s.call(s.manager, "updateInventoryItem", { store: "WPR", area: "001", itemNo: "00999999", par: "1 cs" }).error, "not-found");
});

test("a manager can reorder an area and move an item to another area", () => {
  const s = ready();
  const started = s.call(s.manager, "saveInventoryDraft", { store: "WPR", mode: "both" });
  const id = started.session.id;
  s.call(s.manager, "saveInventoryDraft", { sessionId: id, counts: { "001|00100003": { c: 2, e: null } } });

  const reordered = s.call(s.manager, "saveInventoryShelfOrder", { store: "WPR", area: "001", order: ["00100003", "00100001", "00100002"] });
  assert.equal(reordered.ok, true, reordered.message);
  assert.equal(order(reordered.items), "001|00100003 001|00100001 001|00100002 002|00100001 002|00100004");

  const moved = s.call(s.manager, "saveInventoryShelfOrder", { store: "WPR", area: "001", order: ["00100001", "00100002"], moves: [{ itemNo: "00100003", toArea: "002" }] });
  assert.equal(moved.ok, true, moved.message);
  assert.equal(order(moved.items), "001|00100001 001|00100002 002|00100001 002|00100004 002|00100003");
  assert.equal(moved.items.find((item) => item.itemNo === "00100003").areaName, "Sample Freezer");
  const rows = catalog(s.h);
  assert.equal(rows.find((r) => r.itemNo === "00100003" && r.area === "002").orderSyncPending, "yes");
  assert.equal(rows.find((r) => r.itemNo === "00100002").parSyncPending || "", "", "reordering does not mark the Par");

  // The count typed before the move follows the item.
  const open = s.call(s.manager, "getInventorySession", { sessionId: id });
  assert.deepEqual(JSON.parse(JSON.stringify(open.counts["002|00100003"])), { c: 2, e: null });
  assert.equal(open.counts["001|00100003"], undefined);

  assert.equal(s.call(s.manager, "saveInventoryShelfOrder", { store: "WPR", area: "001", order: ["00100001"] }).error, "bad-request", "every item must be listed");
  assert.equal(s.call(s.manager, "saveInventoryShelfOrder", { store: "WPR", area: "002", order: ["00100004", "00100003"], moves: [{ itemNo: "00100001", toArea: "001" }] }).error, "bad-request", "already in that area");
  assert.equal(s.call(s.manager, "saveInventoryShelfOrder", { store: "WPR", area: "001", order: ["00100002", "00100001"], moves: [{ itemNo: "00100003", toArea: "002" }] }).error, "bad-request");
});

test("people without Inventory access at the store cannot change Pars or shelf order", () => {
  const s = ready();
  const other = s.person("other", { CPR: "manager" });
  const crew = s.person("crew", { WPR: "team" });
  [other, crew].forEach((token) => {
    assert.equal(s.call(token, "updateInventoryItem", { store: "WPR", area: "001", itemNo: "00100002", par: "1 ea" }).ok, false);
    assert.equal(s.call(token, "saveInventoryShelfOrder", { store: "WPR", area: "001", order: ["00100002", "00100001", "00100003"] }).ok, false);
  });
  assert.equal(s.call(s.manager, "updateInventoryItem", { store: "CPR", area: "001", itemNo: "00100002", par: "1 ea" }).error, "forbidden");
  assert.equal(s.call(s.manager, "importInventoryCatalog", { store: "WPR", items: ITEMS }).error, "forbidden", "bulk import stays Admin only");
  const cups = catalog(s.h).find((r) => r.itemNo === "00100002");
  assert.equal(cups.par, "12 ea");
  assert.equal(order(s.call(s.manager, "getInventorySession", { sessionId: s.call(s.manager, "saveInventoryDraft", { store: "WPR", mode: "both" }).session.id }).items),
    "001|00100001 001|00100002 001|00100003 002|00100001 002|00100004");
});
