import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PAST_DUE_FILTERS } from '../js/past-due-filters.js';
import {
  buildReportsExport,
  renderReportsPdfHtml,
  reportsFilterPills,
  reportsPdfDocument,
  reportsPdfMetrics,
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
    { email: 'brian@example.com', name: 'Brian Example' },
    { email: 'pat@example.com', name: 'Pat' },
  ],
  items: [
    item({
      title: 'Old open',
      dueDate: '2026-03-20',
      email: 'brian@example.com',
      displayName: 'Brian Example',
      details: 'Wipe "glass", lobby\nCheck the mats',
      assignedBy: 'cassidy@example.com',
    }),
    item({
      title: 'Brian progress',
      dueDate: '2026-04-01',
      status: 'in_progress',
      email: 'brian@example.com',
      displayName: 'Brian Example',
      store: 'CPR',
    }),
    item({ title: 'Pat task', dueDate: '2026-03-18', email: 'pat@example.com', displayName: 'Pat', store: 'WZ' }),
    item({ title: 'Old done', dueDate: '2026-03-20', status: 'complete', email: 'brian@example.com', displayName: 'Brian Example' }),
  ],
};

test('the redesigned PDF HTML uses print page rules and exact color', () => {
  const html = renderReportsPdfHtml(buildReportsExport(report, DEFAULT_PAST_DUE_FILTERS, {
    generatedAt: '2026-04-01T15:04:00.000Z',
  }));
  assert.match(html, /@page\s*\{\s*size:\s*letter;\s*margin:\s*0\.55in 0\.55in 0\.65in;\s*\}/);
  assert.match(html, /print-color-adjust:\s*exact/);
  assert.match(html, /-webkit-print-color-adjust:\s*exact/);
  assert.match(html, /font-variant-numeric:\s*tabular-nums/);
  assert.match(html, /#2B1B12/);
  assert.match(html, /#FAF6F0/);
  assert.match(html, /#E8DFD3/);
});

test('the PDF masthead uses the saved view name and formatted dates', () => {
  const payload = buildReportsExport(report, DEFAULT_PAST_DUE_FILTERS, {
    savedViewName: 'Brian past due',
    generatedAt: '2026-04-01T15:04:00.000Z',
  });
  const html = renderReportsPdfHtml(payload);
  assert.equal(payload.title, 'Brian past due');
  assert.match(html, /B6 MANAGEMENT · REPORTS/);
  assert.match(html, /<h1>Brian past due<\/h1>/);
  assert.match(html, /As of Apr 1, 2026/);
  assert.match(html, /Generated /);
  const untitled = renderReportsPdfHtml(buildReportsExport(report, DEFAULT_PAST_DUE_FILTERS, {}));
  assert.match(untitled, /<h1>To-Do Report<\/h1>/);
});

test('executive KPI metrics are computed from the filtered export rows', () => {
  const filters = Object.assign({}, DEFAULT_PAST_DUE_FILTERS, {
    due: 'all',
    statuses: ['todo', 'in_progress'],
    hideClosed: true,
  });
  const payload = buildReportsExport(report, filters, {});
  const metrics = reportsPdfMetrics(payload);
  assert.equal(payload.resultCount, 3);
  assert.deepEqual(metrics, {
    total: 3,
    pastDue: 2,
    people: 2,
    stores: 3,
    storeCodes: ['WPR', 'CPR', 'WZ'],
  });
  const html = renderReportsPdfHtml(payload);
  assert.match(html, /Total Tasks/);
  assert.match(html, /Past Due/);
  assert.match(html, /People/);
  assert.match(html, /Stores/);
  assert.match(html, /data-kpi="total-tasks">3</);
  assert.match(html, /data-kpi="past-due">2</);
  assert.match(html, /data-kpi="people">2</);
  assert.match(html, /data-kpi="stores">3</);
  assert.match(html, /WPR, CPR, WZ/);
  assert.match(html, /reports-export-kpi-value is-alert/);
});

test('active filters render as pill tags, or All tasks when none are set', () => {
  const filters = Object.assign({}, DEFAULT_PAST_DUE_FILTERS, { people: ['brian@example.com'] });
  const pills = reportsFilterPills(filters, report.people, { storeLabel: 'Pizza Ranch' });
  assert.deepEqual(pills, [
    'Store: Pizza Ranch',
    'Assignee: Brian Example',
    'Due: Past due',
    'Status: To do',
    'Status: In progress',
    'Hide closed',
  ]);
  const html = renderReportsPdfHtml(buildReportsExport(report, filters, { storeLabel: 'Pizza Ranch', company: 'ranch' }));
  assert.match(html, /reports-export-filters-label">Filters</);
  pills.forEach((pill) => {
    assert.match(html, new RegExp('reports-export-pill">' + pill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '<'));
  });
  const open = reportsFilterPills({
    people: [],
    due: 'all',
    statuses: [],
    hideClosed: false,
  }, report.people, {});
  assert.deepEqual(open, ['All tasks']);
  const openHtml = renderReportsPdfHtml(buildReportsExport(report, {
    people: [],
    due: 'all',
    statuses: [],
    hideClosed: false,
  }, {}));
  assert.match(openHtml, /reports-export-pill">All tasks</);
});

test('assignee sections keep names with the following rows and tasks stay intact', () => {
  const html = renderReportsPdfHtml(buildReportsExport(report, DEFAULT_PAST_DUE_FILTERS, {}));
  assert.match(html, /reports-export-assignee/);
  assert.match(html, /Brian Example/);
  assert.match(html, /brian@example.com/);
  assert.match(html, /2 tasks|1 task/);
  assert.match(html, /break-after:\s*avoid/);
  assert.match(html, /page-break-after:\s*avoid/);
  assert.match(html, /break-inside:\s*avoid/);
  assert.match(html, /page-break-inside:\s*avoid/);
  assert.match(html, /Task &amp; Details/);
  assert.match(html, /Wipe &quot;glass&quot;, lobby<br>Check the mats/);
  assert.match(html, /Assigned by cassidy@example.com/);
});

test('status badges, store tags, and overdue labels appear without page buttons', () => {
  const filters = Object.assign({}, DEFAULT_PAST_DUE_FILTERS, {
    due: 'all',
    statuses: ['todo', 'in_progress', 'complete'],
    hideClosed: false,
  });
  const html = renderReportsPdfHtml(buildReportsExport(report, filters, {}));
  assert.match(html, /reports-export-store">WPR</);
  assert.match(html, /reports-export-store">CPR</);
  assert.match(html, /reports-export-store">WZ</);
  assert.match(html, /reports-export-badge past">Past due</);
  assert.match(html, /reports-export-badge progress">In progress</);
  assert.match(html, /reports-export-badge done">Done</);
  assert.match(html, /4d overdue|12d overdue|14d overdue/);
  assert.match(html, /B6 Management · Confidential internal report/);
  assert.doesNotMatch(html, /<button/i);
  assert.doesNotMatch(html, />Delete</);
  assert.doesNotMatch(html, />Refresh</);
  assert.doesNotMatch(html, />Export</);
  assert.doesNotMatch(html, /https?:\/\//);
  const emptyHtml = renderReportsPdfHtml(buildReportsExport(report, Object.assign({}, DEFAULT_PAST_DUE_FILTERS, {
    people: ['nobody@example.com'],
  }), {}));
  assert.match(emptyHtml, /No tasks match the selected filters/);
  assert.match(emptyHtml, /data-kpi="total-tasks">0</);
  const doc = reportsPdfDocument(buildReportsExport(report, DEFAULT_PAST_DUE_FILTERS, {}), html);
  assert.match(doc, /<!DOCTYPE html>/);
  assert.match(doc, /<title>To-Do Report<\/title>/);
});
