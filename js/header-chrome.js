// Signed-in header chrome: the slide-out menu. Groups come from js/menu.js.

import { createInstallLink } from "./install.js";
import { createLinkMark, payrollBrand } from "./links.js";
import { groupedMenu, groupIdForView, menuItemForView } from "./menu.js";
import { paintMenuIndicators } from "./indicators.js";
import { reapplyTodoMenuBadge } from "./todo-alerts.js";

const NAV_ICONS = {
  home: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 11.5 12 4l8 7.5"/><path d="M7 10.5V20h10v-9.5"/></svg>',
  templates: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="6" y="4" width="12" height="16" rx="2"/><path d="M9 4h6v3H9z"/><path d="M9 13l2 2 4-4"/></svg>',
  logs: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 7h11M8 12h11M8 17h11"/><path d="M4.5 7.2 5.6 8.3 7.4 6.2M4.5 12.2 5.6 13.3 7.4 11.2M4.5 17.2 5.6 18.3 7.4 16.2"/></svg>',
  certs: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="9" r="5"/><path d="M8.6 13.4 7 21l5-2.4L17 21l-1.6-7.6"/></svg>',
  "ziggis-quiz": '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path d="M16 11h1.5a2.5 2.5 0 0 1 0 5H16M8.5 3.5v2.5M12.5 3.5v2.5"/></svg>',
  mytodos: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/></svg>',
  faq: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2 1-1.2 1.9"/><path d="M12 16.6v.1"/></svg>',
  bills: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>',
  funzone: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M8 10v9M16 10v9"/></svg>',
  "team-member-tuesday": '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/><path d="M12 17.3l-2.6-2.5a1.6 1.6 0 0 1 2.3-2.2l.3.3.3-.3a1.6 1.6 0 0 1 2.3 2.2z"/></svg>',
  "daily-recap": '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 16v-4M12 16V8M16 16v-6"/></svg>',
  snapshots: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7h3l2-2h6l2 2h3v12H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  inventory: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/></svg>',
  news: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 5h14v14H5z"/><path d="M8 9h8M8 12h8M8 15h5"/></svg>',
  users: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="3.2"/><path d="M5.5 19c1.2-3 3.4-4.5 6.5-4.5s5.3 1.5 6.5 4.5"/></svg>',
  builder: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 20h4l10-10-4-4L4 16z"/><path d="M13 7l4 4"/></svg>',
  reports: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 19V9M12 19V5M19 19v-7"/></svg>',
  handbook: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 4h11v16H6z"/><path d="M9 8h5M9 12h5"/></svg>',
  social: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="8" cy="12" r="2.4"/><circle cx="16" cy="7" r="2.4"/><circle cx="16" cy="17" r="2.4"/><path d="M10.2 11.1 13.8 8.2M10.2 12.9 13.8 15.8"/></svg>',
  ranchNet: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.4 2.6 3.6 5.4 3.6 8s-1.2 5.4-3.6 8c-2.4-2.6-3.6-5.4-3.6-8s1.2-5.4 3.6-8z"/></svg>',
  mySchedule: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/><circle cx="12" cy="15" r="2.4"/><path d="M12 15v-1.4"/></svg>',
  "daily-ops": '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/></svg>',
  audits: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="6" y="4" width="12" height="16" rx="2"/><path d="M9 4h6v3H9z"/><path d="M9 13l2 2 4-4"/></svg>',
  training: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 10l9-5 9 5-9 5z"/><path d="M7 12.5v4.2c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-4.2"/></svg>',
  "schedule-pay": '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/></svg>',
  admin: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="3"/><path d="M12 4.5v2M12 17.5v2M4.5 12h2M17.5 12h2M6.4 6.4l1.4 1.4M16.2 16.2l1.4 1.4M17.6 6.4l-1.4 1.4M7.8 16.2l-1.4 1.4"/></svg>',
  more: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="6.5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="17.5" cy="12" r="1.4"/></svg>',
};

const EXTERNAL_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M14 5h5v5"/><path d="M10 14 19 5"/><path d="M19 13v6H5V5h6"/></svg>';
const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 10l4 4 4-4"/></svg>';

let lastMenuCtx = { user: null, stores: [] };
let openGroups = {};
let currentView = "home";

export function primaryNavLinks() {
  return Array.from(document.querySelectorAll("#siteNav a[data-nav]"));
}

function navIcon(name) {
  const icon = document.createElement("span");
  icon.className = "nav-icon";
  icon.setAttribute("aria-hidden", "true");
  if (NAV_ICONS[name]) icon.innerHTML = NAV_ICONS[name];
  return icon;
}

function navWord(label) {
  const word = document.createElement("span");
  word.className = "nav-word";
  word.textContent = label;
  return word;
}

function externalMark() {
  const mark = document.createElement("span");
  mark.className = "nav-external";
  mark.setAttribute("aria-hidden", "true");
  mark.innerHTML = EXTERNAL_ICON;
  return mark;
}

function drawerLink(item, brand) {
  const link = document.createElement("a");
  link.setAttribute("href", item.href || "");
  link.setAttribute("data-nav", item.nav);
  link.setAttribute("data-menu-id", item.id);
  link.setAttribute("data-label", item.label);
  link.setAttribute("aria-label", item.label);
  if (item.external) {
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
  }
  if (item.app) {
    link.className = "nav-drawer-app";
    link.setAttribute("data-app", item.shortLabel || item.label);
    link.append(createLinkMark(document, item.shortLabel || item.label, item.href, brand), navWord(item.label), externalMark());
  } else {
    link.append(navIcon(item.icon || item.nav), navWord(item.label));
    if (item.external) link.appendChild(externalMark());
  }
  return link;
}

function groupHeader(group, expanded) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "nav-drawer-group-toggle";
  button.setAttribute("data-group-toggle", group.groupId);
  button.setAttribute("aria-expanded", expanded ? "true" : "false");
  button.setAttribute("aria-label", group.label);
  const chevron = document.createElement("span");
  chevron.className = "nav-chevron";
  chevron.setAttribute("aria-hidden", "true");
  chevron.innerHTML = CHEVRON;
  button.append(navIcon(group.groupId), navWord(group.label), chevron);
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const next = button.getAttribute("aria-expanded") !== "true";
    openGroups[group.groupId] = next;
    const wrap = button.parentElement;
    if (wrap) wrap.classList.toggle("is-open", next);
    button.setAttribute("aria-expanded", next ? "true" : "false");
    const list = wrap && wrap.querySelector(".nav-drawer-group-items");
    if (list) list.hidden = !next;
  });
  return button;
}

export function paintDrawerMenu(ctx) {
  lastMenuCtx = ctx || lastMenuCtx;
  const drawer = byId("navDrawerNav");
  if (!drawer) return;
  drawer.textContent = "";
  const brand = lastMenuCtx.user ? payrollBrand(lastMenuCtx.user, lastMenuCtx.stores) : "b6";
  const autoGroup = groupIdForView(currentView, lastMenuCtx);
  groupedMenu(lastMenuCtx).forEach((row) => {
    if (row.type === "item") {
      drawer.appendChild(drawerLink(row.item, brand));
      return;
    }
    const wrap = document.createElement("div");
    wrap.className = "nav-drawer-group";
    wrap.setAttribute("data-group", row.groupId);
    const expanded = openGroups[row.groupId] === true || (openGroups[row.groupId] !== false && autoGroup === row.groupId);
    if (expanded) wrap.classList.add("is-open");
    const list = document.createElement("div");
    list.className = "nav-drawer-group-items";
    list.hidden = !expanded;
    row.items.forEach((item) => list.appendChild(drawerLink(item, brand)));
    wrap.append(groupHeader(row, expanded), list);
    drawer.appendChild(wrap);
  });
  paintInstallItem();
  markPrimaryNavCurrent(currentView);
  paintMenuIndicators(document);
  reapplyTodoMenuBadge(document);
}

function paintInstallItem() {
  const body = document.querySelector("#navDrawer .nav-drawer-body");
  if (!body) return;
  let slot = byId("navDrawerInstall");
  if (!slot) {
    slot = document.createElement("div");
    slot.id = "navDrawerInstall";
    slot.className = "nav-drawer-install";
    body.appendChild(slot);
  }
  slot.textContent = "";
  const install = createInstallLink(document);
  if (!install) {
    slot.hidden = true;
    return;
  }
  slot.hidden = false;
  install.className = "nav-drawer-install-btn";
  slot.appendChild(install);
}

export function syncPrimaryNav() {
  paintDrawerMenu(lastMenuCtx);
}

export function syncPrimaryNavVisibility() {
  paintDrawerMenu(lastMenuCtx);
}

export function paintFunZoneMenu() {}

export function paintHeaderApps(user, stores) {
  paintDrawerMenu({ user, stores, handbook: user && user.handbook });
}

function byId(id) {
  return document.getElementById(id);
}

function setExpanded(button, open) {
  if (button) button.setAttribute("aria-expanded", open ? "true" : "false");
}

export function isNavDrawerOpen() {
  const drawer = byId("navDrawer");
  return !!(drawer && !drawer.hidden);
}

export function closeNavDrawer() {
  const drawer = byId("navDrawer");
  const backdrop = byId("navDrawerBackdrop");
  const toggle = byId("navToggle");
  if (drawer) drawer.hidden = true;
  if (backdrop) backdrop.hidden = true;
  setExpanded(toggle, false);
  document.documentElement.classList.remove("nav-drawer-open");
}

export function openNavDrawer() {
  const drawer = byId("navDrawer");
  const backdrop = byId("navDrawerBackdrop");
  const toggle = byId("navToggle");
  if (drawer) drawer.hidden = false;
  if (backdrop) backdrop.hidden = false;
  setExpanded(toggle, true);
  document.documentElement.classList.add("nav-drawer-open");
  const close = byId("navDrawerClose");
  if (close && close.focus) close.focus();
}

export function closeHeaderChrome() {
  closeNavDrawer();
}

export function markPrimaryNavCurrent(viewName) {
  currentView = String(viewName || "");
  const current = menuItemForView(currentView);
  const links = Array.from(document.querySelectorAll("#siteNav a[data-nav]"))
    .concat(Array.from(document.querySelectorAll("#navDrawerNav a[data-nav]")));
  links.forEach((link) => {
    const on = !!(current && link.getAttribute("data-nav") === current.nav);
    link.classList.toggle("is-current", on);
    if (on) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

export function bindHeaderChrome(handlers) {
  const extra = handlers || {};
  paintDrawerMenu(lastMenuCtx);
  const toggle = byId("navToggle");
  const close = byId("navDrawerClose");
  const backdrop = byId("navDrawerBackdrop");
  if (toggle) {
    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      if (isNavDrawerOpen()) closeNavDrawer();
      else {
        if (extra.onOpenDrawer) extra.onOpenDrawer();
        openNavDrawer();
      }
    });
  }
  if (close) {
    close.addEventListener("click", () => {
      closeNavDrawer();
      if (toggle) toggle.focus();
    });
  }
  if (backdrop) {
    backdrop.addEventListener("click", () => closeNavDrawer());
  }
  const drawer = byId("navDrawer");
  if (drawer) {
    drawer.addEventListener("click", (event) => {
      const groupBtn = event.target && event.target.closest ? event.target.closest("[data-group-toggle]") : null;
      if (groupBtn) return;
      const link = event.target && event.target.closest ? event.target.closest("a") : null;
      if (link) closeNavDrawer();
    });
  }
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (isNavDrawerOpen()) {
      closeNavDrawer();
      if (toggle) toggle.focus();
    }
  });
}
