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
    from: "Cottleville <Cottleville@pizzaranch.com>",
    to: "Cottleville@pizzaranch.com",
    subject: "Donation / Sponsorship Request Form Submission",
    html: sample("outlook-desktop-forward.html"),
    date: "2026-12-29T18:00:00.000Z",
    receivedKey: "2026-12-29",
  });
  assert.equal(first.kind, "request");
  assert.equal(first.store, "CPR");
  const again = h.context.ingestEmailPayloadForTests_({
    id: "msg-donation-1",
    from: "Cottleville <Cottleville@pizzaranch.com>",
    subject: "Donation / Sponsorship Request Form Submission",
    html: sample("outlook-desktop-forward.html"),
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
    to: "wentzville@pizzaranch.com",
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
  assert.equal(ranchNews.articles[0].unread.length, 0);
  assert.equal(ranchNews.articles[0].canSeeReadReport, false);
  const zig = login(h, "zig@example.com");
  const zigNews = h.call({ action: "listNews", token: zig.token });
  assert.equal(zigNews.articles.every((article) => article.brand === "ziggis"), true);
  assert.equal(zigNews.articles.length, 10);
  assert.equal(h.call({ action: "listNews", token: team.token }).ok, false);

  const readTodos = objectsFrom(h.sheets.Todos).filter((todo) => todo.kind === "news_read");
  const rileyReads = readTodos.filter((todo) => String(todo.assignedTo).toLowerCase() === "riley@example.com");
  const zigReads = readTodos.filter((todo) => String(todo.assignedTo).toLowerCase() === "zig@example.com");
  assert.equal(rileyReads.length, 12);
  assert.equal(zigReads.length, 10);
  const articleId = ranchNews.articles[0].articleId;
  const marked = h.call({ action: "markNewsRead", token: manager.token, articleId });
  assert.equal(marked.ok, true, marked.message);
  assert.equal(marked.articles.find((article) => article.articleId === articleId).read, true);
  assert.equal(marked.articles.find((article) => article.articleId === articleId).unread.length, 0);
});

test("Senior Management can see who has read an article, and duplicate store copies stay one article", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-12-28T18:00:00.000Z";
  const admin = boot(h);
  addUser(h, admin.token, { name: "Riley", email: "riley@example.com", role: "manager", store: "CPR" });
  addUser(h, admin.token, { name: "Morgan", email: "morgan@example.com", role: "gm", store: "WPR" });
  h.call({ action: "setNewsSettings", token: admin.token, newsVisibleToManagers: true });
  const html = sample("pizza-ranch-news-2026-12-28.html");
  h.context.ingestEmailPayloadForTests_({
    id: "pr-wpr",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    to: "wentzville@pizzaranch.com",
    subject: "Pizza Ranch News 12-28-2026",
    html,
    receivedKey: "2026-12-28",
  });
  h.context.ingestEmailPayloadForTests_({
    id: "pr-cpr",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    to: "Cottleville@pizzaranch.com",
    subject: "Fwd: Pizza Ranch News 12-28-2026",
    html,
    receivedKey: "2026-12-28",
  });
  const articles = objectsFrom(h.sheets.NewsArticles);
  assert.equal(articles.length, 12);
  assert.equal(articles.every((row) => String(row.sourceStores).indexOf("WPR") !== -1 && String(row.sourceStores).indexOf("CPR") !== -1), true);
  const manager = login(h, "riley@example.com");
  const managerNews = h.call({ action: "listNews", token: manager.token });
  assert.equal(managerNews.articles[0].canSeeReadReport, false);
  assert.deepEqual(managerNews.articles[0].unread, []);
  assert.deepEqual(managerNews.articles[0].readBy, []);
  const gm = login(h, "morgan@example.com");
  const gmNews = h.call({ action: "listNews", token: gm.token });
  assert.equal(gmNews.articles[0].canSeeReadReport, true);
  assert.equal(gmNews.articles[0].unread.some((person) => person.email === "riley@example.com"), true);
  h.call({ action: "markNewsRead", token: manager.token, articleId: gmNews.articles[0].articleId });
  const after = h.call({ action: "listNews", token: gm.token });
  const first = after.articles.find((article) => article.articleId === gmNews.articles[0].articleId);
  assert.equal(first.readBy.some((person) => person.email === "riley@example.com"), true);
  assert.equal(first.unread.some((person) => person.email === "riley@example.com"), false);
  const adminNews = h.call({ action: "listNews", token: admin.token, brand: "ranch" });
  assert.equal(adminNews.articles[0].canSeeReadReport, true);
  assert.match(adminNews.articles[0].sourceStores, /WPR/);
  assert.match(adminNews.articles[0].sourceStores, /CPR/);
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
  h.call({ action: "updateNewsExpiry", token: admin.token, articleId: flyer.articleId, expiresAt: "2026-12-28" });
  assert.equal(objectsFrom(h.sheets.NewsArticles).find((row) => row.articleId === flyer.articleId).expirySource, "admin");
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

test("an unchanged newsletter under a new message id does not reopen finished read to-dos", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-12-28T18:00:00.000Z";
  const admin = boot(h);
  addUser(h, admin.token, { name: "Riley", email: "riley@example.com", role: "manager", store: "CPR" });
  h.call({ action: "setNewsSettings", token: admin.token, newsVisibleToManagers: true });
  const html = sample("pizza-ranch-news-2026-12-28.html");
  h.context.ingestEmailPayloadForTests_({
    id: "news-hash-1",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    subject: "Pizza Ranch News 12-28-2026",
    html,
    receivedKey: "2026-12-28",
  });
  const manager = login(h, "riley@example.com");
  const news = h.call({ action: "listNews", token: manager.token });
  h.call({ action: "markNewsRead", token: manager.token, articleId: news.articles[0].articleId });
  const before = objectsFrom(h.sheets.Todos).filter((todo) => todo.kind === "news_read" && String(todo.assignedTo).toLowerCase() === "riley@example.com");
  h.context.ingestEmailPayloadForTests_({
    id: "news-hash-2",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    subject: "Pizza Ranch News 12-28-2026",
    html,
    receivedKey: "2026-12-28",
  });
  const after = objectsFrom(h.sheets.Todos).filter((todo) => todo.kind === "news_read" && String(todo.assignedTo).toLowerCase() === "riley@example.com");
  assert.equal(after.length, before.length);
  assert.equal(after.filter((todo) => todo.status === "todo" || todo.status === "open").length, before.filter((todo) => todo.status === "todo" || todo.status === "open").length);
});

test("reviewed or admin expiry dates stay put when the same article comes back", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-12-28T18:00:00.000Z";
  boot(h);
  const html = sample("pizza-ranch-news-2026-12-28.html");
  h.context.ingestEmailPayloadForTests_({
    id: "news-review-1",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    subject: "Pizza Ranch News 12-28-2026",
    html,
    receivedKey: "2026-12-28",
  });
  const rows = objectsFrom(h.sheets.NewsArticles);
  const flyer = rows.find((row) => row.title === "2026 Holiday Flyer");
  const food = rows.find((row) => row.title === "Cravable Food");
  assert.equal(flyer.expirySource, "rule");
  assert.equal(flyer.expiresAt, "2027-01-31");
  assert.equal(food.expirySource, "default");
  assert.equal(String(food.bodyText || "").length > 20, true);
  assert.equal(String(food.expiryReviewedAt || ""), "");
  h.context.writeSheetFields_("NewsArticles", "articleId", flyer.articleId, {
    expiresAt: "2027-02-15",
    expirySource: "reviewed",
    expiryReviewedAt: "2026-12-29T12:00:00.000Z",
  });
  h.context.ingestEmailPayloadForTests_({
    id: "news-review-2",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    subject: "Pizza Ranch News 12-28-2026",
    html: html.replace("Holiday 2026 order link", "Holiday 2026 order link updated"),
    receivedKey: "2026-12-29",
  });
  const after = objectsFrom(h.sheets.NewsArticles).find((row) => row.articleId === flyer.articleId);
  assert.equal(after.expiresAt, "2027-02-15");
  assert.equal(after.expirySource, "reviewed");
  assert.equal(after.expiryReviewedAt, "2026-12-29T12:00:00.000Z");
  h.context.B6_TEST_NOW = "2027-02-16T12:00:00.000Z";
  h.context.hideExpiredNews();
  assert.equal(String(objectsFrom(h.sheets.NewsArticles).find((row) => row.articleId === flyer.articleId).expired), "true");
});

test("mail from an unlisted sender is logged and creates no article or to-do", () => {
  const h = createHarness();
  boot(h);
  const result = h.context.ingestEmailPayloadForTests_({
    id: "spoof-news",
    from: "stranger@example.com",
    subject: "Pizza Ranch News 12-28-2026",
    html: "From: andreas-pizzaranch.com@shared1.ccsend.com\n" + sample("pizza-ranch-news-2026-12-28.html"),
  });
  assert.equal(result.kind, "ignored");
  assert.equal(h.sheets.NewsArticles ? objectsFrom(h.sheets.NewsArticles).length : 0, 0);
  assert.equal(objectsFrom(h.sheets.Todos).length, 0);
  assert.equal(objectsFrom(h.sheets.EmailIngestLog).some((row) => row.messageId === "spoof-news" && row.kind === "ignored"), true);
});

test("news visibility and read reports follow manager role at that brand's stores", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-12-28T18:00:00.000Z";
  const admin = boot(h);
  addUser(h, admin.token, {
    name: "Casey",
    email: "casey@example.com",
    role: "manager",
    store: "WZ",
    storeRoles: { WZ: "manager", CPR: "team" },
  });
  addUser(h, admin.token, { name: "Morgan", email: "morgan@example.com", role: "gm", store: "WZ" });
  h.call({ action: "setNewsSettings", token: admin.token, newsVisibleToManagers: true });
  h.context.ingestEmailPayloadForTests_({
    id: "brand-ranch",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    subject: "Pizza Ranch News 12-28-2026",
    html: sample("pizza-ranch-news-2026-12-28.html"),
    receivedKey: "2026-12-28",
  });
  h.context.ingestEmailPayloadForTests_({
    id: "brand-zig",
    from: "chad.brenneman@ziggiscoffee.com",
    subject: "Weekly Buzz - 12/28/2026",
    html: sample("ziggis-weekly-buzz-2026-12-28.html"),
    receivedKey: "2026-12-28",
  });
  const casey = login(h, "casey@example.com");
  const caseyNews = h.call({ action: "listNews", token: casey.token });
  assert.equal(caseyNews.ok, true, caseyNews.message);
  assert.equal(caseyNews.articles.every((article) => article.brand === "ziggis"), true);
  const morgan = login(h, "morgan@example.com");
  const morganNews = h.call({ action: "listNews", token: morgan.token, brand: "ranch" });
  assert.equal(morganNews.articles.length, 0);
  const zigReport = h.call({ action: "listNews", token: morgan.token });
  assert.equal(zigReport.articles[0].canSeeReadReport, true);
});

test("updated articles and a second settings save do not recreate read to-dos", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-12-28T18:00:00.000Z";
  const admin = boot(h);
  addUser(h, admin.token, { name: "Riley", email: "riley@example.com", role: "manager", store: "CPR" });
  h.call({ action: "setNewsSettings", token: admin.token, newsVisibleToManagers: true });
  const html = sample("pizza-ranch-news-2026-12-28.html");
  h.context.ingestEmailPayloadForTests_({
    id: "todo-1",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    subject: "Pizza Ranch News 12-28-2026",
    html,
    receivedKey: "2026-12-28",
  });
  const manager = login(h, "riley@example.com");
  const news = h.call({ action: "listNews", token: manager.token });
  h.call({ action: "markNewsRead", token: manager.token, articleId: news.articles[0].articleId });
  const before = objectsFrom(h.sheets.Todos).filter((todo) => todo.kind === "news_read").length;
  h.context.ingestEmailPayloadForTests_({
    id: "todo-2",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    subject: "Pizza Ranch News 12-28-2026",
    html: html.replace("We want to give our guests", "We still want to give our guests"),
    receivedKey: "2026-12-29",
  });
  h.call({ action: "setNewsSettings", token: admin.token, newsVisibleToManagers: true });
  const after = objectsFrom(h.sheets.Todos).filter((todo) => todo.kind === "news_read");
  assert.equal(after.length, before);
  assert.equal(after.filter((todo) => String(todo.questionId) === news.articles[0].articleId && String(todo.assignedTo).toLowerCase() === "riley@example.com").length, 1);
});

test("client news sanitizer drops the same unsafe markup", async () => {
  const { sanitizeNewsHtml } = await import("../js/news-sanitize.js");
  const clean = sanitizeNewsHtml('<scr<script>ipt>alert(1)</script><a href="javascript:alert(1)" onclick="x">Go</a><svg></svg><iframe></iframe><style>x</style><a href="https://example.com">Safe</a>');
  assert.equal(/<script/i.test(clean), false);
  assert.equal(clean.indexOf("javascript:"), -1);
  assert.equal(/onclick/i.test(clean), false);
  assert.equal(/<svg|<iframe|<style/i.test(clean), false);
  assert.match(clean, /https:\/\/example.com/);
  const decoded = sanitizeNewsHtml("<p>Ask for the &quot;family meal&quot; &amp; save &#39;today&#39;&nbsp;please.</p>");
  const visible = decoded.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  ["&quot;", "&amp;amp;", "&#39;", "&nbsp;"].forEach((entity) => {
    assert.equal(visible.indexOf(entity), -1, entity);
  });
  assert.match(visible, /family meal/);
  const news = fs.readFileSync(new URL("../js/news.js", import.meta.url), "utf8");
  assert.equal(news.includes("html.innerHTML"), false);
});

test("turning News back on restores read to-dos only for managers who have not read", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-12-28T18:00:00.000Z";
  const admin = boot(h);
  addUser(h, admin.token, { name: "Riley", email: "riley@example.com", role: "manager", store: "CPR" });
  addUser(h, admin.token, { name: "Blair", email: "blair@example.com", role: "manager", store: "WPR" });
  h.call({ action: "setNewsSettings", token: admin.token, newsVisibleToManagers: true });
  h.context.ingestEmailPayloadForTests_({
    id: "restore-news",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    subject: "Pizza Ranch News 12-28-2026",
    html: sample("pizza-ranch-news-2026-12-28.html"),
    receivedKey: "2026-12-28",
  });
  const riley = login(h, "riley@example.com");
  const news = h.call({ action: "listNews", token: riley.token });
  h.call({ action: "markNewsRead", token: riley.token, articleId: news.articles[0].articleId });
  h.call({ action: "setNewsSettings", token: admin.token, newsVisibleToManagers: false });
  h.call({ action: "setNewsSettings", token: admin.token, newsVisibleToManagers: true });
  const todos = objectsFrom(h.sheets.Todos).filter((todo) => todo.kind === "news_read" && String(todo.questionId) === news.articles[0].articleId);
  const rileyOpen = todos.filter((todo) => String(todo.assignedTo).toLowerCase() === "riley@example.com" && (todo.status === "todo" || todo.status === "open"));
  const blairOpen = todos.filter((todo) => String(todo.assignedTo).toLowerCase() === "blair@example.com" && (todo.status === "todo" || todo.status === "open"));
  assert.equal(rileyOpen.length, 0);
  assert.equal(blairOpen.length, 1);
});

test("rejected request mail is logged and can be recognized for reprocessing", () => {
  const h = createHarness();
  boot(h);
  const result = h.context.ingestEmailPayloadForTests_({
    id: "bad-forward",
    from: "Cottleville <Cottleville@pizzaranch.com>",
    subject: "FW: Donation / Sponsorship Request Form Submission",
    html: "<p>No forward header here.</p>",
  });
  assert.equal(result.kind, "rejected");
  assert.equal(objectsFrom(h.sheets.EmailIngestLog).some((row) => row.messageId === "bad-forward" && row.kind === "rejected"), true);
  assert.equal(typeof h.context.reprocessRejectedEmails, "function");
  const news = h.context.ingestEmailPayloadForTests_({
    id: "entity-news",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    subject: "Pizza Ranch News 12-28-2026",
    html: sample("pizza-ranch-news-2026-12-28.html").replace("food to remember", "&quot;food to remember&quot; &amp; more &#39;today&#39;&nbsp;"),
    receivedKey: "2026-12-28",
  });
  assert.equal(news.kind, "news");
  objectsFrom(h.sheets.NewsArticles).forEach((row) => {
    ["&quot;", "&amp;amp;", "&#39;", "&nbsp;"].forEach((entity) => {
      assert.equal(String(row.bodyText || "").indexOf(entity), -1, entity);
    });
  });
});

function requestTodos(h) {
  return objectsFrom(h.sheets.Todos).filter((todo) => todo.kind === "request" || todo.kind === "request_review");
}

function latestLog(h, messageId) {
  const rows = objectsFrom(h.sheets.EmailIngestLog).filter((row) => String(row.messageId) === messageId);
  return rows[rows.length - 1] || null;
}

function installRejectedThread(h, messages) {
  const labels = new Set(["B6/Rejected"]);
  const thread = {
    labels,
    getMessages() { return built; },
    addLabel(label) { labels.add(label.getName()); },
    removeLabel(label) { labels.delete(label.getName()); },
  };
  const built = messages.map((message) => ({
    getId: () => message.id,
    getFrom: () => message.from,
    getTo: () => message.to || "",
    getCc: () => "",
    getSubject: () => message.subject,
    getBody: () => message.html || "",
    getPlainBody: () => message.text || "",
    getDate: () => new Date(message.date || "2026-12-29T18:00:00.000Z"),
    getThread: () => thread,
  }));
  h.context.GmailApp = {
    search(query) {
      return String(query).indexOf("label:B6/Rejected") !== -1 && labels.has("B6/Rejected") ? [thread] : [];
    },
    getInboxThreads() { return []; },
    getUserLabelByName(name) { return { getName: () => name }; },
    createLabel(name) { return { getName: () => name }; },
  };
  return thread;
}

test("reprocessing a mixed thread creates one to-do per message and does not reject the rest", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-12-29T18:00:00.000Z";
  boot(h);
  const acceptedHtml = sample("outlook-desktop-forward.html");
  const accepted = h.context.ingestEmailPayloadForTests_({
    id: "accepted-1",
    from: "Cottleville <Cottleville@pizzaranch.com>",
    subject: "FW: Donation / Sponsorship Request Form Submission",
    html: acceptedHtml,
    date: "2026-12-29T18:00:00.000Z",
  });
  assert.equal(accepted.kind, "request");
  const rejected = h.context.ingestEmailPayloadForTests_({
    id: "rejected-1",
    from: "Cottleville <Cottleville@pizzaranch.com>",
    subject: "FW: Donation / Sponsorship Request Form Submission",
    html: "<p>No forward header here.</p>",
    date: "2026-12-29T18:05:00.000Z",
  });
  assert.equal(rejected.kind, "rejected");
  const recovered = {
    id: "rejected-1",
    from: "Cottleville <Cottleville@pizzaranch.com>",
    subject: "FW: Donation / Sponsorship Request Form Submission",
    html: acceptedHtml,
    date: "2026-12-29T18:05:00.000Z",
  };
  const thread = installRejectedThread(h, [
    {
      id: "accepted-1",
      from: "Cottleville <Cottleville@pizzaranch.com>",
      subject: "FW: Donation / Sponsorship Request Form Submission",
      html: acceptedHtml,
    },
    recovered,
    {
      id: "reply-1",
      from: "Cottleville <Cottleville@pizzaranch.com>",
      subject: "Re: Donation / Sponsorship Request Form Submission",
      html: "<p>Thanks, we will follow up.</p>",
    },
  ]);
  h.context.reprocessRejectedEmails();
  h.context.reprocessRejectedEmails();
  const todos = requestTodos(h);
  assert.equal(todos.filter((todo) => String(todo.questionId) === "accepted-1").length, 1);
  assert.equal(todos.filter((todo) => String(todo.questionId) === "rejected-1").length, 1);
  assert.equal(todos.length, 2);
  assert.equal(latestLog(h, "rejected-1").kind, "request");
  assert.equal(objectsFrom(h.sheets.EmailIngestLog).some((row) => row.messageId === "reply-1"), false);
  assert.equal(thread.labels.has("B6/Rejected"), false);
});

test("reprocessing keeps the rejected label when one message in the thread still fails", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-12-29T18:00:00.000Z";
  boot(h);
  const acceptedHtml = sample("outlook-desktop-forward.html");
  assert.equal(h.context.ingestEmailPayloadForTests_({
    id: "still-bad",
    from: "Cottleville <Cottleville@pizzaranch.com>",
    subject: "FW: Donation / Sponsorship Request Form Submission",
    html: "<p>Still missing the forward header.</p>",
  }).kind, "rejected");
  assert.equal(h.context.ingestEmailPayloadForTests_({
    id: "later-good",
    from: "Cottleville <Cottleville@pizzaranch.com>",
    subject: "FW: Donation / Sponsorship Request Form Submission",
    html: "<p>No forward header here.</p>",
  }).kind, "rejected");
  const thread = installRejectedThread(h, [
    {
      id: "still-bad",
      from: "Cottleville <Cottleville@pizzaranch.com>",
      subject: "FW: Donation / Sponsorship Request Form Submission",
      html: "<p>Still missing the forward header.</p>",
    },
    {
      id: "later-good",
      from: "Cottleville <Cottleville@pizzaranch.com>",
      subject: "FW: Donation / Sponsorship Request Form Submission",
      html: acceptedHtml,
    },
    {
      id: "note-1",
      from: "manager@example.com",
      subject: "Donation question",
      html: "<p>Can someone look at this?</p>",
    },
  ]);
  h.context.reprocessRejectedEmails();
  h.context.reprocessRejectedEmails();
  const todos = requestTodos(h);
  assert.equal(todos.length, 1);
  assert.equal(String(todos[0].questionId), "later-good");
  assert.equal(latestLog(h, "still-bad").kind, "rejected");
  assert.equal(latestLog(h, "later-good").kind, "request");
  assert.equal(objectsFrom(h.sheets.EmailIngestLog).some((row) => row.messageId === "note-1"), false);
  assert.equal(thread.labels.has("B6/Rejected"), true);
});

test("an interrupted newsletter import finishes the remaining articles on retry", () => {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-12-28T18:00:00.000Z";
  const admin = boot(h);
  addUser(h, admin.token, { name: "Riley", email: "riley@example.com", role: "manager", store: "CPR" });
  h.call({ action: "setNewsSettings", token: admin.token, newsVisibleToManagers: true });
  const labels = new Set();
  const thread = {
    getMessages() { return [message]; },
    addLabel(label) { labels.add(label.getName()); },
    removeLabel(label) { labels.delete(label.getName()); },
  };
  const message = {
    getId: () => "news-partial-1",
    getFrom: () => "Pizza Ranch <andreas-pizzaranch.com@shared1.ccsend.com>",
    getTo: () => "Cottleville <Cottleville@pizzaranch.com>",
    getCc: () => "",
    getSubject: () => "Pizza Ranch News 12-28-2026",
    getBody: () => sample("pizza-ranch-news-2026-12-28.html"),
    getPlainBody: () => "",
    getDate: () => new Date("2026-12-28T18:00:00.000Z"),
    getThread: () => thread,
  };
  h.context.GmailApp = {
    search(query) {
      return String(query).indexOf("Pizza Ranch News") !== -1 && !labels.has("B6/Processed") ? [thread] : [];
    },
    getInboxThreads() { return []; },
    getUserLabelByName(name) { return { getName: () => name }; },
    createLabel(name) { return { getName: () => name }; },
  };

  h.context.B6_TEST_NEWS_UPSERT_LIMIT = 2;
  assert.throws(() => h.context.ingestEmailInbox(), /interrupted/i);
  const partial = objectsFrom(h.sheets.NewsArticles);
  assert.equal(partial.length, 2);
  assert.equal(objectsFrom(h.sheets.EmailIngestLog).some((row) => row.messageId === "news-partial-1"), false);
  assert.equal(labels.has("B6/Processed"), false);
  const firstIds = partial.map((row) => String(row.articleId));
  const readTodos = () => objectsFrom(h.sheets.Todos).filter((todo) => todo.kind === "news_read" && String(todo.assignedTo).toLowerCase() === "riley@example.com");
  assert.equal(readTodos().filter((todo) => firstIds.includes(String(todo.questionId))).length, 2);

  h.context.B6_TEST_NEWS_UPSERT_LIMIT = 0;
  h.context.ingestEmailInbox();
  const articles = objectsFrom(h.sheets.NewsArticles);
  assert.equal(articles.length, 12);
  assert.equal(new Set(articles.map((row) => String(row.titleKey))).size, 12);
  firstIds.forEach((articleId) => {
    assert.equal(articles.some((row) => String(row.articleId) === articleId), true);
    assert.equal(readTodos().filter((todo) => String(todo.questionId) === articleId).length, 1);
  });
  assert.equal(readTodos().length, 12);
  assert.equal(latestLog(h, "news-partial-1").kind, "news");
  assert.equal(labels.has("B6/Processed"), true);
});

test("authorizeGmail succeeds without reading the Google account email", () => {
  const h = createHarness();
  assert.equal(h.context.authorizeGmail(), "Gmail access works.");
  const ingest = fs.readFileSync(new URL("../apps-script/EmailIngest.gs", import.meta.url), "utf8");
  assert.equal(ingest.includes("getEffectiveUser"), false);
  assert.equal(ingest.includes("getActiveUser"), false);
  const manifest = JSON.parse(fs.readFileSync(new URL("../apps-script/appsscript.json", import.meta.url), "utf8"));
  assert.equal(manifest.oauthScopes.includes("https://www.googleapis.com/auth/userinfo.email"), false);
});

test("clasp allowlist includes the new email script files", () => {
  const ignore = fs.readFileSync(new URL("../.claspignore", import.meta.url), "utf8");
  assert.match(ignore, /!\*\.gs/);
  const manifest = JSON.parse(fs.readFileSync(new URL("../apps-script/appsscript.json", import.meta.url), "utf8"));
  assert.equal(manifest.oauthScopes.includes("https://mail.google.com/"), true);
});
