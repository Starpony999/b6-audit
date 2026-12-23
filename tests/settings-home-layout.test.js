import test from "node:test";
import assert from "node:assert/strict";
import { installDom } from "./dom-harness.js";
import { renderSettings } from "../js/settings.js";
import {
  readHomeLayout,
  readHomeLayoutConfig,
  starterWidgets,
  writeHomeLayoutConfig,
} from "../js/home-layout.js";
import { VIEW_AS_BLOCKED_MESSAGE } from "../js/view-as.js";

installDom();

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  };
}

function manager(config) {
  return {
    name: "Abbey Stone",
    email: "abbey@example.com",
    role: "manager",
    homeLayoutConfig: config,
  };
}

function customConfig(activeId) {
  return {
    activeId: activeId || "scorecard",
    layouts: [{
      id: "custom-morning",
      name: "Morning shift",
      starter: "today",
      widgets: starterWidgets("today"),
    }],
  };
}

async function settle() {
  await Promise.resolve();
  await Promise.resolve();
}

function mount(ctx) {
  const root = document.createElement("div");
  document.body.appendChild(root);
  renderSettings(root, Object.assign({
    user: manager(customConfig()),
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    storage: memory(),
    theme: "b6",
    api(action, payload) {
      if (action === "saveHomeLayoutConfig") {
        return Promise.resolve({ ok: true, homeLayoutConfig: payload && payload.homeLayoutConfig });
      }
      return Promise.resolve({});
    },
  }, ctx || {}));
  return root;
}

function choice(root, id) {
  const input = root.querySelectorAll("#settings-layout input").find((node) => node.value === id);
  return input ? input.closest(".layout-choice") : null;
}

test("Settings lists custom layouts from the account even before Home has been opened", () => {
  const user = manager(customConfig("custom-morning"));
  const root = mount({ user, storage: memory() });
  const cards = root.querySelectorAll("#settings-layout .layout-choice");
  assert.equal(cards.length, 2);
  assert.equal(choice(root, "scorecard").querySelector("strong").textContent, "Store Scorecard");
  assert.equal(choice(root, "custom-morning").querySelector("strong").textContent, "Morning shift");
  assert.equal(root.querySelector(".layout-choice.is-current input").value, "custom-morning");
});

test("changing the Home layout in Settings calls saveHomeLayoutConfig and persists the active layout", async () => {
  const storage = memory();
  const user = manager(customConfig("scorecard"));
  writeHomeLayoutConfig(storage, user.email, user.homeLayoutConfig);
  const calls = [];
  const picked = [];
  const root = mount({
    user,
    storage,
    api(action, payload) {
      calls.push({ action, payload });
      if (action === "saveHomeLayoutConfig") {
        return Promise.resolve({ ok: true, homeLayoutConfig: payload.homeLayoutConfig });
      }
      return Promise.resolve({});
    },
    onLayout(id) { picked.push(id); },
  });
  choice(root, "custom-morning").querySelector("strong").click();
  await settle();
  const save = calls.find((call) => call.action === "saveHomeLayoutConfig");
  assert.ok(save);
  assert.equal(save.payload.homeLayoutConfig.activeId, "custom-morning");
  assert.equal(save.payload.homeLayoutConfig.layouts[0].name, "Morning shift");
  assert.equal(user.homeLayoutConfig.activeId, "custom-morning");
  assert.equal(readHomeLayout(storage, user, [{ code: "WPR" }]), "custom-morning");
  assert.equal(readHomeLayoutConfig(storage, user).activeId, "custom-morning");
  assert.deepEqual(picked, ["custom-morning"]);
  assert.match(root.querySelector('#settings-layout [role="status"]').textContent, /Morning shift/);
  assert.equal(root.querySelector(".layout-choice.is-current input").value, "custom-morning");
});

test("a failed Settings layout save reverts the choice and does not update the account", async () => {
  const storage = memory();
  const user = manager(customConfig("scorecard"));
  writeHomeLayoutConfig(storage, user.email, user.homeLayoutConfig);
  const root = mount({
    user,
    storage,
    api() {
      return Promise.reject(Object.assign(new Error("The account could not be updated."), { code: "offline" }));
    },
  });
  choice(root, "custom-morning").querySelector("strong").click();
  await settle();
  assert.equal(user.homeLayoutConfig.activeId, "scorecard");
  assert.equal(readHomeLayout(storage, user, [{ code: "WPR" }]), "scorecard");
  assert.equal(root.querySelector(".layout-choice.is-current input").value, "scorecard");
  const status = root.querySelector('#settings-layout [role="status"]');
  assert.equal(status.className, "error");
  assert.match(status.textContent, /could not be updated/);
});

test("View as mode does not claim a Settings layout change was saved to the account", async () => {
  const storage = memory();
  const user = manager(customConfig("scorecard"));
  writeHomeLayoutConfig(storage, user.email, user.homeLayoutConfig);
  const calls = [];
  const root = mount({
    user,
    storage,
    viewingAs: { mode: "user", readOnly: true, userId: "brian-1" },
    api(action, payload) {
      calls.push({ action, payload });
      return Promise.resolve({ ok: true, homeLayoutConfig: payload && payload.homeLayoutConfig });
    },
  });
  choice(root, "custom-morning").querySelector("strong").click();
  await settle();
  assert.equal(calls.some((call) => call.action === "saveHomeLayoutConfig"), false);
  assert.equal(user.homeLayoutConfig.activeId, "scorecard");
  assert.equal(readHomeLayout(storage, user, [{ code: "WPR" }]), "scorecard");
  const status = root.querySelector('#settings-layout [role="status"]');
  assert.equal(status.className, "error");
  assert.equal(status.textContent, VIEW_AS_BLOCKED_MESSAGE);
  assert.equal(status.textContent.includes("Saved. Home is using"), false);
});
