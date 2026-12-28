import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { installDom } from "./dom-harness.js";
import { paintHome } from "../js/home.js";
import { buildHomeModel } from "../js/home-layout.js";
import { canonicalReportsHash, hashForRoute, routeFromHash } from "../js/routes.js";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

function memory() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) || null,
    setItem: (key, value) => data.set(key, value),
  };
}

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function walkJs(dir, acc) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkJs(full, acc);
    else if (entry.name.endsWith(".js")) acc.push(full);
  });
  return acc;
}

function rewriteReportsHash(location, history) {
  const current = String(location.hash || "");
  if (!current) return;
  const canonical = canonicalReportsHash(current);
  if (!canonical || current === canonical) return;
  history.replaceState(null, "", canonical);
}

test("Reports links across the app point at #/reports", () => {
  const html = read("index.html");
  const home = read("js/home.js");
  const routes = read("js/routes.js");
  assert.match(html, /<a class="menu-item" href="#\/reports" data-nav="pastdue" data-admin-item="reports" hidden>Reports<\/a>/);
  assert.match(html, /id="myTodosPastDue"[^>]*href="#\/reports"/);
  assert.doesNotMatch(html, /href="#\/past-due"/);
  assert.match(home, /seeAll\("#\/reports", "pastdue"/);
  assert.match(home, /access\.pastdue \? "#\/reports"/);
  assert.match(home, /actionCard\("#\/reports", "pastdue", "Reports"/);
  assert.doesNotMatch(home, /#\/past-due/);
  assert.equal(hashForRoute({ name: "pastdue" }), "#/reports");
  assert.match(routes, /if \(name === "pastdue"\) \{/);
  assert.match(routes, /return "#\/reports"/);

  walkJs(path.join(root, "js"), []).forEach((file) => {
    if (file.endsWith(path.join("js", "routes.js"))) return;
    const source = fs.readFileSync(file, "utf8");
    assert.equal(source.includes("#/past-due"), false, file);
  });

  installDom();
  const admin = { role: "admin", admin: true, name: "Cassidy", email: "cassidy@example.com" };
  const stores = [{ code: "WPR", label: "Pizza Ranch Wentzville" }];
  const model = buildHomeModel({
    user: admin,
    stores,
    today: "2026-12-22",
    hour: 9,
    canPastDue: true,
    canBuilder: true,
    canManageUsers: true,
    todos: [],
    paused: [],
    certs: [],
  });
  ["launcher", "scorecard", "today"].forEach((layout) => {
    const page = document.createElement("div");
    paintHome(page, model, { layout, storage: memory(), user: admin, stores });
    const reportsLinks = page.querySelectorAll("a").filter((link) => {
      const href = link.href || link.getAttribute("href") || "";
      return href === "#/reports" || href === "#/past-due";
    });
    assert.ok(reportsLinks.length > 0, layout);
    reportsLinks.forEach((link) => {
      assert.equal(link.href || link.getAttribute("href"), "#/reports", layout);
    });
  });
});

test("navigating to #/reports opens the Reports page", () => {
  const html = read("index.html");
  const app = read("js/app.js");
  assert.equal(routeFromHash("#/reports").name, "pastdue");
  assert.equal(hashForRoute(routeFromHash("#/reports")), "#/reports");
  assert.match(html, /<section id="view-pastdue"[\s\S]*<h1>Reports<\/h1>/);
  assert.match(app, /if \(route\.name === "pastdue"\) loadPastDue\(\)/);
  assert.match(app, /rewriteLegacyReportsHash\(\)/);
  assert.match(app, /async function init\(\) \{\n  if \(leaveForFaqPage\(\)\) return;\n  rewriteLegacyHashes\(\);/);
});

test("navigating to #/past-due rewrites the hash to #/reports and opens Reports", () => {
  const app = read("js/app.js");
  assert.equal(routeFromHash("#/past-due").name, "pastdue");
  assert.equal(canonicalReportsHash("#/past-due"), "#/reports");
  assert.match(app, /canonicalReportsHash/);
  assert.match(app, /history\.replaceState\(null, "", canonical\)/);
  assert.match(app, /function rewriteLegacyReportsHash/);
  assert.match(app, /function applyRoute\(route\) \{\n  closeChecklistPoster\(\);\n  rewriteLegacyReportsHash\(\);/);
  assert.match(app, /window\.addEventListener\("hashchange"[\s\S]*rewriteLegacyHashes\(\);/);
  assert.match(app, /async function init\(\) \{[\s\S]*rewriteLegacyHashes\(\);/);
  assert.match(app, /function rewriteLegacyHashes\(\) \{\n  rewriteLegacyReportsHash\(\);/);

  const location = { hash: "#/past-due" };
  const history = {
    replaceState(_state, _title, url) { location.hash = url; },
  };
  rewriteReportsHash(location, history);
  assert.equal(location.hash, "#/reports");
  assert.equal(routeFromHash(location.hash).name, "pastdue");
  assert.match(read("index.html"), /id="view-pastdue"/);

  location.hash = "#/reports";
  rewriteReportsHash(location, history);
  assert.equal(location.hash, "#/reports");

  location.hash = "#/past-due?store=WPR";
  rewriteReportsHash(location, history);
  assert.equal(location.hash, "#/reports?store=WPR");
  assert.equal(routeFromHash(location.hash).store, "WPR");

  location.hash = "#/report";
  rewriteReportsHash(location, history);
  assert.equal(location.hash, "#/report");
  assert.equal(routeFromHash("#/report").name, "home");
});

test("the pastdue permission key and Past due task status stay unchanged", () => {
  const html = read("index.html");
  const roles = read("js/roles.js");
  assert.match(html, /data-cap="pastdue"/);
  assert.match(html, /data-nav="pastdue"/);
  assert.match(roles, /"pastdue"/);
  assert.match(read("js/todo-store-filter.js"), /dueState === "past" \? "Past due"/);
});
