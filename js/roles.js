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

// Rank used when assigning a to-do. A person can assign to their own rank or lower.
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
  manager: ["home", "links", "profile", "certs", "certs.override", "certs.export", "audits", "todos", "schedules", "issues", "logs", "logs.report"],
  gm: ["home", "links", "profile", "certs", "certs.override", "certs.export", "audits", "todos", "schedules", "issues", "people", "logs", "logs.report", "logs.edit"],
};

export const ADMIN_CAPABILITIES = [
  "home", "links", "profile", "certs", "certs.override", "certs.export",
  "audits", "todos", "schedules", "issues", "people",
  "builder", "pastdue", "certs.edit",
  "logs", "logs.report", "logs.edit",
];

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
  schedules: "schedules",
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

export function hasCapability(user, cap) {
  if (!user || typeof user !== "object") return false;
  if (isAdmin(user)) return ADMIN_CAPABILITIES.indexOf(cap) !== -1;
  if (levelsHeld(user).some((level) => (LEVEL_CAPABILITIES[level] || []).indexOf(cap) !== -1)) return true;
  if (cap === "issues" && legacyIssueReporter(user)) return true;
  return false;
}

export function hasCapabilityAtStore(user, store, cap) {
  if (!user) return false;
  if (isAdmin(user)) return ADMIN_CAPABILITIES.indexOf(cap) !== -1;
  const code = String(store || "").toUpperCase();
  const roles = user.storeRoles && typeof user.storeRoles === "object" ? user.storeRoles : {};
  const level = String(roles[code] || "").toLowerCase();
  return (LEVEL_CAPABILITIES[level] || []).indexOf(cap) !== -1;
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
