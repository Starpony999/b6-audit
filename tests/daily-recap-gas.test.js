// Daily Recap backend against made-up sheets.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import * as R from "../js/daily-recap-logic.js";
import { SAMPLE_DAY, colIndex, recapTabs, serial, weekGrid } from "./daily-recap-fixture.js";
import { VIEW_AS_READ_ACTIONS } from "../js/view-as.js";
import { READ_ONLY_ACTIONS } from "../js/screen-cache.js";

const plain = (x) => JSON.parse(JSON.stringify(x));
const WEEK = "3/29/26";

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
  const call = (token, action, body) => h.call(Object.assign({ action, token }, body));
  const fill = o.fill || ((key) => (key < "2026-04-01" ? Object.assign({}, SAMPLE_DAY, key === "2026-03-31" ? { 15: 1600 } : {}) : null));
  const tabs = recapTabs("2026-03-29", fill, o.grid);
  Object.assign(tabs, o.extraTabs || {});
  const wz = h.addExternalBook("recap-test-wz", tabs);
  const spz = h.addExternalBook("recap-test-spz", recapTabs("2026-03-29", fill, o.grid));
  if (o.props !== false) {
    h.props.ZIGGIS_RECAP_SHEET_WZ = "recap-test-wz";
    h.props.ZIGGIS_RECAP_SHEET_SPZ = "recap-test-spz";
  }
  const mgr = person("Test Manager", { WZ: "manager" });
  const cell = (row, day) => wz[WEEK]._rows[row - 1][colIndex(day)];
  return { h, admin, mgr, person, call, wz, spz, cell };
}

test("backend layout and variance rules match the page", () => {
  const c = createHarness().context;
  for (let i = 0; i < 7; i++) {
    const key = R.shiftDate("2026-03-29", i);
    assert.equal(String.fromCharCode(64 + c.recapColumn_(key)), R.dayColumn(key));
    assert.equal(c.recapTabName_(key), R.weekTabName(key));
  }
  assert.equal(c.RECAP_NOTES_ROW_, R.RECAP_NOTES_ROW);
  assert.equal(c.RECAP_VARIANCE_ROW_, R.RECAP_VARIANCE_ROW);
  assert.equal(c.RECAP_NOTES_LABEL_, R.RECAP_NOTES_LABEL);
  assert.equal(c.RECAP_VARIANCE_LABEL_, R.RECAP_VARIANCE_LABEL);
  assert.deepEqual(plain(c.RECAP_VARIANCE_KINDS_), R.VARIANCE_KINDS);
  const figures = { countedDeposit: 1234.5, revelCash: 1250, netSales: 3000.25, compareSales: 3100, compareSalesLabel: "Reported Net Sales" };
  const found = R.detectVariances(figures);
  assert.deepEqual(plain(c.recapDetect_(figures)), found);
  found.forEach((v) => {
    const answer = { choice: "other", corrected: 1000.1, explanation: "Checked twice." };
    assert.equal(c.recapFormatVariance_(v, answer, "Test Manager", "now"), R.formatVarianceResolution(v, answer, "Test Manager", "now"));
  });
});

test("access is limited to managers at their own Ziggi's store", () => {
  const s = setup();
  assert.equal(s.call(s.mgr, "getDailyRecap", {}).store, "WZ");
  assert.equal(s.call(s.mgr, "getDailyRecap", { store: "SPZ" }).error, "forbidden");
  assert.equal(s.call(s.mgr, "saveDailyRecapNotes", { store: "SPZ", date: "2026-03-31", notes: "x" }).error, "forbidden");
  const team = s.person("Test Team", { WZ: "trainer" });
  assert.equal(s.call(team, "getDailyRecap", { store: "WZ" }).error, "forbidden");
  assert.equal(s.call(team, "getDailyRecapStatus", {}).error, "forbidden");
  const ranch = s.person("Test Ranch", { WPR: "gm" });
  assert.equal(s.call(ranch, "getDailyRecap", { store: "WZ" }).error, "forbidden");
  const senior = s.person("Test Senior", { WZ: "gm", SPZ: "gm" });
  assert.deepEqual(s.call(senior, "getDailyRecap", { store: "SPZ" }).stores, ["WZ", "SPZ"]);
  assert.equal(s.call(s.admin, "getDailyRecap", { store: "WPR" }).error, "bad-request");
  const viewAs = { role: "manager", stores: ["WZ"] };
  assert.equal(s.call(s.admin, "getDailyRecap", { store: "WZ", viewAs }).ok, true);
  assert.equal(s.call(s.admin, "saveDailyRecapNotes", { store: "WZ", date: "2026-03-31", notes: "x", viewAs }).error, "view-as-readonly");
  for (const action of ["getDailyRecap", "getDailyRecapStatus"]) {
    assert.equal(s.h.context.isReadAction_(action), true);
    assert.ok(VIEW_AS_READ_ACTIONS.includes(action));
    assert.ok(READ_ONLY_ACTIONS.has(action));
  }
});

test("a missing sheet property is reported plainly", () => {
  const s = setup({ props: false });
  assert.equal(s.call(s.mgr, "getDailyRecap", { store: "WZ" }).error, "recap-not-configured");
  assert.equal(s.call(s.mgr, "getDailyRecapStatus", {}).needsReview, false);
});

test("the recap reads yesterday with a 4-week same-weekday average", () => {
  const s = setup();
  const r = s.call(s.mgr, "getDailyRecap", { store: "WZ" });
  assert.equal(r.ok, true, r.message);
  assert.equal(r.date, "2026-03-31");
  assert.equal(r.tab, WEEK);
  assert.equal(r.metrics.netSales, 1600);
  assert.equal(r.metrics.window, 90);
  assert.equal(r.metrics.greet, 2);
  assert.equal(r.averages.netSales, 2000);
  assert.equal(r.averageWeeks, 4);
  assert.equal(r.targets.spmh, 60);
  assert.equal(r.weekToDate, 5600);
  assert.equal(r.figures.revelCash, 200);
  assert.equal(r.needsReview, true);
  assert.equal(JSON.stringify(r).includes("recap-test-wz"), false);
  assert.equal(R.buildNudges(r)[0].id, "sales-down");
  assert.equal(s.call(s.mgr, "getDailyRecap", { store: "WZ", date: "2026-04-02" }).error, "bad-request");
  assert.equal(s.call(s.mgr, "getDailyRecap", { store: "WZ", date: "2025-01-01" }).found, false);
});

test("timers stored as sheet times read as minutes and seconds", () => {
  const c = createHarness().context;
  assert.equal(c.recapTimer_((1 * 60 + 30) / 1440, null, "America/Chicago"), 90);
  assert.equal(c.recapTimer_(new Date("1899-12-30T07:30:00Z"), null, "UTC"), 450);
  assert.equal(c.recapTimer_(0.5, "1:45", "UTC"), 105);
  assert.equal(c.recapTimer_("", "", "UTC"), null);
});

test("weekly goals come from WklySum", () => {
  const wkly = [["Week of:", "Net Sales", "Goal"], [serial("2026-03-29"), 0, 14000], [], new Array(34).fill(""), new Array(34).fill("")];
  wkly[3][33] = "Window Goal";
  wkly[4][33] = 90 / 86400;
  const s = setup({ extraTabs: { WklySum: wkly } });
  const r = s.call(s.mgr, "getDailyRecap", { store: "WZ" });
  assert.equal(r.targets.weeklySales, 14000);
  assert.equal(r.targets.window, 90);
});

test("notes are written to row 17 of that day, with the counted deposit in row 18", () => {
  const s = setup();
  const before = plain(s.wz[WEEK]._rows);
  const r = s.call(s.mgr, "saveDailyRecapNotes", { store: "WZ", date: "2026-03-31", countedDeposit: 200, notes: "  Smooth morning rush  ", previous: "" });
  assert.equal(r.ok, true, r.message);
  assert.equal(s.cell(17, 2), "'Smooth morning rush");
  const after = plain(s.wz[WEEK]._rows);
  assert.equal(after[17][colIndex(2)], "'Bank / Counted Deposit: $200.00");
  after[16][colIndex(2)] = "";
  after[17][colIndex(2)] = "";
  assert.deepEqual(after, before);
  assert.equal(s.call(s.mgr, "saveDailyRecapNotes", { store: "WZ", date: "2026-03-31", countedDeposit: 200, notes: "Other", previous: "" }).error, "recap-conflict");
  assert.equal(s.call(s.mgr, "saveDailyRecapNotes", { store: "WZ", date: "2026-03-31", notes: " " }).error, "bad-request");
});

test("variance answers are required in full and written to row 18", () => {
  const s = setup();
  const body = { store: "WZ", date: "2026-03-29", countedDeposit: 180 };
  assert.equal(s.call(s.mgr, "saveDailyRecapVariance", Object.assign({}, body, { resolutions: [] })).error, "bad-request");
  assert.equal(s.call(s.mgr, "saveDailyRecapVariance", Object.assign({}, body, { resolutions: [{ kind: "deposit", explanation: "Short" }] })).error, "bad-request");
  assert.equal(s.call(s.mgr, "saveDailyRecapVariance", Object.assign({}, body, { resolutions: [{ kind: "deposit", choice: "counted" }] })).error, "bad-request");
  assert.equal(s.cell(18, 0), "");
  const r = s.call(s.mgr, "saveDailyRecapVariance", Object.assign({}, body, { resolutions: [{ kind: "deposit", choice: "counted", explanation: "Drawer short." }] }));
  assert.equal(r.ok, true, r.message);
  assert.equal(s.cell(18, 0), "'Bank / Counted Deposit: $180.00\n\n" + r.varianceText);
  assert.match(r.varianceText, /Correct figure: Bank \/ Counted Deposit \(\$180\.00\)/);
  assert.match(r.varianceText, /Explanation: Drawer short\./);
  assert.match(r.varianceText, /Resolved by: Test Manager on 4\/1\/2026 10:00 AM CT/);
  assert.equal(s.cell(16, 0), 25);
  assert.equal(s.cell(17, 0), "");
  s.wz[WEEK]._rows[17][colIndex(0)] = s.cell(18, 0).slice(1);
  const again = s.call(s.mgr, "getDailyRecap", { store: "WZ", date: "2026-03-29" });
  assert.equal(again.figures.countedDeposit, 180);
  assert.equal(again.figures.countedSource, "saved");
  assert.equal(R.unresolvedVariances(again.variances, again.varianceText).length, 0);
  assert.equal(s.call(s.mgr, "saveDailyRecapVariance", { store: "WZ", date: "2026-03-30", countedDeposit: 200, resolutions: [] }).error, "bad-request");
});

test("sheet rows, recon tabs, and the sales dashboard can reveal a mismatch", () => {
  const rows = setup({
    grid: { extra: ["Bank / Counted Deposit:"] },
    fill: (key) => (key === "2026-03-31" ? Object.assign({}, SAMPLE_DAY, { 19: 175 }) : null),
  });
  const a = rows.call(rows.mgr, "getDailyRecap", { store: "WZ" });
  assert.equal(a.variances[0].difference, -25);
  assert.equal(a.figures.countedSource, "sheet");

  const recon = [["2026"], ["MONTH>", 3, "Mar Recon"]];
  for (let d = 1; d <= 31; d++) recon.push([d, 200, d === 31 ? 150 : ""]);
  const b = setup({ extraTabs: { "2026 Recon": recon } });
  const rb = b.call(b.mgr, "getDailyRecap", { store: "WZ" });
  assert.equal(rb.figures.countedDeposit, 150);
  assert.equal(rb.figures.countedSource, "recon");

  const c = setup();
  c.h.props.SALES_DASH_INGEST_KEY = "test-ingest-secret-123";
  const ingest = c.h.raw({ action: "ingestSalesDashboard", ingestKey: "test-ingest-secret-123", payload: {
    schemaVersion: 1, updatedAt: "2026-04-01T12:00:00Z", timezone: "America/Chicago",
    stores: { WZ: { code: "WZ", name: "Test", shortName: "WZ", brand: "ziggis", throughDate: "2026-03-31", targets: {}, daily: [{ date: "2026-03-31", netSales: 1650 }], weekly: [] } },
  } });
  assert.equal(ingest.ok, true, ingest.message);
  const rc = c.call(c.mgr, "getDailyRecap", { store: "WZ" });
  assert.deepEqual(rc.variances.map((v) => v.kind), ["sales"]);
  const saved = c.call(c.mgr, "saveDailyRecapVariance", { store: "WZ", date: "2026-03-31", resolutions: [{ kind: "sales", choice: "recap", explanation: "Late refund." }] });
  assert.equal(saved.ok, true, saved.message);
  c.wz[WEEK]._rows[17][colIndex(2)] = saved.varianceText;
  const both = c.call(c.mgr, "saveDailyRecapVariance", { store: "WZ", date: "2026-03-31", countedDeposit: 190, resolutions: [{ kind: "deposit", choice: "revel", explanation: "Miscounted." }] });
  assert.equal(both.ok, true, both.message);
  assert.deepEqual(R.parseVarianceResolution(both.varianceText).map((p) => p.kind), ["deposit", "sales"]);
});

test("older weeks without the new rows are read-only", () => {
  const s = setup({ extraTabs: { "2/22/26": weekGrid("2026-02-22", () => SAMPLE_DAY, { legacy: true }) } });
  const r = s.call(s.mgr, "getDailyRecap", { store: "WZ", date: "2026-02-23" });
  assert.equal(r.found, true);
  assert.equal(r.writable, false);
  assert.equal(s.call(s.mgr, "saveDailyRecapNotes", { store: "WZ", date: "2026-02-23", notes: "x" }).error, "recap-layout");
});

test("the review flag clears once yesterday is answered", () => {
  const s = setup();
  assert.deepEqual(s.call(s.mgr, "getDailyRecapStatus", {}).pending, [{ store: "WZ", date: "2026-03-31" }]);
  s.call(s.mgr, "saveDailyRecapNotes", { store: "WZ", date: "2026-03-31", countedDeposit: 200, notes: "All good" });
  s.wz[WEEK]._rows[17][colIndex(2)] = s.cell(18, 2).slice(1);
  assert.equal(s.call(s.mgr, "getDailyRecapStatus", {}).needsReview, false);
  s.wz[WEEK]._rows[14][colIndex(3)] = 500;
  s.h.context.recapForgetStatus_("WZ");
  assert.deepEqual(s.call(s.mgr, "getDailyRecapStatus", {}).pending, [{ store: "WZ", date: "2026-04-01" }]);
});

test("a closed day falls back to the last open day", () => {
  const s = setup({ fill: (key) => (key < "2026-03-31" ? SAMPLE_DAY : key === "2026-03-31" ? { 17: "Closed" } : null) });
  assert.equal(s.call(s.mgr, "getDailyRecap", { store: "WZ" }).date, "2026-03-30");
  const closed = s.call(s.mgr, "getDailyRecap", { store: "WZ", date: "2026-03-31" });
  assert.equal(closed.closed, true);
  assert.equal(closed.needsReview, false);
});
