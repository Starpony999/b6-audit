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
    canSchedules: role === "admin" || role === "manager" || role === "gm",
    canIssues: !limited,
    canLogs: role !== "team",
    todos: [],
    paused: [],
    certs: [],
  });
}

function mountHeaderApps() {
  const document = installDom();
  const wrap = document.createElement("div");
  wrap.id = "headerApps";
  wrap.hidden = true;
  const desktop = document.createElement("nav");
  desktop.id = "headerAppsDesktop";
  const pop = document.createElement("div");
  pop.id = "appsPopover";
  pop.hidden = true;
  const toggle = document.createElement("button");
  toggle.id = "appsToggle";
  toggle.hidden = true;
  wrap.append(desktop, toggle);
  document.body.append(wrap, pop);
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
  mountHeaderApps();
  paintHeaderApps(user, stores);
  return document.getElementById("headerAppsDesktop");
}

function labels(root) {
  return root.querySelectorAll("a.header-app").map((node) => node.getAttribute("data-app"));
}

const RANCH = [{ code: "WPR", label: "Pizza Ranch Wentzville" }];
const ZIGGIS = [{ code: "SPZ", label: "Ziggi's Coffee St. Peters" }];
const BOTH = [
  { code: "WPR", label: "Pizza Ranch Wentzville" },
  { code: "WZ", label: "Ziggi's Coffee Wentzville" },
];
const RANCH_APPS = ["Payroll/HR", "7shifts", "WhatsApp", "PRU"];
const ZIGGIS_APPS = ["Payroll/HR", "7shifts", "WhatsApp", "Opus"];
const B6_APPS = ["Payroll/HR", "7shifts", "WhatsApp", "PRU", "Opus"];
const OPUS = "https://auth.opus.so/login";

function assertAppButtons(root, expected, where) {
  assert.deepEqual(labels(root), expected, where);
  assert.equal(root.textContent.includes("IPS"), false, where);
  const links = root.querySelectorAll("a.header-app");
  assert.equal(links.length, expected.length, where);
  links.forEach((link) => {
    assert.equal(link.className, "header-app");
    assert.equal(link.getAttribute("target"), "_blank");
    assert.equal(link.getAttribute("rel"), "noopener");
    assert.equal(link.getAttribute("data-nav"), null);
    assert.equal(isAppNavClick(link), false);
    assert.ok(link.querySelector(".link-mark"));
    assert.match(link.getAttribute("aria-label"), /↗$/);
    assert.match(link.getAttribute("data-tooltip"), /↗$/);
  });
}

function appButton(root, label) {
  return root.querySelectorAll("a.header-app").find((link) => link.getAttribute("data-app") === label);
}

test("signed-in header shows app icons for every layout and role", () => {
  installDom();
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  assert.match(css, /\.apps-popover-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /a\.header-app\s*\{[^}]*min-width:\s*44px/);
  assert.match(css, /button\.apps-toggle/);

  ["team", "trainer", "manager", "gm"].forEach((role) => {
    HOME_LAYOUTS.forEach((layout) => {
      const home = paint(person(role, "WPR"), RANCH, layout.id);
      assert.equal(home.querySelector(".home-apps"), null, role + " ranch home " + layout.id);
      assert.equal(home.querySelector("a.home-app"), null, role + " ranch home " + layout.id);
      assertAppButtons(paintApps(person(role, "WPR"), RANCH), RANCH_APPS, role + " ranch " + layout.id);
      assertAppButtons(paintApps(person(role, "SPZ"), ZIGGIS), ZIGGIS_APPS, role + " ziggis " + layout.id);
    });
  });
  HOME_LAYOUTS.forEach((layout) => {
    assertAppButtons(paintApps(person("admin", "WPR"), RANCH), B6_APPS, "admin " + layout.id);
  });
});

test("Payroll/HR, 7shifts, and WhatsApp show for Ziggi's, and PRU stays on Pizza Ranch and admin", () => {
  const ziggis = paintApps(person("manager", "SPZ"), ZIGGIS);
  assert.deepEqual(labels(ziggis), ZIGGIS_APPS);
  assert.equal(ziggis.textContent.includes("IPS"), false);
  assert.equal(ziggis.textContent.includes("PRU"), false);
  const ziggisOpus = appButton(ziggis, "Opus");
  assert.equal(ziggisOpus.getAttribute("href"), OPUS);
  assert.equal(ziggisOpus.getAttribute("target"), "_blank");
  assert.match(ziggisOpus.querySelector(".link-mark").innerHTML, /stroke="currentColor"/);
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
  assert.equal(viewed.querySelector("a.header-app").getAttribute("data-nav"), null);
  assert.equal(isAppNavClick(viewed.querySelector("a.header-app")), false);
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
  assert.deepEqual(labels(viewedRanch), RANCH_APPS);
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
  assert.deepEqual(labels(admin), B6_APPS);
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
  assert.match(opus.querySelector(".link-mark").innerHTML, /stroke="currentColor"/);
  const opusTile = document.getElementById("appsPopover").querySelectorAll("a.apps-tile");
  const opusPopover = Array.from(opusTile).find((tile) => tile.querySelector(".apps-tile-label").textContent === "Opus");
  assert.match(opusPopover.querySelector(".link-mark").innerHTML, /#004540/);
});

test("Header Payroll/HR uses the viewed person's brand login and HR badge", () => {
  function payrollButton(root) {
    return root.querySelectorAll("a.header-app").find((link) => link.getAttribute("data-app") === "Payroll/HR");
  }
  function assertHr(link, brand) {
    const mark = link.querySelector(".link-mark");
    const badge = HR_BADGE[brand];
    assert.match(mark.innerHTML, />HR</);
    assert.match(mark.innerHTML, /stroke="currentColor"/);
    assert.equal(link.querySelector("img"), null);
    const tile = Array.from(document.getElementById("appsPopover").querySelectorAll("a.apps-tile"))
      .find((node) => node.querySelector(".apps-tile-label").textContent === "Payroll/HR");
    assert.equal(tile.querySelector(".link-mark").innerHTML.includes('fill="' + badge.fill + '"'), true);
    assert.equal(tile.querySelector(".link-mark").innerHTML.includes('fill="' + badge.text + '"'), true);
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

  mountHeaderApps();
  paintHeaderApps(null, RANCH);
  assert.equal(document.getElementById("headerApps").hidden, true);
  assert.equal(document.getElementById("headerAppsDesktop").querySelectorAll("a.header-app").length, 0);
});

test("the phone Apps popover lists the same brand apps as tiles", () => {
  mountHeaderApps();
  paintHeaderApps(person("admin", "WPR"), RANCH);
  const tiles = document.getElementById("appsPopover").querySelectorAll("a.apps-tile");
  assert.deepEqual(tiles.map((tile) => tile.querySelector(".apps-tile-label").textContent), B6_APPS);
  tiles.forEach((tile) => {
    assert.equal(tile.querySelector(".apps-tile-ext").textContent, "↗");
    assert.equal(tile.getAttribute("target"), "_blank");
    assert.ok(tile.querySelector(".link-mark"));
  });
});
