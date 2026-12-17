// Data layer. Demo mode = localStorage ("zq." keys). Live mode = Apps Script + Google Sheet.
import { API_URL, DEMO_PINS, EXTRA_PACKS } from "./config.js";
import { mergeQuestions } from "./importer.js";

const K = { questions: "zq.questions", roster: "zq.roster", attempts: "zq.attempts", boosts: "zq.boosts", session: "zq.session", last: "zq.last" };
export const isLive = () => !!API_URL;

function lsGet(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }
function lsSet(k, v) { localStorage.setItem(k, JSON.stringify(v)); }

async function getJSON(path) { const r = await fetch(path, { cache: "no-store" }); if (!r.ok) throw new Error(path + " " + r.status); return r.json(); }

async function api(action, payload = {}, method = "POST") {
  let res;
  if (method === "GET") {
    const u = new URL(API_URL); u.searchParams.set("action", action);
    for (const [k, v] of Object.entries(payload)) u.searchParams.set(k, v);
    res = await fetch(u, { redirect: "follow" });
  } else {
    res = await fetch(API_URL, { method: "POST", redirect: "follow", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action, ...payload }) });
  }
  const j = await res.json();
  if (!j.ok) throw new Error(j.error || "Request failed");
  return j;
}

async function bundledQuestions() {
  let qs = await getJSON("data/questions.json");
  for (const p of EXTRA_PACKS) { try { qs = mergeQuestions(qs, await getJSON(p)).merged; } catch (e) { console.warn("pack", p, e); } }
  return qs;
}

/** Everything the barista screen needs. */
export async function bootstrap() {
  if (isLive()) {
    const j = await api("getBootstrap", {}, "GET");
    let questions = j.questions || [];
    const usingBundled = !questions.length;
    if (usingBundled) questions = await bundledQuestions();
    let roster = j.roster || [];
    if (!roster.length) roster = await getJSON("data/roster.json");
    return { questions, roster, boosts: j.boosts || [], live: true, usingBundled };
  }
  const questions = lsGet(K.questions, null) || await bundledQuestions();
  const roster = lsGet(K.roster, null) || await getJSON("data/roster.json");
  return { questions, roster, boosts: lsGet(K.boosts, []), live: false, usingBundled: !lsGet(K.questions, null) };
}

/** A barista's past attempts (for spaced repetition and no-repeat). */
export async function getHistory(baristaId) {
  if (isLive()) return (await api("getHistory", { barista_id: baristaId }, "GET")).attempts || [];
  return lsGet(K.attempts, []).filter(a => a.barista_id === baristaId);
}

export async function submitAttempt(attempt) {
  if (isLive()) return api("submitAttempt", { attempt });
  const all = lsGet(K.attempts, []); all.push(attempt); lsSet(K.attempts, all); return { ok: true };
}

/** PIN -> role. Returns { role: "owner" | "gm", store: "ALL" | "WZ" | "SPZ" } or throws. */
export async function login(pin) {
  if (isLive()) { const j = await api("checkPin", { pin }); return { role: j.role, store: j.store, pin }; }
  if (pin === DEMO_PINS.owner) return { role: "owner", store: "ALL", pin };
  if (pin === DEMO_PINS.WZ) return { role: "gm", store: "WZ", pin };
  if (pin === DEMO_PINS.SPZ) return { role: "gm", store: "SPZ", pin };
  throw new Error("Wrong PIN");
}

export async function getDashboard(auth) {
  if (isLive()) { const j = await api("getDashboard", { pin: auth.pin }); return { attempts: j.attempts || [], roster: j.roster || [], boosts: j.boosts || [] }; }
  return { attempts: lsGet(K.attempts, []), roster: lsGet(K.roster, null) || await getJSON("data/roster.json"), boosts: lsGet(K.boosts, []) };
}

export async function saveBoost(auth, boost) {
  if (isLive()) return api("saveBoost", { pin: auth.pin, boost });
  const all = lsGet(K.boosts, []).filter(b => b.id !== boost.id); all.push(boost); lsSet(K.boosts, all); return { ok: true };
}
export async function deleteBoost(auth, id) {
  if (isLive()) return api("deleteBoost", { pin: auth.pin, id });
  lsSet(K.boosts, lsGet(K.boosts, []).filter(b => b.id !== id)); return { ok: true };
}
/** Save the whole question bank (after a merge / edit). */
export async function saveQuestions(auth, questions, changed) {
  if (isLive()) return api(changed && changed.length < questions.length ? "upsertQuestions" : "bulkImportQuestions", { pin: auth.pin, questions: changed || questions });
  lsSet(K.questions, questions); return { ok: true };
}
export async function saveRoster(auth, roster) {
  if (isLive()) return api("saveRoster", { pin: auth.pin, roster });
  lsSet(K.roster, roster); return { ok: true };
}

export function saveLocal(key, v) { lsSet(K[key], v); }
export function loadLocal(key, d) { return lsGet(K[key], d); }
export function resetDemo() { for (const k of Object.values(K)) localStorage.removeItem(k); }
