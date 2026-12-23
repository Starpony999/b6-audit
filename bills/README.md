# B6 Bills & Reimbursements

Bills is a page of the main B6 app: **https://app.b6management.com/#/bills**. It uses the main app's header, menu, sign-in and theme.
The code stays in \`bills/\`; \`js/bills-page.js\` loads it the first time someone opens the page. Every style in \`bills/css/bills.css\` starts with \`#billsRoot\`.
Bills data stays in its own private Sheet and its own Apps Script project. \`bills/index.html\` only forwards old \`/bills/\` links, approval links included.

## Who can open Bills
- Admin, Senior Management, and anyone whose main app role is CFO, bookkeeper or owner have it by default. Anyone else needs **Bills** turned on under **Users → Custom permissions**.
- An active row in the Bills **Users** tab with role CFO or bookkeeper also keeps Bills, unless Bills is turned off for that person in the main app. The main app can't see that tab, so for that person the Bills menu item stays hidden and a link such as `#/bills` goes to Home.
- It follows each store: Senior Management at one store does not open the companies of other stores. B6 Management Group shows only for Admin, Senior Management at every store, and the bookkeeper or district manager.
- \`apps-script/Code.gs\` makes the same check on every request and answers \`no-bills-access\` to anyone else. The Bills **Users** tab can change a person's companies, not whether they have Bills. A permission change can take up to a minute to reach Bills.

## Publishing
Merging to main publishes the page. It does **not** publish \`bills/apps-script/Code.gs\`: paste it into the Bills Apps Script project, then Deploy → Manage deployments → edit the existing web app → New version, so the \`/exec\` address stays the same.

A streamlined replacement for ApprovalMax across all four B6 companies, with reimbursements as a first-class flow.

## Who approves what

| Company | Step 1 | Step 2 |
|---|---|---|
| Wentzville Pizza Ranch (B6 Ranch Prime, LLC) | GM: Josh. Skipped when the payee is Abbey Brenneman or Chad Brenneman. Asks Restaurant vs Fun Zone. | CFO: Chad or Joel |
| Cottleville Pizza Ranch (B6 Ranch Cottleville, LLC) | GM: Sam. Skipped when the payee is Abbey Brenneman or Chad Brenneman. | CFO: Chad or Joel |
| Ziggi's Wentzville, WZ (JACK of Diamonds Java, LLC) | GM: Trey | CFO: Chad or Joel |
| Ziggi's St. Peters, SPZ (JACK of Diamonds Java, LLC) | GM: Carter | CFO: Chad or Joel |
| Ziggi's Food Truck, ZFT (JACK of Diamonds Java, LLC) | GM: Trey or Carter | CFO: Chad or Joel |
| B6 Management Group, LLC | — (straight to CFO) | CFO: Chad or Joel |

Extra rule: if the GM submits their own bill, the GM step is skipped. Nobody gives final CFO approval to a bill they submitted; the other CFO does.

## Approval workflows (configurable per company)
**Setup → Approval workflows**. Only Admins in the main B6 app can edit each company's ordered steps; everyone else with Bills access, including a CFO who is not an Admin, sees their company's path read-only. The Bills backend enforces this on `saveWorkflow`.
- Each step has a free-text **name** (existing names such as GM Approval or CFO Approval stay as they are; GM and CFO are only labels), **approvers** (checkbox list of the active people and bots from the main app's user list who currently have Bills for that company, shown with their current names), an **approval mode** (**Any one** or **All must approve**), and skip rules: **skip when the payee is…** (comma-separated names) and **skip if the submitter is the approver here**. Picking someone as an approver never changes their access level in the app.
- **+ Add step** inserts a blank step just before the final step; **↑ / ↓** reorder and **✕** removes. A live preview shows the path. **Save Workflow** validates (at least one step, every step named, every step has an approver). **Reset to default** restores the starting steps, using the people the old defaults pointed to when they still match current users.
- Defaults match the table above. Bills copy their company's steps when submitted, so changing a workflow only affects new bills.
- Status badges use the step name: *Pending GM*, *Pending Bookkeeper Check*, *Pending District Manager*, *Pending CFO*. A custom step uses status `pending`. For **All must approve**, the screen shows e.g. *1 of 2 approved — waiting on Joel*.
- The final step is never skipped by these rules, and nobody approves their own bill at the final step when someone else on that step can.
- Storage: demo mode keeps workflows in localStorage key `bills.workflows`. The backend keeps them in the **Workflows** tab (`getWorkflows()`, `saveWorkflow(entity, workflow, actor)`, `GET ?action=workflows`, `POST {action:"saveWorkflow"}`; bootstrap also returns workflows).

### Live people, old ids, and bots
- **Where the people come from**: the Bills backend asks the main app for its user list with `{ action: "billsDirectory", secret }`. The shared secret lives only in Script Properties named `BILLS_DIRECTORY_SECRET` on both projects. The reply has each user's id, name, role, stores, Bills permissions, active flag, and bot flag. It has no emails, phones, passwords, or photos. The backend caches it for a minute and keeps the last good copy. If the secret is not set or the main app cannot be reached, Bills falls back to its own Users tab.
- **Old ids**: saved workflows and bills already in approval may still use the old built-in ids (`chad`, `joel`, `josh`, `sam`, `trey`, `carter`, `evan`). They are matched to a live user when the live id is the same, when the Bills Users tab row with that old id belongs to that live user, or when exactly one current user's name matches. An old id that cannot be matched is flagged on the Approval workflows screen.
- **Old `store_gm` setting**: saved steps and bill snapshots that still use it are converted to the people it resolved to (Wentzville PR and Cottleville PR: that store's old GM; Ziggi's saved step: both old Ziggi's GMs; a Ziggi's bill snapshot: the old GM of that bill's store). There is no store-GM picker.
- **Flags**: if a picked approver is deactivated, loses Bills access, or cannot be matched, the step shows **Needs attention** so an Admin can replace them.
- **Bots**: an Admin adds a bot in the main app under **Users → Add someone → This is a bot**. A bot never signs in and gets no invite email. It gets Bills turned on, so it can be picked as an approver.
- **Bot handoff**: an Admin picks **Webhook** or **Queue** for each bot under **Bot approvers** on Approval workflows. For a webhook, the Admin saves the bot's webhook address and an optional sender secret on that same screen. Both are stored in the Bills Script Properties (BOT_WEBHOOK_<bot id> and BOT_SENDER_KEY_<bot id>) and are never shown back on the screen. When the bill reaches the bot's step, Bills posts it as JSON. If a sender secret is saved, the post carries X-Hub-Signature-256: t=<unix seconds>,v1=<hex HMAC-SHA256 of the timestamp, a period, and the raw body>, plus Authorization: Bearer <sender secret> and X-Automation-Key: <sender secret>. A separate signing secret (BOT_SIGNING_SECRET_<bot id>) adds the older X-B6-Signature HMAC. The bot's own decision secret, BOT_SECRET_<bot id>, is only used by the bot to approve or reject. With Queue, the bot calls POST { action: "botQueue", botId, botSecret } to list bills waiting on it. Either way the bot answers with POST { action: "botDecision", botId, botSecret, billId, decision: "approve" | "reject", comment }. A bot named Evan Lorne with no saved bot webhook uses the older EVAN_WEBHOOK_URL, signed with EVAN_WEBHOOK_SECRET as X-B6-Signature, when that older address is set. If a bot has no delivery method, or its address or secret is missing, the step says so and the bill's audit log records that the bill was not delivered to the bot.

### Ziggi's split into WZ, SPZ and ZFT
- WZ (Ziggi's Wentzville), SPZ (Ziggi's St. Peters) and ZFT (Ziggi's Food Truck) are separate Bills companies, each with its own approval workflow. They replace the combined Ziggi's Coffee (ZIG) company for new bills. Each Ziggi's company has one QuickBooks class, so new bills get that class automatically.
- **Moving old data**: the first time the Bills backend loads after this change (bootstrap or setupBillsSheet), it moves old ZIG bills to WZ, SPZ or ZFT based on the bill's store/class. A bill split across Ziggi's stores stays one bill, in the company with the largest share, and keeps its split lines. A ZIG bill with no store/class goes to WZ. Each move is written on the bill's audit trail. Old ZIG vendors are copied to all three companies. The saved ZIG workflow is copied to any of the three that has no workflow of its own, and a store_gm step becomes that company's old GM (WZ: Trey, SPZ: Carter, ZFT: Trey or Carter). This runs once.
- **Access** follows stores. Someone with Bills at WZ only sees WZ, not SPZ. The food truck is not a store in the main app, so anyone with Bills at WZ or SPZ also gets ZFT. A saved company list that says ZIG means all three.
- **QuickBooks**: WZ, SPZ and ZFT are separate only for approval. The bookkeeper packet sends all three to the same QuickBooks company, Ziggi's Coffee (JACK of Diamonds Java, LLC), and sets store_class to that company's class (100 Wilmer Meadows (WZ), 661 Salt Lick (SPZ), or ZFT (Food Truck)).
- **Ready to Pay**: the people picked on a bill's final step, plus main-app Admins, can mark it paid.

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
- \`#/bills/approve/<bill-id>\` opens the direct approval screen (details, address, attachment, W-9 status, history, comment, Approve / Reject).
- After submit or a step approval, an **Approval link ready** card shows the link (Copy / Open) and which channels the next approver chose.
- **Setup** tab: each person turns Email, Text (SMS) and the weekday 9 AM CT pending summary on or off. Emails go to the email on their main-app account. Texts go to the mobile number on their main-app profile (Settings, Mobile number). The screen shows which address and number will be used and has no separate Bills-only address or number box. An older Bills-only mobile number is copied to the profile only when the profile has none. Other people's emails and mobile numbers are never sent to the browser.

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

Every request except \`ping\` needs a main app sign-in from someone who has Bills.

## Tests
From the repo root: \`node --test\` runs every test, including \`tests/bills-engine.test.js\` and \`tests/bills-gas.test.js\`.
