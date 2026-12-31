import { createInstallLink } from "./install.js";
import { isAdmin } from "./roles.js";
import { THEME_COLORS } from "./theme.js";

// Add an object here to show another card on the Links page.
// Leave stores off and everyone sees it, even before sign-in.
// stores: "RANCH" is Pizza Ranch only (WPR and CPR).
// stores: "ZIGGIS" is Ziggi's only (WZ and SPZ).
// A store code such as "WPR", or a list such as "WPR,SPZ", works too.
// homeQuickLink: true also shows that app in the signed-in slide-out menu.
// The drawer uses homeQuickLinks(), which keeps the same store rules as this page.
const FUNZONE = "https://starpony999.github.io/funzone-inventory/";
const OPUS = "https://auth.opus.so/login";

export const PAYROLL_HREF = {
  ziggis: "https://secure2.yourpayrollhr.com/ta/ziggis.login",
  default: "https://secure.ipsonline.net/ta/B6RANCH.login",
};

// Square HR badge colors follow the same brand palettes as the rest of the app.
export const HR_BADGE = {
  ziggis: { fill: THEME_COLORS.ziggis.maroon, text: "#FFFFFF" },
  "pizza-ranch": { fill: THEME_COLORS["pizza-ranch"].red, text: "#FFFFFF" },
  b6: { fill: THEME_COLORS.b6.maroon, text: THEME_COLORS["pizza-ranch"].yellow },
};

export const USEFUL_LINKS = [
  {
    label: "Payroll/HR",
    href: PAYROLL_HREF.default,
    homeQuickLink: true,
  },
  {
    label: "7shifts",
    href: "https://app.7shifts.com/",
    stores: "RANCH",
    homeQuickLink: true,
  },
  {
    label: "When I Work",
    href: "https://login.wheniwork.com/",
    stores: "ZIGGIS",
    homeQuickLink: true,
  },
  {
    label: "WhatsApp",
    href: "https://web.whatsapp.com/",
    homeQuickLink: true,
  },
  {
    label: "PRU",
    href: "https://pizzaranch.discoverlink.com",
    stores: "RANCH",
    homeQuickLink: true,
  },
  {
    label: "Opus",
    href: OPUS,
    stores: "ZIGGIS",
    homeQuickLink: true,
  },
  {
    label: "FunZone Inventory",
    href: "#/funzone",
    stores: "RANCH",
  },
  {
    label: "RanchNet",
    href: "https://pizzaranch.sharepoint.com/sites/Ex",
    stores: "RANCH",
  },
];

// Store social pages. This is the only place those URLs live.
// platform is "facebook", "instagram", "x", "pinterest", "tiktok", "youtube", "website", or "bio".
// The order here is the order on the page.
// Leave links empty when a store has no verified page yet.
export const STORE_SOCIALS = [
  {
    code: "WPR",
    name: "Pizza Ranch Wentzville",
    links: [
      { platform: "facebook", href: "https://www.facebook.com/wentzvillepizzaranch/" },
      { platform: "instagram", href: "https://www.instagram.com/wentzvillepizzaranch/" },
      { platform: "x", href: "https://x.com/WentzvillePR" },
      { platform: "pinterest", href: "https://www.pinterest.com/WentzvillePizzaRanch/" },
      { platform: "website", href: "https://pizzaranch.com/locations/mo/wentzville/1225-wentzville-parkway" },
      { platform: "bio", href: "https://t.mtrbio.com/WPR" },
    ],
  },
  {
    code: "CPR",
    name: "Pizza Ranch Cottleville",
    links: [
      { platform: "facebook", href: "https://www.facebook.com/PizzaRanchCottleville/" },
      { platform: "instagram", href: "https://www.instagram.com/cottlevillepizzaranch/" },
      { platform: "x", href: "https://x.com/CottlevillePR" },
      { platform: "pinterest", href: "https://www.pinterest.com/CottlevillePizzaRanch/" },
      { platform: "tiktok", href: "https://www.tiktok.com/@st_louis_pizza_ranch" },
      { platform: "youtube", href: "https://www.youtube.com/@st_louis_pizza_ranch" },
      { platform: "website", href: "https://pizzaranch.com/locations/mo/cottleville/4732-mid-rivers-mall-drive" },
      { platform: "bio", href: "https://t.mtrbio.com/cottleville-pizza-ranch" },
    ],
  },
  {
    code: "WZ",
    name: "Ziggi's Coffee Wentzville",
    links: [
      { platform: "facebook", href: "https://www.facebook.com/ZiggisCoffee168" },
      { platform: "instagram", href: "https://www.instagram.com/zigbaristas/" },
      { platform: "website", href: "https://ziggiscoffee.com/locations/100-wilmer-meadow-dr-wentzville-mo/" },
    ],
  },
  {
    code: "SPZ",
    name: "Ziggi's Coffee St. Peters",
    links: [
      { platform: "facebook", href: "https://www.facebook.com/ZiggisCoffee92/" },
      { platform: "instagram", href: "https://www.instagram.com/zigbaristas/" },
      { platform: "website", href: "https://ziggiscoffee.com/locations/661-salt-lick-rd-st-peters-mo/" },
    ],
  },
];

const PHYSICAL = ["WPR", "CPR", "WZ", "SPZ"];
const RANCH = ["WPR", "CPR"];
const ZIGGIS = ["WZ", "SPZ"];

const PLATFORM_NAME = {
  facebook: "Facebook",
  instagram: "Instagram",
  x: "X",
  pinterest: "Pinterest",
  tiktok: "TikTok",
  youtube: "YouTube",
  website: "Website",
  bio: "Link in bio",
};

const SOCIAL_SVG = {
  facebook: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M14.5 8.5V6.7c0-.6.4-1 1.1-1H17V3h-2.2C12.2 3 11 4.3 11 6.6v1.9H9V11h2v8h3.2v-8h2.2l.4-2.5h-2.3z"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M8 3h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5zm8 2H8a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V8a3 3 0 0 0-3-3zm-4 3.2A3.8 3.8 0 1 1 8.2 12 3.8 3.8 0 0 1 12 8.2zm0 2A1.8 1.8 0 1 0 13.8 12 1.8 1.8 0 0 0 12 10.2zM17.2 6.4a1 1 0 1 1-1 1 1 1 0 0 1 1-1z"/></svg>',
  x: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M4.2 3.5h4.1l3.6 5 4.3-5H19l-5.7 6.6L19.8 20.5h-4.1l-4-5.5-4.7 5.5H4.2l6.2-7.2L4.2 3.5zm3.2 1.6 8.4 13.8h1.8L9.2 5.1H7.4z"/></svg>',
  pinterest: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 2a10 10 0 0 0-3.6 19.3c-.1-.8-.2-2 .1-2.9l1.2-5s-.3-.6-.3-1.5c0-1.4.8-2.4 1.8-2.4.9 0 1.3.6 1.3 1.4 0 .9-.5 2.1-.8 3.3-.2 1 .5 1.8 1.5 1.8 1.8 0 3.1-1.9 3.1-4.6 0-2.4-1.7-4.1-4.2-4.1-2.8 0-4.5 2.1-4.5 4.3 0 .9.3 1.8.7 2.3.1.1.1.2.1.3l-.3 1.1c0 .2-.1.2-.3.1-1.2-.6-2-2.4-2-3.9 0-3.2 2.3-6.1 6.6-6.1 3.5 0 6.2 2.5 6.2 5.8 0 3.4-2.2 6.2-5.2 6.2-1 0-2-.5-2.3-1.1l-.6 2.4c-.2.9-.8 2-1.2 2.6A10 10 0 1 0 12 2z"/></svg>',
  tiktok: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M14.2 3h2.1a5.2 5.2 0 0 0 3.7 3.4v2.2a7.3 7.3 0 0 1-3.7-1.1v6.7a5.7 5.7 0 1 1-5.7-5.7c.2 0 .5 0 .7.1v2.3a3.4 3.4 0 1 0 2.4 3.3V3z"/></svg>',
  youtube: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 5 12 5 12 5s-6 0-7.7.3A2.7 2.7 0 0 0 2.4 7.2 28 28 0 0 0 2 12a28 28 0 0 0 .4 4.8 2.7 2.7 0 0 0 1.9 1.9C6 19 12 19 12 19s6 0 7.7-.3a2.7 2.7 0 0 0 1.9-1.9A28 28 0 0 0 22 12a28 28 0 0 0-.4-4.8zM10 15.2V8.8L15.5 12 10 15.2z"/></svg>',
  website: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path fill="none" stroke="currentColor" stroke-width="1.8" d="M3.8 12h16.4M12 3.8c2.3 2.6 3.5 5.4 3.5 8.2s-1.2 5.6-3.5 8.2c-2.3-2.6-3.5-5.4-3.5-8.2s1.2-5.6 3.5-8.2z"/></svg>',
  bio: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M10 13a5 5 0 0 0 7.5.5l2.1-2.1a5 5 0 0 0-7.1-7.1L11 5.8"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M14 11a5 5 0 0 0-7.5-.5l-2.1 2.1a5 5 0 0 0 7.1 7.1L13 18.2"/></svg>',
};

const HOME_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><rect x="7" y="2.5" width="10" height="19" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M11 18.5h2M12 7.2v4.2M10 9.3h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

const SHEETS_ICON = '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false"><rect x="3" y="2" width="18" height="20" rx="3.2" fill="#0F9D58"/><path d="M7 8.2h10M7 12h10M7 15.8h10M10.4 8.2v7.6M13.6 8.2v7.6" fill="none" stroke="#fff" stroke-width="1.35" stroke-linecap="round"/></svg>';

// Opus Training mark: deep teal square with the circle-and-cup icon.
const OPUS_ICON = '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false"><rect x="1.5" y="1.5" width="21" height="21" rx="4" fill="#004540"/><circle cx="12" cy="8.1" r="2.35" fill="#fff"/><path d="M7.4 12.1h9.2c0 3.3-2 5.5-4.6 5.5s-4.6-2.2-4.6-5.5z" fill="#fff"/></svg>';

// RanchNet lives on SharePoint, whose favicon is often a blank tile. Draw a globe instead.
export const RANCHNET_ICON = '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 12h16M12 4c2.4 2.6 3.6 5.4 3.6 8s-1.2 5.4-3.6 8c-2.4-2.6-3.6-5.4-3.6-8s1.2-5.4 3.6-8z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export function isInAppHref(href) {
  return String(href || "").trim().charAt(0) === "#";
}

export function isAppNavClick(el) {
  if (!el || !el.dataset || !el.dataset.nav) return false;
  const href = typeof el.getAttribute === "function" ? String(el.getAttribute("href") || "") : "";
  // In-app screens use # addresses. faq.html and outside sites open as normal links.
  return !href.trim() || href.trim().charAt(0) === "#";
}

export function fallbackLetter(label) {
  const text = String(label || "").trim();
  return text ? text.slice(0, 1).toUpperCase() : "?";
}

export function faviconSources(href) {
  let url;
  try {
    url = new URL(String(href || ""));
  } catch (err) {
    return [];
  }
  const host = url.hostname.replace(/^www\./i, "");
  if (!host || !url.protocol || url.protocol === "about:") return [];
  const labels = host.split(".");
  const apex = labels.length > 2 ? labels.slice(-2).join(".") : host;
  const googleHost = host === "google.com" || host.endsWith(".google.com");
  const sources = [];
  const path = url.pathname || "/";
  // A link into a folder can carry its own icon. Google Docs does not.
  if (!googleHost && path !== "/" && path !== "") {
    sources.push(new URL("favicon.ico", url).href);
  }
  if (!googleHost) sources.push(url.origin + "/favicon.ico");
  // Google's icon list often has the logo on the main domain, not the sign-in subdomain.
  const domain = !googleHost && apex !== host && apex !== "discoverlink.com" ? apex : host;
  sources.push("https://www.google.com/s2/favicons?domain=" + encodeURIComponent(domain) + "&sz=64");
  return sources.filter((src, index) => sources.indexOf(src) === index);
}

export function faviconSrc(href) {
  const sources = faviconSources(href);
  return sources.length ? sources[0] : "";
}

function expandScope(value) {
  const raw = Array.isArray(value) ? value.join(",") : String(value || "");
  const parts = raw.split(",").map((part) => part.trim().toUpperCase()).filter(Boolean);
  const out = [];
  parts.forEach((scope) => {
    const add = scope === "ALL" ? PHYSICAL
      : scope === "RANCH" ? RANCH
      : scope === "ZIGGIS" ? ZIGGIS
      : PHYSICAL.indexOf(scope) === -1 ? []
      : [scope];
    add.forEach((code) => {
      if (out.indexOf(code) === -1) out.push(code);
    });
  });
  return out;
}

function listedCodes(stores) {
  const out = [];
  (stores || []).forEach((store) => {
    const raw = store && store.code != null ? store.code : store;
    const code = String(raw || "").trim().toUpperCase();
    if (PHYSICAL.indexOf(code) !== -1 && out.indexOf(code) === -1) out.push(code);
  });
  return out;
}

function coversAll(codes) {
  return PHYSICAL.every((code) => codes.indexOf(code) !== -1);
}

export function accessForLinks(user, stores) {
  if (!user) return { signedIn: false, codes: [], seesAll: false };
  if (isAdmin(user)) return { signedIn: true, codes: PHYSICAL.slice(), seesAll: true };
  const fromList = listedCodes(stores);
  if (fromList.length) return { signedIn: true, codes: fromList, seesAll: coversAll(fromList) };
  // An explicit storeRoles object wins over the older store column, even when
  // it is empty. {} means this person has no store, including when store is ALL.
  const roles = user.storeRoles && typeof user.storeRoles === "object" ? user.storeRoles : null;
  if (roles) {
    const codes = listedCodes(Object.keys(roles).filter((code) => roles[code]));
    return { signedIn: true, codes: codes, seesAll: coversAll(codes) };
  }
  const codes = expandScope(user.store);
  return { signedIn: true, codes: codes, seesAll: coversAll(codes) };
}

export function linkVisible(item, access) {
  const needed = expandScope(item && item.stores);
  if (!needed.length || coversAll(needed)) return true;
  if (!access || !access.signedIn) return false;
  if (access.seesAll) return true;
  return needed.some((code) => access.codes.indexOf(code) !== -1);
}

// Payroll brand follows the signed-in person, or the View as target.
// A company filter can hide stores on screen, but it does not change
// a multi-brand or admin account into a single-brand payroll login.
export function payrollBrand(user, stores) {
  if (!user) return "b6";
  if (isAdmin(user)) return "b6";
  const roles = user.storeRoles && typeof user.storeRoles === "object" ? user.storeRoles : null;
  let codes = [];
  if (roles) codes = listedCodes(Object.keys(roles).filter((code) => roles[code]));
  else {
    codes = expandScope(user.store);
    if (!codes.length) codes = listedCodes(stores);
  }
  const ranch = codes.some((code) => RANCH.indexOf(code) !== -1);
  const ziggis = codes.some((code) => ZIGGIS.indexOf(code) !== -1);
  if (ziggis && !ranch) return "ziggis";
  if (ranch && !ziggis) return "pizza-ranch";
  return "b6";
}

export function payrollHref(user, stores) {
  return payrollBrand(user, stores) === "ziggis" ? PAYROLL_HREF.ziggis : PAYROLL_HREF.default;
}

export function hrBadge(brand) {
  return HR_BADGE[brand] || HR_BADGE.b6;
}

function hrIcon(brand) {
  const badge = hrBadge(brand);
  return '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false"><rect x="1.5" y="1.5" width="21" height="21" rx="3" fill="' + badge.fill + '"/><text x="12" y="12.4" text-anchor="middle" dominant-baseline="central" font-family="Arial, Helvetica, sans-serif" font-size="9.5" font-weight="700" fill="' + badge.text + '">HR</text></svg>';
}

function withPayroll(item, user, stores) {
  if (!item || item.label !== "Payroll/HR") return item;
  return Object.assign({}, item, { href: payrollHref(user, stores) });
}

export function visibleLinks(user, stores) {
  const access = accessForLinks(user, stores);
  return USEFUL_LINKS.filter((item) => linkVisible(item, access)).map((item) => withPayroll(item, user, stores));
}

// Home shows these in a fixed order. Anything else flagged homeQuickLink
// follows, still filtered by the same store rules as the Links page.
const HOME_QUICK_LABELS = ["Payroll/HR", "7shifts", "When I Work", "WhatsApp", "PRU", "Opus"];

function homeQuickRank(label) {
  const index = HOME_QUICK_LABELS.indexOf(label);
  return index === -1 ? HOME_QUICK_LABELS.length : index;
}

// FunZone Inventory sits in the main menu. Same store rule as before.
export function funZoneMenuLink(user, stores) {
  const item = USEFUL_LINKS.find((link) => link.label === "FunZone Inventory");
  return item && linkVisible(item, accessForLinks(user, stores)) ? item : null;
}

export function renderStoreSocials(footer, user, stores) {
  renderSocialFooter(footer, user, stores);
}

export function homeQuickLinks(user, stores) {
  const access = accessForLinks(user, stores);
  return USEFUL_LINKS.filter((item) => item.homeQuickLink && linkVisible(item, access))
    .slice()
    .sort((a, b) => homeQuickRank(a.label) - homeQuickRank(b.label))
    .map((item) => withPayroll(item, user, stores));
}

export function orderedSocials(user, stores) {
  const access = accessForLinks(user, stores);
  const mine = !access.signedIn || access.seesAll ? [] : access.codes;
  const tagged = STORE_SOCIALS.map((group) => ({
    code: group.code,
    name: group.name,
    links: group.links,
    yours: mine.indexOf(group.code) !== -1,
  }));
  if (!mine.length) return tagged;
  return tagged.filter((group) => group.yours).concat(tagged.filter((group) => !group.yours));
}

function docFor(root) {
  if (!root) return null;
  return root.ownerDocument || (typeof document !== "undefined" ? document : null);
}

function setCardContents(el, doc, label, mark) {
  el.textContent = "";
  el.appendChild(mark);
  const text = doc.createElement("span");
  text.className = "link-card-label";
  text.textContent = label;
  el.appendChild(text);
}

function svgMark(doc, svg) {
  const mark = doc.createElement("span");
  mark.className = "link-mark";
  mark.setAttribute("aria-hidden", "true");
  mark.innerHTML = svg;
  return mark;
}

export function createLinkMark(doc, label, href, brand) {
  if (label === "Team Member Tuesday Form") return svgMark(doc, SHEETS_ICON);
  if (label === "Payroll/HR") return svgMark(doc, hrIcon(brand));
  if (label === "Opus") return svgMark(doc, OPUS_ICON);
  if (label === "RanchNet") return svgMark(doc, RANCHNET_ICON);
  const mark = doc.createElement("span");
  mark.className = "link-mark";
  mark.setAttribute("aria-hidden", "true");
  const letter = doc.createElement("span");
  letter.className = "link-fallback";
  letter.textContent = fallbackLetter(label);
  const sources = faviconSources(href);
  if (!sources.length) {
    mark.appendChild(letter);
    return mark;
  }
  const img = doc.createElement("img");
  img.alt = "";
  img.width = 28;
  img.height = 28;
  letter.hidden = true;
  let tried = 0;
  img.onerror = function () {
    tried += 1;
    if (tried < sources.length) {
      img.src = sources[tried];
      return;
    }
    img.hidden = true;
    letter.hidden = false;
  };
  img.setAttribute("referrerpolicy", "no-referrer");
  img.src = sources[0];
  mark.appendChild(img);
  mark.appendChild(letter);
  return mark;
}

function homeMark(doc) {
  const mark = doc.createElement("span");
  mark.className = "link-mark";
  mark.setAttribute("aria-hidden", "true");
  mark.innerHTML = HOME_ICON;
  return mark;
}

function socialGroup(doc, group) {
  const section = doc.createElement("section");
  section.className = group.yours ? "link-social is-yours" : "link-social";
  section.setAttribute("data-store", group.code);
  if (group.yours) {
    const tag = doc.createElement("p");
    tag.className = "link-social-tag";
    tag.textContent = "Your store";
    section.appendChild(tag);
  }
  const heading = doc.createElement("h3");
  heading.textContent = group.name;
  section.appendChild(heading);
  if (!group.links.length) {
    const empty = doc.createElement("p");
    empty.className = "muted link-social-empty";
    empty.textContent = "No page yet.";
    section.appendChild(empty);
    return section;
  }
  const row = doc.createElement("div");
  row.className = "link-social-links";
  group.links.forEach((item) => {
    const platform = String(item.platform || "").toLowerCase();
    const link = doc.createElement("a");
    link.className = "social-icon social-icon-" + platform;
    link.href = item.href;
    link.target = "_blank";
    link.rel = "noopener";
    const name = PLATFORM_NAME[platform] || platform;
    const label = platform === "bio"
      ? group.name + ", link in bio"
      : platform === "website"
      ? group.name + " website"
      : group.name + " on " + name;
    link.setAttribute("aria-label", label);
    if (SOCIAL_SVG[platform]) link.innerHTML = SOCIAL_SVG[platform];
    else link.textContent = fallbackLetter(name);
    const caption = doc.createElement("span");
    caption.className = "social-icon-label";
    caption.textContent = name;
    link.appendChild(caption);
    row.appendChild(link);
  });
  section.appendChild(row);
  return section;
}

function renderSocialFooter(footer, user, stores) {
  const doc = docFor(footer);
  if (!footer || !doc || typeof doc.createElement !== "function") return;
  footer.replaceChildren();
  const title = doc.createElement("h2");
  title.textContent = "Store socials";
  footer.appendChild(title);
  const grid = doc.createElement("div");
  grid.className = "link-social-grid";
  orderedSocials(user, stores).forEach((group) => {
    grid.appendChild(socialGroup(doc, group));
  });
  footer.appendChild(grid);
}

export function renderUsefulLinks(root, context) {
  const ctx = context || {};
  if (root) {
    const doc = docFor(root);
    if (doc && typeof doc.createElement === "function") {
      root.replaceChildren();
      const brand = payrollBrand(ctx.user, ctx.stores);
      visibleLinks(ctx.user, ctx.stores).forEach((item) => {
        const link = doc.createElement("a");
        link.className = "link-card";
        link.href = item.href;
        // In-app screens (# addresses) open in the same tab.
        if (!isInAppHref(item.href)) {
          link.target = "_blank";
          link.rel = "noopener";
        }
        setCardContents(link, doc, item.label, createLinkMark(doc, item.label, item.href, brand));
        root.appendChild(link);
      });
      const install = createInstallLink(doc);
      if (install) {
        setCardContents(install, doc, install.textContent || "Add to Home Screen", homeMark(doc));
        root.appendChild(install);
      }
    }
  }
  if (ctx.footer) renderSocialFooter(ctx.footer, ctx.user, ctx.stores);
}
