/**
 * B6 Bill Approval & Reimbursement – private backend (Google Apps Script).
 *
 * This file is safe to keep in the public repo: it contains NO secrets and NO real vendor/employee
 * contact data. Everything private lives in Apps Script → Project Settings → Script Properties:
 *   BILLS_SHEET_ID        – the private "B6 Bills" Google Sheet
 *   BILLS_DRIVE_FOLDER_ID – private Drive folder for invoices, receipts, W-9s, check photos
 *   HUB_SCRIPT_URL        – main B6 Hub Apps Script /exec URL for session token verification
 *   APP_BASE_URL          – https://app.b6management.com/bills/
 *   EVAN_WEBHOOK_URL      – where final-approved bill packets are posted for Evan
 *   EVAN_WEBHOOK_SECRET   – shared secret sent as X-B6-Signature (HMAC-SHA256 of the body)
 *   SMS_PROVIDER_URL      – optional SMS gateway endpoint (blank = SMS skipped, logged only)
 *   SMS_PROVIDER_AUTH     – optional Authorization header value for the SMS gateway
 *   QBO_VENDOR_SYNC       – "on" once a QuickBooks vendor export/sync writes the Vendors tab
 *
 * Setup: create the private Sheet, paste this file into a new Apps Script project bound to it
 * (or set BILLS_SHEET_ID), run setupBillsSheet(), import the private vendor seed CSV into the
 * Vendors tab, fill in real emails/phones on Users/NotifyPrefs as needed, run installTriggers(),
 * then Deploy → Web app (Execute as: Me, Access: Anyone) and paste the /exec URL into
 * bills/js/config.js (SCRIPT_URL).
 *
 * Auth: every API call (except ping) validates the main B6 Hub session token ("b6audit.token")
 * against HUB_SCRIPT_URL ({ action: "me", token }). Unauthenticated or expired tokens are rejected
 * with { ok: false, error: "unauthorized" }. A signed-in person who does not have Bills gets
 * { ok: false, error: "no-bills-access" }. Bills is on for Admin and Senior Management, and for
 * anyone whose "Bills" permission is turned on in the main app's Users screen.
 *
 * QuickBooks: bills are NOT pushed to QuickBooks by this app. On final approval the packet goes
 * to Evan's queue/webhook; Evan enters it in QBO. Vendor names + mailing addresses + W-9 flags
 * come from the Vendors tab, which is refreshed from a QuickBooks vendor export.
 */

var DEFAULT_HUB_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbyKHDcdkeCuG3smlzgaPTUubHIqs3S9zjqRLlXJrwTVnf5GI2r47f1-5rm19PUPseex/exec";

var TABS = {
  Bills: ["id", "entity", "shortcut", "status", "stepIndex", "route", "submittedBy", "submittedAt", "vendorName", "vendorAddress",
    "vendorW9OnFile", "storeClass", "splits", "splitMode", "invoiceNumber", "invoiceDate", "dueDate", "eventDate", "serviceDate",
    "amount", "account", "memo", "employeeName", "reimbursementType", "reimbursementMethod", "alreadyPaid", "paymentChoice",
    "payment", "intercompany", "attachment", "w9", "finalApprovedAt", "audit", "updatedAt", "data"],
  Vendors: ["id", "entity", "name", "address", "w9OnFile", "eligible1099", "account", "employee", "qboId", "updatedAt",
    "billStreet", "billCity", "billState", "billZip", "phone", "email", "w9VerifiedAt", "w9VerifiedBy"],
  Users: ["id", "name", "label", "role", "entity", "classes", "email", "emailOn", "phone", "smsOn", "digest", "active", "entities"],
  NotifyPrefs: ["userId", "emailOn", "email", "smsOn", "phone", "digest", "updatedAt"],
  AuditLog: ["at", "billId", "actor", "action", "comment"],
  Settings: ["key", "value"],
  // One row per company: steps is the JSON array of approval steps
  //   { id, name, approvers: [userId | "store_gm"], mode: "any"|"all", skipVendors: [names], skipIfSubmitterIsApprover }
  Workflows: ["entity", "steps", "updatedAt", "updatedBy"]
};

var ENTITY_ORDER = ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"];
var ENTITIES = {
  WPR: { name: "Wentzville Pizza Ranch", legal: "B6 Ranch Prime, LLC" },
  CPR: { name: "Cottleville Pizza Ranch", legal: "B6 Ranch Cottleville, LLC" },
  // WZ, SPZ and ZFT are separate Bills companies for approval. All three go into the one Ziggi's QuickBooks company.
  WZ: { name: "Ziggi's Wentzville", legal: "JACK of Diamonds Java, LLC" },
  SPZ: { name: "Ziggi's St. Peters", legal: "JACK of Diamonds Java, LLC" },
  ZFT: { name: "Ziggi's Food Truck", legal: "JACK of Diamonds Java, LLC" },
  // Legacy combined Ziggi's company, only for rows imported or saved before the split.
  ZIG: { name: "Ziggi's Coffee", legal: "JACK of Diamonds Java, LLC" },
  B6: { name: "B6 Management Group", legal: "B6 Management Group, LLC" }
};
var STORE_TO_ENTITY = {
  WPR: "WPR",
  CPR: "CPR",
  WZ: "WZ",
  SPZ: "SPZ",
  ZIG: "WZ",
  B6: "B6"
};

function props_() { return PropertiesService.getScriptProperties(); }
function ss_() {
  var id = props_().getProperty("BILLS_SHEET_ID");
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}
function hubScriptUrl_() {
  return String(props_().getProperty("HUB_SCRIPT_URL") || DEFAULT_HUB_SCRIPT_URL).trim();
}
function appBase_() { return props_().getProperty("APP_BASE_URL") || "https://app.b6management.com/bills/"; }
function approvalLink_(id) { return appBase_().replace(/#.*$/, "") + "#approve/" + encodeURIComponent(id); }

/**
 * Idempotent setup: creates any missing tabs and header columns without touching existing data.
 */
function setupBillsSheet() {
  var ss = ss_();
  var created = [];
  var headersAdded = [];
  Object.keys(TABS).forEach(function (name) {
    var cols = TABS[name];
    var sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      created.push(name);
    }
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight("bold");
      sh.setFrozenRows(1);
    } else {
      var width = Math.max(sh.getLastColumn ? sh.getLastColumn() : cols.length, 1);
      var existingHead = sh.getRange(1, 1, 1, width).getValues()[0].map(function (h) { return String(h || "").trim(); });
      var missing = cols.filter(function (c) { return existingHead.indexOf(c) < 0; });
      if (missing.length) {
        var startCol = existingHead.length;
        while (startCol > 0 && !existingHead[startCol - 1]) startCol--;
        sh.getRange(1, startCol + 1, 1, missing.length).setValues([missing]).setFontWeight("bold");
        headersAdded.push(name + ":" + missing.join(","));
      }
    }
  });
  ensureZigMigration_();
  var users = ss.getSheetByName("Users");
  if (users && users.getLastRow() < 2) {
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
  return { ok: true, tabs: Object.keys(TABS), created: created, headersAdded: headersAdded };
}
function setupSheet() { return setupBillsSheet(); }

function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "sendWeekdayDigest") ScriptApp.deleteTrigger(t);
  });
  // Runs hourly; sendWeekdayDigest only sends at 9 AM Central on Mon–Fri.
  ScriptApp.newTrigger("sendWeekdayDigest").timeBased().everyHours(1).create();
}

// ---------- sheet helpers ----------
function sheetHeaders_(sh, fallback) {
  var width = sh.getLastColumn ? sh.getLastColumn() : (fallback ? fallback.length : 0);
  if (!width) return (fallback || []).slice();
  return sh.getRange(1, 1, 1, width).getValues()[0].map(function (h) { return String(h || "").trim(); });
}
function readTable_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  var width = Math.max(sh.getLastColumn ? sh.getLastColumn() : 0, (TABS[name] || []).length);
  var values = sh.getRange(1, 1, sh.getLastRow(), width).getValues();
  var head = values[0].map(function (h) { return String(h || "").trim(); });
  return values.slice(1).filter(function (r) { return String(r[0]) !== ""; }).map(function (r) {
    var o = {};
    head.forEach(function (h, i) { if (h) o[h] = r[i]; });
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
  var sh = ss_().getSheetByName("AuditLog");
  if (sh) sh.appendRow([new Date().toISOString(), billId, actor, action, comment || ""]);
}
function users_() {
  var out = usersTabOnly_();
  // Live people who have no Bills Users row still get their notification switches and contacts.
  var d = liveDirectory_();
  if (d.available) Object.keys(d.people).forEach(function (id) {
    if (!out[id]) out[id] = { id: id, name: d.people[id].name, label: d.people[id].label, role: d.people[id].role, email: "", emailOn: false, phone: "", smsOn: false, digest: false, active: d.people[id].active, entity: "", classes: [], entities: d.people[id].entities || [] };
  });
  applyProfileContacts_(out);
  return out;
}
// The Bills Users and NotifyPrefs tabs only, without main-app profile contacts.
function usersTabOnly_() {
  var out = {};
  readTable_("Users").forEach(function (u) {
    out[u.id] = {
      id: String(u.id),
      name: String(u.name || ""),
      label: String(u.label || u.name || u.id),
      role: String(u.role || ""),
      email: String(u.email || ""),
      emailOn: truthy_(u.emailOn),
      phone: String(u.phone || ""),
      smsOn: truthy_(u.smsOn),
      digest: truthy_(u.digest),
      active: u.active === "" || u.active === undefined ? true : truthy_(u.active),
      entity: String(u.entity || ""),
      classes: String(u.classes || "").split(",").map(function (x) { return x.trim(); }).filter(String),
      entities: String(u.entities || "").split(",").map(function (x) { return x.trim().toUpperCase(); }).reduce(function (acc, x) { return acc.concat(x === "ZIG" ? ["WZ", "SPZ", "ZFT"] : [x]); }, []).filter(function (x) { return ENTITY_ORDER.indexOf(x) >= 0; })
    };
  });
  // Overlay NotifyPrefs tab when present
  readTable_("NotifyPrefs").forEach(function (p) {
    var uid = String(p.userId || "").trim();
    if (!uid) return;
    if (!out[uid]) {
      out[uid] = { id: uid, name: uid, label: uid, role: "staff", email: "", emailOn: false, phone: "", smsOn: false, digest: false, active: true, entity: "", classes: [], entities: [] };
    }
    out[uid].emailOn = truthy_(p.emailOn);
    if (p.email !== undefined && p.email !== "") out[uid].email = String(p.email);
    out[uid].smsOn = truthy_(p.smsOn);
    if (p.phone !== undefined && p.phone !== "") out[uid].phone = String(p.phone);
    out[uid].digest = truthy_(p.digest);
  });
  return out;
}
// Notification contacts come from the person's main-app account: its email, and the mobile number on
// their profile. Older Bills-only values are used only when the profile has none. Contacts stay on the
// backend; bootstrap sends only the signed-in person's own.
function applyProfileContacts_(out) {
  var d = liveDirectory_();
  if (!d.available || !d.contacts) return;
  var byBillsId = {};
  Object.keys(d.contacts).forEach(function (hubId) { byBillsId[d.aliases[hubId] || hubId] = d.contacts[hubId]; });
  var carry = [];
  Object.keys(out).forEach(function (uid) {
    var c = byBillsId[uid];
    if (!c) return;
    var u = out[uid];
    u.profileEmail = c.email || "";
    u.profileMobile = c.mobile || "";
    if (c.email) u.email = c.email;
    if (c.mobile) u.phone = c.mobile;
    else if (u.phone && c.hubUserId) carry.push({ hubUserId: c.hubUserId, mobile: u.phone });
  });
  if (carry.length) carryMobilesToProfiles_(carry);
}
// Ask the main app to put an old Bills mobile number on a profile that has none. Tried once per person per day.
function carryMobilesToProfiles_(list) {
  var secret = String(props_().getProperty("BILLS_DIRECTORY_SECRET") || "").trim();
  var hub = String(props_().getProperty("HUB_SCRIPT_URL") || "").trim();
  if (!secret || !hub) return;
  var cache = null;
  try { cache = CacheService.getScriptCache(); } catch (e) {}
  list.forEach(function (item) {
    var key = "carryMobile:" + item.hubUserId;
    if (cache && cache.get(key)) return;
    try {
      UrlFetchApp.fetch(hub, { method: "post", contentType: "application/json", muteHttpExceptions: true,
        payload: JSON.stringify({ action: "billsCarryMobile", secret: secret, userId: item.hubUserId, mobile: item.mobile }) });
    } catch (e) {}
    if (cache) { try { cache.put(key, "1", 21600); } catch (e) {} }
  });
}
function truthy_(v) { return v === true || String(v).toLowerCase() === "true" || String(v) === "1" || String(v).toLowerCase() === "yes"; }
function allBills_() { return readTable_("Bills").map(billFromRow_); }
function findBill_(id) { return allBills_().filter(function (b) { return b.id === id; })[0] || null; }

// ---------- Main B6 Hub session auth ----------
function sha256Hex_(raw) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(raw || ""), Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ("0" + ((b + 256) % 256).toString(16)).slice(-2); }).join("");
}

function parseEntityList_(raw) {
  var arr = Array.isArray(raw) ? raw : String(raw || "").split(/[,|;]+/);
  var seen = [];
  arr.forEach(function (x) {
    var code = String(x || "").trim().toUpperCase();
    // Old lists say ZIG for all of Ziggi's.
    (code === "ZIG" ? ["WZ", "SPZ", "ZFT"] : [code]).forEach(function (c) {
      if (ENTITY_ORDER.indexOf(c) >= 0 && seen.indexOf(c) < 0) seen.push(c);
    });
  });
  return ENTITY_ORDER.filter(function (c) { return seen.indexOf(c) >= 0; });
}

function mapHubRole_(hubUser) {
  var raw = String((hubUser && hubUser.role) || "").trim().toLowerCase();
  if ((hubUser && hubUser.admin === true) || raw === "admin" || raw === "owner" || raw === "cfo") return "cfo";
  if (raw === "dm" || raw === "district_manager" || raw === "district manager") return "dm";
  if (raw === "bookkeeper") return "bookkeeper";
  if (raw === "gm") return "gm";
  if (raw === "manager") return "manager";
  return "staff";
}

// ---------- who has Bills ----------
var HUB_STORES_ = ["WPR", "CPR", "WZ", "SPZ"];
// Same meaning as the "bills" capability in the main app (js/roles.js and apps-script/Code.gs).
var BILLS_CAPABILITY_ = "bills";
var BILLS_DEFAULT_LEVEL_ = "gm"; // Senior Management
// Hub roles that have Bills by default, besides Admin and Senior Management.
var BILLS_DEFAULT_ROLES_ = ["cfo", "bookkeeper", "owner"];
// Roles in the Bills Users tab that keep Bills even when the Hub role is lower.
var BILLS_TAB_ROLES_ = ["cfo", "bookkeeper"];

function isHubAdmin_(hubUser) {
  return !!hubUser && (hubUser.admin === true || String(hubUser.role || "").trim().toLowerCase() === "admin");
}
function hasBillsFlag_(list) {
  var arr = Array.isArray(list) ? list : String(list || "").split(/[,|;]+/);
  return arr.some(function (c) { return String(c || "").trim() === BILLS_CAPABILITY_; });
}
// { WPR: "gm", SPZ: "team" }: each store the person covers and their level there.
function hubStoreLevels_(hubUser, hubStores) {
  var levels = {};
  var base = String(hubUser.role || "").trim().toLowerCase();
  var explicit = hubUser.storeRoles && typeof hubUser.storeRoles === "object" ? hubUser.storeRoles : null;
  var codes = (Array.isArray(hubStores) ? hubStores : []).map(function (s) { return s && typeof s === "object" ? s.code : s; });
  if (!codes.length && explicit) codes = Object.keys(explicit);
  if (!codes.length) codes = String(hubUser.store || "").split(/[,|;]+/);
  codes.map(function (c) { return String(c || "").trim().toUpperCase(); }).forEach(function (code) {
    (code === "ALL" ? HUB_STORES_ : [code]).forEach(function (c) {
      if (HUB_STORES_.indexOf(c) < 0) return;
      levels[c] = explicit ? String(explicit[c] || "").trim().toLowerCase() : base;
    });
  });
  return levels;
}
// The stores where this person may use Bills. Empty means no access.
function billsStores_(hubUser, hubStores) {
  if (!hubUser || hubUser.active === false || hasBillsFlag_(hubUser.removedPermissions)) return [];
  if (isHubAdmin_(hubUser)) return HUB_STORES_.slice();
  var levels = hubStoreLevels_(hubUser, hubStores);
  var turnedOn = hasBillsFlag_(hubUser.extraPermissions) ||
    BILLS_DEFAULT_ROLES_.indexOf(String(hubUser.role || "").trim().toLowerCase()) >= 0;
  return HUB_STORES_.filter(function (c) {
    return levels[c] !== undefined && (turnedOn || levels[c] === BILLS_DEFAULT_LEVEL_);
  });
}

function mapHubStoresToEntities_(hubUser, billsStores) {
  var rawRole = String((hubUser && hubUser.role) || "").trim().toLowerCase();
  // B6 Management Group is not a store. Only Admin, Senior Management at every store, and
  // company-wide roles see it.
  var levels = hubStoreLevels_(hubUser, null);
  var seniorEverywhere = HUB_STORES_.every(function (c) { return billsStores.indexOf(c) >= 0 && levels[c] === BILLS_DEFAULT_LEVEL_; });
  if (isHubAdmin_(hubUser) || seniorEverywhere || BILLS_DEFAULT_ROLES_.indexOf(rawRole) >= 0 || rawRole === "dm" || rawRole === "district_manager" || rawRole === "bookkeeper") return ENTITY_ORDER.slice();

  var mapped = [];
  billsStores.forEach(function (code) {
    var ent = STORE_TO_ENTITY[code];
    if (ent && mapped.indexOf(ent) < 0) mapped.push(ent);
  });
  // The food truck is not a store in the main app. Anyone with Bills at either Ziggi's store gets ZFT.
  if ((mapped.indexOf("WZ") >= 0 || mapped.indexOf("SPZ") >= 0) && mapped.indexOf("ZFT") < 0) mapped.push("ZFT");
  // A bot that covers every store covers every company, including B6 Management Group.
  if (hubUser && hubUser.bot === true && HUB_STORES_.every(function (c) { return billsStores.indexOf(c) >= 0; }) && mapped.indexOf("B6") < 0) mapped.push("B6");
  return ENTITY_ORDER.filter(function (c) { return mapped.indexOf(c) >= 0; });
}

function defaultClassesFromHubStores_(hubStores, entities) {
  if (entities.length === 1 && entities[0] === "WPR") return ["Restaurant", "Fun Zone"];
  return [];
}

function findBillsUserOverride_(hubUser, allUsers) {
  var email = String((hubUser && hubUser.email) || "").trim().toLowerCase();
  var uid = String((hubUser && hubUser.userId) || "").trim();
  if (uid && allUsers[uid]) return allUsers[uid];
  var keys = Object.keys(allUsers);
  if (email) {
    for (var i = 0; i < keys.length; i++) {
      var u = allUsers[keys[i]];
      if (u.email && String(u.email).trim().toLowerCase() === email) return u;
    }
  }
  return null;
}

function mapHubUser_(hubUser, hubStores) {
  if (!hubUser || hubUser.active === false) return null;
  var allUsers = usersTabOnly_();
  var override = findBillsUserOverride_(hubUser, allUsers);
  if (override && override.active === false) return null;
  var stores = billsStores_(hubUser, hubStores);
  var tabRole = override && override.active !== false ? String(override.role || "").trim().toLowerCase() : "";
  var fromTab = BILLS_TAB_ROLES_.indexOf(tabRole) >= 0 && !hasBillsFlag_(hubUser.removedPermissions);
  if (!stores.length && !fromTab) return null;
  if (!stores.length) stores = HUB_STORES_.slice();

  var role = (override && override.role) ? override.role : mapHubRole_(hubUser);
  var entities = (override && override.entities && override.entities.length)
    ? parseEntityList_(override.entities)
    : mapHubStoresToEntities_(hubUser, stores);
  var classes = (override && override.classes && override.classes.length)
    ? override.classes.slice()
    : defaultClassesFromHubStores_(stores, entities);
  var id = override ? override.id : String(hubUser.userId || hubUser.email || "").trim();
  var name = (override && override.name) || String(hubUser.name || "").trim() || id;
  var roleTag = role === "cfo" ? "CFO" : role === "gm" ? (entities.length === 1 ? entities[0] + " GM" : "GM") : role === "bookkeeper" ? "Bookkeeper" : role === "dm" ? "DM" : role.toUpperCase();
  var label = (override && override.label) || (name + " (" + roleTag + ")");
  var isAdmin = !!(hubUser.admin === true || role === "cfo" || String(hubUser.role || "").toLowerCase() === "admin");
  // Main-app Admin only. Unlike isAdmin, this ignores the Bills role and any CFO override in the Users tab.
  var hubAdmin = isHubAdmin_(hubUser);

  return {
    id: id,
    hubUserId: String(hubUser.userId || ""),
    name: name,
    label: label,
    email: String(hubUser.email || (override && override.email) || ""),
    role: role,
    isAdmin: isAdmin,
    hubAdmin: hubAdmin,
    entity: entities.length === 1 ? entities[0] : "",
    entities: entities,
    classes: classes
  };
}

// How long a checked main-app sign-in is remembered before Bills asks the main
// app again. A sign-out, deactivation, or role change in the main app can take
// up to this long to reach Bills.
var HUB_SESSION_CACHE_SEC_ = 240;

// Asks the main app who this token belongs to. Returns { user, stores } or null.
function hubSession_(token) {
  var raw = String(token || "").trim();
  if (!raw) return null;

  var cache = null;
  var cacheKey = "";
  try {
    if (typeof CacheService !== "undefined" && CacheService && CacheService.getScriptCache) {
      cache = CacheService.getScriptCache();
      cacheKey = "hub_tok_" + sha256Hex_(raw).slice(0, 40);
      var hit = cache.get(cacheKey);
      if (hit) {
        var parsedHit = json_(hit, null);
        if (parsedHit && parsedHit.user) return parsedHit;
      }
    }
  } catch (e) {}

  var res;
  try {
    res = UrlFetchApp.fetch(hubScriptUrl_(), {
      method: "post",
      contentType: "text/plain;charset=utf-8",
      payload: JSON.stringify({ action: "me", token: raw }),
      muteHttpExceptions: true
    });
  } catch (e) {
    return null;
  }
  if (!res || (res.getResponseCode && res.getResponseCode() !== 200)) return null;
  var text = res.getContentText ? res.getContentText() : "";
  var data = json_(text, null);
  if (!data || !data.ok || !data.user || data.user.active === false) return null;

  // The profile photo can be bigger than a cache entry allows, and Bills never uses it.
  delete data.user.avatarDataUrl;
  var session = { user: data.user, stores: data.stores || [] };
  if (cache && cacheKey) {
    try { cache.put(cacheKey, JSON.stringify(session), HUB_SESSION_CACHE_SEC_); } catch (e) {}
  }
  return session;
}

function requireAuth_(token) {
  var session = hubSession_(token);
  if (!session) return { ok: false, error: "unauthorized", message: "Your sign-in ended. Sign in again to continue." };
  var user = mapHubUser_(session.user, session.stores);
  if (!user) return { ok: false, error: "no-bills-access", message: "Ask an admin to turn on Bills for your account." };
  return { ok: true, user: user };
}

// ---------- routing & configurable workflows ----------
var STORE_GM_ = "store_gm";
var DEFAULT_OWNER_SKIPS_ = ["Abbey Brenneman", "Chad Brenneman"];
function normName_(s) {
  return String(s || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9\s]/g, " ")
    .replace(/\b(llc|inc|incorporated|corp|corporation|co|company|ltd|lp|pllc)\b/g, " ").replace(/\s+/g, " ").trim();
}
function hasSplitLines_(b) { return Array.isArray(b.splits) && b.splits.filter(function (s) { return s && s.storeClass; }).length >= 2; }
function billClasses_(b) {
  if ((b.shortcut === "split" || hasSplitLines_(b)) && Array.isArray(b.splits) && b.splits.length) {
    var seen = [];
    b.splits.forEach(function (s) { if (s && s.storeClass && seen.indexOf(s.storeClass) < 0) seen.push(s.storeClass); });
    return seen;
  }
  return b.storeClass ? [b.storeClass] : [];
}
function splitSummary_(b) {
  return (b.splits || []).filter(function (s) { return s && s.storeClass; }).map(function (s) {
    var amt = "$" + (Math.round((Number(s.amount) || 0) * 100) / 100).toFixed(2);
    return s.storeClass + ": " + amt + (s.pct != null && s.pct !== "" ? " (" + s.pct + "%)" : "");
  }).join("; ");
}
function uniq_(arr) {
  var out = [];
  (arr || []).forEach(function (x) { if (x && out.indexOf(x) < 0) out.push(x); });
  return out;
}
// Old built-in "store_gm" routing, kept only to convert existing saved steps and bill snapshots
// into the people that setting resolved to. New workflows never use it.
function legacyStoreGmPeople_(entity, classes) {
  var old = [];
  if (entity === "WPR") old = ["josh"];
  else if (entity === "CPR") old = ["sam"];
  else if (entity === "WZ") old = ["trey"];
  else if (entity === "SPZ") old = ["carter"];
  else if (entity === "ZFT") old = ["trey", "carter"];
  else if (entity === "ZIG") {
    (classes || []).forEach(function (c) {
      if (c.indexOf("WZ") >= 0) old.push("trey");
      else if (c.indexOf("SPZ") >= 0) old.push("carter");
      else { old.push("trey"); old.push("carter"); }
    });
    if (!old.length) old = ["trey", "carter"];
  }
  return uniq_(old.map(function (a) { return canonId_(a); }));
}
function legacyStoreGmAll_(entity) {
  if (entity === "ZIG") return uniq_(["trey", "carter"].map(function (a) { return canonId_(a); }));
  if (entity === "WZ" || entity === "SPZ" || entity === "ZFT") return legacyStoreGmPeople_(entity, []);
  return legacyStoreGmPeople_(entity, []);
}
function defaultWorkflows_() {
  var cfo = { id: "cfo", name: "CFO Approval", approvers: ["chad", "joel"], mode: "any", skipVendors: [], skipIfSubmitterIsApprover: false };
  var gm = function (skips, entity) { return { id: "gm", name: "GM Approval", approvers: legacyStoreGmAll_(entity), mode: "any", skipVendors: skips, skipIfSubmitterIsApprover: true }; };
  return {
    WPR: { entity: "WPR", steps: [gm(DEFAULT_OWNER_SKIPS_.slice(), "WPR"), cfo] },
    CPR: { entity: "CPR", steps: [gm(DEFAULT_OWNER_SKIPS_.slice(), "CPR"), cfo] },
    WZ:  { entity: "WZ",  steps: [gm([], "WZ"), cfo] },
    SPZ: { entity: "SPZ", steps: [gm([], "SPZ"), cfo] },
    ZFT: { entity: "ZFT", steps: [gm([], "ZFT"), cfo] },
    B6:  { entity: "B6",  steps: [cfo] }
  };
}
function cleanSteps_(steps) {
  if (!Array.isArray(steps)) return [];
  return steps.map(function (s, i) {
    return {
      id: String(s.id || s.key || ("step" + (i + 1))).trim(),
      name: String(s.name || s.label || "").trim(),
      approvers: uniq_((s.approvers || []).map(function (a) { return String(a).trim(); })),
      mode: s.mode === "all" ? "all" : "any",
      skipVendors: uniq_((s.skipVendors || []).map(function (v) { return String(v).trim(); })),
      skipIfSubmitterIsApprover: !!s.skipIfSubmitterIsApprover
    };
  });
}
function getWorkflows() {
  var out = defaultWorkflows_();
  var rows = readTable_("Workflows");
  var have = {};
  rows.forEach(function (r) { have[String(r.entity)] = true; });
  rows.forEach(function (r) {
    var ent = String(r.entity);
    var steps = cleanSteps_(json_(r.steps, null));
    if (!steps.length) return;
    if (ent === "ZIG") {
      ZIG_COMPANIES_.forEach(function (c) {
        if (!have[c]) out[c] = { entity: c, steps: migrateWorkflowSteps_(steps, c, billClassesForCompany_(c)), updatedAt: r.updatedAt || "", updatedBy: r.updatedBy || "", copiedFrom: "ZIG" };
      });
      return;
    }
    if (!ENTITIES[ent]) return;
    out[ent] = { entity: ent, steps: migrateWorkflowSteps_(steps, ent), updatedAt: r.updatedAt || "", updatedBy: r.updatedBy || "" };
  });
  return out;
}
var ZIG_COMPANIES_ = ["WZ", "SPZ", "ZFT"];
var ZIG_CLASS_ = { WZ: "100 Wilmer Meadows (WZ)", SPZ: "661 Salt Lick (SPZ)", ZFT: "ZFT (Food Truck)" };
function billClassesForCompany_(c) { return ZIG_CLASS_[c] ? [ZIG_CLASS_[c]] : []; }

function validateWorkflow_(wf) {
  var errs = [];
  var steps = cleanSteps_(wf && wf.steps);
  if (!steps.length) { errs.push("Add at least one approval step."); return errs; }
  var validUsers = liveDirectory_().people;
  steps.forEach(function (s, i) {
    if (!s.name) errs.push("Step " + (i + 1) + " needs a name.");
    if (!s.approvers.length) errs.push("Step " + (i + 1) + " needs at least one approver.");
    s.approvers.forEach(function (a) {
      if (!validUsers[canonId_(a)]) errs.push("Step " + (i + 1) + " has an unknown approver: " + a);
    });
  });
  return errs;
}
function saveWorkflow(entity, workflow, actor, authUser) {
  if (!ENTITIES[entity] || entity === "ZIG" || ENTITY_ORDER.indexOf(entity) < 0) return { ok: false, error: "Unknown company" };
  // Only a main-app Admin may change approval workflows. A CFO who is not an Admin cannot.
  var u = authUser;
  if (!u || u.hubAdmin !== true) return { ok: false, error: "Only Admins can edit approval workflows." };
  var errs = validateWorkflow_(workflow);
  if (errs.length) return { ok: false, errors: errs };
  var steps = migrateWorkflowSteps_(cleanSteps_(workflow.steps), entity);
  var now = new Date().toISOString();
  var sh = ss_().getSheetByName("Workflows") || ss_().insertSheet("Workflows");
  if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, TABS.Workflows.length).setValues([TABS.Workflows]).setFontWeight("bold");
  var ents = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  var idx = ents.indexOf(entity);
  var row = [entity, JSON.stringify(steps), now, actor];
  if (idx >= 0) sh.getRange(idx + 2, 1, 1, row.length).setValues([row]);
  else sh.appendRow(row);
  logAudit_("WORKFLOW:" + entity, actor, "Updated approval workflow", steps.map(function (s) { return s.name; }).join(" → "));
  return { ok: true, workflow: { entity: entity, steps: steps, updatedAt: now, updatedBy: actor } };
}
function isPending_(b) { return b && (b.status === "pending" || b.status === "pending_gm" || b.status === "pending_cfo"); }
function buildRoute_(b) {
  var wf = getWorkflows()[b.entity] || defaultWorkflows_()[b.entity];
  var steps = (wf && wf.steps && wf.steps.length) ? wf.steps : defaultWorkflows_().B6.steps;
  var classes = billClasses_(b);
  var vendor = normName_(b.vendorName);
  var kept = [];
  var last = steps.length - 1;
  steps.forEach(function (s, i) {
    var approvers = [];
    s.approvers.forEach(function (a) {
      if (a === STORE_GM_) approvers = approvers.concat(legacyStoreGmPeople_(b.entity, classes));
      else approvers.push(canonId_(a));
    });
    approvers = uniq_(approvers);
    var step = { id: s.id, key: s.id, name: s.name, label: s.name, approvers: approvers, mode: s.mode === "all" ? "all" : "any" };
    if (i !== last && vendor && (s.skipVendors || []).some(function (v) { return normName_(v) === vendor; })) return;
    if (i !== last && s.skipIfSubmitterIsApprover && b.submittedBy && approvers.length && approvers.every(function (a) { return sameId_(a, b.submittedBy); })) return;
    kept.push(step);
  });
  if (!kept.length) {
    var s = steps[last];
    kept.push({ id: s.id, key: s.id, name: s.name, label: s.name, approvers: uniq_(s.approvers.reduce(function (acc, a) { return acc.concat(a === STORE_GM_ ? legacyStoreGmPeople_(b.entity, billClasses_(b)) : [canonId_(a)]); }, [])), mode: s.mode });
  }
  return kept;
}
function billRoute_(b) {
  if (b.route && b.route.length) {
    return b.route.map(function (s, i) {
      return { id: s.id || s.key || ("step" + (i + 1)), key: s.key || s.id, name: s.name || s.label || "Approval", label: s.label || s.name || "Approval",
        approvers: uniq_((s.approvers || []).reduce(function (acc, a) { return acc.concat(a === STORE_GM_ ? legacyStoreGmPeople_(b.entity, billClasses_(b)) : [canonId_(a)]); }, [])), mode: s.mode === "all" ? "all" : "any" };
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
  var submitter = canonId_(b.submittedBy);
  if (isFinalStep_(b) && b.submittedBy && list.indexOf(submitter) >= 0 && list.some(function (a) { return a !== submitter; })) {
    list = list.filter(function (a) { return a !== submitter; });
  }
  if (s.mode === "all") { var done = (b.stepApprovals || []).map(canonId_); list = list.filter(function (a) { return done.indexOf(a) < 0; }); }
  return list;
}
function canApprove_(b, uid) {
  var s = currentStep_(b);
  uid = canonId_(uid);
  if (!s || s.approvers.indexOf(uid) < 0) return false;
  if (isFinalStep_(b) && sameId_(b.submittedBy, uid) && s.approvers.some(function (a) { return a !== uid; })) return false;
  if (s.mode === "all" && (b.stepApprovals || []).map(canonId_).indexOf(uid) >= 0) return false;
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

/**
 * Mark w9OnFile = true (and w9VerifiedAt / w9VerifiedBy) on the Vendors tab once a bill's W-9
 * passes verification so future events/bills for that vendor skip W-9 upload automatically.
 */
function markVendorW9Verified_(bill, actor) {
  var sh = ss_().getSheetByName("Vendors");
  if (!sh || !bill || !bill.entity || !bill.vendorName) return false;
  var now = new Date().toISOString();
  var targetNorm = normName_(bill.vendorName);
  var head = sheetHeaders_(sh, TABS.Vendors);
  var idxOf = function (col) { return head.indexOf(col); };
  var entIdx = idxOf("entity");
  var nameIdx = idxOf("name");
  var w9Idx = idxOf("w9OnFile");
  var updIdx = idxOf("updatedAt");
  var verAtIdx = idxOf("w9VerifiedAt");
  var verByIdx = idxOf("w9VerifiedBy");

  if (sh.getLastRow() >= 2 && entIdx >= 0 && nameIdx >= 0 && w9Idx >= 0) {
    var vals = sh.getRange(2, 1, sh.getLastRow() - 1, head.length).getValues();
    for (var i = 0; i < vals.length; i++) {
      if (String(vals[i][entIdx]) === String(bill.entity) && normName_(vals[i][nameIdx]) === targetNorm) {
        vals[i][w9Idx] = true;
        if (updIdx >= 0) vals[i][updIdx] = now;
        if (verAtIdx >= 0) vals[i][verAtIdx] = now;
        if (verByIdx >= 0) vals[i][verByIdx] = actor || "";
        sh.getRange(i + 2, 1, 1, head.length).setValues([vals[i]]);
        return true;
      }
    }
  }
  // Vendor not yet on the Vendors tab (e.g., new vendor submitted with a verified W-9): add it with w9OnFile = true.
  var newRow = TABS.Vendors.map(function (h) {
    if (h === "id") return "v_" + String(bill.entity).toLowerCase() + "_" + Utilities.getUuid().slice(0, 8);
    if (h === "entity") return bill.entity;
    if (h === "name") return bill.vendorName;
    if (h === "address") return bill.vendorAddress || "";
    if (h === "w9OnFile") return true;
    if (h === "eligible1099") return !!(bill.newVendor1099 || bill.shortcut === "cifn" || bill.shortcut === "repairs");
    if (h === "account") return bill.account || "";
    if (h === "employee") return false;
    if (h === "updatedAt") return now;
    if (h === "w9VerifiedAt") return now;
    if (h === "w9VerifiedBy") return actor || "";
    return "";
  });
  sh.appendRow(newRow);
  return true;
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
    var ready = isCfoRole_(uid) ? bills.filter(function (b) { return b.status === "ready_to_pay"; }) : [];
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
  var isReimb = b.shortcut === "reimbursement";
  return {
    bill_id: b.id,
    // WZ, SPZ and ZFT all post to the one Ziggi's QuickBooks company; the class tells them apart.
    entity: ZIG_COMPANIES_.indexOf(b.entity) >= 0 ? "Ziggi's Coffee (JACK of Diamonds Java, LLC)" : e.name + " (" + e.legal + ")",
    store_class: b.shortcut === "split" || hasSplitLines_(b) ? splitSummary_(b) : (classes[0] || ZIG_CLASS_[b.entity] || ""),
    splits: b.shortcut === "split" || hasSplitLines_(b) ? (b.splits || []).map(function (s) { return { store_class: s.storeClass, percent: s.pct != null ? Number(s.pct) : null, amount: Math.round((Number(s.amount) || 0) * 100) / 100 }; }) : [],
    vendor_name: b.vendorName || (isReimb ? (b.employeeName || "") : ""),
    employee_name: isReimb ? (b.employeeName || b.vendorName || "") : "",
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
    approval_audit_trail: (b.audit || []).map(function (a) { return { who: a.actor === "system" ? "System" : (users[a.actor] ? plainPersonName_(users[a.actor].name || users[a.actor].label) : plainPersonName_(a.actor)), action: a.action, at: a.at, comment: a.comment || "" }; }),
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
 * Refresh the Vendors tab from a QuickBooks vendor export.
 * Keeps W-9 flags and verification metadata already set in the Sheet when the export leaves them blank.
 */
function importQboVendors(rows) {
  var sh = ss_().getSheetByName("Vendors");
  var existing = readTable_("Vendors");
  var flags = {};
  existing.forEach(function (v) { flags[v.entity + "|" + normName_(v.name)] = v; });
  var now = new Date().toISOString();
  // Ziggi's QuickBooks vendors arrive as ZIG. Copy them to each Ziggi's Bills company.
  rows = (rows || []).reduce(function (acc, r) {
    if (String(r.entity || "").toUpperCase() === "ZIG") ZIG_COMPANIES_.forEach(function (c) { acc.push(Object.assign({}, r, { entity: c, id: r.id ? r.id + "-" + c : "" })); });
    else acc.push(r);
    return acc;
  }, []);
  var out = rows.map(function (r) {
    var prev = flags[r.entity + "|" + normName_(r.name)] || {};
    var w9 = r.w9OnFile === "" || r.w9OnFile === undefined ? truthy_(prev.w9OnFile) : truthy_(r.w9OnFile);
    return [
      r.id || prev.id || Utilities.getUuid(),
      r.entity,
      r.name,
      r.address || prev.address || "",
      w9,
      r.eligible1099 === "" || r.eligible1099 === undefined ? truthy_(prev.eligible1099) : truthy_(r.eligible1099),
      r.account || prev.account || "",
      truthy_(r.employee),
      r.qboId || prev.qboId || "",
      now,
      r.billStreet || prev.billStreet || "",
      r.billCity || prev.billCity || "",
      r.billState || prev.billState || "",
      r.billZip || prev.billZip || "",
      r.phone || prev.phone || "",
      r.email || prev.email || "",
      r.w9VerifiedAt || prev.w9VerifiedAt || "",
      r.w9VerifiedBy || prev.w9VerifiedBy || ""
    ];
  });
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, TABS.Vendors.length).clearContent();
  if (out.length) sh.getRange(2, 1, out.length, TABS.Vendors.length).setValues(out);
  return out.length;
}

// ---------- web API ----------
function out_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

function bootstrapPayload_(authUser) {
  ensureZigMigration_();
  var allowed = authUser.entities || [];
  var vendors = readTable_("Vendors")
    .filter(function (v) { return allowed.indexOf(v.entity) >= 0; })
    .map(function (v) {
      return {
        id: String(v.id),
        entity: v.entity,
        name: v.name,
        address: v.address || "",
        w9OnFile: truthy_(v.w9OnFile),
        eligible1099: truthy_(v.eligible1099),
        account: v.account || "",
        employee: truthy_(v.employee),
        w9VerifiedAt: v.w9VerifiedAt || "",
        w9VerifiedBy: v.w9VerifiedBy || ""
      };
    });
  var bills = allBills_().filter(function (b) { return allowed.indexOf(b.entity) >= 0; });
  var prefs = {};
  var directory = {};
  var us = users_();
  Object.keys(us).forEach(function (k) {
    var canSeeContact = k === authUser.id || canonId_(k) === canonId_(authUser.id);
    prefs[k] = {
      emailOn: us[k].emailOn,
      email: canSeeContact ? us[k].email : "",
      smsOn: us[k].smsOn,
      phone: canSeeContact ? us[k].phone : "",
      digest: us[k].digest
    };
    directory[k] = {
      id: us[k].id,
      name: us[k].name,
      label: us[k].label,
      role: us[k].role,
      entity: us[k].entity,
      entities: us[k].entities,
      classes: us[k].classes
    };
  });
  return {
    ok: true,
    me: authUser,
    users: directory,
    bills: bills,
    vendors: vendors,
    prefs: prefs,
    workflows: getWorkflows(),
    directory: directoryPayload_(authUser),
    nextBillNumber: nextBillNumber_()
  };
}

// Bill numbers are shared by every company, and most people only see some of the bills.
function nextBillNumber_() {
  return allBills_().reduce(function (next, b) {
    var m = /^B-(\d+)$/.exec(String(b.id || ""));
    return m && Number(m[1]) >= next ? Number(m[1]) + 1 : next;
  }, 1);
}

function saveNotifyPrefs_(userId, p) {
  var now = new Date().toISOString();
  // Persist to NotifyPrefs tab
  var nsh = ss_().getSheetByName("NotifyPrefs");
  if (!nsh) {
    nsh = ss_().insertSheet("NotifyPrefs");
    nsh.getRange(1, 1, 1, TABS.NotifyPrefs.length).setValues([TABS.NotifyPrefs]).setFontWeight("bold");
  }
  var nIds = nsh.getLastRow() > 1 ? nsh.getRange(2, 1, nsh.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  var ni = nIds.indexOf(String(userId));
  // Notification settings no longer carry an email address or mobile number. Keep any older Bills-only
  // values already stored, so an old mobile number is not lost before it is copied to the profile.
  var prevRow = ni >= 0 ? nsh.getRange(ni + 2, 1, 1, TABS.NotifyPrefs.length).getValues()[0] : null;
  var keepEmail = p.email !== undefined ? String(p.email || "") : (prevRow ? String(prevRow[2] || "") : "");
  var keepPhone = p.phone !== undefined ? String(p.phone || "") : (prevRow ? String(prevRow[4] || "") : "");
  if (prevRow && !keepPhone) keepPhone = String(prevRow[4] || "");
  var nrow = [String(userId), !!p.emailOn, keepEmail, !!p.smsOn, keepPhone, !!p.digest, now];
  if (ni >= 0) nsh.getRange(ni + 2, 1, 1, nrow.length).setValues([nrow]);
  else nsh.appendRow(nrow);

  // Mirror to Users tab if the user exists there
  var sh = ss_().getSheetByName("Users");
  if (sh && sh.getLastRow() > 1) {
    var ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]); });
    var i = ids.indexOf(String(userId));
    if (i >= 0) {
      var prevU = sh.getRange(i + 2, 7, 1, 5).getValues()[0];
      var uEmail = p.email !== undefined && p.email !== "" ? String(p.email) : String(prevU[0] || "");
      var uPhone = p.phone !== undefined && p.phone !== "" ? String(p.phone) : String(prevU[2] || "");
      sh.getRange(i + 2, 7, 1, 5).setValues([[uEmail, !!p.emailOn, uPhone, !!p.smsOn, !!p.digest]]);
    }
  }
  return { ok: true };
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (!p.action || p.action === "ping") {
    return out_({ ok: true, app: "B6 Bills", status: "running" });
  }
  var auth = requireAuth_(p.token);
  if (!auth.ok) return out_(auth);
  if (p.action === "me") return out_({ ok: true, me: auth.user });
  if (p.action === "bootstrap") return out_(bootstrapPayload_(auth.user));
  if (p.action === "workflows") return out_({ ok: true, workflows: getWorkflows() });
  if (p.action === "bookkeeperQueue") {
    var allowed = auth.user.entities || [];
    return out_({
      ok: true,
      queue: allBills_()
        .filter(function (b) { return allowed.indexOf(b.entity) >= 0 && (b.status === "ready_to_pay" || b.status === "paid"); })
        .map(evanPayload_)
    });
  }
  return out_({ ok: false, error: "Unknown action" });
}

// Page loads and lists only read. They do not take the script lock, so one
// slow save no longer makes every open Bills page wait behind it.
var BILLS_READ_ACTIONS_ = { ping: 1, me: 1, bootstrap: 1, workflows: 1, bookkeeperQueue: 1, botQueue: 1 };

function doPost(e) {
  var lock = null;
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!BILLS_READ_ACTIONS_[String(body.action || "")]) {
      lock = LockService.getScriptLock();
      lock.waitLock(20000);
    }
    if (body.action === "ping") return out_({ ok: true, app: "B6 Bills", status: "running" });
    // Bots have no sign-in. They use their own secret from Script Properties.
    if (body.action === "botQueue") return out_(botQueue_(body));
    if (body.action === "botDecision") return out_(botDecision_(body));

    var auth = requireAuth_(body.token);
    if (!auth.ok) return out_(auth);
    var authUser = auth.user;
    var actor = authUser.id;

    if (body.action === "me") return out_({ ok: true, me: authUser });
    if (body.action === "bootstrap") return out_(bootstrapPayload_(authUser));
    if (body.action === "workflows") return out_({ ok: true, workflows: getWorkflows() });
    if (body.action === "bookkeeperQueue") {
      var allowed = authUser.entities || [];
      return out_({
        ok: true,
        queue: allBills_()
          .filter(function (b) { return allowed.indexOf(b.entity) >= 0 && (b.status === "ready_to_pay" || b.status === "paid"); })
          .map(evanPayload_)
      });
    }
    if (body.action === "saveBill") {
      var bill = body.bill || {};
      if (!bill.entity || authUser.entities.indexOf(bill.entity) < 0) {
        return out_({ ok: false, error: "forbidden", message: "You do not have access to this company." });
      }
      var existing = findBill_(bill.id);
      if (bill.entity === "ZIG" && (!existing || existing.entity !== "ZIG")) {
        return out_({ ok: false, error: "bad-entity", message: "Ziggi's Coffee is now three companies. Choose Ziggi's Wentzville, Ziggi's St. Peters, or Ziggi's Food Truck." });
      }
      if (existing && authUser.entities.indexOf(existing.entity) < 0) {
        return out_({ ok: false, error: "forbidden", message: "That bill number belongs to another company. Reload Bills and try again." });
      }
      return out_(saveBill_(bill, actor));
    }
    if (body.action === "savePrefs") {
      var targetId = String(body.userId || actor);
      if (targetId !== actor && !authUser.isAdmin && authUser.role !== "cfo") {
        return out_({ ok: false, error: "forbidden", message: "You can only update your own notification preferences." });
      }
      return out_(saveNotifyPrefs_(targetId, body.prefs || {}));
    }
    if (body.action === "saveWorkflow") return out_(saveWorkflow(body.entity, body.workflow, actor, authUser));
    if (body.action === "saveBotHandoff") return out_(saveBotHandoff_(body.botId, body.delivery, actor, authUser));
    if (body.action === "saveBotWebhook") return out_(saveBotWebhook_(body, actor, authUser));
    if (body.action === "addVendor") {
      var v = body.vendor || {};
      if (!v.entity || authUser.entities.indexOf(v.entity) < 0) {
        return out_({ ok: false, error: "forbidden", message: "You do not have access to this company." });
      }
      var now = new Date().toISOString();
      ss_().getSheetByName("Vendors").appendRow([
        v.id || Utilities.getUuid(), v.entity, v.name, v.address || "",
        !!v.w9OnFile, !!v.eligible1099, v.account || "", !!v.employee, v.qboId || "", now,
        v.billStreet || "", v.billCity || "", v.billState || "", v.billZip || "",
        v.phone || "", v.email || "", v.w9OnFile ? now : "", v.w9OnFile ? actor : ""
      ]);
      return out_({ ok: true });
    }
    return out_({ ok: false, error: "Unknown action" });
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err) });
  } finally {
    if (lock) lock.releaseLock();
  }
}

function saveBill_(bill, actor) {
  var prev = findBill_(bill.id);
  var errs = w9Checks_(bill);
  if ((!prev || (bill.w9 && bill.w9.file)) && errs.length) return { ok: false, errors: errs };
  if (bill.attachment) bill.attachment = saveFile_(bill.id, "invoice", bill.attachment);
  var w9MarkedOnFile = false;
  if (bill.w9 && bill.w9.file) {
    bill.w9.file = saveFile_(bill.id, "w9", bill.w9.file);
    bill.w9.autoCheck = verifyW9Document(null, bill.vendorName);
    if (errs.length === 0) {
      w9MarkedOnFile = markVendorW9Verified_(bill, actor);
      if (w9MarkedOnFile) bill.vendorW9OnFile = true;
    }
  }
  if (bill.payment && bill.payment.photo) bill.payment.photo = saveFile_(bill.id, "check", bill.payment.photo);
  writeBill_(bill);
  var prevLen = prev && prev.audit ? prev.audit.length : 0;
  (bill.audit || []).slice(prevLen).forEach(function (a) { logAudit_(bill.id, a.actor, a.action, a.comment); });
  if (w9MarkedOnFile) logAudit_(bill.id, actor || "system", "W-9 verified and marked on file", bill.vendorName || "");
  var becameFinal = (bill.status === "ready_to_pay" || bill.status === "paid") && (!prev || (prev.status !== "ready_to_pay" && prev.status !== "paid"));
  var result = { ok: true, bill: bill, w9MarkedOnFile: w9MarkedOnFile };
  if (currentStep_(bill) && (!prev || prev.status !== bill.status || prev.stepIndex !== bill.stepIndex)) { if (!result.notified) result.notified = notifyApprovers_(bill); dispatchBots_(bill); result.bill = bill; }
  if (becameFinal) { sendToEvan_(bill); notifySubmitter_(bill, "was approved"); }
  if (bill.status === "rejected" && (!prev || prev.status !== "rejected")) notifySubmitter_(bill, "was rejected");
  return result;
}

// ---------- live people from the main app ----------
// The main app answers { action: "billsDirectory", secret } with every user (no emails or phones).
// The shared secret is in Script Properties on both projects: BILLS_DIRECTORY_SECRET.
var DIR_CACHE_KEY_ = "bills_directory_v1";
var LEGACY_IDS_ = ["chad", "joel", "josh", "sam", "trey", "carter", "evan"];
var LIVE_ = null; // per-request memo

function fetchHubDirectory_() {
  var secret = String(props_().getProperty("BILLS_DIRECTORY_SECRET") || "").trim();
  if (!secret) return { ok: false, reason: "not-configured" };
  var cache = null;
  try { cache = CacheService.getScriptCache(); } catch (e) {}
  if (cache) {
    try { var hit = cache.get(DIR_CACHE_KEY_); if (hit) return JSON.parse(hit); } catch (e) {}
  }
  var res;
  try {
    res = UrlFetchApp.fetch(hubScriptUrl_(), { method: "post", contentType: "text/plain;charset=utf-8",
      payload: JSON.stringify({ action: "billsDirectory", secret: secret }), muteHttpExceptions: true });
  } catch (e) { return { ok: false, reason: "unreachable" }; }
  var data = json_(res && res.getContentText ? res.getContentText() : "", null);
  if (!data || !data.ok || !Array.isArray(data.users)) return { ok: false, reason: "refused" };
  var out = { ok: true, users: data.users, fetchedAt: new Date().toISOString() };
  if (cache) { try { cache.put(DIR_CACHE_KEY_, JSON.stringify(out), 60); } catch (e) {} }
  // Keep the last good copy so a short main-app outage doesn't break routing.
  try { setSetting_("directorySnapshot", JSON.stringify(out)); } catch (e) {}
  return out;
}

function setting_(key) {
  var v = "";
  readTable_("Settings").forEach(function (r) { if (String(r.key) === key) v = r.value; });
  return v;
}
function setSetting_(key, value) {
  var sh = ss_().getSheetByName("Settings") || ss_().insertSheet("Settings");
  if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, 2).setValues([["key", "value"]]);
  var keys = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  var i = keys.indexOf(key);
  if (i >= 0) sh.getRange(i + 2, 2).setValue(value);
  else sh.appendRow([key, value]);
}

// People the Bills backend knows about, keyed by Bills id (the Users tab override id when there is one,
// otherwise the main-app userId). Falls back to the Bills Users tab when the main app can't be reached.
function liveDirectory_() {
  if (LIVE_) return LIVE_;
  var fetched = fetchHubDirectory_();
  var source = "main-app";
  if (!fetched.ok) {
    var snap = json_(setting_("directorySnapshot"), null);
    if (snap && Array.isArray(snap.users)) { fetched = { ok: true, users: snap.users, fetchedAt: snap.fetchedAt, stale: true }; source = "snapshot"; }
  }
  var tab = usersTabOnly_();
  var people = {}, aliases = {}, contacts = {};
  var available = !!fetched.ok;
  if (available) fetched.users.forEach(function (hu) {
    var hubId = String(hu.userId || "").trim();
    if (hubId) contacts[hubId] = { hubUserId: hubId, email: String(hu.email || "").trim(), mobile: String(hu.mobile || "").trim() };
  });
  if (available) {
    fetched.users.forEach(function (hu) {
      var hubId = String(hu.userId || "").trim();
      if (!hubId) return;
      var override = findBillsUserOverride_(hu, tab);
      var mapped = hu.active === false ? null : mapHubUser_(hu, null);
      var id = override ? String(override.id) : hubId;
      var p = {
        id: id, hubUserId: hubId,
        name: (mapped && mapped.name) || String(hu.name || "").trim() || id,
        label: (mapped && mapped.label) || String(hu.name || "").trim() || id,
        role: mapped ? mapped.role : mapHubRole_(hu),
        entities: mapped ? mapped.entities : [],
        bot: hu.bot === true,
        active: hu.active !== false && !(override && override.active === false),
        hasBills: !!mapped
      };
      p.usable = p.active && p.hasBills;
      people[id] = p;
      aliases[hubId] = id;
      aliases[id] = id;
    });
  } else {
    source = "bills-users-tab";
    Object.keys(tab).forEach(function (k) {
      var u = tab[k];
      people[k] = { id: k, hubUserId: "", name: u.name || k, label: u.label || u.name || k, role: u.role, entities: u.entities.length ? u.entities : ENTITY_ORDER.slice(),
        bot: false, active: u.active !== false, hasBills: u.active !== false, usable: u.active !== false, unverified: true };
      aliases[k] = k;
    });
  }
  // Old built-in ids (chad, joel, ...) -> live Bills id.
  var legacy = {};
  LEGACY_IDS_.forEach(function (old) {
    if (people[old]) { legacy[old] = old; return; }
    var row = tab[old];
    var first = old;
    var matches = Object.keys(people).filter(function (id) {
      var n = String(people[id].name || "").trim().toLowerCase();
      if (row && row.name && n === String(row.name).trim().toLowerCase()) return true;
      return n.split(/\s+/)[0] === first;
    });
    if (matches.length === 1) legacy[old] = matches[0];
  });
  Object.keys(legacy).forEach(function (old) { if (!aliases[old]) aliases[old] = legacy[old]; });
  LIVE_ = { available: available, source: source, reason: fetched.ok ? "" : (fetched.reason || ""), stale: !!fetched.stale,
    people: people, aliases: aliases, legacy: legacy, contacts: contacts };
  return LIVE_;
}
function canonId_(id) {
  id = String(id || "");
  var d = liveDirectory_();
  return d.aliases[id] || id;
}
function sameId_(a, b) { return canonId_(a) === canonId_(b); }
// A person's name without a built-in role tag such as "(CFO)", "(GM)" or "(Bookkeeper)".
function plainPersonName_(text) {
  return String(text == null ? "" : text).replace(/\s*\((?:[A-Z0-9]{2,4}\s+)?(?:CFO|GM|Bookkeeper|DM|Admin)\)\s*$/i, "").trim();
}
function personName_(id) {
  var d = liveDirectory_();
  var p = d.people[canonId_(id)];
  if (p) return plainPersonName_(p.name);
  var t = users_()[id];
  return t ? plainPersonName_(t.name || t.label) : plainPersonName_(id);
}
function personProblem_(id) {
  var d = liveDirectory_();
  var c = canonId_(id);
  var p = d.people[c];
  if (!p) return LEGACY_IDS_.indexOf(String(id)) >= 0 ? "could not be matched to a current user" : "is not a current user";
  if (!p.active) return "is deactivated";
  if (!p.hasBills) return "no longer has Bills access";
  return "";
}

// ---------- bot handoffs ----------
// BotHandoffs tab: botUserId, delivery ("webhook" | "queue"), updatedAt, updatedBy.
// Webhook addresses and secrets stay in Script Properties: BOT_WEBHOOK_<botUserId>, BOT_SECRET_<botUserId>.
function botHandoffs_() {
  var out = {};
  if (!ss_().getSheetByName("BotHandoffs")) return out;
  readTable_("BotHandoffs").forEach(function (r) {
    var id = String(r.botUserId || "").trim();
    if (id) out[id] = String(r.delivery || "").trim().toLowerCase();
  });
  return out;
}
// Older setup: final-approved packets go to Evan through EVAN_WEBHOOK_URL, signed with EVAN_WEBHOOK_SECRET.
// A bot named "Evan Lorne" reuses that address and signing secret when it has no BOT_WEBHOOK_<id> of its own.
function legacyEvanBot_(botId) {
  var p = liveDirectory_().people[canonId_(botId)];
  return !!p && p.bot && String(p.name || "").trim().toLowerCase() === "evan lorne";
}
// Where a bot's webhook goes: { url, legacy }. Never returned to anyone except as "has address" flags.
function botWebhookTarget_(botId) {
  botId = canonId_(botId);
  var url = String(props_().getProperty("BOT_WEBHOOK_" + botId) || "").trim();
  if (url) return { url: url, legacy: false };
  if (legacyEvanBot_(botId)) {
    var old = String(props_().getProperty("EVAN_WEBHOOK_URL") || "").trim();
    if (old) return { url: old, legacy: true };
  }
  return { url: "", legacy: false };
}
function botDelivery_(botId) {
  var h = botHandoffs_();
  var mode = h[botId] || h[canonId_(botId)] || "";
  var target = botWebhookTarget_(botId);
  // Evan with the older webhook and no choice yet counts as connected by webhook.
  if (!mode && target.legacy) mode = "webhook";
  if (mode === "webhook") return target.url ? "webhook" : "webhook-missing-url";
  if (mode === "queue") return props_().getProperty("BOT_SECRET_" + botId) ? "queue" : "queue-missing-secret";
  return "none";
}
function botDeliveryChoice_(botId) {
  var h = botHandoffs_();
  var mode = h[botId] || h[canonId_(botId)] || "";
  if (!mode && botWebhookTarget_(botId).legacy) return "webhook";
  return mode || "none";
}
function hmacHex_(payload, secret) {
  return Utilities.computeHmacSha256Signature(payload, secret).map(function (x) { return ("0" + ((x + 256) % 256).toString(16)).slice(-2); }).join("");
}
// POST headers for a bot webhook. The sender key wakes a Grok Bot webhook routine.
// The signing secret is separate: BOT_SIGNING_SECRET_<id>, or the older EVAN_WEBHOOK_SECRET for Evan's older address.
// BOT_SECRET_<id> stays the secret the bot uses to approve or reject.
function botWebhookHeaders_(botId, payload, target) {
  botId = canonId_(botId);
  var headers = {};
  var key = String(props_().getProperty("BOT_SENDER_KEY_" + botId) || "");
  if (key) {
    // Stripe-style signature (preferred): t=<unix seconds>,v1=<HMAC-SHA256 of t + "." + raw body>.
    var ts = String(Math.floor(Date.now() / 1000));
    headers["X-Hub-Signature-256"] = "t=" + ts + ",v1=" + hmacHex_(ts + "." + payload, key);
    headers["Authorization"] = "Bearer " + key;
    headers["X-Automation-Key"] = key;
  }
  var signing = String(props_().getProperty("BOT_SIGNING_SECRET_" + botId) || "");
  if (!signing && target && target.legacy) signing = String(props_().getProperty("EVAN_WEBHOOK_SECRET") || "");
  if (!signing && !key) signing = String(props_().getProperty("BOT_SECRET_" + botId) || "");
  if (signing) headers["X-B6-Signature"] = hmacHex_(payload, signing);
  return headers;
}
function saveBotWebhook_(body, actor, authUser) {
  if (!authUser || authUser.hubAdmin !== true) return { ok: false, error: "Only Admins can change bot delivery." };
  var botId = canonId_(body.botId);
  var p = liveDirectory_().people[botId];
  if (!p || !p.bot) return { ok: false, error: "That user is not a bot." };
  var props = props_();
  if (body.webhookUrl !== undefined) {
    var url = String(body.webhookUrl || "").trim();
    if (url && !/^https:\/\/[^\s]+$/i.test(url)) return { ok: false, error: "Enter a webhook address that starts with https://" };
    if (url) props.setProperty("BOT_WEBHOOK_" + botId, url); else props.deleteProperty("BOT_WEBHOOK_" + botId);
  }
  if (body.senderKey !== undefined && String(body.senderKey) !== "") props.setProperty("BOT_SENDER_KEY_" + botId, String(body.senderKey).trim());
  if (body.clearSenderKey === true) props.deleteProperty("BOT_SENDER_KEY_" + botId);
  if (body.delivery !== undefined) {
    var r = saveBotHandoff_(botId, body.delivery, actor, authUser);
    if (!r.ok) return r;
  } else if (botDeliveryChoice_(botId) !== "webhook" && String(props.getProperty("BOT_WEBHOOK_" + botId) || "")) {
    saveBotHandoff_(botId, "webhook", actor, authUser);
  }
  logAudit_("BOT:" + botId, actor, "Updated bot webhook settings", "");
  return { ok: true, botId: botId, status: botDelivery_(botId), delivery: botDeliveryChoice_(botId),
    hasWebhook: !!botWebhookTarget_(botId).url, usesLegacyEvanWebhook: botWebhookTarget_(botId).legacy,
    hasSenderKey: !!props.getProperty("BOT_SENDER_KEY_" + botId) };
}
function saveBotHandoff_(botId, delivery, actor, authUser) {
  if (!authUser || authUser.hubAdmin !== true) return { ok: false, error: "Only Admins can change bot delivery." };
  botId = canonId_(botId);
  var p = liveDirectory_().people[botId];
  if (!p || !p.bot) return { ok: false, error: "That user is not a bot." };
  delivery = String(delivery || "none").toLowerCase();
  if (["none", "webhook", "queue"].indexOf(delivery) < 0) return { ok: false, error: "Choose webhook, queue, or none." };
  var sh = ss_().getSheetByName("BotHandoffs") || ss_().insertSheet("BotHandoffs");
  if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, 4).setValues([["botUserId", "delivery", "updatedAt", "updatedBy"]]).setFontWeight("bold");
  var ids = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  var row = [botId, delivery, new Date().toISOString(), actor];
  var i = ids.indexOf(botId);
  if (i >= 0) sh.getRange(i + 2, 1, 1, 4).setValues([row]); else sh.appendRow(row);
  logAudit_("BOT:" + botId, actor, "Updated bot delivery", delivery);
  return { ok: true, botId: botId, delivery: delivery, status: botDelivery_(botId) };
}
function botPacket_(bill, step) {
  return { event: "bill.approval_needed", sent_at: new Date().toISOString(), bot_step: step ? { id: step.id, name: step.name } : null, bill: evanPayload_(bill) };
}
// Called after a bill changes. Sends the bill to each bot waiting on the current step, once per step.
function dispatchBots_(bill) {
  if (!isPending_(bill)) return bill;
  var step = currentStep_(bill);
  if (!step) return bill;
  var d = liveDirectory_();
  var waiting = waitingOn_(bill);
  var changed = false;
  bill.botHandoffs = bill.botHandoffs || [];
  waiting.forEach(function (uid) {
    var p = d.people[canonId_(uid)];
    if (!p || !p.bot) return;
    var key = (bill.stepIndex || 0) + ":" + p.id;
    if (bill.botHandoffs.indexOf(key) >= 0) return;
    var mode = botDelivery_(p.id);
    if (mode === "webhook") {
      var payload = JSON.stringify(botPacket_(bill, step));
      var target = botWebhookTarget_(p.id);
      var headers = botWebhookHeaders_(p.id, payload, target);
      try {
        var res = UrlFetchApp.fetch(target.url, { method: "post", contentType: "application/json", headers: headers, payload: payload, muteHttpExceptions: true });
        logAudit_(bill.id, "system", "Sent to bot " + p.name + " (HTTP " + res.getResponseCode() + ")", "");
      } catch (e) { logAudit_(bill.id, "system", "Could not send to bot " + p.name, String(e)); }
    } else if (mode === "queue") {
      logAudit_(bill.id, "system", "Waiting for bot " + p.name + " to pick it up from its queue", "");
    } else {
      var why = mode === "webhook-missing-url" ? "webhook address is not set" : mode === "queue-missing-secret" ? "queue secret is not set" : "no delivery method configured";
      logAudit_(bill.id, "system", "Bot " + p.name + " has " + why + " – bill not delivered to the bot", "");
      bill.botHandoffs.push(key + ":problem");
    }
    bill.botHandoffs.push(key);
    changed = true;
  });
  if (changed) writeBill_(bill);
  return bill;
}
function botAuth_(body) {
  var botId = canonId_(body.botId);
  var p = liveDirectory_().people[botId];
  var secret = String(props_().getProperty("BOT_SECRET_" + botId) || "");
  if (!p || !p.bot || !p.usable || !secret || String(body.botSecret || "") !== secret) return null;
  return p;
}
function botQueue_(body) {
  var bot = botAuth_(body);
  if (!bot) return { ok: false, error: "unauthorized" };
  return { ok: true, bills: allBills_().filter(function (b) { return isPending_(b) && canApprove_(b, bot.id); }).map(function (b) { return botPacket_(b, currentStep_(b)).bill; }) };
}
function approveBillServer_(bill, uid, comment) {
  var route = billRoute_(bill);
  var idx = bill.stepIndex || 0;
  var step = route[idx];
  var when = new Date().toISOString();
  bill.audit = (bill.audit || []).concat([{ at: when, actor: uid, action: step.name + " – Approved", comment: comment || "" }]);
  var advance = true;
  if (step.mode === "all") {
    var done = uniq_((bill.stepApprovals || []).concat([uid]));
    var still = waitingOn_(Object.assign({}, bill, { stepApprovals: done }));
    if (still.length) { advance = false; bill.stepApprovals = done; }
  }
  if (!advance) return bill;
  bill.stepApprovals = [];
  if (idx + 1 < route.length) {
    bill.stepIndex = idx + 1;
    var nid = route[idx + 1].id;
    bill.status = nid === "gm" ? "pending_gm" : nid === "cfo" ? "pending_cfo" : "pending";
  } else {
    bill.finalApprovedAt = when;
    if (bill.alreadyPaid) { bill.status = "paid"; bill.audit.push({ at: when, actor: "system", action: "Already paid at submission – skipped Ready to Pay", comment: "" }); }
    else bill.status = "ready_to_pay";
  }
  return bill;
}
function botDecision_(body) {
  var bot = botAuth_(body);
  if (!bot) return { ok: false, error: "unauthorized" };
  var bill = findBill_(String(body.billId || ""));
  if (!bill) return { ok: false, error: "Bill not found" };
  if (!canApprove_(bill, bot.id)) return { ok: false, error: "This bill is not waiting on this bot." };
  var decision = String(body.decision || "").toLowerCase();
  var before = bill.status;
  if (decision === "approve") bill = approveBillServer_(bill, bot.id, body.comment);
  else if (decision === "reject") {
    if (!String(body.comment || "").trim()) return { ok: false, error: "A rejection needs a reason." };
    var step = currentStep_(bill);
    bill.status = "rejected";
    bill.audit = (bill.audit || []).concat([{ at: new Date().toISOString(), actor: bot.id, action: step.name + " – Rejected", comment: String(body.comment) }]);
  } else return { ok: false, error: "decision must be approve or reject" };
  writeBill_(bill);
  (bill.audit || []).slice(-2).forEach(function (a) { if (a.actor === bot.id) logAudit_(bill.id, bot.id, a.action, a.comment); });
  var becameFinal = (bill.status === "ready_to_pay" || bill.status === "paid") && before !== "ready_to_pay" && before !== "paid";
  if (currentStep_(bill) && bill.status !== before) notifyApprovers_(bill);
  if (becameFinal) { sendToEvan_(bill); notifySubmitter_(bill, "was approved"); }
  if (bill.status === "rejected") notifySubmitter_(bill, "was rejected");
  dispatchBots_(bill);
  return { ok: true, billId: bill.id, status: bill.status };
}

// ---------- workflow health flags ----------
function workflowIssues_() {
  var d = liveDirectory_();
  var issues = [];
  var wfs = getWorkflows();
  Object.keys(wfs).forEach(function (entity) {
    (wfs[entity].steps || []).forEach(function (s, i) {
      (s.approvers || []).forEach(function (a) {
        var prob = personProblem_(a);
        if (prob) issues.push({ entity: entity, step: i, approver: a, message: personName_(a) + " " + prob + ". Replace them." });
        var p = d.people[canonId_(a)];
        if (p && p.bot && p.usable) {
          var mode = botDelivery_(p.id);
          if (mode !== "webhook" && mode !== "queue") issues.push({ entity: entity, step: i, approver: a, bot: true,
            message: "Bot " + p.name + " has " + (mode === "none" ? "no delivery method configured" : mode === "webhook-missing-url" ? "no webhook address set" : "no queue secret set") + ", so bills will not reach it." });
        }
      });
    });
  });
  return issues;
}
function directoryPayload_(authUser) {
  var d = liveDirectory_();
  var people = Object.keys(d.people).map(function (k) { return d.people[k]; });
  var out = {
    available: d.available, source: d.source, stale: d.stale, reason: d.reason,
    people: people, aliases: d.aliases, legacy: d.legacy,
    issues: workflowIssues_()
  };
  if (authUser && authUser.hubAdmin === true) {
    out.bots = people.filter(function (p) { return p.bot; }).map(function (p) {
      var t = botWebhookTarget_(p.id);
      // Never send the webhook address or any key back to the screen.
      return { id: p.id, name: p.name, delivery: botDeliveryChoice_(p.id), status: botDelivery_(p.id), hasWebhook: !!t.url, usesLegacyEvanWebhook: t.legacy, hasSenderKey: !!props_().getProperty("BOT_SENDER_KEY_" + p.id) };
    });
  }
  return out;
}
// Saved steps: old ids become live ids, and the old "store_gm" setting becomes the people it resolved to
// for that company (Ziggi's: both store GMs, since one saved step covers every Ziggi's store).
function migrateWorkflowSteps_(steps, entity) {
  return (steps || []).map(function (s) {
    s.approvers = uniq_((s.approvers || []).reduce(function (acc, a) {
      return acc.concat(a === STORE_GM_ ? legacyStoreGmAll_(entity) : [canonId_(a)]);
    }, []));
    return s;
  });
}

// Which of WZ, SPZ, ZFT an old ZIG bill belongs to, from its store/class (or split lines).
function zigCompanyForBill_(b) {
  var classes = billClasses_(b);
  var found = [];
  classes.forEach(function (c) {
    var k = c.indexOf("WZ") >= 0 ? "WZ" : c.indexOf("SPZ") >= 0 ? "SPZ" : c.indexOf("ZFT") >= 0 ? "ZFT" : "";
    if (k && found.indexOf(k) < 0) found.push(k);
  });
  if (found.length === 1) return { entity: found[0], shared: false };
  if (found.length > 1) {
    // Split across Ziggi's stores: keep it in the company with the largest share and keep the split lines.
    var best = found[0], bestAmt = -1;
    (b.splits || []).forEach(function (sp) {
      var c = String(sp && sp.storeClass || "");
      var k = c.indexOf("WZ") >= 0 ? "WZ" : c.indexOf("SPZ") >= 0 ? "SPZ" : c.indexOf("ZFT") >= 0 ? "ZFT" : "";
      var amt = Number(sp && sp.amount) || 0;
      if (k && amt > bestAmt) { best = k; bestAmt = amt; }
    });
    return { entity: best, shared: true };
  }
  return { entity: "WZ", shared: true };
}

// One-time, idempotent: move old ZIG bills, vendors and workflow rows onto WZ, SPZ and ZFT.
function migrateZigCompanies_() {
  var moved = 0;
  allBills_().forEach(function (b) {
    if (b.entity !== "ZIG") return;
    var pick = zigCompanyForBill_(b);
    b.entity = pick.entity;
    if (!b.storeClass && !(b.splits && b.splits.length)) b.storeClass = ZIG_CLASS_[pick.entity];
    b.audit = (b.audit || []).concat([{ at: new Date().toISOString(), actor: "system", action: "Moved from Ziggi's Coffee to " + ENTITIES[pick.entity].name + (pick.shared ? " (shared or unknown store/class)" : ""), comment: "" }]);
    writeBill_(b);
    moved++;
  });
  var vs = ss_().getSheetByName("Vendors");
  if (vs && vs.getLastRow() > 1) {
    var head = sheetHeaders_(vs, TABS.Vendors);
    var ec = head.indexOf("entity");
    var vals = vs.getRange(2, 1, vs.getLastRow() - 1, head.length).getValues();
    var existing = {};
    vals.forEach(function (r) { existing[String(r[ec]) + "|" + normName_(r[head.indexOf("name")])] = true; });
    var add = [];
    vals.forEach(function (r) {
      if (String(r[ec]) !== "ZIG") return;
      ZIG_COMPANIES_.forEach(function (c) {
        if (existing[c + "|" + normName_(r[head.indexOf("name")])]) return;
        var copy = r.slice(); copy[ec] = c; copy[head.indexOf("id")] = String(r[head.indexOf("id")]) + "-" + c; add.push(copy);
      });
    });
    if (add.length) vs.getRange(vs.getLastRow() + 1, 1, add.length, head.length).setValues(add);
  }
  var wf = ss_().getSheetByName("Workflows");
  if (wf && wf.getLastRow() > 1) {
    var rows = readTable_("Workflows");
    var have = {};
    rows.forEach(function (r) { have[String(r.entity)] = true; });
    rows.forEach(function (r) {
      if (String(r.entity) !== "ZIG") return;
      ZIG_COMPANIES_.forEach(function (c) { if (!have[c]) { wf.appendRow([c, r.steps, new Date().toISOString(), "migration"]); have[c] = true; } });
    });
  }
  if (moved) logAudit_("", "system", "Moved " + moved + " Ziggi's Coffee bill(s) to WZ, SPZ or ZFT", "");
  return moved;
}
function ensureZigMigration_() {
  if (!ss_().getSheetByName("Bills")) return;
  if (String(setting_("zigCompaniesMigrated") || "") === "1") return;
  migrateZigCompanies_();
  setSetting_("zigCompaniesMigrated", "1");
}
function isCfoRole_(uid) {
  var p = liveDirectory_().people[canonId_(uid)];
  if (p) return p.role === "cfo";
  var t = users_()[uid];
  return !!t && t.role === "cfo";
}
