import { api } from "./api.js";
import { readScreenCache, writeScreenCache, skeletonHtml } from "./screen-cache.js";
import { focusedControl, sameJson } from "./refresh-guard.js";
import { escapeHtml } from "./audit-ui.js";
import { formatChicagoWhen, formatFriendlyDate } from "./dates.js";
import { parseCertUpload } from "./cert-import.js";
import {
  CERT_NOTES_REQUIRED_MESSAGE,
  CERT_REPORT_REASONS,
  answerKeyBlank,
  certBuilderLink,
  certNotesLabel,
  certReportFormError,
  certifierNotesMissing,
  firstCertNotesGap,
  notesForCertQuestion,
} from "./cert-score.js";
import { scopeViewData } from "./profile.js";
import { announceStoreFocus } from "./theme.js";
import { fillBuilderAreaNav } from "./builder.js";
import { appendRecordDelete, setHashQuiet } from "./record-delete.js";
import { canUseCerts, hasCapability, storeChoiceLabel } from "./roles.js";

export { canUseCerts };

export function canManageCerts(user) {
  return hasCapability(user, "certs.edit");
}

let runState = { answers: {}, index: 0 };
let certListEpoch = 0;
let lastCertHome = null;
let lastCertHomeUser = "";

export function clearCertViewCache() {
  certListEpoch += 1;
  certBuilderEpoch += 1;
  lastCertHome = null;
  lastCertHomeUser = "";
  lastCertBuilder = null;
}

function certCacheUserKey(user) {
  return String((user && (user.userId || user.email)) || "");
}

function box(id) {
  return document.getElementById(id);
}

function goHash(hash) {
  if ((location.hash || "") === hash) return;
  location.hash = hash;
}

export async function renderCerts(route, user) {
  const root = box("certsBox");
  if (!root) return;
  if (!canUseCerts(user)) {
    root.innerHTML = "<h1>Certifications</h1><p class=\"muted\">Only a trainer, manager, Senior Management, or admin can open certifications.</p>";
    return;
  }
  const screen = route.certScreen || "list";
  if (screen === "start") return renderStart(root, user);
  if (screen === "run") return renderRun(root, route.sessionId);
  if (screen === "results") return renderResults(root, route.sessionId, user);
  return renderList(root, user);
}

function showCertList(user, data) {
  certListEpoch += 1;
  lastCertHome = data;
  lastCertHomeUser = certCacheUserKey(user);
  setHashQuiet("#/certifications");
  const root = box("certsBox");
  if (!root) return;
  paintCertList(root, user, data);
}

function certListFromDelete(user, saved, sessionId) {
  if (saved && Array.isArray(saved.sessions)) return scopeViewData(localStorage, user, saved);
  if (!lastCertHome) return null;
  const id = String(sessionId || "");
  return Object.assign({}, lastCertHome, {
    sessions: (lastCertHome.sessions || []).filter((row) => String(row.sessionId || "") !== id),
  });
}

async function renderList(root, user) {
  const epoch = ++certListEpoch;
  // Repeat visits draw the last certification list right away and refresh quietly.
  const cached = readScreenCache(user, "certs");
  let painted = false;
  if (cached) {
    try {
      paintCertList(root, user, scopeViewData(localStorage, user, cached));
      painted = true;
    } catch (err) { painted = false; }
  }
  if (!painted) root.innerHTML = "<h1>Certifications</h1>" + skeletonHtml("Loading…", 3);
  try {
    const raw = await api("listCertHome");
    writeScreenCache(user, "certs", raw);
    const data = scopeViewData(localStorage, user, raw);
    if (epoch !== certListEpoch) return;
    lastCertHome = data;
    lastCertHomeUser = certCacheUserKey(user);
    if (painted && (focusedControl(root) || sameJson(scopeViewData(localStorage, user, cached), data))) return;
    const filters = {
      store: (root.querySelector("#certStoreFilter") || {}).value || "",
      status: (root.querySelector("#certStatusFilter") || {}).value || "",
      name: (root.querySelector("#certNameFilter") || {}).value || "",
    };
    paintCertList(root, user, data);
    const storeSelect = root.querySelector("#certStoreFilter");
    const statusSelect = root.querySelector("#certStatusFilter");
    const nameInput = root.querySelector("#certNameFilter");
    if (storeSelect && filters.store) storeSelect.value = filters.store;
    if (statusSelect && filters.status) statusSelect.value = filters.status;
    if (nameInput && filters.name) {
      nameInput.value = filters.name;
      nameInput.dispatchEvent(new Event("input", { bubbles: true }));
    } else if (storeSelect || statusSelect) {
      (storeSelect || statusSelect).dispatchEvent(new Event("change", { bubbles: true }));
    }
  } catch (err) {
    if (epoch !== certListEpoch || painted) return;
    root.innerHTML = "<h1>Certifications</h1><p class=\"error\">" + escapeHtml(err.message) + "</p>";
  }
}

function filterLabel(text, control) {
  const label = document.createElement("label");
  label.append(document.createTextNode(text + " "), control);
  return label;
}

function selectOption(value, text) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = text;
  return option;
}

function paintCertList(root, user, data) {
  const sessions = data.sessions || [];
  root.textContent = "";
  const head = document.createElement("div");
  head.className = "nav-row";
  const title = document.createElement("h1");
  title.textContent = "Certifications";
  title.style.marginRight = "auto";
  const start = document.createElement("button");
  start.type = "button";
  start.textContent = "Start Certification";
  start.addEventListener("click", () => goHash("#/certifications/start"));
  head.append(title, start);
  if (canManageCerts(user)) {
    const manage = document.createElement("a");
    manage.className = "button secondary";
    manage.href = "#/builder/certifications";
    manage.textContent = "Manage Certifications";
    manage.dataset.nav = "cert-builder";
    head.appendChild(manage);
  }
  root.appendChild(head);
  const storeSelect = document.createElement("select");
  storeSelect.id = "certStoreFilter";
  storeSelect.appendChild(selectOption("", "All stores"));
  const statusSelect = document.createElement("select");
  statusSelect.id = "certStatusFilter";
  [["", "All"], ["needs_retake", "Needs Retake"], ["passed", "Passed"]].forEach((pair) => {
    statusSelect.appendChild(selectOption(pair[0], pair[1]));
  });
  const nameInput = document.createElement("input");
  nameInput.id = "certNameFilter";
  nameInput.type = "text";
  nameInput.placeholder = "Search name";
  const filters = document.createElement("div");
  filters.className = "card filter-controls";
  filters.append(
    filterLabel("Store", storeSelect),
    filterLabel("Status", statusSelect),
    filterLabel("Employee", nameInput),
  );
  root.appendChild(filters);
  (data.stores || []).forEach((store) => {
    storeSelect.appendChild(selectOption(store.code, storeChoiceLabel(store)));
  });
  const list = document.createElement("div");
  root.appendChild(list);
  const draw = () => {
    const store = storeSelect.value;
    const status = statusSelect.value;
    const query = nameInput.value.trim().toLowerCase();
    const shown = sessions.filter((session) => {
      if (store && session.store !== store) return false;
      if (status && session.status !== status) return false;
      const name = (session.employeeFirst + " " + session.employeeLast).toLowerCase();
      if (query && name.indexOf(query) === -1) return false;
      return true;
    });
    list.textContent = "";
    ["needs_retake", "passed"].forEach((kind) => {
      const group = shown.filter((session) => session.status === kind);
      const heading = document.createElement("h2");
      heading.textContent = kind === "passed" ? "Passed" : "Needs Retake";
      list.appendChild(heading);
      if (!group.length) {
        const empty = document.createElement("p");
        empty.className = "muted";
        empty.textContent = "None in this list.";
        list.appendChild(empty);
        return;
      }
      group.forEach((session) => list.appendChild(sessionCard(session, user, () => {
        const index = sessions.indexOf(session);
        if (index >= 0) sessions.splice(index, 1);
        draw();
      })));
    });
  };
  filters.addEventListener("input", draw);
  filters.addEventListener("change", () => {
    announceStoreFocus(storeSelect.value);
    draw();
  });
  draw();
}

export function sessionCard(session, user, onDeleted) {
  const card = document.createElement("div");
  card.className = "card";
  const passed = session.status === "passed";
  card.innerHTML =
    "<strong>" + escapeHtml(session.employeeFirst + " " + session.employeeLast) + "</strong>" +
    '<p class="muted">' + escapeHtml(session.certName) + " · " + escapeHtml(session.store) +
    " · " + (passed ? (session.passedOverride ? "Passed with override" : "Passed") : "Needs retake") +
    " · " + escapeHtml(String(session.scorePct)) + "%</p>" +
    '<p class="muted">Latest: ' + escapeHtml(session.latestCertifierName || "") + " · " + escapeHtml(formatChicagoWhen(session.latestDate) || session.latestDate || "") + "</p>";
  const row = document.createElement("div");
  row.className = "nav-row";
  if (!passed) {
    const retake = document.createElement("button");
    retake.type = "button";
    retake.textContent = "Retake";
    retake.addEventListener("click", () => goHash("#/certifications/session/" + encodeURIComponent(session.sessionId)));
    row.appendChild(retake);
  }
  const open = document.createElement("button");
  open.type = "button";
  open.className = "secondary";
  open.textContent = "Results";
  open.addEventListener("click", () => goHash("#/certifications/session/" + encodeURIComponent(session.sessionId) + "/results"));
  row.appendChild(open);
  if (hasCapability(user, "certs.export")) {
    const exp = document.createElement("button");
    exp.type = "button";
    exp.className = "secondary";
    exp.textContent = "Export to Google Doc";
    exp.addEventListener("click", () => exportDoc(session.sessionId, card));
    row.appendChild(exp);
  }
  const person = (session.employeeFirst + " " + session.employeeLast).trim();
  appendRecordDelete(row, user, {
    kind: "cert",
    label: (person || "this employee") + (session.certName ? " · " + session.certName : ""),
    action: "deleteCertSession",
    payload: { sessionId: session.sessionId },
  }, onDeleted);
  card.appendChild(row);
  return card;
}

async function exportDoc(sessionId, host) {
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "Creating the Google Doc…";
  host.appendChild(note);
  try {
    const result = await api("exportCertDoc", { sessionId });
    note.innerHTML = (result.note ? escapeHtml(result.note) + " " : "") +
      '<a href="' + escapeHtml(result.docUrl) + '" target="_blank" rel="noopener noreferrer">Open Google Doc</a>';
  } catch (err) {
    note.className = "error";
    note.textContent = err.message;
  }
}

function startField(labelText, control) {
  const label = document.createElement("label");
  label.htmlFor = control.id;
  label.textContent = labelText;
  return label;
}

function paintStart(root, user, data) {
  root.textContent = "";
  const back = document.createElement("p");
  const backLink = document.createElement("a");
  backLink.className = "button secondary";
  backLink.href = "#/certifications";
  backLink.dataset.nav = "certs";
  backLink.textContent = "← Certifications";
  back.appendChild(backLink);
  const ready = (data.templates || []).filter((cert) => Number(cert.questionCount) > 0);
  if (!ready.length) {
    const empty = document.createElement("div");
    empty.className = "card";
    const title = document.createElement("h1");
    title.textContent = "Start certification";
    const note = document.createElement("p");
    note.textContent = "None of the certifications have questions yet. An admin needs to add questions before a manager can start one.";
    empty.append(title, note);
    root.append(back, empty);
    return;
  }
  const card = document.createElement("form");
  card.className = "card";
  const title = document.createElement("h1");
  title.textContent = "Start certification";
  const meta = document.createElement("p");
  meta.className = "muted";
  meta.textContent = "Certifier: " + (data.certifierName || "") + " · Date: " + (formatFriendlyDate(data.today) || data.today || "");
  const first = document.createElement("input");
  first.id = "certFirst";
  first.type = "text";
  first.required = true;
  const last = document.createElement("input");
  last.id = "certLast";
  last.type = "text";
  last.required = true;
  const certStore = document.createElement("select");
  certStore.id = "certStore";
  certStore.required = true;
  certStore.appendChild(selectOption("", "Select a store…"));
  (data.stores || []).forEach((store) => {
    certStore.appendChild(selectOption(store.code, storeChoiceLabel(store)));
  });
  certStore.addEventListener("change", () => announceStoreFocus(certStore.value));
  const certPick = document.createElement("select");
  certPick.id = "certPick";
  certPick.required = true;
  certPick.appendChild(selectOption("", "Select a certification…"));
  ready.forEach((cert) => {
    certPick.appendChild(selectOption(cert.certId, cert.name));
  });
  const begin = document.createElement("button");
  begin.type = "submit";
  begin.textContent = "Begin";
  const status = document.createElement("p");
  status.id = "certStartStatus";
  status.className = "muted";
  card.append(
    title,
    meta,
    startField("First name", first),
    first,
    startField("Last name", last),
    last,
    startField("Store", certStore),
    certStore,
    startField("Certification", certPick),
    certPick,
    begin,
    status,
  );
  card.addEventListener("submit", async (event) => {
    event.preventDefault();
    status.textContent = "Starting…";
    try {
      const result = await api("startCertSession", {
        employeeFirst: first.value.trim(),
        employeeLast: last.value.trim(),
        store: certStore.value,
        certId: certPick.value,
      });
      runState = { answers: {}, index: 0 };
      goHash("#/certifications/session/" + encodeURIComponent(result.session.sessionId));
    } catch (err) {
      status.className = "error";
      status.textContent = err.message;
    }
  });
  root.append(back, card);
}

function showStartMessage(root, text, failed) {
  root.textContent = "";
  const title = document.createElement("h1");
  title.textContent = "Start certification";
  const note = document.createElement("p");
  note.className = failed ? "error" : "muted";
  note.textContent = text;
  root.append(title, note);
}

async function renderStart(root, user) {
  const epoch = ++certListEpoch;
  const cacheKey = certCacheUserKey(user);
  if (lastCertHome && lastCertHomeUser === cacheKey) paintStart(root, user, lastCertHome);
  else showStartMessage(root, "Loading…", false);
  try {
    const data = scopeViewData(localStorage, user, await api("listCertHome"));
    if (epoch !== certListEpoch) return;
    lastCertHome = data;
    lastCertHomeUser = cacheKey;
    paintStart(root, user, data);
  } catch (err) {
    if (epoch !== certListEpoch) return;
    if (lastCertHome && lastCertHomeUser === cacheKey) return;
    showStartMessage(root, err.message, true);
  }
}

function blankSavedAnswer() {
  return { isCorrect: null, textResponse: "", notes: "", show: false };
}

function focusNotesField() {
  const field = document.getElementById("certNotes");
  if (!field) return;
  if (field.scrollIntoView) field.scrollIntoView({ block: "center" });
  field.focus();
}

async function renderRun(root, sessionId) {
  root.innerHTML = "<p class=\"muted\">Loading questions…</p>";
  try {
    const data = await api("getCertSession", { sessionId });
    const questions = data.attemptQuestions || [];
    if (!questions.length) {
      goHash("#/certifications/session/" + encodeURIComponent(sessionId) + "/results");
      return;
    }
    announceStoreFocus(data.session && data.session.store);
    if (runState.sessionId !== sessionId) runState = { sessionId, answers: {}, index: 0 };
    const draw = () => {
      const index = Math.min(runState.index, questions.length - 1);
      const question = questions[index];
      if (!runState.answers[question.questionId]) runState.answers[question.questionId] = blankSavedAnswer();
      const saved = runState.answers[question.questionId];
      const notesRequired = answerKeyBlank(question);
      root.innerHTML = "";
      const card = document.createElement("div");
      card.className = "card cert-card";
      const top = document.createElement("div");
      top.className = "cert-card-top";
      const progress = document.createElement("p");
      progress.className = "muted";
      progress.textContent = data.session.employeeFirst + " " + data.session.employeeLast + " · " + data.session.certName +
        " · Question " + (index + 1) + " of " + questions.length;
      const report = document.createElement("button");
      report.type = "button";
      report.className = "secondary cert-report-btn";
      report.textContent = "Report";
      report.setAttribute("aria-label", "Report this question");
      top.append(progress, report);
      const text = document.createElement("h2");
      text.textContent = question.question;
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "secondary";
      toggle.textContent = saved.show ? "Hide answer" : "Show answer";
      const answer = document.createElement("p");
      answer.className = "cert-answer";
      answer.hidden = !saved.show || !String(question.answer || "").trim();
      answer.textContent = String(question.answer || "").trim() || "No answer key on this question.";
      toggle.hidden = !String(question.answer || "").trim();
      toggle.addEventListener("click", () => {
        saved.show = !saved.show;
        draw();
      });
      const choices = document.createElement("div");
      choices.className = "nav-row";
      ["Correct", "Incorrect"].forEach((label) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = label === "Incorrect" ? "secondary" : "";
        button.dataset.mark = label === "Correct" ? "correct" : "incorrect";
        button.textContent = label;
        button.addEventListener("click", () => {
          if (certifierNotesMissing(question, saved.notes)) {
            paintControls();
            focusNotesField();
            return;
          }
          saved.isCorrect = label === "Correct";
          draw();
        });
        choices.appendChild(button);
      });
      const notesLabel = document.createElement("label");
      notesLabel.className = "cert-notes-label";
      notesLabel.htmlFor = "certNotes";
      notesLabel.appendChild(document.createTextNode("Certifier notes"));
      if (notesRequired) {
        const star = document.createElement("span");
        star.className = "cert-required";
        star.setAttribute("aria-hidden", "true");
        star.textContent = "*";
        const sr = document.createElement("span");
        sr.className = "visually-hidden";
        sr.textContent = " required";
        notesLabel.append(star, sr);
      }
      const notes = document.createElement("textarea");
      notes.id = "certNotes";
      notes.className = "cert-text cert-notes";
      notes.value = saved.notes || "";
      notes.placeholder = notesRequired ? "" : "Optional";
      if (notesRequired) notes.setAttribute("aria-required", "true");
      const hint = document.createElement("p");
      hint.className = "cert-notes-hint error";
      hint.id = "certNotesHint";
      hint.textContent = CERT_NOTES_REQUIRED_MESSAGE;
      if (notesRequired) notes.setAttribute("aria-describedby", "certNotesHint");
      let response = null;
      if (question.needsText) {
        response = document.createElement("textarea");
        response.className = "cert-text";
        response.placeholder = "Written response";
        response.value = saved.textResponse || "";
        response.addEventListener("input", () => {
          saved.textResponse = response.value;
        });
      }
      const nav = document.createElement("div");
      nav.className = "nav-row";
      if (index > 0) {
        const back = document.createElement("button");
        back.type = "button";
        back.className = "secondary";
        back.textContent = "← Back";
        back.addEventListener("click", () => { runState.index -= 1; draw(); });
        nav.appendChild(back);
      }
      const next = document.createElement("button");
      next.type = "button";
      next.textContent = index === questions.length - 1 ? "Finish" : "Next →";
      const paintControls = () => {
        const blocked = certifierNotesMissing(question, saved.notes);
        hint.hidden = !blocked;
        if (blocked) {
          saved.isCorrect = null;
          notes.setAttribute("aria-invalid", "true");
        } else notes.removeAttribute("aria-invalid");
        choices.querySelectorAll("button").forEach((button) => {
          button.disabled = blocked;
          button.title = blocked ? CERT_NOTES_REQUIRED_MESSAGE : "";
          const picked = !blocked && (
            (button.dataset.mark === "correct" && saved.isCorrect === true) ||
            (button.dataset.mark === "incorrect" && saved.isCorrect === false)
          );
          button.classList.toggle("cert-picked", picked);
        });
        next.disabled = blocked;
        next.title = blocked ? CERT_NOTES_REQUIRED_MESSAGE : "";
      };
      notes.addEventListener("input", () => {
        saved.notes = notes.value;
        paintControls();
      });
      next.addEventListener("click", async () => {
        if (certifierNotesMissing(question, saved.notes)) {
          paintControls();
          focusNotesField();
          return;
        }
        if (saved.isCorrect == null) {
          window.alert("Mark the question Correct or Incorrect.");
          return;
        }
        if (index < questions.length - 1) {
          runState.index += 1;
          draw();
          return;
        }
        const gap = firstCertNotesGap(questions, runState.answers);
        if (gap >= 0) {
          runState.index = gap;
          draw();
          focusNotesField();
          return;
        }
        const unmarked = questions.findIndex((item) => {
          const entry = runState.answers[item.questionId];
          return !entry || entry.isCorrect == null;
        });
        if (unmarked >= 0) {
          runState.index = unmarked;
          draw();
          window.alert("Mark the question Correct or Incorrect.");
          return;
        }
        next.disabled = true;
        next.textContent = "Saving…";
        try {
          await api("submitCertAttempt", {
            sessionId,
            answers: questions.map((item) => ({
              questionId: item.questionId,
              isCorrect: !!(runState.answers[item.questionId] && runState.answers[item.questionId].isCorrect),
              textResponse: (runState.answers[item.questionId] && runState.answers[item.questionId].textResponse) || "",
              notes: (runState.answers[item.questionId] && runState.answers[item.questionId].notes) || "",
            })),
          });
          runState = { answers: {}, index: 0 };
          goHash("#/certifications/session/" + encodeURIComponent(sessionId) + "/results");
        } catch (err) {
          next.disabled = false;
          next.textContent = "Finish";
          window.alert(err.message);
        }
      });
      nav.appendChild(next);
      report.addEventListener("click", () => openReportForm(card, data.session, question, report));
      card.append(top, text, toggle, answer);
      if (response) card.appendChild(response);
      card.append(notesLabel, notes, hint, choices, nav);
      paintControls();
      root.appendChild(card);
    };
    draw();
  } catch (err) {
    root.innerHTML = "<p class=\"error\">" + escapeHtml(err.message) + "</p>";
  }
}

function openReportForm(card, session, question, opener) {
  const existing = card.querySelector(".cert-report-form");
  if (existing) {
    existing.remove();
    return;
  }
  const form = document.createElement("form");
  form.className = "cert-report-form";
  const title = document.createElement("strong");
  title.textContent = "Report this question";
  const reasonLabel = document.createElement("label");
  reasonLabel.appendChild(document.createTextNode("Reason"));
  const reasonStar = document.createElement("span");
  reasonStar.className = "cert-required";
  reasonStar.setAttribute("aria-hidden", "true");
  reasonStar.textContent = "*";
  reasonLabel.appendChild(reasonStar);
  const reason = document.createElement("select");
  reason.required = true;
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Choose a reason…";
  reason.appendChild(placeholder);
  CERT_REPORT_REASONS.forEach((item) => {
    const option = document.createElement("option");
    option.value = item.label;
    option.textContent = item.label;
    reason.appendChild(option);
  });
  reasonLabel.appendChild(reason);
  const reasonError = document.createElement("p");
  reasonError.className = "error cert-report-error";
  reasonError.hidden = true;
  const detailsLabel = document.createElement("label");
  detailsLabel.appendChild(document.createTextNode("Details"));
  const detailsStar = document.createElement("span");
  detailsStar.className = "cert-required";
  detailsStar.setAttribute("aria-hidden", "true");
  detailsStar.textContent = "*";
  detailsLabel.appendChild(detailsStar);
  const details = document.createElement("textarea");
  details.className = "cert-text";
  details.required = true;
  detailsLabel.appendChild(details);
  const detailsError = document.createElement("p");
  detailsError.className = "error cert-report-error";
  detailsError.hidden = true;
  const sent = document.createElement("p");
  sent.className = "muted";
  sent.hidden = true;
  const actions = document.createElement("div");
  actions.className = "nav-row";
  const send = document.createElement("button");
  send.type = "submit";
  send.textContent = "Send report";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "secondary";
  cancel.textContent = "Cancel";
  cancel.addEventListener("click", () => form.remove());
  actions.append(send, cancel);
  form.append(title, reasonLabel, reasonError, detailsLabel, detailsError, actions, sent);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const errors = certReportFormError(reason.value, details.value);
    reasonError.hidden = !errors.reason;
    detailsError.hidden = !errors.details;
    reasonError.textContent = errors.reason || "";
    detailsError.textContent = errors.details || "";
    if (errors.reason || errors.details) {
      (errors.reason ? reason : details).focus();
      return;
    }
    send.disabled = true;
    send.textContent = "Sending…";
    try {
      await api("reportCertQuestion", {
        sessionId: session.sessionId,
        questionId: question.questionId,
        reason: reason.value,
        details: details.value,
      });
      form.innerHTML = "";
      sent.hidden = false;
      sent.textContent = "Report sent. You can keep going.";
      form.appendChild(sent);
      if (opener) opener.textContent = "Reported";
    } catch (err) {
      send.disabled = false;
      send.textContent = "Send report";
      detailsError.hidden = false;
      detailsError.textContent = err.message;
    }
  });
  const anchor = card.querySelector("h2");
  if (anchor && anchor.nextSibling) card.insertBefore(form, anchor.nextSibling);
  else card.appendChild(form);
  reason.focus();
}

async function renderResults(root, sessionId, user) {
  root.innerHTML = "<p class=\"muted\">Loading results…</p>";
  try {
    const data = await api("getCertSession", { sessionId });
    const session = data.session;
    announceStoreFocus(session && session.store);
    root.innerHTML = "";
    const card = document.createElement("div");
    card.className = "card cert-results";
    const score = document.createElement("p");
    score.className = "cert-score";
    score.textContent = session.scorePct + "%";
    const detail = document.createElement("p");
    detail.textContent = session.correctCount + " of " + session.totalCount + " correct";
    const status = document.createElement("h2");
    status.textContent = session.status === "passed"
      ? (session.passedOverride ? "Passed with override" : "Passed")
      : "Needs Retake";
    const who = document.createElement("p");
    who.className = "muted";
    who.textContent = session.employeeFirst + " " + session.employeeLast + " · " + session.certName + " · " + session.store;
    card.append(score, detail, status, who);
    const appendNotes = (parent, questionId) => {
      const entries = notesForCertQuestion(data.attempts, questionId);
      entries.forEach((entry) => {
        const line = document.createElement("p");
        line.className = "cert-note muted";
        line.textContent = certNotesLabel(entry, entries.length) + ": " + entry.notes;
        parent.appendChild(line);
      });
    };
    if ((data.missed || []).length) {
      const missed = document.createElement("div");
      missed.className = "cert-review";
      const heading = document.createElement("strong");
      heading.textContent = "Missed questions";
      missed.appendChild(heading);
      data.missed.forEach((question) => {
        const block = document.createElement("div");
        block.className = "cert-review-item";
        const line = document.createElement("p");
        line.textContent = question.question;
        block.appendChild(line);
        appendNotes(block, question.questionId);
        missed.appendChild(block);
      });
      card.appendChild(missed);
    }
    const missedIds = {};
    (data.missed || []).forEach((question) => { missedIds[question.questionId] = true; });
    const noted = (data.questions || []).filter((question) => {
      return !missedIds[question.questionId] && notesForCertQuestion(data.attempts, question.questionId).length;
    });
    if (noted.length) {
      const extra = document.createElement("div");
      extra.className = "cert-review";
      const heading = document.createElement("strong");
      heading.textContent = "Certifier notes";
      extra.appendChild(heading);
      noted.forEach((question) => {
        const block = document.createElement("div");
        block.className = "cert-review-item";
        const line = document.createElement("p");
        line.textContent = question.question;
        block.appendChild(line);
        appendNotes(block, question.questionId);
        extra.appendChild(block);
      });
      card.appendChild(extra);
    }
    const row = document.createElement("div");
    row.className = "nav-row";
    if (session.status !== "passed") {
      if (hasCapability(user, "certs.override")) {
        const override = document.createElement("button");
        override.type = "button";
        override.textContent = "Pass anyway (override)";
        override.addEventListener("click", async () => {
          if (!window.confirm("Mark this certification Passed even though the score is under 100%?")) return;
          try {
            await api("overrideCertPass", { sessionId });
            renderResults(root, sessionId, user);
          } catch (err) {
            window.alert(err.message);
          }
        });
        row.appendChild(override);
      }
      const retake = document.createElement("button");
      retake.type = "button";
      retake.className = "secondary";
      retake.textContent = "Retake missed questions";
      retake.addEventListener("click", () => {
        runState = { answers: {}, index: 0 };
        goHash("#/certifications/session/" + encodeURIComponent(sessionId));
      });
      row.appendChild(retake);
    }
    if (hasCapability(user, "certs.export")) {
      const exp = document.createElement("button");
      exp.type = "button";
      exp.className = "secondary";
      exp.textContent = "Export to Google Doc";
      exp.addEventListener("click", () => exportDoc(sessionId, card));
      row.appendChild(exp);
    }
    const list = document.createElement("a");
    list.className = "button secondary";
    list.href = "#/certifications";
    list.dataset.nav = "certs";
    list.textContent = "Back to list";
    row.appendChild(list);
    const person = (session.employeeFirst + " " + session.employeeLast).trim();
    appendRecordDelete(row, user, {
      kind: "cert",
      label: (person || "this employee") + (session.certName ? " · " + session.certName : ""),
      action: "deleteCertSession",
      payload: { sessionId: session.sessionId },
    }, (saved) => {
      const next = certListFromDelete(user, saved, session.sessionId);
      if (!next) {
        goHash("#/certifications");
        return;
      }
      showCertList(user, next);
    });
    card.appendChild(row);
    root.appendChild(card);
  } catch (err) {
    root.innerHTML = "<p class=\"error\">" + escapeHtml(err.message) + "</p>";
  }
}

// The sheet does not store a brand on a certification. The menu groups a
// name only when the name itself says Pizza Ranch or Ziggi's.
const CERT_EDITOR_KEY = "b6audit.certEditor";
export const CERT_DISCARD_MESSAGE = "This certification has unsaved changes. Leave without saving?";

let editorCertId = "";
let editorQuestionId = "";
let editorIsDirty = () => false;

export function certBuilderBusy(root) {
  if (editorIsDirty()) return true;
  return !!focusedControl(root);
}

function sessionStore(storage) {
  if (storage) return storage;
  try { return sessionStorage; }
  catch (err) { return null; }
}

export function readRememberedCert(storage) {
  const store = sessionStore(storage);
  if (!store) return "";
  try { return store.getItem(CERT_EDITOR_KEY) || ""; }
  catch (err) { return ""; }
}

export function writeRememberedCert(certId, storage) {
  const store = sessionStore(storage);
  if (!store) return;
  try {
    if (!certId || certId === "new") store.removeItem(CERT_EDITOR_KEY);
    else store.setItem(CERT_EDITOR_KEY, String(certId));
  } catch (err) {}
}

export function certBrandId(template) {
  const explicit = String((template && (template.brand || template.company)) || "").trim().toLowerCase();
  if (explicit === "ranch" || explicit === "pizza-ranch" || explicit === "pizza ranch") return "ranch";
  if (explicit === "ziggis" || explicit === "ziggi's" || explicit === "ziggi’s" || explicit === "ziggis coffee") return "ziggis";
  const name = String((template && template.name) || "");
  if (/ziggi/i.test(name)) return "ziggis";
  if (/pizza\s*ranch/i.test(name)) return "ranch";
  return "";
}

export function certBrandLabel(brand) {
  if (brand === "ranch") return "Pizza Ranch";
  if (brand === "ziggis") return "Ziggi's";
  return "";
}

export function certPickerLabel(template) {
  const name = String((template && template.name) || "").trim() || "Untitled certification";
  return template && template.active === false ? name + " (inactive)" : name;
}

export function groupCertsForPicker(templates) {
  const ranch = [];
  const ziggis = [];
  const other = [];
  (templates || []).forEach((template) => {
    const brand = certBrandId(template);
    if (brand === "ranch") ranch.push(template);
    else if (brand === "ziggis") ziggis.push(template);
    else other.push(template);
  });
  const groups = [];
  if (ranch.length) groups.push({ id: "ranch", label: "Pizza Ranch", templates: ranch });
  if (ziggis.length) groups.push({ id: "ziggis", label: "Ziggi's", templates: ziggis });
  if (other.length) {
    groups.push({
      id: groups.length ? "other" : "all",
      label: groups.length ? "Other" : "",
      templates: other,
    });
  }
  return groups;
}

export function resolveCertEditorId(templates, requested, remembered) {
  const list = templates || [];
  const has = (id) => list.some((template) => String(template && template.certId) === String(id));
  const ask = String(requested || "").trim();
  if (ask === "new") return "new";
  if (ask) return has(ask) ? ask : "";
  const last = String(remembered || "").trim();
  if (last && last !== "new" && has(last)) return last;
  return "";
}

export function certDraftDirty(saved, draft) {
  const base = saved || { name: "", active: true, questions: [] };
  const now = draft || { name: "", active: true, questions: [] };
  if (String(base.name || "").trim() !== String(now.name || "").trim()) return true;
  if ((base.active !== false) !== (now.active !== false)) return true;
  const left = base.questions || [];
  const right = now.questions || [];
  if (left.length !== right.length) return true;
  for (let i = 0; i < left.length; i++) {
    if (String(left[i].questionId || "") !== String(right[i].questionId || "")) return true;
    if (String(left[i].question || "") !== String(right[i].question || "")) return true;
    if (String(left[i].answer || "") !== String(right[i].answer || "")) return true;
    if (!!left[i].needsText !== !!right[i].needsText) return true;
  }
  return false;
}

function confirmDiscard() {
  if (!editorIsDirty()) return true;
  return window.confirm(CERT_DISCARD_MESSAGE);
}

function currentHash() {
  try { return location.hash || ""; }
  catch (err) { return ""; }
}

function stayOnCert(certId, questionId) {
  const id = String(certId || "");
  const question = String(questionId || "");
  if (id && id !== "new") writeRememberedCert(id);
  else if (!id) writeRememberedCert("");
  editorCertId = id;
  editorQuestionId = question;
  const hash = certBuilderLink(id, question);
  if (currentHash() !== hash) {
    try {
      // Push a history entry so Back returns to the certification that was open.
      if (typeof history !== "undefined" && history && typeof history.pushState === "function") {
        history.pushState({ certId: id, questionId: question }, "", hash);
      } else {
        location.hash = hash;
      }
    } catch (err) {
      try { location.hash = hash; } catch (err2) {}
    }
  }
  renderCertBuilder({ certId: id, questionId: question });
}

function clearNode(node) {
  if (node) node.textContent = "";
}

function checkLabel(input, text) {
  const label = document.createElement("label");
  label.className = "hide-closed";
  const span = document.createElement("span");
  span.textContent = text;
  label.append(input, span);
  return label;
}

let certBuilderEpoch = 0;
let lastCertBuilder = null;

export async function renderCertBuilder(route, user) {
  const root = box("certBuilderBox");
  if (!root) return;
  const epoch = ++certBuilderEpoch;
  const requested = String((route && route.certId) || "");
  const questionId = String((route && route.questionId) || "");
  const cachedBuilder = readScreenCache(user, "certBuilder");
  let painted = false;
  let paintedData = null;
  if (cachedBuilder && Array.isArray(cachedBuilder.templates)) {
    lastCertBuilder = cachedBuilder;
    paintCertBuilderHome(root, cachedBuilder, requested, questionId, user);
    painted = true;
    paintedData = cachedBuilder;
  } else if (lastCertBuilder && lastCertBuilder.templates) {
    paintCertBuilderHome(root, lastCertBuilder, requested, questionId, user);
    painted = true;
    paintedData = lastCertBuilder;
  } else {
    root.innerHTML = "<h1>Manage certifications</h1>" + skeletonHtml("Loading…", 3);
  }
  try {
    const data = await api("listCertBuilder");
    if (epoch !== certBuilderEpoch) return;
    lastCertBuilder = data;
    writeScreenCache(user, "certBuilder", data);
    if (painted && (certBuilderBusy(root) || sameJson(paintedData, data))) return;
    paintCertBuilderHome(root, data, requested, questionId, user);
  } catch (err) {
    if (epoch !== certBuilderEpoch || painted) return;
    root.innerHTML = "<h1>Manage certifications</h1><p class=\"error\">" + escapeHtml(err.message) + "</p>";
  }
}

function paintCertBuilderHome(root, data, requested, questionId, user) {
  const templates = (data && data.templates) || [];
  const remembered = requested ? "" : readRememberedCert();
  const selected = resolveCertEditorId(templates, requested, remembered);
  const missing = !!(requested && requested !== "new" && !selected);
  if (!requested && remembered && !selected) writeRememberedCert("");
  if (!requested && selected) {
    const hash = certBuilderLink(selected, questionId);
    try {
      if (currentHash() !== hash) history.replaceState(null, "", hash);
    } catch (err) {}
  }
  if (selected && selected !== "new") writeRememberedCert(selected);
  drawCertBuilder(root, templates, { certId: selected, questionId, missing, user });
}

export function drawCertBuilder(root, templates, focus) {
  const selected = String((focus && focus.certId) || "");
  const questionId = String((focus && focus.questionId) || "");
  editorCertId = selected;
  editorQuestionId = questionId;
  editorIsDirty = () => false;
  clearNode(root);

  const nav = document.createElement("p");
  nav.className = "nav-row builder-area-nav";
  nav.setAttribute("aria-label", "Builder");
  fillBuilderAreaNav(nav, "cert-builder");
  const heading = document.createElement("h1");
  heading.textContent = "Manage certifications";
  const importBtn = document.createElement("button");
  importBtn.type = "button";
  importBtn.className = "secondary";
  importBtn.textContent = "Import from legacy Certifications tab";
  importBtn.addEventListener("click", async () => {
    if (!confirmDiscard()) return;
    editorIsDirty = () => false;
    importBtn.disabled = true;
    try {
      const result = await api("importLegacyCertifications");
      window.alert(result.message || "Imported.");
      const keep = editorCertId && editorCertId !== "new" ? editorCertId : "";
      stayOnCert(keep, editorQuestionId);
    } catch (err) {
      window.alert(err.message);
      importBtn.disabled = false;
    }
  });
  root.append(nav, heading, importBtn);
  root.appendChild(certPicker(templates || [], selected, !!(focus && focus.missing)));

  if (selected === "new") {
    root.appendChild(templateEditor({ certId: "", name: "", active: true, questions: [], reports: [] }, focus || {}));
  } else if (selected) {
    const template = (templates || []).find((item) => String(item.certId) === selected);
    if (template) root.appendChild(templateEditor(template, focus || {}));
    else root.appendChild(emptyCertEditor(!(templates || []).length));
  } else {
    root.appendChild(emptyCertEditor(!(templates || []).length));
  }
  root.appendChild(uploadCard(templates || [], selected));

  if (questionId) {
    root.querySelectorAll("[data-question-id]").forEach((row) => {
      if (row.getAttribute("data-question-id") !== questionId) return;
      row.classList.add("cert-report-focus");
      row.open = true;
      row.setAttribute("open", "");
      if (row.scrollIntoView) row.scrollIntoView({ block: "center" });
    });
  }
}

function emptyCertEditor(noneYet) {
  const card = document.createElement("div");
  card.className = "card cert-editor-empty";
  card.id = "certEditorEmpty";
  const title = document.createElement("strong");
  title.textContent = noneYet ? "No certifications yet" : "Choose a certification to edit";
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = noneYet
    ? "Add a certification, then add its questions."
    : "Pick one from the list, or add a new certification.";
  card.append(title, note);
  return card;
}

function certPicker(templates, selectedId, missing) {
  const card = document.createElement("div");
  card.className = "card cert-picker";
  const label = document.createElement("label");
  label.htmlFor = "certPicker";
  label.textContent = "Certification";
  const row = document.createElement("div");
  row.className = "cert-picker-row";
  const select = document.createElement("select");
  select.id = "certPicker";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Choose a certification…";
  select.appendChild(placeholder);
  groupCertsForPicker(templates).forEach((group) => {
    const parent = group.label ? document.createElement("optgroup") : select;
    if (group.label) {
      parent.label = group.label;
      parent.setAttribute("label", group.label);
    }
    group.templates.forEach((template) => {
      const option = document.createElement("option");
      option.value = template.certId;
      option.textContent = certPickerLabel(template);
      parent.appendChild(option);
    });
    if (group.label) select.appendChild(parent);
  });
  if (selectedId && selectedId !== "new") select.value = selectedId;
  select.addEventListener("change", () => {
    const next = String(select.value || "");
    const current = editorCertId === "new" ? "" : String(editorCertId || "");
    if (next === current) return;
    if (!confirmDiscard()) {
      select.value = current;
      return;
    }
    editorIsDirty = () => false;
    // Keep the picked id. Some browsers reset the dropdown while the confirm
    // dialog is open, which used to land on the empty picker after OK.
    select.value = next;
    stayOnCert(next);
  });
  const add = document.createElement("button");
  add.type = "button";
  add.id = "certAddNew";
  add.className = templates.length ? "secondary" : "";
  add.textContent = "Add new certification";
  if (selectedId === "new") add.classList.add("cert-picked");
  add.addEventListener("click", () => {
    if (editorCertId === "new" && !editorIsDirty()) return;
    if (!confirmDiscard()) return;
    editorIsDirty = () => false;
    stayOnCert("new");
  });
  row.append(select, add);
  card.append(label, row);
  if (missing) {
    const note = document.createElement("p");
    note.className = "error";
    note.textContent = "That certification is not in the list.";
    card.appendChild(note);
  }
  return card;
}

function questionPayload(questions) {
  return questions.map((question) => ({
    questionId: question.questionId || "",
    question: question.question || "",
    answer: question.answer || "",
    needsText: !!question.needsText,
  }));
}

function oneLine(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function templateEditor(template, focus) {
  const card = document.createElement("div");
  card.className = "card cert-editor";
  card.id = "certEditor";
  const questions = (template.questions || []).map((question) => ({
    questionId: question.questionId || "",
    question: question.question || "",
    answer: question.answer || "",
    needsText: !!question.needsText,
    openReportCount: Number(question.openReportCount) || 0,
  }));
  const baseline = {
    name: template.name || "",
    active: template.active !== false,
    questions: questionPayload(questions),
  };
  const name = document.createElement("input");
  name.type = "text";
  name.id = "certName";
  name.value = template.name || "";
  name.placeholder = "Certification name";
  const check = document.createElement("input");
  check.type = "checkbox";
  check.id = "certActive";
  check.checked = template.active !== false;
  const currentDraft = () => ({
    name: name.value,
    active: check.checked,
    questions: questionPayload(questions),
  });
  editorIsDirty = () => certDraftDirty(baseline, currentDraft());

  const brand = certBrandLabel(certBrandId(template));
  if (brand) {
    const chip = document.createElement("p");
    chip.className = "cert-brand-chip";
    chip.textContent = brand;
    card.appendChild(chip);
  }
  if (!template.certId) {
    const title = document.createElement("strong");
    title.textContent = "New certification";
    card.appendChild(title);
  }
  const form = document.createElement("form");
  const nameLabel = document.createElement("label");
  nameLabel.htmlFor = "certName";
  nameLabel.textContent = "Name";
  const active = checkLabel(check, "Active");
  active.htmlFor = "certActive";
  const save = document.createElement("button");
  save.type = "submit";
  save.id = "certSaveName";
  save.textContent = template.certId ? "Save name" : "Create certification";
  form.append(nameLabel, name, active, save);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveName();
  });
  card.appendChild(form);

  const openCount = Number(template.openReportCount) || 0;
  if (openCount) {
    const count = document.createElement("p");
    count.className = "cert-report-count";
    count.textContent = openCount + " open report" + (openCount === 1 ? "" : "s");
    card.appendChild(count);
  }
  const hint = document.createElement("p");
  hint.className = "muted";
  hint.textContent = "Every question has a certifier notes box. Notes are required when the answer is blank.";
  card.appendChild(hint);

  const count = document.createElement("p");
  count.className = "muted";
  const list = document.createElement("div");
  list.className = "cert-questions";
  const openKeys = new Set();
  let seeded = false;

  const paintCount = () => {
    const total = questions.length;
    if (!total) {
      count.textContent = "No questions yet.";
      return;
    }
    const noun = total === 1 ? "1 question." : total + " questions.";
    count.textContent = total > 2 ? noun + " Tap a row to edit it." : noun;
  };

  const drawQuestions = () => {
    const longList = questions.length > 2;
    questions.forEach((question) => {
      const key = questionKey(question);
      const focused = !!(focus && focus.questionId && question.questionId && focus.questionId === question.questionId);
      if (question._justAdded || (!seeded && (focused || !longList))) openKeys.add(key);
      question._justAdded = false;
    });
    seeded = true;
    clearNode(list);
    paintCount();
    questions.forEach((question, index) => {
      const key = questionKey(question);
      const row = document.createElement("details");
      row.className = "cert-question";
      row.setAttribute("data-question-id", question.questionId || "");
      if (focus && focus.questionId && question.questionId && focus.questionId === question.questionId) {
        row.classList.add("cert-report-focus");
      }
      const isOpen = openKeys.has(key);
      row.open = isOpen;
      if (isOpen) row.setAttribute("open", "");
      row.addEventListener("toggle", () => {
        if (row.open) openKeys.add(key);
        else openKeys.delete(key);
      });

      const summary = document.createElement("summary");
      const num = document.createElement("span");
      num.className = "cert-question-num";
      num.textContent = String(index + 1);
      const title = document.createElement("span");
      title.className = "cert-question-text";
      const answerPreview = document.createElement("span");
      answerPreview.className = "cert-question-key";
      const meta = document.createElement("span");
      meta.className = "cert-question-meta";
      const paintSummary = () => {
        const text = oneLine(question.question);
        title.textContent = text || "New question";
        summary.title = text || "New question";
        const answer = oneLine(question.answer);
        answerPreview.textContent = answer;
        answerPreview.hidden = !answer;
        meta.textContent = question.needsText ? "Needs text" : "";
        meta.hidden = !question.needsText;
      };
      paintSummary();
      summary.append(num, title, answerPreview, meta);
      const openForQuestion = Number(question.openReportCount) || 0;
      if (openForQuestion) {
        const badge = document.createElement("span");
        badge.className = "cert-report-badge";
        badge.textContent = openForQuestion + (openForQuestion === 1 ? " open report" : " open reports");
        summary.appendChild(badge);
      }

      const body = document.createElement("div");
      body.className = "cert-question-body";
      const qLabel = document.createElement("label");
      qLabel.textContent = "Question";
      const q = document.createElement("textarea");
      q.value = question.question || "";
      q.placeholder = "Question";
      const aLabel = document.createElement("label");
      aLabel.textContent = "Answer key";
      const a = document.createElement("textarea");
      a.value = question.answer || "";
      a.placeholder = "Answer key";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = !!question.needsText;
      const needs = checkLabel(box, "Needs text box");
      q.addEventListener("input", () => {
        question.question = q.value;
        paintSummary();
      });
      a.addEventListener("input", () => {
        question.answer = a.value;
        paintSummary();
      });
      box.addEventListener("change", () => {
        question.needsText = box.checked;
        paintSummary();
      });

      const controls = document.createElement("div");
      controls.className = "nav-row";
      const up = document.createElement("button");
      up.type = "button";
      up.className = "secondary";
      up.textContent = "Up";
      up.disabled = index === 0;
      up.addEventListener("click", () => {
        if (index === 0) return;
        const swap = questions[index - 1];
        questions[index - 1] = question;
        questions[index] = swap;
        drawQuestions();
      });
      const down = document.createElement("button");
      down.type = "button";
      down.className = "secondary";
      down.textContent = "Down";
      down.disabled = index === questions.length - 1;
      down.addEventListener("click", () => {
        if (index === questions.length - 1) return;
        const swap = questions[index + 1];
        questions[index + 1] = question;
        questions[index] = swap;
        drawQuestions();
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "secondary";
      remove.textContent = "Delete";
      remove.addEventListener("click", () => {
        questions.splice(index, 1);
        drawQuestions();
      });
      controls.append(up, down, remove);
      body.append(qLabel, q, aLabel, a, needs, controls);
      row.append(summary, body);
      list.appendChild(row);
    });
  };

  async function saveName() {
    const nameValue = name.value.trim();
    if (!nameValue) {
      window.alert("Add a name first.");
      return;
    }
    save.disabled = true;
    try {
      const payload = { name: nameValue, active: check.checked };
      if (template.certId) payload.certId = template.certId;
      const result = await api("saveCertTemplate", payload);
      const certId = (result && result.certId) || template.certId;
      editorIsDirty = () => false;
      stayOnCert(certId);
    } catch (err) {
      save.disabled = false;
      window.alert(err.message);
    }
  }

  drawQuestions();
  const actions = document.createElement("div");
  actions.className = "nav-row cert-editor-actions";
  const add = document.createElement("button");
  add.type = "button";
  add.id = "certAddQuestion";
  add.className = "secondary";
  add.textContent = "Add question";
  add.addEventListener("click", () => {
    questions.push({ questionId: "", question: "", answer: "", needsText: false, _justAdded: true });
    drawQuestions();
  });
  const saveQs = document.createElement("button");
  saveQs.type = "button";
  saveQs.id = "certSaveQuestions";
  saveQs.textContent = "Save questions";
  saveQs.addEventListener("click", async () => {
    saveQs.disabled = true;
    try {
      let certId = template.certId;
      if (!certId) {
        const nameValue = name.value.trim();
        if (!nameValue) {
          window.alert("Add a name first.");
          saveQs.disabled = false;
          return;
        }
        const created = await api("saveCertTemplate", { name: nameValue, active: check.checked });
        certId = created.certId;
        template.certId = certId;
      }
      await api("saveCertQuestions", { certId, questions: questionPayload(questions) });
      editorIsDirty = () => false;
      stayOnCert(certId);
    } catch (err) {
      saveQs.disabled = false;
      window.alert(err.message);
    }
  });
  actions.append(add, saveQs);
  card.append(count, list, actions, reportsPanel(template, focus && focus.user));
  return card;
}

function questionKey(question) {
  if (question.questionId) return "id:" + question.questionId;
  if (!question._key) question._key = "new:" + Math.random().toString(36).slice(2, 8);
  return question._key;
}

function reportsPanel(template, user) {
  const wrap = document.createElement("div");
  wrap.className = "cert-reports";
  const reports = template.reports || [];
  if (!reports.length) return wrap;
  const title = document.createElement("strong");
  title.textContent = "Reported questions";
  wrap.appendChild(title);
  reports.forEach((report) => {
    const item = document.createElement("div");
    item.className = "cert-review-item" + (report.status === "resolved" ? " cert-report-resolved" : "");
    item.setAttribute("data-question-id", report.questionId || "");
    const heading = document.createElement("p");
    heading.textContent = report.question || "Question";
    const meta = document.createElement("p");
    meta.className = "muted";
    const who = report.reporterName || report.reporterEmail || "Someone";
    meta.textContent = (report.status === "resolved" ? "Resolved" : "Open") +
      " · " + (report.reason || "") +
      " · " + who +
      (report.store ? " · " + report.store : "") +
      (report.createdAt ? " · " + (formatChicagoWhen(report.createdAt) || report.createdAt) : "");
    const details = document.createElement("p");
    details.className = "todo-details";
    details.textContent = report.details || "";
    item.append(heading, meta, details);
    if (report.status !== "resolved") {
      const resolve = document.createElement("button");
      resolve.type = "button";
      resolve.className = "secondary";
      resolve.textContent = "Mark resolved";
      resolve.addEventListener("click", async () => {
        if (!confirmDiscard()) return;
        editorIsDirty = () => false;
        const previous = meta.textContent;
        report.status = "resolved";
        item.classList.add("cert-report-resolved");
        meta.textContent = previous.replace(/^Open/, "Resolved");
        resolve.disabled = true;
        resolve.hidden = true;
        try {
          await api("resolveCertReport", { reportId: report.reportId });
          stayOnCert(template.certId, editorQuestionId);
        } catch (err) {
          report.status = "open";
          item.classList.remove("cert-report-resolved");
          meta.textContent = previous;
          resolve.hidden = false;
          resolve.disabled = false;
          window.alert(err.message);
        }
      });
      item.appendChild(resolve);
    }
    appendRecordDelete(item, user, {
      kind: "certReport",
      label: report.question || "this question",
      action: "deleteCertReport",
      payload: { reportId: report.reportId },
      before() {
        if (!confirmDiscard()) return false;
        editorIsDirty = () => false;
        return true;
      },
    }, () => {
      // The report row is already gone. Reloading Manage certifications here
      // replaced the page with Loading and waited on another sheet read.
    });
    wrap.appendChild(item);
  });
  return wrap;
}

function uploadCard(templates, selectedId) {
  const card = document.createElement("details");
  card.className = "card cert-upload";
  const summary = document.createElement("summary");
  summary.textContent = "Upload questions";
  const help = document.createElement("p");
  help.className = "muted";
  help.textContent = "Word (.docx), CSV, or text. You can fix the preview before it is saved.";
  const targetLabel = document.createElement("label");
  targetLabel.textContent = "Put them on";
  const select = document.createElement("select");
  select.id = "certUploadTarget";
  const blank = document.createElement("option");
  blank.value = "";
  blank.textContent = "A new certification…";
  select.appendChild(blank);
  (templates || []).forEach((template) => {
    const option = document.createElement("option");
    option.value = template.certId;
    option.textContent = template.name || "Untitled certification";
    select.appendChild(option);
  });
  if (selectedId && selectedId !== "new") select.value = selectedId;
  targetLabel.appendChild(select);
  const nameWrap = document.createElement("p");
  const name = document.createElement("input");
  name.id = "certUploadName";
  name.type = "text";
  name.placeholder = "New certification name";
  nameWrap.appendChild(name);
  const fileWrap = document.createElement("p");
  const file = document.createElement("input");
  file.id = "certUploadFile";
  file.type = "file";
  file.accept = ".docx,.csv,.txt,text/plain,text/csv";
  fileWrap.appendChild(file);
  const preview = document.createElement("div");
  preview.id = "certPreview";
  card.append(summary, help, targetLabel, nameWrap, fileWrap, preview);

  let parsed = [];
  const drawPreview = () => {
    clearNode(preview);
    if (!parsed.length) return;
    const table = document.createElement("div");
    parsed.forEach((item, index) => {
      const row = document.createElement("div");
      row.className = "past-due-item";
      const q = document.createElement("textarea");
      q.value = item.question;
      const a = document.createElement("textarea");
      a.value = item.answer;
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = !!item.needsText;
      const needs = checkLabel(box, "Needs text box");
      q.addEventListener("input", () => { item.question = q.value; });
      a.addEventListener("input", () => { item.answer = a.value; });
      box.addEventListener("change", () => { item.needsText = box.checked; });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "secondary";
      remove.textContent = "Remove";
      remove.addEventListener("click", () => {
        parsed.splice(index, 1);
        drawPreview();
      });
      row.append(q, a, needs, remove);
      table.appendChild(row);
    });
    const save = document.createElement("button");
    save.type = "button";
    save.textContent = "Save imported questions";
    save.addEventListener("click", async () => {
      if (!confirmDiscard()) return;
      try {
        let certId = select.value;
        if (!certId) {
          const nextName = name.value.trim();
          if (!nextName) {
            window.alert("Name the certification, or pick an existing one.");
            return;
          }
          const created = await api("saveCertTemplate", { name: nextName, active: true });
          certId = created.certId;
        }
        editorIsDirty = () => false;
        await api("saveCertQuestions", {
          certId,
          questions: parsed.map((item) => ({
            question: item.question,
            answer: item.answer,
            needsText: !!item.needsText,
          })),
        });
        stayOnCert(certId);
      } catch (err) {
        window.alert(err.message);
      }
    });
    preview.append(table, save);
  };
  file.addEventListener("change", async (event) => {
    const picked = event.target.files && event.target.files[0];
    if (!picked) return;
    try {
      const buffer = await picked.arrayBuffer();
      parsed = await parseCertUpload(picked.name, buffer);
      if (!parsed.length) window.alert("No questions were found. Check the file and try again.");
      if (!select.value && !name.value) name.value = picked.name.replace(/\.(docx|csv|txt)$/i, "");
      drawPreview();
    } catch (err) {
      window.alert(err.message);
    }
  });
  return card;
}
