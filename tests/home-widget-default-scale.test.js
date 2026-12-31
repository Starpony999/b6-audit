// Widgets scale from their own default width; type stays in the clamp; the editor matches Home.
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
  activeId: "custom-scale",
  layouts: [{
    id: "custom-scale",
    name: "Scale board",
    starter: "scorecard",
    widgets: [
      { id: "salesLabor", enabled: true, column: "two", style: "default" },
      { id: "scorecards", enabled: true, column: "two", style: "default" },
      { id: "weekTodos", enabled: true, column: "half", style: "default" },
      { id: "certifications", enabled: true, column: "one", style: "default" },
      { id: "shortcuts", enabled: true, column: "half", style: "default" },
      { id: "links", enabled: true, column: "half", style: "default" },
    ],
  }],
};

async function startApp() {
  const h = createHarness();
  h.call({ action: "bootstrapAdmin", name: "Cassidy", email: "cassidy@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only", store: "ALL" });
  let admin = h.call({ action: "login", email: "cassidy@example.com", password: "correct-horse" });
  h.call({ action: "setProfilePhoto", token: admin.token, avatarDataUrl: PHOTO });
  h.call({ action: "saveHomeLayoutConfig", token: admin.token, homeLayoutConfig: LAYOUT });
  admin = h.call({ action: "login", email: "cassidy@example.com", password: "correct-horse" });
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/json", ".ico": "image/x-icon" };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/api") {
      let body = "";
      req.on("data", (d) => { body += d; });
      req.on("end", () => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(h.call(JSON.parse(body || "{}"))));
      });
      return;
    }
    if (u.pathname === "/__setup.html") {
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
  const chrome = await openChromePage("home-widget-default-scale");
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
    ev, nap, cdp, until,
    close: () => { chrome.close(); closeServer(server); },
  };
}

function measureScript() {
  return `(() => {
    const widgets = Array.from(document.querySelectorAll(".home-custom-widget")).map((node) => {
      const title = node.querySelector("h2, .home-sales-title, .score-card strong");
      const icon = node.querySelector(".link-mark, .score-ring, .home-sales-collapse-icon");
      const box = node.getBoundingClientRect();
      return {
        id: node.dataset.widget,
        size: node.dataset.size,
        boxScale: Number(node.dataset.boxScale || 1),
        typeScale: Number(node.dataset.typeScale || 1),
        width: box.width,
        height: box.height,
        titleFont: title ? parseFloat(getComputedStyle(title).fontSize) : null,
        icon: icon ? icon.getBoundingClientRect().width : null,
        overflow: node.scrollWidth > node.clientWidth + 1,
      };
    });
    const cards = Array.from(document.querySelectorAll('.home-custom-widget[data-widget="scorecards"] .score-card'));
    const tops = cards.map((n) => Math.round(n.getBoundingClientRect().top));
    const card = cards[0] && cards[0].getBoundingClientRect();
    return {
      theme: document.documentElement.getAttribute("data-theme"),
      viewport: window.innerWidth,
      widgets,
      scorePerRow: tops.length ? tops.filter((t) => Math.abs(t - tops[0]) < 8).length : 0,
      cardWidth: card ? card.width : 0,
      cardHeight: card ? card.height : 0,
      canvas: document.querySelector(".home-custom") && document.querySelector(".home-custom").getBoundingClientRect().width,
    };
  })()`;
}

test("widget boxes scale from each default, type stays clamped, and the editor matches Home", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const page = await startApp();
  try {
    const widths = [
      { width: 1440, mobile: false },
      { width: 1366, mobile: false },
      { width: 1024, mobile: false },
      { width: 390, mobile: true },
    ];
    const themes = ["b6", "pizza-ranch", "ziggis"];
    for (const view of widths) {
      for (const theme of themes) {
        await page.cdp("Emulation.setDeviceMetricsOverride", { width: view.width, height: view.mobile ? 844 : 900, deviceScaleFactor: 1, mobile: view.mobile });
        await page.cdp("Page.navigate", { url: page.base + "/__setup.html" });
        await page.until("!!document.querySelector('.home-custom-widget[data-widget=\"scorecards\"] .score-card')", view.width + " " + theme);
        await page.ev("document.documentElement.setAttribute('data-theme'," + JSON.stringify(theme) + ")");
        await page.nap(250);
        const home = await page.ev(measureScript());
        home.widgets.forEach((widget) => {
          assert.ok(widget.typeScale >= 0.85 && widget.typeScale <= 1.2, widget.id + " type " + widget.typeScale);
          assert.equal(widget.overflow, false, widget.id + " overflow at " + view.width);
        });
        if (!view.mobile) {
          assert.equal(home.scorePerRow, 4, JSON.stringify(home));
          assert.ok(home.cardHeight < 260, "wide scorecard should be shorter than a stretched Small card: " + home.cardWidth + "x" + home.cardHeight);
          assert.ok(home.cardWidth > 160, "wide scorecard should use a wider arrangement: " + home.cardWidth + "x" + home.cardHeight);
          const cards = await page.ev(`(() => { const widget = document.querySelector('.home-custom-widget[data-widget="scorecards"]').getBoundingClientRect(); const boxes = Array.from(document.querySelectorAll('.home-custom-widget[data-widget="scorecards"] .score-card')).map((card) => card.getBoundingClientRect()); const ordered = boxes.slice().sort((a, b) => a.left - b.left); return { inside: boxes.every((box) => box.left >= widget.left - 1 && box.right <= widget.right + 1), overlap: ordered.some((box, index) => index > 0 && box.left < ordered[index - 1].right - 1), gap: ordered.length > 1 ? ordered[1].left - ordered[0].right : 0, span: ordered.length ? ordered[ordered.length - 1].right - ordered[0].left : 0, widget: widget.width }; })()`);
          assert.equal(cards.inside, true, "scorecards should stay inside the widget at " + view.width + ": " + JSON.stringify(cards));
          assert.equal(cards.overlap, false, "scorecards should not overlap at " + view.width + ": " + JSON.stringify(cards));
          assert.ok(cards.gap >= 8, "scorecards should keep a visible gap at " + view.width + ": " + JSON.stringify(cards));
          assert.ok(cards.span / cards.widget > 0.96, "large scorecards should fill the row at " + view.width + ": " + JSON.stringify(cards));
          const wrapped = await page.ev(`Array.from(document.querySelectorAll('.home-custom-widget[data-widget="scorecards"] .score-card > p, .home-custom-widget[data-widget="scorecards"] .score-stats p')).some((node) => node.scrollWidth > node.clientWidth + 1 || node.getBoundingClientRect().height > (parseFloat(getComputedStyle(node).lineHeight) || parseFloat(getComputedStyle(node).fontSize) * 1.4) * 1.35)`);
          assert.equal(wrapped, false, "Large scorecard name and certification lines should stay on one line at " + view.width);
          const week = home.widgets.find((item) => item.id === "weekTodos");
          const certs = home.widgets.find((item) => item.id === "certifications");
          assert.ok(week.boxScale < 0.7, "Small week todos scale down from Medium default: " + week.boxScale);
          assert.ok(Math.abs(certs.boxScale - 1) < 0.08, "Medium certifications stay at default: " + certs.boxScale);
          const links = home.widgets.find((item) => item.id === "links");
          assert.equal(await page.ev(`getComputedStyle(document.querySelector('.home-custom-widget[data-widget="links"] .home-quick-app-name')).display`), "none");
          assert.ok(links);
        }

        await page.ev(`Array.from(document.querySelectorAll("button")).find((node) => node.textContent === "Home layout").click()`);
        await page.until(`Array.from(document.querySelectorAll("button")).some((node) => node.textContent === "Edit")`, "edit");
        await page.ev(`Array.from(document.querySelectorAll("button")).find((node) => node.textContent === "Edit").click()`);
        await page.until("!!document.querySelector('.home-custom.is-editing')", "editor");
        await page.nap(250);
        const editor = await page.ev(measureScript());
        editor.widgets.forEach((widget) => {
          assert.equal(widget.overflow, false, "editor overflow " + widget.id + " at " + view.width);
          const homeWidget = home.widgets.find((item) => item.id === widget.id);
          if (homeWidget && !view.mobile) {
            assert.ok(Math.abs(widget.width - homeWidget.width) < 3, widget.id + " editor width " + widget.width + " vs home " + homeWidget.width);
          }
        });
        const broken = await page.ev(`Array.from(document.querySelectorAll(".home-custom.is-editing h2")).some((node) => /Certificatio\\s*ns|Template\\s*s|passwor\\s*d/.test(node.textContent) && node.scrollWidth > node.clientWidth + 1)`);
        assert.equal(broken, false);
      }
    }
  } finally {
    page.close();
  }
});
