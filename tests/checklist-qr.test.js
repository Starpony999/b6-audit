import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDom, keydown } from "./dom-harness.js";
import { closeChecklistPoster, openChecklistPoster } from "../js/checklist-qr.js";
import { logOpenUrl } from "../js/start-link.js";

const stores = [
  { code: "WPR", label: "Pizza Ranch Wentzville" },
  { code: "CPR", label: "Pizza Ranch Cottleville" },
];

const checklist = {
  templateId: "tpl-open",
  name: "Opening",
  appliesTo: "RANCH",
  appliesStores: ["WPR", "CPR"],
};

const audit = {
  templateId: "audit-open",
  name: "Kitchen audit",
  appliesTo: "ALL",
};

function supportInnerHtml(doc) {
  const proto = Object.getPrototypeOf(doc.body);
  if (Object.getOwnPropertyDescriptor(proto, "innerHTML")) return;
  Object.defineProperty(proto, "innerHTML", {
    configurable: true,
    get() { return this._html || ""; },
    set(value) {
      Array.from(this.children).forEach((child) => this.removeChild(child));
      this._text = "";
      this._html = String(value == null ? "" : value);
    },
  });
}

function installWindow() {
  const listeners = {};
  const win = {
    addEventListener(type, fn) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(fn);
    },
    removeEventListener(type, fn) {
      listeners[type] = (listeners[type] || []).filter((listener) => listener !== fn);
    },
    dispatchEvent(event) {
      (listeners[event.type] || []).slice().forEach((fn) => fn(event));
    },
    print() {},
  };
  globalThis.window = win;
  return win;
}

function mount() {
  const doc = installDom();
  supportInnerHtml(doc);
  const win = installWindow();
  return { doc, win };
}

function overlay(doc) {
  return doc.body.querySelector(".qr-poster-overlay");
}

function openChecklistQr() {
  openChecklistPoster(checklist, stores, {
    urlFor: logOpenUrl,
    help: "Scan with your phone camera to open this checklist",
  });
}

function openAuditQr() {
  openChecklistPoster(audit, stores);
}

function assertClosed(doc) {
  assert.equal(overlay(doc), null);
  assert.equal(doc.body.classList.contains("qr-poster-open"), false);
}

test("the Checklist QR popup closes on hashchange and browser Back", () => {
  const { doc, win } = mount();
  openChecklistQr();
  assert.ok(overlay(doc));
  assert.equal(overlay(doc).getAttribute("aria-label"), "Checklist QR code");
  assert.equal(doc.body.classList.contains("qr-poster-open"), true);

  win.dispatchEvent({ type: "hashchange" });
  assertClosed(doc);

  openChecklistQr();
  assert.ok(overlay(doc));
  win.dispatchEvent({ type: "popstate" });
  assertClosed(doc);
});

test("the Audit QR popup closes on hashchange and browser Back", () => {
  const { doc, win } = mount();
  openAuditQr();
  assert.ok(overlay(doc));
  assert.match(overlay(doc).textContent, /Kitchen audit/);

  win.dispatchEvent({ type: "hashchange" });
  assertClosed(doc);

  openAuditQr();
  assert.ok(overlay(doc));
  win.dispatchEvent({ type: "popstate" });
  assertClosed(doc);
});

test("route rendering closes any open Checklist or Audit QR popup", () => {
  const { doc } = mount();
  openChecklistQr();
  assert.ok(overlay(doc));
  closeChecklistPoster();
  assertClosed(doc);

  openAuditQr();
  assert.ok(overlay(doc));
  closeChecklistPoster();
  assertClosed(doc);
});

test("Close, Escape, and clicking outside still dismiss the QR popup", () => {
  const { doc } = mount();
  openChecklistQr();
  const close = Array.from(overlay(doc).querySelectorAll("button")).find((button) => button.textContent === "Close");
  close.click();
  assertClosed(doc);

  openChecklistQr();
  keydown("Escape");
  assertClosed(doc);

  openAuditQr();
  overlay(doc).dispatchEvent({ type: "click", target: overlay(doc) });
  assertClosed(doc);
});

test("Builder Checklists, Builder Audits, and the route renderer share the QR popup closer", () => {
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  const builder = fs.readFileSync(new URL("../js/builder.js", import.meta.url), "utf8");
  const logs = fs.readFileSync(new URL("../js/logs.js", import.meta.url), "utf8");
  const qr = fs.readFileSync(new URL("../js/checklist-qr.js", import.meta.url), "utf8");

  assert.match(builder, /openChecklistPoster\(template/);
  assert.match(logs, /openChecklistPoster\(template/);
  assert.match(app, /openChecklistPoster\(template, viewingStores\(\)\)/);
  assert.match(qr, /window\.addEventListener\("hashchange", onRouteChange\)/);
  assert.match(qr, /window\.addEventListener\("popstate", onRouteChange\)/);
  assert.match(app, /import \{ closeChecklistPoster, openChecklistPoster \} from "\.\/checklist-qr\.js"/);
  assert.match(app, /function applyRoute\(route\) \{\n  closeChecklistPoster\(\);/);
  assert.match(app, /window\.addEventListener\("hashchange", \(\) => \{\n    closeChecklistPoster\(\);/);
  assert.match(app, /async function logout\(\) \{\n  closeChecklistPoster\(\);/);
  assert.match(app, /async function beginViewAs\(spec\) \{\n  closeChecklistPoster\(\);/);
  assert.match(app, /async function exitViewAs\(\) \{\n  closeChecklistPoster\(\);/);
});
