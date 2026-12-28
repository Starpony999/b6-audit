# Store Snapshot

Senior Management and Admins open **Store Snapshot** from the main menu (`#/snapshots`). **Submit Snapshot** is the weekly Store Management Snapshot form. **Admin Results** shows the week's scores, reflections, and requested topics.

## Setup

Add these Apps Script properties. Never put the sheet IDs in this repository.

| Property | Value |
| --- | --- |
| `SNAPSHOT_SHEET_PR` | Pizza Ranch Store Management Snapshot responses spreadsheet ID |
| `SNAPSHOT_SHEET_Z` | Ziggi's Store Management Snapshot responses spreadsheet ID |

Share both spreadsheets with the account that runs the Apps Script as an Editor.

## Sheet layout

Submissions are appended to each spreadsheet's `Form Responses 1` tab in the Google Form's column order. If the headings are not in that order, the app refuses to write.

- **Pizza Ranch (19 columns):** Timestamp, My Name, Week Ending, Sales, Labor, Communication, Guest Satisfaction, Training (Multiplication), Task Management, Financial Management, Store Administration, Cleanliness, Morale, Exceeded, Commitment, Store Meeting Topics, Combined Meeting Topics, Email Address (left blank), Underperformed.
- **Ziggi's (18 columns):** Timestamp, My Name, Week Ending, Sales, Labor, Communication, Speed, Marketing, Guest Satisfaction, Training (Multiplication), Task Management, Store Administration, Cleanliness, Morale, Exceeded, Underperformed, Commitment, Discussion Topics.

The response tab has no store column. The app reads the Store / GM table on `This Week's Results` to tie names to stores. When the signed-in person is that GM, their row uses the same spelling so the spreadsheet's own overview keeps finding it. Each app submission also carries a note on its Timestamp cell naming the store.

## Weeks and deadlines

- Pizza Ranch weeks end on Sunday and are due Tuesday night.
- Ziggi's weeks end on Saturday and are due Monday night.
- Admin Results pairs each Ziggi's Saturday with the Pizza Ranch Sunday after it.
- A second submission for the same store and week needs confirmation. Results show the first one, as the spreadsheet does.

## Access

Senior Management can submit for and review the stores where they have that level. Admins see all four stores. Anyone else given the **Store Snapshot** permission can submit for their own stores.
