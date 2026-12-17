// Bulk import / export for the question bank (CSV or JSON). Pure functions.
// CSV columns (header names, any order; Opus-friendly):
//   id, opus_id, drink, category, menu_type, sales_weight, start_date, end_date, pre_launch_days,
//   seasonal_boost, source, source_ref, prompt, choice_a, choice_b, choice_c, choice_d, answer, explanation, active
// "answer" may be A-D, 1-4, or the exact text of the right choice.
import { isDateString, slug, hashString } from "./util.js";

export const CATEGORIES = ["Shots", "Syrup Pumps", "Milk & Fill Lines", "Hot/Iced/Frozen Builds", "Ingredients", "Steaming & Toppings", "Rules"];
export const CSV_COLUMNS = ["id", "opus_id", "drink", "category", "menu_type", "sales_weight", "start_date", "end_date", "pre_launch_days",
  "seasonal_boost", "source", "source_ref", "prompt", "choice_a", "choice_b", "choice_c", "choice_d", "answer", "explanation", "active"];

export function parseCSV(text) {
  const rows = []; let row = [], field = "", i = 0, q = false;
  text = String(text || "").replace(/^\uFEFF/, "");
  while (i < text.length) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i += 2; continue; } q = false; i++; continue; }
      field += c; i++; continue;
    }
    if (c === '"') { q = true; i++; continue; }
    if (c === ",") { row.push(field); field = ""; i++; continue; }
    if (c === "\r") { i++; continue; }
    if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; i++; continue; }
    field += c; i++;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const nonEmpty = rows.filter(r => r.some(v => String(v).trim() !== ""));
  if (!nonEmpty.length) return [];
  const header = nonEmpty[0].map(h => slug(h).replace(/-/g, "_"));
  return nonEmpty.slice(1).map(r => Object.fromEntries(header.map((h, j) => [h, (r[j] ?? "").trim()])));
}

function csvCell(v) {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function toCSV(questions) {
  const lines = [CSV_COLUMNS.join(",")];
  for (const q of questions) {
    const c = q.choices || [];
    const row = { ...q, choice_a: c[0], choice_b: c[1], choice_c: c[2], choice_d: c[3], answer: "ABCD"[q.answer_index], active: q.active === false ? "false" : "true" };
    lines.push(CSV_COLUMNS.map(k => csvCell(row[k])).join(","));
  }
  return lines.join("\n") + "\n";
}

const blank = v => v == null || String(v).trim() === "";

/** Turn a CSV row or loose JSON object into a question. Never throws; validate() reports problems. */
export function normalizeQuestion(raw) {
  const r = raw || {};
  let choices = Array.isArray(r.choices) ? r.choices.map(String) : null;
  if (!choices && typeof r.choices === "string" && r.choices.trim()) {
    try { const j = JSON.parse(r.choices); if (Array.isArray(j)) choices = j.map(String); } catch { choices = r.choices.split("|"); }
  }
  if (!choices) choices = ["choice_a", "choice_b", "choice_c", "choice_d"].map(k => r[k]).filter(v => !blank(v));
  choices = choices.map(s => String(s).trim());
  let ai = null;
  if (!blank(r.answer_index)) ai = Number(r.answer_index);
  else if (!blank(r.answer)) {
    const a = String(r.answer).trim();
    if (/^[A-Da-d]$/.test(a)) ai = "ABCD".indexOf(a.toUpperCase());
    else if (/^[1-4]$/.test(a)) ai = Number(a) - 1;
    else ai = choices.findIndex(c => c.toLowerCase() === a.toLowerCase());
  }
  const num = (v, d) => blank(v) ? d : Number(v);
  const start = blank(r.start_date) ? null : String(r.start_date).trim();
  const end = blank(r.end_date) ? null : String(r.end_date).trim();
  const menu = blank(r.menu_type) ? (start || end ? "seasonal" : "core") : String(r.menu_type).trim().toLowerCase();
  return {
    id: blank(r.id) ? "" : String(r.id).trim(),
    opus_id: blank(r.opus_id) ? "" : String(r.opus_id).trim(),
    drink: String(r.drink || "").trim(),
    category: String(r.category || "").trim(),
    menu_type: menu,
    sales_weight: num(r.sales_weight, 1),
    start_date: start, end_date: end,
    pre_launch_days: num(r.pre_launch_days, 7),
    seasonal_boost: num(r.seasonal_boost, menu === "seasonal" ? 2.5 : 1),
    active: !(r.active === false || /^(false|no|0|n)$/i.test(String(r.active ?? "").trim())),
    source: String(r.source || "Manual").trim(),
    source_ref: String(r.source_ref || "").trim(),
    prompt: String(r.prompt || "").trim(),
    choices, answer_index: ai == null || isNaN(ai) ? -1 : ai,
    explanation: String(r.explanation || "").trim()
  };
}

export function validateQuestion(q) {
  const errors = [], warnings = [];
  if (!q.prompt) errors.push("Missing prompt");
  if (!q.drink) errors.push("Missing drink");
  if (!q.category) errors.push("Missing category");
  else if (!CATEGORIES.includes(q.category)) warnings.push("New category: " + q.category);
  if (!Array.isArray(q.choices) || q.choices.length !== 4) errors.push("Needs exactly 4 choices");
  else {
    if (q.choices.some(c => !c)) errors.push("Empty choice");
    if (new Set(q.choices.map(c => c.toLowerCase())).size !== q.choices.length) errors.push("Choices must be different");
  }
  if (!(Number.isInteger(q.answer_index) && q.answer_index >= 0 && q.answer_index < 4)) errors.push("Answer must be A–D (or match a choice)");
  if (!q.explanation) errors.push("Missing explanation");
  if (!["core", "seasonal"].includes(q.menu_type)) errors.push("menu_type must be core or seasonal");
  if (q.start_date && !isDateString(q.start_date)) errors.push("start_date must be YYYY-MM-DD");
  if (q.end_date && !isDateString(q.end_date)) errors.push("end_date must be YYYY-MM-DD");
  if (q.start_date && q.end_date && isDateString(q.start_date) && isDateString(q.end_date) && q.end_date < q.start_date) errors.push("end_date is before start_date");
  if (q.menu_type === "seasonal" && !q.end_date) warnings.push("Seasonal with no end_date – it will run until you add one");
  if (!(q.sales_weight > 0)) errors.push("sales_weight must be > 0");
  if (!(q.pre_launch_days >= 0)) errors.push("pre_launch_days must be 0 or more");
  return { ok: errors.length === 0, errors, warnings };
}

/** Parse text (auto-detects JSON vs CSV). Returns rows with validation for the preview table. */
export function parseImport(text) {
  const t = String(text || "").trim();
  if (!t) return { format: null, rows: [], error: "Nothing to import" };
  let raws, format;
  if (t[0] === "[" || t[0] === "{") {
    format = "json";
    try { const j = JSON.parse(t); raws = Array.isArray(j) ? j : (j.questions || []); }
    catch (e) { return { format, rows: [], error: "JSON could not be read: " + e.message }; }
  } else { format = "csv"; raws = parseCSV(t); }
  const rows = raws.map((raw, i) => { const q = normalizeQuestion(raw); return { line: i + 1, q, ...validateQuestion(q) }; });
  return { format, rows, error: null };
}

function sameQuestion(a, b) {
  const keys = new Set(Object.keys(a).concat(Object.keys(b)));
  for (const k of keys) {
    const x = a[k], y = b[k];
    const ex = x == null || x === "", ey = y == null || y === "";
    if (ex && ey) continue;
    if (JSON.stringify(x) !== JSON.stringify(y)) return false;
  }
  return true;
}

function promptKey(q) { return slug(q.drink) + "|" + slug(q.prompt); }

/**
 * Merge incoming questions into the bank without duplicates.
 * Match order: id, then opus_id, then same drink + prompt text. New questions get an id.
 */
export function mergeQuestions(existing, incoming) {
  const merged = existing.map(q => ({ ...q }));
  const byId = new Map(merged.map((q, i) => [q.id, i]));
  const byOpus = new Map(merged.filter(q => q.opus_id).map((q, i) => [q.opus_id, merged.indexOf(q)]));
  const byPrompt = new Map(merged.map((q, i) => [promptKey(q), i]));
  const summary = { added: 0, updated: 0, unchanged: 0, skipped: 0 };
  for (const raw of incoming) {
    const q = raw.choices && Number.isInteger(raw.answer_index) ? { ...raw } : normalizeQuestion(raw);
    if (!validateQuestion(q).ok) { summary.skipped++; continue; }
    let idx = q.id && byId.has(q.id) ? byId.get(q.id) : (q.opus_id && byOpus.has(q.opus_id) ? byOpus.get(q.opus_id) : byPrompt.get(promptKey(q)));
    if (idx != null) {
      const prev = merged[idx];
      const next = { ...prev, ...q, id: prev.id };
      if (sameQuestion(prev, next)) summary.unchanged++;
      else { merged[idx] = next; summary.updated++; }
    } else {
      if (!q.id || byId.has(q.id)) q.id = "zq-" + (q.opus_id ? "opus-" + slug(q.opus_id) : hashString(promptKey(q)).toString(36));
      merged.push(q);
      const i = merged.length - 1;
      byId.set(q.id, i); byPrompt.set(promptKey(q), i); if (q.opus_id) byOpus.set(q.opus_id, i);
      summary.added++;
    }
  }
  return { merged, summary };
}
