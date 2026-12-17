import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validateQuestion, CATEGORIES } from "../ziggis-quiz/js/importer.js";
import { isDateString } from "../ziggis-quiz/js/util.js";
import { seasonalFactor } from "../ziggis-quiz/js/weighting.js";

const read = p => JSON.parse(fs.readFileSync(new URL("../ziggis-quiz/data/" + p, import.meta.url)));
const bank = read("questions.json");
const seasonal = read("seasonal-holiday-2026.json");
const roster = read("roster.json");

const core = bank.filter(q => q.menu_type === "core");
const hol26 = bank.filter(q => q.id.startsWith("zq-hol26-"));
const win27 = bank.filter(q => q.id.startsWith("zq-win27-"));

test("bank has healthy counts for core, Holiday 2026, and Winter 2027", () => {
  assert.ok(core.length >= 250, "core only " + core.length);
  assert.ok(hol26.length >= 12, "hol26 only " + hol26.length);
  assert.ok(win27.length >= 10, "win27 only " + win27.length);
});

for (const [name, qs] of [["questions.json", bank], ["seasonal-holiday-2026.json", seasonal]]) {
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

test("no duplicate ids or duplicate prompts inside questions.json", () => {
  assert.equal(new Set(bank.map(q => q.id)).size, bank.length);
  const keys = bank.map(q => q.drink + "|" + q.prompt);
  const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
  assert.deepEqual(dup, []);
});

test("zero outdated blender-jar or inches cold foam references remain", () => {
  const badRe = /cold\s+nonfat\s+milk|blender\s+jar|nut\s+is\s+covered|setting\s*#1\s*for\s*18|\b1\.5\s*inches\b|\b1\s*inch\b.*foam|amount\s+of\s+(cold\s+)?foam/i;
  for (const q of bank) {
    const blob = [q.drink, q.prompt, ...q.choices, q.explanation].join(" | ");
    assert.ok(!badRe.test(blob), "Outdated cold foam reference in " + q.id + ": " + q.prompt);
  }
});

test("core questions are sourced from Opus or Drink Descriptions with no seasonal dates", () => {
  for (const q of core) {
    assert.equal(q.start_date, null); assert.equal(q.end_date, null);
    assert.ok(/Opus:|Drink Descriptions/.test(q.source), q.id + " source " + q.source);
  }
});

test("Holiday 2026 is active on 2026-12-17 and expires 2027-01-04; Winter 2027 ramps Dec 28 and launches Jan 4", () => {
  for (const q of hol26) {
    assert.equal(q.menu_type, "seasonal");
    assert.equal(q.end_date, "2027-01-03");
    assert.equal(seasonalFactor(q, "2026-12-17"), 2.5, q.id + " active today");
    assert.equal(seasonalFactor(q, "2027-01-04"), 0, q.id + " expired Jan 4");
  }
  for (const q of win27) {
    assert.equal(q.menu_type, "seasonal");
    assert.equal(q.start_date, "2027-01-04");
    assert.equal(q.end_date, "2027-02-28");
    assert.equal(seasonalFactor(q, "2026-12-17"), 0, q.id + " not active Dec 17");
    assert.ok(seasonalFactor(q, "2026-12-28") > 1, q.id + " pre-launch ramp Dec 28");
    assert.equal(seasonalFactor(q, "2027-01-04"), 2.5, q.id + " active Jan 4");
    assert.equal(seasonalFactor(q, "2027-03-01"), 0, q.id + " expired Mar 1");
  }
});

test("answers are not always in the same slot", () => {
  const slots = [0, 0, 0, 0]; bank.forEach(q => slots[q.answer_index]++);
  for (const n of slots) assert.ok(n > bank.length * 0.15, "slots " + slots);
});

test("spot-check key Opus recipe numbers", () => {
  const ans = prompt => { const q = bank.find(x => x.prompt === prompt); assert.ok(q, "missing: " + prompt); return q.choices[q.answer_index]; };
  assert.equal(ans("MEDIUM Latte: how many shots?"), "3");
  assert.equal(ans("LARGE Americano: how many shots?"), "5");
  assert.equal(ans("SMALL Iced Coffee: espresso shots?"), "1");
  assert.equal(ans("MEDIUM 1-flavor latte: pumps?"), "6");
  assert.equal(ans("LARGE 2-flavor latte: pumps of EACH flavor?"), "3.5");
  assert.equal(ans("Standard hot beverage steaming temperature?"), "155°F");
  assert.equal(ans("MEDIUM Gold Rush: half & half pumps?"), "4");
  assert.equal(ans("LARGE Blender: pre-mix amount?"), "12 oz");
  assert.equal(ans("FROZEN Energy Infusion, MEDIUM, 2 flavors: pumps each?"), "4.5");
  assert.equal(ans("MEDIUM and LARGE Sparkling Soda, 4+ flavors: pumps each?"), "M 2.5 / L 3.5");
  assert.equal(ans("MEDIUM Matcha Latte: matcha powder?"), "1 level + 1 rounded scoop");
  assert.equal(ans("ICED Matcha: what liquid do you whisk the matcha powder into FIRST in the measuring pitcher?"), "1 oz hot water");
  assert.equal(ans("How many scoops of Sweet Cream Cold Foam go on a SMALL, MEDIUM, or LARGE drink?"), "2 scoops for EVERY drink size");
  assert.equal(ans("What size scoop is used for Sweet Cream Cold Foam?"), "1 oz scoop (2 tbsp)");
  assert.equal(ans("How do you make FLAVORED-TO-ORDER cold foam?"), "2 oz cold foam + ½ pump syrup in a measuring cup, stir, pour on drink");
  assert.equal(ans("One level scoop of Live Liina ProBlend protein powder adds how much protein?"), "12 g protein");
  assert.equal(ans("Chocolate Cream Cold Foam batch prep: how many pumps of Torani dark chocolate sauce per carton?"), "10 pumps per carton");
});

test("sales weights follow Revel volume (Caramel Macchiato > Toffee Nut)", () => {
  const w = d => Math.max(...bank.filter(q => q.drink === d).map(q => q.sales_weight));
  assert.ok(w("Caramel Macchiato") > w("Toffee Nut"));
  assert.ok(w("Caramel Macchiato") <= 3);
});

test("seasonal-holiday-2026.json matches Opus Holiday 2026 with end_date", () => {
  assert.equal(seasonal.length, hol26.length);
  for (const q of seasonal) {
    assert.equal(q.menu_type, "seasonal");
    assert.ok(isDateString(q.start_date));
    assert.equal(q.end_date, "2027-01-03");
    assert.ok(q.seasonal_boost > 1);
  }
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
