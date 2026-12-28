// Store Snapshot backend against made-up sheets.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import * as S from "../js/store-snapshots-logic.js";
import { seedSnapshots, filled, responseRow, serial } from "./store-snapshots-fixture.js";
import { VIEW_AS_READ_ACTIONS } from "../js/view-as.js";
import { READ_ONLY_ACTIONS } from "../js/screen-cache.js";

const plain = (x) => JSON.parse(JSON.stringify(x));

function setup(opts = {}) {
  const h = createHarness();
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const login = (email, password) => h.call({ action: "login", email, password }).token;
  const admin = login("admin@example.com", "correct-horse");
  const person = (name, storeRoles, extra = {}) => {
    const email = name.toLowerCase().replace(/ /g, ".") + "@example.com";
    const res = h.call(Object.assign({ action: "addUser", token: admin, name, email, storeRoles, password: "shared-secret", mustChangePassword: false }, extra));
    assert.equal(res.ok, true, res.message);
    return login(email, "shared-secret");
  };
  const call = (token, action, body) => h.call(Object.assign({ action, token }, body));
  const books = opts.sheets === false ? {} : seedSnapshots(h);
  return Object.assign({ h, admin, person, call }, books);
}

test("backend layout matches the page", () => {
  const c = createHarness().context;
  for (const id of ["PR", "Z"]) {
    const b = S.SNAPSHOT_BRANDS[id];
    const g = plain(c.SNAPSHOT_BRANDS_[id]);
    assert.deepEqual(g.columns, S.SNAPSHOT_COLUMNS[id]);
    assert.deepEqual(g.ratings, b.ratings.map((r) => r.id));
    assert.deepEqual(g.required, b.questions.filter((q) => q.required).map((q) => q.id));
    assert.deepEqual(g.optional, b.questions.filter((q) => !q.required).map((q) => q.id));
    assert.equal(g.weekDay, b.weekDay);
    for (let i = 0; i < 7; i++) {
      const k = S.shiftDate("2026-03-29", i);
      assert.equal(c.snapshotSnapWeek_(id, k), S.snapWeekEnding(id, k));
    }
  }
  assert.equal(c.SNAPSHOT_BRANDS_.PR.prop, "SNAPSHOT_SHEET_PR");
  assert.equal(c.SNAPSHOT_BRANDS_.Z.prop, "SNAPSHOT_SHEET_Z");
});

test("access rules", () => {
  const s = setup();
  const gm = s.person("Manager A", { CPR: "gm" });
  const mgr = s.person("Test Manager", { WZ: "manager" });
  assert.deepEqual(s.call(gm, "getSnapshotForm", {}).stores, ["CPR"]);
  assert.deepEqual(s.call(gm, "getSnapshotResults", {}).stores, ["CPR"]);
  assert.ok(s.call(gm, "getSnapshotResults", {}).responses.every((r) => r.store === "CPR"));
  assert.equal(s.call(gm, "submitSnapshot", filled("PR", "WPR", "2026-03-22")).error, "forbidden");
  assert.equal(s.call(mgr, "getSnapshotForm", {}).error, "forbidden");
  assert.equal(s.call(mgr, "getSnapshotResults", {}).error, "forbidden");
  assert.equal(s.call(mgr, "submitSnapshot", filled("Z", "WZ", "2026-03-28")).error, "forbidden");
  const granted = s.person("Test Granted", { WZ: "manager" }, { extraPermissions: ["snapshots"] });
  assert.deepEqual(s.call(granted, "getSnapshotForm", {}).stores, ["WZ"]);
  assert.equal(s.call(granted, "getSnapshotResults", {}).error, "forbidden");
  const viewAs = { role: "gm", stores: ["WPR"] };
  assert.equal(s.call(s.admin, "getSnapshotForm", { viewAs }).ok, true);
  assert.equal(s.call(s.admin, "submitSnapshot", Object.assign(filled("PR", "WPR", "2026-03-22"), { viewAs })).error, "view-as-readonly");
  for (const action of ["getSnapshotForm", "getSnapshotResults"]) {
    assert.equal(s.h.context.isReadAction_(action), true);
    assert.ok(VIEW_AS_READ_ACTIONS.includes(action));
    assert.ok(READ_ONLY_ACTIONS.has(action));
  }
  assert.equal(s.h.context.isReadAction_("submitSnapshot"), false);
});

test("results read both sheets and tie names to stores", () => {
  const s = setup();
  const r = s.call(s.admin, "getSnapshotResults", {});
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.responses.map((x) => x.store), ["CPR", "CPR", "WPR", "SPZ"]);
  const a = r.responses[1];
  assert.equal(a.weekEnding, "2026-03-29");
  assert.equal(a.submittedAt, "2026-03-30 10:15:00");
  assert.equal(a.scores.sales, 4);
  assert.equal(a.answers.underperformed, "Sample underperformed");
  assert.equal(a.answers.commitment, "Sample commitment");
  assert.equal(r.responses[3].scores.speed, 6);
  assert.equal(r.responses[3].answers.discussionTopics, "Sample discussionTopics");
});

test("names missing from the overview fall back to the Users list", () => {
  const s = setup();
  s.person("Pat Quinn", { SPZ: "gm" });
  s.z._rows.push(responseRow("Z", { name: "Pat Q", week: "2026-03-21", at: serial("2026-03-22", 9) }));
  s.z._rows.push(responseRow("Z", { name: "Former Manager", week: "2026-03-21", at: serial("2026-03-22", 9) }));
  const rows = s.call(s.admin, "getSnapshotResults", {}).responses.filter((r) => r.weekEnding === "2026-03-21");
  assert.deepEqual(rows.map((r) => r.store), ["SPZ", "WZ"]);
  s.z._rows.push(responseRow("Z", { name: "Unknown Person", week: "2026-03-14", at: serial("2026-03-15", 9) }));
  assert.equal(s.call(s.admin, "getSnapshotResults", {}).responses.find((r) => r.name === "Unknown Person").store, "");
});

test("Pizza Ranch submissions append in the form's column order", () => {
  const s = setup();
  const gm = s.person("Manager B", { WPR: "gm" });
  const body = filled("PR", "WPR", "2026-03-22");
  body.name = "Someone Else";
  body.answers.exceeded = "=1+1";
  body.answers.combinedTopics = "";
  const res = s.call(gm, "submitSnapshot", body);
  assert.equal(res.ok, true, res.message);
  const row = plain(s.pr._rows[s.pr._rows.length - 1]);
  assert.equal(row.length, 19);
  assert.deepEqual(row, ["4/1/2026 10:00:00", "'Manager B", "3/22/2026", 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, "'=1+1", "'Test commitment", "'Test storeTopics", "", "", "'Test underperformed"]);
  assert.equal(s.pr._notes[s.pr._rows.length], "B6 Store Snapshot store: WPR");
  const back = s.call(s.admin, "getSnapshotResults", {}).responses.find((r) => r.store === "WPR" && r.weekEnding === "2026-03-22");
  assert.equal(back.name, "Manager B");
  assert.equal(back.answers.exceeded, "=1+1");
  assert.equal(back.submittedAt, "2026-04-01 10:00:00");
});

test("Ziggi's submissions append in the form's column order", () => {
  const s = setup();
  const gm = s.person("Manager D", { WZ: "gm" });
  const res = s.call(gm, "submitSnapshot", filled("Z", "WZ", "2026-03-28"));
  assert.equal(res.ok, true, res.message);
  const row = plain(s.z._rows[s.z._rows.length - 1]);
  assert.deepEqual(row, ["4/1/2026 10:00:00", "'Manager D", "3/28/2026", 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 1, "'Test exceeded", "'Test underperformed", "'Test commitment", "'Test discussionTopics"]);
});

test("the sheet's GM spelling is kept and admin entries stay tied to their store", () => {
  const s = setup();
  const gm = s.person("Manager Alpha", { CPR: "gm" });
  assert.equal(s.call(gm, "getSnapshotForm", {}).sheetNames.CPR, "Manager A");
  const res = s.call(s.admin, "submitSnapshot", filled("Z", "WZ", "2026-03-28"));
  assert.equal(res.ok, true, res.message);
  const row = s.call(s.admin, "getSnapshotResults", {}).responses.find((r) => r.name === "Test Admin");
  assert.equal(row.store, "WZ");
});

test("duplicates need confirmation and bad input is refused", () => {
  const s = setup();
  const gm = s.person("Manager A", { CPR: "gm" });
  const body = filled("PR", "CPR", "2026-03-29");
  assert.equal(s.call(gm, "submitSnapshot", body).error, "snapshot-duplicate");
  assert.equal(s.call(gm, "submitSnapshot", Object.assign({}, body, { allowDuplicate: true })).ok, true);
  const bad = (patch) => s.call(gm, "submitSnapshot", Object.assign(filled("PR", "CPR", "2026-03-15"), patch)).error;
  assert.equal(bad({ weekEnding: "2026-03-16" }), "bad-request");
  assert.equal(bad({ weekEnding: "2026-04-05" }), "bad-request");
  assert.equal(bad({ scores: { sales: 5 } }), "bad-request");
  assert.equal(bad({ answers: { exceeded: "x" } }), "bad-request");
  assert.equal(bad({ answers: { exceeded: "x".repeat(4001), underperformed: "y", commitment: "z" } }), "bad-request");
  const form = s.call(gm, "getSnapshotForm", {});
  assert.ok(form.existing.some((e) => e.store === "CPR" && e.weekEnding === "2026-03-29"));
});

test("missing properties and changed columns are reported", () => {
  const none = setup({ sheets: false });
  const r = none.call(none.admin, "getSnapshotResults", {});
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.unavailable), ["WPR", "CPR", "WZ", "SPZ"]);
  assert.equal(none.call(none.admin, "submitSnapshot", filled("PR", "WPR", "2026-03-29")).error, "snapshot-not-configured");
  const s = setup();
  const head = s.pr._rows[0];
  [head[13], head[18]] = [head[18], head[13]];
  assert.equal(s.call(s.admin, "submitSnapshot", filled("PR", "WPR", "2026-03-15")).error, "snapshot-layout");
  const partial = s.call(s.admin, "getSnapshotResults", {});
  assert.deepEqual(partial.responses.map((x) => x.store), ["SPZ"]);
});

test("a former GM is matched to the store left open that week", () => {
  const s = setup();
  s.z._rows.push(responseRow("Z", { name: "Former Manager", week: "2026-03-28", at: serial("2026-03-29", 15) }));
  const row = s.call(s.admin, "getSnapshotResults", {}).responses.find((r) => r.name === "Former Manager");
  assert.equal(row.store, "WZ");
});
