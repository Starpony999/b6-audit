import test from "node:test";
import assert from "node:assert/strict";
import { createHarness, objectsFrom } from "./gas-harness.js";
import { scheduleSlots } from "../js/log-rules.js";

const MORNING = "2026-12-15T14:00:00.000Z"; // 8:00 AM Chicago
const LATE = "2026-12-15T17:00:00.000Z"; // 11:00 AM Chicago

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

function at(h, iso) {
  h.context.B6_TEST_NOW = iso;
}

function templateNamed(list, name) {
  const found = (list.templates || []).find((item) => item.name === name);
  assert.ok(found, name);
  return found;
}

function answersFor(items, fill) {
  return items.map((item) => Object.assign({ itemId: item.itemId }, fill(item)));
}

test("starter checklists match the brands and the line-check windows", () => {
  const h = createHarness();
  at(h, MORNING);
  const admin = bootAdmin(h);
  h.call({ action: "ensureSchema", token: admin.token });
  const list = h.call({ action: "listLogTemplates", token: admin.token });
  assert.equal(list.ok, true, list.message);
  assert.deepEqual(list.templates.map((item) => item.seedKey).sort(), [
    "ranch-closing", "ranch-opening", "ranch-temps", "ranch-waste",
    "ziggis-closing", "ziggis-opening", "ziggis-temps", "ziggis-waste",
  ]);
  const opening = templateNamed(list, "Pizza Ranch Opening");
  assert.equal(opening.appliesTo, "RANCH");
  assert.equal(opening.kind, "opening");
  assert.equal(opening.dueTime, "10:00");
  assert.ok(opening.items.length >= 4);
  const temps = templateNamed(list, "Buffet / Line Temps");
  assert.equal(temps.kind, "temp");
  assert.equal(temps.items.find((item) => item.label === "Pizza hot hold").minF, 135);
  assert.equal(temps.items.find((item) => item.label === "Salad bar").maxF, 41);
  assert.deepEqual(
    scheduleSlots(temps).map((slot) => slot.label),
    ["10:00 AM–12:00 PM", "12:00 PM–2:00 PM", "2:00 PM–4:00 PM", "4:00 PM–6:00 PM", "6:00 PM–8:00 PM"],
  );
  const fridge = templateNamed(list, "Fridge Temps");
  assert.equal(fridge.appliesTo, "ZIGGIS");
  assert.equal(fridge.items.find((item) => item.label === "Freezer").maxF, 0);
  assert.equal(scheduleSlots(fridge).length, 3);
  const waste = templateNamed(list, "Pizza Ranch Food Waste");
  assert.equal(waste.items.find((item) => item.label === "Pizza").costPerUnit, 2.5);
  assert.equal(waste.items.find((item) => item.label === "Pizza").unit, "slice");
  const today = h.call({ action: "listLogsToday", token: admin.token, store: "WPR" });
  assert.equal(today.ok, true, today.message);
  const labels = today.items.filter((item) => item.templateId === temps.templateId).map((item) => item.slotLabel);
  assert.deepEqual(labels, scheduleSlots(temps).map((slot) => slot.label));
  assert.equal(h.emails.length, 0);
});

test("team members cannot see checklists, and a trainer can complete their store only", () => {
  const h = createHarness();
  at(h, MORNING);
  const admin = bootAdmin(h);
  addUser(h, admin.token, { name: "Pat", email: "pat@example.com", storeRoles: { WPR: "team" } });
  addUser(h, admin.token, { name: "Riley", email: "riley@example.com", storeRoles: { WPR: "trainer" } });
  const pat = login(h, "pat@example.com");
  ["listLogsToday", "listLogReport", "listLogTemplates", "submitLog", "openLog"].forEach((action) => {
    const result = h.call({ action, token: pat.token, store: "WPR", templateId: "x" });
    assert.equal(result.error, "forbidden", action + " " + result.message);
  });
  assert.equal(h.sheets.LogTemplates, undefined);

  h.call({ action: "ensureSchema", token: admin.token });
  const riley = login(h, "riley@example.com");
  const today = h.call({ action: "listLogsToday", token: riley.token });
  assert.equal(today.ok, true, today.message);
  assert.deepEqual(today.stores.map((store) => store.code), ["WPR"]);
  assert.equal(today.items.every((item) => item.store === "WPR"), true);
  const opening = today.items.find((item) => item.name === "Pizza Ranch Opening");
  assert.equal(opening.status, "due");
  const form = h.call({
    action: "getLogForm",
    token: riley.token,
    templateId: opening.templateId,
    store: "WPR",
    dayKey: opening.dayKey,
    slotKey: opening.slotKey,
  });
  assert.equal(form.ok, true, form.message);
  const saved = h.call({
    action: "submitLog",
    token: riley.token,
    templateId: opening.templateId,
    store: "WPR",
    dayKey: opening.dayKey,
    slotKey: opening.slotKey,
    answers: answersFor(form.items, (item) => ({ checked: item.label !== form.items[0].label, note: "Mats were wet" })),
  });
  assert.equal(saved.ok, false);
  assert.match(saved.message, /Still open/);
  const done = h.call({
    action: "submitLog",
    token: riley.token,
    templateId: opening.templateId,
    store: "WPR",
    dayKey: opening.dayKey,
    slotKey: opening.slotKey,
    answers: answersFor(form.items, () => ({ checked: true, note: "" })),
  });
  assert.equal(done.ok, true, done.message);
  assert.equal(done.occurrence.status, "done");
  assert.equal(done.occurrence.completedByName, "Riley");
  const other = h.call({
    action: "submitLog",
    token: riley.token,
    templateId: opening.templateId,
    store: "CPR",
    dayKey: opening.dayKey,
    slotKey: opening.slotKey,
    answers: [],
  });
  assert.equal(other.error, "forbidden");
  assert.equal(h.call({ action: "listLogReport", token: riley.token }).error, "forbidden");
  assert.equal(h.call({ action: "listLogTemplates", token: riley.token }).error, "forbidden");
  const rows = objectsFrom(h.sheets.LogEntries).filter((row) => row.status === "done");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].completedByEmail, "riley@example.com");
});

test("an out-of-range temperature needs a corrective action and a recheck", () => {
  const h = createHarness();
  at(h, LATE);
  const admin = bootAdmin(h);
  h.call({ action: "ensureSchema", token: admin.token });
  addUser(h, admin.token, { name: "Riley", email: "riley@example.com", storeRoles: { WPR: "trainer" } });
  addUser(h, admin.token, { name: "Morgan", email: "morgan@example.com", storeRoles: { WPR: "manager" } });
  const riley = login(h, "riley@example.com");
  const templates = h.call({ action: "listLogTemplates", token: admin.token });
  const temps = templateNamed(templates, "Buffet / Line Temps");
  // Templates were created at 11:00, after the 10:00 opening due time, so that
  // slot is not treated as missed. Move creation back to 8:00 for a real shift.
  objectsFrom(h.sheets.LogTemplates).forEach((row) => {
    const info = row;
    if (info.seedKey === "ranch-temps" || info.seedKey === "ranch-opening") {
      const sheet = h.sheets.LogTemplates;
      const headers = sheet._rows[0];
      const idCol = headers.indexOf("templateId");
      const createdCol = headers.indexOf("createdAt");
      sheet._rows.forEach((line) => {
        if (line[idCol] === info.templateId) line[createdCol] = MORNING;
      });
    }
  });
  const opened = h.call({ action: "openLog", token: riley.token, templateId: temps.templateId, store: "WPR" });
  assert.equal(opened.ok, true, opened.message);
  assert.equal(opened.occurrence.slotLabel, "10:00 AM–12:00 PM");
  const form = h.call({
    action: "getLogForm",
    token: riley.token,
    templateId: temps.templateId,
    store: "WPR",
    dayKey: opened.occurrence.dayKey,
    slotKey: opened.occurrence.slotKey,
  });
  const hot = form.items.find((item) => item.label === "Pizza hot hold");
  const cold = form.items.find((item) => item.label === "Salad bar");
  function payload(extra) {
    return {
      action: "submitLog",
      token: riley.token,
      templateId: temps.templateId,
      store: "WPR",
      dayKey: opened.occurrence.dayKey,
      slotKey: opened.occurrence.slotKey,
      answers: form.items.map((item) => {
        if (item.itemId === hot.itemId) return Object.assign({ itemId: item.itemId, reading: 120 }, extra || {});
        if (item.maxF != null && item.minF == null) return { itemId: item.itemId, reading: 38 };
        return { itemId: item.itemId, reading: 150 };
      }),
    };
  }
  const missing = h.call(payload());
  assert.match(missing.message, /outside the safe range/);
  const noRecheck = h.call(payload({ correctiveNote: "Reheated and stirred" }));
  assert.match(noRecheck.message, /recheck/i);
  h.emails.length = 0;
  const fixed = h.call(payload({
    correctiveNote: "Reheated and stirred",
    recheckReading: 140,
  }));
  assert.equal(fixed.ok, true, fixed.message);
  assert.equal(fixed.occurrence.status, "done_issues");
  const hotSaved = fixed.items.find((item) => item.label === "Pizza hot hold");
  assert.equal(hotSaved.outOfRange, true);
  assert.equal(hotSaved.followUp, "resolved");
  assert.equal(hotSaved.recheckReading, "140");
  assert.equal(h.emails.length >= 1, true);
  assert.match(h.emails.map((mail) => mail.subject).join(" "), /temperature out of range at WPR/);
  assert.match(h.emails[0].body, /Pizza hot hold: 120/);
  assert.match(h.emails[0].body, /Reheated and stirred/);
  assert.match(h.emails[0].body, /#\/logs/);

  h.emails.length = 0;
  const stillHot = h.call(payload({
    correctiveNote: "Called the manager, still low",
    recheckReading: 130,
  }));
  assert.equal(stillHot.ok, true, stillHot.message);
  const flagged = stillHot.items.find((item) => item.label === "Pizza hot hold");
  assert.equal(flagged.followUp, "open");
  const rows = objectsFrom(h.sheets.LogEntries).filter((row) => row.templateId === temps.templateId && row.store === "WPR" && row.slotKey === opened.occurrence.slotKey);
  assert.equal(rows.length, 1);

  const answers = h.sheets.LogAnswers;
  const answerHeaders = answers._rows[0];
  const followCol = answerHeaders.indexOf("followUp");
  const notifiedCol = answerHeaders.indexOf("followUpNotifiedOn");
  answers._rows.forEach((line, index) => {
    if (index > 0 && line[followCol] === "open") line[notifiedCol] = "";
  });
  h.emails.length = 0;
  const stillOpen = h.call({ action: "listLogsToday", token: riley.token, store: "WPR" });
  assert.equal(stillOpen.ok, true, stillOpen.message);
  assert.equal(h.emails.length, 0, "listing today does not send reminder mail");
  const reminded = h.call({ action: "runChecklistReminders", token: riley.token });
  assert.equal(reminded.ok, true, reminded.message);
  assert.equal(h.emails.some((mail) => /follow-up/i.test(mail.body)), true);
  assert.equal(h.emails.some((mail) => /Overdue checklists/.test(mail.body)), false);
  assert.equal(h.emails.some((mail) => /overdue logs/.test(mail.subject)), false);

  const morgan = login(h, "morgan@example.com");
  const report = h.call({
    action: "listLogReport",
    token: morgan.token,
    store: "WPR",
    templateId: temps.templateId,
    from: "2026-12-15",
    to: "2026-12-15",
  });
  assert.equal(report.ok, true, report.message);
  assert.equal(report.issues.length, 1);
  assert.equal(report.issues[0].reading, "120");
  assert.equal(report.issues[0].followUp, "open");
  assert.equal(report.followUps.length, 1);
  const resolved = h.call({
    action: "resolveLogFollowUp",
    token: morgan.token,
    answerId: flagged.answerId,
    note: "Oven repaired and temp held",
  });
  assert.equal(resolved.ok, true, resolved.message);
  assert.equal(resolved.followUps.length, 0);
  assert.equal(h.call({
    action: "resolveLogFollowUp",
    token: riley.token,
    answerId: flagged.answerId,
    note: "I fixed it",
  }).error, "forbidden");
});

test("food waste uses the template cost and shows up in the daily total", () => {
  const h = createHarness();
  at(h, LATE);
  const admin = bootAdmin(h);
  h.call({ action: "ensureSchema", token: admin.token });
  addUser(h, admin.token, { name: "Riley", email: "riley@example.com", storeRoles: { WPR: "trainer", WZ: "trainer" } });
  const riley = login(h, "riley@example.com");
  const templates = h.call({ action: "listLogTemplates", token: admin.token });
  const waste = templateNamed(templates, "Pizza Ranch Food Waste");
  const form = h.call({
    action: "getLogForm",
    token: riley.token,
    templateId: waste.templateId,
    store: "WPR",
    dayKey: "2026-12-15",
    slotKey: "daily",
  });
  assert.equal(form.ok, true, form.message);
  const saved = h.call({
    action: "submitLog",
    token: riley.token,
    templateId: waste.templateId,
    store: "WPR",
    dayKey: "2026-12-15",
    slotKey: "daily",
    answers: form.items.map((item) => ({
      itemId: item.itemId,
      quantity: item.label === "Pizza" ? 4 : item.label === "Salad bar" ? 1.5 : 0,
      reason: item.label === "Pizza" ? "Over-prep" : item.label === "Salad bar" ? "Expired / spoiled" : "",
    })),
  });
  assert.equal(saved.ok, true, saved.message);
  assert.equal(saved.occurrence.wasteTotal, 16);
  const pizza = saved.items.find((item) => item.label === "Pizza");
  assert.equal(pizza.dollarValue, 10);
  const today = h.call({ action: "listLogsToday", token: riley.token, store: "WPR" });
  assert.equal(today.waste.WPR.today, 16);
  assert.equal(today.waste.WPR.week, 16);
  const needsReason = h.call({
    action: "submitLog",
    token: riley.token,
    templateId: waste.templateId,
    store: "WPR",
    dayKey: "2026-12-15",
    slotKey: "daily",
    answers: form.items.map((item) => ({ itemId: item.itemId, quantity: 1, reason: "" })),
  });
  assert.match(needsReason.message, /reason/i);
});

test("incomplete checklist emails stay off until an admin turns them on", () => {
  const h = createHarness();
  at(h, MORNING);
  const admin = bootAdmin(h);
  h.call({ action: "ensureSchema", token: admin.token });
  addUser(h, admin.token, { name: "Morgan", email: "morgan@example.com", storeRoles: { WPR: "manager" } });
  addUser(h, admin.token, { name: "Avery", email: "avery@example.com", storeRoles: { WPR: "gm" } });
  const listed = h.call({ action: "listLogTemplates", token: admin.token });
  assert.equal(listed.incompleteChecklistEmails, false);
  assert.equal(h.sheets.AppSettings, undefined);
  const avery = login(h, "avery@example.com");
  const blocked = h.call({ action: "setIncompleteChecklistEmails", token: avery.token, enabled: true });
  assert.equal(blocked.error, "forbidden");
  at(h, LATE);
  h.emails.length = 0;
  const today = h.call({ action: "listLogsToday", token: admin.token, store: "WPR" });
  assert.equal(today.ok, true, today.message);
  const opening = today.items.find((item) => item.name === "Pizza Ranch Opening");
  assert.equal(opening.status, "overdue");
  assert.equal(h.emails.filter((mail) => /overdue logs|yesterday/.test(mail.subject)).length, 0);
  const reminded = h.context.sendTodoReminders();
  assert.equal(reminded.checklists.summaries, 0);
  assert.equal(h.emails.filter((mail) => /Checklists/.test(mail.subject)).length, 0);
  const turnedOn = h.call({ action: "setIncompleteChecklistEmails", token: admin.token, enabled: true });
  assert.equal(turnedOn.ok, true, turnedOn.message);
  assert.equal(turnedOn.incompleteChecklistEmails, true);
  assert.equal(objectsFrom(h.sheets.AppSettings).find((row) => row.key === "incompleteChecklistEmails").value, "true");
  h.emails.length = 0;
  h.call({ action: "listLogsToday", token: admin.token, store: "WPR" });
  assert.equal(h.emails.filter((mail) => /overdue logs/.test(mail.subject)).length, 0);
  h.call({ action: "runChecklistReminders", token: admin.token });
  const overdueMail = h.emails.filter((mail) => /overdue logs/.test(mail.subject));
  assert.equal(overdueMail.length >= 1, true);
  assert.match(overdueMail.map((mail) => mail.to).join(" "), /morgan@example.com/);
  assert.match(overdueMail.map((mail) => mail.to).join(" "), /cassidy@example.com/);
  const turnedOff = h.call({ action: "setIncompleteChecklistEmails", token: admin.token, enabled: false });
  assert.equal(turnedOff.incompleteChecklistEmails, false);
  assert.equal(h.call({ action: "listLogTemplates", token: admin.token }).incompleteChecklistEmails, false);
  assert.equal(objectsFrom(h.sheets.AppSettings).find((row) => row.key === "incompleteChecklistEmails").value, "false");
});

test("overdue logs email managers once, and the morning note includes yesterday", () => {
  const h = createHarness();
  at(h, MORNING);
  const admin = bootAdmin(h);
  h.call({ action: "ensureSchema", token: admin.token });
  const setting = h.call({ action: "setIncompleteChecklistEmails", token: admin.token, enabled: true });
  assert.equal(setting.ok, true, setting.message);
  addUser(h, admin.token, { name: "Morgan", email: "morgan@example.com", storeRoles: { WPR: "manager" } });
  h.emails.length = 0;
  h.call({ action: "listLogsToday", token: admin.token, store: "WPR" });
  h.call({ action: "runChecklistReminders", token: admin.token });
  assert.equal(h.emails.length, 0);
  at(h, LATE);
  h.emails.length = 0;
  const again = h.call({ action: "listLogsToday", token: admin.token, store: "WPR" });
  assert.equal(again.ok, true, again.message);
  const opening = again.items.find((item) => item.name === "Pizza Ranch Opening");
  assert.equal(opening.status, "overdue");
  assert.equal(h.emails.length, 0, "the today list itself does not send mail");
  h.call({ action: "runChecklistReminders", token: admin.token });
  const overdueMail = h.emails.filter((mail) => /overdue logs/.test(mail.subject));
  assert.equal(overdueMail.length >= 1, true);
  assert.match(overdueMail.map((mail) => mail.to).join(" "), /morgan@example.com/);
  assert.match(overdueMail.map((mail) => mail.to).join(" "), /cassidy@example.com/);
  h.emails.length = 0;
  h.call({ action: "runChecklistReminders", token: admin.token });
  assert.equal(h.emails.length, 0);
  const reminded = h.context.sendTodoReminders();
  assert.equal(reminded.checklists.summaries >= 1, true);
  const summary = h.emails.find((mail) => /yesterday/.test(mail.subject));
  assert.ok(summary);
  assert.match(summary.body, /WPR:/);
  assert.match(summary.body, /missed/);
  h.emails.length = 0;
  h.context.sendTodoReminders();
  assert.equal(h.emails.filter((mail) => /Checklists/.test(mail.subject)).length, 0);
});

test("a GM edits checklists for their stores, and history keeps the waste total", () => {
  const h = createHarness();
  at(h, MORNING);
  const admin = bootAdmin(h);
  h.call({ action: "ensureSchema", token: admin.token });
  addUser(h, admin.token, { name: "Avery", email: "avery@example.com", storeRoles: { WPR: "gm" } });
  const avery = login(h, "avery@example.com");
  const starters = h.call({ action: "listLogTemplates", token: avery.token });
  const shared = templateNamed(starters, "Pizza Ranch Opening");
  assert.equal(shared.canEdit, false);
  const blocked = h.call({
    action: "saveLogTemplate",
    token: avery.token,
    templateId: shared.templateId,
    name: shared.name,
    kind: "opening",
    appliesTo: "RANCH",
    scheduleKind: "daily",
    dueTime: "10:00",
    items: shared.items.map((item) => ({ itemId: item.itemId, label: item.label })),
  });
  assert.equal(blocked.error, "forbidden");
  const created = h.call({
    action: "saveLogTemplate",
    token: avery.token,
    name: "WPR Closing walk",
    kind: "closing",
    appliesTo: "WPR",
    scheduleKind: "daily",
    dueTime: "21:30",
    items: [{ label: "Fun Zone lights off" }, { label: "Side door locked" }],
  });
  assert.equal(created.ok, true, created.message);
  assert.equal(created.template.appliesTo, "WPR");
  assert.equal(created.template.canEdit, true);
  const tooWide = h.call({
    action: "saveLogTemplate",
    token: avery.token,
    name: "All stores",
    kind: "cleaning",
    appliesTo: "ALL",
    scheduleKind: "daily",
    dueTime: "15:00",
    items: [{ label: "Deck brush" }],
  });
  assert.equal(tooWide.error, "forbidden");
  const renamed = h.call({
    action: "saveLogTemplate",
    token: admin.token,
    templateId: shared.templateId,
    name: "Pizza Ranch Opening",
    kind: "opening",
    appliesTo: "RANCH",
    scheduleKind: "daily",
    dueTime: "09:30",
    items: shared.items.map((item) => ({ itemId: item.itemId, label: item.label })),
  });
  assert.equal(renamed.ok, true, renamed.message);
  assert.equal(renamed.template.dueTime, "09:30");
  assert.equal(renamed.template.items[0].itemId, shared.items[0].itemId);
  const before = h.sheets.Users._rows[1].slice();
  const schema = h.call({ action: "ensureSchema", token: admin.token });
  assert.equal(schema.ok, true, schema.message);
  assert.equal(h.sheets.Users._rows[1][1], before[1]);
  assert.ok(h.sheets.LogTemplates);
  assert.ok(h.sheets.LogItems);
  assert.ok(h.sheets.LogEntries);
  assert.ok(h.sheets.LogAnswers);
  assert.ok(h.sheets.LogDigests);
});

test("sheet times stay as clock times, and page reads do not take the script lock", () => {
  const h = createHarness();
  assert.equal(h.context.serializeValue_(new Date("1899-12-30T21:00:00.000Z")), "21:00");
  assert.equal(h.context.serializeValue_(new Date("1899-12-30T10:00:00.000Z")), "10:00");
  assert.equal(h.context.serializeValue_(new Date("1899-12-30T20:00:00.000Z")), "20:00");
  assert.equal(h.context.serializeValue_(new Date("2026-12-18T06:00:00.000Z")), "2026-12-18");
  assert.equal(h.context.isReadAction_("me"), true);
  assert.equal(h.context.isReadAction_("getHome"), true);
  assert.equal(h.context.isReadAction_("listCertHome"), true);
  assert.equal(h.context.isReadAction_("listCertBuilder"), true);
  assert.equal(h.context.isReadAction_("deleteTodo"), false);
  assert.equal(h.context.isReadAction_("exportCertDoc"), false);
  assert.equal(h.context.isReadAction_("listLogsToday"), true);
  assert.equal(h.context.isReadAction_("runChecklistReminders"), false);
  assert.equal(h.context.isReadAction_("ensureChecklistSheets"), false);
  h.context.DocumentApp.create = () => {
    throw new Error("You do not have permission to call DocumentApp.create. Required permissions: https://www.googleapis.com/auth/documents.");
  };
  let caught = null;
  try {
    h.context.createCertDoc_("Karak");
  } catch (err) {
    caught = err;
  }
  assert.ok(caught);
  assert.equal(caught.code, "docs-auth");
  assert.match(caught.message, /authorizeGoogleDocs/);
  assert.match(caught.message, /Allow/);
  assert.match(caught.message, /noreply\.b6ranch@gmail\.com/);
});
