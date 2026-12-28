import test from 'node:test';
import assert from 'node:assert/strict';
import { createHarness } from './gas-harness.js';
import { DEFAULT_PAST_DUE_FILTERS } from '../js/past-due-filters.js';
import {
  REPORT_EXPORT_COLUMNS,
  buildReportsExport,
  buildReportsXlsx,
  currentFilteredReportItems,
  readZipEntries,
  renderReportsPdfHtml,
  reportsExcelFilename,
  reportsFilterSummary,
  reportsSheetPayload,
} from '../js/past-due-export.js';

const today = '2026-04-01';

function item(fields) {
  return Object.assign({
    todoId: fields.title,
    title: fields.title,
    dueDate: fields.dueDate,
    status: fields.status || 'todo',
    assignedTo: fields.email || '',
    email: fields.email || '',
    displayName: fields.displayName || fields.email || 'Unassigned',
    unassigned: !fields.email,
    store: fields.store || 'WPR',
    details: fields.details || '',
    assignedBy: fields.assignedBy || '',
    daysOverdue: fields.dueDate < today ? 4 : 0,
    daysFromToday: fields.dueDate < today ? -4 : 1,
  }, fields);
}

const report = {
  today,
  timezone: 'America/Chicago',
  people: [
    { email: 'brian@example.com', name: 'Brian' },
    { email: 'pat@example.com', name: 'Pat' },
  ],
  items: [
    item({ title: 'Old open', dueDate: '2026-03-20', email: 'brian@example.com', displayName: 'Brian', details: 'Wipe "glass", lobby', assignedBy: 'cassidy@example.com' }),
    item({ title: 'Old done', dueDate: '2026-03-20', status: 'complete', email: 'brian@example.com', displayName: 'Brian' }),
    item({ title: 'Pat task', dueDate: '2026-03-18', email: 'pat@example.com', displayName: 'Pat', store: 'WZ' }),
    item({ title: 'Hidden closed', dueDate: '2026-03-10', status: "Can't do", email: 'brian@example.com', displayName: 'Brian' }),
    item({ title: 'Due today', dueDate: '2026-04-01', email: 'brian@example.com', displayName: 'Brian' }),
  ],
};

test('the export summary and rows follow the active Reports filters', () => {
  const filters = Object.assign({}, DEFAULT_PAST_DUE_FILTERS, { people: ['brian@example.com'] });
  const summary = reportsFilterSummary(filters, report.people, { storeLabel: 'Pizza Ranch' });
  assert.match(summary, /Store: Pizza Ranch/);
  assert.match(summary, /Assignee: Brian/);
  assert.match(summary, /Due date: Past due/);
  assert.match(summary, /Hide closed/);
  const visible = currentFilteredReportItems(report, filters, today, { company: 'ranch', stores: ['WPR', 'CPR'] });
  assert.deepEqual(visible.map((row) => row.title), ['Old open']);
  const payload = buildReportsExport(report, filters, { company: 'ranch', stores: ['WPR', 'CPR'], storeLabel: 'Pizza Ranch' });
  assert.equal(payload.resultCount, 1);
  assert.equal(payload.rows[0].task, 'Old open');
  assert.equal(payload.rows[0].assignee, 'Brian');
  assert.equal(payload.rows[0].assignedBy, 'cassidy@example.com');
  assert.equal(payload.rows.some((row) => row.task === 'Old done' || row.task === 'Pat task' || row.task === 'Due today'), false);
  assert.equal(payload.fileName, 'B6-Reports-2026-04-01.xlsx');
  const empty = buildReportsExport(report, Object.assign({}, filters, { people: ['nobody@example.com'] }), {});
  assert.equal(empty.resultCount, 0);
  assert.equal(empty.emptyNote, '0 results matching filters');
});

test('exports keep a ?store=WPR Reports filter even when company is all', () => {
  const visible = currentFilteredReportItems(report, DEFAULT_PAST_DUE_FILTERS, today, {
    company: 'all',
    store: 'WPR',
    stores: ['WPR'],
    storeLabel: 'WPR',
  });
  assert.deepEqual(visible.map((row) => row.title), ['Old open']);
  assert.equal(visible.some((row) => row.store === 'WZ'), false);
  const payload = buildReportsExport(report, DEFAULT_PAST_DUE_FILTERS, {
    company: 'all',
    store: 'WPR',
    stores: ['WPR'],
    storeLabel: 'WPR',
  });
  assert.equal(payload.resultCount, 1);
  assert.equal(payload.rows[0].task, 'Old open');
  assert.equal(payload.rows[0].store, 'WPR');
  assert.equal(payload.rows.some((row) => row.task === 'Pat task'), false);
  assert.match(payload.filterSummary, /Store: WPR/);
});

test('the PDF print view is branded and leaves out page buttons', () => {
  const payload = buildReportsExport(report, DEFAULT_PAST_DUE_FILTERS, {});
  const html = renderReportsPdfHtml(payload);
  assert.match(html, /B6 MANAGEMENT · REPORTS/);
  assert.match(html, /To-Do Report/);
  assert.match(html, /As of Apr 1, 2026/);
  assert.match(html, /FILTERS|Filters/);
  assert.match(html, /Due: Past due/);
  assert.match(html, /Old open/);
  assert.match(html, /Pat task/);
  assert.match(html, /Wipe &quot;glass&quot;, lobby/);
  assert.doesNotMatch(html, /Old done/);
  assert.doesNotMatch(html, /Delete/);
  assert.doesNotMatch(html, /Refresh/);
  const emptyHtml = renderReportsPdfHtml(buildReportsExport(report, Object.assign({}, DEFAULT_PAST_DUE_FILTERS, { people: ['nobody@example.com'] }), {}));
  assert.match(emptyHtml, /No tasks match the selected filters/);
});

test('the Excel file is a real xlsx with every column and escaped text', () => {
  const payload = buildReportsExport(report, DEFAULT_PAST_DUE_FILTERS, {});
  payload.rows[0].details = 'Say "hello", then <wait> & go';
  const bytes = buildReportsXlsx(payload);
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  const entries = readZipEntries(bytes);
  const names = entries.map((entry) => entry.name);
  assert.ok(names.includes('[Content_Types].xml'));
  assert.ok(names.includes('xl/workbook.xml'));
  assert.ok(names.includes('xl/worksheets/sheet1.xml'));
  const sheet = entries.find((entry) => entry.name === 'xl/worksheets/sheet1.xml').text;
  REPORT_EXPORT_COLUMNS.forEach((column) => {
    assert.match(sheet, new RegExp(column.label));
  });
  assert.match(sheet, /B6 Reports/);
  assert.match(sheet, /As of 2026-04-01/);
  assert.match(sheet, /Filters:/);
  assert.match(sheet, /Say &quot;hello&quot;, then &lt;wait&gt; &amp; go/);
  assert.match(sheet, /Old open/);
  assert.doesNotMatch(sheet, /Old done/);
  assert.equal(reportsExcelFilename('2026-12-21'), 'B6-Reports-2026-12-21.xlsx');
  const clipped = reportsSheetPayload({ asOf: '2026-04-01', filterSummary: 'Due date: Past due', rows: payload.rows });
  assert.equal(clipped.rows.length, payload.rows.length);
  assert.equal(clipped.rows[0].task, 'Old open');
});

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

test('exportReportsSheet needs past-due access, stays blocked in View as, and shares the sheet', () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const added = h.call({
    action: 'addUser',
    token: admin.token,
    name: 'Brian',
    email: 'brian@example.com',
    role: 'manager',
    store: 'WPR',
    password: 'shared-secret',
    mustChangePassword: false,
  });
  assert.equal(added.ok, true, added.message);
  const manager = h.call({ action: 'login', email: 'brian@example.com', password: 'shared-secret' });
  assert.equal(manager.ok, true, manager.message);

  const denied = h.call({
    action: 'exportReportsSheet',
    token: manager.token,
    asOf: '2026-04-01',
    filterSummary: 'Due date: Past due',
    rows: [{ assignee: 'Brian', task: 'Old open' }],
  });
  assert.equal(denied.error, 'forbidden');
  assert.equal(h.spreadsheets.length, 0);

  const preview = h.call({
    action: 'exportReportsSheet',
    token: admin.token,
    viewAs: { userId: added.user.userId },
    asOf: '2026-04-01',
    filterSummary: 'Due date: Past due',
    rows: [{ assignee: 'Brian', task: 'Old open' }],
  });
  assert.equal(preview.error, 'view-as-readonly');
  assert.equal(h.spreadsheets.length, 0);

  const created = h.call({
    action: 'exportReportsSheet',
    token: admin.token,
    asOf: '2026-04-01',
    filterSummary: 'Assignee: Brian · Due date: Past due · Hide closed',
    rows: [{
      assignee: 'Brian',
      email: 'brian@example.com',
      store: 'WPR',
      task: 'Old open',
      details: 'Wipe glass',
      dueDate: '2026-03-20',
      daysOverdue: '12',
      status: 'To do',
      assignedBy: 'cassidy@example.com',
    }],
  });
  assert.equal(created.ok, true, created.message);
  assert.equal(created.rowCount, 1);
  assert.equal(created.title, 'B6 Reports — 2026-04-01');
  assert.match(created.url, /^https:\/\/docs\.google\.com\/spreadsheets\/d\/sheet-0\/edit$/);
  assert.equal(h.spreadsheets.length, 1);
  const book = h.spreadsheets[0];
  assert.deepEqual(book._editors, ['cassidy@example.com']);
  assert.deepEqual(book._sharing, { access: 'ANYONE_WITH_LINK', permission: 'VIEW' });
  const grid = book._grid;
  assert.equal(grid[0][0], 'B6 Reports');
  assert.match(String(grid[1][0]), /As of 2026-04-01/);
  assert.match(String(grid[1][0]), /Filters: Assignee: Brian/);
  assert.deepEqual(grid[3], ['Assignee', 'Email', 'Store', 'Task', 'Details', 'Due Date', 'Days Overdue', 'Status', 'Assigned By']);
  assert.equal(grid[4][3], 'Old open');
  assert.equal(grid[4][8], 'cassidy@example.com');
  assert.equal(book._styles.headerBackground, '#4B2E1E');
  assert.equal(book._styles.headerColor, '#FFFFFF');
  assert.equal(book._sheet._frozen, 4);

  const empty = h.call({
    action: 'exportReportsSheet',
    token: admin.token,
    asOf: '2026-04-01',
    filterSummary: 'Assignee: Nobody',
    rows: [],
  });
  assert.equal(empty.ok, true, empty.message);
  assert.equal(empty.rowCount, 0);
  assert.match(String(h.spreadsheets[1]._grid[1][0]), /0 results matching filters/);
});
