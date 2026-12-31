// Headless Daily Recap page wired to the backend harness with made-up data.
import test from "node:test";
import assert from "node:assert/strict";
import { installDom } from "./dom-harness.js";
import { createHarness } from "./gas-harness.js";
import { renderDailyRecapPage, resetDailyRecapPage, refreshRecapIndicator } from "../js/daily-recap.js";
import { SAMPLE_DAY, colIndex, recapTabs } from "./daily-recap-fixture.js";

const tick = () => new Promise((r) => setTimeout(r, 0));
async function settle() { for (let i = 0; i < 5; i++) await tick(); }

function setup() {
  const doc = installDom();
  resetDailyRecapPage();
  const h = createHarness();
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const admin = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" }).token;
  h.call({ action: "addUser", token: admin, name: "Test Manager", email: "mgr@example.com", storeRoles: { WZ: "manager" }, password: "shared-secret", mustChangePassword: false });
  const session = h.call({ action: "login", email: "mgr@example.com", password: "shared-secret" });
  const fill = (key) => (key < "2026-04-01" ? Object.assign({}, SAMPLE_DAY, key === "2026-03-31" ? { 15: 1600 } : {}) : null);
  const wz = h.addExternalBook("ui-wz", recapTabs("2026-03-29", fill));
  h.addExternalBook("ui-spz", recapTabs("2026-03-29", fill));
  h.props.ZIGGIS_RECAP_SHEET_WZ = "ui-wz";
  h.props.ZIGGIS_RECAP_SHEET_SPZ = "ui-spz";
  const rows = wz["3/29/26"]._rows;
  const calls = [];
  const apiFor = (token) => async (action, payload) => {
    calls.push(action);
    const res = h.call(Object.assign({ action, token }, payload));
    // Sheets hides the apostrophe that keeps text plain.
    rows.forEach((row) => row.forEach((v, i) => { if (typeof v === "string" && v.startsWith("'")) row[i] = v.slice(1); }));
    if (!res.ok) { const err = new Error(res.message); err.code = res.error; throw err; }
    return res;
  };
  const nav = doc.createElement("a");
  nav.setAttribute("data-nav", "daily-recap");
  nav.textContent = "Daily Recap";
  const toggle = doc.createElement("button");
  toggle.id = "navToggle";
  const root = doc.createElement("div");
  root.id = "dailyRecapRoot";
  doc.body.append(nav, toggle, root);
  const $ = (id) => doc.getElementById(id);
  const fire = (node, type) => node.dispatchEvent({ type, target: node, preventDefault() {}, stopPropagation() {} });
  return { doc, root, nav, toggle, rows, calls, $, fire, mgr: { user: session.user, api: apiFor(session.token) }, admin: { user: { role: "admin", admin: true, userId: "a" }, api: apiFor(admin) } };
}

test("a store manager lands on yesterday's recap", async () => {
  const t = setup();
  await renderDailyRecapPage(t.root, { name: "daily-recap" }, t.mgr);
  assert.equal(t.$("drDate").value, "2026-03-31");
  assert.equal(t.$("drChangeStore"), null);
  assert.match(t.$("drSales").textContent, /\$1,600\.00/);
  assert.match(t.$("drSales").textContent, /-20% vs 4-wk avg \$2,000\.00/);
  assert.match(t.$("drTimers").textContent, /1:30/);
  assert.match(t.$("drCash").textContent, /Revel Cash Total\$200\.00/);
  assert.equal(t.$("drVariance"), null);
  t.$("drPrev").click();
  await settle();
  assert.equal(t.$("drDate").value, "2026-03-30");
  const date = t.$("drDate");
  date.value = "2026-03-29";
  t.fire(date, "change");
  await settle();
  assert.match(t.root.textContent, /Sunday, Mar 29, 2026/);
});

test("multi-store users pick a store", async () => {
  const t = setup();
  await renderDailyRecapPage(t.root, { name: "daily-recap" }, t.admin);
  const picks = t.root.querySelectorAll(".dr-store");
  assert.deepEqual(picks.map((p) => p.getAttribute("data-recap-store")), ["WZ", "SPZ"]);
  assert.match(picks[0].textContent, /Needs review/);
  picks[1].click();
  await settle();
  assert.match(t.root.textContent, /St\. Peters/);
  assert.ok(t.$("drChangeStore"));
});

test("nudges pre-fill and notes save to row 17", async () => {
  const t = setup();
  await refreshRecapIndicator(t.mgr.user, t.mgr.api);
  assert.equal(t.nav.getAttribute("data-menu-indicator"), "1");
  assert.equal(t.toggle.getAttribute("data-menu-indicator"), "1");
  await renderDailyRecapPage(t.root, {}, t.mgr);
  const nudges = t.root.querySelectorAll(".dr-nudge");
  assert.ok(nudges.length >= 2 && nudges.length <= 3);
  assert.equal(nudges[0].getAttribute("data-nudge"), "sales-down");
  t.$("drNotesSave").click();
  assert.equal(t.$("drNotesError").hidden, false);
  nudges[0].click();
  assert.match(t.$("drNotes").value, /^Sales down 20%/);
  t.$("drNotes").value += "rain all morning";
  t.$("drCounted").value = "200";
  t.fire(t.$("drCounted"), "input");
  t.$("drNotesSave").click();
  await settle();
  assert.equal(t.rows[16][colIndex(2)], "Sales down 20% vs. 4-week average: rain all morning");
  assert.equal(t.$("drNotesOk").hidden, false);
  assert.match(t.$("drNotesOk").textContent, /Notes saved/);
  assert.equal(t.nav.getAttribute("data-menu-indicator"), null);
  await renderDailyRecapPage(t.root, {}, t.mgr);
  assert.equal(t.$("drNotes").value, "Sales down 20% vs. 4-week average: rain all morning");
  assert.match(t.$("drNotesState").textContent, /Saved on the sheet/);
});

test("a deposit mismatch requires a choice and explanation before row 18 is written", async () => {
  const t = setup();
  await renderDailyRecapPage(t.root, {}, t.mgr);
  const counted = t.$("drCounted");
  counted.value = "200";
  t.fire(counted, "input");
  assert.equal(t.$("drVariance"), null);
  assert.match(t.$("drCashSummary").textContent, /matches/);
  counted.value = "185";
  t.fire(counted, "input");
  assert.match(t.$("drVariance").textContent, /Variance Check Required/);
  assert.equal(t.root.querySelector(".dr-nudge").getAttribute("data-nudge"), "deposit-variance");
  t.$("drVarianceSave").click();
  assert.match(t.$("drVarianceError").textContent, /Choose which figure is correct\. Write an explanation\./);
  const radio = t.root.querySelectorAll('input[type="radio"]').find((r) => r.value === "other") || t.root.querySelectorAll("input").find((r) => r.value === "other");
  radio.checked = true;
  t.fire(radio, "change");
  assert.equal(t.$("drCorrected-deposit").parentElement.hidden, false);
  t.$("drCorrected-deposit").value = "190";
  t.$("drVarianceSave").click();
  assert.match(t.$("drVarianceError").textContent, /Write an explanation/);
  assert.equal(t.calls.includes("saveDailyRecapVariance"), false);
  t.$("drExplain-deposit").value = "Recounted the drawer.";
  t.$("drVarianceSave").click();
  await settle();
  const saved = t.rows[17][colIndex(2)];
  assert.match(saved, /Correct figure: Other \/ Corrected Figure \(\$190\.00\)/);
  assert.match(saved, /Explanation: Recounted the drawer\./);
  assert.match(saved, /Resolved by: Test Manager/);
  assert.ok(t.$("drVarianceSaved"));
  assert.match(t.$("drVarianceOk").textContent, /saved/);
  await renderDailyRecapPage(t.root, {}, t.mgr);
  assert.ok(t.$("drVarianceSaved"));
  t.$("drVarianceEdit").click();
  assert.equal(t.$("drExplain-deposit").value, "Recounted the drawer.");
});

test("viewing as someone else cannot save, and errors can be retried", async () => {
  const t = setup();
  await renderDailyRecapPage(t.root, {}, Object.assign({ viewingAs: {} }, t.mgr));
  assert.equal(t.$("drNotesSave").disabled, true);
  assert.equal(t.$("drCounted"), null);
  await renderDailyRecapPage(t.root, {}, { user: t.mgr.user, api: async () => { throw new Error("Offline"); } });
  assert.match(t.root.textContent, /Offline/);
  assert.match(t.root.textContent, /Try again/);
  resetDailyRecapPage();
  assert.equal(t.root.textContent, "");
});
