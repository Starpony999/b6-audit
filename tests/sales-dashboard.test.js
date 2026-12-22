import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import {
  computeMetrics,
  computeQualtricsMetricContext,
  computeRollingYearSummary,
  evaluateLaborPctTarget,
  evaluateSpmhTarget,
  filterGuestComments,
  formatDeltaPct,
  formatHours,
  formatInt,
  formatPct,
  formatStars,
  formatUsd,
  formatUsd2,
  renderSalesDashboard,
  validateSalesPayload,
} from "../js/sales-dashboard.js";
import { paintHome } from "../js/home.js";
import { buildHomeModel } from "../js/home-layout.js";

// Clearly synthetic fixture for tests only — zero real B6 numbers.
function makeSyntheticPayload() {
  return {
    schemaVersion: 1,
    updatedAt: "2026-12-21T17:30:00Z",
    timezone: "America/Chicago",
    stores: {
      WPR: {
        code: "WPR",
        name: "Pizza Ranch Wentzville",
        shortName: "WPR",
        brand: "ranch",
        throughDate: "2026-12-20",
        targets: { spmh: 85, laborPct: 22 },
        daily: [
          {
            date: "2026-12-19",
            netSales: 5000,
            laborDollars: 1100,
            laborHours: 62.5,
            otHours: 4.0,
            tCount: 125,
            laborPending: false,
            ly: { date: "2025-12-20", netSales: 4800, laborDollars: 1104, laborHours: 60.0, tCount: 120 },
          },
          {
            date: "2026-12-20",
            netSales: 6000,
            laborDollars: 1200,
            laborHours: 75.0,
            otHours: 5.5,
            tCount: 150,
            laborPending: false,
            ly: { date: "2025-12-21", netSales: 5500, laborDollars: 1210, laborHours: 70.0, tCount: 140 },
          },
        ],
        weekly: [
          {
            weekStart: "2026-12-14",
            weekEnd: "2026-12-20",
            daysReported: 7,
            partial: false,
            netSales: 40000,
            laborDollars: 8400,
            laborHours: 500,
            otHours: 22.0,
            tCount: 1000,
            ly: { weekStart: "2025-12-15", weekEnd: "2025-12-21", netSales: 38000, laborDollars: 8360, laborHours: 490, tCount: 950 },
          },
        ],
        rollingYear: {
          granularity: "monthly",
          series: [
            { period: "2026-10", label: "Oct '26", netSales: 110000, lyNetSales: 105000 },
            { period: "2026-11", label: "Nov '26", netSales: 120000, lyNetSales: 114000 },
            { period: "2026-12", label: "Dec '26", netSales: 95000, lyNetSales: null },
          ],
        },
        qualtrics: {
          throughDate: "2026-12-20",
          nextExpected: "2026-12-28",
          note: "Sample MTD sentiment note.",
          presets: {
            mtd: {
              label: "This month (MTD)",
              start: "2026-12-01",
              end: "2026-12-20",
              responses: 40,
              totalSurveys: 44,
              metrics: {
                gli: 84.5,
                osat: 82.0,
                value: 79.0,
                buffet_fully_stocked: 81.5,
                cleanliness: 87.0,
                byw: 84.0,
                welcomed_and_appreciated: 90.5,
              },
            },
            lastMonth: {
              label: "Last month",
              start: "2026-11-01",
              end: "2026-11-30",
              responses: 65,
              totalSurveys: 70,
              metrics: { gli: 83.0, osat: 81.0, value: 78.0 },
            },
          },
          intervals: [
            {
              start: "2026-12-14",
              end: "2026-12-20",
              kind: "weekly",
              responses: 12,
              totalSurveys: 13,
              metrics: { gli: 86.0, osat: 83.5 },
            },
          ],
        },
      },
      CPR: {
        code: "CPR",
        name: "Pizza Ranch Cottleville",
        shortName: "CPR",
        brand: "ranch",
        throughDate: "2026-12-20",
        targets: { spmh: 85, laborPct: 22 },
        daily: [
          { date: "2026-12-20", netSales: 6400, laborDollars: 1344, laborHours: 80, otHours: 6.0, tCount: 160, laborPending: false, ly: null },
        ],
        weekly: [
          { weekStart: "2026-12-14", weekEnd: "2026-12-20", daysReported: 7, partial: false, netSales: 42000, laborDollars: 8820, laborHours: 525, otHours: 24, tCount: 1050, ly: null },
        ],
        rollingYear: {
          granularity: "monthly",
          series: [{ period: "2026-11", label: "Nov '26", netSales: 128000, lyNetSales: 120000 }],
        },
        qualtrics: null,
      },
      WZ: {
        code: "WZ",
        name: "Ziggi's Wentzville",
        shortName: "Ziggi's WZ",
        brand: "ziggis",
        throughDate: "2026-12-20",
        targets: { spmh: 75, laborPct: null },
        daily: [
          { date: "2026-12-20", netSales: 3600, laborDollars: null, laborHours: null, otHours: null, tCount: 300, laborPending: true, ly: null },
        ],
        weekly: [
          { weekStart: "2026-12-14", weekEnd: "2026-12-20", daysReported: 7, partial: false, netSales: 24000, laborDollars: 3600, laborHours: 320, otHours: null, tCount: 2000, ly: null },
        ],
        rollingYear: {
          granularity: "weekly",
          series: [
            { period: "2026-12-07", label: "12/7", netSales: 23000, lyNetSales: 21000 },
            { period: "2026-12-14", label: "12/14", netSales: 24000, lyNetSales: 22000 },
          ],
        },
        qualtrics: null,
      },
      SPZ: {
        code: "SPZ",
        name: "Ziggi's St. Peters",
        shortName: "Ziggi's SP",
        brand: "ziggis",
        throughDate: "2026-11-15",
        targets: { spmh: 75, laborPct: null },
        daily: [
          { date: "2026-11-15", netSales: 2100, laborDollars: 336, laborHours: 30, otHours: null, tCount: 175, laborPending: false, ly: null },
        ],
        weekly: [],
        rollingYear: { granularity: "weekly", series: [] },
        qualtrics: null,
      },
    },
  };
}

function bootstrapAndCreateUsers(h) {
  const boot = h.call({
    action: "bootstrapAdmin",
    name: "Owner Admin",
    email: "owner@example.test",
    password: "owner-password-123",
    passwordConfirm: "owner-password-123",
    bootstrapSecret: h.props.BOOTSTRAP_SECRET,
  });
  assert.equal(boot.ok, true);
  const adminToken = boot.token;

  function makeUser(name, email, role, store, storeRoles) {
    const res = h.call({
      action: "addUser",
      token: adminToken,
      name,
      email,
      role,
      store,
      storeRoles,
      password: "user-password-123",
    });
    assert.equal(res.ok, true, "createUser failed for " + email + ": " + JSON.stringify(res));
    const login = h.call({ action: "login", email, password: "user-password-123" });
    assert.equal(login.ok, true);
    if (login.user && login.user.mustChangePassword) {
      const ch = h.call({
        action: "changeOwnPassword",
        token: login.token,
        currentPassword: "user-password-123",
        newPassword: "new-password-456",
        passwordConfirm: "new-password-456",
      });
      assert.equal(ch.ok, true);
    }
    return login.token;
  }

  const dmToken = makeUser("District Mgr", "dm@example.test", "gm", "ALL");
  const wprGmToken = makeUser("WPR GM", "wprgm@example.test", "gm", "WPR");
  const cprGmToken = makeUser("CPR GM", "cprgm@example.test", "gm", "CPR");
  const wzGmToken = makeUser("WZ GM", "wzgm@example.test", "gm", "WZ");
  const mixedToken = makeUser("Mixed User", "mixed@example.test", "gm", "WPR", { WPR: "gm", CPR: "team" });
  const mgrToken = makeUser("Shift Mgr", "mgr@example.test", "manager", "WPR");
  const teamToken = makeUser("Team Member", "team@example.test", "team", "WPR");

  return { adminToken, dmToken, wprGmToken, cprGmToken, wzGmToken, mixedToken, mgrToken, teamToken };
}

test("ingestSalesDashboard rejects unconfigured key, wrong key, and malformed payloads", () => {
  const h = createHarness();
  const payload = makeSyntheticPayload();

  // 1. Key not configured
  const noCfg = h.raw({ action: "ingestSalesDashboard", ingestKey: "anything", payload });
  assert.equal(noCfg.ok, false);
  assert.equal(noCfg.error, "ingest-not-configured");

  // 2. Wrong / missing key
  h.props.SALES_DASH_INGEST_KEY = "super-secret-ingest-key-test";
  const badKey = h.raw({ action: "ingestSalesDashboard", ingestKey: "wrong-key", payload });
  assert.equal(badKey.ok, false);
  assert.equal(badKey.error, "unauthorized");

  const emptyKey = h.raw({ action: "ingestSalesDashboard", payload });
  assert.equal(emptyKey.ok, false);
  assert.equal(emptyKey.error, "unauthorized");

  // 3. Malformed payloads
  const badVer = h.raw({
    action: "ingestSalesDashboard",
    ingestKey: h.props.SALES_DASH_INGEST_KEY,
    payload: { schemaVersion: 2, stores: { WPR: {} } },
  });
  assert.equal(badVer.ok, false);
  assert.equal(badVer.error, "bad-payload");

  const badStore = h.raw({
    action: "ingestSalesDashboard",
    ingestKey: h.props.SALES_DASH_INGEST_KEY,
    payload: { schemaVersion: 1, stores: { INVALID: {} } },
  });
  assert.equal(badStore.ok, false);
  assert.equal(badStore.error, "bad-payload");

  const badDaily = h.raw({
    action: "ingestSalesDashboard",
    ingestKey: h.props.SALES_DASH_INGEST_KEY,
    payload: { schemaVersion: 1, stores: { WPR: { daily: "not-an-array" } } },
  });
  assert.equal(badDaily.ok, false);
  assert.equal(badDaily.error, "bad-payload");
});

test("ingestSalesDashboard persists private Drive JSON, updates SalesDashMeta, and supports merge mode", () => {
  const h = createHarness();
  h.props.SALES_DASH_INGEST_KEY = "test-ingest-secret-123";
  const payload = makeSyntheticPayload();

  const res = h.raw({
    action: "ingestSalesDashboard",
    ingestKey: h.props.SALES_DASH_INGEST_KEY,
    payload,
  });
  assert.equal(res.ok, true);
  assert.equal(res.updatedAt, "2026-12-21T17:30:00Z");
  assert.deepEqual(res.stores, ["WPR", "CPR", "WZ", "SPZ"]);
  assert.equal(res.throughDates.WPR, "2026-12-20");
  assert.equal(res.throughDates.SPZ, "2026-11-15");
  assert.ok(h.props.SALES_DASH_FILE_ID, "should auto-save SALES_DASH_FILE_ID");
  assert.equal(h.driveFiles.size, 1);

  // Meta tab written
  const metaSheet = h.sheets.SalesDashMeta;
  assert.ok(metaSheet, "SalesDashMeta tab should exist");
  assert.equal(metaSheet._rows[1][0], "2026-12-21T17:30:00Z");

  // Merge mode updates only WZ while keeping WPR, CPR, SPZ
  const mergeRes = h.raw({
    action: "ingestSalesDashboard",
    ingestKey: h.props.SALES_DASH_INGEST_KEY,
    mode: "merge",
    payload: {
      schemaVersion: 1,
      updatedAt: "2026-12-21T18:00:00Z",
      stores: {
        WZ: Object.assign({}, payload.stores.WZ, { throughDate: "2026-12-21" }),
      },
    },
  });
  assert.equal(mergeRes.ok, true);
  assert.equal(h.driveFiles.size, 1, "should reuse existing Drive file");
  assert.deepEqual(mergeRes.stores, ["WPR", "CPR", "WZ", "SPZ"]);
  assert.equal(mergeRes.throughDates.WZ, "2026-12-21");
  assert.equal(mergeRes.throughDates.WPR, "2026-12-20");
});

test("getSalesDashboard enforces auth, role permissions, and strict server-side store scoping", () => {
  const h = createHarness();
  const users = bootstrapAndCreateUsers(h);

  // Unauthenticated rejected
  const noTok = h.raw({ action: "getSalesDashboard" });
  assert.equal(noTok.ok, false);
  assert.equal(noTok.error, "unauthorized");

  const badTok = h.raw({ action: "getSalesDashboard", token: "bogus-token" });
  assert.equal(badTok.ok, false);
  assert.equal(badTok.error, "unauthorized");

  // Before ingest: configured: false for authorized user
  const preIngest = h.call({ action: "getSalesDashboard", token: users.adminToken });
  assert.equal(preIngest.ok, true);
  assert.equal(preIngest.configured, false);
  assert.deepEqual(preIngest.authorizedStores, ["WPR", "CPR", "WZ", "SPZ"]);

  // Ingest full 4-store snapshot
  h.props.SALES_DASH_INGEST_KEY = "test-key-xyz";
  const ing = h.raw({
    action: "ingestSalesDashboard",
    ingestKey: h.props.SALES_DASH_INGEST_KEY,
    payload: makeSyntheticPayload(),
  });
  assert.equal(ing.ok, true);

  // Owner/Admin -> all 4 stores
  const adminRes = h.call({ action: "getSalesDashboard", token: users.adminToken });
  assert.equal(adminRes.ok, true);
  assert.equal(adminRes.configured, true);
  assert.deepEqual(adminRes.authorizedStores, ["WPR", "CPR", "WZ", "SPZ"]);
  assert.deepEqual(Object.keys(adminRes.stores).sort(), ["CPR", "SPZ", "WPR", "WZ"]);

  // DM / CFO (gm with ALL stores) -> all 4 stores
  const dmRes = h.call({ action: "getSalesDashboard", token: users.dmToken });
  assert.equal(dmRes.ok, true);
  assert.deepEqual(dmRes.authorizedStores, ["WPR", "CPR", "WZ", "SPZ"]);
  assert.deepEqual(Object.keys(dmRes.stores).sort(), ["CPR", "SPZ", "WPR", "WZ"]);

  // WPR GM -> ONLY WPR (no other store leaked in response!)
  const wprRes = h.call({ action: "getSalesDashboard", token: users.wprGmToken });
  assert.equal(wprRes.ok, true);
  assert.deepEqual(wprRes.authorizedStores, ["WPR"]);
  assert.deepEqual(Object.keys(wprRes.stores), ["WPR"]);
  assert.equal(wprRes.stores.CPR, undefined);
  assert.equal(wprRes.stores.WZ, undefined);
  assert.equal(wprRes.stores.SPZ, undefined);

  // CPR GM -> ONLY CPR
  const cprRes = h.call({ action: "getSalesDashboard", token: users.cprGmToken });
  assert.equal(cprRes.ok, true);
  assert.deepEqual(cprRes.authorizedStores, ["CPR"]);
  assert.deepEqual(Object.keys(cprRes.stores), ["CPR"]);

  // Ziggi's WZ GM -> ONLY WZ
  const wzRes = h.call({ action: "getSalesDashboard", token: users.wzGmToken });
  assert.equal(wzRes.ok, true);
  assert.deepEqual(wzRes.authorizedStores, ["WZ"]);
  assert.deepEqual(Object.keys(wzRes.stores), ["WZ"]);

  // Mixed-role user (gm at WPR, team at CPR) -> ONLY WPR!
  const mixedRes = h.call({ action: "getSalesDashboard", token: users.mixedToken });
  assert.equal(mixedRes.ok, true);
  assert.deepEqual(mixedRes.authorizedStores, ["WPR"]);
  assert.deepEqual(Object.keys(mixedRes.stores), ["WPR"]);

  // Manager and Team Member -> forbidden
  const mgrRes = h.call({ action: "getSalesDashboard", token: users.mgrToken });
  assert.equal(mgrRes.ok, false);
  assert.equal(mgrRes.error, "forbidden");

  const teamRes = h.call({ action: "getSalesDashboard", token: users.teamToken });
  assert.equal(teamRes.ok, false);
  assert.equal(teamRes.error, "forbidden");

  // View-As preview: Admin viewing as WPR GM sees ONLY WPR
  const viewAsRes = h.call({
    action: "getSalesDashboard",
    token: users.adminToken,
    viewAs: { role: "gm", stores: ["WPR"] },
  });
  assert.equal(viewAsRes.ok, true);
  assert.deepEqual(viewAsRes.authorizedStores, ["WPR"]);
  assert.deepEqual(Object.keys(viewAsRes.stores), ["WPR"]);
});

test("computeMetrics handles real LY, missing LY, laborPending, and division-by-zero safely", () => {
  // Real LY present
  const m1 = computeMetrics({
    netSales: 6000,
    laborDollars: 1200,
    laborHours: 75,
    otHours: 5.5,
    tCount: 150,
    ly: { netSales: 5000, laborDollars: 1100, laborHours: 62.5, tCount: 125 },
  });
  assert.equal(m1.laborPending, false);
  assert.equal(m1.laborPct, 20);
  assert.equal(m1.spmh, 80);
  assert.equal(m1.avgTicket, 40);
  assert.ok(Math.abs(m1.ly.netSalesPct - 20) < 1e-9);
  assert.equal(formatDeltaPct(m1.ly.netSalesPct), "+20.0% vs LY");
  assert.ok(Math.abs(m1.ly.laborPctPts - (-2)) < 0.001);

  // Missing LY stays null (never 0% or NaN)
  const m2 = computeMetrics({ netSales: 4000, laborDollars: 800, laborHours: 50, tCount: 100, ly: null });
  assert.equal(m2.ly, null);
  assert.equal(formatDeltaPct(null), "");

  // Labor pending (Ziggi's before weekly labor PDF)
  const m3 = computeMetrics({ netSales: 3600, laborDollars: null, laborHours: null, tCount: 300, laborPending: true });
  assert.equal(m3.laborPending, true);
  assert.equal(m3.laborPct, null);
  assert.equal(m3.spmh, null);
  assert.equal(m3.avgTicket, 12);

  // Division by zero guarded
  const m4 = computeMetrics({ netSales: 0, laborDollars: 0, laborHours: 0, tCount: 0 });
  assert.equal(m4.laborPct, null);
  assert.equal(m4.spmh, null);
  assert.equal(m4.avgTicket, null);
  assert.equal(formatUsd(null), "—");
  assert.equal(formatUsd2(m4.spmh), "—");
  assert.equal(formatPct(m4.laborPct), "—");
  assert.equal(formatHours(null), "—");
  assert.equal(formatInt(m4.tCount), "—");
});

test("validateSalesPayload accepts valid 4-store snapshot and flags errors", () => {
  const ok = validateSalesPayload(makeSyntheticPayload());
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.errors, []);

  const bad = validateSalesPayload({ schemaVersion: 99, stores: { BOGUS: { daily: "nope" } } });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length >= 2);
});

test("Home page mounts Sales & Labor for authorized users and hides store switcher for single-store GMs", () => {
  installDom();
  const root = document.createElement("div");
    const payload = makeSyntheticPayload();
    const stores = [
      { code: "WPR", label: "Pizza Ranch Wentzville" },
      { code: "CPR", label: "Pizza Ranch Cottleville" },
      { code: "WZ", label: "Ziggi's Wentzville" },
      { code: "SPZ", label: "Ziggi's St. Peters" },
    ];
    const model = buildHomeModel({
      user: { name: "Chad Admin", email: "chad@example.test", role: "admin" },
      stores,
      todos: [],
      paused: [],
      certs: [],
      today: "2026-12-21",
      hour: 10,
      canCerts: true,
      canAudits: true,
      canTodos: true,
      canLogs: true,
      logs: [],
    });

    // 1. Authorized multi-store user -> sees panel + 4 store chips
    paintHome(root, model, {
      user: { name: "Chad Admin", email: "chad@example.test", role: "admin" },
      stores,
      storage: null,
      layout: "today",
      canSales: true,
      salesData: {
        ok: true,
        configured: true,
        updatedAt: payload.updatedAt,
        authorizedStores: ["WPR", "CPR", "WZ", "SPZ"],
        stores: payload.stores,
      },
    });
    const panel = root.querySelector("#homeSalesDashboard");
    assert.ok(panel, "Sales & Labor panel should mount on Home");
    const chips = panel.querySelectorAll(".sales-store-chip");
    assert.equal(chips.length, 4, "Admin should see all 4 store chips");

    // Expand Trends & Guest Sentiment
    const expandBtn = panel.querySelector(".sales-expand-btn");
    assert.ok(expandBtn);
    expandBtn.click();
    assert.ok(panel.querySelector(".sales-chart-svg"), "Rolling-year SVG chart should render when expanded");
    assert.ok(panel.querySelector(".sales-q-summary"), "Qualtrics sentiment should render for WPR");

    // 2. Single-store GM -> NO store switcher chips!
    const gmHost = document.createElement("section");
    renderSalesDashboard(gmHost, {
      data: {
        ok: true,
        configured: true,
        updatedAt: payload.updatedAt,
        authorizedStores: ["WPR"],
        stores: { WPR: payload.stores.WPR },
      },
    });
    assert.equal(gmHost.querySelectorAll(".sales-store-chip").length, 0, "Single-store GM must NOT see store switcher");
    assert.ok(gmHost.querySelector(".sales-store-single"), "Single-store GM sees their store badge");

    // 3. Unauthorized user (canSales: false) -> NO panel on Home
    const root2 = document.createElement("div");
    paintHome(root2, model, {
      user: { name: "Team Member", email: "team@example.test", role: "team" },
      stores: [stores[0]],
      storage: null,
      layout: "today",
      canSales: false,
    });
    assert.equal(root2.querySelector("#homeSalesDashboard"), null, "Unauthorized user must not see Sales & Labor panel");

});

test("computeRollingYearSummary calculates YoY headline, 3-mo/4-wk momentum, and no-LY yoyStarts note", () => {
  // Monthly series with 6 months (last 3 vs prior 3 -> Improving) and overlapping LY
  const monthly = computeRollingYearSummary({
    granularity: "monthly",
    series: [
      { period: "2026-06", label: "Jun", netSales: 100000, lyNetSales: 95000 },
      { period: "2026-07", label: "Jul", netSales: 100000, lyNetSales: 95000 },
      { period: "2026-08", label: "Aug", netSales: 100000, lyNetSales: 95000 },
      { period: "2026-09", label: "Sep", netSales: 110000, lyNetSales: 100000 },
      { period: "2026-10", label: "Oct", netSales: 110000, lyNetSales: 100000 },
      { period: "2026-11", label: "Nov", netSales: 110000, lyNetSales: null },
    ],
  });
  assert.equal(monthly.overlapCount, 5);
  // Overlap: cur = 520,000, ly = 485,000 -> +7.216%
  assert.ok(Math.abs(monthly.yoyPct - ((520000 / 485000 - 1) * 100)) < 1e-6);
  assert.equal(monthly.momentum.label, "Improving");
  assert.equal(monthly.momentum.direction, "up");
  assert.equal(monthly.momentum.periodLabel, "3-mo");
  assert.ok(Math.abs(monthly.momentum.pct - 10) < 1e-6);

  // Weekly series with no LY (Ziggi's WZ opened Jan 2026) and softening 4-wk trend
  const weeklyNoLy = computeRollingYearSummary({
    granularity: "weekly",
    yoyStarts: "Jan 2027",
    note: "Opened Jan 2026 — YoY starts Jan 2027",
    series: [
      { period: "W1", netSales: 10000, lyNetSales: null },
      { period: "W2", netSales: 10000, lyNetSales: null },
      { period: "W3", netSales: 10000, lyNetSales: null },
      { period: "W4", netSales: 10000, lyNetSales: null },
      { period: "W5", netSales: 9500, lyNetSales: null },
      { period: "W6", netSales: 9500, lyNetSales: null },
      { period: "W7", netSales: 9500, lyNetSales: null },
      { period: "W8", netSales: 9500, lyNetSales: null },
    ],
  });
  assert.equal(weeklyNoLy.overlapCount, 0);
  assert.equal(weeklyNoLy.yoyPct, null);
  assert.equal(weeklyNoLy.note, "Opened Jan 2026 — YoY starts Jan 2027");
  assert.equal(weeklyNoLy.momentum.label, "Softening");
  assert.equal(weeklyNoLy.momentum.direction, "down");
  assert.equal(weeklyNoLy.momentum.periodLabel, "4-wk");
  assert.ok(Math.abs(weeklyNoLy.momentum.pct - (-5)) < 1e-6);

  // Fallback yoyStarts label when note omitted
  const wzFallback = computeRollingYearSummary({
    granularity: "weekly",
    yoyStarts: "Jan 2027",
    series: [{ period: "W1", netSales: 8000, lyNetSales: null }],
  });
  assert.equal(wzFallback.yoyPct, null);
  assert.equal(wzFallback.note, "YoY starts Jan 2027");
  assert.equal(wzFallback.momentum, null);
});

test("evaluateLaborPctTarget and evaluateSpmhTarget enforce green/amber/red thresholds and omit null targets", () => {
  // Labor % (lower is better)
  assert.equal(evaluateLaborPctTarget(21.5, null), null);
  assert.equal(evaluateLaborPctTarget(null, 22), null);
  const lpGood = evaluateLaborPctTarget(21.4, 22);
  assert.equal(lpGood.status, "good");
  assert.ok(lpGood.label.includes("On target"));

  const lpWarn = evaluateLaborPctTarget(23.2, 22);
  assert.equal(lpWarn.status, "warn");
  assert.equal(lpWarn.label, "+1.2 pts vs 22.0%");

  const lpBad = evaluateLaborPctTarget(24.0, 22);
  assert.equal(lpBad.status, "bad");
  assert.equal(lpBad.label, "+2.0 pts vs 22.0%");

  // SPMH (higher is better)
  assert.equal(evaluateSpmhTarget(68, null), null);
  assert.equal(evaluateSpmhTarget(null, 65), null);
  const sGood = evaluateSpmhTarget(68.5, 65);
  assert.equal(sGood.status, "good");
  assert.equal(sGood.label, "Above $65 goal");

  const sWarn = evaluateSpmhTarget(62.6, 65);
  assert.equal(sWarn.status, "warn");
  assert.equal(sWarn.label, "-$2.40 vs $65");

  const sBad = evaluateSpmhTarget(60.0, 65);
  assert.equal(sBad.status, "bad");
  assert.equal(sBad.label, "-$5.00 vs $65");
});

test("computeQualtricsMetricContext merges peerAvg, ranks, peerCount, and storeAvg null-safely", () => {
  const qualtrics = {
    peerGroupLabel: "23-store peer avg",
    peerCount: 23,
    storeAvg: { gli: 80.1, osat: 81.0 },
  };
  const preset = {
    ranks: { gli: 1 },
    peerAvg: { gli: 77.4, osat: null },
  };

  const gli = computeQualtricsMetricContext("gli", 94.9, preset, qualtrics);
  assert.equal(gli.rank, 1);
  assert.equal(gli.peerCount, 23);
  assert.equal(gli.peerGroupLabel, "23-store peer avg");
  assert.equal(gli.peerAvg, 77.4);
  assert.ok(Math.abs(gli.peerDeltaPts - 17.5) < 1e-6);
  assert.equal(gli.storeAvg, 80.1);
  assert.ok(Math.abs(gli.storeDeltaPts - 14.8) < 1e-6);

  // Null peerAvg stays null (never 0% or NaN)
  const osat = computeQualtricsMetricContext("osat", 82.0, preset, qualtrics);
  assert.equal(osat.rank, null);
  assert.equal(osat.peerAvg, null);
  assert.equal(osat.peerDeltaPts, null);
  assert.equal(osat.storeAvg, 81.0);
  assert.ok(Math.abs(osat.storeDeltaPts - 1.0) < 1e-6);
});

test("filterGuestComments filters by store, selected day/week, and provides recent fallback", () => {
  const comments = [
    { commentId: "c1", store: "WPR", date: "2026-12-20", source: "Qualtrics", rating: 5, ratingMax: 5, comment: "Hot pizza and super clean buffet." },
    { commentId: "c2", store: "WPR", date: "2026-12-16", source: "Google", rating: 4, ratingMax: 5, comment: "Friendly team, quick refill on chicken." },
    { commentId: "c3", store: "WPR", date: "2026-12-05", source: "Facebook", rating: 5, ratingMax: 5, comment: "Great family night." },
    { commentId: "c4", store: "CPR", date: "2026-12-20", source: "Qualtrics", rating: 5, ratingMax: 5, comment: "Cottleville comment must not bleed into WPR." },
  ];

  // Daily match
  const daily = filterGuestComments(comments, "WPR", "daily", { date: "2026-12-20" });
  assert.equal(daily.period.length, 1);
  assert.equal(daily.period[0].commentId, "c1");
  assert.equal(daily.recent.length, 3);
  assert.ok(daily.recent.every((c) => c.store === "WPR"));

  // Weekly match (Dec 14..20)
  const weekly = filterGuestComments(comments, "WPR", "weekly", { weekStart: "2026-12-14", weekEnd: "2026-12-20" });
  assert.equal(weekly.period.length, 2);
  assert.deepEqual(weekly.period.map((c) => c.commentId), ["c1", "c2"]);

  // Day with 0 comments -> period empty, recent populated
  const emptyDay = filterGuestComments(comments, "WPR", "daily", { date: "2026-12-19" });
  assert.equal(emptyDay.period.length, 0);
  assert.equal(emptyDay.recent.length, 3);

  // Stars formatting
  assert.equal(formatStars(5, 5), "★★★★★ 5/5");
  assert.equal(formatStars(3, 5), "★★★☆☆ 3/5");
  assert.equal(formatStars(null, 5), "");
});

test("GuestComments Sheet setup is idempotent and ingestGuestComments enforces auth, blank skip, PII stripping, dedupe, and sentiment", () => {
  const h = createHarness();

  // 1. setupSheet creates GuestComments with exact headers and is idempotent
  const setup1 = h.context.setupSheet();
  assert.equal(setup1.ok, true);
  assert.ok(h.sheets.GuestComments, "GuestComments tab should exist");
  assert.deepEqual(h.sheets.GuestComments.getDataRange().getValues()[0], [
    "commentId",
    "store",
    "date",
    "source",
    "rating",
    "ratingMax",
    "comment",
    "reviewerName",
    "employeeMentioned",
    "sentiment",
    "ingestedAt",
  ]);

  // 2. Auth checks on ingestGuestComments
  const noKey = h.raw({ action: "ingestGuestComments", comments: [] });
  assert.equal(noKey.ok, false);
  assert.equal(noKey.error, "ingest-not-configured");

  h.props.SALES_DASH_INGEST_KEY = "comments-secret-key-999";
  const badKey = h.raw({ action: "ingestGuestComments", ingestKey: "wrong", comments: [] });
  assert.equal(badKey.ok, false);
  assert.equal(badKey.error, "unauthorized");

  // 3. Ingest with blank text, PII (email & phone), duplicate in same batch, and sentiment inference
  const res1 = h.raw({
    action: "ingestGuestComments",
    ingestKey: h.props.SALES_DASH_INGEST_KEY,
    comments: [
      {
        store: "WPR",
        date: "2026-12-20",
        source: "Qualtrics",
        rating: 5,
        ratingMax: 5,
        comment: "Awesome buffet! Reach me at guest@example.com or 636-555-1234.",
        reviewerName: "Alex (alex@test.org)",
        employeeMentioned: "Jordan",
      },
      {
        store: "WPR",
        date: "2026-12-20",
        source: "Qualtrics",
        rating: 5,
        ratingMax: 5,
        // Exact duplicate of first entry -> should be deduped
        comment: "Awesome buffet! Reach me at guest@example.com or 636-555-1234.",
      },
      {
        store: "WPR",
        date: "2026-12-19",
        source: "Google",
        rating: 5,
        comment: "   ", // Blank text -> skippedBlank
      },
      {
        store: "CPR",
        date: "2026-12-20",
        source: "Google",
        rating: 2,
        ratingMax: 5,
        comment: "Wait was a bit long at dinner.",
        reviewerName: "Sam R.",
      },
      {
        store: "WZ",
        date: "2026-12-18",
        source: "Google",
        rating: 3,
        ratingMax: 5,
        comment: "Coffee was good, drive-thru moved okay.",
      },
    ],
  });
  assert.equal(res1.ok, true);
  assert.equal(res1.added, 3);
  assert.equal(res1.skippedDuplicates, 1);
  assert.equal(res1.skippedBlank, 1);
  assert.equal(res1.total, 3);

  // Verify PII stripped and sentiment inferred in stored sheet rows
  const storedRows = h.sheets.GuestComments.getDataRange().getValues().slice(1);
  assert.equal(storedRows.length, 3);
  assert.ok(!storedRows[0][6].includes("guest@example.com"), "Email must be redacted from comment");
  assert.ok(!storedRows[0][6].includes("636-555-1234"), "Phone must be redacted from comment");
  assert.ok(!storedRows[0][7].includes("alex@test.org"), "Email must be redacted from reviewerName");
  assert.equal(storedRows[0][9], "positive");
  assert.equal(storedRows[1][9], "negative");
  assert.equal(storedRows[2][9], "neutral");

  // 4. Re-running setupSheet must NEVER wipe existing rows
  h.context.setupSheet();
  assert.equal(h.sheets.GuestComments.getDataRange().getValues().length, 4, "Header + 3 rows preserved");

  // 5. Re-ingesting the same commentId is skipped cleanly
  const res2 = h.raw({
    action: "ingestGuestComments",
    ingestKey: h.props.SALES_DASH_INGEST_KEY,
    comments: [
      {
        store: "CPR",
        date: "2026-12-20",
        source: "Google",
        rating: 2,
        ratingMax: 5,
        comment: "Wait was a bit long at dinner.",
      },
    ],
  });
  assert.equal(res2.ok, true);
  assert.equal(res2.added, 0);
  assert.equal(res2.skippedDuplicates, 1);
  assert.equal(res2.total, 3);
});

test("getSalesDashboard scopes GuestComments strictly to authorized stores on the server", () => {
  const h = createHarness();
  const users = bootstrapAndCreateUsers(h);
  h.props.SALES_DASH_INGEST_KEY = "scope-secret-key";

  h.raw({
    action: "ingestSalesDashboard",
    ingestKey: h.props.SALES_DASH_INGEST_KEY,
    payload: makeSyntheticPayload(),
  });
  h.raw({
    action: "ingestGuestComments",
    ingestKey: h.props.SALES_DASH_INGEST_KEY,
    comments: [
      { store: "WPR", date: "2026-12-20", source: "Qualtrics", rating: 5, comment: "WPR comment" },
      { store: "CPR", date: "2026-12-20", source: "Google", rating: 4, comment: "CPR comment" },
      { store: "WZ", date: "2026-12-19", source: "Google", rating: 5, comment: "WZ comment" },
    ],
  });

  // Admin gets all 3 comments
  const adminRes = h.call({ action: "getSalesDashboard", token: users.adminToken });
  assert.equal(adminRes.ok, true);
  assert.equal(adminRes.comments.length, 3);

  // WPR GM gets ONLY WPR comments (never CPR or WZ!)
  const wprRes = h.call({ action: "getSalesDashboard", token: users.wprGmToken });
  assert.equal(wprRes.ok, true);
  assert.equal(wprRes.comments.length, 1);
  assert.equal(wprRes.comments[0].store, "WPR");
  assert.equal(wprRes.comments[0].comment, "WPR comment");

  // CPR GM gets ONLY CPR comments
  const cprRes = h.call({ action: "getSalesDashboard", token: users.cprGmToken });
  assert.equal(cprRes.ok, true);
  assert.equal(cprRes.comments.length, 1);
  assert.equal(cprRes.comments[0].store, "CPR");
});

test("renderSalesDashboard renders target pills, YoY headline, Qualtrics peer ticks/ranks, and Guest Comments carousel", () => {
  installDom();
  const payload = makeSyntheticPayload();
  // Enrich WPR with context benchmarks
  payload.stores.WPR.targets = { spmh: 65, laborPct: 22 };
  payload.stores.WPR.rollingYear = {
    granularity: "monthly",
    series: [
      { period: "2026-06", label: "Jun", netSales: 100000, lyNetSales: 94000 },
      { period: "2026-07", label: "Jul", netSales: 102000, lyNetSales: 96000 },
      { period: "2026-08", label: "Aug", netSales: 104000, lyNetSales: 98000 },
      { period: "2026-09", label: "Sep", netSales: 110000, lyNetSales: 102000 },
      { period: "2026-10", label: "Oct", netSales: 112000, lyNetSales: 105000 },
      { period: "2026-11", label: "Nov", netSales: 115000, lyNetSales: 108000 },
    ],
  };
  payload.stores.WPR.qualtrics.peerGroupLabel = "23-store peer avg";
  payload.stores.WPR.qualtrics.peerCount = 23;
  payload.stores.WPR.qualtrics.storeAvg = { gli: 81.0, osat: 80.5 };
  payload.stores.WPR.qualtrics.presets.mtd.ranks = { gli: 1, osat: 2 };
  payload.stores.WPR.qualtrics.presets.mtd.peerAvg = { gli: 77.4, osat: 79.6 };

  const host = document.createElement("section");
  const ctrl = renderSalesDashboard(host, {
    initialExpanded: true,
    data: {
      ok: true,
      configured: true,
      updatedAt: payload.updatedAt,
      authorizedStores: ["WPR", "WZ"],
      stores: { WPR: payload.stores.WPR, WZ: payload.stores.WZ },
      comments: [
        { commentId: "gc1", store: "WPR", date: "2026-12-20", source: "Qualtrics", rating: 5, ratingMax: 5, comment: "Spotless buffet and warm staff!", reviewerName: "Taylor M." },
        { commentId: "gc2", store: "WPR", date: "2026-12-20", source: "Google", rating: 4, ratingMax: 5, comment: "Quick service and hot pizza.", reviewerName: "Casey P." },
      ],
    },
  });

  // Target status pills on Labor % & SPMH
  const pills = host.querySelectorAll(".sales-target-pill");
  assert.equal(pills.length, 2, "Should render Labor % and SPMH target pills");

  // YoY headline & momentum on Rolling-Year chart
  assert.ok(host.querySelector(".sales-ry-yoy"), "YoY headline pill should render");
  assert.ok(host.querySelector(".sales-ry-momentum"), "Momentum badge should render");

  // Qualtrics rank chip & peer tick markers
  assert.ok(host.querySelector(".sales-q-rank-chip"), "Qualtrics rank chip should render");
  assert.ok(host.querySelector(".sales-q-peer-tick"), "Qualtrics peer avg tick mark should render");

  // Guest Comments carousel
  assert.ok(host.querySelector(".sales-comments-card"), "Guest Comments carousel should render");
  assert.equal(host.querySelector(".sales-comments-count").textContent, "1 of 2");
  assert.ok(host.querySelector(".sales-comment-quote").textContent.includes("Spotless buffet"));

  // Next button advances to comment 2
  const nextBtn = host.querySelectorAll(".sales-comment-btn")[1];
  nextBtn.click();
  assert.equal(host.querySelector(".sales-comments-count").textContent, "2 of 2");
  assert.ok(host.querySelector(".sales-comment-quote").textContent.includes("Quick service"));

  // Switch to WZ (no comments, null laborPct target) -> clean empty state & no fabricated laborPct pill
  const wzChip = host.querySelectorAll(".sales-store-chip")[1];
  wzChip.click();
  assert.ok(host.querySelector(".sales-comments-empty").textContent.includes("No guest comments loaded"));

  ctrl.destroy();
});

// ---------------------------------------------------------------------------
// Reliability: lock-free reads, script cache, and client-side retry.
// All fixtures below are synthetic.
// ---------------------------------------------------------------------------

function codedError(code, message) {
  const err = new Error(message || code);
  err.code = code;
  return err;
}

function syntheticDashboardResponse() {
  const payload = makeSyntheticPayload();
  return {
    ok: true,
    configured: true,
    updatedAt: payload.updatedAt,
    authorizedStores: ["WPR"],
    stores: { WPR: payload.stores.WPR },
    comments: [],
  };
}

test("getSalesDashboard is a lock-free read action", () => {
  const h = createHarness();
  assert.equal(h.context.isReadAction_("getSalesDashboard"), true);

  const users = bootstrapAndCreateUsers(h);
  h.props.SALES_DASH_INGEST_KEY = "lock-test-key";
  assert.equal(h.raw({ action: "ingestSalesDashboard", ingestKey: "lock-test-key", payload: makeSyntheticPayload() }).ok, true);

  // Hold the script lock the way a slow write would.
  const lock = h.context.LockService.getScriptLock();
  lock.waitLock();
  try {
    const res = h.raw({ action: "getSalesDashboard", token: users.adminToken });
    assert.equal(res.ok, true, "dashboard read must not wait on the write lock: " + JSON.stringify(res));
    assert.equal(res.configured, true);
  } finally {
    lock.releaseLock();
  }
});

test("Sales & Labor snapshot is served from cached chunks and refreshed by ingest", () => {
  const h = createHarness();
  const users = bootstrapAndCreateUsers(h);
  h.props.SALES_DASH_INGEST_KEY = "cache-test-key";
  const payload = makeSyntheticPayload();

  let driveReads = 0;
  const realGetFile = h.context.DriveApp.getFileById;
  h.context.DriveApp.getFileById = function (id) {
    driveReads += 1;
    return realGetFile.call(h.context.DriveApp, id);
  };

  assert.equal(h.raw({ action: "ingestSalesDashboard", ingestKey: "cache-test-key", payload }).ok, true);
  // Ingest writes the cache, so the first read should not touch Drive.
  const readsAfterIngest = driveReads;
  const first = h.call({ action: "getSalesDashboard", token: users.adminToken });
  assert.equal(first.ok, true);
  assert.equal(first.configured, true);
  assert.equal(driveReads, readsAfterIngest, "warm cache should skip DriveApp.getFileById");
  assert.ok(h.cache.has("salesDash:v1:meta"), "cache meta key should exist");

  // Cold cache: drop it, read once from Drive, then it is warm again.
  h.context.clearCachedSalesDashboardJson_();
  assert.equal(h.cache.has("salesDash:v1:meta"), false);
  const cold = h.call({ action: "getSalesDashboard", token: users.adminToken });
  assert.equal(cold.configured, true);
  assert.equal(driveReads, readsAfterIngest + 1);
  h.call({ action: "getSalesDashboard", token: users.adminToken });
  assert.equal(driveReads, readsAfterIngest + 1, "second read should be served from cache");

  // A fresh push replaces the cached snapshot immediately.
  const next = makeSyntheticPayload();
  next.updatedAt = "2026-12-22T17:30:00Z";
  next.stores.WPR.throughDate = "2026-12-21";
  assert.equal(h.raw({ action: "ingestSalesDashboard", ingestKey: "cache-test-key", payload: next }).ok, true);
  const fresh = h.call({ action: "getSalesDashboard", token: users.wprGmToken });
  assert.equal(fresh.updatedAt, "2026-12-22T17:30:00Z");
  assert.equal(fresh.stores.WPR.throughDate, "2026-12-21");

  // Multi-chunk payloads round-trip through the cache.
  const big = JSON.stringify({ schemaVersion: 1, stores: {}, pad: "x".repeat(170000) });
  h.context.putCachedSalesDashboardJson_(big);
  assert.equal(h.cache.get("salesDash:v1:meta").v, "3");
  assert.equal(h.context.getCachedSalesDashboardJson_(), big);
  // Missing chunk => cache miss, not a partial string.
  h.cache.delete("salesDash:v1:1");
  assert.equal(h.context.getCachedSalesDashboardJson_(), null);

  // Missing SALES_DASH_FILE_ID falls back to SalesDashMeta row 2, column 5.
  const fileId = h.props.SALES_DASH_FILE_ID;
  delete h.props.SALES_DASH_FILE_ID;
  h.context.clearCachedSalesDashboardJson_();
  const fallback = h.call({ action: "getSalesDashboard", token: users.adminToken });
  assert.equal(fallback.configured, true);
  assert.equal(fallback.updatedAt, "2026-12-22T17:30:00Z");
  h.props.SALES_DASH_FILE_ID = fileId;

  // Cache errors are swallowed and the dashboard still loads from Drive.
  const realCache = h.context.CacheService.getScriptCache;
  h.context.CacheService.getScriptCache = () => { throw new Error("cache unavailable"); };
  try {
    const noCache = h.call({ action: "getSalesDashboard", token: users.adminToken });
    assert.equal(noCache.ok, true);
    assert.equal(noCache.configured, true);
    assert.equal(h.raw({ action: "ingestSalesDashboard", ingestKey: "cache-test-key", payload }).ok, true);
  } finally {
    h.context.CacheService.getScriptCache = realCache;
  }
});

test("getSalesDashboard still answers when GuestComments cannot be read", () => {
  const h = createHarness();
  const users = bootstrapAndCreateUsers(h);
  h.props.SALES_DASH_INGEST_KEY = "comments-test-key";
  assert.equal(h.raw({ action: "ingestSalesDashboard", ingestKey: "comments-test-key", payload: makeSyntheticPayload() }).ok, true);
  assert.equal(h.raw({
    action: "ingestGuestComments",
    ingestKey: "comments-test-key",
    comments: [
      { store: "WPR", date: "2026-12-20", source: "Google", rating: 5, comment: "Synthetic WPR comment" },
      { store: "CPR", date: "2026-12-20", source: "Google", rating: 4, comment: "Synthetic CPR comment" },
    ],
  }).added, 2);

  const admin = h.call({ action: "getSalesDashboard", token: users.adminToken });
  assert.equal(admin.comments.length, 2);
  assert.ok(h.cache.has("guestComments:v1"), "guest comment rows should be cached");
  // Cached rows are still scoped per viewer.
  const wpr = h.call({ action: "getSalesDashboard", token: users.wprGmToken });
  assert.deepEqual(wpr.comments.map((c) => c.store), ["WPR"]);

  // New comments clear the cache.
  h.raw({
    action: "ingestGuestComments",
    ingestKey: "comments-test-key",
    comments: [{ store: "WZ", date: "2026-12-20", source: "Google", rating: 5, comment: "Synthetic WZ comment" }],
  });
  assert.equal(h.cache.has("guestComments:v1"), false);
  assert.equal(h.call({ action: "getSalesDashboard", token: users.adminToken }).comments.length, 3);

  // A transient GuestComments failure degrades to an empty list.
  h.cache.delete("guestComments:v1");
  h.context.readGuestCommentsForStores_ = () => { throw new Error("sheet temporarily unavailable"); };
  const degraded = h.raw({ action: "getSalesDashboard", token: users.adminToken });
  assert.equal(degraded.ok, true);
  assert.equal(degraded.configured, true);
  assert.deepEqual(degraded.comments, []);
  assert.ok(degraded.stores.WPR);
});

test("renderSalesDashboard retries transient errors quietly and shows a friendly message if they persist", async (t) => {
  installDom();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const settle = async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); };
  const offlineMessage = "Couldn't reach the audit service. Check the link in js/config.js, and that the script is deployed as Anyone.";

  // 1. offline then busy, then success: no error box is shown in between.
  {
    const host = document.createElement("section");
    const outcomes = [
      () => Promise.reject(codedError("offline", offlineMessage)),
      () => Promise.reject(codedError("busy", "The app is busy. Wait a moment and try again.")),
      () => Promise.resolve(syntheticDashboardResponse()),
    ];
    let calls = 0;
    const ctrl = renderSalesDashboard(host, { api: () => { calls += 1; return outcomes.shift()(); } });
    await settle();
    assert.equal(calls, 1);
    assert.equal(host.querySelector(".sales-dash-error"), null);

    t.mock.timers.tick(900);
    await settle();
    assert.equal(calls, 2);
    assert.equal(host.querySelector(".sales-dash-error"), null, "should stay in loading state while retrying");
    assert.ok(host.textContent.includes("Loading latest store numbers"));

    t.mock.timers.tick(2200);
    await settle();
    assert.equal(calls, 3);
    assert.equal(host.querySelector(".sales-dash-error"), null);
    assert.ok(host.querySelector(".sales-store-single") || host.textContent.includes("Last updated"));
    ctrl.destroy();
  }

  // 2. forbidden is not retried and hides the panel.
  {
    const host = document.createElement("section");
    let calls = 0;
    const ctrl = renderSalesDashboard(host, {
      api: () => { calls += 1; return Promise.reject(codedError("forbidden", "No access")); },
    });
    await settle();
    t.mock.timers.tick(5000);
    await settle();
    assert.equal(calls, 1);
    assert.equal(host.hidden, true);
    ctrl.destroy();
  }

  // 3. persistent bad-response: 3 attempts total, then the friendly message.
  {
    const host = document.createElement("section");
    let calls = 0;
    const ctrl = renderSalesDashboard(host, {
      api: () => {
        calls += 1;
        return Promise.reject(codedError("bad-response", "That link didn't answer with audit data. Check the web app URL (it should end in /exec)."));
      },
    });
    await settle();
    t.mock.timers.tick(900);
    await settle();
    t.mock.timers.tick(2200);
    await settle();
    t.mock.timers.tick(10000);
    await settle();
    assert.equal(calls, 3);
    const box = host.querySelector(".sales-dash-error");
    assert.ok(box, "error box should appear after retries are exhausted");
    assert.equal(box.textContent, "Connection hiccup while loading Sales & Labor. Wait a moment and tap Try again.");
    assert.equal(host.textContent.includes("config.js"), false);
    ctrl.destroy();
  }

  // 4. destroy() during a retry wait stops further attempts.
  {
    const host = document.createElement("section");
    let calls = 0;
    const ctrl = renderSalesDashboard(host, {
      api: () => { calls += 1; return Promise.reject(codedError("offline", offlineMessage)); },
    });
    await settle();
    assert.equal(calls, 1);
    ctrl.destroy();
    t.mock.timers.tick(5000);
    await settle();
    assert.equal(calls, 1);
  }
});
