# B6 Management audits

This is the phone page for store audits and to-dos at Pizza Ranch (Wentzville and Cottleville) and Ziggi's (Wentzville and St. Peters).

The page itself is a normal website. GitHub Pages hosts it. The Google Sheet is still the database. A small Apps Script web app is only the door between the page and the sheet. People sign in with an email and a password that an admin creates. They do not sign in with Google. That is what removes the "Sorry, unable to open the file" message that showed up when someone was signed into more than one Google account.

Phones can also keep the page on the home screen so it opens like an app. See **Add to Home Screen** below.

Nothing in this repository is a password or a Backblaze key. Those stay in Apps Script → Project Settings → Script properties, or in the sheet as a scrambled password. The web app address in `js/config.js` is the front door, not a secret.

The website files live in the **root of this repo** (the same folder as this README), not in a `docs` folder. The address is:

https://app.b6management.com/

## Where each file goes

| File | Where it goes |
| --- | --- |
| `index.html` | The website. This is the page people open. |
| `css/app.css` | The website. Colors, cards, and the two-column home screen. |
| `js/config.js` | The website. The Apps Script `/exec` address is already in this file. |
| `js/api.js` | The website. Sends each action to the script. Do not put secrets here. |
| `js/view-as.js` | The website. The admin "View as" preview. |
| `js/app.js` | The website. Login, audits, to-dos, users, past due, certifications. |
| `js/feedback.js` | The website. The signed-in Feedback page. |
| `js/todo-create.js` | The website. The Add To-Do form on the To-Dos page, including stores, assignees, who can finish the task, Repeat, and scheduled audits. |
| `js/todos.js` | The website. My To-Dos, Other To-Dos, and Recurring tabs, plus the status pills on that page. |
| `js/todo-updates.js` | The website. Dated progress updates on a to-do. Assigned people can post; posted notes stay read-only. |
| `js/todo-status.js` | The website. The Can't do reason prompt and the Undo line after Complete or Can't do. |
| `js/schedules.js` | The website. The Recurring tab list, with edit, pause, generate, and delete. |
| `js/logs.js` | The website. Food-safety checklists: today's list, filling a log, history, and the template editor. |
| `js/log-rules.js` | The website. Safe temperature ranges, waste dollars, and due times. |
| `js/install.js` | The website. The Add to Home Screen button and the short instructions. |
| `js/builder.js` | The website. Template builder (admins). |
| `js/certs.js` | The website. Certification list, questions, results, and the admin editor. |
| `js/record-delete.js` | The website. Admin Delete buttons and the confirmation text. |
| `js/cert-score.js` | The website. Pass, retake, and override scoring. |
| `js/cert-import.js` | The website. Reads a Word, CSV, or text file into questions before anything is saved. |
| `js/audit-ui.js` | The website. Section order, due dates, and hiding point values during an audit. |
| `js/ziggis-quiz-page.js`, `js/ziggis-quiz-app.js`, `js/ziggis-quiz-data.js` | The website. Drink Quiz for Ziggi's stores: questions, scores, history, and the managers' Team Progress. Questions come from `ziggis-quiz/data/questions.json`. |
| `js/media.js` | The website. Compresses photos and uploads them straight to Backblaze. |
| `manifest.webmanifest` | The website. The name, colors, and icon for Add to Home Screen. |
| `sw.js` | The website. Lets a phone install the page. It does not save old pages or audit data. |
| `favicon.ico` | The website. Browser tab icon. |
| `favicon-32x32.png` | The website. Browser tab icon. |
| `favicon-16x16.png` | The website. Browser tab icon. |
| `assets/icon-192.png` | The website. Home screen icon. |
| `assets/icon-512.png` | The website. Larger home screen icon. |
| `assets/icon-maskable-192.png` | The website. Android home screen icon, with extra maroon so the round crop keeps the medallion. |
| `assets/icon-maskable-512.png` | The website. Larger Android home screen icon, with the same extra maroon. |
| `assets/apple-touch-icon.png` | The website. iPhone and iPad home screen icon. |
| `assets/b6-logo.png` | The website. Logo in the header. Do not recolor it. |
| `assets/logo-pizza-ranch.png` | The website. White Pizza Ranch wordmark on the red header, the checklist poster, and the printed audit report. |
| `assets/logo-pizza-ranch-original.png` | The website. Full-size original of that wordmark. The page uses the smaller file above. |
| `assets/header-edge.svg` | The website. The torn bottom edge of the header. |
| `.nojekyll` | The website. Tells GitHub Pages not to ignore files. Leave it empty. |
| `CNAME` | The website. Contains `app.b6management.com` so the custom domain stays when the site is published. |
| `.github/workflows/pages.yml` | GitHub Actions. Publishes the site when `main` changes. Do not paste this into Apps Script. |
| `apps-script/Code.gs` | **Apps Script only.** Extensions → Apps Script on the audit spreadsheet → select all of `Code.gs` → paste this whole file. |
| `apps-script/FaqData.gs` | **Apps Script only.** The signed-in FAQ copy. Paste it as a second script file named `FaqData.gs`. The website does not load this file. |
| `apps-script/EmailParse.gs` | **Apps Script only.** Parsers for Pizza Ranch request forms and brand newsletters. |
| `apps-script/EmailIngest.gs` | **Apps Script only.** Gmail ingest, News storage, and the News page actions. |
| `apps-script/appsscript.json` | **Apps Script only.** The manifest (timezone, "run as me", "anyone"). |
| `tests/` | Stays in the repo. These are automatic checks. Do not paste them into Apps Script and do not upload them to the sheet. |
| `package.json` | Stays in the repo so `node --test` can run. There is no build step. |
| `README.md` | This file. |

You do not compile or bundle anything. The phone loads the HTML, CSS, and JavaScript files as they are.

## Add to Home Screen

On the sign-in page and on the Links page, there is an **Add to Home Screen** link. It hides itself once the page is already opened from the home screen.

On an Android phone, that button can ask Chrome to install the app in one tap. On an iPhone, it shows the three taps in Safari: Share, Add to Home Screen, Add. If the link was opened from Messages, WhatsApp, or Mail, the note says to tap the Safari icon first.

The name on the home screen is B6 for everyone. The picture is the B6 branding iron, unless the person works only at Pizza Ranch or only at Ziggi's: then it is that brand's B6 icon. The /pr/ and /ziggis/ pages, a ?brand=pr or ?brand=ziggis link, and signing in all pick the icon, and the choice is saved on the phone. The picture is the B6 branding iron. Android gets a copy with a little extra maroon around the iron so the round icon does not cut off the medallion. `sw.js` is only there so the phone offers the install. It does not keep a copy of the page or the icons, so the next publish shows up the next time someone opens it.

## Profile photo

The first time someone signs in, if their account has no profile photo yet, the page stops on **Add your profile photo**. There is no skip. On a phone they can take a photo or choose one they already have. On a computer they can choose a photo, and take one with the webcam when the computer allows it. They can drag and zoom the circle, then save. After that, the same photo shows in the circle at the top and on the Users page. People who already have a photo never see this step. Someone who removes their photo is asked for a new one before they can continue.

An admin can also set that picture when they add someone, or change or remove it under **Edit access**. It is optional. The picture is the same small photo saved on the Users tab (`avatarDataUrl`), not a Drive or Backblaze file. If the admin leaves it blank, the person still adds their own before they can continue. Only an admin can set a picture for someone else. Senior Management can still add and edit people, but not their pictures.

## One-time setup

Do these in order. Skip a step only if it is already done.

### 1. Open the existing audit spreadsheet

The script has to be **bound to that spreadsheet** (Extensions → Apps Script from the sheet). A standalone script will not see the tabs.

The tabs stay named: **Users, Templates, Questions, Audits, Answers, Todos**. A **Sessions** tab is created the first time someone signs in. A **TodoUpdates** tab is created the first time someone opens To-Dos or posts a progress update. A **Feedback** tab is created the first time someone sends feedback. Each posted update is its own row and is not edited later. A **PausedAudits** tab and a **PausedAnswers** tab are created the first time someone pauses an audit or opens a list of paused audits. The first time a manager opens Certifications, the script adds **CertTemplates**, **CertQuestions**, **CertSessions**, and **CertAnswers** if they are missing. An existing **Certifications** tab is left alone. You do not type those by hand. Each saved answer is its own row, so a long audit is not squeezed into one spreadsheet cell.

Do not insert a new column in front of column A on any tab. Column A is the id. New columns go at the end. The "Add missing columns" button does that and does not rewrite existing cells.

### 2. Columns to add on the existing sheet

You can add these by hand **at the end of row 1**, or click **Add missing columns** in the template builder after you can sign in as an admin. Either way, existing answers, audits, and names stay put. Blank new cells mean "not set yet."

On **Users**, add:

- `passwordHash` — the scrambled password. Never type a real password into this cell.
- `salt` — random extra text mixed into the scramble so two people with the same password do not look alike.
- `passwordIterations` — how many times the scramble was repeated (the script writes `5000`).
- `mustChangePassword` — TRUE when they still need to pick their own password.
- `failedLoginCount` — wrong tries since the last good sign-in.
- `lockedUntil` — if this is a time in the future, sign-in is paused.
- `avatarDataUrl` — a small profile photo, saved as a short data URL. The page asks for one before someone can continue, if this cell is blank. This is not a Backblaze file. Looking at the app as someone else does not ask that person for a photo.
- `store_roles` — optional. A blank cell keeps the older `role` and `store` columns. A filled cell is the level at each store, such as `{"WPR":"gm","CPR":"manager"}`. Levels stored in the sheet are `team` (Team Member), `trainer`, `manager`, and `gm` (shown in the app as Senior Management). The script adds this column. You do not have to fill it in, or change existing cells, for people who are already on the sheet.
- `extraPermissions` and `removedPermissions` — optional. JSON lists of permissions added or taken away for that one person, on top of their role. Blank means they use the role defaults. Home, Links, and profile stay on. The script adds these columns.
- `homeLayoutConfig` — optional. Each person's saved Home layouts, stored as JSON on their own Users row. The script looks this column up by header name and adds the header on the first save if it is missing. You do not have to add it by hand. Blank means Store Scorecard with no custom layouts.

On **Templates**, add `appliesTo` if it is not there (ALL, RANCH, ZIGGIS, or a list like `WPR,SPZ`). Blank means all stores.

On **Questions**, add `fullPointsAnswer` if it is not there (`yes` or `no`). Blank means Yes gets full points.

On **Todos**, add these if they are not there. They stay blank until an email actually goes out:

- `assignmentNotifiedAt`
- `reminderDueSoonSentOn`
- `reminderDueDaySentOn`
- `cantDoReason` — filled when someone marks a to-do Can't do. The script adds this column.

`Answers.mediaUrls` and `Todos.mediaUrls` should already exist. New rows store a private file key such as `audits/…/photo.jpg`, not a Google Drive link. Old Drive links already in the sheet are left alone.

People who are already on the Users tab have no password yet. They cannot sign in until an admin sets one. The first admin can be the existing row: use that person's email in step 6 and the script fills the password columns on that row instead of adding a duplicate. It will not overwrite a password that is already there.

### 3. Paste the script

1. In the spreadsheet: **Extensions → Apps Script**.
2. Open `Code.gs`. Select all. Delete. Paste the entire `apps-script/Code.gs` from this repo.
3. **Project Settings →** check **Show "appsscript.json" manifest file**.
4. Open `appsscript.json`. Replace it with `apps-script/appsscript.json` from this repo.
5. In Project Settings, set the time zone to **America/Chicago**. The manifest already says that. Both should match, or due dates can slip a day.

Save.

### 4. Script properties

**Project Settings → Script properties → Add script property.** Names must match exactly. Do not put these values in GitHub, in `js/config.js`, or in the sheet.

| Property | What to put |
| --- | --- |
| `APP_URL` | `https://app.b6management.com/` |
| `BOOTSTRAP_SECRET` | A long phrase only you know. You will delete this after the first admin exists. |
| `B2_KEY_ID` | Backblaze application key id (Chad). Leave blank until the bucket exists. |
| `B2_APPLICATION_KEY` | Backblaze application key (the secret). Shown once. |
| `B2_BUCKET` | Bucket name, lowercase, no spaces, no dots. Example: `b6-audit-media` |
| `B2_ENDPOINT` | Example: `s3.us-west-004.backblazeb2.com` (use the region Chad created) |
| `B2_REGION` | Example: `us-west-004` (the same region as the endpoint) |
| `CERT_EXPORT_FOLDER_ID` | Optional. Leave this blank. Exported certification documents go to [the certifications folder](https://drive.google.com/drive/folders/1EuV1XUXXlrhv2o7MzumQXARJOXrVGz37). Set this only to send them to a different Drive folder. The web app runs as the script owner, so admins do not each need access to that folder. Share the folder with the script owner (`noreply.b6ranch@gmail.com`) as Editor if you want the file filed there. If that share is missing, Export still creates the doc and anyone with the link can open it. |

The app runs without the five `B2_` properties. Photo and video buttons then say **Media storage is not configured.** Audits and to-dos still work.

`APP_URL` is the link in assignment and reminder emails. It must be exactly `https://app.b6management.com/` (the custom domain, with no `/b6-audit/` on the end). If this property still says `https://starpony999.github.io/b6-audit/`, change that existing property. The emails read this property, not the website files. If it is missing, or if it is a `script.google.com` link, the email tells the person to open the B6 app and does not include the old Apps Script address.

### 5. Deploy the web app

1. **Deploy → New deployment →** type **Web app**.
2. **Execute as:** Me (the account that owns the script; later this can be `b6ranch.noreply`).
3. **Who has access:** Anyone.
4. Deploy. Authorize the sheet and the mail permission when Google asks.
5. Copy the web app URL that ends in **`/exec`**. Do not use the `/dev` URL.

Every time you change `Code.gs` after this:

**Deploy → Manage deployments → pencil → Version: New version → Deploy.**

A saved file that was not deployed is not what the phone is talking to.

GitHub can do that deploy for you. After a change under `apps-script/` is merged to `main`, the **Deploy Apps Script** workflow uploads every file in that folder, including `Code.gs` and `FaqData.gs`, and switches the existing web app to that version. The `/exec` address stays the same. You can also open **Actions → Deploy Apps Script → Run workflow**. Script properties are not changed. If you paste by hand, paste both `Code.gs` and `FaqData.gs`.

That workflow needs three GitHub secrets (the repo’s **Settings → Secrets and variables → Actions**):

- `CLASPRC_JSON` — the clasp login file from the script owner’s computer
- `CLASP_SCRIPT_ID` — the Apps Script project id
- `CLASP_DEPLOYMENT_ID` — the existing web app deployment id

Until those three secrets exist, the workflow stops and names the ones that are missing. **Run workflow** only works from the `main` branch. A run started from any other branch stops before it uses the login or changes the live script.

The certification export uses Google Docs and Drive. The web app runs as `noreply.b6ranch@gmail.com`, and that account creates each document in [the certifications folder](https://drive.google.com/drive/folders/1EuV1XUXXlrhv2o7MzumQXARJOXrVGz37). Share that folder with `noreply.b6ranch@gmail.com` as an Editor. If that account cannot open the folder, Export says so and does not leave the document somewhere else.

Clicking **Export to Google Doc** on the website does not show Google's Allow screen. The script runs as the owner, with only the permissions that account already granted. If Export says it cannot call `DocumentApp.create`, that account still needs to allow Google Docs once:

1. Sign in to Google as `noreply.b6ranch@gmail.com` (the account that owns the script).
2. Open the audit spreadsheet, then **Extensions → Apps Script**.
3. If `appsscript.json` is hidden, open **Project Settings** and turn on **Show "appsscript.json" manifest file**. Confirm it lists `https://www.googleapis.com/auth/documents` and `https://www.googleapis.com/auth/drive`. If those lines are missing, paste `apps-script/appsscript.json` from this repo and save.
4. At the top of the editor, choose the function **authorizeGoogleDocs** and click **Run**.
5. Google asks that account to allow creating documents. Click **Allow**.
6. Come back to the website and export again. The web app address does not change, and no other person has to do this.

### 6. Create the first admin (no default password)

The sign-in page does not offer this. It is only needed for a brand-new install where no account has a password yet.

1. Deploy the script first, so you have its `/exec` URL.
2. Send a POST to that URL with a JSON body holding `action` set to `bootstrapAdmin`, plus `name`, `email` (the one already on the Users tab if you want to keep that row), `password` and `passwordConfirm` (at least 10 characters), `bootstrapSecret` (the setup phrase), and `store` set to `ALL`.
3. Sign in on the website with that email and password.
4. Then in Apps Script, **delete the `BOOTSTRAP_SECRET` property**.

There is no built-in password such as `admin` or `password`. If the setup phrase is wrong eight times, setup pauses for 15 minutes. After any account has a password, this action stops working. Use **Users → Reset password** after that.

### 7. The `/exec` URL is already in the website

`js/config.js` already points at the deployed web app:

```javascript
export const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbyKHDcdkeCuG3smlzgaPTUubHIqs3S9zjqRLlXJrwTVnf5GI2r47f1-5rm19PUPseex/exec";
```

That address is the front door. It is not a Backblaze key and it is not a password. Once it is on the public site, anyone can try to sign in, and the password plus the lockout are what stop them. Do not put the setup phrase or Backblaze keys in this file. If you deploy a different web app later, replace this URL and merge that change to `main`.

### 8. Turn on GitHub Pages (once)

The workflow cannot turn Pages on by itself.

1. Open https://github.com/Starpony999/b6-audit/settings/pages
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Merge this work to `main`, or re-run **Deploy to GitHub Pages** on the Actions tab.

The workflow runs the tests first. It publishes only from `main`. Pull requests do not change the live site.

The live address is **https://app.b6management.com/** . The site sits at the root of that domain, so a screen is `https://app.b6management.com/#/home`, not `…/b6-audit/#/home`. The `CNAME` file in this repo keeps that domain when GitHub publishes the site. The old GitHub Pages address may still open the same files.

To look at the page on your computer before that:

```bash
python3 -m http.server 4173
```

Open http://127.0.0.1:4173 . Sign-in still needs the deployed `/exec` URL in `js/config.js`.

### 8b. Store request emails and News (once)

Forward Pizza Ranch request forms and the Weekly Buzz / Pizza Ranch News issues to **`noreply.b6ranch@gmail.com`**, the Google account that owns the script. Pizza Ranch News arrives once from Wentzville and once from Cottleville; the same issue is stored once and tagged with the store mailbox or mailboxes it came from. After the Apps Script deploy:

1. Sign in to Google as `noreply.b6ranch@gmail.com`.
2. Open the audit spreadsheet, then **Extensions → Apps Script**.
3. Run **authorizeGmail** and allow Gmail when Google asks.
4. Run **installEmailIngestTriggers**. Running it again is safe.

The ingest job searches Gmail every 15 minutes:

- `(subject:"Donation / Sponsorship Request Form Submission" OR subject:"Fundraiser Request Form Submission" OR subject:"Catering Request Form Submission") -label:B6/Processed -label:B6/Rejected`
- `(subject:"Weekly Buzz" OR subject:"Pizza Ranch News") -label:B6/Processed -label:B6/Rejected`

A request-subject message that fails the forward check is labeled `B6/Rejected` and logged with the reason. After a parser fix, run **reprocessRejectedEmails**. It retries only message ids whose latest ingest log is still `rejected`, and it removes the thread label only when that thread has no rejected messages left.

News stays admin-only until an admin turns on **News visible to managers** in Settings. After that, every manager and Senior Management person of the matching brand gets a read to-do for each article. Regular managers see only their own read status. Senior Management and admins can see who has read each article.

News articles live on the **NewsArticles** tab. A weekly reviewer can set a smarter expiry in the sheet. The columns to use are:

| Column | What to put |
| --- | --- |
| `articleId` | Leave this alone. |
| `brand` | `ranch` or `ziggis`. |
| `title` | Article title. |
| `bodyText` | Plain-text body, under 50,000 characters. |
| `issueDate` | Issue date, `YYYY-MM-DD`. |
| `expiresAt` | The date the article comes down, `YYYY-MM-DD`. This is the only expiry date the app uses. |
| `expirySource` | `rule`, `default`, `reviewed`, or `admin`. Set `reviewed` after changing `expiresAt`. |
| `expiryReviewedAt` | Leave blank until reviewed, then the review time. |

The daily expiry job re-reads `expiresAt` from the sheet. If `expirySource` is `reviewed` or `admin`, a later copy of the same article does not change `expiresAt`. Dates marked `rule` or `default` can be refreshed when the article appears again.

### 9. Daily reminder email (once)

In the Apps Script editor, choose the function `installTodoReminderTrigger` and click **Run**. It installs a daily run around 8:15am Chicago time. Running it again is safe.

Emails send from the Google account that owns the script (MailApp), not from the person's own Gmail. `removeTodoReminderTrigger` turns them off.

### 10. Backblaze B2 (for Chad)

The bucket stays **private**. The phone never sees the application key. The script signs a short upload link (10 minutes) or view link (15 minutes). The phone talks to Backblaze directly. Only the file key is saved in the sheet.

**Application key (least privilege, one bucket):**

- Restrict the key to the single audit bucket. Not all buckets.
- Capabilities: **`readFiles`** and **`writeFiles`** only.
- Optional file-name prefix: **`audits/`** so the key cannot touch anything else in the bucket.
- Do not turn on delete files, list all bucket names, write bucket settings, share files, or "all capabilities."

**Bucket CORS** so a browser can PUT and GET. An origin has no path (`/b6-audit` is not part of it, and the custom domain has no path prefix). Keep both the custom domain and the GitHub Pages host.

```json
[
  {
    "corsRuleName": "b6AuditSite",
    "allowedOrigins": [
      "https://app.b6management.com",
      "https://starpony999.github.io"
    ],
    "allowedOperations": [
      "s3_put",
      "s3_get",
      "s3_head"
    ],
    "allowedHeaders": [
      "content-type",
      "x-amz-date",
      "x-amz-content-sha256",
      "authorization",
      "*"
    ],
    "exposeHeaders": [
      "etag",
      "x-amz-request-id",
      "x-amz-id-2"
    ],
    "maxAgeSeconds": 3600
  }
]
```

While testing from a computer, you may also add `http://127.0.0.1:4173` and `http://localhost:4173` to `allowedOrigins`. Remove them when you are done. Do not use `*` for origins.

Use a bucket name with only lowercase letters, numbers, and dashes. Dots in the name break the web address the phone uploads to.

## Screen addresses

Each screen has its own address after the `#`. The host cannot route paths like `/reports` (that would 404), so the address lives in the hash and the same `index.html` stays loaded. On the custom domain that is `https://app.b6management.com/#/reports`. Refresh stays on that screen. The browser Back and Forward buttons move between screens. You can bookmark one. An old `#/past-due` bookmark still opens Reports and is rewritten to `#/reports`. An old `#/issues` bookmark opens Home and is rewritten to `#/home`.

| Screen | Address |
| --- | --- |
| Home | `#/home` (old `#/issues` bookmarks open Home and rewrite to `#/home`) |
| Sign in | `#/login` |
| Change password | `#/password` |
| Settings | `#/settings` |
| Settings, View as | `#/settings/view-as` (old `#/settings?section=view-as` still opens it) |
| Settings, Store requests | `#/settings/store-requests` |
| Settings, Daily Recap | `#/settings/daily-recap` |
| Settings, Store iPads | `#/settings/store-ipads` |
| Settings, Employee Handbook | `#/settings/handbook` |
| Feedback | `#/feedback` |
| Store picker | `#/audits` or `#/audits/CPR` (also WPR, WZ, SPZ) |
| Audit section | `#/audit/<audit id>/section/0` (0 is the first section, then 1, 2, …) |
| To-do review | `#/audit/<audit id>/review` |
| To-Dos | `#/my-todos` or `#/todos` (old `#/schedules` bookmarks open the Recurring tab at `#/todos?tab=recurring`) |
| Template builder | `#/builder` |
| Checklist editor | `#/builder/<checklist id>` |
| Users | `#/users` |
| Reports | `#/reports` (old `#/past-due` bookmarks still open it and rewrite to `#/reports`) |
| Checklists | `#/logs` |
| Fill a checklist | `#/logs/fill?template=…&store=WPR&day=2026-12-15&slot=daily` |
| Checklist history | `#/logs/history` |
| Checklist templates | `#/logs/templates` |
| Checklist templates in Builder | `#/builder/checklists` |
| Open a checklist from a QR code | `#/logs/open?template=…&store=WPR` |

Fun Zone Inventory is a separate site, `https://starpony999.github.io/funzone-inventory/`. Photo and video view links are short-lived Backblaze addresses opened in a new tab. They expire, so they are not bookmarks.

The sign-in token stays in this phone's local storage until you log out or the server session hits 12 hours. Refresh and closing the tab do not log you out. On a shared phone that is the risky part: the next person is still you until someone taps Log out. Log out when you hand the phone over. (A token that vanished when the tab closed would be safer on a shared phone, and would also force a new sign-in every time the home-screen icon was opened.)

Answers, notes, and attached file names for the audit you are in are saved on the phone as you go, including the section you are on. A refresh keeps them. Photo previews may disappear after a refresh; the file is still attached if the upload finished. That saved copy is removed when the to-dos are created, or when you log out. It is not removed at "Save answers & continue", because that is the copy the phone needs for Fix answers and for refreshing the review screen. The sheet does not send those in-progress answers back.

A manager who opens `#/builder`, `#/builder/<id>`, or `#/reports` sees "Only an admin can do that." The server does not send the checklist or the past-due rows. Someone set to Senior Management can open `#/users` and set Manager or Senior Management for the stores where they have that level. A manager cannot. Senior Management can open `#/builder/checklists` to edit food-safety checklist templates.

## How sign-in and passwords work

Apps Script cannot run bcrypt or a dedicated password service. This script uses **PBKDF2 with HMAC-SHA256, 5,000 rounds, and a random salt.** Each round scrambles the password again. Five thousand is as many as a sign-in request in Apps Script can comfortably do. A normal login server would do far more. The 15-minute lockout after 8 wrong tries is there to make guessing slow. This is an internal staff tool.

The sheet stores `salt`, `passwordHash`, and `passwordIterations`. It never stores the password. When someone is added, the app can generate a temporary password or the admin can choose one. Either way the new person gets a welcome email with the app link, their username, the temporary password, and short steps for signing in. **Resend invite** on Users sends a fresh temporary password the same way. The Users list also shows when each person last signed in. A reset still shows a temporary password **once** on the admin's screen and stores only the scramble. The person must choose a new password before they can do anything else.

A sign-in returns a random session token. The sheet stores only the SHA-256 hash of that token, plus an expiry (12 hours), on the Sessions tab. Every request checks the token and then **re-reads** that person's role, active flag, store access, and per-store levels from Users. Changing someone from Senior Management at one store to Manager, or unchecking Active, takes effect on their next click. Log out revokes that token.

## Who can do what

Store codes for one audit: **WPR, CPR, WZ, SPZ**.

Access codes on a person or a checklist: **ALL**, **RANCH** (WPR + CPR), **ZIGGIS** (WZ + SPZ), or a list of store codes. ALL / RANCH / ZIGGIS are not a single audit location.

Roles stored in the sheet: **admin**, **gm**, **manager**, **trainer**, and **team**. The app shows `gm` as **Senior Management** and `team` as **Team Member**. The same person can be Senior Management at one store and a Manager at another.

- An admin can use Template builder, Past due, and Users, and can open every store on their store access (an admin saved from Users is ALL). Admin is not a per-store level.
- Senior Management or a Manager can audit, certify, schedule, and handle to-dos only at stores where they have that level. Senior Management can also open Users and set None, Manager, or Senior Management for those stores. They cannot make someone an admin, and they cannot change an admin.
- An admin can open **Custom permissions** on Users and add or take away a permission for one person, such as letting a Trainer run audits or stopping a Manager from overriding certification scores. Senior Management can do the same for non-admin people at their own stores, but only for permissions Senior Management themselves have. They cannot grant audit templates, Past due, or certification editing. Home, Links, and profile stay on. A **Custom** badge shows on the Users list when someone has a change from their role.
- If `store_roles` is blank, the older `role` and `store` columns still decide access. A manager with RANCH is a Manager at WPR and CPR. Nothing has to be retyped for people already on the sheet.
- The server rejects the audit template builder (`#/builder`) and Past due for anyone who is not an admin, even if a button were visible. Senior Management can open the Builder Checklists tab (`#/builder/checklists`). That uses the same permission as Checklists → Edit templates.
- To-do assignees must be active people who can open the audited store. Leaving a to-do unassigned is allowed. Unassigned to-dos do not send email.
- Managers, Senior Management, and admins can also tap **+ Add To-Do** on the To-Dos page to create a task that is not tied to an audit. They can assign it to an active person at that store whose level is the same or lower: a Manager cannot assign to Senior Management or an admin, and Senior Management cannot assign to an admin. The new task is marked as added on To-Dos. The same form can make a repeating to-do or a scheduled audit. Those saved items show on the Recurring tab, where they can be edited, paused, generated, or deleted. Repeating work uses the To-dos permission. A saved custom extra of the old Schedules permission still grants To-dos.
- A person can update or finish their own to-do. An admin can too. Another person cannot finish someone else's to-do. Team Members and Trainers can open To-Dos to work a task assigned to them. They cannot add a to-do for someone else.
- An unassigned to-do can be updated by an admin or by someone whose access covers that store.

Point values and "which answer is full points" are not shown, and are not even sent to the phone, while the audit is in progress. The score appears on the to-do review after submit. Yes/No questions can be set so that **No** is the full-points answer. A to-do rule of **OFF** does not propose a task. A blank rule uses a default title.

New to-dos default to **30 days** out. Reminders go out **7 days before**, **the day it is due**, and **each day it is overdue**, one email per person, skipping tasks already marked done. A task that got its assignment email today does not also get a reminder the same day.

## Looking at the app as someone else

Users, Builder, and Reports sit under **Admin** in the account menu and on Settings. They are not in the top bar. An admin can open the account menu, or Settings, and choose **View as**. They can preview a level — Team Member, Trainer, Manager, or Senior Management — and, if they want, only some stores. A level preview uses that level's usual permissions. They can also search for a person, such as Brian, and see that person's stores, menu, links, certifications, food-safety checklists, scored audits, and any custom permissions saved on that person. Pizza Ranch links, such as the Fun Zone inventory, show only when that person can open a Pizza Ranch store. A Team Member does not see Checklists. A Trainer sees today's checklists for their stores.

A bar stays at the top, for example "Viewing as Brian (Trainer, WPR)", with **Exit**. Exit returns to the admin's own view. Refresh keeps the preview. Signing out clears it.

While they are looking, saves, submits, uploads, and deletes are turned off, so nothing is stored under the other person's name. That includes saving a food-safety checklist, resolving a follow-up, and editing a checklist template. If they try, the page says so. The person they are viewing is not asked to add a photo or pick a new password.

Only an admin can do this. Every request asks the script who is actually signed in.

This change is in `apps-script/Code.gs`. After it is merged to `main`, the **Deploy Apps Script** workflow uploads that file. Nothing needs to be pasted by hand, and the Sheet does not change. The website itself updates from GitHub Pages when `main` changes.

## Help testing

Do these two with a real manager (or Senior Management, stored as `gm`) login and a real admin login. The automatic tests cover the same rules with a fake sheet. They are not a substitute for this check on the live script.

1. A non-admin cannot open the audit template builder (`#/builder`), and cannot create or edit a scored checklist, question, or "Add missing columns." The server refuses the request. Senior Management can open `#/builder/checklists`.
2. A non-admin cannot open the Past due page or load its list. The server refuses the request.

### Other checks

- Wrong email and wrong password show the same message. After 8 wrong tries, sign-in waits 15 minutes, then the right password works.
- Log out, then confirm the old session cannot load the home screen.
- Deactivate a user and confirm their next click is refused.
- Reset a password, sign in with the temporary one, and confirm the app will not leave the "new password" screen until it is changed. Confirm the temporary password is not sitting in the sheet.
- Store picker: Brian (RANCH) sees CPR checklists and can be assigned a CPR to-do. Carter (SPZ) does not, and cannot be assigned one.
- Section Next and Back keep answers, notes, and photos.
- Scores and choice point numbers are not on the audit screen.
- Save all: a bad question blocks the whole save. Add missing columns does not change names already in the sheet.
- Create to-dos, then Fix answers is locked. Submitting the same audit again before to-dos exist replaces the answer rows instead of duplicating them.
- Unassigned to-dos send no email. Two tasks for one person send one email. The link is the GitHub Pages address.
- A to-do due in 7 days, one due today, and one overdue each show up in the reminder. A done task does not. Running the reminder twice the same day does not send a second copy.
- With Backblaze properties empty, a photo shows "Media storage is not configured" and the rest of the audit still saves.
- After Backblaze is set up: **Choose Photo** lets the phone offer its camera, photo library, or files, including more than one photo or video. Photos compress, a video over about 8 MB is refused, files survive Next/Back, and they show on the to-do review. View links expire; open the app again to get a fresh one. Completing a to-do does not attach a new file; photos are added on the audit question.

## Pause, auto-save, and resume

During an audit, the phone keeps a local copy as you go. It also writes that same copy to the sheet, using the existing pause action, so the audit shows under **Continue audit** even if nobody taps Pause.

It writes to the sheet when you tap **Next** or **Back**, when you leave the audit, when the phone app is hidden or the tab is closing, and about every 30 seconds while something is unsaved. If nothing changed, it does not write again. A second write updates the same paused audit instead of adding another row. The screen shows **Saving…**, **Saved**, or **Not saved yet**. If the phone is offline, you can keep working. The next Next, Back, timer, or return to the app tries again. The local copy is still there.

While the page is open, saves use a normal request, so a long audit is not rejected by the browser’s 64 KB limit on keepalive requests. Closing the tab sends the same JSON post with `fetch` keepalive so the request can finish after the page is gone. That close-save is skipped when the body is over about 60 KB. `sendBeacon` is only a fallback. Apps Script redirects that call, and a beacon sometimes loses its body, so a close is best effort. The 30-second save and the local copy cover that gap. Logging out saves the audit first, then ends the session. A review screen after submit does not write a new paused row.

**Pause** still saves and then returns to Home.

**Continue audit** shows on Home and at the top of that store’s audit list. You only see pauses you started. An admin sees everyone’s, with who started it and when it was last saved. Continue opens the saved section (`#/audit/<id>/section/N`) with the answers filled back in. Scores stay hidden.

Delete asks you to confirm. Only the person who started it, or an admin, can continue or delete it. The script checks that again on every click. If a manager’s store access is taken away, they can no longer continue that pause.

A pause that nobody updates for **7 days** is deleted. The 7 days count from the last auto-save or Pause. That happens when someone opens a continue list or continues an audit, and also when the existing daily reminder runs. You do not install a new trigger. No new Script properties.

One answer or note cannot be longer than about 50,000 characters, which is a Google Sheets limit. Pause stops and tells you to shorten it. Several long notes are fine, because each one is stored in its own cell.

Submitting the audit removes the paused row and finishes the audit the usual way.

## Deleting a test record

Only an admin sees **Delete** on a saved record, and the button asks for confirmation before anything is removed. The script checks admin again, so a manager, Senior Management, or an admin who is using View as cannot delete. These are the records that did not already have a way to remove a test entry:

- **Certifications** (`#/certifications`, on each person's card, and again on that person's results page). Delete removes that certification and every saved answer. The certification template and its questions stay. An exported Google Doc, if there is one, stays in Drive.
- **Saved audits** (`#/audits`, after a store is picked, under Saved audits, and on the review screen after submit). Delete removes that audit, its answers, a pause of the same audit, and to-dos created from it.
- **Checklist runs** (Checklists → History, on each completed log, and on a checklist that has already been saved). Delete removes that run and its line answers. Other saved runs that were started but not finished are listed there for an admin too.
- **To-dos** (My to-dos, and each task on Past due). Delete removes that task. A task that came from a reported certification question also removes that report.
- **Reported certification questions** (Manage certifications, under Reported questions). Delete removes the report and its admin to-do.

Paused audits, repeating work on the Recurring tab, and user accounts already had Delete. The Alert Feed on the home screen is a layout of those same tasks and certifications. It is not a separate list. Deleting the record takes it off the feed.

This change is in `apps-script/Code.gs`. After it is on `main`, the Deploy Apps Script workflow uploads that file. Until that deploy, Delete says the action is unknown. The website updates from GitHub Pages when `main` changes.

`apps-script/Code.gs` does **not** change for auto-save. It uses the pause action that is already deployed. Do not paste the script again, and do not deploy a new version, for this update. The website updates from GitHub Pages when `main` changes. If Pause on the live site still says the action is unknown, that earlier pause update was never deployed: paste `apps-script/Code.gs` and deploy **Manage deployments → pencil → New version** once. Auto-save needs that version, but this change does not add another one.

## To-do statuses and Past due filters

A to-do can be **To do**, **In progress**, **Complete**, or **Can't do**. New audit to-dos start as To do. Old sheet values still work: `open` is To do, and `done` is Complete. Nothing rewrites those old cells until someone changes that to-do.

Complete and Can't do are closed. Reminder emails and the default Reports list skip them. Reports stays admin-only. Its filters can also show due today, the next 7 days, or another date range. Dates use the Chicago calendar day.

Changing a to-do to **Can't do** asks for a reason of at least 50 characters. The page will not save a shorter note, and the script rejects one too. The reason is stored in `Todos.cantDoReason` and also posted as a dated TodoUpdates row, so it shows on Reports and on the closed task.

When a to-do is marked Complete or Can't do and leaves the open list, that card is replaced in place with the task name, the status, and **Undo**. Undo puts the previous status back and brings the card back without reloading the page.

This change **is** in `apps-script/Code.gs`. After it is on `main`, the Deploy Apps Script workflow uploads that file. Until that deploy, a Can't do save can fail because the live script still accepts a blank reason. The website updates from GitHub Pages when `main` changes.

## What the automatic tests actually check

Run them from this folder:

```bash
node --test
```

They use a fake spreadsheet, fake mail, and a fake Apps Script `Utilities` in Node. They do **not** call Google, Gmail, or Backblaze.

They do check: password scrambling against a known PBKDF2 result, sessions stored only as a hash, lockout, logout, role and active re-read, forced password change, admin-only builder / past due / users, store and assignee filtering, scoring (including "No gets full points"), save-all refusing a bad row without writing, to-do creation, the 30-day default, reminder dates, past-due grouping, media rules, and the AWS sample signature for presigned URLs. They also check that an admin can delete a certification, audit, checklist run, equipment row, issue, to-do, or reported question, that linked answer rows go with them, and that a manager cannot. They also check that every JavaScript file parses, that `js/config.js` points at this deployed `/exec` URL, and that pause/resume permissions, the 7-day discard, and save/restore work on a fake sheet. Feedback checks that the page is only linked from the footer, profile menu, and Settings, that the four types are exact, and that `submitFeedback` writes the signed-in person to the Feedback tab. Auto-save checks that a repeated save does not add a second paused row, that an unchanged timer tick does not save, and that submit removes the paused row. View as checks that only an admin can preview someone, that the preview uses that person's level, and that a preview cannot save, upload, or delete.

Not verified live: a real deploy, a real sign-in through Google's web app, a real MailApp delivery, a real Backblaze upload from a phone, or GitHub Pages itself.

## Food safety checklists

Checklists are daily logs. They are not scored audits. The Audit button still opens the scored checklists. The Checklists button opens opening, closing, cleaning, temperature, and food waste logs.

Trainer and above at that store can see and complete them. Team Members do not see the section. Managers and up can open History. Senior Management and admins can edit the templates. The same editor is on the Builder page, on the Checklists tab next to Audits and Certifications (`#/builder/checklists`). Checklists → Edit templates still opens it.

The first time someone opens Checklists, the script adds five tabs if they are missing. Nothing already on the sheet is rewritten. New columns, if a later update needs them, go at the end of the row.

| Tab | What it stores |
| --- | --- |
| LogTemplates | Name, type, which stores, and the schedule (due by a time, or every few hours). |
| LogItems | The lines. Temperatures store the safe range in °F. Waste lines store the unit and the cost per unit. |
| LogEntries | One saved log: store, day, time window, who finished it, and when. |
| LogAnswers | Each line on that log, including a temperature, a corrective action, a recheck, or a waste quantity. |
| LogDigests | A marker so the morning summary email goes out once per person per day. |
| QuizAttempts | One row per finished Drink Quiz: who, which store, the score, and the ids of the questions asked and missed. Made on the first save. |

Starter templates are added once, and only if that starter is not already there. Admins can rename them, change the lines, or turn them off. They are not replaced on the next visit.

Pizza Ranch (WPR and CPR): Opening due by 10:00 AM, Closing due by 10:00 PM, Buffet / Line Temps every 2 hours from 10:00 AM to 8:00 PM, and Food Waste due by 9:00 PM.

Ziggi's (WZ and SPZ): Opening due by 6:00 AM, Closing due by 9:00 PM, Fridge Temps every 4 hours from 6:00 AM to 6:00 PM, and Food Waste due by 8:00 PM.

Hot food is safe at 135°F or higher. Cold food is safe at 41°F or lower. A number outside that range turns red. The person has to write what they did and take the temperature again. A photo is optional. If the recheck is still outside the range, it stays on a follow-up list until a manager marks it resolved.

Waste dollars are quantity times the cost on the template. Today's total and this week's total show on the Checklists page. History can filter by store, dates, and checklist.

A missed log can email managers and Senior Management at that store, using the same mail the to-do reminders use. That mail is off until an admin turns it on. The switch is on Builder → Checklists, in the card Incomplete checklist emails, labeled "Send emails when a checklist is incomplete." It covers the overdue checklist email and the morning note about what was missed yesterday. It is saved on the AppSettings tab the first time an admin changes it. If that row is missing, or it does not say true, those emails stay off, including right after this script is deployed. Nothing has to be typed into the sheet, and the daily reminder trigger can stay where it is. An out-of-range temperature still emails them right away. When the switch is on, the morning reminder also sends a short note about yesterday at each store: how many logs were done, how many were missed, how many temperatures were out of range, and the waste total. Opening Checklists does not send a "you missed yesterday" email for a template that did not exist yet that morning.

The template editor has the same QR poster as audits. The code opens that checklist instead of a scored audit. Scan it with the phone camera.

To click through Checklists on a computer before the Apps Script deploy, from this folder run `node scripts/checklist-preview.mjs` and open http://127.0.0.1:4173/#/login . Sign in as `preview@b6.example` with password `preview-pass`. That preview uses a pretend sheet on your computer. It does not change the live Google Sheet.

## Known limits

- Each Apps Script run stops at about **6 minutes**. A normal click is much shorter. The daily reminder shares Google's trigger time cap (about 90 minutes a day on a free Gmail account, higher on Workspace).
- **MailApp** sends as the script owner. A free Gmail account is about **100 recipients a day**. A Workspace account is about **1,500**. One person getting one digest counts as one recipient. If mail fails, the to-dos are still saved. Do not click Create again.
- If the reminder sends mail and then crashes before it writes the "already sent" cell, that person can get the same reminder twice.
- The Sessions tab is the login record because Apps Script's cache can drop entries and cannot hold them longer than 6 hours. Unknown-email lockouts use that cache, so a dropped cache entry can reset the counter for an email that is not a real user. Real users are also locked on their Users row.
- Upload links last **10 minutes**. View links last **15 minutes**. The script checks type, size, and count before it signs. Backblaze does not re-check the file size on that kind of link, so the limit depends on the app refusing to ask for a link. A signed link can only name a file under that audit question.
- Removing a photo on the audit screen drops it from the audit. It does not delete the object from the bucket.
- Photos are compressed on the phone (longest side about 1600 pixels). Videos are not compressed. Over about 8 MB they are refused. Photos over about 4 MB after compression are refused.
- Password scrambling is 5,000 rounds, not the hundreds of thousands a dedicated login server would use.
- The web app is deployed as Anyone. The `/exec` URL is a front door, not a secret. Passwords protect the data.
- Keep at least one active admin. You cannot deactivate your own login.

## What changed from the old Apps Script page

The old page was drawn by Apps Script (`HtmlService`) and used the Google account that had the browser open. This repo keeps the same checklists, sections, Next/Back, to-do rules, store codes, and reminder rules, and moves the page out of Apps Script.

Also fixed while moving it: due dates are stored as a calendar day so `YYYY-MM-DD` does not land on the previous evening; a person cannot complete someone else's to-do; audits stay inside the stores that person covers; user management is admin-only because it sets passwords; scores are not included in the audit payload; the old sample functions that could write a fake user into the live sheet were removed. The home-screen Fun Zone card opens the inventory site that already exists. An in-progress audit is written to the PausedAudits tab as you go, and also when you tap Pause, so it can be continued later, including on another phone. It drops after 7 days without an update.
