// Daily Recap auto-open decisions and the "Do this recap later?" prompt.
import test from "node:test";
import assert from "node:assert/strict";
import { installDom } from "./dom-harness.js";
import { createHarness } from "./gas-harness.js";
import {
  LATER_FINISH, LATER_TITLE, LATER_YES, askRecapLater, confirmRecapLeave, isPlainLanding,
  maybeAutoOpenRecap, recapAutoOpenState, recapAutoOpenStores, recapLeaveGuardActive, resetRecapAutoOpen,
} from "../js/daily-recap-auto-open.js";
import { renderDailyRecapPage, resetDailyRecapPage } from "../js/daily-recap.js";
import { SAMPLE_DAY, recapTabs } from "./daily-recap-fixture.js";

const tick = () => new Promise((r) => setTimeout(r, 0));
async function settle() { for (let i = 0; i < 8; i++) await tick(); }

test("only GMs and AMs at Ziggi's stores are auto-opened", () => {
  assert.deepEqual(recapAutoOpenStores({ storeRoles: { WZ: "manager" } }), ["WZ"]);
  assert.deepEqual(recapAutoOpenStores({ storeRoles: { SPZ: "gm", WZ: "gm" } }), ["WZ", "SPZ"]);
  assert.deepEqual(recapAutoOpenStores({ storeRoles: { WZ: "trainer" } }), []);
  assert.deepEqual(recapAutoOpenStores({ storeRoles: { WPR: "gm", CPR: "manager" } }), []);
  assert.deepEqual(recapAutoOpenStores({ admin: true, role: "admin" }), []);
  assert.deepEqual(recapAutoOpenStores(null), []);
});

test("only a plain Home landing counts as opening the app", () => {
  ["", "#", "#/", "#/home", "#/login"].forEach((h) => assert.equal(isPlainLanding(h), true, h));
  ["#/todos", "#/daily-recap", "#/daily-recap?store=WZ", "#/settings", "#/mytodos"].forEach((h) => assert.equal(isPlainLanding(h), false, h));
});

function ctxFor(opts) {
  const o = opts || {};
  const calls = [];
  const went = [];
  let hash = o.hash == null ? "#/home" : o.hash;
  return {
    calls, went,
    setHash: (h) => { hash = h; },
    ctx: {
      user: o.user || { userId: "u1", storeRoles: { WZ: "manager" } },
      viewingAs: o.viewingAs || null,
      doc: o.doc,
      api: async (action) => { calls.push(action); if (o.fail) throw new Error("Offline"); return o.res || { ok: true, oldest: { store: "WZ", date: "2026-03-28" } }; },
      go: (route) => { went.push(route); hash = "#/daily-recap?store=" + route.store + "&date=" + route.date; },
      getHash: () => hash,
    },
  };
}

test("a manager with a missing recap is taken to the oldest one, once per open", async () => {
  resetRecapAutoOpen();
  const t = ctxFor();
  assert.equal(await maybeAutoOpenRecap(t.ctx), true);
  assert.deepEqual(t.went, [{ name: "daily-recap", store: "WZ", date: "2026-03-28" }]);
  assert.equal(await maybeAutoOpenRecap(t.ctx), false);
  assert.equal(t.calls.length, 1);
  assert.equal(recapLeaveGuardActive(), true);
});

test("no auto-open for View As, admins, deep links, or when nothing is due", async () => {
  resetRecapAutoOpen();
  let t = ctxFor({ viewingAs: { userId: "x" } });
  assert.equal(await maybeAutoOpenRecap(t.ctx), false);
  assert.equal(t.calls.length, 0);
  resetRecapAutoOpen();
  t = ctxFor({ user: { admin: true, role: "admin" } });
  assert.equal(await maybeAutoOpenRecap(t.ctx), false);
  assert.equal(t.calls.length, 0);
  resetRecapAutoOpen();
  t = ctxFor({ hash: "#/todos" });
  assert.equal(await maybeAutoOpenRecap(t.ctx), false);
  assert.equal(t.calls.length, 0);
  resetRecapAutoOpen();
  t = ctxFor({ res: { ok: true, oldest: null } });
  assert.equal(await maybeAutoOpenRecap(t.ctx), false);
  assert.equal(t.went.length, 0);
  resetRecapAutoOpen();
  t = ctxFor({ fail: true });
  assert.equal(await maybeAutoOpenRecap(t.ctx), false);
});

test("it does not pull a manager away if they already left Home", async () => {
  resetRecapAutoOpen();
  const t = ctxFor();
  const pending = maybeAutoOpenRecap(t.ctx);
  t.setHash("#/todos");
  assert.equal(await pending, false);
  assert.equal(t.went.length, 0);
});

test("the prompt offers Finish now and Yes, I'll do it later", async () => {
  const doc = installDom();
  let answer = askRecapLater(doc);
  const modal = doc.getElementById("drLaterModal");
  assert.equal(doc.getElementById("drLaterTitle").textContent, LATER_TITLE);
  assert.equal(LATER_TITLE, "Do this recap later?");
  assert.equal(doc.getElementById("drLaterFinish").textContent, LATER_FINISH);
  assert.equal(doc.getElementById("drLaterYes").textContent, LATER_YES);
  doc.getElementById("drLaterFinish").click();
  assert.equal(await answer, false);
  assert.equal(doc.getElementById("drLaterModal"), null);
  answer = askRecapLater(doc);
  doc.getElementById("drLaterYes").click();
  assert.equal(await answer, true);
});

function pageSetup() {
  const doc = installDom();
  resetDailyRecapPage();
  const h = createHarness();
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const admin = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" }).token;
  h.call({ action: "addUser", token: admin, name: "Test Manager", email: "mgr@example.com", storeRoles: { WZ: "manager" }, password: "shared-secret", mustChangePassword: false });
  const session = h.call({ action: "login", email: "mgr@example.com", password: "shared-secret" });
  const fill = (key) => (key < "2026-04-01" ? Object.assign({}, SAMPLE_DAY) : null);
  h.addExternalBook("auto-wz", recapTabs("2026-03-29", fill));
  h.addExternalBook("auto-spz", recapTabs("2026-03-29", fill));
  h.props.ZIGGIS_RECAP_SHEET_WZ = "auto-wz";
  h.props.ZIGGIS_RECAP_SHEET_SPZ = "auto-spz";
  const api = async (action, payload) => {
    const res = h.call(Object.assign({ action, token: session.token }, payload));
    if (!res.ok) { const err = new Error(res.message); err.code = res.error; throw err; }
    return res;
  };
  const root = doc.createElement("div");
  root.id = "dailyRecapRoot";
  doc.body.appendChild(root);
  return { doc, root, ctx: { user: session.user, api, viewingAs: null } };
}

test("leaving an unfinished auto-opened recap asks first, and Later lasts for this open", async () => {
  const p = pageSetup();
  resetRecapAutoOpen();
  const t = ctxFor({ doc: p.doc, res: await p.ctx.api("getDailyRecapDue", {}) });
  assert.equal(t.ctx && (await maybeAutoOpenRecap(Object.assign({}, t.ctx, { api: p.ctx.api }))), true);
  const target = recapAutoOpenState().target;
  assert.ok(target && target.store === "WZ");
  await renderDailyRecapPage(p.root, { name: "daily-recap", store: target.store, date: target.date }, p.ctx);
  await settle();

  // Finish now keeps them on the recap.
  let leaving = confirmRecapLeave("#/daily-recap?store=WZ&date=" + target.date, "#/home", { doc: p.doc });
  await settle();
  assert.ok(p.doc.getElementById("drLaterModal"));
  p.doc.getElementById("drLaterFinish").click();
  assert.equal(await leaving, false);

  // Moving between recap days is not leaving.
  assert.equal(await confirmRecapLeave("#/daily-recap", "#/daily-recap?store=WZ&date=2026-03-30", { doc: p.doc }), true);

  // Yes, I'll do it later lets them go, and does not ask again this open.
  leaving = confirmRecapLeave("#/daily-recap", "#/todos", { doc: p.doc });
  await settle();
  p.doc.getElementById("drLaterYes").click();
  assert.equal(await leaving, true);
  assert.equal(recapLeaveGuardActive(), false);
  assert.equal(await confirmRecapLeave("#/daily-recap", "#/home", { doc: p.doc }), true);
  assert.equal(p.doc.getElementById("drLaterModal"), null);

  // Coming back to the recap by hand and leaving is not held either.
  t.setHash("#/home");
  assert.equal(await maybeAutoOpenRecap(t.ctx), false);
});

test("a finished recap can be left without the prompt", async () => {
  const p = pageSetup();
  resetRecapAutoOpen();
  const due = await p.ctx.api("getDailyRecapDue", {});
  const t = ctxFor({ doc: p.doc });
  await maybeAutoOpenRecap(Object.assign({}, t.ctx, { api: p.ctx.api }));
  const target = recapAutoOpenState().target;
  assert.deepEqual(target, { store: due.oldest.store, date: due.oldest.date });
  await renderDailyRecapPage(p.root, { name: "daily-recap", store: target.store, date: target.date }, p.ctx);
  await settle();
  p.doc.getElementById("drNotes").value = "Example win for the team.";
  p.doc.getElementById("drCounted").value = "200";
  p.doc.getElementById("drCounted").dispatchEvent({ type: "input" });
  p.doc.getElementById("drNotesSave").click();
  await settle();
  assert.equal(await confirmRecapLeave("#/daily-recap", "#/home", { doc: p.doc }), true);
  assert.equal(p.doc.getElementById("drLaterModal"), null);
  assert.equal(recapLeaveGuardActive(), false);
});
