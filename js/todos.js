// To-Dos page views. The server already returns every open task this person
// can see. This file splits that list into My To-Dos and Other To-Dos, then
// applies the status pills inside the active tab.

import { hasCapability, isAdmin } from "./roles.js";
import { hashForRoute } from "./routes.js";
import {
  filterTodosByStore,
  resolveTodoStoreFilter,
  todoItemStoreCodes,
} from "./todo-store-filter.js";
import {
  TODO_STATUSES,
  isClosedStatus,
  normalizeTodoStatus,
  statusLabel,
} from "./past-due-filters.js";
import { chicagoNowKey, dateInputValue, effectiveTodoDueTime, formatChicagoCreatedWhen, formatFriendlyDate, formatTodoDueFull } from "./dates.js";
import { chicagoDateKey } from "./home-layout.js";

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

export function recurringBadgeCount(cached, listed, previous) {
  if (listed && Array.isArray(listed.schedules)) return listed.schedules.length;
  if (cached && Array.isArray(cached.schedules)) return cached.schedules.length;
  const prior = Number(previous);
  return Number.isFinite(prior) && prior > 0 ? prior : 0;
}

export function todosListStillLoading(box) {
  if (!box) return true;
  if (box.querySelector && box.querySelector(".screen-skeleton")) return true;
  const text = String(box.textContent || "").replace(/\s+/g, " ").trim();
  return text === "Loading…" || text === "Loading...";
}

// An edit bumps the To-Dos request id so a stale listMyTodos cannot overwrite
// the cache. If that discard happened while To-Dos or Recurring is open, start
// a fresh load: a painted list can still be showing the pre-edit status, and
// leaving it alone would keep that stale copy on screen. A normal in-place
// edit with no in-flight load leaves the DOM alone so unsent notes stay put.
export function myTodosResumeAfterEdit(info) {
  const state = info || {};
  if (!state.discardedInFlight) return "none";
  if (!state.viewOpen) return "none";
  return "reload";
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

export function todoDueDateKey(value) {
  return dateInputValue(value) || String(value || "").trim();
}

export function todoDueDatesMatch(previous, next) {
  return todoDueDateKey(previous) === todoDueDateKey(next);
}

export function todoDueDateNeedsConfirm(previous, next) {
  const nextKey = todoDueDateKey(next);
  if (!nextKey) return false;
  return !todoDueDatesMatch(previous, nextKey);
}

export function canSaveTodoDueDate(todo, viewingAs) {
  return todoDueDateCanEdit(todo) && !viewingAs;
}

export function todoDueDateConfirmCopy(previous, next) {
  const oldLabel = formatFriendlyDate(previous) || "no due date";
  const newLabel = formatFriendlyDate(next) || "no due date";
  return {
    title: "Change due date?",
    body: "Are you sure you want to change the due date from " + oldLabel + " to " + newLabel + "?",
    yes: "Yes",
    cancel: "Cancel",
  };
}

export function todoDueStateForDate(dueDate, todayKey, dueTime, now) {
  const key = todoDueDateKey(dueDate);
  const nowParts = chicagoNowKey(now);
  const today = String(todayKey || nowParts.dayKey || chicagoDateKey()).trim();
  if (!key) return "none";
  if (key < today) return "past";
  if (key === today) {
    if (dueTime !== undefined && dueTime !== null && String(dueTime).trim() !== "") {
      const eff = effectiveTodoDueTime(dueTime);
      if (nowParts.dayKey === today && nowParts.timeKey > eff) return "past";
    }
    return "today";
  }
  return "upcoming";
}

export function applyTodoDueDate(todo, dueDate, todayKey, dueTime) {
  if (!todo) return "";
  const key = todoDueDateKey(dueDate);
  todo.dueDate = key;
  if (dueTime !== undefined && dueTime !== null && String(dueTime).trim() !== "") {
    todo.dueTime = effectiveTodoDueTime(dueTime);
  }
  todo.dueState = todoDueStateForDate(key, todayKey, todo.dueTime);
  return key;
}

export function paintTodoDueDateConfirm(modal, previous, next) {
  if (!modal) return todoDueDateConfirmCopy(previous, next);
  const copy = todoDueDateConfirmCopy(previous, next);
  const title = modal.querySelector("#todoDueConfirmTitle");
  const body = modal.querySelector("#todoDueConfirmText");
  const yes = modal.querySelector("#todoDueConfirmYes");
  const cancel = modal.querySelector("#todoDueConfirmCancel");
  if (title) title.textContent = copy.title;
  if (body) body.textContent = copy.body;
  if (yes) yes.textContent = copy.yes;
  if (cancel) cancel.textContent = copy.cancel;
  modal.hidden = false;
  if (yes && yes.focus) yes.focus();
  return copy;
}

export function hideTodoDueDateConfirm(modal) {
  if (modal) modal.hidden = true;
}

export function todoDueDateChangeDecision(todo, nextValue, viewingAs) {
  const previous = todoDueDateKey(todo && todo.dueDate);
  const next = String(nextValue || "").trim();
  if (!next) return { action: "reset", reason: "empty", previous, next: "" };
  if (todoDueDatesMatch(previous, next)) return { action: "ignore", previous, next };
  if (!canSaveTodoDueDate(todo, viewingAs)) {
    return {
      action: "reset",
      reason: viewingAs ? "view-as" : "locked",
      previous,
      next,
    };
  }
  return { action: "confirm", previous, next };
}

export function createTodoDueDateConfirmController(modal) {
  let wait = null;

  function finish(accepted) {
    const resolve = wait;
    wait = null;
    hideTodoDueDateConfirm(modal);
    if (resolve) resolve(!!accepted);
  }

  return {
    ask(previous, next) {
      if (!modal) return Promise.resolve(false);
      if (wait) finish(false);
      paintTodoDueDateConfirm(modal, previous, next);
      return new Promise((resolve) => {
        wait = resolve;
      });
    },
    accept() { finish(true); },
    cancel() { finish(false); },
    isOpen() { return !!(modal && !modal.hidden); },
  };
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

export const TODO_STATUS_BUTTON_TITLE = "Click to change status";

export function todoStatusButtonAriaLabel(status) {
  return "Status: " + statusLabel(status) + ". " + TODO_STATUS_BUTTON_TITLE;
}

export function applyTodoStatus(todo, status) {
  if (!todo) return "todo";
  const next = normalizeTodoStatus(status);
  todo.status = next;
  return next;
}

export function paintTodoStatusButton(button, status, extras) {
  if (!button) return;
  const current = normalizeTodoStatus(status);
  const info = extras || {};
  button.className = "status-pill status-" + current + (info.saving ? " is-saving" : "");
  button.setAttribute("data-status", current);
  button.setAttribute("title", TODO_STATUS_BUTTON_TITLE);
  button.setAttribute("aria-label", todoStatusButtonAriaLabel(current));
  button.setAttribute("aria-busy", info.saving ? "true" : "false");
  let label = button.querySelector(".status-pill-label");
  let cue = button.querySelector(".status-pill-cue");
  if (!label) {
    button.textContent = "";
    label = document.createElement("span");
    label.className = "status-pill-label";
    cue = document.createElement("span");
    cue.className = "status-pill-cue";
    cue.setAttribute("aria-hidden", "true");
    cue.textContent = "▾";
    button.append(label, cue);
  }
  label.textContent = statusLabel(current);
  if (cue) cue.textContent = "▾";
}

function closeStatusMenu(wrap) {
  if (!wrap) return;
  const button = wrap.querySelector("button.status-pill");
  const menu = wrap.querySelector(".status-menu");
  if (menu) menu.hidden = true;
  if (button) button.setAttribute("aria-expanded", "false");
}

function closeOtherStatusMenus(except) {
  if (!document.querySelectorAll) return;
  Array.from(document.querySelectorAll(".status-control")).forEach((wrap) => {
    if (wrap !== except) closeStatusMenu(wrap);
  });
}

let statusMenuCloserDoc = null;

function bindStatusMenuCloser() {
  if (!document.addEventListener) return;
  if (statusMenuCloserDoc === document) return;
  statusMenuCloserDoc = document;
  document.addEventListener("click", (event) => {
    const target = event && event.target;
    Array.from(document.querySelectorAll(".status-control")).forEach((wrap) => {
      if (target && wrap.contains && wrap.contains(target)) return;
      closeStatusMenu(wrap);
    });
  });
  document.addEventListener("keydown", (event) => {
    if (event && event.key === "Escape") {
      Array.from(document.querySelectorAll(".status-control")).forEach(closeStatusMenu);
    }
  });
}

export function createTodoStatusControl(todo, options) {
  const info = options || {};
  const wrap = document.createElement("div");
  wrap.className = "status-control";
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-haspopup", "listbox");
  button.setAttribute("aria-expanded", "false");
  paintTodoStatusButton(button, todo && todo.status);
  const menu = document.createElement("div");
  menu.className = "status-menu";
  menu.hidden = true;
  menu.setAttribute("role", "listbox");
  let busy = false;

  function currentStatus() {
    return normalizeTodoStatus(todo && todo.status);
  }

  async function choose(nextId, extra) {
    const previous = currentStatus();
    const next = normalizeTodoStatus(nextId);
    const detail = extra || {};
    closeStatusMenu(wrap);
    if (busy || (next === previous && !detail.confirmed)) return;
    if (next === "cant_do" && !detail.confirmed) {
      if (info.requestCantDo) info.requestCantDo(todo, previous, wrap);
      return;
    }
    busy = true;
    button.disabled = true;
    applyTodoStatus(todo, next);
    paintTodoStatusButton(button, next, { saving: true });
    if (info.onSaving) info.onSaving(todo, next, previous);
    try {
      if (info.saveStatus) await info.saveStatus(todo && todo.todoId, next, todo, detail);
      paintTodoStatusButton(button, next);
      if (info.onApplied) info.onApplied(todo, next, previous, detail);
    } catch (err) {
      applyTodoStatus(todo, previous);
      paintTodoStatusButton(button, previous);
      if (info.onError) info.onError(err, todo, previous);
      if (detail.confirmed) throw err;
    } finally {
      busy = false;
      button.disabled = false;
      button.setAttribute("aria-busy", "false");
    }
  }

  TODO_STATUSES.forEach((status) => {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "status-option status-" + status.id;
    option.textContent = status.label;
    option.setAttribute("role", "option");
    option.setAttribute("data-status", status.id);
    option.addEventListener("click", (event) => {
      if (event && event.stopPropagation) event.stopPropagation();
      choose(status.id);
    });
    menu.appendChild(option);
  });

  button.addEventListener("click", (event) => {
    if (event && event.stopPropagation) event.stopPropagation();
    if (busy) return;
    const open = menu.hidden;
    closeOtherStatusMenus(wrap);
    menu.hidden = !open;
    button.setAttribute("aria-expanded", open ? "true" : "false");
  });

  wrap.append(button, menu);
  bindStatusMenuCloser();
  wrap.chooseStatus = choose;
  return wrap;
}

export function todoStillOpenOnList(todo) {
  return !isClosedStatus(todo && todo.status);
}

export const MISSING_TODO_MESSAGE = "That To-Do is not available.";
export const MISSING_SCHEDULE_MESSAGE = "That repeating item is not available.";

export function todoTabForItem(todo, email) {
  return isMineTodo(todo, email) ? "mine" : "other";
}

export function hashForTodoItem(item, email) {
  const todoId = String((item && (item.todoId || item.id)) || "").trim();
  if (!todoId) return hashForRoute({ name: "mytodos" });
  const tab = todoTabForItem(item, email);
  return hashForRoute({
    name: "mytodos",
    tab: tab === "other" ? "other" : "",
    todoId,
  });
}

export function hashForScheduleItem(scheduleId) {
  const id = String(scheduleId || "").trim();
  if (!id) return hashForRoute({ name: "mytodos", tab: "recurring" });
  return hashForRoute({ name: "mytodos", tab: "recurring", scheduleId: id });
}

function findTodoById(todos, todoId) {
  const id = String(todoId || "");
  if (!id) return null;
  return (todos || []).find((todo) => String(todo && todo.todoId || "") === id) || null;
}

// Decide the tab, store chip, and status pill that will actually show this
// To-Do. The caller already passed only the rows this person can see.
export function planTodoDeepLink(input) {
  const info = input || {};
  const todo = findTodoById(info.todos, info.todoId);
  if (!todo) return { found: false, message: MISSING_TODO_MESSAGE };
  const email = info.email;
  const tab = resolveTodoTab(todoTabForItem(todo, email) === "other" ? "other" : "mine", info.user);
  if (tab === "mine" && !isMineTodo(todo, email)) {
    return { found: false, message: MISSING_TODO_MESSAGE };
  }
  let storeChoice = resolveTodoStoreFilter(info.storeChoice, info.stores);
  if (!filterTodosByStore([todo], storeChoice, info.stores).length) {
    const codes = todoItemStoreCodes(todo);
    storeChoice = resolveTodoStoreFilter(codes.length === 1 ? codes[0] : "all", info.stores);
  }
  let statusFilter = resolveTodoStatusFilter(info.statusFilter);
  if (!filterTodosByStatus([todo], statusFilter).length) statusFilter = "all";
  return {
    found: true,
    todo,
    tab,
    storeChoice,
    statusFilter,
  };
}

function cardByAttr(root, attr, value) {
  if (!root || !value) return null;
  const cards = root.querySelectorAll("[" + attr + "]");
  for (let i = 0; i < cards.length; i += 1) {
    if (String(cards[i].getAttribute(attr) || "") === String(value)) return cards[i];
  }
  return null;
}

function stickyOffset(card) {
  const doc = (card && card.ownerDocument) || (typeof document !== "undefined" ? document : null);
  let offset = 16;
  if (!doc || typeof doc.querySelector !== "function") return offset;
  const banner = doc.querySelector(".view-as-banner");
  if (banner && !banner.hidden && typeof banner.getBoundingClientRect === "function") {
    offset += banner.getBoundingClientRect().height || 0;
  }
  return offset;
}

export function scrollCardIntoView(card) {
  if (!card) return false;
  const offset = stickyOffset(card);
  if (card.style && typeof card.style.setProperty === "function") {
    card.style.setProperty("scroll-margin-top", offset + "px");
  } else if (card.style) {
    card.style.scrollMarginTop = offset + "px";
  }
  if (typeof card.scrollIntoView === "function") {
    card.scrollIntoView({ block: "start", inline: "nearest" });
  }
  const view = typeof window !== "undefined" ? window : null;
  if (view && typeof card.getBoundingClientRect === "function" && typeof view.scrollTo === "function") {
    const rect = card.getBoundingClientRect();
    const top = (view.scrollY || view.pageYOffset || 0) + rect.top - offset;
    view.scrollTo(0, Math.max(0, top));
  }
  return true;
}

export function revealFocusedCard(card) {
  if (!card) return false;
  card.classList.add("is-focused");
  card.setAttribute("tabindex", "-1");
  if (typeof card.focus === "function") {
    try { card.focus({ preventScroll: true }); }
    catch (err) { card.focus(); }
  }
  scrollCardIntoView(card);
  return true;
}

// Route changes reset the window to the top, and the To-Dos list paints after
// the network returns. Scroll again after layout so the card stays in view.
export function scheduleCardReveal(card) {
  if (!revealFocusedCard(card)) return false;
  const again = () => {
    if (!card) return;
    if (card.isConnected === false) return;
    scrollCardIntoView(card);
  };
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(again);
  if (typeof setTimeout === "function") {
    setTimeout(again, 40);
    setTimeout(again, 180);
  }
  return true;
}

export function revealTodoCard(root, todoId) {
  return scheduleCardReveal(cardByAttr(root, "data-todo-id", todoId));
}

export function revealScheduleCard(root, scheduleId) {
  return scheduleCardReveal(cardByAttr(root, "data-schedule", scheduleId));
}

export function missingFocusNotice(message) {
  const note = document.createElement("p");
  note.className = "muted";
  note.setAttribute("role", "status");
  note.setAttribute("data-todo-missing", "true");
  note.textContent = message || MISSING_TODO_MESSAGE;
  return note;
}
