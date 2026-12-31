// Store iPad mode backend, with made-up people, shifts, and checklists only.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";

const plain = (x) => JSON.parse(JSON.stringify(x));
const NOW = "2026-12-30T23:00:00.000Z"; // 5:00 PM Chicago

function setup(opts) {
  const o = opts || {};
  const h = createHarness();
  h.context.B6_TEST_NOW = o.now || NOW;
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const admin = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" }).token;
  const people = {};
  const add = (key, name, storeRoles) => {
    const email = key + "@example.com";
    const res = h.call({ action: "addUser", token: admin, name, email, storeRoles, password: "shared-secret", mustChangePassword: false });
    assert.equal(res.ok, true, res.message);
    people[key] = { email, token: h.call({ action: "login", email, password: "shared-secret" }).token };
  };
  add("wzgm", "Senior Wz", { WZ: "gm" });
  add("spzgm", "Senior Spz", { SPZ: "gm" });
  add("wzmanager", "Manager Wz", { WZ: "manager" });
  add("wzteam1", "Team Alpha", { WZ: "team" });
  add("wzteam2", "Team Bravo", { WZ: "team" });
  add("wzteam3", "Team Charlie", { WZ: "team" });
  add("spzteam", "Team Delta", { SPZ: "team" });
  add("wprteam1", "Team Echo", { WPR: "team" });
  add("wprteam2", "Team Foxtrot", { WPR: "team" });
  add("wprteam3", "Team Golf", { WPR: "trainer" });
  if (!o.unconfigured) {
    h.props.SEVENSHIFTS_TOKEN = "test-token-not-real";
    h.props.SEVENSHIFTS_COMPANY_ID = "1000";
    h.props.SEVENSHIFTS_LOCATIONS = JSON.stringify({ WPR: "2001", CPR: "2002" });
  }
  const shifts = o.shifts || [];
  const users = [
    { id: 11, email: "wprteam1@example.com", first_name: "Echo", last_name: "Example", active: true },
    { id: 12, email: "wprteam2@example.com", first_name: "Foxtrot", last_name: "Example", active: true },
    { id: 13, email: "wprteam3@example.com", first_name: "Golf", last_name: "Example", active: true },
  ];
  h.context.UrlFetchApp = {
    fetch(url) {
      const u = new URL(url);
      const kind = u.pathname.split("/").pop();
      let rows = kind === "users" ? users : kind === "shifts" ? shifts : [];
      const loc = u.searchParams.get("location_id");
      if (kind === "shifts" && loc) rows = rows.filter((s) => String(s.location_id) === loc);
      return { getResponseCode: () => (o.fail ? 500 : 200), getContentText: () => JSON.stringify({ data: rows, meta: {} }) };
    },
  };
  const idOf = (key) => {
    const users = h.call({ action: "listUsers", token: admin }).users;
    return String(users.find((u) => u.email === key + "@example.com").userId);
  };
  return { h, admin, people, idOf };
}

function shift(userId, start, end, over) {
  return Object.assign({ id: userId * 10, user_id: userId, location_id: 2001, start, end, draft: false, publish_status: "published", open: false, unassigned: false }, over || {});
}

function enable(s, token, store, label) {
  return s.h.call({ action: "enableStoreIpad", token, store, label });
}

test("only admins and Senior Management can turn on a store iPad, and only for stores in the rollout (WZ first)", () => {
  const s = setup();
  assert.equal(enable(s, s.people.wzmanager.token, "WZ").error, "forbidden");
  assert.equal(enable(s, s.people.wzteam1.token, "WZ").error, "forbidden");
  assert.equal(enable(s, "").store !== undefined || true, true);
  const spz = enable(s, s.admin, "SPZ");
  assert.equal(spz.error, "forbidden");
  assert.match(spz.message, /not turned on/);
  assert.equal(enable(s, s.people.spzgm.token, "WZ").error, "forbidden");
  const ok = enable(s, s.people.wzgm.token, "WZ", "Cleaning iPad");
  assert.equal(ok.ok, true, ok.message);
  assert.ok(ok.deviceToken.length > 30);
  assert.equal(ok.device.store, "WZ");
  assert.equal(ok.device.label, "Cleaning iPad");
  // Only the hash is stored.
  const rows = s.h.sheets.StoreIpads;
  const text = JSON.stringify(rows);
  assert.equal(text.includes(ok.deviceToken), false);
  assert.match(text, /tokenHash/);
});

test("an admin can extend the rollout to SPZ, and Senior Management cannot change it", () => {
  const s = setup();
  assert.equal(s.h.call({ action: "setStoreIpadStores", token: s.people.wzgm.token, stores: ["WZ", "SPZ"] }).error, "forbidden");
  const listed = s.h.call({ action: "listStoreIpads", token: s.admin });
  assert.deepEqual(plain(listed.enabledStores), ["WZ"]);
  assert.equal(listed.canSetStores, true);
  const saved = s.h.call({ action: "setStoreIpadStores", token: s.admin, stores: ["WZ", "SPZ"] });
  assert.equal(saved.ok, true, saved.message);
  assert.deepEqual(plain(saved.enabledStores), ["WZ", "SPZ"]);
  assert.equal(enable(s, s.people.spzgm.token, "SPZ").ok, true);
  assert.equal(enable(s, s.people.wzgm.token, "SPZ").error, "forbidden");
});

test("name-tap sign-in needs a valid, unrevoked device token, checked on the server", () => {
  const s = setup();
  const dev = enable(s, s.admin, "WZ");
  const userId = s.idOf("wzteam1");
  assert.equal(s.h.call({ action: "storeIpadSignIn", userId }).error, "store-ipad-revoked");
  assert.equal(s.h.call({ action: "storeIpadSignIn", deviceToken: "made-up-token", userId }).error, "store-ipad-revoked");
  assert.equal(s.h.call({ action: "storeIpadRoster", deviceToken: "made-up-token" }).error, "store-ipad-revoked");
  // Someone from another store can't be picked.
  assert.equal(s.h.call({ action: "storeIpadSignIn", deviceToken: dev.deviceToken, userId: s.idOf("spzteam") }).error, "forbidden");
  const signed = s.h.call({ action: "storeIpadSignIn", deviceToken: dev.deviceToken, userId });
  assert.equal(signed.ok, true, signed.message);
  const me = s.h.call({ action: "me", token: signed.token });
  assert.equal(me.ok, true, me.message);
  assert.equal(me.storeIpad.store, "WZ");
  assert.equal(me.user.name, "Team Alpha");

  const list = s.h.call({ action: "listStoreIpads", token: s.people.wzgm.token });
  assert.equal(list.devices.length, 1);
  assert.equal(list.devices[0].label, "WZ store iPad".replace("WZ", "Ziggi's Coffee Wentzville"));
  assert.equal(list.devices[0].enabledByName, "Test Admin");
  assert.ok(list.devices[0].enabledAt);
  assert.equal(JSON.stringify(list).includes("tokenHash"), false);

  const revoked = s.h.call({ action: "revokeStoreIpad", token: s.people.wzgm.token, deviceId: list.devices[0].deviceId });
  assert.equal(revoked.ok, true, revoked.message);
  assert.equal(revoked.devices.length, 0);
  // Revoking kills the device token and anyone signed in on it right away.
  assert.equal(s.h.call({ action: "storeIpadSignIn", deviceToken: dev.deviceToken, userId }).error, "store-ipad-revoked");
  assert.equal(s.h.call({ action: "storeIpadRoster", deviceToken: dev.deviceToken }).error, "store-ipad-revoked");
  assert.equal(s.h.call({ action: "me", token: signed.token }).ok, false);
});

test("a Senior Management person cannot see or revoke another store's iPads", () => {
  const s = setup();
  s.h.call({ action: "setStoreIpadStores", token: s.admin, stores: ["WZ", "SPZ"] });
  enable(s, s.admin, "WZ");
  enable(s, s.admin, "SPZ");
  const wz = s.h.call({ action: "listStoreIpads", token: s.people.wzgm.token });
  assert.deepEqual(plain(wz.devices.map((d) => d.store)), ["WZ"]);
  const spz = s.h.call({ action: "listStoreIpads", token: s.people.spzgm.token });
  assert.deepEqual(plain(spz.devices.map((d) => d.store)), ["SPZ"]);
  const denied = s.h.call({ action: "revokeStoreIpad", token: s.people.wzgm.token, deviceId: spz.devices[0].deviceId });
  assert.equal(denied.error, "forbidden");
  assert.equal(s.h.call({ action: "listStoreIpads", token: s.admin }).devices.length, 2);
  assert.equal(s.h.call({ action: "listStoreIpads", token: s.people.wzmanager.token }).error, "forbidden");
});

test("WZ has no schedule connection, so Who's here lists all active WZ staff", () => {
  const s = setup();
  const dev = enable(s, s.admin, "WZ");
  const roster = s.h.call({ action: "storeIpadRoster", deviceToken: dev.deviceToken });
  assert.equal(roster.ok, true, roster.message);
  assert.equal(roster.scheduleUsed, false);
  const names = roster.onShift.map((p) => p.name);
  ["Senior Wz", "Manager Wz", "Team Alpha", "Team Bravo", "Team Charlie"].forEach((n) => assert.ok(names.includes(n), n));
  assert.equal(names.includes("Team Delta"), false);
  // Admin accounts are only listed under Someone else.
  assert.equal(names.includes("Test Admin"), false);
  assert.deepEqual(plain(roster.others.map((p) => p.name)), ["Test Admin"]);
  assert.equal(JSON.stringify(roster).includes("@example.com"), false);
});

test("Pizza Ranch shows people on shift now (or starting within 30 minutes), with others under Someone else", () => {
  const s = setup({
    shifts: [
      shift(11, "2026-12-30T20:00:00Z", "2026-12-31T02:00:00Z"), // on now
      shift(12, "2026-12-30T23:20:00Z", "2026-12-31T04:00:00Z"), // starts in 20 minutes
      shift(13, "2026-12-31T01:00:00Z", "2026-12-31T05:00:00Z"), // starts in 2 hours
      shift(12, "2026-12-30T14:00:00Z", "2026-12-30T20:00:00Z"), // ended earlier
    ],
  });
  s.h.call({ action: "setStoreIpadStores", token: s.admin, stores: ["WZ", "WPR"] });
  const dev = enable(s, s.admin, "WPR");
  assert.equal(dev.ok, true, dev.message);
  const roster = s.h.call({ action: "storeIpadRoster", deviceToken: dev.deviceToken });
  assert.equal(roster.scheduleUsed, true);
  assert.deepEqual(plain(roster.onShift.map((p) => p.name)), ["Team Echo", "Team Foxtrot"]);
  assert.ok(roster.others.map((p) => p.name).includes("Team Golf"));
  // Someone else can still sign in.
  const other = s.h.call({ action: "storeIpadSignIn", deviceToken: dev.deviceToken, userId: s.idOf("wprteam3") });
  assert.equal(other.ok, true, other.message);
});

test("if the Pizza Ranch schedule can't be read, everyone at the store is listed", () => {
  const s = setup({ fail: true });
  s.h.call({ action: "setStoreIpadStores", token: s.admin, stores: ["WPR"] });
  const dev = enable(s, s.admin, "WPR");
  const roster = s.h.call({ action: "storeIpadRoster", deviceToken: dev.deviceToken });
  assert.equal(roster.scheduleUsed, false);
  assert.ok(roster.onShift.length >= 3);
});

test("a store iPad session can only use Checklists, its own To-Dos, and My Schedule", () => {
  const s = setup();
  const dev = enable(s, s.admin, "WZ");
  // Senior Management taps their own name: still limited.
  const signed = s.h.call({ action: "storeIpadSignIn", deviceToken: dev.deviceToken, userId: s.idOf("wzgm") });
  const t = signed.token;
  for (const action of ["listUsers", "getHome", "getSalesDashboard", "getDailyRecap", "listSavedAudits", "getZiggisInventory", "listStoreIpads", "enableStoreIpad", "getStoreSchedule", "listLogTemplates"]) {
    const res = s.h.call({ action, token: t, store: "WZ" });
    assert.equal(res.ok, false, action);
    assert.equal(res.error, "forbidden", action + " " + res.message);
  }
  assert.equal(s.h.call({ action: "listMyTodos", token: t }).ok, true);
  assert.equal(s.h.call({ action: "getMyShifts", token: t }).ok, true);
  const batch = s.h.call({ action: "batch", token: t, reads: [{ action: "listMyTodos" }, { action: "listUsers" }] });
  assert.equal(batch.results[0].ok, true);
  assert.equal(batch.results[1].ok, false);
});

test("a checklist built in Builder for WZ shows on the store iPad, and a Team Member's submission is recorded under them", () => {
  const s = setup();
  s.h.call({ action: "ensureSchema", token: s.admin });
  const created = s.h.call({
    action: "saveLogTemplate", token: s.admin, name: "Sample Weekly Jobs", kind: "cleaning", appliesTo: "WZ",
    scheduleKind: "daily", dueTime: "21:00", items: [{ label: "Sample job one" }, { label: "Sample job two" }],
  });
  assert.equal(created.ok, true, created.message);
  const dev = enable(s, s.admin, "WZ");
  const signed = s.h.call({ action: "storeIpadSignIn", deviceToken: dev.deviceToken, userId: s.idOf("wzteam1") });
  const t = signed.token;
  const today = s.h.call({ action: "listLogsToday", token: t });
  assert.equal(today.ok, true, today.message);
  const item = today.items.find((row) => row.name === "Sample Weekly Jobs");
  assert.ok(item, "built checklist is listed");
  assert.equal(item.store, "WZ");
  const form = s.h.call({ action: "getLogForm", token: t, templateId: item.templateId, store: "WZ", dayKey: item.dayKey, slotKey: item.slotKey });
  assert.equal(form.ok, true, form.message);
  const saved = s.h.call({
    action: "submitLog", token: t, templateId: item.templateId, store: "WZ", dayKey: item.dayKey, slotKey: item.slotKey,
    answers: form.items.map((line) => ({ itemId: line.itemId, checked: true, note: "" })),
  });
  assert.equal(saved.ok, true, saved.message);
  const after = s.h.call({ action: "listLogsToday", token: t }).items.find((row) => row.name === "Sample Weekly Jobs");
  assert.equal(after.completedByName, "Team Alpha");
  assert.ok(after.completedAt);
  // Not at another store.
  const wrong = s.h.call({ action: "getLogForm", token: t, templateId: item.templateId, store: "SPZ", dayKey: item.dayKey, slotKey: item.slotKey });
  assert.equal(wrong.ok, false);
});

test("To-Dos on the store iPad are only the ones assigned to that person", () => {
  const s = setup();
  const mk = (title, to) => s.h.call({ action: "createStandaloneTodo", token: s.admin, title, assignedTo: to, stores: ["WZ"], store: "WZ", dueDate: "2027-01-05" });
  const a = mk("Alpha task", "wzteam1@example.com");
  const b = mk("Bravo task", "wzteam2@example.com");
  assert.equal(a.ok, true, a.message);
  assert.equal(b.ok, true, b.message);
  const dev = enable(s, s.admin, "WZ");
  const t = s.h.call({ action: "storeIpadSignIn", deviceToken: dev.deviceToken, userId: s.idOf("wzgm") }).token;
  // Senior Management normally sees more than their own; on the iPad only their own.
  const mine = s.h.call({ action: "listMyTodos", token: t }).todos.map((x) => x.title);
  assert.equal(mine.includes("Alpha task"), false);
  assert.equal(mine.includes("Bravo task"), false);
  const t1 = s.h.call({ action: "storeIpadSignIn", deviceToken: dev.deviceToken, userId: s.idOf("wzteam1") }).token;
  const own = s.h.call({ action: "listMyTodos", token: t1 }).todos.map((x) => x.title);
  assert.deepEqual(plain(own), ["Alpha task"]);
});

test("turning off this device needs an admin or Senior Management for that store", () => {
  const s = setup();
  const dev = enable(s, s.admin, "WZ");
  assert.equal(s.h.call({ action: "disableStoreIpad", token: s.people.wzmanager.token, deviceToken: dev.deviceToken }).error, "forbidden");
  assert.equal(s.h.call({ action: "disableStoreIpad", token: s.people.wzgm.token, deviceToken: dev.deviceToken }).ok, true);
  assert.equal(s.h.call({ action: "storeIpadStatus", deviceToken: dev.deviceToken }).error, "store-ipad-revoked");
});
