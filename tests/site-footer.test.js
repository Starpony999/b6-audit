import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(name) {
  return fs.readFileSync(path.join(root, name), "utf8");
}

test("every app shell uses the same full-width site footer", () => {
  const index = read("index.html");
  for (const rel of ["index.html", "pr/index.html", "ziggis/index.html"]) {
    const html = read(rel);
    assert.match(html, /<footer id="siteFooter" class="site-footer no-print">/);
    assert.equal(html.includes('id="siteFooter" class="site-footer no-print" hidden'), false);
    assert.equal(html.includes('class="gh-foot"'), false);
    assert.match(html, /For B6 team members\./);
    assert.match(html, /Pizza Ranch: Cottleville, Wentzville/);
    assert.match(html, /Ziggi's Coffee: St\. Peters, Wentzville/);
    assert.match(html, /Need help\? Ask your manager or an admin\./);
    assert.match(html, /© 2026 B6 Management/);
    const footer = html.slice(html.indexOf('id="siteFooter"'), html.indexOf("</footer>", html.indexOf('id="siteFooter"')));
    assert.ok(footer.indexOf(">FAQ<") < footer.indexOf("Need help?"));
    assert.ok(footer.indexOf(">Feedback<") < footer.indexOf("Need help?"));
    const login = html.slice(html.indexOf('id="view-login"'), html.indexOf('id="view-settings"'));
    assert.equal(login.includes("faq.html"), false);
    assert.doesNotMatch(login, />FAQ</);
  }
  assert.equal(index.includes("gh-foot"), false);
});

test("the footer sticks to the bottom of short pages and follows long pages", () => {
  const css = read("css/app.css");
  assert.match(css, /body \{[^}]*display:\s*flex/);
  assert.match(css, /body \{[^}]*flex-direction:\s*column/);
  assert.match(css, /body \{[^}]*min-height:\s*100dvh/);
  assert.match(css, /main \{[^}]*flex:\s*1 0 auto/);
  assert.match(css, /\.site-footer \{[^}]*width:\s*100%/);
  assert.match(css, /\.site-footer \{[^}]*border-top:\s*5px solid var\(--footer-line\)/);
  assert.doesNotMatch(css, /\.site-footer \{[^}]*position:\s*fixed/);
  assert.match(css, /\[data-theme="pizza-ranch"\] \.site-footer \{ --footer-line: #5C1016; \}/);
  assert.match(css, /\[data-theme="ziggis"\] \.site-footer \{ --footer-line: #441F20; \}/);
  assert.doesNotMatch(css, /\.site-footer-logo \{[^}]*filter:/);
  assert.doesNotMatch(css, /\.site-footer-logo \{[^}]*background:\s*#F0E5D1/);
  assert.match(css, /\.site-footer-links \{[^}]*flex-direction:\s*column/);
  assert.match(css, /\[data-theme="ziggis"\] \.site-footer \{ --footer-line: #441F20; \}/);
  assert.match(css, /@media \(max-width: 699px\) \{\s*\.site-footer-brand \{ display: none; \}/);
  assert.doesNotMatch(css, /@media \(max-width: 699px\) \{\s*\.site-footer-help \{ display: none; \}/);
});

test("the pre-login page keeps the B6 footer and hides FAQ and Feedback", () => {
  const guest = read("css/guest-home.css");
  assert.match(guest, /html\.is-guest \.site-footer \{[^}]*--footer-line: #ECA83A/);
  assert.match(guest, /html\.is-guest \.site-footer-links \{[^}]*display:\s*none/);
  assert.doesNotMatch(guest, /html\.is-guest \.site-footer \{\s*display:\s*none/);
  assert.doesNotMatch(guest, /\.gh-foot/);
  assert.match(read("js/app.js"), /link\.hidden = !signedIn/);
});

test("the FAQ page footer matches the site footer content and accent line", () => {
  const css = read("css/faq.css");
  assert.match(css, /html\[data-brand="pizza-ranch"\] \{[\s\S]*--foot-rule: #5C1016;/);
  assert.match(css, /html\[data-brand="ziggis"\] \{[\s\S]*--foot-rule: #441F20;/);
  assert.match(css, /html\[data-brand="b6"\] \{[\s\S]*--foot-rule: #ECA83A;/);
  assert.match(css, /footer \{[^}]*border-top:\s*5px solid var\(--foot-rule\)/);
  assert.doesNotMatch(css, /\.flogo \{[^}]*filter:/);
  assert.doesNotMatch(css, /\.flogo \{[^}]*background:\s*#F0E5D1/);
  assert.match(css, /html\[data-brand="ziggis"\] \{[\s\S]*--foot-bg: #4B96AB;/);
  assert.match(css, /html\[data-brand="ziggis"\] \{[\s\S]*--foot-fg: #FFFFFF;/);
  assert.match(css, /\.foot-links \{[^}]*flex-direction:\s*column/);
  assert.match(css, /@media \(max-width: 699px\) \{\s*\.foot-l \{ display: none; \}/);
  assert.doesNotMatch(css, /@media \(max-width: 699px\) \{\s*\.foot-r \{ display: none; \}/);
  assert.match(read("js/faq.js"), /feedbackLink\.textContent = "Feedback"/);
  assert.match(read("js/faq.js"), /right\.appendChild\(links\);\s*right\.appendChild\(need\);/);
});
