// Only main-app Admins may change Bills approval workflows. CFOs who are not Admins see them read-only.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";
import * as E from "../bills/js/engine.js";
import { installDom } from "./dom-harness.js";

const hubPerson = (user, stores) => ({ ok: true, user: Object.assign({ userId: "p1", name: "Sample Person", email: "p1@example.com", role: "manager", store: "WPR", admin: false, active: true, extraPermissions: [], removedPermissions: [] }, user), stores });

const HUB_TOKENS = {
  tok_admin: hubPerson({ userId: "adm", name: "Sample Admin", role: "admin", store: "ALL", admin: true }, ["WPR", "CPR", "WZ", "SPZ"]),
  tok_admin_role_only: hubPerson({ userId: "adm2", name: "Sample Admin Two", role: "Admin", store: "ALL", admin: false }, ["WPR", "CPR", "WZ", "SPZ"]),
  tok_cfo: hubPerson({ userId: "cfo1", name: "Sample CFO", role: "cfo", store: "ALL" }, ["WPR", "CPR", "WZ", "SPZ"]),
  tok_owner: hubPerson({ userId: "own1", name: "Sample Owner", role: "owner", store: "ALL" }, ["WPR", "CPR", "WZ", "SPZ"]),
  tok_senior: hubPerson({ userId: "sr1", name: "Sample Senior", role: "gm", store: "ALL", storeRoles: { WPR: "gm", CPR: "gm", WZ: "gm", SPZ: "gm" } }, ["WPR", "CPR", "WZ", "SPZ"]),
  tok_row_cfo: hubPerson({ userId: "rowcfo", name: "Sample Manager", role: "manager", storeRoles: { WPR: "manager" }, extraPermissions: ["bills"] }, [{ code: "WPR", role: "manager" }])
};

// Same fake Apps Script world as bills-gas.test.js.
function makeWorld() {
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
  const props = { HUB_SCRIPT_URL: "https://hub.example/exec" };
  const ctx = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (n) => sheets[n] || null,
        insertSheet: (n) => (sheets[n] = sheet(n)),
        getSheets: () => Object.values(sheets)
      })
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) },
    MailApp: { sendEmail() {} },
    UrlFetchApp: {
      fetch(url, opt) {
        if (String(url).startsWith("https://hub.example/exec")) {
          const req = JSON.parse(opt.payload);
          const hit = HUB_TOKENS[req.token];
          return { getResponseCode: () => 200, getContentText: () => JSON.stringify(hit || { ok: false, error: "unauthorized" }) };
        }
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true }) };
      }
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: "SHA_256" },
      Charset: { UTF_8: "UTF_8" },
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
  const call = (body, token) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(Object.assign({ token }, body)) } }).text);
  return { ctx, sheets, call };
}

const customSteps = [
  { id: "bk", name: "Bookkeeper Check", approvers: ["evan"], mode: "any" },
  { id: "cfo", name: "CFO Approval", approvers: ["chad", "joel"], mode: "any" }
];
const save = (w, token, entity = "WPR") => w.call({ action: "saveWorkflow", entity, workflow: { steps: customSteps } }, token);
const wprSteps = (w) => Array.from(w.ctx.getWorkflows().WPR.steps, s => s.id);

test("main-app Admin can save an approval workflow", () => {
  const w = makeWorld();
  const me = w.call({ action: "me" }, "tok_admin").me;
  assert.equal(me.hubAdmin, true);
  const r = save(w, "tok_admin");
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(wprSteps(w), ["bk", "cfo"]);
  const r2 = save(w, "tok_admin_role_only", "CPR");
  assert.equal(r2.ok, true, "role Admin in the main app counts as Admin: " + JSON.stringify(r2));
});

test("CFO who is not a main-app Admin cannot save an approval workflow", () => {
  const w = makeWorld();
  const me = w.call({ action: "me" }, "tok_cfo").me;
  assert.equal(me.role, "cfo");
  assert.equal(me.isAdmin, true, "CFO keeps the other CFO abilities");
  assert.equal(me.hubAdmin, false);
  const before = JSON.stringify(w.sheets.Workflows.data);
  const r = save(w, "tok_cfo");
  assert.equal(r.ok, false);
  assert.match(r.error, /Only Admins/);
  assert.equal(JSON.stringify(w.sheets.Workflows.data), before, "nothing was written");
  assert.equal(w.call({ action: "workflows" }, "tok_cfo").ok, true, "CFO can still view the workflows");

  const owner = save(w, "tok_owner");
  assert.equal(owner.ok, false, "an owner mapped to the CFO role is not a main-app Admin");
});

test("a Bills Users tab override to CFO does not allow saving workflows", () => {
  const w = makeWorld();
  w.sheets.Users.appendRow(["rowcfo", "Sample", "Sample", "cfo", "WPR", "", "rowcfo@example.com", false, "", false, false, true, "WPR,CPR,ZIG,B6"]);
  const me = w.call({ action: "me" }, "tok_row_cfo").me;
  assert.equal(String(me.role).toLowerCase(), "cfo");
  assert.equal(me.hubAdmin, false);
  assert.equal(save(w, "tok_row_cfo").ok, false);
  assert.deepEqual(wprSteps(w), ["gm", "cfo"]);
});

test("Senior Management cannot save an approval workflow but can view it", () => {
  const w = makeWorld();
  const me = w.call({ action: "me" }, "tok_senior");
  assert.equal(me.ok, true, "Senior Management has Bills");
  assert.equal(me.me.hubAdmin, false);
  const r = save(w, "tok_senior");
  assert.equal(r.ok, false);
  assert.deepEqual(wprSteps(w), ["gm", "cfo"]);
  const view = w.call({ action: "workflows" }, "tok_senior");
  assert.equal(view.ok, true);
  assert.deepEqual(Object.keys(view.workflows), ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"]);
});

test("saveWorkflow without a signed-in main-app user is refused", () => {
  const w = makeWorld();
  const r = w.ctx.saveWorkflow("WPR", { steps: customSteps }, "chad", null);
  assert.equal(r.ok, false);
});

test("canEditWorkflows: live accounts follow hubAdmin; local demo keeps its old rule", () => {
  assert.equal(E.canEditWorkflows({ role: "cfo", isAdmin: true, hubAdmin: true }, true), true);
  assert.equal(E.canEditWorkflows({ role: "cfo", isAdmin: true, hubAdmin: false }, true), false);
  assert.equal(E.canEditWorkflows({ role: "gm", hubAdmin: false }, true), false);
  assert.equal(E.canEditWorkflows({ role: "cfo", isAdmin: true }, true), false, "live account without hubAdmin is not treated as Admin");
  assert.equal(E.canEditWorkflows({ role: "cfo" }, false), true, "demo CFO account");
  assert.equal(E.canEditWorkflows({ role: "gm" }, false), false);
  assert.equal(E.canEditWorkflows(null, true), false);
});

test("Approval workflows screen shows the editor only to a main-app Admin", async () => {
  const saved = { document: globalThis.document, window: globalThis.window, localStorage: globalThis.localStorage, location: globalThis.location, fetch: globalThis.fetch };
  const document = installDom();
  const store = new Map([["b6audit.token", "tok-1"]]);
  const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  define("localStorage", { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) });
  define("location", { hostname: "app.example", hash: "#/bills/alerts" });
  if (!globalThis.window) define("window", globalThis);
  let reply;
  define("fetch", async () => ({ ok: true, status: 200, json: async () => reply, text: async () => JSON.stringify(reply) }));
  const boot = (me) => ({ ok: true, me, bills: [], vendors: [], prefs: {}, users: [], workflows: {}, nextBillNumber: 5008 });
  try {
    const { openBills, resetBills } = await import("../bills/js/app.js");
    const host = document.createElement("div");
    const show = async (me) => {
      resetBills();
      reply = boot(me);
      await openBills(host, { billsView: "workflows" });
      const body = host.querySelector(".bills-body");
      return body ? body.innerHTML : host.innerHTML;
    };
    const admin = await show({ id: "adm", name: "Sample Admin", role: "cfo", isAdmin: true, hubAdmin: true, entities: ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"] });
    assert.match(admin, /Approval workflows/);
    assert.match(admin, /data-act="wfSave"/, "Admin sees Save Workflow");

    const cfo = await show({ id: "cfo1", name: "Sample CFO", role: "cfo", isAdmin: true, hubAdmin: false, entities: ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"] });
    assert.match(cfo, /Approval workflows/);
    assert.doesNotMatch(cfo, /data-act="wfSave"|data-act="wfAdd"|data-act="wfReset"/, "CFO sees read-only steps");
    assert.match(cfo, /Only Admins can change approval workflows/);

    const senior = await show({ id: "sr1", name: "Sample Senior", role: "gm", isAdmin: false, hubAdmin: false, entities: ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"] });
    assert.doesNotMatch(senior, /data-act="wfSave"/);
    assert.match(senior, /approval path/);
  } finally {
    Object.keys(saved).forEach((name) => define(name, saved[name]));
  }
});
