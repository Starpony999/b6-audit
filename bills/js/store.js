// Storage for the bills app. Demo mode keeps everything in this browser (localStorage "bills.*").
// Live mode (config API_URL set) mirrors changes to the private Apps Script backend.
import { API_URL } from "./config.js";
import { DEMO_VENDORS, DEMO_PREFS, seedBills, SEED_NEXT_NUMBER } from "./demo-data.js";
import { normalizeWorkflows, defaultWorkflows } from "./engine.js";

const K = { bills: "bills.data", vendors: "bills.vendors", prefs: "bills.prefs", role: "bills.role", seq: "bills.seq", workflows: "bills.workflows" };
export const isLive = () => !!API_URL;

function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
function save(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* storage full or blocked */ } }

export const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

export const db = {
  bills: [], vendors: [], prefs: {}, role: "chad", seq: SEED_NEXT_NUMBER, workflows: defaultWorkflows(),
  init() {
    this.bills = load(K.bills, null) || seedBills(todayISO());
    this.vendors = load(K.vendors, null) || structuredClone(DEMO_VENDORS);
    this.prefs = Object.assign(structuredClone(DEMO_PREFS), load(K.prefs, {}));
    this.role = load(K.role, "chad");
    this.seq = load(K.seq, SEED_NEXT_NUMBER);
    // Older demo states have no saved workflows → defaults (today's GM → CFO flow).
    this.workflows = normalizeWorkflows(load(K.workflows, null));
    this.persist();
  },
  persist() { save(K.bills, this.bills); save(K.vendors, this.vendors); save(K.prefs, this.prefs); save(K.role, this.role); save(K.seq, this.seq); save(K.workflows, this.workflows); },
  reset() { for (const k of Object.values(K)) { try { localStorage.removeItem(k); } catch {} } this.init(); },
  nextId() { return "B-" + this.seq++; },
  get(id) { return this.bills.find(b => b.id === id); },
  upsert(bill) { const i = this.bills.findIndex(b => b.id === bill.id); if (i >= 0) this.bills[i] = bill; else this.bills.unshift(bill); this.persist(); this.sync("saveBill", { bill }); },
  setRole(r) { this.role = r; this.persist(); },
  setWorkflow(entity, wf) { this.workflows[entity] = wf; this.persist(); this.sync("saveWorkflow", { entity, workflow: wf }); },
  resetWorkflow(entity) { this.workflows[entity] = defaultWorkflows()[entity]; this.persist(); this.sync("saveWorkflow", { entity, workflow: this.workflows[entity] }); },
  setPrefs(uid, p) { this.prefs[uid] = p; this.persist(); this.sync("savePrefs", { userId: uid, prefs: p }); },
  addVendor(v) { this.vendors.push(v); this.persist(); this.sync("addVendor", { vendor: v }); },
  vendorsFor(entity) { return this.vendors.filter(v => v.entity === entity); },
  vendorFor(bill) {
    if (!bill.vendorName) return null;
    const v = this.vendors.find(x => x.entity === bill.entity && x.name.toLowerCase() === bill.vendorName.toLowerCase());
    if (v) return v;
    return bill.newVendor ? { name: bill.vendorName, isNew: true, eligible1099: !!bill.newVendor1099, w9OnFile: false } : null;
  },
  async sync(action, payload) {
    if (!isLive()) return null;
    try {
      const r = await fetch(API_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action, ...payload }) });
      return await r.json();
    } catch (e) { console.warn("Sync failed", e); return null; }
  },
  async pull() {
    if (!isLive()) return;
    try {
      const r = await fetch(API_URL + "?action=bootstrap");
      const j = await r.json();
      if (j && j.ok) {
        if (Array.isArray(j.bills)) this.bills = j.bills;
        if (Array.isArray(j.vendors) && j.vendors.length) this.vendors = j.vendors;
        if (j.prefs) this.prefs = Object.assign(this.prefs, j.prefs);
        if (j.workflows) this.workflows = normalizeWorkflows(j.workflows);
        this.persist();
      }
    } catch (e) { console.warn("Load failed", e); }
  }
};
