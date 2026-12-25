import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { resetParamsFromHash, checkNewPassword, isResetRoute } from "../js/forgot-password.js";
import { routeFromHash, hashForRoute, forcedSessionRoute } from "../js/routes.js";

test("reset link parameters are read from the hash", () => {
  assert.deepEqual(
    resetParamsFromHash("#/reset-password?email=sam%40example.com&token=abc_DEF-123"),
    { email: "sam@example.com", code: "", token: "abc_DEF-123" },
  );
  assert.deepEqual(
    resetParamsFromHash("#/reset-password?email=sam@example.com&code=12%203456"),
    { email: "sam@example.com", code: "123456", token: "" },
  );
  assert.deepEqual(resetParamsFromHash("#/reset-password"), { email: "", code: "", token: "" });
});

test("the reset-password route is reachable while signed out", () => {
  const route = routeFromHash("#/reset-password?email=sam%40example.com&token=xyz");
  assert.equal(route.name, "reset-password");
  assert.equal(isResetRoute(route), true);
  assert.equal(hashForRoute({ name: "reset-password" }), "#/reset-password");
  assert.equal(forcedSessionRoute(null, route, false), null);
  assert.equal(forcedSessionRoute({ mustChangePassword: true }, route, false), null);
  assert.equal(forcedSessionRoute(null, { name: "home" }, false).name, "login");
});

test("new password checks match the app rules", () => {
  assert.match(checkNewPassword("short", "short"), /at least 10/);
  assert.match(checkNewPassword(" leading-space", " leading-space"), /space/);
  assert.match(checkNewPassword("long-enough-1", "long-enough-2"), /do not match/);
  assert.equal(checkNewPassword("long-enough-1", "long-enough-1"), "");
});

test("the sign-in card has the Forgot password link and both reset steps", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="forgotPasswordLink"[^>]*>Forgot password\?</);
  for (const id of ["resetPanel", "resetRequestForm", "resetCompleteForm", "resetEmail", "resetCode", "resetNewPassword", "resetNewPassword2", "resetResend"]) {
    assert.ok(html.includes('id="' + id + '"'), id);
  }
  assert.match(html, /Send Reset Code/);
  assert.doesNotMatch(html, /First admin setup|showBootstrap|bootstrapForm/);
  assert.match(html, /Save New Password/);
  assert.match(html, /Back to Sign In/);
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /requested\.name === "reset-password"/);
});
