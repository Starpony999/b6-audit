// "My Shifts" Home widget: the signed-in person's upcoming shifts (Pizza Ranch, 7shifts).
// Managers and up also get a "Store schedule" link to #/schedule.

export const MY_SHIFTS_PREVIEW_COUNT = 3;
export const MY_SHIFTS_LINK = "https://app.7shifts.com/";
export const MY_SHIFTS_TEXT = {
  loading: "Loading your shifts…",
  empty: "No shifts in the next 2 weeks",
  notLinked: "Your 7shifts account isn't linked to this email. Ask your manager.",
  notConfigured: "Shifts aren't set up yet. Check back soon.",
  error: "Shifts couldn't be loaded right now. Try again in a few minutes.",
  preview: "Shifts aren't shown when previewing a level. View as a person to see their shifts.",
};

const RANCH = { WPR: true, CPR: true };
const MANAGER_LEVELS = { manager: true, gm: true, admin: true };

function storeCode(store) {
  if (store && typeof store === "object") return String(store.code || "").trim().toUpperCase();
  return String(store || "").trim().toUpperCase();
}

export function isPizzaRanchUser(user, stores) {
  const list = Array.isArray(stores) ? stores.map(storeCode) : [];
  if (list.some((code) => RANCH[code])) return true;
  const roles = user && user.storeRoles && typeof user.storeRoles === "object" ? Object.keys(user.storeRoles) : [];
  return roles.map(storeCode).some((code) => RANCH[code]);
}

// Same people who see the My Shifts Home widget for the stores currently in view
// (company switch, View as, and mixed store roles all flow through `stores`).
export function canSeeMyShifts(user, stores) {
  if (!user) return false;
  const list = Array.isArray(stores) ? stores.map(storeCode).filter(Boolean) : [];
  if (list.length) return list.some((code) => RANCH[code]);
  return isPizzaRanchUser(user, stores);
}

export function canSeeStoreSchedule(user, stores) {
  if (!user) return false;
  const admin = user.admin === true || String(user.role || "").toLowerCase() === "admin";
  if (admin) return true;
  const roles = user.storeRoles && typeof user.storeRoles === "object" ? user.storeRoles : {};
  return Object.keys(roles).some((code) => RANCH[storeCode(code)] && MANAGER_LEVELS[String(roles[code] || "").toLowerCase()]);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function dayNumber(key) {
  const p = String(key || "").split("-").map(Number);
  if (p.length !== 3 || !p[0]) return NaN;
  return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000);
}

export function chicagoTodayKey(now) {
  const d = now instanceof Date ? now : new Date();
  const parts = {};
  new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(d).forEach((part) => { parts[part.type] = part.value; });
  return parts.year + "-" + parts.month + "-" + parts.day;
}

export function shiftDayLabel(dateKey, todayKey) {
  const diff = dayNumber(dateKey) - dayNumber(todayKey);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  const p = String(dateKey || "").split("-").map(Number);
  if (p.length !== 3 || !p[0]) return String(dateKey || "");
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2], 12));
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(d);
}

function shortClock(label) {
  return String(label || "").replace(/:00(?=\s|$)/, "");
}

export function shiftTimeRange(shift) {
  const s = String(shift.startLabel || "");
  const e = String(shift.endLabel || "");
  const sfx = s.slice(-2);
  const efx = e.slice(-2);
  const start = sfx === efx ? shortClock(s.slice(0, -3)) : shortClock(s);
  return start + "–" + shortClock(e) + (shift.endsNextDay ? " (next day)" : "");
}

export function shiftLine(shift, todayKey) {
  const day = shift.inProgress ? "Now" : shiftDayLabel(shift.date, todayKey);
  return [day + " " + shiftTimeRange(shift), shift.location, shift.role].filter(Boolean).join(" · ");
}

function shiftRow(shift, todayKey) {
  const row = el("li", "my-shifts-row" + (shift.inProgress ? " is-now" : ""));
  row.appendChild(el("span", "my-shifts-when", shiftLine(shift, todayKey)));
  if (shift.note) row.appendChild(el("span", "my-shifts-note muted", shift.note));
  return row;
}

// state: { status: "loading" | "ready" | "error", data, expanded }
export function renderMyShiftsWidget(host, state, options) {
  const opts = options || {};
  const s = state || { status: "loading" };
  host.textContent = "";
  const panel = el("section", "home-panel my-shifts");
  panel.dataset.widget = "myShifts";
  const head = el("div", "home-section-head");
  head.appendChild(el("h2", "", "My Shifts"));
  panel.appendChild(head);
  const data = s.data || {};
  const todayKey = opts.todayKey || chicagoTodayKey(opts.now);

  if (s.status === "loading") {
    panel.appendChild(el("p", "muted home-empty my-shifts-loading", MY_SHIFTS_TEXT.loading));
  } else if (s.status === "error") {
    panel.appendChild(el("p", "muted home-empty", MY_SHIFTS_TEXT.error));
  } else if (data.state === "ok") {
    const shifts = Array.isArray(data.shifts) ? data.shifts : [];
    if (!shifts.length) {
      panel.appendChild(el("p", "muted home-empty", MY_SHIFTS_TEXT.empty));
    } else {
      const shown = s.expanded ? shifts : shifts.slice(0, MY_SHIFTS_PREVIEW_COUNT);
      const list = el("ul", "my-shifts-list");
      shown.forEach((shift) => list.appendChild(shiftRow(shift, todayKey)));
      panel.appendChild(list);
      if (shifts.length > MY_SHIFTS_PREVIEW_COUNT) {
        const more = el("button", "button secondary my-shifts-toggle", s.expanded ? "Show fewer" : "See all (" + shifts.length + ")");
        more.type = "button";
        more.setAttribute("aria-expanded", s.expanded ? "true" : "false");
        more.addEventListener("click", () => {
          s.expanded = !s.expanded;
          renderMyShiftsWidget(host, s, opts);
        });
        panel.appendChild(more);
      }
    }
  } else {
    const key = data.state === "not-linked" ? "notLinked"
      : data.state === "not-configured" ? "notConfigured"
      : data.state === "preview" ? "preview"
      : "error";
    panel.appendChild(el("p", "muted home-empty", data.message && key !== "error" ? data.message : MY_SHIFTS_TEXT[key]));
  }

  const foot = el("div", "my-shifts-foot");
  if (opts.showStoreSchedule || data.canSeeStoreSchedule) {
    const link = el("a", "my-shifts-store", "Store schedule");
    link.href = "#/schedule";
    foot.appendChild(link);
  }
  const open = el("a", "my-shifts-open muted", "Open 7shifts ↗");
  open.href = MY_SHIFTS_LINK;
  open.target = "_blank";
  open.rel = "noopener noreferrer";
  open.title = "Swap shifts or request time off in 7shifts";
  foot.appendChild(open);
  panel.appendChild(foot);
  host.appendChild(panel);
  return panel;
}

// Keeps one fetch per Home visit per person, so layout redraws don't refetch.
const memo = { key: "", promise: null, state: null, epoch: 0 };
const mountedHosts = [];

function hostIsLive(host) {
  return !!(host && (host.isConnected === undefined || host.isConnected));
}

function rememberHost(host, opts) {
  host._myShiftsOpts = opts;
  if (mountedHosts.indexOf(host) === -1) mountedHosts.push(host);
}

function redrawMountedHosts() {
  for (let i = mountedHosts.length - 1; i >= 0; i -= 1) {
    const host = mountedHosts[i];
    if (!hostIsLive(host)) {
      mountedHosts.splice(i, 1);
      continue;
    }
    renderMyShiftsWidget(host, memo.state, host._myShiftsOpts || {});
  }
}

export function resetMyShiftsMemo() {
  memo.key = "";
  memo.promise = null;
  memo.state = null;
  memo.epoch += 1;
  mountedHosts.length = 0;
}

export function mountMyShifts(host, ctx) {
  const user = (ctx && ctx.user) || {};
  const key = String(user.email || "").toLowerCase() + "|" + JSON.stringify((ctx && ctx.viewingAs) || "");
  if (memo.key !== key) {
    memo.key = key;
    memo.promise = null;
    memo.state = { status: "loading" };
    memo.epoch += 1;
    mountedHosts.length = 0;
  }
  const opts = {
    now: ctx && ctx.now,
    showStoreSchedule: canSeeStoreSchedule(user, ctx && ctx.stores),
  };
  rememberHost(host, opts);
  renderMyShiftsWidget(host, memo.state, opts);
  if (!memo.promise && ctx && typeof ctx.api === "function") {
    const epoch = memo.epoch;
    memo.promise = Promise.resolve()
      .then(() => ctx.api("getMyShifts"))
      .then((data) => {
        if (epoch !== memo.epoch) return;
        memo.state = { status: "ready", data: data || {}, expanded: false };
      })
      .catch((err) => {
        if (epoch !== memo.epoch) return;
        memo.state = { status: "error", error: err };
      })
      .then(() => {
        if (epoch !== memo.epoch) return;
        redrawMountedHosts();
      });
  }
  host.classList.add("my-shifts-host");
  host._myShiftsReady = memo.promise;
  return memo.promise;
}

// In-app My Schedule page for people who can see My Shifts but not the store schedule.
export function renderMyShiftsPage(root, ctx) {
  if (!root) return null;
  root.textContent = "";
  const page = el("div", "store-schedule my-schedule-page");
  const top = el("div", "sched-top no-print");
  const back = el("a", "button secondary", "← Home");
  back.href = "#/home";
  top.appendChild(back);
  page.appendChild(top);
  const head = el("div", "sched-head");
  head.appendChild(el("h1", "sched-title", "My Schedule"));
  page.appendChild(head);
  const host = el("div", "my-shifts-host");
  page.appendChild(host);
  root.appendChild(page);
  resetMyShiftsMemo();
  mountMyShifts(host, ctx || {});
  return page;
}
