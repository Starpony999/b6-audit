// Reports page helpers for To-Do status changes. The list stays on screen;
// only the clicked row, its in-memory item, and nearby counts are updated.

import {
  filterPastDueItems,
  normalizeTodoStatus,
} from "./past-due-filters.js";

export function pastDueTodoId(item) {
  return String(item && item.todoId || "");
}

export function applyPastDueItemStatus(report, todoId, status) {
  const id = String(todoId || "");
  const next = normalizeTodoStatus(status);
  const touch = (item) => {
    if (pastDueTodoId(item) !== id) return;
    item.status = next;
  };
  if (report && Array.isArray(report.items)) report.items.forEach(touch);
  ((report && report.groups) || []).forEach((group) => {
    (group.items || []).forEach(touch);
  });
  return next;
}

export function pastDueItemMatchesFilters(item, filters, today) {
  return filterPastDueItems([item], filters, today).length === 1;
}

export function dropPastDueItem(report, todoId) {
  if (!report) return report;
  const id = String(todoId || "");
  const keep = (row) => pastDueTodoId(row) !== id;
  if (Array.isArray(report.items)) report.items = report.items.filter(keep);
  if (Array.isArray(report.groups)) {
    report.groups = report.groups.map((group) => {
      const items = (group.items || []).filter(keep);
      return Object.assign({}, group, { items, count: items.length });
    }).filter((group) => group.items.length);
  }
  return report;
}

export function pastDueResultSummary(count, today, timezone, companyNote) {
  const total = Number(count) || 0;
  return String(companyNote || "") + "As of " + (today || "") + " (" + (timezone || "America/Chicago") + "). " +
    total + " result" + (total === 1 ? "" : "s") + ".";
}
