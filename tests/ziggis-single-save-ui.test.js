// Ziggi's Edit mode saves every change with one bottom Save. All data is made up.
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
    { id: "i4", name: "Sample Storage", type: "B", category: "Sample", uom: "Each", price: 5, location: "2110" },
    { id: "i5", name: "Sample Spare", type: "B", category: "Sample", uom: "Each", price: 5, location: "3110" },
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
  if (opts.existing) {
    assert.equal(h.call({ action: "saveZiggisCaseSplit", token: admin.token, store: "WZ", id: "i3", on: true, caseLabel: "Case", label: "Lids", perCase: 10 }).ok, true);
  }
  if (opts.extra) {
    assert.equal(h.call({ action: "saveZiggisExtraLocations", token: admin.token, store: "WZ", changes: [{ id: "i1", extras: [{ slot: "", unit: 1, shelf: 2, pos: 10, isNew: true }] }] }).ok, true);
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
  const dir = process.env.B6_SINGLE_SAVE_SHOTS;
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
const sel = (id, cls) => '[data-split-id="' + id + '"] .' + cls;
const rowSel = (id, cls) => '[data-edit-id="' + id + '"] .' + cls;
const changes = (p) => p.requests.filter((r) => ["saveZiggisCaseSplit", "saveZiggisItems", "saveZiggisExtraLocations", "saveZiggisCountBoxes", "saveZiggisUnitName", "saveZiggisFloorOrder"].includes(r.action));

async function edit(p) {
  if (!(await p.ev("!!document.querySelector('.inv-save-edit')"))) {
    await pickArea(p, "001");
    await p.click(".inv-edit-open");
  }
  await p.until("!!document.querySelector('[data-split-id=i1] .zig-split-switch')", "edit");
}
async function saved(p) {
  try {
    await p.until("!document.querySelector('.inv-save-edit') && !!document.querySelector('.inv-list')", "saved and closed");
  } catch (err) {
    throw new Error(err.message + ": " + await textOf(p, "#invEditStatus"));
  }
}
const unsaved = (p) => visible(p, ".zig-edit-unsaved");
async function prepareAll(p) {
  await p.click(".zig-unit-toggle");
  await setInput(p, "#zigUnitNameInput", "Front Rack");
  await p.click(sel("i1", "zig-split-switch"));
  await setInput(p, sel("i1", "zig-split-per"), "20");
  await p.click(sel("i1", "zig-split-sheet-change"));
  await setSelect(p, sel("i1", "zig-split-sheet"), "larger");

  await p.click(sel("i2", "zig-split-switch"));
  await setInput(p, sel("i2", "zig-split-case-label"), "Packs");
  await setInput(p, sel("i2", "zig-split-label"), "Cans");
  await setInput(p, sel("i2", "zig-split-per"), "12");
  await p.click(sel("i2", "zig-split-sheet-change"));
  await setSelect(p, sel("i2", "zig-split-sheet"), "larger");

  await p.click(sel("i3", "zig-split-switch"));
  await setSelect(p, rowSel("i3", "zig-edit-unit"), "2");
  await p.click('[data-extra-for="i1"] .zig-extra-add');
  await setSelect(p, '[data-extra-for="i1"] .zig-extra-unit', "3");
  await p.click('[data-boxes-for="i1|001"] .zig-box-add');
  await setInput(p, '[data-boxes-for="i1|001"] [data-box-id="b1"] .zig-box-label', "Top");
  await setInput(p, '[data-boxes-for="i1|001"] [data-default-box="b1"] .zig-default-input', "2");
}

test("one bottom Save sends every pending Edit change after one confirmation", opts, async () => {
  const p = await openCount({ existing: true });
  try {
    await edit(p);
    assert.equal(await unsaved(p), false);
    assert.deepEqual(await p.ev("[...document.querySelectorAll('#inventoryRoot button')].filter(b=>/^Save/i.test(b.textContent.trim())&&!/Save this/.test(b.textContent)).map(b=>b.textContent.trim())"), ["Save"]);
    await p.ev("window.asked=[];window.answer=false;window.confirm=m=>{window.asked.push(m);return window.answer;};true");

    await p.click(sel("i1", "zig-split-switch"));
    await p.nap(30);
    assert.equal(await unsaved(p), true);
    await p.click(sel("i1", "zig-split-switch"));
    await p.nap(30);
    assert.equal(await unsaved(p), false);

    await prepareAll(p);
    assert.equal(await unsaved(p), true);
    assert.equal(await p.ev("window.asked.length"), 0);
    assert.deepEqual(changes(p), []);

    // Moving a row redraws Edit and keeps the pending two-unit values.
    await p.click('[data-edit-id="i3"] [data-move="up"]');
    assert.equal(await value(p, sel("i2", "zig-split-label")), "Cans");
    await p.nap(30);
    assert.equal(await unsaved(p), true);

    await p.ev("document.activeElement && document.activeElement.blur(); (()=>{const n=document.querySelector('[data-split-id=i1]');window.scrollBy(0,n.getBoundingClientRect().top-100)})(); true");
    await shot(p, "01-single-save.png");

    await p.click(".inv-save-edit");
    assert.equal(await p.ev("window.asked.length"), 1, await textOf(p, "#invEditStatus"));
    const question = await p.ev("window.asked[0]");
    assert.match(question, /Sample Hot Cups/);
    assert.match(question, /Sample Drink/);
    assert.deepEqual(changes(p), []);

    await p.ev("window.asked=[];window.answer=true;true");
    await p.click(".inv-save-edit");
    await saved(p);
    assert.equal(await p.ev("window.asked.length"), 1);
    const inv = inventory(p);
    assert.deepEqual(inv.caseSplits.i1, { on: true, caseLabel: "Case", label: "Sleeves", perCase: 20, sheetUnit: "larger", sheetUnitChosen: true });
    assert.deepEqual(inv.caseSplits.i2, { on: true, caseLabel: "Packs", label: "Cans", perCase: 12, sheetUnit: "larger", sheetUnitChosen: true });
    assert.equal(inv.caseSplits.i3.on, false);
    assert.equal(inv.unitNames[1], "Front Rack");
    assert.equal(inv.catalog.monthly.find((i) => i.id === "i3").location, "2120");
    assert.equal(inv.extraLocations.i1[0].unit, 3);
    assert.equal(inv.countBoxes.i1["001"][0].label, "Top");
    assert.deepEqual(inv.countDefaults.i1["001"].b1, { sc: 2 });
    for (const action of ["saveZiggisItems", "saveZiggisExtraLocations", "saveZiggisCountBoxes", "saveZiggisUnitName"]) {
      assert.equal(changes(p).filter((r) => r.action === action).length, 1, action);
    }
  } finally { p.close(); }
});

test("Cancel discards two-unit settings, unit names, and other pending edits", opts, async () => {
  const p = await openCount({ existing: true });
  try {
    await edit(p);
    const before = plain(inventory(p));
    await prepareAll(p);
    await p.click(".inv-edit-bar > button.secondary");
    await saved(p);
    assert.deepEqual(changes(p), []);
    const after = plain(inventory(p));
    for (const key of ["caseSplits", "unitNames", "catalog", "extraLocations", "countBoxes", "countDefaults"]) assert.deepEqual(after[key], before[key], key);
    await edit(p);
    assert.equal(await unsaved(p), false);
    assert.equal(await p.ev("document.querySelector('[data-split-id=i1] .zig-split-switch').checked"), false);
    assert.equal(await p.ev("document.querySelector('[data-split-id=i3] .zig-split-switch').checked"), true);
    assert.match(await textOf(p, ".zig-unit-toggle"), /^Unit 1/);

    await p.click(sel("i2", "zig-split-switch"));
    await p.click(".inv-count-bar .inv-back");
    await saved(p);
    await edit(p);
    assert.equal(await unsaved(p), false);
    assert.deepEqual(changes(p), []);
  } finally { p.close(); }
});

test("invalid Edit settings block every save and scroll to the item", opts, async () => {
  const p = await openCount();
  try {
    await edit(p);
    await p.click('[data-edit-id="i1"] [data-move="down"]');
    await p.click(sel("i3", "zig-split-switch"));
    await p.ev("document.activeElement.blur();window.scrollTo(0,0);true");
    await p.click(".inv-save-edit");
    assert.match(await textOf(p, "#invEditStatus"), /Sample Cups: Name the smaller unit/);
    assert.equal(await p.ev("document.activeElement === document.querySelector('[data-split-id=i3] .zig-split-label')"), true);
    assert.equal(await p.ev("(()=>{const r=document.querySelector('[data-split-id=i3] .zig-split-label').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()"), true);

    await setInput(p, sel("i3", "zig-split-label"), "Lids");
    await p.click(".inv-save-edit");
    assert.match(await textOf(p, "#invEditStatus"), /Sample Cups: Enter how many Lids make one Case/);
    assert.equal(await p.ev("window.scrollY > 0"), true);

    for (const bad of ["0", "1.5", "100001"]) {
      await setInput(p, sel("i3", "zig-split-per"), bad);
      await p.click(".inv-save-edit");
      assert.match(await textOf(p, "#invEditStatus"), /Sample Cups/);
      assert.deepEqual(changes(p), []);
    }
    await setInput(p, sel("i3", "zig-split-per"), "10");
    await setInput(p, sel("i3", "zig-split-case-label"), "x".repeat(21));
    await p.click(".inv-save-edit");
    assert.match(await textOf(p, "#invEditStatus"), /Sample Cups: The larger unit name can be up to 20/);
    await setInput(p, sel("i3", "zig-split-case-label"), "Case");

    await setInput(p, '[data-boxes-for="i2|001"] .zig-default-input', "bad");
    await p.click(".inv-save-edit");
    assert.match(await textOf(p, "#invEditStatus"), /Sample Drink: default count/);
    assert.deepEqual(changes(p), []);
    await setInput(p, '[data-boxes-for="i2|001"] .zig-default-input', "3");
    await p.click(".inv-save-edit");
    await saved(p);
    assert.equal(inventory(p).caseSplits.i3.perCase, 10);
    assert.deepEqual(inventory(p).countDefaults.i2["001"][""], { c: 3 });
  } finally { p.close(); }
});

test("a partial save names saved and unsaved changes, and retry does not repeat saved ones", opts, async () => {
  const p = await openCount({ existing: true });
  try {
    await edit(p);
    await prepareAll(p);
    p.control.fail = "saveZiggisCountBoxes";
    await p.click(".inv-save-edit");
    await p.until("/Only some changes were saved/.test((document.querySelector('#invEditStatus')||{}).textContent||'')", "partial failure");
    const message = await textOf(p, "#invEditStatus");
    assert.match(message, /Saved: .*Two-unit setting for Sample Hot Cups/);
    assert.match(message, /Could not save: Count boxes and defaults for Sample Hot Cups \(Sample server failure\)/);
    assert.match(message, /Not saved yet: Name for Unit 1/);
    assert.equal(await unsaved(p), true);
    assert.deepEqual(inventory(p).unitNames, {});
    assert.equal(inventory(p).extraLocations.i1.length, 1);
    const first = changes(p).filter((r) => !r.failed).map((r) => r.action);

    p.control.fail = "";
    await p.ev("window.asked=[];window.confirm=m=>{window.asked.push(m);return true;};true");
    await p.click(".inv-save-edit");
    await saved(p);
    assert.deepEqual(await p.ev("window.asked"), []);
    const all = changes(p).filter((r) => !r.failed).map((r) => r.action);
    assert.deepEqual(all.slice(first.length), ["saveZiggisCountBoxes", "saveZiggisUnitName"]);
    assert.equal(inventory(p).extraLocations.i1.length, 1);
    assert.equal(inventory(p).unitNames[1], "Front Rack");
  } finally { p.close(); }
});

test("two copies of an item in one area share the pending two-unit setting", opts, async () => {
  const p = await openCount({ extra: true });
  try {
    await edit(p);
    const ids = await p.ev("[...document.querySelectorAll('.zig-split-edit')].map(n=>n.dataset.splitId)");
    const extra = ids.find((id) => id !== "i1" && id !== "i2" && id !== "i3");
    assert.ok(extra, JSON.stringify(ids));
    await p.click(sel(extra, "zig-split-switch"));
    await setInput(p, sel(extra, "zig-split-per"), "8");
    await setSelect(p, sel(extra, "zig-split-sheet"), "larger");
    await p.click(sel(extra, "zig-split-sheet-change"));
    await setSelect(p, sel(extra, "zig-split-sheet"), "smaller");
    await p.click(sel(extra, "zig-split-sheet-change"));
    await setSelect(p, sel(extra, "zig-split-sheet"), "larger");
    assert.equal(await value(p, sel("i1", "zig-split-per")), "8");
    await p.click(".inv-save-edit");
    await saved(p);
    assert.equal(inventory(p).caseSplits.i1.perCase, 8);
    assert.equal(changes(p).filter((r) => r.action === "saveZiggisCaseSplit").length, 1);
  } finally { p.close(); }
});

test("On Floor Edit shows unsaved changes, reports a partial save, and retries", opts, async () => {
  const p = await openCount();
  try {
    await pickArea(p, "FLOOR");
    await p.click(".inv-edit-open");
    await p.until("!!document.querySelector('.zig-floor-edit .zig-default-input')", "floor edit");
    assert.equal(await unsaved(p), false);
    await setInput(p, ".zig-floor-edit .zig-default-input", "4");
    await p.nap(30);
    assert.equal(await unsaved(p), true);
    p.control.fail = "saveZiggisFloorOrder";
    await p.click(".inv-save-edit");
    await p.until("/Only some changes were saved/.test((document.querySelector('#invEditStatus')||{}).textContent||'')", "floor failure");
    assert.match(await textOf(p, "#invEditStatus"), /Could not save: On Floor order/);
    p.control.fail = "";
    await p.click(".inv-save-edit");
    await saved(p);
    assert.equal(changes(p).filter((r) => r.action === "saveZiggisCountBoxes" && !r.failed).length, 1);
  } finally { p.close(); }
});
