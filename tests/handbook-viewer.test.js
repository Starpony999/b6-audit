// Handbook brand switching must drop the previous pages and ignore a slower load.
import test from "node:test";
import assert from "node:assert/strict";
import { installDom } from "./dom-harness.js";
import { renderHandbookPage } from "../js/handbook.js";

const PDF = {
  ranch: Buffer.from("%PDF-1.4 ranch-handbook").toString("base64"),
  ziggis: Buffer.from("%PDF-1.4 ziggis-handbook").toString("base64"),
};

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function admin() {
  return { role: "admin", admin: true, email: "admin@example.com", name: "Admin" };
}

function status() {
  return {
    ranch: { ready: true, label: "Pizza Ranch Team Member Handbook v2.6", effectiveDate: "2026-12-14" },
    ziggis: { ready: true, label: "Ziggi's Employee Handbook Missouri v2.1", effectiveDate: "2026-12-14" },
  };
}

test("switching handbook brands removes the previous pages and ignores a slower earlier load", async () => {
  const doc = installDom();
  globalThis.window = globalThis;
  const created = [];
  const revoked = [];
  const realCreate = URL.createObjectURL.bind(URL);
  const realRevoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (blob) => {
    const url = realCreate(blob);
    created.push(url);
    return url;
  };
  URL.revokeObjectURL = (url) => {
    revoked.push(url);
    return realRevoke(url);
  };

  let releaseRanch;
  const ranchGate = new Promise((resolve) => { releaseRanch = resolve; });
  let ranchStarted = false;
  const api = async (action, payload) => {
    if (action === "getHandbookStatus") return status();
    if (action !== "getHandbookFile") throw new Error("unexpected " + action);
    const brand = payload.brand;
    if (payload.metaOnly) {
      if (brand === "ranch") {
        ranchStarted = true;
        await ranchGate;
      }
      const bytes = Buffer.from(PDF[brand], "base64");
      return { size: bytes.length, chunkSize: bytes.length, versionId: brand + "-v1" };
    }
    return { data: PDF[brand], versionId: brand + "-v1" };
  };

  const root = doc.createElement("div");
  doc.body.appendChild(root);
  const pending = renderHandbookPage(root, {
    user: admin(),
    stores: [{ code: "WPR" }, { code: "WZ" }],
    api,
  });

  for (let i = 0; i < 40 && !ranchStarted; i += 1) await delay(10);
  assert.equal(ranchStarted, true);
  const zig = Array.from(root.querySelectorAll("button")).find((button) => button.textContent === "Ziggi's");
  assert.ok(zig);
  zig.click();

  for (let i = 0; i < 40; i += 1) {
    const open = root.querySelector(".handbook-open");
    if (open && /^blob:/.test(open.href || "")) break;
    await delay(10);
  }
  assert.match(root.querySelector(".handbook-meta").textContent, /Ziggi/);
  assert.equal(root.querySelectorAll(".handbook-pages").length, 1);
  const zigUrl = root.querySelector(".handbook-open").href;
  assert.match(zigUrl, /^blob:/);

  releaseRanch();
  await pending;
  await delay(30);

  assert.equal(root.querySelectorAll(".handbook-pages").length, 1);
  assert.equal(root.querySelectorAll(".handbook-meta").length, 1);
  assert.match(root.querySelector(".handbook-meta").textContent, /Ziggi/);
  assert.equal(root.querySelector(".handbook-open").href, zigUrl);
  assert.equal(created.includes(zigUrl), true);
  created.filter((url) => url !== zigUrl).forEach((url) => {
    assert.equal(revoked.includes(url), true);
  });

  URL.createObjectURL = realCreate;
  URL.revokeObjectURL = realRevoke;
});

test("switching handbook brands after pages are showing replaces the old handbook", async () => {
  const doc = installDom();
  globalThis.window = globalThis;
  const revoked = [];
  const realRevoke = URL.revokeObjectURL.bind(URL);
  URL.revokeObjectURL = (url) => {
    revoked.push(url);
    return realRevoke(url);
  };
  const api = async (action, payload) => {
    if (action === "getHandbookStatus") return status();
    const bytes = Buffer.from(PDF[payload.brand], "base64");
    if (payload.metaOnly) return { size: bytes.length, chunkSize: bytes.length, versionId: payload.brand + "-v1" };
    return { data: PDF[payload.brand], versionId: payload.brand + "-v1" };
  };
  const root = doc.createElement("div");
  doc.body.appendChild(root);
  await renderHandbookPage(root, {
    user: admin(),
    stores: [{ code: "WPR" }, { code: "WZ" }],
    api,
  });
  assert.match(root.querySelector(".handbook-meta").textContent, /Pizza Ranch/);
  assert.equal(root.querySelectorAll(".handbook-pages").length, 1);
  const firstUrl = root.querySelector(".handbook-open").href;

  const zig = Array.from(root.querySelectorAll("button")).find((button) => button.textContent === "Ziggi's");
  zig.click();
  for (let i = 0; i < 40 && !/Ziggi/.test((root.querySelector(".handbook-meta") || {}).textContent || ""); i += 1) await delay(10);

  assert.equal(root.querySelectorAll(".handbook-pages").length, 1);
  assert.equal(root.querySelectorAll(".handbook-meta").length, 1);
  assert.match(root.querySelector(".handbook-meta").textContent, /Ziggi/);
  assert.notEqual(root.querySelector(".handbook-open").href, firstUrl);
  assert.equal(revoked.includes(firstUrl), true);
  URL.revokeObjectURL = realRevoke;
});
