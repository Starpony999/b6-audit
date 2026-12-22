// Read-only to-do progress notes, plus the Add update form for assignees.
// Posted updates stay dated and cannot be edited or deleted from the page.

import { formatTodoUpdateWhen } from "./dates.js";
import { isMineTodo } from "./todos.js";

export const TODO_UPDATE_MAX_CHARS = 2000;

export function todoUpdatesList(todo) {
  return Array.isArray(todo && todo.updates) ? todo.updates : [];
}

export function canPostTodoUpdate(todo, user, viewingAs) {
  if (viewingAs) return false;
  if (todo && todo.canPostUpdate === true) return true;
  if (todo && todo.canPostUpdate === false) return false;
  return isMineTodo(todo, user && user.email);
}

export function shouldShowTodoUpdates(todo, user, viewingAs) {
  return todoUpdatesList(todo).length > 0 || canPostTodoUpdate(todo, user, viewingAs);
}

function updateItem(update) {
  const item = document.createElement("article");
  item.className = "todo-update";
  const meta = document.createElement("p");
  meta.className = "todo-update-meta";
  const author = document.createElement("strong");
  author.textContent = String((update && (update.author_name || update.author_email)) || "Someone");
  const when = document.createElement("span");
  when.className = "muted";
  const stamp = formatTodoUpdateWhen(update && update.created_at) || String((update && update.created_at) || "");
  when.textContent = stamp ? " · " + stamp : "";
  meta.append(author, when);
  const text = document.createElement("p");
  text.className = "todo-update-text";
  text.textContent = String((update && update.text) || "");
  item.append(meta, text);
  return item;
}

export function renderTodoUpdates(todo, options) {
  const info = options || {};
  const updates = todoUpdatesList(todo);
  const canPost = !!info.canPost;
  if (!updates.length && !canPost && !info.showWhenEmpty) return null;

  const section = document.createElement("section");
  section.className = "todo-updates";
  section.setAttribute("data-todo-updates", String((todo && todo.todoId) || ""));

  const heading = document.createElement("h3");
  heading.className = "todo-updates-title";
  heading.textContent = updates.length ? "Updates (" + updates.length + ")" : "Updates";
  section.appendChild(heading);

  if (updates.length) {
    const list = document.createElement("div");
    list.className = "todo-update-list";
    updates.forEach((update) => list.appendChild(updateItem(update)));
    section.appendChild(list);
  } else if (!canPost) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No updates yet.";
    section.appendChild(empty);
  }

  if (canPost) {
    const form = document.createElement("form");
    form.className = "todo-update-form";
    const label = document.createElement("label");
    const fieldId = "todo-update-" + String((todo && todo.todoId) || "new");
    label.htmlFor = fieldId;
    label.textContent = "Add update";
    const input = document.createElement("textarea");
    input.id = fieldId;
    input.name = "text";
    input.rows = 3;
    input.maxLength = TODO_UPDATE_MAX_CHARS;
    input.setAttribute("maxlength", String(TODO_UPDATE_MAX_CHARS));
    input.placeholder = "What progress should people know about?";
    const button = document.createElement("button");
    button.type = "submit";
    button.textContent = "Post update";
    const status = document.createElement("p");
    status.className = "muted todo-update-status";
    status.setAttribute("role", "status");
    form.append(label, input, button, status);
    form.addEventListener("submit", async (event) => {
      if (event && event.preventDefault) event.preventDefault();
      const text = String(input.value || "").trim();
      if (!text) {
        status.textContent = "Write an update before posting.";
        status.className = "error todo-update-status";
        return;
      }
      input.disabled = true;
      button.disabled = true;
      status.textContent = "Saving…";
      status.className = "muted todo-update-status";
      try {
        if (info.onPost) await info.onPost(text);
        input.value = "";
      } catch (err) {
        status.textContent = (err && err.message) || "That update could not be saved.";
        status.className = "error todo-update-status";
        input.disabled = false;
        button.disabled = false;
      }
    });
    section.appendChild(form);
  }

  return section;
}

export function renderReportTodoUpdates(todo) {
  const updates = todoUpdatesList(todo);
  if (!updates.length) return null;
  const wrap = document.createElement("details");
  wrap.className = "todo-updates-report";
  const summary = document.createElement("summary");
  summary.textContent = updates.length === 1 ? "1 update" : updates.length + " updates";
  wrap.appendChild(summary);
  const section = renderTodoUpdates(todo, { canPost: false, showWhenEmpty: false });
  if (section) wrap.appendChild(section);
  return wrap;
}
