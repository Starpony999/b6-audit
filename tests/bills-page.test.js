// Bills as a page of the main app: route, menu, access, styles, and old links.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { installDom } from "./dom-harness.js";
import { createHarness } from "./gas-harness.js";
import { canOpenScreen, hasCapability, hasCapabilityAtStore, TOGGLEABLE_CAPABILITIES, CAPABILITY_COPY } from "../js/roles.js";
import { hashForRoute, routeFromHash } from "../js/routes.js";

const read = (file) => fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
const person = (role, extra) => Object.assign({ role, name: role, email: role + "@example.com", admin: role === "admin" },
  role === "admin" ? {} : { storeRoles: { WPR: role } }, extra || {});

test("Bills has its own addresses in the main app", () => {
  const cases = [
    ["#/bills", "home", ""], ["#/bills/approvals", "approvals", ""], ["#/bills/new", "new", ""], ["#/bills/books", "books", ""],
    ["#/bills/alerts", "alerts", ""], ["#/bills/workflows", "workflows", ""],
    ["#/bills/bill/B-1051", "bill", "B-1051"], ["#/bills/approve/B-1051", "approve", "B-1051"],
  ];
  cases.forEach(([hash, billsView, billId]) => {
    const route = routeFromHash(hash);
    assert.deepEqual([route.name, route.billsView, route.billId], ["bills", billsView, billId], hash);
    assert.equal(hashForRoute(route), hash);
  });
  assert.equal(routeFromHash("#/bills/nonsense").billsView, "home");
});

test("the main page has one Bills menu entry and an in-page host", () => {
  const html = read("index.html");
  assert.equal((html.match(/data-nav="bills"/g) || []).length, 1);
  assert.match(html, /<a href="#\/bills" data-nav="bills" data-cap="bills" hidden>Bills<\/a>/);
  assert.match(html, /<section id="view-bills" class="view">\s*<div id="billsRoot"><\/div>/);
  assert.doesNotMatch(html, /href="[./]*bills\/"/);
  assert.doesNotMatch(html, /bills\/(css|js)\//, "Bills files load only when the page opens");
});

test("Bills shows for Admin and Senior Management, and for others only when turned on", () => {
  ["admin", "gm"].forEach((role) => {
    assert.equal(hasCapability(person(role), "bills"), true, role);
    assert.equal(canOpenScreen(person(role), "bills"), true, role);
    assert.equal(hasCapability(person(role, { removedPermissions: ["bills"] }), "bills"), false, role + " turned off");
  });
  ["manager", "trainer", "team"].forEach((role) => {
    assert.equal(hasCapability(person(role), "bills"), false, role);
    assert.equal(canOpenScreen(person(role), "bills"), false, role);
    assert.equal(canOpenScreen(person(role, { extraPermissions: ["bills"] }), "bills"), true, role + " turned on");
  });
  const mixed = person("gm", { storeRoles: { WPR: "gm", CPR: "team" } });
  assert.equal(hasCapabilityAtStore(mixed, "WPR", "bills"), true);
  assert.equal(hasCapabilityAtStore(mixed, "CPR", "bills"), false);
});

test("the Users screen can turn Bills on, and the main script saves it", () => {
  assert.ok(TOGGLEABLE_CAPABILITIES.includes("bills"));
  assert.equal(CAPABILITY_COPY.bills.label, "Bills");
  const h = createHarness();
  const admin = h.call({ action: "bootstrapAdmin", name: "Admin", email: "admin@example.com", password: "sample-password-1", passwordConfirm: "sample-password-1", bootstrapSecret: "setup-phrase-for-tests-only" });
  assert.equal(admin.ok, true, admin.message);
  const made = h.call({ action: "addUser", token: admin.token, name: "Sample Manager", email: "manager@example.com", password: "sample-password-1", passwordConfirm: "sample-password-1", role: "manager", store: "WPR", storeRoles: { WPR: "manager" }, extraPermissions: ["bills"] });
  assert.equal(made.ok, true, made.message);
  const listed = h.call({ action: "listUsers", token: admin.token }).users.find((u) => u.email === "manager@example.com");
  assert.deepEqual(listed.extraPermissions, ["bills"]);
});

test("Bills draws inside its host with tabs and no header of its own", async () => {
  const source = read("bills/js/app.js");
  assert.doesNotMatch(source, /topbar|bottomnav|<header/);
  assert.doesNotMatch(source, /(document|window)\.addEventListener/);
  const saved = { document: globalThis.document, window: globalThis.window, localStorage: globalThis.localStorage, location: globalThis.location, fetch: globalThis.fetch };
  const document = installDom();
  const store = new Map([["b6audit.token", "tok-1"]]);
  const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  define("localStorage", { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) });
  define("location", { hostname: "app.example", hash: "#/bills" });
  if (!globalThis.window) define("window", globalThis);
  let reply = { ok: true, me: { id: "p1", name: "Sample Person", role: "gm", entities: ["WPR"] }, bills: [], vendors: [], prefs: {}, users: [], workflows: {}, nextBillNumber: 5008 };
  let release = null;
  define("fetch", () => new Promise((resolve) => {
    const answer = () => resolve({ ok: true, status: 200, json: async () => reply, text: async () => JSON.stringify(reply) });
    if (release === "hold") release = answer; else answer();
  }));
  try {
    const { openBills, resetBills } = await import("../bills/js/app.js");
    const { db } = await import("../bills/js/store.js");
    const host = document.createElement("div");
    const shown = () => { const body = host.querySelector(".bills-body"); return body ? body.innerHTML : ""; };
    await openBills(host, { billsView: "home" });
    assert.equal(db.authStatus, "authenticated");
    ["#/bills", "#/bills/approvals", "#/bills/new", "#/bills/books", "#/bills/alerts"].forEach((href) => {
      assert.ok(shown().includes('href="' + href + '"'), href);
    });
    assert.match(shown(), /<h1>Bills<\/h1>/);
    assert.doesNotMatch(shown(), /<header|<footer|bottomnav|B6 Hub/);
    assert.equal(db.seq, 5008, "the next number comes from the script");

    // A late reply after the account changed must not bring the bills back.
    resetBills();
    release = "hold";
    const opening = openBills(host, { billsView: "home" });
    resetBills();
    release();
    release = null;
    await opening;
    assert.equal(shown(), "");
    assert.equal(db.liveUser, null);

    // Turned off on the Bills side: a plain message and no data.
    reply = { ok: false, error: "no-bills-access", message: "Ask an admin to turn on Bills for your account." };
    await openBills(host, { billsView: "home" });
    assert.equal(db.authStatus, "denied");
    assert.match(shown(), /Ask an admin to turn on Bills/);
    assert.doesNotMatch(shown(), /bills-tabs/);
  } finally {
    Object.keys(saved).forEach((name) => define(name, saved[name]));
  }
});

test("viewing the app as someone else does not open the admin's bills", async () => {
  const saved = globalThis.document;
  const document = installDom();
  try {
    const { renderBillsPage } = await import("../js/bills-page.js");
    const host = document.createElement("div");
    await renderBillsPage(host, { name: "bills", billsView: "home" }, { viewingAs: { userId: "u2" } });
    assert.match(host.textContent, /can't be previewed/);
  } finally {
    globalThis.document = saved;
  }
});

test("old Bills addresses and approval links open the page in the main app", () => {
  const html = read("bills/index.html");
  assert.match(html, /<script src="js\/forward\.js"><\/script>/);
  assert.match(html, /href="\.\.\/#\/bills"/);
  assert.doesNotMatch(html, /js\/app\.js|bills\.css/);
  const cases = {
    "": "#/bills", "#/": "#/bills", "#approve/B-1051": "#/bills/approve/B-1051", "#/approve/B-1051": "#/bills/approve/B-1051",
    "#/bill/B-1051": "#/bills/bill/B-1051", "#/new": "#/bills/new", "#/approvals": "#/bills/approvals", "#/books": "#/bills/books",
    "#/alerts": "#/bills/alerts", "#/workflows": "#/bills/workflows", "#/something": "#/bills",
  };
  Object.keys(cases).forEach((hash) => {
    let went = "";
    const location = { hash, href: "https://app.b6management.com/bills/" + hash, search: "", replace: (to) => { went = String(to); } };
    const ctx = { location, URL, document: { querySelector: () => null, getElementById: () => null, addEventListener() {} } };
    ctx.window = ctx;
    vm.runInNewContext(read("bills/js/forward.js"), ctx);
    assert.equal(new URL(went, location.href).href, "https://app.b6management.com/" + cases[hash], hash || "(none)");
  });
});

test("every Bills style stays inside the Bills page", () => {
  const css = read("bills/css/bills.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = css.match(/[^{}]+(?=\{)/g).map((s) => s.trim()).filter((s) => s.charAt(0) !== "@");
  assert.ok(rules.length > 50);
  rules.forEach((rule) => rule.replace(/\([^)]*\)/g, "").split(",").forEach((sel) => assert.match(sel.trim(), /^#billsRoot\b/, rule)));
});

test("CFO, bookkeeper and owner have Bills in the main app, unless it is turned off", () => {
  ["cfo", "bookkeeper", "owner", "CFO"].forEach((role) => {
    const user = person("manager", { role, storeRoles: { WPR: "manager" } });
    assert.equal(hasCapability(user, "bills"), true, role);
    assert.equal(canOpenScreen(user, "bills"), true, role);
    assert.equal(hasCapability(person("manager", { role, removedPermissions: ["bills"] }), "bills"), false, role + " turned off");
  });
  const h = createHarness();
  ["cfo", "bookkeeper", "owner"].forEach((role) => {
    assert.equal(h.context.userHasCapability_({ role, store: "WPR" }, "bills"), true, role);
    assert.equal(h.context.userHasCapability_({ role, store: "WPR", removedPermissions: '["bills"]' }, "bills"), false, role + " turned off");
  });
  assert.equal(h.context.userHasCapability_({ role: "manager", store: "WPR" }, "bills"), false);
});
