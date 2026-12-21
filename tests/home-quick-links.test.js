import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { paintHome } from "../js/home.js";
import { HOME_LAYOUTS, buildHomeModel } from "../js/home-layout.js";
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

function labels(root) {
  return root.querySelectorAll(".home-app-label").map((node) => node.textContent);
}

const RANCH = [{ code: "WPR", label: "Pizza Ranch Wentzville" }];
const ZIGGIS = [{ code: "SPZ", label: "Ziggi's Coffee St. Peters" }];
const APPS = ["Payroll/HR", "7shifts", "WhatsApp", "PRU"];

test("signed-in home shows square app buttons for every layout and role", () => {
  installDom();
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  assert.match(css, /\.home-apps\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /a\.home-app\s*\{[^}]*aspect-ratio:\s*1\s*\/\s*1/);
  assert.match(css, /@media \(min-width:\s*700px\)\s*\{[^}]*\.home-apps\s*\{[^}]*grid-template-columns:\s*repeat\(4,/);

  ["team", "trainer", "manager", "gm", "admin"].forEach((role) => {
    HOME_LAYOUTS.forEach((layout) => {
      const root = paint(person(role, "WPR"), RANCH, layout.id);
      assert.deepEqual(labels(root), APPS, role + " " + layout.id);
      assert.equal(root.textContent.includes("IPS"), false, role + " " + layout.id);
      const links = root.querySelectorAll("a.home-app");
      assert.equal(links.length, 4);
      links.forEach((link) => {
        assert.equal(link.className, "home-app");
        assert.equal(link.getAttribute("target"), "_blank");
        assert.equal(link.getAttribute("rel"), "noopener");
        assert.equal(link.getAttribute("data-nav"), null);
        assert.equal(isAppNavClick(link), false);
        assert.ok(link.querySelector(".link-mark"));
      });
    });
  });
});

test("Payroll/HR, 7shifts, and WhatsApp show for Ziggi's, and PRU stays on Pizza Ranch and admin", () => {
  installDom();
  const ziggis = paint(person("manager", "SPZ"), ZIGGIS, "launcher");
  assert.deepEqual(labels(ziggis), ["Payroll/HR", "7shifts", "WhatsApp"]);
  assert.equal(ziggis.textContent.includes("IPS"), false);

  const preview = {
    userId: "view-as-role",
    role: "team",
    name: "Team Member",
    email: "preview@example.com",
    store: "WZ",
    storeRoles: { WZ: "team" },
  };
  const viewed = paint(preview, [{ code: "WZ", label: "Ziggi's Coffee Wentzville" }], "feed");
  assert.deepEqual(labels(viewed), ["Payroll/HR", "7shifts", "WhatsApp"]);
  assert.equal(viewed.querySelector("a.home-app").getAttribute("data-nav"), null);
  assert.equal(isAppNavClick(viewed.querySelector("a.home-app")), false);

  const admin = paint(person("admin", "SPZ"), ZIGGIS, "scorecard");
  assert.deepEqual(labels(admin), APPS);
  const payroll = admin.querySelectorAll("a.home-app").find((link) => link.querySelector(".home-app-label").textContent === "Payroll/HR");
  assert.equal(payroll.getAttribute("href"), PAYROLL_HREF.default);
  const seven = admin.querySelectorAll("a.home-app").find((link) => link.querySelector(".home-app-label").textContent === "7shifts");
  const img = seven.querySelector("img");
  assert.equal(img.src, faviconSrc("https://app.7shifts.com/"));
  assert.equal(img.getAttribute("referrerpolicy"), "no-referrer");
  assert.equal(seven.querySelector(".link-fallback").textContent, "7");
  const pru = admin.querySelectorAll("a.home-app").find((link) => link.querySelector(".home-app-label").textContent === "PRU");
  assert.equal(pru.getAttribute("href"), "https://pizzaranch.discoverlink.com");
});

test("Home Payroll/HR uses the viewed person's brand login and HR badge", () => {
  installDom();
  function payrollButton(root) {
    return root.querySelectorAll("a.home-app").find((link) => link.querySelector(".home-app-label").textContent === "Payroll/HR");
  }
  function assertHr(link, brand) {
    const mark = link.querySelector(".link-mark");
    const badge = HR_BADGE[brand];
    assert.match(mark.innerHTML, />HR</);
    assert.equal(mark.innerHTML.includes('fill="' + badge.fill + '"'), true);
    assert.equal(mark.innerHTML.includes('fill="' + badge.text + '"'), true);
    assert.equal(link.querySelector("img"), null);
  }

  const ziggis = paint(person("manager", "SPZ"), ZIGGIS, "today");
  const ziggisPayroll = payrollButton(ziggis);
  assert.equal(ziggisPayroll.getAttribute("href"), PAYROLL_HREF.ziggis);
  assertHr(ziggisPayroll, "ziggis");

  const ranch = paint(person("manager", "WPR"), RANCH, "launcher");
  const ranchPayroll = payrollButton(ranch);
  assert.equal(ranchPayroll.getAttribute("href"), PAYROLL_HREF.default);
  assertHr(ranchPayroll, "pizza-ranch");

  const admin = paint(person("admin", "WPR"), RANCH, "feed");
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
  const viewedZiggis = paint(previewZiggis, [{ code: "WZ", label: "Ziggi's Coffee Wentzville" }], "scorecard");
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
  const viewedRanch = paint(previewRanch, [{ code: "CPR", label: "Pizza Ranch Cottleville" }], "today");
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
  assert.equal(home.includes("home-app"), false);
  assert.equal(home.includes("Payroll/HR"), false);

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
  assert.equal(root.textContent.includes("IPS"), false);
});
