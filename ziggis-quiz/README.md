# Ziggi's Daily Drink Recipe Quiz

**Drink Quiz now lives in the main app at `#/ziggis-quiz`.** `index.html` here only forwards old bookmarks to it.
The app uses `data/questions.json` (the only question bank) plus `js/quiz-engine.js`, `js/weighting.js`,
`js/dashboard.js`, and `js/util.js` from this folder. The screens are in `js/ziggis-quiz-app.js` at the site root, and
scores are saved in the QuizAttempts tab by the main `apps-script/Code.gs`.

The rest of this page describes the old standalone quiz. Its page code, PIN dashboard, and Apps Script are not used anymore.

Lives at **app.b6management.com/ziggis-quiz/**. Self-contained: nothing here touches the B6 audit app's
root files, storage keys (this uses "zq.*" only), or Apps Script project.

## What baristas do (≈2 minutes at clock-in)
1. Pick store (WZ / SPZ) → tap name (search box at top).
2. 10 questions picked by the weighting engine. A wrong answer immediately shows the right answer and the Study Guide rule.
3. After the 10, a quick redo of **only the missed ones**, repeating only what's still missed, until 100%.
4. Result screen: first-try score (e.g. 8/10), mastered 10/10, time, and a recap of the recipes they missed.

## Weighting (js/weighting.js)
weight = sales × seasonal × personal-miss × GM-boost
- **sales**: sales_weight from Revel 90-day volume (0.6–3.0; simple/custom builds down-weighted; store-wide rules 1.5).
- **seasonal**: start_date / end_date / pre_launch_days (default 7) / seasonal_boost (default 2.5). Ramps up during the
  pre-launch window, full boost while live, **excluded automatically the day after end_date**.
- **personal misses**: boosted up to ~13× for a fresh miss, fading over 30 days, cleared after 2 first-try correct answers.
- **GM boost**: store-specific (WZ / SPZ / BOTH), per drink or per question, 2×/3×/5×, optional expiry (inclusive), one-click Clear.
- Variety: max 3 per category, 2 per drink; yesterday's questions skipped when enough others exist; same quiz for the same person+day (seeded).

## Dashboard (Manager dashboard link, or /ziggis-quiz/#dashboard)
PIN → Daily completion · Most missed + spot-check list (7/30 days) · GM boosts · Question bank (edit, add, CSV/JSON import with preview + validation, export) · Roster.

## Modes
- **Demo mode** (js/config.js API_URL blank): saves only in that browser. Demo PINs: owner 2026, WZ 1111, SPZ 2222.
- **Live mode**: deploy apps-script/Code.gs (see the header comment in that file), set PINs in the Settings tab, paste the /exec URL into API_URL.
  If the Sheet's Questions tab is empty the app keeps using data/questions.json until you bulk-import it from the dashboard.

## Data
- data/questions.json – core bank from the Drink Training Study Guide (Drive, 2026-09-22) + "11. Study Materials – Drink Descriptions".
  Regenerate with tools/build-questions.mjs (in the build folder; not deployed).
- data/seasonal-holiday-2026.json – Unwrapped Joy LTO questions from the Opus holiday recipe cards (start 2026-11-03, end_date not set yet). Off by default; add to EXTRA_PACKS in config.js or import it.
- data/roster.json – names + store from the When I Work export (2026-12-17). No emails.

## CSV import columns
id, opus_id, drink, category, menu_type, sales_weight, start_date, end_date, pre_launch_days, seasonal_boost, source, source_ref,
prompt, choice_a, choice_b, choice_c, choice_d, answer (A–D, 1–4 or exact text), explanation, active.
Matching id → opus_id → same drink + question text updates instead of duplicating.
