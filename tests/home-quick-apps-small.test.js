// Small Quick apps widgets show icon-only links; Medium and Large keep names.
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

function layoutFor(column) {
  return {
    activeId: "custom-apps",
    layouts: [{
      id: "custom-apps",
      name: "Apps board",
      starter: "scorecard",
      widgets: [
        { id: "salesLabor", enabled: true, column: "two", style: "default" },
        { id: "links", enabled: true, column, style: "default" },
      ],
    }],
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
    name: "Ranch Manager",
    email: "ranch@example.com",
    role: "manager",
    store: "WPR",
    password: "correct-horse",
    mustChangePassword: false,
  });
  let ranch = h.call({ action: "login", email: "ranch@example.com", password: "correct-horse" });
  h.call({ action: "setProfilePhoto", token: ranch.token, avatarDataUrl: PHOTO });
  const tokens = { admin, ranch };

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
      const who = u.searchParams.get("as") === "ranch" ? "ranch" : "admin";
      const email = who === "ranch" ? "ranch@example.com" : "cassidy@example.com";
      const size = u.searchParams.get("size") || "half";
      h.call({ action: "saveHomeLayoutConfig", token: tokens[who].token, homeLayoutConfig: layoutFor(size) });
      tokens[who] = h.call({ action: "login", email, password: "correct-horse" });
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<script>localStorage.clear();sessionStorage.clear();localStorage.setItem('b6audit.token'," + JSON.stringify(tokens[who].token) + ");localStorage.setItem('b6audit.previewScript',location.origin+'/api');localStorage.setItem('b6audit.activeCompany','all');location.replace('/#/home');</script>");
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
  const chrome = await openChromePage("home-quick-apps-small");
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
    const widget = document.querySelector('.home-custom-widget[data-widget="links"]');
    const links = Array.from(document.querySelectorAll('.home-custom-widget[data-widget="links"] a.home-quick-app'));
    const names = links.map((link) => link.querySelector(".home-quick-app-name"));
    const marks = links.map((link) => link.querySelector(".link-mark"));
    const first = links[0];
    const tops = links.map((link) => Math.round(link.getBoundingClientRect().top));
    const firstTop = tops[0];
    return {
      size: widget && widget.dataset.size,
      theme: document.documentElement.getAttribute("data-theme"),
      count: links.length,
      perRow: firstTop == null ? 0 : tops.filter((top) => Math.abs(top - firstTop) < 8).length,
      namesHidden: names.every((name) => name && getComputedStyle(name).display === "none"),
      namesVisible: names.every((name) => name && getComputedStyle(name).display !== "none" && name.textContent.trim()),
      labels: links.map((link) => link.getAttribute("aria-label")),
      titles: links.map((link) => link.getAttribute("title")),
      minTarget: links.reduce((min, link) => {
        const box = link.getBoundingClientRect();
        return Math.min(min, box.width, box.height);
      }, 999),
      icon: marks[0] ? marks[0].getBoundingClientRect().width : 0,
      zoom: widget && widget.querySelector(".home-custom-widget-scale") ? getComputedStyle(widget.querySelector(".home-custom-widget-scale")).zoom : "1",
      widgetWidth: widget ? widget.getBoundingClientRect().width : 0,
    };
  })()`;
}

test("Small Quick apps pack icon-only links, and Medium keeps names", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const page = await startApp();
  try {
    const cases = [
      { as: "admin", size: "half", theme: "b6", width: 1360, mobile: false, iconsOnly: true },
      { as: "admin", size: "one", theme: "b6", width: 1360, mobile: false, iconsOnly: false },
      { as: "admin", size: "one", theme: "b6", width: 1440, mobile: false, iconsOnly: false },
      { as: "admin", size: "one", theme: "b6", width: 1024, mobile: false, iconsOnly: false },
      { as: "admin", size: "two", theme: "b6", width: 1360, mobile: false, iconsOnly: false },
      { as: "admin", size: "half", theme: "pizza-ranch", width: 1360, mobile: false, iconsOnly: true },
      { as: "admin", size: "half", theme: "ziggis", width: 1360, mobile: false, iconsOnly: true },
      { as: "admin", size: "half", theme: "b6", width: 390, mobile: true, iconsOnly: true },
      { as: "admin", size: "one", theme: "b6", width: 390, mobile: true, iconsOnly: false },
      { as: "ranch", size: "half", theme: "pizza-ranch", width: 1360, mobile: false, iconsOnly: true },
    ];
    for (const c of cases) {
      await page.cdp("Emulation.setDeviceMetricsOverride", {
        width: c.width,
        height: c.mobile ? 844 : 900,
        deviceScaleFactor: 1,
        mobile: c.mobile,
      });
      await page.cdp("Page.navigate", { url: page.base + "/__setup.html?as=" + c.as + "&size=" + c.size });
      await page.until("!!document.querySelector('.home-custom-widget[data-widget=\"links\"] a.home-quick-app')", c.as + " " + c.size);
      await page.ev("document.documentElement.setAttribute('data-theme'," + JSON.stringify(c.theme) + ")");
      await page.nap(200);
      const m = await page.ev(measureScript());
      assert.equal(m.size, c.size, JSON.stringify(m));
      assert.ok(m.count >= 3, "expected several apps: " + JSON.stringify(m));
      assert.ok(m.labels.every(Boolean) && m.titles.every(Boolean), "accessible names: " + JSON.stringify(m));
      if (c.iconsOnly) assert.ok(m.minTarget >= 44, "touch target " + m.minTarget + " " + c.as + " " + c.size + " " + c.width);
      else assert.ok(m.minTarget >= 36, "scaled named target " + m.minTarget + " " + c.as + " " + c.size + " " + c.width);
      assert.ok(m.icon >= 30 && m.icon <= 44, "icon size " + m.icon);
      const zoom = Number(m.zoom);
      assert.ok(!Number.isFinite(zoom) || Math.abs(zoom - 1) < 0.05, "zoom " + m.zoom);
      if (!c.iconsOnly && !c.mobile && c.size === "one") {
        const nameLines = await page.ev(`Array.from(document.querySelectorAll('.home-custom-widget[data-widget="links"] .home-quick-app-name')).map((node) => ({ text: node.textContent, h: node.getBoundingClientRect().height, line: parseFloat(getComputedStyle(node).lineHeight) || parseFloat(getComputedStyle(node).fontSize) * 1.3, overflow: node.scrollWidth > node.clientWidth + 1 }))`);
        nameLines.forEach((line) => {
          assert.equal(line.overflow, false, "Medium Quick apps name overflow: " + JSON.stringify(line));
          assert.ok(line.h <= line.line * 1.45, "Medium Quick apps name should stay on one line: " + JSON.stringify(line));
        });
        assert.ok(m.perRow <= 3, "Medium Quick apps should not keep the Large column count: " + JSON.stringify(m));
      }
      if (c.iconsOnly) {
        assert.equal(m.namesHidden, true, JSON.stringify(m));
        if (!c.mobile) assert.ok(m.perRow >= 3, "small desktop packs at least 3 icons: " + JSON.stringify(m));
        if (c.mobile) assert.ok(m.perRow >= 3, "small phone packs icons: " + JSON.stringify(m));
      } else {
        assert.equal(m.namesVisible, true, JSON.stringify(m));
      }
      if (c.as === "ranch") assert.ok(m.count < 7, "single-brand user sees fewer apps: " + m.count);
    }

    await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1360, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.cdp("Page.navigate", { url: page.base + "/__setup.html?as=admin&size=half" });
    await page.until("!!document.querySelector('.home-custom-widget[data-widget=\"links\"] a.home-quick-app')", "editor");
    await page.ev(`Array.from(document.querySelectorAll("button")).find((node) => node.textContent === "Home layout").click()`);
    await page.until(`Array.from(document.querySelectorAll("button")).some((node) => node.textContent === "Edit")`, "edit button");
    await page.ev(`Array.from(document.querySelectorAll("button")).find((node) => node.textContent === "Edit").click()`);
    await page.until("!!document.querySelector('.home-custom.is-editing .home-custom-widget[data-widget=\"links\"] a.home-quick-app')", "editor preview");
    await page.nap(300);
    const editing = await page.ev(measureScript());
    assert.equal(editing.size, "half");
    assert.equal(editing.namesHidden, true, JSON.stringify(editing));
    assert.ok(editing.perRow >= 3, JSON.stringify(editing));
    assert.equal(await page.ev(`(() => {
      const widget = document.querySelector('.home-custom-widget[data-widget="links"]');
      if (!widget) return false;
      return widget.scrollWidth <= widget.clientWidth + 1;
    })()`), true);
    assert.ok(editing.minTarget >= 44, JSON.stringify(editing));
  } finally {
    page.close();
  }
});
