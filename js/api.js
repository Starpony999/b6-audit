import { SCRIPT_URL } from "./config.js";
import { storeIpadRequestToken, STORE_IPAD_SESSION_KEY } from "./store-ipad.js";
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
import {
  apiCacheGeneration,
  clearInflight,
  peekReadCache,
  readInflight,
  readRequestKey,
  writeInflight,
  writeReadCache,
} from "./api-cache.js";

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

// On a store iPad, the person who tapped their name has a short session kept
// in sessionStorage. It is used instead of any normal sign-in on the device.
export function getToken() {
  try {
    const kiosk = storeIpadRequestToken(sessionStore());
    if (kiosk) return kiosk;
  } catch (err) {}
  try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (err) { return ""; }
}

export function usingStoreIpadSession() {
  try { return !!storeIpadRequestToken(sessionStore()); } catch (err) { return false; }
}

function clearStoreIpadSession() {
  try { const store = sessionStore(); if (store) store.removeItem(STORE_IPAD_SESSION_KEY); } catch (err) {}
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

function readScope() {
  const token = getToken();
  let viewAs = "";
  try { viewAs = JSON.stringify(activeViewAsPayload() || ""); } catch (err) { viewAs = ""; }
  return token + "|" + viewAs;
}

function isReadCall(action) {
  return READ_ONLY_ACTIONS.has(String(action || ""));
}

export function peekApiRead(action, payload) {
  if (!isReadCall(action)) return null;
  return peekReadCache(readRequestKey(readScope(), action, payload));
}

async function sendApi(action, payload, opts) {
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
  // Reminder mail does not change the lists a screen cache is painting, and
  // wiping those caches would put Checklists and To-Dos back on Loading.
  const reminders = action === "runChecklistReminders";
  if (data && data.ok !== false && !READ_ONLY_ACTIONS.has(action) && action !== "login" && !typing && !reminders) {
    try { clearScreenCaches(); } catch (cacheErr) {}
  }
  if (!data || data.ok === false) {
    const err = new Error((data && data.message) || "The request was not accepted.");
    err.code = (data && data.error) || "error";
    if (err.code === "store-ipad-revoked" && typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
      try { window.dispatchEvent(new CustomEvent("b6-store-ipad-revoked")); } catch (eventErr) {}
    }
    if ((err.code === "unauthorized" || err.code === "session-expired") && usingStoreIpadSession()) {
      clearStoreIpadSession();
      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
        try { window.dispatchEvent(new CustomEvent("b6-store-ipad-signed-out")); } catch (eventErr) {}
      }
    } else if (err.code === "unauthorized" || err.code === "session-expired") {
      clearToken();
      clearViewAs(sessionStore());
      try { clearScreenCaches(); } catch (cacheErr) {}
      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
        try { window.dispatchEvent(new CustomEvent("b6-session-expired")); } catch (eventErr) {}
      }
    }
    if (err.code === "needs-profile-photo" && typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
      try { window.dispatchEvent(new CustomEvent("b6-needs-photo")); } catch (eventErr) {}
    }
    throw err;
  }
  return data;
}

let otherRequests = 0;
export function apiBusy() { return otherRequests > 0; }

export async function api(action, payload, opts) {
  const track = !(opts && opts.background);
  if (track) otherRequests += 1;
  try { return await apiCall(action, payload, opts); }
  finally { if (track) otherRequests -= 1; }
}

async function apiCall(action, payload, opts) {
  if (activeViewAsPayload() && viewAsBlocks(action)) {
    noteViewAsBlocked();
    const blocked = new Error(VIEW_AS_BLOCKED_MESSAGE);
    blocked.code = "view-as-readonly";
    throw blocked;
  }
  const read = isReadCall(action) && !(opts && opts.fresh);
  const key = read ? readRequestKey(readScope(), action, payload) : "";
  if (read) {
    const pending = readInflight(key);
    if (pending) return pending;
    if (opts && opts.cached) {
      const hit = peekReadCache(key);
      if (hit) return hit;
    }
  }
  const startedAt = read ? apiCacheGeneration() : 0;
  const pending = sendApi(action, payload, opts).then((data) => {
    if (read) writeReadCache(key, data, startedAt);
    return data;
  }).finally(() => {
    if (read) clearInflight(key);
  });
  if (read) writeInflight(key, pending);
  return pending;
}

function batchItemPayload(item) {
  const copy = Object.assign({}, item || {});
  delete copy.action;
  return copy;
}

async function fallbackBatch(reads) {
  return Promise.all(reads.map(async (item) => {
    try {
      return await api(item.action, batchItemPayload(item));
    } catch (err) {
      return { ok: false, error: err.code || "error", message: err.message };
    }
  }));
}

// One Apps Script round-trip for several reads. Older deployments that do not
// know "batch" fall back to the same reads in parallel.
export async function apiBatch(reads) {
  const list = Array.isArray(reads) ? reads.filter((item) => item && item.action) : [];
  if (!list.length) return [];
  try {
    const data = await api("batch", { reads: list });
    if (data && Array.isArray(data.results) && data.results.length === list.length) return data.results;
  } catch (err) {
    if (err && (err.code === "view-as-readonly" || err.code === "unauthorized" || err.code === "session-expired")) throw err;
  }
  return fallbackBatch(list);
}

export function batchResult(result) {
  if (!result || result.ok === false) {
    const err = new Error((result && result.message) || "The request was not accepted.");
    err.code = (result && result.error) || "error";
    throw err;
  }
  return result;
}

// Sends an action with a specific session token (used to sign out a store
// iPad session that was already cleared from this device).
export async function apiWithToken(action, token, payload) {
  const url = activeScriptUrl();
  if (!url || !token) return null;
  try {
    const response = await fetch(url, {
      method: "POST",
      redirect: "follow",
      keepalive: true,
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(Object.assign({ action, token }, payload || {})),
    });
    return JSON.parse(await response.text());
  } catch (err) {
    return null;
  }
}
