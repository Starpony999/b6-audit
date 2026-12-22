import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { paintHome } from "../js/home.js";
import { buildHomeModel } from "../js/home-layout.js";
import {
  bindHeaderChrome,
  closeHeaderChrome,
  isAppsPopoverOpen,
  isNavDrawerOpen,
  markPrimaryNavCurrent,
  openAppsPopover,
  openNavDrawer,
  paintHeaderApps,
  syncPrimaryNav,
} from "../js/header-chrome.js";
import { installDom } from "./dom-harness.js";

function memory() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) || null,
    setItem: (key, value) => data.set(key, value),
  };
}

function mountChrome() {
  const document = installDom();
  const toggle = document.createElement("button");
  toggle.id = "navToggle";
  toggle.setAttribute("aria-expanded", "false");
  const drawer = document.createElement("aside");
  drawer.id = "navDrawer";
  drawer.hidden = true;
  const close = document.createElement("button");
  close.id = "navDrawerClose";
  const nav = document.createElement("nav");
  nav.id = "navDrawerNav";
  ["home", "links", "templates"].forEach((name) => {
    const link = document.createElement("a");
    link.setAttribute("data-nav", name);
    link.setAttribute("href", "#/" + name);
    link.textContent = name;
    nav.appendChild(link);
  });
  drawer.append(close, nav);
  const backdrop = document.createElement("div");
  backdrop.id = "navDrawerBackdrop";
  backdrop.hidden = true;
  const apps = document.createElement("div");
  apps.id = "headerApps";
  const desktop = document.createElement("nav");
  desktop.id = "headerAppsDesktop";
  const appsToggle = document.createElement("button");
  appsToggle.id = "appsToggle";
  appsToggle.hidden = true;
  apps.append(desktop, appsToggle);
  const pop = document.createElement("div");
  pop.id = "appsPopover";
  pop.hidden = true;
  const dim = document.createElement("div");
  dim.id = "appsPopoverBackdrop";
  dim.hidden = true;
  const siteNav = document.createElement("nav");
  siteNav.id = "siteNav";
  [
    { nav: "home", href: "#/home", label: "Home" },
    { nav: "links", href: "#/links", label: "Links" },
    { nav: "templates", href: "#/audits", label: "Audit" },
    { nav: "schedules", href: "#/schedules", label: "Schedules", cap: "schedules" },
  ].forEach((item) => {
    const link = document.createElement("a");
    link.setAttribute("data-nav", item.nav);
    link.setAttribute("href", item.href);
    if (item.cap) link.setAttribute("data-cap", item.cap);
    link.textContent = item.label;
    siteNav.appendChild(link);
  });
  document.body.append(toggle, siteNav, drawer, backdrop, apps, pop, dim);
  bindHeaderChrome();
  return document;
}

test("the signed-in header puts the hamburger left of the logo and keeps Admin out of the top bar", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const header = html.slice(html.indexOf('<header class="site-header">'), html.indexOf("</header>"));
  const toggleAt = header.indexOf('id="navToggle"');
  const brandAt = header.indexOf('class="brand"');
  assert.ok(toggleAt !== -1 && brandAt !== -1 && toggleAt < brandAt);
  assert.match(header, /id="siteNav"/);
  assert.match(header, /id="headerApps"/);
  assert.match(header, /id="appsToggle"/);
  assert.match(header, /id="appsPopover"/);
  const topNav = header.slice(header.indexOf('id="siteNav"'), header.indexOf('id="headerApps"'));
  assert.match(topNav, />Home</);
  assert.match(topNav, />Links</);
  assert.match(topNav, />To-Dos</);
  assert.doesNotMatch(topNav, />Issues</);
  assert.doesNotMatch(topNav, /data-nav="issues"/);
  assert.doesNotMatch(html, /id="view-issues"/);
  assert.doesNotMatch(topNav, /<svg/);
  assert.doesNotMatch(topNav, />Users</);
  assert.doesNotMatch(topNav, />Builder</);
  assert.doesNotMatch(topNav, />Admin</);
  assert.match(html, /id="navDrawer"/);
  assert.match(html, /id="navDrawerClose"/);
  const drawer = html.slice(html.indexOf('id="navDrawerNav"'), html.indexOf("</aside>"));
  assert.doesNotMatch(drawer, /<svg/);
  assert.doesNotMatch(drawer, />Users</);
  assert.doesNotMatch(drawer, />Builder</);
  assert.doesNotMatch(drawer, /data-nav="schedules"/);
});

test("icons and drawer words are built from the existing nav list", () => {
  mountChrome();
  const labels = Array.from(document.querySelectorAll("#siteNav a[data-nav]")).map((link) => link.getAttribute("aria-label"));
  assert.deepEqual(labels, ["Home", "Links", "Audit", "Schedules"]);
  assert.equal(document.querySelector('#siteNav a[data-nav="home"]').getAttribute("data-tooltip"), "Home");
  assert.ok(document.querySelector('#siteNav a[data-nav="schedules"] .nav-icon'));
  const drawer = Array.from(document.querySelectorAll("#navDrawerNav a[data-nav]")).map((link) => link.textContent);
  assert.deepEqual(drawer, ["Home", "Links", "Audit", "Schedules"]);
  assert.equal(document.querySelector("#navDrawerNav svg"), null);

  const schedules = document.querySelector('#siteNav a[data-nav="schedules"]');
  schedules.remove();
  syncPrimaryNav();
  assert.equal(document.querySelector('#siteNav a[data-nav="schedules"]'), null);
  assert.equal(document.querySelector('#navDrawerNav a[data-nav="schedules"]'), null);
  assert.deepEqual(
    Array.from(document.querySelectorAll("#navDrawerNav a[data-nav]")).map((link) => link.textContent),
    ["Home", "Links", "Audit"],
  );
});

test("the hamburger opens a plain-word drawer and Escape closes it", () => {
  mountChrome();
  document.getElementById("navToggle").click();
  assert.equal(isNavDrawerOpen(), true);
  assert.equal(document.getElementById("navDrawer").hidden, false);
  assert.equal(document.getElementById("navDrawerBackdrop").hidden, false);
  assert.equal(document.getElementById("navToggle").getAttribute("aria-expanded"), "true");
  document.getElementById("navDrawerClose").click();
  assert.equal(isNavDrawerOpen(), false);

  openNavDrawer();
  const event = { type: "keydown", key: "Escape", preventDefault() {}, stopPropagation() {} };
  document.dispatchEvent(event);
  assert.equal(isNavDrawerOpen(), false);
});

test("the Apps button opens a popover that closes on Escape", () => {
  mountChrome();
  paintHeaderApps({
    role: "admin",
    admin: true,
    name: "Admin Person",
    email: "admin@example.com",
    store: "WPR",
  }, [{ code: "WPR", label: "Pizza Ranch Wentzville" }]);
  assert.equal(document.getElementById("appsToggle").hidden, false);
  openAppsPopover();
  assert.equal(isAppsPopoverOpen(), true);
  assert.equal(document.getElementById("appsToggle").getAttribute("aria-expanded"), "true");
  document.dispatchEvent({ type: "keydown", key: "Escape", preventDefault() {}, stopPropagation() {} });
  assert.equal(isAppsPopoverOpen(), false);
  closeHeaderChrome();
});

test("primary nav marks Home and Audit as the current page", () => {
  mountChrome();
  markPrimaryNavCurrent("home");
  assert.equal(document.querySelector('#siteNav a[data-nav="home"]').classList.contains("is-current"), true);
  assert.equal(document.querySelector('#navDrawerNav a[data-nav="home"]').classList.contains("is-current"), true);
  markPrimaryNavCurrent("templates");
  assert.equal(document.querySelector('#navDrawerNav a[data-nav="templates"]').classList.contains("is-current"), true);
  assert.equal(document.querySelector('#navDrawerNav a[data-nav="home"]').classList.contains("is-current"), false);
});

test("home keeps Home layout without Report a problem and keeps store cards under that row", () => {
  installDom();
  const root = document.createElement("div");
  const user = { role: "admin", admin: true, name: "Abbey Stone", email: "abbey@example.com" };
  const stores = [
    { code: "WPR", label: "Pizza Ranch Wentzville" },
    { code: "CPR", label: "Pizza Ranch Cottleville" },
    { code: "WZ", label: "Ziggi's Coffee Wentzville" },
    { code: "SPZ", label: "Ziggi's Coffee St. Peters" },
  ];
  const model = buildHomeModel({
    user,
    stores,
    today: "2026-12-11",
    hour: 9,
    canCerts: true,
    canManageUsers: true,
    todos: [],
    paused: [],
    certs: [],
  });
  paintHome(root, model, {
    layout: "scorecard",
    storage: memory(),
    user,
    stores,
  });
  const tools = root.querySelector(".home-tools");
  assert.ok(tools);
  assert.equal(tools.querySelector(".home-report"), null);
  assert.equal(tools.textContent.includes("Report a problem"), false);
  assert.equal(tools.textContent.includes("Home layout"), true);
  assert.equal(root.querySelector(".home-apps"), null);
  const cards = root.querySelectorAll(".score-card");
  assert.deepEqual(cards.map((card) => card.querySelector("strong").textContent), ["WPR", "CPR", "WZ", "SPZ"]);
  const html = root.innerHTML || "";
  const layoutAt = (html || root.textContent).indexOf("Home layout");
  const cardAt = (html || root.textContent).indexOf("WPR");
  assert.ok(layoutAt !== -1 && cardAt !== -1 && layoutAt < cardAt);
});

test("the phone Apps button stays visible after the later header rules", () => {
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  const laterNone = css.lastIndexOf("button.apps-toggle {\n  display: none;");
  const phoneShow = css.lastIndexOf("button.apps-toggle { display: inline-flex; }");
  assert.ok(laterNone !== -1, "desktop/default hide");
  assert.ok(phoneShow > laterNone, "phone rule must come after the default hide");
  assert.match(css, /a\.header-app \.link-mark\s*\{[^}]*filter:\s*grayscale/);
});

test("brand header seams use the gold rule, Pizza Ranch tear, and Ziggi's wave", () => {
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  assert.match(css, /\[data-theme="b6"\] \.header-edge[\s\S]*background:\s*#ECA83A/);
  assert.match(css, /\[data-theme="pizza-ranch"\] \.header-edge-pr-under[\s\S]*#76131B/);
  assert.match(css, /translateY\(5px\)/);
  assert.match(css, /translateY\(3px\)/);
  assert.match(css, /header-wave-ziggis\.svg/);
  assert.match(css, /#E68C47/);
  const wave = fs.readFileSync(new URL("../assets/header-wave-ziggis.svg", import.meta.url), "utf8");
  assert.match(wave, /#4B96AB/);
  assert.match(wave, /#451C1D/);
});
