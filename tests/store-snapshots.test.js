import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../js/store-snapshots-logic.js";
import { snapshotStoresFor, snapshotResultStoresFor, canOpenScreen, CAPABILITY_COPY } from "../js/roles.js";
import { routeFromHash, hashForRoute } from "../js/routes.js";
import { filled } from "./store-snapshots-fixture.js";

const admin = { role: "admin", admin: true, storeRoles: {} };
const gm = { role: "gm", storeRoles: { WPR: "gm" } };
const multi = { role: "gm", storeRoles: { WZ: "gm", SPZ: "gm", CPR: "manager" } };
const manager = { role: "manager", storeRoles: { WZ: "manager" } };

test("brand rating sets and questions follow each form", () => {
  assert.deepEqual(S.SNAPSHOT_BRANDS.PR.ratings.map((r) => r.label), ["Sales", "Labor", "Communication", "Guest Satisfaction", "Training (Multiplication)", "Task Management", "Financial Management", "Store Administration", "Cleanliness", "Morale"]);
  assert.deepEqual(S.SNAPSHOT_BRANDS.Z.ratings.map((r) => r.label), ["Sales", "Labor", "Communication", "Speed", "Marketing", "Guest Satisfaction", "Training (Multiplication)", "Task Management", "Store Administration", "Cleanliness", "Morale"]);
  assert.deepEqual(S.SNAPSHOT_BRANDS.PR.questions.map((q) => [q.id, q.required]), [["exceeded", true], ["underperformed", true], ["commitment", true], ["storeTopics", false], ["combinedTopics", false]]);
  assert.deepEqual(S.SNAPSHOT_BRANDS.Z.questions.map((q) => [q.id, q.required]), [["exceeded", true], ["underperformed", true], ["commitment", true], ["discussionTopics", false]]);
  assert.match(S.SNAPSHOT_BRANDS.Z.ratings[3].description, /85% success rate/);
  assert.match(S.SNAPSHOT_BRANDS.PR.ratings[3].description, /Qualtrics/);
  assert.equal(S.SNAPSHOT_RUBRIC.sections.length, 6);
  assert.equal(S.SNAPSHOT_COLUMNS.PR.length, 19);
  assert.equal(S.SNAPSHOT_COLUMNS.Z.length, 18);
  for (const id of ["PR", "Z"]) {
    const b = S.SNAPSHOT_BRANDS[id];
    b.ratings.concat(b.questions).forEach((x) => assert.ok(S.SNAPSHOT_COLUMNS[id].includes(x.id), x.id));
  }
});

test("access and default tab", () => {
  assert.deepEqual(snapshotStoresFor(admin), ["WPR", "CPR", "WZ", "SPZ"]);
  assert.deepEqual(snapshotResultStoresFor(admin), ["WPR", "CPR", "WZ", "SPZ"]);
  assert.deepEqual(snapshotStoresFor(multi), ["WZ", "SPZ"]);
  assert.deepEqual(snapshotResultStoresFor(multi), ["WZ", "SPZ"]);
  assert.equal(canOpenScreen(manager, "snapshots"), false);
  assert.equal(canOpenScreen(null, "snapshots"), false);
  const granted = Object.assign({}, manager, { extraPermissions: ["snapshots"] });
  assert.deepEqual(S.snapshotTabs(granted), ["submit"]);
  assert.equal(canOpenScreen(Object.assign({}, gm, { removedPermissions: ["snapshots"] }), "snapshots"), false);
  assert.equal(S.defaultSnapshotTab(admin), "results");
  assert.equal(S.defaultSnapshotTab(Object.assign({}, admin, { storeRoles: { WPR: "gm" } })), "submit");
  assert.equal(S.defaultSnapshotTab(gm), "submit");
  assert.equal(CAPABILITY_COPY.snapshots.label, "Store Snapshot");
});

test("route", () => {
  assert.deepEqual(routeFromHash("#/snapshots"), { name: "snapshots", tab: "" });
  assert.equal(routeFromHash("#/snapshots?tab=results").tab, "results");
  assert.equal(hashForRoute({ name: "snapshots" }), "#/snapshots");
  assert.equal(hashForRoute({ name: "snapshots", tab: "submit" }), "#/snapshots?tab=submit");
});

test("week ending defaults and shared results weeks", () => {
  assert.equal(S.defaultWeekEnding("WPR", "2026-04-01"), "2026-03-29");
  assert.equal(S.defaultWeekEnding("CPR", "2026-03-29"), "2026-03-29");
  assert.equal(S.defaultWeekEnding("WZ", "2026-04-01"), "2026-03-28");
  assert.equal(S.defaultWeekEnding("SPZ", "2026-03-28"), "2026-03-28");
  assert.equal(S.resultsWeekKey("Z", "2026-03-28"), "2026-03-29");
  assert.equal(S.resultsWeekKey("PR", "2026-03-29"), "2026-03-29");
  assert.equal(S.brandWeekEnding("Z", "2026-03-29"), "2026-03-28");
  assert.equal(S.snapWeekEnding("PR", "2026-03-30"), "2026-03-29");
  assert.equal(S.chicagoToday("2026-04-02T03:00:00Z"), "2026-04-01");
});

test("validation", () => {
  const ok = filled("PR", "WPR", "2026-03-29");
  assert.deepEqual(S.validateSnapshot("WPR", ok, "2026-04-01"), []);
  ok.answers.storeTopics = "";
  assert.deepEqual(S.validateSnapshot("WPR", ok, "2026-04-01"), []);
  ok.scores.sales = 11;
  ok.answers.commitment = " ";
  ok.weekEnding = "2026-03-28";
  assert.deepEqual(S.validateSnapshot("WPR", ok, "2026-04-01").map((e) => e.field), ["weekEnding", "sales", "commitment"]);
  assert.equal(S.validateSnapshot("WZ", filled("Z", "WZ", "2026-04-04"), "2026-04-01")[0].field, "weekEnding");
  const p = S.snapshotPayload("WZ", filled("Z", "WZ", "2026-03-28"), true);
  assert.equal(Object.keys(p.scores).length, 11);
  assert.equal(p.allowDuplicate, true);
  assert.ok(S.existingFor([{ store: "WZ", weekEnding: "2026-03-28" }], "WZ", "2026-03-28"));
  assert.equal(S.existingFor([{ store: "WZ", weekEnding: "2026-03-28" }], "SPZ", "2026-03-28"), null);
});

test("submitted, late, and missing", () => {
  const r = (brand, store, weekEnding, submittedAt) => ({ brand, store, weekEnding, submittedAt, scores: {}, answers: {} });
  const list = [
    r("PR", "WPR", "2026-03-29", "2026-03-31 23:59:00"),
    r("PR", "CPR", "2026-03-29", "2026-04-01 00:01:00"),
    r("Z", "WZ", "2026-03-28", "2026-03-31 08:00:00"),
  ];
  const st = (s, today = "2026-04-02") => S.submissionStatus(s, "2026-03-29", list, today).status;
  assert.equal(st("WPR"), "submitted");
  assert.equal(st("CPR"), "late");
  assert.equal(st("WZ"), "late");
  assert.equal(st("SPZ"), "missing");
  assert.equal(st("SPZ", "2026-03-30"), "pending");
  assert.equal(S.submissionStatus("SPZ", "2026-03-29", [r("Z", "SPZ", "2026-03-28", "2026-03-30 22:00:00")], "2026-04-02").status, "submitted");
});

test("scores, filters, and topics", () => {
  assert.deepEqual([1, 4, 5, 6, 7, 10, null].map(S.scoreBand), ["red", "red", "yellow", "yellow", "green", "green", ""]);
  const pr = Object.assign({ brand: "PR", name: "Manager A" }, filled("PR", "WPR", "2026-03-29"));
  const z = Object.assign({ brand: "Z", name: "Manager C" }, filled("Z", "WZ", "2026-03-28"));
  assert.equal(S.averageScore(pr), 5.5);
  assert.equal(S.latestResultsWeek([pr, z], "2026-05-01"), "2026-03-29");
  assert.equal(S.latestResultsWeek([], "2026-04-01"), "2026-03-29");
  assert.deepEqual(S.filterStores("Z", S.SNAPSHOT_STORE_CODES), ["WZ", "SPZ"]);
  assert.deepEqual(S.filterStores("all", ["WPR"]), ["WPR"]);
  assert.equal(S.resultCategories(["WPR", "WZ"]).length, 12);
  assert.equal(S.resultCategories(["WZ"]).length, 11);
  const rows = S.resultRows([z, pr], "2026-03-29", S.SNAPSHOT_STORE_CODES);
  assert.deepEqual(rows.map((x) => x.store), ["WPR", "WZ"]);
  assert.deepEqual(S.topicGroups(rows).map((g) => g.id), ["storeTopics", "combinedTopics", "discussionTopics"]);
  assert.equal(S.formatSubmitted("2026-03-30 13:05:00"), "Mon, Mar 30 1:05 PM");
});
