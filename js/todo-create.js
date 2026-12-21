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

export function personPickerName(person) {
  return String((person && person.name) || (person && person.email) || "").trim();
}

export function personPickerMeta(person) {
  const role = roleLabel(person && (person.roleAtStore || person.role)) || "";
  const store = String((person && (person.storeLabel || person.store)) || "").trim();
  return [role, store].filter(Boolean).join(" · ");
}

export function filterTodoCreatePeople(people, query) {
  const needle = String(query || "").trim().toLowerCase();
  const list = people || [];
  if (!needle) return list.slice();
  return list.filter((person) => {
    const hay = [
      personPickerName(person),
      person && person.email,
      personPickerMeta(person),
      person && person.roleAtStore,
      person && person.role,
      person && person.store,
      person && person.storeLabel,
    ].join(" ").toLowerCase();
    return hay.indexOf(needle) !== -1;
  });
}

export function todoCreatePeopleSummary(selected, people) {
  const emails = (selected || []).map((email) => String(email || "").trim()).filter(Boolean);
  if (!emails.length) return "Anyone at store (optional)";
  if (emails.length === 1) {
    const needle = emails[0].toLowerCase();
    const person = (people || []).find((item) => String((item && item.email) || "").toLowerCase() === needle);
    return personPickerName(person) || emails[0];
  }
  return emails.length + " people selected";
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

function pickerState(root) {
  if (!root) return null;
  if (!root._todoPeople) {
    root._todoPeople = [];
    root._todoSelected = [];
    root._todoQuery = "";
  }
  return root;
}

function selectedEmails(root) {
  const state = pickerState(root);
  return state ? state._todoSelected.slice() : [];
}

function setSelectedEmails(root, emails) {
  const state = pickerState(root);
  if (!state) return;
  const seen = new Set();
  const next = [];
  (emails || []).forEach((email) => {
    const value = String(email || "").trim();
    const key = value.toLowerCase();
    if (!value || seen.has(key)) return;
    seen.add(key);
    next.push(value);
  });
  state._todoSelected = next;
}

function personByEmail(root, email) {
  const needle = String(email || "").toLowerCase();
  return ((root && root._todoPeople) || []).find((person) => String((person && person.email) || "").toLowerCase() === needle) || null;
}

function ensurePeoplePicker(root) {
  if (!root) return null;
  pickerState(root);
  if (root.querySelector("#todoCreatePeopleTrigger")) return root;
  clearNode(root);
  root.classList.remove("todo-create-chips");
  root.classList.add("todo-people-picker");

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.id = "todoCreatePeopleTrigger";
  trigger.className = "todo-people-trigger";
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-controls", "todoCreatePeoplePanel");
  const triggerText = document.createElement("span");
  triggerText.id = "todoCreatePeopleTriggerText";
  triggerText.className = "todo-people-trigger-text";
  triggerText.textContent = "Anyone at store (optional)";
  const caret = document.createElement("span");
  caret.className = "todo-people-caret";
  caret.setAttribute("aria-hidden", "true");
  trigger.append(triggerText, caret);

  const chips = document.createElement("div");
  chips.id = "todoCreatePeopleChips";
  chips.className = "todo-people-chips";
  chips.hidden = true;

  const panel = document.createElement("div");
  panel.id = "todoCreatePeoplePanel";
  panel.className = "todo-people-panel";
  panel.hidden = true;
  panel.setAttribute("role", "group");
  panel.setAttribute("aria-labelledby", "todoCreateAssignLabel");

  const head = document.createElement("div");
  head.className = "todo-people-panel-head";
  const search = document.createElement("input");
  search.type = "search";
  search.id = "todoCreatePeopleSearch";
  search.setAttribute("type", "search");
  search.setAttribute("placeholder", "Search people…");
  search.setAttribute("autocomplete", "off");
  search.setAttribute("aria-label", "Search people");
  const clear = document.createElement("button");
  clear.type = "button";
  clear.id = "todoCreatePeopleClear";
  clear.className = "todo-people-clear";
  clear.textContent = "Clear";
  clear.hidden = true;
  head.append(search, clear);

  const list = document.createElement("div");
  list.id = "todoCreatePeopleList";
  list.className = "todo-people-list";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-multiselectable", "true");

  panel.append(head, list);
  root.append(trigger, chips, panel);
  return root;
}

function paintPeopleList(root) {
  const list = root && root.querySelector("#todoCreatePeopleList");
  if (!list) return;
  const selected = new Set(selectedEmails(root).map((email) => email.toLowerCase()));
  const matches = filterTodoCreatePeople(root._todoPeople, root._todoQuery);
  clearNode(list);
  if (!matches.length) {
    const empty = document.createElement("p");
    empty.className = "muted todo-people-empty";
    empty.textContent = (root._todoPeople || []).length ? "No one matches that search." : "No one at this store to assign.";
    list.appendChild(empty);
    return;
  }
  matches.forEach((person) => {
    const email = String(person.email || "");
    if (!email) return;
    const row = document.createElement("label");
    row.className = "todo-people-option" + (selected.has(email.toLowerCase()) ? " is-checked" : "");
    row.setAttribute("data-email", email);
    const box = document.createElement("input");
    box.type = "checkbox";
    box.setAttribute("type", "checkbox");
    box.setAttribute("data-email", email);
    box.checked = selected.has(email.toLowerCase());
    const copy = document.createElement("span");
    copy.className = "todo-people-copy";
    const name = document.createElement("span");
    name.className = "todo-people-name";
    name.textContent = personPickerName(person) || email;
    copy.appendChild(name);
    const meta = personPickerMeta(person);
    if (meta) {
      const detail = document.createElement("span");
      detail.className = "todo-people-meta";
      detail.textContent = meta;
      copy.appendChild(detail);
    }
    row.append(box, copy);
    list.appendChild(row);
  });
}

function paintPeopleChips(root) {
  const chips = root && root.querySelector("#todoCreatePeopleChips");
  if (!chips) return;
  const selected = selectedEmails(root);
  clearNode(chips);
  chips.hidden = !selected.length;
  selected.forEach((email) => {
    const person = personByEmail(root, email);
    const chip = document.createElement("span");
    chip.className = "todo-people-chip";
    chip.setAttribute("data-email", email);
    const label = document.createElement("span");
    label.textContent = personPickerName(person) || email;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "todo-people-chip-remove";
    remove.setAttribute("data-email", email);
    remove.setAttribute("aria-label", "Remove " + (personPickerName(person) || email));
    remove.textContent = "×";
    chip.append(label, remove);
    chips.appendChild(chip);
  });
}

function paintPeopleTrigger(root) {
  const text = root && root.querySelector("#todoCreatePeopleTriggerText");
  if (text) text.textContent = todoCreatePeopleSummary(selectedEmails(root), root._todoPeople);
  const clear = root && root.querySelector("#todoCreatePeopleClear");
  if (clear) clear.hidden = !selectedEmails(root).length;
}

function syncPeopleChecks(root) {
  if (!root) return;
  const selected = new Set(selectedEmails(root).map((email) => email.toLowerCase()));
  Array.from(root.querySelectorAll("#todoCreatePeopleList input")).forEach((box) => {
    const email = String(box.getAttribute("data-email") || "").toLowerCase();
    const on = selected.has(email);
    box.checked = on;
    const row = box.closest ? box.closest(".todo-people-option") : box.parentElement;
    if (row && row.classList) row.classList.toggle("is-checked", on);
  });
}

function paintPeoplePicker(root, people, selected) {
  const picker = ensurePeoplePicker(root);
  if (!picker) return;
  picker._todoPeople = (people || []).slice();
  const allowed = new Set(picker._todoPeople.map((person) => String((person && person.email) || "").toLowerCase()));
  setSelectedEmails(picker, (selected || []).filter((email) => allowed.has(String(email || "").toLowerCase())));
  paintPeopleList(picker);
  paintPeopleChips(picker);
  paintPeopleTrigger(picker);
}

function peopleRoot(form) {
  return form && form.querySelector("#todoCreateAssign");
}

export function isTodoCreatePeoplePickerOpen(form) {
  const panel = form && form.querySelector("#todoCreatePeoplePanel");
  return !!(panel && !panel.hidden);
}

export function setTodoCreatePeoplePickerOpen(form, open) {
  const root = ensurePeoplePicker(peopleRoot(form));
  if (!root) return false;
  const panel = root.querySelector("#todoCreatePeoplePanel");
  const trigger = root.querySelector("#todoCreatePeopleTrigger");
  const search = root.querySelector("#todoCreatePeopleSearch");
  const next = !!open;
  if (panel) panel.hidden = !next;
  if (trigger) trigger.setAttribute("aria-expanded", next ? "true" : "false");
  if (root.classList) root.classList.toggle("is-open", next);
  if (next && search && search.focus) search.focus();
  return next;
}

export function openTodoCreatePeoplePicker(form) {
  return setTodoCreatePeoplePickerOpen(form, true);
}

export function closeTodoCreatePeoplePicker(form) {
  return setTodoCreatePeoplePickerOpen(form, false);
}

export function toggleTodoCreatePeoplePicker(form) {
  return setTodoCreatePeoplePickerOpen(form, !isTodoCreatePeoplePickerOpen(form));
}

export function searchTodoCreatePeople(form, query) {
  const root = ensurePeoplePicker(peopleRoot(form));
  if (!root) return [];
  root._todoQuery = String(query || "");
  const search = root.querySelector("#todoCreatePeopleSearch");
  if (search && search.value !== root._todoQuery) search.value = root._todoQuery;
  paintPeopleList(root);
  return filterTodoCreatePeople(root._todoPeople, root._todoQuery);
}

export function setTodoCreatePersonSelected(form, email, selected) {
  const root = ensurePeoplePicker(peopleRoot(form));
  if (!root) return selectedEmails(root);
  const value = String(email || "").trim();
  if (!value) return selectedEmails(root);
  const allowed = new Set((root._todoPeople || []).map((person) => String((person && person.email) || "").toLowerCase()));
  if (!allowed.has(value.toLowerCase())) return selectedEmails(root);
  const current = selectedEmails(root);
  const key = value.toLowerCase();
  const has = current.some((item) => item.toLowerCase() === key);
  let next = current;
  if (selected && !has) next = current.concat([value]);
  if (!selected && has) next = current.filter((item) => item.toLowerCase() !== key);
  setSelectedEmails(root, next);
  syncPeopleChecks(root);
  paintPeopleChips(root);
  paintPeopleTrigger(root);
  refreshTodoCreateModes(form);
  return selectedEmails(root);
}

export function toggleTodoCreatePerson(form, email) {
  const current = selectedTodoCreateAssignees(form);
  const on = current.some((item) => item.toLowerCase() === String(email || "").toLowerCase());
  return setTodoCreatePersonSelected(form, email, !on);
}

export function removeTodoCreatePerson(form, email) {
  return setTodoCreatePersonSelected(form, email, false);
}

export function clearTodoCreatePeople(form) {
  const root = ensurePeoplePicker(peopleRoot(form));
  if (!root) return [];
  setSelectedEmails(root, []);
  syncPeopleChecks(root);
  paintPeopleChips(root);
  paintPeopleTrigger(root);
  refreshTodoCreateModes(form);
  return [];
}

function nodeContains(root, node) {
  if (!root || !node) return false;
  if (typeof root.contains === "function") return root.contains(node);
  let current = node;
  while (current) {
    if (current === root) return true;
    current = current.parentElement;
  }
  return false;
}

function eventInside(root, event) {
  if (!root || !event) return false;
  if (typeof event.composedPath === "function") {
    const path = event.composedPath() || [];
    if (path.indexOf(root) !== -1) return true;
  }
  return nodeContains(root, event.target);
}

export function handleTodoCreatePeopleEvent(form, event) {
  if (!form || !event) return false;
  const root = peopleRoot(form);
  if (!root) return false;
  ensurePeoplePicker(root);
  const target = event.target;
  if (event.type === "keydown" && event.key === "Escape" && isTodoCreatePeoplePickerOpen(form)) {
    closeTodoCreatePeoplePicker(form);
    if (event.preventDefault) event.preventDefault();
    if (event.stopPropagation) event.stopPropagation();
    return true;
  }
  if (event.type === "input" && target && target.id === "todoCreatePeopleSearch") {
    searchTodoCreatePeople(form, target.value);
    return true;
  }
  if (event.type === "change" && target && target.getAttribute && target.getAttribute("data-email") && target.type === "checkbox") {
    setTodoCreatePersonSelected(form, target.getAttribute("data-email"), !!target.checked);
    return true;
  }
  if (event.type !== "click") return false;
  if (eventInside(root, event) && event.stopPropagation) event.stopPropagation();
  if (target && target.closest) {
    const trigger = target.closest("#todoCreatePeopleTrigger") || (target.id === "todoCreatePeopleTrigger" ? target : null);
    if (trigger && nodeContains(root, trigger)) {
      toggleTodoCreatePeoplePicker(form);
      return true;
    }
    const remove = target.closest(".todo-people-chip-remove");
    if (remove && nodeContains(root, remove)) {
      removeTodoCreatePerson(form, remove.getAttribute("data-email"));
      return true;
    }
    const clear = target.closest("#todoCreatePeopleClear") || (target.id === "todoCreatePeopleClear" ? target : null);
    if (clear && nodeContains(root, clear)) {
      clearTodoCreatePeople(form);
      return true;
    }
    const option = target.closest(".todo-people-option");
    if (option && nodeContains(root, option) && String(target.tagName || "").toUpperCase() !== "INPUT") {
      if (event.preventDefault) event.preventDefault();
      toggleTodoCreatePerson(form, option.getAttribute("data-email"));
      return true;
    }
  }
  if (isTodoCreatePeoplePickerOpen(form) && !eventInside(root, event)) {
    closeTodoCreatePeoplePicker(form);
    return true;
  }
  return false;
}

export function bindTodoCreatePeoplePicker(form) {
  const root = ensurePeoplePicker(peopleRoot(form));
  if (!root || root._todoPeopleBound) return root;
  root._todoPeopleBound = true;
  root.addEventListener("click", (event) => {
    handleTodoCreatePeopleEvent(form, event);
  });
  root.addEventListener("input", (event) => {
    handleTodoCreatePeopleEvent(form, event);
  });
  root.addEventListener("change", (event) => {
    handleTodoCreatePeopleEvent(form, event);
  });
  const search = root.querySelector("#todoCreatePeopleSearch");
  if (search) {
    search.addEventListener("input", (event) => {
      handleTodoCreatePeopleEvent(form, event);
    });
  }
  const list = root.querySelector("#todoCreatePeopleList");
  if (list) {
    list.addEventListener("change", (event) => {
      handleTodoCreatePeopleEvent(form, event);
    });
  }
  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("click", (event) => {
      if (!isTodoCreatePeoplePickerOpen(form)) return;
      if (eventInside(root, event)) return;
      closeTodoCreatePeoplePicker(form);
    });
    document.addEventListener("keydown", (event) => {
      handleTodoCreatePeopleEvent(form, event);
    });
  }
  return root;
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
  const root = peopleRoot(form);
  if (root && root._todoSelected) return selectedEmails(root);
  return selectedChipValues(root, "email");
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
  const picker = ensurePeoplePicker(assign);
  if (picker) {
    picker._todoQuery = "";
    const search = picker.querySelector("#todoCreatePeopleSearch");
    if (search) search.value = "";
    closeTodoCreatePeoplePicker(form);
  }
  paintPeoplePicker(assign, people, []);
  refreshTodoCreateModes(form);
  return selectedStores[0] || "";
}

export function refreshTodoCreateAssignees(form, spec) {
  const info = spec || {};
  const selectedStores = selectedTodoCreateStores(form);
  const previous = selectedTodoCreateAssignees(form);
  const people = peopleForSelectedStores(info.assigneesByStore, selectedStores);
  paintPeoplePicker(form.querySelector("#todoCreateAssign"), people, previous);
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
