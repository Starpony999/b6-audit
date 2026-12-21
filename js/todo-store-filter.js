// Store filter for the To-Dos page. The choices come from the stores this
// person can already open. The last choice is remembered on this phone.

import { storeBrand } from "./home-layout.js";
import { STORE_LABELS } from "./start-link.js";

const BRANDS = [
  { id: "ranch", label: "Pizza Ranch stores" },
  { id: "ziggis", label: "Ziggi's stores" },
];

export function todoStoreFilterKey(email) {
  return "b6audit.todoStore." + String(email || "").trim().toLowerCase();
}

function storeCode(store) {
  if (store && store.code != null) return String(store.code || "").trim().toUpperCase();
  return String(store || "").trim().toUpperCase();
}

function describeStore(store) {
  const code = storeCode(store);
  const name = String((store && store.label) || STORE_LABELS[code] || "").trim();
  const short = name && name.toUpperCase() !== code ? name : code;
  const label = short === code ? code : code + " — " + short;
  return { code, short, label };
}

function normalizeStores(stores) {
  const seen = new Set();
  const list = [];
  (stores || []).forEach((store) => {
    const described = describeStore(store);
    if (!described.code || seen.has(described.code)) return;
    seen.add(described.code);
    list.push(described);
  });
  return list;
}

function canonicalChoice(raw) {
  const text = String(raw || "").trim();
  const lower = text.toLowerCase();
  if (!text || lower === "all") return "all";
  if (lower === "ranch" || lower === "ziggis") return lower;
  return text.toUpperCase();
}

export function todoStoreFilterOptions(stores) {
  const list = normalizeStores(stores);
  if (list.length <= 1) {
    const only = list[0];
    return {
      mode: only ? "locked" : "none",
      options: only ? [{ id: only.code, label: only.label, short: only.short, kind: "store" }] : [],
    };
  }
  const options = [{ id: "all", label: "All stores", short: "All stores", kind: "all" }];
  BRANDS.forEach((brand) => {
    const mine = list.filter((store) => storeBrand(store.code) === brand.id);
    if (mine.length > 1) options.push({ id: brand.id, label: brand.label, short: brand.label, kind: "brand" });
  });
  list.forEach((store) => {
    options.push({ id: store.code, label: store.label, short: store.short, kind: "store" });
  });
  return { mode: "choice", options };
}

export function resolveTodoStoreFilter(choice, stores) {
  const spec = todoStoreFilterOptions(stores);
  if (spec.mode !== "choice") return spec.options[0] ? spec.options[0].id : "all";
  const id = canonicalChoice(choice);
  return spec.options.some((option) => option.id === id) ? id : "all";
}

export function todoStoreFilterLabel(stores, choice) {
  const id = resolveTodoStoreFilter(choice, stores);
  const found = todoStoreFilterOptions(stores).options.find((option) => option.id === id);
  if (found) return found.label;
  return id === "all" ? "All stores" : id;
}

function readSaved(storage, email) {
  try {
    return storage && storage.getItem(todoStoreFilterKey(email)) || "";
  } catch (err) {
    return "";
  }
}

export function readTodoStoreFilter(storage, email, stores) {
  const spec = todoStoreFilterOptions(stores);
  if (spec.mode !== "choice") return spec.options[0] ? spec.options[0].id : "all";
  return resolveTodoStoreFilter(readSaved(storage, email), stores);
}

export function writeTodoStoreFilter(storage, email, choice, stores) {
  const spec = todoStoreFilterOptions(stores);
  if (spec.mode !== "choice") return spec.options[0] ? spec.options[0].id : "all";
  const id = canonicalChoice(choice);
  if (!spec.options.some((option) => option.id === id)) return readTodoStoreFilter(storage, email, stores);
  if (storage && email) {
    try { storage.setItem(todoStoreFilterKey(email), id); } catch (err) {}
  }
  return id;
}

export function todoItemStoreCodes(item) {
  return String(item && item.store || "")
    .split(/[,|]/)
    .map((code) => code.trim().toUpperCase())
    .filter(Boolean);
}

export function filterTodosByStore(todos, choice, stores) {
  const list = Array.isArray(todos) ? todos : [];
  const id = resolveTodoStoreFilter(choice, stores);
  const allowed = new Set(normalizeStores(stores).map((store) => store.code));
  if (id === "all") {
    if (!allowed.size) return list.slice();
    return list.filter((item) => {
      const codes = todoItemStoreCodes(item);
      return !codes.length || codes.some((code) => allowed.has(code));
    });
  }
  if (id === "ranch" || id === "ziggis") {
    return list.filter((item) => todoItemStoreCodes(item).some((code) => storeBrand(code) === id));
  }
  return list.filter((item) => todoItemStoreCodes(item).indexOf(id) !== -1);
}

export function todoPageCounts(todos) {
  const counts = { open: 0, past: 0, today: 0 };
  (todos || []).forEach((todo) => {
    counts.open += 1;
    const due = String(todo && todo.dueState || "");
    if (due === "past") counts.past += 1;
    else if (due === "today") counts.today += 1;
  });
  return counts;
}

export function applyTodoStoreFilter(todos, stores, choice) {
  const filtered = filterTodosByStore(todos, choice, stores);
  const resolved = resolveTodoStoreFilter(choice, stores);
  return {
    todos: filtered,
    counts: todoPageCounts(filtered),
    choice: resolved,
    label: todoStoreFilterLabel(stores, resolved),
  };
}

export function emptyTodoMessage(state) {
  const info = state || {};
  const allCount = Number(info.allCount) || 0;
  const scopedCount = Number(info.scopedCount) || 0;
  const choice = String(info.choice || "all");
  const label = String(info.label || "").trim();
  if (choice !== "all") return "No open to-dos for " + (label || "this store") + ".";
  if (!scopedCount && info.companyNarrowed) return "No open to-dos for this company.";
  if (!allCount || !scopedCount) return "No open to-dos.";
  return "No open to-dos.";
}

export function todoMarksRow(todo) {
  const stores = todoItemStoreCodes(todo);
  const dueState = String(todo && todo.dueState || "");
  const due = dueState === "past" ? "Past due" : (dueState === "today" ? "Due today" : "");
  if (!stores.length && !due) return null;
  const row = document.createElement("div");
  row.className = "todo-card-badges";
  stores.forEach((store) => {
    const badge = document.createElement("span");
    badge.className = "store-badge " + storeBrand(store);
    badge.textContent = store;
    row.appendChild(badge);
  });
  if (due) {
    const pill = document.createElement("span");
    pill.className = "todo-count " + (dueState === "past" ? "past" : "today");
    pill.textContent = due;
    row.appendChild(pill);
  }
  return row;
}

function listen(target, type, fn) {
  if (!target || !target.addEventListener) return function () {};
  target.addEventListener(type, fn);
  return function () {
    if (target.removeEventListener) target.removeEventListener(type, fn);
  };
}

function inside(root, node) {
  if (!root || !node) return false;
  if (typeof root.contains === "function") return root.contains(node);
  let current = node;
  while (current) {
    if (current === root) return true;
    current = current.parentElement;
  }
  return false;
}

function countPills(counts) {
  const wrap = document.createElement("div");
  wrap.className = "todo-store-counts";
  wrap.setAttribute("aria-live", "polite");
  const open = Number(counts && counts.open) || 0;
  addPill(wrap, "", open + " open to-do" + (open === 1 ? "" : "s"));
  if (counts && counts.past) addPill(wrap, "past", counts.past + " past due");
  if (counts && counts.today) addPill(wrap, "today", counts.today + " due today");
  return wrap;
}

function addPill(wrap, kind, text) {
  const pill = document.createElement("span");
  pill.className = "todo-count" + (kind ? " " + kind : "");
  pill.textContent = text;
  wrap.appendChild(pill);
}

function optionButton(option, selected) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "todo-store-option" + (selected ? " is-current" : "");
  button.setAttribute("role", "option");
  button.setAttribute("aria-selected", selected ? "true" : "false");
  button.setAttribute("data-choice", option.id);
  if (option.kind === "store") {
    const badge = document.createElement("span");
    badge.className = "store-badge " + storeBrand(option.id);
    badge.textContent = option.id;
    button.appendChild(badge);
  }
  const text = document.createElement("span");
  text.textContent = option.kind === "store" ? option.short : option.label;
  button.appendChild(text);
  return button;
}

export function paintTodoStoreFilter(root, model) {
  if (!root) return;
  if (typeof root._todoStoreCleanup === "function") root._todoStoreCleanup();
  root._todoStoreCleanup = null;
  root.textContent = "";
  if (root.classList) root.classList.add("todo-store-bar");
  const info = model || {};
  const spec = todoStoreFilterOptions(info.stores);
  const choice = resolveTodoStoreFilter(info.choice, info.stores);
  const stops = [];
  const filter = document.createElement("div");
  filter.className = "todo-store-filter";

  if (spec.mode === "locked" && spec.options[0]) {
    const only = spec.options[0];
    const lock = document.createElement("p");
    lock.className = "todo-store-lock";
    const hidden = document.createElement("span");
    hidden.className = "visually-hidden";
    hidden.textContent = "Store";
    const badge = document.createElement("span");
    badge.className = "store-badge " + storeBrand(only.id);
    badge.textContent = only.id;
    const name = document.createElement("span");
    name.textContent = only.short;
    lock.append(hidden, badge, name);
    filter.appendChild(lock);
  } else if (spec.mode === "choice") {
    const current = spec.options.find((option) => option.id === choice) || spec.options[0];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "todo-store-btn";
    button.setAttribute("aria-haspopup", "listbox");
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-controls", "todoStoreMenu");
    const prefix = document.createElement("span");
    prefix.className = "visually-hidden";
    prefix.textContent = "Store: ";
    const label = document.createElement("span");
    label.className = "todo-store-current";
    label.textContent = current ? current.label : "All stores";
    const caret = document.createElement("span");
    caret.className = "todo-store-caret";
    caret.setAttribute("aria-hidden", "true");
    button.append(prefix, label, caret);

    const menu = document.createElement("div");
    menu.className = "todo-store-menu";
    menu.id = "todoStoreMenu";
    menu.hidden = true;
    menu.setAttribute("role", "listbox");
    menu.setAttribute("aria-label", "Stores");
    let separated = false;
    spec.options.forEach((option) => {
      if (!separated && option.kind === "store") {
        const rule = document.createElement("div");
        rule.className = "todo-store-rule";
        rule.setAttribute("role", "separator");
        menu.appendChild(rule);
        separated = true;
      }
      const choiceButton = optionButton(option, option.id === choice);
      choiceButton.addEventListener("click", () => {
        menu.hidden = true;
        button.setAttribute("aria-expanded", "false");
        if (option.id === choice) return;
        if (info.onChange) info.onChange(option.id);
      });
      menu.appendChild(choiceButton);
    });

    function optionNodes() {
      return Array.from(menu.querySelectorAll("[role=option]"));
    }
    function focusOption(index) {
      const nodes = optionNodes();
      if (!nodes.length) return;
      const next = Math.max(0, Math.min(nodes.length - 1, index));
      nodes.forEach((node, i) => {
        node.classList.toggle("is-active", i === next);
        node.tabIndex = i === next ? 0 : -1;
      });
      if (nodes[next].focus) nodes[next].focus();
    }
    function moveOption(event, index) {
      if (event.preventDefault) event.preventDefault();
      if (menu.hidden) setOpen(true);
      focusOption(index);
    }
    function setOpen(open) {
      menu.hidden = !open;
      button.setAttribute("aria-expanded", open ? "true" : "false");
      if (!open) return;
      const nodes = optionNodes();
      const current = nodes.findIndex((node) => node.getAttribute("aria-selected") === "true");
      focusOption(current >= 0 ? current : 0);
    }
    function onMenuKey(event) {
      if (!event) return;
      const nodes = optionNodes();
      const active = nodes.findIndex((node) => node === (event.target && event.target.ownerDocument ? event.target.ownerDocument.activeElement : null) || node.classList.contains("is-active"));
      if (event.key === "ArrowDown") moveOption(event, (active < 0 ? 0 : active + 1));
      else if (event.key === "ArrowUp") moveOption(event, (active < 0 ? nodes.length - 1 : active - 1));
      else if (event.key === "Home") moveOption(event, 0);
      else if (event.key === "End") moveOption(event, nodes.length - 1);
    }
    button.addEventListener("keydown", (event) => {
      if (!event) return;
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") return;
      onMenuKey(event);
    });
    menu.addEventListener("keydown", onMenuKey);
    button.addEventListener("click", () => setOpen(menu.hidden));
    stops.push(listen(filter, "click", (event) => {
      if (event && event.stopPropagation) event.stopPropagation();
    }));
    stops.push(listen(document, "click", (event) => {
      if (inside(filter, event && event.target)) return;
      setOpen(false);
    }));
    stops.push(listen(document, "keydown", (event) => {
      if (!event || event.key !== "Escape" || menu.hidden) return;
      setOpen(false);
    }));
    filter.append(button, menu);
  }

  root.append(filter, countPills(info.counts || todoPageCounts([])));
  root._todoStoreCleanup = function () {
    stops.forEach((stop) => stop());
  };
}
