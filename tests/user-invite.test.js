import test from "node:test";
import assert from "node:assert/strict";
import { createHarness, objectsFrom } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import {
  addUserInviteNote,
  lastSignedInLabel,
  renderPeople,
  resendInviteConfirm,
  resendInviteNote,
} from "../js/users.js";

const LOOKALIKE = /[0O1lI]/;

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
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville", canEdit: true }],
  };
}

function person(extra) {
  return Object.assign({
    userId: "sam-1",
    name: "Sam Ortiz",
    email: "sam@example.com",
    active: true,
    hasPassword: true,
    storeRoles: { WPR: "team" },
  }, extra || {});
}

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 30));
}

async function submit(form) {
  form.dispatchEvent({ type: "submit", preventDefault() {} });
  await settle();
}

function passwordInput(form) {
  return form.querySelectorAll("input").find((input) => input.placeholder === "Temporary password (10+ characters)");
}

test("adding a user without a password generates a temporary one and emails the invite", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const added = h.call({
    action: "addUser",
    token: admin.token,
    name: "Pat Lee",
    email: "pat@example.com",
    generate_temp_password: true,
    storeRoles: { WPR: "team" },
  });
  assert.equal(added.ok, true, added.message);
  assert.equal(added.user.mustChangePassword, true);
  assert.equal(added.invite_sent, true);
  assert.equal(added.invite_error, "");
  assert.equal(added.temporaryPassword.length, 12);
  assert.equal(LOOKALIKE.test(added.temporaryPassword), false);
  assert.equal(added.user.passwordHash, undefined);
  const sheetText = JSON.stringify(h.sheets.Users._rows);
  assert.equal(sheetText.includes(added.temporaryPassword), false);

  const login = h.call({ action: "login", email: "pat@example.com", password: added.temporaryPassword });
  assert.equal(login.ok, true, login.message);
  assert.equal(login.mustChangePassword, true);

  assert.equal(h.emails.length, 1);
  const mail = h.emails[0];
  assert.equal(mail.to, "pat@example.com");
  assert.equal(mail.subject, "Welcome to the B6 Management App — Your Login Info");
  assert.match(mail.body, /Welcome to the B6 Management App/);
  assert.match(mail.body, /https:\/\/app\.b6management\.com\//);
  assert.match(mail.body, /Username: pat@example.com/);
  assert.match(mail.body, new RegExp("Temporary password: " + added.temporaryPassword));
  assert.match(mail.body, /Open the app link on your phone, tablet, or computer/);
  assert.match(mail.body, /Sign in using your username and temporary password/);
  assert.match(mail.body, /choose your own permanent password/);
  assert.match(mail.body, /bookmark it or add it to your home screen/);
  assert.match(mail.htmlBody, /https:\/\/app\.b6management\.com\//);
  assert.match(mail.htmlBody, /pat@example.com/);
  assert.match(mail.htmlBody, new RegExp(added.temporaryPassword));
});

test("a missing password still generates one, and a chosen password is validated and used", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const generated = h.call({
    action: "addUser",
    token: admin.token,
    name: "Riley",
    email: "riley@example.com",
    storeRoles: { WPR: "trainer" },
  });
  assert.equal(generated.ok, true, generated.message);
  assert.equal(generated.temporaryPassword.length >= 10, true);
  assert.equal(LOOKALIKE.test(generated.temporaryPassword), false);
  assert.equal(generated.user.mustChangePassword, true);

  const short = h.call({
    action: "addUser",
    token: admin.token,
    name: "Sam",
    email: "sam@example.com",
    generate_temp_password: false,
    password: "short",
    storeRoles: { WPR: "team" },
  });
  assert.equal(short.ok, false);
  assert.equal(short.error, "bad-password");
  assert.equal(userRow(h, "sam@example.com"), undefined);

  const custom = h.call({
    action: "addUser",
    token: admin.token,
    name: "Sam",
    email: "sam@example.com",
    generate_temp_password: false,
    password: "chosen-temp-1",
    storeRoles: { WPR: "team" },
  });
  assert.equal(custom.ok, true, custom.message);
  assert.equal(custom.temporaryPassword, undefined);
  assert.equal(custom.user.mustChangePassword, true);
  assert.equal(custom.invite_sent, true);
  const signed = h.call({ action: "login", email: "sam@example.com", password: "chosen-temp-1" });
  assert.equal(signed.ok, true, signed.message);
  assert.match(h.emails[h.emails.length - 1].body, /Temporary password: chosen-temp-1/);
});

test("invite email failure still adds the user and reports invite_sent false", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  h.failMail("mailbox unavailable\nstack line");
  const added = h.call({
    action: "addUser",
    token: admin.token,
    name: "Pat Lee",
    email: "pat@example.com",
    generate_temp_password: true,
    storeRoles: { WPR: "team" },
  });
  assert.equal(added.ok, true, added.message);
  assert.equal(added.invite_sent, false);
  assert.equal(added.invite_error, "mailbox unavailable");
  assert.doesNotMatch(added.invite_error, /stack/);
  assert.ok(userRow(h, "pat@example.com"));
  assert.equal(h.emails.length, 0);
  const note = addUserInviteNote(added, "Pat Lee", "pat@example.com");
  assert.equal(note.warning, true);
  assert.match(note.text, /Pat Lee was added/);
  assert.match(note.text, /invite email could not be sent to pat@example.com/);
  assert.match(note.text, new RegExp(added.temporaryPassword));
});

test("resend invite replaces the password, emails the same welcome, and stays permission-gated", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const added = h.call({
    action: "addUser",
    token: admin.token,
    name: "Pat Lee",
    email: "pat@example.com",
    password: "first-temp-1",
    mustChangePassword: false,
    storeRoles: { WPR: "team" },
  });
  assert.equal(added.ok, true, added.message);
  h.emails.length = 0;

  const resent = h.call({
    action: "resendUserInvite",
    token: admin.token,
    userId: added.user.userId,
  });
  assert.equal(resent.ok, true, resent.message);
  assert.equal(resent.invite_sent, true);
  assert.equal(resent.invite_error, "");
  assert.equal(resent.temporaryPassword.length, 12);
  assert.equal(LOOKALIKE.test(resent.temporaryPassword), false);
  assert.equal(resent.user.mustChangePassword, true);
  assert.equal(JSON.stringify(h.sheets.Users._rows).includes(resent.temporaryPassword), false);

  const oldLogin = h.call({ action: "login", email: "pat@example.com", password: "first-temp-1" });
  assert.equal(oldLogin.ok, false);
  const newLogin = h.call({ action: "login", email: "pat@example.com", password: resent.temporaryPassword });
  assert.equal(newLogin.ok, true, newLogin.message);
  assert.equal(newLogin.mustChangePassword, true);

  assert.equal(h.emails.length, 1);
  assert.equal(h.emails[0].to, "pat@example.com");
  assert.equal(h.emails[0].subject, "Welcome to the B6 Management App — Your Login Info");
  assert.match(h.emails[0].body, /Username: pat@example.com/);
  assert.match(h.emails[0].body, new RegExp("Temporary password: " + resent.temporaryPassword));
  assert.match(h.emails[0].body, /How to start/);

  const brian = h.call({
    action: "addUser",
    token: admin.token,
    name: "Brian",
    email: "brian@example.com",
    password: "brian-stable",
    mustChangePassword: false,
    role: "manager",
    store: "WPR",
  });
  const manager = h.call({ action: "login", email: "brian@example.com", password: "brian-stable" });
  const denied = h.call({ action: "resendUserInvite", token: manager.token, userId: added.user.userId });
  assert.equal(denied.error, "forbidden");
  assert.equal(brian.ok, true, brian.message);

  h.failMail("quota exceeded");
  const failed = h.call({
    action: "resendUserInvite",
    token: admin.token,
    userId: added.user.userId,
  });
  assert.equal(failed.ok, true, failed.message);
  assert.equal(failed.invite_sent, false);
  assert.equal(failed.invite_error, "quota exceeded");
  const warning = resendInviteNote(failed, "pat@example.com");
  assert.equal(warning.warning, true);
  assert.match(warning.text, /invite email could not be sent to pat@example.com/);
});

test("a successful sign-in stamps last_login_at, and View as does not", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-12-22T00:30:00.000Z";
  const admin = bootAdmin(h);
  const added = h.call({
    action: "addUser",
    token: admin.token,
    name: "Pat Lee",
    email: "pat@example.com",
    password: "pat-temp-11",
    mustChangePassword: false,
    storeRoles: { WPR: "team" },
  });
  assert.equal(added.user.last_login_at, "");
  const listedBefore = h.call({ action: "listUsers", token: admin.token });
  const before = listedBefore.users.find((row) => row.email === "pat@example.com");
  assert.equal(before.last_login_at, "");
  assert.equal(lastSignedInLabel(before), "Never signed in");

  const failed = h.call({ action: "login", email: "pat@example.com", password: "wrong-password" });
  assert.equal(failed.ok, false);
  assert.equal(userRow(h, "pat@example.com").last_login_at, "");

  const signed = h.call({ action: "login", email: "pat@example.com", password: "pat-temp-11" });
  assert.equal(signed.ok, true, signed.message);
  assert.equal(userRow(h, "pat@example.com").last_login_at, "2026-12-22T00:30:00.000Z");

  const listed = h.call({ action: "listUsers", token: admin.token });
  const pat = listed.users.find((row) => row.email === "pat@example.com");
  assert.equal(pat.last_login_at, "2026-12-22T00:30:00.000Z");
  assert.equal(lastSignedInLabel(pat), "Last signed in: Dec 21, 2026 · 6:30 PM");

  h.context.B6_TEST_NOW = "2026-12-22T01:00:00.000Z";
  const adminLogin = h.call({ action: "login", email: "cassidy@example.com", password: "correct-horse" });
  assert.equal(adminLogin.ok, true, adminLogin.message);
  const adminStamp = userRow(h, "cassidy@example.com").last_login_at;
  h.context.B6_TEST_NOW = "2026-12-22T02:00:00.000Z";
  const preview = h.call({
    action: "me",
    token: adminLogin.token,
    viewAs: { userId: added.user.userId },
  });
  assert.equal(preview.ok, true, preview.message);
  assert.equal(userRow(h, "pat@example.com").last_login_at, "2026-12-22T00:30:00.000Z");
  assert.equal(userRow(h, "cassidy@example.com").last_login_at, adminStamp);
});

test("the add form generates by default, and Users shows last sign-in plus Resend invite", async () => {
  const doc = installDom();
  const calls = [];
  const request = async (action, payload) => {
    calls.push({ action, payload });
    if (action === "addUser") {
      return { ok: true, invite_sent: true, user: { email: payload.email } };
    }
    if (action === "resendUserInvite") {
      return { ok: true, invite_sent: true, user: { email: "sam@example.com" } };
    }
    return { ok: true };
  };
  const box = doc.createElement("div");
  doc.body.appendChild(box);
  renderPeople(box, {
    editor: editor(),
    users: [
      person({ last_login_at: "2026-12-22T00:30:00.000Z" }),
      person({ userId: "pat-1", name: "Pat Lee", email: "pat@example.com", last_login_at: "" }),
    ],
  }, async () => {}, { request });

  const form = box.querySelector("form");
  const radios = form.querySelectorAll("input").filter((input) => input.type === "radio");
  const generate = radios.find((input) => input.value === "generate");
  const choose = radios.find((input) => input.value === "choose");
  const password = passwordInput(form);
  assert.equal(generate.checked, true);
  assert.match(form.textContent, /Generate a temporary password/);
  assert.match(form.textContent, /Choose a temporary password/);
  assert.equal(password.parentElement.hidden, true);

  form.querySelectorAll("input").forEach((input) => {
    if (input.placeholder === "Name") input.value = "Pat Lee";
    if (input.placeholder === "Email") input.value = "pat@example.com";
  });
  await submit(form);
  assert.equal(calls[0].action, "addUser");
  assert.equal(calls[0].payload.generate_temp_password, true);
  assert.equal(Object.prototype.hasOwnProperty.call(calls[0].payload, "password"), false);
  assert.match(doc.getElementById("userStatus").textContent, /Pat Lee was added/);
  assert.match(doc.getElementById("userStatus").textContent, /invite email was sent to pat@example.com/);

  choose.checked = true;
  choose.dispatchEvent({ type: "change" });
  assert.equal(password.parentElement.hidden, false);
  password.value = "chosen-temp-1";
  form.querySelectorAll("input").forEach((input) => {
    if (input.placeholder === "Name") input.value = "Sam Ortiz";
    if (input.placeholder === "Email") input.value = "sam@example.com";
  });
  await submit(form);
  assert.equal(calls[1].payload.generate_temp_password, false);
  assert.equal(calls[1].payload.password, "chosen-temp-1");

  const cards = box.querySelectorAll(".card");
  const samCard = Array.from(cards).find((card) => /sam@example.com/.test(card.textContent) && /Resend invite/.test(card.textContent));
  const patCard = Array.from(cards).find((card) => /pat@example.com/.test(card.textContent) && /Never signed in/.test(card.textContent));
  assert.ok(samCard);
  assert.match(samCard.textContent, /Last signed in: Dec 21, 2026 · 6:30 PM/);
  assert.ok(patCard);

  const confirmMessages = [];
  globalThis.window = {
    confirm(message) {
      confirmMessages.push(message);
      return true;
    },
  };
  const resend = Array.from(samCard.querySelectorAll("button")).find((button) => button.textContent === "Resend invite");
  resend.click();
  await settle();
  assert.equal(confirmMessages[0], resendInviteConfirm("Sam Ortiz"));
  assert.equal(calls[2].action, "resendUserInvite");
  assert.equal(calls[2].payload.userId, "sam-1");
  assert.match(doc.getElementById("user-note-sam-1").textContent, /Invite resent to sam@example.com/);
});

test("View as hides Resend invite, and a failed invite shows a warning", async () => {
  const doc = installDom();
  const box = doc.createElement("div");
  doc.body.appendChild(box);
  renderPeople(box, {
    editor: editor(),
    users: [person()],
  }, async () => {}, {
    viewingAs: true,
    request: async () => ({ ok: true }),
  });
  const resend = Array.from(box.querySelectorAll("button")).find((button) => button.textContent === "Resend invite");
  assert.equal(resend.hidden, true);
  assert.equal(resend.disabled, true);

  doc.body.textContent = "";
  const warnBox = doc.createElement("div");
  doc.body.appendChild(warnBox);
  renderPeople(warnBox, { editor: editor(), users: [] }, async () => {}, {
    request: async () => ({
      ok: true,
      invite_sent: false,
      invite_error: "mailbox unavailable",
      temporaryPassword: "Abcd2345Wxyz",
      user: { email: "pat@example.com" },
    }),
  });
  const form = warnBox.querySelector("form");
  form.querySelectorAll("input").forEach((input) => {
    if (input.placeholder === "Name") input.value = "Pat Lee";
    if (input.placeholder === "Email") input.value = "pat@example.com";
  });
  await submit(form);
  const status = doc.getElementById("userStatus");
  assert.equal(status.className, "warning");
  assert.match(status.textContent, /could not be sent to pat@example.com/);
  assert.match(status.textContent, /Abcd2345Wxyz/);
});
