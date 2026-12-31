// Admin-only preview. The signed-in admin keeps their own session token.
// The script re-checks that token and then answers as the chosen person
// or level, using the same permission checks as a real sign-in.
// The choice lives in sessionStorage, so a refresh keeps it and closing
// the tab or signing out drops it.

import { isAdmin, roleLabel, storeRoleParts, storeRoleSummary } from "./roles.js";

export const VIEW_AS_KEY = "b6audit.viewAs";

export const VIEW_AS_BLOCKED_MESSAGE = "You're looking at the app as someone else, so this can't be saved. Tap Exit to go back to your own account.";

let blockedHandler = null;

export function setViewAsBlockedHandler(fn) {
  blockedHandler = typeof fn === "function" ? fn : null;
}

export function noteViewAsBlocked() {
  if (blockedHandler) blockedHandler(VIEW_AS_BLOCKED_MESSAGE);
}

// Reads the preview is allowed to make. Keep this list identical to
// viewAsReadActions_ in apps-script/Code.gs. tests/view-as.test.js fails
// if the two lists drift. Anything not listed is refused while previewing.
export const VIEW_AS_READ_ACTIONS = [
  "me",
  "getHome",
  "listViewAsTargets",
  "listTemplatesForStore",
  "listPausedAudits",
  "listMyTodos",
  "listEligibleAssignees",
  "listTodoCreateForm",
  "signMediaRead",
  "getBuilderHome",
  "listBuilderQuestions",
  "getPastDueReport",
  "listReportViews",
  "listUsers",
  "listCertHome",
  "getCertSession",
  "listCertBuilder",
  "listSchedules",
  "listIssues",
  "listEquipment",
  "getEquipment",
  "listLogsToday",
  "getLogForm",
  "openLog",
  "listLogReport",
  "listLogTemplates",
  "getSalesDashboard",
  "getGuestComments",
  "getHomeLayoutConfig",
  "getInventoryHome",
  "getMyShifts",
  "getStoreSchedule",
  "getInventorySession",
  "listInventoryHistory",
  "getZiggisInventory",
  "getZiggisSession",
  "getZiggisOrderJob",
  "getQuizData",
  "getDailyRecap",
  "getDailyRecapStatus",
  "getDailyRecapDue",
  "getSnapshotForm",
  "getSnapshotResults",
  "getFaqData",
  "listNews",
  "getNewsSettings",
  "getRequestAssignmentSettings",
  "getHandbookStatus",
  "getHandbookSettings",
  "getHandbookFile",
  "batch",
];

const OPEN_ACTIONS = { login: true, logout: true, bootstrapAdmin: true, ping: true, listHomeTips: true };

export function isViewAsRead(action) {
  return VIEW_AS_READ_ACTIONS.indexOf(String(action || "")) !== -1;
}

export function viewAsBlocks(action) {
  const name = String(action || "");
  if (OPEN_ACTIONS[name]) return false;
  return !isViewAsRead(name);
}

export function shouldAttachViewAs(action) {
  return !OPEN_ACTIONS[String(action || "")];
}

// A preview never walks the viewed person through password or photo setup.
export function shouldForceLoginSteps(user, viewing) {
  if (viewing) return false;
  return !!(user && user.mustChangePassword);
}

function storageGet(storage, key) {
  try { return storage && storage.getItem(key) || ""; } catch (err) { return ""; }
}

function storageSet(storage, key, value) {
  try { storage.setItem(key, value); return true; } catch (err) { return false; }
}

function storageRemove(storage, key) {
  try { if (storage) storage.removeItem(key); } catch (err) {}
}

export function readViewAs(storage, token) {
  const raw = storageGet(storage, VIEW_AS_KEY);
  if (!raw || !token) return null;
  let parsed;
  try { parsed = JSON.parse(raw); } catch (err) { return null; }
  if (!parsed || parsed.token !== token) return null;
  if (parsed.mode !== "user" && parsed.mode !== "role") return null;
  return parsed;
}

export function writeViewAs(storage, token, spec) {
  if (!storage || !token || !spec) return false;
  const record = {
    token: token,
    mode: spec.mode === "user" ? "user" : "role",
    userId: String(spec.userId || ""),
    role: String(spec.role || ""),
    stores: Array.isArray(spec.stores) ? spec.stores.map((code) => String(code || "").toUpperCase()).filter(Boolean) : [],
  };
  if (record.mode === "user" && !record.userId) return false;
  if (record.mode === "role" && !record.role) return false;
  return storageSet(storage, VIEW_AS_KEY, JSON.stringify(record));
}

export function clearViewAs(storage) {
  storageRemove(storage, VIEW_AS_KEY);
}

export function viewAsPayload(record) {
  if (!record) return null;
  if (record.mode === "user" && record.userId) return { userId: String(record.userId) };
  if (record.mode === "role" && record.role) {
    return { role: String(record.role), stores: Array.isArray(record.stores) ? record.stores.slice() : [] };
  }
  return null;
}

export function personGlance(user) {
  if (!user) return "";
  if (isAdmin(user)) return storeRoleSummary(user) || "Admin";
  const parts = storeRoleParts(user);
  if (!parts.length) return roleLabel(user.role) || "";
  const roles = [];
  parts.forEach((part) => {
    if (roles.indexOf(part.role) === -1) roles.push(part.role);
  });
  if (roles.length === 1) {
    return (roleLabel(roles[0]) || roles[0]) + ", " + parts.map((part) => part.code).join(", ");
  }
  return parts.map((part) => part.text).join(" · ");
}

export function bannerText(user, viewing) {
  if (!viewing) return "";
  if (viewing.mode === "role") {
    const label = roleLabel(viewing.role || (user && user.role)) || "that level";
    const stores = (viewing.stores || []).map((code) => String(code || "").toUpperCase()).filter(Boolean);
    if (!stores.length) return "Viewing as " + label + " (all stores)";
    return "Viewing as " + label + " (" + stores.join(", ") + ")";
  }
  const name = String((user && (user.name || user.email)) || "someone").trim() || "someone";
  let glance = personGlance(user);
  if (user && user.active === false) glance = glance ? glance + ", turned off" : "turned off";
  return glance ? "Viewing as " + name + " (" + glance + ")" : "Viewing as " + name;
}

export function filterViewAsPeople(people, query) {
  const needle = String(query || "").trim().toLowerCase();
  const list = (people || []).slice().sort((a, b) => {
    return String(a.name || a.email || "").localeCompare(String(b.name || b.email || ""));
  });
  if (!needle) return list;
  return list.filter((person) => {
    const glance = personGlance(person);
    const hay = (String(person.name || "") + " " + String(person.email || "") + " " + glance).toLowerCase();
    return hay.indexOf(needle) !== -1;
  });
}

function cardInputs(card) {
  const found = card.querySelectorAll ? card.querySelectorAll("input") : [];
  return Array.prototype.slice.call(found || []);
}

function selectedRole(card) {
  const picked = cardInputs(card).find((input) => input.name === "viewAsRole" && input.checked);
  return picked ? String(picked.value || "") : "";
}

function selectedStores(card) {
  return cardInputs(card)
    .filter((input) => input.name === "viewAsStore" && input.checked)
    .map((input) => String(input.value || "").toUpperCase())
    .filter(Boolean);
}

function setCardStatus(card, message, failed) {
  const status = card.querySelector("#viewAsStatus");
  if (!status) return;
  status.textContent = message || "";
  status.className = failed ? "error" : "muted";
}

function personRow(doc, person, onPick) {
  const row = doc.createElement("div");
  row.className = "view-as-person";
  const copy = doc.createElement("div");
  const name = doc.createElement("strong");
  name.textContent = person.name || person.email || "Someone";
  const detail = doc.createElement("span");
  detail.className = "muted";
  const glance = personGlance(person);
  const bits = [glance, person.email || ""].filter(Boolean);
  if (person.active === false) bits.push("Turned off");
  detail.textContent = bits.join(" · ");
  copy.append(name, detail);
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "secondary";
  button.textContent = "View as";
  button.setAttribute("aria-label", "View as " + (person.name || person.email || "this person"));
  button.addEventListener("click", () => { if (onPick) onPick(person); });
  row.append(copy, button);
  return row;
}

function paintPeople(card, doc, people, query, onPick, loading) {
  const list = card.querySelector("#viewAsPeople");
  if (!list) return;
  list.textContent = "";
  if (loading) {
    const wait = doc.createElement("p");
    wait.className = "muted";
    wait.textContent = "Loading people…";
    list.appendChild(wait);
    return;
  }
  const matches = filterViewAsPeople(people, query);
  if (!matches.length) {
    const empty = doc.createElement("p");
    empty.className = "muted";
    empty.textContent = people && people.length ? "No one matches that search." : "No one else is on the list yet.";
    list.appendChild(empty);
    return;
  }
  matches.forEach((person) => list.appendChild(personRow(doc, person, onPick)));
}

export function renderViewAsCard(doc, ctx) {
  const card = doc.createElement("section");
  card.className = "card";
  card.id = "settings-view-as";
  const title = doc.createElement("h2");
  title.textContent = "View as";
  const note = doc.createElement("p");
  note.className = "muted";
  note.textContent = "See the app the way another level or person sees it, including their stores, menu, links, certifications, and checklists. Nothing is saved while you look. Exit from the bar at the top to come back.";

  const levelTitle = doc.createElement("h3");
  levelTitle.textContent = "A permission level";
  const levels = doc.createElement("div");
  levels.className = "view-as-levels";
  (ctx.levels || []).forEach((level) => {
    const label = doc.createElement("label");
    label.className = "choice";
    const input = doc.createElement("input");
    input.type = "radio";
    input.name = "viewAsRole";
    input.value = level.id;
    const words = doc.createElement("span");
    words.textContent = " " + level.label;
    label.append(input, words);
    levels.appendChild(label);
  });

  const storeTitle = doc.createElement("p");
  storeTitle.className = "muted";
  storeTitle.textContent = "Stores, if you want to limit the preview. Leave them all unchecked to include every store.";
  const stores = doc.createElement("div");
  stores.className = "store-picks";
  (ctx.storeChoices || []).forEach((store) => {
    const label = doc.createElement("label");
    const input = doc.createElement("input");
    input.type = "checkbox";
    input.name = "viewAsStore";
    input.value = store.code;
    const words = doc.createElement("span");
    words.textContent = " " + store.code;
    label.append(input, words);
    stores.appendChild(label);
  });

  const preview = doc.createElement("button");
  preview.type = "button";
  preview.id = "viewAsLevelBtn";
  preview.textContent = "View as this level";
  preview.addEventListener("click", async () => {
    const role = selectedRole(card);
    if (!role) {
      setCardStatus(card, "Pick a level first.", true);
      return;
    }
    setCardStatus(card, "Opening that view…", false);
    preview.disabled = true;
    try {
      if (ctx.onViewAsRole) await ctx.onViewAsRole({ role: role, stores: selectedStores(card) });
    } catch (err) {
      setCardStatus(card, (err && err.message) || "That preview didn't start.", true);
      preview.disabled = false;
    }
  });

  const personTitle = doc.createElement("h3");
  personTitle.textContent = "A person";
  const searchLabel = doc.createElement("label");
  searchLabel.htmlFor = "viewAsSearch";
  searchLabel.textContent = "Search by name";
  const search = doc.createElement("input");
  search.id = "viewAsSearch";
  search.type = "search";
  search.autocomplete = "off";
  search.placeholder = "Start typing a name";
  const people = doc.createElement("div");
  people.id = "viewAsPeople";
  people.className = "view-as-people";
  const status = doc.createElement("p");
  status.id = "viewAsStatus";
  status.className = ctx.peopleError ? "error" : "muted";
  status.setAttribute("role", "status");
  status.textContent = ctx.peopleError || "";

  const list = ctx.people || [];
  const loading = ctx.peopleLoading === true;
  search.addEventListener("input", () => {
    paintPeople(card, doc, list, search.value, ctx.onViewAsUser, loading);
  });

  card.append(title, note, levelTitle, levels, storeTitle, stores, preview, personTitle, searchLabel, search, people, status);
  paintPeople(card, doc, list, "", (person) => {
    if (ctx.onViewAsUser) {
      Promise.resolve(ctx.onViewAsUser(person)).catch((err) => {
        setCardStatus(card, (err && err.message) || "That preview didn't start.", true);
      });
    }
  }, loading);
  return card;
}
