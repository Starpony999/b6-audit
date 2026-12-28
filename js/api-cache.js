// In-memory read cache and in-flight sharing for Apps Script calls.
// Repeat visits and duplicate callers reuse a recent answer. Any save,
// sign-out, account switch, or View-as change drops every entry.

const READ_TTL_MS = 20 * 1000;
const memory = new Map();
const inflight = new Map();
let generation = 0;

export function apiCacheGeneration() {
  return generation;
}

function stable(value) {
  if (value == null) return "";
  if (typeof value !== "object") return String(value);
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + stable(value[key])).join(",") + "}";
}

export function readRequestKey(scope, action, payload) {
  return [String(scope || ""), String(action || ""), stable(payload || {})].join("|");
}

export function peekReadCache(key) {
  const hit = memory.get(key);
  if (!hit) return null;
  if (!(Date.now() - hit.at <= READ_TTL_MS)) {
    memory.delete(key);
    return null;
  }
  return hit.data;
}

export function writeReadCache(key, data, startedAt) {
  if (!key || data == null) return;
  if (startedAt != null && startedAt !== generation) return;
  memory.set(key, { at: Date.now(), data });
}

export function readInflight(key) {
  return inflight.get(key) || null;
}

export function writeInflight(key, promise) {
  if (!key || !promise) return;
  inflight.set(key, promise);
}

export function clearInflight(key) {
  if (key) inflight.delete(key);
}

export function clearApiReadCache() {
  generation += 1;
  memory.clear();
  inflight.clear();
}

export function apiReadCacheSize() {
  return memory.size;
}
