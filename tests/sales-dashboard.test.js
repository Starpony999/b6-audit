import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import {
  QUALTRICS_LABELS,
  buildCombinedStore,
  computeMetrics,
  firstNameOnly,
  computeQualtricsMetricContext,
  computeRollingYearSummary,
  computeTrends,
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
  latestCompleteIndex,
  renderGuestCommentsOnly,
  renderSalesDashboard,
  selectorCodes,
  shiftIsoDate,
  validateSalesPayload,
} from "../js/sales-dashboard.js";
import { paintHome } from "../js/home.js";
import { buildHomeModel } from "../js/home-layout.js";
import { canOpenScreen, hasCapability } from "../js/roles.js";
import { forcedSessionRoute, routeFromHash } from "../js/routes.js";
import { isViewAsRead } from "../js/view-as.js";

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
  const trainerToken = makeUser("Trainer", "trainer@example.test", "trainer", "WPR");
  const teamToken = makeUser("Team Member", "team@example.test", "team", "WPR");

  return { adminToken, dmToken, wprGmToken, cprGmToken, wzGmToken, mixedToken, mgrToken, trainerToken, teamToken };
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

  // Manager -> allowed, ONLY for the store they manage
  const mgrRes = h.call({ action: "getSalesDashboard", token: users.mgrToken });
  assert.equal(mgrRes.ok, true);
  assert.deepEqual(mgrRes.authorizedStores, ["WPR"]);
  assert.deepEqual(Object.keys(mgrRes.stores), ["WPR"]);

  // Trainer and Team Member -> forbidden
  const trainerRes = h.call({ action: "getSalesDashboard", token: users.trainerToken });
  assert.equal(trainerRes.ok, false);
  assert.equal(trainerRes.error, "forbidden");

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
    assert.deepEqual(chips.map((c) => c.textContent), ["PR", "WPR", "CPR", "Z", "WZ", "SPZ"]);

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
  assert.ok(h.cache.has("guestComments:v2"), "guest comment rows should be cached");
  // Cached rows are still scoped per viewer.
  const wpr = h.call({ action: "getSalesDashboard", token: users.wprGmToken });
  assert.deepEqual(wpr.comments.map((c) => c.store), ["WPR"]);

  // New comments clear the cache.
  h.raw({
    action: "ingestGuestComments",
    ingestKey: "comments-test-key",
    comments: [{ store: "WZ", date: "2026-12-20", source: "Google", rating: 5, comment: "Synthetic WZ comment" }],
  });
  assert.equal(h.cache.has("guestComments:v2"), false);
  assert.equal(h.call({ action: "getSalesDashboard", token: users.adminToken }).comments.length, 3);

  // A transient GuestComments failure degrades to an empty list.
  h.cache.delete("guestComments:v2");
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

// ---------------------------------------------------------------------------
// Four-week comparisons, combined PR / Z views, and manager access.
// Round synthetic numbers only.
// ---------------------------------------------------------------------------

const day = (date, netSales, laborDollars, laborHours, tCount, extra = {}) => ({
  date, netSales, laborDollars, laborHours, otHours: 1, tCount, laborPending: false, ly: null, ...extra,
});
const week = (weekStart, netSales, laborDollars, laborHours, tCount, extra = {}) => ({
  weekStart, weekEnd: shiftIsoDate(weekStart, 6), daysReported: 7, partial: false, missingDates: [],
  netSales, laborDollars, laborHours, otHours: 1, tCount, laborPending: false, ly: null, ...extra,
});
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + " vs " + expected);
const store = (code, daily, weekly = [], extra = {}) => ({
  code, throughDate: daily.length ? daily[daily.length - 1].date : null,
  targets: { spmh: 50, laborPct: 25 }, daily, weekly, rollingYear: null, qualtrics: null, ...extra,
});
function mount(stores, options = {}, comments = []) {
  installDom();
  const host = document.createElement("section");
  const ctrl = renderSalesDashboard(host, {
    ...options,
    data: { ok: true, configured: true, updatedAt: "2026-12-21T17:00:00Z", authorizedStores: Object.keys(stores), stores, comments },
  });
  ctrl.destroy();
  return host;
}
const labels = (host) => host.querySelectorAll(".sales-store-chip").map((c) => c.textContent);
const cardFor = (host, label) => host.querySelectorAll(".sales-kpi-card")
  .find((c) => c.querySelector(".sales-kpi-label").textContent === label);
const banners = (host) => host.querySelectorAll(".sales-dash-meta-banner").map((b) => b.textContent).join(" | ");

// Tuesdays before 2026-12-22, plus off-weekday noise that must be ignored.
const TUESDAYS = [
  day("2026-11-24", 800, 200, 20, 100),
  day("2026-12-01", 1000, 200, 20, 50),
  day("2026-12-08", 1000, 200, 20, 50),
  day("2026-12-15", 1200, 200, 20, 50),
];

test("BYW is Buffet Your Way", () => {
  assert.equal(QUALTRICS_LABELS.byw, "BYW (Buffet Your Way)");
  assert.ok(!Object.values(QUALTRICS_LABELS).some((l) => /best you/i.test(l)));
});

test("Day comparison averages the four most recent open days of the same weekday", () => {
  const s = store("WPR", [
    day("2026-11-17", 99999, 9999, 999, 999), // five weeks back: not needed
    ...TUESDAYS,
    day("2026-12-21", 99999, 9999, 999, 999), // Monday: ignored
    day("2026-12-22", 1100, 180, 22, 50),
  ]);
  const t = computeTrends([s], "daily", "2026-12-22");
  near(t.netSales.pct, 10);
  near(t.laborDollars.pct, -10);
  near(t.laborHours.pct, 10);
  near(t.tCount.pct, (50 / 62.5 - 1) * 100);
  near(t.avgTicket.pct, (22 / (4000 / 250) - 1) * 100); // ratio of sums, not mean of tickets
  assert.equal(t.netSales.text + " " + t.netSales.label, "+10.0% vs. 4-Tue avg");
  assert.deepEqual(
    [t.netSales.tone, t.laborDollars.tone, t.laborHours.tone, t.tCount.tone, t.avgTicket.tone],
    ["good", "good", "bad", "bad", "good"]
  );

  // Without 11/17 to fall back on, a missing Tuesday leaves three.
  const three = computeTrends([store("WPR", s.daily.filter((r) => r.date !== "2026-12-01" && r.date !== "2026-11-17"))], "daily", "2026-12-22");
  assert.equal(three.netSales.label, "vs. 3-Tue avg");
});

test("Comparison colors: lower labor is good, lower sales is bad, near zero is neutral", () => {
  const at = (row) => computeTrends([store("WPR", [...TUESDAYS, row])], "daily", "2026-12-22");
  const up = at(day("2026-12-22", 900, 220, 18, 70));
  assert.equal(up.netSales.tone, "bad");
  assert.equal(up.laborDollars.tone, "bad");
  assert.equal(up.laborHours.tone, "good");
  assert.equal(up.tCount.tone, "good");
  assert.equal(up.avgTicket.tone, "bad");
  const flat = at(day("2026-12-22", 999.7, 200, 20, 62.5));
  assert.equal(flat.netSales.tone, "neutral");
  assert.equal(flat.netSales.text, "0.0%");
  assert.equal(flat.laborDollars.tone, "neutral");
});

test("Comparison dates hold across daylight saving, month, year, and leap-day boundaries", () => {
  assert.equal(shiftIsoDate("2026-11-03", -7), "2026-10-27");
  assert.equal(shiftIsoDate("2026-03-10", -7), "2026-03-03");
  assert.equal(shiftIsoDate("2027-01-05", -28), "2026-12-08");
  assert.equal(shiftIsoDate("2028-03-07", -7), "2028-02-29");
  const s = store("WPR", ["2026-10-06", "2026-10-13", "2026-10-20", "2026-10-27"].map((d) => day(d, 100, 20, 2, 10))
    .concat(day("2026-11-03", 110, 20, 2, 10)));
  assert.equal(computeTrends([s], "daily", "2026-11-03").netSales.count, 4);
});

test("Comparisons stay blank for pending labor, short history, and zero values", () => {
  const pending = computeTrends([store("WZ", [...TUESDAYS, day("2026-12-22", 1100, null, null, 50, { laborPending: true })])], "daily", "2026-12-22");
  assert.equal(pending.laborDollars, null);
  assert.equal(pending.laborHours, null);
  near(pending.netSales.pct, 10);

  const short = computeTrends([store("WZ", [TUESDAYS[3], day("2026-12-22", 1100, 200, 20, 50)])], "daily", "2026-12-22");
  assert.ok(Object.values(short).every((v) => v === null));

  const zeros = TUESDAYS.map((r) => ({ ...r, netSales: 0, laborDollars: 0, laborHours: 0, tCount: 0 }));
  const zero = computeTrends([store("WZ", [...zeros, day("2026-12-22", 1100, 200, 20, 50)])], "daily", "2026-12-22");
  assert.ok(Object.values(zero).every((v) => v === null));

  const missing = computeTrends([store("WZ", [...TUESDAYS, day("2026-12-22", 1100, 200, 20, null)])], "daily", "2026-12-22");
  assert.equal(missing.tCount, null);
  assert.equal(missing.avgTicket, null);
  assert.ok(Object.values(computeTrends([], "daily", "")).every((v) => v === null));
});

test("Week comparison uses the four most recent open weeks before the selected week", () => {
  const weeks = [
    week("2026-11-08", 9999, 999, 99, 999), // five weeks back
    week("2026-11-15", 6000, 1000, 100, 300),
    week("2026-11-22", 8000, 1000, 100, 500),
    week("2026-11-29", 7000, 1000, 100, 400),
    week("2026-12-06", 7000, 1000, 100, 400),
    week("2026-12-13", 7700, 900, 110, 400),
    week("2026-12-20", 9999, 999, 99, 999), // later week
  ];
  const t = computeTrends([store("WPR", [], weeks)], "weekly", "2026-12-13");
  near(t.netSales.pct, 10);
  near(t.laborDollars.pct, -10);
  near(t.laborHours.pct, 10);
  near(t.tCount.pct, 0);
  near(t.avgTicket.pct, 10);
  assert.equal(t.netSales.label, "vs. prior 4-wk avg");

  // A week that was closed or never reported is replaced by the week before it.
  weeks.splice(2, 1);
  const skipped = computeTrends([store("WPR", [], weeks)], "weekly", "2026-12-13");
  assert.equal(skipped.netSales.label, "vs. prior 4-wk avg");
  near(skipped.netSales.pct, (7700 / ((9999 + 6000 + 7000 + 7000) / 4) - 1) * 100);
});

test("A partial week is only compared with the same days of prior weeks", () => {
  const starts = ["2026-11-22", "2026-11-29", "2026-12-06", "2026-12-13"];
  const daily = starts.flatMap((s) => [0, 1, 2, 3, 4, 5, 6].map((o) => day(shiftIsoDate(s, o), o === 0 ? 100 : 500, 20, 2, 10)));
  daily.push(day("2026-12-20", 110, 20, 2, 10));
  const weeks = starts.map((s) => week(s, 3100, 140, 14, 70));
  weeks.push(week("2026-12-20", 110, 20, 2, 10, { daysReported: 1, partial: true, missingDates: [1, 2, 3, 4, 5, 6].map((o) => shiftIsoDate("2026-12-20", o)) }));
  const t = computeTrends([store("WPR", daily, weeks)], "weekly", "2026-12-20");
  near(t.netSales.pct, 10);
  assert.equal(t.netSales.label, "vs. prior 4-wk avg (same days)");

  // A full week never uses a partial week in its average.
  weeks[2] = week("2026-12-06", 100, 20, 2, 10, { daysReported: 1, partial: true, missingDates: [] });
  const full = computeTrends([store("WPR", [], weeks)], "weekly", "2026-12-13");
  assert.equal(full.netSales.count, 2);
  near(full.netSales.pct, 0);
});

test("Only the five approved boxes show the four-week line", () => {
  const stores = { WPR: store("WPR", [...TUESDAYS, day("2026-12-22", 1100, 180, 22, 50)]) };
  const host = mount(stores);
  ["Net Sales", "Labor $", "Labor Hours", "T-Counts", "Avg Ticket"].forEach((l) => {
    assert.ok(cardFor(host, l).querySelector(".sales-kpi-trend"), l);
  });
  ["Labor %", "SPMH"].forEach((l) => {
    assert.equal(cardFor(host, l).querySelector(".sales-kpi-trend"), null, l);
    assert.ok(cardFor(host, l).querySelector(".sales-target-pill"), l);
  });
  assert.ok(cardFor(host, "Labor $").querySelector(".sales-trend-pill").classList.contains("is-good"));
  assert.ok(cardFor(host, "Labor Hours").querySelector(".sales-trend-pill").classList.contains("is-bad"));
  assert.ok(!/NaN|Infinity/.test(host.textContent));
});

test("Store buttons follow access: order, combined pairs, and single-store users", () => {
  const all = makeSyntheticPayload().stores;
  const pick = (...codes) => Object.fromEntries(codes.map((c) => [c, all[c]]));
  assert.deepEqual(labels(mount(all)), ["PR", "WPR", "CPR", "Z", "WZ", "SPZ"]);
  assert.deepEqual(labels(mount(pick("WPR", "CPR"))), ["PR", "WPR", "CPR"]);
  assert.deepEqual(labels(mount(pick("WZ", "SPZ"))), ["Z", "WZ", "SPZ"]);
  assert.deepEqual(labels(mount(pick("WPR", "WZ"))), ["WPR", "WZ"]);
  assert.deepEqual(labels(mount(pick("CPR"))), []);
  assert.deepEqual(selectorCodes(["WPR"], all), ["WPR"]); // extra data never unlocks a view

  const host = mount(all);
  const btn = host.querySelectorAll(".sales-store-chip");
  assert.equal(btn[0].getAttribute("aria-label"), "Pizza Ranch (WPR + CPR)");
  assert.equal(btn[3].getAttribute("title"), "Ziggi's (WZ + SPZ)");

  // A combined view can't be forced open, and the Home store filter still picks the starting store.
  const active = (h) => h.querySelectorAll(".sales-store-chip").filter((c) => c.classList.contains("is-active")).map((c) => c.textContent);
  assert.deepEqual(active(mount(pick("WPR", "WZ"), { initialStore: "PR" })), ["WPR"]);
  assert.deepEqual(active(mount(all, { activeStore: "WZ" })), ["WZ"]);
  assert.deepEqual(active(mount(all, { activeStore: "" })), ["WPR"]);
});

function ziggisPair() {
  const wz = ["2026-11-01", "2026-11-08", "2026-11-15", "2026-11-22", "2026-11-29"].map((d) => day(d, 300, 60, 6, 30));
  const spz = ["2026-11-01", "2026-11-08", "2026-11-15"].map((d) => day(d, 100, 40, 4, 20));
  return { WZ: store("WZ", wz), SPZ: store("SPZ", spz) };
}

test("Combined rows add stores, use ratio of sums, and never mix store coverage", () => {
  const stores = ziggisPair();
  const z = buildCombinedStore("Z", stores);
  assert.equal(z.daily[latestCompleteIndex(z.daily)].date, "2026-11-15");
  const m = computeMetrics(z.daily[2]);
  assert.equal(m.netSales, 400);
  assert.equal(m.laborPct, 25);
  assert.equal(m.spmh, 40);
  assert.equal(m.avgTicket, 8);
  assert.deepEqual(z.targets, { spmh: 50, laborPct: 25 });

  const parts = [stores.WZ, stores.SPZ];
  assert.equal(computeTrends(parts, "daily", "2026-11-15").netSales.count, 2);
  // 11/22 is WZ only; every earlier week had both stores, so there is nothing fair to compare.
  assert.equal(computeTrends(parts, "daily", "2026-11-22").netSales, null);

  stores.SPZ.targets = { spmh: 60, laborPct: 25 };
  assert.deepEqual(buildCombinedStore("Z", stores).targets, { spmh: null, laborPct: 25 });

  stores.WZ.daily[2] = day("2026-11-15", 300, null, null, 30, { laborPending: true });
  const row = buildCombinedStore("Z", stores).daily[2];
  assert.equal(row.netSales, 400);
  assert.equal(row.laborPending, true);
  assert.equal(row.laborDollars, null);
  assert.deepEqual(row.pendingStores, ["WZ"]);
  assert.equal(buildCombinedStore("PR", stores), null);
});

test("Combined Z opens on the latest shared day and flags one-store days", () => {
  const host = mount(ziggisPair());
  host.querySelectorAll(".sales-store-chip")[0].click();
  assert.equal(host.querySelector(".sales-dash-stepper select").value, "2");
  assert.match(banners(host), /latest day where both stores have matching data/);
  assert.equal(cardFor(host, "Net Sales").querySelector(".sales-kpi-value").textContent, "$400");

  host.querySelectorAll(".sales-dash-stepper button")[1].click();
  assert.match(banners(host), /Showing WZ only — SPZ data not yet available for this date/);
  assert.equal(host.querySelectorAll(".sales-kpi-trend").length, 0);
});

test("Combined weeks open on matching days and compare each store on its own days", () => {
  const starts = ["2026-10-11", "2026-10-18", "2026-10-25", "2026-11-01"];
  const wz = store("WZ", [], starts.map((s) => week(s, 2000, 400, 40, 200)));
  const spz = store("SPZ", [], starts.map((s) => week(s, 1000, 200, 20, 100)));
  spz.weekly[3] = week("2026-11-01", 100, 20, 2, 10, { daysReported: 6, partial: true, missingDates: ["2026-11-07"] });
  const z = buildCombinedStore("Z", { WZ: wz, SPZ: spz });
  assert.equal(z.weekly[latestCompleteIndex(z.weekly)].weekStart, "2026-10-25");
  near(computeTrends([wz, spz], "weekly", "2026-10-25").netSales.pct, 0);
  // SPZ's prior days can't be matched without daily rows, so no comparison is shown.
  assert.equal(computeTrends([wz, spz], "weekly", "2026-11-01").netSales, null);
});

test("Combined rolling year keeps only shared periods and says why", () => {
  const ry = (rows, note) => ({ granularity: "weekly", note, yoyStarts: null, series: rows });
  const pt = (period, netSales, lyNetSales) => ({ period, label: period.slice(5), netSales, lyNetSales });
  const stores = {
    WZ: store("WZ", [], [], { rollingYear: ry([pt("2026-01-11", 10, null), pt("2026-01-18", 20, null), pt("2026-01-25", 30, null)], "Sample opening note.") }),
    SPZ: store("SPZ", [], [], { rollingYear: ry([pt("2026-01-04", 1, 1), pt("2026-01-11", 2, 2), pt("2026-01-18", 3, 3)], "") }),
  };
  const out = buildCombinedStore("Z", stores).rollingYear;
  assert.deepEqual(out.series.map((p) => [p.period, p.netSales, p.lyNetSales]), [["2026-01-11", 12, null], ["2026-01-18", 23, null]]);
  assert.match(out.caption, /WZ starts 01-11; SPZ ends 01-18/);
  assert.equal(out.note, "WZ: Sample opening note.");
});

test("Combined PR shows each store's own Qualtrics card and merges badged comments", () => {
  const qual = (gli, rank) => ({
    throughDate: "2026-12-20", peerGroupLabel: "23-store peer avg", peerCount: 23,
    presets: {
      mtd: { label: "MTD", responses: 10, metrics: { gli, byw: 80 }, peerAvg: { gli: 70 }, ranks: { gli: rank } },
      lastMonth: { label: "Last month", responses: 12, metrics: { gli }, peerAvg: { gli: 70 }, ranks: { gli: rank } },
    },
    intervals: [],
  });
  const rows = () => [day("2026-12-20", 100, 20, 2, 10)];
  const stores = {
    WPR: store("WPR", rows(), [], { qualtrics: qual(81, 3) }),
    CPR: store("CPR", rows(), [], { qualtrics: qual(72, 9) }),
    WZ: store("WZ", rows()),
  };
  const comments = [
    { store: "WPR", date: "2026-12-19", source: "Google", comment: "Older sample" },
    { store: "CPR", date: "2026-12-20", source: "Google", comment: "Newer sample" },
    { store: "WZ", date: "2026-12-21", source: "Google", comment: "Other brand sample" },
  ];
  assert.deepEqual(filterGuestComments(comments, ["WPR", "CPR"], "daily", null).recent.map((c) => c.store), ["CPR", "WPR"]);

  const host = mount(stores, { initialStore: "PR", initialExpanded: true }, comments);
  const cards = host.querySelectorAll(".sales-q-pair .sales-subcard");
  assert.equal(cards.length, 2);
  assert.match(cards[0].textContent, /WPR guest sentiment.*#3 of 23/);
  assert.match(cards[1].textContent, /CPR guest sentiment.*#9 of 23/);
  assert.equal(host.querySelector(".sales-comment-store").textContent, "CPR");

  // Changing the period on one card moves both.
  cards[0].querySelectorAll(".sales-qualtrics-controls button")[1].click();
  const active = host.querySelectorAll(".sales-qualtrics-controls .is-active").map((b) => b.textContent);
  assert.deepEqual(active, ["Last month", "Last month"]);
});

test("Managers get Sales & Labor by default, scoped to stores they manage, and it can be removed", () => {
  assert.equal(hasCapability({ role: "manager", storeRoles: { WPR: "manager" } }, "sales"), true);
  assert.equal(hasCapability({ role: "trainer", storeRoles: { WPR: "trainer" } }, "sales"), false);
  assert.equal(hasCapability({ role: "team", storeRoles: { WPR: "team" } }, "sales"), false);

  const h = createHarness();
  const users = bootstrapAndCreateUsers(h);
  h.props.SALES_DASH_INGEST_KEY = "manager-scope-key";
  h.raw({ action: "ingestSalesDashboard", ingestKey: "manager-scope-key", payload: makeSyntheticPayload() });
  const add = (email, store, extra) => {
    const res = h.call({ action: "addUser", token: users.adminToken, name: email.split("@")[0], email, role: "manager", store, password: "user-password-123", ...extra });
    assert.equal(res.ok, true, JSON.stringify(res));
    const login = h.call({ action: "login", email, password: "user-password-123" });
    h.call({ action: "changeOwnPassword", token: login.token, currentPassword: "user-password-123", newPassword: "new-password-456", passwordConfirm: "new-password-456" });
    return h.call({ action: "getSalesDashboard", token: login.token });
  };
  const both = add("both@example.test", "RANCH", {});
  assert.deepEqual(both.authorizedStores, ["WPR", "CPR"]);
  assert.deepEqual(Object.keys(both.stores).sort(), ["CPR", "WPR"]);
  const mixed = add("mixedmgr@example.test", "WPR", { storeRoles: { WPR: "manager", CPR: "team" } });
  assert.deepEqual(mixed.authorizedStores, ["WPR"]);
  const removed = add("nosales@example.test", "WPR", { removedPermissions: ["sales"] });
  assert.equal(removed.ok, false);
  assert.equal(removed.error, "forbidden");
});

test("Managers sign in to Home, the same as everyone else", () => {
  ["admin", "gm", "manager", "trainer", "team"].forEach((role) => {
    const user = { role, storeRoles: { WPR: role }, hasProfilePhoto: true, profilePhotoUrl: "x", profilePhoto: "x" };
    const home = routeFromHash("");
    assert.equal(home.name, "home");
    const forced = forcedSessionRoute(user, home, false);
    const teamForced = forcedSessionRoute({ ...user, role: "team" }, home, false);
    assert.deepEqual(forced, teamForced, role + " is routed like everyone else");
    assert.equal(canOpenScreen(user, "home"), true, role);
  });
});

test("getGuestComments gives team members only their own stores' comments and no business data", () => {
  const h = createHarness();
  const users = bootstrapAndCreateUsers(h);
  h.props.SALES_DASH_INGEST_KEY = "team-comments-key";
  h.raw({ action: "ingestSalesDashboard", ingestKey: "team-comments-key", payload: makeSyntheticPayload() });
  const comments = Array.from({ length: 25 }, (_, i) => ({
    store: "WPR", date: shiftIsoDate("2026-12-20", -(i % 10)), source: "Google", rating: 5, comment: "WPR sample " + i,
  })).concat({ store: "CPR", date: "2026-12-20", source: "Google", rating: 4, comment: "CPR sample" });
  assert.equal(h.raw({ action: "ingestGuestComments", ingestKey: "team-comments-key", comments }).ok, true);

  assert.equal(h.call({ action: "getSalesDashboard", token: users.teamToken }).error, "forbidden");

  const res = h.call({ action: "getGuestComments", token: users.teamToken });
  assert.equal(res.ok, true);
  assert.deepEqual(Object.keys(res).sort(), ["authorizedStores", "comments", "ok"]);
  assert.deepEqual(res.authorizedStores, ["WPR"]);
  assert.equal(res.comments.length, 20);
  assert.ok(res.comments.every((c) => c.store === "WPR"));
  assert.ok(!/netSales|labor|qualtrics|targets|rollingYear/i.test(JSON.stringify(res)));

  assert.equal(h.raw({ action: "getGuestComments" }).error, "unauthorized");
  assert.equal(h.context.isReadAction_("getGuestComments"), true);
  assert.equal(isViewAsRead("getGuestComments"), true);
  const preview = h.call({ action: "getGuestComments", token: users.adminToken, viewAs: { role: "team", stores: ["CPR"] } });
  assert.deepEqual(preview.authorizedStores, ["CPR"]);
  assert.deepEqual(preview.comments.map((c) => c.store), ["CPR"]);
});

test("Home shows team members only the latest 20 guest comments", () => {
  installDom();
  const comments = Array.from({ length: 24 }, (_, i) => ({
    store: i % 2 ? "CPR" : "WPR", date: shiftIsoDate("2026-11-20", i), source: "Google", rating: 5, comment: "Sample " + i,
  }));
  const paintFor = (codes, data) => {
    const root = document.createElement("div");
    const user = { name: "Team Member", email: "team@example.test", role: "team" };
    const stores = codes.map((code) => ({ code, label: code }));
    const model = buildHomeModel({ user, stores, todos: [], paused: [], certs: [], logs: [], today: "2026-12-21", hour: 10 });
    paintHome(root, model, { user, stores, storage: null, layout: "today", canSales: false, guestCommentsData: data });
    return root;
  };
  const root = paintFor(["WPR", "CPR"], { ok: true, authorizedStores: ["WPR", "CPR"], comments });
  assert.equal(root.querySelector("#homeSalesDashboard"), null);
  const panel = root.querySelector("#homeGuestComments");
  assert.equal(panel.querySelector(".sales-comments-count").textContent, "1 of 20");
  assert.match(panel.querySelector(".sales-comment-quote").textContent, /Sample 23/);
  assert.equal(panel.querySelector(".sales-comment-store").textContent, "CPR");
  panel.querySelectorAll(".sales-comment-btn")[1].click();
  assert.match(panel.querySelector(".sales-comment-quote").textContent, /Sample 22/);
  [".sales-kpi-card", ".sales-dash-stepper", ".sales-dash-seg", ".sales-comments-scope", ".sales-target-pill", ".sales-chart-svg", ".sales-q-summary", ".sales-expand-btn"]
    .forEach((sel) => assert.equal(panel.querySelector(sel), null, sel));

  const one = paintFor(["WPR"], { ok: true, authorizedStores: ["WPR"], comments: [] }).querySelector("#homeGuestComments");
  assert.match(one.textContent, /No guest comments loaded for this store yet/);
  assert.equal(paintFor([], { ok: true, authorizedStores: [], comments: [] }).querySelector("#homeGuestComments").hidden, true);
});

test("Guest comments retry quietly, then show a friendly message", async (t) => {
  installDom();
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const flush = async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve(); };
  const actions = [];
  const host = document.createElement("section");
  const ctrl = renderGuestCommentsOnly(host, {
    api: async (action) => { actions.push(action); throw codedError("offline"); },
  });
  await flush();
  t.mock.timers.tick(900);
  await flush();
  t.mock.timers.tick(2200);
  await flush();
  assert.deepEqual(actions, ["getGuestComments", "getGuestComments", "getGuestComments"]);
  assert.match(host.textContent, /Connection hiccup while loading Guest Comments/);
  assert.ok(!/Sales/.test(host.textContent));
  ctrl.destroy();
});

test("Reviewer names are cut to the first name on save, on read, and on screen", () => {
  const generic = ["Guest", "Anonymous", "Verified Guest", "Valued Guest", "A Google user"];
  const cases = [["Jane Smith", "Jane"], ["Jane S.", "Jane"], ["Mary Anne Jones", "Mary"], ["Jane", "Jane"], ["A. B.", "A."], ["J.S.", "J."], ["Dr. Jane Smith", "Jane"], ["Smith, Jane", "Jane"], ["  Jane   Smith ", "Jane"], ["", ""]];
  cases.concat(generic.map((g) => [g, g])).forEach(([input, want]) => assert.equal(firstNameOnly(input), want, input));

  const h = createHarness();
  const users = bootstrapAndCreateUsers(h);
  h.props.SALES_DASH_INGEST_KEY = "first-name-key";
  h.raw({ action: "ingestSalesDashboard", ingestKey: "first-name-key", payload: makeSyntheticPayload() });
  const sample = (id, reviewerName) => ({ commentId: id, store: "WPR", date: "2026-12-20", source: "Google", rating: 5, comment: "Sample " + id, reviewerName });

  // Saved without the last name.
  assert.equal(h.raw({ action: "ingestGuestComments", ingestKey: "first-name-key", comments: [sample("new1", "Jane Smith")] }).added, 1);
  assert.equal(h.sheets.GuestComments.getDataRange().getValues().find((r) => r[0] === "new1")[7], "Jane");

  // Older rows that still hold full names are trimmed on the way out, without rewriting the sheet.
  const old = [["old1", "Jane Smith"], ["old2", "Jane S."], ["old3", "Mary Anne Jones"]].concat(generic.map((g, i) => ["gen" + i, g]));
  old.forEach(([id, name]) => h.sheets.GuestComments.appendRow([id, "WPR", "2026-12-19", "Google", 5, 5, "Sample " + id, name, "", "positive", "2026-12-19T12:00:00Z"]));
  [users.wprGmToken, users.teamToken].forEach((token, i) => {
    const res = h.call({ action: i ? "getGuestComments" : "getSalesDashboard", token });
    assert.equal(res.ok, true);
    const names = Object.fromEntries(res.comments.map((c) => [c.commentId, c.reviewerName]));
    assert.equal(names.old1, "Jane");
    assert.equal(names.old2, "Jane");
    assert.equal(names.old3, "Mary");
    assert.equal(names.new1, "Jane");
    generic.forEach((g, k) => assert.equal(names["gen" + k], g));
  });
  assert.equal(h.sheets.GuestComments.getDataRange().getValues().find((r) => r[0] === "old1")[7], "Jane Smith", "sheet rows are left as they are");

  installDom();
  const host = document.createElement("section");
  const ctrl = renderSalesDashboard(host, {
    data: { ok: true, configured: true, authorizedStores: ["WPR"], stores: { WPR: makeSyntheticPayload().stores.WPR }, comments: [sample("ui1", "Jane Smith")] },
  });
  ctrl.destroy();
  assert.match(host.querySelector(".sales-comment-reviewer").textContent, /Jane/);
  assert.ok(!/Smith/.test(host.textContent));
});

test("A closed holiday is skipped and the week before it completes the 4-day average", () => {
  const thursdays = (holiday) => [
    day("2026-11-12", 9000, 900, 90, 900), // six weeks back, not needed
    day("2026-11-19", 1400, 200, 20, 100),
    ...(holiday ? [holiday] : []),
    day("2026-12-03", 1000, 200, 20, 100),
    day("2026-12-10", 1000, 200, 20, 100),
    day("2026-12-17", 1000, 200, 20, 100),
    day("2026-12-24", 1210, 200, 20, 100),
  ];
  const closed = [
    null, // no row at all
    day("2026-11-26", 0, 0, 0, 0),
    day("2026-11-26", 0, 50, 5, 0), // closed, but someone clocked in
  ];
  closed.forEach((holiday) => {
    const t = computeTrends([store("WPR", thursdays(holiday))], "daily", "2026-12-24");
    ["netSales", "laborDollars", "laborHours", "tCount", "avgTicket"].forEach((f) => {
      assert.equal(t[f].count, 4, f);
      assert.equal(t[f].label, "vs. 4-Thu avg", f);
    });
    near(t.netSales.pct, 10);
    near(t.laborDollars.pct, 0);
  });

  // An open holiday still counts, and nothing older is pulled in.
  const open = computeTrends([store("WPR", thursdays(day("2026-11-26", 1000, 200, 20, 100)))], "daily", "2026-12-24");
  assert.equal(open.netSales.count, 4);
  near(open.netSales.pct, 21);
});

test("The look back for open days stops after ten weeks or when history runs out", () => {
  const old = [11, 12, 13].map((k) => day(shiftIsoDate("2026-12-24", -7 * k), 1000, 200, 20, 100));
  const recent = [1, 2].map((k) => day(shiftIsoDate("2026-12-24", -7 * k), 1000, 200, 20, 100));
  const rows = [...old, ...recent, day("2026-12-24", 1100, 200, 20, 100)];
  assert.equal(computeTrends([store("WPR", rows)], "daily", "2026-12-24").netSales.label, "vs. 2-Thu avg");
});

test("Combined stores skip a day when either store was closed", () => {
  const dates = ["2026-11-19", "2026-11-26", "2026-12-03", "2026-12-10", "2026-12-17", "2026-12-24"];
  const wpr = store("WPR", dates.map((d) => day(d, 1000, 200, 20, 100)));
  const cpr = store("CPR", dates.map((d) => day(d, d === "2026-11-26" ? 0 : 500, 100, 10, 50)));
  const t = computeTrends([wpr, cpr], "daily", "2026-12-24").netSales;
  assert.equal(t.count, 4);
  near(t.pct, 0);
});
