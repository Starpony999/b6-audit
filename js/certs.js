import { api } from "./api.js";
import { escapeHtml } from "./audit-ui.js";
import { parseCertUpload } from "./cert-import.js";
import { scopeViewData } from "./profile.js";
import { announceStoreFocus } from "./theme.js";
import { canUseCerts, isAdmin, storeChoiceLabel } from "./roles.js";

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
    root.innerHTML = "<h1>Certifications</h1><p class=\"muted\">Only a manager, gm, or admin can open certifications.</p>";
    return;
  }
  const screen = route.certScreen || "list";
  if (screen === "start") return renderStart(root, user);
  if (screen === "run") return renderRun(root, route.sessionId);
  if (screen === "results") return renderResults(root, route.sessionId);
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
        group.forEach((session) => list.appendChild(sessionCard(session)));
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

function sessionCard(session) {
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
  const exp = document.createElement("button");
  exp.type = "button";
  exp.className = "secondary";
  exp.textContent = "Export to Google Doc";
  exp.addEventListener("click", () => exportDoc(session.sessionId, card));
  row.append(open, exp);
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
      const saved = runState.answers[question.questionId] || { isCorrect: null, textResponse: "", show: false };
      root.innerHTML = "";
      const card = document.createElement("div");
      card.className = "card cert-card";
      const progress = document.createElement("p");
      progress.className = "muted";
      progress.textContent = data.session.employeeFirst + " " + data.session.employeeLast + " · " + data.session.certName +
        " · Question " + (index + 1) + " of " + questions.length;
      const text = document.createElement("h2");
      text.textContent = question.question;
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "secondary";
      toggle.textContent = saved.show ? "Hide answer" : "Show answer";
      const answer = document.createElement("p");
      answer.className = "cert-answer";
      answer.hidden = !saved.show || !question.answer;
      answer.textContent = question.answer || "No answer key on this question.";
      toggle.hidden = !question.answer;
      toggle.addEventListener("click", () => {
        saved.show = !saved.show;
        runState.answers[question.questionId] = saved;
        draw();
      });
      const choices = document.createElement("div");
      choices.className = "nav-row";
      ["Correct", "Incorrect"].forEach((label) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = label === "Incorrect" ? "secondary" : "";
        if ((label === "Correct" && saved.isCorrect === true) || (label === "Incorrect" && saved.isCorrect === false)) {
          button.classList.add("cert-picked");
        }
        button.textContent = label;
        button.addEventListener("click", () => {
          saved.isCorrect = label === "Correct";
          runState.answers[question.questionId] = saved;
          draw();
        });
        choices.appendChild(button);
      });
      card.append(progress, text, toggle, answer, choices);
      if (question.needsText) {
        const area = document.createElement("textarea");
        area.className = "cert-text";
        area.placeholder = "Written response";
        area.value = saved.textResponse || "";
        area.addEventListener("input", () => {
          saved.textResponse = area.value;
          runState.answers[question.questionId] = saved;
        });
        card.appendChild(area);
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
      next.addEventListener("click", async () => {
        if (saved.isCorrect == null) {
          window.alert("Mark the question Correct or Incorrect.");
          return;
        }
        runState.answers[question.questionId] = saved;
        if (index < questions.length - 1) {
          runState.index += 1;
          draw();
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
      card.appendChild(nav);
      root.appendChild(card);
    };
    draw();
  } catch (err) {
    root.innerHTML = "<p class=\"error\">" + escapeHtml(err.message) + "</p>";
  }
}

async function renderResults(root, sessionId) {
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
    if ((data.missed || []).length) {
      const missed = document.createElement("div");
      missed.innerHTML = "<strong>Missed questions</strong>";
      data.missed.forEach((question) => {
        const line = document.createElement("p");
        line.textContent = question.question;
        missed.appendChild(line);
      });
      card.appendChild(missed);
    }
    const row = document.createElement("div");
    row.className = "nav-row";
    if (session.status !== "passed") {
      const override = document.createElement("button");
      override.type = "button";
      override.textContent = "Pass anyway (override)";
      override.addEventListener("click", async () => {
        if (!window.confirm("Mark this certification Passed even though the score is under 100%?")) return;
        try {
          await api("overrideCertPass", { sessionId });
          renderResults(root, sessionId);
        } catch (err) {
          window.alert(err.message);
        }
      });
      const retake = document.createElement("button");
      retake.type = "button";
      retake.className = "secondary";
      retake.textContent = "Retake missed questions";
      retake.addEventListener("click", () => {
        runState = { answers: {}, index: 0 };
        goHash("#/certifications/session/" + encodeURIComponent(sessionId));
      });
      row.append(override, retake);
    }
    const exp = document.createElement("button");
    exp.type = "button";
    exp.className = "secondary";
    exp.textContent = "Export to Google Doc";
    exp.addEventListener("click", () => exportDoc(sessionId, card));
    const list = document.createElement("a");
    list.className = "button secondary";
    list.href = "#/certifications";
    list.dataset.nav = "certs";
    list.textContent = "Back to list";
    row.append(exp, list);
    card.appendChild(row);
    root.appendChild(card);
  } catch (err) {
    root.innerHTML = "<p class=\"error\">" + escapeHtml(err.message) + "</p>";
  }
}

export async function renderCertBuilder() {
  const root = box("certBuilderBox");
  if (!root) return;
  root.innerHTML = "<h1>Manage certifications</h1><p class=\"muted\">Loading…</p>";
  try {
    const data = await api("listCertBuilder");
    drawBuilder(root, data.templates || []);
  } catch (err) {
    root.innerHTML = "<h1>Manage certifications</h1><p class=\"error\">" + escapeHtml(err.message) + "</p>";
  }
}

function drawBuilder(root, templates) {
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
  templates.forEach((template) => root.appendChild(templateEditor(template)));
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

function templateEditor(template) {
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
  const questions = (template.questions || []).slice();
  const list = document.createElement("div");
  const drawQuestions = () => {
    list.innerHTML = "";
    questions.forEach((question, index) => {
      const row = document.createElement("div");
      row.className = "past-due-item";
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
  card.append(list, add, document.createTextNode(" "), saveQs);
  return card;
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
