// Ziggi's count rows show the item's other spots and combined total. All data is made up.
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
async function openEdit(p, area = "001") {
  await pickArea(p, area);
  await p.click(".inv-edit-open");
  await p.until("!!document.querySelector('.inv-edit-row')", "edit");
}
const editOrder = (p) => p.ev("[...document.querySelectorAll('.inv-edit-row[data-edit-id]')].map(n=>n.dataset.editId)");
const countOrder = (p) => p.ev("[...document.querySelectorAll('.inv-list .inv-item[data-key]')].map(n=>n.dataset.key)");
const locations = (p) => Object.fromEntries(inventory(p).catalog.monthly.map(i => [i.id, i.location || ""]));
async function save(p) {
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


const item = (id, name, location, uom = "Sleeves") => ({ id, name, type: "B", category: "Sample", uom, price: 2, location });
const fixtures = {
  names: { 0: "Fridges", 1: "Dry Storage", 2: "Back Room", 3: "Top Shelf Storage", 4: "Another Storage Area", 5: "Freezer" },
  monthly: [
    item("i1", "Sample Cups", "1110"),
    item("i2", "Sample Burrito", "2210", "Each"),
    item("i3", "Sample Soda", "1120", "Cans"),
    item("i4", "Sample Napkins", "1130", "Each"),
    item("i5", "Sample Syrup", "1140", "Case"),
  ],
  local: [{ id: "l1", name: "Sample Milk", type: "B", category: "Sample", uom: "Gallon", price: 4 }],
  setup: [
    { action: "saveZiggisExtraLocations", changes: [
      { id: "i1", extras: [{ unit: 0, shelf: 2, pos: 10, isNew: true }] },
      { id: "i2", extras: [0, 1, 3, 4, 5].map((unit, n) => ({ unit, shelf: 3, pos: 10 + n * 10, isNew: true })) },
    ] },
    { action: "saveZiggisCountBoxes", id: "i1", spot: "FLOOR", boxes: [{ id: "b1", label: "Hot bar" }, { id: "b2", label: "Cold bar" }], defaults: { b1: { c: 1 }, b2: { c: 1 } } },
    { action: "saveZiggisCaseSplit", id: "i3", on: true, caseLabel: "Case", label: "Cans", perCase: 24 },
    { action: "saveZiggisCountBoxes", id: "i3", spot: "FLOOR", defaults: { "": { sp: 6 } } },
    { action: "saveZiggisCaseSplit", id: "i5", on: true, caseLabel: "Case", label: "Bottles", perCase: 4 },
    { action: "saveZiggisFloorOrder", ids: ["i1", "i3", "i2", "i5", "l1"], removed: ["i4"] },
  ],
  seed: {
    i1: { c: 6, e: null, x: { x1: { c: 4 } } },
    i3: { c: 48, e: null, sc: 2, sp: null, sv: 2 },
    i4: { c: 3, e: null },
    i5: { c: 1.5, e: 1, sc: 1, sp: 2, fc: 1, fp: null },
    l1: { c: 2, e: 1 },
  },
};


const line = (p, key) => p.ev("(()=>{const n=[...document.querySelectorAll('[data-also-in]')].find(x=>x.getAttribute('data-also-in')===" + JSON.stringify(key) + ");return n?n.textContent:null})()");
const full = (p, key) => p.ev("(()=>{const n=[...document.querySelectorAll('[data-also-in]')].find(x=>x.getAttribute('data-also-in')===" + JSON.stringify(key) + ");return n?n.getAttribute('title'):null})()");
const total = (p, key) => p.ev("(()=>{const n=[...document.querySelectorAll('[data-also-in]')].find(x=>x.getAttribute('data-also-in')===" + JSON.stringify(key) + ");return n?n.querySelector('.zig-also-total').textContent:null})()");
async function enter(p, key, field, digits) {
  const scope = await p.ev("document.querySelector('.inv-focus') ? '.inv-focus-card' : '.inv-item'");
  await p.click(scope + '[data-key="' + key + '"] [data-field="' + field + '"]');
  const pad = scope === ".inv-focus-card" ? "#invFocusPad" : "#invListPad";
  for (const d of digits) await p.click(pad + ' [data-key-press="' + d + '"]');
  await p.nap(100);
}
async function measure(p, key) {
  return p.ev("(()=>{const n=[...document.querySelectorAll('[data-also-in]')].find(x=>x.getAttribute('data-also-in')===" + JSON.stringify(key) + ");const r=n.getBoundingClientRect(),c=n.closest('[data-key]').getBoundingClientRect(),t=n.querySelector('.zig-also-total').getBoundingClientRect();return {width:window.innerWidth,height:r.height,left:r.left,right:r.right,cardLeft:c.left,cardRight:c.right,totalRight:t.right,scroll:n.scrollWidth,client:n.clientWidth,whiteSpace:getComputedStyle(n).whiteSpace,fontSize:parseFloat(getComputedStyle(n).fontSize),page:document.documentElement.scrollWidth}})()");
}
function assertOneLine(m) {
  assert.equal(m.width, 390);
  assert.equal(m.whiteSpace, "pre");
  assert.ok(m.height <= 24, JSON.stringify(m));
  assert.ok(m.scroll <= m.client, JSON.stringify(m));
  assert.ok(m.left >= m.cardLeft && m.right <= m.cardRight && m.totalRight <= m.right + 1, JSON.stringify(m));
  assert.ok(m.fontSize >= 12, JSON.stringify(m));
  assert.ok(m.page <= 390, JSON.stringify(m));
}

test("every spot shows the other locations and updates the combined total while typing", opts, async () => {
  const p = await openCount(fixtures);
  try {
    // 6 primary + 4 extra + two floor defaults of 1.
    await pickArea(p, "001");
    assert.equal(await line(p, "001|i1"), "Also in Unit 0 · Fridges, On Floor · Total 12 Sleeves");
    assertOneLine(await measure(p, "001|i1"));
    assert.equal(await line(p, "001|i4"), null);
    assert.doesNotMatch(await p.ev("document.querySelector('.inv-item[data-key=\"001|i4\"]').innerText"), /Also in|Total/);

    await pickArea(p, "002");
    const many = await line(p, "002|i2");
    assert.match(many, /^Also in .*\+\d more · Total 0 Each$/);
    assertOneLine(await measure(p, "002|i2"));

    await pickArea(p, "001");

    await enter(p, "001|i1", "c", ["7"]);
    assert.equal(await line(p, "001|i1"), "Also in Unit 0 · Fridges, On Floor · Total 13 Sleeves");

    await pickArea(p, "000");
    assert.equal(await full(p, "000|i1~x1"), "Also in Unit 1 · Dry Storage, On Floor · Total 13 Sleeves");
    await enter(p, "000|i1~x1", "c", ["5"]);
    assert.equal(await total(p, "000|i1~x1"), " · Total 14 Sleeves");
    assert.equal(await full(p, "000|l1"), "Also in On Floor · Total 3 Gallon");

    await pickArea(p, "FLOOR");
    assert.equal(await full(p, "FLOOR|i1"), "Also in Unit 1 · Dry Storage, Unit 0 · Fridges · Total 14 Sleeves");
    await enter(p, "FLOOR|i1", "bx~b1", ["0"]);
    assert.equal(await total(p, "FLOOR|i1"), " · Total 13 Sleeves");
    await enter(p, "FLOOR|i1", "bx~b2", ["2"]);
    assert.equal(await total(p, "FLOOR|i1"), " · Total 14 Sleeves");
    await enter(p, "FLOOR|i1", "bx~b2", ["back"]);
    assert.equal(await total(p, "FLOOR|i1"), " · Total 13 Sleeves");

    // Two units: the sheet counts cans (48 + 6 default), or cases.
    assert.equal(await total(p, "FLOOR|i3"), " · Total 54 Cans");
    await enter(p, "FLOOR|i3", "e", ["1"]);
    assert.equal(await total(p, "FLOOR|i3"), " · Total 72 Cans");
    await enter(p, "FLOOR|i3", "fp", ["3"]);
    assert.equal(await total(p, "FLOOR|i3"), " · Total 75 Cans");
    assert.equal(await total(p, "FLOOR|i5"), " · Total 2.5 Case");

    // Focus view uses the same line.
    await p.click('.inv-item[data-key="FLOOR|i1"] [data-field="bx~b1"]');
    await p.click('[data-layout="focus"]');
    await jump(p, "FLOOR|i1");
    assert.equal(await full(p, "FLOOR|i1"), "Also in Unit 1 · Dry Storage, Unit 0 · Fridges · Total 13 Sleeves");
    await enter(p, "FLOOR|i1", "bx~b1", ["1"]);
    assert.equal(await total(p, "FLOOR|i1"), " · Total 14 Sleeves");
    assertOneLine(await measure(p, "FLOOR|i1"));
    await p.click('[data-layout="list"]');

    // Tapping another location goes to that spot.
    await pickArea(p, "FLOOR");
    await p.click('.inv-item[data-key="FLOOR|i1"] .zig-also-places button');
    assert.equal(await textOf(p, "#invAreaTitle"), "Unit 1 · Dry Storage");
    assert.equal(await line(p, "001|i1"), "Also in Unit 0 · Fridges, On Floor · Total 14 Sleeves");

    await search(p, "Sample Cups");
    const results = await p.ev("[...document.querySelectorAll('[data-search-key]')].map(n=>n.getAttribute('data-search-key'))");
    assert.deepEqual(results.slice().sort(), ["000|i1~x1", "001|i1"]);
    await p.click('[data-search-key="000|i1~x1"]');
    assert.equal(await textOf(p, "#invAreaTitle"), "Unit 0 · Fridges");

    await p.ev("(()=>{const b=[...document.querySelectorAll('#inventoryRoot button')].find(x=>x.textContent.trim()==='Review');if(b)b.click()})()");
    await p.until("/Review Monthly Inventory/.test(document.querySelector('#inventoryRoot').innerText)", "review");
    assert.equal(await p.ev("document.querySelectorAll('[data-also-in]').length"), 0);

    // The submitted quantities match what the rows showed.
    const id = inventory(p).drafts.monthly.id;
    for (let n = 0; n < 60; n++) {
      const saved = p.h.call({ action: "getZiggisSession", token: p.admin, sessionId: id }).counts;
      if (saved.i3 && saved.i3.fc === 1 && saved.i1 && saved.i1.e === 2) break;
      await p.nap(150);
    }
    const session = p.h.call({ action: "getZiggisSession", token: p.admin, sessionId: id });
    const submitted = p.h.call({ action: "submitZiggisSession", token: p.admin, sessionId: id, counts: {}, orders: {}, revision: session.session.revision, splitVersion: 2, countDefaults: 1 });
    assert.equal(submitted.ok, true, JSON.stringify(submitted));
    const qty = Object.fromEntries(submitted.snapshot.rows.concat(submitted.snapshot.local).map((r) => [r.id, r.qty]));
    assert.equal(qty.i1, 14);
    assert.equal(qty.i3, 75);
    assert.equal(qty.i5, 2.5);
    assert.equal(qty.l1, 3);
  } finally { p.close(); }
});

async function jump(p, key) {
  await p.until("!!document.querySelector('.inv-focus-card[data-key=\"" + key + "\"]')", "focus " + key);
}

test("two rows of one item in the same unit update together", opts, async () => {
  const p = await openCount({
    monthly: [item("i1", "Sample Cups", "1110")],
    names: { 1: "Dry Storage" },
    setup: [
      { action: "saveZiggisExtraLocations", changes: [{ id: "i1", extras: [{ unit: 1, shelf: 2, pos: 10, isNew: true }] }] },
      { action: "saveZiggisFloorOrder", ids: [], removed: ["i1"] },
    ],
    seed: {},
  });
  try {
    await pickArea(p, "001");
    assert.deepEqual((await countOrder(p)).sort(), ["001|i1", "001|i1~x1"]);
    assert.equal(await line(p, "001|i1"), "Also in Unit 1 · Dry Storage · Total 0 Sleeves");
    await enter(p, "001|i1~x1", "c", ["1", "2"]);
    assert.equal(await total(p, "001|i1"), " · Total 12 Sleeves");
    assert.equal(await total(p, "001|i1~x1"), " · Total 12 Sleeves");
  } finally { p.close(); }
});

if (process.env.B6_ALSO_SHOTS) {
  test("preview: On Floor rows with example data", opts, async () => {
    const p = await openCount({
      names: { 0: "Fridges", 1: "Dry", 2: "Back" },
      monthly: [
        item("i1", "Sample Cups", "1110"),
        item("i2", "Sample Burrito", "1210", "Each"),
        item("i3", "Sample Soda", "1310", "Cans"),
        item("i4", "Sample Napkins", "1410", "Each"),
      ],
      setup: [
        { action: "saveZiggisExtraLocations", changes: [
          { id: "i1", extras: [{ unit: 0, shelf: 2, pos: 10, isNew: true }] },
          { id: "i2", extras: [0, 1, 3, 4, 5].map((unit, n) => ({ unit, shelf: 3, pos: 10 + n * 10, isNew: true })) },
        ] },
        { action: "saveZiggisCountBoxes", id: "i1", spot: "FLOOR", defaults: { "": { c: 1 } } },
        { action: "saveZiggisCaseSplit", id: "i3", on: true, caseLabel: "Case", label: "Cans", perCase: 24 },
        { action: "saveZiggisFloorOrder", ids: ["i1", "i2", "i3", "i4"], removed: [] },
      ],
      seed: {
        i1: { c: 8, e: null, x: { x1: { c: 3 } } },
        i2: { c: 5, e: 3, x: { x1: { c: 2 } } },
        i3: { c: 48, e: 6, sc: 2, sp: null, fc: null, fp: 6, sv: 2, fv: 2 },
      },
    });
    try {
      await pickArea(p, "FLOOR");
      await p.tapText("Hide keypad").catch(() => {});
      await p.ev("window.scrollTo(0, 0)");
      await p.nap(1200);
      const r = await p.cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      fs.mkdirSync(process.env.B6_ALSO_SHOTS, { recursive: true });
      fs.writeFileSync(path.join(process.env.B6_ALSO_SHOTS, "01-also-in.png"), Buffer.from(r.data, "base64"));
      console.log(await p.text());
    } finally { p.close(); }
  });
}
