import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";

function boot() {
  const h = createHarness();
  h.call({
    action: "bootstrapAdmin",
    name: "Test Admin",
    email: "admin@example.com",
    password: "correct-horse",
    passwordConfirm: "correct-horse",
    bootstrapSecret: "setup-phrase-for-tests-only",
  });
  const admin = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" }).token;
  h.call({ action: "addUser", token: admin, name: "Ranch Team", email: "ranch@example.com", storeRoles: { WPR: "team" }, password: "shared-secret", mustChangePassword: false });
  h.call({ action: "addUser", token: admin, name: "Zig Team", email: "zig@example.com", storeRoles: { WZ: "team" }, password: "shared-secret", mustChangePassword: false });
  const ranch = h.call({ action: "login", email: "ranch@example.com", password: "shared-secret" }).token;
  const zig = h.call({ action: "login", email: "zig@example.com", password: "shared-secret" }).token;
  return { h, admin, ranch, zig };
}

const PDF = Buffer.from("%PDF-1.4 handbook").toString("base64");

test("an admin can set a handbook from a Drive PDF or a Google Doc, and staff only read their brand", () => {
  const { h, admin, ranch, zig } = boot();
  h.addDriveFile("ranch-pdf-file-id-01", { name: "Pizza Ranch Team Member Handbook v2.6", mimeType: "application/pdf", content: "%PDF-1.4 ranch" });
  h.addDriveFile("zig-doc-file-id-0001", {
    name: "Ziggi's Employee Handbook Missouri v2.1",
    mimeType: "application/vnd.google-apps.document",
    content: "doc",
    pdfBytes: Array.from(Buffer.from("%PDF-1.4 ziggis")),
  });

  const denied = h.call({
    action: "setHandbook",
    token: ranch,
    brand: "ranch",
    label: "Pizza Ranch Team Member Handbook v2.6",
    effectiveDate: "2026-12-14",
    driveLink: "https://drive.google.com/file/d/ranch-pdf-file-id-01/view",
  });
  assert.equal(denied.ok, false);

  const saved = h.call({
    action: "setHandbook",
    token: admin,
    brand: "ranch",
    label: "Pizza Ranch Team Member Handbook v2.6",
    effectiveDate: "2026-12-14",
    driveLink: "https://drive.google.com/file/d/ranch-pdf-file-id-01/view",
  });
  assert.equal(saved.ok, true, saved.message);
  assert.equal(saved.ranch.ready, true);
  assert.equal(saved.ranch.label, "Pizza Ranch Team Member Handbook v2.6");

  const zigSaved = h.call({
    action: "setHandbook",
    token: admin,
    brand: "ziggis",
    label: "Ziggi's Employee Handbook Missouri v2.1",
    effectiveDate: "2026-12-14",
    driveLink: "https://docs.google.com/document/d/zig-doc-file-id-0001/edit",
  });
  assert.equal(zigSaved.ok, true, zigSaved.message);

  const ranchFile = h.call({ action: "getHandbookFile", token: ranch, brand: "ranch", metaOnly: true });
  assert.equal(ranchFile.ok, true, ranchFile.message);
  assert.equal(ranchFile.label, "Pizza Ranch Team Member Handbook v2.6");
  const ranchWrong = h.call({ action: "getHandbookFile", token: ranch, brand: "ziggis", metaOnly: true });
  assert.equal(ranchWrong.ok, false);
  const zigFile = h.call({ action: "getHandbookFile", token: zig, brand: "ziggis", metaOnly: true });
  assert.equal(zigFile.ok, true, zigFile.message);
});

test("a failed handbook swap leaves the previous version in place", () => {
  const { h, admin } = boot();
  h.addDriveFile("ranch-pdf-file-id-01", { mimeType: "application/pdf", content: "%PDF-1.4 ranch" });
  const first = h.call({
    action: "setHandbook",
    token: admin,
    brand: "ranch",
    label: "Pizza Ranch Team Member Handbook v2.6",
    effectiveDate: "2026-12-14",
    driveLink: "ranch-pdf-file-id-01",
  });
  assert.equal(first.ok, true, first.message);
  const failed = h.call({
    action: "setHandbook",
    token: admin,
    brand: "ranch",
    label: "Pizza Ranch Team Member Handbook v2.7",
    effectiveDate: "2026-12-20",
    driveLink: "https://drive.google.com/file/d/missing-file-id-0001/view",
  });
  assert.equal(failed.ok, false);
  assert.match(failed.message, /noreply\.b6ranch@gmail\.com/);
  const settings = h.call({ action: "getHandbookSettings", token: admin });
  assert.equal(settings.ranch.label, "Pizza Ranch Team Member Handbook v2.6");
  assert.equal(settings.ranch.fileId, "ranch-pdf-file-id-01");
});

test("an uploaded PDF becomes the current handbook without a public Drive link", () => {
  const { h, admin, ranch } = boot();
  const saved = h.call({
    action: "setHandbook",
    token: admin,
    brand: "ranch",
    label: "Pizza Ranch Team Member Handbook v2.6",
    effectiveDate: "2026-12-14",
    pdfBase64: PDF,
    fileName: "handbook.pdf",
  });
  assert.equal(saved.ok, true, saved.message);
  const chunk = h.call({ action: "getHandbookFile", token: ranch, brand: "ranch", offset: 0, length: 512000 });
  assert.equal(chunk.ok, true, chunk.message);
  assert.ok(chunk.data);
  const file = [...h.driveFiles.values()].find((entry) => entry.name === "handbook.pdf");
  assert.ok(file);
  assert.equal(file._sharingChanged, undefined);
});

test("View as cannot save a handbook", () => {
  const { h, admin } = boot();
  h.addDriveFile("ranch-pdf-file-id-01", { mimeType: "application/pdf", content: "%PDF-1.4 ranch" });
  const blocked = h.call({
    action: "setHandbook",
    token: admin,
    viewAs: { role: "team", stores: ["WPR"] },
    brand: "ranch",
    label: "Pizza Ranch Team Member Handbook v2.6",
    effectiveDate: "2026-12-14",
    driveLink: "ranch-pdf-file-id-01",
  });
  assert.equal(blocked.ok, false);
});
