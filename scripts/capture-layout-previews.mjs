// Draws each home layout with sample data in headless Chromium, then crops a
// desktop-sized picture for Settings. Run from the repo root:
//   node scripts/capture-layout-previews.mjs
// Playwright is not a project dependency. Install it locally before running.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const themes = ["b6", "pizza-ranch", "ziggis"];
const layouts = ["today", "launcher", "feed", "scorecard"];
const outDir = path.join(root, "assets", "layout-previews");

function contentType(file) {
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".js") || file.endsWith(".mjs")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".png")) return "image/png";
  if (file.endsWith(".svg")) return "image/svg+xml";
  if (file.endsWith(".webmanifest")) return "application/manifest+json";
  if (file.endsWith(".ico")) return "image/x-icon";
  return "application/octet-stream";
}

function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    const full = path.resolve(root, rel || "index.html");
    if (full !== root && !full.startsWith(root + path.sep)) {
      res.writeHead(403);
      res.end("no");
      return;
    }
    if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.writeHead(200, { "Content-Type": contentType(full), "Cache-Control": "no-store" });
    fs.createReadStream(full).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

const STORES = [
  { code: "WPR", label: "Pizza Ranch Wentzville" },
  { code: "CPR", label: "Pizza Ranch Cottleville" },
  { code: "WZ", label: "Ziggi's Coffee Wentzville" },
  { code: "SPZ", label: "Ziggi's Coffee St. Peters" },
];

async function captureLayouts(base, browser) {
  fs.mkdirSync(outDir, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 1200 }, deviceScaleFactor: 2 });
  for (const theme of themes) {
    for (const layout of layouts) {
      const url = base + "/scripts/layout-preview.html?theme=" + theme + "&layout=" + encodeURIComponent(layout);
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("html[data-ready='1']");
      await page.evaluate(() => document.fonts.ready);
      const box = await page.locator("main").boundingBox();
      const height = Math.round(box.width * 10 / 16);
      const file = path.join(outDir, theme + "-" + layout + ".png");
      await page.screenshot({
        path: file,
        clip: { x: box.x, y: box.y, width: box.width, height },
      });
      console.log(path.relative(root, file), Math.round(box.width) + "x" + height);
    }
  }
  await page.close();
}

function rgb(hex) {
  const n = hex.replace("#", "");
  return "rgb(" + parseInt(n.slice(0, 2), 16) + ", " + parseInt(n.slice(2, 4), 16) + ", " + parseInt(n.slice(4, 6), 16) + ")";
}

async function openSettings(browser, base, company) {
  const context = await browser.newContext({
    viewport: company === "ziggis" ? { width: 390, height: 844 } : { width: 1280, height: 1100 },
    deviceScaleFactor: 2,
    serviceWorkers: "block",
  });
  await context.addInitScript((companyId) => {
    localStorage.setItem("b6audit.token", "preview-token");
    localStorage.setItem("b6audit.company.abbey@example.com", companyId);
    localStorage.setItem("b6audit.activeCompany", companyId);
    localStorage.setItem("b6audit.theme", companyId === "ranch" ? "pizza-ranch" : "ziggis");
    localStorage.setItem("b6audit.homeLayout.abbey@example.com", "today");
  }, company);
  const page = await context.newPage();
  await page.route(/script\.google\.com/, (route) => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.action !== "me") {
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true }) });
      return;
    }
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        user: { name: "Abbey Stone", email: "abbey@example.com", role: "admin", avatarDataUrl: "" },
        stores: STORES,
      }),
    });
  });
  await page.goto(base + "/index.html#/settings", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#settings-layout .layout-choice");
  await page.waitForFunction(() => {
    const imgs = Array.from(document.querySelectorAll("#settings-layout img"));
    return imgs.length === 4 && imgs.every((img) => img.complete && img.naturalWidth > 0);
  });
  return { context, page };
}

async function captureSettings(base, browser) {
  const artifacts = "/opt/cursor/artifacts";
  fs.mkdirSync(artifacts, { recursive: true });
  const desktop = await openSettings(browser, base, "ranch");
  const deskColors = await desktop.page.evaluate(() => {
    const strong = getComputedStyle(document.querySelector(".layout-choice strong"));
    const mark = getComputedStyle(document.querySelector(".layout-choice.is-current .layout-mark"));
    const zoom = getComputedStyle(document.querySelector("button.layout-zoom"));
    return { strong: strong.color, markBg: mark.backgroundColor, mark: mark.color, zoom: zoom.color, zoomBg: zoom.backgroundColor };
  });
  console.log("pizza ranch text", deskColors);
  const deskCols = await desktop.page.evaluate(() => getComputedStyle(document.querySelector(".layout-choices")).gridTemplateColumns);
  if (deskCols.split(" ").length < 2) throw new Error("Desktop cards are not two-up: " + deskCols);
  if (deskColors.strong !== rgb("#AD1F2A")) throw new Error("Pizza Ranch card title is " + deskColors.strong);
  if (deskColors.mark !== rgb("#F0E4D1")) throw new Error("Pizza Ranch Current text is " + deskColors.mark);
  if (deskColors.zoom !== rgb("#AD1F2A")) throw new Error("Pizza Ranch View larger text is " + deskColors.zoom);
  await desktop.page.locator("#settings-layout").screenshot({ path: path.join(artifacts, "settings-layout-desktop.png") });
  await desktop.page.getByRole("button", { name: "View larger: Today Dashboard" }).click();
  await desktop.page.locator("#layoutLightbox").waitFor();
  const stillToday = await desktop.page.evaluate(() => localStorage.getItem("b6audit.homeLayout.abbey@example.com"));
  if (stillToday !== "today") throw new Error("View larger changed the layout to " + stillToday);
  await desktop.page.screenshot({ path: path.join(artifacts, "settings-layout-lightbox.png") });
  await desktop.page.locator("#layoutLightboxClose").click();
  await desktop.page.getByText("Action-First Launcher", { exact: true }).click();
  await desktop.page.waitForFunction(() => localStorage.getItem("b6audit.homeLayout.abbey@example.com") === "launcher");
  await desktop.context.close();

  const phone = await openSettings(browser, base, "ziggis");
  const phoneColors = await phone.page.evaluate(() => {
    const strong = getComputedStyle(document.querySelector(".layout-choice strong"));
    const mark = getComputedStyle(document.querySelector(".layout-choice.is-current .layout-mark"));
    const zoom = getComputedStyle(document.querySelector("button.layout-zoom"));
    const cols = getComputedStyle(document.querySelector(".layout-choices")).gridTemplateColumns;
    const srcs = Array.from(document.querySelectorAll("#settings-layout img")).map((img) => img.getAttribute("src"));
    return { strong: strong.color, markBg: mark.backgroundColor, mark: mark.color, zoom: zoom.color, zoomBg: zoom.backgroundColor, cols, srcs };
  });
  console.log("ziggis text", phoneColors);
  if (phoneColors.strong !== rgb("#441F20")) throw new Error("Ziggi's card title is " + phoneColors.strong);
  if (phoneColors.mark !== "rgb(255, 255, 255)") throw new Error("Ziggi's Current text is " + phoneColors.mark);
  if (phoneColors.markBg !== rgb("#4B96AB")) throw new Error("Ziggi's Current fill is " + phoneColors.markBg);
  if (phoneColors.zoom !== rgb("#441F20")) throw new Error("Ziggi's View larger text is " + phoneColors.zoom);
  if (phoneColors.zoomBg !== "rgba(0, 0, 0, 0)") throw new Error("Ziggi's View larger fill is " + phoneColors.zoomBg);
  if (phoneColors.cols.split(" ").length !== 1) throw new Error("Phone cards are not stacked: " + phoneColors.cols);
  await phone.page.locator("#settings-layout").screenshot({ path: path.join(artifacts, "settings-layout-phone.png") });
  await phone.context.close();
}

const server = await startServer();
const base = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch();
try {
  await captureLayouts(base, browser);
  await captureSettings(base, browser);
} finally {
  await browser.close();
  server.close();
}
