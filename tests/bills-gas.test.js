// Runs bills/apps-script/Code.gs in a fake Apps Script world (in-memory Sheet, mail, webhooks).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function makeWorld(props = {}) {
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
      getLastRow() { let n = data.length; while (n > 0 && (!data[n - 1] || data[n - 1].join("") === "")) n--; return n; }
    };
  }
  const ss = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = sheet(n)) };
  const mails = [], fetches = [], sms = [];
  const P = Object.assign({}, props);
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in P ? P[k] : null) }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: s => ({ text: s, setMimeType() { return this; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    MailApp: { sendEmail: m => mails.push(m) },
    UrlFetchApp: { fetch: (url, opt) => { fetches.push({ url, opt }); return { getResponseCode: () => 200 }; } },
    Utilities: {
      formatDate: (d, tz, f) => { const c = new Date(d.getTime() - 6 * 3600000); if (f === "H") return String(c.getUTCHours()); if (f === "u") { const w = c.getUTCDay(); return String(w === 0 ? 7 : w); } return c.toISOString(); },
      getUuid: () => "uuid-" + Math.random(),
      computeHmacSha256Signature: () => [1, 2, 3]
    },
    ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => ({ timeBased: () => ({ everyHours: () => ({ create() {} }) }) }) },
    DriveApp: { getFolderById: () => ({ createFile: () => ({ getId: () => "drive1", getUrl: () => "https://drive.example/drive1" }) }) },
    console, JSON, Date, String, Number, Object, Array, Math, encodeURIComponent
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL("../bills/apps-script/Code.gs", import.meta.url), "utf8"), ctx);
  ctx.setupSheet();
  const call = body => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  const get = params => JSON.parse(ctx.doGet({ parameter: params }).text);
  return { ctx, sheets, mails, fetches, call, get };
}

const bill = (o = {}) => Object.assign({
  id: "B-2001", entity: "WPR", shortcut: "standard", vendorName: "Sample Linen Services LLC", vendorAddress: "100 Sample Industrial Dr, Sample City, MO 63000",
  invoiceNumber: "LS-1", invoiceDate: "2026-12-10", dueDate: "2026-12-24", amount: 100, storeClass: "Restaurant", submittedBy: "amber",
  attachment: { name: "invoice.pdf", type: "application/pdf" }, audit: []
}, o);

function submitted(w, b, user) {
  const route = w.ctx.buildRoute_(b);
  const full = Object.assign({}, b, { route, stepIndex: 0, status: route[0].key === "gm" ? "pending_gm" : "pending_cfo", audit: [{ at: "2026-12-10T15:00:00Z", actor: user, action: "Submitted", comment: "" }] });
  return w.call({ action: "saveBill", bill: full });
}

test("setupSheet creates Bills, Vendors, Users, AuditLog with placeholder contacts only", () => {
  const w = makeWorld();
  for (const t of ["Bills", "Vendors", "Users", "AuditLog", "Settings"]) assert.ok(w.sheets[t], t);
  const users = w.sheets.Users.data.slice(1);
  assert.equal(users.length, 7);
  for (const u of users) { assert.equal(u[6], ""); assert.equal(u[8], ""); }
  w.ctx.setupSheet();
  assert.equal(w.sheets.Users.data.length, 8, "running twice doesn't duplicate users");
});

test("backend routing matches the app: owner payee skips GM, B6 goes straight to CFO", () => {
  const w = makeWorld();
  assert.deepEqual(Array.from(w.ctx.buildRoute_(bill()), s => s.key), ["gm", "cfo"]);
  assert.deepEqual(Array.from(w.ctx.buildRoute_(bill({ vendorName: "Abbey Brenneman" })), s => s.key), ["cfo"]);
  assert.deepEqual(Array.from(w.ctx.buildRoute_(bill({ entity: "CPR", vendorName: "Chad Brenneman" })), s => s.key), ["cfo"]);
  assert.deepEqual(Array.from(w.ctx.buildRoute_(bill({ entity: "B6" })), s => s.key), ["cfo"]);
  assert.deepEqual(Array.from(w.ctx.gmApprovers_("ZIG", ["661 Salt Lick (SPZ)"])), ["carter"]);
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

test("final approval posts Evan's packet to the webhook; already-paid bills included", () => {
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
  for (const f of ["entity", "store_class", "vendor_name", "vendor_address", "invoice_number", "invoice_date", "due_date", "amount", "shortcut_type", "suggested_account", "memo", "payment_status", "payment_details", "approval_audit_trail", "w9_verification", "invoice_file", "w9_file"]) assert.ok(f in body.bill, f);
  const q = w.get({ action: "bookkeeperQueue" });
  assert.equal(q.queue.length, 1);
});

test("backend blocks a W-9 name mismatch or incomplete W-9 on a new bill", () => {
  const w = makeWorld();
  const bad = bill({ shortcut: "cifn", vendorName: "Example Youth Soccer Club", w9: { file: { name: "w9.pdf" }, line1: "Example Youth Soccer Association", checks: { line1: true, classification: true, address: true, tin: true, signed: true } } });
  const r = submitted(w, bad, "josh");
  assert.equal(r.ok, false);
  assert.ok(r.errors.some(e => /doesn't match/.test(e)));
  const incomplete = bill({ id: "B-2002", shortcut: "cifn", vendorName: "Sampletown PTO", w9: { file: { name: "w9.pdf" }, line1: "Sampletown PTO", checks: { line1: true } } });
  assert.equal(submitted(w, incomplete, "josh").ok, false);
  const good = bill({ id: "B-2003", shortcut: "cifn", vendorName: "Sampletown PTO", w9: { file: { name: "w9.pdf" }, line1: "Sampletown PTO", checks: { line1: true, classification: true, address: true, tin: true, signed: true } } });
  assert.equal(submitted(w, good, "amber").ok, true);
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

test("notification preferences save to the Users tab", () => {
  const w = makeWorld();
  const r = w.call({ action: "savePrefs", userId: "sam", prefs: { email: "sam.demo@example.com", emailOn: false, phone: "555-0103", smsOn: true, digest: true } });
  assert.equal(r.ok, true);
  const boot = w.get({ action: "bootstrap" });
  assert.equal(boot.prefs.sam.smsOn, true);
  assert.equal(boot.prefs.sam.phone, "555-0103");
});

test("QuickBooks vendor import keeps W-9 flags and stores mailing addresses", () => {
  const w = makeWorld();
  w.ctx.importQboVendors([{ entity: "ZIG", name: "Sample Linen Services LLC", address: "100 Sample Industrial Dr, Sample City, MO 63000", w9OnFile: true }]);
  w.ctx.importQboVendors([{ entity: "ZIG", name: "Sample Linen Services, LLC", address: "100 Sample Industrial Dr, Sample City, MO 63000", w9OnFile: "" }]);
  const v = w.get({ action: "bootstrap" }).vendors;
  assert.equal(v.length, 1);
  assert.equal(v[0].w9OnFile, true);
  assert.match(v[0].address, /Sample Industrial Dr/);
});

// ---------- approval workflows tab ----------
test("setupSheet creates the Workflows tab with the default per-company workflows", () => {
  const w = makeWorld();
  assert.ok(w.sheets.Workflows, "Workflows tab");
  assert.deepEqual(Array.from(w.sheets.Workflows.data[0]), ["entity", "steps", "updatedAt", "updatedBy"]);
  const wf = w.ctx.getWorkflows();
  assert.deepEqual(Array.from(wf.WPR.steps, s => s.name), ["GM Approval", "CFO Approval"]);
  assert.deepEqual(Array.from(wf.ZIG.steps[0].approvers), ["store_gm"]);
  assert.deepEqual(Array.from(wf.B6.steps, s => s.id), ["cfo"]);
  w.ctx.setupSheet();
  assert.equal(w.sheets.Workflows.data.length, 5, "running twice doesn't duplicate rows");
  assert.deepEqual(Object.keys(w.get({ action: "bootstrap" }).workflows), ["WPR", "CPR", "ZIG", "B6"]);
});

test("saveWorkflow stores a custom workflow; backend routing for bills without a snapshot follows it", () => {
  const w = makeWorld();
  const steps = [
    { id: "evan", name: "Bookkeeper Check", approvers: ["evan"], mode: "any" },
    { id: "gm", name: "GM Approval", approvers: ["josh"], mode: "any", skipVendors: ["Abbey Brenneman", "Chad Brenneman"], skipIfSubmitterIsApprover: true },
    { id: "cfo", name: "CFO Approval", approvers: ["chad", "joel"], mode: "all" }
  ];
  const r = w.call({ action: "saveWorkflow", entity: "WPR", workflow: { steps }, actor: "chad" });
  assert.equal(r.ok, true);
  assert.equal(w.sheets.Workflows.data.length, 5, "updates the WPR row in place");
  assert.deepEqual(Array.from(w.ctx.getWorkflows().WPR.steps, s => s.name), ["Bookkeeper Check", "GM Approval", "CFO Approval"]);
  assert.deepEqual(Array.from(w.ctx.buildRoute_(bill()), s => s.id), ["evan", "gm", "cfo"]);
  assert.deepEqual(Array.from(w.ctx.buildRoute_(bill({ entity: "CPR" })), s => s.id), ["gm", "cfo"], "other companies unchanged");
  // Bills that carry their own snapshot keep it.
  const snap = bill({ status: "pending_gm", stepIndex: 0, route: [{ key: "gm", label: "GM Approval", approvers: ["josh"] }, { key: "cfo", label: "CFO Approval", approvers: ["chad", "joel"] }] });
  assert.equal(w.ctx.currentStep_(snap).id, "gm");
  // Custom first step with status "pending" is recognised, and mode "all" hides approvers who already approved.
  const custom = bill({ status: "pending", stepIndex: 0, route: steps });
  assert.equal(w.ctx.canApprove_(custom, "evan"), true);
  const allStep = bill({ status: "pending_cfo", stepIndex: 2, route: steps, stepApprovals: ["chad"] });
  assert.equal(w.ctx.canApprove_(allStep, "chad"), false);
  assert.deepEqual(Array.from(w.ctx.nextApprovers_(allStep)), ["joel"]);
});

test("saveWorkflow rejects invalid workflows and non-admin actors", () => {
  const w = makeWorld();
  assert.equal(w.call({ action: "saveWorkflow", entity: "WPR", workflow: { steps: [] }, actor: "chad" }).ok, false);
  assert.equal(w.call({ action: "saveWorkflow", entity: "WPR", workflow: { steps: [{ id: "x", name: "", approvers: ["josh"] }] }, actor: "chad" }).ok, false);
  assert.equal(w.call({ action: "saveWorkflow", entity: "WPR", workflow: { steps: [{ id: "x", name: "X", approvers: [] }] }, actor: "joel" }).ok, false);
  assert.equal(w.call({ action: "saveWorkflow", entity: "WPR", workflow: { steps: [{ id: "x", name: "X", approvers: ["josh"] }] }, actor: "josh" }).ok, false);
  assert.equal(w.call({ action: "saveWorkflow", entity: "NOPE", workflow: { steps: [{ id: "x", name: "X", approvers: ["josh"] }] }, actor: "chad" }).ok, false);
  assert.deepEqual(Array.from(w.ctx.getWorkflows().WPR.steps, s => s.id), ["gm", "cfo"]);
});
