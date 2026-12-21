import { api } from "./api.js";
import { formatChicagoWhen } from "./dates.js";
import { isAdmin } from "./roles.js";

// Admin-only removal of a saved record. The script checks the same rule again.
export function canDeleteRecords(user) {
  return isAdmin(user);
}

export function deleteConfirmMessage(record) {
  const label = String(record && record.label || "").trim() || "this record";
  const kind = record && record.kind;
  if (kind === "cert") {
    return "Delete " + label + "? This removes the certification record and every saved answer. It cannot be undone.";
  }
  if (kind === "audit") {
    return "Delete " + label + "? This removes the audit, its saved answers, and any to-dos created from it. It cannot be undone.";
  }
  if (kind === "log") {
    return "Delete " + label + "? This removes the checklist run and its line answers. It cannot be undone.";
  }
  if (kind === "equipment") {
    return "Delete " + label + "? Reported problems stay on the Issues list. This cannot be undone.";
  }
  if (kind === "issue") {
    return "Delete " + label + "? This removes the report and any to-do created from it. It cannot be undone.";
  }
  if (kind === "todo" && record.alsoReport) {
    return "Delete " + label + "? This removes the task and the question report it came from. It cannot be undone.";
  }
  if (kind === "todo") {
    return "Delete " + label + "? This removes the task. It cannot be undone.";
  }
  if (kind === "certReport") {
    return "Delete the report on " + label + "? This removes the report and its admin to-do. It cannot be undone.";
  }
  return "Delete " + label + "? It cannot be undone.";
}

const RECORD_ROW_CLASSES = ["cert-review-item", "past-due-item", "log-card", "card"];

export function deletedRecordRow(node) {
  let current = node;
  while (current) {
    const classes = String(current.className || "").split(/\s+/);
    for (let i = 0; i < RECORD_ROW_CLASSES.length; i += 1) {
      if (classes.indexOf(RECORD_ROW_CLASSES[i]) !== -1) return current;
    }
    current = current.parentElement;
  }
  return null;
}

export function recordDeleteButton(record, onDeleted) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "danger";
  button.textContent = "Delete";
  button.setAttribute("data-action", "delete-record");
  button.addEventListener("click", async (event) => {
    if (event) {
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
    }
    if (typeof record.before === "function" && record.before() === false) return;
    if (!window.confirm(deleteConfirmMessage(record))) return;
    button.disabled = true;
    try {
      const result = await api(record.action, record.payload || {});
      const row = deletedRecordRow(button);
      if (row && row.remove) row.remove();
      if (onDeleted) await onDeleted(result);
    } catch (err) {
      button.disabled = false;
      window.alert((err && err.message) || "Could not delete that.");
    }
  });
  return button;
}

// Move the address bar without a hashchange. Assigning location.hash reloads
// the list, and that reload used to sit on "Loading…" while the spreadsheet
// was still committing the delete.
export function setHashQuiet(hash) {
  const next = String(hash || "");
  if (!next) return;
  let current = "";
  try { current = location.hash || ""; } catch (err) { current = ""; }
  if (current === next) return;
  try {
    if (typeof history !== "undefined" && history && typeof history.pushState === "function") {
      history.pushState(null, "", next);
      return;
    }
  } catch (err) {}
  try { location.hash = next; } catch (err2) {}
}

export function appendRecordDelete(parent, user, record, onDeleted) {
  if (!parent || !canDeleteRecords(user)) return null;
  const button = recordDeleteButton(record, onDeleted);
  parent.appendChild(button);
  return button;
}

export function savedAuditList(audits, user, onDeleted) {
  const box = document.createElement("div");
  box.className = "card";
  const title = document.createElement("h2");
  title.textContent = "Saved audits";
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "Admins can remove a test audit. This also removes its answers and any to-dos created from it.";
  box.append(title, note);
  const rows = audits || [];
  if (!rows.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No saved audits for this store.";
    box.appendChild(empty);
    return box;
  }
  rows.forEach((audit) => {
    const card = document.createElement("div");
    card.className = "past-due-item";
    const name = document.createElement("strong");
    name.textContent = audit.templateName || "Audit";
    const meta = document.createElement("p");
    meta.className = "muted";
    const state = audit.paused ? "Paused" : (audit.submitted ? "Submitted" : "In progress");
    const when = formatChicagoWhen(audit.startedAt) || audit.startedAt || "";
    const score = audit.submitted ? (audit.score + " / " + audit.maxScore) : "";
    meta.textContent = [state, audit.auditorEmail, when, score].filter(Boolean).join(" · ");
    const actions = document.createElement("div");
    actions.className = "nav-row";
    appendRecordDelete(actions, user, {
      kind: "audit",
      label: (audit.templateName || "Audit") + (audit.store ? " at " + audit.store : ""),
      action: "deleteAudit",
      payload: { auditId: audit.auditId },
    }, onDeleted);
    card.append(name, meta, actions);
    box.appendChild(card);
  });
  return box;
}
