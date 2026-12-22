// Reports page helpers for to-do status. Changing a status updates the
// in-memory report and the clicked button; the page itself stays put.

import { normalizeTodoStatus, statusLabel } from "./past-due-filters.js";
import { createTodoStatusControl } from "./todos.js";

function sameTodo(row, todoId) {
  return String(row && row.todoId || "") === String(todoId || "");
}

function writeStatus(row, status) {
  if (!row) return;
  const next = normalizeTodoStatus(status);
  row.status = next;
  row.statusLabel = statusLabel(next);
}

export function rememberPastDueTodoStatus(report, todoId, status) {
  if (!report) return report;
  const apply = (row) => {
    if (sameTodo(row, todoId)) writeStatus(row, status);
  };
  if (Array.isArray(report.items)) report.items.forEach(apply);
  (report.groups || []).forEach((group) => {
    (group.items || []).forEach(apply);
  });
  return report;
}

export function createPastDueStatusControl(item, options) {
  return createTodoStatusControl(item, options);
}
