// A delayed Settings refresh must not replace the Settings page the person just opened.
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

function isSettingsRefresh(body) {
  return /listViewAsTargets|getHomeLayoutConfig/.test(body);
}

async function startApp() {
  const h = createHarness();
  const pw = { password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" };
  h.call({ action: "bootstrapAdmin", name: "Sample Admin", email: "admin@example.com", ...pw });
  const admin = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" });
  h.call({ action: "setProfilePhoto", token: admin.token, avatarDataUrl: PHOTO });
  h.call({ action: "addUser", token: admin.token, name: "Brian", email: "brian@example.com", storeRoles: { WPR: "trainer" }, password: "shared-secret", mustChangePassword: false });
  const held = [];
  let hold = false;
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/json", ".ico": "image/x-icon" };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/api") {
      let body = "";
      req.on("data", (d) => { body += d; });
      req.on("end", () => {
        const send = () => {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify(h.call(JSON.parse(body || "{}"))));
        };
        if (hold && isSettingsRefresh(body)) held.push(send);
        else send();
      });
      return;
    }
    if (u.pathname === "/__setup.html") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<script>localStorage.clear();sessionStorage.clear();localStorage.setItem('b6audit.token'," + JSON.stringify(admin.token) + ");localStorage.setItem('b6audit.previewScript',location.origin+'/api');location.replace('/#/home');<\/script>");
      return;
    }
    let rel = decodeURIComponent(u.pathname).replace(/^\/+/, "");
    if (!rel || rel.endsWith("/")) rel += "index.html";
    const full = path.join(repo, rel);
    if (!full.startsWith(repo) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": types[path.extname(full)] || "application/octet-stream" });
    fs.createReadStream(full).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const chrome = await openChromePage("settings-refresh-race");
  const cdp = chrome.cdp;
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const ev = async (expression) => {
    const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    return r && r.result ? r.result.value : undefined;
  };
  const until = async (expression, label) => {
    for (let i = 0; i < 80; i++) {
      if (await ev(expression)) return;
      await nap(100);
    }
    throw new Error("timed out waiting for " + label);
  };
  return {
    base, held, ev, nap, until,
    hold() { hold = true; },
    unhold() { hold = false; },
    releaseAll() {
      held.splice(0).forEach((send) => send());
    },
    close: () => { chrome.close(); closeServer(server); },
  };
}

async function openSignedIn(page) {
  await page.ev("location.href = " + JSON.stringify(page.base + "/__setup.html"));
  await page.until("document.getElementById('view-home') && document.getElementById('view-home').classList.contains('active')", "home");
}

test("a late Settings refresh does not replace a subpage opened first", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const page = await startApp();
  try {
    await openSignedIn(page);
    page.hold();
    await page.ev("location.hash = '#/settings'");
    await page.until("document.getElementById('settingsTitle') && document.getElementById('settingsTitle').textContent === 'Settings' && document.getElementById('settings-admin')", "main settings");
    for (let i = 0; i < 40 && page.held.length === 0; i++) await page.nap(50);
    assert.ok(page.held.length > 0, "the first Settings refresh is held");
    await page.ev("location.hash = '#/settings/handbook'");
    await page.until("document.getElementById('settingsTitle').textContent === 'Employee Handbook' && document.getElementById('settings-handbook')", "handbook settings");
    // The handbook visit may share the in-flight refresh. Release it only after
    // the newer page is already on screen, so the older continuation finishes last.
    page.releaseAll();
    await page.nap(400);
    assert.equal(await page.ev("location.hash"), "#/settings/handbook");
    assert.equal(await page.ev("document.getElementById('settingsTitle').textContent"), "Employee Handbook");
    assert.equal(await page.ev("document.getElementById('settingsBack').textContent"), "← Settings");
    assert.equal(await page.ev("!!document.getElementById('settings-handbook')"), true);
    assert.equal(await page.ev("!!document.getElementById('settings-admin')"), false);
  } finally {
    page.close();
  }
});

test("a late subpage refresh does not replace main Settings, and View as still loads people", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const page = await startApp();
  try {
    await openSignedIn(page);
    page.hold();
    await page.ev("location.hash = '#/settings/view-as'");
    await page.until("document.getElementById('settingsTitle').textContent === 'View as' && document.getElementById('viewAsPeople')", "view as");
    assert.match(await page.ev("document.getElementById('viewAsPeople').textContent"), /Loading people/);
    for (let i = 0; i < 40 && page.held.length === 0; i++) await page.nap(50);
    assert.ok(page.held.length > 0, "the View as refresh is held");
    await page.ev("location.hash = '#/settings'");
    await page.until("document.getElementById('settingsTitle').textContent === 'Settings' && document.getElementById('settings-admin')", "main settings");
    page.releaseAll();
    await page.nap(400);
    assert.equal(await page.ev("location.hash"), "#/settings");
    assert.equal(await page.ev("document.getElementById('settingsTitle').textContent"), "Settings");
    assert.equal(await page.ev("!!document.getElementById('settings-view-as')"), false);

    page.unhold();
    page.releaseAll();
    await page.ev("location.hash = '#/settings/view-as'");
    await page.until("document.getElementById('viewAsPeople') && /Brian/.test(document.getElementById('viewAsPeople').textContent)", "view as people");
    assert.equal(await page.ev("document.getElementById('viewAsPeople').textContent.includes('Loading people')"), false);
  } finally {
    page.close();
  }
});
