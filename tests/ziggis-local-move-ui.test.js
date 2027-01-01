// Ziggi's Location Specific items moved out of Unit 0, and single-unit box labels. All data is made up.
import * as Z from "../js/ziggis-inventory-math.js";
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
  catalog.local = opts.local || [];
  const locations = opts.locations || [
    ["i1", "1210"], ["i2", "1220"], ["i3", "1310"], ["i4", "1510"], ["i5", "1520"], ["i6", "2110"], ["i7", "2120"],
  ];
  catalog.monthly = locations.map(([id, location], n) => ({ id, name: "Sample Item " + (n + 1), type: "B", category: "Sample", uom: "Each", price: 2, location }));
  if (opts.monthly) catalog.monthly = opts.monthly;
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
  if (opts.existing) {
    assert.equal(h.call({ action: "saveZiggisCaseSplit", token: admin.token, store: "WZ", id: "i3", on: true, caseLabel: "Case", label: "Lids", perCase: 10 }).ok, true);
  }
  if (opts.extra) {
    assert.equal(h.call({ action: "saveZiggisExtraLocations", token: admin.token, store: "WZ", changes: [{ id: "i1", extras: [{ slot: "", unit: 1, shelf: 2, pos: 10, isNew: true }] }] }).ok, true);
  }
  for (const extra of opts.setup || []) {
    const reply = h.call(Object.assign({ token: admin.token, store: "WZ" }, extra));
    assert.equal(reply.ok, true, JSON.stringify(reply));
  }
  if (opts.seed) {
    const d = h.context.zigData_(h.context.zigFind_(count.session.id));
    const e = h.context.zigFind_(count.session.id);
    d.counts = opts.seed;
    h.context.zigWrite_(e, {}, d);
  }
  for (const [unit, name] of Object.entries(opts.names || {})) h.call({ action: "saveZiggisUnitName", token: admin.token, store: "WZ", unit, name });
  h.call({ action: "saveZiggisFeed", token: admin.token, store: "WZ", revel: { days: 28, sold: { f1: 96, f2: 96 } } });
  for (const who of [mgr, admin]) h.call({ action: "setProfilePhoto", token: who.token, avatarDataUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCABgAGADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD0iiiivMOsKKKKACiiigAooooAKKKKACiiigAooooAKKKiuZ1tbWa4cEpEjOwXqQBnigCprGsW+jWZmmO524jiB5c/0Hqf/rCuJu/GmqzvmBo7ZATgIgYkdsls9PbFY+oahcanePc3L7nbgAdFHYAdhVWg0UbG/B4y1iFyzzRzgjG2SMAD3+XBrstD8QW+txMFXyrhOWhLZOPUHuP5flny6pba5mtLhLi3kMcqHKsO1AOKZ7HRVLSL/wDtPSre8K7WkX5hjA3A4OPbIOKu0GYUUUUAFFFFABWL4s/5Fm8/4B/6GtbVV7+0W+sJ7V8ASoVyV3bT2OPY8/hQC3PH6Klubaa0uHt7iMxyocMp7VFQbBRRTkRpHVEUs7EBVUZJPoKAO/8AAv8AyBJv+vlv/QVrp6zdB086Zo0Fu6gS43SYAHzHnBx1x0z7VpUGT3CiiigQUUUUAFFFFAGPr+gQ61b5GI7tB+7k9f8AZb2/l+YPCXfhvVrN9rWUkgJIDQjeDjvxyPxxXoOoa9pumEpcXA80AnykG5umcYHTORjOKwp/HsCuBb2EkiY5MkgQ5+gBoKTZzEHh/VrlyiafOCBn94uwfm2BXbeHvDKaRm4uCkt4cgMvKxj2z3Pr+HrnOh8fRNKBNp7pH3ZJQxH4ED+dbWn+JdL1FkjjuPLmbpHKNpznAGehJ9AaBts16KKKCAooooAKKKKAGu6xozuwVFBLMxwAPU1wWu+L57p3t9Ocw24I/erlXfHoew/Xj3xVnxprTbzpMONmFadsck9Qv8jkf4542guMeoUUUUFhRRRQBv6J4pu9LKwzk3FpkZVjlkGMfKfy46cds5r0S2uYbu3S4t5BJE4yrDvXjldL4Q1prK9Wwkx9nuH4OOVc8Dp1zgD9fXIRKPU9DooooICormdbW1muHBKRIzsF6kAZ4qWsjxPM8Hhu9eNtrFQhOM8MwB/QmgEeYzTPcTyTStukkYuxxjJJyaZRRQbBRRRQAUUUUAFFFFAHrOi3p1DRrW6Yku6YckAZYcE8e4NX65vwRM8mgsjtlYp2RBjoMA/zJrpKDF7n/9k=" });
  const control = { failName: "", fail: "" };
  const requests = [];
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/json", ".ico": "image/x-icon" };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/api") {
      let body = "";
      req.on("data", (d) => { body += d; });
      req.on("end", () => {
        const request = JSON.parse(body || "{}");
        let reply;
        const tracked = { action: request.action, failed: false };
        if (request.action && request.action.startsWith("saveZiggis")) requests.push(tracked);
        if (control.fail && request.action === control.fail) {
          tracked.failed = true;
          reply = { ok: false, error: "test-failure", message: "Sample server failure." };
        } else if (request.action === "saveZiggisUnitName" && control.failName) reply = { ok: false, error: control.failName, message: "Unknown action." };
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
    page.requests = requests;
    page.control = control;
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
  const dir = process.env.B6_NO_SHELVES_SHOTS;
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



const opts = { skip: !chromePath && "Chrome is not installed" };
async function openEdit(p, area) {
  await pickArea(p, area);
  await p.click(".inv-edit-open");
  await p.until("!!document.querySelector('.inv-edit-row')", "edit");
}
async function saveEdit(p) {
  await p.click(".inv-save-edit");
  try { await p.until("!document.querySelector('.inv-save-edit') && !!document.querySelector('.inv-list')", "saved"); }
  catch (err) { throw new Error(err.message + ": " + await textOf(p, "#invEditStatus")); }
}
async function reload(p) {
  await p.ev("location.hash = '#/inventory'; true");
  await p.nap(200);
  await p.cdp("Page.reload");
  await p.until("!!document.querySelector('[data-workflow=monthly]')", "hub");
  await p.click('[data-workflow="monthly"]');
  await p.until("!!document.querySelector('.inv-list')", "count");
}
const visibleKeys = (p) => p.ev("[...document.querySelectorAll('.inv-list .inv-item[data-key]')].filter(n=>n.getBoundingClientRect().height>0).map(n=>n.dataset.key)");
const editIds = (p) => p.ev("[...document.querySelectorAll('.inv-edit-row[data-edit-id]')].map(n=>n.dataset.editId)");
const boxLabels = (p, key) => p.ev("[...document.querySelectorAll('.inv-item[data-key=\"" + key + "\"] .inv-qty-label')].map(n=>n.textContent)");
const localLoc = (p, id) => inventory(p).catalog.local.find((i) => i.id === id).location || "";
const setUnit = (p, id, unit) => setSelect(p, '[data-edit-id="' + id + '"] .zig-edit-unit', unit);

const item = (id, name, location, uom = "Sleeves") => ({ id, name, type: "B", category: "Sample", uom, price: 2, location });
const monthly = [
  item("i1", "Sample Cups", "1110"),
  item("i2", "Sample Lids", "1120", "Sleeve"),
  item("i6", "Sample Syrup", "2110", "Each"),
  item("i7", "Sample Sauce", "2120", "Per Pack"),
];
const local = [
  { id: "l1", name: "Sample Milk", type: "B", uom: "ea", price: 4, location: "0110" },
  { id: "l2", name: "Sample Local Moved", type: "B", uom: "case", price: 70 },
  { id: "l3", name: "Sample Local Unit Zero", type: "B", uom: "case", price: 5, location: "0210" },
];

test("a Location Specific item moved out of Unit 0 shows in its new unit and stays there", opts, async () => {
  const p = await openCount({ monthly, local, names: { 0: "Back Fridges", 2: "Back Room" }, seed: { l2: { c: 2.4, e: null } } });
  try {
    await pickArea(p, "000");
    assert.deepEqual((await visibleKeys(p)).slice().sort(), ["000|l1", "000|l2", "000|l3"]);
    await openEdit(p, "000");
    await setUnit(p, "l2", "2");
    await saveEdit(p);
    const saved = localLoc(p, "l2");
    assert.equal(Z.parseLocation(saved).unit, 2, "saved location " + saved);

    const check = async (when) => {
      await pickArea(p, "000");
      assert.deepEqual(await visibleKeys(p), ["000|l1", "000|l3"], "Unit 0 " + when);
      await pickArea(p, "002");
      const keys = await visibleKeys(p);
      assert.ok(keys.includes("002|l2"), "Unit 2 " + when + ": " + keys.join(","));
      assert.ok(keys.indexOf("002|l2") > keys.indexOf("002|i7"), "placed by its location number: " + keys.join(","));
      assert.equal(await p.ev("document.querySelector('.inv-item[data-key=\"002|l2\"] .inv-qty-value').textContent"), "2.4", "count kept " + when);
    };
    await check("after save");
    await reload(p);
    await check("after reload");

    await openEdit(p, "000");
    assert.deepEqual(await editIds(p), ["l1", "l3"]);
    await saveEdit(p);
    assert.equal(localLoc(p, "l2"), saved);
    await check("after saving Unit 0");

    await openEdit(p, "002");
    assert.ok((await editIds(p)).includes("l2"));
    assert.equal(await value(p, '[data-edit-id="l2"] .zig-edit-unit'), "2");
    await saveEdit(p);
    assert.equal(Z.parseLocation(localLoc(p, "l2")).unit, 2);
    await check("after saving Unit 2");

    await openEdit(p, "002");
    await setUnit(p, "l2", "0");
    await saveEdit(p);
    await pickArea(p, "000");
    assert.ok((await visibleKeys(p)).includes("000|l2"));
  } finally { p.close(); }
});

test("Refresh keeps a Location Specific item's saved move out of Unit 0", opts, async () => {
  const p = await openCount({ monthly, local: local.map((l) => l.id === "l2" ? Object.assign({}, l, { location: "2180" }) : l) });
  try {
    await pickArea(p, "002");
    assert.ok((await visibleKeys(p)).includes("002|l2"));
    const side = (values) => Array(15).fill("").concat(values);
    p.h.addExternalBook("sample-book", { "2023 Inventory Form": [
      ["MONTHLY INVENTORY FORM"],
      side(["Location Specific Items"]),
      side(["B/F/R", "Product Description", "Qty:", "UOM:", "Cost:", "Total"]),
      side(["B", "Sample Milk", 1, "ea", 4]),
      side(["B", "Sample Local Moved", 1, "case", 70]),
      side(["B", "Sample Local Unit Zero", 1, "case", 5]),
    ] });
    p.h.props.ZIGGIS_SOURCE_SHEET_WZ = "sample-book";
    const refreshed = p.h.call({ action: "refreshInventory", token: p.admin, store: "WZ" });
    assert.equal(refreshed.ok, true, JSON.stringify(refreshed));
    assert.equal(localLoc(p, "l2"), "2180");
    await reload(p);
    await pickArea(p, "000");
    assert.ok(!(await visibleKeys(p)).includes("000|l2"));
    await pickArea(p, "002");
    assert.ok((await visibleKeys(p)).includes("002|l2"));
  } finally { p.close(); }
});

test("single-unit count boxes are labeled with the item's unit", opts, async () => {
  const p = await openCount({ monthly, local, setup: [
    { action: "saveZiggisCaseSplit", id: "i1", on: true, caseLabel: "Case", label: "Sleeves", perCase: 20 },
  ] });
  try {
    await pickArea(p, "001");
    assert.deepEqual(await boxLabels(p, "001|i2"), ["Sleeve"]);
    assert.deepEqual(await boxLabels(p, "001|i1"), ["Case", "Sleeves"], "two-unit item keeps its two names");
    await pickArea(p, "002");
    assert.deepEqual(await boxLabels(p, "002|i6"), ["Each"]);
    assert.deepEqual(await boxLabels(p, "002|i7"), ["Per Pack"]);
    await pickArea(p, "000");
    assert.deepEqual(await boxLabels(p, "000|l1"), ["Ea"]);
    await openEdit(p, "002");
    const dl = await p.ev("[...document.querySelectorAll('[data-edit-id=\"i7\"] .zig-default-row span')].map(n=>n.textContent)");
    assert.ok(dl.includes("Per Pack"), dl.join(","));
    assert.ok(!dl.includes("Storage"), dl.join(","));
  } finally { p.close(); }
});
