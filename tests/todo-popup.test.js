import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom, keydown } from "./dom-harness.js";
import { maybeShowTodoPopup, resetTodoPopup, todoPopupRoute } from "../js/todo-popup.js";
import { confirmRecapLeave, maybeAutoOpenRecap, resetRecapAutoOpen } from "../js/daily-recap-auto-open.js";
import { routeFromHash, hashForRoute } from "../js/routes.js";

const me = { userId: "u1", email: "jordan@example.com", storeRoles: { WZ: "manager" } };
const pending = { todoId: "1", title: "Wipe counter", assignedTo: me.email, status: "todo", dueState: "today" };
const late = { todoId: "2", title: "Clean mats", assignedTo: me.email, status: "in_progress", dueState: "past" };
const tick = () => new Promise((r) => setTimeout(r, 0));
async function settle() { for (let i = 0; i < 8; i++) await tick(); }

function setup(o = {}) {
  resetTodoPopup();
  resetRecapAutoOpen();
  const doc = installDom();
  const calls = [];
  const went = [];
  let hash = o.hash == null ? "#/home" : o.hash;
  let todos = o.todos || [pending, Object.assign({}, pending, { todoId: "3" }), late];
  const t = { doc, calls, went };
  t.ctx = {
    user: o.user || me,
    viewingAs: o.viewingAs || null,
    doc,
    api: async (action) => {
      calls.push(action);
      if (o.fail) throw new Error("Offline");
      if (action === "getDailyRecapDue") return { ok: true, oldest: o.recap ? { store: "WZ", date: "2026-03-28" } : null };
      if (o.wait) await o.wait;
      return { ok: true, todos };
    },
    go: (route) => {
      went.push(route);
      hash = route.name === "daily-recap" ? "#/daily-recap" : hashForRoute(route);
      todoPopupRoute(t.ctx);
    },
    getHash: () => hash,
  };
  t.navigate = (next) => { hash = next; return todoPopupRoute(t.ctx); };
  t.setTodos = (next) => { todos = next; };
  t.hash = () => hash;
  return t;
}

test("past-due popup shows the count and opens To-Dos filtered to Past Due", async () => {
  const t = setup();
  assert.equal(await maybeShowTodoPopup(t.ctx, false), true);
  assert.equal(t.doc.getElementById("todoOpenTitle").textContent, "You have Past Due To-Do items.");
  assert.equal(t.doc.getElementById("todoOpenText").textContent, "3 open · 1 past due");
  const open = t.doc.getElementById("todoOpenGo");
  assert.equal(open.textContent, "Open To-Dos");
  assert.equal(open.className, "");
  assert.equal(t.doc.getElementById("todoOpenCancel").className, "secondary");
  open.click();
  assert.equal(t.doc.getElementById("todoOpenModal"), null);
  assert.deepEqual(t.went, [{ name: "mytodos", status: "past" }]);
  assert.equal(routeFromHash(t.hash()).status, "past");
});

test("pending popup opens all To-Dos, and Cancel closes it", async () => {
  let t = setup({ todos: [pending] });
  assert.equal(await maybeShowTodoPopup(t.ctx, false), true);
  assert.equal(t.doc.getElementById("todoOpenTitle").textContent, "You have pending To-Do items.");
  assert.equal(t.doc.getElementById("todoOpenText").textContent, "1 open");
  t.doc.getElementById("todoOpenGo").click();
  assert.deepEqual(t.went, [{ name: "mytodos", status: "all" }]);

  t = setup();
  await maybeShowTodoPopup(t.ctx, false);
  const cancel = t.doc.getElementById("todoOpenCancel");
  assert.equal(cancel.textContent, "Cancel");
  cancel.click();
  assert.equal(t.doc.getElementById("todoOpenModal"), null);
  assert.deepEqual(t.went, []);
  assert.equal(t.hash(), "#/home");

  t = setup();
  await maybeShowTodoPopup(t.ctx, false);
  keydown("Escape");
  assert.equal(t.doc.getElementById("todoOpenModal"), null);
});

test("popup shows once per open and again after a new sign-in", async () => {
  const t = setup();
  assert.equal(await maybeShowTodoPopup(t.ctx, false), true);
  assert.equal(await maybeShowTodoPopup(t.ctx, false), false);
  t.doc.getElementById("todoOpenCancel").click();
  await t.navigate("#/settings");
  await t.navigate("#/home");
  assert.equal(await maybeShowTodoPopup(t.ctx, false), false);
  assert.equal(t.doc.getElementById("todoOpenModal"), null);
  assert.equal(t.calls.length, 1);

  resetTodoPopup();
  assert.equal(await maybeShowTodoPopup(t.ctx, false), true);
  resetTodoPopup();
  assert.equal(t.doc.getElementById("todoOpenModal"), null);
});

test("only the person's own open assigned To-Dos trigger the popup, admins included", async () => {
  const admin = { email: "admin@example.com", admin: true, role: "admin" };
  const t = setup({
    user: admin,
    todos: [
      Object.assign({}, late, { assignedTo: "jordan@example.com" }),
      Object.assign({}, late, { assignedTo: "" }),
      Object.assign({}, late, { assignedTo: admin.email, status: "done" }),
    ],
  });
  assert.equal(await maybeShowTodoPopup(t.ctx, false), false);
  assert.equal(t.doc.getElementById("todoOpenModal"), null);
  const offline = setup({ fail: true });
  assert.equal(await maybeShowTodoPopup(offline.ctx, false), false);
});

test("popup is skipped in View As and on deep links", async () => {
  for (const o of [{ viewingAs: { userId: "x" } }, { hash: "#/todos" }, { hash: "#/daily-recap?store=WZ" }]) {
    const t = setup(o);
    assert.equal(await maybeShowTodoPopup(t.ctx, false), false);
    t.ctx.viewingAs = null;
    await t.navigate("#/home");
    assert.equal(await maybeShowTodoPopup(t.ctx, false), false);
    assert.equal(t.doc.getElementById("todoOpenModal"), null);
    assert.equal(t.calls.length, 0);
  }
});

test("popup does not appear if the person leaves Home, signs out, or enters View As while loading", async () => {
  for (const change of ["leave", "reset", "viewas"]) {
    let release;
    const wait = new Promise((r) => { release = r; });
    const t = setup({ wait });
    const run = maybeShowTodoPopup(t.ctx, false);
    await settle();
    if (change === "leave") await t.navigate("#/settings");
    if (change === "reset") resetTodoPopup();
    if (change === "viewas") t.ctx.viewingAs = { userId: "x" };
    release();
    assert.equal(await run, false, change);
    assert.equal(t.doc.getElementById("todoOpenModal"), null, change);
  }
  const t = setup();
  await maybeShowTodoPopup(t.ctx, false);
  t.ctx.viewingAs = { userId: "x" };
  await todoPopupRoute(t.ctx);
  assert.equal(t.doc.getElementById("todoOpenModal"), null);
});

test("Daily Recap auto-open goes first; the To-Do popup waits until the person is back Home", async () => {
  const t = setup({ recap: true });
  const recap = maybeAutoOpenRecap(t.ctx);
  assert.equal(await maybeShowTodoPopup(t.ctx, recap), false);
  assert.equal(await recap, true);
  assert.equal(t.hash(), "#/daily-recap");
  assert.equal(t.doc.getElementById("todoOpenModal"), null);
  assert.deepEqual(t.calls, ["getDailyRecapDue"]);

  const leaving = confirmRecapLeave("#/daily-recap", "#/settings", { doc: t.doc });
  await settle();
  if (t.doc.getElementById("drLaterYes")) t.doc.getElementById("drLaterYes").click();
  assert.equal(await leaving, true);

  // Going somewhere else first keeps waiting.
  assert.equal(await t.navigate("#/settings"), false);
  assert.equal(t.doc.getElementById("todoOpenModal"), null);

  // Counts are read again when they reach Home.
  t.setTodos([pending]);
  assert.equal(await t.navigate("#/home"), true);
  assert.equal(t.doc.getElementById("todoOpenTitle").textContent, "You have pending To-Do items.");
  t.doc.getElementById("todoOpenCancel").click();
  await t.navigate("#/daily-recap");
  assert.equal(await t.navigate("#/home"), false);
  assert.equal(t.doc.getElementById("todoOpenModal"), null);
});

test("popup shows right away when Daily Recap does not auto-open", async () => {
  const t = setup({ recap: false });
  assert.equal(await maybeShowTodoPopup(t.ctx, maybeAutoOpenRecap(t.ctx)), true);
  assert.deepEqual(t.calls, ["getDailyRecapDue", "listMyTodos"]);
  resetTodoPopup();
});

test("app starts the popup after the Daily Recap check and resets it with the same sessions", () => {
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /const recap = maybeAutoOpenRecap\([\s\S]*?maybeShowTodoPopup\(todoPopupContext\(user\), recap\)/);
  assert.equal((app.match(/resetRecapAutoOpen\(\);\s*resetTodoPopup\(\);/g) || []).length, 2);
  assert.match(app, /todoPopupRoute\(todoPopupContext\(state\.user\)\)/);
});
