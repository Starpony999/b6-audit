import test from "node:test";
import assert from "node:assert/strict";
import { installDom } from "./dom-harness.js";
import { renderSettings } from "../js/settings.js";
import { STORE_LEVELS } from "../js/roles.js";
import { writeScreenCache, clearScreenCaches } from "../js/screen-cache.js";
import { setToken } from "../js/api.js";
import { clearApiReadCache } from "../js/api-cache.js";

function memory() {
  const data = new Map();
  return {
    get length() { return data.size; },
    key: (i) => Array.from(data.keys())[i] ?? null,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
  };
}

function supportInnerHtml(node) {
  Object.defineProperty(node, "innerHTML", {
    configurable: true,
    set(value) {
      if (value === "") Array.prototype.slice.call(node.children).forEach((child) => node.removeChild(child));
    },
    get() { return ""; },
  });
}

function deferred() {
  let resolve;
  const promise = new Promise((res) => { resolve = res; });
  return { promise, resolve };
}

function json(body) {
  return { text: async () => JSON.stringify(body) };
}

installDom();
globalThis.localStorage = memory();
globalThis.sessionStorage = memory();
setToken("refresh-token");

const admin = {
  userId: "admin-1",
  name: "Cassidy",
  email: "cassidy@example.com",
  role: "admin",
  admin: true,
  mobile: "5550100",
};

test("Settings background redraw keeps a typed mobile number, View as search, and focus", () => {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const ctx = {
    user: admin,
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    storage: memory(),
    api() { return Promise.resolve({}); },
    canViewAs: true,
    levels: STORE_LEVELS,
    storeChoices: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    people: [{ userId: "brian-1", name: "Brian", email: "brian@example.com", active: true }],
  };
  renderSettings(root, ctx);
  const mobile = root.querySelector("#settingsMobile");
  mobile.value = "5550199";
  mobile.focus();
  renderSettings(root, ctx);
  assert.equal(root.querySelector("#settingsMobile").value, "5550199");
  assert.equal(document.activeElement, root.querySelector("#settingsMobile"));

  const viewRoot = document.createElement("div");
  document.body.appendChild(viewRoot);
  const viewCtx = Object.assign({}, ctx, { section: "view-as" });
  renderSettings(viewRoot, viewCtx);
  const search = viewRoot.querySelector("#viewAsSearch");
  search.value = "Bri";
  search.dispatchEvent({ type: "input" });
  search.focus();

  renderSettings(viewRoot, Object.assign({}, viewCtx, {
    people: [
      { userId: "brian-1", name: "Brian", email: "brian@example.com", active: true },
      { userId: "sam-1", name: "Sam", email: "sam@example.com", active: true },
    ],
  }));

  assert.equal(viewRoot.querySelector("#viewAsSearch").value, "Bri");
  assert.equal(document.activeElement, viewRoot.querySelector("#viewAsSearch"));
  assert.match(viewRoot.querySelector("#viewAsPeople").textContent, /Brian/);
  assert.equal(viewRoot.querySelector("#viewAsPeople").textContent.includes("Sam"), false);
});

test("Settings redraw keeps the selected company, View as role, and store boxes", () => {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const storage = memory();
  const ctx = {
    user: Object.assign({}, admin, {
      store: "ALL",
      homeLayoutConfig: {
        activeId: "scorecard",
        layouts: [{ id: "custom-morning", name: "Morning shift", starter: "today", widgets: [] }],
      },
    }),
    stores: [
      { code: "WPR", label: "Pizza Ranch Wentzville" },
      { code: "WZ", label: "Ziggi's Wentzville" },
    ],
    storage,
    api() { return Promise.resolve({}); },
    canViewAs: true,
    levels: STORE_LEVELS,
    storeChoices: [
      { code: "WPR", label: "Pizza Ranch Wentzville" },
      { code: "WZ", label: "Ziggi's Wentzville" },
    ],
    people: [{ userId: "brian-1", name: "Brian", email: "brian@example.com", active: true }],
  };
  renderSettings(root, ctx);
  const company = Array.from(root.querySelectorAll("input")).find((input) => input.name === "settingsCompany" && input.value === "ziggis");
  assert.ok(company, "company choices are on the main Settings page");
  company.checked = true;
  root.querySelector("#settingsMobile").value = "5550144";

  renderSettings(root, ctx);

  const checkedOn = (host, name, value) => Array.from(host.querySelectorAll("input")).some((input) => input.name === name && input.value === value && input.checked);
  assert.equal(checkedOn(root, "settingsCompany", "ziggis"), true);
  assert.equal(root.querySelector("#settingsMobile").value, "5550144");
  assert.equal(root.querySelector("#settings-layout"), null);

  const viewRoot = document.createElement("div");
  document.body.appendChild(viewRoot);
  const viewCtx = Object.assign({}, ctx, { section: "view-as" });
  renderSettings(viewRoot, viewCtx);
  const role = Array.from(viewRoot.querySelectorAll("input")).find((input) => input.name === "viewAsRole" && input.value === "manager");
  const store = Array.from(viewRoot.querySelectorAll("input")).find((input) => input.name === "viewAsStore" && input.value === "WZ");
  assert.ok(role && store, "View as choices are on the View as page");
  role.checked = true;
  store.checked = true;
  renderSettings(viewRoot, viewCtx);
  assert.equal(checkedOn(viewRoot, "viewAsRole", "manager"), true);
  assert.equal(checkedOn(viewRoot, "viewAsStore", "WZ"), true);
  assert.equal(checkedOn(viewRoot, "viewAsStore", "WPR"), false);
});

test("certification builder skips the background redraw after the editor is dirty", async () => {
  document.body.textContent = "";
  clearScreenCaches();
  clearApiReadCache();
  const root = document.createElement("div");
  root.id = "certBuilderBox";
  supportInnerHtml(root);
  document.body.appendChild(root);
  const first = {
    ok: true,
    templates: [{
      certId: "ranch-1",
      name: "Pizza Ranch Guest Attendant",
      active: true,
      questions: [{ questionId: "q1", question: "Greet the guest", answer: "Smile", needsText: false }],
    }],
  };
  writeScreenCache(admin, "certBuilder", first);
  const held = deferred();
  globalThis.fetch = async () => {
    await held.promise;
    return json(Object.assign({}, first, {
      templates: [Object.assign({}, first.templates[0], { name: "Updated name" })],
    }));
  };
  const { renderCertBuilder } = await import("../js/certs.js");
  const pending = renderCertBuilder({ certId: "ranch-1" }, admin);
  await Promise.resolve();
  const name = root.querySelector("#certName");
  assert.ok(name, "cached editor painted");
  name.value = "Still typing";
  name.dispatchEvent({ type: "input" });
  name.focus();
  held.resolve();
  await pending;
  assert.equal(root.querySelector("#certName").value, "Still typing");
  assert.equal(document.activeElement, root.querySelector("#certName"));
});

test("recurring to-dos skip the background redraw while an edit form is open", async () => {
  document.body.textContent = "";
  clearScreenCaches();
  clearApiReadCache();
  const root = document.createElement("div");
  supportInnerHtml(root);
  document.body.appendChild(root);
  const weekly = {
    scheduleId: "sched-week",
    kind: "task",
    title: "Weekly floors",
    details: "Sweep",
    stores: ["WPR"],
    frequency: "weekly",
    weekday: "1",
    dueInDays: 0,
    active: true,
  };
  const payload = {
    ok: true,
    schedules: [weekly],
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    templates: [],
    assignees: [],
  };
  writeScreenCache(admin, "schedules", payload);
  const held = deferred();
  globalThis.fetch = async () => {
    await held.promise;
    return json(Object.assign({}, payload, {
      schedules: [Object.assign({}, weekly, { title: "Server title" })],
    }));
  };
  const { renderRecurringTodos } = await import("../js/schedules.js");
  const pending = renderRecurringTodos(root, admin);
  await Promise.resolve();
  const edit = Array.from(root.querySelectorAll("button")).find((button) => button.textContent === "Edit");
  assert.ok(edit);
  edit.click();
  const title = Array.from(root.querySelectorAll("input")).find((input) => input.type === "text");
  title.value = "Typed title";
  title.focus();
  held.resolve();
  await pending;
  assert.match(root.textContent, /Edit repeating work/);
  const still = Array.from(root.querySelectorAll("input")).find((input) => input.type === "text");
  assert.equal(still.value, "Typed title");
});

test("builder checklists skip the background redraw while the email switch is focused", async () => {
  document.body.textContent = "";
  clearScreenCaches();
  clearApiReadCache();
  const root = document.createElement("div");
  root.id = "builderChecklistsRoot";
  supportInnerHtml(root);
  document.body.appendChild(root);
  const payload = {
    ok: true,
    incompleteChecklistEmails: false,
    templates: [{ templateId: "tpl-1", name: "Opening", appliesTo: "ALL", active: true, canEdit: true }],
  };
  writeScreenCache(admin, "logTemplates", payload);
  const held = deferred();
  globalThis.fetch = async () => {
    await held.promise;
    return json(Object.assign({}, payload, { incompleteChecklistEmails: true }));
  };
  const { renderBuilderChecklists } = await import("../js/logs.js");
  const pending = renderBuilderChecklists({ name: "builder-checklists" }, admin, { stores: [] });
  await Promise.resolve();
  const box = root.querySelector("#incompleteChecklistEmails");
  assert.ok(box, "cached checklist list painted");
  box.focus();
  held.resolve();
  await pending;
  assert.equal(document.activeElement, root.querySelector("#incompleteChecklistEmails"));
  assert.equal(root.querySelector("#incompleteChecklistEmails"), box, "same switch kept");
});
