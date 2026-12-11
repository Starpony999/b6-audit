import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { THEME_COLORS, applyBrandTheme, themeForAccount } from "../js/theme.js";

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
  assert.equal(THEME_COLORS.ziggis.logo, "assets/logo-ziggis-light.png");
  assert.equal(THEME_COLORS["pizza-ranch"].logoAlt, "Pizza Ranch");
  assert.equal(THEME_COLORS.ziggis.logoAlt, "Ziggi's Coffee");
  const el = { dataset: {}, style: { props: {}, setProperty(key, value) { this.props[key] = value; } } };
  assert.equal(applyBrandTheme("ziggis", el), "ziggis");
  assert.equal(applyBrandTheme("b6", el), "b6");
});

test("Ziggi's uses the public brand blue on the B6 cream", () => {
  assert.equal(THEME_COLORS.ziggis.maroon, "#368091");
  assert.equal(THEME_COLORS.ziggis.cream, THEME_COLORS.b6.cream);
  assert.equal(THEME_COLORS.ziggis.ink, THEME_COLORS.b6.ink);
  assert.equal(THEME_COLORS.ziggis.onBrand, "#FFFFFF");
});

test("each theme keeps button, nav, and heading text at WCAG AA", () => {
  Object.entries(THEME_COLORS).forEach(([name, theme]) => {
    const onBrand = theme.onBrand || theme.cream;
    const brandText = theme.brandText || theme.maroon;
    assert.ok(contrast(onBrand, theme.maroon) >= 4.5, name + " text on the header");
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
