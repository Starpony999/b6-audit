// Keeps a count safe while someone walks the store. Every number is written to
// this device right away and sent to the server a moment later. Only what
// changed is sent, so two people can count different areas at the same time.

import { createLiveRefresh } from "./inventory-refresh.js";

const PREFIX = "b6inventory.draft.v1:";
const SAVE_AFTER_MS = 1500;
const RETRY_AFTER_MS = 10000;
const CLOSED = { "already-submitted": true, "session-closed": true, "not-found": true };

function browserStorage() {
  try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (err) { return null; }
}

function isLocalAreaKey(name) {
  return name.indexOf("000|") === 0 || name.indexOf("998|") === 0;
}

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function createDraftSaver(options) {
  const storage = options.storage || browserStorage();
  const key = PREFIX + String((options.user && options.user.email) || "").toLowerCase() + ":" + options.session.id;
  const noop = () => {};
  const onStatus = options.onStatus || noop;
  const onRemote = options.onRemote || noop;
  const onClosed = options.onClosed || noop;
  let revision = Number(options.session.revision) || 0;
  let dirty = { counts: {}, orders: {} };
  let timer = null;
  let running = null;
  let stopped = false;
  let activity = 0;
  let holding = 0;
  let live = null;
  // Deliveries already included in the counts this screen holds. Each unsent
  // change remembers this separately, including when it is restored after a restart.
  const trackReceived = options.trackReceived === true;
  let knownReceived = Array.isArray(options.session.receivedIds) ? options.session.receivedIds.slice() : [];
  let dirtySeen = {};
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  function learnReceived(session) {
    if (!trackReceived || !session) return;
    knownReceived = Array.isArray(session.receivedIds) ? session.receivedIds.slice() : [];
  }
  function seenFor(counts) {
    const out = {};
    Object.keys(counts || {}).forEach((name) => {
      if (own(dirtySeen, name) && Array.isArray(dirtySeen[name])) out[name] = dirtySeen[name].slice();
    });
    return out;
  }

  const saver = {
    counts: Object.assign({}, options.counts),
    orders: Object.assign({}, options.orders),
    lastArea: "",
    status: "saved",
  };

  function readLocal() {
    try {
      const saved = JSON.parse(storage.getItem(key) || "null");
      return saved && typeof saved === "object" ? saved : null;
    } catch (err) { return null; }
  }

  function writeLocal() {
    if (!options.send) return;
    try { storage.setItem(key, JSON.stringify(Object.assign({ counts: dirty.counts, orders: dirty.orders, lastArea: saver.lastArea }, options.restoreLegacy ? { splitVersion: 2 } : {}, trackReceived ? { receivedSeen: seenFor(dirty.counts) } : {}))); } catch (err) {}
  }

  function put(target, name, value) {
    const empty = value === null || (typeof value === "object" && value.c === null && value.e === null);
    if (empty) delete target[name];
    else target[name] = value;
  }

  function overlay() {
    Object.keys(dirty.counts).forEach((name) => {
      const entry = dirty.counts[name];
      if (entry && entry.localSplit) {
        const rest = Object.assign({}, entry);
        delete rest.localSplit;
        put(saver.counts, name, rest);
      } else put(saver.counts, name, entry);
    });
    Object.keys(dirty.orders).forEach((name) => put(saver.orders, name, dirty.orders[name]));
  }

  function hasDirty() {
    return Object.keys(dirty.counts).length > 0 || Object.keys(dirty.orders).length > 0;
  }

  function setStatus(status) {
    saver.status = status;
    onStatus(status);
  }

  function schedule(ms) {
    clearTimeout(timer);
    if (stopped || !options.send) return;
    timer = setTimeout(() => { saver.flush(); }, ms);
  }

  function changed() {
    activity += 1;
    writeLocal();
    if (options.send) setStatus("saving");
    schedule(SAVE_AFTER_MS);
  }

  function clearSent(kind, sent) {
    Object.keys(sent).forEach((name) => {
      if (same(dirty[kind][name], sent[name])) delete dirty[kind][name];
    });
  }

  function differences(before, after, excluded) {
    const names = new Set(Object.keys(before || {}).concat(Object.keys(after || {})));
    return Array.from(names).filter((name) => {
      if (excluded && Object.prototype.hasOwnProperty.call(excluded, name)) return false;
      return !same(before ? before[name] : undefined, after ? after[name] : undefined);
    });
  }

  async function send(opts) {
    const batch = { counts: Object.assign({}, dirty.counts), orders: Object.assign({}, dirty.orders) };
    try {
      const payload = Object.assign({ sessionId: options.session.id, revision, lastArea: saver.lastArea }, batch);
      if (trackReceived) payload.receivedSeen = seenFor(batch.counts);
      const reply = await options.send(payload, opts);
      revision = reply.session.revision;
      learnReceived(reply.session);
      clearSent("counts", batch.counts);
      clearSent("orders", batch.orders);
      if (reply.counts) {
        const before = { counts: saver.counts, orders: saver.orders };
        saver.counts = Object.assign({}, reply.counts);
        saver.orders = Object.assign({}, reply.orders);
        overlay();
        if (!same(before.counts, saver.counts) || !same(before.orders, saver.orders)) {
          onRemote({
            counts: differences(before.counts, saver.counts, Object.assign({}, batch.counts, dirty.counts)),
            orders: differences(before.orders, saver.orders, Object.assign({}, batch.orders, dirty.orders)),
          });
        }
      }
      writeLocal();
      if (hasDirty()) schedule(SAVE_AFTER_MS);
      else setStatus("saved");
    } catch (err) {
      if (CLOSED[err && err.code]) {
        saver.forget();
        onClosed(err);
        return;
      }
      setStatus("waiting");
      schedule(RETRY_AFTER_MS);
    }
  }

  saver.setCount = (name, entry) => {
    put(saver.counts, name, entry);
    if (trackReceived) {
      // A change made on top of an unsent change is based on that same screen value.
      if (!own(dirty.counts, name)) dirtySeen[name] = knownReceived.slice();
    }
    dirty.counts[name] = options.localSplit && isLocalAreaKey(name) && entry
      ? Object.assign({}, entry, { localSplit: true }) : entry;
    changed();
  };
  saver.setOrder = (name, qty) => {
    put(saver.orders, name, qty);
    dirty.orders[name] = qty;
    changed();
  };
  saver.setArea = (code) => {
    saver.lastArea = code;
    writeLocal();
  };
  // One save at a time. A flush during a save waits, then sends what is left.
  saver.flush = async (opts) => {
    clearTimeout(timer);
    while (running) await running;
    if (stopped || !options.send || !hasDirty()) return;
    activity += 1;
    running = send(opts);
    try { await running; } finally { running = null; activity += 1; }
  };

  saver.mergeRemote = (reply) => {
    if (stopped) return false;
    const incoming = reply && reply.session ? Number(reply.session.revision) : NaN;
    if (Number.isFinite(incoming) && incoming < revision) return false;
    const before = { counts: saver.counts, orders: saver.orders };
    saver.counts = Object.assign({}, reply.counts);
    saver.orders = Object.assign({}, reply.orders || saver.orders);
    overlay();
    // Advance only when this screen now holds everything the server holds.
    if (!hasDirty() && Number.isFinite(incoming)) revision = incoming;
    learnReceived(reply.session);
    const counts = differences(before.counts, saver.counts, dirty.counts);
    const orders = differences(before.orders, saver.orders, dirty.orders);
    if (!same(before.counts, saver.counts) || !same(before.orders, saver.orders)) {
      onRemote({ background: true, counts, orders });
    }
    return true;
  };

  saver.activity = () => activity;
  saver.busy = () => stopped || running !== null || hasDirty() || holding > 0;
  saver.holdRefresh = () => {
    holding += 1;
    activity += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      holding -= 1;
      activity += 1;
    };
  };
  saver.refreshing = () => !!live;
  saver.stopRefresh = () => { if (live) live.stop(); };
  saver.startRefresh = (config) => {
    if (stopped) return;
    if (live) return;
    const id = String(options.session.id);
    const closedError = (reply) => {
      const submitted = reply.session.status === "submitted";
      return Object.assign(new Error(submitted ? "This count was already submitted." :
        (config.discardedMessage || "That count was thrown away. Start a new one.")), {
        code: submitted ? "already-submitted" : "session-closed",
      });
    };
    const controller = createLiveRefresh({
      immediate: config.immediate,
      isOpen: config.isOpen,
      activity: () => activity,
      busy: () => saver.busy() || !!(config.busy && config.busy()),
      read: config.read,
      isClosed: (reply) => !!(reply && reply.session && String(reply.session.id) === id &&
        reply.session.status && reply.session.status !== "draft"),
      closedError,
      close: (err) => {
        // This device is submitting or throwing away the count itself.
        // Its own request will show the result; if it fails, a later read checks again.
        if (stopped || holding > 0) return;
        saver.forget();
        onClosed(err);
      },
      apply: (reply) => {
        if (!reply || !reply.session || String(reply.session.id) !== id) return;
        if (!reply.counts || typeof reply.counts !== "object" || Array.isArray(reply.counts)) return;
        saver.mergeRemote(reply);
      },
      onStop: (stoppedController) => {
        if (live === stoppedController) live = null;
        if (config.onStop) config.onStop();
      },
    });
    live = controller;
  };
  saver.flushSoon = () => { if (hasDirty()) schedule(300); };
  saver.pending = () => {
    const out = { counts: Object.assign({}, dirty.counts), orders: Object.assign({}, dirty.orders) };
    if (trackReceived) Object.assign(out, { revision, receivedSeen: seenFor(dirty.counts) });
    return out;
  };
  saver.resume = () => { if (hasDirty()) { setStatus("saving"); schedule(0); } };

  const onHide = () => { if (document.visibilityState === "hidden") saver.flush({ keepalive: true }); };
  const onOnline = () => saver.flush();
  saver.stop = () => {
    stopped = true;
    if (live) live.stop();
    clearTimeout(timer);
    if (typeof document !== "undefined" && document.removeEventListener) document.removeEventListener("visibilitychange", onHide);
    if (typeof window !== "undefined" && window.removeEventListener) window.removeEventListener("online", onOnline);
  };
  saver.forget = () => {
    saver.stop();
    dirty = { counts: {}, orders: {} };
    try { storage.removeItem(key); } catch (err) {}
  };

  // Anything typed on this device that never reached the server goes back on top.
  const saved = options.send ? readLocal() : null;
  if (saved) {
    dirty = { counts: saved.counts || {}, orders: saved.orders || {} };
    saver.lastArea = saved.lastArea || "";
    if (trackReceived && saved.receivedSeen && typeof saved.receivedSeen === "object") {
      Object.keys(saved.receivedSeen).forEach((name) => {
        const v = saved.receivedSeen[name];
        if (!Array.isArray(v)) return;
        const fixed = options.localSplit && name.indexOf("998|") === 0 ? "000|" + name.slice(4) : name;
        dirtySeen[fixed] = v.slice();
      });
    }
    // The earlier Location Specific Items area (998) is now Unit 0 (000).
    if (options.localSplit) {
      if (saver.lastArea === "998") saver.lastArea = "000";
      const moved = {};
      Object.keys(dirty.counts).forEach((name) => {
        if (name.indexOf("998|") !== 0) moved[name] = dirty.counts[name];
      });
      Object.keys(dirty.counts).forEach((name) => {
        if (name.indexOf("998|") !== 0) return;
        const now = "000|" + name.slice(4);
        if (!Object.prototype.hasOwnProperty.call(moved, now)) moved[now] = dirty.counts[name];
      });
      dirty.counts = moved;
    }
    // Unsent quantities from the older single-box screen keep the On Floor count.
    if (options.localSplit) Object.keys(dirty.counts).forEach((name) => {
      const entry = dirty.counts[name];
      if (!isLocalAreaKey(name) || !entry || entry.localSplit) return;
      const before = (options.counts || {})[name] || {};
      if (before.e !== null && before.e !== undefined && before.e !== "") {
        dirty.counts[name] = { c: entry.c, e: before.e, localSplit: true };
      } else {
        dirty.counts[name] = Object.assign({}, entry, { localSplit: true });
      }
    });
    // Unsent entries left on this device by the earlier two-unit screen.
    if (options.restoreLegacy && saved.splitVersion !== 2) {
      Object.keys(dirty.counts).forEach((name) => { dirty.counts[name] = options.restoreLegacy(name, dirty.counts[name]); });
    }
    overlay();
  }
  if (options.send && typeof document !== "undefined" && document.addEventListener) document.addEventListener("visibilitychange", onHide);
  if (options.send && typeof window !== "undefined" && window.addEventListener) window.addEventListener("online", onOnline);
  return saver;
}
