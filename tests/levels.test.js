import test from "node:test";
import assert from "node:assert/strict";
import { createHarness, objectsFrom } from "./gas-harness.js";
import { capabilityTable } from "../js/roles.js";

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

function certTemplate(h, token) {
  const created = h.call({ action: "saveCertTemplate", token, name: "Dish", active: true });
  assert.equal(created.ok, true, created.message);
  const saved = h.call({
    action: "saveCertQuestions",
    token,
    certId: created.certId,
    questions: [{ question: "Water temp?", answer: "Hot", needsText: false }],
  });
  assert.equal(saved.ok, true, saved.message);
  return created.certId;
}

const BLOCKED = [
  ["listTemplatesForStore", { store: "WPR" }],
  ["beginAudit", { templateId: "x", store: "WPR" }],
  ["listPausedAudits", {}],
  ["listTodoCreateForm", {}],
  ["createStandaloneTodo", { store: "WPR", title: "Nope" }],
  ["listSchedules", {}],
  ["saveSchedule", { kind: "task", title: "List", stores: "WPR", frequency: "daily" }],
  ["listIssues", {}],
  ["createIssue", { store: "WPR", title: "Door", category: "Safety", urgency: "Low" }],
  ["listUsers", {}],
  ["getBuilderHome", {}],
  ["getPastDueReport", {}],
  ["listCertBuilder", {}],
  ["saveCertTemplate", { name: "Nope", active: true }],
  ["resolveCertReport", { reportId: "missing" }],
];

function withoutIssues(table) {
  const next = JSON.parse(JSON.stringify(table));
  Object.keys(next.levels || {}).forEach((level) => {
    next.levels[level] = (next.levels[level] || []).filter((cap) => cap !== "issues");
  });
  next.admin = (next.admin || []).filter((cap) => cap !== "issues");
  return next;
}

test("the page and the script use the same capability list", () => {
  const h = createHarness();
  const script = JSON.parse(JSON.stringify(h.context.levelCapabilityTable_()));
  assert.deepEqual(withoutIssues(script), capabilityTable());
  assert.equal(capabilityTable().admin.includes("issues"), false);
  assert.equal((capabilityTable().levels.manager || []).includes("issues"), false);
});

test("a team member can sign in and cannot open audits, certs, or other tools", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const templateId = checklist(h, admin.token);
  const certId = certTemplate(h, admin.token);
  addUser(h, admin.token, {
    name: "Pat",
    email: "pat@example.com",
    storeRoles: { WPR: "team", CPR: "team" },
  });
  assert.equal(userRow(h, "pat@example.com").role, "team");
  assert.match(String(userRow(h, "pat@example.com").store_roles), /"WPR":"team"/);

  const pat = login(h, "pat@example.com");
  assert.equal(pat.user.role, "team");
  assert.deepEqual(pat.user.storeRoles, { WPR: "team", CPR: "team" });
  assert.deepEqual(pat.stores.map((store) => store.code), ["WPR", "CPR"]);
  assert.equal(pat.stores[0].role, "team");

  const photo = h.call({ action: "setProfilePhoto", token: pat.token, avatarDataUrl: PHOTO });
  assert.equal(photo.ok, true, photo.message);
  const me = h.call({ action: "me", token: pat.token });
  assert.equal(me.ok, true, me.message);
  assert.equal(me.user.avatarDataUrl, PHOTO);

  BLOCKED.forEach(([action, payload]) => {
    const result = h.call(Object.assign({ action, token: pat.token }, payload));
    assert.equal(result.error, "forbidden", action + " " + result.message);
  });
  const cert = h.call({
    action: "startCertSession",
    token: pat.token,
    employeeFirst: "Sam",
    employeeLast: "Lee",
    store: "WPR",
    certId,
  });
  assert.equal(cert.error, "forbidden");
  const audit = h.call({ action: "beginAudit", token: pat.token, templateId, store: "CPR" });
  assert.equal(audit.error, "forbidden");
  const mine = h.call({ action: "listMyTodos", token: pat.token });
  assert.equal(mine.ok, true, mine.message);
  assert.deepEqual(mine.todos, []);
});

test("a trainer can certify their stores and cannot change certifications or use other tools", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const templateId = checklist(h, admin.token);
  const certId = certTemplate(h, admin.token);
  addUser(h, admin.token, {
    name: "Riley",
    email: "riley@example.com",
    storeRoles: { WPR: "trainer", CPR: "manager" },
  });
  assert.equal(userRow(h, "riley@example.com").role, "manager");

  const riley = login(h, "riley@example.com");
  assert.deepEqual(riley.user.storeRoles, { WPR: "trainer", CPR: "manager" });

  const outside = h.call({
    action: "startCertSession",
    token: riley.token,
    employeeFirst: "Sam",
    employeeLast: "Lee",
    store: "WZ",
    certId,
  });
  assert.equal(outside.error, "forbidden");

  const started = h.call({
    action: "startCertSession",
    token: riley.token,
    employeeFirst: "Sam",
    employeeLast: "Lee",
    store: "WPR",
    certId,
  });
  assert.equal(started.ok, true, started.message);
  const questionId = started.attemptQuestions[0].questionId;
  const submitted = h.call({
    action: "submitCertAttempt",
    token: riley.token,
    sessionId: started.session.sessionId,
    answers: [{ questionId, isCorrect: false, textResponse: "", notes: "Needs another try" }],
  });
  assert.equal(submitted.ok, true, submitted.message);
  assert.equal(submitted.session.status, "needs_retake");
  const viewed = h.call({ action: "getCertSession", token: riley.token, sessionId: started.session.sessionId });
  assert.equal(viewed.ok, true, viewed.message);
  assert.equal(viewed.session.store, "WPR");

  const reported = h.call({
    action: "reportCertQuestion",
    token: riley.token,
    sessionId: started.session.sessionId,
    questionId,
    reason: "Answer has changed",
    details: "The water standard changed last week.",
  });
  assert.equal(reported.ok, true, reported.message);

  const home = h.call({ action: "listCertHome", token: riley.token });
  assert.equal(home.ok, true, home.message);
  assert.deepEqual(home.stores.map((store) => store.code), ["WPR", "CPR"]);
  assert.equal(home.sessions.some((session) => session.sessionId === started.session.sessionId), true);

  assert.equal(h.call({
    action: "overrideCertPass",
    token: riley.token,
    sessionId: started.session.sessionId,
  }).error, "forbidden");
  assert.equal(h.call({
    action: "exportCertDoc",
    token: riley.token,
    sessionId: started.session.sessionId,
  }).error, "forbidden");
  assert.equal(h.call({ action: "listCertBuilder", token: riley.token }).error, "forbidden");
  assert.equal(h.call({
    action: "saveCertQuestions",
    token: riley.token,
    certId,
    questions: [],
  }).error, "forbidden");
  assert.equal(h.call({
    action: "resolveCertReport",
    token: riley.token,
    reportId: reported.reportId,
  }).error, "forbidden");

  assert.equal(h.call({ action: "beginAudit", token: riley.token, templateId, store: "WPR" }).error, "forbidden");
  assert.equal(h.call({ action: "beginAudit", token: riley.token, templateId, store: "CPR" }).ok, true);
  assert.equal(h.call({ action: "listMyTodos", token: riley.token }).ok, true);
  assert.equal(h.call({ action: "listSchedules", token: riley.token }).ok, true);
  assert.equal(h.call({
    action: "saveSchedule",
    token: riley.token,
    kind: "task",
    title: "Trainer list",
    stores: "WPR",
    frequency: "daily",
  }).error, "forbidden");
  assert.equal(h.call({
    action: "createIssue",
    token: riley.token,
    store: "WPR",
    title: "Door",
    category: "Safety",
    urgency: "Low",
  }).error, "forbidden");
  assert.equal(h.call({
    action: "createIssue",
    token: riley.token,
    store: "CPR",
    title: "Door",
    category: "Safety",
    urgency: "Low",
  }).ok, true);
  assert.equal(h.call({ action: "listUsers", token: riley.token }).error, "forbidden");
  assert.equal(h.call({ action: "getBuilderHome", token: riley.token }).error, "forbidden");
  assert.equal(h.call({ action: "getPastDueReport", token: riley.token }).error, "forbidden");
});

test("a trainer-only account cannot schedule, audit, or override, and a legacy role column still works", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const certId = certTemplate(h, admin.token);
  addUser(h, admin.token, {
    name: "Avery",
    email: "avery@example.com",
    role: "trainer",
    store: "WZ",
  });
  const row = userRow(h, "avery@example.com");
  assert.equal(row.role, "trainer");
  assert.equal(String(row.store_roles || ""), "");
  const avery = login(h, "avery@example.com");
  assert.deepEqual(avery.user.storeRoles, { WZ: "trainer" });
  assert.equal(h.call({ action: "listSchedules", token: avery.token }).error, "forbidden");
  assert.equal(h.call({ action: "listIssues", token: avery.token }).error, "forbidden");
  assert.equal(h.call({ action: "listPausedAudits", token: avery.token }).error, "forbidden");
  const started = h.call({
    action: "startCertSession",
    token: avery.token,
    employeeFirst: "Jo",
    employeeLast: "Kim",
    store: "WZ",
    certId,
  });
  assert.equal(started.ok, true, started.message);
  assert.equal(h.call({
    action: "startCertSession",
    token: avery.token,
    employeeFirst: "Jo",
    employeeLast: "Kim",
    store: "SPZ",
    certId,
  }).error, "forbidden");
  assert.equal(h.call({
    action: "overrideCertPass",
    token: avery.token,
    sessionId: started.session.sessionId,
  }).error, "forbidden");

  addUser(h, admin.token, {
    name: "Sam",
    email: "sam@example.com",
    role: "team",
    store: "RANCH",
  });
  const sam = login(h, "sam@example.com");
  assert.deepEqual(sam.user.storeRoles, { WPR: "team", CPR: "team" });
  assert.equal(h.call({ action: "listCertHome", token: sam.token }).error, "forbidden");
  assert.equal(h.call({ action: "me", token: sam.token }).ok, true);
});

test("Senior Management can assign team member and trainer only at stores stored as gm", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  addUser(h, admin.token, {
    name: "Riley",
    email: "riley@example.com",
    storeRoles: { WPR: "gm" },
  });
  const riley = login(h, "riley@example.com");
  const hired = h.call({
    action: "addUser",
    token: riley.token,
    name: "Pat",
    email: "pat@example.com",
    password: "shared-secret",
    mustChangePassword: false,
    storeRoles: { WPR: "trainer", CPR: "team" },
  });
  assert.equal(hired.error, "forbidden");
  const ok = h.call({
    action: "addUser",
    token: riley.token,
    name: "Pat",
    email: "pat@example.com",
    password: "shared-secret",
    mustChangePassword: false,
    storeRoles: { WPR: "team" },
  });
  assert.equal(ok.ok, true, ok.message);
  assert.deepEqual(ok.user.storeRoles, { WPR: "team" });
  const promoted = h.call({
    action: "updateUser",
    token: riley.token,
    userId: ok.user.userId,
    storeRoles: { WPR: "trainer" },
  });
  assert.equal(promoted.ok, true, promoted.message);
  assert.equal(promoted.user.storeRoles.WPR, "trainer");
  assert.equal(promoted.user.role, "trainer");
});
