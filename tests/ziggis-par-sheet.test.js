// Ziggi's Daily Usage / Par Calculator (Par Sheet). Every item here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHarness } from "./gas-harness.js";
import { sampleCatalog } from "./ziggis-fixture.js";
import * as Z from "../js/ziggis-inventory-math.js";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chromePath = ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium"].find((p) => fs.existsSync(p));

// A made-up "Par Sheet to Find Daily Usage" tab shaped like the store sheets.
function parTab() {
  return [
    ["", "", "", "", "# of Days Between Inventory Counts"],
    ["", "", "", "", "", 7],
    ["Category", "Type", "", "Case Qty", "Current Inventory After Order Arrives", "Current Inventory Before Next Order Arrives", "Daily Usage"],
    ["B", "Syrup", "Sample Syrup", 12, 26, -2, 4],
    ["B", "Cups", "Cold Cup - 16oz. Sample", 1, 10, 3, 1],
    ["B", "Cups", "Sample Lid", 10, "", "", ""],
    ["B", "Other", "Sample Not On Dry List", 1, 5, 1, ""],
    ["B", "Syrup", "Sample Syrup", 12, 99, 1, ""],
    ["J", "Cups", "Holiday Cold Cup - 16oz. Sample", 1, "x", "y", ""],
  ];
}

function setup() {
  const h = createHarness();
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const admin = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" }).token;
  assert.equal(h.call({ action: "addUser", token: admin, name: "manager", email: "manager@example.com", storeRoles: { WZ: "manager" }, password: "shared-secret", mustChangePassword: false }).ok, true);
  const mgr = h.call({ action: "login", email: "manager@example.com", password: "shared-secret" }).token;
  for (const store of ["WZ", "SPZ"]) assert.equal(h.call({ action: "importZiggisCatalog", token: admin, store, catalog: sampleCatalog(store) }).ok, true);
  const call = (token, action, body) => h.call(Object.assign({ action, token }, body));
  return { h, admin, mgr, call };
}

test("Par Sheet math follows the spreadsheet: (start + received - end) / days, never below 0, Par = 4 days", () => {
  assert.deepEqual(Z.parSheetRow({ start: 26, end: -2 }, 7), { dailyUsage: 4, par: 16 });
  assert.deepEqual(Z.parSheetRow({ start: 10, received: 5, end: 1 }, 7), { dailyUsage: 2, par: 8 });
  assert.deepEqual(Z.parSheetRow({ start: 3, end: 9 }, 7), { dailyUsage: 0, par: 0 });
  assert.deepEqual(Z.parSheetRow({ start: 3, end: null }, 7), { dailyUsage: null, par: null });
  assert.deepEqual(Z.parSheetRow({ start: 3, end: 1 }, 0), { dailyUsage: null, par: null });
  assert.equal(Z.parSheetDays({}), 7);
  assert.equal(Z.parSheetDays({ days: 14 }), 14);
  assert.equal(Z.parSheetDays({ days: 14, startDate: "2026-12-01", endDate: "2026-12-11" }), 10);
  assert.equal(Z.parSheetDays({ startDate: "2026-12-11", endDate: "2026-12-01" }), 0);
});

test("Par Sheet rows list every Dry Order item, blank where the sheet had nothing", () => {
  const items = sampleCatalog().dry;
  const rows = Z.parSheetRows(items, { days: 7, rows: { d1: { start: 26, end: -2 } } });
  assert.equal(rows.length, items.length);
  assert.equal(rows[0].dailyUsage, 4);
  assert.equal(rows[0].par, 16);
  assert.equal(rows[0].currentUsage, 2);
  assert.equal(rows[0].currentPar, 8);
  assert.equal(rows[1].start, null);
  assert.equal(rows[1].dailyUsage, null);
  const empty = Z.parSheetRows(items, null);
  assert.equal(empty.length, items.length, "still shows the items with no Par Sheet saved");
});

test("two saved Dry Order counts can fill the Par Sheet", () => {
  const items = sampleCatalog().dry;
  const a = { id: "a", at: "2026-06-08T15:00:00Z", counts: { d1: 18, d4: 9 } };
  const b = { id: "b", at: "2026-06-01T15:00:00Z", counts: { d1: 20, d4: 5 }, received: { d1: 12 } };
  const got = Z.parSheetFromCounts(items, a, b);
  assert.equal(got.startDate, "2026-06-01");
  assert.equal(got.endDate, "2026-06-08");
  assert.deepEqual(got.rows.d1, { start: 20, received: 12, end: 18 });
  assert.equal(Z.parSheetRow(got.rows.d1, Z.parSheetDays(got)).dailyUsage, 2);
  assert.equal(got.rows.d2, undefined);
  assert.throws(() => Z.parSheetFromCounts(items, a, a), /different/);
});

test("backend reads the store sheet's Par Sheet tab on refresh and returns it on load", () => {
  const s = setup();
  const before = s.call(s.mgr, "getZiggisInventory", { store: "WZ" });
  assert.equal(before.ok, true, before.message);
  assert.deepEqual(before.parSheet.rows, {}, "nothing saved yet");
  s.h.addExternalBook("sample-book", { "Par Sheet to Find Daily Usage": parTab() });
  s.h.props.ZIGGIS_SOURCE_SHEET_WZ = "sample-book";
  const refreshed = s.call(s.mgr, "refreshInventory", { store: "WZ" });
  assert.equal(refreshed.ok, true, refreshed.message);
  const ps = refreshed.parSheet;
  assert.equal(ps.days, 7);
  assert.equal(ps.edited, false);
  assert.deepEqual(ps.rows.d1, { start: 26, received: null, end: -2 });
  assert.deepEqual(ps.rows.d2, { start: 10, received: null, end: 3 });
  assert.deepEqual(ps.rows.d4, { start: null, received: null, end: null });
  assert.deepEqual(ps.rows.d3, { start: null, received: null, end: null }, "text that is not a number is blank");
  assert.deepEqual(Object.keys(ps.rows).sort(), ["d1", "d2", "d3", "d4"], "only Dry Order items");
  assert.deepEqual(s.call(s.mgr, "getZiggisInventory", { store: "WZ" }).parSheet.rows.d1, { start: 26, received: null, end: -2 });
  assert.deepEqual(s.call(s.admin, "getZiggisInventory", { store: "SPZ" }).parSheet.rows, {}, "other store untouched");
});

test("backend uses a seeded Par Sheet on load and reads the store sheet when none is saved", () => {
  const s = setup();
  s.h.context.zigPut_("WZ", "parsheet", { startDate: "", endDate: "", days: 7, rows: { d1: { start: 12, received: null, end: 5 } }, edited: false, source: "sheet" }, null, {});
  const seeded = s.call(s.mgr, "getZiggisInventory", { store: "WZ" }).parSheet;
  assert.deepEqual(seeded.rows.d1, { start: 12, received: null, end: 5 });

  s.h.addExternalBook("sample-book", { "Par Sheet to Find Daily Usage": parTab() });
  s.h.props.ZIGGIS_SOURCE_SHEET_SPZ = "sample-book";
  const loaded = s.call(s.admin, "getZiggisInventory", { store: "SPZ" }).parSheet;
  assert.deepEqual(loaded.rows.d1, { start: 26, received: null, end: -2 }, "first open copies the store sheet");
  assert.deepEqual(JSON.parse(JSON.stringify(s.h.context.zigGet_("SPZ", "parsheet").rows.d2)), { start: 10, received: null, end: 3 }, "and keeps it");
});

test("saving the Par Sheet keeps edits through refreshes and checks access", () => {
  const s = setup();
  s.h.addExternalBook("sample-book", { "Par Sheet to Find Daily Usage": parTab() });
  s.h.props.ZIGGIS_SOURCE_SHEET_WZ = "sample-book";
  s.call(s.mgr, "refreshInventory", { store: "WZ" });
  const saved = s.call(s.mgr, "saveZiggisParSheet", { store: "WZ", parSheet: {
    startDate: "2026-12-01", endDate: "2026-12-15", days: 7,
    rows: { d1: { start: 30, received: 6, end: 8 }, d2: { start: "", received: "", end: "" }, nope: { start: 1, end: 1 } },
  } });
  assert.equal(saved.ok, true, saved.message);
  assert.equal(saved.parSheet.edited, true);
  assert.deepEqual(saved.parSheet.rows, { d1: { start: 30, received: 6, end: 8 } });
  const refreshed = s.call(s.mgr, "refreshInventory", { store: "WZ" });
  assert.deepEqual(refreshed.parSheet.rows, { d1: { start: 30, received: 6, end: 8 } }, "refresh keeps app edits");
  assert.equal(refreshed.parSheet.startDate, "2026-12-01");
  assert.equal(refreshed.parSheet.endDate, "2026-12-15");
  assert.equal(s.call(s.mgr, "saveZiggisParSheet", { store: "SPZ", parSheet: { rows: {} } }).error, "forbidden");
  assert.equal(s.call(s.mgr, "saveZiggisParSheet", { store: "WZ", parSheet: { startDate: "Dec 1", rows: {} } }).error, "bad-request");
  assert.equal(s.call(s.mgr, "saveZiggisParSheet", { store: "WZ", parSheet: { days: 0, rows: {} } }).error, "bad-request");
  assert.equal(s.h.context.isReadAction_("saveZiggisParSheet"), false);
});

test("applying new usage and Pars updates the Dry Order items", () => {
  const s = setup();
  const days = Z.parSheetDays({ startDate: "2026-12-01", endDate: "2026-12-15" });
  const calc = Z.parSheetRow({ start: 30, received: 6, end: 8 }, days);
  assert.equal(calc.dailyUsage, 2);
  assert.equal(calc.par, 8);
  const reply = s.call(s.mgr, "saveZiggisItems", { store: "WZ", changes: [{ id: "d1", dailyUsage: calc.dailyUsage, par: calc.par }] });
  assert.equal(reply.ok, true, reply.message);
  const d1 = s.call(s.mgr, "getZiggisInventory", { store: "WZ" }).catalog.dry.find((i) => i.id === "d1");
  assert.equal(d1.dailyUsage, 2);
  assert.equal(d1.par, 8);
});

async function startApp(parSheet) {
  const h = createHarness();
  const pw = { password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" };
  h.call({ action: "bootstrapAdmin", name: "Sample Admin", email: "admin@example.com", ...pw });
  const admin = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" });
  h.call({ action: "addUser", token: admin.token, name: "Sample Manager", email: "manager@example.com", storeRoles: { WZ: "manager" }, password: "shared-secret", mustChangePassword: false });
  const mgr = h.call({ action: "login", email: "manager@example.com", password: "shared-secret" });
  assert.equal(h.call({ action: "importZiggisCatalog", token: admin.token, store: "WZ", catalog: sampleCatalog("WZ") }).ok, true);
  for (const who of [mgr, admin]) h.call({ action: "setProfilePhoto", token: who.token, avatarDataUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCABgAGADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD0iiiivMOsKKKKACiiigAooooAKKKKACiiigAooooAKKKiuZ1tbWa4cEpEjOwXqQBnigCprGsW+jWZmmO524jiB5c/0Hqf/rCuJu/GmqzvmBo7ZATgIgYkdsls9PbFY+oahcanePc3L7nbgAdFHYAdhVWg0UbG/B4y1iFyzzRzgjG2SMAD3+XBrstD8QW+txMFXyrhOWhLZOPUHuP5flny6pba5mtLhLi3kMcqHKsO1AOKZ7HRVLSL/wDtPSre8K7WkX5hjA3A4OPbIOKu0GYUUUUAFFFFABWL4s/5Fm8/4B/6GtbVV7+0W+sJ7V8ASoVyV3bT2OPY8/hQC3PH6Klubaa0uHt7iMxyocMp7VFQbBRRTkRpHVEUs7EBVUZJPoKAO/8AAv8AyBJv+vlv/QVrp6zdB086Zo0Fu6gS43SYAHzHnBx1x0z7VpUGT3CiiigQUUUUAFFFFAGPr+gQ61b5GI7tB+7k9f8AZb2/l+YPCXfhvVrN9rWUkgJIDQjeDjvxyPxxXoOoa9pumEpcXA80AnykG5umcYHTORjOKwp/HsCuBb2EkiY5MkgQ5+gBoKTZzEHh/VrlyiafOCBn94uwfm2BXbeHvDKaRm4uCkt4cgMvKxj2z3Pr+HrnOh8fRNKBNp7pH3ZJQxH4ED+dbWn+JdL1FkjjuPLmbpHKNpznAGehJ9AaBts16KKKCAooooAKKKKAGu6xozuwVFBLMxwAPU1wWu+L57p3t9Ocw24I/erlXfHoew/Xj3xVnxprTbzpMONmFadsck9Qv8jkf4542guMeoUUUUFhRRRQBv6J4pu9LKwzk3FpkZVjlkGMfKfy46cds5r0S2uYbu3S4t5BJE4yrDvXjldL4Q1prK9Wwkx9nuH4OOVc8Dp1zgD9fXIRKPU9DooooICormdbW1muHBKRIzsF6kAZ4qWsjxPM8Hhu9eNtrFQhOM8MwB/QmgEeYzTPcTyTStukkYuxxjJJyaZRRQbBRRRQAUUUUAFFFFAHrOi3p1DRrW6Yku6YckAZYcE8e4NX65vwRM8mgsjtlYp2RBjoMA/zJrpKDF7n/9k=" });
  if (parSheet) h.context.zigPut_("WZ", "parsheet", parSheet, null, {});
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
  const chrome = spawn(chromePath, ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=0", "--user-data-dir=/tmp/zig-par-test-" + process.pid + "-" + Math.random().toString(36).slice(2), "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const wsUrl = await new Promise((ok, no) => {
    let b = "";
    chrome.stderr.on("data", (d) => { b += d; const m = b.match(/listening on (ws:\S+)/); if (m) ok(m[1]); });
    setTimeout(() => no(new Error("chrome did not start")), 20000);
  });
  let pageTarget = null;
  for (let i = 0; i < 50 && !pageTarget; i++) {
    try {
      const list = await (await fetch(wsUrl.replace("ws://", "http://").replace(/\/devtools.*/, "/json/list"))).json();
      pageTarget = list.find((t) => t.type === "page");
    } catch (err) {}
    if (!pageTarget) await new Promise((r) => setTimeout(r, 200));
  }
  if (!pageTarget) { chrome.kill(); server.close(); throw new Error("chrome page target not found"); }
  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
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
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await cdp("Page.navigate", { url: base + "/__setup.html" });
  await until("!!document.querySelector('[data-workflow=dry]')", "inventory hub");
  await ev("window.confirm = () => true");
  return {
    h, ev, nap, until,
    tapText: async (text) => { const ok = await ev("(()=>{const b=[...document.querySelectorAll('#inventoryRoot button')].find(x=>x.innerText.trim().startsWith(" + JSON.stringify(text) + "));if(!b)return false;b.click();return true})()"); assert.equal(ok, true, "missing button " + text); await nap(250); },
    type: async (sel, value) => { await ev("(()=>{const i=document.querySelector(" + JSON.stringify(sel) + ");i.value=" + JSON.stringify(value) + ";i.dispatchEvent(new Event('input'));i.dispatchEvent(new Event('change'));})()"); await nap(80); },
    text: () => ev("document.querySelector('#inventoryRoot').innerText"),
    close: () => { try { ws.close(); } catch (err) {} chrome.kill(); server.close(); },
  };
}

test("Par Sheet screen shows the store's Par Sheet with no saved counts, edits live, saves, and applies", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const p = await startApp({ startDate: "", endDate: "", days: 7, rows: { d1: { start: 26, received: null, end: -2 }, d2: { start: 10, received: null, end: 3 } }, edited: false, source: "sheet" });
  try {
    await p.tapText("Daily Usage / Par Calculator");
    await p.until("!!document.querySelector('.zig-par-table')", "par sheet table");
    const text = await p.text();
    assert.doesNotMatch(text, /Save at least two Dry Order counts/);
    assert.doesNotMatch(text, /fill from saved Dry Order counts/i, "no quick-fill without saved counts");
    assert.equal(await p.ev("document.querySelectorAll('[data-par-row]').length"), 5);
    assert.equal(await p.ev("document.querySelector('[data-par-start=d1]').value"), "26");
    assert.equal(await p.ev("document.querySelector('[data-par-end=d1]').value"), "-2");
    assert.equal(await p.ev("document.querySelector('[data-par-usage=d1]').textContent"), "4");
    assert.equal(await p.ev("document.querySelector('[data-par-par=d1]').textContent"), "16");
    assert.equal(await p.ev("document.querySelector('[data-par-usage=d4]').textContent"), "—");
    assert.match(await p.ev("document.querySelector('#zigParDaysNote').textContent"), /7 days/);

    await p.type("[data-par-received=d1]", "7");
    assert.equal(await p.ev("document.querySelector('[data-par-usage=d1]').textContent"), "5", "received adds to usage");
    await p.type("[data-par-end=d2]", "10");
    assert.equal(await p.ev("document.querySelector('[data-par-usage=d2]').textContent"), "0");

    await p.type("#zigParStart", "2026-12-01");
    await p.type("#zigParEnd", "2026-12-04");
    assert.match(await p.ev("document.querySelector('#zigParDaysNote').textContent"), /Only 3 days/);
    assert.equal(await p.ev("document.querySelector('#zigParDays').disabled"), true);
    assert.equal(await p.ev("document.querySelector('[data-par-usage=d1]').textContent"), "11.67");
    await p.type("#zigParEnd", "2026-12-15");
    assert.match(await p.ev("document.querySelector('#zigParDaysNote').textContent"), /14 days/);

    await p.tapText("Save Par Sheet");
    await p.until("document.querySelector('#zigParStatus').innerText.includes('Par Sheet saved.')", "saved");
    const stored = p.h.context.zigGet_("WZ", "parsheet");
    assert.equal(stored.edited, true);
    assert.equal(stored.startDate, "2026-12-01");
    assert.equal(stored.endDate, "2026-12-15");
    assert.equal(stored.rows.d1.received, 7);

    await p.tapText("Apply New Usage & Pars");
    await p.until("document.querySelector('#zigParStatus').innerText.includes('Updated daily usage and Par')", "applied");
    const token = p.h.call({ action: "login", email: "manager@example.com", password: "shared-secret" }).token;
    const d1 = p.h.call({ action: "getZiggisInventory", token, store: "WZ" }).catalog.dry.find((i) => i.id === "d1");
    assert.equal(d1.dailyUsage, 2.5);
    assert.equal(d1.par, 10);
    assert.equal(await p.ev("document.querySelector('[data-par-row=d1] .zig-par-now').textContent"), "2.5 · 10");
  } finally {
    p.close();
  }
});

test("Par Sheet screen is usable even when no Par Sheet has been loaded", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const p = await startApp(null);
  try {
    await p.tapText("Daily Usage / Par Calculator");
    await p.until("!!document.querySelector('.zig-par-table')", "par sheet table");
    assert.equal(await p.ev("document.querySelectorAll('[data-par-row]').length"), 5);
    await p.type("[data-par-start=d4]", "20");
    await p.type("[data-par-end=d4]", "6");
    assert.equal(await p.ev("document.querySelector('[data-par-usage=d4]').textContent"), "2");
    assert.equal(await p.ev("document.querySelector('[data-par-par=d4]').textContent"), "8");
  } finally {
    p.close();
  }
});
