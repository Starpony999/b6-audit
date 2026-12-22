// B6 Bill Approval & Reimbursement settings. This file is public on the website – no secrets here.
//
// SCRIPT_URL: the Apps Script web app /exec address for the bills' own private Google Sheet.
//   Blank = DEMO MODE: everything is saved in this browser only (localStorage keys "bills.*").
//   Paste the deployed Bills /exec URL here to enable LIVE MODE with Main B6 Hub sign-in.
export const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbw0TOBM-N8DQTNOcb5qy9kVzSmlU0g8FiCZt-HCY_KTPxeWeXpgDSdSzxXIMA1v1ejQ/exec";
export const API_URL = SCRIPT_URL;

// Main B6 Hub sign-in settings (same origin as app.b6management.com).
export const HUB_LOGIN_URL = "https://app.b6management.com/#/login";
export const HUB_HOME_URL = "https://app.b6management.com/";
export const HUB_TOKEN_KEY = "b6audit.token";
