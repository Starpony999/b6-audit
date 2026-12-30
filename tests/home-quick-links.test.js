import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { paintHome } from "../js/home.js";
import { HOME_LAYOUTS, buildHomeModel } from "../js/home-layout.js";
import { paintHeaderApps } from "../js/header-chrome.js";
import { faviconSrc, HR_BADGE, isAppNavClick, PAYROLL_HREF } from "../js/links.js";
import { installDom } from "./dom-harness.js";

function memory() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) || null,
    setItem: (key, value) => data.set(key, value),
  };
}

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

function modelFor(user, stores) {
  const role = user.role;
  const limited = role === "team" || role === "trainer";
  return buildHomeModel({
    user,
    stores,
    today: "2026-12-11",
    hour: 9,
    canAudits: !limited,
    canTodos: !limited,
    canCerts: role !== "team",
    canLogs: role !== "team",
    todos: [],
    paused: [],
    certs: [],
  });
}

function mountDrawerApps() {
  const document = installDom();
  const drawer = document.createElement("aside");
  drawer.id = "navDrawer";
  const body = document.createElement("div");
  body.className = "nav-drawer-body";
  const nav = document.createElement("nav");
  nav.id = "navDrawerNav";
  body.appendChild(nav);
  drawer.appendChild(body);
  document.body.append(drawer);
  return document;
}

function paint(user, stores, layout) {
  const root = document.createElement("div");
  paintHome(root, modelFor(user, stores), {
    layout,
    storage: memory(),
    user,
    stores,
  });
  return root;
}

function paintApps(user, stores) {
  mountDrawerApps();
  paintHeaderApps(user, stores);
  return document.getElementById("navDrawerNav");
}

function labels(root) {
  return root.querySelectorAll("a.nav-drawer-app").map((node) => node.getAttribute("data-app"));
}

const RANCH = [{ code: "WPR", label: "Pizza Ranch Wentzville" }];
const ZIGGIS = [{ code: "SPZ", label: "Ziggi's Coffee St. Peters" }];
const BOTH = [
  { code: "WPR", label: "Pizza Ranch Wentzville" },
  { code: "WZ", label: "Ziggi's Coffee Wentzville" },
];
const RANCH_APPS = ["WhatsApp", "PRU", "7shifts", "Payroll/HR"];
const ZIGGIS_APPS = ["WhatsApp", "Opus", "When I Work", "Payroll/HR"];
const B6_APPS = ["WhatsApp", "RanchNet", "PRU", "Opus", "7shifts", "When I Work", "Payroll/HR"];
const OPUS = "https://auth.opus.so/login";

function assertAppButtons(root, expected, where) {
  assert.deepEqual(labels(root), expected, where);
  assert.equal(root.textContent.includes("IPS"), false, where);
  const links = root.querySelectorAll("a.nav-drawer-app");
  assert.equal(links.length, expected.length, where);
  links.forEach((link) => {
    assert.equal(link.className, "nav-drawer-app");
    if (String(link.getAttribute("href") || "").startsWith("#")) assert.equal(link.getAttribute("target"), null);
    else assert.equal(link.getAttribute("target"), "_blank");
    if (!String(link.getAttribute("href") || "").startsWith("#")) assert.equal(link.getAttribute("rel"), "noopener noreferrer");
    assert.ok(link.getAttribute("data-nav"));
    assert.equal(isAppNavClick(link), false);
    assert.ok(link.querySelector(".link-mark"));
    assert.ok(link.querySelector(".nav-word").textContent);
  });
}

function appButton(root, label) {
  return root.querySelectorAll("a.nav-drawer-app").find((link) => link.getAttribute("data-app") === label);
}

test("signed-in drawer shows brand app links for every layout and role", () => {
  installDom();
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const header = html.slice(html.indexOf('<header class="site-header">'), html.indexOf("</header>"));
  assert.doesNotMatch(header, /id="headerApps"/);
  assert.doesNotMatch(header, /id="appsToggle"/);
  assert.match(html, /id="navDrawerNav"/);
  assert.doesNotMatch(html, /id="navDrawerApps"/);

  ["team", "trainer", "manager", "gm"].forEach((role) => {
    HOME_LAYOUTS.forEach((layout) => {
      const home = paint(person(role, "WPR"), RANCH, layout.id);
      assert.equal(home.querySelector(".home-apps"), null, role + " ranch home " + layout.id);
      assert.equal(home.querySelector("a.home-app"), null, role + " ranch home " + layout.id);
      const ranchApps = (role === "manager" || role === "gm")
        ? ["WhatsApp", "RanchNet", "PRU", "7shifts", "Payroll/HR"]
        : RANCH_APPS;
      assertAppButtons(paintApps(person(role, "WPR"), RANCH), ranchApps, role + " ranch " + layout.id);
      assertAppButtons(paintApps(person(role, "SPZ"), ZIGGIS), ZIGGIS_APPS, role + " ziggis " + layout.id);
    });
  });
  HOME_LAYOUTS.forEach((layout) => {
    assertAppButtons(paintApps(person("admin", "WPR"), RANCH), B6_APPS, "admin " + layout.id);
  });
});

test("Payroll/HR, When I Work, and WhatsApp show for Ziggi's, and PRU stays on Pizza Ranch and admin", () => {
  const ziggis = paintApps(person("manager", "SPZ"), ZIGGIS);
  assert.deepEqual(labels(ziggis), ZIGGIS_APPS);
  assert.equal(ziggis.textContent.includes("IPS"), false);
  assert.equal(ziggis.textContent.includes("PRU"), false);
  const ziggisOpus = appButton(ziggis, "Opus");
  assert.equal(ziggisOpus.getAttribute("href"), OPUS);
  assert.equal(ziggisOpus.getAttribute("target"), "_blank");
  assert.match(ziggisOpus.querySelector(".link-mark").innerHTML, /#004540/);
  assert.equal(ziggisOpus.querySelector("img"), null);

  const preview = {
    userId: "view-as-role",
    role: "team",
    name: "Team Member",
    email: "preview@example.com",
    store: "WZ",
    storeRoles: { WZ: "team" },
  };
  const viewed = paintApps(preview, [{ code: "WZ", label: "Ziggi's Coffee Wentzville" }]);
  assert.deepEqual(labels(viewed), ZIGGIS_APPS);
  assert.ok(viewed.querySelector("a.nav-drawer-app").getAttribute("data-nav"));
  assert.equal(isAppNavClick(viewed.querySelector("a.nav-drawer-app")), false);
  const viewedOpus = appButton(viewed, "Opus");
  assert.equal(viewedOpus.getAttribute("href"), OPUS);
  assert.equal(viewedOpus.getAttribute("target"), "_blank");
  assert.equal(isAppNavClick(viewedOpus), false);

  const previewRanch = {
    userId: "view-as-user",
    role: "manager",
    name: "Ranch Manager",
    email: "ranch@example.com",
    store: "CPR",
    storeRoles: { CPR: "manager" },
  };
  const viewedRanch = paintApps(previewRanch, [{ code: "CPR", label: "Pizza Ranch Cottleville" }]);
  assert.deepEqual(labels(viewedRanch), ["WhatsApp", "RanchNet", "PRU", "7shifts", "Payroll/HR"]);
  assert.equal(viewedRanch.textContent.includes("Opus"), false);

  const both = {
    role: "gm",
    name: "Both Person",
    email: "both@example.com",
    store: "ALL",
    storeRoles: { WPR: "gm", WZ: "gm" },
  };
  assert.deepEqual(labels(paintApps(both, BOTH)), B6_APPS);

  const admin = paintApps(person("admin", "SPZ"), ZIGGIS);
  assert.deepEqual(labels(admin), ["WhatsApp", "PRU", "Opus", "7shifts", "When I Work", "Payroll/HR"]);
  const payroll = appButton(admin, "Payroll/HR");
  assert.equal(payroll.getAttribute("href"), PAYROLL_HREF.default);
  const seven = appButton(admin, "7shifts");
  const img = seven.querySelector("img");
  assert.equal(img.src, faviconSrc("https://app.7shifts.com/"));
  assert.equal(img.getAttribute("referrerpolicy"), "no-referrer");
  assert.equal(seven.querySelector(".link-fallback").textContent, "7");
  const pru = appButton(admin, "PRU");
  assert.equal(pru.getAttribute("href"), "https://pizzaranch.discoverlink.com");
  const opus = appButton(admin, "Opus");
  assert.equal(opus.getAttribute("href"), OPUS);
  assert.equal(opus.getAttribute("target"), "_blank");
  assert.match(opus.querySelector(".link-mark").innerHTML, /#004540/);
});

test("Drawer Payroll/HR uses the viewed person's brand login and HR badge", () => {
  function payrollButton(root) {
    return root.querySelectorAll("a.nav-drawer-app").find((link) => link.getAttribute("data-app") === "Payroll/HR");
  }
  function assertHr(link, brand) {
    const mark = link.querySelector(".link-mark");
    const badge = HR_BADGE[brand];
    assert.match(mark.innerHTML, />HR</);
    assert.equal(link.querySelector("img"), null);
    assert.equal(mark.innerHTML.includes('fill="' + badge.fill + '"'), true);
    assert.equal(mark.innerHTML.includes('fill="' + badge.text + '"'), true);
  }

  const ziggis = paintApps(person("manager", "SPZ"), ZIGGIS);
  const ziggisPayroll = payrollButton(ziggis);
  assert.equal(ziggisPayroll.getAttribute("href"), PAYROLL_HREF.ziggis);
  assertHr(ziggisPayroll, "ziggis");

  const ranch = paintApps(person("manager", "WPR"), RANCH);
  const ranchPayroll = payrollButton(ranch);
  assert.equal(ranchPayroll.getAttribute("href"), PAYROLL_HREF.default);
  assertHr(ranchPayroll, "pizza-ranch");

  const admin = paintApps(person("admin", "WPR"), RANCH);
  const adminPayroll = payrollButton(admin);
  assert.equal(adminPayroll.getAttribute("href"), PAYROLL_HREF.default);
  assertHr(adminPayroll, "b6");

  const previewZiggis = {
    userId: "view-as-role",
    role: "team",
    name: "Team Member",
    email: "preview@example.com",
    store: "WZ",
    storeRoles: { WZ: "team" },
  };
  const viewedZiggis = paintApps(previewZiggis, [{ code: "WZ", label: "Ziggi's Coffee Wentzville" }]);
  const viewedZiggisPayroll = payrollButton(viewedZiggis);
  assert.equal(viewedZiggisPayroll.getAttribute("href"), PAYROLL_HREF.ziggis);
  assertHr(viewedZiggisPayroll, "ziggis");

  const previewRanch = {
    userId: "view-as-user",
    role: "manager",
    name: "Ranch Manager",
    email: "ranch@example.com",
    store: "CPR",
    storeRoles: { CPR: "manager" },
  };
  const viewedRanch = paintApps(previewRanch, [{ code: "CPR", label: "Pizza Ranch Cottleville" }]);
  const viewedRanchPayroll = payrollButton(viewedRanch);
  assert.equal(viewedRanchPayroll.getAttribute("href"), PAYROLL_HREF.default);
  assertHr(viewedRanchPayroll, "pizza-ranch");
});

test("the logged-out home page does not show the app buttons", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const login = html.slice(html.indexOf('id="view-login"'), html.indexOf('id="view-settings"'));
  const home = html.slice(html.indexOf('id="view-home"'), html.indexOf('id="view-templates"'));
  assert.equal(login.includes("home-app"), false);
  assert.equal(login.includes("Payroll/HR"), false);
  assert.equal(login.includes("secure.ipsonline.net"), false);
  assert.equal(login.includes("yourpayrollhr.com"), false);
  assert.equal(login.includes("Opus"), false);
  assert.equal(login.includes("auth.opus.so"), false);
  assert.equal(home.includes("home-app"), false);
  assert.equal(home.includes("Payroll/HR"), false);
  assert.equal(home.includes("Opus"), false);

  installDom();
  const root = document.createElement("div");
  paintHome(root, modelFor(person("manager", "WPR"), RANCH), {
    layout: "today",
    storage: memory(),
    user: null,
    stores: RANCH,
  });
  assert.equal(root.querySelector(".home-apps"), null);
  assert.equal(root.textContent.includes("Payroll/HR"), false);
  assert.equal(root.textContent.includes("Opus"), false);
  assert.equal(root.textContent.includes("IPS"), false);

  mountDrawerApps();
  paintHeaderApps(null, RANCH);
  const guestApps = Array.from(document.querySelectorAll("#navDrawerNav a.nav-drawer-app")).map((link) => link.getAttribute("data-app"));
  assert.deepEqual(guestApps, ["WhatsApp", "Payroll/HR"]);
});
