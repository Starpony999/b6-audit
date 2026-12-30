// Daily Recap: a Ziggi's manager reviews the day's numbers, answers any
// deposit or sales mismatch, and writes Wins & Opportunities back to the sheet.

import { dailyRecapStoresFor } from "./roles.js";
import { formatChicagoWhen } from "./dates.js";
import * as R from "./daily-recap-logic.js";

let view = null;
let status = { owner: "", at: 0, pending: [], inflight: null, gen: 0 };
// Days seen finished on this page since it was last reset ("STORE:date").
const finishedDays = new Set();
const STATUS_TTL = 5 * 60 * 1000;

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

function storeLabel(code) {
  const found = R.RECAP_STORES.find((s) => s.code === code);
  return found ? found.label : code;
}

function ownerOf(user) {
  return user ? String(user.userId || user.email || "") : "";
}

export function paintRecapIndicator(doc, on) {
  doc.querySelectorAll('a[data-nav="daily-recap"]').forEach((link) => {
    if (on) {
      link.setAttribute("data-recap-review", "1");
      link.setAttribute("aria-label", "Daily Recap, Needs review");
    } else if (link.getAttribute("data-recap-review")) {
      link.removeAttribute("data-recap-review");
      link.setAttribute("aria-label", "Daily Recap");
    }
  });
  const toggle = doc.getElementById("navToggle");
  if (toggle) {
    if (on) toggle.setAttribute("data-recap-review", "1");
    else toggle.removeAttribute("data-recap-review");
  }
}

// Checks in the background so the dashboard never waits on it.
export function refreshRecapIndicator(user, api, opts) {
  const o = opts || {};
  const doc = o.doc || document;
  if (!user || !dailyRecapStoresFor(user).length) {
    paintRecapIndicator(doc, false);
    return Promise.resolve([]);
  }
  const owner = ownerOf(user);
  if (status.owner !== owner) status = { owner, at: 0, pending: [], inflight: null, gen: status.gen + 1 };
  paintRecapIndicator(doc, status.pending.length > 0);
  if (status.inflight && !o.force) return status.inflight;
  if (!o.force && status.at && Date.now() - status.at < STATUS_TTL) return Promise.resolve(status.pending);
  const gen = ++status.gen;
  status.inflight = Promise.resolve()
    .then(() => api("getDailyRecapStatus", {}))
    .then((data) => (data && data.pending) || [])
    .catch(() => [])
    .then((pending) => {
      if (gen !== status.gen) return status.pending;
      status.pending = pending;
      status.at = Date.now();
      status.inflight = null;
      paintRecapIndicator(doc, pending.length > 0);
      return pending;
    });
  return status.inflight;
}

export function resetDailyRecapPage() {
  view = null;
  finishedDays.clear();
  status = { owner: "", at: 0, pending: [], inflight: null, gen: status.gen + 1 };
  if (typeof document !== "undefined") {
    const root = document.getElementById("dailyRecapRoot");
    if (root) root.textContent = "";
    paintRecapIndicator(document, false);
  }
}

export function renderDailyRecapPage(root, route, ctx) {
  if (!root) return Promise.resolve();
  const doc = root.ownerDocument || document;
  const stores = dailyRecapStoresFor(ctx.user);
  const wanted = String((route && route.store) || "").toUpperCase();
  const store = stores.indexOf(wanted) !== -1 ? wanted : stores.length === 1 ? stores[0] : "";
  const date = R.isDateKey(route && route.date) ? route.date : "";
  const v = { root, doc, ctx, stores, store, date, data: null, seq: 0, failed: false, readOnly: !!ctx.viewingAs };
  view = v;
  root.textContent = "";
  v.page = el(doc, "div", "dr-page");
  root.appendChild(v.page);
  if (!stores.length) {
    v.page.appendChild(el(doc, "p", "muted", "Daily Recap is for Ziggi's managers."));
    return Promise.resolve();
  }
  if (!store) {
    paintPicker(v);
    return refreshRecapIndicator(ctx.user, ctx.api, { doc }).then(() => { if (view === v && !v.store) paintPicker(v); });
  }
  return load(v, date);
}

function header(v, subtitle) {
  const { doc } = v;
  const head = el(doc, "div", "dr-head");
  head.appendChild(el(doc, "h1", "dr-title", "Daily Recap"));
  if (subtitle) head.appendChild(el(doc, "p", "muted dr-sub", subtitle));
  return head;
}

function paintPicker(v) {
  const { doc } = v;
  v.page.textContent = "";
  v.page.appendChild(header(v, "Pick a store to review."));
  const list = el(doc, "div", "dr-picker");
  v.stores.forEach((code) => {
    const pick = button(doc, "card dr-store", null, () => openStore(v, code));
    pick.setAttribute("data-recap-store", code);
    pick.appendChild(el(doc, "strong", "", storeLabel(code)));
    pick.appendChild(el(doc, "span", "muted", code));
    if (status.pending.some((p) => p.store === code)) pick.appendChild(el(doc, "span", "dr-badge", "Needs review"));
    list.appendChild(pick);
  });
  v.page.appendChild(list);
}

function openStore(v, code) {
  if (v.ctx.go) return v.ctx.go({ name: "daily-recap", store: code, date: v.date || "" });
  v.store = code;
  if (!code) return paintPicker(v);
  return load(v, v.date);
}

function handleError(v, err) {
  if (v.ctx.onAuthError) v.ctx.onAuthError(err);
  return (err && err.message) || "Something went wrong. Try again.";
}

async function load(v, date) {
  const { doc } = v;
  const seq = ++v.seq;
  v.date = date || "";
  v.page.textContent = "";
  v.page.appendChild(header(v, storeLabel(v.store)));
  v.page.appendChild(el(doc, "p", "muted", "Loading the recap…"));
  try {
    const payload = { store: v.store };
    if (date) payload.date = date;
    const data = await v.ctx.api("getDailyRecap", payload);
    if (view !== v || seq !== v.seq) return;
    v.data = data;
    v.date = data.date;
    v.counted = "";
    v.editingVariance = false;
    v.flash = {};
    v.drafts = {};
    v.cash = null;
    v.varianceBox = null;
    v.nudges = null;
    paintDay(v);
  } catch (err) {
    if (view !== v || seq !== v.seq) return;
    v.page.textContent = "";
    v.page.appendChild(header(v, storeLabel(v.store)));
    if (v.stores.length > 1) v.page.appendChild(button(doc, "button secondary", "Change store", () => openStore(v, "")));
    const box = el(doc, "section", "card");
    box.appendChild(el(doc, "p", "dr-error", handleError(v, err)));
    box.appendChild(button(doc, "button", "Try again", () => load(v, v.date)));
    v.page.appendChild(box);
    v.failed = true;
  }
}

// Used by the auto-open guard: is this store's day still waiting on its recap?
// A day that can't be filled in here (no tab, older layout, failed to load)
// doesn't hold anyone on the page.
export function dailyRecapStillOpen(target) {
  const v = view;
  if (!v || !target) return false;
  const key = target.store + ":" + target.date;
  if (v.store === target.store && v.date === target.date) {
    if (v.failed) return false;
    if (!v.data) return !finishedDays.has(key);
    const data = v.data;
    if (!data.found || !data.writable || v.readOnly) return false;
    // Only what was saved counts; a typed deposit still has to be saved.
    const figures = data.figures || {};
    const open = R.recapNeedsReview({ hasData: data.hasData, notes: data.notes, figures, varianceText: data.varianceText });
    if (open) finishedDays.delete(key);
    else finishedDays.add(key);
    return open;
  }
  return !finishedDays.has(key);
}

function toolbar(v) {
  const { doc, data } = v;
  const bar = el(doc, "div", "dr-toolbar");
  const today = data.today || R.chicagoToday();
  const prev = button(doc, "button secondary dr-step", "‹", () => load(v, R.shiftDate(v.date, -1)));
  prev.setAttribute("aria-label", "Previous day");
  prev.id = "drPrev";
  const input = el(doc, "input", "dr-date");
  input.type = "date";
  input.id = "drDate";
  input.value = v.date;
  input.setAttribute("max", today);
  input.setAttribute("aria-label", "Recap date");
  input.addEventListener("change", () => {
    if (R.isDateKey(input.value) && input.value <= today && input.value !== v.date) load(v, input.value);
  });
  const next = button(doc, "button secondary dr-step", "›", () => load(v, R.shiftDate(v.date, 1)));
  next.setAttribute("aria-label", "Next day");
  next.id = "drNext";
  next.disabled = v.date >= today;
  bar.append(prev, input, next);
  if (v.stores.length > 1) {
    const change = button(doc, "button secondary", "Change store", () => openStore(v, ""));
    change.id = "drChangeStore";
    bar.appendChild(change);
  }
  return bar;
}

function metric(doc, label, value, compare, tone) {
  const tile = el(doc, "div", "dr-metric");
  tile.appendChild(el(doc, "span", "dr-metric-label", label));
  tile.appendChild(el(doc, "strong", "dr-metric-value", value));
  if (compare) tile.appendChild(el(doc, "span", "dr-compare" + (tone ? " is-" + tone : ""), compare));
  return tile;
}

function versus(value, avg, fmt, lowerIsBetter) {
  const change = R.percentChange(value, avg);
  if (change == null) return { text: "", tone: "" };
  const rounded = Math.round(change);
  const good = lowerIsBetter ? rounded < 0 : rounded > 0;
  return {
    text: R.formatPercent(change) + " vs 4-wk avg " + fmt(avg),
    tone: Math.abs(rounded) < 5 ? "" : good ? "good" : "bad",
  };
}

function currentFigures(v) {
  const f = Object.assign({}, v.data.figures || {});
  if (v.counted !== "" && (f.countedSource === "" || f.countedSource === "entered" || f.countedSource === "saved" || !f.countedSource)) {
    const n = R.parseMoney(v.counted);
    if (n != null && n >= 0) {
      f.countedDeposit = n;
      f.countedSource = "entered";
    }
  }
  return f;
}

function paintDay(v) {
  const { doc, data } = v;
  v.page.textContent = "";
  v.page.appendChild(header(v, storeLabel(v.store) + " · " + R.formatRecapDate(v.date)));
  v.page.appendChild(toolbar(v));
  if (v.readOnly) v.page.appendChild(el(doc, "p", "muted", "You're viewing as someone else, so changes can't be saved."));
  if (!data.found) {
    v.page.appendChild(el(doc, "section", "card", "There's no Daily Recap tab for the week of " + data.tab + " yet."));
    return;
  }
  const m = data.metrics || {};
  const avg = data.averages || {};
  const goals = data.targets || {};

  if (!data.hasData) {
    v.page.appendChild(el(doc, "section", "card", data.closed ? "The store was closed this day." : "This day's numbers haven't been filled in yet."));
  } else {
    const sales = el(doc, "section", "card dr-card");
    sales.id = "drSales";
    sales.appendChild(el(doc, "h2", "dr-h2", "Sales & Labor"));
    const grid = el(doc, "div", "dr-grid");
    const s = versus(m.netSales, avg.netSales, R.formatMoney);
    grid.appendChild(metric(doc, "Net Sales", R.formatMoney(m.netSales), s.text, s.tone));
    const sp = versus(m.spmh, avg.spmh, R.formatMoney);
    const goalText = R.hasNumber(goals.spmh) ? "Goal " + R.formatMoney(goals.spmh) : "";
    grid.appendChild(metric(doc, "SPMH", R.formatMoney(m.spmh), [goalText, sp.text].filter(Boolean).join(" · "),
      R.hasNumber(goals.spmh) && R.hasNumber(m.spmh) ? (m.spmh >= goals.spmh ? "good" : "bad") : sp.tone));
    grid.appendChild(metric(doc, "SPMH High", R.formatMoney(m.spmhHigh)));
    grid.appendChild(metric(doc, "SPMH Low", R.formatMoney(m.spmhLow)));
    sales.appendChild(grid);
    if (R.hasNumber(goals.weeklySales) && data.weekDays) {
      sales.appendChild(el(doc, "p", "muted dr-foot", "Week to date: " + R.formatMoney(data.weekToDate) + " of the " + R.formatMoney(goals.weeklySales) + " weekly goal."));
    }
    if (data.averageWeeks) {
      sales.appendChild(el(doc, "p", "muted dr-foot", "Compared with the last " + data.averageWeeks + " " + R.weekdayName(v.date) + (data.averageWeeks === 1 ? "" : "s") + "."));
    }
    v.page.appendChild(sales);

    v.cash = el(doc, "section", "card dr-card");
    v.cash.id = "drCash";
    v.page.appendChild(v.cash);
    paintCash(v);

    const drive = el(doc, "section", "card dr-card");
    drive.id = "drTimers";
    drive.appendChild(el(doc, "h2", "dr-h2", "Drive-Thru Timers"));
    const tgrid = el(doc, "div", "dr-grid");
    [["greet", "Greet Average"], ["window", "Window Average"], ["windowHigh", "Window High"], ["lane", "Lane Average"], ["laneHigh", "Longest Lane"]].forEach(([key, label]) => {
      const c = versus(m[key], avg[key], R.formatTimer, true);
      const goal = key === "window" && R.hasNumber(goals.window) ? "Goal " + R.formatTimer(goals.window) : "";
      tgrid.appendChild(metric(doc, label, R.formatTimer(m[key]), [goal, c.text].filter(Boolean).join(" · "), c.tone));
    });
    drive.appendChild(tgrid);
    v.page.appendChild(drive);
  }

  if (!data.writable) {
    v.page.appendChild(el(doc, "section", "card", "This older week doesn't have the Manager Notes and Variance rows, so it can only be viewed."));
    return;
  }
  v.varianceBox = el(doc, "div", "dr-variance-slot");
  v.page.appendChild(v.varianceBox);
  paintVariance(v);
  v.page.appendChild(notesCard(v));
}

function paintCash(v) {
  const { doc, data } = v;
  const box = v.cash;
  box.textContent = "";
  box.appendChild(el(doc, "h2", "dr-h2", "Cash & Deposit"));
  const f = currentFigures(v);
  const grid = el(doc, "div", "dr-grid");
  grid.appendChild(metric(doc, "Revel Cash Total", R.formatMoney(f.revelCash)));
  const counted = metric(doc, "Bank / Counted Deposit", R.hasNumber(f.countedDeposit) ? R.formatMoney(f.countedDeposit) : "Not entered");
  counted.id = "drCountedTile";
  grid.appendChild(counted);
  if (R.hasNumber(f.compareSales)) {
    const off = R.detectVariances(f).some((x) => x.kind === "sales");
    grid.appendChild(metric(doc, f.compareSalesLabel || "Sales Dashboard Net Sales", R.formatMoney(f.compareSales), off ? "Doesn't match Net Sales" : "Matches Net Sales", off ? "bad" : "good"));
  }
  box.appendChild(grid);
  const summary = el(doc, "p", "dr-foot");
  summary.id = "drCashSummary";
  box.appendChild(summary);
  const refresh = () => {
    const now = currentFigures(v);
    counted.querySelector(".dr-metric-value").textContent = R.hasNumber(now.countedDeposit) ? R.formatMoney(now.countedDeposit) : "Not entered";
    if (!R.hasNumber(now.countedDeposit) || !R.hasNumber(now.revelCash)) { summary.textContent = ""; return; }
    const match = R.figuresMatch(now.countedDeposit, now.revelCash);
    summary.textContent = match ? "Deposit matches Revel cash." : "Deposit is off by " + R.formatMoney(Math.abs(now.countedDeposit - now.revelCash)) + ".";
    summary.className = "dr-foot " + (match ? "is-good" : "is-bad");
  };
  refresh();
  const source = (data.figures || {}).countedSource;
  if (data.writable && !v.readOnly && source !== "sheet" && source !== "recon") {
    const label = el(doc, "label", "dr-label", "Enter the counted or bank deposit (required)");
    label.htmlFor = "drCounted";
    const input = el(doc, "input", "dr-input");
    input.id = "drCounted";
    input.type = "text";
    input.setAttribute("inputmode", "decimal");
    input.placeholder = "$0.00";
    input.value = v.counted !== "" ? v.counted : R.hasNumber(f.countedDeposit) ? String(f.countedDeposit) : "";
    input.addEventListener("input", () => {
      v.counted = input.value;
      refresh();
      paintVariance(v);
      paintNudges(v);
    });
    box.append(label, input);
  }
}

function paintVariance(v) {
  const { doc, data } = v;
  const slot = v.varianceBox;
  if (!slot) return;
  slot.textContent = "";
  const figures = currentFigures(v);
  const found = R.detectVariances(figures);
  const open = R.unresolvedVariances(found, data.varianceText);
  if (data.varianceText && !open.length && !v.editingVariance) {
    const saved = el(doc, "section", "card dr-card dr-resolved");
    saved.id = "drVarianceSaved";
    saved.appendChild(el(doc, "h2", "dr-h2", "Variance Resolved"));
    if (v.flash.variance) saved.appendChild(confirmation(doc, "drVarianceOk", v.flash.variance));
    saved.appendChild(el(doc, "p", "dr-saved-text", data.varianceText));
    if (found.length && !v.readOnly) {
      const edit = button(doc, "button secondary", "Update answer", () => { v.editingVariance = true; v.flash.variance = ""; paintVariance(v); });
      edit.id = "drVarianceEdit";
      saved.appendChild(edit);
    }
    slot.appendChild(saved);
    return;
  }
  const items = v.editingVariance ? found : open;
  if (!items.length) return;
  const card = el(doc, "section", "card dr-card dr-variance");
  card.id = "drVariance";
  card.appendChild(el(doc, "h2", "dr-h2", "Variance Check Required"));
  card.appendChild(el(doc, "p", "muted", "These figures don't match. Pick the correct one and explain the difference."));
  const prior = R.parseVarianceResolution(data.varianceText);
  const forms = items.map((item) => {
    const before = v.drafts[item.kind] || prior.find((p) => p.kind === item.kind) || {};
    const group = el(doc, "fieldset", "dr-fieldset");
    group.setAttribute("data-kind", item.kind);
    const [a, b] = item.choices;
    group.appendChild(el(doc, "legend", "dr-legend", item.title + " off by " + R.formatMoney(Math.abs(item.difference))));
    group.appendChild(el(doc, "p", "dr-foot", a.label + " " + R.formatMoney(a.amount) + " vs " + b.label + " " + R.formatMoney(b.amount)));
    group.appendChild(el(doc, "p", "dr-label", "Which figure is correct?"));
    const radios = [];
    const correctedWrap = el(doc, "div", "dr-field");
    item.choices.forEach((choice) => {
      const label = el(doc, "label", "dr-choice");
      const radio = el(doc, "input");
      radio.type = "radio";
      radio.name = "drChoice-" + item.kind;
      radio.value = choice.id;
      radio.checked = before.choice === choice.id;
      radio.disabled = v.readOnly;
      radio.addEventListener("change", () => { correctedWrap.hidden = !(choice.id === "other" && radio.checked); });
      radios.push(radio);
      label.append(radio, el(doc, "span", "", choice.label + (choice.amount != null ? " (" + R.formatMoney(choice.amount) + ")" : "")));
      group.appendChild(label);
    });
    const corrected = el(doc, "input", "dr-input");
    corrected.id = "drCorrected-" + item.kind;
    corrected.type = "text";
    corrected.setAttribute("inputmode", "decimal");
    corrected.value = before.corrected != null ? before.corrected : before.choice === "other" ? String(before.amount) : "";
    corrected.disabled = v.readOnly;
    const cLabel = el(doc, "label", "dr-label", "Corrected amount");
    cLabel.htmlFor = corrected.id;
    correctedWrap.append(cLabel, corrected);
    correctedWrap.hidden = before.choice !== "other";
    group.appendChild(correctedWrap);
    const eLabel = el(doc, "label", "dr-label", "Explanation");
    const explanation = el(doc, "textarea", "dr-textarea");
    explanation.id = "drExplain-" + item.kind;
    eLabel.htmlFor = explanation.id;
    explanation.value = before.explanation || "";
    explanation.setAttribute("maxlength", String(R.RECAP_TEXT_LIMIT));
    explanation.disabled = v.readOnly;
    group.append(eLabel, explanation);
    card.appendChild(group);
    const remember = () => {
      const picked = radios.find((r) => r.checked);
      v.drafts[item.kind] = { choice: picked ? picked.value : "", corrected: corrected.value, explanation: explanation.value };
    };
    radios.forEach((r) => r.addEventListener("change", remember));
    corrected.addEventListener("input", remember);
    explanation.addEventListener("input", remember);
    return { item, radios, corrected, explanation };
  });
  const error = el(doc, "p", "dr-error");
  error.id = "drVarianceError";
  error.setAttribute("role", "alert");
  error.hidden = true;
  card.appendChild(error);
  const save = button(doc, "button", "Save variance answer", async () => {
    const resolutions = [];
    for (const form of forms) {
      const picked = form.radios.find((r) => r.checked);
      const check = R.validateResolution(form.item, { choice: picked ? picked.value : "", corrected: form.corrected.value, explanation: form.explanation.value });
      if (!check.ok) {
        error.textContent = (forms.length > 1 ? form.item.title + ": " : "") + check.errors.join(" ");
        error.hidden = false;
        return;
      }
      resolutions.push(check.value);
    }
    error.hidden = true;
    save.disabled = true;
    save.textContent = "Saving…";
    try {
      const payload = { store: v.store, date: v.date, resolutions, previous: data.varianceText || "" };
      if (figures.countedSource === "entered" || figures.countedSource === "saved") payload.countedDeposit = figures.countedDeposit;
      const res = await v.ctx.api("saveDailyRecapVariance", payload);
      if (view !== v || v.data !== data) return;
      data.varianceText = res.varianceText;
      data.figures = res.figures;
      data.variances = res.variances;
      v.counted = "";
      v.drafts = {};
      v.editingVariance = false;
      v.flash.variance = "Variance answer saved to the sheet.";
      if (v.cash && data.hasData) paintCash(v);
      paintVariance(v);
      paintNudges(v);
      refreshRecapIndicator(v.ctx.user, v.ctx.api, { doc, force: true });
    } catch (err) {
      error.textContent = handleError(v, err);
      error.hidden = false;
      save.disabled = false;
      save.textContent = "Save variance answer";
    }
  });
  save.id = "drVarianceSave";
  save.disabled = v.readOnly;
  card.appendChild(save);
  if (v.editingVariance) card.appendChild(button(doc, "button secondary", "Cancel", () => { v.editingVariance = false; v.drafts = {}; paintVariance(v); }));
  slot.appendChild(card);
}

function confirmation(doc, id, text) {
  const node = el(doc, "p", "dr-ok", text);
  node.id = id;
  node.setAttribute("role", "status");
  return node;
}

function paintNudges(v) {
  const { doc, data } = v;
  const box = v.nudges;
  if (!box) return;
  box.textContent = "";
  if (!data.hasData) { box.hidden = true; return; }
  box.hidden = false;
  const figures = currentFigures(v);
  const nudges = R.buildNudges(Object.assign({}, data, { figures, variances: R.detectVariances(figures) }));
  box.appendChild(el(doc, "p", "dr-label", "A few ideas to get you thinking"));
  box.appendChild(el(doc, "p", "muted dr-foot", "Optional. Tap one to start your note, or skip them and write your own."));
  const list = el(doc, "div", "dr-nudge-list");
  nudges.forEach((nudge) => {
    const chip = button(doc, "dr-nudge", nudge.text, () => {
      v.notes.value = R.applyNudge(v.notes.value, nudge);
      v.notes.focus();
    });
    chip.setAttribute("data-nudge", nudge.id);
    chip.disabled = v.readOnly;
    list.appendChild(chip);
  });
  box.appendChild(list);
}

function notesCard(v) {
  const { doc, data } = v;
  const card = el(doc, "section", "card dr-card");
  card.id = "drNotesCard";
  card.appendChild(el(doc, "h2", "dr-h2", "Wins & Opportunities"));
  v.nudges = el(doc, "div", "dr-nudges");
  v.nudges.id = "drNudges";
  card.appendChild(v.nudges);
  const state = el(doc, "p", "muted dr-foot", data.notes ? "Saved on the sheet. You can edit it below." : "Nothing saved for this day yet.");
  state.id = "drNotesState";
  card.appendChild(state);
  const label = el(doc, "label", "dr-label", "Manager notes");
  label.htmlFor = "drNotes";
  const notes = el(doc, "textarea", "dr-textarea");
  notes.id = "drNotes";
  notes.value = data.notes || "";
  notes.placeholder = "What went well today, and what could be better?";
  notes.setAttribute("maxlength", String(R.RECAP_TEXT_LIMIT));
  notes.disabled = v.readOnly;
  v.notes = notes;
  card.append(label, notes);
  const error = el(doc, "p", "dr-error");
  error.id = "drNotesError";
  error.setAttribute("role", "alert");
  error.hidden = true;
  const ok = confirmation(doc, "drNotesOk", "");
  ok.hidden = true;
  const save = button(doc, "button", data.notes ? "Update notes" : "Save notes", async () => {
    const text = R.normalizeNotes(notes.value);
    ok.hidden = true;
    if (!text) { error.textContent = "Write a note before saving."; error.hidden = false; return; }
    const payload = { store: v.store, date: v.date, notes: text, previous: data.notes || "" };
    if (data.hasData) {
      const saved = data.figures || {};
      let counted = saved.countedDeposit;
      const input = v.cash && v.cash.querySelector("#drCounted");
      if (input) {
        counted = R.parseMoney(input.value);
        if (counted == null || counted < 0) {
          error.textContent = String(input.value || "").trim() ? "Enter a valid counted deposit." : "Enter the bank or counted deposit before saving.";
          error.hidden = false;
          input.focus();
          return;
        }
        payload.countedDeposit = counted;
      } else if (!R.hasNumber(counted)) {
        error.textContent = "Enter the bank or counted deposit before saving.";
        error.hidden = false;
        return;
      }
    }
    error.hidden = true;
    save.disabled = true;
    save.textContent = "Saving…";
    try {
      const submitted = v.counted;
      const res = await v.ctx.api("saveDailyRecapNotes", payload);
      if (view !== v || v.data !== data) return;
      data.notes = res.notes;
      notes.value = res.notes;
      if (res.figures) {
        data.figures = res.figures;
        data.variances = res.variances || data.variances;
        if (v.counted === submitted) {
          v.counted = "";
          if (v.cash && data.hasData) paintCash(v);
          paintVariance(v);
          paintNudges(v);
        }
      }
      state.textContent = "Saved on the sheet. You can edit it below.";
      const remaining = R.recapNeedsReview({ hasData: data.hasData, notes: data.notes, figures: data.figures, varianceText: data.varianceText });
      ok.textContent = "Notes saved to the sheet" + (res.savedAt ? " · " + formatChicagoWhen(res.savedAt) : "") + "." +
        (remaining ? " Answer any mismatch above to finish this recap." : "");
      ok.hidden = false;
      refreshRecapIndicator(v.ctx.user, v.ctx.api, { doc, force: true });
    } catch (err) {
      error.textContent = handleError(v, err);
      error.hidden = false;
    }
    save.disabled = false;
    save.textContent = data.notes ? "Update notes" : "Save notes";
  });
  save.id = "drNotesSave";
  save.disabled = v.readOnly;
  card.append(error, ok, save);
  paintNudges(v);
  return card;
}
