import test from "node:test";
import assert from "node:assert/strict";
import { installDom } from "./dom-harness.js";
import { grantableCapabilities } from "../js/roles.js";
import { renderPeople } from "../js/users.js";

function editor() {
  return {
    admin: true,
    userId: "admin-1",
    grantablePermissions: grantableCapabilities({ admin: true, role: "admin" }),
    stores: [
      { code: "WPR", label: "Pizza Ranch Wentzville", canEdit: true },
      { code: "CPR", label: "Pizza Ranch Cottleville", canEdit: true },
      { code: "WZ", label: "Ziggi's Wentzville", canEdit: true },
      { code: "SPZ", label: "Ziggi's St. Peters", canEdit: true },
    ],
  };
}

const person = (id, name) => ({ userId: id, name, email: id + "@example.com", active: true, hasPassword: true, storeRoles: { WPR: "manager" } });

// The tiny DOM harness has no innerHTML, so emulate the browser's box.innerHTML = "".
function supportInnerHtml(box) {
  Object.defineProperty(box, "innerHTML", {
    set(value) {
      if (value === "") Array.prototype.slice.call(box.children).forEach((child) => box.removeChild(child));
    },
    get() { return ""; },
  });
}

function mount() {
  const doc = installDom();
  const box = doc.createElement("div");
  doc.body.appendChild(box);
  supportInnerHtml(box);
  const options = { request: async () => ({ ok: true }) };
  const paint = (users) => renderPeople(box, { editor: editor(), users }, async () => {}, options);
  paint([person("u1", "Sample One")]);
  return { doc, box, paint };
}

test("a background refresh keeps the Add someone form, its focus, and typed values while the admin is using it", () => {
  const { doc, box, paint } = mount();
  const form = box.querySelector("form.add-person-form");
  const name = form.querySelector("#newUserName");
  name.focus();
  name.value = "Pat";
  name.dispatchEvent({ type: "input" });
  const email = form.querySelector("#newUserEmail");
  email.focus(); // as if the admin pressed Tab from Name to Email

  // Fresh listUsers answer arrives and repaints the screen, with one more person.
  paint([person("u1", "Sample One"), person("u2", "Sample Two")]);

  assert.equal(box.querySelector("form.add-person-form"), form, "same form element kept");
  assert.equal(form.querySelector("#newUserName"), name, "same Name input kept");
  assert.equal(name.value, "Pat", "typed name kept");
  assert.equal(doc.activeElement, email, "focus stays on Email so the next Tab continues");
  assert.equal(box.querySelectorAll("form.add-person-form").length, 1, "no duplicate Add someone form");
  assert.match(box.textContent, /Sample Two/, "people list still refreshes");
});

test("a background refresh keeps a partly filled Add someone form even after focus leaves it", () => {
  const { doc, box, paint } = mount();
  const form = box.querySelector("form.add-person-form");
  form.querySelector("#newUserEmail").value = "pat@example.com";
  doc.activeElement = doc.body;
  paint([person("u1", "Sample One")]);
  assert.equal(box.querySelector("form.add-person-form"), form);
  assert.equal(form.querySelector("#newUserEmail").value, "pat@example.com");
  assert.equal(box.querySelectorAll("form.add-person-form").length, 1);
});

