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
  assert.equal(listed.users[0].avatarDataUrl, undefined);
  const cleared = h.call({ action: "setProfilePhoto", token: admin.token, avatarDataUrl: "" });
  assert.equal(cleared.ok, true, cleared.message);
  assert.equal(cleared.user.avatarDataUrl, "");
  assert.equal(objectsFrom(h.sheets.Users)[0].avatarDataUrl, "");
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
