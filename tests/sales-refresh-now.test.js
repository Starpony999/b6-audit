import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import { renderSalesDashboard, formatUpdatedAtCT, PANEL_SCOPE_KEY, PANEL_CACHE_PREFIX } from "../js/sales-dashboard.js";
import { renderHome } from "../js/home.js";

function memory() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i] ?? null; },
    getItem(k) { return map.has(String(k)) ? map.get(String(k)) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    clear() { map.clear(); },
  };
}

const tick = async (n = 8) => { for (let i = 0; i < n; i += 1) await new Promise((r) => setTimeout(r, 0)); };

function day(date, netSales) {
  return { date, netSales, laborDollars: 1000, laborHours: 60, otHours: 2, tCount: 100, laborPending: false, ly: null };
}

function snapshot(updatedAt, dates, sales) {
  return {
    schemaVersion: 1,
    updatedAt,
    timezone: "America/Chicago",
    stores: {
      WPR: {
        code: "WPR", name: "Pizza Ranch Wentzville", shortName: "WPR", brand: "ranch",
        throughDate: dates[dates.length - 1],
        targets: { spmh: 85, laborPct: 22 },
        daily: dates.map((d, i) => day(d, sales[i])),
        weekly: [],
      },
    },
  };
}

function panel(snap) {
  return {
    ok: true, configured: true, updatedAt: snap.updatedAt, timezone: "America/Chicago",
    authorizedStores: ["WPR"], stores: snap.stores, comments: [],
  };
}

// ---------------------------------------------------------------- backend

function setupBackend() {
  const h = createHarness();
  h.context.setupSheet();
  h.props.SALES_DASH_INGEST_KEY = "refresh-test-key";
  const boot = h.call({
    action: "bootstrapAdmin", name: "Owner Admin", email: "owner@example.test",
    password: "owner-password-123", passwordConfirm: "owner-password-123",
    bootstrapSecret: h.props.BOOTSTRAP_SECRET,
  });
  assert.equal(boot.ok, true, JSON.stringify(boot));
  const token = boot.token;
  const first = snapshot("2026-12-27T17:27:00Z", ["2026-12-24", "2026-12-25"], [1000, 1100]);
  assert.equal(h.raw({ action: "ingestSalesDashboard", ingestKey: "refresh-test-key", payload: first }).ok, true);
  return { h, token };
}

test("forceRefresh bypasses the script cache and re-reads the Drive snapshot", () => {
  const { h, token } = setupBackend();
  // Warm the cache.
  const warm = h.call({ action: "getSalesDashboard", token });
  assert.equal(warm.updatedAt, "2026-12-27T17:27:00Z");

  // The Drive snapshot changes without going through ingest (cache still holds the old copy).
  const newer = snapshot("2026-12-27T20:05:00Z", ["2026-12-24", "2026-12-25", "2026-12-26"], [1000, 1100, 1250]);
  newer.ingestedAt = "2026-12-27T20:05:01Z";
  const fileId = h.props.SALES_DASH_FILE_ID;
  h.driveFiles.get(fileId).content = JSON.stringify(newer);

  const stale = h.call({ action: "getSalesDashboard", token });
  assert.equal(stale.updatedAt, "2026-12-27T17:27:00Z", "normal reads may still be served from the cache");

  let driveReads = 0;
  const realGetFile = h.context.DriveApp.getFileById;
  h.context.DriveApp.getFileById = function (id) { driveReads += 1; return realGetFile.call(h.context.DriveApp, id); };

  const fresh = h.call({ action: "getSalesDashboard", token, forceRefresh: true });
  assert.equal(fresh.ok, true);
  assert.equal(fresh.updatedAt, "2026-12-27T20:05:00Z");
  assert.equal(fresh.ingestedAt, "2026-12-27T20:05:01Z");
  assert.equal(fresh.stores.WPR.daily.length, 3);
  assert.equal(fresh.stores.WPR.daily[2].date, "2026-12-26");
  assert.equal(fresh.stores.WPR.daily[2].netSales, 1250);
  assert.equal(driveReads, 1, "forced refresh reads Drive even with a warm cache");

  // The refreshed copy is stored, so the next normal load sees it too.
  const after = h.call({ action: "getSalesDashboard", token });
  assert.equal(after.updatedAt, "2026-12-27T20:05:00Z");
  assert.equal(driveReads, 1, "cache now holds the refreshed snapshot");
});

test("forceRefresh re-reads GuestComments rows instead of their cached copy", () => {
  const { h, token } = setupBackend();
  h.raw({
    action: "ingestGuestComments", ingestKey: "refresh-test-key",
    comments: [{ store: "WPR", date: "2026-12-25", source: "Google", rating: 5, comment: "Synthetic first comment" }],
  });
  assert.equal(h.call({ action: "getSalesDashboard", token }).comments.length, 1);
  assert.ok(h.cache.has("guestComments:v2"));
  // A row added straight to the sheet leaves the cached rows in place.
  const sheet = h.sheets.GuestComments;
  const headers = sheet._rows[0].map(String);
  const row = headers.map(() => "");
  const put = (name, value) => { const i = headers.indexOf(name); if (i >= 0) row[i] = value; };
  put("store", "WPR"); put("date", "2026-12-26"); put("source", "Google"); put("rating", 4); put("comment", "Synthetic second comment");
  sheet._rows.push(row);
  const forced = h.call({ action: "getSalesDashboard", token, forceRefresh: true });
  assert.equal(forced.comments.length, 2);
});

test("forceRefresh still enforces Sales & Labor permissions and store scoping", () => {
  const { h, token } = setupBackend();
  const res = h.call({ action: "getSalesDashboard", token, forceRefresh: true });
  assert.equal(res.ok, true);
  const noTok = h.raw({ action: "getSalesDashboard", forceRefresh: true });
  assert.equal(noTok.ok, false);
  assert.equal(noTok.error, "unauthorized");
});

test("a forced refresh that cannot read the snapshot reports an error instead of a blank panel", () => {
  const { h, token } = setupBackend();
  h.call({ action: "getSalesDashboard", token });
  const realGetFile = h.context.DriveApp.getFileById;
  h.context.DriveApp.getFileById = function () { throw new Error("drive unavailable"); };
  try {
    const res = h.raw({ action: "getSalesDashboard", token, forceRefresh: true });
    assert.equal(res.ok, false);
    assert.equal(res.error, "refresh-failed");
    // Normal loads keep their old behavior.
    const normal = h.raw({ action: "getSalesDashboard", token });
    assert.equal(normal.ok, true);
  } finally {
    h.context.DriveApp.getFileById = realGetFile;
  }
});

// ---------------------------------------------------------------- frontend

function mountPanel(api, data) {
  installDom();
  globalThis.sessionStorage = memory();
  const host = document.createElement("section");
  document.body.appendChild(host);
  const ctrl = renderSalesDashboard(host, { api, data: data || null });
  return { host, ctrl };
}

const refreshBtn = (host) => host.querySelector(".sales-dash-refresh");
const freshness = (host) => host.querySelector(".sales-dash-freshness").textContent;
const selectedDay = (host) => {
  const sel = host.querySelector(".sales-dash-stepper select");
  return sel ? sel.children[Number(sel.value)].textContent : "";
};

test("Refresh sits beside Updated and pulls fresh numbers with forceRefresh", async () => {
  const oldSnap = snapshot("2026-12-27T17:27:00Z", ["2026-12-24", "2026-12-25"], [1000, 1100]);
  const newSnap = snapshot("2026-12-27T20:05:00Z", ["2026-12-24", "2026-12-25", "2026-12-26"], [1000, 1100, 1250]);
  const calls = [];
  let release;
  const api = (action, payload) => {
    calls.push({ action, payload });
    if (payload && payload.forceRefresh) return new Promise((r) => { release = () => r(panel(newSnap)); });
    return Promise.resolve(panel(oldSnap));
  };
  const { host } = mountPanel(api);
  await tick();
  const btn = refreshBtn(host);
  assert.ok(btn, "Refresh link is shown");
  assert.equal(btn.textContent, "Refresh");
  assert.equal(btn.tagName, "BUTTON");
  assert.equal(btn.type, "button");
  assert.ok(!btn.classList.contains("secondary"), "Refresh is a quiet link, not a boxed button");
  const kids = Array.from(btn.parentElement.children);
  const sep = kids[kids.indexOf(btn) - 1];
  assert.equal(sep.className, "sales-dash-refresh-sep");
  assert.equal(sep.textContent, "·");
  assert.equal(kids[kids.indexOf(btn) - 2].className, "sales-dash-freshness");
  assert.equal(btn.parentElement.className, "sales-dash-freshness-row");
  assert.equal(freshness(host), "Updated " + formatUpdatedAtCT(oldSnap.updatedAt));
  assert.match(host.textContent, /\$1,100/);

  btn.click();
  await tick();
  const busy = refreshBtn(host);
  assert.equal(busy.textContent, "Refreshing…");
  assert.equal(busy.disabled, true);
  // Old numbers stay on screen while refreshing.
  assert.match(host.textContent, /\$1,100/);
  // Double clicks while refreshing do not send more requests.
  busy.click();
  busy.click();
  await tick();
  assert.equal(calls.filter((c) => c.payload && c.payload.forceRefresh).length, 1);
  assert.deepEqual(calls[calls.length - 1], { action: "getSalesDashboard", payload: { forceRefresh: true } });

  release();
  await tick();
  assert.equal(refreshBtn(host).textContent, "Refresh");
  assert.equal(refreshBtn(host).disabled, false);
  assert.equal(freshness(host), "Updated " + formatUpdatedAtCT(newSnap.updatedAt));
  assert.match(host.textContent, /\$1,250/);
  // Nobody picked a day, so the panel moves to the newly available day.
  assert.match(selectedDay(host), /Dec 26/);
  assert.match(host.querySelector(".sales-dash-refresh-note").textContent, /Checked just now/);
});

test("Refresh now keeps a day the user picked", async () => {
  const oldSnap = snapshot("2026-12-27T17:27:00Z", ["2026-12-24", "2026-12-25"], [1000, 1100]);
  const newSnap = snapshot("2026-12-27T20:05:00Z", ["2026-12-24", "2026-12-25", "2026-12-26"], [1000, 1100, 1250]);
  const api = (action, payload) => Promise.resolve(panel(payload && payload.forceRefresh ? newSnap : oldSnap));
  const { host } = mountPanel(api);
  await tick();
  host.querySelector(".sales-dash-stepper button").click(); // previous day
  assert.match(selectedDay(host), /Dec 24/);
  refreshBtn(host).click();
  await tick();
  assert.match(selectedDay(host), /Dec 24/);
  assert.equal(freshness(host), "Updated " + formatUpdatedAtCT(newSnap.updatedAt));
});

test("Refresh now shows an error and keeps the current numbers when the refresh fails", async () => {
  const oldSnap = snapshot("2026-12-27T17:27:00Z", ["2026-12-24", "2026-12-25"], [1000, 1100]);
  const api = (action, payload) => {
    if (payload && payload.forceRefresh) {
      const err = new Error("Could not refresh Sales & Labor right now. Please try again in a moment.");
      err.code = "refresh-failed";
      return Promise.reject(err);
    }
    return Promise.resolve(panel(oldSnap));
  };
  const { host } = mountPanel(api);
  await tick();
  refreshBtn(host).click();
  await tick();
  assert.match(host.textContent, /\$1,100/);
  assert.equal(freshness(host), "Updated " + formatUpdatedAtCT(oldSnap.updatedAt));
  const note = host.querySelector(".sales-dash-refresh-note.is-error");
  assert.ok(note, "error note is shown");
  assert.match(note.textContent, /Could not refresh/);
  assert.equal(refreshBtn(host).disabled, false);
  assert.equal(refreshBtn(host).textContent, "Refresh");
});

test("Refresh now replaces the saved Sales & Labor snapshot", async () => {
  const oldSnap = snapshot("2026-12-27T17:27:00Z", ["2026-12-24", "2026-12-25"], [1000, 1100]);
  const newSnap = snapshot("2026-12-27T20:05:00Z", ["2026-12-24", "2026-12-25", "2026-12-26"], [1000, 1100, 1250]);
  const api = (action, payload) => Promise.resolve(panel(payload && payload.forceRefresh ? newSnap : oldSnap));
  installDom();
  const store = memory();
  globalThis.sessionStorage = store;
  store.setItem(PANEL_SCOPE_KEY, "scope1");
  const key = PANEL_CACHE_PREFIX + "getSalesDashboard:scope1";
  store.setItem(key, JSON.stringify({ savedAt: Date.now(), data: panel(oldSnap) }));
  const host = document.createElement("section");
  renderSalesDashboard(host, { api });
  await tick();
  refreshBtn(host).click();
  await tick();
  const saved = JSON.parse(store.getItem(key));
  assert.equal(saved.data.updatedAt, newSnap.updatedAt);
});

test("Home's Sales & Labor memo lets Refresh now reach the server", async () => {
  installDom();
  globalThis.sessionStorage = memory();
  globalThis.localStorage = memory();
  const oldSnap = snapshot("2026-12-27T17:27:00Z", ["2026-12-24", "2026-12-25"], [1000, 1100]);
  const newSnap = snapshot("2026-12-27T20:05:00Z", ["2026-12-24", "2026-12-25", "2026-12-26"], [1000, 1100, 1250]);
  const calls = [];
  const api = async (action, payload) => {
    calls.push({ action, payload });
    if (action === "getSalesDashboard") return panel(payload && payload.forceRefresh ? newSnap : oldSnap);
    if (action === "getHome") return { ok: true, home: { paused: [], todos: [], sessions: [], logs: [], pastDue: null } };
    if (action === "getHomeLayoutConfig") return { ok: true };
    return { ok: true };
  };
  const root = document.createElement("div");
  document.body.appendChild(root);
  await renderHome(root, {
    user: { name: "Owner", email: "owner@example.test", role: "admin" },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    storage: memory(),
    api,
    canSales: true,
    canAudits: true,
    canTodos: true,
  });
  await tick();
  const btn = refreshBtn(root);
  assert.ok(btn, "Home shows Refresh now on Sales & Labor");
  btn.click();
  await tick();
  assert.equal(calls.filter((c) => c.action === "getSalesDashboard" && c.payload && c.payload.forceRefresh).length, 1);
  assert.equal(freshness(root), "Updated " + formatUpdatedAtCT(newSnap.updatedAt));
});
