import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";

function bootAdmin(h) {
  h.call({
    action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com",
    password: "correct-horse", passwordConfirm: "correct-horse",
    bootstrapSecret: "setup-phrase-for-tests-only",
  });
  return h.call({ action: "login", email: "admin@example.com", password: "correct-horse" });
}

test("templates and people are cached briefly, and a save shows up right away", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const created = h.call({ action: "createTemplate", token: admin.token, name: "Opening walk", description: "", appliesTo: "ALL" });
  assert.equal(created.ok, true, created.message);
  const first = h.call({ action: "getBuilderHome", token: admin.token });
  assert.equal(first.ok, true, first.message);
  assert.equal(first.templates.some((t) => t.name === "Opening walk"), true);
  assert.equal([...h.cache.keys()].some((k) => k.indexOf("tbl:v1:Templates:") === 0), true, "templates cached");
  const second = h.call({ action: "createTemplate", token: admin.token, name: "Closing walk", description: "", appliesTo: "ALL" });
  assert.equal(second.ok, true, second.message);
  const after = h.call({ action: "getBuilderHome", token: admin.token });
  assert.equal(after.templates.some((t) => t.name === "Closing walk"), true, "new template visible after save");

  const users = h.call({ action: "listUsers", token: admin.token });
  assert.equal(users.ok, true, users.message);
  // The people screen reads photos straight from the sheet. Other pages use the short copy.
  h.context.listUsers();
  const cachedUsers = [...h.cache.keys()].filter((k) => k.indexOf("tbl:v1:Users:") === 0);
  assert.equal(cachedUsers.length >= 1, true, "people cached");
  cachedUsers.forEach((k) => assert.equal(h.cache.get(k).v.indexOf("avatarDataUrl"), -1, "photos not cached"));
  const added = h.call({
    action: "addUser", token: admin.token, name: "New Person", email: "new@example.com",
    role: "manager", store: "WPR", password: "shared-secret", mustChangePassword: false,
  });
  assert.equal(added.ok, true, added.message);
  const listed = h.call({ action: "listUsers", token: admin.token });
  assert.equal(listed.users.some((u) => u.email === "new@example.com"), true, "new person visible after save");
});
