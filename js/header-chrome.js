// Signed-in header chrome: the slide-out menu. Page icons and brand app
// links live in that drawer. Admin tools stay in the profile menu.

import { createLinkMark, funZoneMenuLink, homeQuickLinks, payrollBrand } from "./links.js";

// Icons are looked up by the existing #siteNav data-nav value. If a link is
// removed from that list, its icon and drawer word disappear with it.
const NAV_ICONS = {
  home: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 11.5 12 4l8 7.5"/><path d="M7 10.5V20h10v-9.5"/></svg>',
  links: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  templates: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="6" y="4" width="12" height="16" rx="2"/><path d="M9 4h6v3H9z"/><path d="M9 13l2 2 4-4"/></svg>',
  logs: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 7h11M8 12h11M8 17h11"/><path d="M4.5 7.2 5.6 8.3 7.4 6.2M4.5 12.2 5.6 13.3 7.4 11.2M4.5 17.2 5.6 18.3 7.4 16.2"/></svg>',
  certs: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="9" r="5"/><path d="M8.6 13.4 7 21l5-2.4L17 21l-1.6-7.6"/></svg>',
  "ziggis-quiz": '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path d="M16 11h1.5a2.5 2.5 0 0 1 0 5H16M8.5 3.5v2.5M12.5 3.5v2.5"/></svg>',
  schedules: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/></svg>',
  mytodos: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/></svg>',
  faq: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2 1-1.2 1.9"/><path d="M12 16.6v.1"/></svg>',
  bills: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>',
  funzone: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M8 10v9M16 10v9"/></svg>',
  "team-member-tuesday": '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/><path d="M12 17.3l-2.6-2.5a1.6 1.6 0 0 1 2.3-2.2l.3.3.3-.3a1.6 1.6 0 0 1 2.3 2.2z"/></svg>',
  "daily-recap": '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 16v-4M12 16V8M16 16v-6"/></svg>',
  snapshots: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7h3l2-2h6l2 2h3v12H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  inventory: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/></svg>',
  news: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 5h14v14H5z"/><path d="M8 9h8M8 12h8M8 15h5"/></svg>',
};

export function primaryNavLinks() {
  return Array.from(document.querySelectorAll("#siteNav a[data-nav]"));
}

function navLabel(link) {
  const word = link.querySelector(".nav-word");
  const text = word ? word.textContent : link.textContent;
  return String(text || "").trim();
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

export function syncPrimaryNav() {
  const drawer = byId("navDrawerNav");
  if (!drawer) return;
  drawer.textContent = "";
  primaryNavLinks().forEach((link) => {
    const name = link.getAttribute("data-nav") || "";
    const label = navLabel(link);
    if (!label) return;
    const copy = document.createElement("a");
    copy.setAttribute("href", link.getAttribute("href") || "");
    copy.setAttribute("data-nav", name);
    const cap = link.getAttribute("data-cap");
    if (cap) copy.setAttribute("data-cap", cap);
    const target = link.getAttribute("target");
    if (target) {
      copy.setAttribute("target", target);
      copy.setAttribute("rel", link.getAttribute("rel") || "noopener noreferrer");
    }
    copy.hidden = !!link.hidden;
    copy.setAttribute("aria-label", label);
    copy.append(navIcon(name), navWord(label));
    drawer.appendChild(copy);
  });
}

export function syncPrimaryNavVisibility() {
  primaryNavLinks().forEach((link) => {
    const name = link.getAttribute("data-nav") || "";
    const copy = document.querySelector('#navDrawerNav a[data-nav="' + name + '"]');
    if (copy) copy.hidden = !!link.hidden;
  });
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

function drawerAppLink(item, brand) {
  const link = document.createElement("a");
  link.className = "nav-drawer-app";
  link.setAttribute("href", item.href);
  // In-app screens (# addresses) open in the same tab.
  if (String(item.href || "").charAt(0) !== "#") {
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
  }
  link.setAttribute("aria-label", item.label);
  link.setAttribute("data-app", item.label);
  const mark = createLinkMark(document, item.label, item.href, brand);
  link.append(mark, navWord(item.label));
  return link;
}

function paintDrawerApps(items, brand) {
  const wrap = byId("navDrawerApps");
  const list = byId("navDrawerAppsList");
  if (!wrap || !list) return;
  list.textContent = "";
  items.forEach((item) => list.appendChild(drawerAppLink(item, brand)));
  wrap.hidden = items.length === 0;
}

export function paintFunZoneMenu(user, stores) {
  const show = !!(user && funZoneMenuLink(user, stores));
  document.querySelectorAll('a[data-nav="funzone"]').forEach((link) => { link.hidden = !show; });
}

export function paintHeaderApps(user, stores) {
  const items = user ? homeQuickLinks(user, stores) : [];
  const brand = user ? payrollBrand(user, stores) : "b6";
  paintDrawerApps(items, brand);
}

export function markPrimaryNavCurrent(viewName) {
  const name = String(viewName || "");
  const links = Array.from(document.querySelectorAll("#siteNav a[data-nav]"))
    .concat(Array.from(document.querySelectorAll("#navDrawerNav a[data-nav]")));
  links.forEach((link) => {
    const on = link.getAttribute("data-nav") === name;
    link.classList.toggle("is-current", on);
    if (on) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

export function bindHeaderChrome(handlers) {
  const extra = handlers || {};
  syncPrimaryNav();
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
