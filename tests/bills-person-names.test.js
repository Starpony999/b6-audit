import test from "node:test";
import assert from "node:assert/strict";
import * as E from "../bills/js/engine.js";

test("displayed person names drop built-in role tags such as (CFO), (GM) and (Bookkeeper)", () => {
  assert.equal(E.plainPersonName("Chad Brenneman (CFO)"), "Chad Brenneman");
  assert.equal(E.plainPersonName("Chad (CFO)"), "Chad");
  assert.equal(E.plainPersonName("Josh (WPR GM)"), "Josh");
  assert.equal(E.plainPersonName("Evan (Bookkeeper)"), "Evan");
  assert.equal(E.plainPersonName("Chad Brenneman"), "Chad Brenneman");
  assert.equal(E.plainPersonName("Sample Approval Bot (bot)"), "Sample Approval Bot (bot)");
  assert.equal(E.approverLabel("chad"), "Chad");
  assert.equal(E.approverLabel("evan"), "Evan");
  assert.equal(E.defaultWorkflows().WPR.steps[1].name, "CFO Approval", "step names keep their wording");
});
