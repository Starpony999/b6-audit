import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import {
  adminNavItems,
  hasAdminNav,
  markAdminNavCurrent,
  paintProfileAdmin,
} from "../js/admin-nav.js";
import { renderSettings } from "../js/settings.js";
import { canOpenScreen, hasCapability } from "../js/roles.js";
import { hashForRoute, routeFromHash } from "../js/routes.js";

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, value),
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

function labels(user) {
  return adminNavItems(user).map((item) => item.label);
}

function siteNavHtml(html) {
  const match = html.match(/<nav id="siteNav"[\s\S]*?<\/nav>/);
  return match ? match[0] : "";
}

function profileDropHtml(html) {
  const start = html.indexOf('<div class="profile-drop" id="profileDrop"');
  const end = html.indexOf('id="logoutBtn"');
  if (start === -1 || end === -1 || end <= start) return "";
  return html.slice(start, end);
}

function mountProfileAdmin() {
  const document = installDom();
  const menu = document.createElement("div");
  menu.id = "profileMenu";
  menu.hidden = true;
  const drop = document.createElement("div");
  drop.id = "profileDrop";
  drop.hidden = true;
  const admin = document.createElement("div");
  admin.id = "profileAdmin";
  admin.hidden = true;
  const label = document.createElement("p");
  label.className = "profile-admin-label";
  label.textContent = "Admin";
  admin.appendChild(label);
  [
    { id: "users", nav: "users", href: "#/users", text: "Users" },
    { id: "builder", nav: "builder", href: "#/builder", text: "Builder" },
    { id: "reports", nav: "pastdue", href: "#/reports", text: "Reports" },
  ].forEach((item) => {
    const link = document.createElement("a");
    link.className = "menu-item";
    link.setAttribute("href", item.href);
    link.setAttribute("data-nav", item.nav);
    link.setAttribute("data-admin-item", item.id);
    link.hidden = true;
    link.textContent = item.text;
    admin.appendChild(link);
  });
  drop.appendChild(admin);
  menu.appendChild(drop);
  document.body.appendChild(menu);
  const name = document.createElement("strong");
  name.id = "profileName";
  const email = document.createElement("span");
  email.id = "profileEmail";
  const initials = document.createElement("span");
  initials.id = "profileInitials";
  const img = document.createElement("img");
  img.id = "profileAvatarImg";
  const button = document.createElement("button");
  button.id = "profileBtn";
  const viewAs = document.createElement("a");
  viewAs.id = "viewAsMenu";
  viewAs.hidden = true;
  const companies = document.createElement("fieldset");
  companies.id = "profileCompanies";
  companies.hidden = true;
  const choices = document.createElement("div");
  choices.id = "profileCompanyChoices";
  companies.appendChild(choices);
  document.body.append(name, email, initials, img, button, viewAs, companies);
  return document;
}

function visibleProfileItems(document) {
  const section = document.getElementById("profileAdmin");
  if (!section || section.hidden) return [];
  return Array.from(section.querySelectorAll("a[data-admin-item]"))
    .filter((link) => !link.hidden)
    .map((link) => link.textContent);
}

function settingsAdminLabels(root) {
  const card = root.querySelector("#settings-admin");
  if (!card) return [];
  return Array.from(card.querySelectorAll("a[data-admin-item]")).map((link) => link.textContent);
}

function renderFor(user) {
  const root = document.createElement("div");
  document.body.appendChild(root);
  renderSettings(root, {
    user,
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    storage: memory(),
    api() { return Promise.resolve({}); },
  });
  return root;
}

test("top nav no longer has standalone Admin, Users, or Builder buttons", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const nav = siteNavHtml(html);
  assert.ok(nav);
  assert.doesNotMatch(nav, />Users</);
  assert.doesNotMatch(nav, />Builder</);
  assert.doesNotMatch(nav, />Admin</);
  assert.doesNotMatch(nav, /id="adminMenuBtn"/);
  assert.doesNotMatch(html, /id="adminMenuBtn"/);
  assert.doesNotMatch(html, /id="adminMenu"/);
  assert.match(nav, />Audits</);
  assert.doesNotMatch(nav, />Issues</);
  assert.match(nav, />To-Dos</);
});

test("the profile menu holds an Admin section with Users, Builder, and Reports", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const drop = profileDropHtml(html);
  assert.ok(drop);
  assert.doesNotMatch(drop, /id="profileAdmin"/);
  assert.doesNotMatch(drop, />Users</);
  assert.doesNotMatch(drop, />Builder</);
  assert.doesNotMatch(drop, />Reports</);
  assert.match(drop, />Settings</);
  assert.match(drop, /id="viewAsMenu"/);
  assert.match(drop, />Switch company</);
  assert.match(drop, />Change profile picture</);
  assert.match(drop, />Change password</);
  assert.match(drop, />Feedback</);
  assert.match(drop, />Log out</);
});

test("Admin items follow the same screen permissions", () => {
  const admin = person("admin");
  const senior = person("gm");
  const manager = person("manager");
  const trainer = person("trainer");
  const team = person("team");
  const usersOnly = person("trainer", { extraPermissions: ["people"] });
  const reportsOnly = person("manager", { extraPermissions: ["pastdue"] });

  assert.deepEqual(labels(admin), ["Users", "Builder", "Reports"]);
  assert.deepEqual(labels(senior), ["Users"]);
  assert.deepEqual(labels(manager), []);
  assert.deepEqual(labels(trainer), []);
  assert.deepEqual(labels(team), []);
  assert.deepEqual(labels(usersOnly), ["Users"]);
  assert.deepEqual(labels(reportsOnly), ["Reports"]);
  assert.equal(hasAdminNav(admin), true);
  assert.equal(hasAdminNav(senior), true);
  assert.equal(hasAdminNav(manager), false);
  assert.equal(hasAdminNav(team), false);
  assert.equal(hasCapability(senior, "people"), true);
  assert.equal(hasCapability(senior, "builder"), false);
  assert.equal(hasCapability(senior, "pastdue"), false);
  assert.equal(canOpenScreen(senior, "users"), true);
  assert.equal(canOpenScreen(admin, "builder"), true);
  assert.equal(canOpenScreen(admin, "pastdue"), true);
});

test("profile menu Admin links are gated by the signed-in user", () => {
  const document = mountProfileAdmin();
  paintProfileAdmin(person("admin"));
  assert.equal(document.getElementById("profileAdmin").hidden, true);
  assert.deepEqual(visibleProfileItems(document), []);

  paintProfileAdmin(person("gm"));
  assert.equal(document.getElementById("profileAdmin").hidden, true);
  assert.deepEqual(visibleProfileItems(document), []);

  paintProfileAdmin(person("manager"));
  assert.equal(document.getElementById("profileAdmin").hidden, true);
  assert.deepEqual(visibleProfileItems(document), []);

  paintProfileAdmin(person("trainer"));
  assert.equal(document.getElementById("profileAdmin").hidden, true);

  paintProfileAdmin(person("team"));
  assert.equal(document.getElementById("profileAdmin").hidden, true);

  paintProfileAdmin(null);
  assert.equal(document.getElementById("profileAdmin").hidden, true);
});

test("Settings shows the Admin card only for people who can open an Admin tool", () => {
  installDom();
  const adminRoot = renderFor(person("admin"));
  assert.ok(adminRoot.querySelector("#settings-admin"));
  assert.equal(adminRoot.querySelector("#settings-admin h2").textContent, "Admin");
  assert.deepEqual(settingsAdminLabels(adminRoot), ["Users", "Builder", "Reports"]);
  assert.equal(adminRoot.querySelector('#settings-admin a[data-admin-item="users"]').getAttribute("href"), "#/users");
  assert.equal(adminRoot.querySelector('#settings-admin a[data-admin-item="builder"]').getAttribute("href"), "#/builder");
  assert.equal(adminRoot.querySelector('#settings-admin a[data-admin-item="reports"]').getAttribute("href"), "#/reports");

  const seniorRoot = renderFor(person("gm"));
  assert.ok(seniorRoot.querySelector("#settings-admin"));
  assert.deepEqual(settingsAdminLabels(seniorRoot), ["Users"]);

  const managerRoot = renderFor(person("manager"));
  assert.equal(managerRoot.querySelector("#settings-admin"), null);

  const trainerRoot = renderFor(person("trainer"));
  assert.equal(trainerRoot.querySelector("#settings-admin"), null);

  const teamRoot = renderFor(person("team"));
  assert.equal(teamRoot.querySelector("#settings-admin"), null);

  const customRoot = renderFor(person("team", { extraPermissions: ["people"] }));
  assert.deepEqual(settingsAdminLabels(customRoot), ["Users"]);
});

test("View as preview permissions hide or shrink the Admin section", () => {
  const document = mountProfileAdmin();
  paintProfileAdmin(person("team"));
  assert.equal(document.getElementById("profileAdmin").hidden, true);

  paintProfileAdmin(person("manager"));
  assert.equal(document.getElementById("profileAdmin").hidden, true);

  paintProfileAdmin(person("gm"));
  assert.equal(document.getElementById("profileAdmin").hidden, true);
  assert.deepEqual(visibleProfileItems(document), []);

  installDom();
  const previewTeam = renderFor(person("team"));
  assert.equal(previewTeam.querySelector("#settings-admin"), null);
  const previewSenior = renderFor(person("gm"));
  assert.deepEqual(settingsAdminLabels(previewSenior), ["Users"]);
});

test("existing Admin routes still open Users, Builder, Reports, and Settings", () => {
  assert.equal(routeFromHash("#/users").name, "users");
  assert.equal(routeFromHash("#/builder").name, "builder");
  assert.equal(routeFromHash("#/past-due").name, "pastdue");
  assert.equal(routeFromHash("#/reports").name, "pastdue");
  assert.equal(routeFromHash("#/settings").name, "settings");
  assert.equal(hashForRoute({ name: "users" }), "#/users");
  assert.equal(hashForRoute({ name: "builder" }), "#/builder");
  assert.equal(hashForRoute({ name: "pastdue" }), "#/reports");
  assert.equal(hashForRoute({ name: "settings" }), "#/settings");
});

test("Admin links mark the current Users, Builder, or Reports screen", () => {
  const document = mountProfileAdmin();
  paintProfileAdmin(person("admin"));
  markAdminNavCurrent("users");
  const users = document.querySelector('#profileAdmin a[data-admin-item="users"]');
  const builder = document.querySelector('#profileAdmin a[data-admin-item="builder"]');
  assert.equal(users.classList.contains("is-current"), true);
  assert.equal(users.getAttribute("aria-current"), "page");
  assert.equal(builder.classList.contains("is-current"), false);

  markAdminNavCurrent("builder-detail");
  assert.equal(builder.classList.contains("is-current"), true);
  assert.equal(users.classList.contains("is-current"), false);

  markAdminNavCurrent("pastdue");
  const reports = document.querySelector('#profileAdmin a[data-admin-item="reports"]');
  assert.equal(reports.classList.contains("is-current"), true);
});

test("signed-out paint hides the Admin section", () => {
  const document = mountProfileAdmin();
  paintProfileAdmin(person("admin"));
  paintProfileAdmin(null);
  assert.equal(document.getElementById("profileAdmin").hidden, true);
  assert.deepEqual(visibleProfileItems(document), []);
});
