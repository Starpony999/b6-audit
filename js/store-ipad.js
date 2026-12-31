// Store iPad mode (front end).
//
// A device that an admin or Senior Management turned into a store iPad keeps a
// secret device token in localStorage. While that token is there, the app opens
// to "Who's here?" instead of the normal sign-in. Staff tap their name (no PIN)
// and get a short session kept in sessionStorage, so it never replaces or
// reuses anyone's normal sign-in on this device. After 2 minutes with no
// activity, or when they tap "Done / Sign out", the iPad goes back to
// "Who's here?".

export const STORE_IPAD_KEY = "b6audit.storeIpad";
export const STORE_IPAD_SESSION_KEY = "b6audit.storeIpadSession";
export const STORE_IPAD_IDLE_MS = 2 * 60 * 1000;
export const STORE_IPAD_WARN_MS = 30 * 1000;

export const STORE_IPAD_ROUTES = ["store-ipad", "store-ipad-schedule", "logs", "logs-fill", "logs-open", "mytodos"];

function safeStore(storage) {
  try { return storage || null; } catch (err) { return null; }
}

export function readStoreIpadDevice(storage) {
  const store = safeStore(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(STORE_IPAD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.token !== "string" || !parsed.token) return null;
    return parsed;
  } catch (err) {
    return null;
  }
}

export function writeStoreIpadDevice(storage, device) {
  const store = safeStore(storage);
  if (!store) return;
  try {
    if (!device) store.removeItem(STORE_IPAD_KEY);
    else store.setItem(STORE_IPAD_KEY, JSON.stringify(device));
  } catch (err) {}
}

export function readStoreIpadSession(storage) {
  const store = safeStore(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(STORE_IPAD_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.token !== "string" || !parsed.token) return null;
    return parsed;
  } catch (err) {
    return null;
  }
}

export function writeStoreIpadSession(storage, session) {
  const store = safeStore(storage);
  if (!store) return;
  try {
    if (!session) store.removeItem(STORE_IPAD_SESSION_KEY);
    else store.setItem(STORE_IPAD_SESSION_KEY, JSON.stringify(session));
  } catch (err) {}
}

export function storeIpadSessionFresh(session, now) {
  if (!session) return false;
  const last = Number(session.lastActive) || 0;
  return (now || Date.now()) - last < STORE_IPAD_IDLE_MS;
}

// The token api() should send: the store iPad session when one is open.
export function storeIpadRequestToken(sessionStore) {
  const session = readStoreIpadSession(sessionStore);
  return session ? session.token : "";
}

export function storeIpadRouteAllowed(name) {
  return STORE_IPAD_ROUTES.indexOf(String(name || "")) !== -1;
}

export function idleState(lastActive, now) {
  const left = STORE_IPAD_IDLE_MS - ((now || Date.now()) - (Number(lastActive) || 0));
  if (left <= 0) return { state: "expired", secondsLeft: 0 };
  if (left <= STORE_IPAD_WARN_MS) return { state: "warning", secondsLeft: Math.ceil(left / 1000) };
  return { state: "active", secondsLeft: Math.ceil(left / 1000) };
}

export function countdownText(seconds) {
  const n = Math.max(0, Number(seconds) || 0);
  return "Still there? You'll be signed out in " + n + " second" + (n === 1 ? "" : "s") + ".";
}

export function formatEnabledDate(iso) {
  const d = new Date(String(iso || ""));
  if (isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric" }).format(d);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function clear(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

// ---------- Who's here? ----------

export function renderWhoIsHere(root, roster, handlers) {
  const h = handlers || {};
  clear(root);
  const page = el("div", "store-ipad-who");
  const storeName = (roster && roster.storeName) || (h.device && h.device.storeName) || "";
  page.appendChild(el("p", "store-ipad-store muted", storeName));
  page.appendChild(el("h1", "store-ipad-title", "Who's here?"));
  if (h.notice) page.appendChild(el("p", "store-ipad-notice", h.notice));

  if (!roster) {
    page.appendChild(el("p", "muted", h.error || "Loading names…"));
    if (h.error) {
      const retry = el("button", "secondary", "Try again");
      retry.type = "button";
      retry.addEventListener("click", () => h.onRetry && h.onRetry());
      page.appendChild(retry);
    }
  } else {
    const onShift = Array.isArray(roster.onShift) ? roster.onShift : [];
    const others = Array.isArray(roster.others) ? roster.others : [];
    page.appendChild(el("p", "muted store-ipad-hint", roster.scheduleUsed ? "Tap your name to start." : "Tap your name to start."));
    if (!onShift.length) {
      page.appendChild(el("p", "muted store-ipad-empty", roster.scheduleUsed ? "No one is scheduled right now. Use \"Someone else\" below." : "No one is on this store's list yet."));
    }
    const grid = el("div", "store-ipad-names");
    onShift.forEach((person) => {
      const button = el("button", "store-ipad-name", person.name);
      button.type = "button";
      button.dataset.userId = person.userId;
      button.addEventListener("click", () => h.onPick && h.onPick(person, button));
      grid.appendChild(button);
    });
    page.appendChild(grid);

    if (roster.scheduleUsed || others.length) {
      const wrap = el("div", "store-ipad-else");
      const label = el("label", "", "Someone else");
      label.htmlFor = "storeIpadElse";
      label.setAttribute("for", "storeIpadElse");
      const select = el("select", "store-ipad-else-select");
      select.id = "storeIpadElse";
      const first = el("option", "", others.length ? "Choose a name…" : "No other names");
      first.value = "";
      select.appendChild(first);
      others.forEach((person) => {
        const option = el("option", "", person.name);
        option.value = person.userId;
        select.appendChild(option);
      });
      select.disabled = !others.length;
      select.addEventListener("change", () => {
        const person = others.find((p) => String(p.userId) === String(select.value));
        if (person && h.onPick) h.onPick(person, select);
      });
      wrap.append(label, select);
      page.appendChild(wrap);
    }
  }

  const admin = el("button", "link-button store-ipad-admin", "Admin or Senior Management sign-in");
  admin.type = "button";
  admin.addEventListener("click", () => h.onAdmin && h.onAdmin());
  page.appendChild(admin);
  root.appendChild(page);
  return page;
}

// ---------- signed-in home ----------

export function renderStoreIpadHome(root, user, device, handlers) {
  const h = handlers || {};
  clear(root);
  const page = el("div", "store-ipad-home");
  const first = String((user && user.name) || "").trim().split(/\s+/)[0] || "there";
  page.appendChild(el("h1", "store-ipad-title", "Hi, " + first));
  page.appendChild(el("p", "muted", (device && device.storeName) || ""));
  const grid = el("div", "store-ipad-tiles");
  [
    { href: "#/logs", label: "Checklists", icon: "✓" },
    { href: "#/my-todos", label: "To-Dos", icon: "☑" },
    { href: "#/my-schedule", label: "My Schedule", icon: "🗓" },
  ].forEach((tile) => {
    const a = el("a", "store-ipad-tile");
    a.href = tile.href;
    a.appendChild(el("span", "store-ipad-tile-icon", tile.icon));
    a.appendChild(el("span", "store-ipad-tile-label", tile.label));
    grid.appendChild(a);
  });
  page.appendChild(grid);
  root.appendChild(page);
  return page;
}

// ---------- idle watch ----------

export function createIdleWatch(options) {
  const o = options || {};
  const idleMs = o.idleMs || STORE_IPAD_IDLE_MS;
  const warnMs = o.warnMs || STORE_IPAD_WARN_MS;
  const now = o.now || (() => Date.now());
  let last = o.lastActive || now();
  let timer = null;
  let stopped = true;

  const check = () => {
    if (stopped) return;
    const left = idleMs - (now() - last);
    if (left <= 0) {
      stop();
      if (o.onExpire) o.onExpire();
      return;
    }
    if (left <= warnMs) {
      if (o.onWarn) o.onWarn(Math.ceil(left / 1000));
    } else if (o.onActive) {
      o.onActive();
    }
  };

  const touch = () => {
    if (stopped) return;
    last = now();
    if (o.onTouch) o.onTouch(last);
    if (o.onActive) o.onActive();
  };

  function start() {
    stopped = false;
    if (timer) clearInterval(timer);
    timer = setInterval(check, o.tickMs || 1000);
    check();
  }

  function stop() {
    stopped = true;
    if (timer) clearInterval(timer);
    timer = null;
  }

  return { start, stop, touch, check, lastActive: () => last, setLastActive: (t) => { last = t; } };
}

// ---------- Settings card ----------

export function canManageStoreIpads(user) {
  if (!user) return false;
  if (user.admin === true || String(user.role || "").toLowerCase() === "admin") return true;
  const roles = user.storeRoles && typeof user.storeRoles === "object" ? user.storeRoles : {};
  return Object.keys(roles).some((code) => String(roles[code] || "").toLowerCase() === "gm");
}

export function renderStoreIpadSettingsCard(user, ctx) {
  if (!user || !ctx || ctx.viewingAs || typeof ctx.api !== "function" || !canManageStoreIpads(user)) return null;
  const card = el("section", "card");
  card.id = "settings-store-ipad";
  card.appendChild(el("h2", "", "Store iPads"));
  card.appendChild(el("p", "muted", "A store iPad opens to \"Who's here?\". Staff tap their name, see only Checklists, To-Dos, and My Schedule, and are signed out after 2 minutes of no use."));
  const here = el("div", "store-ipad-settings-here");
  const list = el("div", "store-ipad-settings-list");
  const rollout = el("div", "store-ipad-settings-rollout");
  const status = el("p", "muted", "");
  status.id = "storeIpadSettingsStatus";
  status.setAttribute("role", "status");
  card.append(here, list, rollout, status);
  const setStatus = (text, error) => {
    status.textContent = text || "";
    status.className = error ? "error" : "muted";
  };
  const device = ctx.device || null;

  const paintHere = () => {
    clear(here);
    if (device) {
      here.appendChild(el("p", "store-ipad-settings-current", "This device is the " + (device.storeName || device.store) + " store iPad" + (device.label ? " (" + device.label + ")" : "") + "."));
      const off = el("button", "secondary", "Turn off store iPad mode on this device");
      off.type = "button";
      off.id = "storeIpadTurnOff";
      off.addEventListener("click", async () => {
        off.disabled = true;
        try {
          await ctx.api("disableStoreIpad", { deviceToken: device.token });
          if (ctx.onTurnedOff) ctx.onTurnedOff();
        } catch (err) {
          off.disabled = false;
          setStatus((err && err.message) || "Could not turn it off.", true);
        }
      });
      here.appendChild(off);
      return;
    }
    const row = el("div", "store-ipad-settings-enable");
    const storeLabel = el("label", "", "Store");
    storeLabel.htmlFor = "storeIpadStore";
    storeLabel.setAttribute("for", "storeIpadStore");
    const select = el("select");
    select.id = "storeIpadStore";
    storeSelect = select;
    const nameLabel = el("label", "", "Name for this iPad (optional)");
    nameLabel.htmlFor = "storeIpadLabel";
    nameLabel.setAttribute("for", "storeIpadLabel");
    const input = el("input");
    input.type = "text";
    input.id = "storeIpadLabel";
    input.maxLength = 60;
    input.placeholder = "For example, Cleaning iPad";
    const button = el("button", "", "Make this device a store iPad");
    button.type = "button";
    button.id = "storeIpadEnable";
    button.disabled = true;
    enableButton = button;
    select.addEventListener("change", () => {
      button.disabled = !select.value;
      const picked = select.options[select.selectedIndex];
      button.textContent = select.value && picked ? "Make this device the " + picked.textContent + " store iPad" : "Make this device a store iPad";
    });
    row.append(storeLabel, select, nameLabel, input, button);
    here.appendChild(row);
    button.addEventListener("click", async () => {
      if (!select.value || button.disabled) return;
      button.disabled = true;
      setStatus("Setting up…", false);
      try {
        const result = await ctx.api("enableStoreIpad", { store: select.value, label: input.value });
        if (ctx.onEnabled) await ctx.onEnabled(result);
      } catch (err) {
        button.disabled = false;
        setStatus((err && err.message) || "Could not set up this iPad.", true);
      }
    });
    ctx.api("listStoreIpads", {}).then((data) => {
      fillStores(data);
      paintList(data);
      paintRollout(data);
    }).catch((err) => setStatus((err && err.message) || "Could not load store iPads.", true));
  };

  const paintRollout = (data) => {
    clear(rollout);
    if (!data || !data.canSetStores) return;
    rollout.appendChild(el("h3", "", "Stores that can use store iPads"));
    rollout.appendChild(el("p", "muted", "Only these stores can be set up as store iPads. Add a store here when you're ready to roll it out."));
    const enabled = data.enabledStores || [];
    const boxes = [];
    (data.allStores || []).forEach((store) => {
      const row = el("label", "store-ipad-rollout-row");
      const box = el("input");
      box.type = "checkbox";
      box.value = store.code;
      box.checked = enabled.indexOf(store.code) !== -1;
      row.append(box, document.createTextNode(" " + store.name));
      rollout.appendChild(row);
      boxes.push(box);
    });
    const save = el("button", "secondary", "Save stores");
    save.type = "button";
    save.id = "storeIpadSaveStores";
    save.addEventListener("click", async () => {
      const stores = boxes.filter((box) => box.checked).map((box) => box.value);
      if (!stores.length) {
        setStatus("Keep at least one store, or revoke the store iPads instead.", true);
        return;
      }
      save.disabled = true;
      try {
        const result = await ctx.api("setStoreIpadStores", { stores });
        paintList(result);
        paintRollout(result);
        fillStores(result);
        setStatus("Saved.", false);
      } catch (err) {
        setStatus((err && err.message) || "Could not save the stores.", true);
      } finally {
        save.disabled = false;
      }
    });
    rollout.appendChild(save);
  };

  let storeSelect = null;
  let enableButton = null;
  const fillStores = (data) => {
    if (!storeSelect) return;
    while (storeSelect.options.length) storeSelect.remove(0);
    (data.stores || []).forEach((store) => {
      const option = el("option", "", store.name);
      option.value = store.code;
      storeSelect.appendChild(option);
    });
    if (storeSelect.options.length) {
      storeSelect.selectedIndex = 0;
      storeSelect.dispatchEvent(new Event("change"));
    } else if (enableButton) {
      enableButton.disabled = true;
    }
  };

  const paintList = (data) => {
    clear(list);
    const devices = (data && data.devices) || [];
    list.appendChild(el("h3", "", "Store iPads turned on"));
    if (!devices.length) {
      list.appendChild(el("p", "muted", "No store iPads are turned on."));
      return;
    }
    const table = el("ul", "store-ipad-device-list");
    devices.forEach((item) => {
      const li = el("li", "store-ipad-device");
      const text = el("div", "store-ipad-device-text");
      text.appendChild(el("strong", "", item.label || item.storeName));
      const when = formatEnabledDate(item.enabledAt);
      text.appendChild(el("span", "muted", [item.storeName, when ? "turned on " + when : "", item.enabledByName ? "by " + item.enabledByName : ""].filter(Boolean).join(" · ")));
      li.appendChild(text);
      if (device && device.deviceId && device.deviceId === item.deviceId) {
        li.appendChild(el("span", "muted", "This device"));
      }
      const revoke = el("button", "secondary store-ipad-revoke", "Revoke");
      revoke.type = "button";
      revoke.addEventListener("click", async () => {
        if (typeof window !== "undefined" && window.confirm && !window.confirm("Revoke " + (item.label || "this store iPad") + "? It goes back to the normal sign-in right away.")) return;
        revoke.disabled = true;
        try {
          const result = await ctx.api("revokeStoreIpad", { deviceId: item.deviceId });
          if (device && device.deviceId === item.deviceId && ctx.onTurnedOff) {
            ctx.onTurnedOff();
            return;
          }
          paintList(result);
          setStatus("Revoked. That iPad goes back to the normal sign-in.", false);
        } catch (err) {
          revoke.disabled = false;
          setStatus((err && err.message) || "Could not revoke that iPad.", true);
        }
      });
      li.appendChild(revoke);
      table.appendChild(li);
    });
    list.appendChild(table);
  };

  paintHere();
  if (device) {
    ctx.api("listStoreIpads", {}).then((data) => { paintList(data); paintRollout(data); }).catch((err) => setStatus((err && err.message) || "Could not load store iPads.", true));
  }
  return card;
}
