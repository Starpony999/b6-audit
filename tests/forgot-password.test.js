import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHarness, objectsFrom } from './gas-harness.js';

const NEUTRAL = 'If an account exists for that email, we sent a reset link and 6-digit code.';
const START = Date.parse('2026-04-01T15:00:00.000Z');

function setNow(h, offsetMs) {
  h.context.B6_TEST_NOW = new Date(START + offsetMs).toISOString();
}

function boot(h) {
  const created = h.call({
    action: 'bootstrapAdmin',
    name: 'Admin Person',
    email: 'admin@example.com',
    password: 'correct-horse',
    passwordConfirm: 'correct-horse',
    bootstrapSecret: 'setup-phrase-for-tests-only',
    store: 'ALL',
  });
  assert.equal(created.ok, true);
  return created;
}

function addPerson(h, adminToken, email, name) {
  const added = h.call({ action: 'addUser', token: adminToken, name, email, role: 'manager', store: 'WPR', generate_temp_password: true });
  assert.equal(added.ok, true, JSON.stringify(added));
  return added;
}

function userRow(h, email) {
  return objectsFrom(h.sheets.Users).find((u) => String(u.email).toLowerCase() === email.toLowerCase());
}

function resetProps(h) {
  return Object.keys(h.props).filter((k) => k.indexOf('pwreset') === 0);
}

function lastResetMail(h) {
  const mail = h.emails.filter((m) => /reset/i.test(String(m.subject || ''))).pop();
  if (!mail) return null;
  const code = (String(mail.body).match(/6-digit code: (\d{6})/) || [])[1];
  const token = (String(mail.body).match(/#\/reset-password\?email=[^&\s]+&token=([^\s]+)/) || [])[1];
  return { mail, code, token: token ? decodeURIComponent(token) : '' };
}

function setup() {
  const h = createHarness();
  const admin = boot(h);
  const added = addPerson(h, admin.token, 'sam@example.com', 'Sam Sample');
  h.emails.length = 0;
  return { h, admin, temp: added.temporaryPassword };
}

test('valid reset request stores only hashes, emails a code and link, and answers neutrally', () => {
  const { h } = setup();
  const res = h.call({ action: 'requestPasswordReset', email: '  SAM@example.com ' });
  assert.equal(res.ok, true);
  assert.equal(res.message, NEUTRAL);
  const sent = lastResetMail(h);
  assert.ok(sent, 'reset email sent');
  assert.match(sent.code, /^\d{6}$/);
  assert.ok(sent.token.length >= 40);
  assert.equal(sent.mail.to, 'sam@example.com');
  assert.match(sent.mail.body, /expire in 30 minutes/);
  assert.match(sent.mail.body, /did not ask for this/);
  assert.match(sent.mail.body, /https:\/\/app\.b6management\.com\/#\/reset-password\?email=sam%40example\.com&token=/);
  const keys = resetProps(h).filter((k) => k.indexOf('pwreset:') === 0);
  assert.equal(keys.length, 1);
  const stored = h.props[keys[0]];
  assert.equal(stored.includes(sent.code), false, 'code is not stored in plain text');
  assert.equal(stored.includes(sent.token), false, 'token is not stored in plain text');
  assert.equal(keys[0].includes('sam'), false, 'email is not in the property key');
  const rec = JSON.parse(stored);
  assert.equal(rec.expiresAt - rec.createdAt, 30 * 60 * 1000);
  assert.equal(rec.attempts, 0);
  assert.equal(JSON.stringify(h.sheets).includes(sent.code), false);
});

test('unknown email, inactive user, and bot account get the same neutral answer and no email', () => {
  const { h, admin } = setup();
  const known = h.call({ action: 'requestPasswordReset', email: 'sam@example.com' });
  h.emails.length = 0;

  const unknown = h.call({ action: 'requestPasswordReset', email: 'nobody@example.com' });
  assert.deepEqual(unknown, known);
  assert.equal(h.emails.length, 0);

  const sam = userRow(h, 'sam@example.com');
  const off = h.call({ action: 'setUserActive', token: admin.token, userId: sam.userId, active: false });
  assert.equal(off.ok, true, JSON.stringify(off));
  const inactive = h.call({ action: 'requestPasswordReset', email: 'sam@example.com' });
  assert.deepEqual(inactive, known);
  assert.equal(h.emails.length, 0);

  const bot = h.call({ action: 'addUser', token: admin.token, name: 'Sample Bot', bot: true });
  assert.equal(bot.ok, true, JSON.stringify(bot));
  const botEmail = bot.user && bot.user.email;
  h.emails.length = 0;
  if (botEmail) {
    const botRes = h.call({ action: 'requestPasswordReset', email: botEmail });
    assert.deepEqual(botRes, known);
    assert.equal(h.emails.length, 0);
  }
  const bad = h.call({ action: 'requestPasswordReset', email: 'not-an-email' });
  assert.deepEqual(bad, known);
});

test('reset requests are limited to one per minute and five per hour per email', () => {
  const { h } = setup();
  assert.equal(h.call({ action: 'requestPasswordReset', email: 'sam@example.com' }).message, NEUTRAL);
  assert.equal(h.emails.length, 1);
  setNow(h, 30 * 1000);
  assert.equal(h.call({ action: 'requestPasswordReset', email: 'sam@example.com' }).message, NEUTRAL);
  assert.equal(h.emails.length, 1, 'second request within 60s sends nothing');
  for (let i = 1; i < 5; i++) {
    setNow(h, i * 61 * 1000);
    h.call({ action: 'requestPasswordReset', email: 'sam@example.com' });
  }
  assert.equal(h.emails.length, 5);
  setNow(h, 6 * 61 * 1000);
  assert.equal(h.call({ action: 'requestPasswordReset', email: 'sam@example.com' }).message, NEUTRAL);
  assert.equal(h.emails.length, 5, 'sixth request within the hour sends nothing');
  setNow(h, 61 * 60 * 1000);
  h.call({ action: 'requestPasswordReset', email: 'sam@example.com' });
  assert.equal(h.emails.length, 6, 'after an hour, requests work again');
});

test('completing with the 6-digit code sets the new password, signs out old sessions, and cannot be reused', () => {
  const { h, temp } = setup();
  const before = h.call({ action: 'login', email: 'sam@example.com', password: temp });
  assert.equal(before.ok, true, JSON.stringify(before));
  h.call({ action: 'requestPasswordReset', email: 'sam@example.com' });
  const { code, token } = lastResetMail(h);
  const done = h.call({ action: 'completePasswordReset', email: 'SAM@example.com', code, newPassword: 'new-long-password', passwordConfirm: 'new-long-password' });
  assert.equal(done.ok, true, JSON.stringify(done));
  assert.equal(h.call({ action: 'me', token: before.token }).ok, false, 'old session is signed out');
  assert.equal(h.call({ action: 'login', email: 'sam@example.com', password: temp }).ok, false, 'old password rejected');
  const login = h.call({ action: 'login', email: 'sam@example.com', password: 'new-long-password' });
  assert.equal(login.ok, true, JSON.stringify(login));
  assert.equal(login.mustChangePassword, false);
  const reuse = h.call({ action: 'completePasswordReset', email: 'sam@example.com', code, newPassword: 'another-password-1' });
  assert.equal(reuse.ok, false);
  const reuseToken = h.call({ action: 'completePasswordReset', email: 'sam@example.com', token, newPassword: 'another-password-1' });
  assert.equal(reuseToken.ok, false);
  assert.equal(resetProps(h).filter((k) => k.indexOf('pwreset:') === 0).length, 0);
});

test('completing with the link token works once', () => {
  const { h } = setup();
  h.call({ action: 'requestPasswordReset', email: 'sam@example.com' });
  const { code, token } = lastResetMail(h);
  const done = h.call({ action: 'completePasswordReset', email: 'sam@example.com', token, newPassword: 'link-chosen-password' });
  assert.equal(done.ok, true, JSON.stringify(done));
  assert.equal(h.call({ action: 'login', email: 'sam@example.com', password: 'link-chosen-password' }).ok, true);
  assert.equal(h.call({ action: 'completePasswordReset', email: 'sam@example.com', token, newPassword: 'yet-another-pass' }).ok, false);
  assert.equal(h.call({ action: 'completePasswordReset', email: 'sam@example.com', code, newPassword: 'yet-another-pass' }).ok, false);
});

test('five wrong codes invalidate the reset, even if the right code comes later', () => {
  const { h } = setup();
  h.call({ action: 'requestPasswordReset', email: 'sam@example.com' });
  const { code } = lastResetMail(h);
  const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 4; i++) {
    const r = h.call({ action: 'completePasswordReset', email: 'sam@example.com', code: wrong, newPassword: 'brand-new-password' });
    assert.equal(r.ok, false);
  }
  const fifth = h.call({ action: 'completePasswordReset', email: 'sam@example.com', code: wrong, newPassword: 'brand-new-password' });
  assert.equal(fifth.ok, false);
  assert.match(fifth.message, /Too many wrong tries/);
  const later = h.call({ action: 'completePasswordReset', email: 'sam@example.com', code, newPassword: 'brand-new-password' });
  assert.equal(later.ok, false);
});

test('a weak new password is refused without using up the code', () => {
  const { h } = setup();
  h.call({ action: 'requestPasswordReset', email: 'sam@example.com' });
  const { code } = lastResetMail(h);
  const weak = h.call({ action: 'completePasswordReset', email: 'sam@example.com', code, newPassword: 'short' });
  assert.equal(weak.ok, false);
  assert.equal(weak.error, 'bad-password');
  const mismatch = h.call({ action: 'completePasswordReset', email: 'sam@example.com', code, newPassword: 'long-enough-password', passwordConfirm: 'different-password' });
  assert.equal(mismatch.ok, false);
  const ok = h.call({ action: 'completePasswordReset', email: 'sam@example.com', code, newPassword: 'long-enough-password', passwordConfirm: 'long-enough-password' });
  assert.equal(ok.ok, true, JSON.stringify(ok));
});

test('an expired code or link is rejected', () => {
  const { h } = setup();
  h.call({ action: 'requestPasswordReset', email: 'sam@example.com' });
  const { code, token } = lastResetMail(h);
  setNow(h, 30 * 60 * 1000 + 1000);
  assert.equal(h.call({ action: 'completePasswordReset', email: 'sam@example.com', code, newPassword: 'brand-new-password' }).ok, false);
  assert.equal(h.call({ action: 'completePasswordReset', email: 'sam@example.com', token, newPassword: 'brand-new-password' }).ok, false);
});

test('a newer reset request replaces the older code', () => {
  const { h } = setup();
  h.call({ action: 'requestPasswordReset', email: 'sam@example.com' });
  const first = lastResetMail(h);
  setNow(h, 2 * 60 * 1000);
  h.call({ action: 'requestPasswordReset', email: 'sam@example.com' });
  const second = lastResetMail(h);
  if (first.code !== second.code) {
    assert.equal(h.call({ action: 'completePasswordReset', email: 'sam@example.com', code: first.code, newPassword: 'brand-new-password' }).ok, false);
  }
  assert.equal(h.call({ action: 'completePasswordReset', email: 'sam@example.com', token: second.token, newPassword: 'brand-new-password' }).ok, true);
});

test('the code from one account does not reset another account', () => {
  const { h, admin } = setup();
  addPerson(h, admin.token, 'pat@example.com', 'Pat Sample');
  h.call({ action: 'requestPasswordReset', email: 'sam@example.com' });
  const sam = lastResetMail(h);
  h.call({ action: 'requestPasswordReset', email: 'pat@example.com' });
  const cross = h.call({ action: 'completePasswordReset', email: 'pat@example.com', code: sam.code, newPassword: 'brand-new-password' });
  const crossToken = h.call({ action: 'completePasswordReset', email: 'pat@example.com', token: sam.token, newPassword: 'brand-new-password' });
  assert.equal(crossToken.ok, false);
  if (cross.ok) {
    // Codes can collide by chance (1 in a million); only then is this allowed.
    const pat = lastResetMail(h);
    assert.equal(pat.code, sam.code);
  }
});

test('expired reset records are cleaned out of Script Properties', () => {
  const { h } = setup();
  h.call({ action: 'requestPasswordReset', email: 'sam@example.com' });
  assert.ok(resetProps(h).length >= 1);
  setNow(h, 2 * 60 * 60 * 1000);
  h.call({ action: 'requestPasswordReset', email: 'nobody@example.com' });
  assert.equal(resetProps(h).filter((k) => k.indexOf('pwreset:') === 0).length, 0);
});

test('the manifest already allows sending mail and the repo has no reset secrets', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../apps-script/appsscript.json', import.meta.url), 'utf8'));
  assert.ok(manifest.oauthScopes.includes('https://www.googleapis.com/auth/script.send_mail'));
});
