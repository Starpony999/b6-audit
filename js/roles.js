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
// `issues` includes reporting a problem, equipment, and turning a problem
// into a to-do. `issues.report` is report-only. It is not on these levels.
// Older sheet rows whose role is not one of these levels can still report.
export const LEVEL_CAPABILITIES = {
  team: ["home", "links", "profile"],
  trainer: ["home", "links", "profile", "certs", "logs"],
  manager: ["home", "links", "profile", "certs", "certs.override", "certs.export", "audits", "todos", "issues", "logs", "logs.report"],
  gm: ["home", "links", "profile", "certs", "certs.override", "certs.export", "audits", "todos", "issues", "people", "logs", "logs.report", "logs.edit"],
};

export const ADMIN_CAPABILITIES = [
  "home", "links", "profile", "certs", "certs.override", "certs.export",
  "audits", "todos", "issues", "people",
  "builder", "pastdue", "certs.edit",
  "logs", "logs.report", "logs.edit",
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
  issues: { label: "Issues", description: "Report and follow up on store problems." },
  people: { label: "People", description: "Add and edit people, including custom permissions they are allowed to change." },
  logs: { label: "Checklists", description: "Fill out food-safety checklists." },
  "logs.report": { label: "Checklist history", description: "See completed checklists and follow-ups." },
  "logs.edit": { label: "Edit checklist templates", description: "Change food-safety checklist templates." },
  builder: { label: "Audit templates", description: "Edit scored audit checklists." },
  pastdue: { label: "Reports", description: "Open the Reports page." },
  "certs.edit": { label: "Manage certifications", description: "Edit certification templates and reported questions." },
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
  issues: "issues",
  report: "issues",
  certs: "certs",
  users: "people",
  builder: "builder",
  "builder-detail": "builder",
  pastdue: "pastdue",
  "cert-builder": "certs.edit",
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

// Rows saved before these levels, with a role that is not team, trainer,
// manager, gm, or admin, can still report a problem at their stores.
function legacyIssueReporter(user) {
  if (!user || isAdmin(user)) return false;
  const role = String(user.role || "").toLowerCase();
  if (LEVEL_CAPABILITIES[role]) return false;
  if (user.storeRoles && Object.keys(user.storeRoles).length) return false;
  return !!(String(user.store || "").trim());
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
export function foldLegacyPermissionList(list, asRemoved) {
  const seen = [];
  (list || []).forEach((item) => {
    let cap = String(item || "").trim();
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

export function baseCapabilities(user) {
  if (!user || typeof user !== "object") return [];
  const held = [];
  const add = (cap) => { if (held.indexOf(cap) === -1) held.push(cap); };
  if (isAdmin(user)) ADMIN_CAPABILITIES.forEach(add);
  else {
    levelsHeld(user).forEach((level) => {
      (LEVEL_CAPABILITIES[level] || []).forEach(add);
    });
    if (legacyIssueReporter(user)) add("issues");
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
  if (cap === "issues" && legacyIssueReporter(user)) return true;
  return false;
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
  if (cap === "issues" && legacyIssueReporter(user) && String(user.store || "").trim()) return true;
  return false;
}

export function canOpenScreen(user, name) {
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
