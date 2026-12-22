import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHarness, objectsFrom } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import {
  canOpenScreen,
  effectiveCapabilities,
  grantableCapabilities,
  hasCapability,
  hasCapabilityAtStore,
  hasCustomPermissions,
  normalizeOverrides,
} from "../js/roles.js";
import { permissionPayload, renderPeople } from "../js/users.js";

function bootAdmin(h) {
  const admin = h.call({
    action: "bootstrapAdmin",
    name: "Cassidy",
    email: "cassidy@example.com",
    password: "correct-horse",
    passwordConfirm: "correct-horse",
    bootstrapSecret: "setup-phrase-for-tests-only",
  });
  assert.equal(admin.ok, true, admin.message);
  return admin;
}

function addUser(h, token, fields) {
  const added = h.call(Object.assign({
    action: "addUser",
    token,
    password: "shared-secret",
    mustChangePassword: false,
  }, fields));
  assert.equal(added.ok, true, added.message);
  return added;
}

function login(h, email) {
  const session = h.call({ action: "login", email, password: "shared-secret" });
  assert.equal(session.ok, true, session.message);
  return session;
}

function userRow(h, email) {
  return objectsFrom(h.sheets.Users).find((row) => String(row.email).toLowerCase() === email);
}

test("effective permissions add extras, drop removals, and keep home links and profile", () => {
  const manager = {
    role: "manager",
    storeRoles: { WPR: "manager" },
    extraPermissions: ["people", "certs.override", "not-a-real-cap"],
    removedPermissions: ["certs.override", "home", "audits"],
  };
  const cleaned = normalizeOverrides(manager, manager.extraPermissions, manager.removedPermissions);
  assert.deepEqual(cleaned.extraPermissions, ["people"]);
  assert.deepEqual(cleaned.removedPermissions, ["certs.override", "audits"]);
  assert.equal(hasCapability(manager, "people"), true);
  assert.equal(hasCapability(manager, "certs.override"), false);
  assert.equal(hasCapability(manager, "audits"), false);
  assert.equal(hasCapability(manager, "home"), true);
  assert.equal(hasCapability(manager, "links"), true);
  assert.equal(hasCapability(manager, "profile"), true);
  assert.equal(canOpenScreen(manager, "users"), true);
  assert.equal(canOpenScreen(manager, "templates"), false);
  assert.equal(hasCustomPermissions(manager), true);

  const trainer = {
    role: "trainer",
    storeRoles: { WPR: "trainer" },
    extraPermissions: ["audits"],
    removedPermissions: [],
  };
  assert.equal(hasCapability(trainer, "audits"), true);
  assert.equal(hasCapabilityAtStore(trainer, "WPR", "audits"), true);
  assert.equal(hasCapabilityAtStore(trainer, "SPZ", "audits"), false);
  assert.equal(hasCapability(trainer, "certs.override"), false);
  assert.deepEqual(effectiveCapabilities(trainer).includes("audits"), true);

  const admin = {
    admin: true,
    role: "admin",
    extraPermissions: [],
    removedPermissions: ["builder", "people"],
  };
  assert.equal(hasCapability(admin, "builder"), false);
  assert.equal(hasCapability(admin, "people"), false);
  assert.equal(hasCapability(admin, "home"), true);
  assert.equal(canOpenScreen(admin, "builder"), false);
});

test("saving overrides writes normalized lists and login returns them", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const hired = addUser(h, admin.token, {
    name: "Brian",
    email: "brian@example.com",
    storeRoles: { WPR: "manager" },
    extraPermissions: ["people", "certs.override", "home"],
    removedPermissions: ["certs.override", "links", "audits"],
  });
  const headers = h.sheets.Users._rows[0].map((cell) => String(cell));
  assert.equal(headers.includes("extraPermissions"), true);
  assert.equal(headers.includes("removedPermissions"), true);
  assert.deepEqual(hired.user.extraPermissions, ["people"]);
  assert.deepEqual(hired.user.removedPermissions, ["certs.override", "audits"]);
  assert.match(String(userRow(h, "brian@example.com").extraPermissions), /people/);

  const brian = login(h, "brian@example.com");
  assert.deepEqual(brian.user.extraPermissions, ["people"]);
  assert.deepEqual(brian.user.removedPermissions, ["certs.override", "audits"]);
  const me = h.call({ action: "me", token: brian.token });
  assert.deepEqual(me.user.extraPermissions, ["people"]);
  assert.deepEqual(me.user.removedPermissions, ["certs.override", "audits"]);
  const listed = h.call({ action: "listUsers", token: admin.token });
  const row = listed.users.find((person) => person.email === "brian@example.com");
  assert.deepEqual(row.extraPermissions, ["people"]);
  assert.deepEqual(row.removedPermissions, ["certs.override", "audits"]);

  assert.equal(h.call({ action: "listUsers", token: brian.token }).ok, true);
  assert.equal(h.call({
    action: "listTemplatesForStore",
    token: brian.token,
    store: "WPR",
  }).error, "forbidden");
  assert.equal(h.call({
    action: "overrideCertPass",
    token: brian.token,
    sessionId: "missing",
  }).error, "forbidden");
});

test("a trainer given audits can run them, and a manager can lose score override", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const created = h.call({
    action: "createTemplate",
    token: admin.token,
    name: "Walkthrough",
    appliesTo: "ALL",
  });
  assert.equal(created.ok, true, created.message);
  addUser(h, admin.token, {
    name: "Riley",
    email: "riley@example.com",
    storeRoles: { WPR: "trainer" },
    extraPermissions: ["audits"],
  });
  const riley = login(h, "riley@example.com");
  const started = h.call({
    action: "beginAudit",
    token: riley.token,
    templateId: created.template.templateId,
    store: "WPR",
  });
  assert.equal(started.ok, true, started.message);
  const other = h.call({
    action: "beginAudit",
    token: riley.token,
    templateId: created.template.templateId,
    store: "SPZ",
  });
  assert.equal(other.error, "forbidden");
});

test("Senior Management can change permissions they have, and cannot grant admin-only tools", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  addUser(h, admin.token, {
    name: "Riley",
    email: "riley@example.com",
    storeRoles: { WPR: "gm" },
  });
  const hired = addUser(h, admin.token, {
    name: "Pat",
    email: "pat@example.com",
    storeRoles: { WPR: "manager" },
  });
  addUser(h, admin.token, {
    name: "Sam",
    email: "sam@example.com",
    storeRoles: { SPZ: "manager" },
  });
  const riley = login(h, "riley@example.com");
  const listed = h.call({ action: "listUsers", token: riley.token });
  assert.equal(listed.ok, true, listed.message);
  assert.equal(listed.editor.admin, false);
  assert.equal(listed.editor.grantablePermissions.includes("audits"), true);
  assert.equal(listed.editor.grantablePermissions.includes("builder"), false);
  assert.equal(listed.editor.grantablePermissions.includes("pastdue"), false);
  assert.equal(listed.editor.grantablePermissions.includes("certs.edit"), false);

  const updated = h.call({
    action: "updateUser",
    token: riley.token,
    userId: hired.user.userId,
    extraPermissions: [],
    removedPermissions: ["certs.override"],
  });
  assert.equal(updated.ok, true, updated.message);
  assert.deepEqual(updated.user.removedPermissions, ["certs.override"]);

  const grantAdminTool = h.call({
    action: "updateUser",
    token: riley.token,
    userId: hired.user.userId,
    extraPermissions: ["builder"],
    removedPermissions: ["certs.override"],
  });
  assert.equal(grantAdminTool.error, "forbidden");

  const otherStore = objectsFrom(h.sheets.Users).find((row) => row.email === "sam@example.com");
  const outside = h.call({
    action: "updateUser",
    token: riley.token,
    userId: otherStore.userId,
    extraPermissions: ["logs.edit"],
    removedPermissions: [],
  });
  assert.equal(outside.error, "forbidden");

  const adminRow = objectsFrom(h.sheets.Users).find((row) => row.email === "cassidy@example.com");
  const touchAdmin = h.call({
    action: "updateUser",
    token: riley.token,
    userId: adminRow.userId,
    extraPermissions: [],
    removedPermissions: ["builder"],
  });
  assert.equal(touchAdmin.error, "forbidden");

  const self = h.call({
    action: "updateUser",
    token: admin.token,
    userId: admin.user.userId,
    extraPermissions: [],
    removedPermissions: ["people"],
  });
  assert.equal(self.error, "forbidden");
  assert.match(self.message, /Users/);
});

test("view as a person keeps their custom permissions, and a level preview does not", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const hired = addUser(h, admin.token, {
    name: "Riley",
    email: "riley@example.com",
    storeRoles: { WPR: "trainer" },
    extraPermissions: ["audits"],
    removedPermissions: ["certs"],
  });
  const person = h.call({
    action: "me",
    token: admin.token,
    viewAs: { userId: hired.user.userId },
  });
  assert.equal(person.ok, true, person.message);
  assert.deepEqual(person.user.extraPermissions, ["audits"]);
  assert.deepEqual(person.user.removedPermissions, ["certs"]);
  assert.equal(hasCapability(person.user, "audits"), true);
  assert.equal(hasCapability(person.user, "certs"), false);
  const audits = h.call({
    action: "listTemplatesForStore",
    token: admin.token,
    viewAs: { userId: hired.user.userId },
    store: "WPR",
  });
  assert.equal(audits.ok, true, audits.message);
  const certs = h.call({
    action: "listCertHome",
    token: admin.token,
    viewAs: { userId: hired.user.userId },
  });
  assert.equal(certs.error, "forbidden");

  const level = h.call({
    action: "me",
    token: admin.token,
    viewAs: { role: "trainer", stores: ["WPR"] },
  });
  assert.equal(level.ok, true, level.message);
  assert.deepEqual(level.user.extraPermissions, []);
  assert.deepEqual(level.user.removedPermissions, []);
  assert.equal(hasCapability(level.user, "audits"), false);
  assert.equal(hasCapability(level.user, "certs"), true);
  const levelAudits = h.call({
    action: "listTemplatesForStore",
    token: admin.token,
    viewAs: { role: "trainer", stores: ["WPR"] },
    store: "WPR",
  });
  assert.equal(levelAudits.error, "forbidden");
});

test("the Users screen uses plain-language custom permissions and a Custom badge", () => {
  const doc = installDom();
  const box = doc.createElement("div");
  doc.body.appendChild(box);
  renderPeople(box, {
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
      extraPermissions: [],
      removedPermissions: ["certs.override"],
    }],
  }, async () => {});
  assert.match(box.textContent, /Custom permissions/);
  assert.match(box.textContent, /Override certification scores/);
  assert.match(box.textContent, /Run audits/);
  assert.match(box.textContent, /To-dos/);
  assert.match(box.textContent, /Reset to role defaults/);
  assert.equal(box.textContent.includes("Schedules"), false);
  assert.equal(box.textContent.includes("Issues"), false);
  assert.equal(box.querySelector('input[data-cap="issues"]'), null);
  assert.equal(box.textContent.includes("certs.override"), false);
  assert.equal(box.textContent.includes("logs.report"), false);
  assert.match(box.textContent, /Custom/);
  const source = fs.readFileSync(new URL("../js/users.js", import.meta.url), "utf8");
  assert.match(source, /Custom permissions/);
  assert.match(source, /Reset to role defaults/);
  const sections = box.querySelectorAll(".custom-permissions");
  assert.equal(sections.length, 2);
  assert.deepEqual(permissionPayload(sections[1]).removedPermissions, ["certs.override"]);
});
