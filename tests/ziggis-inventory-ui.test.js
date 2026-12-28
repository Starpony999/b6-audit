// Ziggi's Inventory / Order in headless Chrome against a made-up item list.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHarness } from "./gas-harness.js";
import { sampleCatalog } from "./ziggis-fixture.js";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chromePath = ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium"].find((p) => fs.existsSync(p));

async function startApp() {
  const h = createHarness();
  const pw = { password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" };
  h.call({ action: "bootstrapAdmin", name: "Sample Admin", email: "admin@example.com", ...pw });
  const admin = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" });
  h.call({ action: "addUser", token: admin.token, name: "Sample Manager", email: "manager@example.com", storeRoles: { WZ: "manager" }, password: "shared-secret", mustChangePassword: false });
  const mgr = h.call({ action: "login", email: "manager@example.com", password: "shared-secret" });
  assert.equal(h.call({ action: "importZiggisCatalog", token: admin.token, store: "WZ", catalog: sampleCatalog("WZ") }).ok, true);
  h.call({ action: "saveZiggisFeed", token: admin.token, store: "WZ", revel: { days: 28, sold: { f1: 96, f2: 96 } } });
  for (const who of [mgr, admin]) h.call({ action: "setProfilePhoto", token: who.token, avatarDataUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCABgAGADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD0iiiivMOsKKKKACiiigAooooAKKKKACiiigAooooAKKKiuZ1tbWa4cEpEjOwXqQBnigCprGsW+jWZmmO524jiB5c/0Hqf/rCuJu/GmqzvmBo7ZATgIgYkdsls9PbFY+oahcanePc3L7nbgAdFHYAdhVWg0UbG/B4y1iFyzzRzgjG2SMAD3+XBrstD8QW+txMFXyrhOWhLZOPUHuP5flny6pba5mtLhLi3kMcqHKsO1AOKZ7HRVLSL/wDtPSre8K7WkX5hjA3A4OPbIOKu0GYUUUUAFFFFABWL4s/5Fm8/4B/6GtbVV7+0W+sJ7V8ASoVyV3bT2OPY8/hQC3PH6Klubaa0uHt7iMxyocMp7VFQbBRRTkRpHVEUs7EBVUZJPoKAO/8AAv8AyBJv+vlv/QVrp6zdB086Zo0Fu6gS43SYAHzHnBx1x0z7VpUGT3CiiigQUUUUAFFFFAGPr+gQ61b5GI7tB+7k9f8AZb2/l+YPCXfhvVrN9rWUkgJIDQjeDjvxyPxxXoOoa9pumEpcXA80AnykG5umcYHTORjOKwp/HsCuBb2EkiY5MkgQ5+gBoKTZzEHh/VrlyiafOCBn94uwfm2BXbeHvDKaRm4uCkt4cgMvKxj2z3Pr+HrnOh8fRNKBNp7pH3ZJQxH4ED+dbWn+JdL1FkjjuPLmbpHKNpznAGehJ9AaBts16KKKCAooooAKKKKAGu6xozuwVFBLMxwAPU1wWu+L57p3t9Ocw24I/erlXfHoew/Xj3xVnxprTbzpMONmFadsck9Qv8jkf4542guMeoUUUUFhRRRQBv6J4pu9LKwzk3FpkZVjlkGMfKfy46cds5r0S2uYbu3S4t5BJE4yrDvXjldL4Q1prK9Wwkx9nuH4OOVc8Dp1zgD9fXIRKPU9DooooICormdbW1muHBKRIzsF6kAZ4qWsjxPM8Hhu9eNtrFQhOM8MwB/QmgEeYzTPcTyTStukkYuxxjJJyaZRRQbBRRRQAUUUUAFFFFAHrOi3p1DRrW6Yku6YckAZYcE8e4NX65vwRM8mgsjtlYp2RBjoMA/zJrpKDF7n/9k=" });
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
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<script>localStorage.clear();sessionStorage.clear();localStorage.setItem('b6audit.token'," + JSON.stringify(mgr.token) + ");localStorage.setItem('b6audit.previewScript',location.origin+'/api');location.replace('/#/inventory');<\/script>");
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
  const chrome = spawn(chromePath, ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=0", "--user-data-dir=/tmp/zig-inv-test-" + process.pid + "-" + Math.random().toString(36).slice(2), "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const wsUrl = await new Promise((ok, no) => {
    let b = "";
    chrome.stderr.on("data", (d) => { b += d; const m = b.match(/listening on (ws:\S+)/); if (m) ok(m[1]); });
    setTimeout(() => no(new Error("chrome did not start")), 20000);
  });
  const list = await (await fetch(wsUrl.replace("ws://", "http://").replace(/\/devtools.*/, "/json/list"))).json();
  const ws = new WebSocket(list.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let id = 0;
  const waiting = new Map();
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (waiting.has(m.id)) { waiting.get(m.id)(m.result); waiting.delete(m.id); } });
  const cdp = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const ev = async (expression) => (await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result?.value;
  const until = async (expression, label) => {
    for (let i = 0; i < 80; i++) { if (await ev(expression)) return; await nap(150); }
    throw new Error("timed out waiting for " + label);
  };
  const page = {
    h, ev, nap, cdp, admin: admin.token,
    click: async (sel) => { const ok = await ev("(()=>{const n=document.querySelector(" + JSON.stringify(sel) + ");if(!n)return false;n.click();return true})()"); assert.equal(ok, true, "missing " + sel); await nap(180); },
    tapText: async (text) => { const ok = await ev("(()=>{const b=[...document.querySelectorAll('#inventoryRoot button')].find(x=>x.innerText.trim().startsWith(" + JSON.stringify(text) + "));if(!b)return false;b.click();return true})()"); assert.equal(ok, true, "missing button " + text); await nap(250); },
    press: (k) => page.click('#invListPad [data-key-press="' + k + '"]'),
    key: async (k, modifiers = 0) => {
      const vk = { Enter: 13, Backspace: 8, Tab: 9, ArrowUp: 38, ArrowDown: 40 }[k] || k.toUpperCase().charCodeAt(0);
      await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: k, windowsVirtualKeyCode: vk, modifiers, text: k.length === 1 ? k : (k === "Enter" ? "\r" : undefined) });
      await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: k, windowsVirtualKeyCode: vk, modifiers });
      await nap(150);
    },
    active: () => ev("(document.querySelector('.inv-qty-box.is-on')||{}).id || ''"),
    box: (id) => ev("(document.querySelector('#" + id + " .inv-qty-value')||{}).textContent"),
    padHidden: () => ev("document.querySelector('#invListPad').hidden"),
    close: () => { try { ws.close(); } catch (err) {} chrome.kill(); server.close(); },
  };
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await cdp("Page.navigate", { url: base + "/__setup.html" });
  await until("!!document.querySelector('[data-workflow=dry]')", "inventory hub");
  await ev("window.confirm = () => true");
  page.until = until;
  page.text = () => ev("document.querySelector('#inventoryRoot').innerText");
  return page;
}


test("Ziggi's hub, counting, edit, orders, monthly, and settings work in the browser", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const p = await startApp();
  try {
    assert.match(await p.ev("document.querySelector('.inv-loaded').innerText"), /^Updated /);
    assert.equal(await p.ev("document.querySelectorAll('[data-workflow]').length"), 5);
    await p.click(".inv-load-now");
    await p.until("document.querySelector('.inv-load-now') && !document.querySelector('.inv-load-now').disabled", "refresh");

    await p.click("[data-workflow=dry]");
    await p.until("!!document.querySelector('.inv-list')", "dry list");
    assert.equal(await p.active(), "inv-c-001-d1");
    await p.press("6");
    await p.click("#invNext");
    assert.equal(await p.active(), "inv-c-001-d4");
    await p.click("#invPrev");
    assert.equal(await p.active(), "inv-c-001-d1");
    await p.key("5");
    assert.equal(await p.padHidden(), true);

    await p.click(".inv-edit-open");
    await p.until("!!document.querySelector('.inv-edit-list')", "edit");
    await p.click('[data-edit-index="0"] [data-move="down"]');
    await p.click(".inv-save-edit");
    await p.until("!!document.querySelector('.inv-list')", "after edit");
    assert.equal(await p.ev("document.querySelector('.inv-item').dataset.key"), "001|d4");
    assert.equal(await p.box("inv-c-001-d1"), "5");

    await p.click('[data-layout="focus"]');
    await p.until("!!document.querySelector('.inv-focus')", "focus");
    await p.key("7");
    assert.equal(await p.ev("document.querySelector('#invFocusPad').hidden"), true);
    await p.click("#invFocusPadToggle");
    assert.equal(await p.ev("document.querySelector('#invFocusPad').hidden"), false);
    await p.click('[data-layout="list"]');

    await p.click(".inv-review-open");
    await p.until("!!document.querySelector('.zig-csv')", "dry review");
    assert.match(await p.text(), /left blank will be submitted as 0/);
    await p.click(".zig-portal");
    await p.until("!!document.querySelector('.zig-waiting')", "portal waiting");
    let claim = null;
    for (let i = 0; i < 40 && !(claim && claim.job); i++) { claim = p.h.call({ action: "claimZiggisOrderJob", token: p.admin }); if (!claim.job) await p.nap(100); }
    assert.equal(claim.job.vendor, "goldseal");
    await p.until("!!document.querySelector('.zig-steps [data-step=processing].is-now')", "processing");
    p.h.call({ action: "completeZiggisOrderJob", token: p.admin, jobId: claim.job.id, claimToken: claim.claimToken, status: "confirmed", confirmation: "SAMPLE-CART-1" });
    await p.until("!!document.querySelector('.zig-receipt')", "receipt");
    assert.match(await p.ev("document.querySelector('.zig-receipt').innerText"), /SAMPLE-CART-1/);
    assert.equal(await p.ev("document.querySelector('.zig-portal').hidden"), true);
    await p.tapText("← Back");

    await p.until("!!document.querySelector('[data-workflow=frozen]')", "hub");
    await p.click("[data-workflow=frozen]");
    await p.until("!!document.querySelector('.inv-list')", "frozen list");
    assert.match(await p.text(), /Don't forget Sweet Cream Cold Foam/);
    await p.press("4");
    await p.click(".inv-review-open");
    await p.until("!!document.querySelector('.zig-pallet')", "frozen review");
    assert.match(await p.ev("document.querySelector('.zig-pallet').innerText"), /target 170–190/);
    assert.match(await p.ev("document.querySelector('.zig-pallet').innerText"), /of 73 cu ft/);
    assert.match(await p.text(), /Café ONLY Pastries/);
    assert.ok(await p.ev("!!document.querySelector('.zig-countdown[data-level]')"));
    await p.click(".inv-submit");
    await p.until("document.querySelector('#inventoryRoot').innerText.includes('Saved ')", "frozen saved");
    await p.tapText("← Back");

    for (const [w, label] of [["milk", "Submit to Prairie Farms"], ["pepsi", "Submit to Pepsi"]]) {
      await p.until("!!document.querySelector('[data-workflow=" + w + "]')", "hub");
      await p.click("[data-workflow=" + w + "]");
      await p.until("!!document.querySelector('.inv-list')", w);
      if (w === "milk") {
        await p.click(".inv-edit-open");
        await p.until("!!document.querySelector('.zig-add-item')", "milk edit");
        await p.click(".zig-par-help");
        assert.equal(await p.ev("document.querySelector('.zig-edit-parWed').value"), "20");
        assert.equal(await p.ev("document.querySelector('.zig-edit-parFri').value"), "20");
        assert.equal(await p.ev("!!document.querySelector('.zig-edit-par')"), false, "milk edit shows the two order Pars");
        await p.click(".zig-add-item");
        await p.ev("(()=>{const i=document.querySelector('[data-edit-index=\"1\"] .zig-edit-name');i.value='Sample Cream';i.dispatchEvent(new Event('input'));})()");
        await p.click(".inv-save-edit");
        await p.until("!!document.querySelector('.inv-list')", "after milk edit");
        assert.match(await p.text(), /Sample Cream/);
      }
      await p.click(".inv-review-open");
      await p.until("!!document.querySelector('.zig-portal')", w + " review");
      assert.equal(await p.ev("document.querySelector('.zig-portal').innerText"), label);
      await p.click(".inv-submit");
      await p.until("document.querySelector('#inventoryRoot').innerText.includes('Saved ')", w + " saved");
      if (w === "pepsi") {
        await p.click(".zig-portal");
        await p.until("!!document.querySelector('.zig-waiting')", "pepsi waiting");
        let c = null;
        for (let i = 0; i < 40 && !(c && c.job); i++) { c = p.h.call({ action: "claimZiggisOrderJob", token: p.admin }); if (!c.job) await p.nap(100); }
        p.h.call({ action: "completeZiggisOrderJob", token: p.admin, jobId: c.job.id, claimToken: c.claimToken, status: "failed", error: "Sample outage." });
        await p.until("!!document.querySelector('.zig-csv-fallback')", "fallback");
        assert.match(await p.ev("document.querySelector('.zig-portal-failed').innerText"), /Sample outage/);
        assert.equal(await p.ev("document.querySelector('.zig-portal').innerText"), "Try again");
      }
      await p.tapText("← Back");
    }

    await p.until("!!document.querySelector('[data-workflow=monthly]')", "hub");
    await p.click("[data-workflow=monthly]");
    await p.until("!!document.querySelector('.inv-list')", "monthly");
    await p.press("2");
    await p.click("#invNext");
    assert.equal(await p.active(), "inv-e-001-i4");
    await p.click(".inv-review-open");
    await p.until("!!document.querySelector('.zig-table')", "monthly review");
    assert.match(await p.text(), /Prairie Farms Milk Prices/);
    await p.click(".inv-submit");
    await p.until("document.querySelector('#inventoryRoot').innerText.includes('Export .xlsx')", "monthly saved");
    await p.tapText("← Back");

    await p.until("!!document.querySelector('[data-workflow=dry]')", "hub");
    await p.tapText("Inventory Settings");
    await p.until("!!document.querySelector('#zigHolidayOverride')", "settings");
    await p.ev("(()=>{const i=document.querySelector('[data-setting=frozenMax]');i.value='200';i.dispatchEvent(new Event('input'));})()");
    await p.click(".inv-submit");
    await p.until("document.querySelector('#inventoryRoot').innerText.includes('Settings saved.')", "settings saved");
  } finally {
    p.close();
  }
});

test("Milk Order picks the Wed or Fri order, switches Pars, and saves both Pars", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const p = await startApp();
  try {
    const set = (sel, value) => p.ev("(()=>{const i=document.querySelector(" + JSON.stringify(sel) + ");i.value=" + JSON.stringify(value) + ";i.dispatchEvent(new Event('input'));})()");
    const pressed = () => p.ev("(document.querySelector('.zig-milk-window-btn[aria-pressed=\"true\"]')||{}).dataset?.milkWindow");
    const factText = (label) => p.ev("(()=>{const f=[...document.querySelectorAll('.inv-line .inv-fact')].find(x=>x.querySelector('span').textContent===" + JSON.stringify(label) + ");return f?f.querySelector('strong').textContent:null})()");

    // Give the sample milk two different Pars in Edit.
    await p.click("[data-workflow=milk]");
    await p.until("!!document.querySelector('.inv-list')", "milk list");
    assert.equal(await p.ev("document.querySelectorAll('.zig-milk-window-btn').length"), 2);
    const auto = [4, 5].includes(new Date().getDay()) ? "fri" : "wed";
    assert.equal(await pressed(), auto, "auto-selects the next upcoming order day");
    await p.click(".inv-edit-open");
    await p.until("!!document.querySelector('.zig-edit-parWed')", "milk edit");
    assert.match(await p.text(), /Wed \(Fri del\.\) Par/);
    assert.match(await p.text(), /Fri \(Tue del\.\) Par/);
    assert.equal(await p.ev("document.querySelector('.zig-edit-parWed').value"), "10", "older single Par fills both");
    assert.equal(await p.ev("document.querySelector('.zig-edit-parFri').value"), "10");
    await set('[data-edit-index="0"] .zig-edit-parWed', "12");
    await set('[data-edit-index="0"] .zig-edit-parFri', "4");
    await p.click(".inv-save-edit");
    await p.until("!!document.querySelector('.inv-list')", "after milk edit");
    const cat = p.h.call({ action: "getZiggisInventory", token: p.admin, store: "WZ" }).catalog.milk.find((i) => i.id === "m1");
    assert.equal(cat.parWed, 12);
    assert.equal(cat.parFri, 4);

    // Count on hand 8, then review: suggested = Par + 5/day x 3 days - 8.
    await p.press("8");
    const shownPar = () => p.ev("(document.querySelector('.inv-par')||{}).textContent || ''");
    await p.click('[data-milk-window="wed"]');
    await p.until("(document.querySelector('.zig-milk-window-copy')||{}).textContent === 'Order Wednesday for Friday delivery.'", "wed copy");
    assert.match(await shownPar(), /12/);
    await p.click('[data-milk-window="fri"]');
    await p.until("(document.querySelector('.zig-milk-window-copy')||{}).textContent === 'Order Friday for Tuesday delivery.'", "fri copy");
    assert.match(await shownPar(), /\b4\b/);
    await p.click('[data-milk-window="wed"]');
    await p.until("(document.querySelector('.inv-par')||{}).textContent.includes('12')", "wed par on count");

    await p.click(".inv-review-open");
    await p.until("!!document.querySelector('.inv-line')", "milk review");
    assert.equal(await pressed(), "wed");
    assert.equal(await factText("Par"), "12");
    assert.equal(await factText("Suggested"), "19");
    await p.click('[data-milk-window="fri"]');
    await p.until("[...document.querySelectorAll('.inv-line .inv-fact')].some(f=>f.querySelector('span').textContent==='Suggested' && f.querySelector('strong').textContent==='11')", "fri suggested");
    assert.equal(await pressed(), "fri");
    assert.equal(await factText("Par"), "4");
    assert.match(await p.text(), /Order Friday for Tuesday delivery/);

    // The picked window stays with the draft after leaving and coming back.
    await p.nap(2200);
    await p.tapText("← Back to count");
    await p.until("!!document.querySelector('.inv-list')", "back to milk count");
    assert.equal(await pressed(), "fri", "count screen keeps the saved window");
    await p.tapText("← Back");
    await p.until("!!document.querySelector('[data-workflow=milk]')", "hub");
    await p.click("[data-workflow=milk]");
    await p.until("!!document.querySelector('.zig-milk-window-btn')", "milk again");
    assert.equal(await pressed(), "fri", "saved window is kept");
    await p.click(".inv-review-open");
    await p.until("!!document.querySelector('.inv-line')", "milk review again");
    assert.equal(await factText("Suggested"), "11");
    await p.click(".inv-submit");
    await p.until("document.querySelector('#inventoryRoot').innerText.includes('Saved ')", "milk saved");
    assert.match(await p.text(), /Sample Milk/);
  } finally {
    p.close();
  }
});
