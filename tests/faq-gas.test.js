import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createHarness } from "./gas-harness.js";
import { VIEW_AS_READ_ACTIONS } from "../js/view-as.js";
import { READ_ONLY_ACTIONS } from "../js/screen-cache.js";

function boot(h) {
  const created = h.call({
    action: "bootstrapAdmin",
    name: "Cassidy",
    email: "cassidy@example.com",
    password: "correct-horse",
    passwordConfirm: "correct-horse",
    bootstrapSecret: "setup-phrase-for-tests-only",
    store: "ALL",
  });
  assert.equal(created.ok, true, created.message);
  return created;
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

function backendFaqs() {
  const src = fs.readFileSync(new URL("../apps-script/FaqData.gs", import.meta.url), "utf8");
  const ctx = { meFor_: () => ({ ok: true, user: {} }) };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return ctx.pizzaRanchFaqs_();
}

function faqNeedles(faqs) {
  const needles = [];
  (faqs.docs || []).forEach((doc) => {
    const text = String(doc.contentMarkdown || "").replace(/\s+/g, " ").trim();
    if (text.length > 40) needles.push(text.slice(0, 48));
  });
  return needles;
}

function assertNoFaqCopy(payload, faqs) {
  const raw = JSON.stringify(payload || {});
  faqNeedles(faqs).forEach((needle) => {
    assert.equal(raw.includes(needle), false, "rejected FAQ response leaked wording");
  });
  assert.equal(payload && payload.faqs, undefined);
}

test("unsigned and invalid FAQ reads are rejected with no FAQ copy", () => {
  const h = createHarness();
  const faqs = backendFaqs();
  const missing = h.raw({ action: "getFaqData" });
  assert.equal(missing.ok, false);
  assert.equal(missing.error, "unauthorized");
  assertNoFaqCopy(missing, faqs);

  const blank = h.raw({ action: "getFaqData", token: "" });
  assert.equal(blank.ok, false);
  assert.equal(blank.error, "unauthorized");
  assertNoFaqCopy(blank, faqs);

  const bogus = h.raw({ action: "getFaqData", token: "not-a-session" });
  assert.equal(bogus.ok, false);
  assert.equal(bogus.error, "unauthorized");
  assertNoFaqCopy(bogus, faqs);

  const admin = boot(h);
  h.context.B6_TEST_NOW = "2026-04-02T04:00:00.000Z";
  const expired = h.raw({ action: "getFaqData", token: admin.token });
  assert.equal(expired.ok, false);
  assert.equal(expired.error, "session-expired");
  assertNoFaqCopy(expired, faqs);
});

test("any signed-in person gets the full FAQ dataset", () => {
  const h = createHarness();
  const admin = boot(h);
  addUser(h, admin.token, {
    name: "Alex",
    email: "alex@example.com",
    role: "team",
    store: "WPR",
  });
  const team = login(h, "alex@example.com");
  const expected = backendFaqs();

  const fromAdmin = h.call({ action: "getFaqData", token: admin.token });
  assert.equal(fromAdmin.ok, true, fromAdmin.message);
  assert.equal(fromAdmin.user.email, "cassidy@example.com");
  assert.equal(JSON.stringify(fromAdmin.faqs), JSON.stringify(expected));
  assert.equal(fromAdmin.faqs.docs.length, 11);
  assert.equal(fromAdmin.faqs.docs.filter((doc) => doc.isEmptyStub).length, 2);

  const fromTeam = h.call({ action: "getFaqData", token: team.token });
  assert.equal(fromTeam.ok, true, fromTeam.message);
  assert.equal(fromTeam.user.email, "alex@example.com");
  assert.equal(JSON.stringify(fromTeam.faqs), JSON.stringify(expected));

  assert.equal(READ_ONLY_ACTIONS.has("getFaqData"), true);
  assert.equal(VIEW_AS_READ_ACTIONS.includes("getFaqData"), true);
});

test("clasp uploads every Apps Script .gs file, including FaqData.gs", () => {
  const ignore = fs.readFileSync(new URL("../.claspignore", import.meta.url), "utf8");
  const allowed = new Set(
    ignore.split(/\n/).map((line) => line.trim()).filter((line) => line.startsWith("!")).map((line) => line.slice(1)),
  );
  assert.equal(ignore.split(/\n/).some((line) => line.trim() === "*"), true);
  assert.equal(allowed.has("FaqData.gs") || allowed.has("*.gs"), true);
  const scriptDir = new URL("../apps-script/", import.meta.url);
  const gsFiles = fs.readdirSync(scriptDir).filter((name) => name.endsWith(".gs")).sort();
  assert.ok(gsFiles.includes("Code.gs"));
  assert.ok(gsFiles.includes("FaqData.gs"));
  gsFiles.forEach((name) => {
    assert.equal(allowed.has(name) || allowed.has("*.gs"), true, name + " is ignored by .claspignore");
  });
});

test("View as can still read the same FAQ copy", () => {
  const h = createHarness();
  const admin = boot(h);
  addUser(h, admin.token, {
    name: "Alex",
    email: "alex@example.com",
    role: "team",
    store: "WPR",
  });
  const team = login(h, "alex@example.com");
  const preview = h.call({
    action: "getFaqData",
    token: admin.token,
    viewAs: { userId: team.user.userId },
  });
  assert.equal(preview.ok, true, preview.message);
  assert.equal(preview.user.email, "alex@example.com");
  assert.equal(JSON.stringify(preview.faqs), JSON.stringify(backendFaqs()));
  assert.ok(preview.viewingAs);
});
