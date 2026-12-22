import test from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, objectsFrom } from './gas-harness.js';

function setRole(h, email, role) {
  const rows = h.sheets.Users._rows;
  const headers = rows[0];
  const emailCol = headers.indexOf('email');
  const roleCol = headers.indexOf('role');
  rows.forEach((row) => {
    if (String(row[emailCol]).toLowerCase() === email) row[roleCol] = role;
  });
}

function setup() {
  const h = createHarness();
  h.context.B6_TEST_NOW = '2026-04-01T15:00:00.000Z';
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
  h.call({
    action: 'addUser', token: admin.token, name: 'Sam', email: 'sam@example.com',
    role: 'manager', store: 'WPR', password: 'shared-secret', mustChangePassword: false,
  });
  setRole(h, 'sam@example.com', 'employee');
  const brian = h.call({ action: 'login', email: 'brian@example.com', password: 'shared-secret' });
  const sam = h.call({ action: 'login', email: 'sam@example.com', password: 'shared-secret' });
  h.emails.length = 0;
  return { h, admin, brian, sam };
}

test('a team member can report a problem for their store, and status follows the rules', () => {
  const { h, admin, brian, sam } = setup();
  const machine = h.call({
    action: 'saveEquipment',
    token: brian.token,
    store: 'WPR',
    name: 'Walk-in Cooler',
    location: 'Kitchen',
    notes: 'Back wall',
    active: true,
  });
  assert.equal(machine.ok, true, machine.message);
  const equipmentId = machine.equipment[0].equipmentId;
  const deniedStore = h.call({
    action: 'createIssue',
    token: sam.token,
    store: 'WZ',
    title: 'No',
    category: 'Safety',
    urgency: 'High',
  });
  assert.equal(deniedStore.ok, false);
  assert.equal(deniedStore.error, 'forbidden');
  const created = h.call({
    action: 'createIssue',
    token: sam.token,
    store: 'WPR',
    title: 'Walk-in door not closing',
    description: 'Seal is torn',
    category: 'equipment',
    urgency: 'high',
    equipmentId,
    photoUrl: 'issues/WPR/upload1234/photo.jpg',
  });
  assert.equal(created.ok, true, created.message);
  assert.equal(created.issues.length, 1);
  assert.equal(created.issues[0].category, 'Equipment');
  assert.equal(created.issues[0].urgency, 'High');
  assert.equal(created.issues[0].status, 'open');
  assert.equal(created.issues[0].equipmentName, 'Walk-in Cooler');
  assert.equal(created.issues[0].reportedByName, 'Sam');
  const badPhoto = h.call({
    action: 'createIssue',
    token: sam.token,
    store: 'WPR',
    title: 'Bad photo',
    category: 'Other',
    urgency: 'Low',
    photoUrl: 'audits/not-a-photo',
  });
  assert.equal(badPhoto.ok, false);
  const issueId = created.issues[0].issueId;
  const resolved = h.call({
    action: 'updateIssue',
    token: sam.token,
    issueId,
    status: 'resolved',
    resolutionNotes: 'Tape on the seal for now',
  });
  assert.equal(resolved.ok, true, resolved.message);
  const closed = resolved.issues.find((issue) => issue.issueId === issueId);
  assert.equal(closed.status, 'resolved');
  assert.equal(closed.resolvedBy, 'sam@example.com');
  assert.equal(closed.resolutionNotes, 'Tape on the seal for now');
  const reopen = h.call({
    action: 'updateIssue',
    token: sam.token,
    issueId,
    status: 'open',
  });
  assert.equal(reopen.ok, false);
  assert.equal(reopen.error, 'forbidden');
  const manager = h.call({
    action: 'updateIssue',
    token: brian.token,
    issueId,
    status: 'in_progress',
    resolutionNotes: 'Parts ordered',
  });
  assert.equal(manager.ok, true, manager.message);
  const again = manager.issues.find((issue) => issue.issueId === issueId);
  assert.equal(again.status, 'in_progress');
  assert.equal(again.resolvedAt, '');
  const hidden = h.call({ action: 'listIssues', token: sam.token, store: 'WZ' });
  assert.equal(hidden.ok, false);
  const adminList = h.call({ action: 'listIssues', token: admin.token, status: 'in_progress' });
  assert.equal(adminList.issues.length, 1);
  const noPhoto = h.call({ action: 'signIssuePhoto', token: sam.token, store: 'WPR', mimeType: 'image/jpeg', byteLength: 1000, clientUploadId: 'upload1234', fileName: 'photo.jpg' });
  assert.equal(noPhoto.ok, false);
  assert.equal(noPhoto.error, 'media-not-configured');
});

test('turning an issue into a to-do happens once and keeps the link', () => {
  const { h, brian, sam } = setup();
  const created = h.call({
    action: 'createIssue',
    token: sam.token,
    store: 'WPR',
    title: 'Espresso leaking',
    description: 'Left group head',
    category: 'Maintenance',
    urgency: 'Medium',
  });
  const issueId = created.issues[0].issueId;
  const blocked = h.call({
    action: 'issueToTodo',
    token: sam.token,
    issueId,
    assigneeEmail: 'brian@example.com',
    dueDate: '2026-04-03',
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, 'forbidden');
  const made = h.call({
    action: 'issueToTodo',
    token: brian.token,
    issueId,
    assigneeEmail: 'brian@example.com',
    dueDate: '2026-04-03',
  });
  assert.equal(made.ok, true, made.message);
  assert.equal(made.alreadyLinked, false);
  assert.equal(h.emails.length, 1);
  assert.match(h.emails[0].body, /Espresso leaking/);
  const todos = objectsFrom(h.sheets.Todos);
  assert.equal(todos.length, 1);
  assert.equal(todos[0].kind, 'issue');
  assert.equal(todos[0].store, 'WPR');
  assert.equal(todos[0].dueDate, '2026-04-03');
  assert.equal(todos[0].assignedTo, 'brian@example.com');
  const row = objectsFrom(h.sheets.Issues)[0];
  assert.equal(row.linked_todo_id, todos[0].todoId);
  const again = h.call({
    action: 'issueToTodo',
    token: brian.token,
    issueId,
    assigneeEmail: 'sam@example.com',
    dueDate: '2026-04-10',
  });
  assert.equal(again.ok, true, again.message);
  assert.equal(again.alreadyLinked, true);
  assert.equal(objectsFrom(h.sheets.Todos).length, 1);
  assert.equal(objectsFrom(h.sheets.Issues)[0].linked_todo_id, todos[0].todoId);
});

test('equipment keeps a repair history and can be deactivated', () => {
  const { h, brian, sam } = setup();
  const saved = h.call({
    action: 'saveEquipment',
    token: brian.token,
    store: 'CPR',
    name: 'Espresso Machine #1',
    location: 'Counter',
    active: true,
  });
  const equipmentId = saved.equipment[0].equipmentId;
  h.call({
    action: 'createIssue', token: brian.token, store: 'CPR', title: 'First leak',
    category: 'Equipment', urgency: 'Low', equipmentId,
  });
  h.call({
    action: 'createIssue', token: brian.token, store: 'CPR', title: 'Second leak',
    category: 'Equipment', urgency: 'High', equipmentId,
  });
  const history = h.call({ action: 'getEquipment', token: sam.token, equipmentId });
  assert.equal(history.ok, false);
  const seen = h.call({ action: 'getEquipment', token: brian.token, equipmentId });
  assert.equal(seen.ok, true, seen.message);
  assert.equal(seen.issues.length, 2);
  assert.deepEqual(seen.issues.map((issue) => issue.title).sort(), ['First leak', 'Second leak']);
  const off = h.call({
    action: 'saveEquipment',
    token: brian.token,
    equipmentId,
    name: 'Espresso Machine #1',
    location: 'Counter',
    active: false,
  });
  assert.equal(off.equipment[0].active, false);
  const rejected = h.call({
    action: 'createIssue',
    token: brian.token,
    store: 'CPR',
    title: 'Still broken',
    category: 'Equipment',
    urgency: 'Medium',
    equipmentId,
  });
  assert.equal(rejected.ok, false);
  const staff = h.call({
    action: 'saveEquipment',
    token: sam.token,
    store: 'WPR',
    name: 'Not allowed',
    active: true,
  });
  assert.equal(staff.ok, false);
  assert.equal(staff.error, 'forbidden');
});

test('the home payload includes an open issue and leaves out a resolved one', () => {
  const { h, admin } = setup();
  const created = h.call({
    action: 'createIssue',
    token: admin.token,
    store: 'WZ',
    title: 'Test leak',
    category: 'Maintenance',
    urgency: 'Low',
  });
  assert.equal(created.ok, true, created.message);
  const resolved = h.call({
    action: 'createIssue',
    token: admin.token,
    store: 'WZ',
    title: 'Already fixed',
    category: 'Maintenance',
    urgency: 'High',
  });
  assert.equal(resolved.ok, true, resolved.message);
  const closed = h.call({
    action: 'updateIssue',
    token: admin.token,
    issueId: resolved.issues.find((item) => item.title === 'Already fixed').issueId,
    status: 'resolved',
  });
  assert.equal(closed.ok, true, closed.message);
  const home = h.call({ action: 'getHome', token: admin.token });
  assert.equal(home.ok, true, home.message);
  const titles = (home.home.issues || []).map((item) => item.title);
  assert.equal(titles.includes('Test leak'), true);
  assert.equal(titles.includes('Already fixed'), false);
  const leak = home.home.issues.find((item) => item.title === 'Test leak');
  assert.equal(leak.store, 'WZ');
  assert.equal(leak.category, 'Maintenance');
  assert.equal(leak.urgency, 'Low');
});
