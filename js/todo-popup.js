// Popup on sign-in or app open when the person has open To-Dos assigned to them.
// Once per page open or sign-in, like Daily Recap auto-open. Daily Recap goes first.

import { isPlainLanding } from "./daily-recap-auto-open.js";
import { summarizeMyTodoAlerts } from "./todo-alerts.js";

export const TODO_POPUP_PAST_TITLE = "You have Past Due To-Do items.";
export const TODO_POPUP_PENDING_TITLE = "You have pending To-Do items.";

let session = fresh();

function fresh() {
  return { checked: false, waitingForHome: false, loading: false, close: null };
}

export function resetTodoPopup() {
  if (session.close) session.close();
  session = fresh();
}

export function closeTodoPopup() {
  if (session.close) session.close();
}

function viewingAs(ctx) {
  return !!(ctx.isViewingAs ? ctx.isViewingAs() : ctx.viewingAs);
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function showTodoPopup(doc, summary, onOpen) {
  const past = summary.overdueCount > 0;
  const modal = el(doc, "div", "modal todo-open-modal no-print");
  modal.id = "todoOpenModal";
  const card = el(doc, "div", "modal-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "todoOpenTitle");
  card.setAttribute("aria-describedby", "todoOpenText");
  const title = el(doc, "h2", "", past ? TODO_POPUP_PAST_TITLE : TODO_POPUP_PENDING_TITLE);
  title.id = "todoOpenTitle";
  const count = summary.openCount + " open" + (past ? " · " + summary.overdueCount + " past due" : "");
  const text = el(doc, "p", "", count);
  text.id = "todoOpenText";
  const row = el(doc, "p", "nav-row");
  const open = el(doc, "button", "", "Open To-Dos");
  open.type = "button";
  open.id = "todoOpenGo";
  const cancel = el(doc, "button", "secondary", "Cancel");
  cancel.type = "button";
  cancel.id = "todoOpenCancel";
  row.append(open, cancel);
  card.append(title, text, row);
  modal.appendChild(card);
  const current = session;
  const previousFocus = doc.activeElement;
  const close = () => {
    doc.removeEventListener("keydown", onKey);
    modal.remove();
    if (current.close === close) current.close = null;
  };
  const onKey = (event) => {
    if (event.key === "Escape") {
      close();
      if (previousFocus && previousFocus.focus) previousFocus.focus();
    } else if (event.key === "Tab") {
      // Keep keyboard focus inside the dialog.
      if (doc.activeElement === open && !event.shiftKey) {
        event.preventDefault();
        cancel.focus();
      } else if (doc.activeElement === cancel && event.shiftKey) {
        event.preventDefault();
        open.focus();
      }
    }
  };
  open.addEventListener("click", () => {
    close();
    onOpen(past ? { name: "mytodos", status: "past" } : { name: "mytodos", status: "all" });
  });
  cancel.addEventListener("click", () => {
    close();
    if (previousFocus && previousFocus.focus) previousFocus.focus();
  });
  doc.addEventListener("keydown", onKey);
  doc.body.appendChild(modal);
  current.close = close;
  if (open.focus) open.focus();
}

function stillValid(current, ctx) {
  return current === session && !viewingAs(ctx) && (!ctx.isCurrent || ctx.isCurrent());
}

async function loadAndShow(current, ctx) {
  current.loading = true;
  try {
    const res = await ctx.api("listMyTodos");
    if (!stillValid(current, ctx)) return false;
    if (current.waitingForHome) return false;
    if (!isPlainLanding(ctx.getHash ? ctx.getHash() : "")) return false;
    if (!res || !Array.isArray(res.todos)) return false;
    const summary = summarizeMyTodoAlerts(res.todos, ctx.user);
    if (!summary.openCount) return false;
    const doc = ctx.doc || (typeof document !== "undefined" ? document : null);
    if (!doc) return false;
    // Never stack on the Daily Recap leave prompt.
    if (doc.getElementById("drLaterModal")) return false;
    showTodoPopup(doc, summary, (route) => ctx.go(route));
    return true;
  } catch (err) {
    return false;
  } finally {
    current.loading = false;
  }
}

// ctx: { user, viewingAs, isViewingAs, isCurrent, api, go, doc, getHash }
// recapResult resolves to true when Daily Recap auto-opened.
export async function maybeShowTodoPopup(ctx, recapResult) {
  if (session.checked) return false;
  const current = session;
  current.checked = true;
  if (!ctx.user || viewingAs(ctx) || !isPlainLanding(ctx.getHash ? ctx.getHash() : "")) return false;
  const recapOpened = await Promise.resolve(recapResult).catch(() => false);
  if (!stillValid(current, ctx)) return false;
  if (recapOpened) {
    current.waitingForHome = true;
    if (isPlainLanding(ctx.getHash ? ctx.getHash() : "")) return todoPopupRoute(ctx);
    return false;
  }
  return loadAndShow(current, ctx);
}

// Called whenever the screen changes. Shows a deferred popup back on Home.
export function todoPopupRoute(ctx) {
  const current = session;
  const home = isPlainLanding(ctx.getHash ? ctx.getHash() : "");
  if (viewingAs(ctx) || (ctx.isCurrent && !ctx.isCurrent()) || !home) {
    if (current.close) current.close();
    return Promise.resolve(false);
  }
  if (!current.waitingForHome || current.loading) return Promise.resolve(false);
  current.waitingForHome = false;
  return loadAndShow(current, ctx);
}
