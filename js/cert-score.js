export function scoreCertification(questions, attempts) {
  const latest = {};
  (attempts || []).forEach((attempt) => {
    const number = Number(attempt.attemptNumber) || 0;
    (attempt.answers || []).forEach((answer) => {
      const id = String(answer.questionId || "");
      if (!id) return;
      const prev = latest[id];
      if (!prev || number >= prev.attempt) {
        latest[id] = { attempt: number, correct: !!answer.isCorrect };
      }
    });
  });
  const list = questions || [];
  const missed = [];
  let correct = 0;
  list.forEach((question) => {
    const id = String(question.questionId || question.question_id || "");
    if (latest[id] && latest[id].correct) correct += 1;
    else missed.push(question);
  });
  const total = list.length;
  let scorePct = 0;
  if (total > 0) {
    scorePct = correct === total ? 100 : Math.min(99, Math.round((correct * 100) / total));
  }
  return {
    correctCount: correct,
    totalCount: total,
    scorePct,
    missed,
    status: scorePct === 100 ? "passed" : "needs_retake",
  };
}

export function questionsForRetake(questions, attempts) {
  if (!attempts || !attempts.length) return (questions || []).slice();
  return scoreCertification(questions, attempts).missed;
}

export function applyPassOverride(score) {
  return {
    correctCount: score.correctCount,
    totalCount: score.totalCount,
    scorePct: score.scorePct,
    missed: score.missed,
    status: "passed",
    passedOverride: true,
  };
}

export const CERT_NOTES_REQUIRED_MESSAGE = "Notes are required for this question.";

export const CERT_REPORT_REASONS = [
  { id: "irrelevant", label: "Question is irrelevant" },
  { id: "answer_changed", label: "Answer has changed" },
  { id: "other", label: "Something else" },
];

export function answerKeyBlank(question) {
  if (!question || question.answer == null) return true;
  return !String(question.answer).trim();
}

export function certifierNotesMissing(question, notes) {
  return answerKeyBlank(question) && !String(notes == null ? "" : notes).trim();
}

export function firstCertNotesGap(questions, answersById) {
  const list = questions || [];
  const map = answersById || {};
  for (let i = 0; i < list.length; i += 1) {
    const question = list[i] || {};
    const saved = map[question.questionId] || {};
    if (certifierNotesMissing(question, saved.notes)) return i;
  }
  return -1;
}

export function notesForCertQuestion(attempts, questionId) {
  const id = String(questionId || "");
  const found = [];
  (attempts || []).forEach((attempt) => {
    (attempt.answers || []).forEach((answer) => {
      if (String(answer.questionId || "") !== id) return;
      const notes = String(answer.notes == null ? "" : answer.notes).trim();
      if (!notes) return;
      found.push({
        attemptNumber: Number(attempt.attemptNumber) || 0,
        notes,
      });
    });
  });
  return found;
}

export function certNotesLabel(entry, count) {
  if (Number(count) > 1) return "Certifier notes (attempt " + (entry ? entry.attemptNumber : "") + ")";
  return "Certifier notes";
}

export function certReportReason(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return null;
  return CERT_REPORT_REASONS.find((reason) => reason.id === raw || reason.label.toLowerCase() === raw) || null;
}

export function certReportFormError(reason, details) {
  const errors = {};
  if (!certReportReason(reason)) errors.reason = "Choose why you're reporting this question.";
  if (!String(details == null ? "" : details).trim()) {
    errors.details = "Add a few details so an admin knows what to look at.";
  }
  return errors;
}

export function certBuilderLink(certId, questionId) {
  const params = [];
  if (certId) params.push("cert=" + encodeURIComponent(String(certId)));
  if (questionId) params.push("question=" + encodeURIComponent(String(questionId)));
  return "#/builder/certifications" + (params.length ? "?" + params.join("&") : "");
}
