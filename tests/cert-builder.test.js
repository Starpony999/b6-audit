import test from "node:test";
import assert from "node:assert/strict";
import { installDom } from "./dom-harness.js";
import {
  CERT_DISCARD_MESSAGE,
  certBrandId,
  certDraftDirty,
  certPickerLabel,
  drawCertBuilder,
  groupCertsForPicker,
  readRememberedCert,
  resolveCertEditorId,
  writeRememberedCert,
} from "../js/certs.js";

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}

installDom();
globalThis.window = globalThis;
globalThis.location = { hash: "#/builder/certifications" };
window.alert = () => {};
globalThis.history = {
  pushState(_state, _title, url) { location.hash = url; },
  replaceState(_state, _title, url) { location.hash = url; },
};
globalThis.localStorage = memory();
globalThis.sessionStorage = memory();
globalThis.fetch = async () => ({
  text: async () => JSON.stringify({ ok: true, templates: templates() }),
});

function question(id, text, answer) {
  return { questionId: id, question: text, answer: answer || "", needsText: false };
}

function templates() {
  return [
    {
      certId: "ranch-1",
      name: "Pizza Ranch Guest Attendant",
      active: true,
      questions: [
        question("q1", "ONLY-IN-RANCH", "Smile"),
        question("q2", "Hold time?", "2 hours"),
        question("q3", "Buffet temp?", "165"),
        question("q4", "Close FunZone?", "Lights off"),
      ],
    },
    {
      certId: "zig-1",
      name: "Ziggi's Barista",
      active: true,
      questions: [question("z1", "ONLY-IN-ZIGGIS", "Latte")],
    },
    {
      certId: "other-1",
      name: "Counter",
      active: false,
      questions: [question("c1", "ONLY-IN-COUNTER", "")],
    },
  ];
}

function mount(list, focus) {
  document.body.textContent = "";
  const root = document.createElement("div");
  root.id = "certBuilderBox";
  document.body.appendChild(root);
  drawCertBuilder(root, list, focus || {});
  return root;
}

function buttons(root, text) {
  return root.querySelectorAll("button").filter((button) => button.textContent === text);
}

test("certifications group by Pizza Ranch and Ziggi's when the name says so", () => {
  assert.equal(certBrandId({ name: "Pizza Ranch Guest Attendant" }), "ranch");
  assert.equal(certBrandId({ name: "Ziggi's Barista" }), "ziggis");
  assert.equal(certBrandId({ name: "Counter" }), "");
  assert.equal(certBrandId({ name: "FunZone Closing" }), "");
  assert.equal(certBrandId({ name: "Counter", brand: "ziggis" }), "ziggis");
  assert.equal(certPickerLabel({ name: "Counter", active: false }), "Counter (inactive)");
  assert.equal(certPickerLabel({ name: "  ", active: true }), "Untitled certification");

  const groups = groupCertsForPicker(templates());
  assert.deepEqual(groups.map((group) => group.label), ["Pizza Ranch", "Ziggi's", "Other"]);
  assert.deepEqual(groups[0].templates.map((item) => item.certId), ["ranch-1"]);
  assert.deepEqual(groups[2].templates.map((item) => item.certId), ["other-1"]);

  const plain = groupCertsForPicker([{ certId: "a", name: "Counter" }, { certId: "b", name: "Dish" }]);
  assert.equal(plain.length, 1);
  assert.equal(plain[0].label, "");
  assert.equal(plain[0].templates.length, 2);
});

test("the address picks the certification, otherwise the one from this session", () => {
  const list = templates();
  assert.equal(resolveCertEditorId(list, "", ""), "");
  assert.equal(resolveCertEditorId(list, "new", "ranch-1"), "new");
  assert.equal(resolveCertEditorId(list, "zig-1", "ranch-1"), "zig-1");
  assert.equal(resolveCertEditorId(list, "missing", "ranch-1"), "");
  assert.equal(resolveCertEditorId(list, "", "zig-1"), "zig-1");
  assert.equal(resolveCertEditorId(list, "", "missing"), "");
  assert.equal(resolveCertEditorId(list, "", "new"), "");

  const store = memory();
  writeRememberedCert("zig-1", store);
  assert.equal(readRememberedCert(store), "zig-1");
  writeRememberedCert("new", store);
  assert.equal(readRememberedCert(store), "");
  writeRememberedCert("ranch-1", store);
  writeRememberedCert("", store);
  assert.equal(readRememberedCert(store), "");
});

test("unsaved name, active flag, questions, and order count as changes", () => {
  const saved = {
    name: "Pizza Ranch Guest Attendant",
    active: true,
    questions: [question("q1", "Greet?", "Smile"), question("q2", "Hold?", "2 hours")],
  };
  assert.equal(certDraftDirty(saved, {
    name: "Pizza Ranch Guest Attendant ",
    active: true,
    questions: saved.questions,
  }), false);
  assert.equal(certDraftDirty(saved, Object.assign({}, saved, { name: "Guest" })), true);
  assert.equal(certDraftDirty(saved, Object.assign({}, saved, { active: false })), true);
  assert.equal(certDraftDirty(saved, Object.assign({}, saved, { questions: [saved.questions[0]] })), true);
  assert.equal(certDraftDirty(saved, Object.assign({}, saved, {
    questions: [saved.questions[0], Object.assign({}, saved.questions[1], { answer: "3 hours" })],
  })), true);
  assert.equal(certDraftDirty(saved, Object.assign({}, saved, {
    questions: [saved.questions[0], Object.assign({}, saved.questions[1], { needsText: true })],
  })), true);
  assert.equal(certDraftDirty(saved, Object.assign({}, saved, {
    questions: [saved.questions[1], saved.questions[0]],
  })), true);
});

test("the manage page starts with a dropdown and no certification editor", () => {
  const root = mount(templates(), { certId: "" });
  assert.match(root.textContent, /Choose a certification to edit/);
  assert.equal(root.querySelector("#certEditor"), null);
  assert.equal(root.textContent.includes("ONLY-IN-RANCH"), false);
  assert.equal(root.textContent.includes("ONLY-IN-ZIGGIS"), false);
  const picker = root.querySelector("#certPicker");
  assert.equal(picker.value, "");
  const groups = picker.querySelectorAll("optgroup");
  assert.deepEqual(groups.map((group) => group.getAttribute("label")), ["Pizza Ranch", "Ziggi's", "Other"]);
  assert.equal(picker.querySelectorAll("option").some((option) => option.textContent === "Counter (inactive)"), true);
  assert.equal(root.querySelector("#certAddNew").textContent, "Add new certification");
  assert.equal(root.querySelector("#certUploadTarget").value, "");
});

test("a missing link explains itself and does not open another certification", () => {
  const root = mount(templates(), { certId: "", missing: true });
  assert.match(root.textContent, /That certification is not in the list/);
  assert.match(root.textContent, /Choose a certification to edit/);
  assert.equal(root.querySelector("#certEditor"), null);
});

test("picking one certification shows only that editor, with long questions collapsed", () => {
  const root = mount(templates(), { certId: "ranch-1", questionId: "q3" });
  assert.equal(root.querySelectorAll("#certEditor").length, 1);
  assert.match(root.textContent, /ONLY-IN-RANCH/);
  assert.equal(root.textContent.includes("ONLY-IN-ZIGGIS"), false);
  assert.equal(root.textContent.includes("ONLY-IN-COUNTER"), false);
  assert.equal(root.querySelector("#certName").value, "Pizza Ranch Guest Attendant");
  assert.equal(root.querySelector("#certActive").checked, true);
  assert.match(root.querySelector(".cert-brand-chip").textContent, /Pizza Ranch/);
  assert.match(root.textContent, /Tap a row to edit it/);
  assert.equal(root.querySelector("#certUploadTarget").value, "ranch-1");
  const rows = root.querySelectorAll(".cert-question");
  assert.equal(rows.length, 4);
  rows.forEach((row) => {
    const open = row.getAttribute("open") != null;
    assert.equal(open, row.getAttribute("data-question-id") === "q3");
  });
  const focused = rows.find((row) => row.getAttribute("data-question-id") === "q3");
  assert.equal(focused.classList.contains("cert-report-focus"), true);
  assert.match(focused.textContent, /Buffet temp/);
});

test("a short certification opens its questions", () => {
  const root = mount(templates(), { certId: "zig-1" });
  const rows = root.querySelectorAll(".cert-question");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].getAttribute("open") != null, true);
  assert.equal(/Tap a row/.test(root.textContent), false);
  assert.match(root.querySelector(".cert-brand-chip").textContent, /Ziggi's/);
});

test("add new certification opens a blank editor in the address", () => {
  location.hash = "#/builder/certifications";
  let asked = false;
  window.confirm = () => { asked = true; return false; };
  const root = mount(templates(), { certId: "" });
  root.querySelector("#certAddNew").click();
  assert.equal(asked, false);
  assert.equal(location.hash, "#/builder/certifications?cert=new");

  const blank = mount(templates(), { certId: "new" });
  assert.match(blank.textContent, /New certification/);
  assert.equal(blank.querySelector("#certName").value, "");
  assert.equal(blank.querySelector("#certActive").checked, true);
  assert.equal(blank.querySelectorAll(".cert-question").length, 0);
  assert.equal(blank.querySelector("#certSaveName").textContent, "Create certification");
  assert.equal(blank.querySelector("#certAddNew").classList.contains("cert-picked"), true);
  assert.match(blank.textContent, /No questions yet/);
});

test("switching certifications asks before discarding unsaved edits", () => {
  location.hash = "#/builder/certifications?cert=ranch-1";
  const messages = [];
  window.confirm = (message) => {
    messages.push(message);
    return false;
  };
  const root = mount(templates(), { certId: "ranch-1", questionId: "q3" });
  const area = root.querySelector(".cert-question-body textarea");
  area.value = "Changed greet";
  area.dispatchEvent({ type: "input" });
  const picker = root.querySelector("#certPicker");
  picker.value = "zig-1";
  picker.dispatchEvent({ type: "change" });
  assert.deepEqual(messages, [CERT_DISCARD_MESSAGE]);
  assert.equal(location.hash, "#/builder/certifications?cert=ranch-1");
  assert.equal(picker.value, "ranch-1");
  assert.match(root.textContent, /Changed greet/);

  window.confirm = () => true;
  picker.value = "zig-1";
  picker.dispatchEvent({ type: "change" });
  assert.equal(location.hash, "#/builder/certifications?cert=zig-1");
});

test("add new also asks when the open certification has unsaved edits", () => {
  location.hash = "#/builder/certifications?cert=zig-1";
  window.confirm = () => false;
  const root = mount(templates(), { certId: "zig-1" });
  root.querySelector("#certName").value = "Ziggi's Shift Lead";
  root.querySelector("#certAddNew").click();
  assert.equal(location.hash, "#/builder/certifications?cert=zig-1");
  assert.equal(root.querySelector("#certName").value, "Ziggi's Shift Lead");

  window.confirm = () => true;
  root.querySelector("#certAddNew").click();
  assert.equal(location.hash, "#/builder/certifications?cert=new");
});

test("question rows keep their text when moved", () => {
  const list = [{
    certId: "short-1",
    name: "Counter",
    active: true,
    questions: [question("a", "First question", "One"), question("b", "Second question", "Two")],
  }];
  const root = mount(list, { certId: "short-1" });
  const down = buttons(root.querySelectorAll(".cert-question")[0], "Down")[0];
  down.click();
  const rows = root.querySelectorAll(".cert-question");
  assert.match(rows[0].textContent, /Second question/);
  assert.match(rows[1].textContent, /First question/);
  assert.equal(rows[0].getAttribute("open") != null, true);
  assert.equal(rows[1].getAttribute("open") != null, true);
  buttons(rows[0], "Delete")[0].click();
  assert.equal(root.querySelectorAll(".cert-question").length, 1);
  assert.match(root.textContent, /First question/);
  assert.equal(root.textContent.includes("Second question"), false);
});

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

test("Back returns to the certification that was open, and OK opens the newly picked one", async () => {
  const stack = ["#/builder/certifications"];
  location.hash = stack[0];
  globalThis.history = {
    pushState(_state, _title, url) {
      stack.push(String(url));
      location.hash = String(url);
    },
    replaceState(_state, _title, url) {
      stack[stack.length - 1] = String(url);
      location.hash = String(url);
    },
  };
  window.confirm = () => true;
  const root = mount(templates(), { certId: "ranch-1" });
  location.hash = "#/builder/certifications?cert=ranch-1";
  stack[0] = location.hash;
  const picker = root.querySelector("#certPicker");
  picker.value = "zig-1";
  picker.dispatchEvent({ type: "change" });
  await settle();
  assert.equal(location.hash, "#/builder/certifications?cert=zig-1");
  assert.deepEqual(stack, [
    "#/builder/certifications?cert=ranch-1",
    "#/builder/certifications?cert=zig-1",
  ]);
  location.hash = stack[0];
  const { renderCertBuilder } = await import("../js/certs.js");
  await renderCertBuilder({ certId: "ranch-1" }, { role: "admin", email: "cassidy@example.com" });
  assert.match(document.getElementById("certBuilderBox").textContent, /ONLY-IN-RANCH/);

  const again = mount(templates(), { certId: "ranch-1" });
  location.hash = "#/builder/certifications?cert=ranch-1";
  const area = again.querySelector(".cert-question-body textarea");
  area.value = "Changed greet";
  area.dispatchEvent({ type: "input" });
  const nextPicker = again.querySelector("#certPicker");
  nextPicker.value = "zig-1";
  nextPicker.dispatchEvent({ type: "change" });
  await settle();
  assert.equal(location.hash, "#/builder/certifications?cert=zig-1");
  assert.match(document.getElementById("certBuilderBox").textContent, /ONLY-IN-ZIGGIS/);
  assert.equal(document.getElementById("certBuilderBox").textContent.includes("Choose a certification to edit"), false);
});
