# B6 Sales & Labor Dashboard — Backend & Ingest Spec (`schemaVersion: 1`)

Private data contract between **General Hammond's daily ~11:15 AM CT refresh routine**, **Hank Landry's daily Guest Comments feed**, and the **B6 Management Hub** (`app.b6management.com`).

> **Security & Privacy Rule:** `Starpony999/b6-audit` is a **public** repository. Real sales, labor dollars, hours, T-Counts, Qualtrics scores, and guest comments are **never** stored in the repo. Sales & Labor snapshots live in a private Google Drive JSON file owned by the Apps Script account (`SALES_DASH_FILE_ID`), guest comments live in the private `GuestComments` tab of the B6 Hub Google Sheet, and both are served only behind authenticated B6 Hub login with strict server-side store scoping.

---

## 1. Apps Script Setup (One-Time)

In the B6 Hub Apps Script project (**Extensions → Apps Script → Project Settings → Script properties**):

1. **`SALES_DASH_INGEST_KEY`** *(required)* — a long random secret (e.g., 32+ hex/base64 characters) shared only with the automated refresh routines (`ingestSalesDashboard` and `ingestGuestComments`). Never commit this key to GitHub.
2. **`SALES_DASH_FILE_ID`** *(optional — auto-created on first ingest)* — Google Drive file ID of the private JSON snapshot file (`b6-sales-dashboard-data.json`). On the first successful `ingestSalesDashboard` call, if `SALES_DASH_FILE_ID` is blank, Apps Script creates a private Drive file (not shared with anyone) and saves its ID into `SALES_DASH_FILE_ID` automatically.

Spreadsheet tabs maintained automatically (idempotently, never wiping existing rows):
- **`SalesDashMeta`** — lightweight metadata showing `updatedAt`, `ingestedAt`, `stores`, `throughDatesJson`, and `fileId`.
- **`GuestComments`** — created by `setupSheet()` or automatically on the first `ingestGuestComments` call.

---

## 2. Sales & Labor Ingest Endpoint (Daily Refresh Push)

- **URL:** Same Apps Script Web App `/exec` URL as `js/config.js` (`SCRIPT_URL`).
- **Method:** `POST`
- **Content-Type:** `text/plain;charset=utf-8` (standard Apps Script JSON body; `application/json` also works from server/curl).
- **Max payload size:** `500,000` characters (~500 KB).
- **Auth:** `ingestKey` field in the JSON body, checked against `SALES_DASH_INGEST_KEY` using constant-time comparison.

### Request Envelope

```json
{
  "action": "ingestSalesDashboard",
  "ingestKey": "<SALES_DASH_INGEST_KEY>",
  "mode": "replace",
  "payload": {
    "schemaVersion": 1,
    "updatedAt": "2026-12-21T17:30:00Z",
    "timezone": "America/Chicago",
    "stores": {
      "WPR": { ... },
      "CPR": { ... },
      "WZ":  { ... },
      "SPZ": { ... }
    }
  }
}
```

- `mode`:
  - `"replace"` *(default, recommended)* — replaces the full snapshot atomically so all 4 stores stay consistent.
  - `"merge"` — merges only the store keys present in `payload.stores` into the existing snapshot, preserving other stores untouched.

### Success Response

```json
{
  "ok": true,
  "updatedAt": "2026-12-21T17:30:00Z",
  "ingestedAt": "2026-12-21T17:30:02.123Z",
  "mode": "replace",
  "stores": ["WPR", "CPR", "WZ", "SPZ"],
  "throughDates": {
    "WPR": "2026-12-20",
    "CPR": "2026-12-20",
    "WZ": "2026-12-20",
    "SPZ": "2026-11-15"
  }
}
```

### Error Responses

| `error` code | Meaning |
| --- | --- |
| `ingest-not-configured` | `SALES_DASH_INGEST_KEY` is not set in Script Properties. |
| `unauthorized` | Missing or invalid `ingestKey`. |
| `bad-payload` | Missing `payload`, unsupported `schemaVersion`, invalid store key, invalid date, or malformed arrays. |
| `too-large` | Request body exceeded `500,000` characters. |

---

## 3. Store Codes (Must Match B6 Hub Physical Store Codes)

| Code | Store Name | Brand |
| --- | --- | --- |
| `WPR` | Pizza Ranch Wentzville | `ranch` |
| `CPR` | Pizza Ranch Cottleville | `ranch` |
| `WZ` | Ziggi's Wentzville (#168) | `ziggis` |
| `SPZ` | Ziggi's St. Peters (#135 / 661) | `ziggis` |

---

## 4. Payload Schema (`schemaVersion: 1`)

> All numbers below are **synthetic sample values** for documentation only.

```json
{
  "schemaVersion": 1,
  "updatedAt": "2026-12-21T17:30:00Z",
  "timezone": "America/Chicago",
  "stores": {
    "WPR": {
      "code": "WPR",
      "name": "Pizza Ranch Wentzville",
      "shortName": "Wentzville",
      "brand": "ranch",
      "throughDate": "2026-12-20",
      "targets": {
        "spmh": 65,
        "laborPct": 22
      },
      "daily": [
        {
          "date": "2026-12-20",
          "netSales": 6200.00,
          "laborDollars": 1350.00,
          "laborHours": 92.5,
          "otHours": 6.5,
          "tCount": 155,
          "laborPending": false,
          "ly": {
            "date": "2025-12-21",
            "netSales": 5900.00,
            "laborDollars": 1310.00,
            "laborHours": 90.0,
            "tCount": 148
          }
        }
      ],
      "weekly": [
        {
          "weekStart": "2026-12-14",
          "weekEnd": "2026-12-20",
          "daysReported": 7,
          "partial": false,
          "missingDates": [],
          "netSales": 41500.00,
          "laborDollars": 9100.00,
          "laborHours": 610.0,
          "otHours": 32.0,
          "tCount": 1020,
          "ly": {
            "weekStart": "2025-12-15",
            "weekEnd": "2025-12-21",
            "netSales": 39800.00,
            "laborDollars": 8900.00,
            "laborHours": 598.0,
            "tCount": 980
          }
        }
      ],
      "rollingYear": {
        "granularity": "monthly",
        "note": null,
        "yoyStarts": null,
        "series": [
          {
            "period": "2026-11",
            "label": "Nov '26",
            "netSales": 125000,
            "laborDollars": 27500,
            "laborHours": 1850,
            "lyNetSales": 119000
          }
        ]
      },
      "qualtrics": {
        "throughDate": "2026-12-20",
        "nextExpected": "2026-12-28",
        "note": "December is month-to-date through Dec 20.",
        "peerGroupLabel": "23-store peer avg",
        "peerCount": 23,
        "storeAvg": {
          "gli": 80.1,
          "osat": 81.2,
          "value": 76.5,
          "buffet_fully_stocked": 79.0,
          "cleanliness": 84.5,
          "byw": 81.0,
          "welcomed_and_appreciated": 88.0
        },
        "presets": {
          "mtd": {
            "label": "This month (MTD)",
            "start": "2026-12-01",
            "end": "2026-12-20",
            "responses": 40,
            "totalSurveys": 44,
            "peerGroupLabel": "23-store peer avg",
            "peerCount": 23,
            "ranks": {
              "gli": 4,
              "osat": 5
            },
            "peerAvg": {
              "gli": 77.4,
              "osat": 79.6,
              "value": 73.7,
              "buffet_fully_stocked": 77.1,
              "cleanliness": 81.4,
              "byw": 72.6,
              "welcomed_and_appreciated": 85.1
            },
            "metrics": {
              "gli": 84.5,
              "osat": 82.0,
              "value": 79.0,
              "buffet_fully_stocked": 81.5,
              "cleanliness": 87.0,
              "byw": 84.0,
              "welcomed_and_appreciated": 90.5
            }
          }
        },
        "intervals": [
          {
            "start": "2026-12-14",
            "end": "2026-12-20",
            "kind": "weekly",
            "responses": 12,
            "totalSurveys": 13,
            "metrics": {
              "gli": 86.0,
              "osat": 83.5,
              "value": 80.0,
              "buffet_fully_stocked": 82.0,
              "cleanliness": 88.0,
              "byw": 85.0,
              "welcomed_and_appreciated": 91.0
            }
          }
        ]
      }
    }
  }
}
```

### Field Rules & Context Upgrades

- **Last-Year (`ly`) comparisons:** Include `ly` **only** when real prior-year data exists for that day/week/period. Omit `ly` or set `ly: null` (and `lyNetSales: null` in `rollingYear.series`) when no prior-year data exists. The UI hides LY deltas whenever real prior-year data is absent — it never fabricates `0%` or `NaN`.
- **Rolling-Year context (`rollingYear`):**
  - When overlapping `lyNetSales` values exist, the UI computes a headline YoY variance pill (e.g., `+5.4% vs. last year`) across all overlapping periods.
  - When enough periods exist (6+ months for `monthly`, 8+ weeks for `weekly`), the UI computes recent momentum (last 3 months vs. prior 3 months, or last 4 weeks vs. prior 4 weeks: `Improving`, `Softening`, or `Steady`).
  - Optional `note` or `yoyStarts` (e.g., `"Opened Jan 2026 — YoY starts Jan 2027"` for Ziggi's `WZ`) is rendered cleanly when no prior-year overlap exists yet.
- **Target status pills (`targets: { laborPct, spmh }`):**
  - Rendered **only** when the target is a finite number (never fabricated when `null`, such as Ziggi's `laborPct: null`).
  - **Labor %** (lower is better): green if `<= target`, amber if within `+1.5` pts above, red if `> +1.5` pts above.
  - **SPMH** (higher is better): green if `>= target`, amber if within `$3` below, red if `> $3` below.
- **Labor pending (e.g., Ziggi's before Joel's weekly labor PDF arrives):** Set `"laborPending": true` (and `"laborDollars": null`, `"laborHours": null`). The UI displays `Pending` instead of `$0` or `0.0%` and omits target status pills.
- **Qualtrics benchmarks & history (`qualtrics`):**
  - Optional (`null` for Ziggi's stores).
  - Optional benchmark fields may be placed at the top level of `qualtrics` **and/or** per preset/interval (preset values override top-level defaults):
    - `peerGroupLabel`: string label for the peer group (e.g., `"23-store peer avg"` — never label Bruce's 23-store division as "system avg").
    - `peerCount`: integer number of stores in the peer group (e.g., `23`).
    - `ranks`: map of metric key → integer rank (e.g., `{ "gli": 1, "osat": 2 }`) rendered as `#1 of 23` chips.
    - `peerAvg`: map of metric key → numeric % rendered as a vertical tick mark on the progress bar + delta badge (`+4.2 pts vs peer`).
    - `storeAvg`: map of metric key → store's own trailing average % rendered as `vs your avg 80.1% (+1.5 pts)`.
  - Any missing or `null` metric or benchmark is cleanly omitted.

---

## 5. Private `GuestComments` Sheet Tab & Ingest Endpoint

### Sheet Schema (`GuestComments`)

Created idempotently by `setupSheet()` or automatically on the first `ingestGuestComments` call (never wipes existing rows). Exact column order:

| Column | Description |
| --- | --- |
| `commentId` | Unique dedupe key. If omitted on ingest, Apps Script computes `gc_` + first 24 hex chars of SHA-256(`store|source|date|normalizedComment`). |
| `store` | Physical store code: `WPR`, `CPR`, `WZ`, or `SPZ`. |
| `date` | Review/survey date in `YYYY-MM-DD`. |
| `source` | Origin platform: `Qualtrics`, `Google`, `Facebook`, etc. |
| `rating` | Numeric rating (e.g., `5`) or blank. |
| `ratingMax` | Rating scale max (defaults to `5` when `rating` is provided). |
| `comment` | Verbatim guest comment text (emails & phone numbers defensively redacted on ingest). |
| `reviewerName` | Optional reviewer display/first name (emails & phone numbers defensively redacted). |
| `employeeMentioned` | Optional staff name mentioned in the review. |
| `sentiment` | `positive`, `neutral`, or `negative`. Inferred automatically from `rating / ratingMax` if omitted (`>= 4/5` positive, `3/5` neutral, `<= 2/5` negative). |
| `ingestedAt` | ISO-8601 UTC timestamp set by Apps Script. |

### `ingestGuestComments` POST Endpoint

- **URL:** Same Apps Script Web App `/exec` URL.
- **Method:** `POST`
- **Auth:** `ingestKey` checked against `SALES_DASH_INGEST_KEY` with constant-time comparison.
- **Max payload size:** `500,000` characters.

#### Request Envelope

```json
{
  "action": "ingestGuestComments",
  "ingestKey": "<SALES_DASH_INGEST_KEY>",
  "comments": [
    {
      "store": "WPR",
      "date": "2026-12-20",
      "source": "Qualtrics",
      "rating": 5,
      "ratingMax": 5,
      "comment": "Hot pizza, spotless buffet, and friendly staff.",
      "reviewerName": "Alex M.",
      "employeeMentioned": "Jordan"
    }
  ]
}
```

#### Behavior & Response

- Skips entries with blank/whitespace-only `comment` text (`skippedBlank`).
- Rejects invalid `store` codes or malformed `date` strings (`bad-payload`).
- Strips email addresses and phone numbers defensively from `comment`, `reviewerName`, and `employeeMentioned`.
- Deduplicates against all existing `commentId` values in `GuestComments` and within the same batch (`skippedDuplicates`).
- Appends only new rows and returns:

```json
{
  "ok": true,
  "added": 1,
  "skippedDuplicates": 0,
  "skippedBlank": 0,
  "total": 42
}
```

---

## 6. Authenticated Read Endpoint (Used by B6 Hub Home Page)

- **Action:** `getSalesDashboard`
- **Auth:** Standard B6 Hub session `token` (plus `viewAs` support for Admins previewing a GM's view).
- **Access control & strict server-side filtering:**
  - Requires capability `sales` (granted by default to `admin`, `gm` / Senior Management, and `manager`; denied to `trainer` and `team` with `error: "forbidden"`).
  - `admin` receives all 4 stores (`WPR`, `CPR`, `WZ`, `SPZ`) and comments for those stores.
  - `gm` (Senior Management) and `manager` receive **only** the store(s) they are assigned to with `sales` capability. Unauthorized store objects **and** unauthorized store comments are stripped on the server before returning JSON.
- **`comments` field:** Array of up to `200` recent guest comments (newest first, within the last ~90 days) for the user's authorized stores only.

---

## 7. Guest Comments for people without Sales & Labor

- **Action:** `getGuestComments` (lock-free read, allowed in View as).
- **Auth:** Any signed-in user. Scoped on the server to the stores that user can access.
- **Returns:** `{ ok, authorizedStores, comments }` with up to 20 of the newest comments per store. It never returns sales, labor, targets, or survey scores.
- **Home page:** shows the latest 20 comments across the selected stores, newest first.
