import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom } from "./dom-harness.js";
import { fillBuilderAreaNav } from "../js/builder.js";
import { drawLogTemplateEditor, drawLogTemplateList } from "../js/logs.js";
import { viewAsBlocks } from "../js/view-as.js";

installDom();
globalThis.Option = function Option(text, value) {
  const option = document.createElement("option");
  option.textContent = text;
  option.value = value == null ? "" : String(value);
  return option;
};

const admin = { admin: true, role: "admin" };
const gm = { role: "gm", storeRoles: { WPR: "gm" } };

function line(itemId, label) {
  return { itemId, label, minF: null, maxF: null, unit: "", costPerUnit: null };
}

function template(extra) {
  return Object.assign({
    templateId: "tpl-1",
    name: "Opening",
    kind: "opening",
    appliesTo: "ALL",
    scheduleKind: "daily",
    dueTime: "10:00",
    windowEveryHours: 2,
    windowFrom: "10:00",
    windowTo: "20:00",
    active: true,
    canEdit: true,
    items: [line("a", "Lights"), line("b", "Buffet"), line("c", "Door")],
  }, extra || {});
}

function labels(root) {
  return Array.from(root.querySelectorAll("[data-field=label]")).map((node) => node.value);
}

function mountEditor(existing, route, user) {
  const root = document.createElement("div");
  document.body.appendChild(root);
  drawLogTemplateEditor(root, existing, user || admin, { stores: [] }, route);
  return root;
}

test("builder checklists keep the same editor and the old Edit templates link", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const logs = fs.readFileSync(new URL("../js/logs.js", import.meta.url), "utf8");
  assert.match(html, /id="view-builder-checklists"/);
  assert.match(html, /id="builderChecklistsRoot"/);
  assert.match(html, /id="builderAreaNav"/);
  assert.match(html, /href="#\/builder\/checklists"/);
  assert.match(logs, /Edit templates/);
  assert.match(logs, /"#\/logs\/templates"/);
  assert.equal(viewAsBlocks("saveLogTemplate"), true);
  assert.equal(viewAsBlocks("listLogTemplates"), false);
});

test("the checklists tab sits with Audits and Certifications", () => {
  const slot = document.createElement("p");
  fillBuilderAreaNav(slot, "builder-checklists", admin);
  const links = slot.querySelectorAll("a");
  assert.deepEqual(Array.from(links).map((link) => link.textContent), ["Audits", "Certifications", "Checklists"]);
  assert.equal(links[2].getAttribute("href"), "#/builder/checklists");
  assert.equal(links[2].getAttribute("aria-current"), "page");
  assert.equal(links[0].getAttribute("aria-current"), null);

  const gmSlot = document.createElement("p");
  fillBuilderAreaNav(gmSlot, "builder-checklists", gm);
  assert.deepEqual(Array.from(gmSlot.querySelectorAll("a")).map((link) => link.textContent), ["Checklists"]);
});

test("Checklists and Builder open the same template list", () => {
  const logsRoot = document.createElement("div");
  drawLogTemplateList(logsRoot, [template()], admin, { stores: [] }, { name: "logs-templates" });
  const logsEdit = Array.from(logsRoot.querySelectorAll("a")).find((link) => link.textContent === "Edit");
  const logsNew = Array.from(logsRoot.querySelectorAll("a")).find((link) => link.textContent === "New checklist");
  assert.equal(logsEdit.href, "#/logs/templates/tpl-1");
  assert.equal(logsNew.href, "#/logs/templates/new");
  assert.equal(logsRoot.querySelector(".builder-area-nav"), null);

  const builderRoot = document.createElement("div");
  drawLogTemplateList(builderRoot, [template()], admin, { stores: [] }, { name: "builder-checklists" });
  const builderEdit = Array.from(builderRoot.querySelectorAll("a")).find((link) => link.textContent === "Edit");
  const builderNew = Array.from(builderRoot.querySelectorAll("a")).find((link) => link.textContent === "New checklist");
  assert.equal(builderEdit.href, "#/builder/checklists/tpl-1");
  assert.equal(builderNew.href, "#/builder/checklists/new");
  assert.equal(builderRoot.querySelector(".builder-area-nav a[aria-current=page]").textContent, "Checklists");
  const switchBox = builderRoot.querySelector("#incompleteChecklistEmails");
  assert.equal(switchBox.type, "checkbox");
  assert.equal(switchBox.checked, false);
  assert.equal(switchBox.getAttribute("role"), "switch");
  assert.match(builderRoot.querySelector("#incomplete-checklist-emails").textContent, /Incomplete checklist emails/);
  assert.match(builderRoot.querySelector("#incompleteChecklistEmailStatus").textContent, /^Off\./);
  assert.equal(logsRoot.querySelector("#incompleteChecklistEmails"), null);

  const gmRoot = document.createElement("div");
  drawLogTemplateList(gmRoot, [template()], gm, { stores: [] }, { name: "builder-checklists" });
  assert.equal(gmRoot.querySelector("#incompleteChecklistEmails"), null);

  const onRoot = document.createElement("div");
  drawLogTemplateList(onRoot, [template()], admin, { stores: [], incompleteChecklistEmails: true }, { name: "builder-checklists" });
  assert.equal(onRoot.querySelector("#incompleteChecklistEmails").checked, true);
  assert.match(onRoot.querySelector("#incompleteChecklistEmailStatus").textContent, /^On\./);
});

test("checklist templates show friendly times instead of sheet timestamps", () => {
  const root = document.createElement("div");
  drawLogTemplateList(root, [
    template({ name: "Ziggi's Closing", dueTime: "1899-12-30T21:00:00.000Z" }),
    template({
      templateId: "temps",
      name: "Buffet / Line Temps",
      scheduleKind: "windows",
      windowEveryHours: 2,
      windowFrom: "1899-12-30T10:00:00.000Z",
      windowTo: "1899-12-30T20:00:00.000Z",
    }),
  ], admin, { stores: [] }, { name: "builder-checklists" });
  assert.match(root.textContent, /Due by 9:00 PM/);
  assert.match(root.textContent, /Every 2 hours, 10:00 AM–8:00 PM/);
  assert.equal(root.textContent.includes("1899"), false);

  const editor = mountEditor(template({ dueTime: "1899-12-30T21:00:00.000Z", windowFrom: "1899-12-30T10:00:00.000Z", windowTo: "1899-12-30T20:00:00.000Z" }), {
    name: "builder-checklist",
    templateId: "tpl-1",
  });
  const times = Array.from(editor.querySelectorAll("input")).filter((input) => input.type === "time").map((input) => input.value);
  assert.deepEqual(times, ["21:00", "10:00", "20:00"]);
});

test("the shared editor renames, reorders, removes a line, and archives", () => {
  const root = mountEditor(template(), { name: "builder-checklist", templateId: "tpl-1" });
  assert.equal(root.querySelector("input").value, "Opening");
  assert.equal(root.querySelector("[data-action=archive]").textContent, "Archive");
  assert.deepEqual(labels(root), ["Lights", "Buffet", "Door"]);
  const rows = () => root.querySelectorAll(".log-edit-item");
  assert.equal(rows()[0].querySelector("[data-move=up]").disabled, true);
  rows()[0].querySelector("[data-move=up]").click();
  assert.deepEqual(labels(root), ["Lights", "Buffet", "Door"]);
  rows()[0].querySelector("[data-move=down]").click();
  assert.deepEqual(labels(root), ["Buffet", "Lights", "Door"]);
  rows()[2].querySelector("[data-move=up]").click();
  assert.deepEqual(labels(root), ["Buffet", "Door", "Lights"]);
  const remove = Array.from(rows()[2].querySelectorAll("button")).find((button) => button.textContent === "Remove");
  remove.click();
  assert.deepEqual(labels(root), ["Buffet", "Door"]);
  const back = Array.from(root.querySelectorAll("a")).find((link) => link.textContent === "← Templates");
  assert.equal(back.href, "#/builder/checklists");

  const logsEditor = mountEditor(template(), { name: "logs-template", templateId: "tpl-1" });
  assert.equal(logsEditor.querySelector(".builder-area-nav"), null);
  const logsBack = Array.from(logsEditor.querySelectorAll("a")).find((link) => link.textContent === "← Templates");
  assert.equal(logsBack.href, "#/logs/templates");
  assert.equal(logsEditor.querySelector("[data-action=archive]") != null, true);
});

test("an archived or locked checklist cannot be reordered or archived again", () => {
  const archived = mountEditor(template({ active: false }), { name: "builder-checklist", templateId: "tpl-1" });
  assert.match(archived.textContent, /Archived/);
  assert.equal(archived.querySelector("[data-action=archive]"), null);
  const save = Array.from(archived.querySelectorAll("button")).find((button) => button.textContent === "Save checklist");
  assert.equal(!!save.disabled, false);

  const locked = mountEditor(template({ canEdit: false }), { name: "logs-template", templateId: "tpl-1" });
  assert.equal(locked.querySelector("[data-action=archive]").disabled, true);
  assert.equal(locked.querySelector("[data-move=down]").disabled, true);
  const lockedSave = Array.from(locked.querySelectorAll("button")).find((button) => button.textContent === "Save checklist");
  assert.equal(lockedSave.disabled, true);
});
