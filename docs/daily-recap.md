# Ziggi's Daily Recap

Managers, Senior Management, and Admins at WZ and SPZ open **Daily Recap** from the main menu. It shows one day's numbers from the store's Daily Recap sheet, offers two or three optional questions, and saves the manager's answers back to that sheet.

## Setup

Add these Apps Script properties. Never put the sheet IDs in this repository.

| Property | Value |
| --- | --- |
| `ZIGGIS_RECAP_SHEET_WZ` | Wentzville Daily Recap spreadsheet ID |
| `ZIGGIS_RECAP_SHEET_SPZ` | St. Peters Daily Recap spreadsheet ID |

Share both spreadsheets with the account that runs the Apps Script as an Editor.

## Sheet layout

- One tab per week, named for its Sunday, such as `3/29/26`.
- Days run Sunday to Saturday in columns `C, F, I, L, O, R, U`, with labels one column to the left.
- Rows 4–15 hold SPMH, drive-thru timers, Total Deposit Amount, and Net Sales.
- Row 16 is never changed.
- Row 17, `Manager Notes (Wins & Opportunities)`, receives the manager's notes.
- Row 18, `Deposit / Sales Variance & Explanation`, receives the variance answer.
- Weeks without those two labels can be viewed but not edited.

## Variance checks

- **Deposit:** Total Deposit Amount is treated as the Revel Cash Total. The bank or counted deposit comes from an optional row below row 18 labeled `Bank / Counted Deposit`, from that year's `YYYY Recon` tab, or from the amount the manager types in.
- **Sales:** Net Sales is compared with an optional `Reported Net Sales` row below row 18, or with the same day on the Sales & Labor dashboard.
- Figures match within $0.01. A figure rounded to a whole dollar also matches the cents figure it came from.

## Access

A person needs Manager or higher at that Ziggi's store and the Sales & Labor permission there. Admins see both stores.
