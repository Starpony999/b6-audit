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
  assert.equal(settings.ranch.label, "Pizza Ranch Team Member Handbook v2.6");
  assert.ok(settings.ranch.fileId);
});

function uploadPdf(h, token, bytes, brand) {
  const started = h.call({
    action: "startHandbookUpload",
    token,
    brand,
    fileName: "handbook.pdf",
    size: bytes.length,
  });
  assert.equal(started.ok, true, started.message);
  const chunkSize = started.chunkSize;
  let index = 0;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.subarray(offset, offset + chunkSize);
    const sent = h.call({
      action: "uploadHandbookChunk",
      token,
      uploadId: started.uploadId,
      index,
      data: Buffer.from(slice).toString("base64"),
    });
    assert.equal(sent.ok, true, sent.message);
    index += 1;
  }
  return h.call({
    action: "finishHandbookUpload",
    token,
    uploadId: started.uploadId,
    brand,
    label: "Pizza Ranch Team Member Handbook v2.6",
    effectiveDate: "2026-12-14",
  });
}

test("an uploaded PDF becomes the current handbook without a public Drive link", () => {
  const { h, admin, ranch } = boot();
  const bytes = Buffer.from("%PDF-1.4 handbook");
  const saved = uploadPdf(h, admin, bytes, "ranch");
  assert.equal(saved.ok, true, saved.message);
  const chunk = h.call({ action: "getHandbookFile", token: ranch, brand: "ranch", offset: 0, length: 512000, versionId: saved.ranch.versionId });
  assert.equal(chunk.ok, true, chunk.message);
  assert.ok(chunk.data);
  const file = [...h.driveFiles.values()].find((entry) => entry.name === "handbook.pdf");
  assert.ok(file);
  assert.equal(file._sharingChanged, undefined);
});

test("a multi-megabyte PDF upload goes through doPost and staff can read it back", () => {
  const { h, admin, ranch } = boot();
  const bytes = Buffer.alloc(2_500_000, 0x20);
  Buffer.from("%PDF-1.4 multi-megabyte handbook").copy(bytes, 0);
  const tooBigForNormal = h.raw({
    action: "setHandbook",
    token: admin,
    brand: "ranch",
    label: "x",
    effectiveDate: "2026-12-14",
    driveLink: "ranch-pdf-file-id-01",
    padding: "x".repeat(210000),
  });
  assert.equal(tooBigForNormal.error, "too-large");
  const saved = uploadPdf(h, admin, bytes, "ranch");
  assert.equal(saved.ok, true, saved.message);
  const meta = h.call({ action: "getHandbookFile", token: ranch, brand: "ranch", metaOnly: true });
  assert.equal(meta.ok, true, meta.message);
  assert.equal(meta.size, bytes.length);
  assert.ok(meta.chunkSize >= 4 * 1024 * 1024);
  const parts = [];
  for (let offset = 0; offset < meta.size; offset += meta.chunkSize) {
    const piece = h.call({
      action: "getHandbookFile",
      token: ranch,
      brand: "ranch",
      offset,
      length: meta.chunkSize,
      versionId: meta.versionId,
    });
    assert.equal(piece.ok, true, piece.message);
    parts.push(Buffer.from(piece.data, "base64"));
  }
  const assembled = Buffer.concat(parts);
  assert.equal(assembled.length, bytes.length);
  assert.equal(assembled.subarray(0, 8).toString(), "%PDF-1.4");
  const me = h.call({ action: "me", token: ranch });
  assert.equal(me.handbook.ranch.ready, true);
  assert.equal(me.handbook.ziggis, undefined);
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
