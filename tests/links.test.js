import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { isAppNavClick, renderUsefulLinks, USEFUL_LINKS, visibleUsefulLinks } from "../js/links.js";

const FORM = "https://docs.google.com/forms/d/e/1FAIpQLSfTtLq1g46gHuJmjVOQACQf6borQ-U-Gmp5nxNovkAsyvf_iA/viewform?usp=sharing&ouid=105390389904437266502";
const FUNZONE = "https://starpony999.github.io/funzone-inventory/";

test("the Links page lists outside pages and stays open without a sign-in", () => {
  assert.deepEqual(USEFUL_LINKS, [
    { label: "Team Member Tuesday Form", href: FORM },
    { label: "FunZone Inventory App", href: FUNZONE, brands: ["ranch"] },
  ]);
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="view-links"/);
  assert.match(html, /id="linkList"/);
  assert.equal(html.includes("Coming soon"), false);
  const routes = fs.readFileSync(new URL("../js/routes.js", import.meta.url), "utf8");
  assert.match(routes, /name === "login" \|\| name === "links"/);
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /renderUsefulLinks\(root, viewingStores\(\)\)/);
  const home = fs.readFileSync(new URL("../js/home.js", import.meta.url), "utf8");
  assert.equal(home.includes(FUNZONE), false);
  assert.equal(home.includes("Fun Zone"), false);
});

test("Pizza Ranch links stay hidden for a Ziggi's-only person", () => {
  assert.deepEqual(visibleUsefulLinks([{ code: "WZ" }]).map((item) => item.label), [
    "Team Member Tuesday Form",
  ]);
  assert.deepEqual(visibleUsefulLinks([{ code: "WPR" }]).map((item) => item.label), [
    "Team Member Tuesday Form",
    "FunZone Inventory App",
  ]);
  assert.equal(visibleUsefulLinks(null).length, USEFUL_LINKS.length);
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

function linkRoot(installed) {
  function make(tag) {
    return {
      tag,
      className: "",
      href: "",
      target: "",
      rel: "",
      textContent: "",
      type: "",
      attrs: {},
      setAttribute(key, value) { this.attrs[key] = value; },
    };
  }
  return {
    children: [],
    ownerDocument: {
      defaultView: null,
      documentElement: { classList: { contains() { return installed; } } },
      createElement: make,
    },
    replaceChildren() { this.children = []; },
    appendChild(child) { this.children.push(child); },
  };
}

test("Links cards share one style, and Add to Home Screen is hidden after install", () => {
  const root = linkRoot(false);
  renderUsefulLinks(root);
  assert.deepEqual(root.children.map((node) => node.textContent), [
    "Team Member Tuesday Form",
    "FunZone Inventory App",
    "Add to Home Screen",
  ]);
  assert.equal(root.children.every((node) => node.className === "link-card"), true);
  const install = root.children[2];
  assert.equal(install.tag, "button");
  assert.equal(install.type, "button");
  assert.equal(install.attrs["data-install"], "");
  assert.equal(install.attrs["data-install-trigger"], "");
  assert.equal(root.children[1].href, FUNZONE);
  assert.equal(root.children[1].target, "_blank");

  const hidden = linkRoot(true);
  renderUsefulLinks(hidden);
  assert.deepEqual(hidden.children.map((node) => node.textContent), [
    "Team Member Tuesday Form",
    "FunZone Inventory App",
  ]);
});
