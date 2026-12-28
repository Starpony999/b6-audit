// Store Snapshot walkthrough in headless Chrome with made-up data.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHarness } from "./gas-harness.js";
import { seedSnapshots } from "./store-snapshots-fixture.js";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chromePath = ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium"].find((p) => fs.existsSync(p));
const PHOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function startApp() {
  const h = createHarness();
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const admin = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" }).token;
  h.call({ action: "setProfilePhoto", token: admin, avatarDataUrl: PHOTO });
  h.call({ action: "addUser", token: admin, name: "Manager D", email: "manager.d@example.com", storeRoles: { WZ: "gm" }, password: "shared-secret", mustChangePassword: false });
  const gm = h.call({ action: "login", email: "manager.d@example.com", password: "shared-secret" }).token;
  h.call({ action: "setProfilePhoto", token: gm, avatarDataUrl: PHOTO });
  const books = seedSnapshots(h);
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/json", ".ico": "image/x-icon" };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/api") {
      let body = "";
      req.on("data", (d) => { body += d; });
      req.on("end", () => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(h.call(JSON.parse(body || "{}")))); });
      return;
    }
    if (u.pathname === "/__setup.html") {
      const token = u.searchParams.get("as") === "gm" ? gm : admin;
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<script>localStorage.clear();sessionStorage.clear();localStorage.setItem('b6audit.token'," + JSON.stringify(token) + ");localStorage.setItem('b6audit.previewScript',location.origin+'/api');location.replace('/#/snapshots');<\/script>");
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
  const dir = "/tmp/store-snapshots-" + process.pid;
  const chrome = spawn(chromePath, ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=0", "--user-data-dir=" + dir, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const wsUrl = await new Promise((ok, no) => {
    let b = "";
    chrome.stderr.on("data", (d) => { b += d; const m = b.match(/listening on (ws:\S+)/); if (m) ok(m[1]); });
    setTimeout(() => no(new Error("chrome did not start")), 20000).unref();
  });
  let page;
  for (let i = 0; i < 50 && !page; i++) {
    const list = await (await fetch(wsUrl.replace("ws://", "http://").replace(/\/devtools.*/, "/json/list"))).json();
    page = list.find((t) => t.type === "page");
    if (!page) await new Promise((r) => setTimeout(r, 100));
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let id = 0;
  const waiting = new Map();
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (waiting.has(m.id)) { waiting.get(m.id)(m.result); waiting.delete(m.id); } });
  const cdp = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const ev = async (expression) => {
    const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r && r.exceptionDetails) throw new Error(r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text);
    return r && r.result ? r.result.value : undefined;
  };
  const until = async (expression, label) => {
    for (let i = 0; i < 100; i++) { if (await ev(expression)) return; await nap(100); }
    throw new Error("timed out waiting for " + label + ": " + (await ev("document.body.innerText.slice(0, 400)")));
  };
  const click = (sel) => ev("document.querySelector(" + JSON.stringify(sel) + ").click()");
  const text = (sel) => ev("document.querySelector(" + JSON.stringify(sel) + ").innerText");
  const shot = async (name) => {
    if (!process.env.SNAPSHOT_SHOTS) return;
    const m = await cdp("Page.getLayoutMetrics");
    const height = Math.min(Math.ceil(m.cssContentSize.height), 6000);
    const r = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: m.cssLayoutViewport.clientWidth, height, scale: 1 } });
    fs.writeFileSync(path.join(process.env.SNAPSHOT_SHOTS, name + ".png"), Buffer.from(r.data, "base64"));
  };
  return {
    base, ev, nap, cdp, until, click, text, shot, books,
    close: () => { try { ws.close(); } catch (err) {} chrome.kill(); server.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {} },
  };
}

test("GM submission and Admin Results in Chrome", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const p = await startApp();
  try {
    await p.cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

    // Admin lands on results for the latest week.
    await p.cdp("Page.navigate", { url: p.base + "/__setup.html?as=admin" });
    await p.until("!!document.querySelector('#ssTable')", "admin results");
    assert.equal(await p.ev("document.querySelector('a[data-nav=snapshots]').hidden"), false);
    assert.equal(await p.ev("document.querySelector('#ssTab-results').getAttribute('aria-selected')"), "true");
    assert.equal(await p.ev("document.querySelector('#ssResultWeek').value"), "2026-03-29");
    const statuses = () => p.ev("[...document.querySelectorAll('.ss-status-item')].map(n => n.dataset.store + ':' + n.dataset.status)");
    assert.deepEqual(await statuses(), ["WPR:late", "CPR:submitted", "WZ:missing", "SPZ:submitted"]);
    assert.match(await p.text(".ss-status-item[data-store=CPR]"), /Mon, Mar 30 10:15 AM/);
    assert.equal(await p.ev("document.querySelectorAll('#ssChart .ss-group').length"), 12);
    assert.ok(await p.ev("document.querySelector('#ssChart .ss-bar').getBoundingClientRect().height > 50"));
    assert.deepEqual(await p.ev("[...document.querySelectorAll('#ssTable tbody tr')].map(r => r.dataset.store)"), ["WPR", "CPR", "SPZ"]);
    assert.deepEqual(await p.ev("[...document.querySelectorAll('#ssTable tr[data-store=CPR] td')].slice(0, 3).map(td => td.className)"), ["ss-cell ss-red", "ss-cell ss-yellow", "ss-cell ss-green"]);
    assert.equal(await p.ev("getComputedStyle(document.querySelector('#ssTable thead th')).backgroundColor"), "rgb(91, 63, 134)");
    assert.equal(await p.ev("document.querySelectorAll('.ss-reflection').length"), 3);
    assert.match(await p.text("#ssTopics"), /Store Meeting Topics[\s\S]*Combined Meeting Topics[\s\S]*Discussion Topics/);
    await p.shot("results");

    await p.ev("(()=>{const f=document.querySelector('#ssFilter');f.value='Z';f.dispatchEvent(new Event('change'));})()");
    assert.deepEqual(await p.ev("[...document.querySelectorAll('#ssTable tbody tr')].map(r => r.dataset.store)"), ["SPZ"]);
    assert.equal(await p.ev("document.querySelectorAll('#ssChart .ss-group').length"), 11);
    await p.ev("(()=>{const f=document.querySelector('#ssFilter');f.value='all';f.dispatchEvent(new Event('change'));})()");
    await p.click("#ssPrevWeek");
    assert.equal(await p.ev("document.querySelector('#ssResultWeek').value"), "2026-03-22");
    assert.deepEqual(await p.ev("[...document.querySelectorAll('#ssTable tbody tr')].map(r => r.dataset.store)"), ["CPR"]);
    await p.click("#ssNextWeek");
    assert.equal(await p.ev("document.querySelector('#ssResultWeek').value"), "2026-03-29");

    // Admin can pick any store on the submit tab.
    await p.click("#ssTab-submit");
    await p.until("!!document.querySelector('#ssStore')", "admin submit tab");
    assert.deepEqual(await p.ev("[...document.querySelectorAll('#ssStore option')].map(o => o.value)"), ["", "WPR", "CPR", "WZ", "SPZ"]);
    await p.ev("(()=>{const s=document.querySelector('#ssStore');s.value='WPR';s.dispatchEvent(new Event('change'));})()");
    assert.equal(await p.ev("document.querySelectorAll('.ss-rating').length"), 10);
    assert.equal(await p.ev("document.querySelector('#ssWeek').value"), "2026-03-29");
    assert.equal(await p.ev("document.querySelector('#ssDuplicate').hidden"), false);

    // A store GM lands on a locked form.
    await p.cdp("Page.navigate", { url: p.base + "/__setup.html?as=gm" });
    await p.until("document.querySelector('#ssName') && document.querySelector('#ssName').value === 'Manager D'", "gm form");
    assert.equal(await p.ev("document.querySelector('#ssTab-submit').getAttribute('aria-selected')"), "true");
    assert.equal(await p.ev("document.querySelector('#ssName').readOnly && document.querySelector('#ssStore').readOnly"), true);
    assert.match(await p.ev("document.querySelector('#ssStore').value"), /^WZ/);
    assert.equal(await p.ev("document.querySelector('#ssWeek').value"), "2026-03-28");
    assert.equal(await p.ev("document.querySelectorAll('.ss-rating').length"), 11);
    assert.equal(await p.ev("document.querySelector('#ssDuplicate').hidden"), true);
    await p.click("#ssRubric summary");
    assert.equal(await p.ev("document.querySelector('#ssRubric').open"), true);
    assert.match(await p.text("#ssRubric"), /where most honest weeks should land/);
    await p.click("#ssRubric summary");

    await p.click("#ssSubmit");
    assert.match(await p.text("#ssErrors"), /Rate Sales/);
    const before = p.books.z._rows.length;
    await p.ev("document.querySelectorAll('.ss-rating').forEach(f => f.querySelector('input[value=\"8\"]').closest('label').click())");
    assert.equal(await p.text("#ssProgress"), "11 of 11 areas rated");
    await p.ev("['exceeded','underperformed','commitment','discussionTopics'].forEach(k => { const t = document.querySelector('#ss-' + k); t.value = 'Browser ' + k; t.dispatchEvent(new Event('input')); })");
    await p.shot("submit");
    await p.click("#ssSubmit");
    await p.until("!!document.querySelector('#ssDone')", "submitted");
    assert.equal(p.books.z._rows.length, before + 1);
    const row = p.books.z._rows[before];
    assert.equal(row[1], "'Manager D");
    assert.equal(row[2], "3/28/2026");
    assert.equal(row[3], 8);
    assert.equal(row[17], "'Browser discussionTopics");

    await p.click("#ssTab-results");
    await p.until("!!document.querySelector('#ssTable tr[data-store=WZ]')", "gm results");
    assert.deepEqual(await statuses(), ["WZ:late"]);

    // Phone width keeps the page from spilling sideways.
    await p.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 800, deviceScaleFactor: 1, mobile: true });
    await p.nap(200);
    assert.ok(await p.ev("document.documentElement.scrollWidth <= window.innerWidth + 1"));
  } finally {
    p.close();
  }
});
