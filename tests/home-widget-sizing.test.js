// Home widgets keep readable type at every width, and large scorecards sit four across.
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

const LAYOUT = {
  activeId: "custom-sizing",
  layouts: [{
    id: "custom-sizing",
    name: "Sizing board",
    starter: "scorecard",
    widgets: [
      { id: "salesLabor", enabled: true, column: "two", style: "default" },
      { id: "scorecards", enabled: true, column: "two", style: "default" },
      { id: "weekTodos", enabled: true, column: "half", style: "default" },
      { id: "certifications", enabled: true, column: "half", style: "default" },
      { id: "shortcuts", enabled: true, column: "half", style: "default" },
      { id: "links", enabled: true, column: "half", style: "default" },
    ],
  }],
};

function salesPayload(codes) {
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
        { date: "2026-12-29", netSales: 5100, laborDollars: 1400, laborHours: 40, otHours: 0, tCount: 120, laborPending: false, ly: null },
        { date: "2026-12-30", netSales: 5589, laborDollars: 1609, laborHours: 42, otHours: 0, tCount: 130, laborPending: false, ly: null },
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
  const pw = { password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" };
  h.call({ action: "bootstrapAdmin", name: "Cassidy", email: "cassidy@example.com", ...pw, store: "ALL" });
  let admin = h.call({ action: "login", email: "cassidy@example.com", password: "correct-horse" });
  h.call({ action: "setProfilePhoto", token: admin.token, avatarDataUrl: PHOTO });
  h.call({
    action: "addUser",
    token: admin.token,
    name: "Store Manager",
    email: "manager@example.com",
    role: "manager",
    store: "WPR",
    password: "correct-horse",
    mustChangePassword: false,
  });
  let manager = h.call({ action: "login", email: "manager@example.com", password: "correct-horse" });
  h.call({ action: "setProfilePhoto", token: manager.token, avatarDataUrl: PHOTO });
  h.call({ action: "saveHomeLayoutConfig", token: admin.token, homeLayoutConfig: LAYOUT });
  h.call({ action: "saveHomeLayoutConfig", token: manager.token, homeLayoutConfig: LAYOUT });
  admin = h.call({ action: "login", email: "cassidy@example.com", password: "correct-horse" });
  manager = h.call({ action: "login", email: "manager@example.com", password: "correct-horse" });

  const types = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".webmanifest": "application/json",
    ".ico": "image/x-icon",
  };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/api") {
      let body = "";
      req.on("data", (d) => { body += d; });
      req.on("end", () => {
        const parsed = JSON.parse(body || "{}");
        if (parsed.action === "getSalesDashboard") {
          const codes = parsed.token === manager.token ? ["WPR"] : ["WPR", "CPR", "WZ", "SPZ"];
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify(salesPayload(codes)));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(h.call(parsed)));
      });
      return;
    }
    if (u.pathname === "/__setup.html") {
      const who = u.searchParams.get("as") === "manager" ? manager : admin;
      const theme = u.searchParams.get("theme") || "b6";
      res.writeHead(200, { "Content-Type": "text/html" });
      const caseId = (u.searchParams.get("as") || "admin") + ":" + theme + ":" + (u.searchParams.get("case") || "");
      res.end("<script>localStorage.clear();sessionStorage.clear();localStorage.setItem('b6audit.token'," + JSON.stringify(who.token) + ");localStorage.setItem('b6audit.previewScript',location.origin+'/api');localStorage.setItem('b6audit.activeCompany','all');localStorage.setItem('b6audit.theme'," + JSON.stringify(theme) + ");sessionStorage.setItem('b6audit.testCase'," + JSON.stringify(caseId) + ");location.replace('/#/home');</script>");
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
  const chrome = await openChromePage("home-widget-sizing");
  const cdp = chrome.cdp;
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const ev = async (expression) => {
    const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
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
    ev,
    nap,
    cdp,
    until,
    close: () => { chrome.close(); closeServer(server); },
  };
}

function measureScript() {
  return `(() => {
    const visualPx = (node) => {
      if (!node) return null;
      let zoom = 1;
      let cur = node;
      while (cur && cur.nodeType === 1) {
        const style = getComputedStyle(cur);
        const z = style.zoom;
        if (z && z !== "normal" && z !== "1") zoom *= Number(z) || 1;
        const transform = style.transform;
        if (transform && transform !== "none") {
          const match = transform.match(/matrix\\(([^)]+)\\)/);
          if (match) zoom *= Math.abs(Number(match[1].split(",")[0])) || 1;
        }
        cur = cur.parentElement;
      }
      return parseFloat(getComputedStyle(node).fontSize) * zoom;
    };
    const cards = Array.from(document.querySelectorAll('.home-custom-widget[data-widget="scorecards"] .score-card'));
    const tops = cards.map((n) => Math.round(n.getBoundingClientRect().top));
    const firstTop = tops[0];
    const perRow = firstTop == null ? 0 : tops.filter((t) => Math.abs(t - firstTop) < 8).length;
    const kpi = document.querySelector(".sales-kpi-value");
    const score = document.querySelector('.home-custom-widget[data-widget="scorecards"] .score-card strong');
    const small = document.querySelector('.home-custom-widget.is-half .home-panel h2, .home-custom-widget.is-half h2, .home-custom-widget.is-half');
    const smallText = document.querySelector('.home-custom-widget.is-half .muted, .home-custom-widget.is-half p, .home-custom-widget.is-half');
    const scale = document.querySelector(".home-custom-widget-scale");
    const kpiGrid = document.querySelector(".sales-kpi-grid");
    return {
      theme: document.documentElement.getAttribute("data-theme"),
      viewport: window.innerWidth,
      scoreCount: cards.length,
      scorePerRow: perRow,
      kpiFont: visualPx(kpi),
      scoreFont: visualPx(score),
      smallFont: visualPx(smallText),
      smallTitle: visualPx(small),
      scaleZoom: scale ? getComputedStyle(scale).zoom : "1",
      scaleWidth: scale ? scale.getBoundingClientRect().width : 0,
      widgetWidth: document.querySelector('.home-custom-widget[data-widget="scorecards"]')?.getBoundingClientRect().width || 0,
      kpiCols: kpiGrid ? getComputedStyle(kpiGrid).gridTemplateColumns.split(" ").filter(Boolean).length : 0,
      salesTitle: visualPx(document.querySelector(".home-sales-title")),
    };
  })()`;
}

test("Home widgets keep readable type and large scorecards use four columns", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const page = await startApp();
  try {
    const cases = [
      { as: "admin", theme: "b6", width: 1360, height: 900, mobile: false },
      { as: "admin", theme: "b6", width: 1280, height: 900, mobile: false },
      { as: "admin", theme: "pizza-ranch", width: 1360, height: 900, mobile: false },
      { as: "admin", theme: "ziggis", width: 1360, height: 900, mobile: false },
      { as: "admin", theme: "b6", width: 1024, height: 800, mobile: false },
      { as: "admin", theme: "b6", width: 390, height: 844, mobile: true },
      { as: "manager", theme: "pizza-ranch", width: 1360, height: 900, mobile: false },
      { as: "manager", theme: "b6", width: 390, height: 844, mobile: true },
    ];
    for (const c of cases) {
      await page.cdp("Emulation.setDeviceMetricsOverride", {
        width: c.width,
        height: c.height,
        deviceScaleFactor: 1,
        mobile: c.mobile,
      });
      const caseId = c.as + ":" + c.theme + ":" + c.width;
      await page.cdp("Page.navigate", { url: page.base + "/__setup.html?as=" + c.as + "&theme=" + c.theme + "&case=" + c.width });
      await page.until("sessionStorage.getItem('b6audit.testCase') === " + JSON.stringify(caseId) + " && !!document.querySelector('.home-custom-widget .score-card') && !!document.querySelector('.sales-kpi-value, .sales-dash-empty') && !document.querySelector('.home-lower-skeleton')", c.as + " " + c.width + " " + c.theme);
      const m = await page.ev("document.documentElement.setAttribute('data-theme'," + JSON.stringify(c.theme) + ");" + measureScript());
      assert.ok(m, c.as + " measurements");
      assert.equal(m.theme, c.theme, JSON.stringify(m));
      assert.ok(m.kpiFont >= 18 && m.kpiFont <= 26, "KPI type " + m.kpiFont + " at " + c.width);
      assert.ok(m.scoreFont >= 13 && m.scoreFont <= 20, "score type " + m.scoreFont + " at " + c.width);
      assert.ok(m.smallFont >= 12 && m.smallFont <= 20, "small widget type " + m.smallFont + " at " + c.width);
      assert.ok(m.salesTitle >= 13 && m.salesTitle <= 22, "Sales title " + m.salesTitle + " at " + c.width);
      if (c.width >= 800 && c.as === "admin") {
        assert.equal(m.scoreCount, 4);
        assert.equal(m.scorePerRow, 4, "large scorecards should sit four across at " + c.width + ": " + JSON.stringify(m));
        assert.equal(m.kpiCols, 4, "wide Sales & Labor tiles should use four columns at " + c.width);
      }
      if (c.width >= 800 && c.as === "manager") {
        assert.equal(m.scoreCount, 1);
        assert.ok(m.scoreFont >= 14 && m.scoreFont <= 20);
      }
      if (c.width < 800) {
        assert.ok(m.scorePerRow <= 2, "phone scorecards wrap to at most two: " + m.scorePerRow);
      }
    }

    await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1360, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.cdp("Page.navigate", { url: page.base + "/__setup.html?as=admin&theme=b6&case=six" });
    await page.until("sessionStorage.getItem('b6audit.testCase') === 'admin:b6:six' && !!document.querySelector('.home-custom-widget .score-card') && !document.querySelector('.home-lower-skeleton')", "six scorecards");
    await page.ev("document.documentElement.setAttribute('data-theme', 'b6')");
    await page.ev(`(() => {
      const grid = document.querySelector('.home-custom-widget[data-widget="scorecards"] .score-cards');
      const sample = grid && grid.querySelector(".score-card");
      if (!grid || !sample) return false;
      for (let i = 0; i < 2; i++) grid.appendChild(sample.cloneNode(true));
      return grid.querySelectorAll(".score-card").length;
    })()`);
    const six = await page.ev(measureScript());
    assert.equal(six.scoreCount, 6);
    assert.equal(six.scorePerRow, 4, "six stores wrap after four: " + JSON.stringify(six));
  } finally {
    page.close();
  }
});
