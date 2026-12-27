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


// ---- iPad hardware-keyboard Tab: the form moves focus itself on keydown ----

// The tiny DOM harness does not bubble events, so deliver keydown from the
// focused control up through its ancestors the way a browser does.
function pressTab(doc, init = {}) {
  const target = doc.activeElement;
  const event = {
    type: "keydown",
    key: "Tab",
    target,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; },
    ...init,
  };
  for (let node = target; node; node = node.parentElement) node.dispatchEvent(event);
  return event;
}

function labelOf(el) {
  if (!el) return "";
  if (el.dataset && el.dataset.store) return "store-" + el.dataset.store;
  if (el.id) return el.id;
  if (el.type === "radio") return "radio-" + el.value;
  if (el.tagName === "SUMMARY") return el.textContent.trim();
  if (el.tagName === "BUTTON") return el.textContent.trim();
  return el.tagName;
}

const TAB_ORDER = [
  "newUserEmail",
  "radio-generate",
  "newUserBot",
  "Choose a photo",
  "newUserAdmin",
  "store-WPR",
  "store-CPR",
  "store-WZ",
  "store-SPZ",
  "Custom permissions",
  "newUserMustChange",
  "Add person",
];

test("keydown Tab on Name is handled by the form and moves focus to Email, then through every field", () => {
  const { doc, box } = mount();
  const form = box.querySelector("form.add-person-form");
  form.querySelector("#newUserName").focus();
  const seen = [];
  for (let i = 0; i < TAB_ORDER.length; i++) {
    const event = pressTab(doc);
    assert.equal(event.defaultPrevented, true, "Tab is handled at step " + i);
    seen.push(labelOf(doc.activeElement));
  }
  assert.deepEqual(seen, TAB_ORDER);
});

test("keydown Shift+Tab moves backwards through every Add someone field to Name", () => {
  const { doc, box } = mount();
  const form = box.querySelector("form.add-person-form");
  const controls = form.querySelectorAll("button").find((b) => b.textContent === "Add person");
  controls.focus();
  const back = [];
  for (let i = 0; i < TAB_ORDER.length; i++) {
    const event = pressTab(doc, { shiftKey: true });
    assert.equal(event.defaultPrevented, true, "Shift+Tab is handled at step " + i);
    back.push(labelOf(doc.activeElement));
  }
  assert.deepEqual(back, TAB_ORDER.slice(0, -1).reverse().concat(["newUserName"]));
});

test("Tab on the last control and Shift+Tab on the first control leave the form to the browser", () => {
  const { doc, box } = mount();
  const form = box.querySelector("form.add-person-form");
  form.querySelector("#newUserName").focus();
  const leaveBack = pressTab(doc, { shiftKey: true });
  assert.equal(leaveBack.defaultPrevented, false);
  assert.equal(labelOf(doc.activeElement), "newUserName");

  form.querySelectorAll("button").find((b) => b.textContent === "Add person").focus();
  const leaveForward = pressTab(doc);
  assert.equal(leaveForward.defaultPrevented, false);
  assert.equal(labelOf(doc.activeElement), "Add person");
});

test("Ctrl/Cmd/Alt+Tab and non-Tab keys are left alone", () => {
  const { doc, box } = mount();
  const form = box.querySelector("form.add-person-form");
  for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { key: "Enter" }]) {
    form.querySelector("#newUserName").focus();
    const event = pressTab(doc, init);
    assert.equal(event.defaultPrevented, false);
    assert.equal(labelOf(doc.activeElement), "newUserName");
  }
});

test("choosing a temporary password puts the password field in the Tab order", () => {
  const { doc, box } = mount();
  const form = box.querySelector("form.add-person-form");
  const choose = form.querySelectorAll("input").find((el) => el.name === "newUserPasswordMode" && el.value === "choose");
  choose.checked = true;
  choose.dispatchEvent({ type: "change", target: choose });
  form.querySelector("#newUserEmail").focus();
  pressTab(doc);
  assert.equal(labelOf(doc.activeElement), "radio-choose", "the checked radio is the group's Tab stop");
  pressTab(doc);
  assert.equal(labelOf(doc.activeElement), "newUserPassword");
  pressTab(doc, { shiftKey: true });
  assert.equal(labelOf(doc.activeElement), "radio-choose");
});

test("checking This is a bot skips the hidden Email, password, photo, Admin, and must-change fields", () => {
  const { doc, box } = mount();
  const form = box.querySelector("form.add-person-form");
  const bot = form.querySelector("#newUserBot");
  bot.checked = true;
  bot.dispatchEvent({ type: "change", target: bot });
  form.querySelector("#newUserName").focus();
  const seen = [];
  for (let i = 0; i < 8; i++) {
    pressTab(doc);
    seen.push(labelOf(doc.activeElement));
  }
  assert.deepEqual(seen, [
    "newUserBot",
    "store-WPR",
    "store-CPR",
    "store-WZ",
    "store-SPZ",
    "Custom permissions",
    "Add bot",
    "Add bot",
  ]);
  pressTab(doc, { shiftKey: true });
  assert.equal(labelOf(doc.activeElement), "Custom permissions");
  for (let i = 0; i < 5; i++) pressTab(doc, { shiftKey: true });
  assert.equal(labelOf(doc.activeElement), "newUserBot");
  pressTab(doc, { shiftKey: true });
  assert.equal(labelOf(doc.activeElement), "newUserName", "Shift+Tab skips hidden fields too");
});

test("checking Admin skips the disabled store dropdowns", () => {
  const { doc, box } = mount();
  const form = box.querySelector("form.add-person-form");
  const admin = form.querySelector("#newUserAdmin");
  admin.checked = true;
  admin.dispatchEvent({ type: "change", target: admin });
  admin.focus();
  pressTab(doc);
  assert.equal(labelOf(doc.activeElement), "Custom permissions");
  pressTab(doc, { shiftKey: true });
  assert.equal(labelOf(doc.activeElement), "newUserAdmin");
});

test("opening Custom permissions adds its controls to the Tab order", () => {
  const { doc, box } = mount();
  const form = box.querySelector("form.add-person-form");
  const details = form.querySelector("details.custom-permissions");
  const summary = details.querySelector("summary");
  summary.focus();
  pressTab(doc);
  assert.equal(labelOf(doc.activeElement), "newUserMustChange", "closed details contents are skipped");
  details.open = true;
  summary.focus();
  pressTab(doc);
  const next = doc.activeElement;
  assert.notEqual(next, summary);
  assert.equal(details.contains(next), true, "Tab enters the open Custom permissions section");
});
