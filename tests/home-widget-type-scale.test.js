// Widget text follows the gentle type scale, scorecards fill the row, and Home survives company switches.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHarness } from "./gas-harness.js";
import { chromePath, closeServer, openChromePage } from "./chrome-harness.js";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PHOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function layoutFor(size) {
  return {
    activeId: "custom-type",
    layouts: [{
      id: "custom-type",
      name: "Type board",
      starter: "scorecard",
      widgets: [
        { id: "salesLabor", enabled: true, column: size, style: "default" },
        { id: "summaryTiles", enabled: true, column: size, style: "default" },
        { id: "scorecards", enabled: true, column: size, style: "default" },
        { id: "weekTodos", enabled: true, column: size, style: "default" },
        { id: "shortcuts", enabled: true, column: size, style: "default" },
      ],
    }],
  };
}

function salesPayload() {
  const codes = ["WPR", "CPR", "WZ", "SPZ"];
  const stores = {};
  codes.forEach((code) => {
    stores[code] = {
      code,
      name: code,
      shortName: code,
      brand: code === "WZ" || code === "SPZ" ? "ziggis" : "ranch",
      throughDate: "2026-12-30",
      targets: { spmh: 50, laborPct: 25 },
      daily: [
        { date: "2026-12-02", netSales: 4900, laborDollars: 1360, laborHours: 38, otHours: 0, tCount: 116, laborPending: false, ly: null },
        { date: "2026-12-09", netSales: 5000, laborDollars: 1380, laborHours: 39, otHours: 0, tCount: 118, laborPending: false, ly: null },
        { date: "2026-12-16", netSales: 5200, laborDollars: 1410, laborHours: 40, otHours: 0, tCount: 122, laborPending: false, ly: null },
        { date: "2026-12-23", netSales: 5400, laborDollars: 1450, laborHours: 41, otHours: 0, tCount: 126, laborPending: false, ly: null },
        { date: "2026-12-29", netSales: 5100, laborDollars: 1400, laborHours: 40, otHours: 0, tCount: 120, laborPending: false, ly: null },
        { date: "2026-12-30", netSales: 5589, laborDollars: 1609, laborHours: 42, otHours: 0, tCount: 130, laborPending: false, ly: { netSales: 5762, laborDollars: 1680, laborHours: 43, tCount: 128 } },
      ],
      weekly: [],
      rollingYear: { granularity: "weekly", series: [] },
      qualtrics: null,
    };
  });
  return {
    ok: true,
    configured: true,
    schemaVersion: 1,
    updatedAt: "2026-12-31T17:37:00Z",
    timezone: "America/Chicago",
    authorizedStores: codes,
    stores,
    comments: [],
  };
}

async function startApp() {
  const h = createHarness();
  h.call({ action: "bootstrapAdmin", name: "Cassidy", email: "cassidy@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only", store: "ALL" });
  let admin = h.call({ action: "login", email: "cassidy@example.com", password: "correct-horse" });
  h.call({ action: "setProfilePhoto", token: admin.token, avatarDataUrl: PHOTO });
  h.call({ action: "saveHomeLayoutConfig", token: admin.token, homeLayoutConfig: layoutFor("two") });
  admin = h.call({ action: "login", email: "cassidy@example.com", password: "correct-horse" });
  let saveDelay = 0;
  let homeDelay = 0;
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/json", ".ico": "image/x-icon" };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/api") {
      let body = "";
      req.on("data", (d) => { body += d; });
      req.on("end", () => {
        const parsed = JSON.parse(body || "{}");
        const send = () => {
          if (parsed.action === "getSalesDashboard") {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify(salesPayload()));
            return;
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify(h.call(parsed)));
        };
        const wait = parsed.action === "saveHomeLayoutConfig" ? saveDelay : parsed.action === "getHome" ? homeDelay : 0;
        if (wait) setTimeout(send, wait);
        else send();
      });
      return;
    }
    if (u.pathname === "/__setup.html") {
      const size = u.searchParams.get("size") || "two";
      h.call({ action: "saveHomeLayoutConfig", token: admin.token, homeLayoutConfig: layoutFor(size) });
      admin = h.call({ action: "login", email: "cassidy@example.com", password: "correct-horse" });
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<script>localStorage.clear();sessionStorage.clear();localStorage.setItem('b6audit.token'," + JSON.stringify(admin.token) + ");localStorage.setItem('b6audit.previewScript',location.origin+'/api');location.replace('/#/home');</script>");
      return;
    }
    let rel = decodeURIComponent(u.pathname).replace(/^\/+/, "");
    if (!rel || rel.endsWith("/")) rel += "index.html";
    const full = path.join(repo, rel);
    if (!full.startsWith(repo) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": types[path.extname(full)] || "application/octet-stream" });
    fs.createReadStream(full).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const chrome = await openChromePage("home-widget-type-scale");
  const cdp = chrome.cdp;
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const ev = async (expression) => {
    const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r && r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text || "eval failed");
    return r && r.result ? r.result.value : undefined;
  };
  const until = async (expression, label) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expression)) return;
      await nap(100);
    }
    throw new Error("timed out waiting for " + label + ": " + (await ev("document.body && document.body.innerText.slice(0, 400)")));
  };
  return {
    base: "http://127.0.0.1:" + server.address().port,
    ev, nap, cdp, until,
    setSaveDelay: (ms) => { saveDelay = ms; },
    setHomeDelay: (ms) => { homeDelay = ms; },
    close: () => { chrome.close(); closeServer(server); },
  };
}

function measureText() {
  return `(() => {
    const visual = (node) => {
      if (!node) return null;
      let zoom = 1;
      for (let current = node; current; current = current.parentElement) {
        const value = Number(getComputedStyle(current).zoom);
        if (Number.isFinite(value) && value > 0) zoom *= value;
      }
      return Math.round(parseFloat(getComputedStyle(node).fontSize) * zoom * 10) / 10;
    };
    const widget = document.querySelector('.home-custom-widget[data-widget="scorecards"]');
    const widgetBox = widget && widget.getBoundingClientRect();
    const cardBoxes = Array.from(document.querySelectorAll('.home-custom-widget[data-widget="scorecards"] .score-card')).map((card) => card.getBoundingClientRect());
    const ordered = cardBoxes.slice().sort((a, b) => a.left - b.left || a.top - b.top);
    const sameRow = ordered.filter((box) => ordered[0] && Math.abs(box.top - ordered[0].top) < 8);
    const span = sameRow.length ? sameRow[sameRow.length - 1].right - sameRow[0].left : 0;
    return {
      due: visual(document.querySelector('.home-custom-widget[data-widget="summaryTiles"] .home-tile span')),
      pill: visual(document.querySelector('.home-custom-widget[data-widget="scorecards"] .score-pill')),
      shortcut: visual(document.querySelector('.home-custom-widget[data-widget="shortcuts"] .home-action span')),
      todo: visual(document.querySelector('.home-custom-widget[data-widget="weekTodos"] p')),
      target: visual(document.querySelector('.home-custom-widget[data-widget="salesLabor"] .sales-target-pill')),
      kpi: visual(document.querySelector('.home-custom-widget[data-widget="salesLabor"] .sales-kpi-label')),
      sub: visual(Array.from(document.querySelectorAll('.home-custom-widget[data-widget="salesLabor"] .sales-kpi-sub')).find((node) => /OT:/.test(node.textContent))),
      delta: visual(document.querySelector('.home-custom-widget[data-widget="salesLabor"] .sales-delta')),
      trend: visual(document.querySelector('.home-custom-widget[data-widget="salesLabor"] .sales-trend-pill')),
      trendLabel: visual(document.querySelector('.home-custom-widget[data-widget="salesLabor"] .sales-trend-label')),
      inside: !!(widgetBox && cardBoxes.every((box) => box.left >= widgetBox.left - 1 && box.right <= widgetBox.right + 1)),
      overlap: sameRow.some((box, index) => index > 0 && box.left < sameRow[index - 1].right - 1),
      gap: sameRow.length > 1 ? sameRow[1].left - sameRow[0].right : 0,
      scoreFill: widgetBox ? span / widgetBox.width : 0,
      cardWidth: cardBoxes[0] ? cardBoxes[0].width : 0,
      widgetWidth: widgetBox ? widgetBox.width : 0,
    };
  })()`;
}

test("widget text stays on the gentle type scale and large scorecards fill the row", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const page = await startApp();
  try {
    await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    const measured = {};
    for (const size of ["half", "one", "two"]) {
      await page.cdp("Page.navigate", { url: page.base + "/__setup.html?size=" + size });
      await page.until("!!document.querySelector('.home-tile span') && !!document.querySelector('.score-pill') && !!document.querySelector('.home-action span') && !!document.querySelector('.sales-target-pill') && !!document.querySelector('.sales-kpi-sub') && !!document.querySelector('.sales-delta') && !!document.querySelector('.sales-trend-pill') && !!document.querySelector('.sales-trend-label')", size);
      await page.nap(300);
      measured[size] = await page.ev(measureText());
      ["due", "pill", "shortcut", "todo", "target", "kpi", "sub", "delta", "trend", "trendLabel"].forEach((key) => {
        assert.ok(measured[size][key] >= 11, size + " " + key + " rendered at " + measured[size][key] + "px");
      });
      assert.equal(measured[size].inside, true, size + " scorecards should stay inside the widget: " + JSON.stringify(measured[size]));
      assert.equal(measured[size].overlap, false, size + " scorecards should not overlap: " + JSON.stringify(measured[size]));
    }
    assert.ok(measured.two.gap >= 8, "large scorecards should keep a visible gap: " + JSON.stringify(measured.two));
    assert.ok(measured.two.scoreFill > 0.96, "large scorecards should fill the row: " + JSON.stringify(measured.two));
    assert.ok(measured.two.cardWidth > 220, "large scorecards should be wider than the old 206px cards: " + measured.two.cardWidth);
    const body = [measured.half.todo, measured.one.todo, measured.two.todo];
    assert.ok(body[0] >= 12 && body[0] <= 14.5, "small body " + body[0]);
    assert.ok(body[1] >= 14 && body[1] <= 16.5, "medium body " + body[1]);
    assert.ok(body[2] >= 17 && body[2] <= 19.5, "large body " + body[2]);
    ["due", "pill", "shortcut"].forEach((key) => {
      assert.ok(Math.abs(measured.half[key] - measured.half.todo) < 4, key + " small should stay near body text: " + measured.half[key] + " vs " + measured.half.todo);
      assert.ok(measured.two[key] < 24, key + " large should not balloon: " + measured.two[key]);
    });
  } finally {
    page.close();
  }
});

test("Sales text stays compensated after the dashboard repaints", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const page = await startApp();
  try {
    await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.cdp("Page.navigate", { url: page.base + "/__setup.html?size=half" });
    await page.until("!!document.querySelector('.sales-target-pill')", "sales");
    await page.nap(250);
    await page.ev(`(() => { const chip = Array.from(document.querySelectorAll('.sales-store-chip')).find((node) => node.textContent === 'CPR'); if (chip) chip.click(); })()`);
    await page.until("!!document.querySelector('.sales-target-pill.home-widget-type')", "repainted sales pill");
    const size = await page.ev(`(() => { const node = document.querySelector('.sales-target-pill'); let zoom = 1; for (let current = node; current; current = current.parentElement) { const value = Number(getComputedStyle(current).zoom); if (Number.isFinite(value) && value > 0) zoom *= value; } return Math.round(parseFloat(getComputedStyle(node).fontSize) * zoom * 10) / 10; })()`);
    assert.ok(size >= 11, "repainted sales target pill rendered at " + size + "px");
  } finally {
    page.close();
  }
});

test("layout Save does not throw if the editor closes during a slow save", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const page = await startApp();
  try {
    await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.cdp("Page.navigate", { url: page.base + "/__setup.html?size=two" });
    await page.until("!!document.querySelector('.score-card')", "home");
    await page.ev(`Array.from(document.querySelectorAll("button")).find((node) => node.textContent === "Home layout").click()`);
    await page.until(`Array.from(document.querySelectorAll("button")).some((node) => node.textContent === "Edit")`, "edit");
    await page.ev(`Array.from(document.querySelectorAll("button")).find((node) => node.textContent === "Edit").click()`);
    await page.until("!!document.querySelector('.home-layout-editor')", "editor");
    await page.ev(`window.__saveError = ""; window.addEventListener("error", (event) => { window.__saveError = String(event.message || ""); })`);
    page.setSaveDelay(1200);
    await page.ev(`Array.from(document.querySelectorAll('.home-widget-size')).find((node) => node.textContent === "Small").click()`);
    await page.nap(80);
    await page.ev(`Array.from(document.querySelectorAll("button")).find((node) => node.textContent === "Save").click()`);
    await page.nap(80);
    const early = await page.ev(`({
      editor: !!document.querySelector('.home-layout-editor'),
      size: document.querySelector('.home-custom-widget[data-widget="salesLabor"]') && document.querySelector('.home-custom-widget[data-widget="salesLabor"]').dataset.size,
    })`);
    assert.equal(early.editor, false, "a successful Save should close the editor before the network returns");
    assert.equal(early.size, "half", "Save should show the new Sales & Labor size before the server responds: " + JSON.stringify(early));
    await page.ev(`(() => { const size = Array.from(document.querySelectorAll('.home-widget-size')).find((node) => node.textContent === "Medium"); if (size) size.click(); const cancel = Array.from(document.querySelectorAll("button")).find((node) => node.textContent === "Cancel"); if (cancel) cancel.click(); const save = Array.from(document.querySelectorAll("button")).find((node) => node.textContent === "Save"); if (save) save.click(); })()`);
    await page.nap(1600);
    const error = await page.ev("window.__saveError");
    assert.equal(/Cannot set properties of null/.test(error), false, error);
    await page.until("!!document.querySelector('.score-card') && !document.querySelector('.home-layout-editor')", "home after save");
    const savedSize = await page.ev(`document.querySelector('.home-custom-widget[data-widget="salesLabor"]') && document.querySelector('.home-custom-widget[data-widget="salesLabor"]').dataset.size`);
    assert.equal(savedSize, "half");
  } finally {
    page.close();
  }
});

test("switching company reloads Home widgets and resets Sales store pills", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const page = await startApp();
  try {
    await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.cdp("Page.navigate", { url: page.base + "/__setup.html?size=two" });
    await page.until("!!document.querySelector('.sales-store-chip') && !!document.querySelector('.score-card')", "home");
    await page.ev(`(() => { const chip = Array.from(document.querySelectorAll('.sales-store-chip')).find((node) => node.textContent === 'WPR'); if (chip) chip.click(); })()`);
    await page.nap(200);
    page.setHomeDelay(600);
    await page.ev(`document.getElementById('profileBtn').click()`);
    await page.nap(80);
    await page.ev(`(() => { const input = Array.from(document.querySelectorAll('input[name="companyScope"]')).find((node) => node.value === 'ziggis'); input.click(); input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await page.until("!!document.querySelector('.score-card') && !document.querySelector('.home-lower-skeleton')", "ziggi home");
    const state = await page.ev(`(() => ({
      theme: document.documentElement.getAttribute('data-theme'),
      skeleton: !!document.querySelector('.home-lower-skeleton'),
      chips: Array.from(document.querySelectorAll('.sales-store-chip')).map((node) => node.textContent + (node.classList.contains('is-active') ? '*' : '')),
      stores: Array.from(document.querySelectorAll('.score-card strong')).map((node) => node.textContent),
    }))()`);
    assert.equal(state.theme, "ziggis");
    assert.equal(state.skeleton, false);
    assert.deepEqual(state.stores, ["WZ", "SPZ"]);
    assert.equal(state.chips.some((chip) => chip.indexOf("WPR") === 0 || chip.indexOf("CPR") === 0 || chip.indexOf("PR") === 0), false, JSON.stringify(state.chips));
    assert.equal(state.chips.some((chip) => chip === "WPR*"), false, JSON.stringify(state.chips));
    assert.ok(state.chips.some((chip) => chip === "WZ*" || chip === "Z*" || chip === "SPZ*"), JSON.stringify(state.chips));
  } finally {
    page.close();
  }
});

test("deleting one custom layout keeps the other layouts after a company switch", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const page = await startApp();
  try {
    await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.cdp("Page.navigate", { url: page.base + "/__setup.html?size=two" });
    await page.until("!!document.querySelector('.home-custom-widget')", "home");
    const createLayout = async (name) => {
      await page.ev(`Array.from(document.querySelectorAll("button")).find((node) => node.textContent === "Home layout").click()`);
      await page.until(`Array.from(document.querySelectorAll("button")).some((node) => node.textContent.includes("New custom layout"))`, "new layout");
      await page.ev(`Array.from(document.querySelectorAll("button")).find((node) => node.textContent.includes("New custom layout")).click()`);
      await page.until("!!document.querySelector('#homeLayoutName')", "editor");
      await page.ev(`(() => { const input = document.querySelector('#homeLayoutName'); input.value = ${JSON.stringify(name)}; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await page.ev(`Array.from(document.querySelectorAll("button")).find((node) => node.textContent === "Save").click()`);
      await page.until("!document.querySelector('.home-layout-editor') && !!document.querySelector('.home')", "saved " + name);
    };
    const switchCompany = async (value) => {
      await page.ev(`document.getElementById('profileBtn').click()`);
      await page.nap(80);
      await page.ev(`(() => { const input = Array.from(document.querySelectorAll('input[name="companyScope"]')).find((node) => node.value === ${JSON.stringify(value)}); input.click(); input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await page.until("!!document.querySelector('.home') && !document.querySelector('.home-lower-skeleton')", "company " + value);
    };
    await createLayout("All companies layout");
    await switchCompany("ranch");
    await createLayout("Pizza Ranch layout");
    await page.ev(`Array.from(document.querySelectorAll("button")).find((node) => node.textContent === "Home layout").click()`);
    await page.until(`Array.from(document.querySelectorAll('.home-layout-custom strong')).some((node) => node.textContent === "Pizza Ranch layout")`, "both layouts");
    const before = await page.ev(`Array.from(document.querySelectorAll('.home-layout-custom strong')).map((node) => node.textContent)`);
    assert.ok(before.includes("All companies layout"), JSON.stringify(before));
    assert.ok(before.includes("Pizza Ranch layout"), JSON.stringify(before));
    await page.ev(`(() => { const row = Array.from(document.querySelectorAll('.home-layout-custom')).find((node) => node.textContent.includes("Pizza Ranch layout")); const del = row && Array.from(row.querySelectorAll("button")).find((button) => button.textContent === "Delete"); if (del) del.click(); })()`);
    await page.until(`!Array.from(document.querySelectorAll('.home-layout-custom strong')).some((node) => node.textContent === "Pizza Ranch layout") || !document.querySelector('.home-layout-panel') || document.querySelector('.home-layout-panel').hidden`, "deleted pizza layout");
    await switchCompany("all");
    await page.ev(`Array.from(document.querySelectorAll("button")).find((node) => node.textContent === "Home layout").click()`);
    await page.until(`Array.from(document.querySelectorAll('.home-layout-custom strong')).length > 0`, "layouts after switch");
    const after = await page.ev(`Array.from(document.querySelectorAll('.home-layout-custom strong')).map((node) => node.textContent)`);
    assert.ok(after.includes("All companies layout"), "deleting the Pizza Ranch layout should keep the All companies layout: " + JSON.stringify(after));
    assert.equal(after.includes("Pizza Ranch layout"), false, JSON.stringify(after));
    const stored = await page.ev(`JSON.parse(localStorage.getItem('b6audit.homeLayoutConfig.cassidy@example.com') || '{}')`);
    const names = (stored.layouts || []).map((layout) => layout.name);
    assert.ok(names.includes("All companies layout"), JSON.stringify(names));
    assert.equal(names.includes("Pizza Ranch layout"), false, JSON.stringify(names));
  } finally {
    page.close();
  }
});
