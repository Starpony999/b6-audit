import test from "node:test";
import assert from "node:assert/strict";
import { createHarness, objectsFrom } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import { api, requestBody, sendKeepalive, setToken } from "../js/api.js";
import { buildHomeModel } from "../js/home-layout.js";
import { STORE_LEVELS, canOpenScreen, roleLabel } from "../js/roles.js";
import { forcedSessionRoute } from "../js/routes.js";
import { renderSettings } from "../js/settings.js";
import {
  VIEW_AS_BLOCKED_MESSAGE,
  VIEW_AS_READ_ACTIONS,
  bannerText,
  clearViewAs,
  filterViewAsPeople,
  personGlance,
  readViewAs,
  shouldForceLoginSteps,
  viewAsBlocks,
  viewAsPayload,
  writeViewAs,
} from "../js/view-as.js";

installDom();

const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAA==";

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

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

test("the page and the script agree on preview reads, the blocked note, and level labels", () => {
  const h = createHarness();
  assert.equal(JSON.stringify(h.context.viewAsReadActions_()), JSON.stringify(VIEW_AS_READ_ACTIONS));
  assert.equal(h.context.viewAsReadOnlyMessage_(), VIEW_AS_BLOCKED_MESSAGE);
  const labels = h.context.storeLevelLabels_();
  Object.keys(labels).forEach((level) => {
    assert.equal(roleLabel(level), labels[level], level);
  });
  assert.equal(labels.gm, "Senior Management");
  assert.equal(STORE_LEVELS.find((level) => level.id === "gm").label, "Senior Management");
});

test("the preview stays in this tab's session and never follows a different sign-in", () => {
  const storage = memory();
  assert.equal(writeViewAs(storage, "admin-token", { mode: "user", userId: "brian-1" }), true);
  assert.deepEqual(viewAsPayload(readViewAs(storage, "admin-token")), { userId: "brian-1" });
  assert.equal(readViewAs(storage, "other-token"), null);
  assert.equal(readViewAs(storage, ""), null);
  clearViewAs(storage);
  assert.equal(readViewAs(storage, "admin-token"), null);

  assert.equal(writeViewAs(storage, "admin-token", { mode: "role", role: "team", stores: ["wpr", ""] }), true);
  assert.deepEqual(viewAsPayload(readViewAs(storage, "admin-token")), { role: "team", stores: ["WPR"] });
  assert.equal(shouldForceLoginSteps({ mustChangePassword: true }, { mode: "user" }), false);
  assert.equal(shouldForceLoginSteps({ mustChangePassword: true }, null), true);
  assert.equal(shouldForceLoginSteps({ mustChangePassword: false }, null), false);
  assert.equal(viewAsBlocks("beginAudit"), true);
  assert.equal(viewAsBlocks("me"), false);
  assert.equal(viewAsBlocks("logout"), false);
});

test("the banner names the person or the level, and search finds a person", () => {
  const brian = { name: "Brian", email: "brian@example.com", active: true, storeRoles: { WPR: "trainer" } };
  assert.equal(personGlance(brian), "Trainer, WPR");
  assert.equal(bannerText(brian, { mode: "user" }), "Viewing as Brian (Trainer, WPR)");
  assert.equal(bannerText(
    { name: "Riley", active: true, storeRoles: { WPR: "gm", CPR: "manager" } },
    { mode: "user" },
  ), "Viewing as Riley (WPR: Senior Management · CPR: Manager)");
  assert.equal(bannerText(
    { name: "Brian", active: false, storeRoles: { WPR: "trainer" } },
    { mode: "user" },
  ), "Viewing as Brian (Trainer, WPR, turned off)");
  assert.equal(bannerText(
    { name: "Team Member", role: "team", storeRoles: { WPR: "team", CPR: "team", WZ: "team", SPZ: "team" } },
    { mode: "role", role: "team", stores: [] },
  ), "Viewing as Team Member (all stores)");
  assert.equal(bannerText(
    { name: "Team Member", role: "team" },
    { mode: "role", role: "team", stores: ["WPR"] },
  ), "Viewing as Team Member (WPR)");
  assert.equal(bannerText({ name: "Cassidy", admin: true, role: "admin", storeRoles: {} }, { mode: "user" }), "Viewing as Cassidy (Admin)");
  const previewHome = buildHomeModel({
    user: { userId: "view-as-role", name: "Team Member", role: "team" },
    stores: [],
    hour: 18,
    canAudits: false,
    canTodos: false,
    canCerts: false,
    canIssues: false,
  });
  assert.equal(previewHome.firstName, "Team Member");

  const people = [
    brian,
    { name: "Sam Ortiz", email: "sam@example.com", storeRoles: { SPZ: "team" } },
  ];
  assert.deepEqual(filterViewAsPeople(people, "bri").map((person) => person.name), ["Brian"]);
  assert.deepEqual(filterViewAsPeople(people, "SPZ").map((person) => person.name), ["Sam Ortiz"]);
  assert.equal(filterViewAsPeople(people, "nobody").length, 0);
});

test("only an admin can preview, and a preview cannot change anyone's row", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const hired = addUser(h, admin.token, {
    name: "Brian",
    email: "brian@example.com",
    storeRoles: { WPR: "trainer" },
    mustChangePassword: true,
  });
  const brianId = hired.user.userId;
  addUser(h, admin.token, {
    name: "Sam",
    email: "sam@example.com",
    storeRoles: { SPZ: "team" },
  });

  const brian = login(h, "brian@example.com");
  assert.equal(brian.mustChangePassword, true);
  const snooped = h.call({
    action: "me",
    token: brian.token,
    viewAs: { userId: admin.user.userId },
  });
  assert.equal(snooped.error, "forbidden");
  assert.match(snooped.message, /Only an admin/);
  const stillBrian = h.call({ action: "me", token: brian.token });
  assert.equal(stillBrian.ok, true, stillBrian.message);
  assert.equal(stillBrian.user.email, "brian@example.com");
  assert.equal(stillBrian.user.mustChangePassword, true);
  assert.equal(stillBrian.actorAdmin, false);
  assert.equal(stillBrian.viewingAs, undefined);
  const blockedList = h.call({ action: "listViewAsTargets", token: brian.token });
  assert.equal(blockedList.error, "must-change-password");
  const sam = login(h, "sam@example.com");
  const listed = h.call({ action: "listViewAsTargets", token: sam.token });
  assert.equal(listed.error, "forbidden");
  const samSnoop = h.call({
    action: "listTemplatesForStore",
    token: sam.token,
    viewAs: { role: "admin", stores: ["WPR"] },
    store: "WPR",
  });
  assert.equal(samSnoop.error, "forbidden");
  const beforeUsers = JSON.stringify(h.sheets.Users._rows);
  const beforeAudits = objectsFrom(h.sheets.Audits).length;

  const preview = h.call({
    action: "me",
    token: admin.token,
    viewAs: { userId: brianId },
  });
  assert.equal(preview.ok, true, preview.message);
  assert.equal(preview.actorAdmin, true);
  assert.equal(preview.viewingAs.mode, "user");
  assert.equal(preview.viewingAs.readOnly, true);
  assert.equal(preview.user.name, "Brian");
  assert.equal(preview.user.role, "trainer");
  assert.equal(preview.user.mustChangePassword, false);
  assert.equal(preview.user.admin, false);
  assert.deepEqual(preview.stores.map((store) => store.code), ["WPR"]);
  assert.equal(preview.stores[0].role, "trainer");

  const certs = h.call({ action: "listCertHome", token: admin.token, viewAs: { userId: brianId } });
  assert.equal(certs.ok, true, certs.message);
  assert.equal(certs.canManage, false);
  assert.deepEqual(certs.stores.map((store) => store.code), ["WPR"]);

  const audits = h.call({
    action: "listTemplatesForStore",
    token: admin.token,
    viewAs: { userId: brianId },
    store: "WPR",
  });
  assert.equal(audits.error, "forbidden");

  const started = h.call({
    action: "startCertSession",
    token: admin.token,
    viewAs: { userId: brianId },
    employeeFirst: "Sam",
    employeeLast: "Lee",
    store: "WPR",
    certId: "missing",
  });
  assert.equal(started.error, "view-as-readonly");
  assert.equal(started.message, VIEW_AS_BLOCKED_MESSAGE);

  const photo = h.call({
    action: "setProfilePhoto",
    token: admin.token,
    viewAs: { userId: brianId },
    avatarDataUrl: PHOTO,
  });
  assert.equal(photo.error, "view-as-readonly");
  const password = h.call({
    action: "changeOwnPassword",
    token: admin.token,
    viewAs: { userId: brianId },
    currentPassword: "correct-horse",
    newPassword: "another-horse",
    passwordConfirm: "another-horse",
  });
  assert.equal(password.error, "view-as-readonly");
  const removed = h.call({
    action: "deleteUser",
    token: admin.token,
    viewAs: { userId: brianId },
    userId: brianId,
  });
  assert.equal(removed.error, "view-as-readonly");

  assert.equal(JSON.stringify(h.sheets.Users._rows), beforeUsers);
  assert.equal(objectsFrom(h.sheets.Audits).length, beforeAudits);
  assert.equal(userRow(h, "brian@example.com").mustChangePassword, true);
  assert.equal(String(userRow(h, "brian@example.com").avatarDataUrl || ""), "");
  const again = login(h, "brian@example.com");
  assert.equal(again.mustChangePassword, true);

  const targets = h.call({
    action: "listViewAsTargets",
    token: admin.token,
    viewAs: { role: "team", stores: ["WPR"] },
  });
  assert.equal(targets.ok, true, targets.message);
  assert.equal(JSON.stringify(targets).includes("passwordHash"), false);
  assert.equal(JSON.stringify(targets).includes("salt"), false);
  assert.ok(targets.users.some((person) => person.email === "brian@example.com" && person.userId === brianId));
});

test("a level preview uses that level's permissions and does not write", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const created = h.call({
    action: "createTemplate",
    token: admin.token,
    name: "Walkthrough",
    appliesTo: "ALL",
  });
  assert.equal(created.ok, true, created.message);
  const beforeAudits = objectsFrom(h.sheets.Audits).length;

  const team = h.call({
    action: "me",
    token: admin.token,
    viewAs: { role: "team", stores: ["WPR"] },
  });
  assert.equal(team.ok, true, team.message);
  assert.equal(team.user.role, "team");
  assert.equal(team.user.name, "Team Member");
  assert.equal(team.user.mustChangePassword, false);
  assert.equal(team.viewingAs.mode, "role");
  assert.equal(team.viewingAs.role, "team");
  assert.deepEqual(team.viewingAs.stores, ["WPR"]);
  assert.deepEqual(team.stores.map((store) => store.code), ["WPR"]);
  assert.equal(team.stores[0].role, "team");
  const teamAudits = h.call({
    action: "listTemplatesForStore",
    token: admin.token,
    viewAs: { role: "team", stores: ["WPR"] },
    store: "WPR",
  });
  assert.equal(teamAudits.error, "forbidden");
  const builder = h.call({
    action: "getBuilderHome",
    token: admin.token,
    viewAs: { role: "team", stores: ["WPR"] },
  });
  assert.equal(builder.error, "forbidden");

  const manager = h.call({
    action: "listTemplatesForStore",
    token: admin.token,
    viewAs: { role: "manager", stores: ["WPR"] },
    store: "WPR",
  });
  assert.equal(manager.ok, true, manager.message);
  assert.equal(manager.templates.length, 1);
  const otherStore = h.call({
    action: "listTemplatesForStore",
    token: admin.token,
    viewAs: { role: "manager", stores: ["WPR"] },
    store: "SPZ",
  });
  assert.equal(otherStore.error, "forbidden");
  const started = h.call({
    action: "beginAudit",
    token: admin.token,
    viewAs: { role: "manager", stores: ["WPR"] },
    templateId: created.template.templateId,
    store: "WPR",
  });
  assert.equal(started.error, "view-as-readonly");
  assert.equal(objectsFrom(h.sheets.Audits).length, beforeAudits);

  const senior = h.call({
    action: "me",
    token: admin.token,
    viewAs: { role: "gm", stores: [] },
  });
  assert.equal(senior.ok, true, senior.message);
  assert.equal(senior.user.role, "gm");
  assert.equal(senior.user.name, "Senior Management");
  assert.deepEqual(senior.viewingAs.stores, []);
  assert.deepEqual(senior.stores.map((store) => store.code), ["WPR", "CPR", "WZ", "SPZ"]);
  const people = h.call({
    action: "listUsers",
    token: admin.token,
    viewAs: { role: "gm", stores: ["WPR"] },
  });
  assert.equal(people.ok, true, people.message);
  const saved = h.call({
    action: "addUser",
    token: admin.token,
    viewAs: { role: "gm", stores: ["WPR"] },
    name: "Pat",
    email: "pat@example.com",
    password: "shared-secret",
    storeRoles: { WPR: "team" },
  });
  assert.equal(saved.error, "view-as-readonly");
  assert.equal(userRow(h, "pat@example.com"), undefined);
  const resent = h.call({
    action: "resendUserInvite",
    token: admin.token,
    viewAs: { role: "gm", stores: ["WPR"] },
    userId: "missing",
  });
  assert.equal(resent.error, "view-as-readonly");

  const missing = h.call({
    action: "me",
    token: admin.token,
    viewAs: { userId: "missing-person" },
  });
  assert.equal(missing.error, "not-found");
  const shift = h.call({
    action: "me",
    token: admin.token,
    viewAs: { role: "shift" },
  });
  assert.equal(shift.error, "bad-role");
  const own = h.call({ action: "me", token: admin.token });
  assert.equal(own.user.role, "admin");
  assert.equal(own.actorAdmin, true);
  assert.equal(own.viewingAs, undefined);
});

test("a preview sees that person's checklists and cannot save one", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-12-15T14:00:00.000Z";
  const admin = bootAdmin(h);
  h.call({ action: "ensureSchema", token: admin.token });
  const trainer = addUser(h, admin.token, {
    name: "Riley",
    email: "riley@example.com",
    storeRoles: { WPR: "trainer" },
  });
  addUser(h, admin.token, {
    name: "Pat",
    email: "pat@example.com",
    storeRoles: { WPR: "team" },
  });

  const team = h.call({
    action: "listLogsToday",
    token: admin.token,
    viewAs: { role: "team", stores: ["WPR"] },
    store: "WPR",
  });
  assert.equal(team.error, "forbidden");
  assert.equal(team.error === "needs-profile-photo", false);
  assert.equal(canOpenScreen({ role: "team", storeRoles: { WPR: "team" } }, "logs"), false);

  const today = h.call({
    action: "listLogsToday",
    token: admin.token,
    viewAs: { userId: trainer.user.userId },
  });
  assert.equal(today.ok, true, today.message);
  assert.deepEqual(today.stores.map((store) => store.code), ["WPR"]);
  assert.equal(today.items.every((item) => item.store === "WPR"), true);
  const opening = today.items.find((item) => item.name === "Pizza Ranch Opening");
  assert.ok(opening, "trainer preview includes the opening checklist");
  const form = h.call({
    action: "getLogForm",
    token: admin.token,
    viewAs: { userId: trainer.user.userId },
    templateId: opening.templateId,
    store: "WPR",
    dayKey: opening.dayKey,
    slotKey: opening.slotKey,
  });
  assert.equal(form.ok, true, form.message);
  const other = h.call({
    action: "listLogsToday",
    token: admin.token,
    viewAs: { userId: trainer.user.userId },
    store: "SPZ",
  });
  assert.equal(other.error, "forbidden");
  assert.equal(canOpenScreen({ role: "trainer", storeRoles: { WPR: "trainer" } }, "logs"), true);
  assert.equal(canOpenScreen({ role: "trainer", storeRoles: { WPR: "trainer" } }, "logs-history"), false);

  const before = h.sheets.LogEntries ? objectsFrom(h.sheets.LogEntries).length : 0;
  const saved = h.call({
    action: "submitLog",
    token: admin.token,
    viewAs: { userId: trainer.user.userId },
    templateId: opening.templateId,
    store: "WPR",
    dayKey: opening.dayKey,
    slotKey: opening.slotKey,
    answers: [],
  });
  assert.equal(saved.error, "view-as-readonly");
  assert.equal(saved.message, VIEW_AS_BLOCKED_MESSAGE);
  const edited = h.call({
    action: "saveLogTemplate",
    token: admin.token,
    viewAs: { role: "gm", stores: ["WPR"] },
    templateId: opening.templateId,
    name: "Changed",
  });
  assert.equal(edited.error, "view-as-readonly");
  const emailSwitch = h.call({
    action: "setIncompleteChecklistEmails",
    token: admin.token,
    viewAs: { role: "gm", stores: ["WPR"] },
    enabled: true,
  });
  assert.equal(emailSwitch.error, "view-as-readonly");
  assert.equal(h.sheets.AppSettings, undefined);
  const after = h.sheets.LogEntries ? objectsFrom(h.sheets.LogEntries).length : 0;
  assert.equal(after, before);
  assert.equal(String(objectsFrom(h.sheets.Users).find((row) => row.email === "riley@example.com").avatarDataUrl || ""), "");

  const noPhoto = { name: "Riley", avatarDataUrl: "", mustChangePassword: false, storeRoles: { WPR: "trainer" } };
  assert.equal(forcedSessionRoute(noPhoto, { name: "logs" }, { mode: "user" }), null);
  assert.deepEqual(forcedSessionRoute(noPhoto, { name: "photo" }, { mode: "user" }), { name: "home", remember: false });
  assert.deepEqual(forcedSessionRoute(noPhoto, { name: "logs" }), { name: "photo", remember: true });
});

test("settings offers view as only for an admin, and a blocked save is not sent", async () => {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const seen = [];
  renderSettings(root, {
    user: { name: "Cassidy", email: "cassidy@example.com", role: "admin", admin: true },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    storage: memory(),
    api() { return Promise.resolve({}); },
    canViewAs: true,
    section: "view-as",
    levels: STORE_LEVELS,
    storeChoices: [
      { code: "WPR", label: "Pizza Ranch Wentzville" },
      { code: "SPZ", label: "Ziggi's St. Peters" },
    ],
    people: [
      { userId: "brian-1", name: "Brian", email: "brian@example.com", active: true, storeRoles: { WPR: "trainer" } },
      { userId: "sam-1", name: "Sam", email: "sam@example.com", active: true, storeRoles: { SPZ: "team" } },
    ],
    onViewAsRole(choice) { seen.push(choice); },
    onViewAsUser(person) { seen.push(person.userId); },
  });
  assert.ok(root.querySelector("#settings-view-as"));
  assert.equal(root.textContent.includes("Senior Management"), true);
  assert.equal(root.textContent.includes("Shift Lead"), false);
  const team = Array.prototype.slice.call(root.querySelectorAll("input")).find((input) => input.value === "team");
  const wpr = Array.prototype.slice.call(root.querySelectorAll("input")).find((input) => input.name === "viewAsStore" && input.value === "WPR");
  team.checked = true;
  wpr.checked = true;
  root.querySelector("#viewAsLevelBtn").click();
  assert.deepEqual(seen[0], { role: "team", stores: ["WPR"] });
  const button = Array.prototype.slice.call(root.querySelectorAll("button")).find((node) => node.getAttribute("aria-label") === "View as Brian");
  button.click();
  assert.equal(seen[1], "brian-1");

  const hidden = document.createElement("div");
  document.body.appendChild(hidden);
  renderSettings(hidden, {
    user: { name: "Brian", email: "brian@example.com", role: "trainer" },
    stores: [{ code: "WPR" }],
    storage: memory(),
    api() { return Promise.resolve({}); },
  });
  assert.equal(hidden.querySelector("#settings-view-as"), null);

  const local = memory();
  const session = memory();
  const previousLocal = global.localStorage;
  const previousSession = global.sessionStorage;
  global.localStorage = local;
  global.sessionStorage = session;
  setToken("admin-token");
  writeViewAs(session, "admin-token", { mode: "user", userId: "brian-1" });
  const calls = [];
  const original = global.fetch;
  global.fetch = async (url, opts) => {
    calls.push(JSON.parse(opts.body));
    return { text: async () => JSON.stringify({ ok: true, user: {}, stores: [] }) };
  };
  try {
    await assert.rejects(() => api("beginAudit", { store: "WPR" }), (err) => {
      assert.equal(err.code, "view-as-readonly");
      assert.equal(err.message, VIEW_AS_BLOCKED_MESSAGE);
      return true;
    });
    assert.equal(calls.length, 0);
    assert.equal(sendKeepalive("pauseAudit", { auditId: "a" }), false);
    const body = JSON.parse(requestBody("me", {}));
    assert.deepEqual(body.viewAs, { userId: "brian-1" });
    await api("me");
    assert.deepEqual(calls[0].viewAs, { userId: "brian-1" });
    const loginBody = JSON.parse(requestBody("login", { email: "cassidy@example.com" }));
    assert.equal(loginBody.viewAs, undefined);
  } finally {
    global.fetch = original;
    global.localStorage = previousLocal;
    global.sessionStorage = previousSession;
  }
});
