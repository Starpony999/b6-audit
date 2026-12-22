import { escapeHtml } from "./audit-ui.js";
import { filterChips, filterPastDueItems, groupPastDueItems, statusLabel } from "./past-due-filters.js";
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
  const scoped = view && view.company && view.company !== "all"
    ? filterToStores(source, view.stores || [])
    : source;
  return filterPastDueItems(scoped, filters, today);
}

export function reportsFilterSummary(filters, people, extras) {
  const chips = filterChips(filters, people).map((chip) => chip.label);
  if (extras && extras.storeLabel) chips.unshift("Store: " + extras.storeLabel);
  return chips.length ? chips.join(" · ") : "None";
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
    details: cellText(item && item.details),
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
  const storeLabel = opts.company && opts.company !== "all" ? (opts.storeLabel || opts.company) : "";
  return {
    title: "B6 Reports",
    asOf: today,
    timezone: (report && report.timezone) || "America/Chicago",
    filterSummary: reportsFilterSummary(filters, (report && report.people) || [], { storeLabel }),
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

export function renderReportsPdfHtml(payload) {
  const data = payload || {};
  const rows = data.rows || [];
  const groups = data.groups || [];
  const countLine = data.resultCount
    ? resultCountLabel(data.resultCount)
    : (data.emptyNote || "0 results matching filters");
  const groupHtml = groups.length
    ? groups.map((group) => {
      const who = group.unassigned ? "Unassigned" : (group.displayName || group.email || "Unassigned");
      const email = group.email && !group.unassigned ? " (" + group.email + ")" : "";
      const items = (group.items || []).map((item) => {
        const row = reportExportRow(item);
        const bits = [
          row.store ? "Store: " + escapeHtml(row.store) : "",
          row.dueDate ? "Due: " + escapeHtml(row.dueDate) : "",
          row.daysOverdue && row.daysOverdue !== "0" ? escapeHtml(row.daysOverdue) + " day" + (row.daysOverdue === "1" ? "" : "s") + " overdue" : "",
          row.status ? escapeHtml(row.status) : "",
          row.assignedBy ? "Assigned by " + escapeHtml(row.assignedBy) : "",
        ].filter(Boolean);
        return '<article class="reports-export-item">' +
          "<strong>" + escapeHtml(row.task) + "</strong>" +
          (bits.length ? '<p class="reports-export-meta">' + bits.join(" · ") + "</p>" : "") +
          (row.details ? "<p>" + escapeHtml(row.details) + "</p>" : "") +
          "</article>";
      }).join("");
      return '<section class="reports-export-group">' +
        "<h2>" + escapeHtml(who) + escapeHtml(email) + "</h2>" +
        "<p>" + group.count + " task" + (group.count === 1 ? "" : "s") + "</p>" +
        items +
        "</section>";
    }).join("")
    : '<p class="reports-export-empty">' + escapeHtml(data.emptyNote || "0 results matching filters") + "</p>";

  const tableRows = rows.map((row) => (
    "<tr>" + REPORT_EXPORT_COLUMNS.map((column) => {
      const value = OPTIONAL_KEYS[column.key] && !row[column.key] ? "" : cellText(row[column.key]);
      return "<td>" + escapeHtml(value) + "</td>";
    }).join("") + "</tr>"
  )).join("");

  return '<article class="reports-export brand-b6">' +
    '<header class="reports-export-head">' +
    '<img src="assets/b6-logo.png" alt="B6 Management Group">' +
    "<div><p>B6 Management</p>" +
    "<h1>" + escapeHtml(data.title || "B6 Reports") + "</h1>" +
    "<p>As of " + escapeHtml(data.asOf || "") +
    (data.timezone ? " (" + escapeHtml(data.timezone) + ")" : "") + "</p>" +
    "<p>Filters: " + escapeHtml(data.filterSummary || "None") + "</p>" +
    "<p>" + escapeHtml(countLine) + "</p></div></header>" +
    groupHtml +
    (rows.length
      ? '<div class="reports-export-table-wrap"><table class="reports-export-table"><thead><tr>' +
        REPORT_EXPORT_COLUMNS.map((column) => "<th>" + escapeHtml(column.label) + "</th>").join("") +
        "</tr></thead><tbody>" + tableRows + "</tbody></table></div>"
      : "") +
    "</article>";
}

export async function printReportsPdf(payload, html) {
  const previous = document.title;
  const host = document.createElement("div");
  host.id = "reports-export-print";
  host.innerHTML = html || renderReportsPdfHtml(payload);
  document.body.classList.add("reports-export-printing");
  document.body.appendChild(host);
  document.title = (payload && payload.fileName ? payload.fileName.replace(/\.xlsx$/, "") : "B6 Reports");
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

function zipStore(files) {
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
