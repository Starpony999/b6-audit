// My Shifts and Store Schedule backend, against made-up 7shifts answers.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";

const plain = (x) => JSON.parse(JSON.stringify(x));
const TOKEN = "test-token-not-real-123";

// Example ids only; not real 7shifts ids.
const COMPANY = "1000";
const LOC = { WPR: "2001", CPR: "2002" };

function setup(opts) {
  const o = opts || {};
  const h = createHarness();
  h.context.B6_TEST_NOW = (opts && opts.now) || "2026-12-30T23:00:00.000Z"; // 5:00 PM Chicago
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const login = (email, password) => h.call({ action: "login", email, password }).token;
  const admin = login("admin@example.com", "correct-horse");
  const people = {};
  const person = (key, email, storeRoles) => {
    assert.equal(h.call({ action: "addUser", token: admin, name: "Example " + key, email, storeRoles, password: "shared-secret", mustChangePassword: false }).ok, true);
    people[key] = { token: login(email, "shared-secret"), email };
  };
  person("server", "server.one@example.com", { WPR: "team" });
  person("manager", "manager.one@example.com", { WPR: "manager" });
  person("gm", "gm.one@example.com", { WPR: "gm", CPR: "gm" });
  person("zig", "zig.one@example.com", { WZ: "manager" });
  person("nomatch", "nobody@example.com", { CPR: "team" });
  if (!o.unconfigured) {
    h.props.SEVENSHIFTS_TOKEN = TOKEN;
    h.props.SEVENSHIFTS_COMPANY_ID = COMPANY;
    h.props.SEVENSHIFTS_LOCATIONS = JSON.stringify(LOC);
  }
  Object.assign(h.props, o.props || {});

  const calls = [];
  const logs = [];
  const data = Object.assign({
    users: [
      { id: 11, email: "Server.One@example.com", first_name: "Sam", last_name: "Example", active: true },
      { id: 12, email: "manager.one@example.com", first_name: "Morgan", last_name: "Example", active: true },
      { id: 13, email: "gm.one@example.com", first_name: "Gale", last_name: "Example", preferred_first_name: "Gail", active: true },
      { id: 14, email: "old.person@example.com", first_name: "Old", last_name: "Example", active: false },
      { id: 15, email: "", first_name: "No", last_name: "Email", active: true },
    ],
    roles: [
      { id: 31, name: "Server" },
      { id: 32, name: "Cook" },
    ],
    departments: [
      { id: 41, name: "Front of House" },
      { id: 42, name: "Kitchen" },
    ],
    shifts: [],
  }, o.data || {});

  h.context.console = Object.assign({}, console, {
    error: (...a) => logs.push(a.join(" ")),
    log: (...a) => logs.push(a.join(" ")),
    warn: (...a) => logs.push(a.join(" ")),
  });
  h.context.UrlFetchApp = {
    fetch(url, options) {
      calls.push({ url, options });
      assert.equal((options && options.method) || "get", "get");
      if (o.fail) return { getResponseCode: () => 500, getContentText: () => JSON.stringify({ error: "boom" }) };
      const u = new URL(url);
      const kind = u.pathname.split("/").pop();
      let rows = data[kind] || [];
      if (kind === "shifts") {
        const uid = u.searchParams.get("user_id");
        const loc = u.searchParams.get("location_id");
        if (uid) rows = rows.filter((s) => String(s.user_id) === uid);
        if (loc) rows = rows.filter((s) => String(s.location_id) === loc);
      }
      // Two pages when asked, to exercise cursor paging.
      const cursor = u.searchParams.get("cursor");
      if (o.paged && rows.length > 1) {
        const half = Math.ceil(rows.length / 2);
        const first = !cursor;
        return {
          getResponseCode: () => 200,
          getContentText: () => JSON.stringify({ data: first ? rows.slice(0, half) : rows.slice(half), meta: { cursor: { next: first ? "next-page" : null } } }),
        };
      }
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ data: rows, meta: { cursor: { next: null } } }) };
    },
  };
  const call = (who, action, body) => h.call(Object.assign({ action, token: who === "admin" ? admin : people[who].token }, body));
  return { h, admin, people, calls, logs, data, call };
}

function shift(over) {
  return Object.assign({
    id: 1, user_id: 11, location_id: 2001, role_id: 31, department_id: 41,
    start: "2026-12-30T22:00:00Z", end: "2026-12-31T03:00:00Z",
    draft: false, publish_status: "published", deleted: false, soft_deleted: null,
    open: false, unassigned: false, notes: "",
  }, over || {});
}

test("not configured: no token means no outside calls and a quiet state", () => {
  const s = setup({ unconfigured: true });
  const res = s.call("server", "getMyShifts");
  assert.equal(res.ok, true);
  assert.equal(res.state, "not-configured");
  assert.deepEqual(plain(res.shifts), []);
  assert.equal(s.calls.length, 0);
});

test("a Pizza Ranch team member sees their own published shifts in Chicago time", () => {
  const s = setup({ data: { shifts: [
    shift({ id: 1 }),
    shift({ id: 2, start: "2026-12-31T17:00:00Z", end: "2026-12-31T21:30:00Z", location_id: 2002, role_id: 32, department_id: 42, notes: "  Bring   the new uniforms and check in with the closing manager before the rush starts tonight please  " }),
    shift({ id: 3, start: "2027-01-02T17:00:00Z", end: "2027-01-02T21:00:00Z", draft: true, publish_status: "draft" }),
    shift({ id: 4, start: "2027-01-03T17:00:00Z", end: "2027-01-03T21:00:00Z", deleted: true }),
    shift({ id: 5, start: "2027-01-20T17:00:00Z", end: "2027-01-20T21:00:00Z" }),
    shift({ id: 6, start: "2026-12-29T17:00:00Z", end: "2026-12-29T21:00:00Z" }),
    shift({ id: 7, user_id: 12, start: "2027-01-01T17:00:00Z", end: "2027-01-01T21:00:00Z" }),
  ] } });
  const res = s.call("server", "getMyShifts");
  assert.equal(res.state, "ok");
  const shifts = plain(res.shifts);
  assert.deepEqual(shifts.map((x) => [x.date, x.startLabel, x.endLabel, x.location, x.role]), [
    ["2026-12-30", "4:00 PM", "9:00 PM", "WPR", "Server"],
    ["2026-12-31", "11:00 AM", "3:30 PM", "CPR", "Cook"],
  ]);
  assert.equal(shifts[0].inProgress, true);
  assert.equal(shifts[0].start, "16:00");
  assert.ok(shifts[1].note.length <= 80);
  assert.ok(shifts[1].note.endsWith("…"));
  assert.equal(shifts[1].note.startsWith("Bring the new uniforms"), true);
  // token is sent as a header, never in the URL
  s.calls.forEach((c) => {
    assert.equal(c.url.includes(TOKEN), false);
    assert.equal(c.options.headers.Authorization, "Bearer " + TOKEN);
    assert.equal(c.url.startsWith("https://api.7shifts.com/v2/company/" + COMPANY + "/"), true);
  });
  const shiftCall = s.calls.find((c) => c.url.includes("/shifts"));
  assert.match(shiftCall.url, /user_id=11/);
  assert.match(shiftCall.url, /end%5Bgte%5D=2026-12-30T23%3A00%3A00Z/);
  assert.match(shiftCall.url, /start%5Blte%5D=2027-01-13T23%3A00%3A00Z/);
});

test("email matching ignores case, and inactive or missing matches are not linked", () => {
  const s = setup();
  assert.equal(s.call("server", "getMyShifts").state, "ok");
  assert.equal(s.call("nomatch", "getMyShifts").state, "not-linked");
  assert.match(s.call("nomatch", "getMyShifts").message, /isn't linked to this email/);
});

test("Ziggi's-only users are not eligible and trigger no 7shifts calls", () => {
  const s = setup();
  const res = s.call("zig", "getMyShifts");
  assert.equal(res.state, "not-eligible");
  assert.equal(res.canSeeStoreSchedule, false);
  assert.equal(s.calls.length, 0);
});

test("results and email links are cached", () => {
  const s = setup({ data: { shifts: [shift()] } });
  s.call("server", "getMyShifts");
  const n = s.calls.length;
  assert.ok(n >= 2);
  const again = s.call("server", "getMyShifts");
  assert.equal(again.cached, true);
  assert.equal(s.calls.length, n);
});

test("cursor pages are followed", () => {
  const s = setup({ paged: true, data: { shifts: [
    shift({ id: 1 }),
    shift({ id: 2, start: "2027-01-02T17:00:00Z", end: "2027-01-02T21:00:00Z" }),
  ] } });
  const res = s.call("server", "getMyShifts");
  assert.equal(res.shifts.length, 2);
  assert.ok(s.calls.some((c) => c.url.includes("cursor=next-page")));
});

test("7shifts errors give a friendly message and nothing is logged with the token", () => {
  const s = setup({ fail: true });
  const res = s.call("server", "getMyShifts");
  assert.equal(res.ok, true);
  assert.equal(res.state, "error");
  assert.match(res.message, /couldn't be loaded/);
  const all = JSON.stringify(res) + s.logs.join("\n");
  assert.equal(all.includes(TOKEN), false);
});

test("View As a person shows that person's shifts; a level preview shows a note", () => {
  const s = setup({ data: { shifts: [shift()] } });
  const users = s.call("admin", "listUsers").users;
  const target = users.find((u) => u.email === "server.one@example.com");
  const res = s.call("admin", "getMyShifts", { viewAs: { userId: target.userId } });
  assert.equal(res.state, "ok");
  assert.equal(res.shifts.length, 1);
  const role = s.call("admin", "getMyShifts", { viewAs: { role: "manager", stores: ["WPR"] } });
  assert.equal(role.state, "preview");
});

test("store schedule needs manager or higher at a Pizza Ranch store", () => {
  const s = setup();
  const denied = s.call("server", "getStoreSchedule", {});
  assert.equal(denied.ok, false);
  assert.equal(denied.error, "forbidden");
  const zig = s.call("zig", "getStoreSchedule", {});
  assert.equal(zig.ok, false);
  const other = s.call("manager", "getStoreSchedule", { store: "CPR" });
  assert.equal(other.ok, false);
  assert.equal(s.call("manager", "getStoreSchedule", {}).ok, true);
  const admin = s.call("admin", "getStoreSchedule", { store: "CPR" });
  assert.equal(admin.ok, true);
  assert.equal(admin.store, "CPR");
  assert.deepEqual(plain(admin.stores).map((x) => x.code), ["WPR", "CPR"]);
});

test("store schedule day view groups by department, sorts by start, includes open shifts", () => {
  const s = setup({ data: { shifts: [
    shift({ id: 1, user_id: 12, start: "2026-12-30T23:00:00Z", end: "2026-12-31T04:00:00Z" }),
    shift({ id: 2, user_id: 11, start: "2026-12-30T21:00:00Z", end: "2026-12-31T02:00:00Z" }),
    shift({ id: 3, user_id: 13, role_id: 32, department_id: 42, start: "2026-12-30T20:00:00Z", end: "2026-12-31T01:00:00Z" }),
    shift({ id: 4, user_id: 0, open: true, unassigned: true, start: "2026-12-31T00:00:00Z", end: "2026-12-31T04:00:00Z" }),
    shift({ id: 5, user_id: 11, start: "2026-12-31T17:00:00Z", end: "2026-12-31T22:00:00Z" }),
    shift({ id: 6, user_id: 11, location_id: 2002, start: "2026-12-30T21:00:00Z", end: "2026-12-31T02:00:00Z" }),
    shift({ id: 7, user_id: 11, draft: true, publish_status: "draft", start: "2026-12-30T21:00:00Z", end: "2026-12-31T02:00:00Z" }),
    shift({ id: 8, user_id: 11, start: "2026-12-31T04:30:00Z", end: "2026-12-31T08:00:00Z" }),
  ] } });
  const res = s.call("manager", "getStoreSchedule", { date: "2026-12-30" });
  assert.equal(res.state, "ok");
  assert.equal(res.storeName, "Pizza Ranch Wentzville");
  const rows = plain(res.shifts).map((x) => [x.startLabel, x.name, x.role, x.group, x.open]);
  assert.deepEqual(rows, [
    ["2:00 PM", "Gail Example", "Cook", "Kitchen", false],
    ["3:00 PM", "Sam Example", "Server", "Front of House", false],
    ["5:00 PM", "Morgan Example", "Server", "Front of House", false],
    ["6:00 PM", "Open shift", "Server", "Front of House", true],
    ["10:30 PM", "Sam Example", "Server", "Front of House", false],
  ]);
  assert.equal(plain(res.shifts)[4].endsNextDay, true);
  const n = s.calls.length;
  assert.equal(s.call("gm", "getStoreSchedule", { date: "2026-12-30" }).cached, true);
  assert.equal(s.calls.length, n);
});

test("store schedule defaults to today and week view covers Sunday to Saturday", () => {
  const s = setup({ data: { shifts: [
    shift({ id: 1, start: "2026-12-27T18:00:00Z", end: "2026-12-27T22:00:00Z" }),
    shift({ id: 2, start: "2027-01-02T18:00:00Z", end: "2027-01-02T22:00:00Z" }),
    shift({ id: 3, start: "2027-01-03T18:00:00Z", end: "2027-01-03T22:00:00Z" }),
  ] } });
  const day = s.call("manager", "getStoreSchedule", {});
  assert.equal(day.date, "2026-12-30");
  assert.equal(day.today, "2026-12-30");
  const week = s.call("manager", "getStoreSchedule", { view: "week" });
  assert.equal(week.from, "2026-12-27");
  assert.equal(week.to, "2027-01-02");
  assert.deepEqual(plain(week.shifts).map((x) => x.date), ["2026-12-27", "2027-01-02"]);
});

test("store schedule not configured and errors degrade gracefully", () => {
  const s = setup({ unconfigured: true });
  const res = s.call("manager", "getStoreSchedule", {});
  assert.equal(res.state, "not-configured");
  const f = setup({ fail: true });
  const bad = f.call("manager", "getStoreSchedule", {});
  assert.equal(bad.state, "error");
  assert.equal((JSON.stringify(bad) + f.logs.join("")).includes(TOKEN), false);
});
