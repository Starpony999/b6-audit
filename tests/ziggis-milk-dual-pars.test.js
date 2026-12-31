// Ziggi's Milk Order with two Pars: Wednesday order (Friday delivery) and
// Friday order (Tuesday delivery). Every item here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import * as Z from "../js/ziggis-inventory-math.js";
import { countItems, vendorEditPayload } from "../js/ziggis-inventory-app.js";
import { sampleCatalog } from "./ziggis-fixture.js";

// Local-time dates: 2026-12-26 is a Saturday.
const day = (d, hour = 10) => new Date(2026, 11, d, hour, 0, 0);

test("milk order window follows the next upcoming order day, all 7 days", () => {
  const expect = { 26: "wed", 27: "wed", 28: "wed", 29: "wed", 30: "wed", 31: "fri", 32: "fri" };
  const names = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"];
  Object.entries(expect).forEach(([d, want], i) => {
    const when = day(Number(d));
    assert.equal(names[i], ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][when.getDay()]);
    assert.equal(Z.nextMilkWindow(when), want, names[i]);
    assert.equal(Z.nextMilkWindow(day(Number(d), 23)), want, names[i] + " late");
  });
  assert.equal(Z.milkWindow("wed").label, "Wed order (Fri delivery)");
  assert.equal(Z.milkWindow("fri").label, "Fri order (Tue delivery)");
  assert.equal(Z.milkWindow("wed").copy, "Order Wednesday for Friday delivery");
  assert.equal(Z.milkWindow("fri").copy, "Order Friday for Tuesday delivery");
});

test("a saved window on the draft wins over today's day", () => {
  assert.equal(Z.milkWindowFromOrders({}, day(31)), "fri");
  assert.equal(Z.milkWindowFromOrders({ _milkWindow: 1 }, day(31)), "wed");
  assert.equal(Z.milkWindowFromOrders({ _milkWindow: 2 }, day(28)), "fri");
  assert.equal(Z.milkWindowFromOrders({ _milkWindow: 9 }, day(28)), "wed");
});

test("a milk item with only the older single Par uses it for both orders", () => {
  const legacy = { id: "m1", name: "Sample Milk", par: 10, dailyUsage: 5 };
  assert.deepEqual(Z.milkPars(legacy), { wed: 10, fri: 10 });
  assert.equal(Z.milkPar(legacy, "wed"), 10);
  assert.equal(Z.milkPar(legacy, "fri"), 10);
  assert.equal(Z.vendorOrder([Z.milkItemForWindow(legacy, "fri")], { m1: 8 }, {}, 3)[0].suggested, 17);
  // Only one of the two set: the other still falls back to the single Par.
  assert.deepEqual(Z.milkPars({ par: 10, parWed: 4 }), { wed: 4, fri: 10 });
  assert.deepEqual(Z.milkPars({ par: 10, parFri: 0 }), { wed: 10, fri: 0 });
  assert.deepEqual(Z.milkPars({ parWed: 6, parFri: 7 }), { wed: 6, fri: 7 });
  assert.deepEqual(Z.milkPars({}), { wed: null, fri: null });
  // The count screen shows the Par for the active window.
  assert.equal(countItems("milk", [legacy], "fri")[0].par, "10");
  assert.equal(countItems("milk", [{ par: 10, parWed: 12, parFri: 3 }], "wed")[0].par, "12");
  assert.equal(countItems("milk", [{ par: 10, parWed: 12, parFri: 3 }], "fri")[0].par, "3");
  assert.equal(countItems("pepsi", [{ id: "p1", name: "Sample Soda", par: 2 }])[0].par, "2");
});

test("suggested milk order switches with the Wed and Fri Pars", () => {
  const item = { id: "m1", name: "Sample Milk", uom: "Gallon", par: 10, parWed: 12, parFri: 4, dailyUsage: 5 };
  const wed = Z.vendorOrder([Z.milkItemForWindow(item, "wed")], { m1: 8 }, {}, 3)[0];
  const fri = Z.vendorOrder([Z.milkItemForWindow(item, "fri")], { m1: 8 }, {}, 3)[0];
  // Same math as before: ceil((Par + daily usage x cover days - on hand) / per case).
  assert.equal(wed.par, 12);
  assert.equal(wed.suggested, 19); // 12 + 15 - 8
  assert.equal(fri.par, 4);
  assert.equal(fri.suggested, 11); // 4 + 15 - 8
  // A typed order stays as typed in either window.
  assert.equal(Z.vendorOrder([Z.milkItemForWindow(item, "fri")], { m1: 8 }, { m1: 2 }, 3)[0].orderQty, 2);
  // Never below zero.
  const full = Z.vendorOrder([Z.milkItemForWindow({ id: "m1", name: "x", parWed: 1, parFri: 1 }, "wed")], { m1: 50 }, {}, 0)[0];
  assert.equal(full.suggested, 0);
  // Case size still divides.
  const cases = Z.vendorOrder([Z.milkItemForWindow({ id: "m1", name: "x", caseQty: 4, parWed: 10, parFri: 2 }, "wed")], { m1: 1 }, {}, 0)[0];
  assert.equal(cases.suggested, 3);
});

const editRow = (id, extra) => {
  const r = Object.assign({ id, item: { id, name: "A" }, name: "A", uom: "", productId: "", caseQty: "", unit: "", shelf: "", par: "", parWed: "", parFri: "", usage: "" }, extra);
  r.start = { ...r };
  return r;
};

test("Milk Edit saves both the Wed and Fri Pars", () => {
  const a = editRow("m1", { par: "10", parWed: "10", parFri: "10" });
  a.parWed = "14";
  a.parFri = "6";
  const b = editRow("m2", { par: "5", parWed: "5", parFri: "5" });
  b.parFri = "8";
  const c = editRow("m3", { par: "5", parWed: "5", parFri: "5" });
  const n = editRow("new_1", { isNew: true, name: "Sample Cream", parWed: "3", parFri: "9" });
  const out = vendorEditPayload("milk", { rows: [a, b, c, n], order: "m1,m2,m3", removed: [] }, []);
  const byId = Object.fromEntries(out.changes.map((x) => [x.id, x]));
  assert.deepEqual(byId.m1, { id: "m1", parWed: 14, parFri: 6 });
  assert.deepEqual(byId.m2, { id: "m2", parFri: 8 });
  assert.equal(byId.m3, undefined);
  assert.equal(out.add[0].parWed, 3);
  assert.equal(out.add[0].parFri, 9);
  assert.equal(out.add[0].par, 3);
  // Clearing a window Par sends null so it falls back to the single Par.
  const d = editRow("m4", { par: "5", parWed: "7", parFri: "5" });
  d.parWed = "";
  assert.deepEqual(vendorEditPayload("milk", { rows: [d], order: "m4", removed: [] }, []).changes, [{ id: "m4", parWed: null }]);
  // Pepsi edits never send milk Pars.
  const p = editRow("p1", { par: "2", parWed: "2", parFri: "2" });
  p.par = "3";
  assert.deepEqual(vendorEditPayload("pepsi", { rows: [p], order: "p1", removed: [] }, []).changes, [{ id: "p1", par: 3 }]);
});

function setup() {
  const h = createHarness();
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const login = (email, password) => h.call({ action: "login", email, password }).token;
  const admin = login("admin@example.com", "correct-horse");
  assert.equal(h.call({ action: "addUser", token: admin, name: "manager", email: "manager@example.com", storeRoles: { WZ: "manager" }, password: "shared-secret", mustChangePassword: false }).ok, true);
  const mgr = login("manager@example.com", "shared-secret");
  const call = (token, action, body) => h.call(Object.assign({ action, token }, body));
  assert.equal(call(admin, "importZiggisCatalog", { store: "WZ", catalog: sampleCatalog("WZ") }).ok, true);
  return { h, admin, mgr, call };
}

test("backend keeps both milk Pars and uses the draft's order window", () => {
  const s = setup();
  const saved = s.call(s.mgr, "saveZiggisItems", { store: "WZ", changes: [{ id: "m1", parWed: 12, parFri: 4 }] });
  assert.equal(saved.ok, true, saved.message);
  let m1 = saved.catalog.milk.find((i) => i.id === "m1");
  assert.equal(m1.parWed, 12);
  assert.equal(m1.parFri, 4);
  assert.equal(m1.par, 10, "older single Par is left alone");
  const added = s.call(s.mgr, "saveZiggisItems", { store: "WZ", add: [{ list: "milk", name: "Sample Cream", parWed: 3, parFri: 9, par: 3 }] });
  assert.equal(added.ok, true, added.message);
  const cream = added.catalog.milk.find((i) => i.name === "Sample Cream");
  assert.equal(cream.parWed, 3);
  assert.equal(cream.parFri, 9);
  // Reload keeps them.
  const home = s.call(s.mgr, "getZiggisInventory", { store: "WZ" });
  m1 = home.catalog.milk.find((i) => i.id === "m1");
  assert.equal(m1.parWed, 12);
  assert.equal(m1.parFri, 4);

  const submit = (orders) => {
    const made = s.call(s.mgr, "saveZiggisDraft", { store: "WZ", workflow: "milk" });
    assert.equal(made.ok, true, made.message);
    if (Object.keys(orders).length) {
      const draft = s.call(s.mgr, "saveZiggisDraft", { sessionId: made.session.id, orders });
      assert.equal(draft.ok, true, draft.message);
      const back = s.call(s.mgr, "getZiggisSession", { sessionId: made.session.id });
      if (orders._milkWindow) assert.equal(back.orders._milkWindow, orders._milkWindow, "window stays with the draft");
    }
    return s.call(s.mgr, "submitZiggisSession", { sessionId: made.session.id, counts: { m1: { c: 8, e: null } }, orders: {} });
  };
  const wed = submit({ _milkWindow: 1 });
  assert.equal(wed.snapshot.milkWindow, "wed");
  assert.equal(wed.snapshot.lines.find((l) => l.id === "m1").orderQty, 19);
  const fri = submit({ _milkWindow: 2 });
  assert.equal(fri.snapshot.milkWindow, "fri");
  assert.equal(fri.snapshot.lines.find((l) => l.id === "m1").orderQty, 11);
  // Cream has no daily usage: Wed 3, Fri 9.
  assert.equal(fri.snapshot.lines.find((l) => l.id === cream.id).orderQty, 9);
  // No saved window: the next upcoming order day decides.
  // The backend uses the Chicago day, which can differ from the UTC day.
  const auto = submit({});
  const chicagoDay = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short" }).format(new Date());
  const want = chicagoDay === "Thu" || chicagoDay === "Fri" ? "fri" : "wed";
  assert.equal(auto.snapshot.milkWindow, want);
  assert.equal(auto.snapshot.lines.find((l) => l.id === "m1").orderQty, want === "fri" ? 11 : 19);
});

test("backend milk orders with only the older single Par are unchanged", () => {
  const s = setup();
  const made = s.call(s.mgr, "saveZiggisDraft", { store: "WZ", workflow: "milk" });
  for (const w of [1, 2]) {
    const again = s.call(s.mgr, "saveZiggisDraft", { store: "WZ", workflow: "milk" });
    const done = s.call(s.mgr, "submitZiggisSession", { sessionId: again.session.id, counts: { m1: { c: 8, e: null } }, orders: { _milkWindow: w } });
    assert.equal(done.snapshot.lines[0].orderQty, 17);
  }
  assert.ok(made.ok);
});
