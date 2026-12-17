import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseCSV, toCSV, normalizeQuestion, validateQuestion, parseImport, mergeQuestions } from "../ziggis-quiz/js/importer.js";

const bank = JSON.parse(fs.readFileSync(new URL("../ziggis-quiz/data/questions.json", import.meta.url)));

test("CSV parser handles quotes, commas, newlines and BOM", () => {
  const rows = parseCSV('\uFEFFDrink,Prompt,Choice A\r\n"Latte","Shots, small?","He said ""2"""\n"Mocha","Line one\nline two",x\n\n');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].prompt, "Shots, small?");
  assert.equal(rows[0].choice_a, 'He said "2"');
  assert.equal(rows[1].prompt, "Line one\nline two");
});

test("export to CSV and import back gives the same bank", () => {
  const p = parseImport(toCSV(bank));
  assert.equal(p.format, "csv");
  assert.equal(p.rows.length, bank.length);
  assert.ok(p.rows.every(r => r.ok), p.rows.filter(r => !r.ok).map(r => r.line + ":" + r.errors).join("|"));
  const { summary } = mergeQuestions(bank, p.rows.map(r => r.q));
  assert.equal(summary.added, 0); assert.equal(summary.updated, 0); assert.equal(summary.unchanged, bank.length);
});

test("answer can be a letter, a number, or the choice text", () => {
  const base = { drink: "Latte", category: "Shots", prompt: "p", choice_a: "1", choice_b: "2", choice_c: "3", choice_d: "4", explanation: "because" };
  assert.equal(normalizeQuestion({ ...base, answer: "C" }).answer_index, 2);
  assert.equal(normalizeQuestion({ ...base, answer: "b" }).answer_index, 1);
  assert.equal(normalizeQuestion({ ...base, answer: "4" }).answer_index, 3);
  assert.equal(normalizeQuestion({ ...base, answer: "2", choice_a: "x", choice_b: "y", choice_c: "z", choice_d: "w" }).answer_index, 1);
  assert.equal(normalizeQuestion({ ...base, choice_a: "Whole", choice_b: "Oat", answer: "oat" }).answer_index, 1);
  assert.equal(normalizeQuestion({ ...base, choices: "a|b|c|d", answer: "D" }).choices.length, 4);
});

test("validation catches bad rows", () => {
  const ok = normalizeQuestion({ drink: "Latte", category: "Shots", prompt: "p", choices: ["1", "2", "3", "4"], answer: "A", explanation: "e" });
  assert.ok(validateQuestion(ok).ok);
  const bad = (patch) => validateQuestion({ ...ok, ...patch }).errors;
  assert.ok(bad({ choices: ["1", "2", "3"] }).length);
  assert.ok(bad({ choices: ["1", "1", "3", "4"] }).length);
  assert.ok(bad({ answer_index: 4 }).length);
  assert.ok(bad({ answer_index: -1 }).length);
  assert.ok(bad({ explanation: "" }).length);
  assert.ok(bad({ prompt: "" }).length);
  assert.ok(bad({ start_date: "12/01/2026" }).length);
  assert.ok(bad({ start_date: "2026-02-30" }).length);
  assert.ok(bad({ start_date: "2026-12-10", end_date: "2026-12-01", menu_type: "seasonal" }).length);
  assert.ok(bad({ menu_type: "lto" }).length);
  assert.ok(validateQuestion({ ...ok, menu_type: "seasonal", start_date: "2026-11-03" }).warnings.length, "warns about missing end_date");
});

test("dates imply seasonal when menu_type is blank", () => {
  const q = normalizeQuestion({ drink: "X", category: "Shots", prompt: "p", choices: ["1", "2", "3", "4"], answer: "A", explanation: "e", start_date: "2027-03-01", end_date: "2027-04-30" });
  assert.equal(q.menu_type, "seasonal"); assert.equal(q.seasonal_boost, 2.5); assert.equal(q.pre_launch_days, 7);
});

test("JSON import accepts an array or { questions: [...] }, and reports bad JSON", () => {
  assert.equal(parseImport(JSON.stringify(bank.slice(0, 3))).rows.length, 3);
  assert.equal(parseImport(JSON.stringify({ questions: bank.slice(0, 2) })).rows.length, 2);
  assert.ok(parseImport("[{oops").error);
  assert.ok(parseImport("").error);
});

test("merge: no duplicates by id, by opus_id, or by same drink + prompt", () => {
  const existing = bank.slice(0, 5).concat([{ ...bank[5], opus_id: "OPUS-1" }]);
  const incoming = [
    { ...bank[0], explanation: "updated text" },                         // same id -> update
    { ...bank[1], id: "" },                                               // same drink+prompt -> unchanged
    { ...bank[5], id: "different", opus_id: "OPUS-1", explanation: "new from Opus" }, // same opus_id -> update
    { ...bank[6], id: "" },                                               // new -> added with an id
    { ...bank[7], choices: ["a", "b"] }                                   // invalid -> skipped
  ];
  const { merged, summary } = mergeQuestions(existing, incoming);
  assert.deepEqual(summary, { added: 1, updated: 2, unchanged: 1, skipped: 1 });
  assert.equal(merged.length, 7);
  assert.equal(merged[0].explanation, "updated text");
  assert.equal(merged[5].id, bank[5].id, "keeps the existing id");
  assert.equal(merged[5].explanation, "new from Opus");
  assert.ok(merged[6].id.startsWith("zq-"));
  const again = mergeQuestions(merged, incoming.slice(0, 4));
  assert.equal(again.summary.added, 0, "importing twice adds nothing");
});
