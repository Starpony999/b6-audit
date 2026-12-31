// My Shifts widget and Store Schedule page rendering, with example data only.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import {
  renderMyShiftsWidget,
  renderMyShiftsPage,
  shiftLine,
  shiftTimeRange,
  isPizzaRanchUser,
  canSeeMyShifts,
  canSeeStoreSchedule,
  mountMyShifts,
  resetMyShiftsMemo,
} from "../js/my-shifts.js";
import { renderStoreSchedule, groupShifts, printStoreSchedule, addDaysKey } from "../js/store-schedule.js";
import { HOME_WIDGETS, widgetAllowed } from "../js/home-layout.js";

installDom();

const TODAY = "2026-12-30";
const shifts = [
  { date: "2026-12-30", start: "16:00", end: "21:00", startLabel: "4:00 PM", endLabel: "9:00 PM", location: "WPR", role: "Server", note: "" },
  { date: "2026-12-31", start: "11:00", end: "15:30", startLabel: "11:00 AM", endLabel: "3:30 PM", location: "CPR", role: "Cook", note: "Train new hire" },
  { date: "2027-01-02", start: "10:00", end: "14:00", startLabel: "10:00 AM", endLabel: "2:00 PM", location: "WPR", role: "Server", note: "" },
  { date: "2027-01-05", start: "17:00", end: "22:00", startLabel: "5:00 PM", endLabel: "10:00 PM", location: "WPR", role: "Server", note: "" },
];

function text(node) {
  return String(node.textContent || "") + (node.children || []).map(text).join(" ");
}

function findAll(node, pred, out = []) {
  if (pred(node)) out.push(node);
  (node.children || []).forEach((child) => findAll(child, pred, out));
  return out;
}

test("shift lines read like 'Today 4–9 PM · WPR · Server'", () => {
  assert.equal(shiftTimeRange(shifts[0]), "4–9 PM");
  assert.equal(shiftTimeRange(shifts[1]), "11 AM–3:30 PM");
  assert.equal(shiftLine(shifts[0], TODAY), "Today 4–9 PM · WPR · Server");
  assert.equal(shiftLine(shifts[1], TODAY), "Tomorrow 11 AM–3:30 PM · CPR · Cook");
  assert.equal(shiftLine(shifts[2], TODAY), "Sat, Jan 2 10 AM–2 PM · WPR · Server");
});

test("widget shows the next three shifts, and See all expands to the 14 days", () => {
  const host = document.createElement("div");
  const state = { status: "ready", data: { state: "ok", shifts }, expanded: false };
  renderMyShiftsWidget(host, state, { todayKey: TODAY });
  let rows = findAll(host, (n) => n.tagName === "LI");
  assert.equal(rows.length, 3);
  assert.match(text(host), /My Shifts/);
  assert.match(text(rows[0]), /Today 4–9 PM · WPR · Server/);
  assert.match(text(rows[1]), /Train new hire/);
  const toggle = findAll(host, (n) => n.tagName === "BUTTON")[0];
  assert.match(text(toggle), /See all \(4\)/);
  toggle.click();
  rows = findAll(host, (n) => n.tagName === "LI");
  assert.equal(rows.length, 4);
  const links = findAll(host, (n) => n.tagName === "A");
  const open = links.find((a) => /Open 7shifts/.test(text(a)));
  assert.equal(open.href, "https://app.7shifts.com/");
  assert.equal(open.target, "_blank");
  assert.equal(links.some((a) => /Store schedule/.test(text(a))), false);
});

test("managers get a Store schedule link to #/schedule", () => {
  const host = document.createElement("div");
  renderMyShiftsWidget(host, { status: "ready", data: { state: "ok", shifts: [], canSeeStoreSchedule: true } }, { todayKey: TODAY });
  const link = findAll(host, (n) => n.tagName === "A").find((a) => /Store schedule/.test(text(a)));
  assert.ok(link);
  assert.equal(link.href, "#/schedule");
});

test("loading, empty, not linked, not configured, and error states use plain words", () => {
  const host = document.createElement("div");
  renderMyShiftsWidget(host, { status: "loading" }, { todayKey: TODAY });
  assert.match(text(host), /Loading your shifts/);
  renderMyShiftsWidget(host, { status: "ready", data: { state: "ok", shifts: [] } }, { todayKey: TODAY });
  assert.match(text(host), /No shifts in the next 2 weeks/);
  renderMyShiftsWidget(host, { status: "ready", data: { state: "not-linked" } }, { todayKey: TODAY });
  assert.match(text(host), /Your 7shifts account isn't linked to this email\. Ask your manager\./);
  renderMyShiftsWidget(host, { status: "ready", data: { state: "not-configured" } }, { todayKey: TODAY });
  assert.match(text(host), /aren't set up yet/);
  renderMyShiftsWidget(host, { status: "error" }, { todayKey: TODAY });
  assert.match(text(host), /couldn't be loaded right now/);
  renderMyShiftsWidget(host, { status: "ready", data: { state: "preview" } }, { todayKey: TODAY });
  assert.match(text(host), /previewing a level/);
});

test("who sees the widget and the store schedule link", () => {
  assert.equal(isPizzaRanchUser({ storeRoles: { WPR: "team" } }, []), true);
  assert.equal(isPizzaRanchUser({ storeRoles: { WZ: "manager" } }, [{ code: "WZ" }]), false);
  assert.equal(isPizzaRanchUser({ role: "admin" }, [{ code: "CPR" }]), true);
  assert.equal(canSeeStoreSchedule({ storeRoles: { WPR: "team" } }), false);
  assert.equal(canSeeStoreSchedule({ storeRoles: { WPR: "trainer" } }), false);
  assert.equal(canSeeStoreSchedule({ storeRoles: { CPR: "manager" } }), true);
  assert.equal(canSeeStoreSchedule({ storeRoles: { WPR: "gm" } }), true);
  assert.equal(canSeeStoreSchedule({ storeRoles: { WZ: "gm" } }), false);
  assert.equal(canSeeStoreSchedule({ role: "admin" }), true);
  assert.ok(HOME_WIDGETS.some((w) => w.id === "myShifts"));
  assert.equal(widgetAllowed("myShifts", { stores: [{ code: "WPR" }] }), true);
  assert.equal(widgetAllowed("myShifts", { stores: [{ code: "WZ" }] }), false);
  assert.equal(canSeeMyShifts({ storeRoles: { WPR: "team" } }, [{ code: "WPR" }]), true);
  assert.equal(canSeeMyShifts({ storeRoles: { WZ: "manager" } }, [{ code: "WZ" }]), false);
  assert.equal(canSeeMyShifts({ storeRoles: { WPR: "team", WZ: "manager" } }, [{ code: "WZ" }]), false);
  assert.equal(canSeeMyShifts({ role: "admin" }, [{ code: "CPR" }]), true);
});

test("the My Schedule page uses the same title and Home back button as other in-app pages", () => {
  const root = document.createElement("div");
  renderMyShiftsPage(root, { user: { email: "server.one@example.com", storeRoles: { WPR: "team" } }, stores: [{ code: "WPR" }] });
  assert.match(text(root), /My Schedule/);
  const back = findAll(root, (n) => n.tagName === "A").find((a) => /Home/.test(text(a)));
  assert.ok(back);
  assert.equal(back.href, "#/home");
  assert.ok(root.querySelector('[data-widget="myShifts"]'));
});

test("mounting fetches getMyShifts once and redraws with the answer", async () => {
  resetMyShiftsMemo();
  let calls = 0;
  const host = document.createElement("div");
  const ctx = { user: { email: "server.one@example.com", storeRoles: { WPR: "team" } }, api: async (action) => { calls += 1; assert.equal(action, "getMyShifts"); return { state: "ok", shifts }; } };
  await mountMyShifts(host, ctx);
  assert.equal(calls, 1);
  const host2 = document.createElement("div");
  await mountMyShifts(host2, ctx);
  assert.equal(calls, 1);
  resetMyShiftsMemo();
});

function teamCtx(api) {
  return {
    user: { email: "evan.lorne@example.com", role: "team", storeRoles: { WPR: "team" } },
    stores: [{ code: "WPR" }],
    api,
  };
}

async function mountHomeThenPage(api) {
  resetMyShiftsMemo();
  const homeView = document.createElement("div");
  homeView.id = "view-home";
  const homeHost = document.createElement("div");
  homeHost.className = "my-shifts-host";
  homeView.appendChild(homeHost);
  const pageRoot = document.createElement("div");
  pageRoot.id = "scheduleRoot";
  document.body.append(homeView, pageRoot);
  await mountMyShifts(homeHost, teamCtx(api));
  renderMyShiftsPage(pageRoot, teamCtx(api));
  const pageHost = pageRoot.querySelector(".my-shifts-host");
  await pageHost._myShiftsReady;
  return { homeHost, pageRoot };
}

test("a team member My Schedule page updates even when the Home widget is still in the DOM", async () => {
  const cases = [
    { data: { state: "not-linked" }, expect: /isn't linked to this email/ },
    { data: { state: "ok", shifts }, expect: /4–9 PM · WPR · Server/ },
    { data: { state: "ok", shifts: [] }, expect: /No shifts in the next 2 weeks/ },
    { error: true, expect: /couldn't be loaded right now/ },
  ];
  for (const item of cases) {
    const api = async (action) => {
      assert.equal(action, "getMyShifts");
      if (item.error) throw new Error("offline");
      return item.data;
    };
    const { homeHost, pageRoot } = await mountHomeThenPage(api);
    const pageHost = pageRoot.querySelector(".my-shifts-host");
    assert.ok(pageHost, "page host");
    assert.match(text(pageHost), item.expect);
    assert.doesNotMatch(text(pageHost), /Loading your shifts/);
    assert.match(text(homeHost), item.expect);
    homeHost.parentElement.remove();
    pageRoot.remove();
  }
  resetMyShiftsMemo();
});

test("two hosts mounted before the result arrives both leave Loading", async () => {
  resetMyShiftsMemo();
  let finish;
  const api = () => new Promise((resolve) => { finish = resolve; });
  const homeHost = document.createElement("div");
  homeHost.className = "my-shifts-host";
  const pageHost = document.createElement("div");
  pageHost.className = "my-shifts-host";
  document.body.append(homeHost, pageHost);
  const first = mountMyShifts(homeHost, teamCtx(api));
  const second = mountMyShifts(pageHost, teamCtx(api));
  await Promise.resolve();
  finish({ state: "not-linked" });
  await first;
  await second;
  assert.match(text(homeHost), /isn't linked to this email/);
  assert.match(text(pageHost), /isn't linked to this email/);
  assert.doesNotMatch(text(pageHost), /Loading your shifts/);
  homeHost.remove();
  pageHost.remove();
  resetMyShiftsMemo();
});

test("a store iPad schedule host also leaves Loading when Home is still mounted", async () => {
  resetMyShiftsMemo();
  const homeHost = document.createElement("div");
  homeHost.className = "my-shifts-host";
  const ipadHost = document.createElement("div");
  ipadHost.className = "my-shifts-host store-ipad-schedule";
  document.body.append(homeHost, ipadHost);
  const api = async () => ({ state: "not-linked" });
  const pending = mountMyShifts(homeHost, teamCtx(api));
  resetMyShiftsMemo();
  await mountMyShifts(ipadHost, teamCtx(api));
  await pending;
  assert.match(text(ipadHost), /isn't linked to this email/);
  assert.doesNotMatch(text(ipadHost), /Loading your shifts/);
  homeHost.remove();
  ipadHost.remove();
  resetMyShiftsMemo();
});

const storeShifts = [
  { date: "2026-12-30", start: "14:00", end: "20:00", startLabel: "2:00 PM", endLabel: "8:00 PM", name: "Gail Example", role: "Cook", group: "Kitchen", open: false, note: "" },
  { date: "2026-12-30", start: "15:00", end: "21:00", startLabel: "3:00 PM", endLabel: "9:00 PM", name: "Sam Example", role: "Server", group: "Front of House", open: false, note: "" },
  { date: "2026-12-30", start: "17:00", end: "22:00", startLabel: "5:00 PM", endLabel: "10:00 PM", name: "Morgan Example", role: "Server", group: "Front of House", open: false, note: "" },
  { date: "2026-12-30", start: "18:00", end: "22:00", startLabel: "6:00 PM", endLabel: "10:00 PM", name: "Open shift", role: "Server", group: "Front of House", open: true, note: "" },
  { date: "2026-12-31", start: "11:00", end: "15:00", startLabel: "11:00 AM", endLabel: "3:00 PM", name: "Sam Example", role: "Server", group: "Front of House", open: false, note: "" },
];

function scheduleModel(over) {
  return Object.assign({
    status: "ready",
    view: "day",
    date: "2026-12-30",
    data: {
      state: "ok",
      store: "WPR",
      storeName: "Pizza Ranch Wentzville",
      stores: [{ code: "WPR", name: "Pizza Ranch Wentzville" }, { code: "CPR", name: "Pizza Ranch Cottleville" }],
      view: "day",
      date: "2026-12-30",
      from: "2026-12-30",
      to: "2026-12-30",
      today: "2026-12-30",
      shifts: storeShifts,
    },
  }, over || {});
}

test("store schedule day view groups by department with name, time, and role", () => {
  const groups = groupShifts(storeShifts.filter((s) => s.date === "2026-12-30"));
  assert.deepEqual(groups.map((g) => [g.name, g.shifts.map((s) => s.name)]), [
    ["Front of House", ["Sam Example", "Morgan Example", "Open shift"]],
    ["Kitchen", ["Gail Example"]],
  ]);
  const root = document.createElement("div");
  const loads = [];
  renderStoreSchedule(root, scheduleModel(), { load: (c) => loads.push(c) });
  const body = text(root);
  assert.match(body, /Store Schedule/);
  assert.match(body, /Wednesday, December 30, 2026/);
  assert.match(body, /Front of House/);
  assert.match(body, /Sam Example/);
  assert.match(body, /3–9 PM/);
  assert.match(body, /Open shift/);
  assert.match(body, /1 open shift/);
  assert.doesNotMatch(body, /Tomorrow/);
  const store = findAll(root, (n) => n.tagName === "SELECT")[0];
  assert.ok(store, "store picker when more than one store");
  const buttons = findAll(root, (n) => n.tagName === "BUTTON");
  buttons.find((b) => b.getAttribute("aria-label") === "Next day").click();
  assert.deepEqual(loads.pop(), { date: "2026-12-31" });
  buttons.find((b) => b.getAttribute("aria-label") === "Previous day").click();
  assert.deepEqual(loads.pop(), { date: "2026-12-29" });
  assert.ok(buttons.find((b) => /Print \/ Save PDF/.test(text(b))));
  assert.equal(addDaysKey("2026-12-31", 1), "2027-01-01");
});

test("week view lists seven days and has no print button", () => {
  const root = document.createElement("div");
  const m = scheduleModel({ view: "week" });
  m.data = Object.assign({}, m.data, { view: "week", from: "2026-12-27", to: "2027-01-02" });
  renderStoreSchedule(root, m, { load: () => {} });
  assert.equal(findAll(root, (n) => String(n.className).includes("sched-week-day")).length, 7);
  assert.match(text(root), /Week of Sunday, December 27, 2026/);
  assert.equal(findAll(root, (n) => n.tagName === "BUTTON").some((b) => /Print/.test(text(b))), false);
});

test("store schedule loading, forbidden, and error states", () => {
  const root = document.createElement("div");
  renderStoreSchedule(root, { status: "loading", view: "day" }, { load: () => {} });
  assert.match(text(root), /Loading the schedule/);
  renderStoreSchedule(root, { status: "forbidden" }, { load: () => {} });
  assert.match(text(root), /Only managers and above/);
  renderStoreSchedule(root, { status: "error" }, { load: () => {} });
  assert.match(text(root), /couldn't be loaded/);
});

test("Print / Save PDF calls window.print with the print class, and print CSS hides app chrome", () => {
  const root = document.createElement("div");
  renderStoreSchedule(root, scheduleModel(), { load: () => {} });
  const classes = new Set();
  let printed = 0;
  const listeners = {};
  const fakeDoc = { body: { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } } };
  const fakeWin = {
    print: () => { printed += 1; assert.equal(classes.has("schedule-printing"), true); },
    addEventListener: (name, fn) => { listeners[name] = fn; },
    removeEventListener: () => {},
    setTimeout: () => 0,
  };
  printStoreSchedule({ ownerDocument: fakeDoc }, fakeWin);
  assert.equal(printed, 1);
  listeners.afterprint();
  assert.equal(classes.has("schedule-printing"), false);

  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  const printBlocks = css.split("@media print").slice(1).join("\n");
  assert.match(printBlocks, /body\.schedule-printing \.site-header/);
  assert.match(printBlocks, /body\.schedule-printing \.sched-controls/);
  assert.match(printBlocks, /body\.schedule-printing \.sched-print-store \{ display: block/);
  assert.match(css, /\.sched-print-store \{ display: none; \}/);
});

test("the schedule route and view exist", () => {
  const routes = fs.readFileSync(new URL("../js/routes.js", import.meta.url), "utf8");
  assert.match(routes, /head === "schedule"/);
  for (const page of ["index.html", "pr/index.html", "ziggis/index.html"]) {
    assert.match(fs.readFileSync(new URL("../" + page, import.meta.url), "utf8"), /id="scheduleRoot"/);
  }
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /canSeeMyShifts\(state\.user, viewingStores\(\)\)/);
  assert.match(app, /renderMyShiftsPage/);
  assert.match(app, /canSeeStoreSchedule\(state\.user, viewingStores\(\)\)/);
});
