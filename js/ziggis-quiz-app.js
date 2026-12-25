// Drink Quiz screens: pick a quiz, answer, see the score, own history, and the
// manager's team view. Sign-in is the app's own; there is no PIN here.

import { api } from "./api.js";
import { quizStoresFor, quizTeamStoresFor } from "./roles.js";
import { skeletonHtml } from "./screen-cache.js";
import {
  answeredCount, attemptPayload, buildQuiz, EARLY_FINISH_MIN, finishEarly, liveCategories, liveQuestions,
  MODE_LABELS, seasonalQuestions, teamReport,
} from "./ziggis-quiz-data.js";
import { answer, createSession, next, progress, stats } from "../ziggis-quiz/js/quiz-engine.js";
import { centralDate, seededRng, STORES } from "../ziggis-quiz/js/util.js";

const QUESTIONS_URL = new URL("../ziggis-quiz/data/questions.json", import.meta.url).href;

let host = null;
let ctx = null;
let route = null;
let visit = 0;
let bank = null;
let data = null;
let store = "";
let category = "";
let quiz = null; // { session, info, screen: "question" | "result", saveState, saveError }
let teamFilter = { store: "ALL", days: 7 };

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  Object.keys(attrs || {}).forEach((name) => {
    const value = attrs[name];
    if (value === null || value === undefined || value === false) return;
    if (name === "text") node.textContent = value;
    else if (name.slice(0, 2) === "on") node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value === true ? "" : value);
  });
  (children || []).forEach((child) => { if (child) node.append(child); });
  return node;
}

function button(label, onclick, className, attrs) {
  return el("button", Object.assign({ type: "button", class: className || null, text: label, onclick }, attrs || {}));
}

function storeName(code) {
  return STORES[code] ? code + " — " + STORES[code] : code;
}

function shortDate(iso) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" }).format(new Date(iso));
}

function plural(count, word, many) {
  return count + " " + (count === 1 ? word : many || word + "s");
}

function paint(children) {
  host.textContent = "";
  host.appendChild(el("div", { class: "dq" }, children));
}

function select(id, label, options, value, onchange) {
  const input = el("select", { id, onchange: (event) => onchange(event.target.value) },
    options.map((option) => el("option", { value: option.value, selected: option.value === value, text: option.label })));
  return el("div", { class: "dq-field" }, [el("label", { for: id, text: label }), input]);
}

function tabs() {
  const items = [["take", "Take Quiz"], ["history", "My History"]];
  if (quizTeamStoresFor(ctx.user).length) items.push(["team", "Team Progress"]);
  return el("nav", { class: "dq-tabs", "aria-label": "Drink Quiz" }, items.map(([id, label]) => (
    button(label, () => ctx.go({ name: "ziggis-quiz", quizTab: id }), "dq-tab", { "aria-current": currentTab() === id ? "page" : null })
  )));
}

function currentTab() {
  const tab = route.quizTab || "take";
  return tab === "team" && !quizTeamStoresFor(ctx.user).length ? "take" : tab;
}

function heading() {
  return el("h1", { text: "Drink Quiz" });
}

// ---- loading --------------------------------------------------------------

async function loadQuestions() {
  const response = await fetch(QUESTIONS_URL);
  if (!response.ok) throw new Error("The questions did not load.");
  return response.json();
}

export function renderZiggisQuiz(root, nextRoute, context) {
  host = root;
  route = nextRoute;
  ctx = context;
  visit += 1;
  if (quiz && currentTab() === "take") {
    paintQuiz();
    return Promise.resolve();
  }
  return refresh();
}

export function resetZiggisQuiz() {
  visit += 1;
  data = null;
  quiz = null;
  store = "";
  category = "";
  teamFilter = { store: "ALL", days: 7 };
}

async function refresh() {
  const mine = visit;
  if (data && bank) paintTab();
  else {
    const waiting = el("div", {});
    waiting.innerHTML = skeletonHtml("Loading Drink Quiz…", 3);
    paint([heading(), tabs(), waiting]);
  }
  try {
    const [questions, answerData] = await Promise.all([bank || loadQuestions(), api("getQuizData")]);
    if (mine !== visit) return;
    bank = questions;
    data = answerData;
    if (!quiz || currentTab() !== "take") paintTab();
  } catch (err) {
    if (mine !== visit) return;
    if (data && bank) return;
    paint([heading(), tabs(), el("p", { class: "dq-notice dq-bad", role: "alert", text: err.message }), button("Try again", refresh)]);
  }
}

function paintTab() {
  const tab = currentTab();
  if (tab === "history") paintHistory();
  else if (tab === "team") paintTeam();
  else paintStart();
}

// ---- take a quiz ----------------------------------------------------------

function pickStore() {
  const codes = quizStoresFor(ctx.user);
  if (codes.indexOf(store) !== -1) return codes;
  const last = data.attempts.find((a) => codes.indexOf(a.store) !== -1);
  store = last ? last.store : codes[0] || "";
  return codes;
}

function modeCard(mode, detail) {
  return el("button", { type: "button", class: "dq-mode", "data-mode": mode, onclick: () => start(mode) }, [
    el("strong", { text: MODE_LABELS[mode] }), el("span", { text: detail }),
  ]);
}

function paintStart() {
  const today = centralDate();
  const codes = pickStore();
  const categories = liveCategories(bank, today);
  const seasonal = seasonalQuestions(bank, today);
  if (!categories.some((item) => item.name === category)) category = categories.length ? categories[0].name : "";
  const last = data.attempts[0];
  paint([
    heading(),
    tabs(),
    ctx.viewingAs ? el("p", { class: "dq-notice", text: "You're viewing as someone else. You can try the quiz, but scores won't be saved." }) : null,
    last ? el("div", { class: "dq-tiles" }, [
      tile(last.score + "/" + last.total, "Last score"),
      tile(data.bestPct + "%", "Best first try"),
      tile(String(data.attemptCount), "Completed"),
    ]) : el("p", { text: "Answer drink recipe questions and see the right build after each one." }),
    codes.length > 1 ? select("dqStore", "Store", codes.map((code) => ({ value: code, label: storeName(code) })), store, (value) => { store = value; }) : null,
    el("div", { class: "dq-modes" }, [
      modeCard("quick", "10 questions, about 2 minutes. Leans toward top sellers and drinks you've missed."),
      seasonal.length ? modeCard("seasonal", plural(seasonal.length, "question") + " on the current limited-time drinks.") : null,
      modeCard("full", "All " + liveQuestions(bank, today).length + " questions. You can finish early after " + EARLY_FINISH_MIN + "."),
    ]),
    el("section", { class: "dq-panel" }, [
      el("h2", { text: MODE_LABELS.category }),
      select("dqCategory", "Category", categories.map((item) => ({ value: item.name, label: item.name + " (" + item.count + ")" })), category, (value) => { category = value; }),
      button("Practice 10 questions", () => start("category"), "dq-wide"),
    ]),
  ]);
}

function tile(value, label) {
  return el("div", { class: "dq-tile" }, [el("strong", { text: value }), el("span", { text: label })]);
}

function newAttemptId() {
  return "q-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

function start(mode) {
  const today = centralDate();
  const id = newAttemptId();
  const questions = buildQuiz(bank, { mode, category, store, today, attempts: data.attempts, seed: id });
  if (!questions.length) return;
  quiz = {
    session: createSession({ questions, store, baristaId: ctx.user.userId, baristaName: ctx.user.name, date: today, rng: seededRng(id + "|order") }),
    info: { id, store, mode, category },
    screen: "question",
    saveState: "",
    saveError: "",
  };
  paintQuiz();
  window.scrollTo(0, 0);
}

function leaveQuiz() {
  quiz = null;
  visit += 1;
  refresh();
  window.scrollTo(0, 0);
}

function stopQuiz() {
  const { session, info } = quiz;
  if (session.round > 1) {
    if (!window.confirm("Leave before you get every question right? This quiz won't be saved.")) return;
    leaveQuiz();
    return;
  }
  const done = answeredCount(session);
  if (info.mode === "full" && done >= EARLY_FINISH_MIN) {
    if (!window.confirm("Finish the first round now with the " + done + " questions you answered? Any you missed still need a redo.")) return;
    finishEarly(session);
    finishFirstRound();
    return;
  }
  if (done && !window.confirm("Stop this quiz? Your answers so far won't be saved.")) return;
  leaveQuiz();
}

function paintQuestion() {
  const session = quiz.session;
  const question = session.current;
  const at = progress(session);
  const feedback = el("div", { class: "dq-feedback", role: "status" });
  const nextButton = button("Next", advance, "dq-wide dq-next", { hidden: true });
  const choices = question.choices.map((text, i) => el("button", { type: "button", class: "dq-choice", onclick: () => choose(i) }, [
    el("span", { class: "dq-letter", "aria-hidden": "true", text: "ABCD"[i] }), el("span", { text }),
  ]));

  function choose(i) {
    if (session.answered) return;
    answer(session, i);
    showAnswer();
    nextButton.focus({ preventScroll: true });
    nextButton.scrollIntoView({ block: "nearest" });
  }

  function showAnswer() {
    const result = session.answered;
    choices.forEach((node, i) => {
      node.disabled = true;
      if (i === result.correctIndex) node.classList.add("is-right");
      else if (i === result.chosen) node.classList.add("is-wrong");
    });
    feedback.className = "dq-feedback " + (result.correct ? "dq-good" : "dq-bad");
    feedback.textContent = "";
    feedback.append(
      el("strong", { text: result.correct ? "Correct!" : "Not quite. It's " + result.correctText + "." }),
      el("p", { text: result.explanation }),
    );
    nextButton.hidden = false;
  }

  paint([
    el("div", { class: "dq-quiz-head" }, [
      el("h1", { text: at.isRetry ? "Redo missed" : MODE_LABELS[quiz.info.mode] }),
      button("Stop", stopQuiz, "secondary dq-stop"),
    ]),
    el("p", { class: "dq-count", text: "Question " + at.index + " of " + at.of }),
    el("progress", { class: "dq-progress", max: at.of, value: at.index - 1, "aria-label": "Quiz progress" }),
    el("section", { class: "dq-panel" }, [
      el("p", { class: "dq-topic", text: question.drink + " · " + question.category }),
      el("h2", { class: "dq-prompt", text: question.prompt }),
      el("div", { class: "dq-choices" }, choices),
      feedback,
      nextButton,
    ]),
  ]);
  if (session.answered) showAnswer();
}

function advance() {
  const session = quiz.session;
  if (!session.answered) return;
  const firstRound = session.round === 1;
  const step = next(session);
  if (firstRound && (step.done || step.newRound)) {
    finishFirstRound();
    return;
  }
  if (step.done) {
    quiz.screen = "result";
    save();
  } else if (step.newRound) {
    quiz.screen = "review";
  }
  paintQuiz();
  window.scrollTo(0, 0);
}

function finishFirstRound() {
  const session = quiz.session;
  quiz.payload = attemptPayload(session, quiz.info);
  if (session.done) {
    quiz.screen = "result";
    save();
  } else {
    quiz.screen = "review";
  }
  paintQuiz();
  window.scrollTo(0, 0);
}

function paintQuiz() {
  if (quiz.screen === "result") paintResult();
  else if (quiz.screen === "review") paintReview();
  else paintQuestion();
}

// After a round with misses: show what was missed, then redo only those.
function paintReview() {
  const session = quiz.session;
  const score = stats(session);
  const left = session.queue.map((id) => session.byId[id]);
  const again = session.round > 2;
  paint([
    el("h1", { text: again ? "Almost there" : "First round done" }),
    again ? null : el("section", { class: "dq-score" }, [
      el("strong", { text: score.firstPassCorrect + "/" + score.total }),
      el("span", { text: score.firstPassPct + "% on the first try" }),
    ]),
    el("p", { class: "dq-notice", text: "You need every question right to finish. Next you'll redo " + (left.length === 1 ? "the one you missed" : "the " + left.length + " you missed") + (again ? " this round" : "") + "." }),
    button("Redo " + (left.length === 1 ? "it" : "the " + left.length + " I missed"), () => { quiz.screen = "question"; paintQuiz(); window.scrollTo(0, 0); }, "dq-wide"),
    el("section", { class: "dq-panel" }, [
      el("h2", { text: "What you missed" }),
      ...left.map((q) => el("div", { class: "dq-row" }, [
        el("strong", { text: q.prompt }),
        el("p", { class: "dq-answer", text: q.choices[q.answer_index] }),
        el("p", { class: "muted", text: q.explanation }),
      ])),
    ]),
  ]);
}

async function save() {
  const saving = quiz;
  if (ctx.viewingAs) {
    saving.saveState = "preview";
    paintQuiz();
    return;
  }
  saving.saveState = "saving";
  paintQuiz();
  try {
    const saved = await api("saveQuizAttempt", Object.assign({}, saving.payload, { mastered: saving.session.done }));
    if (data) {
      data.attempts.unshift(saved.attempt);
      data.attemptCount += 1;
      data.bestPct = Math.max(data.bestPct, saved.attempt.pct);
    }
    saving.saveState = "saved";
  } catch (err) {
    saving.saveState = "failed";
    saving.saveError = err.message;
  }
  if (quiz === saving && saving.screen === "result" && host && currentTab() === "take") paintQuiz();
}

function paintResult() {
  const session = quiz.session;
  const score = stats(session);
  const missed = score.missedIds.map((id) => session.byId[id]);
  paint([
    el("h1", { text: "Quiz complete" }),
    el("section", { class: "dq-score dq-good" }, [
      el("strong", { text: "✓ 100%" }),
      el("span", { text: "Completed. Every question answered right." }),
    ]),
    el("p", { class: "dq-first-try", text: "First try: " + score.firstPassCorrect + "/" + score.total + " (" + score.firstPassPct + "%)" + (score.rounds > 1 ? " · " + plural(score.rounds - 1, "redo round") : "") }),
    saveNote(),
    button("Take another quiz", leaveQuiz, "dq-wide", { disabled: quiz.saveState === "saving" }),
    missed.length ? el("section", { class: "dq-panel" }, [
      el("h2", { text: "What you missed on the first try" }),
      ...missed.map((q) => el("div", { class: "dq-row" }, [
        el("strong", { text: q.prompt }),
        el("p", { class: "dq-answer", text: q.choices[q.answer_index] }),
        el("p", { class: "muted", text: q.explanation }),
      ])),
    ]) : el("p", { class: "dq-notice dq-good", text: "Every answer was right the first time." }),
  ]);
}

function saveNote() {
  if (quiz.saveState === "saving") return el("p", { class: "muted", role: "status", text: "Saving your score…" });
  if (quiz.saveState === "saved") return el("p", { class: "muted", role: "status", text: "Score saved." });
  if (quiz.saveState === "preview") return el("p", { class: "muted", role: "status", text: "This was a preview, so the score wasn't saved." });
  return el("div", { class: "dq-notice dq-bad", role: "alert" }, [
    el("p", { text: "Your score didn't save. " + quiz.saveError }), button("Try saving again", save),
  ]);
}

// ---- history --------------------------------------------------------------

function attemptTitle(attempt) {
  const label = MODE_LABELS[attempt.mode] || attempt.mode;
  return attempt.mode === "category" ? attempt.category : label;
}

function scoreBadge(attempt) {
  return el("span", { class: "dq-badge " + (attempt.pct === 100 ? "dq-good" : ""), text: "First try " + attempt.score + "/" + attempt.total });
}

function paintHistory() {
  const rows = data.attempts.slice(0, 20);
  paint([
    heading(),
    tabs(),
    rows.length ? el("div", { class: "dq-tiles" }, [
      tile(data.bestPct + "%", "Best first try"),
      tile(String(data.attemptCount), "Completed"),
    ]) : null,
    el("section", { class: "dq-panel" }, [
      el("h2", { text: "Completed quizzes" }),
      ...(rows.length ? rows.map((a) => el("div", { class: "dq-row dq-row-split" }, [
        el("div", {}, [el("strong", { text: attemptTitle(a) }), el("p", { class: "muted", text: shortDate(a.completedAt) + (a.store ? " · " + a.store : "") })]),
        scoreBadge(a),
      ])) : [el("p", { text: "No scores yet. Your first quiz will show here." })]),
    ]),
  ]);
}

// ---- team -----------------------------------------------------------------

function paintTeam() {
  const team = data.team;
  if (!team) {
    paint([heading(), tabs(), el("p", { text: "Team scores aren't available for your account." })]);
    return;
  }
  if (teamFilter.store !== "ALL" && team.stores.indexOf(teamFilter.store) === -1) teamFilter.store = "ALL";
  const report = teamReport(team, bank, { store: teamFilter.store, days: teamFilter.days, today: centralDate() });
  const byId = Object.fromEntries(bank.map((q) => [q.id, q]));
  const change = (name) => (value) => { teamFilter[name] = name === "days" ? Number(value) : value; paintTeam(); };
  paint([
    heading(),
    tabs(),
    el("div", { class: "dq-filters" }, [
      team.stores.length > 1
        ? select("dqTeamStore", "Store", [{ value: "ALL", label: "All Ziggi's" }].concat(team.stores.map((code) => ({ value: code, label: storeName(code) }))), teamFilter.store, change("store"))
        : el("p", { class: "dq-one-store", text: storeName(team.stores[0]) }),
      select("dqTeamDays", "Dates", [7, 30].map((days) => ({ value: String(days), label: "Last " + days + " days" })), String(teamFilter.days), change("days")),
    ]),
    el("div", { class: "dq-tiles" }, [
      tile(report.took + "/" + report.people.length, "Took a quiz"),
      tile(report.attempts.length ? report.perfectPct + "%" : "—", "100% first try"),
      tile(report.attempts.length ? report.averagePct + "%" : "—", "First-try average"),
    ]),
    el("section", { class: "dq-panel" }, [
      el("h2", { text: "Team" }),
      ...(report.people.length ? report.people.map((p) => el("div", { class: "dq-row dq-row-split" }, [
        el("div", {}, [
          el("strong", { text: p.name }),
          el("p", { class: "muted", text: p.stores.join(", ") + (p.count ? " · " + plural(p.count, "quiz", "quizzes") + " · last " + shortDate(p.last) : "") }),
          p.count ? el("p", { class: "muted", text: "Best first try " + p.best + "%" }) : null,
        ]),
        el("span", { class: "dq-badge" + (p.count ? p.passed ? " dq-good" : " dq-bad" : ""), text: p.count ? "Completed" : "No quiz yet" }),
      ])) : [el("p", { text: "No one is assigned to this store yet." })]),
    ]),
    report.missedQuestions.length ? el("section", { class: "dq-panel" }, [
      el("h2", { text: "Most-missed questions" }),
      ...report.missedQuestions.map((q) => el("div", { class: "dq-row" }, [
        el("strong", { text: q.prompt }),
        byId[q.id] ? el("p", { class: "dq-answer", text: byId[q.id].choices[byId[q.id].answer_index] }) : null,
        el("p", { class: "muted", text: "Missed " + q.missed + " of " + plural(q.asked, "time") }),
      ])),
    ]) : null,
    report.missedCategories.length ? el("section", { class: "dq-panel" }, [
      el("h2", { text: "Most-missed categories" }),
      ...report.missedCategories.map((c) => el("div", { class: "dq-row dq-row-split" }, [
        el("strong", { text: c.name }), el("span", { text: c.rate + "% missed" }),
      ])),
    ]) : null,
    report.attempts.length ? el("section", { class: "dq-panel" }, [
      el("h2", { text: "Recent quizzes" }),
      ...report.attempts.slice(0, 10).map((a) => el("div", { class: "dq-row dq-row-split" }, [
        el("div", {}, [el("strong", { text: a.userName }), el("p", { class: "muted", text: attemptTitle(a) + " · " + shortDate(a.completedAt) + " · " + a.store })]),
        scoreBadge(a),
      ])),
    ]) : null,
  ]);
}
