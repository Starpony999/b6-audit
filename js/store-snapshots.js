// Store Snapshot: the weekly GM form and the Admin Results overview.

import { snapshotStoresFor, snapshotResultStoresFor } from "./roles.js";
import * as S from "./store-snapshots-logic.js";

let view = null;
let drafts = { owner: "", byStore: {} };

const STORE_COLORS = { WPR: "#5b3f86", CPR: "#c2410c", WZ: "#0f766e", SPZ: "#1d4ed8", "": "#6b7280" };

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function button(doc, className, text, onClick) {
  const node = el(doc, "button", className, text);
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

function ownerOf(user) {
  return user ? String(user.userId || user.email || "") : "";
}

function handleError(v, err) {
  if (v.ctx.onAuthError) v.ctx.onAuthError(err);
  return (err && err.message) || "Something went wrong. Try again.";
}

export function resetSnapshotsPage() {
  view = null;
  drafts = { owner: "", byStore: {} };
  if (typeof document !== "undefined") {
    const root = document.getElementById("snapshotsRoot");
    if (root) root.textContent = "";
  }
}

export function renderSnapshotsPage(root, route, ctx) {
  if (!root) return Promise.resolve();
  const doc = root.ownerDocument || document;
  const user = ctx.user;
  const owner = ownerOf(user);
  if (drafts.owner !== owner) drafts = { owner, byStore: {} };
  const tabs = S.snapshotTabs(user);
  const wanted = route && route.tab;
  const tab = tabs.indexOf(wanted) !== -1 ? wanted : S.defaultSnapshotTab(user);
  const stores = snapshotStoresFor(user);
  const resultStores = snapshotResultStoresFor(user);
  const v = {
    root, doc, ctx, tabs, tab, stores, resultStores,
    readOnly: !!ctx.viewingAs,
    store: stores.length === 1 ? stores[0] : "",
    form: null, results: null, seq: 0,
    week: "", filter: "all",
  };
  view = v;
  root.textContent = "";
  v.page = el(doc, "div", "ss-page");
  root.appendChild(v.page);
  if (!tabs.length) {
    v.page.appendChild(el(doc, "p", "muted", "Store Snapshot is for Senior Management."));
    return Promise.resolve();
  }
  v.page.appendChild(el(doc, "h1", "ss-title", "Store Snapshot"));
  if (tabs.length > 1) {
    v.tabBar = el(doc, "div", "ss-tabs");
    v.tabBar.setAttribute("role", "tablist");
    v.page.appendChild(v.tabBar);
  }
  v.body = el(doc, "div", "ss-body");
  v.page.appendChild(v.body);
  return openTab(v, tab);
}

function paintTabs(v) {
  if (!v.tabBar) return;
  v.tabBar.textContent = "";
  [["submit", "Submit Snapshot"], ["results", "Admin Results"]].forEach(([id, label]) => {
    if (v.tabs.indexOf(id) === -1) return;
    const on = v.tab === id;
    const b = button(v.doc, "ss-tab" + (on ? " is-active" : ""), label, () => { if (v.tab !== id) openTab(v, id); });
    b.id = "ssTab-" + id;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", on ? "true" : "false");
    v.tabBar.appendChild(b);
  });
}

function openTab(v, tab) {
  v.tab = tab;
  v.page.setAttribute("data-tab", tab);
  paintTabs(v);
  if (tab === "results") return v.results ? (paintResults(v), Promise.resolve()) : loadResults(v);
  return v.form ? (paintForm(v), Promise.resolve()) : loadForm(v);
}

function loading(v, text) {
  v.body.textContent = "";
  v.body.appendChild(el(v.doc, "p", "muted", text));
}

function failure(v, err, retry) {
  const box = el(v.doc, "section", "card ss-card");
  box.appendChild(el(v.doc, "p", "ss-error", handleError(v, err)));
  box.appendChild(button(v.doc, "button", "Try again", retry));
  v.body.textContent = "";
  v.body.appendChild(box);
}

// --- Submit ---

async function loadForm(v) {
  const seq = ++v.seq;
  loading(v, "Loading the Store Snapshot form…");
  try {
    const data = await v.ctx.api("getSnapshotForm", {});
    if (view !== v || seq !== v.seq) return;
    v.form = data;
    if (Array.isArray(data.stores) && data.stores.length) v.stores = data.stores;
    if (v.stores.length === 1) v.store = v.stores[0];
    paintForm(v);
  } catch (err) {
    if (view !== v || seq !== v.seq) return;
    failure(v, err, () => loadForm(v));
  }
}

function today(v) {
  return (v.form && v.form.today) || (v.results && v.results.today) || S.chicagoToday();
}

function draftFor(v, store) {
  if (!drafts.byStore[store]) drafts.byStore[store] = { weekEnding: S.defaultWeekEnding(store, today(v)), scores: {}, answers: {} };
  return drafts.byStore[store];
}

function field(doc, labelText, control, help) {
  const wrap = el(doc, "div", "ss-field");
  const label = el(doc, "label", "ss-label", labelText);
  label.setAttribute("for", control.id);
  wrap.appendChild(label);
  if (help) wrap.appendChild(el(doc, "p", "muted ss-help", help));
  wrap.appendChild(control);
  return wrap;
}

function locked(doc, id, text) {
  const input = el(doc, "input", "ss-input ss-locked");
  input.type = "text";
  input.id = id;
  input.value = text;
  input.readOnly = true;
  input.setAttribute("readonly", "");
  return input;
}

function rubricCard(doc) {
  const card = el(doc, "details", "card ss-card ss-rubric");
  card.id = "ssRubric";
  const summary = el(doc, "summary", "ss-rubric-summary");
  summary.appendChild(el(doc, "strong", "", S.SNAPSHOT_RUBRIC.title));
  const chips = el(doc, "span", "ss-rubric-chips");
  S.SNAPSHOT_RUBRIC.sections.slice(0, 5).forEach((s) => chips.appendChild(el(doc, "span", "ss-chip", s.title)));
  summary.appendChild(chips);
  card.appendChild(summary);
  card.appendChild(el(doc, "p", "ss-pre", S.SNAPSHOT_RUBRIC.intro));
  const grid = el(doc, "div", "ss-rubric-grid");
  S.SNAPSHOT_RUBRIC.sections.forEach((s) => {
    const box = el(doc, "div", "ss-rubric-band");
    box.appendChild(el(doc, "h3", "", s.title));
    box.appendChild(el(doc, "p", "ss-pre", s.body));
    grid.appendChild(box);
  });
  card.appendChild(grid);
  return card;
}

function paintForm(v, done) {
  const { doc } = v;
  v.body.textContent = "";
  if (done) {
    const ok = el(doc, "section", "card ss-card ss-done");
    ok.id = "ssDone";
    ok.setAttribute("role", "status");
    ok.appendChild(el(doc, "h2", "ss-h2", "Your response has been recorded"));
    ok.appendChild(el(doc, "p", "", S.snapshotStoreLabel(done.store) + " · Week Ending " + S.formatDay(done.weekEnding)));
    ok.appendChild(button(doc, "button secondary", "Start another", () => paintForm(v)));
    v.body.appendChild(ok);
    return;
  }

  const form = el(doc, "form", "ss-form");
  form.id = "ssForm";
  form.noValidate = true;
  form.setAttribute("novalidate", "");
  v.body.appendChild(form);

  const who = el(doc, "section", "card ss-card");
  who.appendChild(el(doc, "h2", "ss-h2", "Store Management Snapshot"));
  const brand = S.brandForStore(v.store);
  if (brand) who.appendChild(el(doc, "p", "ss-intro", brand.intro));
  const row = el(doc, "div", "ss-who");
  const name = (v.store && v.form.sheetNames && v.form.sheetNames[v.store]) || v.form.name || (v.ctx.user && v.ctx.user.name) || "";
  row.appendChild(field(doc, "My Name", locked(doc, "ssName", name)));
  if (v.stores.length === 1) {
    row.appendChild(field(doc, "Store", locked(doc, "ssStore", v.store + " — " + S.snapshotStoreLabel(v.store))));
  } else {
    const pick = el(doc, "select", "ss-input");
    pick.id = "ssStore";
    const blank = el(doc, "option", "", "Choose a store");
    blank.value = "";
    pick.appendChild(blank);
    v.stores.forEach((code) => {
      const o = el(doc, "option", "", code + " — " + S.snapshotStoreLabel(code));
      o.value = code;
      pick.appendChild(o);
    });
    pick.value = v.store;
    pick.addEventListener("change", () => { v.store = pick.value; paintForm(v); });
    row.appendChild(field(doc, "Store", pick));
  }
  who.appendChild(row);
  form.appendChild(who);
  if (!brand) {
    who.appendChild(el(doc, "p", "muted", "Choose the store this snapshot is for."));
    return;
  }

  const unavailable = v.form.unavailable && v.form.unavailable[v.store];
  if (unavailable) who.appendChild(el(doc, "p", "ss-error", unavailable));

  const draft = draftFor(v, v.store);
  const week = el(doc, "input", "ss-input");
  week.type = "date";
  week.id = "ssWeek";
  week.value = draft.weekEnding;
  week.setAttribute("max", today(v));
  const weekField = field(doc, "Week Ending", week);
  weekField.appendChild(el(doc, "p", "muted ss-help", brand.weekHelp + " Due by " + brand.dueDayName + " night."));
  row.appendChild(weekField);

  const dupBox = el(doc, "div", "ss-warn");
  dupBox.id = "ssDuplicate";
  dupBox.setAttribute("role", "status");
  who.appendChild(dupBox);

  form.appendChild(rubricCard(doc));

  const ratings = el(doc, "section", "card ss-card");
  ratings.appendChild(el(doc, "h2", "ss-h2", "Let's Get Started!"));
  ratings.appendChild(el(doc, "p", "muted ss-help", brand.rateIntro));
  const progress = el(doc, "p", "ss-progress");
  progress.id = "ssProgress";
  ratings.appendChild(progress);
  const paintProgress = () => {
    const n = brand.ratings.filter((r) => draft.scores[r.id]).length;
    progress.textContent = n + " of " + brand.ratings.length + " areas rated";
  };
  paintProgress();
  brand.ratings.forEach((r) => {
    const set = el(doc, "fieldset", "ss-rating");
    set.setAttribute("data-rating", r.id);
    set.appendChild(el(doc, "legend", "ss-rating-title", r.label));
    const parts = r.description.split(/\n\nFood for thought: /);
    set.appendChild(el(doc, "p", "ss-pre ss-desc", parts[0]));
    if (parts[1]) set.appendChild(el(doc, "p", "ss-thought", "Food for thought: " + parts[1]));
    const scale = el(doc, "div", "ss-scale");
    for (let n = 1; n <= 10; n++) {
      const lab = el(doc, "label", "ss-score");
      const input = el(doc, "input");
      input.type = "radio";
      input.name = "ss-" + r.id;
      input.id = "ss-" + r.id + "-" + n;
      input.value = String(n);
      input.checked = draft.scores[r.id] === n;
      input.addEventListener("change", () => {
        draft.scores[r.id] = n;
        set.classList.remove("is-invalid");
        clearErrors();
        paintProgress();
      });
      lab.appendChild(input);
      lab.appendChild(el(doc, "span", "ss-score-face ss-" + S.scoreBand(n), String(n)));
      scale.appendChild(lab);
    }
    set.appendChild(scale);
    ratings.appendChild(set);
  });
  form.appendChild(ratings);

  const summary = el(doc, "section", "card ss-card");
  summary.appendChild(el(doc, "h2", "ss-h2", "Summary"));
  summary.appendChild(el(doc, "p", "muted ss-help", brand.summaryIntro));
  brand.questions.forEach((q) => {
    const area = el(doc, "textarea", "ss-input ss-textarea" + (q.multiline ? " is-long" : ""));
    area.id = "ss-" + q.id;
    area.rows = q.multiline ? 4 : 2;
    area.maxLength = S.SNAPSHOT_TEXT_LIMIT;
    area.value = draft.answers[q.id] || "";
    area.required = q.required;
    area.addEventListener("input", () => {
      draft.answers[q.id] = area.value;
      area.classList.remove("is-invalid");
      clearErrors();
    });
    const f = field(doc, q.title + (q.required ? "" : " (optional)"), area, q.prompt);
    summary.appendChild(f);
  });
  form.appendChild(summary);

  const foot = el(doc, "section", "card ss-card ss-foot");
  const errors = el(doc, "div", "ss-error");
  errors.id = "ssErrors";
  errors.setAttribute("role", "alert");
  foot.appendChild(errors);
  const confirmWrap = el(doc, "label", "ss-confirm");
  const confirm = el(doc, "input");
  confirm.type = "checkbox";
  confirm.id = "ssAllowDuplicate";
  confirmWrap.appendChild(confirm);
  confirmWrap.appendChild(el(doc, "span", "", "Submit another snapshot for this store and week anyway"));
  foot.appendChild(confirmWrap);
  const submit = el(doc, "button", "button", "Submit Snapshot");
  submit.type = "submit";
  submit.id = "ssSubmit";
  if (v.readOnly || unavailable) submit.disabled = true;
  foot.appendChild(submit);
  if (v.readOnly) foot.appendChild(el(doc, "p", "muted ss-help", "View as is read-only."));
  form.appendChild(foot);

  const paintDup = (force) => {
    const found = S.existingFor(v.form.existing, v.store, draft.weekEnding);
    const on = !!found || !!force;
    dupBox.hidden = !on;
    confirmWrap.hidden = !on;
    if (!on) confirm.checked = false;
    dupBox.textContent = found
      ? v.store + " already has a snapshot for this week, submitted by " + found.name + (found.submittedAt ? " on " + S.formatSubmitted(found.submittedAt) : "") + "."
      : force ? v.store + " already has a snapshot for this week." : "";
  };
  paintDup();
  week.addEventListener("change", () => {
    draft.weekEnding = week.value;
    confirm.checked = false;
    week.classList.remove("is-invalid");
    clearErrors();
    paintDup();
  });

  function clearErrors() { errors.textContent = ""; }
  let busy = false;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || v.readOnly || unavailable) return;
    form.querySelectorAll(".is-invalid").forEach((n) => n.classList.remove("is-invalid"));
    const problems = S.validateSnapshot(v.store, draft, today(v));
    if (problems.length) {
      errors.textContent = problems.length === 1 ? problems[0].message : problems.length + " things still need an answer. " + problems[0].message;
      let first = null;
      problems.forEach((p) => {
        const node = p.field === "weekEnding" ? week : form.querySelector('[data-rating="' + p.field + '"]') || form.querySelector("#ss-" + p.field);
        if (node) { node.classList.add("is-invalid"); if (!first) first = node; }
      });
      if (first && first.scrollIntoView) first.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    if (!confirmWrap.hidden && !confirm.checked) {
      errors.textContent = "This store already has a snapshot for that week. Check the box below to submit another.";
      return;
    }
    busy = true;
    submit.disabled = true;
    submit.textContent = "Submitting…";
    errors.textContent = "";
    const store = v.store;
    try {
      const res = await v.ctx.api("submitSnapshot", S.snapshotPayload(store, draft, !confirmWrap.hidden && confirm.checked));
      delete drafts.byStore[store];
      if (view !== v) return;
      v.form.existing = (v.form.existing || []).concat([{ store, weekEnding: res.weekEnding, submittedAt: res.submittedAt, name: res.name }]);
      v.results = null;
      if (v.tab === "submit") paintForm(v, res);
    } catch (err) {
      busy = false;
      submit.disabled = false;
      submit.textContent = "Submit Snapshot";
      if (err && err.code === "snapshot-duplicate") paintDup(true);
      errors.textContent = handleError(v, err);
    }
  });
}

// --- Results ---

async function loadResults(v) {
  const seq = ++v.seq;
  loading(v, "Loading Store Snapshot results…");
  try {
    const data = await v.ctx.api("getSnapshotResults", {});
    if (view !== v || seq !== v.seq) return;
    v.results = data;
    if (Array.isArray(data.stores)) v.resultStores = data.stores;
    if (!v.week) v.week = S.latestResultsWeek(data.responses, data.today || S.chicagoToday());
    paintResults(v);
  } catch (err) {
    if (view !== v || seq !== v.seq) return;
    failure(v, err, () => loadResults(v));
  }
}

function rowTitle(r) {
  return (r.store || "Unassigned") + " · " + r.name;
}

function swatch(doc, store) {
  const s = el(doc, "span", "ss-swatch");
  s.style.background = STORE_COLORS[store || ""] || STORE_COLORS[""];
  return s;
}

function paintResults(v) {
  const { doc } = v;
  const data = v.results;
  const responses = data.responses || [];
  const now = data.today || S.chicagoToday();
  const allowed = v.resultStores;
  const stores = S.filterStores(v.filter, allowed);
  v.body.textContent = "";

  const bar = el(doc, "section", "card ss-card ss-controls");
  const weekWrap = el(doc, "div", "ss-control");
  const weekLabel = el(doc, "label", "ss-label", "Week Ending");
  weekLabel.setAttribute("for", "ssResultWeek");
  weekWrap.appendChild(weekLabel);
  const steps = el(doc, "div", "ss-steps");
  const prev = button(doc, "button secondary ss-step", "‹ Prev", () => { v.week = S.shiftDate(v.week, -7); paintResults(v); });
  prev.id = "ssPrevWeek";
  prev.setAttribute("aria-label", "Previous week");
  const weekSel = el(doc, "select", "ss-input ss-week-select");
  weekSel.id = "ssResultWeek";
  S.weekChoices(responses, now, v.week).forEach((k) => {
    const o = el(doc, "option", "", S.resultsWeekLabel(k, stores));
    o.value = k;
    weekSel.appendChild(o);
  });
  weekSel.value = v.week;
  weekSel.addEventListener("change", () => { v.week = weekSel.value; paintResults(v); });
  const next = button(doc, "button secondary ss-step", "Next ›", () => { v.week = S.shiftDate(v.week, 7); paintResults(v); });
  next.id = "ssNextWeek";
  next.setAttribute("aria-label", "Next week");
  next.disabled = S.shiftDate(v.week, 6) > now;
  steps.appendChild(prev);
  steps.appendChild(weekSel);
  steps.appendChild(next);
  weekWrap.appendChild(steps);
  bar.appendChild(weekWrap);

  const filter = el(doc, "select", "ss-input");
  filter.id = "ssFilter";
  S.filterOptions(allowed).forEach((f) => {
    const o = el(doc, "option", "", f.label);
    o.value = f.id;
    filter.appendChild(o);
  });
  filter.value = v.filter;
  filter.addEventListener("change", () => { v.filter = filter.value; paintResults(v); });
  const filterWrap = field(doc, "Show store", filter);
  filterWrap.className = "ss-control";
  bar.appendChild(filterWrap);
  const reload = button(doc, "button secondary ss-reload", "Refresh", () => loadResults(v));
  reload.id = "ssReload";
  bar.appendChild(reload);
  v.body.appendChild(bar);

  const missingSheets = Object.keys(data.unavailable || {});
  const seenMsg = {};
  missingSheets.forEach((code) => {
    const msg = data.unavailable[code];
    if (seenMsg[msg]) return;
    seenMsg[msg] = true;
    v.body.appendChild(el(doc, "p", "ss-error", msg));
  });

  const strip = el(doc, "section", "ss-status");
  strip.id = "ssStatus";
  strip.setAttribute("aria-label", "Submission status");
  allowed.forEach((code) => {
    const st = S.submissionStatus(code, v.week, responses, now);
    const offline = data.unavailable && data.unavailable[code];
    const status = offline ? "pending" : st.status;
    const item = el(doc, "div", "ss-status-item is-" + status);
    item.setAttribute("data-store", code);
    item.setAttribute("data-status", status);
    const top = el(doc, "div", "ss-status-top");
    top.appendChild(el(doc, "strong", "", code));
    top.appendChild(el(doc, "span", "ss-badge is-" + status, offline ? "Not connected" : st.label));
    item.appendChild(top);
    item.appendChild(el(doc, "span", "ss-status-sub", S.snapshotStoreLabel(code)));
    let detail;
    if (offline) detail = "Sheet unavailable";
    else if (st.response) detail = st.response.name + " · " + S.formatSubmitted(st.submittedAt) + (st.count > 1 ? " · " + st.count + " submissions" : "");
    else detail = "Due " + S.formatDay(st.due) + " night";
    item.appendChild(el(doc, "span", "ss-status-detail", detail));
    strip.appendChild(item);
  });
  v.body.appendChild(strip);
  v.body.appendChild(el(doc, "p", "muted ss-help ss-policy", "Deadlines: Pizza Ranch Tuesday night, Ziggi's Monday night. " + S.SNAPSHOT_BONUS_NOTE));

  const rows = S.resultRows(responses, v.week, stores, v.filter === "all" || v.filter === "PR" || v.filter === "Z");
  if (!rows.length) {
    const empty = el(doc, "section", "card ss-card");
    empty.id = "ssEmpty";
    empty.appendChild(el(doc, "p", "muted", "No Store Snapshots for this week yet."));
    v.body.appendChild(empty);
    return;
  }
  const cats = S.resultCategories(stores);
  v.body.appendChild(chart(doc, cats, rows));
  v.body.appendChild(scoreTable(doc, cats, rows, v.week, stores));
  v.body.appendChild(reflections(doc, rows));
  v.body.appendChild(topics(doc, rows));
}

function chart(doc, cats, rows) {
  const card = el(doc, "section", "card ss-card ss-chart-card");
  card.id = "ssChart";
  card.appendChild(el(doc, "h2", "ss-h2", "Store Management Snapshot"));
  const legend = el(doc, "div", "ss-legend");
  rows.forEach((r) => {
    const item = el(doc, "span", "ss-legend-item");
    item.appendChild(swatch(doc, r.store));
    item.appendChild(el(doc, "span", "", rowTitle(r)));
    legend.appendChild(item);
  });
  card.appendChild(legend);
  const scroller = el(doc, "div", "ss-scroll");
  const plot = el(doc, "div", "ss-chart");
  plot.setAttribute("role", "img");
  plot.setAttribute("aria-label", "Column chart of Store Snapshot scores by category");
  const axis = el(doc, "div", "ss-axis");
  [10, 8, 6, 4, 2, 0].forEach((n) => axis.appendChild(el(doc, "span", "", String(n))));
  plot.appendChild(axis);
  const groups = el(doc, "div", "ss-groups");
  cats.forEach((c) => {
    const g = el(doc, "div", "ss-group");
    const bars = el(doc, "div", "ss-bars");
    rows.forEach((r) => {
      const score = r.scores[c.id];
      const col = el(doc, "div", "ss-bar" + (score == null ? " is-empty" : ""));
      col.style.height = (score == null ? 0 : score * 10) + "%";
      col.style.background = STORE_COLORS[r.store || ""] || STORE_COLORS[""];
      col.setAttribute("title", rowTitle(r) + " · " + c.label + ": " + (score == null ? "—" : score));
      if (score != null) col.appendChild(el(doc, "span", "ss-bar-value", String(score)));
      bars.appendChild(col);
    });
    g.appendChild(bars);
    g.appendChild(el(doc, "span", "ss-group-label", c.label));
    groups.appendChild(g);
  });
  plot.appendChild(groups);
  scroller.appendChild(plot);
  card.appendChild(scroller);
  return card;
}

function scoreTable(doc, cats, rows, week, stores) {
  const card = el(doc, "section", "card ss-card");
  card.appendChild(el(doc, "h2", "ss-h2", "Scores · Week Ending " + S.resultsWeekLabel(week, stores)));
  const scroller = el(doc, "div", "ss-scroll");
  const table = el(doc, "table", "ss-table");
  table.id = "ssTable";
  const head = el(doc, "thead");
  const hr = el(doc, "tr");
  hr.appendChild(el(doc, "th", "ss-name-col", "Store / GM"));
  cats.forEach((c) => hr.appendChild(el(doc, "th", "", c.label)));
  hr.appendChild(el(doc, "th", "", "Average"));
  head.appendChild(hr);
  table.appendChild(head);
  const body = el(doc, "tbody");
  rows.forEach((r) => {
    const tr = el(doc, "tr", "ss-brand-" + r.brand);
    tr.setAttribute("data-store", r.store || "");
    const name = el(doc, "th", "ss-name-col");
    name.setAttribute("scope", "row");
    name.appendChild(el(doc, "strong", "", r.store || "Unassigned"));
    name.appendChild(el(doc, "span", "", r.name));
    tr.appendChild(name);
    cats.forEach((c) => {
      const score = r.scores[c.id];
      const band = S.scoreBand(score);
      tr.appendChild(el(doc, "td", band ? "ss-cell ss-" + band : "ss-cell is-empty", band ? String(score) : "—"));
    });
    const avg = r.average;
    tr.appendChild(el(doc, "td", "ss-cell ss-avg" + (avg == null ? " is-empty" : " ss-" + S.scoreBand(avg)), avg == null ? "—" : avg.toFixed(1)));
    body.appendChild(tr);
  });
  table.appendChild(body);
  scroller.appendChild(table);
  card.appendChild(scroller);
  const key = el(doc, "div", "ss-key");
  [["red", "Below 5"], ["yellow", "5–6"], ["green", "7+"]].forEach(([b, t]) => key.appendChild(el(doc, "span", "ss-key-item ss-" + b, t)));
  card.appendChild(key);
  return card;
}

function reflections(doc, rows) {
  const section = el(doc, "section", "ss-section");
  section.id = "ssReflections";
  section.appendChild(el(doc, "h2", "ss-h2", "Reflections"));
  const grid = el(doc, "div", "ss-reflections");
  rows.forEach((r) => {
    const card = el(doc, "article", "card ss-card ss-reflection");
    card.setAttribute("data-store", r.store || "");
    const h = el(doc, "h3", "ss-reflection-title");
    h.appendChild(swatch(doc, r.store));
    h.appendChild(el(doc, "span", "", rowTitle(r)));
    card.appendChild(h);
    [["exceeded", "Exceeded"], ["underperformed", "Underperformed"], ["commitment", "Commitment"]].forEach(([id, label]) => {
      card.appendChild(el(doc, "h4", "ss-reflection-label", label));
      card.appendChild(el(doc, "p", "ss-pre", (r.answers && r.answers[id]) || "—"));
    });
    grid.appendChild(card);
  });
  section.appendChild(grid);
  return section;
}

function topics(doc, rows) {
  const card = el(doc, "section", "card ss-card");
  card.id = "ssTopics";
  card.appendChild(el(doc, "h2", "ss-h2", "Requested Topics"));
  S.topicGroups(rows).forEach((g) => {
    const box = el(doc, "div", "ss-topic-group");
    box.setAttribute("data-topic", g.id);
    box.appendChild(el(doc, "h3", "ss-topic-title", g.title + " · " + S.SNAPSHOT_BRANDS[g.brand].label));
    if (!g.items.length) box.appendChild(el(doc, "p", "muted ss-help", "None this week."));
    g.items.forEach((it) => {
      const line = el(doc, "div", "ss-topic");
      line.appendChild(el(doc, "strong", "", rowTitle(it)));
      line.appendChild(el(doc, "p", "ss-pre", it.text));
      box.appendChild(line);
    });
    card.appendChild(box);
  });
  return card;
}
