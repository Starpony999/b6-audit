import test from "node:test";
import assert from "node:assert/strict";
import { installDom } from "./dom-harness.js";
import { renderRequestAssignmentCard } from "../js/request-settings.js";

installDom();

const settings = {
  stores: [{
    code: "CPR",
    gms: [{ email: "morgan@example.com", name: "Morgan" }],
    candidates: [
      { email: "morgan@example.com", name: "Morgan", roleLabel: "Senior Management", gm: true },
      { email: "riley@example.com", name: "Riley", roleLabel: "Manager", gm: false },
    ],
    types: [{ kind: "donation", label: "Donation / Sponsorship", assignees: ["riley@example.com"] }],
  }],
};

test("store request settings lock the GM and stay hidden from managers", async () => {
  const managerCard = renderRequestAssignmentCard(
    { email: "riley@example.com", role: "manager", storeRoles: { CPR: "manager" } },
    { api: async () => settings },
  );
  assert.equal(managerCard, null);

  const card = renderRequestAssignmentCard(
    { email: "morgan@example.com", role: "gm", storeRoles: { CPR: "gm" } },
    { api: async () => settings },
  );
  document.body.appendChild(card);
  for (let i = 0; i < 20 && !card.querySelector("input"); i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  const boxes = [...card.querySelectorAll("input")].filter((box) => box.type === "checkbox");
  const gm = boxes.find((box) => box.value === "morgan@example.com");
  const manager = boxes.find((box) => box.value === "riley@example.com");
  assert.equal(gm.checked, true);
  assert.equal(gm.disabled, true);
  assert.equal(manager.checked, true);
  assert.equal(manager.disabled, false);
  assert.match(card.textContent, /GM, always included/);
});
