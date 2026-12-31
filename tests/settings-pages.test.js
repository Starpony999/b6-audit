import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import {
  canOpenSettingsSubpage,
  paintSettingsChrome,
  renderSettings,
  settingsSubpagesFor,
} from "../js/settings.js";
import { hashForRoute, routeFromHash } from "../js/routes.js";
import { STORE_LEVELS } from "../js/roles.js";

installDom();

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  };
}

function person(role, extras) {
  const user = Object.assign({
    role,
    name: role + " Person",
    email: role + "@example.com",
  }, extras || {});
  if (role === "admin") user.admin = true;
  else if (!user.storeRoles) user.storeRoles = { WPR: role };
  return user;
}

function ctxFor(user, extras) {
  return Object.assign({
    user,
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    storage: memory(),
    api() { return Promise.resolve({ stores: [] }); },
    storeIpad: { api() { return Promise.resolve({ devices: [] }); } },
    canViewAs: !!(user && (user.admin === true || user.role === "admin")),
    levels: STORE_LEVELS,
    storeChoices: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    people: [],
  }, extras || {});
}

function mount(user, extras) {
  const root = document.createElement("div");
  document.body.appendChild(root);
  renderSettings(root, ctxFor(user, extras));
  return root;
}

function cardIds(root) {
  return Array.from(root.children).map((node) => node.id || node.className);
}

function pageIds(root) {
  return Array.from(root.querySelectorAll("[data-settings-page]")).map((node) => node.getAttribute("data-settings-page"));
}

test("settings subpage hashes parse and round-trip", () => {
  [
    ["view-as", "#/settings/view-as"],
    ["store-requests", "#/settings/store-requests"],
    ["daily-recap", "#/settings/daily-recap"],
    ["store-ipads", "#/settings/store-ipads"],
    ["handbook", "#/settings/handbook"],
  ].forEach(([section, hash]) => {
    assert.equal(hashForRoute({ name: "settings", section }), hash);
    assert.equal(routeFromHash(hash).name, "settings");
    assert.equal(routeFromHash(hash).section, section);
  });
  assert.equal(routeFromHash("#/settings?section=view-as").section, "view-as");
  assert.equal(hashForRoute(routeFromHash("#/settings?section=password")), "#/settings?section=password");
  assert.equal(hashForRoute(routeFromHash("#/settings?section=mobile")), "#/settings?section=mobile");
});

test("the main Settings page is Admin, profile picture, mobile number, password, then Switch company", () => {
  const both = [
    { code: "WPR", label: "Pizza Ranch Wentzville" },
    { code: "WZ", label: "Ziggi's Wentzville" },
  ];
  const root = mount(person("admin"), { stores: both, canViewAs: true });
  assert.deepEqual(cardIds(root), [
    "settings-admin",
    "settings-photo",
    "settings-mobile",
    "settings-password",
    "settings-company",
    "secondary settings-logout",
  ]);
  assert.equal(root.querySelector("#settings-admin h2").textContent, "Admin");
  assert.ok(root.querySelector("#settings-admin #settings-news"));
  assert.equal(root.querySelector("#settings-news h3").textContent, "News");
  assert.deepEqual(pageIds(root), ["view-as", "store-requests", "daily-recap", "store-ipads", "handbook"]);
  assert.equal(root.querySelector("#settings-feedback"), null);
  assert.equal(root.querySelector("#settings-layout"), null);
  assert.equal(root.querySelector("#settings-view-as"), null);
  assert.equal(root.querySelector("#settings-store-requests"), null);
  assert.equal(root.querySelector("#settings-recap-closing"), null);
  assert.equal(root.querySelector("#settings-store-ipad"), null);
  assert.equal(root.querySelector("#settings-handbook"), null);
});

test("Switch company stays hidden unless the account covers both brands", () => {
  const oneBrand = mount(person("team"), {
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    canViewAs: false,
  });
  assert.equal(oneBrand.querySelector("#settings-company"), null);
  const both = mount(person("team"), {
    stores: [
      { code: "WPR", label: "Pizza Ranch Wentzville" },
      { code: "WZ", label: "Ziggi's Wentzville" },
    ],
    canViewAs: false,
  });
  const ids = cardIds(both);
  assert.equal(ids[ids.length - 2], "settings-company");
  assert.equal(both.querySelector("#settings-company h2").textContent, "Switch company");
});

test("Admin heading and subpage rows follow each role", () => {
  const admin = mount(person("admin"), { canViewAs: true });
  assert.ok(admin.querySelector("#settings-admin"));
  assert.deepEqual(pageIds(admin), ["view-as", "store-requests", "daily-recap", "store-ipads", "handbook"]);
  assert.ok(admin.querySelector("#settings-news"));

  const seniorRanch = mount(person("gm", { storeRoles: { WPR: "gm" } }), { canViewAs: false });
  assert.ok(seniorRanch.querySelector("#settings-admin"));
  assert.deepEqual(pageIds(seniorRanch), ["store-requests", "store-ipads"]);
  assert.equal(seniorRanch.querySelector("#settings-news"), null);

  const seniorZig = mount(person("gm", { storeRoles: { WZ: "gm" } }), {
    canViewAs: false,
    stores: [{ code: "WZ", label: "Ziggi's Wentzville" }],
  });
  assert.deepEqual(pageIds(seniorZig), ["store-ipads"]);

  const mixed = mount(person("manager", { storeRoles: { WPR: "manager", CPR: "gm" } }), { canViewAs: false });
  assert.deepEqual(pageIds(mixed), ["store-requests", "store-ipads"]);

  const manager = mount(person("manager"), { canViewAs: false });
  assert.equal(manager.querySelector("#settings-admin"), null);
  assert.deepEqual(pageIds(manager), []);

  const trainer = mount(person("trainer"), { canViewAs: false });
  assert.equal(trainer.querySelector("#settings-admin"), null);

  const team = mount(person("team"), { canViewAs: false });
  assert.equal(team.querySelector("#settings-admin"), null);
  assert.deepEqual(cardIds(team), [
    "settings-photo",
    "settings-mobile",
    "settings-password",
    "secondary settings-logout",
  ]);
});

test("View as hides admin write pages and keeps Store requests read-only for a Pizza Ranch GM", () => {
  const viewingTeam = mount(person("team"), { canViewAs: false, viewingAs: { mode: "user", userId: "brian-1" } });
  assert.equal(viewingTeam.querySelector("#settings-admin"), null);
  assert.equal(viewingTeam.querySelector("#settings-news"), null);

  const viewingGm = mount(person("gm", { storeRoles: { CPR: "gm" } }), {
    canViewAs: false,
    viewingAs: { mode: "role", role: "gm", stores: ["CPR"] },
  });
  assert.deepEqual(pageIds(viewingGm), ["store-requests"]);

  const requests = mount(person("gm", { storeRoles: { WPR: "gm" } }), {
    canViewAs: false,
    viewingAs: { mode: "user", userId: "sam-1" },
    section: "store-requests",
  });
  assert.ok(requests.querySelector("#settings-store-requests"));
  const save = Array.from(requests.querySelectorAll("button")).find((node) => node.textContent === "Save store requests");
  assert.equal(save.disabled, true);
});

test("a subpage the current user cannot use shows a polite no-access message", () => {
  const team = mount(person("team"), { canViewAs: false, section: "handbook" });
  assert.ok(team.querySelector("#settings-no-access"));
  assert.match(team.querySelector("#settings-no-access").textContent, /don't have access/);
  assert.equal(team.querySelector("#settings-handbook"), null);

  const managerRequests = mount(person("manager"), { canViewAs: false, section: "store-requests" });
  assert.ok(managerRequests.querySelector("#settings-no-access"));

  const adminViewAs = mount(person("admin"), { canViewAs: true, section: "view-as" });
  assert.ok(adminViewAs.querySelector("#settings-view-as"));
  assert.equal(adminViewAs.querySelector("#settings-no-access"), null);

  const hiddenViewAs = mount(person("admin"), { canViewAs: false, viewingAs: {}, section: "view-as" });
  assert.ok(hiddenViewAs.querySelector("#settings-no-access"));
});

test("signed-out Settings asks the person to sign in", () => {
  const root = document.createElement("div");
  document.body.appendChild(root);
  renderSettings(root, { user: null });
  assert.match(root.textContent, /Sign in to change your settings/);
  assert.equal(root.querySelector("#settings-admin"), null);
});

test("subpage chrome uses a Settings back button and the page title", () => {
  const back = document.createElement("a");
  back.id = "settingsBack";
  const title = document.createElement("h1");
  title.id = "settingsTitle";
  document.body.append(back, title);
  paintSettingsChrome({ name: "settings", section: "handbook" }, document);
  assert.equal(back.getAttribute("href"), "#/settings");
  assert.equal(back.textContent, "← Settings");
  assert.equal(title.textContent, "Employee Handbook");
  paintSettingsChrome({ name: "settings", section: "" }, document);
  assert.equal(back.getAttribute("href"), "#/home");
  assert.equal(back.textContent, "← Home");
  assert.equal(title.textContent, "Settings");
});

test("canOpenSettingsSubpage matches the cards Settings used to show", () => {
  const admin = person("admin");
  const gm = person("gm", { storeRoles: { WZ: "gm" } });
  const ranchGm = person("gm", { storeRoles: { CPR: "gm" } });
  assert.equal(canOpenSettingsSubpage(admin, ctxFor(admin, { canViewAs: true }), "view-as"), true);
  assert.equal(canOpenSettingsSubpage(gm, ctxFor(gm, { canViewAs: false }), "store-ipads"), true);
  assert.equal(canOpenSettingsSubpage(gm, ctxFor(gm, { canViewAs: false }), "store-requests"), false);
  assert.equal(canOpenSettingsSubpage(ranchGm, ctxFor(ranchGm, { canViewAs: false }), "store-requests"), true);
  assert.equal(canOpenSettingsSubpage(person("manager"), ctxFor(person("manager"), { canViewAs: false }), "store-ipads"), false);
  assert.deepEqual(settingsSubpagesFor(admin, ctxFor(admin, { canViewAs: true })).map((page) => page.id), [
    "view-as", "store-requests", "daily-recap", "store-ipads", "handbook",
  ]);
});

test("handbook empty-state links open the handbook Settings page", () => {
  const handbook = fs.readFileSync(new URL("../js/handbook.js", import.meta.url), "utf8");
  assert.match(handbook, /#\/settings\/handbook/);
  assert.match(handbook, /Open Settings, Employee Handbook to add one/);
  ["index.html", "pr/index.html", "ziggis/index.html"].forEach((rel) => {
    const html = fs.readFileSync(new URL("../" + rel, import.meta.url), "utf8");
    assert.match(html, /id="settingsBack"/);
    assert.match(html, /id="settingsTitle"/);
    assert.match(html, /href="#\/settings\/view-as"/);
  });
});
