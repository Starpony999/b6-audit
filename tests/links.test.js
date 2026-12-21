import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  accessForLinks,
  faviconSources,
  faviconSrc,
  homeQuickLinks,
  isAppNavClick,
  linkVisible,
  orderedSocials,
  renderUsefulLinks,
  STORE_SOCIALS,
  USEFUL_LINKS,
  visibleLinks,
} from "../js/links.js";

const FORM = "https://docs.google.com/forms/d/e/1FAIpQLSfTtLq1g46gHuJmjVOQACQf6borQ-U-Gmp5nxNovkAsyvf_iA/viewform?usp=sharing&ouid=105390389904437266502";
const FUNZONE = "https://starpony999.github.io/funzone-inventory/";
const SEVEN = "https://app.7shifts.com/";
const WHATSAPP = "https://web.whatsapp.com/";
const PAYROLL = "https://secure.ipsonline.net/";
const PRU = "https://pizzaranch.discoverlink.com";
const RANCHNET = "https://pizzaranch.sharepoint.com/sites/Ex";

const SHARED = ["Team Member Tuesday Form", "7shifts", "WhatsApp", "Payroll/HR"];
const RANCH_ONLY = ["FunZone Inventory App", "PRU", "RanchNet"];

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
  assert.deepEqual(USEFUL_LINKS.map((item) => item.label), SHARED.slice(0, 1).concat(RANCH_ONLY[0], SHARED.slice(1), RANCH_ONLY.slice(1)));
  assert.equal(USEFUL_LINKS[0].href, FORM);
  assert.equal(USEFUL_LINKS[0].stores, undefined);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "FunZone Inventory App").href, FUNZONE);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "FunZone Inventory App").stores, "RANCH");
  assert.equal(USEFUL_LINKS.find((item) => item.label === "7shifts").href, SEVEN);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "WhatsApp").href, WHATSAPP);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "Payroll/HR").href, PAYROLL);
  assert.equal(USEFUL_LINKS.some((item) => item.label === "IPS"), false);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "PRU").href, PRU);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "PRU").stores, "RANCH");
  assert.equal(USEFUL_LINKS.find((item) => item.label === "RanchNet").href, RANCHNET);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "RanchNet").stores, "RANCH");
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="view-links"/);
  assert.match(html, /id="linkList"/);
  assert.match(html, /id="linkSocials"/);
  assert.equal(html.includes("Coming soon"), false);
  const routes = fs.readFileSync(new URL("../js/routes.js", import.meta.url), "utf8");
  assert.match(routes, /name === "login" \|\| name === "links"/);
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
    getAttribute: () => "#/links",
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
  assert.deepEqual(
    ["Payroll/HR", "7shifts", "PRU", "WhatsApp"].map((label) => ranchPage.list.children.some((node) => cardLabel(node) === label)),
    [true, true, true, true],
  );
});

test("home quick links use the same store rules and leave the other cards on Links only", () => {
  const flagged = USEFUL_LINKS.filter((item) => item.homeQuickLink).map((item) => item.label);
  assert.deepEqual(flagged, ["7shifts", "WhatsApp", "Payroll/HR", "PRU"]);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "Team Member Tuesday Form").homeQuickLink, undefined);
  assert.equal(USEFUL_LINKS.find((item) => item.label === "RanchNet").homeQuickLink, undefined);
  const ranch = { role: "team", store: "WPR", storeRoles: { WPR: "team" } };
  const ziggis = { role: "manager", store: "SPZ", storeRoles: { SPZ: "manager" } };
  const admin = { role: "admin", admin: true, store: "ZIGGIS" };
  const preview = { userId: "view-as-role", role: "team", name: "Team Member", store: "WZ", storeRoles: { WZ: "team" } };
  assert.deepEqual(homeQuickLinks(ranch, [{ code: "WPR" }]).map((item) => item.label), ["Payroll/HR", "7shifts", "PRU", "WhatsApp"]);
  assert.deepEqual(homeQuickLinks(ziggis, [{ code: "SPZ" }]).map((item) => item.label), ["Payroll/HR", "7shifts", "WhatsApp"]);
  assert.deepEqual(homeQuickLinks(admin, [{ code: "SPZ" }]).map((item) => item.label), ["Payroll/HR", "7shifts", "PRU", "WhatsApp"]);
  assert.equal(homeQuickLinks(preview, [{ code: "WZ" }]).some((item) => item.label === "PRU"), false);
  assert.equal(homeQuickLinks(null).some((item) => item.label === "PRU"), false);
  assert.equal(homeQuickLinks(null).some((item) => item.label === "Payroll/HR"), true);
  assert.equal(homeQuickLinks(ranch, [{ code: "WPR" }]).every((item) => visibleLinks(ranch, [{ code: "WPR" }]).some((card) => card.href === item.href)), true);
});

test("shared cards show before sign-in, and Pizza Ranch cards wait for a Ranch person", () => {
  assert.deepEqual(visibleLinks(null).map((item) => item.label), SHARED);
  const guest = paint(null);
  assert.deepEqual(guest.list.children.map(cardLabel), SHARED.concat(["Add to Home Screen"]));
  assert.equal(guest.list.children.every((node) => node.className === "link-card"), true);
  const form = guest.list.children[0];
  assert.equal(form.href, FORM);
  assert.equal(form.target, "_blank");
  assert.equal(form.rel, "noopener");
  const icon = form.children.find((child) => child.className === "link-mark");
  const img = icon.children.find((child) => child.tag === "img");
  assert.equal(img.src, faviconSrc(FORM));
  assert.match(img.src, /google\.com\/s2\/favicons/);
  assert.match(img.src, /docs\.google\.com/);
  assert.equal(img.attrs.referrerpolicy, "no-referrer");
  const letter = icon.children.find((child) => child.className === "link-fallback");
  assert.equal(letter.hidden, true);
  assert.equal(letter.textContent, "T");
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
  assert.deepEqual(visibleLinks(ranch, [{ code: "WPR" }]).map((item) => item.label), SHARED.slice(0, 1).concat(RANCH_ONLY[0], SHARED.slice(1), RANCH_ONLY.slice(1)));
  assert.deepEqual(visibleLinks(ziggis, [{ code: "SPZ" }]).map((item) => item.label), SHARED);
  assert.deepEqual(visibleLinks(admin, [{ code: "WPR" }]).map((item) => item.label), USEFUL_LINKS.map((item) => item.label));
  assert.deepEqual(visibleLinks(allAccess).map((item) => item.label), USEFUL_LINKS.map((item) => item.label));
  assert.equal(linkVisible({ stores: "ZIGGIS" }, accessForLinks(ziggis, [{ code: "SPZ" }])), true);
  assert.equal(linkVisible({ stores: "ZIGGIS" }, accessForLinks(ranch, [{ code: "WPR" }])), false);
  assert.equal(linkVisible({ stores: "RANCH" }, accessForLinks({ role: "team", store: "RANCH" })), true);
  assert.equal(linkVisible({ stores: "RANCH" }, accessForLinks({ role: "team", store: "ZIGGIS" })), false);
  const cleared = { role: "gm", store: "ALL", storeRoles: {} };
  assert.deepEqual(visibleLinks(cleared, []).map((item) => item.label), SHARED);
  assert.equal(linkVisible({ stores: "RANCH" }, accessForLinks(cleared, [])), false);
  assert.deepEqual(orderedSocials(cleared, []).map((group) => group.yours), [false, false, false, false]);

  const ranchPage = paint(ranch, [{ code: "WPR" }]);
  assert.equal(ranchPage.list.children.some((node) => cardLabel(node) === "FunZone Inventory App"), true);
  assert.equal(ranchPage.list.children.some((node) => cardLabel(node) === "PRU"), true);
  const ziggisPage = paint(ziggis, [{ code: "SPZ" }]);
  assert.equal(ziggisPage.list.children.some((node) => cardLabel(node) === "FunZone Inventory App"), false);
  assert.equal(ziggisPage.list.children.some((node) => cardLabel(node) === "RanchNet"), false);
  assert.equal(faviconSources(SEVEN).some((src) => src.includes("domain=7shifts.com")), true);
  assert.equal(faviconSources(WHATSAPP)[0], "https://web.whatsapp.com/favicon.ico");
  assert.equal(faviconSources(FUNZONE)[0], "https://starpony999.github.io/funzone-inventory/favicon.ico");
  assert.equal(faviconSources(PAYROLL).some((src) => src.includes("domain=ipsonline.net")), true);
  assert.equal(faviconSources(RANCHNET).some((src) => src.includes("domain=sharepoint.com")), true);
  assert.match(faviconSrc(FORM), /domain=docs\.google\.com/);
  assert.equal(faviconSrc("not a url"), "");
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
