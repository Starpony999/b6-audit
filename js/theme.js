// Brand colors live here. css/app.css repeats the B6 fallback, plus the
// Pizza Ranch and Ziggi's palettes under [data-theme], so the first paint
// matches the company or store saved on this phone before this file runs.
//
// Pizza Ranch Brand Standard Guide 24-25, digital palette, pages 41-42.
// Header and nav are maroon, the page is cream, text is maroon or brown,
// and yellow is only a hover or focus accent on maroon. The guide's body
// font is Roboto Condensed; this app keeps its current fonts.
// The Pizza Ranch logo is a white wordmark. It is drawn on the red header,
// the red checklist poster, and the red audit report banner.
// Ziggi's Coffee brand blue is #4B96AB. Text on that blue is white.
// Text on the cream page is #441F20. Pizza Ranch and B6 keep their own text.
// The header uses the original dark-brown wordmark, which reads on this blue.
//
// Delete uses a fill that is not the primary button: B6 wine, the Pizza Ranch
// guide red, and Ziggi's brown accent. Light text on each of those passes WCAG AA.

export const THEME_COLORS = {
  b6: {
    maroon: "#451C1D",
    cream: "#F0E5D1",
    ink: "#2B2118",
    card: "#FFFDF8",
    line: "#E4D5BC",
    logo: "assets/b6-logo.png",
    logoAlt: "B6 Management Group",
    danger: "#8F1020",
    onDanger: "#F0E5D1",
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
    danger: "#DD3328",
    onDanger: "#FFFFFF",
  },
  ziggis: {
    maroon: "#4B96AB",
    cream: "#F0E5D1",
    ink: "#441F20",
    card: "#FFFDF8",
    line: "#E4D5BC",
    onBrand: "#FFFFFF",
    brandText: "#441F20",
    accent: "#8A5A12",
    logo: "assets/logo-ziggis.png",
    logoAlt: "Ziggi's Coffee",
    danger: "#8A5A12",
    onDanger: "#F0E5D1",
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

export const THEME_KEY = "b6audit.theme";
export const ACTIVE_COMPANY_KEY = "b6audit.activeCompany";
export const ACTIVE_STORE_KEY = "b6audit.activeStore";
export const ACTIVE_LAYOUT_KEY = "b6audit.activeLayout";

function canonicalStore(code) {
  const name = String(code || "").trim().toUpperCase();
  if (PIZZA_RANCH_STORES.includes(name) || ZIGGIS_STORES.includes(name)) return name;
  return "";
}

// A page opened for one store keeps that store's color even when the company
// filter is the other brand. The equipment report is the case that matters:
// #/report?store=WZ should be Ziggi's, not the Pizza Ranch header.
export function themeStoreCode(code, options) {
  const name = canonicalStore(code);
  if (!name) return "";
  const opts = options || {};
  const visible = storeCodes(opts.visible);
  if (!visible.length || visible.indexOf(name) !== -1) return name;
  if (opts.routeName === "report" && storeCodes(opts.account).indexOf(name) !== -1) return name;
  return "";
}

export function themeForStore(code) {
  const name = canonicalStore(code);
  if (!name) return "";
  return PIZZA_RANCH_STORES.includes(name) ? "pizza-ranch" : "ziggis";
}

export function themeForCompany(companyId) {
  const id = String(companyId || "").trim().toLowerCase();
  if (id === "ranch" || id === "pizza-ranch") return "pizza-ranch";
  if (id === "ziggis") return "ziggis";
  return "";
}

// The equipment report follows the store in its own address, even when the
// company view is the other brand. Everywhere else the company filter wins,
// then the one store on screen, then the account. Admins and anyone who
// covers both brands stay on B6 until they pick a company or open one store.
// A single-brand account keeps that brand.
export function themeForAccount(user, stores, context) {
  const ctx = context || {};
  if (ctx.routeName === "report") {
    const reportTheme = themeForStore(ctx.store);
    if (reportTheme) return reportTheme;
  }
  const companyTheme = themeForCompany(ctx.company);
  if (companyTheme) return companyTheme;
  const storeTheme = themeForStore(ctx.store);
  if (storeTheme) return storeTheme;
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

// The store that should color the page. An in-page picker (focusSet) wins,
// including a cleared picker, so leaving "All stores" returns to the company
// or account color. The home scorecard is an overview of every store.
export function screenStore(screen) {
  const data = screen || {};
  if (data.focusSet) return canonicalStore(data.focus);
  const name = String(data.name || "");
  if (name === "audit" || name === "todos") return canonicalStore(data.auditStore);
  if (name === "templates" || name === "report" || name === "start" || name === "logs" || name === "logs-fill" || name === "logs-open" || name === "logs-history" || name === "logs-template" || name === "logs-templates") {
    return canonicalStore(data.routeStore);
  }
  if (name === "home" && String(data.homeLayout || "") !== "scorecard") return canonicalStore(data.homeStore);
  return "";
}

function storageGet(storage, key) {
  try { return (storage && storage.getItem(key)) || ""; } catch (err) { return ""; }
}

function storageSet(storage, key, value) {
  try { if (storage) storage.setItem(key, value); } catch (err) {}
}

export function readActiveCompany(storage) {
  const id = String(storageGet(storage, ACTIVE_COMPANY_KEY)).trim().toLowerCase();
  return id === "ranch" || id === "ziggis" ? id : "all";
}

export function writeActiveCompany(storage, companyId) {
  const id = String(companyId || "").trim().toLowerCase();
  const value = id === "ranch" || id === "ziggis" ? id : "all";
  storageSet(storage, ACTIVE_COMPANY_KEY, value);
  return value;
}

export function readActiveStore(storage) {
  return canonicalStore(storageGet(storage, ACTIVE_STORE_KEY));
}

export function writeActiveStore(storage, code) {
  const value = canonicalStore(code);
  storageSet(storage, ACTIVE_STORE_KEY, value);
  return value;
}

export function readActiveLayout(storage) {
  return String(storageGet(storage, ACTIVE_LAYOUT_KEY) || "");
}

export function writeActiveLayout(storage, layoutId) {
  const value = String(layoutId || "");
  storageSet(storage, ACTIVE_LAYOUT_KEY, value);
  return value;
}

export function rememberTheme(storage, themeId) {
  const id = THEME_COLORS[themeId] ? themeId : "b6";
  storageSet(storage, THEME_KEY, id);
  return id;
}

export function readRememberedTheme(storage) {
  const id = storageGet(storage, THEME_KEY);
  return THEME_COLORS[id] ? id : "";
}

export function saveThemeMemory(storage, memory) {
  if (!storage || !memory) return;
  if (memory.company != null) writeActiveCompany(storage, memory.company);
  if (memory.homeStore != null) writeActiveStore(storage, memory.homeStore);
  if (memory.layout != null) writeActiveLayout(storage, memory.layout);
  if (memory.theme != null) rememberTheme(storage, memory.theme);
}

export function storeCodeFromHash(hash) {
  const raw = String(hash || "");
  const pathMatch = raw.match(/^#\/audits\/([A-Za-z0-9]+)/i);
  if (pathMatch) return canonicalStore(pathMatch[1]);
  const queryMatch = raw.match(/[?&]store=([A-Za-z0-9]+)/i);
  if (queryMatch) return canonicalStore(queryMatch[1]);
  return "";
}

export function isHomeHash(hash) {
  const path = String(hash || "").replace(/^#/, "").split("?")[0].replace(/\/+$/, "");
  return path === "" || path === "/" || path.toLowerCase() === "home" || path.toLowerCase() === "/home";
}

// First paint and reload. A chosen company wins over the address. A store in
// the address, or the home store filter, wins over the last account color.
function isReportHash(hash) {
  const path = String(hash || "").replace(/^#/, "").split("?")[0].replace(/\/+$/, "");
  return path.toLowerCase() === "report" || path.toLowerCase() === "/report";
}

export function previewTheme(storage, hash) {
  const routed = themeForStore(storeCodeFromHash(hash));
  if (routed && isReportHash(hash)) return routed;
  const companyTheme = themeForCompany(readActiveCompany(storage));
  if (companyTheme) return companyTheme;
  if (routed) return routed;
  if (isHomeHash(hash) && readActiveLayout(storage) !== "scorecard") {
    const home = themeForStore(readActiveStore(storage));
    if (home) return home;
  }
  return readRememberedTheme(storage) || "b6";
}

export function announceStoreFocus(store) {
  if (typeof document === "undefined") return;
  document.dispatchEvent(new CustomEvent("b6-store-focus", {
    detail: { store: String(store || "").trim().toUpperCase() },
  }));
}

export function applyBrandTheme(themeId, root, page) {
  const id = THEME_COLORS[themeId] ? themeId : "b6";
  const theme = THEME_COLORS[id];
  const doc = page || (!root && typeof document !== "undefined" ? document : null);
  const el = root || (doc && doc.documentElement) || null;
  if (el) {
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
      el.style.setProperty("--danger", theme.danger || THEME_COLORS.b6.danger);
      el.style.setProperty("--on-danger", theme.onDanger || THEME_COLORS.b6.onDanger);
    }
  }
  if (doc && typeof doc.querySelector === "function") {
    const meta = doc.querySelector('meta[name="theme-color"]');
    if (meta && meta.setAttribute) meta.setAttribute("content", theme.maroon);
    const logo = doc.querySelector(".brand img");
    if (logo) {
      logo.src = theme.logo || THEME_COLORS.b6.logo;
      logo.alt = theme.logoAlt || THEME_COLORS.b6.logoAlt;
    }
  }
  return id;
}

if (typeof document !== "undefined") {
  try {
    const storage = typeof localStorage !== "undefined" ? localStorage : null;
    const hash = typeof location !== "undefined" ? location.hash : "";
    if (storage) applyBrandTheme(previewTheme(storage, hash));
  } catch (err) {}
}
