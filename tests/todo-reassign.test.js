// Reassigning an existing to-do at any time.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHarness, objectsFrom } from "./gas-harness.js";

function bootAdmin(h) {
  const admin = h.call({ action: "bootstrapAdmin", name: "Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  assert.equal(admin.ok, true, admin.message);
  return admin;
}
function addUser(h, token, fields) {
  const added = h.call(Object.assign({ action: "addUser", token, password: "shared-secret", mustChangePassword: false }, fields));
  assert.equal(added.ok, true, added.message);
  return added;
}
function login(h, email) {
  const s = h.call({ action: "login", email, password: "shared-secret" });
  assert.equal(s.ok, true, s.message);
  return s;
}
function setup() {
  const h = createHarness();
  const admin = bootAdmin(h);
  addUser(h, admin.token, { name: "Pat", email: "pat@example.com", storeRoles: { WPR: "team", CPR: "team" } });
  addUser(h, admin.token, { name: "Brian", email: "brian@example.com", storeRoles: { WPR: "manager", CPR: "manager" } });
  addUser(h, admin.token, { name: "Sam", email: "sam@example.com", storeRoles: { SPZ: "team" } });
  addUser(h, admin.token, { name: "Gina", email: "gina@example.com", storeRoles: { WPR: "gm", CPR: "gm" } });
  return { h, admin, pat: login(h, "pat@example.com"), brian: login(h, "brian@example.com"), sam: login(h, "sam@example.com"), gina: login(h, "gina@example.com") };
}
function createTodo(h, token, fields) {
  const created = h.call(Object.assign({ action: "createStandaloneTodo", token, dueDate: "2026-05-15" }, fields));
  assert.equal(created.ok, true, created.message);
  return created.todo;
}
const mine = (h, token) => h.call({ action: "listMyTodos", token }).todos || [];

test("a manager reassigns an open to-do; it shows the new person and appears for them", () => {
  const { h, brian, pat, gina } = setup();
  const todo = createTodo(h, brian.token, { title: "Restock cups", stores: ["WPR"], assignees: ["pat@example.com"] });
  const choices = h.call({ action: "listTodoReassignChoices", token: brian.token, todoId: todo.todoId });
  assert.equal(choices.ok, true, choices.message);
  const form = h.call({ action: "listTodoCreateForm", token: brian.token });
  const createNames = form.assigneesByStore.WPR.map(p => p.email).sort();
  assert.deepEqual(choices.people.map(p => p.email).sort(), createNames, "same people as when creating");
  assert.ok(!choices.people.some(p => p.email === "sam@example.com"), "people without the store are not offered");
  const saved = h.call({ action: "reassignTodo", token: brian.token, todoId: todo.todoId, assignees: ["gina@example.com"] });
  assert.equal(saved.ok, true, saved.message);
  assert.equal(saved.assignedTo, "gina@example.com");
  assert.ok(mine(h, gina.token).some(t => t.todoId === todo.todoId), "new assignee sees it");
  assert.ok(!mine(h, pat.token).some(t => t.todoId === todo.todoId), "old assignee no longer sees it");
  const row = objectsFrom(h.sheets ? h.sheets.Todos : null);
});

test("reassign works when the to-do is past due, in progress, and done", () => {
  const { h, brian } = setup();
  for (const status of ["in_progress", "done"]) {
    const todo = createTodo(h, brian.token, { title: "Past due " + status, stores: ["WPR"], assignees: ["pat@example.com"], dueDate: "2020-01-01" });
    if (status !== "todo") {
      const s = h.call({ action: "setTodoStatus", token: brian.token, todoId: todo.todoId, status, comment: "sample" });
      assert.equal(s.ok, true, s.message);
    }
    const saved = h.call({ action: "reassignTodo", token: brian.token, todoId: todo.todoId, assignees: ["gina@example.com"] });
    assert.equal(saved.ok, true, status + ": " + saved.message);
    assert.equal(saved.assignedTo, "gina@example.com");
  }
  const open = createTodo(h, brian.token, { title: "Past due open", stores: ["WPR"], assignees: ["pat@example.com"], dueDate: "2020-01-01" });
  const saved = h.call({ action: "reassignTodo", token: brian.token, todoId: open.todoId, assignees: ["gina@example.com"] });
  assert.equal(saved.ok, true, saved.message);
});

test("someone who cannot change the to-do cannot reassign it, and ineligible people are refused", () => {
  const { h, brian, sam } = setup();
  const todo = createTodo(h, brian.token, { title: "WPR task", stores: ["WPR"], assignees: ["pat@example.com"] });
  const denied = h.call({ action: "reassignTodo", token: sam.token, todoId: todo.todoId, assignees: ["sam@example.com"] });
  assert.equal(denied.ok, false);
  const deniedList = h.call({ action: "listTodoReassignChoices", token: sam.token, todoId: todo.todoId });
  assert.equal(deniedList.ok, false);
  const bad = h.call({ action: "reassignTodo", token: brian.token, todoId: todo.todoId, assignees: ["sam@example.com"] });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, "bad-assignee");
  const empty = h.call({ action: "reassignTodo", token: brian.token, todoId: todo.todoId, assignees: [] });
  assert.equal(empty.ok, true, empty.message);
  assert.equal(empty.assignedTo, "");
});

test("the assignee can reassign their own to-do, and listMyTodos says who can reassign", () => {
  const { h, brian, pat } = setup();
  const todo = createTodo(h, brian.token, { title: "Own task", stores: ["WPR"], assignees: ["pat@example.com"] });
  const seen = mine(h, pat.token).find(t => t.todoId === todo.todoId);
  assert.equal(seen.canReassign, true);
  const saved = h.call({ action: "reassignTodo", token: pat.token, todoId: todo.todoId, assignees: ["gina@example.com"] });
  assert.equal(saved.ok, true, saved.message);
});

test("a recurring occurrence can be reassigned; later occurrences keep the schedule's assignee", () => {
  const { h, brian, gina } = setup();
  const saved = h.call({ action: "saveSchedule", token: brian.token, kind: "task", title: "Daily check", stores: ["WPR"], assigneeEmail: "brian@example.com", frequency: "daily", startDate: "2026-04-01", dueInDays: 0 });
  assert.equal(saved.ok, true, saved.message);
  const gen = h.call({ action: "generateSchedules", token: brian.token });
  const occ = mine(h, brian.token).find(t => t.scheduleId && t.title === "Daily check");
  assert.ok(occ, "occurrence generated");
  const r = h.call({ action: "reassignTodo", token: brian.token, todoId: occ.todoId, assignees: ["gina@example.com"] });
  assert.equal(r.ok, true, r.message);
  const list = h.call({ action: "listSchedules", token: brian.token });
  const sched = (list.schedules || []).find(s => s.title === "Daily check");
  assert.ok(JSON.stringify(sched).includes("brian@example.com"), "schedule keeps its assignee");
});

test("the Assigned to field on an existing to-do is the new to-do people dropdown, with no Reassign button", () => {
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.ok(!app.includes('button.textContent = "Reassign"'));
  assert.ok(app.includes("mountTodoAssigneePicker(picker"));
  assert.ok(app.includes("todoAssigneeDropdown(todo"));
  assert.ok(app.includes("todoAssigneeDropdown(item"));
});

test("each assignment change is recorded in the to-do's Updates with who, when, and previous and new assignees", () => {
  const { h, brian, gina } = setup();
  const todo = createTodo(h, brian.token, { title: "History task", stores: ["WPR"], assignees: ["pat@example.com"] });
  const saved = h.call({ action: "reassignTodo", token: brian.token, todoId: todo.todoId, assignees: ["gina@example.com"] });
  assert.equal(saved.ok, true, saved.message);
  assert.equal(saved.update.text, "Changed assigned to from Pat to Gina.");
  assert.equal(saved.update.author_name, "Brian");
  assert.ok(saved.update.created_at);
  const again = h.call({ action: "reassignTodo", token: brian.token, todoId: todo.todoId, assignees: ["gina@example.com", "pat@example.com"] });
  assert.equal(again.update.text, "Changed assigned to from Gina to Gina, Pat.");
  const same = h.call({ action: "reassignTodo", token: brian.token, todoId: todo.todoId, assignees: ["pat@example.com", "gina@example.com"] });
  assert.equal(same.changed, false);
  assert.equal(same.update, null, "no record when nothing changed");
  const seen = mine(h, gina.token).find(t => t.todoId === todo.todoId);
  assert.deepEqual(seen.updates.map(u => u.text), ["Changed assigned to from Pat to Gina.", "Changed assigned to from Gina to Gina, Pat."]);
});
