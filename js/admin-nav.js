// Admin tools live in the account menu and on Settings, not in the top bar.
// Each item still uses the same permission as its screen.

import { hasCapability } from "./roles.js";

export const ADMIN_NAV_ITEMS = [
  { id: "users", nav: "users", href: "#/users", label: "Users", caps: ["people"] },
  { id: "builder", nav: "builder", href: "#/builder", label: "Builder", caps: ["builder", "certs.edit"] },
  { id: "reports", nav: "pastdue", href: "#/reports", label: "Reports", caps: ["pastdue"] },
];

function builderTarget(user) {
  if (hasCapability(user, "builder")) return { href: "#/builder", nav: "builder" };
  if (hasCapability(user, "certs.edit")) return { href: "#/builder/certifications", nav: "cert-builder" };
  return { href: "#/builder", nav: "builder" };
}

export function adminNavItems(user) {
  if (!user) return [];
  return ADMIN_NAV_ITEMS.filter((item) => item.caps.some((cap) => hasCapability(user, cap))).map((item) => {
    if (item.id !== "builder") {
      return { id: item.id, nav: item.nav, href: item.href, label: item.label };
    }
    const target = builderTarget(user);
    return { id: item.id, nav: target.nav, href: target.href, label: item.label };
  });
}

export function hasAdminNav(user) {
  return adminNavItems(user).length > 0;
}

export function adminItemIsCurrent(item, viewName) {
  const name = String(viewName || "");
  if (!item) return false;
  if (item.id === "builder" || item.nav === "builder" || item.nav === "cert-builder") {
    return name === "builder" || name === "builder-detail" || name === "cert-builder"
      || name === "builder-checklists" || name === "builder-checklist";
  }
  return item.nav === name;
}

function applyAdminLink(link, item) {
  if (!link) return;
  link.hidden = !item;
  if (!item) return;
  link.setAttribute("href", item.href);
  link.setAttribute("data-nav", item.nav);
}

export function paintProfileAdmin(user) {
  const section = document.getElementById("profileAdmin");
  if (!section) return;
  const items = adminNavItems(user);
  section.hidden = items.length === 0;
  ADMIN_NAV_ITEMS.forEach((spec) => {
    const link = section.querySelector('[data-admin-item="' + spec.id + '"]');
    applyAdminLink(link, items.find((item) => item.id === spec.id) || null);
  });
}

export function markAdminNavCurrent(viewName) {
  const roots = [
    document.getElementById("profileAdmin"),
    document.getElementById("settings-admin"),
  ];
  roots.forEach((root) => {
    if (!root) return;
    root.querySelectorAll("a[data-admin-item]").forEach((link) => {
      const item = ADMIN_NAV_ITEMS.find((spec) => spec.id === link.getAttribute("data-admin-item"));
      const on = adminItemIsCurrent(item, viewName);
      link.classList.toggle("is-current", on);
      if (on) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  });
}

export function renderAdminSettingsCard(user) {
  const items = adminNavItems(user);
  if (!items.length) return null;
  const card = document.createElement("section");
  card.className = "card";
  card.id = "settings-admin";
  const title = document.createElement("h2");
  title.textContent = "Admin";
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "Tools for the permissions on this account.";
  const row = document.createElement("p");
  row.className = "nav-row settings-admin-links";
  items.forEach((item) => {
    const link = document.createElement("a");
    link.className = "button";
    link.setAttribute("href", item.href);
    link.setAttribute("data-nav", item.nav);
    link.setAttribute("data-admin-item", item.id);
    link.textContent = item.label;
    row.appendChild(link);
  });
  card.append(title, note, row);
  return card;
}
