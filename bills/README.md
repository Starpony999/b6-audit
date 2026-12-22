# B6 Bills & Reimbursements

Lives at **https://app.b6management.com/bills/**. Self-contained: everything is inside \`bills/\` (tests in \`tests/bills-*.test.js\`).
Nothing here touches the B6 audit app's root files, the Ziggi's quiz, or their Apps Script projects.

A streamlined replacement for ApprovalMax across all four B6 companies, with reimbursements as a first-class flow.

## Who approves what

| Company | Step 1 | Step 2 |
|---|---|---|
| Wentzville Pizza Ranch (B6 Ranch Prime, LLC) | GM: Josh. Skipped when the payee is Abbey Brenneman or Chad Brenneman. Asks Restaurant vs Fun Zone. | CFO: Chad or Joel |
| Cottleville Pizza Ranch (B6 Ranch Cottleville, LLC) | GM: Sam. Skipped when the payee is Abbey Brenneman or Chad Brenneman. | CFO: Chad or Joel |
| Ziggi's Coffee (JACK of Diamonds Java, LLC) | GM: Trey (100 Wilmer Meadows WZ), Carter (661 Salt Lick SPZ), Trey or Carter (ZFT Food Truck). Store/class required. | CFO: Chad or Joel |
| B6 Management Group, LLC | — (straight to CFO) | CFO: Chad or Joel |

Extra rule: if the GM submits their own bill, the GM step is skipped. Nobody gives final CFO approval to a bill they submitted; the other CFO does.

## Approval workflows (configurable per company)
**Alerts → Approval workflows**. Chad and Joel (CFO / Admin) can edit each company's ordered steps; everyone else sees their company's path read-only.
- Each step has a **name**, **approvers** (checkbox list of people with access to that company; Ziggi's also offers **Store GM (by store / class)**, which routes WZ → Trey, SPZ → Carter, ZFT → either), an **approval mode** (**Any one** or **All must approve**), and skip rules: **skip when the payee is…** (comma-separated names) and **skip if the submitter is the approver here**.
- **+ District Manager**, **+ Bookkeeper Check (Evan)** and **+ Custom Step** insert a step just before the final step; **↑ / ↓** reorder and **✕** removes. A live preview shows the path. **Save Workflow** validates (at least one step, every step named, every step has an approver). **Reset to default** restores the table above.
- Defaults match the table above. Bills copy their company's steps when submitted, so changing a workflow only affects new bills.
- Status badges use the step name: *Pending GM*, *Pending Bookkeeper Check*, *Pending District Manager*, *Pending CFO*. A custom step uses status `pending`. For **All must approve**, the screen shows e.g. *1 of 2 approved — waiting on Joel*.
- The final step is never skipped by these rules, and nobody approves their own bill at the final step when someone else on that step can.
- Storage: demo mode keeps workflows in localStorage key `bills.workflows`. The backend keeps them in the **Workflows** tab (`getWorkflows()`, `saveWorkflow(entity, workflow, actor)`, `GET ?action=workflows`, `POST {action:"saveWorkflow"}`; bootstrap also returns workflows).

Lifecycle: **Draft → Pending GM → Pending CFO → Ready to Pay → Paid** (plus **Rejected**).
Bills marked **Already paid** at submission (store check / card, CIFN paid by store check) go Pending → **Paid**, skipping Ready to Pay so they can't be paid twice.

## Six guided shortcuts
1. **CIFN / Fundraiser Payout** (Pizza Ranch only) – account \`504 - Advertising/Fundraisers\`, event date, org mailing address (auto-filled from QuickBooks when on file), Needs check vs Already paid – store check, W-9 unless on file.
2. **Employee / Manager Reimbursement** – employee, receipt, business purpose, type (Mileage, Store Supplies, Working-Interview Gift Card → \`510 - Business Gifts\`, Other), pay-back method.
3. **Repairs, Maintenance & Contractors** – service date, invoice #, W-9 for new or 1099-eligible vendors.
4. **Multi-Store / Split Bill** – split by $ or %, must total the bill / 100%.
5. **Store Check / Card Receipt Log** – already paid; method, account/card, date, check #/ref, optional check photo, "Paid on another company's card?" intercompany flag.
6. **Standard Vendor Invoice**.

## Guardrails
- Vendor picker per company showing the QuickBooks mailing address, **W-9 on file** and **1099-eligible** badges, plus **+ Add new vendor**.
- **W-9 name match**: the name on the W-9 (Line 1 / Line 2) is compared with the payee, ignoring case, punctuation and LLC/Inc suffixes. A mismatch blocks submission and offers **Match to W-9 Name**.
- **W-9 completeness**: all 5 items must be confirmed (Line 1 name, tax classification, address, TIN, signed & dated).
- **Duplicate warning**: same company + vendor + invoice #, or same company + vendor + amount within ±7 days.
- Invoice/receipt attachment required (image or PDF), dates required, Ziggi's class and WPR Restaurant/Fun Zone required.

## Approval links & notifications
- \`#approve/<bill-id>\` opens the direct approval screen (details, address, attachment, W-9 status, history, comment, Approve / Reject).
- After submit or a step approval, an **Approval link ready** card shows the link (Copy / Open) and which channels the next approver chose.
- **Alerts** tab: each person picks Email, Text (SMS) or both, their address/number, and the weekday 9 AM CT pending summary.

## Bookkeeper queue
**Books** tab lists final-approved and paid bills with Evan's packet: \`entity, store_class, vendor_name, vendor_address, invoice_number, invoice_date, due_date, amount, shortcut_type, suggested_account, memo, payment_status, payment_details, approval_audit_trail, w9_verification, invoice_file, w9_file\` (+ \`bill_id\`, \`intercompany\`, \`status\`). Copy JSON, Download CSV, Webhook test preview.

## Demo mode vs live mode
- **Demo mode** (\`js/config.js\` \`API_URL\` blank, current state): everything is saved in the browser only (\`localStorage\` keys \`bills.*\`). All vendors, addresses, bills and accounts are **sample data**; contacts are placeholders (\`example.com\`, 555-01xx). No email, text or webhook is sent. The **Viewing as** switcher lets you try every role.
- **Live mode**: deploy \`apps-script/Code.gs\` against a **private** Google Sheet and paste its \`/exec\` URL into \`js/config.js\`.

## Going live (private backend)
1. Create a private Google Sheet "B6 Bills" and a private Drive folder for attachments.
2. Create an Apps Script project, paste \`apps-script/Code.gs\`, set the manifest from \`apps-script/appsscript.json\`.
3. Script Properties: \`BILLS_SHEET_ID\`, \`BILLS_DRIVE_FOLDER_ID\`, \`APP_BASE_URL\`, \`EVAN_WEBHOOK_URL\`, \`EVAN_WEBHOOK_SECRET\`, optional \`SMS_PROVIDER_URL\` / \`SMS_PROVIDER_AUTH\`.
4. Run \`setupSheet()\` (creates Bills, Vendors, Users, AuditLog, Settings with placeholder contacts), then put real user emails/phones in **Users** (private Sheet only).
5. Load vendors: export the vendor list from each QuickBooks company (name + mailing address) and call \`importQboVendors(rows)\`; mark **w9OnFile** per vendor.
6. Run \`installTriggers()\` for the hourly check that sends the weekday 9 AM CT summary.
7. Deploy → Web app (Execute as: Me; Access: Anyone), paste the \`/exec\` URL into \`js/config.js\`, commit.

Backend hooks: approval-link emails (MailApp) and SMS (provider URL), Evan webhook on final approval (HMAC signature), weekday digest, \`importQboVendors\`, and \`verifyW9Document\` for future automatic W-9 reading (currently returns "manual").

Note: the web app endpoint has no per-user sign-in yet; before real bills go in, add sign-in (e.g. reuse the audit app's login or Google accounts) so approval links can't be used by someone else.

## Tests
From the repo root: \`node --test\` runs every test, including \`tests/bills-engine.test.js\` and \`tests/bills-gas.test.js\`.
