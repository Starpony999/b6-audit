import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import {
  LOGIN_BUSY_LABEL,
  LOGIN_IDLE_LABEL,
  loginSubmitButton,
  resetLoginSubmit,
  restoreLoginSubmitForLoginScreen,
  submitLogin,
} from "../js/login-submit.js";

function read(rel) {
  return fs.readFileSync(new URL("../" + rel, import.meta.url), "utf8");
}

function add(parent, tag, attrs, text) {
  const el = document.createElement(tag);
  Object.keys(attrs || {}).forEach((name) => {
    if (name === "id") el.id = attrs[name];
    else if (name === "className") el.className = attrs[name];
    else el.setAttribute(name, attrs[name]);
  });
  if (text != null) el.textContent = text;
  parent.appendChild(el);
  return el;
}

function mountLoginForm() {
  const doc = installDom();
  resetLoginSubmit(doc);
  const form = add(doc.body, "form", { id: "loginForm" });
  const email = add(form, "input", { id: "loginEmail", type: "email" });
  const password = add(form, "input", { id: "loginPassword", type: "password" });
  const button = add(form, "button", { id: "loginSubmit", type: "submit" });
  add(button, "span", { className: "login-spinner", "aria-hidden": "true" });
  add(button, "span", { className: "login-submit-label" }, LOGIN_IDLE_LABEL);
  const status = add(form, "p", { id: "loginStatus" });
  resetLoginSubmit(doc);
  return { doc, form, email, password, button, status };
}

function statusSetter(doc) {
  return (id, message, isError) => {
    const el = doc.getElementById(id);
    if (!el) return;
    el.textContent = message || "";
    el.className = isError ? "error" : "muted";
  };
}

function submitEvent() {
  return {
    type: "submit",
    defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; },
  };
}

function assertBusy(button) {
  assert.equal(button.disabled, true);
  assert.equal(button.getAttribute("aria-busy"), "true");
  assert.equal(button.classList.contains("is-busy"), true);
  assert.equal(button.querySelector(".login-submit-label").textContent, LOGIN_BUSY_LABEL);
  assert.ok(button.querySelector(".login-spinner"));
}

function assertIdle(button) {
  assert.equal(button.disabled, false);
  assert.equal(button.getAttribute("aria-busy"), null);
  assert.equal(button.classList.contains("is-busy"), false);
  assert.equal(button.querySelector(".login-submit-label").textContent, LOGIN_IDLE_LABEL);
}

test("the logged-out Sign in button starts idle and the page wires the busy helpers", () => {
  const html = read("index.html");
  const login = html.slice(html.indexOf('id="view-login"'), html.indexOf('id="view-settings"'));
  assert.match(login, /id="loginSubmit"/);
  assert.match(login, /class="login-spinner"/);
  assert.match(login, /class="login-submit-label">Sign in</);
  const css = read("css/guest-home.css");
  assert.match(css, /@keyframes login-spin/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /login-spinner/);
  const app = read("js/app.js");
  assert.match(app, /submitLogin/);
  assert.match(app, /resetLoginSubmit\(document\)/);
  assert.match(app, /restoreLoginSubmitForLoginScreen\(document, !!state\.user\)/);
});

test("Sign in disables immediately, shows Signing in, and ignores a second submit", async () => {
  const ui = mountLoginForm();
  ui.email.value = "cassidy@example.com";
  ui.password.value = "correct-horse";
  let calls = 0;
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const deps = {
    document: ui.doc,
    setStatus: statusSetter(ui.doc),
    acceptSession() {},
    api: async () => {
      calls += 1;
      await pending;
      return { token: "t", user: { email: "cassidy@example.com" } };
    },
  };

  const first = submitLogin(submitEvent(), deps);
  assertBusy(ui.button);
  assert.equal(ui.doc.getElementById("loginStatus").textContent, "");
  assert.equal(ui.doc.getElementById("loginStatus").textContent.includes("Signing in"), false);
  await Promise.resolve();
  assert.equal(calls, 1);

  const second = await submitLogin(submitEvent(), deps);
  assert.equal(second.ignored, true);
  assert.equal(calls, 1);
  assertBusy(ui.button);

  release();
  const result = await first;
  assert.equal(result.ok, true);
  assert.equal(calls, 1);
});

test("while signing in, Signing in appears only in the button, not below it", async () => {
  const ui = mountLoginForm();
  ui.email.value = "cassidy@example.com";
  ui.password.value = "correct-horse";
  ui.status.textContent = "Email or password is wrong.";
  ui.status.className = "error";
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const first = submitLogin(submitEvent(), {
    document: ui.doc,
    setStatus: statusSetter(ui.doc),
    acceptSession() {},
    api: async () => {
      await pending;
      return { token: "t", user: { email: "cassidy@example.com" } };
    },
  });

  assertBusy(ui.button);
  assert.equal(ui.button.querySelector(".login-submit-label").textContent, "Signing in…");
  assert.equal(ui.status.textContent, "");
  assert.equal(ui.status.textContent.includes("Signing in"), false);
  const source = read("js/login-submit.js");
  assert.equal(source.includes('setStatus("loginStatus", "Signing in…"'), false);
  assert.match(source, /setStatus\("loginStatus", ""\)/);

  release();
  const result = await first;
  assert.equal(result.ok, true);
  assertBusy(ui.button);
  assert.equal(ui.status.textContent.includes("Signing in"), false);
});

test("missing email or password restores the Sign in button", async () => {
  const ui = mountLoginForm();
  ui.email.value = "";
  ui.password.value = "";
  let calls = 0;
  const result = await submitLogin(submitEvent(), {
    document: ui.doc,
    setStatus: statusSetter(ui.doc),
    acceptSession() { throw new Error("should not sign in"); },
    api: async () => {
      calls += 1;
      return {};
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "validation");
  assert.equal(calls, 0);
  assertIdle(ui.button);
  assert.equal(ui.doc.getElementById("loginStatus").textContent, "Enter your email and password.");
  assert.equal(ui.doc.getElementById("loginStatus").className, "error");
});

test("a wrong password or network error restores the Sign in button", async () => {
  const ui = mountLoginForm();
  ui.email.value = "cassidy@example.com";
  ui.password.value = "wrong-password";
  const bad = await submitLogin(submitEvent(), {
    document: ui.doc,
    setStatus: statusSetter(ui.doc),
    acceptSession() { throw new Error("should not sign in"); },
    api: async () => {
      const err = new Error("Email or password is wrong.");
      err.code = "bad-login";
      throw err;
    },
  });
  assert.equal(bad.ok, false);
  assertIdle(ui.button);
  assert.equal(ui.doc.getElementById("loginStatus").textContent, "Email or password is wrong.");
  assert.equal(ui.doc.getElementById("loginStatus").className, "error");

  ui.password.value = "correct-horse";
  const offline = await submitLogin(submitEvent(), {
    document: ui.doc,
    setStatus: statusSetter(ui.doc),
    acceptSession() { throw new Error("should not sign in"); },
    api: async () => {
      const err = new Error("Couldn't reach the audit service.");
      err.code = "offline";
      throw err;
    },
  });
  assert.equal(offline.ok, false);
  assertIdle(ui.button);
  assert.equal(ui.doc.getElementById("loginStatus").textContent, "Couldn't reach the audit service.");
});

test("a successful sign-in keeps the button busy, and signing out resets it", async () => {
  const ui = mountLoginForm();
  ui.email.value = "cassidy@example.com";
  ui.password.value = "correct-horse";
  let accepted = null;
  const result = await submitLogin(submitEvent(), {
    document: ui.doc,
    setStatus: statusSetter(ui.doc),
    acceptSession(data) { accepted = data; },
    api: async () => ({ token: "t", user: { email: "cassidy@example.com" } }),
  });
  assert.equal(result.ok, true);
  assert.equal(accepted.token, "t");
  assert.equal(ui.password.value, "");
  assertBusy(ui.button);

  restoreLoginSubmitForLoginScreen(ui.doc, true);
  assertBusy(ui.button);

  resetLoginSubmit(ui.doc);
  restoreLoginSubmitForLoginScreen(ui.doc, false);
  assertIdle(loginSubmitButton(ui.doc));
});
