// Brand colors live here and nowhere else. css/app.css repeats only the B6
// fallback so the page is the right color before this file runs.
//
// Pizza Ranch PLACEHOLDER colors, from pizzaranch.com/assets/compiled/style.css
// (December 2026): --brand-maroon #AD1F2A, --brand-cream #F0E4D1,
// --brand-2nd-brown #4C2310. Replace these when Cassidy sends the hex values
// from the Pizza Ranch Brand Standard Guide.
// Ziggi's Coffee, official public colors from the Elementor list on
// ziggiscoffee.com (post-14.css): deep teal #006568, cream #F9F0D6,
// dark brown #441D1F.
// Their lighter teal #368091 is too pale for text on the cream page, so the
// theme uses the deeper teal from that same file.
// The repo has no Pizza Ranch or Ziggi's logo, so every theme keeps assets/b6-logo.png.

export const THEME_COLORS = {
  b6: {
    maroon: "#451C1D",
    cream: "#F0E5D1",
    ink: "#2B2118",
    card: "#FFFDF8",
    line: "#E4D5BC",
  },
  // PLACEHOLDER. Not the Pizza Ranch Brand Standard Guide. Swap these hex
  // values when Cassidy sends that guide.
  "pizza-ranch": {
    placeholder: true,
    maroon: "#AD1F2A",
    cream: "#F0E4D1",
    ink: "#4C2310",
    card: "#FFFDF8",
    line: "#E0CDB4",
  },
  ziggis: {
    maroon: "#006568",
    cream: "#F9F0D6",
    ink: "#441D1F",
    card: "#FFFDF8",
    line: "#E4D4B4",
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
  }
  if (!root && typeof document !== "undefined") {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme.maroon);
  }
  return id;
}
