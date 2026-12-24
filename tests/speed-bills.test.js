import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../bills/apps-script/Code.gs", import.meta.url), "utf8");

test("Bills reads are listed as lock-free and writes are not", () => {
  const match = source.match(/var BILLS_READ_ACTIONS_ = \{([^}]*)\}/);
  assert.ok(match);
  ["ping", "me", "bootstrap", "workflows", "bookkeeperQueue", "botQueue"].forEach((a) => {
    assert.match(match[1], new RegExp("\\b" + a + ": 1"), a);
  });
  ["saveBill", "savePrefs", "saveWorkflow", "addVendor", "botDecision", "saveBotHandoff", "saveBotWebhook"].forEach((a) => {
    assert.doesNotMatch(match[1], new RegExp("\\b" + a + ":"), a);
  });
  assert.match(source, /if \(!BILLS_READ_ACTIONS_\[String\(body\.action \|\| ""\)\]\) \{\s*lock = LockService\.getScriptLock\(\);/);
  assert.match(source, /if \(lock\) lock\.releaseLock\(\);/);
});

test("Bills remembers a checked main-app sign-in for about four minutes", () => {
  assert.match(source, /var HUB_SESSION_CACHE_SEC_ = 240;/);
  assert.match(source, /JSON\.stringify\(session\), HUB_SESSION_CACHE_SEC_\)/);
});

test("Bills keeps a per-sign-in saved copy and clears it on saves", () => {
  const store = fs.readFileSync(new URL("../bills/js/store.js", import.meta.url), "utf8");
  assert.match(store, /bills\.boot\.v1:/);
  assert.match(store, /sessionStorage\.setItem\(key/);
  const sync = store.slice(store.indexOf("async sync("), store.indexOf("async pull("));
  assert.match(sync, /clearBillsBootCache\(\)/);
  assert.match(store, /clearBillsBootCache\(\);\s*this\.fromCache = false;\s*this\.refused\(j\);/);
});
