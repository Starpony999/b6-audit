import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import { paintHome } from "../js/home.js";
import { buildHomeModel } from "../js/home-layout.js";
import { syncPrimaryNav } from "../js/header-chrome.js";
import {
  CAPABILITY_COPY,
  TOGGLEABLE_CAPABILITIES,
  grantableCapabilities,
  hasCapability,
  hasCustomPermissions,
  normalizeOverrides,
} from "../js/roles.js";
import { canonicalIssuesHash, hashForRoute, routeFromHash } from "../js/routes.js";
import { renderPeople } from "../js/users.js";

function memory() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) || null,
    setItem: (key, value) => data.set(key, value),
  };
}

function read(rel) {
  return fs.readFileSync(new URL("../" + rel, import.meta.url), "utf8");
}

function siteNavHtml(html) {
  const start = html.indexOf('id="siteNav"');
  const end = html.indexOf("</nav>", start);
  return html.slice(start, end);
}

test("Issues is absent from the top bar, slide-out menu, Home, and Users custom permissions", () => {
  const html = read("index.html");
  const nav = siteNavHtml(html);
  assert.doesNotMatch(nav, />Issues</);
  assert.doesNotMatch(nav, /data-nav="issues"/);
  assert.doesNotMatch(nav, /#\/issues/);
  assert.doesNotMatch(html, /id="view-issues"/);
  assert.doesNotMatch(html, /id="issuesRoot"/);
  assert.doesNotMatch(html, /<h3>Issues<\/h3>/);
  assert.doesNotMatch(html, /Report a problem/);
  assert.equal(fs.existsSync(new URL("../js/issues.js", import.meta.url)), false);
  assert.doesNotMatch(read("js/app.js"), /issues\.js/);
  assert.doesNotMatch(read("js/app.js"), /renderIssues/);
  assert.equal(CAPABILITY_COPY.issues, undefined);
  assert.equal(TOGGLEABLE_CAPABILITIES.includes("issues"), false);
  assert.equal(grantableCapabilities({ admin: true, role: "admin" }).includes("issues"), false);

  const document = installDom();
  const siteNav = document.createElement("nav");
  siteNav.id = "siteNav";
  ["home", "links", "templates", "logs", "certs", "mytodos"].forEach((name) => {
    const link = document.createElement("a");
    link.setAttribute("data-nav", name);
    link.setAttribute("href", "#/" + name);
    link.textContent = name;
    siteNav.appendChild(link);
  });
  const drawer = document.createElement("nav");
  drawer.id = "navDrawerNav";
  document.body.append(siteNav, drawer);
  syncPrimaryNav();
  assert.equal(document.querySelector('#siteNav a[data-nav="issues"]'), null);
  assert.equal(document.querySelector('#navDrawerNav a[data-nav="issues"]'), null);
  assert.equal(Array.from(document.querySelectorAll("#navDrawerNav a")).some((link) => /issues/i.test(link.textContent)), false);
  assert.doesNotMatch(html, /data-nav="schedules"/);
  assert.doesNotMatch(html, />Schedules</);
  assert.equal(document.querySelector('#siteNav a[data-nav="schedules"]'), null);
  assert.equal(document.querySelector('#navDrawerNav a[data-nav="schedules"]'), null);

  const root = document.createElement("div");
  const model = buildHomeModel({
    user: { role: "admin", admin: true, name: "Abbey Stone", email: "abbey@example.com" },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    today: "2026-12-18",
    hour: 9,
    canCerts: true,
    canManageUsers: true,
    issues: [{ issueId: "iss-1", title: "Walk-in leak", store: "WPR", status: "open" }],
  });
  ["today", "launcher", "feed", "scorecard"].forEach((layout) => {
    paintHome(root, model, {
      layout,
      storage: memory(),
      user: { email: "abbey@example.com" },
    });
    assert.equal(root.textContent.includes("Issues"), false, layout);
    assert.equal(root.textContent.includes("Report a problem"), false, layout);
    assert.equal(root.querySelector(".home-report"), null, layout);
    assert.equal(Array.from(root.querySelectorAll("a")).some((link) => String(link.getAttribute("href") || "").indexOf("#/issues") !== -1), false, layout);
  });

  const people = document.createElement("div");
  document.body.appendChild(people);
  renderPeople(people, {
    editor: {
      admin: true,
      userId: "admin-1",
      grantablePermissions: grantableCapabilities({ admin: true, role: "admin" }),
      stores: [{ code: "WPR", label: "Pizza Ranch Wentzville", canEdit: true }],
    },
    users: [{
      userId: "brian-1",
      name: "Brian",
      email: "brian@example.com",
      active: true,
      hasPassword: true,
      storeRoles: { WPR: "manager" },
      extraPermissions: ["issues"],
      removedPermissions: [],
    }],
  }, async () => {});
  assert.match(people.textContent, /Custom permissions/);
  assert.equal(people.textContent.includes("Issues"), false);
  assert.equal(people.querySelector('input[data-cap="issues"]'), null);
});

test("an old #/issues bookmark opens Home and rewrites to #/home", () => {
  assert.equal(routeFromHash("#/issues").name, "home");
  assert.equal(routeFromHash("#/issues/iss-1").name, "home");
  assert.equal(canonicalIssuesHash("#/issues"), "#/home");
  assert.equal(canonicalIssuesHash("#/issues/iss-1"), "#/home");
  assert.equal(hashForRoute(routeFromHash("#/issues")), "#/home");
  const app = read("js/app.js");
  assert.match(app, /canonicalIssuesHash/);
  assert.match(app, /function rewriteLegacyIssuesHash/);
  assert.match(app, /history\.replaceState\(null, "", canonical\)/);
  assert.match(app, /function applyRoute\(route\) \{\n  closeChecklistPoster\(\);\n  rewriteLegacyReportsHash\(\);\n  rewriteLegacySchedulesHash\(\);\n  rewriteLegacyIssuesHash\(\);/);
  assert.match(app, /window\.addEventListener\("hashchange"[\s\S]*rewriteLegacyHashes\(\);/);
  assert.match(app, /function rewriteLegacyHashes\(\) \{[\s\S]*rewriteLegacyIssuesHash\(\);/);

  const location = { hash: "#/issues/iss-1" };
  const history = {
    replaceState(_state, _title, url) { location.hash = url; },
  };
  const current = String(location.hash || "");
  const canonical = canonicalIssuesHash(current);
  if (canonical && current !== canonical) history.replaceState(null, "", canonical);
  assert.equal(location.hash, "#/home");
  assert.equal(routeFromHash(location.hash).name, "home");
});

test("a saved issues permission on a user row is ignored", () => {
  const manager = {
    role: "manager",
    storeRoles: { WPR: "manager" },
    extraPermissions: ["issues"],
    removedPermissions: ["issues"],
  };
  const cleaned = normalizeOverrides(manager, manager.extraPermissions, manager.removedPermissions);
  assert.deepEqual(cleaned.extraPermissions, []);
  assert.deepEqual(cleaned.removedPermissions, []);
  assert.equal(hasCapability(manager, "issues"), false);
  assert.equal(hasCapability(manager, "todos"), true);
  assert.equal(hasCustomPermissions(manager), false);

  const trainer = {
    role: "trainer",
    storeRoles: { WPR: "trainer" },
    extraPermissions: ["issues", "audits"],
    removedPermissions: [],
  };
  assert.equal(hasCapability(trainer, "audits"), true);
  assert.equal(hasCapability(trainer, "issues"), false);
  assert.deepEqual(normalizeOverrides(trainer, trainer.extraPermissions, trainer.removedPermissions).extraPermissions, ["audits"]);
});
