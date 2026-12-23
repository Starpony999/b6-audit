// B6 Bill Approval & Reimbursement – pure business rules (no DOM, no storage).
// Shared by the browser app (js/app.js) and the Node tests (tests/bills-*.test.js).

export const ENTITIES = {
  WPR: { id: "WPR", name: "Wentzville Pizza Ranch", legal: "B6 Ranch Prime, LLC", short: "Wentzville PR",
    classes: ["Restaurant", "Fun Zone"], classRequired: true, classLabel: "Restaurant or Fun Zone", cifn: true,
    gm: { default: ["josh"] } },
  CPR: { id: "CPR", name: "Cottleville Pizza Ranch", legal: "B6 Ranch Cottleville, LLC", short: "Cottleville PR",
    classes: [], classRequired: false, classLabel: "", cifn: true,
    gm: { default: ["sam"] } },
  // WZ, SPZ and ZFT are separate Bills companies for approval. All three go into the one Ziggi's QuickBooks company.
  WZ: { id: "WZ", name: "Ziggi's Wentzville", legal: "JACK of Diamonds Java, LLC", short: "WZ",
    classes: ["100 Wilmer Meadows (WZ)"], classRequired: false, classLabel: "Store / class", cifn: false, gm: { default: ["trey"] }, qbClass: "100 Wilmer Meadows (WZ)" },
  SPZ: { id: "SPZ", name: "Ziggi's St. Peters", legal: "JACK of Diamonds Java, LLC", short: "SPZ",
    classes: ["661 Salt Lick (SPZ)"], classRequired: false, classLabel: "Store / class", cifn: false, gm: { default: ["carter"] }, qbClass: "661 Salt Lick (SPZ)" },
  ZFT: { id: "ZFT", name: "Ziggi's Food Truck", legal: "JACK of Diamonds Java, LLC", short: "ZFT",
    classes: ["ZFT (Food Truck)"], classRequired: false, classLabel: "Store / class", cifn: false, gm: { default: ["trey", "carter"] }, qbClass: "ZFT (Food Truck)" },
  // Legacy combined Ziggi's company. Not offered for new bills; kept so an old ZIG bill that has not
  // been migrated yet still shows and routes the way it did.
  ZIG: { id: "ZIG", name: "Ziggi's Coffee", legal: "JACK of Diamonds Java, LLC", short: "Ziggi's",
    classes: ["100 Wilmer Meadows (WZ)", "661 Salt Lick (SPZ)", "ZFT (Food Truck)"], classRequired: true, classLabel: "Store / class", cifn: false,
    gm: { "100 Wilmer Meadows (WZ)": ["trey"], "661 Salt Lick (SPZ)": ["carter"], "ZFT (Food Truck)": ["trey", "carter"] }, legacy: true },
  B6: { id: "B6", name: "B6 Management Group", legal: "B6 Management Group, LLC", short: "B6 Management",
    classes: [], classRequired: false, classLabel: "", cifn: false, gm: null }
};
export const ENTITY_IDS = ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"];
export const ZIG_COMPANIES = ["WZ", "SPZ", "ZFT"];
// The QuickBooks company each Bills company posts to. WZ, SPZ and ZFT share Ziggi's Coffee.
export function quickBooksCompany(entity) {
  if (ZIG_COMPANIES.includes(entity) || entity === "ZIG") return "Ziggi's Coffee (JACK of Diamonds Java, LLC)";
  const e = ENTITIES[entity];
  return e ? e.name + " (" + e.legal + ")" : entity;
}
// Old "ZIG" in a saved company list means all three Ziggi's companies.
function expandZig(list) { return (list || []).flatMap(x => String(x).trim().toUpperCase() === "ZIG" ? ZIG_COMPANIES : [String(x).trim().toUpperCase()]); }

export const USERS = {
  chad:   { id: "chad", name: "Chad", label: "Chad (CFO)", role: "cfo", entities: ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"] },
  joel:   { id: "joel", name: "Joel", label: "Joel (CFO)", role: "cfo", entities: ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"] },
  josh:   { id: "josh", name: "Josh", label: "Josh (WPR GM)", role: "gm", entity: "WPR", entities: ["WPR"], classes: ["Restaurant", "Fun Zone"] },
  sam:    { id: "sam", name: "Sam", label: "Sam (CPR GM)", role: "gm", entity: "CPR", entities: ["CPR"], classes: [] },
  trey:   { id: "trey", name: "Trey", label: "Trey (Ziggi's WZ GM)", role: "gm", entity: "WZ", entities: ["WZ", "ZFT"], defaultClass: "100 Wilmer Meadows (WZ)", classes: ["100 Wilmer Meadows (WZ)", "ZFT (Food Truck)"] },
  carter: { id: "carter", name: "Carter", label: "Carter (Ziggi's SPZ GM)", role: "gm", entity: "SPZ", entities: ["SPZ", "ZFT"], defaultClass: "661 Salt Lick (SPZ)", classes: ["661 Salt Lick (SPZ)", "ZFT (Food Truck)"] },
  evan:   { id: "evan", name: "Evan", label: "Evan (Bookkeeper)", role: "bookkeeper", entities: ["WPR", "CPR", "WZ", "SPZ", "ZFT", "B6"] }
};
export const USER_IDS = Object.keys(USERS);
export const CFO_IDS = ["chad", "joel"];

// Full names used on reimbursements (the reimbursed person is the payee in QuickBooks).
export const USER_FULL_NAMES = {
  chad: "Chad Brenneman", joel: "Joel Brenneman", josh: "Josh Juengel", sam: "Sam Obernuefemann",
  trey: "Trey Sample", carter: "Carter Sample", evan: "Evan"
};
export function userFullName(id) { if (id && typeof id === "object") return USER_FULL_NAMES[id.id] || id.name || ""; return USER_FULL_NAMES[id] || (USERS[id] ? USERS[id].name : ""); }

// A person's displayed name without a built-in role tag such as "(CFO)", "(GM)", "(WPR GM)" or "(Bookkeeper)".
// "(bot)" is kept.
export function plainPersonName(text) {
  return String(text == null ? "" : text).replace(/\s*\((?:[A-Z0-9]{2,4}\s+)?(?:CFO|GM|Bookkeeper|DM|Admin)\)\s*$/i, "").trim();
}

// Short role note shown next to a person, e.g. "WPR GM" from "Josh (WPR GM)".
export function userRoleNote(id) {
  const u = id && typeof id === "object" ? id : USERS[id];
  if (!u) return "";
  const m = /\(([^)]+)\)/.exec(u.label || "");
  return m ? m[1] : u.label || u.role || "";
}

// ---------- reimbursement: who is being paid back ----------
export const REIMBURSE_OTHER = "__other__";
// Known team members for "Submitting for someone else?": the app users (role switcher list),
// plus owners who are reimbursed but don't sign in (Abbey / Chad Brenneman) at the Pizza Ranch stores.
export function reimbursementPeople(entity, signedInId) {
  const out = [];
  const push = (name, note, key) => { if (name && !out.some(p => norm(p.name) === norm(name))) out.push({ key, name, note }); };
  for (const id of USER_IDS) {
    if (id === signedInId) continue;
    push(userFullName(id), userRoleNote(id), id);
  }
  if (!entity || entity === "WPR" || entity === "CPR") for (const n of OWNER_PAYEES) push(n, "Owner", "owner:" + n);
  return out;
}
// Keep vendorName (payee) and employeeName in sync with the reimbursed person.
// sel: { forOther: bool, pick: userId | "owner:<name>" | REIMBURSE_OTHER, other: string }
export function reimbursementPerson(sel, signedInId, entity) {
  sel = sel || {};
  if (!sel.forOther) return userFullName(signedInId);
  if (sel.pick === REIMBURSE_OTHER) return String(sel.other || "").trim().replace(/\s+/g, " ");
  const p = reimbursementPeople(entity, null).find(x => x.key === sel.pick);
  return p ? p.name : "";
}

// Payees whose bills skip the GM step at the Pizza Ranch stores (owner reimbursements).
export const OWNER_PAYEES = ["Abbey Brenneman", "Chad Brenneman"];

export const SHORTCUT_IDS = ["cifn", "reimbursement", "repairs", "split", "receipt", "standard"];
export const SHORTCUTS = {
  cifn:          { id: "cifn", name: "CIFN / Fundraiser Payout", blurb: "Pay a school or group for a fundraiser night", entities: ["WPR", "CPR"], account: "504 - Advertising/Fundraisers" },
  reimbursement: { id: "reimbursement", name: "Employee / Manager Reimbursement", blurb: "Get paid back for something you bought", entities: ENTITY_IDS.concat(["ZIG"]), account: "" },
  repairs:       { id: "repairs", name: "Repairs, Maintenance & Contractors", blurb: "Service calls, repairs, outside contractors", entities: ENTITY_IDS.concat(["ZIG"]), account: "Repairs & Maintenance" },
  split:         { id: "split", name: "Multi-Store / Split Bill", blurb: "One bill shared across stores or classes", entities: ENTITY_IDS.concat(["ZIG"]), account: "" },
  receipt:       { id: "receipt", name: "Store Check / Card Receipt Log", blurb: "Already paid by store check or card", entities: ENTITY_IDS.concat(["ZIG"]), account: "" },
  standard:      { id: "standard", name: "Standard Vendor Invoice", blurb: "A regular bill from a vendor", entities: ENTITY_IDS.concat(["ZIG"]), account: "" }
};

export const REIMBURSEMENT_TYPES = {
  mileage:  { id: "mileage", name: "Mileage", account: "Mileage / Travel" },
  supplies: { id: "supplies", name: "Store Supplies", account: "Store Supplies" },
  giftcard: { id: "giftcard", name: "Working-Interview Gift Card", account: "510 - Business Gifts" },
  other:    { id: "other", name: "Other", account: "" }
};

export const STATUS = {
  draft: "Draft", pending_gm: "Pending GM", pending_cfo: "Pending CFO",
  ready_to_pay: "Ready to Pay", paid: "Paid", rejected: "Rejected", pending: "Pending approval"
};

export const PAYMENT_METHODS = ["Check", "Store Hand-Written Check", "Card"];
// Reimbursement pay-back methods ("How should they be paid back?").
export const REIMBURSEMENT_METHODS = ["Check", "Added to paycheck", "Already reimbursed from store cash"];

export const APP_URL = "https://app.b6management.com/";

// ---------- helpers ----------
const norm = s => String(s == null ? "" : s).trim().toLowerCase().replace(/\s+/g, " ");
export function round2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }
export function money(n) { const v = Number(n) || 0; return (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
export function isOwnerPayee(name) { return OWNER_PAYEES.some(p => norm(p) === norm(name)); }
function dayNum(d) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || "")); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : null; }

// ---------- company access ----------
// Which companies a person can submit for / filter by. An explicit entities list wins; otherwise a
// GM is limited to their own company and everyone else sees all four.
export function allowedEntities(user) {
  const u = typeof user === "string" ? USERS[user] : user;
  if (!u) return ENTITY_IDS.slice();
  let list = Array.isArray(u.entities) ? u.entities : typeof u.entities === "string" ? u.entities.split(",") : null;
  if (list) list = expandZig(list).filter(x => ENTITY_IDS.includes(x));
  if (!list || !list.length) list = u.role === "gm" && u.entity ? [u.entity] : ENTITY_IDS.slice();
  return ENTITY_IDS.filter(id => list.includes(id));
}
export function canSwitchEntities(user) { return allowedEntities(user).length > 1; }
export function canAccessEntity(user, entity) { return allowedEntities(user).includes(entity); }
// Keep an entity (form draft or list filter) inside what the user may see; "all" stays "all" for filters.
export function clampEntity(user, entity, fallbackAll) {
  const allowed = allowedEntities(user);
  if (entity === "all" && fallbackAll) return "all";
  if (allowed.includes(entity)) return entity;
  return allowed.length === 1 ? allowed[0] : (fallbackAll ? "all" : allowed[0]);
}
export function defaultClassFor(user, entity) {
  const u = typeof user === "string" ? USERS[user] : user;
  return u && u.entity === entity && u.defaultClass ? u.defaultClass : "";
}

export function daysBetween(a, b) { const x = dayNum(a), y = dayNum(b); return x == null || y == null ? null : Math.abs(x - y); }

// ---------- routing ----------
export function hasSplitLines(bill) {
  return Array.isArray(bill.splits) && bill.splits.filter(s => s && s.storeClass).length >= 2;
}

export function billClasses(bill) {
  if ((bill.shortcut === "split" || hasSplitLines(bill)) && Array.isArray(bill.splits) && bill.splits.length) {
    return [...new Set(bill.splits.map(s => s.storeClass).filter(Boolean))];
  }
  return bill.storeClass ? [bill.storeClass] : [];
}

// Old built-in "store_gm" routing, kept only so existing demo data and old bill snapshots still resolve
// to the people that setting pointed to. Saved live workflows are converted to those people on load.
function legacyStoreGm(entity, classes) {
  if (entity === "WPR") return ["josh"];
  if (entity === "CPR") return ["sam"];
  if (entity === "WZ") return ["trey"];
  if (entity === "SPZ") return ["carter"];
  if (entity === "ZFT") return ["trey", "carter"];
  if (entity === "ZIG") {
    const out = [];
    for (const c of classes || []) {
      if (c.includes("WZ")) out.push("trey");
      else if (c.includes("SPZ")) out.push("carter");
      else { out.push("trey"); out.push("carter"); }
    }
    return out.length ? uniq(out) : ["trey", "carter"];
  }
  return [];
}
export function gmApprovers(entity, classes) { return legacyStoreGm(entity, classes).map(a => canonId(a)); }
function legacyStoreGmAll(entity) {
  const old = entity === "WPR" ? ["josh"] : entity === "CPR" ? ["sam"] : entity === "ZIG" || entity === "ZFT" ? ["trey", "carter"] : entity === "WZ" ? ["trey"] : entity === "SPZ" ? ["carter"] : [];
  return old.map(a => canonId(a));
}

// Demo only: older saved demo data can still use the combined Ziggi's (ZIG) company.
// Move those bills and vendors to WZ, SPZ or ZFT the same way the backend moves live data.
const ZIG_DEMO_CLASS = { WZ: "100 Wilmer Meadows (WZ)", SPZ: "661 Salt Lick (SPZ)", ZFT: "ZFT (Food Truck)" };
export function zigCompanyForBill(b) {
  const classes = hasSplitLines(b) ? (b.splits || []).map(x => x && x.storeClass).filter(Boolean) : (b.storeClass ? [b.storeClass] : []);
  const found = [];
  for (const c of classes) {
    const k = c.includes("WZ") ? "WZ" : c.includes("SPZ") ? "SPZ" : c.includes("ZFT") ? "ZFT" : "";
    if (k && !found.includes(k)) found.push(k);
  }
  if (found.length === 1) return found[0];
  let best = found[0] || "WZ", bestAmt = -1;
  for (const sp of b.splits || []) {
    const c = String((sp && sp.storeClass) || "");
    const k = c.includes("WZ") ? "WZ" : c.includes("SPZ") ? "SPZ" : c.includes("ZFT") ? "ZFT" : "";
    const amt = Number(sp && sp.amount) || 0;
    if (k && amt > bestAmt) { best = k; bestAmt = amt; }
  }
  return best;
}
export function migrateDemoZig(bills, vendors) {
  for (const b of bills || []) {
    if (b.entity !== "ZIG") continue;
    b.entity = zigCompanyForBill(b);
    if (!b.storeClass && !(b.splits && b.splits.length)) b.storeClass = ZIG_DEMO_CLASS[b.entity];
  }
  const out = [];
  for (const v of vendors || []) {
    if (v.entity !== "ZIG") { out.push(v); continue; }
    for (const c of ZIG_COMPANIES) out.push(Object.assign({}, v, { id: v.id + "-" + c, entity: c }));
  }
  return { bills: bills || [], vendors: vendors ? out : vendors };
}

// ---------- live people ----------
// In the live app the backend sends the people who can use Bills (from the main app's user list).
// Approver ids are live Bills ids. Old built-in ids (chad, joel, ...) are mapped through aliases.
// The local demo has no main app, so it keeps the sample accounts above.
let LIVE = null;
export function setLiveDirectory(dir) {
  if (!dir || !dir.people) { LIVE = null; return; }
  const people = {};
  for (const p of dir.people) if (p && p.id) people[p.id] = p;
  LIVE = { people, aliases: dir.aliases || {}, legacy: dir.legacy || {}, 
    issues: dir.issues || [], bots: dir.bots || [], available: dir.available !== false, source: dir.source || "", stale: !!dir.stale, reason: dir.reason || "" };
}
export function liveDirectory() { return LIVE; }
export function isLiveDirectory() { return !!LIVE; }
export function canonId(id) {
  id = String(id == null ? "" : id);
  return LIVE && LIVE.aliases[id] ? LIVE.aliases[id] : id;
}
export function samePerson(a, b) { return canonId(a) === canonId(b); }
export function livePerson(id) { return LIVE ? LIVE.people[canonId(id)] || null : null; }
export function directoryPeople() {
  if (LIVE) return Object.values(LIVE.people);
  return USER_IDS.map(id => Object.assign({ active: true, hasBills: true, usable: true, bot: false }, USERS[id]));
}
export function personProblem(id) {
  if (id === STORE_GM) return "";
  if (!LIVE) return USERS[id] ? "" : "is not a current user";
  const p = livePerson(id);
  if (!p) return "could not be matched to a current user";
  if (p.active === false) return "is deactivated";
  if (p.hasBills === false) return "no longer has Bills access";
  return "";
}

// ---------- approval workflows (configurable per company) ----------
// Main-app Admins edit these in Setup → Approval workflows; everyone else (including CFOs) sees them read-only. Each company has an ordered
// list of steps. A bill copies ("snapshots") its company's steps when it is submitted, so editing a
// workflow later never changes bills that are already moving through approval.
export const STORE_GM = "store_gm"; // old saved setting; converted to the people it resolved to when live workflows load
export const ASSIGNED_STORE_GM = STORE_GM;

// Live defaults: the old CFO approvers if they still match current users, otherwise nobody (flagged for an Admin).
function defaultCfoApprovers() {
  const out = [];
  for (const old of ["chad", "joel"]) { const p = livePerson(old); if (p && p.active !== false && p.hasBills !== false && !out.includes(p.id)) out.push(p.id); }
  return out;
}

export function defaultWorkflows() {
  const gm = approvers => ({ id: "gm", name: "GM Approval", approvers, mode: "any", skipVendors: [], skipIfSubmitterIsApprover: true });
  const prGm = approvers => Object.assign(gm(approvers), { skipVendors: OWNER_PAYEES.slice() });
  // "CFO Approval" is only a step name. Its approvers are whoever an Admin picks, never a built-in CFO role.
  const cfo = () => ({ id: "cfo", name: "CFO Approval", approvers: LIVE ? defaultCfoApprovers() : ["chad", "joel"], mode: "any", skipVendors: [], skipIfSubmitterIsApprover: false });
  return {
    WPR: { steps: [prGm(LIVE ? legacyStoreGmAll("WPR") : ["josh"]), cfo()] },
    CPR: { steps: [prGm(LIVE ? legacyStoreGmAll("CPR") : ["sam"]), cfo()] },
    WZ: { steps: [gm(LIVE ? legacyStoreGmAll("WZ") : ["trey"]), cfo()] },
    SPZ: { steps: [gm(LIVE ? legacyStoreGmAll("SPZ") : ["carter"]), cfo()] },
    ZFT: { steps: [gm(LIVE ? legacyStoreGmAll("ZFT") : ["trey", "carter"]), cfo()] },
    ZIG: { steps: [gm(LIVE ? legacyStoreGmAll("ZIG") : [STORE_GM]), cfo()] },
    B6: { steps: [cfo()] }
  };
}

export function isAdmin(user) {
  const u = typeof user === "string" ? USERS[user] : user;
  return !!u && (u.role === "cfo" || u.admin === true);
}

// Only a main-app Admin may add, edit, reorder, remove, reset, or save approval workflow steps.
// The backend sends hubAdmin for the signed-in account; a CFO who is not an Admin has hubAdmin false.
// Local demo accounts have no main-app role, so the demo keeps its old rule.
export function canEditWorkflows(user, live = true) {
  const u = typeof user === "string" ? USERS[user] : user;
  if (!u) return false;
  if (typeof u.hubAdmin === "boolean") return u.hubAdmin;
  return !live && isAdmin(u);
}

const uniq = arr => [...new Set(arr)];
let stepSeq = 0;
export function newStepId() { return "step_" + Date.now().toString(36) + "_" + (++stepSeq).toString(36); }

// Tidy one stored/edited step into the canonical shape.
export function normalizeStep(s, i) {
  s = s || {};
  const id = String(s.id || s.key || ("step" + (i + 1)));
  const name = String(s.name != null ? s.name : s.label != null ? s.label : "").trim();
  const approvers = uniq((Array.isArray(s.approvers) ? s.approvers : String(s.approvers || "").split(",")).map(a => String(a).trim()).filter(Boolean));
  const skipVendors = uniq((Array.isArray(s.skipVendors) ? s.skipVendors : String(s.skipVendors || "").split(",")).map(v => String(v).trim()).filter(Boolean));
  return {
    id, name, approvers,
    mode: s.mode === "all" ? "all" : "any",
    skipVendors,
    skipIfSubmitterIsApprover: s.skipIfSubmitterIsApprover === undefined || s.skipIfSubmitterIsApprover === null ? false : !!s.skipIfSubmitterIsApprover
  };
}
export function normalizeWorkflow(wf) {
  const steps = Array.isArray(wf) ? wf : wf && Array.isArray(wf.steps) ? wf.steps : [];
  return { steps: steps.map(normalizeStep) };
}

// Merge saved workflows over the defaults. Missing / unreadable companies fall back to the default,
// so demo states saved before workflows existed keep working exactly as before.
export function normalizeWorkflows(saved) {
  const out = defaultWorkflows();
  if (!saved || typeof saved !== "object") return out;
  for (const id of ENTITY_IDS) {
    // An old combined Ziggi's workflow is the starting copy for any of WZ, SPZ, ZFT without its own.
    const src = saved[id] || (ZIG_COMPANIES.includes(id) ? saved.ZIG : null);
    if (!src) continue;
    const wf = normalizeWorkflow(src);
    if (LIVE) wf.steps = wf.steps.map(st => Object.assign({}, st, { approvers: uniq(st.approvers.flatMap(a => a === STORE_GM ? legacyStoreGmAll(id) : [canonId(a)])) }));
    if (validateWorkflow(wf).ok) out[id] = wf;
  }
  return out;
}

export function validateWorkflow(wf) {
  const errors = [];
  const steps = wf && Array.isArray(wf.steps) ? wf.steps : [];
  if (!steps.length) errors.push("A workflow needs at least one approval step.");
  steps.forEach((s, i) => {
    const n = i + 1;
    if (!String((s && s.name) || "").trim()) errors.push("Step " + n + " needs a name.");
    if (!s || !Array.isArray(s.approvers) || !s.approvers.filter(Boolean).length) errors.push("Step " + n + (s && s.name ? " (" + s.name.trim() + ")" : "") + " needs at least one approver.");
    (s && s.approvers || []).forEach(a => { if (a !== STORE_GM && !(LIVE ? livePerson(a) : USERS[a])) errors.push("Step " + n + " has an unknown approver."); });
  });
  const ids = steps.map(s => s && s.id).filter(Boolean);
  if (new Set(ids).size !== ids.length) errors.push("Each step needs its own id.");
  return { ok: errors.length === 0, errors };
}

export function workflowFor(entity, workflows) {
  const w = workflows && workflows[entity];
  const wf = w ? normalizeWorkflow(w) : null;
  return wf && wf.steps.length ? wf : defaultWorkflows()[entity] || defaultWorkflows().B6;
}

// People who can be picked as approvers for a company (anyone with access to it).
export function approverChoices(entity) {
  if (LIVE) return Object.values(LIVE.people).filter(p => p.active !== false && p.hasBills !== false && (p.entities || []).includes(entity))
    .sort((a, b) => String(a.name).localeCompare(String(b.name))).map(p => p.id);
  return USER_IDS.filter(id => allowedEntities(id).includes(entity));
}
export function approverName(a) {
  if (a === STORE_GM) return "GM of this store";
  const p = livePerson(a);
  if (p) return plainPersonName(p.name) + (p.bot ? " (bot)" : "");
  return USERS[a] ? USERS[a].name : plainPersonName(a);
}
export function approverLabel(a) {
  if (a === STORE_GM) return "GM of this store (older setting)";
  const p = livePerson(a);
  if (p) return plainPersonName(p.name) + (p.bot ? " (bot)" : "");
  return USERS[a] ? plainPersonName(USERS[a].label) || USERS[a].name : String(a);
}

// "GM" for "GM Approval", "District Manager" for "District Manager".
export function shortStepName(name) { return String(name || "Approval").replace(/\s+Approval$/i, "").trim() || "Approval"; }

export function isPending(bill) {
  return !!bill && (bill.status === "pending" || bill.status === "pending_gm" || bill.status === "pending_cfo");
}
function statusForStepId(id) { return id === "gm" ? "pending_gm" : id === "cfo" ? "pending_cfo" : "pending"; }

// Turn a company's workflow into the concrete steps for one bill (resolve Store GM, apply skip rules).
export function buildRouteFromWorkflow(bill, wf) {
  wf = normalizeWorkflow(wf);
  const last = wf.steps.length - 1;
  const kept = [], skipped = [];
  wf.steps.forEach((s, i) => {
    const approvers = uniq(s.approvers.flatMap(a => a === STORE_GM ? gmApprovers(bill.entity, billClasses(bill)) : [canonId(a)]));
    const step = { id: s.id, key: s.id, name: s.name, label: s.name, approvers, mode: s.mode, final: i === last };
    if (i !== last && bill.vendorName && s.skipVendors.some(v => norm(v) === norm(bill.vendorName))) {
      skipped.push({ step, why: "Payee is " + bill.vendorName + " – " + s.name + " skipped" });
      return;
    }
    if (i !== last && s.skipIfSubmitterIsApprover && bill.submittedBy && approvers.length && approvers.every(a => samePerson(a, bill.submittedBy))) {
      skipped.push({ step, why: "Submitter is the approver – " + s.name + " skipped" });
      return;
    }
    kept.push(step);
  });
  if (!kept.length) {
    // Every step was skipped: the last step still decides (final approval is never skipped away).
    const s = wf.steps[last];
    const approvers = uniq(s.approvers.flatMap(a => a === STORE_GM ? gmApprovers(bill.entity, billClasses(bill)) : [canonId(a)]));
    kept.push({ id: s.id, key: s.id, name: s.name, label: s.name, approvers, mode: s.mode, final: true });
    const k = skipped.findIndex(x => x.step.id === s.id); if (k >= 0) skipped.splice(k, 1);
  }
  kept.forEach((s, i) => { s.final = i === kept.length - 1; });
  return { steps: kept, skipped };
}

// The stored snapshot, upgraded from the older {key,label} shape when needed.
export function billRoute(bill) {
  if (bill.route && bill.route.length) {
    const n = bill.route.length;
    return bill.route.map((s, i) => ({
      id: s.id || s.key || ("step" + (i + 1)), key: s.key || s.id || ("step" + (i + 1)),
      name: s.name || s.label || "Approval", label: s.label || s.name || "Approval",
      approvers: uniq((s.approvers || []).flatMap(a => a === STORE_GM ? gmApprovers(bill.entity, billClasses(bill)) : [canonId(a)])), mode: s.mode === "all" ? "all" : "any",
      final: s.final !== undefined ? !!s.final : i === n - 1
    }));
  }
  return buildRouteFromWorkflow(bill, defaultWorkflows()[bill.entity]).steps;
}

// Steps a NEW submission would take (kept name for compatibility; workflows optional → defaults).
export function buildRoute(bill, workflows) {
  return buildRouteFromWorkflow(bill, workflowFor(bill.entity, workflows)).steps;
}

export function routeSummary(bill, workflows) {
  return buildRoute(bill, workflows).map(s => shortStepName(s.name) + ": " + s.approvers.map(approverName).join(s.mode === "all" ? " and " : " or ")).join("  →  ");
}

// Preview path for a workflow itself (editor), optionally for a sample Ziggi's class.
export function workflowPreview(wf, entity, storeClass) {
  const steps = ["Submit"];
  for (const s of normalizeWorkflow(wf).steps) {
    const names = uniq(s.approvers.flatMap(a => a === STORE_GM ? gmApprovers(entity, storeClass ? [storeClass] : []) : [a])).map(approverName);
    steps.push(shortStepName(s.name) + (names.length ? " (" + names.join(s.mode === "all" ? " + " : " / ") + ")" : ""));
  }
  steps.push("Ready to Pay");
  return steps;
}

export function currentStep(bill) {
  if (!isPending(bill)) return null;
  const route = billRoute(bill);
  return route[bill.stepIndex || 0] || null;
}

function isFinalStep(bill, step, route) {
  const r = route || billRoute(bill);
  const i = r.indexOf(step) >= 0 ? r.indexOf(step) : (bill.stepIndex || 0);
  return i === r.length - 1;
}

// Approvals already recorded on the current step (mode "all").
export function stepApprovals(bill) {
  const list = (Array.isArray(bill.stepApprovals) ? bill.stepApprovals : []).map(a => canonId(a));
  const step = currentStep(bill);
  return step ? list.filter(a => step.approvers.includes(a)) : [];
}

// Approvers who still need to act on the current step (respects the final-step no-self-approval rule).
export function waitingOn(bill) {
  const step = currentStep(bill);
  if (!step) return [];
  let list = step.approvers.slice();
  const final = isFinalStep(bill, step);
  const submitter = canonId(bill.submittedBy);
  if (final && bill.submittedBy && list.includes(submitter) && list.some(a => a !== submitter)) list = list.filter(a => a !== submitter);
  if (step.mode === "all") { const done = stepApprovals(bill); list = list.filter(a => !done.includes(a)); }
  return list;
}

// "1 of 2 approved — waiting on Joel" for mode "all"; otherwise "".
export function stepProgressText(bill) {
  const step = currentStep(bill);
  if (!step || step.mode !== "all") return "";
  const final = isFinalStep(bill, step);
  let required = step.approvers.slice();
  if (final && bill.submittedBy && required.includes(bill.submittedBy) && required.some(a => a !== bill.submittedBy)) required = required.filter(a => a !== bill.submittedBy);
  const done = stepApprovals(bill).filter(a => required.includes(a));
  const waiting = required.filter(a => !done.includes(a));
  if (!done.length) return "0 of " + required.length + " approved — waiting on " + joinNames(waiting, "and");
  return done.length + " of " + required.length + " approved — waiting on " + joinNames(waiting, "and");
}
function joinNames(ids, word) {
  const n = ids.map(approverName);
  return n.length <= 1 ? (n[0] || "") : n.slice(0, -1).join(", ") + " " + word + " " + n[n.length - 1];
}

export function statusLabel(bill) {
  const step = currentStep(bill);
  if (step) return "Pending " + shortStepName(step.name);
  return STATUS[bill.status] || bill.status;
}
export function statusClass(bill) { return isPending(bill) ? "pending" : bill.status; }

export function canApprove(bill, userId) {
  const step = currentStep(bill);
  userId = canonId(userId);
  if (!step || !step.approvers.includes(userId)) return false;
  // Nobody gives final approval to their own bill when someone else on that step can do it.
  if (isFinalStep(bill, step) && samePerson(bill.submittedBy, userId) && step.approvers.some(a => a !== userId)) return false;
  if (step.mode === "all" && stepApprovals(bill).includes(userId)) return false;
  return true;
}

// Who records payment: the people picked on the bill's final approval step, plus a main-app Admin.
// Bots don't record payments. The local demo keeps its sample rule.
export function canMarkPaid(bill, userId, user) {
  if (!bill || bill.status !== "ready_to_pay") return false;
  if (!LIVE) return CFO_IDS.includes(userId);
  return isFinalApproverOrAdmin(bill, userId, user);
}
function isFinalApproverOrAdmin(bill, userId, user) {
  if (user && user.hubAdmin === true) return true;
  const p = livePerson(userId);
  if (p && p.bot) return false;
  const route = billRoute(bill);
  const last = route[route.length - 1];
  return !!last && last.approvers.includes(canonId(userId));
}
// Who sees the Ready to pay list: a main-app Admin, or anyone picked on the final step of any company's workflow.
export function canSeeReadyToPay(user, workflows) {
  if (!LIVE) return CFO_IDS.includes(typeof user === "string" ? user : user && user.id);
  if (!user) return false;
  if (user.hubAdmin === true) return true;
  const me = canonId(user.id);
  const p = livePerson(me);
  if (p && p.bot) return false;
  return ENTITY_IDS.some(e => { const steps = workflowFor(e, workflows).steps; const last = steps[steps.length - 1]; return !!last && last.approvers.map(canonId).includes(me); });
}

function stamp(actor, action, comment, at) { return { at: at || new Date().toISOString(), actor, action, comment: comment || "" }; }

export function submitBill(bill, userId, at, workflows) {
  const b = structuredClone(bill);
  b.submittedBy = userId || b.submittedBy;
  const built = buildRouteFromWorkflow(b, workflowFor(b.entity, workflows));
  b.route = built.steps;
  b.workflowSnapshot = true;
  b.stepIndex = 0;
  b.stepApprovals = [];
  b.submittedAt = at || new Date().toISOString();
  b.status = statusForStepId(b.route[0].id);
  b.audit = (b.audit || []).concat([stamp(b.submittedBy, "Submitted", "", b.submittedAt)]);
  for (const s of built.skipped) b.audit.push(stamp("system", s.why, "", b.submittedAt));
  return b;
}

export function approveBill(bill, userId, comment, at) {
  if (!canApprove(bill, userId)) throw new Error(currentStep(bill) && stepApprovals(bill).includes(userId) ? "You already approved this step." : "You can't approve this bill right now.");
  const b = structuredClone(bill);
  if (!b.route || !b.route.length) b.route = billRoute(b);
  const route = billRoute(b);
  const idx = b.stepIndex || 0;
  const step = route[idx];
  const when = at || new Date().toISOString();
  b.audit = (b.audit || []).concat([stamp(userId, step.name + " – Approved", comment, when)]);
  let advance = true;
  if (step.mode === "all") {
    const done = uniq(stepApprovals(b).concat([userId]));
    const stillWaiting = waitingOn(Object.assign({}, b, { stepApprovals: done }));
    if (stillWaiting.length) {
      advance = false;
      b.stepApprovals = done;
      b.audit.push(stamp("system", step.name + " – " + done.length + " of " + (done.length + stillWaiting.length) + " approved, waiting on " + joinNames(stillWaiting, "and"), "", when));
    }
  }
  if (!advance) return b;
  b.stepApprovals = [];
  if (idx + 1 < route.length) {
    b.stepIndex = idx + 1;
    b.status = statusForStepId(route[idx + 1].id);
  } else {
    b.finalApprovedAt = when;
    if (b.alreadyPaid) {
      b.status = "paid";
      b.audit.push(stamp("system", "Already paid at submission – skipped Ready to Pay", "", when));
    } else {
      b.status = "ready_to_pay";
    }
  }
  return b;
}

export function rejectBill(bill, userId, comment, at) {
  if (!canApprove(bill, userId)) throw new Error(currentStep(bill) && stepApprovals(bill).includes(userId) ? "You already approved this step." : "You can't reject this bill right now.");
  if (!String(comment || "").trim()) throw new Error("Please add a short reason so the submitter knows what to fix.");
  const b = structuredClone(bill);
  const step = currentStep(b);
  b.status = "rejected";
  b.audit = (b.audit || []).concat([stamp(userId, step.name + " – Rejected", comment, at)]);
  return b;
}

export function markPaid(bill, userId, details, at) {
  if (!canMarkPaid(bill, userId, arguments[4])) throw new Error(LIVE ? "Only the people on the final approval step, or an Admin, can mark a Ready to Pay bill as paid." : "Only Chad or Joel can mark a Ready to Pay bill as paid.");
  const d = details || {};
  const errs = [];
  if (!PAYMENT_METHODS.includes(d.method)) errs.push("Choose how it was paid.");
  if (!d.account) errs.push("Choose which account or card paid it.");
  if (!d.date) errs.push("Enter the payment date.");
  if (!String(d.ref || "").trim()) errs.push("Enter the check number or confirmation.");
  if (errs.length) { const e = new Error(errs.join(" ")); e.errors = errs; throw e; }
  const b = structuredClone(bill);
  b.status = "paid";
  b.payment = { method: d.method, account: d.account, date: d.date, ref: String(d.ref).trim(), photo: d.photo || null };
  b.audit = (b.audit || []).concat([stamp(userId, "Marked Paid – " + d.method + " " + String(d.ref).trim(), "", at)]);
  return b;
}

export function nextApprovers(bill) {
  return waitingOn(bill);
}

// Who is left to act, as display names, joined with "or" (any) or "and" (all).
export function waitingNames(bill) {
  const step = currentStep(bill);
  if (!step) return "";
  return joinNames(waitingOn(bill), step.mode === "all" ? "and" : "or");
}

// ---------- W-9 ----------
const SUFFIXES = new Set(["llc", "inc", "incorporated", "corp", "corporation", "co", "company", "ltd", "limited", "lp", "llp", "pllc", "pc"]);
export function normalizeName(s) {
  let t = String(s == null ? "" : s).toLowerCase();
  t = t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  t = t.replace(/&/g, " and ");
  t = t.replace(/[.'\u2019\u0060]/g, "");
  t = t.replace(/[^a-z0-9]+/g, " ").trim();
  let words = t.split(" ").filter(Boolean);
  if (words[0] === "the") words = words.slice(1);
  while (words.length > 1 && SUFFIXES.has(words[words.length - 1])) words = words.slice(0, -1);
  return words.join(" ");
}

export function w9NameMatch(vendorName, line1, line2) {
  const v = normalizeName(vendorName);
  const raw = [line1, line2].map(n => String(n || "").trim());
  const names = raw.map(normalizeName).filter(Boolean);
  if (!v) return { status: "empty", message: "Enter the vendor or payee name." };
  if (!names.length) return { status: "empty", message: "Type the name exactly as it appears on the W-9 (Line 1 or Line 2)." };
  if (names.includes(v)) {
    const exact = raw.some(n => n === String(vendorName || "").trim());
    return { status: "match", exact, message: exact ? "Name matches the W-9." : "Name matches the W-9 (only small differences like punctuation or LLC)." };
  }
  const suggestion = raw[1] || raw[0];
  return { status: "mismatch", suggestion, message: "The name entered doesn't match the W-9. The W-9 says \u201c" + suggestion + "\u201d." };
}

export const W9_ITEMS = [
  { key: "line1", label: "Line 1 legal name is filled in" },
  { key: "classification", label: "Federal tax classification box is checked" },
  { key: "address", label: "Mailing address is complete" },
  { key: "tin", label: "Tax ID (EIN or SSN) is entered" },
  { key: "signed", label: "Signed and dated" }
];

export function w9Completeness(checks) {
  const c = checks || {};
  const missing = W9_ITEMS.filter(i => !c[i.key]);
  return {
    complete: missing.length === 0,
    missing: missing.map(i => i.key),
    message: missing.length ? "The W-9 isn't complete yet. Please check: " + missing.map(i => i.label.toLowerCase()).join("; ") + "." : "All 5 W-9 items confirmed."
  };
}

export function w9Required(bill, vendor) {
  if (bill.w9 && bill.w9.file) return true;
  if (vendor && vendor.w9OnFile) return false;
  if (bill.shortcut === "cifn") return true;
  if (bill.shortcut === "repairs" && (!vendor || vendor.isNew || vendor.eligible1099)) return true;
  if (vendor && vendor.isNew && vendor.eligible1099) return true;
  return false;
}

export function checkW9(bill, vendor) {
  const errors = [];
  const required = w9Required(bill, vendor);
  const present = !!(bill.w9 && bill.w9.file);
  if (required && !present && !(vendor && vendor.w9OnFile)) errors.push("Attach the W-9 for this payee (or pick a vendor marked \u201cW-9 on file\u201d).");
  let nameMatch = null, completeness = null;
  if (present) {
    nameMatch = w9NameMatch(bill.vendorName, bill.w9.line1, bill.w9.line2);
    if (nameMatch.status !== "match") errors.push(nameMatch.message);
    completeness = w9Completeness(bill.w9.checks);
    if (!completeness.complete) errors.push(completeness.message);
  }
  return { required, present, ok: errors.length === 0, errors, nameMatch, completeness };
}

// ---------- duplicates ----------
const billDate = b => b.invoiceDate || b.eventDate || b.serviceDate;
export function findDuplicates(bill, existing) {
  const hits = [];
  for (const o of existing || []) {
    if (o.id === bill.id || o.status === "rejected" || o.status === "draft") continue;
    if (o.entity !== bill.entity) continue;
    if (!bill.vendorName || normalizeName(o.vendorName) !== normalizeName(bill.vendorName)) continue;
    const inv = norm(bill.invoiceNumber), oinv = norm(o.invoiceNumber);
    if (inv && oinv && inv !== "n/a" && inv === oinv) { hits.push({ bill: o, reason: "invoice", message: "Same vendor and invoice # " + o.invoiceNumber + " as " + o.id + " (" + STATUS[o.status] + ")." }); continue; }
    const amt = round2(bill.amount), oamt = round2(o.amount);
    if (amt > 0 && amt === oamt) {
      const dd = daysBetween(billDate(bill), billDate(o));
      if (dd != null && dd <= 7) hits.push({ bill: o, reason: "amount", message: "Same vendor and amount " + money(amt) + " within " + dd + " day" + (dd === 1 ? "" : "s") + " of " + o.id + " (" + STATUS[o.status] + ")." });
    }
  }
  return hits;
}

// ---------- splits ----------
export function validateSplits(splits, total, mode) {
  const errors = [];
  const rows = splits || [];
  const t = round2(total);
  if (rows.length < 2) errors.push("Add at least two stores or classes to split this bill.");
  if (rows.some(r => !r.storeClass)) errors.push("Pick a store or class on every split line.");
  const cls = rows.map(r => r.storeClass).filter(Boolean);
  if (new Set(cls).size !== cls.length) errors.push("Each store or class can only appear once.");
  if (!(t > 0)) errors.push("Enter the bill amount first.");
  let amounts = [];
  if (mode === "percent") {
    const pcts = rows.map(r => Number(r.value) || 0);
    if (pcts.some(p => p <= 0)) errors.push("Every split line needs a percent above 0.");
    const sum = round2(pcts.reduce((a, b) => a + b, 0));
    if (Math.abs(sum - 100) > 0.001) errors.push("Percents add up to " + sum + "%, but they must add up to 100%.");
    amounts = pcts.map(p => round2(t * p / 100));
    if (amounts.length && Math.abs(sum - 100) <= 0.001) {
      const diff = round2(t - amounts.reduce((a, b) => a + b, 0));
      amounts[amounts.length - 1] = round2(amounts[amounts.length - 1] + diff);
    }
  } else {
    amounts = rows.map(r => round2(Number(r.value) || 0));
    if (amounts.some(a => a <= 0)) errors.push("Every split line needs an amount above $0.");
    const sum = round2(amounts.reduce((a, b) => a + b, 0));
    if (t > 0 && Math.abs(sum - t) > 0.001) errors.push("Split amounts add up to " + money(sum) + ", but the bill is " + money(t) + ".");
  }
  return { ok: errors.length === 0, errors, amounts: amounts.map((a, i) => ({ storeClass: rows[i] && rows[i].storeClass, amount: a })) };
}

// ---------- one-tap split presets ----------
// The two classes a one-tap preset splits between, per company.
export const SPLIT_PAIRS = {
  ZIG: ["100 Wilmer Meadows (WZ)", "661 Salt Lick (SPZ)"],
  WPR: ["Restaurant", "Fun Zone"],
  CPR: ["Restaurant", "Fun Zone"],
};
export const SPLIT_PRESETS = [50, 70, 80];
export function splitPair(entity) { return SPLIT_PAIRS[entity] ? SPLIT_PAIRS[entity].slice() : null; }
export function classChoices(entity) {
  const e = ENTITIES[entity];
  if (!e) return [];
  if (e.classes.length) return e.classes.slice();
  return SPLIT_PAIRS[entity] ? SPLIT_PAIRS[entity].slice() : ["Main", "Other"];
}
export function shortClass(c) {
  if (c === "100 Wilmer Meadows (WZ)") return "WZ";
  if (c === "661 Salt Lick (SPZ)") return "SPZ";
  if (c === "ZFT (Food Truck)") return "Food Truck";
  return c || "";
}
// Where the preset bar appears. Pizza Ranch: standard / repairs / receipt / split / reimbursement
// (CIFN stays single-class unless its "Split" toggle is on). Ziggi's: anywhere a store/class is picked.
export function presetSplitAvailable(entity, shortcut, cifnSplitOn) {
  if (!SPLIT_PAIRS[entity]) return false;
  if (entity === "ZIG") return true;
  if (shortcut === "cifn") return !!cifnSplitOn;
  return ["standard", "repairs", "receipt", "split", "reimbursement"].includes(shortcut);
}

// Exact cent math: line A is rounded to the nearest cent, line B takes whatever is left, so the two
// lines ALWAYS add up to the bill total exactly (e.g. $100.01 at 50/50 -> $50.01 / $50.00).
export function applySplitPreset(amount, classA, classB, pctA) {
  const totalCents = Math.round(round2(Number(String(amount == null ? "" : amount).replace(/[^0-9.\-]/g, "")) || 0) * 100);
  let p = Number(pctA);
  if (!Number.isFinite(p)) p = 0;
  p = Math.min(100, Math.max(0, p));
  const aCents = Math.round(totalCents * p / 100);
  const bCents = totalCents - aCents;
  const pctB = round2(100 - p);
  return [
    { storeClass: classA, value: round2(p), pct: round2(p), amount: aCents / 100 },
    { storeClass: classB, value: pctB, pct: pctB, amount: bCents / 100 }
  ];
}

// Recompute a preset split's dollars for the current amount (used when the Amount changes).
export function recalcPresetSplit(bill) {
  const sp = bill && bill.splitPreset;
  const pair = sp && splitPair(bill.entity);
  if (!pair) return bill.splits || [];
  const [a, b] = sp.swapped ? [pair[1], pair[0]] : pair;
  return applySplitPreset(bill.amount, a, b, sp.pctA);
}

const pctText = p => String(round2(p)).replace(/\.0+$/, "");
function linePct(bill, s) {
  const t = round2(bill.amount);
  if (s.pct != null) return round2(s.pct);
  if (bill.splitMode === "percent" && s.value !== "" && s.value != null) return round2(Number(s.value));
  return t > 0 ? round2((Number(s.amount) || 0) * 100 / t) : null;
}
export function splitPctLabel(bill) {
  const rows = (bill.splits || []).filter(s => s && s.storeClass);
  if (rows.length < 2) return "";
  return rows.map(s => { const p = linePct(bill, s); return (p == null ? "" : pctText(p) + "% ") + shortClass(s.storeClass); }).join(" / ");
}
// "Restaurant 70% ($70.00) / Fun Zone 30% ($30.00)"
export function splitSummary(bill) {
  const rows = (bill.splits || []).filter(s => s && s.storeClass);
  return rows.map(s => { const p = linePct(bill, s); return s.storeClass + (p == null ? "" : " " + pctText(p) + "%") + " (" + money(s.amount) + ")"; }).join(" / ");
}

// ---------- entry validation ----------
export function validateBill(bill, ctx) {
  ctx = ctx || {};
  const errors = [];
  const e = ENTITIES[bill.entity];
  if (!e) errors.push("Choose a company.");
  const sc = SHORTCUTS[bill.shortcut];
  if (!sc) errors.push("Choose what kind of bill this is.");
  else if (e && !sc.entities.includes(bill.entity)) errors.push(sc.name + " is only for the Pizza Ranch stores.");

  if (bill.shortcut === "reimbursement") {
    if (!String(bill.employeeName || "").trim()) errors.push(String(bill.vendorName || "").trim() ? "Enter the employee's name." : "Choose who is being reimbursed.");
    if (!bill.reimbursementType) errors.push("Choose the reimbursement type.");
    if (!String(bill.memo || "").trim()) errors.push("Enter the business purpose.");
    if (!bill.reimbursementMethod) errors.push("Choose how the employee should be paid back.");
  }
  if (bill.shortcut !== "reimbursement" && !String(bill.vendorName || "").trim()) errors.push("Choose or add the vendor or payee.");

  const splitBill = bill.shortcut === "split" || hasSplitLines(bill);
  if (e && e.classRequired && !splitBill) {
    if (!bill.storeClass) errors.push(bill.entity === "ZIG" ? "Choose the Ziggi's store / class." : "Choose Restaurant or Fun Zone.");
    else if (!e.classes.includes(bill.storeClass)) errors.push("That store / class isn't one of the choices for " + e.name + ".");
  }
  if (splitBill && e) {
    const choices = classChoices(bill.entity);
    for (const s of bill.splits || []) if (s.storeClass && !choices.includes(s.storeClass)) errors.push("Split line \u201c" + s.storeClass + "\u201d isn't a class for " + e.name + ".");
    errors.push(...validateSplits(bill.splits, bill.amount, bill.splitMode).errors);
    const t = round2(bill.amount);
    const sum = round2((bill.splits || []).reduce((a, s) => a + (Number(s.amount) || 0), 0));
    if (t > 0 && (bill.splits || []).length && (bill.splits || []).every(s => s.amount != null) && Math.abs(sum - t) > 0.001) errors.push("The split lines add up to " + money(sum) + ", but the bill is " + money(t) + ". Re-apply the split.");
  }
  if (bill.splitPreset && !splitBill) errors.push("Finish the split or pick a single store / class.");

  if (!(Number(bill.amount) > 0)) errors.push("Enter the amount.");
  if (!bill.invoiceDate) errors.push(bill.shortcut === "receipt" ? "Enter the receipt date." : "Enter the invoice date.");
  if (bill.shortcut === "cifn" && !bill.eventDate) errors.push("Enter the fundraiser event date.");
  if (bill.shortcut === "repairs" && !bill.serviceDate) errors.push("Enter the service date.");
  const already = bill.alreadyPaid || bill.shortcut === "receipt";
  if (!already && !bill.dueDate && bill.shortcut !== "reimbursement") errors.push("Enter the due date.");
  if (bill.shortcut !== "reimbursement" && bill.shortcut !== "receipt" && !String(bill.invoiceNumber || "").trim()) errors.push("Enter the invoice number (or \u201cN/A\u201d if there isn't one).");
  if (bill.shortcut === "cifn" && !String(bill.vendorAddress || "").trim()) errors.push("Enter the organization's mailing address.");

  if (!(bill.attachment && bill.attachment.name)) errors.push(bill.shortcut === "reimbursement" || bill.shortcut === "receipt" ? "Attach a photo or PDF of the receipt." : "Attach the invoice (photo or PDF).");

  if (already) {
    const p = bill.payment || {};
    if (!p.method) errors.push("Choose how it was already paid.");
    if (!p.account) errors.push("Choose which account or card paid it.");
    if (!p.date) errors.push("Enter the payment date.");
    if (!String(p.ref || "").trim()) errors.push("Enter the check number or card reference.");
  }
  if (bill.shortcut === "cifn" && !bill.paymentChoice) errors.push("Choose Needs Check or Already Paid by Store Check.");

  const w9 = checkW9(bill, ctx.vendor);
  errors.push(...w9.errors);

  const dups = findDuplicates(bill, ctx.existing || []);
  if (dups.length && !bill.duplicateAcknowledged) errors.push("This looks like a duplicate. Confirm it's a separate bill to continue.");

  return { ok: errors.length === 0, errors, w9, duplicates: dups };
}

export function suggestedAccount(bill) {
  const sc = SHORTCUTS[bill.shortcut];
  if (bill.shortcut === "cifn") return sc.account;
  if (bill.shortcut === "reimbursement") return (REIMBURSEMENT_TYPES[bill.reimbursementType] || {}).account || bill.account || "";
  return bill.account || (sc && sc.account) || "";
}

// ---------- notifications & links ----------
export function resolveChannels(prefs) {
  const p = prefs || {};
  const out = [];
  if (p.emailOn && String(p.email || "").trim()) out.push("email");
  if (p.smsOn && String(p.phone || "").trim()) out.push("sms");
  return out;
}
export function channelLabel(channels) {
  const c = channels || [];
  if (c.includes("email") && c.includes("sms")) return "Email + Text (SMS)";
  if (c.includes("email")) return "Email";
  if (c.includes("sms")) return "Text (SMS)";
  return "No notifications turned on \u2013 share the link directly";
}
export function approvalLink(id, base) {
  return (base || APP_URL).replace(/#.*$/, "") + "#/bills/approve/" + encodeURIComponent(id);
}
export function notificationPlan(bill, prefsByUser) {
  return nextApprovers(bill).map(uid => {
    const channels = resolveChannels((prefsByUser || {})[uid]);
    return { userId: uid, name: USERS[uid] ? USERS[uid].name : uid, channels, label: channelLabel(channels) };
  });
}

// ---------- Evan's bookkeeper payload ----------
export function evanPayload(bill) {
  const e = ENTITIES[bill.entity] || {};
  const classes = billClasses(bill);
  let w9;
  if (bill.w9 && bill.w9.file) {
    const m = w9NameMatch(bill.vendorName, bill.w9.line1, bill.w9.line2).status === "match";
    const c = w9Completeness(bill.w9.checks).complete;
    w9 = { status: m && c ? "Verified" : "Needs review", name_on_w9: [bill.w9.line1, bill.w9.line2].filter(Boolean).join(" / "), name_match: m, complete: c };
  } else {
    w9 = { status: bill.vendorW9OnFile ? "W-9 on file" : "Not required", name_on_w9: "", name_match: null, complete: null };
  }
  let payment_status = "Needs Payment";
  if (bill.status === "paid") payment_status = "Paid";
  else if (bill.alreadyPaid) payment_status = "Already Paid";
  const pay = bill.payment || null;
  return {
    bill_id: bill.id,
    entity: e.legal ? e.name + " (" + e.legal + ")" : bill.entity,
    store_class: bill.shortcut === "split" || hasSplitLines(bill) ? splitSummary(bill) : (classes[0] || ""),
    splits: bill.shortcut === "split" || hasSplitLines(bill) ? (bill.splits || []).map(s => ({ store_class: s.storeClass, percent: linePct(bill, s), amount: round2(s.amount) })) : [],
    vendor_name: bill.vendorName || (bill.shortcut === "reimbursement" ? bill.employeeName || "" : ""),
    employee_name: bill.shortcut === "reimbursement" ? (bill.employeeName || bill.vendorName || "") : "",
    vendor_address: bill.vendorAddress || "",
    invoice_number: bill.invoiceNumber || "",
    invoice_date: bill.invoiceDate || "",
    due_date: bill.dueDate || "",
    amount: round2(bill.amount),
    shortcut_type: (SHORTCUTS[bill.shortcut] || {}).name || bill.shortcut,
    suggested_account: suggestedAccount(bill),
    memo: bill.memo || "",
    payment_status,
    payment_details: pay ? { payment_method: pay.method || "", payment_account: pay.account || "", payment_date: pay.date || "", check_number_or_ref: pay.ref || "", check_photo: (pay.photo && pay.photo.name) || "" } : null,
    intercompany: bill.intercompany && bill.intercompany.otherEntity ? { paid_on_other_entity_card: true, paid_by_entity: bill.intercompany.otherEntity, flag: "Store Transfer To/From" } : { paid_on_other_entity_card: false },
    approval_audit_trail: (bill.audit || []).map(a => ({ who: a.actor === "system" ? "System" : (USERS[a.actor] ? plainPersonName(USERS[a.actor].name || USERS[a.actor].label) : plainPersonName(a.actor)), action: a.action, at: a.at, comment: a.comment || "" })),
    w9_verification: w9,
    invoice_file: (bill.attachment && bill.attachment.name) || "",
    w9_file: (bill.w9 && bill.w9.file && bill.w9.file.name) || "",
    status: STATUS[bill.status] || bill.status
  };
}

export const EVAN_FIELDS = ["entity", "store_class", "splits", "vendor_name", "employee_name", "vendor_address", "invoice_number", "invoice_date", "due_date", "amount", "shortcut_type", "suggested_account", "memo", "payment_status", "payment_details", "approval_audit_trail", "w9_verification", "invoice_file", "w9_file"];

export function inBookkeeperQueue(bill) { return bill.status === "ready_to_pay" || bill.status === "paid"; }

export function toCsv(rows) {
  const cols = ["bill_id", ...EVAN_FIELDS, "intercompany"];
  const cell = v => { const s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [cols.join(",")].concat(rows.map(r => cols.map(c => cell(r[c])).join(","))).join("\n");
}

// ---------- Main B6 Hub user & store mapping ----------
const HUB_STORE_TO_ENTITY = { WPR: "WPR", CPR: "CPR", WZ: "WZ", SPZ: "SPZ", ZIG: "WZ", B6: "B6" };

export function mapHubUser(hubUser, hubStores, overrideUser) {
  if (!hubUser || hubUser.active === false) return null;
  if (overrideUser && overrideUser.active === false) return null;
  const rawRole = String(hubUser.role || "").trim().toLowerCase();
  const role = (overrideUser && overrideUser.role) ||
    ((hubUser.admin === true || rawRole === "admin" || rawRole === "owner" || rawRole === "cfo") ? "cfo"
      : (rawRole === "dm" || rawRole === "district_manager" || rawRole === "district manager") ? "dm"
      : rawRole === "bookkeeper" ? "bookkeeper"
      : rawRole === "gm" ? "gm"
      : rawRole === "manager" ? "manager"
      : "staff");

  let entities;
  const ovEnts = overrideUser && overrideUser.entities
    ? expandZig(Array.isArray(overrideUser.entities) ? overrideUser.entities : String(overrideUser.entities).split(/[,|;]+/))
        .filter(x => ENTITY_IDS.includes(x))
    : [];
  if (ovEnts.length) {
    entities = ENTITY_IDS.filter(id => ovEnts.includes(id));
  } else {
    const storeStr = String(hubUser.store || "").trim().toUpperCase();
    let list = Array.isArray(hubStores) ? hubStores.slice() : [];
    if (!list.length && hubUser.storeRoles && typeof hubUser.storeRoles === "object") list = Object.keys(hubUser.storeRoles);
    if (!list.length && storeStr && storeStr !== "ALL") list = storeStr.split(/[,|;]+/);
    const hasAll = hubUser.admin === true || ["admin", "owner", "cfo", "dm", "district_manager", "bookkeeper"].includes(rawRole) ||
      storeStr === "ALL" || list.some(s => String(s || "").trim().toUpperCase() === "ALL");
    if (hasAll) {
      entities = ENTITY_IDS.slice();
    } else {
      const mapped = new Set();
      for (const s of list) {
        const ent = HUB_STORE_TO_ENTITY[String(s || "").trim().toUpperCase()];
        if (ent) mapped.add(ent);
      }
      if (mapped.has("WZ") || mapped.has("SPZ")) mapped.add("ZFT");
      entities = ENTITY_IDS.filter(id => mapped.has(id));
    }
  }
  const id = (overrideUser && overrideUser.id) || String(hubUser.userId || hubUser.email || "").trim();
  const name = (overrideUser && overrideUser.name) || String(hubUser.name || "").trim() || id;
  const roleTag = role === "cfo" ? "CFO" : role === "gm" ? (entities.length === 1 ? entities[0] + " GM" : "GM") : role === "bookkeeper" ? "Bookkeeper" : role === "dm" ? "DM" : role.toUpperCase();
  const label = (overrideUser && overrideUser.label) || (name + " (" + roleTag + ")");
  const isAdmin = !!(hubUser.admin === true || role === "cfo" || rawRole === "admin");
  return {
    id,
    name,
    label,
    email: String(hubUser.email || (overrideUser && overrideUser.email) || ""),
    role,
    isAdmin,
    entity: entities.length === 1 ? entities[0] : "",
    entities
  };
}
