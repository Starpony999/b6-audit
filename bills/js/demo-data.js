// DEMO / SAMPLE DATA ONLY. Everything below is fictional sample data for the public prototype:
// sample vendors, sample addresses (clearly marked "Sample"), and masked demo accounts (••0000 style).
// In production the vendor list (with QuickBooks mailing addresses + W-9 flags) comes from the
// private Google Sheet kept in sync with QuickBooks – see bills/apps-script/Code.gs and bills/README.md.

export const DEMO_VENDORS = [
  // Wentzville Pizza Ranch
  { id: "w1", entity: "WPR", name: "Sample Linen Services LLC", address: "100 Sample Industrial Dr, Sample City, MO 63000", w9OnFile: true, eligible1099: false, account: "Linen & Uniforms" },
  { id: "w2", entity: "WPR", name: "Demo Plumbing Co", address: "250 Example Ave, Sample City, MO 63000", w9OnFile: true, eligible1099: true, account: "Repairs & Maintenance" },
  { id: "w3", entity: "WPR", name: "Sampletown Elementary PTO", address: "12 Sample School Rd, Sample City, MO 63000", w9OnFile: false, eligible1099: false, account: "504 - Advertising/Fundraisers", cifn: true },
  { id: "w4", entity: "WPR", name: "Example Youth Soccer Club", address: "", w9OnFile: false, eligible1099: false, account: "504 - Advertising/Fundraisers", cifn: true },
  { id: "w5", entity: "WPR", name: "Sample Food Distributors", address: "900 Demo Commerce Pkwy, Sample City, MO 63000", w9OnFile: true, eligible1099: false, account: "Food Cost" },
  { id: "w6", entity: "WPR", name: "Abbey Brenneman", address: "", w9OnFile: false, eligible1099: false, account: "Owner Reimbursement", employee: true },
  { id: "w7", entity: "WPR", name: "Chad Brenneman", address: "", w9OnFile: false, eligible1099: false, account: "Owner Reimbursement", employee: true },
  { id: "w8", entity: "WPR", name: "Josh Juengel", address: "", w9OnFile: false, eligible1099: false, account: "Employee Reimbursement", employee: true },
  { id: "w9", entity: "WPR", name: "Demo Electric LLC", address: "", w9OnFile: false, eligible1099: true, account: "Repairs & Maintenance" },
  // Cottleville Pizza Ranch
  { id: "c1", entity: "CPR", name: "Sample Linen Services LLC", address: "100 Sample Industrial Dr, Sample City, MO 63000", w9OnFile: true, eligible1099: false, account: "Linen & Uniforms" },
  { id: "c2", entity: "CPR", name: "Sample Beverage Supply", address: "410 Demo Bottling Way, Sample City, MO 63000", w9OnFile: true, eligible1099: false, account: "Beverage Cost" },
  { id: "c3", entity: "CPR", name: "Sample Creek Middle School Band", address: "77 Example Band Ln, Sample City, MO 63000", w9OnFile: false, eligible1099: false, account: "504 - Advertising/Fundraisers", cifn: true },
  { id: "c4", entity: "CPR", name: "Example HVAC Services", address: "5 Sample Service Ct, Sample City, MO 63000", w9OnFile: false, eligible1099: true, account: "Repairs & Maintenance" },
  { id: "c5", entity: "CPR", name: "Abbey Brenneman", address: "", w9OnFile: false, eligible1099: false, account: "Owner Reimbursement", employee: true },
  { id: "c6", entity: "CPR", name: "Chad Brenneman", address: "", w9OnFile: false, eligible1099: false, account: "Owner Reimbursement", employee: true },
  { id: "c7", entity: "CPR", name: "Sam Obernuefemann", address: "", w9OnFile: false, eligible1099: false, account: "Employee Reimbursement", employee: true },
  // Ziggi's Coffee
  { id: "zwz1", entity: "WZ", name: "Sample Linen Services LLC", address: "100 Sample Industrial Dr, Sample City, MO 63000", w9OnFile: true, eligible1099: false, account: "Linen & Uniforms" },
  { id: "zspz1", entity: "SPZ", name: "Sample Linen Services LLC", address: "100 Sample Industrial Dr, Sample City, MO 63000", w9OnFile: true, eligible1099: false, account: "Linen & Uniforms" },
  { id: "zzft1", entity: "ZFT", name: "Sample Linen Services LLC", address: "100 Sample Industrial Dr, Sample City, MO 63000", w9OnFile: true, eligible1099: false, account: "Linen & Uniforms" },
  { id: "zwz2", entity: "WZ", name: "Demo Coffee Roasters", address: "31 Sample Roastery St, Sample City, MO 63000", w9OnFile: true, eligible1099: false, account: "Coffee & Supplies" },
  { id: "zspz2", entity: "SPZ", name: "Demo Coffee Roasters", address: "31 Sample Roastery St, Sample City, MO 63000", w9OnFile: true, eligible1099: false, account: "Coffee & Supplies" },
  { id: "zzft2", entity: "ZFT", name: "Demo Coffee Roasters", address: "31 Sample Roastery St, Sample City, MO 63000", w9OnFile: true, eligible1099: false, account: "Coffee & Supplies" },
  { id: "zwz3", entity: "WZ", name: "Example Landscaping LLC", address: "8 Demo Garden Rd, Sample City, MO 63000", w9OnFile: false, eligible1099: true, account: "Landscaping" },
  { id: "zspz3", entity: "SPZ", name: "Example Landscaping LLC", address: "8 Demo Garden Rd, Sample City, MO 63000", w9OnFile: false, eligible1099: true, account: "Landscaping" },
  { id: "zzft3", entity: "ZFT", name: "Example Landscaping LLC", address: "8 Demo Garden Rd, Sample City, MO 63000", w9OnFile: false, eligible1099: true, account: "Landscaping" },
  { id: "zwz4", entity: "WZ", name: "Sample Dairy Co-op", address: "600 Example Creamery Rd, Sample City, MO 63000", w9OnFile: true, eligible1099: false, account: "Dairy" },
  { id: "zspz4", entity: "SPZ", name: "Sample Dairy Co-op", address: "600 Example Creamery Rd, Sample City, MO 63000", w9OnFile: true, eligible1099: false, account: "Dairy" },
  { id: "zzft4", entity: "ZFT", name: "Sample Dairy Co-op", address: "600 Example Creamery Rd, Sample City, MO 63000", w9OnFile: true, eligible1099: false, account: "Dairy" },
  { id: "zwz5", entity: "WZ", name: "Trey Sample", address: "", w9OnFile: false, eligible1099: false, account: "Employee Reimbursement", employee: true },
  { id: "zspz5", entity: "SPZ", name: "Trey Sample", address: "", w9OnFile: false, eligible1099: false, account: "Employee Reimbursement", employee: true },
  { id: "zzft5", entity: "ZFT", name: "Trey Sample", address: "", w9OnFile: false, eligible1099: false, account: "Employee Reimbursement", employee: true },
  { id: "zwz6", entity: "WZ", name: "Carter Sample", address: "", w9OnFile: false, eligible1099: false, account: "Employee Reimbursement", employee: true },
  { id: "zspz6", entity: "SPZ", name: "Carter Sample", address: "", w9OnFile: false, eligible1099: false, account: "Employee Reimbursement", employee: true },
  { id: "zzft6", entity: "ZFT", name: "Carter Sample", address: "", w9OnFile: false, eligible1099: false, account: "Employee Reimbursement", employee: true },
  // B6 Management
  { id: "b1", entity: "B6", name: "Sample Software Subscriptions", address: "1 Demo Cloud Plaza, Sample City, MO 63000", w9OnFile: true, eligible1099: false, account: "Software & Subscriptions" },
  { id: "b2", entity: "B6", name: "Example Office Supply", address: "44 Sample Office Blvd, Sample City, MO 63000", w9OnFile: true, eligible1099: false, account: "Office Supplies" },
  { id: "b3", entity: "B6", name: "Demo Accounting Services LLC", address: "", w9OnFile: false, eligible1099: true, account: "Professional Fees" },
  { id: "b4", entity: "B6", name: "Joel Brenneman", address: "", w9OnFile: false, eligible1099: false, account: "Employee Reimbursement", employee: true }
];

// Masked DEMO payment accounts (made-up last-4 digits).
export const DEMO_ACCOUNTS = {
  WPR: ["WPR Demo Checking ••0001", "WPR Demo Debit Card ••0002", "Demo Store Card ••0009"],
  CPR: ["CPR Demo Checking ••0003", "CPR Demo Debit Card ••0004", "Demo Store Card ••0009"],
  WZ:  ["Ziggi's Demo Checking ••0005", "Ziggi's Demo Debit Card ••0006", "Demo Store Card ••0009"],
  SPZ: ["Ziggi's Demo Checking ••0005", "Ziggi's Demo Debit Card ••0006", "Demo Store Card ••0009"],
  ZFT: ["Ziggi's Demo Checking ••0005", "Ziggi's Demo Debit Card ••0006", "Demo Store Card ••0009"],
  ZIG: ["Ziggi's Demo Checking ••0005", "Ziggi's Demo Debit Card ••0006", "Demo Store Card ••0009"],
  B6:  ["B6 Demo Checking ••0007", "B6 Demo Card ••0008", "Demo Store Card ••0009"]
};

// Demo notification preferences use placeholder contacts only (example.com / 555-01xx numbers).
export const DEMO_PREFS = {
  chad:   { emailOn: true,  email: "chad.demo@example.com",   smsOn: true,  phone: "(555) 010-0101", digest: true },
  joel:   { emailOn: true,  email: "joel.demo@example.com",   smsOn: false, phone: "",               digest: true },
  josh:   { emailOn: true,  email: "josh.demo@example.com",   smsOn: true,  phone: "(555) 010-0102", digest: false },
  sam:    { emailOn: false, email: "sam.demo@example.com",    smsOn: true,  phone: "(555) 010-0103", digest: false },
  trey:   { emailOn: true,  email: "trey.demo@example.com",   smsOn: false, phone: "",               digest: false },
  carter: { emailOn: true,  email: "carter.demo@example.com", smsOn: true,  phone: "(555) 010-0104", digest: false },
  evan:   { emailOn: true,  email: "evan.demo@example.com",   smsOn: false, phone: "",               digest: true }
};

const svg = (title, lines, tone) => {
  const body = lines.map((l, i) => '<text x="40" y="' + (120 + i * 34) + '" font-family="Inter, Arial" font-size="20" fill="#334155">' + l + '</text>').join("");
  const s = '<svg xmlns="http://www.w3.org/2000/svg" width="520" height="680" viewBox="0 0 520 680"><rect width="520" height="680" fill="#fff"/><rect width="520" height="80" fill="' + (tone || "#1E293B") + '"/><text x="40" y="50" font-family="Inter, Arial" font-size="26" font-weight="700" fill="#fff">' + title + '</text><text x="40" y="680" font-family="Inter, Arial" font-size="14" fill="#94A3B8" transform="translate(0,-24)">SAMPLE DOCUMENT – demo only</text>' + body + '<line x1="40" y1="560" x2="480" y2="560" stroke="#E2E8F0"/></svg>';
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s);
};
export const demoDoc = (title, lines, tone) => ({ name: title.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-sample.svg", type: "image/svg+xml", dataUrl: svg(title, lines, tone), demo: true });

// Seed bills across the lifecycle. Dates are relative to "today" when the demo is first loaded.
export function seedBills(today) {
  const d = (offset) => { const x = new Date(today + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + offset); return x.toISOString().slice(0, 10); };
  const ts = (offset, h) => d(offset) + "T" + String(h || 15).padStart(2, "0") + ":12:00.000Z";
  return [
    { id: "B-1041", entity: "WPR", shortcut: "standard", vendorId: "w1", vendorName: "Sample Linen Services LLC", vendorAddress: "100 Sample Industrial Dr, Sample City, MO 63000", vendorW9OnFile: true,
      invoiceNumber: "LS-88213", invoiceDate: d(-3), dueDate: d(12), amount: 386.4, storeClass: "Restaurant", account: "Linen & Uniforms", memo: "Weekly linen and mat service",
      attachment: demoDoc("Invoice LS-88213", ["Sample Linen Services LLC", "Weekly linen & mats", "Total $386.40"]),
      status: "pending_gm", stepIndex: 0, submittedBy: "josh", route: [{ key: "gm", label: "GM Approval", approvers: ["josh"] }, { key: "cfo", label: "CFO Approval", approvers: ["chad", "joel"] }],
      audit: [{ at: ts(-3), actor: "josh", action: "Submitted", comment: "" }] },
    { id: "B-1042", entity: "WPR", shortcut: "standard", vendorId: "w5", vendorName: "Sample Food Distributors", vendorAddress: "900 Demo Commerce Pkwy, Sample City, MO 63000", vendorW9OnFile: true,
      invoiceNumber: "FD-55190", invoiceDate: d(-4), dueDate: d(10), amount: 2418.77, storeClass: "Restaurant", account: "Food Cost", memo: "Weekly food order",
      attachment: demoDoc("Invoice FD-55190", ["Sample Food Distributors", "Weekly food order", "Total $2,418.77"]),
      status: "pending_cfo", stepIndex: 1, submittedBy: "josh", route: [{ key: "gm", label: "GM Approval", approvers: ["josh"] }, { key: "cfo", label: "CFO Approval", approvers: ["chad", "joel"] }],
      audit: [{ at: ts(-4), actor: "josh", action: "Submitted", comment: "" }, { at: ts(-3, 16), actor: "josh", action: "GM Approval – Approved", comment: "Matches delivery" }] },
    { id: "B-1043", entity: "CPR", shortcut: "cifn", vendorId: "c3", vendorName: "Sample Creek Middle School Band", vendorAddress: "77 Example Band Ln, Sample City, MO 63000",
      invoiceNumber: "N/A", invoiceDate: d(-2), eventDate: d(-5), dueDate: d(5), amount: 412.5, account: "504 - Advertising/Fundraisers", memo: "CIFN night payout – 20% of sales",
      paymentChoice: "needs_check", attachment: demoDoc("CIFN Event Report", ["Sample Creek Middle School Band", "Fundraiser night", "Payout $412.50"], "#B45309"),
      w9: { file: demoDoc("W-9 Sample Creek Band", ["Form W-9 (sample)", "Line 1: Sample Creek Middle School Band", "Signed & dated"], "#334155"), line1: "Sample Creek Middle School Band", line2: "", checks: { line1: true, classification: true, address: true, tin: true, signed: true } },
      status: "pending_gm", stepIndex: 0, submittedBy: "sam", route: [{ key: "gm", label: "GM Approval", approvers: ["sam"] }, { key: "cfo", label: "CFO Approval", approvers: ["chad", "joel"] }],
      audit: [{ at: ts(-2), actor: "sam", action: "Submitted", comment: "" }] },
    { id: "B-1044", entity: "WZ", shortcut: "split", vendorId: "zwz1", vendorName: "Sample Linen Services LLC", vendorAddress: "100 Sample Industrial Dr, Sample City, MO 63000", vendorW9OnFile: true,
      invoiceNumber: "LS-88301", invoiceDate: d(-6), dueDate: d(8), amount: 300, splitMode: "percent",
      splits: [{ storeClass: "661 Salt Lick (SPZ)", value: 50, amount: 150 }, { storeClass: "100 Wilmer Meadows (WZ)", value: 50, amount: 150 }],
      account: "Linen & Uniforms", memo: "Shared linen service for both Ziggi's stores",
      attachment: demoDoc("Invoice LS-88301", ["Sample Linen Services LLC", "Both Ziggi's locations", "Total $300.00"]),
      status: "pending_cfo", stepIndex: 1, submittedBy: "carter", route: [{ key: "gm", label: "GM Approval", approvers: ["carter", "trey"] }, { key: "cfo", label: "CFO Approval", approvers: ["chad", "joel"] }],
      audit: [{ at: ts(-6), actor: "carter", action: "Submitted", comment: "" }, { at: ts(-5), actor: "carter", action: "GM Approval – Approved", comment: "" }] },
    { id: "B-1045", entity: "B6", shortcut: "reimbursement", vendorId: "b4", vendorName: "Joel Brenneman", employeeName: "Joel Brenneman", reimbursementType: "mileage", reimbursementMethod: "Check",
      invoiceNumber: "", invoiceDate: d(-1), amount: 84.7, account: "", memo: "Mileage – bank and vendor visits",
      attachment: demoDoc("Mileage Log", ["Joel Brenneman", "121 miles", "$84.70"], "#0F172A"),
      status: "pending_cfo", stepIndex: 0, submittedBy: "joel", route: [{ key: "cfo", label: "CFO Approval", approvers: ["chad", "joel"] }],
      audit: [{ at: ts(-1), actor: "joel", action: "Submitted", comment: "" }] },
    { id: "B-1046", entity: "CPR", shortcut: "repairs", vendorId: "c4", vendorName: "Example HVAC Services", vendorAddress: "5 Sample Service Ct, Sample City, MO 63000",
      invoiceNumber: "HV-2291", invoiceDate: d(-8), serviceDate: d(-9), dueDate: d(2), amount: 1275, account: "Repairs & Maintenance", memo: "Rooftop unit repair",
      attachment: demoDoc("Invoice HV-2291", ["Example HVAC Services", "RTU repair", "Total $1,275.00"]),
      w9: { file: demoDoc("W-9 Example HVAC", ["Form W-9 (sample)", "Line 1: Example HVAC Services", "Signed & dated"]), line1: "Example HVAC Services", line2: "", checks: { line1: true, classification: true, address: true, tin: true, signed: true } },
      status: "ready_to_pay", stepIndex: 1, submittedBy: "sam", finalApprovedAt: ts(-6), route: [{ key: "gm", label: "GM Approval", approvers: ["sam"] }, { key: "cfo", label: "CFO Approval", approvers: ["chad", "joel"] }],
      audit: [{ at: ts(-8), actor: "sam", action: "Submitted", comment: "" }, { at: ts(-7), actor: "sam", action: "GM Approval – Approved", comment: "" }, { at: ts(-6), actor: "chad", action: "CFO Approval – Approved", comment: "OK to pay" }] },
    { id: "B-1047", entity: "WPR", shortcut: "cifn", vendorId: "w3", vendorName: "Sampletown Elementary PTO", vendorAddress: "12 Sample School Rd, Sample City, MO 63000",
      invoiceNumber: "N/A", invoiceDate: d(-12), eventDate: d(-12), amount: 268, account: "504 - Advertising/Fundraisers", memo: "CIFN night payout", paymentChoice: "store_check", alreadyPaid: true,
      payment: { method: "Store Hand-Written Check", account: "WPR Demo Checking ••0001", date: d(-12), ref: "10422", photo: null },
      attachment: demoDoc("CIFN Event Report", ["Sampletown Elementary PTO", "Store check #10422", "Payout $268.00"], "#B45309"),
      w9: { file: demoDoc("W-9 Sampletown PTO", ["Form W-9 (sample)", "Line 1: Sampletown Elementary PTO", "Signed & dated"]), line1: "Sampletown Elementary PTO", line2: "", checks: { line1: true, classification: true, address: true, tin: true, signed: true } },
      status: "paid", stepIndex: 1, submittedBy: "josh", finalApprovedAt: ts(-10), route: [{ key: "gm", label: "GM Approval", approvers: ["josh"] }, { key: "cfo", label: "CFO Approval", approvers: ["chad", "joel"] }],
      audit: [{ at: ts(-12), actor: "josh", action: "Submitted", comment: "" }, { at: ts(-11), actor: "josh", action: "GM Approval – Approved", comment: "" }, { at: ts(-10), actor: "joel", action: "CFO Approval – Approved", comment: "" }, { at: ts(-10), actor: "system", action: "Already paid at submission – skipped Ready to Pay", comment: "" }] },
    { id: "B-1048", entity: "WZ", shortcut: "standard", vendorId: "zwz2", vendorName: "Demo Coffee Roasters", vendorAddress: "31 Sample Roastery St, Sample City, MO 63000", vendorW9OnFile: true,
      invoiceNumber: "CR-7741", invoiceDate: d(-15), dueDate: d(-1), amount: 942.3, storeClass: "100 Wilmer Meadows (WZ)", account: "Coffee & Supplies", memo: "Coffee beans",
      attachment: demoDoc("Invoice CR-7741", ["Demo Coffee Roasters", "Coffee beans", "Total $942.30"]),
      payment: { method: "Check", account: "Ziggi's Demo Checking ••0005", date: d(-2), ref: "20544", photo: null },
      status: "paid", stepIndex: 1, submittedBy: "trey", finalApprovedAt: ts(-13), route: [{ key: "gm", label: "GM Approval", approvers: ["trey"] }, { key: "cfo", label: "CFO Approval", approvers: ["chad", "joel"] }],
      audit: [{ at: ts(-15), actor: "trey", action: "Submitted", comment: "" }, { at: ts(-14), actor: "trey", action: "GM Approval – Approved", comment: "" }, { at: ts(-13), actor: "chad", action: "CFO Approval – Approved", comment: "" }, { at: ts(-2), actor: "chad", action: "Marked Paid – Check 20544", comment: "" }] },
    { id: "B-1049", entity: "WPR", shortcut: "standard", vendorId: "w5", vendorName: "Sample Food Distributors", vendorAddress: "900 Demo Commerce Pkwy, Sample City, MO 63000", vendorW9OnFile: true,
      invoiceNumber: "FD-54980", invoiceDate: d(-18), dueDate: d(-4), amount: 1990.12, storeClass: "Fun Zone", account: "Food Cost", memo: "Fun Zone snacks",
      attachment: demoDoc("Invoice FD-54980", ["Sample Food Distributors", "Fun Zone snacks", "Total $1,990.12"]),
      status: "rejected", stepIndex: 1, submittedBy: "josh", route: [{ key: "gm", label: "GM Approval", approvers: ["josh"] }, { key: "cfo", label: "CFO Approval", approvers: ["chad", "joel"] }],
      audit: [{ at: ts(-18), actor: "josh", action: "Submitted", comment: "" }, { at: ts(-17), actor: "josh", action: "GM Approval – Approved", comment: "" }, { at: ts(-16), actor: "chad", action: "CFO Approval – Rejected", comment: "Please code to Restaurant – Fun Zone snacks go there? Check and resubmit." }] },
    { id: "B-1050", entity: "SPZ", shortcut: "repairs", vendorId: "zspz3", vendorName: "Example Landscaping LLC", vendorAddress: "8 Demo Garden Rd, Sample City, MO 63000",
      invoiceNumber: "EL-310", invoiceDate: d(-1), serviceDate: d(-2), dueDate: d(14), amount: 450, storeClass: "661 Salt Lick (SPZ)", account: "Landscaping", memo: "Fall cleanup",
      attachment: demoDoc("Invoice EL-310", ["Example Landscaping LLC", "Fall cleanup", "Total $450.00"]),
      w9: { file: demoDoc("W-9 Example Landscaping", ["Form W-9 (sample)", "Line 1: Example Landscaping LLC", "Signed & dated"]), line1: "Example Landscaping, LLC", line2: "", checks: { line1: true, classification: true, address: true, tin: true, signed: true } },
      status: "pending_gm", stepIndex: 0, submittedBy: "carter", route: [{ key: "gm", label: "GM Approval", approvers: ["carter"] }, { key: "cfo", label: "CFO Approval", approvers: ["chad", "joel"] }],
      audit: [{ at: ts(-1), actor: "carter", action: "Submitted", comment: "" }] }
  ];
}
export const SEED_NEXT_NUMBER = 1051;
