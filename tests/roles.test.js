import test from "node:test";
import assert from "node:assert/strict";
import {
  canManagePeople,
  canUseCerts,
  isAdmin,
  storeChoiceLabel,
  storeRoleSummary,
} from "../js/roles.js";

test("store role summary uses plain store and level labels", () => {
  assert.equal(storeRoleSummary({
    role: "gm",
    storeRoles: { WPR: "gm", CPR: "manager" },
  }), "WPR: GM · CPR: Manager");
  assert.equal(storeRoleSummary({ role: "admin", admin: true, storeRoles: {} }), "Admin");
  assert.equal(storeRoleSummary({
    role: "admin",
    admin: true,
    storeRoles: { SPZ: "gm" },
  }), "Admin · SPZ: GM");
  assert.equal(storeRoleSummary({ role: "manager", storeRoles: { WZ: "manager" } }), "WZ: Manager");
});

test("people and certification access follow the level at each store", () => {
  const mixed = { role: "gm", storeRoles: { WPR: "gm", CPR: "manager" } };
  const manager = { role: "manager", storeRoles: { CPR: "manager" } };
  const legacyGm = { role: "gm" };
  const legacyManager = { role: "manager" };
  assert.equal(canManagePeople(mixed), true);
  assert.equal(canManagePeople(manager), false);
  assert.equal(canManagePeople(legacyGm), true);
  assert.equal(canManagePeople(legacyManager), false);
  assert.equal(canManagePeople({ role: "gm", storeRoles: { CPR: "manager" } }), false);
  assert.equal(canUseCerts(mixed), true);
  assert.equal(canUseCerts(manager), true);
  assert.equal(canUseCerts({ role: "employee" }), false);
  assert.equal(canUseCerts({ role: "manager", storeRoles: {} }), false);
  assert.equal(isAdmin({ role: "admin" }), true);
  assert.equal(isAdmin({ admin: true, role: "manager" }), true);
  assert.equal(storeChoiceLabel({ code: "WPR", label: "Pizza Ranch Wentzville", role: "gm" }), "WPR — Pizza Ranch Wentzville · GM");
  assert.equal(storeChoiceLabel({ code: "WZ", label: "Ziggi's Wentzville", role: "admin" }), "WZ — Ziggi's Wentzville");
});
