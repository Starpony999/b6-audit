import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { storeBrand } from "../js/home-layout.js";
import { storesForUser } from "../js/profile.js";
import { installDom } from "./dom-harness.js";
import {
  applyTodoStoreFilter,
  emptyTodoMessage,
  filterTodosByStore,
  paintTodoStoreFilter,
  readTodoStoreFilter,
  resolveTodoStoreFilter,
  todoMarksRow,
  todoPageCounts,
  todoStoreFilterKey,
  todoStoreFilterOptions,
  writeTodoStoreFilter,
} from "../js/todo-store-filter.js";

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, value),
  };
}

const SAMPLE = [
  { store: "wpr", dueState: "past", title: "Mats" },
  { store: "CPR", dueState: "today", title: "Glass" },
  { store: "CPR", dueState: "upcoming", title: "Sauce" },
  { store: "WZ", dueState: "upcoming", title: "Espresso" },
  { store: "SPZ", dueState: "past", title: "Lobby" },
];

test("the filter module does not keep its own store list", () => {
  const source = fs.readFileSync(new URL("../js/todo-store-filter.js", import.meta.url), "utf8");
  assert.equal(/\b(WPR|CPR|WZ|SPZ)\b/.test(source), false);
});

test("the To-Dos page is wired to the store filter", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(html, /id="myTodosStore"/);
  assert.match(app, /paintTodoStoreFilter\(/);
  assert.match(app, /applyTodoStoreFilter\(/);
});

test("all-access sees every option, and brand groups need more than one store", () => {
  const all = todoStoreFilterOptions(storesForUser({ store: "ALL" }));
  assert.equal(all.mode, "choice");
  assert.deepEqual(all.options.map((option) => option.id), ["all", "ranch", "ziggis", "WPR", "CPR", "WZ", "SPZ"]);
  assert.equal(all.options.find((option) => option.id === "ranch").label, "Pizza Ranch stores");
  assert.equal(all.options.find((option) => option.id === "ziggis").label, "Ziggi's stores");

  const ranch = todoStoreFilterOptions(storesForUser({ store: "RANCH" }));
  assert.deepEqual(ranch.options.map((option) => option.id), ["all", "ranch", "WPR", "CPR"]);

  const mixed = todoStoreFilterOptions(storesForUser({ store: "WPR,WZ,SPZ" }));
  assert.deepEqual(mixed.options.map((option) => option.id), ["all", "ziggis", "WPR", "WZ", "SPZ"]);

  const one = todoStoreFilterOptions(storesForUser({ store: "SPZ" }));
  assert.equal(one.mode, "locked");
  assert.deepEqual(one.options.map((option) => option.id), ["SPZ"]);
  assert.equal(todoStoreFilterOptions([]).mode, "none");
});

test("brand groups follow storeBrand", () => {
  const stores = storesForUser({ store: "ALL" });
  const ranchCodes = new Set(stores.filter((store) => storeBrand(store.code) === "ranch").map((store) => store.code));
  const filtered = filterTodosByStore(SAMPLE, "ranch", stores);
  assert.deepEqual(filtered.map((todo) => todo.title), ["Mats", "Glass", "Sauce"]);
  filtered.forEach((todo) => {
    assert.equal(storeBrand(todo.store), "ranch");
    assert.equal(ranchCodes.has(String(todo.store).toUpperCase()), true);
  });
});

test("the last choice is remembered per person and ignored when it no longer fits", () => {
  const storage = memory();
  const all = storesForUser({ store: "ALL" });
  assert.equal(todoStoreFilterKey("Casey@Example.com"), "b6audit.todoStore.casey@example.com");
  assert.equal(readTodoStoreFilter(storage, "Casey@Example.com", all), "all");
  assert.equal(writeTodoStoreFilter(storage, "Casey@Example.com", "ziggis", all), "ziggis");
  assert.equal(readTodoStoreFilter(storage, "casey@example.com", all), "ziggis");
  writeTodoStoreFilter(storage, "other@example.com", "WPR", all);
  assert.equal(readTodoStoreFilter(storage, "casey@example.com", all), "ziggis");
  assert.equal(readTodoStoreFilter(storage, "other@example.com", all), "WPR");

  const ranch = storesForUser({ store: "RANCH" });
  assert.equal(readTodoStoreFilter(storage, "casey@example.com", ranch), "all");
  assert.equal(storage.getItem(todoStoreFilterKey("casey@example.com")), "ziggis");
  assert.equal(readTodoStoreFilter(storage, "casey@example.com", all), "ziggis");

  storage.setItem(todoStoreFilterKey("casey@example.com"), "NOPE");
  assert.equal(readTodoStoreFilter(storage, "casey@example.com", all), "all");
  assert.equal(writeTodoStoreFilter(storage, "casey@example.com", "nope", all), "all");
  assert.equal(storage.getItem(todoStoreFilterKey("casey@example.com")), "NOPE");

  const locked = storesForUser({ store: "SPZ" });
  assert.equal(readTodoStoreFilter(storage, "casey@example.com", locked), "SPZ");
  assert.equal(writeTodoStoreFilter(storage, "casey@example.com", "SPZ", locked), "SPZ");
  assert.equal(storage.getItem(todoStoreFilterKey("casey@example.com")), "NOPE");

  const broken = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); },
  };
  assert.equal(readTodoStoreFilter(broken, "casey@example.com", all), "all");
  assert.equal(writeTodoStoreFilter(broken, "casey@example.com", "CPR", all), "CPR");
});

test("the list and the counts stay on the same todos", () => {
  const stores = storesForUser({ store: "ALL" });
  const view = applyTodoStoreFilter(SAMPLE, stores, "CPR");
  assert.equal(view.choice, "CPR");
  assert.equal(view.counts.open, view.todos.length);
  assert.deepEqual(view.counts, { open: 2, past: 0, today: 1 });
  view.todos.forEach((todo) => assert.equal(String(todo.store).toUpperCase(), "CPR"));

  const ranch = applyTodoStoreFilter(SAMPLE, stores, "ranch");
  assert.equal(ranch.counts.open, ranch.todos.length);
  assert.deepEqual(ranch.counts, { open: 3, past: 1, today: 1 });
  assert.equal(todoPageCounts(ranch.todos).past, ranch.todos.filter((todo) => todo.dueState === "past").length);

  const everyone = applyTodoStoreFilter(SAMPLE, stores, "all");
  assert.equal(everyone.counts.open, 5);
  assert.equal(everyone.counts.past, 2);
  assert.equal(everyone.counts.today, 1);

  const outside = applyTodoStoreFilter(SAMPLE, storesForUser({ store: "RANCH" }), "all");
  assert.deepEqual(outside.todos.map((todo) => String(todo.store).toUpperCase()), ["WPR", "CPR", "CPR"]);
  assert.equal(outside.counts.open, 3);

  const oneStore = applyTodoStoreFilter(SAMPLE, storesForUser({ store: "SPZ" }), "all");
  assert.equal(resolveTodoStoreFilter("all", storesForUser({ store: "SPZ" })), "SPZ");
  assert.deepEqual(oneStore.todos.map((todo) => todo.title), ["Lobby"]);
  assert.deepEqual(oneStore.counts, { open: 1, past: 1, today: 0 });
});

test("a shared multi-store to-do shows under each of its stores", () => {
  const stores = storesForUser({ store: "ALL" });
  const shared = SAMPLE.concat([{ store: "WPR,CPR", dueState: "upcoming", title: "Shared poster" }]);
  assert.deepEqual(
    filterTodosByStore(shared, "WPR", stores).map((todo) => todo.title),
    ["Mats", "Shared poster"],
  );
  assert.deepEqual(
    filterTodosByStore(shared, "CPR", stores).map((todo) => todo.title),
    ["Glass", "Sauce", "Shared poster"],
  );
  assert.equal(filterTodosByStore(shared, "SPZ", stores).some((todo) => todo.title === "Shared poster"), false);
  assert.equal(filterTodosByStore(shared, "ranch", stores).some((todo) => todo.title === "Shared poster"), true);
  installDom();
  const marks = todoMarksRow({ store: "WPR,CPR", dueState: "today" });
  assert.equal(marks.querySelectorAll(".store-badge").length, 2);
  assert.match(marks.textContent, /WPR/);
  assert.match(marks.textContent, /CPR/);
});

test("empty copy follows the company and the store choice", () => {
  assert.equal(emptyTodoMessage({ allCount: 0, scopedCount: 0, choice: "all" }), "No open to-dos.");
  assert.equal(emptyTodoMessage({
    allCount: 4,
    scopedCount: 0,
    companyNarrowed: true,
    choice: "all",
  }), "No open to-dos for this company.");
  assert.equal(emptyTodoMessage({
    allCount: 4,
    scopedCount: 2,
    choice: "CPR",
    label: "CPR — Pizza Ranch Cottleville",
  }), "No open to-dos for CPR — Pizza Ranch Cottleville.");
  assert.equal(emptyTodoMessage({
    allCount: 0,
    scopedCount: 0,
    choice: "WZ",
    label: "WZ — Ziggi's Coffee Wentzville",
  }), "No open to-dos for WZ — Ziggi's Coffee Wentzville.");
  assert.equal(emptyTodoMessage({
    allCount: 3,
    scopedCount: 3,
    choice: "SPZ",
    label: "SPZ — Ziggi's Coffee St. Peters",
  }), "No open to-dos for SPZ — Ziggi's Coffee St. Peters.");
});

test("the menu offers only fitting stores and a locked store has no menu", () => {
  installDom();
  const root = document.createElement("div");
  document.body.appendChild(root);
  let picked = "";
  const stores = storesForUser({ store: "ALL" });
  paintTodoStoreFilter(root, {
    stores,
    choice: "all",
    counts: todoPageCounts(SAMPLE),
    onChange: (id) => { picked = id; },
  });
  const button = root.querySelector("button.todo-store-btn");
  assert.equal(button.getAttribute("aria-expanded"), "false");
  assert.match(button.textContent, /All stores/);
  assert.match(root.textContent, /5 open to-dos/);
  assert.match(root.textContent, /2 past due/);
  assert.match(root.textContent, /1 due today/);
  button.click();
  assert.equal(button.getAttribute("aria-expanded"), "true");
  function press(node, key) {
    node.dispatchEvent({
      type: "keydown",
      key,
      target: node,
      preventDefault() {},
      stopPropagation() {},
    });
  }
  const menuKeys = root.querySelector(".todo-store-menu");
  press(button, "ArrowDown");
  assert.equal(document.activeElement.getAttribute("data-choice"), "ranch");
  press(menuKeys, "ArrowDown");
  assert.equal(document.activeElement.getAttribute("data-choice"), "ziggis");
  press(menuKeys, "ArrowUp");
  assert.equal(document.activeElement.getAttribute("data-choice"), "ranch");
  press(menuKeys, "Home");
  assert.equal(document.activeElement.getAttribute("data-choice"), "all");
  const menu = root.querySelector(".todo-store-menu");
  assert.equal(menu.hidden, false);
  const ids = root.querySelectorAll("[data-choice]").map((node) => node.getAttribute("data-choice"));
  assert.deepEqual(ids, ["all", "ranch", "ziggis", "WPR", "CPR", "WZ", "SPZ"]);
  const cpr = root.querySelectorAll("[data-choice]").find((node) => node.getAttribute("data-choice") === "CPR");
  cpr.click();
  assert.equal(picked, "CPR");

  paintTodoStoreFilter(root, {
    stores,
    choice: "CPR",
    counts: applyTodoStoreFilter(SAMPLE, stores, "CPR").counts,
    onChange: (id) => { picked = id; },
  });
  assert.match(root.querySelector("button.todo-store-btn").textContent, /CPR — Pizza Ranch Cottleville/);
  assert.match(root.textContent, /2 open to-dos/);
  assert.equal(root.textContent.includes("past due"), false);
  assert.match(root.textContent, /1 due today/);
  const current = root.querySelector('[data-choice="CPR"]');
  assert.equal(current.getAttribute("aria-selected"), "true");
  picked = "";
  current.click();
  assert.equal(picked, "");

  paintTodoStoreFilter(root, {
    stores: storesForUser({ store: "WPR" }),
    choice: "all",
    counts: { open: 1, past: 1, today: 0 },
  });
  assert.equal(root.querySelector("button.todo-store-btn"), null);
  assert.equal(root.querySelector(".todo-store-menu"), null);
  assert.match(root.textContent, /Pizza Ranch Wentzville/);
  assert.match(root.textContent, /1 open to-do/);
  assert.match(root.textContent, /1 past due/);

  const card = document.createElement("div");
  card.appendChild(todoMarksRow(SAMPLE[0]));
  card.appendChild(todoMarksRow(SAMPLE[1]));
  assert.match(card.textContent, /WPR/);
  assert.match(card.textContent, /Past due/);
  assert.match(card.textContent, /Due today/);
  assert.equal(card.querySelectorAll(".todo-count.past").length, 1);
  assert.equal(card.querySelector(".store-badge.ranch").textContent, "WPR");
});
