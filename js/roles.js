export const STORE_CHOICES = [
  { code: "WPR", label: "Pizza Ranch Wentzville", brand: "ranch" },
  { code: "CPR", label: "Pizza Ranch Cottleville", brand: "ranch" },
  { code: "WZ", label: "Ziggi's Wentzville", brand: "ziggis" },
  { code: "SPZ", label: "Ziggi's St. Peters", brand: "ziggis" },
];

// Store levels, lowest to highest. Admin is not a store level.
export const STORE_LEVELS = [
  { id: "team", label: "Team Member" },
  { id: "trainer", label: "Trainer" },
  { id: "manager", label: "Manager" },
  { id: "gm", label: "Senior Management" },
];

// Rank used for store levels. Creating a to-do still needs Manager or higher.
export const ROLE_RANK = {
  team: 1,
  trainer: 2,
  manager: 3,
  gm: 4,
  admin: 5,
};

// What each store level can do. Admin can do everything in ADMIN_CAPABILITIES.
//
// To let Team Member or Trainer use another feature later, add the capability
// name to that level here AND to LEVEL_CAPABILITIES_ in apps-script/Code.gs.
// tests/levels.test.js fails if the two lists drift.
// A store-scoped action also requires the capability at that store.
export const LEVEL_CAPABILITIES = {
  team: ["home", "links", "profile"],
  trainer: ["home", "links", "profile", "certs", "logs"],
  manager: ["home", "links", "profile", "certs", "certs.override", "certs.export", "audits", "todos", "logs", "logs.report", "sales", "inventory"],
  gm: ["home", "links", "profile", "certs", "certs.override", "certs.export", "audits", "todos", "people", "logs", "logs.report", "logs.edit", "sales", "bills", "inventory", "snapshots"],
};

export const ADMIN_CAPABILITIES = [
  "home", "links", "profile", "certs", "certs.override", "certs.export",
  "audits", "todos", "people",
  "builder", "pastdue", "certs.edit",
  "logs", "logs.report", "logs.edit", "sales", "bills", "inventory", "snapshots",
];

// Always on. A custom permission cannot take these away.
export const CORE_CAPABILITIES = ["home", "links", "profile"];

// Admin-only tools. Senior Management cannot grant or remove these.
export const ADMIN_ONLY_CAPABILITIES = ["builder", "pastdue", "certs.edit"];

export const TOGGLEABLE_CAPABILITIES = ADMIN_CAPABILITIES.filter((cap) => CORE_CAPABILITIES.indexOf(cap) === -1);

// Plain-language names for the Users screen. Never show the raw capability key.
export const CAPABILITY_COPY = {
  certs: { label: "Certifications", description: "Run and view certifications at their stores." },
  "certs.override": { label: "Override certification scores", description: "Mark a certification as passed after a retake." },
  "certs.export": { label: "Export certifications", description: "Save a certification as a Google Doc." },
  audits: { label: "Run audits", description: "Start and complete store audits." },
  todos: { label: "To-dos", description: "See and complete assigned to-dos, including repeating work and scheduled audits." },
  people: { label: "People", description: "Add and edit people, including custom permissions they are allowed to change." },
  logs: { label: "Checklists", description: "Fill out food-safety checklists." },
  "logs.report": { label: "Checklist history", description: "See completed checklists and follow-ups." },
  "logs.edit": { label: "Edit checklist templates", description: "Change food-safety checklist templates." },
  builder: { label: "Audit templates", description: "Edit scored audit checklists." },
  pastdue: { label: "Reports", description: "Open the Reports page." },
  "certs.edit": { label: "Manage certifications", description: "Edit certification templates and reported questions." },
  sales: { label: "Sales & Labor", description: "See daily and weekly sales, labor, and guest sentiment for their stores." },
  bills: { label: "Bills", description: "Submit, approve, and track bills and reimbursements for their stores." },
  inventory: { label: "Inventory / Order", description: "Count inventory and build truck orders for their stores." },
  snapshots: { label: "Store Snapshot", description: "Submit the weekly Store Snapshot for their stores." },
};

// Screens that need a capability. Home, Links, Settings, and password
// are open to anyone who can sign in.
export const SCREEN_CAPABILITIES = {
  templates: "audits",
  audit: "audits",
  todos: "audits",
  start: "audits",
  logs: "logs",
  "logs-fill": "logs",
  "logs-open": "logs",
  "logs-history": "logs.report",
  "logs-templates": "logs.edit",
  "logs-template": "logs.edit",
  "builder-checklists": "logs.edit",
  "builder-checklist": "logs.edit",
  certs: "certs",
  users: "people",
  builder: "builder",
  "builder-detail": "builder",
  pastdue: "pastdue",
  "cert-builder": "certs.edit",
  bills: "bills",
  inventory: "inventory",
};

const ROLE_LABELS = { admin: "Admin" };
STORE_LEVELS.forEach((level) => { ROLE_LABELS[level.id] = level.label; });

export function capabilityTable() {
  const levels = {};
  Object.keys(LEVEL_CAPABILITIES).forEach((level) => {
    levels[level] = LEVEL_CAPABILITIES[level].slice();
  });
  return { levels, admin: ADMIN_CAPABILITIES.slice() };
}

export function isAdmin(user) {
  return !!(user && (user.admin === true || String(user.role || "").toLowerCase() === "admin"));
}

export function roleLabel(role) {
  return ROLE_LABELS[String(role || "").toLowerCase()] || "";
}

export function roleRank(role) {
  return ROLE_RANK[String(role || "").toLowerCase()] || 0;
}

export function roleAtStore(user, store) {
  if (!user) return "";
  if (isAdmin(user)) return "admin";
  const code = String(store || "").toUpperCase();
  const roles = user.storeRoles && typeof user.storeRoles === "object" ? user.storeRoles : {};
  if (roles[code]) return String(roles[code] || "").toLowerCase();
  return String(user.role || "").toLowerCase();
}

export function rankAtStore(user, store) {
  return roleRank(roleAtStore(user, store));
}

function levelsHeld(user) {
  if (!user || typeof user !== "object") return [];
  if (user.storeRoles && typeof user.storeRoles === "object") {
    return Object.keys(user.storeRoles).map((code) => String(user.storeRoles[code] || "").toLowerCase());
  }
  const role = String(user.role || "").toLowerCase();
  return LEVEL_CAPABILITIES[role] ? [role] : [];
}

export function permissionList(raw) {
  if (raw == null || raw === "") return [];
  let list = raw;
  if (!Array.isArray(list)) {
    try { list = JSON.parse(String(raw)); } catch (err) {
      list = String(raw).split(/[,|;]+/);
    }
  }
  if (!Array.isArray(list)) return [];
  const seen = [];
  list.forEach((item) => {
    const cap = String(item || "").trim();
    if (cap && seen.indexOf(cap) === -1) seen.push(cap);
  });
  return seen;
}

// Repeating work used to be a separate "schedules" permission. Saved extras
// still grant To-dos. A saved removal of schedules does not take To-dos away.
// The Issues page is gone. A saved "issues" extra or removal is ignored so
// older user rows still load.
export function foldLegacyPermissionList(list, asRemoved) {
  const seen = [];
  (list || []).forEach((item) => {
    let cap = String(item || "").trim();
    if (cap === "issues") return;
    if (cap === "schedules") {
      if (asRemoved) return;
      cap = "todos";
    }
    if (cap && seen.indexOf(cap) === -1) seen.push(cap);
  });
  return seen;
}

export function canonicalCapability(cap) {
  return String(cap || "") === "schedules" ? "todos" : cap;
}

// CFO, bookkeeper and owner have Bills by default, like Admin and Senior Management.
// The main app has no such store level today; this applies if one of these is saved as a person's role.
export const BILLS_DEFAULT_ROLES = ["cfo", "bookkeeper", "owner"];
export function roleHasBillsByDefault(user) {
  return !!user && BILLS_DEFAULT_ROLES.indexOf(String(user.role || "").toLowerCase().trim()) !== -1;
}

export function baseCapabilities(user) {
  if (!user || typeof user !== "object") return [];
  const held = [];
  const add = (cap) => { if (held.indexOf(cap) === -1) held.push(cap); };
  if (isAdmin(user)) ADMIN_CAPABILITIES.forEach(add);
  else {
    levelsHeld(user).forEach((level) => {
      (LEVEL_CAPABILITIES[level] || []).forEach(add);
    });
    if (roleHasBillsByDefault(user)) add("bills");
  }
  return held;
}

export function normalizeOverrides(user, extraRaw, removedRaw) {
  const base = baseCapabilities(user);
  const extra = foldLegacyPermissionList(permissionList(extraRaw), false).filter((cap) => {
    return TOGGLEABLE_CAPABILITIES.indexOf(cap) !== -1 && base.indexOf(cap) === -1;
  });
  const removed = foldLegacyPermissionList(permissionList(removedRaw), true).filter((cap) => {
    return TOGGLEABLE_CAPABILITIES.indexOf(cap) !== -1 && base.indexOf(cap) !== -1;
  });
  return { extraPermissions: extra, removedPermissions: removed };
}

export function effectiveCapabilities(user) {
  if (!user || typeof user !== "object") return [];
  const overrides = normalizeOverrides(user, user.extraPermissions, user.removedPermissions);
  const held = baseCapabilities(user).slice();
  overrides.extraPermissions.forEach((cap) => {
    if (held.indexOf(cap) === -1) held.push(cap);
  });
  const next = held.filter((cap) => overrides.removedPermissions.indexOf(cap) === -1);
  CORE_CAPABILITIES.forEach((cap) => {
    if (baseCapabilities(user).indexOf(cap) !== -1 && next.indexOf(cap) === -1) next.push(cap);
  });
  return next;
}

export function hasCustomPermissions(user) {
  if (!user) return false;
  const overrides = normalizeOverrides(user, user.extraPermissions, user.removedPermissions);
  return overrides.extraPermissions.length > 0 || overrides.removedPermissions.length > 0;
}

export function grantableCapabilities(editor) {
  if (!editor) return [];
  if (editor.admin === true || isAdmin(editor)) return TOGGLEABLE_CAPABILITIES.slice();
  return TOGGLEABLE_CAPABILITIES.filter((cap) => {
    return ADMIN_ONLY_CAPABILITIES.indexOf(cap) === -1 && hasCapability(editor, cap);
  });
}

export function canCustomizePermissions(editor, person) {
  if (!editor) return false;
  if (editor.admin === true || isAdmin(editor)) return true;
  const grantable = Array.isArray(editor.grantablePermissions) ? editor.grantablePermissions : grantableCapabilities(editor);
  if (grantable.indexOf("people") === -1 && !hasCapability(editor, "people")) return false;
  if (person && (person.admin === true || isAdmin(person))) return false;
  const stores = editor.stores || [];
  const mine = stores.filter((store) => store && store.canEdit !== false).map((store) => String(store.code || "").toUpperCase());
  if (!person) return mine.length > 0 || stores.length === 0;
  const theirs = person.storeRoles && typeof person.storeRoles === "object" ? Object.keys(person.storeRoles) : [];
  if (!theirs.length && person.store) return true;
  return theirs.some((code) => mine.indexOf(String(code).toUpperCase()) !== -1);
}

export function permissionLocked(editor, person, cap) {
  if (CORE_CAPABILITIES.indexOf(cap) !== -1) return true;
  if (!editor || !(editor.admin === true || isAdmin(editor))) return false;
  if (!person || !editor.userId || String(editor.userId) !== String(person.userId)) return false;
  return cap === "people";
}

function baseHasCapability(user, cap) {
  if (isAdmin(user)) return ADMIN_CAPABILITIES.indexOf(cap) !== -1;
  if (levelsHeld(user).some((level) => (LEVEL_CAPABILITIES[level] || []).indexOf(cap) !== -1)) return true;
  return cap === "bills" && roleHasBillsByDefault(user);
}

export function hasCapability(user, cap) {
  if (!user || typeof user !== "object") return false;
  cap = canonicalCapability(cap);
  if (CORE_CAPABILITIES.indexOf(cap) !== -1 && baseHasCapability(user, cap)) return true;
  const overrides = normalizeOverrides(user, user.extraPermissions, user.removedPermissions);
  if (overrides.removedPermissions.indexOf(cap) !== -1) return false;
  if (overrides.extraPermissions.indexOf(cap) !== -1) return true;
  return baseHasCapability(user, cap);
}

export function hasCapabilityAtStore(user, store, cap) {
  if (!user) return false;
  cap = canonicalCapability(cap);
  if (!hasCapability(user, cap)) return false;
  if (isAdmin(user)) return true;
  const overrides = normalizeOverrides(user, user.extraPermissions, user.removedPermissions);
  const code = String(store || "").toUpperCase();
  const roles = user.storeRoles && typeof user.storeRoles === "object" ? user.storeRoles : {};
  const level = String(roles[code] || "").toLowerCase();
  if (overrides.extraPermissions.indexOf(cap) !== -1) return !!roles[code];
  if ((LEVEL_CAPABILITIES[level] || []).indexOf(cap) !== -1) return true;
  return false;
}

// Drink Quiz follows the store, not a permission. Keep these three in step with
// quizAccess_ in apps-script/Code.gs.
export function quizStoresFor(user) {
  if (!user) return [];
  const roles = user.storeRoles && typeof user.storeRoles === "object" ? user.storeRoles : {};
  return STORE_CHOICES.filter((store) => store.brand === "ziggis" && (isAdmin(user) || roles[store.code])).map((store) => store.code);
}

export function canUseDrinkQuiz(user) {
  return !!user && (isAdmin(user) || quizStoresFor(user).length > 0 || levelsHeld(user).indexOf("gm") !== -1);
}

// Team scores show only for Ziggi's stores where the person is Manager or higher.
export function quizTeamStoresFor(user) {
  return quizStoresFor(user).filter((code) => rankAtStore(user, code) >= ROLE_RANK.manager);
}

// Daily Recap is for Manager and up at a Ziggi's store, and Admins.
// Keep in step with recapStores_ in apps-script/Code.gs.
export function dailyRecapStoresFor(user) {
  if (!user) return [];
  return STORE_CHOICES.filter((store) => store.brand === "ziggis" && (isAdmin(user) ||
    (rankAtStore(user, store.code) >= ROLE_RANK.manager && hasCapabilityAtStore(user, store.code, "sales")))).map((store) => store.code);
}

// Store Snapshot is for Senior Management at their stores, Admins, and anyone
// given the Store Snapshot permission. Keep in step with snapshotStores_ in apps-script/Code.gs.
export function snapshotStoresFor(user) {
  if (!user) return [];
  return STORE_CHOICES.filter((store) => hasCapabilityAtStore(user, store.code, "snapshots")).map((store) => store.code);
}

// Admin Results: Admins see every store; Senior Management sees the stores they lead.
export function snapshotResultStoresFor(user) {
  if (!user) return [];
  const stores = snapshotStoresFor(user);
  if (isAdmin(user)) return stores;
  const roles = user.storeRoles && typeof user.storeRoles === "object" ? user.storeRoles : {};
  return stores.filter((code) => String(roles[code] || "").toLowerCase() === "gm");
}

export function canOpenScreen(user, name) {
  if (name === "snapshots") return snapshotStoresFor(user).length > 0;
  if (name === "daily-recap") return dailyRecapStoresFor(user).length > 0;
  if (name === "ziggis-quiz") return canUseDrinkQuiz(user);
  if (name === "news") {
    if (!user) return false;
    if (user.canSeeNews === true) return true;
    if (user.canSeeNews === false) return false;
    return isAdmin(user);
  }
  if (name === "funzone" || name === "handbook" || name === "social") return !!user;
  const cap = SCREEN_CAPABILITIES[name];
  if (!cap) return true;
  return hasCapability(user, cap);
}

export function storeRoleParts(user) {
  const roles = user && user.storeRoles && typeof user.storeRoles === "object" ? user.storeRoles : {};
  return STORE_CHOICES.filter((store) => roles[store.code]).map((store) => {
    const role = String(roles[store.code] || "").toLowerCase();
    return {
      code: store.code,
      brand: store.brand,
      role,
      text: store.code + ": " + (roleLabel(role) || role),
    };
  });
}

export function storeRoleSummary(user) {
  if (!user) return "";
  const parts = storeRoleParts(user).map((part) => part.text);
  if (isAdmin(user)) return parts.length ? ["Admin"].concat(parts).join(" · ") : "Admin";
  return parts.join(" · ");
}

export function canManagePeople(user) {
  return hasCapability(user, "people");
}

export function canUseCerts(user) {
  return hasCapability(user, "certs");
}

export function storeChoiceLabel(store) {
  if (!store) return "";
  const code = String(store.code || store || "").toUpperCase();
  const known = STORE_CHOICES.find((item) => item.code === code);
  const label = store.label || (known && known.label) || "";
  const role = String(store.role || "").toLowerCase();
  const base = label ? code + " — " + label : code;
  const level = STORE_LEVELS.find((item) => item.id === role);
  if (level) return base + " · " + level.label;
  return base;
}
