// Keeps a count safe while someone walks the store. Every number is written to
// this device right away and sent to the server a moment later. Only what
// changed is sent, so two people can count different areas at the same time.

const PREFIX = "b6inventory.draft.v1:";
const SAVE_AFTER_MS = 1500;
const RETRY_AFTER_MS = 10000;
const CLOSED = { "already-submitted": true, "session-closed": true, "not-found": true };

function browserStorage() {
  try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (err) { return null; }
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
    try { storage.setItem(key, JSON.stringify({ counts: dirty.counts, orders: dirty.orders, lastArea: saver.lastArea })); } catch (err) {}
  }

  function put(target, name, value) {
    const empty = value === null || (typeof value === "object" && value.c === null && value.e === null);
    if (empty) delete target[name];
    else target[name] = value;
  }

  function overlay() {
    Object.keys(dirty.counts).forEach((name) => put(saver.counts, name, dirty.counts[name]));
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
    writeLocal();
    if (options.send) setStatus("saving");
    schedule(SAVE_AFTER_MS);
  }

  function clearSent(kind, sent) {
    Object.keys(sent).forEach((name) => {
      if (same(dirty[kind][name], sent[name])) delete dirty[kind][name];
    });
  }

  async function send(opts) {
    const batch = { counts: Object.assign({}, dirty.counts), orders: Object.assign({}, dirty.orders) };
    try {
      const reply = await options.send(Object.assign({ sessionId: options.session.id, revision, lastArea: saver.lastArea }, batch), opts);
      revision = reply.session.revision;
      clearSent("counts", batch.counts);
      clearSent("orders", batch.orders);
      if (reply.counts) {
        const before = { counts: saver.counts, orders: saver.orders };
        saver.counts = Object.assign({}, reply.counts);
        saver.orders = Object.assign({}, reply.orders);
        overlay();
        if (!same(before.counts, saver.counts) || !same(before.orders, saver.orders)) onRemote();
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
    dirty.counts[name] = entry;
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
    running = send(opts);
    try { await running; } finally { running = null; }
  };
  saver.flushSoon = () => { if (hasDirty()) schedule(300); };
  saver.pending = () => ({ counts: Object.assign({}, dirty.counts), orders: Object.assign({}, dirty.orders) });
  saver.resume = () => { if (hasDirty()) { setStatus("saving"); schedule(0); } };

  const onHide = () => { if (document.visibilityState === "hidden") saver.flush({ keepalive: true }); };
  const onOnline = () => saver.flush();
  saver.stop = () => {
    stopped = true;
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
    overlay();
  }
  if (options.send && typeof document !== "undefined" && document.addEventListener) document.addEventListener("visibilitychange", onHide);
  if (options.send && typeof window !== "undefined" && window.addEventListener) window.addEventListener("online", onOnline);
  return saver;
}
