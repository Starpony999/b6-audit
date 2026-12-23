import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { HOME_LAYOUTS, readHomeLayout } from "../js/home-layout.js";
import { layoutPreviewSrc, layoutPreviewTheme, LAYOUT_PREVIEW_THEMES } from "../js/layout-previews.js";
import { installDom, keydown } from "./dom-harness.js";
import { renderSettings } from "../js/settings.js";

installDom();

const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const BOTH = [
  { code: "WPR", label: "Pizza Ranch Wentzville" },
  { code: "WZ", label: "Ziggi's Coffee Wentzville" },
];

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, value),
  };
}

function user() {
  return { name: "Abbey Stone", email: "Abbey@example.com", role: "manager" };
}

function mount(ctx) {
  const root = document.createElement("div");
  document.body.appendChild(root);
  renderSettings(root, Object.assign({
    user: user(),
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    storage: memory(),
    api(action, payload) {
      if (action === "saveHomeLayoutConfig") {
        return Promise.resolve({ ok: true, homeLayoutConfig: payload && payload.homeLayoutConfig });
      }
      return Promise.resolve({});
    },
    theme: "b6",
  }, ctx || {}));
  return root;
}

function choice(root, id) {
  const input = root.querySelectorAll("#settings-layout input").find((node) => node.value === id);
  return input ? input.closest(".layout-choice") : null;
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

test("settings shows Store Scorecard as the default layout card", () => {
  const storage = memory();
  const root = mount({ storage, theme: "pizza-ranch" });
  const cards = root.querySelectorAll("#settings-layout .layout-choice");
  assert.equal(cards.length, 1);
  assert.equal(root.querySelector("#settings-layout").getAttribute("role"), null);
  assert.equal(root.querySelector(".layout-choices").getAttribute("role"), "radiogroup");
  const item = HOME_LAYOUTS.find((layout) => layout.id === "scorecard");
  const card = cards[0];
  const input = card.querySelector("input");
  assert.equal(input.value, item.id);
  assert.equal(input.name, "settingsLayout");
  assert.equal(card.querySelector("strong").textContent, item.title);
  assert.equal(card.querySelector(".muted").textContent, item.blurb);
  assert.equal(card.querySelector("img").getAttribute("src") || card.querySelector("img").src, layoutPreviewSrc("pizza-ranch", item.id));
  assert.equal(card.querySelector("img").alt, "");
  assert.equal(card.querySelector("button").textContent, "View larger");
  assert.equal(card.querySelector("button").getAttribute("aria-label"), "View larger: " + item.title);
  const current = root.querySelectorAll(".layout-choice.is-current");
  assert.equal(current.length, 1);
  assert.equal(current[0].querySelector("input").value, "scorecard");
  assert.equal(current[0].querySelector(".layout-mark").textContent, "Current");
  assert.match(root.querySelector("#settings-layout").textContent, /custom layout/i);
});

test("the page theme is used when settings is not given one", () => {
  document.documentElement.setAttribute("data-theme", "ziggis");
  const root = mount({ theme: "" });
  assert.equal(root.querySelector(".layout-choice img").src, layoutPreviewSrc("ziggis", "scorecard"));
  document.documentElement.removeAttribute("data-theme");
});

test("tapping Store Scorecard saves that layout", async () => {
  const storage = memory();
  const picked = [];
  const calls = [];
  const root = mount({
    storage,
    api(action, payload) {
      calls.push({ action, payload });
      if (action === "saveHomeLayoutConfig") {
        return Promise.resolve({ ok: true, homeLayoutConfig: payload && payload.homeLayoutConfig });
      }
      return Promise.resolve({});
    },
    onLayout(id) { picked.push(id); },
  });
  const scorecard = choice(root, "scorecard");
  scorecard.querySelector("strong").click();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(picked, ["scorecard"]);
  assert.equal(calls.some((call) => call.action === "saveHomeLayoutConfig"), true);
  assert.equal(readHomeLayout(storage, user(), [{ code: "WPR" }]), "scorecard");
  const current = root.querySelectorAll(".layout-choice.is-current");
  assert.equal(current.length, 1);
  assert.equal(current[0].querySelector("input").value, "scorecard");
  assert.match(root.querySelector('#settings-layout [role="status"]').textContent, /Store Scorecard/);
  scorecard.querySelector("button").click();
  assert.deepEqual(picked, ["scorecard"]);
  assert.equal(readHomeLayout(storage, user(), [{ code: "WPR" }]), "scorecard");
});

test("view larger opens that preview and does not change the layout", () => {
  const storage = memory();
  const root = mount({ storage, theme: "ziggis", stores: BOTH, user: { name: "Abbey Stone", email: "Abbey@example.com", role: "admin" } });
  assert.equal(root.querySelector(".layout-choice.is-current input").value, "scorecard");
  const scorecard = choice(root, "scorecard");
  scorecard.querySelector("button").click();
  const box = document.getElementById("layoutLightbox");
  assert.equal(box.hidden, false);
  assert.equal(box.querySelector("h2").textContent, "Store Scorecard");
  assert.equal(box.querySelector("img").src, layoutPreviewSrc("ziggis", "scorecard"));
  assert.equal(box.querySelector("img").alt, "Store Scorecard preview");
  assert.match(box.querySelector("p").textContent, /store/i);
  assert.equal(document.activeElement.id, "layoutLightboxClose");
  assert.equal(readHomeLayout(storage, { email: "Abbey@example.com", role: "admin" }, BOTH), "scorecard");
  keydown("Escape");
  assert.equal(box.hidden, true);
  scorecard.querySelector("button").click();
  assert.equal(box.hidden, false);
  box.click();
  assert.equal(box.hidden, true);
  assert.equal(document.querySelectorAll("#layoutLightbox").length, 1);
});

test("a layout that cannot be saved tells the person", async () => {
  const root = mount({
    storage: memory(),
    api() { return Promise.reject(Object.assign(new Error("That layout could not be saved."), { code: "offline" })); },
  });
  choice(root, "scorecard").querySelector("strong").click();
  await Promise.resolve();
  await Promise.resolve();
  const status = root.querySelector('#settings-layout [role="status"]');
  assert.equal(status.className, "error");
  assert.match(status.textContent, /could not be saved/);
});
