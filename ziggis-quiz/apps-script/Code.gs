/**
 * Ziggi's Daily Drink Quiz – Apps Script backend (its own Google Sheet; separate from the B6 audit app).
 *
 * Setup (once):
 *  1. Create a new Google Sheet ("Ziggi's Drink Quiz"), Extensions → Apps Script, paste this file + appsscript.json.
 *  2. Run setupSheet() once and approve access. It creates the tabs and a Settings tab.
 *  3. In Settings, change OWNER_PIN, WZ_PIN, SPZ_PIN from "change-me" to real PINs.
 *  4. Deploy → New deployment → Web app: Execute as "Me", Who has access "Anyone".
 *  5. Paste the /exec URL into ziggis-quiz/js/config.js (API_URL).
 *  6. Open the dashboard → Question bank → Bulk import → paste data/questions.json (and roster via Roster tab, or run seedRoster).
 *
 * Every request/response is JSON. POST bodies are text/plain JSON (no CORS preflight).
 */

var TABS = {
  Questions: ["id", "opus_id", "drink", "category", "menu_type", "sales_weight", "start_date", "end_date", "pre_launch_days", "seasonal_boost",
    "active", "source", "source_ref", "prompt", "choices", "answer_index", "explanation", "updated_at"],
  Roster: ["id", "name", "store", "position", "active", "updated_at"],
  Attempts: ["id", "date", "store", "barista_id", "barista_name", "first_pass_correct", "total", "mastered", "rounds", "duration_sec",
    "started_at", "completed_at", "question_ids", "missed_ids"],
  Misses: ["attempt_id", "date", "store", "barista_id", "barista_name", "question_id"],
  Boosts: ["id", "store", "target_type", "target", "label", "multiplier", "expires", "created_by", "created_at"],
  Settings: ["key", "value"]
};
var JSON_COLS = { choices: 1, question_ids: 1, missed_ids: 1 };
var BOOL_COLS = { active: 1, mastered: 1 };
var NUM_COLS = { sales_weight: 1, pre_launch_days: 1, seasonal_boost: 1, answer_index: 1, first_pass_correct: 1, total: 1, rounds: 1, duration_sec: 1, multiplier: 1 };
var DATE_COLS = { start_date: 1, end_date: 1, date: 1, expires: 1 };
var HISTORY_DAYS = 60, DASHBOARD_DAYS = 45;

function setupSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    var cols = TABS[name];
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight("bold");
    sh.setFrozenRows(1);
    // keep date-like text as text so "2026-12-17" doesn't turn into a Date
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat("@");
  });
  var settings = readTable_("Settings");
  var have = {}; settings.forEach(function (r) { have[r.key] = true; });
  ["OWNER_PIN", "WZ_PIN", "SPZ_PIN"].forEach(function (k) { if (!have[k]) appendRows_("Settings", [{ key: k, value: "change-me" }]); });
  return "Tabs ready. Change the PINs in Settings before sharing the link.";
}

function doGet(e) { return handle_(e && e.parameter ? e.parameter : {}); }
function doPost(e) {
  var body = {};
  try { body = JSON.parse(e && e.postData ? e.postData.contents : "{}"); } catch (err) { return json_({ ok: false, error: "Bad JSON" }); }
  return handle_(body);
}

function handle_(req) {
  try {
    var a = req.action;
    if (a === "getBootstrap") return json_(getBootstrap_());
    if (a === "getHistory") return json_(getHistory_(req.barista_id));
    if (a === "submitAttempt") return json_(withLock_(function () { return submitAttempt_(req.attempt); }));
    if (a === "checkPin") { var who = auth_(req.pin); return json_({ ok: true, role: who.role, store: who.store }); }
    var user = auth_(req.pin);
    if (a === "getDashboard") return json_(getDashboard_());
    if (a === "saveBoost") return json_(withLock_(function () { return saveBoost_(user, req.boost); }));
    if (a === "deleteBoost") return json_(withLock_(function () { return deleteBoost_(user, req.id); }));
    if (a === "upsertQuestions") return json_(withLock_(function () { return upsertQuestions_(req.questions, false); }));
    if (a === "bulkImportQuestions") return json_(withLock_(function () { return upsertQuestions_(req.questions, true); }));
    if (a === "saveRoster") return json_(withLock_(function () { return saveRoster_(req.roster); }));
    return json_({ ok: false, error: "Unknown action: " + a });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function withLock_(fn) { var l = LockService.getScriptLock(); l.waitLock(20000); try { return fn(); } finally { l.releaseLock(); } }

function settings_() { var o = {}; readTable_("Settings").forEach(function (r) { o[r.key] = String(r.value); }); return o; }
function auth_(pin) {
  var s = settings_(), p = String(pin || "").trim();
  if (!p || p === "change-me") throw new Error("Wrong PIN");
  if (p === s.OWNER_PIN) return { role: "owner", store: "ALL" };
  if (p === s.WZ_PIN) return { role: "gm", store: "WZ" };
  if (p === s.SPZ_PIN) return { role: "gm", store: "SPZ" };
  throw new Error("Wrong PIN");
}

function todayCentral_() { return Utilities.formatDate(new Date(), "America/Chicago", "yyyy-MM-dd"); }
function daysAgo_(n) { return Utilities.formatDate(new Date(Date.now() - n * 86400000), "America/Chicago", "yyyy-MM-dd"); }

// ---- table helpers
function sheet_(name) { var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name); if (!sh) throw new Error("Run setupSheet() first (missing " + name + ")"); return sh; }
function cellOut_(k, v) {
  if (v === "" || v === null || v === undefined) return JSON_COLS[k] ? [] : (NUM_COLS[k] || BOOL_COLS[k] || DATE_COLS[k] ? null : "");
  if (JSON_COLS[k]) { try { return JSON.parse(v); } catch (e) { return []; } }
  if (BOOL_COLS[k]) return v === true || String(v).toLowerCase() === "true";
  if (NUM_COLS[k]) return Number(v);
  if (DATE_COLS[k] && v instanceof Date) return Utilities.formatDate(v, "America/Chicago", "yyyy-MM-dd");
  return v;
}
function cellIn_(k, v) {
  if (v === null || v === undefined) return "";
  if (JSON_COLS[k]) return JSON.stringify(v);
  if (BOOL_COLS[k]) return v === false ? "false" : "true";
  return String(v);
}
function readTable_(name) {
  var sh = sheet_(name), vals = sh.getDataRange().getValues();
  if (vals.length < 2) return [];
  var head = vals[0];
  return vals.slice(1).filter(function (r) { return r.join("") !== ""; }).map(function (r) {
    var o = {}; head.forEach(function (h, i) { o[h] = cellOut_(h, r[i]); }); return o;
  });
}
function writeTable_(name, rows) {
  var sh = sheet_(name), cols = TABS[name];
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, cols.length).clearContent();
  if (!rows.length) return;
  sh.getRange(2, 1, rows.length, cols.length).setNumberFormat("@").setValues(rows.map(function (o) { return cols.map(function (k) { return cellIn_(k, o[k]); }); }));
}
function appendRows_(name, rows) {
  if (!rows.length) return;
  var sh = sheet_(name), cols = TABS[name];
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, cols.length).setNumberFormat("@").setValues(rows.map(function (o) { return cols.map(function (k) { return cellIn_(k, o[k]); }); }));
}

// ---- actions
function getBootstrap_() {
  return { ok: true, today: todayCentral_(), questions: readTable_("Questions"), roster: readTable_("Roster"), boosts: readTable_("Boosts") };
}
function getHistory_(baristaId) {
  if (!baristaId) throw new Error("barista_id required");
  var since = daysAgo_(HISTORY_DAYS);
  return { ok: true, attempts: readTable_("Attempts").filter(function (a) { return a.barista_id === baristaId && a.date >= since; }) };
}
function submitAttempt_(a) {
  if (!a || !a.id || !a.barista_id || !a.date || !(a.store === "WZ" || a.store === "SPZ")) throw new Error("Bad attempt");
  var exists = readTable_("Attempts").some(function (r) { return r.id === a.id; });
  if (exists) return { ok: true, duplicate: true };
  appendRows_("Attempts", [a]);
  appendRows_("Misses", (a.missed_ids || []).map(function (q) { return { attempt_id: a.id, date: a.date, store: a.store, barista_id: a.barista_id, barista_name: a.barista_name, question_id: q }; }));
  return { ok: true };
}
function getDashboard_() {
  var since = daysAgo_(DASHBOARD_DAYS);
  return { ok: true, attempts: readTable_("Attempts").filter(function (a) { return a.date >= since; }), roster: readTable_("Roster"), boosts: readTable_("Boosts") };
}
function saveBoost_(user, b) {
  if (!b || !b.id || !b.target) throw new Error("Bad boost");
  if (["WZ", "SPZ", "BOTH"].indexOf(b.store) < 0) throw new Error("Store must be WZ, SPZ or BOTH");
  if (user.role !== "owner" && !(b.store === user.store || b.store === "BOTH")) throw new Error("GMs can only boost their own store");
  var rows = readTable_("Boosts").filter(function (r) { return r.id !== b.id; });
  rows.push(b); writeTable_("Boosts", rows);
  return { ok: true };
}
function deleteBoost_(user, id) {
  var rows = readTable_("Boosts");
  var b = rows.filter(function (r) { return r.id === id; })[0];
  if (!b) return { ok: true };
  if (user.role !== "owner" && !(b.store === user.store || b.store === "BOTH")) throw new Error("GMs can only clear their own store's boosts");
  writeTable_("Boosts", rows.filter(function (r) { return r.id !== id; }));
  return { ok: true };
}
function validQuestion_(q) {
  return q && q.id && q.prompt && q.drink && q.choices && q.choices.length === 4 && Number(q.answer_index) >= 0 && Number(q.answer_index) < 4 && q.explanation;
}
/** replaceAll=true (bulk import from dashboard) writes the full bank the client sent; false upserts by id. */
function upsertQuestions_(qs, replaceAll) {
  if (!qs || !qs.length) throw new Error("No questions");
  var bad = qs.filter(function (q) { return !validQuestion_(q); }).length;
  if (bad) throw new Error(bad + " invalid question(s) – nothing saved");
  var now = new Date().toISOString();
  var rows = replaceAll ? [] : readTable_("Questions");
  var idx = {}; rows.forEach(function (r, i) { idx[r.id] = i; });
  qs.forEach(function (q) { q.updated_at = now; if (idx[q.id] !== undefined) rows[idx[q.id]] = q; else { idx[q.id] = rows.length; rows.push(q); } });
  writeTable_("Questions", rows);
  return { ok: true, count: rows.length };
}
function saveRoster_(roster) {
  if (!roster || !roster.length) throw new Error("Roster is empty");
  var now = new Date().toISOString();
  writeTable_("Roster", roster.map(function (p) { p.updated_at = now; return p; }));
  return { ok: true, count: roster.length };
}
