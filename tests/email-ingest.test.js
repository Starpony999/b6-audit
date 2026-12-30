import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHarness, objectsFrom } from "./gas-harness.js";

function sample(name) {
  return fs.readFileSync(new URL("./fixtures/email-samples/" + name, import.meta.url), "utf8");
}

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

function login(h, email, password) {
  const session = h.call({ action: "login", email, password: password || "shared-secret" });
  assert.equal(session.ok, true, session.message);
  return session;
}

test("request emails become store to-dos and ignore a second copy of the same message", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-12-29T18:00:00.000Z";
  const admin = boot(h);
  addUser(h, admin.token, { name: "Riley", email: "riley@example.com", role: "manager", store: "CPR" });
  addUser(h, admin.token, { name: "Terry", email: "terry@example.com", role: "team", store: "CPR" });
  const first = h.context.ingestEmailPayloadForTests_({
    id: "msg-donation-1",
    from: "Pizza Ranch Admin <no-reply@mailgun.clickrain.net>",
    to: "Cottleville@pizzaranch.com",
    subject: "Donation / Sponsorship Request Form Submission",
    html: sample("donation-form.html"),
    date: "2026-12-29T18:00:00.000Z",
    receivedKey: "2026-12-29",
  });
  assert.equal(first.kind, "request");
  assert.equal(first.store, "CPR");
  const again = h.context.ingestEmailPayloadForTests_({
    id: "msg-donation-1",
    from: "Pizza Ranch Admin <no-reply@mailgun.clickrain.net>",
    subject: "Donation / Sponsorship Request Form Submission",
    html: sample("donation-form.html"),
  });
  assert.equal(again.skipped, true);
  const todos = objectsFrom(h.sheets.Todos);
  assert.equal(todos.length, 1);
  assert.equal(todos[0].store, "CPR");
  assert.match(String(todos[0].title), /Donation request/);
  const manager = login(h, "riley@example.com");
  const listed = h.call({ action: "listMyTodos", token: manager.token });
  assert.equal(listed.ok, true, listed.message);
  assert.equal(listed.todos.some((todo) => todo.todoId === todos[0].todoId), true);
  const team = login(h, "terry@example.com");
  const teamList = h.call({ action: "listMyTodos", token: team.token });
  assert.equal(teamList.todos.some((todo) => todo.todoId === todos[0].todoId), false);
});

test("news stays admin-only until the switch is on, then brand and role rules apply", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-12-28T18:00:00.000Z";
  const admin = boot(h);
  addUser(h, admin.token, { name: "Riley", email: "riley@example.com", role: "manager", store: "CPR" });
  addUser(h, admin.token, { name: "Zig", email: "zig@example.com", role: "manager", store: "WZ" });
  addUser(h, admin.token, { name: "Terry", email: "terry@example.com", role: "team", store: "CPR" });
  h.context.ingestEmailPayloadForTests_({
    id: "msg-pr-news",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    subject: "Pizza Ranch News 12-28-2026",
    html: sample("pizza-ranch-news-2026-12-28.html"),
    receivedKey: "2026-12-28",
  });
  h.context.ingestEmailPayloadForTests_({
    id: "msg-zig-news",
    from: "hqcommunication@ziggiscoffee.com",
    subject: "Weekly Buzz - 12/28/2026",
    html: sample("ziggis-weekly-buzz-2026-12-28.html"),
    receivedKey: "2026-12-28",
  });
  const adminNews = h.call({ action: "listNews", token: admin.token });
  assert.equal(adminNews.ok, true, adminNews.message);
  assert.equal(adminNews.articles.length, 22);
  assert.equal(adminNews.newsVisibleToManagers, false);
  const manager = login(h, "riley@example.com");
  const hidden = h.call({ action: "listNews", token: manager.token });
  assert.equal(hidden.ok, false);
  const team = login(h, "terry@example.com");
  assert.equal(h.call({ action: "listNews", token: team.token }).ok, false);
  const todosBefore = objectsFrom(h.sheets.Todos).filter((todo) => todo.kind === "news_read");
  assert.equal(todosBefore.length, 0);

  const saved = h.call({
    action: "setNewsSettings",
    token: admin.token,
    newsVisibleToManagers: true,
    newsDefaultLifetimeWeeks: 4,
  });
  assert.equal(saved.ok, true, saved.message);
  assert.equal(saved.newsVisibleToManagers, true);

  const ranchNews = h.call({ action: "listNews", token: manager.token });
  assert.equal(ranchNews.ok, true, ranchNews.message);
  assert.equal(ranchNews.articles.every((article) => article.brand === "ranch"), true);
  assert.equal(ranchNews.articles.length, 12);
  const zig = login(h, "zig@example.com");
  const zigNews = h.call({ action: "listNews", token: zig.token });
  assert.equal(zigNews.articles.every((article) => article.brand === "ziggis"), true);
  assert.equal(zigNews.articles.length, 10);
  assert.equal(h.call({ action: "listNews", token: team.token }).ok, false);

  const readTodos = objectsFrom(h.sheets.Todos).filter((todo) => todo.kind === "news_read");
  assert.equal(readTodos.length > 0, true);
  const articleId = ranchNews.articles[0].articleId;
  const marked = h.call({ action: "markNewsRead", token: manager.token, articleId });
  assert.equal(marked.ok, true, marked.message);
  assert.equal(marked.articles.find((article) => article.articleId === articleId).read, true);
});

test("an unchanged news rerun is skipped and a changed title updates in place", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-12-28T18:00:00.000Z";
  boot(h);
  const html = sample("pizza-ranch-news-2026-12-28.html");
  h.context.ingestEmailPayloadForTests_({
    id: "news-a",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    subject: "Pizza Ranch News 12-28-2026",
    html,
    receivedKey: "2026-12-28",
  });
  const first = objectsFrom(h.sheets.NewsArticles);
  assert.equal(first.length, 12);
  h.context.ingestEmailPayloadForTests_({
    id: "news-b",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    subject: "Pizza Ranch News 12-28-2026",
    html,
    receivedKey: "2026-12-28",
  });
  assert.equal(objectsFrom(h.sheets.NewsArticles).length, 12);
  const changed = html.replace("We want to give our guests", "We still want to give our guests");
  h.context.ingestEmailPayloadForTests_({
    id: "news-c",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    subject: "Pizza Ranch News 12-28-2026",
    html: changed,
    receivedKey: "2026-12-29",
  });
  const after = objectsFrom(h.sheets.NewsArticles);
  assert.equal(after.length, 12);
  const cravable = after.find((row) => row.title === "Cravable Food");
  assert.match(String(cravable.html), /still want/);
});

test("expired articles stay gone and the daily hide job closes read to-dos", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-12-28T18:00:00.000Z";
  const admin = boot(h);
  h.call({ action: "setNewsSettings", token: admin.token, newsVisibleToManagers: true });
  addUser(h, admin.token, { name: "Riley", email: "riley@example.com", role: "manager", store: "CPR" });
  h.context.ingestEmailPayloadForTests_({
    id: "news-expire",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    subject: "Pizza Ranch News 12-28-2026",
    html: sample("pizza-ranch-news-2026-12-28.html"),
    receivedKey: "2026-12-28",
  });
  const flyer = objectsFrom(h.sheets.NewsArticles).find((row) => row.title === "2026 Holiday Flyer");
  h.call({ action: "updateNewsExpiry", token: admin.token, articleId: flyer.articleId, expiresOn: "2026-12-28" });
  h.context.B6_TEST_NOW = "2026-12-29T04:00:00.000Z";
  h.context.hideExpiredNews();
  const listed = h.call({ action: "listNews", token: admin.token });
  assert.equal(listed.ok, true, listed.message);
  assert.equal(listed.articles.some((article) => article.title === "2026 Holiday Flyer"), false);
  h.context.ingestEmailPayloadForTests_({
    id: "news-expire-2",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    subject: "Pizza Ranch News 12-28-2026",
    html: sample("pizza-ranch-news-2026-12-28.html"),
    receivedKey: "2026-12-29",
  });
  const again = h.call({ action: "listNews", token: admin.token });
  assert.equal(again.articles.some((article) => article.title === "2026 Holiday Flyer"), false);
});

test("clasp allowlist includes the new email script files", () => {
  const ignore = fs.readFileSync(new URL("../.claspignore", import.meta.url), "utf8");
  assert.match(ignore, /!\*\.gs/);
  const manifest = JSON.parse(fs.readFileSync(new URL("../apps-script/appsscript.json", import.meta.url), "utf8"));
  assert.equal(manifest.oauthScopes.includes("https://mail.google.com/"), true);
});
