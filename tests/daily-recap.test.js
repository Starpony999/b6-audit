import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as R from "../js/daily-recap-logic.js";
import { canOpenScreen, dailyRecapStoresFor } from "../js/roles.js";
import { hashForRoute, routeFromHash, forcedSessionRoute } from "../js/routes.js";

const read = (rel) => fs.readFileSync(new URL("../" + rel, import.meta.url), "utf8");

test("Sunday through Saturday map to C, F, I, L, O, R, U", () => {
  const week = [0, 1, 2, 3, 4, 5, 6].map((i) => R.shiftDate("2026-03-29", i));
  assert.deepEqual(week.map(R.dayColumn), ["C", "F", "I", "L", "O", "R", "U"]);
  assert.deepEqual(week.map((d) => R.recapCell(d, R.RECAP_NOTES_ROW)), ["C17", "F17", "I17", "L17", "O17", "R17", "U17"]);
  assert.deepEqual(week.map((d) => R.recapCell(d, R.RECAP_VARIANCE_ROW)), ["C18", "F18", "I18", "L18", "O18", "R18", "U18"]);
  assert.equal(R.dayColumn("2026-02-30"), "");
});

test("weekly tabs are found by their Sunday", () => {
  assert.equal(R.weekTabName("2026-03-29"), "3/29/26");
  assert.equal(R.weekTabName("2026-04-04"), "3/29/26");
  assert.equal(R.weekTabName("2026-04-05"), "4/5/26");
  assert.equal(R.weekTabName("2027-01-01"), "12/27/26");
  const tabs = ["DailySum", "Weekly Template", "3/29/26", "03/22/26"];
  assert.equal(R.findWeekTab(tabs, "2026-04-01"), "3/29/26");
  assert.equal(R.findWeekTab(tabs, "2026-03-25"), "03/22/26");
  assert.equal(R.findWeekTab(tabs, "2026-05-01"), "");
});

test("the default day is yesterday in Chicago", () => {
  assert.equal(R.defaultRecapDate(new Date("2026-04-01T15:00:00Z")), "2026-03-31");
  assert.equal(R.defaultRecapDate(new Date("2026-04-02T03:00:00Z")), "2026-03-31");
});

const base = {
  metrics: { netSales: 2000, spmh: 60, spmhHigh: 90, greet: 2, window: 90, lane: 150, laneHigh: 400 },
  averages: { netSales: 2000, spmh: 60, greet: 2, window: 90, lane: 150, laneHigh: 400 },
  targets: { spmh: 60 },
  figures: { revelCash: 200, countedDeposit: 200, netSales: 2000 },
};
const ids = (r) => R.buildNudges(r).map((n) => n.id);
const withMetrics = (m, extra) => Object.assign({}, base, { metrics: Object.assign({}, base.metrics, m) }, extra);

test("nudges follow the day's numbers", () => {
  const down = R.buildNudges(withMetrics({ netSales: 1720 }));
  assert.equal(down[0].id, "sales-down");
  assert.match(down[0].text, /down 14% vs\. the 4-week average/);
  assert.equal(down.some((n) => n.id === "sales-steady"), false);
  const up = R.buildNudges(withMetrics({ netSales: 2400 }));
  assert.equal(up[0].id, "sales-up");
  assert.match(up[0].text, /up 20%/);
  const spike = R.buildNudges(withMetrics({ window: 130 }));
  assert.equal(spike[0].id, "timer-spike");
  assert.match(spike[0].text, /2:10/);
  const cash = R.buildNudges(withMetrics({}, { figures: { revelCash: 200, countedDeposit: 180, netSales: 2000 } }));
  assert.equal(cash[0].id, "deposit-variance");
  assert.match(cash[0].text, /\$20\.00/);
  assert.ok(ids(withMetrics({ spmh: 45 })).includes("spmh-low"));
  assert.ok(ids(withMetrics({}, { targets: { spmh: 60, weeklySales: 21000 }, weekToDate: 4000, weekDays: 2 })).includes("weekly-pace"));
});

test("there are always two or three nudges", () => {
  const busy = withMetrics({ netSales: 1500, window: 140, spmh: 40, laneHigh: 900 }, { figures: { revelCash: 200, countedDeposit: 150, netSales: 1500, compareSales: 1400 } });
  assert.equal(R.buildNudges(busy).length, 3);
  assert.equal(R.buildNudges(base).length, 2);
  assert.equal(R.buildNudges({}).length, 2);
  const n = R.buildNudges(base)[0];
  const once = R.applyNudge("Earlier thought", n);
  assert.ok(once.startsWith("Earlier thought\n"));
  assert.equal(R.applyNudge(once, n), once);
});

test("variance detection uses a one-cent tolerance", () => {
  assert.equal(R.detectVariances({ countedDeposit: 100.25, revelCash: 100.26 }).length, 0);
  assert.equal(R.detectVariances({ countedDeposit: 100.25, revelCash: 100.27 }).length, 1);
  assert.equal(R.detectVariances({ countedDeposit: 200, revelCash: 200.3 }).length, 0);
  assert.equal(R.detectVariances({ countedDeposit: 201, revelCash: 200 }).length, 1);
  assert.equal(R.detectVariances({ countedDeposit: null, revelCash: 200 }).length, 0);
  const both = R.detectVariances({ countedDeposit: 190, revelCash: 200, netSales: 1500.5, compareSales: 1520 });
  assert.deepEqual(both.map((v) => v.kind), ["deposit", "sales"]);
  assert.equal(both[0].difference, -10);
  assert.deepEqual(both[0].choices.map((c) => c.label), ["Bank / Counted Deposit", "Revel Cash Total", "Other / Corrected Figure"]);
});

test("a variance answer needs both a choice and an explanation", () => {
  const [v] = R.detectVariances({ countedDeposit: 190, revelCash: 200 });
  assert.equal(R.validateResolution(v, {}).ok, false);
  assert.deepEqual(R.validateResolution(v, { explanation: "Short" }).errors, ["Choose which figure is correct."]);
  assert.deepEqual(R.validateResolution(v, { choice: "counted", explanation: "   " }).errors, ["Write an explanation."]);
  assert.equal(R.validateResolution(v, { choice: "other", explanation: "Recount" }).ok, false);
  assert.equal(R.validateResolution(v, { choice: "other", corrected: "$195.50", explanation: "Recount" }).value.corrected, 195.5);
  assert.equal(R.validateResolution(v, { choice: "revel", explanation: "Miscount" }).ok, true);
});

test("row 18 text holds the figure, explanation, name, and time", () => {
  const [v] = R.detectVariances({ countedDeposit: 1190, revelCash: 1200 });
  const text = R.formatVarianceResolution(v, { choice: "counted", explanation: "Drawer was short." }, "Test Manager", "4/1/2026 10:00 AM CT");
  assert.equal(text, [
    "Deposit variance: $10.00 (Bank / Counted Deposit $1,190.00 vs Revel Cash Total $1,200.00)",
    "Correct figure: Bank / Counted Deposit ($1,190.00)",
    "Explanation: Drawer was short.",
    "Resolved by: Test Manager on 4/1/2026 10:00 AM CT",
  ].join("\n"));
  const [parsed] = R.parseVarianceResolution(text);
  assert.equal(parsed.choice, "counted");
  assert.equal(parsed.explanation, "Drawer was short.");
  assert.equal(R.unresolvedVariances([v], text).length, 0);
  const changed = R.detectVariances({ countedDeposit: 1180, revelCash: 1200 });
  assert.equal(R.unresolvedVariances(changed, text).length, 1);
  assert.equal(R.unresolvedVariances([v], "Typed by hand").length, 0);
});

test("row 17 notes are trimmed plain text and drive the review flag", () => {
  assert.equal(R.normalizeNotes("  Great rush\r\nThanks  "), "Great rush\nThanks");
  const day = { hasData: true, notes: "", varianceText: "", figures: { revelCash: 200, countedDeposit: 200 } };
  assert.equal(R.recapNeedsReview(day), true);
  assert.equal(R.recapNeedsReview(Object.assign({}, day, { notes: "Done" })), false);
  assert.equal(R.recapNeedsReview(Object.assign({}, day, { notes: "Done", figures: { revelCash: 200, countedDeposit: 150 } })), true);
  assert.equal(R.recapNeedsReview({ hasData: false, notes: "" }), false);
});

test("Daily Recap is for Ziggi's managers, senior management, and admins", () => {
  const at = (storeRoles) => ({ role: Object.values(storeRoles)[0], storeRoles });
  assert.deepEqual(dailyRecapStoresFor(at({ WZ: "manager" })), ["WZ"]);
  assert.deepEqual(dailyRecapStoresFor(at({ WZ: "gm", SPZ: "gm" })), ["WZ", "SPZ"]);
  assert.deepEqual(dailyRecapStoresFor(at({ WZ: "team", SPZ: "manager" })), ["SPZ"]);
  assert.deepEqual(dailyRecapStoresFor({ role: "admin", admin: true }), ["WZ", "SPZ"]);
  assert.equal(canOpenScreen(at({ WZ: "trainer" }), "daily-recap"), false);
  assert.equal(canOpenScreen(at({ WPR: "gm" }), "daily-recap"), false);
  assert.equal(canOpenScreen(Object.assign(at({ WZ: "manager" }), { removedPermissions: ["sales"] }), "daily-recap"), false);
  assert.equal(canOpenScreen(null, "daily-recap"), false);
});

test("Daily Recap has a menu item and an address", () => {
  assert.deepEqual(routeFromHash("#/daily-recap?store=wz&date=2026-03-31"), { name: "daily-recap", store: "WZ", date: "2026-03-31" });
  assert.equal(hashForRoute({ name: "daily-recap", store: "SPZ", date: "2026-03-31" }), "#/daily-recap?store=SPZ&date=2026-03-31");
  assert.equal(hashForRoute({ name: "daily-recap" }), "#/daily-recap");
  assert.deepEqual(forcedSessionRoute(null, { name: "daily-recap" }), { name: "login", remember: true });
  assert.match(read("index.html"), /<a href="#\/daily-recap" data-nav="daily-recap" hidden>Daily Recap<\/a>/);
  assert.match(read("index.html"), /id="view-daily-recap"/);
  assert.match(read("js/header-chrome.js"), /"daily-recap":/);
});
