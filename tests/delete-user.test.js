import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHarness, objectsFrom } from './gas-harness.js';
import { canShowDelete, deleteConfirmCopy } from '../js/users.js';
import { groupPastDueItems } from '../js/past-due-filters.js';

function bootAdmin(h) {
  const admin = h.call({
    action: 'bootstrapAdmin',
    name: 'Cassidy',
    email: 'cassidy@example.com',
    password: 'correct-horse',
    passwordConfirm: 'correct-horse',
    bootstrapSecret: 'setup-phrase-for-tests-only',
  });
  assert.equal(admin.ok, true, admin.message);
  return admin;
}

function addPerson(h, token, fields) {
  const added = h.call(Object.assign({
    action: 'addUser',
    token,
    password: 'shared-secret',
    mustChangePassword: false,
  }, fields));
  assert.equal(added.ok, true, added.message);
  return added;
}

function userRow(h, email) {
  return objectsFrom(h.sheets.Users).find((row) => String(row.email).toLowerCase() === email);
}

function addTodo(h, title, assignedTo) {
  const header = h.sheets.Todos._rows[0];
  const row = header.map(() => '');
  const set = (name, value) => { row[header.indexOf(name)] = value; };
  set('todoId', 'todo-' + title);
  set('title', title);
  set('assignedTo', assignedTo);
  set('store', 'WPR');
  set('dueDate', '2026-03-20');
  set('status', 'todo');
  h.sheets.Todos._rows.push(row);
}

test('only an admin can delete someone, and not their own account', () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  addPerson(h, admin.token, {
    name: 'Brian',
    email: 'brian@example.com',
    storeRoles: { WPR: 'manager' },
  });
  addPerson(h, admin.token, {
    name: 'Riley',
    email: 'riley@example.com',
    storeRoles: { WPR: 'gm' },
  });
  addPerson(h, admin.token, {
    name: 'Avery',
    email: 'avery@example.com',
    storeRoles: { WPR: 'team' },
  });
  const brianId = userRow(h, 'brian@example.com').userId;
  const riley = h.call({ action: 'login', email: 'riley@example.com', password: 'shared-secret' });
  const avery = h.call({ action: 'login', email: 'avery@example.com', password: 'shared-secret' });
  assert.equal(riley.ok, true, riley.message);
  const listed = h.call({ action: 'listUsers', token: riley.token });
  assert.equal(listed.ok, true, listed.message);
  assert.equal(listed.editor.admin, false);

  [riley.token, avery.token].forEach((token) => {
    const denied = h.call({ action: 'deleteUser', token, userId: brianId });
    assert.equal(denied.ok, false);
    assert.equal(denied.error, 'forbidden', denied.message);
  });
  assert.ok(userRow(h, 'brian@example.com'));

  const turnedOff = h.call({
    action: 'setUserActive',
    token: riley.token,
    userId: userRow(h, 'avery@example.com').userId,
    active: false,
  });
  assert.equal(turnedOff.ok, true, turnedOff.message);
  assert.equal(turnedOff.user.active, false);

  const self = h.call({ action: 'deleteUser', token: admin.token, userId: admin.user.userId });
  assert.equal(self.error, 'forbidden');
  assert.match(self.message, /own account/);
  assert.ok(userRow(h, 'cassidy@example.com'));

  const missing = h.call({ action: 'deleteUser', token: admin.token, userId: 'missing-person' });
  assert.equal(missing.error, 'not-found');
});

test('deleting removes the login and keeps the person named on older records', () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  addPerson(h, admin.token, {
    name: 'Brian',
    email: 'brian@example.com',
    storeRoles: { WPR: 'manager', CPR: 'manager' },
  });
  const brian = h.call({ action: 'login', email: 'brian@example.com', password: 'shared-secret' });
  assert.equal(brian.ok, true, brian.message);
  const before = userRow(h, 'brian@example.com');
  const brianId = before.userId;
  const passwordHash = String(before.passwordHash || '');
  assert.ok(passwordHash);
  assert.match(String(before.store_roles), /WPR/);

  const template = h.call({
    action: 'createTemplate',
    token: admin.token,
    name: 'Walk',
    appliesTo: 'ALL',
  });
  const question = h.call({
    action: 'addBuilderQuestion',
    token: admin.token,
    templateId: template.template.templateId,
    section: 'Lobby',
    text: 'Mats down?',
    points: 1,
    type: 'yesno',
  });
  assert.equal(question.ok, true, question.message);
  const audit = h.call({
    action: 'beginAudit',
    token: brian.token,
    templateId: template.template.templateId,
    store: 'WPR',
  });
  assert.equal(audit.ok, true, audit.message);
  const paused = h.call({
    action: 'pauseAudit',
    token: brian.token,
    auditId: audit.auditId,
    sectionIndex: 0,
    answers: [{ questionId: question.question.questionId, answer: 'yes', note: '' }],
  });
  assert.equal(paused.ok, true, paused.message);

  const cert = h.call({ action: 'saveCertTemplate', token: admin.token, name: 'Dough', active: true });
  assert.equal(cert.ok, true, cert.message);
  const questions = h.call({
    action: 'saveCertQuestions',
    token: admin.token,
    certId: cert.certId,
    questions: [{ question: 'Stretch?', answer: 'From the center', needsText: false }],
  });
  assert.equal(questions.ok, true, questions.message);
  const session = h.call({
    action: 'startCertSession',
    token: brian.token,
    employeeFirst: 'Pat',
    employeeLast: 'Lee',
    store: 'WPR',
    certId: cert.certId,
  });
  assert.equal(session.ok, true, session.message);

  const schedule = h.call({
    action: 'saveSchedule',
    token: admin.token,
    kind: 'task',
    title: 'FOH opening',
    stores: ['WPR'],
    assigneeEmail: 'brian@example.com',
    frequency: 'once',
    startDate: '2026-04-02',
    dueInDays: 0,
  });
  assert.equal(schedule.ok, true, schedule.message);
  assert.equal(schedule.schedules[0].assigneeName, 'Brian');

  addTodo(h, 'By email', 'brian@example.com');
  addTodo(h, 'By id', brianId);
  const beforeReport = h.call({ action: 'getPastDueReport', token: admin.token });
  assert.equal(beforeReport.ok, true, beforeReport.message);
  const beforeByTitle = {};
  beforeReport.items.forEach((item) => { beforeByTitle[item.title] = item; });
  assert.equal(beforeByTitle['By email'].displayName, 'Brian');
  assert.equal(beforeByTitle['By id'].displayName, 'Brian');
  assert.equal(beforeByTitle['By id'].email, 'brian@example.com');

  const auditCount = objectsFrom(h.sheets.Audits).length;
  const pausedCount = objectsFrom(h.sheets.PausedAudits).length;
  const certCount = objectsFrom(h.sheets.CertSessions).length;
  const scheduleCount = objectsFrom(h.sheets.Schedules).length;
  const todoCount = objectsFrom(h.sheets.Todos).length;

  const removed = h.call({ action: 'deleteUser', token: admin.token, userId: brianId });
  assert.equal(removed.ok, true, removed.message);
  assert.equal(removed.userId, brianId);
  assert.equal(userRow(h, 'brian@example.com'), undefined);
  assert.ok(userRow(h, 'cassidy@example.com'));
  const userSheet = JSON.stringify(h.sheets.Users._rows);
  assert.equal(userSheet.includes(passwordHash), false);
  assert.equal(userSheet.toLowerCase().includes('brian@example.com'), false);
  assert.equal(userSheet.includes(brianId), false);

  const login = h.call({ action: 'login', email: 'brian@example.com', password: 'shared-secret' });
  assert.equal(login.ok, false);
  const gone = h.call({ action: 'me', token: brian.token });
  assert.equal(gone.error, 'unauthorized');
  const sessions = objectsFrom(h.sheets.Sessions);
  const brianSession = sessions.find((row) => String(row.userId) === brianId);
  assert.equal(String(brianSession.revoked), 'true');
  const adminSession = sessions.find((row) => String(row.userId) === admin.user.userId);
  assert.notEqual(String(adminSession.revoked), 'true');

  assert.equal(objectsFrom(h.sheets.Audits).length, auditCount);
  assert.equal(objectsFrom(h.sheets.Audits)[0].auditorEmail, 'brian@example.com');
  assert.equal(objectsFrom(h.sheets.PausedAudits).length, pausedCount);
  assert.equal(objectsFrom(h.sheets.CertSessions).length, certCount);
  assert.equal(objectsFrom(h.sheets.Schedules).length, scheduleCount);
  assert.equal(objectsFrom(h.sheets.Todos).length, todoCount);
  assert.equal(objectsFrom(h.sheets.Todos).find((row) => row.title === 'By id').assignedTo, brianId);

  const stillPaused = h.call({ action: 'listPausedAudits', token: admin.token, store: 'WPR' });
  assert.equal(stillPaused.ok, true, stillPaused.message);
  assert.equal(stillPaused.paused[0].auditorName, 'Brian');
  const certs = h.call({ action: 'listCertHome', token: admin.token });
  const savedSession = certs.sessions.find((row) => row.sessionId === session.session.sessionId);
  assert.equal(savedSession.employeeFirst, 'Pat');
  assert.equal(savedSession.employeeLast, 'Lee');
  assert.equal(savedSession.initialCertifierName, 'Brian');
  const schedules = h.call({ action: 'listSchedules', token: admin.token });
  assert.equal(schedules.schedules[0].assigneeEmail, 'brian@example.com');
  assert.equal(schedules.schedules[0].assigneeName, 'Deleted user');

  const after = h.call({ action: 'getPastDueReport', token: admin.token });
  const afterByTitle = {};
  after.items.forEach((item) => { afterByTitle[item.title] = item; });
  assert.equal(afterByTitle['By email'].displayName, 'Deleted user');
  assert.equal(afterByTitle['By email'].email, 'brian@example.com');
  assert.equal(afterByTitle['By id'].displayName, 'Deleted user');
  assert.equal(afterByTitle['By id'].email, '');
  assert.equal(afterByTitle['By id'].displayName.includes(brianId), false);

  const listed = h.call({ action: 'listUsers', token: admin.token });
  assert.equal(listed.users.some((person) => person.userId === brianId), false);
  assert.equal(listed.editor.admin, true);
  assert.equal(listed.editor.userId, admin.user.userId);
});

test('the delete confirm names the person and stays off non-admin screens', () => {
  const copy = deleteConfirmCopy('Brian Stone');
  assert.equal(copy.title, 'Are you sure?');
  assert.match(copy.remove, /Brian Stone/);
  assert.match(copy.remove, /permanently/);
  assert.match(copy.remove, /can't be undone/);
  assert.equal(copy.keep, 'Deactivate turns off their login but keeps them.');
  assert.equal(copy.confirm, 'Delete permanently');
  assert.equal(copy.deactivate, 'Deactivate instead');
  assert.equal(copy.cancel, 'Cancel');
  assert.equal(deleteConfirmCopy('').remove.includes('this person'), true);

  const admin = { admin: true, userId: 'admin-1' };
  const person = { userId: 'brian-1', name: 'Brian' };
  assert.equal(canShowDelete(admin, person), true);
  assert.equal(canShowDelete(admin, { userId: 'admin-1', name: 'Cassidy' }), false);
  assert.equal(canShowDelete({ admin: false, userId: 'gm-1' }, person), false);
  assert.equal(canShowDelete({ admin: false, userId: 'manager-1' }, person), false);
  assert.equal(canShowDelete(null, person), false);

  const source = fs.readFileSync(new URL('../js/users.js', import.meta.url), 'utf8');
  assert.match(source, /className = "danger"/);
  assert.match(source, /textContent = "Delete"/);
  assert.match(source, /canShowDelete\(editor, person\)/);
  assert.match(source, /deleteConfirmCopy\(person\.name\)/);

  const grouped = groupPastDueItems([{
    todoId: 'old',
    title: 'Old task',
    dueDate: '2026-03-01',
    status: 'todo',
    assignedTo: '00000000-0000-4000-8000-000000000099',
    email: '',
    displayName: '',
    unassigned: false,
  }]);
  assert.equal(grouped[0].displayName, 'Deleted user');
  assert.equal(grouped[0].email, '');
});
