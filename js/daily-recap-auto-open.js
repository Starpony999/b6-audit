// Daily Recap auto-open: after a Ziggi's store closes, the next time its GM or
// AM signs in or opens the app, Daily Recap opens on the oldest day from the
// last 7 days that still needs a recap. Leaving before it is done asks
// "Do this recap later?" first. The backend decides which days are due
// (getDailyRecapDue); this file decides when to open and guards leaving.

import { dailyRecapStoresFor, isAdmin, roleAtStore } from "./roles.js";
import { dailyRecapStillOpen } from "./daily-recap.js";

export const LATER_TITLE = "Do this recap later?";
export const LATER_TEXT = "This Daily Recap isn't finished yet. It will open again the next time you sign in or open the app.";
export const LATER_YES = "Yes, I'll do it later";
export const LATER_FINISH = "Finish now";

let session = { checked: false, later: false, target: null, inflight: null };

export function resetRecapAutoOpen() {
  session = { checked: false, later: false, target: null, inflight: null };
}

export function recapAutoOpenState() {
  return { checked: session.checked, later: session.later, target: session.target ? Object.assign({}, session.target) : null };
}

// GM or AM (Manager) at a Ziggi's store that has Daily Recap. Admins and
// everyone below Manager are left out.
export function recapAutoOpenStores(user) {
  if (!user || isAdmin(user)) return [];
  return dailyRecapStoresFor(user).filter((code) => {
    const level = roleAtStore(user, code);
    return level === "manager" || level === "gm";
  });
}

// Only a plain landing on Home counts as "opening the app". A hash that points
// somewhere specific (a deep link, a saved destination) is left alone.
export function isPlainLanding(hash) {
  const h = String(hash || "").trim();
  return h === "" || h === "#" || h === "#/" || h === "#/home" || h === "#/login";
}

function routeName(hash) {
  return String(hash || "").replace(/^#\/?/, "").split("?")[0].split("/")[0];
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// Shows the confirm prompt. Resolves true for "Yes, I'll do it later".
export function askRecapLater(doc) {
  return new Promise((resolve) => {
    const modal = el(doc, "div", "modal dr-later-modal");
    modal.id = "drLaterModal";
    const card = el(doc, "div", "modal-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "drLaterTitle");
    card.setAttribute("aria-describedby", "drLaterText");
    const title = el(doc, "h2", "", LATER_TITLE);
    title.id = "drLaterTitle";
    const text = el(doc, "p", "", LATER_TEXT);
    text.id = "drLaterText";
    const row = el(doc, "p", "nav-row");
    const finish = el(doc, "button", "", LATER_FINISH);
    finish.type = "button";
    finish.id = "drLaterFinish";
    const later = el(doc, "button", "secondary", LATER_YES);
    later.type = "button";
    later.id = "drLaterYes";
    row.append(finish, later);
    card.append(title, text, row);
    modal.appendChild(card);
    const done = (answer) => {
      doc.removeEventListener("keydown", onKey);
      modal.remove();
      resolve(answer);
    };
    const onKey = (event) => {
      if (event.key === "Escape") done(false);
    };
    finish.addEventListener("click", () => done(false));
    later.addEventListener("click", () => done(true));
    doc.addEventListener("keydown", onKey);
    doc.body.appendChild(modal);
    if (finish.focus) finish.focus();
  });
}

// ctx: { user, viewingAs, api, go, doc, getHash }
// Call once per sign-in or app open, after the landing screen is shown.
export function maybeAutoOpenRecap(ctx) {
  if (session.checked || session.inflight) return session.inflight || Promise.resolve(false);
  const doc = ctx.doc || (typeof document !== "undefined" ? document : null);
  const hash = ctx.getHash ? ctx.getHash() : "";
  if (ctx.viewingAs || !recapAutoOpenStores(ctx.user).length || !isPlainLanding(hash)) {
    session.checked = true;
    return Promise.resolve(false);
  }
  session.inflight = Promise.resolve()
    .then(() => ctx.api("getDailyRecapDue", {}))
    .then((res) => {
      session.checked = true;
      session.inflight = null;
      const oldest = res && res.oldest;
      if (!oldest || !oldest.store || !oldest.date || session.later) return false;
      // Don't pull them away if they already moved off Home.
      const now = ctx.getHash ? ctx.getHash() : "";
      if (!isPlainLanding(now)) return false;
      session.target = { store: oldest.store, date: oldest.date };
      ctx.go({ name: "daily-recap", store: oldest.store, date: oldest.date }, { replace: true });
      return true;
    })
    .catch(() => {
      session.checked = true;
      session.inflight = null;
      return false;
    });
  return session.inflight;
}

// True when leaving Daily Recap might need the prompt.
export function recapLeaveGuardActive() {
  return !!session.target && !session.later;
}

// Leaving Daily Recap while the auto-opened recap is unfinished asks first.
// Returns true when the move may go ahead.
export async function confirmRecapLeave(fromHash, toHash, ctx) {
  if (!session.target || session.later) return true;
  if (routeName(fromHash) !== "daily-recap" || routeName(toHash) === "daily-recap") return true;
  if (ctx.viewingAs) return true;
  if (!dailyRecapStillOpen(session.target)) {
    session.target = null;
    return true;
  }
  const later = await askRecapLater(ctx.doc || document);
  if (later) session.later = true;
  return later;
}
