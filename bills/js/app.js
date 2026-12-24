// B6 Bill Approval & Reimbursement – the Bills page inside the main app.
// js/bills-page.js loads this file and calls openBills() with the main app's route.
// Everything it draws and listens to stays inside the host element.
import * as E from "./engine.js";
import { db, getHubToken, isLive, todayISO } from "./store.js";
import { DEMO_ACCOUNTS, demoDoc } from "./demo-data.js";

let root = null;            // host element in the main app
let current = { view: "home" };
const byId = id => root.querySelector("#" + id);
const isTyping = () => { const a = document.activeElement; return !!a && root.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = E.money;
const canEditWf = () => E.canEditWorkflows(me(), isLive());
const me = () => isLive() ? (db.liveUser || { id: db.role, name: "", label: "", role: "staff", entities: [] }) : (E.USERS[db.role] || E.USERS.chad);
const fmtDate = d => { if (!d) return "—"; const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d); if (!m) return d; return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); };
const fmtWhen = t => { if (!t) return ""; const d = new Date(t); return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); };
const who = a => a === "system" ? "System" : E.plainPersonName(E.livePerson(a) ? E.livePerson(a).name : ((db.liveUsers && db.liveUsers[a] && (db.liveUsers[a].name || db.liveUsers[a].label)) || (E.USERS[a] ? E.USERS[a].name : a)));
const personLabel = a => E.livePerson(a) ? E.approverLabel(a) : (E.USERS[a] ? E.plainPersonName(E.USERS[a].label) || E.USERS[a].name : String(a));
// The signed-in person's name, without a built-in role tag such as "(CFO)".
const meName = () => { const u = me(); return E.plainPersonName(u.name) || E.plainPersonName(u.label) || u.id || ""; };

const ICONS = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  cifn: '<path d="M12 3v18M5 8h14l-3 5H8z"/>',
  reimbursement: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M15.5 14.5h2"/>',
  repairs: '<path d="M14.5 6.5a4 4 0 0 0-5.3 5L4 16.7 7.3 20l5.2-5.2a4 4 0 0 0 5-5.3l-2.6 2.6-2.5-2.5z"/>',
  split: '<path d="M4 6h5l6 12h5M4 18h5l2-4M15 6h5M17.5 3.5 20 6l-2.5 2.5M17.5 15.5 20 18l-2.5 2.5"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  standard: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
  upload: '<path d="M12 16V5M7.5 9.5 12 5l4.5 4.5"/><path d="M5 19h14"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  warn: '<path d="M12 4 2.8 20h18.4z"/><path d="M12 10v4.5M12 17.5v.01"/>',
  shield: '<path d="M12 3 5 6v5.5c0 4.3 3 7.8 7 9.5 4-1.7 7-5.2 7-9.5V6z"/><path d="m9 12 2 2 4-4"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M5 20h14"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/>',
  sms: '<path d="M4 5h16v11H9l-5 4z"/>'
};
const icon = (n, cls) => '<svg class="ic ' + (cls || "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[n] || "") + '</svg>';

// ---------- state ----------
let form = null;           // submission in progress
let listFilter = "all";
let entityFilter = "all";
let linkCard = null;       // "Approval link ready" card after submit/approve
let vendorQuery = "";
let vendorOpen = false;

function toast(msg, kind) {
  let t = byId("billsToast");
  if (!t) { t = document.createElement("div"); t.id = "billsToast"; t.setAttribute("role", "status"); root.appendChild(t); }
  t.className = "bills-toast show " + (kind || "");
  t.textContent = msg;
  clearTimeout(toast._h); toast._h = setTimeout(() => t.classList.remove("show"), 2600);
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast("Link copied"); }
  catch { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); toast("Link copied"); } catch { toast("Copy failed – long-press the link to copy"); } ta.remove(); }
}

// ---------- routing ----------
// The main app owns the address bar. js/routes.js turns #/bills/... into a route.
function viewFromRoute(route) {
  const view = (route && route.billsView) || "home";
  if (view === "workflows") return { view: "alerts", tab: "workflows" };
  return { view, id: (route && route.billId) || "" };
}
const billHref = (view, id) => "#/bills/" + view + "/" + encodeURIComponent(id);
const go = h => { if (location.hash === h) render(); else location.hash = h; };

// ---------- small components ----------
function statusPill(s) { return '<span class="pill st-' + s + '">' + esc(E.STATUS[s] || s) + '</span>'; }
// Bill-aware status badge: "Pending GM", "Pending District Manager", "Pending Bookkeeper Check"…
function billStatusPill(b) { return '<span class="pill st-' + E.statusClass(b) + '">' + esc(E.statusLabel(b)) + '</span>'; }
const stepName = s => s ? (s.name || s.label || "Approval") : "";
function entityChip(id) { const e = E.ENTITIES[id]; return '<span class="chip ent-' + id + '">' + esc(e ? e.short : id) + '</span>'; }

function billCard(b, opts) {
  opts = opts || {};
  const step = E.currentStep(b);
  const waiting = step ? E.waitingNames(b) : "";
  const progress = step ? E.stepProgressText(b) : "";
  const mine = E.canApprove(b, db.role);
  const href = mine || opts.approveLinks ? billHref("approve", b.id) : billHref("bill", b.id);
  return '<a class="bill-card' + (mine ? " mine" : "") + '" href="' + href + '">' +
    '<div class="bc-top"><div class="bc-vendor">' + esc(b.vendorName) + '</div><div class="bc-amt">' + money(b.amount) + '</div></div>' +
    '<div class="bc-mid">' + entityChip(b.entity) + '<span class="muted">' + esc((E.SHORTCUTS[b.shortcut] || {}).name || "") + '</span></div>' +
    '<div class="bc-bot">' + billStatusPill(b) +
      (b.alreadyPaid ? '<span class="pill soft">Already paid</span>' : "") +
      (step ? '<span class="muted small">' + esc(progress || ("Waiting on " + waiting)) + '</span>' : "") +
      (mine ? '<span class="pill act">Your turn</span>' : "") +
      '<span class="muted small right">' + esc(b.id) + '</span></div></a>';
}

// Only for local demo data. The live app always uses the signed-in account.
function demoBar() {
  if (isLive()) return "";
  return '<div class="demo-strip"><span>Demo data saved only in this browser</span><label>Viewing as <select id="roleSel" class="inp">' +
    E.USER_IDS.map(id => '<option value="' + id + '"' + (id === db.role ? " selected" : "") + '>' + esc(E.plainPersonName(E.USERS[id].label) || E.USERS[id].name) + '</option>').join("") +
    '</select></label></div>';
}

function viewAuthGate() {
  if (db.authStatus === "loading") {
    return '<div class="bills-skeleton" role="status" aria-live="polite"><p class="muted">Loading bills…</p>' +
      '<div class="bills-skeleton-card" aria-hidden="true"></div><div class="bills-skeleton-card" aria-hidden="true"></div><div class="bills-skeleton-card" aria-hidden="true"></div></div>';
  }
  const s = db.authStatus;
  const title = s === "error" ? "Bills didn't load" : s === "denied" ? "Bills isn't turned on for you" : "Sign in again";
  return '<section class="card auth-card" role="alert"><h2>' + title + '</h2><p class="muted">' + esc(db.authMessage) + '</p>' +
    '<div class="btnrow">' + (s === "unauthenticated" ? '<a class="btn primary" href="#/login">Sign in</a>' : "") +
    '<button type="button" class="btn" data-act="retryAuth">Try again</button></div></section>';
}

function sectionTabs(view) {
  const on = view === "approve" ? "approvals" : view === "bill" ? "home" : view;
  const pending = db.bills.filter(b => E.canApprove(b, db.role)).length;
  const items = [["home", "#/bills", "Home"], ["approvals", "#/bills/approvals", "Approvals"], ["new", "#/bills/new", "New"], ["books", "#/bills/books", "Books"], ["alerts", "#/bills/alerts", "Setup"]];
  return '<nav class="bills-tabs" aria-label="Bills sections">' + items.map(([v, h, l]) =>
    '<a href="' + h + '" class="bills-tab' + (v === on ? " on" : "") + '"' + (v === on ? ' aria-current="page"' : "") + '>' + l +
    (v === "approvals" && pending ? ' <span class="bills-badge" aria-label="' + pending + ' waiting on you">' + pending + '</span>' : "") + '</a>').join("") + '</nav>';
}

function linkReadyCard() {
  if (!linkCard) return "";
  const b = db.get(linkCard.id);
  if (!b) return "";
  const link = E.approvalLink(b.id);
  const plan = linkCard.plan || [];
  const done = !E.currentStep(b);
  return '<section class="card linkcard"><div class="lc-h">' + icon("link") + '<strong>' + (done ? "Final decision recorded" : "Approval link ready") + '</strong><button class="iconbtn" data-act="dismissLink" aria-label="Dismiss">' + icon("x") + '</button></div>' +
    '<div class="lc-msg">' + esc(linkCard.message) + '</div>' +
    (done ? "" :
      '<div class="lc-link"><code>' + esc(link) + '</code></div>' +
      '<div class="btnrow"><button class="btn" data-act="copyLink" data-link="' + esc(link) + '">' + icon("copy") + 'Copy link</button><a class="btn primary" href="' + billHref("approve", b.id) + '">Open link</a></div>' +
      '<div class="lc-notify"><div class="small muted">Will notify next approver' + (plan.length > 1 ? "s" : "") + '</div>' +
      (plan.length ? plan.map(p => '<div class="notify-row"><span class="avatar">' + esc(p.name[0]) + '</span><span>' + esc(p.name) + '</span><span class="pill chan">' + (p.channels.includes("email") ? icon("mail") : "") + (p.channels.includes("sms") ? icon("sms") : "") + esc(p.label) + '</span></div>').join("") : '<div class="muted small">No one else needs to approve.</div>') +
      (isLive() ? "" : '<div class="small muted">Demo: no email or text is actually sent.</div>') + '</div>') +
    '</section>';
}

// ---------- HOME ----------
function viewHome() {
  const u = me();
  const mine = db.bills.filter(b => E.canApprove(b, db.role));
  const ready = db.bills.filter(b => b.status === "ready_to_pay");
  const counts = {
    pending: db.bills.filter(E.isPending).length,
    ready: ready.length,
    paid: db.bills.filter(b => b.status === "paid").length
  };
  const allowed = E.allowedEntities(u);
  entityFilter = E.clampEntity(u, entityFilter, true);
  let list = db.bills.filter(b => allowed.includes(b.entity));
  if (entityFilter !== "all") list = list.filter(b => b.entity === entityFilter);
  if (listFilter === "pending") list = list.filter(E.isPending);
  else if (listFilter !== "all") list = list.filter(b => b.status === listFilter);
  list.sort((a, b) => String(b.submittedAt || b.invoiceDate).localeCompare(String(a.submittedAt || a.invoiceDate)));

  return '<div class="bills-page">' +
    '<section class="hero"><div><div class="hello">Hi ' + esc(u.name) + '</div><h2>' + (mine.length ? mine.length + (mine.length === 1 ? " item needs" : " items need") + " your approval" : u.role === "bookkeeper" ? "Bookkeeper view" : "You're all caught up") + '</h2></div>' +
      '<a class="btn primary" href="#/bills/new">' + icon("plus") + 'New bill</a></section>' +
    linkReadyCard() +
    (mine.length ? '<section class="section"><h2>Waiting on you</h2><div class="stack">' + mine.map(b => billCard(b)).join("") + '</div></section>' : "") +
    (E.canSeeReadyToPay(me(), db.workflows) && ready.length ? '<section class="section"><h2>Ready to pay <span class="count">' + ready.length + '</span></h2><div class="stack">' + ready.map(b => billCard(b)).join("") + '</div></section>' : "") +
    '<section class="stats">' +
      '<button class="stat" data-filter="pending"><b>' + counts.pending + '</b><span>In approval</span></button>' +
      '<button class="stat" data-filter="ready_to_pay"><b>' + counts.ready + '</b><span>Ready to pay</span></button>' +
      '<button class="stat" data-filter="paid"><b>' + counts.paid + '</b><span>Paid</span></button></section>' +
    '<section class="section"><div class="sec-h"><h2>All bills</h2></div>' +
      '<div class="seg" role="tablist">' + [["all", "All"], ["pending", "In approval"], ["ready_to_pay", "Ready to pay"], ["paid", "Paid"], ["rejected", "Rejected"]].map(([k, l]) => '<button role="tab" class="' + (listFilter === k ? "on" : "") + '" data-filter="' + k + '">' + l + '</button>').join("") + '</div>' +
      (allowed.length > 1
        ? '<div class="chips-scroll">' + [["all", "All companies"]].concat(allowed.map(id => [id, E.ENTITIES[id].short])).map(([k, l]) => '<button class="chipbtn' + (entityFilter === k ? " on" : "") + '" data-entity="' + k + '">' + esc(l) + '</button>').join("") + '</div>'
        : '<div class="chips-scroll"><span class="chip ent-' + allowed[0] + ' static-ent">' + esc(E.ENTITIES[allowed[0]].name) + '</span></div>') +
      '<div class="stack">' + (list.length ? list.map(b => billCard(b)).join("") : '<div class="empty">Nothing here yet.</div>') + '</div></section>' +
    (isLive() ? "" : '<div class="foot"><button class="linklike" data-act="resetDemo">Reset demo data</button></div>') +
    '</div>';
}

// ---------- NEW BILL ----------
function blankForm(shortcut) {
  const u = me();
  const entity = E.clampEntity(u, u.role === "gm" ? u.entity : "WPR", false);
  return {
    id: null, shortcut: shortcut || null, entity, vendorId: "", vendorName: "", vendorAddress: "", newVendor: false, newVendor1099: false,
    storeClass: (E.ENTITIES[entity] && E.ENTITIES[entity].qbClass) || E.defaultClassFor(u, entity), invoiceNumber: "", invoiceDate: todayISO(), dueDate: "", eventDate: "", serviceDate: "", amount: "",
    memo: "", account: "", employeeName: "", reimbursementType: "", reimbursementMethod: "",
    reimbursingForOther: false, reimbursingPick: "", reimbursingOtherName: "",
    splitMode: "percent", splits: [{ storeClass: "", value: "" }, { storeClass: "", value: "" }],
    splitPreset: null, splitOn: false, cifnSplitOn: false,
    alreadyPaid: false, paymentChoice: "", payment: { method: "", account: "", date: todayISO(), ref: "", photo: null },
    intercompany: { otherEntity: "" }, intercompanyOn: false,
    attachment: null, w9: { file: null, line1: "", line2: "", checks: {} }, duplicateAcknowledged: false,
    submittedBy: db.role, errors: [], showErrors: false
  };
}

function currentVendor() { return db.vendorFor(form); }

function shortcutPicker() {
  return '<div class="bills-page"><h2 class="pt">What are you submitting?</h2><p class="sub">Pick the closest match. We\'ll fill in what we can and check the rest.</p>' +
    '<div class="shortcut-grid">' + E.SHORTCUT_IDS.map(id => { const s = E.SHORTCUTS[id]; return '<button class="shortcut" data-shortcut="' + id + '"><span class="sc-ic sc-' + id + '">' + icon(id) + '</span><span class="sc-t">' + esc(s.name) + (id === "reimbursement" ? ' <span class="pill new">New</span>' : "") + '</span><span class="sc-b">' + esc(s.blurb) + '</span>' + (s.entities.length < 4 ? '<span class="sc-e">Pizza Ranch only</span>' : "") + '</button>'; }).join("") + '</div></div>';
}

function field(label, inner, hint, req) {
  return '<label class="field"><span class="fl">' + esc(label) + (req ? ' <i class="req">*</i>' : "") + '</span>' + inner + (hint ? '<span class="hint">' + hint + '</span>' : "") + '</label>';
}
const input = (name, val, attrs) => '<input class="inp" data-f="' + name + '" value="' + esc(val) + '" ' + (attrs || "") + '>';

function vendorPicker() {
  const list = db.vendorsFor(form.entity).filter(v => !vendorQuery || (v.name + " " + v.address).toLowerCase().includes(vendorQuery.toLowerCase()));
  const sel = form.vendorName ? '<div class="vendor-sel"><div><div class="vs-n">' + esc(form.vendorName) + (form.newVendor ? ' <span class="pill soft">New vendor</span>' : "") + '</div>' +
    '<div class="vs-a">' + (form.vendorAddress ? esc(form.vendorAddress) : '<span class="muted">No mailing address on file</span>') + '</div>' +
    '<div class="vs-b">' + vendorBadges(currentVendor()) + '</div></div><button type="button" class="btn small ghost" data-act="changeVendor">Change</button></div>' : "";
  if (sel && !vendorOpen) return sel;
  return '<div class="combo"><div class="combo-in">' + icon("search") + '<input class="inp" id="vendorSearch" placeholder="Search vendors from QuickBooks" value="' + esc(vendorQuery) + '" autocomplete="off"></div>' +
    '<div class="combo-list">' + list.map(v => '<button type="button" class="combo-item" data-vendor="' + esc(v.id) + '"><div class="ci-n">' + esc(v.name) + '</div>' +
      '<div class="ci-a">' + (v.address ? esc(v.address) : '<span class="muted">No address in QuickBooks</span>') + '</div><div class="ci-b">' + vendorBadges(v) + '</div></button>').join("") +
      '<button type="button" class="combo-item add" data-act="newVendor">' + icon("plus") + '<span>Add new vendor' + (vendorQuery ? ' “' + esc(vendorQuery) + '”' : "") + '</span></button></div></div>' +
    (form.newVendor ? '<div class="newvendor">' +
      field("New vendor / payee name", input("vendorName", form.vendorName, 'placeholder="Name as it appears on the W-9"'), "", true) +
      field("Mailing address", '<textarea class="inp" data-f="vendorAddress" rows="2" placeholder="Street, City, State ZIP">' + esc(form.vendorAddress) + '</textarea>', "Used for the check and saved for next time.") +
      '<label class="check"><input type="checkbox" data-f="newVendor1099"' + (form.newVendor1099 ? " checked" : "") + '><span>This vendor is a person or contractor who may need a 1099</span></label></div>' : "");
}
function vendorBadges(v) {
  if (!v) return "";
  return (v.w9OnFile ? '<span class="pill ok">W-9 on file</span>' : '<span class="pill warnp">W-9 required if 1099 / CIFN</span>') + (v.eligible1099 ? '<span class="pill info">1099-eligible</span>' : "") + (v.employee ? '<span class="pill soft">Employee / owner</span>' : "");
}

function classPicker() {
  const e = E.ENTITIES[form.entity];
  if (form.shortcut === "split") return presetAvailable() ? '<div class="field preset-field">' + presetBar(true) + '</div>' : "";
  const cifnToggle = form.shortcut === "cifn" && E.splitPair(form.entity);
  if (cifnToggle && form.cifnSplitOn) {
    return '<div class="field preset-field"><div class="preset-head"><span class="fl">Restaurant / Fun Zone split</span><button type="button" class="linklike small" data-act="cifnSplitOff">Back to one class</button></div>' + presetBar(false) + '</div>';
  }
  if (!e.classRequired && presetAvailable()) {
    return '<div class="field preset-field"><span class="fl">Restaurant / Fun Zone <span class="muted small">(optional – or split)</span></span>' + presetBar(false) + '</div>';
  }
  const toggle = cifnToggle ? '<button type="button" class="linklike small preset-toggle" data-act="cifnSplitOn">' + icon("split") + 'Split between Restaurant and Fun Zone</button>' : "";
  if (!e.classRequired) return toggle ? '<div class="field">' + toggle + '</div>' : "";
  if (presetAvailable()) {
    return '<div class="field preset-field"><span class="fl">' + esc(e.classLabel) + ' <i class="req">*</i></span>' + presetBar(false) + '</div>';
  }
  return '<div class="field"><span class="fl">' + esc(e.classLabel) + ' <i class="req">*</i></span><div class="seg wide">' +
    e.classes.map(c => '<button type="button" class="' + (form.storeClass === c ? "on" : "") + '" data-class="' + esc(c) + '">' + esc(c) + '</button>').join("") + '</div>' + toggle + '</div>';
}

function presetAvailable() { return E.presetSplitAvailable(form.entity, form.shortcut, form.cifnSplitOn); }
function presetOn() { return !!(form.splitPreset && presetAvailable()); }

// Keep the preset split lines in sync with the current amount (cent-exact).
function syncPreset() {
  if (!form) return;
  if (form.splitPreset && E.splitPair(form.entity)) {
    form.splits = E.recalcPresetSplit(Object.assign({}, form, { amount: parseAmount(form.amount) }));
    form.splitMode = "percent";
    form.splitOn = true;
  }
}
const parseAmount = v => E.round2(String(v == null ? "" : v).replace(/[^0-9.]/g, "")) || 0;

function presetBar(inSplitShortcut) {
  const pair = E.splitPair(form.entity);
  const [A, B] = pair;
  const sp = form.splitPreset;
  const on = presetOn();
  const singles = inSplitShortcut ? "" : '<div class="preset-chips single">' + pair.concat(form.entity === "ZIG" ? ["ZFT (Food Truck)"] : []).map(c =>
    '<button type="button" class="pchip' + (!on && form.storeClass === c ? " on" : "") + '" data-class="' + esc(c) + '" aria-pressed="' + (!on && form.storeClass === c) + '">100% ' + esc(E.shortClass(c)) + '</button>').join("") + '</div>';
  const isPresetPct = on && !sp.custom && E.SPLIT_PRESETS.includes(Number(sp.pctA));
  const chips = '<div class="preset-chips">' +
    E.SPLIT_PRESETS.map(p => '<button type="button" class="pchip split' + (isPresetPct && Number(sp.pctA) === p ? " on" : "") + '" data-preset="' + p + '" aria-pressed="' + (isPresetPct && Number(sp.pctA) === p) + '">' + p + ' / ' + (100 - p) + '</button>').join("") +
    '<button type="button" class="pchip split' + (on && sp.custom ? " on" : "") + '" data-preset="custom" aria-pressed="' + (on && sp.custom) + '">Custom %</button>' +
    (inSplitShortcut && !on ? '<button type="button" class="pchip" data-preset="manual">Enter lines manually</button>' : "") + '</div>';
  let detail = "";
  if (on) {
    const [first, second] = sp.swapped ? [B, A] : [A, B];
    const lines = E.recalcPresetSplit(Object.assign({}, form, { amount: parseAmount(form.amount) }));
    const amt = parseAmount(form.amount);
    const pctOk = sp.custom ? (Number(sp.pctA) > 0 && Number(sp.pctA) < 100) : true;
    detail = '<div class="preset-detail" id="presetDetail">' +
      (sp.custom ? '<label class="custom-pct"><span>' + esc(E.shortClass(first)) + ' %</span><input class="inp" id="splitCustomPct" inputmode="decimal" data-custompct value="' + esc(sp.pctA) + '" placeholder="e.g. 60"><span class="muted small">' + esc(E.shortClass(second)) + ' gets ' + esc(E.round2(100 - (Number(sp.pctA) || 0))) + '%</span></label>' : "") +
      '<div class="preset-label"><b>' + esc(lines[0].pct) + '% ' + esc(E.shortClass(lines[0].storeClass)) + ' / ' + esc(lines[1].pct) + '% ' + esc(E.shortClass(lines[1].storeClass)) + '</b>' +
        '<button type="button" class="btn small ghost swapbtn" data-act="splitSwap" aria-label="Swap which class gets the larger share">' + icon("split") + 'Swap</button></div>' +
      (!pctOk ? '<div class="inline-warn">Enter a ' + esc(E.shortClass(first)) + ' percent between 1 and 99.</div>' : "") +
      '<div class="preset-preview" id="presetPreview">' + presetPreviewHtml(lines, amt) + '</div>' +
      (inSplitShortcut ? '<button type="button" class="linklike small" data-preset="manual">Edit lines manually instead</button>' : "") +
      '</div>';
  } else if (inSplitShortcut) {
    detail = '<div class="hint">Tap a preset to fill both lines automatically, or enter lines manually below.</div>';
  }
  const title = form.entity === "ZIG" ? "Quick split: WZ / SPZ" : "Quick split: Restaurant / Fun Zone";
  return singles + '<div class="preset-title small muted">' + title + '</div>' + chips + detail;
}
function presetPreviewHtml(lines, amt) {
  if (!(amt > 0)) return '<span class="muted">Enter the amount to see the dollar split.</span>';
  return lines.map(l => '<span><b>' + esc(E.shortClass(l.storeClass)) + ':</b> ' + money(l.amount) + '</span>').join('<span class="dot">·</span>') + '<span class="dot">·</span><span><b>Total:</b> ' + money(amt) + '</span>';
}

function splitEditor() {
  if (form.shortcut !== "split") return "";
  if (presetOn()) return "";
  const opts = E.classChoices(form.entity);
  const v = E.validateSplits(form.splits, form.amount, form.splitMode);
  const sum = form.splitMode === "percent" ? E.round2(form.splits.reduce((a, s) => a + (Number(s.value) || 0), 0)) + "%" : money(form.splits.reduce((a, s) => a + (Number(s.value) || 0), 0));
  return '<section class="card sub"><div class="sec-h"><h3>Split across stores / classes</h3><div class="seg tiny"><button type="button" class="' + (form.splitMode === "percent" ? "on" : "") + '" data-splitmode="percent">%</button><button type="button" class="' + (form.splitMode === "amount" ? "on" : "") + '" data-splitmode="amount">$</button></div></div>' +
    form.splits.map((s, i) => '<div class="split-row"><select class="inp" data-split="' + i + '" data-k="storeClass"><option value="">Choose…</option>' + opts.map(c => '<option' + (s.storeClass === c ? " selected" : "") + '>' + esc(c) + '</option>').join("") + '</select>' +
      '<div class="split-val"><span>' + (form.splitMode === "percent" ? "%" : "$") + '</span><input class="inp" inputmode="decimal" data-split="' + i + '" data-k="value" value="' + esc(s.value) + '"></div>' +
      '<span class="split-amt">' + (v.amounts[i] && form.splitMode === "percent" ? money(v.amounts[i].amount) : "") + '</span>' +
      (form.splits.length > 2 ? '<button type="button" class="iconbtn" data-splitdel="' + i + '" aria-label="Remove line">' + icon("x") + '</button>' : "") + '</div>').join("") +
    '<div class="split-foot"><button type="button" class="btn small ghost" data-act="splitAdd">' + icon("plus") + 'Add line</button><span class="' + (v.ok ? "ok-t" : "bad-t") + '">Total ' + sum + (v.ok ? " ✓" : "") + '</span></div>' +
    (form.splits.some(s => s.value !== "") && !v.ok ? '<div class="inline-warn">' + v.errors.map(esc).join("<br>") + '</div>' : "") + '</section>';
}

function fileBox(kind, file, label) {
  if (file) {
    const isImg = (file.type || "").startsWith("image/");
    return '<div class="fileprev">' + (isImg && file.dataUrl ? '<img src="' + file.dataUrl + '" alt="' + esc(label) + ' preview">' : '<div class="pdfph">' + icon("standard") + '</div>') +
      '<div class="fp-meta"><div class="fp-n">' + esc(file.name) + '</div><div class="small muted">' + esc(label) + ' attached</div></div>' +
      '<button type="button" class="btn small ghost" data-clearfile="' + kind + '">Remove</button></div>';
  }
  return '<label class="drop">' + icon("upload") + '<span><b>Take a photo</b> or choose a PDF</span><input type="file" accept="image/*,application/pdf" data-file="' + kind + '" hidden></label>';
}

function w9Section() {
  const vendor = currentVendor();
  const required = E.w9Required(form, vendor);
  const onFile = vendor && vendor.w9OnFile;
  if (!required && !(form.w9 && form.w9.file)) {
    if (onFile) return '<section class="card sub ok-card">' + icon("shield") + '<div><b>W-9 on file</b><div class="small muted">No new W-9 needed for ' + esc(form.vendorName) + '.</div></div></section>';
    return "";
  }
  const w = form.w9;
  const m = w.file ? E.w9NameMatch(form.vendorName, w.line1, w.line2) : null;
  const c = E.w9Completeness(w.checks);
  return '<section class="card sub w9"><div class="sec-h"><h3>' + icon("shield") + ' W-9 check</h3>' + (required ? '<span class="pill warnp">Required</span>' : "") + '</div>' +
    fileBox("w9", w.file, "W-9") +
    (w.file ? '<div class="w9-names">' +
      field("Name on W-9 – Line 1 (legal name)", input("w9.line1", w.line1, 'placeholder="As printed on Line 1"'), "", true) +
      field("Name on W-9 – Line 2 (business name, if any)", input("w9.line2", w.line2, 'placeholder="Optional"')) +
      (m ? matchHtml(m) : "") +
      '<div class="w9-check"><div class="fl">Confirm the W-9 is filled out properly</div>' + E.W9_ITEMS.map(i => '<label class="check"><input type="checkbox" data-w9check="' + i.key + '"' + (w.checks[i.key] ? " checked" : "") + '><span>' + esc(i.label) + '</span></label>').join("") +
      '<div class="small ' + (c.complete ? "ok-t" : "muted") + '">' + esc(c.message) + '</div></div>' : "") +
    '</section>';
}

function paymentSection() {
  const sc = form.shortcut;
  const cifn = sc === "cifn";
  let html = "";
  if (cifn) {
    html += '<div class="field"><span class="fl">How is this being paid? <i class="req">*</i></span><div class="seg wide">' +
      '<button type="button" class="' + (form.paymentChoice === "needs_check" ? "on" : "") + '" data-paychoice="needs_check">Needs check</button>' +
      '<button type="button" class="' + (form.paymentChoice === "store_check" ? "on" : "") + '" data-paychoice="store_check">Already paid – store check</button></div></div>';
  }
  const showPaid = sc === "receipt" || form.alreadyPaid;
  if (sc === "receipt" || sc === "standard" || sc === "repairs" || sc === "split") {
    html += '<label class="check toggle"><input type="checkbox" data-f="intercompanyOn"' + (form.intercompanyOn ? " checked" : "") + '><span>Paid on another company\'s card?</span></label>';
    if (form.intercompanyOn) html += field("Which company paid?", '<select class="inp" data-f="intercompany.otherEntity"><option value="">Choose…</option>' + E.ENTITY_IDS.filter(x => x !== form.entity).map(x => '<option value="' + x + '"' + (form.intercompany.otherEntity === x ? " selected" : "") + '>' + esc(E.ENTITIES[x].name) + '</option>').join("") + '</select>', "Flags a Store Transfer To/From for the bookkeeper.");
  }
  if (!showPaid) return html ? '<section class="card sub">' + html + '</section>' : "";
  const accts = DEMO_ACCOUNTS[form.intercompanyOn && form.intercompany.otherEntity ? form.intercompany.otherEntity : form.entity] || [];
  const methods = sc === "receipt" || cifn ? ["Store Hand-Written Check", "Card"] : E.PAYMENT_METHODS;
  const p = form.payment;
  return '<section class="card sub"><div class="sec-h"><h3>Already paid</h3><span class="pill soft">Won\'t go to Ready to Pay</span></div>' + html +
    field("Payment method", '<select class="inp" data-f="payment.method"><option value="">Choose…</option>' + methods.map(x => '<option' + (p.method === x ? " selected" : "") + '>' + esc(x) + '</option>').join("") + '</select>', "", true) +
    field("Account or card used", '<select class="inp" data-f="payment.account"><option value="">Choose…</option>' + accts.map(x => '<option' + (p.account === x ? " selected" : "") + '>' + esc(x) + '</option>').join("") + '</select>', isLive() ? "" : "Demo accounts are masked samples.", true) +
    '<div class="two">' + field("Payment date", input("payment.date", p.date, 'type="date"'), "", true) + field(p.method === "Card" ? "Card reference" : "Check # / reference", input("payment.ref", p.ref), "", true) + '</div>' +
    '<div class="field"><span class="fl">Photo of check (optional)</span>' + fileBox("check", p.photo, "Check photo") + '</div></section>';
}

// Reimbursements: the reimbursed person defaults to whoever is signed in (no name typing, no vendor picker).
function syncReimbursement() {
  if (!form || form.shortcut !== "reimbursement") return;
  const name = E.reimbursementPerson({ forOther: form.reimbursingForOther, pick: form.reimbursingPick, other: form.reimbursingOtherName }, me(), form.entity);
  form.employeeName = name; form.vendorName = name; form.vendorId = ""; form.vendorAddress = ""; form.newVendor = false;
  const v = name ? db.vendorsFor(form.entity).find(x => E.normalizeName(x.name) === E.normalizeName(name)) : null;
  if (v) { form.vendorId = v.id; form.vendorAddress = v.address || ""; }
}
function reimbursingCard() {
  if (form.shortcut !== "reimbursement") return "";
  syncReimbursement();
  const other = !!form.reimbursingForOther;
  const people = E.reimbursementPeople(form.entity, db.role);
  let body;
  if (!other) {
    body = '<div class="rw-row"><div class="rw-main"><span class="rw-k">Reimbursing:</span> <b class="rw-n">' + esc(E.userFullName(me())) + '</b> <span class="rw-you">(you)</span></div>' +
      '</div>' +
      '<button type="button" class="linklike small rw-toggle" data-act="reimbOther">Submitting for someone else?</button>';
  } else {
    const isOtherPerson = form.reimbursingPick === E.REIMBURSE_OTHER;
    body = '<div class="rw-row"><span class="rw-k">Reimbursing someone else</span></div>' +
      '<label class="field"><span class="fl">Who is being reimbursed? <i class="req">*</i></span><select class="inp" id="reimbPick" data-reimbpick="1"><option value="">Choose a person…</option>' +
      people.map(p => '<option value="' + esc(p.key) + '"' + (form.reimbursingPick === p.key ? " selected" : "") + '>' + esc(p.name) + (p.note ? " – " + esc(p.note) : "") + '</option>').join("") +
      '<option value="' + E.REIMBURSE_OTHER + '"' + (isOtherPerson ? " selected" : "") + '>Other person…</option></select></label>' +
      (isOtherPerson ? '<label class="field"><span class="fl">Person\'s name <i class="req">*</i></span><input class="inp" id="reimbOtherName" data-reimbother="1" value="' + esc(form.reimbursingOtherName) + '" placeholder="Full name" autocomplete="off"></label>' : "") +
      '<button type="button" class="linklike small rw-toggle" data-act="reimbMe">Back to me</button>';
  }
  return '<section class="card sub rw" id="reimbursingCard">' + body + '</section>';
}

function reimbursementSection() {
  if (form.shortcut !== "reimbursement") return "";
  return '<section class="card sub"><div class="sec-h"><h3>Reimbursement details</h3></div>' +
    '<div class="field"><span class="fl">Reimbursement type <i class="req">*</i></span><div class="seg wrap">' + Object.values(E.REIMBURSEMENT_TYPES).map(t => '<button type="button" class="' + (form.reimbursementType === t.id ? "on" : "") + '" data-rtype="' + t.id + '">' + esc(t.name) + '</button>').join("") + '</div>' +
    (form.reimbursementType && E.REIMBURSEMENT_TYPES[form.reimbursementType].account ? '<span class="hint">Suggested account: ' + esc(E.REIMBURSEMENT_TYPES[form.reimbursementType].account) + '</span>' : "") + '</div>' +
    field("Business purpose", '<textarea class="inp" data-f="memo" rows="2" placeholder="What was it for?">' + esc(form.memo) + '</textarea>', "", true) +
    field("How should they be paid back?", '<select class="inp" data-f="reimbursementMethod"><option value="">Choose…</option>' + E.REIMBURSEMENT_METHODS.map(x => '<option' + (form.reimbursementMethod === x ? " selected" : "") + '>' + x + '</option>').join("") + '</select>', "", true) +
    '</section>';
}

function dupWarning() {
  const d = E.findDuplicates(Object.assign({}, form, { id: form.id }), db.bills);
  if (!d.length) return "";
  return '<div class="dupwarn">' + icon("warn") + '<div><b>Possible duplicate</b>' + d.map(x => '<div class="small">' + esc(x.message) + '</div>').join("") +
    '<label class="check"><input type="checkbox" data-f="duplicateAcknowledged"' + (form.duplicateAcknowledged ? " checked" : "") + '><span>This is a separate bill, not a duplicate</span></label></div></div>';
}

function routePreview() {
  const b = Object.assign({}, form, { submittedBy: db.role, alreadyPaid: form.alreadyPaid || form.shortcut === "receipt" });
  if (b.shortcut === "split") b.splits = E.validateSplits(b.splits, b.amount, b.splitMode).amounts;
  const steps = ["Submit"];
  for (const s of E.buildRoute(b, db.workflows)) steps.push(E.shortStepName(s.name) + ": " + s.approvers.map(E.approverName).join(s.mode === "all" ? " and " : " or "));
  steps.push(b.alreadyPaid ? "Paid" : "Ready to pay");
  const full = E.buildRouteFromWorkflow(Object.assign({}, b, { vendorName: "" }), E.workflowFor(form.entity, db.workflows)).steps.length;
  const skipped = E.buildRoute(b, db.workflows).length < full;
  return '<div class="route"><div class="small muted">Approval path</div><div class="route-steps">' + steps.map((s, i) => '<span class="rs">' + esc(s) + '</span>' + (i < steps.length - 1 ? '<span class="ra">→</span>' : "")).join("") + '</div>' +
    (skipped ? '<div class="small">A step is skipped for this bill (skip rule).</div>' : "") + '</div>';
}

function viewNew() {
  if (!form || !form.shortcut) return shortcutPicker();
  const sc = E.SHORTCUTS[form.shortcut];
  const e = E.ENTITIES[form.entity];
  const isReimb = form.shortcut === "reimbursement";
  if (!E.canAccessEntity(me(), form.entity) || !sc.entities.includes(form.entity)) form.entity = E.allowedEntities(me()).find(id => sc.entities.includes(id)) || form.entity;
  const allowedEntities = E.allowedEntities(me()).filter(id => sc.entities.includes(id));
  const acct = E.suggestedAccount(form);
  return '<div class="bills-page"><div class="pt-row"><button class="iconbtn" data-act="backShortcut" aria-label="Back">' + icon("back") + '</button><div><h2 class="pt">' + esc(sc.name) + '</h2><div class="sub">' + esc(sc.blurb) + '</div></div></div>' +
    '<section class="card form">' +
    '<div class="field"><span class="fl">Company <i class="req">*</i></span>' + (allowedEntities.length > 1
      ? '<div class="seg wrap">' + allowedEntities.map(id => '<button type="button" class="' + (form.entity === id ? "on" : "") + '" data-ent="' + id + '">' + esc(E.ENTITIES[id].short) + '</button>').join("") + '</div>'
      : '<div class="static-company"><span class="chip ent-' + form.entity + '">' + esc(e.name) + '</span></div>') + '<span class="hint">' + esc(e.legal) + '</span></div>' +
    reimbursementSection() +
    reimbursingCard() +
    (isReimb ? "" : '<div class="field"><span class="fl">' + (form.shortcut === "cifn" ? "Organization / payee" : "Vendor") + ' <i class="req">*</i></span>' + vendorPicker() +
      (form.vendorName && !form.newVendor && form.vendorAddress ? '<span class="hint">Mailing address filled in from QuickBooks.</span>' : "") + '</div>') +
    (!isReimb && form.vendorName && (form.newVendor || !form.vendorAddress) && !form.newVendor ? field("Mailing address", '<textarea class="inp" data-f="vendorAddress" rows="2" placeholder="Street, City, State ZIP">' + esc(form.vendorAddress) + '</textarea>', "Not in QuickBooks yet – please add it.", form.shortcut === "cifn") : "") +
    classPicker() +
    '<div class="two">' + field("Amount", '<div class="money-in"><span>$</span><input class="inp" inputmode="decimal" data-f="amount" value="' + esc(form.amount) + '" placeholder="0.00"></div>', "", true) +
      (form.shortcut !== "reimbursement" && form.shortcut !== "receipt" ? field("Invoice #", input("invoiceNumber", form.invoiceNumber), "", true) : field("Reference (optional)", input("invoiceNumber", form.invoiceNumber))) + '</div>' +
    '<div class="two">' + field(form.shortcut === "receipt" ? "Receipt date" : isReimb ? "Purchase date" : "Invoice date", input("invoiceDate", form.invoiceDate, 'type="date"'), "", true) +
      field("Due date", input("dueDate", form.dueDate, 'type="date"'), "", !(form.alreadyPaid || form.shortcut === "receipt" || isReimb)) + '</div>' +
    (form.shortcut === "cifn" ? field("Event date", input("eventDate", form.eventDate, 'type="date"'), "", true) : "") +
    (form.shortcut === "repairs" ? field("Service date", input("serviceDate", form.serviceDate, 'type="date"'), "", true) : "") +
    splitEditor() +
    (!isReimb ? field("What is this for? (memo)", '<textarea class="inp" data-f="memo" rows="2">' + esc(form.memo) + '</textarea>') : "") +
    (acct ? '<div class="acct-suggest">' + icon("check") + ' Account: <b>' + esc(acct) + '</b></div>' : "") +
    '<div class="field"><span class="fl">' + (isReimb || form.shortcut === "receipt" ? "Receipt" : form.shortcut === "cifn" ? "Event report or invoice" : "Invoice") + ' <i class="req">*</i></span>' + fileBox("attachment", form.attachment, "Attachment") +
      (isLive() ? "" : '<button type="button" class="linklike small" data-act="sampleFile">Use a sample attachment (demo)</button>') + '</div>' +
    '</section>' +
    w9Section() +
    paymentSection() +
    dupWarning() +
    routePreview() +
    (form.showErrors && form.errors.length ? '<div class="errbox" id="errbox"><b>Please fix ' + form.errors.length + (form.errors.length === 1 ? " thing" : " things") + ':</b><ul>' + form.errors.map(x => '<li>' + esc(x) + '</li>').join("") + '</ul></div>' : "") +
    '<div class="submitbar"><button class="btn primary big" data-act="submit">Submit for approval</button></div>' +
    '</div>';
}

// ---------- detail pieces ----------
function attachmentView(f, label) {
  if (!f) return '<div class="muted small">No ' + esc(label.toLowerCase()) + ' attached</div>';
  if ((f.type || "").startsWith("image/") && f.dataUrl) return '<a class="attach" href="' + f.dataUrl + '" target="_blank" rel="noopener"><img src="' + f.dataUrl + '" alt="' + esc(label) + '"><span>' + esc(f.name) + '</span></a>';
  if (f.type === "application/pdf") return '<div class="attach file pdfcard"><div class="pdfph pdf">PDF</div><div class="fp-meta"><div class="fp-n">' + esc(f.name) + '</div><div class="small muted">' + esc(label) + ' (PDF)</div></div>' + (f.dataUrl ? '<a class="btn small" href="' + f.dataUrl + '" target="_blank" rel="noopener" download="' + esc(f.name) + '">Open PDF</a>' : "") + '</div>';
  return '<div class="attach file"><div class="pdfph">' + icon("standard") + '</div><span>' + esc(f.name) + '</span></div>';
}

function detailRows(b) {
  const e = E.ENTITIES[b.entity];
  const rows = [
    ["Company", e.name + " · " + e.legal],
    ["Type", (E.SHORTCUTS[b.shortcut] || {}).name],
    [b.shortcut === "reimbursement" ? "Reimbursing" : "Vendor / payee", b.vendorName || b.employeeName || "—"],
    b.shortcut === "reimbursement" && !b.vendorAddress ? null : ["Mailing address", b.vendorAddress || "—"],
    b.shortcut === "split" || E.hasSplitLines(b) ? ["Split", '<div class="split-summary">' + esc(E.splitPctLabel(b)) + '</div>' + (b.splits || []).map(s => '<div class="split-line"><span>' + esc(s.storeClass) + '</span><b>' + money(s.amount) + '</b></div>').join(""), true] : ["Store / class", b.storeClass || "—"],
    ["Amount", money(b.amount)],
    b.shortcut === "reimbursement" && !b.invoiceNumber ? null : ["Invoice #", b.invoiceNumber || "—"],
    ["Invoice date", fmtDate(b.invoiceDate)],
    b.shortcut === "reimbursement" && !b.dueDate ? null : ["Due date", fmtDate(b.dueDate)],
    b.eventDate ? ["Event date", fmtDate(b.eventDate)] : null,
    b.serviceDate ? ["Service date", fmtDate(b.serviceDate)] : null,
    b.shortcut === "reimbursement" ? ["Reimbursement type", (E.REIMBURSEMENT_TYPES[b.reimbursementType] || {}).name || "—"] : null,
    b.shortcut === "reimbursement" ? ["Paid back by", b.reimbursementMethod || "—"] : null,
    ["Suggested account", E.suggestedAccount(b) || "—"],
    ["Memo / purpose", b.memo || "—"],
    ["Submitted by", who(b.submittedBy)],
    b.alreadyPaid ? ["Payment", "Already paid at submission"] : null,
    b.payment && b.payment.method ? ["Payment details", [b.payment.method, b.payment.account, fmtDate(b.payment.date), "#" + b.payment.ref].filter(Boolean).join(" · ")] : null,
    b.intercompany && b.intercompany.otherEntity ? ["Intercompany", "Paid on " + E.ENTITIES[b.intercompany.otherEntity].short + " card – Store Transfer To/From"] : null
  ].filter(Boolean);
  return '<dl class="details">' + rows.map(([k, v, raw]) => '<div><dt>' + esc(k) + '</dt><dd>' + (raw ? v : esc(v)) + '</dd></div>').join("") + '</dl>';
}

function w9StatusCard(b) {
  const vendor = db.vendorFor(b);
  if (b.w9 && b.w9.file) {
    const m = E.w9NameMatch(b.vendorName, b.w9.line1, b.w9.line2);
    const c = E.w9Completeness(b.w9.checks);
    const ok = m.status === "match" && c.complete;
    return '<section class="card sub ' + (ok ? "ok-card" : "bad-card") + '">' + icon(ok ? "shield" : "warn") + '<div><b>W-9 ' + (ok ? "verified" : "needs review") + '</b>' +
      '<div class="small">Name on W-9: ' + esc([b.w9.line1, b.w9.line2].filter(Boolean).join(" / ")) + ' · ' + (m.status === "match" ? "matches payee" : "does NOT match payee") + '</div>' +
      '<div class="small">' + esc(c.complete ? "All 5 required items confirmed" : c.message) + '</div></div></section>' + attachmentView(b.w9.file, "W-9");
  }
  if (b.vendorW9OnFile || (vendor && vendor.w9OnFile)) return '<section class="card sub ok-card">' + icon("shield") + '<div><b>W-9 on file</b></div></section>';
  return "";
}

function auditTrail(b) {
  const route = E.billRoute(b);
  const step = E.currentStep(b);
  const progress = step ? E.stepProgressText(b) : "";
  const done = step && step.mode === "all" ? E.stepApprovals(b) : [];
  return '<section class="card sub"><h3>Approval history</h3><ol class="timeline">' +
    (b.audit || []).map(a => '<li class="' + (/Rejected/.test(a.action) ? "bad" : /Approved|Paid/.test(a.action) ? "good" : "") + '"><div class="tl-a">' + esc(a.action) + '</div><div class="small muted">' + esc(who(a.actor)) + ' · ' + esc(fmtWhen(a.at)) + '</div>' + (a.comment ? '<div class="tl-c">“' + esc(a.comment) + '”</div>' : "") + '</li>').join("") +
    (step ? '<li class="next"><div class="tl-a">Waiting: ' + esc(stepName(step)) + '</div><div class="small muted">' + esc(progress || E.waitingNames(b)) + '</div>' +
      (done.length ? '<div class="small muted">Approved so far: ' + esc(done.map(E.approverName).join(", ")) + '</div>' : "") + '</li>' : "") +
    '</ol><div class="small muted">Path: ' + esc(route.map(s => E.shortStepName(s.name)).join(" → ")) + (b.alreadyPaid ? " → Paid" : " → Ready to pay → Paid") + '</div></section>';
}

function lifecycleBar(b) {
  const already = b.alreadyPaid;
  const steps = ["Submitted"].concat(E.billRoute(b).map(s => E.shortStepName(s.name))).concat(already ? ["Paid"] : ["Ready to pay", "Paid"]);
  let idx = 0;
  const routeLen = E.billRoute(b).length;
  if (E.isPending(b)) idx = 1 + (b.stepIndex || 0);
  else if (b.status === "ready_to_pay") idx = routeLen + 1;
  else if (b.status === "paid") idx = steps.length - 1;
  return '<div class="lifecycle' + (b.status === "rejected" ? " rejected" : "") + '">' + steps.map((s, i) => '<div class="lf' + (b.status !== "rejected" && i <= idx ? " done" : "") + (b.status !== "rejected" && i === idx ? " cur" : "") + '"><span></span><em>' + esc(s) + '</em></div>').join("") + '</div>' +
    (b.status === "rejected" ? '<div class="rej-note">' + icon("x") + ' Rejected – see the reason in the approval history.</div>' : "");
}

function actionPanel(b, focused) {
  const u = me();
  const step = E.currentStep(b);
  let html = "";
  if (step) {
    if (E.canApprove(b, db.role)) {
      html += '<section class="card actions"><h3>' + esc(stepName(step)) + ' – your decision</h3>' +
        (E.stepProgressText(b) ? '<div class="progress-note">' + esc(E.stepProgressText(b)) + ' <span class="muted">(all must approve)</span></div>' : "") +
        '<textarea class="inp" id="decisionComment" rows="2" placeholder="Comment (required to reject)"></textarea>' +
        '<div class="btnrow"><button class="btn danger big" data-act="reject" data-id="' + esc(b.id) + '">' + icon("x") + 'Reject</button><button class="btn success big" data-act="approve" data-id="' + esc(b.id) + '">' + icon("check") + 'Approve</button></div>' +
        '<div class="small muted">Deciding as ' + esc(E.plainPersonName(u.name) || E.plainPersonName(u.label)) + '</div></section>';
    } else {
      const waiting = E.waitingOn(b).map(a => personLabel(a));
      const already = step.mode === "all" && E.stepApprovals(b).includes(db.role);
      const isFinal = E.billRoute(b).length - 1 === (b.stepIndex || 0);
      html += '<section class="card actions muted-card"><b>Waiting on ' + esc(stepName(step)) + '</b>' +
        (E.stepProgressText(b) ? '<div class="progress-note">' + esc(E.stepProgressText(b)) + '</div>' : "") +
        '<div class="small">Can be approved by ' + esc(waiting.join(step.mode === "all" ? " and " : " or ")) + (step.mode === "all" ? " (all must approve)" : "") + '.</div>' +
        (already ? '<div class="small">You already approved this step.</div>' : "") +
        (isFinal && b.submittedBy === db.role && step.approvers.includes(db.role) && !already ? '<div class="small">You submitted this, so someone else on the final step approves it.</div>' : "") + '</section>';
    }
  }
  if (b.status === "ready_to_pay") {
    html += E.canMarkPaid(b, db.role, me())
      ? '<section class="card actions"><h3>Ready to pay</h3><p class="small muted">After the payment is made, record it here.</p><button class="btn primary big" data-act="openPaid" data-id="' + esc(b.id) + '">Mark paid</button></section>'
      : '<section class="card actions muted-card"><b>Ready to pay</b><div class="small">' + esc(isLive() && E.isLiveDirectory() ? "The people on the final approval step, or an Admin, record the payment." : "Chad or Joel records the payment.") + '</div></section>';
  }
  if (focused && !step && b.status !== "ready_to_pay") html += '<section class="card actions muted-card"><b>' + esc(E.statusLabel(b)) + '</b><div class="small">No action needed.</div></section>';
  return html;
}

function detailBody(b, focused) {
  return '<div class="detail-head"><div>' + entityChip(b.entity) + ' ' + billStatusPill(b) + (b.alreadyPaid ? ' <span class="pill soft">Already paid</span>' : "") + '</div>' +
    '<h2 class="dh-vendor">' + esc(b.vendorName) + '</h2><div class="dh-amt">' + money(b.amount) + '</div><div class="small muted">' + esc(b.id) + ' · ' + esc((E.SHORTCUTS[b.shortcut] || {}).name) + '</div></div>' +
    lifecycleBar(b) +
    (linkCard && linkCard.id === b.id ? linkReadyCard() : "") +
    (focused ? actionPanel(b, true) : "") +
    '<section class="card">' + detailRows(b) + '</section>' +
    '<section class="card sub"><h3>Attachment</h3>' + attachmentView(b.attachment, "Attachment") + (b.payment && b.payment.photo ? '<h3>Check photo</h3>' + attachmentView(b.payment.photo, "Check photo") : "") + '</section>' +
    w9StatusCard(b) +
    auditTrail(b) +
    (focused ? "" : actionPanel(b, false));
}

function viewBill(id) {
  const b = db.get(id);
  if (!b) return '<div class="bills-page"><div class="empty">Bill not found. <a href="#/bills">Back home</a></div></div>';
  return '<div class="bills-page"><div class="pt-row"><a class="iconbtn" href="#/bills" aria-label="Back">' + icon("back") + '</a><h2 class="pt">Bill details</h2></div>' + detailBody(b, false) + '</div>';
}

function viewApprove(id) {
  const b = db.get(id);
  if (!b) return '<div class="bills-page"><div class="empty">This approval link doesn\'t match a bill you can see. <a href="#/bills">Go to Bills</a></div></div>';
  const step = E.currentStep(b);
  return '<div class="bills-page"><div class="focus-top"><a class="backlink" href="#/bills">' + icon("back") + ' All bills</a><span class="small muted">Approval link · ' + esc(b.id) + '</span></div>' +
    (step ? '<div class="focus-banner">' + esc(stepName(step)) + ' requested' + (E.stepProgressText(b) ? '<div class="small">' + esc(E.stepProgressText(b)) + '</div>' : "") + '</div>' : "") +
    detailBody(b, true) + '</div>';
}

// ---------- lists ----------
function viewApprovals() {
  const mine = db.bills.filter(b => E.canApprove(b, db.role));
  const others = db.bills.filter(b => E.currentStep(b) && !E.canApprove(b, db.role));
  const ready = db.bills.filter(b => b.status === "ready_to_pay");
  return '<div class="bills-page"><h2 class="pt">Approvals</h2>' + linkReadyCard() +
    '<section class="section"><h2>Waiting on you (' + esc(meName()) + ') <span class="count">' + mine.length + '</span></h2><div class="stack">' + (mine.length ? mine.map(b => billCard(b, { approveLinks: true })).join("") : '<div class="empty">Nothing waiting on you.</div>') + '</div></section>' +
    (E.canSeeReadyToPay(me(), db.workflows) ? '<section class="section"><h2>Ready to pay <span class="count">' + ready.length + '</span></h2><div class="stack">' + (ready.length ? ready.map(b => billCard(b)).join("") : '<div class="empty">Nothing ready to pay.</div>') + '</div></section>' : "") +
    '<section class="section"><h2>Waiting on others <span class="count">' + others.length + '</span></h2><div class="stack">' + (others.length ? others.map(b => billCard(b)).join("") : '<div class="empty">None.</div>') + '</div></section></div>';
}

let bookSel = null;
function viewBooks() {
  const q = db.bills.filter(E.inBookkeeperQueue).sort((a, b) => String(b.finalApprovedAt || "").localeCompare(String(a.finalApprovedAt || "")));
  const sel = bookSel && db.get(bookSel) && E.inBookkeeperQueue(db.get(bookSel)) ? db.get(bookSel) : q[0];
  const payload = sel ? E.evanPayload(sel) : null;
  return '<div class="bills-page"><h2 class="pt">Bookkeeper queue</h2><p class="sub">Every final-approved bill, ready for Evan to enter in QuickBooks.</p>' +
    '<div class="btnrow"><button class="btn" data-act="csv">' + icon("download") + 'Download CSV</button><button class="btn" data-act="webhook">' + icon("link") + 'Webhook test preview</button></div>' +
    '<div class="book-grid"><div class="stack">' + (q.length ? q.map(b => '<button class="bill-card asbtn' + (sel && sel.id === b.id ? " sel" : "") + '" data-book="' + esc(b.id) + '"><div class="bc-top"><div class="bc-vendor">' + esc(b.vendorName) + '</div><div class="bc-amt">' + money(b.amount) + '</div></div><div class="bc-mid">' + entityChip(b.entity) + '<span class="muted">' + esc(b.id) + '</span></div><div class="bc-bot">' + statusPill(b.status) + (b.alreadyPaid ? '<span class="pill soft">Already paid</span>' : "") + (b.intercompany && b.intercompany.otherEntity ? '<span class="pill info">Intercompany</span>' : "") + '</div></button>').join("") : '<div class="empty">No approved bills yet.</div>') + '</div>' +
    (payload ? '<section class="card json"><div class="sec-h"><h3>Payload · ' + esc(sel.id) + '</h3><button class="btn small" data-act="copyJson">' + icon("copy") + 'Copy JSON</button></div><pre id="jsonOut">' + esc(JSON.stringify(payload, null, 2)) + '</pre></section>' : "") + '</div></div>';
}

function viewAlerts(tab) {
  if (tab) alertsTab = tab;
  if (alertsTab === "workflows") return viewWorkflows();
  const p = db.prefs[db.role] || { emailOn: false, email: "", smsOn: false, phone: "", digest: false };
  const ch = E.resolveChannels(p);
  return '<div class="bills-page"><h2 class="pt">Notification settings</h2>' + alertsTabs() + '<p class="sub">Choose how <b>' + esc(meName()) + '</b> gets approval links. Each person sets their own.</p>' +
    '<section class="card form">' +
    '<label class="switchrow"><span>' + icon("mail") + '<span><b>Email</b><em>Approval links and decisions</em></span></span><input type="checkbox" class="switch" data-pref="emailOn"' + (p.emailOn ? " checked" : "") + '></label>' +
    '<p class="muted notify-contact">' + (p.email ? 'Bills emails go to <b>' + esc(p.email) + '</b>, the email on your app account.' : 'Bills emails go to the email on your app account.') + '</p>' +
    '<label class="switchrow"><span>' + icon("sms") + '<span><b>Text (SMS)</b><em>A short text with the approval link</em></span></span><input type="checkbox" class="switch" data-pref="smsOn"' + (p.smsOn ? " checked" : "") + '></label>' +
    '<p class="muted notify-contact">' + (p.phone ? 'Texts go to <b>' + esc(p.phone) + '</b>, the mobile number on your profile. <a class="notify-profile-link" href="#/settings?section=mobile">Change it on your profile</a>' : 'No mobile number is on your profile. <a class="notify-profile-link" href="#/settings?section=mobile">Add a mobile number on your profile</a> to get texts.') + '</p>' +
    '<label class="switchrow"><span>' + icon("bell") + '<span><b>Weekday 9 AM CT pending summary</b><em>Only sent when something is waiting on you</em></span></span><input type="checkbox" class="switch" data-pref="digest"' + (p.digest ? " checked" : "") + '></label>' +
    '<div class="summary-chip">Approval links will reach you by: <b>' + esc(E.channelLabel(ch)) + '</b></div>' +
    '</section></div>';
}

// ---------- approval workflows (Setup → Approval workflows) ----------
let alertsTab = "notify";     // "notify" | "workflows"
let wfEntity = null;          // company being viewed / edited
let wfDraft = null;           // unsaved copy of that company's workflow
let wfDraftEntity = null;
let wfErrors = [];

const cloneWf = wf => JSON.parse(JSON.stringify(wf));
function ensureDraft(entity) {
  if (!wfDraft || wfDraftEntity !== entity) { wfDraft = cloneWf(E.workflowFor(entity, db.workflows)); wfDraftEntity = entity; wfErrors = []; }
  return wfDraft;
}
const wfChanged = entity => !!wfDraft && wfDraftEntity === entity && JSON.stringify(wfDraft) !== JSON.stringify(E.workflowFor(entity, db.workflows));
const isDefaultWf = entity => JSON.stringify(E.workflowFor(entity, db.workflows)) === JSON.stringify(E.defaultWorkflows()[entity]);

function alertsTabs() {
  return '<div class="seg wide alerts-seg" role="tablist">' +
    '<button role="tab" class="' + (alertsTab === "notify" ? "on" : "") + '" data-alertstab="notify">' + icon("bell") + 'Notifications</button>' +
    '<button role="tab" class="' + (alertsTab === "workflows" ? "on" : "") + '" data-alertstab="workflows">' + icon("shield") + 'Approval workflows</button></div>';
}

function wfPreviewLine(wf, entity) {
  const steps = E.workflowPreview(wf, entity);
  return '<div class="wf-preview" id="wfPreview"><div class="small muted">Live preview</div><div class="route-steps">' +
    steps.map((s, i) => '<span class="rs' + (i === 0 || i === steps.length - 1 ? " edge" : "") + '">' + esc(s) + '</span>' + (i < steps.length - 1 ? '<span class="ra">→</span>' : "")).join("") + '</div>' +
    '</div>';
}

function wfStepSummary(s, i, n, entity) {
  const names = s.approvers.map(E.approverLabel).join(s.mode === "all" ? " and " : " or ");
  const rules = [];
  if (s.skipVendors.length) rules.push("Skipped when the payee is " + s.skipVendors.join(" or "));
  if (s.skipIfSubmitterIsApprover && i !== n - 1) rules.push("Skipped when the submitter is the only approver here");
  if (i === n - 1) rules.push("Final step – no one approves their own bill here when someone else can");
  return '<div class="wf-ro-step"><div class="wf-num">' + (i + 1) + '</div><div><b>' + esc(s.name) + '</b><div class="small">' + esc(names) + ' · ' + (s.mode === "all" ? "All must approve" : "Any one approves") + '</div>' +
    rules.map(r => '<div class="small muted">' + esc(r) + '</div>').join("") + '</div></div>' + (i < n - 1 ? '<div class="wf-arrow" aria-hidden="true">↓</div>' : "");
}

function wfReadOnly(entity) {
  const wf = E.workflowFor(entity, db.workflows);
  return '<section class="card wf-ro"><h3>' + esc(E.ENTITIES[entity].name) + ' approval path</h3>' + wfPreviewLine(wf, entity) +
    '<div class="wf-steps">' + wf.steps.map((s, i) => wfStepSummary(s, i, wf.steps.length, entity)).join("") + '</div>' +
    wf.steps.map((s, i) => stepFlags(s, i, entity)).join("") +
    '<div class="small muted">Only Admins can change approval workflows.</div></section>';
}

// Problems with a step's approvers: deactivated, lost Bills access, unmatched old ids, bots with no delivery.
function stepFlags(s, i, entity) {
  const flags = [];
  for (const a of s.approvers) {
    const prob = E.personProblem(a);
    if (prob) flags.push(E.approverName(a) + " " + prob + ". Replace them.");
  }
  if (!s.approvers.length) flags.push("No approver is picked for this step.");
  const dir = E.liveDirectory();
  if (dir) for (const x of dir.issues || []) if (x.entity === entity && x.step === i && x.bot) flags.push(x.message);
  if (!flags.length) return "";
  return '<div class="errbox wf-flag"><b>Needs attention:</b><ul>' + flags.map(f => '<li>' + esc(f) + '</li>').join("") + '</ul></div>';
}

function botDeliveryText(status) {
  return status === "webhook" ? "Sent to the bot's webhook" : status === "queue" ? "The bot picks bills up from its queue"
    : status === "webhook-missing-url" ? "Webhook chosen, but no webhook address is saved yet. Add it below."
    : status === "queue-missing-secret" ? "Queue chosen, but the bot's decision secret is not set yet"
    : "No delivery method configured – bills will not reach this bot";
}

// Admin-only: how each bot approver receives bills. Addresses and secrets live in Script Properties, not here.
function botHandoffPanel() {
  const dir = E.liveDirectory();
  const bots = dir && Array.isArray(dir.bots) ? dir.bots : [];
  if (!bots.length) return "";
  return '<section class="card wf-bots"><div class="sec-h"><h3>Bot approvers</h3></div>' +
    '<p class="small muted">A bot receives bills waiting on its step by webhook, or picks them up from its queue, then approves or rejects with its own secret. To connect a webhook, choose Webhook and save the bot\'s webhook address and sender secret here.</p>' +
    bots.map(b => '<div class="field"><span class="fl">' + esc(b.name) + ' <span class="muted small">id ' + esc(b.id) + '</span></span>' +
      '<select class="inp" data-botdelivery="' + esc(b.id) + '" aria-label="Delivery for ' + esc(b.name) + '">' +
      [["none", "No delivery"], ["webhook", "Webhook"], ["queue", "Queue (bot checks for bills)"]].map(([v, t]) => '<option value="' + v + '"' + (b.delivery === v ? " selected" : "") + '>' + t + '</option>').join("") + '</select>' +
      '<span class="hint' + (b.status === "webhook" || b.status === "queue" ? "" : " bad") + '">' + esc(botDeliveryText(b.status)) + (b.usesLegacyEvanWebhook ? " (using the older Evan webhook address)" : "") + '</span>' +
      '<div class="bot-webhook" data-botwebhook="' + esc(b.id) + '">' +
      '<label class="fl" for="botUrl-' + esc(b.id) + '">Webhook address</label>' +
      '<input class="inp" type="url" id="botUrl-' + esc(b.id) + '" data-boturl="' + esc(b.id) + '" placeholder="' + (b.hasWebhook && !b.usesLegacyEvanWebhook ? "Saved – enter a new address to replace it" : "https://…") + '" autocomplete="off">' +
      '<label class="fl" for="botKey-' + esc(b.id) + '">Sender secret <span class="muted small">(optional)</span></label>' +
      '<input class="inp" type="password" id="botKey-' + esc(b.id) + '" data-botkey="' + esc(b.id) + '" placeholder="' + (b.hasSenderKey ? "Saved – enter a new secret to replace it" : "Sender secret from the bot's webhook") + '" autocomplete="new-password">' +
      '<div class="small muted">' + (b.hasSenderKey ? "A sender secret is saved." : "No sender secret saved.") + '</div>' +
      '<button type="button" class="btn small" data-botsave="' + esc(b.id) + '">Save webhook</button></div></div>').join("") +
    '</section>';
}

function wfStepCard(s, i, n, entity) {
  const choices = E.approverChoices(entity);
  const last = i === n - 1;
  return '<section class="card wf-step" data-step="' + i + '">' +
    '<div class="wf-step-h"><div class="wf-num">' + (i + 1) + '</div>' +
      '<input class="inp wf-name" data-wf="name" data-i="' + i + '" value="' + esc(s.name) + '" placeholder="Step name" aria-label="Step ' + (i + 1) + ' name" maxlength="40">' +
      '<div class="wf-tools">' +
        '<button type="button" class="iconbtn wf-tool" data-act="wfUp" data-i="' + i + '" aria-label="Move step ' + (i + 1) + ' up"' + (i === 0 ? " disabled" : "") + '>↑</button>' +
        '<button type="button" class="iconbtn wf-tool" data-act="wfDown" data-i="' + i + '" aria-label="Move step ' + (i + 1) + ' down"' + (last ? " disabled" : "") + '>↓</button>' +
        '<button type="button" class="iconbtn wf-tool danger" data-act="wfRemove" data-i="' + i + '" aria-label="Remove step ' + (i + 1) + '"' + (n <= 1 ? " disabled" : "") + '>' + icon("x") + '</button>' +
      '</div></div>' +
    (last ? '<div class="small muted wf-final">Final step – its approval makes the bill Ready to Pay (or Paid if already paid).</div>' : "") +
    '<div class="field"><span class="fl">Who approves</span><div class="wf-approvers">' +
      choices.map(uid => '<label class="check wf-appr"><input type="checkbox" data-wfappr="' + i + '" data-uid="' + uid + '"' + (s.approvers.some(a => E.samePerson(a, uid)) ? " checked" : "") + '><span>' + esc(E.approverLabel(uid)) + '</span></label>').join("") +
      s.approvers.filter(a => !choices.some(uid => E.samePerson(a, uid))).map(a => '<label class="check wf-appr wf-missing"><input type="checkbox" data-wfappr="' + i + '" data-uid="' + esc(a) + '" checked><span>' + esc(E.approverLabel(a)) + ' <em>(' + esc(E.personProblem(a) || "not available for this company") + ')</em></span></label>').join("") +
    '</div>' + stepFlags(s, i, entity) +
    '</div></div>' +
    '<div class="field"><span class="fl">Approval mode</span><div class="seg wide tiny">' +
      '<button type="button" class="' + (s.mode !== "all" ? "on" : "") + '" data-wfmode="any" data-i="' + i + '">Any one</button>' +
      '<button type="button" class="' + (s.mode === "all" ? "on" : "") + '" data-wfmode="all" data-i="' + i + '">All must approve</button></div></div>' +
    (last ? "" :
      '<div class="field"><span class="fl">Skip this step when the payee is</span><input class="inp" data-wf="skip" data-i="' + i + '" value="' + esc(s.skipVendors.join(", ")) + '" placeholder="e.g. Abbey Brenneman, Chad Brenneman" aria-label="Step ' + (i + 1) + ' skip payees"><span class="hint">Separate names with commas. Leave blank for no skip.</span></div>' +
      '<label class="switchrow wf-skipself"><span><span><b>Skip if the submitter is the approver here</b><em>e.g. a GM submitting their own bill</em></span></span><input type="checkbox" class="switch" data-wfskipself="' + i + '"' + (s.skipIfSubmitterIsApprover ? " checked" : "") + '></label>') +
    '</section>';
}

function viewWorkflows() {
  const u = me();
  const admin = canEditWf();
  const allowed = E.allowedEntities(u);
  if (!wfEntity || !allowed.includes(wfEntity)) wfEntity = allowed[0];
  const entity = wfEntity;
  const picker = allowed.length > 1
    ? '<div class="chips-scroll wf-ents">' + allowed.map(id => '<button class="chipbtn' + (entity === id ? " on" : "") + '" data-wfent="' + id + '">' + esc(E.ENTITIES[id].short) + '</button>').join("") + '</div>'
    : '<div class="chips-scroll wf-ents"><span class="chip ent-' + entity + ' static-ent">' + esc(E.ENTITIES[entity].name) + '</span></div>';
  const head = '<h2 class="pt">Approval workflows</h2>' + alertsTabs();
  if (!admin) {
    return '<div class="bills-page">' + head + '<p class="sub">How bills at your company get approved.</p>' + picker + wfReadOnly(entity) + '</div>';
  }
  const d = ensureDraft(entity);
  const n = d.steps.length;
  const inflight = db.bills.filter(b => b.entity === entity && E.isPending(b)).length;
  return '<div class="bills-page">' + head +
    '<p class="sub">Set the approval steps for each company and who approves at each step. New bills follow the saved workflow; bills already in approval keep the steps they started with.</p>' + picker +
    '<section class="card wf-top"><div class="sec-h"><h3>' + esc(E.ENTITIES[entity].name) + '</h3><span class="pill ' + (isDefaultWf(entity) ? "soft" : "info") + '">' + (isDefaultWf(entity) ? "Default" : "Customized") + '</span></div>' +
      wfPreviewLine(d, entity) + (wfChanged(entity) ? '<div class="small wf-unsaved">Unsaved changes</div>' : "") + '</section>' +
    '<div class="wf-steps">' + d.steps.map((s, i) => wfStepCard(s, i, n, entity) + (i < n - 1 ? '<div class="wf-arrow" aria-hidden="true">↓</div>' : "")).join("") + '</div>' +
    '<section class="card wf-add"><div class="fl">Add a step <span class="muted small">(goes just before the final step – use ↑ ↓ to move it)</span></div><div class="wf-add-chips">' +
      '<button type="button" class="pchip" data-act="wfAdd" data-tpl="custom">+ Add step</button></div>' +
      '<div class="small muted">Give the step any name, then tick who approves it. Approvers are the active people and bots who have Bills for this company.</div></section>' +
    botHandoffPanel() +
    (wfErrors.length ? '<div class="errbox" id="wfErr"><b>Can\'t save yet:</b><ul>' + wfErrors.map(x => '<li>' + esc(x) + '</li>').join("") + '</ul></div>' : "") +
    '<div class="wf-save"><button class="btn primary big" data-act="wfSave">Save Workflow</button>' +
      '<div class="wf-save-links"><button type="button" class="linklike" data-act="wfReset">Reset to default</button>' +
      (wfChanged(entity) ? '<button type="button" class="linklike" data-act="wfDiscard">Discard changes</button>' : "") + '</div>' +
      (inflight ? '<div class="small muted center">' + inflight + ' ' + esc(E.ENTITIES[entity].short) + ' bill' + (inflight === 1 ? "" : "s") + ' in approval keep' + (inflight === 1 ? "s" : "") + ' the steps from when ' + (inflight === 1 ? "it was" : "they were") + ' submitted.</div>' : "") +
    '</div></div>';
}

function refreshWfPreview() {
  const box = byId("wfPreview");
  if (!box || !wfDraft) return;
  const tmp = document.createElement("div"); tmp.innerHTML = wfPreviewLine(wfDraft, wfDraftEntity);
  box.replaceWith(tmp.firstElementChild);
  const top = root.querySelector(".wf-top");
  if (top && !top.querySelector(".wf-unsaved") && wfChanged(wfDraftEntity)) top.insertAdjacentHTML("beforeend", '<div class="small wf-unsaved">Unsaved changes</div>');
}

function wfAddStep(tpl) {
  const d = ensureDraft(wfDraftEntity);
  const step = { id: E.newStepId(), name: "", approvers: [], mode: "any", skipVendors: [], skipIfSubmitterIsApprover: true };
  const at = Math.max(0, d.steps.length - 1);
  d.steps.splice(at, 0, step);
  wfErrors = [];
  render();
  const el = root.querySelector('.wf-name[data-i="' + at + '"]');
  if (el) el.focus();
  else if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
}
function wfMove(i, dir) {
  const d = ensureDraft(wfDraftEntity);
  const j = i + dir;
  if (j < 0 || j >= d.steps.length) return;
  [d.steps[i], d.steps[j]] = [d.steps[j], d.steps[i]];
  render();
}

// ---------- mark paid modal ----------
function openPaidModal(id) {
  const b = db.get(id);
  const accts = DEMO_ACCOUNTS[b.entity] || [];
  const wrap = document.createElement("div");
  wrap.className = "bills-modal-bg"; wrap.id = "paidModal";
  wrap.innerHTML = '<div class="bills-modal" role="dialog" aria-modal="true" aria-label="Mark paid"><div class="sec-h"><h3>Mark ' + esc(b.id) + ' paid</h3><button class="iconbtn" data-act="closePaid" aria-label="Close">' + icon("x") + '</button></div>' +
    '<div class="small muted">' + esc(b.vendorName) + ' · ' + money(b.amount) + '</div>' +
    field("Payment method", '<select class="inp" id="mp_method"><option value="">Choose…</option>' + E.PAYMENT_METHODS.map(x => '<option>' + x + '</option>').join("") + '</select>', "", true) +
    field("Paid from account / card", '<select class="inp" id="mp_account"><option value="">Choose…</option>' + accts.map(x => '<option>' + esc(x) + '</option>').join("") + '</select>', "", true) +
    '<div class="two">' + field("Payment date", '<input class="inp" type="date" id="mp_date" value="' + todayISO() + '">', "", true) + field("Check # / confirmation", '<input class="inp" id="mp_ref">', "", true) + '</div>' +
    '<div class="field"><span class="fl">Photo of check (optional)</span><label class="drop">' + icon("upload") + '<span>Add photo</span><input type="file" accept="image/*,application/pdf" id="mp_photo" hidden></label><div id="mp_photoName" class="small muted"></div></div>' +
    '<div id="mp_err" class="bad-t small"></div>' +
    '<button class="btn primary big" data-act="confirmPaid" data-id="' + esc(b.id) + '">Save payment</button></div>';
  root.appendChild(wrap);
}
let paidPhoto = null;

// ---------- files ----------
function readFile(file) {
  return new Promise(res => {
    if (file.size > 4 * 1024 * 1024) { toast("That file is over 4 MB – please use a smaller photo or PDF.", "bad"); return res(null); }
    const r = new FileReader();
    r.onload = () => res({ name: file.name, type: file.type, dataUrl: r.result });
    r.onerror = () => res({ name: file.name, type: file.type, dataUrl: "" });
    r.readAsDataURL(file);
  });
}

function matchHtml(m) {
  return '<div class="match ' + m.status + '" data-key="' + esc(m.status + "|" + (m.suggestion || "")) + '">' + (m.status === "match" ? icon("check") : icon("warn")) + '<span>' + esc(m.message) + (form.vendorName ? ' <span class="muted">(entered: ' + esc(form.vendorName) + ')</span>' : "") + '</span>' +
    (m.status === "mismatch" ? '<button type="button" class="btn small primary" data-act="matchW9" data-name="' + esc(m.suggestion) + '">Match to W-9 Name</button>' : "") + '</div>';
}
function updateMatchBox() {
  const box = root.querySelector(".w9 .match");
  if (!box) { render(); return; }
  const m = E.w9NameMatch(form.vendorName, form.w9.line1, form.w9.line2);
  if (box.dataset.key === m.status + "|" + (m.suggestion || "")) return;
  const tmp = document.createElement("div");
  tmp.innerHTML = matchHtml(m);
  box.replaceWith(tmp.firstElementChild);
}
function setPath(obj, path, val) { const ks = path.split("."); let o = obj; for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]]; o[ks[ks.length - 1]] = val; }

// ---------- submit ----------
function buildBillFromForm() {
  syncReimbursement();
  const b = structuredClone(form);
  delete b.errors; delete b.showErrors;
  delete b.reimbursingForOther; delete b.reimbursingPick; delete b.reimbursingOtherName;
  if (b.shortcut === "reimbursement" && !b.employeeName && b.vendorName) b.employeeName = b.vendorName;
  b.amount = E.round2(String(b.amount).replace(/[^0-9.]/g, ""));
  if (b.splitPreset && E.presetSplitAvailable(b.entity, b.shortcut, b.cifnSplitOn)) {
    b.splits = E.recalcPresetSplit(b);
    b.splitMode = "percent";
    b.storeClass = "";
  } else if (b.shortcut === "split") {
    const v = E.validateSplits(b.splits, b.amount, b.splitMode);
    b.splits = b.splits.map((s, i) => ({ storeClass: s.storeClass, value: s.value, amount: v.amounts[i] ? v.amounts[i].amount : 0 }));
  } else { b.splits = []; b.splitPreset = null; }
  if (b.shortcut === "receipt") b.alreadyPaid = true;
  if (b.shortcut === "cifn") b.alreadyPaid = b.paymentChoice === "store_check";
  if (!b.alreadyPaid) b.payment = null;
  if (!b.intercompanyOn) b.intercompany = { otherEntity: "" };
  if (!(b.w9 && b.w9.file)) b.w9 = null;
  const v = currentVendor();
  b.vendorW9OnFile = !!(v && v.w9OnFile);
  if (!b.account) b.account = (v && v.account) || "";
  b.id = null;
  b.audit = [];
  return b;
}

function doSubmit() {
  const b = buildBillFromForm();
  const res = E.validateBill(b, { vendor: currentVendor(), existing: db.bills });
  if (!res.ok) { form.showErrors = true; form.errors = res.errors; render(); const eb = byId("errbox"); if (eb) eb.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
  b.id = db.nextId();
  const submitted = E.submitBill(b, db.role, undefined, db.workflows);
  db.upsert(submitted);
  if (b.newVendor) db.addVendor({ id: "n" + Date.now(), entity: b.entity, name: b.vendorName, address: b.vendorAddress, w9OnFile: !!(b.w9 && b.w9.file), eligible1099: !!b.newVendor1099 });
  const step = E.currentStep(submitted);
  linkCard = { id: submitted.id, plan: E.notificationPlan(submitted, db.prefs), message: submitted.id + " submitted. Next: " + stepName(step) + " by " + E.waitingNames(submitted) + "." };
  form = null;
  go(billHref("approve", submitted.id));
}

function decide(id, approve) {
  const b = db.get(id);
  const c = (byId("decisionComment") || {}).value || "";
  try {
    const nb = approve ? E.approveBill(b, db.role, c) : E.rejectBill(b, db.role, c);
    db.upsert(nb);
    if (!approve) { linkCard = { id, message: id + " was rejected. " + who(b.submittedBy) + " will be told why." , plan: [] }; }
    else {
      const step = E.currentStep(nb);
      if (step && nb.stepIndex === b.stepIndex) linkCard = { id, plan: E.notificationPlan(nb, db.prefs), message: id + " approved at " + stepName(step) + ". " + E.stepProgressText(nb) + "." };
      else if (step) linkCard = { id, plan: E.notificationPlan(nb, db.prefs), message: id + " approved. Next: " + stepName(step) + " by " + E.waitingNames(nb) + "." };
      else if (nb.status === "paid") linkCard = { id, plan: [], message: id + " fully approved. It was already paid, so it skipped Ready to Pay and went straight to Paid. It's now in Evan's bookkeeper queue." };
      else linkCard = { id, plan: [], message: id + " fully approved and is now Ready to Pay. It's now in Evan's bookkeeper queue." };
    }
    render(); window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (e) { toast(e.message, "bad"); }
}

// ---------- render ----------
function render() {
  if (!root) return;
  let page = root.querySelector(".bills-body");
  if (!page) { root.textContent = ""; page = document.createElement("div"); page.className = "bills-body"; root.appendChild(page); }
  if (isLive() && db.authStatus !== "authenticated") {
    page.innerHTML = '<h1>Bills</h1>' + viewAuthGate();
    return;
  }
  const r = current;
  let body = "";
  if (r.view === "new") body = viewNew();
  else if (r.view === "bill") body = viewBill(r.id);
  else if (r.view === "approve") body = viewApprove(r.id);
  else if (r.view === "approvals") body = viewApprovals();
  else if (r.view === "books") body = viewBooks();
  else if (r.view === "alerts") body = viewAlerts(r.tab);
  else body = viewHome();
  const active = document.activeElement;
  const focusId = active && root.contains(active) ? active.id : "";
  const caret = active && active.selectionStart;
  page.innerHTML = '<h1>Bills</h1>' + demoBar() + sectionTabs(r.view) + body;
  if (focusId) { const el = byId(focusId); if (el) { el.focus(); try { if (caret != null) el.setSelectionRange(caret, caret); } catch {} } }
}

// ---------- events ----------
async function onChange(ev) {
  const t = ev.target;
  if (t.dataset && t.dataset.botdelivery !== undefined && canEditWf()) {
    const res = await db.saveBotHandoff(t.dataset.botdelivery, t.value);
    if (res && res.ok) { await db.pull(true); toast("Bot delivery saved"); }
    else toast("Bot delivery was not saved. " + ((res && (res.message || res.error)) || "Check your connection."), "bad");
    render(); return;
  }
  if (t.id === "roleSel") {
    db.setRole(t.value); linkCard = null; wfDraft = null; wfEntity = null;
    entityFilter = E.clampEntity(db.role, entityFilter, true);
    if (form) {
      form.submittedBy = db.role;
      const sc = E.SHORTCUTS[form.shortcut];
      const ok = E.allowedEntities(db.role).filter(id => !sc || sc.entities.includes(id));
      if (ok.length && !ok.includes(form.entity)) switchFormEntity(ok[0]);
      else if (!form.storeClass) form.storeClass = E.defaultClassFor(db.role, form.entity);
      syncReimbursement();
    }
    render(); return;
  }
  if (t.dataset && t.dataset.file && form) {
    const f = t.files && t.files[0]; if (!f) return;
    const data = await readFile(f); if (!data) return;
    if (t.dataset.file === "attachment") form.attachment = data;
    else if (t.dataset.file === "w9") form.w9.file = data;
    else if (t.dataset.file === "check") form.payment.photo = data;
    render(); return;
  }
  if (t.id === "mp_photo") { const f = t.files && t.files[0]; paidPhoto = f ? await readFile(f) : null; const n = byId("mp_photoName"); if (n) n.textContent = paidPhoto ? paidPhoto.name : ""; return; }
  if (t.dataset && t.dataset.wf && wfDraft && canEditWf()) {
    const i = +t.dataset.i;
    if (t.dataset.wf === "skip") { wfDraft.steps[i].skipVendors = t.value.split(",").map(x => x.trim()).filter(Boolean); }
    else wfDraft.steps[i].name = t.value;
    wfErrors = []; refreshWfPreview(); render(); return;
  }
  if (t.dataset && t.dataset.wfappr !== undefined && wfDraft && canEditWf()) {
    const st = wfDraft.steps[+t.dataset.wfappr], uid = t.dataset.uid;
    if (t.checked && !st.approvers.some(x => E.samePerson(x, uid))) st.approvers.push(uid);
    if (!t.checked) st.approvers = st.approvers.filter(x => !E.samePerson(x, uid));
    wfErrors = []; render(); return;
  }
  if (t.dataset && t.dataset.wfskipself !== undefined && wfDraft && canEditWf()) { wfDraft.steps[+t.dataset.wfskipself].skipIfSubmitterIsApprover = t.checked; render(); return; }
  if (t.dataset && t.dataset.reimbpick !== undefined && form) { form.reimbursingPick = t.value; syncReimbursement(); render(); if (form.reimbursingPick === E.REIMBURSE_OTHER) { const o = byId("reimbOtherName"); if (o) o.focus(); } return; }
  if (t.dataset && t.dataset.pref !== undefined) {
    const p = Object.assign({ emailOn: false, email: "", smsOn: false, phone: "", digest: false }, db.prefs[db.role]);
    p[t.dataset.pref] = t.type === "checkbox" ? t.checked : t.value.trim();
    db.setPrefs(db.role, p); if (t.type === "checkbox") render(); else { const s = root.querySelector(".summary-chip b"); if (s) s.textContent = E.channelLabel(E.resolveChannels(p)); }
    toast("Saved"); return;
  }
  if (!form) return;
  if (t.dataset && t.dataset.f) {
    setPath(form, t.dataset.f, t.type === "checkbox" ? t.checked : t.value);
    if (t.dataset.f === "intercompanyOn" && !t.checked) form.intercompany.otherEntity = "";
    if (t.tagName === "SELECT" || t.type === "checkbox" || t.type === "date") render();
    else if (["amount", "invoiceNumber", "vendorName", "invoiceDate"].includes(t.dataset.f)) { if (t.dataset.f === "amount") syncPreset(); render(); }
    return;
  }
  if (t.dataset && t.dataset.custompct !== undefined) { setCustomPct(t.value); render(); return; }
  if (t.dataset && t.dataset.w9check) { form.w9.checks[t.dataset.w9check] = t.checked; render(); return; }
  if (t.dataset && t.dataset.split !== undefined) { form.splits[+t.dataset.split][t.dataset.k] = t.value; render(); }
}

function onInput(ev) {
  const t = ev.target;
  if (t.dataset && t.dataset.wf === "name" && wfDraft && canEditWf()) { wfDraft.steps[+t.dataset.i].name = t.value; wfErrors = []; refreshWfPreview(); return; }
  if (t.dataset && t.dataset.wf === "skip" && wfDraft && canEditWf()) { wfDraft.steps[+t.dataset.i].skipVendors = t.value.split(",").map(x => x.trim()).filter(Boolean); return; }
  if (t.id === "vendorSearch") { vendorQuery = t.value; const pos = t.selectionStart; render(); const s = byId("vendorSearch"); if (s) { s.focus(); s.setSelectionRange(pos, pos); } return; }
  if (!form) return;
  if (t.dataset && t.dataset.reimbother !== undefined) {
    form.reimbursingOtherName = t.value; syncReimbursement();
    // Keep the approval-path preview current without re-rendering (which would drop focus).
    const rp = root.querySelector(".route");
    if (rp) { const tmp = document.createElement("div"); tmp.innerHTML = routePreview(); rp.replaceWith(tmp.firstElementChild); }
    return;
  }
  if (t.dataset && t.dataset.f && t.type !== "checkbox") setPath(form, t.dataset.f, t.value);
  if (t.dataset && /^w9\.line/.test(t.dataset.f || "") && form.w9 && form.w9.file) updateMatchBox();
  if (t.dataset && t.dataset.split !== undefined) form.splits[+t.dataset.split][t.dataset.k] = t.value;
  if (t.dataset && t.dataset.f === "amount" && presetOn()) { syncPreset(); refreshPresetPreview(); }
  if (t.dataset && t.dataset.custompct !== undefined) { setCustomPct(t.value); refreshPresetPreview(); }
}

function setCustomPct(v) {
  if (!form || !form.splitPreset) return;
  form.splitPreset.pctA = v;
  form.splitPreset.custom = true;
  syncPreset();
}
function refreshPresetPreview() {
  if (!presetOn()) return;
  const lines = form.splits;
  const amt = parseAmount(form.amount);
  const pv = byId("presetPreview");
  if (pv) pv.innerHTML = presetPreviewHtml(lines, amt);
  const lab = root.querySelector("#presetDetail .preset-label b");
  if (lab && lines.length === 2) lab.textContent = lines[0].pct + "% " + E.shortClass(lines[0].storeClass) + " / " + lines[1].pct + "% " + E.shortClass(lines[1].storeClass);
  const hint = root.querySelector("#presetDetail .custom-pct .muted");
  if (hint && lines.length === 2) hint.textContent = E.shortClass(lines[1].storeClass) + " gets " + lines[1].pct + "%";
}

function switchFormEntity(id) {
  form.entity = id; form.vendorId = ""; form.vendorName = ""; form.vendorAddress = ""; form.newVendor = false;
  syncReimbursement();
  form.storeClass = (E.ENTITIES[id] && E.ENTITIES[id].qbClass) || E.defaultClassFor(me(), id); form.splitPreset = null; form.splitOn = false; form.cifnSplitOn = false;
  if (form.shortcut === "split") form.splits = [{ storeClass: "", value: "" }, { storeClass: "", value: "" }];
}

async function onClick(ev) {
  const el = ev.target.closest("button, a, [data-act]");
  if (!el) return;
  const d = el.dataset || {};
  if (d.alertstab) { alertsTab = d.alertstab; if (current.tab) { current = { view: "alerts" }; history.replaceState(null, "", "#/bills/alerts"); } render(); return; }
  if (d.wfent) { wfEntity = d.wfent; wfDraft = null; render(); return; }
  if (d.wfmode && wfDraft && canEditWf()) { wfDraft.steps[+d.i].mode = d.wfmode === "all" ? "all" : "any"; render(); return; }
  if (d.filter) { listFilter = d.filter; render(); return; }
  if (d.entity) { entityFilter = d.entity; render(); return; }
  if (d.book) { bookSel = d.book; render(); return; }
  if (d.shortcut) { form = blankForm(d.shortcut); vendorQuery = ""; vendorOpen = false; syncReimbursement(); render(); window.scrollTo(0, 0); return; }
  if (d.ent && form) { if (E.canAccessEntity(me(), d.ent)) switchFormEntity(d.ent); render(); return; }
  if (d["class"] && form) { form.storeClass = d["class"]; form.splitPreset = null; form.splitOn = false; if (form.shortcut === "split") form.splits = [{ storeClass: "", value: "" }, { storeClass: "", value: "" }]; render(); return; }
  if (d.preset && form) {
    if (d.preset === "manual") { form.splitPreset = null; form.splitOn = false; if (!form.splits || form.splits.length < 2) form.splits = [{ storeClass: "", value: "" }, { storeClass: "", value: "" }]; render(); return; }
    const prev = form.splitPreset || {};
    if (d.preset === "custom") form.splitPreset = { pctA: prev.pctA != null && prev.custom ? prev.pctA : (prev.pctA != null ? prev.pctA : 60), swapped: !!prev.swapped, custom: true };
    else form.splitPreset = { pctA: Number(d.preset), swapped: !!prev.swapped, custom: false };
    form.storeClass = "";
    syncPreset(); render();
    if (d.preset === "custom") { const c = byId("splitCustomPct"); if (c) { c.focus(); c.select(); } }
    return;
  }
  if (d.rtype && form) { form.reimbursementType = d.rtype; render(); return; }
  if (d.splitmode && form) { form.splitMode = d.splitmode; render(); return; }
  if (d.splitdel !== undefined && form) { form.splits.splice(+d.splitdel, 1); render(); return; }
  if (d.vendor && form) { const v = db.vendors.find(x => x.id === d.vendor); if (v) { form.vendorId = v.id; form.vendorName = v.name; form.vendorAddress = v.address || ""; form.newVendor = false; if (form.shortcut === "reimbursement" && !form.employeeName) form.employeeName = v.name; } vendorOpen = false; vendorQuery = ""; render(); return; }
  if (d.paychoice && form) { form.paymentChoice = d.paychoice; form.alreadyPaid = d.paychoice === "store_check"; if (form.alreadyPaid && !form.payment.method) form.payment.method = "Store Hand-Written Check"; render(); return; }
  if (d.clearfile && form) { if (d.clearfile === "attachment") form.attachment = null; else if (d.clearfile === "w9") form.w9.file = null; else form.payment.photo = null; render(); return; }
  const act = d.act;
  if (!act) return;
  if (el.dataset && el.dataset.botsave !== undefined) {
    if (!canEditWf()) return;
    const id = el.dataset.botsave;
    const urlEl = (root || document).querySelector('[data-boturl="' + CSS.escape(id) + '"]');
    const keyEl = (root || document).querySelector('[data-botkey="' + CSS.escape(id) + '"]');
    const payload = { botId: id };
    if (urlEl && urlEl.value.trim()) payload.webhookUrl = urlEl.value.trim();
    if (keyEl && keyEl.value) payload.senderKey = keyEl.value;
    if (keyEl) keyEl.value = "";
    if (urlEl) urlEl.value = "";
    const res = await db.saveBotWebhook(payload);
    if (res && res.ok) { await db.pull(true); toast(res.status === "webhook" ? "Bot webhook saved" : "Saved, but this bot still has no usable webhook"); }
    else toast("Bot webhook was not saved. " + ((res && (res.message || res.error)) || "Check your connection."), "bad");
    render(); return;
  }
  if (act === "wfAdd" && canEditWf()) { wfAddStep(d.tpl); return; }
  if (act === "wfUp" && canEditWf()) { wfMove(+d.i, -1); return; }
  if (act === "wfDown" && canEditWf()) { wfMove(+d.i, 1); return; }
  if (act === "wfRemove" && wfDraft && canEditWf()) {
    if (wfDraft.steps.length <= 1) { toast("A workflow needs at least one step.", "bad"); return; }
    const nm = wfDraft.steps[+d.i].name || "this step";
    if (!confirm("Remove “" + nm + "” from the " + E.ENTITIES[wfDraftEntity].short + " workflow?")) return;
    wfDraft.steps.splice(+d.i, 1); wfErrors = []; render(); return;
  }
  if (act === "wfSave" && wfDraft && canEditWf()) {
    const wf = E.normalizeWorkflow(wfDraft);
    const res = E.validateWorkflow(wf);
    if (!res.ok) { wfErrors = res.errors; render(); const eb = byId("wfErr"); if (eb) eb.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    db.setWorkflow(wfDraftEntity, wf); wfDraft = cloneWf(wf); wfErrors = [];
    render(); toast(E.ENTITIES[wfDraftEntity].short + " workflow saved"); return;
  }
  if (act === "wfReset" && canEditWf()) {
    const ent = wfEntity;
    if (!confirm("Reset the " + E.ENTITIES[ent].short + " workflow to the default?")) return;
    db.resetWorkflow(ent); wfDraft = null; wfErrors = []; render(); toast(E.ENTITIES[ent].short + " workflow reset to default"); return;
  }
  if (act === "retryAuth") { load(false); render(); return; }
  if (act === "wfDiscard" && canEditWf()) { wfDraft = null; wfErrors = []; render(); return; }
  if (act === "backShortcut") { form = null; render(); return; }
  if (act === "reimbOther" && form) { form.reimbursingForOther = true; form.reimbursingPick = ""; syncReimbursement(); render(); return; }
  if (act === "reimbMe" && form) { form.reimbursingForOther = false; form.reimbursingPick = ""; form.reimbursingOtherName = ""; syncReimbursement(); render(); return; }
  if (act === "changeVendor") { vendorOpen = true; render(); setTimeout(() => { const s = byId("vendorSearch"); if (s) s.focus(); }, 0); return; }
  if (act === "newVendor" && form) { form.newVendor = true; form.vendorId = ""; form.vendorName = vendorQuery; form.vendorAddress = ""; vendorOpen = true; render(); return; }
  if (act === "matchW9" && form) { form.vendorName = d.name; if (form.shortcut === "reimbursement") form.employeeName = d.name; const v = db.vendorsFor(form.entity).find(x => E.normalizeName(x.name) === E.normalizeName(d.name)); if (v) { form.vendorId = v.id; form.newVendor = false; if (v.address) form.vendorAddress = v.address; } render(); return; }
  if (act === "splitSwap" && form && form.splitPreset) { form.splitPreset.swapped = !form.splitPreset.swapped; syncPreset(); render(); return; }
  if (act === "cifnSplitOn" && form) { form.cifnSplitOn = true; render(); return; }
  if (act === "cifnSplitOff" && form) { form.cifnSplitOn = false; form.splitPreset = null; form.splitOn = false; form.splits = []; render(); return; }
  if (act === "splitAdd" && form) { form.splits.push({ storeClass: "", value: "" }); render(); return; }
  if (act === "sampleFile" && form) { form.attachment = demoDoc("Sample " + (form.shortcut === "reimbursement" ? "Receipt" : "Invoice"), [form.vendorName || "Sample vendor", "Amount " + money(form.amount || 0)]); render(); return; }
  if (act === "submit") { doSubmit(); return; }
  if (act === "approve") { decide(d.id, true); return; }
  if (act === "reject") { decide(d.id, false); return; }
  if (act === "copyLink") { copyText(d.link); return; }
  if (act === "dismissLink") { linkCard = null; render(); return; }
  if (act === "resetDemo") { if (confirm("Reset the demo back to the sample bills?")) { db.reset(); linkCard = null; render(); toast("Demo reset"); } return; }
  if (act === "openPaid") { paidPhoto = null; openPaidModal(d.id); return; }
  if (act === "closePaid") { const m = byId("paidModal"); if (m) m.remove(); return; }
  if (act === "confirmPaid") {
    const det = { method: byId("mp_method").value, account: byId("mp_account").value, date: byId("mp_date").value, ref: byId("mp_ref").value, photo: paidPhoto };
    try { const nb = E.markPaid(db.get(d.id), db.role, det, undefined, me()); db.upsert(nb); byId("paidModal").remove(); toast("Marked paid"); render(); }
    catch (e) { byId("mp_err").textContent = e.message; }
    return;
  }
  if (act === "copyJson") { const p = byId("jsonOut"); if (p) copyText(p.textContent); return; }
  if (act === "csv") {
    const rows = db.bills.filter(E.inBookkeeperQueue).map(E.evanPayload);
    const blob = new Blob([E.toCsv(rows)], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "b6-bookkeeper-queue.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return;
  }
  if (act === "webhook") {
    const q = db.bills.filter(E.inBookkeeperQueue);
    const sel = bookSel && q.find(b => b.id === bookSel) ? db.get(bookSel) : q[0];
    const wrap = document.createElement("div"); wrap.className = "bills-modal-bg"; wrap.id = "paidModal";
    wrap.innerHTML = '<div class="bills-modal" role="dialog" aria-label="Webhook preview"><div class="sec-h"><h3>Webhook test preview</h3><button class="iconbtn" data-act="closePaid" aria-label="Close">' + icon("x") + '</button></div>' +
      '<p class="small muted">When the private backend is connected, final approval sends this to Evan\'s queue automatically. Nothing is sent from the demo.</p>' +
      '<pre class="hook">POST (Evan Lorne webhook – URL kept in private Script Properties)\nContent-Type: application/json\nX-B6-Event: bill.final_approved\n\n' + esc(sel ? JSON.stringify({ event: "bill.final_approved", sent_at: new Date().toISOString(), bill: E.evanPayload(sel) }, null, 2) : "{}") + '</pre></div>';
    root.appendChild(wrap);
  }
}

// ---------- opening from the main app ----------
const REFRESH_MS = 60000;
let session = null;          // sign-in token the loaded bills belong to
let loadedAt = 0;

function load(quiet) {
  const opened = session;
  loadedAt = Date.now();
  // A background refresh waits for the next screen change if someone is typing.
  return db.pull(quiet).then(() => {
    if (session !== opened) return;
    const comment = byId("decisionComment");
    if (!quiet || !(isTyping() || (comment && comment.value))) render();
  });
}

export function openBills(host, route) {
  if (root !== host) {
    root = host;
    host.addEventListener("change", onChange);
    host.addEventListener("input", onInput);
    host.addEventListener("click", onClick);
    db.onAuthChange = () => render();
    db.onSaveError = why => toast("That change was not saved. " + why, "bad");
  }
  current = viewFromRoute(route);
  const paid = byId("paidModal");
  if (paid) paid.remove();
  const token = getHubToken();
  const fresh = session !== token;
  if (fresh) {
    resetBills();
    session = token;
    db.init();
  }
  render();
  if (!isLive()) return Promise.resolve();
  if (!fresh && db.authStatus === "loading") return Promise.resolve();
  // A saved copy from earlier in this tab is already on screen; refresh quietly.
  if (fresh && db.fromCache && db.authStatus === "authenticated") return load(true);
  if (fresh || db.authStatus !== "authenticated") return load(false);
  if (Date.now() - loadedAt > REFRESH_MS) return load(true);
  return Promise.resolve();
}

// Drop everything that belongs to the signed-in person.
export function resetBills() {
  session = null; loadedAt = 0;
  form = null; linkCard = null; listFilter = "all"; entityFilter = "all"; vendorQuery = ""; vendorOpen = false;
  bookSel = null; alertsTab = "notify"; wfEntity = null; wfDraft = null; wfDraftEntity = null; wfErrors = []; paidPhoto = null;
  db.clear();
  if (root) root.textContent = "";
}
