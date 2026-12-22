import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  STORE_LEVELS,
  canManagePeople,
  canOpenScreen,
  canUseCerts,
  hasCapability,
  hasCapabilityAtStore,
  isAdmin,
  roleLabel,
  storeChoiceLabel,
  storeRoleSummary,
} from "../js/roles.js";

test("store role summary uses plain store and level labels", () => {
  assert.equal(storeRoleSummary({
    role: "gm",
    storeRoles: { WPR: "gm", CPR: "manager" },
  }), "WPR: Senior Management · CPR: Manager");
  assert.equal(storeRoleSummary({ role: "admin", admin: true, storeRoles: {} }), "Admin");
  assert.equal(storeRoleSummary({
    role: "admin",
    admin: true,
    storeRoles: { SPZ: "gm" },
  }), "Admin · SPZ: Senior Management");
  assert.equal(storeRoleSummary({ role: "manager", storeRoles: { WZ: "manager" } }), "WZ: Manager");
  assert.equal(storeRoleSummary({
    role: "trainer",
    storeRoles: { WPR: "trainer", CPR: "team" },
  }), "WPR: Trainer · CPR: Team Member");
  assert.equal(roleLabel("team"), "Team Member");
  assert.equal(roleLabel("trainer"), "Trainer");
  assert.equal(roleLabel("gm"), "Senior Management");
  const senior = STORE_LEVELS.find((level) => level.id === "gm");
  assert.equal(senior.id, "gm");
  assert.equal(senior.label, "Senior Management");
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
  assert.equal(canUseCerts({ role: "trainer", storeRoles: { WPR: "trainer" } }), true);
  assert.equal(canUseCerts({ role: "team", storeRoles: { WPR: "team" } }), false);
  assert.equal(canUseCerts({ role: "trainer" }), true);
  assert.equal(canManagePeople({ role: "trainer", storeRoles: { WPR: "trainer" } }), false);
  assert.equal(canManagePeople({ role: "gm", storeRoles: { WPR: "gm", CPR: "team" } }), true);
  assert.equal(hasCapability({ role: "team", storeRoles: { CPR: "team" } }, "links"), true);
  assert.equal(hasCapability({ role: "team", storeRoles: { CPR: "team" } }, "audits"), false);
  assert.equal(hasCapability({ role: "trainer", storeRoles: { WPR: "trainer" } }, "certs"), true);
  assert.equal(hasCapability({ role: "trainer", storeRoles: { WPR: "trainer" } }, "logs"), true);
  assert.equal(hasCapability({ role: "team", storeRoles: { WPR: "team" } }, "logs"), false);
  assert.equal(hasCapability({ role: "manager", storeRoles: { WPR: "manager" } }, "logs.report"), true);
  assert.equal(hasCapability({ role: "trainer", storeRoles: { WPR: "trainer" } }, "logs.report"), false);
  assert.equal(hasCapability({ role: "gm", storeRoles: { WPR: "gm" } }, "logs.edit"), true);
  assert.equal(canOpenScreen({ role: "gm", storeRoles: { WPR: "gm" } }, "builder-checklists"), true);
  assert.equal(canOpenScreen({ role: "gm", storeRoles: { WPR: "gm" } }, "builder-checklist"), true);
  assert.equal(canOpenScreen({ admin: true, role: "admin" }, "builder-checklists"), true);
  assert.equal(canOpenScreen({ role: "manager", storeRoles: { WPR: "manager" } }, "builder-checklists"), false);
  assert.equal(canOpenScreen({ role: "trainer", storeRoles: { WPR: "trainer" } }, "builder-checklists"), false);
  assert.equal(canOpenScreen({ role: "team", storeRoles: { WPR: "team" } }, "builder-checklist"), false);
  assert.equal(canOpenScreen({ role: "gm", storeRoles: { WPR: "gm" } }, "builder"), false);
  assert.equal(canOpenScreen({ role: "trainer", storeRoles: { WPR: "trainer" } }, "logs"), true);
  assert.equal(canOpenScreen({ role: "trainer", storeRoles: { WPR: "trainer" } }, "logs-history"), false);
  assert.equal(canOpenScreen({ role: "team", storeRoles: { WPR: "team" } }, "logs"), false);
  assert.equal(hasCapabilityAtStore({ role: "manager", storeRoles: { WPR: "trainer", CPR: "manager" } }, "WPR", "logs.report"), false);
  assert.equal(hasCapabilityAtStore({ role: "manager", storeRoles: { WPR: "trainer", CPR: "manager" } }, "CPR", "logs"), true);
  assert.equal(hasCapability({ role: "trainer", storeRoles: { WPR: "trainer" } }, "certs.override"), false);
  assert.equal(hasCapability({ role: "manager", storeRoles: { WPR: "manager" } }, "todos"), true);
  assert.equal(hasCapability({ role: "manager", storeRoles: { WPR: "manager" } }, "schedules"), true);
  assert.equal(hasCapability({
    role: "trainer",
    storeRoles: { WPR: "trainer" },
    extraPermissions: ["schedules"],
  }, "todos"), true);
  assert.equal(hasCapability({ admin: true, role: "admin" }, "builder"), true);
  assert.equal(canOpenScreen({ role: "team", storeRoles: { WPR: "team" } }, "links"), true);
  assert.equal(canOpenScreen({ role: "team", storeRoles: { WPR: "team" } }, "home"), true);
  assert.equal(canOpenScreen({ role: "team", storeRoles: { WPR: "team" } }, "settings"), true);
  assert.equal(canOpenScreen({ role: "team", storeRoles: { WPR: "team" } }, "templates"), false);
  assert.equal(canOpenScreen({ role: "trainer", storeRoles: { WPR: "trainer" } }, "certs"), true);
  assert.equal(canOpenScreen({ role: "trainer", storeRoles: { WPR: "trainer" } }, "issues"), false);
  assert.equal(isAdmin({ role: "admin" }), true);
  assert.equal(isAdmin({ admin: true, role: "manager" }), true);
  assert.equal(storeChoiceLabel({ code: "WPR", label: "Pizza Ranch Wentzville", role: "gm" }), "WPR — Pizza Ranch Wentzville · Senior Management");
  assert.equal(roleLabel("gm"), "Senior Management");
  assert.equal(storeChoiceLabel({ code: "WPR", label: "Pizza Ranch Wentzville", role: "trainer" }), "WPR — Pizza Ranch Wentzville · Trainer");
  assert.equal(storeChoiceLabel({ code: "CPR", label: "Pizza Ranch Cottleville", role: "team" }), "CPR — Pizza Ranch Cottleville · Team Member");
  assert.equal(storeChoiceLabel({ code: "WZ", label: "Ziggi's Wentzville", role: "admin" }), "WZ — Ziggi's Wentzville");
});

test("the people screen shows Senior Management and still saves the level id", () => {
  const source = fs.readFileSync(new URL("../js/users.js", import.meta.url), "utf8");
  assert.match(source, /STORE_LEVELS\.map\(\(level\) => \[level\.id, level\.label\]\)/);
  assert.match(source, /Senior Management/);
  assert.doesNotMatch(source, /\bGM\b/);
  assert.doesNotMatch(source, /General Manager/);
});
