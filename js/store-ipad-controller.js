import {
  countdownText,
  createIdleWatch,
  readStoreIpadDevice,
  writeStoreIpadDevice,
  readStoreIpadSession,
  writeStoreIpadSession,
  storeIpadSessionFresh,
  storeIpadRouteAllowed,
  renderWhoIsHere,
  renderStoreIpadHome,
  canManageStoreIpads,
} from "./store-ipad.js";

// ---------- controller ----------
//
// hooks from app.js:
//   api, state, go, applyMe, clearPersonState, showLogin, renderSettingsAgain
export function createStoreIpadController(hooks) {
  const h = hooks;
  const local = () => { try { return localStorage; } catch (err) { return null; } };
  const session = () => { try { return sessionStorage; } catch (err) { return null; } };
  let device = readStoreIpadDevice(local());
  let mode = "off"; // off | who | person | admin
  let roster = null;
  let rosterError = "";
  let notice = "";
  let watch = null;
  let bar = null;
  let warn = null;
  let rosterRequest = 0;

  const rootEl = () => document.getElementById("storeIpadRoot");

  function isDevice() { return !!device; }
  function isPerson() { return mode === "person"; }

  function setClasses() {
    const html = document.documentElement;
    html.classList.toggle("store-ipad", !!device);
    html.classList.toggle("store-ipad-person", mode === "person");
    html.classList.toggle("store-ipad-who-mode", mode === "who");
    html.classList.toggle("store-ipad-admin", mode === "admin");
  }

  function ensureBar() {
    if (bar) return bar;
    bar = document.createElement("div");
    bar.id = "storeIpadBar";
    bar.className = "store-ipad-bar no-print";
    bar.hidden = true;
    const who = document.createElement("span");
    who.className = "store-ipad-bar-who";
    who.id = "storeIpadBarWho";
    const done = document.createElement("button");
    done.type = "button";
    done.className = "store-ipad-done";
    done.id = "storeIpadDone";
    done.textContent = "Done / Sign out";
    done.addEventListener("click", () => signOutPerson(""));
    bar.append(who, done);
    document.body.appendChild(bar);

    warn = document.createElement("div");
    warn.id = "storeIpadWarn";
    warn.className = "store-ipad-warn no-print";
    warn.hidden = true;
    warn.setAttribute("role", "status");
    const text = document.createElement("p");
    text.id = "storeIpadWarnText";
    const stay = document.createElement("button");
    stay.type = "button";
    stay.className = "store-ipad-stay";
    stay.textContent = "I'm still here";
    stay.addEventListener("click", (event) => {
      event.stopPropagation();
      if (watch) watch.touch();
    });
    warn.append(text, stay);
    document.body.appendChild(warn);
    return bar;
  }

  function paintBar() {
    ensureBar();
    const signed = mode === "person" || mode === "admin";
    bar.hidden = !signed;
    document.documentElement.classList.toggle("store-ipad-bar-on", signed);
    const who = document.getElementById("storeIpadBarWho");
    const user = h.state.user;
    if (who) who.textContent = signed && user ? (mode === "admin" ? "Signed in: " : "") + (user.name || "") : "";
    const done = document.getElementById("storeIpadDone");
    if (done) done.textContent = mode === "admin" ? "Sign out" : "Done / Sign out";
    if (!signed && warn) warn.hidden = true;
  }

  function hideWarn() {
    if (warn) warn.hidden = true;
  }

  function showWarn(seconds) {
    ensureBar();
    warn.hidden = false;
    const text = document.getElementById("storeIpadWarnText");
    if (text) text.textContent = countdownText(seconds);
  }

  function saveLastActive(t) {
    const s = readStoreIpadSession(session());
    if (!s) return;
    s.lastActive = t;
    writeStoreIpadSession(session(), s);
  }

  function startWatch(lastActive) {
    stopWatch();
    watch = createIdleWatch({
      lastActive: lastActive || Date.now(),
      onTouch: saveLastActive,
      onActive: hideWarn,
      onWarn: showWarn,
      onExpire: () => signOutPerson("Signed out after 2 minutes of no use."),
    });
    watch.start();
  }

  function stopWatch() {
    if (watch) watch.stop();
    watch = null;
    hideWarn();
  }

  const activityEvents = ["pointerdown", "keydown", "touchstart", "input", "change", "scroll"];
  let listening = false;
  function listen() {
    if (listening) return;
    listening = true;
    activityEvents.forEach((name) => {
      document.addEventListener(name, () => {
        if (watch && (mode === "person" || mode === "admin")) watch.touch();
      }, { capture: true, passive: true });
    });
    document.addEventListener("visibilitychange", () => {
      if (watch && document.visibilityState === "visible") watch.check();
    });
  }

  function dropPerson() {
    stopWatch();
    writeStoreIpadSession(session(), null);
    try { h.clearPersonState(); } catch (err) {}
    h.state.user = null;
    h.state.stores = [];
  }

  async function signOutPerson(message) {
    const s = readStoreIpadSession(session());
    dropPerson();
    // The session is cleared above, so revoke it with its own token.
    if (s && s.token) h.apiWithToken("logout", s.token).catch(() => {});
    notice = message || "";
    showWho();
  }

  function forgetDevice() {
    device = null;
    writeStoreIpadDevice(local(), null);
    dropPerson();
    mode = "off";
    setClasses();
    paintBar();
  }

  async function loadRoster() {
    const mine = ++rosterRequest;
    rosterError = "";
    try {
      const data = await h.api("storeIpadRoster", { deviceToken: device.token });
      if (mine !== rosterRequest) return;
      roster = data;
      const next = Object.assign({}, device, { store: data.store, storeName: data.storeName, label: data.label });
      device = next;
      writeStoreIpadDevice(local(), device);
    } catch (err) {
      if (mine !== rosterRequest) return;
      if (err && err.code === "store-ipad-revoked") {
        forgetDevice();
        h.showLogin("This iPad is no longer set up as a store iPad.");
        return;
      }
      roster = null;
      rosterError = (err && err.message) || "Names couldn't be loaded right now.";
    }
    if (mode === "who") paintWho();
  }

  function paintWho() {
    const root = rootEl();
    if (!root) return;
    renderWhoIsHere(root, roster, {
      device,
      notice,
      error: rosterError,
      onRetry: () => { rosterError = ""; paintWho(); loadRoster(); },
      onPick: (person, button) => pick(person, button),
      onAdmin: () => showAdminLogin(),
    });
  }

  function showWho() {
    if (!device) return;
    mode = "who";
    stopWatch();
    setClasses();
    paintBar();
    h.go({ name: "store-ipad" }, { replace: true });
    paintWho();
    loadRoster();
  }

  function showHome() {
    mode = "person";
    setClasses();
    paintBar();
    const root = rootEl();
    if (root) renderStoreIpadHome(root, h.state.user, device, {});
  }

  async function pick(person, button) {
    if (button) button.disabled = true;
    notice = "";
    try {
      const result = await h.api("storeIpadSignIn", { deviceToken: device.token, userId: person.userId });
      writeStoreIpadSession(session(), { token: result.token, lastActive: Date.now(), userId: person.userId });
      const me = await h.api("me");
      h.applyMe(me);
      mode = "person";
      listen();
      startWatch(Date.now());
      setClasses();
      paintBar();
      h.go({ name: "store-ipad" }, { replace: true });
      showHome();
    } catch (err) {
      if (button) button.disabled = false;
      if (err && err.code === "store-ipad-revoked") {
        forgetDevice();
        h.showLogin("This iPad is no longer set up as a store iPad.");
        return;
      }
      notice = (err && err.message) || "Couldn't sign in. Try again.";
      paintWho();
      loadRoster();
    }
  }

  function showAdminLogin() {
    mode = "admin-login";
    setClasses();
    h.showLogin("");
    const host = document.getElementById("loginForm");
    if (host && !document.getElementById("storeIpadAdminBack")) {
      const back = document.createElement("button");
      back.type = "button";
      back.id = "storeIpadAdminBack";
      back.className = "secondary store-ipad-admin-back";
      back.textContent = "← Back to Who's here?";
      back.addEventListener("click", () => showWho());
      host.parentElement.insertBefore(back, host);
    }
    const back = document.getElementById("storeIpadAdminBack");
    if (back) back.hidden = false;
  }

  // Called by app.js after a normal password sign-in.
  async function afterPasswordLogin(data) {
    if (!device) return false;
    const back = document.getElementById("storeIpadAdminBack");
    if (back) back.hidden = true;
    // Never keep a normal sign-in saved on a store iPad.
    try { localStorage.removeItem("b6audit.token"); } catch (err) {}
    if (!canManageStoreIpads(data.user)) {
      try { await h.apiWithToken("logout", data.token); } catch (err) {}
      notice = "Only an admin or Senior Management can change this iPad.";
      showWho();
      return true;
    }
    writeStoreIpadSession(session(), { token: data.token, lastActive: Date.now(), admin: true });
    h.applyMe(await h.api("me"));
    mode = "admin";
    listen();
    startWatch(Date.now());
    setClasses();
    paintBar();
    h.go({ name: "settings", section: "store-ipads" }, { replace: true });
    return true;
  }

  // App start. Returns true when the store iPad handled the start.
  async function boot() {
    if (!device) return false;
    // A normal sign-in left on this device is not used in store iPad mode.
    try { localStorage.removeItem("b6audit.token"); } catch (err) {}
    const saved = readStoreIpadSession(session());
    if (saved && storeIpadSessionFresh(saved, Date.now())) {
      try {
        const me = await h.api("me");
        h.applyMe(me);
        mode = saved.admin ? "admin" : "person";
        listen();
        startWatch(saved.lastActive);
        setClasses();
        paintBar();
        if (mode === "admin") {
          h.go({ name: "settings", section: "store-ipads" }, { replace: true });
        } else {
          const route = h.routeFromHash(location.hash || "");
          if (!storeIpadRouteAllowed(route.name) || route.name === "store-ipad") {
            h.go({ name: "store-ipad" }, { replace: true });
          } else {
            h.openCurrentRoute();
          }
        }
        return true;
      } catch (err) {
        writeStoreIpadSession(session(), null);
      }
    } else if (saved) {
      writeStoreIpadSession(session(), null);
      if (saved.token) h.apiWithToken("logout", saved.token).catch(() => {});
    }
    showWho();
    return true;
  }

  // Route guard. Returns true when it redirected.
  function guardRoute(route) {
    if (!device) return false;
    const name = route && route.name;
    if (mode === "person") {
      if (storeIpadRouteAllowed(name)) return false;
      h.go({ name: "store-ipad" }, { replace: true });
      return true;
    }
    if (mode === "admin") {
      if (name === "settings" && route && route.section === "store-ipads") return false;
      h.go({ name: "settings", section: "store-ipads" }, { replace: true });
      return true;
    }
    if (mode === "admin-login") {
      if (name === "login") return false;
      showWho();
      return true;
    }
    // Who's here (or not decided yet).
    if (name === "store-ipad") return false;
    if (mode === "off") return false;
    h.go({ name: "store-ipad" }, { replace: true });
    return true;
  }

  function onRoute(route) {
    if (!device) return;
    if (mode === "person" && route.name === "store-ipad") showHome();
    if (mode === "who" && route.name === "store-ipad") paintWho();
    if (mode === "person" && route.name === "store-ipad-schedule") h.renderSchedule(document.getElementById("storeIpadScheduleRoot"));
  }

  async function onEnabled(result) {
    const d = result.device || {};
    device = { token: result.deviceToken, deviceId: d.deviceId, store: d.store, storeName: d.storeName, label: d.label };
    writeStoreIpadDevice(local(), device);
    // Sign the admin or Senior Management out, so the iPad is not left open.
    const token = (() => { try { return localStorage.getItem("b6audit.token") || ""; } catch (err) { return ""; } })();
    const adminSession = readStoreIpadSession(session());
    try { if (token) await h.apiWithToken("logout", token); } catch (err) {}
    try { localStorage.removeItem("b6audit.token"); } catch (err) {}
    if (adminSession && adminSession.token) {
      try { await h.apiWithToken("logout", adminSession.token); } catch (err) {}
    }
    writeStoreIpadSession(session(), null);
    stopWatch();
    try { h.clearPersonState(); } catch (err) {}
    h.state.user = null;
    notice = "This iPad is now the " + (d.storeName || d.store) + " store iPad.";
    showWho();
  }

  function onTurnedOff() {
    forgetDevice();
    h.showLogin("Store iPad mode is off on this device.");
  }

  function settingsContext() {
    return {
      device: device ? { token: device.token, deviceId: device.deviceId, store: device.store, storeName: device.storeName, label: device.label } : null,
      onEnabled,
      onTurnedOff,
    };
  }

  function sessionEnded() {
    if (!device) return;
    if (mode !== "person" && mode !== "admin") return;
    dropPerson();
    notice = "";
    showWho();
  }

  function deviceRevoked() {
    if (!device) return;
    forgetDevice();
    h.showLogin("This iPad is no longer set up as a store iPad.");
  }

  return {
    isDevice,
    isPerson,
    boot,
    guardRoute,
    onRoute,
    afterPasswordLogin,
    signOutPerson,
    settingsContext,
    sessionEnded,
    deviceRevoked,
    mode: () => mode,
    device: () => device,
  };
}
