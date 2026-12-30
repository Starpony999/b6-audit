import { canSeeFunZone, FUNZONE_SRC } from "./menu.js";

export function renderFunZonePage(root, ctx) {
  if (!root) return;
  while (root.firstChild) root.removeChild(root.firstChild);
  const user = ctx && ctx.user;
  const stores = (ctx && ctx.stores) || [];
  if (!canSeeFunZone(user, stores)) {
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent = "FunZone Inventory is for Pizza Ranch stores.";
    root.appendChild(note);
    return;
  }
  const bar = document.createElement("p");
  bar.className = "funzone-fallback";
  const fallback = document.createElement("a");
  fallback.href = FUNZONE_SRC;
  fallback.target = "_blank";
  fallback.rel = "noopener noreferrer";
  fallback.textContent = "Open in new tab";
  bar.appendChild(fallback);
  const frame = document.createElement("iframe");
  frame.className = "funzone-frame";
  frame.title = "FunZone Inventory";
  frame.src = FUNZONE_SRC;
  frame.setAttribute("allow", "camera; clipboard-read; clipboard-write");
  frame.setAttribute("allowfullscreen", "");
  root.append(bar, frame);
}

export function renderSocialPage(root, ctx) {
  if (!root) return;
  while (root.firstChild) root.removeChild(root.firstChild);
  const heading = document.createElement("h1");
  heading.textContent = "Our Social Pages";
  const footer = document.createElement("footer");
  footer.id = "socialPageList";
  footer.className = "link-socials";
  root.append(heading, footer);
  if (ctx && typeof ctx.renderSocials === "function") {
    ctx.renderSocials(footer, ctx.user, ctx.stores);
  }
}
