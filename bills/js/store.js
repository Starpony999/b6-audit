// Storage for the bills app. Demo mode keeps everything in this browser (localStorage "bills.*").
// Live mode (config SCRIPT_URL / API_URL set) reads the main B6 Hub session token ("b6audit.token")
// from localStorage and authenticates every call against the private Bills Apps Script backend.
import { SCRIPT_URL, API_URL, HUB_TOKEN_KEY } from "./config.js";
import { DEMO_VENDORS, DEMO_PREFS, seedBills, SEED_NEXT_NUMBER } from "./demo-data.js";
import { normalizeWorkflows, defaultWorkflows, setLiveDirectory, migrateDemoZig } from "./engine.js";

const K = { bills: "bills.data", vendors: "bills.vendors", prefs: "bills.prefs", role: "bills.role", seq: "bills.seq", workflows: "bills.workflows" };
export function activeApiUrl() {
  // A copy running on this computer can point at a local stand-in, like js/api.js does.
  try {
    if (location.hostname === "127.0.0.1" || location.hostname === "localhost") {
      const preview = localStorage.getItem("bills.previewScript") || "";
      if (/^http:\/\/(127\.0\.0\.1|localhost):\d+(\/.*)?$/.test(preview)) return preview;
    }
  } catch { /* no window or storage */ }
  return String(SCRIPT_URL || API_URL || "").trim();
}
export const isLive = () => !!activeApiUrl();

export function getHubToken() {
  try { return String(localStorage.getItem(HUB_TOKEN_KEY) || "").trim(); } catch { return ""; }
}

function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
function save(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* storage full or blocked */ } }

export const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

// Last Bills load for this sign-in, kept in sessionStorage so coming back to
// Bills in the same tab paints right away while a fresh load runs quietly.
const BOOT_CACHE_PREFIX = "bills.boot.v1:";
const BOOT_CACHE_TTL_MS = 10 * 60 * 1000;

function bootCacheKey() {
  const token = getHubToken();
  if (!token) return "";
  let hash = 5381;
  for (let i = 0; i < token.length; i += 1) hash = ((hash * 33) ^ token.charCodeAt(i)) >>> 0;
  return BOOT_CACHE_PREFIX + hash.toString(36) + ":" + token.length;
}

export function clearBillsBootCache() {
  try {
    const s = sessionStorage;
    const drop = [];
    for (let i = 0; i < s.length; i += 1) {
      const key = s.key(i);
      if (key && key.indexOf(BOOT_CACHE_PREFIX) === 0) drop.push(key);
    }
    drop.forEach((key) => s.removeItem(key));
  } catch { /* no session storage */ }
}

function readBillsBootCache() {
  const key = bootCacheKey();
  if (!key) return null;
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || !entry.payload || !entry.payload.me) return null;
    const age = Date.now() - Number(entry.savedAt || 0);
    if (!(age >= 0 && age <= BOOT_CACHE_TTL_MS)) return null;
    return entry.payload;
  } catch { return null; }
}

function writeBillsBootCache(payload) {
  const key = bootCacheKey();
  if (!key || !payload) return;
  try { sessionStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), payload })); } catch { /* full or blocked */ }
}

export const db = {
  bills: [], vendors: [], prefs: {}, role: "chad", seq: SEED_NEXT_NUMBER, workflows: defaultWorkflows(),
  authStatus: "demo", // "demo" | "loading" | "authenticated" | "unauthenticated" | "denied" | "error"
  authMessage: "",
  liveUser: null,
  liveUsers: {},
  directory: null,
  onAuthChange: null,
  writes: 0, // changes sent this visit; a background refresh that started earlier is stale
  writing: 0,
  epoch: 0, // goes up whenever loaded data is dropped, so a late reply cannot bring it back
  onSaveError: null,
  init() {
    if (isLive()) {
      this.clear();
      const tok = getHubToken();
      this.authStatus = tok ? "loading" : "unauthenticated";
      this.authMessage = tok ? "" : "Your sign-in ended. Sign in again to open Bills.";
      const cached = tok ? readBillsBootCache() : null;
      if (cached) {
        this.applyBootstrap(cached);
        this.fromCache = true;
      }
      return;
    }
    this.authStatus = "demo";
    this.authMessage = "";
    this.liveUser = null;
    this.liveUsers = {};
    this.bills = load(K.bills, null) || seedBills(todayISO());
    this.vendors = load(K.vendors, null) || structuredClone(DEMO_VENDORS);
    this.prefs = Object.assign(structuredClone(DEMO_PREFS), load(K.prefs, {}));
    this.role = load(K.role, "chad");
    this.seq = load(K.seq, SEED_NEXT_NUMBER);
    // Older demo states have no saved workflows → defaults (today's GM → CFO flow).
    const zig = migrateDemoZig(this.bills, this.vendors);
    this.bills = zig.bills; this.vendors = zig.vendors;
    this.workflows = normalizeWorkflows(load(K.workflows, null));
    this.persist();
  },
  clear() {
    this.epoch += 1;
    this.bills = []; this.vendors = []; this.prefs = {}; this.liveUser = null; this.liveUsers = {};
    this.workflows = defaultWorkflows(); this.seq = SEED_NEXT_NUMBER;
  },
  // True when the reply means this person can't use Bills right now.
  refused(j) {
    const signedOut = j && (j.error === "unauthorized" || j.error === "session-expired");
    const denied = j && j.error === "no-bills-access";
    if (!signedOut && !denied) return false;
    this.clear();
    this.authStatus = denied ? "denied" : "unauthenticated";
    this.authMessage = j.message || (denied ? "Ask an admin to turn on Bills for your account." : "Your sign-in ended. Sign in again to continue.");
    return true;
  },
  persist() {
    if (isLive()) return; // Never write live private bills/vendors to browser localStorage.
    save(K.bills, this.bills); save(K.vendors, this.vendors); save(K.prefs, this.prefs); save(K.role, this.role); save(K.seq, this.seq); save(K.workflows, this.workflows);
  },
  reset() {
    if (isLive()) return;
    for (const k of Object.values(K)) { try { localStorage.removeItem(k); } catch {} }
    this.init();
  },
  nextId() { return "B-" + this.seq++; },
  get(id) { return this.bills.find(b => b.id === id); },
  upsert(bill) {
    const i = this.bills.findIndex(b => b.id === bill.id);
    if (i >= 0) this.bills[i] = bill; else this.bills.unshift(bill);
    this.persist();
    return this.sync("saveBill", { bill }).then(res => {
      if (res && res.ok && res.w9MarkedOnFile && bill.vendorName) {
        const v = this.vendors.find(x => x.entity === bill.entity && x.name.toLowerCase() === bill.vendorName.toLowerCase());
        if (v) v.w9OnFile = true;
      }
      if (isLive() && !(res && res.ok) && this.authStatus === "authenticated" && typeof this.onSaveError === "function") {
        this.onSaveError((res && (res.message || (res.errors || [])[0] || res.error)) || "Check your connection.");
      }
      return res;
    });
  },
  setRole(r) {
    if (isLive()) return;
    this.role = r; this.persist();
  },
  setWorkflow(entity, wf) { this.workflows[entity] = wf; this.persist(); return this.sync("saveWorkflow", { entity, workflow: wf }); },
  resetWorkflow(entity) { this.workflows[entity] = defaultWorkflows()[entity]; this.persist(); return this.sync("saveWorkflow", { entity, workflow: this.workflows[entity] }); },
  setPrefs(uid, p) { this.prefs[uid] = p; this.persist(); return this.sync("savePrefs", { userId: uid, prefs: p }); },
  addVendor(v) { this.vendors.push(v); this.persist(); return this.sync("addVendor", { vendor: v }); },
  vendorsFor(entity) { return this.vendors.filter(v => v.entity === entity); },
  vendorFor(bill) {
    if (!bill.vendorName) return null;
    const v = this.vendors.find(x => x.entity === bill.entity && x.name.toLowerCase() === bill.vendorName.toLowerCase());
    if (v) return v;
    return bill.newVendor ? { name: bill.vendorName, isNew: true, eligible1099: !!bill.newVendor1099, w9OnFile: false } : null;
  },
  saveBotHandoff(botId, delivery) { return this.sync("saveBotHandoff", { botId, delivery }); },
  saveBotWebhook(payload) { return this.sync("saveBotWebhook", payload); },
  async sync(action, payload) {
    const url = activeApiUrl();
    if (!url) return null;
    const token = getHubToken();
    if (!token) {
      this.authStatus = "unauthenticated";
      this.authMessage = "Your sign-in ended. Sign in again to continue.";
      this.liveUser = null;
      if (typeof this.onAuthChange === "function") this.onAuthChange();
      return { ok: false, error: "unauthorized" };
    }
    this.writes += 1;
    this.writing += 1;
    // A save changes the list, so the saved copy is dropped until the next load.
    clearBillsBootCache();
    try {
      const r = await fetch(url, {
        method: "POST",
        redirect: "follow",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action, token, ...(payload || {}) })
      });
      const j = await r.json();
      if (this.refused(j) && typeof this.onAuthChange === "function") this.onAuthChange();
      return j;
    } catch (e) { console.warn("Sync failed", e); return null; }
    finally { this.writing -= 1; }
  },
  // quiet: refresh in the background and keep showing what is already loaded.
  async pull(quiet) {
    const url = activeApiUrl();
    if (!url) return;
    const token = getHubToken();
    if (!token) {
      this.authStatus = "unauthenticated";
      this.authMessage = "Your sign-in ended. Sign in again to open Bills.";
      this.liveUser = null;
      return;
    }
    if (!quiet) { this.authStatus = "loading"; this.authMessage = ""; }
    const writes = this.writes, epoch = this.epoch;
    const stale = () => getHubToken() !== token || this.epoch !== epoch || (quiet && (this.writes !== writes || this.writing > 0));
    try {
      const r = await fetch(url, {
        method: "POST",
        redirect: "follow",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "bootstrap", token })
      });
      const j = await r.json();
      if (stale()) return;
      if (j && j.ok && j.me) {
        this.applyBootstrap(j);
        this.fromCache = false;
        writeBillsBootCache(j);
      } else if (j && (j.error === "unauthorized" || j.error === "session-expired" || j.error === "no-bills-access")) {
        // The sign-in ended or Bills was turned off: drop the saved copy and
        // show the refusal, even if the saved copy was painted first.
        clearBillsBootCache();
        this.fromCache = false;
        this.refused(j);
      } else if (!this.refused(j) && !quiet) {
        this.authStatus = "error";
        this.authMessage = (j && j.error) || "Could not load bills right now. Please try again.";
      }
    } catch (e) {
      console.warn("Load failed", e);
      if (quiet || stale()) return;
      this.authStatus = "error";
      this.authMessage = "Could not reach the Bills service. Check your connection and try again.";
    }
  },
  applyBootstrap(j) {
    this.authStatus = "authenticated";
    this.authMessage = "";
    this.liveUser = j.me;
    this.liveUsers = j.users || {};
    this.directory = j.directory || null;
    setLiveDirectory(j.directory || null);
    if (j.workflows) this.workflows = normalizeWorkflows(j.workflows);
    this.role = j.me.id;
    this.bills = Array.isArray(j.bills) ? j.bills : [];
    this.vendors = Array.isArray(j.vendors) ? j.vendors : [];
    this.prefs = j.prefs || {};
    // Bill numbers are shared by every company, so the script sends the next free one.
    let maxSeq = Math.max(SEED_NEXT_NUMBER, Number(j.nextBillNumber) || 0);
    for (const b of this.bills) {
      const m = /^B-(\d+)$/.exec(String(b.id || ""));
      if (m && +m[1] >= maxSeq) maxSeq = +m[1] + 1;
    }
    this.seq = maxSeq;
  }
};
