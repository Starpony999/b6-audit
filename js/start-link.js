export const START_ONCE_KEY = "b6audit.startOnce";
export const START_REUSE_MS = 20000;

export const STORE_LABELS = {
  WPR: "Pizza Ranch Wentzville",
  CPR: "Pizza Ranch Cottleville",
  WZ: "Ziggi's Coffee Wentzville",
  SPZ: "Ziggi's Coffee St. Peters",
};

const RANCH = { WPR: true, CPR: true };
const ZIGGIS = { WZ: true, SPZ: true };

export function appBase(base) {
  if (base) {
    const text = String(base);
    return text.endsWith("/") ? text : text + "/";
  }
  if (typeof location !== "undefined" && location.origin) {
    const path = location.pathname || "/";
    const dir = path.endsWith("/") ? path : path.slice(0, path.lastIndexOf("/") + 1);
    return location.origin + (dir || "/");
  }
  return "https://audit.b6management.com/";
}

export function checklistHash(templateId, store) {
  const params = [];
  const id = String(templateId || "").trim();
  if (id) params.push("template=" + encodeURIComponent(id));
  const code = String(store || "").trim().toUpperCase();
  if (/^[A-Z0-9]+$/.test(code)) params.push("store=" + encodeURIComponent(code));
  return "#/start" + (params.length ? "?" + params.join("&") : "");
}

export function checklistUrl(templateId, store, base) {
  return appBase(base) + checklistHash(templateId, store);
}

export function logOpenHash(templateId, store) {
  const params = [];
  const id = String(templateId || "").trim();
  if (id) params.push("template=" + encodeURIComponent(id));
  const code = String(store || "").trim().toUpperCase();
  if (/^[A-Z0-9]+$/.test(code)) params.push("store=" + encodeURIComponent(code));
  return "#/logs/open" + (params.length ? "?" + params.join("&") : "");
}

export function logOpenUrl(templateId, store, base) {
  return appBase(base) + logOpenHash(templateId, store);
}

export function posterLogo(store) {
  const code = String(store || "").toUpperCase();
  if (RANCH[code]) {
    return { src: "assets/logo-pizza-ranch.png", alt: "Pizza Ranch", brand: "ranch" };
  }
  if (ZIGGIS[code]) {
    return { src: "assets/logo-ziggis.png", alt: "Ziggi's Coffee", brand: "ziggis" };
  }
  return { src: "assets/b6-logo.png", alt: "B6 Management Group", brand: "b6" };
}

export function templateAppliesToStore(template, store) {
  const code = String(store || "").trim().toUpperCase();
  if (!code) return true;
  const listed = template && template.appliesStores;
  if (Array.isArray(listed) && listed.length) {
    return listed.map((item) => String(item || "").toUpperCase()).includes(code);
  }
  const raw = String((template && template.appliesTo) || "ALL").trim().toUpperCase();
  if (!raw || raw === "ALL") return true;
  if (raw === "RANCH") return !!RANCH[code];
  if (raw === "ZIGGIS") return !!ZIGGIS[code];
  return raw.split(/[,|;]+/).map((part) => part.trim()).includes(code);
}

export function storesForPoster(template, userStores) {
  return (userStores || []).filter((store) => templateAppliesToStore(template, store.code));
}

export function defaultPosterStore(userStores, allowed) {
  const mine = userStores || [];
  if (mine.length !== 1) return "";
  const code = String(mine[0].code || "").toUpperCase();
  const ok = (allowed || mine).some((store) => String(store.code || "").toUpperCase() === code);
  return ok ? code : "";
}

export function storeLabel(store, userStores) {
  const code = String(store || "").toUpperCase();
  const known = (userStores || []).find((item) => String(item.code || "").toUpperCase() === code);
  return (known && known.label) || STORE_LABELS[code] || code;
}

export function resolveStart(route, userStores, templates) {
  const templateId = String(route && route.templateId || "").trim();
  if (!templateId) return { ok: false, reason: "missing-template" };
  const template = (templates || []).find((item) => String(item.templateId) === templateId);
  if (!template) return { ok: false, reason: "missing-template" };
  const mine = userStores || [];
  const requested = String(route.store || "").trim().toUpperCase();
  if (requested) {
    const allowedAccount = mine.some((store) => String(store.code || "").toUpperCase() === requested);
    if (!allowedAccount) return { ok: false, reason: "store-denied", template };
    if (!templateAppliesToStore(template, requested)) return { ok: false, reason: "store-mismatch", template };
    return { ok: true, action: "start", template, store: requested };
  }
  if (mine.length === 1) {
    const only = String(mine[0].code || "").toUpperCase();
    if (!templateAppliesToStore(template, only)) return { ok: false, reason: "store-mismatch", template };
    return { ok: true, action: "start", template, store: only };
  }
  const choices = storesForPoster(template, mine);
  if (!choices.length) return { ok: false, reason: "no-store", template };
  return { ok: true, action: "pick", template, stores: choices };
}

export function rememberStart(storage, hash, auditId, now) {
  if (!storage || !hash || !auditId) return;
  storage.setItem(START_ONCE_KEY, JSON.stringify({ hash, auditId, at: now }));
}

export function readRecentStart(storage, hash, now) {
  if (!storage) return "";
  let data = null;
  try { data = JSON.parse(storage.getItem(START_ONCE_KEY) || ""); } catch (err) { data = null; }
  if (!data || data.hash !== hash || !data.auditId) return "";
  if (Number(now) - Number(data.at) > START_REUSE_MS) return "";
  return String(data.auditId);
}
