import test from "node:test";
import assert from "node:assert/strict";
import {
  addCalendarDays,
  calendarDayKey,
  calendarParts,
  dateInputValue,
  formatCalendarDay,
  formatChicagoCreatedWhen,
  formatChicagoWhen,
  formatFriendlyDate,
  formatTodoUpdateWhen,
} from "../js/dates.js";

test("calendar days do not slip across the Central offset", () => {
  assert.equal(formatCalendarDay("2026-12-20"), "Dec 20");
  assert.equal(formatFriendlyDate("2026-12-18"), "Dec 18, 2026");
  assert.equal(formatCalendarDay("2026-12-20T00:00:00.000Z"), "Dec 20");
  assert.equal(dateInputValue("2026-12-20T00:00:00.000Z"), "2026-12-20");
  assert.equal(calendarDayKey("2026-12-21T00:00:00.000Z"), "2026-12-21");
  assert.equal(calendarDayKey("2026-12-21T06:00:00.000Z"), "2026-12-21");
  assert.equal(formatChicagoWhen("2026-12-15T23:56:19.872Z"), "Dec 15, 5:56 PM");
  assert.equal(formatChicagoWhen("2026-12-16T04:30:00.000Z"), "Dec 15, 10:30 PM");
  assert.equal(formatChicagoCreatedWhen("2026-12-22T00:30:00.000Z"), "Dec 21, 2026 · 6:30 PM");
  assert.equal(formatChicagoCreatedWhen("2026-12-21"), "Dec 21, 2026");
  assert.equal(formatChicagoCreatedWhen("not-a-date"), "");
  assert.equal(formatChicagoCreatedWhen("Invalid Date"), "");
  assert.equal(formatTodoUpdateWhen("2026-12-21T00:30:00.000Z"), "Dec 20, 2026 · 6:30 PM");
  assert.equal(formatTodoUpdateWhen("2026-12-22T00:30:00.000Z"), "Dec 21, 2026 · 6:30 PM");
  assert.equal(formatCalendarDay("2026-07-04T05:00:00.000Z"), "Jul 4");
  assert.equal(calendarParts("2026-12-15").time, false);
  assert.equal(addCalendarDays("2026-12-15", 30), "2027-01-14");
  assert.equal(addCalendarDays("2026-12-31", 1), "2027-01-01");
});
