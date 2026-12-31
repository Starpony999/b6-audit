// One menu definition for the slide-out drawer and Home quick apps.
// Swap href here when an outside link later becomes an in-app page.

import { adminNavItems } from "./admin-nav.js";
import { canSeeNewsLink } from "./news.js";
import { canOpenScreen, hasCapability, isAdmin, rankAtStore, ROLE_RANK } from "./roles.js";
import { showTeamMemberTuesdayMenu } from "./team-member-tuesday.js";
import { canSeeMyShifts } from "./my-shifts.js";
import {
  accessForLinks,
  funZoneMenuLink,
  homeQuickLinks,
  linkVisible,
  payrollHref,
  USEFUL_LINKS,
} from "./links.js";

export const FUNZONE_SRC = "https://starpony999.github.io/funzone-inventory/";

const RANCH = ["WPR", "CPR"];

export const MENU_GROUPS = [
  { id: "top", label: "", items: ["home", "todos", "whatsapp"] },
  { id: "daily-ops", label: "Daily Ops", items: ["daily-recap", "checklists", "inventory", "funzone", "ranchNet"] },
  { id: "audits", label: "Audits", items: ["audits", "snapshots"] },
  { id: "training", label: "Training", items: ["certs", "drink-quiz", "pru", "opus"] },
  { id: "schedule-pay", label: "Schedule & Pay", items: ["my-schedule", "7shifts", "wheniwork", "payroll"] },
  { id: "admin", label: "Admin", items: ["bills", "users", "builder", "reports"] },
  { id: "more", label: "More", items: ["team-member-tuesday", "news", "faq", "handbook", "social"] },
];

function useful(label) {
  return USEFUL_LINKS.find((item) => item.label === label) || null;
}

function storeCodes(stores) {
  return (stores || []).map((store) => String(store && store.code != null ? store.code : store || "").trim().toUpperCase()).filter(Boolean);
}

function viewingRanch(stores) {
  const codes = storeCodes(stores);
  if (!codes.length) return true;
  return codes.some((code) => RANCH.indexOf(code) !== -1);
}

export function canSeeRanchNet(user, stores) {
  if (!user) return false;
  if (!viewingRanch(stores)) return false;
  if (isAdmin(user)) return true;
  return RANCH.some((code) => {
    const viewed = storeCodes(stores);
    if (viewed.length && viewed.indexOf(code) === -1) return false;
    return rankAtStore(user, code) >= ROLE_RANK.manager;
  });
}

export function canSeeFunZone(user, stores) {
  return !!(user && funZoneMenuLink(user, stores));
}

export function handbookBrandsFor(user, stores) {
  if (!user) return [];
  const codes = storeCodes(stores);
  const ranch = !codes.length || codes.some((code) => RANCH.indexOf(code) !== -1);
  const ziggis = !codes.length || codes.some((code) => code === "WZ" || code === "SPZ");
  const brands = [];
  if (ranch) brands.push("ranch");
  if (ziggis) brands.push("ziggis");
  if (isAdmin(user) && !brands.length) return ["ranch", "ziggis"];
  return brands;
}

export function canSeeHandbook(user, stores, handbook) {
  if (!user) return false;
  if (isAdmin(user)) return true;
  const status = handbook || user.handbook || {};
  return handbookBrandsFor(user, stores).some((brand) => status[brand] && status[brand].ready);
}

function usefulVisible(label, user, stores) {
  const item = useful(label);
  if (!item) return false;
  return linkVisible(item, accessForLinks(user, stores));
}

function itemHref(id, user, stores) {
  if (id === "payroll") return payrollHref(user, stores);
  if (id === "builder") {
    const item = adminNavItems(user).find((row) => row.id === "builder");
    return item ? item.href : "#/builder";
  }
  const spec = MENU_ITEMS[id];
  return spec ? spec.href : "";
}

export const MENU_ITEMS = {
  home: { id: "home", nav: "home", href: "#/home", label: "Home", icon: "home" },
  todos: { id: "todos", nav: "mytodos", href: "#/my-todos", label: "To-Dos", icon: "mytodos" },
  whatsapp: { id: "whatsapp", nav: "whatsapp", href: "https://web.whatsapp.com/", label: "WhatsApp", icon: "whatsapp", external: true, app: true },
  "daily-recap": { id: "daily-recap", nav: "daily-recap", href: "#/daily-recap", label: "Daily Recap", icon: "daily-recap" },
  checklists: { id: "checklists", nav: "logs", href: "#/logs", label: "Checklists", icon: "logs" },
  inventory: { id: "inventory", nav: "inventory", href: "#/inventory", label: "Inventory / Order", icon: "inventory" },
  funzone: { id: "funzone", nav: "funzone", href: "#/funzone", label: "FunZone Inventory", icon: "funzone" },
  ranchNet: { id: "ranchNet", nav: "ranchNet", href: "https://pizzaranch.sharepoint.com/sites/Ex", label: "RanchNet", icon: "ranchNet", external: true, app: true },
  audits: { id: "audits", nav: "templates", href: "#/audits", label: "Audits", icon: "templates" },
  snapshots: { id: "snapshots", nav: "snapshots", href: "#/snapshots", label: "Store Snapshot", icon: "snapshots" },
  certs: { id: "certs", nav: "certs", href: "#/certifications", label: "Certifications", icon: "certs" },
  "drink-quiz": { id: "drink-quiz", nav: "ziggis-quiz", href: "#/ziggis-quiz", label: "Drink Quiz", icon: "ziggis-quiz" },
  pru: { id: "pru", nav: "pru", href: "https://pizzaranch.discoverlink.com", label: "Pizza Ranch University (PRU)", shortLabel: "PRU", icon: "pru", external: true, app: true },
  opus: { id: "opus", nav: "opus", href: "https://auth.opus.so/login", label: "Opus", icon: "opus", external: true, app: true },
  "my-schedule": { id: "my-schedule", nav: "schedule", href: "#/schedule", label: "My Schedule", icon: "mySchedule" },
  "7shifts": { id: "7shifts", nav: "7shifts", href: "https://app.7shifts.com/", label: "7shifts", icon: "7shifts", external: true, app: true },
  wheniwork: { id: "wheniwork", nav: "wheniwork", href: "https://login.wheniwork.com/", label: "When I Work", icon: "wheniwork", external: true, app: true },
  payroll: { id: "payroll", nav: "payroll", href: "", label: "Payroll/HR", icon: "payroll", external: true, app: true },
  bills: { id: "bills", nav: "bills", href: "#/bills", label: "Bills", icon: "bills" },
  users: { id: "users", nav: "users", href: "#/users", label: "Users", icon: "users" },
  builder: { id: "builder", nav: "builder", href: "#/builder", label: "Builder", icon: "builder" },
  reports: { id: "reports", nav: "pastdue", href: "#/reports", label: "Reports", icon: "reports" },
  "team-member-tuesday": { id: "team-member-tuesday", nav: "team-member-tuesday", href: "#/team-member-tuesday", label: "Team Member Tuesday", icon: "team-member-tuesday" },
  news: { id: "news", nav: "news", href: "#/news", label: "News", icon: "news" },
  faq: { id: "faq", nav: "faq", href: "faq.html", label: "FAQ", icon: "faq" },
  handbook: { id: "handbook", nav: "handbook", href: "#/handbook", label: "Employee Handbook", icon: "handbook" },
  social: { id: "social", nav: "social", href: "#/social", label: "Our Social Pages", icon: "social" },
};

export function menuItemVisible(id, ctx) {
  const user = ctx && ctx.user;
  const stores = (ctx && ctx.stores) || [];
  if (id === "home") return true;
  if (id === "faq") return true;
  if (id === "social") return !!user;
  if (!user) {
    if (id === "whatsapp") return true;
    if (id === "payroll") return true;
    if (id === "audits") return true;
    return false;
  }
  if (id === "todos") return true;
  if (id === "whatsapp" || id === "payroll") return usefulVisible(id === "payroll" ? "Payroll/HR" : "WhatsApp", user, stores);
  if (id === "daily-recap") return canOpenScreen(user, "daily-recap");
  if (id === "checklists") return hasCapability(user, "logs");
  if (id === "inventory") return hasCapability(user, "inventory");
  if (id === "funzone") return canSeeFunZone(user, stores);
  if (id === "ranchNet") return canSeeRanchNet(user, stores);
  if (id === "audits") return hasCapability(user, "audits");
  if (id === "snapshots") return canOpenScreen(user, "snapshots");
  if (id === "certs") return hasCapability(user, "certs");
  if (id === "drink-quiz") return canOpenScreen(user, "ziggis-quiz");
  if (id === "pru") return usefulVisible("PRU", user, stores);
  if (id === "opus") return usefulVisible("Opus", user, stores);
  if (id === "my-schedule") return canSeeMyShifts(user, stores);
  if (id === "7shifts") return usefulVisible("7shifts", user, stores);
  if (id === "wheniwork") return usefulVisible("When I Work", user, stores);
  if (id === "bills") return hasCapability(user, "bills");
  if (id === "users" || id === "builder" || id === "reports") {
    return adminNavItems(user).some((item) => item.id === id);
  }
  if (id === "team-member-tuesday") return showTeamMemberTuesdayMenu(user, stores);
  if (id === "news") return canSeeNewsLink(user);
  if (id === "handbook") return canSeeHandbook(user, stores, ctx && ctx.handbook);
  return false;
}

export function resolvedMenuItem(id, ctx) {
  const spec = MENU_ITEMS[id];
  if (!spec) return null;
  const user = ctx && ctx.user;
  const stores = (ctx && ctx.stores) || [];
  const item = Object.assign({}, spec, { href: itemHref(id, user, stores) || spec.href });
  if (id === "builder") {
    const admin = adminNavItems(user).find((row) => row.id === "builder");
    if (admin) item.nav = admin.nav;
  }
  return item;
}

export function groupedMenu(ctx) {
  // Store iPad: only Checklists, To-Dos, and My Schedule.
  const kiosk = (ctx && ctx.storeIpad) || (typeof document !== "undefined" && document.documentElement && document.documentElement.classList.contains("store-ipad-person"));
  if (kiosk) {
    return [
      { type: "item", groupId: "top", item: Object.assign({}, MENU_ITEMS.checklists) },
      { type: "item", groupId: "top", item: Object.assign({}, MENU_ITEMS.todos) },
      { type: "item", groupId: "top", item: { id: "my-schedule", nav: "store-ipad-schedule", href: "#/my-schedule", label: "My Schedule", icon: "7shifts" } },
    ];
  }
  const rows = [];
  MENU_GROUPS.forEach((group) => {
    const items = group.items.map((id) => resolvedMenuItem(id, ctx)).filter((item) => item && menuItemVisible(item.id, ctx));
    if (!items.length) return;
    if (!group.label || items.length === 1) {
      items.forEach((item) => rows.push({ type: "item", groupId: group.id, item }));
      return;
    }
    rows.push({ type: "group", groupId: group.id, label: group.label, items });
  });
  return rows;
}

export function menuItemForView(viewName) {
  const name = String(viewName || "");
  const ids = Object.keys(MENU_ITEMS);
  for (let i = 0; i < ids.length; i += 1) {
    const item = MENU_ITEMS[ids[i]];
    if (item.nav === name) return item;
  }
  if (name === "schedule") return MENU_ITEMS["my-schedule"];
  if (name === "builder-detail" || name === "cert-builder" || name === "builder-checklists" || name === "builder-checklist") {
    return MENU_ITEMS.builder;
  }
  if (name === "audit" || name === "todos" || name === "start") return MENU_ITEMS.audits;
  if (String(name).indexOf("logs") === 0) return MENU_ITEMS.checklists;
  return null;
}

export function groupIdForView(viewName, ctx) {
  const item = menuItemForView(viewName);
  if (!item) return "";
  const rows = groupedMenu(ctx);
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (row.type === "group" && row.items.some((entry) => entry.id === item.id)) return row.groupId;
  }
  return "";
}

export function homeQuickMenuItems(user, stores) {
  return homeQuickLinks(user, stores).map((link) => {
    const id = link.label === "Payroll/HR" ? "payroll"
      : link.label === "When I Work" ? "wheniwork"
      : link.label === "7shifts" ? "7shifts"
      : link.label === "WhatsApp" ? "whatsapp"
      : link.label === "PRU" ? "pru"
      : link.label === "Opus" ? "opus"
      : "";
    const spec = id ? MENU_ITEMS[id] : null;
    return {
      label: link.label,
      href: link.href,
      external: String(link.href || "").charAt(0) !== "#",
      shortLabel: (spec && spec.shortLabel) || link.label,
    };
  });
}
