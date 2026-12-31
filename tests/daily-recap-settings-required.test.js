// Admin closing-time settings and required Daily Recap fields, with made-up data.
import test from "node:test";
import assert from "node:assert/strict";
import { installDom } from "./dom-harness.js";
import { createHarness } from "./gas-harness.js";
import { renderSettings } from "../js/settings.js";
import { renderDailyRecapPage, resetDailyRecapPage, dailyRecapStillOpen } from "../js/daily-recap.js";
import { SAMPLE_DAY, colIndex, recapTabs } from "./daily-recap-fixture.js";

const plain = (x) => JSON.parse(JSON.stringify(x));
async function settle() { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); }

function setup(opts) {
  const o = opts || {};
  const h = createHarness();
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const login = (email) => h.call({ action: "login", email, password: email === "admin@example.com" ? "correct-horse" : "shared-secret" });
  const admin = login("admin@example.com").token;
  const person = (name, storeRoles) => {
    const email = name.toLowerCase().replace(/ /g, ".") + "@example.com";
    assert.equal(h.call({ action: "addUser", token: admin, name, email, storeRoles, password: "shared-secret", mustChangePassword: false }).ok, true);
    const session = login(email);
    return { token: session.token, user: session.user, email };
  };
  const fill = (key) => {
    if (key > "2026-04-01") return null;
    if (o.onlyToday && key !== "2026-04-01") return null;
    return Object.assign({}, SAMPLE_DAY, (o.extraDay || {}));
  };
  const wz = h.addExternalBook("req-wz", recapTabs("2026-03-29", fill, o.grid));
  const spz = h.addExternalBook("req-spz", recapTabs("2026-03-29", fill, o.grid));
  h.props.ZIGGIS_RECAP_SHEET_WZ = "req-wz";
  h.props.ZIGGIS_RECAP_SHEET_SPZ = "req-spz";
  const normalize = () => {
    [wz, spz].forEach((book) => Object.keys(book).forEach((tab) => {
      (book[tab]._rows || []).forEach((row) => row.forEach((v, i) => {
        if (typeof v === "string" && v.startsWith("'")) row[i] = v.slice(1);
      }));
    }));
  };
  const call = (who, action, body) => {
    const token = typeof who === "string" ? who : who.token;
    const res = h.call(Object.assign({ action, token }, body || {}));
    normalize();
    return res;
  };
  const mgr = person("Test Manager", { WZ: "manager" });
  const gm = person("Test General", { WZ: "gm", SPZ: "gm" });
  const cell = (row, day) => wz["3/29/26"]._rows[row - 1][colIndex(day)];
  return { h, admin, person, call, mgr, gm, cell, normalize };
}

test("admins see the default closing times and can save new ones", () => {
  const s = setup();
  const res = s.call(s.admin, "getDailyRecapClosingTimes");
  assert.equal(res.ok, true, res.message);
  assert.equal(res.timeZone, "America/Chicago");
  assert.deepEqual(plain(res.stores), [
    { store: "WZ", closingTime: "21:00", defaultTime: "21:00" },
    { store: "SPZ", closingTime: "18:00", defaultTime: "18:00" },
  ]);
  const saved = s.call(s.admin, "saveDailyRecapClosingTimes", { closingTimes: { WZ: "22:15", SPZ: "19:30" } });
  assert.equal(saved.ok, true, saved.message);
  assert.equal(s.h.props.ZIGGIS_RECAP_CLOSE_WZ, "22:15");
  assert.equal(s.h.props.ZIGGIS_RECAP_CLOSE_SPZ, "19:30");
  assert.deepEqual(plain(s.call(s.admin, "getDailyRecapClosingTimes").stores.map((x) => x.closingTime)), ["22:15", "19:30"]);
});

test("only admins can view or change closing times, and View As cannot", () => {
  const s = setup();
  for (const who of [s.mgr, s.gm]) {
    assert.equal(s.call(who, "getDailyRecapClosingTimes").error, "forbidden");
    assert.equal(s.call(who, "saveDailyRecapClosingTimes", { closingTimes: { WZ: "20:00" } }).error, "forbidden");
  }
  const viewAs = { role: "manager", stores: ["WZ"] };
  assert.equal(s.call(s.admin, "saveDailyRecapClosingTimes", { closingTimes: { WZ: "20:00" }, viewAs }).error, "view-as-readonly");
  assert.equal(s.h.call({ action: "saveDailyRecapClosingTimes", closingTimes: { WZ: "20:00" } }).ok, false);
  assert.equal(s.h.props.ZIGGIS_RECAP_CLOSE_WZ, undefined);
});

test("closing times must be HH:mm for a Daily Recap store, and a bad value saves nothing", () => {
  const s = setup();
  for (const bad of ["", "24:00", "18:60", "9:00", "18:00:00", "6:00 PM", " 18:00", "18:00\n", 1800, null]) {
    const res = s.call(s.admin, "saveDailyRecapClosingTimes", { closingTimes: { WZ: "20:00", SPZ: bad } });
    assert.equal(res.error, "bad-request", JSON.stringify(bad));
  }
  assert.equal(s.call(s.admin, "saveDailyRecapClosingTimes", { closingTimes: { WZ: "20:00", WPR: "20:00" } }).error, "bad-request");
  assert.equal(s.call(s.admin, "saveDailyRecapClosingTimes", {}).error, "bad-request");
  assert.equal(s.call(s.admin, "saveDailyRecapClosingTimes", { closingTimes: {} }).error, "bad-request");
  assert.equal(s.call(s.admin, "saveDailyRecapClosingTimes", { closingTimes: [] }).error, "bad-request");
  assert.equal(s.h.props.ZIGGIS_RECAP_CLOSE_WZ, undefined);
  assert.equal(s.h.props.ZIGGIS_RECAP_CLOSE_SPZ, undefined);
});

test("the auto-open uses each store's default, then the time an admin saved", () => {
  const s = setup({ onlyToday: true });
  const at = (utc) => {
    s.h.context.B6_TEST_NOW = utc;
    const token = s.h.call({ action: "login", email: s.gm.email, password: "shared-secret" }).token;
    return token;
  };
  let token = at("2026-04-01T22:59:00.000Z"); // 5:59 PM Chicago
  assert.deepEqual(plain(s.call(token, "getDailyRecapDue").due), []);
  s.h.context.B6_TEST_NOW = "2026-04-01T23:00:00.000Z"; // 6:00 PM
  assert.deepEqual(plain(s.call(token, "getDailyRecapDue").due), [{ store: "SPZ", date: "2026-04-01" }]);

  const admin = s.h.call({ action: "login", email: "admin@example.com", password: "correct-horse" }).token;
  assert.equal(s.call(admin, "saveDailyRecapClosingTimes", { closingTimes: { WZ: "19:00", SPZ: "20:00" } }).ok, true);
  assert.deepEqual(plain(s.call(token, "getDailyRecapDue").due), []);
  s.h.context.B6_TEST_NOW = "2026-04-02T00:00:00.000Z"; // 7:00 PM
  assert.deepEqual(plain(s.call(token, "getDailyRecapDue").due), [{ store: "WZ", date: "2026-04-01" }]);
  s.h.context.B6_TEST_NOW = "2026-04-02T01:00:00.000Z"; // 8:00 PM
  assert.deepEqual(plain(s.call(token, "getDailyRecapDue").due), [
    { store: "WZ", date: "2026-04-01" },
    { store: "SPZ", date: "2026-04-01" },
  ]);

  s.h.props.ZIGGIS_RECAP_CLOSE_WZ = "";
  delete s.h.props.ZIGGIS_RECAP_CLOSE_SPZ;
  assert.deepEqual(plain(s.call(token, "getDailyRecapDue").closingTimes), { WZ: "21:00", SPZ: "18:00" });
});

test("a newly added Daily Recap store appears in the admin settings", () => {
  const s = setup();
  const c = s.h.context;
  c.ZIGGIS_STORES.push("FT");
  try {
    c.RECAP_DEFAULT_CLOSING_.FT = "20:30";
    const stores = plain(s.call(s.admin, "getDailyRecapClosingTimes").stores);
    assert.deepEqual(stores[2], { store: "FT", closingTime: "20:30", defaultTime: "20:30" });
    assert.equal(s.call(s.admin, "saveDailyRecapClosingTimes", { closingTimes: { FT: "21:30" } }).ok, true);
    assert.equal(s.h.props.ZIGGIS_RECAP_CLOSE_FT, "21:30");
  } finally {
    c.ZIGGIS_STORES.pop();
    delete c.RECAP_DEFAULT_CLOSING_.FT;
  }
});

test("saving is blocked without a valid counted deposit", () => {
  const s = setup();
  const base = { store: "WZ", date: "2026-03-31", notes: "Example win." };
  for (const extra of [{}, { countedDeposit: "" }, { countedDeposit: null }, { countedDeposit: -1 }, { countedDeposit: "abc" }]) {
    const res = s.call(s.mgr, "saveDailyRecapNotes", Object.assign({}, base, extra));
    assert.equal(res.error, "bad-request", JSON.stringify(extra));
  }
  assert.equal(s.cell(17, 2), "");
  assert.equal(s.cell(18, 2), "");
});

test("a matching counted deposit is saved and completes the recap for everyone", () => {
  const s = setup();
  const base = { store: "WZ", date: "2026-03-31" };
  // Notes written straight into the sheet do not finish a day without a deposit.
  s.h.context.recapForgetStatus_("WZ");
  const book = s.call(s.mgr, "getDailyRecap", base);
  assert.equal(book.needsReview, true);

  const saved = s.call(s.mgr, "saveDailyRecapNotes", Object.assign({ countedDeposit: 200, notes: "Example win." }, base));
  assert.equal(saved.ok, true, saved.message);
  assert.equal(saved.figures.countedDeposit, 200);
  const again = s.call(s.gm, "getDailyRecap", base);
  assert.equal(again.figures.countedDeposit, 200);
  assert.equal(again.figures.countedSource, "saved");
  assert.equal(again.varianceText, "");
  assert.equal(again.needsReview, false);
  assert.equal(s.call(s.gm, "getDailyRecapDue").due.some((d) => d.store === "WZ" && d.date === base.date), false);
  assert.equal(s.call(s.mgr, "getDailyRecapStatus").pending.some((p) => p.date === base.date), false);

  // Updating the notes can reuse the saved deposit.
  assert.equal(s.call(s.gm, "saveDailyRecapNotes", Object.assign({ notes: "Another example." }, base)).ok, true);
});

test("notes without a deposit still need review and still auto-open", () => {
  const s = setup();
  // Write the state an older version of the app could leave behind.
  const ctx = s.h.context.recapBook_("WZ");
  const day = s.h.context.recapDay_(ctx, "2026-03-31");
  const sheet = s.h.context.recapWeek_(ctx, "2026-03-31").sheet;
  sheet.getRange(17, day.column).setValue("Existing example note");
  s.normalize();
  assert.equal(s.call(s.mgr, "getDailyRecap", { store: "WZ", date: "2026-03-31" }).needsReview, true);
  assert.deepEqual(plain(s.call(s.mgr, "getDailyRecapStatus").pending), [
    { store: "WZ", date: "2026-03-31" },
    { store: "WZ", date: "2026-04-01" },
  ]);
  assert.equal(s.call(s.mgr, "getDailyRecapDue").due.some((d) => d.date === "2026-03-31"), true);
});

test("a mismatch must also be answered, and correcting the deposit keeps the saved amount", () => {
  const s = setup();
  const base = { store: "WZ", date: "2026-03-31" };
  assert.equal(s.call(s.mgr, "saveDailyRecapNotes", Object.assign({ countedDeposit: 180, notes: "Example win." }, base)).ok, true);
  let day = s.call(s.mgr, "getDailyRecap", base);
  assert.equal(day.needsReview, true);
  assert.equal(day.figures.countedDeposit, 180);
  assert.ok(s.call(s.mgr, "getDailyRecapStatus").pending.some((p) => p.store === base.store && p.date === base.date));

  const answer = s.call(s.mgr, "saveDailyRecapVariance", Object.assign({
    countedDeposit: 180, previous: day.varianceText,
    resolutions: [{ kind: "deposit", choice: "counted", explanation: "Example shortage." }],
  }, base));
  assert.equal(answer.ok, true, answer.message);
  day = s.call(s.gm, "getDailyRecap", base);
  assert.equal(day.needsReview, false);
  assert.match(day.varianceText, /^Deposit variance:/);
  assert.match(s.cell(18, 2), /^Bank \/ Counted Deposit: \$180\.00\n\nDeposit variance:/);

  assert.equal(s.call(s.mgr, "saveDailyRecapNotes", Object.assign({ countedDeposit: 200, notes: "Example win." }, base)).ok, true);
  day = s.call(s.gm, "getDailyRecap", base);
  assert.equal(day.figures.countedDeposit, 200);
  assert.match(day.varianceText, /Example shortage/);
  assert.equal(day.needsReview, false);
});

test("deposits already on the sheet and a zero deposit count as entered", () => {
  const s = setup({ grid: { extra: ["Bank / Counted Deposit:"] }, extraDay: { 19: 200 } });
  const res = s.call(s.mgr, "saveDailyRecapNotes", { store: "WZ", date: "2026-03-31", notes: "Example win." });
  assert.equal(res.ok, true, res.message);
  assert.equal(s.cell(18, 2), "");

  const z = setup();
  const zero = z.call(z.mgr, "saveDailyRecapNotes", { store: "WZ", date: "2026-03-31", countedDeposit: 0, notes: "Example win." });
  assert.equal(zero.ok, true, zero.message);
  const day = z.call(z.mgr, "getDailyRecap", { store: "WZ", date: "2026-03-31" });
  assert.equal(day.figures.countedDeposit, 0);
  assert.equal(day.needsReview, true); // zero differs from Revel cash, so it needs an answer
});

function memory() {
  const data = new Map();
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: (k) => { data.delete(k); } };
}

test("admins edit closing times from Settings; other people do not see the card", async () => {
  const doc = installDom();
  const s = setup();
  const calls = [];
  const apiFor = (who) => async (action, payload) => {
    calls.push(action);
    if (action !== "getDailyRecapClosingTimes" && action !== "saveDailyRecapClosingTimes") return {};
    const res = s.call(who, action, payload);
    if (!res.ok) throw new Error(res.message);
    return res;
  };
  const root = doc.createElement("div");
  doc.body.appendChild(root);
  const adminUser = { role: "admin", admin: true, userId: "a", name: "Test Admin" };
  renderSettings(root, { user: s.gm.user, stores: [], storage: memory(), api: apiFor(s.gm), section: "daily-recap" });
  assert.equal(doc.getElementById("settings-recap-closing"), null);
  renderSettings(root, { user: adminUser, stores: [], storage: memory(), viewingAs: {}, api: apiFor(s.admin), section: "daily-recap" });
  assert.equal(doc.getElementById("settings-recap-closing"), null);
  assert.equal(calls.includes("getDailyRecapClosingTimes"), false);

  renderSettings(root, { user: adminUser, stores: [], storage: memory(), api: apiFor(s.admin), section: "daily-recap" });
  await settle();
  assert.ok(doc.getElementById("settings-recap-closing"));
  assert.equal(doc.getElementById("recapClosing-WZ").value, "21:00");
  assert.equal(doc.getElementById("recapClosing-SPZ").value, "18:00");

  doc.getElementById("recapClosing-SPZ").value = "";
  doc.getElementById("recapClosingSave").click();
  await settle();
  assert.match(doc.getElementById("recapClosingStatus").textContent, /Enter a valid closing time/);
  assert.equal(calls.includes("saveDailyRecapClosingTimes"), false);

  doc.getElementById("recapClosing-SPZ").value = "19:00";
  doc.getElementById("recapClosingSave").click();
  await settle();
  assert.equal(s.h.props.ZIGGIS_RECAP_CLOSE_SPZ, "19:00");
  assert.match(doc.getElementById("recapClosingStatus").textContent, /Saved.*7:00 PM/);
});

test("the recap page blocks saving without a deposit and keeps the leave prompt until it is saved", async () => {
  const doc = installDom();
  resetDailyRecapPage();
  const s = setup();
  const calls = [];
  const root = doc.createElement("div");
  root.id = "dailyRecapRoot";
  doc.body.appendChild(root);
  const api = async (action, payload) => {
    calls.push(action);
    const res = s.call(s.mgr, action, payload);
    if (!res.ok) throw new Error(res.message);
    return res;
  };
  const target = { store: "WZ", date: "2026-03-31" };
  await renderDailyRecapPage(root, Object.assign({ name: "daily-recap" }, target), { user: s.mgr.user, api });
  doc.getElementById("drNotes").value = "Example win.";
  doc.getElementById("drNotesSave").click();
  await settle();
  assert.match(doc.getElementById("drNotesError").textContent, /Enter the bank or counted deposit/);
  assert.equal(calls.includes("saveDailyRecapNotes"), false);

  const counted = doc.getElementById("drCounted");
  counted.value = "180";
  counted.dispatchEvent({ type: "input" });
  assert.equal(dailyRecapStillOpen(target), true);
  doc.getElementById("drNotesSave").click();
  await settle();
  assert.equal(dailyRecapStillOpen(target), true);
  assert.equal(doc.getElementById("drCounted").value, "180");
  assert.match(doc.getElementById("drNotesOk").textContent, /Answer any mismatch/);

  const corrected = doc.getElementById("drCounted");
  corrected.value = "200";
  corrected.dispatchEvent({ type: "input" });
  assert.equal(dailyRecapStillOpen(target), true);
  doc.getElementById("drNotesSave").click();
  await settle();
  assert.equal(dailyRecapStillOpen(target), false);
});
