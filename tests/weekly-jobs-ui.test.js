// Weekly checklist and iPad changes on the front end (source checks, fake data only).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { storeIpadRouteAllowed } from "../js/store-ipad.js";
import { scheduleSummary, statusLabel } from "../js/log-rules.js";

const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("Builder offers a weekly schedule, a complete-by day, and per-job sign-off", () => {
  const src = read("js/logs.js");
  assert.match(src, /Once a week, complete by a day/);
  assert.match(src, /labeled\("Complete by", weeklyDay\)/);
  assert.match(src, /Sign off each job \(saves who did it and when\)/);
  assert.match(src, /weeklyDay: weeklyDay\.value/);
  assert.match(src, /jobSignoff: signoff\.checked/);
  // Sign-off starts on for weekly and off for the others until someone changes it.
  assert.match(src, /if \(!signoffTouched\) signoff\.checked = schedule\.value === "weekly"/);
  assert.equal(scheduleSummary({ scheduleKind: "weekly", weeklyDay: 4 }), "Weekly, complete by Thursday");
  assert.equal(statusLabel("missed"), "Missed");
});

test("a sign-off checklist shows who did each job and when, plus done and left counts", () => {
  const src = read("js/logs.js");
  assert.match(src, /api\("saveLogJob"/);
  assert.match(src, /log-job-credit/);
  assert.match(src, /data\.jobsDone \+ " done · " \+ data\.jobsLeft \+ " left"/);
  assert.match(src, /Still open \(/);
  assert.match(src, /"Missed"/);
  assert.match(src, /Job checklists/);
});

test("Checklist History is hidden on the store iPad", () => {
  assert.equal(storeIpadRouteAllowed("logs-history"), false);
  assert.equal(storeIpadRouteAllowed("logs"), true);
  assert.equal(storeIpadRouteAllowed("logs-fill"), true);
  const src = read("js/logs.js");
  assert.match(src, /hasCapability\(user, "logs\.report"\) && !onStoreIpad\(\)/);
});

test("To-Do due date and time are read-only on the store iPad", () => {
  const src = read("js/app.js");
  assert.match(src, /const dueEditable = todoDueDateCanEdit\(todo\) && !\(storeIpad && storeIpad\.isPerson\(\)\);/);
});
