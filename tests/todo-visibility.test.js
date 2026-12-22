import test from "node:test";
import assert from "node:assert/strict";
import { createHarness, objectsFrom } from "./gas-harness.js";
import { VIEW_AS_BLOCKED_MESSAGE } from "../js/view-as.js";

function bootAdmin(h) {
  const admin = h.call({
    action: "bootstrapAdmin",
    name: "Cassidy",
    email: "cassidy@example.com",
    password: "correct-horse",
    passwordConfirm: "correct-horse",
    bootstrapSecret: "setup-phrase-for-tests-only",
  });
  assert.equal(admin.ok, true, admin.message);
  return admin;
}

function addUser(h, token, fields) {
  const added = h.call(Object.assign({
    action: "addUser",
    token,
    password: "shared-secret",
    mustChangePassword: false,
  }, fields));
  assert.equal(added.ok, true, added.message);
  return added;
}

function login(h, email) {
  const session = h.call({ action: "login", email, password: "shared-secret" });
  assert.equal(session.ok, true, session.message);
  return session;
}

function setupPeople() {
  const h = createHarness();
  const admin = bootAdmin(h);
  addUser(h, admin.token, { name: "Pat", email: "pat@example.com", storeRoles: { WPR: "team", CPR: "team" } });
  addUser(h, admin.token, { name: "Tess", email: "tess@example.com", storeRoles: { WPR: "trainer" } });
  addUser(h, admin.token, { name: "Sam", email: "sam@example.com", storeRoles: { SPZ: "team" } });
  addUser(h, admin.token, { name: "Brian", email: "brian@example.com", storeRoles: { WPR: "manager", CPR: "manager" } });
  addUser(h, admin.token, { name: "Morgan", email: "morgan@example.com", storeRoles: { WPR: "manager" } });
  addUser(h, admin.token, { name: "Gina", email: "gina@example.com", storeRoles: { WPR: "gm", CPR: "gm" } });
  addUser(h, admin.token, { name: "Omar", email: "omar@example.com", storeRoles: { SPZ: "manager" } });
  addUser(h, admin.token, {
    name: "Riley",
    email: "riley@example.com",
    storeRoles: { WPR: "manager", CPR: "gm" },
  });
  addUser(h, admin.token, {
    name: "Terry",
    email: "terry@example.com",
    storeRoles: { WPR: "trainer" },
    extraPermissions: ["todos"],
  });
  return {
    h,
    admin,
    pat: login(h, "pat@example.com"),
    tess: login(h, "tess@example.com"),
    brian: login(h, "brian@example.com"),
    morgan: login(h, "morgan@example.com"),
    gina: login(h, "gina@example.com"),
    riley: login(h, "riley@example.com"),
    terry: login(h, "terry@example.com"),
    omar: login(h, "omar@example.com"),
  };
}

function createTodo(h, token, fields) {
  const created = h.call(Object.assign({
    action: "createStandaloneTodo",
    token,
    dueDate: "2026-05-15",
  }, fields));
  assert.equal(created.ok, true, created.message);
  return created.todo;
}

function titles(listed) {
  return (listed.todos || []).map((todo) => todo.title).sort();
}

function todoByTitle(h, title) {
  return objectsFrom(h.sheets.Todos).find((row) => row.title === title);
}

test("a manager sees own, personally assigned, and lower-hierarchy to-dos at their stores", () => {
  const { h, admin, brian, morgan } = setupPeople();
  createTodo(h, brian.token, { store: "WPR", title: "Brian own", assignedTo: "brian@example.com" });
  createTodo(h, brian.token, { store: "WPR", title: "Ask Cassidy", assignedTo: "cassidy@example.com" });
  createTodo(h, brian.token, { store: "WPR", title: "Ask Gina", assignedTo: "gina@example.com" });
  createTodo(h, admin.token, { store: "WPR", title: "Pat mats", assignedTo: "pat@example.com" });
  createTodo(h, admin.token, { store: "WPR", title: "Tess trainer", assignedTo: "tess@example.com" });
  createTodo(h, morgan.token, { store: "WPR", title: "Morgan own", assignedTo: "morgan@example.com" });
  createTodo(h, admin.token, { store: "WPR", title: "Gina own", assignedTo: "gina@example.com" });
  createTodo(h, admin.token, { store: "WPR", title: "WPR unassigned", assignedTo: "" });
  createTodo(h, omarToken(h), { store: "SPZ", title: "Sam cups", assignedTo: "sam@example.com" });

  const listed = h.call({ action: "listMyTodos", token: brian.token });
  assert.equal(listed.ok, true, listed.message);
  assert.deepEqual(titles(listed), [
    "Ask Cassidy",
    "Ask Gina",
    "Brian own",
    "Pat mats",
    "Tess trainer",
    "WPR unassigned",
  ]);
  const assigned = listed.todos.find((todo) => todo.title === "Ask Cassidy");
  assert.equal(assigned.assignedBy, "brian@example.com");
  assert.equal(assigned.assignedByName, "Brian");
  assert.equal(listed.todos.some((todo) => todo.title === "Morgan own"), false);
  assert.equal(listed.todos.some((todo) => todo.title === "Gina own"), false);
  assert.equal(listed.todos.some((todo) => todo.title === "Sam cups"), false);

  const adminList = h.call({ action: "listMyTodos", token: admin.token });
  assert.equal(adminList.todos.some((todo) => todo.title === "Sam cups"), true);
  assert.equal(adminList.todos.some((todo) => todo.title === "Morgan own"), true);
});

function omarToken(h) {
  return login(h, "omar@example.com").token;
}

test("senior management sees managers and below, but not an admin to-do they did not assign", () => {
  const { h, admin, brian, gina } = setupPeople();
  createTodo(h, gina.token, { store: "WPR", title: "Gina own", assignedTo: "gina@example.com" });
  createTodo(h, gina.token, { store: "WPR", title: "Gina asks Cassidy", assignedTo: "cassidy@example.com" });
  createTodo(h, admin.token, { store: "WPR", title: "Brian manager", assignedTo: "brian@example.com" });
  createTodo(h, admin.token, { store: "WPR", title: "Pat mats", assignedTo: "pat@example.com" });
  createTodo(h, admin.token, { store: "WPR", title: "Tess trainer", assignedTo: "tess@example.com" });
  createTodo(h, admin.token, { store: "WPR", title: "Admin own", assignedTo: "cassidy@example.com" });
  createTodo(h, brian.token, { store: "WPR", title: "Brian asks Gina", assignedTo: "gina@example.com" });

  const listed = h.call({ action: "listMyTodos", token: gina.token });
  assert.deepEqual(titles(listed), [
    "Brian asks Gina",
    "Brian manager",
    "Gina asks Cassidy",
    "Gina own",
    "Pat mats",
    "Tess trainer",
  ]);
  assert.equal(listed.todos.some((todo) => todo.title === "Admin own"), false);
});

test("shared to-dos and per-store roles follow the lower person at that store", () => {
  const { h, admin, brian, riley, pat } = setupPeople();
  createTodo(h, admin.token, {
    stores: ["WPR"],
    title: "Shared wipe",
    assignees: ["pat@example.com", "morgan@example.com"],
    peopleMode: "anyone",
  });
  createTodo(h, admin.token, { store: "WPR", title: "Morgan WPR", assignedTo: "morgan@example.com" });
  createTodo(h, admin.token, { store: "CPR", title: "Brian CPR", assignedTo: "brian@example.com" });
  createTodo(h, admin.token, { store: "WPR", title: "Riley WPR", assignedTo: "riley@example.com" });

  const brianList = h.call({ action: "listMyTodos", token: brian.token });
  assert.equal(brianList.todos.some((todo) => todo.title === "Shared wipe"), true);
  assert.equal(brianList.todos.some((todo) => todo.title === "Morgan WPR"), false);

  const rileyList = h.call({ action: "listMyTodos", token: riley.token });
  assert.equal(rileyList.todos.some((todo) => todo.title === "Morgan WPR"), false);
  assert.equal(rileyList.todos.some((todo) => todo.title === "Riley WPR"), true);
  assert.equal(rileyList.todos.some((todo) => todo.title === "Brian CPR"), true);
  assert.equal(rileyList.todos.some((todo) => todo.title === "Shared wipe"), true);

  const patList = h.call({ action: "listMyTodos", token: pat.token });
  assert.equal(patList.todos.some((todo) => todo.title === "Shared wipe"), true);
  assert.equal(patList.todos.some((todo) => todo.title === "Morgan WPR"), false);
});

test("a trainer granted to-dos can see team work, and assigners can update those tasks", () => {
  const { h, admin, brian, terry, gina } = setupPeople();
  const teamTask = createTodo(h, admin.token, { store: "WPR", title: "Pat mats", assignedTo: "pat@example.com" });
  const trainerTask = createTodo(h, admin.token, { store: "WPR", title: "Tess trainer", assignedTo: "tess@example.com" });
  const askedAdmin = createTodo(h, brian.token, { store: "WPR", title: "Ask Cassidy", assignedTo: "cassidy@example.com" });
  const askedGina = createTodo(h, brian.token, { store: "WPR", title: "Ask Gina", assignedTo: "gina@example.com" });
  const peer = createTodo(h, admin.token, { store: "WPR", title: "Morgan own", assignedTo: "morgan@example.com" });

  const terryList = h.call({ action: "listMyTodos", token: terry.token });
  assert.equal(terryList.todos.some((todo) => todo.title === "Pat mats"), true);
  assert.equal(terryList.todos.some((todo) => todo.title === "Tess trainer"), false);

  const moved = h.call({
    action: "updateTodoDueDate",
    token: brian.token,
    todoId: teamTask.todoId,
    dueDate: "2026-06-01",
  });
  assert.equal(moved.ok, true, moved.message);
  const started = h.call({
    action: "setTodoStatus",
    token: brian.token,
    todoId: trainerTask.todoId,
    status: "in_progress",
  });
  assert.equal(started.ok, true, started.message);
  const assignedAdmin = h.call({
    action: "setTodoStatus",
    token: brian.token,
    todoId: askedAdmin.todoId,
    status: "in_progress",
  });
  assert.equal(assignedAdmin.ok, true, assignedAdmin.message);
  const ginaSees = h.call({ action: "listMyTodos", token: gina.token });
  assert.equal(ginaSees.todos.some((todo) => todo.title === "Ask Gina"), true);
  const assignedGina = h.call({
    action: "markTodoDone",
    token: brian.token,
    todoId: askedGina.todoId,
  });
  assert.equal(assignedGina.ok, true, assignedGina.message);
  const blockedPeer = h.call({
    action: "setTodoStatus",
    token: brian.token,
    todoId: peer.todoId,
    status: "complete",
  });
  assert.equal(blockedPeer.error, "forbidden");
});

test("view as uses the previewed person's to-do visibility and stays read-only", () => {
  const { h, admin, brian } = setupPeople();
  createTodo(h, admin.token, { store: "WPR", title: "Pat mats", assignedTo: "pat@example.com" });
  createTodo(h, admin.token, { store: "WPR", title: "Morgan own", assignedTo: "morgan@example.com" });
  createTodo(h, brian.token, { store: "WPR", title: "Ask Cassidy", assignedTo: "cassidy@example.com" });
  createTodo(h, admin.token, { store: "SPZ", title: "Sam cups", assignedTo: "sam@example.com" });

  const brianId = objectsFrom(h.sheets.Users).find((row) => row.email === "brian@example.com").userId;
  const asBrian = h.call({
    action: "listMyTodos",
    token: admin.token,
    viewAs: { userId: brianId },
  });
  assert.equal(asBrian.ok, true, asBrian.message);
  assert.deepEqual(titles(asBrian), ["Ask Cassidy", "Pat mats"]);

  const asManager = h.call({
    action: "listMyTodos",
    token: admin.token,
    viewAs: { role: "manager", stores: ["WPR"] },
  });
  assert.equal(asManager.ok, true, asManager.message);
  assert.deepEqual(titles(asManager), ["Pat mats"]);
  assert.equal(asManager.todos.some((todo) => todo.title === "Morgan own"), false);
  assert.equal(asManager.todos.some((todo) => todo.title === "Sam cups"), false);

  const asTeam = h.call({
    action: "listMyTodos",
    token: admin.token,
    viewAs: { role: "team", stores: ["WPR"] },
  });
  assert.deepEqual(titles(asTeam), []);

  const todo = todoByTitle(h, "Pat mats");
  const blocked = h.call({
    action: "setTodoStatus",
    token: admin.token,
    viewAs: { userId: brianId },
    todoId: todo.todoId,
    status: "complete",
  });
  assert.equal(blocked.error, "view-as-readonly");
  assert.equal(blocked.message, VIEW_AS_BLOCKED_MESSAGE);
  const dueBlocked = h.call({
    action: "updateTodoDueDate",
    token: admin.token,
    viewAs: { role: "manager", stores: ["WPR"] },
    todoId: todo.todoId,
    dueDate: "2026-06-02",
  });
  assert.equal(dueBlocked.error, "view-as-readonly");
});
