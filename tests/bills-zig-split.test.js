import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";
import * as E from "../bills/js/engine.js";

const SECRET = "directory-secret-for-tests-only-1234";
const hubUser = (u) => Object.assign({ name: "Sample", role: "manager", store: "ALL", admin: false, storeRoles: {}, extraPermissions: [], removedPermissions: [], active: true, bot: false }, u);
const DIRECTORY = [
  hubUser({ userId: "u-admin", name: "Sample Admin", role: "admin", admin: true }),
  hubUser({ userId: "u-wz", name: "Sample WZ Lead", role: "gm", store: "WZ", storeRoles: { WZ: "gm" } }),
  hubUser({ userId: "u-spz", name: "Sample SPZ Lead", role: "gm", store: "SPZ", storeRoles: { SPZ: "gm" } })
];
const TOKENS = {
  tok_admin: { ok: true, user: hubUser({ userId: "u-admin", name: "Sample Admin", role: "admin", admin: true }), stores: ["WPR", "CPR", "WZ", "SPZ"] },
  tok_wz: { ok: true, user: hubUser({ userId: "u-wz", name: "Sample WZ Lead", role: "gm", store: "WZ", storeRoles: { WZ: "gm" } }), stores: ["WZ"] },
  tok_spz: { ok: true, user: hubUser({ userId: "u-spz", name: "Sample SPZ Lead", role: "gm", store: "SPZ", storeRoles: { SPZ: "gm" } }), stores: ["SPZ"] }
};

function makeWorld() {
  const sheets = {};
  function sheet(name) {
    const data = [];
    const range = (r, c, nr, nc) => ({
      setValues(v) { for (let i = 0; i < nr; i++) { data[r - 1 + i] = data[r - 1 + i] || []; for (let j = 0; j < nc; j++) data[r - 1 + i][c - 1 + j] = v[i][j]; } return this; },
      setFontWeight() { return this; },
      getValues() { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push((data[r - 1 + i] || [])[c - 1 + j] ?? ""); out.push(row); } return out; },
      setValue(v) { data[r - 1] = data[r - 1] || []; data[r - 1][c - 1] = v; return this; },
      clearContent() { for (let i = 0; i < nr; i++) if (data[r - 1 + i]) for (let j = 0; j < nc; j++) data[r - 1 + i][c - 1 + j] = ""; return this; }
    });
    return {
      name, data, getRange: range, setFrozenRows() {},
      appendRow(row) { data.push(row.slice()); },
      getLastRow() { let n = data.length; while (n > 0 && (!data[n - 1] || data[n - 1].join("") === "")) n--; return n; },
      getLastColumn() { let m = 0; for (const row of data) if (row && row.length > m) m = row.length; return m; }
    };
  }
  const props = { HUB_SCRIPT_URL: "https://hub.example/exec", BILLS_DIRECTORY_SECRET: SECRET };
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = sheet(n)), getSheets: () => Object.values(sheets) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) },
    MailApp: { sendEmail() {} },
    UrlFetchApp: {
      fetch(url, opt) {
        const req = JSON.parse((opt && opt.payload) || "{}");
        if (req.action === "billsDirectory") return { getResponseCode: () => 200, getContentText: () => JSON.stringify(req.secret === SECRET ? { ok: true, users: DIRECTORY } : { ok: false }) };
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify(TOKENS[req.token] || { ok: false }) };
      }
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: "SHA_256" }, Charset: { UTF_8: "UTF_8" },
      computeDigest: (alg, s) => Array.from(crypto.createHash("sha256").update(String(s)).digest()).map(b => (b > 127 ? b - 256 : b)),
      formatDate: (d) => new Date(d).toISOString(),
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
  const raw = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  const call = (body, token = "tok_admin") => raw(Object.assign({ token }, body));
  return { ctx, sheets, props, call };
}

// Turn a fresh sheet back into the old combined-Ziggi's layout.
function oldZigWorld() {
  const w = makeWorld();
  const wf = w.sheets.Workflows;
  wf.data = [wf.data[0], ...wf.data.slice(1).filter(r => !["WZ", "SPZ", "ZFT"].includes(r[0]))];
  wf.appendRow(["ZIG", JSON.stringify([
    { id: "gm", name: "GM Approval", approvers: ["store_gm"], mode: "any" },
    { id: "cfo", name: "CFO Approval", approvers: ["u-admin"], mode: "any" }
  ]), "", "old"]);
  const put = (b) => w.ctx.writeBill_(b);
  put({ id: "B-1", entity: "ZIG", storeClass: "100 Wilmer Meadows (WZ)", amount: 10, vendorName: "Sample A", status: "pending_gm", audit: [] });
  put({ id: "B-2", entity: "ZIG", storeClass: "661 Salt Lick (SPZ)", amount: 20, vendorName: "Sample B", status: "paid", audit: [] });
  put({ id: "B-3", entity: "ZIG", storeClass: "ZFT (Food Truck)", amount: 30, vendorName: "Sample C", status: "approved", audit: [] });
  put({ id: "B-4", entity: "ZIG", shortcut: "split", splits: [{ storeClass: "661 Salt Lick (SPZ)", amount: 70 }, { storeClass: "100 Wilmer Meadows (WZ)", amount: 30 }], amount: 100, vendorName: "Sample D", status: "pending_cfo", audit: [] });
  w.sheets.Vendors.appendRow(["vz1", "ZIG", "Sample Ziggi Vendor", "", true]);
  w.ctx.setSetting_("zigCompaniesMigrated", "");
  return w;
}

test("old ZIG bills move to WZ, SPZ or ZFT by store/class; split bills go to the larger share", () => {
  const w = oldZigWorld();
  const bills = Object.fromEntries(w.call({ action: "bootstrap" }).bills.map(b => [b.id, b]));
  assert.equal(bills["B-1"].entity, "WZ");
  assert.equal(bills["B-2"].entity, "SPZ");
  assert.equal(bills["B-3"].entity, "ZFT");
  assert.equal(bills["B-4"].entity, "SPZ");
  assert.equal(bills["B-4"].splits.length, 2, "split lines are kept");
  assert.match(bills["B-4"].audit.at(-1).action, /shared or unknown/);
  assert.equal(bills["B-2"].status, "paid");
});

test("the old Ziggi's workflow is copied to WZ, SPZ and ZFT, with store_gm turned into that company's people", () => {
  const w = oldZigWorld();
  const wf = w.call({ action: "bootstrap" }).workflows;
  assert.deepEqual(Object.keys(wf).sort(), ["B6", "CPR", "SPZ", "WPR", "WZ", "ZFT"]);
  assert.deepEqual(Array.from(wf.WZ.steps[0].approvers), ["trey"]);
  assert.deepEqual(Array.from(wf.SPZ.steps[0].approvers), ["carter"]);
  assert.deepEqual(Array.from(wf.ZFT.steps[0].approvers), ["trey", "carter"]);
  for (const c of ["WZ", "SPZ", "ZFT"]) assert.equal(wf[c].steps[1].name, "CFO Approval");
  const vendors = w.sheets.Vendors.data.filter(r => r[2] === "Sample Ziggi Vendor").map(r => r[1]).sort();
  assert.deepEqual(vendors, ["SPZ", "WZ", "ZFT", "ZIG"]);
  // Running setup again changes nothing.
  const before = JSON.stringify(w.sheets.Bills.data);
  w.ctx.setupBillsSheet();
  assert.equal(JSON.stringify(w.sheets.Bills.data), before);
});

test("Bills access follows stores: WZ sees WZ and the food truck, not SPZ", () => {
  const w = makeWorld();
  assert.deepEqual(Array.from(w.call({ action: "me" }, "tok_wz").me.entities), ["WZ", "ZFT"]);
  assert.deepEqual(Array.from(w.call({ action: "me" }, "tok_spz").me.entities), ["SPZ", "ZFT"]);
  const r = w.call({ action: "saveBill", bill: { id: "B-50", entity: "SPZ", vendorName: "Sample", amount: 5 } }, "tok_wz");
  assert.equal(r.ok, false);
  const z = w.call({ action: "saveBill", bill: { id: "B-51", entity: "ZIG", vendorName: "Sample", amount: 5 } });
  assert.equal(z.ok, false, "no new bills in the old combined company");
  assert.equal(w.call({ action: "saveWorkflow", entity: "ZIG", workflow: { steps: [{ id: "a", name: "A", approvers: ["u-admin"] }] } }).ok, false);
});

test("bookkeeper handoff: WZ, SPZ and ZFT all post to the one Ziggi's QuickBooks company with their own class", () => {
  const w = makeWorld();
  const qb = "Ziggi's Coffee (JACK of Diamonds Java, LLC)";
  for (const [ent, cls] of [["WZ", "100 Wilmer Meadows (WZ)"], ["SPZ", "661 Salt Lick (SPZ)"], ["ZFT", "ZFT (Food Truck)"]]) {
    const p = w.ctx.evanPayload_({ id: "B-9", entity: ent, amount: 12, vendorName: "Sample", status: "approved", audit: [] });
    assert.equal(p.entity, qb, ent);
    assert.equal(p.store_class, cls, ent);
  }
  assert.equal(w.ctx.evanPayload_({ id: "B-8", entity: "WPR", storeClass: "Fun Zone", amount: 1, audit: [] }).entity, "Wentzville Pizza Ranch (B6 Ranch Prime, LLC)");
  assert.equal(E.quickBooksCompany("WZ"), qb);
  assert.equal(E.quickBooksCompany("ZFT"), qb);
});

test("engine: demo data saved under the old ZIG company moves to WZ, SPZ or ZFT", () => {
  const bills = [{ entity: "ZIG", storeClass: "ZFT (Food Truck)" }, { entity: "ZIG", splits: [{ storeClass: "100 Wilmer Meadows (WZ)", amount: 80 }, { storeClass: "661 Salt Lick (SPZ)", amount: 20 }] }];
  const out = E.migrateDemoZig(bills, [{ id: "z1", entity: "ZIG", name: "Sample" }]);
  assert.deepEqual(out.bills.map(b => b.entity), ["ZFT", "WZ"]);
  assert.deepEqual(out.vendors.map(v => v.entity), ["WZ", "SPZ", "ZFT"]);
  assert.deepEqual(E.ENTITY_IDS, ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"]);
});
