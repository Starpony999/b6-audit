import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validateQuestion, CATEGORIES } from "../ziggis-quiz/js/importer.js";
import { isDateString } from "../ziggis-quiz/js/util.js";

const read = p => JSON.parse(fs.readFileSync(new URL("../ziggis-quiz/data/" + p, import.meta.url)));
const bank = read("questions.json");
const seasonal = read("seasonal-holiday-2026.json");
const roster = read("roster.json");

test("core bank has a healthy number of questions", () => {
  assert.ok(bank.length >= 180, "only " + bank.length);
});

for (const [name, qs] of [["core", bank], ["seasonal pack", seasonal]]) {
  test(name + ": every question is complete and valid", () => {
    for (const q of qs) {
      const v = validateQuestion(q);
      assert.ok(v.ok, q.id + ": " + v.errors.join(", "));
      assert.equal(q.choices.length, 4, q.id);
      assert.equal(new Set(q.choices.map(c => c.toLowerCase())).size, 4, q.id + " has duplicate choices");
      assert.ok(Number.isInteger(q.answer_index) && q.answer_index >= 0 && q.answer_index < 4, q.id);
      assert.ok(q.explanation.length > 10, q.id + " explanation");
      assert.ok(CATEGORIES.includes(q.category), q.id + " category " + q.category);
      for (const k of ["start_date", "end_date"]) assert.ok(q[k] === null || isDateString(q[k]), q.id + " " + k);
      assert.ok(q.sales_weight > 0, q.id);
      assert.ok(q.source, q.id);
    }
  });
}

test("no duplicate ids or duplicate prompts across core + seasonal", () => {
  const all = bank.concat(seasonal);
  assert.equal(new Set(all.map(q => q.id)).size, all.length);
  const keys = all.map(q => q.drink + "|" + q.prompt);
  const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
  assert.deepEqual(dup, []);
});

test("core bank is all core, sourced from the Study Guide or Drink Descriptions", () => {
  for (const q of bank) {
    assert.equal(q.menu_type, "core");
    assert.equal(q.start_date, null); assert.equal(q.end_date, null);
    assert.ok(/Study Guide|Drink Descriptions/.test(q.source), q.id);
  }
});

test("answers are not always in the same slot", () => {
  const slots = [0, 0, 0, 0]; bank.forEach(q => slots[q.answer_index]++);
  for (const n of slots) assert.ok(n > bank.length * 0.15, "slots " + slots);
});

test("spot-check key recipe numbers against the Study Guide", () => {
  const ans = id => { const q = bank.find(x => x.prompt === id); assert.ok(q, "missing: " + id); return q.choices[q.answer_index]; };
  assert.equal(ans("MEDIUM Latte: how many shots?"), "3");
  assert.equal(ans("LARGE Americano: how many shots?"), "5");
  assert.equal(ans("SMALL Iced Coffee: espresso shots?"), "1");
  assert.equal(ans("MEDIUM 1-flavor latte: pumps?"), "6");
  assert.equal(ans("LARGE 2-flavor latte: pumps of EACH flavor?"), "3.5");
  assert.equal(ans("Standard hot beverage steaming temperature?"), "155°F");
  assert.equal(ans("MEDIUM Gold Rush: half & half pumps?"), "4");
  assert.equal(ans("LARGE Blender: pre-mix amount?"), "12");
  assert.equal(ans("FROZEN Energy Infusion, MEDIUM, 2 flavors: pumps each?"), "4.5");
  assert.equal(ans("LARGE Sparkling Soda, 1 flavor: pumps?"), "14");
  assert.equal(ans("MEDIUM Matcha Latte: matcha powder?"), "1 level + 1 rounded scoop");
  assert.equal(ans("Cold foam first blend: setting and time?"), "Setting #1 for 18 seconds");
});

test("sales weights follow Revel volume (Caramel Macchiato > Toffee Nut)", () => {
  const w = d => Math.max(...bank.filter(q => q.drink === d).map(q => q.sales_weight));
  assert.ok(w("Caramel Macchiato") > w("Toffee Nut"));
  assert.ok(w("Caramel Macchiato") <= 3);
});

test("seasonal pack is seasonal with a start date", () => {
  for (const q of seasonal) { assert.equal(q.menu_type, "seasonal"); assert.ok(isDateString(q.start_date)); assert.ok(q.seasonal_boost > 1); }
});

test("roster seeds WZ/SPZ/BOTH without emails", () => {
  assert.ok(roster.length >= 4);
  for (const p of roster) {
    assert.ok(["WZ", "SPZ", "BOTH"].includes(p.store), p.name);
    assert.ok(p.id && p.name);
    assert.equal(p.email, undefined);
  }
  assert.equal(new Set(roster.map(p => p.id)).size, roster.length);
});
