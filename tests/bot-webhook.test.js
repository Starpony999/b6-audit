// Bot webhook delivery saved from Approval workflows: sender secret signatures, Admin-only, and Evan's older webhook.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";

const SECRET = "directory-secret-for-tests-only-1234";
const hubUser = (u) => Object.assign({ name: "Sample", role: "manager", store: "ALL", admin: false, storeRoles: {}, extraPermissions: ["bills"], removedPermissions: [], active: true, bot: false }, u);
const DIRECTORY = [
  hubUser({ userId: "u-admin", name: "Sample Admin", role: "admin", admin: true, extraPermissions: [] }),
  hubUser({ userId: "u-fin", name: "Sample Finance Lead" }),
  hubUser({ userId: "u-evan-bot", name: "Evan Lorne", bot: true }),
  hubUser({ userId: "u-bot2", name: "Sample Approval Bot", bot: true })
];
const TOKENS = {
  tok_admin: { ok: true, user: hubUser({ userId: "u-admin", name: "Sample Admin", role: "admin", admin: true, extraPermissions: [] }), stores: ["WPR", "CPR", "WZ", "SPZ"] },
  tok_fin: { ok: true, user: hubUser({ userId: "u-fin", name: "Sample Finance Lead" }), stores: ["WPR", "CPR", "WZ", "SPZ"] }
};

function makeWorld(extraProps = {}, workflows = null) {
  const sheets = {};
  function sheet(name) {
    const data = [];
    const range = (r, c, nr, nc) => ({
      setValues(v) { for (let i = 0; i < nr; i++) { data[r - 1 + i] = data[r - 1 + i] || []; for (let j = 0; j < nc; j++) data[r - 1 + i][c - 1 + j] = v[i][j]; } return this; },
      setValue(v) { data[r - 1] = data[r - 1] || []; data[r - 1][c - 1] = v; return this; },
      setFontWeight() { return this; },
      getValues() { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push((data[r - 1 + i] || [])[c - 1 + j] ?? ""); out.push(row); } return out; },
      clearContent() { for (let i = 0; i < nr; i++) if (data[r - 1 + i]) for (let j = 0; j < nc; j++) data[r - 1 + i][c - 1 + j] = ""; return this; }
    });
    return { name, data, getRange: range, setFrozenRows() {}, appendRow(row) { data.push(row.slice()); },
      getLastRow() { let n = data.length; while (n > 0 && (!data[n - 1] || data[n - 1].join("") === "")) n--; return n; },
      getLastColumn() { let m = 0; for (const row of data) if (row && row.length > m) m = row.length; return m; } };
  }
  const props = Object.assign({ HUB_SCRIPT_URL: "https://hub.example/exec", BILLS_DIRECTORY_SECRET: SECRET }, extraProps);
  const posts = [];
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = sheet(n)), getSheets: () => Object.values(sheets) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) },
    MailApp: { sendEmail() {} },
    UrlFetchApp: { fetch(url, opt) {
      const raw = (opt && opt.payload) || "{}";
      const req = JSON.parse(raw);
      if (String(url).startsWith("https://hub.example/exec")) {
        if (req.action === "billsDirectory") return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true, users: DIRECTORY }) };
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify(TOKENS[req.token] || { ok: false }) };
      }
      posts.push({ url, raw, headers: (opt && opt.headers) || {}, method: opt && opt.method });
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true }) };
    } },
    Utilities: {
      DigestAlgorithm: { SHA_256: "SHA_256" }, Charset: { UTF_8: "UTF_8" },
      computeDigest: (alg, s) => Array.from(crypto.createHash("sha256").update(String(s)).digest()).map(b => (b > 127 ? b - 256 : b)),
      computeHmacSha256Signature: (text, key) => Array.from(crypto.createHmac("sha256", String(key)).update(String(text)).digest()).map(b => (b > 127 ? b - 256 : b)),
      formatDate: (d) => new Date(d).toISOString(),
      getUuid: () => "uuid-" + Math.random().toString(16).slice(2, 10)
    },
    ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => ({ timeBased: () => ({ everyHours: () => ({ create() {} }) }) }) },
    DriveApp: { getFolderById: () => ({ createFile: () => ({ getId: () => "d", getUrl: () => "https://drive.example/d" }) }) },
    console, JSON, Date, String, Number, Object, Array, Math, encodeURIComponent
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL("../bills/apps-script/Code.gs", import.meta.url), "utf8"), ctx);
  ctx.setupBillsSheet();
  if (workflows) for (const [ent, steps] of Object.entries(workflows)) sheets.Workflows.appendRow([ent, JSON.stringify(steps), "", "test"]);
  const raw = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  const call = (body, token = "tok_admin") => raw(Object.assign({ token }, body));
  return { ctx, sheets, props, posts, call };
}

const hmac = (text, key) => crypto.createHmac("sha256", key).update(text).digest("hex");
const botStep = (bot) => ({ WPR: [{ id: "s1", name: "Bot check", approvers: [bot], mode: "any" }, { id: "s2", name: "Final", approvers: ["u-fin"], mode: "any" }] });
function waitingBill(w, bot, id = "B-7001") {
  w.ctx.writeBill_({ id, entity: "WPR", storeClass: "Restaurant", vendorName: "Sample Vendor", amount: 10, status: "pending", stepIndex: 0,
    route: [{ id: "s1", key: "s1", name: "Bot check", label: "Bot check", approvers: [bot] }, { id: "s2", key: "s2", name: "Final", label: "Final", approvers: ["u-fin"] }], audit: [] });
  w.ctx.dispatchBots_(w.ctx.findBill_(id));
}

test("an Admin saves a bot webhook address and sender secret on the screen; the secret is never sent back", () => {
  const w = makeWorld();
  const sender = "sample-sender-secret-1";
  const r = w.call({ action: "saveBotWebhook", botId: "u-bot2", webhookUrl: "https://bot.example/hook", senderKey: sender });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.status, "webhook", "saving an address switches the bot to webhook delivery");
  assert.equal(r.hasSenderKey, true);
  assert.equal(w.props["BOT_WEBHOOK_u-bot2"], "https://bot.example/hook");
  assert.equal(w.props["BOT_SENDER_KEY_u-bot2"], sender);
  assert.equal(w.props["BOT_SECRET_u-bot2"], undefined, "the decision secret is not touched");
  const boot = w.call({ action: "bootstrap" });
  const text = JSON.stringify(boot);
  assert.ok(!text.includes(sender), "sender secret not returned");
  assert.ok(!text.includes("bot.example"), "webhook address not returned");
  const b = boot.directory.bots.find(x => x.id === "u-bot2");
  assert.equal(b.hasWebhook, true);
  assert.equal(b.status, "webhook");
  assert.ok(!boot.directory.issues.some(x => x.bot && x.approver === "u-bot2"));

  assert.equal(w.call({ action: "saveBotWebhook", botId: "u-bot2", webhookUrl: "http://insecure.example" }).ok, false);
  assert.equal(w.call({ action: "saveBotWebhook", botId: "u-bot2", webhookUrl: "https://other.example" }, "tok_fin").ok, false, "only Admins");
  assert.equal(w.call({ action: "saveBotWebhook", botId: "u-fin", webhookUrl: "https://other.example" }).ok, false, "only bots");
  assert.equal(w.call({ action: "bootstrap" }, "tok_fin").directory.bots, undefined);
});

test("a bot webhook post carries the Stripe-style X-Hub-Signature-256 and Bearer headers from the sender secret", () => {
  const w = makeWorld({}, botStep("u-bot2"));
  const sender = "sample-sender-secret-2";
  w.call({ action: "saveBotWebhook", botId: "u-bot2", webhookUrl: "https://bot.example/hook", senderKey: sender });
  w.props["BOT_SECRET_u-bot2"] = "sample-decision-secret";
  waitingBill(w, "u-bot2");
  assert.equal(w.posts.length, 1);
  const p = w.posts[0];
  assert.equal(p.url, "https://bot.example/hook");
  assert.equal(p.method, "post");
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(p.headers["X-Hub-Signature-256"] || "");
  assert.ok(m, "signature header format: " + p.headers["X-Hub-Signature-256"]);
  assert.equal(m[2], hmac(m[1] + "." + p.raw, sender));
  assert.ok(Math.abs(Number(m[1]) - Date.now() / 1000) < 120);
  assert.equal(p.headers["Authorization"], "Bearer " + sender);
  assert.equal(p.headers["X-Automation-Key"], sender);
  assert.equal(p.headers["X-B6-Signature"], undefined, "decision secret is not used for signing when a sender secret exists");
});

test("Evan Lorne reuses the older EVAN_WEBHOOK_URL and its HMAC secret when no bot webhook is saved", () => {
  const w = makeWorld({ EVAN_WEBHOOK_URL: "https://older-evan.example/hook", EVAN_WEBHOOK_SECRET: "sample-older-hmac" }, botStep("u-evan-bot"));
  w.sheets.BotHandoffs = w.sheets.BotHandoffs;
  const boot = w.call({ action: "bootstrap" });
  const evan = boot.directory.bots.find(x => x.id === "u-evan-bot");
  assert.equal(evan.status, "webhook");
  assert.equal(evan.usesLegacyEvanWebhook, true);
  assert.ok(!boot.directory.issues.some(x => x.approver === "u-evan-bot"), JSON.stringify(boot.directory.issues));
  const other = boot.directory.bots.find(x => x.id === "u-bot2");
  assert.equal(other.usesLegacyEvanWebhook, false);
  waitingBill(w, "u-evan-bot");
  assert.equal(w.posts.length, 1);
  assert.equal(w.posts[0].url, "https://older-evan.example/hook");
  assert.equal(w.posts[0].headers["X-B6-Signature"], hmac(w.posts[0].raw, "sample-older-hmac"));

  // Once an Admin saves Evan's own webhook and sender secret, those are used instead.
  const sender = "sample-sender-secret-3";
  w.call({ action: "saveBotWebhook", botId: "u-evan-bot", webhookUrl: "https://new-evan.example/hook", senderKey: sender });
  waitingBill(w, "u-evan-bot", "B-7002");
  const p = w.posts[1];
  assert.equal(p.url, "https://new-evan.example/hook");
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(p.headers["X-Hub-Signature-256"]);
  assert.equal(m[2], hmac(m[1] + "." + p.raw, sender));
});
