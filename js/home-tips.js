// Public home-page tips. The sheet is the source. This file only chooses
// which line to show. It does not read private columns.

export const HOME_TIP_ZONE = "America/Chicago";
export const HOME_TIP_TIMEOUT_MS = 4000;

export const BUILTIN_HOME_TIPS = {
  "Pizza Ranch": {
    label: "Our mission",
    text: "To give every guest a legendary experience",
  },
  "Ziggi's": {
    label: "Our mission",
    text: "Not only provide a superior cup of coffee, but also superior service customers can rely on.",
  },
};

export function chicagoParts(date) {
  const when = date instanceof Date ? date : new Date(date);
  const bag = {};
  new Intl.DateTimeFormat("en-US", {
    timeZone: HOME_TIP_ZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(when).forEach((part) => {
    bag[part.type] = part.value;
  });
  return { y: Number(bag.year), m: Number(bag.month), d: Number(bag.day) };
}

export function chicagoDateKey(date) {
  const parts = chicagoParts(date);
  const month = String(parts.m).padStart(2, "0");
  const day = String(parts.d).padStart(2, "0");
  return parts.y + "-" + month + "-" + day;
}

// Whole calendar days since 1970-01-01 in America/Chicago. Tomorrow is +1,
// so the rotation steps one row per day.
export function chicagoDayNumber(date) {
  const parts = chicagoParts(date);
  return Math.floor(Date.UTC(parts.y, parts.m - 1, parts.d) / 86400000);
}

export function normalizeHomeBrand(value) {
  const raw = String(value || "").trim().toLowerCase().replace(/\u2019/g, "'");
  if (raw === "pizza ranch") return "Pizza Ranch";
  if (raw === "ziggi's" || raw === "ziggis") return "Ziggi's";
  if (raw === "both") return "Both";
  return "";
}

export function parseHomeTipDate(value) {
  if (value == null || value === "") return "";
  if (value instanceof Date && !isNaN(value.getTime())) {
    return chicagoDateKey(value);
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value).trim());
  if (!match) return "";
  return match[1] + "-" + match[2] + "-" + match[3];
}

export function isHomeTipOverride(tip) {
  if (!tip) return false;
  return !!(parseHomeTipDate(tip.showFrom) || parseHomeTipDate(tip.showUntil));
}

// Inclusive Chicago dates. Only Show From = that one day. Only Show Until
// = from today back through that date (it has already started).
export function homeTipOverrideActive(tip, date) {
  if (!isHomeTipOverride(tip)) return false;
  const today = chicagoDateKey(date);
  const from = parseHomeTipDate(tip.showFrom);
  const until = parseHomeTipDate(tip.showUntil);
  if (from && !until) return today === from;
  if (!from && until) return today <= until;
  return today >= from && today <= until;
}

export function homeTipLabel(tip) {
  const filled = String((tip && tip.label) || "").trim();
  if (filled) return filled;
  if (isHomeTipOverride(tip)) return "Reminder";
  return "Tip of the day";
}

export function tipsForBrand(tips, brand) {
  const want = normalizeHomeBrand(brand);
  const out = [];
  (tips || []).forEach((tip) => {
    const rowBrand = normalizeHomeBrand(tip && tip.brand);
    if (rowBrand !== want && rowBrand !== "Both") return;
    const text = String((tip && (tip.text != null ? tip.text : tip.tip)) || "").trim();
    if (!text) return;
    out.push({
      brand: rowBrand,
      text: text,
      label: String((tip && tip.label) || "").trim(),
      showFrom: parseHomeTipDate(tip && tip.showFrom),
      showUntil: parseHomeTipDate(tip && tip.showUntil),
    });
  });
  return out;
}

function positiveMod(value, length) {
  if (!length) return 0;
  return ((value % length) + length) % length;
}

export function pickHomeTip(tips, brand, date) {
  const when = date instanceof Date ? date : new Date(date);
  const list = tipsForBrand(tips, brand);
  const overrides = list.filter((tip) => homeTipOverrideActive(tip, when));
  const pool = overrides.length ? overrides : list.filter((tip) => !isHomeTipOverride(tip));
  if (!pool.length) return null;
  const chosen = pool[positiveMod(chicagoDayNumber(when), pool.length)];
  return {
    brand: chosen.brand,
    text: chosen.text,
    label: homeTipLabel(chosen),
  };
}

export function quoteHomeTip(text) {
  const clean = String(text || "").trim();
  if (!clean) return "";
  if (/^["“]/.test(clean) && /["”]$/.test(clean)) return clean;
  return "“" + clean + "”";
}

export function chooseHomeTips(tips, date) {
  const when = date instanceof Date ? date : new Date(date || Date.now());
  const chosen = {};
  Object.keys(BUILTIN_HOME_TIPS).forEach((brand) => {
    const picked = pickHomeTip(tips, brand, when);
    chosen[brand] = picked || {
      brand: brand,
      text: BUILTIN_HOME_TIPS[brand].text,
      label: BUILTIN_HOME_TIPS[brand].label,
    };
  });
  return chosen;
}

export function promiseWithin(promise, ms) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      const err = new Error("slow");
      err.code = "slow";
      reject(err);
    }, ms);
    Promise.resolve(promise).then((value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    }, (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
  });
}

function cardFor(root, brand) {
  if (!root || typeof root.querySelector !== "function") return null;
  return root.querySelector('[data-tip-brand="' + brand + '"]');
}

function lockQuoteHeight(el) {
  if (!el || el.style.minHeight) return;
  if (typeof el.getBoundingClientRect !== "function") return;
  const height = el.getBoundingClientRect().height;
  if (height >= 8) el.style.minHeight = Math.ceil(height) + "px";
}

export function paintHomeTips(root, chosen) {
  if (!root) return;
  Object.keys(chosen || {}).forEach((brand) => {
    const card = cardFor(root, brand);
    const tip = chosen[brand];
    if (!card || !tip) return;
    const label = card.querySelector("[data-tip-label]");
    const text = card.querySelector("[data-tip-text]");
    if (text) lockQuoteHeight(text);
    if (label) label.textContent = tip.label;
    if (text) text.textContent = quoteHomeTip(tip.text);
  });
}

export function paintBuiltinHomeTips(root) {
  paintHomeTips(root, chooseHomeTips([], new Date()));
}

let tipRequest = 0;

export function loadGuestTips(doc, options) {
  const root = doc && doc.getElementById ? doc.getElementById("view-login") : null;
  if (!root) return Promise.resolve();
  paintBuiltinHomeTips(root);
  const apiFn = options && options.api;
  if (typeof apiFn !== "function") return Promise.resolve();
  const requestId = ++tipRequest;
  const timeout = (options && options.timeoutMs) || HOME_TIP_TIMEOUT_MS;
  return promiseWithin(apiFn("listHomeTips"), timeout).then((data) => {
    if (requestId !== tipRequest) return;
    const view = doc.getElementById("view-login");
    const guest = doc.documentElement && doc.documentElement.classList.contains("is-guest");
    const active = view && view.classList && view.classList.contains("active");
    if (!guest && !active) return;
    paintHomeTips(root, chooseHomeTips((data && data.tips) || [], new Date()));
  }).catch(() => {});
}
