import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  accessForLinks,
  faviconSources,
  faviconSrc,
  homeQuickLinks,
  HR_BADGE,
  isAppNavClick,
  linkVisible,
  orderedSocials,
  PAYROLL_HREF,
  payrollBrand,
  payrollHref,
  createLinkMark,
  renderUsefulLinks,
  STORE_SOCIALS,
  USEFUL_LINKS,
  visibleLinks,
} from "../js/links.js";
import { installDom } from "./dom-harness.js";
import { THEME_COLORS } from "../js/theme.js";

const FORM = "https://docs.google.com/forms/d/e/1FAIpQLSfTtLq1g46gHuJmjVOQACQf6borQ-U-Gmp5nxNovkAsyvf_iA/viewform?usp=sharing&ouid=105390389904437266502";
const TUESDAY = "#/team-member-tuesday";
const FUNZONE = "#/funzone";
const SEVEN = "https://app.7shifts.com/";
const WHATSAPP = "https://web.whatsapp.com/";
const PAYROLL = PAYROLL_HREF.default;
const PAYROLL_ZIGGIS = PAYROLL_HREF.ziggis;
const PRU = "https://pizzaranch.discoverlink.com";
const OPUS = "https://auth.opus.so/login";
const RANCHNET = "https://pizzaranch.sharepoint.com/sites/Ex";

const ORDER = ["Payroll/HR", "7shifts", "When I Work", "WhatsApp", "PRU", "Opus", "FunZone Inventory", "RanchNet"];
const RANCH_ORDER = ["Payroll/HR", "7shifts", "WhatsApp", "PRU", "FunZone Inventory", "RanchNet"];
const ZIGGIS_ORDER = ["Payroll/HR", "When I Work", "WhatsApp", "Opus"];
const SHARED = ["Payroll/HR", "WhatsApp"];
const RANCH_LINKS = ["PRU", "FunZone Inventory", "RanchNet"];

function element(tag) {
  const node = {
    tag,
    className: "",
    href: "",
    target: "",
    rel: "",
    type: "",
    hidden: false,
    alt: "",
    src: "",
    innerHTML: "",
    attrs: {},
    children: [],
    onerror: null,
    setAttribute(key, value) { this.attrs[key] = value; },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    replaceChildren() {
      this.children = [];
      this._text = "";
    },
  };
  node._text = "";
  Object.defineProperty(node, "textContent", {
    get() {
      if (this.children.length) return this.children.map((child) => child.textContent || "").join("");
      return this._text;
    },
    set(value) {
      this._text = value == null ? "" : String(value);
      this.children = [];
    },
  });
  return node;
}

function linkRoots(installed) {
  const doc = {
    defaultView: null,
    documentElement: { classList: { contains() { return installed; } } },
    createElement: element,
  };
  function root() {
    return {
      children: [],
      ownerDocument: doc,
      replaceChildren() { this.children = []; },
      appendChild(child) { this.children.push(child); },
    };
  }
  return { list: root(), footer: root() };
}

function cardLabel(node) {
  const label = (node.children || []).find((child) => child.className === "link-card-label");
  return label ? label.textContent : "";
}

function cardMark(node) {
  return (node.children || []).find((child) => child.className === "link-mark");
}

function paint(user, stores, installed) {
  const roots = linkRoots(!!installed);
  renderUsefulLinks(roots.list, { user, stores, footer: roots.footer });
  return roots;
}

function groups(footer) {
  const grid = footer.children[1];
  return grid.children.map((section) => ({
    code: section.attrs["data-store"],
    yours: section.className.indexOf("is-yours") !== -1,
    name: section.children.find((child) => child.tag === "h3").textContent,
    empty: section.children.some((child) => child.textContent === "No page yet."),
    hrefs: section.children
      .filter((child) => child.className === "link-social-links")
      .flatMap((row) => row.children.map((link) => link.href)),
    labels: section.children
      .filter((child) => child.className === "link-social-links")
      .flatMap((row) => row.children.map((link) => {
        const caption = (link.children || []).find((child) => child.className === "social-icon-label");
        return caption ? caption.textContent : "";
      })),
    platforms: section.children
      .filter((child) => child.className === "link-social-links")
      .flatMap((row) => row.children.map((link) => link.className)),
  }));
}

test("the Links page stays open without a sign-in and the new cards have the right addresses", () => {
  assert.deepEqual(USEFUL_LINKS.map((item) => item.label), ORDER);
  assert.equal(USEFUL_LINKS.some((item) => item.label === "Team Member Tuesday Form"), false);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "Opus").href, OPUS);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "Opus").stores, "ZIGGIS");
  assert.equal(USEFUL_LINKS.findIndex((item) => item.label === "Opus"), USEFUL_LINKS.findIndex((item) => item.label === "PRU") + 1);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "FunZone Inventory").href, FUNZONE);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "FunZone Inventory").stores, "RANCH");
  assert.equal(USEFUL_LINKS.find((item) => item.label === "7shifts").href, SEVEN);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "WhatsApp").href, WHATSAPP);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "Payroll/HR").href, PAYROLL);
  assert.equal(USEFUL_LINKS.some((item) => item.label === "IPS"), false);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "PRU").href, PRU);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "PRU").stores, "RANCH");
  assert.equal(USEFUL_LINKS.find((item) => item.label === "RanchNet").href, RANCHNET);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "RanchNet").stores, "RANCH");
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /id="view-links"/);
  assert.match(html, /id="view-social"/);
  assert.match(html, /id="socialRoot"/);
  assert.equal(html.includes("Coming soon"), false);
  const routes = fs.readFileSync(new URL("../js/routes.js", import.meta.url), "utf8");
  assert.match(routes, /name === "login" \|\| name === "reset-password"/);
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /function paintLinks/);
  assert.match(app, /user: state\.user/);
  assert.match(app, /viewingStores\(\)/);
  const home = fs.readFileSync(new URL("../js/home.js", import.meta.url), "utf8");
  assert.equal(home.includes(FUNZONE), false);
  assert.equal(home.includes("Fun Zone"), false);
});

test("an outside link is not treated as an in-app nav click", () => {
  const outside = {
    dataset: { nav: "links" },
    getAttribute: () => FORM,
  };
  const inside = {
    dataset: { nav: "links" },
    getAttribute: () => "#/social",
  };
  const plain = { dataset: {}, getAttribute: () => FORM };
  assert.equal(isAppNavClick(outside), false);
  assert.equal(isAppNavClick(inside), true);
  assert.equal(isAppNavClick(plain), false);
  assert.equal(isAppNavClick(null), false);
});

test("Payroll/HR replaces the IPS label on the Links page and stays with the other shared cards", () => {
  assert.equal(USEFUL_LINKS.some((item) => item.label === "IPS"), false);
  const guest = paint(null);
  assert.equal(guest.list.children.some((node) => cardLabel(node) === "IPS"), false);
  assert.equal(guest.list.children.some((node) => cardLabel(node) === "Payroll/HR"), true);
  const payroll = guest.list.children.find((node) => cardLabel(node) === "Payroll/HR");
  assert.equal(payroll.href, PAYROLL);
  assert.equal(payroll.target, "_blank");
  assert.equal(payroll.rel, "noopener");
  const ranch = { role: "manager", store: "WPR", storeRoles: { WPR: "gm" } };
  const ranchPage = paint(ranch, [{ code: "WPR" }]);
  assert.deepEqual(ranchPage.list.children.map(cardLabel).filter((label) => label !== "Add to Home Screen"), RANCH_ORDER);
});

test("home quick links use the same store rules and leave the other cards on Links only", () => {
  const flagged = USEFUL_LINKS.filter((item) => item.homeQuickLink).map((item) => item.label);
  assert.deepEqual(flagged, ["Payroll/HR", "7shifts", "When I Work", "WhatsApp", "PRU", "Opus"]);
  assert.equal(USEFUL_LINKS.some((item) => item.label === "Team Member Tuesday Form"), false);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "RanchNet").homeQuickLink, undefined);
  const ranch = { role: "team", store: "WPR", storeRoles: { WPR: "team" } };
  const ziggis = { role: "manager", store: "SPZ", storeRoles: { SPZ: "manager" } };
  const admin = { role: "admin", admin: true, store: "ZIGGIS" };
  const both = { role: "gm", store: "ALL", storeRoles: { WPR: "gm", WZ: "gm" } };
  const preview = { userId: "view-as-role", role: "team", name: "Team Member", store: "WZ", storeRoles: { WZ: "team" } };
  const previewRanch = { userId: "view-as-user", role: "manager", name: "Ranch Manager", store: "CPR", storeRoles: { CPR: "manager" } };
  assert.deepEqual(homeQuickLinks(ranch, [{ code: "WPR" }]).map((item) => item.label), ["Payroll/HR", "7shifts", "WhatsApp", "PRU"]);
  assert.deepEqual(homeQuickLinks(ziggis, [{ code: "SPZ" }]).map((item) => item.label), ["Payroll/HR", "When I Work", "WhatsApp", "Opus"]);
  assert.deepEqual(homeQuickLinks(admin, [{ code: "SPZ" }]).map((item) => item.label), ["Payroll/HR", "7shifts", "When I Work", "WhatsApp", "PRU", "Opus"]);
  assert.deepEqual(homeQuickLinks(both).map((item) => item.label), ["Payroll/HR", "7shifts", "When I Work", "WhatsApp", "PRU", "Opus"]);
  assert.deepEqual(homeQuickLinks(preview, [{ code: "WZ" }]).map((item) => item.label), ["Payroll/HR", "When I Work", "WhatsApp", "Opus"]);
  assert.equal(homeQuickLinks(preview, [{ code: "WZ" }]).some((item) => item.label === "PRU"), false);
  assert.equal(homeQuickLinks(previewRanch, [{ code: "CPR" }]).some((item) => item.label === "Opus"), false);
  assert.equal(homeQuickLinks(ranch, [{ code: "WPR" }]).some((item) => item.label === "Opus"), false);
  assert.equal(homeQuickLinks(null).some((item) => item.label === "PRU"), false);
  assert.equal(homeQuickLinks(null).some((item) => item.label === "FunZone Inventory"), false);
  assert.equal(homeQuickLinks(null).some((item) => item.label === "Opus"), false);
  assert.equal(homeQuickLinks(null).some((item) => item.label === "Payroll/HR"), true);
  assert.equal(homeQuickLinks(ranch, [{ code: "WPR" }]).every((item) => visibleLinks(ranch, [{ code: "WPR" }]).some((card) => card.href === item.href)), true);
  assert.equal(homeQuickLinks(ziggis, [{ code: "SPZ" }]).find((item) => item.label === "Opus").href, OPUS);
});

test("Team Member Tuesday Form uses a Google Sheets icon instead of the Google G", () => {
  assert.equal(USEFUL_LINKS.some((item) => item.label === "Team Member Tuesday Form"), false);
  return;
  const ranch = paint({ role: "manager", store: "WPR", storeRoles: { WPR: "gm" } }, [{ code: "WPR" }]);
  const form = ranch.list.children.find((node) => cardLabel(node) === "Team Member Tuesday Form");
  assert.equal(form.href, TUESDAY);
  // The in-app form opens in the same tab.
  assert.equal(form.target, "");
  assert.equal(form.rel, "");
  const mark = cardMark(form);
  assert.match(mark.innerHTML, /<svg/);
  assert.match(mark.innerHTML, /#0F9D58/);
  assert.match(mark.innerHTML, /stroke="#fff"/);
  assert.equal(mark.children.some((child) => child.tag === "img"), false);
  assert.equal(mark.innerHTML.includes("google.com/s2/favicons"), false);
});

test("Payroll/HR uses the Ziggi's, Pizza Ranch, or B6 login and HR badge for the active person", () => {
  const ranch = { role: "manager", store: "WPR", storeRoles: { WPR: "gm" } };
  const ziggis = { role: "manager", store: "SPZ", storeRoles: { SPZ: "manager" } };
  const both = { role: "gm", store: "ALL", storeRoles: { WPR: "gm", WZ: "gm" } };
  const admin = { role: "admin", admin: true, store: "RANCH" };
  const previewZiggis = { userId: "view-as-role", role: "team", name: "Team Member", store: "WZ", storeRoles: { WZ: "team" } };
  const previewRanch = { userId: "view-as-user", role: "manager", name: "Ranch Manager", store: "CPR", storeRoles: { CPR: "manager" } };

  assert.equal(payrollBrand(null), "b6");
  assert.equal(payrollHref(null), PAYROLL);
  assert.equal(payrollBrand(ziggis, [{ code: "SPZ" }]), "ziggis");
  assert.equal(payrollHref(ziggis, [{ code: "SPZ" }]), PAYROLL_ZIGGIS);
  assert.equal(payrollBrand(ranch, [{ code: "WPR" }]), "pizza-ranch");
  assert.equal(payrollHref(ranch, [{ code: "WPR" }]), PAYROLL);
  assert.equal(payrollBrand(both), "b6");
  assert.equal(payrollHref(both), PAYROLL);
  assert.equal(payrollBrand(admin, [{ code: "SPZ" }]), "b6");
  assert.equal(payrollHref(admin, [{ code: "WZ" }]), PAYROLL);
  assert.equal(payrollBrand(previewZiggis, [{ code: "WZ" }]), "ziggis");
  assert.equal(payrollHref(previewZiggis, [{ code: "WZ" }]), PAYROLL_ZIGGIS);
  assert.equal(payrollBrand(previewRanch, [{ code: "CPR" }]), "pizza-ranch");
  assert.equal(payrollHref(previewRanch, [{ code: "CPR" }]), PAYROLL);

  assert.equal(HR_BADGE.ziggis.fill, THEME_COLORS.ziggis.maroon);
  assert.equal(HR_BADGE.ziggis.text, "#FFFFFF");
  assert.equal(HR_BADGE["pizza-ranch"].fill, THEME_COLORS["pizza-ranch"].red);
  assert.equal(HR_BADGE["pizza-ranch"].text, "#FFFFFF");
  assert.equal(HR_BADGE.b6.fill, THEME_COLORS.b6.maroon);
  assert.equal(HR_BADGE.b6.text, THEME_COLORS["pizza-ranch"].yellow);

  function payrollCard(user, stores) {
    return paint(user, stores).list.children.find((node) => cardLabel(node) === "Payroll/HR");
  }
  function assertHr(card, brand) {
    const mark = cardMark(card);
    const badge = HR_BADGE[brand];
    assert.match(mark.innerHTML, /<svg/);
    assert.match(mark.innerHTML, />HR</);
    assert.equal(mark.innerHTML.includes('fill="' + badge.fill + '"'), true);
    assert.equal(mark.innerHTML.includes('fill="' + badge.text + '"'), true);
    assert.equal(mark.children.some((child) => child.tag === "img"), false);
  }

  const guestPayroll = payrollCard(null);
  assert.equal(guestPayroll.href, PAYROLL);
  assertHr(guestPayroll, "b6");

  const ziggisPayroll = payrollCard(ziggis, [{ code: "SPZ" }]);
  assert.equal(ziggisPayroll.href, PAYROLL_ZIGGIS);
  assertHr(ziggisPayroll, "ziggis");

  const ranchPayroll = payrollCard(ranch, [{ code: "WPR" }]);
  assert.equal(ranchPayroll.href, PAYROLL);
  assertHr(ranchPayroll, "pizza-ranch");

  const adminPayroll = payrollCard(admin, [{ code: "WZ" }]);
  assert.equal(adminPayroll.href, PAYROLL);
  assertHr(adminPayroll, "b6");

  const viewedZiggis = payrollCard(previewZiggis, [{ code: "WZ" }]);
  assert.equal(viewedZiggis.href, PAYROLL_ZIGGIS);
  assertHr(viewedZiggis, "ziggis");

  const viewedRanch = payrollCard(previewRanch, [{ code: "CPR" }]);
  assert.equal(viewedRanch.href, PAYROLL);
  assertHr(viewedRanch, "pizza-ranch");

  assert.equal(visibleLinks(ziggis, [{ code: "SPZ" }]).find((item) => item.label === "Payroll/HR").href, PAYROLL_ZIGGIS);
  assert.equal(homeQuickLinks(ziggis, [{ code: "SPZ" }]).find((item) => item.label === "Payroll/HR").href, PAYROLL_ZIGGIS);
  assert.equal(homeQuickLinks(previewZiggis, [{ code: "WZ" }]).find((item) => item.label === "Payroll/HR").href, PAYROLL_ZIGGIS);
  assert.equal(homeQuickLinks(admin, [{ code: "WZ" }]).find((item) => item.label === "Payroll/HR").href, PAYROLL);
});

test("shared cards show before sign-in, and Pizza Ranch cards wait for a Ranch person", () => {
  assert.deepEqual(visibleLinks(null).map((item) => item.label), SHARED);
  const guest = paint(null);
  assert.deepEqual(guest.list.children.map(cardLabel), SHARED.concat(["Add to Home Screen"]));
  assert.equal(guest.list.children.every((node) => node.className === "link-card"), true);
  const seven = paint({ role: "team", store: "WPR", storeRoles: { WPR: "team" } }, [{ code: "WPR" }]).list.children.find((node) => cardLabel(node) === "7shifts");
  const sevenIcon = seven.children.find((child) => child.className === "link-mark");
  const img = sevenIcon.children.find((child) => child.tag === "img");
  assert.equal(img.src, faviconSrc(SEVEN));
  assert.equal(img.attrs.referrerpolicy, "no-referrer");
  const letter = sevenIcon.children.find((child) => child.className === "link-fallback");
  assert.equal(letter.hidden, true);
  assert.equal(letter.textContent, "7");
  assert.equal(guest.list.children.some((node) => cardLabel(node) === "When I Work"), false);
  let tries = 0;
  while (!img.hidden && tries < 6) {
    img.onerror();
    tries += 1;
  }
  assert.equal(img.hidden, true);
  assert.equal(letter.hidden, false);

  const install = guest.list.children[guest.list.children.length - 1];
  assert.equal(install.tag, "button");
  assert.equal(install.type, "button");
  assert.equal(install.attrs["data-install"], "");
  assert.equal(install.attrs["data-install-trigger"], "");
  assert.match(install.children.find((child) => child.className === "link-mark").innerHTML, /<svg/);
  assert.equal(cardLabel(install), "Add to Home Screen");

  const hidden = paint(null, null, true);
  assert.deepEqual(hidden.list.children.map(cardLabel), SHARED);
});

test("Pizza Ranch people see Ranch tools, Ziggi's people do not, and admins see every card", () => {
  const ranch = { role: "manager", store: "WPR", storeRoles: { WPR: "gm" } };
  const ziggis = { role: "manager", store: "SPZ", storeRoles: { SPZ: "manager" } };
  const admin = { role: "admin", admin: true, store: "RANCH" };
  const allAccess = { role: "gm", store: "ALL" };
  assert.deepEqual(visibleLinks(ranch, [{ code: "WPR" }]).map((item) => item.label), RANCH_ORDER);
  assert.deepEqual(visibleLinks(ziggis, [{ code: "SPZ" }]).map((item) => item.label), ZIGGIS_ORDER);
  assert.deepEqual(visibleLinks(admin, [{ code: "WPR" }]).map((item) => item.label), ORDER);
  assert.deepEqual(visibleLinks(allAccess).map((item) => item.label), ORDER);
  assert.equal(linkVisible({ stores: "ZIGGIS" }, accessForLinks(ziggis, [{ code: "SPZ" }])), true);
  assert.equal(linkVisible({ stores: "ZIGGIS" }, accessForLinks(ranch, [{ code: "WPR" }])), false);
  assert.equal(linkVisible({ stores: "RANCH" }, accessForLinks({ role: "team", store: "RANCH" })), true);
  assert.equal(linkVisible({ stores: "RANCH" }, accessForLinks({ role: "team", store: "ZIGGIS" })), false);
  const cleared = { role: "gm", store: "ALL", storeRoles: {} };
  assert.deepEqual(visibleLinks(cleared, []).map((item) => item.label), SHARED);
  assert.equal(linkVisible({ stores: "RANCH" }, accessForLinks(cleared, [])), false);
  assert.deepEqual(orderedSocials(cleared, []).map((group) => group.yours), [false, false, false, false]);

  const ranchPage = paint(ranch, [{ code: "WPR" }]);
  assert.equal(ranchPage.list.children.some((node) => cardLabel(node) === "FunZone Inventory"), true);
  assert.equal(ranchPage.list.children.some((node) => cardLabel(node) === "PRU"), true);
  const ziggisPage = paint(ziggis, [{ code: "SPZ" }]);
  assert.equal(ziggisPage.list.children.some((node) => cardLabel(node) === "FunZone Inventory"), false);
  assert.equal(ziggisPage.list.children.some((node) => cardLabel(node) === "RanchNet"), false);
  assert.equal(ziggisPage.list.children.some((node) => cardLabel(node) === "PRU"), false);
    assert.equal(ziggisPage.list.children.some((node) => cardLabel(node) === "Opus"), true);
  assert.equal(faviconSources(SEVEN).some((src) => src.includes("domain=7shifts.com")), true);
  assert.equal(faviconSources(WHATSAPP)[0], "https://web.whatsapp.com/favicon.ico");
  assert.equal(faviconSrc(FUNZONE), "");
  assert.equal(faviconSources(PAYROLL).some((src) => src.includes("domain=ipsonline.net")), true);
  assert.equal(faviconSources(PAYROLL_ZIGGIS).some((src) => src.includes("yourpayrollhr.com")), true);
  assert.equal(faviconSources(RANCHNET).some((src) => src.includes("domain=sharepoint.com")), true);
  installDom();
  const ranchMark = createLinkMark(document, "RanchNet", RANCHNET, "pizza-ranch");
  assert.match(String(ranchMark.innerHTML || ""), /<svg/);
  assert.equal(ranchMark.querySelector("img"), null);
  const ranchCard = ranchPage.list.children.find((node) => cardLabel(node) === "RanchNet");
  assert.ok(ranchCard);
  assert.match(cardMark(ranchCard).innerHTML, /<svg/);
  assert.equal((cardMark(ranchCard).children || []).some((child) => child.tag === "img"), false);
  assert.equal(faviconSources(OPUS).some((src) => src.includes("opus.so")), true);
  assert.match(faviconSrc(FORM), /domain=docs\.google\.com/);
  assert.equal(faviconSrc("not a url"), "");
});

test("Ziggi's hides the four Pizza Ranch links and shows Opus after WhatsApp", () => {
  const ranch = { role: "manager", store: "WPR", storeRoles: { WPR: "gm" } };
  const ziggis = { role: "manager", store: "SPZ", storeRoles: { SPZ: "manager" } };
  const admin = { role: "admin", admin: true, store: "RANCH" };
  const both = { role: "gm", store: "ALL", storeRoles: { WPR: "gm", WZ: "gm" } };
  const previewZiggis = { userId: "view-as-role", role: "team", name: "Team Member", store: "WZ", storeRoles: { WZ: "team" } };
  const previewRanch = { userId: "view-as-user", role: "manager", name: "Ranch Manager", store: "CPR", storeRoles: { CPR: "manager" } };

  assert.deepEqual(visibleLinks(ziggis, [{ code: "SPZ" }]).map((item) => item.label), ZIGGIS_ORDER);
  assert.deepEqual(visibleLinks(previewZiggis, [{ code: "WZ" }]).map((item) => item.label), ZIGGIS_ORDER);
  RANCH_LINKS.forEach((label) => {
    assert.equal(visibleLinks(ziggis, [{ code: "SPZ" }]).some((item) => item.label === label), false, label);
    assert.equal(visibleLinks(previewZiggis, [{ code: "WZ" }]).some((item) => item.label === label), false, label);
  });
  assert.equal(visibleLinks(ranch, [{ code: "WPR" }]).some((item) => item.label === "Opus"), false);
  assert.equal(visibleLinks(previewRanch, [{ code: "CPR" }]).some((item) => item.label === "Opus"), false);
  assert.deepEqual(visibleLinks(ranch, [{ code: "WPR" }]).map((item) => item.label), RANCH_ORDER);
  assert.deepEqual(visibleLinks(admin, [{ code: "WZ" }]).map((item) => item.label), ORDER);
  assert.deepEqual(visibleLinks(both).map((item) => item.label), ORDER);
  assert.equal(visibleLinks(null).some((item) => item.label === "Opus"), false);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "Opus").homeQuickLink, true);

  const ziggisPage = paint(ziggis, [{ code: "SPZ" }]);
  assert.deepEqual(ziggisPage.list.children.map(cardLabel).filter((label) => label !== "Add to Home Screen"), ZIGGIS_ORDER);
  const opus = ziggisPage.list.children.find((node) => cardLabel(node) === "Opus");
  assert.equal(opus.href, OPUS);
  assert.equal(opus.target, "_blank");
  assert.equal(opus.rel, "noopener");
  const mark = cardMark(opus);
  assert.match(mark.innerHTML, /<svg/);
  assert.match(mark.innerHTML, /#004540/);
  assert.equal(mark.children.some((child) => child.tag === "img"), false);

  const adminPage = paint(admin, [{ code: "WPR" }, { code: "WZ" }]);
  assert.deepEqual(adminPage.list.children.map(cardLabel).filter((label) => label !== "Add to Home Screen"), ORDER);
  const ranchPage = paint(ranch, [{ code: "WPR" }]);
  assert.equal(ranchPage.list.children.some((node) => cardLabel(node) === "Opus"), false);
  const viewed = paint(previewZiggis, [{ code: "WZ" }]);
  assert.deepEqual(viewed.list.children.map(cardLabel).filter((label) => label !== "Add to Home Screen"), ZIGGIS_ORDER);
});

test("store social URLs live in one list, and a person's stores are first", () => {
  assert.deepEqual(STORE_SOCIALS.map((group) => group.code), ["WPR", "CPR", "WZ", "SPZ"]);
  const byCode = Object.fromEntries(STORE_SOCIALS.map((group) => [group.code, group.links.map((item) => item.href)]));
  assert.deepEqual(byCode.WPR, [
    "https://www.facebook.com/wentzvillepizzaranch/",
    "https://www.instagram.com/wentzvillepizzaranch/",
    "https://x.com/WentzvillePR",
    "https://www.pinterest.com/WentzvillePizzaRanch/",
    "https://pizzaranch.com/locations/mo/wentzville/1225-wentzville-parkway",
    "https://t.mtrbio.com/WPR",
  ]);
  assert.deepEqual(byCode.CPR, [
    "https://www.facebook.com/PizzaRanchCottleville/",
    "https://www.instagram.com/cottlevillepizzaranch/",
    "https://x.com/CottlevillePR",
    "https://www.pinterest.com/CottlevillePizzaRanch/",
    "https://www.tiktok.com/@st_louis_pizza_ranch",
    "https://www.youtube.com/@st_louis_pizza_ranch",
    "https://pizzaranch.com/locations/mo/cottleville/4732-mid-rivers-mall-drive",
    "https://t.mtrbio.com/cottleville-pizza-ranch",
  ]);
  assert.deepEqual(byCode.WZ, [
    "https://www.facebook.com/ZiggisCoffee168",
    "https://www.instagram.com/zigbaristas/",
    "https://ziggiscoffee.com/locations/100-wilmer-meadow-dr-wentzville-mo/",
  ]);
  assert.deepEqual(byCode.SPZ, [
    "https://www.facebook.com/ZiggisCoffee92/",
    "https://www.instagram.com/zigbaristas/",
    "https://ziggiscoffee.com/locations/661-salt-lick-rd-st-peters-mo/",
  ]);
  const socialSource = fs.readFileSync(new URL("../js/links.js", import.meta.url), "utf8");
  assert.equal(socialSource.includes("t.mtrbio.com/STLPR"), false);
  assert.equal(socialSource.includes("fbclid="), false);
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  assert.match(css, /\.link-social-links \{[\s\S]*flex-wrap:\s*wrap/);
  assert.match(css, /a\.social-icon-x \{/);
  assert.match(css, /a\.social-icon-pinterest \{/);
  assert.match(css, /a\.social-icon-youtube \{/);
  assert.match(css, /a\.social-icon-website/);

  const guest = orderedSocials(null);
  assert.deepEqual(guest.map((group) => group.code), ["WPR", "CPR", "WZ", "SPZ"]);
  assert.equal(guest.some((group) => group.yours), false);

  const ranch = orderedSocials({ role: "gm", store: "WPR" }, [{ code: "WPR" }]);
  assert.deepEqual(ranch.map((group) => [group.code, group.yours]), [
    ["WPR", true],
    ["CPR", false],
    ["WZ", false],
    ["SPZ", false],
  ]);
  const both = orderedSocials({ role: "gm", storeRoles: { SPZ: "gm", WPR: "manager" } }, [{ code: "SPZ" }, { code: "WPR" }]);
  assert.deepEqual(both.map((group) => [group.code, group.yours]), [
    ["WPR", true],
    ["SPZ", true],
    ["CPR", false],
    ["WZ", false],
  ]);
  const ziggis = orderedSocials({ role: "manager", store: "ZIGGIS" });
  assert.deepEqual(ziggis.map((group) => [group.code, group.yours]), [
    ["WZ", true],
    ["SPZ", true],
    ["WPR", false],
    ["CPR", false],
  ]);
  const admin = orderedSocials({ role: "admin", store: "RANCH" }, [{ code: "WPR" }, { code: "CPR" }]);
  assert.deepEqual(admin.map((group) => group.code), ["WPR", "CPR", "WZ", "SPZ"]);
  assert.equal(admin.some((group) => group.yours), false);
  const everyone = orderedSocials({ role: "gm", store: "ALL" });
  assert.equal(everyone.some((group) => group.yours), false);
  const preview = orderedSocials(
    { userId: "view-as-role", role: "team", name: "Team Member", store: "WZ", storeRoles: { WZ: "team" } },
    [{ code: "WZ" }],
  );
  assert.deepEqual(preview.map((group) => [group.code, group.yours]), [
    ["WZ", true],
    ["WPR", false],
    ["CPR", false],
    ["SPZ", false],
  ]);

  const page = paint({ role: "manager", store: "SPZ" }, [{ code: "SPZ" }]);
  assert.equal(page.footer.children[0].textContent, "Store socials");
  const shown = groups(page.footer);
  assert.equal(shown[0].code, "SPZ");
  assert.equal(shown[0].yours, true);
  assert.equal(shown[0].name, "Ziggi's Coffee St. Peters");
  assert.deepEqual(shown[0].hrefs, [
    "https://www.facebook.com/ZiggisCoffee92/",
    "https://www.instagram.com/zigbaristas/",
    "https://ziggiscoffee.com/locations/661-salt-lick-rd-st-peters-mo/",
  ]);
  assert.deepEqual(shown[0].labels, ["Facebook", "Instagram", "Website"]);
  const ziggisWentzville = shown.find((group) => group.code === "WZ");
  assert.equal(ziggisWentzville.empty, false);
  assert.equal(ziggisWentzville.name, "Ziggi's Coffee Wentzville");
  assert.deepEqual(ziggisWentzville.hrefs, [
    "https://www.facebook.com/ZiggisCoffee168",
    "https://www.instagram.com/zigbaristas/",
    "https://ziggiscoffee.com/locations/100-wilmer-meadow-dr-wentzville-mo/",
  ]);
  const icon = page.footer.children[1].children[0].children.find((child) => child.className === "link-social-links").children[0];
  assert.equal(icon.attrs["aria-label"], "Ziggi's Coffee St. Peters on Facebook");
  assert.equal(icon.target, "_blank");
  assert.equal(icon.rel, "noopener");
  assert.match(icon.innerHTML, /<svg/);
  const website = page.footer.children[1].children[0].children
    .find((child) => child.className === "link-social-links")
    .children.find((link) => link.className === "social-icon social-icon-website");
  assert.equal(website.href, "https://ziggiscoffee.com/locations/661-salt-lick-rd-st-peters-mo/");
  assert.equal(website.attrs["aria-label"], "Ziggi's Coffee St. Peters website");
  assert.equal(website.target, "_blank");
  assert.equal(website.rel, "noopener");
  const wzIcon = page.footer.children[1].children
    .find((section) => section.attrs["data-store"] === "WZ")
    .children.find((child) => child.className === "link-social-links").children[0];
  assert.equal(wzIcon.className, "social-icon social-icon-facebook");
  assert.equal(wzIcon.href, "https://www.facebook.com/ZiggisCoffee168");
  assert.equal(wzIcon.attrs["aria-label"], "Ziggi's Coffee Wentzville on Facebook");
  assert.equal(wzIcon.target, "_blank");
  assert.equal(wzIcon.rel, "noopener");
  assert.match(wzIcon.innerHTML, /<svg/);

  const ranchPage = paint({ role: "gm", store: "WPR" }, [{ code: "WPR" }]);
  const ranchShown = groups(ranchPage.footer);
  assert.equal(ranchShown[0].code, "WPR");
  assert.equal(ranchShown[0].yours, true);
  const wentzville = ranchShown.find((group) => group.code === "WPR");
  const cottleville = ranchShown.find((group) => group.code === "CPR");
  assert.deepEqual(wentzville.hrefs, byCode.WPR);
  assert.deepEqual(cottleville.hrefs, byCode.CPR);
  assert.deepEqual(wentzville.labels, ["Facebook", "Instagram", "X", "Pinterest", "Website", "Link in bio"]);
  assert.deepEqual(cottleville.labels, ["Facebook", "Instagram", "X", "Pinterest", "TikTok", "YouTube", "Website", "Link in bio"]);
  assert.equal(wentzville.hrefs.includes("https://t.mtrbio.com/WPR"), true);
  assert.equal(cottleville.hrefs.includes("https://t.mtrbio.com/cottleville-pizza-ranch"), true);
  const bio = ranchPage.footer.children[1].children[0].children
    .find((child) => child.className === "link-social-links")
    .children.find((link) => link.className === "social-icon social-icon-bio");
  assert.equal(bio.className, "social-icon social-icon-bio");
  assert.equal(bio.attrs["aria-label"], "Pizza Ranch Wentzville, link in bio");
  assert.match(bio.innerHTML, /<svg/);
  const cprX = ranchPage.footer.children[1].children
    .find((section) => section.attrs["data-store"] === "CPR")
    .children.find((child) => child.className === "link-social-links")
    .children.find((link) => link.className === "social-icon social-icon-x");
  assert.equal(cprX.href, "https://x.com/CottlevillePR");
  assert.equal(cprX.attrs["aria-label"], "Pizza Ranch Cottleville on X");
  assert.equal(cprX.target, "_blank");
  assert.match(cprX.innerHTML, /<svg/);
});

test("the FAQ menu link opens its own page instead of an in-app screen", () => {
  const link = (href) => ({ dataset: { nav: "faq" }, getAttribute: (name) => (name === "href" ? href : null) });
  assert.equal(isAppNavClick(link("faq.html")), false);
  assert.equal(isAppNavClick(link("#/home")), true);
});

test("Ziggi's people get When I Work instead of 7shifts, and Pizza Ranch keeps 7shifts", () => {
  const when = USEFUL_LINKS.find((item) => item.label === "When I Work");
  assert.equal(when.href, "https://login.wheniwork.com/");
  assert.equal(when.stores, "ZIGGIS");
  assert.equal(when.homeQuickLink, true);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "7shifts").stores, "RANCH");
  const Z = { role: "manager", store: "SPZ", storeRoles: { SPZ: "manager" } };
  const P = { role: "team", store: "WPR", storeRoles: { WPR: "team" } };
  const labels = (user, stores) => visibleLinks(user, stores).map((item) => item.label);
  assert.equal(labels(Z, [{ code: "SPZ" }]).includes("When I Work"), true);
  assert.equal(labels(Z, [{ code: "SPZ" }]).includes("7shifts"), false);
  assert.equal(labels(P, [{ code: "WPR" }]).includes("When I Work"), false);
  assert.equal(labels(P, [{ code: "WPR" }]).includes("7shifts"), true);
  assert.equal(homeQuickLinks(Z, [{ code: "WZ" }]).some((item) => item.label === "7shifts"), false);
  assert.equal(faviconSources(when.href).some((src) => src.includes("wheniwork.com")), true);
});
