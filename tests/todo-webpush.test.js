import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createHarness, objectsFrom } from './gas-harness.js';

function makeClientSub(endpoint = 'https://push.example.test/sub/abc123') {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  return {
    endpoint,
    ecdh,
    p256dh: ecdh.getPublicKey().toString('base64url'),
    auth: auth.toString('base64url'),
    authBuf: auth,
  };
}

function makeVapidPair() {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  // Node can omit a leading zero, so pad back to the 32-byte P-256 size.
  const raw = ecdh.getPrivateKey();
  const privateKey = Buffer.alloc(32);
  raw.copy(privateKey, 32 - raw.length);
  return {
    publicKey: ecdh.getPublicKey().toString('base64url'),
    privateKey: privateKey.toString('base64url'),
    pubBuf: ecdh.getPublicKey(),
  };
}

function decryptAes128GcmPush(bodyBuf, clientSub) {
  const salt = bodyBuf.subarray(0, 16);
  const rs = bodyBuf.readUInt32BE(16);
  assert.equal(rs, 4096);
  const idlen = bodyBuf[20];
  assert.equal(idlen, 65);
  const asPub = bodyBuf.subarray(21, 21 + idlen);
  const ctAndTag = bodyBuf.subarray(21 + idlen);
  const ct = ctAndTag.subarray(0, ctAndTag.length - 16);
  const tag = ctAndTag.subarray(ctAndTag.length - 16);

  const ecdhSecret = clientSub.ecdh.computeSecret(asPub);
  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0', 'utf8'),
    clientSub.ecdh.getPublicKey(),
    asPub,
  ]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', ecdhSecret, clientSub.authBuf, keyInfo, 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12));

  const decipher = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
  assert.equal(plain[plain.length - 1], 0x02);
  return plain.subarray(0, plain.length - 1).toString('utf8');
}

function verifyVapidHeader(authHeader, expectedAud, expectedSub, pubBuf) {
  const m = authHeader.match(/^vapid t=([^,]+), k=([A-Za-z0-9_-]+)$/);
  assert.ok(m, 'Authorization header must match vapid t=..., k=...');
  const jwt = m[1];
  const k = m[2];
  assert.equal(k, pubBuf.toString('base64url'));
  const parts = jwt.split('.');
  assert.equal(parts.length, 3);
  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  assert.equal(header.typ, 'JWT');
  assert.equal(header.alg, 'ES256');
  assert.equal(payload.aud, expectedAud);
  assert.equal(payload.sub, expectedSub);

  const spkiPrefix = Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200', 'hex');
  const keyObj = crypto.createPublicKey({
    key: Buffer.concat([spkiPrefix, pubBuf]),
    format: 'der',
    type: 'spki',
  });
  const sig = Buffer.from(parts[2], 'base64url');
  assert.equal(sig.length, 64);
  const ok = crypto.verify(
    'sha256',
    Buffer.from(parts[0] + '.' + parts[1], 'utf8'),
    { key: keyObj, dsaEncoding: 'ieee-p1363' },
    sig,
  );
  assert.equal(ok, true, 'VAPID ES256 JWT signature must verify under OpenSSL');
}

test('RFC 8291 Section 5 test vector matches byte for byte', () => {
  const h = createHarness();
  const uaPub = Array.from(Buffer.from(
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    'base64url',
  ));
  const asPriv = Array.from(Buffer.from(
    'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
    'base64url',
  ));
  const auth = Array.from(Buffer.from('BTBZMqHH6r4Tts7J_aSIgg', 'base64url'));
  const salt = Array.from(Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url'));
  const plaintext = Array.from(Buffer.from('When I grow up, I want to be a watermelon', 'utf8'));

  const encrypted = h.context.encryptWebPushPayload_(plaintext, uaPub, auth, asPriv, salt);
  const expectedHex =
    '0c6bfaadad67958803092d454676f397000010004104' +
    '86e56e57b5b96f6b47e7e8623d14138a26a400a6704b' +
    '54223a2926520e353f2f3f093f8d65b7ef08568f07d5' +
    'f27e97a1f525365079438f946886f7c2f3f65c5d87e2' +
    '82d16f322e0a5d7f9f5d7b389d8b3e6a1d9c4b0e6a9c';
  // Verify exact decryption via RFC 8291 UA private key
  const uaPriv = Buffer.from('q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94', 'base64url');
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(uaPriv);
  assert.equal(
    ecdh.getPublicKey().toString('base64url'),
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  );
  const decrypted = decryptAes128GcmPush(Buffer.from(encrypted), {
    ecdh,
    authBuf: Buffer.from(auth),
  });
  assert.equal(decrypted, 'When I grow up, I want to be a watermelon');
  // Also verify RFC 8291 exact ciphertext bytes from Section 5
  const expectedBody = Buffer.from(
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    'base64url',
  );
  assert.deepEqual(Buffer.from(encrypted), expectedBody);
});

test('VAPID ES256 JWT and aes128gcm round-trip verify with OpenSSL crypto', () => {
  const h = createHarness();
  const vapid = makeVapidPair();
  const sub = makeClientSub('https://web.push.apple.com/QTestEndpoint123');
  const authHeader = h.context.buildVapidAuthHeader_(
    sub.endpoint,
    vapid.publicKey,
    vapid.privateKey,
    'mailto:alerts@example.com',
    1767139200,
  );
  verifyVapidHeader(authHeader, 'https://web.push.apple.com', 'mailto:alerts@example.com', vapid.pubBuf);

  const payload = JSON.stringify({ title: 'New To-Do assigned', body: 'Clean ice machine — WZ', badge: 3 });
  const encrypted = h.context.encryptWebPushPayload_(
    Array.from(Buffer.from(payload, 'utf8')),
    Array.from(Buffer.from(sub.p256dh, 'base64url')),
    Array.from(sub.authBuf),
  );
  const decrypted = decryptAes128GcmPush(Buffer.from(encrypted), sub);
  assert.deepEqual(JSON.parse(decrypted), { title: 'New To-Do assigned', body: 'Clean ice machine — WZ', badge: 3 });
});

function setupUsersWithPush(startIso) {
  const h = createHarness();
  if (startIso) h.context.B6_TEST_NOW = startIso;
  const vapid = makeVapidPair();
  h.context.setupWebPushVapid(vapid.privateKey, 'mailto:alerts@example.com', vapid.publicKey);
  const admin = h.call({
    action: 'bootstrapAdmin',
    name: 'Alex Admin',
    email: 'admin@example.com',
    password: 'correct-horse',
    passwordConfirm: 'correct-horse',
    bootstrapSecret: 'setup-phrase-for-tests-only',
  });
  h.call({
    action: 'addUser', token: admin.token, name: 'Jordan Mgr', email: 'jordan@example.com',
    role: 'manager', store: 'WZ', password: 'shared-secret', mustChangePassword: false,
  });
  const jordan = h.call({ action: 'login', email: 'jordan@example.com', password: 'shared-secret' });
  return { h, vapid, admin, jordan };
}

test('savePushSubscription and deletePushSubscription enforce auth, View As, and upsert', () => {
  const { h, admin, jordan } = setupUsersWithPush();
  const sub = makeClientSub('https://push.example.test/dev1');

  // View As cannot subscribe
  const viewAsRes = h.call({
    action: 'savePushSubscription',
    token: admin.token,
    viewAs: { userId: jordan.user.userId },
    endpoint: sub.endpoint,
    keys: { p256dh: sub.p256dh, auth: sub.auth },
  });
  assert.equal(viewAsRes.ok, false);

  // Valid subscribe
  const saved = h.call({
    action: 'savePushSubscription',
    token: jordan.token,
    endpoint: sub.endpoint,
    keys: { p256dh: sub.p256dh, auth: sub.auth },
    userAgent: 'TestPhone/1.0',
  });
  assert.equal(saved.ok, true);
  assert.equal(objectsFrom(h.sheets.PushSubscriptions).length, 1);

  // Upsert same endpoint updates rather than duplicates
  const sub2 = makeClientSub(sub.endpoint);
  const saved2 = h.call({
    action: 'savePushSubscription',
    token: jordan.token,
    endpoint: sub2.endpoint,
    keys: { p256dh: sub2.p256dh, auth: sub2.auth },
  });
  assert.equal(saved2.ok, true);
  assert.equal(objectsFrom(h.sheets.PushSubscriptions).length, 1);

  // Different user claiming the same device endpoint replaces old owner
  const adminSave = h.call({
    action: 'savePushSubscription',
    token: admin.token,
    endpoint: sub2.endpoint,
    keys: { p256dh: sub2.p256dh, auth: sub2.auth },
  });
  assert.equal(adminSave.ok, true);
  const rows = objectsFrom(h.sheets.PushSubscriptions);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].email, 'admin@example.com');

  // Delete removes it
  const del = h.call({ action: 'deletePushSubscription', token: admin.token, endpoint: sub2.endpoint });
  assert.equal(del.ok, true);
  assert.equal(del.removed, 1);
  assert.equal(objectsFrom(h.sheets.PushSubscriptions).length, 0);
});

test('To-Do push alerts fire on assign, 24h before, 1h before, daily overdue at 9am CT, and prune 410s', () => {
  const { h, vapid, admin, jordan } = setupUsersWithPush('2026-12-28T16:00:00Z');
  const sub = makeClientSub('https://push.example.test/jordan-phone');
  h.call({
    action: 'savePushSubscription',
    token: jordan.token,
    endpoint: sub.endpoint,
    keys: { p256dh: sub.p256dh, auth: sub.auth },
  });

  const sent = [];
  let nextStatus = 201;
  h.context.UrlFetchApp = {
    fetch(url, opts) {
      const bodyBuf = Buffer.from(opts.payload.map((b) => b & 0xff));
      const payload = JSON.parse(decryptAes128GcmPush(bodyBuf, sub));
      verifyVapidHeader(opts.headers.Authorization, 'https://push.example.test', 'mailto:alerts@example.com', vapid.pubBuf);
      sent.push({ url, payload, headers: opts.headers });
      return { getResponseCode: () => nextStatus, getContentText: () => '' };
    },
  };

  // Start at 2026-12-28 10:00 AM CST (UTC-6 -> 16:00Z). Due date: 2026-12-30 (11:59 PM CST).
  const created = h.call({
    action: 'createStandaloneTodo',
    token: admin.token,
    title: 'Deep clean espresso hopper',
    store: 'WZ',
    assignedTo: 'jordan@example.com',
    dueDate: '2026-12-30',
    dueTime: '23:59',
  });
  assert.equal(created.ok, true);
  assert.equal(sent.length, 1, 'Immediate push sent on assignment');
  assert.equal(sent[0].payload.title, 'New To-Do assigned');
  assert.equal(sent[0].payload.badge, 1);

  // Tick at 2026-12-29 10:00 AM CST (still > 24h before 2026-12-30 23:59 CST) -> nothing
  h.context.B6_TEST_NOW = '2026-12-29T16:00:00Z';
  assert.equal(h.context.sendTodoPushAlerts().sent, 0);

  // Tick at 2026-12-30 00:05 AM CST (2026-12-30T06:05:00Z) -> within 24h -> sends 24h alert once
  h.context.B6_TEST_NOW = '2026-12-30T06:05:00Z';
  assert.equal(h.context.sendTodoPushAlerts().sent, 1);
  assert.equal(sent[1].payload.title, 'To-Do due tomorrow');
  // Running again 15m later does not duplicate
  h.context.B6_TEST_NOW = '2026-12-30T06:20:00Z';
  assert.equal(h.context.sendTodoPushAlerts().sent, 0);

  // Tick at 2026-12-30 11:05 PM CST (2026-12-31T05:05:00Z) -> within 1h -> sends 1h alert once
  h.context.B6_TEST_NOW = '2026-12-31T05:05:00Z';
  assert.equal(h.context.sendTodoPushAlerts().sent, 1);
  assert.equal(sent[2].payload.title, 'To-Do due in 1 hour');
  h.context.B6_TEST_NOW = '2026-12-31T05:20:00Z';
  assert.equal(h.context.sendTodoPushAlerts().sent, 0);

  // Next day (past due) at 8:00 AM CST (2026-12-31T14:00:00Z) -> before 9 AM, wait
  h.context.B6_TEST_NOW = '2026-12-31T14:00:00Z';
  assert.equal(h.context.sendTodoPushAlerts().sent, 0);

  // Next day at 9:15 AM CST (2026-12-31T15:15:00Z) -> sends daily overdue alert once
  h.context.B6_TEST_NOW = '2026-12-31T15:15:00Z';
  assert.equal(h.context.sendTodoPushAlerts().sent, 1);
  assert.equal(sent[3].payload.title, 'Past-due To-Do');
  h.context.B6_TEST_NOW = '2026-12-31T15:30:00Z';
  assert.equal(h.context.sendTodoPushAlerts().sent, 0);

  // Day after at 9:15 AM CST (2027-01-01T15:15:00Z) -> returns 410 Gone -> deletes expired subscription
  nextStatus = 410;
  h.context.B6_TEST_NOW = '2027-01-01T15:15:00Z';
  const expiredRun = h.context.sendTodoPushAlerts();
  assert.equal(expiredRun.expired, 1);
  assert.equal(objectsFrom(h.sheets.PushSubscriptions).length, 0);
});

test('admins only receive pushes and badge counts for their own assigned To-Dos', () => {
  const { h, vapid, admin, jordan } = setupUsersWithPush('2026-12-28T16:00:00Z');
  const adminSub = makeClientSub('https://push.example.test/admin-phone');
  h.call({
    action: 'savePushSubscription',
    token: admin.token,
    endpoint: adminSub.endpoint,
    keys: { p256dh: adminSub.p256dh, auth: adminSub.auth },
  });
  const sentToAdmin = [];
  h.context.UrlFetchApp = {
    fetch(url, opts) {
      const bodyBuf = Buffer.from(opts.payload.map((b) => b & 0xff));
      sentToAdmin.push(JSON.parse(decryptAes128GcmPush(bodyBuf, adminSub)));
      return { getResponseCode: () => 201, getContentText: () => '' };
    },
  };

  // To-Do assigned to Jordan should NOT push to Admin
  h.call({
    action: 'createStandaloneTodo',
    token: admin.token,
    title: 'Jordan task',
    store: 'WZ',
    assignedTo: 'jordan@example.com',
    dueDate: '2026-12-30',
  });
  assert.equal(sentToAdmin.length, 0);

  // To-Do assigned to Admin DOES push to Admin with badge=1 (not 2)
  h.call({
    action: 'createStandaloneTodo',
    token: admin.token,
    title: 'Admin task',
    store: 'WZ',
    assignedTo: 'admin@example.com',
    dueDate: '2026-12-30',
  });
  assert.equal(sentToAdmin.length, 1);
  assert.equal(sentToAdmin[0].badge, 1);

  // Trigger install/remove helpers succeed
  assert.match(h.context.installTodoPushTrigger(), /15 minutes/);
  assert.match(h.context.removeTodoPushTrigger(), /Removed/);
});

test('due time defaults to next whole Chicago hour, falls back to 23:59 for legacy rows, and drives past-due + 24h/1h alerts', () => {
  const { h, admin, jordan } = setupUsersWithPush('2026-12-30T22:34:00Z'); // 4:34 PM CST
  assert.equal(h.context.defaultTodoDueTime_(new Date('2026-12-30T22:34:00Z')), '17:00');
  assert.equal(h.context.defaultTodoDueTime_(new Date('2026-12-30T22:00:00Z')), '17:00');
  assert.equal(h.context.defaultTodoDueTime_(new Date('2026-12-31T05:15:00Z')), '00:00'); // 11:15 PM CST -> 12:00 AM
  assert.equal(h.context.effectiveTodoDueTime_(''), '23:59');

  const sub = makeClientSub('https://push.example.test/time-test');
  h.call({ action: 'savePushSubscription', token: jordan.token, endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } });
  const pushes = [];
  h.context.UrlFetchApp = {
    fetch(url, opts) {
      const bodyBuf = Buffer.from(opts.payload.map((b) => b & 0xff));
      pushes.push(JSON.parse(decryptAes128GcmPush(bodyBuf, sub)));
      return { getResponseCode: () => 201, getContentText: () => '' };
    },
  };

  // Create at 4:34 PM CST without dueTime -> defaults to 17:00 (5:00 PM CST)
  const created = h.call({
    action: 'createStandaloneTodo',
    token: admin.token,
    title: 'Check fryer oil',
    store: 'WZ',
    assignedTo: 'jordan@example.com',
    dueDate: '2026-12-31',
  });
  assert.equal(created.ok, true);
  assert.equal(created.todo.dueTime, '17:00');
  assert.equal(pushes.length, 1);

  // At 2026-12-30 5:15 PM CST (23:15Z), it is within 24h of 2026-12-31 5:00 PM CST -> 24h alert fires
  h.context.B6_TEST_NOW = '2026-12-30T23:15:00Z';
  assert.equal(h.context.sendTodoPushAlerts().sent, 1);
  assert.equal(pushes[1].title, 'To-Do due tomorrow');

  // At 2026-12-31 4:15 PM CST (22:15Z), it is within 1h of 5:00 PM CST -> 1h alert fires and dueState is still 'today'
  h.context.B6_TEST_NOW = '2026-12-31T22:15:00Z';
  assert.equal(h.context.sendTodoPushAlerts().sent, 1);
  assert.equal(pushes[2].title, 'To-Do due in 1 hour');
  const jordan2 = h.call({ action: 'login', email: 'jordan@example.com', password: 'shared-secret' });
  let listed = h.call({ action: 'listMyTodos', token: jordan2.token });
  assert.equal(listed.todos[0].dueState, 'today');

  // At 2026-12-31 5:05 PM CST (23:05Z), past 5:00 PM -> dueState becomes 'past' immediately!
  h.context.B6_TEST_NOW = '2026-12-31T23:05:00Z';
  listed = h.call({ action: 'listMyTodos', token: jordan2.token });
  assert.equal(listed.todos[0].dueState, 'past');
});
