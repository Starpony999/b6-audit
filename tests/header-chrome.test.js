import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { paintHome } from "../js/home.js";
import { buildHomeModel } from "../js/home-layout.js";
import {
  bindHeaderChrome,
  closeHeaderChrome,
  isNavDrawerOpen,
  markPrimaryNavCurrent,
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
  const body = document.createElement("div");
  body.className = "nav-drawer-body";
  const nav = document.createElement("nav");
  nav.id = "navDrawerNav";
  ["home", "links", "templates"].forEach((name) => {
    const link = document.createElement("a");
    link.setAttribute("data-nav", name);
    link.setAttribute("href", "#/" + name);
    link.textContent = name;
    nav.appendChild(link);
  });
  const appsWrap = document.createElement("div");
  appsWrap.id = "navDrawerApps";
  appsWrap.hidden = true;
  const appsList = document.createElement("nav");
  appsList.id = "navDrawerAppsList";
  appsWrap.appendChild(appsList);
  body.append(nav, appsWrap);
  drawer.append(close, body);
  const backdrop = document.createElement("div");
  backdrop.id = "navDrawerBackdrop";
  backdrop.hidden = true;
  const siteNav = document.createElement("nav");
  siteNav.id = "siteNav";
  siteNav.hidden = true;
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
  document.body.append(toggle, siteNav, drawer, backdrop);
  bindHeaderChrome();
  return document;
}

function headerHtml(html) {
  return html.slice(html.indexOf('<header class="site-header">'), html.indexOf("</header>"));
}

test("the signed-in header puts the hamburger left of the logo and keeps Admin out of the top bar", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const header = headerHtml(html);
  const toggleAt = header.indexOf('id="navToggle"');
  const brandAt = header.indexOf('class="brand"');
  assert.ok(toggleAt !== -1 && brandAt !== -1 && toggleAt < brandAt);
  assert.match(header, /id="navToggle"/);
  assert.match(header, /class="brand"/);
  assert.match(header, /id="profileMenu"/);
  assert.match(header, /id="profileBtn"/);
  assert.match(header, /id="siteNav"[^>]*hidden/);
  assert.doesNotMatch(header, /id="headerApps"/);
  assert.doesNotMatch(header, /id="headerAppsDesktop"/);
  assert.doesNotMatch(header, /id="appsToggle"/);
  assert.doesNotMatch(header, /id="appsPopover"/);
  assert.doesNotMatch(html, /id="appsPopoverBackdrop"/);
  const topNav = header.slice(header.indexOf('id="siteNav"'), header.indexOf('id="whoami"'));
  assert.match(topNav, />Home</);
  assert.match(topNav, />Links</);
  assert.match(topNav, />To-Dos</);
  assert.match(topNav, /<a href="faq\.html" data-nav="faq">FAQ<\/a>/);
  assert.doesNotMatch(topNav, />Issues</);
  assert.doesNotMatch(topNav, /data-nav="issues"/);
  assert.doesNotMatch(html, /id="view-issues"/);
  assert.doesNotMatch(topNav, /<svg/);
  assert.doesNotMatch(topNav, />Users</);
  assert.doesNotMatch(topNav, />Builder</);
  assert.doesNotMatch(topNav, />Admin</);
  assert.match(html, /id="navDrawer"/);
  assert.match(html, /id="navDrawerClose"/);
  assert.match(html, /id="navDrawerApps"/);
  const drawer = html.slice(html.indexOf('id="navDrawerNav"'), html.indexOf("</aside>"));
  assert.doesNotMatch(drawer, /<svg/);
  assert.doesNotMatch(drawer, />Users</);
  assert.doesNotMatch(drawer, />Builder</);
  assert.doesNotMatch(drawer, /data-nav="schedules"/);
  assert.doesNotMatch(drawer, />Issues</);
  assert.doesNotMatch(drawer, />Schedules</);
  assert.doesNotMatch(topNav, />Schedules</);
  assert.doesNotMatch(html, /data-nav="schedules"/);
});

function drawerNavLabels() {
  return Array.from(document.querySelectorAll("#navDrawerNav a[data-nav]")).map((link) => {
    const word = link.querySelector(".nav-word");
    return word ? word.textContent : link.textContent;
  });
}

test("icons and drawer words are built from the existing nav list", () => {
  mountChrome();
  assert.equal(document.getElementById("siteNav").hidden, true);
  assert.equal(document.querySelector('#siteNav a[data-nav="home"] .nav-icon'), null);
  assert.deepEqual(drawerNavLabels(), ["Home", "Links", "Audit", "Schedules"]);
  Array.from(document.querySelectorAll("#navDrawerNav a[data-nav]")).forEach((link) => {
    const name = link.getAttribute("data-nav");
    const icon = link.querySelector(".nav-icon");
    const word = link.querySelector(".nav-word");
    assert.ok(icon, name + " drawer icon");
    assert.ok(word, name + " drawer label");
    assert.equal(link.children[0], icon);
    assert.equal(link.children[1], word);
    assert.match(String(icon.innerHTML || ""), /<svg/);
  });

  const schedules = document.querySelector('#siteNav a[data-nav="schedules"]');
  schedules.remove();
  syncPrimaryNav();
  assert.equal(document.querySelector('#siteNav a[data-nav="schedules"]'), null);
  assert.equal(document.querySelector('#navDrawerNav a[data-nav="schedules"]'), null);
  assert.deepEqual(drawerNavLabels(), ["Home", "Links", "Audit"]);
});

test("the hamburger opens the slide-out drawer and Escape closes it", () => {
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

function person(role, store) {
  const user = {
    role,
    name: role + " Person",
    email: role + "@example.com",
    store,
  };
  if (role === "admin") user.admin = true;
  else user.storeRoles = { [store]: role === "gm" ? "gm" : role };
  return user;
}

function drawerAppLabels() {
  return Array.from(document.querySelectorAll("#navDrawerAppsList a[data-app]")).map((link) => link.getAttribute("data-app"));
}

function assertDrawerApps(expected, where) {
  const wrap = document.getElementById("navDrawerApps");
  const links = Array.from(document.querySelectorAll("#navDrawerAppsList a[data-app]"));
  assert.equal(wrap.hidden, false, where);
  assert.deepEqual(drawerAppLabels(), expected, where);
  links.forEach((link) => {
    const mark = link.querySelector(".link-mark");
    const word = link.querySelector(".nav-word");
    assert.ok(mark, where + " " + link.getAttribute("data-app") + " icon");
    assert.ok(word, where + " " + link.getAttribute("data-app") + " label");
    assert.equal(link.children[0], mark, where);
    assert.equal(word.textContent, link.getAttribute("data-app"), where);
    if (String(link.getAttribute("href") || "").startsWith("#")) {
      // In-app screens, like Team Member Tuesday, open in the same tab.
      assert.equal(link.getAttribute("target"), null, where);
    } else {
      assert.equal(link.getAttribute("target"), "_blank", where);
      assert.equal(link.getAttribute("rel"), "noopener noreferrer", where);
    }
    assert.equal(link.getAttribute("data-nav"), null, where);
  });
}

test("the slide-out drawer lists brand-gated app links with icons below the page links", () => {
  const ranch = [{ code: "WPR", label: "Pizza Ranch Wentzville" }];
  const ziggis = [{ code: "SPZ", label: "Ziggi's Coffee St. Peters" }];
  mountChrome();
  paintHeaderApps(person("manager", "WPR"), ranch);
  assertDrawerApps(["Payroll/HR", "7shifts", "WhatsApp", "PRU"], "pizza ranch");
  assert.equal(document.getElementById("navDrawerApps").textContent.includes("Opus"), false);

  paintHeaderApps(person("manager", "SPZ"), ziggis);
  assertDrawerApps(["Payroll/HR", "When I Work", "WhatsApp", "Opus"], "ziggis");
  assert.equal(document.getElementById("navDrawerApps").textContent.includes("PRU"), false);

  paintHeaderApps(person("admin", "WPR"), ranch);
  assertDrawerApps(["Payroll/HR", "7shifts", "When I Work", "WhatsApp", "PRU", "Opus"], "b6");
  const pageLinks = document.querySelectorAll("#navDrawerNav a[data-nav]");
  const appLinks = document.querySelectorAll("#navDrawerAppsList a[data-app]");
  assert.ok(pageLinks.length > 0);
  assert.ok(appLinks.length > 0);
  assert.equal(document.querySelector("#navDrawerNav").parentElement, document.querySelector("#navDrawerApps").parentElement);

  openNavDrawer();
  appLinks[0].click();
  assert.equal(isNavDrawerOpen(), false);

  paintHeaderApps(null, ranch);
  assert.equal(document.getElementById("navDrawerApps").hidden, true);
  assert.equal(document.querySelectorAll("#navDrawerAppsList a[data-app]").length, 0);
  closeHeaderChrome();
});

test("the top bar no longer shows page icons, app icons, or the phone Apps button", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const header = headerHtml(html);
  assert.match(header, /id="navToggle"/);
  assert.match(header, /class="brand"/);
  assert.match(header, /id="profileMenu"/);
  assert.match(header, /id="profileBtn"/);
  assert.doesNotMatch(header, /id="headerApps"/);
  assert.doesNotMatch(header, /id="appsToggle"/);
  assert.doesNotMatch(header, /class="header-app"/);
  mountChrome();
  ["home", "links", "templates"].forEach((name) => {
    assert.equal(document.querySelector('#siteNav a[data-nav="' + name + '"] .nav-icon'), null, name);
    assert.ok(document.querySelector('#navDrawerNav a[data-nav="' + name + '"] .nav-icon'), name);
  });
  paintHeaderApps(person("admin", "WPR"), [{ code: "WPR", label: "Pizza Ranch Wentzville" }]);
  assert.equal(document.querySelectorAll("a.header-app").length, 0);
  assert.equal(document.getElementById("appsToggle"), null);
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  assert.match(css, /\.site-nav \{ display: none; \}/);
  assert.match(css, /\.nav-drawer\s*\{[^}]*overflow-y:\s*auto/);
  assert.doesNotMatch(css, /a\.header-app/);
  assert.doesNotMatch(css, /button\.apps-toggle/);
  assert.doesNotMatch(css, /\.apps-popover/);
});

test("primary nav marks Home and Audit as the current page", () => {
  mountChrome();
  markPrimaryNavCurrent("home");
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
