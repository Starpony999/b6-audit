import { createInstallLink } from "./install.js";

// Add another object here to show it on the Links page. No sign-in is required.
export const USEFUL_LINKS = [
  {
    label: "Team Member Tuesday Form",
    href: "https://docs.google.com/forms/d/e/1FAIpQLSfTtLq1g46gHuJmjVOQACQf6borQ-U-Gmp5nxNovkAsyvf_iA/viewform?usp=sharing&ouid=105390389904437266502",
  },
  {
    label: "FunZone Inventory App",
    href: "https://starpony999.github.io/funzone-inventory/",
  },
];

export function isAppNavClick(el) {
  if (!el || !el.dataset || !el.dataset.nav) return false;
  const href = typeof el.getAttribute === "function" ? String(el.getAttribute("href") || "") : "";
  return !/^https?:\/\//i.test(href.trim());
}

export function renderUsefulLinks(root) {
  if (!root) return;
  const doc = root.ownerDocument || (typeof document !== "undefined" ? document : null);
  if (!doc || typeof doc.createElement !== "function") return;
  root.replaceChildren();
  USEFUL_LINKS.forEach((item) => {
    const link = doc.createElement("a");
    link.className = "link-card";
    link.href = item.href;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = item.label;
    root.appendChild(link);
  });
  const install = createInstallLink(doc);
  if (install) root.appendChild(install);
}
