import test from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, objectsFrom } from './gas-harness.js';

function parts(key) {
  const bits = key.split('-').map(Number);
  return { y: bits[0], m: bits[1], d: bits[2], key, tz: 'America/Chicago' };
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
  const template = h.call({
    action: 'createTemplate', token: admin.token, name: 'Opening', appliesTo: 'RANCH',
  });
  const brian = h.call({ action: 'login', email: 'brian@example.com', password: 'shared-secret' });
  h.emails.length = 0;
  return { h, admin, brian, templateId: template.template.templateId };
}

function setRole(h, email, role) {
  const rows = h.sheets.Users._rows;
  const headers = rows[0];
  const emailCol = headers.indexOf('email');
  const roleCol = headers.indexOf('role');
  rows.forEach((row) => {
    if (String(row[emailCol]).toLowerCase() === email) row[roleCol] = role;
  });
}

test('cadence math covers daily, weekly, monthly, month-end, and year rollover', () => {
  const h = createHarness();
  const next = h.context.nextRunOnOrAfter_;
  const advance = h.context.advanceRun_;
  assert.equal(advance({ frequency: 'daily' }, parts('2026-12-31')).key, '2027-01-01');
  assert.equal(next({ frequency: 'weekly', weekday: '1' }, parts('2026-04-01')).key, '2026-04-06');
  assert.equal(next({ frequency: 'weekly', weekday: '3' }, parts('2026-04-01')).key, '2026-04-01');
  assert.equal(advance({ frequency: 'weekly' }, parts('2026-04-06')).key, '2026-04-13');
  assert.equal(next({ frequency: 'monthly', monthDay: '1' }, parts('2026-12-15')).key, '2027-01-01');
  assert.equal(advance({ frequency: 'monthly', monthDay: '1' }, parts('2026-12-01')).key, '2027-01-01');
  assert.equal(h.context.monthlyParts_(2026, 2, 'last').key, '2026-02-28');
  assert.equal(advance({ frequency: 'monthly', monthDay: 'last' }, parts('2026-01-31')).key, '2026-02-28');
  assert.equal(advance({ frequency: 'monthly', monthDay: 'last' }, parts('2024-02-29')).key, '2024-03-31');
  assert.equal(advance({ frequency: 'monthly', monthDay: 'last' }, parts('2026-12-31')).key, '2027-01-31');
  assert.equal(next({ frequency: 'once' }, parts('2026-04-01')).key, '2026-04-01');
});

test('a monthly schedule is created once per date even if generation runs twice', () => {
  const { h, admin } = setup();
  const saved = h.call({
    action: 'saveSchedule',
    token: admin.token,
    kind: 'task',
    title: "1st of Month FOH To Do's",
    details: 'Front of house opening list',
    stores: ['WPR'],
    assigneeEmail: 'brian@example.com',
    frequency: 'monthly',
    monthDay: '1',
    dueInDays: 0,
    startDate: '2026-04-01',
  });
  assert.equal(saved.ok, true, saved.message);
  assert.match(saved.schedules[0].summary, /Monthly on the 1st/);
  assert.match(saved.schedules[0].summary, /WPR/);
  const first = h.call({ action: 'generateSchedules', token: admin.token });
  const second = h.call({ action: 'generateSchedules', token: admin.token });
  assert.equal(first.created, 1);
  assert.equal(second.created, 0);
  const todos = objectsFrom(h.sheets.Todos);
  assert.equal(todos.length, 1);
  assert.equal(todos[0].title, "1st of Month FOH To Do's");
  assert.equal(todos[0].kind, 'task');
  assert.equal(todos[0].store, 'WPR');
  assert.equal(todos[0].dueDate, '2026-04-01');
  assert.equal(todos[0].assignedTo, 'brian@example.com');
  assert.equal(h.emails.length, 1);
  const row = objectsFrom(h.sheets.Schedules)[0];
  assert.equal(row.next_run_date, '2026-05-01');
  assert.equal(row.last_generated_date, '2026-04-01');
  const sheet = h.sheets.Schedules;
  const headers = sheet._rows[0];
  sheet._rows[1][headers.indexOf('next_run_date')] = '2026-04-01';
  const again = h.call({ action: 'generateSchedules', token: admin.token, scheduleId: row.schedule_id });
  assert.equal(again.created, 0);
  assert.equal(objectsFrom(h.sheets.Todos).length, 1);
  assert.equal(objectsFrom(h.sheets.Schedules)[0].next_run_date, '2026-05-01');
});

test('one-time, daily, and scheduled audits follow the same generator', () => {
  const { h, admin, templateId } = setup();
  h.call({
    action: 'saveSchedule',
    token: admin.token,
    kind: 'task',
    title: 'Once',
    stores: 'WPR',
    frequency: 'one-time',
    startDate: '2026-04-01',
  });
  h.call({
    action: 'saveSchedule',
    token: admin.token,
    kind: 'audit',
    title: '',
    templateId,
    stores: ['WPR', 'CPR'],
    assigneeEmail: 'brian@example.com',
    frequency: 'daily',
    dueInDays: 2,
    startDate: '2026-04-01',
  });
  const made = h.call({ action: 'generateSchedules', token: admin.token });
  assert.equal(made.created, 3);
  const todos = objectsFrom(h.sheets.Todos);
  const audits = todos.filter((row) => row.kind === 'audit');
  assert.equal(audits.length, 2);
  assert.equal(audits[0].templateId, templateId);
  assert.equal(audits[0].dueDate, '2026-04-03');
  assert.deepEqual(audits.map((row) => row.store).sort(), ['CPR', 'WPR']);
  const schedules = objectsFrom(h.sheets.Schedules);
  const once = schedules.find((row) => row.title === 'Once');
  assert.equal(String(once.active), 'false');
  const daily = schedules.find((row) => row.kind === 'audit');
  assert.equal(daily.next_run_date, '2026-04-02');
  assert.equal(daily.title, 'Opening');
  const repeat = h.call({ action: 'generateSchedules', token: admin.token });
  assert.equal(repeat.created, 0);
  assert.equal(objectsFrom(h.sheets.Todos).length, 3);
});

test('the daily reminder creates due schedules and does not duplicate them', () => {
  const { h, admin } = setup();
  h.call({
    action: 'saveSchedule',
    token: admin.token,
    kind: 'task',
    title: 'Daily wipe',
    stores: 'CPR',
    assigneeEmail: 'brian@example.com',
    frequency: 'daily',
    startDate: '2026-04-01',
  });
  const ran = h.context.sendTodoReminders();
  assert.equal(ran.schedules.created, 1);
  assert.equal(objectsFrom(h.sheets.Todos).length, 1);
  h.context.sendTodoReminders();
  assert.equal(objectsFrom(h.sheets.Todos).length, 1);
});

test('only managers and admins can change schedules, and only inside their stores', () => {
  const { h, admin, brian } = setup();
  const ok = h.call({
    action: 'saveSchedule',
    token: brian.token,
    kind: 'task',
    title: 'Ranch list',
    stores: ['WPR', 'CPR'],
    frequency: 'weekly',
    weekday: '1',
    startDate: '2026-04-06',
  });
  assert.equal(ok.ok, true, ok.message);
  assert.equal(ok.schedules.length, 1);
  const outside = h.call({
    action: 'saveSchedule',
    token: brian.token,
    kind: 'task',
    title: 'Coffee',
    stores: 'WZ',
    frequency: 'daily',
  });
  assert.equal(outside.ok, false);
  assert.equal(outside.error, 'forbidden');
  const paused = h.call({
    action: 'setScheduleActive',
    token: brian.token,
    scheduleId: ok.schedules[0].scheduleId,
    active: false,
  });
  assert.equal(paused.ok, true, paused.message);
  assert.equal(paused.schedules[0].active, false);
  setRole(h, 'brian@example.com', 'employee');
  const denied = h.call({ action: 'listSchedules', token: brian.token });
  assert.equal(denied.ok, false);
  assert.equal(denied.error, 'forbidden');
  const removed = h.call({
    action: 'deleteSchedule',
    token: admin.token,
    scheduleId: ok.schedules[0].scheduleId,
  });
  assert.equal(removed.ok, true, removed.message);
  assert.equal(removed.schedules.length, 0);
});

test('a blank first date on Dec 15 Central is due that day, and a finished one-time schedule is complete', () => {
  const { h, admin } = setup();
  h.context.B6_TEST_NOW = '2026-12-16T03:30:00.000Z';
  const fresh = h.call({ action: 'login', email: 'cassidy@example.com', password: 'correct-horse' });
  admin.token = fresh.token;
  assert.equal(h.context.calendarTodayParts_().key, '2026-12-15');
  assert.equal(h.context.formatDueLabel_(h.context.parseDueCalendarDay_('2026-12-15')), 'Dec 15, 2026');
  assert.equal(h.context.parseDueCalendarDay_('2026-12-15T00:00:00.000Z').key, '2026-12-15');
  const saved = h.call({
    action: 'saveSchedule',
    token: admin.token,
    kind: 'task',
    title: 'TEST Karak',
    stores: ['WZ'],
    frequency: 'once',
    startDate: '',
    dueInDays: 0,
  });
  assert.equal(saved.ok, true, saved.message);
  const row = saved.schedules[0];
  assert.equal(row.startDate, '2026-12-15');
  assert.equal(row.nextRunDate, '2026-12-15');
  assert.match(row.summary, /Next: Dec 15, 2026/);
  assert.doesNotMatch(row.summary, /Dec 14/);
  h.context.SpreadsheetApp.getActiveSpreadsheet().timeZone = 'UTC';
  const sheet = h.sheets.Schedules;
  const headers = sheet._rows[0];
  sheet._rows[1][headers.indexOf('next_run_date')] = new Date(Date.UTC(2026, 11, 15));
  sheet._rows[1][headers.indexOf('start_date')] = new Date(Date.UTC(2026, 11, 15));
  const made = h.call({ action: 'generateSchedules', token: admin.token, scheduleId: row.scheduleId });
  assert.equal(made.created, 1, made.message);
  assert.equal(made.today, '2026-12-15');
  const todo = objectsFrom(h.sheets.Todos)[0];
  assert.equal(todo.dueDate, '2026-12-15');
  const listed = h.call({ action: 'listSchedules', token: admin.token });
  const done = listed.schedules.find((item) => item.title === 'TEST Karak');
  assert.equal(done.completed, true);
  assert.equal(done.active, false);
  assert.match(done.summary, /^Complete · One-time/);
  assert.doesNotMatch(done.summary, /Paused/);
  const again = h.call({ action: 'generateSchedules', token: admin.token, scheduleId: row.scheduleId });
  assert.equal(again.created, 0);
  assert.equal(again.alreadyDone, true);
  assert.equal(objectsFrom(h.sheets.Todos).length, 1);
});

test('repeating work uses the todos permission, including a saved schedules extra', () => {
  const { h, admin, templateId } = setup();
  h.call({
    action: 'addUser', token: admin.token, name: 'Riley', email: 'riley@example.com',
    storeRoles: { WPR: 'trainer' }, extraPermissions: ['schedules'],
    password: 'shared-secret', mustChangePassword: false,
  });
  const riley = h.call({ action: 'login', email: 'riley@example.com', password: 'shared-secret' });
  assert.equal(riley.ok, true, riley.message);
  assert.equal(riley.user.extraPermissions.includes('todos'), true);
  const listed = h.call({ action: 'listSchedules', token: riley.token });
  assert.equal(listed.ok, true, listed.message);
  const saved = h.call({
    action: 'saveSchedule',
    token: riley.token,
    kind: 'audit',
    templateId,
    stores: ['WPR'],
    frequency: 'daily',
    startDate: '2026-04-01',
    due_date_locked: true,
  });
  assert.equal(saved.ok, true, saved.message);
  const generated = h.call({ action: 'generateSchedules', token: riley.token, scheduleId: saved.schedules[0].scheduleId });
  assert.equal(generated.ok, true, generated.message);
  const todo = objectsFrom(h.sheets.Todos).find((row) => row.kind === 'audit');
  assert.equal(String(todo.due_date_locked), 'true');
});

test('home loads from one request', () => {
  const { h, admin } = setup();
  const home = h.call({ action: 'getHome', token: admin.token });
  assert.equal(home.ok, true, home.message);
  assert.ok(Array.isArray(home.home.todos));
  assert.ok(Array.isArray(home.home.paused));
  assert.ok(Array.isArray(home.home.sessions));
  assert.ok(Array.isArray(home.home.logs));
  assert.ok(home.home.pastDue);
});
