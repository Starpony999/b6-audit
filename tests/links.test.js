import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { isAppNavClick, USEFUL_LINKS } from "../js/links.js";

const FORM = "https://docs.google.com/forms/d/e/1FAIpQLSfTtLq1g46gHuJmjVOQACQf6borQ-U-Gmp5nxNovkAsyvf_iA/viewform?usp=sharing&ouid=105390389904437266502";

test("the Links page has one outside form and stays open without a sign-in", () => {
  assert.deepEqual(USEFUL_LINKS, [{ label: "Team Member Tuesday Form", href: FORM }]);
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="view-links"/);
  assert.match(html, /id="linkList"/);
  assert.equal(html.includes("Coming soon"), false);
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /name === "login" \|\| name === "links"/);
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
