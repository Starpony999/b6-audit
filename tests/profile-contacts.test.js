// Bills notifications use the main-app account email and profile mobile number.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";

const SECRET = "directory-secret-for-tests-only-1234";
const hubUser = (u) => Object.assign({ name: "Sample", role: "manager", store: "ALL", admin: false, storeRoles: {}, extraPermissions: ["bills"], removedPermissions: [], active: true, bot: false }, u);
const DIRECTORY = [
  hubUser({ userId: "u-admin", name: "Sample Admin", role: "admin", admin: true, email: "admin.sample@example.com", mobile: "(555) 010-0111" }),
  hubUser({ userId: "u-fin", name: "Sample Finance Lead", email: "finance.sample@example.com", mobile: "(555) 010-0122" }),
  hubUser({ userId: "u-gm", name: "Sample Manager", email: "manager.sample@example.com", mobile: "" })
];
const TOKENS = {
  tok_admin: { ok: true, user: hubUser({ userId: "u-admin", name: "Sample Admin", role: "admin", admin: true }), stores: ["WPR", "CPR", "WZ", "SPZ"] },
  tok_fin: { ok: true, user: hubUser({ userId: "u-fin", name: "Sample Finance Lead" }), stores: ["WPR", "CPR", "WZ", "SPZ"] },
  tok_gm: { ok: true, user: hubUser({ userId: "u-gm", name: "Sample Manager" }), stores: ["WPR"] }
};

function world() {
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
  const props = { HUB_SCRIPT_URL: "https://hub.example/exec", BILLS_DIRECTORY_SECRET: SECRET };
  const carries = [];
  const cacheStore = {};
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = sheet(n)), getSheets: () => Object.values(sheets) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; } }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cacheStore[k] ?? null, put: (k, v) => { cacheStore[k] = v; }, remove() {} }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) },
    MailApp: { sendEmail() {} },
    UrlFetchApp: { fetch(url, opt) {
      const req = JSON.parse((opt && opt.payload) || "{}");
      if (req.action === "billsDirectory") return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true, users: DIRECTORY }) };
      if (req.action === "billsCarryMobile") { carries.push(req); return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true, carried: true }) }; }
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify(TOKENS[req.token] || { ok: false }) };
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
  const call = (body, token = "tok_admin") => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(Object.assign({ token }, body)) } }).text);
  return { ctx, sheets, carries, call };
}

test("profile email and mobile are used; older Bills values fill in only when the profile has none", () => {
  const w = world();
  w.sheets.NotifyPrefs.appendRow(["u-fin", true, "old.bills.fin@example.com", true, "(555) 010-0199", false, ""]);
  w.sheets.NotifyPrefs.appendRow(["u-gm", true, "", true, "(555) 010-0133", false, ""]);
  const us = w.ctx.users_();
  assert.equal(us["u-fin"].email, "finance.sample@example.com", "main-app account email wins");
  assert.equal(us["u-fin"].phone, "(555) 010-0122", "profile mobile wins");
  assert.equal(us["u-gm"].email, "manager.sample@example.com");
  assert.equal(us["u-gm"].phone, "(555) 010-0133", "old Bills mobile used when profile has none");
  assert.deepEqual(Array.from(w.ctx.channelsFor_(us["u-gm"])), ["email", "sms"]);
  const carry = w.carries.find(c => c.userId === "u-gm");
  assert.ok(carry, "old mobile is carried to the profile");
  assert.equal(carry.mobile, "(555) 010-0133");
  assert.equal(carry.secret, SECRET);
  assert.ok(!w.carries.some(c => c.userId === "u-fin"), "profile with a mobile is not overwritten");
});

test("saving notification switches keeps an older Bills mobile number", () => {
  const w = world();
  w.sheets.NotifyPrefs.appendRow(["u-gm", true, "", true, "(555) 010-0133", false, ""]);
  const r = w.call({ action: "savePrefs", userId: "u-gm", prefs: { emailOn: false, smsOn: true, digest: true } }, "tok_gm");
  assert.equal(r.ok, true, JSON.stringify(r));
  const row = w.sheets.NotifyPrefs.data.find(x => x[0] === "u-gm");
  assert.equal(row[4], "(555) 010-0133");
  assert.equal(row[1], false);
});

test("bootstrap shows a person only their own email and mobile, even for an Admin", () => {
  const w = world();
  const admin = w.call({ action: "bootstrap" }, "tok_admin");
  assert.equal(admin.ok, true, JSON.stringify(admin).slice(0, 200));
  assert.equal(admin.prefs["u-admin"].email, "admin.sample@example.com");
  for (const k of Object.keys(admin.prefs)) if (k !== "u-admin") {
    assert.equal(admin.prefs[k].email, "", k);
    assert.equal(admin.prefs[k].phone, "", k);
  }
  const text = JSON.stringify(admin);
  assert.ok(!text.includes("finance.sample@example.com"));
  assert.ok(!text.includes("555) 010-0122"));
  const fin = w.call({ action: "bootstrap" }, "tok_fin");
  assert.equal(fin.prefs["u-fin"].phone, "(555) 010-0122");
});

test("Notifications screen and profile have the new fields", () => {
  const app = fs.readFileSync(new URL("../bills/js/app.js", import.meta.url), "utf8");
  assert.ok(!app.includes('data-pref="email"'));
  assert.ok(!app.includes('data-pref="phone"'));
  assert.ok(app.includes('data-pref="emailOn"') && app.includes('data-pref="smsOn"'));
  assert.ok(app.includes("No mobile number is on your profile"));
  const settings = fs.readFileSync(new URL("../js/settings.js", import.meta.url), "utf8");
  assert.ok(settings.includes("settingsMobile"));
});

import { createHarness } from "./gas-harness.js";

test("main app: a person saves their own profile mobile; Bills can carry an old mobile only to an empty profile", () => {
  const h = createHarness();
  const boot = h.call({ action: "bootstrapAdmin", name: "Admin", email: "admin@example.com", password: "sample-password-1", passwordConfirm: "sample-password-1", bootstrapSecret: "setup-phrase-for-tests-only" });
  const admin = boot.token ? boot : h.call({ action: "login", email: "admin@example.com", password: "sample-password-1" });
  assert.ok(admin.token, JSON.stringify(boot));
  const me = h.call({ action: "me", token: admin.token });
  const uid = me.user.userId;
  assert.equal(h.call({ action: "setOwnMobile", mobile: "(555) 010-0111" }).ok, false, "needs sign-in");
  const saved = h.call({ action: "setOwnMobile", token: admin.token, mobile: "(555) 010-0111" });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  assert.equal(saved.user.mobile, "(555) 010-0111");
  assert.equal(h.call({ action: "setOwnMobile", token: admin.token, mobile: "call me" }).ok, false);
  h.props.BILLS_DIRECTORY_SECRET = SECRET;
  assert.equal(h.call({ action: "billsCarryMobile", secret: "wrong", userId: uid, mobile: "(555) 010-0155" }).ok, false);
  const kept = h.call({ action: "billsCarryMobile", secret: SECRET, userId: uid, mobile: "(555) 010-0155" });
  assert.equal(kept.carried, false, "profile already has a mobile");
  assert.equal(h.call({ action: "me", token: admin.token }).user.mobile, "(555) 010-0111");
  h.call({ action: "setOwnMobile", token: admin.token, mobile: "" });
  const carried = h.call({ action: "billsCarryMobile", secret: SECRET, userId: uid, mobile: "(555) 010-0155" });
  assert.equal(carried.carried, true);
  assert.equal(h.call({ action: "me", token: admin.token }).user.mobile, "(555) 010-0155");
  const dir = h.call({ action: "billsDirectory", secret: SECRET });
  assert.equal(dir.users.find(u => u.userId === uid).mobile, "(555) 010-0155");
});

test("Notifications links to the profile Mobile number card", async () => {
  const app = fs.readFileSync(new URL("../bills/js/app.js", import.meta.url), "utf8");
  assert.ok(app.includes("Add a mobile number on your profile</a>"));
  assert.ok(app.includes("Change it on your profile</a>"));
  assert.equal((app.match(/href="#\/settings\?section=mobile"/g) || []).length, 2);
  const { routeFromHash, hashForRoute } = await import("../js/routes.js");
  assert.equal(routeFromHash("#/settings?section=mobile").section, "mobile");
  assert.equal(hashForRoute({ name: "settings", section: "mobile" }), "#/settings?section=mobile");
  const settings = fs.readFileSync(new URL("../js/settings.js", import.meta.url), "utf8");
  assert.ok(settings.includes('ctx.section === "mobile"'));
});
