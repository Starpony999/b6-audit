// Runs bills/apps-script/Code.gs in a fake Apps Script world (in-memory Sheet, mail, webhooks, Hub auth).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";

const DEFAULT_HUB_TOKENS = {
  tok_chad:   { ok: true, user: { userId: "chad",   name: "Chad",   email: "chad.demo@example.com",   role: "admin", store: "ALL", admin: true,  active: true }, stores: ["WPR", "CPR", "WZ", "SPZ"] },
  tok_joel:   { ok: true, user: { userId: "joel",   name: "Joel",   email: "joel.demo@example.com",   role: "admin", store: "ALL", admin: true,  active: true }, stores: ["WPR", "CPR", "WZ", "SPZ"] },
  tok_josh:   { ok: true, user: { userId: "josh",   name: "Josh",   email: "josh.demo@example.com",   role: "gm",    store: "WPR", admin: false, active: true }, stores: ["WPR"] },
  tok_sam:    { ok: true, user: { userId: "sam",    name: "Sam",    email: "sam.demo@example.com",    role: "gm",    store: "CPR", admin: false, active: true }, stores: ["CPR"] },
  tok_trey:   { ok: true, user: { userId: "trey",   name: "Trey",   email: "trey.demo@example.com",   role: "gm",    store: "WZ",  admin: false, active: true }, stores: ["WZ"] },
  tok_carter: { ok: true, user: { userId: "carter", name: "Carter", email: "carter.demo@example.com", role: "gm",    store: "SPZ", admin: false, active: true }, stores: ["SPZ"] },
  tok_evan:   { ok: true, user: { userId: "evan",   name: "Evan",   email: "evan.demo@example.com",   role: "bookkeeper", store: "ALL", admin: false, active: true, extraPermissions: ["bills"] }, stores: ["WPR", "CPR", "WZ", "SPZ"] },
  tok_dm:     { ok: true, user: { userId: "dm_1",   name: "Jordan", email: "dm.demo@example.com",     role: "dm",    store: "ALL", admin: false, active: true, extraPermissions: ["bills"] }, stores: ["WPR", "CPR", "WZ", "SPZ"] },
  tok_wpr_gm: { ok: true, user: { userId: "hub_wpr_gm", name: "Taylor", email: "wprgm.demo@example.com", role: "gm", store: "WPR", admin: false, active: true }, stores: ["WPR"] },
  tok_cpr_gm: { ok: true, user: { userId: "hub_cpr_gm", name: "Morgan", email: "cprgm.demo@example.com", role: "gm", store: "CPR", admin: false, active: true }, stores: ["CPR"] },
  tok_zig_gm: { ok: true, user: { userId: "hub_zig_gm", name: "Casey",  email: "ziggm.demo@example.com", role: "gm", store: "WZ",  admin: false, active: true }, stores: ["WZ"] },
  tok_expired:{ ok: false, error: "Your session expired. Sign in again.", code: "session-expired" },
  tok_inactive:{ ok: true, user: { userId: "inactive_1", name: "Old User", email: "old.demo@example.com", role: "gm", store: "WPR", admin: false, active: false }, stores: ["WPR"] }
};

function makeWorld(props = {}, extraTokens = {}) {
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
      name, data,
      getRange: range, setFrozenRows() {},
      appendRow(row) { data.push(row.slice()); },
      getLastRow() { let n = data.length; while (n > 0 && (!data[n - 1] || data[n - 1].join("") === "")) n--; return n; },
      getLastColumn() { let m = 0; for (const row of data) if (row && row.length > m) m = row.length; return m; }
    };
  }
  const ss = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = sheet(n)) };
  const mails = [], fetches = [], hubCalls = [];
  const P = Object.assign({ HUB_SCRIPT_URL: "https://hub.example/exec" }, props);
  const tokens = Object.assign({}, DEFAULT_HUB_TOKENS, extraTokens);
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in P ? P[k] : null) }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: s => ({ text: s, setMimeType() { return this; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    MailApp: { sendEmail: m => mails.push(m) },
    UrlFetchApp: {
      fetch: (url, opt) => {
        if (url === P.HUB_SCRIPT_URL) {
          const req = JSON.parse((opt && opt.payload) || "{}");
          hubCalls.push(req);
          const resp = tokens[req.token] || { ok: false, error: "Sign in required.", code: "unauthorized" };
          return { getResponseCode: () => 200, getContentText: () => JSON.stringify(resp) };
        }
        fetches.push({ url, opt });
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true }) };
      }
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: "SHA_256" },
      Charset: { UTF_8: "UTF_8" },
      computeDigest: (alg, s) => Array.from(crypto.createHash("sha256").update(String(s)).digest()).map(b => (b > 127 ? b - 256 : b)),
      formatDate: (d, tz, f) => { const c = new Date(d.getTime() - 6 * 3600000); if (f === "H") return String(c.getUTCHours()); if (f === "u") { const w = c.getUTCDay(); return String(w === 0 ? 7 : w); } return c.toISOString(); },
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
  const rawCall = body => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  const rawGet = params => JSON.parse(ctx.doGet({ parameter: params }).text);
  const call = (body, token = "tok_chad") => rawCall(Object.assign({ token }, body));
  const get = (params, token = "tok_chad") => rawGet(Object.assign({ token }, params));
  return { ctx, sheets, mails, fetches, hubCalls, call, get, rawCall, rawGet };
}

const bill = (o = {}) => Object.assign({
  id: "B-2001", entity: "WPR", shortcut: "standard", vendorName: "Sample Linen Services LLC", vendorAddress: "100 Sample Industrial Dr, Sample City, MO 63000",
  invoiceNumber: "LS-1", invoiceDate: "2026-12-10", dueDate: "2026-12-24", amount: 100, storeClass: "Restaurant", submittedBy: "amber",
  attachment: { name: "invoice.pdf", type: "application/pdf" }, audit: []
}, o);

function submitted(w, b, user, token = "tok_chad") {
  const route = w.ctx.buildRoute_(b);
  const full = Object.assign({}, b, { route, stepIndex: 0, status: route[0].key === "gm" ? "pending_gm" : "pending_cfo", audit: [{ at: "2026-12-10T15:00:00Z", actor: user, action: "Submitted", comment: "" }] });
  return w.call({ action: "saveBill", bill: full }, token);
}

test("setupBillsSheet is idempotent and creates all required tabs without wiping existing data", () => {
  const w = makeWorld();
  for (const t of ["Bills", "Vendors", "Workflows", "AuditLog", "NotifyPrefs", "Users", "Settings"]) assert.ok(w.sheets[t], t);
  const users = w.sheets.Users.data.slice(1);
  assert.equal(users.length, 7);
  for (const u of users) { assert.equal(u[6], ""); assert.equal(u[8], ""); }
  // Insert real-looking data into Bills and Vendors, then re-run setupBillsSheet()
  submitted(w, bill(), "amber");
  w.ctx.importQboVendors([{ entity: "WPR", name: "Sample Utility Co", address: "10 Main St" }]);
  const res2 = w.ctx.setupBillsSheet();
  assert.equal(res2.ok, true);
  assert.equal(w.sheets.Users.data.length, 8, "running twice doesn't duplicate users");
  assert.equal(w.sheets.Bills.data.length, 2, "existing Bills row preserved");
  assert.equal(w.sheets.Vendors.data.length, 2, "existing Vendors row preserved");
  assert.equal(w.sheets.Workflows.data.length, 7, "existing Workflows rows preserved");
});

test("unauthenticated, invalid, expired, and inactive tokens are rejected everywhere except ping", () => {
  const w = makeWorld();
  // Ping remains open (no private data)
  assert.equal(w.rawGet({}).ok, true);
  assert.equal(w.rawGet({ action: "ping" }).ok, true);
  assert.equal(w.rawCall({ action: "ping" }).ok, true);

  // Missing token rejected on GET and POST
  for (const action of ["bootstrap", "workflows", "bookkeeperQueue", "me"]) {
    const g = w.rawGet({ action });
    assert.equal(g.ok, false, "GET " + action + " without token");
    assert.equal(g.error, "unauthorized");
    const p = w.rawCall({ action });
    assert.equal(p.ok, false, "POST " + action + " without token");
    assert.equal(p.error, "unauthorized");
  }
  assert.equal(w.rawCall({ action: "saveBill", bill: bill() }).error, "unauthorized");
  assert.equal(w.rawCall({ action: "saveWorkflow", entity: "WPR", workflow: { steps: [] } }).error, "unauthorized");
  assert.equal(w.rawCall({ action: "savePrefs", userId: "chad", prefs: {} }).error, "unauthorized");

  // Invalid, expired, and inactive tokens rejected
  assert.equal(w.call({ action: "bootstrap" }, "tok_bogus").error, "unauthorized");
  assert.equal(w.call({ action: "bootstrap" }, "tok_expired").error, "unauthorized");
  assert.equal(w.call({ action: "bootstrap" }, "tok_inactive").error, "unauthorized");
});

test("Hub session verification maps WPR GM, CPR GM, Ziggi's GM, Admin/DM/ALL, and Users override", () => {
  const w = makeWorld();
  const wpr = w.call({ action: "me" }, "tok_wpr_gm");
  assert.equal(wpr.ok, true);
  assert.deepEqual(Array.from(wpr.me.entities), ["WPR"]);
  assert.equal(wpr.me.role, "gm");

  const cpr = w.call({ action: "me" }, "tok_cpr_gm");
  assert.deepEqual(Array.from(cpr.me.entities), ["CPR"]);
  assert.equal(cpr.me.role, "gm");

  const zig = w.call({ action: "me" }, "tok_zig_gm");
  assert.deepEqual(Array.from(zig.me.entities), ["WZ", "ZFT"]);
  assert.equal(zig.me.role, "gm");

  const admin = w.call({ action: "me" }, "tok_chad");
  assert.deepEqual(Array.from(admin.me.entities), ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"]);
  assert.equal(admin.me.role, "cfo");
  assert.equal(admin.me.isAdmin, true);

  const dm = w.call({ action: "me" }, "tok_dm");
  assert.deepEqual(Array.from(dm.me.entities), ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"]);
  assert.equal(dm.me.role, "dm");

  // Bills Users tab entities override takes precedence
  w.sheets.Users.appendRow(["hub_wpr_gm", "Taylor", "Taylor (Multi GM)", "gm", "WPR", "", "wprgm.demo@example.com", false, "", false, false, true, "WPR,CPR"]);
  const overridden = w.call({ action: "me" }, "tok_wpr_gm");
  assert.deepEqual(Array.from(overridden.me.entities), ["WPR", "CPR"]);

  // Entity scoping enforced on bootstrap & saveBill
  submitted(w, bill({ id: "B-3001", entity: "WPR" }), "amber", "tok_chad");
  submitted(w, bill({ id: "B-3002", entity: "CPR" }), "amber", "tok_chad");
  const cprBoot = w.call({ action: "bootstrap" }, "tok_cpr_gm");
  assert.deepEqual(cprBoot.bills.map(b => b.id), ["B-3002"]);
  const forbiddenSave = w.call({ action: "saveBill", bill: bill({ id: "B-3003", entity: "WPR" }) }, "tok_cpr_gm");
  assert.equal(forbiddenSave.ok, false);
  assert.equal(forbiddenSave.error, "forbidden");
});

// ---------- who has Bills ----------
const hubPerson = (user, stores) => ({ ok: true, user: Object.assign({ userId: "p1", name: "Sample Person", email: "p1@example.com", role: "manager", store: "WPR", admin: false, active: true, extraPermissions: [], removedPermissions: [] }, user), stores });
const hubStores = levels => Object.keys(levels).map(code => ({ code, label: code + " store", role: levels[code] }));
const BILLS_CALLS = [
  { action: "me" }, { action: "bootstrap" }, { action: "workflows" }, { action: "bookkeeperQueue" },
  { action: "saveBill", bill: bill() }, { action: "saveWorkflow", entity: "WPR", workflow: { steps: [] } },
  { action: "savePrefs", userId: "p1", prefs: {} }
];

test("Bills refuses signed-in people who do not have Bills, on every action", () => {
  const people = {
    tok_team: hubPerson({ role: "team", storeRoles: { WPR: "team" } }, hubStores({ WPR: "team" })),
    tok_manager: hubPerson({ role: "manager", storeRoles: { WPR: "manager" } }, hubStores({ WPR: "manager" })),
    tok_manager_all: hubPerson({ role: "manager", store: "ALL" }, ["WPR", "CPR", "WZ", "SPZ"]),
    tok_gm_off: hubPerson({ role: "gm", storeRoles: { WPR: "gm" }, removedPermissions: ["bills"] }, hubStores({ WPR: "gm" })),
    tok_admin_off: hubPerson({ role: "admin", store: "ALL", admin: true, removedPermissions: ["bills"] }, ["WPR"])
  };
  const w = makeWorld({}, people);
  submitted(w, bill({ id: "B-4001" }), "amber", "tok_chad");
  const before = JSON.stringify([w.sheets.Bills.data, w.sheets.Workflows.data, w.sheets.NotifyPrefs.data]);
  for (const token of Object.keys(people)) {
    for (const body of BILLS_CALLS) {
      const res = w.call(body, token);
      assert.equal(res.ok, false, token + " " + body.action);
      assert.equal(res.error, "no-bills-access", token + " " + body.action);
      assert.equal("bills" in res, false);
    }
    for (const action of ["bootstrap", "workflows", "bookkeeperQueue", "me"]) {
      assert.equal(w.get({ action }, token).error, "no-bills-access", token + " GET " + action);
    }
  }
  assert.equal(JSON.stringify([w.sheets.Bills.data, w.sheets.Workflows.data, w.sheets.NotifyPrefs.data]), before, "nothing was written");
});

test("an active Bills Users tab row with role cfo or bookkeeper keeps Bills for a lower Hub role", () => {
  const w = makeWorld({}, {
    tok_row_cfo: hubPerson({ userId: "p_cfo", role: "manager", storeRoles: { WPR: "manager" } }, hubStores({ WPR: "manager" })),
    tok_row_books: hubPerson({ userId: "p_books", role: "team", storeRoles: { CPR: "team" } }, hubStores({ CPR: "team" })),
    tok_row_off: hubPerson({ userId: "p_off", role: "team", storeRoles: { WPR: "team" } }, hubStores({ WPR: "team" })),
    tok_row_removed: hubPerson({ userId: "p_removed", role: "team", storeRoles: { WPR: "team" }, removedPermissions: ["bills"] }, hubStores({ WPR: "team" })),
    tok_row_gm: hubPerson({ userId: "p_gm", role: "team", storeRoles: { WPR: "team" } }, hubStores({ WPR: "team" }))
  });
  const row = (id, role, active) => [id, "Sample", "Sample", role, "WPR", "", id + "@example.com", false, "", false, false, active, "WPR,CPR,ZIG,B6"];
  w.sheets.Users.appendRow(row("p_cfo", "CFO", true));
  w.sheets.Users.appendRow(row("p_books", "bookkeeper", true));
  w.sheets.Users.appendRow(row("p_off", "cfo", false));
  w.sheets.Users.appendRow(row("p_removed", "cfo", true));
  w.sheets.Users.appendRow(row("p_gm", "gm", true));
  const cfo = w.call({ action: "me" }, "tok_row_cfo");
  assert.equal(cfo.ok, true);
  assert.equal(cfo.me.role.toLowerCase(), "cfo");
  assert.deepEqual(Array.from(cfo.me.entities), ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"]);
  assert.equal(w.call({ action: "bootstrap" }, "tok_row_books").ok, true);
  assert.equal(w.call({ action: "bootstrap" }, "tok_row_off").error, "no-bills-access", "an inactive row gives nothing");
  assert.equal(w.call({ action: "bootstrap" }, "tok_row_removed").error, "no-bills-access", "Bills turned off in the main app stays off");
  assert.equal(w.call({ action: "bootstrap" }, "tok_row_gm").error, "no-bills-access", "a row with another role does not open Bills");
});

test("CFO, bookkeeper and owner have Bills by default, unless it is turned off", () => {
  const w = makeWorld({}, {
    tok_cfo: hubPerson({ role: "cfo", store: "ALL" }, ["WPR", "CPR", "WZ", "SPZ"]),
    tok_owner: hubPerson({ role: "Owner", store: "ALL" }, ["WPR", "CPR", "WZ", "SPZ"]),
    tok_cfo_off: hubPerson({ role: "cfo", store: "ALL", removedPermissions: ["bills"] }, ["WPR", "CPR", "WZ", "SPZ"]),
    tok_books_removed: hubPerson({ role: "bookkeeper", store: "ALL", removedPermissions: ["bills"] }, ["WPR", "CPR", "WZ", "SPZ"])
  });
  for (const token of ["tok_cfo", "tok_owner", "tok_evan"]) {
    const me = w.call({ action: "me" }, token);
    assert.equal(me.ok, true, token);
    assert.deepEqual(Array.from(me.me.entities), ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"], token);
  }
  assert.equal(w.call({ action: "bootstrap" }, "tok_cfo_off").error, "no-bills-access");
  assert.equal(w.call({ action: "bootstrap" }, "tok_books_removed").error, "no-bills-access");
});

test("turning Bills on for someone opens only the companies of their own stores", () => {
  const w = makeWorld({}, {
    tok_on: hubPerson({ role: "manager", storeRoles: { WPR: "manager" }, extraPermissions: ["bills"] }, hubStores({ WPR: "manager" })),
    tok_on_all: hubPerson({ role: "manager", store: "ALL", extraPermissions: ["bills"] }, ["WPR", "CPR", "WZ", "SPZ"])
  });
  submitted(w, bill({ id: "B-4001", entity: "WPR" }), "amber", "tok_chad");
  submitted(w, bill({ id: "B-4002", entity: "CPR" }), "amber", "tok_chad");
  const boot = w.call({ action: "bootstrap" }, "tok_on");
  assert.equal(boot.ok, true);
  assert.deepEqual(boot.bills.map(b => b.id), ["B-4001"]);
  assert.deepEqual(w.call({ action: "me" }, "tok_on_all").me.entities, ["WPR", "CPR", "WZ", "SPZ", "ZFT"], "B6 Management Group is not a store");
});

test("Senior Management at one store does not carry Bills to a store where they are Team", () => {
  const w = makeWorld({}, {
    tok_mixed: hubPerson({ role: "gm", store: "WPR,CPR", storeRoles: { WPR: "gm", CPR: "team" } }, hubStores({ WPR: "gm", CPR: "team" })),
    tok_senior_all: hubPerson({ role: "gm", store: "ALL", storeRoles: { WPR: "gm", CPR: "gm", WZ: "gm", SPZ: "gm" } }, hubStores({ WPR: "gm", CPR: "gm", WZ: "gm", SPZ: "gm" }))
  });
  assert.deepEqual(w.call({ action: "me" }, "tok_mixed").me.entities, ["WPR"]);
  assert.equal(w.call({ action: "saveBill", bill: bill({ entity: "CPR" }) }, "tok_mixed").error, "forbidden");
  assert.deepEqual(w.call({ action: "me" }, "tok_senior_all").me.entities, ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"]);
});

test("new bills get a number no company is using, and a number cannot replace another company's bill", () => {
  const w = makeWorld();
  submitted(w, bill({ id: "B-5007", entity: "CPR" }), "amber", "tok_chad");
  const boot = w.call({ action: "bootstrap" }, "tok_wpr_gm");
  assert.deepEqual(boot.bills, []);
  assert.equal(boot.nextBillNumber, 5008);
  assert.equal(w.call({ action: "saveBill", bill: bill({ id: "B-5007", entity: "WPR" }) }, "tok_wpr_gm").error, "forbidden");
  assert.equal(w.ctx.findBill_("B-5007").entity, "CPR");
});

test("backend routing matches the app: owner payee skips GM, B6 goes straight to CFO", () => {
  const w = makeWorld();
  assert.deepEqual(Array.from(w.ctx.buildRoute_(bill()), s => s.key), ["gm", "cfo"]);
  assert.deepEqual(Array.from(w.ctx.buildRoute_(bill({ vendorName: "Abbey Brenneman" })), s => s.key), ["cfo"]);
  assert.deepEqual(Array.from(w.ctx.buildRoute_(bill({ entity: "CPR", vendorName: "Chad Brenneman" })), s => s.key), ["cfo"]);
  assert.deepEqual(Array.from(w.ctx.buildRoute_(bill({ entity: "B6" })), s => s.key), ["cfo"]);
  assert.deepEqual(Array.from(w.ctx.legacyStoreGmPeople_("SPZ", ["661 Salt Lick (SPZ)"])), ["carter"]);
});

test("approval links use the public app address", () => {
  const w = makeWorld();
  assert.equal(w.ctx.approvalLink_("B-2001"), "https://app.b6management.com/bills/#approve/B-2001");
});

test("submitting emails/texts the next approver based on their saved preferences", () => {
  const w = makeWorld({ SMS_PROVIDER_URL: "https://sms.example/send" });
  const users = w.sheets.Users.data;
  const josh = users.find(r => r[0] === "josh");
  josh[6] = "josh.demo@example.com"; josh[7] = true; josh[8] = "555-0100"; josh[9] = true;
  const r = submitted(w, bill(), "amber");
  assert.equal(r.ok, true);
  assert.equal(w.mails.length, 1);
  assert.equal(w.mails[0].to, "josh.demo@example.com");
  assert.match(w.mails[0].body, /#approve\/B-2001/);
  assert.equal(w.fetches.length, 1, "SMS sent through provider");
  assert.deepEqual(Array.from(r.notified[0].channels), ["email", "sms"]);
});

test("final approval posts Evan's packet to the webhook including employee_name on reimbursements", () => {
  const w = makeWorld({ EVAN_WEBHOOK_URL: "https://evan.example/hook", EVAN_WEBHOOK_SECRET: "s3cret" });
  submitted(w, bill(), "amber");
  let b = w.ctx.findBill_("B-2001");
  b = Object.assign({}, b, { status: "pending_cfo", stepIndex: 1 });
  w.call({ action: "saveBill", bill: b });
  assert.equal(w.fetches.length, 0);
  b = Object.assign({}, b, { status: "ready_to_pay" });
  w.call({ action: "saveBill", bill: b });
  assert.equal(w.fetches.length, 1);
  assert.equal(w.fetches[0].url, "https://evan.example/hook");
  assert.ok(w.fetches[0].opt.headers["X-B6-Signature"]);
  const body = JSON.parse(w.fetches[0].opt.payload);
  assert.equal(body.event, "bill.final_approved");
  for (const f of ["entity", "store_class", "vendor_name", "employee_name", "vendor_address", "invoice_number", "invoice_date", "due_date", "amount", "shortcut_type", "suggested_account", "memo", "payment_status", "payment_details", "approval_audit_trail", "w9_verification", "invoice_file", "w9_file"]) assert.ok(f in body.bill, f);
  assert.equal(body.bill.employee_name, "");

  // Reimbursement emits employee_name in Evan's payload
  const reimb = bill({ id: "B-2010", entity: "WPR", shortcut: "reimbursement", vendorName: "Josh Juengel", employeeName: "Josh Juengel", status: "ready_to_pay" });
  w.call({ action: "saveBill", bill: reimb });
  const q = w.call({ action: "bookkeeperQueue" });
  assert.equal(q.queue.length, 2);
  const reimbPacket = q.queue.find(x => x.bill_id === "B-2010");
  assert.equal(reimbPacket.employee_name, "Josh Juengel");
  assert.equal(reimbPacket.vendor_name, "Josh Juengel");
});

test("backend blocks a W-9 name mismatch or incomplete W-9, and auto-marks w9OnFile=true when verified", () => {
  const w = makeWorld();
  // Seed Sampletown PTO on Vendors tab with w9OnFile = false
  w.ctx.importQboVendors([{ id: "v_wpr_sampletown_pto", entity: "WPR", name: "Sampletown PTO", address: "10 School Ln", w9OnFile: false, eligible1099: true }]);

  const bad = bill({ shortcut: "cifn", vendorName: "Example Youth Soccer Club", w9: { file: { name: "w9.pdf" }, line1: "Example Youth Soccer Association", checks: { line1: true, classification: true, address: true, tin: true, signed: true } } });
  const r = submitted(w, bad, "josh");
  assert.equal(r.ok, false);
  assert.ok(r.errors.some(e => /doesn't match/.test(e)));

  const incomplete = bill({ id: "B-2002", shortcut: "cifn", vendorName: "Sampletown PTO", w9: { file: { name: "w9.pdf" }, line1: "Sampletown PTO", checks: { line1: true } } });
  assert.equal(submitted(w, incomplete, "josh").ok, false);

  // Verified W-9 passes AND auto-marks Vendors.w9OnFile = true (+ w9VerifiedAt & w9VerifiedBy)
  const good = bill({ id: "B-2003", shortcut: "cifn", vendorName: "Sampletown PTO", w9: { file: { name: "w9.pdf" }, line1: "Sampletown PTO", checks: { line1: true, classification: true, address: true, tin: true, signed: true } } });
  const okRes = submitted(w, good, "josh", "tok_josh");
  assert.equal(okRes.ok, true);
  assert.equal(okRes.w9MarkedOnFile, true);
  assert.equal(okRes.bill.vendorW9OnFile, true);

  const boot = w.call({ action: "bootstrap" }, "tok_chad");
  const pto = boot.vendors.find(v => v.name === "Sampletown PTO");
  assert.equal(pto.w9OnFile, true);
  assert.ok(pto.w9VerifiedAt);
  assert.equal(pto.w9VerifiedBy, "josh");

  // Future CIFN event for Sampletown PTO now succeeds WITHOUT uploading another W-9!
  const futureEvent = bill({ id: "B-2004", shortcut: "cifn", vendorName: "Sampletown PTO" });
  const futureRes = submitted(w, futureEvent, "josh", "tok_josh");
  assert.equal(futureRes.ok, true);
});

test("verifyW9Document hook exists for future OCR and reports manual review", () => {
  const w = makeWorld();
  assert.equal(typeof w.ctx.verifyW9Document, "function");
  assert.equal(w.ctx.verifyW9Document(null, "Sample").status, "manual");
});

test("weekday 9 AM CT digest only goes out Mon–Fri at 9 and only when something waits", () => {
  const w = makeWorld();
  const chad = w.sheets.Users.data.find(r => r[0] === "chad");
  chad[6] = "chad.demo@example.com"; chad[7] = true;
  submitted(w, bill({ status: "pending_cfo" }), "amber");
  // pending GM, so nothing waits on Chad yet
  w.ctx.sendWeekdayDigest();
  assert.equal(w.mails.length, 0);
});

test("notification preferences save to NotifyPrefs and mirror to Users tab", () => {
  const w = makeWorld();
  const r = w.call({ action: "savePrefs", userId: "sam", prefs: { email: "sam.demo@example.com", emailOn: false, phone: "555-0103", smsOn: true, digest: true } }, "tok_sam");
  assert.equal(r.ok, true);
  const boot = w.call({ action: "bootstrap" }, "tok_sam");
  assert.equal(boot.prefs.sam.smsOn, true);
  assert.equal(boot.prefs.sam.phone, "555-0103");
  assert.equal(w.sheets.NotifyPrefs.data.length, 2);
});

test("QuickBooks vendor import keeps W-9 flags and stores mailing addresses", () => {
  const w = makeWorld();
  w.ctx.importQboVendors([{ entity: "ZIG", name: "Sample Linen Services LLC", address: "100 Sample Industrial Dr, Sample City, MO 63000", w9OnFile: true }]);
  w.ctx.importQboVendors([{ entity: "ZIG", name: "Sample Linen Services, LLC", address: "100 Sample Industrial Dr, Sample City, MO 63000", w9OnFile: "" }]);
  const v = w.call({ action: "bootstrap" }).vendors;
  assert.equal(v.length, 3, "one copy per Ziggi's company");
  assert.equal(v[0].w9OnFile, true);
  assert.match(v[0].address, /Sample Industrial Dr/);
});

// ---------- approval workflows tab ----------
test("setupBillsSheet creates the Workflows tab with the default per-company workflows", () => {
  const w = makeWorld();
  assert.ok(w.sheets.Workflows, "Workflows tab");
  assert.deepEqual(Array.from(w.sheets.Workflows.data[0]), ["entity", "steps", "updatedAt", "updatedBy"]);
  const wf = w.ctx.getWorkflows();
  assert.deepEqual(Array.from(wf.WPR.steps, s => s.name), ["GM Approval", "CFO Approval"]);
  assert.deepEqual(Array.from(wf.WZ.steps[0].approvers), ["trey"], "WZ");
  assert.deepEqual(Array.from(wf.SPZ.steps[0].approvers), ["carter"], "SPZ");
  assert.deepEqual(Array.from(wf.ZFT.steps[0].approvers), ["trey", "carter"], "defaults name people, not the old store_gm setting");
  assert.deepEqual(Array.from(wf.B6.steps, s => s.id), ["cfo"]);
  w.ctx.setupBillsSheet();
  assert.equal(w.sheets.Workflows.data.length, 7, "running twice doesn't duplicate rows");
  assert.deepEqual(Object.keys(w.call({ action: "bootstrap" }).workflows), ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"]);
});

test("saveWorkflow stores a custom workflow; backend routing for bills without a snapshot follows it", () => {
  const w = makeWorld();
  const steps = [
    { id: "evan", name: "Bookkeeper Check", approvers: ["evan"], mode: "any" },
    { id: "gm", name: "GM Approval", approvers: ["josh"], mode: "any", skipVendors: ["Abbey Brenneman", "Chad Brenneman"], skipIfSubmitterIsApprover: true },
    { id: "cfo", name: "CFO Approval", approvers: ["chad", "joel"], mode: "all" }
  ];
  const r = w.call({ action: "saveWorkflow", entity: "WPR", workflow: { steps } }, "tok_chad");
  assert.equal(r.ok, true);
  assert.equal(w.sheets.Workflows.data.length, 7, "updates the WPR row in place");
  assert.deepEqual(Array.from(w.ctx.getWorkflows().WPR.steps, s => s.name), ["Bookkeeper Check", "GM Approval", "CFO Approval"]);
  assert.deepEqual(Array.from(w.ctx.buildRoute_(bill()), s => s.id), ["evan", "gm", "cfo"]);
  assert.deepEqual(Array.from(w.ctx.buildRoute_(bill({ entity: "CPR" })), s => s.id), ["gm", "cfo"], "other companies unchanged");
  const snap = bill({ status: "pending_gm", stepIndex: 0, route: [{ key: "gm", label: "GM Approval", approvers: ["josh"] }, { key: "cfo", label: "CFO Approval", approvers: ["chad", "joel"] }] });
  assert.equal(w.ctx.currentStep_(snap).id, "gm");
  const custom = bill({ status: "pending", stepIndex: 0, route: steps });
  assert.equal(w.ctx.canApprove_(custom, "evan"), true);
  const allStep = bill({ status: "pending_cfo", stepIndex: 2, route: steps, stepApprovals: ["chad"] });
  assert.equal(w.ctx.canApprove_(allStep, "chad"), false);
  assert.deepEqual(Array.from(w.ctx.nextApprovers_(allStep)), ["joel"]);
});

test("saveWorkflow rejects invalid workflows and non-admin actors", () => {
  const w = makeWorld();
  assert.equal(w.call({ action: "saveWorkflow", entity: "WPR", workflow: { steps: [] } }, "tok_chad").ok, false);
  assert.equal(w.call({ action: "saveWorkflow", entity: "WPR", workflow: { steps: [{ id: "x", name: "", approvers: ["josh"] }] } }, "tok_chad").ok, false);
  assert.equal(w.call({ action: "saveWorkflow", entity: "WPR", workflow: { steps: [{ id: "x", name: "X", approvers: [] }] } }, "tok_joel").ok, false);
  assert.equal(w.call({ action: "saveWorkflow", entity: "WPR", workflow: { steps: [{ id: "x", name: "X", approvers: ["josh"] }] } }, "tok_josh").ok, false);
  assert.equal(w.call({ action: "saveWorkflow", entity: "NOPE", workflow: { steps: [{ id: "x", name: "X", approvers: ["josh"] }] } }, "tok_chad").ok, false);
  assert.deepEqual(Array.from(w.ctx.getWorkflows().WPR.steps, s => s.id), ["gm", "cfo"]);
});

test("public bills/ repo folder contains zero SSNs, EINs, or real personal email addresses", () => {
  const billsDir = path.resolve(new URL("../bills", import.meta.url).pathname);
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  const files = walk(billsDir);
  assert.ok(files.length > 0);
  const ssnRe = /\b\d{3}-\d{2}-\d{4}\b/;
  const einRe = /\b\d{2}-\d{7}\b/;
  const realEmailRe = /[A-Za-z0-9._%+-]+@(?!example\.com\b|b6\.invalid\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  for (const f of files) {
    const txt = fs.readFileSync(f, "utf8");
    assert.equal(ssnRe.test(txt), false, "SSN pattern in " + f);
    assert.equal(einRe.test(txt), false, "EIN pattern in " + f);
    const emails = txt.match(realEmailRe) || [];
    assert.deepEqual(emails, [], "Non-example email in " + f + ": " + emails.join(", "));
  }
});
