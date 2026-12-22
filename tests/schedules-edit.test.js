import test from "node:test";
import assert from "node:assert/strict";
import { installDom } from "./dom-harness.js";

installDom();

function memory() {
  const map = new Map();
  return {
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(key, String(value)); },
    removeItem(key) { map.delete(key); },
  };
}

globalThis.localStorage = memory();
globalThis.sessionStorage = memory();
globalThis.window = globalThis;

const weekly = {
  scheduleId: "sched-week",
  kind: "task",
  title: "Weekly floors",
  details: "Sweep",
  templateId: "",
  stores: ["WPR"],
  assigneeEmail: "",
  frequency: "weekly",
  weekday: "1",
  monthDay: "",
  dueInDays: 0,
  active: true,
  completed: false,
  summary: "Weekly on Monday · WPR · Next: Dec 21, 2026",
};

globalThis.fetch = async () => ({
  text: async () => JSON.stringify({
    ok: true,
    schedules: [weekly],
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    templates: [],
    assignees: [],
  }),
});

const { renderRecurringTodos } = await import("../js/schedules.js");

test("Edit opens the saved weekly schedule instead of doing nothing", async () => {
  const root = document.createElement("div");
  root.id = "myTodosList";
  document.body.appendChild(root);
  await renderRecurringTodos(root, { role: "admin", email: "tester@example.com", name: "Tester McTesterston" });
  const edit = Array.from(root.querySelectorAll("button")).find((button) => button.textContent === "Edit");
  assert.ok(edit);
  edit.click();
  const selects = Array.from(root.querySelectorAll("select"));
  assert.ok(selects.some((select) => select.value === "weekly"));
  const titles = Array.from(root.querySelectorAll("input")).filter((input) => input.type === "text").map((input) => input.value);
  assert.ok(titles.includes("Weekly floors"));
  assert.ok(selects.some((select) => select.value === "1"));
  assert.match(root.textContent, /Edit repeating work/);
  assert.match(root.textContent, /Pause/);
  assert.match(root.textContent, /Generate now/);
  assert.match(root.textContent, /Delete/);
});
