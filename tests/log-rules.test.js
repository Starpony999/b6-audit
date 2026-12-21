import test from "node:test";
import assert from "node:assert/strict";
import {
  formatClock,
  friendlyClock,
  logStatus,
  logTypeLabel,
  money,
  parseClock,
  scheduleSummary,
  rangeLabel,
  readingState,
  scheduleSlots,
  slotPhase,
  statusLabel,
  wasteDollars,
} from "../js/log-rules.js";

test("clocks accept 24-hour and am/pm times", () => {
  assert.equal(parseClock("1899-12-30T21:00:00.000Z"), 21 * 60);
  assert.equal(parseClock("1899-12-30T10:00:00.000Z"), 10 * 60);
  assert.equal(friendlyClock("1899-12-30T21:00:00.000Z"), "9:00 PM");
  assert.equal(friendlyClock("21:00"), "9:00 PM");
  assert.equal(scheduleSummary({ scheduleKind: "daily", dueTime: "1899-12-30T21:00:00.000Z" }), "Due by 9:00 PM");
  assert.equal(scheduleSummary({
    scheduleKind: "windows",
    windowEveryHours: 2,
    windowFrom: "1899-12-30T10:00:00.000Z",
    windowTo: "1899-12-30T20:00:00.000Z",
  }), "Every 2 hours, 10:00 AM–8:00 PM");
  assert.equal(parseClock("10:00"), 600);
  assert.equal(parseClock("10:00 AM"), 600);
  assert.equal(parseClock("8:00 PM"), 20 * 60);
  assert.equal(parseClock("12:00 AM"), 0);
  assert.equal(parseClock("12:30 PM"), 12 * 60 + 30);
  assert.equal(parseClock("nope"), null);
  assert.equal(formatClock(600), "10:00 AM");
  assert.equal(formatClock(20 * 60), "8:00 PM");
  assert.equal(formatClock(0), "12:00 AM");
});

test("a daily checklist is due once, and line checks repeat inside the window", () => {
  assert.deepEqual(scheduleSlots({ scheduleKind: "daily", dueTime: "10:00" }), [{
    start: 0,
    due: 600,
    key: "daily",
    label: "Due by 10:00 AM",
  }]);
  const slots = scheduleSlots({
    scheduleKind: "windows",
    windowEveryHours: 2,
    windowFrom: "10:00",
    windowTo: "20:00",
  });
  assert.deepEqual(slots.map((slot) => slot.label), [
    "10:00 AM–12:00 PM",
    "12:00 PM–2:00 PM",
    "2:00 PM–4:00 PM",
    "4:00 PM–6:00 PM",
    "6:00 PM–8:00 PM",
  ]);
  assert.equal(scheduleSlots({
    scheduleKind: "windows",
    windowEveryHours: 4,
    windowFrom: "06:00",
    windowTo: "18:00",
  }).length, 3);
});

test("hot hold and cold hold turn red only outside the safe range", () => {
  assert.equal(rangeLabel(135, ""), "135°F or higher");
  assert.equal(rangeLabel("", 41), "41°F or lower");
  assert.equal(rangeLabel(33, 41), "33–41°F");
  assert.equal(readingState(140, 135, "").outOfRange, false);
  assert.equal(readingState(120, 135, "").outOfRange, true);
  assert.equal(readingState(41, "", 41).outOfRange, false);
  assert.equal(readingState(42, "", 41).outOfRange, true);
  assert.equal(readingState("", 135, "").missing, true);
  assert.equal(readingState(0, "", 0).outOfRange, false);
  assert.equal(readingState(1, "", 0).outOfRange, true);
});

test("waste dollars use the template cost and round to cents", () => {
  assert.equal(wasteDollars(3, 2.5), 7.5);
  assert.equal(wasteDollars(1.5, 4), 6);
  assert.equal(wasteDollars(0, 2.5), 0);
  assert.equal(wasteDollars("", 2.5), 0);
  assert.equal(money(7.5), "$7.50");
  assert.equal(money(0), "$0.00");
});

test("status is due, overdue, done, or done with issues", () => {
  assert.equal(logStatus({ dayKey: "2026-12-15", today: "2026-12-15", nowMinutes: 9 * 60, due: 10 * 60 }), "due");
  assert.equal(logStatus({ dayKey: "2026-12-15", today: "2026-12-15", nowMinutes: 10 * 60, due: 10 * 60 }), "overdue");
  assert.equal(logStatus({ dayKey: "2026-12-14", today: "2026-12-15", nowMinutes: 8 * 60, due: 22 * 60 }), "overdue");
  assert.equal(logStatus({ saved: "done", dayKey: "2026-12-15", today: "2026-12-15", nowMinutes: 23 * 60, due: 10 * 60 }), "done");
  assert.equal(logStatus({ saved: "done_issues" }), "done_issues");
  assert.equal(statusLabel("done_issues"), "Done with issues");
  assert.equal(slotPhase({
    dayKey: "2026-12-15",
    today: "2026-12-15",
    nowMinutes: 9 * 60,
    start: 14 * 60,
    due: 16 * 60,
    slotKey: "1400",
  }), "later");
  assert.equal(logTypeLabel({ logType: "temp" }), "Temperature log");
  assert.equal(logTypeLabel({ logType: "check", checkKind: "closing" }), "Closing checklist");
});
