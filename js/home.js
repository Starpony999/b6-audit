import { escapeHtml } from "./audit-ui.js";
import { formatCalendarDay } from "./dates.js";
import {
  HOME_LAYOUTS,
  buildHomeModel,
  chicagoDateKey,
  chicagoHour,
  filterByStore,
  readHomeLayout,
  settleHomeStore,
  storeBrand,
  writeHomeLayout,
  writeHomeStore,
} from "./home-layout.js";
import { filterToStores } from "./profile.js";
import { hashForTodoItem, mineTodos } from "./todos.js";
import { renderGuestCommentsOnly, renderSalesDashboard } from "./sales-dashboard.js";

let viewState = { filter: "ALL" };
let homeEpoch = 0;

export function invalidateHome() {
  homeEpoch += 1;
  viewState = { filter: "ALL" };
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
    const hit = panelMemo.get(key);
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

function layoutPicker(ctx, redraw) {
  const wrap = el("div", "home-layout");
  const button = el("button", "secondary", "Home layout");
  button.type = "button";
  const panel = el("div", "home-layout-panel");
  panel.hidden = true;
  HOME_LAYOUTS.forEach((item) => {
    const choice = el("button", "home-layout-choice" + (item.id === ctx.layout ? " is-current" : ""));
    choice.type = "button";
    const title = el("strong", "", item.title);
    const blurb = el("span", "muted", item.blurb);
    choice.append(title, blurb);
    choice.addEventListener("click", () => {
      writeHomeLayout(ctx.storage, ctx.user.email, item.id);
      ctx.layout = item.id;
      redraw();
    });
    panel.appendChild(choice);
  });
  button.addEventListener("click", () => { panel.hidden = !panel.hidden; });
  wrap.append(button, panel);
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
  };
}

function linksCallout() {
  return actionCard("#/links", "links", "Links", "Forms and pages", "");
}

function todoRow(item, model, ctx) {
  const row = el("div", "home-row");
  const copy = el("div", "");
  copy.append(el("strong", "", item.title));
  const bits = [storeName(model, item.store), formatCalendarDay(item.due)].filter(Boolean).join(" · ");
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

function todayView(model, ctx) {
  const access = accessOf(model);
  const page = el("div", "home-today");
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
  if (tiles.childElementCount) page.appendChild(tiles);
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
  if (!access.audits) page.appendChild(linksCallout());
  return page;
}

function actionCard(href, nav, title, detail, className) {
  const card = el("a", "home-action " + (className || ""));
  card.href = href;
  if (nav) card.dataset.nav = nav;
  card.append(el("strong", "", title), el("span", "muted", detail));
  return card;
}

function launcherView(model, ctx) {
  const access = accessOf(model);
  const page = el("div", "home-launcher");
  const grid = el("div", "home-actions");
  if (access.logs) {
    const waiting = (model.counts.logsOverdue || 0) + (model.counts.logsDue || 0);
    grid.appendChild(actionCard("#/logs", "logs", "Checklists", waiting ? waiting + " still open" : "Today's logs", waiting ? "accent" : ""));
  }
  if (access.audits) grid.appendChild(actionCard("#/audits", "templates", "Start Audit", model.counts.dueToday + " due today", "accent"));
  if (access.certs) grid.appendChild(actionCard("#/certifications", "certs", "Certify Employee", model.recentCerts.length + " on file", ""));
  if (access.todos) grid.appendChild(actionCard(access.pastdue ? "#/reports" : "#/my-todos", access.pastdue ? "pastdue" : "mytodos", access.pastdue ? "Reports" : "Past Due", model.counts.pastDue ? "Oldest needs attention" : "None right now", model.counts.pastDue ? "warn" : ""));
  grid.appendChild(actionCard("#/links", "links", "Links", "Forms and pages", ""));
  if (access.people && !model.isAdmin) grid.appendChild(actionCard("#/users", "users", "People", "Store access", ""));
  if (access.builder) grid.appendChild(actionCard("#/builder", "builder", "Templates", "Admin", "admin"));
  page.appendChild(grid);
  if (access.todos || access.certs || access.audits) {
    const split = el("div", "home-split");
    if (access.todos || access.audits) {
      const next = el("section", "home-panel");
      next.appendChild(section("Up next today"));
      const upcoming = filterByStore(model.upNext, viewState.filter);
      if (!upcoming.length) next.appendChild(empty("Nothing else is scheduled."));
      upcoming.forEach((item) => next.appendChild(todoRow(item, model, ctx)));
      split.appendChild(next);
    }
    if (access.certs || access.audits) {
      const activity = el("section", "home-panel");
      activity.appendChild(section("Recent activity"));
      const acts = filterByStore(model.activity, viewState.filter);
      if (!acts.length) activity.appendChild(empty("No recent activity yet."));
      acts.forEach((item) => {
        const row = el("div", "home-activity");
        row.append(el("strong", "", item.title), el("p", "muted", item.detail));
        activity.appendChild(row);
      });
      split.appendChild(activity);
    }
    page.appendChild(split);
  }
  return page;
}

function feedView(model, ctx) {
  const access = accessOf(model);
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
    if (weekInserted || !access.todos) return;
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

function weekTodosPanel(model, ctx) {
  const week = el("section", "home-panel");
  week.appendChild(section("This Week's To-Do's"));
  const lines = model.weekLines || [];
  if (!lines.length) week.appendChild(empty("Nothing due this week."));
  lines.forEach((line) => {
    week.appendChild(weekLineRow(line, ctx));
  });
  return week;
}

function scoreView(model, ctx) {
  const access = accessOf(model);
  const page = el("div", "home-score");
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
  page.appendChild(cards);
  const split = el("div", "home-split home-split-3");
  if (access.todos) split.appendChild(weekTodosPanel(model, ctx));
  if (access.certs) {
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
    split.appendChild(certs);
  }
  if (model.isAdmin) {
    const shortcuts = el("section", "home-panel");
    shortcuts.appendChild(section("Admin shortcuts"));
    const row = el("div", "home-shortcuts");
    if (access.builder) row.appendChild(actionCard("#/builder", "builder", "Templates", "Edit checklists", "admin"));
    if (access.people) row.appendChild(actionCard("#/users", "users", "Users", "People and passwords", "admin"));
    if (access.pastdue) row.appendChild(actionCard("#/reports", "pastdue", "Reports", "Open tasks", "admin"));
    if (row.childElementCount) {
      shortcuts.appendChild(row);
      split.appendChild(shortcuts);
    }
  } else if (access.people) {
    const shortcuts = el("section", "home-panel");
    shortcuts.appendChild(section("Shortcuts"));
    shortcuts.appendChild(actionCard("#/users", "users", "People", "Store access", ""));
    split.appendChild(shortcuts);
  }
  if (!access.audits && !access.todos && !access.certs) split.appendChild(linksCallout());
  if (split.childElementCount) page.appendChild(split);
  return page;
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
  const action = kind === "sales" ? "getSalesDashboard" : "getGuestComments";
  host.id = kind === "sales" ? "homeSalesDashboard" : "homeGuestComments";
  page.appendChild(host);
  const given = kind === "sales" ? pageCtx.salesData : pageCtx.guestCommentsData;
  const options = {
    api: pageCtx.memoPanels ? memoPanelApi(pageCtx, action) : pageCtx.api,
    activeStore,
    data: given || null,
  };
  if (!options.data && pageCtx.memoPanels) {
    const hit = panelMemo.get(panelMemoKey(pageCtx, action));
    if (hit && hit.settled) options.data = hit.data;
  }
  if (kind === "sales") renderSalesDashboard(host, options);
  else renderGuestCommentsOnly(host, options);
  if (pageCtx.keepTopPanel) pageCtx.keepTopPanel = { node: host, kind, activeStore };
}

export function paintHome(root, model, ctx) {
  const pageCtx = ctx || {};
  viewState.filter = settleHomeStore(pageCtx.storage, pageCtx.user && pageCtx.user.email, model.stores);
  const redraw = () => paintHome(root, model, pageCtx);
  root.innerHTML = "";
  clearNode(root);
  const page = el("div", "home");
  const top = head(model, pageCtx, redraw);
  const picker = storeSelect(model, pageCtx, redraw);
  if (picker && pageCtx.layout !== "scorecard") top.appendChild(picker);
  page.appendChild(top);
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
  else page.appendChild(todayView(model, pageCtx));
  root.appendChild(page);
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
  });
}

export async function renderHome(root, ctx) {
  if (!root) return;
  const epoch = ++homeEpoch;
  // A new Home visit fetches the top panel fresh; redraws within this visit reuse it.
  panelMemo.clear();
  writePanelScope(ctx);
  const layout = readHomeLayout(ctx.storage, ctx.user, ctx.stores);
  const pageCtx = {
    user: ctx.user,
    stores: ctx.stores,
    storage: ctx.storage,
    layout,
    resume: ctx.resume,
    startAudit: ctx.startAudit,
    canCerts: ctx.canCerts,
    canSales: ctx.canSales,
    api: ctx.api,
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
