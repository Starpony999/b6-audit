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

export function itemStoreCodes(item) {
  return String(item && item.store || "")
    .split(/[,|]/)
    .map((code) => code.trim().toUpperCase())
    .filter(Boolean);
}

export function filterToStores(items, stores) {
  const allowed = new Set((stores || []).map(storeCode).filter(Boolean));
  if (!allowed.size) return items || [];
  return (items || []).filter((item) => {
    const codes = itemStoreCodes(item);
    return !codes.length || codes.some((code) => allowed.has(code));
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
  const pin = String(opts.pinStore || "").toUpperCase();
  ["issues", "sessions", "todos", "items", "paused", "equipment"].forEach((key) => {
    if (!Array.isArray(data[key])) return;
    next[key] = data[key].filter((item) => {
      const codes = itemStoreCodes(item);
      if (!codes.length) return true;
      if (codes.some((code) => allowed.has(code))) return true;
      return key === "equipment" && pin && codes.indexOf(pin) !== -1;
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

export function needsProfilePhoto(user) {
  if (!user) return false;
  return !isAvatarDataUrl(user.avatarDataUrl);
}

export const PHOTO_ZOOM_MIN = 1;
export const PHOTO_ZOOM_MAX = 3;

export function clampPhotoZoom(zoom) {
  const n = Number(zoom);
  if (!Number.isFinite(n)) return PHOTO_ZOOM_MIN;
  return Math.min(PHOTO_ZOOM_MAX, Math.max(PHOTO_ZOOM_MIN, n));
}

// Square crop that fills a frame. Zoom 1 is the center of the picture.
// panX and panY move it in frame pixels: positive is right and down.
export function cropSourceRect(imageWidth, imageHeight, frame, zoom, panX, panY) {
  const iw = Math.max(0, Number(imageWidth) || 0);
  const ih = Math.max(0, Number(imageHeight) || 0);
  const edge = Math.max(1, Number(frame) || 1);
  if (!iw || !ih) return { sx: 0, sy: 0, size: 1, left: 0, top: 0, scale: 1 };
  const scale = Math.max(edge / iw, edge / ih) * clampPhotoZoom(zoom);
  const displayW = iw * scale;
  const displayH = ih * scale;
  let left = (edge - displayW) / 2 + (Number(panX) || 0);
  let top = (edge - displayH) / 2 + (Number(panY) || 0);
  left = Math.min(0, Math.max(edge - displayW, left));
  top = Math.min(0, Math.max(edge - displayH, top));
  return {
    sx: left === 0 ? 0 : -left / scale,
    sy: top === 0 ? 0 : -top / scale,
    size: edge / scale,
    left: left === 0 ? 0 : left,
    top: top === 0 ? 0 : top,
    scale,
  };
}

export function settledPan(imageWidth, imageHeight, frame, zoom, panX, panY) {
  const iw = Math.max(0, Number(imageWidth) || 0);
  const ih = Math.max(0, Number(imageHeight) || 0);
  const edge = Math.max(1, Number(frame) || 1);
  if (!iw || !ih) return { panX: 0, panY: 0 };
  const rect = cropSourceRect(iw, ih, edge, zoom, panX, panY);
  const scale = Math.max(edge / iw, edge / ih) * clampPhotoZoom(zoom);
  return {
    panX: rect.left - (edge - iw * scale) / 2,
    panY: rect.top - (edge - ih * scale) / 2,
  };
}

function jpegDataUrl(canvas) {
  let quality = 0.72;
  let dataUrl = canvas.toDataURL("image/jpeg", quality);
  while (dataUrl.length > AVATAR_MAX_CHARS && quality > 0.4) {
    quality = Math.round((quality - 0.1) * 10) / 10;
    dataUrl = canvas.toDataURL("image/jpeg", quality);
  }
  if (!isAvatarDataUrl(dataUrl)) {
    throw new Error("That photo is too large. Try a different picture.");
  }
  return dataUrl;
}

export function avatarDataUrlFromImage(img, crop) {
  const edge = AVATAR_EDGE;
  const width = img.naturalWidth || img.width || edge;
  const height = img.naturalHeight || img.height || edge;
  const frame = Math.max(1, Number(crop && crop.frame) || edge);
  const rect = cropSourceRect(width, height, frame, crop && crop.zoom, crop && crop.panX, crop && crop.panY);
  const canvas = document.createElement("canvas");
  canvas.width = edge;
  canvas.height = edge;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read that photo.");
  ctx.fillStyle = "#F0E5D1";
  ctx.fillRect(0, 0, edge, edge);
  ctx.drawImage(img, rect.sx, rect.sy, rect.size, rect.size, 0, 0, edge, edge);
  return jpegDataUrl(canvas);
}

export function loadAvatarImage(file) {
  return new Promise((resolve, reject) => {
    const type = String(file && file.type || "").toLowerCase();
    const name = String(file && file.name || "").toLowerCase();
    const heic = type === "image/heic" || type === "image/heif" || (!type && /\.(heic|heif)$/.test(name));
    // Some pickers hand over a photo with no type. Let the browser try to read it.
    const untyped = !type && !/\.svg$/.test(name);
    if ((!type.startsWith("image/") && !untyped) || type === "image/svg+xml") {
      reject(new Error("Choose a photo."));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      // Safari on iPhone and iPad can read HEIC itself. Other browsers cannot,
      // so try converting it there before giving up.
      if (heic) {
        heicToJpegBlob(file).then((blob) => {
          if (!blob) throw new Error("no conversion");
          return loadAvatarImage(new File([blob], "profile.jpg", { type: "image/jpeg" }));
        }).then(resolve, () => reject(new Error("That photo is in HEIC format and this browser could not read it. Choose a JPEG or PNG, or on the iPad go to Settings > Camera > Formats and pick Most Compatible.")));
        return;
      }
      reject(new Error("Could not read that photo. Try a JPEG or PNG."));
    };
    img.src = url;
  });
}

export function fileToAvatarDataUrl(file) {
  return loadAvatarImage(file).then((img) => avatarDataUrlFromImage(img, { zoom: 1, frame: AVATAR_EDGE }));
}

// Converts a HEIC/HEIF photo to JPEG with the browser's own image decoder, when it has one.
async function heicToJpegBlob(file) {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch (err) { return null; }
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx || !bitmap.width || !bitmap.height) return null;
  ctx.drawImage(bitmap, 0, 0);
  if (bitmap.close) bitmap.close();
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.92));
}
