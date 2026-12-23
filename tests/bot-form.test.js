// "This is a bot" on Users -> Add someone hides the email, password, and Admin options,
// and a bot that covers every store can be picked for B6 Management Group.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";
import { installDom } from "./dom-harness.js";
import { grantableCapabilities } from "../js/roles.js";
import { renderPeople } from "../js/users.js";

const PHOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function mount(sent) {
  const doc = installDom();
  const box = doc.createElement("div");
  doc.body.appendChild(box);
  renderPeople(box, { editor: {
    admin: true, userId: "admin-1", grantablePermissions: grantableCapabilities({ admin: true, role: "admin" }),
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville", canEdit: true }, { code: "CPR", label: "Pizza Ranch Cottleville", canEdit: true },
      { code: "WZ", label: "Ziggi's Wentzville", canEdit: true }, { code: "SPZ", label: "Ziggi's St. Peters", canEdit: true }],
  }, users: [] }, async () => {}, { request: async (action, payload) => { sent.push({ action, payload }); return { ok: true, invite_sent: true }; }, readFile: async () => PHOTO });
  return { doc, box, form: box.querySelector("form") };
}

test("checking This is a bot hides Email, temporary password options, and Admin; unchecking restores them", async () => {
  const sent = [];
  const { box, form } = mount(sent);
  const bot = box.querySelector("#newUserBot");
  const emailField = box.querySelector("#newUserEmail").closest(".field");
  const adminLabel = box.querySelector("#newUserAdmin").closest("label");
  const pw = form.querySelector(".password-mode");
  const must = box.querySelector("#newUserMustChange").closest("label");
  const storeNote = box.querySelector("#botStoreNote");
  assert.equal(emailField.hidden, false);
  assert.equal(storeNote.hidden, true, "store note hidden for a person");

  box.querySelector("#newUserAdmin").checked = true;
  bot.checked = true;
  bot.dispatchEvent({ type: "change" });
  assert.equal(emailField.hidden, true, "Email hidden");
  assert.equal(pw.hidden, true, "temporary password hidden");
  assert.equal(must.hidden, true, "must-change hidden");
  assert.equal(adminLabel.hidden, true, "Admin hidden");
  assert.equal(box.querySelector("#newUserAdmin").checked, false);
  assert.equal(storeNote.hidden, false, "store note shown for a bot");
  assert.match(storeNote.textContent, /all companies, including B6 Management Group/);

  box.querySelector("#newUserName").value = "Sample Bot";
  form.dispatchEvent({ type: "submit", preventDefault() {} });
  await new Promise(r => setTimeout(r, 20));
  const add = sent.find(s => s.action === "addUser");
  assert.ok(add, "bot saved");
  assert.equal(add.payload.bot, true);
  assert.equal(add.payload.email, undefined);
  assert.notEqual(add.payload.admin, true, "a bot is never an Admin");

  // The fake DOM cannot deliver the reset's change event, so re-render the form for the restore checks.
  const fresh = mount([]);
  const box2 = fresh.box;
  const emailField2 = box2.querySelector("#newUserEmail").closest(".field");
  const adminLabel2 = box2.querySelector("#newUserAdmin").closest("label");
  const pw2 = fresh.form.querySelector(".password-mode");
  const must2 = box2.querySelector("#newUserMustChange").closest("label");
  const storeNote2 = box2.querySelector("#botStoreNote");
  const bot2 = box2.querySelector("#newUserBot");

  bot2.checked = true; bot2.dispatchEvent({ type: "change" });
  bot2.checked = false; bot2.dispatchEvent({ type: "change" });
  assert.equal(emailField2.hidden, false);
  assert.equal(pw2.hidden, false);
  assert.equal(must2.hidden, false);
  assert.equal(adminLabel2.hidden, false);
  assert.equal(box2.querySelector("#newUserEmail").disabled, false);
  assert.equal(box2.querySelector("#newUserEmail").required, true);
  assert.equal(storeNote2.hidden, true);
});

const SECRET = "directory-secret-for-tests-only-1234";
const hubUser = (u) => Object.assign({ name: "Sample", role: "team", store: "ALL", admin: false, storeRoles: {}, extraPermissions: ["bills"], removedPermissions: [], active: true, bot: false }, u);

test("a bot that covers every store gets B6 Management Group; a bot limited to some stores stays limited", () => {
  const dir = [
    hubUser({ userId: "u-admin", name: "Sample Admin", role: "admin", admin: true }),
    hubUser({ userId: "u-bot-all", name: "Sample All Bot", store: "ALL", bot: true }),
    hubUser({ userId: "u-bot-each", name: "Sample Every Store Bot", store: "", storeRoles: { WPR: "team", CPR: "team", WZ: "team", SPZ: "team" }, bot: true }),
    hubUser({ userId: "u-bot-wz", name: "Sample WZ Bot", store: "WZ", storeRoles: { WZ: "team" }, bot: true }),
    hubUser({ userId: "u-person-all", name: "Sample Team Person", store: "ALL" }),
  ];
  const sheets = {};
  function sheet() {
    const data = [];
    const range = (r, c, nr, nc) => ({
      setValues(v) { for (let i = 0; i < nr; i++) { data[r - 1 + i] = data[r - 1 + i] || []; for (let j = 0; j < nc; j++) data[r - 1 + i][c - 1 + j] = v[i][j]; } return this; },
      setValue(v) { data[r - 1] = data[r - 1] || []; data[r - 1][c - 1] = v; return this; },
      setFontWeight() { return this; },
      getValues() { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push((data[r - 1 + i] || [])[c - 1 + j] ?? ""); out.push(row); } return out; },
      clearContent() {},
    });
    return { data, getRange: range, setFrozenRows() {}, appendRow(row) { data.push(row.slice()); },
      getLastRow() { let n = data.length; while (n > 0 && (!data[n - 1] || data[n - 1].join("") === "")) n--; return n; },
      getLastColumn() { return 30; } };
  }
  const props = { HUB_SCRIPT_URL: "https://hub.example/exec", BILLS_DIRECTORY_SECRET: SECRET };
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = sheet()), getSheets: () => Object.values(sheets) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) },
    MailApp: { sendEmail() {} },
    UrlFetchApp: { fetch(url, opt) { const req = JSON.parse(opt.payload || "{}");
      if (req.action === "billsDirectory") return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true, users: dir }) };
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true, user: dir[0], stores: ["WPR", "CPR", "WZ", "SPZ"] }) }; } },
    Utilities: { DigestAlgorithm: { SHA_256: "SHA_256" }, Charset: { UTF_8: "UTF_8" },
      computeDigest: (a, s) => Array.from(crypto.createHash("sha256").update(String(s)).digest()).map(b => (b > 127 ? b - 256 : b)),
      formatDate: d => new Date(d).toISOString(), getUuid: () => "uuid", computeHmacSha256Signature: () => [1] },
    ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => ({ timeBased: () => ({ everyHours: () => ({ create() {} }) }) }) },
    DriveApp: {}, console, JSON, Date, String, Number, Object, Array, Math,
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL("../bills/apps-script/Code.gs", import.meta.url), "utf8"), ctx);
  ctx.setupBillsSheet();
  const people = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: "bootstrap", token: "tok" }) } }).text).directory.people;
  const ents = id => Array.from(people.find(p => p.id === id).entities);
  assert.deepEqual(ents("u-bot-all"), ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"]);
  assert.deepEqual(ents("u-bot-each"), ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"]);
  assert.deepEqual(ents("u-bot-wz"), ["WZ", "ZFT"]);
  assert.ok(!ents("u-person-all").includes("B6"), "a person with the same stores is unchanged");
});
