import test from "node:test";
import assert from "node:assert/strict";
import { installDom } from "./dom-harness.js";
import { paintHome } from "../js/home.js";
import {
  buildHomeModel,
  defaultHomeLayout,
  filterByStore,
  homeLayoutKey,
  inWeek,
  chicagoWeek,
  homeStoreKey,
  readHomeLayout,
  readHomeStore,
  settleHomeStore,
  storeBrand,
  writeHomeLayout,
  writeHomeStore,
} from "../js/home-layout.js";

function memory() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) || null,
    setItem: (key, value) => data.set(key, value),
  };
}

const stores = [
  { code: "WPR", label: "Pizza Ranch Wentzville" },
  { code: "WZ", label: "Ziggi's Coffee Wentzville" },
];

test("today's checklists show on the home model for people who can complete them", () => {
  const model = buildHomeModel({
    user: { name: "Riley Coach", role: "trainer", email: "riley@example.com" },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    today: "2026-12-15",
    hour: 11,
    canLogs: true,
    canAudits: false,
    canTodos: false,
    canCerts: false,
    logs: [
      { templateId: "open", name: "Pizza Ranch Opening", store: "WPR", status: "overdue", slotLabel: "Due by 10:00 AM", dayKey: "2026-12-15", slotKey: "daily" },
      { templateId: "temps", name: "Buffet / Line Temps", store: "WPR", status: "due", phase: "open", slotLabel: "10:00 AM–12:00 PM", dayKey: "2026-12-15", slotKey: "1000" },
    ],
  });
  assert.equal(model.access.logs, true);
  assert.equal(model.counts.logsOverdue, 1);
  assert.equal(model.counts.logsDue, 1);
  assert.equal(model.feed[0].title, "Pizza Ranch Opening");
  assert.equal(model.feed[0].action, "log");
  assert.equal(model.scorecards[0].logOpen, 2);
});

test("admins and multi-store people start on the scorecard, one store starts on today", () => {
  assert.equal(defaultHomeLayout({ role: "admin" }, [{ code: "WPR" }]), "scorecard");
  assert.equal(defaultHomeLayout({ role: "manager" }, stores), "scorecard");
  assert.equal(defaultHomeLayout({ role: "manager" }, [{ code: "CPR" }]), "today");
  assert.equal(defaultHomeLayout({ role: "gm" }, []), "today");
});

test("a saved layout stays with that person", () => {
  const storage = memory();
  const user = { role: "manager", email: "Abbey@example.com" };
  assert.equal(readHomeLayout(storage, user, [{ code: "WPR" }]), "today");
  assert.equal(writeHomeLayout(storage, user.email, "feed"), true);
  assert.equal(readHomeLayout(storage, user, [{ code: "WPR" }]), "feed");
  storage.setItem(homeLayoutKey(user.email), "nope");
  assert.equal(readHomeLayout(storage, user, [{ code: "WPR" }]), "today");
  assert.equal(storage.getItem(homeLayoutKey("other@example.com")), null);
});

test("the home model uses real counts, urgency, and store brands", () => {
  const model = buildHomeModel({
    user: { name: "Abbey Stone", role: "manager", email: "abbey@example.com" },
    stores,
    today: "2026-12-10",
    hour: 9,
    canCerts: true,
    todos: [
      { todoId: "t1", title: "Restroom Check", store: "WPR", dueDate: "2026-12-08", dueState: "past" },
      { todoId: "t2", title: "Buffet Temp Log", store: "CPR", dueDate: "2026-12-10", dueState: "today" },
      { todoId: "t3", title: "Fun Zone", store: "WPR", dueDate: "2026-12-12", dueState: "upcoming" },
      { todoId: "t4", title: "Opening", store: "WPR", dueDate: "2026-12-10", dueState: "today", kind: "audit", templateId: "tpl-open" },
    ],
    paused: [{ auditId: "a1", templateName: "Opening Checklist", store: "WPR", storeLabel: "Pizza Ranch Wentzville", updatedAt: "2026-12-10T15:00:00.000Z" }],
    certs: [
      { sessionId: "c1", employeeFirst: "Maya", employeeLast: "Lee", certName: "Chicken Buffet", store: "WPR", status: "passed", scorePct: 100, latestDate: "2026-12-10" },
      { sessionId: "c2", employeeFirst: "Jordan", employeeLast: "Kay", certName: "Chicken Buffet", store: "WZ", status: "needs_retake", scorePct: 50, latestDate: "2026-12-09" },
    ],
  });
  assert.equal(model.greeting, "Good morning");
  assert.equal(model.firstName, "Abbey");
  assert.equal(model.counts.dueToday, 2);
  assert.equal(model.scheduledAudits.length, 1);
  assert.equal(model.scheduledAudits[0].templateId, "tpl-open");
  assert.equal(model.feed.find((item) => item.title === "Opening").action, "audit");
  assert.equal(model.counts.pastDue, 1);
  assert.equal(model.counts.doneThisWeek, 1);
  assert.equal(model.feed[0].kind, "past");
  assert.equal(model.feed.find((item) => item.kind === "retake").store, "WZ");
  assert.deepEqual(filterByStore(model.feed, "WPR").map((item) => item.store), model.feed.filter((item) => item.store === "WPR").map((item) => item.store));
  assert.equal(storeBrand("CPR"), "ranch");
  assert.equal(storeBrand("SPZ"), "ziggis");
  assert.equal(model.scorecards[0].lastScore, 100);
  assert.equal(model.scorecards[1].lastScore, 50);
  assert.equal(model.certBars[0].name, "Chicken Buffet");
  assert.equal(model.certBars[0].passed, 1);
  assert.equal(model.certBars[0].total, 2);
  assert.equal(model.isAdmin, false);
  const week = chicagoWeek("2026-12-10");
  assert.equal(inWeek("2026-12-10", week), true);
  assert.equal(inWeek("2026-12-01", week), false);
});

test("the home store filter stays with that person and drops a hidden store", () => {
  const storage = memory();
  const email = "Cassidy@Example.com";
  const all = [{ code: "WPR" }, { code: "CPR" }, { code: "WZ" }, { code: "SPZ" }];
  assert.equal(readHomeStore(storage, email, all), "ALL");
  assert.equal(writeHomeStore(storage, email, "wpr"), "WPR");
  assert.equal(storage.getItem(homeStoreKey("cassidy@example.com")), "WPR");
  assert.equal(readHomeStore(storage, email, all), "WPR");
  assert.equal(readHomeStore(storage, "other@example.com", all), "ALL");
  assert.equal(writeHomeStore(storage, email, "nope"), "ALL");
  assert.equal(writeHomeStore(storage, email, "SPZ"), "SPZ");
  assert.equal(readHomeStore(storage, email, [{ code: "WZ" }, { code: "SPZ" }]), "SPZ");
  assert.equal(settleHomeStore(storage, email, [{ code: "WPR" }, { code: "CPR" }]), "ALL");
  assert.equal(storage.getItem(homeStoreKey(email)), "ALL");
  assert.equal(writeHomeStore(storage, email, "CPR"), "CPR");
  assert.equal(settleHomeStore(storage, email, [{ code: "WPR" }, { code: "CPR" }]), "CPR");
});

test("the alert feed keeps an open issue, including a low one, and drops a resolved one", () => {
  const model = buildHomeModel({
    user: { name: "Abbey Stone", role: "manager", email: "abbey@example.com" },
    stores,
    today: "2026-12-18",
    hour: 11,
    canIssues: true,
    todos: [
      { todoId: "t1", title: "Restroom Check", store: "WPR", dueDate: "2026-12-08", dueState: "past" },
    ],
    issues: [
      { issueId: "iss-low", title: "Test leak", store: "WZ", category: "Maintenance", urgency: "Low", status: "open" },
      { issueId: "iss-done", title: "Fixed already", store: "WZ", category: "Maintenance", urgency: "High", status: "resolved" },
    ],
  });
  const issues = model.feed.filter((item) => item.kind === "issue");
  assert.equal(issues.length, 1);
  assert.equal(issues[0].title, "Test leak");
  assert.equal(issues[0].store, "WZ");
  assert.equal(issues[0].detail, "WZ · Maintenance · Low");
  assert.equal(issues[0].action, "issue");
  assert.equal(issues[0].id, "iss-low");
  assert.equal(model.feed[0].kind, "issue");
  assert.equal(model.feed.find((item) => item.kind === "past").title, "Restroom Check");

  installDom();
  const root = document.createElement("div");
  paintHome(root, model, {
    layout: "feed",
    storage: memory(),
    user: { email: "abbey@example.com" },
  });
  assert.match(root.textContent, /Issues/);
  assert.match(root.textContent, /Test leak/);
  assert.match(root.textContent, /WZ · Maintenance · Low/);
  assert.equal(root.textContent.includes("Fixed already"), false);
  const open = Array.from(root.querySelectorAll("a")).find((link) => {
    return link.textContent === "Open" && String(link.href || link.getAttribute("href") || "").indexOf("iss-low") !== -1;
  });
  assert.ok(open);
  assert.equal(open.href || open.getAttribute("href"), "#/issues/iss-low");
});

test("an empty home stays quiet and hides certifications from non-managers", () => {
  const model = buildHomeModel({
    user: { name: "Sam", role: "manager", email: "sam@example.com" },
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    today: "2026-12-11",
    hour: 18,
    canCerts: false,
    todos: [],
    paused: [],
    certs: [{ sessionId: "c1", employeeFirst: "A", employeeLast: "B", certName: "Dish", store: "WPR", status: "passed", scorePct: 100, latestDate: "2026-12-11" }],
  });
  assert.equal(model.greeting, "Good evening");
  assert.equal(model.counts.pastDue, 0);
  assert.equal(model.counts.doneThisWeek, 0);
  assert.equal(model.recentCerts.length, 0);
  assert.equal(model.scorecards[0].lastScore, null);
  assert.equal(model.paused.length, 0);
});

test("team member and trainer homes keep only the work those levels can do", () => {
  const shared = {
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    today: "2026-12-11",
    hour: 9,
    todos: [{ todoId: "t1", title: "Mats", store: "WPR", dueDate: "2026-12-08", dueState: "past" }],
    paused: [{ auditId: "a1", templateName: "Opening", store: "WPR" }],
    certs: [{ sessionId: "c1", employeeFirst: "A", employeeLast: "B", certName: "Dish", store: "WPR", status: "passed", scorePct: 90, latestDate: "2026-12-11" }],
  };
  const team = buildHomeModel(Object.assign({
    user: { name: "Pat Lee", role: "team", email: "pat@example.com" },
    canAudits: false,
    canTodos: false,
    canCerts: false,
    canSchedules: false,
    canIssues: false,
  }, shared));
  assert.equal(team.counts.pastDue, 0);
  assert.equal(team.counts.dueToday, 0);
  assert.equal(team.paused.length, 0);
  assert.equal(team.recentCerts.length, 0);
  assert.equal(team.feed.length, 0);
  assert.equal(team.access.audits, false);
  assert.equal(team.access.links, true);
  assert.equal(team.access.issues, false);

  const trainer = buildHomeModel(Object.assign({
    user: { name: "Riley", role: "trainer", email: "riley@example.com" },
    canAudits: false,
    canTodos: false,
    canCerts: true,
    canSchedules: false,
    canIssues: false,
  }, shared));
  assert.equal(trainer.paused.length, 0);
  assert.equal(trainer.counts.pastDue, 0);
  assert.equal(trainer.recentCerts.length, 1);
  assert.equal(trainer.access.certs, true);
  assert.equal(trainer.access.schedules, false);
  assert.equal(trainer.access.audits, false);
  assert.equal(trainer.feed.some((item) => item.kind === "done"), true);
  assert.equal(trainer.feed.some((item) => item.kind === "past"), false);
});
