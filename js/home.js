import { escapeHtml } from "./audit-ui.js";
import { createHomeInstallButton } from "./install.js";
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

let viewState = { filter: "ALL" };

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
  const fun = el("a", "home-see", "Fun Zone");
  fun.href = "https://starpony999.github.io/funzone-inventory/";
  fun.target = "_blank";
  fun.rel = "noopener";
  tools.append(fun, layoutPicker(ctx, redraw));
  const install = createHomeInstallButton(document);
  if (install) tools.appendChild(install);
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

function todoRow(item, model) {
  const row = el("div", "home-row");
  const copy = el("div", "");
  copy.append(el("strong", "", item.title));
  const bits = [storeName(model, item.store), item.due].filter(Boolean).join(" · ");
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

function todayView(model, ctx) {
  const page = el("div", "home-today");
  const tiles = el("div", "home-tiles");
  tiles.append(
    tile(model.counts.dueToday, "Due Today", false),
    tile(model.counts.pastDue, "Past Due", model.counts.pastDue > 0),
    tile(model.counts.doneThisWeek, "Passed this week", false),
    tile(model.counts.certsThisWeek, "Certifications this week", false),
  );
  page.appendChild(tiles);
  const split = el("div", "home-split");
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
  const side = el("div", "");
  const past = el("section", "home-panel");
  past.appendChild(section("Past due", model.isAdmin ? seeAll("#/past-due", "pastdue", "View all") : seeAll("#/my-todos", "mytodos", "View all")));
  const pastItems = filterByStore(model.pastDue, viewState.filter);
  if (!pastItems.length) past.appendChild(empty("Nothing is past due."));
  pastItems.slice(0, 6).forEach((item) => past.appendChild(todoRow(item, model, ctx)));
  const certs = el("section", "home-panel");
  certs.appendChild(section("Recent certifications", ctx.canCerts ? seeAll("#/certifications", "certs", "All") : null));
  if (!ctx.canCerts) certs.appendChild(empty("Certifications are for managers and above."));
  else if (!model.recentCerts.length) certs.appendChild(empty("No certifications yet."));
  else {
    const row = el("div", "home-certs");
    filterByStore(model.recentCerts, viewState.filter).slice(0, 6).forEach((item) => row.appendChild(certCard(item)));
    if (!row.childElementCount) row.appendChild(empty("No certifications for this store."));
    certs.appendChild(row);
  }
  side.append(past, certs);
  split.append(main, side);
  page.appendChild(split);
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
  const page = el("div", "home-launcher");
  const grid = el("div", "home-actions");
  grid.appendChild(actionCard("#/audits", "templates", "Start Audit", model.counts.dueToday + " due today", "accent"));
  if (ctx.canCerts) grid.appendChild(actionCard("#/certifications", "certs", "Certify Employee", model.recentCerts.length + " on file", ""));
  grid.appendChild(actionCard(model.isAdmin ? "#/past-due" : "#/my-todos", model.isAdmin ? "pastdue" : "mytodos", "Past Due", model.counts.pastDue ? "Oldest needs attention" : "None right now", model.counts.pastDue ? "warn" : ""));
  grid.appendChild(actionCard("#/links", "links", "Links", "Forms and pages", ""));
  if (ctx.canCerts) grid.appendChild(actionCard("#/schedules", "schedules", "Schedules", "Repeating work", ""));
  if (model.canManageUsers && !model.isAdmin) grid.appendChild(actionCard("#/users", "users", "People", "Store access", ""));
  if (model.isAdmin) grid.appendChild(actionCard("#/builder", "builder", "Templates", "Admin", "admin"));
  page.appendChild(grid);
  const split = el("div", "home-split");
  const next = el("section", "home-panel");
  next.appendChild(section("Up next today"));
  const upcoming = filterByStore(model.upNext, viewState.filter);
  if (!upcoming.length) next.appendChild(empty("Nothing else is scheduled."));
  upcoming.forEach((item) => next.appendChild(todoRow(item, model, ctx)));
  const activity = el("section", "home-panel");
  activity.appendChild(section("Recent activity"));
  const acts = filterByStore(model.activity, viewState.filter);
  if (!acts.length) activity.appendChild(empty("No recent activity yet."));
  acts.forEach((item) => {
    const row = el("div", "home-activity");
    row.append(el("strong", "", item.title), el("p", "muted", item.detail));
    activity.appendChild(row);
  });
  split.append(next, activity);
  page.appendChild(split);
  return page;
}

function feedView(model, ctx) {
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
  summary.append(el("strong", "", pastCount ? pastCount + " past due" : "Nothing past due"));
  const list = el("div", "home-feed-list");
  if (!items.length) list.appendChild(empty("Nothing in this feed yet."));
  let lastKind = "";
  items.slice(0, 40).forEach((item) => {
    if (item.kind !== lastKind) {
      lastKind = item.kind;
      const labels = { past: "Past due", today: "Due today", retake: "Needs retake", upcoming: "Upcoming", done: "Completed" };
      list.appendChild(el("h2", "", labels[item.kind] || "Updates"));
    }
    const row = el("div", "home-row");
    row.appendChild(badge(item.store));
    const copy = el("div", "");
    copy.append(el("strong", "", item.title), el("p", "muted", item.detail));
    row.appendChild(copy);
    if (item.action === "audit" && item.templateId && ctx.startAudit) {
      const button = el("button", "", "Start");
      button.type = "button";
      button.addEventListener("click", () => ctx.startAudit(item.templateId, item.store));
      row.appendChild(button);
    }
    list.appendChild(row);
  });
  page.append(chips, summary, list);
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
  const page = el("div", "home-score");
  const cards = el("div", "score-cards");
  if (!model.scorecards.length) cards.appendChild(empty("No stores are assigned to this account."));
  model.scorecards.forEach((store) => {
    const card = el("article", "score-card " + store.brand);
    card.append(el("strong", "", store.code), el("p", "", store.label));
    const stats = el("div", "score-stats");
    stats.appendChild(ring(store.lastScore, store.brand));
    const note = el("p", "", store.lastScore == null ? "No certification yet" : "Last cert " + store.lastScore + "%");
    stats.appendChild(note);
    card.appendChild(stats);
    card.appendChild(el("span", "score-pill", store.pastDue + " past due"));
    cards.appendChild(card);
  });
  page.appendChild(cards);
  const split = el("div", "home-split home-split-3");
  const week = el("section", "home-panel");
  week.appendChild(section("This week"));
  if (!model.weekLines.length) week.appendChild(empty("Nothing due this week."));
  model.weekLines.forEach((line) => {
    const row = el("p", "week-line " + line.state, line.title);
    week.appendChild(row);
  });
  const certs = el("section", "home-panel");
  certs.appendChild(section("Certifications"));
  if (!model.canCerts) certs.appendChild(empty("Certifications are for managers and above."));
  else if (!model.certBars.length) certs.appendChild(empty("No certifications yet."));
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
  split.append(week, certs);
  if (model.isAdmin) {
    const shortcuts = el("section", "home-panel");
    shortcuts.appendChild(section("Admin shortcuts"));
    const row = el("div", "home-shortcuts");
    row.append(
      actionCard("#/builder", "builder", "Templates", "Edit checklists", "admin"),
      actionCard("#/users", "users", "Users", "People and passwords", "admin"),
      actionCard("#/past-due", "pastdue", "Past due", "Open tasks", "admin"),
      actionCard("#/schedules", "schedules", "Schedules", "Repeating work", "admin"),
    );
    shortcuts.appendChild(row);
    split.appendChild(shortcuts);
  } else if (model.canCerts || model.canManageUsers) {
    const shortcuts = el("section", "home-panel");
    shortcuts.appendChild(section(model.canManageUsers ? "Shortcuts" : "Schedules"));
    if (model.canManageUsers) shortcuts.appendChild(actionCard("#/users", "users", "People", "Store access", ""));
    if (model.canCerts) shortcuts.appendChild(actionCard("#/schedules", "schedules", "Schedules", "Repeating tasks and audits", ""));
    split.appendChild(shortcuts);
  }
  page.appendChild(split);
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
  page.appendChild(reportButton());
  if (pageCtx.layout === "launcher") page.appendChild(launcherView(model, pageCtx));
  else if (pageCtx.layout === "feed") {
    const feed = feedView(model, pageCtx);
    feed.addEventListener("homefilter", redraw);
    page.appendChild(feed);
  } else if (pageCtx.layout === "scorecard") page.appendChild(scoreView(model));
  else page.appendChild(todayView(model, pageCtx));
  root.appendChild(page);
}

export async function renderHome(root, ctx) {
  if (!root) return;
  root.innerHTML = "<p class=\"muted\">Loading home…</p>";
  const layout = readHomeLayout(ctx.storage, ctx.user, ctx.stores);
  let paused = [];
  let todos = [];
  let certs = [];
  let pastDueReport = null;
  try {
    const jobs = [
      ctx.api("listPausedAudits", {}),
      ctx.api("listMyTodos"),
    ];
    if (ctx.canCerts) jobs.push(ctx.api("listCertHome"));
    if (ctx.isAdmin) jobs.push(ctx.api("getPastDueReport"));
    const results = await Promise.all(jobs.map((job) => job.catch(() => null)));
    paused = (results[0] && results[0].paused) || [];
    todos = (results[1] && results[1].todos) || [];
    let index = 2;
    if (ctx.canCerts) {
      certs = (results[index] && results[index].sessions) || [];
      index += 1;
    }
    if (ctx.isAdmin) pastDueReport = results[index];
    if (ctx.narrow) {
      paused = filterToStores(paused, ctx.stores);
      todos = filterToStores(todos, ctx.stores);
      certs = filterToStores(certs, ctx.stores);
      if (pastDueReport) {
        pastDueReport = Object.assign({}, pastDueReport, {
          items: filterToStores(pastDueReport.items || [], ctx.stores),
        });
      }
    }
  } catch (err) {
    root.innerHTML = "<p class=\"error\">" + escapeHtml(err.message) + "</p>";
    return;
  }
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
    scopeLabel: ctx.scopeLabel || "",
    canManageUsers: ctx.canManageUsers,
  });
  paintHome(root, model, {
    user: ctx.user,
    storage: ctx.storage,
    layout,
    resume: ctx.resume,
    startAudit: ctx.startAudit,
    canCerts: ctx.canCerts,
    onStore: ctx.onStore,
  });
}
