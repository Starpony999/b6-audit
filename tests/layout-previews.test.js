import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { HOME_LAYOUTS } from "../js/home-layout.js";
import { layoutPreviewSrc, layoutPreviewTheme, LAYOUT_PREVIEW_THEMES } from "../js/layout-previews.js";
import { installDom } from "./dom-harness.js";
import { renderSettings } from "../js/settings.js";

installDom();

const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, value),
  };
}

function mount(ctx) {
  const root = document.createElement("div");
  document.body.appendChild(root);
  renderSettings(root, Object.assign({
    user: { name: "Abbey Stone", email: "Abbey@example.com", role: "manager" },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    storage: memory(),
    api() { return Promise.resolve({}); },
    theme: "b6",
  }, ctx || {}));
  return root;
}

test("each home layout has a themed preview, and an unknown theme uses B6", () => {
  assert.deepEqual(HOME_LAYOUTS.map((item) => item.id), ["scorecard", "today", "launcher", "feed"]);
  HOME_LAYOUTS.forEach((item) => {
    assert.ok(item.title);
    assert.equal(item.blurb.split("\n").length, 1);
    LAYOUT_PREVIEW_THEMES.forEach((theme) => {
      assert.equal(layoutPreviewSrc(theme, item.id), "assets/layout-previews/" + theme + "-" + item.id + ".png");
    });
  });
  assert.equal(layoutPreviewTheme("nope"), "b6");
  assert.equal(layoutPreviewSrc("ranch", "today"), "assets/layout-previews/b6-today.png");
  assert.equal(layoutPreviewTheme("pizza-ranch"), "pizza-ranch");
});

test("preview files are real pictures and each theme is its own picture", () => {
  const hashes = new Map();
  HOME_LAYOUTS.forEach((item) => {
    const seen = new Set();
    LAYOUT_PREVIEW_THEMES.forEach((theme) => {
      const file = path.join(rootDir, layoutPreviewSrc(theme, item.id));
      const bytes = fs.readFileSync(file);
      assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", file);
      assert.ok(bytes.length > 10000, file);
      const hash = crypto.createHash("sha256").update(bytes).digest("hex");
      assert.equal(seen.has(hash), false, theme + " " + item.id + " matches another theme");
      seen.add(hash);
      hashes.set(theme + ":" + item.id, bytes.length);
    });
  });
  assert.equal(hashes.size, HOME_LAYOUTS.length * LAYOUT_PREVIEW_THEMES.length);
});

test("layout cards use theme text colors, stack on a phone, and sit two-up on a wider screen", () => {
  const css = fs.readFileSync(path.join(rootDir, "css/app.css"), "utf8");
  const choice = css.match(/\.layout-choice\s*\{([^}]+)\}/);
  const mark = css.match(/\.layout-mark\s*\{([^}]+)\}/);
  const zoom = css.match(/button\.layout-zoom\s*\{([^}]+)\}/);
  assert.ok(choice && mark && zoom);
  assert.match(choice[1], /color:\s*var\(--ink\)/);
  assert.match(mark[1], /background:\s*var\(--maroon\)/);
  assert.match(mark[1], /color:\s*var\(--on-brand\)/);
  assert.match(zoom[1], /background:\s*transparent/);
  assert.match(zoom[1], /color:\s*var\(--brand-text\)/);
  [choice[1], mark[1], zoom[1]].forEach((block) => {
    assert.doesNotMatch(block, /#[0-9A-Fa-f]{3,8}/);
  });
  assert.match(css, /\.layout-choices\s*\{[^}]*grid-template-columns:\s*1fr;/);
  assert.match(css, /@media \(min-width:\s*700px\)\s*\{[^}]*\.layout-choices\s*\{[^}]*grid-template-columns:\s*1fr 1fr;/);
});

test("Settings no longer shows the page layout cards or preview lightbox", () => {
  const root = mount({ storage: memory(), theme: "pizza-ranch" });
  assert.equal(root.querySelector("#settings-layout"), null);
  assert.equal(root.querySelector(".layout-choice"), null);
  assert.equal(document.getElementById("layoutLightbox"), null);
});
