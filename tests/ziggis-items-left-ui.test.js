// Ziggi's Monthly Inventory remaining counts leave out No location items. All data is made up.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHarness } from "./gas-harness.js";
import { sampleCatalog } from "./ziggis-fixture.js";
import { chromePath, closeServer, openChromePage } from "./chrome-harness.js";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function startApp(opts = {}) {
  const h = createHarness();
  const pw = { password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" };
  h.call({ action: "bootstrapAdmin", name: "Sample Admin", email: "admin@example.com", ...pw });
  const admin = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" });
  h.call({ action: "addUser", token: admin.token, name: "Sample Manager", email: "manager@example.com", storeRoles: { WZ: "manager" }, password: "shared-secret", mustChangePassword: false });
  const mgr = h.call({ action: "login", email: "manager@example.com", password: "shared-secret" });
  const catalog = sampleCatalog("WZ");
  catalog.local = [{ id: "l1", name: "Sample Local Milk", type: "B", uom: "Case", price: 20 }];
  catalog.monthly = [
    { id: "i1", name: "Sample Cups", type: "B", category: "Sample", uom: "Case", price: 5, location: "1110" },
    { id: "i2", name: "Sample Lids", type: "B", category: "Sample", uom: "Case", price: 2, location: "1120" },
    { id: "i3", name: "Sample Straws", type: "B", category: "Sample", uom: "Case", price: 2 },
    { id: "i4", name: "Sample Stirrers", type: "B", category: "Sample", uom: "Case", price: 2, location: "99999" },
    { id: "i5", name: "Sample Napkins", type: "B", category: "Sample", uom: "Case", price: 2, location: "99110" },
  ];
  assert.equal(h.call({ action: "importZiggisCatalog", token: admin.token, store: "WZ", catalog }).ok, true);
  const count = h.call({ action: "saveZiggisDraft", token: admin.token, store: "WZ", workflow: "monthly", period: "2026 03" });
  assert.equal(h.call({ action: "saveZiggisDraft", token: admin.token, sessionId: count.session.id, revision: 1, counts: (opts.counts || {}) }).ok, true);
  for (const [unit, name] of Object.entries(opts.names || {})) h.call({ action: "saveZiggisUnitName", token: admin.token, store: "WZ", unit, name });
  const floorIds = opts.floor || ["l1", "i1", "i2", "i5"];
  assert.equal(h.call({ action: "saveZiggisFloorOrder", token: admin.token, store: "WZ", ids: floorIds, removed: ["l1", "i1", "i2", "i3", "i4", "i5"].filter((id) => !floorIds.includes(id)) }).ok, true);
  h.call({ action: "saveZiggisFeed", token: admin.token, store: "WZ", revel: { days: 28, sold: { f1: 96, f2: 96 } } });
  for (const who of [mgr, admin]) h.call({ action: "setProfilePhoto", token: who.token, avatarDataUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCABgAGADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD0iiiivMOsKKKKACiiigAooooAKKKKACiiigAooooAKKKiuZ1tbWa4cEpEjOwXqQBnigCprGsW+jWZmmO524jiB5c/0Hqf/rCuJu/GmqzvmBo7ZATgIgYkdsls9PbFY+oahcanePc3L7nbgAdFHYAdhVWg0UbG/B4y1iFyzzRzgjG2SMAD3+XBrstD8QW+txMFXyrhOWhLZOPUHuP5flny6pba5mtLhLi3kMcqHKsO1AOKZ7HRVLSL/wDtPSre8K7WkX5hjA3A4OPbIOKu0GYUUUUAFFFFABWL4s/5Fm8/4B/6GtbVV7+0W+sJ7V8ASoVyV3bT2OPY8/hQC3PH6Klubaa0uHt7iMxyocMp7VFQbBRRTkRpHVEUs7EBVUZJPoKAO/8AAv8AyBJv+vlv/QVrp6zdB086Zo0Fu6gS43SYAHzHnBx1x0z7VpUGT3CiiigQUUUUAFFFFAGPr+gQ61b5GI7tB+7k9f8AZb2/l+YPCXfhvVrN9rWUkgJIDQjeDjvxyPxxXoOoa9pumEpcXA80AnykG5umcYHTORjOKwp/HsCuBb2EkiY5MkgQ5+gBoKTZzEHh/VrlyiafOCBn94uwfm2BXbeHvDKaRm4uCkt4cgMvKxj2z3Pr+HrnOh8fRNKBNp7pH3ZJQxH4ED+dbWn+JdL1FkjjuPLmbpHKNpznAGehJ9AaBts16KKKCAooooAKKKKAGu6xozuwVFBLMxwAPU1wWu+L57p3t9Ocw24I/erlXfHoew/Xj3xVnxprTbzpMONmFadsck9Qv8jkf4542guMeoUUUUFhRRRQBv6J4pu9LKwzk3FpkZVjlkGMfKfy46cds5r0S2uYbu3S4t5BJE4yrDvXjldL4Q1prK9Wwkx9nuH4OOVc8Dp1zgD9fXIRKPU9DooooICormdbW1muHBKRIzsF6kAZ4qWsjxPM8Hhu9eNtrFQhOM8MwB/QmgEeYzTPcTyTStukkYuxxjJJyaZRRQbBRRRQAUUUUAFFFFAHrOi3p1DRrW6Yku6YckAZYcE8e4NX65vwRM8mgsjtlYp2RBjoMA/zJrpKDF7n/9k=" });
  const control = { failName: "" };
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/json", ".ico": "image/x-icon" };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/api") {
      let body = "";
      req.on("data", (d) => { body += d; });
      req.on("end", () => {
        const request = JSON.parse(body || "{}");
        let reply;
        if (request.action === "saveZiggisUnitName" && control.failName) reply = { ok: false, error: control.failName, message: "Unknown action." };
        else reply = h.call(request);
        if (opts.oldServer) {
          const strip = (r) => { if (r && typeof r === "object") { delete r.unitNames; delete r.unitNamesRevision; (r.results || []).forEach(strip); } };
          reply = JSON.parse(JSON.stringify(reply));
          strip(reply);
        }
        res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(reply));
      });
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
  let chrome;
  try {
    chrome = await openChromePage("zig-unit-names-test");
  } catch (err) {
    closeServer(server);
    throw err;
  }
  const cdp = chrome.cdp;
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r && r.result ? r.result.value : undefined; };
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
    close: () => { chrome.close(); closeServer(server); },
  };
  try {
    await cdp("Page.enable");
    await cdp("Runtime.enable");
    await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await cdp("Page.navigate", { url: base + "/__setup.html" });
    await until("!!document.querySelector('[data-workflow=dry]')", "inventory hub");
    await ev("window.confirm = () => true");
    Object.defineProperty(page, "failName", { get: () => control.failName, set: (v) => { control.failName = v; } });
    page.until = until;
    page.text = () => ev("document.querySelector('#inventoryRoot').innerText");
    return page;
  } catch (err) {
    page.close();
    throw err;
  }
}



const plain = (v) => JSON.parse(JSON.stringify(v));

async function openCount(opts = {}) {
  const p = await startApp(opts);
  await p.click('[data-workflow="' + (opts.workflow || "monthly") + '"]');
  await p.until("!!document.querySelector('.inv-list')", "count list");
  return p;
}

async function setInput(p, sel, value) {
  const ok = await p.ev("(()=>{const i=document.querySelector(" + JSON.stringify(sel) + ");if(!i)return false;i.value=" + JSON.stringify(value) + ";i.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
  assert.equal(ok, true, "missing " + sel);
}
async function pickArea(p, code) {
  await p.ev("(()=>{const s=document.querySelector('#invAreaPick');s.value=" + JSON.stringify(code) + ";s.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await p.nap(150);
}
async function search(p, text) {
  const closed = await p.ev("document.querySelector('#invCountSearch').hidden");
  if (closed) await p.click("#invCountFindOpen");
  await setInput(p, "#invCountFind", text);
}
const textOf = (p, sel) => p.ev("(()=>{const n=document.querySelector(" + JSON.stringify(sel) + ");return n?n.textContent:null})()");
const inventory = (p) => p.h.call({ action: "getZiggisInventory", token: p.admin, store: "WZ" });
const sessions = (p) => JSON.stringify(p.h.sheets.ZiggisInventory._rows.filter((r) => r[2] === "session"));
async function shot(p, name) {
  const dir = process.env.B6_ITEMS_LEFT_SHOTS;
  if (!dir) return;
  await p.nap(250);
  const r = await p.cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), Buffer.from(r.data, "base64"));
}
const visible = (p, sel) => p.ev("(()=>{const n=document.querySelector(" + JSON.stringify(sel) + ");if(!n)return false;const r=n.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(n).display!=='none';})()");



const active = (p) => p.ev("(()=>{const n=document.querySelector('.inv-item.is-active');return n?n.dataset.key:''})()");
const progress = (p) => p.ev("(()=>{const n=document.querySelector('#invBarProgress progress');return [n.value,n.max]})()");
const area = (p) => p.ev("document.querySelector('#invAreaPick') ? document.querySelector('#invAreaPick').value : ''");

test("remaining counts, jumping, On Floor, and Review leave out No location items", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const p = await openCount({ counts: { "998|l1": { c: 1, e: 1 }, "001|i1": { c: 4, e: 0 } } });
  try {
    // Storage: l1, i1, i2, i5. Floor: l1, i1, i2, i5. Counted: l1, l1 floor, i1, i1 floor.
    await pickArea(p, "001");
    assert.equal(await textOf(p, "#invLeft"), "4 items left");
    assert.deepEqual(await progress(p), [4, 8]);
    await shot(p, "01-items-left.png");
    const before = sessions(p);

    await pickArea(p, "FLOOR");
    assert.equal(await textOf(p, "#invLeft"), "4 items left");

    // Starting inside No location wraps around to the located items.
    await pickArea(p, "999");
    assert.equal(await textOf(p, "#invAreaTitle"), "No location");
    assert.deepEqual(await p.ev("[...document.querySelectorAll('.inv-item')].map(n=>n.dataset.key)"), ["999|i3", "999|i4"]);
    await p.click("#invJump");
    assert.ok(!(await active(p)).startsWith("999|"));
    assert.equal(await area(p), "001");

    // Search still finds the item, and Edit still opens it.
    await search(p, "Sample Straws");
    await p.click('[data-search-key="999|i3"]');
    await p.click(".inv-edit-open");
    await p.until("!!document.querySelector('[data-edit-id=\"i3\"]')", "edit no location item");
    await p.click(".inv-count-bar .inv-back");
    await p.until("!!document.querySelector('.inv-list')", "count");

    await p.tapText("Review");
    await p.until("!!document.querySelector('.inv-blank')", "review");
    assert.match(await textOf(p, ".inv-blank summary"), /4 items left blank/);
    const names = await textOf(p, ".inv-blank-list");
    assert.doesNotMatch(names, /Sample Straws|Sample Stirrers/);
    assert.match(names, /Sample Lids/);
    assert.match(names, /Sample Napkins/);
    assert.equal(sessions(p), before);

    await p.tapText("← Back to count");
    await p.until("!!document.querySelector('.inv-list')", "count again");
    // A No location item can still be counted without changing the remaining count.
    await pickArea(p, "999");
    await p.click("#inv-c-999-i3");
    await p.press("2");
    assert.equal(await p.box("inv-c-999-i3"), "2");
    assert.equal(await textOf(p, "#invLeft"), "4 items left");
    assert.deepEqual(await progress(p), [4, 8]);
  } finally { p.close(); }
});

test("when only No location items are uncounted, the count is finished", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const counts = {};
  for (const [id, a] of [["l1", "998"], ["i1", "001"], ["i2", "001"], ["i5", "099"]]) {
    counts[a + "|" + id] = { c: 1, e: 1, localSplit: a === "998" ? true : undefined };
    if (a !== "998") delete counts[a + "|" + id].localSplit;
  }
  const p = await openCount({ counts });
  try {
    const before = sessions(p);
    await pickArea(p, "099");
    assert.equal(await textOf(p, "#invLeft"), "Everything is counted");
    assert.equal(await textOf(p, "#invJump"), "Review & submit");
    assert.deepEqual(await progress(p), [8, 8]);
    await p.click("#invJump");
    await p.until("/Review Monthly/i.test(document.querySelector('#inventoryRoot').innerText)", "review");
    assert.equal(await p.ev("!!document.querySelector('.inv-blank')"), false);
    assert.equal(sessions(p), before);
  } finally { p.close(); }
});

test("jumping skips No location at the end and wraps to an earlier item", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const p = await openCount({
    floor: [],
    counts: {
      "998|l1": { c: 1, e: 1, localSplit: true },
      "001|i1": { c: null, e: 1 },
      "001|i2": { c: 1, e: 1 },
    },
  });
  try {
    await pickArea(p, "099");
    await p.click("#inv-c-099-i5");
    await p.press("1");
    assert.equal(await textOf(p, "#invLeft"), "1 item left");
    await p.click("#invJump");
    assert.equal(await active(p), "001|i1");
  } finally { p.close(); }
});

test("other Ziggi's lists keep their remaining counts", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const p = await openCount({ workflow: "dry" });
  try {
    // d1, d2, d3 (no location), d4, d5. Frozen items may be excluded from dry.
    const n = await p.ev("[...document.querySelectorAll('#invAreaPick option')].reduce((sum,o)=>{const m=o.text.match(/(\\d+)\\/(\\d+)\\s*$/);return sum+(m?Number(m[2]):0)},0)");
    assert.ok(n > 0);
    assert.equal(await textOf(p, "#invLeft"), n + (n === 1 ? " item left" : " items left"));
  } finally { p.close(); }
});
