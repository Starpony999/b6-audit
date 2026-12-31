// Store iPad mode front end: device storage, idle timing, route limits, menu.
import test from "node:test";
import assert from "node:assert/strict";
import {
  STORE_IPAD_IDLE_MS,
  countdownText,
  idleState,
  readStoreIpadDevice,
  readStoreIpadSession,
  storeIpadRequestToken,
  storeIpadRouteAllowed,
  storeIpadSessionFresh,
  writeStoreIpadDevice,
  writeStoreIpadSession,
  canManageStoreIpads,
} from "../js/store-ipad.js";
import { groupedMenu } from "../js/menu.js";
import { hashForRoute, routeFromHash } from "../js/routes.js";

function memory() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test("device token and store iPad session are kept separately", () => {
  const local = memory();
  const session = memory();
  assert.equal(readStoreIpadDevice(local), null);
  writeStoreIpadDevice(local, { token: "device-secret", store: "WZ" });
  assert.equal(readStoreIpadDevice(local).store, "WZ");
  assert.equal(storeIpadRequestToken(session), "");
  writeStoreIpadSession(session, { token: "person-session", lastActive: 1000 });
  assert.equal(storeIpadRequestToken(session), "person-session");
  writeStoreIpadSession(session, null);
  assert.equal(readStoreIpadSession(session), null);
  assert.equal(readStoreIpadDevice(local).token, "device-secret");
  writeStoreIpadDevice(local, null);
  assert.equal(readStoreIpadDevice(local), null);
});

test("sign-out happens after 2 minutes idle, with a warning in the last 30 seconds", () => {
  assert.equal(STORE_IPAD_IDLE_MS, 120000);
  assert.equal(idleState(0, 60000).state, "active");
  assert.equal(idleState(0, 95000).state, "warning");
  assert.equal(idleState(0, 95000).secondsLeft, 25);
  assert.equal(idleState(0, 120000).state, "expired");
  assert.equal(storeIpadSessionFresh({ lastActive: 0 }, 119000), true);
  assert.equal(storeIpadSessionFresh({ lastActive: 0 }, 120000), false);
  assert.equal(countdownText(25), "Still there? You'll be signed out in 25 seconds.");
  assert.equal(countdownText(1), "Still there? You'll be signed out in 1 second.");
});

test("only Checklists, To-Dos, My Schedule, and the iPad home are allowed", () => {
  ["store-ipad", "store-ipad-schedule", "logs", "logs-fill", "logs-open", "mytodos"].forEach((name) => {
    assert.equal(storeIpadRouteAllowed(name), true, name);
  });
  ["home", "settings", "users", "bills", "pastdue", "inventory", "templates", "audit", "logs-templates", "logs-template", "links", "daily-recap", "schedule"].forEach((name) => {
    assert.equal(storeIpadRouteAllowed(name), false, name);
  });
  assert.equal(routeFromHash("#/store-ipad").name, "store-ipad");
  assert.equal(routeFromHash("#/my-schedule").name, "store-ipad-schedule");
  assert.equal(hashForRoute({ name: "store-ipad-schedule" }), "#/my-schedule");
});

test("the store iPad menu shows only Checklists, To-Dos, and My Schedule", () => {
  const rows = groupedMenu({ storeIpad: true, user: { role: "admin", admin: true }, stores: [] });
  assert.deepEqual(rows.map((row) => row.item.label), ["Checklists", "To-Dos", "My Schedule"]);
});

test("admins and Senior Management can manage store iPads in Settings", () => {
  assert.equal(canManageStoreIpads({ role: "admin" }), true);
  assert.equal(canManageStoreIpads({ role: "manager", storeRoles: { WZ: "gm" } }), true);
  assert.equal(canManageStoreIpads({ role: "manager", storeRoles: { WZ: "manager" } }), false);
  assert.equal(canManageStoreIpads(null), false);
});
