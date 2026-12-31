// Calendar days and clock times for America/Chicago.
// A yyyy-MM-dd value is a calendar day. new Date("2026-12-15") is UTC midnight,
// which is the previous evening in Central, so date-only strings are never
// parsed that way.

import { chicagoDateKey } from "./home-layout.js";

export const CHICAGO = "America/Chicago";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function addCalendarDays(dateKey, days) {
  const bits = String(dateKey || "").split("-").map(Number);
  if (bits.length !== 3 || bits.some((n) => !n)) return "";
  const utc = new Date(Date.UTC(bits[0], bits[1] - 1, bits[2] + (Number(days) || 0)));
  const y = utc.getUTCFullYear();
  const m = utc.getUTCMonth() + 1;
  const d = utc.getUTCDate();
  return y + "-" + (m < 10 ? "0" : "") + m + "-" + (d < 10 ? "0" : "") + d;
}

function pad(n) {
  return (n < 10 ? "0" : "") + n;
}

function partsFromNumbers(y, m, d, time) {
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return Object.assign({ y, m, d, time: !!time }, time || {});
}

function chicagoParts(date) {
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: CHICAGO,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const pick = (type) => Number(formatted.find((part) => part.type === type).value);
  return partsFromNumbers(pick("year"), pick("month"), pick("day"), { hh: pick("hour"), mm: pick("minute") });
}

// Calendar day, plus a clock when the value is a real timestamp.
export function calendarParts(value) {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return chicagoParts(value);
  }
  const text = String(value == null ? "" : value).trim();
  if (!text) return null;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (dateOnly) return partsFromNumbers(Number(dateOnly[1]), Number(dateOnly[2]), Number(dateOnly[3]));
  const midnightUtc = /^(\d{4})-(\d{2})-(\d{2})T00:00:00(?:\.0+)?Z$/.exec(text);
  if (midnightUtc) return partsFromNumbers(Number(midnightUtc[1]), Number(midnightUtc[2]), Number(midnightUtc[3]));
  const wall = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (wall) {
    return partsFromNumbers(Number(wall[1]), Number(wall[2]), Number(wall[3]), {
      hh: Number(wall[4]),
      mm: Number(wall[5]),
    });
  }
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return null;
  return chicagoParts(date);
}

export function dateInputValue(value) {
  const parts = calendarParts(value);
  if (!parts) return "";
  return parts.y + "-" + pad(parts.m) + "-" + pad(parts.d);
}

// Plain YYYY-MM-DD for checklist links and History filters. ISO timestamps
// such as 2026-12-21T00:00:00.000Z keep the calendar day in the text.
export function calendarDayKey(value) {
  return dateInputValue(value);
}

export function formatCalendarDay(value) {
  const parts = calendarParts(value);
  if (!parts) return "";
  return MONTHS[parts.m - 1] + " " + parts.d;
}

export function formatFriendlyDate(value) {
  const parts = calendarParts(value);
  if (!parts) return "";
  return MONTHS[parts.m - 1] + " " + parts.d + ", " + parts.y;
}

export function formatChicagoWhen(value) {
  const parts = calendarParts(value);
  if (!parts) return "";
  const day = MONTHS[parts.m - 1] + " " + parts.d;
  if (parts.hh == null) return day;
  let hour = Number(parts.hh);
  const suffix = hour >= 12 ? "PM" : "AM";
  hour %= 12;
  if (hour === 0) hour = 12;
  return day + ", " + hour + ":" + pad(Number(parts.mm) || 0) + " " + suffix;
}

export function formatChicagoCreatedWhen(value) {
  const parts = calendarParts(value);
  if (!parts) return "";
  const day = MONTHS[parts.m - 1] + " " + parts.d + ", " + parts.y;
  if (parts.hh == null) return day;
  let hour = Number(parts.hh);
  const suffix = hour >= 12 ? "PM" : "AM";
  hour %= 12;
  if (hour === 0) hour = 12;
  return day + " · " + hour + ":" + pad(Number(parts.mm) || 0) + " " + suffix;
}

export function formatTodoUpdateWhen(value) {
  return formatChicagoCreatedWhen(value);
}

export function chicagoDueInDays(days, now) {
  return addCalendarDays(chicagoDateKey(now || new Date()), days);
}

// Existing To-Dos stored with no dueTime fall back to 11:59 PM America/Chicago.
export const FALLBACK_TODO_DUE_TIME = "23:59";

export function normalizeTodoDueTime(raw) {
  const s = String(raw == null ? "" : raw).trim();
  if (!s) return "";
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(s);
  if (!m) return "";
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return "";
  return pad(hh) + ":" + pad(mm);
}

export function effectiveTodoDueTime(raw) {
  return normalizeTodoDueTime(raw) || FALLBACK_TODO_DUE_TIME;
}

// Current Chicago time rounded UP to the next whole hour (e.g. 4:34 PM -> 17:00, 4:00 PM -> 17:00, 11:15 PM -> 00:00).
export function defaultTodoDueTime(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  const parts = chicagoParts(Number.isNaN(d.getTime()) ? new Date() : d);
  const nextHour = ((Number(parts.hh) || 0) + 1) % 24;
  return pad(nextHour) + ":00";
}

export function formatTodoTimeCompact(raw) {
  const norm = effectiveTodoDueTime(raw);
  const [hhStr, mmStr] = norm.split(":");
  const hh = Number(hhStr) || 0;
  const mm = Number(mmStr) || 0;
  const suffix = hh >= 12 ? "PM" : "AM";
  let h12 = hh % 12;
  if (h12 === 0) h12 = 12;
  return mm === 0 ? (h12 + " " + suffix) : (h12 + ":" + pad(mm) + " " + suffix);
}

export function formatTodoDueShort(dueDate, dueTime) {
  const day = formatCalendarDay(dueDate);
  if (!day) return "";
  return day + ", " + formatTodoTimeCompact(dueTime);
}

export function formatTodoDueFull(dueDate, dueTime) {
  const day = formatFriendlyDate(dueDate);
  if (!day) return "";
  return day + ", " + formatTodoTimeCompact(dueTime) + " CT";
}

export function chicagoNowKey(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  const parts = chicagoParts(Number.isNaN(d.getTime()) ? new Date() : d);
  return {
    dayKey: parts.y + "-" + pad(parts.m) + "-" + pad(parts.d),
    timeKey: pad(parts.hh) + ":" + pad(parts.mm),
  };
}
