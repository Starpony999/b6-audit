import { createInstallLink } from "./install.js";

// Add another object here to show it on the Links page. No sign-in is required.
const RANCH_STORES = { WPR: true, CPR: true };
const ZIGGIS_STORES = { WZ: true, SPZ: true };

export const USEFUL_LINKS = [
  {
    label: "Team Member Tuesday Form",
    href: "https://docs.google.com/forms/d/e/1FAIpQLSfTtLq1g46gHuJmjVOQACQf6borQ-U-Gmp5nxNovkAsyvf_iA/viewform?usp=sharing&ouid=105390389904437266502",
  },
  {
    label: "FunZone Inventory App",
    href: "https://starpony999.github.io/funzone-inventory/",
    brands: ["ranch"],
  },
];

function storeCode(store) {
  if (store && store.code != null) return String(store.code || "").trim().toUpperCase();
  return String(store || "").trim().toUpperCase();
}

// Links with no brands show for everyone. A brand list (ranch, ziggis) only
// shows when the person can open a store of that company. Omitting stores
// means the signed-out Links page, which still shows every link.
export function visibleUsefulLinks(stores) {
  if (!stores) return USEFUL_LINKS.slice();
  const brands = {};
  stores.forEach((store) => {
    const code = storeCode(store);
    if (RANCH_STORES[code]) brands.ranch = true;
    if (ZIGGIS_STORES[code]) brands.ziggis = true;
  });
  return USEFUL_LINKS.filter((item) => {
    if (!item.brands || !item.brands.length) return true;
    return item.brands.some((brand) => brands[brand]);
  });
}

export function isAppNavClick(el) {
  if (!el || !el.dataset || !el.dataset.nav) return false;
  const href = typeof el.getAttribute === "function" ? String(el.getAttribute("href") || "") : "";
  return !/^https?:\/\//i.test(href.trim());
}

export function renderUsefulLinks(root, stores) {
  if (!root) return;
  const doc = root.ownerDocument || (typeof document !== "undefined" ? document : null);
  if (!doc || typeof doc.createElement !== "function") return;
  root.replaceChildren();
  const items = arguments.length > 1 ? visibleUsefulLinks(stores) : USEFUL_LINKS;
  items.forEach((item) => {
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
