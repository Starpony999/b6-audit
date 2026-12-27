// Last loaded / Load now for every Inventory / Order store.
import { formatChicagoWhen } from "./dates.js";

const PREFIX = "b6inventory.load.v1:";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

function storage(given) {
  if (given) return given;
  try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (err) { return null; }
}

function keyFor(user, store) {
  const email = String((user && user.email) || "").trim().toLowerCase();
  return email && store ? PREFIX + email + ":" + store : "";
}

export function readLoaded(user, store, given, now) {
  const s = storage(given);
  const key = keyFor(user, store);
  if (!s || !key) return null;
  try {
    const entry = JSON.parse(s.getItem(key) || "null");
    if (!entry || !entry.data) return null;
    const age = (now || Date.now()) - Number(entry.savedAt || 0);
    if (!(age >= 0 && age <= MAX_AGE_MS)) { s.removeItem(key); return null; }
    return entry.data;
  } catch (err) { return null; }
}

export function writeLoaded(user, store, data, given, now) {
  const s = storage(given);
  const key = keyFor(user, store);
  if (!s || !key || !data) return;
  try { s.setItem(key, JSON.stringify({ savedAt: now || Date.now(), data })); } catch (err) {}
}

export function clearLoaded(given) {
  const s = storage(given);
  if (!s) return;
  try {
    const drop = [];
    for (let i = 0; i < s.length; i += 1) {
      const key = s.key(i);
      if (key && key.indexOf(PREFIX) === 0) drop.push(key);
    }
    drop.forEach((key) => s.removeItem(key));
  } catch (err) {}
}

export function lastLoadedText(loadedAt) {
  const when = loadedAt ? formatChicagoWhen(loadedAt) : "";
  return "Last loaded: " + (when ? when + " CT" : "not yet");
}

// One store's loader. open() shows the saved copy at once and checks for news;
// loadNow() asks the server to pull fresh data.
export function createInventoryLoader(options) {
  const { user, store, fetchData, refreshData, onData } = options;
  const keep = options.persist !== false;
  const state = { data: keep ? readLoaded(user, store, options.storage) : null, loading: false, error: "" };
  const accept = (data) => {
    state.data = data;
    state.error = "";
    if (keep) writeLoaded(user, store, data, options.storage);
    if (onData) onData(data);
    return data;
  };
  return {
    state,
    async open() {
      if (state.data && onData) onData(state.data);
      return accept(await fetchData(store));
    },
    async loadNow() {
      if (state.loading) return state.data;
      state.loading = true;
      try { return accept(await refreshData(store)); }
      catch (err) { state.error = err.message || "That did not load."; throw err; }
      finally { state.loading = false; }
    },
    update(data) { return accept(data); },
  };
}
