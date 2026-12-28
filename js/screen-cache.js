import { clearApiReadCache } from "./api-cache.js";

// Per-user screen cache (sessionStorage, stale-while-revalidate).
// Repeat visits to a screen paint the last answer right away while the fresh
// answer loads in the background. Entries belong to one signed-in person and
// one View-as choice, expire after a few minutes, and are dropped after any
// save, on sign-out, and when View as changes.

const PREFIX = "b6audit.screen.v1:";
const TTL_MS = 5 * 60 * 1000;
const VIEW_AS_KEY = "b6audit.viewAs";
const TOKEN_KEY = "b6audit.token";

function store() {
  try {
    return typeof sessionStorage !== "undefined" && sessionStorage ? sessionStorage : null;
  } catch (err) {
    return null;
  }
}

function tokenFingerprint() {
  let token = "";
  try { token = localStorage.getItem(TOKEN_KEY) || ""; } catch (err) { token = ""; }
  if (!token) return "";
  // Not the token itself: a short fingerprint is enough to separate sign-ins.
  let hash = 5381;
  for (let i = 0; i < token.length; i += 1) hash = ((hash * 33) ^ token.charCodeAt(i)) >>> 0;
  return hash.toString(36) + ":" + token.length;
}

export function screenScope(user) {
  const email = String((user && user.email) || "").trim().toLowerCase();
  const fp = tokenFingerprint();
  if (!email || !fp) return "";
  let viewAs = "";
  const s = store();
  try { viewAs = (s && s.getItem(VIEW_AS_KEY)) || ""; } catch (err) { viewAs = ""; }
  return [fp, email, String((user && user.role) || "").toLowerCase(), viewAs ? "as:" + viewAs : "self"]
    .map((part) => encodeURIComponent(part))
    .join(":");
}

function fullKey(user, name, extra) {
  const scope = screenScope(user);
  if (!scope) return "";
  return PREFIX + scope + ":" + encodeURIComponent(String(name || "")) + (extra ? ":" + encodeURIComponent(String(extra)) : "");
}

export function readScreenCache(user, name, extra) {
  const s = store();
  const key = fullKey(user, name, extra);
  if (!s || !key) return null;
  try {
    const raw = s.getItem(key);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || typeof entry !== "object" || entry.data == null) return null;
    const age = Date.now() - Number(entry.savedAt || 0);
    if (!(age >= 0 && age <= TTL_MS)) {
      s.removeItem(key);
      return null;
    }
    return entry.data;
  } catch (err) {
    return null;
  }
}

export function writeScreenCache(user, name, data, extra) {
  const s = store();
  const key = fullKey(user, name, extra);
  if (!s || !key || data == null) return;
  try {
    s.setItem(key, JSON.stringify({ savedAt: Date.now(), data }));
  } catch (err) {}
}

export function clearScreenCaches() {
  try { clearApiReadCache(); } catch (cacheErr) {}
  const s = store();
  if (!s) return;
  try {
    const drop = [];
    for (let i = 0; i < s.length; i += 1) {
      const key = s.key(i);
      if (key && (key.indexOf(PREFIX) === 0 || key.indexOf(ME_PREFIX) === 0)) drop.push(key);
    }
    drop.forEach((key) => s.removeItem(key));
  } catch (err) {}
}

// --- cached "me" for instant paint on a full page load ---
const ME_PREFIX = "b6audit.meCache.v1:";
const ME_TTL_MS = 10 * 60 * 1000;

export function readMeCache() {
  const s = store();
  const fp = tokenFingerprint();
  if (!s || !fp) return null;
  try {
    const raw = s.getItem(ME_PREFIX + fp);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || !entry.me || !entry.me.user) return null;
    const age = Date.now() - Number(entry.savedAt || 0);
    if (!(age >= 0 && age <= ME_TTL_MS)) return null;
    return entry.me;
  } catch (err) {
    return null;
  }
}

export function writeMeCache(me) {
  const s = store();
  const fp = tokenFingerprint();
  if (!s || !fp || !me || !me.user) return;
  try {
    s.setItem(ME_PREFIX + fp, JSON.stringify({ savedAt: Date.now(), me }));
  } catch (err) {}
}

export function clearMeCache() {
  clearScreenCaches();
}

// After a save the screen cache is empty, but To-Dos may still have the list
// that was just created or edited. Paint that list instead of a blank Loading
// screen, then refresh in the background.
// Prefer the in-memory list when it belongs to this sign-in: in-place edits
// update memory immediately, and a leftover screen-cache copy can still hold
// the pre-edit status until the next write lands.
export function todosForImmediatePaint(cached, memoryReady, memoryTodos) {
  if (memoryReady && Array.isArray(memoryTodos)) return memoryTodos;
  if (cached && Array.isArray(cached.todos)) return cached.todos;
  return null;
}

export function cachedTodoId(todo) {
  return String((todo && todo.todoId) || "");
}

// Copy the list and write the changed fields onto the matching to-do so a
// later To-Dos visit paints the new status, due date, or notes.
export function patchCachedTodo(todos, todoId, patch) {
  const id = String(todoId || "");
  const list = Array.isArray(todos) ? todos : [];
  if (!id) return list.slice();
  return list.map((row) => {
    if (cachedTodoId(row) !== id) return row;
    return Object.assign({}, row, patch || {});
  });
}

export function dropCachedTodo(todos, todoId) {
  const id = String(todoId || "");
  return (Array.isArray(todos) ? todos : []).filter((row) => cachedTodoId(row) !== id);
}

export function upsertCachedTodo(todos, todo) {
  const id = cachedTodoId(todo);
  const list = Array.isArray(todos) ? todos : [];
  if (!id) return list.slice();
  let found = false;
  const next = list.map((row) => {
    if (cachedTodoId(row) !== id) return row;
    found = true;
    return Object.assign({}, row, todo);
  });
  if (!found) next.push(todo);
  return next;
}

// Local edits stay on top of a listMyTodos answer that left before the save
// landed. patches is { [todoId]: { drop: true } | field patch }.
export function applyTodoListPatches(todos, patches) {
  let list = Array.isArray(todos) ? todos.slice() : [];
  Object.keys(patches || {}).forEach((id) => {
    const patch = patches[id];
    if (!patch) return;
    if (patch.drop) {
      list = dropCachedTodo(list, id);
      return;
    }
    if (patch.todo) {
      list = upsertCachedTodo(list, patch.todo);
      return;
    }
    list = patchCachedTodo(list, id, patch);
  });
  return list;
}

function pendingPatchMatches(row, patch) {
  if (!row || !patch || patch.drop) return false;
  const source = patch.todo || patch;
  return Object.keys(source).every((key) => {
    if (key === "todo" || key === "drop") return true;
    try {
      return JSON.stringify(row[key]) === JSON.stringify(source[key]);
    } catch (err) {
      return row[key] === source[key];
    }
  });
}

// Drop a pending local edit once the server list already shows it.
export function reconcileTodoListPatches(todos, patches) {
  const next = Object.assign({}, patches || {});
  const list = Array.isArray(todos) ? todos : [];
  Object.keys(next).forEach((id) => {
    const patch = next[id];
    const row = list.find((item) => cachedTodoId(item) === String(id));
    if (patch && patch.drop) {
      if (!row) delete next[id];
      return;
    }
    if (patch && patch.todo) {
      if (row && String(row.status || "") === String(patch.todo.status || "")) delete next[id];
      return;
    }
    if (pendingPatchMatches(row, patch)) delete next[id];
  });
  return next;
}

export function todosMemoryMatches(scope, user) {
  const current = screenScope(user);
  return !!(scope && current && scope === current);
}

export function scopedTodosMemoryPaint(cached, memory, user) {
  const ready = !!(memory && memory.ready && todosMemoryMatches(memory.scope, user));
  return todosForImmediatePaint(cached, ready, ready ? memory.todos : []);
}

// Skeleton placeholder shown while a screen loads for the first time.
export function skeletonHtml(label, rows) {
  const count = Math.max(1, Number(rows) || 3);
  let html = '<div class="screen-skeleton" role="status" aria-live="polite"><span class="sr-only">' +
    String(label || "Loading…").replace(/[<>&"]/g, "") + "</span>";
  for (let i = 0; i < count; i += 1) html += '<div class="skeleton-card" aria-hidden="true"></div>';
  return html + "</div>";
}

// Actions that only read. Anything else is treated as a save and clears the
// screen caches, so a saved change is never hidden behind an older copy.
export const READ_ONLY_ACTIONS = new Set([
  "ping", "me", "getHome", "listHomeTips", "listViewAsTargets", "listTemplatesForStore",
  "listSavedAudits", "listEligibleAssignees", "listTodoCreateForm", "listMyTodos", "signMediaRead",
  "getBuilderHome", "listBuilderQuestions", "getPastDueReport", "listReportViews", "listUsers",
  "listCertHome", "getCertSession", "listCertBuilder", "listSchedules", "listIssues",
  "listEquipment", "getEquipment", "getLogForm", "openLog", "listLogReport", "listLogTemplates",
  "getSalesDashboard", "getGuestComments", "getHomeLayoutConfig", "listPausedAudits", "listLogsToday",
  "batch",
  "listTodoReassignChoices", "billsDirectory", "getInventoryHome", "getInventorySession", "listInventoryHistory", "getZiggisInventory", "getZiggisSession", "getZiggisOrderJob", "getQuizData", "getDailyRecap", "getDailyRecapStatus", "getSnapshotForm", "getSnapshotResults", "getFaqData",
]);
