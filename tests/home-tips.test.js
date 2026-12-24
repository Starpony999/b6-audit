import test from "node:test";
import assert from "node:assert/strict";
import { createHarness, objectsFrom } from "./gas-harness.js";
import { viewAsBlocks } from "../js/view-as.js";
import {
  BUILTIN_HOME_TIPS,
  chicagoDateKey,
  chicagoDayNumber,
  chooseHomeTips,
  homeTipLabel,
  homeTipOverrideActive,
  isHomeTipOverride,
  pickHomeTip,
  promiseWithin,
  tipsForBrand,
} from "../js/home-tips.js";

const DAY = 86400000;
const NOON = "T18:00:00.000Z";

function at(isoDay) {
  return new Date(isoDay + NOON);
}

function plusDays(isoDay, count) {
  return new Date(at(isoDay).getTime() + count * DAY);
}

test("chicago dates change at Chicago midnight, not UTC midnight", () => {
  const before = new Date("2026-06-16T04:59:00.000Z");
  const after = new Date("2026-06-16T05:00:00.000Z");
  assert.equal(chicagoDateKey(before), "2026-06-15");
  assert.equal(chicagoDateKey(after), "2026-06-16");
  assert.equal(chicagoDayNumber(after) - chicagoDayNumber(before), 1);
});

test("each card walks its own list, including Both, one row per Chicago day", () => {
  const tips = [
    { brand: "Pizza Ranch", text: "Mission ranch", label: "Our mission" },
    { brand: "Ziggi's", text: "Mission ziggi", label: "Our mission" },
    { brand: "Both", text: "Wash hands", label: "" },
    { brand: "Pizza Ranch", text: "Count the drawer", label: "Drawer" },
  ];
  const ranch = tipsForBrand(tips, "Pizza Ranch").map((tip) => tip.text);
  const ziggi = tipsForBrand(tips, "Ziggi's").map((tip) => tip.text);
  assert.deepEqual(ranch, ["Mission ranch", "Wash hands", "Count the drawer"]);
  assert.deepEqual(ziggi, ["Mission ziggi", "Wash hands"]);

  const start = "2026-06-15";
  const seen = ranch.map((_, index) => pickHomeTip(tips, "Pizza Ranch", plusDays(start, index)).text);
  assert.equal(new Set(seen).size, ranch.length);
  assert.equal(pickHomeTip(tips, "Pizza Ranch", plusDays(start, ranch.length)).text, seen[0]);
  const first = pickHomeTip(tips, "Pizza Ranch", at(start));
  const next = pickHomeTip(tips, "Pizza Ranch", plusDays(start, 1));
  assert.notEqual(first.text, next.text);
  assert.equal(pickHomeTip(tips, "Ziggi's", plusDays(start, 2)).text, pickHomeTip(tips, "Ziggi's", at(start)).text);
  assert.equal(homeTipLabel({ label: "", showFrom: "", showUntil: "" }), "Tip of the day");
  assert.equal(first.label, "Our mission");
  assert.equal(pickHomeTip(tips, "Pizza Ranch", plusDays(start, 1)).label, "Tip of the day");
});

test("dated rows override the rotation and never fall back into it", () => {
  const tips = [
    { brand: "Pizza Ranch", text: "Everyday ranch", label: "Our mission" },
    { brand: "Ziggi's", text: "Everyday ziggi", label: "Our mission" },
    { brand: "Both", text: "Holiday hours", label: "", showFrom: "2026-12-24", showUntil: "2026-12-26" },
    { brand: "Pizza Ranch", text: "Count the drawer", label: "Drawer", showFrom: "2026-12-25", showUntil: "2026-12-25" },
    { brand: "Pizza Ranch", text: "Old special", label: "Old", showFrom: "2020-01-01", showUntil: "2020-01-02" },
    { brand: "Ziggi's", text: "Future special", label: "", showFrom: "2027-01-01", showUntil: "2027-01-03" },
  ];
  const during = at("2026-12-25");
  const ranch = pickHomeTip(tips, "Pizza Ranch", during);
  const ziggi = pickHomeTip(tips, "Ziggi's", during);
  assert.equal(isHomeTipOverride(tips[2]), true);
  assert.equal(homeTipOverrideActive(tips[2], during), true);
  assert.equal(homeTipOverrideActive(tips[2], at("2026-12-23")), false);
  assert.equal(homeTipOverrideActive(tips[2], at("2026-12-26")), true);
  assert.notEqual(ranch.text, "Everyday ranch");
  assert.notEqual(ranch.text, "Old special");
  assert.equal(ziggi.text, "Holiday hours");
  assert.equal(ziggi.label, "Reminder");
  assert.ok(ranch.text === "Holiday hours" || ranch.text === "Count the drawer");

  const quiet = at("2026-06-15");
  assert.equal(pickHomeTip(tips, "Pizza Ranch", quiet).text, "Everyday ranch");
  assert.equal(pickHomeTip(tips, "Ziggi's", quiet).text, "Everyday ziggi");
  assert.equal(homeTipOverrideActive(tips[4], quiet), false);
  assert.equal(homeTipOverrideActive(tips[5], quiet), false);
});

test("a start date alone is one day, and an end date alone has already started", () => {
  const oneDay = { brand: "Both", text: "One day", label: "Safety", showFrom: "2026-08-01", showUntil: "" };
  const open = { brand: "Both", text: "Until Friday", label: "", showFrom: "", showUntil: "2026-08-07" };
  assert.equal(homeTipOverrideActive(oneDay, at("2026-07-31")), false);
  assert.equal(homeTipOverrideActive(oneDay, at("2026-08-01")), true);
  assert.equal(homeTipOverrideActive(oneDay, at("2026-08-02")), false);
  assert.equal(homeTipOverrideActive(open, at("2026-01-01")), true);
  assert.equal(homeTipOverrideActive(open, at("2026-08-07")), true);
  assert.equal(homeTipOverrideActive(open, at("2026-08-08")), false);
  assert.equal(pickHomeTip([
    { brand: "Pizza Ranch", text: "Normal", label: "Our mission" },
    oneDay,
  ], "Pizza Ranch", at("2026-08-02")).text, "Normal");
  assert.equal(pickHomeTip([
    { brand: "Pizza Ranch", text: "Normal", label: "Our mission" },
    oneDay,
  ], "Pizza Ranch", at("2026-08-01")).text, "One day");
  assert.equal(pickHomeTip([oneDay], "Pizza Ranch", at("2026-08-01")).label, "Safety");
});

test("several live overrides rotate, and a blank label says Reminder", () => {
  const tips = [
    { brand: "Both", text: "Normal", label: "Our mission" },
    { brand: "Pizza Ranch", text: "First", label: "", showFrom: "2026-09-01", showUntil: "2026-09-10" },
    { brand: "Both", text: "Second", label: "Please read", showFrom: "2026-09-01", showUntil: "2026-09-10" },
  ];
  const start = "2026-09-03";
  const texts = [0, 1, 2].map((offset) => pickHomeTip(tips, "Pizza Ranch", plusDays(start, offset)).text);
  assert.equal(new Set(texts).size, 2);
  assert.equal(texts.includes("Normal"), false);
  const labeled = [0, 1].map((offset) => pickHomeTip(tips, "Ziggi's", plusDays(start, offset)));
  assert.equal(labeled[0].text, "Second");
  assert.equal(labeled[0].label, "Please read");
  const ranchLabels = [0, 1, 2, 3].map((offset) => pickHomeTip(tips, "Pizza Ranch", plusDays(start, offset)).label);
  assert.ok(ranchLabels.includes("Reminder"));
  assert.ok(ranchLabels.includes("Please read"));
});

test("a failed or empty list keeps the built-in mission statements", () => {
  const chosen = chooseHomeTips(null, at("2026-06-15"));
  assert.equal(chosen["Pizza Ranch"].text, BUILTIN_HOME_TIPS["Pizza Ranch"].text);
  assert.equal(chosen["Ziggi's"].label, "Our mission");
  assert.equal(chosen["Ziggi's"].text, BUILTIN_HOME_TIPS["Ziggi's"].text);
});

test("a slow tip request is abandoned", async () => {
  const slow = new Promise((resolve) => setTimeout(() => resolve("late"), 50));
  await assert.rejects(promiseWithin(slow, 10), (err) => err.code === "slow");
});

test("listHomeTips is public and returns only active display fields", () => {
  const h = createHarness();
  const first = h.raw({ action: "listHomeTips" });
  assert.equal(first.ok, true);
  assert.equal(first.token, undefined);
  const again = h.raw({ action: "listHomeTips" });
  assert.equal(again.ok, true);

  // The public tip list is a read and no longer creates or seeds the tab.
  assert.equal(h.sheets.HomeTips, undefined);
  assert.equal(first.tips.length, 0);
  h.context.ensureHomeTipsSheet_();
  const sheet = h.sheets.HomeTips;
  assert.ok(sheet);
  const seeded = h.raw({ action: "listHomeTips" });
  assert.equal(seeded.ok, true);
  first.tips = seeded.tips;
  assert.deepEqual(Array.from(sheet._rows[0]), ["Brand", "Tip", "Active", "Notes", "Label", "Show From", "Show Until"]);
  const stored = objectsFrom(sheet);
  const missions = stored.filter((row) => row.Label === "Our mission");
  assert.equal(missions.length, 2);
  assert.equal(missions[0].Brand, "Pizza Ranch");
  assert.equal(missions[0].Tip, BUILTIN_HOME_TIPS["Pizza Ranch"].text);
  assert.equal(missions[1].Brand, "Ziggi's");
  assert.equal(missions[1].Tip, BUILTIN_HOME_TIPS["Ziggi's"].text);
  const example = stored.find((row) => String(row.Tip).indexOf("Example reminder") === 0);
  assert.ok(example);
  assert.equal(example.Active, false);
  assert.equal(example.Label, "Reminder");
  assert.ok(example["Show From"]);
  assert.ok(example["Show Until"]);

  assert.equal(first.tips.length, 2);
  first.tips.forEach((tip) => {
    assert.deepEqual(Object.keys(tip).sort(), ["brand", "label", "showFrom", "showUntil", "text"]);
    assert.equal(tip.notes, undefined);
    assert.equal(tip.Notes, undefined);
    assert.equal(tip.Active, undefined);
  });
  assert.equal(first.tips.some((tip) => String(tip.text).indexOf("Example reminder") === 0), false);

  h.sheets.HomeTips.appendRow(["Both", "Blank active still shows", "", "not public", "", "", ""]);
  h.sheets.HomeTips.appendRow(["Both", "Secret note test", true, "manager phone 555-0100", "", "2026-04-01", "2026-04-02"]);
  h.sheets.HomeTips.appendRow(["Pizza Ranch", "Hidden", false, "do not publish", "Drawer", "", ""]);
  h.sheets.HomeTips.appendRow(["Nope", "Not a brand", true, "", "Tip of the day", "", ""]);
  const next = h.raw({ action: "listHomeTips" });
  const extra = next.tips.find((tip) => tip.text === "Secret note test");
  assert.ok(extra);
  assert.equal(extra.brand, "Both");
  assert.equal(extra.label, "");
  assert.equal(extra.showFrom, "2026-04-01");
  assert.equal(extra.showUntil, "2026-04-02");
  assert.equal(JSON.stringify(next).includes("555-0100"), false);
  assert.equal(JSON.stringify(next).includes("do not publish"), false);
  assert.equal(next.tips.some((tip) => tip.text === "Blank active still shows"), true);
  assert.equal(next.tips.some((tip) => tip.text === "Hidden"), false);
  assert.equal(next.tips.some((tip) => tip.text === "Not a brand"), false);
  assert.equal(viewAsBlocks("listHomeTips"), false);
});
