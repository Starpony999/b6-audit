import { escapeHtml } from "./audit-ui.js";
import { formatFriendlyDate } from "./dates.js";
import { filterChips, filterPastDueItems, groupPastDueItems, normalizeTodoStatus, statusLabel } from "./past-due-filters.js";
import { filterToStores } from "./profile.js";

export const REPORT_EXPORT_COLUMNS = [
  { key: "assignee", label: "Assignee" },
  { key: "email", label: "Email" },
  { key: "store", label: "Store" },
  { key: "task", label: "Task" },
  { key: "details", label: "Details" },
  { key: "dueDate", label: "Due Date" },
  { key: "daysOverdue", label: "Days Overdue" },
  { key: "status", label: "Status" },
  { key: "assignedBy", label: "Assigned By" },
];

const OPTIONAL_KEYS = { details: true, assignedBy: true, email: true };

export function reportsExcelFilename(asOf) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(asOf || "")) ? asOf : "export";
  return "B6-Reports-" + day + ".xlsx";
}

export function pastDueItemsFromReport(report) {
  if (report && Array.isArray(report.items)) return report.items;
  const items = [];
  ((report && report.groups) || []).forEach((group) => {
    (group.items || []).forEach((item) => {
      items.push(Object.assign({}, item, {
        status: item.status || "todo",
        assignedTo: group.email || "",
        email: group.email || "",
        displayName: group.displayName || "",
        unassigned: !!group.unassigned,
        inactiveUser: !!group.inactiveUser,
        daysFromToday: item.daysOverdue ? -Number(item.daysOverdue) : null,
      }));
    });
  });
  return items;
}

export function currentFilteredReportItems(report, filters, today, view) {
  const source = pastDueItemsFromReport(report);
  const stores = view && Array.isArray(view.stores) ? view.stores : [];
  const urlStore = String((view && view.store) || "").trim();
  const companyScoped = !!(view && view.company && view.company !== "all");
  // A URL store such as ?store=WPR always scopes the export, even when the
  // company selector is "all". A restricted stores list does the same.
  const scoped = stores.length && (urlStore || companyScoped || stores.length === 1)
    ? filterToStores(source, stores)
    : source;
  return filterPastDueItems(scoped, filters, today);
}

export function reportsFilterSummary(filters, people, extras) {
  const chips = filterChips(filters, people).map((chip) => chip.label);
  if (extras && extras.storeLabel) chips.unshift("Store: " + extras.storeLabel);
  return chips.length ? chips.join(" · ") : "None";
}

export function reportsFilterPills(filters, people, extras) {
  const chips = filterChips(filters, people).map((chip) => {
    const label = String(chip.label || "");
    if (label.indexOf("Due date:") === 0) return "Due:" + label.slice("Due date:".length);
    return label;
  });
  if (extras && extras.storeLabel) chips.unshift("Store: " + extras.storeLabel);
  return chips.length ? chips : ["All tasks"];
}

function cellText(value) {
  if (value == null) return "";
  return String(value);
}

export function reportExportRow(item) {
  const overdue = item && item.daysOverdue != null && item.daysOverdue !== ""
    ? Number(item.daysOverdue)
    : (item && item.daysFromToday < 0 ? Math.abs(Number(item.daysFromToday) || 0) : 0);
  return {
    assignee: item && item.unassigned ? "Unassigned" : cellText((item && (item.displayName || item.email)) || "Unassigned"),
    email: item && item.unassigned ? "" : cellText(item && item.email),
    store: cellText(item && item.store),
    task: cellText((item && item.title) || "To-do"),
    details: [cellText(item && item.details), item && item.cantDoReason ? ("Can't do: " + cellText(item.cantDoReason)) : ""].filter(Boolean).join("\n"),
    dueDate: cellText((item && (item.dueDate || item.dueLabel)) || ""),
    daysOverdue: Number.isFinite(overdue) ? String(overdue) : "0",
    status: cellText((item && item.statusLabel) || statusLabel(item && item.status)),
    assignedBy: cellText(item && item.assignedBy),
  };
}

export function buildReportsExport(report, filters, options) {
  const opts = options || {};
  const today = (report && report.today) || opts.asOf || "";
  const items = currentFilteredReportItems(report, filters, today, opts);
  const rows = items.map(reportExportRow);
  const storeLabel = opts.storeLabel || (opts.company && opts.company !== "all" ? opts.company : "");
  const extras = { storeLabel };
  const people = (report && report.people) || [];
  const savedViewName = String(opts.savedViewName || opts.reportTitle || "").trim();
  return {
    title: savedViewName || "To-Do Report",
    asOf: today,
    timezone: (report && report.timezone) || "America/Chicago",
    generatedAt: opts.generatedAt || new Date().toISOString(),
    filterSummary: reportsFilterSummary(filters, people, extras),
    filterPills: reportsFilterPills(filters, people, extras),
    resultCount: rows.length,
    emptyNote: rows.length ? "" : "0 results matching filters",
    rows,
    items,
    groups: groupPastDueItems(items),
    fileName: reportsExcelFilename(today),
  };
}

export function reportsSheetPayload(payload) {
  const source = payload || {};
  const rows = (source.rows || []).slice(0, 2000).map((row) => {
    const next = {};
    REPORT_EXPORT_COLUMNS.forEach((column) => {
      next[column.key] = clip(row && row[column.key], 500);
    });
    return next;
  });
  return {
    asOf: clip(source.asOf, 40),
    filterSummary: clip(source.filterSummary, 1000),
    rows,
  };
}

function clip(value, max) {
  const text = cellText(value);
  return text.length > max ? text.slice(0, max) : text;
}

function resultCountLabel(count) {
  const n = Number(count) || 0;
  return n + " result" + (n === 1 ? "" : "s");
}

const STORE_ORDER = ["WPR", "CPR", "WZ", "SPZ"];

const REPORTS_PDF_CSS = [
  "@page { size: letter; margin: 0.55in 0.55in 0.65in; }",
  "* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }",
  "html, body { margin: 0; padding: 0; background: #FFFFFF; }",
  ".reports-export {",
  "  background: #FFFFFF; color: #2B1B12;",
  "  font-family: -apple-system, BlinkMacSystemFont, \"Segoe UI\", Inter, \"Helvetica Neue\", Arial, sans-serif;",
  "  font-size: 10pt; line-height: 1.45; max-width: 7.4in; margin: 0 auto;",
  "}",
  ".reports-export-masthead {",
  "  display: flex; justify-content: space-between; align-items: flex-end; gap: 18px;",
  "  padding: 0 0 10px; border-bottom: 2px solid #3B2314;",
  "}",
  ".reports-export-eyebrow {",
  "  margin: 0 0 4px; color: #6E5D52; font-size: 8pt; font-weight: 650;",
  "  letter-spacing: 0.14em; text-transform: uppercase;",
  "}",
  ".reports-export-masthead h1 {",
  "  margin: 0; color: #2B1B12; font-size: 20pt; line-height: 1.15; font-weight: 700;",
  "}",
  ".reports-export-meta {",
  "  text-align: right; color: #6E5D52; font-size: 8.5pt; line-height: 1.4;",
  "  font-variant-numeric: tabular-nums;",
  "}",
  ".reports-export-meta p { margin: 0; }",
  ".reports-export-kpis {",
  "  display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 14px 0 12px;",
  "}",
  ".reports-export-kpi {",
  "  background: #FAF6F0; border: 1px solid #E8DFD3; border-radius: 8px; padding: 9px 10px 8px;",
  "}",
  ".reports-export-kpi-label {",
  "  margin: 0 0 3px; color: #6E5D52; font-size: 7.5pt; font-weight: 650;",
  "  letter-spacing: 0.08em; text-transform: uppercase;",
  "}",
  ".reports-export-kpi-value {",
  "  margin: 0; color: #2B1B12; font-size: 16pt; line-height: 1.1; font-weight: 700;",
  "  font-variant-numeric: tabular-nums;",
  "}",
  ".reports-export-kpi-value.is-alert { color: #9E2A2B; }",
  ".reports-export-kpi-sub {",
  "  margin: 3px 0 0; color: #6E5D52; font-size: 7.5pt; font-variant-numeric: tabular-nums;",
  "}",
  ".reports-export-filters {",
  "  display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0 0 16px;",
  "}",
  ".reports-export-filters-label {",
  "  color: #6E5D52; font-size: 7.5pt; font-weight: 650; letter-spacing: 0.1em; text-transform: uppercase;",
  "}",
  ".reports-export-pill {",
  "  display: inline-block; padding: 2px 8px; border: 1px solid #E8DFD3; border-radius: 999px;",
  "  background: #FAF6F0; color: #2B1B12; font-size: 8pt; line-height: 1.4;",
  "}",
  ".reports-export-group { margin: 0 0 16px; }",
  ".reports-export-assignee {",
  "  display: flex; justify-content: space-between; align-items: baseline; gap: 12px;",
  "  padding: 7px 10px; background: #FAF6F0; border-bottom: 1px solid #E8DFD3;",
  "  break-after: avoid; page-break-after: avoid;",
  "}",
  ".reports-export-assignee-name { margin: 0; color: #2B1B12; font-size: 11pt; font-weight: 700; }",
  ".reports-export-assignee-email { margin-left: 8px; color: #6E5D52; font-size: 8.5pt; font-weight: 400; }",
  ".reports-export-assignee-count {",
  "  color: #6E5D52; font-size: 8pt; font-variant-numeric: tabular-nums; white-space: nowrap;",
  "}",
  ".reports-export-table { width: 100%; border-collapse: collapse; }",
  ".reports-export-table thead { display: table-header-group; }",
  ".reports-export-table th {",
  "  padding: 6px 10px; color: #6E5D52; font-size: 7.5pt; font-weight: 650;",
  "  letter-spacing: 0.08em; text-transform: uppercase; text-align: left;",
  "  border-bottom: 1px solid #E8DFD3;",
  "}",
  ".reports-export-table-wrap { overflow-x: auto; max-width: 100%; }",
  ".reports-export-table td {",
  "  padding: 9px 10px; vertical-align: top; border-bottom: 1px solid #EFE8DE; color: #2B1B12;",
  "  overflow-wrap: anywhere;",
  "}",
  ".reports-export-table tr, .reports-export-row { break-inside: avoid; page-break-inside: avoid; }",
  ".reports-export-table .col-store { width: 14%; }",
  ".reports-export-table .col-due, .reports-export-table .col-status { width: 16%; }",
  ".reports-export-table .col-due, .reports-export-table td.col-due { text-align: right; }",
  ".reports-export-table .col-status, .reports-export-table td.col-status { text-align: right; }",
  ".reports-export-task { margin: 0; color: #2B1B12; font-size: 10.5pt; font-weight: 650; line-height: 1.35; }",
  ".reports-export-details {",
  "  margin: 3px 0 0; color: #6E5D52; font-size: 8.5pt; line-height: 1.4; white-space: pre-wrap;",
  "}",
  ".reports-export-assigned { margin: 3px 0 0; color: #6E5D52; font-size: 8pt; }",
  ".reports-export-store {",
  "  display: inline-block; margin: 0 4px 3px 0; padding: 1px 6px; border: 1px solid #E8DFD3;",
  "  border-radius: 4px; background: #FAF6F0; color: #2B1B12; font-size: 8pt; font-weight: 650;",
  "  letter-spacing: 0.04em; font-variant-numeric: tabular-nums;",
  "}",
  ".reports-export-due { margin: 0; font-variant-numeric: tabular-nums; font-size: 9pt; }",
  ".reports-export-overdue {",
  "  margin: 2px 0 0; color: #9E2A2B; font-size: 7.5pt; font-variant-numeric: tabular-nums;",
  "}",
  ".reports-export-badge {",
  "  display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 8pt; font-weight: 650;",
  "  line-height: 1.35; white-space: nowrap;",
  "}",
  ".reports-export-badge.past { background: #F6E4E4; color: #9E2A2B; }",
  ".reports-export-badge.progress { background: #F6E8D2; color: #8A5A12; }",
  ".reports-export-badge.todo { background: #F3EBD3; color: #6E5420; }",
  ".reports-export-badge.done { background: #E3EDE4; color: #2F5D38; }",
  ".reports-export-badge.cant { background: #EFE8DE; color: #6E5D52; }",
  ".reports-export-empty {",
  "  margin: 8px 0 0; padding: 28px 18px; text-align: center; background: #FAF6F0;",
  "  border: 1px solid #E8DFD3; border-radius: 8px; color: #6E5D52; font-size: 10.5pt;",
  "}",
  ".reports-export-foot {",
  "  margin: 22px 0 0; padding-top: 10px; border-top: 1px solid #E8DFD3;",
  "  color: #6E5D52; font-size: 8pt; letter-spacing: 0.02em;",
  "}",
  "@media print {",
  "  .reports-export-assignee { break-after: avoid; page-break-after: avoid; }",
  "  .reports-export-table tr, .reports-export-row { break-inside: avoid; page-break-inside: avoid; }",
  "}",
].join("\n");

function escapeMultiline(value) {
  return escapeHtml(value).replace(/\r\n|\r|\n/g, "<br>");
}

function storeCodes(store) {
  return String(store || "").split(/[,|]/).map((part) => part.trim()).filter(Boolean);
}

function storeSort(a, b) {
  const ai = STORE_ORDER.indexOf(a);
  const bi = STORE_ORDER.indexOf(b);
  if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  return String(a).localeCompare(String(b));
}

function formatAsOf(value) {
  return formatFriendlyDate(value) || cellText(value);
}

function formatGeneratedAt(value, timeZone) {
  const date = value instanceof Date ? value : new Date(value || Date.now());
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone || "America/Chicago",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  } catch (err) {
    return date.toISOString();
  }
}

function overdueDays(item, row) {
  const fromRow = row && row.daysOverdue != null && row.daysOverdue !== "" ? Number(row.daysOverdue) : NaN;
  if (Number.isFinite(fromRow) && fromRow > 0) return fromRow;
  const fromItem = item && item.daysOverdue != null && item.daysOverdue !== "" ? Number(item.daysOverdue) : NaN;
  if (Number.isFinite(fromItem) && fromItem > 0) return fromItem;
  if (item && item.daysFromToday < 0) return Math.abs(Number(item.daysFromToday) || 0);
  return 0;
}

export function reportsPdfMetrics(payload) {
  const data = payload || {};
  const items = Array.isArray(data.items) && data.items.length ? data.items : [];
  const rows = Array.isArray(data.rows) ? data.rows : [];
  const source = items.length ? items : rows;
  const people = {};
  const stores = {};
  let pastDue = 0;
  source.forEach((entry) => {
    const row = entry && entry.task != null && entry.assignee != null ? entry : reportExportRow(entry);
    if (overdueDays(entry, row) > 0) pastDue += 1;
    const personKey = entry && entry.unassigned
      ? "__unassigned__"
      : String((entry && (entry.email || entry.assignedTo)) || row.email || row.assignee || "Unassigned").toLowerCase();
    people[personKey] = true;
    storeCodes(row.store || (entry && entry.store)).forEach((code) => { stores[code] = true; });
  });
  const storeList = Object.keys(stores).sort(storeSort);
  return {
    total: source.length,
    pastDue,
    people: Object.keys(people).length,
    stores: storeList.length,
    storeCodes: storeList,
  };
}

function pdfStatusBadge(item, row) {
  const statusId = normalizeTodoStatus((item && item.status) || (row && row.status));
  const overdue = overdueDays(item, row);
  if (statusId === "complete") return { label: "Done", kind: "done" };
  if (statusId === "cant_do") return { label: "Can't do", kind: "cant" };
  if (overdue > 0) return { label: "Past due", kind: "past" };
  if (statusId === "in_progress") return { label: "In progress", kind: "progress" };
  return { label: "To do", kind: "todo" };
}

function renderStoreTags(store) {
  const codes = storeCodes(store);
  if (!codes.length) return '<span class="reports-export-store">—</span>';
  return codes.map((code) => '<span class="reports-export-store">' + escapeHtml(code) + "</span>").join("");
}

function renderPdfTaskRow(item) {
  const row = item && item.task != null && item.assignee != null ? item : reportExportRow(item);
  const overdue = overdueDays(item, row);
  const badge = pdfStatusBadge(item, row);
  const dueLabel = formatAsOf(row.dueDate) || "No due date";
  return '<tr class="reports-export-row">' +
    '<td class="col-task">' +
    '<p class="reports-export-task">' + escapeHtml(row.task) + "</p>" +
    (row.details ? '<p class="reports-export-details">' + escapeMultiline(row.details) + "</p>" : "") +
    (row.assignedBy ? '<p class="reports-export-assigned">Assigned by ' + escapeHtml(row.assignedBy) + "</p>" : "") +
    "</td>" +
    '<td class="col-store">' + renderStoreTags(row.store) + "</td>" +
    '<td class="col-due"><p class="reports-export-due">' + escapeHtml(dueLabel) + "</p>" +
    (overdue > 0 ? '<p class="reports-export-overdue">' + escapeHtml(String(overdue)) + "d overdue</p>" : "") +
    "</td>" +
    '<td class="col-status"><span class="reports-export-badge ' + badge.kind + '">' + escapeHtml(badge.label) + "</span></td>" +
    "</tr>";
}

function renderPdfGroup(group) {
  const who = group.unassigned ? "Unassigned" : (group.displayName || group.email || "Unassigned");
  const email = group.email && !group.unassigned ? group.email : "";
  const count = Number(group.count != null ? group.count : ((group.items || []).length)) || 0;
  const rows = (group.items || []).map(renderPdfTaskRow).join("");
  return '<section class="reports-export-group">' +
    '<header class="reports-export-assignee">' +
    '<p class="reports-export-assignee-name">' + escapeHtml(who) +
    (email ? '<span class="reports-export-assignee-email">' + escapeHtml(email) + "</span>" : "") +
    "</p>" +
    '<span class="reports-export-assignee-count">' + count + " task" + (count === 1 ? "" : "s") + "</span>" +
    "</header>" +
    '<div class="reports-export-table-wrap"><table class="reports-export-table"><thead><tr>' +
    '<th class="col-task">Task &amp; Details</th>' +
    '<th class="col-store">Store</th>' +
    '<th class="col-due">Due</th>' +
    '<th class="col-status">Status</th>' +
    "</tr></thead><tbody>" + rows + "</tbody></table></div></section>";
}

function renderPdfKpis(metrics) {
  const storeSub = metrics.stores > 0 && metrics.stores <= 4
    ? '<p class="reports-export-kpi-sub">' + escapeHtml(metrics.storeCodes.join(", ")) + "</p>"
    : "";
  return '<section class="reports-export-kpis">' +
    '<article class="reports-export-kpi"><p class="reports-export-kpi-label">Total Tasks</p>' +
    '<p class="reports-export-kpi-value" data-kpi="total-tasks">' + metrics.total + "</p></article>" +
    '<article class="reports-export-kpi"><p class="reports-export-kpi-label">Past Due</p>' +
    '<p class="reports-export-kpi-value' + (metrics.pastDue > 0 ? " is-alert" : "") + '" data-kpi="past-due">' +
    metrics.pastDue + "</p></article>" +
    '<article class="reports-export-kpi"><p class="reports-export-kpi-label">People</p>' +
    '<p class="reports-export-kpi-value" data-kpi="people">' + metrics.people + "</p></article>" +
    '<article class="reports-export-kpi"><p class="reports-export-kpi-label">Stores</p>' +
    '<p class="reports-export-kpi-value" data-kpi="stores">' + metrics.stores + "</p>" + storeSub + "</article>" +
    "</section>";
}

function pdfGroups(data) {
  if (Array.isArray(data.groups) && data.groups.length) return data.groups;
  if (Array.isArray(data.items) && data.items.length) return groupPastDueItems(data.items);
  return [];
}

function pdfFilterPills(data) {
  if (Array.isArray(data.filterPills) && data.filterPills.length) return data.filterPills;
  if (data.filterSummary && data.filterSummary !== "None") {
    return String(data.filterSummary).split(" · ").filter(Boolean).map((label) => (
      label.indexOf("Due date:") === 0 ? "Due:" + label.slice("Due date:".length) : label
    ));
  }
  return ["All tasks"];
}

export function renderReportsPdfHtml(payload) {
  const data = payload || {};
  const groups = pdfGroups(data);
  const metrics = reportsPdfMetrics(data);
  const pills = pdfFilterPills(data);
  const title = data.title && data.title !== "B6 Reports" ? data.title : "To-Do Report";
  const asOf = formatAsOf(data.asOf);
  const generated = formatGeneratedAt(data.generatedAt, data.timezone);
  const body = groups.length
    ? groups.map(renderPdfGroup).join("")
    : '<div class="reports-export-empty">No tasks match the selected filters</div>';

  return "<style>" + REPORTS_PDF_CSS + "</style>" +
    '<article class="reports-export brand-b6">' +
    '<header class="reports-export-masthead">' +
    "<div><p class=\"reports-export-eyebrow\">B6 MANAGEMENT · REPORTS</p>" +
    "<h1>" + escapeHtml(title) + "</h1></div>" +
    '<div class="reports-export-meta">' +
    (asOf ? "<p>As of " + escapeHtml(asOf) + "</p>" : "") +
    (generated ? "<p>Generated " + escapeHtml(generated) + "</p>" : "") +
    "</div></header>" +
    renderPdfKpis(metrics) +
    '<div class="reports-export-filters"><span class="reports-export-filters-label">Filters</span>' +
    pills.map((pill) => '<span class="reports-export-pill">' + escapeHtml(pill) + "</span>").join("") +
    "</div>" +
    body +
    '<footer class="reports-export-foot">B6 Management · Confidential internal report</footer>' +
    "</article>";
}

export function reportsPdfDocument(payload, html) {
  const data = payload || {};
  const title = data.title && data.title !== "B6 Reports" ? data.title : "To-Do Report";
  return "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
    "<title>" + escapeHtml(title) + "</title></head><body>" +
    (html || renderReportsPdfHtml(data)) +
    "</body></html>";
}

function printHtmlInWindow(docHtml, title) {
  const win = window.open("", "_blank");
  if (!win) return false;
  win.document.open();
  win.document.write(docHtml);
  win.document.close();
  win.document.title = title;
  const trigger = () => {
    try { win.focus(); win.print(); } catch (err) { /* The fallback print host still covers this. */ }
  };
  if (win.document.readyState === "complete") setTimeout(trigger, 50);
  else win.addEventListener("load", () => setTimeout(trigger, 50));
  return true;
}

export async function printReportsPdf(payload, html) {
  const markup = html || renderReportsPdfHtml(payload);
  const title = (payload && payload.title) || "To-Do Report";
  if (typeof window !== "undefined" && printHtmlInWindow(reportsPdfDocument(payload, markup), title)) return;

  const previous = document.title;
  const host = document.createElement("div");
  host.id = "reports-export-print";
  host.innerHTML = markup;
  document.body.classList.add("reports-export-printing");
  document.body.appendChild(host);
  document.title = title;
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    document.title = previous;
    document.body.classList.remove("reports-export-printing");
    if (host.parentNode) host.parentNode.removeChild(host);
    window.removeEventListener("afterprint", restore);
  };
  window.addEventListener("afterprint", restore);
  setTimeout(restore, 120000);
  window.print();
}

function xmlEscape(value) {
  return cellText(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function colLetter(index) {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function sheetRows(payload) {
  const data = payload || {};
  const countLine = data.resultCount
    ? resultCountLabel(data.resultCount)
    : (data.emptyNote || "0 results matching filters");
  const lines = [
    ["B6 Reports"],
    ["As of " + (data.asOf || "") + (data.timezone ? " (" + data.timezone + ")" : "")],
    ["Filters: " + (data.filterSummary || "None")],
    [countLine],
    [],
    REPORT_EXPORT_COLUMNS.map((column) => column.label),
  ];
  (data.rows || []).forEach((row) => {
    lines.push(REPORT_EXPORT_COLUMNS.map((column) => {
      if (OPTIONAL_KEYS[column.key] && !row[column.key]) return "";
      return cellText(row[column.key]);
    }));
  });
  return lines;
}

function worksheetXml(lines) {
  const rows = lines.map((line, rowIndex) => {
    const r = rowIndex + 1;
    const cells = (line || []).map((value, colIndex) => {
      const ref = colLetter(colIndex) + r;
      return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + xmlEscape(value) + "</t></is></c>";
    }).join("");
    return '<row r="' + r + '">' + cells + "</row>";
  }).join("");
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    "<sheetData>" + rows + "</sheetData></worksheet>";
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function u16(value) {
  return [value & 0xFF, (value >>> 8) & 0xFF];
}

function u32(value) {
  return [value & 0xFF, (value >>> 8) & 0xFF, (value >>> 16) & 0xFF, (value >>> 24) & 0xFF];
}

function concatBytes(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  parts.forEach((part) => {
    out.set(part, offset);
    offset += part.length;
  });
  return out;
}

export function zipStore(files) {
  const encoder = new TextEncoder();
  const locals = [];
  const centrals = [];
  let offset = 0;
  files.forEach((file) => {
    const name = encoder.encode(file.name);
    const data = typeof file.data === "string" ? encoder.encode(file.data) : file.data;
    const crc = crc32(data);
    const local = concatBytes([
      new Uint8Array([0x50, 0x4b, 0x03, 0x04, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
      new Uint8Array(u32(crc)),
      new Uint8Array(u32(data.length)),
      new Uint8Array(u32(data.length)),
      new Uint8Array(u16(name.length)),
      new Uint8Array(u16(0)),
      name,
      data,
    ]);
    const central = concatBytes([
      new Uint8Array([0x50, 0x4b, 0x01, 0x02, 20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
      new Uint8Array(u32(crc)),
      new Uint8Array(u32(data.length)),
      new Uint8Array(u32(data.length)),
      new Uint8Array(u16(name.length)),
      new Uint8Array(u16(0)),
      new Uint8Array(u16(0)),
      new Uint8Array(u16(0)),
      new Uint8Array(u16(0)),
      new Uint8Array(u32(0)),
      new Uint8Array(u32(offset)),
      name,
    ]);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  });
  const centralDir = concatBytes(centrals);
  const end = concatBytes([
    new Uint8Array([0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0]),
    new Uint8Array(u16(files.length)),
    new Uint8Array(u16(files.length)),
    new Uint8Array(u32(centralDir.length)),
    new Uint8Array(u32(offset)),
    new Uint8Array(u16(0)),
  ]);
  return concatBytes(locals.concat([centralDir, end]));
}

export function buildReportsXlsx(payload) {
  const sheet = worksheetXml(sheetRows(payload));
  return zipStore([
    {
      name: "[Content_Types].xml",
      data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        "</Types>",
    },
    {
      name: "_rels/.rels",
      data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        "</Relationships>",
    },
    {
      name: "xl/workbook.xml",
      data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets><sheet name="B6 Reports" sheetId="1" r:id="rId1"/></sheets></workbook>',
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        "</Relationships>",
    },
    { name: "xl/worksheets/sheet1.xml", data: sheet },
  ]);
}

export function downloadReportsExcel(payload) {
  const bytes = buildReportsXlsx(payload);
  const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = (payload && payload.fileName) || reportsExcelFilename(payload && payload.asOf);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function readZipEntries(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const decoder = new TextDecoder();
  const entries = [];
  let offset = 0;
  while (offset + 30 <= view.length) {
    if (view[offset] !== 0x50 || view[offset + 1] !== 0x4b || view[offset + 2] !== 0x03 || view[offset + 3] !== 0x04) break;
    const method = view[offset + 8] | (view[offset + 9] << 8);
    const size = view[offset + 18] | (view[offset + 19] << 8) | (view[offset + 20] << 16) | (view[offset + 21] << 24);
    const nameLen = view[offset + 26] | (view[offset + 27] << 8);
    const extraLen = view[offset + 28] | (view[offset + 29] << 8);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const name = decoder.decode(view.subarray(nameStart, nameStart + nameLen));
    const data = view.subarray(dataStart, dataStart + size);
    entries.push({ name, method, text: decoder.decode(data), data });
    offset = dataStart + size;
  }
  return entries;
}
