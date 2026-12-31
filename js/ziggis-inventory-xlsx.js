// Monthly inventory workbook. Built in the browser from a saved snapshot.
import { zipStore } from "./past-due-export.js";
import { monthlyJournal } from "./ziggis-inventory-math.js";

function esc(value) {
  return String(value == null ? "" : value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function col(i) {
  let out = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
  return out;
}

export function monthlySheetRows(snapshot, last, storeLabel) {
  const journal = monthlyJournal(snapshot.totals, last);
  const before = (last && last.totals) || {};
  const lastTotal = last ? Number(before.total) || 0 : null;
  const rows = [
    ["MONTHLY INVENTORY FORM", storeLabel || "", snapshot.period],
    ["", "This Month", "Last Month" + (last ? " (" + last.period + ")" : ""), "QB Difference"],
  ];
  journal.forEach((j) => rows.push([j.label + " Total", j.current, last ? j.last : "", last ? j.diff : ""]));
  rows.push(["GRAND TOTAL", snapshot.totals.total, last ? lastTotal : "", last ? Math.round((snapshot.totals.total - lastTotal) * 100) / 100 : ""]);
  if (last) {
    rows.push([], ["QuickBooks Inventory Journal Entry", "Debits", "Credits"]);
    journal.forEach((j) => j.entries.forEach((e) => rows.push([e.account, e.debit === null ? "" : e.debit, e.credit === null ? "" : e.credit])));
  }
  rows.push([], ["Location #", "Product Type", "Category", "Display Name", "Storage", "On Floor", "Quantity", "UOM", "Cost", "Total"]);
  snapshot.rows.forEach((r) => rows.push([r.location, r.type, r.category, r.name, r.storage, r.floor, r.qty, r.uom, r.price, r.value]));
  if (snapshot.local && snapshot.local.length) {
    rows.push([], ["Location Specific Items"], ["B/F/R", "Product Description", "Qty", "UOM", "Cost", "Total", "Storage", "On Floor"]);
    snapshot.local.forEach((r) => rows.push([r.type, r.name, r.qty, r.uom, r.price, r.value, r.storage !== undefined ? r.storage : r.qty, r.storage !== undefined ? r.floor : 0]));
  }
  return rows;
}

export function buildXlsx(sheetName, rows) {
  const data = rows.map((line, r) => '<row r="' + (r + 1) + '">' + line.map((v, c) => {
    if (v === "" || v === null || v === undefined) return "";
    const ref = col(c) + (r + 1);
    if (typeof v === "number" && Number.isFinite(v)) return '<c r="' + ref + '"><v>' + v + "</v></c>";
    return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + esc(v) + "</t></is></c>";
  }).join("") + "</row>").join("");
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return zipStore([
    { name: "[Content_Types].xml", data: head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>' },
    { name: "_rels/.rels", data: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: "xl/workbook.xml", data: head + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + esc(String(sheetName).slice(0, 31)) + '" sheetId="1" r:id="rId1"/></sheets></workbook>' },
    { name: "xl/_rels/workbook.xml.rels", data: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>' },
    { name: "xl/worksheets/sheet1.xml", data: head + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + data + "</sheetData></worksheet>" },
  ]);
}

export function monthlyXlsxName(store, period) {
  return store + "-Monthly-Inventory-" + String(period).replace(" ", "-") + ".xlsx";
}

export function bytesToBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
