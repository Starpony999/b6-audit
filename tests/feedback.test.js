import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHarness, objectsFrom } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import { canOpenScreen } from "../js/roles.js";
import { forcedSessionRoute, hashForRoute, routeFromHash } from "../js/routes.js";
import { renderSettings } from "../js/settings.js";
import {
  FEEDBACK_MAX_CHARS,
  FEEDBACK_TYPES,
  FEEDBACK_VIEW_AS_MESSAGE,
  feedbackUsername,
  renderFeedback,
} from "../js/feedback.js";

const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAA==";

function read(rel) {
  return fs.readFileSync(new URL("../" + rel, import.meta.url), "utf8");
}

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, value),
  };
}

function person(role, extras) {
  return Object.assign({
    role,
    name: role + " Person",
    email: role + "@example.com",
    username: role + "@example.com",
  }, extras || {});
}

function siteNavHtml(html) {
  const match = html.match(/<nav id="siteNav"[\s\S]*?<\/nav>/);
  return match ? match[0] : "";
}

function profileDropHtml(html) {
  const start = html.indexOf('<div class="profile-drop" id="profileDrop"');
  const end = html.indexOf('id="logoutBtn"');
  if (start === -1 || end === -1 || end <= start) return "";
  return html.slice(start, end);
}

function boot(h) {
  return h.call({
    action: "bootstrapAdmin",
    name: "Cassidy Hodgen",
    email: "cassidy@example.com",
    password: "correct-horse",
    passwordConfirm: "correct-horse",
    bootstrapSecret: "setup-phrase-for-tests-only",
    store: "ALL",
  });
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

function login(h, email, password) {
  const session = h.call({ action: "login", email, password: password || "shared-secret" });
  assert.equal(session.ok, true, session.message);
  return session;
}

test("Feedback has its own signed-in address", () => {
  assert.equal(routeFromHash("#/feedback").name, "feedback");
  assert.equal(hashForRoute({ name: "feedback" }), "#/feedback");
  assert.equal(canOpenScreen(person("team"), "feedback"), true);
  assert.equal(canOpenScreen(person("trainer"), "feedback"), true);
  assert.equal(canOpenScreen(person("manager"), "feedback"), true);
  assert.equal(canOpenScreen(person("gm"), "feedback"), true);
  assert.equal(canOpenScreen(person("admin"), "feedback"), true);
  assert.deepEqual(forcedSessionRoute(null, { name: "feedback" }), { name: "login", remember: true });
  const ready = { email: "team@example.com", avatarDataUrl: PHOTO, mustChangePassword: false };
  assert.equal(forcedSessionRoute(ready, { name: "feedback" }), null);
});

test("Feedback is linked only from the footer, profile menu, and Settings", () => {
  const html = read("index.html");
  const nav = siteNavHtml(html);
  const drop = profileDropHtml(html);
  const drawer = html.slice(html.indexOf('id="navDrawerNav"'), html.indexOf("</aside>"));
  const home = html.slice(html.indexOf('id="view-home"'), html.indexOf('id="view-templates"'));
  const footer = html.slice(html.indexOf('id="siteFooter"'), html.indexOf("</footer>", html.indexOf('id="siteFooter"')));

  assert.match(html, /id="view-feedback"/);
  assert.match(html, /id="feedbackRoot"/);
  assert.match(footer, /href="#\/feedback"/);
  assert.match(footer, />Feedback</);
  assert.match(footer, /href="faq\.html"/);
  assert.match(footer, />FAQ</);
  assert.match(drop, /href="#\/feedback"[^>]*>Feedback</);
  assert.doesNotMatch(nav, /feedback/i);
  assert.doesNotMatch(nav, /#\/feedback/);
  assert.doesNotMatch(drawer, /feedback/i);
  assert.doesNotMatch(home, /feedback/i);
  assert.doesNotMatch(read("js/home.js"), /feedback/i);
  assert.doesNotMatch(read("js/header-chrome.js"), /feedback/i);

  installDom();
  const root = document.createElement("div");
  document.body.appendChild(root);
  renderSettings(root, {
    user: person("team"),
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    storage: memory(),
    api() { return Promise.resolve({}); },
  });
  const card = root.querySelector("#settings-feedback");
  assert.ok(card);
  assert.equal(card.querySelector("h2").textContent, "Feedback");
  const link = card.querySelector('a[href="#/feedback"]');
  assert.ok(link);
  assert.equal(link.getAttribute("data-nav"), "feedback");
  assert.equal(link.textContent, "Send feedback");
});

test("the Feedback form shows the signed-in person and the four types", () => {
  installDom();
  const root = document.createElement("div");
  document.body.appendChild(root);
  renderFeedback(root, {
    user: { name: "Brian", email: "brian@example.com" },
    api() { return Promise.resolve({ ok: true }); },
  });
  assert.equal(feedbackUsername({ email: "brian@example.com" }), "brian@example.com");
  assert.match(root.querySelector("#feedbackIdentity").textContent, /brian@example.com/);
  const select = root.querySelector("#feedbackType");
  const options = Array.from(select.querySelectorAll("option")).map((option) => option.value).filter(Boolean);
  assert.deepEqual(options, FEEDBACK_TYPES);
  assert.deepEqual(FEEDBACK_TYPES, ["Suggestions", "Visual improvements", "Bugs", "Other"]);
  const text = root.querySelector("#feedbackText");
  assert.equal(text.tagName, "TEXTAREA");
  assert.equal(Number(text.rows), 7);
  assert.equal(text.required, true);
  assert.equal(select.required, true);
  assert.equal(root.querySelector("#feedbackSubmit").textContent, "Submit feedback");
});

test("empty or blank feedback stays on the page", async () => {
  installDom();
  const root = document.createElement("div");
  document.body.appendChild(root);
  let calls = 0;
  renderFeedback(root, {
    user: { email: "brian@example.com" },
    api() { calls += 1; return Promise.resolve({ ok: true }); },
  });
  const form = root.querySelector("#feedbackForm");
  form.dispatchEvent({ type: "submit", preventDefault() {}, target: form });
  await Promise.resolve();
  assert.equal(calls, 0);
  assert.match(root.querySelector("#feedbackStatus").textContent, /feedback type/i);

  root.querySelector("#feedbackType").value = "Bugs";
  root.querySelector("#feedbackText").value = "   ";
  form.dispatchEvent({ type: "submit", preventDefault() {}, target: form });
  await Promise.resolve();
  assert.equal(calls, 0);
  assert.match(root.querySelector("#feedbackStatus").textContent, /Write your feedback/);
});

test("submitting feedback shows a loading state, then thanks, and can send another", async () => {
  installDom();
  const root = document.createElement("div");
  document.body.appendChild(root);
  let resolveSend;
  const sent = [];
  renderFeedback(root, {
    user: { email: "brian@example.com" },
    api(action, payload) {
      sent.push({ action, payload });
      return new Promise((resolve) => { resolveSend = resolve; });
    },
  });
  root.querySelector("#feedbackType").value = "Suggestions";
  root.querySelector("#feedbackText").value = "  More ranch sauce  ";
  const form = root.querySelector("#feedbackForm");
  const pending = form.dispatchEvent({ type: "submit", preventDefault() {}, target: form });
  await Promise.resolve();
  assert.equal(root.querySelector("#feedbackSubmit").disabled, true);
  assert.equal(root.querySelector("#feedbackSubmit").textContent, "Sending…");
  assert.equal(root.querySelector("#feedbackStatus").textContent, "Sending…");
  resolveSend({ ok: true, id: "fb-1" });
  await pending;
  await Promise.resolve();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].action, "submitFeedback");
  assert.deepEqual(sent[0].payload, { feedbackType: "Suggestions", feedback: "More ranch sauce" });
  assert.equal(root.querySelector("#feedbackSuccess").hidden, false);
  assert.equal(root.querySelector("#feedbackCard").hidden, true);
  assert.match(root.querySelector("#feedbackSuccess").textContent, /Thanks! Your feedback was sent\./);
  root.querySelector("#feedbackAgain").click();
  assert.equal(root.querySelector("#feedbackSuccess").hidden, true);
  assert.equal(root.querySelector("#feedbackCard").hidden, false);
  assert.equal(root.querySelector("#feedbackType").value, "");
  assert.equal(root.querySelector("#feedbackText").value, "");
});

test("a failed send shows the error and leaves the form ready", async () => {
  installDom();
  const root = document.createElement("div");
  document.body.appendChild(root);
  renderFeedback(root, {
    user: { email: "brian@example.com" },
    api() { return Promise.reject(new Error("Sheet is busy.")); },
  });
  root.querySelector("#feedbackType").value = "Other";
  root.querySelector("#feedbackText").value = "The save failed.";
  const form = root.querySelector("#feedbackForm");
  form.dispatchEvent({ type: "submit", preventDefault() {}, target: form });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(root.querySelector("#feedbackStatus").textContent, "Sheet is busy.");
  assert.equal(root.querySelector("#feedbackStatus").className, "error");
  assert.equal(root.querySelector("#feedbackSubmit").disabled, false);
  assert.equal(root.querySelector("#feedbackSubmit").textContent, "Submit feedback");
});

test("View as disables Feedback and explains why", async () => {
  installDom();
  const root = document.createElement("div");
  document.body.appendChild(root);
  let calls = 0;
  renderFeedback(root, {
    user: { email: "brian@example.com" },
    viewingAs: { mode: "user" },
    api() { calls += 1; return Promise.resolve({ ok: true }); },
  });
  assert.equal(root.querySelector("#feedbackType").disabled, true);
  assert.equal(root.querySelector("#feedbackText").disabled, true);
  assert.equal(root.querySelector("#feedbackSubmit").disabled, true);
  assert.equal(root.querySelector("#feedbackIdentity").hidden, true);
  assert.doesNotMatch(root.textContent, /brian@example.com/);
  assert.equal(root.querySelector("#feedbackViewAsNote").textContent, FEEDBACK_VIEW_AS_MESSAGE);
  const form = root.querySelector("#feedbackForm");
  form.dispatchEvent({ type: "submit", preventDefault() {}, target: form });
  await Promise.resolve();
  assert.equal(calls, 0);
});

test("submitFeedback needs a session, a known type, and real text", () => {
  const h = createHarness();
  const admin = boot(h);
  assert.equal(admin.ok, true, admin.message);

  const signedOut = h.call({ action: "submitFeedback", feedbackType: "Bugs", feedback: "Broken" });
  assert.equal(signedOut.ok, false);
  assert.equal(signedOut.error, "unauthorized");

  const badType = h.call({
    action: "submitFeedback",
    token: admin.token,
    feedbackType: "suggestion",
    feedback: "Please add this.",
  });
  assert.equal(badType.ok, false);
  assert.equal(badType.error, "bad-request");

  const empty = h.call({
    action: "submitFeedback",
    token: admin.token,
    feedbackType: "Bugs",
    feedback: "   ",
  });
  assert.equal(empty.ok, false);
  assert.match(empty.message, /Write your feedback/);

  const tooLong = h.call({
    action: "submitFeedback",
    token: admin.token,
    feedbackType: "Other",
    feedback: "x".repeat(FEEDBACK_MAX_CHARS + 1),
  });
  assert.equal(tooLong.ok, false);
  assert.match(tooLong.message, /5000/);
  assert.equal(h.sheets.Feedback, undefined);
});

test("submitFeedback creates the Feedback tab and logs the signed-in person", () => {
  const h = createHarness();
  const admin = boot(h);
  addUser(h, admin.token, {
    name: "Brian Miller",
    email: "brian@example.com",
    role: "team",
    store: "WPR",
  });
  const session = login(h, "brian@example.com");
  const saved = h.call({
    action: "submitFeedback",
    token: session.token,
    feedbackType: "Visual improvements",
    feedback: "  Make the home cards easier to tap.  ",
    username: "spoofed",
    email: "spoof@example.com",
    name: "Not Brian",
    role: "admin",
  });
  assert.equal(saved.ok, true, saved.message);
  assert.ok(saved.id);
  assert.ok(saved.submittedAt);
  const rows = objectsFrom(h.sheets.Feedback);
  assert.deepEqual(Array.from(h.sheets.Feedback._rows[0]), [
    "id", "submittedAt", "username", "email", "name", "role", "feedbackType", "feedback",
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, saved.id);
  assert.equal(rows[0].submittedAt, saved.submittedAt);
  assert.equal(rows[0].username, "brian@example.com");
  assert.equal(rows[0].email, "brian@example.com");
  assert.equal(rows[0].name, "Brian Miller");
  assert.equal(rows[0].role, "team");
  assert.equal(rows[0].feedbackType, "Visual improvements");
  assert.equal(rows[0].feedback, "Make the home cards easier to tap.");

  const again = h.call({
    action: "submitFeedback",
    token: session.token,
    feedbackType: "Bugs",
    feedback: "The save button did nothing.",
  });
  assert.equal(again.ok, true, again.message);
  assert.equal(objectsFrom(h.sheets.Feedback).length, 2);
});

test("View as cannot write a Feedback row", () => {
  const h = createHarness();
  const admin = boot(h);
  addUser(h, admin.token, {
    name: "Brian Miller",
    email: "brian@example.com",
    role: "team",
    store: "WPR",
  });
  const blocked = h.call({
    action: "submitFeedback",
    token: admin.token,
    viewAs: { userId: objectsFrom(h.sheets.Users).find((row) => row.email === "brian@example.com").userId },
    feedbackType: "Bugs",
    feedback: "Should not save.",
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, "view-as-readonly");
  assert.equal(h.sheets.Feedback, undefined);
});
