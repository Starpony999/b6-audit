// Add someone on the Users screen: real Tab / Shift+Tab keys in headless Chrome,
// including while the cached people list is repainted by the fresh listUsers answer.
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
const PHOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function startApp() {
  const h = createHarness();
  const pw = { password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" };
  h.call({ action: "bootstrapAdmin", name: "Sample Admin", email: "admin@example.com", ...pw });
  const admin = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" });
  h.call({ action: "setProfilePhoto", token: admin.token, avatarDataUrl: PHOTO });
  const delay = { listUsers: 0 };
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/json", ".ico": "image/x-icon" };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/api") {
      let body = "";
      req.on("data", (d) => { body += d; });
      req.on("end", () => {
        const send = () => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(h.call(JSON.parse(body || "{}")))); };
        if (delay.listUsers && /"listUsers"/.test(body)) setTimeout(send, delay.listUsers);
        else send();
      });
      return;
    }
    if (u.pathname === "/__setup.html") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<script>localStorage.clear();sessionStorage.clear();localStorage.setItem('b6audit.token'," + JSON.stringify(admin.token) + ");localStorage.setItem('b6audit.previewScript',location.origin+'/api');location.replace('/#/users');<\/script>");
      return;
    }
    const full = path.join(repo, decodeURIComponent(u.pathname).replace(/^\/+/, "") || "index.html");
    if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": types[path.extname(full)] || "application/octet-stream" });
    fs.createReadStream(full).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const chrome = spawn(chromePath, ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=0", "--user-data-dir=/tmp/add-user-tab-" + process.pid, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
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
  const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return r && r.result ? r.result.value : undefined; };
  const until = async (expression, label) => {
    for (let i = 0; i < 100; i++) { if (await ev(expression)) return; await nap(100); }
    throw new Error("timed out waiting for " + label);
  };
  const key = async (k, modifiers = 0) => {
    await cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code: k, windowsVirtualKeyCode: 9, modifiers });
    await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k, windowsVirtualKeyCode: 9, modifiers });
    await nap(80);
  };
  const active = () => ev("(()=>{const a=document.activeElement;if(!a)return '';if(a.id)return a.id;if(a.dataset&&a.dataset.store)return 'store-'+a.dataset.store;if(a.type==='radio')return 'radio-'+a.value;if(a.tagName==='SUMMARY')return a.textContent.trim();if(a.tagName==='BUTTON')return a.textContent.trim();return a.tagName;})()");
  return {
    base, delay, ev, nap, cdp, until, key, active,
    close: () => { try { ws.close(); } catch (err) {} chrome.kill(); server.close(); try { fs.rmSync("/tmp/add-user-tab-" + process.pid, { recursive: true, force: true }); } catch (err) {} },
  };
}

const ORDER = [
  "newUserEmail",
  "radio-generate",
  "newUserBot",
  "Choose a photo",
  "newUserAdmin",
  "new-user-store-WPR",
  "new-user-store-CPR",
  "new-user-store-WZ",
  "new-user-store-SPZ",
  "Custom permissions",
  "newUserMustChange",
  "Add person",
];

test("Tab and Shift+Tab move through every Add someone field, even when the people list refreshes mid-entry", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const p = await startApp();
  try {
    await p.cdp("Page.navigate", { url: p.base + "/__setup.html" });
    await p.until("!!document.querySelector('#newUserName')", "users screen");
    await p.nap(800);

    // Plain walk on a first visit.
    await p.ev("document.querySelector('#newUserName').focus()");
    const seen = [];
    for (let i = 0; i < ORDER.length; i++) { await p.key("Tab"); seen.push(await p.active()); }
    assert.deepEqual(seen, ORDER);
    const back = [];
    for (let i = 0; i < ORDER.length; i++) { await p.key("Tab", 8); back.push(await p.active()); }
    assert.deepEqual(back, ORDER.slice(0, -1).reverse().concat(["newUserName"]));

    // Choosing a temporary password puts that field in the Tab order.
    await p.ev("document.querySelector('input[name=newUserPasswordMode][value=choose]').click()");
    await p.ev("document.querySelector('#newUserEmail').focus()");
    await p.key("Tab");
    assert.equal(await p.active(), "radio-choose");
    await p.key("Tab");
    assert.equal(await p.active(), "newUserPassword");
    await p.ev("document.querySelector('input[name=newUserPasswordMode][value=generate]').click()");

    // Come back to Users so the cached list paints first, and hold the fresh answer back.
    await p.ev("location.hash = '#/home'");
    await p.nap(500);
    p.delay.listUsers = 5000;
    await p.ev("location.hash = '#/users'");
    await p.until("!!document.querySelector('#newUserName')", "cached users screen");
    await p.ev("(()=>{const n=document.querySelector('#newUserName');n.focus();n.dataset.mark='kept';})()");
    await p.cdp("Input.insertText", { text: "Pat" });
    await p.key("Tab");
    assert.equal(await p.active(), "newUserEmail");
    await p.cdp("Input.insertText", { text: "pat@example.com" });

    // The fresh list arrives and repaints the people list while Email has focus.
    await p.until("document.querySelector('#newUserName') && document.querySelector('#newUserName').dataset.mark !== 'kept' || document.querySelector('#newUserName').dataset.mark === 'kept'", "refresh window");
    await p.nap(6000);
    assert.equal(await p.ev("document.querySelector('#newUserName').dataset.mark"), "kept", "refresh must not rebuild the Add someone form in use");
    assert.equal(await p.active(), "newUserEmail", "focus stays on Email after the refresh");
    assert.equal(await p.ev("document.querySelector('#newUserName').value"), "Pat");
    assert.equal(await p.ev("document.querySelector('#newUserEmail').value"), "pat@example.com");
    assert.equal(await p.ev("document.querySelectorAll('form.add-person-form').length"), 1);

    const after = [];
    for (let i = 1; i < ORDER.length; i++) { await p.key("Tab"); after.push(await p.active()); }
    assert.deepEqual(after, ORDER.slice(1), "Tab keeps moving field to field after the refresh");
    await p.key("Tab", 8);
    assert.equal(await p.active(), "newUserMustChange");
  } finally {
    p.close();
  }
});

// iPadOS WebKit ignores Tab from a hardware keyboard unless Full Keyboard Access
// is on, so the keydown reaches the page but focus never moves by itself.
// A script-dispatched Tab keydown behaves the same way in desktop Chrome (it has
// no default action), so it stands in for the iPad: only the form's own handler
// can move focus.
const syntheticTab = (shift) => "(() => {\n  const a = document.activeElement;\n  const e = new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, bubbles: true, cancelable: true, shiftKey: " + (shift ? "true" : "false") + " });\n  a.dispatchEvent(e);\n  return e.defaultPrevented;\n})()";

const labelExpr = "(()=>{const a=document.activeElement;if(!a)return '';if(a.dataset&&a.dataset.store)return 'store-'+a.dataset.store;if(a.id)return a.id;if(a.type==='radio')return 'radio-'+a.value;if(a.tagName==='SUMMARY')return a.textContent.trim();if(a.tagName==='BUTTON')return a.textContent.trim();return a.tagName;})()";

test("iPad-style Tab (keydown with no native focus move) walks the Add someone form forward and back, skipping hidden fields", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const p = await startApp();
  try {
    await p.cdp("Page.navigate", { url: p.base + "/__setup.html" });
    await p.until("!!document.querySelector('#newUserName')", "users screen");
    await p.nap(800);
    const here = () => p.ev(labelExpr);
    const order = ["newUserEmail", "radio-generate", "newUserBot", "Choose a photo", "newUserAdmin", "store-WPR", "store-CPR", "store-WZ", "store-SPZ", "Custom permissions", "newUserMustChange", "Add person"];

    await p.ev("document.querySelector('#newUserName').focus()");
    const seen = [];
    for (let i = 0; i < order.length; i++) {
      assert.equal(await p.ev(syntheticTab(false)), true, "form handles Tab at step " + i);
      seen.push(await here());
    }
    assert.deepEqual(seen, order);
    assert.equal(await p.ev(syntheticTab(false)), false, "Tab on the last control is left to the browser");

    const back = [];
    for (let i = 0; i < order.length; i++) {
      assert.equal(await p.ev(syntheticTab(true)), true, "form handles Shift+Tab at step " + i);
      back.push(await here());
    }
    assert.deepEqual(back, order.slice(0, -1).reverse().concat(["newUserName"]));
    assert.equal(await p.ev(syntheticTab(true)), false, "Shift+Tab on Name is left to the browser");

    // Typing still works after the handler moves focus.
    await p.ev(syntheticTab(false));
    assert.equal(await here(), "newUserEmail");
    await p.cdp("Input.insertText", { text: "pat@example.com" });
    assert.equal(await p.ev("document.querySelector('#newUserEmail').value"), "pat@example.com");

    // "This is a bot" hides Email, password, photo, Admin, and must-change.
    await p.ev("document.querySelector('#newUserBot').click()");
    assert.equal(await p.ev("document.querySelector('#newUserBot').checked"), true);
    await p.ev("document.querySelector('#newUserName').focus()");
    const botSeen = [];
    for (let i = 0; i < 7; i++) { await p.ev(syntheticTab(false)); botSeen.push(await here()); }
    assert.deepEqual(botSeen, ["newUserBot", "store-WPR", "store-CPR", "store-WZ", "store-SPZ", "Custom permissions", "Add bot"]);
    for (let i = 0; i < 7; i++) await p.ev(syntheticTab(true));
    assert.equal(await here(), "newUserName");
  } finally {
    p.close();
  }
});
