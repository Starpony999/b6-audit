import test from "node:test";
import assert from "node:assert/strict";
import { chromePath, openChromePage } from "./chrome-harness.js";

test("headless Chrome DevTools commands time out and close cleanly", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const chrome = await openChromePage("chrome-harness-test");
  try {
    await chrome.cdp("Runtime.enable");
    const href = await chrome.cdp("Runtime.evaluate", { expression: "location.href", returnByValue: true });
    assert.equal(href.result.value, "about:blank");
    chrome.ws.close();
    await assert.rejects(() => chrome.cdp("Runtime.evaluate", { expression: "1", returnByValue: true }), /closed|timed out/);
  } finally {
    chrome.close();
  }
});
