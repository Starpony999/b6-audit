// Home-screen icon and label for each brand.
// The label is "B6" for everyone. The picture depends on the person's company:
// Pizza Ranch only -> "pr", Ziggi's only -> "ziggis", both brands or unknown -> "b6".
// Before sign-in, the brand comes from the address (?brand=pr, /pr/, /ziggis/)
// or from the brand saved on this phone the last time someone signed in.

export const HOME_BRAND_KEY = "b6_home_brand";

export const HOME_BRANDS = {
  b6: {
    icon: "assets/apple-touch-icon.png",
    manifest: "manifest.webmanifest",
  },
  pr: {
    icon: "assets/apple-touch-icon-pr.png",
    manifest: "manifest-pr.webmanifest",
  },
  ziggis: {
    icon: "assets/apple-touch-icon-ziggis.png",
    manifest: "manifest-ziggis.webmanifest",
  },
};

const PR_STORES = { WPR: true, CPR: true };
const ZIGGIS_STORES = { WZ: true, SPZ: true };

export function normalizeHomeBrand(value) {
  const id = String(value == null ? "" : value).trim().toLowerCase();
  if (id === "pr" || id === "ranch" || id === "pizza-ranch") return "pr";
  if (id === "ziggis" || id === "ziggi" || id === "ziggy") return "ziggis";
  if (id === "b6") return "b6";
  return "";
}

function storeCode(store) {
  if (store && typeof store === "object") return String(store.code || "").trim().toUpperCase();
  return String(store == null ? "" : store).trim().toUpperCase();
}

// Store codes assigned to this person. The "me" answer lists them in stores.
// Fall back to the user record's store field (ALL, RANCH, ZIGGIS, or a list).
export function assignedStoreCodes(user, stores) {
  const codes = [];
  const add = (code) => {
    if (code && codes.indexOf(code) === -1) codes.push(code);
  };
  if (Array.isArray(stores)) stores.forEach((store) => add(storeCode(store)));
  if (codes.length) return codes;
  const roles = user && user.storeRoles;
  if (roles && typeof roles === "object" && !Array.isArray(roles)) {
    Object.keys(roles).forEach((code) => {
      if (roles[code]) add(storeCode(code));
    });
  }
  if (codes.length) return codes;
  const raw = String((user && user.store) || "").trim().toUpperCase();
  if (!raw || raw === "ALL") return [];
  if (raw === "RANCH") return ["WPR", "CPR"];
  if (raw === "ZIGGIS") return ["WZ", "SPZ"];
  raw.split(/[,|;]+/).forEach((part) => add(part.trim()));
  return codes;
}

// Brand for a signed-in person. primaryStore is optional; it only decides
// when the person covers both brands.
export function homeBrandForUser(user, stores, primaryStore) {
  if (!user) return "b6";
  const codes = assignedStoreCodes(user, stores);
  if (!codes.length) return "b6";
  const allPr = codes.every((code) => PR_STORES[code]);
  const allZiggis = codes.every((code) => ZIGGIS_STORES[code]);
  if (allPr) return "pr";
  if (allZiggis) return "ziggis";
  const primary = storeCode(primaryStore);
  if (primary && codes.indexOf(primary) !== -1) {
    if (PR_STORES[primary]) return "pr";
    if (ZIGGIS_STORES[primary]) return "ziggis";
  }
  return "b6";
}

// Brand named by the address: ?brand=pr|ziggis|b6, or the /pr/ and /ziggis/ pages.
export function homeBrandFromLocation(loc) {
  if (!loc) return "";
  try {
    const params = new URLSearchParams(String(loc.search || ""));
    const query = normalizeHomeBrand(params.get("brand"));
    if (query) return query;
  } catch (err) {}
  const path = String(loc.pathname || "");
  if (/\/pr(?:\/|\/index\.html)?$/i.test(path)) return "pr";
  if (/\/ziggis(?:\/|\/index\.html)?$/i.test(path)) return "ziggis";
  return "";
}

function readSaved(storage) {
  try {
    return normalizeHomeBrand(storage && storage.getItem(HOME_BRAND_KEY));
  } catch (err) {
    return "";
  }
}

export function saveHomeBrand(storage, brand) {
  const id = normalizeHomeBrand(brand);
  if (!id) return "";
  try {
    if (storage) storage.setItem(HOME_BRAND_KEY, id);
  } catch (err) {}
  return id;
}

// Brand to show before anyone signs in.
export function homeBrandBeforeSignIn(loc, storage) {
  return homeBrandFromLocation(loc) || readSaved(storage) || "b6";
}

// Point the page's Apple touch icon and manifest at this brand.
// Paths are resolved from the site root, so /pr/ and /ziggis/ work too.
export function applyHomeBrand(doc, brand) {
  const id = normalizeHomeBrand(brand) || "b6";
  const spec = HOME_BRANDS[id];
  if (!doc || typeof doc.querySelector !== "function") return id;
  const icon = doc.querySelector('link[rel="apple-touch-icon"]');
  if (icon) icon.setAttribute("href", "/" + spec.icon);
  const manifest = doc.querySelector('link[rel="manifest"]');
  if (manifest) manifest.setAttribute("href", "/" + spec.manifest);
  if (doc.documentElement && doc.documentElement.setAttribute) {
    doc.documentElement.setAttribute("data-home-brand", id);
  }
  return id;
}

// Called when a profile loads (sign-in, reload, view as). Saves the brand
// and switches the icon right away.
export function rememberUserHomeBrand(user, stores, doc, storage, primaryStore) {
  if (!user) return "";
  const brand = homeBrandForUser(user, stores, primaryStore);
  saveHomeBrand(storage, brand);
  applyHomeBrand(doc, brand);
  return brand;
}

// iPhone Safari picks the home-screen icon from the static <link> in the raw
// HTML of the page in the address bar, not from an icon swapped in later.
// /pr/ and /ziggis/ serve the same app with their own static brand icon, so a
// single-brand person who opened / is moved to their brand page after sign-in.
export function brandEntryPath(brand) {
  const id = normalizeHomeBrand(brand);
  if (id === "pr") return "/pr/";
  if (id === "ziggis") return "/ziggis/";
  return null;
}

function isStandaloneWindow(win) {
  try {
    if (win.navigator && win.navigator.standalone) return true;
  } catch (err) {}
  try {
    if (typeof win.matchMedia === "function" && win.matchMedia("(display-mode: standalone)").matches) return true;
  } catch (err) {}
  return false;
}

// Address of this person's brand page, or null when the browser should stay put.
// options.viewingAs: an admin previewing someone else is never moved.
export function brandEntryUrl(brand, loc, win, options) {
  const target = brandEntryPath(brand);
  if (!target || !loc) return null;
  if (options && options.viewingAs) return null;
  if (win && isStandaloneWindow(win)) return null;
  const protocol = String(loc.protocol || "").toLowerCase();
  if (protocol !== "http:" && protocol !== "https:") return null;
  const pathname = String(loc.pathname || "");
  if (pathname !== "/" && !/^\/index\.html$/i.test(pathname)) return null;
  let params;
  try {
    params = new URLSearchParams(String(loc.search || ""));
  } catch (err) {
    params = new URLSearchParams();
  }
  if (normalizeHomeBrand(params.get("brand")) === "b6") return null;
  params.delete("brand");
  const query = params.toString();
  return target + (query ? "?" + query : "") + String(loc.hash || "");
}

// Moves the browser to the brand page (replacing this history entry, so Back
// does not bounce to /). Returns true when a move started.
export function redirectToBrandEntry(brand, win, options) {
  if (!win || !win.location || typeof win.location.replace !== "function") return false;
  const url = brandEntryUrl(brand, win.location, win, options);
  if (!url) return false;
  try {
    win.location.replace(url);
  } catch (err) {
    return false;
  }
  return true;
}
