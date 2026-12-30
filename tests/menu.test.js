import test from "node:test";
import assert from "node:assert/strict";
import { canSeeRanchNet, groupedMenu, menuItemVisible } from "../js/menu.js";
import { canSeeFunZone } from "../js/menu.js";
import { installDom } from "./dom-harness.js";
import { paintDrawerMenu } from "../js/header-chrome.js";
import { setMenuIndicator } from "../js/indicators.js";
import { renderFunZonePage } from "../js/funzone.js";
import { forcedSessionRoute, hashForRoute, routeFromHash } from "../js/routes.js";

function person(role, store, extra) {
  const user = Object.assign({
    role,
    name: role + " Person",
    email: role + "@example.com",
    store,
  }, extra || {});
  if (role === "admin") user.admin = true;
  else if (!user.storeRoles) user.storeRoles = { [store]: role === "gm" ? "gm" : role };
  return user;
}

function labels(rows) {
  const out = [];
  rows.forEach((row) => {
    if (row.type === "item") out.push(row.item.label);
    else out.push(row.label + ": " + row.items.map((item) => item.label).join(", "));
  });
  return out;
}

test("a group appears only when two or more of its items are visible", () => {
  const team = person("team", "WPR");
  const rows = groupedMenu({ user: team, stores: [{ code: "WPR" }] });
  const daily = rows.find((row) => row.type === "group" && row.groupId === "daily-ops");
  assert.equal(daily, undefined);
  assert.equal(rows.some((row) => row.type === "item" && row.item.id === "funzone"), true);
  const manager = person("manager", "WPR");
  manager.handbook = { ranch: { ready: true }, ziggis: { ready: false } };
  const managerRows = groupedMenu({ user: manager, stores: [{ code: "WPR" }], handbook: manager.handbook });
  const ops = managerRows.find((row) => row.type === "group" && row.groupId === "daily-ops");
  assert.ok(ops);
  assert.ok(ops.items.length >= 2);
  assert.equal(ops.items.some((item) => item.label === "FunZone Inventory"), true);
});

test("RanchNet is only for a Pizza Ranch manager or an admin", () => {
  const ranchManager = person("manager", "WPR");
  const ranchTeam = person("team", "WPR");
  const mixed = person("team", "WPR", { storeRoles: { WPR: "team", WZ: "manager" } });
  const admin = person("admin", "ALL");
  assert.equal(canSeeRanchNet(ranchManager, [{ code: "WPR" }]), true);
  assert.equal(canSeeRanchNet(ranchTeam, [{ code: "WPR" }]), false);
  assert.equal(canSeeRanchNet(mixed, [{ code: "WPR" }, { code: "WZ" }]), false);
  assert.equal(canSeeRanchNet(admin, [{ code: "WPR" }]), true);
  assert.equal(canSeeRanchNet(admin, [{ code: "WZ" }]), false);
  assert.equal(menuItemVisible("ranchNet", { user: ranchTeam, stores: [{ code: "WPR" }] }), false);
});

test("old Links addresses and new in-app routes resolve", () => {
  assert.equal(routeFromHash("#/links").name, "links");
  assert.equal(hashForRoute({ name: "social" }), "#/social");
  assert.equal(hashForRoute({ name: "funzone" }), "#/funzone");
  assert.equal(hashForRoute({ name: "handbook" }), "#/handbook");
  assert.deepEqual(forcedSessionRoute(null, { name: "social" }), { name: "login", remember: true });
});

test("FunZone opens in an in-app frame for Pizza Ranch and stays closed for Ziggi's", () => {
  installDom();
  const root = document.createElement("div");
  renderFunZonePage(root, { user: person("team", "WPR"), stores: [{ code: "WPR" }] });
  const frame = root.querySelector("iframe");
  assert.ok(frame);
  assert.equal(frame.src, "https://starpony999.github.io/funzone-inventory/");
  assert.match(frame.getAttribute("allow"), /camera/);
  assert.match(root.textContent, /Open in new tab/);
  const blocked = document.createElement("div");
  renderFunZonePage(blocked, { user: person("manager", "SPZ"), stores: [{ code: "SPZ" }] });
  assert.equal(blocked.querySelector("iframe"), null);
  assert.equal(canSeeFunZone(person("manager", "SPZ"), [{ code: "SPZ" }]), false);
});

test("a Daily Recap mark shows on the item, its group, and the menu button", () => {
  const document = installDom();
  const toggle = document.createElement("button");
  toggle.id = "navToggle";
  const drawer = document.createElement("aside");
  drawer.id = "navDrawer";
  const body = document.createElement("div");
  body.className = "nav-drawer-body";
  const nav = document.createElement("nav");
  nav.id = "navDrawerNav";
  body.appendChild(nav);
  drawer.appendChild(body);
  document.body.append(toggle, drawer);
  const manager = person("manager", "WZ");
  paintDrawerMenu({ user: manager, stores: [{ code: "WZ" }] });
  setMenuIndicator(document, "daily-recap", true, "Needs review");
  const item = document.querySelector('#navDrawerNav a[data-nav="daily-recap"]');
  assert.ok(item);
  assert.equal(item.getAttribute("data-menu-indicator"), "1");
  const group = document.querySelector('#navDrawerNav [data-group="daily-ops"]');
  assert.ok(group);
  assert.equal(group.getAttribute("data-menu-indicator"), "1");
  assert.equal(toggle.getAttribute("data-menu-indicator"), "1");
  const items = group.querySelector(".nav-drawer-group-items");
  items.hidden = true;
  drawer.hidden = true;
  setMenuIndicator(document, "daily-recap", true, "Needs review");
  assert.equal(group.getAttribute("data-menu-indicator"), "1");
  assert.equal(toggle.getAttribute("data-menu-indicator"), "1");
  item.hidden = true;
  setMenuIndicator(document, "daily-recap", true, "Needs review");
  assert.equal(toggle.getAttribute("data-menu-indicator"), null);
});

test("group headers do not use a link, so tapping them can keep the drawer open", () => {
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
  paintDrawerMenu({ user: person("admin", "ALL"), stores: [{ code: "WPR" }, { code: "WZ" }] });
  const toggle = document.querySelector("[data-group-toggle]");
  assert.ok(toggle);
  assert.equal(toggle.tagName, "BUTTON");
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
});
