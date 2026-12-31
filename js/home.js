import { escapeHtml } from "./audit-ui.js";
import { formatCalendarDay, formatTodoDueShort } from "./dates.js";
import { isPizzaRanchUser, mountMyShifts } from "./my-shifts.js";
import {
  CUSTOM_LAYOUT_CAP_MESSAGE,
  DEFAULT_CUSTOM_STARTER,
  DEFAULT_HOME_LAYOUT_ID,
  HOME_STARTERS,
  HOME_WIDGET_SIZE_LABELS,
  HOME_WIDGET_SIZES,
  HOME_WIDGETS,
  HOME_DESKTOP_MIN_WIDTH,
  homeWidgetBoxScale,
  homeWidgetColumnWidth,
  homeWidgetDefaultSize,
  homeWidgetTypeScale,
  homeWidgetUsesOwnLayout,
  MAX_CUSTOM_LAYOUTS,
  MAX_LAYOUT_NAME,
  addWidget,
  allowedWidgets,
  buildHomeModel,
  chicagoDateKey,
  chicagoHour,
  emptyHomeLayoutConfig,
  ensurePinnedWidgets,
  filterByStore,
  findCustomLayout,
  isPinnedWidget,
  isSalesLaborCollapsed,
  movePlacedWidget,
  newCustomLayoutId,
  parseHomeLayoutConfig,
  placeWidget,
  placedWidgets,
  readHomeLayout,
  readHomeLayoutConfig,
  removeWidget,
  resizeWidget,
  resolveActiveLayoutId,
  setSalesLaborCollapsed,
  settleHomeStore,
  starterWidgets,
  storeBrand,
  unusedWidgets,
  validateHomeLayoutConfig,
  validateLayoutName,
  widgetAllowed,
  writeHomeLayoutConfig,
  writeHomeStore,
} from "./home-layout.js";
import { filterToStores } from "./profile.js";
import { hashForTodoItem, mineTodos } from "./todos.js";
import { renderGuestCommentsOnly, renderSalesDashboard } from "./sales-dashboard.js";
import { VIEW_AS_BLOCKED_MESSAGE } from "./view-as.js";
import { homeQuickMenuItems } from "./menu.js";
import { createLinkMark, payrollBrand } from "./links.js";

let viewState = { filter: "ALL" };
let homeEpoch = 0;
let layoutEditor = null;
let layoutNotice = null;
let renameLayoutId = "";
let draggingWidgetId = "";
let homeWidgetScaleObserver = null;
let homeWidgetScaleMutations = null;
let homeWidgetScaleResize = null;
let editorFocusRestore = null;

export function invalidateHome() {
  homeEpoch += 1;
  viewState = { filter: "ALL" };
  layoutEditor = null;
  layoutNotice = null;
  renameLayoutId = "";
  editorFocusRestore = null;
  clearHomeWidgetScaleWatch();
  clearHomeBundleCache();
  panelMemo.clear();
}

// --- Home bundle cache (sessionStorage, stale-while-revalidate) ---
// Repeat opens paint the lower Home section from the last getHome bundle right
// away while a fresh getHome runs in the background.
const HOME_BUNDLE_PREFIX = "b6audit.homeBundle.v1:";
const HOME_BUNDLE_INDEX_KEY = HOME_BUNDLE_PREFIX + "index";
const PANEL_SCOPE_KEY = "b6audit.homePanelScope.v1";
const PANEL_CACHE_PREFIX = "b6audit.homePanel.v1:";
const HOME_BUNDLE_TTL_MS = 5 * 60 * 1000;
const VIEW_AS_STORAGE_KEY = "b6audit.viewAs";

function sessionStore() {
  try {
    return typeof sessionStorage !== "undefined" && sessionStorage ? sessionStorage : null;
  } catch (err) {
    return null;
  }
}

function homeBundleCacheKey(ctx) {
  const user = (ctx && ctx.user) || {};
  const email = String(user.email || "").trim().toLowerCase();
  if (!email) return "";
  const storesKey = (ctx.stores || [])
    .map((store) => String((store && store.code) || store || "").toUpperCase())
    .filter(Boolean)
    .sort()
    .join(",");
  const caps = ["canAudits", "canTodos", "canCerts", "canLogs", "canPastDue", "narrow"]
    .map((name) => (ctx[name] == null ? "-" : ctx[name] ? "1" : "0"))
    .join("");
  let viewAs = "";
  const store = sessionStore();
  try { viewAs = (store && store.getItem(VIEW_AS_STORAGE_KEY)) || ""; } catch (err) { viewAs = ""; }
  return HOME_BUNDLE_PREFIX + [
    email,
    String(user.role || "").toLowerCase(),
    String(ctx.scopeLabel || ""),
    storesKey,
    caps,
    viewAs ? "as:" + viewAs : "self",
  ].map((part) => encodeURIComponent(part)).join(":");
}

function readBundleIndex(store) {
  try {
    const list = JSON.parse(store.getItem(HOME_BUNDLE_INDEX_KEY) || "[]");
    return Array.isArray(list) ? list.filter((key) => typeof key === "string") : [];
  } catch (err) {
    return [];
  }
}

function readHomeBundleCache(ctx) {
  if (!ctx || ctx.bundle) return null;
  const store = sessionStore();
  if (!store) return null;
  const key = homeBundleCacheKey(ctx);
  if (!key) return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || typeof entry !== "object" || !entry.bundle || typeof entry.bundle !== "object") return null;
    const age = Date.now() - Number(entry.savedAt || 0);
    if (!(age >= 0 && age <= HOME_BUNDLE_TTL_MS)) return null;
    return entry.bundle;
  } catch (err) {
    return null;
  }
}

function writeHomeBundleCache(ctx, bundle) {
  if (!ctx || ctx.bundle || !bundle || typeof bundle !== "object") return;
  const store = sessionStore();
  if (!store) return;
  const key = homeBundleCacheKey(ctx);
  if (!key) return;
  try {
    store.setItem(key, JSON.stringify({ savedAt: Date.now(), bundle }));
    const index = readBundleIndex(store);
    if (index.indexOf(key) === -1) index.push(key);
    store.setItem(HOME_BUNDLE_INDEX_KEY, JSON.stringify(index));
  } catch (err) {}
}

function clearHomeBundleCache() {
  const store = sessionStore();
  if (!store) return;
  const keys = new Set(readBundleIndex(store));
  try {
    if (typeof store.length === "number" && typeof store.key === "function") {
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i);
        if (key && key.indexOf(HOME_BUNDLE_PREFIX) === 0) keys.add(key);
      }
    }
  } catch (err) {}
  keys.forEach((key) => {
    if (String(key).indexOf(HOME_BUNDLE_PREFIX) !== 0) return;
    try { store.removeItem(key); } catch (err) {}
  });
  try { store.removeItem(HOME_BUNDLE_INDEX_KEY); } catch (err) {}
  // Sales & Labor / Guest Comments snapshots share this scope key.
  try { store.removeItem(PANEL_SCOPE_KEY); } catch (err) {}
  try {
    if (typeof store.length === "number" && typeof store.key === "function") {
      const panelKeys = [];
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i);
        if (key && key.indexOf(PANEL_CACHE_PREFIX) === 0) panelKeys.push(key);
      }
      panelKeys.forEach((key) => { try { store.removeItem(key); } catch (err) {} });
    }
  } catch (err) {}
  panelCacheKeys.forEach((key) => { try { store.removeItem(key); } catch (err) {} });
  panelCacheKeys.clear();
}

// Storage stand-ins in tests may lack key()/length, so remember panel keys too.
const panelCacheKeys = new Set();

function homeScopePart(ctx) {
  const key = homeBundleCacheKey(ctx);
  return key ? key.slice(HOME_BUNDLE_PREFIX.length) : "";
}

// Tells js/sales-dashboard.js whose snapshot it may reuse.
function writePanelScope(ctx) {
  const store = sessionStore();
  if (!store) return;
  const scope = ctx && !ctx.bundle ? homeScopePart(ctx) : "";
  try {
    if (scope) store.setItem(PANEL_SCOPE_KEY, scope);
    else store.removeItem(PANEL_SCOPE_KEY);
  } catch (err) {}
  if (scope) {
    panelCacheKeys.add(PANEL_CACHE_PREFIX + "getSalesDashboard:" + scope);
    panelCacheKeys.add(PANEL_CACHE_PREFIX + "getGuestComments:" + scope);
  }
}

// --- Top panel (Sales & Labor / Guest Comments) memo ---
// Layout or store-filter redraws can remount the top panel; the memo hands the
// already-loaded (or still in-flight) answer back so it is not fetched twice.
const panelMemo = new Map();

function panelMemoKey(ctx, action) {
  const user = (ctx && ctx.user) || {};
  let viewAs = "";
  const store = sessionStore();
  try { viewAs = (store && store.getItem(VIEW_AS_STORAGE_KEY)) || ""; } catch (err) { viewAs = ""; }
  return action + "|" + String(user.email || "").toLowerCase() + "|" + String(user.role || "") + "|" + viewAs;
}

function memoPanelApi(ctx, action) {
  const base = ctx && ctx.api;
  if (typeof base !== "function") return base;
  const key = panelMemoKey(ctx, action);
  return function memoApi(name, payload) {
    if (name !== action) return base(name, payload);
    // Refresh now must reach the server; its fresh answer replaces the memo.
    const force = Boolean(payload && payload.forceRefresh);
    const hit = force ? null : panelMemo.get(key);
    if (hit) return hit.promise;
    const entry = { promise: null, data: undefined, settled: false };
    entry.promise = Promise.resolve()
      .then(() => base(name, payload))
      .then((res) => {
        entry.data = res;
        entry.settled = true;
        return res;
      }, (err) => {
        if (panelMemo.get(key) === entry) panelMemo.delete(key);
        throw err;
      });
    panelMemo.set(key, entry);
    return entry.promise;
  };
}

function clearNode(node) {
  if (!node) return;
  node.textContent = "";
  while (node.children && node.children.length) node.removeChild(node.children[0]);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function storeName(model, code) {
  return model.labels[code] || code || "Store";
}

function badge(code) {
  const node = el("span", "store-badge " + storeBrand(code), code || "—");
  return node;
}

function empty(text) {
  return el("p", "muted home-empty", text);
}

function currentConfig(ctx) {
  return parseHomeLayoutConfig((ctx && ctx.layoutConfig) || readHomeLayoutConfig(ctx && ctx.storage, ctx && ctx.user));
}

function applyLayoutConfig(ctx, config) {
  const parsed = parseHomeLayoutConfig(config);
  const email = ctx.user && ctx.user.email;
  ctx.layoutConfig = parsed;
  ctx.layout = resolveActiveLayoutId(parsed);
  if (ctx.user) ctx.user.homeLayoutConfig = parsed;
  writeHomeLayoutConfig(ctx.storage, email, parsed);
  if (ctx.onLayout) ctx.onLayout(ctx.layout);
  return parsed;
}

function layoutTitle(config, layoutId) {
  if (layoutId === DEFAULT_HOME_LAYOUT_ID) return "Store Scorecard";
  const custom = findCustomLayout(config, layoutId);
  return custom ? custom.name : "Store Scorecard";
}

async function persistLayoutConfig(ctx, config, redraw, successText) {
  if (ctx && ctx.viewingAs) {
    layoutNotice = { error: true, text: VIEW_AS_BLOCKED_MESSAGE };
    redraw();
    return false;
  }
  const parsed = parseHomeLayoutConfig(config);
  const email = ctx.user && ctx.user.email;
  ctx.layoutConfig = parsed;
  ctx.layout = resolveActiveLayoutId(parsed);
  if (ctx.user) ctx.user.homeLayoutConfig = parsed;
  const cached = writeHomeLayoutConfig(ctx.storage, email, parsed);
  if (ctx.onLayout) ctx.onLayout(ctx.layout);
  if (!ctx.api) {
    layoutNotice = cached
      ? { error: false, text: successText || "Saved on this device." }
      : { error: true, text: "That layout could not be saved." };
    redraw();
    return cached;
  }
  try {
    const saved = await ctx.api("saveHomeLayoutConfig", { homeLayoutConfig: parsed });
    const next = parseHomeLayoutConfig(saved && saved.homeLayoutConfig);
    ctx.layoutConfig = next;
    ctx.layout = resolveActiveLayoutId(next);
    if (ctx.user) ctx.user.homeLayoutConfig = next;
    writeHomeLayoutConfig(ctx.storage, email, next);
    layoutNotice = { error: false, text: successText || "Saved. This layout will follow you on your phone, iPad, and computer." };
    redraw();
    return true;
  } catch (err) {
    const missing = err && (err.code === "unknown-action" || err.code === "offline" || err.code === "not-configured");
    layoutNotice = {
      error: true,
      text: missing
        ? "This layout is saved on this device. It could not sync to your account yet, so other devices may not see it."
        : ((err && err.message) || "This layout is saved on this device, but it could not sync to your account yet."),
    };
    redraw();
    return false;
  }
}

function closeEditor() {
  layoutEditor = null;
  renameLayoutId = "";
}

function syncEditorName(nameInput) {
  if (!layoutEditor) return false;
  if (nameInput) layoutEditor.name = nameInput.value;
  return true;
}

function startNewLayout() {
  layoutEditor = {
    mode: "new",
    id: newCustomLayoutId(),
    name: "",
    starter: DEFAULT_CUSTOM_STARTER,
    widgets: starterWidgets(DEFAULT_CUSTOM_STARTER),
    error: "",
  };
}

function startEditLayout(layout) {
  layoutEditor = {
    mode: "edit",
    id: layout.id,
    name: layout.name,
    starter: layout.starter || "scratch",
    widgets: ensurePinnedWidgets((layout.widgets || []).map((item) => Object.assign({}, item))),
    error: "",
  };
}

function layoutPicker(ctx, redraw) {
  const wrap = el("div", "home-layout");
  const button = el("button", "secondary", "Home layout");
  button.type = "button";
  button.setAttribute("aria-haspopup", "true");
  const panel = el("div", "home-layout-panel");
  panel.hidden = true;
  const config = currentConfig(ctx);
  const scorecard = el("button", "home-layout-choice" + (ctx.layout === DEFAULT_HOME_LAYOUT_ID ? " is-current" : ""));
  scorecard.type = "button";
  scorecard.append(el("strong", "", "Store Scorecard"), el("span", "muted", "A card for each store, This Week's To-Do's, and certification progress."));
  scorecard.addEventListener("click", () => {
    persistLayoutConfig(ctx, Object.assign({}, config, { activeId: DEFAULT_HOME_LAYOUT_ID }), redraw, "Home is using Store Scorecard.");
  });
  panel.appendChild(scorecard);
  config.layouts.forEach((layout) => {
    const row = el("div", "home-layout-custom" + (ctx.layout === layout.id ? " is-current" : ""));
    const choice = el("button", "home-layout-choice" + (ctx.layout === layout.id ? " is-current" : ""));
    choice.type = "button";
    choice.append(el("strong", "", layout.name), el("span", "muted", "Your custom layout"));
    choice.addEventListener("click", () => {
      persistLayoutConfig(ctx, Object.assign({}, config, { activeId: layout.id }), redraw, "Home is using " + layout.name + ".");
    });
    const actions = el("div", "home-layout-actions");
    if (!ctx.viewingAs) {
      const edit = el("button", "secondary", "Edit");
      edit.type = "button";
      edit.addEventListener("click", () => {
        startEditLayout(layout);
        redraw();
      });
      const rename = el("button", "secondary", "Rename");
      rename.type = "button";
      rename.addEventListener("click", () => {
        renameLayoutId = layout.id;
        redraw();
      });
      const remove = el("button", "secondary", "Delete");
      remove.type = "button";
      remove.addEventListener("click", () => {
        const nextLayouts = config.layouts.filter((item) => item.id !== layout.id);
        const nextActive = config.activeId === layout.id ? DEFAULT_HOME_LAYOUT_ID : config.activeId;
        persistLayoutConfig(ctx, { activeId: nextActive, layouts: nextLayouts }, redraw, "Deleted " + layout.name + ". Home is using " + layoutTitle({ layouts: nextLayouts }, nextActive) + ".");
      });
      actions.append(edit, rename, remove);
    }
    row.append(choice, actions);
    if (renameLayoutId === layout.id) {
      const form = el("form", "home-layout-rename");
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = MAX_LAYOUT_NAME;
      input.value = layout.name;
      input.setAttribute("aria-label", "Layout name");
      const save = el("button", "", "Save name");
      save.type = "submit";
      const cancel = el("button", "secondary", "Cancel");
      cancel.type = "button";
      cancel.addEventListener("click", () => {
        renameLayoutId = "";
        redraw();
      });
      const error = el("p", "error home-layout-error", "");
      error.hidden = true;
      form.append(input, save, cancel, error);
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const nameError = validateLayoutName(input.value);
        if (nameError) {
          error.hidden = false;
          error.textContent = nameError;
          return;
        }
        const nextLayouts = config.layouts.map((item) => item.id === layout.id ? Object.assign({}, item, { name: String(input.value || "").trim() }) : item);
        renameLayoutId = "";
        persistLayoutConfig(ctx, { activeId: config.activeId, layouts: nextLayouts }, redraw, "Renamed to " + String(input.value || "").trim() + ".");
      });
      row.appendChild(form);
    }
    panel.appendChild(row);
  });
  if (ctx.viewingAs) {
    panel.appendChild(el("p", "muted home-layout-cap", VIEW_AS_BLOCKED_MESSAGE));
  } else if (config.layouts.length < MAX_CUSTOM_LAYOUTS) {
    const add = el("button", "home-layout-choice home-layout-new", "");
    add.type = "button";
    add.append(el("strong", "", "New custom layout"), el("span", "muted", "Pick widgets and put them in the order you like."));
    add.addEventListener("click", () => {
      startNewLayout();
      redraw();
    });
    panel.appendChild(add);
  } else {
    const blocked = el("p", "muted home-layout-cap", CUSTOM_LAYOUT_CAP_MESSAGE);
    panel.appendChild(blocked);
    const add = el("button", "home-layout-choice home-layout-new", "");
    add.type = "button";
    add.disabled = true;
    add.append(el("strong", "", "New custom layout"), el("span", "muted", CUSTOM_LAYOUT_CAP_MESSAGE));
    panel.appendChild(add);
  }
  button.addEventListener("click", () => { panel.hidden = !panel.hidden; });
  wrap.append(button, panel);
  if (layoutNotice && layoutNotice.text) {
    wrap.appendChild(el("p", layoutNotice.error ? "error home-layout-status" : "muted home-layout-status", layoutNotice.text));
  }
  return wrap;
}

function head(model, ctx, redraw) {
  const box = el("div", "home-head");
  const text = el("div", "home-greeting");
  text.append(el("h1", "", model.greeting + ", " + model.firstName));
  text.append(el("p", "muted", [model.dateLabel, model.storeLine].filter(Boolean).join(" · ")));
  const tools = el("div", "home-tools");
  tools.append(layoutPicker(ctx, redraw));
  box.append(text, tools);
  return box;
}

function tile(value, label, hot) {
  const node = el("div", "home-tile" + (hot ? " hot" : ""));
  node.append(el("strong", "", String(value)), el("span", "", label));
  return node;
}

function auditRow(item, ctx) {
  const row = el("div", "home-row");
  const copy = el("div", "");
  copy.append(el("strong", "", item.title));
  copy.append(el("p", "muted", "In progress · " + (item.storeLabel || item.store)));
  const button = el("button", "", "Resume");
  button.type = "button";
  button.addEventListener("click", () => ctx.resume(item.id));
  row.append(copy, button);
  return row;
}

function accessOf(model) {
  return (model && model.access) || {
    audits: true,
    todos: true,
    certs: !!(model && model.canCerts),
    people: !!(model && model.canManageUsers),
    links: true,
    logs: !!(model && model.access && model.access.logs),
    pastdue: !!(model && model.isAdmin),
    builder: !!(model && model.isAdmin),
    sales: !!(model && (model.canSales || (model.access && model.access.sales))),
  };
}

function linksCallout(ctx) {
  const wrap = el("section", "home-panel home-quick-apps");
  wrap.appendChild(section("Quick apps"));
  const grid = el("div", "home-quick-app-grid");
  const user = ctx && ctx.user;
  const stores = (ctx && ctx.stores) || [];
  const brand = payrollBrand(user, stores);
  homeQuickMenuItems(user, stores).forEach((item) => {
    const link = el("a", "home-quick-app");
    const name = item.shortLabel || item.label;
    link.href = item.href;
    link.setAttribute("aria-label", item.label);
    link.setAttribute("title", item.label);
    if (item.external) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    const mark = createLinkMark(document, item.label, item.href, brand);
    link.append(mark, el("span", "home-quick-app-name", name));
    grid.appendChild(link);
  });
  wrap.appendChild(grid);
  return wrap;
}

function todoRow(item, model, ctx) {
  const row = el("div", "home-row");
  const copy = el("div", "");
  copy.append(el("strong", "", item.title));
  const bits = [storeName(model, item.store), item.dueTime ? formatTodoDueShort(item.due, item.dueTime) : formatCalendarDay(item.due)].filter(Boolean).join(" · ");
  copy.append(el("p", "muted", bits));
  if (item.kind === "audit" && item.templateId && ctx && ctx.startAudit) {
    const button = el("button", "", "Start");
    button.type = "button";
    button.addEventListener("click", () => ctx.startAudit(item.templateId, item.store));
    row.append(copy, button);
  } else {
    const link = el("a", "button", "Open");
    link.href = "#/my-todos";
    link.dataset.nav = "mytodos";
    row.append(copy, link);
  }
  return row;
}

function section(title, extra) {
  const headRow = el("div", "home-section-head");
  headRow.append(el("h2", "", title));
  if (extra) headRow.appendChild(extra);
  return headRow;
}

function seeAll(href, nav, label) {
  const link = el("a", "home-see", label || "See all");
  link.href = href;
  link.dataset.nav = nav;
  return link;
}

function logHref(item) {
  const params = [
    "template=" + encodeURIComponent(item.templateId || ""),
    "store=" + encodeURIComponent(item.store || ""),
    "day=" + encodeURIComponent(item.dayKey || ""),
    "slot=" + encodeURIComponent(item.slotKey || ""),
  ];
  return "#/logs/fill?" + params.join("&");
}

function logStatusText(status) {
  if (status === "overdue") return "Overdue";
  if (status === "done") return "Done";
  if (status === "done_issues") return "Done with issues";
  return "Due";
}

function logRow(item) {
  const row = el("a", "home-row log-home-row");
  row.href = logHref(item);
  const copy = el("div", "");
  copy.append(el("strong", "", item.name));
  copy.append(el("p", "muted", [logStatusText(item.status), item.slotLabel].filter(Boolean).join(" · ")));
  row.append(copy, el("span", "log-pill " + (item.status || "due"), logStatusText(item.status)));
  return row;
}

function checklistPanel(model) {
  const panel = el("section", "home-panel");
  panel.appendChild(section("Today's checklists", seeAll("#/logs", "logs", "See all")));
  const items = filterByStore(model.logs || [], viewState.filter);
  if (!items.length) panel.appendChild(empty("No checklists for this store today."));
  items.slice(0, 6).forEach((item) => panel.appendChild(logRow(item)));
  return panel;
}

function weekTodosPanel(model, ctx) {
  const week = el("section", "home-panel");
  week.appendChild(section("This Week's To-Do's"));
  if (!model.weekLines.length) week.appendChild(empty("Nothing due this week."));
  model.weekLines.forEach((line) => {
    week.appendChild(weekLineRow(line, ctx));
  });
  return week;
}

function auditsPanel(model, ctx) {
  const main = el("section", "home-panel");
  main.appendChild(section("Today's audits", seeAll("#/audits", "templates", "See all")));
  const audits = filterByStore(model.paused, viewState.filter);
  const scheduled = filterByStore(model.scheduledAudits || [], viewState.filter);
  if (!audits.length && !scheduled.length) main.appendChild(empty("No audits in progress."));
  audits.forEach((item) => main.appendChild(auditRow(item, ctx)));
  scheduled.forEach((item) => main.appendChild(todoRow(item, model, ctx)));
  const start = el("a", "button secondary", "Start an audit");
  start.href = "#/audits";
  start.dataset.nav = "templates";
  main.appendChild(start);
  return main;
}

function pastDuePanel(model, ctx) {
  const past = el("section", "home-panel");
  past.appendChild(section("Past due", model.access && model.access.pastdue ? seeAll("#/reports", "pastdue", "View all") : seeAll("#/my-todos", "mytodos", "View all")));
  const pastItems = filterByStore(model.pastDue, viewState.filter);
  if (!pastItems.length) past.appendChild(empty("Nothing is past due."));
  pastItems.slice(0, 6).forEach((item) => past.appendChild(todoRow(item, model, ctx)));
  return past;
}

function todayColumn() {
  return el("div", "home-today-col");
}

function summaryTiles(model) {
  const access = accessOf(model);
  const tiles = el("div", "home-tiles");
  if (access.todos || access.audits) {
    tiles.append(
      tile(model.counts.dueToday, "Due Today", false),
      tile(model.counts.pastDue, "Past Due", model.counts.pastDue > 0),
    );
  }
  if (access.certs) {
    tiles.append(
      tile(model.counts.doneThisWeek, "Passed this week", false),
      tile(model.counts.certsThisWeek, "Certifications this week", false),
    );
  }
  if (access.logs) {
    tiles.append(tile((model.counts.logsOverdue || 0) + (model.counts.logsDue || 0), "Checklists", (model.counts.logsOverdue || 0) > 0));
  }
  return tiles.childElementCount ? tiles : null;
}

function todayView(model, ctx) {
  const access = accessOf(model);
  const page = el("div", "home-today");
  const tiles = summaryTiles(model);
  if (tiles) page.appendChild(tiles);
  const split = el("div", "home-split home-today-split");
  const left = todayColumn();
  const right = todayColumn();
  if (access.logs) left.appendChild(checklistPanel(model));
  if (access.todos) left.appendChild(weekTodosPanel(model, ctx));
  if (access.audits) right.appendChild(auditsPanel(model, ctx));
  if (access.todos) right.appendChild(pastDuePanel(model, ctx));
  if (left.childElementCount) split.appendChild(left);
  if (right.childElementCount) split.appendChild(right);
  if (split.childElementCount === 1) split.classList.add("is-single");
  if (split.childElementCount) page.appendChild(split);
  if (!access.audits) page.appendChild(linksCallout(ctx));
  return page;
}

function actionCard(href, nav, title, detail, className) {
  const card = el("a", "home-action " + (className || ""));
  card.href = href;
  if (nav) card.dataset.nav = nav;
  card.append(el("strong", "", title), el("span", "muted", detail));
  return card;
}

function quickActionsPanel(model) {
  const access = accessOf(model);
  const grid = el("div", "home-actions");
  if (access.logs) {
    const waiting = (model.counts.logsOverdue || 0) + (model.counts.logsDue || 0);
    grid.appendChild(actionCard("#/logs", "logs", "Checklists", waiting ? waiting + " still open" : "Today's logs", waiting ? "accent" : ""));
  }
  if (access.audits) grid.appendChild(actionCard("#/audits", "templates", "Start Audit", model.counts.dueToday + " due today", "accent"));
  if (access.certs) grid.appendChild(actionCard("#/certifications", "certs", "Certify Employee", model.recentCerts.length + " on file", ""));
  if (access.todos) grid.appendChild(actionCard(access.pastdue ? "#/reports" : "#/my-todos", access.pastdue ? "pastdue" : "mytodos", access.pastdue ? "Reports" : "Past Due", model.counts.pastDue ? "Oldest needs attention" : "None right now", model.counts.pastDue ? "warn" : ""));
  if (access.people && !model.isAdmin) grid.appendChild(actionCard("#/users", "users", "People", "Store access", ""));
  if (access.builder) grid.appendChild(actionCard("#/builder", "builder", "Templates", "Admin", "admin"));
  return grid;
}

function recentActivityPanel(model) {
  const activity = el("section", "home-panel");
  activity.appendChild(section("Recent activity"));
  const acts = filterByStore(model.activity, viewState.filter);
  if (!acts.length) activity.appendChild(empty("No recent activity yet."));
  acts.forEach((item) => {
    const row = el("div", "home-activity");
    row.append(el("strong", "", item.title), el("p", "muted", item.detail));
    activity.appendChild(row);
  });
  return activity;
}

function launcherView(model, ctx) {
  const access = accessOf(model);
  const page = el("div", "home-launcher");
  page.appendChild(quickActionsPanel(model));
  if (access.todos || access.certs || access.audits) {
    const split = el("div", "home-split");
    if (access.todos) {
      split.appendChild(weekTodosPanel(model, ctx));
    }
    if (access.certs || access.audits) {
      split.appendChild(recentActivityPanel(model));
    }
    page.appendChild(split);
  }
  return page;
}

function feedView(model, ctx, options) {
  const access = accessOf(model);
  const includeWeekTodos = !options || options.includeWeekTodos !== false;
  const page = el("div", "home-feed");
  const chips = el("div", "home-chips");
  [["ALL", "All"]].concat(model.stores.map((store) => [String(store.code).toUpperCase(), store.code])).forEach(([code, label]) => {
    const chip = el("button", "home-chip" + (viewState.filter === code ? " is-current" : ""), label);
    chip.type = "button";
    chip.addEventListener("click", () => {
      commitHomeStore(code, ctx);
      page.dispatchEvent(new CustomEvent("homefilter", { bubbles: true }));
    });
    chips.appendChild(chip);
  });
  const items = filterByStore(model.feed, viewState.filter).filter((item) => item.kind !== "upcoming");
  const summary = el("div", "home-banner" + (model.counts.pastDue ? " hot" : ""));
  const pastCount = filterByStore(model.pastDue, viewState.filter).length;
  if (access.todos) summary.append(el("strong", "", pastCount ? pastCount + " past due" : "Nothing past due"));
  const list = el("div", "home-feed-list");
  if (!items.length) list.appendChild(empty("Nothing in this feed yet."));
  let lastKind = "";
  let weekInserted = false;
  const insertWeekTodos = () => {
    if (!includeWeekTodos || weekInserted || !access.todos) return;
    weekInserted = true;
    list.appendChild(weekTodosPanel(model, ctx));
  };
  items.slice(0, 40).forEach((item) => {
    if (item.kind === "done") insertWeekTodos();
    if (item.kind !== lastKind) {
      lastKind = item.kind;
      const labels = { past: "Past due", today: "Due today", log: "Checklists", retake: "Needs retake", done: "Completed" };
      list.appendChild(el("h2", "", labels[item.kind] || "Updates"));
    }
    const row = el("div", "home-row");
    row.appendChild(badge(item.store));
    const copy = el("div", "");
    copy.append(el("strong", "", item.title), el("p", "muted", item.detail));
    row.appendChild(copy);
    if (item.action === "log") {
      const link = el("a", "button", "Open");
      link.href = logHref(item);
      row.appendChild(link);
    } else if (item.action === "audit" && item.templateId && ctx.startAudit) {
      const button = el("button", "", "Start");
      button.type = "button";
      button.addEventListener("click", () => ctx.startAudit(item.templateId, item.store));
      row.appendChild(button);
    }
    list.appendChild(row);
  });
  insertWeekTodos();
  page.append(chips);
  if (summary.childElementCount) page.appendChild(summary);
  page.appendChild(list);
  if (!access.audits && !access.todos && !access.certs) page.appendChild(linksCallout());
  return page;
}

function ring(score, brand) {
  const node = el("div", "score-ring " + brand);
  const pct = score == null ? 0 : Math.max(0, Math.min(100, score));
  node.style.setProperty("--pct", String(pct));
  node.appendChild(el("span", "", score == null ? "—" : score + "%"));
  return node;
}

function weekLineRow(line, ctx) {
  const title = String(line && line.title || "");
  const state = String(line && line.state || "");
  const todoId = String(line && line.id || "").trim();
  if (!todoId) return el("p", "week-line " + state, title);
  const link = el("a", "week-line " + state);
  const href = hashForTodoItem(line, ctx && ctx.user && ctx.user.email);
  link.href = href;
  link.setAttribute("href", href);
  link.dataset.nav = "mytodos";
  link.dataset.weekTodo = todoId;
  link.setAttribute("aria-label", "Open " + title);
  const copy = el("span", "week-line-title", title);
  const chevron = el("span", "week-line-chevron", "");
  chevron.setAttribute("aria-hidden", "true");
  link.append(copy, chevron);
  return link;
}

function scorecardsPanel(model) {
  const access = accessOf(model);
  const cards = el("div", "score-cards");
  if (!model.scorecards.length) cards.appendChild(empty("No stores are assigned to this account."));
  model.scorecards.forEach((store) => {
    const card = el("article", "score-card " + store.brand);
    card.append(el("strong", "", store.code), el("p", "", store.label));
    if (access.certs) {
      const stats = el("div", "score-stats");
      stats.appendChild(ring(store.lastScore, store.brand));
      const note = el("p", "", store.lastScore == null ? "No certification yet" : "Last cert " + store.lastScore + "%");
      stats.appendChild(note);
      card.appendChild(stats);
    }
    if (access.todos) card.appendChild(el("span", "score-pill", store.pastDue + " past due"));
    if (access.logs) card.appendChild(el("span", "score-pill", (store.logOpen || 0) + " checklists open"));
    cards.appendChild(card);
  });
  return cards;
}

function certificationsPanel(model) {
  const certs = el("section", "home-panel");
  certs.appendChild(section("Certifications"));
  if (!model.certBars.length) certs.appendChild(empty("No certifications yet."));
  model.certBars.forEach((bar) => {
    const row = el("div", "cert-bar");
    row.append(el("span", "", bar.name), el("span", "muted", bar.passed + "/" + bar.total + " passed"));
    const track = el("div", "cert-track");
    const fill = el("span", "cert-fill " + (bar.passed === bar.total && bar.total ? "done" : ""));
    fill.style.width = (bar.total ? Math.round((bar.passed * 100) / bar.total) : 0) + "%";
    track.appendChild(fill);
    row.appendChild(track);
    certs.appendChild(row);
  });
  return certs;
}

function shortcutsPanel(model) {
  const access = accessOf(model);
  if (model.isAdmin) {
    const shortcuts = el("section", "home-panel");
    shortcuts.appendChild(section("Admin shortcuts"));
    const row = el("div", "home-shortcuts");
    if (access.builder) row.appendChild(actionCard("#/builder", "builder", "Templates", "Edit checklists", "admin"));
    if (access.people) row.appendChild(actionCard("#/users", "users", "Users", "People and passwords", "admin"));
    if (access.pastdue) row.appendChild(actionCard("#/reports", "pastdue", "Reports", "Open tasks", "admin"));
    if (!row.childElementCount) return null;
    shortcuts.appendChild(row);
    return shortcuts;
  }
  if (!access.people) return null;
  const shortcuts = el("section", "home-panel");
  shortcuts.appendChild(section("Shortcuts"));
  shortcuts.appendChild(actionCard("#/users", "users", "People", "Store access", ""));
  return shortcuts;
}

function scoreView(model, ctx) {
  const access = accessOf(model);
  const page = el("div", "home-score");
  page.appendChild(scorecardsPanel(model));
  const split = el("div", "home-split home-split-3");
  if (access.todos) split.appendChild(weekTodosPanel(model, ctx));
  if (access.certs) split.appendChild(certificationsPanel(model));
  const shortcuts = shortcutsPanel(model);
  if (shortcuts) split.appendChild(shortcuts);
  if (!access.audits && !access.todos && !access.certs) split.appendChild(linksCallout());
  if (split.childElementCount) page.appendChild(split);
  return page;
}

function widgetTitle(id) {
  const meta = HOME_WIDGETS.find((row) => row.id === id);
  return meta ? meta.title : id;
}

function widgetSize(item) {
  const size = item && item.column;
  return HOME_WIDGET_SIZES.indexOf(size) === -1 ? "two" : size;
}

function salesPanelHost(ctx) {
  const activeStore = activeStoreOf();
  if (ctx.keepTopPanel && ctx.keepTopPanel.kind === "sales" && ctx.keepTopPanel.activeStore === activeStore && ctx.keepTopPanel.node) {
    const kept = ctx.keepTopPanel.node;
    if (kept.parentElement) kept.parentElement.removeChild(kept);
    return kept;
  }
  const host = el("section", "home-panel sales-dash-panel");
  host.id = "homeSalesDashboard";
  const given = ctx.salesData;
  const options = {
    api: ctx.memoPanels ? memoPanelApi(ctx, "getSalesDashboard") : ctx.api,
    activeStore,
    data: given || null,
    stores: ctx.stores || [],
  };
  if (!options.data && ctx.memoPanels) {
    const hit = panelMemo.get(panelMemoKey(ctx, "getSalesDashboard"));
    if (hit && hit.settled) options.data = hit.data;
  }
  renderSalesDashboard(host, options);
  if (ctx.keepTopPanel) ctx.keepTopPanel = { node: host, kind: "sales", activeStore };
  return host;
}

function strokeIcon(className, paths) {
  const doc = document;
  if (typeof doc.createElementNS !== "function") {
    const fallback = el("span", className, "");
    fallback.setAttribute("aria-hidden", "true");
    return fallback;
  }
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("class", className);
  (paths || []).forEach((d) => {
    const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2.2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
  });
  return svg;
}

function salesCollapseChevron(collapsed) {
  return strokeIcon("home-sales-collapse-icon", [collapsed ? "M6 9l6 6 6-6" : "M6 15l6-6 6 6"]);
}

function toolbarIcon(kind) {
  if (kind === "grip") return strokeIcon("home-widget-icon", ["M5 7h14", "M5 12h14", "M5 17h14"]);
  if (kind === "up") return strokeIcon("home-widget-icon", ["M6 14l6-6 6 6"]);
  return strokeIcon("home-widget-icon", ["M6 10l6 6 6-6"]);
}

function wrapSalesLabor(panel, ctx, redraw) {
  const wrap = el("section", "home-sales-shell home-panel");
  wrap.dataset.widget = "salesLabor";
  const collapsed = isSalesLaborCollapsed(ctx.storage, ctx.user, ctx.viewingAs, ctx.now);
  const bar = el("div", "home-sales-collapse");
  bar.appendChild(el("strong", "home-sales-title", "Sales & Labor"));
  const toggle = el("button", "home-sales-collapse-btn");
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
  toggle.setAttribute("aria-label", collapsed ? "Expand" : "Collapse");
  toggle.appendChild(salesCollapseChevron(collapsed));
  toggle.addEventListener("click", () => {
    setSalesLaborCollapsed(ctx.storage, ctx.user, ctx.viewingAs, !collapsed, ctx.now);
    redraw();
  });
  bar.appendChild(toggle);
  wrap.appendChild(bar);
  if (collapsed) {
    wrap.classList.add("is-collapsed");
    panel.hidden = true;
  } else {
    panel.hidden = false;
  }
  wrap.appendChild(panel);
  return wrap;
}

function salesLaborNode(ctx, redraw) {
  return wrapSalesLabor(salesPanelHost(ctx), ctx, redraw || (ctx && ctx._redraw) || function () {});
}

function widgetNode(id, model, ctx) {
  if (id === "salesLabor") {
    if (!(widgetAllowed(id, model) || (ctx && ctx.canSales))) return null;
    return salesLaborNode(ctx, ctx && ctx._redraw);
  }
  if (!widgetAllowed(id, model)) return null;
  if (id === "scorecards") return scorecardsPanel(model);
  if (id === "summaryTiles") return summaryTiles(model);
  if (id === "checklists") return checklistPanel(model);
  if (id === "weekTodos") return weekTodosPanel(model, ctx);
  if (id === "audits") return auditsPanel(model, ctx);
  if (id === "pastDue") return pastDuePanel(model, ctx);
  if (id === "quickActions") return quickActionsPanel(model);
  if (id === "recentActivity") return recentActivityPanel(model);
  if (id === "certifications") return certificationsPanel(model);
  if (id === "alertFeed") return feedView(model, ctx, { includeWeekTodos: false });
  if (id === "shortcuts") return shortcutsPanel(model);
  if (id === "links") return linksCallout(ctx);
  if (id === "myShifts") {
    const host = el("div", "my-shifts-host");
    mountMyShifts(host, ctx || {});
    return host;
  }
  return null;
}

function dragWidgetId(event) {
  if (event && event.dataTransfer) {
    const fromTransfer = event.dataTransfer.getData("text/plain");
    if (fromTransfer) return fromTransfer;
  }
  return draggingWidgetId;
}

function bindCanvasDrop(node, targetId, model, redraw) {
  node.addEventListener("dragover", (event) => {
    event.preventDefault();
    node.classList.add("is-drop-target");
  });
  node.addEventListener("dragleave", () => {
    node.classList.remove("is-drop-target");
  });
  node.addEventListener("drop", (event) => {
    event.preventDefault();
    node.classList.remove("is-drop-target");
    const fromId = dragWidgetId(event);
    draggingWidgetId = "";
    if (!fromId || !layoutEditor) return;
    const placed = placedWidgets(layoutEditor.widgets).some((item) => item.id === fromId);
    if (!placed) layoutEditor.widgets = addWidget(layoutEditor.widgets, fromId, targetId);
    else if (targetId) layoutEditor.widgets = placeWidget(layoutEditor.widgets, fromId, targetId);
    else layoutEditor.widgets = addWidget(layoutEditor.widgets, fromId);
    redraw();
  });
}

function moveEditedWidget(item, delta, nameInput, redraw, focusControl) {
  if (!syncEditorName(nameInput)) return;
  layoutEditor.widgets = movePlacedWidget(layoutEditor.widgets, item.id, delta);
  editorFocusRestore = { widget: item.id, control: focusControl || "handle" };
  redraw();
}

function restoreEditorFocus(root) {
  if (!editorFocusRestore || !root || typeof root.querySelectorAll !== "function") return;
  const card = Array.from(root.querySelectorAll(".home-custom-widget")).find((node) => node.dataset.widget === editorFocusRestore.widget);
  const selector = editorFocusRestore.control === "up"
    ? ".home-widget-move-up"
    : editorFocusRestore.control === "down"
      ? ".home-widget-move-down"
      : ".home-widget-handle";
  const node = card && card.querySelector(selector);
  editorFocusRestore = null;
  if (node && !node.disabled && typeof node.focus === "function") {
    node.focus();
    return;
  }
  const handle = card && card.querySelector(".home-widget-handle");
  if (handle && typeof handle.focus === "function") handle.focus();
}

function clearHomeWidgetScaleWatch() {
  if (homeWidgetScaleObserver) {
    homeWidgetScaleObserver.disconnect();
    homeWidgetScaleObserver = null;
  }
  if (homeWidgetScaleMutations) {
    homeWidgetScaleMutations.disconnect();
    homeWidgetScaleMutations = null;
  }
  if (homeWidgetScaleResize && typeof window !== "undefined" && window.removeEventListener) {
    window.removeEventListener("resize", homeWidgetScaleResize);
    homeWidgetScaleResize = null;
  }
}

function widgetEditBar(item, index, total, nameInput, redraw) {
  const bar = el("div", "home-widget-edit");
  bar.dataset.widget = item.id;
  const handle = el("button", "home-widget-handle");
  handle.type = "button";
  handle.setAttribute("aria-label", "Drag to move");
  handle.setAttribute("title", "Drag to move");
  handle.appendChild(toolbarIcon("grip"));
  handle.addEventListener("keydown", (event) => {
    if (!event) return;
    if (event.key === "ArrowUp" && index > 0) {
      if (event.preventDefault) event.preventDefault();
      moveEditedWidget(item, -1, nameInput, redraw, "handle");
    } else if (event.key === "ArrowDown" && index < total - 1) {
      if (event.preventDefault) event.preventDefault();
      moveEditedWidget(item, 1, nameInput, redraw, "handle");
    }
  });
  const title = el("strong", "home-widget-edit-title", widgetTitle(item.id));
  const up = el("button", "home-widget-move home-widget-move-up");
  up.type = "button";
  up.disabled = index === 0;
  up.setAttribute("aria-label", "Move up");
  up.setAttribute("title", "Move up");
  up.appendChild(toolbarIcon("up"));
  up.addEventListener("click", () => {
    moveEditedWidget(item, -1, nameInput, redraw, "up");
  });
  const down = el("button", "home-widget-move home-widget-move-down");
  down.type = "button";
  down.disabled = index === total - 1;
  down.setAttribute("aria-label", "Move down");
  down.setAttribute("title", "Move down");
  down.appendChild(toolbarIcon("down"));
  down.addEventListener("click", () => {
    moveEditedWidget(item, 1, nameInput, redraw, "down");
  });
  const sizes = el("div", "home-widget-sizes");
  sizes.setAttribute("role", "group");
  sizes.setAttribute("aria-label", widgetTitle(item.id) + " size");
  HOME_WIDGET_SIZES.forEach((size) => {
    const label = HOME_WIDGET_SIZE_LABELS[size];
    const button = el("button", "home-widget-size" + (widgetSize(item) === size ? " is-current" : ""), label);
    button.type = "button";
    button.setAttribute("aria-pressed", widgetSize(item) === size ? "true" : "false");
    button.setAttribute("aria-label", widgetTitle(item.id) + " " + label);
    button.setAttribute("title", label);
    button.addEventListener("click", () => {
      if (!syncEditorName(nameInput)) return;
      layoutEditor.widgets = resizeWidget(layoutEditor.widgets, item.id, size);
      redraw();
    });
    sizes.appendChild(button);
  });
  bar.append(handle, title, up, down, sizes);
  if (!isPinnedWidget(item.id)) {
    const remove = el("button", "secondary home-widget-remove", "Remove");
    remove.type = "button";
    remove.addEventListener("click", () => {
      if (!syncEditorName(nameInput)) return;
      layoutEditor.widgets = removeWidget(layoutEditor.widgets, item.id);
      redraw();
    });
    bar.appendChild(remove);
  } else {
    const pinned = el("span", "muted home-widget-pinned", "Always on");
    bar.appendChild(pinned);
  }
  return bar;
}

function customLayoutView(model, ctx, layout, options) {
  const editing = !!(options && options.editing);
  const redraw = (ctx && ctx._redraw) || function () {};
  const nameInput = options && options.nameInput;
  const page = el("div", "home-custom" + (editing ? " is-editing" : ""));
  page.setAttribute("aria-label", editing ? "Home layout canvas" : "Home widgets");
  const widgets = ensurePinnedWidgets((layout && layout.widgets) || []).filter((item) => {
    if (!item || !item.enabled) return false;
    if (item.id === "salesLabor") return !!(widgetAllowed(item.id, model) || (ctx && ctx.canSales));
    return widgetAllowed(item.id, model);
  });
  if (!widgets.length) {
    const emptyCanvas = empty(editing ? "Drag a widget here, or tap + Add in Unused widgets." : "This layout has no widgets turned on yet. Use Edit to add some.");
    page.appendChild(emptyCanvas);
    if (editing) bindCanvasDrop(page, "", model, redraw);
    return page;
  }
  widgets.forEach((item, index) => {
    const node = widgetNode(item.id, model, ctx);
    if (!node) return;
    if (item.id === "alertFeed") {
      node.addEventListener("homefilter", () => {
        if (ctx._root) paintHome(ctx._root, model, ctx);
      });
    }
    const size = widgetSize(item);
    const holder = el("article", "home-custom-widget is-" + size + (editing ? " is-editing" : ""));
    holder.dataset.widget = item.id;
    holder.dataset.size = size;
    holder.dataset.style = item.style || "default";
    if (editing) {
      holder.draggable = true;
      holder.appendChild(widgetEditBar(item, index, widgets.length, nameInput, redraw));
      holder.addEventListener("dragstart", (event) => {
        draggingWidgetId = item.id;
        holder.classList.add("is-dragging");
        if (event.dataTransfer) event.dataTransfer.setData("text/plain", item.id);
      });
      holder.addEventListener("dragend", () => {
        draggingWidgetId = "";
        holder.classList.remove("is-dragging");
      });
      bindCanvasDrop(holder, item.id, model, redraw);
    }
    const body = el("div", "home-custom-widget-body");
    const scale = el("div", "home-custom-widget-scale");
    scale.appendChild(node);
    body.appendChild(scale);
    holder.appendChild(body);
    page.appendChild(holder);
  });
  if (editing) bindCanvasDrop(page, "", model, redraw);
  bindHomeWidgetScale(page);
  return page;
}

function markHomeWidgetType(root) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  Array.from(root.querySelectorAll(".home-widget-type")).forEach((node) => node.classList.remove("home-widget-type"));
  const walk = (node) => {
    if (!node || node.nodeType !== 1) return;
    const tag = String(node.tagName || "").toUpperCase();
    const directText = Array.from(node.childNodes || []).some((child) => child.nodeType === 3 && String(child.textContent || "").trim());
    const control = tag === "BUTTON" || tag === "A" || tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || tag === "SVG" || tag === "IMG";
    const icon = node.classList && (node.classList.contains("score-ring") || node.classList.contains("link-mark") || node.classList.contains("home-sales-collapse-icon"));
    if (directText || control || icon) {
      node.classList.add("home-widget-type");
      return;
    }
    Array.from(node.children || []).forEach(walk);
  };
  Array.from(root.children || []).forEach(walk);
}

function bindHomeWidgetScale(page) {
  clearHomeWidgetScaleWatch();
  if (!page || typeof page.querySelectorAll !== "function") return;
  const apply = () => {
    const viewport = typeof window !== "undefined" && window.innerWidth ? window.innerWidth : 1024;
    const canvas = page.clientWidth || (typeof page.getBoundingClientRect === "function" ? page.getBoundingClientRect().width : 0) || 0;
    const desktop = viewport >= HOME_DESKTOP_MIN_WIDTH;
    Array.from(page.querySelectorAll(".home-custom-widget")).forEach((holder) => {
      const body = holder.querySelector(".home-custom-widget-body");
      const scaleEl = holder.querySelector(".home-custom-widget-scale");
      if (!body || !scaleEl) return;
      markHomeWidgetType(scaleEl);
      const actual = body.clientWidth || 0;
      const defaultSize = homeWidgetDefaultSize(holder.dataset.widget);
      const defaultWidth = desktop ? homeWidgetColumnWidth(defaultSize, canvas) : actual;
      const boxRatio = homeWidgetBoxScale(actual, defaultWidth || actual);
      const typeScale = desktop ? homeWidgetTypeScale(boxRatio) : 1;
      const ownLayout = homeWidgetUsesOwnLayout(holder.dataset.widget);
      const boxScale = !desktop || ownLayout || !actual ? 1 : boxRatio;
      holder.dataset.boxScale = String(Math.round(boxScale * 1000) / 1000);
      holder.dataset.typeScale = String(Math.round(typeScale * 1000) / 1000);
      holder.style.setProperty("--home-widget-box-scale", String(boxScale));
      holder.style.setProperty("--home-widget-type-scale", String(typeScale));
      holder.style.setProperty("--home-widget-type-comp", String(boxScale ? typeScale / boxScale : 1));
      holder.style.setProperty("--home-widget-default-width", (ownLayout || !desktop ? actual : defaultWidth) + "px");
      if (!desktop || !actual || ownLayout) {
        scaleEl.style.width = "";
        scaleEl.style.zoom = "";
        scaleEl.style.transform = "";
        scaleEl.style.transformOrigin = "";
        body.style.height = "";
        return;
      }
      scaleEl.style.width = defaultWidth + "px";
      const zoomOk = typeof CSS !== "undefined" && CSS.supports && CSS.supports("zoom", "1");
      if (zoomOk) {
        scaleEl.style.zoom = String(boxScale);
        scaleEl.style.transform = "";
        body.style.height = "";
      } else {
        scaleEl.style.zoom = "";
        scaleEl.style.transformOrigin = "top left";
        scaleEl.style.transform = "scale(" + boxScale + ")";
        body.style.height = Math.ceil((scaleEl.scrollHeight || scaleEl.offsetHeight || 0) * boxScale) + "px";
      }
    });
  };
  apply();
  if (typeof ResizeObserver === "function") {
    homeWidgetScaleObserver = new ResizeObserver(apply);
    homeWidgetScaleObserver.observe(page);
    Array.from(page.querySelectorAll(".home-custom-widget-body")).forEach((body) => homeWidgetScaleObserver.observe(body));
  }
  if (typeof MutationObserver === "function") {
    homeWidgetScaleMutations = new MutationObserver(() => {
      Array.from(page.querySelectorAll(".home-custom-widget-scale")).forEach((scaleEl) => markHomeWidgetType(scaleEl));
    });
    homeWidgetScaleMutations.observe(page, { childList: true, subtree: true });
  }
  if (typeof ResizeObserver !== "function" && typeof window !== "undefined" && window.addEventListener) {
    homeWidgetScaleResize = apply;
    window.addEventListener("resize", homeWidgetScaleResize);
  }
}

function editorWidgetList(model) {
  if (!layoutEditor) return [];
  const allowed = {};
  allowedWidgets(model).forEach((item) => { allowed[item.id] = item; });
  const widgets = ensurePinnedWidgets(layoutEditor.widgets || []);
  HOME_WIDGETS.forEach((item) => {
    if (!allowed[item.id] && !isPinnedWidget(item.id)) return;
    if (!widgets.some((row) => row.id === item.id)) {
      widgets.push({ id: item.id, enabled: isPinnedWidget(item.id), column: isPinnedWidget(item.id) ? "two" : "one", style: "default" });
    }
  });
  layoutEditor.widgets = widgets;
  return widgets;
}

function unusedTray(model, nameInput, redraw) {
  const tray = el("aside", "home-unused-tray");
  tray.setAttribute("aria-label", "Unused widgets");
  tray.appendChild(el("h3", "", "Unused widgets"));
  const unused = unusedWidgets(editorWidgetList(model), model);
  if (!unused.length) {
    tray.appendChild(el("p", "muted", "Every available widget is on the page."));
    bindUnusedDrop(tray, nameInput, redraw);
    return tray;
  }
  const list = el("div", "home-unused-list");
  unused.forEach((item) => {
    const chip = el("div", "home-unused-widget");
    chip.dataset.widget = item.id;
    chip.draggable = true;
    chip.appendChild(el("strong", "", item.title));
    const add = el("button", "secondary home-unused-add", "+ Add");
    add.type = "button";
    add.setAttribute("aria-label", "Add " + item.title);
    add.addEventListener("click", () => {
      if (!syncEditorName(nameInput)) return;
      layoutEditor.widgets = addWidget(layoutEditor.widgets, item.id);
      redraw();
    });
    chip.addEventListener("dragstart", (event) => {
      draggingWidgetId = item.id;
      chip.classList.add("is-dragging");
      if (event.dataTransfer) event.dataTransfer.setData("text/plain", item.id);
    });
    chip.addEventListener("dragend", () => {
      draggingWidgetId = "";
      chip.classList.remove("is-dragging");
    });
    chip.appendChild(add);
    list.appendChild(chip);
  });
  tray.appendChild(list);
  bindUnusedDrop(tray, nameInput, redraw);
  return tray;
}

function bindUnusedDrop(tray, nameInput, redraw) {
  tray.addEventListener("dragover", (event) => {
    const fromId = dragWidgetId(event) || draggingWidgetId;
    if (!fromId || isPinnedWidget(fromId)) return;
    event.preventDefault();
    tray.classList.add("is-drop-target");
  });
  tray.addEventListener("dragleave", () => {
    tray.classList.remove("is-drop-target");
  });
  tray.addEventListener("drop", (event) => {
    event.preventDefault();
    tray.classList.remove("is-drop-target");
    const fromId = dragWidgetId(event);
    draggingWidgetId = "";
    if (!fromId || !layoutEditor || isPinnedWidget(fromId)) return;
    const placed = placedWidgets(layoutEditor.widgets).some((item) => item.id === fromId);
    if (!placed) return;
    if (!syncEditorName(nameInput)) return;
    layoutEditor.widgets = removeWidget(layoutEditor.widgets, fromId);
    redraw();
  });
}

function layoutEditorView(model, ctx, redraw) {
  const box = el("section", "home-layout-editor");
  const toolbar = el("div", "home-layout-editor-toolbar card");
  toolbar.appendChild(el("h2", "", layoutEditor.mode === "edit" ? "Edit custom layout" : "New custom layout"));
  toolbar.appendChild(el("p", "muted", "Name this layout, drag live widgets on Home, or use the buttons on each widget. Small, Medium, and Large keep the same widget shape."));
  const nameLabel = el("label", "", "Layout name");
  nameLabel.htmlFor = "homeLayoutName";
  const name = document.createElement("input");
  name.id = "homeLayoutName";
  name.type = "text";
  name.maxLength = MAX_LAYOUT_NAME;
  name.value = layoutEditor.name || "";
  name.setAttribute("aria-required", "true");
  name.addEventListener("input", () => { syncEditorName(name); });
  const nameError = el("p", "error home-layout-error", layoutEditor.error || "");
  nameError.hidden = !layoutEditor.error;
  toolbar.append(nameLabel, name, nameError);

  if (layoutEditor.mode === "new") {
    toolbar.appendChild(el("h3", "", "Starter templates"));
    const starters = el("div", "home-starter-list");
    HOME_STARTERS.forEach((item) => {
      const choice = el("button", "home-layout-choice" + (layoutEditor.starter === item.id ? " is-current" : ""));
      choice.type = "button";
      choice.append(el("strong", "", item.title), el("span", "muted", item.blurb));
      choice.addEventListener("click", () => {
        if (!syncEditorName(name)) return;
        layoutEditor.starter = item.id;
        layoutEditor.widgets = starterWidgets(item.id);
        redraw();
      });
      starters.appendChild(choice);
    });
    toolbar.appendChild(starters);
  }

  const buttons = el("div", "home-layout-editor-actions");
  if (layoutEditor.starter) {
    const reset = el("button", "secondary", "Reset to starter template");
    reset.type = "button";
    reset.addEventListener("click", () => {
      if (!syncEditorName(name) || !layoutEditor.starter) return;
      layoutEditor.widgets = starterWidgets(layoutEditor.starter);
      redraw();
    });
    buttons.appendChild(reset);
  }
  const save = el("button", "", "Save");
  save.type = "button";
  save.addEventListener("click", () => {
    if (!layoutEditor || !name) {
      redraw();
      return;
    }
    layoutEditor.name = name.value;
    const nameErrorText = validateLayoutName(layoutEditor.name);
    if (nameErrorText) {
      layoutEditor.error = nameErrorText;
      redraw();
      return;
    }
    const config = currentConfig(ctx);
    const nextLayout = {
      id: layoutEditor.id,
      name: String(layoutEditor.name || "").trim(),
      starter: layoutEditor.starter || DEFAULT_CUSTOM_STARTER,
      widgets: editorWidgetList(model),
    };
    let layouts = config.layouts.slice();
    if (layoutEditor.mode === "new") {
      if (layouts.length >= MAX_CUSTOM_LAYOUTS) {
        layoutEditor.error = CUSTOM_LAYOUT_CAP_MESSAGE;
        redraw();
        return;
      }
      layouts.push(nextLayout);
    } else {
      layouts = layouts.map((item) => item.id === nextLayout.id ? nextLayout : item);
    }
    const checked = validateHomeLayoutConfig({ activeId: nextLayout.id, layouts });
    if (!checked.ok) {
      layoutEditor.error = checked.message;
      redraw();
      return;
    }
    const previous = currentConfig(ctx);
    closeEditor();
    if (!ctx.viewingAs) applyLayoutConfig(ctx, checked.config);
    redraw();
    persistLayoutConfig(ctx, checked.config, redraw, "Saved " + nextLayout.name + ".").then((saved) => {
      if (saved || ctx.viewingAs) return;
      applyLayoutConfig(ctx, previous);
      layoutNotice = { error: true, text: "That layout could not be saved. Home is showing the previous layout." };
      redraw();
    });
  });
  const cancel = el("button", "secondary", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", () => {
    closeEditor();
    redraw();
  });
  buttons.append(save, cancel);
  toolbar.appendChild(buttons);
  box.appendChild(toolbar);

  const workspace = el("div", "home-layout-workspace");
  workspace.appendChild(unusedTray(model, name, redraw));
  workspace.appendChild(customLayoutView(model, ctx, { widgets: editorWidgetList(model) }, { editing: true, nameInput: name }));
  box.appendChild(workspace);
  return box;
}

function commitHomeStore(code, ctx) {
  const pageCtx = ctx || {};
  const email = pageCtx.user && pageCtx.user.email;
  viewState.filter = writeHomeStore(pageCtx.storage, email, code);
  if (pageCtx.onStore) pageCtx.onStore(viewState.filter);
}

function storeSelect(model, ctx, redraw) {
  if ((model.stores || []).length < 2) return null;
  const select = document.createElement("select");
  select.className = "home-store";
  select.setAttribute("aria-label", "Store");
  const all = document.createElement("option");
  all.value = "ALL";
  all.textContent = "All stores";
  select.appendChild(all);
  model.stores.forEach((store) => {
    const option = document.createElement("option");
    option.value = String(store.code || "").toUpperCase();
    option.textContent = store.code + " — " + (store.label || "");
    select.appendChild(option);
  });
  select.value = viewState.filter;
  select.addEventListener("change", () => {
    commitHomeStore(select.value, ctx);
    redraw();
  });
  return select;
}

function lowerHomeSkeleton() {
  const wrap = el("div", "home-lower-skeleton");
  wrap.setAttribute("aria-busy", "true");
  wrap.setAttribute("role", "status");
  wrap.setAttribute("aria-label", "Loading home");
  const cards = el("div", "home-skel-cards");
  for (let i = 0; i < 2; i += 1) {
    const card = el("div", "b6-skel home-skel-card");
    card.setAttribute("aria-hidden", "true");
    cards.appendChild(card);
  }
  const lower = el("div", "b6-skel home-skel-panel");
  lower.setAttribute("aria-hidden", "true");
  wrap.append(cards, lower);
  return wrap;
}

function topPanelKind(pageCtx) {
  if (pageCtx.canSales) return "sales";
  if (pageCtx.api || pageCtx.guestCommentsData) return "comments";
  return "";
}

function activeStoreOf() {
  return viewState.filter !== "ALL" ? viewState.filter : "";
}

function mountTopPanel(page, pageCtx) {
  const kind = topPanelKind(pageCtx);
  if (!kind) return;
  if (kind === "sales") {
    page.appendChild(salesLaborNode(pageCtx, pageCtx._redraw));
    return;
  }
  const activeStore = activeStoreOf();
  // Progressive Home keeps the already-mounted panel when the store filter
  // did not change, so layout switches never restart or refetch it.
  if (pageCtx.keepTopPanel && pageCtx.keepTopPanel.kind === kind && pageCtx.keepTopPanel.activeStore === activeStore) {
    const kept = pageCtx.keepTopPanel.node;
    if (kept && kept.parentElement) kept.parentElement.removeChild(kept);
    page.appendChild(kept);
    return;
  }
  const host = el("section", "home-panel sales-dash-panel");
  host.id = "homeGuestComments";
  page.appendChild(host);
  const options = {
    api: pageCtx.memoPanels ? memoPanelApi(pageCtx, "getGuestComments") : pageCtx.api,
    activeStore,
    data: pageCtx.guestCommentsData || null,
  };
  if (!options.data && pageCtx.memoPanels) {
    const hit = panelMemo.get(panelMemoKey(pageCtx, "getGuestComments"));
    if (hit && hit.settled) options.data = hit.data;
  }
  renderGuestCommentsOnly(host, options);
  if (pageCtx.keepTopPanel) pageCtx.keepTopPanel = { node: host, kind, activeStore };
}

function usingCustomLayout(pageCtx) {
  if (layoutEditor) return true;
  return !!findCustomLayout(pageCtx.layoutConfig, pageCtx.layout);
}

// My Shifts sits under the Home content for Pizza Ranch people. A custom layout
// that already places the widget keeps it where it was placed.
function appendMyShifts(page, model, ctx, custom) {
  if (!isPizzaRanchUser(ctx && ctx.user, model && model.stores)) return;
  if (ctx && ctx.lowerState && ctx.lowerState !== "ready") return;
  if (custom && page.querySelector && page.querySelector('[data-widget="myShifts"]')) return;
  const host = el("div", "my-shifts-host my-shifts-standalone");
  mountMyShifts(host, ctx || {});
  page.appendChild(host);
}

export function paintHome(root, model, ctx) {
  const pageCtx = ctx || {};
  pageCtx._root = root;
  if (!pageCtx.layoutConfig) pageCtx.layoutConfig = readHomeLayoutConfig(pageCtx.storage, pageCtx.user);
  if (!pageCtx.layout) pageCtx.layout = resolveActiveLayoutId(pageCtx.layoutConfig);
  viewState.filter = settleHomeStore(pageCtx.storage, pageCtx.user && pageCtx.user.email, model.stores);
  const redraw = () => paintHome(root, model, pageCtx);
  pageCtx._redraw = redraw;
  clearHomeWidgetScaleWatch();
  root.innerHTML = "";
  clearNode(root);
  const page = el("div", "home");
  const top = head(model, pageCtx, redraw);
  const picker = storeSelect(model, pageCtx, redraw);
  if (picker && pageCtx.layout !== "scorecard") top.appendChild(picker);
  page.appendChild(top);
  const customActive = usingCustomLayout(pageCtx);
  if (layoutEditor) {
    if (!pageCtx.canSales) mountTopPanel(page, pageCtx);
    page.appendChild(layoutEditorView(model, pageCtx, redraw));
    root.appendChild(page);
    restoreEditorFocus(root);
    return;
  }
  if (customActive) {
    if (!pageCtx.canSales) mountTopPanel(page, pageCtx);
    if (pageCtx.lowerState === "loading") {
      if (pageCtx.canSales) page.appendChild(salesLaborNode(pageCtx, redraw));
      page.appendChild(lowerHomeSkeleton());
    } else if (pageCtx.lowerState === "error") {
      if (pageCtx.canSales) page.appendChild(salesLaborNode(pageCtx, redraw));
      page.appendChild(el("p", "error", pageCtx.lowerError || "Home could not be loaded."));
    } else {
      const custom = findCustomLayout(pageCtx.layoutConfig, pageCtx.layout);
      page.appendChild(custom ? customLayoutView(model, pageCtx, custom) : scoreView(model, pageCtx));
    }
    appendMyShifts(page, model, pageCtx, true);
    root.appendChild(page);
    restoreEditorFocus(root);
    return;
  }
  mountTopPanel(page, pageCtx);
  if (pageCtx.lowerState === "loading") {
    page.appendChild(lowerHomeSkeleton());
  } else if (pageCtx.lowerState === "error") {
    page.appendChild(el("p", "error", pageCtx.lowerError || "Home could not be loaded."));
  } else if (pageCtx.layout === "launcher") page.appendChild(launcherView(model, pageCtx));
  else if (pageCtx.layout === "feed") {
    const feed = feedView(model, pageCtx);
    feed.addEventListener("homefilter", redraw);
    page.appendChild(feed);
  } else if (pageCtx.layout === "scorecard") page.appendChild(scoreView(model, pageCtx));
  else if (pageCtx.layout === "today") page.appendChild(todayView(model, pageCtx));
  else {
    const custom = findCustomLayout(pageCtx.layoutConfig, pageCtx.layout);
    page.appendChild(custom ? customLayoutView(model, pageCtx, custom) : scoreView(model, pageCtx));
  }
  appendMyShifts(page, model, pageCtx, false);
  root.appendChild(page);
  restoreEditorFocus(root);
}

async function loadHomeBundle(ctx) {
  if (ctx.bundle) return ctx.bundle;
  try {
    const packed = await ctx.api("getHome");
    if (packed && packed.home) {
      return packed.home;
    }
  } catch (err) {
    if (err.code !== "unknown-action") throw err;
  }
  const jobs = [];
  const order = [];
  if (ctx.canAudits !== false) {
    order.push("paused");
    jobs.push(ctx.api("listPausedAudits", {}));
  }
  if (ctx.canTodos !== false) {
    order.push("todos");
    jobs.push(ctx.api("listMyTodos"));
  }
  if (ctx.canCerts) {
    order.push("certs");
    jobs.push(ctx.api("listCertHome"));
  }
  if (ctx.canLogs) {
    order.push("logs");
    jobs.push(ctx.api("listLogsToday", {}));
  }
  if (ctx.canPastDue || (ctx.canPastDue == null && ctx.isAdmin)) {
    order.push("past");
    jobs.push(ctx.api("getPastDueReport"));
  }
  const results = await Promise.all(jobs.map((job) => job.catch(() => null)));
  const bundle = { paused: [], todos: [], sessions: [], logs: [], pastDue: null };
  order.forEach((key, index) => {
    const data = results[index];
    if (key === "paused") bundle.paused = (data && data.paused) || [];
    if (key === "todos") bundle.todos = (data && data.todos) || [];
    if (key === "certs") bundle.sessions = (data && data.sessions) || [];
    if (key === "past") bundle.pastDue = data;
    if (key === "logs") bundle.logs = (data && data.items) || [];
  });
  return bundle;
}

function homeModelFromBundle(ctx, bundle) {
  let paused = bundle.paused || [];
  let todos = mineTodos(bundle.todos || [], ctx.user && ctx.user.email);
  let certs = bundle.sessions || [];
  let pastDueReport = bundle.pastDue || null;
  let logs = bundle.logs || [];
  if (ctx.narrow) {
    paused = filterToStores(paused, ctx.stores);
    todos = filterToStores(todos, ctx.stores);
    certs = filterToStores(certs, ctx.stores);
    logs = filterToStores(logs, ctx.stores);
    if (pastDueReport) {
      pastDueReport = Object.assign({}, pastDueReport, {
        items: filterToStores(pastDueReport.items || [], ctx.stores),
      });
    }
  }
  return buildHomeModel({
    user: ctx.user,
    stores: ctx.stores,
    todos,
    paused,
    certs,
    pastDueReport,
    today: chicagoDateKey(),
    hour: chicagoHour(),
    canCerts: ctx.canCerts,
    canAudits: ctx.canAudits,
    canTodos: ctx.canTodos,
    canLogs: ctx.canLogs,
    logs,
    scopeLabel: ctx.scopeLabel || "",
    canManageUsers: ctx.canManageUsers,
    canSales: ctx.canSales,
  });
}

export async function renderHome(root, ctx) {
  if (!root) return;
  const epoch = ++homeEpoch;
  // A new Home visit fetches the top panel fresh; redraws within this visit reuse it.
  panelMemo.clear();
  writePanelScope(ctx);
  if (ctx.homeLayoutConfig) {
    writeHomeLayoutConfig(ctx.storage, ctx.user && ctx.user.email, ctx.homeLayoutConfig);
    if (ctx.user) ctx.user.homeLayoutConfig = parseHomeLayoutConfig(ctx.homeLayoutConfig);
  }
  const layoutConfig = readHomeLayoutConfig(ctx.storage, ctx.user);
  const layout = resolveActiveLayoutId(layoutConfig);
  const pageCtx = {
    user: ctx.user,
    stores: ctx.stores,
    storage: ctx.storage,
    layout,
    layoutConfig,
    api: ctx.api,
    viewingAs: ctx.viewingAs,
    onLayout: ctx.onLayout,
    resume: ctx.resume,
    startAudit: ctx.startAudit,
    canCerts: ctx.canCerts,
    canSales: ctx.canSales,
    salesData: ctx.salesData || null,
    guestCommentsData: ctx.guestCommentsData || null,
    onStore: ctx.onStore,
    keepTopPanel: { node: null, kind: "", activeStore: "" },
    memoPanels: true,
    lowerState: "loading",
    lowerError: "",
  };

  // Paint the header and mount Sales & Labor (or Guest Comments) right away,
  // in parallel with getHome, instead of waiting behind it.
  const cached = readHomeBundleCache(ctx);
  let model = null;
  if (cached) {
    try {
      model = homeModelFromBundle(ctx, cached);
      pageCtx.lowerState = "ready";
    } catch (err) {
      model = null;
      pageCtx.lowerState = "loading";
    }
  }
  paintHome(root, model || homeModelFromBundle(ctx, {}), pageCtx);

  // "me" already returns the saved layout, so Home does not wait on a second
  // request for it. Only ask when the layout is not known yet, and even then
  // load it alongside getHome instead of before it.
  const layoutRefresh = (ctx.api && !ctx.homeLayoutConfig)
    ? ctx.api("getHomeLayoutConfig").then((remote) => {
      if (epoch !== homeEpoch) return;
      if (remote && remote.homeLayoutConfig) {
        pageCtx.layoutConfig = parseHomeLayoutConfig(remote.homeLayoutConfig);
        pageCtx.layout = resolveActiveLayoutId(pageCtx.layoutConfig);
        if (ctx.user) ctx.user.homeLayoutConfig = pageCtx.layoutConfig;
        writeHomeLayoutConfig(ctx.storage, ctx.user && ctx.user.email, pageCtx.layoutConfig);
        paintHome(root, model || homeModelFromBundle(ctx, {}), pageCtx);
      }
    }).catch(() => {})
    : Promise.resolve();

  let bundle;
  try {
    bundle = await loadHomeBundle(ctx);
    if (epoch !== homeEpoch) return;
    model = homeModelFromBundle(ctx, bundle);
  } catch (err) {
    if (epoch !== homeEpoch) return;
    // Keep showing the cached lower section if the refresh fails.
    if (cached && model) return;
    pageCtx.lowerState = "error";
    pageCtx.lowerError = (err && err.message) || "Home could not be loaded.";
    paintHome(root, homeModelFromBundle(ctx, {}), pageCtx);
    return;
  }
  if (epoch !== homeEpoch) return;
  writeHomeBundleCache(ctx, bundle);
  pageCtx.lowerState = "ready";
  paintHome(root, model, pageCtx);
}
