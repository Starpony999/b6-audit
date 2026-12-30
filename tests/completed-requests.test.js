import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createCompletedRequestStore } from "../js/completed-requests.js";

test("completed requests stay with the user who loaded them and a late reply cannot restore them", () => {
  const store = createCompletedRequestStore();
  const gm = "token:gm@example.com:gm:self";
  const next = "token:riley@example.com:manager:self";
  const preview = "token:admin@example.com:admin:as:gm";
  const done = [{ todoId: "req-1", title: "Donation request", completedByName: "Riley" }];

  assert.equal(store.remember(done, gm, gm), true);
  assert.equal(store.visible(gm).length, 1);
  assert.equal(store.visible(next).length, 0);

  store.clear();
  assert.equal(store.visible(gm).length, 0);
  assert.equal(store.remember(done, gm, next), false);
  assert.equal(store.visible(next).length, 0);
  assert.equal(store.visible(gm).length, 0);

  assert.equal(store.remember(done, preview, preview), true);
  assert.equal(store.visible(gm).length, 0);
  store.clear();
  assert.equal(store.remember(done, preview, gm), false);
  assert.equal(store.visible(gm).length, 0);

  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /function clearMyTodosMemory\(\) \{[\s\S]*completedRequests\.clear\(\)/);
  assert.match(app, /async function logout\(\) \{[\s\S]*myTodosRequest \+= 1;[\s\S]*clearMyTodosMemory\(\)/);
  assert.match(app, /function acceptSession\(data\) \{[\s\S]*myTodosRequest \+= 1;[\s\S]*clearMyTodosMemory\(\)/);
  assert.match(app, /rememberCompletedRequests\(data\.completedRequests \|\| \[\], requestScope\)/);
});
