// Standalone to-do creation on the To-Dos page. Assignees are people at the
// chosen store whose rank is the creator's rank or lower.

import { defaultDueDate } from "./audit-ui.js";
import {
  hasCapability,
  hasCapabilityAtStore,
  isAdmin,
  rankAtStore,
  roleLabel,
  roleRank,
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

export function personRankAtStore(person, store) {
  if (!person) return 0;
  if (person.admin === true || String(person.role || "").toLowerCase() === "admin") return roleRank("admin");
  const code = String(store || "").toUpperCase();
  if (person.roleAtStore) return roleRank(person.roleAtStore);
  if (person.storeRoles && person.storeRoles[code]) return roleRank(person.storeRoles[code]);
  return roleRank(person.role);
}

export function canAssignTodoTo(caller, person, store) {
  const callerRank = rankAtStore(caller, store);
  const targetRank = personRankAtStore(person, store);
  return callerRank > 0 && targetRank > 0 && targetRank <= callerRank;
}

export function filterTodoAssignees(caller, people, store) {
  return (people || []).filter((person) => canAssignTodoTo(caller, person, store));
}

export function assigneeOptionLabel(person) {
  const name = String((person && person.name) || (person && person.email) || "").trim();
  const email = String((person && person.email) || "").trim();
  const role = roleLabel(person && (person.roleAtStore || person.role)) || "";
  const who = name && email && name !== email ? name + " (" + email + ")" : (name || email);
  return role ? who + " · " + role : who;
}

function clearNode(node) {
  if (!node) return;
  while (node.firstChild) node.removeChild(node.firstChild);
}

function selectOptions(select) {
  if (!select) return [];
  if (select.options) return Array.from(select.options);
  return Array.from(select.querySelectorAll("option"));
}

export function fillAssigneeSelect(select, people, previous) {
  if (!select) return;
  const keep = String(previous || "");
  clearNode(select);
  const blank = document.createElement("option");
  blank.value = "";
  blank.textContent = "Leave unassigned";
  select.appendChild(blank);
  (people || []).forEach((person) => {
    const option = document.createElement("option");
    option.value = String(person.email || "");
    option.textContent = assigneeOptionLabel(person);
    select.appendChild(option);
  });
  if (keep && selectOptions(select).some((option) => option.value === keep)) {
    select.value = keep;
  } else {
    select.value = "";
  }
}

export function paintTodoCreateForm(form, spec) {
  const info = spec || {};
  const stores = info.stores || [];
  const storeSelect = form.querySelector("#todoCreateStore");
  const storeStatic = form.querySelector("#todoCreateStoreStatic");
  const storeWrap = form.querySelector("#todoCreateStoreWrap");
  const assign = form.querySelector("#todoCreateAssign");
  const due = form.querySelector("#todoCreateDue");
  const title = form.querySelector("#todoCreateTitleInput");
  const details = form.querySelector("#todoCreateDetails");
  if (title) title.value = "";
  if (details) details.value = "";
  if (due) due.value = info.dueDate || defaultDueDate();
  if (storeSelect) {
    clearNode(storeSelect);
    stores.forEach((store) => {
      const option = document.createElement("option");
      option.value = store.code;
      option.textContent = store.label ? store.code + " — " + store.label : store.code;
      storeSelect.appendChild(option);
    });
  }
  const only = stores.length === 1 ? stores[0] : null;
  if (storeSelect) storeSelect.hidden = !!only;
  if (storeStatic) {
    storeStatic.hidden = !only;
    storeStatic.textContent = only ? (only.label ? only.code + " — " + only.label : only.code) : "";
  }
  if (storeWrap) storeWrap.hidden = !stores.length;
  const selected = only ? only.code : (storeSelect && storeSelect.value) || (stores[0] && stores[0].code) || "";
  if (storeSelect && selected) storeSelect.value = selected;
  const people = filterTodoAssignees(info.user, (info.assigneesByStore && info.assigneesByStore[selected]) || [], selected);
  fillAssigneeSelect(assign, people, "");
  return selected;
}

export function selectedTodoCreateStore(form) {
  const storeSelect = form && form.querySelector("#todoCreateStore");
  const storeStatic = form && form.querySelector("#todoCreateStoreStatic");
  if (storeSelect && !storeSelect.hidden && storeSelect.value) return storeSelect.value;
  if (storeStatic && storeStatic.textContent) return String(storeStatic.textContent).split(" — ")[0];
  return (storeSelect && storeSelect.value) || "";
}

export function readTodoCreateForm(form) {
  return {
    store: selectedTodoCreateStore(form),
    title: String((form.querySelector("#todoCreateTitleInput") || {}).value || "").trim(),
    details: String((form.querySelector("#todoCreateDetails") || {}).value || "").trim(),
    assignedTo: String((form.querySelector("#todoCreateAssign") || {}).value || ""),
    dueDate: String((form.querySelector("#todoCreateDue") || {}).value || ""),
  };
}
