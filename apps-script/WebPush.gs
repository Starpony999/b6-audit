// Web Push (RFC 8292 VAPID + RFC 8291 / RFC 8188 aes128gcm) and To-Do push alerts.
// Pure Apps Script V8 implementation: P-256 ECDSA/ECDH via BigInt, HKDF-SHA256 via
// Utilities.computeHmacSha256Signature, and AES-128-GCM in JS. No external server needed.
//
// One-time setup after publishing:
// 1. Store the VAPID private key (base64url, 32 bytes) in Script Properties as
//    WEBPUSH_VAPID_PRIVATE (or call setupWebPushVapid(privateKeyB64Url)).
// 2. Run installTodoPushTrigger() once to schedule the 15-minute push check.

var WEBPUSH_VAPID_PUBLIC_KEY_ = 'BCumPujxjBeBzxYhucAhhT5757yuggEyVZzHQkVNr-VzDZhQn00wu_r3lPl8KqpkfAgqutyuzvTwgym969_01Qc';
var WEBPUSH_VAPID_DEFAULT_SUBJECT_ = 'mailto:alerts@b6management.com';
var WEBPUSH_PROP_PRIVATE_ = 'WEBPUSH_VAPID_PRIVATE';
var WEBPUSH_PROP_PUBLIC_ = 'WEBPUSH_VAPID_PUBLIC';
var WEBPUSH_PROP_SUBJECT_ = 'WEBPUSH_VAPID_SUBJECT';

var PUSH_SUB_HEADERS_ = [
  'subId',
  'email',
  'endpoint',
  'p256dh',
  'auth',
  'userAgent',
  'createdAt',
  'updatedAt'
];

var TODO_PUSH_MARKER_COLUMNS_ = [
  'pushAssignedSentKey',
  'push24hSentDue',
  'push1hSentDue',
  'pushOverdueSentOn'
];

// Existing To-Dos stored with no dueTime fall back to 11:59 PM America/Chicago.
// New To-Dos default to the current Chicago time rounded up to the next whole hour.
var TODO_DUE_TIME_FALLBACK_ = '23:59';
var TODO_OVERDUE_PUSH_HOUR_ = 9;
var TODO_PUSH_ASSIGNED_LOOKBACK_MS_ = 24 * 60 * 60 * 1000;

function normalizeTodoDueTime_(raw) {
  var s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  var m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m) return '';
  var hh = Number(m[1]);
  var mm = Number(m[2]);
  if (!isFinite(hh) || !isFinite(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
  return (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
}

function effectiveTodoDueTime_(raw) {
  return normalizeTodoDueTime_(raw) || TODO_DUE_TIME_FALLBACK_;
}

function defaultTodoDueTime_(optDate) {
  var d = optDate || now_();
  var hm = Utilities.formatDate(d, 'America/Chicago', 'H|m').split('|');
  var hour = Number(hm[0]) || 0;
  var nextHour = (hour + 1) % 24;
  return (nextHour < 10 ? '0' : '') + nextHour + ':00';
}

function resolveTodoDueTime_(rawTime, optDate) {
  var raw = String(rawTime == null ? '' : rawTime).trim();
  if (!raw) return defaultTodoDueTime_(optDate);
  var norm = normalizeTodoDueTime_(raw);
  if (!norm) throw fail_('Pick a valid due time.', 'bad-request');
  return norm;
}

function formatTodoTimeCompact_(rawTime) {
  var norm = effectiveTodoDueTime_(rawTime);
  var parts = norm.split(':');
  var hh = Number(parts[0]) || 0;
  var mm = Number(parts[1]) || 0;
  var suffix = hh >= 12 ? 'PM' : 'AM';
  var h12 = hh % 12;
  if (h12 === 0) h12 = 12;
  return mm === 0 ? (h12 + ' ' + suffix) : (h12 + ':' + (mm < 10 ? '0' : '') + mm + ' ' + suffix);
}

// ---------------------------------------------------------------------------
// One-time setup & trigger helpers
// ---------------------------------------------------------------------------

function setupWebPushVapid(privateKeyB64Url, subject, publicKeyB64Url) {
  var priv = String(privateKeyB64Url || '').trim();
  if (!priv) throw fail_('Pass the base64url VAPID private key.', 'bad-request');
  var privBytes = wpBase64UrlDecode_(priv);
  if (privBytes.length !== 32) throw fail_('VAPID private key must decode to 32 bytes.', 'bad-request');
  var props = PropertiesService.getScriptProperties();
  props.setProperty(WEBPUSH_PROP_PRIVATE_, priv);
  if (subject && String(subject).trim()) {
    props.setProperty(WEBPUSH_PROP_SUBJECT_, String(subject).trim());
  }
  if (publicKeyB64Url && String(publicKeyB64Url).trim()) {
    props.setProperty(WEBPUSH_PROP_PUBLIC_, String(publicKeyB64Url).trim());
  }
  return 'Web Push VAPID private key saved to Script Properties.';
}

function getWebPushConfig_() {
  var props = PropertiesService.getScriptProperties();
  var priv = String(props.getProperty(WEBPUSH_PROP_PRIVATE_) || '').trim();
  if (!priv) return null;
  var pub = String(props.getProperty(WEBPUSH_PROP_PUBLIC_) || WEBPUSH_VAPID_PUBLIC_KEY_).trim();
  var sub = String(props.getProperty(WEBPUSH_PROP_SUBJECT_) || WEBPUSH_VAPID_DEFAULT_SUBJECT_).trim();
  return { publicKey: pub, privateKey: priv, subject: sub };
}

function installTodoPushTrigger() {
  var handlers = ScriptApp.getProjectTriggers();
  handlers.forEach(function (tr) {
    if (tr.getHandlerFunction() === 'sendTodoPushAlerts') ScriptApp.deleteTrigger(tr);
  });
  ScriptApp.newTrigger('sendTodoPushAlerts').timeBased().everyMinutes(15).create();
  return 'To-Do push alert trigger installed (runs every 15 minutes).';
}

function removeTodoPushTrigger() {
  var handlers = ScriptApp.getProjectTriggers();
  var removed = 0;
  handlers.forEach(function (tr) {
    if (tr.getHandlerFunction() === 'sendTodoPushAlerts') {
      ScriptApp.deleteTrigger(tr);
      removed++;
    }
  });
  return 'Removed ' + removed + ' To-Do push alert trigger(s).';
}

// ---------------------------------------------------------------------------
// Byte & Base64URL helpers
// ---------------------------------------------------------------------------

function wpBase64UrlEncode_(bytes) {
  var signed = new Array(bytes.length);
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] & 0xff;
    signed[i] = b > 127 ? b - 256 : b;
  }
  return Utilities.base64Encode(signed)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function wpBase64UrlDecode_(str) {
  var s = String(str || '').trim().replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  var raw = Utilities.base64Decode(s);
  var out = new Array(raw.length);
  for (var i = 0; i < raw.length; i++) out[i] = raw[i] & 0xff;
  return out;
}

function wpUtf8Bytes_(str) {
  var s = String(str || '');
  var out = [];
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 0x80) {
      out.push(c);
    } else if (c < 0x800) {
      out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else if ((c & 0xfc00) === 0xd800 && i + 1 < s.length && (s.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      var cp = 0x10000 + (((c & 0x3ff) << 10) | (s.charCodeAt(++i) & 0x3ff));
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return out;
}

function wpToSignedBytes_(bytes) {
  var out = new Array(bytes.length);
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] & 0xff;
    out[i] = b > 127 ? b - 256 : b;
  }
  return out;
}

function wpFromSignedBytes_(raw) {
  var out = new Array(raw.length);
  for (var i = 0; i < raw.length; i++) out[i] = raw[i] & 0xff;
  return out;
}

function wpConcatBytes_() {
  var total = 0;
  for (var i = 0; i < arguments.length; i++) total += arguments[i].length;
  var out = new Array(total);
  var pos = 0;
  for (var j = 0; j < arguments.length; j++) {
    var arr = arguments[j];
    for (var k = 0; k < arr.length; k++) out[pos++] = arr[k] & 0xff;
  }
  return out;
}

function wpSha256_(bytes) {
  return wpFromSignedBytes_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, wpToSignedBytes_(bytes)));
}

function wpHmacSha256_(keyBytes, msgBytes) {
  return wpFromSignedBytes_(Utilities.computeHmacSha256Signature(wpToSignedBytes_(msgBytes), wpToSignedBytes_(keyBytes)));
}

var wpRngCounter_ = 0;
function wpRandomBytes_(len) {
  var out = [];
  while (out.length < len) {
    wpRngCounter_++;
    var seed = Utilities.getUuid() + '|' + Utilities.getUuid() + '|' + now_().getTime() + '|' + wpRngCounter_;
    var block = wpSha256_(wpUtf8Bytes_(seed));
    for (var i = 0; i < block.length && out.length < len; i++) out.push(block[i]);
  }
  return out;
}

function wpBytesToBigInt_(bytes) {
  var n = BigInt(0);
  for (var i = 0; i < bytes.length; i++) {
    n = (n << BigInt(8)) | BigInt(bytes[i] & 0xff);
  }
  return n;
}

function wpBigIntToBytes_(n, len) {
  var out = new Array(len);
  var v = n;
  var mask = BigInt(0xff);
  var shift = BigInt(8);
  for (var i = len - 1; i >= 0; i--) {
    out[i] = Number(v & mask);
    v = v >> shift;
  }
  return out;
}

// ---------------------------------------------------------------------------
// NIST P-256 (secp256r1) Elliptic Curve Math (BigInt, Jacobian coordinates)
// ---------------------------------------------------------------------------

var WP_P256_P_ = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
var WP_P256_A_ = WP_P256_P_ - BigInt(3);
var WP_P256_B_ = BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b');
var WP_P256_N_ = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
var WP_P256_GX_ = BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296');
var WP_P256_GY_ = BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5');

function wpMod_(a, m) {
  var r = a % m;
  return r >= BigInt(0) ? r : r + m;
}

function wpModInv_(a, m) {
  var t = BigInt(0);
  var newT = BigInt(1);
  var r = m;
  var newR = wpMod_(a, m);
  while (newR !== BigInt(0)) {
    var q = r / newR;
    var tmpT = t - q * newT;
    t = newT;
    newT = tmpT;
    var tmpR = r - q * newR;
    r = newR;
    newR = tmpR;
  }
  if (r !== BigInt(1)) throw new Error('Not invertible');
  return t < BigInt(0) ? t + m : t;
}

function wpJacDouble_(pt) {
  var ZERO = BigInt(0);
  if (!pt || pt[2] === ZERO || pt[1] === ZERO) return [ZERO, BigInt(1), ZERO];
  var P = WP_P256_P_;
  var X1 = pt[0], Y1 = pt[1], Z1 = pt[2];
  var Y1sq = wpMod_(Y1 * Y1, P);
  var S = wpMod_(BigInt(4) * X1 * Y1sq, P);
  var Z1sq = wpMod_(Z1 * Z1, P);
  // Since a = -3 mod p: M = 3 * (X1 - Z1^2) * (X1 + Z1^2)
  var M = wpMod_(BigInt(3) * wpMod_(X1 - Z1sq, P) * wpMod_(X1 + Z1sq, P), P);
  var X3 = wpMod_(M * M - BigInt(2) * S, P);
  var Y14 = wpMod_(Y1sq * Y1sq, P);
  var Y3 = wpMod_(M * (S - X3) - BigInt(8) * Y14, P);
  var Z3 = wpMod_(BigInt(2) * Y1 * Z1, P);
  return [X3, Y3, Z3];
}

function wpJacAdd_(p1, p2) {
  var ZERO = BigInt(0);
  if (!p1 || p1[2] === ZERO) return p2;
  if (!p2 || p2[2] === ZERO) return p1;
  var P = WP_P256_P_;
  var X1 = p1[0], Y1 = p1[1], Z1 = p1[2];
  var X2 = p2[0], Y2 = p2[1], Z2 = p2[2];
  var Z1sq = wpMod_(Z1 * Z1, P);
  var Z2sq = wpMod_(Z2 * Z2, P);
  var U1 = wpMod_(X1 * Z2sq, P);
  var U2 = wpMod_(X2 * Z1sq, P);
  var S1 = wpMod_(Y1 * Z2 * Z2sq, P);
  var S2 = wpMod_(Y2 * Z1 * Z1sq, P);
  if (U1 === U2) {
    if (S1 !== S2) return [ZERO, BigInt(1), ZERO];
    return wpJacDouble_(p1);
  }
  var H = wpMod_(U2 - U1, P);
  var R = wpMod_(S2 - S1, P);
  var H2 = wpMod_(H * H, P);
  var H3 = wpMod_(H2 * H, P);
  var U1H2 = wpMod_(U1 * H2, P);
  var X3 = wpMod_(R * R - H3 - BigInt(2) * U1H2, P);
  var Y3 = wpMod_(R * (U1H2 - X3) - S1 * H3, P);
  var Z3 = wpMod_(H * Z1 * Z2, P);
  return [X3, Y3, Z3];
}

function wpJacToAffine_(pt) {
  var ZERO = BigInt(0);
  if (!pt || pt[2] === ZERO) return null;
  var P = WP_P256_P_;
  var zInv = wpModInv_(pt[2], P);
  var zInv2 = wpMod_(zInv * zInv, P);
  var zInv3 = wpMod_(zInv2 * zInv, P);
  return [wpMod_(pt[0] * zInv2, P), wpMod_(pt[1] * zInv3, P)];
}

function wpEcMul_(scalar, affinePt) {
  var k = wpMod_(scalar, WP_P256_N_);
  var ZERO = BigInt(0);
  var ONE = BigInt(1);
  var res = [ZERO, ONE, ZERO];
  var addend = [affinePt[0], affinePt[1], ONE];
  while (k > ZERO) {
    if ((k & ONE) === ONE) res = wpJacAdd_(res, addend);
    addend = wpJacDouble_(addend);
    k = k >> ONE;
  }
  return wpJacToAffine_(res);
}

function wpParseUncompressedPoint_(bytes) {
  if (!bytes || bytes.length !== 65 || bytes[0] !== 0x04) {
    throw new Error('Invalid P-256 uncompressed public key.');
  }
  var x = wpBytesToBigInt_(bytes.slice(1, 33));
  var y = wpBytesToBigInt_(bytes.slice(33, 65));
  var P = WP_P256_P_;
  if (x >= P || y >= P) throw new Error('Point coordinates out of range.');
  var lhs = wpMod_(y * y, P);
  var rhs = wpMod_(wpMod_(x * x * x, P) + WP_P256_A_ * x + WP_P256_B_, P);
  if (lhs !== rhs) throw new Error('Point is not on P-256 curve.');
  return [x, y];
}

function wpEncodeUncompressedPoint_(pt) {
  return wpConcatBytes_([0x04], wpBigIntToBytes_(pt[0], 32), wpBigIntToBytes_(pt[1], 32));
}

// ---------------------------------------------------------------------------
// RFC 6979 Deterministic ECDSA P-256 SHA-256 + VAPID JWT (RFC 8292)
// ---------------------------------------------------------------------------

function wpRfc6979K_(privBytes, hashBytes) {
  var V = new Array(32);
  var K = new Array(32);
  for (var i = 0; i < 32; i++) { V[i] = 0x01; K[i] = 0x00; }
  var x = wpBigIntToBytes_(wpMod_(wpBytesToBigInt_(privBytes), WP_P256_N_), 32);
  var h1 = wpBigIntToBytes_(wpMod_(wpBytesToBigInt_(hashBytes), WP_P256_N_), 32);
  K = wpHmacSha256_(K, wpConcatBytes_(V, [0x00], x, h1));
  V = wpHmacSha256_(K, V);
  K = wpHmacSha256_(K, wpConcatBytes_(V, [0x01], x, h1));
  V = wpHmacSha256_(K, V);
  for (var tries = 0; tries < 64; tries++) {
    V = wpHmacSha256_(K, V);
    var cand = wpBytesToBigInt_(V);
    if (cand >= BigInt(1) && cand < WP_P256_N_) return cand;
    K = wpHmacSha256_(K, wpConcatBytes_(V, [0x00]));
    V = wpHmacSha256_(K, V);
  }
  throw new Error('RFC 6979 failed to derive nonce.');
}

function wpEcdsaSignP256_(privBytes, msgBytes) {
  var d = wpBytesToBigInt_(privBytes);
  if (d < BigInt(1) || d >= WP_P256_N_) throw new Error('Invalid P-256 private key.');
  var hash = wpSha256_(msgBytes);
  var z = wpBytesToBigInt_(hash);
  var k = wpRfc6979K_(privBytes, hash);
  var R = wpEcMul_(k, [WP_P256_GX_, WP_P256_GY_]);
  if (!R) throw new Error('Invalid ECDSA R point.');
  var r = wpMod_(R[0], WP_P256_N_);
  if (r === BigInt(0)) throw new Error('Zero ECDSA r.');
  var kInv = wpModInv_(k, WP_P256_N_);
  var s = wpMod_(kInv * (z + r * d), WP_P256_N_);
  if (s === BigInt(0)) throw new Error('Zero ECDSA s.');
  var halfN = WP_P256_N_ >> BigInt(1);
  if (s > halfN) s = WP_P256_N_ - s;
  return wpConcatBytes_(wpBigIntToBytes_(r, 32), wpBigIntToBytes_(s, 32));
}

function wpEndpointOrigin_(endpoint) {
  var m = String(endpoint || '').trim().match(/^(https:\/\/[^\/?#]+)/i);
  if (!m) throw new Error('Invalid push endpoint URL.');
  return m[1];
}

function buildVapidAuthHeader_(endpoint, pubB64Url, privB64Url, subject, nowSec) {
  var aud = wpEndpointOrigin_(endpoint);
  var exp = Math.floor(nowSec || (now_().getTime() / 1000)) + 12 * 3600;
  var headerB64 = wpBase64UrlEncode_(wpUtf8Bytes_(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  var payloadB64 = wpBase64UrlEncode_(wpUtf8Bytes_(JSON.stringify({
    aud: aud,
    exp: exp,
    sub: String(subject || WEBPUSH_VAPID_DEFAULT_SUBJECT_)
  })));
  var signingInput = headerB64 + '.' + payloadB64;
  var sig = wpEcdsaSignP256_(wpBase64UrlDecode_(privB64Url), wpUtf8Bytes_(signingInput));
  var jwt = signingInput + '.' + wpBase64UrlEncode_(sig);
  return 'vapid t=' + jwt + ', k=' + pubB64Url;
}

// ---------------------------------------------------------------------------
// HKDF-SHA-256 (RFC 5869) + AES-128-GCM (NIST SP 800-38D) + RFC 8291
// ---------------------------------------------------------------------------

function wpHkdfExtract_(salt, ikm) {
  return wpHmacSha256_(salt, ikm);
}

function wpHkdfExpand_(prk, info, length) {
  var out = [];
  var prev = [];
  var counter = 1;
  while (out.length < length) {
    prev = wpHmacSha256_(prk, wpConcatBytes_(prev, info, [counter]));
    for (var i = 0; i < prev.length && out.length < length; i++) out.push(prev[i]);
    counter++;
  }
  return out;
}

var WP_AES_SBOX_ = [
  0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
  0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
  0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
  0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
  0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
  0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
  0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
  0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
  0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
  0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
  0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
  0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
  0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
  0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
  0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
  0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16
];
var WP_AES_RCON_ = [0x01,0x02,0x04,0x08,0x10,0x20,0x40,0x80,0x1b,0x36];

function wpAesXtime_(a) {
  return ((a << 1) ^ ((a & 0x80) ? 0x1b : 0)) & 0xff;
}

function wpAesKeyExpand_(key) {
  var rk = new Array(176);
  for (var i = 0; i < 16; i++) rk[i] = key[i] & 0xff;
  var pos = 16;
  var rcon = 0;
  while (pos < 176) {
    var t0 = rk[pos - 4], t1 = rk[pos - 3], t2 = rk[pos - 2], t3 = rk[pos - 1];
    if (pos % 16 === 0) {
      var tmp = t0;
      t0 = WP_AES_SBOX_[t1] ^ WP_AES_RCON_[rcon++];
      t1 = WP_AES_SBOX_[t2];
      t2 = WP_AES_SBOX_[t3];
      t3 = WP_AES_SBOX_[tmp];
    }
    rk[pos] = rk[pos - 16] ^ t0;
    rk[pos + 1] = rk[pos - 15] ^ t1;
    rk[pos + 2] = rk[pos - 14] ^ t2;
    rk[pos + 3] = rk[pos - 13] ^ t3;
    pos += 4;
  }
  return rk;
}

function wpAesEncryptBlock_(block, rk) {
  var s = new Array(16);
  var i;
  for (i = 0; i < 16; i++) s[i] = (block[i] & 0xff) ^ rk[i];
  for (var round = 1; round <= 10; round++) {
    // SubBytes
    for (i = 0; i < 16; i++) s[i] = WP_AES_SBOX_[s[i]];
    // ShiftRows
    var t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
    t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
    t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;
    // MixColumns (rounds 1..9)
    if (round < 10) {
      for (var c = 0; c < 4; c++) {
        var o = c * 4;
        var a0 = s[o], a1 = s[o + 1], a2 = s[o + 2], a3 = s[o + 3];
        var x = a0 ^ a1 ^ a2 ^ a3;
        s[o] = a0 ^ x ^ wpAesXtime_(a0 ^ a1);
        s[o + 1] = a1 ^ x ^ wpAesXtime_(a1 ^ a2);
        s[o + 2] = a2 ^ x ^ wpAesXtime_(a2 ^ a3);
        s[o + 3] = a3 ^ x ^ wpAesXtime_(a3 ^ a0);
      }
    }
    // AddRoundKey
    var base = round * 16;
    for (i = 0; i < 16; i++) s[i] ^= rk[base + i];
  }
  return s;
}

function wpGhashMul_(X, Y) {
  var Z = new Array(16);
  var V = new Array(16);
  var i;
  for (i = 0; i < 16; i++) { Z[i] = 0; V[i] = Y[i]; }
  for (i = 0; i < 128; i++) {
    if ((X[i >> 3] & (0x80 >> (i & 7))) !== 0) {
      for (var j = 0; j < 16; j++) Z[j] ^= V[j];
    }
    var lsb = V[15] & 1;
    for (var k = 15; k > 0; k--) V[k] = ((V[k] >>> 1) | ((V[k - 1] & 1) << 7)) & 0xff;
    V[0] = (V[0] >>> 1) & 0xff;
    if (lsb) V[0] ^= 0xe1;
  }
  return Z;
}

function wpGhash_(H, ciphertext) {
  var Y = new Array(16);
  var i;
  for (i = 0; i < 16; i++) Y[i] = 0;
  for (var off = 0; off < ciphertext.length; off += 16) {
    for (i = 0; i < 16; i++) {
      Y[i] ^= (off + i < ciphertext.length) ? (ciphertext[off + i] & 0xff) : 0;
    }
    Y = wpGhashMul_(Y, H);
  }
  // Length block: 64-bit AAD bitlen (0) || 64-bit ciphertext bitlen
  var bitLen = ciphertext.length * 8;
  var lenBlock = [
    0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0,
    (bitLen >>> 24) & 0xff, (bitLen >>> 16) & 0xff, (bitLen >>> 8) & 0xff, bitLen & 0xff
  ];
  for (i = 0; i < 16; i++) Y[i] ^= lenBlock[i];
  return wpGhashMul_(Y, H);
}

function wpAes128GcmEncrypt_(key, nonce, plaintext) {
  var rk = wpAesKeyExpand_(key);
  var H = wpAesEncryptBlock_([0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0], rk);
  var j0 = nonce.slice(0, 12).concat([0, 0, 0, 1]);
  var s0 = wpAesEncryptBlock_(j0, rk);
  var ct = new Array(plaintext.length);
  var ctr = 2;
  for (var off = 0; off < plaintext.length; off += 16) {
    var cb = nonce.slice(0, 12).concat([
      (ctr >>> 24) & 0xff, (ctr >>> 16) & 0xff, (ctr >>> 8) & 0xff, ctr & 0xff
    ]);
    var ks = wpAesEncryptBlock_(cb, rk);
    for (var i = 0; i < 16 && off + i < plaintext.length; i++) {
      ct[off + i] = (plaintext[off + i] & 0xff) ^ ks[i];
    }
    ctr++;
  }
  var ghash = wpGhash_(H, ct);
  var tag = new Array(16);
  for (var t = 0; t < 16; t++) tag[t] = ghash[t] ^ s0[t];
  return wpConcatBytes_(ct, tag);
}

function encryptWebPushPayload_(payloadBytes, uaPublicBytes, authSecretBytes, optEphemeralPrivBytes, optSaltBytes) {
  var uaPoint = wpParseUncompressedPoint_(uaPublicBytes);
  if (!authSecretBytes || authSecretBytes.length !== 16) {
    throw new Error('Invalid push auth secret length.');
  }
  var asPrivBytes = optEphemeralPrivBytes;
  if (!asPrivBytes) {
    var privScalar = BigInt(0);
    while (privScalar < BigInt(1) || privScalar >= WP_P256_N_) {
      asPrivBytes = wpRandomBytes_(32);
      privScalar = wpBytesToBigInt_(asPrivBytes);
    }
  }
  var d = wpBytesToBigInt_(asPrivBytes);
  var asPubPoint = wpEcMul_(d, [WP_P256_GX_, WP_P256_GY_]);
  var asPublicBytes = wpEncodeUncompressedPoint_(asPubPoint);
  var sharedPoint = wpEcMul_(d, uaPoint);
  var ecdhSecret = wpBigIntToBytes_(sharedPoint[0], 32);

  var keyInfo = wpConcatBytes_(wpUtf8Bytes_('WebPush: info\x00'), uaPublicBytes, asPublicBytes);
  var prkKey = wpHkdfExtract_(authSecretBytes, ecdhSecret);
  var ikm = wpHkdfExpand_(prkKey, keyInfo, 32);

  var salt = optSaltBytes || wpRandomBytes_(16);
  var prk = wpHkdfExtract_(salt, ikm);
  var cek = wpHkdfExpand_(prk, wpUtf8Bytes_('Content-Encoding: aes128gcm\x00'), 16);
  var nonce = wpHkdfExpand_(prk, wpUtf8Bytes_('Content-Encoding: nonce\x00'), 12);

  var padded = wpConcatBytes_(payloadBytes, [0x02]);
  var ciphertext = wpAes128GcmEncrypt_(cek, nonce, padded);

  var rs = 4096;
  var header = wpConcatBytes_(
    salt,
    [(rs >>> 24) & 0xff, (rs >>> 16) & 0xff, (rs >>> 8) & 0xff, rs & 0xff],
    [asPublicBytes.length],
    asPublicBytes
  );
  return wpConcatBytes_(header, ciphertext);
}

// ---------------------------------------------------------------------------
// Push Subscription Storage (PushSubscriptions sheet)
// ---------------------------------------------------------------------------

function ensurePushSubscriptionsSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('PushSubscriptions');
  if (!sheet) {
    if (SCHEMA_READONLY_) return null;
    sheet = ss.insertSheet('PushSubscriptions');
    sheet.getRange(1, 1, 1, PUSH_SUB_HEADERS_.length).setValues([PUSH_SUB_HEADERS_]);
    return sheet;
  }
  if (!SCHEMA_READONLY_) ensureNamedColumns_('PushSubscriptions', PUSH_SUB_HEADERS_);
  return sheet;
}

function validatePushSubscriptionInput_(body) {
  var endpoint = String((body && body.endpoint) || '').trim();
  if (!/^https:\/\//i.test(endpoint) || endpoint.length > 2000) {
    throw fail_('That push subscription endpoint is not valid.', 'bad-request');
  }
  var keys = (body && body.keys) || {};
  var p256dh = String(keys.p256dh || (body && body.p256dh) || '').trim();
  var auth = String(keys.auth || (body && body.auth) || '').trim();
  var pubBytes;
  var authBytes;
  try {
    pubBytes = wpBase64UrlDecode_(p256dh);
    wpParseUncompressedPoint_(pubBytes);
    authBytes = wpBase64UrlDecode_(auth);
  } catch (err) {
    throw fail_('That push subscription key is not valid.', 'bad-request');
  }
  if (authBytes.length !== 16) {
    throw fail_('That push subscription auth secret is not valid.', 'bad-request');
  }
  return {
    endpoint: endpoint,
    p256dh: p256dh,
    auth: auth,
    userAgent: String((body && body.userAgent) || '').trim().slice(0, 300)
  };
}

function savePushSubscription_(body, user) {
  var email = normalizeEmailKey_(user && user.email);
  if (!email) throw fail_('Sign in first.', 'unauthorized');
  var sub = validatePushSubscriptionInput_(body);
  var sheet = ensurePushSubscriptionsSheet_();
  var info = sheetIndex_(sheet);
  var nowIso = now_().toISOString();
  var updatedId = '';
  // Remove stale rows for this endpoint owned by another person, or update our own.
  for (var i = info.data.length - 1; i >= 1; i--) {
    var rowEndpoint = String(info.data[i][info.map.endpoint] || '').trim();
    if (rowEndpoint !== sub.endpoint) continue;
    var rowEmail = normalizeEmailKey_(info.data[i][info.map.email]);
    if (rowEmail === email && !updatedId) {
      writeCell_(info, i, 'p256dh', sub.p256dh);
      writeCell_(info, i, 'auth', sub.auth);
      writeCell_(info, i, 'userAgent', sub.userAgent);
      writeCell_(info, i, 'updatedAt', nowIso);
      updatedId = String(info.data[i][info.map.subId] || '');
    } else {
      sheet.deleteRow(i + 1);
    }
  }
  if (!updatedId) {
    updatedId = Utilities.getUuid();
    appendRowByHeaders_(sheet, {
      subId: updatedId,
      email: email,
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
      userAgent: sub.userAgent,
      createdAt: nowIso,
      updatedAt: nowIso
    });
  }
  return { ok: true, subId: updatedId };
}

function deletePushSubscription_(body, user) {
  var email = normalizeEmailKey_(user && user.email);
  if (!email) throw fail_('Sign in first.', 'unauthorized');
  var endpoint = String((body && body.endpoint) || '').trim();
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('PushSubscriptions');
  if (!sheet) return { ok: true, removed: 0 };
  var info = sheetIndex_(sheet);
  var removed = 0;
  for (var i = info.data.length - 1; i >= 1; i--) {
    var rowEmail = normalizeEmailKey_(info.data[i][info.map.email]);
    if (rowEmail !== email) continue;
    if (endpoint && String(info.data[i][info.map.endpoint] || '').trim() !== endpoint) continue;
    sheet.deleteRow(i + 1);
    removed++;
  }
  return { ok: true, removed: removed };
}

function deletePushSubscriptionByEndpoint_(endpoint) {
  var target = String(endpoint || '').trim();
  if (!target) return 0;
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('PushSubscriptions');
  if (!sheet) return 0;
  var info = sheetIndex_(sheet);
  var removed = 0;
  for (var i = info.data.length - 1; i >= 1; i--) {
    if (String(info.data[i][info.map.endpoint] || '').trim() === target) {
      sheet.deleteRow(i + 1);
      removed++;
    }
  }
  return removed;
}

function listPushSubscriptionsByEmail_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('PushSubscriptions');
  if (!sheet) return {};
  var byEmail = {};
  rowsToObjects_(sheet).forEach(function (row) {
    var email = normalizeEmailKey_(row.email);
    var endpoint = String(row.endpoint || '').trim();
    if (!email || !endpoint || !row.p256dh || !row.auth) return;
    if (!byEmail[email]) byEmail[email] = [];
    byEmail[email].push({
      subId: String(row.subId || ''),
      email: email,
      endpoint: endpoint,
      p256dh: String(row.p256dh || '').trim(),
      auth: String(row.auth || '').trim()
    });
  });
  return byEmail;
}

// ---------------------------------------------------------------------------
// Delivery + To-Do Push Alert Logic
// ---------------------------------------------------------------------------

function sendWebPushToSubscription_(sub, payloadObj, cfg) {
  var config = cfg || getWebPushConfig_();
  if (!config) return { ok: false, skipped: true, reason: 'no-vapid-config' };
  var payloadBytes = wpUtf8Bytes_(JSON.stringify(payloadObj || {}));
  var bodyBytes = encryptWebPushPayload_(
    payloadBytes,
    wpBase64UrlDecode_(sub.p256dh),
    wpBase64UrlDecode_(sub.auth)
  );
  var authHeader = buildVapidAuthHeader_(
    sub.endpoint,
    config.publicKey,
    config.privateKey,
    config.subject,
    Math.floor(now_().getTime() / 1000)
  );
  var res = UrlFetchApp.fetch(sub.endpoint, {
    method: 'post',
    contentType: 'application/octet-stream',
    payload: wpToSignedBytes_(bodyBytes),
    headers: {
      Authorization: authHeader,
      'Content-Encoding': 'aes128gcm',
      TTL: '86400',
      Urgency: 'normal'
    },
    muteHttpExceptions: true
  });
  var code = res && typeof res.getResponseCode === 'function' ? Number(res.getResponseCode()) : 200;
  if (code >= 200 && code < 300) return { ok: true, status: code };
  if (code === 404 || code === 410) return { ok: false, expired: true, status: code };
  return { ok: false, expired: false, status: code };
}

function sendWebPushToEmail_(email, payloadObj, subsByEmail, cfg) {
  var key = normalizeEmailKey_(email);
  var subs = (subsByEmail && subsByEmail[key]) || [];
  if (!subs.length) return { sent: 0, expired: 0, failed: 0 };
  var sent = 0, expired = 0, failed = 0;
  subs.forEach(function (sub) {
    try {
      var res = sendWebPushToSubscription_(sub, payloadObj, cfg);
      if (res.ok) {
        sent++;
      } else if (res.expired) {
        expired++;
        deletePushSubscriptionByEndpoint_(sub.endpoint);
      } else {
        failed++;
      }
    } catch (err) {
      failed++;
    }
  });
  return { sent: sent, expired: expired, failed: failed };
}

function countOpenAssignedTodosForEmail_(allTodos, email) {
  var target = normalizeEmailKey_(email);
  if (!target) return 0;
  var count = 0;
  (allTodos || []).forEach(function (t) {
    if (isClosedTodoStatus_(t.status)) return;
    if (todoAssigneeEmails_(t.assignedTo).indexOf(target) !== -1) count++;
  });
  return count;
}

// Compute the exact UTC ms for YYYY-MM-DD at effectiveTodoDueTime_(rawDueTime)
// in America/Chicago (handles CST/CDT transitions using Utilities.formatDate).
function todoDueTimestampMs_(dueParts, rawDueTime) {
  if (!dueParts || !dueParts.y || !dueParts.m || !dueParts.d) return null;
  var tz = 'America/Chicago';
  var norm = effectiveTodoDueTime_(rawDueTime);
  var hm = norm.split(':');
  var hh = Number(hm[0]) || 0;
  var mm = Number(hm[1]) || 0;
  var targetKey = dueParts.key + ' ' + norm + ':00';
  // Try CST (+6h) then CDT (+5h).
  var guessCst = new Date(Date.UTC(dueParts.y, dueParts.m - 1, dueParts.d, hh + 6, mm, 0));
  if (Utilities.formatDate(guessCst, tz, 'yyyy-MM-dd HH:mm:ss') === targetKey) return guessCst.getTime();
  var guessCdt = new Date(Date.UTC(dueParts.y, dueParts.m - 1, dueParts.d, hh + 5, mm, 0));
  if (Utilities.formatDate(guessCdt, tz, 'yyyy-MM-dd HH:mm:ss') === targetKey) return guessCdt.getTime();
  return guessCst.getTime();
}

function todoIsPastDueNow_(dueParts, rawDueTime, optNow) {
  var dueMs = todoDueTimestampMs_(dueParts, rawDueTime);
  if (dueMs === null) return false;
  var nowMs = (optNow || now_()).getTime();
  return nowMs > dueMs;
}

function chicagoNowHour_() {
  return Number(Utilities.formatDate(now_(), 'America/Chicago', 'H|m').split('|')[0]) || 0;
}

function todoAssignedPushKey_(emails) {
  return (emails || []).slice().sort().join(',');
}

// Called right after assignment/reassignment inside notifyAssignmentDigests_.
// Never throws so it cannot interfere with To-Do saves or email notifications.
function pushTodoAssignedNow_(createdRows) {
  try {
    var cfg = getWebPushConfig_();
    if (!cfg) return { skipped: true, reason: 'no-vapid-config' };
    var subsByEmail = listPushSubscriptionsByEmail_();
    if (!Object.keys(subsByEmail).length) return { skipped: true, reason: 'no-subscriptions' };
    ensureNamedColumns_('Todos', TODO_PUSH_MARKER_COLUMNS_);
    var allTodos = rowsToObjects_(getSheet_('Todos'));
    var sent = 0;
    (createdRows || []).forEach(function (row) {
      if (!row || isClosedTodoStatus_(row.status)) return;
      var emails = todoAssigneeEmails_(row.assignedTo);
      if (!emails.length) return;
      var key = todoAssignedPushKey_(emails);
      var anySent = false;
      var dueParts = parseDueCalendarDay_(row.dueDate);
      var dueText = dueParts ? (' (due ' + formatDueLabel_(dueParts, row.dueTime) + ')') : '';
      emails.forEach(function (email) {
        var badge = countOpenAssignedTodosForEmail_(allTodos, email);
        var res = sendWebPushToEmail_(email, {
          title: 'New To-Do assigned',
          body: (row.title || 'To-Do') + (row.store ? ' — ' + row.store : '') + dueText,
          url: '/#/my-todos?todo=' + encodeURIComponent(String(row.todoId || '')),
          todoId: String(row.todoId || ''),
          tag: 'b6-todo-assigned-' + String(row.todoId || ''),
          badge: badge
        }, subsByEmail, cfg);
        if (res.sent > 0) {
          sent += res.sent;
          anySent = true;
        }
      });
      if (anySent && row.todoId) {
        setTodoFieldById_(row.todoId, 'pushAssignedSentKey', key);
      }
    });
    return { sent: sent };
  } catch (err) {
    return { error: err && err.message ? err.message : String(err) };
  }
}

function sendTodoPushAlerts() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { skipped: true, reason: 'Another push run is in progress.' };
  try {
    beginRequest_();
    try {
      return sendTodoPushAlertsBody_();
    } finally {
      endRequest_();
    }
  } finally {
    try { lock.releaseLock(); } catch (err) {}
  }
}

function sendTodoPushAlertsBody_() {
  var cfg = getWebPushConfig_();
  if (!cfg) return { skipped: true, reason: 'no-vapid-config', sent: 0 };
  var subsByEmail = listPushSubscriptionsByEmail_();
  if (!Object.keys(subsByEmail).length) return { skipped: true, reason: 'no-subscriptions', sent: 0 };
  ensureNamedColumns_('Todos', TODO_MARKER_COLUMNS.concat(TODO_CREATED_COLUMNS).concat(TODO_PUSH_MARKER_COLUMNS_));
  var allTodos = rowsToObjects_(getSheet_('Todos'));
  var nowDate = now_();
  var nowMs = nowDate.getTime();
  var today = calendarTodayParts_();
  var chicagoHour = chicagoNowHour_();
  var sent = 0;
  var expired = 0;
  var failed = 0;
  var overdueByEmail = {};

  allTodos.forEach(function (t) {
    if (isClosedTodoStatus_(t.status)) return;
    var emails = todoAssigneeEmails_(t.assignedTo);
    if (!emails.length) return;
    var subscribedEmails = emails.filter(function (em) { return !!(subsByEmail[em] && subsByEmail[em].length); });
    if (!subscribedEmails.length) return;

    // 1) Catch-up for newly created To-Dos (e.g. from EmailIngest) within last 24h
    var assignKey = todoAssignedPushKey_(emails);
    if (String(t.pushAssignedSentKey || '').trim() !== assignKey) {
      var createdMs = t.createdAt ? new Date(t.createdAt).getTime() : NaN;
      if (isFinite(createdMs) && (nowMs - createdMs) >= 0 && (nowMs - createdMs) <= TODO_PUSH_ASSIGNED_LOOKBACK_MS_) {
        var anyAssignedSent = false;
        var dueP = parseDueCalendarDay_(t.dueDate);
        var dueTxt = dueP ? (' (due ' + formatDueLabel_(dueP, t.dueTime) + ')') : '';
        subscribedEmails.forEach(function (email) {
          var r = sendWebPushToEmail_(email, {
            title: 'New To-Do assigned',
            body: (t.title || 'To-Do') + (t.store ? ' — ' + t.store : '') + dueTxt,
            url: '/#/my-todos?todo=' + encodeURIComponent(String(t.todoId || '')),
            todoId: String(t.todoId || ''),
            tag: 'b6-todo-assigned-' + String(t.todoId || ''),
            badge: countOpenAssignedTodosForEmail_(allTodos, email)
          }, subsByEmail, cfg);
          sent += r.sent; expired += r.expired; failed += r.failed;
          if (r.sent > 0) anyAssignedSent = true;
        });
        if (anyAssignedSent) setTodoFieldById_(t.todoId, 'pushAssignedSentKey', assignKey);
      }
    }

    var dueParts = parseDueCalendarDay_(t.dueDate);
    if (!dueParts) return;
    var dueTimeKey = effectiveTodoDueTime_(t.dueTime);
    var dueStampKey = dueParts.key + '@' + dueTimeKey;
    var dueMs = todoDueTimestampMs_(dueParts, t.dueTime);

    // 2) Past due (exact date + time): once per calendar day (America/Chicago) at or after 9 AM
    if (dueMs !== null && nowMs > dueMs) {
      if (chicagoHour >= TODO_OVERDUE_PUSH_HOUR_ && !markerAlreadySentOn_(t.pushOverdueSentOn, today.key)) {
        subscribedEmails.forEach(function (email) {
          if (!overdueByEmail[email]) overdueByEmail[email] = [];
          overdueByEmail[email].push(t);
        });
      }
      return;
    }

    if (dueMs === null) return;
    var msUntilDue = dueMs - nowMs;
    if (msUntilDue <= 0) return;

    // 3) 1 hour before due (0 < msUntilDue <= 1h)
    if (msUntilDue <= 60 * 60 * 1000) {
      if (String(t.push1hSentDue || '').trim() !== dueStampKey) {
        var any1hSent = false;
        subscribedEmails.forEach(function (email) {
          var r = sendWebPushToEmail_(email, {
            title: 'To-Do due in 1 hour',
            body: (t.title || 'To-Do') + (t.store ? ' — ' + t.store : ''),
            url: '/#/my-todos?todo=' + encodeURIComponent(String(t.todoId || '')),
            todoId: String(t.todoId || ''),
            tag: 'b6-todo-1h-' + String(t.todoId || ''),
            badge: countOpenAssignedTodosForEmail_(allTodos, email)
          }, subsByEmail, cfg);
          sent += r.sent; expired += r.expired; failed += r.failed;
          if (r.sent > 0) any1hSent = true;
        });
        if (any1hSent) setTodoFieldById_(t.todoId, 'push1hSentDue', dueStampKey);
      }
      return;
    }

    // 4) 24 hours before due (1h < msUntilDue <= 24h)
    if (msUntilDue <= 24 * 60 * 60 * 1000) {
      if (String(t.push24hSentDue || '').trim() !== dueStampKey) {
        var any24hSent = false;
        subscribedEmails.forEach(function (email) {
          var r = sendWebPushToEmail_(email, {
            title: 'To-Do due tomorrow',
            body: (t.title || 'To-Do') + (t.store ? ' — ' + t.store : '') + ' — due ' + formatDueLabel_(dueParts, t.dueTime),
            url: '/#/my-todos?todo=' + encodeURIComponent(String(t.todoId || '')),
            todoId: String(t.todoId || ''),
            tag: 'b6-todo-24h-' + String(t.todoId || ''),
            badge: countOpenAssignedTodosForEmail_(allTodos, email)
          }, subsByEmail, cfg);
          sent += r.sent; expired += r.expired; failed += r.failed;
          if (r.sent > 0) any24hSent = true;
        });
        if (any24hSent) setTodoFieldById_(t.todoId, 'push24hSentDue', dueStampKey);
      }
    }
  });

  // Send one clean daily past-due push per person (avoids spamming 10 alerts at 9 AM)
  var markedOverdue = {};
  Object.keys(overdueByEmail).forEach(function (email) {
    var list = overdueByEmail[email];
    var title = list.length === 1
      ? 'Past-due To-Do'
      : (list.length + ' past-due To-Dos');
    var body = list.length === 1
      ? ((list[0].title || 'To-Do') + (list[0].store ? ' — ' + list[0].store : ''))
      : ('Oldest: ' + (list[0].title || 'To-Do') + '. Tap to review Past Due.');
    var url = list.length === 1
      ? ('/#/my-todos?todo=' + encodeURIComponent(String(list[0].todoId || '')))
      : '/#/my-todos?status=past';
    var r = sendWebPushToEmail_(email, {
      title: title,
      body: body,
      url: url,
      todoId: list.length === 1 ? String(list[0].todoId || '') : '',
      tag: 'b6-todo-overdue-' + today.key,
      badge: countOpenAssignedTodosForEmail_(allTodos, email)
    }, subsByEmail, cfg);
    sent += r.sent; expired += r.expired; failed += r.failed;
    if (r.sent > 0) {
      list.forEach(function (t) { markedOverdue[t.todoId] = true; });
    }
  });
  Object.keys(markedOverdue).forEach(function (todoId) {
    setTodoFieldById_(todoId, 'pushOverdueSentOn', today.key);
  });

  return { sent: sent, expired: expired, failed: failed, today: today.key };
}
