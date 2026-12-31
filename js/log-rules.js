// Food-safety checklist rules. These logs are not scored audits.
// The same time, temperature, and waste math lives in apps-script/Code.gs
// because the sheet cannot import this file. tests/logs.test.js checks
// that a saved template's windows match scheduleSlots().

export const LOG_TYPES = [
  { id: "opening", logType: "check", checkKind: "opening", label: "Opening checklist" },
  { id: "closing", logType: "check", checkKind: "closing", label: "Closing checklist" },
  { id: "cleaning", logType: "check", checkKind: "cleaning", label: "Cleaning checklist" },
  { id: "temp", logType: "temp", checkKind: "", label: "Temperature log" },
  { id: "waste", logType: "waste", checkKind: "", label: "Food waste log" },
];

export const WASTE_REASONS = [
  "Dropped / spilled",
  "Expired / spoiled",
  "Quality",
  "Over-prep",
  "Other",
];

export function logTypeId(template) {
  const type = String(template && template.logType || "");
  if (type === "temp" || type === "waste") return type;
  const kind = String(template && template.checkKind || "opening");
  if (kind === "closing" || kind === "cleaning") return kind;
  return "opening";
}

export function logTypeLabel(template) {
  const id = logTypeId(template);
  const found = LOG_TYPES.find((item) => item.id === id);
  return found ? found.label : "Checklist";
}

export function parseClock(value) {
  const text = String(value || "").trim().toLowerCase();
  // Sheets stores a time-only cell as a date in 1899. The clock in that
  // timestamp is the checklist time, not a moment on the calendar.
  const epoch = /^1899-12-3[01][t ](\d{2}):(\d{2})/.exec(text);
  if (epoch) return Number(epoch[1]) * 60 + Number(epoch[2]);
  const match = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/.exec(text);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = match[2] == null ? 0 : Number(match[2]);
  const suffix = match[3] || "";
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || minute > 59 || hour > 23) return null;
  if (suffix) {
    if (hour < 1 || hour > 12) return null;
    if (suffix === "pm" && hour < 12) hour += 12;
    if (suffix === "am" && hour === 12) hour = 0;
  } else if (hour > 23) {
    return null;
  }
  return hour * 60 + minute;
}

export function friendlyClock(value) {
  const minutes = parseClock(value);
  if (minutes == null) return "";
  return formatClock(minutes);
}

export function scheduleSummary(template) {
  const item = template || {};
  if (String(item.scheduleKind || "") === "weekly") {
    const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const day = Number(item.weeklyDay);
    return "Weekly, complete by " + (days[day] || "Thursday");
  }
  if (String(item.scheduleKind || "") === "windows") {
    const from = friendlyClock(item.windowFrom) || String(item.windowFrom || "");
    const to = friendlyClock(item.windowTo) || String(item.windowTo || "");
    return "Every " + (item.windowEveryHours || "") + " hours, " + from + "–" + to;
  }
  return "Due by " + (friendlyClock(item.dueTime) || String(item.dueTime || ""));
}

export function formatClock(minutes) {
  const total = ((Math.round(Number(minutes)) % 1440) + 1440) % 1440;
  let hour = Math.floor(total / 60);
  const minute = total % 60;
  const suffix = hour >= 12 ? "PM" : "AM";
  hour %= 12;
  if (hour === 0) hour = 12;
  return hour + ":" + String(minute).padStart(2, "0") + " " + suffix;
}

export function clockKey(minutes) {
  const total = ((Math.round(Number(minutes)) % 1440) + 1440) % 1440;
  const hour = Math.floor(total / 60);
  const minute = total % 60;
  return String(hour).padStart(2, "0") + String(minute).padStart(2, "0");
}

export function clockInputValue(minutes) {
  const total = ((Math.round(Number(minutes)) % 1440) + 1440) % 1440;
  const hour = Math.floor(total / 60);
  const minute = total % 60;
  return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}

// Daily: one log, due by dueTime (shown all day).
// Windows: a check at each step from the start until the end time.
// 10:00 to 20:00 every 2 hours is 10–12, 12–2, 2–4, 4–6, and 6–8.
export function scheduleSlots(schedule) {
  const kind = String(schedule && schedule.scheduleKind || "daily");
  if (kind === "windows") {
    const from = parseClock(schedule.windowFrom);
    const to = parseClock(schedule.windowTo);
    const every = Number(schedule.windowEveryHours);
    if (from == null || to == null || !(every > 0) || to <= from) return [];
    const step = Math.round(every * 60);
    if (step < 60) return [];
    const slots = [];
    for (let start = from; start < to && slots.length < 24; start += step) {
      const due = Math.min(start + step, to);
      slots.push({
        start,
        due,
        key: clockKey(start),
        label: formatClock(start) + "–" + formatClock(due),
      });
    }
    return slots;
  }
  const due = parseClock(schedule && schedule.dueTime);
  const dueMinutes = due == null ? 22 * 60 : due;
  return [{
    start: 0,
    due: dueMinutes,
    key: "daily",
    label: "Due by " + formatClock(dueMinutes),
  }];
}

export function blankNumber(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function readingState(value, minF, maxF) {
  if (value == null || String(value).trim() === "") return { missing: true, outOfRange: false, value: null };
  const n = Number(value);
  if (!Number.isFinite(n)) return { missing: true, outOfRange: false, value: null };
  const min = blankNumber(minF);
  const max = blankNumber(maxF);
  const low = min != null && n < min;
  const high = max != null && n > max;
  return { missing: false, outOfRange: low || high, value: n };
}

export function rangeLabel(minF, maxF) {
  const min = blankNumber(minF);
  const max = blankNumber(maxF);
  if (min != null && max != null) return min + "–" + max + "°F";
  if (min != null) return min + "°F or higher";
  if (max != null) return max + "°F or lower";
  return "No safe range set";
}

export function wasteDollars(qty, cost) {
  const q = Number(qty);
  const c = Number(cost);
  if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(c) || c < 0) return 0;
  return Math.round(q * c * 100) / 100;
}

export function money(amount) {
  const n = Math.round((Number(amount) || 0) * 100) / 100;
  const sign = n < 0 ? "-" : "";
  return sign + "$" + Math.abs(n).toFixed(2);
}

export function logStatus(input) {
  const saved = String(input && input.saved || "");
  if (saved === "done" || saved === "done_issues") return saved;
  const day = String(input && input.dayKey || "");
  const today = String(input && input.today || "");
  const now = Number(input && input.nowMinutes);
  const due = Number(input && input.due);
  if (day && today && (day < today || (day === today && now >= due))) return "overdue";
  return "due";
}

export function statusLabel(status) {
  if (status === "overdue") return "Overdue";
  if (status === "done") return "Done";
  if (status === "done_issues") return "Done with issues";
  if (status === "missed") return "Missed";
  return "Due";
}

export function slotPhase(input) {
  const status = logStatus(input);
  if (status === "done" || status === "done_issues") return "done";
  const key = String(input && input.slotKey || "");
  if (key !== "daily" && String(input.dayKey) === String(input.today) && Number(input.nowMinutes) < Number(input.start)) {
    return "later";
  }
  return "open";
}

export function windowKey(templateId, store, dayKey, slotKey) {
  return [templateId, store, dayKey, slotKey].join("|");
}
