import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { createHarness, objectsFrom } from './gas-harness.js';
import {
  CERT_NOTES_REQUIRED_MESSAGE,
  applyPassOverride,
  answerKeyBlank,
  certBuilderLink,
  certNotesLabel,
  certReportFormError,
  certifierNotesMissing,
  firstCertNotesGap,
  notesForCertQuestion,
  questionsForRetake,
  scoreCertification,
} from '../js/cert-score.js';
import { parseCertCsv, parseCertText, textFromDocumentXml, textFromDocx } from '../js/cert-import.js';

const questions = [
  { questionId: 'q1', question: 'Greet?' },
  { questionId: 'q2', question: 'Temp?' },
  { questionId: 'q3', question: 'Hold?' },
];

test('a perfect score passes and anything missed needs a retake', () => {
  const perfect = scoreCertification(questions, [{
    attemptNumber: 1,
    answers: [
      { questionId: 'q1', isCorrect: true },
      { questionId: 'q2', isCorrect: true },
      { questionId: 'q3', isCorrect: true },
    ],
  }]);
  assert.equal(perfect.scorePct, 100);
  assert.equal(perfect.status, 'passed');
  assert.equal(perfect.missed.length, 0);

  const partial = scoreCertification(questions, [{
    attemptNumber: 1,
    answers: [
      { questionId: 'q1', isCorrect: true },
      { questionId: 'q2', isCorrect: false },
      { questionId: 'q3', isCorrect: false },
    ],
  }]);
  assert.equal(partial.scorePct, 33);
  assert.equal(partial.status, 'needs_retake');
  assert.deepEqual(questionsForRetake(questions, [{
    attemptNumber: 1,
    answers: partial.missed.map(() => ({ questionId: 'q1', isCorrect: true })).concat([
      { questionId: 'q2', isCorrect: false },
      { questionId: 'q3', isCorrect: false },
    ]),
  }]).map((q) => q.questionId), ['q2', 'q3']);

  const override = applyPassOverride(partial);
  assert.equal(override.status, 'passed');
  assert.equal(override.passedOverride, true);
  assert.equal(override.scorePct, 33);
});

test('a retake keeps earlier correct answers and only asks what was missed', () => {
  const first = [{
    attemptNumber: 1,
    answers: [
      { questionId: 'q1', isCorrect: true },
      { questionId: 'q2', isCorrect: false },
      { questionId: 'q3', isCorrect: false },
    ],
  }];
  assert.deepEqual(questionsForRetake(questions, first).map((q) => q.questionId), ['q2', 'q3']);
  const after = scoreCertification(questions, first.concat([{
    attemptNumber: 2,
    answers: [
      { questionId: 'q2', isCorrect: true },
      { questionId: 'q3', isCorrect: false },
    ],
  }]));
  assert.equal(after.correctCount, 2);
  assert.equal(after.scorePct, 67);
  assert.equal(after.status, 'needs_retake');
  assert.deepEqual(after.missed.map((q) => q.questionId), ['q3']);
  const done = scoreCertification(questions, first.concat([
    { attemptNumber: 2, answers: [{ questionId: 'q2', isCorrect: true }, { questionId: 'q3', isCorrect: false }] },
    { attemptNumber: 3, answers: [{ questionId: 'q3', isCorrect: true }] },
  ]));
  assert.equal(done.scorePct, 100);
  assert.equal(done.status, 'passed');
});

test('certifier notes are required only when the answer key is blank', () => {
  assert.equal(CERT_NOTES_REQUIRED_MESSAGE, 'Notes are required for this question.');
  assert.equal(answerKeyBlank({ answer: '' }), true);
  assert.equal(answerKeyBlank({ answer: '   ' }), true);
  assert.equal(answerKeyBlank({ answer: 'From the center' }), false);
  assert.equal(certifierNotesMissing({ answer: '', needsText: false }, ''), true);
  assert.equal(certifierNotesMissing({ answer: '   ', needsText: true }, '   '), true);
  assert.equal(certifierNotesMissing({ answer: '' }, ' watched the line '), false);
  assert.equal(certifierNotesMissing({ answer: 'Edge to edge', needsText: false }, ''), false);
  assert.equal(certifierNotesMissing({ answer: 'Edge to edge', needsText: true }, ''), false);
  const questions = [
    { questionId: 'a', answer: 'yes' },
    { questionId: 'b', answer: '  ' },
    { questionId: 'c', answer: '' },
  ];
  assert.equal(firstCertNotesGap(questions, {
    a: { notes: '' },
    b: { notes: '   ' },
    c: { notes: 'ok' },
  }), 1);
  assert.equal(firstCertNotesGap(questions, {
    a: { notes: '' },
    b: { notes: 'saw it' },
    c: { notes: 'ok' },
  }), -1);
  const attempts = [
    { attemptNumber: 1, answers: [{ questionId: 'b', notes: 'first' }, { questionId: 'a', notes: '   ' }] },
    { attemptNumber: 2, answers: [{ questionId: 'b', notes: 'second' }] },
  ];
  assert.deepEqual(notesForCertQuestion(attempts, 'b'), [
    { attemptNumber: 1, notes: 'first' },
    { attemptNumber: 2, notes: 'second' },
  ]);
  assert.equal(certNotesLabel(notesForCertQuestion(attempts, 'b')[1], 2), 'Certifier notes (attempt 2)');
  assert.equal(certNotesLabel({ attemptNumber: 1 }, 1), 'Certifier notes');
  assert.deepEqual(certReportFormError('', '   '), {
    reason: "Choose why you're reporting this question.",
    details: 'Add a few details so an admin knows what to look at.',
  });
  assert.deepEqual(certReportFormError('Question is irrelevant', 'The buffet changed'), {});
  assert.equal(certBuilderLink('cert-1', 'q-9'), '#/builder/certifications?cert=cert-1&question=q-9');
});

test('csv, text, and Word XML become an editable question list', async () => {
  const csv = parseCertCsv('Question,Answer,Needs Text\n"Greet?","Smile, then hello",yes\nTemp?,165,no\n');
  assert.equal(csv.length, 2);
  assert.equal(csv[0].question, 'Greet?');
  assert.equal(csv[0].answer, 'Smile, then hello');
  assert.equal(csv[0].needsText, true);
  assert.equal(csv[1].needsText, false);

  const text = parseCertText('Q: Hold time?\nA: 2 hours\nNeeds text: yes\n\n1. Wash hands?\nSoap and water\n');
  assert.equal(text[0].question, 'Hold time?');
  assert.equal(text[0].answer, '2 hours');
  assert.equal(text[0].needsText, true);
  assert.equal(text[1].question, 'Wash hands?');
  assert.equal(text[1].answer, 'Soap and water');

  const xml = '<w:p><w:t>Q: Buffet?</w:t></w:p><w:p><w:t>A: Restock</w:t></w:p>';
  assert.equal(textFromDocumentXml(xml).includes('Buffet?'), true);
  const plain = textFromDocumentXml(xml);
  assert.equal(parseCertText(plain)[0].answer, 'Restock');

  const xmlBytes = Buffer.from('<w:p><w:t>Q: Pizza?</w:t></w:p><w:p><w:t>A: Stretch the dough</w:t></w:p>', 'utf8');
  const zipped = zlib.deflateRawSync(xmlBytes);
  const name = Buffer.from('word/document.xml');
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(zipped.length, 18);
  local.writeUInt32LE(xmlBytes.length, 22);
  local.writeUInt16LE(name.length, 26);
  const file = Buffer.concat([local, name, zipped]);
  const read = await textFromDocx(file);
  assert.match(read, /Pizza\?/);
  assert.equal((await import('../js/cert-import.js')).parseCertText(read)[0].answer, 'Stretch the dough');
});

function loginPair() {
  const h = createHarness();
  const admin = h.call({
    action: 'bootstrapAdmin',
    name: 'Cassidy',
    email: 'cassidy@example.com',
    password: 'correct-horse',
    passwordConfirm: 'correct-horse',
    bootstrapSecret: 'setup-phrase-for-tests-only',
  });
  h.call({
    action: 'addUser', token: admin.token, name: 'Brian', email: 'brian@example.com',
    role: 'manager', store: 'RANCH', password: 'shared-secret', mustChangePassword: false,
  });
  const brian = h.call({ action: 'login', email: 'brian@example.com', password: 'shared-secret' });
  return { h, admin, brian };
}

test('managers can run a certification and a non-manager cannot, while only an admin edits templates', () => {
  const { h, admin, brian } = loginPair();
  h.seed('Certifications', ['Certification'], [
    ['Pizza Buffet'],
    ['Chicken Buffet'],
  ]);
  const imported = h.call({ action: 'importLegacyCertifications', token: admin.token });
  assert.equal(imported.ok, true, imported.message);
  assert.equal(imported.added.length, 2);
  assert.equal(h.sheets.Certifications._rows.length, 3);
  const again = h.call({ action: 'importLegacyCertifications', token: admin.token });
  assert.equal(again.added.length, 0);

  const builder = h.call({ action: 'listCertBuilder', token: admin.token });
  const cert = builder.templates.find((item) => item.name === 'Chicken Buffet');
  const saved = h.call({
    action: 'saveCertQuestions',
    token: admin.token,
    certId: cert.certId,
    questions: [
      { question: 'Stretch?', answer: 'From the center', needsText: false },
      { question: 'Cheese?', answer: 'Edge to edge', needsText: true },
    ],
  });
  assert.equal(saved.ok, true, saved.message);
  const deniedBuilder = h.call({
    action: 'saveCertTemplate', token: brian.token, name: 'Nope', active: true,
  });
  assert.equal(deniedBuilder.error, 'forbidden');

  const home = h.call({ action: 'listCertHome', token: brian.token });
  assert.equal(home.ok, true, home.message);
  assert.equal(home.canManage, false);
  const started = h.call({
    action: 'startCertSession',
    token: brian.token,
    employeeFirst: 'Kenzie',
    employeeLast: 'Gowen',
    store: 'CPR',
    certId: cert.certId,
  });
  assert.equal(started.ok, true, started.message);
  assert.equal(started.session.status, 'needs_retake');
  assert.equal(started.attemptQuestions.length, 2);
  const ids = started.attemptQuestions.map((q) => q.questionId);
  const first = h.call({
    action: 'submitCertAttempt',
    token: brian.token,
    sessionId: started.session.sessionId,
    answers: [
      { questionId: ids[0], isCorrect: true, textResponse: '' },
      { questionId: ids[1], isCorrect: false, textResponse: 'too little' },
    ],
  });
  assert.equal(first.session.status, 'needs_retake');
  assert.equal(first.session.scorePct, 50);
  assert.equal(first.attemptQuestions.length, 1);
  assert.equal(first.attemptQuestions[0].questionId, ids[1]);

  const users = h.sheets.Users._rows;
  const brianRow = users.findIndex((row) => row[2] === 'brian@example.com');
  users[brianRow][3] = 'employee';
  const blocked = h.call({ action: 'listCertHome', token: brian.token });
  assert.equal(blocked.error, 'forbidden');
  users[brianRow][3] = 'manager';

  const second = h.call({
    action: 'submitCertAttempt',
    token: brian.token,
    sessionId: started.session.sessionId,
    answers: [{ questionId: ids[1], isCorrect: true, textResponse: 'edge to edge' }],
  });
  assert.equal(second.session.status, 'passed');
  assert.equal(second.session.scorePct, 100);
  assert.equal(second.session.attemptCount, 2);
  assert.equal(objectsFrom(h.sheets.CertAnswers).length, 3);

  const low = h.call({
    action: 'startCertSession',
    token: brian.token,
    employeeFirst: 'Sam',
    employeeLast: 'Lee',
    store: 'WPR',
    certId: cert.certId,
  });
  const lowIds = low.attemptQuestions.map((q) => q.questionId);
  const missed = h.call({
    action: 'submitCertAttempt',
    token: brian.token,
    sessionId: low.session.sessionId,
    answers: lowIds.map((id) => ({ questionId: id, isCorrect: false, textResponse: '' })),
  });
  assert.equal(missed.session.status, 'needs_retake');
  const override = h.call({ action: 'overrideCertPass', token: brian.token, sessionId: low.session.sessionId });
  assert.equal(override.session.status, 'passed');
  assert.equal(override.session.passedOverride, true);

  const doc = h.call({ action: 'exportCertDoc', token: brian.token, sessionId: started.session.sessionId });
  assert.equal(doc.ok, true, doc.message);
  assert.equal(doc.reused, false);
  assert.match(doc.title, /Kenzie Gowen Chicken Buffet Certification/);
  assert.match(doc.docUrl, /docs\.google\.com/);
  assert.equal(doc.folderId, '1EuV1XUXXlrhv2o7MzumQXARJOXrVGz37');
  assert.equal(h.docs[h.docs.length - 1]._folder, '1EuV1XUXXlrhv2o7MzumQXARJOXrVGz37');
  h.props.CERT_EXPORT_FOLDER_ID = 'folder-1';
  const updated = h.call({ action: 'exportCertDoc', token: admin.token, sessionId: started.session.sessionId });
  assert.equal(updated.ok, true, updated.message);
  assert.equal(updated.reused, true);
  assert.equal(updated.docId, doc.docId);
  assert.equal(h.docs.length, 1);
  assert.equal(h.docs[0]._folder, '1EuV1XUXXlrhv2o7MzumQXARJOXrVGz37');
  assert.equal(objectsFrom(h.sheets.CertSessions).find((row) => row.session_id === started.session.sessionId).doc_url, updated.docUrl);

  const moved = h.call({ action: 'exportCertDoc', token: brian.token, sessionId: low.session.sessionId });
  assert.equal(moved.ok, true, moved.message);
  assert.equal(moved.reused, false);
  assert.equal(moved.folderId, 'folder-1');
  assert.equal(h.docs[h.docs.length - 1]._folder, 'folder-1');

  const changed = h.call({
    action: 'saveCertQuestions',
    token: admin.token,
    certId: cert.certId,
    questions: [{ question: 'Brand new?', answer: 'no' }],
  });
  assert.equal(changed.ok, true, changed.message);
  const frozen = h.call({ action: 'getCertSession', token: brian.token, sessionId: started.session.sessionId });
  assert.equal(frozen.questions.length, 2);
  assert.equal(frozen.questions[0].question, 'Stretch?');
  assert.equal(frozen.session.scorePct, 100);
  assert.equal(frozen.session.totalCount, 2);

  const blank = h.call({ action: 'saveCertTemplate', token: admin.token, name: 'Empty Cert', active: true });
  const refused = h.call({
    action: 'startCertSession',
    token: brian.token,
    employeeFirst: 'Pat',
    employeeLast: 'Lee',
    store: 'WPR',
    certId: blank.certId,
  });
  assert.equal(refused.ok, false);
  assert.match(refused.message, /no questions/);
  const listed = h.call({ action: 'listCertHome', token: brian.token });
  assert.equal(listed.templates.find((item) => item.certId === blank.certId).questionCount, 0);

  const before = h.docs.length;
  h.props.CERT_EXPORT_FOLDER_ID = 'missing-folder';
  const fresh = h.call({
    action: 'startCertSession',
    token: brian.token,
    employeeFirst: 'Pat',
    employeeLast: 'Noe',
    store: 'CPR',
    certId: cert.certId,
  });
  const denied = h.call({ action: 'exportCertDoc', token: brian.token, sessionId: fresh.session.sessionId });
  assert.equal(denied.ok, true, denied.message);
  assert.equal(denied.unfiled, true);
  assert.match(denied.note, /noreply\.b6ranch@gmail\.com/);
  assert.match(denied.note, /Editor/);
  assert.match(denied.note, /missing-folder/);
  assert.equal(h.docs.length, before + 1);
  assert.equal(h.docs[h.docs.length - 1]._trashed, undefined);
  assert.equal(h.docs[h.docs.length - 1]._sharing.access, 'ANYONE_WITH_LINK');

  h.props.CERT_EXPORT_FOLDER_ID = 'no-edit';
  const unfiled = h.call({
    action: 'startCertSession',
    token: brian.token,
    employeeFirst: 'Pat',
    employeeLast: 'Noe',
    store: 'WPR',
    certId: cert.certId,
  });
  const noEdit = h.call({ action: 'exportCertDoc', token: brian.token, sessionId: unfiled.session.sessionId });
  assert.equal(noEdit.ok, true, noEdit.message);
  assert.equal(noEdit.unfiled, true);
  assert.match(noEdit.note, /noreply\.b6ranch@gmail\.com/);
  assert.notEqual(h.docs[h.docs.length - 1]._trashed, true);
  assert.equal(h.docs[h.docs.length - 1]._folder || '', '');
  assert.equal(objectsFrom(h.sheets.CertSessions).find((row) => row.session_id === unfiled.session.sessionId).doc_url, noEdit.docUrl);
  assert.equal(objectsFrom(h.sheets.CertSessions).find((row) => row.session_id === started.session.sessionId).doc_id, doc.docId);
});

test('an empty certification list is filled with the ten known names and a data log is not treated as names', () => {
  const h = createHarness();
  const admin = h.call({
    action: 'bootstrapAdmin',
    name: 'Cassidy',
    email: 'cassidy@example.com',
    password: 'correct-horse',
    passwordConfirm: 'correct-horse',
    bootstrapSecret: 'setup-phrase-for-tests-only',
  });
  h.seed('Certifications', ['Employee', 'Notes'], [['Kenzie Gowen', 'Pizza Buffet']]);
  // Page loads no longer set up tabs; the first certification write does.
  assert.equal(h.call({ action: 'importLegacyCertifications', token: admin.token }).ok, true);
  const home = h.call({ action: 'listCertHome', token: admin.token });
  assert.equal(home.ok, true, home.message);
  const names = home.templates.map((item) => item.name).sort();
  assert.deepEqual(names, [
    'Chicken', 'Chicken Buffet', 'Counter', 'Dish', 'FunZone Closing',
    'Guest Attendant', 'OTD/Phones', 'Pizza', 'Pizza Buffet', 'Salad Buffet',
  ]);
  assert.equal(h.sheets.Certifications._rows.length, 2);
});

test('certifier notes are saved on each attempt, required when the answer is blank, and shown on the report', () => {
  const { h, admin, brian } = loginPair();
  h.seed('CertAnswers', [
    'answer_id', 'session_id', 'attempt_number', 'question_id', 'question_text', 'answer_key',
    'needs_text', 'is_correct', 'text_response', 'certifier_name', 'certifier_email', 'answered_at',
  ], [[
    'old-1', 'old-session', 1, 'old-q', 'Old question?', 'old answer',
    'false', 'true', '', 'Pat', 'pat@example.com', '2026-01-01',
  ]]);
  const created = h.call({ action: 'saveCertTemplate', token: admin.token, name: 'Dough', active: true });
  const saved = h.call({
    action: 'saveCertQuestions',
    token: admin.token,
    certId: created.certId,
    questions: [
      { question: 'Stretch?', answer: 'From the center', needsText: false },
      { question: 'Watch?', answer: '', needsText: false },
      { question: 'Count?', answer: '   ', needsText: true },
      { question: 'Cheese?', answer: 'Edge to edge', needsText: true },
    ],
  });
  assert.equal(saved.ok, true, saved.message);
  const headers = h.sheets.CertAnswers._rows[0].map((cell) => String(cell || '').trim());
  assert.ok(headers.includes('certifier_notes'));
  const old = objectsFrom(h.sheets.CertAnswers).find((row) => row.answer_id === 'old-1');
  assert.equal(old.question_text, 'Old question?');
  assert.equal(old.is_correct, 'true');
  assert.equal(old.certifier_email, 'pat@example.com');
  assert.equal(old.certifier_notes || '', '');

  const started = h.call({
    action: 'startCertSession',
    token: brian.token,
    employeeFirst: 'Kenzie',
    employeeLast: 'Gowen',
    store: 'CPR',
    certId: created.certId,
  });
  assert.equal(started.ok, true, started.message);
  const byText = {};
  started.attemptQuestions.forEach((q) => { byText[q.question] = q.questionId; });
  const sessionRows = () => objectsFrom(h.sheets.CertAnswers).filter((row) => row.session_id === started.session.sessionId);
  const denied = h.call({
    action: 'submitCertAttempt',
    token: brian.token,
    sessionId: started.session.sessionId,
    answers: [
      { questionId: byText['Stretch?'], isCorrect: true, notes: 'dough looked good' },
      { questionId: byText['Watch?'], isCorrect: false, notes: '   ' },
      { questionId: byText['Count?'], isCorrect: false, textResponse: '12', notes: '' },
      { questionId: byText['Cheese?'], isCorrect: false, textResponse: 'too little' },
    ],
  });
  assert.equal(denied.ok, false);
  assert.match(denied.message, /Notes are required for this question/);
  assert.equal(sessionRows().length, 0);

  const first = h.call({
    action: 'submitCertAttempt',
    token: brian.token,
    sessionId: started.session.sessionId,
    answers: [
      { questionId: byText['Stretch?'], isCorrect: true, notes: 'dough looked good' },
      { questionId: byText['Watch?'], isCorrect: false, notes: 'watched the line' },
      { questionId: byText['Count?'], isCorrect: false, textResponse: '12', certifierNotes: 'counted 12' },
      { questionId: byText['Cheese?'], isCorrect: false, textResponse: 'too little', notes: '' },
    ],
  });
  assert.equal(first.ok, true, first.message);
  assert.equal(first.session.scorePct, 25);
  assert.equal(first.attemptQuestions.map((q) => q.question).sort().join(','), 'Cheese?,Count?,Watch?');
  const stretch = sessionRows().find((row) => row.question_id === byText['Stretch?']);
  assert.equal(stretch.certifier_notes, 'dough looked good');
  const cheese = sessionRows().find((row) => row.question_id === byText['Cheese?']);
  assert.equal(cheese.certifier_notes, '');
  assert.equal(cheese.text_response, 'too little');
  const count = sessionRows().find((row) => row.question_id === byText['Count?']);
  assert.equal(count.certifier_notes, 'counted 12');
  assert.equal(count.needs_text, 'true');
  assert.equal(objectsFrom(h.sheets.CertAnswers).some((row) => row.answer_id === 'old-1' && row.question_text === 'Old question?'), true);

  const retakeDenied = h.call({
    action: 'submitCertAttempt',
    token: brian.token,
    sessionId: started.session.sessionId,
    answers: [
      { questionId: byText['Watch?'], isCorrect: true, notes: 'line was set' },
      { questionId: byText['Count?'], isCorrect: true, notes: '' },
      { questionId: byText['Cheese?'], isCorrect: true },
    ],
  });
  assert.equal(retakeDenied.ok, false);
  assert.equal(sessionRows().length, 4);

  const second = h.call({
    action: 'submitCertAttempt',
    token: brian.token,
    sessionId: started.session.sessionId,
    answers: [
      { questionId: byText['Watch?'], isCorrect: true, notes: 'line was set' },
      { questionId: byText['Count?'], isCorrect: true, notes: 'counted again' },
      { questionId: byText['Cheese?'], isCorrect: false, notes: 'still light' },
    ],
  });
  assert.equal(second.ok, true, second.message);
  assert.equal(second.session.status, 'needs_retake');
  assert.equal(second.attemptQuestions.length, 1);
  assert.equal(second.attemptQuestions[0].question, 'Cheese?');
  const viewed = h.call({ action: 'getCertSession', token: brian.token, sessionId: started.session.sessionId });
  const watchNotes = [];
  viewed.attempts.forEach((attempt) => {
    attempt.answers.forEach((answer) => {
      if (answer.questionId === byText['Watch?']) watchNotes.push(attempt.attemptNumber + ':' + answer.notes);
    });
  });
  assert.deepEqual(watchNotes, ['1:watched the line', '2:line was set']);
  assert.equal(viewed.attempts[1].answers.some((answer) => answer.questionId === byText['Stretch?']), false);

  const doc = h.call({ action: 'exportCertDoc', token: brian.token, sessionId: started.session.sessionId });
  assert.equal(doc.ok, true, doc.message);
  const exported = h.docs[h.docs.length - 1];
  const text = exported._paragraphs.join('\n');
  assert.match(text, /Stretch\? — Certifier notes: dough looked good/);
  assert.match(text, /Watch\? — Certifier notes: watched the line/);
  assert.match(text, /Watch\? — Certifier notes: line was set/);
  const table = exported._tables[0];
  assert.equal(Array.from(table[0]).join(' | '), 'Question | Result | Written response | Passed on attempt | Certifier notes');
  const watchRow = table.find((row) => row[0] === 'Watch?');
  assert.match(watchRow[4], /Attempt 1: watched the line/);
  assert.match(watchRow[4], /Attempt 2: line was set/);
  assert.equal(table.find((row) => row[0] === 'Stretch?')[4], 'dough looked good');
  assert.equal(table.find((row) => row[0] === 'Cheese?')[4], 'still light');
  assert.equal(table.find((row) => row[0] === 'Cheese?')[2], 'too little');
});

test('reporting a question creates one admin to-do and resolving either side closes both', () => {
  const { h, admin, brian } = loginPair();
  const avery = h.call({
    action: 'addUser',
    token: admin.token,
    name: 'Avery',
    email: 'avery@example.com',
    role: 'admin',
    store: 'ALL',
    password: 'shared-secret',
    mustChangePassword: false,
  });
  const averyLogin = h.call({ action: 'login', email: 'avery@example.com', password: 'shared-secret' });
  assert.equal(avery.ok, true, avery.message);
  const created = h.call({ action: 'saveCertTemplate', token: admin.token, name: 'Salad Bar', active: true });
  h.call({
    action: 'saveCertQuestions',
    token: admin.token,
    certId: created.certId,
    questions: [
      { question: 'Restock?', answer: 'When it looks low', needsText: false },
      { question: 'Gloves?', answer: '', needsText: true },
    ],
  });
  const started = h.call({
    action: 'startCertSession',
    token: brian.token,
    employeeFirst: 'Sam',
    employeeLast: 'Lee',
    store: 'WPR',
    certId: created.certId,
  });
  const question = started.attemptQuestions.find((item) => item.question === 'Restock?');
  const beforeScore = started.session.scorePct;
  const beforeAttempts = started.session.attemptCount;
  const empty = h.call({
    action: 'reportCertQuestion',
    token: brian.token,
    sessionId: started.session.sessionId,
    questionId: question.questionId,
    reason: 'Question is irrelevant',
    details: '   ',
  });
  assert.equal(empty.ok, false);
  assert.match(empty.message, /details/i);
  assert.equal(h.sheets.CertReports == null || objectsFrom(h.sheets.CertReports).length === 0, true);
  const noReason = h.call({
    action: 'reportCertQuestion',
    token: brian.token,
    sessionId: started.session.sessionId,
    questionId: question.questionId,
    reason: 'Not a real reason',
    details: 'Because',
  });
  assert.equal(noReason.ok, false);

  h.call({
    action: 'saveCertQuestions',
    token: admin.token,
    certId: created.certId,
    questions: [{ question: 'Changed later?', answer: 'no' }],
  });
  const reported = h.call({
    action: 'reportCertQuestion',
    token: brian.token,
    sessionId: started.session.sessionId,
    questionId: question.questionId,
    reason: 'irrelevant',
    details: 'The buffet no longer has this station.',
  });
  assert.equal(reported.ok, true, reported.message);
  const reportHeaders = h.sheets.CertReports._rows[0].map((cell) => String(cell || '').trim());
  ['report_id', 'cert_id', 'cert_name', 'question_id', 'question_text', 'answer_key', 'reason', 'details', 'reporter_email', 'reporter_name', 'store', 'created_at', 'status', 'resolved_by', 'resolved_at', 'todo_id'].forEach((header) => {
    assert.ok(reportHeaders.includes(header), header);
  });
  const reportRow = objectsFrom(h.sheets.CertReports)[0];
  assert.equal(reportRow.question_text, 'Restock?');
  assert.equal(reportRow.answer_key, 'When it looks low');
  assert.equal(reportRow.reason, 'Question is irrelevant');
  assert.equal(reportRow.details, 'The buffet no longer has this station.');
  assert.equal(reportRow.reporter_email, 'brian@example.com');
  assert.equal(reportRow.reporter_name, 'Brian');
  assert.equal(reportRow.store, 'WPR');
  assert.equal(reportRow.status, 'open');
  assert.equal(reportRow.cert_name, 'Salad Bar');
  const todos = objectsFrom(h.sheets.Todos).filter((row) => row.kind === 'cert_report');
  assert.equal(todos.length, 1);
  assert.equal(todos[0].todoId, reportRow.todo_id);
  assert.equal(todos[0].assignedRole, 'admin');
  assert.equal(todos[0].assignedTo, '');
  assert.equal(todos[0].title, 'Review reported question: Salad Bar');
  assert.match(todos[0].details, /Question is irrelevant/);
  assert.match(todos[0].details, /The buffet no longer has this station/);
  assert.match(todos[0].details, /Restock\?/);
  assert.match(todos[0].details, new RegExp('#/builder/certifications\\?cert=' + created.certId + '&question=' + question.questionId));
  const same = h.call({ action: 'getCertSession', token: brian.token, sessionId: started.session.sessionId });
  assert.equal(same.session.scorePct, beforeScore);
  assert.equal(same.session.attemptCount, beforeAttempts);
  assert.equal(same.attemptQuestions.length, 2);
  assert.equal(objectsFrom(h.sheets.CertAnswers).filter((row) => row.session_id === started.session.sessionId).length, 0);

  const brianTodos = h.call({ action: 'listMyTodos', token: brian.token });
  assert.equal(brianTodos.todos.some((item) => item.todoId === todos[0].todoId), false);
  const adminTodos = h.call({ action: 'listMyTodos', token: admin.token });
  const averyTodos = h.call({ action: 'listMyTodos', token: averyLogin.token });
  const onCassidy = adminTodos.todos.find((item) => item.todoId === todos[0].todoId);
  const onAvery = averyTodos.todos.find((item) => item.todoId === todos[0].todoId);
  assert.ok(onCassidy);
  assert.ok(onAvery);
  assert.equal(onCassidy.builderLink, onAvery.builderLink);
  assert.match(onCassidy.builderLink, /#\/builder\/certifications\?cert=/);
  const blocked = h.call({ action: 'markTodoDone', token: brian.token, todoId: todos[0].todoId });
  assert.equal(blocked.error, 'forbidden');
  const builder = h.call({ action: 'listCertBuilder', token: admin.token });
  const salad = builder.templates.find((item) => item.certId === created.certId);
  assert.equal(salad.openReportCount, 1);
  assert.equal(salad.questions.find((item) => item.question === 'Changed later?').openReportCount || 0, 0);
  assert.equal(salad.reports[0].question, 'Restock?');
  assert.equal(salad.reports[0].status, 'open');
  const deniedResolve = h.call({ action: 'resolveCertReport', token: brian.token, reportId: reportRow.report_id });
  assert.equal(deniedResolve.error, 'forbidden');

  const resolved = h.call({ action: 'resolveCertReport', token: admin.token, reportId: reportRow.report_id });
  assert.equal(resolved.ok, true, resolved.message);
  const afterResolve = resolved.templates.find((item) => item.certId === created.certId);
  assert.equal(afterResolve.openReportCount, 0);
  assert.equal(afterResolve.reports[0].status, 'resolved');
  assert.equal(afterResolve.reports[0].resolvedBy, 'cassidy@example.com');
  assert.equal(objectsFrom(h.sheets.Todos).find((row) => row.todoId === todos[0].todoId).status, 'complete');
  assert.equal(h.call({ action: 'listMyTodos', token: admin.token }).todos.some((item) => item.todoId === todos[0].todoId), false);

  const again = h.call({
    action: 'reportCertQuestion',
    token: brian.token,
    sessionId: started.session.sessionId,
    questionId: started.attemptQuestions.find((item) => item.question === 'Gloves?').questionId,
    reason: 'Answer has changed',
    details: 'We stopped requiring gloves for this step.',
  });
  assert.equal(again.ok, true, again.message);
  const openTodos = objectsFrom(h.sheets.Todos).filter((row) => row.kind === 'cert_report' && row.status !== 'complete');
  assert.equal(openTodos.length, 1);
  const done = h.call({ action: 'setTodoStatus', token: averyLogin.token, todoId: openTodos[0].todoId, status: 'complete' });
  assert.equal(done.ok, true, done.message);
  const closed = objectsFrom(h.sheets.CertReports).find((row) => row.report_id === again.reportId);
  assert.equal(closed.status, 'resolved');
  assert.equal(closed.resolved_by, 'avery@example.com');
  const still = h.call({ action: 'getCertSession', token: brian.token, sessionId: started.session.sessionId });
  assert.equal(still.session.scorePct, beforeScore);
  assert.equal(still.session.attemptCount, beforeAttempts);
});
