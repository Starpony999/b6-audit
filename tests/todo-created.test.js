import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHarness, objectsFrom } from "./gas-harness.js";
import { formatTodoCreatedLine } from "../js/todos.js";

function bootAdmin(h) {
  const admin = h.call({
    action: "bootstrapAdmin",
    name: "Cassidy Hodgen",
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
  h.context.B6_TEST_NOW = "2026-12-22T00:30:00.000Z";
  const admin = bootAdmin(h);
  addUser(h, admin.token, { name: "Pat", email: "pat@example.com", storeRoles: { WPR: "team" } });
  addUser(h, admin.token, { name: "Brian", email: "brian@example.com", storeRoles: { WPR: "manager" } });
  return {
    h,
    admin,
    pat: login(h, "pat@example.com"),
    brian: login(h, "brian@example.com"),
  };
}

function appendTodo(h, fields) {
  const sheet = h.sheets.Todos;
  Object.keys(fields).forEach((name) => {
    if (sheet._rows[0].indexOf(name) === -1) sheet._rows[0].push(name);
  });
  const headers = sheet._rows[0];
  sheet.appendRow(headers.map((name) => (fields[name] == null ? "" : fields[name])));
}

test("Created line formats date, time, and creator with legacy fallbacks", () => {
  assert.equal(
    formatTodoCreatedLine({
      created_at: "2026-12-22T00:30:00.000Z",
      created_by_name: "Cassidy Hodgen",
    }),
    "Created Dec 21, 2026 · 6:30 PM by Cassidy Hodgen",
  );
  assert.equal(
    formatTodoCreatedLine({ createdAt: "2026-12-22T00:30:00.000Z" }),
    "Created Dec 21, 2026 · 6:30 PM",
  );
  assert.equal(
    formatTodoCreatedLine({ created_by_name: "Cassidy Hodgen" }),
    "Created by Cassidy Hodgen",
  );
  assert.equal(
    formatTodoCreatedLine({ assignedBy: "cassidy@example.com" }),
    "Created by cassidy@example.com",
  );
  assert.equal(formatTodoCreatedLine({}), "");
  assert.equal(formatTodoCreatedLine({ created_at: "", created_by_name: "" }), "");
  assert.equal(
    formatTodoCreatedLine({
      created_at: "undefined",
      created_by_name: "undefined",
      assignedBy: "null",
    }),
    "",
  );
  assert.equal(
    formatTodoCreatedLine({ created_at: "Invalid Date", created_by: "Invalid Date" }),
    "",
  );
  assert.equal(
    formatTodoCreatedLine({ created_at: "not-a-date", created_by_name: "  " }),
    "",
  );
  assert.doesNotMatch(
    formatTodoCreatedLine({ created_at: "undefined", created_by_name: "Cassidy Hodgen" }),
    /undefined|Invalid Date| by $/,
  );
  assert.equal(
    formatTodoCreatedLine({ scheduleId: "sch-1", created_at: "2026-12-22T00:30:00.000Z" }),
    "Created Dec 21, 2026 · 6:30 PM by System",
  );
});

test("To-Do cards place the Created line right above the due date", () => {
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  const start = app.indexOf("const createdLine = formatTodoCreatedLine(todo);");
  const due = app.indexOf("Due:", start);
  const created = app.indexOf("todo-created", start);
  assert.ok(start > 0, "card render should format the Created line");
  assert.ok(created > start && created < due, "Created line should sit with the due date metadata");
  assert.match(app, /created\.className = "muted todo-created"/);
  assert.match(app, /created\.textContent = createdLine/);
  assert.match(app, /meta\.className = "todo-card-meta"/);
  assert.match(app, /due\.className = "todo-card-due"/);
  const rule = css.match(/\.todo-created\s*\{([^}]+)\}/);
  assert.ok(rule, "missing .todo-created rule");
  assert.match(rule[1], /overflow-wrap:\s*anywhere/);
  assert.match(rule[1], /max-width:\s*100%/);
  assert.match(rule[1], /white-space:\s*normal/);
});

test("new To-Dos save an ISO timestamp and creator, and listMyTodos returns the resolved name", () => {
  const { h, admin, pat, brian } = setupPeople();
  const created = h.call({
    action: "createStandaloneTodo",
    token: brian.token,
    store: "WPR",
    title: "Restock lids",
    assignedTo: "pat@example.com",
    dueDate: "2026-12-30",
  });
  assert.equal(created.ok, true, created.message);
  assert.match(String(created.todo.created_at || created.todo.createdAt), /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(created.todo.created_by, "brian@example.com");
  assert.equal(created.todo.created_by_name, "Brian");

  const row = objectsFrom(h.sheets.Todos).find((todo) => todo.title === "Restock lids");
  assert.match(String(row.createdAt), /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(row.assignedBy, "brian@example.com");
  assert.equal(row.created_by, "brian@example.com");
  assert.equal(row.created_by_name, "Brian");

  const listed = h.call({ action: "listMyTodos", token: pat.token });
  const mine = listed.todos.find((todo) => todo.title === "Restock lids");
  assert.equal(mine.created_at, row.createdAt);
  assert.equal(mine.createdAt, row.createdAt);
  assert.equal(mine.created_by, "brian@example.com");
  assert.equal(mine.created_by_name, "Brian");
  assert.equal(
    formatTodoCreatedLine(mine),
    "Created Dec 21, 2026 · 6:30 PM by Brian",
  );

  const multi = h.call({
    action: "createStandaloneTodo",
    token: admin.token,
    stores: ["WPR"],
    title: "Wipe the glass",
    assignedTo: ["pat@example.com", "brian@example.com"],
    peopleMode: "everyone",
    dueDate: "2026-12-30",
  });
  assert.equal(multi.ok, true, multi.message);
  const copies = objectsFrom(h.sheets.Todos).filter((todo) => todo.title === "Wipe the glass");
  assert.ok(copies.length >= 1);
  copies.forEach((todo) => {
    assert.match(String(todo.createdAt), /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(todo.created_by, "cassidy@example.com");
    assert.equal(todo.created_by_name, "Cassidy Hodgen");
  });
});

test("legacy To-Dos resolve a creator from assignedBy and omit a blank Created line", () => {
  const { h, admin, pat } = setupPeople();
  appendTodo(h, {
    todoId: "legacy-stamp",
    title: "Legacy stamp",
    assignedTo: "pat@example.com",
    assignedBy: "cassidy@example.com",
    store: "WPR",
    dueDate: "2026-12-30",
    status: "todo",
    createdAt: "2026-12-22T00:30:00.000Z",
  });
  appendTodo(h, {
    todoId: "legacy-blank",
    title: "Legacy blank",
    assignedTo: "pat@example.com",
    store: "WPR",
    dueDate: "2026-12-30",
    status: "todo",
  });
  appendTodo(h, {
    todoId: "legacy-schedule",
    title: "Legacy schedule",
    assignedTo: "pat@example.com",
    store: "WPR",
    dueDate: "2026-12-30",
    status: "todo",
    createdAt: "2026-12-22T00:30:00.000Z",
    scheduleId: "sch-legacy",
    kind: "task",
  });

  const listed = h.call({ action: "listMyTodos", token: pat.token });
  const stamped = listed.todos.find((todo) => todo.todoId === "legacy-stamp");
  const blank = listed.todos.find((todo) => todo.todoId === "legacy-blank");
  const scheduled = listed.todos.find((todo) => todo.todoId === "legacy-schedule");
  assert.equal(stamped.created_by, "cassidy@example.com");
  assert.equal(stamped.created_by_name, "Cassidy Hodgen");
  assert.equal(formatTodoCreatedLine(stamped), "Created Dec 21, 2026 · 6:30 PM by Cassidy Hodgen");
  assert.equal(blank.created_at, "");
  assert.equal(blank.created_by, "");
  assert.equal(blank.created_by_name, "");
  assert.equal(formatTodoCreatedLine(blank), "");
  assert.equal(scheduled.created_by_name, "System");
  assert.equal(formatTodoCreatedLine(scheduled), "Created Dec 21, 2026 · 6:30 PM by System");

  const report = h.call({ action: "getPastDueReport", token: admin.token });
  assert.equal(report.ok, true, report.message);
  const reportRow = (report.items || []).find((item) => item.todoId === "legacy-stamp");
  assert.ok(reportRow);
  assert.equal(reportRow.created_by_name, "Cassidy Hodgen");
});

test("audit-generated and scheduled To-Dos keep a creator stamp", () => {
  const { h, admin, brian } = setupPeople();
  const template = h.call({
    action: "createTemplate",
    token: admin.token,
    name: "Walk",
    appliesTo: "RANCH",
  });
  const question = h.call({
    action: "addBuilderQuestion",
    token: admin.token,
    templateId: template.template.templateId,
    section: "Lobby",
    text: "Mats?",
    points: 5,
    type: "yesno",
    fullPointsAnswer: "yes",
    todoIfImperfect: "Fix mats",
  });
  const audit = h.call({
    action: "beginAudit",
    token: brian.token,
    templateId: template.template.templateId,
    store: "WPR",
  });
  h.call({
    action: "submitAuditAnswers",
    token: brian.token,
    auditId: audit.auditId,
    answers: [{ questionId: question.question.questionId, answer: "no", note: "torn" }],
  });
  const fromAudit = h.call({
    action: "createTodosFromReview",
    token: brian.token,
    auditId: audit.auditId,
    store: "WPR",
    todos: [{
      questionId: question.question.questionId,
      title: "Fix mats",
      assignedTo: "brian@example.com",
      dueDate: "2026-12-30",
    }],
  });
  assert.equal(fromAudit.ok, true, fromAudit.message);
  const auditRow = objectsFrom(h.sheets.Todos).find((todo) => todo.title === "Fix mats");
  assert.match(String(auditRow.createdAt), /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(auditRow.created_by, "brian@example.com");
  assert.equal(auditRow.created_by_name, "Brian");

  const saved = h.call({
    action: "saveSchedule",
    token: admin.token,
    kind: "task",
    title: "Opening list",
    stores: ["WPR"],
    assigneeEmail: "brian@example.com",
    frequency: "once",
    dueInDays: 0,
    startDate: "2026-12-21",
  });
  assert.equal(saved.ok, true, saved.message);
  const generated = h.call({ action: "generateSchedules", token: admin.token });
  assert.equal(generated.created, 1);
  const scheduled = objectsFrom(h.sheets.Todos).find((todo) => todo.title === "Opening list");
  assert.match(String(scheduled.createdAt), /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(scheduled.created_by, "cassidy@example.com");
  assert.equal(scheduled.created_by_name, "Cassidy Hodgen");

  const listed = h.call({ action: "listMyTodos", token: brian.token });
  const listedAudit = listed.todos.find((todo) => todo.title === "Fix mats");
  const listedSchedule = listed.todos.find((todo) => todo.title === "Opening list");
  assert.equal(listedAudit.created_by_name, "Brian");
  assert.equal(listedSchedule.created_by_name, "Cassidy Hodgen");
});
