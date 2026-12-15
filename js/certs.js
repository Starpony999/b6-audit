import { api } from "./api.js";
import { escapeHtml } from "./audit-ui.js";
import { parseCertUpload } from "./cert-import.js";
import {
  CERT_NOTES_REQUIRED_MESSAGE,
  CERT_REPORT_REASONS,
  answerKeyBlank,
  certNotesLabel,
  certReportFormError,
  certifierNotesMissing,
  firstCertNotesGap,
  notesForCertQuestion,
} from "./cert-score.js";
import { scopeViewData } from "./profile.js";
import { announceStoreFocus } from "./theme.js";
import { canUseCerts, hasCapability, isAdmin, storeChoiceLabel } from "./roles.js";

export { canUseCerts };

export function canManageCerts(user) {
  return isAdmin(user);
}

let runState = { answers: {}, index: 0 };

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
    root.innerHTML = "<h1>Certifications</h1><p class=\"muted\">Only a trainer, manager, gm, or admin can open certifications.</p>";
    return;
  }
  const screen = route.certScreen || "list";
  if (screen === "start") return renderStart(root, user);
  if (screen === "run") return renderRun(root, route.sessionId);
  if (screen === "results") return renderResults(root, route.sessionId, user);
  return renderList(root, user);
}

async function renderList(root, user) {
  root.innerHTML = "<h1>Certifications</h1><p class=\"muted\">Loading…</p>";
  try {
    const data = scopeViewData(localStorage, user, await api("listCertHome"));
    const sessions = data.sessions || [];
    root.innerHTML = "";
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
    const filters = document.createElement("div");
    filters.className = "card filter-controls";
    filters.innerHTML =
      '<label>Store <select id="certStoreFilter"><option value="">All stores</option></select></label>' +
      '<label>Status <select id="certStatusFilter"><option value="">All</option><option value="needs_retake">Needs Retake</option><option value="passed">Passed</option></select></label>' +
      '<label>Employee <input id="certNameFilter" type="text" placeholder="Search name"></label>';
    root.appendChild(filters);
    (data.stores || []).forEach((store) => {
      const option = document.createElement("option");
      option.value = store.code;
      option.textContent = storeChoiceLabel(store);
      filters.querySelector("#certStoreFilter").appendChild(option);
    });
    const list = document.createElement("div");
    root.appendChild(list);
    const draw = () => {
      const store = filters.querySelector("#certStoreFilter").value;
      const status = filters.querySelector("#certStatusFilter").value;
      const query = filters.querySelector("#certNameFilter").value.trim().toLowerCase();
      const shown = sessions.filter((session) => {
        if (store && session.store !== store) return false;
        if (status && session.status !== status) return false;
        const name = (session.employeeFirst + " " + session.employeeLast).toLowerCase();
        if (query && name.indexOf(query) === -1) return false;
        return true;
      });
      list.innerHTML = "";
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
        group.forEach((session) => list.appendChild(sessionCard(session, user)));
      });
    };
    filters.addEventListener("input", draw);
    filters.addEventListener("change", () => {
      announceStoreFocus(filters.querySelector("#certStoreFilter").value);
      draw();
    });
    draw();
  } catch (err) {
    root.innerHTML = "<h1>Certifications</h1><p class=\"error\">" + escapeHtml(err.message) + "</p>";
  }
}

function sessionCard(session, user) {
  const card = document.createElement("div");
  card.className = "card";
  const passed = session.status === "passed";
  card.innerHTML =
    "<strong>" + escapeHtml(session.employeeFirst + " " + session.employeeLast) + "</strong>" +
    '<p class="muted">' + escapeHtml(session.certName) + " · " + escapeHtml(session.store) +
    " · " + (passed ? (session.passedOverride ? "Passed with override" : "Passed") : "Needs retake") +
    " · " + escapeHtml(String(session.scorePct)) + "%</p>" +
    '<p class="muted">Latest: ' + escapeHtml(session.latestCertifierName || "") + " · " + escapeHtml(session.latestDate || "") + "</p>";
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

async function renderStart(root, user) {
  root.innerHTML = "<h1>Start certification</h1><p class=\"muted\">Loading…</p>";
  try {
    const data = scopeViewData(localStorage, user, await api("listCertHome"));
    root.innerHTML = "";
    const back = document.createElement("p");
    back.innerHTML = '<a class="button secondary" href="#/certifications" data-nav="certs">← Certifications</a>';
    const card = document.createElement("form");
    card.className = "card";
    const stores = (data.stores || []).map((store) =>
      '<option value="' + escapeHtml(store.code) + '">' + escapeHtml(storeChoiceLabel(store)) + "</option>"
    ).join("");
    const ready = (data.templates || []).filter((cert) => Number(cert.questionCount) > 0);
    if (!ready.length) {
      const empty = document.createElement("div");
      empty.className = "card";
      empty.innerHTML = "<h1>Start certification</h1>" +
        "<p>None of the certifications have questions yet. An admin needs to add questions before a manager can start one.</p>";
      root.append(back, empty);
      return;
    }
    const certs = ready.map((cert) =>
      '<option value="' + escapeHtml(cert.certId) + '">' + escapeHtml(cert.name) + "</option>"
    ).join("");
    card.innerHTML =
      "<h1>Start certification</h1>" +
      '<p class="muted">Certifier: ' + escapeHtml(data.certifierName || "") + " · Date: " + escapeHtml(data.today || "") + " (America/Chicago)</p>" +
      '<label for="certFirst">First name</label><input id="certFirst" type="text" required>' +
      '<label for="certLast">Last name</label><input id="certLast" type="text" required>' +
      '<label for="certStore">Store</label><select id="certStore" required><option value="">Select a store…</option>' + stores + "</select>" +
      '<label for="certPick">Certification</label><select id="certPick" required><option value="">Select a certification…</option>' + certs + "</select>" +
      '<p><button type="submit">Begin</button></p><p id="certStartStatus" class="muted"></p>';
    const certStore = card.querySelector("#certStore");
    if (certStore) certStore.addEventListener("change", () => announceStoreFocus(certStore.value));
    card.addEventListener("submit", async (event) => {
      event.preventDefault();
      const status = document.getElementById("certStartStatus");
      status.textContent = "Starting…";
      try {
        const result = await api("startCertSession", {
          employeeFirst: document.getElementById("certFirst").value.trim(),
          employeeLast: document.getElementById("certLast").value.trim(),
          store: document.getElementById("certStore").value,
          certId: document.getElementById("certPick").value,
        });
        runState = { answers: {}, index: 0 };
        goHash("#/certifications/session/" + encodeURIComponent(result.session.sessionId));
      } catch (err) {
        status.className = "error";
        status.textContent = err.message;
      }
    });
    root.append(back, card);
  } catch (err) {
    root.innerHTML = "<h1>Start certification</h1><p class=\"error\">" + escapeHtml(err.message) + "</p>";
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
    card.appendChild(row);
    root.appendChild(card);
  } catch (err) {
    root.innerHTML = "<p class=\"error\">" + escapeHtml(err.message) + "</p>";
  }
}

export async function renderCertBuilder(route) {
  const root = box("certBuilderBox");
  if (!root) return;
  root.innerHTML = "<h1>Manage certifications</h1><p class=\"muted\">Loading…</p>";
  try {
    const data = await api("listCertBuilder");
    drawBuilder(root, data.templates || [], route || {});
  } catch (err) {
    root.innerHTML = "<h1>Manage certifications</h1><p class=\"error\">" + escapeHtml(err.message) + "</p>";
  }
}

function drawBuilder(root, templates, focus) {
  root.innerHTML = "";
  const nav = document.createElement("p");
  nav.className = "nav-row";
  nav.innerHTML = '<a class="button secondary" href="#/builder" data-nav="builder">Audits</a>' +
    '<a class="button" href="#/builder/certifications" data-nav="cert-builder">Certifications</a>';
  root.appendChild(nav);
  const heading = document.createElement("h1");
  heading.textContent = "Manage certifications";
  const importBtn = document.createElement("button");
  importBtn.type = "button";
  importBtn.className = "secondary";
  importBtn.textContent = "Import from legacy Certifications tab";
  importBtn.addEventListener("click", async () => {
    importBtn.disabled = true;
    try {
      const result = await api("importLegacyCertifications");
      window.alert(result.message || "Imported.");
      renderCertBuilder();
    } catch (err) {
      window.alert(err.message);
      importBtn.disabled = false;
    }
  });
  root.append(heading, importBtn);
  templates.forEach((template) => root.appendChild(templateEditor(template, focus)));
  const targetId = focus && focus.questionId;
  if (targetId) {
    const rows = root.querySelectorAll("[data-question-id]");
    rows.forEach((row) => {
      if (row.getAttribute("data-question-id") !== targetId) return;
      row.classList.add("cert-report-focus");
      if (row.scrollIntoView) row.scrollIntoView({ block: "center" });
    });
  }
  const create = document.createElement("form");
  create.className = "card";
  create.innerHTML = "<strong>New certification</strong><p><input id=\"newCertName\" type=\"text\" placeholder=\"Certification name\"></p>" +
    "<button type=\"submit\">Create</button>";
  create.addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = document.getElementById("newCertName").value.trim();
    if (!name) return;
    try {
      await api("saveCertTemplate", { name, active: true });
      renderCertBuilder();
    } catch (err) {
      window.alert(err.message);
    }
  });
  root.appendChild(create);
  root.appendChild(uploadCard(templates));
}

function templateEditor(template, focus) {
  const card = document.createElement("div");
  card.className = "card";
  const name = document.createElement("input");
  name.type = "text";
  name.value = template.name || "";
  const active = document.createElement("label");
  active.className = "hide-closed";
  const check = document.createElement("input");
  check.type = "checkbox";
  check.checked = template.active !== false;
  active.append(check, document.createTextNode(" Active"));
  const save = document.createElement("button");
  save.type = "button";
  save.textContent = "Save name";
  save.addEventListener("click", async () => {
    try {
      await api("saveCertTemplate", { certId: template.certId, name: name.value.trim(), active: check.checked });
      renderCertBuilder();
    } catch (err) {
      window.alert(err.message);
    }
  });
  card.append(name, active, save);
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
  const questions = (template.questions || []).slice();
  const list = document.createElement("div");
  const drawQuestions = () => {
    list.innerHTML = "";
    questions.forEach((question, index) => {
      const row = document.createElement("div");
      row.className = "past-due-item";
      row.dataset.questionId = question.questionId || "";
      if (focus && focus.questionId && focus.questionId === question.questionId) row.classList.add("cert-report-focus");
      const q = document.createElement("textarea");
      q.value = question.question || "";
      q.placeholder = "Question";
      const a = document.createElement("textarea");
      a.value = question.answer || "";
      a.placeholder = "Answer key";
      const needs = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = !!question.needsText;
      needs.append(box, document.createTextNode(" Needs text box"));
      q.addEventListener("input", () => { question.question = q.value; });
      a.addEventListener("input", () => { question.answer = a.value; });
      box.addEventListener("change", () => { question.needsText = box.checked; });
      const controls = document.createElement("div");
      controls.className = "nav-row";
      const up = document.createElement("button");
      up.type = "button";
      up.className = "secondary";
      up.textContent = "Up";
      up.disabled = index === 0;
      up.addEventListener("click", () => {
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
      row.append(q, a, needs, controls);
      const openForQuestion = Number(question.openReportCount) || 0;
      if (openForQuestion) {
        const badge = document.createElement("span");
        badge.className = "cert-report-badge";
        badge.textContent = openForQuestion + (openForQuestion === 1 ? " open report" : " open reports");
        row.appendChild(badge);
      }
      list.appendChild(row);
    });
  };
  drawQuestions();
  const add = document.createElement("button");
  add.type = "button";
  add.className = "secondary";
  add.textContent = "Add question";
  add.addEventListener("click", () => {
    questions.push({ questionId: "", question: "", answer: "", needsText: false });
    drawQuestions();
  });
  const saveQs = document.createElement("button");
  saveQs.type = "button";
  saveQs.textContent = "Save questions";
  saveQs.addEventListener("click", async () => {
    try {
      await api("saveCertQuestions", { certId: template.certId, questions });
      renderCertBuilder();
    } catch (err) {
      window.alert(err.message);
    }
  });
  card.append(list, add, document.createTextNode(" "), saveQs, reportsPanel(template));
  return card;
}

function reportsPanel(template) {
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
    item.dataset.questionId = report.questionId || "";
    const heading = document.createElement("p");
    heading.textContent = report.question || "Question";
    const meta = document.createElement("p");
    meta.className = "muted";
    const who = report.reporterName || report.reporterEmail || "Someone";
    meta.textContent = (report.status === "resolved" ? "Resolved" : "Open") +
      " · " + (report.reason || "") +
      " · " + who +
      (report.store ? " · " + report.store : "") +
      (report.createdAt ? " · " + report.createdAt : "");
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
        resolve.disabled = true;
        try {
          await api("resolveCertReport", { reportId: report.reportId });
          renderCertBuilder();
        } catch (err) {
          resolve.disabled = false;
          window.alert(err.message);
        }
      });
      item.appendChild(resolve);
    }
    wrap.appendChild(item);
  });
  return wrap;
}

function uploadCard(templates) {
  const card = document.createElement("div");
  card.className = "card";
  card.innerHTML = "<strong>Upload questions</strong>" +
    '<p class="muted">Word (.docx), CSV, or text. You can fix the preview before it is saved.</p>' +
    '<label>Put them on <select id="certUploadTarget"><option value="">A new certification…</option></select></label>' +
    '<p><input id="certUploadName" type="text" placeholder="New certification name"></p>' +
    '<p><input id="certUploadFile" type="file" accept=".docx,.csv,.txt,text/plain,text/csv"></p>' +
    '<div id="certPreview"></div>';
  const select = card.querySelector("#certUploadTarget");
  templates.forEach((template) => {
    const option = document.createElement("option");
    option.value = template.certId;
    option.textContent = template.name;
    select.appendChild(option);
  });
  let parsed = [];
  const preview = card.querySelector("#certPreview");
  const drawPreview = () => {
    preview.innerHTML = "";
    if (!parsed.length) return;
    const table = document.createElement("div");
    parsed.forEach((item, index) => {
      const row = document.createElement("div");
      row.className = "past-due-item";
      const q = document.createElement("textarea");
      q.value = item.question;
      const a = document.createElement("textarea");
      a.value = item.answer;
      const needs = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = !!item.needsText;
      needs.append(box, document.createTextNode(" Needs text box"));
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
      try {
        let certId = select.value;
        if (!certId) {
          const name = card.querySelector("#certUploadName").value.trim();
          if (!name) {
            window.alert("Name the certification, or pick an existing one.");
            return;
          }
          const created = await api("saveCertTemplate", { name, active: true });
          certId = created.certId;
        }
        await api("saveCertQuestions", {
          certId,
          questions: parsed.map((item) => ({
            question: item.question,
            answer: item.answer,
            needsText: !!item.needsText,
          })),
        });
        renderCertBuilder();
      } catch (err) {
        window.alert(err.message);
      }
    });
    preview.append(table, save);
  };
  card.querySelector("#certUploadFile").addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      parsed = await parseCertUpload(file.name, buffer);
      if (!parsed.length) window.alert("No questions were found. Check the file and try again.");
      if (!select.value && !card.querySelector("#certUploadName").value) {
        card.querySelector("#certUploadName").value = file.name.replace(/\.(docx|csv|txt)$/i, "");
      }
      drawPreview();
    } catch (err) {
      window.alert(err.message);
    }
  });
  return card;
}
