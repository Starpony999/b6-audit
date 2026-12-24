import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import { calendarDayKey } from "../js/dates.js";
import { hashForRoute, routeFromHash } from "../js/routes.js";
import { invalidateHome, renderHome } from "../js/home.js";
import { clearCertViewCache, renderCerts } from "../js/certs.js";
import { renderLogs } from "../js/logs.js";
import { storesForPoster } from "../js/start-link.js";

const TODAY = "2026-12-21T18:00:00.000Z"; // 12:00 PM Chicago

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

function templateNamed(list, name) {
  const found = (list.templates || []).find((item) => item.name === name);
  assert.ok(found, name);
  return found;
}

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

function mutateDayKeys(h, iso) {
  const sheet = h.sheets.LogEntries;
  const headers = sheet._rows[0];
  const col = headers.indexOf("dayKey");
  sheet._rows.forEach((line, index) => {
    if (index > 0 && line[col]) line[col] = iso;
  });
}

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

test("checklist day keys stay on the Chicago calendar day, including UTC midnight ISO", () => {
  const h = createHarness();
  assert.equal(h.context.logDayKey_("2026-12-21"), "2026-12-21");
  assert.equal(h.context.logDayKey_("2026-12-21T00:00:00.000Z"), "2026-12-21");
  assert.equal(h.context.logDayKey_(new Date("2026-12-21T00:00:00.000Z")), "2026-12-21");
  assert.equal(h.context.logDayKey_(new Date("2026-12-21T06:00:00.000Z")), "2026-12-21");
  assert.equal(h.context.logDateKey_("2026-12-21T00:00:00.000Z", "2026-12-01"), "2026-12-21");
  h.context.B6_TEST_NOW = TODAY;
  assert.equal(h.context.logAssertDay_("2026-12-21T00:00:00.000Z"), "2026-12-21");
});

test("today's food waste and history include a run whose sheet day is a UTC timestamp", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = TODAY;
  const admin = bootAdmin(h);
  h.call({ action: "ensureSchema", token: admin.token });
  addUser(h, admin.token, {
    name: "Morgan",
    email: "morgan@example.com",
    storeRoles: { WPR: "manager", WZ: "manager" },
  });
  const morgan = login(h, "morgan@example.com");
  const templates = h.call({ action: "listLogTemplates", token: admin.token });
  const waste = templateNamed(templates, "Pizza Ranch Food Waste");
  const form = h.call({
    action: "getLogForm",
    token: morgan.token,
    templateId: waste.templateId,
    store: "WPR",
    dayKey: "2026-12-21T00:00:00.000Z",
    slotKey: "daily",
  });
  assert.equal(form.ok, true, form.message);
  assert.equal(form.dayKey, "2026-12-21");
  const saved = h.call({
    action: "submitLog",
    token: morgan.token,
    templateId: waste.templateId,
    store: "WPR",
    dayKey: "2026-12-21",
    slotKey: "daily",
    answers: form.items.map((item) => ({
      itemId: item.itemId,
      quantity: item.label === "Pizza" ? 4 : 0,
      reason: item.label === "Pizza" ? "Over-prep" : "",
    })),
  });
  assert.equal(saved.ok, true, saved.message);
  mutateDayKeys(h, "2026-12-21T00:00:00.000Z");

  const today = h.call({ action: "listLogsToday", token: morgan.token, store: "WPR" });
  assert.equal(today.ok, true, today.message);
  assert.equal(today.waste.WPR.today, 10);
  assert.equal(today.waste.WPR.week, 10);

  const history = h.call({
    action: "listLogReport",
    token: morgan.token,
    store: "WPR",
    from: "2026-12-15",
    to: "2026-12-21",
  });
  assert.equal(history.ok, true, history.message);
  assert.equal(history.to, "2026-12-21");
  assert.equal(history.entries.length > 0, true);
  assert.equal(history.entries.every((row) => row.dayKey === "2026-12-21"), true);
  assert.equal(history.wasteTotal, 10);
  assert.equal(history.wasteDays[0].dayKey, "2026-12-21");

  const isoRange = h.call({
    action: "listLogReport",
    token: morgan.token,
    store: "WPR",
    from: "2026-12-15T00:00:00.000Z",
    to: "2026-12-21T00:00:00.000Z",
  });
  assert.equal(isoRange.ok, true, isoRange.message);
  assert.equal(isoRange.entries.length, history.entries.length);
});

test("history run links use a plain calendar day, and ISO day links still parse", () => {
  assert.equal(calendarDayKey("2026-12-21T00:00:00.000Z"), "2026-12-21");
  assert.equal(
    hashForRoute({
      name: "logs-fill",
      templateId: "waste-1",
      store: "WPR",
      dayKey: "2026-12-21T00:00:00.000Z",
      slotKey: "daily",
    }),
    "#/logs/fill?store=WPR&template=waste-1&day=2026-12-21&slot=daily",
  );
  const parsed = routeFromHash("#/logs/fill?store=WPR&template=waste-1&day=2026-12-21T00:00:00.000Z&slot=daily");
  assert.equal(parsed.dayKey, "2026-12-21");
});

test("resolving a follow-up returns immediately and history no longer lists it", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = TODAY;
  const admin = bootAdmin(h);
  h.call({ action: "ensureSchema", token: admin.token });
  addUser(h, admin.token, {
    name: "Morgan",
    email: "morgan@example.com",
    storeRoles: { WPR: "manager" },
  });
  addUser(h, admin.token, {
    name: "Riley",
    email: "riley@example.com",
    storeRoles: { WPR: "trainer" },
  });
  const morgan = login(h, "morgan@example.com");
  const riley = login(h, "riley@example.com");
  const templates = h.call({ action: "listLogTemplates", token: admin.token });
  const temps = templateNamed(templates, "Buffet / Line Temps");
  const opened = h.call({ action: "openLog", token: riley.token, templateId: temps.templateId, store: "WPR" });
  assert.equal(opened.ok, true, opened.message);
  const form = h.call({
    action: "getLogForm",
    token: riley.token,
    templateId: temps.templateId,
    store: "WPR",
    dayKey: "2026-12-21",
    slotKey: opened.occurrence.slotKey,
  });
  assert.equal(form.ok, true, form.message);
  const hot = form.items.find((item) => item.label === "Pizza hot hold");
  const saved = h.call({
    action: "submitLog",
    token: riley.token,
    templateId: temps.templateId,
    store: "WPR",
    dayKey: "2026-12-21",
    slotKey: opened.occurrence.slotKey,
    answers: form.items.map((item) => {
      if (item.itemId === hot.itemId) {
        return {
          itemId: item.itemId,
          reading: "120",
          correctiveNote: "Moved to the hot well",
          recheckReading: "120",
        };
      }
      if (item.maxF != null && item.minF == null) return { itemId: item.itemId, reading: "38" };
      return { itemId: item.itemId, reading: "150" };
    }),
  });
  assert.equal(saved.ok, true, saved.message);
  const report = h.call({
    action: "listLogReport",
    token: morgan.token,
    store: "WPR",
    from: "2026-12-21",
    to: "2026-12-21",
  });
  assert.equal(report.followUps.length, 1);
  const resolved = h.call({
    action: "resolveLogFollowUp",
    token: morgan.token,
    answerId: report.followUps[0].answerId,
    note: "Well repaired",
  });
  assert.equal(resolved.ok, true, resolved.message);
  assert.equal(resolved.answerId, report.followUps[0].answerId);
  assert.equal(resolved.followUps.length, 0);
});

test("a Ziggi's checklist QR picker lists only Ziggi's stores", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = TODAY;
  const admin = bootAdmin(h);
  h.call({ action: "ensureSchema", token: admin.token });
  const templates = h.call({ action: "listLogTemplates", token: admin.token });
  const opening = templateNamed(templates, "Ziggi's Opening");
  const picked = h.call({ action: "openLog", token: admin.token, templateId: opening.templateId });
  assert.equal(picked.ok, true, picked.message);
  assert.equal(picked.pickStore, true);
  assert.deepEqual(picked.stores.map((store) => store.code).sort(), ["SPZ", "WZ"]);
  assert.equal(picked.stores.some((store) => store.code === "WPR" || store.code === "CPR"), false);

  const ranch = templateNamed(templates, "Pizza Ranch Opening");
  const ranchPick = h.call({ action: "openLog", token: admin.token, templateId: ranch.templateId });
  assert.deepEqual(ranchPick.stores.map((store) => store.code).sort(), ["CPR", "WPR"]);

  const mine = [
    { code: "WPR", label: "Pizza Ranch Wentzville" },
    { code: "CPR", label: "Pizza Ranch Cottleville" },
    { code: "WZ", label: "Ziggi's Wentzville" },
    { code: "SPZ", label: "Ziggi's St. Peters" },
  ];
  assert.deepEqual(storesForPoster(opening, mine).map((store) => store.code), ["WZ", "SPZ"]);
});

test("View as Trainer can open Start Certification without a write, and listCertHome returns quickly", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = TODAY;
  const admin = bootAdmin(h);
  assert.equal(h.call({ action: "importLegacyCertifications", token: admin.token }).ok, true);
  const seeded = h.call({ action: "listCertHome", token: admin.token });
  assert.equal(seeded.ok, true, seeded.message);
  const before = JSON.stringify(h.sheets.CertQuestions ? h.sheets.CertQuestions._rows : []);
  const preview = h.call({
    action: "listCertHome",
    token: admin.token,
    viewAs: { role: "trainer", stores: ["WZ"] },
  });
  assert.equal(preview.ok, true, preview.message);
  assert.deepEqual(preview.stores.map((store) => store.code), ["WZ"]);
  assert.equal((preview.templates || []).length > 0, true);
  assert.equal(JSON.stringify(h.sheets.CertQuestions ? h.sheets.CertQuestions._rows : []), before);
  const managerPreview = h.call({
    action: "listCertHome",
    token: admin.token,
    viewAs: { role: "manager", stores: ["WPR"] },
  });
  assert.equal(managerPreview.ok, true, managerPreview.message);
});

test("an older home load cannot paint over the Home screen after View as changes", async () => {
  installDom();
  const root = document.createElement("div");
  document.body.appendChild(root);
  let release;
  const slow = new Promise((resolve) => { release = resolve; });
  const storage = memory();
  const first = renderHome(root, {
    api: async () => slow,
    storage,
    user: { email: "cassidy@example.com", name: "Cassidy", role: "admin", admin: true },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    canTodos: true,
    canCerts: true,
    canLogs: false,
    canIssues: false,
    canAudits: true,
  });
  invalidateHome();
  const second = renderHome(root, {
    api: async () => ({
      ok: true,
      home: {
        paused: [],
        todos: [{ todoId: "t-wz", title: "WZ trainer task", store: "WZ", status: "todo" }],
        sessions: [],
        logs: [],
        pastDue: null,
        issues: [],
      },
    }),
    storage,
    user: { email: "view-as@b6.invalid", name: "Trainer", role: "trainer", storeRoles: { WZ: "trainer" } },
    stores: [{ code: "WZ", label: "Ziggi's Wentzville" }],
    canTodos: false,
    canCerts: true,
    canLogs: true,
    canIssues: false,
    canAudits: false,
  });
  release({
    ok: true,
    home: {
      paused: [],
      todos: [{ todoId: "t-admin", title: "Admin leftover task", store: "WPR", status: "todo" }],
      sessions: [],
      logs: [],
      pastDue: null,
      issues: [],
    },
  });
  await first;
  await second;
  assert.equal(root.textContent.includes("Admin leftover task"), false);
  assert.match(root.textContent, /Trainer/);
});

test("Start Certification paints from the loaded list instead of staying on Loading", async () => {
  installDom();
  globalThis.localStorage = memory();
  globalThis.sessionStorage = memory();
  const root = document.createElement("div");
  root.id = "certsBox";
  document.body.appendChild(root);
  const trainer = {
    userId: "view-as-role",
    email: "view-as@b6.invalid",
    name: "Trainer",
    role: "trainer",
    storeRoles: { WZ: "trainer" },
  };
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  let calls = 0;
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    calls += 1;
    if (body.action === "listCertHome" && calls === 1) {
      return {
        text: async () => JSON.stringify({
          ok: true,
          today: "2026-12-21",
          certifierName: "Trainer",
          stores: [{ code: "WZ", label: "Ziggi's Wentzville", role: "trainer" }],
          templates: [{ certId: "zig-1", name: "Ziggi's Barista", questionCount: 2 }],
          sessions: [],
        }),
      };
    }
    if (body.action === "listCertHome") {
      const data = await pending;
      return { text: async () => JSON.stringify(data) };
    }
    return { text: async () => JSON.stringify({ ok: true }) };
  };
  clearCertViewCache();
  await renderCerts({ certScreen: "list" }, trainer);
  const start = renderCerts({ certScreen: "start" }, trainer);
  await settle();
  assert.equal(root.textContent.includes("Loading"), false);
  assert.match(root.textContent, /Start certification/);
  assert.match(root.textContent, /Ziggi's Barista/);
  assert.equal(root.textContent.includes("Needs Retake"), false);
  release({
    ok: true,
    today: "2026-12-21",
    certifierName: "Trainer",
    stores: [{ code: "WZ", label: "Ziggi's Wentzville", role: "trainer" }],
    templates: [{ certId: "zig-1", name: "Ziggi's Barista", questionCount: 2 }],
    sessions: [],
  });
  await start;
  assert.equal(root.textContent.includes("Loading"), false);
  assert.match(root.textContent, /Begin/);
});

test("Mark resolved clears Saving without waiting on a history reload", async () => {
  installDom();
  globalThis.localStorage = memory();
  const root = document.createElement("div");
  root.id = "logsRoot";
  document.body.appendChild(root);
  const manager = {
    email: "morgan@example.com",
    name: "Morgan",
    role: "manager",
    storeRoles: { WPR: "manager" },
  };
  const calls = [];
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push(body.action);
    if (body.action === "listLogReport") {
      return {
        text: async () => JSON.stringify({
          ok: true,
          from: "2026-12-21",
          to: "2026-12-21",
          stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
          templates: [],
          summary: [],
          followUps: [{
            answerId: "ans-1",
            label: "Soup",
            reading: "120",
            store: "WPR",
            dayKey: "2026-12-21T00:00:00.000Z",
            templateName: "Temps",
            correctiveNote: "Moved",
          }],
          wasteDays: [],
          wasteLabel: "$0.00",
          issues: [],
          entries: [],
        }),
      };
    }
    if (body.action === "resolveLogFollowUp") {
      return { text: async () => JSON.stringify({ ok: true, answerId: "ans-1", followUps: [] }) };
    }
    return { text: async () => JSON.stringify({ ok: true }) };
  };
  await renderLogs(
    { name: "logs-history", store: "WPR", from: "2026-12-21", to: "2026-12-21" },
    manager,
    { stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }], storage: memory() },
  );
  const button = root.querySelectorAll("button").find((item) => item.textContent === "Mark resolved");
  assert.ok(button);
  button.click();
  await settle();
  assert.equal(root.textContent.includes("Saving"), false);
  assert.equal(root.textContent.includes("Mark resolved"), false);
  assert.equal(calls.filter((action) => action === "listLogReport").length, 1);
  assert.equal(calls.includes("resolveLogFollowUp"), true);
});

test("the QR landing picker asks openLog and hides the other brand's stores", async () => {
  installDom();
  const root = document.createElement("div");
  root.id = "logsRoot";
  document.body.appendChild(root);
  globalThis.history = { replaceState() {} };
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    if (body.action === "openLog" && !body.store) {
      return {
        text: async () => JSON.stringify({
          ok: true,
          pickStore: true,
          template: {
            templateId: "zig-open",
            name: "Ziggi's Opening",
            appliesTo: "ZIGGIS",
            appliesStores: ["WZ", "SPZ"],
          },
          stores: [
            { code: "WZ", label: "Ziggi's Wentzville" },
            { code: "SPZ", label: "Ziggi's St. Peters" },
          ],
        }),
      };
    }
    return { text: async () => JSON.stringify({ ok: false, message: "unexpected" }) };
  };
  await renderLogs(
    { name: "logs-open", templateId: "zig-open" },
    { email: "cassidy@example.com", role: "admin", admin: true, storeRoles: {} },
    {
      stores: [
        { code: "WPR", label: "Pizza Ranch Wentzville" },
        { code: "CPR", label: "Pizza Ranch Cottleville" },
        { code: "WZ", label: "Ziggi's Wentzville" },
        { code: "SPZ", label: "Ziggi's St. Peters" },
      ],
      storage: memory(),
    },
  );
  assert.match(root.textContent, /Which store/);
  assert.match(root.textContent, /WZ/);
  assert.match(root.textContent, /SPZ/);
  assert.equal(root.textContent.includes("WPR"), false);
  assert.equal(root.textContent.includes("CPR"), false);
});
