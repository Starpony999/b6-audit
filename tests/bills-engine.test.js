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
  assert.match(csv.split("\n")[0], /^bill_id,entity,store_class,vendor_name/);
});
