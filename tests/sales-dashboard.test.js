import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import {
  computeMetrics,
  formatDeltaPct,
  formatHours,
  formatInt,
  formatPct,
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
