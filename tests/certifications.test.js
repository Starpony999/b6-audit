import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { createHarness, objectsFrom } from './gas-harness.js';
import { applyPassOverride, questionsForRetake, scoreCertification } from '../js/cert-score.js';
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
  assert.equal(denied.ok, false);
  assert.match(denied.message, /noreply\.b6ranch@gmail\.com/);
  assert.match(denied.message, /Editor/);
  assert.match(denied.message, /missing-folder/);
  assert.equal(h.docs.length, before);

  h.props.CERT_EXPORT_FOLDER_ID = 'no-edit';
  const noEdit = h.call({ action: 'exportCertDoc', token: brian.token, sessionId: fresh.session.sessionId });
  assert.equal(noEdit.ok, false);
  assert.match(noEdit.message, /noreply\.b6ranch@gmail\.com cannot save/);
  assert.equal(h.docs[h.docs.length - 1]._trashed, true);
  assert.equal(objectsFrom(h.sheets.CertSessions).find((row) => row.session_id === fresh.session.sessionId).doc_url, '');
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
  const home = h.call({ action: 'listCertHome', token: admin.token });
  assert.equal(home.ok, true, home.message);
  const names = home.templates.map((item) => item.name).sort();
  assert.deepEqual(names, [
    'Chicken', 'Chicken Buffet', 'Counter', 'Dish', 'FunZone Closing',
    'Guest Attendant', 'OTD/Phones', 'Pizza', 'Pizza Buffet', 'Salad Buffet',
  ]);
  assert.equal(h.sheets.Certifications._rows.length, 2);
});
