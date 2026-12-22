// B6 Bills & Reimbursements – business rules.
import test from "node:test";
import assert from "node:assert/strict";
import * as E from "../bills/js/engine.js";

const base = (o = {}) => Object.assign({
  id: "B-X", entity: "WPR", shortcut: "standard", vendorName: "Sample Linen Services LLC", vendorAddress: "100 Sample Industrial Dr, Sample City, MO 63000",
  invoiceNumber: "LS-1", invoiceDate: "2026-12-10", dueDate: "2026-12-24", amount: 100, storeClass: "Restaurant", memo: "",
  attachment: { name: "invoice.pdf", type: "application/pdf" }, submittedBy: "amber", audit: []
}, o);

// ---------- routing ----------
test("WPR: GM (Josh) then CFO (Chad or Joel)", () => {
  const r = E.buildRoute(base({ entity: "WPR" }));
  assert.deepEqual(r.map(s => s.key), ["gm", "cfo"]);
  assert.deepEqual(r[0].approvers, ["josh"]);
  assert.deepEqual(r[1].approvers, ["chad", "joel"]);
});

test("CPR: GM (Sam) then CFO", () => {
  const r = E.buildRoute(base({ entity: "CPR", storeClass: "" }));
  assert.deepEqual(r[0].approvers, ["sam"]);
  assert.deepEqual(r[1].approvers, ["chad", "joel"]);
});

test("WPR & CPR: Abbey or Chad as payee skips the GM step", () => {
  for (const entity of ["WPR", "CPR"]) for (const vendorName of ["Abbey Brenneman", "Chad Brenneman", " abbey brenneman "]) {
    const r = E.buildRoute(base({ entity, vendorName, shortcut: "reimbursement" }));
    assert.deepEqual(r.map(s => s.key), ["cfo"], entity + " " + vendorName);
  }
  // Ziggi's has no owner skip rule
  assert.equal(E.buildRoute(base({ entity: "ZIG", vendorName: "Chad Brenneman", storeClass: "661 Salt Lick (SPZ)" }))[0].key, "gm");
});

test("Ziggi's: GM depends on store/class (Trey WZ, Carter SPZ, either for ZFT)", () => {
  assert.deepEqual(E.buildRoute(base({ entity: "ZIG", storeClass: "100 Wilmer Meadows (WZ)" }))[0].approvers, ["trey"]);
  assert.deepEqual(E.buildRoute(base({ entity: "ZIG", storeClass: "661 Salt Lick (SPZ)" }))[0].approvers, ["carter"]);
  assert.deepEqual(E.buildRoute(base({ entity: "ZIG", storeClass: "ZFT (Food Truck)" }))[0].approvers, ["trey", "carter"]);
  const split = base({ entity: "ZIG", shortcut: "split", splits: [{ storeClass: "661 Salt Lick (SPZ)", amount: 50 }, { storeClass: "100 Wilmer Meadows (WZ)", amount: 50 }] });
  assert.deepEqual(E.buildRoute(split)[0].approvers, ["carter", "trey"]);
});

test("B6 Management: one-step CFO approval", () => {
  const r = E.buildRoute(base({ entity: "B6", storeClass: "" }));
  assert.deepEqual(r.map(s => s.key), ["cfo"]);
  const b = E.submitBill(base({ entity: "B6", storeClass: "" }), "joel");
  assert.equal(b.status, "pending_cfo");
});

test("a GM submitting their own bill skips their own GM step", () => {
  assert.equal(E.buildRoute(base({ entity: "CPR", submittedBy: "sam" }))[0].key, "cfo");
  assert.equal(E.buildRoute(base({ entity: "CPR", submittedBy: "amber" }))[0].key, "gm");
});

test("only the right people can approve, and not your own bill at the CFO step", () => {
  let b = E.submitBill(base({ entity: "WPR" }), "amber");
  assert.equal(b.status, "pending_gm");
  assert.equal(E.canApprove(b, "josh"), true);
  assert.equal(E.canApprove(b, "sam"), false);
  assert.equal(E.canApprove(b, "chad"), false);
  assert.throws(() => E.approveBill(b, "chad"));
  b = E.approveBill(b, "josh", "ok");
  assert.equal(b.status, "pending_cfo");
  assert.equal(E.canApprove(b, "chad"), true);
  assert.equal(E.canApprove(b, "joel"), true);
  assert.equal(E.canApprove(b, "josh"), false);
  const own = E.submitBill(base({ entity: "B6" }), "chad");
  assert.equal(E.canApprove(own, "chad"), false);
  assert.equal(E.canApprove(own, "joel"), true);
  assert.deepEqual(E.nextApprovers(own), ["joel"]);
});

test("reject needs a reason and ends the bill", () => {
  const b = E.submitBill(base(), "amber");
  assert.throws(() => E.rejectBill(b, "josh", "  "));
  const r = E.rejectBill(b, "josh", "Wrong amount");
  assert.equal(r.status, "rejected");
  assert.equal(r.audit.at(-1).comment, "Wrong amount");
});

// ---------- lifecycle ----------
test("normal bill: Pending GM → Pending CFO → Ready to Pay → Paid", () => {
  let b = E.submitBill(base(), "amber");
  b = E.approveBill(b, "josh");
  b = E.approveBill(b, "joel");
  assert.equal(b.status, "ready_to_pay");
  assert.equal(E.canMarkPaid(b, "evan"), false);
  assert.throws(() => E.markPaid(b, "evan", { method: "Check", account: "x", date: "2026-12-20", ref: "1" }));
  assert.throws(() => E.markPaid(b, "chad", { method: "Check", account: "", date: "2026-12-20", ref: "" }));
  b = E.markPaid(b, "chad", { method: "Check", account: "WPR Demo Checking ••0001", date: "2026-12-20", ref: "20511" });
  assert.equal(b.status, "paid");
  assert.equal(b.payment.ref, "20511");
});

test("already-paid bill skips Ready to Pay and goes straight to Paid", () => {
  let b = E.submitBill(base({ shortcut: "receipt", alreadyPaid: true, payment: { method: "Card", account: "Demo Store Card ••0009", date: "2026-12-10", ref: "A1" } }), "amber");
  b = E.approveBill(b, "josh");
  b = E.approveBill(b, "chad");
  assert.equal(b.status, "paid");
  assert.ok(b.audit.some(a => /skipped Ready to Pay/.test(a.action)));
  assert.equal(E.evanPayload(b).payment_status, "Paid");
});

// ---------- W-9 ----------
test("W-9 name normalization ignores case, punctuation, & and LLC/Inc suffixes", () => {
  assert.equal(E.normalizeName("Vestis Services, L.L.C."), "vestis services");
  assert.equal(E.normalizeName("VESTIS SERVICES LLC"), "vestis services");
  assert.equal(E.normalizeName("The Sample Co."), "sample");
  assert.equal(E.normalizeName("Smith & Sons, Inc"), "smith and sons");
  assert.equal(E.w9NameMatch("Vestis", "Vestis Services LLC", "").status, "mismatch");
  assert.equal(E.w9NameMatch("blcs", "BLCS LLC", "").status, "match");
  assert.equal(E.w9NameMatch("Sample Band Boosters", "Jane Doe", "Sample Band Boosters").status, "match", "Line 2 business name counts");
  assert.equal(E.w9NameMatch("Sample Band Boosters", "Sample Band Boosters", "").exact, true);
});

test("W-9 mismatch blocks submission and suggests the W-9 name", () => {
  const bill = base({ shortcut: "cifn", vendorName: "Example Youth Soccer Club", eventDate: "2026-12-05", invoiceNumber: "N/A", paymentChoice: "needs_check",
    w9: { file: { name: "w9.pdf" }, line1: "Example Youth Soccer Association", line2: "", checks: { line1: true, classification: true, address: true, tin: true, signed: true } } });
  const r = E.validateBill(bill, { vendor: null, existing: [] });
  assert.equal(r.ok, false);
  assert.equal(r.w9.nameMatch.status, "mismatch");
  assert.equal(r.w9.nameMatch.suggestion, "Example Youth Soccer Association");
  const fixed = Object.assign({}, bill, { vendorName: r.w9.nameMatch.suggestion });
  assert.equal(E.validateBill(fixed, { vendor: null, existing: [] }).ok, true);
});

test("W-9 5-point completeness gate", () => {
  assert.equal(E.W9_ITEMS.length, 5);
  assert.equal(E.w9Completeness({ line1: true, classification: true, address: true, tin: true, signed: true }).complete, true);
  const c = E.w9Completeness({ line1: true, classification: true, address: true, tin: true, signed: false });
  assert.equal(c.complete, false);
  assert.deepEqual(c.missing, ["signed"]);
  assert.match(c.message, /signed and dated/);
  const bill = base({ shortcut: "cifn", vendorName: "Sampletown Elementary PTO", eventDate: "2026-12-05", paymentChoice: "needs_check",
    w9: { file: { name: "w9.pdf" }, line1: "Sampletown Elementary PTO", checks: { line1: true, classification: false, address: true, tin: true, signed: true } } });
  const r = E.validateBill(bill, {});
  assert.equal(r.ok, false);
  assert.ok(r.errors.some(e => /isn't complete/.test(e)));
});

test("W-9 required rules: CIFN unless on file; repairs for new/1099 vendors", () => {
  assert.equal(E.w9Required({ shortcut: "cifn" }, { w9OnFile: false }), true);
  assert.equal(E.w9Required({ shortcut: "cifn" }, { w9OnFile: true }), false);
  assert.equal(E.w9Required({ shortcut: "repairs" }, { w9OnFile: false, eligible1099: true }), true);
  assert.equal(E.w9Required({ shortcut: "repairs" }, { w9OnFile: false, eligible1099: false }), false);
  assert.equal(E.w9Required({ shortcut: "repairs" }, { isNew: true }), true);
  assert.equal(E.w9Required({ shortcut: "standard" }, { w9OnFile: true }), false);
  const missing = E.validateBill(base({ shortcut: "cifn", eventDate: "2026-12-01", paymentChoice: "needs_check" }), { vendor: { w9OnFile: false } });
  assert.ok(missing.errors.some(e => /Attach the W-9/.test(e)));
});

// ---------- duplicates ----------
test("duplicate detection: invoice # match and same amount within ±7 days", () => {
  const existing = [
    base({ id: "B-1", invoiceNumber: "LS-100", amount: 250, invoiceDate: "2026-12-01" }),
    base({ id: "B-2", invoiceNumber: "LS-200", amount: 80, invoiceDate: "2026-12-01" }),
    base({ id: "B-3", invoiceNumber: "LS-300", amount: 999, invoiceDate: "2026-12-01", status: "rejected" }),
    base({ id: "B-4", entity: "CPR", invoiceNumber: "LS-100", amount: 250 })
  ];
  assert.equal(E.findDuplicates(base({ invoiceNumber: "ls-100", amount: 1, invoiceDate: "2026-12-20" }), existing)[0].reason, "invoice");
  assert.equal(E.findDuplicates(base({ invoiceNumber: "LS-777", amount: 80, invoiceDate: "2026-12-08" }), existing)[0].reason, "amount");
  assert.equal(E.findDuplicates(base({ invoiceNumber: "LS-777", amount: 80, invoiceDate: "2026-12-09" }), existing).length, 0, "8 days apart is not flagged");
  assert.equal(E.findDuplicates(base({ invoiceNumber: "LS-300", amount: 999 }), existing).length, 0, "rejected bills ignored");
  assert.equal(E.findDuplicates(base({ entity: "CPR", invoiceNumber: "ZZ", amount: 5, vendorName: "Other" }), existing).length, 0);
  const dup = E.validateBill(base({ invoiceNumber: "LS-100" }), { existing });
  assert.ok(dup.errors.some(e => /duplicate/.test(e)));
  assert.equal(E.validateBill(base({ invoiceNumber: "LS-100", duplicateAcknowledged: true }), { existing }).ok, true);
});

// ---------- splits ----------
test("split bill validation by $ and by %", () => {
  const ok$ = E.validateSplits([{ storeClass: "A", value: "120.50" }, { storeClass: "B", value: "79.50" }], 200, "amount");
  assert.equal(ok$.ok, true);
  const bad$ = E.validateSplits([{ storeClass: "A", value: "120" }, { storeClass: "B", value: "70" }], 200, "amount");
  assert.equal(bad$.ok, false);
  assert.match(bad$.errors.join(" "), /add up to \$190\.00/);
  const okP = E.validateSplits([{ storeClass: "A", value: "33.33" }, { storeClass: "B", value: "33.33" }, { storeClass: "C", value: "33.34" }], 100, "percent");
  assert.equal(okP.ok, true);
  assert.equal(E.round2(okP.amounts.reduce((a, s) => a + s.amount, 0)), 100);
  const badP = E.validateSplits([{ storeClass: "A", value: "60" }, { storeClass: "B", value: "30" }], 100, "percent");
  assert.equal(badP.ok, false);
  assert.match(badP.errors.join(" "), /90%/);
  assert.equal(E.validateSplits([{ storeClass: "A", value: "50" }], 100, "percent").ok, false);
  assert.equal(E.validateSplits([{ storeClass: "A", value: "50" }, { storeClass: "A", value: "50" }], 100, "percent").ok, false);
});

// ---------- entry guardrails ----------
test("required attachment, dates, Ziggi's class and WPR Restaurant/Fun Zone", () => {
  assert.ok(E.validateBill(base({ attachment: null }), {}).errors.some(e => /Attach the invoice/.test(e)));
  assert.ok(E.validateBill(base({ dueDate: "" }), {}).errors.some(e => /due date/.test(e)));
  assert.ok(E.validateBill(base({ invoiceDate: "" }), {}).errors.some(e => /invoice date/.test(e)));
  assert.ok(E.validateBill(base({ entity: "ZIG", storeClass: "" }), {}).errors.some(e => /Ziggi's store/.test(e)));
  assert.ok(E.validateBill(base({ entity: "ZIG", storeClass: "Restaurant" }), {}).errors.some(e => /isn't one of the choices/.test(e)));
  assert.ok(E.validateBill(base({ entity: "WPR", storeClass: "" }), {}).errors.some(e => /Restaurant or Fun Zone/.test(e)));
  assert.equal(E.validateBill(base({ entity: "CPR", storeClass: "" }), {}).ok, true);
  assert.equal(E.validateBill(base(), {}).ok, true);
});

test("reimbursement is a first-class shortcut with its own required fields and gift-card account", () => {
  const r = E.validateBill(base({ shortcut: "reimbursement", invoiceNumber: "", dueDate: "" }), {});
  for (const msg of [/employee's name/, /reimbursement type/, /business purpose/, /paid back/]) assert.ok(r.errors.some(e => msg.test(e)), String(msg));
  const ok = E.validateBill(base({ shortcut: "reimbursement", invoiceNumber: "", dueDate: "", employeeName: "Sam", vendorName: "Sam", reimbursementType: "giftcard", reimbursementMethod: "Check", memo: "Working interview" }), {});
  assert.equal(ok.ok, true, ok.errors.join("; "));
  assert.equal(E.suggestedAccount({ shortcut: "reimbursement", reimbursementType: "giftcard" }), "510 - Business Gifts");
  assert.equal(E.suggestedAccount({ shortcut: "cifn" }), "504 - Advertising/Fundraisers");
});

test("already paid / receipt log requires payment details", () => {
  const r = E.validateBill(base({ shortcut: "receipt", invoiceNumber: "", dueDate: "", payment: {} }), {});
  for (const msg of [/already paid/, /account or card/, /payment date/, /check number/]) assert.ok(r.errors.some(e => msg.test(e)), String(msg));
});

// ---------- notifications & links ----------
test("per-user Email/SMS channel resolution", () => {
  assert.deepEqual(E.resolveChannels({ emailOn: true, email: "a@example.com", smsOn: true, phone: "555" }), ["email", "sms"]);
  assert.deepEqual(E.resolveChannels({ emailOn: true, email: "a@example.com", smsOn: false, phone: "555" }), ["email"]);
  assert.deepEqual(E.resolveChannels({ emailOn: false, email: "a@example.com", smsOn: true, phone: "555" }), ["sms"]);
  assert.deepEqual(E.resolveChannels({ emailOn: true, email: "", smsOn: true, phone: "" }), []);
  assert.equal(E.channelLabel(["email", "sms"]), "Email + Text (SMS)");
  assert.equal(E.channelLabel(["sms"]), "Text (SMS)");
  assert.match(E.channelLabel([]), /No notifications/);
});

test("direct approval links and plan for the next approvers", () => {
  assert.equal(E.approvalLink("B-1051"), "https://app.b6management.com/bills/#approve/B-1051");
  assert.equal(E.parseApprovalHash("#approve/B-1051"), "B-1051");
  assert.equal(E.parseApprovalHash("#/approve/B-1051"), "B-1051");
  assert.equal(E.parseApprovalHash("#/books"), null);
  const b = E.submitBill(base({ entity: "WPR" }), "amber");
  const plan = E.notificationPlan(b, { josh: { emailOn: true, email: "j@example.com", smsOn: true, phone: "555" } });
  assert.deepEqual(plan.map(p => [p.userId, p.label]), [["josh", "Email + Text (SMS)"]]);
  const cfo = E.approveBill(b, "josh");
  assert.deepEqual(E.notificationPlan(cfo, { chad: { smsOn: true, phone: "555" } }).map(p => [p.userId, p.label]), [["chad", "Text (SMS)"], ["joel", "No notifications turned on – share the link directly"]]);
});

// ---------- Evan payload ----------
test("Evan Lorne webhook payload has every requested field", () => {
  let b = E.submitBill(base({ shortcut: "cifn", vendorName: "Sampletown Elementary PTO", eventDate: "2026-12-01", paymentChoice: "needs_check",
    w9: { file: { name: "w9.pdf" }, line1: "Sampletown Elementary PTO", checks: { line1: true, classification: true, address: true, tin: true, signed: true } } }), "amber");
  b = E.approveBill(b, "josh");
  b = E.approveBill(b, "chad");
  const p = E.evanPayload(b);
  for (const f of ["entity", "store_class", "vendor_name", "vendor_address", "invoice_number", "invoice_date", "due_date", "amount", "shortcut_type", "suggested_account", "memo", "payment_status", "payment_details", "approval_audit_trail", "w9_verification", "invoice_file", "w9_file"]) assert.ok(f in p, f);
  assert.equal(p.entity, "Wentzville Pizza Ranch (B6 Ranch Prime, LLC)");
  assert.equal(p.payment_status, "Needs Payment");
  assert.equal(p.suggested_account, "504 - Advertising/Fundraisers");
  assert.equal(p.w9_verification.status, "Verified");
  assert.equal(p.invoice_file, "invoice.pdf");
  assert.equal(p.w9_file, "w9.pdf");
  assert.ok(p.approval_audit_trail.length >= 3);
  assert.equal(E.inBookkeeperQueue(b), true);
  const csv = E.toCsv([p]);
  assert.match(csv.split("\n")[0], /^bill_id,entity,store_class,splits,vendor_name/);
});

// ---------- one-tap split presets ----------
const cents = n => Math.round(n * 100);
const sumCents = rows => rows.reduce((a, s) => a + cents(s.amount), 0);

test("applySplitPreset is cent-exact for 50/50, 70/30, 80/20 and custom % on even and odd-penny totals", () => {
  assert.deepEqual(E.applySplitPreset(100.01, "Restaurant", "Fun Zone", 50).map(s => s.amount), [50.01, 50]);
  assert.deepEqual(E.applySplitPreset(33.33, "Restaurant", "Fun Zone", 70).map(s => s.amount), [23.33, 10]);
  assert.deepEqual(E.applySplitPreset("100.01", "Restaurant", "Fun Zone", 70).map(s => s.amount), [70.01, 30]);
  const totals = [0.01, 0.03, 1, 10.05, 33.33, 99.99, 100, 100.01, 123.45, 1990.12, 7.77, 0.99, 2500.5];
  const pcts = [50, 70, 80, 30, 20, 60, 33.33, 12.5, 1, 99, 66.67];
  for (const t of totals) for (const p of pcts) {
    const rows = E.applySplitPreset(t, "Restaurant", "Fun Zone", p);
    assert.equal(rows.length, 2);
    assert.equal(sumCents(rows), cents(t), `${t} @ ${p}`);
    assert.ok(rows.every(r => cents(r.amount) >= 0), `${t} @ ${p} negative`);
    assert.equal(E.round2(rows[0].pct + rows[1].pct), 100);
    // line A is the rounded share, never more than half a cent off
    assert.ok(Math.abs(cents(rows[0].amount) - cents(t) * p / 100) <= 0.5 + 1e-9);
  }
});

test("Swap flips which class gets the larger share (30/70, 20/80)", () => {
  const pair = E.splitPair("WPR");
  assert.deepEqual(pair, ["Restaurant", "Fun Zone"]);
  const swapped = E.recalcPresetSplit({ entity: "WPR", amount: 100, splitPreset: { pctA: 70, swapped: true } });
  assert.deepEqual(swapped.map(s => [s.storeClass, s.pct, s.amount]), [["Fun Zone", 70, 70], ["Restaurant", 30, 30]]);
  const s80 = E.recalcPresetSplit({ entity: "CPR", amount: 50.01, splitPreset: { pctA: 80, swapped: true } });
  assert.deepEqual(s80.map(s => [s.storeClass, s.pct, s.amount]), [["Fun Zone", 80, 40.01], ["Restaurant", 20, 10]]);
  assert.deepEqual(E.splitPair("ZIG"), ["100 Wilmer Meadows (WZ)", "661 Salt Lick (SPZ)"]);
  assert.equal(E.splitPair("B6"), null);
});

test("preset bar availability: Pizza Ranch shortcuts, CIFN only when toggled, Ziggi's, never B6", () => {
  for (const ent of ["WPR", "CPR"]) {
    for (const sc of ["standard", "repairs", "receipt", "split", "reimbursement"]) assert.equal(E.presetSplitAvailable(ent, sc, false), true, ent + " " + sc);
    assert.equal(E.presetSplitAvailable(ent, "cifn", false), false);
    assert.equal(E.presetSplitAvailable(ent, "cifn", true), true);
  }
  assert.equal(E.presetSplitAvailable("ZIG", "split", false), true);
  assert.equal(E.presetSplitAvailable("ZIG", "standard", false), true);
  assert.equal(E.presetSplitAvailable("B6", "standard", false), false);
});

const presetBill = (entity, shortcut, amount, pctA, swapped = false) => {
  const b = base({ entity, shortcut, amount, storeClass: "", splitPreset: { pctA, swapped, custom: false }, splitMode: "percent" });
  b.splits = E.recalcPresetSplit(b);
  if (shortcut === "receipt") Object.assign(b, { invoiceNumber: "", dueDate: "", alreadyPaid: true, payment: { method: "Card", account: "Demo Store Card ••0009", date: "2026-12-10", ref: "1234" } });
  if (shortcut === "repairs") b.serviceDate = "2026-12-09";
  return b;
};

test("validation passes on preset splits for WPR, CPR and Ziggi's (and catches stale lines)", () => {
  for (const ent of ["WPR", "CPR"]) for (const sc of ["standard", "repairs", "receipt", "split"]) for (const p of [50, 70, 80]) {
    const r = E.validateBill(presetBill(ent, sc, 100.01, p), { vendor: { w9OnFile: true } });
    assert.equal(r.ok, true, ent + " " + sc + " " + p + ": " + r.errors.join("; "));
  }
  for (const p of [50, 70, 80]) {
    const z = presetBill("ZIG", "split", 33.33, p);
    const r = E.validateBill(z, {});
    assert.equal(r.ok, true, "ZIG " + p + ": " + r.errors.join("; "));
    assert.deepEqual(E.billClasses(z).sort(), ["100 Wilmer Meadows (WZ)", "661 Salt Lick (SPZ)"]);
  }
  // Ziggi's standard bill split by preset: class no longer required as a single choice
  assert.equal(E.validateBill(presetBill("ZIG", "standard", 200, 50), {}).ok, true);
  // swapped preset
  assert.equal(E.validateBill(presetBill("WPR", "standard", 80.03, 70, true), {}).ok, true);
  // stale dollar lines (amount changed without recalculation) are rejected
  const stale = presetBill("WPR", "standard", 100, 70);
  stale.amount = 150;
  assert.ok(E.validateBill(stale, {}).errors.some(e => /split lines add up/.test(e)));
  // custom % of 0 is rejected
  const zero = presetBill("WPR", "standard", 100, 0);
  zero.splitPreset.custom = true;
  assert.equal(E.validateBill(zero, {}).ok, false);
  // wrong class for the company
  const wrong = presetBill("ZIG", "split", 100, 50);
  wrong.splits[0].storeClass = "Restaurant";
  assert.ok(E.validateBill(wrong, {}).errors.some(e => /isn't a class/.test(e)));
  // a Ziggi's split across both stores routes to both GMs
  assert.deepEqual(E.buildRoute(presetBill("ZIG", "standard", 100, 50))[0].approvers, ["trey", "carter"]);
});

test("changing the bill amount recalculates preset split lines", () => {
  const b = presetBill("WPR", "standard", 100, 70);
  assert.deepEqual(b.splits.map(s => s.amount), [70, 30]);
  b.amount = "250.55";
  b.splits = E.recalcPresetSplit(b);
  assert.deepEqual(b.splits.map(s => [s.storeClass, s.amount]), [["Restaurant", 175.39], ["Fun Zone", 75.16]]);
  assert.equal(sumCents(b.splits), cents(250.55));
  assert.equal(E.validateBill(b, {}).ok, true);
  b.amount = "";
  assert.deepEqual(E.recalcPresetSplit(b).map(s => s.amount), [0, 0]);
});

test("Evan's payload includes splits array and readable store_class breakdown", () => {
  let b = E.submitBill(presetBill("WPR", "standard", 100.01, 70), "josh");
  b = E.approveBill(b, "chad");
  const p = E.evanPayload(b);
  assert.equal(p.store_class, "Restaurant 70% ($70.01) / Fun Zone 30% ($30.00)");
  assert.deepEqual(p.splits, [
    { store_class: "Restaurant", percent: 70, amount: 70.01 },
    { store_class: "Fun Zone", percent: 30, amount: 30 }
  ]);
  assert.equal(E.round2(p.splits.reduce((a, s) => a + s.amount, 0)), 100.01);
  const csv = E.toCsv([p]);
  assert.match(csv.split("\n")[0], /,store_class,splits,/);
  assert.ok(csv.includes("Restaurant 70% ($70.01) / Fun Zone 30% ($30.00)"));

  const z = E.evanPayload(presetBill("ZIG", "split", 300, 50));
  assert.equal(z.store_class, "100 Wilmer Meadows (WZ) 50% ($150.00) / 661 Salt Lick (SPZ) 50% ($150.00)");
  assert.deepEqual(z.splits.map(s => s.amount), [150, 150]);

  // manual $ split still gets percents and a readable summary
  const manual = E.evanPayload(base({ entity: "ZIG", shortcut: "split", splitMode: "amount", amount: 200, splits: [{ storeClass: "661 Salt Lick (SPZ)", value: 120, amount: 120 }, { storeClass: "100 Wilmer Meadows (WZ)", value: 80, amount: 80 }] }));
  assert.equal(manual.store_class, "661 Salt Lick (SPZ) 60% ($120.00) / 100 Wilmer Meadows (WZ) 40% ($80.00)");

  // single-class bill: unchanged
  const single = E.evanPayload(base());
  assert.equal(single.store_class, "Restaurant");
  assert.deepEqual(single.splits, []);
});

// ---------- company access ----------
test("allowedEntities: GMs only see their own company; Chad, Joel and Evan see all four", () => {
  assert.deepEqual(E.allowedEntities("josh"), ["WPR"]);
  assert.deepEqual(E.allowedEntities("sam"), ["CPR"]);
  assert.deepEqual(E.allowedEntities("trey"), ["ZIG"]);
  assert.deepEqual(E.allowedEntities("carter"), ["ZIG"]);
  for (const u of ["chad", "joel", "evan"]) assert.deepEqual(E.allowedEntities(u), ["WPR", "CPR", "ZIG", "B6"]);
  assert.equal(E.canSwitchEntities("josh"), false);
  assert.equal(E.canSwitchEntities("chad"), true);
  assert.equal(E.canAccessEntity("josh", "CPR"), false);
  assert.equal(E.canAccessEntity("sam", "CPR"), true);
  // Sheet-style comma list and fallbacks
  assert.deepEqual(E.allowedEntities({ role: "cfo", entities: "WPR, CPR" }), ["WPR", "CPR"]);
  assert.deepEqual(E.allowedEntities({ role: "gm", entity: "CPR" }), ["CPR"]);
  assert.deepEqual(E.allowedEntities({ role: "bookkeeper" }), ["WPR", "CPR", "ZIG", "B6"]);
  // clamping drafts / filters after a role switch
  assert.equal(E.clampEntity("sam", "WPR", false), "CPR");
  assert.equal(E.clampEntity("josh", "CPR", true), "WPR");
  assert.equal(E.clampEntity("chad", "CPR", true), "CPR");
  assert.equal(E.clampEntity("chad", "all", true), "all");
  assert.equal(E.defaultClassFor("trey", "ZIG"), "100 Wilmer Meadows (WZ)");
  assert.equal(E.defaultClassFor("carter", "ZIG"), "661 Salt Lick (SPZ)");
});

// ---------- configurable approval workflows ----------
const labels = b => E.statusLabel(b);
const step = (id, name, approvers, o = {}) => Object.assign({ id, name, approvers, mode: "any", skipVendors: [], skipIfSubmitterIsApprover: true }, o);

test("default workflows reproduce today's WPR/CPR/ZIG/B6 routing", () => {
  const wf = E.defaultWorkflows();
  assert.deepEqual(Object.keys(wf), ["WPR", "CPR", "ZIG", "B6"]);
  assert.deepEqual(wf.WPR.steps.map(s => [s.id, s.name, s.approvers, s.mode]), [["gm", "GM Approval", ["josh"], "any"], ["cfo", "CFO Approval", ["chad", "joel"], "any"]]);
  assert.deepEqual(wf.WPR.steps[0].skipVendors, ["Abbey Brenneman", "Chad Brenneman"]);
  assert.deepEqual(wf.CPR.steps[0].approvers, ["sam"]);
  assert.deepEqual(wf.ZIG.steps[0].approvers, ["store_gm"]);
  assert.deepEqual(wf.ZIG.steps[0].skipVendors, []);
  assert.deepEqual(wf.B6.steps.map(s => s.id), ["cfo"]);
  // Passing the defaults explicitly gives the same routes as passing nothing.
  for (const b of [base(), base({ entity: "CPR" }), base({ entity: "ZIG", storeClass: "661 Salt Lick (SPZ)" }), base({ entity: "B6" }), base({ vendorName: "Abbey Brenneman" })]) {
    assert.deepEqual(E.buildRoute(b, wf).map(s => [s.id, s.approvers]), E.buildRoute(b).map(s => [s.id, s.approvers]));
  }
  // Old saved demo state without workflows → defaults; invalid saved workflow → default for that company.
  assert.deepEqual(E.normalizeWorkflows(null), wf);
  assert.deepEqual(E.normalizeWorkflows({ WPR: { steps: [] } }).WPR, wf.WPR);
});

test("default workflow keeps owner skip, Ziggi's store GM, GM self-submit skip and CFO no-self-approval", () => {
  const wf = E.defaultWorkflows();
  let b = E.submitBill(base({ vendorName: "Abbey Brenneman", shortcut: "reimbursement" }), "josh", undefined, wf);
  assert.equal(b.status, "pending_cfo");
  assert.ok(b.audit.some(a => /GM Approval skipped/.test(a.action)));
  b = E.submitBill(base({ entity: "ZIG", storeClass: "100 Wilmer Meadows (WZ)" }), "evan", undefined, wf);
  assert.deepEqual(E.currentStep(b).approvers, ["trey"]);
  b = E.submitBill(base({ entity: "ZIG", storeClass: "661 Salt Lick (SPZ)" }), "evan", undefined, wf);
  assert.deepEqual(E.currentStep(b).approvers, ["carter"]);
  b = E.submitBill(base({ entity: "CPR" }), "sam", undefined, wf);
  assert.equal(b.status, "pending_cfo");
  b = E.submitBill(base({ entity: "B6" }), "chad", undefined, wf);
  assert.equal(E.canApprove(b, "chad"), false);
  assert.equal(E.canApprove(b, "joel"), true);
  assert.equal(labels(b), "Pending CFO");
});

test("Ziggi's Store GM option can be combined with explicit people", () => {
  const wf = E.defaultWorkflows();
  wf.ZIG.steps[0].approvers = ["store_gm", "evan"];
  const b = E.submitBill(base({ entity: "ZIG", storeClass: "661 Salt Lick (SPZ)" }), "trey", undefined, wf);
  assert.deepEqual(E.currentStep(b).approvers, ["carter", "evan"]);
});

test("adding a District Manager step between GM and CFO: Pending GM → Pending District Manager → Pending CFO → Ready to Pay", () => {
  const wf = E.defaultWorkflows();
  wf.WPR.steps.splice(1, 0, step("dm", "District Manager", ["joel"]));
  let b = E.submitBill(base(), "sam", undefined, wf);
  assert.equal(b.status, "pending_gm"); assert.equal(labels(b), "Pending GM");
  b = E.approveBill(b, "josh");
  assert.equal(b.status, "pending"); assert.equal(labels(b), "Pending District Manager");
  assert.equal(E.statusClass(b), "pending");
  assert.equal(E.canApprove(b, "joel"), true);
  assert.equal(E.canApprove(b, "chad"), false);
  b = E.approveBill(b, "joel");
  assert.equal(b.status, "pending_cfo"); assert.equal(labels(b), "Pending CFO");
  b = E.approveBill(b, "chad");
  assert.equal(b.status, "ready_to_pay"); assert.equal(labels(b), "Ready to Pay");
  assert.deepEqual(b.audit.filter(a => /Approved/.test(a.action)).map(a => a.action), ["GM Approval – Approved", "District Manager – Approved", "CFO Approval – Approved"]);
});

test("Evan first: Bookkeeper Check → GM → CFO", () => {
  const wf = E.defaultWorkflows();
  wf.WPR.steps.unshift(step("evan", "Bookkeeper Check", ["evan"]));
  let b = E.submitBill(base(), "sam", undefined, wf);
  assert.equal(labels(b), "Pending Bookkeeper Check");
  assert.equal(E.canApprove(b, "evan"), true);
  assert.equal(E.canApprove(b, "josh"), false);
  assert.deepEqual(E.notificationPlan(b, {}).map(p => p.userId), ["evan"]);
  b = E.approveBill(b, "evan");
  assert.equal(labels(b), "Pending GM");
  b = E.approveBill(b, "josh");
  assert.equal(labels(b), "Pending CFO");
  b = E.approveBill(b, "chad");
  assert.equal(b.status, "ready_to_pay");
  // Already-paid bill still goes straight to Paid after the last step.
  let p = E.submitBill(base({ alreadyPaid: true }), "sam", undefined, wf);
  p = E.approveBill(E.approveBill(E.approveBill(p, "evan"), "josh"), "joel");
  assert.equal(p.status, "paid");
});

test("mode 'all': step waits for every approver before advancing", () => {
  const wf = E.defaultWorkflows();
  wf.WPR.steps[1].mode = "all";
  let b = E.submitBill(base(), "sam", undefined, wf);
  b = E.approveBill(b, "josh");
  assert.equal(b.status, "pending_cfo");
  assert.equal(E.stepProgressText(b), "0 of 2 approved — waiting on Chad and Joel");
  b = E.approveBill(b, "chad", "ok");
  assert.equal(b.status, "pending_cfo");
  assert.deepEqual(b.stepApprovals, ["chad"]);
  assert.equal(E.stepProgressText(b), "1 of 2 approved — waiting on Joel");
  assert.equal(E.canApprove(b, "chad"), false, "can't approve the same step twice");
  assert.equal(E.canApprove(b, "joel"), true);
  assert.deepEqual(E.nextApprovers(b), ["joel"]);
  assert.throws(() => E.approveBill(b, "chad"));
  b = E.approveBill(b, "joel");
  assert.equal(b.status, "ready_to_pay");
  assert.deepEqual(b.stepApprovals, []);
});

test("mode 'all' on the final step: submitter's own approval isn't required when the other approver exists", () => {
  const wf = E.defaultWorkflows();
  wf.B6.steps[0].mode = "all";
  let b = E.submitBill(base({ entity: "B6", storeClass: "" }), "chad", undefined, wf);
  assert.equal(E.canApprove(b, "chad"), false);
  assert.equal(E.stepProgressText(b), "0 of 1 approved — waiting on Joel");
  b = E.approveBill(b, "joel");
  assert.equal(b.status, "ready_to_pay");
});

test("a final step with a single approver can be approved by that person even if they submitted it", () => {
  const wf = E.defaultWorkflows();
  wf.B6.steps[0].approvers = ["chad"];
  const b = E.submitBill(base({ entity: "B6", storeClass: "" }), "chad", undefined, wf);
  assert.equal(E.canApprove(b, "chad"), true);
});

test("workflow validation: 0 steps, 0 approvers, blank name and unknown approver are rejected", () => {
  assert.equal(E.validateWorkflow({ steps: [] }).ok, false);
  assert.match(E.validateWorkflow({ steps: [] }).errors[0], /at least one approval step/);
  assert.equal(E.validateWorkflow({ steps: [step("a", "GM Approval", [])] }).ok, false);
  assert.match(E.validateWorkflow({ steps: [step("a", "GM Approval", [])] }).errors[0], /at least one approver/);
  assert.equal(E.validateWorkflow({ steps: [step("a", "   ", ["josh"])] }).ok, false);
  assert.match(E.validateWorkflow({ steps: [step("a", "", ["josh"])] }).errors[0], /needs a name/);
  assert.equal(E.validateWorkflow({ steps: [step("a", "X", ["nobody"])] }).ok, false);
  assert.equal(E.validateWorkflow(E.defaultWorkflows().ZIG).ok, true);
});

test("snapshot isolation: changing a workflow does not alter an already-submitted bill", () => {
  const wf = E.defaultWorkflows();
  let old = E.submitBill(base(), "sam", undefined, wf);
  old = E.approveBill(old, "josh");
  const before = JSON.stringify(old.route);
  // Admin inserts Evan first and a DM step.
  wf.WPR.steps.unshift(step("evan", "Bookkeeper Check", ["evan"]));
  wf.WPR.steps.splice(2, 0, step("dm", "District Manager", ["chad"]));
  assert.equal(JSON.stringify(old.route), before);
  const done = E.approveBill(old, "joel");
  assert.equal(done.status, "ready_to_pay");
  const fresh = E.submitBill(base(), "sam", undefined, wf);
  assert.deepEqual(fresh.route.map(s => s.name), ["Bookkeeper Check", "GM Approval", "District Manager", "CFO Approval"]);
});

test("legacy bills saved before workflows (route with key/label) still route and display", () => {
  const legacy = base({ status: "pending_gm", stepIndex: 0, submittedBy: "josh", route: [{ key: "gm", label: "GM Approval", approvers: ["josh"] }, { key: "cfo", label: "CFO Approval", approvers: ["chad", "joel"] }] });
  assert.equal(E.statusLabel(legacy), "Pending GM");
  const b = E.approveBill(legacy, "josh");
  assert.equal(b.status, "pending_cfo");
  assert.equal(E.statusLabel(b), "Pending CFO");
  assert.equal(E.approveBill(b, "chad").status, "ready_to_pay");
});

test("workflow preview and admin check", () => {
  const wf = E.defaultWorkflows();
  assert.deepEqual(E.workflowPreview(wf.WPR, "WPR"), ["Submit", "GM (Josh)", "CFO (Chad / Joel)", "Ready to Pay"]);
  assert.deepEqual(E.workflowPreview(wf.ZIG, "ZIG", "661 Salt Lick (SPZ)"), ["Submit", "GM (Carter)", "CFO (Chad / Joel)", "Ready to Pay"]);
  assert.equal(E.isAdmin("chad"), true); assert.equal(E.isAdmin("joel"), true);
  for (const u of ["josh", "sam", "trey", "carter", "evan"]) assert.equal(E.isAdmin(u), false, u);
});

test("skip rules: if every step is skipped the final step still decides", () => {
  const wf = E.defaultWorkflows();
  wf.WPR.steps = [step("gm", "GM Approval", ["josh"], { skipVendors: ["Abbey Brenneman"] })];
  const r = E.buildRoute(base({ vendorName: "Abbey Brenneman" }), wf);
  assert.deepEqual(r.map(s => s.id), ["gm"]);
  const b = E.submitBill(base({ vendorName: "Abbey Brenneman" }), "sam", undefined, wf);
  assert.equal(E.canApprove(b, "josh"), true);
});

// ---------- reimbursement: reimbursed person auto-filled from the signed-in user ----------
const reimb = (o = {}) => base(Object.assign({ shortcut: "reimbursement", invoiceNumber: "", dueDate: "", reimbursementType: "supplies", reimbursementMethod: "Check", memo: "Store supplies" }, o));

test("reimbursement defaults the reimbursed person (payee + employee) to the signed-in user", () => {
  assert.equal(E.userFullName("josh"), "Josh Juengel");
  assert.equal(E.reimbursementPerson({ forOther: false }, "josh", "WPR"), "Josh Juengel");
  assert.equal(E.reimbursementPerson(null, "sam", "CPR"), "Sam Obernuefemann");
  assert.equal(E.reimbursementPerson({ forOther: false }, "chad", "WPR"), "Chad Brenneman");
  // No manual name entry: a reimbursement with the auto-filled person validates with receipt + amount + date + purpose + type.
  const name = E.reimbursementPerson({ forOther: false }, "josh", "WPR");
  const v = E.validateBill(reimb({ vendorName: name, employeeName: name, attachment: { name: "receipt.jpg", type: "image/jpeg" } }), {});
  assert.equal(v.ok, true, v.errors.join("; "));
  // Nothing about vendor, invoice #, due date, address or W-9 is required.
  assert.ok(!v.errors.some(e => /vendor|invoice|due date|address|W-9/i.test(e)));
  const none = E.validateBill(reimb({ vendorName: "", employeeName: "" }), {});
  assert.ok(none.errors.some(e => /who is being reimbursed/.test(e)));
  assert.ok(!none.errors.some(e => /vendor or payee/.test(e)), "no vendor-picker error on reimbursements");
});

test("reimbursement for someone else (incl. Abbey Brenneman and Other person) sets payee/employee and triggers skipVendors", () => {
  const people = E.reimbursementPeople("WPR", "josh");
  assert.ok(people.some(p => p.name === "Abbey Brenneman"));
  assert.ok(!people.some(p => p.name === "Josh Juengel"), "signed-in user is not listed under someone else");
  const abbey = people.find(p => p.name === "Abbey Brenneman");
  const picked = E.reimbursementPerson({ forOther: true, pick: abbey.key }, "josh", "WPR");
  assert.equal(picked, "Abbey Brenneman");
  assert.equal(E.reimbursementPerson({ forOther: true, pick: E.REIMBURSE_OTHER, other: "  Pat   Lee " }, "josh", "WPR"), "Pat Lee");
  assert.equal(E.reimbursementPerson({ forOther: true, pick: "" }, "josh", "WPR"), "");
  const b = E.submitBill(reimb({ vendorName: picked, employeeName: picked }), "josh", undefined, E.defaultWorkflows());
  assert.equal(b.status, "pending_cfo");
  assert.ok(b.audit.some(a => /Payee is Abbey Brenneman/.test(a.action)));
  const p = E.evanPayload(b);
  assert.equal(p.vendor_name, "Abbey Brenneman");
  assert.equal(p.employee_name, "Abbey Brenneman");
});

test("GM submitting their own reimbursement skips GM Approval; another employee submitting goes to GM first", () => {
  const wf = E.defaultWorkflows();
  const josh = E.userFullName("josh");
  let b = E.submitBill(reimb({ vendorName: josh, employeeName: josh }), "josh", undefined, wf);
  assert.equal(b.status, "pending_cfo");
  assert.ok(b.audit.some(a => /Submitter is the approver/.test(a.action)));
  // Sam (CPR GM) entering a WPR receipt? Use a non-GM submitter: Evan submits Josh's WPR reimbursement.
  const evan = E.userFullName("evan");
  b = E.submitBill(reimb({ vendorName: evan, employeeName: evan }), "evan", undefined, wf);
  assert.equal(b.status, "pending_gm");
  assert.deepEqual(E.currentStep(b).approvers, ["josh"]);
  // Another manager's receipt submitted for someone else still goes to the GM first.
  b = E.submitBill(reimb({ entity: "CPR", storeClass: "", vendorName: "Pat Lee", employeeName: "Pat Lee" }), "evan", undefined, wf);
  assert.equal(b.status, "pending_gm");
  assert.deepEqual(E.currentStep(b).approvers, ["sam"]);
});

test("ACH / Direct Deposit is not an available payment or reimbursement method", async () => {
  assert.deepEqual(E.PAYMENT_METHODS, ["Check", "Store Hand-Written Check", "Card"]);
  assert.deepEqual(E.REIMBURSEMENT_METHODS, ["Check", "Added to paycheck", "Already reimbursed from store cash"]);
  for (const list of [E.PAYMENT_METHODS, E.REIMBURSEMENT_METHODS]) {
    assert.ok(!list.some(m => /ach|direct deposit|bill pay/i.test(m)), list.join(", "));
  }
  const fs = await import("node:fs/promises");
  const read = f => fs.readFile(new URL("../bills/" + f, import.meta.url), "utf8");
  const app = await read("js/app.js");
  assert.ok(/E\.REIMBURSEMENT_METHODS\.map/.test(app), "reimbursement form uses REIMBURSEMENT_METHODS");
  for (const f of ["js/app.js", "js/engine.js", "js/demo-data.js", "apps-script/Code.gs", "README.md", "index.html"]) {
    const src = await read(f);
    assert.ok(!/\bACH\b|direct[\s_-]?deposit|bill pay/i.test(src), f + " mentions ACH / Direct Deposit");
  }
});

test("mapHubUser maps WPR GM, CPR GM, Ziggi's GM, Admin/ALL, and respects Users entities override", () => {
  assert.deepEqual(E.mapHubUser({ userId: "u1", name: "Alex", role: "gm", store: "WPR", admin: false, active: true }, ["WPR"]).entities, ["WPR"]);
  assert.deepEqual(E.mapHubUser({ userId: "u2", name: "Blake", role: "gm", store: "CPR", admin: false, active: true }, ["CPR"]).entities, ["CPR"]);
  assert.deepEqual(E.mapHubUser({ userId: "u3", name: "Casey", role: "gm", store: "WZ", admin: false, active: true }, ["WZ"]).entities, ["ZIG"]);
  assert.deepEqual(E.mapHubUser({ userId: "u4", name: "Drew", role: "gm", store: "SPZ", admin: false, active: true }, ["SPZ"]).entities, ["ZIG"]);
  assert.deepEqual(E.mapHubUser({ userId: "u5", name: "Chad", role: "admin", store: "ALL", admin: true, active: true }, ["WPR", "CPR", "WZ", "SPZ"]).entities, ["WPR", "CPR", "ZIG", "B6"]);
  assert.deepEqual(E.mapHubUser({ userId: "u6", name: "Jordan", role: "dm", store: "ALL", admin: false, active: true }, ["WPR", "CPR", "WZ", "SPZ"]).entities, ["WPR", "CPR", "ZIG", "B6"]);
  assert.deepEqual(E.mapHubUser({ userId: "u1", name: "Alex", role: "gm", store: "WPR", admin: false, active: true }, ["WPR"], { id: "alex", entities: "WPR,ZIG" }).entities, ["WPR", "ZIG"]);
  assert.equal(E.mapHubUser({ userId: "u7", name: "Off", role: "gm", store: "WPR", active: false }, ["WPR"]), null);
});

test("Evan's CSV export includes employee_name column for reimbursements", () => {
  const b = ({ id: 'B-9991', entity: 'WPR', invoiceDate: '2026-12-10', dueDate: '2026-12-24', amount: 42.5, storeClass: 'Restaurant', audit: [],  shortcut: "reimbursement", vendorName: "Josh Juengel", employeeName: "Josh Juengel", reimbursementType: "mileage", reimbursementMethod: "Check", status: "ready_to_pay" });
  const p = E.evanPayload(b);
  assert.equal(p.employee_name, "Josh Juengel");
  const csv = E.toCsv([p]);
  assert.ok(csv.split("\n")[0].includes("employee_name"));
  assert.ok(csv.includes("Josh Juengel"));
});
