// Daily Recap auto-open: which days are due, against made-up sheets.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import { SAMPLE_DAY, colIndex, recapTabs } from "./daily-recap-fixture.js";

const plain = (x) => JSON.parse(JSON.stringify(x));

// done: dates whose notes are already written.
function setup(opts) {
  const o = opts || {};
  const h = createHarness();
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const login = (email, password) => h.call({ action: "login", email, password }).token;
  const admin = login("admin@example.com", "correct-horse");
  const person = (name, storeRoles) => {
    const email = name.toLowerCase().replace(/ /g, ".") + "@example.com";
    assert.equal(h.call({ action: "addUser", token: admin, name, email, storeRoles, password: "shared-secret", mustChangePassword: false }).ok, true);
    return login(email, "shared-secret");
  };
  const done = new Set(o.done || []);
  const fill = (key) => {
    if (key > "2026-04-01") return null;
    const day = Object.assign({}, SAMPLE_DAY);
    if (done.has(key)) {
      day[17] = "Example win for the day.";
      day[18] = "Bank / Counted Deposit: $200.00";
    }
    return day;
  };
  const wz = h.addExternalBook("due-wz", recapTabs("2026-03-29", fill));
  h.addExternalBook("due-spz", recapTabs("2026-03-29", fill));
  h.props.ZIGGIS_RECAP_SHEET_WZ = "due-wz";
  h.props.ZIGGIS_RECAP_SHEET_SPZ = "due-spz";
  Object.assign(h.props, o.props || {});
  const call = (token, action, body) => {
    const res = h.call(Object.assign({ action, token }, body));
    // Sheets hides the apostrophe that keeps text plain.
    Object.keys(wz).forEach((tab) => (wz[tab]._rows || []).forEach((row) => row.forEach((v, i) => {
      if (typeof v === "string" && v.startsWith("'")) row[i] = v.slice(1);
    })));
    return res;
  };
  return { h, admin, person, call, colIndex };
}

// The harness clock is 2026-04-01 10:00 AM Chicago.
test("before closing, the oldest missing day in the last 7 days is due", () => {
  const s = setup();
  const mgr = s.person("Test Manager", { WZ: "manager" });
  const res = s.call(mgr, "getDailyRecapDue", {});
  assert.equal(res.ok, true);
  assert.equal(res.today, "2026-04-01");
  assert.equal(res.windowDays, 7);
  assert.deepEqual(plain(res.due).map((d) => d.date), ["2026-03-25", "2026-03-26", "2026-03-27", "2026-03-28", "2026-03-29", "2026-03-30", "2026-03-31"]);
  assert.deepEqual(plain(res.oldest), { store: "WZ", date: "2026-03-25" });
  assert.deepEqual(plain(res.closingTimes), { WZ: "21:00" });
});

test("days already done are skipped, and a finished recap is done for the GM and the AM", () => {
  const s = setup({ done: ["2026-03-25", "2026-03-26", "2026-03-27"] });
  const am = s.person("Test Assistant", { WZ: "manager" });
  const gm = s.person("Test General", { WZ: "gm" });
  assert.deepEqual(plain(s.call(am, "getDailyRecapDue", {}).oldest), { store: "WZ", date: "2026-03-28" });
  assert.equal(s.call(gm, "saveDailyRecapNotes", { store: "WZ", date: "2026-03-28", countedDeposit: 200, notes: "Example note." }).ok, true);
  assert.deepEqual(plain(s.call(am, "getDailyRecapDue", {}).oldest), { store: "WZ", date: "2026-03-29" });
  assert.deepEqual(plain(s.call(gm, "getDailyRecapDue", {}).oldest), { store: "WZ", date: "2026-03-29" });
});

test("nothing is due once every day in the window is done", () => {
  const done = ["2026-03-25", "2026-03-26", "2026-03-27", "2026-03-28", "2026-03-29", "2026-03-30", "2026-03-31", "2026-04-01"];
  const s = setup({ done });
  const gm = s.person("Test General", { WZ: "gm" });
  const res = s.call(gm, "getDailyRecapDue", {});
  assert.deepEqual(plain(res.due), []);
  assert.equal(res.oldest, null);
});

test("today becomes due only after the store's closing time", () => {
  const done = ["2026-03-25", "2026-03-26", "2026-03-27", "2026-03-28", "2026-03-29", "2026-03-30", "2026-03-31"];
  const s = setup({ done });
  const gm = s.person("Test General", { WZ: "gm" });
  assert.equal(s.call(gm, "getDailyRecapDue", {}).oldest, null);
  // 9:30 PM Chicago (CDT) on April 1.
  s.h.context.B6_TEST_NOW = "2026-04-02T02:30:00.000Z";
  assert.deepEqual(plain(s.call(gm, "getDailyRecapDue", {}).oldest), { store: "WZ", date: "2026-04-01" });
});

test("saved closing times override each store's default", () => {
  const done = ["2026-03-25", "2026-03-26", "2026-03-27", "2026-03-28", "2026-03-29", "2026-03-30", "2026-03-31"];
  const s = setup({ done, props: { ZIGGIS_RECAP_CLOSE_WZ: "22:30", ZIGGIS_RECAP_CLOSE_SPZ: "not a time" } });
  const both = s.person("Test Both", { WZ: "gm", SPZ: "manager" });
  // 9:50 PM Chicago.
  s.h.context.B6_TEST_NOW = "2026-04-02T02:50:00.000Z";
  const res = s.call(both, "getDailyRecapDue", {});
  assert.deepEqual(plain(res.closingTimes), { WZ: "22:30", SPZ: "18:00" });
  assert.deepEqual(plain(res.due), [{ store: "SPZ", date: "2026-04-01" }]);
});

test("only GMs and AMs at a Ziggi's store get due days", () => {
  const s = setup();
  assert.deepEqual(plain(s.call(s.admin, "getDailyRecapDue", {}).due), []);
  const trainer = s.person("Test Trainer", { WZ: "trainer" });
  assert.deepEqual(plain(s.call(trainer, "getDailyRecapDue", {}).due), []);
  const ranch = s.person("Test Ranch", { WPR: "gm", CPR: "manager" });
  assert.deepEqual(plain(s.call(ranch, "getDailyRecapDue", {}).due), []);
  const other = s.person("Test Other", { SPZ: "manager" });
  assert.ok(s.call(other, "getDailyRecapDue", {}).due.every((d) => d.store === "SPZ"));
});
