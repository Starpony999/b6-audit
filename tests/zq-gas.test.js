// Runs apps-script/Code.gs in a fake Apps Script world (in-memory Sheet).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function makeWorld() {
  const sheets = {};
  function sheet(name) {
    const data = [];
    const range = (r, c, nr, nc) => ({
      setValues(v) { for (let i = 0; i < nr; i++) { data[r - 1 + i] = data[r - 1 + i] || []; for (let j = 0; j < nc; j++) data[r - 1 + i][c - 1 + j] = v[i][j]; } return this; },
      clearContent() { for (let i = 0; i < nr; i++) if (data[r - 1 + i]) for (let j = 0; j < nc; j++) data[r - 1 + i][c - 1 + j] = ""; return this; },
      setFontWeight() { return this; }, setNumberFormat() { return this; }
    });
    return {
      name, data,
      getRange: range, setFrozenRows() {}, getMaxRows: () => 1000,
      getLastRow() { let n = data.length; while (n > 0 && (!data[n - 1] || data[n - 1].join("") === "")) n--; return n; },
      getDataRange() { const self = this; return { getValues: () => data.slice(0, self.getLastRow()).map(r => r.slice()) }; }
    };
  }
  const ss = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = sheet(n)) };
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: s => ({ text: s, setMimeType() { return this; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { formatDate: (d) => new Date(d.getTime() - 6 * 3600000).toISOString().slice(0, 10) },
    JSON, Date, String, Number, Object, Array, Math
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL("../ziggis-quiz/apps-script/Code.gs", import.meta.url), "utf8"), ctx);
  const call = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  const get = (params) => JSON.parse(ctx.doGet({ parameter: params }).text);
  return { ctx, sheets, call, get };
}

const q = (id) => ({ id, drink: "Latte", category: "Shots", menu_type: "core", sales_weight: 2, start_date: null, end_date: null, pre_launch_days: 7, seasonal_boost: 1, active: true, source: "Manual", source_ref: "", prompt: "P " + id, choices: ["1", "2", "3", "4"], answer_index: 1, explanation: "E" });

function ready() {
  const w = makeWorld();
  w.ctx.setupSheet();
  const set = w.sheets.Settings.data;
  set[1][1] = "9999"; set[2][1] = "1111"; set[3][1] = "2222";
  return w;
}

test("setupSheet creates every tab and placeholder PINs that cannot log in", () => {
  const w = makeWorld();
  w.ctx.setupSheet();
  for (const t of ["Questions", "Roster", "Attempts", "Misses", "Boosts", "Settings"]) assert.ok(w.sheets[t], t);
  assert.equal(w.call({ action: "checkPin", pin: "change-me" }).ok, false);
  w.ctx.setupSheet(); // running twice doesn't duplicate settings
  assert.equal(w.sheets.Settings.getLastRow(), 4);
});

test("PIN roles, and admin actions refuse a wrong PIN", () => {
  const w = ready();
  assert.deepEqual(w.call({ action: "checkPin", pin: "9999" }), { ok: true, role: "owner", store: "ALL" });
  assert.equal(w.call({ action: "checkPin", pin: "1111" }).store, "WZ");
  assert.equal(w.call({ action: "getDashboard", pin: "0000" }).ok, false);
  assert.equal(w.call({ action: "bulkImportQuestions", pin: "", questions: [q("a")] }).ok, false);
});

test("questions round-trip with arrays, numbers, booleans and null dates", () => {
  const w = ready();
  assert.equal(w.call({ action: "bulkImportQuestions", pin: "9999", questions: [q("a"), q("b")] }).count, 2);
  assert.equal(w.call({ action: "upsertQuestions", pin: "9999", questions: [{ ...q("b"), explanation: "new" }, q("c")] }).count, 3);
  const b = w.get({ action: "getBootstrap" });
  assert.equal(b.questions.length, 3);
  const qb = b.questions.find(x => x.id === "b");
  assert.equal(qb.explanation, "new"); assert.deepEqual(qb.choices, ["1", "2", "3", "4"]); assert.equal(qb.answer_index, 1);
  assert.equal(qb.active, true); assert.equal(qb.sales_weight, 2); assert.equal(qb.end_date, null);
  assert.equal(w.call({ action: "upsertQuestions", pin: "9999", questions: [{ ...q("d"), choices: ["1"] }] }).ok, false, "invalid rejected");
});

test("attempts save once, feed history and dashboard, and log misses", () => {
  const w = ready();
  const today = new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10);
  const a = { id: "WZ-amy-" + today + "-1", date: today, store: "WZ", barista_id: "amy", barista_name: "Amy", first_pass_correct: 8, total: 10, mastered: true, rounds: 2, duration_sec: 120, started_at: "s", completed_at: "c", question_ids: ["a", "b"], missed_ids: ["a", "b"] };
  assert.ok(w.call({ action: "submitAttempt", attempt: a }).ok);
  assert.equal(w.call({ action: "submitAttempt", attempt: a }).duplicate, true);
  assert.equal(w.call({ action: "submitAttempt", attempt: { ...a, store: "XX" } }).ok, false);
  const h = w.get({ action: "getHistory", barista_id: "amy" });
  assert.equal(h.attempts.length, 1); assert.deepEqual(h.attempts[0].missed_ids, ["a", "b"]); assert.equal(h.attempts[0].mastered, true);
  assert.equal(w.get({ action: "getHistory", barista_id: "ben" }).attempts.length, 0);
  assert.equal(w.sheets.Misses.getLastRow(), 3);
  assert.equal(w.call({ action: "getDashboard", pin: "1111" }).attempts.length, 1);
});

test("GM boosts are limited to their store; owner can do any", () => {
  const w = ready();
  const b = { id: "b1", store: "WZ", target_type: "drink", target: "Turtle", label: "Turtle", multiplier: 3, expires: "2026-12-31", created_by: "GM WZ", created_at: "now" };
  assert.ok(w.call({ action: "saveBoost", pin: "1111", boost: b }).ok);
  assert.equal(w.call({ action: "saveBoost", pin: "2222", boost: { ...b, id: "b2" } }).ok, false, "SPZ GM can't boost WZ");
  assert.ok(w.call({ action: "saveBoost", pin: "2222", boost: { ...b, id: "b3", store: "SPZ" } }).ok);
  assert.equal(w.call({ action: "deleteBoost", pin: "2222", id: "b1" }).ok, false);
  assert.ok(w.call({ action: "saveBoost", pin: "9999", boost: { ...b, id: "b4", store: "BOTH" } }).ok);
  let boosts = w.get({ action: "getBootstrap" }).boosts;
  assert.deepEqual(boosts.map(x => x.id).sort(), ["b1", "b3", "b4"]);
  assert.equal(boosts.find(x => x.id === "b1").multiplier, 3);
  assert.ok(w.call({ action: "deleteBoost", pin: "1111", id: "b1" }).ok);
  boosts = w.get({ action: "getBootstrap" }).boosts;
  assert.deepEqual(boosts.map(x => x.id).sort(), ["b3", "b4"]);
});

test("roster saves and loads", () => {
  const w = ready();
  assert.ok(w.call({ action: "saveRoster", pin: "9999", roster: [{ id: "amy", name: "Amy", store: "WZ", position: "", active: true }, { id: "ben", name: "Ben", store: "SPZ", position: "", active: false }] }).ok);
  const r = w.get({ action: "getBootstrap" }).roster;
  assert.equal(r.length, 2); assert.equal(r[1].active, false);
  assert.equal(w.call({ action: "nope", pin: "9999" }).ok, false);
});
