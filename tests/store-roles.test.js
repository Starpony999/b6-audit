import test from "node:test";
import assert from "node:assert/strict";
import { createHarness, objectsFrom } from "./gas-harness.js";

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

function addLegacy(h, token, fields) {
  const added = h.call(Object.assign({
    action: "addUser",
    token,
    password: "shared-secret",
    mustChangePassword: false,
  }, fields));
  assert.equal(added.ok, true, added.message);
  return added;
}

function userRow(h, email) {
  return objectsFrom(h.sheets.Users).find((row) => String(row.email).toLowerCase() === email);
}

function setUserCell(h, email, header, value) {
  const rows = h.sheets.Users._rows;
  const headers = rows[0].map((cell) => String(cell));
  const emailCol = headers.indexOf("email");
  const col = headers.indexOf(header);
  assert.ok(col >= 0, header);
  rows.forEach((row) => {
    if (String(row[emailCol]).toLowerCase() === email) row[col] = value;
  });
}

function checklist(h, token) {
  const created = h.call({
    action: "createTemplate",
    token,
    name: "Walkthrough",
    appliesTo: "ALL",
  });
  assert.equal(created.ok, true, created.message);
  const question = h.call({
    action: "addBuilderQuestion",
    token,
    templateId: created.template.templateId,
    section: "Lobby",
    text: "Mats down?",
    points: 1,
    type: "yesno",
  });
  assert.equal(question.ok, true, question.message);
  return created.template.templateId;
}

test("a blank store_roles cell keeps the older role and store", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  addLegacy(h, admin.token, {
    name: "Brian",
    email: "brian@example.com",
    role: "manager",
    store: "RANCH",
  });
  const before = userRow(h, "brian@example.com");
  assert.equal(before.role, "manager");
  assert.equal(before.store, "RANCH");
  assert.equal(String(before.store_roles || ""), "");

  const login = h.call({ action: "login", email: "brian@example.com", password: "shared-secret" });
  assert.equal(login.ok, true, login.message);
  assert.equal(login.user.admin, false);
  assert.deepEqual(login.user.storeRoles, { WPR: "manager", CPR: "manager" });
  assert.deepEqual(login.stores.map((store) => store.code), ["WPR", "CPR"]);
  assert.equal(login.stores[0].role, "manager");
  assert.equal(String(userRow(h, "brian@example.com").store_roles || ""), "");

  const templateId = checklist(h, admin.token);
  const ranch = h.call({ action: "beginAudit", token: login.token, templateId, store: "CPR" });
  assert.equal(ranch.ok, true, ranch.message);
  const zig = h.call({ action: "beginAudit", token: login.token, templateId, store: "WZ" });
  assert.equal(zig.error, "forbidden");
  const users = h.call({ action: "listUsers", token: login.token });
  assert.equal(users.error, "forbidden");
  const cert = h.call({
    action: "startCertSession",
    token: login.token,
    employeeFirst: "Pat",
    employeeLast: "Lee",
    store: "WZ",
    certId: "missing",
  });
  assert.equal(cert.error, "forbidden");
});

test("store_roles replaces a broader store column and an admin still opens every store", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  addLegacy(h, admin.token, {
    name: "Riley",
    email: "riley@example.com",
    role: "manager",
    store: "ALL",
  });
  setUserCell(h, "riley@example.com", "store_roles", JSON.stringify({ WPR: "gm", CPR: "manager" }));
  assert.equal(userRow(h, "riley@example.com").store, "ALL");

  const login = h.call({ action: "login", email: "riley@example.com", password: "shared-secret" });
  assert.equal(login.ok, true, login.message);
  assert.deepEqual(login.user.storeRoles, { WPR: "gm", CPR: "manager" });
  assert.deepEqual(login.stores.map((store) => store.role), ["gm", "manager"]);

  const templateId = checklist(h, admin.token);
  assert.equal(h.call({ action: "beginAudit", token: login.token, templateId, store: "WPR" }).ok, true);
  assert.equal(h.call({ action: "beginAudit", token: login.token, templateId, store: "CPR" }).ok, true);
  assert.equal(h.call({ action: "beginAudit", token: login.token, templateId, store: "SPZ" }).error, "forbidden");
  assert.equal(h.call({ action: "getBuilderHome", token: login.token }).error, "forbidden");
  assert.equal(h.call({ action: "getPastDueReport", token: login.token }).error, "forbidden");

  const schedule = h.call({
    action: "saveSchedule",
    token: login.token,
    kind: "task",
    title: "Wentzville list",
    stores: "WPR",
    frequency: "daily",
  });
  assert.equal(schedule.ok, true, schedule.message);
  const outside = h.call({
    action: "saveSchedule",
    token: login.token,
    kind: "task",
    title: "Coffee list",
    stores: ["WPR", "SPZ"],
    frequency: "daily",
  });
  assert.equal(outside.error, "forbidden");

  const issue = h.call({
    action: "createIssue",
    token: login.token,
    store: "WZ",
    title: "No",
    category: "Safety",
    urgency: "Low",
  });
  assert.equal(issue.error, "forbidden");
  const reported = h.call({
    action: "createIssue",
    token: login.token,
    store: "CPR",
    title: "Door",
    category: "Safety",
    urgency: "Low",
  });
  assert.equal(reported.ok, true, reported.message);

  const people = h.call({ action: "listEligibleAssignees", token: admin.token, auditId: h.call({
    action: "beginAudit", token: admin.token, templateId, store: "SPZ",
  }).auditId });
  assert.equal(people.users.some((person) => person.email === "riley@example.com"), false);

  const promoted = h.call({
    action: "updateUser",
    token: admin.token,
    userId: userRow(h, "riley@example.com").userId,
    admin: true,
    storeRoles: { WPR: "gm" },
  });
  assert.equal(promoted.ok, true, promoted.message);
  assert.equal(promoted.user.admin, true);
  assert.equal(promoted.user.role, "admin");
  assert.deepEqual(promoted.user.storeRoles, {});
  assert.equal(String(userRow(h, "riley@example.com").store_roles || ""), "");
  assert.equal(userRow(h, "riley@example.com").store, "ALL");
  const asAdmin = h.call({ action: "login", email: "riley@example.com", password: "shared-secret" });
  assert.deepEqual(asAdmin.user.storeRoles, {});
  assert.deepEqual(asAdmin.stores.map((store) => store.code), ["WPR", "CPR", "WZ", "SPZ"]);
  assert.equal(h.call({ action: "getBuilderHome", token: asAdmin.token }).ok, true);
  assert.equal(h.call({ action: "beginAudit", token: asAdmin.token, templateId, store: "SPZ" }).ok, true);
  const onlyAdmin = h.call({
    action: "updateUser",
    token: asAdmin.token,
    userId: userRow(h, "cassidy@example.com").userId,
    admin: false,
    storeRoles: { WPR: "manager" },
  });
  assert.equal(onlyAdmin.ok, true, onlyAdmin.message);
  const last = h.call({
    action: "updateUser",
    token: asAdmin.token,
    userId: userRow(h, "riley@example.com").userId,
    admin: false,
    storeRoles: { CPR: "manager" },
  });
  assert.equal(last.error, "forbidden");
});

test("Senior Management can set levels only at stores where that level is stored as gm", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const created = h.call({
    action: "addUser",
    token: admin.token,
    name: "Riley",
    email: "riley@example.com",
    password: "shared-secret",
    mustChangePassword: false,
    admin: false,
    storeRoles: { WPR: "gm", CPR: "manager" },
  });
  assert.equal(created.ok, true, created.message);
  assert.equal(created.user.role, "gm");
  assert.deepEqual(created.user.storeRoles, { WPR: "gm", CPR: "manager" });
  assert.match(String(userRow(h, "riley@example.com").store_roles), /"WPR":"gm"/);
  assert.match(String(userRow(h, "riley@example.com").store), /WPR|CPR|RANCH/);

  addLegacy(h, admin.token, {
    name: "Sam",
    email: "sam@example.com",
    role: "manager",
    store: "ALL",
  });
  const riley = h.call({ action: "login", email: "riley@example.com", password: "shared-secret" });
  const listed = h.call({ action: "listUsers", token: riley.token });
  assert.equal(listed.ok, true, listed.message);
  assert.equal(listed.editor.admin, false);
  assert.equal(listed.editor.stores.find((store) => store.code === "WPR").canEdit, true);
  assert.equal(listed.editor.stores.find((store) => store.code === "CPR").canEdit, false);
  const sam = listed.users.find((person) => person.email === "sam@example.com");
  assert.equal(sam.storeRoles.SPZ, "manager");

  const changed = h.call({
    action: "updateUser",
    token: riley.token,
    userId: sam.userId,
    storeRoles: { WPR: "gm" },
  });
  assert.equal(changed.ok, true, changed.message);
  assert.equal(changed.user.storeRoles.WPR, "gm");
  assert.equal(changed.user.storeRoles.CPR, "manager");
  assert.equal(changed.user.storeRoles.SPZ, "manager");
  assert.equal(changed.user.admin, false);

  const blocked = h.call({
    action: "updateUser",
    token: riley.token,
    userId: sam.userId,
    storeRoles: { WPR: "manager", SPZ: "gm" },
  });
  assert.equal(blocked.error, "forbidden");
  const makeAdmin = h.call({
    action: "updateUser",
    token: riley.token,
    userId: sam.userId,
    admin: true,
  });
  assert.equal(makeAdmin.error, "forbidden");
  const touchAdmin = h.call({
    action: "resetUserPassword",
    token: riley.token,
    userId: userRow(h, "cassidy@example.com").userId,
  });
  assert.equal(touchAdmin.error, "forbidden");

  const hired = h.call({
    action: "addUser",
    token: riley.token,
    name: "Avery",
    email: "avery@example.com",
    password: "avery-secret",
    mustChangePassword: false,
    storeRoles: { WPR: "manager", CPR: "gm" },
  });
  assert.equal(hired.error, "forbidden");
  assert.match(hired.message, /Senior Management/);
  assert.doesNotMatch(hired.message, /\bGM\b/);
  const hiredOk = h.call({
    action: "addUser",
    token: riley.token,
    name: "Avery",
    email: "avery@example.com",
    password: "avery-secret",
    mustChangePassword: false,
    storeRoles: { WPR: "manager" },
  });
  assert.equal(hiredOk.ok, true, hiredOk.message);
  assert.deepEqual(hiredOk.user.storeRoles, { WPR: "manager" });
  const avery = h.call({ action: "login", email: "avery@example.com", password: "avery-secret" });
  const denied = h.call({ action: "listUsers", token: avery.token });
  assert.equal(denied.error, "forbidden");
  assert.match(denied.message, /Senior Management/);
  assert.doesNotMatch(denied.message, /\bGM\b/);
});

test("a bad level says Senior Management and a saved gm code stays gm", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const bad = h.call({
    action: "addUser",
    token: admin.token,
    name: "Pat",
    email: "pat@example.com",
    password: "shared-secret",
    storeRoles: { WPR: "boss" },
  });
  assert.equal(bad.error, "bad-role");
  assert.match(bad.message, /Senior Management/);
  assert.doesNotMatch(bad.message, /\bGM\b/);

  const created = h.call({
    action: "addUser",
    token: admin.token,
    name: "Pat",
    email: "pat@example.com",
    password: "shared-secret",
    storeRoles: { WPR: "gm" },
  });
  assert.equal(created.ok, true, created.message);
  assert.equal(created.user.role, "gm");
  assert.equal(created.user.storeRoles.WPR, "gm");
  assert.equal(userRow(h, "pat@example.com").role, "gm");
  assert.match(String(userRow(h, "pat@example.com").store_roles), /"WPR":"gm"/);
});
