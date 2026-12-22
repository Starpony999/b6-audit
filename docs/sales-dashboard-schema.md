# B6 Sales & Labor Dashboard — Backend & Ingest Spec (`schemaVersion: 1`)

Private data contract between **General Hammond's daily ~11:15 AM CT refresh routine** and the **B6 Management Hub** (`app.b6management.com`).

> **Security & Privacy Rule:** `Starpony999/b6-audit` is a **public** repository. Real sales, labor dollars, hours, T-Counts, and Qualtrics scores are **never** stored in the repo. All data is stored in a private Google Drive JSON file owned by the Apps Script account (referenced by Script Property `SALES_DASH_FILE_ID`) and served only behind authenticated B6 Hub login with strict server-side store scoping.

---

## 1. Apps Script Setup (One-Time)

In the B6 Hub Apps Script project (**Extensions → Apps Script → Project Settings → Script properties**):

1. **`SALES_DASH_INGEST_KEY`** *(required)* — a long random secret (e.g., 32+ hex/base64 characters) shared only with General Hammond's refresh routine. Never commit this key to GitHub.
2. **`SALES_DASH_FILE_ID`** *(optional — auto-created on first ingest)* — Google Drive file ID of the private JSON snapshot file (`b6-sales-dashboard-data.json`). On the first successful `ingestSalesDashboard` call, if `SALES_DASH_FILE_ID` is blank, Apps Script creates a private Drive file (not shared with anyone) and saves its ID into `SALES_DASH_FILE_ID` automatically.

A lightweight `SalesDashMeta` tab is also maintained in the B6 Hub Google Sheet showing `updatedAt`, `ingestedAt`, `stores`, `throughDatesJson`, and `fileId` for quick admin visibility.

---

## 2. Ingest Endpoint (Daily Refresh Push)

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
| `bad-payload` | Missing `payload`, unsupported `schemaVersion`, invalid store key, or malformed arrays. |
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
        "spmh": 85,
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
        "presets": {
          "mtd": {
            "label": "This month (MTD)",
            "start": "2026-12-01",
            "end": "2026-12-20",
            "responses": 40,
            "totalSurveys": 44,
            "metrics": {
              "gli": 84.5,
              "osat": 82.0,
              "value": 79.0,
              "buffet_fully_stocked": 81.5,
              "cleanliness": 87.0,
              "byw": 84.0,
              "welcomed_and_appreciated": 90.5
            }
          },
          "lastWeek": {
            "label": "Latest week",
            "start": "2026-12-14",
            "end": "2026-12-20",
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
          },
          "lastMonth": {
            "label": "Last month",
            "start": "2026-11-01",
            "end": "2026-11-30",
            "responses": 68,
            "totalSurveys": 72,
            "metrics": {
              "gli": 83.0,
              "osat": 81.0,
              "value": 78.0,
              "buffet_fully_stocked": 80.0,
              "cleanliness": 86.0,
              "byw": 83.0,
              "welcomed_and_appreciated": 89.0
            }
          },
          "last3Months": {
            "label": "Last 3 months",
            "start": "2026-09-01",
            "end": "2026-11-30",
            "responses": 195,
            "totalSurveys": 210,
            "metrics": {
              "gli": 82.5,
              "osat": 80.5,
              "value": 77.5,
              "buffet_fully_stocked": 79.5,
              "cleanliness": 85.5,
              "byw": 82.5,
              "welcomed_and_appreciated": 88.5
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

### Field Rules & Edge Cases

- **Last-Year (`ly`) comparisons:** Include `ly` **only** when real prior-year data exists for that day/week/period. Omit `ly` or set `ly: null` (and `lyNetSales: null` in `rollingYear.series`) when no prior-year data exists. The UI hides LY deltas whenever real prior-year data is absent — it never fabricates `0%`.
- **Labor pending (e.g., Ziggi's before Joel's weekly labor PDF arrives):** Set `"laborPending": true` (and `"laborDollars": null`, `"laborHours": null`). The UI displays `Pending` instead of `$0` or `0.0%`.
- **Derived metrics:** The UI computes `Labor % = (laborDollars / netSales) * 100`, `SPMH = netSales / laborHours`, and `Avg Ticket = netSales / tCount`, guarding against zero/null denominators (showing `—` rather than `NaN` or `Infinity`).
- **Rolling-year granularity:**
  - Pizza Ranch (`WPR`, `CPR`): `"granularity": "monthly"` (12 monthly FMR totals, corresponding to the `H` series).
  - Ziggi's (`WZ`, `SPZ`): `"granularity": "weekly"` (up to 52 weekly totals, corresponding to the `ZW` series).
- **Qualtrics guest sentiment:** Optional (`null` for Ziggi's stores). Standard metric keys supported by the UI: `gli`, `osat`, `value`, `buffet_fully_stocked`, `cleanliness`, `byw`, `welcomed_and_appreciated`. Additional keys are also displayed automatically if provided.

---

## 5. Authenticated Read Endpoint (Used by B6 Hub Home Page)

- **Action:** `getSalesDashboard`
- **Auth:** Standard B6 Hub session `token` (plus `viewAs` support for Admins previewing a GM's view).
- **Access control & strict server-side filtering:**
  - Requires capability `sales` (granted by default to `admin` and `gm` / Senior Management; denied to `manager`, `trainer`, and `team` with `error: "forbidden"`).
  - `admin` receives all 4 stores (`WPR`, `CPR`, `WZ`, `SPZ`).
  - `gm` (Senior Management) receives **only** the store(s) they are assigned to with `sales` capability. Unauthorized store objects are stripped on the server before returning JSON.
