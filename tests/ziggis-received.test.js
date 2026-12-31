// Received deliveries added by the worker. All data is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import { sampleCatalog } from "./ziggis-fixture.js";
import { createDraftSaver } from "../js/inventory-draft.js";

const plain = (v) => JSON.parse(JSON.stringify(v));
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const KEY = "worker-key-for-tests";

function setup() {
  const h = createHarness();
  h.props.ZIGGIS_WORKER_KEY = KEY;
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const token = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" }).token;
  for (const store of ["WZ", "SPZ"]) ok(h.call({ action: "importZiggisCatalog", token, store, catalog: sampleCatalog(store) }));
  const call = (action, body = {}) => h.call(Object.assign({ action, token }, body));
  const worker = (action, body = {}) => h.call(Object.assign({ action, workerKey: KEY, store: "WZ", period: "2026 12" }, body));
  const session = ok(call("saveZiggisDraft", { store: "WZ", workflow: "monthly", period: "2026 12" })).session.id;
  const get = () => ok(call("getZiggisSession", { sessionId: session }));
  const save = (counts, extra = {}) => ok(call("saveZiggisDraft", Object.assign({ sessionId: session, revision: get().session.revision, splitVersion: 2, counts }, extra)));
  const receive = (lines, extra = {}) => worker("addZiggisReceived", Object.assign({
    receiptId: "sample-load-1", dryRun: false,
    lines: (lines || [{ itemId: "i1", qty: 5 }]).map((l) => Object.assign({ unit: "sheet" }, l)),
  }, extra));
  const snapshot = () => JSON.stringify(h.sheets);
  return { h, token, call, worker, session, get, save, receive, snapshot };
}

test("worker adds a delivery once and a retry is harmless, even after submit", () => {
  const s = setup();
  s.save({ "001|i1": { c: 3, e: 2 }, "001|i4": { c: 8, e: 1 } });
  const rev = s.get().session.revision;
  const r = ok(s.receive());
  assert.equal(r.alreadyApplied, false);
  assert.equal(r.lines[0].before.storage, 3);
  assert.equal(r.lines[0].before.total, 5);
  assert.equal(r.lines[0].after.storage, 8);
  assert.equal(r.lines[0].after.total, 10);
  assert.deepEqual(plain(s.get().counts.i1), { c: 8, e: 2 });
  assert.deepEqual(plain(s.get().counts.i4), { c: 8, e: 1 });
  assert.equal(s.get().session.revision, rev + 1);

  let before = s.snapshot();
  assert.equal(ok(s.receive()).alreadyApplied, true);
  assert.equal(s.snapshot(), before);
  assert.equal(s.receive([{ itemId: "i1", qty: 6 }]).error, "receipt-conflict");

  const submitted = ok(s.call("submitZiggisSession", { sessionId: s.session, counts: {}, orders: {}, splitVersion: 2 }));
  assert.equal(submitted.snapshot.rows.find((x) => x.id === "i1").qty, 10);
  before = s.snapshot();
  assert.equal(ok(s.receive()).alreadyApplied, true);
  assert.equal(s.snapshot(), before);
});

test("dry run and session reads return data without writing", () => {
  const s = setup();
  s.save({ "001|i1": { c: 3, e: 2 } });
  const before = s.snapshot();
  const dry = ok(s.receive(undefined, { dryRun: true }));
  assert.equal(dry.dryRun, true);
  assert.deepEqual([dry.lines[0].before.storage, dry.lines[0].after.storage], [3, 8]);
  const read = ok(s.worker("getZiggisOpenSession"));
  assert.equal(read.sessionId, s.session);
  assert.equal(read.status, "draft");
  assert.equal(read.countsSummary.total, 5);
  assert.ok(read.updatedAt);
  assert.equal(s.h.context.isReadAction_("getZiggisOpenSession"), true);
  const cat = ok(s.worker("getZiggisWorkerCatalog", { includeMonthly: true }));
  assert.equal(cat.catalog.monthly.length, 4);
  assert.ok(Array.isArray(cat.catalog.dry));
  assert.ok(cat.caseSplits);
  assert.equal(ok(s.worker("getZiggisWorkerCatalog")).catalog.monthly, undefined);
  assert.equal(s.snapshot(), before);
  ok(s.receive());
  assert.equal(ok(s.worker("getZiggisOpenSession")).receivedReceipts[0].receiptId, "sample-load-1");
});

test("worker actions require the worker key", () => {
  const s = setup();
  const before = s.snapshot();
  for (const action of ["addZiggisReceived", "getZiggisOpenSession"]) {
    const r = s.h.call({ action, workerKey: "wrong", store: "WZ", period: "2026 12", receiptId: "x", lines: [{ itemId: "i1", qty: 1, unit: "sheet" }] });
    assert.equal(r.error, "unauthorized");
    assert.equal(s.h.call({ action, store: "WZ", period: "2026 12" }).ok, false);
  }
  assert.equal(s.snapshot(), before);
});

test("two-unit items add to the sheet-unit raw slot", () => {
  const s = setup();
  ok(s.call("saveZiggisCaseSplit", { store: "WZ", id: "i1", on: true, caseLabel: "Cases", label: "Bottles", perCase: 12, sheetUnit: "smaller" }));
  const cat = sampleCatalog("WZ");
  cat.monthly.find((i) => i.id === "i3").uom = "Case";
  ok(s.call("importZiggisCatalog", { store: "WZ", catalog: cat }));
  ok(s.call("saveZiggisCaseSplit", { store: "WZ", id: "i3", on: true, caseLabel: "Cases", label: "Mugs", perCase: 4, sheetUnit: "larger" }));
  s.save({
    "001|i1": { c: 27, e: 3, sc: 2, sp: 3, fc: 0, fp: 3 },
    "999|i3": { c: 2, e: null },
  });
  const r = ok(s.receive([{ itemId: "i1", qty: 24 }, { itemId: "i3", qty: 3 }, { itemId: "l1", qty: 2 }]));
  const c = plain(s.get().counts);
  assert.deepEqual([c.i1.sc, c.i1.sp, c.i1.c, c.i1.e], [2, 27, 51, 3]);
  assert.deepEqual([c.i3.sc, c.i3.sp, c.i3.c], [5, null, 5]);
  assert.equal(c.l1.c, 2);
  assert.deepEqual(r.lines[0].after.raw, { sc: 2, sp: 27 });
});

test("deliveries go to the first primary count box and include a default only when blank", () => {
  const s = setup();
  ok(s.call("saveZiggisExtraLocations", { store: "WZ", changes: [{ id: "i2", extras: [{ unit: 0, shelf: 1, pos: 0 }] }] }));
  ok(s.call("saveZiggisCountBoxes", { store: "WZ", id: "i2", spot: "003", boxes: [{ id: "b1", label: "Left" }, { id: "b2", label: "Right" }] }));
  ok(s.call("saveZiggisCountBoxes", { store: "WZ", id: "i1", spot: "001", defaults: { "": { c: 1 } } }));
  s.save({
    "003|i2": { c: 5, e: 1, b: { b1: { c: 2 }, b2: { c: 3 } } },
    "000|i2~x1": { c: 4 },
  });
  ok(s.call("saveZiggisCaseSplit", { store: "WZ", id: "i4", on: true, caseLabel: "Cases", label: "Sleeves", perCase: 10, sheetUnit: "smaller" }));
  ok(s.call("saveZiggisCountBoxes", { store: "WZ", id: "i4", spot: "001", boxes: [{ id: "b1" }, { id: "b2" }] }));
  s.save({ "001|i4": { c: 13, e: null, b: { b1: { c: 10, sc: 1, sp: 0 }, b2: { c: 3, sc: 0, sp: 3 } } } });
  const r = ok(s.receive([{ itemId: "i2", qty: 6 }, { itemId: "i1", qty: 4 }, { itemId: "i4", qty: 7 }]));
  const c = plain(s.get().counts);
  assert.deepEqual(c.i2.b, { b1: { c: 8 }, b2: { c: 3 } });
  assert.equal(c.i2.c, 11);
  assert.equal(c.i2.x.x1.c, 4);
  assert.equal(c.i2.e, 1);
  assert.equal(r.lines[0].before.total, 10);
  assert.equal(r.lines[0].after.total, 16);
  assert.equal(c.i1.c, 5);
  assert.deepEqual([c.i4.b.b1.sc, c.i4.b.b1.sp, c.i4.b.b2.sp, c.i4.c], [1, 7, 3, 20]);
  const sub = ok(s.call("submitZiggisSession", { sessionId: s.session, counts: {}, orders: {}, splitVersion: 2, countDefaults: 1 }));
  assert.equal(sub.snapshot.rows.find((x) => x.id === "i2").qty, 16);
  assert.equal(sub.snapshot.rows.find((x) => x.id === "i1").qty, 5);
  assert.equal(sub.snapshot.rows.find((x) => x.id === "i4").qty, 20);
});

test("submitted, missing, and duplicate drafts are refused without writing", () => {
  const s = setup();
  let before = s.snapshot();
  assert.equal(s.receive(undefined, { period: "2026 11" }).error, "no-open-session");
  assert.equal(s.receive(undefined, { store: "SPZ" }).error, "no-open-session");
  assert.equal(s.receive([{ itemId: "i1", qty: 1 }, { itemId: "missing", qty: 1 }]).error, "bad-request");
  assert.equal(s.receive([{ itemId: "i1", qty: -1 }]).error, "bad-request");
  assert.equal(s.receive([{ itemId: "i1", qty: 1, unit: "case" }]).error, "bad-request");
  assert.equal(s.receive([{ itemId: "i1", qty: 1, uom: "Case" }]).error, "unit-changed");
  assert.equal(s.snapshot(), before);

  const ctx = s.h.context;
  const original = ctx.zigFind_(s.session);
  ctx.zigWrite_(null, {
    docId: "sample-duplicate", store: "WZ", kind: "session", workflow: "monthly", status: "draft",
    createdAt: original.createdAt, updatedAt: original.updatedAt, revision: 1, summary: original.summary,
  }, { counts: {}, orders: {} });
  before = s.snapshot();
  const multiple = s.receive();
  assert.equal(multiple.error, "multiple-open-sessions");
  assert.equal(s.worker("getZiggisOpenSession").error, "multiple-open-sessions");
  assert.equal(s.snapshot(), before);

  ok(s.call("submitZiggisSession", { sessionId: s.session, counts: {}, orders: {} }));
  ok(s.call("submitZiggisSession", { sessionId: "sample-duplicate", counts: {}, orders: {} }));
  before = s.snapshot();
  const refused = s.receive();
  assert.equal(refused.error, "already-submitted");
  assert.match(refused.message, /already submitted/);
  assert.equal(s.receive(undefined, { dryRun: true }).error, "already-submitted");
  assert.equal(s.snapshot(), before);
});

test("a stale client save keeps the delivery; a current client can correct the total", () => {
  const s = setup();
  ok(s.call("saveZiggisCaseSplit", { store: "WZ", id: "i4", on: true, caseLabel: "Cases", label: "Sleeves", perCase: 10, sheetUnit: "smaller" }));
  s.save({
    "001|i1": { c: 3, e: 1 },
    "001|i4": { c: 12, e: 1, sc: 1, sp: 2, fc: 0, fp: 1 },
  });
  const old = s.get().session.revision;
  ok(s.receive([{ itemId: "i1", qty: 5 }, { itemId: "i4", qty: 20 }, { itemId: "i3", qty: 2 }]));

  // Another item is saved normally.
  s.save({ "003|i2": { c: 9, e: null } }, { revision: old });
  // Stale edits to the same items add the unseen delivery back.
  const reply = s.save({
    "001|i1": { c: 4, e: 1 },
    "001|i4": { c: 13, e: 2, sc: 1, sp: 3, fc: 0, fp: 2 },
  }, { revision: old });
  assert.equal(reply.counts.i1.c, 9);
  assert.equal(reply.counts.i3.c, 2);
  assert.deepEqual([reply.counts.i4.sc, reply.counts.i4.sp, reply.counts.i4.c, reply.counts.i4.e], [1, 23, 33, 2]);

  // Clearing from a stale screen still keeps the delivery.
  const cleared = s.save({ "001|i1": { c: null, e: null } }, { revision: old });
  assert.equal(cleared.counts.i1.c, 5);

  // A screen that has seen the delivery writes exactly what the person entered.
  s.save({ "001|i1": { c: 7, e: 1 } }, { receivedSeen: { "001|i1": ["sample-load-1"] } });
  assert.equal(s.get().counts.i1.c, 7);

  ok(s.call("submitZiggisSession", {
    sessionId: s.session, counts: { "001|i1": { c: 6, e: 1 } }, orders: {}, splitVersion: 2,
    revision: s.get().session.revision, receivedSeen: { "001|i1": [] },
  }));
  const c = s.get();
  assert.equal(c.counts.i1.c, 11);
  assert.equal(c.snapshot.rows.find((x) => x.id === "i1").qty, 12);
});

test("stale box saves and ambiguous old submissions do not lose a delivery", () => {
  const s = setup();
  ok(s.call("saveZiggisCountBoxes", { store: "WZ", id: "i2", spot: "003", boxes: [{ id: "b1" }, { id: "b2" }] }));
  s.save({ "003|i2": { c: 5, e: 0, b: { b1: { c: 2 }, b2: { c: 3 } } } });
  const old = s.get().session.revision;
  ok(s.receive([{ itemId: "i2", qty: 6 }]));
  const before = s.snapshot();
  const ambiguous = s.call("submitZiggisSession", { sessionId: s.session, counts: { "003|i2": { c: 5, e: 0 } }, orders: {} });
  assert.equal(ambiguous.error, "delivery-conflict");
  assert.equal(s.snapshot(), before);
  s.save({ "003|i2": { c: 6, e: 0, b: { b1: { c: 2 }, b2: { c: 4 } } } }, { revision: old });
  assert.deepEqual(plain(s.get().counts.i2.b), { b1: { c: 8 }, b2: { c: 4 } });
  assert.equal(s.get().counts.i2.c, 12);
});

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

test("the draft saver remembers deliveries for restored unsent changes", async () => {
  const s = setup();
  s.save({ "001|i1": { c: 3, e: 0 } });
  const storage = memoryStorage();
  const open = () => {
    const r = s.get();
    return createDraftSaver({
      session: r.session, user: { email: "person@example.com" }, counts: {}, orders: {}, storage, trackReceived: true,
      send: async (payload) => ok(s.call("saveZiggisDraft", Object.assign({}, payload, { splitVersion: 2 }))),
    });
  };
  const first = open();
  first.setCount("001|i1", { c: 4, e: 0 });
  first.stop();
  ok(s.receive());

  const second = open();
  try {
    assert.deepEqual(second.pending().receivedSeen, { "001|i1": [] });
    await second.flush();
    assert.equal(s.get().counts.i1.c, 9);

    second.mergeRemote(s.get());
    second.setCount("001|i1", { c: 10, e: 0 });
    assert.deepEqual(second.pending().receivedSeen, { "001|i1": ["sample-load-1"] });
    await second.flush();
    assert.equal(s.get().counts.i1.c, 10);
  } finally {
    second.stop();
    second.forget();
  }
});
