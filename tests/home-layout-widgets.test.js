// Front-end Home widgets and the Apps Script save allowlist must stay in sync.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { HOME_WIDGETS, parseHomeLayoutConfig } from "../js/home-layout.js";

function serverWidgetIds() {
  const src = fs.readFileSync(new URL("../apps-script/Code.gs", import.meta.url), "utf8");
  const block = src.match(/var HOME_LAYOUT_WIDGET_IDS_ = \{([\s\S]*?)\};/);
  assert.ok(block, "HOME_LAYOUT_WIDGET_IDS_ is missing from Code.gs");
  return Array.from(block[1].matchAll(/([A-Za-z][A-Za-z0-9]*)\s*:/g)).map((match) => match[1]);
}

test("every Home widget the page can save is on the server allowlist", () => {
  const front = HOME_WIDGETS.map((item) => item.id).slice().sort();
  const server = serverWidgetIds().slice().sort();
  assert.deepEqual(server, front);
  assert.equal(front.includes("myShifts"), true);
});

test("a saved layout that places My Shifts still loads that widget", () => {
  const parsed = parseHomeLayoutConfig({
    activeId: "custom-shifts",
    layouts: [{
      id: "custom-shifts",
      name: "Shift board",
      starter: "today",
      widgets: [
        { id: "salesLabor", enabled: true, column: "two" },
        { id: "myShifts", enabled: true, column: "one" },
        { id: "weekTodos", enabled: true, column: "one" },
      ],
    }],
  });
  const layout = parsed.layouts[0];
  assert.equal(parsed.activeId, "custom-shifts");
  assert.equal(layout.widgets.some((item) => item.id === "myShifts" && item.enabled), true);
});
