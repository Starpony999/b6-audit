// Two-unit counting keeps the item's sheet unit. All data is made up.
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
  catalog.local = [];
  catalog.monthly = [
    { id: "i1", name: "Sample Hot Cups", type: "B", category: "Sample", uom: "Sleeve", price: 2, location: "1110" },
    { id: "i2", name: "Sample Drink", type: "B", category: "Sample", uom: "Each", price: 2, location: "1120" },
    { id: "i3", name: "Sample Cups", type: "B", category: "Sample", uom: "Case", price: 5, location: "1130" },
  ];
  assert.equal(h.call({ action: "importZiggisCatalog", token: admin.token, store: "WZ", catalog }).ok, true);
  const count = h.call({ action: "saveZiggisDraft", token: admin.token, store: "WZ", workflow: "monthly", period: "2026 03" });
  assert.equal(h.call({ action: "saveZiggisDraft", token: admin.token, sessionId: count.session.id, revision: 1, counts: { "999|straw": { c: 3, e: 1 }, "001|i1": { c: 4, e: null } } }).ok, true);
  if (opts.legacy) {
    h.context.zigPut_("WZ", "caseSplit", { items: { i2: { on: true, label: "Cans", perCase: 24 } } }, null, {});
    const e = h.context.zigFind_(count.session.id);
    const d = h.context.zigData_(e);
    d.counts.i2 = { c: 163, e: null, sc: 163, sp: null };
    h.context.zigWrite_(e, {}, d);
  }
  for (const [unit, name] of Object.entries(opts.names || {})) h.call({ action: "saveZiggisUnitName", token: admin.token, store: "WZ", unit, name });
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
  const dir = process.env.B6_SHEET_UNIT_FIX_SHOTS;
  if (!dir) return;
  await p.nap(250);
  const r = await p.cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), Buffer.from(r.data, "base64"));
}
const visible = (p, sel) => p.ev("(()=>{const n=document.querySelector(" + JSON.stringify(sel) + ");if(!n)return false;const r=n.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(n).display!=='none';})()");


const labels = (p, key) => p.ev("[...document.querySelectorAll('.inv-item[data-key=\"" + key + "\"] .inv-qty-label')].map(n=>n.textContent)");
const draftCounts = (p) => {
  const row = p.h.sheets.ZiggisInventory._rows.filter((r) => r[2] === "session" && r[4] === "draft").pop();
  return row;
};
const sessionCounts = (p) => {
  const list = p.h.call({ action: "getZiggisInventory", token: p.admin, store: "WZ" });
  const id = list.drafts.monthly.id;
  return plain(p.h.call({ action: "getZiggisSession", token: p.admin, sessionId: id }).counts);
};


const setSelect = async (p, sel, value) => {
  const ok = await p.ev("(()=>{const i=document.querySelector(" + JSON.stringify(sel) + ");if(!i)return false;i.value=" + JSON.stringify(value) + ";i.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  assert.equal(ok, true, "missing " + sel);
};
const value = (p, sel) => p.ev("(document.querySelector(" + JSON.stringify(sel) + ")||{}).value");


test("Edit fills labels from the UOM and changes the sheet unit only after confirmation", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const p = await openCount();
  const sel = (id, cls) => '[data-split-id="' + id + '"] .' + cls;
  try {
    await pickArea(p, "001");
    await p.click(".inv-edit-open");
    await p.until("!!document.querySelector('[data-split-id=i1] .zig-split-switch')", "edit");
    await p.ev("window.asked=[]; window.answer=false; window.confirm=(m)=>{window.asked.push(m);return window.answer;}; true");

    await p.click(sel("i1","zig-split-switch"));
    assert.equal(await value(p, sel("i1","zig-split-case-label")), "Case");
    assert.equal(await value(p, sel("i1","zig-split-label")), "Sleeves");
    assert.equal(await textOf(p, sel("i1","zig-split-sheet-summary")), "Sheet counts in: Sleeves (same as today)");
    assert.equal(await visible(p, sel("i1","zig-split-sheet")), false);
    await setInput(p, sel("i1","zig-split-per"), "20");
    await p.ev("document.querySelector('[data-split-id=i1]').scrollIntoView({block:'center'}); true");
    await shot(p, "01-edit-sheet-counts-in-sleeves.png");

    await p.click(sel("i2","zig-split-switch"));
    assert.equal(await value(p, sel("i2","zig-split-case-label")), "Case");
    assert.equal(await value(p, sel("i2","zig-split-label")), "Each");
    assert.equal(await textOf(p, sel("i2","zig-split-sheet-summary")), "Sheet counts in: Each (same as today)");

    await p.click(sel("i3","zig-split-switch"));
    assert.equal(await value(p, sel("i3","zig-split-case-label")), "Case");
    assert.equal(await value(p, sel("i3","zig-split-label")), "");
    assert.equal(await textOf(p, sel("i3","zig-split-sheet-summary")), "Sheet counts in: Case (same as today)");

    await setInput(p, sel("i2","zig-split-per"), "12");
    await setInput(p, sel("i3","zig-split-label"), "Lids");
    await setInput(p, sel("i3","zig-split-per"), "20");
    await p.click(".inv-save-edit");
    await p.until('!document.querySelector(".inv-save-edit") && !!document.querySelector(".inv-list")', "saved default");
    assert.deepEqual(inventory(p).caseSplits.i1, { on: true, caseLabel: "Case", label: "Sleeves", perCase: 20, sheetUnit: "smaller" });
    assert.deepEqual(await p.ev("window.asked"), []);

    await p.click(".inv-edit-open");
    await p.until("!!document.querySelector('[data-split-id=i1] .zig-split-switch')", "edit again");
    await p.click(sel("i1","zig-split-sheet-change"));
    assert.equal(await visible(p, sel("i1","zig-split-sheet")), true);
    await setSelect(p, sel("i1","zig-split-sheet"), "larger");
    assert.deepEqual(await p.ev("window.asked"), []);
    assert.equal(await textOf(p, sel("i1","zig-split-sheet-summary")), "Sheet counts in: Case (changed from Sleeve)");
    await p.click(".inv-save-edit");
    assert.equal(await p.ev("window.asked.length"), 1);
    assert.match(await p.ev("window.asked[0]"), /This changes what goes on the sheet[\s\S]*Sample Hot Cups: from Sleeves to Case/);
    assert.equal(inventory(p).caseSplits.i1.sheetUnit, "smaller");
    assert.equal(await textOf(p, sel("i1","zig-split-sheet-summary")), "Sheet counts in: Case (changed from Sleeve)");

    await p.ev("window.answer=true");
    await p.click(".inv-save-edit");
    await p.until('!document.querySelector(".inv-save-edit") && !!document.querySelector(".inv-list")', "saved override");
    assert.equal(await p.ev("window.asked.length"), 2);
    assert.deepEqual(inventory(p).caseSplits.i1, { on: true, caseLabel: "Case", label: "Sleeves", perCase: 20, sheetUnit: "larger", sheetUnitChosen: true });

    await p.click(".inv-edit-open");
    await p.until("!!document.querySelector('[data-split-id=i1] .zig-split-switch')", "edit again");
    await p.click(sel("i1","zig-split-sheet-change"));
    await setSelect(p, sel("i1","zig-split-sheet"), "smaller");
    assert.equal(await p.ev("window.asked.length"), 2);
    await p.click(".inv-save-edit");
    await p.until('!document.querySelector(".inv-save-edit") && !!document.querySelector(".inv-list")', "saved original unit");
    assert.equal(await p.ev("window.asked.length"), 3);
    assert.match(await p.ev("window.asked[2]"), /Sample Hot Cups: from Case to Sleeves/);
    assert.equal(inventory(p).caseSplits.i1.sheetUnit, "smaller");

    await p.until("!!document.querySelector('.inv-list')", "count");
    await pickArea(p, "001");
    assert.deepEqual(await labels(p, "001|i1"), ["Case", "Sleeves"]);
    // The four sleeves counted before turning the switch on are still four sleeves.
    assert.equal(await textOf(p, '[data-key="001|i1"] .zig-split-total'), "= 4 Sleeves");
    await p.click("#inv-sp-001-i1");
    await p.press("5");
    await p.click("#inv-c-001-i1");
    await p.press("2");
    assert.equal(await textOf(p, '[data-key="001|i1"] .zig-split-total'), "= 45 Sleeves");
    await p.nap(2200);
    const saved = sessionCounts(p);
    assert.deepEqual([saved.i1.c, saved.i1.sc, saved.i1.sp], [45, 2, 5]);
  } finally { p.close(); }
});
