// Quiet background reads while a count is open. Nothing here reloads the page.

export const REFRESH_MS = 10000;
export const ENTRY_QUIET_MS = 5000;
export const HINT_MS = 4000;
const REQUEST_TIMEOUT_MS = 20000;

export function createLiveRefresh(config) {
  const doc = typeof document !== "undefined" ? document : null;
  const win = typeof window !== "undefined" ? window : null;
  let timer = null;
  let timeout = null;
  let inFlight = null;
  let ended = false;
  let paused = !!(doc && doc.visibilityState === "hidden");

  const hidden = () => !!doc && doc.visibilityState === "hidden";

  function clearPoll() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  function arm() {
    clearPoll();
    if (!ended && !hidden()) timer = setTimeout(() => { timer = null; arm(); void run(); }, REFRESH_MS);
  }

  function stop() {
    if (ended) return;
    ended = true;
    clearPoll();
    if (timeout !== null) clearTimeout(timeout);
    timeout = null;
    inFlight = null;
    if (doc && doc.removeEventListener) doc.removeEventListener("visibilitychange", onVisibility);
    if (win && win.removeEventListener) {
      win.removeEventListener("pagehide", onPageHide);
      win.removeEventListener("pageshow", onPageShow);
    }
    if (config.onStop) config.onStop(controller);
  }

  function present() {
    if (config.isOpen && !config.isOpen()) { stop(); return false; }
    return !ended;
  }

  async function run() {
    if (ended || hidden() || inFlight) return;
    if (!present()) return;
    try {
      if (config.busy && config.busy()) return;
    } catch (err) { return; }

    const request = {};
    inFlight = request;
    const before = config.activity ? config.activity() : 0;
    let rejectTimeout;
    const expired = new Promise((_, reject) => { rejectTimeout = reject; });
    timeout = setTimeout(() => rejectTimeout(new Error("refresh timed out")), REQUEST_TIMEOUT_MS);
    let again = false;
    try {
      const reply = await Promise.race([Promise.resolve().then(() => config.read()), expired]);
      if (ended || inFlight !== request || !present()) return;
      if (hidden()) return;
      if (config.isClosed && config.isClosed(reply)) {
        config.close(config.closedError(reply));
        return;
      }
      // Someone started typing, saved, or submitted while this read was away.
      // Drop this answer; the next tick reads the server again.
      const moved = config.activity && config.activity() !== before;
      if (request.returned) {
        again = true;
      } else if (moved || (config.busy && config.busy(true))) {
        return;
      } else {
        config.apply(reply);
      }
    } catch (err) {
      if (ended || inFlight !== request) return;
      if (err && (err.code === "already-submitted" || err.code === "session-closed" || err.code === "not-found")) {
        if (!hidden() && present()) {
          try { config.close(err); } catch (closeErr) {}
        }
      } else if (err && (err.code === "unauthorized" || err.code === "session-expired" || err.code === "forbidden" || err.code === "store-ipad-revoked")) {
        stop();
      }
      // Offline or a temporary error: stay quiet and try on the next tick.
    } finally {
      if (inFlight === request) {
        inFlight = null;
        if (timeout !== null) clearTimeout(timeout);
        timeout = null;
      }
      if (again && !ended && !hidden()) void run();
    }
  }

  function onVisibility() {
    if (ended) return;
    if (hidden()) {
      paused = true;
      clearPoll();
      return;
    }
    if (!paused) return;
    paused = false;
    if (!present()) return;
    arm();
    if (inFlight) inFlight.returned = true;
    else void run();
  }

  // Leaving the page for the back/forward cache stops timers; coming back resumes.
  function onPageHide() {
    paused = true;
    clearPoll();
    if (inFlight) inFlight.returned = true;
  }
  function onPageShow() {
    if (!ended && paused && !hidden()) {
      paused = false;
      if (!present()) return;
      arm();
      if (inFlight) inFlight.returned = true;
      else void run();
    }
  }

  const controller = { stop, run };
  if (doc && doc.addEventListener) doc.addEventListener("visibilitychange", onVisibility);
  if (win && win.addEventListener) {
    win.addEventListener("pagehide", onPageHide);
    win.addEventListener("pageshow", onPageShow);
  }
  arm();
  if (config.immediate && !hidden()) void run();
  return controller;
}
