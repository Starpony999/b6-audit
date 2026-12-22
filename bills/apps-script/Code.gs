/**
 * B6 Bill Approval & Reimbursement – private backend (Google Apps Script).
 *
 * This file is safe to keep in the public repo: it contains NO secrets. Everything private
 * (Sheet id, Drive folder id, Evan's webhook URL + secret, SMS provider keys) lives in
 * Apps Script → Project Settings → Script Properties:
 *   BILLS_SHEET_ID        – the private "B6 Bills" Google Sheet
 *   BILLS_DRIVE_FOLDER_ID – private Drive folder for invoices, receipts, W-9s, check photos
 *   APP_BASE_URL          – https://app.b6management.com/bills/
 *   EVAN_WEBHOOK_URL      – where final-approved bill packets are posted for Evan
 *   EVAN_WEBHOOK_SECRET   – shared secret sent as X-B6-Signature (HMAC-SHA256 of the body)
 *   SMS_PROVIDER_URL      – optional SMS gateway endpoint (blank = SMS skipped, logged only)
 *   SMS_PROVIDER_AUTH     – optional Authorization header value for the SMS gateway
 *   QBO_VENDOR_SYNC       – "on" once a QuickBooks vendor export/sync writes the Vendors tab
 *
 * Setup: create the Sheet, paste this file into a new Apps Script project bound to it (or set
 * BILLS_SHEET_ID), run setupSheet(), fill in the Users tab (real emails/phones stay in the
 * private Sheet, never in the repo), run installTriggers(), then Deploy → Web app
 * (Execute as: Me, Access: Anyone) and paste the /exec URL into bills/js/config.js.
 *
 * QuickBooks: bills are NOT pushed to QuickBooks by this app. On final approval the packet goes
 * to Evan's queue/webhook; Evan enters it in QBO. Vendor names + mailing addresses + W-9 flags
 * come from the Vendors tab, which is refreshed from a QuickBooks vendor export.
 */

var TABS = {
  Bills: ["id", "entity", "shortcut", "status", "stepIndex", "route", "submittedBy", "submittedAt", "vendorName", "vendorAddress",
    "vendorW9OnFile", "storeClass", "splits", "splitMode", "invoiceNumber", "invoiceDate", "dueDate", "eventDate", "serviceDate",
    "amount", "account", "memo", "employeeName", "reimbursementType", "reimbursementMethod", "alreadyPaid", "paymentChoice",
    "payment", "intercompany", "attachment", "w9", "finalApprovedAt", "audit", "updatedAt", "data"],
  Vendors: ["id", "entity", "name", "address", "w9OnFile", "eligible1099", "account", "employee", "qboId", "updatedAt"],
  Users: ["id", "name", "label", "role", "entity", "classes", "email", "emailOn", "phone", "smsOn", "digest", "active", "entities"],
  AuditLog: ["at", "billId", "actor", "action", "comment"],
  Settings: ["key", "value"],
  // One row per company: steps is the JSON array of approval steps
  //   { id, name, approvers: [userId | "store_gm"], mode: "any"|"all", skipVendors: [names], skipIfSubmitterIsApprover }
  Workflows: ["entity", "steps", "updatedAt", "updatedBy"]
};

var ENTITIES = {
  WPR: { name: "Wentzville Pizza Ranch", legal: "B6 Ranch Prime, LLC" },
  CPR: { name: "Cottleville Pizza Ranch", legal: "B6 Ranch Cottleville, LLC" },
  ZIG: { name: "Ziggi's Coffee", legal: "JACK of Diamonds Java, LLC" },
  B6: { name: "B6 Management Group", legal: "B6 Management Group, LLC" }
};

function props_() { return PropertiesService.getScriptProperties(); }
function ss_() {
  var id = props_().getProperty("BILLS_SHEET_ID");
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}
function appBase_() { return props_().getProperty("APP_BASE_URL") || "https://app.b6management.com/bills/"; }
function approvalLink_(id) { return appBase_().replace(/#.*$/, "") + "#approve/" + encodeURIComponent(id); }

function setupSheet() {
  var ss = ss_();
  Object.keys(TABS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, TABS[name].length).setValues([TABS[name]]).setFontWeight("bold");
      sh.setFrozenRows(1);
    }
  });
  var users = ss.getSheetByName("Users");
  if (users.getLastRow() < 2) {
    // Placeholder contacts only. Replace with real emails/phones in the PRIVATE Sheet.
    var rows = [
      ["chad", "Chad", "Chad (CFO)", "cfo", "", "", "", false, "", false, true, true, "WPR,CPR,ZIG,B6"],
      ["joel", "Joel", "Joel (CFO)", "cfo", "", "", "", false, "", false, true, true, "WPR,CPR,ZIG,B6"],
      ["josh", "Josh", "Josh (WPR GM)", "gm", "WPR", "Restaurant,Fun Zone", "", false, "", false, false, true, "WPR"],
      ["sam", "Sam", "Sam (CPR GM)", "gm", "CPR", "", "", false, "", false, false, true, "CPR"],
      ["trey", "Trey", "Trey (Ziggi's WZ GM)", "gm", "ZIG", "100 Wilmer Meadows (WZ),ZFT (Food Truck)", "", false, "", false, false, true, "ZIG"],
      ["carter", "Carter", "Carter (Ziggi's SPZ GM)", "gm", "ZIG", "661 Salt Lick (SPZ),ZFT (Food Truck)", "", false, "", false, false, true, "ZIG"],
      ["evan", "Evan", "Evan (Bookkeeper)", "bookkeeper", "", "", "", false, "", false, true, true, "WPR,CPR,ZIG,B6"]
    ];
    users.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }
  // Seed the default approval workflows (GM → CFO; B6 straight to CFO) once.
  var wf = ss.getSheetByName("Workflows");
  if (wf && wf.getLastRow() < 2) {
    var defaults = defaultWorkflows_();
    Object.keys(defaults).forEach(function (ent) { wf.appendRow([ent, JSON.stringify(defaults[ent].steps), new Date().toISOString(), "setup"]); });
  }
}

function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "sendWeekdayDigest") ScriptApp.deleteTrigger(t);
  });
  // Runs hourly; sendWeekdayDigest only sends at 9 AM Central on Mon–Fri.
  ScriptApp.newTrigger("sendWeekdayDigest").timeBased().everyHours(1).create();
}

// ---------- sheet helpers ----------
function readTable_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  var values = sh.getRange(1, 1, sh.getLastRow(), TABS[name].length).getValues();
  var head = values[0];
  return values.slice(1).filter(function (r) { return String(r[0]) !== ""; }).map(function (r) {
    var o = {};
    head.forEach(function (h, i) { o[h] = r[i]; });
    return o;
  });
}
function json_(s, fallback) { try { return s ? JSON.parse(s) : fallback; } catch (e) { return fallback; } }
function billFromRow_(r) {
  var b = json_(r.data, null);
  if (b) return b;
  return r;
}
function writeBill_(bill) {
  var sh = ss_().getSheetByName("Bills");
  var ids = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  var idx = ids.indexOf(String(bill.id));
  var row = TABS.Bills.map(function (h) {
    if (h === "data") return JSON.stringify(bill);
    if (h === "updatedAt") return new Date().toISOString();
    var v = bill[h];
    if (v && typeof v === "object") return JSON.stringify(v);
    return v === undefined || v === null ? "" : v;
  });
  if (idx >= 0) sh.getRange(idx + 2, 1, 1, row.length).setValues([row]);
  else sh.appendRow(row);
}
function logAudit_(billId, actor, action, comment) {
  ss_().getSheetByName("AuditLog").appendRow([new Date().toISOString(), billId, actor, action, comment || ""]);
}
function users_() {
  var out = {};
  readTable_("Users").forEach(function (u) {
    out[u.id] = { id: u.id, name: u.name, label: u.label, role: u.role, email: String(u.email || ""), emailOn: truthy_(u.emailOn),
      phone: String(u.phone || ""), smsOn: truthy_(u.smsOn), digest: truthy_(u.digest), active: u.active === "" ? true : truthy_(u.active),
      entity: u.entity || "", entities: String(u.entities || "").split(",").map(function (x) { return x.trim(); }).filter(String) };
  });
  return out;
}
function truthy_(v) { return v === true || String(v).toLowerCase() === "true" || String(v).toLowerCase() === "yes"; }

function allBills_() { return readTable_("Bills").map(billFromRow_); }
function findBill_(id) { var all = allBills_(); for (var i = 0; i < all.length; i++) if (String(all[i].id) === String(id)) return all[i]; return null; }

// ---------- approval workflows (mirrors bills/js/engine.js) ----------
var STORE_GM_ = "store_gm";
function defaultWorkflows_() {
  var gm = function (approvers, skip) {
    return { id: "gm", name: "GM Approval", approvers: approvers, mode: "any", skipVendors: skip || [], skipIfSubmitterIsApprover: true };
  };
  var cfo = function () { return { id: "cfo", name: "CFO Approval", approvers: ["chad", "joel"], mode: "any", skipVendors: [], skipIfSubmitterIsApprover: false }; };
  return {
    WPR: { steps: [gm(["josh"], ["Abbey Brenneman", "Chad Brenneman"]), cfo()] },
    CPR: { steps: [gm(["sam"], ["Abbey Brenneman", "Chad Brenneman"]), cfo()] },
    ZIG: { steps: [gm([STORE_GM_]), cfo()] },
    B6: { steps: [cfo()] }
  };
}
function normalizeStep_(s, i) {
  s = s || {};
  var list = function (v) { return (Array.isArray(v) ? v : String(v || "").split(",")).map(function (x) { return String(x).trim(); }).filter(function (x, k, arr) { return x && arr.indexOf(x) === k; }); };
  return {
    id: String(s.id || s.key || ("step" + (i + 1))),
    name: String(s.name != null ? s.name : s.label != null ? s.label : "").trim(),
    approvers: list(s.approvers),
    mode: s.mode === "all" ? "all" : "any",
    skipVendors: list(s.skipVendors),
    skipIfSubmitterIsApprover: s.skipIfSubmitterIsApprover === undefined || s.skipIfSubmitterIsApprover === null || s.skipIfSubmitterIsApprover === "" ? false : truthy_(s.skipIfSubmitterIsApprover)
  };
}
function validateWorkflow_(wf) {
  var errors = [];
  var steps = wf && wf.steps ? wf.steps : [];
  if (!steps.length) errors.push("A workflow needs at least one approval step.");
  steps.forEach(function (s, i) {
    if (!String(s.name || "").trim()) errors.push("Step " + (i + 1) + " needs a name.");
    if (!s.approvers || !s.approvers.length) errors.push("Step " + (i + 1) + " needs at least one approver.");
  });
  return { ok: errors.length === 0, errors: errors };
}
/** Per-company workflows from the Workflows tab, falling back to the defaults for missing/invalid rows. */
function getWorkflows() {
  var out = defaultWorkflows_();
  var sh = ss_().getSheetByName("Workflows");
  if (!sh || sh.getLastRow() < 2) return out;
  var values = sh.getRange(2, 1, sh.getLastRow() - 1, TABS.Workflows.length).getValues();
  values.forEach(function (r) {
    var ent = String(r[0] || "").trim().toUpperCase();
    if (!out[ent]) return;
    var steps = json_(r[1], null);
    if (!steps) return;
    var wf = { steps: (Array.isArray(steps) ? steps : steps.steps || []).map(normalizeStep_) };
    if (validateWorkflow_(wf).ok) out[ent] = wf;
  });
  return out;
}
/** Save one company's workflow (Admin / CFO only). Returns { ok, errors? , workflows? }. */
function saveWorkflow(entity, workflow, actor) {
  entity = String(entity || "").trim().toUpperCase();
  if (!ENTITIES[entity]) return { ok: false, errors: ["Unknown company."] };
  var users = users_();
  if (actor && (!users[actor] || users[actor].role !== "cfo")) return { ok: false, errors: ["Only an Admin (CFO) can change approval workflows."] };
  var raw = Array.isArray(workflow) ? workflow : (workflow && workflow.steps) || [];
  var wf = { steps: raw.map(normalizeStep_) };
  var v = validateWorkflow_(wf);
  if (!v.ok) return { ok: false, errors: v.errors };
  var ss = ss_();
  var sh = ss.getSheetByName("Workflows") || ss.insertSheet("Workflows");
  if (sh.getLastRow() === 0) { sh.getRange(1, 1, 1, TABS.Workflows.length).setValues([TABS.Workflows]).setFontWeight("bold"); sh.setFrozenRows(1); }
  var row = [entity, JSON.stringify(wf.steps), new Date().toISOString(), actor || ""];
  var ids = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]).trim().toUpperCase(); }) : [];
  var idx = ids.indexOf(entity);
  if (idx >= 0) sh.getRange(idx + 2, 1, 1, row.length).setValues([row]);
  else sh.appendRow(row);
  logAudit_("", actor || "system", "Saved " + entity + " approval workflow", wf.steps.map(function (s) { return s.name; }).join(" → "));
  return { ok: true, workflows: getWorkflows() };
}

// ---------- routing (mirrors bills/js/engine.js) ----------
function normName_(s) {
  var t = String(s || "").toLowerCase().replace(/&/g, " and ").replace(/[.'\u2019]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  var w = t.split(" ").filter(String);
  if (w[0] === "the") w.shift();
  var suf = ["llc", "inc", "incorporated", "corp", "corporation", "co", "company", "ltd", "limited", "lp", "llp", "pllc", "pc"];
  while (w.length > 1 && suf.indexOf(w[w.length - 1]) >= 0) w.pop();
  return w.join(" ");
}
function hasSplitLines_(b) {
  return !!(b.splits && b.splits.filter(function (s) { return s && s.storeClass; }).length >= 2);
}
function splitSummary_(b) {
  var t = Math.round((Number(b.amount) || 0) * 100) / 100;
  return (b.splits || []).filter(function (s) { return s && s.storeClass; }).map(function (s) {
    var pct = s.pct != null ? Number(s.pct) : (b.splitMode === "percent" && s.value !== "" && s.value != null ? Number(s.value) : (t > 0 ? Math.round((Number(s.amount) || 0) * 10000 / t) / 100 : null));
    return s.storeClass + (pct == null ? "" : " " + pct + "%") + " ($" + Number(s.amount || 0).toFixed(2) + ")";
  }).join(" / ");
}
function billClasses_(b) {
  if ((b.shortcut === "split" || hasSplitLines_(b)) && b.splits && b.splits.length) return b.splits.map(function (s) { return s.storeClass; }).filter(String);
  return b.storeClass ? [b.storeClass] : [];
}
function gmApprovers_(entity, classes) {
  if (entity === "WPR") return ["josh"];
  if (entity === "CPR") return ["sam"];
  if (entity === "ZIG") {
    var out = [];
    (classes || []).forEach(function (c) {
      var g = c.indexOf("(WZ)") >= 0 ? ["trey"] : c.indexOf("(SPZ)") >= 0 ? ["carter"] : ["trey", "carter"];
      g.forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); });
    });
    return out.length ? out : ["trey", "carter"];
  }
  return [];
}
var normPayee_ = function (s) { return String(s || "").trim().toLowerCase().replace(/\s+/g, " "); };
function uniq_(arr) { return arr.filter(function (x, i) { return arr.indexOf(x) === i; }); }
function isPending_(b) { return !!b && (b.status === "pending" || b.status === "pending_gm" || b.status === "pending_cfo"); }
// Resolve a company's workflow into the steps for one bill (Store GM, skip rules). Used only when a
// bill has no stored route snapshot; bills normally carry the steps captured at submission.
function buildRoute_(b, workflows) {
  var wfs = workflows || getWorkflows();
  var wf = (wfs[b.entity] && wfs[b.entity].steps && wfs[b.entity].steps.length) ? wfs[b.entity] : defaultWorkflows_()[b.entity];
  var steps = wf.steps.map(normalizeStep_);
  var last = steps.length - 1;
  var kept = [];
  steps.forEach(function (s, i) {
    var approvers = uniq_(s.approvers.reduce(function (acc, a) { return acc.concat(a === STORE_GM_ ? gmApprovers_(b.entity, billClasses_(b)) : [a]); }, []));
    var step = { id: s.id, key: s.id, name: s.name, label: s.name, approvers: approvers, mode: s.mode };
    if (i !== last && b.vendorName && s.skipVendors.some(function (v) { return normPayee_(v) === normPayee_(b.vendorName); })) return;
    if (i !== last && s.skipIfSubmitterIsApprover && b.submittedBy && approvers.length && approvers.every(function (a) { return a === b.submittedBy; })) return;
    kept.push(step);
  });
  if (!kept.length) {
    var s = steps[last];
    kept.push({ id: s.id, key: s.id, name: s.name, label: s.name, approvers: uniq_(s.approvers.reduce(function (acc, a) { return acc.concat(a === STORE_GM_ ? gmApprovers_(b.entity, billClasses_(b)) : [a]); }, [])), mode: s.mode });
  }
  return kept;
}
function billRoute_(b) {
  if (b.route && b.route.length) {
    return b.route.map(function (s, i) {
      return { id: s.id || s.key || ("step" + (i + 1)), key: s.key || s.id, name: s.name || s.label || "Approval", label: s.label || s.name || "Approval",
        approvers: (s.approvers || []).slice(), mode: s.mode === "all" ? "all" : "any" };
    });
  }
  return buildRoute_(b);
}
function currentStep_(b) {
  if (!isPending_(b)) return null;
  return billRoute_(b)[b.stepIndex || 0] || null;
}
function isFinalStep_(b) { return (b.stepIndex || 0) === billRoute_(b).length - 1; }
function waitingOn_(b) {
  var s = currentStep_(b);
  if (!s) return [];
  var list = s.approvers.slice();
  if (isFinalStep_(b) && b.submittedBy && list.indexOf(b.submittedBy) >= 0 && list.some(function (a) { return a !== b.submittedBy; })) {
    list = list.filter(function (a) { return a !== b.submittedBy; });
  }
  if (s.mode === "all") { var done = b.stepApprovals || []; list = list.filter(function (a) { return done.indexOf(a) < 0; }); }
  return list;
}
function canApprove_(b, uid) {
  var s = currentStep_(b);
  if (!s || s.approvers.indexOf(uid) < 0) return false;
  if (isFinalStep_(b) && b.submittedBy === uid && s.approvers.some(function (a) { return a !== uid; })) return false;
  if (s.mode === "all" && (b.stepApprovals || []).indexOf(uid) >= 0) return false;
  return true;
}
function nextApprovers_(b) {
  return waitingOn_(b);
}

// ---------- W-9 ----------
function verifyW9Document(fileBlob, enteredName) {
  // Hook for future automated W-9 verification (PDF text extraction / OCR).
  // Should return: { line1, line2, checks: { line1, classification, address, tin, signed }, nameMatch, source }
  // For now it returns "manual": the submitter confirms the 5 IRS items and the name match in the app,
  // and the approver sees that confirmation on the approval screen.
  return { status: "manual", message: "Automatic W-9 reading isn't set up yet – the 5-point check and name match were confirmed in the app.", enteredName: enteredName || "" };
}
function w9Checks_(b) {
  var errs = [];
  var vendor = null;
  readTable_("Vendors").forEach(function (v) { if (v.entity === b.entity && normName_(v.name) === normName_(b.vendorName)) vendor = v; });
  var onFile = (vendor && truthy_(vendor.w9OnFile)) || b.vendorW9OnFile;
  var hasFile = !!(b.w9 && b.w9.file);
  var required = hasFile || (!onFile && (b.shortcut === "cifn" || (b.shortcut === "repairs" && (!vendor || truthy_(vendor.eligible1099))) || (b.newVendor && b.newVendor1099)));
  if (required && !hasFile && !onFile) errs.push("Attach the W-9 for this payee.");
  if (hasFile) {
    var v1 = normName_(b.vendorName), names = [b.w9.line1, b.w9.line2].map(normName_).filter(String);
    if (names.indexOf(v1) < 0) errs.push("The name entered doesn't match the W-9.");
    var c = b.w9.checks || {};
    ["line1", "classification", "address", "tin", "signed"].forEach(function (k) { if (!c[k]) errs.push("W-9 incomplete: " + k); });
  }
  return errs;
}

// ---------- files ----------
function saveFile_(billId, kind, file) {
  if (!file || !file.dataUrl || String(file.dataUrl).indexOf("data:") !== 0) return file || null;
  var folderId = props_().getProperty("BILLS_DRIVE_FOLDER_ID");
  if (!folderId) return { name: file.name, type: file.type };
  var parts = String(file.dataUrl).split(",");
  var mime = (parts[0].match(/data:([^;]+)/) || [])[1] || file.type || "application/octet-stream";
  var blob = Utilities.newBlob(Utilities.base64Decode(parts[1]), mime, billId + "-" + kind + "-" + file.name);
  var f = DriveApp.getFolderById(folderId).createFile(blob);
  return { name: file.name, type: mime, driveId: f.getId(), url: f.getUrl() };
}

// ---------- notifications ----------
function channelsFor_(u) {
  var out = [];
  if (u && u.emailOn && u.email) out.push("email");
  if (u && u.smsOn && u.phone) out.push("sms");
  return out;
}
function sendSms_(phone, text) {
  var url = props_().getProperty("SMS_PROVIDER_URL");
  if (!url) { console.log("SMS skipped (no SMS_PROVIDER_URL): " + phone); return false; }
  var headers = {};
  var auth = props_().getProperty("SMS_PROVIDER_AUTH");
  if (auth) headers.Authorization = auth;
  UrlFetchApp.fetch(url, { method: "post", contentType: "application/json", headers: headers, payload: JSON.stringify({ to: phone, body: text }), muteHttpExceptions: true });
  return true;
}
function notifyApprovers_(bill) {
  var users = users_();
  var step = currentStep_(bill);
  if (!step) return [];
  var link = approvalLink_(bill.id);
  var sent = [];
  nextApprovers_(bill).forEach(function (uid) {
    var u = users[uid];
    var ch = channelsFor_(u);
    var subject = "[B6 Bills] " + step.label + " needed: " + bill.vendorName + " $" + Number(bill.amount).toFixed(2) + " (" + (ENTITIES[bill.entity] || {}).name + ")";
    var body = step.label + " needed\n\n" + bill.vendorName + " – $" + Number(bill.amount).toFixed(2) + "\n" + (ENTITIES[bill.entity] || {}).name +
      (bill.storeClass ? " · " + bill.storeClass : "") + "\n\nReview, approve or reject here:\n" + link + "\n";
    if (ch.indexOf("email") >= 0) { MailApp.sendEmail({ to: u.email, subject: subject, body: body }); }
    if (ch.indexOf("sms") >= 0) { sendSms_(u.phone, "B6 Bills: " + step.label + " needed for " + bill.vendorName + " $" + Number(bill.amount).toFixed(2) + " " + link); }
    sent.push({ userId: uid, channels: ch });
  });
  return sent;
}
function notifySubmitter_(bill, text) {
  var u = users_()[bill.submittedBy];
  if (!u) return;
  var ch = channelsFor_(u);
  var link = approvalLink_(bill.id);
  if (ch.indexOf("email") >= 0) MailApp.sendEmail({ to: u.email, subject: "[B6 Bills] " + bill.id + " " + text, body: bill.vendorName + " – $" + Number(bill.amount).toFixed(2) + "\n" + text + "\n" + link });
  if (ch.indexOf("sms") >= 0) sendSms_(u.phone, "B6 Bills: " + bill.id + " " + text + " " + link);
}

function sendWeekdayDigest() {
  var now = new Date();
  var tz = "America/Chicago";
  var hour = Number(Utilities.formatDate(now, tz, "H"));
  var dow = Utilities.formatDate(now, tz, "u"); // 1 = Mon … 7 = Sun
  if (hour !== 9 || Number(dow) > 5) return;
  var users = users_();
  var bills = allBills_();
  Object.keys(users).forEach(function (uid) {
    var u = users[uid];
    if (!u.digest || !u.active) return;
    var waiting = bills.filter(function (b) { return canApprove_(b, uid); });
    var ready = (uid === "chad" || uid === "joel") ? bills.filter(function (b) { return b.status === "ready_to_pay"; }) : [];
    if (!waiting.length && !ready.length) return; // only send when something is waiting
    var lines = waiting.map(function (b) { return "• " + b.vendorName + " $" + Number(b.amount).toFixed(2) + " – " + approvalLink_(b.id); });
    var body = "Good morning " + u.name + ",\n\n" + (waiting.length ? waiting.length + " waiting on your approval:\n" + lines.join("\n") + "\n\n" : "") +
      (ready.length ? ready.length + " approved and ready to pay.\n\n" : "") + appBase_();
    if (u.emailOn && u.email) MailApp.sendEmail({ to: u.email, subject: "[B6 Bills] " + (waiting.length + ready.length) + " waiting on you", body: body });
    if (u.smsOn && u.phone) sendSms_(u.phone, "B6 Bills: " + (waiting.length + ready.length) + " waiting on you " + appBase_() + "#/approvals");
  });
}

// ---------- Evan's bookkeeper packet ----------
function evanPayload_(b) {
  var e = ENTITIES[b.entity] || {};
  var classes = billClasses_(b);
  var w9;
  if (b.w9 && b.w9.file) {
    var ok = w9Checks_(b).length === 0;
    w9 = { status: ok ? "Verified" : "Needs review", name_on_w9: [b.w9.line1, b.w9.line2].filter(String).join(" / "), name_match: ok, complete: ok };
  } else w9 = { status: b.vendorW9OnFile ? "W-9 on file" : "Not required", name_on_w9: "", name_match: null, complete: null };
  var payment_status = b.status === "paid" ? "Paid" : b.alreadyPaid ? "Already Paid" : "Needs Payment";
  var p = b.payment;
  var users = users_();
  return {
    bill_id: b.id,
    entity: e.name + " (" + e.legal + ")",
    store_class: b.shortcut === "split" || hasSplitLines_(b) ? splitSummary_(b) : (classes[0] || ""),
    splits: b.shortcut === "split" || hasSplitLines_(b) ? (b.splits || []).map(function (s) { return { store_class: s.storeClass, percent: s.pct != null ? Number(s.pct) : null, amount: Math.round((Number(s.amount) || 0) * 100) / 100 }; }) : [],
    vendor_name: b.vendorName || "",
    vendor_address: b.vendorAddress || "",
    invoice_number: b.invoiceNumber || "",
    invoice_date: b.invoiceDate || "",
    due_date: b.dueDate || "",
    amount: Math.round(Number(b.amount) * 100) / 100,
    shortcut_type: b.shortcut,
    suggested_account: b.shortcut === "cifn" ? "504 - Advertising/Fundraisers" : (b.reimbursementType === "giftcard" ? "510 - Business Gifts" : (b.account || "")),
    memo: b.memo || "",
    payment_status: payment_status,
    payment_details: p ? { payment_method: p.method || "", payment_account: p.account || "", payment_date: p.date || "", check_number_or_ref: p.ref || "", check_photo: (p.photo && (p.photo.url || p.photo.name)) || "" } : null,
    intercompany: b.intercompany && b.intercompany.otherEntity ? { paid_on_other_entity_card: true, paid_by_entity: b.intercompany.otherEntity, flag: "Store Transfer To/From" } : { paid_on_other_entity_card: false },
    approval_audit_trail: (b.audit || []).map(function (a) { return { who: a.actor === "system" ? "System" : (users[a.actor] ? users[a.actor].label : a.actor), action: a.action, at: a.at, comment: a.comment || "" }; }),
    w9_verification: w9,
    invoice_file: (b.attachment && (b.attachment.url || b.attachment.name)) || "",
    w9_file: (b.w9 && b.w9.file && (b.w9.file.url || b.w9.file.name)) || "",
    status: b.status
  };
}
function sendToEvan_(bill) {
  var url = props_().getProperty("EVAN_WEBHOOK_URL");
  var payload = JSON.stringify({ event: "bill.final_approved", sent_at: new Date().toISOString(), bill: evanPayload_(bill) });
  if (!url) { logAudit_(bill.id, "system", "Evan webhook not configured – packet available in Bookkeeper queue", ""); return false; }
  var headers = {};
  var secret = props_().getProperty("EVAN_WEBHOOK_SECRET");
  if (secret) headers["X-B6-Signature"] = Utilities.computeHmacSha256Signature(payload, secret).map(function (x) { return ("0" + ((x + 256) % 256).toString(16)).slice(-2); }).join("");
  var res = UrlFetchApp.fetch(url, { method: "post", contentType: "application/json", headers: headers, payload: payload, muteHttpExceptions: true });
  logAudit_(bill.id, "system", "Sent to Evan webhook (HTTP " + res.getResponseCode() + ")", "");
  return true;
}

// ---------- QuickBooks vendor sync ----------
/**
 * Refresh the Vendors tab from a QuickBooks vendor export (CSV columns: entity, qboId, name, address, w9OnFile, eligible1099, account).
 * Keeps W-9 flags already set in the Sheet when the export leaves them blank.
 */
function importQboVendors(rows) {
  var sh = ss_().getSheetByName("Vendors");
  var existing = readTable_("Vendors");
  var flags = {};
  existing.forEach(function (v) { flags[v.entity + "|" + normName_(v.name)] = v; });
  var out = rows.map(function (r) {
    var prev = flags[r.entity + "|" + normName_(r.name)] || {};
    return [r.id || prev.id || Utilities.getUuid(), r.entity, r.name, r.address || prev.address || "",
      r.w9OnFile === "" || r.w9OnFile === undefined ? truthy_(prev.w9OnFile) : truthy_(r.w9OnFile),
      r.eligible1099 === "" || r.eligible1099 === undefined ? truthy_(prev.eligible1099) : truthy_(r.eligible1099),
      r.account || prev.account || "", truthy_(r.employee), r.qboId || "", new Date().toISOString()];
  });
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, TABS.Vendors.length).clearContent();
  if (out.length) sh.getRange(2, 1, out.length, TABS.Vendors.length).setValues(out);
  return out.length;
}

// ---------- web API ----------
function out_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.action === "bootstrap") {
    var vendors = readTable_("Vendors").map(function (v) {
      return { id: String(v.id), entity: v.entity, name: v.name, address: v.address || "", w9OnFile: truthy_(v.w9OnFile), eligible1099: truthy_(v.eligible1099), account: v.account || "", employee: truthy_(v.employee) };
    });
    var prefs = {};
    var us = users_();
    Object.keys(us).forEach(function (k) { prefs[k] = { emailOn: us[k].emailOn, email: us[k].email, smsOn: us[k].smsOn, phone: us[k].phone, digest: us[k].digest }; });
    return out_({ ok: true, bills: allBills_(), vendors: vendors, prefs: prefs, workflows: getWorkflows() });
  }
  if (p.action === "workflows") return out_({ ok: true, workflows: getWorkflows() });
  if (p.action === "bookkeeperQueue") return out_({ ok: true, queue: allBills_().filter(function (b) { return b.status === "ready_to_pay" || b.status === "paid"; }).map(evanPayload_) });
  return out_({ ok: true, app: "B6 Bills", status: "running" });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var actor = String(body.actor || "");
    if (body.action === "saveBill") return out_(saveBill_(body.bill || {}, actor));
    if (body.action === "savePrefs") {
      var sh = ss_().getSheetByName("Users");
      var ids = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).getValues().map(function (r) { return String(r[0]); });
      var i = ids.indexOf(String(body.userId));
      if (i < 0) return out_({ ok: false, error: "Unknown user" });
      var pr = body.prefs || {};
      sh.getRange(i + 2, 7, 1, 5).setValues([[pr.email || "", !!pr.emailOn, pr.phone || "", !!pr.smsOn, !!pr.digest]]);
      return out_({ ok: true });
    }
    if (body.action === "saveWorkflow") return out_(saveWorkflow(body.entity, body.workflow, actor));
    if (body.action === "addVendor") {
      var v = body.vendor || {};
      ss_().getSheetByName("Vendors").appendRow([v.id || Utilities.getUuid(), v.entity, v.name, v.address || "", !!v.w9OnFile, !!v.eligible1099, v.account || "", false, "", new Date().toISOString()]);
      return out_({ ok: true });
    }
    return out_({ ok: false, error: "Unknown action" });
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function saveBill_(bill, actor) {
  var prev = findBill_(bill.id);
  var errs = w9Checks_(bill);
  if (!prev && errs.length) return { ok: false, errors: errs };
  if (bill.attachment) bill.attachment = saveFile_(bill.id, "invoice", bill.attachment);
  if (bill.w9 && bill.w9.file) {
    bill.w9.file = saveFile_(bill.id, "w9", bill.w9.file);
    bill.w9.autoCheck = verifyW9Document(null, bill.vendorName);
  }
  if (bill.payment && bill.payment.photo) bill.payment.photo = saveFile_(bill.id, "check", bill.payment.photo);
  writeBill_(bill);
  var prevLen = prev && prev.audit ? prev.audit.length : 0;
  (bill.audit || []).slice(prevLen).forEach(function (a) { logAudit_(bill.id, a.actor, a.action, a.comment); });
  var becameFinal = (bill.status === "ready_to_pay" || bill.status === "paid") && (!prev || (prev.status !== "ready_to_pay" && prev.status !== "paid"));
  var result = { ok: true, bill: bill };
  if (currentStep_(bill) && (!prev || prev.status !== bill.status)) result.notified = notifyApprovers_(bill);
  if (becameFinal) { sendToEvan_(bill); notifySubmitter_(bill, "was approved"); }
  if (bill.status === "rejected" && (!prev || prev.status !== "rejected")) notifySubmitter_(bill, "was rejected");
  return result;
}
