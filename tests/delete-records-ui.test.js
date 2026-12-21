import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from './dom-harness.js';
import { drawCertBuilder, renderCerts, sessionCard } from '../js/certs.js';
import { renderIssues } from '../js/issues.js';
import { renderLogs } from '../js/logs.js';
import {
  canDeleteRecords,
  deleteConfirmMessage,
  savedAuditList,
} from '../js/record-delete.js';

installDom();
globalThis.window = globalThis;
globalThis.location = { hash: '#/certifications', hostname: 'app.b6management.com' };
globalThis.localStorage = memory();
globalThis.sessionStorage = memory();
window.alert = () => {};

const admin = { role: 'admin', email: 'cassidy@example.com', name: 'Cassidy' };
const manager = { role: 'manager', email: 'brian@example.com', name: 'Brian', storeRoles: { WPR: 'manager' } };
const calls = [];
let confirmYes = false;

window.confirm = (message) => {
  calls.push({ confirm: message });
  return confirmYes;
};

globalThis.fetch = async (_url, opts) => {
  const body = JSON.parse(opts.body);
  calls.push(body);
  return { text: async () => JSON.stringify({ ok: true, equipment: [], issues: [], stores: [] }) };
};

function memory() {
  const data = new Map();
  return {
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, value); },
    removeItem(key) { data.delete(key); },
  };
}

function resetCalls() {
  calls.length = 0;
  confirmYes = false;
}

function buttons(root) {
  return root.querySelectorAll('[data-action=delete-record]');
}

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

const session = {
  sessionId: 'sess-karak',
  employeeFirst: 'Karak',
  employeeLast: 'Test',
  certName: 'Dish',
  store: 'WPR',
  status: 'passed',
  scorePct: 100,
  latestCertifierName: 'Cassidy',
  latestDate: '2026-04-01',
};

function wipe(node) {
  node.textContent = '';
}

describe('delete record buttons', { concurrency: false }, () => {
test('delete confirmation names the record and says it cannot be undone', () => {
  assert.equal(canDeleteRecords(admin), true);
  assert.equal(canDeleteRecords(manager), false);
  assert.equal(canDeleteRecords(null), false);
  const cert = deleteConfirmMessage({ kind: 'cert', label: 'Karak Test · Dish' });
  assert.match(cert, /Karak Test · Dish/);
  assert.match(cert, /every saved answer/);
  assert.match(cert, /cannot be undone/);
  assert.match(deleteConfirmMessage({ kind: 'audit', label: 'Ranch walk at WPR' }), /answers/);
  assert.match(deleteConfirmMessage({ kind: 'audit', label: 'Ranch walk at WPR' }), /to-dos/);
  assert.match(deleteConfirmMessage({ kind: 'log', label: 'Opening · WPR' }), /line answers/);
  assert.match(deleteConfirmMessage({ kind: 'equipment', label: 'Walk-in Cooler' }), /Issues list/);
  assert.match(deleteConfirmMessage({ kind: 'issue', label: 'Walk-in door' }), /to-do created from it/);
  assert.match(deleteConfirmMessage({ kind: 'todo', label: 'Fix mats' }), /removes the task/);
  assert.match(deleteConfirmMessage({ kind: 'todo', label: 'Review question', alsoReport: true }), /question report/);
  assert.match(deleteConfirmMessage({ kind: 'certReport', label: 'Water temp?' }), /admin to-do/);
});

test('a certification card shows Delete only for an admin, and only after confirm', async () => {
  resetCalls();
  const hidden = sessionCard(session, manager, () => {});
  assert.equal(buttons(hidden).length, 0);

  let removed = false;
  const card = sessionCard(session, admin, () => { removed = true; });
  document.body.appendChild(card);
  const button = buttons(card)[0];
  assert.equal(button.textContent, 'Delete');
  assert.equal(button.className, 'danger');
  button.click();
  await settle();
  assert.equal(calls.some((item) => item.action === 'deleteCertSession'), false);
  assert.match(calls.find((item) => item.confirm).confirm, /Karak Test · Dish/);
  assert.equal(removed, false);
  assert.equal(card.parentElement, document.body);

  confirmYes = true;
  button.click();
  await settle();
  const sent = calls.find((item) => item.action === 'deleteCertSession');
  assert.equal(sent.payload == null, true);
  assert.equal(sent.sessionId, 'sess-karak');
  assert.equal(removed, true);
  assert.equal(card.parentElement, null);
});

test('certification results and reported questions offer the same admin Delete', async () => {
  resetCalls();
  const root = document.createElement('div');
  root.id = 'certsBox';
  document.body.appendChild(root);
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push(body);
    return {
      text: async () => JSON.stringify({
        ok: true,
        session,
        attempts: [],
        missed: [],
        questions: [],
      }),
    };
  };
  await renderCerts({ certScreen: 'results', sessionId: session.sessionId }, manager);
  assert.equal(buttons(root).length, 0);
  await renderCerts({ certScreen: 'results', sessionId: session.sessionId }, admin);
  assert.equal(buttons(root).length, 1);

  document.body.textContent = '';
  const builder = document.createElement('div');
  document.body.appendChild(builder);
  const template = {
    certId: 'dish',
    name: 'Dish',
    active: true,
    questions: [{ questionId: 'q1', question: 'Water temp?', answer: 'Hot', needsText: false }],
    reports: [{
      reportId: 'rep-1',
      questionId: 'q1',
      question: 'Water temp?',
      status: 'open',
      reason: 'Question is irrelevant',
      details: 'Practice',
      reporterName: 'Brian',
      store: 'WPR',
    }],
  };
  drawCertBuilder(builder, [template], { certId: 'dish', user: manager });
  assert.equal(buttons(builder).length, 0);
  drawCertBuilder(builder, [template], { certId: 'dish', user: admin });
  assert.equal(buttons(builder).length, 1);
  assert.match(builder.textContent, /Reported questions/);
});

test('saved audits list Delete for an admin and name the audit', () => {
  resetCalls();
  const audits = [{
    auditId: 'audit-1',
    templateName: 'Ranch walk',
    store: 'WPR',
    auditorEmail: 'brian@example.com',
    startedAt: '2026-04-01T15:00:00.000Z',
    submitted: true,
    paused: false,
    score: 0,
    maxScore: 9,
  }];
  const hidden = savedAuditList(audits, manager, () => {});
  assert.match(hidden.textContent, /Saved audits/);
  assert.equal(buttons(hidden).length, 0);
  const shown = savedAuditList(audits, admin, () => {});
  assert.equal(buttons(shown).length, 1);
  assert.match(shown.textContent, /Ranch walk/);
  assert.match(shown.textContent, /Submitted/);
  buttons(shown)[0].click();
  assert.match(calls.find((item) => item.confirm).confirm, /Ranch walk at WPR/);
  assert.match(calls.find((item) => item.confirm).confirm, /to-dos created from it/);
});

test('issue detail, equipment, and checklist history show Delete only to an admin', async () => {
  resetCalls();
  document.body.textContent = '';
  const issuesRoot = document.createElement('div');
  issuesRoot.id = 'issuesRoot';
  document.body.appendChild(issuesRoot);
  const issue = {
    issueId: 'iss-1',
    title: 'Walk-in door not closing',
    store: 'WPR',
    status: 'open',
    urgency: 'High',
    category: 'Maintenance',
    description: 'Seal is torn',
    reportedBy: 'brian@example.com',
    reportedByName: 'Brian',
  };
  const equipment = {
    equipmentId: 'eq-1',
    name: 'Walk-in Cooler',
    store: 'WPR',
    location: 'Kitchen',
    active: true,
  };
  globalThis.fetch = async () => ({
    text: async () => JSON.stringify({
      ok: true,
      issues: [issue],
      equipment: [equipment],
      stores: [{ code: 'WPR', label: 'Pizza Ranch Wentzville' }],
      assignees: [],
      canManage: true,
    }),
  });
  await renderIssues({ name: 'issues', issueId: 'iss-1' }, manager);
  assert.equal(buttons(issuesRoot).length, 0);
  wipe(issuesRoot);
  await renderIssues({ name: 'issues', issueId: 'iss-1' }, admin);
  assert.equal(buttons(issuesRoot).length, 1);
  assert.match(issuesRoot.textContent, /Walk-in door not closing/);

  wipe(issuesRoot);
  await renderIssues({ name: 'issues' }, manager);
  const equipmentButton = issuesRoot.querySelectorAll('button').find((button) => button.textContent === 'Equipment');
  equipmentButton.click();
  assert.equal(buttons(issuesRoot).length, 0);
  assert.match(issuesRoot.textContent, /Walk-in Cooler/);
  wipe(issuesRoot);
  await renderIssues({ name: 'issues' }, admin);
  issuesRoot.querySelectorAll('button').find((button) => button.textContent === 'Equipment').click();
  assert.equal(buttons(issuesRoot).length, 1);

  const logsRoot = document.createElement('div');
  logsRoot.id = 'logsRoot';
  document.body.appendChild(logsRoot);
  globalThis.fetch = async () => ({
    text: async () => JSON.stringify({
      ok: true,
      stores: [{ code: 'WPR', label: 'Pizza Ranch Wentzville' }],
      templates: [],
      summary: [],
      followUps: [],
      wasteDays: [],
      wasteLabel: '$0.00',
      issues: [],
      from: '2026-03-26',
      to: '2026-04-01',
      entries: [
        {
          entryId: 'entry-1',
          templateId: 'tpl-1',
          name: 'Pizza Ranch Opening',
          store: 'WPR',
          dayKey: '2026-04-01',
          slotKey: 'daily',
          status: 'done',
          completedByName: 'Brian',
        },
        {
          entryId: 'entry-2',
          templateId: 'tpl-1',
          name: 'Pizza Ranch Opening',
          store: 'WPR',
          dayKey: '2026-03-31',
          slotKey: 'daily',
          status: 'open',
        },
      ],
    }),
  });
  wipe(logsRoot);
  await renderLogs({ name: 'logs-history', store: 'WPR' }, manager, { stores: [{ code: 'WPR' }] });
  assert.equal(buttons(logsRoot).length, 0);
  assert.equal(logsRoot.textContent.includes('Other saved runs'), false);
  wipe(logsRoot);
  await renderLogs({ name: 'logs-history', store: 'WPR' }, admin, { stores: [{ code: 'WPR' }] });
  assert.equal(buttons(logsRoot).length, 2);
  assert.match(logsRoot.textContent, /Other saved runs/);

  globalThis.fetch = async () => ({
    text: async () => JSON.stringify({
      ok: true,
      template: { templateId: 'tpl-1', name: 'Pizza Ranch Opening', kind: 'opening', logType: 'check' },
      store: 'WPR',
      storeLabel: 'Pizza Ranch Wentzville',
      dayKey: '2026-04-01',
      slotKey: 'daily',
      slotLabel: 'Due 10:00 AM',
      occurrence: { entryId: 'entry-1', completedByName: 'Brian' },
      items: [],
    }),
  });
  wipe(logsRoot);
  await renderLogs({
    name: 'logs-fill',
    templateId: 'tpl-1',
    store: 'WPR',
    dayKey: '2026-04-01',
    slotKey: 'daily',
  }, admin, { stores: [{ code: 'WPR' }] });
  assert.equal(buttons(logsRoot).length >= 1, true);
  const fillDelete = buttons(logsRoot)[buttons(logsRoot).length - 1];
  fillDelete.click();
  assert.match(calls.find((item) => item.confirm).confirm, /Pizza Ranch Opening/);
  assert.match(calls.find((item) => item.confirm).confirm, /line answers/);
});

test('deleting a certification paints the list without another list fetch', async () => {
  resetCalls();
  document.body.textContent = '';
  const root = document.createElement('div');
  root.id = 'certsBox';
  document.body.appendChild(root);
  location.hash = '#/certifications/session/sess-karak/results';
  const pushed = [];
  globalThis.history = {
    pushState(_state, _title, url) {
      pushed.push(String(url));
      location.hash = String(url);
    },
  };
  const keeper = Object.assign({}, session, {
    sessionId: 'sess-sam',
    employeeFirst: 'Sam',
    employeeLast: 'Lee',
  });
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push(body);
    if (body.action === 'deleteCertSession') {
      return {
        text: async () => JSON.stringify({
          ok: true,
          sessionId: session.sessionId,
          sessions: [keeper],
          stores: [{ code: 'WPR', label: 'Pizza Ranch Wentzville' }],
          templates: [],
        }),
      };
    }
    return {
      text: async () => JSON.stringify({
        ok: true,
        session,
        attempts: [],
        missed: [],
        questions: [],
      }),
    };
  };
  await renderCerts({ certScreen: 'results', sessionId: session.sessionId }, admin);
  const before = calls.length;
  confirmYes = true;
  buttons(root)[0].click();
  await settle();
  const sent = calls.slice(before);
  assert.equal(sent.some((item) => item.action === 'deleteCertSession'), true);
  assert.equal(sent.some((item) => item.action === 'listCertHome'), false);
  assert.equal(root.textContent.includes('Loading'), false);
  assert.match(root.textContent, /Certifications/);
  const html = Array.from(root.querySelectorAll('.card')).map((card) => String(card.innerHTML || '')).join('\n');
  assert.match(html, /Sam Lee/);
  assert.equal(html.includes('Karak'), false);
  assert.equal(root.textContent.includes('100%'), false);
  assert.deepEqual(pushed, ['#/certifications']);
  delete globalThis.history;
});

test('a certification delete still paints the list when the script omits it', async () => {
  resetCalls();
  document.body.textContent = '';
  const root = document.createElement('div');
  root.id = 'certsBox';
  document.body.appendChild(root);
  const keeper = Object.assign({}, session, {
    sessionId: 'sess-sam',
    employeeFirst: 'Sam',
    employeeLast: 'Lee',
  });
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push(body);
    if (body.action === 'listCertHome') {
      return {
        text: async () => JSON.stringify({
          ok: true,
          sessions: [session, keeper],
          stores: [{ code: 'WPR', label: 'Pizza Ranch Wentzville' }],
          templates: [],
        }),
      };
    }
    if (body.action === 'deleteCertSession') {
      return { text: async () => JSON.stringify({ ok: true, sessionId: session.sessionId }) };
    }
    return {
      text: async () => JSON.stringify({
        ok: true,
        session,
        attempts: [],
        missed: [],
        questions: [],
      }),
    };
  };
  await renderCerts({ certScreen: 'list' }, admin);
  root.textContent = '';
  await renderCerts({ certScreen: 'results', sessionId: session.sessionId }, admin);
  const before = calls.length;
  confirmYes = true;
  buttons(root)[0].click();
  await settle();
  const sent = calls.slice(before);
  assert.equal(sent.some((item) => item.action === 'listCertHome'), false);
  assert.equal(root.textContent.includes('Loading'), false);
  const html = Array.from(root.querySelectorAll('.card')).map((card) => String(card.innerHTML || '')).join('\n');
  assert.match(html, /Sam Lee/);
  assert.equal(html.includes('Karak'), false);
  assert.equal(root.textContent.includes('100%'), false);
});

test('deleting an issue paints the issues list without another list fetch', async () => {
  resetCalls();
  document.body.textContent = '';
  const root = document.createElement('div');
  root.id = 'issuesRoot';
  document.body.appendChild(root);
  location.hash = '#/issues/iss-1';
  const pushed = [];
  globalThis.history = {
    pushState(_state, _title, url) {
      pushed.push(String(url));
      location.hash = String(url);
    },
  };
  const gone = {
    issueId: 'iss-1',
    title: 'Walk-in door not closing',
    store: 'WPR',
    status: 'open',
    urgency: 'High',
    category: 'Maintenance',
    description: 'Seal is torn',
    reportedBy: 'brian@example.com',
    reportedByName: 'Brian',
  };
  const kept = {
    issueId: 'iss-2',
    title: 'Keep this report',
    store: 'WPR',
    status: 'open',
    urgency: 'Low',
    category: 'Safety',
    reportedByName: 'Brian',
  };
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push(body);
    if (body.action === 'deleteIssue') {
      return { text: async () => JSON.stringify({ ok: true, issueId: 'iss-1' }) };
    }
    return {
      text: async () => JSON.stringify({
        ok: true,
        issues: [gone, kept],
        equipment: [],
        stores: [{ code: 'WPR', label: 'Pizza Ranch Wentzville' }],
        assignees: [],
        canManage: true,
      }),
    };
  };
  await renderIssues({ name: 'issues', issueId: 'iss-1' }, admin);
  const before = calls.length;
  confirmYes = true;
  buttons(root)[0].click();
  await settle();
  const sent = calls.slice(before);
  assert.equal(sent.some((item) => item.action === 'deleteIssue'), true);
  assert.equal(sent.some((item) => item.action === 'listIssues'), false);
  assert.equal(root.textContent.includes('Loading'), false);
  assert.match(root.textContent, /Issues/);
  assert.match(root.textContent, /Keep this report/);
  assert.equal(root.textContent.includes('Walk-in door not closing'), false);
  assert.deepEqual(pushed, ['#/issues']);
  delete globalThis.history;
});

test('an issue delete uses the list returned with the delete', async () => {
  resetCalls();
  document.body.textContent = '';
  const root = document.createElement('div');
  root.id = 'issuesRoot';
  document.body.appendChild(root);
  const gone = {
    issueId: 'iss-1',
    title: 'Walk-in door not closing',
    store: 'WPR',
    status: 'open',
    urgency: 'High',
    reportedByName: 'Brian',
  };
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push(body);
    if (body.action === 'deleteIssue') {
      return {
        text: async () => JSON.stringify({
          ok: true,
          issueId: 'iss-1',
          issues: [{
            issueId: 'iss-9',
            title: 'Fresh from the delete',
            store: 'WPR',
            status: 'open',
            urgency: 'Low',
            reportedByName: 'Brian',
          }],
          equipment: [],
          stores: [{ code: 'WPR' }],
          canManage: true,
        }),
      };
    }
    return {
      text: async () => JSON.stringify({
        ok: true,
        issues: [gone],
        equipment: [],
        stores: [{ code: 'WPR' }],
        assignees: [],
        canManage: true,
      }),
    };
  };
  await renderIssues({ name: 'issues', issueId: 'iss-1' }, admin);
  confirmYes = true;
  buttons(root)[0].click();
  await settle();
  assert.match(root.textContent, /Fresh from the delete/);
  assert.equal(root.textContent.includes('Walk-in door not closing'), false);
  assert.equal(root.textContent.includes('Loading'), false);
});

test('deleting a checklist run paints today without another list fetch', async () => {
  resetCalls();
  document.body.textContent = '';
  const root = document.createElement('div');
  root.id = 'logsRoot';
  document.body.appendChild(root);
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push(body);
    if (body.action === 'deleteLogEntry') {
      return {
        text: async () => JSON.stringify({
          ok: true,
          entryId: 'entry-1',
          items: [{
            templateId: 'tpl-1',
            name: 'Pizza Ranch Closing',
            store: 'WPR',
            dayKey: '2026-04-01',
            slotKey: 'daily',
            status: 'due',
            kind: 'closing',
          }],
          stores: [{ code: 'WPR', label: 'Pizza Ranch Wentzville' }],
          followUps: [],
          waste: {},
        }),
      };
    }
    return {
      text: async () => JSON.stringify({
        ok: true,
        template: { templateId: 'tpl-1', name: 'Pizza Ranch Opening', kind: 'opening', logType: 'check' },
        store: 'WPR',
        storeLabel: 'Pizza Ranch Wentzville',
        dayKey: '2026-04-01',
        slotKey: 'daily',
        slotLabel: 'Due 10:00 AM',
        occurrence: { entryId: 'entry-1', completedByName: 'Brian' },
        items: [],
      }),
    };
  };
  await renderLogs({
    name: 'logs-fill',
    templateId: 'tpl-1',
    store: 'WPR',
    dayKey: '2026-04-01',
    slotKey: 'daily',
  }, admin, { stores: [{ code: 'WPR' }] });
  const before = calls.length;
  confirmYes = true;
  buttons(root)[0].click();
  await settle();
  const sent = calls.slice(before);
  assert.equal(sent.some((item) => item.action === 'deleteLogEntry'), true);
  assert.equal(sent.some((item) => item.action === 'listLogsToday'), false);
  assert.equal(root.textContent.includes('Loading'), false);
  assert.match(root.textContent, /Checklists/);
  assert.match(root.textContent, /Pizza Ranch Closing/);
});
});
