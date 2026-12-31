// Store Schedule (#/schedule): the whole store's shifts for managers and up at Pizza Ranch.
// Day view (Today by default, prev/next day) and a week view. Print / Save PDF prints the day.

import { shiftTimeRange, chicagoTodayKey } from "./my-shifts.js";

const state = {
  store: "",
  date: "",
  view: "day",
  status: "idle",
  data: null,
  error: "",
  epoch: 0,
};

export function resetStoreSchedule() {
  state.store = "";
  state.date = "";
  state.view = "day";
  state.status = "idle";
  state.data = null;
  state.error = "";
  state.epoch += 1;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function addDaysKey(key, days) {
  const p = String(key || "").split("-").map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + days, 12));
  return d.toISOString().slice(0, 10);
}

export function longDayLabel(key) {
  const p = String(key || "").split("-").map(Number);
  if (p.length !== 3 || !p[0]) return String(key || "");
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2], 12));
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(d);
}

function shortDayLabel(key) {
  const p = String(key || "").split("-").map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2], 12));
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(d);
}

// Groups shifts by department (or role), keeping start-time order inside each group.
export function groupShifts(shifts) {
  const groups = [];
  const byName = {};
  (shifts || []).slice().sort((a, b) => String(a.start).localeCompare(String(b.start)) || String(a.name).localeCompare(String(b.name))).forEach((shift) => {
    const name = String(shift.group || shift.role || "Other");
    if (!byName[name]) {
      byName[name] = { name, shifts: [] };
      groups.push(byName[name]);
    }
    byName[name].shifts.push(shift);
  });
  groups.sort((a, b) => a.name.localeCompare(b.name));
  return groups;
}

function shiftRow(shift, showRole) {
  const row = el("li", "sched-row" + (shift.open ? " is-open" : ""));
  row.appendChild(el("span", "sched-time", shiftTimeRange(shift)));
  row.appendChild(el("span", "sched-name", shift.open ? "Open shift" : (shift.name || "Team member")));
  if (showRole !== false) row.appendChild(el("span", "sched-role", shift.role || ""));
  if (shift.note) row.appendChild(el("span", "sched-note muted", shift.note));
  return row;
}

function dayGroups(container, shifts) {
  const groups = groupShifts(shifts);
  if (!groups.length) {
    container.appendChild(el("p", "muted home-empty", "No shifts scheduled for this day."));
    return;
  }
  groups.forEach((group) => {
    const block = el("section", "sched-group");
    block.appendChild(el("h3", "sched-group-title", group.name));
    const list = el("ul", "sched-list");
    group.shifts.forEach((shift) => list.appendChild(shiftRow(shift)));
    block.appendChild(list);
    container.appendChild(block);
  });
}

function button(label, className, onClick, aria) {
  const b = el("button", className, label);
  b.type = "button";
  if (aria) b.setAttribute("aria-label", aria);
  b.addEventListener("click", onClick);
  return b;
}

export function renderStoreSchedule(root, model, ctx) {
  const m = model || {};
  root.textContent = "";
  const page = el("div", "store-schedule");
  const top = el("div", "sched-top no-print");
  const back = el("a", "button secondary", "← Home");
  back.href = "#/home";
  top.appendChild(back);
  page.appendChild(top);

  const head = el("div", "sched-head");
  head.appendChild(el("h1", "sched-title", "Store Schedule"));
  page.appendChild(head);

  if (m.status === "forbidden") {
    page.appendChild(el("p", "muted", m.error || "Only managers and above can see the store schedule."));
    root.appendChild(page);
    return page;
  }

  const data = m.data || {};
  const stores = Array.isArray(data.stores) ? data.stores : [];
  const view = m.view || "day";
  const date = data.date || m.date || chicagoTodayKey();
  const today = data.today || chicagoTodayKey();

  const controls = el("div", "sched-controls no-print");
  if (stores.length > 1) {
    const label = el("label", "sched-store-label", "Store ");
    const select = el("select", "sched-store");
    select.setAttribute("aria-label", "Store");
    stores.forEach((store) => {
      const opt = el("option", "", store.name || store.code);
      opt.value = store.code;
      if (store.code === data.store) opt.selected = true;
      select.appendChild(opt);
    });
    select.addEventListener("change", () => ctx.load({ store: select.value }));
    label.appendChild(select);
    controls.appendChild(label);
  }

  const step = view === "week" ? 7 : 1;
  const nav = el("div", "sched-nav");
  nav.appendChild(button("‹", "button secondary sched-prev", () => ctx.load({ date: addDaysKey(date, -step) }), view === "week" ? "Previous week" : "Previous day"));
  const dateInput = el("input", "sched-date");
  dateInput.type = "date";
  dateInput.value = date;
  dateInput.setAttribute("aria-label", "Date");
  dateInput.addEventListener("change", () => { if (dateInput.value) ctx.load({ date: dateInput.value }); });
  nav.appendChild(dateInput);
  nav.appendChild(button("›", "button secondary sched-next", () => ctx.load({ date: addDaysKey(date, step) }), view === "week" ? "Next week" : "Next day"));
  if (date !== today) nav.appendChild(button("Today", "button secondary sched-today", () => ctx.load({ date: today })));
  controls.appendChild(nav);

  const views = el("div", "sched-views");
  const dayBtn = button("Day", "button secondary" + (view === "day" ? " is-active" : ""), () => ctx.load({ view: "day" }));
  const weekBtn = button("Week", "button secondary" + (view === "week" ? " is-active" : ""), () => ctx.load({ view: "week" }));
  dayBtn.setAttribute("aria-pressed", view === "day" ? "true" : "false");
  weekBtn.setAttribute("aria-pressed", view === "week" ? "true" : "false");
  views.append(dayBtn, weekBtn);
  controls.appendChild(views);

  if (view === "day" && m.status === "ready" && data.state === "ok") {
    controls.appendChild(button("Print / Save PDF", "button sched-print", () => printStoreSchedule(root)));
  }
  page.appendChild(controls);

  const body = el("div", "sched-body");
  const storeName = data.storeName || "";
  const heading = el("div", "sched-print-head");
  heading.appendChild(el("p", "sched-print-store", storeName));
  if (view === "day") heading.appendChild(el("h2", "sched-day-title", longDayLabel(date)));
  else heading.appendChild(el("h2", "sched-day-title", "Week of " + longDayLabel(data.from || date)));
  body.appendChild(heading);

  if (m.status === "loading" || m.status === "idle") {
    body.appendChild(el("p", "muted", "Loading the schedule…"));
  } else if (m.status === "error") {
    body.appendChild(el("p", "muted", m.error || "The store schedule couldn't be loaded right now. Try again in a few minutes."));
  } else if (data.state && data.state !== "ok") {
    body.appendChild(el("p", "muted", data.message || "The store schedule couldn't be loaded right now."));
  } else {
    const shifts = Array.isArray(data.shifts) ? data.shifts : [];
    if (view === "day") {
      dayGroups(body, shifts.filter((s) => s.date === (data.from || date)));
    } else {
      const from = data.from || date;
      for (let i = 0; i < 7; i += 1) {
        const key = addDaysKey(from, i);
        const day = el("section", "sched-week-day" + (key === today ? " is-today" : ""));
        const h = el("h3", "sched-week-title", shortDayLabel(key) + (key === today ? " · Today" : ""));
        h.tabIndex = 0;
        day.appendChild(h);
        const dayShifts = shifts.filter((s) => s.date === key);
        if (!dayShifts.length) day.appendChild(el("p", "muted home-empty", "No shifts."));
        else dayGroups(day, dayShifts);
        body.appendChild(day);
      }
    }
    const openCount = shifts.filter((s) => s.open).length;
    if (openCount) body.appendChild(el("p", "muted sched-open-note", openCount === 1 ? "1 open shift" : openCount + " open shifts"));
  }
  page.appendChild(body);
  root.appendChild(page);
  return page;
}

// Print uses the browser's own print dialog. On iPhone/iPad: Share > Print, then
// pinch out on the preview (or Share) to save a PDF.
export function printStoreSchedule(root, win) {
  const w = win || window;
  const doc = (root && root.ownerDocument) || document;
  doc.body.classList.add("schedule-printing");
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    doc.body.classList.remove("schedule-printing");
    if (w.removeEventListener) w.removeEventListener("afterprint", restore);
  };
  if (w.addEventListener) w.addEventListener("afterprint", restore);
  if (w.setTimeout) w.setTimeout(restore, 120000);
  w.print();
}

export async function renderStoreSchedulePage(root, route, ctx) {
  if (!root) return;
  const epoch = ++state.epoch;
  const draw = () => {
    if (epoch !== state.epoch) return;
    renderStoreSchedule(root, state, {
      load: (changes) => {
        Object.assign(state, changes || {});
        load();
      },
    });
  };
  const load = async () => {
    state.status = "loading";
    draw();
    try {
      const payload = { view: state.view };
      if (state.store) payload.store = state.store;
      if (state.date) payload.date = state.date;
      const data = await ctx.api("getStoreSchedule", payload);
      if (epoch !== state.epoch) return;
      state.data = data || {};
      state.store = (data && data.store) || state.store;
      state.date = (data && data.date) || state.date;
      state.status = "ready";
    } catch (err) {
      if (epoch !== state.epoch) return;
      if (err && (err.code === "unauthorized" || err.code === "session-expired") && ctx.onAuthError) {
        ctx.onAuthError(err);
        return;
      }
      state.status = err && err.code === "forbidden" ? "forbidden" : "error";
      state.error = (err && err.message) || "";
    }
    draw();
  };
  if (route && route.store) state.store = String(route.store).toUpperCase();
  await load();
}
