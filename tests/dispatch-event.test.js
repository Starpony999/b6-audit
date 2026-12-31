import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installDom } from "./dom-harness.js";
import { clearCertViewCache, renderCerts } from "../js/certs.js";
import { renderSettings } from "../js/settings.js";
import { STORE_LEVELS } from "../js/roles.js";
import { setToken } from "../js/api.js";
import { clearApiReadCache } from "../js/api-cache.js";
import { clearScreenCaches } from "../js/screen-cache.js";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EVENT_ERROR = "Failed to execute 'dispatchEvent' on 'EventTarget': parameter 1 is not of type 'Event'.";

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
  };
}

function requireEvent(event) {
  if (!(event instanceof Event)) throw new TypeError(EVENT_ERROR);
}

function installStrictEvents(document) {
  const proto = Object.getPrototypeOf(document.createElement("div"));
  const orig = proto.dispatchEvent;
  proto.dispatchEvent = function dispatchEvent(event) {
    requireEvent(event);
    const result = orig.call(this, event);
    if (event.bubbles) {
      let node = this.parentElement;
      while (node) {
        orig.call(node, event);
        node = node.parentElement;
      }
    }
    return result;
  };
  const docOrig = document.dispatchEvent.bind(document);
  document.dispatchEvent = function dispatchEvent(event) {
    requireEvent(event);
    return docOrig(event);
  };
}

function frontendJsFiles() {
  const files = [];
  const walk = (dir) => {
    fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "vendor") return;
        walk(full);
        return;
      }
      if (entry.name.endsWith(".js")) files.push(full);
    });
  };
  walk(path.join(repo, "js"));
  walk(path.join(repo, "ziggis-quiz", "js"));
  return files;
}

function certHome(sessions) {
  return {
    ok: true,
    sessions,
    stores: [
      { code: "WPR", label: "Pizza Ranch Wentzville" },
      { code: "CPR", label: "Pizza Ranch Cottleville" },
    ],
    templates: [],
  };
}

const sam = {
  sessionId: "sess-sam",
  employeeFirst: "Sam",
  employeeLast: "Lee",
  certName: "Dish",
  store: "WPR",
  status: "passed",
  scorePct: 100,
  latestCertifierName: "Cassidy",
  latestDate: "2026-04-01",
};

const riley = {
  sessionId: "sess-riley",
  employeeFirst: "Riley",
  employeeLast: "Ng",
  certName: "Dish",
  store: "CPR",
  status: "needs_retake",
  scorePct: 40,
  latestCertifierName: "Cassidy",
  latestDate: "2026-04-02",
};

const admin = {
  userId: "admin-1",
  name: "Cassidy",
  email: "cassidy@example.com",
  role: "admin",
  admin: true,
};

function cardHtml(root) {
  return Array.from(root.querySelectorAll(".card")).map((card) => String(card.innerHTML || "")).join("\n");
}

const document = installDom();
installStrictEvents(document);
globalThis.window = globalThis;
globalThis.location = { hash: "#/certifications", hostname: "app.b6management.com" };

function boot() {
  globalThis.localStorage = memory();
  globalThis.sessionStorage = memory();
  setToken("dispatch-token");
  clearScreenCaches();
  clearApiReadCache();
  clearCertViewCache();
  document.body.textContent = "";
  const root = document.createElement("div");
  root.id = "certsBox";
  document.body.appendChild(root);
  return { document, root };
}

test("the test DOM rejects a plain object the way a browser does", () => {
  const { document, root } = boot();
  assert.throws(() => root.dispatchEvent({ type: "change" }), { name: "TypeError", message: EVENT_ERROR });
  assert.throws(() => document.dispatchEvent({ type: "input" }), { name: "TypeError", message: EVENT_ERROR });
  root.dispatchEvent(new Event("change", { bubbles: true }));
});

test("frontend scripts pass Event objects to dispatchEvent", () => {
  const offenders = [];
  frontendJsFiles().forEach((file) => {
    const source = fs.readFileSync(file, "utf8");
    if (/dispatchEvent\(\s*\{/.test(source)) offenders.push(path.relative(repo, file));
  });
  assert.deepEqual(offenders, []);
});

test("Certifications loads with no cached list", async () => {
  const { root } = boot();
  globalThis.fetch = async () => ({ text: async () => JSON.stringify(certHome([sam, riley])) });
  await renderCerts({ certScreen: "list" }, admin);
  assert.equal(String(root.innerHTML || "").includes(EVENT_ERROR), false);
  assert.ok(root.querySelector("#certStoreFilter"));
  assert.ok(root.querySelector("#certStatusFilter"));
  assert.ok(root.querySelector("#certNameFilter"));
  assert.match(cardHtml(root), /Sam Lee/);
  assert.match(cardHtml(root), /Riley Ng/);
});

test("Certifications loads from a cached list and keeps restored filters", async () => {
  const { root } = boot();
  let payload = certHome([sam, riley]);
  let release;
  globalThis.fetch = async () => ({ text: async () => JSON.stringify(payload) });
  await renderCerts({ certScreen: "list" }, admin);
  assert.ok(root.querySelector("#certStoreFilter"));

  // Cached paint happens first. Filters set while the fresh list is in flight
  // have to survive the redraw when that fresh list arrives.
  clearApiReadCache();
  payload = certHome([sam, riley, Object.assign({}, sam, { sessionId: "sess-sam-2", employeeLast: "Lee" })]);
  globalThis.fetch = async () => {
    await new Promise((resolve) => { release = resolve; });
    return { text: async () => JSON.stringify(payload) };
  };
  const pending = renderCerts({ certScreen: "list" }, admin);
  await Promise.resolve();
  await Promise.resolve();
  assert.ok(root.querySelector("#certStoreFilter"), "cached list painted");

  const store = root.querySelector("#certStoreFilter");
  store.value = "WPR";
  store.dispatchEvent(new Event("change", { bubbles: true }));
  const name = root.querySelector("#certNameFilter");
  name.value = "Sam";
  name.dispatchEvent(new Event("input", { bubbles: true }));
  assert.match(cardHtml(root), /Sam Lee/);
  assert.equal(cardHtml(root).includes("Riley Ng"), false);

  release();
  await pending;

  assert.equal(String(root.innerHTML || "").includes(EVENT_ERROR), false);
  assert.equal(root.querySelector("#certStoreFilter").value, "WPR");
  assert.equal(root.querySelector("#certNameFilter").value, "Sam");
  assert.match(cardHtml(root), /Sam Lee/);
  assert.equal(cardHtml(root).includes("Riley Ng"), false);
});

test("Certifications cached visit still paints when the fresh list matches", async () => {
  const { root } = boot();
  globalThis.fetch = async () => ({ text: async () => JSON.stringify(certHome([sam, riley])) });
  await renderCerts({ certScreen: "list" }, admin);
  clearApiReadCache();
  await renderCerts({ certScreen: "list" }, admin);
  assert.equal(String(root.innerHTML || "").includes(EVENT_ERROR), false);
  assert.ok(root.querySelector("#certStoreFilter"));
  assert.match(cardHtml(root), /Sam Lee/);
  assert.match(cardHtml(root), /Riley Ng/);
});

test("Settings restore re-applies a typed View as search", () => {
  const { document } = boot();
  const root = document.createElement("div");
  document.body.appendChild(root);
  const ctx = {
    user: admin,
    stores: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    storage: memory(),
    api() { return Promise.resolve({}); },
    canViewAs: true,
    section: "view-as",
    levels: STORE_LEVELS,
    storeChoices: [{ code: "WPR", label: "Pizza Ranch Wentzville" }],
    people: [
      { userId: "brian-1", name: "Brian", email: "brian@example.com", active: true },
      { userId: "sam-1", name: "Sam", email: "sam@example.com", active: true },
    ],
  };
  renderSettings(root, ctx);
  const search = root.querySelector("#viewAsSearch");
  search.value = "Bri";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  assert.match(root.querySelector("#viewAsPeople").textContent, /Brian/);
  assert.equal(root.querySelector("#viewAsPeople").textContent.includes("Sam"), false);

  renderSettings(root, ctx);
  assert.equal(root.querySelector("#viewAsSearch").value, "Bri");
  assert.match(root.querySelector("#viewAsPeople").textContent, /Brian/);
  assert.equal(root.querySelector("#viewAsPeople").textContent.includes("Sam"), false);
});
