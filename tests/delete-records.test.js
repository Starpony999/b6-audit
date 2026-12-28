import test from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, objectsFrom } from './gas-harness.js';
import { VIEW_AS_READ_ACTIONS } from '../js/view-as.js';

const DELETE_ACTIONS = [
  'deleteCertSession',
  'deleteCertReport',
  'listSavedAudits',
  'deleteAudit',
  'deleteLogEntry',
  'deleteIssue',
  'deleteEquipment',
  'deleteTodo',
];

function boot(h) {
  const admin = h.call({
    action: 'bootstrapAdmin',
    name: 'Cassidy',
    email: 'cassidy@example.com',
    password: 'correct-horse',
    passwordConfirm: 'correct-horse',
    bootstrapSecret: 'setup-phrase-for-tests-only',
  });
  assert.equal(admin.ok, true, admin.message);
  const brian = h.call({
    action: 'addUser',
    token: admin.token,
    name: 'Brian',
    email: 'brian@example.com',
    password: 'shared-secret',
    mustChangePassword: false,
    storeRoles: { WPR: 'manager', CPR: 'manager' },
  });
  assert.equal(brian.ok, true, brian.message);
  const riley = h.call({
    action: 'addUser',
    token: admin.token,
    name: 'Riley',
    email: 'riley@example.com',
    password: 'shared-secret',
    mustChangePassword: false,
    storeRoles: { WPR: 'gm' },
  });
  assert.equal(riley.ok, true, riley.message);
  const manager = h.call({ action: 'login', email: 'brian@example.com', password: 'shared-secret' });
  const gm = h.call({ action: 'login', email: 'riley@example.com', password: 'shared-secret' });
  assert.equal(manager.ok, true, manager.message);
  assert.equal(gm.ok, true, gm.message);
  return { admin, manager, gm };
}

function userId(h, email) {
  return objectsFrom(h.sheets.Users).find((row) => row.email === email).userId;
}

test('delete actions stay off the view-as read list', () => {
  DELETE_ACTIONS.forEach((action) => {
    assert.equal(VIEW_AS_READ_ACTIONS.indexOf(action), -1, action);
  });
});

test('only an admin can delete a certification, and the answers go with it', () => {
  const h = createHarness();
  const { admin, manager, gm } = boot(h);
  const created = h.call({ action: 'saveCertTemplate', token: admin.token, name: 'Dish', active: true });
  assert.equal(created.ok, true, created.message);
  const saved = h.call({
    action: 'saveCertQuestions',
    token: admin.token,
    certId: created.certId,
    questions: [
      { question: 'Water temp?', answer: 'Hot', needsText: false },
      { question: 'Gloves?', answer: 'On', needsText: false },
    ],
  });
  assert.equal(saved.ok, true, saved.message);
  const questions = objectsFrom(h.sheets.CertQuestions);
  assert.equal(questions.length, 2);

  function start(first, last) {
    const session = h.call({
      action: 'startCertSession',
      token: manager.token,
      employeeFirst: first,
      employeeLast: last,
      store: 'WPR',
      certId: created.certId,
    });
    assert.equal(session.ok, true, session.message);
    const answers = session.attemptQuestions.map((question) => ({
      questionId: question.questionId,
      isCorrect: true,
      textResponse: '',
    }));
    const submitted = h.call({
      action: 'submitCertAttempt',
      token: manager.token,
      sessionId: session.session.sessionId,
      answers,
    });
    assert.equal(submitted.ok, true, submitted.message);
    return session;
  }

  const karak = start('Karak', 'Test');
  const sam = start('Sam', 'Lee');
  const reported = h.call({
    action: 'reportCertQuestion',
    token: manager.token,
    sessionId: sam.session.sessionId,
    questionId: sam.attemptQuestions[0].questionId,
    reason: 'Question is irrelevant',
    details: 'Practice report',
  });
  assert.equal(reported.ok, true, reported.message);
  const doc = h.call({ action: 'exportCertDoc', token: admin.token, sessionId: karak.session.sessionId });
  assert.equal(doc.ok, true, doc.message);
  const docCount = h.docs.length;

  [manager.token, gm.token].forEach((token) => {
    const denied = h.call({ action: 'deleteCertSession', token, sessionId: karak.session.sessionId });
    assert.equal(denied.ok, false);
    assert.equal(denied.error, 'forbidden', denied.message);
  });
  const preview = h.call({
    action: 'deleteCertSession',
    token: admin.token,
    viewAs: { userId: userId(h, 'brian@example.com') },
    sessionId: karak.session.sessionId,
  });
  assert.equal(preview.ok, false);
  assert.equal(preview.error, 'view-as-readonly');
  assert.equal(objectsFrom(h.sheets.CertSessions).length, 2);

  const removed = h.call({ action: 'deleteCertSession', token: admin.token, sessionId: karak.session.sessionId });
  assert.equal(removed.ok, true, removed.message);
  assert.equal(removed.sessionId, karak.session.sessionId);
  assert.equal(Array.isArray(removed.sessions), true);
  assert.equal(removed.sessions.some((row) => row.sessionId === karak.session.sessionId), false);
  assert.equal(removed.sessions.some((row) => row.sessionId === sam.session.sessionId), true);
  const sessions = objectsFrom(h.sheets.CertSessions);
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].employee_first, 'Sam');
  const answers = objectsFrom(h.sheets.CertAnswers);
  assert.ok(answers.length);
  assert.equal(answers.every((row) => row.session_id === sam.session.sessionId), true);
  assert.equal(objectsFrom(h.sheets.CertTemplates).length, 1);
  assert.equal(objectsFrom(h.sheets.CertQuestions).length, 2);
  assert.equal(objectsFrom(h.sheets.CertReports).length, 1);
  assert.equal(h.docs.length, docCount);
  assert.equal(h.docs[0]._trashed, undefined);

  const missing = h.call({ action: 'deleteCertSession', token: admin.token, sessionId: karak.session.sessionId });
  assert.equal(missing.ok, false);
  assert.equal(missing.error, 'not-found');

  const second = h.call({
    action: 'reportCertQuestion',
    token: manager.token,
    sessionId: sam.session.sessionId,
    questionId: sam.attemptQuestions[1].questionId,
    reason: 'Answer has changed',
    details: 'Another practice report',
  });
  assert.equal(second.ok, true, second.message);
  const viaTodo = h.call({ action: 'deleteTodo', token: admin.token, todoId: second.todoId });
  assert.equal(viaTodo.ok, true, viaTodo.message);
  assert.equal(objectsFrom(h.sheets.CertReports).some((row) => row.report_id === second.reportId), false);
  assert.equal(objectsFrom(h.sheets.Todos).some((row) => row.todoId === second.todoId), false);
  assert.equal(objectsFrom(h.sheets.CertReports).length, 1);

  const reportDenied = h.call({ action: 'deleteCertReport', token: manager.token, reportId: reported.reportId });
  assert.equal(reportDenied.error, 'forbidden');
  const reportGone = h.call({ action: 'deleteCertReport', token: admin.token, reportId: reported.reportId });
  assert.equal(reportGone.ok, true, reportGone.message);
  assert.equal(h.sheets.CertReports == null || objectsFrom(h.sheets.CertReports).length === 0, true);
  assert.equal(objectsFrom(h.sheets.Todos).some((row) => row.todoId === reported.todoId), false);
  assert.equal(objectsFrom(h.sheets.CertSessions).length, 1);
});

test('only an admin can delete an audit, including answers, a pause, and its to-dos', () => {
  const h = createHarness();
  const { admin, manager } = boot(h);
  const template = h.call({
    action: 'createTemplate',
    token: admin.token,
    name: 'Ranch walk',
    appliesTo: 'RANCH',
  });
  const question = h.call({
    action: 'addBuilderQuestion',
    token: admin.token,
    templateId: template.template.templateId,
    section: 'Lobby',
    text: 'Mats flat?',
    points: 9,
    type: 'yesno',
    fullPointsAnswer: 'yes',
    todoIfImperfect: 'Fix mats',
  });
  assert.equal(question.ok, true, question.message);
  const questionId = question.question.questionId;

  function begin(store) {
    const audit = h.call({
      action: 'beginAudit',
      token: manager.token,
      templateId: template.template.templateId,
      store,
    });
    assert.equal(audit.ok, true, audit.message);
    return audit;
  }

  const paused = begin('WPR');
  const held = h.call({
    action: 'pauseAudit',
    token: manager.token,
    auditId: paused.auditId,
    sectionIndex: 0,
    answers: [{ questionId, answer: 'no', note: 'torn' }],
  });
  assert.equal(held.ok, true, held.message);

  const submitted = begin('WPR');
  const saved = h.call({
    action: 'submitAuditAnswers',
    token: manager.token,
    auditId: submitted.auditId,
    answers: [{ questionId, answer: 'no', note: 'torn' }],
  });
  assert.equal(saved.ok, true, saved.message);
  const todos = h.call({
    action: 'createTodosFromReview',
    token: manager.token,
    auditId: submitted.auditId,
    store: 'WPR',
    todos: [{ questionId, title: 'Fix mats', details: 'torn', assignedTo: '', dueDate: '2026-04-10' }],
  });
  assert.equal(todos.ok, true, todos.message);
  const kept = begin('CPR');

  const deniedList = h.call({ action: 'listSavedAudits', token: manager.token, store: 'WPR' });
  assert.equal(deniedList.error, 'forbidden');
  const denied = h.call({ action: 'deleteAudit', token: manager.token, auditId: submitted.auditId });
  assert.equal(denied.error, 'forbidden');

  const listed = h.call({ action: 'listSavedAudits', token: admin.token, store: 'WPR' });
  assert.equal(listed.ok, true, listed.message);
  assert.equal(listed.audits.length, 2);
  const submittedRow = listed.audits.find((row) => row.auditId === submitted.auditId);
  const pausedRow = listed.audits.find((row) => row.auditId === paused.auditId);
  assert.equal(submittedRow.templateName, 'Ranch walk');
  assert.equal(submittedRow.submitted, true);
  assert.equal(pausedRow.paused, true);
  assert.equal(pausedRow.submitted, false);

  const removedPause = h.call({ action: 'deleteAudit', token: admin.token, auditId: paused.auditId });
  assert.equal(removedPause.ok, true, removedPause.message);
  assert.equal(objectsFrom(h.sheets.PausedAudits).some((row) => row.auditId === paused.auditId), false);
  assert.equal(objectsFrom(h.sheets.PausedAnswers).some((row) => row.auditId === paused.auditId), false);

  const removed = h.call({ action: 'deleteAudit', token: admin.token, auditId: submitted.auditId });
  assert.equal(removed.ok, true, removed.message);
  assert.equal(objectsFrom(h.sheets.Audits).some((row) => row.auditId === submitted.auditId), false);
  assert.equal(objectsFrom(h.sheets.Answers).some((row) => row.auditId === submitted.auditId), false);
  assert.equal(objectsFrom(h.sheets.Todos).some((row) => row.auditId === submitted.auditId), false);
  assert.equal(objectsFrom(h.sheets.Audits).some((row) => row.auditId === kept.auditId), true);
  assert.equal(objectsFrom(h.sheets.Templates).length, 1);
  assert.equal(objectsFrom(h.sheets.Questions).length, 1);

  const missing = h.call({ action: 'deleteAudit', token: admin.token, auditId: submitted.auditId });
  assert.equal(missing.error, 'not-found');
});

test('only an admin can delete a checklist run and its line answers', () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = '2026-04-01T16:00:00.000Z';
  const { admin, manager } = boot(h);
  h.call({ action: 'ensureSchema', token: admin.token });
  const today = h.call({ action: 'listLogsToday', token: manager.token, store: 'WPR' });
  assert.equal(today.ok, true, today.message);
  const opening = today.items.find((item) => item.name === 'Pizza Ranch Opening' && item.store === 'WPR');
  assert.ok(opening);
  function save(dayKey) {
    const form = h.call({
      action: 'getLogForm',
      token: manager.token,
      templateId: opening.templateId,
      store: 'WPR',
      dayKey,
      slotKey: opening.slotKey,
    });
    assert.equal(form.ok, true, form.message);
    const saved = h.call({
      action: 'submitLog',
      token: manager.token,
      templateId: opening.templateId,
      store: 'WPR',
      dayKey,
      slotKey: opening.slotKey,
      answers: form.items.map((item) => ({ itemId: item.itemId, checked: true, note: '' })),
    });
    assert.equal(saved.ok, true, saved.message);
    return saved.occurrence.entryId;
  }
  const todayId = save(opening.dayKey);
  const yesterdayId = save('2026-03-31');
  assert.notEqual(todayId, yesterdayId);
  const before = objectsFrom(h.sheets.LogAnswers).filter((row) => row.entryId === yesterdayId);
  assert.ok(before.length);

  const denied = h.call({ action: 'deleteLogEntry', token: manager.token, entryId: yesterdayId });
  assert.equal(denied.error, 'forbidden');
  const removed = h.call({ action: 'deleteLogEntry', token: admin.token, entryId: yesterdayId });
  assert.equal(removed.ok, true, removed.message);
  assert.equal(removed.entryId, yesterdayId);
  assert.equal(Array.isArray(removed.items), true);
  assert.equal(removed.items.some((item) => item.entryId === yesterdayId), false);
  assert.equal(objectsFrom(h.sheets.LogEntries).some((row) => row.entryId === yesterdayId), false);
  assert.equal(objectsFrom(h.sheets.LogAnswers).some((row) => row.entryId === yesterdayId), false);
  assert.equal(objectsFrom(h.sheets.LogEntries).some((row) => row.entryId === todayId), true);
  assert.ok(objectsFrom(h.sheets.LogAnswers).some((row) => row.entryId === todayId));
  assert.ok(objectsFrom(h.sheets.LogTemplates).length);
  const missing = h.call({ action: 'deleteLogEntry', token: admin.token, entryId: yesterdayId });
  assert.equal(missing.error, 'not-found');
});

test('only an admin can delete equipment, an issue, and a to-do, and linked rows are cleaned up', () => {
  const h = createHarness();
  const { admin, manager } = boot(h);
  const machine = h.call({
    action: 'saveEquipment',
    token: manager.token,
    store: 'WPR',
    name: 'Walk-in Cooler',
    location: 'Kitchen',
    notes: 'Test unit',
    active: true,
  });
  assert.equal(machine.ok, true, machine.message);
  const equipmentId = machine.equipment[0].equipmentId;
  const keptMachine = h.call({
    action: 'saveEquipment',
    token: manager.token,
    store: 'WPR',
    name: 'Espresso Machine',
    location: 'Bar',
    active: true,
  });
  const otherId = keptMachine.equipment.find((item) => item.name === 'Espresso Machine').equipmentId;

  const leak = h.call({
    action: 'createIssue',
    token: manager.token,
    store: 'WPR',
    title: 'Walk-in door not closing',
    description: 'Seal is torn',
    category: 'Maintenance',
    urgency: 'High',
    equipmentId,
  });
  assert.equal(leak.ok, true, leak.message);
  const issueId = leak.issues.find((issue) => issue.title === 'Walk-in door not closing').issueId;
  const other = h.call({
    action: 'createIssue',
    token: manager.token,
    store: 'WPR',
    title: 'Keep this report',
    category: 'Safety',
    urgency: 'Low',
  });
  const otherIssue = other.issues.find((issue) => issue.title === 'Keep this report').issueId;
  const linked = h.call({
    action: 'issueToTodo',
    token: manager.token,
    issueId,
    assigneeEmail: 'brian@example.com',
    dueDate: '2026-04-08',
  });
  assert.equal(linked.ok, true, linked.message);
  const todoId = linked.todoId;

  const loose = h.call({
    action: 'createIssue',
    token: manager.token,
    store: 'CPR',
    title: 'Loose task source',
    category: 'Cleanliness',
    urgency: 'Low',
  });
  const looseId = loose.issues.find((issue) => issue.title === 'Loose task source').issueId;
  const looseTodo = h.call({
    action: 'issueToTodo',
    token: manager.token,
    issueId: looseId,
    dueDate: '2026-04-09',
  });
  assert.equal(looseTodo.ok, true, looseTodo.message);

  ['deleteEquipment', 'deleteIssue', 'deleteTodo'].forEach((action) => {
    const denied = h.call({
      action,
      token: manager.token,
      equipmentId,
      issueId,
      todoId: looseTodo.todoId,
    });
    assert.equal(denied.error, 'forbidden', action);
  });

  const droppedTodo = h.call({ action: 'deleteTodo', token: admin.token, todoId: looseTodo.todoId });
  assert.equal(droppedTodo.ok, true, droppedTodo.message);
  assert.equal(objectsFrom(h.sheets.Todos).some((row) => row.todoId === looseTodo.todoId), false);
  const unlinked = objectsFrom(h.sheets.Issues).find((row) => row.id === looseId);
  assert.ok(unlinked);
  assert.equal(String(unlinked.linked_todo_id || ''), '');

  const droppedIssue = h.call({ action: 'deleteIssue', token: admin.token, issueId });
  assert.equal(droppedIssue.ok, true, droppedIssue.message);
  assert.equal(droppedIssue.issueId, issueId);
  assert.equal(Array.isArray(droppedIssue.issues), true);
  assert.equal(droppedIssue.issues.some((row) => row.issueId === issueId), false);
  assert.equal(droppedIssue.issues.some((row) => row.issueId === otherIssue), true);
  assert.equal(objectsFrom(h.sheets.Issues).some((row) => row.id === issueId), false);
  assert.equal(objectsFrom(h.sheets.Todos).some((row) => row.todoId === todoId), false);
  assert.equal(objectsFrom(h.sheets.Issues).some((row) => row.id === otherIssue), true);
  assert.equal(objectsFrom(h.sheets.Equipment).some((row) => row.id === equipmentId), true);

  const droppedGear = h.call({ action: 'deleteEquipment', token: admin.token, equipmentId });
  assert.equal(droppedGear.ok, true, droppedGear.message);
  assert.equal(droppedGear.equipment.some((item) => item.equipmentId === equipmentId), false);
  assert.equal(objectsFrom(h.sheets.Equipment).some((row) => row.id === equipmentId), false);
  assert.equal(objectsFrom(h.sheets.Equipment).some((row) => row.id === otherId), true);
  assert.equal(objectsFrom(h.sheets.Issues).some((row) => row.id === otherIssue), true);

  assert.equal(h.call({ action: 'deleteIssue', token: admin.token, issueId }).error, 'not-found');
  assert.equal(h.call({ action: 'deleteEquipment', token: admin.token, equipmentId }).error, 'not-found');
  assert.equal(h.call({ action: 'deleteTodo', token: admin.token, todoId }).error, 'not-found');
});
