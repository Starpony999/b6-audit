// Storage for the bills app. Demo mode keeps everything in this browser (localStorage "bills.*").
// Live mode (config SCRIPT_URL / API_URL set) reads the main B6 Hub session token ("b6audit.token")
// from localStorage and authenticates every call against the private Bills Apps Script backend.
import { SCRIPT_URL, API_URL, HUB_TOKEN_KEY } from "./config.js";
import { DEMO_VENDORS, DEMO_PREFS, seedBills, SEED_NEXT_NUMBER } from "./demo-data.js";
import { normalizeWorkflows, defaultWorkflows } from "./engine.js";

const K = { bills: "bills.data", vendors: "bills.vendors", prefs: "bills.prefs", role: "bills.role", seq: "bills.seq", workflows: "bills.workflows" };
export const activeApiUrl = () => String(SCRIPT_URL || API_URL || "").trim();
export const isLive = () => !!activeApiUrl();

export function getHubToken() {
  try { return String(localStorage.getItem(HUB_TOKEN_KEY) || "").trim(); } catch { return ""; }
}

function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
function save(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* storage full or blocked */ } }

export const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

export const db = {
  bills: [], vendors: [], prefs: {}, role: "chad", seq: SEED_NEXT_NUMBER, workflows: defaultWorkflows(),
  authStatus: "demo", // "demo" | "loading" | "authenticated" | "unauthenticated" | "error"
  authMessage: "",
  liveUser: null,
  liveUsers: {},
  onAuthChange: null,
  init() {
    if (isLive()) {
      this.bills = [];
      this.vendors = [];
      this.prefs = {};
      this.liveUser = null;
      this.liveUsers = {};
      this.workflows = defaultWorkflows();
      this.seq = SEED_NEXT_NUMBER;
      const tok = getHubToken();
      this.authStatus = tok ? "loading" : "unauthenticated";
      this.authMessage = tok ? "" : "Sign in through B6 Hub to access live bills and reimbursements.";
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
    this.workflows = normalizeWorkflows(load(K.workflows, null));
    this.persist();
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
  async sync(action, payload) {
    const url = activeApiUrl();
    if (!url) return null;
    const token = getHubToken();
    if (!token) {
      this.authStatus = "unauthenticated";
      this.authMessage = "Your B6 Hub session ended. Sign in again to continue.";
      this.liveUser = null;
      if (typeof this.onAuthChange === "function") this.onAuthChange();
      return { ok: false, error: "unauthorized" };
    }
    try {
      const r = await fetch(url, {
        method: "POST",
        redirect: "follow",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action, token, ...(payload || {}) })
      });
      const j = await r.json();
      if (j && !j.ok && (j.error === "unauthorized" || j.error === "session-expired")) {
        this.authStatus = "unauthenticated";
        this.authMessage = j.message || "Your B6 Hub session expired. Sign in again to continue.";
        this.liveUser = null;
        if (typeof this.onAuthChange === "function") this.onAuthChange();
      }
      return j;
    } catch (e) { console.warn("Sync failed", e); return null; }
  },
  async pull() {
    const url = activeApiUrl();
    if (!url) return;
    const token = getHubToken();
    if (!token) {
      this.authStatus = "unauthenticated";
      this.authMessage = "Sign in through B6 Hub to access live bills and reimbursements.";
      this.liveUser = null;
      return;
    }
    this.authStatus = "loading";
    this.authMessage = "";
    try {
      const r = await fetch(url, {
        method: "POST",
        redirect: "follow",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "bootstrap", token })
      });
      const j = await r.json();
      if (j && j.ok && j.me) {
        this.authStatus = "authenticated";
        this.authMessage = "";
        this.liveUser = j.me;
        this.liveUsers = j.users || {};
        this.role = j.me.id;
        this.bills = Array.isArray(j.bills) ? j.bills : [];
        this.vendors = Array.isArray(j.vendors) ? j.vendors : [];
        this.prefs = j.prefs || {};
        if (j.workflows) this.workflows = normalizeWorkflows(j.workflows);
        // Advance sequence past highest existing B-#### id
        let maxSeq = SEED_NEXT_NUMBER;
        for (const b of this.bills) {
          const m = /^B-(d+)$/.exec(String(b.id || ""));
          if (m && +m[1] >= maxSeq) maxSeq = +m[1] + 1;
        }
        this.seq = maxSeq;
      } else if (j && (j.error === "unauthorized" || j.error === "session-expired")) {
        this.authStatus = "unauthenticated";
        this.authMessage = j.message || "Your B6 Hub session expired. Sign in again to continue.";
        this.liveUser = null;
      } else {
        this.authStatus = "error";
        this.authMessage = (j && j.error) || "Could not load bills right now. Please try again.";
      }
    } catch (e) {
      console.warn("Load failed", e);
      this.authStatus = "error";
      this.authMessage = "Could not reach the Bills service. Check your connection and try again.";
    }
  }
};
