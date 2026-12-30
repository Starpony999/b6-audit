import { defaultTodoDueTime } from "./dates.js";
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

export function canSeePastDuePage(user) {
  return hasCapability(user, "pastdue");
}

export function canSeeTodosPage(user) {
  return hasCapability(user, "todos");
}

export function reportsHeaderState(user) {
  return {
    showBackToTodos: canSeeTodosPage(user),
  };
}

export function paintReportsHeader(user, doc) {
  const root = doc || (typeof document !== "undefined" ? document : null);
  if (!root) return reportsHeaderState(user);
  const back = root.getElementById("reportsBackToTodos");
  const header = reportsHeaderState(user);
  if (back) back.hidden = !header.showBackToTodos;
  return header;
}

export function myTodosHeaderState(user) {
  const showAdd = canCreateStandaloneTodo(user);
  const showPastDue = canSeePastDuePage(user);
  return {
    showAdd,
    showPastDue,
    showActions: showAdd || showPastDue,
  };
}

export function paintMyTodosHeader(user, doc) {
  const root = doc || (typeof document !== "undefined" ? document : null);
  if (!root) return myTodosHeaderState(user);
  const actions = root.getElementById("myTodosActions");
  const add = root.getElementById("addTodoBtn");
  const pastDue = root.getElementById("myTodosPastDue");
  const header = myTodosHeaderState(user);
  if (add) add.hidden = !header.showAdd;
  if (pastDue) pastDue.hidden = !header.showPastDue;
  if (actions) actions.hidden = !header.showActions;
  return header;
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

function selectedChipValues(root, attr) {
  if (!root) return [];
  return Array.from(root.querySelectorAll("[data-" + attr + "]"))
    .filter((node) => node.getAttribute("aria-pressed") === "true")
    .map((node) => node.getAttribute("data-" + attr))
    .filter(Boolean);
}

function storeCode(store) {
  return String((store && store.code) || store || "").trim().toUpperCase();
}

function storeName(store) {
  const code = storeCode(store);
  const label = String((store && store.label) || "").trim();
  return label || code;
}

function storeChipLabel(store) {
  const code = storeCode(store);
  const label = String((store && store.label) || "").trim();
  return label ? code + " — " + label : code;
}

export function todoCreateStoreSummary(selected, stores) {
  const codes = (selected || []).map((code) => storeCode(code)).filter(Boolean);
  if (!codes.length) return "Select stores…";
  if (codes.length === 1) {
    const needle = codes[0];
    const store = (stores || []).find((item) => storeCode(item) === needle);
    return storeName(store || needle);
  }
  return codes.length + " stores selected";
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
  if (root.querySelector(".todo-people-trigger")) return root;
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
  search.className = "todo-people-search";
  if (root.id === "todoCreateAssign") search.id = "todoCreatePeopleSearch";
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
  const list = root && root.querySelector(".todo-people-list");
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
  const chips = root && root.querySelector(".todo-people-chips");
  if (!chips) return;
  const selected = selectedEmails(root);
  clearNode(chips);
  chips.hidden = !selected.length;
  // On an existing to-do, one assignee needs no extra chip row.
  if (root.classList && root.classList.contains("todo-assignee-picker")) chips.hidden = selected.length <= 1;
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
  const text = root && root.querySelector(".todo-people-trigger-text");
  if (text) text.textContent = todoCreatePeopleSummary(selectedEmails(root), root._todoPeople);
  const clear = root && root.querySelector(".todo-people-clear");
  if (clear) clear.hidden = !selectedEmails(root).length;
}

function syncPeopleChecks(root) {
  if (!root) return;
  const selected = new Set(selectedEmails(root).map((email) => email.toLowerCase()));
  Array.from(root.querySelectorAll(".todo-people-list input")).forEach((box) => {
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
  if (form && form.classList && form.classList.contains("todo-assignee-picker") && !form.querySelector("#todoCreateAssign")) return form;
  return form && (form.querySelector("#todoCreateAssign") || form.querySelector(".todo-assignee-picker"));
}

export function isTodoCreatePeoplePickerOpen(form) {
  const panel = form && form.querySelector(".todo-people-panel");
  return !!(panel && !panel.hidden);
}

export function setTodoCreatePeoplePickerOpen(form, open) {
  const root = ensurePeoplePicker(peopleRoot(form));
  if (!root) return false;
  const panel = root.querySelector(".todo-people-panel");
  const trigger = root.querySelector(".todo-people-trigger");
  const search = root.querySelector(".todo-people-search");
  const next = !!open;
  if (next) closeTodoCreateStorePicker(form);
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
  const search = root.querySelector(".todo-people-search");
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
  if (event.type === "input" && target && target.classList && target.classList.contains("todo-people-search")) {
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
    const trigger = target.closest(".todo-people-trigger") || (target.id === "todoCreatePeopleTrigger" ? target : null);
    if (trigger && nodeContains(root, trigger)) {
      toggleTodoCreatePeoplePicker(form);
      return true;
    }
    const remove = target.closest(".todo-people-chip-remove");
    if (remove && nodeContains(root, remove)) {
      removeTodoCreatePerson(form, remove.getAttribute("data-email"));
      return true;
    }
    const clear = target.closest(".todo-people-clear") || (target.id === "todoCreatePeopleClear" ? target : null);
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
  const search = root.querySelector(".todo-people-search");
  if (search) {
    search.addEventListener("input", (event) => {
      handleTodoCreatePeopleEvent(form, event);
    });
  }
  const list = root.querySelector(".todo-people-list");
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

function storeRoot(form) {
  return form && form.querySelector("#todoCreateStore");
}

function storePickerState(root) {
  if (!root) return null;
  if (!root._todoStores) {
    root._todoStores = [];
    root._todoSelectedStores = [];
  }
  return root;
}

function selectedStoreCodes(root) {
  const state = storePickerState(root);
  return state ? state._todoSelectedStores.slice() : [];
}

function setSelectedStoreCodes(root, codes) {
  const state = storePickerState(root);
  if (!state) return;
  const allowed = (state._todoStores || []).map((store) => storeCode(store)).filter(Boolean);
  const keep = new Set((codes || []).map((code) => storeCode(code)).filter(Boolean));
  state._todoSelectedStores = allowed.filter((code) => keep.has(code));
}

function storeByCode(root, code) {
  const needle = storeCode(code);
  return ((root && root._todoStores) || []).find((store) => storeCode(store) === needle) || null;
}

function ensureStorePicker(root) {
  if (!root) return null;
  storePickerState(root);
  if (root.querySelector("#todoCreateStoreTrigger")) return root;
  clearNode(root);
  root.classList.remove("todo-create-chips");
  root.classList.add("todo-store-picker");

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.id = "todoCreateStoreTrigger";
  trigger.className = "todo-store-trigger";
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-controls", "todoCreateStorePanel");
  const triggerText = document.createElement("span");
  triggerText.id = "todoCreateStoreTriggerText";
  triggerText.className = "todo-store-trigger-text";
  triggerText.textContent = "Select stores…";
  const caret = document.createElement("span");
  caret.className = "todo-store-caret";
  caret.setAttribute("aria-hidden", "true");
  trigger.append(triggerText, caret);

  const chips = document.createElement("div");
  chips.id = "todoCreateStoreChips";
  chips.className = "todo-store-chips";
  chips.hidden = true;

  const panel = document.createElement("div");
  panel.id = "todoCreateStorePanel";
  panel.className = "todo-store-panel";
  panel.hidden = true;
  panel.setAttribute("role", "group");
  panel.setAttribute("aria-labelledby", "todoCreateStoreLabel");

  const head = document.createElement("div");
  head.className = "todo-store-panel-head";
  const clear = document.createElement("button");
  clear.type = "button";
  clear.id = "todoCreateStoreClear";
  clear.className = "todo-store-clear";
  clear.textContent = "Clear";
  clear.hidden = true;
  head.appendChild(clear);

  const list = document.createElement("div");
  list.id = "todoCreateStoreList";
  list.className = "todo-store-list";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-multiselectable", "true");

  panel.append(head, list);
  root.append(trigger, chips, panel);
  return root;
}

function paintStoreList(root) {
  const list = root && root.querySelector("#todoCreateStoreList");
  if (!list) return;
  const selected = new Set(selectedStoreCodes(root));
  clearNode(list);
  (root._todoStores || []).forEach((store) => {
    const code = storeCode(store);
    if (!code) return;
    const row = document.createElement("label");
    row.className = "todo-store-option" + (selected.has(code) ? " is-checked" : "");
    row.setAttribute("data-store", code);
    const box = document.createElement("input");
    box.type = "checkbox";
    box.setAttribute("type", "checkbox");
    box.setAttribute("data-store", code);
    box.checked = selected.has(code);
    const copy = document.createElement("span");
    copy.className = "todo-store-copy";
    const name = document.createElement("span");
    name.className = "todo-store-name";
    name.textContent = storeName(store);
    const detail = document.createElement("span");
    detail.className = "todo-store-meta";
    detail.textContent = code;
    copy.append(name, detail);
    row.append(box, copy);
    list.appendChild(row);
  });
}

function paintStoreChips(root) {
  const chips = root && root.querySelector("#todoCreateStoreChips");
  if (!chips) return;
  const selected = selectedStoreCodes(root);
  clearNode(chips);
  chips.hidden = !selected.length;
  selected.forEach((code) => {
    const store = storeByCode(root, code);
    const fullName = storeName(store || code);
    const chip = document.createElement("span");
    chip.className = "todo-store-chip";
    chip.setAttribute("data-store", code);
    chip.setAttribute("title", fullName);
    const label = document.createElement("span");
    label.textContent = code;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "todo-store-chip-remove";
    remove.setAttribute("data-store", code);
    remove.setAttribute("aria-label", "Remove " + fullName);
    remove.setAttribute("title", fullName);
    remove.textContent = "×";
    chip.append(label, remove);
    chips.appendChild(chip);
  });
}

function paintStoreTrigger(root) {
  const text = root && root.querySelector("#todoCreateStoreTriggerText");
  if (text) text.textContent = todoCreateStoreSummary(selectedStoreCodes(root), root._todoStores);
  const clear = root && root.querySelector("#todoCreateStoreClear");
  if (clear) clear.hidden = !selectedStoreCodes(root).length;
}

function syncStoreChecks(root) {
  if (!root) return;
  const selected = new Set(selectedStoreCodes(root));
  Array.from(root.querySelectorAll("#todoCreateStoreList input")).forEach((box) => {
    const code = storeCode(box.getAttribute("data-store"));
    const on = selected.has(code);
    box.checked = on;
    const row = box.closest ? box.closest(".todo-store-option") : box.parentElement;
    if (row && row.classList) row.classList.toggle("is-checked", on);
  });
}

function paintStorePicker(root, stores, selected) {
  const picker = ensureStorePicker(root);
  if (!picker) return;
  picker._todoStores = (stores || []).slice();
  setSelectedStoreCodes(picker, selected || []);
  paintStoreList(picker);
  paintStoreChips(picker);
  paintStoreTrigger(picker);
}

function afterStoreSelectionChange(form) {
  if (form && form._todoCreateSpec) refreshTodoCreateAssignees(form, form._todoCreateSpec);
  else refreshTodoCreateModes(form);
}

export function isTodoCreateStorePickerOpen(form) {
  const panel = form && form.querySelector("#todoCreateStorePanel");
  return !!(panel && !panel.hidden);
}

export function setTodoCreateStorePickerOpen(form, open) {
  const root = ensureStorePicker(storeRoot(form));
  if (!root) return false;
  const panel = root.querySelector("#todoCreateStorePanel");
  const trigger = root.querySelector("#todoCreateStoreTrigger");
  const next = !!open;
  if (next) closeTodoCreatePeoplePicker(form);
  if (panel) panel.hidden = !next;
  if (trigger) trigger.setAttribute("aria-expanded", next ? "true" : "false");
  if (root.classList) root.classList.toggle("is-open", next);
  return next;
}

export function openTodoCreateStorePicker(form) {
  return setTodoCreateStorePickerOpen(form, true);
}

export function closeTodoCreateStorePicker(form) {
  return setTodoCreateStorePickerOpen(form, false);
}

export function toggleTodoCreateStorePicker(form) {
  return setTodoCreateStorePickerOpen(form, !isTodoCreateStorePickerOpen(form));
}

export function setTodoCreateStoreSelected(form, code, selected) {
  const root = ensureStorePicker(storeRoot(form));
  if (!root) return selectedStoreCodes(root);
  const value = storeCode(code);
  if (!value) return selectedStoreCodes(root);
  const allowed = new Set((root._todoStores || []).map((store) => storeCode(store)));
  if (!allowed.has(value)) return selectedStoreCodes(root);
  const current = selectedStoreCodes(root);
  const has = current.indexOf(value) !== -1;
  let next = current;
  if (selected && !has) next = current.concat([value]);
  if (!selected && has) next = current.filter((item) => item !== value);
  setSelectedStoreCodes(root, next);
  syncStoreChecks(root);
  paintStoreChips(root);
  paintStoreTrigger(root);
  afterStoreSelectionChange(form);
  return selectedTodoCreateStores(form);
}

export function toggleTodoCreateStore(form, code) {
  const current = selectedTodoCreateStores(form);
  const on = current.indexOf(storeCode(code)) !== -1;
  return setTodoCreateStoreSelected(form, code, !on);
}

export function removeTodoCreateStore(form, code) {
  return setTodoCreateStoreSelected(form, code, false);
}

export function clearTodoCreateStores(form) {
  const root = ensureStorePicker(storeRoot(form));
  if (!root) return [];
  setSelectedStoreCodes(root, []);
  syncStoreChecks(root);
  paintStoreChips(root);
  paintStoreTrigger(root);
  afterStoreSelectionChange(form);
  return [];
}

export function handleTodoCreateStoreEvent(form, event) {
  if (!form || !event) return false;
  const root = storeRoot(form);
  if (!root || root.hidden) return false;
  ensureStorePicker(root);
  const target = event.target;
  if (event.type === "keydown" && event.key === "Escape" && isTodoCreateStorePickerOpen(form)) {
    closeTodoCreateStorePicker(form);
    if (event.preventDefault) event.preventDefault();
    if (event.stopPropagation) event.stopPropagation();
    return true;
  }
  if (event.type === "change" && target && target.getAttribute && target.getAttribute("data-store") && target.type === "checkbox") {
    setTodoCreateStoreSelected(form, target.getAttribute("data-store"), !!target.checked);
    return true;
  }
  if (event.type !== "click") return false;
  if (eventInside(root, event) && event.stopPropagation) event.stopPropagation();
  if (target && target.closest) {
    const trigger = target.closest("#todoCreateStoreTrigger") || (target.id === "todoCreateStoreTrigger" ? target : null);
    if (trigger && nodeContains(root, trigger)) {
      toggleTodoCreateStorePicker(form);
      return true;
    }
    const remove = target.closest(".todo-store-chip-remove");
    if (remove && nodeContains(root, remove)) {
      removeTodoCreateStore(form, remove.getAttribute("data-store"));
      return true;
    }
    const clear = target.closest("#todoCreateStoreClear") || (target.id === "todoCreateStoreClear" ? target : null);
    if (clear && nodeContains(root, clear)) {
      clearTodoCreateStores(form);
      return true;
    }
    const option = target.closest(".todo-store-option");
    if (option && nodeContains(root, option) && String(target.tagName || "").toUpperCase() !== "INPUT") {
      if (event.preventDefault) event.preventDefault();
      toggleTodoCreateStore(form, option.getAttribute("data-store"));
      return true;
    }
  }
  if (isTodoCreateStorePickerOpen(form) && !eventInside(root, event)) {
    closeTodoCreateStorePicker(form);
    return true;
  }
  return false;
}

export function bindTodoCreateStorePicker(form) {
  const root = ensureStorePicker(storeRoot(form));
  if (!root || root._todoStoresBound) return root;
  root._todoStoresBound = true;
  root.addEventListener("click", (event) => {
    handleTodoCreateStoreEvent(form, event);
  });
  root.addEventListener("change", (event) => {
    handleTodoCreateStoreEvent(form, event);
  });
  const list = root.querySelector("#todoCreateStoreList");
  if (list) {
    list.addEventListener("change", (event) => {
      handleTodoCreateStoreEvent(form, event);
    });
  }
  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("click", (event) => {
      if (!isTodoCreateStorePickerOpen(form)) return;
      if (eventInside(root, event)) return;
      closeTodoCreateStorePicker(form);
    });
    document.addEventListener("keydown", (event) => {
      handleTodoCreateStoreEvent(form, event);
    });
  }
  return root;
}

export function selectedTodoCreateStores(form) {
  const storeStatic = form && form.querySelector("#todoCreateStoreStatic");
  if (storeStatic && !storeStatic.hidden && storeStatic.textContent) {
    return [String(storeStatic.textContent).split(" — ")[0].trim().toUpperCase()].filter(Boolean);
  }
  const root = storeRoot(form);
  if (root && root._todoSelectedStores) return selectedStoreCodes(root);
  return [];
}

export function selectedTodoCreateStore(form) {
  return selectedTodoCreateStores(form)[0] || "";
}

export function selectedTodoCreateAssignees(form) {
  const root = peopleRoot(form);
  if (root && root._todoSelected) return selectedEmails(root);
  return selectedChipValues(root, "email");
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function ordinalDay(n) {
  const teen = n % 100;
  if (teen >= 11 && teen <= 13) return n + "th";
  const last = n % 10;
  if (last === 1) return n + "st";
  if (last === 2) return n + "nd";
  if (last === 3) return n + "rd";
  return n + "th";
}

function fillMonthDayOptions(select) {
  if (!select) return;
  const existing = select.options ? select.options.length : (select.querySelectorAll ? select.querySelectorAll("option").length : 0);
  if (existing) return;
  for (let day = 1; day <= 28; day++) {
    const option = document.createElement("option");
    option.value = String(day);
    option.textContent = ordinalDay(day);
    select.appendChild(option);
  }
  const last = document.createElement("option");
  last.value = "last";
  last.textContent = "Last day of the month";
  select.appendChild(last);
}

function fillTemplateOptions(select, templates, selected) {
  if (!select) return;
  while (select.firstChild) select.removeChild(select.firstChild);
  const blank = document.createElement("option");
  blank.value = "";
  blank.textContent = "Pick a checklist";
  select.appendChild(blank);
  (templates || []).forEach((item) => {
    const option = document.createElement("option");
    option.value = String(item.templateId || "");
    option.textContent = String(item.name || item.templateId || "");
    if (selected && String(selected) === option.value) option.selected = true;
    select.appendChild(option);
  });
}

export function todoCreateUsesSchedule(fields) {
  const info = fields || {};
  const kind = String(info.kind || "task");
  const frequency = String(info.frequency || "once");
  return kind === "audit" || (frequency && frequency !== "once");
}

export function refreshTodoCreateRepeat(form) {
  if (!form) return;
  fillMonthDayOptions(form.querySelector("#todoCreateMonthDay"));
  const kind = String((form.querySelector("#todoCreateKind") || {}).value || "task");
  const frequency = String((form.querySelector("#todoCreateFrequency") || {}).value || "once");
  const audit = kind === "audit";
  const repeating = frequency !== "once" || audit;
  const templateWrap = form.querySelector("#todoCreateTemplateWrap");
  const weekdayWrap = form.querySelector("#todoCreateWeekdayWrap");
  const monthWrap = form.querySelector("#todoCreateMonthDayWrap");
  const startWrap = form.querySelector("#todoCreateStartWrap");
  const dueInWrap = form.querySelector("#todoCreateDueInWrap");
  const due = form.querySelector("#todoCreateDue");
  const dueWrap = due && due.closest ? due.closest("p") : (due && due.parentElement);
  const title = form.querySelector("#todoCreateTitleInput");
  if (templateWrap) templateWrap.hidden = !audit;
  if (weekdayWrap) weekdayWrap.hidden = frequency !== "weekly";
  if (monthWrap) monthWrap.hidden = frequency !== "monthly";
  if (startWrap) startWrap.hidden = !repeating;
  if (dueInWrap) dueInWrap.hidden = !repeating;
  if (dueWrap && dueWrap !== form) dueWrap.hidden = repeating;
  if (title) {
    title.required = !audit;
    title.placeholder = audit ? "Optional. Uses the checklist name if blank." : "";
  }
}

export function bindTodoCreateRepeat(form) {
  if (!form || form._todoRepeatBound) return form;
  form._todoRepeatBound = true;
  ["todoCreateKind", "todoCreateFrequency"].forEach((id) => {
    const node = form.querySelector("#" + id);
    if (node) node.addEventListener("change", () => refreshTodoCreateRepeat(form));
  });
  refreshTodoCreateRepeat(form);
  return form;
}

export function schedulePayloadFromTodoCreate(fields, editing) {
  const info = fields || {};
  return {
    scheduleId: editing && editing.scheduleId ? editing.scheduleId : "",
    kind: info.kind === "audit" ? "audit" : "task",
    frequency: info.frequency || "once",
    weekday: info.weekday || "",
    monthDay: info.monthDay || "",
    title: info.title || "",
    details: info.details || "",
    templateId: info.templateId || "",
    stores: info.stores || [],
    assigneeEmail: (info.assignees || []).join(","),
    assignees: info.assignees || [],
    dueInDays: Number(info.dueInDays || 0),
    startDate: info.startDate || "",
    due_date_locked: !!info.due_date_locked,
    peopleMode: info.peopleMode || "anyone",
    active: editing ? editing.active !== false : true,
  };
}

export function captureTodoCreateDraft(form) {
  if (!form) return null;
  const active = typeof document !== "undefined" ? document.activeElement : null;
  const focused = !!(active && form.contains && form.contains(active));
  return {
    title: String((form.querySelector("#todoCreateTitleInput") || {}).value || ""),
    details: String((form.querySelector("#todoCreateDetails") || {}).value || ""),
    due: String((form.querySelector("#todoCreateDue") || {}).value || ""),
    dueTime: String((form.querySelector("#todoCreateDueTime") || {}).value || ""),
    dueLocked: !!(form.querySelector("#todoCreateDueLocked") || {}).checked,
    kind: String((form.querySelector("#todoCreateKind") || {}).value || "task"),
    frequency: String((form.querySelector("#todoCreateFrequency") || {}).value || "once"),
    weekday: String((form.querySelector("#todoCreateWeekday") || {}).value || ""),
    monthDay: String((form.querySelector("#todoCreateMonthDay") || {}).value || ""),
    start: String((form.querySelector("#todoCreateStart") || {}).value || ""),
    dueIn: String((form.querySelector("#todoCreateDueInDays") || {}).value || ""),
    templateId: String((form.querySelector("#todoCreateTemplate") || {}).value || ""),
    stores: selectedTodoCreateStores(form),
    assignees: selectedTodoCreateAssignees(form),
    focusId: focused && active.id ? active.id : "",
    selectionStart: focused && typeof active.selectionStart === "number" ? active.selectionStart : null,
    selectionEnd: focused && typeof active.selectionEnd === "number" ? active.selectionEnd : null,
  };
}

export function restoreTodoCreateDraft(form, draft) {
  if (!form || !draft) return;
  const title = form.querySelector("#todoCreateTitleInput");
  const details = form.querySelector("#todoCreateDetails");
  const due = form.querySelector("#todoCreateDue");
  const dueTime = form.querySelector("#todoCreateDueTime");
  const dueLocked = form.querySelector("#todoCreateDueLocked");
  const kind = form.querySelector("#todoCreateKind");
  const frequency = form.querySelector("#todoCreateFrequency");
  const weekday = form.querySelector("#todoCreateWeekday");
  const monthDay = form.querySelector("#todoCreateMonthDay");
  const start = form.querySelector("#todoCreateStart");
  const dueIn = form.querySelector("#todoCreateDueInDays");
  const template = form.querySelector("#todoCreateTemplate");
  if (title && draft.title) title.value = draft.title;
  if (details && draft.details) details.value = draft.details;
  if (due && draft.due) due.value = draft.due;
  if (dueTime && draft.dueTime) dueTime.value = draft.dueTime;
  if (dueLocked) dueLocked.checked = !!draft.dueLocked;
  if (kind && draft.kind) kind.value = draft.kind;
  if (frequency && draft.frequency) frequency.value = draft.frequency;
  if (weekday && draft.weekday) weekday.value = draft.weekday;
  if (monthDay && draft.monthDay) monthDay.value = draft.monthDay;
  if (start && draft.start) start.value = draft.start;
  if (dueIn && draft.dueIn !== "") dueIn.value = draft.dueIn;
  if (template && draft.templateId) template.value = draft.templateId;
  refreshTodoCreateRepeat(form);
  if (draft.focusId) {
    const focus = form.querySelector("#" + draft.focusId);
    if (focus && focus.focus) {
      focus.focus();
      if (draft.selectionStart != null && typeof focus.setSelectionRange === "function") {
        try { focus.setSelectionRange(draft.selectionStart, draft.selectionEnd); } catch (err) {}
      }
    }
  }
}

export function resetTodoCreateForm(form, spec) {
  if (!form) return;
  const info = spec || {};
  const title = form.querySelector("#todoCreateTitleInput");
  const details = form.querySelector("#todoCreateDetails");
  const due = form.querySelector("#todoCreateDue");
  const dueLocked = form.querySelector("#todoCreateDueLocked");
  const kind = form.querySelector("#todoCreateKind");
  const frequency = form.querySelector("#todoCreateFrequency");
  const weekday = form.querySelector("#todoCreateWeekday");
  const monthDay = form.querySelector("#todoCreateMonthDay");
  const start = form.querySelector("#todoCreateStart");
  const dueIn = form.querySelector("#todoCreateDueInDays");
  const template = form.querySelector("#todoCreateTemplate");
  if (title) title.value = "";
  if (details) details.value = "";
  if (due) due.value = info.dueDate || defaultDueDate();
  const resetDueTime = form.querySelector("#todoCreateDueTime");
  if (resetDueTime) resetDueTime.value = info.dueTime || defaultTodoDueTime();
  if (dueLocked) dueLocked.checked = false;
  if (kind) kind.value = "task";
  if (frequency) frequency.value = "once";
  if (weekday) weekday.value = "1";
  fillMonthDayOptions(monthDay);
  if (monthDay) monthDay.value = "1";
  if (start) start.value = "";
  if (dueIn) dueIn.value = "0";
  if (template) template.value = "";
  Array.from(form.querySelectorAll("input")).forEach((input) => {
    if (input.name === "todoCreateStoreMode") input.checked = input.value === "each";
    if (input.name === "todoCreatePeopleMode") input.checked = input.value === "anyone";
  });
  closeTodoCreateStorePicker(form);
  closeTodoCreatePeoplePicker(form);
  clearTodoCreateStores(form);
  clearTodoCreatePeople(form);
  refreshTodoCreateRepeat(form);
}

export function paintTodoCreateForm(form, spec) {
  const info = spec || {};
  const preserve = !!info.preserve;
  const draft = preserve ? captureTodoCreateDraft(form) : null;
  const stores = info.stores || [];
  const storeRoot = form.querySelector("#todoCreateStore");
  const storeStatic = form.querySelector("#todoCreateStoreStatic");
  const storeWrap = form.querySelector("#todoCreateStoreWrap");
  const assign = form.querySelector("#todoCreateAssign");
  const due = form.querySelector("#todoCreateDue");
  const dueLocked = form.querySelector("#todoCreateDueLocked");
  const title = form.querySelector("#todoCreateTitleInput");
  const details = form.querySelector("#todoCreateDetails");
  const kind = form.querySelector("#todoCreateKind");
  const frequency = form.querySelector("#todoCreateFrequency");
  const weekday = form.querySelector("#todoCreateWeekday");
  const monthDay = form.querySelector("#todoCreateMonthDay");
  const start = form.querySelector("#todoCreateStart");
  const dueIn = form.querySelector("#todoCreateDueInDays");
  if (!preserve) {
    if (title) title.value = "";
    if (details) details.value = "";
    if (due) due.value = info.dueDate || defaultDueDate();
    const initDueTime = form.querySelector("#todoCreateDueTime");
    if (initDueTime) initDueTime.value = info.dueTime || defaultTodoDueTime();
    if (dueLocked) dueLocked.checked = false;
    if (kind) kind.value = "task";
    if (frequency) frequency.value = "once";
    if (weekday) weekday.value = "1";
    fillMonthDayOptions(monthDay);
    if (monthDay) monthDay.value = "1";
    if (start) start.value = "";
    if (dueIn) dueIn.value = "0";
  } else {
    fillMonthDayOptions(monthDay);
    if (due && !due.value) due.value = info.dueDate || defaultDueDate();
    const keepDueTime = form.querySelector("#todoCreateDueTime");
    if (keepDueTime && !keepDueTime.value) keepDueTime.value = info.dueTime || defaultTodoDueTime();
  }
  fillTemplateOptions(form.querySelector("#todoCreateTemplate"), info.templates || [], preserve && draft ? draft.templateId : "");
  if (form) form._todoCreateSpec = info;
  if (form) form._todoCreateEditing = info.editing || null;
  const only = stores.length === 1 ? stores[0] : null;
  const storePicker = ensureStorePicker(storeRoot);
  if (storeRoot) storeRoot.hidden = !!only;
  const keptStores = preserve && draft && draft.stores && draft.stores.length
    ? draft.stores
    : (only ? [] : (stores[0] ? [storeCode(stores[0])] : []));
  if (storePicker) {
    closeTodoCreateStorePicker(form);
    paintStorePicker(storePicker, only ? [] : stores, only ? [] : keptStores);
  }
  if (storeStatic) {
    storeStatic.hidden = !only;
    storeStatic.textContent = only ? storeChipLabel(only) : "";
  }
  if (storeWrap) storeWrap.hidden = !stores.length;
  const selectedStores = only ? [storeCode(only)] : selectedTodoCreateStores(form);
  const people = peopleForSelectedStores(info.assigneesByStore, selectedStores);
  const picker = ensurePeoplePicker(assign);
  if (picker) {
    picker._todoQuery = "";
    const search = picker.querySelector(".todo-people-search");
    if (search) search.value = "";
    closeTodoCreatePeoplePicker(form);
  }
  paintPeoplePicker(assign, people, preserve && draft ? draft.assignees : []);
  refreshTodoCreateModes(form);
  refreshTodoCreateRepeat(form);
  if (preserve && draft) restoreTodoCreateDraft(form, draft);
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

export function readTodoCreateForm(form) {
  const stores = selectedTodoCreateStores(form);
  const assignees = selectedTodoCreateAssignees(form);
  const frequency = String((form.querySelector("#todoCreateFrequency") || {}).value || "once");
  const kind = String((form.querySelector("#todoCreateKind") || {}).value || "task");
  return {
    store: stores[0] || "",
    stores,
    title: String((form.querySelector("#todoCreateTitleInput") || {}).value || "").trim(),
    details: String((form.querySelector("#todoCreateDetails") || {}).value || "").trim(),
    assignedTo: assignees[0] || "",
    assignees,
    dueDate: String((form.querySelector("#todoCreateDue") || {}).value || ""),
    ...(form.querySelector("#todoCreateDueTime") ? { dueTime: String(form.querySelector("#todoCreateDueTime").value || "") || defaultTodoDueTime() } : {}),
    due_date_locked: !!(form.querySelector("#todoCreateDueLocked") || {}).checked,
    peopleMode: assignees.length >= 2 ? modeValue(form, "todoCreatePeopleMode", "anyone") : "anyone",
    storeMode: stores.length >= 2 ? modeValue(form, "todoCreateStoreMode", "each") : "any",
    kind: kind === "audit" ? "audit" : "task",
    frequency: frequency || "once",
    weekday: String((form.querySelector("#todoCreateWeekday") || {}).value || ""),
    monthDay: String((form.querySelector("#todoCreateMonthDay") || {}).value || ""),
    startDate: String((form.querySelector("#todoCreateStart") || {}).value || ""),
    dueInDays: Number((form.querySelector("#todoCreateDueInDays") || {}).value || 0),
    templateId: String((form.querySelector("#todoCreateTemplate") || {}).value || ""),
    createsSchedule: todoCreateUsesSchedule({ kind, frequency }),
  };
}

// The same people dropdown as the new to-do form, for an existing to-do.
// root is an empty element. No ids are used, so several can be on one page.
export function mountTodoAssigneePicker(root, options) {
  const opts = options || {};
  if (!root) return null;
  root.classList.add("todo-assignee-picker");
  const picker = ensurePeoplePicker(root);
  paintPeoplePicker(picker, opts.people || [], opts.selected || []);
  if (!picker._todoPeopleBound) {
    picker._todoPeopleBound = true;
    const handle = (event) => {
      const before = selectedEmails(picker).join(",").toLowerCase();
      handleTodoCreatePeopleEvent(picker, event);
      if (event.type === "change" || event.type === "click") {
        const after = selectedEmails(picker).join(",").toLowerCase();
        if (before !== after && opts.onChange) opts.onChange(selectedEmails(picker));
      }
    };
    picker.addEventListener("click", handle);
    picker.addEventListener("input", (event) => handleTodoCreatePeopleEvent(picker, event));
    picker.addEventListener("change", handle);
    if (typeof document !== "undefined" && document.addEventListener) {
      document.addEventListener("click", (event) => {
        if (picker.isConnected === false) return;
        const panel = picker.querySelector(".todo-people-panel");
        if (!panel || panel.hidden) return;
        if (eventInside(picker, event)) return;
        setTodoCreatePeoplePickerOpen(picker, false);
        if (opts.onClose) opts.onClose(selectedEmails(picker));
      });
    }
  }
  return {
    root: picker,
    selected() { return selectedEmails(picker); },
    setPeople(people, selected) { paintPeoplePicker(picker, people || [], selected || []); },
    open() { return setTodoCreatePeoplePickerOpen(picker, true); },
    close() { return setTodoCreatePeoplePickerOpen(picker, false); },
  };
}
