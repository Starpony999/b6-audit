// Store iPad mode.
//
// A shared store iPad is set up once by an admin. The backend gives that device
// a secret device token; only its SHA-256 hash is kept (StoreIpads tab).
// On that iPad, staff tap their name with no PIN. The backend only allows that
// when the request carries a valid, unrevoked device token for that store, and
// the session it hands out is marked as a store iPad session, so the backend
// only lets it use Checklists, that person's own To-Dos, and My Schedule.
//
// No new Script Properties are needed. The StoreIpads tab is created the first
// time an admin or Senior Management turns on a store iPad.
//
// Actions:
//   enableStoreIpad   (admin / Senior Management)  { store, label }  -> deviceToken (shown once)
//   listStoreIpads    (admin / Senior Management)                    -> active store iPads they manage
//   revokeStoreIpad   (admin / Senior Management)  { deviceId }      -> kills the token now
//   disableStoreIpad  (admin / Senior Management)  { deviceToken }   -> turns off this device
//   storeIpadStatus   (device) { deviceToken }             -> store for this device
//   storeIpadRoster   (device) { deviceToken }             -> on shift + someone else
//   storeIpadSignIn   (device) { deviceToken, userId }     -> limited session

var STORE_IPAD_SHEET_ = 'StoreIpads';
var STORE_IPAD_HEADERS_ = ['deviceId', 'tokenHash', 'store', 'label', 'enabledAt', 'enabledBy', 'enabledByName', 'revoked', 'revokedAt', 'revokedBy'];
var STORE_IPAD_SESSION_MS_ = 30 * 60 * 1000;
var STORE_IPAD_EARLY_MIN_ = 30;
var STORE_IPAD_LABEL_MAX_ = 60;
var STORE_IPAD_MSG_BAD_DEVICE_ = 'This iPad is no longer set up as a store iPad. Ask an admin.';
var STORE_IPAD_MSG_LIMITED_ = "That isn't available on the store iPad.";

// Actions a store iPad session may use. Everything else is refused.
var STORE_IPAD_ACTIONS_ = {
  me: true,
  logout: true,
  batch: true,
  listLogsToday: true,
  ensureChecklistSheets: true,
  runChecklistReminders: true,
  getLogForm: true,
  submitLog: true,
  openLog: true,
  saveLogJob: true,
  signLogPhoto: true,
  signMediaUpload: true,
  signMediaRead: true,
  listMyTodos: true,
  markTodoDone: true,
  setTodoStatus: true,
  addTodoUpdate: true,
  getMyShifts: true
};

var STORE_IPAD_SESSION_ = null;

function storeIpadRandomToken_() {
  return bytesToBase64_(randomBytes_(32)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function storeIpadSheet_(create) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(STORE_IPAD_SHEET_);
  if (sheet || !create) return sheet;
  sheet = ss.insertSheet(STORE_IPAD_SHEET_);
  sheet.appendRow(STORE_IPAD_HEADERS_);
  return sheet;
}

function storeIpadRows_() {
  var sheet = storeIpadSheet_(false);
  if (!sheet) return [];
  return rowsToObjects_(sheet);
}

function storeIpadFindByToken_(deviceToken) {
  var raw = String(deviceToken || '').trim();
  if (!raw || raw.length > 200) return null;
  var hash = sha256Hex_(raw);
  var rows = storeIpadRows_();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].tokenHash || '') === hash) return rows[i];
  }
  return null;
}

// Rollout list. Until an admin changes it, only Ziggi's Wentzville can have a
// store iPad. Saved in Script Properties as STORE_IPAD_STORES, e.g. "WZ,SPZ".
var STORE_IPAD_STORES_PROP_ = 'STORE_IPAD_STORES';
var STORE_IPAD_DEFAULT_STORES_ = ['WZ'];

function storeIpadEnabledStores_() {
  var raw = '';
  try { raw = String(PropertiesService.getScriptProperties().getProperty(STORE_IPAD_STORES_PROP_) || ''); } catch (err) { raw = ''; }
  if (!raw.trim()) return STORE_IPAD_DEFAULT_STORES_.slice();
  var out = [];
  raw.split(/[,;\s]+/).forEach(function (part) {
    var code = String(part || '').trim().toUpperCase();
    if (PHYSICAL_STORE_CODES.indexOf(code) !== -1 && out.indexOf(code) === -1) out.push(code);
  });
  return PHYSICAL_STORE_CODES.filter(function (code) { return out.indexOf(code) !== -1; });
}

function setStoreIpadStores_(body, user) {
  if (!isAdmin_(user)) throw fail_('Only an admin can choose which stores can use store iPads.', 'forbidden');
  var list = body && body.stores;
  if (!Array.isArray(list)) throw fail_('Pick the stores from the list.', 'bad-request');
  var out = [];
  list.forEach(function (item) {
    var code = String(item || '').trim().toUpperCase();
    if (PHYSICAL_STORE_CODES.indexOf(code) === -1) throw fail_('Unknown store: ' + item + '.', 'bad-store');
    if (out.indexOf(code) === -1) out.push(code);
  });
  if (!out.length) throw fail_('Keep at least one store, or revoke the store iPads instead.', 'bad-request');
  out = PHYSICAL_STORE_CODES.filter(function (code) { return out.indexOf(code) !== -1; });
  PropertiesService.getScriptProperties().setProperty(STORE_IPAD_STORES_PROP_, out.join(','));
  return listStoreIpads_(user);
}

function storeIpadRequireDevice_(deviceToken) {
  var row = storeIpadFindByToken_(deviceToken);
  if (!row || isTruthyActive_(row.revoked)) throw fail_(STORE_IPAD_MSG_BAD_DEVICE_, 'store-ipad-revoked');
  var store = String(row.store || '').trim().toUpperCase();
  if (PHYSICAL_STORE_CODES.indexOf(store) === -1) throw fail_(STORE_IPAD_MSG_BAD_DEVICE_, 'store-ipad-revoked');
  // A store taken off the rollout list stops working until it is added back.
  if (storeIpadEnabledStores_().indexOf(store) === -1) throw fail_(STORE_IPAD_MSG_BAD_DEVICE_, 'store-ipad-revoked');
  return { deviceId: String(row.deviceId || ''), store: store, label: String(row.label || '') };
}

function storeIpadDeviceActive_(deviceId) {
  var id = String(deviceId || '');
  if (!id) return false;
  var rows = storeIpadRows_();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].deviceId || '') === id) return !isTruthyActive_(rows[i].revoked);
  }
  return false;
}

function storeIpadPublic_(row) {
  var store = String(row.store || '').trim().toUpperCase();
  return {
    deviceId: String(row.deviceId || ''),
    label: String(row.label || ''),
    store: store,
    storeName: PHYSICAL_STORE_LABELS[store] || store,
    enabledAt: String(row.enabledAt || ''),
    enabledByName: String(row.enabledByName || '')
  };
}

function storeIpadCleanLabel_(label, store) {
  var text = String(label == null ? '' : label).replace(/\s+/g, ' ').trim();
  if (text.length > STORE_IPAD_LABEL_MAX_) text = text.slice(0, STORE_IPAD_LABEL_MAX_).trim();
  return text || ((PHYSICAL_STORE_LABELS[store] || store) + ' store iPad');
}

// Admins manage every store iPad. Senior Management (the 'gm' store level) can
// manage the store iPads for the stores where they are Senior Management.
function storeIpadManagedStores_(user) {
  if (isAdmin_(user)) return PHYSICAL_STORE_CODES.slice();
  return gmStoreCodes_(user);
}

function requireStoreIpadManager_(user) {
  var stores = storeIpadManagedStores_(user);
  if (!stores.length) throw fail_('Only an admin, or Senior Management for their stores, can manage store iPads.', 'forbidden');
  return stores;
}

function storeIpadAssertStoreAllowed_(stores, store) {
  if (stores.indexOf(store) === -1) throw fail_('You can only manage store iPads for stores where you are Senior Management.', 'forbidden');
}

// ---------- admin ----------

function enableStoreIpad_(body, user) {
  var stores = requireStoreIpadManager_(user);
  var store = assertPhysicalStore_(String((body && body.store) || '').trim().toUpperCase());
  storeIpadAssertStoreAllowed_(stores, store);
  if (storeIpadEnabledStores_().indexOf(store) === -1) {
    throw fail_('Store iPads are not turned on for ' + (PHYSICAL_STORE_LABELS[store] || store) + ' yet.', 'forbidden');
  }
  var label = storeIpadCleanLabel_(body && body.label, store);
  storeIpadSheet_(true);
  var token = storeIpadRandomToken_();
  var deviceId = 'ipad-' + storeIpadRandomToken_().slice(0, 12);
  var enabledAt = now_().toISOString();
  appendRowByHeaders_(storeIpadSheet_(true), {
    deviceId: deviceId,
    tokenHash: sha256Hex_(token),
    store: store,
    label: label,
    enabledAt: enabledAt,
    enabledBy: String(user.userId || ''),
    enabledByName: String(user.name || ''),
    revoked: false
  });
  return {
    ok: true,
    deviceToken: token,
    device: { deviceId: deviceId, label: label, store: store, storeName: PHYSICAL_STORE_LABELS[store] || store, enabledAt: enabledAt }
  };
}

function listStoreIpads_(user) {
  var stores = requireStoreIpadManager_(user);
  var devices = storeIpadRows_().filter(function (row) {
    return String(row.deviceId || '') && !isTruthyActive_(row.revoked) && stores.indexOf(String(row.store || '').trim().toUpperCase()) !== -1;
  }).map(storeIpadPublic_);
  devices.sort(function (a, b) { return String(b.enabledAt).localeCompare(String(a.enabledAt)); });
  var enabled = storeIpadEnabledStores_();
  return {
    ok: true,
    devices: devices,
    stores: stores.filter(function (code) { return enabled.indexOf(code) !== -1; })
      .map(function (code) { return { code: code, name: PHYSICAL_STORE_LABELS[code] || code }; }),
    enabledStores: enabled,
    allStores: PHYSICAL_STORE_CODES.map(function (code) { return { code: code, name: PHYSICAL_STORE_LABELS[code] || code }; }),
    canSetStores: isAdmin_(user)
  };
}

function storeIpadRevokeRow_(match, user) {
  var sheet = storeIpadSheet_(false);
  if (!sheet) return 0;
  var info = sheetIndex_(sheet);
  var count = 0;
  var revokedIds = [];
  for (var i = 1; i < info.data.length; i++) {
    var obj = sessionRecordFromRow_(info, i);
    if (!match(obj) || isTruthyActive_(obj.revoked)) continue;
    writeCell_(info, i, 'revoked', true);
    if (info.map.revokedAt != null) writeCell_(info, i, 'revokedAt', now_().toISOString());
    if (info.map.revokedBy != null) writeCell_(info, i, 'revokedBy', String((user && user.userId) || ''));
    revokedIds.push(String(obj.deviceId || ''));
    count++;
  }
  if (revokedIds.length) storeIpadRevokeSessions_(revokedIds);
  return count;
}

// Sign out anyone still signed in on a revoked iPad.
function storeIpadRevokeSessions_(deviceIds) {
  try {
    ensureSessionsSheet_();
    var info = sheetIndex_(getSheet_('Sessions'));
    if (info.map.kioskDeviceId == null || info.map.revoked == null) return;
    for (var i = 1; i < info.data.length; i++) {
      var id = String(info.data[i][info.map.kioskDeviceId] || '');
      if (id && deviceIds.indexOf(id) !== -1) writeCell_(info, i, 'revoked', true);
    }
    bumpAuthRev_();
  } catch (err) {}
}

function revokeStoreIpad_(body, user) {
  var stores = requireStoreIpadManager_(user);
  var deviceId = String((body && body.deviceId) || '').trim();
  if (!deviceId) throw fail_('Pick a store iPad.', 'bad-request');
  var target = storeIpadRows_().filter(function (row) { return String(row.deviceId || '') === deviceId; })[0];
  if (target) storeIpadAssertStoreAllowed_(stores, String(target.store || '').trim().toUpperCase());
  var count = storeIpadRevokeRow_(function (row) { return String(row.deviceId || '') === deviceId; }, user);
  var listed = listStoreIpads_(user);
  return { ok: true, revoked: count > 0, devices: listed.devices, stores: listed.stores };
}

function disableStoreIpad_(body, user) {
  var stores = requireStoreIpadManager_(user);
  var row = storeIpadFindByToken_(body && body.deviceToken);
  if (!row) return { ok: true, revoked: false };
  storeIpadAssertStoreAllowed_(stores, String(row.store || '').trim().toUpperCase());
  var id = String(row.deviceId || '');
  var count = storeIpadRevokeRow_(function (r) { return String(r.deviceId || '') === id; }, user);
  return { ok: true, revoked: count > 0 };
}

// ---------- device ----------

function storeIpadStatus_(body) {
  var device = storeIpadRequireDevice_(body && body.deviceToken);
  return { ok: true, store: device.store, storeName: PHYSICAL_STORE_LABELS[device.store] || device.store, label: device.label };
}

function storeIpadStaff_(store) {
  return listUsers().filter(function (person) {
    if (!String(person.userId || '')) return false;
    if (!isTruthyActive_(person.active)) return false;
    if (isBotUser_(person)) return false;
    return userCanAccessStore_(person, store);
  }).map(function (person) {
    return {
      userId: String(person.userId || ''),
      name: String(person.name || '').trim() || 'Team member',
      email: String(person.email || '').trim().toLowerCase(),
      admin: isAdmin_(person)
    };
  }).sort(function (a, b) { return a.name.localeCompare(b.name); });
}

// Emails of people on shift at this store right now, or null when this store
// has no schedule connection (Ziggi's until When I Work is added) or the
// schedule can't be read. A shift counts when it ends after now and starts no
// more than 30 minutes from now, so people arriving early are listed too.
function storeIpadOnShiftEmails_(store, now) {
  if (SHIFTS_PR_STORES_.indexOf(store) === -1) {
    // Hook for later: return Ziggi's on-shift emails here once When I Work is connected.
    return null;
  }
  var config = sevenShiftsConfig_();
  if (!config || !config.locations[store]) return null;
  var cacheKey = 'storeipad:onshift:v1:' + store;
  var cached = shiftsCacheGet_(cacheKey);
  if (cached && Array.isArray(cached.emails)) return cached.emails;
  try {
    var locationId = config.locations[store];
    var day = 24 * 60 * 60 * 1000;
    var rows = sevenShiftsList_(config, '/shifts', {
      location_id: locationId,
      'start[gte]': shiftsIso_(new Date(now.getTime() - day)),
      'start[lte]': shiftsIso_(new Date(now.getTime() + day))
    });
    var dir = sevenShiftsDirectory_(config);
    var emails = [];
    rows.forEach(function (s) {
      if (!shiftsIsPublished_(s)) return;
      if (String(s.location_id) !== String(locationId)) return;
      if (s.open === true || s.unassigned === true || !s.user_id) return;
      var start = shiftsParse_(s.start);
      var end = shiftsParse_(s.end);
      if (!start || !end) return;
      if (end.getTime() <= now.getTime()) return;
      if (start.getTime() > now.getTime() + STORE_IPAD_EARLY_MIN_ * 60 * 1000) return;
      var person = dir.users[String(s.user_id)];
      var email = person && person.email ? String(person.email).toLowerCase() : '';
      if (email && emails.indexOf(email) === -1) emails.push(email);
    });
    shiftsCachePut_(cacheKey, { emails: emails }, 60);
    return emails;
  } catch (err) {
    try { console.error('storeIpadRoster: schedule unavailable'); } catch (e) {}
    return null;
  }
}

function storeIpadPublicPerson_(person) {
  return { userId: person.userId, name: person.name };
}

function storeIpadRoster_(body) {
  var device = storeIpadRequireDevice_(body && body.deviceToken);
  var staff = storeIpadStaff_(device.store);
  var emails = storeIpadOnShiftEmails_(device.store, now_());
  var onShift = [];
  var others = [];
  // Admin accounts are never main name buttons; they sit under "Someone else".
  var admins = staff.filter(function (person) { return person.admin; });
  staff = staff.filter(function (person) { return !person.admin; });
  if (emails) {
    staff.forEach(function (person) {
      if (person.email && emails.indexOf(person.email) !== -1) onShift.push(storeIpadPublicPerson_(person));
      else others.push(storeIpadPublicPerson_(person));
    });
  } else {
    onShift = staff.map(storeIpadPublicPerson_);
  }
  admins.forEach(function (person) { others.push(storeIpadPublicPerson_(person)); });
  others.sort(function (a, b) { return a.name.localeCompare(b.name); });
  return {
    ok: true,
    store: device.store,
    storeName: PHYSICAL_STORE_LABELS[device.store] || device.store,
    label: device.label,
    scheduleUsed: !!emails,
    onShift: onShift,
    others: others
  };
}

function storeIpadSignIn_(body) {
  // Server-side gate: no valid, unrevoked device token for a store, no sign-in.
  var device = storeIpadRequireDevice_(body && body.deviceToken);
  var userId = String((body && body.userId) || '').trim();
  var person = userId ? findUserById_(userId) : null;
  if (!person || !isTruthyActive_(person.active) || isBotUser_(person) || !userCanAccessStore_(person, device.store)) {
    throw fail_("That person isn't on this store's list.", 'forbidden');
  }
  var session = issueStoreIpadSession_(person.userId, device);
  var fresh = findUserById_(person.userId) || person;
  return {
    ok: true,
    token: session.token,
    expiresAt: session.expiresAt,
    user: toPublicUser_(fresh),
    stores: listMyStores_(fresh),
    storeIpad: { store: device.store, storeName: PHYSICAL_STORE_LABELS[device.store] || device.store }
  };
}

function issueStoreIpadSession_(userId, device) {
  ensureSessionsSheet_();
  purgeExpiredSessions_();
  var token = storeIpadRandomToken_();
  var created = now_();
  var exp = new Date(created.getTime() + STORE_IPAD_SESSION_MS_);
  appendRowByHeaders_(getSheet_('Sessions'), {
    tokenHash: sha256Hex_(token),
    userId: String(userId),
    expiresAt: exp.toISOString(),
    createdAt: created.toISOString(),
    revoked: false,
    kiosk: true,
    kioskStore: device.store,
    kioskDeviceId: device.deviceId
  });
  return { token: token, expiresAt: exp.toISOString() };
}

// ---------- store iPad sessions ----------

function storeIpadSessionFrom_(rec) {
  if (!rec || !isTruthyActive_(rec.kiosk)) return null;
  return { store: String(rec.kioskStore || ''), deviceId: String(rec.kioskDeviceId || '') };
}

// Called for every signed-in request. Returns the kiosk info or null.
function storeIpadCheckSession_(session, action) {
  var kiosk = storeIpadSessionFrom_(session);
  if (!kiosk) return null;
  if (!storeIpadDeviceActive_(kiosk.deviceId)) throw fail_('Sign in required.', 'unauthorized');
  if (storeIpadEnabledStores_().indexOf(kiosk.store) === -1) throw fail_('Sign in required.', 'unauthorized');
  if (!STORE_IPAD_ACTIONS_[String(action || '')]) throw fail_(STORE_IPAD_MSG_LIMITED_, 'forbidden');
  return kiosk;
}

function storeIpadActive_() {
  return STORE_IPAD_SESSION_;
}

// On the store iPad, To-Dos shows only the ones assigned to that person.
function storeIpadFilterTodos_(result, user) {
  if (!STORE_IPAD_SESSION_ || !result || !Array.isArray(result.todos)) return result;
  var todos = result.todos.filter(function (todo) { return todoHasAssignee_(todo, user && user.email); });
  return Object.assign({}, result, { todos: todos, completedRequests: [] });
}

function storeIpadMePayload_(payload) {
  if (!STORE_IPAD_SESSION_ || !payload) return payload;
  var copy = Object.assign({}, payload);
  copy.storeIpad = { store: STORE_IPAD_SESSION_.store, storeName: PHYSICAL_STORE_LABELS[STORE_IPAD_SESSION_.store] || STORE_IPAD_SESSION_.store };
  copy.actorAdmin = false;
  if (copy.user) {
    copy.user = Object.assign({}, copy.user, { mustChangePassword: false });
  }
  return copy;
}

// Store iPad sessions may use Checklists at the iPad's store even when the
// person's own level (Team Member) does not include Checklists.
function storeIpadGrantsLogs_(store) {
  var kiosk = STORE_IPAD_SESSION_;
  if (!kiosk) return false;
  if (store == null || store === '') return true;
  var code = normalizePhysicalStore_(store);
  return code === kiosk.store;
}
