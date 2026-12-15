import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createPersonAvatar, personAvatarModel } from "../js/users.js";

const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAA==";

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
});
