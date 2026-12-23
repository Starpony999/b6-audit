import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import { grantableCapabilities } from "../js/roles.js";
import { renderPeople } from "../js/users.js";

const PHOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function editor(extra) {
  return Object.assign({
    admin: true,
    userId: "admin-1",
    grantablePermissions: grantableCapabilities({ admin: true, role: "admin" }),
    stores: [
      { code: "WPR", label: "Pizza Ranch Wentzville", canEdit: true },
      { code: "CPR", label: "Pizza Ranch Cottleville", canEdit: true },
      { code: "WZ", label: "Ziggi's Wentzville", canEdit: true },
      { code: "SPZ", label: "Ziggi's St. Peters", canEdit: true },
    ],
  }, extra || {});
}

function mount(data, options) {
  const doc = installDom();
  const box = doc.createElement("div");
  doc.body.appendChild(box);
  renderPeople(box, data || { editor: editor(), users: [] }, async () => {}, options || {
    request: async () => ({ ok: true, invite_sent: true }),
    readFile: async () => PHOTO,
  });
  return { doc, box, form: box.querySelector("form") };
}

function hiddenByAncestor(el) {
  let node = el;
  while (node) {
    if (node.hidden) return true;
    if (node.tagName === "DETAILS" && node.open !== true && el.tagName !== "SUMMARY" && el !== node.querySelector("summary")) {
      if (node.contains(el) && el !== node.querySelector("summary")) return true;
    }
    node = node.parentElement;
  }
  return false;
}

function tabbableControls(form) {
  const out = [];
  const walk = (node) => {
    (node.children || []).forEach((child) => {
      const tag = child.tagName;
      const focusable = tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || tag === "BUTTON" || tag === "SUMMARY";
      if (focusable && !child.disabled && child.tabIndex >= 0 && !hiddenByAncestor(child) && child.type !== "hidden") {
        if (!(child.type === "radio" && child.name && out.some((item) => item.type === "radio" && item.name === child.name))) {
          out.push(child);
        }
      }
      walk(child);
    });
  };
  walk(form);
  return out;
}

function fieldByPlaceholder(form, placeholder) {
  return form.querySelectorAll("input").find((input) => input.placeholder === placeholder);
}

async function submit(form) {
  form.dispatchEvent({ type: "submit", preventDefault() {} });
  await new Promise((resolve) => setTimeout(resolve, 30));
}

test("Add someone keeps a clean sequential tab order and does not drop focus while typing or changing permissions", () => {
  const { form } = mount();
  const order = tabbableControls(form);
  const labels = order.map((el) => {
    if (el.dataset && el.dataset.store) return el.dataset.store;
    if (el.id) return el.id;
    if (el.placeholder) return el.placeholder;
    if (el.tagName === "SUMMARY") return "Custom permissions";
    if (el.tagName === "BUTTON") return el.textContent;
    if (el.type === "radio") return el.value;
    if (el.type === "checkbox") return el.id || "checkbox";
    return el.tagName;
  });
  assert.deepEqual(labels, [
    "newUserName",
    "newUserEmail",
    "generate",
    "newUserBot",
    "Choose a photo",
    "newUserAdmin",
    "WPR",
    "CPR",
    "WZ",
    "SPZ",
    "Custom permissions",
    "newUserMustChange",
    "Add person",
  ]);

  form.querySelectorAll("input, select, button, textarea, summary").forEach((el) => {
    assert.equal(el.tabIndex > 0, false, "positive tabindex on " + (el.id || el.textContent || el.tagName));
  });
  const file = form.querySelector(".user-photo-file");
  assert.equal(file.tabIndex, -1);
  assert.equal(file.getAttribute("aria-hidden"), "true");

  const name = form.querySelector("#newUserName");
  const email = form.querySelector("#newUserEmail");
  const nameLabel = form.querySelectorAll("label").find((label) => label.htmlFor === "newUserName" || label.getAttribute("for") === "newUserName");
  const emailLabel = form.querySelectorAll("label").find((label) => label.htmlFor === "newUserEmail" || label.getAttribute("for") === "newUserEmail");
  assert.ok(nameLabel);
  assert.ok(emailLabel);
  assert.equal(nameLabel.textContent, "Name");
  assert.equal(emailLabel.textContent, "Email");

  const password = fieldByPlaceholder(form, "Temporary password (10+ characters)");
  assert.equal(password.tabIndex, -1);
  assert.equal(password.disabled, true);
  assert.equal(password.parentElement.hidden, true);

  const sameName = name;
  name.value = "Pat";
  name.dispatchEvent({ type: "input" });
  assert.equal(form.querySelector("#newUserName"), sameName);
  name.focus();
  assert.equal(name.ownerDocument.activeElement, name);

  const section = form.querySelector(".custom-permissions");
  section.open = true;
  const firstCap = section.querySelector("input[data-cap]");
  firstCap.focus();
  firstCap.checked = !firstCap.checked;
  firstCap.dispatchEvent({ type: "change" });
  const restored = section.querySelector('input[data-cap="' + firstCap.dataset.cap + '"]');
  assert.ok(restored);
  assert.equal(form.ownerDocument.activeElement, restored);
});

test("a successful add resets every Add someone field and shows a clear confirmation", async () => {
  const calls = [];
  const { doc, form } = mount({ editor: editor(), users: [] }, {
    request: async (action, payload) => {
      calls.push({ action, payload });
      return { ok: true, invite_sent: true, user: { email: payload.email, name: payload.name } };
    },
    readFile: async () => PHOTO,
  });

  const name = form.querySelector("#newUserName");
  const email = form.querySelector("#newUserEmail");
  name.value = "Pat Lee";
  email.value = "pat@example.com";
  name.dispatchEvent({ type: "input" });

  const choose = form.querySelectorAll("input").find((input) => input.type === "radio" && input.value === "choose");
  choose.checked = true;
  choose.dispatchEvent({ type: "change" });
  const password = fieldByPlaceholder(form, "Temporary password (10+ characters)");
  password.value = "chosen-temp-1";

  const photo = form.querySelector(".user-photo-file");
  photo.files = [{ name: "photo.png", type: "image/png" }];
  photo.dispatchEvent({ type: "change" });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(form.querySelector(".user-photo-field img").hidden, false);

  form.querySelector("#newUserAdmin").checked = true;
  form.querySelector("#new-user-store-CPR").value = "gm";
  form.querySelector("#new-user-store-CPR").dispatchEvent({ type: "change" });
  const section = form.querySelector(".custom-permissions");
  section.open = true;
  const extra = section.querySelector('input[data-cap="builder"]');
  extra.checked = true;
  extra.dispatchEvent({ type: "change" });
  form.querySelector("#newUserMustChange").checked = false;

  await submit(form);

  assert.equal(calls[0].payload.name, "Pat Lee");
  assert.equal(form.querySelector("#newUserName").value, "");
  assert.equal(form.querySelector("#newUserEmail").value, "");
  const generate = form.querySelectorAll("input").find((input) => input.type === "radio" && input.value === "generate");
  assert.equal(generate.checked, true);
  assert.equal(fieldByPlaceholder(form, "Temporary password (10+ characters)").value, "");
  assert.equal(fieldByPlaceholder(form, "Temporary password (10+ characters)").parentElement.hidden, true);
  assert.equal(form.querySelector(".user-photo-field img").hidden, true);
  assert.equal(form.querySelector(".avatar-preview span").textContent, "?");
  assert.equal(form.querySelector(".user-photo-file").value, "");
  assert.equal(form.querySelector("#newUserAdmin").checked, false);
  ["WPR", "CPR", "WZ", "SPZ"].forEach((code) => {
    assert.equal(form.querySelector("#new-user-store-" + code).value, "");
  });
  assert.equal(form.querySelector(".custom-permissions").open, false);
  assert.equal(form.querySelector("#newUserMustChange").checked, true);
  const status = doc.getElementById("userStatus");
  assert.equal(status.className, "success");
  assert.equal(status.textContent, "Added Pat Lee and sent their invite email.");
  assert.equal(form.querySelectorAll("button").find((button) => button.textContent === "Add person").disabled, false);
});

test("an invite email failure still clears the form and keeps the one-time password warning", async () => {
  const { doc, form } = mount({ editor: editor(), users: [] }, {
    request: async () => ({
      ok: true,
      invite_sent: false,
      invite_error: "mailbox unavailable",
      temporaryPassword: "Abcd2345Wxyz",
      user: { email: "pat@example.com" },
    }),
  });
  form.querySelector("#newUserName").value = "Pat Lee";
  form.querySelector("#newUserEmail").value = "pat@example.com";
  await submit(form);
  assert.equal(form.querySelector("#newUserName").value, "");
  assert.equal(form.querySelector("#newUserEmail").value, "");
  const status = doc.getElementById("userStatus");
  assert.equal(status.className, "warning");
  assert.match(status.textContent, /could not be sent to pat@example.com/);
  assert.match(status.textContent, /Abcd2345Wxyz/);
});

test("a failed add keeps the values the admin already typed", async () => {
  const { doc, form } = mount({ editor: editor(), users: [] }, {
    request: async () => {
      throw new Error("That email is already used.");
    },
  });
  form.querySelector("#newUserName").value = "Pat Lee";
  form.querySelector("#newUserEmail").value = "pat@example.com";
  form.querySelector("#newUserAdmin").checked = true;
  form.querySelector("#new-user-store-WPR").value = "manager";
  form.querySelector("#newUserMustChange").checked = false;
  await submit(form);
  assert.equal(form.querySelector("#newUserName").value, "Pat Lee");
  assert.equal(form.querySelector("#newUserEmail").value, "pat@example.com");
  assert.equal(form.querySelector("#newUserAdmin").checked, true);
  assert.equal(form.querySelector("#new-user-store-WPR").value, "manager");
  assert.equal(form.querySelector("#newUserMustChange").checked, false);
  assert.equal(doc.getElementById("userStatus").className, "error");
  assert.match(doc.getElementById("userStatus").textContent, /already used/);
});

test("Custom permissions is collapsed with a caret, still has Senior Management toggles, and hides when empty", () => {
  const { form } = mount();
  form.querySelector("#new-user-store-CPR").value = "gm";
  form.querySelector("#new-user-store-CPR").dispatchEvent({ type: "change" });
  const section = form.querySelector(".custom-permissions");
  assert.equal(section.tagName, "DETAILS");
  assert.equal(section.open, false);
  assert.equal(section.hidden, false);
  assert.equal(section.querySelector("summary").textContent, "Custom permissions");
  assert.ok(section.querySelectorAll("input[data-cap]").length > 0);
  assert.match(section.textContent, /Audit templates/);
  assert.match(section.textContent, /These start from the role at each store/);

  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  assert.match(css, /\.custom-permissions > summary::before/);
  assert.match(css, /\.custom-permissions\[open\] > summary::before/);

  const emptyMount = mount({
    editor: editor({ grantablePermissions: ["not-a-real-capability"] }),
    users: [],
  });
  const empty = emptyMount.form.querySelector(".custom-permissions");
  assert.equal(empty.hidden, true);
  assert.equal(empty.querySelectorAll("input[data-cap]").length, 0);
});
