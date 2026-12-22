import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  ACTIVE_COMPANY_KEY,
  ACTIVE_LAYOUT_KEY,
  ACTIVE_STORE_KEY,
  THEME_COLORS,
  THEME_KEY,
  applyBrandTheme,
  previewTheme,
  saveThemeMemory,
  screenStore,
  themeForAccount,
  themeForCompany,
  themeForStore,
  themeStoreCode,
} from "../js/theme.js";

function channel(hex, index) {
  const value = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function contrast(a, b) {
  const lum = (hex) => 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
  const hi = Math.max(lum(a), lum(b));
  const lo = Math.min(lum(a), lum(b));
  return (hi + 0.05) / (lo + 0.05);
}

test("a person sees one brand theme, and everyone else stays on B6", () => {
  assert.equal(themeForAccount(null, []), "b6");
  assert.equal(themeForAccount({ role: "manager" }, []), "b6");
  assert.equal(themeForAccount({ role: "admin" }, [{ code: "WPR" }]), "b6");
  assert.equal(themeForAccount({ role: "gm" }, [{ code: "WPR" }, { code: "CPR" }]), "pizza-ranch");
  assert.equal(themeForAccount({ role: "manager" }, [{ code: "cpr" }]), "pizza-ranch");
  assert.equal(themeForAccount({ role: "manager" }, [{ code: "WZ" }, { code: "SPZ" }]), "ziggis");
  assert.equal(themeForAccount({ role: "gm" }, ["spz"]), "ziggis");
  assert.equal(themeForAccount({ role: "manager" }, [{ code: "WPR" }, { code: "WZ" }]), "b6");
  assert.equal(themeForAccount({ role: "gm" }, [{ code: "WPR" }, { code: "CPR" }, { code: "WZ" }, { code: "SPZ" }]), "b6");
});

test("Pizza Ranch uses the Brand Standard Guide palette", () => {
  const ranch = THEME_COLORS["pizza-ranch"];
  assert.equal(ranch.placeholder, undefined);
  assert.equal(ranch.maroon, "#AD1F2A");
  assert.equal(ranch.cream, "#F0E4D1");
  assert.equal(ranch.white, "#FFFFFF");
  assert.equal(ranch.brown, "#4C2310");
  assert.equal(ranch.red, "#DD3328");
  assert.equal(ranch.yellow, "#ECA83A");
  assert.equal(ranch.tan, "#D6A471");
  assert.equal(ranch.ink, "#4C2310");
  assert.equal(ranch.card, "#FFFFFF");
  assert.equal(ranch.line, "#D6A471");
  assert.equal(ranch.accent, "#ECA83A");
  const source = fs.readFileSync(new URL("../js/theme.js", import.meta.url), "utf8");
  assert.equal(source.includes("PLACEHOLDER"), false);
  assert.match(source, /Brand Standard Guide 24-25/);
  assert.ok(contrast("#ECA83A", "#AD1F2A") >= 3);
  assert.ok(contrast("#ECA83A", "#F0E4D1") < 3);
});

test("each theme points at its header logo and logout returns to B6", () => {
  assert.equal(THEME_COLORS.b6.logo, "assets/b6-logo.png");
  assert.equal(THEME_COLORS["pizza-ranch"].logo, "assets/logo-pizza-ranch.png");
  assert.equal(THEME_COLORS.ziggis.logo, "assets/logo-ziggis.png");
  assert.equal(THEME_COLORS["pizza-ranch"].logoAlt, "Pizza Ranch");
  assert.equal(THEME_COLORS.ziggis.logoAlt, "Ziggi's Coffee");
  const el = { dataset: {}, style: { props: {}, setProperty(key, value) { this.props[key] = value; } } };
  assert.equal(applyBrandTheme("ziggis", el), "ziggis");
  assert.equal(applyBrandTheme("b6", el), "b6");
});

test("Ziggi's uses white on blue and brown on the cream", () => {
  assert.equal(THEME_COLORS.ziggis.maroon, "#4B96AB");
  assert.equal(THEME_COLORS.ziggis.cream, THEME_COLORS.b6.cream);
  assert.equal(THEME_COLORS.ziggis.ink, "#441F20");
  assert.equal(THEME_COLORS.ziggis.brandText, "#441F20");
  assert.equal(THEME_COLORS.ziggis.onBrand, "#FFFFFF");
  assert.equal(THEME_COLORS.ziggis.accent, "#8A5A12");
  assert.notEqual(THEME_COLORS.ziggis.ink, THEME_COLORS.b6.ink);
  assert.notEqual(THEME_COLORS.ziggis.onBrand, THEME_COLORS.ziggis.ink);
  assert.ok(contrast("#441F20", THEME_COLORS.ziggis.cream) >= 4.5);
  assert.ok(contrast("#441F20", THEME_COLORS.ziggis.card) >= 4.5);
});

test("each theme keeps readable text, and Ziggi's puts white only on its blue", () => {
  Object.entries(THEME_COLORS).forEach(([name, theme]) => {
    const onBrand = theme.onBrand || theme.cream;
    const brandText = theme.brandText || theme.maroon;
    if (name === "ziggis") {
      assert.equal(onBrand, "#FFFFFF");
    } else {
      assert.ok(contrast(onBrand, theme.maroon) >= 4.5, name + " text on the header");
    }
    assert.ok(contrast(brandText, theme.cream) >= 4.5, name + " headings on the page");
    assert.ok(contrast(theme.ink, theme.cream) >= 4.5, name + " body text");
    assert.ok(contrast(theme.ink, theme.card) >= 4.5, name + " text on a card");
  });
});

test("the page fallback matches the B6 colors and a theme can be cleared", () => {
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  const root = css.match(/:root\s*\{([^}]+)\}/)[1];
  ["maroon", "cream", "ink", "card", "line"].forEach((name) => {
    const found = root.match(new RegExp("--" + name + ":\\s*(#[0-9A-Fa-f]{6})"));
    assert.equal(found[1].toUpperCase(), THEME_COLORS.b6[name].toUpperCase());
  });
  const el = { dataset: {}, style: { props: {}, setProperty(key, value) { this.props[key] = value; } } };
  assert.equal(applyBrandTheme("pizza-ranch", el), "pizza-ranch");
  assert.equal(el.dataset.theme, "pizza-ranch");
  assert.equal(el.style.props["--maroon"], THEME_COLORS["pizza-ranch"].maroon);
  assert.equal(applyBrandTheme("missing", el), "b6");
  assert.equal(el.dataset.theme, "b6");
  assert.equal(el.style.props["--maroon"], THEME_COLORS.b6.maroon);
});

const BOTH = [
  { code: "WPR" },
  { code: "CPR" },
  { code: "WZ" },
  { code: "SPZ" },
];

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, value),
  };
}

function fakePage() {
  const meta = {
    content: "#451C1D",
    setAttribute(name, value) { if (name === "content") this.content = value; },
  };
  const logo = { src: "assets/b6-logo.png", alt: "B6 Management Group" };
  const root = { dataset: {}, style: { props: {}, setProperty(key, value) { this.props[key] = value; } } };
  return {
    documentElement: root,
    querySelector(sel) {
      if (sel === 'meta[name="theme-color"]') return meta;
      if (sel === ".brand img") return logo;
      return null;
    },
    meta,
    logo,
    root,
  };
}

test("an admin switching company or store gets that brand, and All companies stays B6", () => {
  const admin = { role: "admin", email: "cassidy@example.com" };
  const manager = { role: "manager", email: "sam@example.com" };
  assert.equal(themeForCompany("ranch"), "pizza-ranch");
  assert.equal(themeForCompany("ziggis"), "ziggis");
  assert.equal(themeForCompany("all"), "");
  assert.equal(themeForStore("WPR"), "pizza-ranch");
  assert.equal(themeForStore("cpr"), "pizza-ranch");
  assert.equal(themeForStore("WZ"), "ziggis");
  assert.equal(themeForStore("spz"), "ziggis");
  assert.equal(themeForStore("ALL"), "");
  assert.equal(themeForStore("HQ"), "");

  assert.equal(themeForAccount(admin, BOTH, { company: "all" }), "b6");
  assert.equal(themeForAccount(admin, BOTH, { company: "ranch" }), "pizza-ranch");
  assert.equal(themeForAccount(admin, BOTH, { company: "ziggis" }), "ziggis");
  assert.equal(themeForAccount(admin, BOTH, { company: "all", store: "WPR" }), "pizza-ranch");
  assert.equal(themeForAccount(admin, BOTH, { company: "all", store: "CPR" }), "pizza-ranch");
  assert.equal(themeForAccount(admin, BOTH, { company: "all", store: "WZ" }), "ziggis");
  assert.equal(themeForAccount(admin, BOTH, { company: "all", store: "SPZ" }), "ziggis");
  assert.equal(themeForAccount(admin, BOTH, { company: "ranch", store: "SPZ" }), "pizza-ranch");
  assert.equal(themeForAccount(admin, BOTH, { company: "ziggis", store: "WPR" }), "ziggis");
  assert.equal(themeForAccount(admin, BOTH, { company: "ranch", store: "WZ", routeName: "report" }), "ziggis");
  assert.equal(themeForAccount(admin, BOTH, { company: "ranch", store: "SPZ", routeName: "report" }), "ziggis");
  assert.equal(themeForAccount(admin, BOTH, { company: "ziggis", store: "WPR", routeName: "report" }), "pizza-ranch");
  assert.equal(themeForAccount(admin, BOTH, { company: "ziggis", store: "CPR", routeName: "report" }), "pizza-ranch");
  assert.equal(themeForAccount(admin, BOTH, { company: "ranch", store: "WZ", routeName: "home" }), "pizza-ranch");
  assert.equal(themeForAccount(admin, BOTH, { company: "all", store: "" }), "b6");
  assert.equal(themeForAccount(admin, [{ code: "WPR" }], { company: "all" }), "b6");

  assert.equal(themeForAccount(manager, BOTH, { company: "all" }), "b6");
  assert.equal(themeForAccount(manager, BOTH, { company: "ranch" }), "pizza-ranch");
  assert.equal(themeForAccount(manager, BOTH, { company: "ziggis" }), "ziggis");
  assert.equal(themeForAccount(manager, BOTH, { company: "all", store: "SPZ" }), "ziggis");
  assert.equal(themeForAccount(manager, [{ code: "CPR" }], { company: "all" }), "pizza-ranch");
  assert.equal(themeForAccount(manager, [{ code: "WZ" }, { code: "SPZ" }], { company: "all" }), "ziggis");
});

test("the screen store is the audit, the store picker, or one home store", () => {
  assert.equal(screenStore({ name: "audit", auditStore: "CPR" }), "CPR");
  assert.equal(screenStore({ name: "todos", auditStore: "wz" }), "WZ");
  assert.equal(screenStore({ name: "templates", routeStore: "WPR" }), "WPR");
  assert.equal(screenStore({ name: "report", routeStore: "SPZ" }), "SPZ");
  assert.equal(screenStore({ name: "start", routeStore: "CPR" }), "CPR");
  assert.equal(screenStore({ name: "logs", routeStore: "WPR" }), "WPR");
  assert.equal(screenStore({ name: "logs-fill", routeStore: "wz" }), "WZ");
  assert.equal(screenStore({ name: "home", homeLayout: "feed", homeStore: "WPR" }), "WPR");
  assert.equal(screenStore({ name: "home", homeLayout: "today", homeStore: "SPZ" }), "SPZ");
  assert.equal(screenStore({ name: "home", homeLayout: "launcher", homeStore: "WZ" }), "WZ");
  assert.equal(screenStore({ name: "home", homeLayout: "scorecard", homeStore: "WPR" }), "");
  assert.equal(screenStore({ name: "home", homeLayout: "feed", homeStore: "ALL" }), "");
  assert.equal(screenStore({ name: "users" }), "");
  assert.equal(screenStore({ name: "issues" }), "");
  assert.equal(screenStore({ name: "templates", routeStore: "WPR", focusSet: true, focus: "SPZ" }), "SPZ");
  assert.equal(screenStore({ name: "templates", routeStore: "WPR", focusSet: true, focus: "" }), "");
  assert.equal(screenStore({ name: "issues", focusSet: true, focus: "CPR" }), "CPR");
  assert.equal(themeStoreCode("WZ", { routeName: "report", visible: [{ code: "WPR" }], account: [{ code: "WPR" }, { code: "WZ" }] }), "WZ");
  assert.equal(themeStoreCode("WZ", { routeName: "home", visible: [{ code: "WPR" }], account: [{ code: "WZ" }] }), "");
});

test("a reload keeps the company, the open store, or the account color", () => {
  const storage = memory();
  assert.equal(previewTheme(storage, "#/home"), "b6");
  saveThemeMemory(storage, { company: "ranch", theme: "pizza-ranch", layout: "scorecard", homeStore: "" });
  assert.equal(storage.getItem(ACTIVE_COMPANY_KEY), "ranch");
  assert.equal(storage.getItem(THEME_KEY), "pizza-ranch");
  assert.equal(previewTheme(storage, "#/users"), "pizza-ranch");
  assert.equal(previewTheme(storage, "#/audits/SPZ"), "pizza-ranch");
  assert.equal(previewTheme(storage, "#/report?store=WZ&equipment=oven"), "ziggis");
  assert.equal(previewTheme(storage, "#/report?store=SPZ"), "ziggis");
  saveThemeMemory(storage, { company: "ziggis", theme: "ziggis" });
  assert.equal(previewTheme(storage, "#/home"), "ziggis");
  saveThemeMemory(storage, { company: "all", theme: "b6", layout: "scorecard", homeStore: "" });
  assert.equal(previewTheme(storage, "#/home"), "b6");
  assert.equal(previewTheme(storage, "#/audits/WPR"), "pizza-ranch");
  assert.equal(previewTheme(storage, "#/audits/spz"), "ziggis");
  assert.equal(previewTheme(storage, "#/report?store=CPR"), "pizza-ranch");
  assert.equal(previewTheme(storage, "#/start?template=open&store=WZ"), "ziggis");
  saveThemeMemory(storage, { company: "all", theme: "b6", layout: "feed", homeStore: "SPZ" });
  assert.equal(storage.getItem(ACTIVE_STORE_KEY), "SPZ");
  assert.equal(previewTheme(storage, "#/home"), "ziggis");
  assert.equal(previewTheme(storage, "#/schedules"), "b6");
  saveThemeMemory(storage, { layout: "scorecard", homeStore: "WPR", theme: "b6" });
  assert.equal(previewTheme(storage, "#/home"), "b6");
  saveThemeMemory(storage, { company: "all", layout: "today", homeStore: "", theme: "pizza-ranch" });
  assert.equal(previewTheme(storage, "#/users"), "pizza-ranch");
  assert.equal(previewTheme(storage, "#/audit/abc/section/2"), "pizza-ranch");
  saveThemeMemory(storage, { theme: "ziggis" });
  assert.equal(previewTheme(storage, "#/audit/abc/review"), "ziggis");
  saveThemeMemory(storage, { company: "all", homeStore: "", layout: "", theme: "b6" });
  assert.equal(previewTheme(storage, "#/home"), "b6");
  assert.equal(previewTheme(storage, ""), "b6");
});

test("the theme color and header logo follow the active brand", () => {
  const page = fakePage();
  assert.equal(applyBrandTheme("pizza-ranch", null, page), "pizza-ranch");
  assert.equal(page.root.dataset.theme, "pizza-ranch");
  assert.equal(page.meta.content, THEME_COLORS["pizza-ranch"].maroon);
  assert.equal(page.logo.src, THEME_COLORS["pizza-ranch"].logo);
  assert.equal(page.logo.alt, "Pizza Ranch");
  assert.equal(applyBrandTheme("ziggis", null, page), "ziggis");
  assert.equal(page.meta.content, THEME_COLORS.ziggis.maroon);
  assert.equal(page.root.style.props["--maroon"], "#4B96AB");
  assert.equal(page.root.style.props["--danger"], THEME_COLORS.ziggis.danger);
  assert.equal(page.root.style.props["--on-danger"], THEME_COLORS.ziggis.onDanger);
  assert.equal(page.logo.src, "assets/logo-ziggis.png");
  assert.equal(page.logo.alt, "Ziggi's Coffee");
  assert.equal(applyBrandTheme("b6", null, page), "b6");
  assert.equal(page.meta.content, "#451C1D");
  assert.equal(page.root.dataset.theme, "b6");
  assert.equal(page.logo.src, "assets/b6-logo.png");
  assert.equal(page.logo.alt, "B6 Management Group");
});

test("the first paint uses the same brand colors as the theme module", () => {
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const fields = {
    maroon: "maroon",
    cream: "cream",
    ink: "ink",
    card: "card",
    line: "line",
    "on-brand": "onBrand",
    "brand-text": "brandText",
    accent: "accent",
    danger: "danger",
    "on-danger": "onDanger",
  };
  ["pizza-ranch", "ziggis"].forEach((id) => {
    const block = css.match(new RegExp(':root\\[data-theme="' + id + '"\\]\\s*\\{([^}]+)\\}'));
    assert.ok(block, id);
    Object.entries(fields).forEach(([cssName, key]) => {
      const found = block[1].match(new RegExp("--" + cssName + ":\\s*(#[0-9A-Fa-f]{6})"));
      assert.ok(found, id + " " + cssName);
      assert.equal(found[1].toUpperCase(), THEME_COLORS[id][key].toUpperCase());
    });
  });
  [ACTIVE_COMPANY_KEY, ACTIVE_STORE_KEY, ACTIVE_LAYOUT_KEY, THEME_KEY].forEach((key) => {
    assert.ok(html.includes(key), key);
  });
  assert.match(html, /<meta name="theme-color" content="#451C1D">/);
  assert.ok(html.includes(THEME_COLORS["pizza-ranch"].maroon));
  assert.ok(html.includes(THEME_COLORS.ziggis.maroon));
  assert.ok(html.includes("assets/logo-pizza-ranch.png"));
  assert.ok(html.includes("assets/logo-ziggis.png"));
  assert.equal(html.includes("logo-ziggis-light.png"), false);
  assert.match(html, /setAttribute\("data-theme", theme\)/);
  assert.ok(html.indexOf("#\\/report") !== -1 && html.indexOf("#\\/report") < html.indexOf('company === "ranch"'));
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /themeForAccount\(state\.user, viewingStores\(\), \{/);
  assert.match(app, /routeName: current\.name/);
  assert.match(app, /b6-store-focus/);
  assert.match(app, /resetThemeMemory\(\)/);
  const root = css.match(/:root \{([^}]+)\}/);
  assert.ok(root);
  assert.equal(root[1].match(/--danger:\s*(#[0-9A-Fa-f]{6})/)[1].toUpperCase(), THEME_COLORS.b6.danger.toUpperCase());
  assert.equal(root[1].match(/--on-danger:\s*(#[0-9A-Fa-f]{6})/)[1].toUpperCase(), THEME_COLORS.b6.onDanger.toUpperCase());
  ["b6", "pizza-ranch", "ziggis"].forEach((id) => {
    assert.ok(contrast(THEME_COLORS[id].onDanger, THEME_COLORS[id].danger) >= 4.5, id);
  });
  assert.match(css, /button\.danger[^{]*\{[^}]*background:\s*var\(--danger\)/);
  assert.match(css, /button\.danger[^{]*\{[^}]*color:\s*var\(--on-danger\)/);
});

test("themed buttons follow the active brand instead of a fixed brown", () => {
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  const admin = css.match(/\.home-action\.admin\s*\{([^}]+)\}/);
  assert.ok(admin);
  assert.match(admin[1], /background:\s*var\(--maroon\)/);
  assert.match(admin[1], /color:\s*var\(--on-brand\)/);
  assert.doesNotMatch(admin[1], /#[0-9A-Fa-f]{3,8}/);
  const muted = css.match(/\.home-action\.admin \.muted\s*\{([^}]+)\}/);
  assert.match(muted[1], /color:\s*var\(--on-brand\)/);
  assert.match(css, /\.store-badge\.ziggis[^{]*\{[^}]*background:\s*#4B96AB/);
  assert.match(css, /\.store-badge\.ziggis[^{]*\{[^}]*color:\s*#FFFFFF/);
  assert.match(css, /\.qr-poster-band\.ziggis\s*\{[^}]*background:\s*#4B96AB/);
  assert.match(css, /\[data-theme="ziggis"\] \.muted\s*\{\s*color:\s*#441F20/);
  assert.match(css, /\[data-theme="ziggis"\] button[\s\S]*?font-weight:\s*700/);
  assert.equal(THEME_COLORS["pizza-ranch"].ink, "#4C2310");
  assert.equal(THEME_COLORS["pizza-ranch"].onBrand, "#F0E4D1");
  assert.equal(THEME_COLORS.b6.ink, "#2B2118");
  ["css/app.css", "index.html", "js/theme.js", "js/audit-report.js", "js/start-link.js"].forEach((rel) => {
    const text = fs.readFileSync(new URL("../" + rel, import.meta.url), "utf8");
    assert.equal(text.toLowerCase().includes("368091"), false, rel);
    assert.equal(text.includes("logo-ziggis-light"), false, rel);
  });
});

test("the header tear keeps the drawn proportions and the brand color", () => {
  const svg = fs.readFileSync(new URL("../assets/header-edge.svg", import.meta.url), "utf8");
  assert.match(svg, /width="3220"/);
  assert.match(svg, /height="182"/);
  assert.match(svg, /viewBox="100 1033 3220 182"/);
  assert.doesNotMatch(svg, /preserveAspectRatio="none"/);
  assert.match(svg, /preserveAspectRatio="xMidYMax slice"/);
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  const edge = css.match(/\[data-theme="pizza-ranch"\] \.header-edge\s*\{([^}]+)\}/);
  assert.ok(edge);
  assert.match(edge[1], /aspect-ratio:\s*3220\s*\/\s*182/);
  const tear = css.match(/\[data-theme="pizza-ranch"\] \.header-edge-pr-under,\s*\[data-theme="pizza-ranch"\] \.header-edge-pr-tear\s*\{([^}]+)\}/);
  assert.ok(tear);
  assert.match(tear[1], /mask-size:\s*100% auto/);
  assert.match(tear[1], /mask-position:\s*center bottom/);
  assert.doesNotMatch(tear[1], /mask-size:\s*100%\s*100%/);
  const desktop = css.match(/@media \(min-width:\s*700px\)\s*\{[^}]*\[data-theme="pizza-ranch"\] \.header-edge\s*\{([^}]+)\}/);
  assert.ok(desktop, "desktop crop");
  const ratio = desktop[1].match(/aspect-ratio:\s*3220\s*\/\s*(\d+)/);
  assert.ok(ratio);
  const shown = Number(ratio[1]);
  assert.ok(shown < 182, "desktop crops the solid top");
  assert.ok(shown >= 83, "desktop still shows the whole rip");
  assert.match(css, /\[data-theme="b6"\] \.header-edge[\s\S]*background:\s*#ECA83A/);
  assert.match(css, /header-wave-ziggis\.svg/);
});

test("desktop header content has room above it and the tear stays tight below", () => {
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  const bar = css.match(/\.site-header-bar\s*\{([^}]+)\}/);
  assert.match(bar[1], /padding:\s*10px 24px 4px/);
  const desktop = [...css.matchAll(/@media \(min-width:\s*700px\)\s*\{([^]*?)\n\}/g)]
    .map((match) => match[1])
    .find((body) => body.includes(".site-header-bar"));
  assert.ok(desktop);
  assert.match(desktop, /padding-top:\s*16px/);
  assert.doesNotMatch(desktop, /padding-bottom|padding:\s*\d/);
  assert.match(css, /\.site-header-bar\s*\{\s*position:\s*relative;\s*padding:\s*8px 12px 2px;\s*\}/);
});

test("the Ziggi's header logo is the original dark wordmark", () => {
  const logo = fs.readFileSync(new URL("../assets/logo-ziggis.png", import.meta.url));
  assert.equal(logo.readUInt32BE(16), 400);
  assert.equal(logo.readUInt32BE(20), 74);
  assert.equal(fs.existsSync(new URL("../assets/logo-ziggis-light.png", import.meta.url)), false);
});

test("the Pizza Ranch logo is the white wordmark, with the full original kept", () => {
  const logo = fs.readFileSync(new URL("../assets/logo-pizza-ranch.png", import.meta.url));
  assert.equal(logo.readUInt32BE(16), 600);
  assert.equal(logo.readUInt32BE(20), 224);
  assert.equal(logo[25], 6);
  const original = fs.readFileSync(new URL("../assets/logo-pizza-ranch-original.png", import.meta.url));
  assert.equal(original.readUInt32BE(16), 1875);
  assert.equal(original.readUInt32BE(20), 700);
  assert.equal(original[25], 6);
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  assert.match(css, /\[data-theme="pizza-ranch"\] \.brand img \{[^}]*object-fit:\s*contain/);
  assert.match(css, /\[data-theme="pizza-ranch"\] \.brand img \{[^}]*max-height:\s*48px/);
});
