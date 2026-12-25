import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { installDom, keydown } from "./dom-harness.js";
import {
  BRANDS,
  COMING_SOON_NOTE,
  PIZZA_RANCH_FAQS,
  UNIFORM_CHART_ALT,
  bodyBlocks,
  cleanCell,
  filterDocs,
  mountFaq,
  questionHeading,
  tableUsesHeader,
} from "../js/faq.js";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

function read(name) {
  return fs.readFileSync(path.join(root, name), "utf8");
}

function norm(value) {
  return String(value || "")
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function sourceLines(doc) {
  return String(doc.contentMarkdown || "").split(/\n/).map((line) => {
    return line
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/^#+\s+/, "")
      .replace(/\*\*/g, "")
      .replace(/^\s*\d+[.)]\s+/, "")
      .trim();
  }).filter((line) => line && line.charAt(0) !== "|" && line.length > 3);
}

function mount() {
  const doc = installDom();
  const host = doc.createElement("div");
  host.id = "faqRoot";
  doc.body.appendChild(host);
  mountFaq(doc);
  return doc;
}

function articleNamed(doc, snippet) {
  return Array.from(doc.querySelectorAll(".qa")).find((node) => norm(node.textContent).includes(norm(snippet)));
}

test("Pizza Ranch has the 11 source docs, including two empty stubs", () => {
  const docs = PIZZA_RANCH_FAQS.docs;
  assert.equal(docs.length, 11);
  assert.equal(docs.filter((doc) => doc.isEmptyStub).length, 2);
  assert.equal(docs.filter((doc) => !doc.isEmptyStub).length, 9);
  assert.equal(docs.filter((doc) => doc.category === "Scheduling & Attendance").length, 4);
  assert.equal(docs.filter((doc) => doc.category === "Uniform, Appearance & Hygiene").length, 4);
  assert.equal(docs.filter((doc) => doc.category === "Pay & Perks").length, 2);
  assert.equal(docs.filter((doc) => doc.category === "FunZone").length, 1);
  assert.equal(questionHeading(docs.find((doc) => /Hair Requirements/.test(doc.title))), "What Are the Hair Requirements?");
  assert.equal(questionHeading(docs.find((doc) => /Get Paid/.test(doc.title))), "When Do I Get Paid?");
  assert.equal(tableUsesHeader(docs.find((doc) => /Get Paid/.test(doc.title))), true);
  assert.equal(tableUsesHeader(docs.find((doc) => /Another Shirt/.test(doc.title))), false);
});

test("the FAQ page lists every Pizza Ranch question and the real answer text", () => {
  const doc = mount();
  const questions = doc.querySelectorAll(".qa");
  assert.equal(questions.length, 11);
  assert.match(doc.querySelector(".bp.active").textContent, /Pizza Ranch/);
  assert.match(doc.querySelector(".bp.active").textContent, /\b11\b/);
  assert.match(doc.querySelector('[data-jump="#cat-scheduling"]').textContent, /4 FAQs/);
  assert.match(doc.querySelector('[data-jump="#cat-uniform"]').textContent, /4 FAQs/);
  assert.match(doc.querySelector('[data-jump="#cat-pay"]').textContent, /2 FAQs/);
  assert.match(doc.querySelector('[data-jump="#cat-funzone"]').textContent, /1 FAQ/);
  const page = norm(doc.getElementById("faqBody").textContent);
  PIZZA_RANCH_FAQS.docs.filter((item) => !item.isEmptyStub).forEach((item) => {
    sourceLines(item).forEach((line) => {
      assert.ok(page.includes(norm(line)), line.slice(0, 90));
    });
    (item.tables || []).forEach((table) => {
      table.cells.forEach((cell) => {
        const cleaned = cleanCell(cell);
        if (cleaned) assert.ok(page.includes(norm(cleaned)), cleaned.slice(0, 90));
      });
    });
  });
  assert.equal(/Sample Question/i.test(page), false);
  assert.equal(/Placeholder/i.test(page), false);
});

test("uniform, pricing, pay, and FunZone render their special content", () => {
  const doc = mount();
  const uniform = articleNamed(doc, "What Are the Uniform Requirements?");
  assert.equal(uniform.querySelectorAll(".sub-item").length, 9);
  assert.match(uniform.textContent, /right side of your shirt/);
  assert.match(uniform.textContent, /dark blue, but not black/);
  const chart = uniform.querySelector("[data-chart]");
  assert.equal(chart.querySelector("img").getAttribute("src"), "assets/faq/uniform-guide.webp");
  assert.equal(chart.querySelector("img").getAttribute("alt"), UNIFORM_CHART_ALT);
  chart.click();
  assert.equal(doc.getElementById("chartFull").getAttribute("src"), "assets/faq/uniform-guide.webp");
  assert.notEqual(doc.getElementById("chartDialog").getAttribute("open"), null);
  doc.getElementById("chartClose").click();
  assert.equal(doc.getElementById("chartDialog").getAttribute("open"), null);
  assert.equal(doc.getElementById("chartDialog").hidden, true);
  chart.click();
  assert.notEqual(doc.getElementById("chartDialog").getAttribute("open"), null);
  keydown("Escape");
  assert.equal(doc.getElementById("chartDialog").getAttribute("open"), null);
  assert.equal(doc.getElementById("chartDialog").hidden, true);

  const pricing = articleNamed(doc, "How Can I Get Another Shirt or Hat/Visor?").querySelector("table");
  assert.equal(pricing.getAttribute("data-header"), "false");
  assert.equal(pricing.querySelector("th"), null);
  assert.equal(pricing.querySelectorAll("tr").length, 5);
  const cells = Array.from(pricing.querySelectorAll("td")).map((cell) => cell.textContent);
  assert.equal(cells.length, 10);
  assert.equal(cells[0], "Short Sleeved Uniform Shirt (S-XL) $9");
  assert.equal(cells[1], "Short Sleeved Uniform Shirt (2XL-4XL) $11");
  assert.match(cells[8], /Used Shirts\/Hats\/Visors \(if available\) ½ price/);
  assert.equal(cells[9], "");

  const pay = articleNamed(doc, "When Do I Get Paid?").querySelector("table");
  assert.equal(pay.getAttribute("data-header"), "true");
  assert.deepEqual(Array.from(pay.querySelectorAll("th")).map((cell) => cell.textContent), ["Pay Period", "Pay Date"]);
  assert.equal(pay.querySelectorAll("tbody tr").length, 2);
  assert.match(pay.textContent, /1st through the 15th of the month/);
  assert.match(pay.textContent, /25th of the month/);
  assert.match(pay.textContent, /10th of the following month/);

  const zone = articleNamed(doc, "Staff Rules for FunZone");
  const rules = zone.querySelectorAll(".num-list li");
  assert.equal(rules.length, 9);
  assert.match(rules[0].textContent, /not allowed to play games while on duty/);
  assert.match(rules[8].textContent, /Adjusting card balances of friends, family or co-workers/);
  assert.match(zone.querySelector(".warn-box").textContent, /grounds for immediate termination/);
  assert.match(zone.textContent, /will be terminated/);

  const meal = articleNamed(doc, "Team Member Meal Policy");
  assert.match(meal.textContent, /Buffet Your Way/);
  assert.match(meal.textContent, /Do I get a discount when not working a shift\?/);
  assert.match(meal.textContent, /20% anytime discount/);
});

test("empty stubs stay in Scheduling and do not invent a policy", () => {
  const doc = mount();
  const dayOff = articleNamed(doc, "How Do I Request A Day Off?");
  const late = articleNamed(doc, "Going To Be Late");
  [dayOff, late].forEach((article) => {
    assert.match(article.querySelector(".q-soon").textContent, /Coming soon/);
    assert.equal(article.querySelector(".qa-a").textContent.trim(), COMING_SOON_NOTE);
  });
  assert.equal(dayOff.closest("#cat-scheduling") != null, true);
  assert.equal(late.closest("#cat-scheduling") != null, true);
  const stubs = PIZZA_RANCH_FAQS.docs.filter((item) => item.isEmptyStub);
  assert.equal(bodyBlocks(stubs[0]).length, 0);
  assert.equal(bodyBlocks(stubs[1]).length, 0);
});

test("accordions open and close", () => {
  const doc = mount();
  const button = doc.querySelector(".qa-q");
  const article = button.closest(".qa");
  const panel = article.querySelector(".qa-a");
  assert.equal(button.getAttribute("aria-expanded"), "false");
  assert.equal(panel.hidden, true);
  button.click();
  assert.equal(article.classList.contains("open"), true);
  assert.equal(button.getAttribute("aria-expanded"), "true");
  assert.equal(panel.hidden, false);
  button.click();
  assert.equal(button.getAttribute("aria-expanded"), "false");
  assert.equal(panel.hidden, true);
});

test("live search filters questions and answers, then clears", () => {
  const doc = mount();
  const input = doc.getElementById("faqSearch");
  function type(value) {
    input.value = value;
    input.dispatchEvent({ type: "input", target: input });
  }
  type("unnatural color");
  assert.equal(doc.querySelectorAll(".qa").length, 1);
  assert.match(doc.querySelector(".qa").textContent, /Hair Requirements/);
  type("funzone");
  assert.equal(doc.querySelectorAll(".qa").length, 1);
  assert.match(doc.querySelector(".qa").textContent, /FunZone/);
  type("Going To Be Late");
  assert.equal(doc.querySelectorAll(".qa").length, 1);
  assert.match(doc.querySelector(".q-soon").textContent, /Coming soon/);
  type("zzzz-no-such-faq");
  assert.equal(doc.querySelectorAll(".qa").length, 0);
  assert.match(doc.querySelector(".faq-empty").textContent, /No FAQs match/);
  assert.match(doc.querySelector(".faq-empty").textContent, /zzzz-no-such-faq/);
  doc.querySelector(".faq-reset").click();
  assert.equal(input.value, "");
  assert.equal(doc.querySelectorAll(".qa").length, 11);
  assert.deepEqual(filterDocs(PIZZA_RANCH_FAQS.docs, "   ").length, 11);
});

test("Ziggi's and B6 switch themes without placeholder policy text", () => {
  const doc = mount();
  doc.querySelector('[data-brand-pick="ziggis"]').click();
  assert.equal(doc.documentElement.getAttribute("data-brand"), "ziggis");
  assert.equal(doc.querySelector(".bp.active").getAttribute("data-brand-pick"), "ziggis");
  assert.match(doc.querySelector(".bp.active").textContent, /Coming soon/);
  assert.equal(doc.querySelectorAll(".qa").length, 0);
  assert.match(doc.getElementById("faqSub").textContent, /Ziggi's Coffee/);
  assert.match(doc.getElementById("faqBody").textContent, /Ziggi's Coffee FAQs are coming soon/);
  assert.match(doc.querySelector(".help-banner").textContent, /Still have a question\?/);
  doc.querySelector('[data-brand-pick="b6"]').click();
  assert.equal(doc.documentElement.getAttribute("data-brand"), "b6");
  assert.match(doc.getElementById("faqBody").textContent, /B6 Management FAQs are coming soon/);
  assert.equal(doc.querySelectorAll(".qa").length, 0);
  const text = doc.body.textContent;
  assert.equal(/Sample Question/i.test(text), false);
  assert.equal(/Placeholder/i.test(text), false);
  assert.equal(/Bar & Drive-Thru/i.test(text), false);
  doc.querySelector('[data-brand-pick="pizza-ranch"]').click();
  assert.equal(doc.querySelectorAll(".qa").length, 11);
  assert.equal(BRANDS.map((brand) => brand.id).join(","), "pizza-ranch,ziggis,b6");
});

test("top bar, footer, seams, and the app FAQ link are wired", () => {
  const doc = mount();
  assert.equal(doc.querySelector(".home-btn").getAttribute("href"), "index.html#/home");
  assert.match(doc.querySelector(".home-btn").textContent, /← Home/);
  assert.equal(doc.querySelector(".login-btn").getAttribute("href"), "index.html#/login");
  assert.equal(doc.querySelector(".login-btn").textContent, "Login");
  const logos = Array.from(doc.querySelectorAll("img"))
    .map((img) => img.getAttribute("src"))
    .filter((src) => src && src.indexOf("b6-logo-clean.png") !== -1);
  assert.equal(logos.length, 2);
  const foot = doc.querySelector("footer").textContent;
  assert.match(foot, /Pizza Ranch: Cottleville, Wentzville/);
  assert.match(foot, /Ziggi's Coffee: St\. Peters, Wentzville/);
  assert.equal(/\b(WPR|CPR|WZ|SPZ)\b/.test(foot), false);
  assert.equal(doc.querySelector(".faq-link").getAttribute("href"), "faq.html");
  assert.match(doc.querySelector('[data-seam="pizza-ranch"] .seam-d').getAttribute("src"), /pr-torn-d\.svg/);
  assert.match(doc.querySelector('[data-seam="pizza-ranch"] .seam-p').getAttribute("src"), /pr-torn-p\.svg/);
  assert.match(doc.querySelector('[data-seam="ziggis"] .seam-d').getAttribute("src"), /zg-curve-d\.svg/);
  assert.ok(doc.querySelector('[data-seam="b6"] .gold-rule'));

  const html = read("index.html");
  const login = html.slice(html.indexOf('id="view-login"'), html.indexOf('id="view-settings"'));
  const footer = html.slice(html.indexOf('id="siteFooter"'), html.indexOf("</footer>", html.indexOf('id="siteFooter"')));
  assert.equal(login.includes("faq.html"), false);
  assert.equal(login.includes("gh-faq"), false);
  assert.doesNotMatch(login, />FAQ</);
  assert.match(footer, /<a href="faq\.html">FAQ<\/a>/);
  assert.match(footer, /href="#\/feedback"/);
  assert.equal(html.includes('href="#faq"'), false);
  assert.equal(html.includes('class="gh-faq"'), false);
  assert.doesNotMatch(read("css/guest-home.css"), /gh-faq/);
  assert.match(read("css/app.css"), /\.site-footer \{[^}]*display:\s*flex/);
  assert.match(read("js/app.js"), /location\.replace\("faq\.html"\)/);
  const page = read("faq.html");
  assert.match(page, /css\/faq\.css/);
  assert.match(page, /js\/faq\.js/);
  assert.match(page, /data-brand="pizza-ranch"/);

  const css = read("css/faq.css");
  assert.match(css, /html\[data-brand="pizza-ranch"\][\s\S]*?#AD1F2A/);
  assert.match(css, /html\[data-brand="ziggis"\][\s\S]*?#4B96AB/);
  assert.match(css, /html\[data-brand="ziggis"\][\s\S]*?#E68C47/);
  assert.match(css, /html\[data-brand="b6"\][\s\S]*?#451C1D/);
  assert.match(css, /#ECA83A/);
  assert.match(css, /#FFFDF8/);
  assert.match(css, /#451C1D/);

  const chart = fs.statSync(path.join(root, "assets/faq/uniform-guide.webp"));
  assert.ok(chart.size < 400 * 1024, chart.size);
  assert.ok(chart.size > 20 * 1024, chart.size);
  ["pr-torn-d.svg", "pr-torn-p.svg", "zg-curve-d.svg", "zg-curve-p.svg"].forEach((name) => {
    assert.ok(fs.existsSync(path.join(root, "assets/faq/seams", name)));
  });
});
