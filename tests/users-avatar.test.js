import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { installDom } from "./dom-harness.js";
import {
  canSetProfilePhoto,
  createPersonAvatar,
  createProfilePhotoField,
  personAvatarModel,
  profilePhotoChange,
  profilePhotoPayload,
  renderPeople,
  settleProfilePhoto,
} from "../js/users.js";

const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAA==";
const PHOTO_B = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function installDocument() {
  function Element(tag) {
    this.tag = tag;
    this.className = "";
    this.hidden = false;
    this.textContent = "";
    this.children = [];
    this.attrs = {};
    this.listeners = {};
  }
  Element.prototype.setAttribute = function (name, value) {
    this.attrs[name] = String(value);
  };
  Element.prototype.append = function (...nodes) {
    this.children.push(...nodes);
  };
  Element.prototype.addEventListener = function (type, fn) {
    this.listeners[type] = this.listeners[type] || [];
    this.listeners[type].push(fn);
  };
  Object.defineProperty(Element.prototype, "src", {
    get() { return this.attrs.src || ""; },
    set(value) { this.attrs.src = value; },
  });
  globalThis.document = {
    createElement(tag) { return new Element(tag); },
  };
}

function child(node, tag) {
  return node.children.find((item) => item.tag === tag);
}

test("a person avatar uses a saved photo, otherwise initials", () => {
  assert.deepEqual(personAvatarModel({ name: "Sam Ortiz", avatarDataUrl: PHOTO }), {
    initials: "SO",
    photo: PHOTO,
  });
  assert.deepEqual(personAvatarModel({ name: "Pat", email: "pat@example.com" }), {
    initials: "PA",
    photo: "",
  });
  assert.equal(personAvatarModel({ name: "Sam Ortiz", avatarDataUrl: "javascript:alert(1)" }).photo, "");
  assert.equal(personAvatarModel({ email: "sam.ortiz@example.com" }).initials, "SO");
});

test("the avatar element shows the photo and falls back when it fails", () => {
  installDocument();
  const photo = createPersonAvatar({ name: "Sam Ortiz", avatarDataUrl: PHOTO });
  assert.equal(photo.className, "person-avatar");
  assert.equal(photo.attrs["aria-hidden"], "true");
  const initials = child(photo, "span");
  const img = child(photo, "img");
  assert.equal(initials.textContent, "SO");
  assert.equal(initials.hidden, true);
  assert.equal(img.src, PHOTO);
  assert.equal(img.alt, "");
  assert.equal(img.hidden, false);
  img.listeners.error[0]();
  assert.equal(img.hidden, true);
  assert.equal(initials.hidden, false);

  const blank = createPersonAvatar({ name: "Riley Nguyen", avatarDataUrl: "data:image/svg+xml;base64,PHN2Zz4=" });
  assert.equal(child(blank, "img").hidden, true);
  assert.equal(child(blank, "img").src, "");
  assert.equal(child(blank, "span").hidden, false);
  assert.equal(child(blank, "span").textContent, "RN");
});

test("the people-list avatar is a 40px brand circle with a covered photo", () => {
  const css = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "../css/app.css"), "utf8");
  const block = css.slice(css.indexOf(".person-avatar {"), css.indexOf(".person-avatar .person-initials"));
  assert.match(block, /width:\s*40px/);
  assert.match(block, /height:\s*40px/);
  assert.match(block, /border-radius:\s*50%/);
  assert.match(block, /background:\s*var\(--maroon\)/);
  assert.match(block, /color:\s*var\(--on-brand\)/);
  const img = css.slice(css.indexOf(".person-avatar img {"));
  assert.match(img, /object-fit:\s*cover/);
  assert.match(img, /width:\s*40px/);
  assert.match(img, /height:\s*40px/);
  assert.match(css, /\.user-photo-field \{/);
});

function buttonNamed(root, text) {
  return root.querySelectorAll("button").find((button) => button.textContent === text);
}

function editor(admin) {
  return {
    admin,
    userId: admin ? "admin-1" : "gm-1",
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville", canEdit: true }],
  };
}

function person() {
  return {
    userId: "sam-1",
    name: "Sam Ortiz",
    email: "sam@example.com",
    active: true,
    hasPassword: true,
    storeRoles: { WPR: "team" },
    avatarDataUrl: PHOTO,
  };
}

async function pick(field, file) {
  const input = field.querySelector(".user-photo-file");
  input.files = [file || { name: "photo.jpg", type: "image/jpeg" }];
  input.dispatchEvent({ type: "change" });
  await settleProfilePhoto(field);
}

async function submit(form) {
  form.dispatchEvent({ type: "submit", preventDefault() {} });
  await new Promise((resolve) => setTimeout(resolve, 0));
}

test("profile photo changes stay off the request until an admin picks or clears one", () => {
  assert.equal(canSetProfilePhoto({ admin: true }), true);
  assert.equal(canSetProfilePhoto({ admin: false }), false);
  assert.equal(canSetProfilePhoto(null), false);
  assert.deepEqual(profilePhotoChange(PHOTO, null), { photo: PHOTO, changed: false, value: undefined });
  assert.deepEqual(profilePhotoChange("", PHOTO_B), { photo: PHOTO_B, changed: true, value: PHOTO_B });
  assert.deepEqual(profilePhotoChange(PHOTO, ""), { photo: "", changed: true, value: "" });
  assert.deepEqual(profilePhotoChange(PHOTO, PHOTO), { photo: PHOTO, changed: false, value: undefined });
  assert.deepEqual(profilePhotoPayload({ admin: true }, profilePhotoChange(PHOTO, PHOTO_B)), { avatarDataUrl: PHOTO_B });
  assert.deepEqual(profilePhotoPayload({ admin: true }, profilePhotoChange(PHOTO, "")), { avatarDataUrl: "" });
  assert.deepEqual(profilePhotoPayload({ admin: true }, profilePhotoChange(PHOTO, null)), {});
  assert.deepEqual(profilePhotoPayload({ admin: false }, profilePhotoChange("", PHOTO_B)), {});
});

test("the photo field previews a chosen picture and can clear it", async () => {
  const doc = installDom();
  const field = createProfilePhotoField(doc, {
    current: PHOTO,
    name: "Sam Ortiz",
    readFile: async (file) => {
      if (file && file.bad) throw new Error("Could not read that photo.");
      return PHOTO_B;
    },
  });
  const img = field.root.querySelector("img");
  const initials = field.root.querySelector(".avatar-preview span");
  assert.equal(img.src, PHOTO);
  assert.equal(img.hidden, false);
  assert.equal(initials.hidden, true);
  assert.equal(buttonNamed(field.root, "Remove photo").hidden, false);
  assert.equal(buttonNamed(field.root, "Clear"), undefined);

  await pick(field.root, { bad: true });
  assert.equal(img.src, PHOTO);
  assert.match(field.root.textContent, /Could not read that photo/);

  await pick(field.root);
  assert.equal(img.src, PHOTO_B);
  assert.equal(img.hidden, false);
  assert.equal(buttonNamed(field.root, "Clear").hidden, false);
  assert.deepEqual(field.read(), { photo: PHOTO_B, changed: true, value: PHOTO_B });

  buttonNamed(field.root, "Clear").click();
  assert.equal(img.src, PHOTO);
  assert.equal(field.read().changed, false);
  assert.equal(buttonNamed(field.root, "Remove photo").hidden, false);

  buttonNamed(field.root, "Remove photo").click();
  assert.equal(img.hidden, true);
  assert.equal(initials.hidden, false);
  assert.equal(initials.textContent, "SO");
  assert.match(field.root.textContent, /removed when you save/);
  assert.deepEqual(field.read(), { photo: "", changed: true, value: "" });
  buttonNamed(field.root, "Undo").click();
  assert.equal(img.src, PHOTO);
  assert.equal(field.read().changed, false);

  const blank = createProfilePhotoField(doc, { current: "", nameOf: () => "Pat Lee" });
  assert.equal(blank.root.querySelector("img").hidden, true);
  assert.equal(blank.root.querySelector(".avatar-preview span").textContent, "PL");
  assert.equal(blank.root.querySelectorAll("button").find((button) => button.textContent === "Remove photo").hidden, true);
  assert.match(blank.root.textContent, /optional/i);
});

test("only an admin sees the optional photo on add and edit, and a blank one is left off the save", async () => {
  const doc = installDom();
  const calls = [];
  const request = async (action, payload) => {
    calls.push({ action, payload });
    return { ok: true };
  };
  const options = { request, readFile: async () => PHOTO_B };
  function mount(data, mountOptions) {
    doc.body.textContent = "";
    const box = doc.createElement("div");
    doc.body.appendChild(box);
    renderPeople(box, data, async () => {}, mountOptions || options);
    return box;
  }

  let box = mount({ editor: editor(false), users: [person()] });
  assert.equal(box.querySelector(".user-photo-field"), null);
  const gmForm = box.querySelector("form");
  gmForm.querySelectorAll("input").forEach((input) => {
    if (input.placeholder === "Name") input.value = "Pat Lee";
    if (input.placeholder === "Email") input.value = "pat@example.com";
    if (input.placeholder === "Temporary password (10+ characters)") input.value = "temporary-password";
  });
  await submit(gmForm);
  assert.equal(calls[0].action, "addUser");
  assert.equal(Object.prototype.hasOwnProperty.call(calls[0].payload, "avatarDataUrl"), false);
  const gmEdit = box.querySelectorAll("form")[1];
  await submit(gmEdit);
  assert.equal(calls[1].action, "updateUser");
  assert.equal(Object.prototype.hasOwnProperty.call(calls[1].payload, "avatarDataUrl"), false);

  calls.length = 0;
  box = mount({ editor: editor(true), users: [person()] });
  const fields = box.querySelectorAll(".user-photo-field");
  assert.equal(fields.length, 2);
  assert.match(fields[0].textContent, /Leave it blank/);
  assert.match(fields[1].textContent, /Remove it and they are asked/);
  assert.equal(fields[1].querySelector("img").src, PHOTO);

  const addForm = box.querySelector("form");
  addForm.querySelectorAll("input").forEach((input) => {
    if (input.placeholder === "Name") input.value = "Pat Lee";
    if (input.placeholder === "Email") input.value = "pat@example.com";
    if (input.placeholder === "Temporary password (10+ characters)") input.value = "temporary-password";
  });
  await submit(addForm);
  assert.equal(Object.prototype.hasOwnProperty.call(calls[0].payload, "avatarDataUrl"), false);

  let release;
  const waiting = new Promise((resolve) => { release = resolve; });
  const slow = [];
  box = mount({ editor: editor(true), users: [person()] }, {
    request: async (action, payload) => {
      slow.push({ action, payload });
      return { ok: true };
    },
    readFile: () => waiting.then(() => PHOTO_B),
  });
  const slowAdd = box.querySelector("form");
  const slowField = slowAdd.querySelector(".user-photo-field");
  const slowFile = slowField.querySelector(".user-photo-file");
  slowFile.files = [{ name: "photo.jpg" }];
  slowFile.dispatchEvent({ type: "change" });
  await submit(slowAdd);
  assert.match(doc.getElementById("userStatus").textContent, /Wait for the photo/);
  assert.equal(slow.length, 0);
  release();
  await settleProfilePhoto(slowField);
  assert.equal(slowField.querySelector("img").src, PHOTO_B);

  calls.length = 0;
  box = mount({ editor: editor(true), users: [person()] });
  const adminAdd = box.querySelector("form");
  adminAdd.querySelectorAll("input").forEach((input) => {
    if (input.placeholder === "Name") input.value = "Pat Lee";
    if (input.placeholder === "Email") input.value = "pat@example.com";
    if (input.placeholder === "Temporary password (10+ characters)") input.value = "temporary-password";
  });
  await pick(adminAdd.querySelector(".user-photo-field"));
  await submit(adminAdd);
  assert.equal(calls[0].payload.avatarDataUrl, PHOTO_B);
  assert.equal(calls[0].payload.name, "Pat Lee");

  const adminEdit = box.querySelectorAll("form")[1];
  buttonNamed(adminEdit, "Remove photo").click();
  await submit(adminEdit);
  assert.equal(calls[1].action, "updateUser");
  assert.equal(calls[1].payload.userId, "sam-1");
  assert.equal(calls[1].payload.avatarDataUrl, "");

  buttonNamed(adminEdit.querySelector(".user-photo-field"), "Undo").click();
  await pick(adminEdit.querySelector(".user-photo-field"));
  await submit(adminEdit);
  assert.equal(calls[2].payload.avatarDataUrl, PHOTO_B);
});
