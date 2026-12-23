// Bills approval workflows use the live user list from the main app: approver choices, bots, old-id migration, and flags.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";
import * as E from "../bills/js/engine.js";
import { createHarness } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";

const SECRET = "directory-secret-for-tests-only-1234";
const hubUser = (u) => Object.assign({ name: "Sample", role: "manager", store: "ALL", admin: false, storeRoles: {}, extraPermissions: [], removedPermissions: [], active: true, bot: false }, u);
const DIRECTORY = [
  hubUser({ userId: "u-admin", name: "Sample Admin", role: "admin", admin: true }),
  hubUser({ userId: "u-fin", name: "Sample Finance Lead", role: "manager", extraPermissions: ["bills"] }),
  hubUser({ userId: "u-wpr", name: "Sample Wentzville Lead", role: "gm", store: "WPR", storeRoles: { WPR: "gm" } }),
  hubUser({ userId: "u-bot", name: "Sample Approval Bot", role: "team", extraPermissions: ["bills"], bot: true }),
  hubUser({ userId: "u-gone", name: "Sample Former Lead", role: "manager", extraPermissions: ["bills"], active: false }),
  hubUser({ userId: "u-nobills", name: "Sample Team Member", role: "team", store: "WPR", storeRoles: { WPR: "team" } })
];
const TOKENS = {
  tok_admin: { ok: true, user: hubUser({ userId: "u-admin", name: "Sample Admin", role: "admin", admin: true, email: "admin@example.com" }), stores: ["WPR", "CPR", "WZ", "SPZ"] },
  tok_fin: { ok: true, user: hubUser({ userId: "u-fin", name: "Sample Finance Lead", email: "fin@example.com", extraPermissions: ["bills"] }), stores: ["WPR", "CPR", "WZ", "SPZ"] },
  tok_wpr: { ok: true, user: hubUser({ userId: "u-wpr", name: "Sample Wentzville Lead", role: "gm", store: "WPR", storeRoles: { WPR: "gm" }, email: "wpr@example.com" }), stores: ["WPR"] }
};

function makeWorld(opts = {}) {
  const sheets = {};
  function sheet(name) {
    const data = [];
    const range = (r, c, nr, nc) => ({
      setValues(v) { for (let i = 0; i < nr; i++) { data[r - 1 + i] = data[r - 1 + i] || []; for (let j = 0; j < nc; j++) data[r - 1 + i][c - 1 + j] = v[i][j]; } return this; },
      setFontWeight() { return this; },
      getValues() { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push((data[r - 1 + i] || [])[c - 1 + j] ?? ""); out.push(row); } return out; },
      clearContent() { for (let i = 0; i < nr; i++) if (data[r - 1 + i]) for (let j = 0; j < nc; j++) data[r - 1 + i][c - 1 + j] = ""; return this; }
    });
    return {
      name, data, getRange: range, setFrozenRows() {},
      appendRow(row) { data.push(row.slice()); },
      getLastRow() { let n = data.length; while (n > 0 && (!data[n - 1] || data[n - 1].join("") === "")) n--; return n; },
      getLastColumn() { let m = 0; for (const row of data) if (row && row.length > m) m = row.length; return m; }
    };
  }
  const props = Object.assign({ HUB_SCRIPT_URL: "https://hub.example/exec" }, opts.secret === false ? {} : { BILLS_DIRECTORY_SECRET: SECRET });
  const posts = [];
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = sheet(n)), getSheets: () => Object.values(sheets) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) },
    MailApp: { sendEmail() {} },
    UrlFetchApp: {
      fetch(url, opt) {
        const req = JSON.parse((opt && opt.payload) || "{}");
        if (String(url).startsWith("https://hub.example/exec")) {
          if (req.action === "billsDirectory") {
            const ok = req.secret === SECRET;
            return { getResponseCode: () => 200, getContentText: () => JSON.stringify(ok ? { ok: true, users: opts.directory || DIRECTORY } : { ok: false, error: "forbidden" }) };
          }
          return { getResponseCode: () => 200, getContentText: () => JSON.stringify(TOKENS[req.token] || { ok: false }) };
        }
        posts.push({ url, req });
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true }) };
      }
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: "SHA_256" }, Charset: { UTF_8: "UTF_8" },
      computeDigest: (alg, s) => Array.from(crypto.createHash("sha256").update(String(s)).digest()).map(b => (b > 127 ? b - 256 : b)),
      formatDate: (d) => new Date(d.getTime() - 6 * 3600000).toISOString(),
      getUuid: () => "uuid-" + Math.random().toString(16).slice(2, 10),
      computeHmacSha256Signature: () => [1, 2, 3]
    },
    ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => ({ timeBased: () => ({ everyHours: () => ({ create() {} }) }) }) },
    DriveApp: { getFolderById: () => ({ createFile: () => ({ getId: () => "drive1", getUrl: () => "https://drive.example/drive1" }) }) },
    console, JSON, Date, String, Number, Object, Array, Math, encodeURIComponent
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL("../bills/apps-script/Code.gs", import.meta.url), "utf8"), ctx);
  ctx.setupBillsSheet();
  if (opts.workflows) for (const [ent, steps] of Object.entries(opts.workflows)) sheets.Workflows.appendRow([ent, JSON.stringify(steps), "", "test"]);
  const raw = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  const call = (body, token = "tok_admin") => raw(Object.assign({ token }, body));
  return { ctx, sheets, props, posts, call, raw };
}

test("bootstrap sends the live people from the main app, with no emails or phones", () => {
  const w = makeWorld();
  const b = w.call({ action: "bootstrap" });
  assert.equal(b.ok, true);
  assert.equal(b.directory.available, true);
  const ids = b.directory.people.map(p => p.id).sort();
  assert.deepEqual(Array.from(ids), ["u-admin", "u-bot", "u-fin", "u-gone", "u-nobills", "u-wpr"]);
  const text = JSON.stringify(b.directory);
  assert.doesNotMatch(text, /@example\.com|email|phone/i);
  const bot = b.directory.people.find(p => p.id === "u-bot");
  assert.equal(bot.bot, true);
  assert.equal(bot.hasBills, true, "a bot with Bills turned on can be picked");
  assert.equal(b.directory.people.find(p => p.id === "u-nobills").hasBills, false);
  assert.ok(Array.isArray(b.directory.bots), "Admin sees bot delivery settings");
  const fin = w.call({ action: "bootstrap" }, "tok_fin");
  assert.equal(fin.directory.bots, undefined, "non-admins don't get bot settings");
});

test("old built-in ids map onto live users by the Bills Users tab id, and saved workflows are migrated on read", () => {
  const w = makeWorld({ workflows: { WPR: [
    { id: "gm", name: "GM Approval", approvers: ["u-wpr"], mode: "any" },
    { id: "cfo", name: "CFO Approval", approvers: ["chad", "joel"], mode: "any" }
  ] } });
  // Seeded Users tab rows use the old ids (chad, joel, ...), and live ids differ.
  const b = w.call({ action: "bootstrap" });
  // No live user is named like the old ids, so chad/joel stay unmatched and are flagged.
  const cfoStep = b.workflows.WPR.steps[1];
  assert.deepEqual(Array.from(cfoStep.approvers), ["chad", "joel"]);
  assert.ok(b.directory.issues.some(x => x.entity === "WPR" && x.step === 1 && /could not be matched/.test(x.message)));
});

test("old ids match a live user by name when exactly one current user matches", () => {
  const dir = DIRECTORY.concat([hubUser({ userId: "u-new-chad", name: "Chad Sample", role: "admin", admin: true })]);
  const w = makeWorld({ directory: dir, workflows: { B6: [{ id: "cfo", name: "Final review", approvers: ["chad"], mode: "any" }] } });
  const b = w.call({ action: "bootstrap" });
  assert.deepEqual(Array.from(b.workflows.B6.steps[0].approvers), ["u-new-chad"]);
  assert.equal(b.directory.aliases.chad, "u-new-chad");
});

test("saving a workflow stores live ids and accepts bots; deactivated approvers are flagged", () => {
  const w = makeWorld();
  const r = w.call({ action: "saveWorkflow", entity: "WPR", workflow: { steps: [{ id: "s1", name: "Money check", approvers: ["u-bot", "u-fin"], mode: "all" }] } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(Array.from(r.workflow.steps[0].approvers), ["u-bot", "u-fin"]);
  const cfo = w.call({ action: "saveWorkflow", entity: "WPR", workflow: { steps: [{ id: "s1", name: "X", approvers: ["u-fin"] }] } }, "tok_fin");
  assert.equal(cfo.ok, false, "Admin-only rule stays");
  w.call({ action: "saveWorkflow", entity: "CPR", workflow: { steps: [{ id: "s1", name: "Review", approvers: ["u-gone"] }] } });
  const b = w.call({ action: "bootstrap" });
  assert.ok(b.directory.issues.some(x => x.entity === "CPR" && /is deactivated/.test(x.message)), JSON.stringify(b.directory.issues));
});

test("a bot with no delivery method is flagged, and bills waiting on it are logged as not delivered", () => {
  const w = makeWorld();
  w.call({ action: "saveWorkflow", entity: "WPR", workflow: { steps: [{ id: "s1", name: "Bot check", approvers: ["u-bot"], mode: "any" }] } });
  let b = w.call({ action: "bootstrap" });
  assert.ok(b.directory.issues.some(x => x.bot && /no delivery method configured/.test(x.message)));
  assert.equal(b.directory.bots.find(x => x.id === "u-bot").status, "none");

  const bill = { id: "B-9001", entity: "WPR", status: "pending", stepIndex: 0, submittedBy: "u-fin", vendorName: "Sample Vendor", amount: 10,
    route: [{ id: "s1", name: "Bot check", approvers: ["u-bot"], mode: "any" }], audit: [] };
  const saved = w.call({ action: "saveBill", bill }, "tok_fin");
  assert.equal(saved.ok, true, JSON.stringify(saved));
  const audit = w.sheets.AuditLog.data.map(r => r.join(" ")).join("\n");
  assert.match(audit, /no delivery method configured/);

  const set = w.call({ action: "saveBotHandoff", botId: "u-bot", delivery: "queue" });
  assert.equal(set.ok, true, JSON.stringify(set));
  assert.equal(set.status, "queue-missing-secret", "queue without a secret is shown as not ready");
  assert.equal(w.call({ action: "saveBotHandoff", botId: "u-bot", delivery: "queue" }, "tok_fin").ok, false, "only Admins change bot delivery");
});

test("a bot approves through its queue with its own secret", () => {
  const w = makeWorld();
  w.call({ action: "saveBotHandoff", botId: "u-bot", delivery: "queue" });
  w.props["BOT_SECRET_u-bot"] = "bot-secret-for-tests";
  const bill = { id: "B-9002", entity: "WPR", status: "pending", stepIndex: 0, submittedBy: "u-fin", vendorName: "Sample Vendor", amount: 10,
    route: [{ id: "s1", name: "Bot check", approvers: ["u-bot"], mode: "any" }, { id: "s2", name: "Final check", approvers: ["u-fin"], mode: "any" }], audit: [] };
  assert.equal(w.call({ action: "saveBill", bill }, "tok_fin").ok, true);
  assert.equal(w.raw({ action: "botQueue", botId: "u-bot", botSecret: "wrong" }).ok, false);
  const q = w.raw({ action: "botQueue", botId: "u-bot", botSecret: "bot-secret-for-tests" });
  assert.equal(q.ok, true, JSON.stringify(q));
  assert.deepEqual(Array.from(q.bills, x => x.id || x.bill_id), ["B-9002"]);
  const d = w.raw({ action: "botDecision", botId: "u-bot", botSecret: "bot-secret-for-tests", billId: "B-9002", decision: "approve" });
  assert.equal(d.ok, true, JSON.stringify(d));
  const after = w.ctx.findBill_("B-9002");
  assert.equal(after.stepIndex, 1);
  assert.equal(after.status, "pending");
});

test("engine: live directory drives approver choices, names, and marking paid", () => {
  E.setLiveDirectory({
    people: [
      { id: "u-fin", name: "Sample Finance Lead", entities: ["WPR", "CPR", "ZIG", "B6"], active: true, hasBills: true },
      { id: "u-bot", name: "Sample Approval Bot", entities: ["WPR", "CPR", "ZIG", "B6"], active: true, hasBills: true, bot: true },
      { id: "u-gone", name: "Sample Former Lead", entities: ["WPR"], active: false, hasBills: true }
    ],
    aliases: { chad: "u-fin" }, storeGms: {}
  });
  try {
    assert.deepEqual(E.approverChoices("WPR"), ["u-bot", "u-fin"]);
    assert.equal(E.approverName("u-bot"), "Sample Approval Bot (bot)");
    assert.equal(E.approverName("chad"), "Sample Finance Lead", "old id shows the current name");
    assert.match(E.personProblem("u-gone"), /deactivated/);
    const bill = { id: "B-1", entity: "WPR", status: "ready_to_pay", submittedBy: "u-gone", route: [{ id: "a", name: "Anything", approvers: ["u-fin"] }] };
    assert.equal(E.canMarkPaid(bill, "u-fin", { id: "u-fin" }), true);
    assert.equal(E.canMarkPaid(bill, "u-gone", { id: "u-gone" }), false);
    assert.equal(E.canMarkPaid(bill, "x", { id: "x", hubAdmin: true }), true);
    assert.equal(E.canApprove({ id: "B-2", entity: "WPR", status: "pending", stepIndex: 0, route: [{ id: "a", name: "A", approvers: ["chad"] }] }, "u-fin"), true, "old route id matches live user");
  } finally {
    E.setLiveDirectory(null);
  }
});

test("main app: directory needs the shared secret, bots can be added by an Admin and cannot sign in", () => {
  const h = createHarness();
  const boot = h.call({ action: "bootstrapAdmin", name: "Admin", email: "admin@example.com", password: "sample-password-1", passwordConfirm: "sample-password-1", bootstrapSecret: "setup-phrase-for-tests-only" });
  const admin = boot.token ? boot : h.call({ action: "login", email: "admin@example.com", password: "sample-password-1" });
  assert.ok(admin.token, JSON.stringify(boot));
  assert.equal(h.call({ action: "billsDirectory", secret: "nope" }).ok, false, "no secret configured");
  h.props.BILLS_DIRECTORY_SECRET = SECRET;
  assert.equal(h.call({ action: "billsDirectory", secret: "wrong-secret-wrong-secret-wrong" }).ok, false);
  const bot = h.call({ action: "addUser", token: admin.token, name: "Sample Approval Bot", bot: true });
  assert.equal(bot.ok, true, JSON.stringify(bot));
  assert.equal(bot.user.bot, true);
  assert.equal(bot.invite_sent, false);
  const dir = h.call({ action: "billsDirectory", secret: SECRET });
  assert.equal(dir.ok, true, JSON.stringify(dir));
  const row = dir.users.find(u => u.userId === bot.user.userId);
  assert.equal(row.bot, true);
  assert.ok(row.extraPermissions.includes("bills"));
  assert.doesNotMatch(JSON.stringify(dir), /password/i); // emails and profile mobiles go to the Bills backend only, behind the shared secret
  const listed = h.call({ action: "listUsers", token: admin.token }).users.find(u => u.userId === bot.user.userId);
  assert.equal(listed.bot, true);
});

test("old store_gm steps are converted to the people they resolved to, in saved workflows and bill snapshots", () => {
  const dir = DIRECTORY.concat([
    hubUser({ userId: "u-trey", name: "Trey Sample", role: "gm", store: "WZ", storeRoles: { WZ: "gm" } }),
    hubUser({ userId: "u-carter", name: "Carter Sample", role: "gm", store: "SPZ", storeRoles: { SPZ: "gm" } }),
    hubUser({ userId: "u-josh", name: "Josh Sample", role: "gm", store: "WPR", storeRoles: { WPR: "gm" } })
  ]);
  const w = makeWorld({ directory: dir, workflows: {
    ZIG: [{ id: "gm", name: "GM Approval", approvers: ["store_gm"], mode: "any" }, { id: "cfo", name: "CFO Approval", approvers: ["u-fin"], mode: "any" }],
    WPR: [{ id: "gm", name: "GM Approval", approvers: ["store_gm"], mode: "any" }, { id: "cfo", name: "CFO Approval", approvers: ["u-fin"], mode: "any" }]
  } });
  const b = w.call({ action: "bootstrap" });
  assert.deepEqual(Array.from(b.workflows.WZ.steps[0].approvers), ["u-trey"]);
  assert.deepEqual(Array.from(b.workflows.SPZ.steps[0].approvers), ["u-carter"]);
  assert.deepEqual(Array.from(b.workflows.ZFT.steps[0].approvers), ["u-trey", "u-carter"]);
  assert.equal(b.workflows.ZIG, undefined);
  assert.deepEqual(Array.from(b.workflows.WPR.steps[0].approvers), ["u-josh"]);
  assert.doesNotMatch(JSON.stringify(b.workflows), /store_gm/);
  assert.doesNotMatch(JSON.stringify(b.directory), /store_gm|storeGms/);
  // An in-flight Ziggi's bill whose snapshot still says store_gm routes to that store's old GM.
  const bill = { id: "B-9100", entity: "ZIG", storeClass: "661 Salt Lick (SPZ)", status: "pending_gm", stepIndex: 0, submittedBy: "u-fin",
    route: [{ key: "gm", label: "GM Approval", approvers: ["store_gm"] }, { key: "cfo", label: "CFO Approval", approvers: ["u-fin"] }] };
  assert.deepEqual(Array.from(w.ctx.billRoute_(bill)[0].approvers), ["u-carter"]);
  assert.equal(w.ctx.canApprove_(bill, "u-carter"), true);
  assert.equal(w.ctx.canApprove_(bill, "u-trey"), false);
});

test("saving a workflow refuses the old store_gm setting as an approver", () => {
  const w = makeWorld();
  const r = w.call({ action: "saveWorkflow", entity: "WPR", workflow: { steps: [{ id: "s", name: "Step", approvers: ["store_gm"] }] } });
  assert.equal(r.ok, false);
});
