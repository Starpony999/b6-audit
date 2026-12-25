import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const appCss = fs.readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
const faqCss = fs.readFileSync(new URL("../css/faq.css", import.meta.url), "utf8");
const guestCss = fs.readFileSync(new URL("../css/guest-home.css", import.meta.url), "utf8");
const exportJs = fs.readFileSync(new URL("../js/past-due-export.js", import.meta.url), "utf8");

function rule(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp("(?:^|\\n)" + escaped + "\\s*\\{([^}]+)\\}"));
  assert.ok(match, "missing rule " + selector);
  return match[1];
}

test("buttons, pills, and header controls grow with text instead of clipping", () => {
  const button = rule(appCss, "button, .button");
  assert.match(button, /min-height:\s*44px/);
  assert.match(button, /height:\s*auto/);
  assert.doesNotMatch(button, /(?<!min-)height:\s*\d+px/);

  const login = rule(appCss, "button.login-pill");
  assert.match(login, /min-height:\s*44px/);
  assert.match(login, /height:\s*auto/);

  const chip = rule(appCss, "button.filter-chip");
  assert.match(chip, /min-height:\s*36px/);
  assert.match(chip, /height:\s*auto/);

  const saved = rule(appCss, ".saved-view-pill");
  assert.match(saved, /min-height:\s*36px/);
  assert.match(saved, /height:\s*auto/);

  const badge = rule(appCss, ".store-badge");
  assert.match(badge, /min-height:\s*28px/);
  assert.match(badge, /height:\s*auto/);
  assert.doesNotMatch(badge, /(?<!min-)height:\s*28px/);

  const roleBadge = rule(appCss, ".role-badge .store-badge");
  assert.match(roleBadge, /min-height:\s*22px/);
  assert.match(roleBadge, /height:\s*auto/);

  const guestLogin = rule(guestCss, "#view-login button.gh-login");
  assert.match(guestLogin, /min-height:\s*40px/);
  assert.match(guestLogin, /height:\s*auto/);
  assert.doesNotMatch(guestLogin, /(?<!min-)height:\s*40px/);

  const guestInput = guestCss.match(/#view-login \.gh-signin input\[type="email"\],\s*#view-login \.gh-signin input\[type="password"\]\s*\{([^}]+)\}/);
  assert.ok(guestInput);
  assert.match(guestInput[1], /min-height:\s*48px/);
  assert.match(guestInput[1], /height:\s*auto/);

  const faqHome = rule(faqCss, ".home-btn");
  assert.match(faqHome, /min-height:\s*38px/);
  assert.match(faqHome, /height:\s*auto/);
  assert.doesNotMatch(faqHome, /(?<!min-)height:\s*38px/);
  assert.doesNotMatch(faqCss, /\.login-btn/);
});

test("header, todos, reports, home, and people rows wrap instead of colliding", () => {
  assert.match(rule(appCss, ".site-header-bar"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".nav-row"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".todo-status-bar"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".todo-card-top"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".todo-card-top-main"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".todo-card-meta"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".todo-card-due"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".todo-store-bar"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".filter-controls"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".filter-chips"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".saved-views-row"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".past-due-toolbar"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, "#view-pastdue .past-due-item"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, "#view-pastdue .past-due-actions"), /flex-wrap:\s*wrap/);
  assert.match(appCss, /\.home-head \{[^}]*flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".home-section-head"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".home-row"), /flex-wrap:\s*wrap/);
  assert.match(appCss, /\.home-chips \{[^}]*flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".role-badges"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".person-row"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".cert-card-top"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".log-card"), /flex-wrap:\s*wrap/);
  assert.match(rule(appCss, ".custom-permission"), /flex-wrap:\s*wrap/);
  assert.match(rule(faqCss, ".topbar-in"), /flex-wrap:\s*wrap/);
  assert.match(rule(faqCss, ".cat-head"), /flex-wrap:\s*wrap/);
  assert.match(rule(guestCss, ".gh-bar .gh-wrap"), /flex-wrap:\s*wrap/);
});

test("long names, emails, and badges can shrink and wrap inside cards", () => {
  assert.match(appCss, /overflow-wrap:\s*(break-word|anywhere)/);
  assert.match(appCss, /\.nav-drawer-nav a \.nav-word,\s*\.nav-drawer-apps-list a \.nav-word\s*\{[^}]*overflow-wrap:\s*anywhere/);
  assert.match(rule(appCss, "#view-pastdue .past-due-copy"), /min-width:\s*0/);
  assert.match(rule(appCss, "#view-pastdue .past-due-copy"), /overflow-wrap:\s*anywhere/);
  assert.match(rule(appCss, ".person-id"), /min-width:\s*0/);
  assert.match(rule(appCss, ".person-id > p"), /overflow-wrap:\s*anywhere/);
  assert.match(rule(appCss, ".custom-permission-copy"), /min-width:\s*0/);
  assert.match(appCss, /\.home-row > div[\s\S]*min-width:\s*0/);
  assert.match(faqCss, /overflow-wrap:\s*(break-word|anywhere)/);
});

test("dropdowns, modals, and wide tables stay inside the screen", () => {
  assert.match(rule(appCss, ".filter-pop-menu"), /max-width:\s*min\(320px,\s*calc\(100vw - 32px\)\)/);
  assert.match(rule(appCss, ".export-menu-list"), /max-width:\s*min\(280px,\s*calc\(100vw - 32px\)\)/);
  assert.match(rule(appCss, ".status-menu"), /max-width:\s*min\(240px,\s*calc\(100vw - 32px\)\)/);
  assert.match(rule(appCss, ".modal-card"), /max-width:\s*100%/);
  assert.match(rule(appCss, ".modal-card"), /width:\s*min\(420px,\s*100%\)/);
  assert.match(rule(appCss, ".profile-drop"), /max-width:\s*calc\(100vw - 24px\)/);
  assert.match(rule(appCss, ".home-layout-panel"), /max-width:\s*calc\(100vw - 32px\)/);
  assert.match(rule(appCss, ".reports-export-table-wrap"), /overflow-x:\s*auto/);
  assert.match(rule(appCss, ".reports-export-table-wrap"), /max-width:\s*100%/);
  assert.match(exportJs, /reports-export-table-wrap/);
  assert.match(rule(faqCss, ".tbl-wrap"), /overflow:\s*auto/);
  assert.match(rule(faqCss, ".tbl-wrap"), /max-width:\s*100%/);
  assert.match(rule(faqCss, ".chart-dialog"), /width:\s*min\(920px,\s*calc\(100vw - 24px\)\)/);
});

test("form controls stay inside their cards, including date inputs", () => {
  assert.match(appCss, /(?:^|\n)input, select, textarea \{[^}]*box-sizing:\s*border-box/);
  assert.match(appCss, /(?:^|\n)input, select, textarea \{[^}]*max-width:\s*100%/);
  assert.match(appCss, /(?:^|\n)input, select, textarea \{[^}]*min-width:\s*0/);
  const dateRule = appCss.match(/input\[type="date"\],\s*input\[type="time"\],\s*input\[type="datetime-local"\]\s*\{([^}]+)\}/);
  assert.ok(dateRule);
  assert.match(dateRule[1], /box-sizing:\s*border-box/);
  assert.match(dateRule[1], /width:\s*100%/);
  assert.match(dateRule[1], /max-width:\s*100%/);
  assert.match(dateRule[1], /min-width:\s*0/);
  assert.match(dateRule[1], /inline-size:\s*100%/);
  assert.match(dateRule[1], /-webkit-appearance:\s*none/);
  assert.match(rule(appCss, ".todo-due-edit"), /max-width:\s*100%/);
  assert.match(rule(appCss, ".todo-due-edit"), /min-width:\s*0/);
  assert.match(rule(appCss, ".todo-due-locked"), /max-width:\s*100%/);
  assert.match(rule(appCss, ".todo-due-locked"), /min-width:\s*0/);
  assert.match(rule(appCss, ".todo-due-locked"), /flex-wrap:\s*wrap/);
  assert.match(guestCss, /#view-login input,\s*#view-login select,\s*#view-login textarea \{[^}]*min-width:\s*0/);
  assert.match(faqCss, /#faqRoot input,\s*#faqRoot select,\s*#faqRoot textarea \{[^}]*max-width:\s*100%/);
});

test("To-Do and Reports action buttons share one height and an even gap", () => {
  const app = fs.readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /actions\.className = "todo-card-actions"/);
  assert.match(app, /todo-due-edit/);
  assert.match(app, /todoDueDateEditor\(todo\)/);
  assert.equal(app.includes("Update due date"), false);
  assert.match(app, /appendRecordDelete\(actions, state\.user/);
  const row = appCss.match(/\.todo-card-actions,\s*#view-pastdue \.past-due-actions\s*\{([^}]+)\}/);
  assert.ok(row);
  assert.match(row[1], /display:\s*flex/);
  assert.match(row[1], /flex-wrap:\s*wrap/);
  assert.match(row[1], /align-items:\s*center/);
  assert.match(row[1], /gap:\s*8px/);
  const buttons = appCss.match(/\.todo-card-actions button,[\s\S]*?#view-pastdue \.past-due-actions button\.status-pill\s*\{([^}]+)\}/);
  assert.ok(buttons);
  assert.match(buttons[1], /display:\s*inline-flex/);
  assert.match(buttons[1], /align-items:\s*center/);
  assert.match(buttons[1], /justify-content:\s*center/);
  assert.match(buttons[1], /min-height:\s*44px/);
  assert.match(buttons[1], /padding:\s*10px 14px/);
  assert.match(buttons[1], /line-height:\s*1\.2/);
  assert.match(buttons[1], /font-size:\s*1rem/);
  assert.match(buttons[1], /border:\s*2px solid transparent/);
  assert.match(buttons[1], /margin:\s*0/);
  const dueEdit = appCss.match(/\.todo-card-due \.todo-due-edit,\s*\.todo-card-actions \.todo-due-edit\s*\{([^}]+)\}/);
  assert.ok(dueEdit);
  assert.match(dueEdit[1], /max-width:\s*100%/);
  assert.match(dueEdit[1], /min-width:\s*0/);
  const dueInput = appCss.match(/\.todo-card-due \.todo-due-edit input\[type="date"\],\s*\.todo-card-actions \.todo-due-edit input\[type="date"\]\s*\{([^}]+)\}/);
  assert.ok(dueInput);
  assert.match(dueInput[1], /min-height:\s*44px/);
  assert.match(dueInput[1], /height:\s*auto/);
  assert.match(dueInput[1], /margin:\s*0/);
  assert.match(dueInput[1], /max-width:\s*100%/);
  assert.match(appCss, /@media \(max-width: 699px\) \{\s*\.todo-card-due \.todo-due-edit,\s*\.todo-card-actions \.todo-due-edit \{\s*flex:\s*1 1 100%;/);
});

test("the default header menu button and 40px people avatars stay in place", () => {
  assert.match(rule(appCss, "button.nav-toggle"), /min-width:\s*44px/);
  assert.match(rule(appCss, "button.nav-toggle"), /min-height:\s*44px/);
  const avatar = appCss.slice(appCss.indexOf(".person-avatar {"), appCss.indexOf(".person-avatar .person-initials"));
  assert.match(avatar, /width:\s*40px/);
  assert.match(avatar, /height:\s*40px/);
});
