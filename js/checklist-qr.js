import { qrSvg } from "./qr.js";
import {
  checklistUrl,
  defaultPosterStore,
  posterLogo,
  storeLabel,
  storesForPoster,
} from "./start-link.js";

let closeOpenPoster = null;

export function closeChecklistPoster() {
  if (typeof closeOpenPoster === "function") closeOpenPoster();
}

export function openChecklistPoster(template, userStores, options) {
  closeChecklistPoster();
  const opts = options || {};
  const urlFor = typeof opts.urlFor === "function" ? opts.urlFor : checklistUrl;
  const helpText = opts.help || "Scan with your phone camera to start this checklist";
  const allowed = storesForPoster(template, userStores);
  let selected = defaultPosterStore(userStores, allowed);
  const overlay = document.createElement("div");
  overlay.className = "qr-poster-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", opts.dialogLabel || "Checklist QR code");

  const frame = document.createElement("div");
  frame.className = "qr-poster";
  const controls = document.createElement("div");
  controls.className = "no-print qr-poster-controls";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "secondary";
  close.textContent = "Close";
  const store = document.createElement("select");
  store.setAttribute("aria-label", "Store");
  const any = document.createElement("option");
  any.value = "";
  any.textContent = "Any store (ask when scanned)";
  store.appendChild(any);
  allowed.forEach((item) => {
    const option = document.createElement("option");
    option.value = String(item.code || "").toUpperCase();
    option.textContent = item.code + " — " + storeLabel(item.code, userStores);
    store.appendChild(option);
  });
  store.value = selected;
  const print = document.createElement("button");
  print.type = "button";
  print.textContent = "Print QR code";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "secondary";
  copy.textContent = "Copy link";
  const note = document.createElement("p");
  note.className = "muted";
  note.setAttribute("role", "status");
  controls.append(close, store, print, copy, note);

  const sheet = document.createElement("div");
  sheet.className = "qr-sheet";
  frame.append(controls, sheet);
  overlay.appendChild(frame);

  function draw() {
    const logo = posterLogo(selected);
    const url = urlFor(template.templateId, selected);
    const name = storeLabel(selected, userStores);
    sheet.innerHTML = "";
    const band = document.createElement("div");
    band.className = "qr-poster-band " + logo.brand;
    const img = document.createElement("img");
    img.src = logo.src;
    img.alt = logo.alt;
    band.appendChild(img);
    const title = document.createElement("h1");
    title.textContent = template.name || "Checklist";
    const where = document.createElement("p");
    where.textContent = selected ? name : "";
    if (!selected) where.hidden = true;
    const code = document.createElement("div");
    code.innerHTML = qrSvg(url);
    const help = document.createElement("p");
    help.textContent = helpText;
    const address = document.createElement("p");
    address.className = "muted";
    address.textContent = url;
    sheet.append(band, title, where, code, help, address);
  }

  function shut() {
    if (closeOpenPoster !== shut) return;
    closeOpenPoster = null;
    document.body.classList.remove("qr-poster-open");
    document.removeEventListener("keydown", onKey);
    unbindRouteClose();
    overlay.remove();
  }
  function onKey(event) {
    if (event.key === "Escape") shut();
  }
  function onRouteChange() {
    shut();
  }
  function bindRouteClose() {
    if (typeof window === "undefined" || typeof window.addEventListener !== "function") return;
    window.addEventListener("hashchange", onRouteChange);
    window.addEventListener("popstate", onRouteChange);
  }
  function unbindRouteClose() {
    if (typeof window === "undefined" || typeof window.removeEventListener !== "function") return;
    window.removeEventListener("hashchange", onRouteChange);
    window.removeEventListener("popstate", onRouteChange);
  }
  close.addEventListener("click", shut);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) shut();
  });
  store.addEventListener("change", () => {
    selected = store.value;
    note.textContent = "";
    draw();
  });
  print.addEventListener("click", () => window.print());
  copy.addEventListener("click", async () => {
    const url = urlFor(template.templateId, selected);
    try {
      await navigator.clipboard.writeText(url);
      note.textContent = "Link copied.";
    } catch (err) {
      note.textContent = url;
    }
  });
  document.addEventListener("keydown", onKey);
  bindRouteClose();
  closeOpenPoster = shut;
  document.body.classList.add("qr-poster-open");
  document.body.appendChild(overlay);
  draw();
  close.focus();
}
