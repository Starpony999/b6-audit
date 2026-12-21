import { createInstallLink } from "./install.js";
import { isAdmin } from "./roles.js";

// Add an object here to show another card on the Links page.
// Leave stores off and everyone sees it, even before sign-in.
// stores: "RANCH" is Pizza Ranch only (WPR and CPR).
// stores: "ZIGGIS" is Ziggi's only (WZ and SPZ).
// A store code such as "WPR", or a list such as "WPR,SPZ", works too.
// homeQuickLink: true also shows that card as a square button on the signed-in Home page.
// Home uses homeQuickLinks(), which keeps the same store rules as this page.
const FORM = "https://docs.google.com/forms/d/e/1FAIpQLSfTtLq1g46gHuJmjVOQACQf6borQ-U-Gmp5nxNovkAsyvf_iA/viewform?usp=sharing&ouid=105390389904437266502";
const FUNZONE = "https://starpony999.github.io/funzone-inventory/";

export const USEFUL_LINKS = [
  {
    label: "Team Member Tuesday Form",
    href: FORM,
  },
  {
    label: "FunZone Inventory App",
    href: FUNZONE,
    stores: "RANCH",
  },
  {
    label: "7shifts",
    href: "https://app.7shifts.com/",
    homeQuickLink: true,
  },
  {
    label: "WhatsApp",
    href: "https://web.whatsapp.com/",
    homeQuickLink: true,
  },
  {
    label: "Payroll/HR",
    href: "https://secure.ipsonline.net/",
    homeQuickLink: true,
  },
  {
    label: "PRU",
    href: "https://pizzaranch.discoverlink.com",
    stores: "RANCH",
    homeQuickLink: true,
  },
  {
    label: "RanchNet",
    href: "https://pizzaranch.sharepoint.com/sites/Ex",
    stores: "RANCH",
  },
];

// Store social pages. This is the only place those URLs live.
// platform is "facebook", "instagram", "tiktok", or "bio".
// The order here is the order on the page.
// Leave links empty when a store has no verified page yet.
export const STORE_SOCIALS = [
  {
    code: "WPR",
    name: "Pizza Ranch Wentzville",
    links: [
      { platform: "facebook", href: "https://www.facebook.com/wentzvillepizzaranch/" },
      { platform: "instagram", href: "https://www.instagram.com/wentzvillepizzaranch/" },
      { platform: "bio", href: "https://t.mtrbio.com/WPR" },
    ],
  },
  {
    code: "CPR",
    name: "Pizza Ranch Cottleville",
    links: [
      { platform: "facebook", href: "https://www.facebook.com/PizzaRanchCottleville/" },
      { platform: "instagram", href: "https://www.instagram.com/cottlevillepizzaranch/" },
      { platform: "bio", href: "https://t.mtrbio.com/cottleville-pizza-ranch" },
    ],
  },
  {
    code: "WZ",
    name: "Ziggi's Coffee Wentzville",
    links: [
      { platform: "facebook", href: "https://www.facebook.com/ZiggisCoffee168" },
    ],
  },
  {
    code: "SPZ",
    name: "Ziggi's Coffee St. Peters",
    links: [
      { platform: "facebook", href: "https://www.facebook.com/ZiggisCoffee92/" },
    ],
  },
];

const PHYSICAL = ["WPR", "CPR", "WZ", "SPZ"];
const RANCH = ["WPR", "CPR"];
const ZIGGIS = ["WZ", "SPZ"];

const PLATFORM_NAME = {
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
  bio: "Link in bio",
};

const SOCIAL_SVG = {
  facebook: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M14.5 8.5V6.7c0-.6.4-1 1.1-1H17V3h-2.2C12.2 3 11 4.3 11 6.6v1.9H9V11h2v8h3.2v-8h2.2l.4-2.5h-2.3z"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M8 3h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5zm8 2H8a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V8a3 3 0 0 0-3-3zm-4 3.2A3.8 3.8 0 1 1 8.2 12 3.8 3.8 0 0 1 12 8.2zm0 2A1.8 1.8 0 1 0 13.8 12 1.8 1.8 0 0 0 12 10.2zM17.2 6.4a1 1 0 1 1-1 1 1 1 0 0 1 1-1z"/></svg>',
  tiktok: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M14.2 3h2.1a5.2 5.2 0 0 0 3.7 3.4v2.2a7.3 7.3 0 0 1-3.7-1.1v6.7a5.7 5.7 0 1 1-5.7-5.7c.2 0 .5 0 .7.1v2.3a3.4 3.4 0 1 0 2.4 3.3V3z"/></svg>',
  bio: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M10 13a5 5 0 0 0 7.5.5l2.1-2.1a5 5 0 0 0-7.1-7.1L11 5.8"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M14 11a5 5 0 0 0-7.5-.5l-2.1 2.1a5 5 0 0 0 7.1 7.1L13 18.2"/></svg>',
};

const HOME_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><rect x="7" y="2.5" width="10" height="19" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M11 18.5h2M12 7.2v4.2M10 9.3h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

export function isAppNavClick(el) {
  if (!el || !el.dataset || !el.dataset.nav) return false;
  const href = typeof el.getAttribute === "function" ? String(el.getAttribute("href") || "") : "";
  return !/^https?:\/\//i.test(href.trim());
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

export function visibleLinks(user, stores) {
  const access = accessForLinks(user, stores);
  return USEFUL_LINKS.filter((item) => linkVisible(item, access));
}

// Home shows these in a fixed order. Anything else flagged homeQuickLink
// follows, still filtered by the same store rules as the Links page.
const HOME_QUICK_LABELS = ["Payroll/HR", "7shifts", "PRU", "WhatsApp"];

function homeQuickRank(label) {
  const index = HOME_QUICK_LABELS.indexOf(label);
  return index === -1 ? HOME_QUICK_LABELS.length : index;
}

export function homeQuickLinks(user, stores) {
  const access = accessForLinks(user, stores);
  return USEFUL_LINKS.filter((item) => item.homeQuickLink && linkVisible(item, access))
    .slice()
    .sort((a, b) => homeQuickRank(a.label) - homeQuickRank(b.label));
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

export function createLinkMark(doc, label, href) {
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
      : group.name + " on " + name;
    link.setAttribute("aria-label", label);
    if (SOCIAL_SVG[platform]) link.innerHTML = SOCIAL_SVG[platform];
    else link.textContent = fallbackLetter(name);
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
      visibleLinks(ctx.user, ctx.stores).forEach((item) => {
        const link = doc.createElement("a");
        link.className = "link-card";
        link.href = item.href;
        link.target = "_blank";
        link.rel = "noopener";
        setCardContents(link, doc, item.label, createLinkMark(doc, item.label, item.href));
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
