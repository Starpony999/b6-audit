// Ziggi's Daily Drink Quiz – UI. Barista flow + PIN-protected GM/Owner dashboard.
import * as store from "./store.js";
import { QUESTIONS_PER_QUIZ } from "./config.js";
import { centralDate, seededRng, slug, STORES, addDays } from "./util.js";
import { buildHistory, pickQuestions, boostIsActive } from "./weighting.js";
import { createSession, answer, next, progress, stats, toAttempt } from "./quiz-engine.js";
import { parseImport, mergeQuestions, toCSV, validateQuestion, normalizeQuestion, CATEGORIES } from "./importer.js";
import { dailyCompletion, mostMissed, spotChecks } from "./dashboard.js";

const $app = document.getElementById("app");
const S = { data: null, store: null, barista: null, session: null, auth: null, dash: null, tab: "today", filters: { store: "ALL", date: centralDate(), days: 7 } };

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
function render(...nodes) { $app.replaceChildren(...nodes); window.scrollTo(0, 0); }
function toast(msg, bad) { const t = h("div", { class: "toast" + (bad ? " bad" : "") }, msg); document.body.append(t); setTimeout(() => t.remove(), 3200); }
const fmtSec = s => s == null ? "" : Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
function download(name, text, type) { const a = h("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name }); document.body.append(a); a.click(); a.remove(); }

function header(sub) {
  return h("header", { class: "zq-header" },
    h("img", { src: "../assets/logo-ziggis.png", alt: "Ziggi's Coffee", class: "logo" }),
    h("div", { class: "title" }, h("strong", {}, "Daily Drink Quiz"), sub ? h("span", {}, sub) : null),
    S.data && !S.data.live ? h("span", { class: "pill demo", title: "Saved on this device only until the Google Sheet is connected" }, "Demo mode") : null);
}

// ---------- Barista flow ----------
function viewStore() {
  const last = store.loadLocal("last", {});
  render(header(),
    h("main", { class: "wrap" },
      h("h1", {}, "Which store are you at?"),
      h("div", { class: "store-grid" }, ...["WZ", "SPZ"].map(code =>
        h("button", { class: "big store" + (last.store === code ? " last" : ""), onclick: () => { S.store = code; viewName(); } },
          h("b", {}, code), h("span", {}, STORES[code])))),
      h("p", { class: "muted center" }, "About 2 minutes · 10 questions · miss one and you'll get a quick redo until you nail it."),
      h("div", { class: "foot" }, h("button", { class: "link", onclick: viewPin }, "Manager dashboard"))));
}

function viewName() {
  const people = S.data.roster.filter(p => p.active !== false && (p.store === S.store || p.store === "BOTH")).sort((a, b) => a.name.localeCompare(b.name));
  const list = h("div", { class: "name-list" });
  const search = h("input", { class: "search", type: "search", placeholder: "Type your name…", autocomplete: "off", oninput: () => fill(search.value) });
  function fill(qs) {
    const q = qs.trim().toLowerCase();
    list.replaceChildren(...people.filter(p => !q || p.name.toLowerCase().includes(q)).map(p =>
      h("button", { class: "name", onclick: () => startQuiz(p) }, p.name)));
    if (!list.children.length) list.append(h("p", { class: "muted" }, "Not on the list? Ask your GM to add you in the dashboard."));
  }
  fill("");
  render(header(STORES[S.store]), h("main", { class: "wrap" },
    h("button", { class: "back", onclick: viewStore }, "‹ Change store"),
    h("h1", {}, "Tap your name"), search, list));
  setTimeout(() => search.focus(), 50);
}

async function startQuiz(person) {
  S.barista = person;
  store.saveLocal("last", { store: S.store, barista: person.id });
  render(header(), h("main", { class: "wrap center" }, h("p", { class: "muted" }, "Building your quiz…")));
  const today = centralDate();
  let attempts = [];
  try { attempts = await store.getHistory(person.id); } catch (e) { toast("Couldn't load your history – using a fresh quiz.", true); }
  const doneToday = attempts.filter(a => a.date === today);
  const history = buildHistory(attempts.filter(a => a.date < today), today);
  const ctx = { today, store: S.store, boosts: S.data.boosts, history, seed: person.id + "|" + today + "|" + doneToday.length };
  const qs = pickQuestions(S.data.questions, ctx, QUESTIONS_PER_QUIZ);
  if (!qs.length) { render(header(), h("main", { class: "wrap" }, h("p", {}, "No active questions. Ask a manager to check the question bank."))); return; }
  const go = () => { S.session = createSession({ questions: qs, store: S.store, baristaId: person.id, baristaName: person.name, date: today, rng: seededRng(ctx.seed + "|order") }); viewQuestion(); };
  if (doneToday.length) {
    const a = doneToday[doneToday.length - 1];
    render(header(STORES[S.store]), h("main", { class: "wrap center" },
      h("div", { class: "done-badge" }, "✓"),
      h("h1", {}, "You already finished today, " + person.name.split(" ")[0] + "!"),
      h("p", {}, "First try: " + a.first_pass_correct + "/" + a.total + (a.mastered ? " · 100% mastered" : "")),
      h("div", { class: "row" }, h("button", { class: "big secondary", onclick: viewStore }, "Done"), h("button", { class: "big", onclick: go }, "Practice another round"))));
    return;
  }
  go();
}

function viewQuestion() {
  const s = S.session, d = s.current, p = progress(s);
  const fb = h("div", { class: "feedback" });
  const btns = d.choices.map((c, i) => h("button", { class: "choice", onclick: () => pick(i) }, h("span", { class: "letter" }, "ABCD"[i]), h("span", {}, c)));
  const nextBtn = h("button", { class: "big next", hidden: true, onclick: () => { const r = next(s); r.done ? finish() : viewQuestion(); } }, "Next ›");
  function pick(i) {
    if (s.answered) return;
    const r = answer(s, i);
    btns.forEach((b, j) => { b.disabled = true; if (j === r.correctIndex) b.classList.add("right"); else if (j === i) b.classList.add("wrong"); });
    fb.replaceChildren(r.correct
      ? h("div", { class: "ok" }, h("b", {}, "Correct! "), r.explanation)
      : h("div", { class: "no" }, h("b", {}, "Not quite – it's " + r.correctText + ". "), r.explanation, d.source_ref ? h("small", {}, " (" + d.source_ref + ")") : null,
          h("div", { class: "muted" }, "You'll get this one again at the end.")));
    nextBtn.hidden = false; nextBtn.focus();
  }
  const pct = Math.round(100 * (p.index - 1) / p.of);
  render(header(S.barista.name + " · " + S.store),
    h("main", { class: "wrap quiz" },
      h("div", { class: "progress-row" }, h("span", {}, p.isRetry ? "Redo round · " + p.index + " of " + p.of : "Question " + p.index + " of " + p.of),
        h("div", { class: "bar" }, h("i", { style: "width:" + pct + "%" }))),
      p.isRetry && p.index === 1 ? h("div", { class: "banner" }, "Quick redo – just the ones you missed. Get them right and you're done!") : null,
      h("div", { class: "tag" }, d.drink + " · " + d.category),
      h("h2", { class: "prompt" }, d.prompt),
      h("div", { class: "choices" }, btns), fb, nextBtn));
}

async function finish() {
  const s = S.session, st = stats(s), attempt = toAttempt(s);
  let saved = true;
  try { await store.submitAttempt(attempt); } catch (e) { saved = false; store.saveLocal("last", { ...store.loadLocal("last", {}), unsent: attempt }); }
  const missed = st.missedIds.map(id => s.byId[id]);
  render(header(S.barista.name + " · " + S.store), h("main", { class: "wrap center" },
    h("div", { class: "done-badge" }, "★"),
    h("h1", {}, "100% mastered! Nice work, " + S.barista.name.split(" ")[0] + "."),
    h("div", { class: "scores" },
      h("div", {}, h("b", {}, st.firstPassCorrect + "/" + st.total), h("span", {}, "first try")),
      h("div", {}, h("b", {}, st.mastered + "/" + st.total), h("span", {}, "mastered")),
      h("div", {}, h("b", {}, fmtSec(st.durationSec)), h("span", {}, "time"))),
    missed.length ? h("div", { class: "recap" }, h("h3", {}, "Remember these on bar today:"),
      ...missed.map(q => h("div", { class: "recap-item" }, h("b", {}, q.drink + ": "), q.choices[q.answer_index], h("div", { class: "muted" }, q.explanation)))) : h("p", {}, "Perfect first pass – every recipe right!"),
    saved ? null : h("p", { class: "warn" }, "Couldn't reach the Sheet – tell your GM. Your result is saved on this device."),
    h("button", { class: "big", onclick: () => { S.session = null; viewStore(); } }, "Done")));
}

// ---------- Dashboard ----------
function viewPin() {
  const inp = h("input", { type: "password", inputmode: "numeric", class: "pin", placeholder: "PIN", autocomplete: "off" });
  const go = async () => {
    try { S.auth = await store.login(inp.value.trim()); S.filters.store = S.auth.store; await loadDash(); viewDash(); }
    catch (e) { toast(e.message || "Wrong PIN", true); inp.value = ""; }
  };
  inp.addEventListener("keydown", e => { if (e.key === "Enter") go(); });
  render(header("Manager dashboard"), h("main", { class: "wrap center narrow" },
    h("button", { class: "back", onclick: viewStore }, "‹ Back to quiz"),
    h("h1", {}, "Manager PIN"), inp, h("button", { class: "big", onclick: go }, "Open dashboard"),
    !S.data.live ? h("p", { class: "muted" }, "Demo PINs: Owner 2026 · WZ 1111 · SPZ 2222 (change before going live)") : null));
  setTimeout(() => inp.focus(), 50);
}

async function loadDash() { S.dash = await store.getDashboard(S.auth); S.data.boosts = S.dash.boosts; if (S.dash.roster && S.dash.roster.length) S.data.roster = S.dash.roster; }

function storeFilter(onchange, withAll = true) {
  const sel = h("select", { onchange: e => { S.filters.store = e.target.value; onchange(); } },
    ...(withAll ? ["ALL", "WZ", "SPZ"] : ["WZ", "SPZ"]).map(v => h("option", { value: v, selected: S.filters.store === v }, v === "ALL" ? "All stores" : v + " – " + STORES[v])));
  return sel;
}

function viewDash() {
  const tabs = [["today", "Daily completion"], ["missed", "Most missed"], ["boosts", "GM boosts"], ["bank", "Question bank"], ["roster", "Roster"]];
  const body = h("section", { class: "tab-body" });
  const draw = { today: tabToday, missed: tabMissed, boosts: tabBoosts, bank: tabBank, roster: tabRoster }[S.tab];
  render(header("Dashboard · " + (S.auth.role === "owner" ? "Owner" : "GM " + S.auth.store)),
    h("main", { class: "wrap wide" },
      h("div", { class: "row between" }, h("button", { class: "back", onclick: () => { S.auth = null; viewStore(); } }, "‹ Lock & exit"),
        h("button", { class: "link", onclick: async () => { await loadDash(); viewDash(); } }, "↻ Refresh")),
      h("nav", { class: "tabs" }, ...tabs.map(([k, l]) => h("button", { class: S.tab === k ? "on" : "", onclick: () => { S.tab = k; viewDash(); } }, l))),
      body));
  draw(body);
}

function tabToday(el) {
  const c = dailyCompletion(S.dash.attempts, S.data.roster, S.filters.store, S.filters.date);
  el.replaceChildren(
    h("div", { class: "filters" }, storeFilter(viewDash),
      h("input", { type: "date", value: S.filters.date, onchange: e => { S.filters.date = e.target.value; viewDash(); } })),
    h("div", { class: "kpis" }, h("div", {}, h("b", {}, c.done + "/" + c.total), h("span", {}, "completed")), h("div", {}, h("b", {}, c.pct + "%"), h("span", {}, "of roster"))),
    h("table", { class: "grid" },
      h("thead", {}, h("tr", {}, ...["Barista", "Store", "Status", "First try", "Mastered", "Time"].map(t => h("th", {}, t)))),
      h("tbody", {}, ...c.rows.map(r => h("tr", { class: r.done ? "" : "pending" },
        h("td", {}, r.name), h("td", {}, r.store), h("td", {}, r.done ? "✓ Done" : "Not yet"),
        h("td", {}, r.score), h("td", {}, r.done ? (r.mastered ? "100%" : "—") : ""), h("td", {}, fmtSec(r.duration_sec)))))));
}

function tabMissed(el) {
  const today = centralDate();
  const mm = mostMissed(S.dash.attempts, S.data.questions, S.filters.store, today, S.filters.days);
  const sc = spotChecks(S.dash.attempts, S.data.questions, S.filters.store, today, S.filters.days);
  el.replaceChildren(
    h("div", { class: "filters" }, storeFilter(viewDash),
      h("select", { onchange: e => { S.filters.days = Number(e.target.value); viewDash(); } },
        ...[7, 30].map(d => h("option", { value: d, selected: S.filters.days === d }, "Last " + d + " days")))),
    h("div", { class: "cols" },
      h("div", { class: "card" }, h("h3", {}, "Spot-check these drinks on bar"),
        sc.drinks.length ? h("ol", {}, ...sc.drinks.map(d => h("li", {}, d.drink + " – " + d.misses + " misses"))) : h("p", { class: "muted" }, "No misses yet.")),
      h("div", { class: "card" }, h("h3", {}, "Baristas to coach (under 90% first try)"),
        sc.baristas.length ? h("ol", {}, ...sc.baristas.map(b => h("li", {}, b.name + " (" + b.store + ") – " + b.avgPct + "% over " + b.quizzes + " quiz" + (b.quizzes > 1 ? "zes" : "") + (b.topMisses.length ? " · " + b.topMisses.join(", ") : "")))) : h("p", { class: "muted" }, "Everyone is at 90%+."))),
    h("h3", {}, "Most-missed questions"),
    mm.length ? h("table", { class: "grid" }, h("thead", {}, h("tr", {}, ...["Drink", "Question", "Missed", "Rate", "Who", ""].map(t => h("th", {}, t)))),
      h("tbody", {}, ...mm.map(m => h("tr", {}, h("td", {}, m.drink), h("td", {}, m.prompt), h("td", {}, m.missed + "/" + m.asked), h("td", {}, m.rate + "%"), h("td", {}, m.baristas.join(", ")),
        h("td", {}, h("button", { class: "small", onclick: () => { S.tab = "boosts"; S.prefillBoost = { target_type: "question", target: m.id, label: m.prompt }; viewDash(); } }, "Boost")))))) : h("p", { class: "muted" }, "No misses in this window."));
}

function tabBoosts(el) {
  const today = centralDate();
  const drinks = [...new Set(S.data.questions.map(q => q.drink))].sort();
  const pre = S.prefillBoost || null; S.prefillBoost = null;
  let target = pre ? { type: pre.target_type, id: pre.target, label: pre.label } : null;
  const chosen = h("div", { class: "chosen" }, target ? "Boosting: " + target.label : "Pick a drink or question below.");
  const results = h("div", { class: "pick-list" });
  const search = h("input", { type: "search", class: "search", placeholder: "Search drinks or questions…", oninput: () => fill() });
  function fill() {
    const q = search.value.trim().toLowerCase();
    const ds = drinks.filter(d => !q || d.toLowerCase().includes(q)).slice(0, 12).map(d => h("button", { class: "small", onclick: () => { target = { type: "drink", id: d, label: d + " (all questions)" }; chosen.textContent = "Boosting: " + target.label; } }, "☕ " + d));
    const qs = q.length >= 3 ? S.data.questions.filter(x => x.prompt.toLowerCase().includes(q)).slice(0, 8).map(x => h("button", { class: "small q", onclick: () => { target = { type: "question", id: x.id, label: x.prompt }; chosen.textContent = "Boosting: " + target.label; } }, "❓ " + x.prompt)) : [];
    results.replaceChildren(...ds, ...qs);
  }
  fill();
  const storeSel = h("select", {}, ...(S.auth.role === "owner" ? ["WZ", "SPZ", "BOTH"] : [S.auth.store, "BOTH"]).map(v => h("option", { value: v }, v === "BOTH" ? "Both stores" : v)));
  const mult = h("select", {}, ...[2, 3, 5].map(m => h("option", { value: m, selected: m === 3 }, m + "× weight")));
  const exp = h("input", { type: "date", min: today, value: addDays(today, 14) });
  const add = async () => {
    if (!target) return toast("Pick a drink or question first.", true);
    const b = { id: "b-" + Date.now().toString(36), store: storeSel.value, target_type: target.type, target: target.id, label: target.label,
      multiplier: Number(mult.value), expires: exp.value || null, created_by: S.auth.role === "owner" ? "Owner" : "GM " + S.auth.store, created_at: new Date().toISOString() };
    try { await store.saveBoost(S.auth, b); await loadDash(); toast("Boost added"); viewDash(); } catch (e) { toast(e.message, true); }
  };
  const list = (S.dash.boosts || []).slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  el.replaceChildren(
    h("div", { class: "card" }, h("h3", {}, "Add a store boost"),
      h("p", { class: "muted" }, "Seeing a drink made wrong? Boost it so it shows up more in that store's quizzes."),
      search, results, chosen,
      h("div", { class: "filters" }, h("label", {}, "Store ", storeSel), h("label", {}, "Boost ", mult), h("label", {}, "Expires ", exp),
        h("button", { class: "link", onclick: () => { exp.value = ""; } }, "No expiry"), h("button", { onclick: add }, "Add boost"))),
    h("h3", {}, "Boosts"),
    list.length ? h("table", { class: "grid" }, h("thead", {}, h("tr", {}, ...["What", "Store", "Weight", "Expires", "Status", ""].map(t => h("th", {}, t)))),
      h("tbody", {}, ...list.map(b => {
        const live = boostIsActive(b, b.store === "BOTH" ? "WZ" : b.store, today);
        const canEdit = S.auth.role === "owner" || b.store === S.auth.store || b.store === "BOTH";
        return h("tr", { class: live ? "" : "pending" }, h("td", {}, b.label || b.target), h("td", {}, b.store), h("td", {}, b.multiplier + "×"),
          h("td", {}, b.expires || "—"), h("td", {}, live ? "Active" : "Expired"),
          h("td", {}, canEdit ? h("button", { class: "small danger", onclick: async () => { await store.deleteBoost(S.auth, b.id); await loadDash(); viewDash(); } }, "Clear") : null));
      }))) : h("p", { class: "muted" }, "No boosts yet."));
}

function questionForm(q, onSave) {
  const f = {};
  const field = (k, label, el) => { f[k] = el; return h("label", { class: "field" }, label, el); };
  const isNew = !q;
  q = q || { drink: "", category: CATEGORIES[0], menu_type: "core", sales_weight: 1, start_date: null, end_date: null, pre_launch_days: 7, seasonal_boost: 1, source: "Manual", source_ref: "", prompt: "", choices: ["", "", "", ""], answer_index: 0, explanation: "", active: true };
  const box = h("div", { class: "card form" },
    h("h3", {}, isNew ? "New question" : "Edit " + q.id),
    field("prompt", "Question", h("textarea", { rows: 2 }, q.prompt)),
    h("div", { class: "cols" }, field("drink", "Drink", h("input", { value: q.drink })),
      field("category", "Category", h("select", {}, ...CATEGORIES.map(c => h("option", { selected: c === q.category }, c))))),
    ...[0, 1, 2, 3].map(i => field("c" + i, "Choice " + "ABCD"[i], h("input", { value: q.choices[i] || "" }))),
    h("div", { class: "cols" },
      field("answer", "Right answer", h("select", {}, ...[0, 1, 2, 3].map(i => h("option", { value: i, selected: i === q.answer_index }, "ABCD"[i])))),
      field("menu_type", "Menu", h("select", {}, h("option", { selected: q.menu_type === "core" }, "core"), h("option", { selected: q.menu_type === "seasonal" }, "seasonal"))),
      field("source", "Source", h("select", {}, ...["Opus: Drink Training Study Guide", "Opus: Cold Foam Standard", "Opus: Holiday 2026 Recipe Cards", "Opus: Winter 2027 Recipe Cards", "Manual", "Study Materials - Drink Descriptions"].concat(q.source && !["Opus: Drink Training Study Guide", "Opus: Cold Foam Standard", "Opus: Holiday 2026 Recipe Cards", "Opus: Winter 2027 Recipe Cards", "Manual", "Study Materials - Drink Descriptions"].includes(q.source) ? [q.source] : []).map(s => h("option", { selected: s === q.source }, s))))),
    h("div", { class: "cols" },
      field("start_date", "Start date (LTO)", h("input", { type: "date", value: q.start_date || "" })),
      field("end_date", "End date (LTO)", h("input", { type: "date", value: q.end_date || "" })),
      field("pre_launch_days", "Pre-launch days", h("input", { type: "number", min: 0, value: q.pre_launch_days })),
      field("seasonal_boost", "Seasonal boost ×", h("input", { type: "number", step: 0.5, min: 1, value: q.seasonal_boost })),
      field("sales_weight", "Sales weight", h("input", { type: "number", step: 0.1, min: 0.1, value: q.sales_weight }))),
    field("explanation", "Explanation (shown when wrong)", h("textarea", { rows: 2 }, q.explanation)),
    field("active", "Active", h("input", { type: "checkbox", checked: q.active !== false })),
    h("div", { class: "row" }, h("button", { onclick: () => {
      const out = normalizeQuestion({ ...q, prompt: f.prompt.value, drink: f.drink.value, category: f.category.value, choices: [0, 1, 2, 3].map(i => f["c" + i].value),
        answer_index: Number(f.answer.value), menu_type: f.menu_type.value, source: f.source.value, start_date: f.start_date.value, end_date: f.end_date.value,
        pre_launch_days: f.pre_launch_days.value, seasonal_boost: f.seasonal_boost.value, sales_weight: f.sales_weight.value, explanation: f.explanation.value, active: f.active.checked });
      const v = validateQuestion(out);
      if (!v.ok) return toast(v.errors.join(" · "), true);
      onSave(out);
    } }, "Save question"), h("button", { class: "secondary", onclick: () => box.remove() }, "Cancel")));
  return box;
}

async function persistBank(merged, changed) {
  await store.saveQuestions(S.auth, merged, changed);
  S.data.questions = merged;
}

function tabBank(el) {
  const today = centralDate();
  const filt = S.bankFilter || (S.bankFilter = { q: "", cat: "", menu: "" });
  const tbody = h("tbody");
  const slot = h("div");
  function fill() {
    const q = filt.q.toLowerCase();
    const rows = S.data.questions.filter(x => (!q || (x.prompt + " " + x.drink + " " + x.id).toLowerCase().includes(q)) && (!filt.cat || x.category === filt.cat) && (!filt.menu || x.menu_type === filt.menu));
    tbody.replaceChildren(...rows.slice(0, 200).map(x => h("tr", { class: x.active === false || (x.end_date && x.end_date < today) ? "pending" : "" },
      h("td", {}, x.id), h("td", {}, x.drink), h("td", {}, x.category), h("td", {}, x.prompt), h("td", {}, x.choices[x.answer_index]),
      h("td", {}, x.menu_type + (x.end_date ? " → " + x.end_date : "")),
      h("td", {}, h("button", { class: "small", onclick: () => { slot.replaceChildren(questionForm(x, async out => { const merged = S.data.questions.map(y => y.id === x.id ? { ...out, id: x.id } : y); await persistBank(merged, [{ ...out, id: x.id }]); toast("Saved"); viewDash(); })); slot.scrollIntoView(); } }, "Edit")))));
    count.textContent = rows.length + " of " + S.data.questions.length + " questions";
  }
  const count = h("span", { class: "muted" });
  // importer
  const ta = h("textarea", { rows: 5, placeholder: "Paste CSV or JSON here, or choose a file…" });
  const file = h("input", { type: "file", accept: ".csv,.json,text/csv,application/json", onchange: async e => { const f0 = e.target.files[0]; if (f0) { ta.value = await f0.text(); preview(); } } });
  const prev = h("div");
  function preview() {
    const p = parseImport(ta.value);
    if (p.error) { prev.replaceChildren(h("p", { class: "warn" }, p.error)); return; }
    const good = p.rows.filter(r => r.ok);
    const dry = mergeQuestions(S.data.questions, good.map(r => r.q)).summary;
    prev.replaceChildren(
      h("p", {}, p.rows.length + " rows (" + p.format.toUpperCase() + "): " + good.length + " valid → " + dry.added + " new, " + dry.updated + " updated, " + dry.unchanged + " unchanged. " + (p.rows.length - good.length) + " with errors (skipped)."),
      h("table", { class: "grid small" }, h("thead", {}, h("tr", {}, ...["#", "Drink", "Question", "Answer", "Problems"].map(t => h("th", {}, t)))),
        h("tbody", {}, ...p.rows.slice(0, 100).map(r => h("tr", { class: r.ok ? "" : "bad" }, h("td", {}, r.line), h("td", {}, r.q.drink), h("td", {}, r.q.prompt),
          h("td", {}, r.q.choices[r.q.answer_index] || "?"), h("td", {}, [...r.errors, ...r.warnings].join("; ")))))),
      good.length ? h("button", { onclick: async () => {
        const { merged, summary } = mergeQuestions(S.data.questions, good.map(r => r.q));
        try { await persistBank(merged); toast("Imported: " + summary.added + " new, " + summary.updated + " updated"); viewDash(); } catch (e) { toast(e.message, true); }
      } }, "Save " + good.length + " valid rows") : null);
  }
  el.replaceChildren(
    h("div", { class: "filters" },
      h("input", { type: "search", placeholder: "Search…", value: filt.q, oninput: e => { filt.q = e.target.value; fill(); } }),
      h("select", { onchange: e => { filt.cat = e.target.value; fill(); } }, h("option", { value: "" }, "All categories"), ...CATEGORIES.map(c => h("option", { selected: filt.cat === c }, c))),
      h("select", { onchange: e => { filt.menu = e.target.value; fill(); } }, ...[["", "Core + seasonal"], ["core", "Core"], ["seasonal", "Seasonal"]].map(([v, l]) => h("option", { value: v, selected: filt.menu === v }, l))),
      h("button", { onclick: () => { slot.replaceChildren(questionForm(null, async out => { const { merged } = mergeQuestions(S.data.questions, [out]); await persistBank(merged); toast("Added"); viewDash(); })); } }, "+ New question"),
      h("button", { class: "secondary", onclick: () => download("ziggis-quiz-questions-" + today + ".csv", toCSV(S.data.questions), "text/csv") }, "Export CSV"),
      h("button", { class: "secondary", onclick: () => download("ziggis-quiz-questions-" + today + ".json", JSON.stringify(S.data.questions, null, 1), "application/json") }, "Export JSON")),
    slot,
    h("details", { class: "card" }, h("summary", {}, "Bulk import (CSV or JSON, Opus-friendly)"),
      h("p", { class: "muted" }, "Columns: id, opus_id, drink, category, menu_type, sales_weight, start_date, end_date, pre_launch_days, seasonal_boost, source, source_ref, prompt, choice_a–choice_d, answer (A–D), explanation, active. Rows matching an existing id, opus_id, or the same drink + question are updated, not duplicated."),
      file, ta, h("button", { class: "secondary", onclick: preview }, "Preview"), prev),
    count, h("table", { class: "grid" }, h("thead", {}, h("tr", {}, ...["ID", "Drink", "Category", "Question", "Answer", "Menu", ""].map(t => h("th", {}, t)))), tbody));
  fill();
}

function tabRoster(el) {
  const roster = S.data.roster.slice();
  const sf = S.filters.store;
  const rows = roster.filter(p => sf === "ALL" || p.store === sf || p.store === "BOTH").sort((a, b) => (a.active === false) - (b.active === false) || a.name.localeCompare(b.name));
  const first = h("input", { placeholder: "First name" }), last = h("input", { placeholder: "Last name" });
  const st = h("select", {}, ...["WZ", "SPZ", "BOTH"].map(v => h("option", { value: v, selected: v === (sf === "ALL" ? "WZ" : sf) }, v === "BOTH" ? "Both" : v)));
  const save = async (next) => { try { await store.saveRoster(S.auth, next); S.data.roster = next; viewDash(); } catch (e) { toast(e.message, true); } };
  el.replaceChildren(
    h("div", { class: "filters" }, storeFilter(viewDash)),
    h("div", { class: "card filters" }, first, last, st, h("button", { onclick: () => {
      const name = (first.value.trim() + " " + last.value.trim()).trim();
      if (!first.value.trim()) return toast("Add a first name", true);
      let id = slug(name), n = 2; while (roster.some(p => p.id === id)) id = slug(name) + "-" + n++;
      save(roster.concat([{ id, name, store: st.value, position: "", active: true }]));
    } }, "Add barista")),
    h("table", { class: "grid" }, h("thead", {}, h("tr", {}, ...["Name", "Store", "Position", "Status", ""].map(t => h("th", {}, t)))),
      h("tbody", {}, ...rows.map(p => h("tr", { class: p.active === false ? "pending" : "" }, h("td", {}, p.name),
        h("td", {}, h("select", { onchange: e => save(roster.map(x => x.id === p.id ? { ...x, store: e.target.value } : x)) }, ...["WZ", "SPZ", "BOTH"].map(v => h("option", { value: v, selected: p.store === v }, v)))),
        h("td", {}, p.position || ""), h("td", {}, p.active === false ? "Inactive" : "Active"),
        h("td", {}, h("button", { class: "small" + (p.active === false ? "" : " danger"), onclick: () => save(roster.map(x => x.id === p.id ? { ...x, active: x.active === false } : x)) }, p.active === false ? "Reactivate" : "Deactivate")))))),
    !S.data.live ? h("p", { class: "muted" }, h("button", { class: "link", onclick: () => { if (confirm("Erase all demo data on this device?")) { store.resetDemo(); location.reload(); } } }, "Reset demo data on this device")) : null);
}

// ---------- boot ----------
(async function boot() {
  render(header(), h("main", { class: "wrap center" }, h("p", { class: "muted" }, "Loading…")));
  try { S.data = await store.bootstrap(); }
  catch (e) { render(header(), h("main", { class: "wrap" }, h("p", { class: "warn" }, "Couldn't load the quiz: " + e.message), h("button", { class: "big", onclick: () => location.reload() }, "Try again"))); return; }
  if (location.hash === "#dashboard") viewPin(); else viewStore();
})();
