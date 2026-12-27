// Made-up Daily Recap sheets for tests. No real store numbers.
import { RECAP_NOTES_LABEL, RECAP_VARIANCE_LABEL, shiftDate, weekTabName } from "../js/daily-recap-logic.js";

const LABELS = [
  "", "Store:", "Date:", "SPMH Goal:", "SPMH Actual:", "SPMH High of the day:", "SPMH Low of the day:",
  "Zoom Timer Metrics:", "Greet Average in seconds:", "Window Average (m:ss):", "Window High of the day:",
  "Lane Average:", "Longest Lane time:", "Total Deposit Amount:", "Net Sales:", "Success & Opportunity for the day: ",
  RECAP_NOTES_LABEL, RECAP_VARIANCE_LABEL,
];
const DAYS = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];

export const SAMPLE_DAY = {
  5: 60, 6: 90, 7: 10, 9: "0:02", 10: "1:30", 11: "5:00", 12: "2:30", 13: "7:00", 14: 200, 15: 2000, 16: 25,
};

export function serial(key) {
  return Math.round((Date.parse(key + "T00:00:00Z") - Date.UTC(1899, 11, 30)) / 86400000);
}

export function colIndex(i) { return 2 + i * 3; }

export function weekGrid(start, fill, opts) {
  const o = opts || {};
  const labels = o.legacy ? LABELS.slice(0, 16) : LABELS.slice();
  (o.extra || []).forEach((label) => labels.push(label));
  const rows = labels.map((label, r) => {
    const row = new Array(21).fill("");
    for (let i = 0; i < 7; i++) row[colIndex(i) - 1] = r === 0 ? DAYS[i] : label;
    return row;
  });
  for (let i = 0; i < 7; i++) {
    const key = shiftDate(start, i);
    const c = colIndex(i);
    rows[1][c] = "Test Store";
    rows[2][c] = serial(key);
    rows[3][c] = 60;
    const values = fill ? fill(key) : null;
    if (values) Object.keys(values).forEach((r) => { rows[Number(r) - 1][c] = values[r]; });
  }
  return rows;
}

export function recapTabs(lastStart, fill, opts) {
  const tabs = { "Weekly Template": weekGrid("2026-01-04", null) };
  for (let w = 0; w < 5; w++) {
    const start = shiftDate(lastStart, -7 * w);
    tabs[weekTabName(start)] = weekGrid(start, fill, opts);
  }
  return tabs;
}
