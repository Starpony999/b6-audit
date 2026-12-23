// Signed-in header chrome: the slide-out menu, desktop app icons,
// and the phone Apps popover. Admin tools stay in the profile menu.

import { createLinkMark, homeQuickLinks, payrollBrand } from "./links.js";

// Icons are looked up by the existing #siteNav data-nav value. If a link is
// removed from that list, its icon and drawer word disappear with it.
const NAV_ICONS = {
  home: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 11.5 12 4l8 7.5"/><path d="M7 10.5V20h10v-9.5"/></svg>',
  links: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  templates: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="6" y="4" width="12" height="16" rx="2"/><path d="M9 4h6v3H9z"/><path d="M9 13l2 2 4-4"/></svg>',
  logs: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 7h11M8 12h11M8 17h11"/><path d="M4.5 7.2 5.6 8.3 7.4 6.2M4.5 12.2 5.6 13.3 7.4 11.2M4.5 17.2 5.6 18.3 7.4 16.2"/></svg>',
  certs: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="9" r="5"/><path d="M8.6 13.4 7 21l5-2.4L17 21l-1.6-7.6"/></svg>',
  schedules: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/></svg>',
  mytodos: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/></svg>',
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
  primaryNavLinks().forEach((link) => {
    const name = link.getAttribute("data-nav") || "";
    const label = navLabel(link);
    if (!label) return;
    link.setAttribute("aria-label", label);
    link.setAttribute("data-tooltip", label);
    if (link.querySelector(".nav-icon") || link.querySelector("svg")) return;
    link.textContent = "";
    link.append(navIcon(name), navWord(label));
  });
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

export function isAppsPopoverOpen() {
  const pop = byId("appsPopover");
  return !!(pop && !pop.hidden);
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
  closeAppsPopover();
  if (drawer) drawer.hidden = false;
  if (backdrop) backdrop.hidden = false;
  setExpanded(toggle, true);
  document.documentElement.classList.add("nav-drawer-open");
  const close = byId("navDrawerClose");
  if (close && close.focus) close.focus();
}

export function closeAppsPopover() {
  const pop = byId("appsPopover");
  const toggle = byId("appsToggle");
  const dim = byId("appsPopoverBackdrop");
  if (pop) pop.hidden = true;
  if (dim) dim.hidden = true;
  setExpanded(toggle, false);
  if (toggle) toggle.classList.remove("is-open");
  document.documentElement.classList.remove("apps-popover-open");
}

export function openAppsPopover() {
  const pop = byId("appsPopover");
  const toggle = byId("appsToggle");
  const dim = byId("appsPopoverBackdrop");
  if (!pop || !toggle || toggle.hidden) return;
  closeNavDrawer();
  pop.hidden = false;
  if (dim) dim.hidden = false;
  setExpanded(toggle, true);
  toggle.classList.add("is-open");
  document.documentElement.classList.add("apps-popover-open");
}

export function closeHeaderChrome() {
  closeNavDrawer();
  closeAppsPopover();
}

const HEADER_MONO_MARKS = {
  "Payroll/HR": '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><rect x="2.2" y="2.2" width="19.6" height="19.6" rx="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/><text x="12" y="12.6" text-anchor="middle" dominant-baseline="central" font-family="Arial, Helvetica, sans-serif" font-size="8.5" font-weight="700" fill="currentColor">HR</text></svg>',
  Opus: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="2.3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M7.2 12.2h9.6c0 3.2-2 5.4-4.8 5.4s-4.8-2.2-4.8-5.4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
};

function headerAppMark(item, brand) {
  const svg = HEADER_MONO_MARKS[item.label];
  if (!svg) return createLinkMark(document, item.label, item.href, brand);
  const mark = document.createElement("span");
  mark.className = "link-mark";
  mark.setAttribute("aria-hidden", "true");
  mark.innerHTML = svg;
  return mark;
}

function drawerAppLink(item, brand) {
  const link = document.createElement("a");
  link.className = "nav-drawer-app";
  link.setAttribute("href", item.href);
  link.setAttribute("target", "_blank");
  link.setAttribute("rel", "noopener noreferrer");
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

function appLink(item, brand, kind) {
  const link = document.createElement("a");
  link.className = kind === "tile" ? "apps-tile" : "header-app";
  link.setAttribute("href", item.href);
  link.setAttribute("target", "_blank");
  link.setAttribute("rel", "noopener");
  link.setAttribute("aria-label", item.label + " ↗");
  link.setAttribute("data-tooltip", item.label + " ↗");
  link.setAttribute("data-app", item.label);
  const mark = kind === "tile"
    ? createLinkMark(document, item.label, item.href, brand)
    : headerAppMark(item, brand);
  if (kind === "tile") {
    const copy = document.createElement("span");
    copy.className = "apps-tile-copy";
    const name = document.createElement("span");
    name.className = "apps-tile-label";
    name.textContent = item.label;
    const ext = document.createElement("span");
    ext.className = "apps-tile-ext";
    ext.setAttribute("aria-hidden", "true");
    ext.textContent = "↗";
    copy.append(name, ext);
    link.append(mark, copy);
  } else {
    link.appendChild(mark);
    if (HEADER_MONO_MARKS[item.label]) {
      const showBrand = () => {
        const current = link.querySelector(".link-mark");
        if (current) current.replaceWith(createLinkMark(document, item.label, item.href, brand));
      };
      const showMono = () => {
        const current = link.querySelector(".link-mark");
        if (current) current.replaceWith(headerAppMark(item, brand));
      };
      link.addEventListener("mouseenter", showBrand);
      link.addEventListener("focus", showBrand);
      link.addEventListener("mouseleave", showMono);
      link.addEventListener("blur", showMono);
    }
  }
  return link;
}

export function paintHeaderApps(user, stores) {
  const wrap = byId("headerApps");
  const desktop = byId("headerAppsDesktop");
  const pop = byId("appsPopover");
  const toggle = byId("appsToggle");
  const items = user ? homeQuickLinks(user, stores) : [];
  const brand = user ? payrollBrand(user, stores) : "b6";
  if (desktop) {
    desktop.textContent = "";
    items.forEach((item) => desktop.appendChild(appLink(item, brand, "icon")));
  }
  if (pop) {
    pop.textContent = "";
    const grid = document.createElement("div");
    grid.className = "apps-popover-grid";
    items.forEach((item) => grid.appendChild(appLink(item, brand, "tile")));
    pop.appendChild(grid);
  }
  paintDrawerApps(items, brand);
  const show = items.length > 0;
  if (wrap) wrap.hidden = !show;
  if (toggle) toggle.hidden = !show;
  if (!show) closeAppsPopover();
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
  const appsToggle = byId("appsToggle");
  const appsDim = byId("appsPopoverBackdrop");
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
  if (appsToggle) {
    appsToggle.addEventListener("click", (event) => {
      event.stopPropagation();
      if (isAppsPopoverOpen()) closeAppsPopover();
      else {
        if (extra.onOpenApps) extra.onOpenApps();
        openAppsPopover();
      }
    });
  }
  if (appsDim) {
    appsDim.addEventListener("click", () => closeAppsPopover());
  }
  document.addEventListener("click", (event) => {
    if (isAppsPopoverOpen()) {
      const pop = byId("appsPopover");
      if (pop && !pop.contains(event.target) && event.target !== appsToggle && !(appsToggle && appsToggle.contains(event.target))) {
        closeAppsPopover();
      }
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (isAppsPopoverOpen()) {
      closeAppsPopover();
      if (appsToggle) appsToggle.focus();
      return;
    }
    if (isNavDrawerOpen()) {
      closeNavDrawer();
      if (toggle) toggle.focus();
    }
  });
}
