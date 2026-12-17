import test from "node:test";
import assert from "node:assert/strict";
import { createHarness, objectsFrom } from "./gas-harness.js";

const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAA==";
const OTHER = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function boot(h) {
  const admin = h.call({
    action: "bootstrapAdmin",
    name: "Cassidy",
    email: "cassidy@example.com",
    password: "correct-horse",
    passwordConfirm: "correct-horse",
    bootstrapSecret: "setup-phrase-for-tests-only",
  });
  assert.equal(admin.ok, true, admin.message);
  const photo = h.raw({ action: "setProfilePhoto", token: admin.token, avatarDataUrl: PHOTO });
  assert.equal(photo.ok, true, photo.message);
  return admin;
}

function userRow(h, email) {
  return objectsFrom(h.sheets.Users).find((row) => String(row.email).toLowerCase() === email);
}

function addPerson(h, token, fields) {
  return h.raw(Object.assign({
    action: "addUser",
    token,
    password: "shared-secret",
    mustChangePassword: false,
    storeRoles: { WZ: "manager" },
  }, fields));
}

test("an admin can save an optional profile photo when adding a person", () => {
  const h = createHarness();
  const admin = boot(h);
  const added = addPerson(h, admin.token, {
    name: "Sam Ortiz",
    email: "sam@example.com",
    avatarDataUrl: OTHER,
  });
  assert.equal(added.ok, true, added.message);
  assert.equal(added.user.avatarDataUrl, undefined);
  assert.equal(userRow(h, "sam@example.com").avatarDataUrl, OTHER);
  assert.equal(String(userRow(h, "sam@example.com").passwordHash).includes(OTHER), false);

  const listed = h.call({ action: "listUsers", token: admin.token });
  const sam = listed.users.find((person) => person.email === "sam@example.com");
  assert.equal(sam.avatarDataUrl, OTHER);

  const login = h.raw({ action: "login", email: "sam@example.com", password: "shared-secret" });
  assert.equal(login.ok, true, login.message);
  assert.equal(login.user.avatarDataUrl, OTHER);
  const todos = h.raw({ action: "listMyTodos", token: login.token });
  assert.equal(todos.ok, true, todos.message);
});

test("leaving the profile photo blank still adds the person and still asks them for one", () => {
  const h = createHarness();
  const admin = boot(h);
  const added = addPerson(h, admin.token, {
    name: "Sam Ortiz",
    email: "sam@example.com",
  });
  assert.equal(added.ok, true, added.message);
  assert.equal(String(userRow(h, "sam@example.com").avatarDataUrl || ""), "");
  const login = h.raw({ action: "login", email: "sam@example.com", password: "shared-secret" });
  const waiting = h.raw({ action: "listMyTodos", token: login.token });
  assert.equal(waiting.error, "needs-profile-photo");
});

test("a bad profile photo does not create the person", () => {
  const h = createHarness();
  const admin = boot(h);
  const bad = addPerson(h, admin.token, {
    name: "Sam Ortiz",
    email: "sam@example.com",
    avatarDataUrl: "javascript:alert(1)",
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, "bad-avatar");
  assert.equal(userRow(h, "sam@example.com"), undefined);

  const added = addPerson(h, admin.token, {
    name: "Sam Ortiz",
    email: "sam@example.com",
  });
  assert.equal(added.ok, true, added.message);
  assert.equal(String(userRow(h, "sam@example.com").avatarDataUrl || ""), "");
});

test("only an admin can set or clear another person's profile photo", () => {
  const h = createHarness();
  const admin = boot(h);
  const rileyAdded = addPerson(h, admin.token, {
    name: "Riley Nguyen",
    email: "riley@example.com",
    password: "riley-secret",
    storeRoles: { WPR: "gm" },
  });
  assert.equal(rileyAdded.ok, true, rileyAdded.message);
  const riley = h.raw({ action: "login", email: "riley@example.com", password: "riley-secret" });
  const rileyPhoto = h.raw({ action: "setProfilePhoto", token: riley.token, avatarDataUrl: PHOTO });
  assert.equal(rileyPhoto.ok, true, rileyPhoto.message);

  const blockedAdd = addPerson(h, riley.token, {
    name: "Pat Lee",
    email: "pat@example.com",
    storeRoles: { WPR: "team" },
    avatarDataUrl: OTHER,
  });
  assert.equal(blockedAdd.ok, false);
  assert.equal(blockedAdd.error, "forbidden");
  assert.match(blockedAdd.message, /profile picture/);
  assert.equal(userRow(h, "pat@example.com"), undefined);

  const hired = addPerson(h, riley.token, {
    name: "Pat Lee",
    email: "pat@example.com",
    storeRoles: { WPR: "team" },
  });
  assert.equal(hired.ok, true, hired.message);
  assert.equal(String(userRow(h, "pat@example.com").avatarDataUrl || ""), "");

  const set = h.raw({
    action: "updateUser",
    token: admin.token,
    userId: hired.user.userId,
    avatarDataUrl: OTHER,
  });
  assert.equal(set.ok, true, set.message);
  assert.equal(userRow(h, "pat@example.com").avatarDataUrl, OTHER);
  assert.equal(set.user.avatarDataUrl, undefined);

  const renamed = h.raw({
    action: "updateUser",
    token: admin.token,
    userId: hired.user.userId,
    name: "Patricia Lee",
  });
  assert.equal(renamed.ok, true, renamed.message);
  assert.equal(userRow(h, "pat@example.com").name, "Patricia Lee");
  assert.equal(userRow(h, "pat@example.com").avatarDataUrl, OTHER);

  const sneaky = h.raw({
    action: "updateUser",
    token: riley.token,
    userId: hired.user.userId,
    name: "Pat Trick",
    avatarDataUrl: PHOTO,
  });
  assert.equal(sneaky.error, "forbidden");
  assert.equal(userRow(h, "pat@example.com").name, "Patricia Lee");
  assert.equal(userRow(h, "pat@example.com").avatarDataUrl, OTHER);

  const pat = h.raw({ action: "login", email: "pat@example.com", password: "shared-secret" });
  const self = h.raw({
    action: "updateUser",
    token: pat.token,
    userId: hired.user.userId,
    avatarDataUrl: PHOTO,
  });
  assert.equal(self.error, "forbidden");
  assert.equal(userRow(h, "pat@example.com").avatarDataUrl, OTHER);

  const cleared = h.raw({
    action: "updateUser",
    token: admin.token,
    userId: hired.user.userId,
    avatarDataUrl: "",
  });
  assert.equal(cleared.ok, true, cleared.message);
  assert.equal(String(userRow(h, "pat@example.com").avatarDataUrl || ""), "");
  const waiting = h.raw({ action: "listMyTodos", token: pat.token });
  assert.equal(waiting.error, "needs-profile-photo");

  const again = h.raw({
    action: "updateUser",
    token: admin.token,
    userId: hired.user.userId,
    avatarDataUrl: OTHER,
  });
  assert.equal(again.ok, true, again.message);
  assert.equal(userRow(h, "pat@example.com").avatarDataUrl, OTHER);
  const listed = h.call({ action: "listUsers", token: admin.token });
  assert.equal(listed.users.find((person) => person.email === "pat@example.com").avatarDataUrl, OTHER);
});
