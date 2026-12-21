// Standalone to-do creation on the To-Dos page. Managers and up can assign
// any active person who has access to the selected store(s).

import { defaultDueDate } from "./audit-ui.js";
import {
  hasCapability,
  hasCapabilityAtStore,
  isAdmin,
  roleLabel,
} from "./roles.js";

export function canCreateStandaloneTodo(user) {
  return hasCapability(user, "todos");
}

export function storesForTodoCreate(user, stores) {
  return (stores || []).filter((store) => {
    const code = String((store && store.code) || store || "").toUpperCase();
    if (!code) return false;
    if (isAdmin(user)) return true;
    return hasCapabilityAtStore(user, code, "todos");
  });
}

export function splitTodoList(raw) {
  const parts = Array.isArray(raw) ? raw : String(raw || "").split(/[,|]/);
  const seen = new Set();
  const out = [];
  parts.forEach((part) => {
    const item = String(part || "").trim();
    if (!item) return;
    const key = item.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(item);
  });
  return out;
}

export function todoStoreCodes(raw) {
  return splitTodoList(raw).map((code) => code.toUpperCase());
}

export function todoAssigneeEmails(raw) {
  return splitTodoList(raw);
}

export function canAssignTodoTo(caller, person, store) {
  if (!caller || !person) return false;
  if (!hasCapability(caller, "todos") && !isAdmin(caller)) return false;
  return !!(person.email || person.name);
}

export function filterTodoAssignees(caller, people, store) {
  return (people || []).filter((person) => canAssignTodoTo(caller, person, store));
}

export function peopleForSelectedStores(assigneesByStore, stores) {
  const seen = new Set();
  const people = [];
  (stores || []).forEach((store) => {
    const code = String(store || "").toUpperCase();
    ((assigneesByStore && assigneesByStore[code]) || []).forEach((person) => {
      const email = String((person && person.email) || "").trim().toLowerCase();
      if (!email || seen.has(email)) return;
      seen.add(email);
      people.push(person);
    });
  });
  return people.sort((a, b) => String(a.name || a.email).localeCompare(String(b.name || b.email)));
}

export function assigneeOptionLabel(person) {
  const name = String((person && person.name) || (person && person.email) || "").trim();
  const email = String((person && person.email) || "").trim();
  const role = roleLabel(person && (person.roleAtStore || person.role)) || "";
  const who = name && email && name !== email ? name + " (" + email + ")" : (name || email);
  return role ? who + " · " + role : who;
}

export function formatTodoAssignees(raw) {
  const emails = todoAssigneeEmails(raw);
  if (!emails.length) return "Unassigned";
  return emails.join(", ");
}

export function formatTodoStores(raw) {
  const stores = todoStoreCodes(raw);
  return stores.join(", ");
}

function clearNode(node) {
  if (!node) return;
  while (node.firstChild) node.removeChild(node.firstChild);
}

function chipButton(kind, value, label, pressed) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "todo-create-chip" + (pressed ? " is-current" : "");
  button.setAttribute("data-" + kind, value);
  button.setAttribute("aria-pressed", pressed ? "true" : "false");
  button.textContent = label;
  return button;
}

function selectedChipValues(root, attr) {
  if (!root) return [];
  return Array.from(root.querySelectorAll("[data-" + attr + "]"))
    .filter((node) => node.getAttribute("aria-pressed") === "true")
    .map((node) => node.getAttribute("data-" + attr))
    .filter(Boolean);
}

function paintChips(root, items, selected, kind, labelFn) {
  if (!root) return;
  const keep = new Set((selected || []).map((value) => String(value || "").toLowerCase()));
  clearNode(root);
  (items || []).forEach((item) => {
    const value = kind === "store" ? String(item.code || item).toUpperCase() : String(item.email || "");
    if (!value) return;
    const pressed = keep.has(value.toLowerCase());
    root.appendChild(chipButton(kind, value, labelFn(item), pressed));
  });
}

function storeChipLabel(store) {
  const code = String((store && store.code) || store || "").toUpperCase();
  const label = String((store && store.label) || "").trim();
  return label ? code + " — " + label : code;
}

function modeValue(form, name, fallback) {
  if (!form) return fallback;
  const inputs = Array.from(form.querySelectorAll("input"));
  const picked = inputs.find((input) => input.name === name && input.checked);
  return (picked && picked.value) || fallback;
}

function setModeVisible(wrap, visible) {
  if (!wrap) return;
  wrap.hidden = !visible;
}

export function selectedTodoCreateStores(form) {
  const storeStatic = form && form.querySelector("#todoCreateStoreStatic");
  if (storeStatic && !storeStatic.hidden && storeStatic.textContent) {
    return [String(storeStatic.textContent).split(" — ")[0].trim().toUpperCase()].filter(Boolean);
  }
  return selectedChipValues(form && form.querySelector("#todoCreateStore"), "store").map((code) => code.toUpperCase());
}

export function selectedTodoCreateStore(form) {
  return selectedTodoCreateStores(form)[0] || "";
}

export function selectedTodoCreateAssignees(form) {
  return selectedChipValues(form && form.querySelector("#todoCreateAssign"), "email");
}

export function paintTodoCreateForm(form, spec) {
  const info = spec || {};
  const stores = info.stores || [];
  const storeRoot = form.querySelector("#todoCreateStore");
  const storeStatic = form.querySelector("#todoCreateStoreStatic");
  const storeWrap = form.querySelector("#todoCreateStoreWrap");
  const assign = form.querySelector("#todoCreateAssign");
  const due = form.querySelector("#todoCreateDue");
  const title = form.querySelector("#todoCreateTitleInput");
  const details = form.querySelector("#todoCreateDetails");
  if (title) title.value = "";
  if (details) details.value = "";
  if (due) due.value = info.dueDate || defaultDueDate();
  const only = stores.length === 1 ? stores[0] : null;
  if (storeRoot) {
    storeRoot.hidden = !!only;
    paintChips(storeRoot, stores, only ? [only.code] : (stores[0] ? [stores[0].code] : []), "store", storeChipLabel);
  }
  if (storeStatic) {
    storeStatic.hidden = !only;
    storeStatic.textContent = only ? storeChipLabel(only) : "";
  }
  if (storeWrap) storeWrap.hidden = !stores.length;
  const selectedStores = only ? [only.code] : selectedTodoCreateStores(form);
  const people = peopleForSelectedStores(info.assigneesByStore, selectedStores);
  paintChips(assign, people, [], "email", assigneeOptionLabel);
  refreshTodoCreateModes(form);
  return selectedStores[0] || "";
}

export function refreshTodoCreateAssignees(form, spec) {
  const info = spec || {};
  const selectedStores = selectedTodoCreateStores(form);
  const previous = selectedTodoCreateAssignees(form);
  const people = peopleForSelectedStores(info.assigneesByStore, selectedStores);
  const allowed = new Set(people.map((person) => String(person.email || "").toLowerCase()));
  const keep = previous.filter((email) => allowed.has(String(email || "").toLowerCase()));
  paintChips(form.querySelector("#todoCreateAssign"), people, keep, "email", assigneeOptionLabel);
  refreshTodoCreateModes(form);
}

export function refreshTodoCreateModes(form) {
  if (!form) return;
  const stores = selectedTodoCreateStores(form);
  const people = selectedTodoCreateAssignees(form);
  setModeVisible(form.querySelector("#todoCreateStoreMode"), stores.length >= 2);
  setModeVisible(form.querySelector("#todoCreatePeopleMode"), people.length >= 2);
}

export function toggleTodoCreateChip(button) {
  if (!button || !button.getAttribute) return;
  const on = button.getAttribute("aria-pressed") !== "true";
  button.setAttribute("aria-pressed", on ? "true" : "false");
  if (button.classList) button.classList.toggle("is-current", on);
}

export function readTodoCreateForm(form) {
  const stores = selectedTodoCreateStores(form);
  const assignees = selectedTodoCreateAssignees(form);
  return {
    store: stores[0] || "",
    stores,
    title: String((form.querySelector("#todoCreateTitleInput") || {}).value || "").trim(),
    details: String((form.querySelector("#todoCreateDetails") || {}).value || "").trim(),
    assignedTo: assignees[0] || "",
    assignees,
    dueDate: String((form.querySelector("#todoCreateDue") || {}).value || ""),
    peopleMode: assignees.length >= 2 ? modeValue(form, "todoCreatePeopleMode", "anyone") : "anyone",
    storeMode: stores.length >= 2 ? modeValue(form, "todoCreateStoreMode", "each") : "any",
  };
}
