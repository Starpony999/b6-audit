// Made-up Store Snapshot sheets for tests. No real people or answers.
import { SNAPSHOT_BRANDS, SNAPSHOT_COLUMNS } from "../js/store-snapshots-logic.js";

export function serial(key, hour = 0, minute = 0) {
  return Math.round((Date.parse(key + "T00:00:00Z") - Date.UTC(1899, 11, 30)) / 86400000) + (hour * 60 + minute) / 1440;
}

export function headers(brandId) {
  const brand = SNAPSHOT_BRANDS[brandId];
  return SNAPSHOT_COLUMNS[brandId].map((key) => {
    if (key === "timestamp") return "Timestamp";
    if (key === "name") return "My Name";
    if (key === "weekEnding") return "Week Ending\n" + brand.weekHelp;
    if (key === "email") return "Email Address";
    const r = brand.ratings.find((x) => x.id === key);
    if (r) return r.label + (r.id === "labor" ? " " : "") + "\n\n" + r.description;
    const q = brand.questions.find((x) => x.id === key);
    return q.title + "\n\n" + q.prompt;
  });
}

export function responseRow(brandId, { name, week, at, score = 7, scores = {}, answers = {} }) {
  const brand = SNAPSHOT_BRANDS[brandId];
  return SNAPSHOT_COLUMNS[brandId].map((key) => {
    if (key === "timestamp") return at;
    if (key === "name") return name;
    if (key === "weekEnding") return serial(week);
    if (key === "email") return "";
    if (brand.ratings.some((r) => r.id === key)) return scores[key] != null ? scores[key] : score;
    if (answers[key] != null) return answers[key];
    return "Sample " + key;
  });
}

export function overview(pairs) {
  const rows = [["Enter Week Ending", ""]];
  while (rows.length < 41) rows.push(["", ""]);
  rows.push(["Chart store filter (helper)", ""], ["Store", "GM"]);
  pairs.forEach((p) => rows.push(p));
  rows.push(["", ""], ["Chart data (auto, do not edit):", ""]);
  return rows;
}

export function addBook(h, id, brandId, rows, pairs) {
  const book = h.addExternalBook(id, { "This Week's Results": overview(pairs), "Form Responses 1": [headers(brandId)].concat(rows) });
  const sheet = book["Form Responses 1"];
  const notes = {};
  const base = sheet.getRange.bind(sheet);
  sheet.getRange = (row, col, nr, nc) => {
    const range = base(row, col, nr, nc);
    range.setNote = (text) => { notes[row] = text; };
    range.getNotes = () => Array.from({ length: nr || 1 }, (_, i) => [notes[row + i] || ""]);
    return range;
  };
  sheet._notes = notes;
  return sheet;
}

export function seedSnapshots(h) {
  const pr = addBook(h, "snap-test-pr", "PR", [
    responseRow("PR", { name: "Manager A", week: "2026-03-22", at: serial("2026-03-23", 9) }),
    responseRow("PR", { name: "Manager A", week: "2026-03-29", at: serial("2026-03-30", 10, 15), scores: { sales: 4, labor: 6 } }),
    responseRow("PR", { name: "Manager B", week: "2026-03-29", at: serial("2026-04-01", 8), score: 8 }),
  ], [["Cottleville", "Manager A"], ["Wentzville", "Manager B"]]);
  const z = addBook(h, "snap-test-z", "Z", [
    responseRow("Z", { name: "Manager C", week: "2026-03-28", at: serial("2026-03-29", 14), score: 6 }),
    ["", "", "a"],
  ], [["St. Peters", "Manager C"], ["Wentzville", "Manager D"]]);
  h.props.SNAPSHOT_SHEET_PR = "snap-test-pr";
  h.props.SNAPSHOT_SHEET_Z = "snap-test-z";
  return { pr, z };
}

export function filled(brandId, store, weekEnding) {
  const brand = SNAPSHOT_BRANDS[brandId];
  const scores = {};
  brand.ratings.forEach((r, i) => { scores[r.id] = (i % 10) + 1; });
  const answers = {};
  brand.questions.forEach((q) => { answers[q.id] = "Test " + q.id; });
  return { store, weekEnding, scores, answers };
}
