import { escapeHtml } from "./audit-ui.js";
import { chicagoDateKey } from "./home-layout.js";

const RANCH = { WPR: true, CPR: true };
const ZIGGIS = { WZ: true, SPZ: true };

export function brandForStore(store) {
  const code = String(store || "").toUpperCase();
  if (RANCH[code]) {
    return {
      id: "ranch",
      name: "Pizza Ranch",
      logo: "assets/logo-pizza-ranch.png",
      logoAlt: "Pizza Ranch",
      color: "#AD1F2A",
      onColor: "#F0E4D1",
    };
  }
  if (ZIGGIS[code]) {
    return {
      id: "ziggis",
      name: "Ziggi's Coffee",
      logo: "assets/logo-ziggis.png",
      logoAlt: "Ziggi's Coffee",
      color: "#4B96AB",
      onColor: "#FFFFFF",
    };
  }
  return {
    id: "b6",
    name: "B6 Management",
    logo: "assets/b6-logo.png",
    logoAlt: "B6 Management Group",
    color: "#451C1D",
    onColor: "#F0E5D1",
  };
}

export function reportFileName(store, title, when) {
  const day = chicagoDateKey(when || new Date());
  return [cleanFilePart(store || "Audit"), cleanFilePart(title || "Checklist"), day]
    .filter(Boolean)
    .join(" - ");
}

function cleanFilePart(value) {
  return String(value || "")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

function chicagoStamp(when) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(when || new Date());
}

function answerLabel(type, answer) {
  const raw = String(answer || "").trim();
  if (!raw) return "Unanswered";
  if (String(type || "").toLowerCase() === "yesno") {
    if (raw.toLowerCase() === "yes") return "Yes";
    if (raw.toLowerCase() === "no") return "No";
  }
  return raw;
}

function outcomeOf(line, scored) {
  if (!line || line.unanswered || !String(line.answer || "").trim()) return "unanswered";
  if (!scored || line.pointsEarned == null || line.maxPoints == null) return "answered";
  return Number(line.pointsEarned) < Number(line.maxPoints) ? "fail" : "pass";
}

function photoList(questionId, mediaUrls, input) {
  const urls = [];
  const seen = {};
  function add(url, missing) {
    const key = url || ("missing:" + urls.length);
    if (seen[key]) return;
    seen[key] = true;
    urls.push({ url: url || "", missing: !url || missing });
  }
  const files = (input.media && input.media[questionId]) || [];
  files.forEach((file) => {
    const key = file && file.objectKey;
    const signed = key && input.photoUrls && input.photoUrls[key];
    const preview = file && String(file.mimeType || "").startsWith("image/") ? file.previewUrl : "";
    if (file && file.mimeType && String(file.mimeType).startsWith("video/")) {
      add("", true);
      return;
    }
    add(signed || preview || "", !(signed || preview));
  });
  String(mediaUrls || "").split("|").filter(Boolean).forEach((key) => {
    const signed = input.photoUrls && input.photoUrls[key];
    add(signed || "", !signed);
  });
  return urls;
}

export function buildAuditReport(input) {
  const audit = input.audit || {};
  const result = input.result || null;
  const when = input.now || new Date();
  const serverLines = result && Array.isArray(result.reportLines) ? result.reportLines : null;
  const detailed = !!(serverLines && serverLines.length);
  const source = serverLines || (audit.questions || []).map((question) => {
    const saved = (input.answers && input.answers[question.questionId]) || {};
    return {
      questionId: question.questionId,
      section: question.section || "",
      text: question.text || "",
      type: question.type || "",
      answer: saved.answer || "",
      note: saved.note || "",
      pointsEarned: null,
      maxPoints: null,
      unanswered: !String(saved.answer || "").trim(),
      todoTitle: "",
      mediaUrls: "",
    };
  });
  const lines = source.map((line) => {
    const outcome = outcomeOf(line, detailed);
    const todo = String(line.todoTitle || "").trim();
    const candidate = ((result && result.todoCandidates) || []).find((item) => String(item.questionId) === String(line.questionId));
    return {
      questionId: String(line.questionId || ""),
      section: String(line.section || "").trim() || "General",
      text: String(line.text || line.questionText || "Item"),
      type: String(line.type || ""),
      answer: String(line.answer || ""),
      answerLabel: answerLabel(line.type, line.answer),
      note: String(line.note || (candidate && candidate.details) || ""),
      outcome,
      pointsEarned: line.pointsEarned == null ? null : Number(line.pointsEarned),
      maxPoints: line.maxPoints == null ? null : Number(line.maxPoints),
      todoTitle: todo || (candidate && outcome === "fail" ? String(candidate.title || "") : ""),
      photos: photoList(line.questionId, line.mediaUrls || (candidate && candidate.mediaUrls) || "", input),
    };
  });
  const counts = { passed: 0, failed: 0, unanswered: 0, answered: 0 };
  lines.forEach((line) => {
    if (line.outcome === "pass") counts.passed += 1;
    else if (line.outcome === "fail") counts.failed += 1;
    else if (line.outcome === "unanswered") counts.unanswered += 1;
    else counts.answered += 1;
  });
  const score = result && result.score != null ? Number(result.score) : null;
  const maxScore = result && result.maxScore != null ? Number(result.maxScore) : null;
  const pct = score != null && maxScore ? Math.round((score * 100) / maxScore) : (score != null && maxScore === 0 ? 100 : null);
  const store = String(audit.store || (result && result.store) || "").toUpperCase();
  const title = String(audit.templateName || "Checklist");
  return {
    auditId: String(audit.auditId || (result && result.auditId) || ""),
    title,
    store,
    storeLabel: String(audit.storeLabel || store),
    auditorName: String(input.auditorName || (result && result.auditorEmail) || ""),
    status: result && Array.isArray(result.reportLines) ? "Submitted" : "In progress - not submitted",
    scored: detailed || (score != null && maxScore != null),
    detailed,
    score,
    maxScore,
    pct,
    counts,
    failed: lines.filter((line) => line.outcome === "fail"),
    sections: groupLines(lines),
    brand: brandForStore(store),
    whenLabel: chicagoStamp(when),
    generatedLabel: chicagoStamp(when),
    fileName: reportFileName(store, title, when),
    todosCreated: !!input.todosCreated,
  };
}

function groupLines(lines) {
  const order = [];
  const map = {};
  lines.forEach((line) => {
    if (!map[line.section]) {
      map[line.section] = [];
      order.push(line.section);
    }
    map[line.section].push(line);
  });
  return order.map((name) => ({ name, lines: map[name] }));
}

function badge(line) {
  const label = line.outcome === "unanswered" ? "Unanswered" : line.answerLabel;
  return '<span class="audit-report-badge ' + line.outcome + '">' + escapeHtml(label) + "</span>";
}

function pointsText(line) {
  if (line.pointsEarned == null || line.maxPoints == null) return "";
  return '<span class="audit-report-points">' + escapeHtml(String(line.pointsEarned)) + " / " + escapeHtml(String(line.maxPoints)) + "</span>";
}

function photosHtml(photos) {
  if (!photos || !photos.length) return "";
  return '<div class="audit-report-photos">' + photos.map((photo) => {
    if (!photo.url) return '<p class="audit-report-missing">Photo unavailable</p>';
    return '<img src="' + escapeHtml(photo.url) + '" alt="Attached photo" onerror="this.replaceWith(Object.assign(document.createElement(\'p\'),{className:\'audit-report-missing\',textContent:\'Photo unavailable\'}))">';
  }).join("") + "</div>";
}

export function renderAuditReportHtml(report) {
  const brand = report.brand;
  const scoreBlock = report.scored && report.pct != null
    ? '<div class="audit-report-score"><strong>' + escapeHtml(String(report.pct)) + '%</strong><span>' +
      escapeHtml(String(report.score)) + " / " + escapeHtml(String(report.maxScore)) + " points</span></div>"
    : '<div class="audit-report-score"><strong>Not scored</strong><span>In progress</span></div>';
  const summary = report.detailed
    ? "Passed " + report.counts.passed + " · Failed " + report.counts.failed + " · Unanswered " + report.counts.unanswered
    : "Answered " + report.counts.answered + " · Unanswered " + report.counts.unanswered;
  const attention = report.failed.length
    ? '<section class="audit-report-card audit-report-attention"><h2>Items needing attention</h2>' +
      report.failed.map((line) => (
        "<p><strong>" + escapeHtml(line.text) + "</strong> · " + escapeHtml(line.section) +
        (line.note ? "<br>Note: " + escapeHtml(line.note) : "") +
        (line.todoTitle ? "<br>" + (report.todosCreated ? "Follow-up to-do: " : "Follow-up to create: ") + escapeHtml(line.todoTitle) : "") +
        "</p>"
      )).join("") + "</section>"
    : "";
  const sections = report.sections.map((section) => (
    '<section class="audit-report-section"><h2>' + escapeHtml(section.name) + "</h2>" +
    section.lines.map((line) => (
      '<article class="audit-report-q audit-report-card">' +
      "<header><strong>" + escapeHtml(line.text) + "</strong>" + badge(line) + pointsText(line) + "</header>" +
      (line.note ? "<p>Note: " + escapeHtml(line.note) + "</p>" : "") +
      (line.todoTitle ? "<p>" + (report.todosCreated ? "Follow-up to-do: " : "Follow-up to create: ") + escapeHtml(line.todoTitle) + "</p>" : "") +
      photosHtml(line.photos) +
      "</article>"
    )).join("") + "</section>"
  )).join("");
  return '<article class="audit-report brand-' + brand.id + '">' +
    '<header class="audit-report-head" style="background:' + brand.color + ";color:" + brand.onColor + '">' +
    '<img src="' + escapeHtml(brand.logo) + '" alt="' + escapeHtml(brand.logoAlt) + '">' +
    "<div><h1>" + escapeHtml(report.title) + "</h1>" +
    "<p>" + escapeHtml(report.storeLabel || report.store) + " · " + escapeHtml(report.whenLabel) + "</p>" +
    "<p>" + escapeHtml(report.auditorName || "Auditor") + " · " + escapeHtml(report.status) + "</p></div>" +
    scoreBlock +
    "</header>" +
    '<section class="audit-report-card audit-report-summary"><strong>' + escapeHtml(summary) + "</strong>" +
    (report.scored ? "<span>" + escapeHtml(String(report.score)) + " of " + escapeHtml(String(report.maxScore)) + " points</span>" : "") +
    "</section>" +
    attention +
    sections +
    '<footer class="audit-report-foot">' + escapeHtml(report.storeLabel || report.store) +
    " · Audit " + escapeHtml(report.auditId || "") +
    " · Generated " + escapeHtml(report.generatedLabel) + "</footer></article>";
}
