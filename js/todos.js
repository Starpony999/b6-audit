// To-Dos page views. The server already returns every open task this person
// can see. This file splits that list into My To-Dos and Other To-Dos, then
// applies the status pills inside the active tab.

import { hasCapability, isAdmin } from "./roles.js";
import { normalizeTodoStatus } from "./past-due-filters.js";
import { formatChicagoCreatedWhen } from "./dates.js";

export const TODO_TABS = [
  { id: "mine", label: "My To-Dos" },
  { id: "other", label: "Other To-Dos" },
  { id: "recurring", label: "Recurring" },
];

export const TODO_STATUS_FILTERS = [
  { id: "all", label: "All" },
  { id: "todo", label: "To Do" },
  { id: "in_progress", label: "In Progress" },
  { id: "past", label: "Past Due" },
];

export function todoEmailKey(email) {
  return String(email || "").trim().toLowerCase();
}

export function todoAssigneeKeys(raw) {
  const seen = new Set();
  const out = [];
  String(raw || "").split(/[,|]/).forEach((part) => {
    const key = todoEmailKey(part);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(key);
  });
  return out;
}

export function todoAssignedToMe(todo, email) {
  const me = todoEmailKey(email);
  if (!me) return false;
  return todoAssigneeKeys(todo && todo.assignedTo).indexOf(me) !== -1;
}

export function todoUnassigned(todo) {
  return todoAssigneeKeys(todo && todo.assignedTo).length === 0;
}

export function todoAssignedByMe(todo, email) {
  const me = todoEmailKey(email);
  const by = todoEmailKey(todo && todo.assignedBy);
  return !!(me && by && me === by);
}

export function canSeeOtherTodos(user) {
  return isAdmin(user) || hasCapability(user, "todos");
}

export function canSeeRecurringTodos(user) {
  return isAdmin(user) || hasCapability(user, "todos");
}

// Assigned to you, including a shared task where you are one of the people,
// plus store-wide unassigned work. Everything else visible belongs on Other.
export function isMineTodo(todo, email) {
  return todoAssignedToMe(todo, email) || todoUnassigned(todo);
}

export function isOtherTodo(todo, email) {
  return !isMineTodo(todo, email);
}

export function mineTodos(todos, email) {
  return (todos || []).filter((todo) => isMineTodo(todo, email));
}

export function otherTodos(todos, email) {
  return (todos || []).filter((todo) => isOtherTodo(todo, email));
}

export function todosForTab(todos, tab, email) {
  if (String(tab || "") === "recurring") return [];
  return String(tab || "mine") === "other" ? otherTodos(todos, email) : mineTodos(todos, email);
}

export function resolveTodoTab(tab, user) {
  const id = String(tab || "");
  if (id === "other" && canSeeOtherTodos(user)) return "other";
  if (id === "recurring" && canSeeRecurringTodos(user)) return "recurring";
  return "mine";
}

export function resolveTodoStatusFilter(choice) {
  const id = String(choice || "all").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (id === "to_do" || id === "todo") return "todo";
  if (id === "in_progress" || id === "inprogress") return "in_progress";
  if (id === "past" || id === "past_due" || id === "pastdue") return "past";
  return "all";
}

export function filterTodosByStatus(todos, choice) {
  const id = resolveTodoStatusFilter(choice);
  const list = Array.isArray(todos) ? todos : [];
  if (id === "all") return list.slice();
  if (id === "past") {
    return list.filter((todo) => String(todo && todo.dueState || "") === "past");
  }
  return list.filter((todo) => normalizeTodoStatus(todo && todo.status) === id);
}

export function showAssignedByYou(todo, email) {
  return todoAssignedByMe(todo, email) && isOtherTodo(todo, email);
}

export function todoTabCounts(todos, email, recurringCount) {
  return {
    mine: mineTodos(todos, email).length,
    other: otherTodos(todos, email).length,
    recurring: Number(recurringCount) || 0,
  };
}

export function emptyTodoTabMessage(tab, fallback, tabCount) {
  if (String(tab || "") === "other" && !tabCount) return "No other to-dos.";
  if (String(tab || "") === "recurring" && !tabCount) return "No recurring to-dos or scheduled audits.";
  return fallback || "No open to-dos.";
}

function cleanTodoMeta(value) {
  const text = String(value == null ? "" : value).trim();
  if (!text || text === "undefined" || text === "null" || text === "Invalid Date") return "";
  return text;
}

export function todoCreatedWhen(todo) {
  return formatChicagoCreatedWhen(todo && (todo.created_at || todo.createdAt));
}

export function todoCreatedByLabel(todo) {
  const name = cleanTodoMeta(todo && (todo.created_by_name || todo.createdByName || todo.assignedByName));
  if (name) return name;
  const email = cleanTodoMeta(todo && (todo.created_by || todo.createdBy || todo.assignedBy));
  if (email) return email;
  if (todo && cleanTodoMeta(todo.scheduleId)) return "System";
  return "";
}

export function formatTodoCreatedLine(todo) {
  const when = todoCreatedWhen(todo);
  const who = todoCreatedByLabel(todo);
  if (when && who) return "Created " + when + " by " + who;
  if (when) return "Created " + when;
  if (who) return "Created by " + who;
  return "";
}

export function isTodoDueDateLocked(todo) {
  const value = todo && (todo.due_date_locked != null && todo.due_date_locked !== ""
    ? todo.due_date_locked
    : todo.dueDateLocked);
  if (value === true || value === 1) return true;
  const text = String(value == null ? "" : value).trim().toLowerCase();
  return text === "true" || text === "yes" || text === "1" || text === "locked";
}

export function todoDueDateCanEdit(todo) {
  return !isTodoDueDateLocked(todo);
}

export function todoDueDateText(todo, formattedDue) {
  const due = formattedDue || "No due date";
  if (!isTodoDueDateLocked(todo)) return "Due: " + due;
  return "Due: " + due + " · Due date locked";
}

export function todoDueDateLockedHtml(todo, formattedDue, escapeHtml) {
  const due = formattedDue || "No due date";
  const safe = typeof escapeHtml === "function" ? escapeHtml(due) : String(due);
  return '<p class="muted todo-due-locked"><span class="todo-due-lock-icon" aria-hidden="true"></span>' +
    "Due: " + safe + " · Due date locked</p>";
}

function tabButton(tab, selected, count) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = selected ? "button" : "button secondary";
  button.setAttribute("data-todo-tab", tab.id);
  if (selected) button.setAttribute("aria-current", "page");
  const label = count == null ? tab.label : tab.label + " (" + count + ")";
  button.textContent = label;
  return button;
}

export function paintTodoTabs(root, model) {
  if (!root) return;
  const info = model || {};
  const user = info.user;
  const showOther = canSeeOtherTodos(user);
  const showRecurring = canSeeRecurringTodos(user);
  const tab = resolveTodoTab(info.tab, user);
  const counts = info.counts || { mine: 0, other: 0, recurring: 0 };
  root.textContent = "";
  if (root.classList) {
    root.classList.add("nav-row");
    root.classList.add("builder-area-nav");
    root.classList.add("todo-view-tabs");
  }
  root.setAttribute("aria-label", "To-Dos");
  TODO_TABS.forEach((item) => {
    if (item.id === "other" && !showOther) return;
    if (item.id === "recurring" && !showRecurring) return;
    const count = item.id === "other" ? counts.other : item.id === "recurring" ? counts.recurring : counts.mine;
    const button = tabButton(item, item.id === tab, count);
    button.addEventListener("click", () => {
      if (item.id === tab) return;
      if (info.onChange) info.onChange(item.id);
    });
    root.appendChild(button);
  });
}

export function paintTodoStatusFilter(root, model) {
  if (!root) return;
  const info = model || {};
  const choice = resolveTodoStatusFilter(info.choice);
  root.textContent = "";
  if (root.classList) root.classList.add("todo-status-bar");
  root.setAttribute("role", "toolbar");
  root.setAttribute("aria-label", "Status");
  TODO_STATUS_FILTERS.forEach((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "todo-status-pill" + (item.id === choice ? " is-current" : "");
    button.setAttribute("data-todo-status", item.id);
    button.setAttribute("aria-pressed", item.id === choice ? "true" : "false");
    button.textContent = item.label;
    button.addEventListener("click", () => {
      if (item.id === choice) return;
      if (info.onChange) info.onChange(item.id);
    });
    root.appendChild(button);
  });
}
