import test from "node:test";
import assert from "node:assert/strict";
import { createHarness, objectsFrom } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import { grantableCapabilities } from "../js/roles.js";
import { renderPeople } from "../js/users.js";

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

function userRow(h, email) {
  return objectsFrom(h.sheets.Users).find((row) => String(row.email).toLowerCase() === email);
}

function editor() {
  return {
    admin: true,
    userId: "admin-1",
    grantablePermissions: grantableCapabilities({ admin: true, role: "admin" }),
    stores: [
      { code: "WPR", label: "Pizza Ranch Wentzville", canEdit: true },
      { code: "CPR", label: "Pizza Ranch Cottleville", canEdit: true },
      { code: "WZ", label: "Ziggi's Wentzville", canEdit: true },
      { code: "SPZ", label: "Ziggi's St. Peters", canEdit: true },
    ],
  };
}

function mount(users, request) {
  const doc = installDom();
  const box = doc.createElement("div");
  doc.body.appendChild(box);
  renderPeople(box, { editor: editor(), users: users || [] }, async () => {}, {
    request: request || (async () => ({ ok: true, invite_sent: true })),
  });
  return { doc, box, form: box.querySelector("form") };
}

function storeSection(form) {
  return form.querySelector(".store-role-section");
}

function storeSelects(form) {
  return ["WPR", "CPR", "WZ", "SPZ"].map((code) => form.querySelector("select[data-store=\"" + code + "\"]"));
}

function setAdmin(box, on) {
  box.checked = on;
  box.dispatchEvent({ type: "change" });
}

function badgeTexts(card) {
  return Array.from(card.querySelectorAll(".role-badge")).map((badge) => badge.textContent.replace(/\s+/g, " ").trim());
}

function personCard(box, email) {
  return Array.from(box.querySelectorAll(".card")).find((card) => {
    return card.textContent.indexOf(email) !== -1 && card.querySelector(".role-badges");
  });
}

async function submit(form) {
  form.dispatchEvent({ type: "submit", preventDefault() {} });
  await new Promise((resolve) => setTimeout(resolve, 20));
}

test("checking Admin on Add someone hides and clears the store dropdowns and submits no store levels", async () => {
  const calls = [];
  const { form } = mount([], async (action, payload) => {
    calls.push({ action, payload });
    return { ok: true, invite_sent: true, user: { email: payload.email, name: payload.name } };
  });
  const section = storeSection(form);
  assert.equal(section.hidden, false);
  assert.match(section.textContent, /What they can do at each store/);
  assert.match(form.textContent, /Admin can open every store, checklists, and people/);
  assert.equal(form.textContent.includes("Store levels stay on the account"), false);

  form.querySelector("#new-user-store-WPR").value = "gm";
  form.querySelector("#new-user-store-CPR").value = "manager";
  setAdmin(form.querySelector("#newUserAdmin"), true);

  assert.equal(section.hidden, true);
  storeSelects(form).forEach((select) => {
    assert.equal(select.value, "");
    assert.equal(select.disabled, true);
    assert.equal(select.tabIndex, -1);
  });
  const tabbableStores = storeSelects(form).filter((select) => !select.disabled && select.tabIndex >= 0 && !section.hidden);
  assert.equal(tabbableStores.length, 0);

  const permissions = form.querySelector(".custom-permissions");
  assert.equal(permissions.hidden, false);
  permissions.open = true;
  assert.ok(permissions.querySelectorAll("input[data-cap]").length > 0);
  const builder = permissions.querySelector('input[data-cap="builder"]');
  assert.equal(builder.checked, true);

  form.querySelector("#newUserName").value = "Abbey Stone";
  form.querySelector("#newUserEmail").value = "abbey@example.com";
  await submit(form);
  assert.equal(calls[0].action, "addUser");
  assert.equal(calls[0].payload.admin, true);
  assert.deepEqual(calls[0].payload.storeRoles, {});
});

test("unchecking Admin on Add someone shows the store dropdowns again empty", () => {
  const { form } = mount();
  form.querySelector("#new-user-store-WZ").value = "trainer";
  setAdmin(form.querySelector("#newUserAdmin"), true);
  setAdmin(form.querySelector("#newUserAdmin"), false);
  const section = storeSection(form);
  assert.equal(section.hidden, false);
  assert.match(section.textContent, /What they can do at each store/);
  storeSelects(form).forEach((select) => {
    assert.equal(select.value, "");
    assert.equal(select.disabled, false);
    assert.equal(select.tabIndex, 0);
  });
});

test("opening Edit access for an existing Admin hides the store section even when leftover store levels are still saved", async () => {
  const calls = [];
  const { box } = mount([{
    userId: "abbey-1",
    name: "Abbey Stone",
    email: "abbey@example.com",
    active: true,
    hasPassword: true,
    admin: true,
    role: "admin",
    storeRoles: { WPR: "gm", CPR: "gm", WZ: "gm", SPZ: "gm" },
    extraPermissions: [],
    removedPermissions: [],
  }], async (action, payload) => {
    calls.push({ action, payload });
    return { ok: true };
  });

  const card = personCard(box, "abbey@example.com");
  assert.deepEqual(badgeTexts(card), ["Admin"]);
  assert.equal(card.querySelector(".role-badges").textContent.includes("WPR"), false);
  assert.equal(card.querySelector(".role-badges").textContent.includes("Senior Management"), false);

  const edit = Array.from(card.querySelectorAll("button")).find((button) => button.textContent === "Edit access");
  edit.click();
  const panel = card.querySelector("form");
  assert.equal(panel.hidden, false);
  assert.match(panel.textContent, /Admin can open every store, checklists, and people/);
  assert.equal(panel.textContent.includes("Store levels stay on the account"), false);
  const section = storeSection(panel);
  assert.equal(section.hidden, true);
  storeSelects(panel).forEach((select) => {
    assert.equal(select.value, "");
    assert.equal(select.disabled, true);
  });

  const adminBox = panel.querySelector("#user-admin-abbey-1");
  assert.equal(adminBox.checked, true);
  setAdmin(adminBox, false);
  assert.equal(section.hidden, false);
  storeSelects(panel).forEach((select) => {
    assert.equal(select.value, "");
    assert.equal(select.disabled, false);
  });
  setAdmin(adminBox, true);
  assert.equal(section.hidden, true);

  await submit(panel);
  assert.equal(calls[0].action, "updateUser");
  assert.equal(calls[0].payload.admin, true);
  assert.deepEqual(calls[0].payload.storeRoles, {});
});

test("an Admin with custom permissions shows Admin and Custom, never store pills", () => {
  const { box } = mount([
    {
      userId: "kevin-1",
      name: "Kevin",
      email: "kevin@example.com",
      active: true,
      hasPassword: true,
      admin: true,
      role: "admin",
      storeRoles: {},
    },
    {
      userId: "abbey-1",
      name: "Abbey Stone",
      email: "abbey@example.com",
      active: true,
      hasPassword: true,
      admin: true,
      role: "admin",
      storeRoles: { WPR: "gm", CPR: "gm", WZ: "gm", SPZ: "gm" },
      extraPermissions: [],
      removedPermissions: ["builder"],
    },
    {
      userId: "brian-1",
      name: "Brian",
      email: "brian@example.com",
      active: true,
      hasPassword: true,
      storeRoles: { WPR: "manager" },
    },
  ]);
  assert.deepEqual(badgeTexts(personCard(box, "kevin@example.com")), ["Admin"]);
  assert.deepEqual(badgeTexts(personCard(box, "abbey@example.com")), ["Admin", "Custom"]);
  const brian = badgeTexts(personCard(box, "brian@example.com"));
  assert.equal(brian.some((text) => text.indexOf("WPR") !== -1), true);
  assert.equal(brian.indexOf("Admin"), -1);
});

test("addUser and updateUser clear store_roles when admin is true, and an Admin still opens every store", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const added = h.call({
    action: "addUser",
    token: admin.token,
    name: "Abbey Stone",
    email: "abbey@example.com",
    password: "shared-secret",
    mustChangePassword: false,
    admin: true,
    storeRoles: { WPR: "gm", CPR: "gm", WZ: "gm", SPZ: "gm" },
  });
  assert.equal(added.ok, true, added.message);
  assert.equal(added.user.admin, true);
  assert.equal(added.user.role, "admin");
  assert.deepEqual(added.user.storeRoles, {});
  assert.equal(String(userRow(h, "abbey@example.com").store_roles || ""), "");
  assert.equal(userRow(h, "abbey@example.com").store, "ALL");
  assert.equal(userRow(h, "abbey@example.com").role, "admin");

  const login = h.call({ action: "login", email: "abbey@example.com", password: "shared-secret" });
  assert.equal(login.ok, true, login.message);
  assert.equal(login.user.admin, true);
  assert.deepEqual(login.user.storeRoles, {});
  assert.deepEqual(login.stores.map((store) => store.code), ["WPR", "CPR", "WZ", "SPZ"]);
  assert.equal(h.call({ action: "getBuilderHome", token: login.token }).ok, true);
  const todos = h.call({ action: "listTodoCreateForm", token: login.token });
  assert.equal(todos.ok, true, todos.message);
  assert.deepEqual(todos.stores.map((store) => store.code), ["WPR", "CPR", "WZ", "SPZ"]);

  const hired = h.call({
    action: "addUser",
    token: admin.token,
    name: "Riley",
    email: "riley@example.com",
    password: "shared-secret",
    mustChangePassword: false,
    storeRoles: { WPR: "gm", CPR: "manager" },
  });
  assert.equal(hired.ok, true, hired.message);
  const promoted = h.call({
    action: "updateUser",
    token: admin.token,
    userId: hired.user.userId,
    admin: true,
    storeRoles: { WPR: "gm" },
  });
  assert.equal(promoted.ok, true, promoted.message);
  assert.equal(promoted.user.admin, true);
  assert.deepEqual(promoted.user.storeRoles, {});
  assert.equal(String(userRow(h, "riley@example.com").store_roles || ""), "");
  assert.equal(userRow(h, "riley@example.com").role, "admin");
  assert.equal(userRow(h, "riley@example.com").store, "ALL");

  const listed = h.call({ action: "listUsers", token: admin.token });
  const abbey = listed.users.find((person) => person.email === "abbey@example.com");
  assert.deepEqual(abbey.storeRoles, {});
  const rileyAdmin = h.call({ action: "login", email: "riley@example.com", password: "shared-secret" });
  assert.equal(h.call({ action: "listUsers", token: rileyAdmin.token }).ok, true);
  ["WPR", "CPR", "WZ", "SPZ"].forEach((code) => {
    assert.equal(h.call({
      action: "listTemplatesForStore",
      token: rileyAdmin.token,
      store: code,
    }).ok, true);
  });
});
