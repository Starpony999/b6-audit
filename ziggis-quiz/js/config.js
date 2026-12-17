// Ziggi's Drink Quiz settings. This file is public on the website – no secrets here.
//
// API_URL: the Apps Script web app /exec address for the quiz's own Google Sheet.
//   Blank = DEMO MODE: everything is saved in this browser only (localStorage keys "zq.*").
//   Paste the /exec URL here to switch every tablet/phone to the shared Sheet.
export const API_URL = "";

// Demo-mode dashboard PINs (used ONLY when API_URL is blank). In live mode the PINs
// live in the Sheet's Settings tab and are checked by Apps Script, not here.
export const DEMO_PINS = { owner: "2026", WZ: "1111", SPZ: "2222" };

// Extra question packs loaded on top of data/questions.json (e.g. seasonal LTO packs).
// "data/seasonal-holiday-2026.json" holds the Opus Unwrapped Joy cards – add it here once
// its end_date is confirmed, or import it from the dashboard.
export const EXTRA_PACKS = [];

export const QUESTIONS_PER_QUIZ = 10;
