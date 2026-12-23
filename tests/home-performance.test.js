import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import { invalidateHome, renderHome } from "../js/home.js";

// Synthetic fixtures only: example.test accounts and made-up labels.

function memory() {
  const data = new Map();
  return {
    get length() { return data.size; },
    key: (i) => Array.from(data.keys())[i] ?? null,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
    keys: () => Array.from(data.keys()),
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const STORES = [
  { code: "WPR", label: "Store One" },
  { code: "CPR", label: "Store Two" },
];

function bundle(title, email) {
  return {
    ok: true,
    home: {
      paused: [],
      todos: [{ todoId: "t-" + title, title, store: "WPR", status: "todo", dueState: "past", dueDate: "2026-01-01", assignedTo: email || "manager@example.test" }],
      sessions: [],
      logs: [],
      pastDue: null,
      issues: [],
    },
  };
}

function salesPayload(marker) {
  return {
    ok: true,
    configured: true,
    updatedAt: "2026-12-21T17:30:00Z",
    authorizedStores: ["WPR"],
    stores: {
      WPR: {
        code: "WPR", name: "Store One", shortName: "WPR", brand: "ranch", throughDate: "2026-12-20",
        targets: { spmh: 50, laborPct: 25 },
        daily: [{ date: "2026-12-20", netSales: 1000, laborDollars: 200, laborHours: 20, otHours: 0, tCount: 100, laborPending: false, ly: null }],
        weekly: [], rollingYear: { granularity: "weekly", series: [] }, qualtrics: null,
      },
    },
    comments: [{ id: "c1", store: "WPR", date: "2026-12-20", source: "Google", rating: 5, comment: marker, reviewer: "Alex" }],
  };
}

function setupDom() {
  installDom();
  globalThis.sessionStorage = memory();
  const root = document.createElement("div");
  document.body.appendChild(root);
  return root;
}

function managerCtx(api, extra) {
  return Object.assign({
    api,
    storage: memory(),
    user: { email: "manager@example.test", name: "Manager Person", role: "manager" },
    stores: STORES,
    canSales: true,
    canTodos: true,
    canAudits: true,
    canCerts: false,
    canLogs: false,
  }, extra || {});
}

test("Sales & Labor mounts and loads in parallel with getHome, and is not refetched when getHome resolves", async () => {
  const root = setupDom();
  invalidateHome();
  const home = deferred();
  const calls = [];
  const api = (action) => {
    calls.push(action);
    if (action === "getHome") return home.promise;
    if (action === "getSalesDashboard") return Promise.resolve(salesPayload("Synthetic comment A"));
    return Promise.resolve({ ok: true });
  };
  const done = renderHome(root, managerCtx(api));
  await tick();
  await tick();
  assert.ok(calls.includes("getHome"), "getHome started");
  assert.ok(calls.includes("getSalesDashboard"), "getSalesDashboard started before getHome resolved");
  const panel = root.querySelector("#homeSalesDashboard");
  assert.ok(panel, "Sales & Labor panel mounted while getHome is pending");
  assert.match(panel.textContent, /Sales & Labor/);
  assert.ok(root.querySelector(".home-lower-skeleton"), "lower Home shows skeleton while getHome is pending");
  assert.equal(root.querySelector(".home-lower-skeleton").getAttribute("aria-busy"), "true");
  home.resolve(bundle("Slow home task"));
  await done;
  assert.equal(calls.filter((c) => c === "getSalesDashboard").length, 1, "top panel not refetched");
  assert.equal(root.querySelector("#homeSalesDashboard"), panel, "same panel node kept");
  assert.equal(root.querySelector(".home-lower-skeleton"), null);
  assert.match(root.textContent, /Slow home task/);
});

test("cold Sales & Labor load shows skeleton KPI boxes and a comments skeleton", async () => {
  const root = setupDom();
  invalidateHome();
  const sales = deferred();
  const api = (action) => {
    if (action === "getHome") return Promise.resolve(bundle("Task"));
    if (action === "getSalesDashboard") return sales.promise;
    return Promise.resolve({ ok: true });
  };
  const done = renderHome(root, managerCtx(api));
  await tick();
  const panel = root.querySelector("#homeSalesDashboard");
  assert.equal(panel.querySelectorAll(".sales-skel-kpi").length, 7);
  assert.ok(panel.querySelector(".sales-skel-comments"));
  assert.equal(panel.getAttribute("aria-busy"), "true");
  sales.resolve(salesPayload("Synthetic comment B"));
  await done;
  await tick();
  assert.equal(panel.querySelector(".sales-dash-skeleton"), null);
});

test("non-managers load Guest Comments in parallel with getHome", async () => {
  const root = setupDom();
  invalidateHome();
  const home = deferred();
  const calls = [];
  const api = (action) => {
    calls.push(action);
    if (action === "getHome") return home.promise;
    if (action === "getGuestComments") return Promise.resolve({ ok: true, comments: [], authorizedStores: ["WPR"] });
    return Promise.resolve({ ok: true });
  };
  const done = renderHome(root, managerCtx(api, {
    canSales: false,
    user: { email: "team@example.test", name: "Team Person", role: "team" },
  }));
  await tick();
  await tick();
  assert.ok(calls.includes("getGuestComments"), "getGuestComments started before getHome resolved");
  assert.equal(calls.includes("getSalesDashboard"), false);
  const panel = root.querySelector("#homeGuestComments");
  assert.ok(panel, "Guest Comments panel mounted while getHome is pending");
  home.resolve(bundle("Team task"));
  await done;
  assert.equal(calls.filter((c) => c === "getGuestComments").length, 1);
  assert.equal(root.querySelector("#homeGuestComments"), panel);
  assert.equal(root.querySelector("#homeSalesDashboard"), null);
});

test("sessionStorage stale-while-revalidate paints cached Home and Sales & Labor immediately, refreshes, and clears on invalidateHome", async () => {
  const root = setupDom();
  invalidateHome();
  const first = (action) => {
    if (action === "getHome") return Promise.resolve(bundle("Cached task"));
    if (action === "getSalesDashboard") return Promise.resolve(salesPayload("Cached synthetic comment"));
    return Promise.resolve({ ok: true });
  };
  await renderHome(root, managerCtx(first));
  await tick();
  const saved = globalThis.sessionStorage.keys();
  assert.ok(saved.some((k) => k.startsWith("b6audit.homeBundle.v1:") && k !== "b6audit.homeBundle.v1:index"), "home bundle cached");
  assert.ok(saved.some((k) => k.startsWith("b6audit.homePanel.v1:getSalesDashboard:")), "sales panel cached");

  // Repeat open: both requests hang, yet cached content paints right away.
  const home = deferred();
  const sales = deferred();
  const calls = [];
  const slow = (action) => {
    calls.push(action);
    if (action === "getHome") return home.promise;
    if (action === "getSalesDashboard") return sales.promise;
    return Promise.resolve({ ok: true });
  };
  const done = renderHome(root, managerCtx(slow));
  await tick();
  await tick();
  assert.match(root.textContent, /Cached task/, "cached lower Home painted immediately");
  assert.equal(root.querySelector(".home-lower-skeleton"), null);
  assert.match(root.querySelector("#homeSalesDashboard").textContent, /Cached synthetic comment/, "cached Sales & Labor painted immediately");
  assert.equal(root.querySelector(".sales-dash-skeleton"), null);
  assert.ok(calls.includes("getHome") && calls.includes("getSalesDashboard"), "background refresh fired");

  home.resolve(bundle("Fresh task"));
  sales.resolve(salesPayload("Fresh synthetic comment"));
  await done;
  await tick();
  await tick();
  assert.match(root.textContent, /Fresh task/);
  assert.equal(root.textContent.includes("Cached task"), false);
  assert.match(root.querySelector("#homeSalesDashboard").textContent, /Fresh synthetic comment/);

  invalidateHome();
  const left = globalThis.sessionStorage.keys().filter((k) => k.startsWith("b6audit.homeBundle.v1:") || k.startsWith("b6audit.homePanel.v1:") || k === "b6audit.homePanelScope.v1");
  assert.deepEqual(left, [], "invalidateHome clears every Home snapshot");
});

test("View-As never reads the admin's own cached Home", async () => {
  const root = setupDom();
  invalidateHome();
  const admin = { email: "admin@example.test", name: "Admin Person", role: "admin", admin: true };
  await renderHome(root, managerCtx((action) => Promise.resolve(action === "getHome" ? bundle("Admin only task", admin.email) : salesPayload("x")), { user: admin }));
  assert.match(root.textContent, /Admin only task/);
  globalThis.sessionStorage.setItem("b6audit.viewAs", JSON.stringify({ mode: "role", role: "manager" }));
  const home = deferred();
  const done = renderHome(root, managerCtx((action) => (action === "getHome" ? home.promise : Promise.resolve(salesPayload("x"))), { user: admin }));
  await tick();
  assert.equal(root.textContent.includes("Admin only task"), false);
  home.resolve(bundle("Preview task", admin.email));
  await done;
  globalThis.sessionStorage.removeItem("b6audit.viewAs");
  invalidateHome();
});

// --- Backend ---

function bootAdmin(h) {
  const admin = h.call({
    action: "bootstrapAdmin",
    name: "Owner Admin",
    email: "owner@example.test",
    password: "owner-password-123",
    passwordConfirm: "owner-password-123",
    bootstrapSecret: h.props.BOOTSTRAP_SECRET,
  });
  assert.equal(admin.ok, true, admin.message);
  return admin;
}

function addUser(h, token, name, email, role, store) {
  const added = h.call({ action: "addUser", token, name, email, role, store, password: "user-password-123", mustChangePassword: false });
  assert.equal(added.ok, true, added.message);
  const login = h.call({ action: "login", email, password: "user-password-123" });
  assert.equal(login.ok, true, login.message);
  return login.token;
}

function countSheetReads(h) {
  const counter = { n: 0 };
  Object.values(h.sheets).forEach((sheet) => {
    ["getRange", "getDataRange"].forEach((method) => {
      const original = sheet[method].bind(sheet);
      sheet[method] = (...args) => { counter.n += 1; return original(...args); };
    });
  });
  return counter;
}

test("backend getHome serves warm ScriptCache hits, invalidates after writes, and never leaks across users", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const mgrA = addUser(h, admin.token, "Manager A", "mgra@example.test", "manager", "WPR");
  const mgrB = addUser(h, admin.token, "Manager B", "mgrb@example.test", "manager", "WZ");
  const mk = (title, store, email) => {
    const res = h.call({ action: "createStandaloneTodo", token: admin.token, title, store, assignedTo: email });
    assert.equal(res.ok, true, JSON.stringify(res));
  };
  mk("Task for A", "WPR", "mgra@example.test");
  mk("Task for B", "WZ", "mgrb@example.test");

  const a1 = h.call({ action: "getHome", token: mgrA });
  assert.equal(a1.ok, true, a1.message);
  assert.ok(a1.home.todos.some((t) => t.title === "Task for A"));
  assert.ok(Array.from(h.cache.keys()).some((k) => k.startsWith("home:v1:")), "Home stored in ScriptCache");

  const reads = countSheetReads(h);
  const a2 = h.call({ action: "getHome", token: mgrA });
  assert.deepEqual(a2.home, a1.home);
  const warmReads = reads.n;

  const b1 = h.call({ action: "getHome", token: mgrB });
  assert.equal(b1.ok, true, b1.message);
  assert.equal(b1.home.todos.some((t) => t.title === "Task for A"), false, "B never sees A's cached Home");
  assert.ok(b1.home.todos.some((t) => t.title === "Task for B"));

  // Cold comparison: drop cached Home entries and count reads again.
  Array.from(h.cache.keys()).filter((k) => k.startsWith("home:v1:")).forEach((k) => h.cache.delete(k));
  const cold = countSheetReads(h);
  h.call({ action: "getHome", token: mgrA });
  assert.ok(warmReads < cold.n, "warm hit reads fewer sheet ranges (" + warmReads + " vs " + cold.n + ")");

  const revBefore = h.cache.get("home:rev:v1");
  mk("Second task for A", "WPR", "mgra@example.test");
  const revAfter = h.cache.get("home:rev:v1");
  assert.ok(revAfter && (!revBefore || revAfter.v !== revBefore.v), "write bumps home:rev:v1");
  const a3 = h.call({ action: "getHome", token: mgrA });
  assert.ok(a3.home.todos.some((t) => t.title === "Second task for A"), "write invalidates cached Home");
});

test("backend getHome does not create missing tabs or columns", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const before = Object.keys(h.sheets).sort();
  const todoHeaders = h.sheets.Todos._rows[0].slice();
  const res = h.call({ action: "getHome", token: admin.token });
  assert.equal(res.ok, true, res.message);
  assert.deepEqual(Object.keys(h.sheets).sort(), before, "no tabs created by getHome");
  assert.deepEqual(h.sheets.Todos._rows[0], todoHeaders, "no columns added by getHome");
});
