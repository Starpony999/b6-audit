// Ziggi's Unit and Shelf dropdowns in Edit. All data is made up.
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
  catalog.dry[1].location = "12310";
  catalog.monthly.push({ id: "zero", name: "Sample Legacy Shelf", type: "J", category: "Supplies", uom: "Each", price: 1, location: "2010" });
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
    chrome = await openChromePage("zig-location-dropdowns-test");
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

const row = (id, field) => '[data-edit-id="' + id + '"] .zig-edit-' + field;
const choice = (p, id, field) => p.ev("(()=>{const s=document.querySelector(" + JSON.stringify(row(id, field)) + ");return s?{tag:s.tagName,value:s.value,text:s.selectedOptions[0]?s.selectedOptions[0].textContent:null,options:[...s.options].map(o=>[o.value,o.textContent])}:null})()");
async function choose(p, id, field, value) {
  const ok = await p.ev("(()=>{const s=document.querySelector(" + JSON.stringify(row(id, field)) + ");if(!s)return false;s.value=" + JSON.stringify(value) + ";s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));return true;})()");
  assert.equal(ok, true);
  await p.nap(50);
}
const location = (p, id, list = "monthly") => inventory(p).catalog[list].find((i) => i.id === id).location || "";
async function editArea(p, code) {
  await pickArea(p, code);
  await p.click(".inv-edit-open");
  await p.until("!!document.querySelector('.zig-edit-location')", "edit dropdowns");
}
async function saveEdit(p) {
  await p.click(".inv-save-edit");
  await p.until("!!document.querySelector('.inv-list')", "saved edit");
}
const options = { skip: !chromePath && "Chrome is not installed" };

test("Edit lists the store's units and changes an item's unit and shelf with the existing renumbering", options, async () => {
  const p = await openCount({ names: { 0: "Fridges", 1: "Back Wall Rack" } });
  try {
    const before = sessions(p);
    await editArea(p, "001");
    const unit = await choice(p, "i1", "unit");
    const shelf = await choice(p, "i1", "shelf");
    assert.equal(unit.tag, "SELECT");
    assert.equal(shelf.tag, "SELECT");
    assert.deepEqual(unit.options, [
      ["", "No location"], ["0", "Unit 0 · Fridges"], ["1", "Unit 1 · Back Wall Rack"],
      ["2", "Unit 2"], ["3", "Unit 3"], ["12", "Unit 12"], ["new", "New unit…"],
    ]);
    assert.equal(unit.value, "1");
    assert.equal(shelf.value, "1");
    assert.deepEqual(shelf.options.filter((o) => o[0] !== "").map((o) => o[0]), ["1", "2", "3", "4", "5", "6", "7", "8", "9"]);

    for (const field of ["unit", "shelf"]) {
      const size = await p.ev("(()=>{const r=document.querySelector(" + JSON.stringify(row("i1", field)) + ").getBoundingClientRect();return {w:r.width,h:r.height,l:r.left,r:r.right}})()");
      assert.ok(size.h >= 44 && size.w >= 64 && size.l >= 0 && size.r <= 390, JSON.stringify(size));
    }

    await p.click(".zig-unit-toggle");
    await setInput(p, "#zigUnitNameInput", "Front Rack");
    await p.click(".zig-unit-save");
    await p.until("document.querySelector('[data-edit-id=\"i1\"] .zig-edit-unit').selectedOptions[0].textContent === 'Unit 1 · Front Rack'", "renamed dropdown");

    if (process.env.B6_DROPDOWN_SHOTS) {
      await p.ev("document.activeElement && document.activeElement.blur();(()=>{const n=document.querySelector('[data-edit-id=\"i1\"]');window.scrollBy(0,n.getBoundingClientRect().top-75)})()");
      await p.nap(250);
      const image = await p.cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      fs.mkdirSync(process.env.B6_DROPDOWN_SHOTS, { recursive: true });
      fs.writeFileSync(path.join(process.env.B6_DROPDOWN_SHOTS, "02-unit-shelf-dropdowns.png"), Buffer.from(image.data, "base64"));
    }

    await choose(p, "i4", "unit", "3");
    await choose(p, "i4", "shelf", "4");
    assert.equal(await textOf(p, '[data-edit-id="i4"] [data-loc]'), "Location 3410");
    await saveEdit(p);
    assert.equal(location(p, "i4"), "3410");
    assert.equal(location(p, "i1"), "1110");
    assert.equal(sessions(p), before);
  } finally { p.close(); }
});

test("No location items start unpicked and can be placed in a new unit or removed from a location", options, async () => {
  const p = await openCount();
  try {
    await editArea(p, "999");
    for (const field of ["unit", "shelf"]) {
      const c = await choice(p, "straw", field);
      assert.equal(c.value, "");
      assert.equal(c.text, "Pick a unit");
    }
    assert.equal(await p.ev("document.querySelector('[data-edit-id=\"straw\"] .zig-edit-new-unit-field').hidden"), true);
    await choose(p, "straw", "unit", "new");
    assert.equal(await p.ev("document.querySelector('[data-edit-id=\"straw\"] .zig-edit-new-unit-field').hidden"), false);
    await p.click(".inv-save-edit");
    assert.match(await textOf(p, "#invEditStatus"), /Enter a new unit number/);

    await setInput(p, row("straw", "new-unit"), "0");
    await p.click(".inv-save-edit");
    assert.match(await textOf(p, "#invEditStatus"), /Unit 0 holds the items read from the monthly sheet/);
    assert.equal(location(p, "straw"), "");

    await setInput(p, row("straw", "new-unit"), "7");
    assert.equal((await choice(p, "straw", "shelf")).value, "1");
    await choose(p, "i3", "unit", "3");
    await choose(p, "i3", "shelf", "1");
    await saveEdit(p);
    assert.equal(location(p, "straw"), "7110");
    assert.equal(location(p, "i2"), "3110");
    assert.equal(location(p, "i3"), "3120");

    await editArea(p, "002");
    assert.equal((await choice(p, "zero", "shelf")).value, "0", "an existing shelf 0 is preserved");
    assert.ok((await choice(p, "zero", "unit")).options.some((o) => o[0] === "7" && o[1] === "Unit 7"));
    await choose(p, "i5", "unit", "");
    await saveEdit(p);
    assert.equal(location(p, "i5"), "");
    assert.equal(location(p, "zero"), "2010");
  } finally { p.close(); }
});

test("moving an item between shelves still adopts the neighbouring shelf", options, async () => {
  const p = await openCount();
  try {
    await editArea(p, "001");
    await choose(p, "i4", "shelf", "2");
    await saveEdit(p);
    assert.equal(location(p, "i4"), "1210");

    await editArea(p, "001");
    await p.click('[data-edit-id="i4"] [data-move="up"]');
    await saveEdit(p);
    assert.equal(location(p, "i4"), "1110");
    assert.equal(location(p, "i1"), "1120");
  } finally { p.close(); }
});
