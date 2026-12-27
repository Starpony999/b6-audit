import { SCRIPT_URL } from "./config.js";
import {
  VIEW_AS_BLOCKED_MESSAGE,
  clearViewAs,
  noteViewAsBlocked,
  readViewAs,
  shouldAttachViewAs,
  viewAsBlocks,
  viewAsPayload,
} from "./view-as.js";
import { clearScreenCaches, READ_ONLY_ACTIONS } from "./screen-cache.js";

const TOKEN_KEY = "b6audit.token";

export function activeScriptUrl() {
  const configured = String(SCRIPT_URL || "").trim();
  try {
    const host = typeof location !== "undefined" ? location.hostname : "";
    if ((host === "127.0.0.1" || host === "localhost") && typeof localStorage !== "undefined") {
      const preview = localStorage.getItem("b6audit.previewScript") || "";
      if (/^http:\/\/(127\.0\.0\.1|localhost):\d+(\/.*)?$/.test(preview)) return preview;
    }
  } catch (err) {}
  return configured;
}

function sessionStore() {
  try { return typeof sessionStorage !== "undefined" ? sessionStorage : null; } catch (err) { return null; }
}

function activeViewAsPayload() {
  return viewAsPayload(readViewAs(sessionStore(), getToken()));
}

export function scriptConfigured() {
  return !!activeScriptUrl();
}

export function getToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (err) { return ""; }
}

export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token || "");
}

export function clearToken() {
  try { localStorage.removeItem(TOKEN_KEY); } catch (err) {}
}

export function requestBody(action, payload) {
  const body = { action: action, token: getToken() };
  if (shouldAttachViewAs(action)) {
    const viewAs = activeViewAsPayload();
    if (viewAs) body.viewAs = viewAs;
  }
  return JSON.stringify(Object.assign(body, payload || {}));
}

// Closing a tab can cancel a normal fetch. keepalive keeps the same POST
// (text/plain JSON, same shape as api()) alive through the Apps Script redirect.
// sendBeacon is only the fallback when fetch cannot be started. Apps Script
// often drops beacon bodies on that redirect, so this is best effort.
export function sendKeepalive(action, payload) {
  const url = activeScriptUrl();
  if (!url) return false;
  if (activeViewAsPayload() && viewAsBlocks(action)) return false;
  const body = requestBody(action, payload);
  if (body.length > 60000) return false;
  try {
    const pending = fetch(url, {
      method: "POST",
      redirect: "follow",
      keepalive: true,
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body,
    });
    if (pending && typeof pending.catch === "function") pending.catch(() => {});
    return true;
  } catch (err) {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        return navigator.sendBeacon(url, new Blob([body], { type: "text/plain;charset=utf-8" }));
      }
    } catch (beaconErr) {}
    return false;
  }
}

export async function api(action, payload, opts) {
  if (activeViewAsPayload() && viewAsBlocks(action)) {
    noteViewAsBlocked();
    const blocked = new Error(VIEW_AS_BLOCKED_MESSAGE);
    blocked.code = "view-as-readonly";
    throw blocked;
  }
  const url = activeScriptUrl();
  if (!url) {
    const err = new Error("This copy of the app does not have its Apps Script link yet. Add it in js/config.js.");
    err.code = "not-configured";
    throw err;
  }
  let text = "";
  try {
    const response = await fetch(url, {
      method: "POST",
      redirect: "follow",
      keepalive: !!(opts && opts.keepalive),
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: requestBody(action, payload),
    });
    text = await response.text();
  } catch (err) {
    const offline = new Error("Couldn't reach the audit service. Check the link in js/config.js, and that the script is deployed as Anyone.");
    offline.code = "offline";
    throw offline;
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    const bad = new Error("That link didn't answer with audit data. Check the web app URL (it should end in /exec).");
    bad.code = "bad-response";
    throw bad;
  }
  // Any save can change what a cached screen shows, so drop the screen caches.
  // A count saves every few seconds and shows on no other screen, so those don't.
  const typing = (action === "saveInventoryDraft" || action === "saveZiggisDraft") && payload && payload.sessionId && !payload.discard;
  if (data && data.ok !== false && !READ_ONLY_ACTIONS.has(action) && action !== "login" && !typing) {
    try { clearScreenCaches(); } catch (cacheErr) {}
  }
  if (!data || data.ok === false) {
    const err = new Error((data && data.message) || "The request was not accepted.");
    err.code = (data && data.error) || "error";
    if (err.code === "unauthorized" || err.code === "session-expired") {
      clearToken();
      clearViewAs(sessionStore());
    }
    if (err.code === "needs-profile-photo" && typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
      try { window.dispatchEvent(new CustomEvent("b6-needs-photo")); } catch (eventErr) {}
    }
    throw err;
  }
  return data;
}
