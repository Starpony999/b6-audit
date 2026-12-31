// In-your-face To-Do alerts:
// 1. Red count on the To-Dos menu item + red dot on the hamburger menu button.
// 2. Session-dismissible overdue banner across the top of all signed-in screens.
// 3. App icon badge via the Badging API (setAppBadge / clearAppBadge).
// 4. Web Push subscription prompt & management (respects View As and iOS Home Screen rules).

import { WEBPUSH_VAPID_PUBLIC_KEY } from "./config.js";
import { todoAssignedToMe, todoEmailKey } from "./todos.js";
import { isClosedStatus } from "./past-due-filters.js";
import { setMenuIndicator } from "./indicators.js";

const OVERDUE_DISMISS_PREFIX = "b6audit.todoOverdueDismissed:";
const REFRESH_TTL_MS = 2 * 60 * 1000;

let refreshState = { owner: "", at: 0, inflight: null, gen: 0 };
let syncedPushKey = "";
let lastTodoBadge = { openCount: 0, overdueCount: 0 };

export function summarizeMyTodoAlerts(todos, user) {
  const email = todoEmailKey(user && user.email);
  if (!email) return { openCount: 0, overdueCount: 0, oldestOverdue: null };
  let openCount = 0;
  let overdueCount = 0;
  let oldestOverdue = null;
  (Array.isArray(todos) ? todos : []).forEach((todo) => {
    if (!todo || isClosedStatus(todo.status)) return;
    if (!todoAssignedToMe(todo, email)) return;
    openCount += 1;
    if (String(todo.dueState || "") === "past") {
      overdueCount += 1;
      if (!oldestOverdue || String(todo.dueDate || "9999-99-99") < String(oldestOverdue.dueDate || "9999-99-99")) {
        oldestOverdue = todo;
      }
    }
  });
  return { openCount, overdueCount, oldestOverdue };
}

export function overdueDismissKey(user) {
  const email = todoEmailKey(user && user.email);
  return email ? OVERDUE_DISMISS_PREFIX + email : "";
}

export function isOverdueBannerDismissed(storage, user) {
  const key = overdueDismissKey(user);
  if (!key || !storage) return false;
  try { return storage.getItem(key) === "1"; } catch (err) { return false; }
}

export function dismissOverdueBanner(storage, user) {
  const key = overdueDismissKey(user);
  if (!key || !storage) return;
  try { storage.setItem(key, "1"); } catch (err) {}
}

export function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (String(base64String || "") + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export function detectPushSupport(win, nav) {
  const w = win || (typeof window !== "undefined" ? window : null);
  const n = nav || (typeof navigator !== "undefined" ? navigator : null);
  if (!w || !n) return { supported: false, permission: "default", reason: "unsupported" };
  const ua = String(n.userAgent || "");
  const isIos = /iPhone|iPad|iPod/i.test(ua) || (n.platform === "MacIntel" && Number(n.maxTouchPoints) > 1);
  const standalone = !!(
    n.standalone === true
    || (w.matchMedia && (w.matchMedia("(display-mode: standalone)").matches || w.matchMedia("(display-mode: fullscreen)").matches))
  );
  if (isIos && !standalone) {
    return { supported: false, permission: "default", reason: "ios-not-installed" };
  }
  const hasApis = ("serviceWorker" in n) && ("PushManager" in w) && ("Notification" in w);
  if (!hasApis) {
    return { supported: false, permission: "default", reason: "unsupported" };
  }
  const permission = String((w.Notification && w.Notification.permission) || "default");
  return { supported: true, permission, reason: "" };
}

export function reapplyTodoMenuBadge(doc) {
  paintTodoMenuBadge(doc, lastTodoBadge);
}

export function paintTodoMenuBadge(doc, summary) {
  if (!doc) return;
  const openCount = Number(summary && summary.openCount) || 0;
  const overdueCount = Number(summary && summary.overdueCount) || 0;
  lastTodoBadge = { openCount, overdueCount };
  const badgeText = openCount > 99 ? "99+" : String(openCount);
  const mark = overdueCount > 0
    ? (openCount + " open, " + overdueCount + " past due")
    : (openCount + " open");
  // The count stays on the To-Dos row. The hamburger dot goes through the
  // shared menu indicator so Daily Recap and To-Dos share one mark.
  setMenuIndicator(doc, "mytodos", openCount > 0, mark);
  if (typeof doc.querySelectorAll !== "function") return;
  doc.querySelectorAll('a[data-nav="mytodos"]').forEach((link) => {
    if (openCount > 0) {
      link.setAttribute("data-todo-count", badgeText);
      if (overdueCount > 0) link.setAttribute("data-todo-overdue", "1");
      else link.removeAttribute("data-todo-overdue");
      const label = overdueCount > 0
        ? ("To-Dos, " + openCount + " open, " + overdueCount + " past due")
        : ("To-Dos, " + openCount + " open");
      link.setAttribute("aria-label", label);
    } else {
      link.removeAttribute("data-todo-count");
      link.removeAttribute("data-todo-overdue");
      link.setAttribute("aria-label", "To-Dos");
    }
  });
  const toggle = doc.getElementById ? doc.getElementById("navToggle") : null;
  if (toggle) {
    toggle.removeAttribute("data-todo-alert");
    toggle.removeAttribute("data-todo-overdue");
  }
}

function ensureOverdueBannerEl(doc) {
  let banner = doc.getElementById("todoOverdueBanner");
  if (banner) return banner;
  banner = doc.createElement("div");
  banner.id = "todoOverdueBanner";
  banner.className = "todo-overdue-banner no-print";
  banner.hidden = true;
  banner.setAttribute("role", "region");
  banner.setAttribute("aria-label", "Overdue to-dos");
  const link = doc.createElement("a");
  link.id = "todoOverdueBannerLink";
  link.className = "todo-overdue-banner-link";
  link.href = "#/my-todos?status=past";
  const dismiss = doc.createElement("button");
  dismiss.type = "button";
  dismiss.id = "todoOverdueBannerDismiss";
  dismiss.className = "todo-overdue-banner-dismiss";
  dismiss.setAttribute("aria-label", "Dismiss overdue alert for this session");
  dismiss.textContent = "×";
  banner.append(link, dismiss);
  const anchor = doc.getElementById("viewAsBanner");
  if (anchor && anchor.parentNode) {
    anchor.parentNode.insertBefore(banner, anchor.nextSibling);
  } else if (doc.body) {
    doc.body.insertBefore(banner, doc.body.firstChild);
  }
  return banner;
}

export function paintOverdueTodoBanner(doc, summary, opts) {
  if (!doc) return;
  const o = opts || {};
  const user = o.user || null;
  const storage = o.storage !== undefined ? o.storage : (typeof sessionStorage !== "undefined" ? sessionStorage : null);
  const overdueCount = Number(summary && summary.overdueCount) || 0;
  const show = !!(user && overdueCount > 0 && !isOverdueBannerDismissed(storage, user));
  const banner = show ? ensureOverdueBannerEl(doc) : doc.getElementById("todoOverdueBanner");
  if (!banner) return;
  if (!show) {
    banner.hidden = true;
    return;
  }
  const link = banner.querySelector("#todoOverdueBannerLink");
  const dismiss = banner.querySelector("#todoOverdueBannerDismiss");
  if (link) {
    const noun = overdueCount === 1 ? "past-due To-Do" : "past-due To-Dos";
    const oldestTitle = summary && summary.oldestOverdue && summary.oldestOverdue.title
      ? (" — " + String(summary.oldestOverdue.title))
      : "";
    link.textContent = "You have " + overdueCount + " " + noun + (overdueCount === 1 ? oldestTitle : "") + ". Tap to view Past Due →";
    link.onclick = (event) => {
      if (typeof o.onOpenPastDue === "function") {
        event.preventDefault();
        o.onOpenPastDue();
      }
    };
  }
  if (dismiss) {
    dismiss.onclick = () => {
      dismissOverdueBanner(storage, user);
      banner.hidden = true;
    };
  }
  banner.hidden = false;
}

export function syncAppTodoBadge(nav, openCount, opts) {
  const o = opts || {};
  if (o.isViewingAs) return;
  const n = nav || (typeof navigator !== "undefined" ? navigator : null);
  if (!n) return;
  const count = Number(openCount) || 0;
  try {
    if (count > 0 && typeof n.setAppBadge === "function") {
      Promise.resolve(n.setAppBadge(count)).catch(() => {});
    } else if (count <= 0 && typeof n.clearAppBadge === "function") {
      Promise.resolve(n.clearAppBadge()).catch(() => {});
    }
  } catch (err) {}
}

export function applyTodoAlerts(todos, user, opts) {
  const o = opts || {};
  const doc = o.doc || (typeof document !== "undefined" ? document : null);
  const nav = o.nav || (typeof navigator !== "undefined" ? navigator : null);
  const summary = summarizeMyTodoAlerts(todos, user);
  paintTodoMenuBadge(doc, summary);
  paintOverdueTodoBanner(doc, summary, {
    user,
    storage: o.storage,
    onOpenPastDue: o.onOpenPastDue,
  });
  syncAppTodoBadge(nav, summary.openCount, { isViewingAs: !!o.isViewingAs });
  return summary;
}

export function clearTodoAlerts(opts) {
  const o = opts || {};
  refreshState = { owner: "", at: 0, inflight: null, gen: refreshState.gen + 1 };
  syncedPushKey = "";
  const doc = o.doc || (typeof document !== "undefined" ? document : null);
  const nav = o.nav || (typeof navigator !== "undefined" ? navigator : null);
  const empty = { openCount: 0, overdueCount: 0, oldestOverdue: null };
  paintTodoMenuBadge(doc, empty);
  paintOverdueTodoBanner(doc, empty, { user: null });
  syncAppTodoBadge(nav, 0, { isViewingAs: false });
}

export function refreshTodoAlerts(user, api, opts) {
  const o = opts || {};
  const doc = o.doc || (typeof document !== "undefined" ? document : null);
  if (!user || !user.email) {
    clearTodoAlerts(o);
    return Promise.resolve({ openCount: 0, overdueCount: 0, oldestOverdue: null });
  }
  const owner = todoEmailKey(user.email) + (o.isViewingAs ? ":viewas" : "");
  const nowMs = Date.now();
  if (!o.force && refreshState.owner === owner && (nowMs - refreshState.at) < REFRESH_TTL_MS) {
    return refreshState.inflight || Promise.resolve(null);
  }
  const gen = ++refreshState.gen;
  const run = Promise.resolve().then(() => api("listMyTodos")).then((res) => {
    if (gen !== refreshState.gen) return null;
    refreshState.at = Date.now();
    refreshState.inflight = null;
    const list = (res && Array.isArray(res.todos)) ? res.todos : [];
    return applyTodoAlerts(list, user, o);
  }).catch(() => {
    if (gen === refreshState.gen) refreshState.inflight = null;
    return null;
  });
  refreshState = { owner, at: refreshState.at, inflight: run, gen };
  return run;
}

async function getCurrentSubscription(nav) {
  const n = nav || (typeof navigator !== "undefined" ? navigator : null);
  if (!n || !n.serviceWorker || !n.serviceWorker.ready) return null;
  try {
    const reg = await n.serviceWorker.ready;
    if (!reg || !reg.pushManager) return null;
    return await reg.pushManager.getSubscription();
  } catch (err) {
    return null;
  }
}

export async function syncExistingPushSubscription(opts) {
  const o = opts || {};
  if (!o.user || !o.user.email || o.isViewingAs || typeof o.api !== "function") return false;
  const support = detectPushSupport(o.win, o.nav);
  if (!support.supported || support.permission !== "granted") return false;
  const key = todoEmailKey(o.user.email);
  if (syncedPushKey === key) return true;
  const sub = await getCurrentSubscription(o.nav);
  if (!sub) return false;
  const json = typeof sub.toJSON === "function" ? sub.toJSON() : sub;
  if (!json || !json.endpoint || !json.keys || !json.keys.p256dh || !json.keys.auth) return false;
  try {
    await o.api("savePushSubscription", {
      endpoint: json.endpoint,
      keys: json.keys,
      userAgent: String((o.nav || navigator).userAgent || ""),
    });
    syncedPushKey = key;
    return true;
  } catch (err) {
    return false;
  }
}

export async function renderTodoPushCard(host, opts) {
  if (!host) return;
  const o = opts || {};
  const doc = host.ownerDocument || document;
  const win = o.win || (typeof window !== "undefined" ? window : null);
  const nav = o.nav || (typeof navigator !== "undefined" ? navigator : null);
  host.textContent = "";
  if (!o.user || !o.user.email || o.isViewingAs) {
    host.hidden = true;
    return;
  }
  const support = detectPushSupport(win, nav);
  const card = doc.createElement("div");
  card.className = "card todo-push-card";

  if (!support.supported) {
    const title = doc.createElement("strong");
    const desc = doc.createElement("p");
    desc.className = "muted";
    if (support.reason === "ios-not-installed") {
      title.textContent = "Get phone alerts for your To-Dos";
      desc.textContent = "On iPhone, add B6 to your Home Screen first (tap Share, then Add to Home Screen), then open B6 from your Home Screen to turn on push alerts.";
    } else {
      title.textContent = "Phone alerts unavailable in this browser";
      desc.textContent = "This browser doesn't support push notifications. You'll still see red To-Do badges inside the app and get email reminders.";
    }
    card.append(title, desc);
    host.appendChild(card);
    host.hidden = false;
    return;
  }

  if (support.permission === "denied") {
    const title = doc.createElement("strong");
    title.textContent = "Phone alerts are turned off";
    const desc = doc.createElement("p");
    desc.className = "muted";
    desc.textContent = "Notifications for B6 are blocked in your device settings. Re-enable Notifications for B6 in Settings to get To-Do alerts.";
    card.append(title, desc);
    host.appendChild(card);
    host.hidden = false;
    return;
  }

  const existing = await getCurrentSubscription(nav);
  if (support.permission === "granted" && existing) {
    card.classList.add("is-on");
    const row = doc.createElement("div");
    row.className = "todo-push-row";
    const copy = doc.createElement("span");
    copy.textContent = "To-Do phone alerts are on for this device.";
    const offBtn = doc.createElement("button");
    offBtn.type = "button";
    offBtn.className = "secondary";
    offBtn.textContent = "Turn off";
    const status = doc.createElement("p");
    status.className = "muted";
    status.hidden = true;
    offBtn.addEventListener("click", async () => {
      offBtn.disabled = true;
      try {
        const json = typeof existing.toJSON === "function" ? existing.toJSON() : existing;
        await existing.unsubscribe();
        if (typeof o.api === "function" && json && json.endpoint) {
          await o.api("deletePushSubscription", { endpoint: json.endpoint });
        }
        syncedPushKey = "";
        await renderTodoPushCard(host, o);
      } catch (err) {
        offBtn.disabled = false;
        status.textContent = (err && err.message) || "Could not turn off alerts right now.";
        status.hidden = false;
      }
    });
    row.append(copy, offBtn);
    card.append(row, status);
    host.appendChild(card);
    host.hidden = false;
    return;
  }

  // Supported and not yet subscribed -> show gentle "Turn on To-Do alerts" prompt
  const title = doc.createElement("strong");
  title.textContent = "Turn on To-Do alerts";
  const desc = doc.createElement("p");
  desc.className = "muted";
  desc.textContent = "Get a phone notification when a To-Do is assigned to you, 24 hours and 1 hour before it's due, and once a day if it's past due.";
  const status = doc.createElement("p");
  status.className = "muted";
  status.setAttribute("role", "status");
  status.hidden = true;
  const btn = doc.createElement("button");
  btn.type = "button";
  btn.id = "todoPushEnableBtn";
  btn.textContent = "Turn on alerts";
  btn.addEventListener("click", async () => {
    if (o.isViewingAs) return;
    btn.disabled = true;
    status.hidden = true;
    try {
      const perm = await win.Notification.requestPermission();
      if (perm !== "granted") {
        await renderTodoPushCard(host, o);
        return;
      }
      const reg = await nav.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(o.publicKey || WEBPUSH_VAPID_PUBLIC_KEY),
        });
      }
      const json = typeof sub.toJSON === "function" ? sub.toJSON() : sub;
      if (!json || !json.endpoint || !json.keys) throw new Error("Your browser did not return a push subscription.");
      if (typeof o.api === "function") {
        await o.api("savePushSubscription", {
          endpoint: json.endpoint,
          keys: json.keys,
          userAgent: String(nav.userAgent || ""),
        });
      }
      syncedPushKey = todoEmailKey(o.user.email);
      await renderTodoPushCard(host, o);
    } catch (err) {
      btn.disabled = false;
      status.textContent = (err && err.message) || "Could not turn on alerts right now.";
      status.hidden = false;
    }
  });
  card.append(title, desc, btn, status);
  host.appendChild(card);
  host.hidden = false;
}
