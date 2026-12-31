// Ziggi's unit names and Edit navigation in headless Chrome. All data is made up.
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
  catalog.monthly.push({ id: "i5", name: "Sample Napkins", type: "J", category: "Supplies", uom: "Each", price: 1, location: "2210" });
  for (let i = 0; i < 4; i++) catalog.monthly.push({ id: "u" + i, name: "Sample Unplaced " + (i + 1), type: "J", category: "Supplies", uom: "Each", price: 1 });
  catalog.monthly.push({ id: "straw", name: "Sample Straws", type: "J", category: "Supplies", uom: "Each", price: 1, location: "99999" });
  catalog.dry.push({ id: "strawDry", productId: "9900", name: "Sample Straws", category: "Supplies", type: "J", caseQty: 1, par: 2, dailyUsage: 1 });
  assert.equal(h.call({ action: "importZiggisCatalog", token: admin.token, store: "WZ", catalog }).ok, true);
  const count = h.call({ action: "saveZiggisDraft", token: admin.token, store: "WZ", workflow: "monthly", period: "2026 03" });
  assert.equal(h.call({ action: "saveZiggisDraft", token: admin.token, sessionId: count.session.id, revision: 1, counts: { "999|straw": { c: 3, e: 1 }, "001|i1": { c: 2, e: null } } }).ok, true);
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
  const dir = process.env.B6_UNIT_NAMES_SHOTS;
  if (!dir) return;
  await p.nap(250);
  const r = await p.cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), Buffer.from(r.data, "base64"));
}
const visible = (p, sel) => p.ev("(()=>{const n=document.querySelector(" + JSON.stringify(sel) + ");if(!n)return false;const r=n.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(n).display!=='none';})()");

test("tapping a unit in Edit saves, shows, and clears its name without changing counts", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const p = await openCount();
  try {
    await pickArea(p, "001");
    await p.click(".inv-edit-open");
    await p.until("!!document.querySelector('.zig-unit-toggle')", "unit name");
    const before = sessions(p);
    const catalogBefore = plain(inventory(p).catalog);
    assert.match(await textOf(p, ".zig-unit-toggle"), /Unit 1/);

    await p.click(".zig-unit-toggle");
    await setInput(p, "#zigUnitNameInput", "x".repeat(31));
    await p.click(".inv-save-edit");
    assert.match(await textOf(p, ".zig-unit-name"), /up to 30 characters/);
    assert.deepEqual(inventory(p).unitNames, {});

    // Unsaved location edits survive renaming.
    await p.click('[data-edit-id="i4"] [data-move="up"]');
    await setInput(p, "#zigUnitNameInput", "  Back Wall Rack  ");
    await p.ev("window.scrollTo(0,0)");
    await shot(p, "01-edit-rename-unit.png");
    // Renaming stays pending until the bottom Save.
    assert.deepEqual(inventory(p).unitNames, {});
    assert.equal(await p.ev("document.querySelector('.inv-edit-row[data-edit-id]').dataset.editId"), "i4");
    await p.click(".inv-count-bar .inv-back");
    await p.until("!!document.querySelector('#invAreaTitle')", "cancel discard");
    assert.deepEqual(inventory(p).unitNames, {});
    assert.deepEqual(plain(inventory(p).catalog), catalogBefore);

    await p.click(".inv-edit-open");
    await p.click(".zig-unit-toggle");
    await setInput(p, "#zigUnitNameInput", "  Back Wall Rack  ");
    await p.click(".inv-save-edit");
    await p.until('!document.querySelector(".inv-save-edit") && !!document.querySelector("#invAreaTitle")', "saved by the bottom Save");
    assert.deepEqual(inventory(p).unitNames, { 1: "Back Wall Rack" });
    assert.deepEqual(plain(inventory(p).catalog), catalogBefore);
    assert.equal(sessions(p), before);
    await p.until("!!document.querySelector('#invAreaTitle')", "count");
    assert.equal(await textOf(p, "#invAreaTitle"), "Unit 1 · Back Wall Rack");
    assert.match(await textOf(p, '#invAreaPick option[value="001"]'), /^Unit 1 · Back Wall Rack/);
    assert.match(await textOf(p, ".inv-next-area"), /Unit 2/);
    await p.ev("window.scrollTo(0,0)");
    await shot(p, "02-count-named-unit.png");

    await search(p, "back wall");
    assert.match(await textOf(p, "#invCountFindResults"), /Sample Syrup.*Unit 1 · Back Wall Rack/);
    await p.click(".inv-count-search-clear");

    await p.click('[data-layout="focus"]');
    assert.equal(await textOf(p, "#invAreaTitle"), "Unit 1 · Back Wall Rack");
    await p.click('[data-layout="list"]');

    await pickArea(p, "FLOOR");
    await p.click(".inv-edit-open");
    assert.match(await textOf(p, ".zig-floor-edit"), /Unit 1 · Back Wall Rack/);
    await p.click(".inv-count-bar .inv-back");

    await pickArea(p, "001");
    await p.click(".inv-edit-open");
    await p.click(".zig-unit-toggle");
    await setInput(p, "#zigUnitNameInput", "Discard me");
    await p.click(".inv-count-bar .inv-back");
    await p.until("!!document.querySelector('#invAreaTitle')", "discard name");
    await p.click(".inv-edit-open");
    assert.deepEqual(inventory(p).unitNames, { 1: "Back Wall Rack" });

    p.failName = "unknown-action";
    await p.click(".zig-unit-toggle");
    await setInput(p, "#zigUnitNameInput", "Sample Name");
    await p.click(".inv-save-edit");
    await p.until("document.querySelector('#invEditStatus') && /server yet/.test(document.querySelector('#invEditStatus').textContent)", "old server message");
    p.failName = "";
    await setInput(p, "#zigUnitNameInput", "   ");
    await p.click(".inv-save-edit");
        await p.until('!document.querySelector(".inv-save-edit") && !!document.querySelector("#invAreaTitle")', "saved by the bottom Save");
    assert.deepEqual(inventory(p).unitNames, {});
    assert.equal(await textOf(p, "#invAreaTitle"), "Unit 1");
    assert.equal(sessions(p), before);
  } finally { p.close(); }
});

test("an older server without unit names still opens the count and Edit", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const p = await openCount({ oldServer: true });
  try {
    await pickArea(p, "001");
    assert.equal(await textOf(p, "#invAreaTitle"), "Unit 1");
    await p.click(".inv-edit-open");
    await p.until("!!document.querySelector('.inv-edit-list')", "edit");
    assert.equal(await p.ev("document.querySelectorAll('.inv-edit-row').length"), 2);
  } finally { p.close(); }
});

test("Edit follows the count search result, and No location items can be assigned", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const p = await openCount();
  try {
    await pickArea(p, "001");
    const before = sessions(p);

    await search(p, "Sample Burrito");
    await p.click('[data-search-key="003|i2"]');
    assert.equal(await textOf(p, "#invAreaTitle"), "Unit 3");
    await p.click(".inv-edit-open");
    await p.until("!!document.querySelector('.zig-edit-found')", "highlighted item");
    assert.equal(await p.ev("document.querySelector('.zig-edit-found').dataset.editId"), "i2");
    assert.equal(await p.ev("document.querySelector('#zigEditArea').value"), "003");
    await p.click(".inv-count-bar .inv-back");

    await pickArea(p, "001");
    await search(p, "straw");
    assert.match(await textOf(p, "#invCountFindResults"), /Sample Straws.*No location, tap Edit to assign/);
    await p.click('[data-search-key="999|straw"]');
    assert.equal(await textOf(p, "#invAreaTitle"), "No location");
    await p.click(".inv-edit-open");
    await p.until("!!document.querySelector('[data-edit-id=\"straw\"].zig-edit-found')", "highlighted straw");
    assert.equal(await p.ev("document.querySelector('#zigEditArea').value"), "999");
    assert.match(await textOf(p, ".zig-edit-group"), /No location/);
    assert.equal(await p.ev("document.querySelectorAll('.inv-edit-row').length"), 6);
    const inView = await p.ev("(()=>{const r=document.querySelector('[data-edit-id=straw]').getBoundingClientRect();return r.top<innerHeight&&r.bottom>0})()");
    assert.equal(inView, true);
    await shot(p, "03-search-to-edit-no-location.png");

    await setInput(p, '[data-edit-id="straw"] .zig-edit-unit', "new");
    await p.click(".inv-save-edit");
    assert.match(await textOf(p, "#invEditStatus"), /Enter a new unit number for Sample Straws/);
    await setInput(p, '[data-edit-id="straw"] .zig-edit-unit', "2");
    assert.match(await textOf(p, '[data-edit-id="straw"] [data-loc]'), /Location 2120/);
    await p.ev("document.querySelector('[data-edit-id=straw]').scrollIntoView({block:'center'})");
    await shot(p, "04-assign-straws-to-unit.png");
    await p.click(".inv-save-edit");
    await p.until("!!document.querySelector('.inv-list')", "saved assignment");

    const inv = inventory(p);
    assert.equal(inv.catalog.monthly.find((i) => i.id === "straw").location, "2120");
    assert.equal(inv.catalog.dry.find((i) => i.name === "Sample Straws").location, "2120");
    assert.equal(await textOf(p, "#invAreaTitle"), "Unit 2");
    assert.equal(sessions(p), before);

    // The No location group can also be opened directly from Edit.
    await p.click(".inv-edit-open");
    await p.click(".zig-edit-unlocated");
    assert.equal(await p.ev("document.querySelector('#zigEditArea').value"), "999");
    assert.equal(await p.ev("document.querySelectorAll('.inv-edit-row').length"), 5);
    assert.equal(sessions(p), before);
  } finally { p.close(); }
});

test("Edit has the same bottom search icon, and a result jumps to the item", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const p = await openCount({ names: { 1: "Back Wall Rack" } });
  try {
    await pickArea(p, "001");
    await p.click(".inv-edit-open");
    await p.until("!!document.querySelector('.inv-edit-list')", "edit");
    assert.equal(await visible(p, "#invCountSearch"), false);
    assert.equal(await visible(p, ".inv-edit-bar #invCountFindOpen"), true);
    const bottom = await p.ev("(()=>{const r=document.querySelector('#invCountFindOpen').getBoundingClientRect();return r.bottom<=innerHeight&&r.top>innerHeight-120})()");
    assert.equal(bottom, true);

    await search(p, "straw");
    await shot(p, "05-edit-bottom-search.png");
    await p.click('#invCountFindResults [data-search-key="999|straw"]');
    await p.until("!!document.querySelector('[data-edit-id=\"straw\"].zig-edit-found')", "straw in edit");
    assert.equal(await p.ev("document.querySelector('#zigEditArea').value"), "999");
    assert.equal(await visible(p, "#invCountSearch"), false);

    // Same area: highlight without losing unsaved changes.
    await setInput(p, '[data-edit-id="straw"] .zig-edit-unit', "new");
    await setInput(p, '[data-edit-id="straw"] .zig-edit-new-unit', "12");
    await search(p, "Sample Mug");
    await p.click('#invCountFindResults [data-search-key="999|i3"]');
    assert.equal(await p.ev("document.querySelector('.zig-edit-found').dataset.editId"), "i3");
    assert.equal(await p.ev("document.querySelector('[data-edit-id=straw] .zig-edit-new-unit').value"), "12");

    // Another area is blocked while there are unsaved changes.
    await search(p, "back wall");
    await p.click('#invCountFindResults [data-search-key="001|i1"]');
    assert.match(await textOf(p, "#invCountSearch .inv-count-search-status"), /unsaved changes/);
    assert.equal(await p.ev("document.querySelector('#zigEditArea').value"), "999");

    await setInput(p, "#invCountFind", "");
    await p.click(".inv-count-search-clear");
    await p.click(".inv-save-edit");
    await p.until("!!document.querySelector('.inv-list')", "saved");
    assert.equal(inventory(p).catalog.monthly.find((i) => i.id === "straw").location, "12110");

    // Dry Order review shows a named unit.
    await p.tapText("← Back");
    await p.click('[data-workflow="dry"]');
    await p.until("!!document.querySelector('.inv-review-open')", "dry");
    await p.click(".inv-review-open");
    await p.until("!!document.querySelector('.inv-filters')", "review");
    await p.tapText("All items");
    assert.match(await textOf(p, '.inv-line[data-item="d1"]'), /Unit 1 · Back Wall Rack/);
  } finally { p.close(); }
});
