import test from "node:test";
import assert from "node:assert/strict";
import { qrMatrix, reportLink } from "../js/qr.js";
import { canonicalIssuesHash, routeFromHash } from "../js/routes.js";

test("an old equipment report link opens Home", () => {
  const hash = "#/report?store=wpr&equipment=eq-1";
  const route = routeFromHash(hash);
  assert.equal(route.name, "home");
  assert.equal(canonicalIssuesHash(hash), "#/home");
  const url = reportLink("WPR", "equip-1");
  assert.equal(url, "https://app.b6management.com/#/report?store=WPR&equipment=equip-1");
  assert.equal(routeFromHash(url.slice(url.indexOf("#"))).name, "home");
  assert.equal(canonicalIssuesHash(url.slice(url.indexOf("#"))), "#/home");
});

test("the QR matrix is a real code with finder patterns", () => {
  const first = qrMatrix(reportLink("WPR", "equip-1"));
  const second = qrMatrix(reportLink("CPR", "equip-2"));
  assert.ok(first.length >= 21);
  assert.equal(first.length, first[0].length);
  assert.equal(first[0][0], 1);
  assert.equal(first[0][6], 1);
  assert.equal(first[6][0], 1);
  assert.equal(first[6][6], 1);
  assert.equal(first[1][1], 0);
  assert.equal(first[2][2], 1);
  const edge = first.length - 1;
  assert.equal(first[0][edge], 1);
  assert.equal(first[edge][0], 1);
  assert.notDeepEqual(first, second);
});
