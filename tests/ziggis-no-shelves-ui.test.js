// Each Ziggi's unit is one ordered list without shelves. All data is made up.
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

async function noShelfUi(p) {
  assert.equal(await p.ev("document.querySelectorAll('.zig-edit-shelf, .zig-extra-shelf, [aria-label*=\"helf\"]').length"), 0);
  const text = await p.ev("document.querySelector('#inventoryRoot').innerText");
  assert.doesNotMatch(text, /\bshel(?:f|ves)\b/i);
}

test("an item on former shelf 2 moves past former shelf 5 and stays last after save and reload", opts, async () => {
  const p = await openCount();
  try {
    await pickArea(p, "001");
    assert.deepEqual(await countOrder(p), ["001|i1", "001|i2", "001|i3", "001|i4", "001|i5"]);
    await noShelfUi(p);
    assert.equal(locations(p).i1, "1210");

    await openEdit(p);
    assert.deepEqual(await editOrder(p), ["i1", "i2", "i3", "i4", "i5"]);
    await noShelfUi(p);
    await p.ev("document.activeElement && document.activeElement.blur();window.scrollTo(0,0);true");
    await shot(p, "02-no-shelves.png");

    for (let n = 0; n < 4; n++) await p.click('[data-edit-id="i1"] [data-move="down"]');
    assert.deepEqual(await editOrder(p), ["i2", "i3", "i4", "i5", "i1"]);
    assert.equal(await p.ev("document.querySelector('[data-edit-id=i1] [data-move=down]').disabled"), true);
    assert.equal(await textOf(p, '[data-edit-id="i1"] [data-loc]'), "Location 1150");
    await save(p);
    assert.deepEqual(locations(p), { i1: "1150", i2: "1110", i3: "1120", i4: "1130", i5: "1140", i6: "2110", i7: "2120" });

    await reload(p);
    await pickArea(p, "001");
    assert.deepEqual(await countOrder(p), ["001|i2", "001|i3", "001|i4", "001|i5", "001|i1"]);
    await noShelfUi(p);
  } finally { p.close(); }
});

test("dragging moves an item to either end of the unit", opts, async () => {
  const p = await openCount({ locations: [["i1","1210"],["i2","1310"],["i3","1510"]] });
  try {
    await openEdit(p);
    const drag = async (id, where) => {
      await p.ev("((" + function (id, where) {
        const li = document.querySelector('[data-edit-id="' + id + '"]');
        const handle = li.querySelector(".inv-drag");
        handle.setPointerCapture = () => {};
        const fire = (type, y) => handle.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, clientY: y }));
        const list = document.querySelector(".inv-edit-list").getBoundingClientRect();
        fire("pointerdown", li.getBoundingClientRect().top + 5);
        fire("pointermove", where === "end" ? list.bottom + 20 : list.top - 20);
        fire("pointerup", 0);
        return true;
      }.toString() + ")(" + JSON.stringify(id) + "," + JSON.stringify(where) + "))");
      await p.nap(150);
    };
    await drag("i1", "end");
    assert.deepEqual(await editOrder(p), ["i2", "i3", "i1"]);
    await save(p);
    assert.deepEqual(locations(p), { i1: "1130", i2: "1110", i3: "1120" });

    await openEdit(p);
    await drag("i1", "top");
    assert.deepEqual(await editOrder(p), ["i1", "i2", "i3"]);
    await save(p);
    assert.deepEqual(locations(p), { i1: "1110", i2: "1120", i3: "1130" });
  } finally { p.close(); }
});

test("Unit dropdown appends to another unit, and numbering rolls over after nine items", opts, async () => {
  const list = Array.from({ length: 10 }, (_, n) => ["i" + (n + 1), String(2501 + n)]);
  list.push(["move1", "1210"], ["move2", "2110"]);
  const p = await openCount({ locations: list });
  try {
    await openEdit(p, "001");
    await setSelect(p, '[data-edit-id="move1"] .zig-edit-unit', "2");
    await save(p);
    const got = locations(p);
    assert.equal(got.move2, "2110");
    assert.deepEqual(Array.from({ length: 11 }, (_, n) => got[n < 10 ? "i" + (n + 1) : "move1"]),
      ["2120","2130","2140","2150","2160","2170","2180","2190","2210","2220","2230"]);
  } finally { p.close(); }
});

test("renumbering keeps extra-location slots, counts, count boxes, and defaults", opts, async () => {
  const p = await openCount({ setup: [
    { action: "saveZiggisExtraLocations", changes: [{ id: "i1", extras: [{ unit: 1, shelf: 5, pos: 15 }] }] },
    { action: "saveZiggisCountBoxes", id: "i1", spot: "001", boxes: [{ id: "b1", label: "Top" }, { id: "b2", label: "Bottom" }], defaults: { b1: { c: 2 }, b2: { c: 3 } } },
    { action: "saveZiggisCountBoxes", id: "i1", spot: "001~x1", boxes: [{ id: "b1", label: "Left" }, { id: "b2", label: "Right" }], defaults: { b1: { c: 4 }, b2: { c: 5 } } },
  ] });
  try {
    const before = plain(inventory(p));
    const draft = before.drafts.monthly.id;
    const session = p.h.call({ action: "getZiggisSession", token: p.admin, sessionId: draft });
    const counts = { "001|i2": { c: 6, e: null }, "001|i1~x1": { c: 7 } };
    const write = p.h.call({ action: "saveZiggisDraft", token: p.admin, sessionId: draft, revision: session.session ? session.session.revision : session.revision, counts });
    assert.equal(write.ok, true, JSON.stringify(write));

    await openEdit(p);
    const extra = "i1~x1";
    assert.deepEqual(await editOrder(p), ["i1","i2","i3","i4",extra,"i5"]);
    for (let n = 0; n < 4; n++) await p.click('[data-edit-id="i1~x1"] [data-move="up"]');
    assert.deepEqual(await editOrder(p), [extra,"i1","i2","i3","i4","i5"]);
    await save(p);

    await reload(p);
    await pickArea(p, "001");
    assert.deepEqual(await countOrder(p), ["001|" + extra, "001|i1", "001|i2", "001|i3", "001|i4", "001|i5"]);
    const after = plain(inventory(p));
    assert.deepEqual(after.extraLocations.i1, [{ slot: "x1", unit: 1, shelf: 1, pos: 10 }]);
    assert.deepEqual(after.countBoxes, before.countBoxes);
    assert.deepEqual(after.countDefaults, before.countDefaults);
    const savedCounts = sessionCounts(p);
    assert.equal(savedCounts.i2.c, 6);
    assert.equal(savedCounts.i1.x.x1.c, 7);
    await openEdit(p);
    assert.equal(await value(p, '[data-boxes-for="i1|001"] .zig-box-label'), "Top");
    assert.equal(await value(p, '[data-boxes-for="i1|001~x1"] .zig-box-label'), "Left");

    await setSelect(p, '[data-edit-id="i1~x1"] .zig-edit-unit', "2");
    await save(p);
    assert.deepEqual(inventory(p).extraLocations.i1, [{ slot: "x1", unit: 2, shelf: 1, pos: 30 }]);
    await pickArea(p, "002");
    assert.deepEqual(await countOrder(p), ["002|i6", "002|i7", "002|i1~x1"]);
  } finally { p.close(); }
});

test("Unit 0 uses the same numbering, including local items and a previously saved order", opts, async () => {
  const local = [
    { id: "l1", name: "Sample Local One", type: "B", category: "Sample", uom: "Each", price: 1 },
    { id: "l2", name: "Sample Local Two", type: "B", category: "Sample", uom: "Each", price: 1 },
  ];
  const p = await openCount({ local, locations: [["i1","0310"],["i2","1110"]], setup: [
    { action: "saveZiggisExtraLocations", changes: [{ id: "i2", extras: [{ unit: 0, shelf: 2, pos: 10 }] }], unit0: ["l1","l2","i2~x1","i1"] },
  ] });
  try {
    await openEdit(p, "000");
    assert.deepEqual(await editOrder(p), ["l1","l2","i2~x1","i1"]);
    for (let n = 0; n < 3; n++) await p.click('[data-edit-id="l1"] [data-move="down"]');
    await noShelfUi(p);
    await save(p);
    const inv = inventory(p);
    assert.deepEqual(inv.catalog.local.map((i) => [i.id, i.location]), [["l1","0140"],["l2","0110"]]);
    assert.deepEqual(inv.extraLocations.i2, [{ slot: "x1", unit: 0, shelf: 1, pos: 20 }]);
    assert.equal(locations(p).i1, "0130"); // Unit 0 is stored with its leading zero; 0130 is the same spot as 130.
    await reload(p);
    await pickArea(p, "000");
    assert.deepEqual(await countOrder(p), ["000|l2","000|i2~x1","000|i1","000|l1"]);
  } finally { p.close(); }
});

test("a unit with more than 81 items reports the problem and saves nothing", opts, async () => {
  const list = Array.from({ length: 82 }, (_, n) => ["i" + (n + 1), String(1000 + (Math.floor(n / 9) + 1) * 100 + ((n % 9) + 1) * 10)]);
  list[81][1] = "1115";
  const p = await openCount({ locations: list });
  try {
    await openEdit(p);
    await p.click('[data-edit-id="i1"] [data-move="down"]');
    await p.click(".inv-save-edit");
    await p.nap(200);
    assert.match(await textOf(p, "#invEditStatus"), /Unit 1 would have 82 items.*up to 81/);
    assert.equal(p.requests.filter((r) => r.action === "saveZiggisItems").length, 0);
  } finally { p.close(); }
});
