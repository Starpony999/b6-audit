// Ziggi's order queue, outside feeds, and Milk/Pepsi item edits. All data is made up.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createHarness } from "./gas-harness.js";
import * as Z from "../js/ziggis-inventory-math.js";
import { vendorEditPayload } from "../js/ziggis-inventory-app.js";
import { READ_ONLY_ACTIONS } from "../js/screen-cache.js";
import { sampleCatalog } from "./ziggis-fixture.js";

function setup() {
  const h = createHarness();
  h.context.B6_TEST_NOW = "2026-04-01T15:00:00.000Z";
  h.call({ action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse", passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only" });
  const login = (email, password) => h.call({ action: "login", email, password }).token;
  const admin = login("admin@example.com", "correct-horse");
  const person = (name, storeRoles) => {
    const email = name + "@example.com";
    assert.equal(h.call({ action: "addUser", token: admin, name, email, storeRoles, password: "shared-secret", mustChangePassword: false }).ok, true);
    return login(email, "shared-secret");
  };
  const call = (token, action, body) => h.call(Object.assign({ action, token }, body));
  for (const store of ["WZ", "SPZ"]) assert.equal(call(admin, "importZiggisCatalog", { store, catalog: sampleCatalog(store) }).ok, true);
  const mgr = person("manager", { WZ: "manager" });
  const order = (workflow, orders, token, store) => {
    const who = token || mgr;
    const made = call(who, "saveZiggisDraft", { store: store || "WZ", workflow });
    const done = call(who, "submitZiggisSession", { sessionId: made.session.id, counts: {}, orders: orders || { f1: 3 } });
    assert.equal(done.ok, true, done.message);
    return done;
  };
  const send = (workflow, orders) => {
    const done = order(workflow, orders);
    const r = call(mgr, "submitZiggisPortal", { sessionId: done.session.id });
    assert.equal(r.ok, true, r.message);
    return { done, r };
  };
  return { h, admin, mgr, person, call, order, send };
}

test("every vendor order is queued once with its lines", () => {
  const s = setup();
  for (const [w, vendor] of [["dry", "goldseal"], ["frozen", "goldseal"], ["milk", "prairie"], ["pepsi", "pepsi"]]) {
    const { done, r } = s.send(w);
    assert.equal(r.status, "queued");
    assert.equal(r.vendor, vendor);
    assert.equal(s.call(s.mgr, "submitZiggisPortal", { sessionId: done.session.id }).job.id, r.job.id, "no second job");
    const claimed = s.call(s.admin, "claimZiggisOrderJob", { jobId: r.job.id, workerId: "test-worker" });
    assert.equal(claimed.job.status, "processing");
    assert.equal(claimed.order.lines.length, done.snapshot.lines.length);
    if (vendor === "goldseal") {
      assert.equal(claimed.order.csv, Z.goldSealCsv(done.snapshot.lines));
      assert.equal(claimed.order.csvName, Z.goldSealCsvName("WZ", w, new Date("2026-04-01T15:00:00.000Z")));
    } else {
      assert.equal(claimed.order.csv, undefined);
      assert.ok(claimed.order.lines[0].uom);
    }
  }
  assert.ok(s.h.sheets.ZiggisOrderJobs);
});

test("a job goes queued, processing, confirmed with a receipt", () => {
  const s = setup();
  const { done, r } = s.send("milk");
  const claimed = s.call(s.admin, "claimZiggisOrderJob", {});
  assert.equal(claimed.job.id, r.job.id);
  assert.equal(s.call(s.admin, "claimZiggisOrderJob", {}).job, null);
  assert.equal(s.call(s.admin, "claimZiggisOrderJob", { jobId: r.job.id }).error, "not-queued");
  assert.equal(s.call(s.mgr, "getZiggisOrderJob", { jobId: r.job.id }).status, "processing");
  const body = { jobId: r.job.id, claimToken: claimed.claimToken, status: "confirmed", confirmation: "SAMPLE-1", receipt: { deliveryDate: "2026-04-03", secret: "x" } };
  assert.equal(s.call(s.admin, "completeZiggisOrderJob", { ...body, claimToken: "wrong" }).error, "bad-claim");
  assert.equal(s.call(s.admin, "completeZiggisOrderJob", { ...body, confirmation: "" }).error, "bad-request");
  assert.equal(s.call(s.admin, "completeZiggisOrderJob", { ...body, status: "queued" }).error, "bad-request");
  const fin = s.call(s.admin, "completeZiggisOrderJob", body);
  assert.equal(fin.status, "confirmed");
  assert.equal(fin.job.completedAt, "2026-04-01T15:00:00.000Z");
  assert.deepEqual(fin.job.receipt, { deliveryDate: "2026-04-03" });
  assert.equal(fin.job.claimToken, undefined);
  assert.equal(s.call(s.admin, "completeZiggisOrderJob", body).status, "confirmed", "repeat is harmless");
  assert.equal(s.call(s.admin, "completeZiggisOrderJob", { ...body, status: "failed" }).error, "not-processing");
  const again = s.call(s.mgr, "submitZiggisPortal", { sessionId: done.session.id });
  assert.equal(again.job.id, r.job.id);
  const rec = s.call(s.mgr, "getZiggisSession", { sessionId: done.session.id });
  assert.equal(rec.session.portal, "confirmed");
  assert.equal(rec.job.confirmation, "SAMPLE-1");
});

test("a failed job keeps its error and can be sent again", () => {
  const s = setup();
  const { done, r } = s.send("pepsi");
  assert.equal(s.call(s.admin, "claimZiggisOrderJob", { vendor: "goldseal" }).job, null);
  assert.equal(s.call(s.admin, "claimZiggisOrderJob", { vendor: "nope" }).error, "bad-request");
  const claimed = s.call(s.admin, "claimZiggisOrderJob", { vendor: "pepsi" });
  const fin = s.call(s.admin, "completeZiggisOrderJob", { jobId: r.job.id, claimToken: claimed.claimToken, status: "failed", error: "Vendor site was down." });
  assert.equal(fin.status, "failed");
  assert.equal(fin.message, "Vendor site was down.");
  const retry = s.call(s.mgr, "submitZiggisPortal", { sessionId: done.session.id });
  assert.equal(retry.status, "queued");
  assert.notEqual(retry.job.id, r.job.id);
  assert.equal(s.call(s.mgr, "getZiggisOrderJob", { sessionId: done.session.id }).job.id, retry.job.id);
});

test("stale jobs fail instead of waiting forever", () => {
  const s = setup();
  const a = s.send("milk");
  s.h.context.B6_TEST_NOW = "2026-04-01T15:11:00.000Z";
  assert.equal(s.call(s.mgr, "getZiggisOrderJob", { jobId: a.r.job.id }).status, "failed");
  assert.equal(s.call(s.admin, "claimZiggisOrderJob", {}).job, null);
  const b = s.send("pepsi");
  const claimed = s.call(s.admin, "claimZiggisOrderJob", { jobId: b.r.job.id });
  s.h.context.B6_TEST_NOW = "2026-04-01T15:45:00.000Z";
  assert.match(s.call(s.mgr, "getZiggisOrderJob", { jobId: b.r.job.id }).message, /Check the vendor site/);
  s.call(s.admin, "claimZiggisOrderJob", {});
  const late = s.call(s.admin, "completeZiggisOrderJob", { jobId: b.r.job.id, claimToken: claimed.claimToken, status: "confirmed", confirmation: "SAMPLE-2" });
  assert.equal(late.status, "confirmed");
});

test("queue access rules", () => {
  const s = setup();
  const { r } = s.send("dry");
  assert.equal(s.call(s.mgr, "claimZiggisOrderJob", {}).error, "forbidden");
  assert.equal(s.call(s.mgr, "completeZiggisOrderJob", { jobId: r.job.id, status: "failed" }).error, "forbidden");
  assert.equal(s.call(s.mgr, "getZiggisWorkerCatalog", { store: "WZ" }).error, "forbidden");
  const other = s.person("other", { SPZ: "manager" });
  assert.equal(s.call(other, "getZiggisOrderJob", { jobId: r.job.id }).error, "forbidden");
  assert.equal(s.call(s.mgr, "getZiggisOrderJob", { jobId: "missing" }).error, "not-found");
  const monthly = s.order("monthly", {});
  assert.equal(s.call(s.mgr, "submitZiggisPortal", { sessionId: monthly.session.id }).error, "bad-request");
  const empty = s.order("frozen", {});
  assert.equal(s.call(s.mgr, "submitZiggisPortal", { sessionId: empty.session.id }).error, "bad-request");
  assert.equal(s.call(s.mgr, "getZiggisOrderJob", { sessionId: empty.session.id }).status, "none");
  assert.equal(s.h.context.isReadAction_("getZiggisOrderJob"), true);
  assert.equal(s.h.context.isReadAction_("claimZiggisOrderJob"), false);
  assert.equal(READ_ONLY_ACTIONS.has("getZiggisOrderJob"), true);
});

test("Gold Seal orders without a product ID are not queued", () => {
  const s = setup();
  const cat = sampleCatalog("WZ");
  delete cat.frozen[0].productId;
  s.call(s.admin, "importZiggisCatalog", { store: "WZ", catalog: cat });
  const done = s.order("frozen");
  assert.equal(s.call(s.mgr, "submitZiggisPortal", { sessionId: done.session.id }).error, "missing-product-id");
});

test("the worker key can claim, complete, and feed, and nothing else", () => {
  const s = setup();
  const { r } = s.send("milk");
  const key = "worker-key-for-tests";
  assert.equal(s.h.call({ action: "claimZiggisOrderJob", workerKey: key }).error, "not-configured");
  s.h.props.ZIGGIS_WORKER_KEY = key;
  assert.equal(s.h.call({ action: "claimZiggisOrderJob", workerKey: "nope" }).error, "unauthorized");
  const claimed = s.h.call({ action: "claimZiggisOrderJob", workerKey: key });
  assert.equal(claimed.job.id, r.job.id);
  assert.equal(s.h.call({ action: "completeZiggisOrderJob", workerKey: key, jobId: r.job.id, claimToken: claimed.claimToken, status: "confirmed", confirmation: "OK" }).status, "confirmed");
  assert.equal(s.h.call({ action: "saveZiggisFeed", workerKey: key, store: "SPZ", revel: { sold: { f1: 5 } } }).ok, true);
  assert.equal(s.h.call({ action: "saveZiggisFeed", workerKey: key, store: "WPR", revel: { sold: { f1: 5 } } }).error, "bad-request");
  assert.equal(s.h.call({ action: "getZiggisWorkerCatalog", workerKey: key, store: "WZ" }).catalog.frozen.length, 5);
  assert.equal(s.h.call({ action: "importZiggisCatalog", workerKey: key, store: "WZ", catalog: sampleCatalog() }).ok, false);
});

test("a configured webhook is pinged and signed; a broken one does not lose the job", () => {
  const s = setup();
  const sent = [];
  s.h.context.UrlFetchApp = { fetch: (url, opts) => { sent.push({ url, opts }); return {}; } };
  s.send("milk");
  assert.equal(sent.length, 0);
  s.h.props.ZIGGIS_PORTAL_WEBHOOK_URL = "https://hooks.example.com/orders";
  s.h.props.ZIGGIS_PORTAL_WEBHOOK_SECRET = "hook-secret";
  const { done, r } = s.send("pepsi");
  assert.equal(sent.length, 1);
  const event = JSON.parse(sent[0].opts.payload);
  assert.equal(event.jobId, r.job.id);
  assert.equal(event.lines, undefined);
  const [, t, v1] = /^t=(\d+),v1=([0-9a-f]+)$/.exec(sent[0].opts.headers["X-Hub-Signature-256"]);
  assert.equal(v1, crypto.createHmac("sha256", "hook-secret").update(t + "." + sent[0].opts.payload).digest("hex"));
  s.call(s.mgr, "submitZiggisPortal", { sessionId: done.session.id });
  assert.equal(sent.length, 1);
  s.h.context.UrlFetchApp = { fetch: () => { throw new Error("down"); } };
  assert.equal(s.send("dry").r.status, "queued");
});

test("Revel feed stores units sold by id and by product name", () => {
  const s = setup();
  assert.equal(s.call(s.mgr, "saveZiggisFeed", { store: "WZ", revel: { sold: { f1: 1 } } }).error, "forbidden");
  assert.equal(s.call(s.admin, "saveZiggisFeed", { store: "WZ" }).error, "bad-request");
  const r = s.call(s.admin, "saveZiggisFeed", { store: "WZ", revel: { days: 30, from: "2026-03-02", to: "2026-03-31", sold: { f3: 7 },
    products: [{ name: "Burrito Sample", qty: 40 }, { name: "sample burrito", qty: 10 }, { name: "Sample Sandwich", qty: 0 }, { name: "Unknown Drink", qty: 9 }] } });
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.feed.revel.sold, { f3: 7, f1: 50, f2: 0 });
  assert.equal(r.feed.revel.from, "2026-03-02");
  assert.deepEqual(r.unmatchedProducts, ["Unknown Drink"]);
  const done = s.order("frozen", {});
  assert.equal(done.snapshot.inputs.f1.unitsSold, 50);
  assert.equal(s.call(s.admin, "saveZiggisFeed", { store: "WZ", revel: { days: 0.5, sold: {} } }).error, "bad-request");
  assert.equal(s.call(s.admin, "saveZiggisFeed", { store: "WZ", revel: { sold: { f1: -1 } } }).error, "bad-request");
});

test("Prairie Farms invoice prices reach the monthly and milk lists", () => {
  const s = setup();
  const cat = sampleCatalog("WZ");
  cat.milk = [{ id: "m1", name: "Sample Whole Milk" }, { id: "m2", name: "Sample Fat Free" }, { id: "m3", name: "Sample Heavy Cream" }, { id: "m4", name: "Sample Whipped Cream" }, { id: "m5", name: "Sample Half and Half" }, { id: "m6", name: "Sample Chocolate" }];
  cat.local = cat.milk.map((m, i) => ({ id: "l" + (i + 1), name: m.name, type: "B", price: 1, prairieFarms: true })).concat([{ id: "l9", name: "Sample Shelf Stable H&H", type: "B", price: 2 }]);
  s.call(s.admin, "importZiggisCatalog", { store: "WZ", catalog: cat });
  const items = [
    { code: "1", name: "GAL WHOLE TEST", price: 4.1 }, { code: "2", name: "GAL SKIM TEST", price: 3.9 },
    { code: "3", name: "QT WHIP CREAM UHT 36% TEST", price: 5.5 }, { code: "4", name: "12 OZ WHIP CRM AERO TEST", price: 4.4 },
    { code: "5", name: "QT H&H UHT TEST", price: 3.3 }, { code: "6", name: "HGAL CHOC TEST", price: 2.2 }, { code: "7", name: "Sample Juice", price: 9 },
  ];
  const r = s.call(s.admin, "saveZiggisFeed", { store: "WZ", prairie: { invoiceDate: "2026-03-28", invoiceNumber: "INV1", items } });
  assert.equal(r.ok, true, r.message);
  assert.equal(r.matchedPrices, 12);
  assert.deepEqual(r.unmatchedPrices, ["Sample Juice"]);
  items.slice(0, 6).forEach((it, i) => {
    assert.equal(r.feed.prices["l" + (i + 1)].price, it.price, it.name);
    assert.equal(r.feed.prices["m" + (i + 1)].price, it.price, it.name);
  });
  assert.equal(r.feed.prices.l9, undefined);
  assert.equal(Z.localPrice(cat.local[0], r.feed.prices).at, "2026-03-28");
  const monthly = s.call(s.mgr, "saveZiggisDraft", { store: "WZ", workflow: "monthly", period: "2026 03" });
  const saved = s.call(s.mgr, "submitZiggisSession", { sessionId: monthly.session.id, counts: { l1: { c: 2, e: null } } });
  assert.equal(saved.snapshot.totals.beverage, 8.2);
  assert.equal(s.call(s.admin, "saveZiggisFeed", { store: "WZ", prairie: { invoiceDate: "2026-03-01", items } }).error, "stale-feed");
  assert.equal(s.call(s.admin, "saveZiggisFeed", { store: "WZ", prairie: { items: [] } }).error, "bad-request");
  const byId = s.call(s.admin, "saveZiggisFeed", { store: "WZ", prairie: { invoiceDate: "2026-03-30", items: [{ id: "l2", price: 4 }] } });
  assert.equal(byId.feed.prices.m2.price, 4);
  assert.equal(byId.feed.prices.l1.price, 4.1, "items missing from an invoice keep their last price");
});

test("Milk and Pepsi items can be added, edited, and removed", () => {
  const s = setup();
  const r = s.call(s.mgr, "saveZiggisItems", { store: "WZ", add: [{ list: "milk", name: "Sample Cream", uom: "Quart", par: 6, dailyUsage: 1.5, productId: "77" }],
    changes: [{ id: "m1", name: "Sample Whole Milk", caseQty: 4, par: 12 }] });
  assert.equal(r.ok, true, r.message);
  const added = r.catalog.milk.find((i) => i.id === r.added[0]);
  assert.equal(added.par, 6);
  assert.equal(added.productId, "77");
  assert.equal(r.catalog.milk[0].name, "Sample Whole Milk");
  assert.equal(r.catalog.milk[0].caseQty, 4);
  assert.equal(s.call(s.mgr, "saveZiggisItems", { store: "WZ", add: [{ list: "milk", name: "sample cream" }] }).error, "duplicate-item");
  assert.equal(s.call(s.mgr, "saveZiggisItems", { store: "WZ", add: [{ list: "dry", name: "Nope" }] }).error, "bad-request");
  assert.equal(s.call(s.mgr, "saveZiggisItems", { store: "WZ", remove: ["d1"] }).error, "bad-request");
  assert.equal(s.call(s.mgr, "saveZiggisItems", { store: "WZ", changes: [{ id: "d1", name: "Nope" }] }).error, "bad-request");
  const gone = s.call(s.mgr, "saveZiggisItems", { store: "WZ", remove: ["p1"], add: [{ list: "pepsi", name: "Sample Cola" }] });
  assert.deepEqual(gone.catalog.pepsi.map((i) => i.name), ["Sample Cola"]);
});

test("the Edit payload for Milk and Pepsi", () => {
  const row = (id, extra) => {
    const r = Object.assign({ id, item: { id, name: "A" }, name: "A", uom: "", productId: "", caseQty: "", unit: "", shelf: "", par: "", usage: "" }, extra);
    r.start = { ...r };
    return r;
  };
  const a = row("m1", { par: "4" });
  a.name = "B"; a.par = "5";
  const n = row("new_1", { isNew: true, name: "" });
  n.name = "C"; n.usage = "2";
  const out = vendorEditPayload("milk", { rows: [a, n], order: "m1,m2", removed: ["m2"] }, []);
  assert.deepEqual(out.changes, [{ id: "m1", par: 5, name: "B" }]);
  assert.equal(out.add[0].name, "C");
  assert.equal(out.add[0].dailyUsage, 2);
  assert.deepEqual(out.remove, ["m2"]);
  assert.equal(Z.suggestedPar(2.5), 10);
  assert.equal(Z.suggestedPar(""), null);
});

test("polling follows the queue and survives a dropped check", async () => {
  const seen = [];
  const replies = [{ status: "processing", message: "Sending to Pepsi…", job: { id: "j" } }, new Error("offline"), { status: "confirmed", confirmation: "R1", job: { id: "j" } }];
  const end = await Z.waitForPortal(async () => ({ status: "queued", job: { id: "j" } }), async () => {
    const next = replies.shift();
    if (next instanceof Error) throw next;
    return next;
  }, { intervalMs: 0, onState: (st) => seen.push(st.step || st.phase) });
  assert.deepEqual(seen, ["queued", "processing", "confirmed"]);
  assert.equal(end.job.id, "j");
  const left = await Z.waitForPortal(async () => ({ status: "queued" }), async () => { throw new Error("should not poll"); }, { intervalMs: 0, alive: () => false });
  assert.equal(left.phase, "left");
  const late = await Z.waitForPortal(async () => ({ status: "queued", job: { id: "j" } }), async () => ({ status: "processing", job: { id: "j" } }), { intervalMs: 0, tries: 1 });
  assert.equal(late.timedOut, true);
  assert.equal(Z.portalState(Z.portalReply({ status: "failed", message: "Nope" })).text, "Nope");
});

test("fallback CSVs", () => {
  const lines = [{ productId: "12", name: "Milk, Whole", uom: "Gal", orderQty: 3 }, { name: "=Odd", orderQty: 1 }, { name: "Skip", orderQty: 0 }];
  assert.equal(Z.vendorCsv(lines), "Product ID,Item,Unit,Quantity\r\n12,\"Milk, Whole\",Gal,3\r\n,'=Odd,,1\r\n");
  assert.match(Z.orderCsv("WZ", "pepsi", lines, new Date("2026-04-01T15:00:00Z")).name, /^WZ-Pepsi-Order-2026-04-01\.csv$/);
  assert.equal(Z.orderCsv("WZ", "dry", lines).text, Z.goldSealCsv(lines));
});
