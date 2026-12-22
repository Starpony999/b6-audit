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
import { createLinkMark, homeQuickLinks, payrollBrand } from "./links.js";
import { filterToStores } from "./profile.js";
import { mineTodos } from "./todos.js";

let viewState = { filter: "ALL" };
let homeEpoch = 0;

export function invalidateHome() {
  homeEpoch += 1;
  viewState = { filter: "ALL" };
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
    schedules: !!(model && model.canCerts),
    issues: true,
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

function quickLinks(user, stores) {
  if (!user) return null;
  const items = homeQuickLinks(user, stores);
  if (!items.length) return null;
  const brand = payrollBrand(user, stores);
  const nav = el("nav", "home-apps");
  nav.setAttribute("aria-label", "Apps");
  items.forEach((item) => {
    const link = el("a", "home-app");
    link.setAttribute("href", item.href);
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener");
    link.append(createLinkMark(document, item.label, item.href, brand), el("span", "home-app-label", item.label));
    nav.appendChild(link);
  });
  return nav;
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

function certCard(item) {
  const card = el("a", "home-cert");
  card.href = "#/certifications/session/" + encodeURIComponent(item.id) + "/results";
  const mark = el("span", "home-initials " + storeBrand(item.store), (item.name || "?").slice(0, 1).toUpperCase());
  const copy = el("span", "");
  copy.append(el("strong", "", item.name || "Employee"));
  copy.append(el("small", "muted", item.cert));
  card.append(mark, copy);
  return card;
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
  const split = el("div", "home-split");
  if (access.logs) split.appendChild(checklistPanel(model));
  if (access.audits) {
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
    split.appendChild(main);
  }
  const side = el("div", "");
  if (access.todos) {
    const past = el("section", "home-panel");
    past.appendChild(section("Past due", model.access && model.access.pastdue ? seeAll("#/past-due", "pastdue", "View all") : seeAll("#/my-todos", "mytodos", "View all")));
    const pastItems = filterByStore(model.pastDue, viewState.filter);
    if (!pastItems.length) past.appendChild(empty("Nothing is past due."));
    pastItems.slice(0, 6).forEach((item) => past.appendChild(todoRow(item, model, ctx)));
    side.appendChild(past);
  }
  if (access.certs) {
    const certs = el("section", "home-panel");
    certs.appendChild(section("Recent certifications", seeAll("#/certifications", "certs", "All")));
    if (!model.recentCerts.length) certs.appendChild(empty("No certifications yet."));
    else {
      const row = el("div", "home-certs");
      filterByStore(model.recentCerts, viewState.filter).slice(0, 6).forEach((item) => row.appendChild(certCard(item)));
      if (!row.childElementCount) row.appendChild(empty("No certifications for this store."));
      certs.appendChild(row);
    }
    side.appendChild(certs);
  }
  if (side.childElementCount) split.appendChild(side);
  if (split.childElementCount) page.appendChild(split);
  if (!access.audits) page.appendChild(linksCallout());
  return page;
}

function reportButton() {
  const link = el("a", "button home-report", "Report a problem");
  link.href = "#/report";
  link.dataset.nav = "report";
  return link;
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
  if (access.todos) grid.appendChild(actionCard(access.pastdue ? "#/past-due" : "#/my-todos", access.pastdue ? "pastdue" : "mytodos", access.pastdue ? "Reports" : "Past Due", model.counts.pastDue ? "Oldest needs attention" : "None right now", model.counts.pastDue ? "warn" : ""));
  grid.appendChild(actionCard("#/links", "links", "Links", "Forms and pages", ""));
  if (access.schedules) grid.appendChild(actionCard("#/schedules", "schedules", "Schedules", "Repeating work", ""));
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
  const items = filterByStore(model.feed, viewState.filter);
  const summary = el("div", "home-banner" + (model.counts.pastDue ? " hot" : ""));
  const pastCount = filterByStore(model.pastDue, viewState.filter).length;
  if (access.todos) summary.append(el("strong", "", pastCount ? pastCount + " past due" : "Nothing past due"));
  const list = el("div", "home-feed-list");
  if (!items.length) list.appendChild(empty("Nothing in this feed yet."));
  let lastKind = "";
  items.slice(0, 40).forEach((item) => {
    if (item.kind !== lastKind) {
      lastKind = item.kind;
      const labels = { issue: "Issues", past: "Past due", today: "Due today", log: "Checklists", retake: "Needs retake", upcoming: "Upcoming", done: "Completed" };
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
    } else if (item.action === "issue" && item.id) {
      const link = el("a", "button", "Open");
      link.href = "#/issues/" + encodeURIComponent(item.id);
      row.appendChild(link);
    } else if (item.action === "audit" && item.templateId && ctx.startAudit) {
      const button = el("button", "", "Start");
      button.type = "button";
      button.addEventListener("click", () => ctx.startAudit(item.templateId, item.store));
      row.appendChild(button);
    }
    list.appendChild(row);
  });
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

function scoreView(model) {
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
  if (access.todos) {
    const week = el("section", "home-panel");
    week.appendChild(section("This week"));
    if (!model.weekLines.length) week.appendChild(empty("Nothing due this week."));
    model.weekLines.forEach((line) => {
      const row = el("p", "week-line " + line.state, line.title);
      week.appendChild(row);
    });
    split.appendChild(week);
  }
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
    if (access.pastdue) row.appendChild(actionCard("#/past-due", "pastdue", "Reports", "Open tasks", "admin"));
    if (access.schedules) row.appendChild(actionCard("#/schedules", "schedules", "Schedules", "Repeating work", "admin"));
    if (row.childElementCount) {
      shortcuts.appendChild(row);
      split.appendChild(shortcuts);
    }
  } else if (access.schedules || access.people) {
    const shortcuts = el("section", "home-panel");
    shortcuts.appendChild(section(access.people ? "Shortcuts" : "Schedules"));
    if (access.people) shortcuts.appendChild(actionCard("#/users", "users", "People", "Store access", ""));
    if (access.schedules) shortcuts.appendChild(actionCard("#/schedules", "schedules", "Schedules", "Repeating tasks and audits", ""));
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

export function paintHome(root, model, ctx) {
  const pageCtx = ctx || {};
  viewState.filter = settleHomeStore(pageCtx.storage, pageCtx.user && pageCtx.user.email, model.stores);
  const redraw = () => paintHome(root, model, pageCtx);
  root.innerHTML = "";
  const page = el("div", "home");
  const top = head(model, pageCtx, redraw);
  const picker = storeSelect(model, pageCtx, redraw);
  if (picker && pageCtx.layout !== "scorecard") top.appendChild(picker);
  page.appendChild(top);
  const apps = quickLinks(pageCtx.user, pageCtx.stores || model.stores);
  if (apps) page.appendChild(apps);
  if (accessOf(model).issues) page.appendChild(reportButton());
  if (pageCtx.layout === "launcher") page.appendChild(launcherView(model, pageCtx));
  else if (pageCtx.layout === "feed") {
    const feed = feedView(model, pageCtx);
    feed.addEventListener("homefilter", redraw);
    page.appendChild(feed);
  } else if (pageCtx.layout === "scorecard") page.appendChild(scoreView(model));
  else page.appendChild(todayView(model, pageCtx));
  root.appendChild(page);
}

async function loadHomeBundle(ctx) {
  if (ctx.bundle) return ctx.bundle;
  try {
    const packed = await ctx.api("getHome");
    if (packed && packed.home) {
      const home = packed.home;
      if (!Array.isArray(home.issues) && ctx.canIssues !== false) {
        try {
          const listed = await ctx.api("listIssues");
          home.issues = (listed && listed.issues) || [];
        } catch (err) {
          home.issues = [];
        }
      }
      return home;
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
  if (ctx.canIssues !== false) {
    order.push("issues");
    jobs.push(ctx.api("listIssues"));
  }
  const results = await Promise.all(jobs.map((job) => job.catch(() => null)));
  const bundle = { paused: [], todos: [], sessions: [], logs: [], pastDue: null, issues: [] };
  order.forEach((key, index) => {
    const data = results[index];
    if (key === "paused") bundle.paused = (data && data.paused) || [];
    if (key === "todos") bundle.todos = (data && data.todos) || [];
    if (key === "certs") bundle.sessions = (data && data.sessions) || [];
    if (key === "past") bundle.pastDue = data;
    if (key === "logs") bundle.logs = (data && data.items) || [];
    if (key === "issues") bundle.issues = (data && data.issues) || [];
  });
  return bundle;
}

export async function renderHome(root, ctx) {
  if (!root) return;
  const epoch = ++homeEpoch;
  root.innerHTML = "<p class=\"muted\">Loading home…</p>";
  const layout = readHomeLayout(ctx.storage, ctx.user, ctx.stores);
  let paused = [];
  let todos = [];
  let certs = [];
  let pastDueReport = null;
  let logs = [];
  let issues = [];
  try {
    const bundle = await loadHomeBundle(ctx);
    if (epoch !== homeEpoch) return;
    paused = bundle.paused || [];
    todos = mineTodos(bundle.todos || [], ctx.user && ctx.user.email);
    certs = bundle.sessions || [];
    pastDueReport = bundle.pastDue || null;
    logs = bundle.logs || [];
    issues = bundle.issues || [];
    if (ctx.narrow) {
      paused = filterToStores(paused, ctx.stores);
      todos = filterToStores(todos, ctx.stores);
      certs = filterToStores(certs, ctx.stores);
      logs = filterToStores(logs, ctx.stores);
      issues = filterToStores(issues, ctx.stores);
      if (pastDueReport) {
        pastDueReport = Object.assign({}, pastDueReport, {
          items: filterToStores(pastDueReport.items || [], ctx.stores),
        });
      }
    }
  } catch (err) {
    if (epoch !== homeEpoch) return;
    root.innerHTML = "<p class=\"error\">" + escapeHtml(err.message) + "</p>";
    return;
  }
  if (epoch !== homeEpoch) return;
  const model = buildHomeModel({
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
    canSchedules: ctx.canSchedules,
    canIssues: ctx.canIssues,
    canLogs: ctx.canLogs,
    logs,
    issues,
    scopeLabel: ctx.scopeLabel || "",
    canManageUsers: ctx.canManageUsers,
  });
  paintHome(root, model, {
    user: ctx.user,
    stores: ctx.stores,
    storage: ctx.storage,
    layout,
    resume: ctx.resume,
    startAudit: ctx.startAudit,
    canCerts: ctx.canCerts,
    onStore: ctx.onStore,
  });
}
