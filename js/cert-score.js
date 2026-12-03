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
