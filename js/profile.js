// Profile photo, initials, and which company the phone is showing.
// Company choice is saved on this phone for that person. The sheet still
// decides which stores they are allowed to open.

import { STORE_LABELS } from "./start-link.js";

export const AVATAR_EDGE = 128;
export const AVATAR_MAX_CHARS = 48000;

const RANCH = ["WPR", "CPR"];
const ZIGGIS = ["WZ", "SPZ"];
const ALL_STORES = ["WPR", "CPR", "WZ", "SPZ"];

export const COMPANIES = [
  { id: "all", label: "All companies", stores: ALL_STORES },
  { id: "ranch", label: "Pizza Ranch", stores: RANCH },
  { id: "ziggis", label: "Ziggi's Coffee", stores: ZIGGIS },
];

function storeCode(store) {
  if (store && store.code != null) return String(store.code || "").trim().toUpperCase();
  return String(store || "").trim().toUpperCase();
}

function storeRecord(code) {
  const name = String(code || "").trim().toUpperCase();
  return { code: name, label: STORE_LABELS[name] || name };
}

export function companyKey(email) {
  return "b6audit.company." + String(email || "").trim().toLowerCase();
}

export function storesForUser(user) {
  const raw = String(user && user.store || "").trim().toUpperCase();
  if (!raw || raw === "ALL") return ALL_STORES.map(storeRecord);
  if (raw === "RANCH") return RANCH.map(storeRecord);
  if (raw === "ZIGGIS") return ZIGGIS.map(storeRecord);
  const codes = [];
  raw.split(/[,|;]+/).forEach((part) => {
    const code = part.trim();
    if (ALL_STORES.indexOf(code) !== -1 && codes.indexOf(code) === -1) codes.push(code);
  });
  return codes.map(storeRecord);
}

export function accessStores(user, stores) {
  if (stores && stores.length) {
    return stores.map((store) => {
      const code = storeCode(store);
      return { code, label: (store && store.label) || STORE_LABELS[code] || code };
    }).filter((store) => store.code);
  }
  return storesForUser(user);
}

function coversBrand(stores, codes) {
  const have = new Set((stores || []).map(storeCode));
  return codes.some((code) => have.has(code));
}

export function companyChoices(stores) {
  const ranch = coversBrand(stores, RANCH);
  const ziggis = coversBrand(stores, ZIGGIS);
  if (!ranch || !ziggis) return [];
  return COMPANIES.map((company) => ({
    id: company.id,
    label: company.label,
    stores: company.stores.slice(),
  }));
}

export function companyLabel(id) {
  const found = COMPANIES.find((company) => company.id === id);
  return found ? found.label : "All companies";
}

export function readCompany(storage, email, stores) {
  const choices = companyChoices(stores);
  if (!choices.length) return "all";
  let saved = "";
  try { saved = storage && storage.getItem(companyKey(email)) || ""; } catch (err) { saved = ""; }
  return choices.some((company) => company.id === saved) ? saved : "all";
}

export function writeCompany(storage, email, companyId, stores) {
  if (!storage || !email) return false;
  const choices = companyChoices(stores);
  if (!choices.some((company) => company.id === companyId)) return false;
  storage.setItem(companyKey(email), companyId);
  return true;
}

export function visibleStores(storage, email, stores) {
  const list = stores || [];
  const companyId = readCompany(storage, email, list);
  if (companyId === "all") return list.slice();
  const company = COMPANIES.find((item) => item.id === companyId);
  const allowed = new Set(company ? company.stores : []);
  return list.filter((store) => allowed.has(storeCode(store)));
}

export function filterToStores(items, stores) {
  const allowed = new Set((stores || []).map(storeCode).filter(Boolean));
  if (!allowed.size) return items || [];
  return (items || []).filter((item) => {
    const code = String(item && item.store || "").toUpperCase();
    return !code || allowed.has(code);
  });
}

function allowedSet(storage, user, access) {
  return new Set(visibleStores(storage, user && user.email, access).map(storeCode));
}

export function scopeViewData(storage, user, data, options) {
  const opts = options || {};
  const access = accessStores(user, opts.accessStores);
  const company = readCompany(storage, user && user.email, access);
  if (!data || company === "all") return data;
  const allowed = allowedSet(storage, user, access);
  const next = Object.assign({}, data);
  if (Array.isArray(data.stores)) {
    next.stores = data.stores.filter((store) => allowed.has(storeCode(store)));
    const pin = String(opts.pinStore || "").toUpperCase();
    if (pin && !next.stores.some((store) => storeCode(store) === pin)) {
      const found = data.stores.find((store) => storeCode(store) === pin);
      if (found) next.stores = next.stores.concat([found]);
    }
  }
  ["issues", "sessions", "todos", "items", "paused", "equipment"].forEach((key) => {
    if (!Array.isArray(data[key])) return;
    next[key] = data[key].filter((item) => {
      const code = String(item && item.store || "").toUpperCase();
      return !code || allowed.has(code);
    });
  });
  if (Array.isArray(data.schedules)) {
    next.schedules = data.schedules.filter((row) => {
      const codes = (row.stores || []).map((code) => String(code || "").toUpperCase()).filter(Boolean);
      if (!codes.length) return true;
      return codes.some((code) => allowed.has(code));
    });
  }
  return next;
}

export function storesForScheduleEdit(storage, user, data, editing) {
  const view = scopeViewData(storage, user, data);
  if (!editing || !Array.isArray(editing.stores) || view === data) return view;
  const byCode = {};
  (data.stores || []).forEach((store) => { byCode[storeCode(store)] = store; });
  const stores = (view.stores || []).slice();
  const have = new Set(stores.map(storeCode));
  editing.stores.forEach((code) => {
    const key = String(code || "").toUpperCase();
    if (!have.has(key) && byCode[key]) {
      stores.push(byCode[key]);
      have.add(key);
    }
  });
  return Object.assign({}, view, { stores });
}

export function initialsFor(user) {
  const name = String(user && user.name || "").trim();
  if (name) {
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    const last = parts[parts.length - 1];
    return (parts[0].charAt(0) + last.charAt(0)).toUpperCase();
  }
  const local = String(user && user.email || "").split("@")[0] || "";
  const bits = local.split(/[._+\-]+/).filter(Boolean);
  if (bits.length >= 2) return (bits[0].charAt(0) + bits[1].charAt(0)).toUpperCase();
  if (bits.length === 1 && bits[0]) return bits[0].slice(0, 2).toUpperCase();
  return "?";
}

export function isAvatarDataUrl(value) {
  const text = String(value || "").replace(/\s+/g, "");
  if (!text || text.length > AVATAR_MAX_CHARS) return false;
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(text);
}

export function fileToAvatarDataUrl(file) {
  return new Promise((resolve, reject) => {
    const type = String(file && file.type || "");
    if (!type.startsWith("image/") || type === "image/svg+xml") {
      reject(new Error("Choose a photo."));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const edge = AVATAR_EDGE;
        const canvas = document.createElement("canvas");
        canvas.width = edge;
        canvas.height = edge;
        const ctx = canvas.getContext("2d");
        const width = img.naturalWidth || img.width || edge;
        const height = img.naturalHeight || img.height || edge;
        const size = Math.max(1, Math.min(width, height));
        const sx = Math.max(0, Math.floor((width - size) / 2));
        const sy = Math.max(0, Math.floor((height - size) / 2));
        ctx.fillStyle = "#F0E5D1";
        ctx.fillRect(0, 0, edge, edge);
        ctx.drawImage(img, sx, sy, size, size, 0, 0, edge, edge);
        URL.revokeObjectURL(url);
        let quality = 0.72;
        let dataUrl = canvas.toDataURL("image/jpeg", quality);
        while (dataUrl.length > AVATAR_MAX_CHARS && quality > 0.4) {
          quality = Math.round((quality - 0.1) * 10) / 10;
          dataUrl = canvas.toDataURL("image/jpeg", quality);
        }
        if (!isAvatarDataUrl(dataUrl)) {
          reject(new Error("That photo is too large. Try a different picture."));
          return;
        }
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(new Error("Could not read that photo."));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that photo."));
    };
    img.src = url;
  });
}
