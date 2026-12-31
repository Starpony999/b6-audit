import test from "node:test";
import assert from "node:assert/strict";
import {
  clearDraft,
  draftForUser,
  hashForRoute,
  canUseCerts,
  canonicalIssuesHash,
  canonicalReportsHash,
  canonicalSchedulesHash,
  isAdminScreen,
  loadDraft,
  routeFromHash,
  saveDraft,
} from "../js/routes.js";

const screens = [
  [{ name: "home" }, "#/home"],
  [{ name: "links" }, "#/links"],
  [{ name: "login" }, "#/login"],
  [{ name: "password" }, "#/password"],
  [{ name: "photo" }, "#/photo"],
  [{ name: "settings" }, "#/settings"],
  [{ name: "settings", section: "password" }, "#/settings?section=password"],
  [{ name: "feedback" }, "#/feedback"],
  [{ name: "templates" }, "#/audits"],
  [{ name: "templates", store: "cpr" }, "#/audits/CPR"],
  [{ name: "audit", auditId: "audit-1", section: 2 }, "#/audit/audit-1/section/2"],
  [{ name: "todos", auditId: "audit-1" }, "#/audit/audit-1/review"],
  [{ name: "mytodos" }, "#/my-todos"],
  [{ name: "mytodos", tab: "recurring" }, "#/todos?tab=recurring"],
  [{ name: "mytodos", todoId: "todo-1" }, "#/my-todos?todo=todo-1"],
  [{ name: "mytodos", tab: "other", todoId: "todo-2" }, "#/todos?tab=other&todo=todo-2"],
  [{ name: "mytodos", tab: "recurring", scheduleId: "sch-1" }, "#/todos?tab=recurring&schedule=sch-1"],
  [{ name: "builder" }, "#/builder"],
  [{ name: "builder-detail", templateId: "tpl-9" }, "#/builder/tpl-9"],
  [{ name: "builder-checklists" }, "#/builder/checklists"],
  [{ name: "builder-checklist", templateId: "tpl-9" }, "#/builder/checklists/tpl-9"],
  [{ name: "builder-checklist", templateId: "new" }, "#/builder/checklists/new"],
  [{ name: "users" }, "#/users"],
  [{ name: "pastdue" }, "#/reports"],
  [{ name: "start", templateId: "tpl-9" }, "#/start?template=tpl-9"],
  [{ name: "start", templateId: "tpl-9", store: "wpr" }, "#/start?template=tpl-9&store=WPR"],
  [{ name: "logs" }, "#/logs"],
  [{ name: "logs", store: "wpr" }, "#/logs?store=WPR"],
  [{ name: "logs-fill", templateId: "tpl-1", store: "WPR", dayKey: "2026-12-15", slotKey: "daily" }, "#/logs/fill?store=WPR&template=tpl-1&day=2026-12-15&slot=daily"],
  [{ name: "logs-history", store: "WZ", templateId: "tpl-1", from: "2026-12-01", to: "2026-12-15" }, "#/logs/history?store=WZ&template=tpl-1&from=2026-12-01&to=2026-12-15"],
  [{ name: "logs-templates" }, "#/logs/templates"],
  [{ name: "logs-template", templateId: "tpl-9" }, "#/logs/templates/tpl-9"],
  [{ name: "logs-open", templateId: "tpl-9", store: "cpr" }, "#/logs/open?store=CPR&template=tpl-9"],
  [{ name: "certs" }, "#/certifications"],
  [{ name: "certs", certScreen: "start" }, "#/certifications/start"],
  [{ name: "certs", sessionId: "sess-1", certScreen: "run" }, "#/certifications/session/sess-1"],
  [{ name: "certs", sessionId: "sess-1", certScreen: "results" }, "#/certifications/session/sess-1/results"],
  [{ name: "cert-builder" }, "#/builder/certifications"],
  [{ name: "cert-builder", certId: "new" }, "#/builder/certifications?cert=new"],
  [{ name: "cert-builder", certId: "cert-1", questionId: "q-1" }, "#/builder/certifications?cert=cert-1&question=q-1"],
];

test("every screen has a stable hash and parses back", () => {
  screens.forEach(([route, hash]) => {
    assert.equal(hashForRoute(route), hash);
    const parsed = routeFromHash(hash);
    assert.equal(parsed.name, route.name);
    if (route.store) assert.equal(parsed.store, route.store.toUpperCase());
    if (route.auditId) assert.equal(parsed.auditId, route.auditId);
    if (route.section != null) assert.equal(parsed.section, route.section);
    if (route.templateId) assert.equal(parsed.templateId, route.templateId);
    if (route.dayKey) assert.equal(parsed.dayKey, route.dayKey);
    if (route.slotKey) assert.equal(parsed.slotKey, route.slotKey);
    if (route.from) assert.equal(parsed.from, route.from);
    if (route.to) assert.equal(parsed.to, route.to);
    if (route.equipmentId) assert.equal(parsed.equipmentId, route.equipmentId);
    if (route.sessionId) assert.equal(parsed.sessionId, route.sessionId);
    if (route.certScreen) assert.equal(parsed.certScreen, route.certScreen === "run" ? "run" : route.certScreen);
    if (route.certId) assert.equal(parsed.certId, route.certId);
    if (route.questionId) assert.equal(parsed.questionId, route.questionId);
    if (route.todoId) assert.equal(parsed.todoId, route.todoId);
    if (route.scheduleId) assert.equal(parsed.scheduleId, route.scheduleId);
    if (route.name === "mytodos" && route.tab) assert.equal(parsed.tab, route.tab);
  });
  assert.equal(hashForRoute({ name: "settings", section: "view-as" }), "#/settings/view-as");
  assert.equal(routeFromHash("#/settings/view-as").section, "view-as");
  assert.equal(routeFromHash("#/settings?section=view-as").section, "view-as");
  assert.equal(hashForRoute({ name: "settings", section: "store-requests" }), "#/settings/store-requests");
  assert.equal(routeFromHash("#/settings/store-requests").section, "store-requests");
  assert.equal(hashForRoute({ name: "settings", section: "daily-recap" }), "#/settings/daily-recap");
  assert.equal(routeFromHash("#/settings/daily-recap").section, "daily-recap");
  assert.equal(hashForRoute({ name: "settings", section: "store-ipads" }), "#/settings/store-ipads");
  assert.equal(routeFromHash("#/settings/store-ipads").section, "store-ipads");
  assert.equal(hashForRoute({ name: "settings", section: "handbook" }), "#/settings/handbook");
  assert.equal(routeFromHash("#/settings/handbook").section, "handbook");
  assert.equal(routeFromHash("#/settings?section=other").section, "");
  assert.equal(routeFromHash("#/settings/unknown").section, "");
  assert.equal(routeFromHash("").name, "home");
  assert.equal(routeFromHash("#/nope").name, "home");
  assert.equal(routeFromHash("#/audit/audit-1").section, 0);
  assert.equal(routeFromHash("#/builder/Checklists").name, "builder-checklists");
  assert.equal(routeFromHash("#/builder/tpl-9").name, "builder-detail");
  assert.equal(routeFromHash("#/past-due").name, "pastdue");
  assert.equal(routeFromHash("#/pastdue").name, "pastdue");
  assert.equal(routeFromHash("#/reports").name, "pastdue");
  assert.equal(routeFromHash("#/todos").name, "mytodos");
  assert.equal(routeFromHash("#/my-todos").name, "mytodos");
  assert.equal(routeFromHash("#/todos?tab=recurring").tab, "recurring");
  assert.equal(routeFromHash("#/my-todos?todo=todo-1").todoId, "todo-1");
  assert.equal(routeFromHash("#/todos?tab=other&todo=todo-2").tab, "other");
  assert.equal(routeFromHash("#/todos?tab=other&todo=todo-2").todoId, "todo-2");
  assert.equal(routeFromHash("#/todos?schedule=sch-1").tab, "recurring");
  assert.equal(routeFromHash("#/todos?schedule=sch-1").scheduleId, "sch-1");
  assert.equal(hashForRoute({ name: "mytodos", tab: "other" }), "#/todos?tab=other");
  assert.equal(routeFromHash("#/schedules").name, "mytodos");
  assert.equal(routeFromHash("#/schedules").tab, "recurring");
  assert.equal(canonicalSchedulesHash("#/schedules"), "#/todos?tab=recurring");
  assert.equal(canonicalSchedulesHash("#/todos"), "#/todos");
  assert.equal(routeFromHash("#/report").name, "home");
  assert.equal(routeFromHash("#/issues").name, "home");
  assert.equal(routeFromHash("#/issues/iss-1").name, "home");
  assert.equal(canonicalIssuesHash("#/issues"), "#/home");
  assert.equal(canonicalIssuesHash("#/issues/iss-1"), "#/home");
  assert.equal(canonicalIssuesHash("#/report"), "#/home");
  assert.equal(hashForRoute({ name: "pastdue" }), "#/reports");
  assert.equal(canonicalReportsHash("#/past-due"), "#/reports");
  assert.equal(canonicalReportsHash("#/pastdue"), "#/reports");
  assert.equal(canonicalReportsHash("#/reports"), "#/reports");
  assert.equal(canonicalReportsHash("#/past-due?store=WPR"), "#/reports?store=WPR");
  assert.equal(canonicalReportsHash("#/reports?store=WPR"), "#/reports?store=WPR");
  assert.equal(routeFromHash("#/past-due?store=WPR").store, "WPR");
  assert.equal(routeFromHash("#/reports?store=WPR").store, "WPR");
  assert.equal(hashForRoute(routeFromHash("#/reports?store=WPR")), "#/reports?store=WPR");
  assert.equal(canonicalReportsHash("#/report"), "#/report");
  assert.equal(
    hashForRoute({ name: "logs-fill", templateId: "tpl-1", store: "WPR", dayKey: "2026-12-21T00:00:00.000Z", slotKey: "daily" }),
    "#/logs/fill?store=WPR&template=tpl-1&day=2026-12-21&slot=daily",
  );
  assert.equal(routeFromHash("#/logs/fill?store=WPR&template=tpl-1&day=2026-12-21T00:00:00.000Z&slot=daily").dayKey, "2026-12-21");
  assert.equal(routeFromHash("#/logs/history?from=2026-12-15T00:00:00.000Z&to=2026-12-21T00:00:00.000Z").to, "2026-12-21");
  assert.equal(isAdminScreen("builder-checklists"), false);
  assert.equal(isAdminScreen("builder-checklist"), false);
});

test("admin addresses are marked so the page can refuse them", () => {
  assert.equal(isAdminScreen("users"), true);
  assert.equal(isAdminScreen("builder"), true);
  assert.equal(isAdminScreen("builder-detail"), true);
  assert.equal(isAdminScreen("pastdue"), true);
  assert.equal(isAdminScreen("cert-builder"), true);
  assert.equal(isAdminScreen("certs"), false);
  assert.equal(isAdminScreen("start"), false);
  assert.equal(canUseCerts("manager"), true);
  assert.equal(canUseCerts("gm"), true);
  assert.equal(canUseCerts("admin"), true);
  assert.equal(canUseCerts("trainer"), true);
  assert.equal(canUseCerts("team"), false);
  assert.equal(canUseCerts("employee"), false);
  assert.equal(isAdminScreen("home"), false);
  assert.equal(isAdminScreen("links"), false);
  assert.equal(isAdminScreen("audit"), false);
  assert.equal(isAdminScreen("mytodos"), false);
});

test("an in-progress audit is saved without photo previews and cleared", () => {
  const mem = new Map();
  const storage = {
    getItem: (key) => mem.get(key) || null,
    setItem: (key, value) => mem.set(key, value),
    removeItem: (key) => mem.delete(key),
  };
  saveDraft(storage, {
    audit: { auditId: "audit-1", store: "CPR", storeLabel: "Cottleville", questions: [{ questionId: "q1", section: "Lobby", text: "Mats?", type: "yesno" }] },
    sectionIndex: 1,
    answers: { q1: { answer: "no", note: "torn" } },
    media: { q1: [{ objectKey: "audits/audit-1/q1/up/photo.jpg", fileName: "photo.jpg", mimeType: "image/jpeg", previewUrl: "blob:secret" }] },
    lastResult: null,
    todosLocked: false,
  }, "Cassidy@Example.com");
  const saved = loadDraft(storage);
  assert.equal(saved.media.q1[0].previewUrl, undefined);
  assert.equal(saved.media.q1[0].objectKey, "audits/audit-1/q1/up/photo.jpg");
  assert.equal(saved.answers.q1.note, "torn");
  assert.equal(draftForUser(storage, "other@example.com"), null);
  assert.equal(draftForUser(storage, "cassidy@example.com").audit.auditId, "audit-1");
  clearDraft(storage);
  assert.equal(loadDraft(storage), null);
});
