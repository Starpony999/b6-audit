import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHarness } from "./gas-harness.js";
import { installDom } from "./dom-harness.js";
import { hashForRoute, routeFromHash, forcedSessionRoute } from "../js/routes.js";
import { USEFUL_LINKS, homeQuickLinks, renderUsefulLinks } from "../js/links.js";
import {
  TUESDAY_QUESTIONS,
  TUESDAY_STORES,
  canUseTeamMemberTuesday,
  showTeamMemberTuesdayMenu,
  defaultTuesdayStore,
  tuesdayStoreChoice,
  renderTeamMemberTuesday,
  validateTuesdayAnswers,
} from "../js/team-member-tuesday.js";

const BOOK = "tuesday-responses-test-id";
const NOTIFY = "notify@example.com";
const HEADERS = [
  "Timestamp",
  "Email Address",
  "Please fill out the Talent Release form hanging up outside the office (if you are under 18, please have your parent sign it as well), take a photo of it to upload here, then bring it in to a manager.",
  "What is your full name?",
  "What Pizza Ranch do you work at?",
  "When did you start working for PR?  If you don't know the exact date, just put the first of the month.",
  "What do you want do in the future (Like careers goals or fun things like jumping out of a plane)",
  "Why do you like working at PR?",
  "What is your favorite pizza?",
];

function read(rel) {
  return fs.readFileSync(new URL("../" + rel, import.meta.url), "utf8");
}

function setup(options) {
  const opts = options || {};
  const h = createHarness();
  const boot = h.call({
    action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse",
    passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only", store: "ALL",
  });
  assert.equal(boot.ok, true, boot.message);
  const login = (email) => {
    const s = h.call({ action: "login", email, password: "shared-secret" });
    assert.equal(s.ok, true, s.message);
    return s.token;
  };
  const admin = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" }).token;
  const person = (name, storeRoles) => {
    const email = name.toLowerCase().split(" ").join(".") + "@example.com";
    const made = h.call({ action: "addUser", token: admin, name, email, storeRoles, password: "shared-secret", mustChangePassword: false });
    assert.equal(made.ok, true, made.message);
    return login(email);
  };
  const tokens = {
    admin,
    wentz: person("Wentz Team", { WPR: "team" }),
    cottle: person("Cottle Manager", { CPR: "manager" }),
    zig: person("Zig Team", { WZ: "team" }),
    zigGm: person("Zig Senior", { SPZ: "gm" }),
    both: person("Both Stores", { WPR: "team", CPR: "team" }),
  };
  let tabs = null;
  if (opts.sheet !== false) {
    tabs = h.addExternalBook(BOOK, { "Team Member Version": [HEADERS, ["12/8/2026 11:30:46", "old@example.com", "", "Old Person", "Wentzville", "4/8/2026", "x", "y", "z"]] });
    h.props.TUESDAY_RESPONSES_SHEET_ID = BOOK;
  }
  if (opts.notify !== false) h.props.TUESDAY_NOTIFY_EMAIL = NOTIFY;
  h.emails.length = 0;
  return { h, tokens, tabs };
}

const GOOD = {
  email: "wentz@example.com",
  fullName: "Wentz Team",
  store: "Wentzville",
  startMonth: 6,
  startDay: 10,
  startYear: 2024,
  likes: "I like the people and the atmosphere.",
  future: "Go to college for nursing.",
  favoritePizza: "Buffalo Chicken",
};

test("Team Member Tuesday has its own signed-in address", () => {
  assert.equal(routeFromHash("#/team-member-tuesday").name, "team-member-tuesday");
  assert.equal(hashForRoute({ name: "team-member-tuesday" }), "#/team-member-tuesday");
  assert.deepEqual(forcedSessionRoute(null, { name: "team-member-tuesday" }), { name: "login", remember: true });
  const html = read("index.html");
  assert.match(html, /id="view-team-member-tuesday"/);
  assert.match(html, /id="teamMemberTuesdayRoot"/);
  assert.match(html, /css\/team-member-tuesday\.css/);
  assert.match(read("js/app.js"), /renderTeamMemberTuesday\(root/);
});

test("Links and the main menu open the in-app Team Member Tuesday form for Pizza Ranch and admins", () => {
  const item = USEFUL_LINKS.find((link) => link.label === "Team Member Tuesday Form");
  assert.equal(item.href, "#/team-member-tuesday");
  assert.equal(item.stores, "RANCH");
  // It lives in the top main menu now, not in the bottom Apps section.
  assert.equal(item.homeQuickLink, undefined);
  assert.equal(read("js/links.js").includes("docs.google.com/forms"), false);
  const ranch = { role: "team", store: "WPR", storeRoles: { WPR: "team" } };
  assert.equal(homeQuickLinks(ranch, [{ code: "WPR" }]).some((link) => link.label === "Team Member Tuesday Form"), false);
  const html = read("index.html");
  const nav = html.slice(html.indexOf('<nav id="siteNav"'), html.indexOf("</nav>", html.indexOf('<nav id="siteNav"')));
  assert.match(nav, /<a href="#\/team-member-tuesday" data-nav="team-member-tuesday" hidden>Team Member Tuesday<\/a>/);
  assert.match(read("js/app.js"), /tuesdayLink\.hidden = !state\.user \|\| !showTeamMemberTuesdayMenu\(state\.user, viewingStores\(\)\)/);
  assert.match(read("js/header-chrome.js"), /"team-member-tuesday":/);
});

test("the native form asks the same questions, in the same order, as the Google Form", () => {
  assert.deepEqual(TUESDAY_QUESTIONS.map((q) => q.label), [
    "Email",
    "What is your full name?",
    "What Pizza Ranch do you work at?",
    "When did you start working for PR? If you don't know the exact date, just put the first of the month.",
    "Why do you like working at PR?",
    "What do you want do in the future (Like careers goals or fun things like jumping out of a plane)",
    "What is your favorite pizza?",
  ]);
  assert.ok(TUESDAY_QUESTIONS.every((q) => q.required));
  assert.deepEqual(TUESDAY_STORES, ["Wentzville", "Cottleville", "Both"]);
  assert.equal(TUESDAY_QUESTIONS.some((q) => q.type === "file"), false);
});

test("Pizza Ranch users and admins can use it; Ziggi's-only people, including Ziggi's Senior Management, cannot", () => {
  assert.equal(canUseTeamMemberTuesday({ role: "team", storeRoles: { WPR: "team" } }), true);
  assert.equal(canUseTeamMemberTuesday({ role: "manager", storeRoles: { CPR: "manager" } }), true);
  assert.equal(canUseTeamMemberTuesday({ role: "team", storeRoles: { WZ: "team", CPR: "team" } }), true);
  assert.equal(canUseTeamMemberTuesday({ role: "admin", admin: true }), true);
  assert.equal(canUseTeamMemberTuesday({ role: "gm", storeRoles: { WZ: "gm" } }), false);
  assert.equal(canUseTeamMemberTuesday({ role: "gm", storeRoles: { WZ: "gm", SPZ: "gm" } }), false);
  assert.equal(canUseTeamMemberTuesday({ role: "gm", store: "ZIGGIS" }), false);
  assert.equal(canUseTeamMemberTuesday({ role: "gm", storeRoles: { WPR: "gm" } }), true);
  assert.equal(canUseTeamMemberTuesday({ role: "gm", storeRoles: { WPR: "gm", WZ: "gm" } }), true);
  // The company filter on screen does not take access away from a Pizza Ranch person.
  assert.equal(canUseTeamMemberTuesday({ role: "team", storeRoles: { WPR: "team", WZ: "team" } }, [{ code: "WZ" }]), true);
  assert.equal(canUseTeamMemberTuesday({ role: "team", storeRoles: { WZ: "team" } }), false);
  assert.equal(canUseTeamMemberTuesday({ role: "manager", storeRoles: { SPZ: "manager" } }), false);
  assert.equal(canUseTeamMemberTuesday(null), false);
  assert.equal(defaultTuesdayStore({ role: "team", storeRoles: { WPR: "team" } }), "Wentzville");
  assert.equal(defaultTuesdayStore({ role: "team", storeRoles: { CPR: "team" } }), "Cottleville");
  assert.equal(defaultTuesdayStore({ role: "team", storeRoles: { WPR: "team", CPR: "team" } }), "Both");
  assert.equal(defaultTuesdayStore({ role: "team", storeRoles: { WZ: "team" } }), "");
});

test("every question is required and the start date must be a real date", () => {
  assert.deepEqual(validateTuesdayAnswers(GOOD), {});
  const empty = validateTuesdayAnswers({});
  assert.deepEqual(Object.keys(empty).sort(), ["email", "favoritePizza", "fullName", "future", "likes", "startDate", "store"]);
  assert.ok(validateTuesdayAnswers({ ...GOOD, email: "not-an-email" }).email);
  assert.ok(validateTuesdayAnswers({ ...GOOD, store: "St. Peters" }).store);
  assert.ok(validateTuesdayAnswers({ ...GOOD, startMonth: 2, startDay: 30 }).startDate);
  assert.ok(validateTuesdayAnswers({ ...GOOD, startMonth: 13 }).startDate);
  assert.ok(validateTuesdayAnswers({ ...GOOD, startYear: 24 }).startDate);
  assert.deepEqual(validateTuesdayAnswers({ ...GOOD, startMonth: 2, startDay: 29, startYear: 2024 }), {});
});

test("the form pre-fills name, email, and store, and shows each required question", () => {
  installDom();
  const root = document.createElement("div");
  document.body.appendChild(root);
  renderTeamMemberTuesday(root, {
    user: { name: "Wentz Team", email: "wentz@example.com", role: "team", storeRoles: { WPR: "team" } },
    stores: [{ code: "WPR" }],
    api() { return Promise.resolve({ ok: true }); },
  });
  assert.equal(root.querySelector("#tmt-email").value, "wentz@example.com");
  assert.equal(root.querySelector("#tmt-fullName").value, "Wentz Team");
  const checked = root.querySelectorAll("input").filter((input) => input.name === "tmt-store" && input.checked);
  assert.equal(checked.length, 1);
  assert.equal(checked[0].value, "Wentzville");
  assert.equal(root.querySelectorAll("input").filter((input) => input.name === "tmt-store").length, 3);
  assert.equal(root.querySelectorAll(".tmt-required").length, 7);
  assert.match(root.querySelector(".tmt-title").textContent, /Team Member Tuesday - Team Version/);
  assert.equal(root.querySelectorAll("input[type='file']").length, 0);
  assert.equal(root.querySelector("#tmtSubmit").textContent, "Submit");
});

test("Ziggi's-only team members see a no-access note instead of the form", () => {
  installDom();
  const root = document.createElement("div");
  document.body.appendChild(root);
  renderTeamMemberTuesday(root, {
    user: { name: "Zig Team", email: "zig@example.com", role: "team", storeRoles: { WZ: "team" } },
    stores: [{ code: "WZ" }],
    api() { return Promise.resolve({ ok: true }); },
  });
  assert.ok(root.querySelector("#tmtNoAccess"));
  assert.equal(root.querySelector("#tmtForm"), null);
});

test("submitting adds one row to the same response sheet columns and emails the notification address", () => {
  const { h, tokens, tabs } = setup();
  const result = h.call({ action: "submitTeamMemberTuesday", token: tokens.wentz, ...GOOD });
  assert.equal(result.ok, true, result.message);
  assert.equal(result.notified, true);
  const rows = tabs["Team Member Version"]._rows;
  assert.equal(rows.length, 3);
  const row = rows[2];
  assert.match(String(row[0]), /^\d{1,2}\/\d{1,2}\/\d{4} \d{2}:\d{2}:\d{2}$/);
  assert.equal(row[1], "wentz.team@example.com");
  assert.equal(row[2], "");
  assert.equal(row[3], "Wentz Team");
  assert.equal(row[4], "Wentzville");
  assert.equal(row[5], "6/10/2024");
  assert.equal(row[6], "Go to college for nursing.");
  assert.equal(row[7], "I like the people and the atmosphere.");
  assert.equal(row[8], "Buffalo Chicken");
  assert.equal(rows[1][3], "Old Person");
  assert.equal(h.emails.length, 1);
  assert.equal(h.emails[0].to, NOTIFY);
  assert.match(h.emails[0].subject, /Wentz Team/);
  assert.match(h.emails[0].body, /Buffalo Chicken/);
});

test("answers that start like a formula are saved as plain text", () => {
  const { h, tokens, tabs } = setup();
  const result = h.call({ action: "submitTeamMemberTuesday", token: tokens.cottle, ...GOOD, favoritePizza: "=SUM(A1)" });
  assert.equal(result.ok, true, result.message);
  assert.equal(tabs["Team Member Version"]._rows[2][8], "'=SUM(A1)");
  assert.equal(tabs["Team Member Version"]._rows[2][4], "Cottleville");
});

test("the backend rejects missing answers, bad stores, and bad dates without writing a row", () => {
  const { h, tokens, tabs } = setup();
  // Email and name come from the account, so blank client values are ignored.
  for (const bad of [
    { store: "" },
    { store: "St. Peters" },
    { likes: "" },
    { future: "" },
    { favoritePizza: "" },
    { startDay: "" },
    { startMonth: 2, startDay: 30 },
  ]) {
    // The admin can choose a store, so a missing or wrong store is checked on that account.
    const who = Object.prototype.hasOwnProperty.call(bad, "store") ? tokens.admin : tokens.wentz;
    const result = h.call({ action: "submitTeamMemberTuesday", token: who, ...GOOD, ...bad });
    assert.equal(result.ok, false, JSON.stringify(bad));
    assert.equal(result.error, "bad-request", JSON.stringify(bad));
  }
  assert.equal(tabs["Team Member Version"]._rows.length, 2);
  assert.equal(h.emails.length, 0);
});

test("Ziggi's-only people, including Ziggi's Senior Management, are refused by the backend; admins and Pizza Ranch people are allowed", () => {
  const { h, tokens, tabs } = setup();
  const zig = h.call({ action: "submitTeamMemberTuesday", token: tokens.zig, ...GOOD });
  assert.equal(zig.ok, false);
  assert.equal(zig.error, "forbidden");
  assert.equal(tabs["Team Member Version"]._rows.length, 2);
  const signedOut = h.call({ action: "submitTeamMemberTuesday", ...GOOD });
  assert.equal(signedOut.ok, false);
  assert.equal(signedOut.error, "unauthorized");
  const zigGm = h.call({ action: "submitTeamMemberTuesday", token: tokens.zigGm, ...GOOD });
  assert.equal(zigGm.ok, false);
  assert.equal(zigGm.error, "forbidden");
  assert.equal(tabs["Team Member Version"]._rows.length, 2);
  for (const who of ["admin", "cottle", "both"]) {
    const ok = h.call({ action: "submitTeamMemberTuesday", token: tokens[who], ...GOOD });
    assert.equal(ok.ok, true, who + ": " + ok.message);
  }
  assert.equal(tabs["Team Member Version"]._rows.length, 5);
});

test("a missing sheet setting or missing access fails clearly and sends no notification", () => {
  const none = setup({ sheet: false });
  const missing = none.h.call({ action: "submitTeamMemberTuesday", token: none.tokens.wentz, ...GOOD });
  assert.equal(missing.ok, false);
  assert.equal(missing.error, "tuesday-not-configured");
  assert.equal(none.h.emails.length, 0);

  const { h, tokens } = setup();
  h.props.TUESDAY_RESPONSES_SHEET_ID = "not-shared-with-app";
  const denied = h.call({ action: "submitTeamMemberTuesday", token: tokens.wentz, ...GOOD });
  assert.equal(denied.ok, false);
  assert.equal(denied.error, "tuesday-sheet-access");
  assert.match(denied.message, /Editor/);
  assert.equal(h.emails.length, 0);
});

test("the response is still saved when the notification address is not set or mail fails", () => {
  const noNotify = setup({ notify: false });
  const saved = noNotify.h.call({ action: "submitTeamMemberTuesday", token: noNotify.tokens.wentz, ...GOOD });
  assert.equal(saved.ok, true, saved.message);
  assert.equal(saved.notified, false);
  assert.equal(saved.notifyStatus, "not-configured");
  assert.equal(noNotify.tabs["Team Member Version"]._rows.length, 3);
  assert.equal(noNotify.h.emails.length, 0);

  const failing = setup();
  failing.h.failMail("quota");
  const still = failing.h.call({ action: "submitTeamMemberTuesday", token: failing.tokens.wentz, ...GOOD });
  assert.equal(still.ok, true, still.message);
  assert.equal(still.notifyStatus, "send-failed");
  assert.equal(failing.tabs["Team Member Version"]._rows.length, 3);
});

test("no private sheet id or notification email is written in the public code", () => {
  const code = read("apps-script/Code.gs");
  assert.match(code, /TUESDAY_RESPONSES_SHEET_ID/);
  assert.match(code, /TUESDAY_NOTIFY_EMAIL/);
  // The response sheet id is only ever read from Script Properties.
  const tuesdayCode = code.slice(code.indexOf("// --- Team Member Tuesday"));
  assert.ok(tuesdayCode.includes("SpreadsheetApp.openById(id)"));
  assert.equal(/openById\(['"]/.test(tuesdayCode), false);
  const tuesday = code.slice(code.indexOf("// --- Team Member Tuesday"));
  assert.doesNotMatch(tuesday, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/);
});

test("email and full name are saved from the signed-in account, ignoring what the phone sends", () => {
  const { h, tokens, tabs } = setup();
  const result = h.call({
    action: "submitTeamMemberTuesday", token: tokens.wentz, ...GOOD,
    email: "someone.else@example.com", fullName: "Someone Else",
  });
  assert.equal(result.ok, true, result.message);
  const row = tabs["Team Member Version"]._rows[2];
  assert.equal(row[1], "wentz.team@example.com");
  assert.equal(row[3], "Wentz Team");
  assert.equal(h.emails[0].body.includes("someone.else@example.com"), false);
  const blank = h.call({ action: "submitTeamMemberTuesday", token: tokens.cottle, ...GOOD, email: "", fullName: "" });
  assert.equal(blank.ok, true, blank.message);
  assert.equal(tabs["Team Member Version"]._rows[3][1], "cottle.manager@example.com");
});

test("an assigned Pizza Ranch store is enforced even if the phone sends another store", () => {
  const { h, tokens, tabs } = setup();
  assert.equal(h.call({ action: "submitTeamMemberTuesday", token: tokens.wentz, ...GOOD, store: "Cottleville" }).ok, true);
  assert.equal(h.call({ action: "submitTeamMemberTuesday", token: tokens.both, ...GOOD, store: "Wentzville" }).ok, true);
  const rows = tabs["Team Member Version"]._rows;
  assert.equal(rows[2][4], "Wentzville");
  assert.equal(rows[3][4], "Both");
  // An admin with every store can choose.
  assert.equal(h.call({ action: "submitTeamMemberTuesday", token: tokens.admin, ...GOOD, store: "Cottleville" }).ok, true);
  assert.equal(tabs["Team Member Version"]._rows[4][4], "Cottleville");
  const missing = h.call({ action: "submitTeamMemberTuesday", token: tokens.admin, ...GOOD, store: "" });
  assert.equal(missing.ok, false);
  assert.equal(missing.error, "bad-request");
});

test("store choice locks to the assigned Pizza Ranch stores, except unrestricted admins and Senior Management", () => {
  assert.deepEqual(tuesdayStoreChoice({ role: "team", storeRoles: { WPR: "team" } }), { value: "Wentzville", locked: true });
  assert.deepEqual(tuesdayStoreChoice({ role: "manager", storeRoles: { CPR: "manager" } }), { value: "Cottleville", locked: true });
  assert.deepEqual(tuesdayStoreChoice({ role: "team", storeRoles: { WPR: "team", CPR: "team" } }), { value: "Both", locked: true });
  assert.deepEqual(tuesdayStoreChoice({ role: "manager", storeRoles: { WPR: "manager", WZ: "team" } }), { value: "Wentzville", locked: true });
  assert.deepEqual(tuesdayStoreChoice({ role: "team", store: "CPR" }), { value: "Cottleville", locked: true });
  assert.deepEqual(tuesdayStoreChoice({ role: "admin", admin: true, store: "ALL" }), { value: "", locked: false });
  assert.deepEqual(tuesdayStoreChoice({ role: "gm", store: "ALL" }), { value: "", locked: false });
  assert.deepEqual(tuesdayStoreChoice({ role: "gm", storeRoles: { WPR: "gm", CPR: "gm", WZ: "gm", SPZ: "gm" } }), { value: "", locked: false });
  assert.deepEqual(tuesdayStoreChoice({ role: "gm", storeRoles: { WZ: "gm" } }), { value: "", locked: false });
  assert.deepEqual(tuesdayStoreChoice({ role: "gm", storeRoles: { CPR: "gm" } }), { value: "Cottleville", locked: true });
});

test("Email and Full Name are read-only and say they come from the account", () => {
  installDom();
  const root = document.createElement("div");
  document.body.appendChild(root);
  renderTeamMemberTuesday(root, {
    user: { name: "Wentz Team", email: "wentz.team@example.com", role: "team", storeRoles: { WPR: "team" } },
    stores: [{ code: "WPR" }],
    api() { return Promise.resolve({ ok: true }); },
  });
  for (const id of ["#tmt-email", "#tmt-fullName"]) {
    const input = root.querySelector(id);
    assert.equal(input.readOnly, true, id);
    assert.notEqual(input.getAttribute("readonly"), null, id);
  }
  const help = root.querySelectorAll(".tmt-help").map((node) => node.textContent);
  assert.equal(help.includes("Taken from your account."), true);
  assert.equal(help.some((text) => /someone else/.test(text)), false);
  const radios = root.querySelectorAll("input").filter((input) => input.name === "tmt-store");
  assert.equal(radios.length, 3);
  assert.equal(radios.every((input) => input.disabled), true);
  assert.deepEqual(radios.filter((input) => input.checked).map((input) => input.value), ["Wentzville"]);
  assert.equal(help.includes("Set from the Pizza Ranch store on your account."), true);
});

test("an admin assigned to every store can still pick the store", () => {
  installDom();
  const root = document.createElement("div");
  document.body.appendChild(root);
  renderTeamMemberTuesday(root, {
    user: { name: "Admin Person", email: "admin@example.com", role: "admin", admin: true, store: "ALL" },
    stores: [],
    api() { return Promise.resolve({ ok: true }); },
  });
  const radios = root.querySelectorAll("input").filter((input) => input.name === "tmt-store");
  assert.equal(radios.length, 3);
  assert.equal(radios.some((input) => input.disabled), false);
});

test("the main menu hides Team Member Tuesday for Ziggi's-only people and while viewing Ziggi's", () => {
  const ranch = [{ code: "WPR" }, { code: "CPR" }];
  const ziggis = [{ code: "WZ" }, { code: "SPZ" }];
  const all = ranch.concat(ziggis);
  const admin = { role: "admin", admin: true, store: "ALL" };
  const multi = { role: "manager", storeRoles: { WPR: "manager", WZ: "manager" } };
  // Pizza Ranch people and admins on All companies or Pizza Ranch.
  assert.equal(showTeamMemberTuesdayMenu({ role: "team", storeRoles: { WPR: "team" } }, ranch), true);
  assert.equal(showTeamMemberTuesdayMenu(admin, all), true);
  assert.equal(showTeamMemberTuesdayMenu(admin, ranch), true);
  assert.equal(showTeamMemberTuesdayMenu(multi, all), true);
  assert.equal(showTeamMemberTuesdayMenu(multi, ranch), true);
  // Admin or multi-brand person switched to the Ziggi's company.
  assert.equal(showTeamMemberTuesdayMenu(admin, ziggis), false);
  assert.equal(showTeamMemberTuesdayMenu(multi, ziggis), false);
  assert.equal(showTeamMemberTuesdayMenu(admin, ["SPZ"]), false);
  // Ziggi's-only people never see it.
  assert.equal(showTeamMemberTuesdayMenu({ role: "team", storeRoles: { WZ: "team" } }, ziggis), false);
  assert.equal(showTeamMemberTuesdayMenu({ role: "gm", storeRoles: { SPZ: "gm" } }, ziggis), false);
  assert.equal(showTeamMemberTuesdayMenu(null, all), false);
  // No store list yet: fall back to who the person is.
  assert.equal(showTeamMemberTuesdayMenu(admin, []), true);
});

test("Ziggi's-only Senior Management opening #/team-member-tuesday sees the no-access note, and the store choices stay Pizza Ranch only", () => {
  installDom();
  const root = document.createElement("div");
  document.body.appendChild(root);
  renderTeamMemberTuesday(root, {
    user: { name: "Zig Senior", email: "zig.senior@example.com", role: "gm", storeRoles: { SPZ: "gm" } },
    stores: [{ code: "SPZ" }],
    api() { throw new Error("should not submit"); },
  });
  assert.ok(root.querySelector("#tmtNoAccess"));
  assert.equal(root.querySelector("#tmtForm"), null);

  const adminRoot = document.createElement("div");
  document.body.appendChild(adminRoot);
  renderTeamMemberTuesday(adminRoot, {
    user: { name: "Admin Person", email: "admin@example.com", role: "admin", admin: true, store: "ALL" },
    stores: [{ code: "WZ" }, { code: "SPZ" }],
    api() { return Promise.resolve({ ok: true }); },
  });
  // An admin keeps direct-address access even while the Ziggi's company is selected.
  assert.equal(adminRoot.querySelector("#tmtNoAccess"), null);
  const choices = adminRoot.querySelectorAll("input").filter((input) => input.name === "tmt-store").map((input) => input.value);
  assert.deepEqual(choices, ["Wentzville", "Cottleville", "Both"]);
  assert.deepEqual(TUESDAY_STORES, ["Wentzville", "Cottleville", "Both"]);
});
