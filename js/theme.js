// Brand colors live here and nowhere else. css/app.css repeats only the B6
// fallback so the page is the right color before this file runs.
//
// Pizza Ranch Brand Standard Guide 24-25, digital palette, pages 41-42.
// Header and nav are maroon, the page is cream, text is maroon or brown,
// and yellow is only a hover or focus accent on maroon. The guide's body
// font is Roboto Condensed; this app keeps its current fonts.
// Ziggi's Coffee brand blue is #368091, the primary color
// (--e-global-color-primary) in ziggiscoffee.com's homepage stylesheet
// post-14.css. The page background is the B6 cream. White is only used for
// text sitting on that blue, because the cream on #368091 is too light to read.
// Header logos sit next to these colors. Ziggi's uses the light wordmark
// because the dark-lettered logo disappears on the blue bar.

export const THEME_COLORS = {
  b6: {
    maroon: "#451C1D",
    cream: "#F0E5D1",
    ink: "#2B2118",
    card: "#FFFDF8",
    line: "#E4D5BC",
    logo: "assets/b6-logo.png",
    logoAlt: "B6 Management Group",
  },
  "pizza-ranch": {
    maroon: "#AD1F2A",
    cream: "#F0E4D1",
    white: "#FFFFFF",
    brown: "#4C2310",
    red: "#DD3328",
    yellow: "#ECA83A",
    tan: "#D6A471",
    ink: "#4C2310",
    card: "#FFFFFF",
    line: "#D6A471",
    onBrand: "#F0E4D1",
    brandText: "#AD1F2A",
    accent: "#ECA83A",
    logo: "assets/logo-pizza-ranch.png",
    logoAlt: "Pizza Ranch",
  },
  ziggis: {
    maroon: "#368091",
    cream: "#F0E5D1",
    ink: "#2B2118",
    card: "#FFFDF8",
    line: "#E4D5BC",
    onBrand: "#FFFFFF",
    brandText: "#2B2118",
    logo: "assets/logo-ziggis-light.png",
    logoAlt: "Ziggi's Coffee",
  },
};

const PIZZA_RANCH_STORES = ["WPR", "CPR"];
const ZIGGIS_STORES = ["WZ", "SPZ"];

function storeCodes(stores) {
  return (stores || []).map((store) => {
    const raw = store && store.code != null ? store.code : store;
    return String(raw || "").trim().toUpperCase();
  }).filter(Boolean);
}

export function themeForAccount(user, stores) {
  if (!user) return "b6";
  if (String(user.role || "").toLowerCase() === "admin") return "b6";
  const codes = storeCodes(stores);
  if (!codes.length) return "b6";
  const ranch = codes.some((code) => PIZZA_RANCH_STORES.includes(code));
  const ziggis = codes.some((code) => ZIGGIS_STORES.includes(code));
  if (ranch && !ziggis) return "pizza-ranch";
  if (ziggis && !ranch) return "ziggis";
  return "b6";
}

export function applyBrandTheme(themeId, root) {
  const id = THEME_COLORS[themeId] ? themeId : "b6";
  const theme = THEME_COLORS[id];
  const el = root || (typeof document !== "undefined" ? document.documentElement : null);
  if (!el) return id;
  if (el.dataset) el.dataset.theme = id;
  if (el.style && el.style.setProperty) {
    el.style.setProperty("--maroon", theme.maroon);
    el.style.setProperty("--cream", theme.cream);
    el.style.setProperty("--ink", theme.ink);
    el.style.setProperty("--card", theme.card);
    el.style.setProperty("--line", theme.line);
    el.style.setProperty("--on-brand", theme.onBrand || theme.cream);
    el.style.setProperty("--brand-text", theme.brandText || theme.maroon);
    el.style.setProperty("--accent", theme.accent || "#8A5A12");
  }
  if (!root && typeof document !== "undefined") {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme.maroon);
    const logo = document.querySelector(".brand img");
    if (logo) {
      logo.src = theme.logo || THEME_COLORS.b6.logo;
      logo.alt = theme.logoAlt || THEME_COLORS.b6.logoAlt;
    }
  }
  return id;
}
