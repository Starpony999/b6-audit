// List view's built-in keypad, hardware keyboard, and blank-as-0 Review.
// Runs the real page in headless Chrome against a made-up item list.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHarness } from "./gas-harness.js";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chromePath = ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium"].find((p) => fs.existsSync(p));

const AREAS = { "001": "Sample Dry", "002": "Sample Front" };
const ITEMS = [
  ["001", "00100001", "Sample Napkins", "24 / 250 CNT"],
  ["001", "00100002", "Sample Cups", "10 / 50"],
  ["001", "00100003", "Sample Flour", "1 / 50"],
  ["002", "00100004", "Sample Sugar", "2000 / 1"],
  ["002", "00100005", "Sample Lids", "1 / 100"],
].map(([area, itemNo, description, packSize]) => ({
  area, areaName: AREAS[area], itemNo, description, packSize, price: 10, par: "2 cs", highlight: false, orderArea: true,
}));

async function startApp() {
  const h = createHarness();
  const pw = { password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" };
  h.call({ action: "bootstrapAdmin", name: "Sample Admin", email: "admin@example.com", ...pw });
  const admin = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" });
  h.call({ action: "addUser", token: admin.token, name: "Sample Manager", email: "manager@example.com", storeRoles: { WPR: "manager" }, password: "shared-secret", mustChangePassword: false });
  const mgr = h.call({ action: "login", email: "manager@example.com", password: "shared-secret" });
  assert.equal(h.call({ action: "importInventoryCatalog", token: admin.token, store: "WPR", items: ITEMS }).ok, true);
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
  const chrome = spawn(chromePath, ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=0", "--user-data-dir=/tmp/inv-list-test-" + process.pid, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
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
    h, ev, nap, cdp,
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
  await until("document.querySelector('#inventoryRoot') && document.querySelector('#inventoryRoot').innerText.includes('What are you doing today?')", "inventory home");
  await page.tapText("Inventory + Truck Order");
  await until("!!document.querySelector('.inv-list')", "List view");
  return page;
}

test("List view counts with its built-in keypad, steps box by box across areas, and takes hardware keyboard typing", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const p = await startApp();
  try {
    // No text boxes in List view, so phones and iPads never open their software keyboard.
    assert.equal(await p.ev("document.querySelectorAll('.inv-list input, .inv-list textarea').length"), 0);
    assert.equal(await p.ev("document.querySelectorAll('.inv-list button.inv-qty-box').length"), 5);
    assert.equal(await p.padHidden(), false, "the docked keypad shows by default");
    assert.equal(await p.ev("document.querySelector('.inv-hint').innerText"), "Leave blank for 0. Next moves to the next box.");
    assert.equal(await p.ev("!!document.querySelector('.inv-count-bar .inv-review-open')"), true, "Review is in the top bar");
    assert.deepEqual(await p.ev("[...document.querySelectorAll('#invListPad .inv-key')].map(b=>b.dataset.keyPress)"), ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"]);
    assert.equal(await p.ev("document.querySelector('#invPrev').innerText.trim()"), "← Previous");
    assert.equal(await p.ev("document.querySelector('#invNext').innerText.trim()"), "Next →");
    assert.equal(await p.active(), "inv-c-001-00100001");
    assert.equal(await p.ev("document.querySelector('#invPrev').disabled"), true, "Previous is off on the very first box");

    // Keypad entry: first press replaces, decimal, delete.
    await p.click("#inv-c-001-00100001");
    await p.press("1"); await p.press("."); await p.press("5");
    assert.equal(await p.box("inv-c-001-00100001"), "1.5");
    await p.press("back");
    assert.equal(await p.box("inv-c-001-00100001"), "1.");
    await p.press("5");

    // Next → goes Cases → Each → next item's Cases.
    await p.click("#invNext");
    assert.equal(await p.active(), "inv-e-001-00100001");
    await p.press("6");
    await p.click("#invNext");
    assert.equal(await p.active(), "inv-c-001-0002".replace("0002", "00100002"));
    // ← Previous goes back Each ← Cases ← previous item.
    await p.click("#invPrev");
    assert.equal(await p.active(), "inv-e-001-00100001");
    await p.click("#invPrev");
    assert.equal(await p.active(), "inv-c-001-00100001");
    assert.equal(await p.box("inv-c-001-00100001"), "1.5", "counts stay while moving");

    // Step to the last item of 001 (Flour, cases only) and on into 002.
    await p.click("#inv-c-001-00100003");
    await p.click("#invNext");
    assert.equal(await p.active(), "inv-c-002-00100004");
    assert.match(await p.ev("document.querySelector('.inv-count-title').innerText"), /^002 Sample Front/);
    await p.click("#invPrev");
    assert.equal(await p.active(), "inv-c-001-00100003", "Previous crosses back into the previous area");
    assert.match(await p.ev("document.querySelector('.inv-count-title').innerText"), /^001 Sample Dry/);

    // Hide / Show keypad buttons.
    await p.click("#invPadToggle");
    assert.equal(await p.padHidden(), true);
    assert.equal(await p.ev("document.querySelector('#invPadToggle').innerText.trim()"), "Show keypad");
    await p.click("#invPadToggle");
    assert.equal(await p.padHidden(), false);

    // Hardware keyboard: typing hides the docked keypad; Show keypad brings it back.
    await p.click("#inv-c-001-00100002");
    await p.key("3");
    assert.equal(await p.box("inv-c-001-00100002"), "3");
    assert.equal(await p.padHidden(), true, "a physical key hides the docked keypad");
    assert.equal(await p.ev("document.querySelector('#invPadToggle').innerText.trim()"), "Show keypad");
    await p.key("Backspace");
    assert.equal(await p.box("inv-c-001-00100002"), "");
    await p.key("2"); await p.key("."); await p.key("5");
    assert.equal(await p.box("inv-c-001-00100002"), "2.5");
    await p.click("#invPadToggle");
    assert.equal(await p.padHidden(), false, "Show keypad restores it");
    await p.key("Enter");
    assert.equal(await p.active(), "inv-e-001-00100002", "Enter moves to the next box");
    await p.key("ArrowUp");
    assert.equal(await p.active(), "inv-c-001-00100002", "ArrowUp goes back a box");
    await p.key("Enter");
    await p.key("Tab", 8);
    assert.equal(await p.active(), "inv-c-001-00100002", "Shift+Tab goes back a box");

    // Edit mode keeps its own typing.
    await p.click(".inv-edit-open");
    await p.ev("(()=>{const i=document.querySelector('.inv-edit-par'); i.focus(); i.select && i.select();})()");
    const before = await p.ev("document.querySelector('.inv-edit-par').value");
    await p.key("7");
    assert.equal(String(await p.ev("document.querySelector('.inv-edit-par').value")).includes("7"), true, "Edit mode keeps its own typing");
    await p.tapText("← Cancel");
    assert.equal(await p.ev("!!document.querySelector('.inv-list')"), true);

    // Review is always reachable; blank items are listed and submit as 0.
    await p.click(".inv-review-open");
    await p.until ? null : null;
    for (let i = 0; i < 40 && !(await p.ev("!!document.querySelector('.inv-submit')")); i++) await p.nap(150);
    assert.match(await p.ev("document.querySelector('.inv-blank summary').innerText"), /items? left blank will be submitted as 0/);
    assert.equal(await p.ev("document.querySelector('.inv-blank').open"), false, "the blank summary starts collapsed");
    await p.ev("document.querySelector('.inv-blank').open = true");
    const blanks = await p.ev("[...document.querySelectorAll('.inv-blank-item span:first-child')].map(s=>s.innerText)");
    assert.equal(blanks.includes("Sample Flour"), true);
    assert.equal(blanks.includes("Sample Napkins"), false, "a fully counted item is not listed");
    await p.ev("[...document.querySelectorAll('.inv-blank-item')].find(b=>b.innerText.includes('Sample Sugar')).click()");
    await p.nap(400);
    assert.equal(await p.active(), "inv-c-002-00100004", "tapping a blank item jumps back to it");
  } finally {
    p.close();
  }
});
