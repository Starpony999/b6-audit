import test from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, objectsFrom } from './gas-harness.js';
import { VIEW_AS_READ_ACTIONS, viewAsBlocks } from '../js/view-as.js';

const FILTERS = {
  people: ['brian@example.com'],
  due: 'past',
  statuses: ['todo', 'in_progress'],
  hideClosed: true,
};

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

function addUser(h, token, fields) {
  const added = h.call(Object.assign({
    action: 'addUser',
    token,
    password: 'shared-secret',
    mustChangePassword: false,
  }, fields));
  assert.equal(added.ok, true, added.message);
  return added;
}

function login(h, email) {
  const session = h.call({ action: 'login', email, password: 'shared-secret' });
  assert.equal(session.ok, true, session.message);
  return session;
}

function userId(h, email) {
  return objectsFrom(h.sheets.Users).find((row) => String(row.email).toLowerCase() === email).userId;
}

function setup() {
  const h = createHarness();
  const admin = bootAdmin(h);
  addUser(h, admin.token, {
    name: 'Riley',
    email: 'riley@example.com',
    role: 'admin',
    store: 'ALL',
  });
  addUser(h, admin.token, {
    name: 'Brian',
    email: 'brian@example.com',
    role: 'manager',
    store: 'WPR',
  });
  return {
    h,
    admin,
    riley: login(h, 'riley@example.com'),
    manager: login(h, 'brian@example.com'),
  };
}

test('saved report views need past due access, and View as can list but not save or delete', () => {
  const { h, admin, riley, manager } = setup();
  assert.equal(VIEW_AS_READ_ACTIONS.indexOf('listReportViews') !== -1, true);
  assert.equal(viewAsBlocks('listReportViews'), false);
  assert.equal(viewAsBlocks('saveReportView'), true);
  assert.equal(viewAsBlocks('deleteReportView'), true);

  ['listReportViews', 'saveReportView', 'deleteReportView'].forEach((action) => {
    const denied = h.call({ action, token: manager.token, name: 'Nope', filters: FILTERS, id: 'x' });
    assert.equal(denied.ok, false, action);
    assert.equal(denied.error, 'forbidden', action + ' ' + denied.message);
  });

  const listed = h.call({ action: 'listReportViews', token: admin.token });
  assert.equal(listed.ok, true, listed.message);
  assert.deepEqual(listed.views, []);
  assert.ok(h.sheets.ReportViews);
  const headers = h.sheets.ReportViews._rows[0].map((cell) => String(cell || '').trim());
  ['id', 'name', 'filters_json', 'created_by', 'created_at', 'owner_email'].forEach((header) => {
    assert.equal(headers.includes(header), true, header);
  });

  const previewList = h.call({
    action: 'listReportViews',
    token: admin.token,
    viewAs: { userId: userId(h, 'riley@example.com') },
  });
  assert.equal(previewList.ok, true, previewList.message);

  const previewSave = h.call({
    action: 'saveReportView',
    token: admin.token,
    viewAs: { userId: userId(h, 'riley@example.com') },
    name: 'Preview',
    filters: FILTERS,
  });
  assert.equal(previewSave.error, 'view-as-readonly');

  const previewDelete = h.call({
    action: 'deleteReportView',
    token: admin.token,
    viewAs: { userId: userId(h, 'riley@example.com') },
    id: 'missing',
  });
  assert.equal(previewDelete.error, 'view-as-readonly');
  assert.equal(riley.ok, true);
});

test('saving trims the view name, stores filters, and deletes cleanly', () => {
  const { h, admin } = setup();
  const blank = h.call({ action: 'saveReportView', token: admin.token, name: '   ', filters: FILTERS });
  assert.equal(blank.ok, false);
  assert.equal(blank.error, 'bad-request');

  const tooLong = h.call({
    action: 'saveReportView',
    token: admin.token,
    name: 'x'.repeat(81),
    filters: FILTERS,
  });
  assert.equal(tooLong.error, 'bad-request');

  const missingFilters = h.call({ action: 'saveReportView', token: admin.token, name: 'Mine' });
  assert.equal(missingFilters.error, 'bad-request');

  const saved = h.call({
    action: 'saveReportView',
    token: admin.token,
    name: '  Morning past due  ',
    filters: FILTERS,
  });
  assert.equal(saved.ok, true, saved.message);
  assert.equal(saved.view.name, 'Morning past due');
  assert.deepEqual(saved.view.filters, FILTERS);
  assert.equal(saved.views.length, 1);

  const row = objectsFrom(h.sheets.ReportViews)[0];
  assert.equal(row.owner_email, 'cassidy@example.com');
  assert.equal(row.name, 'Morning past due');

  const renamed = h.call({
    action: 'saveReportView',
    token: admin.token,
    id: saved.view.id,
    name: 'Evening past due',
    filters: Object.assign({}, FILTERS, { due: 'today' }),
  });
  assert.equal(renamed.ok, true, renamed.message);
  assert.equal(renamed.view.name, 'Evening past due');
  assert.equal(renamed.view.filters.due, 'today');
  assert.equal(objectsFrom(h.sheets.ReportViews).length, 1);

  const listed = h.call({ action: 'listReportViews', token: admin.token });
  assert.equal(listed.views[0].name, 'Evening past due');

  const deleted = h.call({ action: 'deleteReportView', token: admin.token, id: saved.view.id });
  assert.equal(deleted.ok, true, deleted.message);
  assert.deepEqual(deleted.views, []);
  assert.equal(objectsFrom(h.sheets.ReportViews).length, 0);
});

test('user A cannot see, overwrite, or delete user B saved views', () => {
  const { h, admin, riley } = setup();
  const cassidyView = h.call({
    action: 'saveReportView',
    token: admin.token,
    name: 'Cassidy week',
    filters: FILTERS,
  });
  assert.equal(cassidyView.ok, true, cassidyView.message);

  const rileyView = h.call({
    action: 'saveReportView',
    token: riley.token,
    name: 'Riley today',
    filters: Object.assign({}, FILTERS, { due: 'today' }),
  });
  assert.equal(rileyView.ok, true, rileyView.message);

  const cassidyList = h.call({ action: 'listReportViews', token: admin.token });
  assert.deepEqual(cassidyList.views.map((view) => view.name), ['Cassidy week']);
  const rileyList = h.call({ action: 'listReportViews', token: riley.token });
  assert.deepEqual(rileyList.views.map((view) => view.name), ['Riley today']);

  const steal = h.call({
    action: 'saveReportView',
    token: riley.token,
    id: cassidyView.view.id,
    name: 'Stolen',
    filters: FILTERS,
  });
  assert.equal(steal.ok, false);
  assert.equal(steal.error, 'not-found');
  assert.equal(objectsFrom(h.sheets.ReportViews).find((row) => row.id === cassidyView.view.id).name, 'Cassidy week');

  const wipe = h.call({
    action: 'deleteReportView',
    token: riley.token,
    id: cassidyView.view.id,
  });
  assert.equal(wipe.ok, false);
  assert.equal(wipe.error, 'not-found');
  assert.equal(objectsFrom(h.sheets.ReportViews).some((row) => row.id === cassidyView.view.id), true);

  const preview = h.call({
    action: 'listReportViews',
    token: admin.token,
    viewAs: { userId: userId(h, 'riley@example.com') },
  });
  assert.equal(preview.ok, true, preview.message);
  assert.deepEqual(preview.views.map((view) => view.name), ['Riley today']);
});
