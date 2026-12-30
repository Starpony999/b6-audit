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
- Row 18, `Deposit / Sales Variance & Explanation`, receives the variance answer. A counted deposit typed in the app is saved as the first line of this cell, for example Bank / Counted Deposit: $200.00. On a day with numbers, the app does not save notes until a deposit has been entered or is already on the sheet.
- Weeks without those two labels can be viewed but not edited.

## Variance checks

- **Deposit:** Total Deposit Amount is treated as the Revel Cash Total. The bank or counted deposit comes from an optional row below row 18 labeled `Bank / Counted Deposit`, from that year's `YYYY Recon` tab, or from the amount the manager types in.
- **Sales:** Net Sales is compared with an optional `Reported Net Sales` row below row 18, or with the same day on the Sales & Labor dashboard.
- Figures match within $0.01. A figure rounded to a whole dollar also matches the cents figure it came from.

## Access

A person needs Manager or higher at that Ziggi's store and the Sales & Labor permission there. Admins see both stores.

## Opening on sign-in

After a store closes, the next time its GM or AM (Manager) signs in or opens the app on Home, Daily Recap opens on the oldest day from the last 7 days that still needs a recap. A day counts as needing a recap the same way the menu dot does: it has numbers, and the counted deposit or the Wins & Opportunities notes are missing, or a deposit or sales mismatch still needs an answer. Once anyone saves it, it stops opening for the other managers.

Leaving that recap before it is done asks "Do this recap later?" with "Finish now" and "Yes, I'll do it later". After "Yes, I'll do it later", it does not ask again until the next sign-in or app open.

This does not happen for Admins, for people below Manager, while viewing as someone else, or when the app opens on a specific page link.

### Closing times

Admins open **Settings** and use **Daily Recap closing times** to view and save each Ziggi's store's closing time (Central Time). Saving is admin-only on the backend.

Defaults are WZ 9:00 PM and SPZ 6:00 PM. Saved times are stored in the Apps Script properties ZIGGIS_RECAP_CLOSE_WZ and ZIGGIS_RECAP_CLOSE_SPZ. A missing or invalid value uses that store's default.

To add another store, such as the food truck, add its code to ZIGGIS_STORES and RECAP_DEFAULT_CLOSING_ in apps-script/Code.gs, and to the Daily Recap and store lists in the app. The admin card lists every store in ZIGGIS_STORES.
