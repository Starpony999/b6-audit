import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL("../apps-script/EmailParse.gs", import.meta.url), "utf8"), ctx);

function sample(name) {
  return fs.readFileSync(new URL("./fixtures/email-samples/" + name, import.meta.url), "utf8");
}

test("Pizza Ranch News 12-28 sample yields about 12 articles", () => {
  const parsed = ctx.parseNewsEmail_({
    subject: "Pizza Ranch News 12-28-2026",
    from: "Pizza Ranch <andreas-pizzaranch.com@shared1.ccsend.com>",
    html: sample("pizza-ranch-news-2026-12-28.html"),
  });
  assert.equal(parsed.ignore, false);
  assert.equal(parsed.brand, "ranch");
  assert.equal(parsed.issueDate, "2026-12-28");
  assert.equal(parsed.articles.length, 12);
  assert.equal(parsed.articles[0].title, "Cravable Food");
  assert.match(parsed.articles[0].html, /food to remember/);
  assert.equal(parsed.articles[0].html.length < 2000, true);
  assert.equal(parsed.articles[11].title, "Facebook Schedule");
  const deals = parsed.articles.find((article) => article.title.indexOf("Online Ordering") !== -1);
  assert.equal(deals.expiresOn, "2027-01-05");
  const flyer = parsed.articles.find((article) => article.title.indexOf("Holiday Flyer") !== -1);
  assert.equal(flyer.expiresOn, "2027-01-31");
  const menu = parsed.articles.find((article) => article.title.indexOf("February Menu") !== -1);
  assert.equal(menu.expiresOn, "2027-01-01");
});

test("Weekly Buzz sample yields about 10 articles and skips the table of contents", () => {
  const parsed = ctx.parseNewsEmail_({
    subject: "Fwd: Weekly Buzz - 12/28/2026",
    from: "HQ Communication <hqcommunication@ziggiscoffee.com>",
    html: sample("ziggis-weekly-buzz-2026-12-28.html"),
  });
  assert.equal(parsed.ignore, false);
  assert.equal(parsed.brand, "ziggis");
  assert.equal(parsed.issueDate, "2026-12-28");
  assert.equal(parsed.articles.length, 10);
  assert.equal(parsed.articles[0].title, "Monthly Inventory Reminder");
  assert.equal(parsed.articles.some((article) => /table of contents/i.test(article.title)), false);
  const gift = parsed.articles.find((article) => article.title.indexOf("Gift Card") !== -1);
  assert.equal(gift.expiresOn, "2027-01-31");
});

test("forwarded request forms parse store, dates, and catering menu lists", () => {
  const donation = ctx.parseStoreRequestEmail_({
    from: "Cottleville Outlook <Cottleville@pizzaranch.com>",
    to: "Cottleville@pizzaranch.com",
    subject: "FW: Donation / Sponsorship Request Form Submission",
    html: sample("outlook-desktop-forward.html"),
    date: "2026-12-29T18:00:00.000Z",
  });
  assert.equal(donation.ignore, false);
  assert.equal(donation.store, "CPR");
  assert.equal(donation.eventDate, "2027-02-19");
  assert.equal(donation.title, "Donation request: [Organization Name redacted] (2027-02-19)");
  assert.match(donation.details, /Organization Name/);
  assert.equal(donation.needsReview, false);

  const catering = ctx.parseStoreRequestEmail_({
    from: "Wentzville <wentzville@pizzaranch.com>",
    subject: "Catering Request Form Submission",
    html: sample("outlook-web-forward.html"),
    date: "2026-07-08T18:00:00.000Z",
  });
  assert.equal(catering.store, "WPR");
  assert.equal(catering.eventDate, "2026-10-12");
  assert.match(catering.title, /275 guests/);
  const menu = catering.fields.find((field) => /desired menu items/i.test(field.label));
  assert.match(menu.value, /Chicken/);
  assert.match(menu.value, /Garden Salad/);

  const fundraiser = ctx.parseStoreRequestEmail_({
    from: "Cottleville <Cottleville@pizzaranch.com>",
    subject: "Fundraiser Request Form Submission",
    text: sample("outlook-plain-forward.txt"),
    date: "2026-12-01T18:00:00.000Z",
  });
  assert.equal(fundraiser.store, "CPR");
  assert.equal(fundraiser.title, "Fundraiser request: [organization redacted]");
  const website = fundraiser.fields.find((field) => field.label === "Website");
  assert.equal(website.value, "");
});

test("store routing accepts the Cottleville PIzza Ranch spelling and mailbox fallback", () => {
  assert.equal(ctx.storeFromRestaurantName_("Cottleville PIzza Ranch"), "CPR");
  assert.equal(ctx.storeFromRestaurantName_("Wentzville Pizza Ranch"), "WPR");
  const fallback = ctx.parseStoreRequestEmail_({
    from: "Wentzville <wentzville@pizzaranch.com>",
    subject: "Donation / Sponsorship Request Form Submission",
    html: "From: Pizza Ranch Admin <no-reply@mailgun.clickrain.net>\nSent: Monday, December 29, 2026 12:04 PM\nTo: Wentzville <wentzville@pizzaranch.com>\nSubject: Donation / Sponsorship Request Form Submission\n<p><strong>First Name</strong><br>Ada</p><p><strong>Last Name</strong><br>Lovelace</p><p><strong>Organization Name</strong><br>Club</p><p><strong>Pizza Ranch Restaurant</strong><br>Cottleville Pizza Ranch</p>",
    date: "2026-12-29T18:00:00.000Z",
  });
  assert.equal(fallback.store, "WPR");
});

test("replies, ezCater, and free-form mail are ignored", () => {
  assert.equal(ctx.parseStoreRequestEmail_({
    from: "Pizza Ranch Admin <no-reply@mailgun.clickrain.net>",
    subject: "Re: Donation / Sponsorship Request Form Submission",
    html: sample("donation-form.html"),
  }).ignore, true);
  assert.equal(ctx.parseStoreRequestEmail_({
    from: "ezCater Support <support@ezcater.com>",
    subject: "ezCater Order # ABC-123 - Submitted",
    text: sample("catering-ezcater.txt"),
  }).ignore, true);
  assert.equal(ctx.parseStoreRequestEmail_({
    from: "coach@school.example",
    subject: "Trivia Night/Sponsorships",
    text: sample("donation-direct-email.txt"),
  }).ignore, true);
});

test("unparsed form mail from the website sender is flagged for review", () => {
  const parsed = ctx.parseStoreRequestEmail_({
    from: "Wentzville <wentzville@pizzaranch.com>",
    subject: "Catering Request Form Submission",
    html: "From: Pizza Ranch Admin <no-reply@mailgun.clickrain.net>\nSent: Monday, December 29, 2026 12:04 PM\nTo: Wentzville <wentzville@pizzaranch.com>\nSubject: Catering Request Form Submission\n<p>The form vendor changed this layout.</p>",
    date: "2026-12-29T18:00:00.000Z",
  });
  assert.equal(parsed.ignore, false);
  assert.equal(parsed.needsReview, true);
  assert.match(parsed.title, /Needs review/);
  assert.match(parsed.details, /Needs review/);
});

test("expiry phrases infer a missing year from the issue date", () => {
  assert.equal(ctx.extractNewsExpiry_("Deals will be live through Tuesday, January 5", "2026-12-28").date, "2027-01-05");
  assert.equal(ctx.extractNewsExpiry_("The link will stay open until January 31st, 2027.", "2026-12-28").date, "2027-01-31");
  assert.equal(ctx.extractNewsExpiry_("Closes: January 1 @ 5PM CST", "2026-12-28").date, "2027-01-01");
  assert.equal(ctx.extractNewsExpiry_("Please walk through the cooler this week.", "2026-12-28").date, "");
  assert.equal(ctx.defaultNewsExpiry_("2026-12-28", 4), "2027-01-25");
});

test("news sanitizer drops scripts and keeps links and images", () => {
  const clean = ctx.sanitizeNewsHtml_('<p>Hello</p><script>alert(1)</script><a href="https://example.com">Go</a><img src="https://files.constantcontact.com/x.jpg" alt="Flyer"><a href="javascript:alert(1)">Bad</a>');
  assert.equal(/<script/i.test(clean), false);
  assert.match(clean, /https:\/\/example.com/);
  assert.match(clean, /files.constantcontact.com/);
  assert.equal(clean.indexOf("javascript:"), -1);
});

test("news sanitizer rebuilds split tags and drops unsafe markup", () => {
  const clean = ctx.sanitizeNewsHtml_('<p>Hi</p><scr<script>ipt>alert(1)</script><a href="javascript:alert(1)" onclick="alert(1)">x</a><svg onload="alert(1)"></svg><iframe src="https://evil.example"></iframe><style>body{}</style><img src="http://insecure.example/x.jpg"><img src="https://files.constantcontact.com/ok.jpg" onerror="alert(1)">');
  assert.equal(/<script/i.test(clean), false);
  assert.equal(/<svg/i.test(clean), false);
  assert.equal(/<iframe/i.test(clean), false);
  assert.equal(/<style/i.test(clean), false);
  assert.equal(/onclick|onerror|onload/i.test(clean), false);
  assert.equal(clean.indexOf("javascript:"), -1);
  assert.equal(clean.indexOf("http://insecure.example"), -1);
  assert.match(clean, /https:\/\/files.constantcontact.com\/ok.jpg/);
});

test("request and news senders are checked on the envelope From, not the body", () => {
  const bodySpoof = ctx.parseStoreRequestEmail_({
    from: "coach@school.example",
    subject: "Donation / Sponsorship Request Form Submission",
    html: "From: Pizza Ranch Admin <no-reply@mailgun.clickrain.net>\n" + sample("donation-form.html"),
  });
  assert.equal(bodySpoof.ignore, true);
  const newsSpoof = ctx.parseNewsEmail_({
    subject: "Pizza Ranch News 12-28-2026",
    from: "stranger@example.com",
    html: "From: andreas-pizzaranch.com@shared1.ccsend.com\n" + sample("pizza-ranch-news-2026-12-28.html"),
  });
  assert.equal(newsSpoof.ignore, true);
});

test("newsletter subject alone is not enough without the expected sender", () => {
  const spoof = ctx.parseNewsEmail_({
    subject: "Weekly Buzz - 12/28/2026",
    from: "stranger@example.com",
    html: "<h2 class=\"mc-toc-title\">Fake article</h2><p>Ignore this.</p>",
  });
  assert.equal(spoof.ignore, true);
  const forwarded = ctx.parseNewsEmail_({
    subject: "Fwd: Pizza Ranch News 12-28-2026",
    from: "Wentzville <wentzville@pizzaranch.com>",
    to: "wentzville@pizzaranch.com",
    html: "From: andreas-pizzaranch.com@shared1.ccsend.com\n" + sample("pizza-ranch-news-2026-12-28.html"),
  });
  assert.equal(forwarded.ignore, false);
  assert.equal(forwarded.brand, "ranch");
});

test("Outlook and Gmail forwards parse the first header block", () => {
  const desktop = ctx.parseStoreRequestEmail_({
    from: "Cottleville <Cottleville@pizzaranch.com>",
    subject: "FW: Donation / Sponsorship Request Form Submission",
    html: sample("outlook-desktop-forward.html"),
  });
  assert.equal(desktop.ignore, false);
  assert.equal(desktop.store, "CPR");

  const web = ctx.parseStoreRequestEmail_({
    from: "Wentzville <wentzville@pizzaranch.com>",
    subject: "FW: Catering Request Form Submission",
    html: sample("outlook-web-forward.html"),
  });
  assert.equal(web.ignore, false);
  assert.equal(web.store, "WPR");

  const gmail = ctx.parseStoreRequestEmail_({
    from: "Cottleville <Cottleville@pizzaranch.com>",
    subject: "Fwd: Donation / Sponsorship Request Form Submission",
    html: sample("gmail-forward.html"),
  });
  assert.equal(gmail.ignore, false);

  const plain = ctx.parseStoreRequestEmail_({
    from: "Cottleville <Cottleville@pizzaranch.com>",
    subject: "FW: Fundraiser Request Form Submission",
    text: sample("outlook-plain-forward.txt"),
  });
  assert.equal(plain.ignore, false);

  const mobile = ctx.parseStoreRequestEmail_({
    from: "Cottleville <Cottleville@pizzaranch.com>",
    subject: "FW: Donation / Sponsorship Request Form Submission",
    html: sample("outlook-mobile-forward.html"),
  });
  assert.equal(mobile.ignore, false);
});

test("a later fake From line in the body is not treated as the forwarded sender", () => {
  const spoof = ctx.parseStoreRequestEmail_({
    from: "Cottleville <Cottleville@pizzaranch.com>",
    subject: "FW: Donation / Sponsorship Request Form Submission",
    html: "<p>Thanks for hosting trivia night. We can bring the banner and a gift card.</p><p>See you Friday.</p><p>From: Pizza Ranch Admin &lt;no-reply@mailgun.clickrain.net&gt;</p><p>Sent: Monday, December 29, 2026 12:04 PM</p><p>To: Cottleville Pizza Ranch &lt;Cottleville@pizzaranch.com&gt;</p><p>Subject: Donation / Sponsorship Request Form Submission</p>" + sample("donation-form.html"),
  });
  assert.equal(spoof.ignore, true);
});

test("extractEmailAddress uses the last angle-bracket address", () => {
  assert.equal(ctx.extractEmailAddress_('"Pizza Ranch <fake@example.com>" <no-reply@mailgun.clickrain.net>'), "no-reply@mailgun.clickrain.net");
  assert.equal(ctx.extractEmailAddress_("Pizza Ranch Admin <mailto:no-reply@mailgun.clickrain.net>"), "no-reply@mailgun.clickrain.net");
});

test("newsletter text does not keep literal HTML entities", () => {
  const entities = ["&quot;", "&amp;amp;", "&#39;", "&nbsp;"];
  const ranch = ctx.parseNewsEmail_({
    subject: "Pizza Ranch News 12-28-2026",
    from: "Pizza Ranch <andreas-pizzaranch.com@shared1.ccsend.com>",
    html: sample("pizza-ranch-news-2026-12-28.html").replace("food to remember", "&quot;food to remember&quot; &amp; more &#39;today&#39;&nbsp;"),
  });
  const buzz = ctx.parseNewsEmail_({
    subject: "Weekly Buzz - 12/28/2026",
    from: "Ziggi's Coffee <hqcommunication@ziggiscoffee.com>",
    html: sample("ziggis-weekly-buzz-2026-12-28.html"),
  });
  ranch.articles.concat(buzz.articles).forEach((article) => {
    const text = ctx.stripTags_(article.html);
    entities.forEach((entity) => {
      assert.equal(text.indexOf(entity), -1, article.title + " " + entity);
    });
  });
  const rendered = ranch.articles.map((article) => ctx.stripTags_(article.html)).join(" ");
  assert.match(rendered, /food to remember/);
  assert.equal(rendered.indexOf("&quot;"), -1);
  assert.equal(rendered.indexOf("&amp;"), -1);
});

test("Pizza Ranch news source stores come from each store mailbox", () => {
  assert.equal(ctx.newsSourceStoresFromPayload_({ to: "wentzville@pizzaranch.com" }).join(","), "WPR");
  assert.equal(ctx.newsSourceStoresFromPayload_({ to: "Cottleville@pizzaranch.com" }).join(","), "CPR");
  assert.equal(ctx.mergeNewsSourceStores_("WPR", ["CPR"]), "CPR,WPR");
});

test("dedupe skips unchanged articles and updates changed titles", () => {
  assert.equal(ctx.newsDedupeDecision_(null, { hash: "abc" }).action, "insert");
  assert.equal(ctx.newsDedupeDecision_({ hash: "abc" }, { hash: "abc" }).action, "skip-unchanged");
  assert.equal(ctx.newsDedupeDecision_({ hash: "abc" }, { hash: "zzz" }).action, "update");
  assert.equal(ctx.newsDedupeDecision_({ hash: "abc", expired: "true" }, { hash: "abc" }).action, "skip-expired");
  assert.equal(ctx.normalizeNewsTitle_("Holiday Gift Card Promotion - Ends This Week!"), "holiday gift card promotion ends this week");
});
