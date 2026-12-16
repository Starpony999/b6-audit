import test from "node:test";
import assert from "node:assert/strict";
import { buildAuditReport, brandForStore, renderAuditReportHtml, reportFileName } from "../js/audit-report.js";

const when = new Date("2026-12-11T15:00:00.000Z");

const audit = {
  auditId: "audit-1",
  store: "WPR",
  storeLabel: "Pizza Ranch Wentzville",
  templateName: "Opening Checklist",
  questions: [
    { questionId: "q1", section: "Lobby", text: "Mats clean?", type: "yesno" },
    { questionId: "q2", section: "Lobby", text: "Glass <ok>?", type: "yesno" },
    { questionId: "q3", section: "Kitchen", text: "Temps", type: "multiple" },
  ],
};

test("a scored report counts failures, names the file, and escapes text", () => {
  const report = buildAuditReport({
    audit,
    auditorName: "Abbey Stone",
    now: when,
    todosCreated: true,
    photoUrls: { "audits/photo.jpg": "https://files.example/photo.jpg" },
    result: {
      score: 5,
      maxScore: 15,
      auditId: "audit-1",
      reportLines: [
        { questionId: "q1", section: "Lobby", text: "Mats clean?", type: "yesno", answer: "yes", note: "", pointsEarned: 5, maxPoints: 5, failed: false, unanswered: false, todoTitle: "", mediaUrls: "" },
        { questionId: "q2", section: "Lobby", text: "Glass <ok>?", type: "yesno", answer: "no", note: "Crack & chip", pointsEarned: 0, maxPoints: 5, failed: true, unanswered: false, todoTitle: "Replace glass", mediaUrls: "audits/photo.jpg" },
        { questionId: "q3", section: "Kitchen", text: "Temps", type: "multiple", answer: "", note: "", pointsEarned: 0, maxPoints: 5, failed: false, unanswered: true, todoTitle: "", mediaUrls: "" },
      ],
    },
  });
  assert.equal(report.fileName, "WPR - Opening Checklist - 2026-12-11");
  assert.equal(report.pct, 33);
  assert.equal(report.counts.passed, 1);
  assert.equal(report.counts.failed, 1);
  assert.equal(report.counts.unanswered, 1);
  assert.equal(report.failed.length, 1);
  assert.equal(report.failed[0].todoTitle, "Replace glass");
  assert.equal(report.brand.id, "ranch");
  assert.equal(report.sections.length, 2);
  const html = renderAuditReportHtml(report);
  assert.match(html, /Items needing attention/);
  assert.match(html, /Follow-up to-do: Replace glass/);
  assert.match(html, /Glass &lt;ok&gt;\?/);
  assert.match(html, /Crack &amp; chip/);
  assert.doesNotMatch(html, /Glass <ok>/);
  assert.match(html, /src="https:\/\/files\.example\/photo\.jpg"/);
  assert.match(html, /onerror=/);
  assert.match(html, /assets\/logo-pizza-ranch\.png/);
  assert.match(html, /33%/);
  assert.match(html, /5 \/ 5/);
  assert.match(html, /Audit audit-1/);
});

test("an in-progress report does not invent pass or fail", () => {
  const report = buildAuditReport({
    audit: Object.assign({}, audit, { store: "WZ", storeLabel: "Ziggi's Coffee Wentzville" }),
    auditorName: "Sam",
    now: when,
    answers: {
      q1: { answer: "yes", note: "" },
      q2: { answer: "", note: "" },
    },
    media: { q1: [{ objectKey: "k1", mimeType: "image/jpeg", previewUrl: "blob:preview" }] },
  });
  assert.equal(report.status, "In progress - not submitted");
  assert.equal(report.scored, false);
  assert.equal(report.counts.answered, 1);
  assert.equal(report.counts.unanswered, 2);
  assert.equal(report.failed.length, 0);
  assert.equal(report.brand.logo, "assets/logo-ziggis.png");
  assert.equal(report.brand.color, "#4B96AB");
  assert.equal(report.brand.onColor, "#FFFFFF");
  const html = renderAuditReportHtml(report);
  assert.match(html, /In progress - not submitted/);
  assert.doesNotMatch(html, /Submitted/);
  assert.match(html, /Not scored/);
  assert.match(html, /Answered 1/);
  assert.doesNotMatch(html, /Items needing attention/);
  assert.match(html, /src="blob:preview"/);
});

test("filenames drop characters that break a save dialog, and brands follow the store", () => {
  assert.equal(reportFileName("CPR", "Opening / Checklist?", when), "CPR - Opening Checklist - 2026-12-11");
  assert.equal(reportFileName("", 'Bad:name*"|', when), "Audit - Bad name - 2026-12-11");
  assert.equal(brandForStore("SPZ").id, "ziggis");
  assert.equal(brandForStore("CPR").color, "#AD1F2A");
  assert.equal(brandForStore("").id, "b6");
  assert.equal(brandForStore("HQ").logo, "assets/b6-logo.png");
});

test("a missing photo is labeled instead of a broken image", () => {
  const report = buildAuditReport({
    audit,
    now: when,
    result: {
      score: 0,
      maxScore: 5,
      reportLines: [
        { questionId: "q1", section: "Lobby", text: "Mats", type: "yesno", answer: "no", note: "", pointsEarned: 0, maxPoints: 5, failed: true, unanswered: false, todoTitle: "", mediaUrls: "audits/gone.jpg" },
      ],
    },
  });
  const html = renderAuditReportHtml(report);
  assert.match(html, /Photo unavailable/);
  assert.doesNotMatch(html, /src="audits\/gone\.jpg"/);
});
