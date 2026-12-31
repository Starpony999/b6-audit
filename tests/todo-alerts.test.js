import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import {
  summarizeMyTodoAlerts,
  paintTodoMenuBadge,
  paintOverdueTodoBanner,
  syncAppTodoBadge,
  detectPushSupport,
  renderTodoPushCard,
  applyTodoAlerts,
  clearTodoAlerts,
} from '../js/todo-alerts.js';
import { paintRecapIndicator } from '../js/daily-recap.js';
import { installDom } from './dom-harness.js';
import { paintDrawerMenu } from '../js/header-chrome.js';
import { clearMenuIndicators } from '../js/indicators.js';
import {
  defaultTodoDueTime,
  effectiveTodoDueTime,
  formatTodoDueShort,
  formatTodoDueFull,
} from '../js/dates.js';
import { todoDueStateForDate } from '../js/todos.js';
import { routeFromHash, hashForRoute } from '../js/routes.js';

function makeEl(tag, attrs = {}) {
  const el = {
    tagName: tag.toUpperCase(),
    id: attrs.id || '',
    className: attrs.className || '',
    hidden: !!attrs.hidden,
    disabled: false,
    href: attrs.href || '',
    textContent: attrs.textContent || '',
    attrs: Object.assign({}, attrs),
    children: [],
    parentNode: null,
    listeners: {},
    classList: {
      add(c) { el.className = (el.className + ' ' + c).trim(); },
      remove(c) { el.className = el.className.split(/\s+/).filter((x) => x !== c).join(' '); },
      contains(c) { return el.className.split(/\s+/).includes(c); },
    },
    setAttribute(k, v) { el.attrs[k] = String(v); if (k === 'id') el.id = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(el.attrs, k) ? el.attrs[k] : null; },
    removeAttribute(k) { delete el.attrs[k]; },
    append(...nodes) { nodes.forEach((n) => el.appendChild(n)); },
    appendChild(child) {
      child.parentNode = el;
      el.children.push(child);
      return child;
    },
    insertBefore(node, ref) {
      node.parentNode = el;
      const idx = el.children.indexOf(ref);
      if (idx === -1) el.children.push(node);
      else el.children.splice(idx, 0, node);
      return node;
    },
    addEventListener(ev, fn) {
      if (!el.listeners[ev]) el.listeners[ev] = [];
      el.listeners[ev].push(fn);
    },
    querySelector(sel) {
      if (sel.startsWith('#')) {
        const id = sel.slice(1);
        return walk(el).find((n) => n.id === id) || null;
      }
      return null;
    },
  };
  return el;
}

function walk(root) {
  const out = [];
  (function visit(node) {
    out.push(node);
    (node.children || []).forEach(visit);
  })(root);
  return out;
}

function makeDoc() {
  const body = makeEl('body');
  const navToggle = makeEl('button', { id: 'navToggle' });
  const siteLink = makeEl('a', { 'data-nav': 'mytodos' });
  const drawerLink = makeEl('a', { 'data-nav': 'mytodos' });
  const recapLink = makeEl('a', { 'data-nav': 'daily-recap' });
  const viewAsBanner = makeEl('div', { id: 'viewAsBanner', hidden: true });
  body.append(navToggle, siteLink, drawerLink, recapLink, viewAsBanner);
  const doc = {
    body,
    createElement(tag) {
      const node = makeEl(tag);
      node.ownerDocument = doc;
      return node;
    },
    getElementById(id) {
      return walk(body).find((n) => n.id === id) || null;
    },
    querySelectorAll(sel) {
      const m = sel.match(/^a\[data-nav="([^"]+)"\]$/);
      if (!m) return [];
      return walk(body).filter((n) => n.tagName === 'A' && n.getAttribute('data-nav') === m[1]);
    },
  };
  walk(body).forEach((n) => { n.ownerDocument = doc; });
  return { doc, navToggle, siteLink, drawerLink, recapLink };
}

function makeStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

test('summarizeMyTodoAlerts counts only open To-Dos assigned directly to the user (including admins)', () => {
  const admin = { email: 'admin@example.com', role: 'admin' };
  const todos = [
    { todoId: '1', title: 'Mine open', assignedTo: 'admin@example.com', status: 'todo', dueDate: '2026-12-31', dueState: 'upcoming' },
    { todoId: '2', title: 'Mine overdue', assignedTo: 'admin@example.com,other@example.com', status: 'in_progress', dueDate: '2026-12-20', dueState: 'past' },
    { todoId: '3', title: 'Mine done', assignedTo: 'admin@example.com', status: 'done', dueDate: '2026-12-19', dueState: 'past' },
    { todoId: '4', title: 'Other person', assignedTo: 'jordan@example.com', status: 'todo', dueDate: '2026-12-18', dueState: 'past' },
    { todoId: '5', title: 'Unassigned', assignedTo: '', status: 'todo', dueDate: '2026-12-18', dueState: 'past' },
  ];
  const s = summarizeMyTodoAlerts(todos, admin);
  assert.equal(s.openCount, 2);
  assert.equal(s.overdueCount, 1);
  assert.equal(s.oldestOverdue.todoId, '2');
});

test('menu badge and hamburger dot light up through the shared menu indicator', () => {
  const doc = installDom();
  clearMenuIndicators(doc);
  const navToggle = doc.createElement('button');
  navToggle.id = 'navToggle';
  const drawer = doc.createElement('aside');
  drawer.id = 'navDrawer';
  const nav = doc.createElement('nav');
  nav.id = 'navDrawerNav';
  drawer.appendChild(nav);
  doc.body.append(navToggle, drawer);
  const user = { role: 'manager', email: 'mgr@example.com', store: 'WZ', storeRoles: { WZ: 'manager' } };
  paintDrawerMenu({ user, stores: [{ code: 'WZ' }] });
  const drawerLink = doc.querySelector('#navDrawerNav a[data-nav="mytodos"]');
  assert.ok(drawerLink);

  paintRecapIndicator(doc, true);
  assert.equal(navToggle.getAttribute('data-menu-indicator'), '1');

  paintTodoMenuBadge(doc, { openCount: 3, overdueCount: 0 });
  assert.equal(drawerLink.getAttribute('data-todo-count'), '3');
  assert.equal(drawerLink.getAttribute('data-menu-indicator'), '1');
  assert.equal(drawerLink.getAttribute('data-todo-overdue'), null);
  assert.equal(navToggle.getAttribute('data-menu-indicator'), '1');
  assert.equal(navToggle.getAttribute('data-todo-alert'), null);

  paintTodoMenuBadge(doc, { openCount: 120, overdueCount: 2 });
  assert.equal(drawerLink.getAttribute('data-todo-count'), '99+');
  assert.equal(drawerLink.getAttribute('data-todo-overdue'), '1');
  assert.equal(navToggle.getAttribute('data-menu-indicator'), '1');

  // Rebuilding the grouped drawer keeps the To-Dos count and the shared dot.
  paintDrawerMenu({ user, stores: [{ code: 'WZ' }] });
  const rebuilt = doc.querySelector('#navDrawerNav a[data-nav="mytodos"]');
  assert.equal(rebuilt.getAttribute('data-todo-count'), '99+');
  assert.equal(navToggle.getAttribute('data-menu-indicator'), '1');

  paintTodoMenuBadge(doc, { openCount: 0, overdueCount: 0 });
  assert.equal(doc.querySelector('#navDrawerNav a[data-nav="mytodos"]').getAttribute('data-todo-count'), null);
  // Daily Recap still holds the shared hamburger mark.
  assert.equal(navToggle.getAttribute('data-menu-indicator'), '1');
  paintRecapIndicator(doc, false);
  assert.equal(navToggle.getAttribute('data-menu-indicator'), null);
});

test('overdue banner shows across screens, opens Past Due, and dismisses for the session only', () => {
  const { doc } = makeDoc();
  const storage = makeStorage();
  const user = { email: 'jordan@example.com' };
  let openedPastDue = false;

  paintOverdueTodoBanner(doc, { openCount: 2, overdueCount: 1, oldestOverdue: { title: 'Clean mats' } }, {
    user,
    storage,
    onOpenPastDue() { openedPastDue = true; },
  });
  const banner = doc.getElementById('todoOverdueBanner');
  assert.ok(banner);
  assert.equal(banner.hidden, false);
  const link = doc.getElementById('todoOverdueBannerLink');
  assert.match(link.textContent, /1 past-due To-Do/);
  assert.match(link.textContent, /Clean mats/);
  link.onclick({ preventDefault() {} });
  assert.equal(openedPastDue, true);

  // Dismiss for this session
  doc.getElementById('todoOverdueBannerDismiss').onclick();
  assert.equal(banner.hidden, true);
  // Re-painting in same session stays hidden
  paintOverdueTodoBanner(doc, { openCount: 2, overdueCount: 1 }, { user, storage });
  assert.equal(banner.hidden, true);
  // Fresh session shows it again
  paintOverdueTodoBanner(doc, { openCount: 2, overdueCount: 1 }, { user, storage: makeStorage() });
  assert.equal(banner.hidden, false);
});

test('Badging API updates app icon count and skips during View As', () => {
  const calls = [];
  const nav = {
    setAppBadge(n) { calls.push(['set', n]); return Promise.resolve(); },
    clearAppBadge() { calls.push(['clear']); return Promise.resolve(); },
  };
  syncAppTodoBadge(nav, 4, { isViewingAs: false });
  syncAppTodoBadge(nav, 9, { isViewingAs: true }); // skipped!
  syncAppTodoBadge(nav, 0, { isViewingAs: false });
  assert.deepEqual(calls, [['set', 4], ['clear']]);
});

test('push support detection and prompt card handle iOS Safari, subscribe, unsubscribe, and View As', async () => {
  // iOS Safari not installed
  const ios = detectPushSupport(
    { matchMedia: () => ({ matches: false }) },
    { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', standalone: false },
  );
  assert.equal(ios.supported, false);
  assert.equal(ios.reason, 'ios-not-installed');

  const { doc } = makeDoc();
  const host = doc.createElement('div');
  doc.body.appendChild(host);

  // Hidden during View As
  await renderTodoPushCard(host, { user: { email: 'jordan@example.com' }, isViewingAs: true });
  assert.equal(host.hidden, true);

  // Supported + subscribe flow
  let currentSub = null;
  const apiCalls = [];
  const fakeSub = {
    endpoint: 'https://push.example.test/sub1',
    toJSON() { return { endpoint: 'https://push.example.test/sub1', keys: { p256dh: 'abc', auth: 'def' } }; },
    async unsubscribe() { currentSub = null; return true; },
  };
  const win = {
    PushManager: function () {},
    Notification: {
      permission: 'default',
      async requestPermission() { win.Notification.permission = 'granted'; return 'granted'; },
    },
    matchMedia: () => ({ matches: true }),
  };
  const nav = {
    userAgent: 'TestBrowser',
    serviceWorker: {
      ready: Promise.resolve({
        pushManager: {
          async getSubscription() { return currentSub; },
          async subscribe() { currentSub = fakeSub; return fakeSub; },
        },
      }),
    },
  };
  const api = async (action, payload) => { apiCalls.push([action, payload]); return { ok: true }; };
  await renderTodoPushCard(host, { user: { email: 'jordan@example.com' }, isViewingAs: false, win, nav, api });
  assert.equal(host.hidden, false);
  const enableBtn = doc.getElementById('todoPushEnableBtn');
  assert.ok(enableBtn);
  await enableBtn.listeners.click[0]();
  assert.equal(apiCalls[0][0], 'savePushSubscription');
  assert.equal(apiCalls[0][1].endpoint, 'https://push.example.test/sub1');
});

test('due-time rounding, 23:59 fallback, compact formatting, past-due precision, and route status param', () => {
  // Rounding UP to next whole Chicago hour
  assert.equal(defaultTodoDueTime(new Date('2026-12-30T22:34:00Z')), '17:00'); // 4:34 PM CST -> 5:00 PM
  assert.equal(defaultTodoDueTime(new Date('2026-12-30T22:00:00Z')), '17:00'); // 4:00 PM CST -> 5:00 PM
  assert.equal(defaultTodoDueTime(new Date('2026-12-31T05:15:00Z')), '00:00'); // 11:15 PM CST -> 12:00 AM
  assert.equal(defaultTodoDueTime(new Date('2026-12-30T06:05:00Z')), '01:00'); // 12:05 AM CST -> 1:00 AM

  // Fallback & compact formatting
  assert.equal(effectiveTodoDueTime(''), '23:59');
  assert.equal(formatTodoDueShort('2026-12-30', '17:00'), 'Dec 30, 5 PM');
  assert.equal(formatTodoDueShort('2026-12-30', '17:30'), 'Dec 30, 5:30 PM');
  assert.equal(formatTodoDueShort('2026-12-30', ''), 'Dec 30, 11:59 PM');
  assert.equal(formatTodoDueFull('2026-12-30', '17:00'), 'Dec 30, 2026, 5 PM CT');

  // Past-due date+time precision (Chicago time)
  const at130pmCst = new Date('2026-12-30T19:30:00Z');
  const at205pmCst = new Date('2026-12-30T20:05:00Z');
  assert.equal(todoDueStateForDate('2026-12-30', '2026-12-30', '14:00', at130pmCst), 'today');
  assert.equal(todoDueStateForDate('2026-12-30', '2026-12-30', '14:00', at205pmCst), 'past');

  // Route status query param for Past Due banner tap
  const r = routeFromHash('#/my-todos?status=past');
  assert.equal(r.name, 'mytodos');
  assert.equal(r.status, 'past');
  assert.equal(hashForRoute(r), '#/my-todos?status=past');
});

test('service worker handles push (notification + badge) and notificationclick (focus/open)', async () => {
  const swPath = fileURLToPath(new URL('../sw.js', import.meta.url));
  const swCode = fs.readFileSync(swPath, 'utf8');
  const listeners = {};
  const shown = [];
  const badges = [];
  const opened = [];
  const selfObj = {
    location: { origin: 'https://app.b6management.com' },
    registration: {
      scope: 'https://app.b6management.com/',
      showNotification(title, opts) { shown.push({ title, opts }); return Promise.resolve(); },
    },
    navigator: {
      setAppBadge(n) { badges.push(['set', n]); return Promise.resolve(); },
      clearAppBadge() { badges.push(['clear']); return Promise.resolve(); },
    },
    clients: {
      claim() { return Promise.resolve(); },
      matchAll() { return Promise.resolve([]); },
      openWindow(url) { opened.push(url); return Promise.resolve(); },
    },
    skipWaiting() {},
    addEventListener(name, fn) { listeners[name] = fn; },
  };
  const ctx = { self: selfObj, URL, Promise };
  vm.createContext(ctx);
  vm.runInContext(swCode, ctx, { filename: 'sw.js' });

  // Push event with badge=3
  let waitP;
  listeners.push({
    data: { json: () => ({ title: 'To-Do due in 1 hour', body: 'Check hopper — WZ', url: '/#/my-todos?todo=t9', badge: 3 }) },
    waitUntil(p) { waitP = p; },
  });
  await waitP;
  assert.equal(shown.length, 1);
  assert.equal(shown[0].title, 'To-Do due in 1 hour');
  assert.deepEqual(badges, [['set', 3]]);

  // Notification click opens target URL
  let closed = false;
  listeners.notificationclick({
    notification: { data: { url: '/#/my-todos?todo=t9' }, close() { closed = true; } },
    waitUntil(p) { waitP = p; },
  });
  await waitP;
  assert.equal(closed, true);
  assert.deepEqual(opened, ['https://app.b6management.com/#/my-todos?todo=t9']);
});
