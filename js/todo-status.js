// Status-change safeguards for To-Dos and Reports.
// Can't do needs a 50-character reason. Complete and Can't do leave a
// one-line Undo notice in place of the card.

import { isClosedStatus, normalizeTodoStatus, statusLabel } from "./past-due-filters.js";

export const CANT_DO_MIN_CHARS = 50;
export const CANT_DO_MAX_CHARS = 2000;

export function cantDoCommentText(raw) {
  return String(raw == null ? "" : raw).trim();
}

export function cantDoCommentLength(raw) {
  return cantDoCommentText(raw).length;
}

export function cantDoCommentReady(raw) {
  const length = cantDoCommentLength(raw);
  return length >= CANT_DO_MIN_CHARS && length <= CANT_DO_MAX_CHARS;
}

export function cantDoCounterText(raw) {
  return cantDoCommentLength(raw) + " / " + CANT_DO_MIN_CHARS + " characters minimum";
}

export function cantDoRejectMessage() {
  return "Write at least " + CANT_DO_MIN_CHARS + " characters explaining why this can't be done.";
}

export function closedStatusNoticeLabel(status) {
  const id = normalizeTodoStatus(status);
  if (id === "cant_do") return "Can't do";
  if (id === "complete") return "Complete";
  return statusLabel(id);
}

export function todoLeavesActiveList(status) {
  return isClosedStatus(status);
}

export function replaceInPlace(oldNode, newNode) {
  if (!oldNode || !newNode) return newNode;
  const parent = oldNode.parentElement;
  if (!parent) return newNode;
  parent.insertBefore(newNode, oldNode);
  oldNode.remove();
  return newNode;
}

function closeExistingPrompt(host) {
  if (!host || !host.querySelector) return;
  const existing = host.querySelector(".cant-do-prompt");
  if (existing) existing.remove();
}

export function openCantDoPrompt(host, options) {
  const info = options || {};
  if (!host) return null;
  closeExistingPrompt(host);

  const form = document.createElement("form");
  form.className = "cant-do-prompt";
  form.setAttribute("data-cant-do-prompt", "1");

  const heading = document.createElement("p");
  heading.className = "cant-do-prompt-title";
  heading.textContent = "Why can't this be done?";

  const label = document.createElement("label");
  const fieldId = "cant-do-reason-" + String((info.todo && info.todo.todoId) || "task");
  label.htmlFor = fieldId;
  label.textContent = "Reason";

  const input = document.createElement("textarea");
  input.id = fieldId;
  input.name = "comment";
  input.rows = 4;
  input.maxLength = CANT_DO_MAX_CHARS;
  input.setAttribute("maxlength", String(CANT_DO_MAX_CHARS));
  input.placeholder = "Write at least 50 characters so the team knows why.";

  const counter = document.createElement("p");
  counter.className = "muted cant-do-count";
  counter.setAttribute("role", "status");
  counter.textContent = cantDoCounterText("");

  const error = document.createElement("p");
  error.className = "error cant-do-error";
  error.hidden = true;

  const actions = document.createElement("div");
  actions.className = "nav-row cant-do-actions";

  const confirm = document.createElement("button");
  confirm.type = "submit";
  confirm.className = "cant-do-confirm";
  confirm.textContent = "Save Can't do";
  confirm.disabled = true;

  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "secondary cant-do-cancel";
  cancel.textContent = "Cancel";

  function sync() {
    counter.textContent = cantDoCounterText(input.value);
    confirm.disabled = !cantDoCommentReady(input.value);
  }

  function close() {
    form.remove();
  }

  input.addEventListener("input", sync);
  cancel.addEventListener("click", () => {
    close();
    if (info.onCancel) info.onCancel();
  });
  async function submitPrompt(event) {
    if (event && event.preventDefault) event.preventDefault();
    const comment = cantDoCommentText(input.value);
    if (!cantDoCommentReady(comment)) {
      error.hidden = false;
      error.textContent = cantDoRejectMessage();
      sync();
      return;
    }
    confirm.disabled = true;
    cancel.disabled = true;
    input.disabled = true;
    error.hidden = true;
    try {
      if (info.onConfirm) await info.onConfirm(comment);
      close();
    } catch (err) {
      error.hidden = false;
      error.textContent = (err && err.message) || "That status could not be saved.";
      input.disabled = false;
      cancel.disabled = false;
      sync();
    }
  }
  form.addEventListener("submit", submitPrompt);

  actions.append(confirm, cancel);
  form.append(heading, label, input, counter, error, actions);
  host.appendChild(form);
  if (input.focus) input.focus();
  sync();
  return form;
}

export function buildClosedUndoNotice(options) {
  const info = options || {};
  const notice = document.createElement("div");
  notice.className = (info.row ? "past-due-item " : "card ") + "todo-closed-notice";
  notice.setAttribute("data-todo-closed", String((info.todo && info.todo.todoId) || info.todoId || ""));
  notice.setAttribute("role", "status");

  const name = document.createElement("strong");
  name.className = "todo-closed-name";
  name.textContent = String((info.todo && info.todo.title) || info.title || "To-do");

  const status = document.createElement("span");
  status.className = "todo-closed-status";
  status.textContent = closedStatusNoticeLabel(info.status);

  const undo = document.createElement("button");
  undo.type = "button";
  undo.className = "secondary todo-closed-undo";
  undo.textContent = "Undo";

  const error = document.createElement("p");
  error.className = "error todo-closed-error";
  error.hidden = true;

  undo.addEventListener("click", async () => {
    undo.disabled = true;
    error.hidden = true;
    try {
      if (info.onUndo) await info.onUndo();
    } catch (err) {
      error.hidden = false;
      error.textContent = (err && err.message) || "That to-do could not be restored.";
      undo.disabled = false;
    }
  });

  notice.append(name, status, undo, error);
  return notice;
}

export function showClosedUndoNotice(host, options) {
  const notice = buildClosedUndoNotice(options);
  return replaceInPlace(host, notice);
}
