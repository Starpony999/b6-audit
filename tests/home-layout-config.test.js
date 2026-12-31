import test from "node:test";
import assert from "node:assert/strict";
import { createHarness, objectsFrom } from "./gas-harness.js";

const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAA==";

function boot(h) {
  const admin = h.call({
    action: "bootstrapAdmin",
    name: "Cassidy",
    email: "cassidy@example.com",
    password: "correct-horse",
    passwordConfirm: "correct-horse",
    bootstrapSecret: "setup-phrase-for-tests-only",
    store: "ALL",
  });
  assert.equal(admin.ok, true, admin.message);
  h.call({ action: "setProfilePhoto", token: admin.token, avatarDataUrl: PHOTO });
  return admin;
}

function addPerson(h, admin, person) {
  const added = h.call({
    action: "addUser",
    token: admin.token,
    name: person.name,
    email: person.email,
    role: person.role || "manager",
    store: person.store || "WPR",
    password: person.password,
  });
  assert.equal(added.ok, true, added.message);
  const login = h.call({ action: "login", email: person.email, password: person.password });
  assert.equal(login.ok, true, login.message);
  h.call({
    action: "changeOwnPassword",
    token: login.token,
    currentPassword: person.password,
    newPassword: person.password + "-ok",
    passwordConfirm: person.password + "-ok",
  });
  const ready = h.call({ action: "login", email: person.email, password: person.password + "-ok" });
  h.call({ action: "setProfilePhoto", token: ready.token, avatarDataUrl: PHOTO });
  return ready;
}

function sampleLayout(id, name) {
  return {
    id,
    name,
    starter: "today",
    widgets: [
      { id: "weekTodos", enabled: true, column: "left" },
      { id: "audits", enabled: true, column: "right" },
    ],
  };
}

test("login and me return Store Scorecard layouts and never include password secrets", () => {
  const h = createHarness();
  const admin = boot(h);
  assert.deepEqual(admin.homeLayoutConfig, { activeId: "scorecard", layouts: [] });
  const me = h.call({ action: "me", token: admin.token });
  assert.equal(me.ok, true);
  assert.deepEqual(me.homeLayoutConfig, { activeId: "scorecard", layouts: [] });
  assert.equal(me.user.passwordHash, undefined);
  assert.equal(me.user.salt, undefined);
  assert.equal(me.user.passwordIterations, undefined);
  assert.equal(JSON.stringify(me).includes("passwordHash"), false);
});

test("saving layouts auto-creates homeLayoutConfig by header name and stays on that person's row", () => {
  const h = createHarness();
  const admin = boot(h);
  const brian = addPerson(h, admin, { name: "Brian", email: "brian@example.com", password: "brian-temp-1" });
  const headersBefore = h.sheets.Users._rows[0].map((cell) => String(cell || "").trim());
  assert.equal(headersBefore.includes("homeLayoutConfig"), false);

  const saved = h.call({
    action: "saveHomeLayoutConfig",
    token: brian.token,
    homeLayoutConfig: {
      activeId: "custom-brian",
      layouts: [sampleLayout("custom-brian", "Brian board")],
    },
  });
  assert.equal(saved.ok, true, saved.message);
  assert.equal(saved.homeLayoutConfig.activeId, "custom-brian");
  const headers = h.sheets.Users._rows[0].map((cell) => String(cell || "").trim());
  assert.equal(headers.includes("homeLayoutConfig"), true);
  assert.ok(headers.indexOf("homeLayoutConfig") > headers.indexOf("email"));

  const rows = objectsFrom(h.sheets.Users);
  const brianRow = rows.find((row) => row.email === "brian@example.com");
  const adminRow = rows.find((row) => row.email === "cassidy@example.com");
  assert.match(String(brianRow.homeLayoutConfig), /Brian board/);
  assert.equal(String(adminRow.homeLayoutConfig || ""), "");
  assert.ok(brianRow.passwordHash);
  assert.ok(brianRow.salt);
  assert.equal(String(brianRow.passwordHash).includes("Brian board"), false);

  const mine = h.call({ action: "getHomeLayoutConfig", token: brian.token });
  assert.equal(mine.homeLayoutConfig.layouts[0].name, "Brian board");
  const other = h.call({ action: "getHomeLayoutConfig", token: admin.token });
  assert.deepEqual(other.homeLayoutConfig, { activeId: "scorecard", layouts: [] });
});

test("one person cannot read or overwrite another person's layouts", () => {
  const h = createHarness();
  const admin = boot(h);
  const brian = addPerson(h, admin, { name: "Brian", email: "brian@example.com", password: "brian-temp-1" });
  const sam = addPerson(h, admin, { name: "Sam", email: "sam@example.com", password: "sam-temp-12" });
  assert.equal(h.call({
    action: "saveHomeLayoutConfig",
    token: brian.token,
    homeLayoutConfig: { activeId: "custom-brian", layouts: [sampleLayout("custom-brian", "Brian board")] },
  }).ok, true);
  const stolen = h.call({
    action: "saveHomeLayoutConfig",
    token: sam.token,
    email: "brian@example.com",
    userId: brian.user.userId,
    homeLayoutConfig: { activeId: "custom-sam", layouts: [sampleLayout("custom-sam", "Sam board")] },
  });
  assert.equal(stolen.ok, true, stolen.message);
  const brianAgain = h.call({ action: "getHomeLayoutConfig", token: brian.token });
  const samAgain = h.call({ action: "getHomeLayoutConfig", token: sam.token });
  assert.equal(brianAgain.homeLayoutConfig.layouts[0].name, "Brian board");
  assert.equal(samAgain.homeLayoutConfig.layouts[0].name, "Sam board");
});

test("the backend rejects a blank name, a fourth layout, and unknown widgets", () => {
  const h = createHarness();
  const admin = boot(h);
  const blank = h.call({
    action: "saveHomeLayoutConfig",
    token: admin.token,
    homeLayoutConfig: { activeId: "custom-1", layouts: [sampleLayout("custom-1", "   ")] },
  });
  assert.equal(blank.ok, false);
  assert.match(blank.message, /name/i);

  const tooMany = h.call({
    action: "saveHomeLayoutConfig",
    token: admin.token,
    homeLayoutConfig: {
      activeId: "scorecard",
      layouts: [1, 2, 3, 4].map((n) => sampleLayout("custom-" + n, "Layout " + n)),
    },
  });
  assert.equal(tooMany.ok, false);
  assert.match(tooMany.message, /up to 3 custom layouts/);

  const badWidget = h.call({
    action: "saveHomeLayoutConfig",
    token: admin.token,
    homeLayoutConfig: {
      activeId: "custom-1",
      layouts: [{ id: "custom-1", name: "Nope", starter: "today", widgets: [{ id: "secretPanel", enabled: true, column: "full" }] }],
    },
  });
  assert.equal(badWidget.ok, false);

  const badJson = h.call({ action: "getHomeLayoutConfig", token: admin.token });
  assert.equal(badJson.ok, true);
  h.sheets.Users._rows[0].push("homeLayoutConfig");
  const col = h.sheets.Users._rows[0].length - 1;
  h.sheets.Users._rows[1][col] = "{nope";
  const fallback = h.call({ action: "getHomeLayoutConfig", token: admin.token });
  assert.deepEqual(fallback.homeLayoutConfig, { activeId: "scorecard", layouts: [] });
});

test("legacy left/right/full columns and missing Sales & Labor are normalized on save and read", () => {
  const h = createHarness();
  const admin = boot(h);
  const saved = h.call({
    action: "saveHomeLayoutConfig",
    token: admin.token,
    homeLayoutConfig: {
      activeId: "custom-legacy",
      layouts: [{
        id: "custom-legacy",
        name: "Legacy board",
        starter: "today",
        widgets: [
          { id: "weekTodos", enabled: true, column: "left" },
          { id: "audits", enabled: true, column: "right" },
          { id: "summaryTiles", enabled: true, column: "full" },
          { id: "links", enabled: false, column: "full", style: "compact" },
        ],
      }],
    },
  });
  assert.equal(saved.ok, true, saved.message);
  const widgets = saved.homeLayoutConfig.layouts[0].widgets;
  assert.equal(widgets[0].id, "salesLabor");
  assert.equal(widgets[0].enabled, true);
  assert.equal(widgets[0].column, "two");
  assert.equal(widgets[0].style, "default");
  assert.equal(widgets.find((item) => item.id === "weekTodos").column, "one");
  assert.equal(widgets.find((item) => item.id === "audits").column, "one");
  assert.equal(widgets.find((item) => item.id === "summaryTiles").column, "two");
  assert.equal(widgets.find((item) => item.id === "links").style, "compact");
  const read = h.call({ action: "getHomeLayoutConfig", token: admin.token });
  assert.equal(read.homeLayoutConfig.layouts[0].widgets.find((item) => item.id === "salesLabor").enabled, true);
});

test("a custom layout can save and reload the My Shifts widget", () => {
  const h = createHarness();
  const admin = boot(h);
  const saved = h.call({
    action: "saveHomeLayoutConfig",
    token: admin.token,
    homeLayoutConfig: {
      activeId: "custom-shifts",
      layouts: [{
        id: "custom-shifts",
        name: "Shift board",
        starter: "today",
        widgets: [
          { id: "weekTodos", enabled: true, column: "one" },
          { id: "myShifts", enabled: true, column: "one" },
        ],
      }],
    },
  });
  assert.equal(saved.ok, true, saved.message);
  assert.equal(saved.homeLayoutConfig.layouts[0].widgets.some((item) => item.id === "myShifts" && item.enabled), true);
  const read = h.call({ action: "getHomeLayoutConfig", token: admin.token });
  assert.equal(read.ok, true);
  assert.equal(read.homeLayoutConfig.activeId, "custom-shifts");
  assert.equal(read.homeLayoutConfig.layouts[0].widgets.some((item) => item.id === "myShifts" && item.enabled), true);
});

test("legacy active IDs fall back to Store Scorecard on read", () => {
  const h = createHarness();
  const admin = boot(h);
  h.call({
    action: "saveHomeLayoutConfig",
    token: admin.token,
    homeLayoutConfig: { activeId: "scorecard", layouts: [sampleLayout("custom-1", "Keep me")] },
  });
  const headers = h.sheets.Users._rows[0].map((cell) => String(cell || "").trim());
  const col = headers.indexOf("homeLayoutConfig");
  h.sheets.Users._rows[1][col] = JSON.stringify({ activeId: "feed", layouts: [sampleLayout("custom-1", "Keep me")] });
  const read = h.call({ action: "getHomeLayoutConfig", token: admin.token });
  assert.equal(read.homeLayoutConfig.activeId, "scorecard");
  assert.equal(read.homeLayoutConfig.layouts[0].name, "Keep me");
});
