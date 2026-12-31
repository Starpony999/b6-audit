// My Shifts and Store Schedule: upcoming shifts from a scheduling provider.
//
// Pizza Ranch uses 7shifts today. Ziggi's (When I Work) can be added later by
// writing another provider with the same small interface and returning it from
// scheduleProviderFor_().
//
// Setup (one time, after publishing), in the Apps Script editor:
//   Project Settings > Script Properties, add:
//     SEVENSHIFTS_TOKEN       the 7shifts access token
//     SEVENSHIFTS_COMPANY_ID  the 7shifts company id
//     SEVENSHIFTS_LOCATIONS   JSON of store code to 7shifts location id,
//                             for example {"WPR": <wentzville id>, "CPR": <cottleville id>}
//   Or run setUpSevenShiftsFromEditor_() once after filling in the values in
//   that function in the editor (never commit those values).
// Until the token, company, and at least one location are set, the app shows
// "Shifts aren't set up yet" and makes no outside calls.
//
// Nothing here logs the token, emails, names, or ids.

var SHIFTS_TZ_ = 'America/Chicago';
var SHIFTS_WINDOW_DAYS_ = 14;
var SHIFTS_RESULT_CACHE_SEC_ = 12 * 60;
var SHIFTS_LINK_CACHE_SEC_ = 4 * 60 * 60;
var SHIFTS_MISS_CACHE_SEC_ = 30 * 60;
var SHIFTS_NAMES_CACHE_SEC_ = 6 * 60 * 60;
var SHIFTS_STORE_CACHE_SEC_ = 10 * 60;
var SHIFTS_NOTE_MAX_ = 80;
var SHIFTS_PR_STORES_ = ['WPR', 'CPR'];
var SHIFTS_STORE_NAMES_ = { WPR: 'Pizza Ranch Wentzville', CPR: 'Pizza Ranch Cottleville' };

var SHIFTS_MSG_NOT_CONFIGURED_ = "Shifts aren't set up yet. Check back soon.";
var SHIFTS_MSG_NOT_LINKED_ = "Your 7shifts account isn't linked to this email. Ask your manager.";
var SHIFTS_MSG_ERROR_ = "Shifts couldn't be loaded right now. Try again in a few minutes.";
var SHIFTS_MSG_ROLE_PREVIEW_ = "Shifts aren't shown when previewing a level. View as a person to see their shifts.";
var SHIFTS_MSG_NO_STORE_ACCESS_ = "Only managers and above can see the store schedule.";

// Optional one-time helper. Fill the three values in the editor, run it once,
// then clear the values again so the token is not left in the source.
function setUpSevenShiftsFromEditor_() {
  var token = '';
  var companyId = '';
  var locationsJson = '';
  if (!token || !companyId || !locationsJson) {
    throw new Error('Fill in the token, company id, and locations in setUpSevenShiftsFromEditor_ first.');
  }
  JSON.parse(locationsJson);
  var props = PropertiesService.getScriptProperties();
  props.setProperty('SEVENSHIFTS_TOKEN', String(token).trim());
  props.setProperty('SEVENSHIFTS_COMPANY_ID', String(companyId).trim());
  props.setProperty('SEVENSHIFTS_LOCATIONS', String(locationsJson).trim());
  shiftsClearCache_();
}

function shiftsClearCache_() {
  try { CacheService.getScriptCache().remove('shifts:names:v1'); } catch (err) {}
}

// ---------- config ----------

function sevenShiftsConfig_() {
  var props = PropertiesService.getScriptProperties();
  var token = String(props.getProperty('SEVENSHIFTS_TOKEN') || '').trim();
  var company = String(props.getProperty('SEVENSHIFTS_COMPANY_ID') || '').trim();
  var rawMap = String(props.getProperty('SEVENSHIFTS_LOCATIONS') || '').trim();
  if (!token || !company || !rawMap) return null;
  var parsed;
  try { parsed = JSON.parse(rawMap); } catch (err) { return null; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  var locations = {};
  var byId = {};
  Object.keys(parsed).forEach(function (code) {
    var store = String(code || '').trim().toUpperCase();
    var id = String(parsed[code] == null ? '' : parsed[code]).trim();
    if (SHIFTS_PR_STORES_.indexOf(store) === -1 || !/^\d+$/.test(id)) return;
    locations[store] = id;
    byId[id] = store;
  });
  if (!Object.keys(locations).length) return null;
  return { token: token, company: company, locations: locations, byId: byId };
}

// ---------- provider interface ----------
//
// A provider has:
//   id                                  'sevenshifts' | 'wheniwork'
//   configured()                        boolean
//   myShifts(user, stores, now)         { state, shifts }  state: ok | not-linked
//   storeSchedule(store, from, to, now) { shifts }  shifts include names, for managers
// Each may throw on an outside error; callers turn that into a friendly message.

function scheduleProviderFor_(stores) {
  var ranch = (stores || []).some(function (code) { return SHIFTS_PR_STORES_.indexOf(code) !== -1; });
  if (ranch) return sevenShiftsProvider_();
  // Ziggi's: a When I Work provider would be returned here later.
  return null;
}

function sevenShiftsProvider_() {
  return {
    id: 'sevenshifts',
    configured: function () { return !!sevenShiftsConfig_(); },
    myShifts: function (user, stores, now) { return sevenShiftsMyShifts_(user, stores, now); },
    storeSchedule: function (store, from, to, now) { return sevenShiftsStoreSchedule_(store, from, to, now); }
  };
}

// ---------- HTTP (GET only) ----------

function sevenShiftsGet_(config, path, params) {
  var query = [];
  Object.keys(params || {}).forEach(function (key) {
    if (params[key] == null || params[key] === '') return;
    query.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(params[key])));
  });
  var url = 'https://api.7shifts.com/v2/company/' + encodeURIComponent(config.company) + path + (query.length ? '?' + query.join('&') : '');
  var response;
  try {
    response = UrlFetchApp.fetch(url, {
      method: 'get',
      muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + config.token, Accept: 'application/json' }
    });
  } catch (err) {
    throw new Error('7shifts request failed');
  }
  var code = response.getResponseCode();
  if (code < 200 || code >= 300) throw new Error('7shifts answered ' + code);
  var data;
  try { data = JSON.parse(response.getContentText() || '{}'); } catch (err2) { throw new Error('7shifts answer unreadable'); }
  return data || {};
}

// Follows cursor pagination. Stops after a sane number of pages.
function sevenShiftsList_(config, path, params) {
  var out = [];
  var cursor = '';
  for (var page = 0; page < 20; page++) {
    var p = {};
    Object.keys(params || {}).forEach(function (k) { p[k] = params[k]; });
    p.limit = 500;
    if (cursor) p.cursor = cursor;
    var data = sevenShiftsGet_(config, path, p);
    var rows = data.data && Object.prototype.toString.call(data.data) === '[object Array]' ? data.data : [];
    out = out.concat(rows);
    cursor = data.meta && data.meta.cursor && data.meta.cursor.next ? String(data.meta.cursor.next) : '';
    if (!cursor) break;
  }
  return out;
}

// ---------- cache ----------

function shiftsCacheGet_(key) {
  try {
    var raw = CacheService.getScriptCache().get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) { return null; }
}

function shiftsCachePut_(key, value, seconds) {
  try { CacheService.getScriptCache().put(key, JSON.stringify(value), seconds); } catch (err) {}
}

function shiftsHash_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text || ''));
  return bytes.map(function (b) { var v = (b < 0 ? b + 256 : b).toString(16); return v.length < 2 ? '0' + v : v; }).join('').slice(0, 32);
}

// ---------- time ----------

function shiftsChicago_(date, fmt) {
  return Utilities.formatDate(date, SHIFTS_TZ_, fmt);
}

function shiftsDateKey_(date) {
  return shiftsChicago_(date, 'yyyy-MM-dd');
}

function shiftsHm_(date) {
  var hm = shiftsChicago_(date, 'H|m').split('|');
  var h = Number(hm[0]);
  var m = Number(hm[1]);
  return (h < 10 ? '0' + h : String(h)) + ':' + (m < 10 ? '0' + m : String(m));
}

function shiftsClock_(date) {
  var hm = shiftsChicago_(date, 'H|m').split('|');
  var h = Number(hm[0]);
  var m = Number(hm[1]);
  var suffix = h >= 12 ? 'PM' : 'AM';
  var h12 = h % 12;
  if (h12 === 0) h12 = 12;
  return h12 + ':' + (m < 10 ? '0' + m : String(m)) + ' ' + suffix;
}

function shiftsIso_(date) {
  return Utilities.formatDate(date, 'UTC', 'yyyy-MM-dd HH:mm:ss').replace(' ', 'T') + 'Z';
}

function shiftsParse_(value) {
  var d = new Date(String(value || ''));
  return isNaN(d.getTime()) ? null : d;
}

function shiftsAddDaysKey_(key, days) {
  var parts = String(key).split('-').map(Number);
  var d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days, 12, 0, 0));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
}

function shiftsValidKey_(key) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(key || ''));
}

function shiftsShortNote_(text) {
  var note = String(text || '').replace(/\s+/g, ' ').trim();
  if (note.length > SHIFTS_NOTE_MAX_) note = note.slice(0, SHIFTS_NOTE_MAX_ - 1).trim() + '…';
  return note;
}

function shiftsIsPublished_(shift) {
  if (!shift) return false;
  if (shift.draft === true) return false;
  if (shift.deleted === true || shift.soft_deleted) return false;
  var status = String(shift.publish_status || '').toLowerCase();
  if (status && status !== 'published') return false;
  return true;
}

// ---------- names and roles (cached) ----------

function sevenShiftsDirectory_(config) {
  var cached = shiftsCacheGet_('shifts:names:v1');
  if (cached && cached.users) return cached;
  var users = {};
  sevenShiftsList_(config, '/users', {}).forEach(function (u) {
    if (!u || u.id == null) return;
    var first = String(u.preferred_first_name || u.first_name || '').trim();
    var last = String(u.preferred_last_name || u.last_name || '').trim();
    users[String(u.id)] = {
      name: (first + ' ' + last).trim(),
      email: String(u.email || '').trim().toLowerCase(),
      active: u.active !== false
    };
  });
  var roles = {};
  sevenShiftsList_(config, '/roles', {}).forEach(function (r) {
    if (r && r.id != null) roles[String(r.id)] = String(r.name || '').trim();
  });
  var departments = {};
  sevenShiftsList_(config, '/departments', {}).forEach(function (d) {
    if (d && d.id != null) departments[String(d.id)] = String(d.name || '').trim();
  });
  var dir = { users: users, roles: roles, departments: departments };
  shiftsCachePut_('shifts:names:v1', dir, SHIFTS_NAMES_CACHE_SEC_);
  return dir;
}

function sevenShiftsFindUserId_(config, email) {
  var wanted = String(email || '').trim().toLowerCase();
  if (!wanted) return '';
  var key = 'shifts:link:v1:' + shiftsHash_(wanted);
  var cached = shiftsCacheGet_(key);
  if (cached && typeof cached.id === 'string') return cached.id;
  var dir = sevenShiftsDirectory_(config);
  var found = '';
  Object.keys(dir.users).forEach(function (id) {
    var u = dir.users[id];
    if (u.email !== wanted) return;
    if (u.active && !found) found = id;
  });
  var id = found || '';
  // Only an active 7shifts user counts as linked.
  shiftsCachePut_(key, { id: id }, id ? SHIFTS_LINK_CACHE_SEC_ : SHIFTS_MISS_CACHE_SEC_);
  return id;
}

function shiftsRoleName_(dir, shift) {
  var role = shift.role_id != null ? dir.roles[String(shift.role_id)] : '';
  if (role) return role;
  var dept = shift.department_id != null ? dir.departments[String(shift.department_id)] : '';
  return dept || '';
}

function shiftsGroupName_(dir, shift) {
  var dept = shift.department_id != null ? dir.departments[String(shift.department_id)] : '';
  if (dept) return dept;
  return shiftsRoleName_(dir, shift) || 'Other';
}

// ---------- stores for a user ----------

function shiftsRanchStoresFor_(user) {
  return SHIFTS_PR_STORES_.filter(function (code) { return userCanAccessStore_(user, code); });
}

function shiftsManagedStoresFor_(user) {
  if (isAdmin_(user)) return SHIFTS_PR_STORES_.slice();
  return SHIFTS_PR_STORES_.filter(function (code) {
    var level = String(roleAtStore_(user, code) || '').toLowerCase();
    return (STORE_LEVEL_RANK_[level] || 0) >= STORE_LEVEL_RANK_.manager;
  });
}

function shiftsIsRolePreview_(user) {
  return String(user && user.userId || '') === 'view-as-role';
}

// ---------- my shifts ----------

function sevenShiftsMyShifts_(user, stores, now) {
  var config = sevenShiftsConfig_();
  var id = sevenShiftsFindUserId_(config, user.email);
  if (!id) return { state: 'not-linked', shifts: [] };
  var until = new Date(now.getTime() + SHIFTS_WINDOW_DAYS_ * 24 * 60 * 60 * 1000);
  // end[gte] keeps a shift that is happening right now.
  var rows = sevenShiftsList_(config, '/shifts', {
    user_id: id,
    'end[gte]': shiftsIso_(now),
    'start[lte]': shiftsIso_(until)
  });
  var dir = null;
  var out = [];
  rows.forEach(function (s) {
    if (!shiftsIsPublished_(s)) return;
    if (String(s.user_id || '') !== String(id)) return;
    if (s.open === true && s.unassigned === true) return;
    var store = config.byId[String(s.location_id)];
    if (!store) return;
    var start = shiftsParse_(s.start);
    var end = shiftsParse_(s.end);
    if (!start || !end) return;
    if (end.getTime() < now.getTime() || start.getTime() > until.getTime()) return;
    if (!dir) dir = sevenShiftsDirectory_(config);
    out.push({
      date: shiftsDateKey_(start),
      start: shiftsHm_(start),
      end: shiftsHm_(end),
      startLabel: shiftsClock_(start),
      endLabel: shiftsClock_(end),
      endsNextDay: shiftsDateKey_(end) !== shiftsDateKey_(start),
      location: store,
      role: shiftsRoleName_(dir, s),
      note: shiftsShortNote_(s.notes),
      inProgress: start.getTime() <= now.getTime(),
      _start: start.getTime()
    });
  });
  out.sort(function (a, b) { return a._start - b._start; });
  out.forEach(function (row) { delete row._start; });
  return { state: 'ok', shifts: out };
}

function getMyShifts_(user) {
  var stores = shiftsRanchStoresFor_(user);
  var managed = shiftsManagedStoresFor_(user);
  var base = { ok: true, windowDays: SHIFTS_WINDOW_DAYS_, canSeeStoreSchedule: managed.length > 0, managedStores: managed };
  if (!stores.length && !managed.length) {
    return Object.assign(base, { state: 'not-eligible', shifts: [], canSeeStoreSchedule: false });
  }
  if (shiftsIsRolePreview_(user)) {
    return Object.assign(base, { state: 'preview', shifts: [], message: SHIFTS_MSG_ROLE_PREVIEW_ });
  }
  var provider = scheduleProviderFor_(stores.length ? stores : managed);
  if (!provider || !provider.configured()) {
    return Object.assign(base, { state: 'not-configured', shifts: [], message: SHIFTS_MSG_NOT_CONFIGURED_ });
  }
  var now = now_();
  var cacheKey = 'shifts:mine:v1:' + provider.id + ':' + shiftsHash_(String(user.userId || '') + '|' + String(user.email || '').toLowerCase());
  var cached = shiftsCacheGet_(cacheKey);
  if (cached && cached.state) return Object.assign(base, cached, { cached: true });
  var result;
  try {
    result = provider.myShifts(user, stores, now);
  } catch (err) {
    try { console.error('getMyShifts: ' + (err && err.message ? err.message : 'error')); } catch (e) {}
    return Object.assign(base, { state: 'error', shifts: [], message: SHIFTS_MSG_ERROR_ });
  }
  var payload = { state: result.state, shifts: result.shifts || [], provider: provider.id };
  if (result.state === 'not-linked') payload.message = SHIFTS_MSG_NOT_LINKED_;
  shiftsCachePut_(cacheKey, payload, SHIFTS_RESULT_CACHE_SEC_);
  return Object.assign(base, payload);
}

// ---------- store schedule ----------

function sevenShiftsStoreSchedule_(store, from, to, now) {
  var config = sevenShiftsConfig_();
  var locationId = config.locations[store];
  if (!locationId) throw new Error('store not mapped');
  // Widen by a day on each side, then keep shifts whose Chicago start date is in range.
  var startGte = new Date(from.getTime() - 24 * 60 * 60 * 1000);
  var rows = sevenShiftsList_(config, '/shifts', {
    location_id: locationId,
    'start[gte]': shiftsIso_(startGte),
    'start[lte]': shiftsIso_(to)
  });
  var dir = sevenShiftsDirectory_(config);
  var fromKey = shiftsDateKey_(from);
  var toKey = shiftsDateKey_(new Date(to.getTime() - 1000));
  var out = [];
  rows.forEach(function (s) {
    if (!shiftsIsPublished_(s)) return;
    if (String(s.location_id) !== String(locationId)) return;
    var start = shiftsParse_(s.start);
    var end = shiftsParse_(s.end);
    if (!start || !end) return;
    var key = shiftsDateKey_(start);
    if (key < fromKey || key > toKey) return;
    var open = s.open === true || s.unassigned === true || !s.user_id;
    var person = !open && dir.users[String(s.user_id)] ? dir.users[String(s.user_id)].name : '';
    out.push({
      date: key,
      start: shiftsHm_(start),
      end: shiftsHm_(end),
      startLabel: shiftsClock_(start),
      endLabel: shiftsClock_(end),
      endsNextDay: shiftsDateKey_(end) !== key,
      name: open ? 'Open shift' : (person || 'Team member'),
      open: open,
      role: shiftsRoleName_(dir, s),
      group: shiftsGroupName_(dir, s),
      note: shiftsShortNote_(s.notes),
      _start: start.getTime()
    });
  });
  out.sort(function (a, b) { return a._start - b._start || a.name.localeCompare(b.name); });
  out.forEach(function (row) { delete row._start; });
  return { shifts: out };
}

// Chicago midnight for a date key, as a Date. Uses noon UTC to find the offset safely.
function shiftsChicagoMidnight_(key) {
  var parts = String(key).split('-').map(Number);
  var guess = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  var hm = shiftsChicago_(guess, 'H|m').split('|').map(Number);
  return new Date(guess.getTime() - (hm[0] * 60 + hm[1]) * 60 * 1000);
}

function shiftsWeekStartKey_(key) {
  var parts = String(key).split('-').map(Number);
  var d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  return shiftsAddDaysKey_(key, -d.getUTCDay());
}

function getStoreSchedule_(body, user) {
  var managed = shiftsManagedStoresFor_(user);
  if (!managed.length) throw fail_(SHIFTS_MSG_NO_STORE_ACCESS_, 'forbidden');
  var store = String((body && body.store) || '').trim().toUpperCase();
  if (!store) store = managed[0];
  if (managed.indexOf(store) === -1) throw fail_('You can only see the schedule for your own Pizza Ranch stores.', 'forbidden');
  var view = String((body && body.view) || 'day') === 'week' ? 'week' : 'day';
  var now = now_();
  var today = shiftsDateKey_(now);
  var date = String((body && body.date) || '').trim();
  if (!shiftsValidKey_(date)) date = today;
  var first = view === 'week' ? shiftsWeekStartKey_(date) : date;
  var last = view === 'week' ? shiftsAddDaysKey_(first, 6) : first;
  var base = {
    ok: true,
    store: store,
    storeName: SHIFTS_STORE_NAMES_[store] || store,
    stores: managed.map(function (code) { return { code: code, name: SHIFTS_STORE_NAMES_[code] || code }; }),
    view: view,
    date: date,
    from: first,
    to: last,
    today: today,
    provider: 'sevenshifts'
  };
  var provider = scheduleProviderFor_([store]);
  if (!provider || !provider.configured() || !sevenShiftsConfig_().locations[store]) {
    return Object.assign(base, { state: 'not-configured', shifts: [], message: SHIFTS_MSG_NOT_CONFIGURED_ });
  }
  var cacheKey = 'shifts:store:v1:' + provider.id + ':' + store + ':' + first + ':' + last;
  var cached = shiftsCacheGet_(cacheKey);
  if (cached && cached.shifts) return Object.assign(base, { state: 'ok', shifts: cached.shifts, cached: true });
  try {
    var result = provider.storeSchedule(store, shiftsChicagoMidnight_(first), shiftsChicagoMidnight_(shiftsAddDaysKey_(last, 1)), now);
    shiftsCachePut_(cacheKey, { shifts: result.shifts }, SHIFTS_STORE_CACHE_SEC_);
    return Object.assign(base, { state: 'ok', shifts: result.shifts });
  } catch (err) {
    try { console.error('getStoreSchedule: ' + (err && err.message ? err.message : 'error')); } catch (e) {}
    return Object.assign(base, { state: 'error', shifts: [], message: "The store schedule couldn't be loaded right now. Try again in a few minutes." });
  }
}
