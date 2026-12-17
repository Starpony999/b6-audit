import test from "node:test";
import assert from "node:assert/strict";
import { createHarness, objectsFrom } from "./gas-harness.js";
import {
  companyChoices,
  companyKey,
  companyLabel,
  filterToStores,
  initialsFor,
  isAvatarDataUrl,
  readCompany,
  scopeViewData,
  storesForScheduleEdit,
  storesForUser,
  visibleStores,
  writeCompany,
} from "../js/profile.js";

const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAA==";
const BOTH = [
  { code: "WPR", label: "Pizza Ranch Wentzville" },
  { code: "CPR", label: "Pizza Ranch Cottleville" },
  { code: "WZ", label: "Ziggi's Coffee Wentzville" },
  { code: "SPZ", label: "Ziggi's Coffee St. Peters" },
];

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, value),
  };
}

function boot(h) {
  return h.call({
    action: "bootstrapAdmin",
    name: "Cassidy Hodgen",
    email: "cassidy@example.com",
    password: "correct-horse",
    passwordConfirm: "correct-horse",
    bootstrapSecret: "setup-phrase-for-tests-only",
    store: "ALL",
  });
}

test("initials come from the name, then the email", () => {
  assert.equal(initialsFor({ name: "Cassidy Hodgen", email: "c@example.com" }), "CH");
  assert.equal(initialsFor({ name: "Mary Ann Smith" }), "MS");
  assert.equal(initialsFor({ name: "Pat" }), "PA");
  assert.equal(initialsFor({ email: "cassidy.hodgen@example.com" }), "CH");
  assert.equal(initialsFor({ email: "chodgen@example.com" }), "CH");
  assert.equal(initialsFor({}), "?");
});

test("company choices show only when someone covers both brands", () => {
  assert.deepEqual(companyChoices([{ code: "WPR" }, { code: "CPR" }]), []);
  assert.deepEqual(companyChoices(storesForUser({ store: "RANCH" })).map((item) => item.id), []);
  assert.deepEqual(companyChoices(storesForUser({ store: "ZIGGIS" })).map((item) => item.id), []);
  const choices = companyChoices(BOTH);
  assert.deepEqual(choices.map((item) => item.label), ["All companies", "Pizza Ranch", "Ziggi's Coffee"]);
  assert.equal(companyLabel("ziggis"), "Ziggi's Coffee");
  assert.equal(companyLabel("nope"), "All companies");
});

test("the chosen company stays on this phone and filters stores", () => {
  const storage = memory();
  assert.equal(readCompany(storage, "Cassidy@Example.com", BOTH), "all");
  assert.equal(writeCompany(storage, "Cassidy@Example.com", "ranch", BOTH), true);
  assert.equal(storage.getItem(companyKey("cassidy@example.com")), "ranch");
  assert.equal(readCompany(storage, "cassidy@example.com", BOTH), "ranch");
  assert.deepEqual(visibleStores(storage, "cassidy@example.com", BOTH).map((store) => store.code), ["WPR", "CPR"]);
  assert.equal(writeCompany(storage, "other@example.com", "ziggis", BOTH), true);
  assert.equal(readCompany(storage, "cassidy@example.com", BOTH), "ranch");
  assert.equal(readCompany(storage, "cassidy@example.com", [{ code: "WPR" }]), "all");
  storage.setItem(companyKey("cassidy@example.com"), "nope");
  assert.equal(readCompany(storage, "cassidy@example.com", BOTH), "all");
  assert.equal(writeCompany(storage, "cassidy@example.com", "ranch", [{ code: "WPR" }]), false);
});

test("a company filter hides the other brand without changing a single-company account", () => {
  const storage = memory();
  writeCompany(storage, "sam@example.com", "ziggis", BOTH);
  const data = {
    stores: BOTH,
    issues: [{ store: "WPR" }, { store: "SPZ" }, { store: "" }],
    schedules: [{ stores: ["WPR", "CPR"] }, { stores: ["WZ"] }, { stores: ["WPR", "SPZ"] }],
    equipment: [{ equipmentId: "oven", store: "WPR" }, { equipmentId: "espresso", store: "SPZ" }],
  };
  const scoped = scopeViewData(storage, { email: "sam@example.com", store: "ALL" }, data, { accessStores: BOTH });
  assert.deepEqual(scoped.issues.map((item) => item.store), ["SPZ", ""]);
  assert.equal(scoped.schedules.length, 2);
  assert.deepEqual(scoped.stores.map((store) => store.code), ["WZ", "SPZ"]);
  const ranchOnly = scopeViewData(storage, { email: "sam@example.com", store: "RANCH" }, data);
  assert.equal(ranchOnly, data);
  const pinned = scopeViewData(storage, { email: "sam@example.com", store: "ALL" }, data, {
    accessStores: BOTH,
    pinStore: "WPR",
  });
  assert.deepEqual(pinned.stores.map((store) => store.code), ["WZ", "SPZ", "WPR"]);
  assert.deepEqual(pinned.equipment.map((item) => item.equipmentId), ["oven", "espresso"]);
  const editing = storesForScheduleEdit(storage, { email: "sam@example.com", store: "ALL" }, data, { stores: ["WPR", "WZ"] });
  assert.deepEqual(editing.stores.map((store) => store.code), ["WZ", "SPZ", "WPR"]);
  assert.deepEqual(filterToStores(data.issues, visibleStores(storage, "sam@example.com", BOTH)).map((item) => item.store), ["SPZ", ""]);
});

test("profile photos are small image data and nothing else", () => {
  assert.equal(isAvatarDataUrl(PHOTO), true);
  assert.equal(isAvatarDataUrl(""), false);
  assert.equal(isAvatarDataUrl("data:image/svg+xml;base64,PHN2Zz4="), false);
  assert.equal(isAvatarDataUrl("data:text/html;base64,PHNjcmlwdD4="), false);
  assert.equal(isAvatarDataUrl("javascript:alert(1)"), false);
  assert.equal(isAvatarDataUrl(PHOTO + "x".repeat(50000)), false);
});

test("a profile photo is saved on that user and can be removed", () => {
  const h = createHarness();
  const admin = boot(h);
  assert.equal(admin.user.avatarDataUrl, "");
  const saved = h.call({ action: "setProfilePhoto", token: admin.token, avatarDataUrl: PHOTO });
  assert.equal(saved.ok, true, saved.message);
  assert.equal(saved.user.avatarDataUrl, PHOTO);
  assert.equal(saved.user.passwordHash, undefined);
  const row = objectsFrom(h.sheets.Users)[0];
  assert.equal(row.avatarDataUrl, PHOTO);
  assert.equal(String(row.passwordHash).includes(PHOTO), false);
  const me = h.call({ action: "me", token: admin.token });
  assert.equal(me.user.avatarDataUrl, PHOTO);
  const listed = h.call({ action: "listUsers", token: admin.token });
  assert.equal(listed.users[0].avatarDataUrl, PHOTO);
  assert.equal(listed.users[0].passwordHash, undefined);
  const cleared = h.raw({ action: "setProfilePhoto", token: admin.token, avatarDataUrl: "" });
  assert.equal(cleared.ok, true, cleared.message);
  assert.equal(cleared.user.avatarDataUrl, "");
  assert.equal(objectsFrom(h.sheets.Users)[0].avatarDataUrl, "");
  const meCleared = h.raw({ action: "me", token: admin.token });
  assert.equal(meCleared.user.avatarDataUrl, "");
  const after = h.raw({ action: "listUsers", token: admin.token });
  assert.equal(after.ok, false);
  assert.equal(after.error, "needs-profile-photo");
});

test("a profile photo rejects junk and does not replace the password", () => {
  const h = createHarness();
  const admin = boot(h);
  const before = objectsFrom(h.sheets.Users)[0].passwordHash;
  ["data:image/svg+xml;base64,PHN2Zz4=", "javascript:alert(1)", PHOTO + "x".repeat(50000)].forEach((avatarDataUrl) => {
    const bad = h.call({ action: "setProfilePhoto", token: admin.token, avatarDataUrl });
    assert.equal(bad.ok, false, avatarDataUrl.slice(0, 24));
    assert.equal(bad.error, "bad-avatar");
  });
  assert.equal(objectsFrom(h.sheets.Users)[0].passwordHash, before);
  const outsider = h.call({ action: "setProfilePhoto", avatarDataUrl: PHOTO });
  assert.equal(outsider.ok, false);
  const added = h.call({
    action: "addUser",
    token: admin.token,
    name: "Brian",
    email: "brian@example.com",
    role: "manager",
    store: "RANCH",
    password: "brian-temp-1",
  });
  const login = h.call({ action: "login", email: "brian@example.com", password: "brian-temp-1" });
  const blocked = h.call({ action: "setProfilePhoto", token: login.token, avatarDataUrl: PHOTO });
  assert.equal(blocked.error, "must-change-password");
  assert.equal(added.user.avatarDataUrl, undefined);
});

function setAvatarCell(h, email, value) {
  const rows = h.sheets.Users._rows;
  const headers = rows[0].map((cell) => String(cell));
  const emailCol = headers.indexOf("email");
  const col = headers.indexOf("avatarDataUrl");
  assert.ok(col >= 0, "avatar column");
  rows.forEach((row) => {
    if (String(row[emailCol]).toLowerCase() === email) row[col] = value;
  });
}

test("the people list includes a safe photo for each person that viewer can open", () => {
  const h = createHarness();
  const admin = boot(h);
  const adminPhoto = h.call({ action: "setProfilePhoto", token: admin.token, avatarDataUrl: PHOTO });
  assert.equal(adminPhoto.ok, true, adminPhoto.message);
  const hired = h.call({
    action: "addUser",
    token: admin.token,
    name: "Riley Nguyen",
    email: "riley@example.com",
    password: "riley-secret",
    mustChangePassword: false,
    storeRoles: { WPR: "gm" },
  });
  assert.equal(hired.ok, true, hired.message);
  assert.equal(hired.user.avatarDataUrl, undefined);
  const sam = h.call({
    action: "addUser",
    token: admin.token,
    name: "Sam Ortiz",
    email: "sam@example.com",
    password: "sam-secret-1",
    mustChangePassword: false,
    storeRoles: { SPZ: "team" },
  });
  assert.equal(sam.ok, true, sam.message);
  const samLogin = h.call({ action: "login", email: "sam@example.com", password: "sam-secret-1" });
  assert.equal(samLogin.ok, true, samLogin.message);
  const saved = h.call({ action: "setProfilePhoto", token: samLogin.token, avatarDataUrl: PHOTO });
  assert.equal(saved.ok, true, saved.message);

  const blocked = h.call({ action: "listUsers", token: samLogin.token });
  assert.equal(blocked.error, "forbidden");
  assert.equal(blocked.users, undefined);

  const riley = h.call({ action: "login", email: "riley@example.com", password: "riley-secret" });
  const rileyPhoto = h.raw({ action: "setProfilePhoto", token: riley.token, avatarDataUrl: PHOTO });
  assert.equal(rileyPhoto.ok, true, rileyPhoto.message);
  const quinn = h.call({
    action: "addUser",
    token: admin.token,
    name: "Quinn Lee",
    email: "quinn@example.com",
    password: "quinn-secret",
    mustChangePassword: false,
    storeRoles: { WPR: "team" },
  });
  assert.equal(quinn.ok, true, quinn.message);
  const listed = h.raw({ action: "listUsers", token: riley.token });
  assert.equal(listed.ok, true, listed.message);
  const visibleSam = listed.users.find((person) => person.email === "sam@example.com");
  const visibleAdmin = listed.users.find((person) => person.email === "cassidy@example.com");
  const visibleRiley = listed.users.find((person) => person.email === "riley@example.com");
  const visibleQuinn = listed.users.find((person) => person.email === "quinn@example.com");
  assert.equal(visibleSam.avatarDataUrl, PHOTO);
  assert.equal(visibleAdmin.avatarDataUrl, PHOTO);
  assert.equal(visibleRiley.avatarDataUrl, PHOTO);
  assert.equal(visibleQuinn.avatarDataUrl, "");
  listed.users.forEach((person) => {
    assert.equal(person.passwordHash, undefined);
    assert.equal(person.salt, undefined);
  });

  setAvatarCell(h, "sam@example.com", "javascript:alert(1)");
  const cleaned = h.call({ action: "listUsers", token: riley.token });
  assert.equal(cleaned.users.find((person) => person.email === "sam@example.com").avatarDataUrl, "");
  assert.equal(cleaned.users.find((person) => person.email === "cassidy@example.com").avatarDataUrl, PHOTO);

  const updated = h.call({
    action: "updateUser",
    token: admin.token,
    userId: visibleSam.userId,
    name: "Samantha Ortiz",
  });
  assert.equal(updated.ok, true, updated.message);
  assert.equal(updated.user.avatarDataUrl, undefined);
});

test("the script blocks the app until that person saves a profile photo", () => {
  const h = createHarness();
  const admin = boot(h);
  const me = h.raw({ action: "me", token: admin.token });
  assert.equal(me.ok, true, me.message);
  assert.equal(me.user.avatarDataUrl, "");
  const blocked = h.raw({ action: "listUsers", token: admin.token });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, "needs-profile-photo");
  assert.match(blocked.message, /photo/i);
  const todos = h.raw({ action: "listMyTodos", token: admin.token });
  assert.equal(todos.error, "needs-profile-photo");
  const saved = h.raw({ action: "setProfilePhoto", token: admin.token, avatarDataUrl: PHOTO });
  assert.equal(saved.ok, true, saved.message);
  const listed = h.raw({ action: "listUsers", token: admin.token });
  assert.equal(listed.ok, true, listed.message);
  const cleared = h.raw({ action: "setProfilePhoto", token: admin.token, avatarDataUrl: "" });
  assert.equal(cleared.ok, true, cleared.message);
  const again = h.raw({ action: "getPastDueReport", token: admin.token });
  assert.equal(again.error, "needs-profile-photo");
});

test("a new password still comes before the profile photo", () => {
  const h = createHarness();
  const admin = boot(h);
  h.raw({ action: "setProfilePhoto", token: admin.token, avatarDataUrl: PHOTO });
  const added = h.raw({
    action: "addUser",
    token: admin.token,
    name: "Brian",
    email: "brian@example.com",
    role: "manager",
    store: "RANCH",
    password: "brian-temp-1",
  });
  assert.equal(added.ok, true, added.message);
  const login = h.raw({ action: "login", email: "brian@example.com", password: "brian-temp-1" });
  const tooSoon = h.raw({ action: "setProfilePhoto", token: login.token, avatarDataUrl: PHOTO });
  assert.equal(tooSoon.error, "must-change-password");
  const changed = h.raw({
    action: "changeOwnPassword",
    token: login.token,
    currentPassword: "brian-temp-1",
    newPassword: "brian-stable",
    passwordConfirm: "brian-stable",
  });
  assert.equal(changed.ok, true, changed.message);
  const waiting = h.raw({ action: "listMyTodos", token: login.token });
  assert.equal(waiting.error, "needs-profile-photo");
  const photo = h.raw({ action: "setProfilePhoto", token: login.token, avatarDataUrl: PHOTO });
  assert.equal(photo.ok, true, photo.message);
  const todos = h.raw({ action: "listMyTodos", token: login.token });
  assert.equal(todos.ok, true, todos.message);
});
