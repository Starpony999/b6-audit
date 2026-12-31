import test from "node:test";
import assert from "node:assert/strict";
import { installDom } from "./dom-harness.js";
import { renderSettings } from "../js/settings.js";
import { invalidateHome, paintHome } from "../js/home.js";
import {
  buildHomeModel,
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

function mountSettings(ctx) {
  const root = document.createElement("div");
  document.body.appendChild(root);
  renderSettings(root, Object.assign({
    user: manager(customConfig()),
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    storage: memory(),
    theme: "b6",
    api() { return Promise.resolve({}); },
  }, ctx || {}));
  return root;
}

function paintHomeLayout(user, extras) {
  invalidateHome();
  const root = document.createElement("div");
  document.body.appendChild(root);
  const storage = (extras && extras.storage) || memory();
  const stores = [{ code: "WPR", label: "Pizza Ranch Wentzville" }];
  paintHome(root, buildHomeModel({
    user,
    stores,
    today: "2026-12-23",
    hour: 9,
    canTodos: true,
    canLogs: true,
  }), Object.assign({
    layout: readHomeLayout(storage, user, stores),
    layoutConfig: readHomeLayoutConfig(storage, user),
    storage,
    user,
    stores,
  }, extras || {}));
  return { root, storage };
}

function openMenu(root) {
  const button = Array.from(root.querySelectorAll("button")).find((node) => node.textContent === "Home layout");
  assert.ok(button);
  button.click();
  return root.querySelector(".home-layout-panel");
}

function clickLayout(root, title) {
  const node = Array.from(root.querySelectorAll("button")).find((item) => item.querySelector("strong") && item.querySelector("strong").textContent === title);
  assert.ok(node, title);
  node.click();
  return node;
}

test("Settings no longer offers Page layout; Home layout stays on Home", () => {
  const user = manager(customConfig("custom-morning"));
  const root = mountSettings({ user, storage: memory() });
  assert.equal(root.querySelector("#settings-layout"), null);
  assert.equal(root.textContent.includes("Page layout"), false);
  const home = paintHomeLayout(user, { storage: memory() });
  const panel = openMenu(home.root);
  assert.match(panel.textContent, /Store Scorecard/);
  assert.match(panel.textContent, /Morning shift/);
});

test("changing the Home layout on Home calls saveHomeLayoutConfig and persists the active layout", async () => {
  const storage = memory();
  const user = manager(customConfig("scorecard"));
  writeHomeLayoutConfig(storage, user.email, user.homeLayoutConfig);
  const calls = [];
  const picked = [];
  const { root } = paintHomeLayout(user, {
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
  openMenu(root);
  clickLayout(root, "Morning shift");
  await settle();
  const save = calls.find((call) => call.action === "saveHomeLayoutConfig");
  assert.ok(save);
  assert.equal(save.payload.homeLayoutConfig.activeId, "custom-morning");
  assert.equal(save.payload.homeLayoutConfig.layouts[0].name, "Morning shift");
  assert.equal(user.homeLayoutConfig.activeId, "custom-morning");
  assert.equal(readHomeLayout(storage, user, [{ code: "WPR" }]), "custom-morning");
  assert.equal(readHomeLayoutConfig(storage, user).activeId, "custom-morning");
  assert.deepEqual(picked, ["custom-morning"]);
});

test("a failed Home layout save still keeps the local choice and tells the person", async () => {
  const storage = memory();
  const user = manager(customConfig("scorecard"));
  writeHomeLayoutConfig(storage, user.email, user.homeLayoutConfig);
  const { root } = paintHomeLayout(user, {
    storage,
    api() {
      return Promise.reject(Object.assign(new Error("The account could not be updated."), { code: "offline" }));
    },
  });
  openMenu(root);
  clickLayout(root, "Morning shift");
  await settle();
  await settle();
  assert.equal(readHomeLayout(storage, user, [{ code: "WPR" }]), "custom-morning");
});

test("View as mode does not save a Home layout change to the account", async () => {
  const storage = memory();
  const user = manager(customConfig("scorecard"));
  writeHomeLayoutConfig(storage, user.email, user.homeLayoutConfig);
  const calls = [];
  const { root } = paintHomeLayout(user, {
    storage,
    viewingAs: { mode: "user", readOnly: true, userId: "brian-1" },
    api(action, payload) {
      calls.push({ action, payload });
      return Promise.resolve({ ok: true, homeLayoutConfig: payload && payload.homeLayoutConfig });
    },
  });
  openMenu(root);
  clickLayout(root, "Morning shift");
  await settle();
  assert.equal(calls.some((call) => call.action === "saveHomeLayoutConfig"), false);
  assert.equal(user.homeLayoutConfig.activeId, "scorecard");
  assert.equal(readHomeLayout(storage, user, [{ code: "WPR" }]), "scorecard");
  assert.match(root.textContent, new RegExp(VIEW_AS_BLOCKED_MESSAGE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});
