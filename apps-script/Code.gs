/**
 * B6 Audit data service.
 *
 * Paste this whole file into the Apps Script editor as Code.gs.
 * Also paste apps-script/FaqData.gs as FaqData.gs. GitHub Actions clasp push
 * uploads every .gs file in apps-script/, including that FAQ copy.
 * The spreadsheet it is bound to is the database (tabs Users, Templates,
 * Questions, Audits, Answers, Todos, and Sessions created on first login).
 * The logged-out home page reads HomeTips. That tab is created the first
 * time someone opens the page. It has no private columns in the response.
 * Food-safety checklists are separate from scored audits. Setup, a checklist
 * save, or ensureChecklistSheets adds LogTemplates, LogItems, LogEntries,
 * LogAnswers, and LogDigests. New columns go at the end. Opening Checklists
 * only reads today's list; reminder email runs after that paint.
 * Incomplete-checklist emails stay off until an admin turns them on from
 * Builder → Checklists. That switch is an AppSettings row. A missing row
 * means off, so a deploy stops those emails without a sheet edit.
 * Saved report views live on ReportViews. That tab is created the first
 * time someone with Past due access lists, saves, or deletes a view.
 * Each row belongs to one person (owner_email). Views are not shared.
 * To-do progress notes live on TodoUpdates. That tab is created the first
 * time someone lists to-dos or posts an update. Rows are append-only.
 * Feedback notes live on Feedback. That tab is created the first time
 * someone sends feedback. Each note is its own row.
 *
 * Deploy as a web app: Execute as me, Who has access: Anyone.
 * The phone page is the GitHub Pages site. This script only answers JSON.
 *
 * Passwords: PBKDF2-HMAC-SHA256, 5000 rounds, random 16-byte salt.
 * Apps Script has no bcrypt/scrypt/argon2. PBKDF2 is built from
 * Utilities.computeHmacSha256Signature. 5000 rounds is the practical amount
 * inside a web-app request (hundreds of thousands of rounds would time out).
 * The sheet stores salt, passwordHash, and passwordIterations. Never a password.
 * Sessions: random token returned to the phone; only its SHA-256 hash is stored
 * on the Sessions tab, with an expiry. Every call re-reads role, active, and
 * store access from Users. A blank store_roles cell keeps the older role and
 * store columns. A filled cell such as {"WPR":"gm","CPR":"manager"} is the
 * level at each store. Admin still opens every store on that person's store
 * column (the people screen saves an admin as ALL). Login lockout is 8
 * failures, then 15 minutes.
 *
 * Photos/videos: short-lived S3 SigV4 URLs for a private Backblaze B2 bucket.
 * Keys live in Script Properties only. See README for CORS and key capabilities.
 */

var PASSWORD_ITERATIONS = 5000;
var PASSWORD_MIN_LENGTH = 10;
var SESSION_MS = 12 * 60 * 60 * 1000;
var LOGIN_MAX_FAILS = 8;
var LOGIN_LOCK_MS = 15 * 60 * 1000;
var MEDIA_MAX_IMAGE_BYTES = 4 * 1024 * 1024;
var MEDIA_MAX_VIDEO_BYTES = 8 * 1024 * 1024;
var MEDIA_MAX_PER_QUESTION = 5;
var MEDIA_MAX_SIGNATURES = 20;
var MEDIA_PUT_SECONDS = 600;
var MEDIA_GET_SECONDS = 900;
var TODO_DEFAULT_DUE_DAYS = 30;
var TODO_REMINDER_LEAD_DAYS = 7;
var MAX_BODY_CHARS = 200000;
var SALES_DASH_MAX_BODY_CHARS = 500000;
// One admin handbook chunk is about 3 MB of PDF, plus base64 and JSON.
var HANDBOOK_UPLOAD_MAX_BODY_CHARS = 5000000;
var PROP_SALES_DASH_FILE_ID = 'SALES_DASH_FILE_ID';
var PROP_SALES_DASH_INGEST_KEY = 'SALES_DASH_INGEST_KEY';
var GUEST_COMMENTS_SHEET = 'GuestComments';
var SALES_DASH_CACHE_PREFIX = 'salesDash:v1:';
var SALES_DASH_CACHE_CHUNK_SIZE = 80000;
var SALES_DASH_CACHE_TTL_SEC = 600;
var GUEST_COMMENTS_CACHE_KEY = 'guestComments:v2';
var GUEST_COMMENTS_CACHE_TTL_SEC = 300;
var GUEST_COMMENTS_CACHE_MAX_CHARS = 90000;
var GUEST_COMMENTS_HEADERS_ = [
  'commentId',
  'store',
  'date',
  'source',
  'rating',
  'ratingMax',
  'comment',
  'reviewerName',
  'employeeMentioned',
  'sentiment',
  'ingestedAt'
];
var GUEST_COMMENTS_MAX_RETURN = 200;
var GUEST_COMMENTS_TEAM_MAX_PER_STORE = 20;
var GUEST_COMMENTS_LOOKBACK_DAYS = 90;
var INVENTORY_CATALOG_SHEET = 'InventoryCatalog';
var INVENTORY_SESSIONS_SHEET = 'InventorySessions';
var INVENTORY_SETTINGS_SHEET = 'InventorySettings';
var INVENTORY_CACHE_PREFIX_ = 'inventoryCatalog:v1:';
var INVENTORY_MAX_ITEMS_ = 1000;
// One Sheets cell holds 50,000 characters.
var INVENTORY_CELL_CHARS_ = 45000;
var INVENTORY_SNAPSHOT_COLUMNS_ = ['saved1', 'saved2', 'saved3', 'saved4'];
var INVENTORY_LONG_COLUMNS_ = ['countsJson', 'ordersJson'].concat(INVENTORY_SNAPSHOT_COLUMNS_);
var INVENTORY_HEADERS_ = {
  InventoryCatalog: ['store', 'sort', 'area', 'areaName', 'itemNo', 'description', 'packSize', 'price', 'par', 'highlight', 'orderArea', 'updatedAt', 'updatedBy',
    'eachLabel', 'parSyncPending', 'orderSyncPending'],
  InventorySessions: [
    'sessionId', 'store', 'mode', 'status', 'startedAt', 'startedBy', 'startedByName', 'updatedAt', 'updatedBy', 'updatedByName',
    'submittedAt', 'submittedBy', 'submittedByName', 'portalSync', 'revision', 'lastArea', 'itemCount', 'orderCases', 'orderTotal'
  ].concat(INVENTORY_LONG_COLUMNS_),
  InventorySettings: ['store', 'inventoryNote', 'orderNote', 'updatedAt', 'updatedBy']
};
var INVENTORY_MODES_ = { both: true, inventory: true, order: true };
var INVENTORY_RANCH_STORES_ = { WPR: true, CPR: true };
var QUIZ_ATTEMPTS_SHEET = 'QuizAttempts';
// questionIds lets the next quiz bring back missed drinks and lets the team page show how often a question was asked.
var QUIZ_HEADERS_ = ['id', 'userId', 'userName', 'store', 'mode', 'category', 'score', 'total', 'pct', 'passed', 'missedIds', 'completedAt', 'questionIds'];
// A quiz is saved only when every question is right, so a saved quiz is always completed.
var QUIZ_PASS_PCT_ = 100;
var QUIZ_TEAM_DAYS_ = 31;
var QUIZ_OWN_LIMIT_ = 60;
var QUIZ_MAX_QUESTIONS_ = 500;
var QUIZ_MODES_ = { quick: true, category: true, seasonal: true, full: true };
// Same names as CATEGORIES in ziggis-quiz/js/importer.js. tests/ziggis-quiz-app.test.js checks them.
var QUIZ_CATEGORIES_ = ['Syrup Pumps', 'Milk & Fill Lines', 'Shots', 'Steaming & Toppings', 'Hot/Iced/Frozen Builds', 'Ingredients', 'Rules'];
var INVENTORY_DEFAULT_NOTES_ = {
  WPR: { inventoryNote: 'Sunday and end of month', orderNote: 'Sunday and Wednesday' }
};
var VIEW_AS_READONLY_MESSAGE_ = 'You\'re looking at the app as someone else, so this can\'t be saved. Tap Exit to go back to your own account.';
// Reads a preview may make. Keep this identical to VIEW_AS_READ_ACTIONS
// in js/view-as.js. tests/view-as.test.js fails if the two lists drift.
var VIEW_AS_READ_ACTIONS_ = [
  'me',
  'getHome',
  'listViewAsTargets',
  'listTemplatesForStore',
  'listPausedAudits',
  'listMyTodos',
  'listEligibleAssignees',
  'listTodoCreateForm',
  'signMediaRead',
  'getBuilderHome',
  'listBuilderQuestions',
  'getPastDueReport',
  'listReportViews',
  'listUsers',
  'listCertHome',
  'getCertSession',
  'listCertBuilder',
  'listSchedules',
  'listIssues',
  'listEquipment',
  'getEquipment',
  'listLogsToday',
  'getLogForm',
  'openLog',
  'listLogReport',
  'listLogTemplates',
  'getSalesDashboard',
  'getGuestComments',
  'getHomeLayoutConfig',
  'getInventoryHome',
  'getMyShifts',
  'getStoreSchedule',
  'getInventorySession',
  'listInventoryHistory',
  'getZiggisInventory',
  'getZiggisSession',
  'getZiggisOrderJob',
  'getQuizData',
  'getDailyRecap',
  'getDailyRecapStatus',
  'getDailyRecapDue',
  'getSnapshotForm',
  'getSnapshotResults',
  'getFaqData',
  'listNews',
  'getNewsSettings',
  'getRequestAssignmentSettings',
  'getHandbookStatus',
  'getHandbookSettings',
  'getHandbookFile',
  'batch'
];

var PROP_APP_URL = 'APP_URL';
var PROP_BOOTSTRAP = 'BOOTSTRAP_SECRET';
var PROP_B2_KEY_ID = 'B2_KEY_ID';
var PROP_B2_APP_KEY = 'B2_APPLICATION_KEY';
var PROP_B2_BUCKET = 'B2_BUCKET';
var PROP_B2_ENDPOINT = 'B2_ENDPOINT';
var PROP_B2_REGION = 'B2_REGION';

var USER_AUTH_COLUMNS = [
  'passwordHash',
  'salt',
  'passwordIterations',
  'mustChangePassword',
  'failedLoginCount',
  'lockedUntil',
  'last_login_at',
  'store_roles',
  'extraPermissions',
  'removedPermissions'
];
var USER_PROFILE_COLUMNS = ['avatarDataUrl'];
// Never copied into the short people-list cache.
var USER_CREDENTIAL_COLUMNS_ = ['passwordHash', 'salt', 'passwordIterations'];
var USER_HOME_LAYOUT_COLUMNS = ['homeLayoutConfig'];
var HOME_LAYOUT_MAX_CUSTOM_ = 3;
var HOME_LAYOUT_NAME_MAX_ = 40;
var HOME_LAYOUT_WIDGET_IDS_ = {
  salesLabor: true,
  scorecards: true,
  summaryTiles: true,
  checklists: true,
  weekTodos: true,
  audits: true,
  pastDue: true,
  quickActions: true,
  recentActivity: true,
  certifications: true,
  alertFeed: true,
  shortcuts: true,
  links: true,
  myShifts: true
};
var HOME_LAYOUT_COLUMNS_ = { half: true, one: true, two: true, left: true, right: true, full: true };
var HOME_LAYOUT_PINNED_WIDGETS_ = { salesLabor: true };
var HOME_LAYOUT_STARTERS_ = { scratch: true, today: true, launcher: true, feed: true, scorecard: true };
var HOME_LAYOUT_RESERVED_IDS_ = { scorecard: true, today: true, launcher: true, feed: true, scratch: true };
var AVATAR_MAX_CHARS = 48000;
var TODO_MARKER_COLUMNS = [
  'assignmentNotifiedAt',
  'reminderDueSoonSentOn',
  'reminderDueDaySentOn',
  'due_date_locked',
  'cantDoReason',
  'dueTime'
];
var CANT_DO_MIN_CHARS_ = 50;
var CANT_DO_MAX_CHARS_ = 2000;
var TODO_CREATED_COLUMNS = [
  'created_by',
  'created_by_name'
];

var PHYSICAL_STORE_CODES = ['WPR', 'CPR', 'WZ', 'SPZ'];
var PHYSICAL_STORE_LABELS = {
  WPR: 'Pizza Ranch Wentzville',
  CPR: 'Pizza Ranch Cottleville',
  WZ: "Ziggi's Coffee Wentzville",
  SPZ: "Ziggi's Coffee St. Peters"
};
var TEMPLATE_SCOPE_ALL = 'ALL';
var TEMPLATE_SCOPE_RANCH = 'RANCH';
var TEMPLATE_SCOPE_ZIGGIS = 'ZIGGIS';
var RANCH_STORES = ['WPR', 'CPR'];
var ZIGGIS_STORES = ['WZ', 'SPZ'];
var TODO_RULE_OFF = 'OFF';
var YESNO_FULL_DEFAULT = 'yes';
var DUMMY_SALT_B64 = 'AAAAAAAAAAAAAAAAAAAAAA==';
var DUMMY_EXPECTED_B64 = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

/** Tests set this to a date string or ms. Leave null in production. */
var B6_TEST_NOW = null;

function now_() {
  if (B6_TEST_NOW) return new Date(B6_TEST_NOW);
  return new Date();
}

function fail_(message, code) {
  var err = new Error(message);
  err.code = code || 'error';
  return err;
}

function doGet() {
  return respond_({
    ok: true,
    service: 'b6-audit',
    message: 'B6 Audit data service. The app page is on GitHub Pages. Send POST JSON with an action name.'
  });
}

function doPost(e) {
  var body = {};
  try {
    var raw = (e && e.postData && e.postData.contents) || '';
    var maxChars = (raw.indexOf('"ingestSalesDashboard"') !== -1 || raw.indexOf('"ingestGuestComments"') !== -1) ? SALES_DASH_MAX_BODY_CHARS : MAX_BODY_CHARS;
    if (raw.indexOf('"uploadHandbookChunk"') !== -1) maxChars = HANDBOOK_UPLOAD_MAX_BODY_CHARS;
    if (raw.length > maxChars) {
      return respond_({ ok: false, error: 'too-large', message: 'That request was too large.' });
    }
    body = raw ? JSON.parse(raw) : {};
  } catch (err) {
    return respond_({ ok: false, error: 'bad-json', message: 'The app sent something this script could not read.' });
  }
  beginRequest_();
  try {
    var action = String((body && body.action) || '').trim();
    // Reads do not take the script lock. One slow page used to hold that lock
    // for the whole spreadsheet, so every other open tab waited 20 seconds and
    // then came back as "The app is busy." Writes still take the lock.
    if (isReadAction_(action) || (action === 'addZiggisReceived' && body.dryRun === true)) {
      // Only Home and "who am I" skip setup writes; other reads still seed as before.
      // Every read skips setup writes (creating tabs, adding columns, seeding).
      SCHEMA_READONLY_ = true;
      return respond_(dispatch_(body || {}));
    }
    ZIG_WEBHOOKS_ = [];
    var written = withLock_(function () { return dispatch_(body || {}); });
    if (ZIG_WEBHOOKS_.length) zigFlushWebhooks_();
    // Any successful save changes what Home shows, so older cached Home
    // answers stop matching. Signing in or out does not change Home data.
    // Neither does a count being typed in, which saves every few seconds, or a quiz score.
    if (action !== 'login' && action !== 'logout' && action !== 'saveInventoryDraft' && action !== 'saveZiggisDraft' && action !== 'refreshInventory' && action !== 'saveQuizAttempt' && action !== 'saveDailyRecapNotes' && action !== 'saveDailyRecapVariance' && action !== 'submitSnapshot' && action !== 'savePushSubscription' && action !== 'deletePushSubscription' && (!written || written.ok !== false)) bumpHomeCacheRev_();
    return respond_(written);
  } catch (err) {
    if (err && err.code) return respond_(publicError_(err));
    var message = 'The app sent something this script could not read.';
    if (err && err.message && String(err.message).indexOf('busy') !== -1) {
      message = err.message;
    }
    return respond_({ ok: false, error: 'bad-json', message: message });
  } finally {
    endRequest_();
  }
}

function respond_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Several page reads in one request. Each item goes through the same
// permission checks as a single call, and password fields stay off the answer.
function batchReads_(body) {
  var reads = body && body.reads;
  if (!reads || Object.prototype.toString.call(reads) !== '[object Array]' || !reads.length) {
    throw fail_('Pick at least one read.', 'bad-request');
  }
  if (reads.length > 8) throw fail_('That batch is too large.', 'bad-request');
  var results = [];
  for (var i = 0; i < reads.length; i++) {
    var item = reads[i] || {};
    var sub = String(item.action || '').trim();
    if (!sub || sub === 'batch' || !isReadAction_(sub)) {
      results.push({ ok: false, error: 'bad-request', message: 'A batch can only run reads.' });
      continue;
    }
    var subBody = {};
    Object.keys(body || {}).forEach(function (key) {
      if (key !== 'reads' && key !== 'action') subBody[key] = body[key];
    });
    Object.keys(item).forEach(function (key) {
      if (key !== 'token' && key !== 'viewAs') subBody[key] = item[key];
    });
    subBody.action = sub;
    subBody.token = body.token;
    if (body.viewAs) subBody.viewAs = body.viewAs;
    results.push(dispatch_(subBody));
  }
  return { ok: true, results: results };
}

function publicError_(err) {
  var message = (err && err.message) ? String(err.message) : 'Something went wrong.';
  var code = (err && err.code) ? String(err.code) : 'error';
  try { console.error(code + ': ' + message); } catch (e) {}
  return { ok: false, error: code, message: message };
}

// Page loads, lists, and "who am I" are reads. Saving, deleting, signing in,
// and the checklist reminder pass are writes. listLogsToday is a read: it
// only returns today's list. Reminders run on runChecklistReminders and the
// daily job, so opening Checklists does not wait on email or overdue scans.
var READ_ACTIONS_ = {
  ping: true,
  listHomeTips: true,
  me: true,
  getHome: true,
  listViewAsTargets: true,
  listTemplatesForStore: true,
  listSavedAudits: true,
  listEligibleAssignees: true,
  listTodoCreateForm: true,
  listMyTodos: true,
  signMediaRead: true,
  getBuilderHome: true,
  listBuilderQuestions: true,
  getPastDueReport: true,
  listReportViews: true,
  listUsers: true,
  listCertHome: true,
  getCertSession: true,
  listCertBuilder: true,
  listSchedules: true,
  // Listing paused audits no longer deletes expired ones (that happens on
  // pause, resume, and the reminder job), so it is a plain read.
  listPausedAudits: true,
  listLogsToday: true,
  listTodoReassignChoices: true,
  listIssues: true,
  listEquipment: true,
  getEquipment: true,
  getLogForm: true,
  openLog: true,
  listLogReport: true,
  listLogTemplates: true,
  getSalesDashboard: true,
  getGuestComments: true,
  getHomeLayoutConfig: true,
  getInventoryHome: true,
  getMyShifts: true,
  storeIpadStatus: true,
  storeIpadRoster: true,
  listStoreIpads: true,
  getStoreSchedule: true,
  getInventorySession: true,
  listInventoryHistory: true,
  getZiggisInventory: true,
  getZiggisSession: true,
  getZiggisOrderJob: true,
  getZiggisWorkerCatalog: true,
  getZiggisOpenSession: true,
  getQuizData: true,
  getDailyRecap: true,
  getDailyRecapStatus: true,
  getDailyRecapDue: true,
  getDailyRecapClosingTimes: true,
  getSnapshotForm: true,
  getSnapshotResults: true,
  getFaqData: true,
  listNews: true,
  getNewsSettings: true,
  getRequestAssignmentSettings: true,
  getHandbookStatus: true,
  getHandbookSettings: true,
  getHandbookFile: true,
  batch: true
};

function isReadAction_(action) {
  var name = String(action || '').trim();
  if (!name) return true;
  return !!READ_ACTIONS_[name];
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
  } catch (err) {
    throw fail_('The app is busy. Wait a moment and try again.', 'busy');
  }
  try {
    return fn();
  } finally {
    // Commit row deletes before the lock drops. The next list read used to
    // start while those deletes were still settling, and that read sat there
    // until the spreadsheet finished (the list page stayed on Loading).
    try {
      if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) SpreadsheetApp.flush();
    } catch (e1) {}
    try { lock.releaseLock(); } catch (e2) {}
  }
}

// One web request reads the same tab many times (home, certifications).
// Remember the values until the request ends, and drop them after a write.
var SS_CACHE_ = null;
var ROW_CACHE_ = null;
var CERT_READY_ = false;
var VIEW_AS_ACTIVE_ = false;
// Read actions never create tabs, add columns, or seed rows. A missing tab
// reads as empty instead, and the next write or setup action creates it.
var SCHEMA_READONLY_ = false;

function beginRequest_() {
  STORE_IPAD_SESSION_ = null;
  SS_CACHE_ = null;
  ROW_CACHE_ = {};
  TABLE_MEMO_ = null;
  DIRTY_TABLES_ = {};
  SESSION_MEMO_ = null;
  CERT_READY_ = false;
  VIEW_AS_ACTIVE_ = false;
  SCHEMA_READONLY_ = false;
}

function endRequest_() {
  SS_CACHE_ = null;
  ROW_CACHE_ = null;
  TABLE_MEMO_ = null;
  DIRTY_TABLES_ = null;
  SESSION_MEMO_ = null;
  CERT_READY_ = false;
  VIEW_AS_ACTIVE_ = false;
  SCHEMA_READONLY_ = false;
}

function activeSpreadsheet_() {
  if (SS_CACHE_) return SS_CACHE_;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ROW_CACHE_) SS_CACHE_ = ss;
  return ss;
}

function forgetSheet_(name) {
  if (name) {
    if (!DIRTY_TABLES_) DIRTY_TABLES_ = {};
    DIRTY_TABLES_[name] = true;
    if (TABLE_MEMO_) delete TABLE_MEMO_[name];
  }
  if (!ROW_CACHE_) return;
  var prefix = String(name || '') + '|';
  Object.keys(ROW_CACHE_).forEach(function (key) {
    if (!name || key.indexOf(prefix) === 0) delete ROW_CACHE_[key];
  });
}

function deleteSheetRow_(sheet, rowNumber) {
  var remove = sheet.deleteRow;
  remove.call(sheet, rowNumber);
  try { forgetSheet_(sheet.getName()); } catch (err) {}
}

function dispatch_(body) {
  var action = String(body.action || '').trim();
  try {
    if (!action || action === 'ping') {
      return {
        ok: true,
        service: 'b6-audit',
        message: 'B6 Audit data service is running.'
      };
    }
    if (action === 'login') return login_(body);
    if (action === 'bootstrapAdmin') return bootstrapAdmin_(body);
    if (action === 'logout') return logout_(body);
    if (action === 'requestPasswordReset') return requestPasswordReset_(body);
    // Store iPad: these use the device token, not a person's sign-in.
    if (action === 'storeIpadStatus') return storeIpadStatus_(body);
    if (action === 'storeIpadRoster') return storeIpadRoster_(body);
    if (action === 'storeIpadSignIn') return storeIpadSignIn_(body);
    if (action === 'completePasswordReset') return completePasswordReset_(body);
    if (action === 'listHomeTips') return listHomeTips_();
    // Server-to-server: the Bills backend asks for the people who can use Bills.
    if (action === 'billsDirectory') return billsDirectory_(body);
    if (action === 'billsCarryMobile') return billsCarryMobile_(body);
    if (action === 'ingestSalesDashboard') return ingestSalesDashboard_(body);
    if (action === 'ingestGuestComments') return ingestGuestComments_(body);
    if (body.workerKey !== undefined && /^(claimZiggisOrderJob|completeZiggisOrderJob|saveZiggisFeed|getZiggisWorkerCatalog|addZiggisReceived|getZiggisOpenSession)$/.test(action)) return zigWorkerDispatch_(action, body);

    var realUser = requireUser_(body);
    STORE_IPAD_SESSION_ = storeIpadCheckSession_(realUser.__storeIpadSession, action);
    try { delete realUser.__storeIpadSession; } catch (kioskErr) {}
    var viewAs = resolveViewAs_(body, realUser);
    if (viewAs && viewAsReadActions_().indexOf(action) === -1) {
      throw fail_(VIEW_AS_READONLY_MESSAGE_, 'view-as-readonly');
    }
    var user = viewAs ? viewAs.user : realUser;
    VIEW_AS_ACTIVE_ = !!viewAs;
    if (action === 'batch') return batchReads_(body);
    if (action === 'me') return storeIpadMePayload_(meFor_(realUser, user, viewAs));
    if (action === 'enableStoreIpad') return enableStoreIpad_(body, realUser);
    if (action === 'listStoreIpads') return listStoreIpads_(realUser);
    if (action === 'revokeStoreIpad') return revokeStoreIpad_(body, realUser);
    if (action === 'disableStoreIpad') return disableStoreIpad_(body, realUser);
    if (action === 'setStoreIpadStores') return setStoreIpadStores_(body, realUser);
    // Any signed-in person can read the FAQ, including someone who still
    // needs a new password or a profile photo. The page used to open after
    // "me", which is allowed at this same point.
    if (action === 'getFaqData') return getFaqData_(realUser, user, viewAs);
    if (action === 'listNews') return listNews_(body, user);
    if (action === 'getNewsSettings') return getNewsSettings_(user);
    if (action === 'markNewsRead') return markNewsRead_(body, user);
    if (action === 'hideNewsArticle') return hideNewsArticle_(body, user);
    if (action === 'deleteNewsArticle') return deleteNewsArticle_(body, user);
    if (action === 'updateNewsExpiry') return updateNewsExpiry_(body, user);
    if (action === 'setNewsSettings') return setNewsSettings_(body, user);
    if (action === 'getRequestAssignmentSettings') return getRequestAssignmentSettings_(user);
    if (action === 'setRequestAssignmentSettings') return setRequestAssignmentSettings_(body, user);
    if (action === 'getHandbookStatus') return getHandbookStatus_(user);
    if (action === 'getHandbookSettings') return getHandbookSettings_(user);
    if (action === 'setHandbook') return setHandbook_(body, user);
    if (action === 'startHandbookUpload') return startHandbookUpload_(body, user);
    if (action === 'uploadHandbookChunk') return uploadHandbookChunk_(body, user);
    if (action === 'finishHandbookUpload') return finishHandbookUpload_(body, user);
    if (action === 'abortHandbookUpload') return abortHandbookUpload_(body, user);
    if (action === 'getHandbookFile') return getHandbookFile_(body, user);
    if (action === 'getHome') return getHome_(user);
    if (action === 'getHomeLayoutConfig') return getHomeLayoutConfig_(realUser);
    if (action === 'changeOwnPassword') return changeOwnPassword_(body, realUser);

    if (!STORE_IPAD_SESSION_ && isTruthyActive_(realUser.mustChangePassword)) {
      throw fail_('Choose a new password before continuing.', 'must-change-password');
    }

    if (action === 'listViewAsTargets') return listViewAsTargets_(realUser);

    if (action === 'setProfilePhoto') return setProfilePhoto_(body, user);
    if (action === 'setOwnMobile') return setOwnMobile_(body, user);

    // A preview uses the other person's permissions, but it does not make
    // them add a photo or change a password. The signed-in admin already passed those steps.
    if (!viewAs && !STORE_IPAD_SESSION_ && !hasProfilePhoto_(realUser)) {
      throw fail_('Add your profile photo before continuing.', 'needs-profile-photo');
    }

    if (action === 'saveHomeLayoutConfig') return saveHomeLayoutConfig_(body, realUser);
    if (action === 'submitFeedback') return submitFeedback_(body, user);
    if (action === 'submitTeamMemberTuesday') return submitTeamMemberTuesday_(body, user);
    if (action === 'getSalesDashboard') return getSalesDashboard_(user, body);
    if (action === 'getGuestComments') return getGuestComments_(user);
    if (action === 'getMyShifts') return getMyShifts_(user);
    if (action === 'getStoreSchedule') return getStoreSchedule_(body, user);

    if (action === 'listTemplatesForStore') return listTemplatesForStore_(body, requireCapability_(user, 'audits'));
    if (action === 'beginAudit') return beginAudit_(body, requireCapability_(user, 'audits'));
    if (action === 'pauseAudit') return pauseAudit_(body, requireCapability_(user, 'audits'));
    if (action === 'resumePausedAudit') return resumePausedAudit_(body, requireCapability_(user, 'audits'));
    if (action === 'listPausedAudits') return listPausedAudits_(body, requireCapability_(user, 'audits'));
    if (action === 'deletePausedAudit') return deletePausedAudit_(body, requireCapability_(user, 'audits'));
    if (action === 'listSavedAudits') return listSavedAudits_(body, requireAdmin_(user));
    if (action === 'deleteAudit') return deleteAudit_(body, requireAdmin_(user));
    if (action === 'submitAuditAnswers') return submitAudit_(body, requireCapability_(user, 'audits'));
    if (action === 'listEligibleAssignees') return listAssignees_(body, requireCapability_(user, 'audits'));
    if (action === 'createTodosFromReview') return createTodos_(body, requireCapability_(user, 'audits'));
    if (action === 'listTodoCreateForm') return listTodoCreateForm_(requireCapability_(user, 'todos'));
    if (action === 'createStandaloneTodo') return createStandaloneTodo_(body, requireCapability_(user, 'todos'));
    if (action === 'listMyTodos') return storeIpadFilterTodos_({ ok: true, todos: listMyTodos_(user), completedRequests: listCompletedRequestTodos_(user) }, user);
    if (action === 'updateTodoDueDate') return updateDue_(body, user);
    if (action === 'markTodoDone') return markDone_(body, user);
    if (action === 'setTodoStatus') return setTodoStatus_(body, user);
    if (action === 'addTodoUpdate') return addTodoUpdate_(body, user);
    if (action === 'listTodoReassignChoices') return listTodoReassignChoices_(body, user);
    if (action === 'reassignTodo') return reassignTodo_(body, user);
    if (action === 'savePushSubscription') return savePushSubscription_(body, realUser);
    if (action === 'deletePushSubscription') return deletePushSubscription_(body, realUser);
    if (action === 'signMediaUpload') return signUpload_(body, requireCapability_(user, 'audits'));
    if (action === 'signMediaRead') return signRead_(body, user);

    if (action === 'getBuilderHome') return builderHome_(requireCapability_(user, 'builder'));
    if (action === 'ensureSchema') return ensureSchema_(requireCapability_(user, 'builder'));
    if (action === 'createTemplate') return createTemplateAction_(body, requireCapability_(user, 'builder'));
    if (action === 'updateTemplateMeta') return updateMeta_(body, requireCapability_(user, 'builder'));
    if (action === 'listBuilderQuestions') return listBuilderQs_(body, requireCapability_(user, 'builder'));
    if (action === 'addBuilderQuestion') return addBuilderQ_(body, requireCapability_(user, 'builder'));
    if (action === 'updateBuilderQuestion') return updateBuilderQ_(body, requireCapability_(user, 'builder'));
    if (action === 'saveAllBuilderTemplate') return saveAll_(body, requireCapability_(user, 'builder'));
    if (action === 'getPastDueReport') return pastDue_(requireCapability_(user, 'pastdue'));
    if (action === 'exportReportsSheet') return exportReportsSheet_(body, requireCapability_(user, 'pastdue'));
    if (action === 'listReportViews') return listReportViews_(requireCapability_(user, 'pastdue'));
    if (action === 'saveReportView') return saveReportView_(body, requireCapability_(user, 'pastdue'));
    if (action === 'deleteReportView') return deleteReportView_(body, requireCapability_(user, 'pastdue'));
    if (action === 'listUsers') {
      var editor = requireUserEditor_(user);
      if (!SCHEMA_READONLY_) ensureNamedColumns_('Users', USER_AUTH_COLUMNS);
      return { ok: true, users: listUsersWithAvatars_().map(toListedUser_), editor: editorPayload_(editor) };
    }
    if (action === 'addUser') return addUserAction_(body, requireUserEditor_(user));
    if (action === 'updateUser') return updateUserAction_(body, requireUserEditor_(user));
    if (action === 'resetUserPassword') return resetPassword_(body, requireUserEditor_(user));
    if (action === 'resendUserInvite') return resendUserInvite_(body, requireUserEditor_(user));
    if (action === 'setUserActive') return setActive_(body, requireUserEditor_(user));
    if (action === 'deleteUser') return deleteUser_(body, requireAdmin_(user));
    if (action === 'deleteTodo') return deleteTodo_(body, requireAdmin_(user));

    if (action === 'listCertHome') return listCertHome_(requireCapability_(user, 'certs'));
    if (action === 'startCertSession') return startCertSession_(body, requireCapability_(user, 'certs'));
    if (action === 'getCertSession') return getCertSession_(body, requireCapability_(user, 'certs'));
    if (action === 'submitCertAttempt') return submitCertAttempt_(body, requireCapability_(user, 'certs'));
    if (action === 'overrideCertPass') return overrideCertPass_(body, requireCapability_(user, 'certs.override'));
    if (action === 'exportCertDoc') return exportCertDoc_(body, requireCapability_(user, 'certs.export'));
    if (action === 'reportCertQuestion') return reportCertQuestion_(body, requireCapability_(user, 'certs'));
    if (action === 'resolveCertReport') return resolveCertReport_(body, requireCapability_(user, 'certs.edit'));
    if (action === 'deleteCertSession') return deleteCertSession_(body, requireAdmin_(user));
    if (action === 'deleteCertReport') return deleteCertReport_(body, requireAdmin_(user));
    if (action === 'importLegacyCertifications') return importLegacyCertifications_(requireCapability_(user, 'certs.edit'));
    if (action === 'listCertBuilder') return listCertBuilder_(requireCapability_(user, 'certs.edit'));
    if (action === 'saveCertTemplate') return saveCertTemplate_(body, requireCapability_(user, 'certs.edit'));
    if (action === 'saveCertQuestions') return saveCertQuestions_(body, requireCapability_(user, 'certs.edit'));

    if (action === 'listSchedules') return listSchedules_(requireCapability_(user, 'todos'));
    if (action === 'saveSchedule') return saveSchedule_(body, requireCapability_(user, 'todos'));
    if (action === 'setScheduleActive') return setScheduleActive_(body, requireCapability_(user, 'todos'));
    if (action === 'deleteSchedule') return deleteSchedule_(body, requireCapability_(user, 'todos'));
    if (action === 'generateSchedules') return generateSchedules_(body, requireCapability_(user, 'todos'));

    if (action === 'listIssues') return listIssues_(body, user);
    if (action === 'createIssue') return createIssue_(body, user);
    if (action === 'updateIssue') return updateIssue_(body, user);
    if (action === 'issueToTodo') return issueToTodo_(body, requireCapability_(user, 'issues'));
    if (action === 'listEquipment') return listEquipment_(body, user);
    if (action === 'saveEquipment') return saveEquipment_(body, requireCapability_(user, 'issues'));
    if (action === 'getEquipment') return getEquipment_(body, user);
    if (action === 'deleteIssue') return deleteIssue_(body, requireAdmin_(user));
    if (action === 'deleteEquipment') return deleteEquipment_(body, requireAdmin_(user));
    if (action === 'signIssuePhoto') return signIssuePhoto_(body, user);

    if (action === 'listLogsToday') return logDecorateToday_(listLogsToday_(body, requireCapability_(user, 'logs')), user);
    if (action === 'ensureChecklistSheets') return ensureChecklistSheets_(requireCapability_(user, 'logs'));
    if (action === 'runChecklistReminders') return runChecklistReminders_(requireCapability_(user, 'logs'));
    if (action === 'getLogForm') return getLogForm_(body, requireCapability_(user, 'logs'));
    if (action === 'submitLog') return submitLog_(body, requireCapability_(user, 'logs'));
    if (action === 'openLog') return openLog_(body, requireCapability_(user, 'logs'));
    if (action === 'listLogReport') return logDecorateReport_(listLogReport_(body, requireCapability_(user, 'logs.report')), user, body);
    if (action === 'saveLogJob') return saveLogJob_(body, requireCapability_(user, 'logs'));
    if (action === 'resolveLogFollowUp') return resolveLogFollowUp_(body, requireCapability_(user, 'logs.report'));
    if (action === 'listLogTemplates') return listLogTemplates_(requireCapability_(user, 'logs.edit'));
    if (action === 'setIncompleteChecklistEmails') return setIncompleteChecklistEmails_(body, requireAdmin_(user));
    if (action === 'saveLogTemplate') return saveLogTemplate_(body, requireCapability_(user, 'logs.edit'));
    if (action === 'signLogPhoto') return signLogPhoto_(body, requireCapability_(user, 'logs'));
    if (action === 'deleteLogEntry') return deleteLogEntry_(body, requireAdmin_(user));

    if (action === 'getQuizData') return getQuizData_(user);
    if (action === 'saveQuizAttempt') return saveQuizAttempt_(body, user);
    if (action === 'getInventoryHome') return getInventoryHome_(body, requireCapability_(user, 'inventory'));
    if (action === 'getInventorySession') return getInventorySession_(body, requireCapability_(user, 'inventory'));
    if (action === 'listInventoryHistory') return listInventoryHistory_(body, requireCapability_(user, 'inventory'));
    if (action === 'saveInventoryDraft') return saveInventoryDraft_(body, requireCapability_(user, 'inventory'));
    if (action === 'submitInventorySession') return submitInventorySession_(body, requireCapability_(user, 'inventory'));
    if (action === 'importInventoryCatalog') return importInventoryCatalog_(body, requireAdmin_(user));
    if (action === 'updateInventoryItem') return updateInventoryItem_(body, requireCapability_(user, 'inventory'));
    if (action === 'saveInventoryShelfOrder') return saveInventoryShelfOrder_(body, requireCapability_(user, 'inventory'));
    if (action === 'saveInventorySettings') return saveInventorySettings_(body, requireAdmin_(user));
    if (action === 'refreshInventory') return refreshInventory_(body, requireCapability_(user, 'inventory'));
    if (action === 'getZiggisInventory') return getZiggisInventory_(body, requireCapability_(user, 'inventory'));
    if (action === 'getZiggisSession') return getZiggisSession_(body, requireCapability_(user, 'inventory'));
    if (action === 'saveZiggisDraft') return saveZiggisDraft_(body, requireCapability_(user, 'inventory'));
    if (action === 'submitZiggisSession') return submitZiggisSession_(body, requireCapability_(user, 'inventory'));
    if (action === 'saveZiggisSettings') return saveZiggisSettings_(body, requireCapability_(user, 'inventory'));
    if (action === 'saveZiggisItems') return saveZiggisItems_(body, requireCapability_(user, 'inventory'));
    if (action === 'saveZiggisFloorOrder') return saveZiggisFloorOrder_(body, requireCapability_(user, 'inventory'));
    if (action === 'saveZiggisUnitName') return saveZiggisUnitName_(body, requireCapability_(user, 'inventory'));
    if (action === 'saveZiggisCaseSplit') return saveZiggisCaseSplit_(body, requireCapability_(user, 'inventory'));
    if (action === 'saveZiggisExtraLocations') return saveZiggisExtraLocations_(body, requireCapability_(user, 'inventory'));
    if (action === 'saveZiggisCountBoxes') return saveZiggisCountBoxes_(body, requireCapability_(user, 'inventory'));
    if (action === 'saveZiggisParSheet') return saveZiggisParSheet_(body, requireCapability_(user, 'inventory'));
    if (action === 'submitZiggisPortal') return submitZiggisPortal_(body, requireCapability_(user, 'inventory'));
    if (action === 'getZiggisOrderJob') return getZiggisOrderJob_(body, requireCapability_(user, 'inventory'));
    if (action === 'claimZiggisOrderJob') return claimZiggisOrderJob_(body, requireAdmin_(user));
    if (action === 'completeZiggisOrderJob') return completeZiggisOrderJob_(body, requireAdmin_(user));
    if (action === 'getZiggisWorkerCatalog') return getZiggisWorkerCatalog_(body, requireAdmin_(user));
    if (action === 'emailZiggisMonthly') return emailZiggisMonthly_(body, requireCapability_(user, 'inventory'));
    if (action === 'importZiggisCatalog') return importZiggisCatalog_(body, requireAdmin_(user));
    if (action === 'saveZiggisFeed') return saveZiggisFeed_(body, requireAdmin_(user));
    if (action === 'addZiggisReceived') return addZiggisReceived_(body, requireAdmin_(user));
    if (action === 'getZiggisOpenSession') return getZiggisOpenSession_(body, requireAdmin_(user));

    if (action === 'getDailyRecap') return getDailyRecap_(body, user);
    if (action === 'getDailyRecapStatus') return getDailyRecapStatus_(body, user);
    if (action === 'getDailyRecapDue') return getDailyRecapDue_(body, user);
    if (action === 'getDailyRecapClosingTimes') return getDailyRecapClosingTimes_(user);
    if (action === 'saveDailyRecapClosingTimes') return saveDailyRecapClosingTimes_(body, user);
    if (action === 'saveDailyRecapNotes') return saveDailyRecapNotes_(body, user);
    if (action === 'saveDailyRecapVariance') return saveDailyRecapVariance_(body, user);

    if (action === 'getSnapshotForm') return getSnapshotForm_(body, user);
    if (action === 'getSnapshotResults') return getSnapshotResults_(body, user);
    if (action === 'submitSnapshot') return submitSnapshot_(body, user);

    throw fail_('Unknown action.', 'unknown-action');
  } catch (err) {
    return publicError_(err);
  }
}

// --- sheets ---

function getSheet_(name) {
  var ss = activeSpreadsheet_();
  var sheet = ss.getSheetByName(name);
  if (!sheet && SCHEMA_READONLY_ && READONLY_OPTIONAL_TABS_[name]) return emptySheetStub_(name);
  if (!sheet) throw fail_('Missing sheet tab: ' + name, 'schema');
  return sheet;
}

// Tabs that page loads used to create on demand. A read never creates them,
// so a missing one reads as an empty tab with its normal headers.
var READONLY_OPTIONAL_TABS_ = {
  Schedules: 1, Issues: 1, Equipment: 1, HomeTips: 1, PausedAudits: 1, ReportViews: 1,
  LogTemplates: 1, LogItems: 1, LogEntries: 1, LogAnswers: 1, LogDigests: 1,
  CertTemplates: 1, CertQuestions: 1, CertSessions: 1, CertAnswers: 1, CertReports: 1,
  InventoryCatalog: 1, InventorySessions: 1, InventorySettings: 1, ZiggisInventory: 1, ZiggisOrderJobs: 1,
  QuizAttempts: 1
};

function emptySheetStub_(name) {
  var headers = {
    Schedules: typeof SCHEDULE_HEADERS !== 'undefined' ? SCHEDULE_HEADERS : [],
    Issues: typeof ISSUE_HEADERS !== 'undefined' ? ISSUE_HEADERS : [],
    Equipment: typeof EQUIPMENT_HEADERS !== 'undefined' ? EQUIPMENT_HEADERS : [],
    HomeTips: typeof HOME_TIP_HEADERS !== 'undefined' ? HOME_TIP_HEADERS : [],
    PausedAudits: ['auditId', 'templateId', 'templateName', 'store', 'auditorEmail', 'auditorName', 'sectionIndex', 'updatedAt', 'startedAt'],
    ReportViews: REPORT_VIEW_HEADERS_,
    LogTemplates: typeof LOG_TEMPLATE_HEADERS !== 'undefined' ? LOG_TEMPLATE_HEADERS : [],
    LogItems: typeof LOG_ITEM_HEADERS !== 'undefined' ? LOG_ITEM_HEADERS : [],
    LogEntries: typeof LOG_ENTRY_HEADERS !== 'undefined' ? LOG_ENTRY_HEADERS : [],
    LogAnswers: typeof LOG_ANSWER_HEADERS !== 'undefined' ? LOG_ANSWER_HEADERS : [],
    LogDigests: typeof LOG_DIGEST_HEADERS !== 'undefined' ? LOG_DIGEST_HEADERS : [],
    InventoryCatalog: INVENTORY_HEADERS_.InventoryCatalog,
    InventorySessions: INVENTORY_HEADERS_.InventorySessions,
    InventorySettings: INVENTORY_HEADERS_.InventorySettings,
    ZiggisInventory: ZIG_HEADERS_,
    ZiggisOrderJobs: ZIG_JOB_HEADERS_,
    QuizAttempts: QUIZ_HEADERS_
  }[name] || [];
  var values = [headers.slice()];
  return {
    __emptyStub: true,
    getName: function () { return name; },
    getLastRow: function () { return 1; },
    getLastColumn: function () { return Math.max(headers.length, 1); },
    getDataRange: function () { return { getValues: function () { return values.map(function (r) { return r.slice(); }); } }; },
    getRange: function () { return { getValues: function () { return [headers.slice()]; }, getValue: function () { return ''; } }; }
  };
}

function trimHeaders_(headerRow) {
  return (headerRow || []).map(function (h) {
    return String(h == null ? '' : h).trim();
  });
}

function ensureColumn_(sheet, headerName) {
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headers = trimHeaders_(sheet.getRange(1, 1, 1, lastCol).getValues()[0]);
  var name = String(headerName).trim();
  var existing = headers.indexOf(name);
  if (existing >= 0) return existing;
  var newCol = headers.length + 1;
  sheet.getRange(1, newCol).setValue(name);
  forgetSheet_(sheet.getName());
  return newCol - 1;
}

function ensureNamedColumns_(sheetName, names) {
  var sheet = getSheet_(sheetName);
  var added = [];
  names.forEach(function (name) {
    var lastCol = Math.max(sheet.getLastColumn(), 1);
    var headers = trimHeaders_(sheet.getRange(1, 1, 1, lastCol).getValues()[0]);
    if (headers.indexOf(name) === -1) {
      ensureColumn_(sheet, name);
      added.push(sheetName + '.' + name);
    }
  });
  return added;
}

function ensureSessionsSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Sessions');
  if (sheet) return { created: false, added: [] };
  if (SCHEMA_READONLY_) return { created: false, added: [] };
  sheet = ss.insertSheet('Sessions');
  sheet.appendRow(['tokenHash', 'userId', 'expiresAt', 'createdAt', 'revoked']);
  return { created: true, added: ['Sessions tab'] };
}

// Date-only columns. Sheets will turn "2026-12-15" into a Date and the next
// read slips a day. Plain text keeps the calendar day.
var CALENDAR_TEXT_COLUMNS_ = {
  dueDate: true,
  start_date: true,
  next_run_date: true,
  last_generated_date: true,
  latest_date: true,
  initial_date: true
};

function writeCalendarText_(range, value) {
  if (range && range.setNumberFormat) range.setNumberFormat('@');
  range.setValue(value);
}

function appendRowByHeaders_(sheet, valuesByHeader) {
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headers = trimHeaders_(sheet.getRange(1, 1, 1, lastCol).getValues()[0]);
  Object.keys(valuesByHeader).forEach(function (key) {
    if (headers.indexOf(key) === -1) ensureColumn_(sheet, key);
  });
  var refreshedLast = Math.max(sheet.getLastColumn(), 1);
  headers = trimHeaders_(sheet.getRange(1, 1, 1, refreshedLast).getValues()[0]);
  var row = headers.map(function (h) {
    if (!h || !Object.prototype.hasOwnProperty.call(valuesByHeader, h)) return '';
    var v = valuesByHeader[h];
    return v === undefined || v === null ? '' : v;
  });
  sheet.appendRow(row);
  var rowNumber = sheet.getLastRow();
  headers.forEach(function (h, i) {
    if (!h || !CALENDAR_TEXT_COLUMNS_[h]) return;
    writeCalendarText_(sheet.getRange(rowNumber, i + 1), row[i]);
  });
  forgetSheet_(sheet.getName());
}

function sheetIndex_(sheet) {
  var data = sheet.getDataRange().getValues();
  if (!data.length) data = [[]];
  var headers = trimHeaders_(data[0]);
  var map = {};
  headers.forEach(function (h, i) { if (h) map[h] = i; });
  return { sheet: sheet, data: data, headers: headers, map: map };
}

function writeCell_(info, rowIndex0, headerName, value) {
  var col = info.map[headerName];
  if (col == null) throw fail_('Missing column ' + headerName + ' on ' + info.sheet.getName() + '.', 'schema');
  var cell = info.sheet.getRange(rowIndex0 + 1, col + 1);
  if (CALENDAR_TEXT_COLUMNS_[headerName]) writeCalendarText_(cell, value);
  else cell.setValue(value);
  if (!info.data[rowIndex0]) info.data[rowIndex0] = [];
  info.data[rowIndex0][col] = value;
  forgetSheet_(info.sheet.getName());
}

function isDateValue_(value) {
  if (!value || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return false;
  if (Object.prototype.toString.call(value) === '[object Date]') return true;
  return typeof value.getTime === 'function';
}

function spreadsheetTimeZone_() {
  try {
    var ss = activeSpreadsheet_();
    if (ss && ss.getSpreadsheetTimeZone) {
      var tz = ss.getSpreadsheetTimeZone();
      if (tz) return tz;
    }
  } catch (err) {}
  return getScriptTimeZone_();
}

// Sheet date cells come back as Date objects. A calendar day (midnight in the
// spreadsheet's own zone) must stay yyyy-MM-dd. toISOString() would turn
// Central midnight into the previous evening, or UTC midnight into the
// previous Central day.
function serializeValue_(value) {
  if (!isDateValue_(value)) return value;
  try {
    var ms = value.getTime();
    if (typeof ms !== 'number' || !isFinite(ms)) return String(value);
    var date = new Date(ms);
    // A time-only cell comes back as a Date on 1899-12-30. toISOString()
    // shows that as 1899-12-30T21:00:00.000Z. The clock in that timestamp is
    // the time on the checklist, so keep HH:mm and let the page say 9:00 PM.
    var utc = Utilities.formatDate(date, 'UTC', 'yyyy-MM-dd HH:mm:ss');
    if (/^1899-12-30 /.test(utc) || /^1899-12-31 /.test(utc)) return utc.substring(11, 16);
    var stamp = Utilities.formatDate(date, spreadsheetTimeZone_(), 'yyyy-MM-dd HH:mm:ss');
    if (/\s00:00:00$/.test(stamp)) return stamp.substring(0, 10);
    return date.toISOString();
  } catch (err) {
    return String(value);
  }
}

function readSheetMatrix_(sheet, skipHeaders) {
  var skip = {};
  (skipHeaders || []).forEach(function (name) { skip[String(name)] = true; });
  var mode = Object.keys(skip).sort().join(',');
  var cacheKey = sheet.getName() + '|' + mode;
  if (ROW_CACHE_ && ROW_CACHE_[cacheKey]) return ROW_CACHE_[cacheKey];
  // One getValues() for the whole tab. Header names come from the first row
  // of that same read, so a skipped column (photos, password fields) does not
  // cost a second trip to the spreadsheet.
  var full;
  if (sheet.getDataRange) full = sheet.getDataRange().getValues();
  else {
    var lastRow = Math.max(sheet.getLastRow(), 1);
    var lastCol = Math.max(sheet.getLastColumn(), 1);
    full = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  }
  if (!full || !full.length) full = [[]];
  var headerRow = trimHeaders_(full[0] || []);
  var keep = [];
  for (var c = 0; c < headerRow.length; c++) {
    if (headerRow[c] && skip[headerRow[c]]) continue;
    keep.push(c);
  }
  var matrix;
  if (!keep.length) {
    matrix = [[]];
  } else if (keep.length === headerRow.length) {
    matrix = full;
  } else {
    matrix = [];
    for (var r = 0; r < full.length; r++) {
      var line = [];
      var src = full[r] || [];
      for (var k = 0; k < keep.length; k++) line.push(src[keep[k]] != null ? src[keep[k]] : '');
      matrix.push(line);
    }
  }
  if (ROW_CACHE_) ROW_CACHE_[cacheKey] = matrix;
  return matrix;
}

function rowsFromMatrix_(data) {
  if (!data.length) return [];
  var headers = trimHeaders_(data[0]);
  var rows = [];
  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    if (row[0] === '' || row[0] == null) continue;
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      if (!headers[c]) continue;
      obj[headers[c]] = serializeValue_(row[c]);
    }
    rows.push(obj);
  }
  return rows;
}

function rowsToObjects_(sheet) {
  return rowsFromMatrix_(readSheetMatrix_(sheet, null));
}

function rowsToObjectsSkipping_(sheet, skipHeaders) {
  return rowsFromMatrix_(readSheetMatrix_(sheet, skipHeaders));
}

function isTruthyActive_(value) {
  if (value === true || value === 1) return true;
  return String(value == null ? '' : value).trim().toLowerCase() === 'true';
}

function todoDueDateLocked_(row) {
  var value = row && (row.due_date_locked != null && row.due_date_locked !== ''
    ? row.due_date_locked
    : row.dueDateLocked);
  if (value === true || value === 1) return true;
  var text = String(value == null ? '' : value).trim().toLowerCase();
  return text === 'true' || text === 'yes' || text === '1' || text === 'locked';
}

function dueDateLockedFromBody_(body) {
  if (!body) return false;
  if (body.due_date_locked != null && body.due_date_locked !== '') return todoDueDateLocked_({ due_date_locked: body.due_date_locked });
  if (body.dueDateLocked != null && body.dueDateLocked !== '') return todoDueDateLocked_({ due_date_locked: body.dueDateLocked });
  return false;
}

// --- calendar (script timezone, default America/Chicago) ---

function getScriptTimeZone_() {
  try {
    var tz = Session.getScriptTimeZone();
    if (tz) return tz;
  } catch (err) {}
  return 'America/Chicago';
}

function calendarDayPartsFromDate_(dateObj) {
  var tz = getScriptTimeZone_();
  var raw = Utilities.formatDate(dateObj, tz, 'yyyy|M|d');
  var p = String(raw).split('|');
  return {
    y: Number(p[0]),
    m: Number(p[1]),
    d: Number(p[2]),
    key: Utilities.formatDate(dateObj, tz, 'yyyy-MM-dd'),
    tz: tz
  };
}

function calendarTodayParts_() {
  return calendarDayPartsFromDate_(now_());
}

function parseDueCalendarDay_(value) {
  if (value === null || value === undefined || value === '') return null;
  if (Object.prototype.toString.call(value) === '[object Date]' ||
      (value && typeof value === 'object' && typeof value.getTime === 'function')) {
    try {
      var ms = value.getTime();
      if (typeof ms === 'number' && isFinite(ms) && !isNaN(ms)) {
        return calendarDayPartsFromDate_(new Date(ms));
      }
    } catch (err) {}
    return null;
  }
  var s = String(value).trim();
  if (!s) return null;
  var dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (dateOnly) {
    var y = Number(dateOnly[1]);
    var mo = Number(dateOnly[2]);
    var d = Number(dateOnly[3]);
    if (!y || !mo || !d) return null;
    return { y: y, m: mo, d: d, key: s, tz: getScriptTimeZone_() };
  }
  var stamped = /^(\d{4})-(\d{2})-(\d{2})[T\s](.*)$/.exec(s);
  if (stamped) {
    var ymd = stamped[1] + '-' + stamped[2] + '-' + stamped[3];
    var rest = String(stamped[4] || '');
    var day = {
      y: Number(stamped[1]),
      m: Number(stamped[2]),
      d: Number(stamped[3]),
      key: ymd,
      tz: getScriptTimeZone_()
    };
    // UTC midnight is how a date-only cell is stored when the sheet zone is UTC.
    // That is the calendar day in the text, not the previous Central evening.
    if (/^00:00:00(?:\.0+)?Z$/.test(rest)) return day;
    // Wall time with no zone. The date part is already the calendar day.
    if (/^\d{2}:\d{2}:\d{2}$/.test(rest)) return day;
    var parsedIso = new Date(s);
    if (!isNaN(parsedIso.getTime())) return calendarDayPartsFromDate_(parsedIso);
    return null;
  }
  var mdy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (mdy) {
    var mo2 = Number(mdy[1]);
    var d2 = Number(mdy[2]);
    var y2 = Number(mdy[3]);
    var key = y2 + '-' + (mo2 < 10 ? '0' : '') + mo2 + '-' + (d2 < 10 ? '0' : '') + d2;
    return { y: y2, m: mo2, d: d2, key: key, tz: getScriptTimeZone_() };
  }
  var parsed = new Date(s);
  if (!isNaN(parsed.getTime())) return calendarDayPartsFromDate_(parsed);
  return null;
}

function daysFromToCalendar_(fromParts, toParts) {
  if (!fromParts || !toParts) return null;
  var a = Date.UTC(fromParts.y, fromParts.m - 1, fromParts.d);
  var b = Date.UTC(toParts.y, toParts.m - 1, toParts.d);
  return Math.round((b - a) / 86400000);
}

function addCalendarDaysKey_(parts, days) {
  var dt = new Date(Date.UTC(parts.y, parts.m - 1, parts.d));
  dt.setUTCDate(dt.getUTCDate() + days);
  var y = dt.getUTCFullYear();
  var m = dt.getUTCMonth() + 1;
  var d = dt.getUTCDate();
  var mm = (m < 10 ? '0' : '') + m;
  var dd = (d < 10 ? '0' : '') + d;
  return { y: y, m: m, d: d, key: y + '-' + mm + '-' + dd, tz: parts.tz || getScriptTimeZone_() };
}

function defaultTodoDueDateParts_() {
  return addCalendarDaysKey_(calendarTodayParts_(), TODO_DEFAULT_DUE_DAYS);
}

function formatDueLabel_(parts, rawTime) {
  if (!parts) return '(no due date)';
  var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var month = months[Number(parts.m) - 1];
  if (!month || !parts.y || !parts.d) return parts.key || '(no due date)';
  var base = month + ' ' + Number(parts.d) + ', ' + parts.y;
  if (arguments.length >= 2) return base + ', ' + formatTodoTimeCompact_(rawTime) + ' CT';
  return base;
}

function resolveTodoDueKey_(rawDue) {
  var s = String(rawDue == null ? '' : rawDue).trim();
  if (!s) return defaultTodoDueDateParts_().key;
  var parts = parseDueCalendarDay_(s);
  if (!parts) return defaultTodoDueDateParts_().key;
  return parts.key;
}

function markerAlreadySentOn_(rawMarker, todayKey) {
  var day = parseDueCalendarDay_(rawMarker);
  return !!(day && day.key === todayKey);
}

// --- crypto helpers (bytes are unsigned 0-255 inside this file) ---

function u8_(b) {
  var n = Number(b) || 0;
  n = n % 256;
  if (n < 0) n += 256;
  return n;
}

function toSignedBytes_(unsigned) {
  var out = [];
  for (var i = 0; i < unsigned.length; i++) {
    var b = u8_(unsigned[i]);
    out.push(b > 127 ? b - 256 : b);
  }
  return out;
}

function fromSignedBytes_(signed) {
  var out = [];
  for (var i = 0; i < signed.length; i++) out.push(u8_(signed[i]));
  return out;
}

function utf8Bytes_(str) {
  var s = String(str);
  var out = [];
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 0x80) {
      out.push(c);
    } else if (c < 0x800) {
      out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else if (c >= 0xd800 && c <= 0xdbff) {
      var c2 = s.charCodeAt(++i);
      var u = ((c - 0xd800) << 10) + (c2 - 0xdc00) + 0x10000;
      out.push(0xf0 | (u >> 18), 0x80 | ((u >> 12) & 0x3f), 0x80 | ((u >> 6) & 0x3f), 0x80 | (u & 0x3f));
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return out;
}

function hmacSha256_(key, message) {
  var keyBytes = typeof key === 'string' ? utf8Bytes_(key) : key;
  var msgBytes = typeof message === 'string' ? utf8Bytes_(message) : message;
  var signed = Utilities.computeHmacSha256Signature(toSignedBytes_(msgBytes), toSignedBytes_(keyBytes));
  return fromSignedBytes_(signed);
}

function sha256Hex_(text) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text));
  return hexFromBytes_(fromSignedBytes_(raw));
}

function hexFromBytes_(bytes) {
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var s = bytes[i].toString(16);
    if (s.length < 2) s = '0' + s;
    hex += s;
  }
  return hex;
}

function bytesToBase64_(unsigned) {
  return Utilities.base64Encode(toSignedBytes_(unsigned));
}

function base64ToBytes_(b64) {
  return fromSignedBytes_(Utilities.base64Decode(String(b64 || '')));
}

function randomBytes_(n) {
  var out = [];
  var guard = 0;
  while (out.length < n && guard < 16) {
    guard++;
    var material = Utilities.getUuid() + '|' + Utilities.getUuid() + '|' + now_().getTime() + '|' + out.length + '|' + guard;
    var digest = fromSignedBytes_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, material));
    for (var i = 0; i < digest.length && out.length < n; i++) out.push(digest[i]);
  }
  return out;
}

function pbkdf2HmacSha256_(password, saltUnsigned, iterations, dkLen) {
  var rounds = Number(iterations) || PASSWORD_ITERATIONS;
  var blocksNeeded = Math.ceil(dkLen / 32);
  var out = [];
  for (var blockIndex = 1; blockIndex <= blocksNeeded; blockIndex++) {
    var saltBlock = saltUnsigned.concat([
      (blockIndex >>> 24) & 255,
      (blockIndex >>> 16) & 255,
      (blockIndex >>> 8) & 255,
      blockIndex & 255
    ]);
    var u = hmacSha256_(utf8Bytes_(password), saltBlock);
    var t = u.slice();
    for (var i = 1; i < rounds; i++) {
      u = hmacSha256_(utf8Bytes_(password), u);
      for (var k = 0; k < t.length; k++) t[k] = t[k] ^ u[k];
    }
    for (var j = 0; j < t.length && out.length < dkLen; j++) out.push(t[j]);
  }
  return out;
}

function hashPassword_(password, saltB64, iterations) {
  var salt = base64ToBytes_(saltB64);
  var dk = pbkdf2HmacSha256_(String(password), salt, iterations, 32);
  return bytesToBase64_(dk);
}

function newSaltB64_() {
  return bytesToBase64_(randomBytes_(16));
}

function safeEqual_(a, b) {
  var x = String(a);
  var y = String(b);
  var n = Math.max(x.length, y.length);
  var diff = x.length === y.length ? 0 : 1;
  for (var i = 0; i < n; i++) {
    var ca = i < x.length ? x.charCodeAt(i) : 0;
    var cb = i < y.length ? y.charCodeAt(i) : 0;
    diff |= (ca ^ cb);
  }
  return diff === 0;
}

function normalizeNewPassword_(password) {
  var p = String(password == null ? '' : password);
  if (p.length > 200) throw fail_('That password is too long.', 'bad-password');
  if (p.length < PASSWORD_MIN_LENGTH) {
    throw fail_('Use at least ' + PASSWORD_MIN_LENGTH + ' characters.', 'bad-password');
  }
  if (/^\s|\s$/.test(p)) throw fail_('Do not start or end the password with a space.', 'bad-password');
  return p;
}

function temporaryPassword_(length) {
  var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  var size = Number(length) || 18;
  if (size < PASSWORD_MIN_LENGTH) size = PASSWORD_MIN_LENGTH;
  var bytes = randomBytes_(size);
  var out = '';
  for (var i = 0; i < bytes.length; i++) out += alphabet.charAt(bytes[i] % alphabet.length);
  return out;
}

function flagIsTrue_(value) {
  return value === true || value === 'true' || value === 1 || value === '1';
}

function flagIsFalse_(value) {
  return value === false || value === 'false' || value === 0 || value === '0';
}

// Default is generate. A provided password still works for older callers.
function wantsGeneratedTempPassword_(body) {
  body = body || {};
  if (flagIsTrue_(body.generate_temp_password) || flagIsTrue_(body.generateTempPassword)) return true;
  if (flagIsFalse_(body.generate_temp_password) || flagIsFalse_(body.generateTempPassword)) return false;
  return body.password == null || String(body.password) === '';
}

function resolveNewUserPassword_(body) {
  if (wantsGeneratedTempPassword_(body)) {
    return { password: normalizeNewPassword_(temporaryPassword_(12)), generated: true };
  }
  return { password: normalizeNewPassword_(body && body.password), generated: false };
}

function escapeMailHtml_(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inviteAppUrl_() {
  var url = getAppUrl_();
  if (url) return url;
  return 'https://app.b6management.com/';
}

function inviteMailError_(err) {
  var message = '';
  if (err && err.message) message = String(err.message);
  else if (err) message = String(err);
  message = message.split('\n')[0].replace(/\s+/g, ' ').trim();
  if (!message) return 'The invite email could not be sent.';
  if (message.length > 180) message = message.slice(0, 180);
  return message;
}

// Home-screen brand for a new person's invite link. Pizza Ranch stores only
// -> pr, Ziggi's stores only -> ziggis, both brands or every store -> b6.
function inviteHomeBrand_(user) {
  if (!user) return 'b6';
  var codes = [];
  try {
    codes = listMyStores_(user).map(function (store) { return String(store.code || '').toUpperCase(); });
  } catch (err) {
    codes = [];
  }
  if (!codes.length) return 'b6';
  var allRanch = codes.every(function (code) { return RANCH_STORES.indexOf(code) !== -1; });
  var allZiggis = codes.every(function (code) { return ZIGGIS_STORES.indexOf(code) !== -1; });
  if (allRanch) return 'pr';
  if (allZiggis) return 'ziggis';
  return 'b6';
}

// The invite link opens the brand's own page (/pr/ or /ziggis/), which carries
// that brand's home-screen icon even before the person signs in.
function inviteAppUrlForUser_(user) {
  var base = inviteAppUrl_();
  var brand = inviteHomeBrand_(user);
  if (brand !== 'pr' && brand !== 'ziggis') return base;
  var clean = String(base).replace(/[?#].*$/, '');
  if (clean.charAt(clean.length - 1) !== '/') clean += '/';
  return clean + brand + '/';
}

function userInviteEmail_(name, email, password, user) {
  var appUrl = user ? inviteAppUrlForUser_(user) : inviteAppUrl_();
  var who = String(name || '').trim();
  var greeting = who ? ('Hi ' + who + ',') : 'Hi,';
  var subject = 'Welcome to the B6 Management App — Your Login Info';
  var body = greeting + '\n\n' +
    'Welcome to the B6 Management App.\n\n' +
    'Open the app: ' + appUrl + '\n\n' +
    'Username: ' + email + '\n' +
    'Temporary password: ' + password + '\n\n' +
    'How to start:\n' +
    '1. Open the app link on your phone, tablet, or computer.\n' +
    '2. Sign in using your username and temporary password above.\n' +
    '3. Follow the prompt to choose your own permanent password.\n' +
    '4. Tip: bookmark it or add it to your home screen for quick access.\n\n' +
    '— B6 Management App';
  var htmlBody = '<div style="font-family:Arial,Helvetica,sans-serif;color:#2B2118;line-height:1.5;max-width:560px;">' +
    '<div style="background:#451C1D;color:#F0E5D1;padding:16px 20px;border-radius:12px 12px 0 0;">' +
    '<strong style="font-size:20px;">B6 Management App</strong></div>' +
    '<div style="background:#FFFDF8;border:1px solid #E4D5BC;border-top:0;padding:20px;border-radius:0 0 12px 12px;">' +
    '<p>' + escapeMailHtml_(greeting) + '</p>' +
    '<p>Welcome to the B6 Management App.</p>' +
    '<p><a href="' + escapeMailHtml_(appUrl) + '" style="color:#451C1D;font-weight:700;">Open the app</a><br>' +
    escapeMailHtml_(appUrl) + '</p>' +
    '<p><strong>Username:</strong> ' + escapeMailHtml_(email) + '<br>' +
    '<strong>Temporary password:</strong> ' + escapeMailHtml_(password) + '</p>' +
    '<p><strong>How to start</strong></p>' +
    '<ol>' +
    '<li>Open the app link on your phone, tablet, or computer.</li>' +
    '<li>Sign in using your username and temporary password above.</li>' +
    '<li>Follow the prompt to choose your own permanent password.</li>' +
    '<li>Tip: bookmark it or add it to your home screen for quick access.</li>' +
    '</ol>' +
    '<p>— B6 Management App</p>' +
    '</div></div>';
  return { subject: subject, body: body, htmlBody: htmlBody };
}

function sendUserInvite_(name, email, password, user) {
  try {
    var copy = userInviteEmail_(name, email, password, user);
    MailApp.sendEmail({
      to: email,
      subject: copy.subject,
      body: copy.body,
      htmlBody: copy.htmlBody
    });
    return { invite_sent: true, invite_error: '' };
  } catch (err) {
    return { invite_sent: false, invite_error: inviteMailError_(err) };
  }
}

// --- SigV4 presign (S3 / Backblaze B2) ---

function awsUriEncode_(value, encodeSlash) {
  var str = String(value);
  var out = '';
  for (var i = 0; i < str.length; i++) {
    var ch = str.charAt(i);
    if (/[A-Za-z0-9\-_.~]/.test(ch)) out += ch;
    else if (!encodeSlash && ch === '/') out += ch;
    else {
      var hex = ch.charCodeAt(0).toString(16).toUpperCase();
      if (hex.length < 2) hex = '0' + hex;
      out += '%' + hex;
    }
  }
  return out;
}

function canonicalQuery_(pairs) {
  var items = pairs.map(function (p) {
    return [awsUriEncode_(p[0], true), awsUriEncode_(String(p[1]), true)];
  });
  items.sort(function (a, b) {
    if (a[0] < b[0]) return -1;
    if (a[0] > b[0]) return 1;
    if (a[1] < b[1]) return -1;
    if (a[1] > b[1]) return 1;
    return 0;
  });
  return items.map(function (p) { return p[0] + '=' + p[1]; }).join('&');
}

function signingKey_(secret, dateStamp, region, service) {
  var kDate = hmacSha256_('AWS4' + secret, dateStamp);
  var kRegion = hmacSha256_(kDate, region);
  var kService = hmacSha256_(kRegion, service);
  return hmacSha256_(kService, 'aws4_request');
}

/**
 * Build a presigned URL. opts.canonicalUri must already be encoded (/test.txt).
 * contentType, when set, is a signed header so the browser must send it on PUT.
 */
function buildPresignedUrl_(opts) {
  var method = String(opts.method || 'GET').toUpperCase();
  var host = String(opts.host);
  var canonicalUri = String(opts.canonicalUri || '/');
  if (canonicalUri.charAt(0) !== '/') canonicalUri = '/' + canonicalUri;
  var region = String(opts.region);
  var accessKeyId = String(opts.accessKeyId);
  var secret = String(opts.secretAccessKey);
  var expires = String(opts.expiresSeconds);
  var amzDate = String(opts.amzDate);
  var dateStamp = String(opts.dateStamp);
  var contentType = opts.contentType ? String(opts.contentType).trim() : '';
  var service = opts.service || 's3';
  var credential = accessKeyId + '/' + dateStamp + '/' + region + '/' + service + '/aws4_request';
  var signedHeaderNames = contentType ? ['content-type', 'host'] : ['host'];
  var signedHeaders = signedHeaderNames.join(';');
  var canonicalQuery = canonicalQuery_([
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', credential],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', expires],
    ['X-Amz-SignedHeaders', signedHeaders]
  ]);
  var canonicalHeaders = '';
  if (contentType) canonicalHeaders += 'content-type:' + contentType + '\n';
  canonicalHeaders += 'host:' + host + '\n';
  var canonicalRequest = [
    method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD'
  ].join('\n');
  var hash = sha256Hex_(canonicalRequest);
  var scope = dateStamp + '/' + region + '/' + service + '/aws4_request';
  var stringToSign = 'AWS4-HMAC-SHA256\n' + amzDate + '\n' + scope + '\n' + hash;
  var signature = hexFromBytes_(hmacSha256_(signingKey_(secret, dateStamp, region, service), stringToSign));
  return {
    url: 'https://' + host + canonicalUri + '?' + canonicalQuery + '&X-Amz-Signature=' + signature,
    signature: signature,
    canonicalRequest: canonicalRequest,
    stringToSign: stringToSign,
    signedHeaders: signedHeaders
  };
}

function canonicalUriForKey_(objectKey) {
  var parts = String(objectKey).split('/').map(function (seg) {
    return awsUriEncode_(seg, true);
  });
  return '/' + parts.join('/');
}

function amzDates_(date) {
  var iso = date.toISOString();
  var amz = iso.replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  return { amzDate: amz, dateStamp: amz.substring(0, 8) };
}

// --- users, sessions, login ---

function normalizeEmailKey_(email) {
  return String(email || '').toLowerCase().trim();
}

// Store levels, lowest to highest. Admin is not a store level.
// Keep this list identical to LEVEL_CAPABILITIES and ADMIN_CAPABILITIES
// in js/roles.js. tests/levels.test.js fails if they drift.
// To let Team Member or Trainer use another feature later, add the
// capability name to that level here and in js/roles.js. A store-scoped
// action also requires the capability at that store.
// `issues` includes reporting a problem, equipment, and turning a problem
// into a to-do. `issues.report` is report-only and is not on these levels.
// Older sheet rows whose role is not one of these levels can still report.
var LEVEL_CAPABILITIES_ = {
  team: ['home', 'links', 'profile'],
  trainer: ['home', 'links', 'profile', 'certs', 'logs'],
  manager: ['home', 'links', 'profile', 'certs', 'certs.override', 'certs.export', 'audits', 'todos', 'issues', 'logs', 'logs.report', 'sales', 'inventory'],
  gm: ['home', 'links', 'profile', 'certs', 'certs.override', 'certs.export', 'audits', 'todos', 'issues', 'people', 'logs', 'logs.report', 'logs.edit', 'sales', 'bills', 'inventory', 'snapshots']
};
var ADMIN_CAPABILITIES_ = [
  'home', 'links', 'profile', 'certs', 'certs.override', 'certs.export',
  'audits', 'todos', 'issues', 'people',
  'builder', 'pastdue', 'certs.edit',
  'logs', 'logs.report', 'logs.edit', 'sales', 'bills', 'inventory', 'snapshots'
];
var CORE_CAPABILITIES_ = ['home', 'links', 'profile'];
var ADMIN_ONLY_CAPABILITIES_ = ['builder', 'pastdue', 'certs.edit'];
var STORE_LEVEL_RANK_ = { team: 1, trainer: 2, manager: 3, gm: 4 };

function storeLevelLabels_() {
  return {
    team: 'Team Member',
    trainer: 'Trainer',
    manager: 'Manager',
    gm: 'Senior Management'
  };
}

function storeLevelLabel_(level) {
  return storeLevelLabels_()[String(level || '').toLowerCase()] || '';
}

function storeLevelChoices_() {
  return 'Team Member, Trainer, Manager, or Senior Management';
}

function viewAsReadActions_() {
  return VIEW_AS_READ_ACTIONS_.slice();
}

function viewAsReadOnlyMessage_() {
  return VIEW_AS_READONLY_MESSAGE_;
}

function levelCapabilityTable_() {
  return {
    levels: {
      team: LEVEL_CAPABILITIES_.team.slice(),
      trainer: LEVEL_CAPABILITIES_.trainer.slice(),
      manager: LEVEL_CAPABILITIES_.manager.slice(),
      gm: LEVEL_CAPABILITIES_.gm.slice()
    },
    admin: ADMIN_CAPABILITIES_.slice()
  };
}

function levelHasCapability_(level, cap) {
  var list = LEVEL_CAPABILITIES_[String(level || '').toLowerCase()] || [];
  return list.indexOf(cap) !== -1;
}

function normalizeRole_(role) {
  var r = String(role || '').toLowerCase().trim();
  if (r === 'admin' || STORE_LEVEL_RANK_[r]) return r;
  throw fail_('Role must be admin, ' + storeLevelChoices_() + '.', 'bad-role');
}

function normalizeStoreLevel_(role) {
  var r = String(role || '').toLowerCase().trim();
  if (!r || r === 'none') return '';
  if (STORE_LEVEL_RANK_[r]) return r;
  throw fail_('Each store can be None, ' + storeLevelChoices_() + '.', 'bad-role');
}

function isAdmin_(user) {
  return String(user && user.role || '').toLowerCase().trim() === 'admin';
}

function parseStoreRolesJson_(raw) {
  if (raw == null || String(raw).trim() === '') return null;
  var parsed;
  if (typeof raw === 'object' && !Array.isArray(raw)) parsed = raw;
  else {
    try { parsed = JSON.parse(String(raw)); } catch (err) {
      throw fail_('Those store levels could not be read. Try again.', 'bad-role');
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw fail_('Those store levels could not be read. Try again.', 'bad-role');
  }
  var clean = {};
  Object.keys(parsed).forEach(function (key) {
    var code = normalizePhysicalStore_(key);
    if (PHYSICAL_STORE_CODES.indexOf(code) === -1) {
      throw fail_('Unknown store: ' + key + '. Use WPR, CPR, WZ, or SPZ.', 'bad-store');
    }
    var level = normalizeStoreLevel_(parsed[key]);
    if (level) clean[code] = level;
  });
  return clean;
}

function explicitStoreRoleMap_(user) {
  if (!user) return null;
  var raw = user.store_roles != null ? user.store_roles : user.storeRoles;
  if (raw == null || String(raw).trim() === '') return null;
  try { return parseStoreRolesJson_(raw); } catch (err) { return null; }
}

function legacyStoreRoleMap_(user) {
  var map = {};
  var role = String(user && user.role || '').toLowerCase().trim();
  if (!STORE_LEVEL_RANK_[role]) return map;
  PHYSICAL_STORE_CODES.forEach(function (code) {
    if (userCoversPhysicalStore_(user.store, code)) map[code] = role;
  });
  return map;
}

function editableStoreRoles_(user) {
  var explicit = explicitStoreRoleMap_(user);
  if (explicit) return explicit;
  if (isAdmin_(user)) return {};
  return legacyStoreRoleMap_(user);
}

function userCanAccessStore_(user, storeCode) {
  var code = normalizePhysicalStore_(storeCode);
  if (PHYSICAL_STORE_CODES.indexOf(code) === -1) return false;
  if (isAdmin_(user)) {
    try { return userCoversPhysicalStore_(user.store, code); } catch (err) { return false; }
  }
  var explicit = explicitStoreRoleMap_(user);
  if (explicit) return !!explicit[code];
  try { return userCoversPhysicalStore_(user.store, code); } catch (err2) { return false; }
}

function roleAtStore_(user, storeCode) {
  var code = normalizePhysicalStore_(storeCode);
  if (!userCanAccessStore_(user, code)) return '';
  if (isAdmin_(user)) return 'admin';
  var explicit = explicitStoreRoleMap_(user);
  var map = explicit || legacyStoreRoleMap_(user);
  return map[code] || '';
}

function toggleableCapabilities_() {
  return ADMIN_CAPABILITIES_.filter(function (cap) {
    return CORE_CAPABILITIES_.indexOf(cap) === -1;
  });
}

function permissionList_(raw) {
  if (raw == null || raw === '') return [];
  var list = raw;
  if (!Array.isArray(list)) {
    try { list = JSON.parse(String(raw)); } catch (err) {
      list = String(raw).split(/[,|;]+/);
    }
  }
  if (!Array.isArray(list)) return [];
  var seen = [];
  list.forEach(function (item) {
    var cap = String(item || '').trim();
    if (cap && seen.indexOf(cap) === -1) seen.push(cap);
  });
  return seen;
}

function foldLegacyPermissionList_(list, asRemoved) {
  var seen = [];
  (list || []).forEach(function (item) {
    var cap = String(item || '').trim();
    if (cap === 'schedules') {
      if (asRemoved) return;
      cap = 'todos';
    }
    if (cap && seen.indexOf(cap) === -1) seen.push(cap);
  });
  return seen;
}

function canonicalCapability_(cap) {
  return String(cap || '') === 'schedules' ? 'todos' : cap;
}

function permissionListJson_(list) {
  return list && list.length ? JSON.stringify(list) : '';
}

// CFO, bookkeeper and owner have Bills by default, like Admin and Senior Management.
// The main app has no such store level today; this applies if one of these is saved as a person's role.
var BILLS_DEFAULT_ROLES_ = ['cfo', 'bookkeeper', 'owner'];
function roleHasBillsByDefault_(user) {
  return !!user && BILLS_DEFAULT_ROLES_.indexOf(String(user.role || '').toLowerCase().trim()) !== -1;
}

function baseCapabilitiesForUser_(user) {
  var held = [];
  function add(cap) {
    if (held.indexOf(cap) === -1) held.push(cap);
  }
  if (!user) return held;
  if (isAdmin_(user)) {
    ADMIN_CAPABILITIES_.forEach(add);
    return held;
  }
  var explicit = explicitStoreRoleMap_(user);
  var map = explicit || legacyStoreRoleMap_(user);
  PHYSICAL_STORE_CODES.forEach(function (code) {
    var list = LEVEL_CAPABILITIES_[String(map[code] || '').toLowerCase()] || [];
    list.forEach(add);
  });
  if (legacyIssueReporter_(user)) add('issues.report');
  if (roleHasBillsByDefault_(user)) add('bills');
  return held;
}

function normalizeOverrides_(user, extraRaw, removedRaw) {
  var base = baseCapabilitiesForUser_(user);
  var toggleable = toggleableCapabilities_();
  var extra = foldLegacyPermissionList_(permissionList_(extraRaw), false).filter(function (cap) {
    return toggleable.indexOf(cap) !== -1 && base.indexOf(cap) === -1;
  });
  var removed = foldLegacyPermissionList_(permissionList_(removedRaw), true).filter(function (cap) {
    return toggleable.indexOf(cap) !== -1 && base.indexOf(cap) !== -1;
  });
  return { extraPermissions: extra, removedPermissions: removed };
}

function userOverrides_(user) {
  return normalizeOverrides_(
    user,
    user && (user.extraPermissions != null ? user.extraPermissions : user.extra_permissions),
    user && (user.removedPermissions != null ? user.removedPermissions : user.removed_permissions)
  );
}

function baseHasCapability_(user, cap) {
  if (!user) return false;
  if (isAdmin_(user)) return ADMIN_CAPABILITIES_.indexOf(cap) !== -1;
  var explicit = explicitStoreRoleMap_(user);
  var map = explicit || legacyStoreRoleMap_(user);
  for (var i = 0; i < PHYSICAL_STORE_CODES.length; i++) {
    if (levelHasCapability_(map[PHYSICAL_STORE_CODES[i]], cap)) return true;
  }
  if (cap === 'bills' && roleHasBillsByDefault_(user)) return true;
  if (cap === 'issues.report' && legacyIssueReporter_(user)) {
    for (var j = 0; j < PHYSICAL_STORE_CODES.length; j++) {
      if (userCanAccessStore_(user, PHYSICAL_STORE_CODES[j])) return true;
    }
  }
  return false;
}

function userHasCapability_(user, cap) {
  if (!user) return false;
  cap = canonicalCapability_(cap);
  if (cap === 'logs' && storeIpadGrantsLogs_('')) return true;
  if (CORE_CAPABILITIES_.indexOf(cap) !== -1 && baseHasCapability_(user, cap)) return true;
  var overrides = userOverrides_(user);
  if (overrides.removedPermissions.indexOf(cap) !== -1) return false;
  if (overrides.extraPermissions.indexOf(cap) !== -1) return true;
  return baseHasCapability_(user, cap);
}

function userHasCapabilityAtStore_(user, storeCode, cap) {
  if (!user) return false;
  cap = canonicalCapability_(cap);
  // On a store iPad, Checklists are limited to the iPad's own store.
  if (STORE_IPAD_SESSION_ && cap === 'logs') return storeIpadGrantsLogs_(storeCode) && userCanAccessStore_(user, normalizePhysicalStore_(storeCode));
  if (STORE_IPAD_SESSION_ && (cap === 'logs.report' || cap === 'logs.edit')) return false;
  if (!userHasCapability_(user, cap)) return false;
  if (isAdmin_(user)) return userCanAccessStore_(user, storeCode);
  var overrides = userOverrides_(user);
  if (overrides.extraPermissions.indexOf(cap) !== -1) return userCanAccessStore_(user, storeCode);
  if (levelHasCapability_(roleAtStore_(user, storeCode), cap)) return true;
  // Older rows whose role is not a named level (for example employee) can
  // still report a problem at a store their store column covers. Team Member
  // and Trainer do not get that, because their level is named and omits it.
  if (cap === 'issues.report' && legacyIssueReporter_(user) && userCanAccessStore_(user, storeCode)) return true;
  return false;
}

function grantableCapabilities_(actor) {
  if (isAdmin_(actor)) return toggleableCapabilities_();
  return toggleableCapabilities_().filter(function (cap) {
    return ADMIN_ONLY_CAPABILITIES_.indexOf(cap) === -1 && userHasCapability_(actor, cap);
  });
}

function actorCanCustomizeUser_(actor, user) {
  if (isAdmin_(actor)) return true;
  if (!userHasCapability_(actor, 'people')) return false;
  if (isAdmin_(user)) return false;
  var mines = gmStoreCodes_(actor);
  if (!mines.length) {
    mines = PHYSICAL_STORE_CODES.filter(function (code) { return userCanAccessStore_(actor, code); });
  }
  for (var i = 0; i < mines.length; i++) {
    if (userCanAccessStore_(user, mines[i])) return true;
  }
  return false;
}

function mergePermissionEdits_(actor, target, incomingExtra, incomingRemoved) {
  var current = userOverrides_(target);
  var desired = normalizeOverrides_(target, incomingExtra, incomingRemoved);
  if (isAdmin_(actor)) return desired;
  var grantable = grantableCapabilities_(actor);
  var extra = [];
  var removed = [];
  toggleableCapabilities_().forEach(function (cap) {
    var source = grantable.indexOf(cap) !== -1 ? desired : current;
    if (source.extraPermissions.indexOf(cap) !== -1) extra.push(cap);
    if (source.removedPermissions.indexOf(cap) !== -1) removed.push(cap);
  });
  var attempted = permissionList_(incomingExtra).concat(permissionList_(incomingRemoved));
  attempted.forEach(function (cap) {
    if (toggleableCapabilities_().indexOf(cap) === -1) return;
    if (grantable.indexOf(cap) !== -1) return;
    var wasExtra = current.extraPermissions.indexOf(cap) !== -1;
    var wasRemoved = current.removedPermissions.indexOf(cap) !== -1;
    var wantsExtra = permissionList_(incomingExtra).indexOf(cap) !== -1;
    var wantsRemoved = permissionList_(incomingRemoved).indexOf(cap) !== -1;
    if (wantsExtra !== wasExtra || wantsRemoved !== wasRemoved) {
      throw fail_('You can only change permissions you have yourself.', 'forbidden');
    }
  });
  return normalizeOverrides_(target, extra, removed);
}

function assertKeepsOwnPeople_(actor, target, nextUser) {
  if (!isAdmin_(actor) || !target) return;
  if (String(actor.userId) !== String(target.userId)) return;
  if (!userHasCapability_(nextUser, 'people')) {
    throw fail_('Keep your own access to Users so you can still manage people.', 'forbidden');
  }
}

function legacyIssueReporter_(user) {
  if (!user || isAdmin_(user)) return false;
  var role = String(user.role || '').toLowerCase().trim();
  if (STORE_LEVEL_RANK_[role]) return false;
  if (explicitStoreRoleMap_(user)) return false;
  return true;
}

function canReportIssueAt_(user, storeCode) {
  return userHasCapabilityAtStore_(user, storeCode, 'issues') || userHasCapabilityAtStore_(user, storeCode, 'issues.report');
}

function requireCapability_(user, cap) {
  if (!userHasCapability_(user, cap)) throw fail_('Your account cannot do that.', 'forbidden');
  return user;
}

function requireCapabilityAtStore_(user, storeCode, cap) {
  var code = assertPhysicalStore_(storeCode);
  if (!userHasCapabilityAtStore_(user, code, cap)) {
    throw fail_('Your account cannot do that at ' + code + '.', 'forbidden');
  }
  return code;
}

function gmStoreCodes_(user) {
  var explicit = explicitStoreRoleMap_(user);
  var map = explicit || legacyStoreRoleMap_(user);
  return PHYSICAL_STORE_CODES.filter(function (code) { return map[code] === 'gm'; });
}

function actorCanAssignStore_(actor, code) {
  if (isAdmin_(actor)) return PHYSICAL_STORE_CODES.indexOf(code) !== -1;
  return gmStoreCodes_(actor).indexOf(code) !== -1;
}

function storeRolesJson_(map) {
  var ordered = {};
  PHYSICAL_STORE_CODES.forEach(function (code) {
    if (map && map[code]) ordered[code] = map[code];
  });
  if (!Object.keys(ordered).length) return '';
  return JSON.stringify(ordered);
}

function summaryRoleFromMap_(map) {
  var best = '';
  var bestRank = 0;
  PHYSICAL_STORE_CODES.forEach(function (code) {
    var level = map && map[code];
    var rank = STORE_LEVEL_RANK_[level] || 0;
    if (rank > bestRank) {
      bestRank = rank;
      best = level;
    }
  });
  if (!best) throw fail_('Pick ' + storeLevelChoices_() + ' for at least one store.', 'bad-role');
  return best;
}

function summaryStoreFromMap_(map) {
  var codes = PHYSICAL_STORE_CODES.filter(function (code) { return !!(map && map[code]); });
  if (!codes.length) throw fail_('Pick ' + storeLevelChoices_() + ' for at least one store.', 'bad-role');
  return normalizeAppliesToValue_(codes.join(','));
}

function copyStoreRoleMap_(map) {
  var next = {};
  PHYSICAL_STORE_CODES.forEach(function (code) {
    if (map && map[code]) next[code] = map[code];
  });
  return next;
}

function mergeStoreRoleEdits_(actor, current, incoming) {
  var next = copyStoreRoleMap_(current);
  if (!incoming) return next;
  PHYSICAL_STORE_CODES.forEach(function (code) {
    var desired = incoming[code] || '';
    var had = current && current[code] ? current[code] : '';
    if (!actorCanAssignStore_(actor, code)) {
      if (desired && desired !== had) {
        throw fail_('You can only set a level at stores where you are Senior Management.', 'forbidden');
      }
      return;
    }
    if (desired) next[code] = desired;
    else delete next[code];
  });
  return next;
}

function listUsers() {
  // Profile photos are large. Every sign-in check used to pull every photo
  // just to read a name and a password. The people screen asks for them.
  return cachedTableRows_('Users', function () {
    // Password fields stay on the sheet. Sign-in reads them from there.
    return rowsToObjectsSkipping_(getSheet_('Users'), ['avatarDataUrl'].concat(USER_CREDENTIAL_COLUMNS_));
  });
}

function listUsersWithAvatars_() {
  return rowsToObjects_(getSheet_('Users'));
}

function readAvatarCell_(sheet, sheetRow) {
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headers = trimHeaders_(sheet.getRange(1, 1, 1, lastCol).getValues()[0]);
  var col = headers.indexOf('avatarDataUrl');
  if (col < 0 || sheetRow < 2) return '';
  var values = sheet.getRange(sheetRow, col + 1, 1, 1).getValues();
  var cell = values && values[0] ? values[0][0] : '';
  return cell == null ? '' : cell;
}

function findUserByEmail_(email) {
  var needle = normalizeEmailKey_(email);
  if (!needle) return null;
  // Sign-in and account lookups read the Users tab itself, never a cached copy.
  var users = rowsToObjectsSkipping_(getSheet_('Users'), ['avatarDataUrl']);
  for (var i = 0; i < users.length; i++) {
    if (normalizeEmailKey_(users[i].email) === needle) return users[i];
  }
  return null;
}

function findUserById_(userId) {
  var id = String(userId || '');
  if (!id) return null;
  var sheet = getSheet_('Users');
  var matrix = readSheetMatrix_(sheet, ['avatarDataUrl']);
  if (!matrix.length) return null;
  var headers = trimHeaders_(matrix[0]);
  var idCol = headers.indexOf('userId');
  if (idCol < 0) return null;
  for (var i = 1; i < matrix.length; i++) {
    if (String(matrix[i][idCol] || '') !== id) continue;
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      if (!headers[c]) continue;
      obj[headers[c]] = serializeValue_(matrix[i][c]);
    }
    obj.avatarDataUrl = readAvatarCell_(sheet, i + 1);
    return obj;
  }
  return null;
}

function personRecord_(ref) {
  var raw = String(ref || '').trim();
  if (!raw) return null;
  var user = findUserByEmail_(raw) || findUserById_(raw);
  if (!user) return null;
  return {
    name: String(user.name || '').trim(),
    email: String(user.email || '').trim(),
    active: isTruthyActive_(user.active)
  };
}

// A saved name wins. A live account is next. A leftover id or email with no
// account and no saved name shows as Deleted user, not a blank or a raw id.
function displayPersonName_(ref, storedName) {
  var saved = String(storedName || '').trim();
  if (saved) return saved;
  var record = personRecord_(ref);
  if (record && record.name) return record.name;
  if (record && record.email) return record.email;
  if (String(ref || '').trim()) return 'Deleted user';
  return '';
}

function normalizeAvatarDataUrl_(raw) {
  var text = String(raw == null ? '' : raw).replace(/\s+/g, '');
  if (!text) return '';
  if (text.length > AVATAR_MAX_CHARS) {
    throw fail_('That photo is too large. Choose a smaller picture.', 'bad-avatar');
  }
  var match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(text);
  if (!match) throw fail_('Choose a photo to use as your profile picture.', 'bad-avatar');
  var kind = match[1] === 'jpg' ? 'jpeg' : match[1];
  return 'data:image/' + kind + ';base64,' + match[2];
}

function safePublicAvatar_(raw) {
  try { return normalizeAvatarDataUrl_(raw); } catch (err) { return ''; }
}

function hasProfilePhoto_(user) {
  return !!safePublicAvatar_(user && user.avatarDataUrl);
}

function emptyHomeLayoutConfig_() {
  return { activeId: 'scorecard', layouts: [] };
}

function homeLayoutNameError_(name) {
  var trimmed = String(name == null ? '' : name).trim();
  if (!trimmed) return 'Give this layout a name.';
  if (trimmed.length > HOME_LAYOUT_NAME_MAX_) return 'Use 40 characters or fewer for the name.';
  return '';
}

function cleanHomeLayoutId_(value) {
  var id = String(value || '').trim();
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return '';
  if (HOME_LAYOUT_RESERVED_IDS_[id]) return '';
  return id;
}

function cleanHomeLayoutColumn_(value) {
  var column = String(value || '').trim().toLowerCase();
  if (column === 'left' || column === 'right' || column === '1' || column === '1 col' || column === 'col' || column === 'one') return 'one';
  if (column === 'full' || column === '2' || column === '2 cols' || column === 'two') return 'two';
  if (column === 'half' || column === '1/2' || column === '1/2 col') return 'half';
  return 'two';
}

function cleanHomeLayoutStyle_(value) {
  var style = String(value == null ? '' : value).trim();
  if (!style) return 'default';
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(style)) return 'default';
  return style;
}

function ensurePinnedHomeLayoutWidgets_(widgets) {
  var list = widgets || [];
  if (!list.some(function (item) { return item && item.id === 'salesLabor'; })) {
    list.unshift({ id: 'salesLabor', enabled: true, column: 'two', style: 'default' });
  }
  return list.map(function (item) {
    if (!item || item.id !== 'salesLabor') return item;
    return {
      id: 'salesLabor',
      enabled: true,
      column: cleanHomeLayoutColumn_(item.column),
      style: cleanHomeLayoutStyle_(item.style)
    };
  });
}

function cleanHomeLayoutWidget_(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  var id = String(raw.id || '').trim();
  if (!HOME_LAYOUT_WIDGET_IDS_[id]) return null;
  return {
    id: id,
    enabled: HOME_LAYOUT_PINNED_WIDGETS_[id] ? true : (raw.enabled === true || raw.enabled === 'true' || raw.enabled === 1),
    column: cleanHomeLayoutColumn_(raw.column),
    style: cleanHomeLayoutStyle_(raw.style)
  };
}

function parseHomeLayoutConfig_(raw) {
  var fallback = emptyHomeLayoutConfig_();
  var value = raw;
  if (raw == null || raw === '') return fallback;
  if (typeof raw === 'string') {
    try { value = JSON.parse(raw); } catch (err) { return fallback; }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fallback;
  var layouts = [];
  var seen = {};
  var incoming = Array.isArray(value.layouts) ? value.layouts : [];
  for (var i = 0; i < incoming.length; i++) {
    if (layouts.length >= HOME_LAYOUT_MAX_CUSTOM_) break;
    var item = incoming[i];
    if (!item || typeof item !== 'object') continue;
    var id = cleanHomeLayoutId_(item.id);
    var name = String(item.name == null ? '' : item.name).trim();
    if (!id || !name || name.length > HOME_LAYOUT_NAME_MAX_ || seen[id]) continue;
    var starter = String(item.starter || 'scratch').trim();
    if (!HOME_LAYOUT_STARTERS_[starter]) starter = 'scratch';
    var widgets = [];
    var widgetSeen = {};
    var rawWidgets = Array.isArray(item.widgets) ? item.widgets : [];
    for (var w = 0; w < rawWidgets.length; w++) {
      var widget = cleanHomeLayoutWidget_(rawWidgets[w]);
      if (!widget || widgetSeen[widget.id]) continue;
      widgetSeen[widget.id] = true;
      widgets.push(widget);
    }
    widgets = ensurePinnedHomeLayoutWidgets_(widgets);
    seen[id] = true;
    layouts.push({ id: id, name: name, starter: starter, widgets: widgets });
  }
  var activeId = String(value.activeId || '').trim();
  if (activeId !== 'scorecard' && !seen[activeId]) activeId = 'scorecard';
  return { activeId: activeId, layouts: layouts };
}

function validateHomeLayoutConfig_(raw) {
  var value = raw;
  if (typeof raw === 'string') {
    try { value = JSON.parse(raw); } catch (err) {
      throw fail_('Those layout settings could not be read.', 'bad-request');
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw fail_('Those layout settings could not be read.', 'bad-request');
  }
  var layouts = Array.isArray(value.layouts) ? value.layouts : [];
  if (layouts.length > HOME_LAYOUT_MAX_CUSTOM_) {
    throw fail_('You can save up to 3 custom layouts. Delete one to add another.', 'bad-request');
  }
  var seen = {};
  for (var i = 0; i < layouts.length; i++) {
    var item = layouts[i];
    if (!item || typeof item !== 'object') throw fail_('That layout could not be saved.', 'bad-request');
    var nameError = homeLayoutNameError_(item.name);
    if (nameError) throw fail_(nameError, 'bad-request');
    var id = cleanHomeLayoutId_(item.id);
    if (!id || seen[id]) throw fail_('That layout could not be saved.', 'bad-request');
    seen[id] = true;
    var widgets = Array.isArray(item.widgets) ? item.widgets : [];
    for (var w = 0; w < widgets.length; w++) {
      if (!cleanHomeLayoutWidget_(widgets[w])) throw fail_('That layout could not be saved.', 'bad-request');
    }
  }
  var parsed = parseHomeLayoutConfig_(value);
  var activeId = String(value.activeId || '').trim() || 'scorecard';
  if (activeId !== 'scorecard' && !seen[activeId]) {
    throw fail_('That layout could not be saved.', 'bad-request');
  }
  parsed.activeId = activeId === 'scorecard' || seen[activeId] ? activeId : 'scorecard';
  return parsed;
}

function readHomeLayoutConfig_(user) {
  return parseHomeLayoutConfig_(user && user.homeLayoutConfig);
}

function getHomeLayoutConfig_(user) {
  var fresh = findUserById_(user && user.userId) || user;
  return { ok: true, homeLayoutConfig: readHomeLayoutConfig_(fresh) };
}

function saveHomeLayoutConfig_(body, user) {
  if (!user || !user.userId) throw fail_('Sign in required.', 'unauthorized');
  var incoming = body && (body.homeLayoutConfig != null ? body.homeLayoutConfig : body.config);
  var config = validateHomeLayoutConfig_(incoming);
  ensureNamedColumns_('Users', USER_HOME_LAYOUT_COLUMNS);
  setUserFields_(user.userId, { homeLayoutConfig: JSON.stringify(config) });
  return { ok: true, homeLayoutConfig: config };
}

function toPublicUser_(u) {
  return {
    userId: String(u.userId || ''),
    name: String(u.name || ''),
    email: String(u.email || ''),
    role: String(u.role || ''),
    store: String(u.store || ''),
    admin: isAdmin_(u),
    storeRoles: editableStoreRoles_(u),
    extraPermissions: userOverrides_(u).extraPermissions,
    removedPermissions: userOverrides_(u).removedPermissions,
    active: isTruthyActive_(u.active),
    bot: isBotUser_(u),
    mustChangePassword: isTruthyActive_(u.mustChangePassword),
    avatarDataUrl: safePublicAvatar_(u.avatarDataUrl),
    mobile: String(u.mobile || '').trim()
  };
}

function toAdminUser_(u) {
  var pub = toPublicUser_(u);
  delete pub.avatarDataUrl;
  pub.hasPassword = !!String(u.passwordHash || '').trim();
  pub.locked = userLockActive_(u);
  pub.last_login_at = String(u.last_login_at || '').trim();
  return pub;
}

function toListedUser_(u) {
  var pub = toAdminUser_(u);
  pub.avatarDataUrl = safePublicAvatar_(u.avatarDataUrl);
  return pub;
}

function userLockActive_(user) {
  if (!user || !user.lockedUntil) return false;
  var t = new Date(user.lockedUntil).getTime();
  return isFinite(t) && t > now_().getTime();
}

function setUserFields_(userId, fields) {
  // Role, store, permission, password, or active changes must not be hidden by
  // a cached session.
  bumpAuthRev_();
  ensureNamedColumns_('Users', USER_AUTH_COLUMNS);
  var info = sheetIndex_(getSheet_('Users'));
  var idCol = info.map.userId;
  if (idCol == null) throw fail_('Users sheet is missing userId.', 'schema');
  for (var i = 1; i < info.data.length; i++) {
    if (String(info.data[i][idCol]) !== String(userId)) continue;
    Object.keys(fields).forEach(function (name) {
      if (info.map[name] == null) {
        ensureColumn_(info.sheet, name);
        info = sheetIndex_(info.sheet);
      }
      writeCell_(info, i, name, fields[name]);
    });
    return;
  }
  throw fail_('User not found.', 'not-found');
}

function failKey_(email) {
  return 'loginfail:' + (normalizeEmailKey_(email) || '(blank)');
}

function readFailState_(email) {
  var raw = null;
  try { raw = CacheService.getScriptCache().get(failKey_(email)); } catch (err) { raw = null; }
  if (!raw) return { count: 0, lockUntil: 0 };
  try {
    var parsed = JSON.parse(raw);
    return { count: Number(parsed.count) || 0, lockUntil: Number(parsed.lockUntil) || 0 };
  } catch (err2) {
    return { count: 0, lockUntil: 0 };
  }
}

function writeFailState_(email, state) {
  try {
    CacheService.getScriptCache().put(failKey_(email), JSON.stringify(state), 21600);
  } catch (err) {}
}

function clearFailState_(email) {
  try { CacheService.getScriptCache().remove(failKey_(email)); } catch (err) {}
}

function cacheLockActive_(email) {
  var state = readFailState_(email);
  return !!(state.lockUntil && state.lockUntil > now_().getTime());
}

function noteLoginFailure_(email, user, lockedMessage, failMessage) {
  var state = readFailState_(email);
  if (state.lockUntil && state.lockUntil <= now_().getTime()) state = { count: 0, lockUntil: 0 };
  state.count += 1;
  var locked = state.count >= LOGIN_MAX_FAILS;
  if (locked) state.lockUntil = now_().getTime() + LOGIN_LOCK_MS;
  writeFailState_(email, state);
  if (user) {
    var count = Number(user.failedLoginCount) || 0;
    if (user.lockedUntil && !userLockActive_(user)) count = 0;
    count += 1;
    var fields = { failedLoginCount: count };
    if (count >= LOGIN_MAX_FAILS) fields.lockedUntil = new Date(now_().getTime() + LOGIN_LOCK_MS).toISOString();
    try { setUserFields_(user.userId, fields); } catch (err) {}
    if (count >= LOGIN_MAX_FAILS) locked = true;
  }
  if (locked) {
    throw fail_(lockedMessage || 'Too many sign-in attempts. Wait 15 minutes and try again.', 'locked');
  }
  throw fail_(failMessage || 'Email or password is incorrect.', 'bad-login');
}

function assertLoginAllowed_(email, user, lockedMessage) {
  if (cacheLockActive_(email) || userLockActive_(user)) {
    throw fail_(lockedMessage || 'Too many sign-in attempts. Wait 15 minutes and try again.', 'locked');
  }
}

function clearLoginFailures_(email, user) {
  clearFailState_(email);
  if (user && (Number(user.failedLoginCount) || user.lockedUntil)) {
    try { setUserFields_(user.userId, { failedLoginCount: 0, lockedUntil: '' }); } catch (err) {}
  }
}

function iterationsFor_(user) {
  var n = Number(user && user.passwordIterations);
  if (!n || n < 1 || n > 20000) return PASSWORD_ITERATIONS;
  return n;
}

function purgeExpiredSessions_() {
  var sheet = getSheet_('Sessions');
  var data = sheet.getDataRange().getValues();
  if (!data || data.length < 2) return;
  var headers = trimHeaders_(data[0]);
  var expCol = headers.indexOf('expiresAt');
  var revCol = headers.indexOf('revoked');
  if (expCol < 0) return;
  var now = now_().getTime();
  for (var i = data.length - 1; i >= 1; i--) {
    var exp = new Date(data[i][expCol]).getTime();
    var revoked = revCol >= 0 && isTruthyActive_(data[i][revCol]);
    if (revoked || !isFinite(exp) || exp <= now) deleteSheetRow_(sheet, i + 1);
  }
}

function issueSession_(userId) {
  ensureSessionsSheet_();
  purgeExpiredSessions_();
  var token = bytesToBase64_(randomBytes_(32)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  var tokenHash = sha256Hex_(token);
  var created = now_();
  var exp = new Date(created.getTime() + SESSION_MS);
  appendRowByHeaders_(getSheet_('Sessions'), {
    tokenHash: tokenHash,
    userId: String(userId),
    expiresAt: exp.toISOString(),
    createdAt: created.toISOString(),
    revoked: false
  });
  return { token: token, expiresAt: exp.toISOString() };
}

function findSessionRow_(tokenHash) {
  ensureSessionsSheet_();
  if (SCHEMA_READONLY_ && !SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sessions')) return null;
  var info = sheetIndex_(getSheet_('Sessions'));
  var col = info.map.tokenHash;
  if (col == null) return null;
  for (var i = 1; i < info.data.length; i++) {
    if (String(info.data[i][col]) === tokenHash) return { info: info, index: i };
  }
  return null;
}

function sessionRecordFromRow_(info, index) {
  var obj = {};
  info.headers.forEach(function (h, c) {
    if (!h) return;
    obj[h] = info.data[index][c];
  });
  return obj;
}

// Short-lived lookup of a signed-in session, so each request does not scan the
// Sessions tab. Only the token hash is stored as the key. Entries carry the
// auth revision they were written under; logout, password changes, account
// changes, and deactivation bump that revision (or remove the one token), so a
// revoked session is never served from the cache.
var SESSION_CACHE_TTL_SEC = 90;
var AUTH_REV_KEY_ = 'auth:rev:v1';
var SESSION_MEMO_ = null;

function authCache_() {
  try { return CacheService.getScriptCache(); } catch (err) { return null; }
}

function authRev_() {
  if (SESSION_MEMO_ && SESSION_MEMO_.rev != null) return SESSION_MEMO_.rev;
  var rev = '0';
  try {
    var cache = authCache_();
    rev = (cache && cache.get(AUTH_REV_KEY_)) || '0';
  } catch (err) { rev = '0'; }
  if (!SESSION_MEMO_) SESSION_MEMO_ = {};
  SESSION_MEMO_.rev = rev;
  return rev;
}

function bumpAuthRev_() {
  SESSION_MEMO_ = null;
  try {
    var cache = authCache_();
    if (cache) cache.put(AUTH_REV_KEY_, String(Date.now()) + '-' + String(Math.floor(Math.random() * 1000000)), 21600);
  } catch (err) {}
}

function sessionCacheKey_(tokenHash) {
  return 'sess:v1:' + String(tokenHash);
}

function forgetSessionCache_(tokenHash) {
  try {
    var cache = authCache_();
    if (cache) cache.remove(sessionCacheKey_(tokenHash));
  } catch (err) {}
}

function cachedSession_(tokenHash) {
  try {
    var cache = authCache_();
    if (!cache) return null;
    var raw = cache.get(sessionCacheKey_(tokenHash));
    if (!raw) return null;
    var hit = JSON.parse(raw);
    if (!hit || hit.rev !== authRev_() || !hit.userId) return null;
    return { userId: hit.userId, expiresAt: hit.expiresAt, revoked: false, kiosk: !!hit.kiosk, kioskStore: hit.kioskStore || '', kioskDeviceId: hit.kioskDeviceId || '' };
  } catch (err) {
    return null;
  }
}

function rememberSession_(tokenHash, rec) {
  try {
    var cache = authCache_();
    if (!cache) return;
    var exp = new Date(rec.expiresAt).getTime();
    if (!isFinite(exp)) return;
    // Never keep an entry past the session's own expiry.
    var ttl = Math.floor((exp - now_().getTime()) / 1000);
    if (ttl <= 0) return;
    ttl = Math.min(ttl, SESSION_CACHE_TTL_SEC);
    cache.put(sessionCacheKey_(tokenHash), JSON.stringify({
      rev: authRev_(),
      userId: String(rec.userId || ''),
      expiresAt: exp,
      kiosk: isTruthyActive_(rec.kiosk),
      kioskStore: String(rec.kioskStore || ''),
      kioskDeviceId: String(rec.kioskDeviceId || '')
    }), ttl);
  } catch (err) {}
}

function requireSession_(token) {
  var raw = String(token || '').trim();
  if (!raw) throw fail_('Sign in required.', 'unauthorized');
  var tokenHash = sha256Hex_(raw);
  var rec = cachedSession_(tokenHash);
  if (!rec) {
    var found = findSessionRow_(tokenHash);
    if (!found) throw fail_('Sign in required.', 'unauthorized');
    rec = sessionRecordFromRow_(found.info, found.index);
    if (!isTruthyActive_(rec.revoked)) rememberSession_(tokenHash, rec);
  }
  if (isTruthyActive_(rec.revoked)) throw fail_('Sign in required.', 'unauthorized');
  var exp = new Date(rec.expiresAt);
  if (!rec.expiresAt || isNaN(exp.getTime()) || exp.getTime() <= now_().getTime()) {
    throw fail_('Your session expired. Sign in again.', 'session-expired');
  }
  return rec;
}

function requireUser_(body) {
  var session = requireSession_(body && body.token);
  var user = findUserById_(session.userId);
  if (!user || !isTruthyActive_(user.active)) {
    throw fail_('Your account is inactive.', 'unauthorized');
  }
  // Store iPad sessions remember which device they came from.
  if (isTruthyActive_(session.kiosk)) {
    user = Object.assign({}, user);
    user.__storeIpadSession = { kiosk: true, kioskStore: session.kioskStore, kioskDeviceId: session.kioskDeviceId };
  }
  return user;
}

// Preview requests are ignored unless the real signed-in person is an admin.
// The effective user then goes through the same capability checks as anyone else.
function viewAsRequested_(body) {
  var raw = body && body.viewAs;
  if (raw == null || raw === '') return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) return raw;
  var userId = String(raw.userId || '').trim();
  var role = String(raw.role || '').trim();
  var stores = raw.stores;
  var hasStores = stores != null && !(Array.isArray(stores) && !stores.length);
  if (!userId && !role && !hasStores) return null;
  return raw;
}

function rolePreviewStoreCodes_(stores) {
  if (stores == null || (Array.isArray(stores) && stores.length === 0)) return PHYSICAL_STORE_CODES.slice();
  if (!Array.isArray(stores)) {
    throw fail_('Choose stores from the list, or leave them blank for all stores.', 'bad-store');
  }
  var codes = [];
  stores.forEach(function (item) {
    var code = normalizePhysicalStore_(item);
    if (PHYSICAL_STORE_CODES.indexOf(code) === -1) {
      throw fail_('Unknown store: ' + item + '. Use WPR, CPR, WZ, or SPZ.', 'bad-store');
    }
    if (codes.indexOf(code) === -1) codes.push(code);
  });
  if (!codes.length) return PHYSICAL_STORE_CODES.slice();
  return codes;
}

function rolePreviewUser_(role, stores) {
  var level = normalizeStoreLevel_(role);
  var picked = rolePreviewStoreCodes_(stores);
  var map = {};
  picked.forEach(function (code) { map[code] = level; });
  return {
    userId: 'view-as-role',
    name: storeLevelLabel_(level) || level,
    email: 'view-as@b6.invalid',
    role: level,
    store: summaryStoreFromMap_(map),
    active: true,
    store_roles: storeRolesJson_(map),
    mustChangePassword: false,
    avatarDataUrl: ''
  };
}

function resolveViewAs_(body, realUser) {
  var raw = viewAsRequested_(body);
  if (!raw) return null;
  if (!isAdmin_(realUser)) {
    throw fail_('Only an admin can view the app as someone else.', 'forbidden');
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw fail_('That preview could not be read.', 'bad-request');
  }
  var userId = String(raw.userId || '').trim();
  var role = String(raw.role || '').trim();
  if (userId && role) throw fail_('Pick a person or a level, not both.', 'bad-request');
  if (userId) {
    var found = findUserById_(userId);
    if (!found) throw fail_('That person is not on the list.', 'not-found');
    return {
      mode: 'user',
      user: found,
      public: { mode: 'user', readOnly: true, userId: String(found.userId || ''), role: '', stores: [] }
    };
  }
  if (!role) throw fail_('Pick a person or a level.', 'bad-request');
  var allStores = raw.stores == null || (Array.isArray(raw.stores) && raw.stores.length === 0);
  var preview = rolePreviewUser_(role, raw.stores);
  var chosen = allStores ? [] : rolePreviewStoreCodes_(raw.stores);
  return {
    mode: 'role',
    user: preview,
    public: { mode: 'role', readOnly: true, userId: '', role: String(preview.role || ''), stores: chosen }
  };
}

function meFor_(realUser, user, viewAs) {
  var pub = toPublicUser_(user);
  if (viewAs) pub.mustChangePassword = false;
  var payload = {
    ok: true,
    user: pub,
    stores: listMyStores_(user),
    actorAdmin: isAdmin_(realUser)
  };
  if (viewAs) payload.viewingAs = viewAs.public;
  payload.homeLayoutConfig = readHomeLayoutConfig_(realUser);
  var news = newsAccessPayload_(user);
  payload.canSeeNews = news.canSeeNews;
  payload.newsVisibleToManagers = news.newsVisibleToManagers;
  payload.newsDefaultLifetimeWeeks = news.newsDefaultLifetimeWeeks;
  payload.newsBrands = news.newsBrands;
  payload.newsAdmin = news.newsAdmin;
  payload.handbook = handbookStatusFor_(user);
  return payload;
}

function listViewAsTargets_(realUser) {
  if (!isAdmin_(realUser)) throw fail_('Only an admin can do that.', 'forbidden');
  var users = listUsers().map(function (user) {
    var pub = toPublicUser_(user);
    return {
      userId: pub.userId,
      name: pub.name,
      email: pub.email,
      role: pub.role,
      admin: pub.admin,
      store: pub.store,
      storeRoles: pub.storeRoles,
      active: pub.active
    };
  });
  users.sort(function (a, b) {
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
  return { ok: true, users: users };
}

function logout_(body) {
  var raw = String(body && body.token || '').trim();
  if (!raw) return { ok: true };
  var found = null;
  try { found = findSessionRow_(sha256Hex_(raw)); } catch (err) { found = null; }
  if (found && found.info.map.revoked != null) {
    writeCell_(found.info, found.index, 'revoked', true);
  }
  forgetSessionCache_(sha256Hex_(raw));
  return { ok: true };
}

function anyPasswordSet_() {
  var users = rowsToObjectsSkipping_(getSheet_('Users'), ['avatarDataUrl']);
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].passwordHash || '').trim()) return true;
  }
  return false;
}

// ---------- Bills directory (server-to-server) ----------
// The Bills backend calls { action: "billsDirectory", secret }. The secret lives only in Script
// Properties (BILLS_DIRECTORY_SECRET) on both projects, never in this public repo.
// The reply lists every user with the fields Bills needs to decide Bills access, plus whether the
// account is a bot. It never includes emails, phones, passwords, or profile photos.
var PROP_BILLS_DIRECTORY_SECRET = 'BILLS_DIRECTORY_SECRET';
function billsDirectory_(body) {
  var want = String(PropertiesService.getScriptProperties().getProperty(PROP_BILLS_DIRECTORY_SECRET) || '').trim();
  var got = String((body && body.secret) || '').trim();
  if (!want || want.length < 24 || !got || !safeEqual_(got, want)) {
    throw fail_('Not allowed.', 'forbidden');
  }
  var users = listUsers().map(function (u) {
    var over = userOverrides_(u);
    return {
      userId: String(u.userId || ''),
      name: String(u.name || ''),
      role: String(u.role || ''),
      store: String(u.store || ''),
      admin: isAdmin_(u),
      storeRoles: editableStoreRoles_(u),
      extraPermissions: over.extraPermissions,
      removedPermissions: over.removedPermissions,
      active: isTruthyActive_(u.active),
      bot: isBotUser_(u),
      // Contact details for Bills notifications. The Bills backend keeps them private.
      email: String(u.email || '').trim(),
      mobile: String(u.mobile || '').trim()
    };
  }).filter(function (u) { return u.userId; });
  return { ok: true, users: users };
}
function isBotUser_(u) {
  var v = u && u.bot;
  return v === true || ['true', 'yes', '1', 'bot'].indexOf(String(v == null ? '' : v).trim().toLowerCase()) >= 0;
}

function login_(body) {
  ensureNamedColumns_('Users', USER_AUTH_COLUMNS);
  ensureSessionsSheet_();
  var email = String(body.email || '');
  var password = String(body.password || '');
  var user = findUserByEmail_(email);
  if (user && isBotUser_(user)) user = null; // bots never sign in
  assertLoginAllowed_(email, user);
  if (password.length > 200) {
    noteLoginFailure_(email, user);
  }
  var rounds = user ? iterationsFor_(user) : PASSWORD_ITERATIONS;
  var salt = user && user.salt ? String(user.salt) : DUMMY_SALT_B64;
  var computed = hashPassword_(password, salt, rounds);
  var expected = user && user.passwordHash ? String(user.passwordHash) : DUMMY_EXPECTED_B64;
  var match = !!(user && user.passwordHash && safeEqual_(computed, expected));
  if (!match) noteLoginFailure_(email, user);
  clearLoginFailures_(email, user);
  if (Number(user.passwordIterations) !== PASSWORD_ITERATIONS) {
    try {
      var freshSalt = newSaltB64_();
      setUserFields_(user.userId, {
        salt: freshSalt,
        passwordHash: hashPassword_(password, freshSalt, PASSWORD_ITERATIONS),
        passwordIterations: PASSWORD_ITERATIONS
      });
    } catch (err) {}
  }
  var session = issueSession_(user.userId);
  if (!VIEW_AS_ACTIVE_) {
    try {
      setUserFields_(user.userId, { last_login_at: now_().toISOString() });
    } catch (err) {}
  }
  var fresh = findUserById_(user.userId) || user;
  var news = newsAccessPayload_(fresh);
  return {
    ok: true,
    token: session.token,
    expiresAt: session.expiresAt,
    mustChangePassword: isTruthyActive_(fresh.mustChangePassword),
    user: toPublicUser_(fresh),
    stores: listMyStores_(fresh),
    homeLayoutConfig: readHomeLayoutConfig_(fresh),
    canSeeNews: news.canSeeNews,
    newsVisibleToManagers: news.newsVisibleToManagers,
    newsDefaultLifetimeWeeks: news.newsDefaultLifetimeWeeks,
    newsBrands: news.newsBrands,
    newsAdmin: news.newsAdmin
  };
}

function bootstrapAdmin_(body) {
  ensureNamedColumns_('Users', USER_AUTH_COLUMNS);
  ensureSessionsSheet_();
  var props = PropertiesService.getScriptProperties();
  var secret = String(props.getProperty(PROP_BOOTSTRAP) || '');
  if (!secret) {
    throw fail_(
      'First-admin setup is not turned on. In Apps Script → Project Settings → Script properties, add BOOTSTRAP_SECRET with a long phrase only you know. Deploy a new version, create the admin, then delete that property.',
      'bootstrap-off'
    );
  }
  var setupLocked = 'Too many setup attempts. Wait 15 minutes and try again.';
  assertLoginAllowed_('__bootstrap__', null, setupLocked);
  if (!safeEqual_(String(body.bootstrapSecret || ''), secret)) {
    noteLoginFailure_('__bootstrap__', null, setupLocked, 'That setup phrase does not match.');
  }
  clearFailState_('__bootstrap__');
  if (anyPasswordSet_()) {
    throw fail_('An account already has a password. Sign in, or ask an admin to reset a password.', 'bootstrap-closed');
  }
  var name = normalizeRequiredText_(body.name, 'Name');
  var email = normalizeEmailKey_(body.email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw fail_('Enter a real email address.', 'bad-email');
  var password = normalizeNewPassword_(body.password);
  if (String(body.passwordConfirm || '') !== password) {
    throw fail_('The two passwords do not match.', 'bad-password');
  }
  var salt = newSaltB64_();
  var hash = hashPassword_(password, salt, PASSWORD_ITERATIONS);
  var existing = findUserByEmail_(email);
  var userId;
  if (existing) {
    userId = existing.userId;
    setUserFields_(userId, {
      name: name,
      role: 'admin',
      active: true,
      salt: salt,
      passwordHash: hash,
      passwordIterations: PASSWORD_ITERATIONS,
      mustChangePassword: false,
      failedLoginCount: 0,
      lockedUntil: ''
    });
  } else {
    userId = Utilities.getUuid();
    var store = 'ALL';
    try { store = normalizeAppliesToValue_(body.store || 'ALL'); } catch (err) { store = 'ALL'; }
    bumpAuthRev_();
    appendRowByHeaders_(getSheet_('Users'), {
      userId: userId,
      name: name,
      email: email,
      role: 'admin',
      store: store,
      active: true,
      passwordHash: hash,
      salt: salt,
      passwordIterations: PASSWORD_ITERATIONS,
      mustChangePassword: false,
      failedLoginCount: 0,
      lockedUntil: ''
    });
  }
  var session = issueSession_(userId);
  var user = findUserById_(userId);
  return {
    ok: true,
    token: session.token,
    expiresAt: session.expiresAt,
    mustChangePassword: false,
    user: toPublicUser_(user),
    stores: listMyStores_(user),
    homeLayoutConfig: readHomeLayoutConfig_(user),
    message: 'Admin account ready. Delete the BOOTSTRAP_SECRET script property when you are done.'
  };
}

// ---------- Self-service password reset ----------
// "Forgot password?" on the sign-in screen. Both actions are public.
// A reset record lives in Script Properties (not the sheet) and holds only
// SHA-256 hashes of the 6-digit code and the link token, never the values
// themselves. Records expire after 30 minutes and are removed on use.
var RESET_TTL_MS = 30 * 60 * 1000;
var RESET_MAX_ATTEMPTS = 5;
var RESET_MIN_GAP_MS = 60 * 1000;
var RESET_HOUR_MS = 60 * 60 * 1000;
var RESET_MAX_PER_HOUR = 5;
var RESET_RECORD_PREFIX = 'pwreset:';
var RESET_RATE_PREFIX = 'pwreset-rate:';
var RESET_NEUTRAL_MESSAGE = 'If an account exists for that email, we sent a reset link and 6-digit code.';
var RESET_BAD_CODE_MESSAGE = 'That code or link is not valid or has expired. Request a new one.';

function resetKeyFor_(prefix, email) {
  return prefix + sha256Hex_(normalizeEmailKey_(email)).slice(0, 40);
}

function readResetJson_(key) {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty(key);
    if (!raw) return null;
    var parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (err) {
    return null;
  }
}

function writeResetJson_(key, value) {
  PropertiesService.getScriptProperties().setProperty(key, JSON.stringify(value));
}

function deleteResetKey_(key) {
  try { PropertiesService.getScriptProperties().deleteProperty(key); } catch (err) {}
}

// Drop expired reset records and old rate-limit counters so Script Properties
// does not collect leftovers.
function cleanupPasswordResets_(nowMs) {
  try {
    var props = PropertiesService.getScriptProperties();
    var all = props.getProperties() || {};
    Object.keys(all).forEach(function (key) {
      var isRecord = key.indexOf(RESET_RECORD_PREFIX) === 0;
      var isRate = key.indexOf(RESET_RATE_PREFIX) === 0;
      if (!isRecord && !isRate) return;
      var parsed = null;
      try { parsed = JSON.parse(all[key]); } catch (err) { parsed = null; }
      var stale = !parsed;
      if (parsed && isRecord) stale = !(Number(parsed.expiresAt) > nowMs);
      if (parsed && isRate) stale = !(Number(parsed.windowStart) + RESET_HOUR_MS > nowMs);
      if (stale) props.deleteProperty(key);
    });
  } catch (err) {}
}

function randomSixDigitCode_() {
  var out = '';
  var guard = 0;
  while (out.length < 6 && guard < 20) {
    guard++;
    var bytes = randomBytes_(12);
    for (var i = 0; i < bytes.length && out.length < 6; i++) {
      // 250 is the largest multiple of 10 under 256, so each digit is equally likely.
      if (bytes[i] >= 250) continue;
      out += String(bytes[i] % 10);
    }
  }
  return out;
}

function randomResetToken_() {
  return bytesToBase64_(randomBytes_(32)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function resetLinkBase_() {
  var url = inviteAppUrl_();
  return url.replace(/#.*$/, '');
}

function passwordResetEmail_(name, email, code, token) {
  var base = resetLinkBase_();
  if (base.charAt(base.length - 1) !== '/') base += '/';
  var link = base + '#/reset-password?email=' + encodeURIComponent(email) + '&token=' + encodeURIComponent(token);
  var who = String(name || '').trim();
  var greeting = who ? ('Hi ' + who + ',') : 'Hi,';
  var subject = 'Reset your B6 Management App password';
  var body = greeting + '\n\n' +
    'Someone asked to reset the password for your B6 Management App account.\n\n' +
    'Your 6-digit code: ' + code + '\n\n' +
    'Or open this link to set a new password:\n' + link + '\n\n' +
    'The code and link expire in 30 minutes and can only be used once.\n\n' +
    'If you did not ask for this, you can ignore this email. Your password will stay the same.\n\n' +
    '— B6 Management App';
  var htmlBody = '<div style="font-family:Arial,Helvetica,sans-serif;color:#2B2118;line-height:1.5;max-width:560px;">' +
    '<div style="background:#451C1D;color:#F0E5D1;padding:16px 20px;border-radius:12px 12px 0 0;">' +
    '<strong style="font-size:20px;">B6 Management App</strong></div>' +
    '<div style="background:#FFFDF8;border:1px solid #E4D5BC;border-top:0;padding:20px;border-radius:0 0 12px 12px;">' +
    '<p>' + escapeMailHtml_(greeting) + '</p>' +
    '<p>Someone asked to reset the password for your B6 Management App account.</p>' +
    '<p>Your 6-digit code:</p>' +
    '<p style="font-size:32px;font-weight:700;letter-spacing:6px;margin:8px 0 16px;color:#451C1D;">' + escapeMailHtml_(code) + '</p>' +
    '<p><a href="' + escapeMailHtml_(link) + '" style="display:inline-block;background:#451C1D;color:#F0E5D1;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:10px;">Set a new password</a></p>' +
    '<p>The code and link expire in 30 minutes and can only be used once.</p>' +
    '<p>If you did not ask for this, you can ignore this email. Your password will stay the same.</p>' +
    '<p>— B6 Management App</p>' +
    '</div></div>';
  return { subject: subject, body: body, htmlBody: htmlBody, link: link };
}

function requestPasswordReset_(body) {
  var neutral = { ok: true, message: RESET_NEUTRAL_MESSAGE };
  var email = normalizeEmailKey_(body && body.email);
  if (!email || email.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return neutral;
  var nowMs = now_().getTime();
  cleanupPasswordResets_(nowMs);

  var rateKey = resetKeyFor_(RESET_RATE_PREFIX, email);
  var rate = readResetJson_(rateKey) || { windowStart: nowMs, count: 0, lastAt: 0 };
  if (!(Number(rate.windowStart) + RESET_HOUR_MS > nowMs)) rate = { windowStart: nowMs, count: 0, lastAt: 0 };
  if (Number(rate.lastAt) && nowMs - Number(rate.lastAt) < RESET_MIN_GAP_MS) return neutral;
  if (Number(rate.count) >= RESET_MAX_PER_HOUR) return neutral;
  rate.count = Number(rate.count) + 1;
  rate.lastAt = nowMs;
  writeResetJson_(rateKey, rate);

  var user = findUserByEmail_(email);
  if (!user || !isTruthyActive_(user.active) || isBotUser_(user)) return neutral;

  var code = randomSixDigitCode_();
  var token = randomResetToken_();
  var salt = bytesToBase64_(randomBytes_(16));
  writeResetJson_(resetKeyFor_(RESET_RECORD_PREFIX, email), {
    userId: String(user.userId || ''),
    salt: salt,
    codeHash: sha256Hex_(salt + ':code:' + code),
    tokenHash: sha256Hex_(salt + ':token:' + token),
    createdAt: nowMs,
    expiresAt: nowMs + RESET_TTL_MS,
    attempts: 0
  });
  try {
    var copy = passwordResetEmail_(user.name, String(user.email || email).trim(), code, token);
    MailApp.sendEmail({ to: String(user.email || email).trim(), subject: copy.subject, body: copy.body, htmlBody: copy.htmlBody });
  } catch (err) {
    try { console.error('password-reset-mail: ' + inviteMailError_(err)); } catch (e2) {}
  }
  return neutral;
}

function completePasswordReset_(body) {
  body = body || {};
  var email = normalizeEmailKey_(body.email);
  var code = String(body.code == null ? '' : body.code).replace(/\s+/g, '');
  var token = String(body.token == null ? '' : body.token).trim();
  // Check the new password first so a typo does not use up a guess.
  var next = normalizeNewPassword_(body.newPassword);
  if (body.passwordConfirm != null && String(body.passwordConfirm) !== next) {
    throw fail_('The two passwords do not match.', 'bad-password');
  }
  if (!email || (!code && !token)) throw fail_(RESET_BAD_CODE_MESSAGE, 'bad-reset');

  var nowMs = now_().getTime();
  var key = resetKeyFor_(RESET_RECORD_PREFIX, email);
  var record = readResetJson_(key);
  if (!record) throw fail_(RESET_BAD_CODE_MESSAGE, 'bad-reset');
  if (!(Number(record.expiresAt) > nowMs)) {
    deleteResetKey_(key);
    throw fail_(RESET_BAD_CODE_MESSAGE, 'bad-reset');
  }
  if (Number(record.attempts) >= RESET_MAX_ATTEMPTS) {
    deleteResetKey_(key);
    throw fail_(RESET_BAD_CODE_MESSAGE, 'bad-reset');
  }
  var salt = String(record.salt || '');
  var matched = false;
  if (token) matched = safeEqual_(sha256Hex_(salt + ':token:' + token), String(record.tokenHash || ''));
  if (!matched && code) matched = /^\d{6}$/.test(code) && safeEqual_(sha256Hex_(salt + ':code:' + code), String(record.codeHash || ''));
  if (!matched) {
    record.attempts = (Number(record.attempts) || 0) + 1;
    if (record.attempts >= RESET_MAX_ATTEMPTS) {
      deleteResetKey_(key);
      throw fail_('Too many wrong tries. Request a new reset code.', 'bad-reset');
    }
    writeResetJson_(key, record);
    throw fail_(RESET_BAD_CODE_MESSAGE, 'bad-reset');
  }

  var user = findUserById_(record.userId);
  if (!user || normalizeEmailKey_(user.email) !== email || !isTruthyActive_(user.active) || isBotUser_(user)) {
    deleteResetKey_(key);
    throw fail_(RESET_BAD_CODE_MESSAGE, 'bad-reset');
  }
  // One-time use: remove the record before changing the password.
  deleteResetKey_(key);
  ensureNamedColumns_('Users', USER_AUTH_COLUMNS);
  var freshSalt = newSaltB64_();
  setUserFields_(user.userId, {
    salt: freshSalt,
    passwordHash: hashPassword_(next, freshSalt, PASSWORD_ITERATIONS),
    passwordIterations: PASSWORD_ITERATIONS,
    mustChangePassword: false,
    failedLoginCount: 0,
    lockedUntil: ''
  });
  clearFailState_(user.email);
  // Anyone signed in with the old password is signed out.
  try { revokeSessionsForUser_(user.userId); } catch (err) {}
  return { ok: true, email: String(user.email || email).trim(), message: 'Your password was updated. Sign in with your new password.' };
}

function changeOwnPassword_(body, user) {
  var current = String(body.currentPassword || '');
  if (current.length > 200) throw fail_('Email or password is incorrect.', 'bad-login');
  var rounds = iterationsFor_(user);
  var computed = hashPassword_(current, String(user.salt || DUMMY_SALT_B64), rounds);
  if (!user.passwordHash || !safeEqual_(computed, String(user.passwordHash))) {
    throw fail_('The current password is incorrect.', 'bad-login');
  }
  var next = normalizeNewPassword_(body.newPassword);
  if (String(body.passwordConfirm || '') !== next) throw fail_('The two passwords do not match.', 'bad-password');
  if (safeEqual_(next, current)) throw fail_('Choose a different password than the one you have now.', 'bad-password');
  var salt = newSaltB64_();
  setUserFields_(user.userId, {
    salt: salt,
    passwordHash: hashPassword_(next, salt, PASSWORD_ITERATIONS),
    passwordIterations: PASSWORD_ITERATIONS,
    mustChangePassword: false,
    failedLoginCount: 0,
    lockedUntil: ''
  });
  bumpAuthRev_();
  return { ok: true, user: toPublicUser_(findUserById_(user.userId)) };
}

function setProfilePhoto_(body, user) {
  var photo = normalizeAvatarDataUrl_(body && body.avatarDataUrl);
  setUserFields_(user.userId, { avatarDataUrl: photo });
  return { ok: true, user: toPublicUser_(findUserById_(user.userId)) };
}

// Profile mobile number, used for Bills text notifications. Only the signed-in person changes their own.
function normalizeMobile_(raw) {
  var v = String(raw == null ? '' : raw).trim();
  if (!v) return '';
  if (!/^[+()\d\s.\-]{7,25}$/.test(v) || v.replace(/\D/g, '').length < 7) throw fail_('Enter a mobile number with at least 7 digits.', 'bad-mobile');
  return v;
}
function setOwnMobile_(body, user) {
  var mobile = normalizeMobile_(body && body.mobile);
  ensureNamedColumns_('Users', ['mobile']);
  setUserFields_(user.userId, { mobile: mobile });
  return { ok: true, user: toPublicUser_(findUserById_(user.userId)) };
}
// Bills asks the main app to copy an older Bills-only mobile number onto a profile that has none.
function billsCarryMobile_(body) {
  var want = String(PropertiesService.getScriptProperties().getProperty(PROP_BILLS_DIRECTORY_SECRET) || '').trim();
  var got = String((body && body.secret) || '').trim();
  if (!want || want.length < 24 || !got || !safeEqual_(got, want)) throw fail_('Not allowed.', 'forbidden');
  var u = findUserById_(String(body.userId || ''));
  if (!u) return { ok: false, error: 'not-found' };
  if (String(u.mobile || '').trim()) return { ok: true, carried: false };
  var mobile = '';
  try { mobile = normalizeMobile_(body.mobile); } catch (e) { return { ok: false, error: 'bad-mobile' }; }
  if (!mobile) return { ok: true, carried: false };
  ensureNamedColumns_('Users', ['mobile']);
  setUserFields_(u.userId, { mobile: mobile });
  return { ok: true, carried: true };
}

function readIncomingStoreRoles_(body) {
  if (!body || body.storeRoles == null) return null;
  return parseStoreRolesJson_(body.storeRoles);
}

function wantsPerStoreRoles_(body) {
  return !!(body && (body.storeRoles != null || body.admin === true || body.admin === false));
}

// Absent means leave the picture alone. A string, including "", is an admin setting it.
function readAdminAvatar_(body, actor) {
  if (!body || typeof body.avatarDataUrl !== 'string') return null;
  if (!isAdmin_(actor)) {
    throw fail_('Only an admin can set someone else\'s profile picture.', 'forbidden');
  }
  return normalizeAvatarDataUrl_(body.avatarDataUrl);
}

// A bot is a user-list entry that never signs in and gets no invite email. It exists so an Admin
// can pick it as a Bills approver. It gets a placeholder address on the reserved .invalid domain.
function addBotUser_(body, actor) {
  if (!isAdmin_(actor)) throw fail_('Only an admin can add a bot.', 'forbidden');
  var name = normalizeRequiredText_(body.name, 'Name');
  ensureNamedColumns_('Users', USER_AUTH_COLUMNS.concat(['bot']));
  var userId = Utilities.getUuid();
  var email = 'bot-' + userId.slice(0, 8) + '@b6.invalid';
  var roles = readIncomingStoreRoles_(body) || {};
  var anyStore = Object.keys(roles).some(function (k) { return String(roles[k] || '').trim() && String(roles[k]).trim().toLowerCase() !== 'none'; });
  var draft = { userId: userId, name: name, email: email, role: anyStore ? summaryRoleFromMap_(roles) : 'team', store: anyStore ? summaryStoreFromMap_(roles) : 'ALL', active: true };
  var overrides = { extraPermissions: [], removedPermissions: [] };
  if (body.extraPermissions != null || body.removedPermissions != null) {
    overrides = mergePermissionEdits_(actor, draft, body.extraPermissions, body.removedPermissions);
  }
  if (overrides.extraPermissions.indexOf('bills') < 0 && overrides.removedPermissions.indexOf('bills') < 0) overrides.extraPermissions.push('bills');
  bumpAuthRev_();
    appendRowByHeaders_(getSheet_('Users'), {
    userId: userId,
    name: name,
    email: email,
    role: draft.role,
    store: draft.store,
    active: true,
    store_roles: anyStore ? storeRolesJson_(roles) : '',
    extraPermissions: permissionListJson_(overrides.extraPermissions),
    removedPermissions: permissionListJson_(overrides.removedPermissions),
    passwordHash: '',
    salt: '',
    passwordIterations: '',
    mustChangePassword: false,
    failedLoginCount: 0,
    lockedUntil: '',
    last_login_at: '',
    bot: true
  });
  return { ok: true, user: toAdminUser_(findUserById_(userId)), bot: true, invite_sent: false };
}

function addUserAction_(body, actor) {
  if (body && body.bot === true) return addBotUser_(body, actor);
  var name = normalizeRequiredText_(body.name, 'Name');
  var email = normalizeEmailKey_(body.email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw fail_('Enter a real email address.', 'bad-email');
  if (findUserByEmail_(email)) throw fail_('That email is already in Users.', 'duplicate');
  var chosen = resolveNewUserPassword_(body);
  var password = chosen.password;
  var salt = newSaltB64_();
  var userId = Utilities.getUuid();
  var role;
  var store;
  var storeRoles = '';
  if (wantsPerStoreRoles_(body)) {
    var wantAdmin = body.admin === true || String(body.role || '').toLowerCase() === 'admin';
    if (wantAdmin && !isAdmin_(actor)) throw fail_('Only an admin can give someone admin access.', 'forbidden');
    var incoming = readIncomingStoreRoles_(body) || {};
    var next = mergeStoreRoleEdits_(actor, {}, incoming);
    if (wantAdmin) {
      role = 'admin';
      store = 'ALL';
      storeRoles = '';
    } else {
      role = summaryRoleFromMap_(next);
      store = summaryStoreFromMap_(next);
      storeRoles = storeRolesJson_(next);
    }
  } else {
    if (!isAdmin_(actor)) throw fail_('Only an admin can do that.', 'forbidden');
    role = normalizeRole_(body.role || 'manager');
    store = normalizeAppliesToValue_(body.store || 'ALL');
  }
  var avatar = readAdminAvatar_(body, actor);
  var draft = {
    userId: userId,
    name: name,
    email: email,
    role: role,
    store: store,
    active: true,
    store_roles: storeRoles
  };
  var overrides = { extraPermissions: [], removedPermissions: [] };
  if (body.extraPermissions != null || body.removedPermissions != null) {
    if (!actorCanCustomizeUser_(actor, draft) && !isAdmin_(actor)) {
      throw fail_('You can only change permissions for people at a store you manage.', 'forbidden');
    }
    overrides = mergePermissionEdits_(actor, draft, body.extraPermissions, body.removedPermissions);
  }
  var row = {
    userId: userId,
    name: name,
    email: email,
    role: role,
    store: store,
    active: true,
    store_roles: storeRoles,
    extraPermissions: permissionListJson_(overrides.extraPermissions),
    removedPermissions: permissionListJson_(overrides.removedPermissions),
    passwordHash: hashPassword_(password, salt, PASSWORD_ITERATIONS),
    salt: salt,
    passwordIterations: PASSWORD_ITERATIONS,
    mustChangePassword: body.mustChangePassword === false ? false : true,
    failedLoginCount: 0,
    lockedUntil: '',
    last_login_at: ''
  };
  if (avatar != null) row.avatarDataUrl = avatar;
  bumpAuthRev_();
    appendRowByHeaders_(getSheet_('Users'), row);
  var invite = sendUserInvite_(name, email, password, findUserById_(userId));
  var result = {
    ok: true,
    user: toAdminUser_(findUserById_(userId)),
    invite_sent: invite.invite_sent,
    invite_error: invite.invite_error
  };
  if (chosen.generated) result.temporaryPassword = password;
  return result;
}

function requireUserEditor_(user) {
  if (userHasCapability_(user, 'people')) return user;
  throw fail_('Only an admin, or Senior Management for their stores, can change people.', 'forbidden');
}

function editorPayload_(actor) {
  return {
    admin: isAdmin_(actor),
    userId: String(actor.userId || ''),
    role: String(actor.role || ''),
    storeRoles: editableStoreRoles_(actor),
    extraPermissions: userOverrides_(actor).extraPermissions,
    removedPermissions: userOverrides_(actor).removedPermissions,
    grantablePermissions: grantableCapabilities_(actor),
    stores: PHYSICAL_STORE_CODES.map(function (code) {
      return {
        code: code,
        label: PHYSICAL_STORE_LABELS[code] || code,
        canEdit: actorCanAssignStore_(actor, code)
      };
    })
  };
}

function assertCanTouchUser_(actor, user, forAccessChange) {
  if (isAdmin_(actor)) return;
  if (isAdmin_(user)) throw fail_('Only an admin can change an admin.', 'forbidden');
  if (!forAccessChange) return;
  var mines = gmStoreCodes_(actor);
  for (var i = 0; i < mines.length; i++) {
    if (userCanAccessStore_(user, mines[i])) return;
  }
  throw fail_('You can only reset or turn off someone who already works at a store you manage.', 'forbidden');
}

function countOtherActiveAdmins_(userId) {
  return listUsers().filter(function (u) {
    return isAdmin_(u) && isTruthyActive_(u.active) && String(u.userId) !== String(userId);
  }).length;
}

function updateUserAction_(body, actor) {
  var user = findUserById_(body.userId) || findUserByEmail_(body.email);
  if (!user) throw fail_('User not found.', 'not-found');
  assertCanTouchUser_(actor, user, false);
  var wantAdmin = isAdmin_(user);
  if (body.admin === true || String(body.role || '').toLowerCase() === 'admin') {
    if (!isAdmin_(actor)) throw fail_('Only an admin can give someone admin access.', 'forbidden');
    wantAdmin = true;
  } else if (body.admin === false) {
    if (!isAdmin_(actor)) throw fail_('Only an admin can change admin access.', 'forbidden');
    wantAdmin = false;
  }
  if (wantAdmin !== isAdmin_(user) && !wantAdmin && countOtherActiveAdmins_(user.userId) < 1 && isTruthyActive_(user.active)) {
    throw fail_('Keep at least one active admin.', 'forbidden');
  }
  var fields = {};
  if (body.name != null && String(body.name).trim()) fields.name = normalizeRequiredText_(body.name, 'Name');
  var touchAccess = body.storeRoles != null || body.admin === true || body.admin === false;
  var nextUser = {
    userId: user.userId,
    role: user.role,
    store: user.store,
    store_roles: user.store_roles != null ? user.store_roles : user.storeRoles,
    extraPermissions: user.extraPermissions,
    removedPermissions: user.removedPermissions
  };
  if (touchAccess) {
    var current = editableStoreRoles_(user);
    var incoming = readIncomingStoreRoles_(body);
    var next = incoming == null ? copyStoreRoleMap_(current) : mergeStoreRoleEdits_(actor, current, incoming);
    if (wantAdmin) {
      fields.role = 'admin';
      fields.store = 'ALL';
      fields.store_roles = '';
    } else {
      fields.role = summaryRoleFromMap_(next);
      fields.store = summaryStoreFromMap_(next);
      fields.store_roles = storeRolesJson_(next);
    }
    nextUser.role = fields.role;
    nextUser.store = fields.store;
    nextUser.store_roles = fields.store_roles;
  }
  var touchPermissions = body.extraPermissions != null || body.removedPermissions != null;
  if (touchPermissions || touchAccess) {
    if (touchPermissions && !actorCanCustomizeUser_(actor, user)) {
      throw fail_('You can only change permissions for people at a store you manage.', 'forbidden');
    }
    var extraIn = touchPermissions ? body.extraPermissions : user.extraPermissions;
    var removedIn = touchPermissions ? body.removedPermissions : user.removedPermissions;
    var overrides = touchPermissions
      ? mergePermissionEdits_(actor, nextUser, extraIn, removedIn)
      : normalizeOverrides_(nextUser, extraIn, removedIn);
    fields.extraPermissions = permissionListJson_(overrides.extraPermissions);
    fields.removedPermissions = permissionListJson_(overrides.removedPermissions);
    nextUser.extraPermissions = overrides.extraPermissions;
    nextUser.removedPermissions = overrides.removedPermissions;
  }
  assertKeepsOwnPeople_(actor, user, nextUser);
  var avatar = readAdminAvatar_(body, actor);
  if (avatar != null) fields.avatarDataUrl = avatar;
  if (!Object.keys(fields).length) throw fail_('Nothing to change.', 'bad-request');
  setUserFields_(user.userId, fields);
  return { ok: true, user: toAdminUser_(findUserById_(user.userId)) };
}

function resendUserInvite_(body, actor) {
  var user = findUserById_(body.userId) || findUserByEmail_(body.email);
  if (!user) throw fail_('User not found.', 'not-found');
  assertCanTouchUser_(actor, user, true);
  var temp = temporaryPassword_(12);
  var salt = newSaltB64_();
  setUserFields_(user.userId, {
    salt: salt,
    passwordHash: hashPassword_(temp, salt, PASSWORD_ITERATIONS),
    passwordIterations: PASSWORD_ITERATIONS,
    mustChangePassword: true,
    failedLoginCount: 0,
    lockedUntil: ''
  });
  clearFailState_(user.email);
  var invite = sendUserInvite_(user.name, user.email, temp, user);
  return {
    ok: true,
    user: toAdminUser_(findUserById_(user.userId)),
    invite_sent: invite.invite_sent,
    invite_error: invite.invite_error,
    temporaryPassword: temp
  };
}

function resetPassword_(body, admin) {
  var user = findUserById_(body.userId) || findUserByEmail_(body.email);
  if (!user) throw fail_('User not found.', 'not-found');
  assertCanTouchUser_(admin, user, true);
  var temp = temporaryPassword_();
  var salt = newSaltB64_();
  setUserFields_(user.userId, {
    salt: salt,
    passwordHash: hashPassword_(temp, salt, PASSWORD_ITERATIONS),
    passwordIterations: PASSWORD_ITERATIONS,
    mustChangePassword: true,
    failedLoginCount: 0,
    lockedUntil: ''
  });
  clearFailState_(user.email);
  return {
    ok: true,
    user: toAdminUser_(findUserById_(user.userId)),
    temporaryPassword: temp,
    message: 'Tell this person the temporary password. It is not saved in the sheet. They must choose a new one at next sign-in.'
  };
}

function setActive_(body, admin) {
  var user = findUserById_(body.userId);
  if (!user) throw fail_('User not found.', 'not-found');
  assertCanTouchUser_(admin, user, true);
  var want = !!body.active;
  if (!want && String(user.userId) === String(admin.userId)) {
    throw fail_('You cannot deactivate your own login.', 'forbidden');
  }
  if (!want && isAdmin_(user) && isTruthyActive_(user.active)) {
    var admins = listUsers().filter(function (u) {
      return isAdmin_(u) && isTruthyActive_(u.active);
    });
    if (admins.length <= 1) throw fail_('Keep at least one active admin.', 'forbidden');
  }
  setUserFields_(user.userId, { active: want });
  return { ok: true, user: toAdminUser_(findUserById_(user.userId)) };
}

function revokeSessionsForUser_(userId) {
  bumpAuthRev_();
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sessions');
  if (!sheet) return;
  var info = sheetIndex_(sheet);
  if (info.map.userId == null || info.map.revoked == null) return;
  for (var i = 1; i < info.data.length; i++) {
    if (String(info.data[i][info.map.userId]) !== String(userId)) continue;
    writeCell_(info, i, 'revoked', true);
  }
}

function deleteUserRow_(userId) {
  bumpAuthRev_();
  var sheet = getSheet_('Users');
  var data = sheet.getDataRange().getValues();
  var headers = trimHeaders_(data[0] || []);
  var col = headers.indexOf('userId');
  if (col < 0) throw fail_('Users sheet is missing userId.', 'schema');
  var removed = false;
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][col]) !== String(userId)) continue;
    deleteSheetRow_(sheet, i + 1);
    removed = true;
  }
  if (!removed) throw fail_('User not found.', 'not-found');
}

function deleteUser_(body, actor) {
  if (!isAdmin_(actor)) throw fail_('Only an admin can do that.', 'forbidden');
  var user = findUserById_(body && body.userId);
  if (!user) throw fail_('User not found.', 'not-found');
  if (String(user.userId) === String(actor.userId)) {
    throw fail_('You cannot delete your own account.', 'forbidden');
  }
  revokeSessionsForUser_(user.userId);
  deleteUserRow_(user.userId);
  return { ok: true, userId: String(user.userId) };
}

function requireAdmin_(user) {
  if (!isAdmin_(user)) throw fail_('Only an admin can do that.', 'forbidden');
  return user;
}

// --- stores, templates, questions, scoring ---

function normalizePhysicalStore_(store) {
  return String(store || '').trim().toUpperCase();
}

function assertPhysicalStore_(store) {
  var code = normalizePhysicalStore_(store);
  if (PHYSICAL_STORE_CODES.indexOf(code) === -1) {
    throw fail_(
      'Pick a store for this audit: WPR, CPR, WZ, or SPZ. (ALL / RANCH / ZIGGIS are for user access, not one audit.)',
      'bad-store'
    );
  }
  return code;
}

function normalizeAppliesToValue_(raw) {
  var s = String(raw == null ? '' : raw).trim().toUpperCase();
  if (!s || s === TEMPLATE_SCOPE_ALL) return TEMPLATE_SCOPE_ALL;
  if (s === TEMPLATE_SCOPE_RANCH) return TEMPLATE_SCOPE_RANCH;
  if (s === TEMPLATE_SCOPE_ZIGGIS) return TEMPLATE_SCOPE_ZIGGIS;
  var parts = s.split(/[,|;]+/).map(function (p) { return p.trim().toUpperCase(); }).filter(function (p) { return !!p; });
  if (!parts.length) return TEMPLATE_SCOPE_ALL;
  var uniq = [];
  parts.forEach(function (code) {
    if (PHYSICAL_STORE_CODES.indexOf(code) === -1) {
      throw fail_('Invalid store in Applies to: ' + code + '. Use WPR, CPR, WZ, SPZ, ALL, RANCH, or ZIGGIS.', 'bad-store');
    }
    if (uniq.indexOf(code) === -1) uniq.push(code);
  });
  uniq.sort();
  if (uniq.length === PHYSICAL_STORE_CODES.length) return TEMPLATE_SCOPE_ALL;
  return uniq.join(',');
}

function parseAppliesTo_(raw) {
  var normalized = normalizeAppliesToValue_(raw);
  if (normalized === TEMPLATE_SCOPE_ALL) return { mode: 'ALL', value: TEMPLATE_SCOPE_ALL, stores: PHYSICAL_STORE_CODES.slice() };
  if (normalized === TEMPLATE_SCOPE_RANCH) return { mode: 'RANCH', value: TEMPLATE_SCOPE_RANCH, stores: RANCH_STORES.slice() };
  if (normalized === TEMPLATE_SCOPE_ZIGGIS) return { mode: 'ZIGGIS', value: TEMPLATE_SCOPE_ZIGGIS, stores: ZIGGIS_STORES.slice() };
  return { mode: 'LIST', value: normalized, stores: normalized.split(',') };
}

function templateAppliesToStore_(template, storeCode) {
  var code = assertPhysicalStore_(storeCode);
  var applies = parseAppliesTo_(template && template.appliesTo);
  return applies.stores.indexOf(code) !== -1;
}

function userCoversPhysicalStore_(userStoreScope, physicalStore) {
  var code = assertPhysicalStore_(physicalStore);
  try {
    var covers = parseAppliesTo_(userStoreScope);
    return covers.stores.indexOf(code) !== -1;
  } catch (e) {
    return false;
  }
}

function listMyStores_(user) {
  return PHYSICAL_STORE_CODES.filter(function (code) {
    return userCanAccessStore_(user, code);
  }).map(function (code) {
    return {
      code: code,
      label: PHYSICAL_STORE_LABELS[code] || code,
      role: roleAtStore_(user, code)
    };
  });
}

function assertUserCoversStore_(user, storeCode) {
  var code = assertPhysicalStore_(storeCode);
  if (!userCanAccessStore_(user, code)) {
    throw fail_('Your account does not cover store ' + code + '.', 'forbidden');
  }
  return code;
}

function normalizeFullPointsAnswer_(raw) {
  var s = String(raw == null ? '' : raw).trim().toLowerCase();
  if (!s) return YESNO_FULL_DEFAULT;
  if (s === 'yes' || s === 'no') return s;
  throw fail_('Full-points answer must be Yes or No.', 'bad-question');
}

function isTodoRuleOff_(raw) {
  return String(raw == null ? '' : raw).trim().toUpperCase() === TODO_RULE_OFF;
}

function shouldProposeTodo_(todoIfImperfect) {
  return !isTodoRuleOff_(todoIfImperfect);
}

function todoTitleForQuestion_(q) {
  var raw = String((q && q.todoIfImperfect) || '').trim();
  if (!raw || isTodoRuleOff_(raw)) return 'Follow up: ' + ((q && q.text) || 'item');
  return raw;
}

function scoreYesNo_(question, answer) {
  var full = normalizeFullPointsAnswer_(question.fullPointsAnswer);
  var ans = String(answer || '').trim().toLowerCase();
  if (ans !== 'yes' && ans !== 'no') return 0;
  return ans === full ? (Number(question.points) || 0) : 0;
}

function parseOptions_(optionsText) {
  var map = {};
  var labels = [];
  if (!optionsText) return { map: map, labels: labels };
  String(optionsText).split('|').forEach(function (part) {
    var chunk = String(part || '').trim();
    if (!chunk) return;
    var idx = chunk.lastIndexOf(':');
    if (idx <= 0) return;
    var label = chunk.substring(0, idx).trim();
    var pts = Number(chunk.substring(idx + 1).trim());
    if (!label || !isFinite(pts) || isNaN(pts)) return;
    map[label] = pts;
    labels.push(label);
  });
  return { map: map, labels: labels };
}

function validateMultipleOptions_(optionsText) {
  var text = String(optionsText || '').trim();
  if (!text) throw fail_('Multiple-choice questions need options like Good:5|Fair:3|Poor:0.', 'bad-question');
  var parts = text.split('|').map(function (p) { return p.trim(); }).filter(function (p) { return !!p; });
  if (parts.length < 2) throw fail_('Add at least two answer choices.', 'bad-question');
  var map = {};
  var labels = [];
  parts.forEach(function (part) {
    var idx = part.lastIndexOf(':');
    if (idx <= 0) throw fail_('Each choice needs Label:points (got "' + part + '").', 'bad-question');
    var label = part.substring(0, idx).trim();
    var ptsRaw = part.substring(idx + 1).trim();
    if (!label) throw fail_('Choice label cannot be empty.', 'bad-question');
    if (Object.prototype.hasOwnProperty.call(map, label)) throw fail_('Duplicate choice label: ' + label, 'bad-question');
    var pts = Number(ptsRaw);
    if (!isFinite(pts) || isNaN(pts)) throw fail_('Points for "' + label + '" must be a number.', 'bad-question');
    if (pts < 0) throw fail_('Points for "' + label + '" cannot be negative.', 'bad-question');
    if (pts > 100) throw fail_('Points for "' + label + '" must be 100 or less.', 'bad-question');
    map[label] = pts;
    labels.push(label);
  });
  return {
    map: map,
    options: labels.map(function (label) { return label + ':' + map[label]; }).join('|')
  };
}

function normalizeQuestionType_(type) {
  var t = String(type || '').trim().toLowerCase();
  if (t === 'yesno' || t === 'multiple') return t;
  throw fail_('Supported question types: yesno, multiple.', 'bad-question');
}

function normalizeRequiredText_(value, label) {
  var text = String(value == null ? '' : value).trim();
  if (!text) throw fail_(label + ' is required.', 'bad-request');
  return text;
}

function normalizePoints_(points) {
  var n = Number(points);
  if (!isFinite(n) || isNaN(n)) throw fail_('Points must be a number.', 'bad-question');
  if (n < 0) throw fail_('Points cannot be negative.', 'bad-question');
  if (n > 100) throw fail_('Points must be 100 or less for now.', 'bad-question');
  return n;
}

function listTemplates() {
  return cachedTableRows_('Templates', function () {
    return rowsToObjects_(getSheet_('Templates'));
  });
}

// Short-lived copies of whole reference tabs (templates, people without
// photos). The key carries the write revision, which every successful save
// bumps, so a change made in the app shows up on the next read. A change typed
// straight into the spreadsheet can take up to TABLE_CACHE_TTL_SEC to show.
var TABLE_CACHE_TTL_SEC = 60;
var TABLE_CACHE_MAX_CHARS = 90000;
var TABLE_MEMO_ = null;
var DIRTY_TABLES_ = null;

function tableCacheRev_() {
  try {
    var cache = authCache_();
    if (!cache) return '';
    return (cache.get(HOME_CACHE_REV_KEY) || '0') + ':' + authRev_();
  } catch (err) { return ''; }
}

function cachedTableRows_(name, loader) {
  if (TABLE_MEMO_ && TABLE_MEMO_[name]) return TABLE_MEMO_[name];
  var dirty = !!(DIRTY_TABLES_ && DIRTY_TABLES_[name]);
  var rev = dirty ? '' : tableCacheRev_();
  var key = rev ? 'tbl:v1:' + name + ':' + rev : '';
  if (key) {
    try {
      var hit = authCache_().get(key);
      if (hit) {
        var parsed = JSON.parse(hit);
        if (Object.prototype.toString.call(parsed) === '[object Array]') {
          if (!TABLE_MEMO_) TABLE_MEMO_ = {};
          TABLE_MEMO_[name] = parsed;
          return parsed;
        }
      }
    } catch (err) {}
  }
  var rows = loader();
  if (key && !dirty) {
    try {
      var json = JSON.stringify(rows);
      if (json.length <= TABLE_CACHE_MAX_CHARS) authCache_().put(key, json, TABLE_CACHE_TTL_SEC);
    } catch (err2) {}
  }
  if (!TABLE_MEMO_) TABLE_MEMO_ = {};
  TABLE_MEMO_[name] = rows;
  return rows;
}

function findTemplateById_(templateId) {
  var id = String(templateId || '').trim();
  if (!id) throw fail_('Template id is required.', 'bad-request');
  // Lookups read the sheet itself, so a template saved earlier in the same
  // request is found even though the cached list is from before the save.
  var templates = rowsToObjects_(getSheet_('Templates'));
  for (var i = 0; i < templates.length; i++) {
    if (String(templates[i].templateId) === id) return templates[i];
  }
  throw fail_('Template not found.', 'not-found');
}

function toPlainTemplate_(t) {
  var applies = parseAppliesTo_(t && t.appliesTo);
  return {
    templateId: String(t.templateId || ''),
    name: String(t.name || ''),
    description: String(t.description || ''),
    createdByEmail: String(t.createdByEmail || ''),
    createdAt: t.createdAt ? String(t.createdAt) : '',
    appliesTo: applies.value,
    appliesMode: applies.mode,
    appliesStores: applies.stores.slice()
  };
}

function listQuestions_() {
  return cachedTableRows_('Questions', function () {
    return rowsToObjects_(getSheet_('Questions'));
  });
}

function getQuestionsForTemplate(templateId) {
  var questions = listQuestions_().filter(function (q) {
    return String(q.templateId) === String(templateId);
  });
  questions.sort(function (a, b) { return Number(a.order) - Number(b.order); });
  return questions;
}

function toPlainQuestion_(q) {
  var type = String(q.type || '');
  var fullPointsAnswer = '';
  try {
    fullPointsAnswer = type === 'yesno' ? normalizeFullPointsAnswer_(q.fullPointsAnswer) : '';
  } catch (err) {
    fullPointsAnswer = YESNO_FULL_DEFAULT;
  }
  var todoRaw = String(q.todoIfImperfect || '');
  return {
    questionId: String(q.questionId || ''),
    templateId: String(q.templateId || ''),
    order: Number(q.order) || 0,
    section: String(q.section || ''),
    text: String(q.text || ''),
    type: type,
    options: String(q.options || ''),
    points: Number(q.points) || 0,
    todoIfImperfect: todoRaw,
    todoEnabled: shouldProposeTodo_(todoRaw),
    fullPointsAnswer: fullPointsAnswer,
    requiresMedia: q.requiresMedia === true || String(q.requiresMedia || '').toUpperCase() === 'TRUE'
  };
}

function toAuditQuestion_(q) {
  var plain = toPlainQuestion_(q);
  var options = '';
  if (plain.type === 'multiple') options = parseOptions_(plain.options).labels.join('|');
  return {
    questionId: plain.questionId,
    order: plain.order,
    section: plain.section,
    text: plain.text,
    type: plain.type,
    options: options,
    requiresMedia: plain.requiresMedia
  };
}

function nextQuestionOrder_(templateId) {
  var questions = getQuestionsForTemplate(templateId);
  var maxOrder = 0;
  for (var i = 0; i < questions.length; i++) {
    var n = Number(questions[i].order) || 0;
    if (n > maxOrder) maxOrder = n;
  }
  return maxOrder + 1;
}

function listTemplatesForStore_(body, user) {
  var storeCode = requireCapabilityAtStore_(user, body.store, 'audits');
  var templates = listTemplates().filter(function (t) {
    return templateAppliesToStore_(t, storeCode);
  }).map(toPlainTemplate_);
  return { ok: true, store: storeCode, templates: templates };
}

function beginAudit_(body, user) {
  var storeCode = requireCapabilityAtStore_(user, body.store, 'audits');
  var template = findTemplateById_(body.templateId);
  if (!templateAppliesToStore_(template, storeCode)) {
    throw fail_('Checklist "' + (template.name || '') + '" does not apply to store ' + storeCode + '.', 'bad-store');
  }
  var questions = getQuestionsForTemplate(template.templateId);
  var maxScore = 0;
  questions.forEach(function (q) { maxScore += Number(q.points) || 0; });
  var auditId = Utilities.getUuid();
  appendRowByHeaders_(getSheet_('Audits'), {
    auditId: auditId,
    templateId: template.templateId,
    store: storeCode,
    auditorEmail: user.email,
    startedAt: now_(),
    completedAt: '',
    score: 0,
    maxScore: maxScore
  });
  return {
    ok: true,
    auditId: auditId,
    store: storeCode,
    storeLabel: PHYSICAL_STORE_LABELS[storeCode] || storeCode,
    templateName: String(template.name || ''),
    questions: questions.map(toAuditQuestion_)
  };
}

var PAUSE_KEEP_MS = 7 * 24 * 60 * 60 * 1000;
// Google Sheets rejects a cell longer than 50,000 characters. Stay under that.
var SHEET_CELL_LIMIT = 49000;

function ensurePausedAuditsSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('PausedAudits');
  if (sheet) return sheet;
  if (SCHEMA_READONLY_) return null;
  sheet = ss.insertSheet('PausedAudits');
  sheet.appendRow([
    'auditId', 'templateId', 'templateName', 'store', 'auditorEmail', 'auditorName',
    'sectionIndex', 'updatedAt', 'startedAt'
  ]);
  return sheet;
}

function ensurePausedAnswersSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('PausedAnswers');
  if (sheet) return sheet;
  sheet = ss.insertSheet('PausedAnswers');
  sheet.appendRow(['auditId', 'questionId', 'answer', 'note', 'mediaUrls']);
  return sheet;
}

function pausedAnswersSheetIfAny_() {
  return SpreadsheetApp.getActiveSpreadsheet().getSheetByName('PausedAnswers');
}

function pausedSheetIfAny_() {
  return SpreadsheetApp.getActiveSpreadsheet().getSheetByName('PausedAudits');
}

function pauseIsStale_(updatedAt, now) {
  if (updatedAt === null || updatedAt === undefined || updatedAt === '') return true;
  var t = new Date(updatedAt).getTime();
  if (!isFinite(t)) return false;
  return now.getTime() - t >= PAUSE_KEEP_MS;
}

function discardExpiredPausedAudits_() {
  var sheet = pausedSheetIfAny_();
  if (!sheet) return { removed: 0 };
  var data = sheet.getDataRange().getValues();
  if (!data || data.length < 2) return { removed: 0 };
  var headers = trimHeaders_(data[0]);
  var idCol = headers.indexOf('auditId');
  var updatedCol = headers.indexOf('updatedAt');
  if (idCol < 0) return { removed: 0 };
  var now = now_();
  var removed = 0;
  for (var i = data.length - 1; i >= 1; i--) {
    if (!String(data[i][idCol] || '').trim()) continue;
    var updated = updatedCol >= 0 ? data[i][updatedCol] : '';
    if (!pauseIsStale_(updated, now)) continue;
    var auditId = String(data[i][idCol]);
    deleteSheetRow_(sheet, i + 1);
    deletePausedAnswerRows_(auditId);
    deleteUnusedAuditRow_(auditId);
    removed++;
  }
  return { removed: removed };
}

function findPausedRow_(auditId) {
  var sheet = ensurePausedAuditsSheet_();
  var info = sheetIndex_(sheet);
  if (info.map.auditId == null) return null;
  for (var i = 1; i < info.data.length; i++) {
    if (String(info.data[i][info.map.auditId]) === String(auditId)) {
      return { info: info, index: i };
    }
  }
  return { info: info, index: -1 };
}

function readPausedObject_(info, index) {
  var obj = {};
  info.headers.forEach(function (h, c) {
    if (!h) return;
    obj[h] = info.data[index][c];
  });
  return obj;
}

function deletePausedAnswerRows_(auditId) {
  var sheet = pausedAnswersSheetIfAny_();
  if (!sheet) return 0;
  var data = sheet.getDataRange().getValues();
  if (!data.length) return 0;
  var headers = trimHeaders_(data[0]);
  var idCol = headers.indexOf('auditId');
  if (idCol < 0) return 0;
  var removed = 0;
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][idCol]) === String(auditId)) {
      deleteSheetRow_(sheet, i + 1);
      removed++;
    }
  }
  return removed;
}

function deletePausedByAuditId_(auditId) {
  deletePausedAnswerRows_(auditId);
  var sheet = pausedSheetIfAny_();
  if (!sheet) return false;
  var data = sheet.getDataRange().getValues();
  if (!data.length) return false;
  var headers = trimHeaders_(data[0]);
  var idCol = headers.indexOf('auditId');
  if (idCol < 0) return false;
  var removed = false;
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][idCol]) === String(auditId)) {
      deleteSheetRow_(sheet, i + 1);
      removed = true;
    }
  }
  return removed;
}

function readPausedAnswers_(auditId) {
  var sheet = pausedAnswersSheetIfAny_();
  if (!sheet) return [];
  return rowsToObjects_(sheet).filter(function (row) {
    return String(row.auditId) === String(auditId);
  }).map(function (row) {
    return {
      questionId: String(row.questionId || ''),
      answer: String(row.answer || ''),
      note: String(row.note || ''),
      mediaUrls: parseMediaUrlList_(row.mediaUrls || [])
    };
  });
}

function writePausedAnswers_(auditId, saved) {
  deletePausedAnswerRows_(auditId);
  var sheet = ensurePausedAnswersSheet_();
  Object.keys(saved).forEach(function (qid) {
    var item = saved[qid];
    appendRowByHeaders_(sheet, {
      auditId: auditId,
      questionId: qid,
      answer: item.answer,
      note: item.note,
      mediaUrls: (item.media || []).join('|')
    });
  });
}

function assertSheetCell_(value, label) {
  if (String(value == null ? '' : value).length > SHEET_CELL_LIMIT) {
    throw fail_(
      label + ' is too long to save in the sheet (limit about 50,000 characters). Shorten it and pause again.',
      'too-large'
    );
  }
}

function auditHasAnswers_(auditId) {
  var answers = rowsToObjects_(getSheet_('Answers'));
  for (var i = 0; i < answers.length; i++) {
    if (String(answers[i].auditId) === String(auditId)) return true;
  }
  return false;
}

function deleteUnusedAuditRow_(auditId) {
  if (auditHasPersistedTodos_(auditId) || auditHasAnswers_(auditId)) return false;
  var sheet = getSheet_('Audits');
  var data = sheet.getDataRange().getValues();
  if (!data.length) return false;
  var headers = trimHeaders_(data[0]);
  var idCol = headers.indexOf('auditId');
  if (idCol < 0) return false;
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][idCol]) === String(auditId)) deleteSheetRow_(sheet, i + 1);
  }
  return true;
}

function requirePauseAccess_(auditId, user) {
  var meta = getAuditMetaById_(auditId);
  var me = normalizeEmailKey_(user.email);
  var starter = normalizeEmailKey_(meta.auditorEmail);
  var isStarter = !!(starter && starter === me);
  if (!isAdmin_(user) && !userCanAccessStore_(user, meta.store)) {
    throw fail_('Your account no longer covers store ' + meta.store + '.', 'forbidden');
  }
  if (!isAdmin_(user) && !userHasCapabilityAtStore_(user, meta.store, 'audits')) {
    throw fail_('Your account cannot do that at ' + meta.store + '.', 'forbidden');
  }
  if (!isAdmin_(user) && !isStarter) {
    throw fail_('Only the person who started this audit, or an admin, can do that.', 'forbidden');
  }
  if (auditHasPersistedTodos_(meta.auditId)) {
    throw fail_('To-dos already exist for this audit.', 'locked');
  }
  return meta;
}

function starterName_(email) {
  var user = findUserByEmail_(email);
  if (user && user.name) return String(user.name);
  return String(email || '');
}

function collectPauseAnswers_(meta, answers) {
  var saved = {};
  (answers || []).forEach(function (a) {
    if (!a || !a.questionId) return;
    var q = questionOnTemplate_(meta.templateId, a.questionId);
    if (!q) throw fail_('A question on this audit was not found.', 'bad-answer');
    var answer = String(a.answer || '').trim();
    if (String(q.type).toLowerCase() === 'yesno' && answer) answer = answer.toLowerCase();
    var note = String(a.note || '');
    assertSheetCell_(answer, 'An answer');
    assertSheetCell_(note, 'A note');
    var mediaList = [];
    if (parseMediaUrlList_(a.mediaUrls || a.media || []).length) {
      mediaList = parseMediaUrlList_(normalizeAnswerMedia_(meta.auditId, q.questionId, a.mediaUrls || a.media || []));
      assertSheetCell_(mediaList.join('|'), 'The list of photos and videos');
    }
    if (answer) {
      var type = String(q.type || '').toLowerCase();
      if (type === 'yesno' && answer !== 'yes' && answer !== 'no') {
        throw fail_('Choose Yes or No for: ' + (q.text || 'a question'), 'bad-answer');
      }
      if (type === 'multiple') {
        var parsed = parseOptions_(q.options);
        if (!Object.prototype.hasOwnProperty.call(parsed.map, answer)) {
          throw fail_('That choice is not on the question: ' + (q.text || ''), 'bad-answer');
        }
      }
    }
    if (!answer && !String(note).trim() && !mediaList.length) return;
    saved[String(q.questionId)] = { answer: answer, note: note, media: mediaList };
  });
  return saved;
}

function publicPausedSummary_(row) {
  var store = String(row.store || '');
  return {
    auditId: String(row.auditId || ''),
    templateId: String(row.templateId || ''),
    templateName: String(row.templateName || ''),
    store: store,
    storeLabel: PHYSICAL_STORE_LABELS[store] || store,
    auditorEmail: String(row.auditorEmail || ''),
    auditorName: displayPersonName_(row.auditorEmail, row.auditorName),
    sectionIndex: Number(row.sectionIndex) || 0,
    updatedAt: row.updatedAt ? String(row.updatedAt) : '',
    startedAt: row.startedAt ? String(row.startedAt) : ''
  };
}

function pauseAudit_(body, user) {
  discardExpiredPausedAudits_();
  var meta = requirePauseAccess_(body.auditId, user);
  var sectionIndex = Number(body.sectionIndex);
  if (!isFinite(sectionIndex) || sectionIndex < 0 || sectionIndex > 100) {
    throw fail_('That section number is not valid.', 'bad-request');
  }
  sectionIndex = Math.floor(sectionIndex);
  var saved = collectPauseAnswers_(meta, body.answers || []);
  var template = findTemplateById_(meta.templateId);
  var found = findPausedRow_(meta.auditId);
  var nowIso = now_().toISOString();
  var fields = {
    templateId: meta.templateId,
    templateName: String(template.name || ''),
    store: meta.store,
    auditorEmail: meta.auditorEmail,
    auditorName: starterName_(meta.auditorEmail),
    sectionIndex: sectionIndex,
    updatedAt: nowIso
  };
  writePausedAnswers_(meta.auditId, saved);
  if (found.index < 0) {
    fields.auditId = meta.auditId;
    fields.startedAt = nowIso;
    appendRowByHeaders_(found.info.sheet, fields);
  } else {
    var existing = readPausedObject_(found.info, found.index);
    Object.keys(fields).forEach(function (name) {
      if (found.info.map[name] == null) {
        ensureColumn_(found.info.sheet, name);
        found.info = sheetIndex_(found.info.sheet);
      }
      writeCell_(found.info, found.index, name, fields[name]);
    });
    if (found.info.map.startedAt == null) {
      ensureColumn_(found.info.sheet, 'startedAt');
      found.info = sheetIndex_(found.info.sheet);
    }
    if (!existing.startedAt) writeCell_(found.info, found.index, 'startedAt', nowIso);
  }
  return {
    ok: true,
    auditId: meta.auditId,
    sectionIndex: sectionIndex,
    updatedAt: nowIso,
    message: 'Paused. Continue it from Home or from this store’s audit list.'
  };
}

function resumePausedAudit_(body, user) {
  discardExpiredPausedAudits_();
  var meta = requirePauseAccess_(body.auditId, user);
  var found = findPausedRow_(meta.auditId);
  if (!found || found.index < 0) {
    throw fail_('That paused audit is no longer saved.', 'not-found');
  }
  var row = readPausedObject_(found.info, found.index);
  if (pauseIsStale_(row.updatedAt, now_())) {
    deletePausedByAuditId_(meta.auditId);
    deleteUnusedAuditRow_(meta.auditId);
    throw fail_('That paused audit expired after 7 days and was removed.', 'not-found');
  }
  var template = findTemplateById_(meta.templateId);
  var questions = getQuestionsForTemplate(meta.templateId).map(toAuditQuestion_);
  var answers = readPausedAnswers_(meta.auditId);
  return {
    ok: true,
    auditId: meta.auditId,
    store: meta.store,
    storeLabel: PHYSICAL_STORE_LABELS[meta.store] || meta.store,
    templateId: meta.templateId,
    templateName: String(template.name || row.templateName || ''),
    sectionIndex: Number(row.sectionIndex) || 0,
    questions: questions,
    answers: answers,
    updatedAt: row.updatedAt ? String(row.updatedAt) : '',
    auditorEmail: String(meta.auditorEmail || ''),
    auditorName: displayPersonName_(meta.auditorEmail, row.auditorName)
  };
}

function listPausedAudits_(body, user) {
  // Read-only: expired pauses are hidden here and removed later by pause,
  // resume, or the reminder job, which already clean them up.
  var storeFilter = String(body.store || '').trim();
  if (storeFilter) {
    storeFilter = assertPhysicalStore_(storeFilter);
    if (!isAdmin_(user)) requireCapabilityAtStore_(user, storeFilter, 'audits');
  }
  if (!ensurePausedAuditsSheet_()) return { ok: true, paused: [] };
  var me = normalizeEmailKey_(user.email);
  var listNow = now_();
  var rows = rowsToObjects_(getSheet_('PausedAudits')).filter(function (row) {
    if (pauseIsStale_(row.updatedAt, listNow)) return false;
    if (storeFilter && String(row.store || '').toUpperCase() !== storeFilter) return false;
    if (!isAdmin_(user) && !userHasCapabilityAtStore_(user, row.store, 'audits')) return false;
    if (isAdmin_(user)) return true;
    return normalizeEmailKey_(row.auditorEmail) === me;
  }).map(publicPausedSummary_);
  rows.sort(function (a, b) {
    if (a.updatedAt === b.updatedAt) return String(a.templateName).localeCompare(String(b.templateName));
    return a.updatedAt < b.updatedAt ? 1 : -1;
  });
  return { ok: true, paused: rows };
}

function deletePausedAudit_(body, user) {
  var meta = requirePauseAccess_(body.auditId, user);
  var removed = deletePausedByAuditId_(meta.auditId);
  if (!removed) throw fail_('That paused audit is no longer saved.', 'not-found');
  deleteUnusedAuditRow_(meta.auditId);
  return { ok: true, auditId: meta.auditId };
}

function cellText_(value) {
  if (value == null || value === '') return '';
  if (Object.prototype.toString.call(value) === '[object Date]' ||
      (value && typeof value.getTime === 'function' && !(value instanceof String))) {
    try {
      var ms = value.getTime();
      if (typeof ms === 'number' && isFinite(ms)) return new Date(ms).toISOString();
    } catch (err) {}
  }
  return String(value);
}

function listSavedAudits_(body, user) {
  if (!isAdmin_(user)) throw fail_('Only an admin can do that.', 'forbidden');
  var store = assertPhysicalStore_(body.store);
  var names = {};
  listTemplates().forEach(function (row) {
    names[String(row.templateId)] = String(row.name || '');
  });
  var paused = {};
  var pauseSheet = pausedSheetIfAny_();
  if (pauseSheet) {
    rowsToObjects_(pauseSheet).forEach(function (row) {
      paused[String(row.auditId)] = true;
    });
  }
  var audits = rowsToObjects_(getSheet_('Audits')).filter(function (row) {
    return String(row.store || '').toUpperCase() === store;
  }).map(function (row) {
    var completedAt = cellText_(row.completedAt);
    return {
      auditId: String(row.auditId || ''),
      templateId: String(row.templateId || ''),
      templateName: names[String(row.templateId)] || 'Audit',
      store: store,
      auditorEmail: String(row.auditorEmail || ''),
      startedAt: cellText_(row.startedAt),
      completedAt: completedAt,
      score: Number(row.score) || 0,
      maxScore: Number(row.maxScore) || 0,
      paused: !!paused[String(row.auditId)],
      submitted: !!completedAt
    };
  }).filter(function (row) { return !!row.auditId; });
  audits.sort(function (a, b) {
    if (a.startedAt === b.startedAt) return String(a.templateName).localeCompare(String(b.templateName));
    return a.startedAt < b.startedAt ? 1 : -1;
  });
  return { ok: true, audits: audits };
}

function deleteAudit_(body, user) {
  if (!isAdmin_(user)) throw fail_('Only an admin can do that.', 'forbidden');
  var meta = getAuditMetaById_(body.auditId);
  deleteAnswersForAudit_(meta.auditId);
  deletePausedByAuditId_(meta.auditId);
  deleteRowsWhere_('Todos', 'auditId', meta.auditId);
  deleteRowsWhere_('Audits', 'auditId', meta.auditId);
  return { ok: true, auditId: meta.auditId };
}

function getAuditMetaById_(auditId) {
  var id = String(auditId || '').trim();
  if (!id) throw fail_('Audit id is required.', 'bad-request');
  var info = sheetIndex_(getSheet_('Audits'));
  if (info.map.auditId == null || info.map.store == null) {
    throw fail_('Audits sheet is missing auditId or store columns.', 'schema');
  }
  for (var i = 1; i < info.data.length; i++) {
    if (String(info.data[i][info.map.auditId]) === id) {
      return {
        auditId: id,
        store: assertPhysicalStore_(info.data[i][info.map.store]),
        auditorEmail: info.map.auditorEmail == null ? '' : String(info.data[i][info.map.auditorEmail] || ''),
        templateId: info.map.templateId == null ? '' : String(info.data[i][info.map.templateId] || ''),
        maxScore: info.map.maxScore == null ? 0 : (Number(info.data[i][info.map.maxScore]) || 0),
        rowIndex: i
      };
    }
  }
  throw fail_('Audit not found.', 'not-found');
}

function requireAuditActor_(auditId, user) {
  var meta = getAuditMetaById_(auditId);
  var me = normalizeEmailKey_(user.email);
  var auditor = normalizeEmailKey_(meta.auditorEmail);
  if (isAdmin_(user)) return meta;
  if (!userHasCapabilityAtStore_(user, meta.store, 'audits')) {
    throw fail_('Your account cannot do that at ' + meta.store + '.', 'forbidden');
  }
  if (!(auditor && auditor === me)) throw fail_('You cannot change this audit.', 'forbidden');
  return meta;
}

function questionOnTemplate_(templateId, questionId) {
  var questions = getQuestionsForTemplate(templateId);
  for (var i = 0; i < questions.length; i++) {
    if (String(questions[i].questionId) === String(questionId)) return questions[i];
  }
  return null;
}

function auditHasPersistedTodos_(auditId) {
  var id = String(auditId || '').trim();
  if (!id) return false;
  var todos = rowsToObjects_(getSheet_('Todos'));
  for (var i = 0; i < todos.length; i++) {
    if (String(todos[i].auditId || '') === id) return true;
  }
  return false;
}

function deleteAnswersForAudit_(auditId) {
  var id = String(auditId || '').trim();
  var sheet = getSheet_('Answers');
  var data = sheet.getDataRange().getValues();
  if (!data.length) return 0;
  var headers = trimHeaders_(data[0]);
  var auditCol = headers.indexOf('auditId');
  if (auditCol < 0) throw fail_('Answers sheet is missing auditId column.', 'schema');
  var removed = 0;
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][auditCol]) === id) {
      deleteSheetRow_(sheet, i + 1);
      removed++;
    }
  }
  return removed;
}

function scoreAnswer_(question, answer) {
  var type = String(question.type || '').toLowerCase();
  if (type === 'yesno') {
    var ans = String(answer || '').trim().toLowerCase();
    if (ans !== 'yes' && ans !== 'no') {
      throw fail_('Choose Yes or No for: ' + (question.text || 'a question'), 'bad-answer');
    }
    return scoreYesNo_(question, ans);
  }
  if (type === 'multiple') {
    var parsed = parseOptions_(question.options);
    if (!Object.prototype.hasOwnProperty.call(parsed.map, answer)) {
      throw fail_('That choice is not on the question: ' + (question.text || ''), 'bad-answer');
    }
    return parsed.map[answer];
  }
  throw fail_('This question type cannot be scored.', 'bad-question');
}

function submitAudit_(body, user) {
  var meta = requireAuditActor_(body.auditId, user);
  if (auditHasPersistedTodos_(meta.auditId)) {
    throw fail_(
      'To-dos already exist for this audit. Editing answers would leave those tasks out of date. Manage tasks under My to-dos, or start a new audit.',
      'locked'
    );
  }
  deleteAnswersForAudit_(meta.auditId);
  var questions = getQuestionsForTemplate(meta.templateId);
  var todoCandidates = [];
  var lineById = {};
  (body.answers || []).forEach(function (a) {
    if (!a || !String(a.answer || '').trim()) return;
    var q = null;
    for (var i = 0; i < questions.length; i++) {
      if (String(questions[i].questionId) === String(a.questionId)) q = questions[i];
    }
    if (!q) throw fail_('A question on this audit was not found.', 'bad-answer');
    var storedAnswer = String(a.answer).trim();
    if (String(q.type).toLowerCase() === 'yesno') storedAnswer = storedAnswer.toLowerCase();
    var pointsEarned = scoreAnswer_(q, storedAnswer);
    var mediaUrls = normalizeAnswerMedia_(meta.auditId, q.questionId, a.mediaUrls || a.media || []);
    appendRowByHeaders_(getSheet_('Answers'), {
      answerId: Utilities.getUuid(),
      auditId: meta.auditId,
      questionId: q.questionId,
      answer: storedAnswer,
      pointsEarned: pointsEarned,
      note: String(a.note || ''),
      mediaUrls: mediaUrls
    });
    var maxPts = Number(q.points) || 0;
    var failed = pointsEarned < maxPts;
    var todoTitle = '';
    if (failed && shouldProposeTodo_(q.todoIfImperfect)) {
      todoTitle = todoTitleForQuestion_(q);
      todoCandidates.push({
        questionId: String(q.questionId),
        questionText: String(q.text || ''),
        title: todoTitle,
        details: String(a.note || ''),
        pointsEarned: pointsEarned,
        maxPoints: maxPts,
        mediaUrls: mediaUrls,
        mediaCount: parseMediaUrlList_(mediaUrls).length
      });
    }
    lineById[String(q.questionId)] = {
      questionId: String(q.questionId),
      section: String(q.section || ''),
      text: String(q.text || ''),
      type: String(q.type || ''),
      answer: storedAnswer,
      note: String(a.note || ''),
      pointsEarned: pointsEarned,
      maxPoints: maxPts,
      failed: failed,
      unanswered: false,
      todoTitle: todoTitle,
      mediaUrls: mediaUrls
    };
  });
  var reportLines = questions.map(function (q) {
    var existing = lineById[String(q.questionId)];
    if (existing) return existing;
    return {
      questionId: String(q.questionId),
      section: String(q.section || ''),
      text: String(q.text || ''),
      type: String(q.type || ''),
      answer: '',
      note: '',
      pointsEarned: 0,
      maxPoints: Number(q.points) || 0,
      failed: false,
      unanswered: true,
      todoTitle: '',
      mediaUrls: ''
    };
  });
  var score = sumAuditScore_(meta.auditId);
  var info = sheetIndex_(getSheet_('Audits'));
  writeCell_(info, meta.rowIndex, 'completedAt', now_());
  writeCell_(info, meta.rowIndex, 'score', score);
  deletePausedByAuditId_(meta.auditId);
  return {
    ok: true,
    score: score,
    maxScore: meta.maxScore,
    auditId: meta.auditId,
    store: meta.store,
    auditorEmail: user.email,
    todoCandidates: todoCandidates,
    reportLines: reportLines,
    todosLocked: false
  };
}

function sumAuditScore_(auditId) {
  var answers = rowsToObjects_(getSheet_('Answers'));
  var score = 0;
  answers.forEach(function (a) {
    if (String(a.auditId) === String(auditId)) score += Number(a.pointsEarned) || 0;
  });
  return score;
}

function listEligibleAssigneesForStore_(physicalStore) {
  var storeCode = assertPhysicalStore_(physicalStore);
  return listUsers().filter(function (u) {
    if (!isTruthyActive_(u.active)) return false;
    return userHasCapabilityAtStore_(u, storeCode, 'todos');
  }).map(function (u) {
    return {
      email: String(u.email || ''),
      name: String(u.name || ''),
      role: roleAtStore_(u, storeCode) || String(u.role || ''),
      store: String(u.store || '')
    };
  });
}

function assertAssigneeEligibleForStore_(email, physicalStore) {
  var needle = normalizeEmailKey_(email);
  if (!needle) return '';
  var eligible = listEligibleAssigneesForStore_(physicalStore);
  for (var i = 0; i < eligible.length; i++) {
    if (normalizeEmailKey_(eligible[i].email) === needle) return eligible[i].email;
  }
  throw fail_(
    'Cannot assign to ' + email + ' for store ' + physicalStore + '. That person is inactive or their store access does not include this location.',
    'bad-assignee'
  );
}

function listAssignees_(body, user) {
  var meta = getAuditMetaById_(body.auditId);
  if (!isAdmin_(user) && !userHasCapabilityAtStore_(user, meta.store, 'audits')) {
    throw fail_('You cannot view assignees for this audit.', 'forbidden');
  }
  return { ok: true, store: meta.store, users: listEligibleAssigneesForStore_(meta.store) };
}

function splitTodoList_(raw) {
  if (raw == null || raw === '') return [];
  var parts = Array.isArray(raw) ? raw : String(raw).split(/[,|]/);
  var out = [];
  var seen = {};
  for (var i = 0; i < parts.length; i++) {
    var item = String(parts[i] == null ? '' : parts[i]).trim();
    if (!item) continue;
    var key = item.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    out.push(item);
  }
  return out;
}

function todoStoreCodes_(raw) {
  return splitTodoList_(raw).map(function (code) {
    return String(code || '').trim().toUpperCase();
  }).filter(Boolean);
}

function todoAssigneeEmails_(raw) {
  return splitTodoList_(raw);
}

function todoAssigneeKeys_(raw) {
  return todoAssigneeEmails_(raw).map(normalizeEmailKey_).filter(Boolean);
}

function todoHasAssignee_(todo, email) {
  var me = normalizeEmailKey_(email);
  if (!me) return false;
  return todoAssigneeKeys_(todo && todo.assignedTo).indexOf(me) !== -1;
}

function joinTodoValues_(list) {
  return (list || []).filter(Boolean).join(',');
}

function userCanAccessAnyTodoStore_(user, todo) {
  var stores = todoStoreCodes_(todo && todo.store);
  if (!stores.length) return true;
  if (isAdmin_(user)) return true;
  for (var i = 0; i < stores.length; i++) {
    if (userCanAccessStore_(user, stores[i])) return true;
  }
  return false;
}

function userHasTodosAtAnyStore_(user, stores) {
  if (!stores || !stores.length) return userHasCapability_(user, 'todos');
  for (var i = 0; i < stores.length; i++) {
    if (userHasCapabilityAtStore_(user, stores[i], 'todos')) return true;
  }
  return false;
}

function todoRoleRank_(role) {
  var r = String(role || '').toLowerCase().trim();
  if (r === 'admin') return 5;
  return STORE_LEVEL_RANK_[r] || 0;
}

function todoIsAdminOnly_(todo) {
  return String(todo && todo.assignedRole || '').toLowerCase() === 'admin' ||
    String(todo && todo.kind || '') === 'cert_report';
}

function todoAssignedByUser_(todo, user) {
  var by = normalizeEmailKey_(todo && todo.assignedBy);
  var me = normalizeEmailKey_(user && user.email);
  return !!(by && me && by === me);
}

function usersByEmailMap_() {
  var map = {};
  listUsers().forEach(function (person) {
    var key = normalizeEmailKey_(person && person.email);
    if (key) map[key] = person;
  });
  return map;
}

function todoHasLowerAssigneeAtViewerStores_(todo, user, people) {
  var stores = todoStoreCodes_(todo && todo.store);
  var assignees = todoAssigneeKeys_(todo && todo.assignedTo);
  if (!stores.length || !assignees.length) return false;
  var lookup = people || usersByEmailMap_();
  for (var s = 0; s < stores.length; s++) {
    var store = stores[s];
    if (!userCanAccessStore_(user, store)) continue;
    if (!isAdmin_(user) && !userHasCapabilityAtStore_(user, store, 'todos')) continue;
    var myRank = todoRoleRank_(roleAtStore_(user, store));
    if (!myRank) continue;
    for (var a = 0; a < assignees.length; a++) {
      var person = lookup[assignees[a]];
      if (!person || !isTruthyActive_(person.active)) continue;
      var theirRole = roleAtStore_(person, store);
      if (!theirRole) continue;
      var theirRank = todoRoleRank_(theirRole);
      if (theirRank > 0 && theirRank < myRank) return true;
    }
  }
  return false;
}

function todoUnassignedVisible_(todo, user) {
  if (todoAssigneeKeys_(todo && todo.assignedTo).length) return false;
  if (todoIsAdminOnly_(todo) && !isAdmin_(user)) return false;
  if (!isAdmin_(user) && !userHasCapability_(user, 'todos')) return false;
  var stores = todoStoreCodes_(todo && todo.store);
  if (!stores.length) return isAdmin_(user) || userHasCapability_(user, 'todos');
  if (isAdmin_(user)) return userCanAccessAnyTodoStore_(user, todo);
  return userHasTodosAtAnyStore_(user, stores);
}

function userCanSeeTodo_(todo, user, people) {
  if (!todo || !user) return false;
  if (isAdmin_(user)) return true;
  if (todoHasAssignee_(todo, user.email)) {
    if (!userCanAccessAnyTodoStore_(user, todo)) return false;
    return true;
  }
  if (todoIsAdminOnly_(todo)) return false;
  if (todoAssignedByUser_(todo, user)) return true;
  if (todoUnassignedVisible_(todo, user)) return true;
  if (todoHasLowerAssigneeAtViewerStores_(todo, user, people)) return true;
  return false;
}

function listStandaloneAssigneesForStore_(caller, physicalStore) {
  var storeCode = assertPhysicalStore_(physicalStore);
  return listUsers().filter(function (person) {
    if (!isTruthyActive_(person.active)) return false;
    return userCanAccessStore_(person, storeCode);
  }).map(function (person) {
    return {
      email: String(person.email || ''),
      name: String(person.name || ''),
      role: roleAtStore_(person, storeCode) || String(person.role || ''),
      roleAtStore: roleAtStore_(person, storeCode) || String(person.role || ''),
      store: String(person.store || '')
    };
  }).sort(function (a, b) {
    return String(a.name || a.email).localeCompare(String(b.name || b.email));
  });
}

function personCanAccessAnyStore_(person, stores) {
  for (var i = 0; i < (stores || []).length; i++) {
    if (userCanAccessStore_(person, stores[i])) return true;
  }
  return false;
}

function storesPersonCanAccess_(person, stores) {
  return (stores || []).filter(function (store) {
    return userCanAccessStore_(person, store);
  });
}

function assertStandaloneAssignee_(email, stores, caller) {
  var needle = normalizeEmailKey_(email);
  if (!needle) return '';
  var storeCodes = todoStoreCodes_(Array.isArray(stores) ? stores.join(',') : stores);
  if (!storeCodes.length) throw fail_('Pick at least one store.', 'bad-request');
  var person = findUserByEmail_(email);
  var storeLabel = storeCodes.join(', ');
  if (!person || !isTruthyActive_(person.active)) {
    throw fail_(
      'Cannot assign to ' + email + ' for store ' + storeLabel + '. That person is inactive or their store access does not include this location.',
      'bad-assignee'
    );
  }
  if (!personCanAccessAnyStore_(person, storeCodes)) {
    throw fail_(
      'Cannot assign to ' + email + ' for store ' + storeLabel + '. That person is inactive or their store access does not include this location.',
      'bad-assignee'
    );
  }
  return String(person.email || '');
}

function parseStandaloneStores_(body, user) {
  var raw = body && body.stores != null ? body.stores : (body && body.store);
  var requested = todoStoreCodes_(Array.isArray(raw) ? raw.join(',') : raw);
  if (!requested.length) throw fail_('Pick at least one store.', 'bad-request');
  return requested.map(function (code) {
    return requireCapabilityAtStore_(user, code, 'todos');
  });
}

function parseStandaloneAssignees_(body, stores) {
  var raw = body && body.assignees != null ? body.assignees : (body && body.assignedTo);
  var requested = todoAssigneeEmails_(Array.isArray(raw) ? raw.join(',') : raw);
  return requested.map(function (email) {
    return assertStandaloneAssignee_(email, stores);
  });
}

function standalonePeopleMode_(raw, assigneeCount) {
  if (assigneeCount < 2) return 'anyone';
  var mode = String(raw || 'anyone').toLowerCase().replace(/[_-]+/g, ' ').trim();
  if (mode === 'everyone' || mode === 'each' || mode === 'all' || mode === 'separate') return 'everyone';
  return 'anyone';
}

function standaloneStoreMode_(raw, storeCount) {
  if (storeCount < 2) return 'any';
  var mode = String(raw || 'each').toLowerCase().replace(/[_-]+/g, ' ').trim();
  if (mode === 'any' || mode === 'anyone' || mode === 'shared') return 'any';
  return 'each';
}

function standaloneCreatePlan_(stores, assignees, peopleMode, storeMode) {
  var rows = [];
  function peopleAtStore(store) {
    return assignees.filter(function (email) {
      var person = findUserByEmail_(email);
      return person && userCanAccessStore_(person, store);
    });
  }
  if (storeMode === 'each') {
    stores.forEach(function (store) {
      var here = peopleAtStore(store);
      if (!assignees.length) {
        rows.push({ store: store, assignedTo: '' });
        return;
      }
      if (!here.length) return;
      if (peopleMode === 'everyone') {
        here.forEach(function (email) {
          rows.push({ store: store, assignedTo: email });
        });
      } else {
        rows.push({ store: store, assignedTo: joinTodoValues_(here) });
      }
    });
  } else if (!assignees.length) {
    rows.push({ store: joinTodoValues_(stores), assignedTo: '' });
  } else if (peopleMode === 'everyone') {
    assignees.forEach(function (email) {
      var person = findUserByEmail_(email);
      var mine = storesPersonCanAccess_(person, stores);
      if (!mine.length) return;
      rows.push({ store: joinTodoValues_(mine), assignedTo: email });
    });
  } else {
    rows.push({ store: joinTodoValues_(stores), assignedTo: joinTodoValues_(assignees) });
  }
  if (!rows.length) {
    throw fail_('None of the selected people have access to the selected stores.', 'bad-assignee');
  }
  return rows;
}

function storesForTodoCreate_(user) {
  return listMyStores_(user).filter(function (store) {
    return userHasCapabilityAtStore_(user, store.code, 'todos');
  });
}

function listTodoCreateForm_(user) {
  var stores = storesForTodoCreate_(user);
  var assigneesByStore = {};
  stores.forEach(function (store) {
    assigneesByStore[store.code] = listStandaloneAssigneesForStore_(user, store.code);
  });
  var templates = [];
  var seen = {};
  listTemplates().forEach(function (template) {
    stores.forEach(function (store) {
      if (seen[template.templateId]) return;
      if (templateAppliesToStore_(template, store.code)) {
        seen[template.templateId] = true;
        templates.push({
          templateId: String(template.templateId),
          name: String(template.name || ''),
          appliesTo: String(template.appliesTo || 'ALL')
        });
      }
    });
  });
  return { ok: true, stores: stores, assigneesByStore: assigneesByStore, templates: templates };
}

function cleanTodoMeta_(value) {
  var text = String(value == null ? '' : value).trim();
  if (!text || text === 'undefined' || text === 'null' || text === 'Invalid Date') return '';
  return text;
}

function todoCreatedAtValue_(row) {
  if (!row) return '';
  var raw = row.createdAt;
  if (raw == null || raw === '') raw = row.created_at;
  return cleanTodoMeta_(raw);
}

function todoCreatedByValue_(row) {
  if (!row) return '';
  return cleanTodoMeta_(row.created_by || row.createdBy || row.assignedBy);
}

function resolveTodoCreatorName_(email, storedName) {
  var saved = cleanTodoMeta_(storedName);
  if (saved) return saved;
  var ref = cleanTodoMeta_(email);
  if (!ref) return '';
  var record = personRecord_(ref);
  if (record && cleanTodoMeta_(record.name)) return cleanTodoMeta_(record.name);
  if (record && cleanTodoMeta_(record.email)) return cleanTodoMeta_(record.email);
  return ref;
}

function todoLooksAutomated_(row) {
  return !!(row && cleanTodoMeta_(row.scheduleId));
}

function todoCreatedByNameValue_(row) {
  var stored = row && (row.created_by_name || row.createdByName);
  var email = todoCreatedByValue_(row);
  var name = resolveTodoCreatorName_(email, stored);
  if (name) return name;
  if (todoLooksAutomated_(row)) return 'System';
  return '';
}

function publicTodoCreated_(row) {
  var createdAt = todoCreatedAtValue_(row);
  return {
    createdAt: createdAt,
    created_at: createdAt,
    created_by: todoCreatedByValue_(row),
    created_by_name: todoCreatedByNameValue_(row)
  };
}

function todoCreatorStamp_(user) {
  var email = cleanTodoMeta_(user && user.email);
  var name = resolveTodoCreatorName_(email, user && user.name);
  return {
    createdAt: now_().toISOString(),
    assignedBy: email,
    created_by: email,
    created_by_name: name
  };
}

function scheduledTodoCreatorStamp_(schedule) {
  var email = cleanTodoMeta_(schedule && schedule.created_by);
  return {
    createdAt: now_().toISOString(),
    assignedBy: email,
    created_by: email,
    created_by_name: email ? resolveTodoCreatorName_(email, '') : 'System'
  };
}

function publicCreatedTodo_(row) {
  var due = parseDueCalendarDay_(row.dueDate);
  var created = publicTodoCreated_(row);
  return {
    todoId: String(row.todoId || ''),
    title: String(row.title || ''),
    details: String(row.details || ''),
    assignedTo: String(row.assignedTo || ''),
    store: String(row.store || ''),
    dueDate: due ? due.key : String(row.dueDate || ''),
    dueTime: effectiveTodoDueTime_(row.dueTime),
    due_date_locked: todoDueDateLocked_(row),
    status: canonicalTodoStatus_(row.status) || 'todo',
    kind: String(row.kind || ''),
    auditId: String(row.auditId || ''),
    createdAt: created.createdAt,
    created_at: created.created_at,
    created_by: created.created_by,
    created_by_name: created.created_by_name
  };
}

function createStandaloneTodo_(body, user) {
  var stores = parseStandaloneStores_(body, user);
  var title = clipText_(body.title, 140, 'Task');
  if (!title) throw fail_('A task title is required.', 'bad-request');
  var details = clipText_(body.details, 4000, 'Details');
  if (String(body.dueDate || '').trim() && !parseDueCalendarDay_(body.dueDate)) {
    throw fail_('That due date was not understood.', 'bad-request');
  }
  var dueKey = resolveTodoDueKey_(body.dueDate);
  var dueTime = resolveTodoDueTime_(body.dueTime);
  var dueDateLocked = dueDateLockedFromBody_(body);
  var assignees = parseStandaloneAssignees_(body, stores);
  var peopleMode = standalonePeopleMode_(body.peopleMode || body.assignMode, assignees.length);
  var storeMode = standaloneStoreMode_(body.storeMode, stores.length);
  var plan = standaloneCreatePlan_(stores, assignees, peopleMode, storeMode);
  ensureNamedColumns_('Todos', TODO_MARKER_COLUMNS.concat(TODO_CREATED_COLUMNS));
  var createdRows = [];
  var notifyRows = [];
  var creator = todoCreatorStamp_(user);
  plan.forEach(function (item) {
    var todoId = Utilities.getUuid();
    var row = {
      todoId: todoId,
      auditId: '',
      questionId: '',
      title: title,
      details: details,
      assignedTo: item.assignedTo,
      assignedBy: creator.assignedBy,
      store: item.store,
      dueDate: dueKey,
      dueTime: dueTime,
      due_date_locked: dueDateLocked,
      status: 'todo',
      mediaUrls: '',
      createdAt: creator.createdAt,
      created_by: creator.created_by,
      created_by_name: creator.created_by_name,
      completedAt: '',
      lastDueDateChange: '',
      kind: 'manual'
    };
    appendRowByHeaders_(getSheet_('Todos'), row);
    createdRows.push(row);
    var emails = todoAssigneeEmails_(item.assignedTo);
    if (!emails.length) {
      notifyRows.push({
        todoId: todoId,
        title: title,
        details: details,
        assignedTo: '',
        store: item.store,
        dueDate: dueKey,
        dueTime: dueTime,
        mediaUrls: ''
      });
      return;
    }
    emails.forEach(function (email) {
      notifyRows.push({
        todoId: todoId,
        title: title,
        details: details,
        assignedTo: email,
        store: item.store,
        dueDate: dueKey,
        dueTime: dueTime,
        mediaUrls: ''
      });
    });
  });
  var mail = notifyAssignmentDigests_(notifyRows, stores[0], function (email, storeCode) {
    assertStandaloneAssignee_(email, storeCode);
  });
  var assignedAny = createdRows.some(function (row) { return !!String(row.assignedTo || '').trim(); });
  var emailStatus = 'none';
  var emailMessage = assignedAny ? '' : 'No assignment email (left unassigned).';
  if (mail.attempted > 0 && mail.failed.length === 0) {
    emailStatus = 'ok';
    emailMessage = mail.sent === 1 ? 'Assignment email sent.' : 'Assignment emails sent.';
  } else if (mail.attempted > 0 && mail.sent > 0) {
    emailStatus = 'partial';
    emailMessage = 'To-do saved. The assignment email failed. Do not create it again.';
  } else if (mail.attempted > 0) {
    emailStatus = 'failed';
    emailMessage = 'To-do saved, but the assignment email failed. Do not create it again.';
  }
  var created = createdRows.map(publicCreatedTodo_);
  return {
    ok: true,
    todo: created[0],
    created: created,
    count: created.length,
    todos: listMyTodos_(user),
    emailStatus: emailStatus,
    emailMessage: emailMessage
  };
}

function userCanTouchTodo_(todo, user) {
  if (isAdmin_(user)) return true;
  if (todoIsAdminOnly_(todo)) return false;
  var stores = todoStoreCodes_(todo.store);
  var assignees = todoAssigneeKeys_(todo.assignedTo);
  var me = normalizeEmailKey_(user.email);
  // The person who owns the task can work it, even if their level cannot open
  // the rest of the To-Dos tools.
  if (assignees.length && assignees.indexOf(me) !== -1) {
    if (stores.length && !userCanAccessAnyTodoStore_(user, todo)) return false;
    return true;
  }
  // People who can see a task because they assigned it, because it is
  // unassigned at their store, or because an assignee is lower in the
  // hierarchy can also update its status and due date.
  return userCanSeeTodo_(todo, user);
}

function findTodo_(todoId) {
  var id = String(todoId || '').trim();
  if (!id) throw fail_('To-do id is required.', 'bad-request');
  var todos = rowsToObjects_(getSheet_('Todos'));
  for (var i = 0; i < todos.length; i++) {
    if (String(todos[i].todoId) === id) return todos[i];
  }
  throw fail_('To-do not found.', 'not-found');
}

function canonicalTodoStatus_(raw) {
  var s = String(raw == null ? '' : raw).toLowerCase().replace(/[’']/g, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s === 'open' || s === 'todo' || s === 'to do') return 'todo';
  if (s === 'in progress' || s === 'inprogress') return 'in_progress';
  if (s === 'done' || s === 'complete' || s === 'completed') return 'complete';
  if (s === 'cant do' || s === 'cantdo' || s === 'cannot do' || s === 'cannot') return 'cant_do';
  return '';
}

function isClosedTodoStatus_(raw) {
  var status = canonicalTodoStatus_(raw);
  return status === 'complete' || status === 'cant_do';
}

function todoStatusLabel_(raw) {
  var status = canonicalTodoStatus_(raw) || 'todo';
  if (status === 'in_progress') return 'In progress';
  if (status === 'complete') return 'Complete';
  if (status === 'cant_do') return "Can't do";
  return 'To do';
}

var HOME_CACHE_REV_KEY = 'home:rev:v1';
var HOME_CACHE_TTL_SEC = 120;
var HOME_CACHE_MAX_CHARS = 90000;

function bumpHomeCacheRev_() {
  try {
    CacheService.getScriptCache().put(HOME_CACHE_REV_KEY, String(Date.now()) + '-' + String(Math.floor(Math.random() * 1000000)), 21600);
  } catch (err) {}
}

// One cached Home per person and permission set, tied to the current revision.
// Returns '' when the cache cannot be used (preview, or CacheService trouble).
function homeCacheKey_(user) {
  if (VIEW_AS_ACTIVE_ || !user) return '';
  try {
    var rev = CacheService.getScriptCache().get(HOME_CACHE_REV_KEY) || '0';
    var caps = ['audits', 'todos', 'certs', 'logs', 'pastdue', 'issues'].map(function (cap) {
      return userHasCapability_(user, cap) ? '1' : '0';
    }).join('');
    var stores = listMyStores_(user).map(function (store) { return String(store.code || ''); }).sort().join(',');
    var material = [
      String(rev),
      String(user.userId || ''),
      normalizeEmailKey_(user.email),
      String(user.role || ''),
      String(user.admin || ''),
      String(user.store || ''),
      String(user.store_roles != null ? user.store_roles : (user.storeRoles || '')),
      String(user.extraPermissions != null ? user.extraPermissions : (user.extra_permissions || '')),
      String(user.removedPermissions != null ? user.removedPermissions : (user.removed_permissions || '')),
      stores,
      caps,
      String(calendarTodayParts_().key || '')
    ].join('|');
    return 'home:v1:' + sha256Hex_(material);
  } catch (err) {
    return '';
  }
}

function getHome_(user) {
  var cacheKey = homeCacheKey_(user);
  if (cacheKey) {
    try {
      var hit = CacheService.getScriptCache().get(cacheKey);
      if (hit) {
        var parsed = JSON.parse(hit);
        if (parsed && parsed.ok && parsed.home) return parsed;
      }
    } catch (err) {}
  }
  var result = buildHome_(user);
  if (cacheKey) {
    try {
      var json = JSON.stringify(result);
      if (json.length <= HOME_CACHE_MAX_CHARS) CacheService.getScriptCache().put(cacheKey, json, HOME_CACHE_TTL_SEC);
    } catch (err2) {}
  }
  return result;
}

function buildHome_(user) {
  var home = { paused: [], todos: [], sessions: [], logs: [], pastDue: null, issues: [] };
  function take(cap, fn, fallback) {
    if (!userHasCapability_(user, cap)) return fallback;
    try { return fn(); } catch (err) { return fallback; }
  }
  home.paused = take('audits', function () { return listPausedAudits_({}, user).paused || []; }, []);
  home.todos = take('todos', function () { return listMyTodos_(user) || []; }, []);
  home.sessions = take('certs', function () { return listCertHome_(user).sessions || []; }, []);
  home.logs = take('logs', function () {
    if (!SCHEMA_READONLY_) ensureLogSheets_();
    return (logTodayPayload_({}, user).items) || [];
  }, []);
  home.pastDue = take('pastdue', function () { return pastDue_(user); }, null);
  home.issues = take('issues', function () { return homeIssues_(user); }, []);
  return { ok: true, home: home };
}

function homeIssues_(user) {
  if (!userHasCapability_(user, 'issues')) return [];
  var sheet = ensureIssuesSheet_();
  if (!sheet) return [];
  var allowed = {};
  issueStoreCodes_(user).forEach(function (code) { allowed[code] = true; });
  var list = [];
  rowsToObjects_(sheet).forEach(function (row) {
    var store = String(row.store || '');
    if (!allowed[store]) return;
    var status = String(row.status || 'open').toLowerCase();
    if (status === 'resolved') return;
    list.push({
      issueId: String(row.id || ''),
      title: String(row.title || 'Issue'),
      store: store,
      category: String(row.category || ''),
      urgency: String(row.urgency || ''),
      status: status,
      createdAt: String(row.created_at || '')
    });
  });
  return list;
}

function listMyTodos_(user) {
  if (!SCHEMA_READONLY_) ensureNamedColumns_('Todos', TODO_MARKER_COLUMNS);
  var today = calendarTodayParts_();
  var people = usersByEmailMap_();
  var updatesByTodo = todoUpdatesByTodoId_();
  return rowsToObjects_(getSheet_('Todos')).filter(function (t) {
    if (isClosedTodoStatus_(t.status)) return false;
    return userCanSeeTodo_(t, user, people);
  }).map(function (t) {
    var due = parseDueCalendarDay_(t.dueDate);
    var dueTime = effectiveTodoDueTime_(t.dueTime);
    var delta = due ? daysFromToCalendar_(today, due) : null;
    var dueState = 'none';
    if (due) {
      if (todoIsPastDueNow_(due, dueTime)) dueState = 'past';
      else if (delta === 0) dueState = 'today';
      else dueState = 'upcoming';
    }
    var assignedBy = String(t.assignedBy || '');
    var created = publicTodoCreated_(t);
    var todoId = String(t.todoId || '');
    return {
      todoId: todoId,
      title: String(t.title || ''),
      details: String(t.details || ''),
      assignedTo: String(t.assignedTo || ''),
      assignedBy: assignedBy,
      assignedByName: displayPersonName_(assignedBy, ''),
      store: String(t.store || ''),
      dueDate: due ? due.key : '',
      dueTime: dueTime,
      due_date_locked: todoDueDateLocked_(t),
      dueState: dueState,
      status: canonicalTodoStatus_(t.status) || 'todo',
      mediaUrls: String(t.mediaUrls || ''),
      auditId: String(t.auditId || ''),
      kind: String(t.kind || ''),
      templateId: String(t.templateId || ''),
      scheduleId: String(t.scheduleId || ''),
      builderLink: certReportBuilderLink_(t),
      createdAt: created.createdAt,
      created_at: created.created_at,
      created_by: created.created_by,
      created_by_name: created.created_by_name,
      cantDoReason: String(t.cantDoReason || ''),
      updates: updatesByTodo[todoId] || [],
      canPostUpdate: userCanPostTodoUpdate_(t, user),
      canReassign: userCanTouchTodo_(t, user)
    };
  });
}

function listCompletedRequestTodos_(user) {
  if (!user) return [];
  var me = normalizeEmailKey_(user.email);
  var cutoff = now_().getTime() - 30 * 24 * 60 * 60 * 1000;
  return rowsToObjects_(getSheet_('Todos')).filter(function (t) {
    var kind = String(t.kind || '');
    if (kind !== 'request' && kind !== 'request_review') return false;
    if (canonicalTodoStatus_(t.status) !== 'complete') return false;
    if (todoAssigneeKeys_(t.assignedTo).indexOf(me) === -1) return false;
    var done = new Date(t.completedAt);
    if (isNaN(done.getTime()) || done.getTime() < cutoff) return false;
    return true;
  }).map(function (t) {
    return {
      todoId: String(t.todoId || ''),
      title: String(t.title || ''),
      store: String(t.store || ''),
      kind: String(t.kind || ''),
      status: 'complete',
      completedAt: String(t.completedAt || ''),
      completedByName: String(t.completedByName || ''),
      assignedTo: String(t.assignedTo || '')
    };
  }).sort(function (a, b) {
    return String(b.completedAt).localeCompare(String(a.completedAt));
  });
}

var FEEDBACK_HEADERS_ = ['id', 'submittedAt', 'username', 'email', 'name', 'role', 'feedbackType', 'feedback'];
var FEEDBACK_TYPES_ = ['Suggestions', 'Visual improvements', 'Bugs', 'Other'];
var FEEDBACK_MAX_CHARS_ = 5000;

function ensureFeedbackSheet_() {
  return ensureCertSheet_('Feedback', FEEDBACK_HEADERS_);
}

function feedbackUsername_(user) {
  var named = String(user && user.username || '').trim();
  if (named) return named;
  return String(user && user.email || '').trim();
}

function submitFeedback_(body, user) {
  var type = String(body && body.feedbackType || '').trim();
  if (FEEDBACK_TYPES_.indexOf(type) === -1) {
    throw fail_('Choose a feedback type.', 'bad-request');
  }
  var text = String(body && body.feedback != null ? body.feedback : '').trim();
  if (!text) throw fail_('Write your feedback before sending.', 'bad-request');
  if (text.length > FEEDBACK_MAX_CHARS_) {
    throw fail_('Feedback can be up to ' + FEEDBACK_MAX_CHARS_ + ' characters.', 'bad-request');
  }
  ensureFeedbackSheet_();
  var id = Utilities.getUuid();
  var submittedAt = now_().toISOString();
  appendRowByHeaders_(getSheet_('Feedback'), {
    id: id,
    submittedAt: submittedAt,
    username: feedbackUsername_(user),
    email: String(user && user.email || '').trim(),
    name: String(user && user.name || '').trim(),
    role: String(user && user.role || '').trim(),
    feedbackType: type,
    feedback: text
  });
  return { ok: true, id: id, submittedAt: submittedAt };
}

var TODO_UPDATE_HEADERS_ = ['id', 'todo_id', 'author_email', 'author_name', 'text', 'created_at'];
var TODO_UPDATE_MAX_CHARS_ = 2000;

function ensureTodoUpdatesSheet_() {
  return ensureCertSheet_('TodoUpdates', TODO_UPDATE_HEADERS_);
}

function publicTodoUpdate_(row) {
  return {
    id: String(row && row.id || ''),
    todo_id: String(row && row.todo_id || ''),
    author_email: String(row && row.author_email || ''),
    author_name: String(row && row.author_name || ''),
    text: String(row && row.text || ''),
    created_at: String(row && row.created_at || '')
  };
}

function todoUpdatesByTodoId_() {
  if (!SCHEMA_READONLY_ || SpreadsheetApp.getActiveSpreadsheet().getSheetByName('TodoUpdates')) ensureTodoUpdatesSheet_();
  if (!SpreadsheetApp.getActiveSpreadsheet().getSheetByName('TodoUpdates')) return {};
  var map = {};
  rowsToObjects_(getSheet_('TodoUpdates')).forEach(function (row) {
    var todoId = String(row.todo_id || '').trim();
    var id = String(row.id || '').trim();
    if (!todoId || !id) return;
    if (!map[todoId]) map[todoId] = [];
    map[todoId].push(publicTodoUpdate_(row));
  });
  Object.keys(map).forEach(function (todoId) {
    map[todoId].sort(function (a, b) {
      var byTime = String(a.created_at).localeCompare(String(b.created_at));
      if (byTime) return byTime;
      return String(a.id).localeCompare(String(b.id));
    });
  });
  return map;
}

// Assigned people can post. That is a named assignee, anyone on a shared
// task, or a person whose My To-Dos list includes a store-wide unassigned
// task. Managers who only see someone else's task on Other To-Dos cannot.
function userCanPostTodoUpdate_(todo, user) {
  if (!todo || !user) return false;
  if (!userCanSeeTodo_(todo, user)) return false;
  if (todoHasAssignee_(todo, user.email)) {
    return userCanAccessAnyTodoStore_(user, todo);
  }
  if (todoAssigneeKeys_(todo.assignedTo).length) return false;
  if (todoIsAdminOnly_(todo)) return isAdmin_(user);
  return todoUnassignedVisible_(todo, user);
}

function todoUpdateText_(raw) {
  var text = String(raw == null ? '' : raw).trim();
  if (!text) throw fail_('Write an update before posting.', 'bad-request');
  if (text.length > TODO_UPDATE_MAX_CHARS_) {
    throw fail_('Updates can be up to ' + TODO_UPDATE_MAX_CHARS_ + ' characters.', 'bad-request');
  }
  return text;
}

function addTodoUpdate_(body, user) {
  var todo = findTodo_(body && body.todoId);
  if (!userCanSeeTodo_(todo, user)) throw fail_('You cannot view that to-do.', 'forbidden');
  if (!userCanPostTodoUpdate_(todo, user)) {
    throw fail_('Only people assigned to this to-do can add an update.', 'forbidden');
  }
  var text = todoUpdateText_(body && body.text);
  ensureTodoUpdatesSheet_();
  var update = {
    id: Utilities.getUuid(),
    todo_id: String(todo.todoId || ''),
    author_email: String(user && user.email || ''),
    author_name: displayPersonName_(user && user.email, user && user.name),
    text: text,
    created_at: now_().toISOString()
  };
  appendRowByHeaders_(getSheet_('TodoUpdates'), update);
  return { ok: true, update: publicTodoUpdate_(update) };
}

// Reassigning an existing to-do. Anyone who can already change that to-do
// (change its status or due date) can reassign it, whatever its status.
// The choices are the same people who can be picked when a to-do is created
// for that to-do's store.
function todoReassignStores_(todo) {
  var stores = todoStoreCodes_(todo.store).filter(function (code) {
    try { assertPhysicalStore_(code); return true; } catch (err) { return false; }
  });
  return stores;
}
function todoReassignChoices_(todo) {
  var stores = todoReassignStores_(todo);
  var seen = {};
  var out = [];
  listUsers().forEach(function (person) {
    if (!isTruthyActive_(person.active)) return;
    var email = String(person.email || '').trim();
    var key = normalizeEmailKey_(email);
    if (!key || seen[key]) return;
    var ok = stores.length
      ? stores.some(function (code) { return userCanAccessStore_(person, code); })
      : true;
    if (!ok) return;
    seen[key] = true;
    var roleStore = stores.filter(function (code) { return userCanAccessStore_(person, code); })[0] || stores[0] || '';
    out.push({
      email: email,
      name: String(person.name || '') || email,
      role: (roleStore && roleAtStore_(person, roleStore)) || String(person.role || ''),
      roleAtStore: (roleStore && roleAtStore_(person, roleStore)) || String(person.role || ''),
      store: String(person.store || '')
    });
  });
  return out.sort(function (a, b) {
    return String(a.name || a.email).localeCompare(String(b.name || b.email));
  });
}
function requireTodoReassign_(todo, user) {
  if (!userCanTouchTodo_(todo, user)) throw fail_('You cannot change that to-do.', 'forbidden');
}
function listTodoReassignChoices_(body, user) {
  var todo = findTodo_(body.todoId);
  requireTodoReassign_(todo, user);
  return {
    ok: true,
    todoId: String(todo.todoId),
    assignedTo: String(todo.assignedTo || ''),
    people: todoReassignChoices_(todo)
  };
}
function reassignTodo_(body, user) {
  var historyUpdate = null;
  var todo = findTodo_(body.todoId);
  requireTodoReassign_(todo, user);
  var raw = body.assignees != null ? body.assignees : body.assignedTo;
  var requested = todoAssigneeEmails_(Array.isArray(raw) ? raw.join(',') : raw);
  var stores = todoReassignStores_(todo);
  var allowed = {};
  todoReassignChoices_(todo).forEach(function (p) { allowed[normalizeEmailKey_(p.email)] = p.email; });
  var next = [];
  var seen = {};
  requested.forEach(function (email) {
    var key = normalizeEmailKey_(email);
    if (seen[key]) return;
    if (!allowed[key]) {
      throw fail_('Cannot assign to ' + email + ' for store ' + (stores.join(', ') || String(todo.store || '')) + '. That person is inactive or their store access does not include this location.', 'bad-assignee');
    }
    seen[key] = true;
    next.push(allowed[key]);
  });
  var before = todoAssigneeEmails_(todo.assignedTo).map(normalizeEmailKey_).sort().join(',');
  var after = next.map(normalizeEmailKey_).sort().join(',');
  var value = joinTodoValues_(next);
  if (before !== after) {
    var info = sheetIndex_(getSheet_('Todos'));
    var wrote = false;
    for (var i = 1; i < info.data.length; i++) {
      if (String(info.data[i][info.map.todoId]) !== String(todo.todoId)) continue;
      writeCell_(info, i, 'assignedTo', value);
      wrote = true;
      break;
    }
    if (!wrote) throw fail_('To-do not found.', 'not-found');
    // Tell only the people who are newly assigned.
    var previous = todoAssigneeEmails_(todo.assignedTo).map(normalizeEmailKey_);
    var notifyRows = next.filter(function (email) {
      return previous.indexOf(normalizeEmailKey_(email)) === -1;
    }).map(function (email) {
      return {
        todoId: String(todo.todoId),
        title: String(todo.title || ''),
        details: String(todo.details || ''),
        assignedTo: email,
        store: String(todo.store || ''),
        dueDate: String(todo.dueDate || ''),
        mediaUrls: String(todo.mediaUrls || '')
      };
    });
    if (notifyRows.length) {
      try { notifyAssignmentDigests_(notifyRows, stores[0] || String(todo.store || ''), null); } catch (err) {}
    }
    historyUpdate = recordTodoAssignmentChange_(todo, user, todo.assignedTo, value);
  }
  var updated = findTodo_(todo.todoId);
  return {
    ok: true,
    todoId: String(todo.todoId),
    assignedTo: String(updated.assignedTo || ''),
    changed: before !== after,
    update: historyUpdate,
    todos: listMyTodos_(user)
  };
}

// Assignment changes are kept in the to-do's Updates as another record.
function todoAssigneeNames_(raw) {
  var names = todoAssigneeEmails_(raw).map(function (email) { return displayPersonName_(email, ''); });
  return names.length ? names.join(', ') : 'Unassigned';
}
function recordTodoAssignmentChange_(todo, user, previous, next) {
  ensureTodoUpdatesSheet_();
  var update = {
    id: Utilities.getUuid(),
    todo_id: String(todo.todoId || ''),
    author_email: String(user && user.email || ''),
    author_name: displayPersonName_(user && user.email, user && user.name),
    text: 'Changed assigned to from ' + todoAssigneeNames_(previous) + ' to ' + todoAssigneeNames_(next) + '.',
    created_at: now_().toISOString()
  };
  appendRowByHeaders_(getSheet_('TodoUpdates'), update);
  return publicTodoUpdate_(update);
}

function updateDue_(body, user) {
  ensureNamedColumns_('Todos', TODO_MARKER_COLUMNS);
  var todo = findTodo_(body.todoId);
  if (!userCanTouchTodo_(todo, user)) throw fail_('You cannot change that to-do.', 'forbidden');
  if (todoDueDateLocked_(todo)) throw fail_("This To-Do's due date is locked and cannot be edited.", 'due-date-locked');
  var key = resolveTodoDueKey_(body.dueDate);
  if (!String(body.dueDate || '').trim()) throw fail_('Pick a due date.', 'bad-request');
  var parsed = parseDueCalendarDay_(body.dueDate);
  if (!parsed) throw fail_('That due date was not understood.', 'bad-request');
  var hasDueTime = body.dueTime != null && String(body.dueTime).trim() !== '';
  var nextDueTime = hasDueTime ? resolveTodoDueTime_(body.dueTime) : effectiveTodoDueTime_(todo.dueTime);
  var info = sheetIndex_(getSheet_('Todos'));
  for (var i = 1; i < info.data.length; i++) {
    if (String(info.data[i][info.map.todoId]) !== String(todo.todoId)) continue;
    writeCell_(info, i, 'dueDate', parsed.key);
    if (hasDueTime) writeCell_(info, i, 'dueTime', nextDueTime);
    if (info.map.lastDueDateChange == null) ensureColumn_(info.sheet, 'lastDueDateChange');
    info = sheetIndex_(getSheet_('Todos'));
    writeCell_(info, i, 'lastDueDateChange', now_().toISOString());
    return { ok: true, dueDate: parsed.key, dueTime: nextDueTime, due_date_locked: false };
  }
  throw fail_('To-do not found.', 'not-found');
}

function cantDoComment_(raw) {
  var text = String(raw == null ? '' : raw).trim();
  if (text.length < CANT_DO_MIN_CHARS_) {
    throw fail_("Write at least 50 characters explaining why this can't be done.", 'bad-request');
  }
  if (text.length > CANT_DO_MAX_CHARS_) {
    throw fail_('That reason is too long.', 'bad-request');
  }
  return text;
}

function todoStatusComment_(body) {
  if (!body) return '';
  if (body.comment != null && String(body.comment).trim()) return body.comment;
  if (body.cantDoReason != null && String(body.cantDoReason).trim()) return body.cantDoReason;
  if (body.statusComment != null && String(body.statusComment).trim()) return body.statusComment;
  if (body.status_comment != null && String(body.status_comment).trim()) return body.status_comment;
  return body.comment || body.cantDoReason || body.statusComment || body.status_comment || '';
}

function appendCantDoUpdate_(todo, user, comment) {
  ensureTodoUpdatesSheet_();
  var update = {
    id: Utilities.getUuid(),
    todo_id: String(todo.todoId || ''),
    author_email: String(user && user.email || ''),
    author_name: displayPersonName_(user && user.email, user && user.name),
    text: "Can't do: " + comment,
    created_at: now_().toISOString()
  };
  appendRowByHeaders_(getSheet_('TodoUpdates'), update);
  return publicTodoUpdate_(update);
}

function writeTodoStatus_(todo, user, rawStatus, rawComment) {
  if (!userCanTouchTodo_(todo, user)) throw fail_('You cannot change that to-do.', 'forbidden');
  var status = canonicalTodoStatus_(rawStatus);
  if (!status) throw fail_("Pick To do, In progress, Complete, or Can't do.", 'bad-request');
  var comment = '';
  if (status === 'cant_do') comment = cantDoComment_(rawComment);
  ensureNamedColumns_('Todos', TODO_MARKER_COLUMNS);
  var info = sheetIndex_(getSheet_('Todos'));
  for (var i = 1; i < info.data.length; i++) {
    if (String(info.data[i][info.map.todoId]) !== String(todo.todoId)) continue;
    writeCell_(info, i, 'status', status);
    if (info.map.completedAt == null) {
      ensureColumn_(info.sheet, 'completedAt');
      info = sheetIndex_(getSheet_('Todos'));
    }
    writeCell_(info, i, 'completedAt', isClosedTodoStatus_(status) ? now_().toISOString() : '');
    if (info.map.completedByName == null) {
      ensureColumn_(info.sheet, 'completedByName');
      info = sheetIndex_(getSheet_('Todos'));
    }
    writeCell_(info, i, 'completedByName', status === 'complete' ? displayPersonName_(user && user.email, user && user.name) : '');
    if (info.map.cantDoReason == null) {
      ensureColumn_(info.sheet, 'cantDoReason');
      info = sheetIndex_(getSheet_('Todos'));
    }
    if (status === 'cant_do') writeCell_(info, i, 'cantDoReason', comment);
    var update = null;
    if (status === 'cant_do') update = appendCantDoUpdate_(todo, user, comment);
    if (status === 'complete') resolveReportForCompletedTodo_(todo, user);
    else if (!isClosedTodoStatus_(status)) reopenReportForOpenTodo_(todo);
    return {
      ok: true,
      status: status,
      label: todoStatusLabel_(status),
      cantDoReason: status === 'cant_do' ? comment : String(todo.cantDoReason || ''),
      update: update
    };
  }
  throw fail_('To-do not found.', 'not-found');
}

function markDone_(body, user) {
  return writeTodoStatus_(findTodo_(body.todoId), user, 'complete');
}

function setTodoStatus_(body, user) {
  return writeTodoStatus_(findTodo_(body.todoId), user, body.status, todoStatusComment_(body));
}

function detachTodo_(todo) {
  var issueId = String(todo.issueId || '').trim();
  if (issueId && SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Issues')) {
    var issue = findSheetRow_('Issues', 'id', issueId);
    if (issue && String(issue.linked_todo_id || '') === String(todo.todoId)) {
      writeSheetFields_('Issues', 'id', issueId, { linked_todo_id: '' });
    }
  }
  var reportId = String(todo.reportId || '').trim();
  if (String(todo.kind || '') === 'cert_report' && reportId &&
      SpreadsheetApp.getActiveSpreadsheet().getSheetByName('CertReports')) {
    deleteRowsWhere_('CertReports', 'report_id', reportId);
  }
}

function deleteTodo_(body, user) {
  if (!isAdmin_(user)) throw fail_('Only an admin can do that.', 'forbidden');
  var todo = findTodo_(body.todoId);
  detachTodo_(todo);
  deleteRowsWhere_('Todos', 'todoId', todo.todoId);
  return { ok: true, todoId: String(todo.todoId) };
}

function createTodos_(body, user) {
  var meta = requireAuditActor_(body.auditId, user);
  if (body.store) {
    var claimed = assertPhysicalStore_(body.store);
    if (claimed !== meta.store) throw fail_('Store does not match this audit (' + meta.store + ').', 'bad-store');
  }
  if (auditHasPersistedTodos_(meta.auditId)) {
    throw fail_('To-dos were already created for this audit. Create them once; manage existing tasks under My to-dos.', 'locked');
  }
  ensureNamedColumns_('Todos', TODO_MARKER_COLUMNS.concat(TODO_CREATED_COLUMNS));
  var created = [];
  var creator = todoCreatorStamp_(user);
  (body.todos || []).forEach(function (t) {
    if (!t || !String(t.title || '').trim()) return;
    var dueKey = resolveTodoDueKey_(t.dueDate);
    var dueTime = resolveTodoDueTime_(t.dueTime);
    var assignedTo = assertAssigneeEligibleForStore_(t.assignedTo || '', meta.store);
    var mediaUrls = '';
    if (t.mediaUrls && parseMediaUrlList_(t.mediaUrls).length) {
      var qid = String(t.questionId || '').trim();
      if (!qid) throw fail_('A photo or video is missing its question.', 'bad-media');
      mediaUrls = normalizeAnswerMedia_(meta.auditId, qid, t.mediaUrls);
    }
    var todoId = Utilities.getUuid();
    appendRowByHeaders_(getSheet_('Todos'), {
      todoId: todoId,
      auditId: meta.auditId,
      questionId: t.questionId || '',
      title: String(t.title).trim(),
      details: String(t.details || ''),
      assignedTo: assignedTo,
      assignedBy: creator.assignedBy,
      store: meta.store,
      dueDate: dueKey,
      due_date_locked: false,
      status: 'todo',
      mediaUrls: mediaUrls,
      createdAt: creator.createdAt,
      created_by: creator.created_by,
      created_by_name: creator.created_by_name,
      completedAt: '',
      lastDueDateChange: ''
    });
    created.push({
      todoId: todoId,
      title: String(t.title).trim(),
      details: String(t.details || ''),
      assignedTo: assignedTo,
      store: meta.store,
      dueDate: dueKey,
      due_date_locked: false,
      mediaUrls: mediaUrls
    });
  });
  var mail = notifyAssignmentDigests_(created, meta.store);
  var emailStatus = 'none';
  var emailMessage = 'No assignment emails (all unassigned or none created).';
  if (mail.attempted > 0 && mail.failed.length === 0) {
    emailStatus = 'ok';
    emailMessage = 'Assignment email' + (mail.sent === 1 ? '' : 's') + ' sent to ' + mail.sent + ' recipient(s).';
  } else if (mail.attempted > 0 && mail.sent > 0) {
    emailStatus = 'partial';
    emailMessage = 'To-dos saved. Some assignment emails failed. Do not create them again.';
  } else if (mail.attempted > 0) {
    emailStatus = 'failed';
    emailMessage = 'To-dos saved, but assignment email failed. Do not create them again.';
  }
  return {
    ok: true,
    created: created,
    count: created.length,
    emailStatus: emailStatus,
    emailMessage: emailMessage,
    emailsSent: mail.sent,
    emailErrors: mail.failed,
    skippedUnassigned: mail.skippedUnassigned
  };
}

function getAppUrl_() {
  var url = String(PropertiesService.getScriptProperties().getProperty(PROP_APP_URL) || '').trim();
  if (!url) return '';
  if (/script\.google\.com/i.test(url)) return '';
  if (/^https:\/\/[^\s]+$/i.test(url)) return url;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(url)) return url;
  return '';
}

function setTodoFieldById_(todoId, fieldName, value) {
  var info = sheetIndex_(getSheet_('Todos'));
  if (info.map.todoId == null || info.map[fieldName] == null) return false;
  for (var i = 1; i < info.data.length; i++) {
    if (String(info.data[i][info.map.todoId]) === String(todoId)) {
      writeCell_(info, i, fieldName, value);
      return true;
    }
  }
  return false;
}

function notifyAssignmentDigests_(createdRows, storeCode, eligibleFn) {
  var result = { attempted: 0, sent: 0, failed: [], skippedUnassigned: 0, recipients: [] };
  var byEmail = {};
  (createdRows || []).forEach(function (row) {
    var email = String(row.assignedTo || '').trim();
    if (!email) {
      result.skippedUnassigned++;
      return;
    }
    try {
      if (eligibleFn) eligibleFn(email, row.store || storeCode);
      else assertAssigneeEligibleForStore_(email, storeCode);
    } catch (err) {
      result.failed.push({ email: email, error: err.message || String(err) });
      return;
    }
    var key = normalizeEmailKey_(email);
    if (!byEmail[key]) byEmail[key] = { email: email, items: [] };
    byEmail[key].items.push(row);
  });
  var appUrl = getAppUrl_();
  Object.keys(byEmail).forEach(function (key) {
    var bundle = byEmail[key];
    result.attempted++;
    var lines = bundle.items.map(function (item) {
      var dueParts = parseDueCalendarDay_(item.dueDate);
      var fileCount = parseMediaUrlList_(item.mediaUrls).length;
      return '• ' + (item.title || 'To-do') +
        '\n  Store: ' + (item.store || storeCode || '') +
        '\n  Due: ' + formatDueLabel_(dueParts, item.dueTime) +
        (item.details ? ('\n  Details: ' + item.details) : '') +
        (fileCount ? ('\n  Photos/videos: ' + fileCount + ' (open the app to view)') : '');
    });
    var body = 'Hi,\n\nYou were assigned ' + bundle.items.length + ' to-do(s):\n\n' + lines.join('\n\n');
    if (appUrl) body += '\n\nOpen the app: ' + appUrl + '\n(My to-dos)';
    else body += '\n\nOpen the B6 Audit app and go to My to-dos.';
    body += '\n\n— B6 Audit App';
    try {
      MailApp.sendEmail({
        to: bundle.email,
        subject: 'B6 Audit: new to-do' + (bundle.items.length > 1 ? 's' : '') + ' assigned (' + bundle.items.length + ')',
        body: body
      });
      result.sent++;
      result.recipients.push(bundle.email);
      bundle.items.forEach(function (item) {
        setTodoFieldById_(item.todoId, 'assignmentNotifiedAt', now_().toISOString());
      });
    } catch (err) {
      result.failed.push({ email: bundle.email, error: err && err.message ? err.message : String(err) });
    }
  });
  pushTodoAssignedNow_(createdRows);
  return result;
}

function sendTodoReminders() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { skipped: true, reason: 'Another reminder run is in progress.' };
  try {
    return sendTodoRemindersUnlocked_();
  } finally {
    try { lock.releaseLock(); } catch (err) {}
  }
}

function sendTodoRemindersUnlocked_() {
  beginRequest_();
  try {
  return sendTodoRemindersBody_();
  } finally {
    endRequest_();
  }
}

function sendTodoRemindersBody_() {
  discardExpiredPausedAudits_();
  var generated = { created: 0, skipped: 0 };
  try {
    generated = generateDueSchedules_(null);
  } catch (err) {
    generated = { created: 0, skipped: 0, error: err && err.message ? err.message : String(err) };
  }
  ensureNamedColumns_('Todos', TODO_MARKER_COLUMNS.concat(TODO_CREATED_COLUMNS));
  var todos = rowsToObjects_(getSheet_('Todos'));
  var today = calendarTodayParts_();
  var byEmail = {};
  todos.forEach(function (t) {
    if (isClosedTodoStatus_(t.status)) return;
    var emails = todoAssigneeEmails_(t.assignedTo).filter(function (email) {
      return email.indexOf('@') !== -1;
    });
    if (!emails.length) return;
    var dueParts = parseDueCalendarDay_(t.dueDate);
    if (!dueParts) return;
    var delta = daysFromToCalendar_(today, dueParts);
    if (delta === null) return;
    var label = '';
    var markField = '';
    if (delta === TODO_REMINDER_LEAD_DAYS) {
      if (markerAlreadySentOn_(t.reminderDueSoonSentOn, today.key)) return;
      label = 'DUE IN 7 DAYS';
      markField = 'reminderDueSoonSentOn';
    } else if (delta === 0) {
      if (markerAlreadySentOn_(t.reminderDueDaySentOn, today.key)) return;
      label = 'DUE TODAY';
      markField = 'reminderDueDaySentOn';
    } else if (delta < 0) {
      if (markerAlreadySentOn_(t.reminderDueDaySentOn, today.key)) return;
      label = 'PAST DUE (' + Math.abs(delta) + ' day' + (Math.abs(delta) === 1 ? '' : 's') + ')';
      markField = 'reminderDueDaySentOn';
    } else {
      return;
    }
    var assignedNotified = parseDueCalendarDay_(t.assignmentNotifiedAt);
    if (assignedNotified && assignedNotified.key === today.key) return;
    var line = '• [' + label + '] ' + (t.title || 'To-do') +
      ' (' + (t.store || '') + ') — due ' + formatDueLabel_(dueParts, t.dueTime) +
      (t.details ? ('\n  ' + String(t.details)) : '');
    emails.forEach(function (email) {
      if (!byEmail[email]) byEmail[email] = { lines: [], marks: [] };
      byEmail[email].lines.push(line);
      byEmail[email].marks.push({ todoId: t.todoId, field: markField, value: today.key });
    });
  });
  var checklists = { skipped: true };
  try {
    if (SpreadsheetApp.getActiveSpreadsheet().getSheetByName('LogTemplates')) {
      checklists = checklistReminders_({ summary: true });
    }
  } catch (err) {
    checklists = { error: err && err.message ? err.message : String(err) };
  }
  var appUrl = getAppUrl_();
  var sentTo = 0;
  var items = 0;
  var failures = [];
  Object.keys(byEmail).forEach(function (email) {
    var bundle = byEmail[email];
    var body = 'Hi,\n\nYou have open audit to-dos that need attention:\n\n' + bundle.lines.join('\n\n');
    if (appUrl) body += '\n\nOpen the app: ' + appUrl + '\n(My to-dos)';
    else body += '\n\nOpen the B6 Audit app and go to My to-dos.';
    body += '\n\n— B6 Audit App';
    try {
      MailApp.sendEmail({
        to: email,
        subject: 'B6 Audit: to-do reminder (' + bundle.lines.length + ')',
        body: body
      });
      sentTo++;
      items += bundle.lines.length;
      bundle.marks.forEach(function (m) { setTodoFieldById_(m.todoId, m.field, m.value); });
    } catch (err) {
      failures.push({ email: email, error: err && err.message ? err.message : String(err) });
    }
  });
  return { sentTo: sentTo, items: items, failures: failures, today: today.key, timezone: today.tz, schedules: generated, checklists: checklists };
}

function installTodoReminderTrigger() {
  var handlers = ScriptApp.getProjectTriggers();
  handlers.forEach(function (tr) {
    if (tr.getHandlerFunction() === 'sendTodoReminders') ScriptApp.deleteTrigger(tr);
  });
  ScriptApp.newTrigger('sendTodoReminders').timeBased().atHour(8).nearMinute(15).everyDays(1).create();
  return 'Daily reminder trigger installed (around 8:15am script time).';
}

function removeTodoReminderTrigger() {
  var handlers = ScriptApp.getProjectTriggers();
  var removed = 0;
  handlers.forEach(function (tr) {
    if (tr.getHandlerFunction() === 'sendTodoReminders') {
      ScriptApp.deleteTrigger(tr);
      removed++;
    }
  });
  return 'Removed ' + removed + ' reminder trigger(s).';
}

function pastDue_(admin) {
  if (!SCHEMA_READONLY_) ensureNamedColumns_('Todos', TODO_MARKER_COLUMNS);
  var today = calendarTodayParts_();
  var usersByEmail = {};
  listUsers().forEach(function (u) {
    var key = normalizeEmailKey_(u.email);
    if (!key) return;
    usersByEmail[key] = {
      name: String(u.name || ''),
      email: String(u.email || ''),
      active: isTruthyActive_(u.active)
    };
  });
  var groupMap = {};
  var items = [];
  var peopleMap = {};
  var updatesByTodo = todoUpdatesByTodoId_();
  rowsToObjects_(getSheet_('Todos')).forEach(function (t) {
    var dueParts = parseDueCalendarDay_(t.dueDate);
    var delta = dueParts ? daysFromToCalendar_(today, dueParts) : null;
    var emailRaw = String(t.assignedTo || '').trim();
    var assigneeEmails = todoAssigneeEmails_(emailRaw);
    var roleAssigned = !emailRaw && String(t.assignedRole || '').toLowerCase() === 'admin';
    var known = assigneeEmails.length === 1
      ? (usersByEmail[normalizeEmailKey_(assigneeEmails[0])] || personRecord_(assigneeEmails[0]))
      : null;
    var personKey = assigneeEmails.length === 1
      ? normalizeEmailKey_(known && known.email ? known.email : assigneeEmails[0])
      : (assigneeEmails.length > 1
        ? assigneeEmails.map(normalizeEmailKey_).filter(Boolean).sort().join(',')
        : (roleAssigned ? '__admins__' : '__unassigned__'));
    var shownEmail = assigneeEmails.length > 1
      ? assigneeEmails.join(',')
      : (known && known.email ? known.email : (emailRaw.indexOf('@') !== -1 ? emailRaw : ''));
    var shownName = roleAssigned
      ? 'Admins'
      : (assigneeEmails.length
        ? assigneeEmails.map(function (email) { return displayPersonName_(email, ''); }).join(', ')
        : 'Unassigned');
    var status = canonicalTodoStatus_(t.status) || 'todo';
    assigneeEmails.forEach(function (email) {
      var key = normalizeEmailKey_(email);
      if (!key || peopleMap[key]) return;
      var person = usersByEmail[key] || personRecord_(email);
      peopleMap[key] = {
        email: person && person.email ? person.email : email,
        name: displayPersonName_(email, '')
      };
    });
    items.push({
      todoId: String(t.todoId || ''),
      title: String(t.title || 'To-do'),
      store: String(t.store || ''),
      dueDate: dueParts ? dueParts.key : '',
      dueTime: effectiveTodoDueTime_(t.dueTime),
      due_date_locked: todoDueDateLocked_(t),
      dueLabel: dueParts ? formatDueLabel_(dueParts, t.dueTime) : '',
      daysFromToday: delta,
      daysOverdue: delta != null && delta < 0 ? Math.abs(delta) : 0,
      details: String(t.details || ''),
      mediaUrls: String(t.mediaUrls || ''),
      status: status,
      statusLabel: todoStatusLabel_(status),
      closed: isClosedTodoStatus_(status),
      assignedTo: emailRaw,
      email: shownEmail,
      kind: String(t.kind || ''),
      templateId: String(t.templateId || ''),
      scheduleId: String(t.scheduleId || ''),
      builderLink: certReportBuilderLink_(t),
      displayName: shownName,
      inactiveUser: !!(known && !known.active),
      unassigned: !emailRaw && !roleAssigned,
      assignedBy: String(t.assignedBy || ''),
      createdAt: todoCreatedAtValue_(t),
      created_at: todoCreatedAtValue_(t),
      created_by: todoCreatedByValue_(t),
      created_by_name: todoCreatedByNameValue_(t),
      cantDoReason: String(t.cantDoReason || ''),
      completedByName: String(t.completedByName || ''),
      updates: updatesByTodo[String(t.todoId || '')] || [],
      canReassign: userCanTouchTodo_(t, admin)
    });
    if (isClosedTodoStatus_(status)) return;
    if (!dueParts || !todoIsPastDueNow_(dueParts, t.dueTime)) return;
    var key = personKey;
    if (!groupMap[key]) {
      groupMap[key] = {
        key: key,
        email: shownEmail,
        displayName: shownName,
        inactiveUser: !!(known && !known.active),
        unassigned: !emailRaw && !roleAssigned,
        items: []
      };
    }
    groupMap[key].items.push({
      todoId: String(t.todoId || ''),
      title: String(t.title || 'To-do'),
      store: String(t.store || ''),
      dueDate: dueParts.key,
      due_date_locked: todoDueDateLocked_(t),
      dueLabel: formatDueLabel_(dueParts),
      daysOverdue: Math.abs(delta),
      details: String(t.details || ''),
      mediaUrls: String(t.mediaUrls || ''),
      updates: updatesByTodo[String(t.todoId || '')] || []
    });
  });
  Object.keys(usersByEmail).forEach(function (userKey) {
    if (peopleMap[userKey]) return;
    peopleMap[userKey] = {
      email: usersByEmail[userKey].email,
      name: usersByEmail[userKey].name || usersByEmail[userKey].email
    };
  });
  var groups = Object.keys(groupMap).map(function (k) {
    var g = groupMap[k];
    g.items.sort(function (a, b) {
      if (b.daysOverdue !== a.daysOverdue) return b.daysOverdue - a.daysOverdue;
      return String(a.title).localeCompare(String(b.title));
    });
    g.count = g.items.length;
    return g;
  });
  groups.sort(function (a, b) {
    if (a.unassigned !== b.unassigned) return a.unassigned ? 1 : -1;
    if (b.count !== a.count) return b.count - a.count;
    return String(a.displayName).localeCompare(String(b.displayName));
  });
  var totalItems = 0;
  groups.forEach(function (g) { totalItems += g.count; });
  return {
    ok: true,
    today: today.key,
    timezone: today.tz,
    totalAssignees: groups.filter(function (g) { return !g.unassigned; }).length,
    totalItems: totalItems,
    groups: groups,
    items: items,
    people: Object.keys(peopleMap).map(function (k) { return peopleMap[k]; }).sort(function (a, b) {
      return String(a.name).localeCompare(String(b.name));
    })
  };
}

function clipReportsText_(value, max) {
  var text = String(value == null ? '' : value);
  if (text.length > max) return text.slice(0, max);
  return text;
}

function reportsSheetAuthMessage_() {
  return 'Google Sheets is not turned on for the audit script yet. ' +
    'Sign in as the Google account that owns the script, open the audit spreadsheet, ' +
    'and choose Extensions, then Apps Script. Run a function that creates a spreadsheet once and click Allow.';
}

function exportReportsSheet_(body, user) {
  var asOf = clipReportsText_(body && body.asOf, 40).trim();
  var filterSummary = clipReportsText_(body && body.filterSummary, 1000).trim();
  var rawRows = body && Array.isArray(body.rows) ? body.rows : [];
  if (rawRows.length > 2000) rawRows = rawRows.slice(0, 2000);
  var headers = ['Assignee', 'Email', 'Store', 'Task', 'Details', 'Due Date', 'Days Overdue', 'Status', 'Assigned By'];
  var keys = ['assignee', 'email', 'store', 'task', 'details', 'dueDate', 'daysOverdue', 'status', 'assignedBy'];
  var rows = rawRows.map(function (row) {
    var source = row && typeof row === 'object' ? row : {};
    return keys.map(function (key) { return clipReportsText_(source[key], 500); });
  });
  var dateStr = asOf || Utilities.formatDate(now_(), Session.getScriptTimeZone() || 'America/Chicago', 'yyyy-MM-dd');
  var title = 'B6 Reports — ' + dateStr;
  var ss;
  try {
    ss = SpreadsheetApp.create(title);
  } catch (err) {
    var message = err && err.message ? String(err.message) : String(err || '');
    if (/permission|auth\/spreadsheets|SpreadsheetApp/i.test(message)) {
      throw fail_(reportsSheetAuthMessage_(), 'sheets-auth');
    }
    throw err;
  }
  var sheet = ss.getActiveSheet();
  if (sheet.setName) sheet.setName('B6 Reports');
  sheet.getRange(1, 1).setValue('B6 Reports');
  if (sheet.getRange(1, 1).setFontWeight) sheet.getRange(1, 1).setFontWeight('bold');
  if (sheet.getRange(1, 1).setFontSize) sheet.getRange(1, 1).setFontSize(16);
  var summary = 'As of ' + (asOf || dateStr) + (filterSummary ? ' · Filters: ' + filterSummary : '');
  if (!rows.length) summary += ' · 0 results matching filters';
  else summary += ' · ' + rows.length + ' result' + (rows.length === 1 ? '' : 's');
  sheet.getRange(2, 1).setValue(summary);
  sheet.getRange(3, 1).setValue('');
  var headerRange = sheet.getRange(4, 1, 1, headers.length);
  headerRange.setValues([headers]);
  if (headerRange.setFontWeight) headerRange.setFontWeight('bold');
  if (headerRange.setBackground) headerRange.setBackground('#4B2E1E');
  if (headerRange.setFontColor) headerRange.setFontColor('#FFFFFF');
  if (rows.length) sheet.getRange(5, 1, rows.length, headers.length).setValues(rows);
  if (sheet.setFrozenRows) sheet.setFrozenRows(4);
  if (sheet.autoResizeColumns) sheet.autoResizeColumns(1, headers.length);
  else if (sheet.autoResizeColumn) {
    for (var c = 1; c <= headers.length; c++) sheet.autoResizeColumn(c);
  }
  try { ss.addEditor(user.email); } catch (e) {}
  try {
    DriveApp.getFileById(ss.getId()).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {}
  return { ok: true, url: ss.getUrl(), title: title, rowCount: rows.length };
}

var REPORT_VIEW_HEADERS_ = ['id', 'name', 'filters_json', 'created_by', 'created_at', 'owner_email'];
var REPORT_VIEW_NAME_MAX_ = 80;

function ensureReportViewsSheet_() {
  return ensureCertSheet_('ReportViews', REPORT_VIEW_HEADERS_);
}

function reportViewOwnerEmail_(user) {
  return normalizeEmailKey_(user && user.email);
}

function reportViewOwnedBy_(row, user) {
  var owner = normalizeEmailKey_(row && row.owner_email);
  var email = reportViewOwnerEmail_(user);
  return !!(owner && email && owner === email);
}

function parseReportViewFilters_(raw) {
  var value = raw;
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch (err) { value = null; }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw fail_('Saved view filters are required.', 'bad-request');
  }
  return value;
}

function publicReportView_(row) {
  var filters = {};
  try {
    filters = parseReportViewFilters_(row && row.filters_json);
  } catch (err) {
    filters = {};
  }
  return {
    id: String(row && row.id || ''),
    name: String(row && row.name || ''),
    filters: filters,
    createdBy: String(row && row.created_by || ''),
    createdAt: String(row && row.created_at || '')
  };
}

function listReportViewRows_(user) {
  ensureReportViewsSheet_();
  return rowsToObjects_(getSheet_('ReportViews')).filter(function (row) {
    return String(row.id || '').trim() && reportViewOwnedBy_(row, user);
  }).map(publicReportView_).sort(function (a, b) {
    var byName = String(a.name).toLowerCase().localeCompare(String(b.name).toLowerCase());
    if (byName) return byName;
    return String(a.createdAt).localeCompare(String(b.createdAt));
  });
}

function listReportViews_(user) {
  return { ok: true, views: listReportViewRows_(user) };
}

function reportViewName_(raw) {
  var name = String(raw == null ? '' : raw).trim();
  if (!name) throw fail_('Give this view a name.', 'bad-request');
  if (name.length > REPORT_VIEW_NAME_MAX_) {
    throw fail_('View names can be up to ' + REPORT_VIEW_NAME_MAX_ + ' characters.', 'bad-request');
  }
  return name;
}

function saveReportView_(body, user) {
  var name = reportViewName_(body && body.name);
  var filters = parseReportViewFilters_(body && body.filters);
  var id = String(body && body.id || '').trim();
  ensureReportViewsSheet_();
  var stamp = now_().toISOString();
  var ownerEmail = reportViewOwnerEmail_(user);
  var createdBy = user && user.email ? String(user.email) : '';
  if (!ownerEmail) throw fail_('Your account cannot do that.', 'forbidden');
  if (id) {
    var existing = findSheetRow_('ReportViews', 'id', id);
    if (!existing || !reportViewOwnedBy_(existing, user)) {
      throw fail_('That saved view was not found.', 'not-found');
    }
    writeSheetFields_('ReportViews', 'id', id, {
      name: name,
      filters_json: JSON.stringify(filters)
    });
  } else {
    id = Utilities.getUuid();
    appendRowByHeaders_(getSheet_('ReportViews'), {
      id: id,
      name: name,
      filters_json: JSON.stringify(filters),
      created_by: createdBy,
      created_at: stamp,
      owner_email: ownerEmail
    });
  }
  var views = listReportViewRows_(user);
  var view = null;
  for (var i = 0; i < views.length; i++) {
    if (views[i].id === id) view = views[i];
  }
  return { ok: true, view: view, views: views };
}

function deleteReportView_(body, user) {
  var id = String(body && body.id || '').trim();
  if (!id) throw fail_('That saved view was not found.', 'bad-request');
  ensureReportViewsSheet_();
  var existing = findSheetRow_('ReportViews', 'id', id);
  if (!existing || !reportViewOwnedBy_(existing, user)) {
    throw fail_('That saved view was not found.', 'not-found');
  }
  deleteRowsWhere_('ReportViews', 'id', id);
  return { ok: true, views: listReportViewRows_(user) };
}

// --- template builder (admin) ---

function ensureSchema_(admin) {
  var added = [];
  added = added.concat(ensureNamedColumns_('Users', USER_AUTH_COLUMNS.concat(USER_PROFILE_COLUMNS).concat(USER_HOME_LAYOUT_COLUMNS)));
  var sessions = ensureSessionsSheet_();
  if (sessions.created) added = added.concat(sessions.added);
  var templates = getSheet_('Templates');
  var beforeT = trimHeaders_(templates.getRange(1, 1, 1, Math.max(templates.getLastColumn(), 1)).getValues()[0]);
  if (beforeT.indexOf('appliesTo') === -1) {
    ensureColumn_(templates, 'appliesTo');
    added.push('Templates.appliesTo');
  }
  var questions = getSheet_('Questions');
  var beforeQ = trimHeaders_(questions.getRange(1, 1, 1, Math.max(questions.getLastColumn(), 1)).getValues()[0]);
  if (beforeQ.indexOf('fullPointsAnswer') === -1) {
    ensureColumn_(questions, 'fullPointsAnswer');
    added.push('Questions.fullPointsAnswer');
  }
  added = added.concat(ensureNamedColumns_('Todos', TODO_MARKER_COLUMNS.concat(TODO_CREATED_COLUMNS)));
  var hadTodoUpdates = !!SpreadsheetApp.getActiveSpreadsheet().getSheetByName('TodoUpdates');
  ensureTodoUpdatesSheet_();
  if (!hadTodoUpdates) added.push('TodoUpdates tab');
  var logSheets = ensureLogSheets_();
  if (logSheets.created.length) added = added.concat(logSheets.created);
  return {
    ok: true,
    added: added,
    message: added.length
      ? ('Added: ' + added.join(', ') + '. Existing cells were not changed.')
      : 'Nothing to add. Password columns, profile photo, store roles, Applies to, full-points answer, to-do markers, Sessions, and checklist tabs were already there. Existing cells were not changed.'
  };
}

function builderHome_(admin) {
  return { ok: true, access: { ok: true, email: admin.email, name: admin.name }, templates: listTemplates().map(toPlainTemplate_) };
}

function createTemplateAction_(body, admin) {
  var name = normalizeRequiredText_(body.name, 'Checklist name');
  var description = String(body.description == null ? '' : body.description).trim();
  var scope = normalizeAppliesToValue_(body.appliesTo);
  var templateId = Utilities.getUuid();
  appendRowByHeaders_(getSheet_('Templates'), {
    templateId: templateId,
    name: name,
    description: description,
    createdByEmail: admin.email,
    createdAt: now_(),
    appliesTo: scope
  });
  return { ok: true, template: toPlainTemplate_(findTemplateById_(templateId)) };
}

function updateMeta_(body, admin) {
  var templateId = String(body.templateId || '').trim();
  findTemplateById_(templateId);
  var cleanName = (body.name === null || body.name === undefined) ? null : normalizeRequiredText_(body.name, 'Checklist name');
  var scope = (body.appliesTo === null || body.appliesTo === undefined) ? null : normalizeAppliesToValue_(body.appliesTo);
  var info = sheetIndex_(getSheet_('Templates'));
  if (scope !== null && info.map.appliesTo == null) {
    ensureColumn_(info.sheet, 'appliesTo');
    info = sheetIndex_(info.sheet);
  }
  for (var i = 1; i < info.data.length; i++) {
    if (String(info.data[i][info.map.templateId]) !== templateId) continue;
    if (cleanName !== null) writeCell_(info, i, 'name', cleanName);
    if (scope !== null) writeCell_(info, i, 'appliesTo', scope);
    return { ok: true, template: toPlainTemplate_(findTemplateById_(templateId)) };
  }
  throw fail_('Template not found.', 'not-found');
}

function listBuilderQs_(body, admin) {
  var template = findTemplateById_(body.templateId);
  return {
    ok: true,
    template: toPlainTemplate_(template),
    questions: getQuestionsForTemplate(template.templateId).map(toPlainQuestion_)
  };
}

function prepareQuestionWrite_(raw) {
  var qType = normalizeQuestionType_(raw.type || 'yesno');
  var cleanSection = normalizeRequiredText_(raw.section, 'Section');
  var cleanText = normalizeRequiredText_(raw.text, 'Question text');
  var pts = normalizePoints_(raw.points);
  var optionsOut = '';
  var fullOut = '';
  if (qType === 'multiple') optionsOut = validateMultipleOptions_(raw.options).options;
  else fullOut = normalizeFullPointsAnswer_(raw.fullPointsAnswer);
  var todoOut = String(raw.todoIfImperfect == null ? '' : raw.todoIfImperfect).trim();
  if (todoOut && todoOut.toUpperCase() === TODO_RULE_OFF) todoOut = TODO_RULE_OFF;
  return {
    section: cleanSection,
    text: cleanText,
    points: pts,
    type: qType,
    options: optionsOut,
    todoIfImperfect: todoOut,
    fullPointsAnswer: qType === 'yesno' ? fullOut : ''
  };
}

function addBuilderQ_(body, admin) {
  var template = findTemplateById_(body.templateId);
  var prepared = prepareQuestionWrite_(body);
  var questionId = Utilities.getUuid();
  var order = nextQuestionOrder_(template.templateId);
  appendRowByHeaders_(getSheet_('Questions'), {
    questionId: questionId,
    templateId: template.templateId,
    order: order,
    section: prepared.section,
    text: prepared.text,
    type: prepared.type,
    options: prepared.options,
    points: prepared.points,
    todoIfImperfect: prepared.todoIfImperfect,
    fullPointsAnswer: prepared.fullPointsAnswer
  });
  var created = getQuestionsForTemplate(template.templateId).filter(function (q) {
    return String(q.questionId) === questionId;
  })[0];
  return { ok: true, question: toPlainQuestion_(created) };
}

function updateBuilderQ_(body, admin) {
  var id = String(body.questionId || '').trim();
  if (!id) throw fail_('Question id is required.', 'bad-request');
  var prepared = prepareQuestionWrite_(body);
  var info = sheetIndex_(getSheet_('Questions'));
  if (info.map.fullPointsAnswer == null) {
    ensureColumn_(info.sheet, 'fullPointsAnswer');
    info = sheetIndex_(info.sheet);
  }
  for (var i = 1; i < info.data.length; i++) {
    if (String(info.data[i][info.map.questionId]) !== id) continue;
    writeCell_(info, i, 'section', prepared.section);
    writeCell_(info, i, 'text', prepared.text);
    writeCell_(info, i, 'points', prepared.points);
    writeCell_(info, i, 'type', prepared.type);
    writeCell_(info, i, 'options', prepared.options);
    if (info.map.todoIfImperfect != null) writeCell_(info, i, 'todoIfImperfect', prepared.todoIfImperfect);
    writeCell_(info, i, 'fullPointsAnswer', prepared.fullPointsAnswer);
    return { ok: true, question: toPlainQuestion_({
      questionId: id,
      templateId: info.data[i][info.map.templateId],
      order: info.data[i][info.map.order],
      section: prepared.section,
      text: prepared.text,
      type: prepared.type,
      options: prepared.options,
      points: prepared.points,
      todoIfImperfect: prepared.todoIfImperfect,
      fullPointsAnswer: prepared.fullPointsAnswer
    }) };
  }
  throw fail_('Question not found.', 'not-found');
}

function saveAll_(body, admin) {
  var tid = String(body.templateId || '').trim();
  findTemplateById_(tid);
  var cleanName = normalizeRequiredText_(body.meta && body.meta.name, 'Checklist name');
  var scope = normalizeAppliesToValue_(body.meta && body.meta.appliesTo);
  var existingList = getQuestionsForTemplate(tid);
  var existingById = {};
  existingList.forEach(function (q) { existingById[String(q.questionId)] = q; });
  var errors = [];
  var prepared = [];
  var seen = {};
  (body.questions || []).forEach(function (raw, idx) {
    var label = 'Question ' + (idx + 1);
    try {
      var id = String(raw && raw.questionId || '').trim();
      if (!id) throw fail_('Missing questionId.', 'bad-question');
      if (seen[id]) throw fail_('Duplicate questionId in payload: ' + id, 'bad-question');
      seen[id] = true;
      var existing = existingById[id];
      if (!existing || String(existing.templateId) !== tid) {
        throw fail_('Unknown questionId (not on this checklist): ' + id, 'bad-question');
      }
      var row = prepareQuestionWrite_(raw);
      row.questionId = id;
      row.order = existing.order;
      row.templateId = tid;
      prepared.push(row);
    } catch (err) {
      errors.push(label + ': ' + (err && err.message ? err.message : String(err)));
    }
  });
  if (errors.length) {
    throw fail_('Save all blocked — nothing was written.\n' + errors.join('\n'), 'validation');
  }
  updateMeta_({ templateId: tid, name: cleanName, appliesTo: scope }, admin);
  var info = sheetIndex_(getSheet_('Questions'));
  if (info.map.fullPointsAnswer == null) {
    ensureColumn_(info.sheet, 'fullPointsAnswer');
    info = sheetIndex_(info.sheet);
  }
  prepared.forEach(function (p) {
    var found = false;
    for (var i = 1; i < info.data.length; i++) {
      if (String(info.data[i][info.map.questionId]) !== p.questionId) continue;
      writeCell_(info, i, 'section', p.section);
      writeCell_(info, i, 'text', p.text);
      writeCell_(info, i, 'points', p.points);
      writeCell_(info, i, 'type', p.type);
      writeCell_(info, i, 'options', p.options);
      if (info.map.todoIfImperfect != null) writeCell_(info, i, 'todoIfImperfect', p.todoIfImperfect);
      writeCell_(info, i, 'fullPointsAnswer', p.fullPointsAnswer);
      found = true;
      break;
    }
    if (!found) throw fail_('Question disappeared during save: ' + p.questionId, 'not-found');
  });
  return {
    ok: true,
    updatedCount: prepared.length,
    template: toPlainTemplate_(findTemplateById_(tid)),
    questions: getQuestionsForTemplate(tid).map(toPlainQuestion_)
  };
}

// --- media (Backblaze B2 via S3 presign) ---

function missingB2Props_() {
  var props = PropertiesService.getScriptProperties();
  var names = [PROP_B2_KEY_ID, PROP_B2_APP_KEY, PROP_B2_BUCKET, PROP_B2_ENDPOINT, PROP_B2_REGION];
  var missing = [];
  names.forEach(function (n) {
    if (!String(props.getProperty(n) || '').trim()) missing.push(n);
  });
  return missing;
}

function b2NotConfigured_(user, missing) {
  var message = 'Media storage is not configured. Photos and videos cannot be uploaded until Backblaze B2 is set up.';
  if (user && isAdmin_(user) && missing && missing.length) {
    message += ' Missing script properties: ' + missing.join(', ') + '.';
  }
  throw fail_(message, 'media-not-configured');
}

function getB2Config_(user) {
  var missing = missingB2Props_();
  if (missing.length) b2NotConfigured_(user, missing);
  var props = PropertiesService.getScriptProperties();
  var endpoint = String(props.getProperty(PROP_B2_ENDPOINT) || '').trim().replace(/^https?:\/\//, '').replace(/\/$/, '').toLowerCase();
  var region = String(props.getProperty(PROP_B2_REGION) || '').trim().toLowerCase();
  var bucket = String(props.getProperty(PROP_B2_BUCKET) || '').trim().toLowerCase();
  var keyId = String(props.getProperty(PROP_B2_KEY_ID) || '').trim();
  var appKey = String(props.getProperty(PROP_B2_APP_KEY) || '');
  if (!/^[a-z0-9.-]+$/.test(endpoint) || endpoint.indexOf('backblazeb2.com') === -1) {
    throw fail_('Backblaze endpoint should look like s3.us-west-004.backblazeb2.com.', 'media-not-configured');
  }
  if (!/^[a-z0-9-]+$/.test(region) || !/^[a-z0-9.-]+$/.test(bucket)) {
    throw fail_('Check B2_REGION and B2_BUCKET. Use a lowercase bucket name with no spaces.', 'media-not-configured');
  }
  return { endpoint: endpoint, region: region, bucket: bucket, keyId: keyId, appKey: appKey };
}

function assertAllowedMediaMime_(mimeType, byteLength) {
  var mime = String(mimeType || '').toLowerCase().trim();
  if (!/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(mime)) {
    throw fail_('Only photo or video uploads are allowed.', 'bad-media');
  }
  if (mime === 'image/svg+xml') throw fail_('SVG files are not allowed.', 'bad-media');
  var isImage = mime.indexOf('image/') === 0;
  var isVideo = mime.indexOf('video/') === 0;
  if (!isImage && !isVideo) throw fail_('Only photo (image/*) or video (video/*) uploads are allowed.', 'bad-media');
  var size = Number(byteLength);
  if (!isFinite(size) || size <= 0) throw fail_('File size is missing.', 'bad-media');
  if (isImage && size > MEDIA_MAX_IMAGE_BYTES) {
    throw fail_('Photo is too large after processing (max about 4 MB). Try a smaller picture.', 'bad-media');
  }
  if (isVideo && size > MEDIA_MAX_VIDEO_BYTES) {
    throw fail_('Video is too large for this app (max about 8 MB). Record a shorter clip or lower quality.', 'bad-media');
  }
  return mime;
}

function sanitizeMediaFileName_(raw) {
  var name = String(raw || 'upload').trim().toLowerCase();
  name = name.replace(/[^a-z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^\.+/, '');
  if (!name || name === '.' || name === '..') name = 'upload';
  if (name.length > 80) name = name.substring(0, 80);
  return name;
}

function parseAuditObjectKey_(key) {
  var s = String(key || '');
  if (!s || s.indexOf('..') !== -1 || s.charAt(0) === '/') return null;
  var m = /^audits\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/[A-Za-z0-9_-]{8,80}\/[A-Za-z0-9._-]{1,80}$/i.exec(s);
  if (!m) return null;
  return { auditId: m[1], questionId: m[2], key: s };
}

function parseMediaUrlList_(raw) {
  if (Array.isArray(raw)) {
    return raw.map(function (item) {
      if (item && typeof item === 'object') return String(item.objectKey || item.url || '').trim();
      return String(item || '').trim();
    }).filter(Boolean);
  }
  return String(raw || '').split('|').map(function (s) { return s.trim(); }).filter(Boolean);
}

function serializeMediaUrlList_(raw) {
  var urls = parseMediaUrlList_(raw);
  var out = [];
  var seen = {};
  urls.forEach(function (u) {
    if (seen[u]) return;
    seen[u] = true;
    out.push(u);
  });
  return out.join('|');
}

function normalizeAnswerMedia_(auditId, questionId, raw) {
  var keys = [];
  var seen = {};
  parseMediaUrlList_(raw).forEach(function (key) {
    if (seen[key]) return;
    seen[key] = true;
    keys.push(key);
  });
  if (keys.length > MEDIA_MAX_PER_QUESTION) {
    throw fail_('Limit of 5 media files per question.', 'media-limit');
  }
  var prefix = 'audits/' + auditId + '/' + questionId + '/';
  keys.forEach(function (key) {
    var parsed = parseAuditObjectKey_(key);
    if (!parsed || key.indexOf(prefix) !== 0 || parsed.questionId.toLowerCase() !== String(questionId).toLowerCase()) {
      throw fail_('A photo or video does not belong to this question.', 'bad-media');
    }
  });
  return keys.join('|');
}

function signUpload_(body, user) {
  var cfg = getB2Config_(user);
  var meta = requireAuditActor_(body.auditId, user);
  if (auditHasPersistedTodos_(meta.auditId)) {
    throw fail_('To-dos already exist for this audit, so files can no longer be added.', 'locked');
  }
  var qid = String(body.questionId || '').trim();
  var question = questionOnTemplate_(meta.templateId, qid);
  if (!question) throw fail_('That question is not on this audit.', 'bad-request');
  var mime = assertAllowedMediaMime_(body.mimeType, body.byteLength);
  var uploadKey = String(body.clientUploadId || '').trim();
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(uploadKey)) throw fail_('Upload id is required.', 'bad-request');
  var existing = parseMediaUrlList_(body.existingKeys || []);
  var prefix = 'audits/' + meta.auditId + '/' + qid + '/';
  var kept = existing.filter(function (k) { return String(k).indexOf(prefix) === 0; });
  if (kept.length >= MEDIA_MAX_PER_QUESTION) throw fail_('Limit of 5 media files per question.', 'media-limit');
  var cacheKey = 'media:' + meta.auditId + ':' + qid;
  var issued = [];
  try { issued = JSON.parse(CacheService.getScriptCache().get(cacheKey) || '[]'); } catch (err) { issued = []; }
  if (!Array.isArray(issued)) issued = [];
  if (issued.length >= MEDIA_MAX_SIGNATURES) {
    throw fail_('Too many upload attempts for this question. Remove a file or start a new audit.', 'media-limit');
  }
  var objectKey = prefix + uploadKey + '/' + sanitizeMediaFileName_(body.fileName);
  if (!parseAuditObjectKey_(objectKey)) throw fail_('Could not name that file safely.', 'bad-media');
  var dates = amzDates_(now_());
  var host = cfg.bucket + '.' + cfg.endpoint;
  var signed = buildPresignedUrl_({
    method: 'PUT',
    host: host,
    canonicalUri: canonicalUriForKey_(objectKey),
    region: cfg.region,
    accessKeyId: cfg.keyId,
    secretAccessKey: cfg.appKey,
    expiresSeconds: MEDIA_PUT_SECONDS,
    amzDate: dates.amzDate,
    dateStamp: dates.dateStamp,
    contentType: mime
  });
  issued.push(objectKey);
  try { CacheService.getScriptCache().put(cacheKey, JSON.stringify(issued), 21600); } catch (err2) {}
  return {
    ok: true,
    objectKey: objectKey,
    uploadUrl: signed.url,
    method: 'PUT',
    headers: { 'Content-Type': mime },
    expiresIn: MEDIA_PUT_SECONDS
  };
}

function requireMediaRead_(auditId, user) {
  var meta = getAuditMetaById_(auditId);
  if (isAdmin_(user)) return meta;
  var mine = normalizeEmailKey_(meta.auditorEmail) === normalizeEmailKey_(user.email);
  if ((mine || userCanAccessStore_(user, meta.store)) && userHasCapabilityAtStore_(user, meta.store, 'audits')) return meta;
  var me = normalizeEmailKey_(user.email);
  var todos = rowsToObjects_(getSheet_('Todos'));
  for (var i = 0; i < todos.length; i++) {
    if (String(todos[i].auditId) === String(auditId) && normalizeEmailKey_(todos[i].assignedTo) === me &&
        userHasCapabilityAtStore_(user, meta.store, 'todos')) return meta;
  }
  throw fail_('You cannot view files for that audit.', 'forbidden');
}

function signRead_(body, user) {
  var cfg = getB2Config_(user);
  var keys = body.keys || [];
  if (!Array.isArray(keys)) throw fail_('keys must be a list.', 'bad-request');
  if (keys.length > 30) throw fail_('Too many files at once.', 'bad-request');
  var dates = amzDates_(now_());
  var host = cfg.bucket + '.' + cfg.endpoint;
  var files = [];
  var seenAudit = {};
  keys.forEach(function (key) {
    var parsed = parseAuditObjectKey_(key);
    var issueKey = parsed ? null : parseIssueObjectKey_(key);
    var logKey = (parsed || issueKey) ? null : parseLogObjectKey_(key);
    if (!parsed && !issueKey && !logKey) throw fail_('That file key is not valid.', 'bad-media');
    if (parsed) {
      if (!seenAudit[parsed.auditId]) {
        requireMediaRead_(parsed.auditId, user);
        seenAudit[parsed.auditId] = true;
      }
    } else if (issueKey) {
      if (!canReportIssueAt_(user, issueKey.store)) {
        throw fail_('Your account cannot do that at ' + issueKey.store + '.', 'forbidden');
      }
    } else if (!userHasCapabilityAtStore_(user, logKey.store, 'logs')) {
      throw fail_('Your account cannot do that at ' + logKey.store + '.', 'forbidden');
    }
    var objectKey = parsed ? parsed.key : (issueKey ? issueKey.key : logKey.key);
    var signed = buildPresignedUrl_({
      method: 'GET',
      host: host,
      canonicalUri: canonicalUriForKey_(objectKey),
      region: cfg.region,
      accessKeyId: cfg.keyId,
      secretAccessKey: cfg.appKey,
      expiresSeconds: MEDIA_GET_SECONDS,
      amzDate: dates.amzDate,
      dateStamp: dates.dateStamp
    });
    files.push({ objectKey: objectKey, url: signed.url, expiresIn: MEDIA_GET_SECONDS });
  });
  return { ok: true, files: files };
}

// --- certifications ---

var CERT_TEMPLATE_HEADERS = ['cert_id', 'name', 'active', 'created_at', 'updated_at'];
var CERT_QUESTION_HEADERS = ['question_id', 'cert_id', 'sort_order', 'question', 'answer', 'needs_text'];
var CERT_SESSION_HEADERS = [
  'session_id', 'cert_id', 'cert_name', 'employee_first', 'employee_last', 'store', 'status',
  'passed_override', 'score_pct', 'correct_count', 'total_count', 'initial_certifier_name',
  'initial_certifier_email', 'initial_date', 'latest_certifier_name', 'latest_certifier_email',
  'latest_date', 'attempt_count', 'doc_url', 'doc_id', 'questions_json'
];
var CERT_ANSWER_HEADERS = [
  'answer_id', 'session_id', 'attempt_number', 'question_id', 'question_text', 'answer_key',
  'needs_text', 'is_correct', 'text_response', 'certifier_notes', 'certifier_name', 'certifier_email', 'answered_at'
];
var CERT_REPORT_HEADERS = [
  'report_id', 'cert_id', 'cert_name', 'question_id', 'question_text', 'answer_key',
  'reason', 'details', 'reporter_email', 'reporter_name', 'store', 'created_at',
  'status', 'resolved_by', 'resolved_at', 'todo_id'
];
var CERT_REPORT_REASONS = ['Question is irrelevant', 'Answer has changed', 'Something else'];
var LEGACY_CERT_NAMES = [
  'Pizza Buffet', 'Chicken Buffet', 'Salad Buffet', 'OTD/Phones', 'Counter',
  'Chicken', 'Pizza', 'Dish', 'Guest Attendant', 'FunZone Closing'
];
var DEFAULT_CERT_EXPORT_FOLDER_ID = '1EuV1XUXXlrhv2o7MzumQXARJOXrVGz37';

function ensureCertSheet_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet && SCHEMA_READONLY_) return null;
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
  }
  if (SCHEMA_READONLY_) return sheet;
  headers.forEach(function (header) { ensureColumn_(sheet, header); });
  return sheet;
}

var HOME_TIP_HEADERS = ['Brand', 'Tip', 'Active', 'Notes', 'Label', 'Show From', 'Show Until'];
var HOME_TIP_SEEDS = [
  ['Pizza Ranch', 'To give every guest a legendary experience', true, '', 'Our mission', '', ''],
  ["Ziggi's", 'Not only provide a superior cup of coffee, but also superior service customers can rely on.', true, '', 'Our mission', '', ''],
  ['Both', 'Example reminder: set Show From and Show Until, then check Active. This sample is off and its dates have passed.', false, 'Example only. Leave Active unchecked until you want it, or set the dates. A blank Label on a dated row shows as Reminder.', 'Reminder', homeTipDate_('2020-01-01'), homeTipDate_('2020-01-02')]
];

function homeTipDate_(iso) {
  var p = String(iso).split('-');
  return new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 18, 0, 0));
}

function ensureHomeTipsSheet_() {
  var sheet = ensureCertSheet_('HomeTips', HOME_TIP_HEADERS);
  if (!sheet) return sheet;
  if (sheet.getLastRow() < 2) {
    HOME_TIP_SEEDS.forEach(function (row) { sheet.appendRow(row); });
  }
  styleHomeTipColumns_(sheet);
  return sheet;
}

function styleHomeTipColumns_(sheet) {
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headers = trimHeaders_(sheet.getRange(1, 1, 1, lastCol).getValues()[0]);
  var activeCol = headers.indexOf('Active') + 1;
  var fromCol = headers.indexOf('Show From') + 1;
  var untilCol = headers.indexOf('Show Until') + 1;
  var height = 80;
  if (activeCol > 0) {
    var activeRange = sheet.getRange(2, activeCol, height, 1);
    if (typeof SpreadsheetApp.newDataValidation === 'function' && activeRange.setDataValidation) {
      activeRange.setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
    }
    var header = sheet.getRange(1, activeCol);
    if (header.setNote) header.setNote('Blank counts as on. Uncheck the box to hide a tip.');
  }
  [fromCol, untilCol].forEach(function (col) {
    if (col <= 0) return;
    var range = sheet.getRange(2, col, height, 1);
    if (range.setNumberFormat) range.setNumberFormat('yyyy-mm-dd');
  });
}

function canonicalHomeTipBrand_(value) {
  var raw = String(value || '').trim().toLowerCase().replace(/\u2019/g, "'");
  if (raw === 'pizza ranch') return 'Pizza Ranch';
  if (raw === "ziggi's" || raw === 'ziggis') return "Ziggi's";
  if (raw === 'both') return 'Both';
  return '';
}

function homeTipActive_(value) {
  if (value === false || value === 0) return false;
  var text = String(value == null ? '' : value).trim().toLowerCase();
  if (!text) return true;
  if (text === 'false' || text === 'no' || text === '0') return false;
  return isTruthyActive_(value);
}

function homeTipDateOut_(value) {
  if (value == null || value === '') return '';
  if (Object.prototype.toString.call(value) === '[object Date]' ||
      (value && typeof value.getTime === 'function' && !(value instanceof String))) {
    try {
      var ms = value.getTime();
      if (typeof ms === 'number' && isFinite(ms)) {
        return Utilities.formatDate(new Date(ms), 'America/Chicago', 'yyyy-MM-dd');
      }
    } catch (err) {}
  }
  var match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value).trim());
  return match ? (match[1] + '-' + match[2] + '-' + match[3]) : '';
}

function listHomeTips_() {
  var tipsSheet = ensureHomeTipsSheet_();
  var tips = [];
  (tipsSheet ? rowsToObjects_(tipsSheet) : []).forEach(function (row) {
    if (!homeTipActive_(row.Active)) return;
    var brand = canonicalHomeTipBrand_(row.Brand);
    var text = String(row.Tip || '').trim();
    if (!brand || !text) return;
    tips.push({
      brand: brand,
      text: text,
      label: String(row.Label || '').trim(),
      showFrom: homeTipDateOut_(row['Show From']),
      showUntil: homeTipDateOut_(row['Show Until'])
    });
  });
  return { ok: true, tips: tips };
}

function ensureCertSheets_() {
  if (CERT_READY_) return;
  ensureCertSheet_('CertTemplates', CERT_TEMPLATE_HEADERS);
  ensureCertSheet_('CertQuestions', CERT_QUESTION_HEADERS);
  ensureCertSheet_('CertSessions', CERT_SESSION_HEADERS);
  ensureCertSheet_('CertAnswers', CERT_ANSWER_HEADERS);
  ensureCertSheet_('CertReports', CERT_REPORT_HEADERS);
  // Preview stays read-only. Rewriting question text here is a spreadsheet
  // write, and Start Certification used to sit on Loading while that ran.
  if (!VIEW_AS_ACTIVE_ && !SCHEMA_READONLY_) repairCertQuestionContent_();
  CERT_READY_ = true;
}

// Fixes known wording on the live CertQuestions rows. Safe to run every time:
// it only rewrites a row that still has the old text, and it will not insert
// the split question twice.
function repairCertQuestionContent_() {
  var templates = rowsToObjects_(getSheet_('CertTemplates'));
  templates.forEach(function (template) {
    var name = String(template.name || '').trim();
    if (name === 'Chicken/Salad Buffet') splitJoinedBuffetGreeting_(template.cert_id);
    if (name === 'Pizza Buffet') repairPizzaBuffetWording_(template.cert_id);
  });
}

function splitJoinedBuffetGreeting_(certId) {
  var joined = 'All guests should be greeted with a what? - What is the 10/4 rule?';
  var questions = certQuestions_(certId);
  var target = null;
  questions.forEach(function (row) {
    if (String(row.question || '').trim() === joined) target = row;
  });
  if (!target) return;
  var order = Number(target.sort_order) || 0;
  var halves = String(target.answer || '').split(' - ');
  var smile = (halves[0] || '').trim() || 'A smile';
  var rule = halves.length > 1
    ? halves.slice(1).join(' - ').trim()
    : 'If within 10ft of a guest, make eye contact & smile; at 4ft, give a friendly hello.';
  writeSheetFields_('CertQuestions', 'question_id', target.question_id, {
    question: 'All guests should be greeted with a what?',
    answer: smile
  });
  questions.forEach(function (row) {
    var n = Number(row.sort_order) || 0;
    if (String(row.question_id) === String(target.question_id)) return;
    if (n > order) writeSheetFields_('CertQuestions', 'question_id', row.question_id, { sort_order: n + 1 });
  });
  appendRowByHeaders_(getSheet_('CertQuestions'), {
    question_id: Utilities.getUuid(),
    cert_id: certId,
    sort_order: order + 1,
    question: 'What is the 10/4 rule?',
    answer: rule,
    needs_text: 'false'
  });
}

function repairPizzaBuffetWording_(certId) {
  certQuestions_(certId).forEach(function (row) {
    var question = String(row.question || '');
    var answer = String(row.answer || '');
    var fields = {};
    if (question.indexOf('speciality') !== -1) fields.question = question.replace(/speciality/g, 'specialty');
    if (/\bDeserts\b/.test(answer)) fields.answer = answer.replace(/\bDeserts\b/g, 'Desserts');
    if (Object.keys(fields).length) writeSheetFields_('CertQuestions', 'question_id', row.question_id, fields);
  });
}

function certBool_(value) {
  return isTruthyActive_(value) ? 'true' : 'false';
}

function certToday_() {
  return calendarTodayParts_().key;
}

function readLegacyCertNames_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Certifications');
  if (!sheet) return [];
  var data = sheet.getDataRange().getValues();
  if (!data || !data.length) return [];
  var headers = trimHeaders_(data[0]).map(function (h) { return String(h || '').toLowerCase(); });
  var nameCol = -1;
  ['name', 'certification', 'certification name', 'cert', 'title'].forEach(function (want) {
    if (nameCol >= 0) return;
    var idx = headers.indexOf(want);
    if (idx >= 0) nameCol = idx;
  });
  if (nameCol < 0) return [];
  var start = 1;
  var names = [];
  for (var r = start; r < data.length; r++) {
    var cell = String(data[r][nameCol] == null ? '' : data[r][nameCol]).trim();
    if (!cell) continue;
    if (String(cell).toLowerCase() === 'name' || String(cell).toLowerCase() === 'certification') continue;
    if (names.indexOf(cell) === -1) names.push(cell);
  }
  return names;
}

function certTemplates_() {
  ensureCertSheets_();
  return cachedTableRows_('CertTemplates', function () {
    return rowsToObjects_(getSheet_('CertTemplates'));
  });
}

function certQuestions_(certId) {
  return cachedTableRows_('CertQuestions', function () {
    return rowsToObjects_(getSheet_('CertQuestions'));
  }).filter(function (row) {
    return String(row.cert_id) === String(certId);
  }).sort(function (a, b) {
    var order = (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
    if (order) return order;
    return String(a.question_id).localeCompare(String(b.question_id));
  });
}

function publicCertQuestion_(row) {
  return {
    questionId: String(row.question_id || ''),
    certId: String(row.cert_id || ''),
    sortOrder: Number(row.sort_order) || 0,
    question: String(row.question || ''),
    answer: String(row.answer || ''),
    needsText: isTruthyActive_(row.needs_text)
  };
}

function findCertTemplate_(certId) {
  var id = String(certId || '').trim();
  var found = null;
  certTemplates_().forEach(function (row) {
    if (String(row.cert_id) === id) found = row;
  });
  if (!found) throw fail_('That certification was not found.', 'not-found');
  return found;
}

function snapshotCertQuestions_(certId) {
  var questions = certQuestions_(certId).map(publicCertQuestion_).map(function (question) {
    return {
      questionId: question.questionId,
      question: question.question,
      answer: question.answer,
      needsText: !!question.needsText
    };
  });
  var json = JSON.stringify(questions);
  if (json.length > 45000) {
    throw fail_('That certification has too many questions to save on one record. Shorten the questions and try again.', 'too-large');
  }
  return { questions: questions, json: json };
}

function questionsForSession_(session) {
  var raw = String(session.questions_json || '').trim();
  if (raw) {
    try {
      var parsed = JSON.parse(raw);
      if (parsed && parsed.length) {
        return parsed.map(function (question) {
          return {
            questionId: String(question.questionId || ''),
            question: String(question.question || ''),
            answer: String(question.answer || ''),
            needsText: isTruthyActive_(question.needsText)
          };
        }).filter(function (question) { return question.questionId; });
      }
    } catch (err) {}
  }
  return certQuestions_(session.cert_id).map(publicCertQuestion_);
}

function findCertSession_(sessionId) {
  var id = String(sessionId || '').trim();
  if (!id) throw fail_('Certification id is required.', 'bad-request');
  var found = null;
  rowsToObjects_(getSheet_('CertSessions')).forEach(function (row) {
    if (String(row.session_id) === id) found = row;
  });
  if (!found) throw fail_('That certification record was not found.', 'not-found');
  return found;
}

function certAnswersFor_(sessionId) {
  return rowsToObjects_(getSheet_('CertAnswers')).filter(function (row) {
    return String(row.session_id) === String(sessionId);
  });
}

function certAttempts_(sessionId) {
  var grouped = {};
  certAnswersFor_(sessionId).forEach(function (row) {
    var n = Number(row.attempt_number) || 1;
    if (!grouped[n]) grouped[n] = [];
    grouped[n].push({
      questionId: String(row.question_id || ''),
      isCorrect: isTruthyActive_(row.is_correct),
      textResponse: String(row.text_response || ''),
      notes: String(row.certifier_notes || ''),
      questionText: String(row.question_text || ''),
      certifierName: String(row.certifier_name || ''),
      certifierEmail: String(row.certifier_email || ''),
      answeredAt: String(row.answered_at || '')
    });
  });
  return Object.keys(grouped).map(function (key) {
    return { attemptNumber: Number(key), answers: grouped[key] };
  }).sort(function (a, b) { return a.attemptNumber - b.attemptNumber; });
}

function scoreCert_(questions, attempts) {
  var latest = {};
  (attempts || []).forEach(function (attempt) {
    var number = Number(attempt.attemptNumber) || 0;
    (attempt.answers || []).forEach(function (answer) {
      var id = String(answer.questionId || '');
      if (!id) return;
      var prev = latest[id];
      if (!prev || number >= prev.attempt) latest[id] = { attempt: number, correct: !!answer.isCorrect };
    });
  });
  var missed = [];
  var correct = 0;
  questions.forEach(function (question) {
    var id = String(question.questionId || question.question_id || '');
    if (latest[id] && latest[id].correct) correct++;
    else missed.push(question);
  });
  var total = questions.length;
  var scorePct = 0;
  if (total > 0) scorePct = correct === total ? 100 : Math.min(99, Math.round((correct * 100) / total));
  return {
    correctCount: correct,
    totalCount: total,
    scorePct: scorePct,
    missed: missed,
    status: scorePct === 100 ? 'passed' : 'needs_retake'
  };
}

function writeCertSessionFields_(sessionId, fields) {
  var sheet = getSheet_('CertSessions');
  var info = sheetIndex_(sheet);
  for (var i = 1; i < info.data.length; i++) {
    if (String(info.data[i][info.map.session_id]) !== String(sessionId)) continue;
    Object.keys(fields).forEach(function (name) {
      if (info.map[name] == null) {
        ensureColumn_(info.sheet, name);
        info = sheetIndex_(info.sheet);
      }
      writeCell_(info, i, name, fields[name]);
    });
    return;
  }
  throw fail_('That certification record was not found.', 'not-found');
}

function publicCertSession_(row, score) {
  return {
    sessionId: String(row.session_id || ''),
    certId: String(row.cert_id || ''),
    certName: String(row.cert_name || ''),
    employeeFirst: String(row.employee_first || ''),
    employeeLast: String(row.employee_last || ''),
    store: String(row.store || ''),
    status: String(row.status || 'needs_retake'),
    passedOverride: isTruthyActive_(row.passed_override),
    scorePct: score ? score.scorePct : (Number(row.score_pct) || 0),
    correctCount: score ? score.correctCount : (Number(row.correct_count) || 0),
    totalCount: score ? score.totalCount : (Number(row.total_count) || 0),
    initialCertifierName: String(row.initial_certifier_name || ''),
    initialCertifierEmail: String(row.initial_certifier_email || ''),
    initialDate: String(row.initial_date || ''),
    latestCertifierName: String(row.latest_certifier_name || ''),
    latestCertifierEmail: String(row.latest_certifier_email || ''),
    latestDate: String(row.latest_date || ''),
    attemptCount: Number(row.attempt_count) || 0,
    docUrl: String(row.doc_url || ''),
    docId: String(row.doc_id || '')
  };
}

function createCertTemplateRow_(name) {
  var now = now_().toISOString();
  var certId = Utilities.getUuid();
  appendRowByHeaders_(getSheet_('CertTemplates'), {
    cert_id: certId,
    name: name,
    active: 'true',
    created_at: now,
    updated_at: now
  });
  return certId;
}

function importLegacyCertNames_(names) {
  ensureCertSheets_();
  var existing = {};
  certTemplates_().forEach(function (row) {
    existing[String(row.name || '').trim().toLowerCase()] = true;
  });
  var added = [];
  (names || []).forEach(function (name) {
    var clean = String(name || '').trim();
    if (!clean || existing[clean.toLowerCase()]) return;
    existing[clean.toLowerCase()] = true;
    createCertTemplateRow_(clean);
    added.push(clean);
  });
  return added;
}

function seedCertTemplatesIfEmpty_() {
  ensureCertSheets_();
  if (!SpreadsheetApp.getActiveSpreadsheet().getSheetByName('CertTemplates')) return [];
  if (VIEW_AS_ACTIVE_) return [];
  if (certTemplates_().length) return [];
  var names = readLegacyCertNames_();
  if (!names.length) names = LEGACY_CERT_NAMES.slice();
  return importLegacyCertNames_(names);
}

function listCertHome_(user) {
  var seeded = seedCertTemplatesIfEmpty_();
  var templates = certTemplates_().filter(function (row) {
    return isTruthyActive_(row.active);
  }).map(function (row) {
    return {
      certId: String(row.cert_id),
      name: String(row.name || ''),
      active: true,
      questionCount: certQuestions_(row.cert_id).length
    };
  });
  var myStores = listMyStores_(user).filter(function (store) {
    return userHasCapabilityAtStore_(user, store.code, 'certs');
  });
  var allowedStore = {};
  myStores.forEach(function (store) { allowedStore[store.code] = true; });
  var certSessionsSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('CertSessions');
  var sessions = (certSessionsSheet ? rowsToObjects_(certSessionsSheet) : []).map(function (row) {
    return publicCertSession_(row, null);
  }).filter(function (session) {
    return !!allowedStore[String(session.store || '').toUpperCase()];
  });
  sessions.sort(function (a, b) {
    if (a.latestDate === b.latestDate) return (a.employeeLast + a.employeeFirst).localeCompare(b.employeeLast + b.employeeFirst);
    return a.latestDate < b.latestDate ? 1 : -1;
  });
  return {
    ok: true,
    today: certToday_(),
    timezone: getScriptTimeZone_(),
    certifierName: String(user.name || ''),
    certifierEmail: String(user.email || ''),
    stores: myStores,
    templates: templates,
    sessions: sessions,
    seeded: seeded,
    canManage: userHasCapability_(user, 'certs.edit')
  };
}

function startCertSession_(body, user) {
  seedCertTemplatesIfEmpty_();
  var first = String(body.employeeFirst || '').trim();
  var last = String(body.employeeLast || '').trim();
  if (!first || !last) throw fail_('Enter the employee first and last name.', 'bad-request');
  if (first.length > 80 || last.length > 80) throw fail_('That name is too long.', 'bad-request');
  var store = requireCapabilityAtStore_(user, body.store, 'certs');
  var template = findCertTemplate_(body.certId);
  if (!isTruthyActive_(template.active)) throw fail_('That certification is not active.', 'bad-request');
  var snap = snapshotCertQuestions_(template.cert_id);
  if (!snap.questions.length) {
    throw fail_('That certification has no questions yet. An admin needs to add them before anyone can start it.', 'bad-request');
  }
  var today = certToday_();
  var sessionId = Utilities.getUuid();
  appendRowByHeaders_(getSheet_('CertSessions'), {
    session_id: sessionId,
    cert_id: template.cert_id,
    cert_name: String(template.name || ''),
    employee_first: first,
    employee_last: last,
    store: store,
    status: 'needs_retake',
    passed_override: 'false',
    score_pct: 0,
    correct_count: 0,
    total_count: snap.questions.length,
    questions_json: snap.json,
    initial_certifier_name: String(user.name || ''),
    initial_certifier_email: String(user.email || ''),
    initial_date: today,
    latest_certifier_name: String(user.name || ''),
    latest_certifier_email: String(user.email || ''),
    latest_date: today,
    attempt_count: 0,
    doc_url: '',
    doc_id: ''
  });
  return getCertSession_({ sessionId: sessionId }, user);
}

function getCertSession_(body, user) {
  ensureCertSheets_();
  var session = findCertSession_(body.sessionId);
  requireCapabilityAtStore_(user, session.store, 'certs');
  var questions = questionsForSession_(session);
  var attempts = certAttempts_(session.session_id);
  var score = scoreCert_(questions, attempts);
  var asked = attempts.length ? score.missed : questions;
  if (String(session.status) === 'passed' && !body.forceRetake) asked = [];
  return {
    ok: true,
    today: certToday_(),
    session: publicCertSession_(session, score),
    questions: questions,
    attemptQuestions: asked,
    attempts: attempts.map(function (attempt) {
      return {
        attemptNumber: attempt.attemptNumber,
        certifierName: attempt.answers[0] ? attempt.answers[0].certifierName : '',
        certifierEmail: attempt.answers[0] ? attempt.answers[0].certifierEmail : '',
        date: attempt.answers[0] ? attempt.answers[0].answeredAt : '',
        answers: (attempt.answers || []).map(function (answer) {
          return {
            questionId: answer.questionId,
            questionText: answer.questionText,
            isCorrect: !!answer.isCorrect,
            textResponse: answer.textResponse,
            notes: String(answer.notes || '')
          };
        })
      };
    }),
    missed: score.missed
  };
}

function submitCertAttempt_(body, user) {
  var session = findCertSession_(body.sessionId);
  requireCapabilityAtStore_(user, session.store, 'certs');
  if (String(session.status) === 'passed' && !isTruthyActive_(session.passed_override) && Number(session.score_pct) === 100) {
    throw fail_('This certification is already passed.', 'locked');
  }
  var questions = questionsForSession_(session);
  var attempts = certAttempts_(session.session_id);
  var expected = attempts.length ? scoreCert_(questions, attempts).missed : questions;
  if (!expected.length) throw fail_('There are no questions left to answer.', 'bad-request');
  var incoming = {};
  (body.answers || []).forEach(function (answer) {
    if (answer && answer.questionId) incoming[String(answer.questionId)] = answer;
  });
  expected.forEach(function (question) {
    var answer = incoming[question.questionId];
    if (!answer) throw fail_('Answer every question before finishing.', 'bad-request');
    if (certAnswerKeyBlank_(question) && !certifierNotesFromAnswer_(answer)) {
      throw fail_('Notes are required for this question.', 'bad-request');
    }
  });
  var nextAttempt = attempts.length ? (attempts[attempts.length - 1].attemptNumber + 1) : 1;
  var today = certToday_();
  var sheet = getSheet_('CertAnswers');
  expected.forEach(function (question) {
    var answer = incoming[question.questionId];
    var correct = answer.isCorrect === true || String(answer.isCorrect).toLowerCase() === 'true' || String(answer.isCorrect) === '1';
    appendRowByHeaders_(sheet, {
      answer_id: Utilities.getUuid(),
      session_id: session.session_id,
      attempt_number: nextAttempt,
      question_id: question.questionId,
      question_text: question.question,
      answer_key: question.answer,
      needs_text: certBool_(question.needsText),
      is_correct: certBool_(correct),
      text_response: String(answer.textResponse || ''),
      certifier_notes: certifierNotesFromAnswer_(answer),
      certifier_name: String(user.name || ''),
      certifier_email: String(user.email || ''),
      answered_at: today
    });
  });
  var score = scoreCert_(questions, certAttempts_(session.session_id));
  writeCertSessionFields_(session.session_id, {
    status: score.status,
    passed_override: 'false',
    score_pct: score.scorePct,
    correct_count: score.correctCount,
    total_count: score.totalCount,
    latest_certifier_name: String(user.name || ''),
    latest_certifier_email: String(user.email || ''),
    latest_date: today,
    attempt_count: nextAttempt
  });
  return getCertSession_({ sessionId: session.session_id }, user);
}

function overrideCertPass_(body, user) {
  var session = findCertSession_(body.sessionId);
  requireCapabilityAtStore_(user, session.store, 'certs.override');
  var questions = questionsForSession_(session);
  var score = scoreCert_(questions, certAttempts_(session.session_id));
  writeCertSessionFields_(session.session_id, {
    status: 'passed',
    passed_override: 'true',
    score_pct: score.scorePct,
    correct_count: score.correctCount,
    total_count: score.totalCount,
    latest_certifier_name: String(user.name || ''),
    latest_certifier_email: String(user.email || ''),
    latest_date: certToday_()
  });
  return getCertSession_({ sessionId: session.session_id }, user);
}

function certStatusLabel_(session) {
  if (String(session.status) === 'passed' && isTruthyActive_(session.passed_override)) return 'Passed with Override';
  if (String(session.status) === 'passed') return 'Passed';
  return 'Needs Retake';
}

function exportCertDoc_(body, user) {
  var existing = findCertSession_(body.sessionId);
  requireCapabilityAtStore_(user, existing.store, 'certs.export');
  var loaded = getCertSession_({ sessionId: body.sessionId, forceRetake: true }, user);
  var session = loaded.session;
  var title = String(session.employeeFirst || '').trim() + ' ' + String(session.employeeLast || '').trim() + ' ' +
    String(session.certName || 'Certification') + ' Certification';
  title = title.replace(/\s+/g, ' ').trim();
  var folderId = certExportFolderId_();
  var opened = openOrCreateCertDoc_(session, title, folderId);
  var doc = opened.doc;
  var docBody = doc.getBody();
  docBody.clear();
  docBody.setText(title);
  docBody.appendParagraph('Employee: ' + session.employeeFirst + ' ' + session.employeeLast);
  docBody.appendParagraph('Store: ' + session.store);
  docBody.appendParagraph('Certification: ' + session.certName);
  docBody.appendParagraph('Status: ' + certStatusLabel_(session));
  docBody.appendParagraph('Final score: ' + session.scorePct + '% (' + session.correctCount + ' of ' + session.totalCount + ' correct)');
  docBody.appendParagraph('Attempt history');
  if (!loaded.attempts.length) docBody.appendParagraph('No attempts yet.');
  loaded.attempts.forEach(function (attempt) {
    docBody.appendParagraph('Attempt ' + attempt.attemptNumber + ': ' + (attempt.certifierName || attempt.certifierEmail || 'Certifier') + ' on ' + (attempt.date || ''));
    (attempt.answers || []).forEach(function (answer) {
      var notes = String(answer.notes || '').trim();
      if (!notes) return;
      docBody.appendParagraph((answer.questionText || 'Question') + ' — Certifier notes: ' + notes);
    });
  });
  var table = [['Question', 'Result', 'Written response', 'Passed on attempt', 'Certifier notes']];
  var answers = certAnswersFor_(session.sessionId);
  var byQuestion = {};
  answers.forEach(function (row) {
    var id = String(row.question_id || '');
    if (!byQuestion[id]) byQuestion[id] = [];
    byQuestion[id].push(row);
  });
  loaded.questions.forEach(function (question) {
    var rows = (byQuestion[question.questionId] || []).slice().sort(function (a, b) {
      return (Number(a.attempt_number) || 0) - (Number(b.attempt_number) || 0);
    });
    var passedOn = '';
    var written = '';
    var result = 'Incorrect';
    rows.forEach(function (row) {
      if (String(row.text_response || '').trim()) written = String(row.text_response);
      if (isTruthyActive_(row.is_correct)) {
        result = 'Correct';
        passedOn = String(row.attempt_number || '');
      } else {
        result = 'Incorrect';
        passedOn = '';
      }
    });
    table.push([question.question, result, written, passedOn, certifierNotesCell_(rows)]);
  });
  docBody.appendParagraph('Questions');
  docBody.appendTable(table);
  var url = doc.getUrl();
  writeCertSessionFields_(session.sessionId, { doc_url: url, doc_id: doc.getId() });
  var note = opened.unfiled ? certExportUnfiledNote_(folderId) : '';
  return {
    ok: true,
    docUrl: url,
    docId: doc.getId(),
    note: note,
    title: title,
    folderId: folderId,
    reused: opened.reused,
    unfiled: !!opened.unfiled
  };
}

function openOrCreateCertDoc_(session, title, folderId) {
  var existingId = String(session.docId || '').trim();
  if (existingId) {
    try {
      var existing = DocumentApp.openById(existingId);
      if (existing.setName) existing.setName(title);
      return { doc: existing, reused: true, unfiled: false };
    } catch (err) {}
  }
  // The web app runs as the script owner (Execute as: Me), not as the person
  // who clicked Export. Creating the doc here uses that account. Filing it in
  // the shared folder still needs that account to be an Editor of the folder.
  var created = createCertDoc_(title);
  try {
    var folder = certExportFolder_(folderId);
    DriveApp.getFileById(created.getId()).moveTo(folder);
    return { doc: created, reused: false, unfiled: false };
  } catch (err) {
    shareCertDocForLink_(created.getId());
    return { doc: created, reused: false, unfiled: true };
  }
}

function docsAuthMessage_() {
  return 'Google Docs is not turned on for the audit script yet. ' +
    'Sign in as the Google account that owns the script (noreply.b6ranch@gmail.com), ' +
    'open the audit spreadsheet, and choose Extensions, then Apps Script. ' +
    'At the top, choose the function authorizeGoogleDocs and click Run. ' +
    'When Google asks, click Allow so that account can create documents. ' +
    'That is once for the script. After it, Export to Google Doc works for every admin. ' +
    'If Google does not mention documents, open appsscript.json in that project, ' +
    'make sure it includes https://www.googleapis.com/auth/documents, save, and run authorizeGoogleDocs again.';
}

function createCertDoc_(title) {
  try {
    return DocumentApp.create(title);
  } catch (err) {
    var message = err && err.message ? String(err.message) : String(err || '');
    if (/permission|auth\/documents|DocumentApp/i.test(message)) {
      throw fail_(docsAuthMessage_(), 'docs-auth');
    }
    throw err;
  }
}

// Run this once from the Apps Script editor as the script owner.
// Google shows the Allow button here. Export from the website cannot.
function authorizeGoogleDocs() {
  var doc = DocumentApp.create('B6 Docs access check');
  try {
    DriveApp.getFileById(doc.getId()).setTrashed(true);
  } catch (err) {}
  return 'Google Docs access is on. Export to Google Doc can create documents now.';
}

function shareCertDocForLink_(fileId) {
  try {
    var file = DriveApp.getFileById(fileId);
    if (file.setSharing && DriveApp.Access && DriveApp.Permission) {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    }
  } catch (err) {}
}

function certExportFolderId_() {
  var custom = String(PropertiesService.getScriptProperties().getProperty('CERT_EXPORT_FOLDER_ID') || '').trim();
  return custom || DEFAULT_CERT_EXPORT_FOLDER_ID;
}

function certExportUnfiledNote_(folderId) {
  return 'The Google Doc was created on the script account, and anyone with the link can view it. ' +
    'It is not in the certification folder yet. Share https://drive.google.com/drive/folders/' + folderId +
    ' with the Google account that owns this script as an Editor (this deployment uses noreply.b6ranch@gmail.com). ' +
    'That is one share for the script, not a share for each admin.';
}

function certExportAccessError_(folderId) {
  return fail_(certExportUnfiledNote_(folderId), 'forbidden');
}

function certExportFolder_(folderId) {
  try {
    return DriveApp.getFolderById(folderId);
  } catch (err) {
    throw certExportAccessError_(folderId);
  }
}

function importLegacyCertifications_(admin) {
  var fromSheet = readLegacyCertNames_();
  var names = fromSheet.length ? fromSheet : LEGACY_CERT_NAMES.slice();
  var added = importLegacyCertNames_(names);
  return {
    ok: true,
    added: added,
    message: added.length
      ? ('Added ' + added.length + ' certification' + (added.length === 1 ? '' : 's') + '. The old Certifications tab was left as it is.')
      : 'Those certification names are already in the list. The old Certifications tab was left as it is.'
  };
}

function listCertBuilder_(admin) {
  ensureCertSheets_();
  var templates = certTemplates_().map(function (row) {
    var reports = certReportsFor_(row.cert_id).map(publicCertReport_);
    reports.sort(function (a, b) {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
      return a.createdAt < b.createdAt ? 1 : -1;
    });
    var openByQuestion = {};
    var openCount = 0;
    reports.forEach(function (report) {
      if (report.status !== 'open') return;
      openCount++;
      openByQuestion[report.questionId] = (openByQuestion[report.questionId] || 0) + 1;
    });
    return {
      certId: String(row.cert_id),
      name: String(row.name || ''),
      active: isTruthyActive_(row.active),
      openReportCount: openCount,
      reports: reports,
      questions: certQuestions_(row.cert_id).map(function (question) {
        var plain = publicCertQuestion_(question);
        plain.openReportCount = openByQuestion[plain.questionId] || 0;
        return plain;
      })
    };
  });
  return { ok: true, templates: templates };
}

function saveCertTemplate_(body, admin) {
  ensureCertSheets_();
  var name = String(body.name || '').trim();
  if (!name) throw fail_('Certification name is required.', 'bad-request');
  var active = body.active === false || String(body.active).toLowerCase() === 'false' ? 'false' : 'true';
  var certId = String(body.certId || '').trim();
  if (!certId) {
    certId = createCertTemplateRow_(name);
    if (active === 'false') {
      writeCertTemplateActive_(certId, 'false');
    }
  } else {
    findCertTemplate_(certId);
    var sheet = getSheet_('CertTemplates');
    var info = sheetIndex_(sheet);
    for (var i = 1; i < info.data.length; i++) {
      if (String(info.data[i][info.map.cert_id]) !== certId) continue;
      writeCell_(info, i, 'name', name);
      writeCell_(info, i, 'active', active);
      writeCell_(info, i, 'updated_at', now_().toISOString());
    }
  }
  return { ok: true, certId: certId };
}

function writeCertTemplateActive_(certId, active) {
  var info = sheetIndex_(getSheet_('CertTemplates'));
  for (var i = 1; i < info.data.length; i++) {
    if (String(info.data[i][info.map.cert_id]) !== String(certId)) continue;
    writeCell_(info, i, 'active', active);
  }
}

function saveCertQuestions_(body, admin) {
  var template = findCertTemplate_(body.certId);
  var questions = (body.questions || []).filter(function (question) {
    return question && String(question.question || '').trim();
  });
  if (!questions.length) throw fail_('Add at least one question.', 'bad-request');
  var sheet = getSheet_('CertQuestions');
  var data = sheet.getDataRange().getValues();
  var headers = trimHeaders_(data[0] || []);
  var certCol = headers.indexOf('cert_id');
  if (certCol >= 0) {
    for (var i = data.length - 1; i >= 1; i--) {
      if (String(data[i][certCol]) === String(template.cert_id)) deleteSheetRow_(sheet, i + 1);
    }
  }
  questions.forEach(function (question, index) {
    var text = String(question.question || '').trim();
    if (!text) return;
    appendRowByHeaders_(getSheet_('CertQuestions'), {
      question_id: String(question.questionId || '').trim() || Utilities.getUuid(),
      cert_id: template.cert_id,
      sort_order: index + 1,
      question: text,
      answer: String(question.answer || ''),
      needs_text: certBool_(question.needsText)
    });
  });
  var info = sheetIndex_(getSheet_('CertTemplates'));
  for (var r = 1; r < info.data.length; r++) {
    if (String(info.data[r][info.map.cert_id]) !== String(template.cert_id)) continue;
    writeCell_(info, r, 'updated_at', now_().toISOString());
  }
  return listCertBuilder_(admin);
}

function certAnswerKeyBlank_(question) {
  if (!question || question.answer == null) return true;
  return !String(question.answer).trim();
}

function certifierNotesFromAnswer_(answer) {
  if (!answer) return '';
  var raw = answer.notes != null ? answer.notes : answer.certifierNotes;
  return String(raw || '').trim();
}

function certifierNotesCell_(rows) {
  var noted = [];
  (rows || []).forEach(function (row) {
    var notes = String(row.certifier_notes || '').trim();
    if (!notes) return;
    noted.push({ attempt: Number(row.attempt_number) || 0, notes: notes });
  });
  noted.sort(function (a, b) { return a.attempt - b.attempt; });
  if (!noted.length) return '';
  if (noted.length === 1) return noted[0].notes;
  return noted.map(function (item) { return 'Attempt ' + item.attempt + ': ' + item.notes; }).join('\n');
}

function certBuilderHash_(certId, questionId) {
  var hash = '#/builder/certifications';
  var params = [];
  if (certId) params.push('cert=' + encodeURIComponent(String(certId)));
  if (questionId) params.push('question=' + encodeURIComponent(String(questionId)));
  if (params.length) hash += '?' + params.join('&');
  return hash;
}

function certReportBuilderLink_(todo) {
  if (!todo || String(todo.kind || '') !== 'cert_report') return '';
  return certBuilderHash_(todo.certId || '', todo.questionId || '');
}

function canonicalCertReportReason_(raw) {
  var text = String(raw || '').trim().toLowerCase();
  var i;
  for (i = 0; i < CERT_REPORT_REASONS.length; i++) {
    if (CERT_REPORT_REASONS[i].toLowerCase() === text) return CERT_REPORT_REASONS[i];
  }
  if (text === 'irrelevant') return CERT_REPORT_REASONS[0];
  if (text === 'answer_changed' || text === 'answer changed') return CERT_REPORT_REASONS[1];
  if (text === 'other') return CERT_REPORT_REASONS[2];
  throw fail_('Choose why you are reporting this question.', 'bad-request');
}

function certReportsFor_(certId) {
  ensureCertSheets_();
  return rowsToObjects_(getSheet_('CertReports')).filter(function (row) {
    return String(row.cert_id) === String(certId);
  });
}

function publicCertReport_(row) {
  var status = String(row.status || 'open').toLowerCase() === 'resolved' ? 'resolved' : 'open';
  return {
    reportId: String(row.report_id || ''),
    certId: String(row.cert_id || ''),
    certName: String(row.cert_name || ''),
    questionId: String(row.question_id || ''),
    question: String(row.question_text || ''),
    answer: String(row.answer_key || ''),
    reason: String(row.reason || ''),
    details: String(row.details || ''),
    reporterEmail: String(row.reporter_email || ''),
    reporterName: String(row.reporter_name || ''),
    store: String(row.store || ''),
    createdAt: String(row.created_at || ''),
    status: status,
    resolvedBy: String(row.resolved_by || ''),
    resolvedAt: String(row.resolved_at || ''),
    todoId: String(row.todo_id || '')
  };
}

function findCertReport_(reportId) {
  ensureCertSheets_();
  var id = String(reportId || '').trim();
  if (!id) throw fail_('Report id is required.', 'bad-request');
  var found = null;
  rowsToObjects_(getSheet_('CertReports')).forEach(function (row) {
    if (String(row.report_id) === id) found = row;
  });
  if (!found) throw fail_('That report was not found.', 'not-found');
  return found;
}

function reportCertQuestion_(body, user) {
  ensureCertSheets_();
  var session = findCertSession_(body.sessionId);
  requireCapabilityAtStore_(user, session.store, 'certs');
  var questionId = String(body.questionId || '').trim();
  var questions = questionsForSession_(session);
  var question = null;
  questions.forEach(function (item) {
    if (String(item.questionId) === questionId) question = item;
  });
  if (!question) throw fail_('That question is not on this certification.', 'not-found');
  var reason = canonicalCertReportReason_(body.reason);
  var details = String(body.details || '').trim();
  if (!details) throw fail_('Add a few details so an admin knows what to look at.', 'bad-request');
  if (details.length > 2000) throw fail_('Those details are too long.', 'bad-request');
  var reportId = Utilities.getUuid();
  var todoId = Utilities.getUuid();
  var title = 'Review reported question: ' + String(session.cert_name || 'Certification');
  var link = certBuilderHash_(session.cert_id, question.questionId);
  var answerOnFile = String(question.answer || '').trim();
  var todoDetails = 'Reason: ' + reason +
    '\nDetails: ' + details +
    '\nQuestion: ' + String(question.question || '') +
    '\nAnswer on file: ' + (answerOnFile || '(blank)') +
    '\nOpen this question in the certification builder: ' + link;
  appendRowByHeaders_(getSheet_('CertReports'), {
    report_id: reportId,
    cert_id: String(session.cert_id || ''),
    cert_name: String(session.cert_name || ''),
    question_id: question.questionId,
    question_text: String(question.question || ''),
    answer_key: String(question.answer || ''),
    reason: reason,
    details: details,
    reporter_email: String(user.email || ''),
    reporter_name: String(user.name || ''),
    store: String(session.store || ''),
    created_at: now_().toISOString(),
    status: 'open',
    resolved_by: '',
    resolved_at: '',
    todo_id: todoId
  });
  var certCreator = todoCreatorStamp_(user);
  appendRowByHeaders_(getSheet_('Todos'), {
    todoId: todoId,
    auditId: '',
    questionId: question.questionId,
    title: title,
    details: todoDetails,
    assignedTo: '',
    assignedBy: certCreator.assignedBy,
    store: String(session.store || ''),
    dueDate: certToday_(),
    due_date_locked: false,
    status: 'todo',
    mediaUrls: '',
    createdAt: certCreator.createdAt,
    created_by: certCreator.created_by,
    created_by_name: certCreator.created_by_name,
    completedAt: '',
    lastDueDateChange: '',
    kind: 'cert_report',
    assignedRole: 'admin',
    reportId: reportId,
    certId: String(session.cert_id || '')
  });
  return {
    ok: true,
    reportId: reportId,
    todoId: todoId,
    builderLink: link
  };
}

function resolveReportForCompletedTodo_(todo, user) {
  if (!todo || String(todo.kind || '') !== 'cert_report') return;
  var reportId = String(todo.reportId || '').trim();
  if (!reportId) return;
  ensureCertSheets_();
  var found = null;
  rowsToObjects_(getSheet_('CertReports')).forEach(function (row) {
    if (String(row.report_id) === reportId) found = row;
  });
  if (!found || String(found.status || '').toLowerCase() === 'resolved') return;
  writeSheetFields_('CertReports', 'report_id', found.report_id, {
    status: 'resolved',
    resolved_by: String(user && user.email || ''),
    resolved_at: now_().toISOString()
  });
}

function reopenReportForOpenTodo_(todo) {
  if (!todo || String(todo.kind || '') !== 'cert_report') return;
  var reportId = String(todo.reportId || '').trim();
  if (!reportId) return;
  if (!SpreadsheetApp.getActiveSpreadsheet().getSheetByName('CertReports')) return;
  var found = null;
  rowsToObjects_(getSheet_('CertReports')).forEach(function (row) {
    if (String(row.report_id) === reportId) found = row;
  });
  if (!found || String(found.status || '').toLowerCase() !== 'resolved') return;
  writeSheetFields_('CertReports', 'report_id', found.report_id, {
    status: 'open',
    resolved_by: '',
    resolved_at: ''
  });
}

function resolveCertReport_(body, admin) {
  var report = findCertReport_(body.reportId);
  if (String(report.status || '').toLowerCase() !== 'resolved') {
    writeSheetFields_('CertReports', 'report_id', report.report_id, {
      status: 'resolved',
      resolved_by: String(admin.email || ''),
      resolved_at: now_().toISOString()
    });
  }
  var todoId = String(report.todo_id || '').trim();
  if (todoId) {
    try {
      var todo = findTodo_(todoId);
      if (canonicalTodoStatus_(todo.status) !== 'complete') writeTodoStatus_(todo, admin, 'complete');
    } catch (err) {}
  }
  return listCertBuilder_(admin);
}

function deleteCertSession_(body, user) {
  if (!isAdmin_(user)) throw fail_('Only an admin can do that.', 'forbidden');
  ensureCertSheets_();
  var session = findCertSession_(body.sessionId);
  var sessionId = String(session.session_id);
  deleteRowsWhere_('CertAnswers', 'session_id', session.session_id);
  deleteRowsWhere_('CertSessions', 'session_id', session.session_id);
  // The list is built in this same locked call. The page paints it directly
  // and does not start a second listCertHome while the sheet is still settling.
  var home = listCertHome_(user);
  home.sessionId = sessionId;
  return home;
}

function deleteCertReport_(body, user) {
  if (!isAdmin_(user)) throw fail_('Only an admin can do that.', 'forbidden');
  var report = findCertReport_(body.reportId);
  var todoId = String(report.todo_id || '').trim();
  deleteRowsWhere_('CertReports', 'report_id', report.report_id);
  if (todoId && SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Todos')) {
    deleteRowsWhere_('Todos', 'todoId', todoId);
  }
  return { ok: true, reportId: String(report.report_id) };
}

// --- repeating tasks and scheduled audits ---

var SCHEDULE_HEADERS = [
  'schedule_id', 'kind', 'title', 'details', 'template_id', 'stores', 'assignee_email',
  'frequency', 'weekday', 'month_day', 'due_in_days', 'active', 'start_date',
  'next_run_date', 'last_generated_date', 'created_by', 'created_at', 'updated_at',
  'due_date_locked', 'people_mode'
];

function ensureSchedulesSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Schedules');
  if (SCHEMA_READONLY_) return sheet || null;
  if (!sheet) {
    sheet = ss.insertSheet('Schedules');
    sheet.appendRow(SCHEDULE_HEADERS);
  }
  SCHEDULE_HEADERS.forEach(function (header) { ensureColumn_(sheet, header); });
  return sheet;
}

function scheduleStores_(raw) {
  var parts = String(raw || '').split(/[,|;]+/).map(function (p) { return String(p || '').trim().toUpperCase(); }).filter(Boolean);
  var uniq = [];
  parts.forEach(function (code) {
    if (uniq.indexOf(code) === -1) uniq.push(assertPhysicalStore_(code));
  });
  if (!uniq.length) throw fail_('Pick at least one store.', 'bad-request');
  return uniq;
}

function assertEditorCoversStores_(user, stores) {
  if (isAdmin_(user)) return stores;
  stores.forEach(function (code) { requireCapabilityAtStore_(user, code, 'todos'); });
  return stores;
}

function editorCanSeeSchedule_(row, user) {
  if (isAdmin_(user)) return true;
  var stores = String(row.stores || '').split(',').filter(Boolean);
  if (!stores.length) return false;
  for (var i = 0; i < stores.length; i++) {
    if (!userHasCapabilityAtStore_(user, stores[i], 'todos')) return false;
  }
  return true;
}

function findSchedule_(scheduleId) {
  var id = String(scheduleId || '').trim();
  if (!id) throw fail_('Schedule id is required.', 'bad-request');
  ensureSchedulesSheet_();
  var found = null;
  rowsToObjects_(getSheet_('Schedules')).forEach(function (row) {
    if (String(row.schedule_id) === id) found = row;
  });
  if (!found) throw fail_('That schedule was not found.', 'not-found');
  return found;
}

function requireScheduleAccess_(row, user) {
  if (!editorCanSeeSchedule_(row, user)) throw fail_('That schedule is outside your stores.', 'forbidden');
  return row;
}

function daysInMonth_(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function calendarKey_(year, month, day) {
  var mm = (month < 10 ? '0' : '') + month;
  var dd = (day < 10 ? '0' : '') + day;
  return { y: year, m: month, d: day, key: year + '-' + mm + '-' + dd, tz: getScriptTimeZone_() };
}

function monthlyParts_(year, month, monthDay) {
  var last = daysInMonth_(year, month);
  var day = String(monthDay) === 'last' ? last : Number(monthDay);
  if (!day || day < 1) day = 1;
  if (day > last) day = last;
  return calendarKey_(year, month, day);
}

function nextMonthlyOnOrAfter_(fromParts, monthDay) {
  var candidate = monthlyParts_(fromParts.y, fromParts.m, monthDay);
  if (candidate.key < fromParts.key) {
    var year = fromParts.m === 12 ? fromParts.y + 1 : fromParts.y;
    var month = fromParts.m === 12 ? 1 : fromParts.m + 1;
    candidate = monthlyParts_(year, month, monthDay);
  }
  return candidate;
}

function advanceMonthly_(runParts, monthDay) {
  var year = runParts.m === 12 ? runParts.y + 1 : runParts.y;
  var month = runParts.m === 12 ? 1 : runParts.m + 1;
  return monthlyParts_(year, month, monthDay);
}

function nextWeeklyOnOrAfter_(fromParts, weekday) {
  var current = new Date(Date.UTC(fromParts.y, fromParts.m - 1, fromParts.d));
  var delta = (Number(weekday) - current.getUTCDay() + 7) % 7;
  return addCalendarDaysKey_(fromParts, delta);
}

function nextRunOnOrAfter_(spec, fromParts) {
  var frequency = String(spec.frequency || '');
  if (frequency === 'daily' || frequency === 'once') return fromParts;
  if (frequency === 'weekly') return nextWeeklyOnOrAfter_(fromParts, spec.weekday);
  if (frequency === 'monthly') return nextMonthlyOnOrAfter_(fromParts, spec.monthDay);
  throw fail_('Pick daily, weekly, monthly, or one-time.', 'bad-request');
}

function advanceRun_(spec, runParts) {
  if (String(spec.frequency) === 'daily') return addCalendarDaysKey_(runParts, 1);
  if (String(spec.frequency) === 'weekly') return addCalendarDaysKey_(runParts, 7);
  if (String(spec.frequency) === 'monthly') return advanceMonthly_(runParts, spec.monthDay);
  return null;
}

function normalizeScheduleSpec_(body) {
  var kind = String(body.kind || 'task').toLowerCase();
  if (kind !== 'task' && kind !== 'audit') throw fail_('Pick a task or a scheduled audit.', 'bad-request');
  var frequency = String(body.frequency || '').toLowerCase();
  if (frequency === 'one-time' || frequency === 'onetime') frequency = 'once';
  if (['once', 'daily', 'weekly', 'monthly'].indexOf(frequency) === -1) {
    throw fail_('Pick one-time, daily, weekly, or monthly.', 'bad-request');
  }
  var weekday = '';
  if (frequency === 'weekly') {
    weekday = String(body.weekday == null ? '' : body.weekday);
    if (!/^[0-6]$/.test(weekday)) throw fail_('Pick a day of the week.', 'bad-request');
  }
  var monthDay = '';
  if (frequency === 'monthly') {
    monthDay = String(body.monthDay || body.month_day || '').toLowerCase();
    if (monthDay !== 'last' && !/^([1-9]|1[0-9]|2[0-8])$/.test(monthDay)) {
      throw fail_('Pick a day from 1 to 28, or the last day of the month.', 'bad-request');
    }
  }
  var dueIn = Number(body.dueInDays);
  if (!isFinite(dueIn) || dueIn < 0 || dueIn > 90) dueIn = 0;
  dueIn = Math.floor(dueIn);
  var title = String(body.title || '').trim();
  var templateId = String(body.templateId || '').trim();
  if (kind === 'task' && !title) throw fail_('Task title is required.', 'bad-request');
  if (kind === 'audit' && !templateId) throw fail_('Pick a checklist.', 'bad-request');
  var stores = assertEditorCoversStores_({ role: 'admin', store: 'ALL' }, scheduleStores_(Array.isArray(body.stores) ? body.stores.join(',') : body.stores));
  var assigneeRaw = body.assignees != null ? body.assignees : (body.assigneeEmail || body.assignedTo || '');
  var peopleMode = String(body.peopleMode || body.people_mode || 'anyone').toLowerCase();
  if (peopleMode !== 'everyone') peopleMode = 'anyone';
  return {
    kind: kind,
    title: title,
    details: String(body.details || '').trim(),
    templateId: templateId,
    stores: stores,
    assigneeEmail: splitTodoList_(assigneeRaw).join(','),
    frequency: frequency,
    weekday: weekday,
    monthDay: monthDay,
    dueInDays: dueIn,
    active: !(body.active === false || String(body.active).toLowerCase() === 'false'),
    startDate: String(body.startDate || '').trim(),
    dueDateLocked: dueDateLockedFromBody_(body),
    peopleMode: peopleMode
  };
}

function assertScheduleAssignees_(raw, stores) {
  var emails = splitTodoList_(raw);
  var saved = [];
  emails.forEach(function (email) {
    var kept = '';
    stores.forEach(function (code) {
      kept = assertAssigneeEligibleForStore_(email, code);
    });
    if (kept && saved.indexOf(kept) === -1) saved.push(kept);
  });
  return saved.join(',');
}

function scheduleAssigneesForStore_(row, store) {
  var kept = [];
  splitTodoList_(row && row.assignee_email).forEach(function (email) {
    try {
      var next = assertAssigneeEligibleForStore_(email, store);
      if (next && kept.indexOf(next) === -1) kept.push(next);
    } catch (err) {}
  });
  return kept;
}

function ordinalDay_(n) {
  var v = Number(n);
  var teen = v % 100;
  if (teen >= 11 && teen <= 13) return v + 'th';
  var last = v % 10;
  if (last === 1) return v + 'st';
  if (last === 2) return v + 'nd';
  if (last === 3) return v + 'rd';
  return v + 'th';
}

function scheduleIsComplete_(row) {
  return String(row.frequency || '') === 'once' &&
    !isTruthyActive_(row.active) &&
    !!parseDueCalendarDay_(row.last_generated_date);
}

function scheduleSummary_(row) {
  var frequency = String(row.frequency || '');
  var when = 'One-time';
  if (frequency === 'daily') when = 'Every day';
  else if (frequency === 'weekly') {
    var names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    when = 'Weekly on ' + (names[Number(row.weekday)] || 'a chosen day');
  } else if (frequency === 'monthly') {
    when = String(row.month_day) === 'last' ? 'Monthly on the last day' : ('Monthly on the ' + ordinalDay_(row.month_day));
  }
  if (scheduleIsComplete_(row)) when = 'Complete · ' + when;
  else if (!isTruthyActive_(row.active)) when = 'Paused · ' + when;
  var next = parseDueCalendarDay_(row.next_run_date);
  return when + ' · ' + String(row.stores || '') + (next ? (' · Next: ' + formatDueLabel_(next)) : '');
}

function publicSchedule_(row) {
  return {
    scheduleId: String(row.schedule_id || ''),
    kind: String(row.kind || 'task'),
    title: String(row.title || ''),
    details: String(row.details || ''),
    templateId: String(row.template_id || ''),
    stores: String(row.stores || '').split(',').filter(Boolean),
    assigneeEmail: String(row.assignee_email || ''),
    assigneeName: scheduleAssigneeNames_(row.assignee_email),
    frequency: String(row.frequency || 'once'),
    weekday: String(row.weekday || ''),
    monthDay: String(row.month_day || ''),
    dueInDays: Number(row.due_in_days) || 0,
    dueDateLocked: todoDueDateLocked_(row),
    due_date_locked: todoDueDateLocked_(row),
    peopleMode: String(row.people_mode || 'anyone') === 'everyone' ? 'everyone' : 'anyone',
    active: isTruthyActive_(row.active),
    completed: scheduleIsComplete_(row),
    startDate: String(row.start_date || ''),
    nextRunDate: String(row.next_run_date || ''),
    lastGeneratedDate: String(row.last_generated_date || ''),
    summary: scheduleSummary_(row)
  };
}

function scheduleAssigneeNames_(raw) {
  var emails = splitTodoList_(raw);
  if (!emails.length) return '';
  return emails.map(function (email) { return displayPersonName_(email, ''); }).join(', ');
}

function writeScheduleFields_(scheduleId, fields) {
  var info = sheetIndex_(getSheet_('Schedules'));
  for (var i = 1; i < info.data.length; i++) {
    if (String(info.data[i][info.map.schedule_id]) !== String(scheduleId)) continue;
    Object.keys(fields).forEach(function (name) {
      if (info.map[name] == null) {
        ensureColumn_(info.sheet, name);
        info = sheetIndex_(info.sheet);
      }
      writeCell_(info, i, name, fields[name]);
    });
    return;
  }
  throw fail_('That schedule was not found.', 'not-found');
}

function listSchedules_(user) {
  var scheduleSheet = ensureSchedulesSheet_();
  var rows = (scheduleSheet ? rowsToObjects_(scheduleSheet) : []).filter(function (row) {
    return editorCanSeeSchedule_(row, user);
  }).map(publicSchedule_);
  rows.sort(function (a, b) {
    if (a.nextRunDate === b.nextRunDate) return a.title.localeCompare(b.title);
    return a.nextRunDate < b.nextRunDate ? -1 : 1;
  });
  var storeCodes = isAdmin_(user) ? PHYSICAL_STORE_CODES.slice() : listMyStores_(user).map(function (s) { return s.code; });
  var templates = [];
  var seen = {};
  listTemplates().forEach(function (template) {
    storeCodes.forEach(function (code) {
      if (seen[template.templateId]) return;
      if (templateAppliesToStore_(template, code)) {
        seen[template.templateId] = true;
        templates.push({ templateId: String(template.templateId), name: String(template.name || ''), appliesTo: String(template.appliesTo || 'ALL') });
      }
    });
  });
  var people = [];
  var peopleSeen = {};
  storeCodes.forEach(function (code) {
    listEligibleAssigneesForStore_(code).forEach(function (person) {
      var key = normalizeEmailKey_(person.email);
      if (peopleSeen[key]) return;
      peopleSeen[key] = true;
      people.push({ email: person.email, name: person.name || person.email });
    });
  });
  return {
    ok: true,
    schedules: rows,
    stores: storeCodes.map(function (code) { return { code: code, label: PHYSICAL_STORE_LABELS[code] || code }; }),
    templates: templates,
    assignees: people
  };
}

function saveSchedule_(body, user) {
  var spec = normalizeScheduleSpec_(body);
  assertEditorCoversStores_(user, spec.stores);
  if (spec.kind === 'audit') {
    var template = findTemplateById_(spec.templateId);
    spec.stores.forEach(function (code) {
      if (!templateAppliesToStore_(template, code)) {
        throw fail_('That checklist does not apply to ' + code + '.', 'bad-store');
      }
    });
    if (!spec.title) spec.title = String(template.name || 'Scheduled audit');
  }
  var assignee = spec.assigneeEmail ? assertScheduleAssignees_(spec.assigneeEmail, spec.stores) : '';
  var start = parseDueCalendarDay_(spec.startDate) || calendarTodayParts_();
  var next = nextRunOnOrAfter_(spec, start);
  var nowIso = now_().toISOString();
  var scheduleId = String(body.scheduleId || '').trim();
  if (!scheduleId) {
    scheduleId = Utilities.getUuid();
    appendRowByHeaders_(ensureSchedulesSheet_(), {
      schedule_id: scheduleId,
      kind: spec.kind,
      title: spec.title,
      details: spec.details,
      template_id: spec.templateId,
      stores: spec.stores.join(','),
      assignee_email: assignee,
      frequency: spec.frequency,
      weekday: spec.weekday,
      month_day: spec.monthDay,
      due_in_days: spec.dueInDays,
      due_date_locked: spec.dueDateLocked ? 'true' : 'false',
      people_mode: spec.peopleMode,
      active: spec.active ? 'true' : 'false',
      start_date: start.key,
      next_run_date: next.key,
      last_generated_date: '',
      created_by: user.email,
      created_at: nowIso,
      updated_at: nowIso
    });
  } else {
    var existing = requireScheduleAccess_(findSchedule_(scheduleId), user);
    var last = parseDueCalendarDay_(existing.last_generated_date);
    if (last && next.key <= last.key) next = advanceRun_(spec, last) || next;
    var wasComplete = scheduleIsComplete_(existing);
    var sameStart = String(existing.start_date || '') === start.key;
    var keepComplete = wasComplete && spec.frequency === 'once' && sameStart;
    var fields = {
      kind: spec.kind,
      title: spec.title,
      details: spec.details,
      template_id: spec.templateId,
      stores: spec.stores.join(','),
      assignee_email: assignee,
      frequency: spec.frequency,
      weekday: spec.weekday,
      month_day: spec.monthDay,
      due_in_days: spec.dueInDays,
      due_date_locked: spec.dueDateLocked ? 'true' : 'false',
      people_mode: spec.peopleMode,
      active: keepComplete ? 'false' : (wasComplete ? 'true' : (spec.active ? 'true' : 'false')),
      start_date: start.key,
      next_run_date: keepComplete ? (existing.next_run_date || next.key) : next.key,
      updated_at: nowIso
    };
    if (wasComplete && !keepComplete) fields.last_generated_date = '';
    writeScheduleFields_(scheduleId, fields);
  }
  return listSchedules_(user);
}

function setScheduleActive_(body, user) {
  var row = requireScheduleAccess_(findSchedule_(body.scheduleId), user);
  var active = !(body.active === false || String(body.active).toLowerCase() === 'false');
  writeScheduleFields_(row.schedule_id, { active: active ? 'true' : 'false', updated_at: now_().toISOString() });
  return listSchedules_(user);
}

function deleteSchedule_(body, user) {
  var row = requireScheduleAccess_(findSchedule_(body.scheduleId), user);
  var sheet = getSheet_('Schedules');
  var data = sheet.getDataRange().getValues();
  var headers = trimHeaders_(data[0] || []);
  var col = headers.indexOf('schedule_id');
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][col]) === String(row.schedule_id)) deleteSheetRow_(sheet, i + 1);
  }
  return listSchedules_(user);
}

function occurrenceKey_(scheduleId, runKey, store, extra) {
  var key = String(scheduleId) + '|' + runKey + '|' + store;
  if (extra) key += '|' + String(extra).toLowerCase();
  return key;
}

function scheduleOccurrenceExists_(key) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Todos');
  if (!sheet) return false;
  var data = sheet.getDataRange().getValues();
  if (!data || !data.length) return false;
  var col = trimHeaders_(data[0]).indexOf('occurrenceKey');
  if (col < 0) return false;
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][col]) === key) return true;
  }
  return false;
}

function createScheduledTodo_(schedule, store, runParts, assignee, extraKey) {
  var key = occurrenceKey_(schedule.schedule_id, runParts.key, store, extraKey);
  if (scheduleOccurrenceExists_(key)) return null;
  var due = addCalendarDaysKey_(runParts, Number(schedule.due_in_days) || 0);
  var todoId = Utilities.getUuid();
  var kind = String(schedule.kind || 'task');
  var scheduledCreator = scheduledTodoCreatorStamp_(schedule);
  var locked = todoDueDateLocked_(schedule);
  appendRowByHeaders_(getSheet_('Todos'), {
    todoId: todoId,
    auditId: '',
    questionId: '',
    title: String(schedule.title || 'Scheduled task'),
    details: String(schedule.details || ''),
    assignedTo: assignee,
    assignedBy: scheduledCreator.assignedBy,
    store: store,
    dueDate: due.key,
    dueTime: resolveTodoDueTime_(schedule.due_time || schedule.dueTime),
    due_date_locked: locked,
    status: 'todo',
    mediaUrls: '',
    createdAt: scheduledCreator.createdAt,
    created_by: scheduledCreator.created_by,
    created_by_name: scheduledCreator.created_by_name,
    completedAt: '',
    lastDueDateChange: '',
    scheduleId: String(schedule.schedule_id),
    kind: kind,
    templateId: String(schedule.template_id || ''),
    occurrenceKey: key
  });
  return {
    todoId: todoId,
    title: String(schedule.title || 'Scheduled task'),
    details: String(schedule.details || ''),
    assignedTo: assignee,
    store: store,
    dueDate: due.key,
    dueTime: resolveTodoDueTime_(schedule.due_time || schedule.dueTime),
    due_date_locked: locked,
    mediaUrls: ''
  };
}

function generateScheduleRun_(row, runParts) {
  var stores = String(row.stores || '').split(',').filter(Boolean);
  var made = [];
  var skipped = 0;
  stores.forEach(function (store) {
    var assignees = scheduleAssigneesForStore_(row, store);
    var everyone = String(row.people_mode || '') === 'everyone' && assignees.length > 1;
    if (everyone) {
      assignees.forEach(function (email) {
        var item = createScheduledTodo_(row, store, runParts, email, email);
        if (item) made.push(item);
        else skipped++;
      });
      return;
    }
    var item = createScheduledTodo_(row, store, runParts, assignees.join(','));
    if (item) made.push(item);
    else skipped++;
  });
  if (made.length) {
    var byStore = {};
    made.forEach(function (item) {
      if (!byStore[item.store]) byStore[item.store] = [];
      byStore[item.store].push(item);
    });
    Object.keys(byStore).forEach(function (store) {
      notifyAssignmentDigests_(byStore[store], store);
    });
  }
  return { made: made, skipped: skipped };
}

function generateDueSchedules_(user, onlyId) {
  ensureSchedulesSheet_();
  var today = calendarTodayParts_();
  var created = [];
  var skipped = 0;
  var wanted = String(onlyId || '').trim();
  var matched = false;
  var alreadyDone = false;
  var alreadyPresent = false;
  var restored = false;
  var nextRunDate = '';
  var rows = rowsToObjects_(getSheet_('Schedules'));
  rows.forEach(function (row) {
    if (wanted && String(row.schedule_id) !== wanted) return;
    matched = true;
    if (user && !editorCanSeeSchedule_(row, user)) {
      if (wanted) throw fail_('That schedule is outside your stores.', 'forbidden');
      return;
    }
    if (!isTruthyActive_(row.active)) {
      if (wanted && scheduleIsComplete_(row)) alreadyDone = true;
      return;
    }
    var spec = {
      frequency: String(row.frequency || ''),
      weekday: row.weekday,
      monthDay: String(row.month_day || '')
    };
    var next = parseDueCalendarDay_(row.next_run_date);
    var guard = 0;
    while (next && daysFromToCalendar_(today, next) <= 0 && guard < 36) {
      guard++;
      var run = generateScheduleRun_(row, next);
      skipped += run.skipped;
      if (run.skipped && !run.made.length && wanted) alreadyPresent = true;
      if (run.made.length) created = created.concat(run.made);
      var fields = { last_generated_date: next.key, updated_at: now_().toISOString() };
      if (spec.frequency === 'once') {
        fields.active = 'false';
        writeScheduleFields_(row.schedule_id, fields);
        if (wanted) alreadyDone = true;
        break;
      }
      next = advanceRun_(spec, next);
      fields.next_run_date = next ? next.key : '';
      writeScheduleFields_(row.schedule_id, fields);
      row.last_generated_date = fields.last_generated_date;
      row.next_run_date = fields.next_run_date;
    }
    if (wanted && next) nextRunDate = next.key;
    // Generate now can restore this period after the auto-created task was deleted.
    // The daily reminder still leaves a deleted occurrence alone.
    if (wanted && !created.length) {
      var last = parseDueCalendarDay_(row.last_generated_date);
      if (last && daysFromToCalendar_(today, last) <= 0) {
        var missing = generateScheduleRun_(row, last);
        skipped += missing.skipped;
        if (missing.made.length) {
          created = created.concat(missing.made);
          restored = true;
        } else if (missing.skipped) {
          alreadyPresent = true;
        }
      }
    }
  });
  if (wanted && !matched) throw fail_('That schedule was not found.', 'not-found');
  return {
    ok: true,
    created: created.length,
    skipped: skipped,
    today: today.key,
    alreadyDone: alreadyDone && !created.length,
    alreadyPresent: alreadyPresent && !created.length,
    restored: restored && created.length > 0,
    nextRunDate: nextRunDate
  };
}

function generateSchedules_(body, user) {
  return generateDueSchedules_(user, body && body.scheduleId);
}

// --- reported problems and equipment ---

var ISSUE_HEADERS = [
  'id', 'created_at', 'reported_by', 'reported_by_name', 'store', 'title', 'description',
  'category', 'urgency', 'equipment_id', 'equipment_name', 'photo_url', 'status',
  'resolved_at', 'resolved_by', 'linked_todo_id', 'resolution_notes'
];
var EQUIPMENT_HEADERS = ['id', 'store', 'name', 'location', 'notes', 'active', 'created_at'];
var ISSUE_CATEGORIES = ['Equipment', 'Maintenance', 'Safety', 'Cleanliness', 'Other'];
var ISSUE_URGENCIES = ['Low', 'Medium', 'High'];
var ISSUE_STATUSES = ['open', 'in_progress', 'resolved'];

function ensureIssuesSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Issues');
  if (!sheet && SCHEMA_READONLY_) return null;
  if (!sheet) {
    sheet = ss.insertSheet('Issues');
    sheet.appendRow(ISSUE_HEADERS);
  }
  if (SCHEMA_READONLY_) return sheet;
  ISSUE_HEADERS.forEach(function (header) { ensureColumn_(sheet, header); });
  return sheet;
}

function ensureEquipmentSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Equipment');
  if (SCHEMA_READONLY_) return sheet || null;
  if (!sheet) {
    sheet = ss.insertSheet('Equipment');
    sheet.appendRow(EQUIPMENT_HEADERS);
  }
  EQUIPMENT_HEADERS.forEach(function (header) { ensureColumn_(sheet, header); });
  return sheet;
}

function issueStoreCodes_(user) {
  if (isAdmin_(user)) return PHYSICAL_STORE_CODES.slice();
  return PHYSICAL_STORE_CODES.filter(function (code) { return canReportIssueAt_(user, code); });
}

function userCanSeeStore_(user, store) {
  if (isAdmin_(user)) return true;
  return userCanAccessStore_(user, store);
}

function canonicalIssueCategory_(raw) {
  var text = String(raw || '').trim().toLowerCase();
  for (var i = 0; i < ISSUE_CATEGORIES.length; i++) {
    if (ISSUE_CATEGORIES[i].toLowerCase() === text) return ISSUE_CATEGORIES[i];
  }
  throw fail_('Pick a category: Equipment, Maintenance, Safety, Cleanliness, or Other.', 'bad-request');
}

function canonicalIssueUrgency_(raw) {
  var text = String(raw || '').trim().toLowerCase();
  for (var i = 0; i < ISSUE_URGENCIES.length; i++) {
    if (ISSUE_URGENCIES[i].toLowerCase() === text) return ISSUE_URGENCIES[i];
  }
  throw fail_('Pick an urgency: Low, Medium, or High.', 'bad-request');
}

function canonicalIssueStatus_(raw) {
  var text = String(raw || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (text === 'inprogress') text = 'in_progress';
  if (ISSUE_STATUSES.indexOf(text) === -1) throw fail_('Pick Open, In progress, or Resolved.', 'bad-request');
  return text;
}

function clipText_(value, max, label) {
  var text = String(value || '').trim();
  if (text.length > max) throw fail_(label + ' is too long.', 'bad-request');
  return text;
}

function findSheetRow_(sheetName, idHeader, id) {
  var wanted = String(id || '').trim();
  if (!wanted) throw fail_('That id is required.', 'bad-request');
  var rows = rowsToObjects_(getSheet_(sheetName));
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][idHeader]) === wanted) return rows[i];
  }
  return null;
}

function writeSheetFields_(sheetName, idHeader, id, fields) {
  var info = sheetIndex_(getSheet_(sheetName));
  for (var i = 1; i < info.data.length; i++) {
    if (String(info.data[i][info.map[idHeader]]) !== String(id)) continue;
    Object.keys(fields).forEach(function (name) {
      if (info.map[name] == null) {
        ensureColumn_(info.sheet, name);
        info = sheetIndex_(info.sheet);
      }
      writeCell_(info, i, name, fields[name]);
    });
    return;
  }
  throw fail_('That record was not found.', 'not-found');
}

function parseIssueObjectKey_(key) {
  var s = String(key || '');
  if (!s || s.indexOf('..') !== -1 || s.charAt(0) === '/') return null;
  var match = /^issues\/(WPR|CPR|WZ|SPZ)\/[A-Za-z0-9_-]{8,80}\/[A-Za-z0-9._-]{1,80}$/.exec(s);
  if (!match) return null;
  return { store: match[1], key: s };
}

function signIssuePhoto_(body, user) {
  var store = assertPhysicalStore_(body.store);
  if (!canReportIssueAt_(user, store)) throw fail_('Your account cannot do that at ' + store + '.', 'forbidden');
  var cfg = getB2Config_(user);
  var mime = assertAllowedMediaMime_(body.mimeType, body.byteLength);
  if (mime.indexOf('image/') !== 0) throw fail_('Please choose a photo.', 'bad-media');
  var uploadKey = String(body.clientUploadId || '').trim();
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(uploadKey)) throw fail_('Upload id is required.', 'bad-request');
  var objectKey = 'issues/' + store + '/' + uploadKey + '/' + sanitizeMediaFileName_(body.fileName);
  if (!parseIssueObjectKey_(objectKey)) throw fail_('Could not name that photo safely.', 'bad-media');
  var dates = amzDates_(now_());
  var host = cfg.bucket + '.' + cfg.endpoint;
  var signed = buildPresignedUrl_({
    method: 'PUT',
    host: host,
    canonicalUri: canonicalUriForKey_(objectKey),
    region: cfg.region,
    accessKeyId: cfg.keyId,
    secretAccessKey: cfg.appKey,
    expiresSeconds: MEDIA_PUT_SECONDS,
    amzDate: dates.amzDate,
    dateStamp: dates.dateStamp,
    contentType: mime
  });
  return {
    ok: true,
    objectKey: objectKey,
    uploadUrl: signed.url,
    method: 'PUT',
    headers: { 'Content-Type': mime },
    expiresIn: MEDIA_PUT_SECONDS
  };
}

function linkedTodoSummary_(todoId) {
  var id = String(todoId || '').trim();
  if (!id) return null;
  var rows = rowsToObjects_(getSheet_('Todos'));
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].todoId) !== id) continue;
    return {
      todoId: id,
      title: String(rows[i].title || ''),
      assignedTo: String(rows[i].assignedTo || ''),
      dueDate: (function () {
        var due = parseDueCalendarDay_(rows[i].dueDate);
        return due ? due.key : '';
      })(),
      due_date_locked: todoDueDateLocked_(rows[i]),
      status: canonicalTodoStatus_(rows[i].status) || 'todo'
    };
  }
  return { todoId: id, title: '', assignedTo: '', dueDate: '', due_date_locked: false, status: '' };
}

function publicIssue_(row) {
  return {
    issueId: String(row.id || ''),
    createdAt: String(row.created_at || ''),
    reportedBy: String(row.reported_by || ''),
    reportedByName: displayPersonName_(row.reported_by, row.reported_by_name),
    store: String(row.store || ''),
    title: String(row.title || ''),
    description: String(row.description || ''),
    category: String(row.category || ''),
    urgency: String(row.urgency || ''),
    equipmentId: String(row.equipment_id || ''),
    equipmentName: String(row.equipment_name || ''),
    photoUrl: String(row.photo_url || ''),
    status: String(row.status || 'open'),
    resolvedAt: String(row.resolved_at || ''),
    resolvedBy: String(row.resolved_by || ''),
    linkedTodoId: String(row.linked_todo_id || ''),
    linkedTodo: linkedTodoSummary_(row.linked_todo_id),
    resolutionNotes: String(row.resolution_notes || '')
  };
}

function publicEquipment_(row) {
  return {
    equipmentId: String(row.id || ''),
    store: String(row.store || ''),
    name: String(row.name || ''),
    location: String(row.location || ''),
    notes: String(row.notes || ''),
    active: isTruthyActive_(row.active),
    createdAt: String(row.created_at || '')
  };
}

function issueAssignees_(storeCodes) {
  var people = [];
  storeCodes.forEach(function (code) {
    listEligibleAssigneesForStore_(code).forEach(function (person) {
      var key = normalizeEmailKey_(person.email);
      var found = null;
      people.forEach(function (item) {
        if (normalizeEmailKey_(item.email) === key) found = item;
      });
      if (!found) {
        people.push({ email: person.email, name: person.name || person.email, stores: [code] });
      } else if (found.stores.indexOf(code) === -1) {
        found.stores.push(code);
      }
    });
  });
  people.sort(function (a, b) { return a.name.localeCompare(b.name); });
  return people;
}

function listIssues_(body, user) {
  ensureIssuesSheet_();
  ensureEquipmentSheet_();
  var allowed = issueStoreCodes_(user);
  if (!isAdmin_(user) && !allowed.length) throw fail_('Your account cannot do that.', 'forbidden');
  var storeFilter = String(body.store || '').trim().toUpperCase();
  if (storeFilter && storeFilter !== 'ALL') {
    storeFilter = assertPhysicalStore_(storeFilter);
    if (!canReportIssueAt_(user, storeFilter)) throw fail_('That store is outside your account.', 'forbidden');
  } else {
    storeFilter = '';
  }
  var statusFilter = String(body.status || '').trim();
  if (statusFilter && statusFilter.toLowerCase() !== 'all') statusFilter = canonicalIssueStatus_(statusFilter);
  else statusFilter = '';
  var equipmentFilter = String(body.equipmentId || '').trim();
  var equipmentSheet = SCHEMA_READONLY_ ? ensureEquipmentSheet_() : getSheet_('Equipment');
  var issuesSheet = SCHEMA_READONLY_ ? ensureIssuesSheet_() : getSheet_('Issues');
  var issues = (issuesSheet ? rowsToObjects_(issuesSheet) : []).filter(function (row) {
    if (allowed.indexOf(String(row.store || '')) === -1) return false;
    if (storeFilter && String(row.store) !== storeFilter) return false;
    if (statusFilter && String(row.status) !== statusFilter) return false;
    if (equipmentFilter && String(row.equipment_id) !== equipmentFilter) return false;
    return true;
  }).map(publicIssue_);
  issues.sort(function (a, b) {
    if (a.createdAt === b.createdAt) return a.title.localeCompare(b.title);
    return a.createdAt < b.createdAt ? 1 : -1;
  });
  var equipment = (equipmentSheet ? rowsToObjects_(equipmentSheet) : []).filter(function (row) {
    return allowed.indexOf(String(row.store || '')) !== -1;
  }).map(publicEquipment_);
  equipment.sort(function (a, b) {
    if (a.store === b.store) return a.name.localeCompare(b.name);
    return a.store < b.store ? -1 : 1;
  });
  return {
    ok: true,
    issues: issues,
    equipment: equipment,
    stores: allowed.map(function (code) { return { code: code, label: PHYSICAL_STORE_LABELS[code] || code }; }),
    assignees: issueAssignees_(allowed),
    canManage: userHasCapability_(user, 'issues')
  };
}

function findEquipmentRow_(equipmentId) {
  ensureEquipmentSheet_();
  var row = findSheetRow_('Equipment', 'id', equipmentId);
  if (!row) throw fail_('That equipment was not found.', 'not-found');
  return row;
}

function createIssue_(body, user) {
  var store = assertPhysicalStore_(body.store);
  if (!canReportIssueAt_(user, store)) throw fail_('Your account cannot do that at ' + store + '.', 'forbidden');
  var title = clipText_(body.title, 140, 'Title');
  if (!title) throw fail_('A title is required.', 'bad-request');
  var description = clipText_(body.description, 4000, 'Description');
  var category = canonicalIssueCategory_(body.category);
  var urgency = canonicalIssueUrgency_(body.urgency);
  var equipmentId = String(body.equipmentId || '').trim();
  var equipmentName = '';
  if (equipmentId) {
    var equipment = findEquipmentRow_(equipmentId);
    if (String(equipment.store) !== store) throw fail_('That equipment is not at this store.', 'bad-store');
    if (!isTruthyActive_(equipment.active)) throw fail_('That equipment is no longer active.', 'bad-request');
    equipmentName = String(equipment.name || '');
  }
  var photo = String(body.photoUrl || '').trim();
  if (photo) {
    var parsed = parseIssueObjectKey_(photo);
    if (!parsed || parsed.store !== store) throw fail_('That photo does not belong to this store.', 'bad-media');
  }
  var issueId = Utilities.getUuid();
  appendRowByHeaders_(ensureIssuesSheet_(), {
    id: issueId,
    created_at: now_().toISOString(),
    reported_by: user.email,
    reported_by_name: String(user.name || user.email),
    store: store,
    title: title,
    description: description,
    category: category,
    urgency: urgency,
    equipment_id: equipmentId,
    equipment_name: equipmentName,
    photo_url: photo,
    status: 'open',
    resolved_at: '',
    resolved_by: '',
    linked_todo_id: '',
    resolution_notes: ''
  });
  return listIssues_({ store: store }, user);
}

function findIssueRow_(issueId) {
  ensureIssuesSheet_();
  var row = findSheetRow_('Issues', 'id', issueId);
  if (!row) throw fail_('That issue was not found.', 'not-found');
  return row;
}

function requireIssueVisible_(row, user) {
  if (!canReportIssueAt_(user, row.store)) throw fail_('That issue is outside your stores.', 'forbidden');
  return row;
}

function updateIssue_(body, user) {
  var row = requireIssueVisible_(findIssueRow_(body.issueId), user);
  var manager = userHasCapabilityAtStore_(user, row.store, 'issues');
  var reporter = normalizeEmailKey_(row.reported_by) === normalizeEmailKey_(user.email);
  if (!manager && !(reporter && String(row.status) === 'open')) {
    throw fail_('You cannot change that issue.', 'forbidden');
  }
  var status = canonicalIssueStatus_(body.status || row.status);
  var notes = clipText_(body.resolutionNotes != null ? body.resolutionNotes : row.resolution_notes, 2000, 'Notes');
  var fields = { status: status, resolution_notes: notes };
  if (status === 'resolved') {
    if (String(row.status) !== 'resolved') {
      fields.resolved_at = now_().toISOString();
      fields.resolved_by = user.email;
    }
  } else {
    fields.resolved_at = '';
    fields.resolved_by = '';
  }
  writeSheetFields_('Issues', 'id', row.id, fields);
  return listIssues_({}, user);
}

function issueToTodo_(body, user) {
  var row = requireIssueVisible_(findIssueRow_(body.issueId), user);
  if (String(row.linked_todo_id || '').trim()) {
    return { ok: true, alreadyLinked: true, issue: publicIssue_(row), issues: listIssues_({}, user).issues };
  }
  var assignee = '';
  if (String(body.assigneeEmail || '').trim()) {
    assignee = assertAssigneeEligibleForStore_(body.assigneeEmail, row.store);
  }
  var dueKey = resolveTodoDueKey_(body.dueDate);
  var dueTime = resolveTodoDueTime_(body.dueTime);
  if (String(body.dueDate || '').trim() && !parseDueCalendarDay_(body.dueDate)) {
    throw fail_('That due date was not understood.', 'bad-request');
  }
  var todoId = Utilities.getUuid();
  var details = String(row.description || '');
  if (row.equipment_name) details = (details ? details + '\n' : '') + 'Equipment: ' + row.equipment_name;
  var issueCreator = todoCreatorStamp_(user);
  appendRowByHeaders_(getSheet_('Todos'), {
    todoId: todoId,
    auditId: '',
    questionId: '',
    title: String(row.title || 'Reported problem'),
    details: details,
    assignedTo: assignee,
    assignedBy: issueCreator.assignedBy,
    store: row.store,
    dueDate: dueKey,
    dueTime: dueTime,
    due_date_locked: false,
    status: 'todo',
    mediaUrls: '',
    createdAt: issueCreator.createdAt,
    created_by: issueCreator.created_by,
    created_by_name: issueCreator.created_by_name,
    completedAt: '',
    lastDueDateChange: '',
    kind: 'issue',
    issueId: String(row.id)
  });
  var created = [{
    todoId: todoId,
    title: String(row.title || 'Reported problem'),
    details: details,
    assignedTo: assignee,
    store: row.store,
    dueDate: dueKey,
    due_date_locked: false,
    mediaUrls: ''
  }];
  if (assignee) notifyAssignmentDigests_(created, row.store);
  writeSheetFields_('Issues', 'id', row.id, { linked_todo_id: todoId });
  var fresh = findIssueRow_(row.id);
  return { ok: true, alreadyLinked: false, todoId: todoId, issue: publicIssue_(fresh) };
}

function listEquipment_(body, user) {
  return listIssues_(body, user);
}

function saveEquipment_(body, user) {
  var name = clipText_(body.name, 120, 'Name');
  if (!name) throw fail_('Equipment name is required.', 'bad-request');
  var location = clipText_(body.location, 120, 'Location');
  var notes = clipText_(body.notes, 2000, 'Notes');
  var active = !(body.active === false || String(body.active).toLowerCase() === 'false');
  var equipmentId = String(body.equipmentId || '').trim();
  if (!equipmentId) {
    var store = requireCapabilityAtStore_(user, body.store, 'issues');
    equipmentId = Utilities.getUuid();
    appendRowByHeaders_(ensureEquipmentSheet_(), {
      id: equipmentId,
      store: store,
      name: name,
      location: location,
      notes: notes,
      active: active ? 'true' : 'false',
      created_at: now_().toISOString()
    });
  } else {
    var existing = findEquipmentRow_(equipmentId);
    if (!userHasCapabilityAtStore_(user, existing.store, 'issues')) throw fail_('That equipment is outside your stores.', 'forbidden');
    writeSheetFields_('Equipment', 'id', equipmentId, {
      name: name,
      location: location,
      notes: notes,
      active: active ? 'true' : 'false'
    });
  }
  return listIssues_({}, user);
}

function getEquipment_(body, user) {
  var row = findEquipmentRow_(body.equipmentId);
  if (!canReportIssueAt_(user, row.store)) throw fail_('That equipment is outside your stores.', 'forbidden');
  var equipIssuesSheet = ensureIssuesSheet_();
  var issues = (equipIssuesSheet ? rowsToObjects_(equipIssuesSheet) : []).filter(function (issue) {
    return String(issue.equipment_id) === String(row.id);
  }).map(publicIssue_);
  issues.sort(function (a, b) {
    if (a.createdAt === b.createdAt) return a.title.localeCompare(b.title);
    return a.createdAt < b.createdAt ? 1 : -1;
  });
  return { ok: true, equipment: publicEquipment_(row), issues: issues };
}

function deleteIssue_(body, user) {
  if (!isAdmin_(user)) throw fail_('Only an admin can do that.', 'forbidden');
  var row = findIssueRow_(body.issueId);
  var issueId = String(row.id);
  var todoId = String(row.linked_todo_id || '').trim();
  deleteRowsWhere_('Issues', 'id', row.id);
  if (todoId && SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Todos')) {
    deleteRowsWhere_('Todos', 'todoId', todoId);
  }
  var list = listIssues_({}, user);
  list.issueId = issueId;
  return list;
}

function deleteEquipment_(body, user) {
  if (!isAdmin_(user)) throw fail_('Only an admin can do that.', 'forbidden');
  var row = findEquipmentRow_(body.equipmentId);
  deleteRowsWhere_('Equipment', 'id', row.id);
  return listIssues_({}, user);
}

// --- food safety checklists (not scored audits) ---
//
// New tabs, created on first use. Do not insert a column in front of column A.
// Add missing columns appends at the end and does not rewrite existing cells.
//
// LogTemplates: templateId, name, logType (check|temp|waste), checkKind
//   (opening|closing|cleaning), appliesTo (ALL, RANCH, ZIGGIS, or WPR,CPR),
//   scheduleKind (daily|windows), dueTime (HH:MM, daily), windowEveryHours,
//   windowFrom, windowTo, active, seedKey, createdAt, updatedAt
// LogItems: itemId, templateId, sortOrder, label, help, minF, maxF, unit,
//   costPerUnit, active
// LogEntries: entryId, templateId, templateName, logType, store, dayKey,
//   windowKey, slotKey, slotLabel, dueMinutes, status (open|done|done_issues),
//   completedByUserId, completedByName, completedByEmail, completedAt,
//   issueCount, wasteTotal, overdueNotifiedOn, createdAt
// LogAnswers: answerId, entryId, itemId, label, checked, note, mediaKeys,
//   reading, unit, minF, maxF, outOfRange, correctiveNote, correctiveMedia,
//   recheckReading, recheckOutOfRange, reason, costPerUnit, dollarValue,
//   followUp (none|open|resolved), followUpNotifiedOn, resolvedByName,
//   resolvedAt, resolvedNote
// LogDigests: digestKey, email, dayKey, sentAt
//   One row per manager per day so the morning summary is not sent twice.

var LOG_TEMPLATE_HEADERS = [
  'templateId', 'name', 'logType', 'checkKind', 'appliesTo', 'scheduleKind', 'dueTime',
  'windowEveryHours', 'windowFrom', 'windowTo', 'active', 'seedKey', 'createdAt', 'updatedAt'
];
var LOG_ITEM_HEADERS = [
  'itemId', 'templateId', 'sortOrder', 'label', 'help', 'minF', 'maxF', 'unit', 'costPerUnit', 'active'
];
var LOG_ENTRY_HEADERS = [
  'entryId', 'templateId', 'templateName', 'logType', 'store', 'dayKey', 'windowKey', 'slotKey',
  'slotLabel', 'dueMinutes', 'status', 'completedByUserId', 'completedByName', 'completedByEmail',
  'completedAt', 'issueCount', 'wasteTotal', 'overdueNotifiedOn', 'createdAt'
];
var LOG_ANSWER_HEADERS = [
  'answerId', 'entryId', 'itemId', 'label', 'checked', 'note', 'mediaKeys', 'reading', 'unit',
  'minF', 'maxF', 'outOfRange', 'correctiveNote', 'correctiveMedia', 'recheckReading',
  'recheckOutOfRange', 'reason', 'costPerUnit', 'dollarValue', 'followUp', 'followUpNotifiedOn',
  'resolvedByName', 'resolvedAt', 'resolvedNote'
];
var LOG_DIGEST_HEADERS = ['digestKey', 'email', 'dayKey', 'sentAt'];
var APP_SETTINGS_HEADERS = ['key', 'value', 'updatedAt', 'updatedBy'];
var INCOMPLETE_CHECKLIST_EMAIL_KEY_ = 'incompleteChecklistEmails';

var LOG_STARTERS_ = [
  {
    seedKey: 'ranch-opening', name: 'Pizza Ranch Opening', logType: 'check', checkKind: 'opening',
    appliesTo: 'RANCH', scheduleKind: 'daily', dueTime: '10:00',
    items: [
      'Lights, ovens, and buffet turned on',
      'Hand sinks stocked with soap and towels',
      'Buffet pans labeled and stocked',
      'Dining room set and restrooms checked',
      'Cash drawer counted',
      'Team knows today\'s specials and 86\'d items'
    ]
  },
  {
    seedKey: 'ranch-closing', name: 'Pizza Ranch Closing', logType: 'check', checkKind: 'closing',
    appliesTo: 'RANCH', scheduleKind: 'daily', dueTime: '22:00',
    items: [
      'Buffet broken down and food stored safely',
      'Floors swept and mopped',
      'Coolers wiped down',
      'Trash taken out',
      'Deposit prepared',
      'Doors locked'
    ]
  },
  {
    seedKey: 'ranch-temps', name: 'Buffet / Line Temps', logType: 'temp', checkKind: '',
    appliesTo: 'RANCH', scheduleKind: 'windows', windowEveryHours: '2', windowFrom: '10:00', windowTo: '20:00',
    items: [
      { label: 'Pizza hot hold', minF: '135' },
      { label: 'Chicken hot hold', minF: '135' },
      { label: 'Soup / hot bar', minF: '135' },
      { label: 'Salad bar', maxF: '41' },
      { label: 'Dessert cooler', maxF: '41' }
    ]
  },
  {
    seedKey: 'ranch-waste', name: 'Pizza Ranch Food Waste', logType: 'waste', checkKind: '',
    appliesTo: 'RANCH', scheduleKind: 'daily', dueTime: '21:00',
    items: [
      { label: 'Pizza', unit: 'slice', costPerUnit: '2.50' },
      { label: 'Chicken', unit: 'piece', costPerUnit: '1.75' },
      { label: 'Salad bar', unit: 'lb', costPerUnit: '4.00' },
      { label: 'Breadstick', unit: 'each', costPerUnit: '0.75' },
      { label: 'Dessert', unit: 'serving', costPerUnit: '1.25' }
    ]
  },
  {
    seedKey: 'ziggis-opening', name: "Ziggi's Opening", logType: 'check', checkKind: 'opening',
    appliesTo: 'ZIGGIS', scheduleKind: 'daily', dueTime: '06:00',
    items: [
      'Espresso machines on and dialed in',
      'Milk and dairy dated',
      'Pastry case stocked',
      'Lobby and restroom checked',
      'Cash drawer counted',
      'Team knows today\'s outages'
    ]
  },
  {
    seedKey: 'ziggis-closing', name: "Ziggi's Closing", logType: 'check', checkKind: 'closing',
    appliesTo: 'ZIGGIS', scheduleKind: 'daily', dueTime: '21:00',
    items: [
      'Machines cleaned and turned off',
      'Fridges wiped and product dated',
      'Pastry case cleared',
      'Floors swept and mopped',
      'Trash taken out',
      'Doors locked'
    ]
  },
  {
    seedKey: 'ziggis-temps', name: 'Fridge Temps', logType: 'temp', checkKind: '',
    appliesTo: 'ZIGGIS', scheduleKind: 'windows', windowEveryHours: '4', windowFrom: '06:00', windowTo: '18:00',
    items: [
      { label: 'Walk-in cooler', maxF: '41' },
      { label: 'Reach-in fridge', maxF: '41' },
      { label: 'Milk fridge', maxF: '41' },
      { label: 'Freezer', maxF: '0' }
    ]
  },
  {
    seedKey: 'ziggis-waste', name: "Ziggi's Food Waste", logType: 'waste', checkKind: '',
    appliesTo: 'ZIGGIS', scheduleKind: 'daily', dueTime: '20:00',
    items: [
      { label: 'Espresso drink', unit: 'each', costPerUnit: '3.50' },
      { label: 'Drip coffee', unit: 'each', costPerUnit: '2.25' },
      { label: 'Pastry', unit: 'each', costPerUnit: '3.00' },
      { label: 'Breakfast sandwich', unit: 'each', costPerUnit: '5.50' },
      { label: 'Milk', unit: 'gallon', costPerUnit: '4.00' }
    ]
  }
];

function ensureLogSheet_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  var created = '';
  if (SCHEMA_READONLY_) return created;
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    created = name;
  }
  if (!SCHEMA_READONLY_) headers.forEach(function (header) { ensureColumn_(sheet, header); });
  return created;
}

function ensureLogSheets_() {
  var created = [];
  [ 
    ['LogTemplates', LOG_TEMPLATE_HEADERS],
    ['LogItems', LOG_ITEM_HEADERS],
    ['LogEntries', LOG_ENTRY_HEADERS],
    ['LogAnswers', LOG_ANSWER_HEADERS],
    ['LogDigests', LOG_DIGEST_HEADERS]
  ].forEach(function (pair) {
    var name = ensureLogSheet_(pair[0], pair[1]);
    if (name) created.push(name);
  });
  if (!SCHEMA_READONLY_) seedLogTemplates_();
  return { created: created };
}

function seedLogTemplates_() {
  var existing = {};
  rowsToObjects_(getSheet_('LogTemplates')).forEach(function (row) {
    if (row.seedKey) existing[String(row.seedKey)] = true;
  });
  var stamp = now_().toISOString();
  LOG_STARTERS_.forEach(function (starter) {
    if (existing[starter.seedKey]) return;
    var templateId = Utilities.getUuid();
    appendRowByHeaders_(getSheet_('LogTemplates'), {
      templateId: templateId,
      name: starter.name,
      logType: starter.logType,
      checkKind: starter.checkKind || '',
      appliesTo: starter.appliesTo,
      scheduleKind: starter.scheduleKind,
      dueTime: starter.dueTime || '',
      windowEveryHours: starter.windowEveryHours || '',
      windowFrom: starter.windowFrom || '',
      windowTo: starter.windowTo || '',
      active: 'true',
      seedKey: starter.seedKey,
      createdAt: stamp,
      updatedAt: stamp
    });
    starter.items.forEach(function (item, index) {
      var row = typeof item === 'string' ? { label: item } : item;
      appendRowByHeaders_(getSheet_('LogItems'), {
        itemId: Utilities.getUuid(),
        templateId: templateId,
        sortOrder: index + 1,
        label: row.label,
        help: row.help || '',
        minF: row.minF || '',
        maxF: row.maxF || '',
        unit: row.unit || '',
        costPerUnit: row.costPerUnit || '',
        active: 'true'
      });
    });
  });
}

function logRowActive_(value) {
  if (value == null || String(value).trim() === '') return true;
  return isTruthyActive_(value);
}

function logFlag_(value) {
  return isTruthyActive_(value);
}

function logParseClock_(value) {
  var text = String(value || '').trim().toLowerCase();
  var epoch = /^1899-12-3[01][t ](\d{2}):(\d{2})/.exec(text);
  if (epoch) return Number(epoch[1]) * 60 + Number(epoch[2]);
  var match = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/.exec(text);
  if (!match) return null;
  var hour = Number(match[1]);
  var minute = match[2] == null ? 0 : Number(match[2]);
  var suffix = match[3] || '';
  if (!isFinite(hour) || !isFinite(minute) || minute > 59 || hour > 23) return null;
  if (suffix) {
    if (hour < 1 || hour > 12) return null;
    if (suffix === 'pm' && hour < 12) hour += 12;
    if (suffix === 'am' && hour === 12) hour = 0;
  }
  return hour * 60 + minute;
}

function logFormatClock_(minutes) {
  var total = ((Math.round(Number(minutes)) % 1440) + 1440) % 1440;
  var hour = Math.floor(total / 60);
  var minute = total % 60;
  var suffix = hour >= 12 ? 'PM' : 'AM';
  hour = hour % 12;
  if (hour === 0) hour = 12;
  var mm = (minute < 10 ? '0' : '') + minute;
  return hour + ':' + mm + ' ' + suffix;
}

function logClockText_(value) {
  if (value && typeof value.getTime === 'function') {
    try {
      var utc = Utilities.formatDate(new Date(value.getTime()), 'UTC', 'yyyy-MM-dd HH:mm:ss');
      if (/^1899-12-30 /.test(utc) || /^1899-12-31 /.test(utc)) return utc.substring(11, 16);
    } catch (err) {}
  }
  var text = String(value == null ? '' : value).trim();
  if (!text) return '';
  var minutes = logParseClock_(text);
  if (minutes == null) return text;
  return logClockInput_(minutes);
}

function logClockInput_(minutes) {
  var total = ((Math.round(Number(minutes)) % 1440) + 1440) % 1440;
  var hour = Math.floor(total / 60);
  var minute = total % 60;
  var hh = (hour < 10 ? '0' : '') + hour;
  var mm = (minute < 10 ? '0' : '') + minute;
  return hh + ':' + mm;
}

function logClockKey_(minutes) {
  var total = ((Math.round(Number(minutes)) % 1440) + 1440) % 1440;
  var hour = Math.floor(total / 60);
  var minute = total % 60;
  var hh = (hour < 10 ? '0' : '') + hour;
  var mm = (minute < 10 ? '0' : '') + minute;
  return hh + mm;
}

function logSlots_(schedule) {
  var kind = String(schedule && schedule.scheduleKind || 'daily');
  if (kind === 'weekly') {
    var wday = logWeeklyDay_(schedule);
    return [{ start: 0, due: 24 * 60, key: 'week', label: 'Complete by ' + LOG_WEEKDAY_NAMES_[wday] }];
  }
  if (kind === 'windows') {
    var from = logParseClock_(schedule.windowFrom);
    var to = logParseClock_(schedule.windowTo);
    var every = Number(schedule.windowEveryHours);
    if (from == null || to == null || !(every > 0) || to <= from) return [];
    var step = Math.round(every * 60);
    if (step < 60) return [];
    var slots = [];
    for (var start = from; start < to && slots.length < 24; start += step) {
      var due = Math.min(start + step, to);
      slots.push({
        start: start,
        due: due,
        key: logClockKey_(start),
        label: logFormatClock_(start) + '–' + logFormatClock_(due)
      });
    }
    return slots;
  }
  var dueTime = logParseClock_(schedule && schedule.dueTime);
  var dueMinutes = dueTime == null ? 22 * 60 : dueTime;
  return [{
    start: 0,
    due: dueMinutes,
    key: 'daily',
    label: 'Due by ' + logFormatClock_(dueMinutes)
  }];
}

function logBlankNumber_(value) {
  if (value == null || String(value).trim() === '') return null;
  var n = Number(value);
  return isFinite(n) ? n : null;
}

function logReading_(value, minF, maxF) {
  if (value == null || String(value).trim() === '') return { missing: true, outOfRange: false, value: null };
  var n = Number(value);
  if (!isFinite(n)) return { missing: true, outOfRange: false, value: null };
  var min = logBlankNumber_(minF);
  var max = logBlankNumber_(maxF);
  var low = min != null && n < min;
  var high = max != null && n > max;
  return { missing: false, outOfRange: !!(low || high), value: n };
}

function logRangeLabel_(minF, maxF) {
  var min = logBlankNumber_(minF);
  var max = logBlankNumber_(maxF);
  if (min != null && max != null) return min + '–' + max + '°F';
  if (min != null) return min + '°F or higher';
  if (max != null) return max + '°F or lower';
  return 'No safe range set';
}

function logWasteDollars_(qty, cost) {
  var q = Number(qty);
  var c = Number(cost);
  if (!isFinite(q) || q <= 0 || !isFinite(c) || c < 0) return 0;
  return Math.round(q * c * 100) / 100;
}

function logMoney_(amount) {
  var n = Math.round((Number(amount) || 0) * 100) / 100;
  var sign = n < 0 ? '-' : '';
  return sign + '$' + Math.abs(n).toFixed(2);
}

function logComputeStatus_(saved, dayKey, clock, dueMinutes) {
  if (saved === 'done' || saved === 'done_issues') return saved;
  if (dayKey < clock.key || (dayKey === clock.key && clock.minutes >= dueMinutes)) return 'overdue';
  return 'due';
}

function logPhase_(status, slotKey, dayKey, clock, startMinutes) {
  if (status === 'done' || status === 'done_issues') return 'done';
  if (slotKey !== 'daily' && dayKey === clock.key && clock.minutes < startMinutes) return 'later';
  return 'open';
}

function chicagoNowClock_() {
  var day = calendarTodayParts_();
  var raw = Utilities.formatDate(now_(), day.tz, 'H|m');
  var parts = String(raw).split('|');
  day.hour = Number(parts[0]);
  day.minute = Number(parts[1]);
  day.minutes = day.hour * 60 + day.minute;
  return day;
}

function logWindowKey_(templateId, store, dayKey, slotKey) {
  return [templateId, store, dayKey, slotKey].join('|');
}

function logKindId_(row) {
  if (String(row.logType) === 'temp') return 'temp';
  if (String(row.logType) === 'waste') return 'waste';
  var kind = String(row.checkKind || 'opening');
  if (kind === 'closing' || kind === 'cleaning') return kind;
  return 'opening';
}

function logStoresFor_(user, cap) {
  var codes = [];
  if (STORE_IPAD_SESSION_ && cap === 'logs') return [STORE_IPAD_SESSION_.store];
  PHYSICAL_STORE_CODES.forEach(function (code) {
    if (userHasCapabilityAtStore_(user, code, cap)) codes.push(code);
  });
  return codes;
}

function logCanEditScope_(user, appliesTo) {
  if (isAdmin_(user)) return true;
  var mine = gmStoreCodes_(user);
  var stores = parseAppliesTo_(appliesTo).stores;
  if (!stores.length) return false;
  for (var i = 0; i < stores.length; i++) {
    if (mine.indexOf(stores[i]) === -1) return false;
  }
  return true;
}

function logCreatedMinutes_(template) {
  if (!template || !template.createdAt) return null;
  var date = new Date(template.createdAt);
  if (isNaN(date.getTime())) return null;
  var raw = Utilities.formatDate(date, getScriptTimeZone_(), 'H|m');
  var parts = String(raw).split('|');
  if (parts.length < 2 || isNaN(Number(parts[0]))) return null;
  return Number(parts[0]) * 60 + Number(parts[1]);
}

// A slot that already ended before the checklist was created is not "missed".
// The first afternoon the feature is on should not email everyone about the morning.
function logSlotLive_(template, dayKey, slot) {
  var created = parseDueCalendarDay_(template && template.createdAt);
  if (!created) return true;
  if (String(dayKey) < created.key) return false;
  if (String(dayKey) > created.key) return true;
  var minutes = logCreatedMinutes_(template);
  if (minutes == null) return true;
  return slot.due > minutes;
}

function logTemplateTouches_(user, template) {
  if (isAdmin_(user)) return true;
  var mine = gmStoreCodes_(user);
  var stores = parseAppliesTo_(template.appliesTo).stores;
  for (var i = 0; i < stores.length; i++) {
    if (mine.indexOf(stores[i]) !== -1) return true;
  }
  return false;
}

function logTemplates_() {
  return cachedTableRows_('LogTemplates', function () {
    return rowsToObjects_(getSheet_('LogTemplates'));
  });
}

function findLogTemplate_(id) {
  var want = String(id || '').trim();
  if (!want) throw fail_('Pick a checklist.', 'bad-request');
  var rows = logTemplates_();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].templateId) === want) return rows[i];
  }
  throw fail_('That checklist was not found.', 'not-found');
}

function logItemsFor_(templateId) {
  var rows = cachedTableRows_('LogItems', function () {
    return rowsToObjects_(getSheet_('LogItems'));
  }).filter(function (row) {
    return String(row.templateId) === String(templateId) && logRowActive_(row.active);
  });
  rows.sort(function (a, b) {
    var diff = (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0);
    if (diff) return diff;
    return String(a.label || '').localeCompare(String(b.label || ''));
  });
  return rows;
}

function logDayKey_(value) {
  if (value == null || value === '') return '';
  if (isDateValue_(value)) {
    try {
      var ms = value.getTime();
      if (typeof ms === 'number' && isFinite(ms)) {
        var date = new Date(ms);
        var utcStamp = Utilities.formatDate(date, 'UTC', 'yyyy-MM-dd HH:mm:ss');
        // Date-only cells often come back as UTC midnight. Keep that calendar
        // day instead of sliding it to the previous evening in Chicago.
        if (/\s00:00:00$/.test(utcStamp)) return utcStamp.substring(0, 10);
      }
    } catch (err) {}
  }
  var parts = parseDueCalendarDay_(value);
  if (parts && parts.key) return parts.key;
  var text = String(value).trim();
  var match = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  return match ? match[1] : text;
}

function logEntries_() {
  return rowsToObjects_(getSheet_('LogEntries')).map(function (row) {
    row.dayKey = logDayKey_(row.dayKey);
    return row;
  });
}

function logSheetsReady_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return !!(ss.getSheetByName('LogTemplates') && ss.getSheetByName('LogItems') &&
    ss.getSheetByName('LogEntries') && ss.getSheetByName('LogAnswers'));
}

function logEntriesByWindow_(entries) {
  var map = {};
  (entries || logEntries_()).forEach(function (row) {
    map[String(row.windowKey)] = row;
  });
  return map;
}

function logAnswersByEntry_() {
  var map = {};
  rowsToObjects_(getSheet_('LogAnswers')).forEach(function (answer) {
    var id = String(answer.entryId || '');
    if (!id) return;
    if (!map[id]) map[id] = [];
    map[id].push(answer);
  });
  return map;
}

function logEntryByWindow_(windowKey) {
  var found = logEntriesByWindow_()[String(windowKey)];
  return found || null;
}

function logAnswersFor_(entryId) {
  if (!entryId) return [];
  return logAnswersByEntry_()[String(entryId)] || [];
}

function publicLogItem_(row) {
  return {
    itemId: String(row.itemId || ''),
    label: String(row.label || ''),
    help: String(row.help || ''),
    minF: logBlankNumber_(row.minF),
    maxF: logBlankNumber_(row.maxF),
    unit: String(row.unit || ''),
    costPerUnit: logBlankNumber_(row.costPerUnit),
    sortOrder: Number(row.sortOrder) || 0,
    rangeLabel: logRangeLabel_(row.minF, row.maxF)
  };
}

function publicLogTemplate_(row, items, user) {
  var applies = parseAppliesTo_(row.appliesTo);
  return {
    templateId: String(row.templateId || ''),
    name: String(row.name || ''),
    logType: String(row.logType || 'check'),
    checkKind: String(row.checkKind || ''),
    kind: logKindId_(row),
    appliesTo: applies.value,
    appliesStores: applies.stores.slice(),
    scheduleKind: String(row.scheduleKind || 'daily'),
    dueTime: logClockText_(row.dueTime),
    windowEveryHours: logBlankNumber_(row.windowEveryHours),
    windowFrom: logClockText_(row.windowFrom),
    windowTo: logClockText_(row.windowTo),
    weeklyDay: logIsWeekly_(row) ? logWeeklyDay_(row) : '',
    jobSignoff: logJobSignoff_(row),
    active: logRowActive_(row.active),
    seedKey: String(row.seedKey || ''),
    canEdit: !!(user && logCanEditScope_(user, applies.value)),
    items: (items || []).map(publicLogItem_)
  };
}

function deleteRowsWhere_(sheetName, header, value) {
  var sheet = getSheet_(sheetName);
  var data = sheet.getDataRange().getValues();
  var headers = trimHeaders_(data[0] || []);
  var col = headers.indexOf(header);
  if (col < 0) return;
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][col]) === String(value)) deleteSheetRow_(sheet, i + 1);
  }
  forgetSheet_(sheetName);
}

function normalizeLogKind_(body) {
  var id = String(body.kind || body.checkKind || body.logType || '').toLowerCase().trim();
  if (id === 'temp' || id === 'temperature') return { logType: 'temp', checkKind: '' };
  if (id === 'waste') return { logType: 'waste', checkKind: '' };
  if (id === 'closing') return { logType: 'check', checkKind: 'closing' };
  if (id === 'cleaning') return { logType: 'check', checkKind: 'cleaning' };
  if (id === 'opening' || id === 'check') {
    var checkKind = String(body.checkKind || 'opening').toLowerCase();
    if (checkKind !== 'closing' && checkKind !== 'cleaning') checkKind = 'opening';
    if (id === 'opening') checkKind = 'opening';
    return { logType: 'check', checkKind: checkKind };
  }
  throw fail_('Pick a checklist type.', 'bad-request');
}

function normalizeLogSchedule_(body) {
  var kind = String(body.scheduleKind || 'daily').toLowerCase().trim();
  if (kind === 'weekly') return logNormalizeWeekly_(body, null);
  if (kind === 'windows' || kind === 'window' || kind === 'repeating') {
    var every = Number(body.windowEveryHours);
    if (!isFinite(every) || every < 1 || every > 12) throw fail_('Repeat every 1 to 12 hours.', 'bad-request');
    var from = logParseClock_(body.windowFrom);
    var to = logParseClock_(body.windowTo);
    if (from == null || to == null) throw fail_('Enter a start and end time.', 'bad-request');
    if (to <= from) throw fail_('The end time has to be after the start time.', 'bad-request');
    var schedule = {
      scheduleKind: 'windows',
      dueTime: '',
      windowEveryHours: String(Math.round(every)),
      windowFrom: logClockInput_(from),
      windowTo: logClockInput_(to)
    };
    if (!logSlots_(schedule).length) throw fail_('That schedule does not make a check.', 'bad-request');
    return schedule;
  }
  var due = logParseClock_(body.dueTime);
  if (due == null) throw fail_('Enter the time this checklist is due.', 'bad-request');
  return {
    scheduleKind: 'daily',
    dueTime: logClockInput_(due),
    windowEveryHours: '',
    windowFrom: '',
    windowTo: ''
  };
}

function normalizeLogItems_(kind, rawItems) {
  var list = Array.isArray(rawItems) ? rawItems : [];
  if (!list.length) throw fail_('Add at least one line.', 'bad-request');
  if (list.length > LOG_MAX_LINES_) throw fail_('A checklist can have up to ' + LOG_MAX_LINES_ + ' lines.', 'bad-request');
  return list.map(function (raw) {
    var label = clipText_(raw && raw.label, 140, 'Line name');
    if (!label) throw fail_('Every line needs a name.', 'bad-request');
    var item = {
      itemId: String(raw.itemId || '').trim(),
      label: label,
      help: clipText_(raw.help, 240, 'Help'),
      minF: '',
      maxF: '',
      unit: '',
      costPerUnit: ''
    };
    if (kind.logType === 'temp') {
      var min = logBlankNumber_(raw.minF);
      var max = logBlankNumber_(raw.maxF);
      if (min == null && max == null) throw fail_(label + ' needs a safe range, such as 135 or higher, or 41 or lower.', 'bad-request');
      if (min != null && max != null && min > max) throw fail_(label + ': the low number has to be less than the high number.', 'bad-request');
      if (min != null) item.minF = String(min);
      if (max != null) item.maxF = String(max);
    }
    if (kind.logType === 'waste') {
      var unit = clipText_(raw.unit, 24, 'Unit');
      if (!unit) throw fail_(label + ' needs a unit, such as slice, each, or lb.', 'bad-request');
      var cost = logBlankNumber_(raw.costPerUnit);
      if (cost == null || cost < 0) throw fail_(label + ' needs a cost per unit. Use 0 if it is free.', 'bad-request');
      item.unit = unit;
      item.costPerUnit = String(Math.round(cost * 100) / 100);
    }
    return item;
  });
}

function listLogTemplates_(user) {
  ensureLogSheets_();
  var templates = logTemplates_().filter(function (row) { return logTemplateTouches_(user, row); });
  templates.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
  return {
    ok: true,
    incompleteChecklistEmails: incompleteChecklistEmailsOn_(),
    templates: templates.map(function (row) {
      return publicLogTemplate_(row, logItemsFor_(row.templateId), user);
    })
  };
}

function saveLogTemplate_(body, user) {
  ensureLogSheets_();
  var name = clipText_(body.name, 80, 'Checklist name');
  if (!name) throw fail_('Checklist name is required.', 'bad-request');
  var kind = normalizeLogKind_(body);
  var schedule = normalizeLogSchedule_(body);
  var jobSignoff = logNormalizeSignoff_(body, schedule.scheduleKind);
  logEnsureJobColumns_();
  var appliesTo = normalizeAppliesToValue_(body.appliesTo);
  if (!logCanEditScope_(user, appliesTo)) {
    throw fail_('You can only build checklists for stores where you are Senior Management.', 'forbidden');
  }
  var items = normalizeLogItems_(kind, body.items);
  var active = !(body.active === false || String(body.active).toLowerCase() === 'false');
  var templateId = String(body.templateId || '').trim();
  var stamp = now_().toISOString();
  if (!templateId) {
    templateId = Utilities.getUuid();
    appendRowByHeaders_(getSheet_('LogTemplates'), {
      templateId: templateId,
      name: name,
      logType: kind.logType,
      checkKind: kind.checkKind,
      appliesTo: appliesTo,
      scheduleKind: schedule.scheduleKind,
      dueTime: schedule.dueTime,
      windowEveryHours: schedule.windowEveryHours,
      windowFrom: schedule.windowFrom,
      windowTo: schedule.windowTo,
      weeklyDay: schedule.weeklyDay || '',
      jobSignoff: jobSignoff,
      active: active ? 'true' : 'false',
      seedKey: '',
      createdAt: stamp,
      updatedAt: stamp
    });
  } else {
    var current = findLogTemplate_(templateId);
    if (!logCanEditScope_(user, current.appliesTo)) {
      throw fail_('This checklist covers a store where you are not Senior Management. An admin can change it.', 'forbidden');
    }
    writeSheetFields_('LogTemplates', 'templateId', templateId, {
      name: name,
      logType: kind.logType,
      checkKind: kind.checkKind,
      appliesTo: appliesTo,
      scheduleKind: schedule.scheduleKind,
      dueTime: schedule.dueTime,
      windowEveryHours: schedule.windowEveryHours,
      windowFrom: schedule.windowFrom,
      windowTo: schedule.windowTo,
      weeklyDay: schedule.weeklyDay || '',
      jobSignoff: jobSignoff,
      active: active ? 'true' : 'false',
      updatedAt: stamp
    });
  }
  var kept = {};
  items.forEach(function (item) { if (item.itemId) kept[item.itemId] = true; });
  logItemsFor_(templateId).forEach(function (row) {
    if (!kept[String(row.itemId)]) deleteRowsWhere_('LogItems', 'itemId', row.itemId);
  });
  items.forEach(function (item, index) {
    var fields = {
      templateId: templateId,
      sortOrder: index + 1,
      label: item.label,
      help: item.help,
      minF: item.minF,
      maxF: item.maxF,
      unit: item.unit,
      costPerUnit: item.costPerUnit,
      active: 'true'
    };
    var existingItem = item.itemId ? findSheetRow_('LogItems', 'itemId', item.itemId) : null;
    if (existingItem && String(existingItem.templateId) === String(templateId)) {
      writeSheetFields_('LogItems', 'itemId', item.itemId, fields);
    } else {
      fields.itemId = Utilities.getUuid();
      appendRowByHeaders_(getSheet_('LogItems'), fields);
    }
  });
  return { ok: true, template: publicLogTemplate_(findLogTemplate_(templateId), logItemsFor_(templateId), user) };
}

function logOccurrence_(template, store, dayKey, slot, clock, entry, answersByEntry) {
  var saved = entry ? String(entry.status || '') : '';
  var status = logComputeStatus_(saved, dayKey, clock, slot.due);
  var openFollowUps = 0;
  if (entry && entry.entryId) {
    var answers = answersByEntry
      ? (answersByEntry[String(entry.entryId)] || [])
      : logAnswersFor_(entry.entryId);
    answers.forEach(function (answer) {
      if (String(answer.followUp) === 'open') openFollowUps++;
    });
  }
  return {
    windowKey: logWindowKey_(template.templateId, store, dayKey, slot.key),
    templateId: String(template.templateId),
    name: String(template.name || ''),
    logType: String(template.logType || 'check'),
    checkKind: String(template.checkKind || ''),
    kind: logKindId_(template),
    store: store,
    dayKey: logDayKey_(dayKey) || dayKey,
    slotKey: slot.key,
    slotLabel: entry && entry.slotLabel ? String(entry.slotLabel) : slot.label,
    dueLabel: slot.label,
    startMinutes: slot.start,
    dueMinutes: slot.due,
    status: status,
    phase: logPhase_(status, slot.key, dayKey, clock, slot.start),
    entryId: entry ? String(entry.entryId || '') : '',
    completedByName: entry ? String(entry.completedByName || '') : '',
    completedAt: entry ? String(entry.completedAt || '') : '',
    issueCount: entry ? (Number(entry.issueCount) || 0) : 0,
    wasteTotal: entry ? (Number(entry.wasteTotal) || 0) : 0,
    openFollowUps: openFollowUps
  };
}

function logOccurrencesFor_(template, store, dayKey, clock) {
  var slots = logSlots_(template);
  return slots.map(function (slot) {
    var key = logWindowKey_(template.templateId, store, dayKey, slot.key);
    return logOccurrence_(template, store, dayKey, slot, clock, logEntryByWindow_(key));
  });
}

function logRank_(item) {
  if (item.status === 'overdue') return 0;
  if (item.status === 'due' && item.phase !== 'later') return 1;
  if (item.status === 'due') return 2;
  if (item.status === 'done_issues') return 3;
  return 4;
}

function logWasteBetween_(store, fromKey, toKey, entries) {
  var total = 0;
  (entries || logEntries_()).forEach(function (row) {
    if (String(row.store) !== store) return;
    if (String(row.logType) !== 'waste') return;
    var status = String(row.status || '');
    if (status !== 'done' && status !== 'done_issues') return;
    var day = logDayKey_(row.dayKey);
    if (!day || day < fromKey || day > toKey) return;
    total += Number(row.wasteTotal) || 0;
  });
  return Math.round(total * 100) / 100;
}

function logWeekBounds_(dayKey) {
  var parts = parseDueCalendarDay_(dayKey);
  var utc = new Date(Date.UTC(parts.y, parts.m - 1, parts.d));
  var weekday = utc.getUTCDay();
  var mondayOffset = weekday === 0 ? -6 : 1 - weekday;
  var start = addCalendarDaysKey_(parts, mondayOffset);
  var end = addCalendarDaysKey_(start, 6);
  return { start: start.key, end: end.key };
}

function logTodayPayload_(body, user) {
  var clock = chicagoNowClock_();
  var allowed = logStoresFor_(user, 'logs');
  var storeFilter = String(body.store || '').trim().toUpperCase();
  if (storeFilter && storeFilter !== 'ALL') {
    storeFilter = assertPhysicalStore_(storeFilter);
    if (allowed.indexOf(storeFilter) === -1) throw fail_('That store is outside your account.', 'forbidden');
    allowed = [storeFilter];
  }
  var templates = logTemplates_().filter(function (row) { return logRowActive_(row.active); });
  var entries = logEntries_();
  var byWindow = logEntriesByWindow_(entries);
  var answersByEntry = logAnswersByEntry_();
  var items = [];
  allowed.forEach(function (store) {
    templates.forEach(function (template) {
      if (!templateAppliesToStore_(template, store)) return;
      logSlots_(template).forEach(function (slot) {
        var key = logWindowKey_(template.templateId, store, clock.key, slot.key);
        items.push(logOccurrence_(template, store, clock.key, slot, clock, byWindow[key] || null, answersByEntry));
      });
    });
  });
  items.sort(function (a, b) {
    var rank = logRank_(a) - logRank_(b);
    if (rank) return rank;
    if (a.dueMinutes !== b.dueMinutes) return a.dueMinutes - b.dueMinutes;
    return String(a.name).localeCompare(String(b.name));
  });
  var week = logWeekBounds_(clock.key);
  var waste = {};
  allowed.forEach(function (store) {
    waste[store] = {
      today: logWasteBetween_(store, clock.key, clock.key, entries),
      week: logWasteBetween_(store, week.start, week.end, entries)
    };
  });
  return {
    ok: true,
    today: clock.key,
    nowMinutes: clock.minutes,
    items: items,
    waste: waste,
    followUps: logOpenFollowUps_(allowed, entries, answersByEntry),
    stores: allowed.map(function (code) {
      return { code: code, label: PHYSICAL_STORE_LABELS[code] || code };
    })
  };
}

var CHECKLIST_REMINDER_KEY_ = 'log:remind:v1';
var CHECKLIST_REMINDER_GAP_MS_ = 60 * 1000;

function checklistReminderStampKey_() {
  return CHECKLIST_REMINDER_KEY_ + ':' + (incompleteChecklistEmailsOn_() ? '1' : '0');
}

function shouldRunChecklistReminders_() {
  var last = 0;
  try { last = Number(CacheService.getScriptCache().get(checklistReminderStampKey_()) || 0) || 0; } catch (err) { last = 0; }
  var now = now_().getTime();
  if (last && now >= last && (now - last) < CHECKLIST_REMINDER_GAP_MS_) return false;
  return true;
}

function markChecklistRemindersRan_() {
  try { CacheService.getScriptCache().put(checklistReminderStampKey_(), String(now_().getTime()), 21600); } catch (err) {}
}

function listLogsToday_(body, user) {
  // Today's list is a read. Missing tabs read as empty until a write or setup
  // creates them, so the first Checklists open does not wait on schema work,
  // overdue scans, or reminder email.
  if (!logSheetsReady_()) {
    var clock = chicagoNowClock_();
    var allowed = logStoresFor_(user, 'logs');
    var storeFilter = String((body && body.store) || '').trim().toUpperCase();
    if (storeFilter && storeFilter !== 'ALL') {
      storeFilter = assertPhysicalStore_(storeFilter);
      if (allowed.indexOf(storeFilter) === -1) throw fail_('That store is outside your account.', 'forbidden');
      allowed = [storeFilter];
    }
    return {
      ok: true,
      needsSetup: true,
      today: clock.key,
      nowMinutes: clock.minutes,
      items: [],
      waste: {},
      followUps: [],
      stores: allowed.map(function (code) {
        return { code: code, label: PHYSICAL_STORE_LABELS[code] || code };
      })
    };
  }
  return logTodayPayload_(body || {}, user);
}

function ensureChecklistSheets_(user) {
  if (!user) throw fail_('Sign in to open checklists.', 'unauthorized');
  var created = ensureLogSheets_();
  return { ok: true, created: created.created || [] };
}

function runChecklistReminders_(user) {
  if (!user) throw fail_('Sign in to open checklists.', 'unauthorized');
  ensureLogSheets_();
  // Follow-up temperature emails still go out when the incomplete-checklist
  // switch is off. A short pause keeps a second Checklists open from repeating
  // the same reminder pass. The daily 8:15am job still runs the full summary.
  var ran = false;
  var result = { sent: 0, overdue: 0, summaries: 0 };
  if (shouldRunChecklistReminders_()) {
    try { result = checklistReminders_({ summary: false }) || result; } catch (err) {}
    markChecklistRemindersRan_();
    ran = true;
  }
  return { ok: true, ran: ran, sent: result.sent || 0, overdue: result.overdue || 0 };
}

function logOpenFollowUps_(stores, entryRows, answersByEntry) {
  var allowed = {};
  (stores || []).forEach(function (code) { allowed[code] = true; });
  var entries = {};
  (entryRows || logEntries_()).forEach(function (row) { entries[String(row.entryId)] = row; });
  var list = [];
  var answers = [];
  if (answersByEntry) {
    Object.keys(answersByEntry).forEach(function (id) {
      answers = answers.concat(answersByEntry[id] || []);
    });
  } else {
    answers = rowsToObjects_(getSheet_('LogAnswers'));
  }
  answers.forEach(function (answer) {
    if (String(answer.followUp) !== 'open') return;
    var entry = entries[String(answer.entryId)];
    if (!entry || !allowed[String(entry.store)]) return;
    list.push({
      answerId: String(answer.answerId || ''),
      entryId: String(entry.entryId || ''),
      store: String(entry.store || ''),
      templateId: String(entry.templateId || ''),
      templateName: String(entry.templateName || ''),
      dayKey: logDayKey_(entry.dayKey),
      slotKey: String(entry.slotKey || ''),
      slotLabel: String(entry.slotLabel || ''),
      windowKey: String(entry.windowKey || ''),
      label: String(answer.label || ''),
      reading: String(answer.reading || ''),
      recheckReading: String(answer.recheckReading || ''),
      correctiveNote: String(answer.correctiveNote || ''),
      rangeLabel: logRangeLabel_(answer.minF, answer.maxF)
    });
  });
  list.sort(function (a, b) {
    if (a.dayKey === b.dayKey) return a.label.localeCompare(b.label);
    return a.dayKey < b.dayKey ? 1 : -1;
  });
  return list;
}

function logFormPayload_(template, store, dayKey, slot, user) {
  var clock = chicagoNowClock_();
  var key = logWindowKey_(template.templateId, store, dayKey, slot.key);
  var entry = logEntryByWindow_(key);
  var answers = {};
  logAnswersFor_(entry && entry.entryId).forEach(function (row) { answers[String(row.itemId)] = row; });
  var items = logItemsFor_(template.templateId).map(function (item) {
    var pub = publicLogItem_(item);
    var answer = answers[String(item.itemId)] || null;
    pub.checked = !!(answer && logFlag_(answer.checked));
    pub.note = answer ? String(answer.note || '') : '';
    pub.mediaKeys = answer ? parseMediaUrlList_(answer.mediaKeys) : [];
    pub.reading = answer && answer.reading != null && String(answer.reading) !== '' ? String(answer.reading) : '';
    pub.correctiveNote = answer ? String(answer.correctiveNote || '') : '';
    pub.correctiveMedia = answer ? parseMediaUrlList_(answer.correctiveMedia) : [];
    pub.recheckReading = answer && answer.recheckReading != null && String(answer.recheckReading) !== '' ? String(answer.recheckReading) : '';
    pub.reason = answer ? String(answer.reason || '') : '';
    pub.dollarValue = answer ? (Number(answer.dollarValue) || 0) : 0;
    pub.outOfRange = !!(answer && logFlag_(answer.outOfRange));
    pub.followUp = answer ? String(answer.followUp || 'none') : 'none';
    pub.answerId = answer ? String(answer.answerId || '') : '';
    return pub;
  });
  var occurrence = logOccurrence_(template, store, dayKey, slot, clock, entry);
  return {
    ok: true,
    template: publicLogTemplate_(template, null, user),
    store: store,
    storeLabel: PHYSICAL_STORE_LABELS[store] || store,
    dayKey: logDayKey_(dayKey) || dayKey,
    slotKey: slot.key,
    slotLabel: slot.label,
    occurrence: occurrence,
    items: items
  };
}

function logFindSlot_(template, slotKey) {
  var found = null;
  logSlots_(template).forEach(function (slot) {
    if (slot.key === String(slotKey || '')) found = slot;
  });
  if (!found) throw fail_('That checklist time was not found.', 'bad-request');
  return found;
}

function logAssertDay_(dayKey) {
  var raw = dayKey == null || String(dayKey).trim() === '' ? chicagoNowClock_().key : dayKey;
  var key = logDayKey_(raw);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) throw fail_('That date was not understood.', 'bad-request');
  var clock = chicagoNowClock_();
  if (key > clock.key) throw fail_('That checklist is not open yet.', 'bad-request');
  return key;
}

function getLogForm_(body, user) {
  ensureLogSheets_();
  var store = requireCapabilityAtStore_(user, body.store, 'logs');
  var template = findLogTemplate_(body.templateId);
  if (!templateAppliesToStore_(template, store)) throw fail_('That checklist is not used at ' + store + '.', 'bad-store');
  if (logIsWeekly_(template)) {
    var weekly = logResolveFormDay_(template, body.dayKey);
    return logDecorateForm_(logFormPayload_(template, store, weekly.dayKey, logWeeklySlot_(template, weekly.dayKey), user), user);
  }
  var dayKey = logAssertDay_(body.dayKey || chicagoNowClock_().key);
  var slot = logFindSlot_(template, body.slotKey);
  return logDecorateForm_(logFormPayload_(template, store, dayKey, slot, user), user);
}

function logMediaKeys_(raw, store) {
  var keys = parseMediaUrlList_(raw);
  if (keys.length > 3) throw fail_('Limit of 3 photos per line.', 'media-limit');
  keys.forEach(function (key) {
    var parsed = parseLogObjectKey_(key);
    if (!parsed || parsed.store !== store) throw fail_('A photo does not belong to this store.', 'bad-media');
  });
  return serializeMediaUrlList_(keys);
}

function submitLog_(body, user) {
  ensureLogSheets_();
  var store = requireCapabilityAtStore_(user, body.store, 'logs');
  var template = findLogTemplate_(body.templateId);
  if (!logRowActive_(template.active)) throw fail_('That checklist is turned off.', 'bad-request');
  if (!templateAppliesToStore_(template, store)) throw fail_('That checklist is not used at ' + store + '.', 'bad-store');
  if (logJobSignoff_(template)) throw fail_('This checklist saves each job as it is checked.', 'bad-request');
  var dayKey = logAssertDay_(body.dayKey || chicagoNowClock_().key);
  var slot = logFindSlot_(template, body.slotKey);
  var items = logItemsFor_(template.templateId);
  if (!items.length) throw fail_('This checklist has no lines yet.', 'bad-request');
  var incoming = {};
  (Array.isArray(body.answers) ? body.answers : []).forEach(function (answer) {
    if (answer && answer.itemId) incoming[String(answer.itemId)] = answer;
  });
  var logType = String(template.logType || 'check');
  var built = [];
  var issueCount = 0;
  var wasteTotal = 0;
  var issueMail = [];
  items.forEach(function (item) {
    var raw = incoming[String(item.itemId)];
    if (!raw) throw fail_('Fill in every line before saving. Still open: ' + item.label, 'bad-request');
    var row = {
      itemId: String(item.itemId),
      label: String(item.label || ''),
      checked: '',
      note: clipText_(raw.note, 2000, 'Note'),
      mediaKeys: logMediaKeys_(raw.mediaKeys, store),
      reading: '',
      unit: String(item.unit || ''),
      minF: item.minF || '',
      maxF: item.maxF || '',
      outOfRange: 'false',
      correctiveNote: '',
      correctiveMedia: '',
      recheckReading: '',
      recheckOutOfRange: 'false',
      reason: '',
      costPerUnit: item.costPerUnit || '',
      dollarValue: '',
      followUp: 'none'
    };
    if (logType === 'temp') {
      var reading = logReading_(raw.reading, item.minF, item.maxF);
      if (reading.missing) throw fail_('Enter a temperature for ' + item.label + '.', 'bad-request');
      row.reading = String(reading.value);
      if (reading.outOfRange) {
        var corrective = clipText_(raw.correctiveNote, 2000, 'Corrective action');
        if (!corrective) {
          throw fail_(item.label + ' is outside the safe range. Write what you did, then take the temperature again.', 'bad-request');
        }
        var again = logReading_(raw.recheckReading, item.minF, item.maxF);
        if (again.missing) throw fail_(item.label + ' needs a recheck temperature.', 'bad-request');
        row.outOfRange = 'true';
        row.correctiveNote = corrective;
        row.correctiveMedia = logMediaKeys_(raw.correctiveMedia, store);
        row.recheckReading = String(again.value);
        row.recheckOutOfRange = again.outOfRange ? 'true' : 'false';
        row.followUp = again.outOfRange ? 'open' : 'resolved';
        if (!again.outOfRange) {
          row.resolvedByName = String(user.name || '');
          row.resolvedAt = now_().toISOString();
          row.resolvedNote = 'Recheck was back in range.';
        }
        issueCount++;
        issueMail.push({
          label: row.label,
          reading: row.reading,
          rangeLabel: logRangeLabel_(item.minF, item.maxF),
          corrective: corrective,
          recheck: row.recheckReading,
          followUp: row.followUp
        });
      }
    } else if (logType === 'waste') {
      var qty = raw.quantity == null || String(raw.quantity).trim() === '' ? 0 : Number(raw.quantity);
      if (raw.reading != null && String(raw.reading).trim() !== '' && (raw.quantity == null || String(raw.quantity).trim() === '')) {
        qty = Number(raw.reading);
      }
      if (!isFinite(qty) || qty < 0) throw fail_('Enter a quantity of 0 or more for ' + item.label + '.', 'bad-request');
      var reason = '';
      if (qty > 0) {
        reason = clipText_(raw.reason, 80, 'Reason');
        if (!reason) throw fail_('Add a reason for ' + item.label + '.', 'bad-request');
      }
      var dollars = logWasteDollars_(qty, item.costPerUnit);
      row.reading = String(qty);
      row.reason = reason;
      row.dollarValue = dollars;
      wasteTotal += dollars;
    } else if (!logFlag_(raw.checked)) {
      throw fail_('Check every line before saving. Still open: ' + item.label, 'bad-request');
    } else {
      row.checked = 'true';
    }
    built.push(row);
  });
  wasteTotal = Math.round(wasteTotal * 100) / 100;
  var status = issueCount ? 'done_issues' : 'done';
  var windowKey = logWindowKey_(template.templateId, store, dayKey, slot.key);
  var existing = logEntryByWindow_(windowKey);
  var entryId = existing ? String(existing.entryId) : Utilities.getUuid();
  var stamp = now_().toISOString();
  var entryFields = {
    templateId: String(template.templateId),
    templateName: String(template.name || ''),
    logType: logType,
    store: store,
    dayKey: dayKey,
    windowKey: windowKey,
    slotKey: slot.key,
    slotLabel: slot.label,
    dueMinutes: slot.due,
    status: status,
    completedByUserId: String(user.userId || ''),
    completedByName: String(user.name || ''),
    completedByEmail: String(user.email || ''),
    completedAt: stamp,
    issueCount: issueCount,
    wasteTotal: wasteTotal
  };
  if (!existing) {
    entryFields.entryId = entryId;
    entryFields.overdueNotifiedOn = '';
    entryFields.createdAt = stamp;
    appendRowByHeaders_(getSheet_('LogEntries'), entryFields);
  } else {
    writeSheetFields_('LogEntries', 'entryId', entryId, entryFields);
    deleteRowsWhere_('LogAnswers', 'entryId', entryId);
  }
  built.forEach(function (row) {
    row.answerId = Utilities.getUuid();
    row.entryId = entryId;
    if (!row.resolvedByName) {
      row.resolvedByName = '';
      row.resolvedAt = '';
      row.resolvedNote = '';
    }
    row.followUpNotifiedOn = '';
    appendRowByHeaders_(getSheet_('LogAnswers'), row);
  });
  var mail = { attempted: 0, sent: 0 };
  if (issueMail.length) mail = checklistRangeMail_(store, template, slot, user, issueMail, dayKey);
  var form = logFormPayload_(template, store, dayKey, slot, user);
  form.emailStatus = mail.attempted ? (mail.sent ? 'ok' : 'failed') : 'none';
  form.emailMessage = mail.attempted
    ? (mail.sent ? 'Managers were emailed about the out-of-range temperature.' : 'Saved. The manager email did not send. Do not enter it again.')
    : '';
  return form;
}

function logStoresForTemplate_(user, template) {
  return logStoresFor_(user, 'logs').filter(function (code) {
    return templateAppliesToStore_(template, code);
  }).map(function (code) {
    return { code: code, label: PHYSICAL_STORE_LABELS[code] || code };
  });
}

function openLog_(body, user) {
  ensureLogSheets_();
  var template = findLogTemplate_(body.templateId);
  if (!logRowActive_(template.active)) throw fail_('That checklist is turned off.', 'bad-request');
  var asked = String(body.store || '').trim();
  if (!asked) {
    var choices = logStoresForTemplate_(user, template);
    if (!choices.length) throw fail_('That checklist is not used at your stores.', 'bad-store');
    return {
      ok: true,
      pickStore: true,
      template: publicLogTemplate_(template, null, user),
      stores: choices
    };
  }
  var store = requireCapabilityAtStore_(user, asked, 'logs');
  if (!templateAppliesToStore_(template, store)) throw fail_('That checklist is not used at ' + store + '.', 'bad-store');
  var clock = chicagoNowClock_();
  var items = logIsWeekly_(template)
    ? [logWeeklyOccurrence_(template, store, clock)]
    : logOccurrencesFor_(template, store, clock.key, clock);
  var best = null;
  items.forEach(function (item) {
    if (!best || logRank_(item) < logRank_(best) || (logRank_(item) === logRank_(best) && item.dueMinutes < best.dueMinutes)) best = item;
  });
  if (!best) throw fail_('That checklist has no times set.', 'bad-request');
  if (best) best.dayKey = logDayKey_(best.dayKey) || best.dayKey;
  return { ok: true, occurrence: best };
}

function resolveLogFollowUp_(body, user) {
  ensureLogSheets_();
  var answerId = String(body.answerId || '').trim();
  var answer = findSheetRow_('LogAnswers', 'answerId', answerId);
  if (!answer) throw fail_('That follow-up was not found.', 'not-found');
  if (String(answer.followUp) !== 'open') throw fail_('That follow-up is already resolved.', 'bad-request');
  var entry = findSheetRow_('LogEntries', 'entryId', answer.entryId);
  if (!entry) throw fail_('That checklist log was not found.', 'not-found');
  if (!userHasCapabilityAtStore_(user, entry.store, 'logs.report')) {
    throw fail_('Your account cannot do that at ' + entry.store + '.', 'forbidden');
  }
  var note = clipText_(body.note, 500, 'Note') || 'Marked resolved.';
  writeSheetFields_('LogAnswers', 'answerId', answerId, {
    followUp: 'resolved',
    resolvedByName: String(user.name || ''),
    resolvedAt: now_().toISOString(),
    resolvedNote: note
  });
  try {
    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) SpreadsheetApp.flush();
  } catch (flushErr) {}
  return { ok: true, answerId: answerId, followUps: logOpenFollowUps_(logStoresFor_(user, 'logs.report')) };
}

function logDateKey_(value, fallback) {
  if (value == null || String(value).trim() === '') return fallback;
  var key = logDayKey_(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) throw fail_('That date was not understood.', 'bad-request');
  return key;
}

function logStoreDayStats_(store, dayKey, templates) {
  var done = 0;
  var missed = 0;
  var issues = 0;
  var waste = 0;
  var entries = {};
  logEntries_().forEach(function (row) {
    if (String(row.store) === store && logDayKey_(row.dayKey) === dayKey) entries[String(row.windowKey)] = row;
  });
  templates.forEach(function (template) {
    if (!logRowActive_(template.active)) return;
    if (parseAppliesTo_(template.appliesTo).stores.indexOf(store) === -1) return;
    if (logIsWeekly_(template) && logWeekEndFor_(dayKey, logWeeklyDay_(template)) !== dayKey) return;
    logSlots_(template).forEach(function (slot) {
      var key = logWindowKey_(template.templateId, store, dayKey, slot.key);
      var entry = entries[key];
      var saved = entry ? String(entry.status || '') : '';
      var live = logSlotLive_(template, dayKey, slot);
      if (saved === 'done' || saved === 'done_issues') {
        done++;
        issues += Number(entry.issueCount) || 0;
        if (String(entry.logType) === 'waste') waste += Number(entry.wasteTotal) || 0;
      } else if (live) {
        missed++;
      }
    });
  });
  return {
    store: store,
    dayKey: dayKey,
    done: done,
    missed: missed,
    issues: issues,
    waste: Math.round(waste * 100) / 100,
    wasteLabel: logMoney_(waste)
  };
}

function listLogReport_(body, user) {
  ensureLogSheets_();
  var allowed = logStoresFor_(user, 'logs.report');
  if (!allowed.length) throw fail_('Your account cannot do that.', 'forbidden');
  var clock = chicagoNowClock_();
  var from = logDateKey_(body.from, addCalendarDaysKey_(clock, -6).key);
  var to = logDateKey_(body.to, clock.key);
  if (from > to) {
    var swap = from;
    from = to;
    to = swap;
  }
  var storeFilter = String(body.store || '').trim().toUpperCase();
  if (storeFilter && storeFilter !== 'ALL') {
    storeFilter = assertPhysicalStore_(storeFilter);
    if (allowed.indexOf(storeFilter) === -1) throw fail_('That store is outside your account.', 'forbidden');
  } else {
    storeFilter = '';
  }
  var templateFilter = String(body.templateId || '').trim();
  var stores = storeFilter ? [storeFilter] : allowed.slice();
  var templates = logTemplates_().filter(function (row) {
    var applies = parseAppliesTo_(row.appliesTo).stores;
    for (var i = 0; i < stores.length; i++) {
      if (applies.indexOf(stores[i]) !== -1) return true;
    }
    return false;
  });
  var yesterday = addCalendarDaysKey_(clock, -1).key;
  var summary = stores.map(function (store) {
    return logStoreDayStats_(store, yesterday, templates);
  });
  var entryRows = logEntries_().filter(function (row) {
    if (stores.indexOf(String(row.store)) === -1) return false;
    var day = logDayKey_(row.dayKey);
    // A weekly entry is stored under its complete-by date, which can be later
    // than today. Show it when its week overlaps the chosen dates.
    var weeklyTpl = logTemplates_().filter(function (t) { return String(t.templateId) === String(row.templateId) && logIsWeekly_(t); })[0];
    if (weeklyTpl && day) {
      if (day < from || logAddDays_(day, -6) > to) return false;
    } else if (!day || day < from || day > to) return false;
    if (templateFilter && String(row.templateId) !== templateFilter) return false;
    return true;
  });
  entryRows.sort(function (a, b) {
    if (a.dayKey === b.dayKey) return String(a.templateName).localeCompare(String(b.templateName));
    return a.dayKey < b.dayKey ? 1 : -1;
  });
  var entryIds = {};
  entryRows.forEach(function (row) { entryIds[String(row.entryId)] = row; });
  var issues = [];
  rowsToObjects_(getSheet_('LogAnswers')).forEach(function (answer) {
    if (!logFlag_(answer.outOfRange)) return;
    var entry = entryIds[String(answer.entryId)];
    if (!entry) return;
    issues.push({
      answerId: String(answer.answerId || ''),
      entryId: String(entry.entryId || ''),
      store: String(entry.store || ''),
      dayKey: logDayKey_(entry.dayKey),
      templateId: String(entry.templateId || ''),
      templateName: String(entry.templateName || ''),
      slotLabel: String(entry.slotLabel || ''),
      slotKey: String(entry.slotKey || ''),
      label: String(answer.label || ''),
      reading: String(answer.reading || ''),
      recheckReading: String(answer.recheckReading || ''),
      recheckOutOfRange: logFlag_(answer.recheckOutOfRange),
      correctiveNote: String(answer.correctiveNote || ''),
      followUp: String(answer.followUp || ''),
      resolvedNote: String(answer.resolvedNote || ''),
      resolvedByName: String(answer.resolvedByName || ''),
      rangeLabel: logRangeLabel_(answer.minF, answer.maxF),
      completedByName: String(entry.completedByName || '')
    });
  });
  var wasteMap = {};
  var wasteTotal = 0;
  entryRows.forEach(function (row) {
    if (String(row.logType) !== 'waste') return;
    var status = String(row.status || '');
    if (status !== 'done' && status !== 'done_issues') return;
    var amount = Number(row.wasteTotal) || 0;
    var wasteDay = logDayKey_(row.dayKey);
    var bucket = wasteDay + '|' + String(row.store);
    if (!wasteMap[bucket]) wasteMap[bucket] = { dayKey: wasteDay, store: String(row.store), total: 0 };
    wasteMap[bucket].total = Math.round((wasteMap[bucket].total + amount) * 100) / 100;
    wasteTotal = Math.round((wasteTotal + amount) * 100) / 100;
  });
  var wasteDays = Object.keys(wasteMap).map(function (key) { return wasteMap[key]; });
  wasteDays.sort(function (a, b) {
    if (a.dayKey === b.dayKey) return a.store.localeCompare(b.store);
    return a.dayKey < b.dayKey ? 1 : -1;
  });
  return {
    ok: true,
    today: clock.key,
    yesterday: yesterday,
    from: from,
    to: to,
    stores: allowed.map(function (code) {
      return { code: code, label: PHYSICAL_STORE_LABELS[code] || code };
    }),
    templates: templates.map(function (row) {
      return { templateId: String(row.templateId), name: String(row.name || ''), logType: String(row.logType || ''), kind: logKindId_(row) };
    }).sort(function (a, b) { return a.name.localeCompare(b.name); }),
    summary: summary,
    entries: entryRows.map(function (row) {
      return {
        entryId: String(row.entryId || ''),
        templateId: String(row.templateId || ''),
        name: String(row.templateName || ''),
        logType: String(row.logType || ''),
        store: String(row.store || ''),
        dayKey: logDayKey_(row.dayKey),
        slotKey: String(row.slotKey || ''),
        slotLabel: String(row.slotLabel || ''),
        status: String(row.status || ''),
        completedByName: String(row.completedByName || ''),
        completedAt: String(row.completedAt || ''),
        issueCount: Number(row.issueCount) || 0,
        wasteTotal: Number(row.wasteTotal) || 0
      };
    }),
    issues: issues,
    wasteDays: wasteDays,
    wasteTotal: wasteTotal,
    wasteLabel: logMoney_(wasteTotal),
    followUps: logOpenFollowUps_(stores)
  };
}

function parseLogObjectKey_(key) {
  var text = String(key || '');
  if (!text || text.indexOf('..') !== -1 || text.charAt(0) === '/') return null;
  var match = /^logs\/(WPR|CPR|WZ|SPZ)\/[A-Za-z0-9_-]{8,80}\/[A-Za-z0-9._-]{1,80}$/.exec(text);
  if (!match) return null;
  return { store: match[1], key: text };
}

function deleteLogEntry_(body, user) {
  if (!isAdmin_(user)) throw fail_('Only an admin can do that.', 'forbidden');
  ensureLogSheets_();
  var id = String(body.entryId || '').trim();
  if (!id) throw fail_('Checklist run id is required.', 'bad-request');
  var entry = findSheetRow_('LogEntries', 'entryId', id);
  if (!entry) throw fail_('That checklist run was not found.', 'not-found');
  var store = String(entry.store || '');
  deleteRowsWhere_('LogAnswers', 'entryId', id);
  deleteRowsWhere_('LogEntries', 'entryId', id);
  // Today's list, without the reminder pass. The fill page paints this
  // instead of calling listLogsToday right after the delete.
  var today = logTodayPayload_({ store: store }, user);
  today.entryId = id;
  return today;
}

function signLogPhoto_(body, user) {
  var store = requireCapabilityAtStore_(user, body.store, 'logs');
  var cfg = getB2Config_(user);
  var mime = assertAllowedMediaMime_(body.mimeType, body.byteLength);
  if (mime.indexOf('image/') !== 0) throw fail_('Please choose a photo.', 'bad-media');
  var uploadKey = String(body.clientUploadId || '').trim();
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(uploadKey)) throw fail_('Upload id is required.', 'bad-request');
  var objectKey = 'logs/' + store + '/' + uploadKey + '/' + sanitizeMediaFileName_(body.fileName);
  if (!parseLogObjectKey_(objectKey)) throw fail_('Could not name that photo safely.', 'bad-media');
  var dates = amzDates_(now_());
  var host = cfg.bucket + '.' + cfg.endpoint;
  var signed = buildPresignedUrl_({
    method: 'PUT',
    host: host,
    canonicalUri: canonicalUriForKey_(objectKey),
    region: cfg.region,
    accessKeyId: cfg.keyId,
    secretAccessKey: cfg.appKey,
    expiresSeconds: MEDIA_PUT_SECONDS,
    amzDate: dates.amzDate,
    dateStamp: dates.dateStamp,
    contentType: mime
  });
  return {
    ok: true,
    objectKey: objectKey,
    uploadUrl: signed.url,
    method: 'PUT',
    headers: { 'Content-Type': mime },
    expiresIn: MEDIA_PUT_SECONDS
  };
}

function logNotifyRecipients_(store) {
  return listUsers().filter(function (person) {
    if (!isTruthyActive_(person.active)) return false;
    if (String(person.email || '').indexOf('@') === -1) return false;
    return userHasCapabilityAtStore_(person, store, 'logs.report');
  }).map(function (person) {
    return { email: String(person.email), name: String(person.name || '') };
  });
}

function logAppLink_() {
  var url = getAppUrl_();
  if (!url) return '';
  if (url.charAt(url.length - 1) !== '/') url += '/';
  return url + '#/logs';
}

function checklistRangeMail_(store, template, slot, user, issues, dayKey) {
  var people = logNotifyRecipients_(store);
  var result = { attempted: people.length, sent: 0 };
  if (!people.length) return result;
  var lines = issues.map(function (issue) {
    return '• ' + issue.label + ': ' + issue.reading + '°F (' + issue.rangeLabel + ')' +
      '\n  Corrective action: ' + issue.corrective +
      '\n  Recheck: ' + issue.recheck + '°F' +
      '\n  Follow-up: ' + (issue.followUp === 'open' ? 'still open' : 'recheck was back in range');
  });
  var body = 'Hi,\n\nA temperature at ' + (PHYSICAL_STORE_LABELS[store] || store) +
    ' was outside the safe range.\n\n' +
    (template.name || 'Temperature log') + ' · ' + (slot.label || '') + ' · ' + dayKey +
    '\nCompleted by ' + (user.name || user.email || 'a teammate') + '\n\n' +
    lines.join('\n\n');
  var link = logAppLink_();
  if (link) body += '\n\nOpen Checklists: ' + link;
  else body += '\n\nOpen the B6 app and go to Checklists.';
  body += '\n\n— B6 Audit App';
  var notified = [];
  people.forEach(function (person) {
    try {
      MailApp.sendEmail({
        to: person.email,
        subject: 'B6 Checklists: temperature out of range at ' + store,
        body: body
      });
      result.sent++;
      notified.push(person.email);
    } catch (err) {}
  });
  if (result.sent) {
    var entry = logEntryByWindow_(logWindowKey_(template.templateId, store, dayKey, slot.key));
    if (entry) {
      logAnswersFor_(entry.entryId).forEach(function (answer) {
        if (String(answer.followUp) === 'open') {
          writeSheetFields_('LogAnswers', 'answerId', answer.answerId, { followUpNotifiedOn: chicagoNowClock_().key });
        }
      });
    }
  }
  return result;
}

function logDigestKey_(email, dayKey) {
  return normalizeEmailKey_(email) + '|' + dayKey + '|summary';
}

function findAppSettingRow_(key) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('AppSettings');
  if (!sheet) return null;
  var wanted = String(key || '');
  var rows = rowsToObjects_(sheet);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].key) === wanted) return rows[i];
  }
  return null;
}

// Missing row, a blank value, or a read error all mean off. A deploy therefore
// stops incomplete-checklist emails before anyone opens the switch.
function incompleteChecklistEmailsOn_() {
  try {
    var row = findAppSettingRow_(INCOMPLETE_CHECKLIST_EMAIL_KEY_);
    if (!row) return false;
    return isTruthyActive_(row.value);
  } catch (err) {
    return false;
  }
}

function setIncompleteChecklistEmails_(body, user) {
  requireAdmin_(user);
  var enabled = !!(body && (body.enabled === true || String(body.enabled).toLowerCase() === 'true'));
  ensureLogSheet_('AppSettings', APP_SETTINGS_HEADERS);
  var fields = {
    value: enabled ? 'true' : 'false',
    updatedAt: now_().toISOString(),
    updatedBy: user && user.email ? String(user.email) : ''
  };
  if (findAppSettingRow_(INCOMPLETE_CHECKLIST_EMAIL_KEY_)) {
    writeSheetFields_('AppSettings', 'key', INCOMPLETE_CHECKLIST_EMAIL_KEY_, fields);
  } else {
    fields.key = INCOMPLETE_CHECKLIST_EMAIL_KEY_;
    appendRowByHeaders_(getSheet_('AppSettings'), fields);
  }
  return { ok: true, incompleteChecklistEmails: incompleteChecklistEmailsOn_() };
}

function checklistReminders_(opts) {
  var emailIncomplete = incompleteChecklistEmailsOn_();
  var wantSummary = !!(opts && opts.summary) && emailIncomplete;
  ensureLogSheets_();
  var clock = chicagoNowClock_();
  var yesterdayKey = addCalendarDaysKey_(clock, -1).key;
  var templates = logTemplates_().filter(function (row) { return logRowActive_(row.active); });
  var byWindow = {};
  var byEntry = {};
  logEntries_().forEach(function (row) {
    byWindow[String(row.windowKey)] = row;
    byEntry[String(row.entryId)] = row;
  });
  var overdue = [];
  [yesterdayKey, clock.key].forEach(function (dayKey) {
    templates.forEach(function (template) {
      parseAppliesTo_(template.appliesTo).stores.forEach(function (store) {
        if (logIsWeekly_(template) && logWeekEndFor_(dayKey, logWeeklyDay_(template)) !== dayKey) return;
        logSlots_(template).forEach(function (slot) {
          var key = logWindowKey_(template.templateId, store, dayKey, slot.key);
          var entry = byWindow[key] || null;
          var saved = entry ? String(entry.status || '') : '';
          if (saved === 'done' || saved === 'done_issues') return;
          if (!logSlotLive_(template, dayKey, slot)) return;
          if (logComputeStatus_(saved, dayKey, clock, slot.due) !== 'overdue') return;
          if (entry && String(entry.overdueNotifiedOn || '') === clock.key) return;
          overdue.push({ template: template, store: store, dayKey: dayKey, slot: slot, key: key, entry: entry });
        });
      });
    });
  });
  overdue.forEach(function (item) {
    if (item.entry) return;
    var entryId = Utilities.getUuid();
    appendRowByHeaders_(getSheet_('LogEntries'), {
      entryId: entryId,
      templateId: item.template.templateId,
      templateName: item.template.name,
      logType: item.template.logType,
      store: item.store,
      dayKey: item.dayKey,
      windowKey: item.key,
      slotKey: item.slot.key,
      slotLabel: item.slot.label,
      dueMinutes: item.slot.due,
      status: 'open',
      completedByUserId: '',
      completedByName: '',
      completedByEmail: '',
      completedAt: '',
      issueCount: 0,
      wasteTotal: '',
      overdueNotifiedOn: '',
      createdAt: now_().toISOString()
    });
    item.entry = { entryId: entryId, store: item.store };
    byWindow[item.key] = item.entry;
  });
  var followUps = [];
  rowsToObjects_(getSheet_('LogAnswers')).forEach(function (answer) {
    if (String(answer.followUp) !== 'open') return;
    if (String(answer.followUpNotifiedOn || '') === clock.key) return;
    var entry = byEntry[String(answer.entryId)];
    if (!entry) return;
    followUps.push({ answer: answer, entry: entry });
  });
  var recipients = {};
  function bucketFor(email, name) {
    if (!recipients[email]) recipients[email] = { email: email, name: name || '', overdue: [], followUps: [], stores: {} };
    return recipients[email];
  }
  function addForStore(store, bucket, payload) {
    logNotifyRecipients_(store).forEach(function (person) {
      var bundle = bucketFor(person.email, person.name);
      bundle.stores[store] = true;
      bundle[bucket].push(payload);
    });
  }
  overdue.forEach(function (item) {
    if (!emailIncomplete) return;
    addForStore(item.store, 'overdue', item);
  });
  followUps.forEach(function (item) { addForStore(String(item.entry.store), 'followUps', item); });
  if (wantSummary) {
    listUsers().forEach(function (person) {
      if (!isTruthyActive_(person.active)) return;
      if (!userHasCapability_(person, 'logs.report')) return;
      var email = String(person.email || '');
      if (email.indexOf('@') === -1) return;
      var bundle = bucketFor(email, person.name);
      logStoresFor_(person, 'logs.report').forEach(function (store) { bundle.stores[store] = true; });
    });
  }
  var digests = {};
  if (wantSummary) {
    rowsToObjects_(getSheet_('LogDigests')).forEach(function (row) { digests[String(row.digestKey)] = true; });
  }
  var sent = 0;
  var summaries = 0;
  Object.keys(recipients).forEach(function (email) {
    var bundle = recipients[email];
    var digestKey = logDigestKey_(email, clock.key);
    var sendSummary = wantSummary && !digests[digestKey] && Object.keys(bundle.stores).length > 0;
    if (!emailIncomplete) {
      bundle.overdue = [];
      sendSummary = false;
    }
    if (!bundle.overdue.length && !bundle.followUps.length && !sendSummary) return;
    var lines = [];
    if (bundle.overdue.length) {
      lines.push('Overdue checklists:');
      bundle.overdue.forEach(function (item) {
        lines.push('• ' + item.template.name + ' (' + item.store + ') ' + item.dayKey + ' — ' + item.slot.label);
      });
    }
    if (bundle.followUps.length) {
      lines.push('Temperatures still needing a follow-up:');
      bundle.followUps.forEach(function (item) {
        lines.push('• ' + (item.answer.label || 'Temperature') + ' at ' + item.entry.store +
          ' on ' + item.entry.dayKey + ': ' + item.answer.reading + '°F. ' + (item.answer.correctiveNote || ''));
      });
    }
    if (sendSummary) {
      lines.push('Yesterday:');
      Object.keys(bundle.stores).sort().forEach(function (store) {
        var stats = logStoreDayStats_(store, yesterdayKey, templates);
        lines.push('• ' + store + ': ' + stats.done + ' done, ' + stats.missed + ' missed, ' +
          stats.issues + ' out of range, waste ' + stats.wasteLabel);
      });
    }
    var body = 'Hi,\n\n' + lines.join('\n');
    var link = logAppLink_();
    if (link) body += '\n\nOpen Checklists: ' + link;
    else body += '\n\nOpen the B6 app and go to Checklists.';
    body += '\n\n— B6 Audit App';
    try {
      MailApp.sendEmail({
        to: bundle.email,
        subject: bundle.overdue.length ? 'B6 Checklists: overdue logs' : 'B6 Checklists: yesterday at your stores',
        body: body
      });
      sent++;
      bundle.overdue.forEach(function (item) {
        if (item.entry && item.entry.entryId) {
          writeSheetFields_('LogEntries', 'entryId', item.entry.entryId, { overdueNotifiedOn: clock.key });
        }
      });
      bundle.followUps.forEach(function (item) {
        writeSheetFields_('LogAnswers', 'answerId', item.answer.answerId, { followUpNotifiedOn: clock.key });
      });
      if (sendSummary) {
        appendRowByHeaders_(getSheet_('LogDigests'), {
          digestKey: digestKey,
          email: email,
          dayKey: clock.key,
          sentAt: now_().toISOString()
        });
        summaries++;
      }
    } catch (err) {}
  });
  return { sent: sent, overdue: overdue.length, summaries: summaries };
}


// === Sales & Labor Dashboard ===

function constantTimeEqual_(a, b) {
  var sa = String(a || '');
  var sb = String(b || '');
  var maxLen = Math.max(sa.length, sb.length);
  var diff = sa.length ^ sb.length;
  for (var i = 0; i < maxLen; i++) {
    diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0);
  }
  return diff === 0 && sa.length > 0;
}

function authorizedSalesStores_(user) {
  if (!user || !userHasCapability_(user, 'sales')) return [];
  if (isAdmin_(user)) return PHYSICAL_STORE_CODES.slice();
  return PHYSICAL_STORE_CODES.filter(function (code) {
    return userHasCapabilityAtStore_(user, code, 'sales');
  });
}

function validateSalesPayload_(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw fail_('Payload must be a JSON object.', 'bad-payload');
  }
  if (payload.schemaVersion !== 1) {
    throw fail_('Unsupported schemaVersion; expected 1.', 'bad-payload');
  }
  if (!payload.stores || typeof payload.stores !== 'object' || Array.isArray(payload.stores)) {
    throw fail_('Payload must include a stores object keyed by store code.', 'bad-payload');
  }
  var keys = Object.keys(payload.stores);
  if (!keys.length) {
    throw fail_('Payload must include at least one store.', 'bad-payload');
  }
  keys.forEach(function (code) {
    if (PHYSICAL_STORE_CODES.indexOf(code) === -1) {
      throw fail_('Unknown store code in sales payload: ' + code, 'bad-payload');
    }
    var st = payload.stores[code];
    if (!st || typeof st !== 'object' || Array.isArray(st)) {
      throw fail_('Store entry must be an object: ' + code, 'bad-payload');
    }
    if (st.daily != null && !Array.isArray(st.daily)) {
      throw fail_('daily must be an array for store: ' + code, 'bad-payload');
    }
    if (st.weekly != null && !Array.isArray(st.weekly)) {
      throw fail_('weekly must be an array for store: ' + code, 'bad-payload');
    }
    if (st.rollingYear != null) {
      if (typeof st.rollingYear !== 'object' || !Array.isArray(st.rollingYear.series)) {
        throw fail_('rollingYear.series must be an array for store: ' + code, 'bad-payload');
      }
    }
  });
  return keys;
}

// The Sales & Labor snapshot lives in one private Drive file. Reading that file
// on every Home load was slow, so the raw JSON is kept in the script cache in
// chunks (each well under the 100 KB per-key limit) for a few minutes.
function getCachedSalesDashboardJson_() {
  try {
    var cache = CacheService.getScriptCache();
    var meta = cache.get(SALES_DASH_CACHE_PREFIX + 'meta');
    if (meta == null || meta === '') return null;
    var count = parseInt(String(meta), 10);
    if (!isFinite(count) || count < 1 || count > 10 || String(count) !== String(meta).trim()) return null;
    var keys = [];
    for (var i = 0; i < count; i++) keys.push(SALES_DASH_CACHE_PREFIX + i);
    var parts = [];
    for (var j = 0; j < count; j++) {
      var part = cache.get(keys[j]);
      if (part == null) return null;
      parts.push(String(part));
    }
    return parts.join('');
  } catch (err) {
    return null;
  }
}

function clearCachedSalesDashboardJson_() {
  try {
    var cache = CacheService.getScriptCache();
    var metaKey = SALES_DASH_CACHE_PREFIX + 'meta';
    var keys = [metaKey];
    var meta = null;
    try { meta = cache.get(metaKey); } catch (e0) { meta = null; }
    var count = parseInt(String(meta == null ? '' : meta), 10);
    if (!isFinite(count) || count < 1 || count > 10) count = 10;
    for (var i = 0; i < count; i++) keys.push(SALES_DASH_CACHE_PREFIX + i);
    // Drop the meta first so a reader never joins half-replaced chunks.
    for (var k = 0; k < keys.length; k++) cache.remove(keys[k]);
  } catch (err) {}
}

function putCachedSalesDashboardJson_(json) {
  try {
    var text = String(json == null ? '' : json);
    if (!text) return;
    clearCachedSalesDashboardJson_();
    if (text.length > SALES_DASH_CACHE_CHUNK_SIZE * 10) return;
    var cache = CacheService.getScriptCache();
    var chunks = {};
    var count = 0;
    for (var start = 0; start < text.length; start += SALES_DASH_CACHE_CHUNK_SIZE) {
      chunks[SALES_DASH_CACHE_PREFIX + count] = text.slice(start, start + SALES_DASH_CACHE_CHUNK_SIZE);
      count++;
    }
    for (var c = 0; c < count; c++) {
      cache.put(SALES_DASH_CACHE_PREFIX + c, chunks[SALES_DASH_CACHE_PREFIX + c], SALES_DASH_CACHE_TTL_SEC);
    }
    // Meta goes last: it is only written once every chunk is stored.
    cache.put(SALES_DASH_CACHE_PREFIX + 'meta', String(count), SALES_DASH_CACHE_TTL_SEC);
  } catch (err) {
    try { clearCachedSalesDashboardJson_(); } catch (e1) {}
  }
}

function salesDashboardFileId_() {
  var props = PropertiesService.getScriptProperties();
  var fileId = String(props.getProperty(PROP_SALES_DASH_FILE_ID) || '').trim();
  if (fileId) return fileId;
  // Fall back to the file ID recorded in SalesDashMeta row 2, column 5.
  try {
    var ss = activeSpreadsheet_();
    var sheet = ss ? ss.getSheetByName('SalesDashMeta') : null;
    if (sheet && sheet.getLastRow() >= 2) {
      fileId = String(sheet.getRange(2, 5).getValues()[0][0] || '').trim();
    }
  } catch (err) {
    fileId = '';
  }
  return fileId;
}

// forceRefresh skips the script cache and reads the Drive snapshot directly,
// then stores what it read so later loads see the same copy.
function readSalesDashboardFile_(forceRefresh) {
  var cached = forceRefresh ? null : getCachedSalesDashboardJson_();
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (err) {}
  }
  var fileId = salesDashboardFileId_();
  if (!fileId) return null;
  var file = DriveApp.getFileById(fileId);
  var raw = String(file.getBlob().getDataAsString() || '').trim();
  if (!raw) return null;
  var parsed = JSON.parse(raw);
  putCachedSalesDashboardJson_(raw);
  return parsed;
}

function writeSalesDashboardMeta_(meta) {
  try {
    var ss = activeSpreadsheet_();
    if (!ss) return;
    var sheet = ss.getSheetByName('SalesDashMeta');
    if (!sheet) {
      sheet = ss.insertSheet('SalesDashMeta');
      sheet.appendRow(['updatedAt', 'ingestedAt', 'stores', 'throughDatesJson', 'fileId']);
    }
    var row = [
      String(meta.updatedAt || ''),
      String(meta.ingestedAt || ''),
      (meta.stores || []).join(','),
      JSON.stringify(meta.throughDates || {}),
      String(meta.fileId || '')
    ];
    if (sheet.getLastRow() >= 2) {
      for (var c = 0; c < row.length; c++) {
        sheet.getRange(2, c + 1).setValue(row[c]);
      }
    } else {
      sheet.appendRow(row);
    }
    forgetSheet_('SalesDashMeta');
  } catch (err) {}
}

function ingestSalesDashboard_(body) {
  var props = PropertiesService.getScriptProperties();
  var expected = String(props.getProperty(PROP_SALES_DASH_INGEST_KEY) || '').trim();
  if (!expected) {
    throw fail_('Sales dashboard ingest key is not configured.', 'ingest-not-configured');
  }
  var provided = String((body && body.ingestKey) || '').trim();
  if (!constantTimeEqual_(provided, expected)) {
    throw fail_('Invalid sales dashboard ingest key.', 'unauthorized');
  }
  var payload = body && body.payload;
  validateSalesPayload_(payload);

  var mode = String((body && body.mode) || 'replace').toLowerCase().trim();
  if (mode !== 'replace' && mode !== 'merge') {
    throw fail_('mode must be "replace" or "merge".', 'bad-payload');
  }

  // Runs inside doPost's withLock_() script lock.
    var ingestedAt = now_().toISOString();
    var existing = null;
    if (mode === 'merge') {
      try { existing = readSalesDashboardFile_(); } catch (err) { existing = null; }
    }
    var mergedStores = {};
    if (existing && existing.stores && typeof existing.stores === 'object') {
      Object.keys(existing.stores).forEach(function (code) {
        if (PHYSICAL_STORE_CODES.indexOf(code) !== -1) {
          mergedStores[code] = existing.stores[code];
        }
      });
    }
    Object.keys(payload.stores).forEach(function (code) {
      mergedStores[code] = payload.stores[code];
    });

    var updatedAt = String(payload.updatedAt || ingestedAt);
    var snapshot = {
      schemaVersion: 1,
      updatedAt: updatedAt,
      ingestedAt: ingestedAt,
      timezone: String(payload.timezone || 'America/Chicago'),
      stores: mergedStores
    };
    var json = JSON.stringify(snapshot);

    var fileId = String(props.getProperty(PROP_SALES_DASH_FILE_ID) || '').trim();
    if (fileId) {
      DriveApp.getFileById(fileId).setContent(json);
    } else {
      var created = DriveApp.createFile('b6-sales-dashboard-data.json', json, 'application/json');
      fileId = created.getId();
      props.setProperty(PROP_SALES_DASH_FILE_ID, fileId);
    }
    // Fresh pushes show up right away instead of waiting for the cache to expire.
    putCachedSalesDashboardJson_(json);

    var storeCodes = PHYSICAL_STORE_CODES.filter(function (c) { return !!mergedStores[c]; });
    var throughDates = {};
    storeCodes.forEach(function (c) {
      var st = mergedStores[c];
      if (st && st.throughDate) {
        throughDates[c] = String(st.throughDate);
      } else if (st && Array.isArray(st.daily) && st.daily.length) {
        var lastDay = st.daily[st.daily.length - 1];
        if (lastDay && lastDay.date) throughDates[c] = String(lastDay.date);
      }
    });

    writeSalesDashboardMeta_({
      updatedAt: updatedAt,
      ingestedAt: ingestedAt,
      stores: storeCodes,
      throughDates: throughDates,
      fileId: fileId
    });

    return {
      ok: true,
      updatedAt: updatedAt,
      ingestedAt: ingestedAt,
      mode: mode,
      stores: storeCodes,
      throughDates: throughDates
    };
}

function ensureGuestCommentsSheet_() {
  var sheet = ensureCertSheet_(GUEST_COMMENTS_SHEET, GUEST_COMMENTS_HEADERS_);
  return sheet;
}

// Idempotent sheet setup helper (creates missing tabs/headers, never wipes existing rows).
function setupSheet() {
  ensureGuestCommentsSheet_();
  return { ok: true, sheets: [GUEST_COMMENTS_SHEET] };
}

function stripPiiText_(text) {
  var s = String(text == null ? '' : text);
  if (!s) return '';
  s = s.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted]');
  s = s.replace(/(?:\+?1[-.\s]?)?(?:\(\d{3}\)|\d{3})[-.\s]?\d{3}[-.\s]?\d{4}\b/g, '[redacted]');
  return s.replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}

function inferCommentSentiment_(rating, ratingMax) {
  var r = Number(rating);
  var m = Number(ratingMax);
  if (!isFinite(r) || !isFinite(m) || m <= 0) return '';
  var scaled = (r / m) * 5;
  if (scaled >= 4) return 'positive';
  if (scaled <= 2) return 'negative';
  return 'neutral';
}

function buildGuestCommentId_(store, source, date, cleanComment) {
  var norm = String(cleanComment || '').toLowerCase().replace(/\s+/g, ' ').trim();
  var key = String(store || '').toUpperCase() + '|' + String(source || '').toLowerCase().trim() + '|' + String(date || '').slice(0, 10) + '|' + norm;
  return 'gc_' + sha256Hex_(key).slice(0, 24);
}

// Reviewer names are shown as the first name only. Generic labels stay whole.
var GENERIC_REVIEWER_NAMES_ = {
  'anonymous': true,
  'guest': true,
  'valued guest': true,
  'verified guest': true,
  'google user': true,
  'a google user': true
};

function firstNameOnly_(name) {
  var s = String(name == null ? '' : name).replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (GENERIC_REVIEWER_NAMES_[s.toLowerCase()]) return s;
  var parts = s.split(' ');
  var first = parts[0];
  if (/^(dr|mr|mrs|ms)\.?$/i.test(first) && parts.length > 1) first = parts[1];
  // "Smith, Jane" style: the first name comes after the comma.
  if (/,$/.test(first) && parts.length > 1) first = parts[1];
  first = first.replace(/,$/, '');
  var initials = first.match(/^([^\s.]\.)[^\s.]+\.$/);
  if (initials) first = initials[1];
  return first;
}

function ingestGuestComments_(body) {
  var props = PropertiesService.getScriptProperties();
  var expected = String(props.getProperty(PROP_SALES_DASH_INGEST_KEY) || '').trim();
  if (!expected) {
    throw fail_('Sales dashboard ingest key is not configured.', 'ingest-not-configured');
  }
  var provided = String((body && body.ingestKey) || '').trim();
  if (!constantTimeEqual_(provided, expected)) {
    throw fail_('Invalid sales dashboard ingest key.', 'unauthorized');
  }
  var items = body && body.comments;
  if (!Array.isArray(items)) {
    throw fail_('comments must be an array.', 'bad-payload');
  }

  var sheet = ensureGuestCommentsSheet_();
  var values = sheet.getDataRange().getValues();
  var existingIds = {};
  var headerRow = values.length ? values[0] : GUEST_COMMENTS_HEADERS_;
  var idCol = -1;
  for (var h = 0; h < headerRow.length; h++) {
    if (String(headerRow[h] || '').trim() === 'commentId') {
      idCol = h;
      break;
    }
  }
  var existingCount = 0;
  for (var r = 1; r < values.length; r++) {
    var cid = idCol >= 0 ? String(values[r][idCol] || '').trim() : '';
    if (cid) existingIds[cid] = true;
    existingCount++;
  }

  var ingestedAt = now_().toISOString();
  var added = 0;
  var skippedDuplicates = 0;
  var skippedBlank = 0;

  for (var i = 0; i < items.length; i++) {
    var item = items[i];
    if (!item || typeof item !== 'object') {
      throw fail_('Each comment entry must be an object.', 'bad-payload');
    }
    var rawComment = String(item.comment == null ? '' : item.comment).trim();
    if (!rawComment) {
      skippedBlank++;
      continue;
    }
    var store = String(item.store || '').toUpperCase().trim();
    if (PHYSICAL_STORE_CODES.indexOf(store) === -1) {
      throw fail_('Invalid store code in comment: ' + store, 'bad-payload');
    }
    var date = String(item.date || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw fail_('Invalid comment date (expected YYYY-MM-DD): ' + date, 'bad-payload');
    }
    var cleanComment = stripPiiText_(rawComment);
    if (!cleanComment) {
      skippedBlank++;
      continue;
    }
    var source = String(item.source || 'Other').trim() || 'Other';
    var hasRating = item.rating !== null && item.rating !== undefined && item.rating !== '' && isFinite(Number(item.rating));
    var rating = hasRating ? Number(item.rating) : '';
    var hasRatingMax = item.ratingMax !== null && item.ratingMax !== undefined && item.ratingMax !== '' && isFinite(Number(item.ratingMax)) && Number(item.ratingMax) > 0;
    var ratingMax = hasRatingMax ? Number(item.ratingMax) : (hasRating ? 5 : '');
    var reviewerName = firstNameOnly_(stripPiiText_(item.reviewerName || ''));
    var employeeMentioned = stripPiiText_(item.employeeMentioned || '');
    var sentiment = String(item.sentiment || '').toLowerCase().trim();
    if (!sentiment && hasRating) {
      sentiment = inferCommentSentiment_(rating, ratingMax);
    }
    var commentId = String(item.commentId || '').trim();
    if (!commentId) {
      commentId = buildGuestCommentId_(store, source, date, cleanComment);
    }
    if (existingIds[commentId]) {
      skippedDuplicates++;
      continue;
    }
    existingIds[commentId] = true;
    sheet.appendRow([
      commentId,
      store,
      date,
      source,
      rating,
      ratingMax,
      cleanComment,
      reviewerName,
      employeeMentioned,
      sentiment,
      ingestedAt
    ]);
    added++;
  }

  if (added > 0) {
    forgetSheet_(GUEST_COMMENTS_SHEET);
    try { CacheService.getScriptCache().remove(GUEST_COMMENTS_CACHE_KEY); } catch (cacheErr) {}
  }

  return {
    ok: true,
    added: added,
    skippedDuplicates: skippedDuplicates,
    skippedBlank: skippedBlank,
    total: existingCount + added
  };
}

// Raw GuestComments rows (every store) are cached briefly as JSON. Dates become
// ISO strings, which the row reader below already understands. Callers still
// scope the rows to the viewer's allowed stores after this returns.
function readGuestCommentRows_(forceRefresh) {
  try {
    var hit = forceRefresh ? null : CacheService.getScriptCache().get(GUEST_COMMENTS_CACHE_KEY);
    if (hit) {
      var parsed = JSON.parse(hit);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {}
  var ss = activeSpreadsheet_();
  if (!ss) return [];
  var sheet = ss.getSheetByName(GUEST_COMMENTS_SHEET);
  if (!sheet) return [];
  var values = sheet.getDataRange().getValues();
  try {
    var plain = values.map(function (row) {
      return row.map(function (cell) {
        if (cell instanceof Date) return isNaN(cell.getTime()) ? '' : cell.toISOString();
        return cell;
      });
    });
    var json = JSON.stringify(plain);
    if (json.length <= GUEST_COMMENTS_CACHE_MAX_CHARS) {
      CacheService.getScriptCache().put(GUEST_COMMENTS_CACHE_KEY, json, GUEST_COMMENTS_CACHE_TTL_SEC);
    }
  } catch (cacheErr) {}
  return values;
}

function readGuestCommentsForStores_(allowedStores, forceRefresh) {
  if (!allowedStores || !allowedStores.length) return [];
  var values = readGuestCommentRows_(forceRefresh);
  if (!values || values.length < 2) return [];

  var headers = values[0].map(function (h) { return String(h || '').trim(); });
  var idx = {};
  headers.forEach(function (h, i) { if (h) idx[h] = i; });

  var cutoffDate = new Date(now_().getTime() - GUEST_COMMENTS_LOOKBACK_DAYS * 86400000);
  var cutoffIso = cutoffDate.toISOString().slice(0, 10);

  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var store = String(idx.store != null ? row[idx.store] : '').toUpperCase().trim();
    if (allowedStores.indexOf(store) === -1) continue;

    var comment = String(idx.comment != null ? row[idx.comment] : '').trim();
    if (!comment) continue;

    var rawDate = idx.date != null ? row[idx.date] : '';
    var dateIso = '';
    if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
      dateIso = rawDate.toISOString().slice(0, 10);
    } else {
      dateIso = String(rawDate || '').trim().slice(0, 10);
    }
    if (dateIso && dateIso < cutoffIso) continue;

    var rawRating = idx.rating != null ? row[idx.rating] : '';
    var rating = (rawRating !== '' && rawRating !== null && rawRating !== undefined && isFinite(Number(rawRating)))
      ? Number(rawRating)
      : null;
    var rawMax = idx.ratingMax != null ? row[idx.ratingMax] : '';
    var ratingMax = (rawMax !== '' && rawMax !== null && rawMax !== undefined && isFinite(Number(rawMax)) && Number(rawMax) > 0)
      ? Number(rawMax)
      : (rating !== null ? 5 : null);

    var rawIngested = idx.ingestedAt != null ? row[idx.ingestedAt] : '';
    var ingestedIso = (rawIngested instanceof Date && !isNaN(rawIngested.getTime()))
      ? rawIngested.toISOString()
      : String(rawIngested || '').trim();

    out.push({
      commentId: String(idx.commentId != null ? row[idx.commentId] : '').trim(),
      store: store,
      date: dateIso,
      source: String(idx.source != null ? row[idx.source] : 'Other').trim() || 'Other',
      rating: rating,
      ratingMax: ratingMax,
      comment: comment,
      reviewerName: firstNameOnly_(idx.reviewerName != null ? row[idx.reviewerName] : ''),
      employeeMentioned: String(idx.employeeMentioned != null ? row[idx.employeeMentioned] : '').trim(),
      sentiment: String(idx.sentiment != null ? row[idx.sentiment] : '').trim(),
      ingestedAt: ingestedIso
    });
  }

  out.sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.ingestedAt !== b.ingestedAt) return a.ingestedAt < b.ingestedAt ? 1 : -1;
    return 0;
  });

  if (out.length > GUEST_COMMENTS_MAX_RETURN) {
    out = out.slice(0, GUEST_COMMENTS_MAX_RETURN);
  }
  return out;
}

// Guest comments for people without Sales & Labor. This never reads the sales
// snapshot, so it cannot return sales, labor, targets, or survey scores.
function getGuestComments_(user) {
  var allowed = PHYSICAL_STORE_CODES.filter(function (code) {
    return isAdmin_(user) || userCanAccessStore_(user, code);
  });
  var comments = [];
  try {
    comments = readGuestCommentsForStores_(allowed) || [];
  } catch (err) {
    comments = [];
  }
  var counts = {};
  comments = comments.filter(function (c) {
    counts[c.store] = (counts[c.store] || 0) + 1;
    return counts[c.store] <= GUEST_COMMENTS_TEAM_MAX_PER_STORE;
  });
  return { ok: true, authorizedStores: allowed, comments: comments };
}

// body.forceRefresh (the Sales & Labor "Refresh now" button) bypasses the
// script cache for both the snapshot and the guest comment rows.
function salesForceRefresh_(body) {
  var flag = body && body.forceRefresh;
  return flag === true || flag === 'true' || flag === 1 || flag === '1';
}

function getSalesDashboard_(user, body) {
  var forceRefresh = salesForceRefresh_(body);
  if (!userHasCapability_(user, 'sales')) {
    throw fail_('You do not have access to the Sales & Labor dashboard.', 'forbidden');
  }
  var allowed = authorizedSalesStores_(user);
  if (!allowed.length) {
    throw fail_('No authorized stores for Sales & Labor.', 'forbidden');
  }
  var comments = [];
  try {
    comments = readGuestCommentsForStores_(allowed, forceRefresh) || [];
  } catch (commentsErr) {
    comments = [];
  }
  var data = null;
  var readFailed = false;
  try {
    data = readSalesDashboardFile_(forceRefresh);
  } catch (err) {
    data = null;
    readFailed = true;
  }
  // A forced refresh that could not read the snapshot reports an error, so the
  // screen keeps the numbers it already shows instead of going blank.
  if (forceRefresh && readFailed) {
    throw fail_('Could not refresh Sales & Labor right now. Please try again in a moment.', 'refresh-failed');
  }
  if (!data || !data.stores) {
    return {
      ok: true,
      configured: false,
      schemaVersion: 1,
      updatedAt: null,
      timezone: 'America/Chicago',
      authorizedStores: allowed,
      stores: {},
      comments: comments
    };
  }
  var filteredStores = {};
  allowed.forEach(function (code) {
    if (data.stores[code]) {
      filteredStores[code] = data.stores[code];
    }
  });
  return {
    ok: true,
    configured: true,
    schemaVersion: data.schemaVersion || 1,
    updatedAt: data.updatedAt || null,
    ingestedAt: data.ingestedAt || null,
    timezone: data.timezone || 'America/Chicago',
    authorizedStores: allowed,
    stores: filteredStores,
    comments: comments
  };
}


// ---------------------------------------------------------------------------
// Inventory / Order
//
// Three private tabs. InventoryCatalog holds each store's items, prices, and
// pars (loaded by an Admin, never kept in the public repo).
// InventorySessions holds one row per count or order. InventorySettings holds
// the schedule notes for each store.
//
// One store has at most one count in progress. Saves send only what changed
// and are merged here, so two people can count different areas at once.
// The math below matches js/inventory-math.js (tests/inventory.test.js
// compares the two).
// ---------------------------------------------------------------------------

function inventoryStores_(user) {
  return PHYSICAL_STORE_CODES.filter(function (code) {
    return userHasCapabilityAtStore_(user, code, 'inventory');
  });
}

function requireInventoryStore_(user, store) {
  var code = requireCapabilityAtStore_(user, store, 'inventory');
  if (!INVENTORY_RANCH_STORES_[code]) {
    throw fail_('Inventory and ordering for this store is coming soon.', 'coming-soon');
  }
  return code;
}

function inventoryNumber_(value) {
  if (value === '' || value === null || value === undefined) return null;
  var n = Number(value);
  return isFinite(n) ? n : null;
}

// How many of the inner item are in one case. "24 / 250 CNT" is 24.
// A pack size without a leading count is treated as one.
function inventoryCaseCount_(packSize) {
  var match = /^\s*(\d+)\s*\//.exec(String(packSize || ''));
  var n = match ? Number(match[1]) : 1;
  return n > 0 ? n : 1;
}

// Pars are written like "2.5 cs", "12 ea", or "20 lbs". No unit means cases.
function inventoryPar_(text) {
  var match = /^\s*(\d*\.?\d+)\s*([a-z]*)\.?\s*$/i.exec(String(text == null ? '' : text));
  if (!match) return null;
  var unit = match[2].toLowerCase();
  if (!unit || unit === 'cs' || unit === 'case' || unit === 'cases') unit = 'cs';
  else if (unit === 'ea' || unit === 'each') unit = 'ea';
  else if (unit === 'lb' || unit === 'lbs') unit = 'lb';
  else return null;
  return { qty: Number(match[1]), unit: unit };
}

function inventoryRound_(value) {
  return Math.round(value * 1000000) / 1000000;
}

function inventoryMartinItem_(itemNo) {
  return String(itemNo || '').slice(2, 8);
}

function inventoryItemKey_(item) {
  return item.area + '|' + item.itemNo;
}

function inventoryOrderable_(item) {
  return /^\d{6}$/.test(inventoryMartinItem_(item.itemNo)) && !!inventoryPar_(item.par);
}

function inventoryEntered_(entry) {
  return !!entry && (inventoryNumber_(entry.c) !== null || inventoryNumber_(entry.e) !== null);
}

// Rows that must be counted. A truck order needs only the items it can order.
function inventoryRequiredItems_(items, mode) {
  if (mode !== 'order') return items.slice();
  var orderable = {};
  items.forEach(function (item) { if (inventoryOrderable_(item)) orderable[item.itemNo] = true; });
  return items.filter(function (item) { return !!orderable[item.itemNo]; });
}

function inventoryOrderLines_(items, counts, orders) {
  var lines = [];
  var byItem = {};
  items.forEach(function (item) {
    var line = byItem[item.itemNo];
    if (!line) {
      line = {
        itemNo: item.itemNo, martinItem: inventoryMartinItem_(item.itemNo), description: item.description,
        packSize: item.packSize, price: null, par: '', orderArea: '', firstArea: item.area, areas: [], onHand: 0
      };
      byItem[item.itemNo] = line;
      lines.push(line);
    }
    if (line.price === null) line.price = inventoryNumber_(item.price);
    if (!inventoryPar_(line.par) && inventoryPar_(item.par)) line.par = String(item.par).trim();
    if (item.orderArea && !line.orderArea) line.orderArea = item.area;
    line.areas.push(item.area);
    var entry = (counts || {})[inventoryItemKey_(item)] || {};
    line.onHand += (inventoryNumber_(entry.c) || 0) + (inventoryNumber_(entry.e) || 0) / inventoryCaseCount_(item.packSize);
  });
  return lines.filter(function (line) {
    return /^\d{6}$/.test(line.martinItem) && !!inventoryPar_(line.par);
  }).map(function (line) {
    var par = inventoryPar_(line.par);
    line.onHand = inventoryRound_(line.onHand);
    line.orderArea = line.orderArea || line.firstArea;
    delete line.firstArea;
    // Pounds can't be turned into cases from the pack size, so those are typed in.
    line.parCases = par.unit === 'lb' ? null : inventoryRound_(par.unit === 'ea' ? par.qty / inventoryCaseCount_(line.packSize) : par.qty);
    line.suggested = line.parCases === null ? null : Math.max(0, Math.ceil(inventoryRound_(line.parCases - line.onHand)));
    var typed = inventoryNumber_((orders || {})[line.itemNo]);
    line.orderQty = typed === null ? line.suggested : typed;
    line.adjusted = typed !== null && typed !== line.suggested;
    line.lineTotal = line.price === null || line.orderQty === null ? null : Math.round(line.price * line.orderQty * 100) / 100;
    return line;
  });
}

function inventoryOrderTotal_(lines) {
  var total = 0;
  lines.forEach(function (line) { total += line.lineTotal || 0; });
  return Math.round(total * 100) / 100;
}

// ---- tabs -----------------------------------------------------------------

// A save makes the tab the first time it is needed. A read never does.
function inventorySheet_(name) {
  if (!SCHEMA_READONLY_ && !activeSpreadsheet_().getSheetByName(name)) ensureCertSheet_(name, INVENTORY_HEADERS_[name]);
  return getSheet_(name);
}

function padInventoryCode_(value, length) {
  var text = String(value == null ? '' : value).trim();
  while (text && text.length < length && /^\d+$/.test(text)) text = '0' + text;
  return text;
}

function readInventoryCatalog_(store) {
  return rowsToObjects_(inventorySheet_(INVENTORY_CATALOG_SHEET)).filter(function (row) {
    return String(row.store).trim().toUpperCase() === store;
  }).map(function (row) {
    return {
      sort: Number(row.sort) || 0,
      area: padInventoryCode_(row.area, 3),
      areaName: String(row.areaName || '').trim(),
      itemNo: padInventoryCode_(row.itemNo, 8),
      description: String(row.description || '').trim(),
      packSize: String(row.packSize || '').trim(),
      price: inventoryNumber_(row.price),
      par: String(row.par == null ? '' : row.par).trim(),
      highlight: String(row.highlight).toLowerCase() === 'yes',
      orderArea: String(row.orderArea).toLowerCase() === 'yes',
      eachLabel: String(row.eachLabel == null ? '' : row.eachLabel).trim()
    };
  }).sort(function (a, b) { return a.sort - b.sort; });
}

// Page loads may use a copy up to two minutes old. Submitting always reads the tab.
function cachedInventoryCatalog_(store) {
  var key = INVENTORY_CACHE_PREFIX_ + store;
  try {
    var hit = authCache_().get(key);
    if (hit) return JSON.parse(hit);
  } catch (err) {}
  var items = readInventoryCatalog_(store);
  try {
    var json = JSON.stringify(items);
    if (json.length <= 90000) authCache_().put(key, json, 120);
  } catch (err2) {}
  return items;
}

function inventoryAreas_(items) {
  var seen = {};
  var areas = [];
  items.forEach(function (item) {
    if (seen[item.area]) return;
    seen[item.area] = true;
    areas.push({ code: item.area, name: item.areaName });
  });
  return areas;
}

function inventorySettings_(store) {
  var saved = rowsToObjects_(inventorySheet_(INVENTORY_SETTINGS_SHEET)).filter(function (row) {
    return String(row.store).trim().toUpperCase() === store;
  })[0];
  var base = INVENTORY_DEFAULT_NOTES_[store] || { inventoryNote: '', orderNote: '' };
  return {
    inventoryNote: saved ? String(saved.inventoryNote || '') : base.inventoryNote,
    orderNote: saved ? String(saved.orderNote || '') : base.orderNote
  };
}

function inventoryJson_(text) {
  try {
    var value = JSON.parse(String(text || '{}'));
    return value && typeof value === 'object' ? value : {};
  } catch (err) { return {}; }
}

function publicInventorySession_(row) {
  return {
    id: String(row.sessionId), store: String(row.store), mode: String(row.mode), status: String(row.status),
    startedAt: String(row.startedAt || ''), startedByName: String(row.startedByName || ''),
    updatedAt: String(row.updatedAt || ''), updatedByName: String(row.updatedByName || ''),
    submittedAt: String(row.submittedAt || ''), submittedByName: String(row.submittedByName || ''),
    portalSync: String(row.portalSync || ''), revision: Number(row.revision) || 0, lastArea: padInventoryCode_(row.lastArea, 3),
    itemCount: Number(row.itemCount) || 0, orderCases: Number(row.orderCases) || 0, orderTotal: Number(row.orderTotal) || 0
  };
}

// Past counts carry a long saved copy of their lines. Lists never read it.
function inventorySessionRows_() {
  return rowsToObjectsSkipping_(inventorySheet_(INVENTORY_SESSIONS_SHEET), INVENTORY_LONG_COLUMNS_);
}

// Reads one row, not the whole tab.
function inventorySessionRecord_(match) {
  var sheet = inventorySheet_(INVENTORY_SESSIONS_SHEET);
  var matrix = readSheetMatrix_(sheet, INVENTORY_LONG_COLUMNS_);
  var head = trimHeaders_(matrix[0] || []);
  for (var r = matrix.length - 1; r >= 1; r--) {
    var brief = {};
    for (var c = 0; c < head.length; c++) brief[head[c]] = matrix[r][c];
    if (!brief.sessionId || !match(brief)) continue;
    var width = Math.max(sheet.getLastColumn(), 1);
    var headers = trimHeaders_(sheet.getRange(1, 1, 1, width).getValues()[0]);
    var values = sheet.getRange(r + 1, 1, 1, width).getValues()[0];
    var row = {};
    headers.forEach(function (name, i) { if (name) row[name] = serializeValue_(values[i]); });
    return { sheet: sheet, rowNumber: r + 1, headers: headers, row: row };
  }
  return null;
}

function writeInventoryRecord_(record, fields) {
  Object.keys(fields).forEach(function (name) { record.row[name] = fields[name]; });
  record.sheet.getRange(record.rowNumber, 1, 1, record.headers.length).setValues([record.headers.map(function (name) {
    var value = name ? record.row[name] : '';
    return value === null || value === undefined ? '' : value;
  })]);
  forgetSheet_(INVENTORY_SESSIONS_SHEET);
}

function inventorySessionById_(user, id) {
  var wanted = String(id || '').trim();
  var record = wanted ? inventorySessionRecord_(function (row) { return String(row.sessionId) === wanted; }) : null;
  if (!record) throw fail_('That count was not found.', 'not-found');
  requireInventoryStore_(user, record.row.store);
  return record;
}

// ---- reads ----------------------------------------------------------------

function getInventoryHome_(body, user) {
  var allowed = inventoryStores_(user);
  var stores = allowed.map(function (code) {
    var config = inventoryStoreConfig_(code);
    return { code: code, label: PHYSICAL_STORE_LABELS[code] || code, ready: !!config, storeType: config ? config.type : '' };
  });
  var asked = String(body.store || '').trim().toUpperCase();
  if (asked) requireCapabilityAtStore_(user, asked, 'inventory');
  var store = asked || (allowed.length === 1 ? allowed[0] : '');
  var result = { ok: true, stores: stores, store: store, canManage: isAdmin_(user) };
  if (!store || !INVENTORY_RANCH_STORES_[store]) return result;
  var items = cachedInventoryCatalog_(store);
  result.settings = inventorySettings_(store);
  result.loadedAt = inventoryLoadedAt_(store);
  result.itemCount = items.length;
  result.areaCount = inventoryAreas_(items).length;
  result.draft = null;
  var draft = inventorySessionRecord_(function (row) { return String(row.store) === store && row.status === 'draft'; });
  if (draft) {
    var counts = inventoryJson_(draft.row.countsJson);
    var required = inventoryRequiredItems_(items, String(draft.row.mode));
    result.draft = publicInventorySession_(draft.row);
    result.draft.required = required.length;
    result.draft.counted = required.filter(function (item) { return inventoryEntered_(counts[inventoryItemKey_(item)]); }).length;
  }
  return result;
}

function getInventorySession_(body, user) {
  var record = inventorySessionById_(user, body.sessionId);
  var row = record.row;
  var result = { ok: true, session: publicInventorySession_(row) };
  if (row.status === 'submitted') {
    var saved = inventoryJson_(INVENTORY_SNAPSHOT_COLUMNS_.map(function (name) { return String(row[name] || ''); }).join(''));
    result.areas = saved.areas || [];
    result.countRows = (saved.counts || []).map(function (r) {
      return { area: r[0], itemNo: r[1], description: r[2], packSize: r[3], cases: r[4], each: r[5] };
    });
    result.orderLines = (saved.lines || []).map(function (r) {
      return {
        itemNo: r[0], martinItem: inventoryMartinItem_(r[0]), description: r[1], packSize: r[2], orderArea: r[3], onHand: r[4],
        par: r[5], suggested: r[6], orderQty: r[7], price: r[8], lineTotal: r[9], adjusted: r[6] !== r[7]
      };
    });
    return result;
  }
  if (row.status !== 'draft') throw fail_('That count was thrown away. Start a new one.', 'session-closed');
  var items = cachedInventoryCatalog_(String(row.store));
  result.areas = inventoryAreas_(items);
  result.items = items;
  result.counts = inventoryJson_(row.countsJson);
  result.orders = inventoryJson_(row.ordersJson);
  return result;
}

function listInventoryHistory_(body, user) {
  var store = requireInventoryStore_(user, body.store);
  var sessions = inventorySessionRows_().filter(function (row) {
    return String(row.store) === store && row.status === 'submitted';
  }).map(publicInventorySession_).sort(function (a, b) {
    return a.submittedAt < b.submittedAt ? 1 : -1;
  }).slice(0, 100);
  return { ok: true, store: store, sessions: sessions };
}

// ---- writes ---------------------------------------------------------------

function inventoryQty_(value, wholeOnly) {
  if (value === '' || value === null || value === undefined) return null;
  var n = Number(value);
  if (!isFinite(n) || n < 0 || n > 9999) throw fail_('Enter a number from 0 to 9999.', 'bad-request');
  if (wholeOnly && Math.floor(n) !== n) throw fail_('Order whole cases only.', 'bad-request');
  return Math.round(n * 1000) / 1000;
}

function mergeInventoryCounts_(current, patch) {
  var keys = Object.keys(patch || {});
  if (keys.length > INVENTORY_MAX_ITEMS_) throw fail_('Too many items at once.', 'bad-request');
  keys.forEach(function (key) {
    if (!/^\d{3}\|\d{8}$/.test(key)) throw fail_('That item was not recognized.', 'bad-request');
    var entry = patch[key] || {};
    var c = inventoryQty_(entry.c);
    var e = inventoryQty_(entry.e);
    if (c === null && e === null) { delete current[key]; return; }
    current[key] = { c: c, e: e };
  });
  return current;
}

function mergeInventoryOrders_(current, patch) {
  var keys = Object.keys(patch || {});
  if (keys.length > INVENTORY_MAX_ITEMS_) throw fail_('Too many items at once.', 'bad-request');
  keys.forEach(function (key) {
    if (!/^\d{8}$/.test(key)) throw fail_('That item was not recognized.', 'bad-request');
    var qty = inventoryQty_(patch[key], true);
    if (qty === null) delete current[key];
    else current[key] = qty;
  });
  return current;
}

function startInventoryDraft_(body, user) {
  var store = requireInventoryStore_(user, body.store);
  var mode = String(body.mode || '').trim();
  if (!INVENTORY_MODES_[mode]) throw fail_('Pick what you are doing today.', 'bad-request');
  var open = inventorySessionRecord_(function (row) { return String(row.store) === store && row.status === 'draft'; });
  if (open) return { ok: true, resumed: true, session: publicInventorySession_(open.row) };
  if (!readInventoryCatalog_(store).length) throw fail_('This store does not have an item list yet. An Admin can add it.', 'no-items');
  var stamp = now_().toISOString();
  var row = {
    sessionId: Utilities.getUuid(), store: store, mode: mode, status: 'draft',
    startedAt: stamp, startedBy: String(user.email || ''), startedByName: String(user.name || ''),
    updatedAt: stamp, updatedBy: String(user.email || ''), updatedByName: String(user.name || ''),
    revision: 1, lastArea: '', countsJson: '{}', ordersJson: '{}'
  };
  appendRowByHeaders_(inventorySheet_(INVENTORY_SESSIONS_SHEET), row);
  return { ok: true, resumed: false, session: publicInventorySession_(row) };
}

function requireInventoryDraft_(record) {
  if (record.row.status === 'submitted') throw fail_('This count was already submitted.', 'already-submitted');
  if (record.row.status !== 'draft') throw fail_('This count was thrown away. Start a new one.', 'session-closed');
  return record;
}

function saveInventoryDraft_(body, user) {
  if (!body.sessionId) return startInventoryDraft_(body, user);
  var record = requireInventoryDraft_(inventorySessionById_(user, body.sessionId));
  var row = record.row;
  var fields = { updatedAt: now_().toISOString(), updatedBy: String(user.email || ''), updatedByName: String(user.name || '') };
  if (body.discard === true) {
    fields.status = 'discarded';
    writeInventoryRecord_(record, fields);
    return { ok: true, discarded: true };
  }
  var before = Number(row.revision) || 0;
  var counts = mergeInventoryCounts_(inventoryJson_(row.countsJson), body.counts);
  var orders = mergeInventoryOrders_(inventoryJson_(row.ordersJson), body.orders);
  fields.countsJson = JSON.stringify(counts);
  fields.ordersJson = JSON.stringify(orders);
  if (fields.countsJson.length > INVENTORY_CELL_CHARS_ || fields.ordersJson.length > INVENTORY_CELL_CHARS_) {
    throw fail_('This count is too large to save.', 'too-large');
  }
  if (/^\d{3}$/.test(String(body.lastArea || ''))) fields.lastArea = String(body.lastArea);
  fields.revision = before + 1;
  writeInventoryRecord_(record, fields);
  var result = { ok: true, session: publicInventorySession_(record.row) };
  // Someone else saved since this screen last heard back, so send everything.
  if (Number(body.revision) !== before) {
    result.counts = counts;
    result.orders = orders;
  }
  return result;
}

function submitInventorySession_(body, user) {
  var record = inventorySessionById_(user, body.sessionId);
  var row = record.row;
  // A second tap, or a retry after a dropped connection, gets the same answer.
  if (row.status === 'submitted') return { ok: true, alreadySubmitted: true, session: publicInventorySession_(row) };
  requireInventoryDraft_(record);
  var items = readInventoryCatalog_(String(row.store));
  var mode = String(row.mode);
  var counts = mergeInventoryCounts_(inventoryJson_(row.countsJson), body.counts);
  var orders = mergeInventoryOrders_(inventoryJson_(row.ordersJson), body.orders);
  var required = inventoryRequiredItems_(items, mode);
  if (!required.length) throw fail_('This store does not have an item list yet.', 'no-items');
  // Blank items and blank boxes are submitted as 0 (see the snapshot below).
  var lines = mode === 'inventory' ? [] : inventoryOrderLines_(items, counts, orders);
  var unset = lines.filter(function (line) { return line.orderQty === null; });
  if (unset.length) throw fail_('Enter an order quantity for ' + unset[0].description + '. Its par is in pounds.', 'order-needed');
  var ordered = lines.filter(function (line) { return line.orderQty > 0; });
  var snapshot = JSON.stringify({
    areas: inventoryAreas_(required),
    counts: required.map(function (item) {
      var entry = counts[inventoryItemKey_(item)] || {};
      return [item.area, item.itemNo, item.description, item.packSize, inventoryNumber_(entry.c) || 0, inventoryNumber_(entry.e) || 0];
    }),
    lines: lines.map(function (line) {
      return [line.itemNo, line.description, line.packSize, line.orderArea, line.onHand, line.par, line.suggested, line.orderQty, line.price, line.lineTotal];
    })
  });
  if (snapshot.length > INVENTORY_CELL_CHARS_ * INVENTORY_SNAPSHOT_COLUMNS_.length) throw fail_('This count is too large to save.', 'too-large');
  var stamp = now_().toISOString();
  var fields = {
    status: 'submitted', updatedAt: stamp, updatedBy: String(user.email || ''), updatedByName: String(user.name || ''),
    submittedAt: stamp, submittedBy: String(user.email || ''), submittedByName: String(user.name || ''),
    portalSync: 'pending_sync', revision: (Number(row.revision) || 0) + 1,
    itemCount: required.length, orderCases: ordered.reduce(function (sum, line) { return sum + line.orderQty; }, 0),
    orderTotal: inventoryOrderTotal_(lines), countsJson: JSON.stringify(counts), ordersJson: JSON.stringify(orders)
  };
  INVENTORY_SNAPSHOT_COLUMNS_.forEach(function (name, i) {
    fields[name] = snapshot.slice(i * INVENTORY_CELL_CHARS_, (i + 1) * INVENTORY_CELL_CHARS_);
  });
  writeInventoryRecord_(record, fields);
  return { ok: true, session: publicInventorySession_(record.row) };
}

function importInventoryCatalog_(body, user) {
  var store = requireInventoryStore_(user, body.store);
  var incoming = Object.prototype.toString.call(body.items) === '[object Array]' ? body.items : [];
  if (!incoming.length) throw fail_('That file has no items.', 'bad-request');
  if (incoming.length > INVENTORY_MAX_ITEMS_) throw fail_('That file has too many items.', 'bad-request');
  var stamp = now_().toISOString();
  var seen = {};
  var fresh = incoming.map(function (item, i) {
    var where = 'Row ' + (i + 1) + ': ';
    var area = padInventoryCode_(item && item.area, 3);
    var itemNo = padInventoryCode_(item && item.itemNo, 8);
    if (!/^\d{3}$/.test(area)) throw fail_(where + 'the area must be 3 digits.', 'bad-request');
    if (!/^\d{8}$/.test(itemNo)) throw fail_(where + 'the item number must be 8 digits.', 'bad-request');
    if (seen[area + '|' + itemNo]) throw fail_(where + itemNo + ' is listed twice in area ' + area + '.', 'bad-request');
    seen[area + '|' + itemNo] = true;
    var description = clipText_(item.description, 200, 'A description');
    if (!description) throw fail_(where + 'the description is missing.', 'bad-request');
    var hasPrice = item.price !== null && item.price !== undefined && item.price !== '';
    var price = inventoryNumber_(item.price);
    if (hasPrice && (price === null || price < 0)) throw fail_(where + 'the price is not a number.', 'bad-request');
    var par = clipText_(item.par, 20, 'A par');
    if (par && !inventoryPar_(par)) throw fail_(where + 'the par "' + par + '" was not understood. Use a number with cs, ea, or lbs.', 'bad-request');
    return {
      store: store, sort: String(i + 1), area: area, areaName: clipText_(item.areaName, 60, 'An area name'), itemNo: itemNo,
      description: description, packSize: clipText_(item.packSize, 40, 'A pack size'),
      price: price === null ? '' : String(price), par: par,
      highlight: item.highlight === true ? 'yes' : '', orderArea: item.orderArea === true ? 'yes' : '',
      eachLabel: inventoryEachLabel_(item.eachLabel),
      updatedAt: stamp, updatedBy: String(user.email || '')
    };
  });
  var sheet = inventorySheet_(INVENTORY_CATALOG_SHEET);
  var headers = INVENTORY_HEADERS_[INVENTORY_CATALOG_SHEET];
  var others = rowsToObjects_(sheet).filter(function (row) { return String(row.store).trim().toUpperCase() !== store; });
  var values = [headers].concat(others.concat(fresh).map(function (row) {
    return headers.map(function (name) { return row[name] === null || row[name] === undefined ? '' : String(row[name]); });
  }));
  var oldLast = sheet.getLastRow();
  if (sheet.getMaxRows && sheet.getMaxRows() < values.length) sheet.insertRowsAfter(sheet.getMaxRows(), values.length - sheet.getMaxRows());
  // Plain text, so 00123456 keeps its zeros and "6 / 10" is not read as a date.
  var range = sheet.getRange(1, 1, values.length, headers.length);
  range.setNumberFormat('@');
  range.setValues(values);
  if (oldLast > values.length) sheet.getRange(values.length + 1, 1, oldLast - values.length, headers.length).clearContent();
  forgetSheet_(INVENTORY_CATALOG_SHEET);
  try { authCache_().remove(INVENTORY_CACHE_PREFIX_ + store); } catch (err) {}
  return { ok: true, store: store, itemCount: fresh.length, areaCount: inventoryAreas_(fresh).length };
}

// --- Pars, what 1 Each means, and shelf order, for anyone with Inventory access ---

// What 1 Each is, like "Sleeve" or "Bag". Letters, spaces, and hyphens only.
function inventoryEachLabel_(value) {
  var text = clipText_(value, 24, 'What 1 Each means');
  if (text && !/^[A-Za-z][A-Za-z .\-\/]*$/.test(text)) throw fail_('What 1 Each means should be a short word, like Sleeve or Bag.', 'bad-request');
  return text;
}

// The store's catalog rows with their sheet row numbers, in shelf order.
function inventoryCatalogRows_(store) {
  var sheet = inventorySheet_(INVENTORY_CATALOG_SHEET);
  INVENTORY_HEADERS_[INVENTORY_CATALOG_SHEET].forEach(function (name) { ensureColumn_(sheet, name); });
  forgetSheet_(INVENTORY_CATALOG_SHEET);
  var info = sheetIndex_(sheet);
  var rows = [];
  for (var i = 1; i < info.data.length; i++) {
    var get = function (name) { return info.map[name] == null ? '' : info.data[i][info.map[name]]; };
    if (String(get('store')).trim().toUpperCase() !== store) continue;
    rows.push({
      rowNumber: i + 1,
      sort: Number(get('sort')) || 0,
      area: padInventoryCode_(get('area'), 3),
      areaName: String(get('areaName') || '').trim(),
      itemNo: padInventoryCode_(get('itemNo'), 8)
    });
  }
  rows.sort(function (a, b) { return a.sort - b.sort; });
  rows.info = info;
  rows.sheet = sheet;
  return rows;
}

function writeCatalogCell_(rows, row, name, value) {
  var info = rows.info;
  var col = info.map[name];
  if (col == null) throw fail_('Missing column ' + name + ' on InventoryCatalog.', 'schema');
  var cell = rows.sheet.getRange(row.rowNumber, col + 1);
  cell.setNumberFormat('@');
  cell.setValues([[value === null || value === undefined ? '' : String(value)]]);
}

function catalogDone_(store) {
  forgetSheet_(INVENTORY_CATALOG_SHEET);
  try { authCache_().remove(INVENTORY_CACHE_PREFIX_ + store); } catch (err) {}
  var items = readInventoryCatalog_(store);
  return { ok: true, store: store, items: items, areas: inventoryAreas_(items) };
}

// Change an item's Par, what 1 Each means, or both. Anyone with Inventory access at the store.
// body: { store, area, itemNo, par?, eachLabel? }
function updateInventoryItem_(body, user) {
  var store = requireInventoryStore_(user, body.store);
  var area = padInventoryCode_(body.area, 3);
  var itemNo = padInventoryCode_(body.itemNo, 8);
  var hasPar = Object.prototype.hasOwnProperty.call(body, 'par');
  var hasEach = Object.prototype.hasOwnProperty.call(body, 'eachLabel');
  if (!hasPar && !hasEach) throw fail_('Nothing to change.', 'bad-request');
  var par = hasPar ? clipText_(body.par, 20, 'A par') : '';
  if (par && !inventoryPar_(par)) throw fail_('The par "' + par + '" was not understood. Use a number with cs, ea, or lbs.', 'bad-request');
  var eachLabel = hasEach ? inventoryEachLabel_(body.eachLabel) : '';
  var rows = inventoryCatalogRows_(store);
  var target = rows.filter(function (row) { return row.area === area && row.itemNo === itemNo; })[0];
  if (!target) throw fail_('That item is not on this store\'s list.', 'not-found');
  var stamp = now_().toISOString();
  var who = String(user.email || '');
  // The same item can sit in more than one area. Its Par and Each meaning are the same everywhere.
  var same = rows.filter(function (row) { return row.itemNo === itemNo; });
  same.forEach(function (row) {
    var changedPar = false;
    if (hasPar) {
      var before = String(rows.info.data[row.rowNumber - 1][rows.info.map.par] == null ? '' : rows.info.data[row.rowNumber - 1][rows.info.map.par]).trim();
      if (before !== par) { writeCatalogCell_(rows, row, 'par', par); writeCatalogCell_(rows, row, 'parSyncPending', 'yes'); changedPar = true; }
    }
    var changedEach = false;
    if (hasEach) {
      var col = rows.info.map.eachLabel;
      var was = String(col == null || rows.info.data[row.rowNumber - 1][col] == null ? '' : rows.info.data[row.rowNumber - 1][col]).trim();
      if (was !== eachLabel) { writeCatalogCell_(rows, row, 'eachLabel', eachLabel); changedEach = true; }
    }
    if (changedPar || changedEach) {
      writeCatalogCell_(rows, row, 'updatedAt', stamp);
      writeCatalogCell_(rows, row, 'updatedBy', who);
    }
  });
  return catalogDone_(store);
}

// Move counts saved under the old area to the new one, in every open count for the store.
function moveInventoryDraftCounts_(store, moves) {
  if (!moves.length) return;
  var sheet = inventorySheet_(INVENTORY_SESSIONS_SHEET);
  rowsToObjects_(sheet).forEach(function (row) {
    if (String(row.store) !== store || row.status !== 'draft') return;
    var record = inventorySessionRecord_(function (brief) { return String(brief.sessionId) === String(row.sessionId); });
    if (!record) return;
    var counts = inventoryJson_(record.row.countsJson);
    var changed = false;
    moves.forEach(function (move) {
      var from = move.from + '|' + move.itemNo;
      var to = move.to + '|' + move.itemNo;
      if (!Object.prototype.hasOwnProperty.call(counts, from)) return;
      if (!Object.prototype.hasOwnProperty.call(counts, to)) counts[to] = counts[from];
      delete counts[from];
      changed = true;
    });
    if (!changed) return;
    var fields = { countsJson: JSON.stringify(counts), revision: (Number(record.row.revision) || 0) + 1 };
    writeInventoryRecord_(record, fields);
  });
}

// Reorder one area's shelf order, and optionally move items to another area.
// body: { store, area, order: [itemNo...], moves: [{ itemNo, toArea }] }
// "order" lists the items that stay in the area, in their new order. Moved items go to the end of their new area.
function saveInventoryShelfOrder_(body, user) {
  var store = requireInventoryStore_(user, body.store);
  var area = padInventoryCode_(body.area, 3);
  var order = Object.prototype.toString.call(body.order) === '[object Array]' ? body.order.map(function (n) { return padInventoryCode_(n, 8); }) : [];
  var moves = Object.prototype.toString.call(body.moves) === '[object Array]' ? body.moves : [];
  var rows = inventoryCatalogRows_(store);
  var here = rows.filter(function (row) { return row.area === area; });
  if (!here.length) throw fail_('That area is not on this store\'s list.', 'not-found');
  var byNo = {};
  here.forEach(function (row) { byNo[row.itemNo] = row; });
  var used = {};
  var stay = order.map(function (itemNo) {
    if (!byNo[itemNo] || used[itemNo]) throw fail_('The new order does not match this area\'s items.', 'bad-request');
    used[itemNo] = true;
    return byNo[itemNo];
  });
  var areaNames = {};
  rows.forEach(function (row) { if (!areaNames[row.area]) areaNames[row.area] = row.areaName; });
  var moved = moves.map(function (move) {
    var itemNo = padInventoryCode_(move && move.itemNo, 8);
    var to = padInventoryCode_(move && move.toArea, 3);
    if (!byNo[itemNo] || used[itemNo]) throw fail_('The new order does not match this area\'s items.', 'bad-request');
    if (to === area || !areaNames.hasOwnProperty(to)) throw fail_('Pick a different area on this store\'s list.', 'bad-request');
    if (rows.some(function (row) { return row.area === to && row.itemNo === itemNo; })) {
      throw fail_('That item is already in area ' + to + '.', 'bad-request');
    }
    used[itemNo] = true;
    return { row: byNo[itemNo], itemNo: itemNo, from: area, to: to };
  });
  if (stay.length + moved.length !== here.length) throw fail_('The new order does not match this area\'s items.', 'bad-request');

  // Rebuild the walk: areas keep their order, this area gets its new order, moved items go last in their new area.
  var areaOrder = [];
  var groups = {};
  rows.forEach(function (row) {
    if (!groups[row.area]) { groups[row.area] = []; areaOrder.push(row.area); }
    groups[row.area].push(row);
  });
  groups[area] = stay;
  moved.forEach(function (move) { groups[move.to].push(move.row); });
  var stamp = now_().toISOString();
  var who = String(user.email || '');
  var sort = 0;
  areaOrder.forEach(function (code) {
    groups[code].forEach(function (row) {
      sort += 1;
      var move = moved.filter(function (m) { return m.row === row; })[0];
      if (row.sort === sort && !move) return;
      writeCatalogCell_(rows, row, 'sort', sort);
      if (move) {
        writeCatalogCell_(rows, row, 'area', move.to);
        writeCatalogCell_(rows, row, 'areaName', areaNames[move.to]);
      }
      writeCatalogCell_(rows, row, 'orderSyncPending', 'yes');
      writeCatalogCell_(rows, row, 'updatedAt', stamp);
      writeCatalogCell_(rows, row, 'updatedBy', who);
    });
  });
  moveInventoryDraftCounts_(store, moved);
  return catalogDone_(store);
}

function saveInventorySettings_(body, user) {
  var store = requireInventoryStore_(user, body.store);
  var fields = {
    inventoryNote: clipText_(body.inventoryNote, 200, 'The inventory note'),
    orderNote: clipText_(body.orderNote, 200, 'The order note'),
    updatedAt: now_().toISOString(), updatedBy: String(user.email || '')
  };
  inventorySheet_(INVENTORY_SETTINGS_SHEET);
  if (findSheetRow_(INVENTORY_SETTINGS_SHEET, 'store', store)) writeSheetFields_(INVENTORY_SETTINGS_SHEET, 'store', store, fields);
  else {
    fields.store = store;
    appendRowByHeaders_(inventorySheet_(INVENTORY_SETTINGS_SHEET), fields);
  }
  return { ok: true, store: store, settings: inventorySettings_(store) };
}

// ---------------------------------------------------------------------------
// Ziggi's Inventory / Order
//
// One private tab, ZiggisInventory, holds each store's item list, settings,
// outside feeds, and counts as JSON split across cells. Real items, prices,
// and sheet ids never live in this repo.
// Script properties:
//   ZIGGIS_SOURCE_SHEET_<STORE>   the store's order and inventory sheet
//   ZIGGIS_MONTHLY_EMAIL_TO       recipients for the monthly workbook
//   ZIGGIS_MONTHLY_EMAIL_CC       optional copy recipients
//   ZIGGIS_WRITE_MONTHLY_TAB      "yes" to add the YYYY MM tab to that sheet
//   ZIGGIS_PORTAL_WEBHOOK_URL     optional https address pinged when an order is queued
//   ZIGGIS_PORTAL_WEBHOOK_SECRET  optional secret that signs that ping
//   ZIGGIS_WORKER_KEY             key the order worker and feed scripts use
//   INVENTORY_PRELOAD_SCHEDULE    {"WPR":{"days":[0,3],"hour":5}} for Pizza Ranch
// ---------------------------------------------------------------------------

var ZIG_SHEET_ = 'ZiggisInventory';
var ZIG_CHUNKS_ = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9', 'd10', 'd11', 'd12'];
var ZIG_HEADERS_ = ['docId', 'store', 'kind', 'workflow', 'status', 'createdAt', 'updatedAt', 'updatedBy', 'updatedByName', 'revision', 'summary'].concat(ZIG_CHUNKS_);
var ZIG_LISTS_ = ['dry', 'frozen', 'milk', 'pepsi', 'monthly', 'local'];
var ZIG_WORKFLOWS_ = { dry: 'goldseal', frozen: 'goldseal', milk: 'prairie', pepsi: 'pepsi', monthly: '' };

// Same as js/inventory-stores.js. tests/ziggis-inventory-gas.test.js compares them.
var INVENTORY_STORE_TYPES_ = {
  'pizza-ranch': { family: 'ranch' },
  'ziggis-cafe': { family: 'ziggis', cafeItems: true, deliveredItems: false },
  'ziggis-drivethru': { family: 'ziggis', cafeItems: false, deliveredItems: false },
  'ziggis-foodtruck': { family: 'ziggis', cafeItems: false, deliveredItems: false }
};
var INVENTORY_STORES_ = {
  WPR: { type: 'pizza-ranch' },
  CPR: { type: 'pizza-ranch' },
  WZ: { type: 'ziggis-cafe', frozenMin: 170, frozenMax: 190, daysToSecondDelivery: 11 },
  SPZ: { type: 'ziggis-drivethru', frozenMin: 120, frozenMax: 140, daysToSecondDelivery: 17 }
};

function inventoryStoreConfig_(code) {
  var store = INVENTORY_STORES_[code];
  var type = store && INVENTORY_STORE_TYPES_[store.type];
  if (!type) return null;
  return {
    code: code, type: store.type, family: type.family, cafeItems: !!type.cafeItems, deliveredItems: !!type.deliveredItems,
    frozenMin: store.frozenMin || 120, frozenMax: store.frozenMax || 140, daysToSecondDelivery: store.daysToSecondDelivery || 14
  };
}

function requireZigStore_(user, store) {
  var code = user && user.zigWorker === true ? assertPhysicalStore_(store) : requireCapabilityAtStore_(user, store, 'inventory');
  var config = inventoryStoreConfig_(code);
  if (!config || config.family !== 'ziggis') throw fail_('That store does not use Ziggi\'s inventory.', 'bad-request');
  return code;
}

function zigSheet_() {
  if (!SCHEMA_READONLY_ && !activeSpreadsheet_().getSheetByName(ZIG_SHEET_)) ensureCertSheet_(ZIG_SHEET_, ZIG_HEADERS_);
  return getSheet_(ZIG_SHEET_);
}

function zigIndex_() {
  var sheet = zigSheet_();
  var matrix = readSheetMatrix_(sheet, ZIG_CHUNKS_);
  var head = trimHeaders_(matrix[0] || []);
  var out = [];
  for (var r = 1; r < matrix.length; r++) {
    var row = {};
    for (var c = 0; c < head.length; c++) row[head[c]] = matrix[r][c];
    if (!row.docId) continue;
    row.rowNumber = r + 1;
    row.summaryObj = inventoryJson_(row.summary);
    out.push(row);
  }
  return out;
}

function zigFind_(docId) {
  var all = zigIndex_();
  for (var i = all.length - 1; i >= 0; i--) if (String(all[i].docId) === docId) return all[i];
  return null;
}

function zigData_(entry) {
  if (!entry) return null;
  var sheet = zigSheet_();
  var width = Math.max(sheet.getLastColumn(), 1);
  var headers = trimHeaders_(sheet.getRange(1, 1, 1, width).getValues()[0]);
  var values = sheet.getRange(entry.rowNumber, 1, 1, width).getValues()[0];
  var text = ZIG_CHUNKS_.map(function (name) {
    var at = headers.indexOf(name);
    return at === -1 ? '' : String(values[at] || '');
  }).join('');
  return inventoryJson_(text);
}

function zigWrite_(entry, fields, data) {
  var sheet = zigSheet_();
  var json = JSON.stringify(data);
  if (json.length > INVENTORY_CELL_CHARS_ * ZIG_CHUNKS_.length) throw fail_('That is too large to save.', 'too-large');
  var row = {};
  ZIG_HEADERS_.forEach(function (name) { row[name] = entry && entry[name] !== undefined ? entry[name] : ''; });
  Object.keys(fields).forEach(function (name) { row[name] = fields[name]; });
  ZIG_CHUNKS_.forEach(function (name, i) { row[name] = json.slice(i * INVENTORY_CELL_CHARS_, (i + 1) * INVENTORY_CELL_CHARS_); });
  var values = [ZIG_HEADERS_.map(function (name) { return row[name] === null || row[name] === undefined ? '' : String(row[name]); })];
  var at = entry ? entry.rowNumber : sheet.getLastRow() + 1;
  if (!entry && sheet.getMaxRows && sheet.getMaxRows() < at) sheet.insertRowsAfter(sheet.getMaxRows(), 50);
  var range = sheet.getRange(at, 1, 1, ZIG_HEADERS_.length);
  range.setNumberFormat('@');
  range.setValues(values);
  forgetSheet_(ZIG_SHEET_);
  return zigFind_(String(row.docId));
}

function zigPut_(store, kind, data, user, summary) {
  var id = store + ':' + kind;
  var entry = zigFind_(id);
  var stamp = now_().toISOString();
  return zigWrite_(entry, {
    docId: id, store: store, kind: kind, workflow: '', status: 'saved', createdAt: entry ? entry.createdAt : stamp,
    updatedAt: stamp, updatedBy: String((user && user.email) || 'system'), updatedByName: String((user && user.name) || ''),
    revision: (entry ? Number(entry.revision) || 0 : 0) + 1, summary: JSON.stringify(summary || {})
  }, data);
}

function zigGet_(store, kind) {
  return zigData_(zigFind_(store + ':' + kind));
}

// ---- loading --------------------------------------------------------------

function inventoryLoadedAt_(store) {
  var entry = zigFind_(store + ':load');
  if (entry && entry.updatedAt) return String(entry.updatedAt);
  var key = 'inventoryLoaded:' + store;
  try {
    var hit = authCache_().get(key);
    if (hit) return hit;
    var stamp = now_().toISOString();
    authCache_().put(key, stamp, 21600);
    return stamp;
  } catch (err) { return now_().toISOString(); }
}

function inventoryRefreshStore_(store, user) {
  var config = inventoryStoreConfig_(store);
  var note = '';
  if (config.family === 'ranch') {
    try { authCache_().remove(INVENTORY_CACHE_PREFIX_ + store); } catch (err) {}
    var items = readInventoryCatalog_(store);
    try {
      var json = JSON.stringify(items);
      if (json.length <= 90000) authCache_().put(INVENTORY_CACHE_PREFIX_ + store, json, 120);
    } catch (err2) {}
  } else {
    note = zigSyncSource_(store, user);
  }
  zigPut_(store, 'load', { note: note }, user, { note: note });
  return note;
}

function refreshInventory_(body, user) {
  var store = requireCapabilityAtStore_(user, body.store, 'inventory');
  var config = inventoryStoreConfig_(store);
  if (!config) throw fail_('Inventory and ordering for this store is coming soon.', 'coming-soon');
  var note = inventoryRefreshStore_(store, user);
  var result = config.family === 'ranch' ? getInventoryHome_({ store: store }, user) : getZiggisInventory_({ store: store }, user);
  result.loadNote = note;
  return result;
}

// Runs every hour. Refreshes each store whose pre-load time has come.
function inventoryPreloadTick() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { skipped: true };
  beginRequest_();
  try {
    var when = now_();
    var day = Utilities.formatDate(when, 'America/Chicago', 'yyyy-MM-dd');
    var hour = Number(Utilities.formatDate(when, 'America/Chicago', 'H|m').split('|')[0]);
    var bits = day.split('-').map(Number);
    var dow = new Date(Date.UTC(bits[0], bits[1] - 1, bits[2])).getUTCDay();
    var ranch = inventoryJson_(tuesdayProp_('INVENTORY_PRELOAD_SCHEDULE'));
    var done = [];
    Object.keys(INVENTORY_STORES_).forEach(function (store) {
      var config = inventoryStoreConfig_(store);
      var plan = config.family === 'ziggis' ? zigSettings_(store).preload : ranch[store];
      if (!plan || !plan.days || plan.days.indexOf(dow) === -1 || Number(plan.hour) !== hour) return;
      try { inventoryRefreshStore_(store, null); done.push(store); } catch (err) { console.error('Inventory pre-load failed for ' + store + ': ' + err.message); }
    });
    return { refreshed: done };
  } finally {
    endRequest_();
    lock.releaseLock();
  }
}

function installInventoryPreloadTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (tr) {
    if (tr.getHandlerFunction() === 'inventoryPreloadTick') ScriptApp.deleteTrigger(tr);
  });
  ScriptApp.newTrigger('inventoryPreloadTick').timeBased().everyHours(1).create();
  return 'Hourly inventory pre-load trigger installed.';
}

// ---- settings -------------------------------------------------------------

function zigRange_(value, min, max, label, whole) {
  var n = inventoryNumber_(value);
  if (n === null || n < min || n > max || (whole && Math.floor(n) !== n)) {
    throw fail_(label + ' should be ' + (whole ? 'a whole number' : 'a number') + ' from ' + min + ' to ' + max + '.', 'bad-request');
  }
  return n;
}

function zigMonthDay_(text) {
  var m = /^(\d{2})-(\d{2})$/.exec(String(text || ''));
  if (!m) return false;
  var max = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][Number(m[1]) - 1];
  return !!max && Number(m[2]) >= 1 && Number(m[2]) <= max;
}

function zigNormalizeSettings_(store, saved) {
  var config = inventoryStoreConfig_(store);
  var base = {
    holiday: { rundown: '09-25', holiday: '10-12', regular: '12-15', override: '', rundownBufferPct: 0 },
    frozenMin: config.frozenMin, frozenMax: config.frozenMax, targetWeeks: 6, revelDays: 30,
    daysToSecondDelivery: config.daysToSecondDelivery, bufferPct: 10, milkDays: 3, pepsiDays: 7
  };
  var s = saved || {};
  var h = {};
  Object.keys(base.holiday).forEach(function (k) { h[k] = s.holiday && s.holiday[k] !== undefined ? s.holiday[k] : base.holiday[k]; });
  ['rundown', 'holiday', 'regular'].forEach(function (k) {
    if (!zigMonthDay_(h[k])) throw fail_('Holiday cup dates should be a month and day.', 'bad-request');
  });
  if (h.rundown === h.holiday || h.holiday === h.regular || h.rundown === h.regular) throw fail_('Each holiday cup stage needs its own date.', 'bad-request');
  var pick = function (k) { return s[k] === undefined || s[k] === null || s[k] === '' ? base[k] : s[k]; };
  var out = {
    holiday: {
      rundown: h.rundown, holiday: h.holiday, regular: h.regular,
      override: ['regular', 'rundown', 'holiday'].indexOf(h.override) !== -1 ? h.override : '',
      rundownBufferPct: zigRange_(h.rundownBufferPct, 0, 100, 'Run-down buffer')
    },
    frozenMin: zigRange_(pick('frozenMin'), 1, 1000, 'Frozen minimum cases', true),
    frozenMax: zigRange_(pick('frozenMax'), 1, 1000, 'Frozen maximum cases', true),
    targetWeeks: zigRange_(pick('targetWeeks'), 1, 26, 'Target weeks'),
    revelDays: zigRange_(pick('revelDays'), 1, 365, 'Days in Revel', true),
    daysToSecondDelivery: zigRange_(pick('daysToSecondDelivery'), 1, 60, 'Days to 2nd delivery'),
    bufferPct: zigRange_(pick('bufferPct'), 0, 100, 'Buffer'),
    milkDays: zigRange_(pick('milkDays'), 1, 30, 'Milk order days'),
    pepsiDays: zigRange_(pick('pepsiDays'), 1, 60, 'Pepsi order days'),
    includeFrozenInDry: s.includeFrozenInDry === true,
    preload: { days: [], hour: 5 }
  };
  if (out.frozenMin > out.frozenMax) throw fail_('Frozen minimum cases can\'t be more than the maximum.', 'bad-request');
  var pre = s.preload || {};
  out.preload.days = (Array.isArray(pre.days) ? pre.days : []).map(Number).filter(function (d, i, all) {
    return d >= 0 && d <= 6 && Math.floor(d) === d && all.indexOf(d) === i;
  }).sort();
  out.preload.hour = zigRange_(pre.hour === undefined ? 5 : pre.hour, 0, 23, 'Pre-load hour', true);
  return out;
}

function zigSettings_(store) {
  return zigNormalizeSettings_(store, zigGet_(store, 'settings'));
}

function saveZiggisSettings_(body, user) {
  var store = requireZigStore_(user, body.store);
  var settings = zigNormalizeSettings_(store, body.settings);
  zigPut_(store, 'settings', settings, user);
  return { ok: true, store: store, settings: settings };
}

// ---- catalog --------------------------------------------------------------

function zigText_(value, max) {
  return String(value === null || value === undefined ? '' : value).trim().slice(0, max || 200);
}

function zigLocation_(value) {
  var text = zigText_(value, 10).replace(/\.0+$/, '');
  if (!text || text === '99999') return '';
  // Unit 0 locations are 0 + shelf + position (0110); a sheet may drop the leading zero (110).
  if (/^\d{3}$/.test(text)) return text;
  if (!/^\d{4,5}$/.test(text)) throw fail_('Location "' + text + '" should look like 1210 (unit, shelf, position).', 'bad-request');
  return text;
}

function zigAmount_(value, label) {
  var n = inventoryNumber_(value);
  if (n === null) return null;
  if (n < 0 || n > 1000000) throw fail_(label + ' is out of range.', 'bad-request');
  return n;
}

function zigCleanItem_(list, item, i) {
  var where = list + ' row ' + (i + 1) + ': ';
  var id = zigText_(item && item.id, 40);
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw fail_(where + 'the id is missing or has odd characters.', 'bad-request');
  var name = zigText_(item.name);
  if (!name) throw fail_(where + 'the name is missing.', 'bad-request');
  var out = { id: id, name: name, location: zigLocation_(item.location) };
  ['productId', 'category', 'type', 'uom', 'cupKey'].forEach(function (k) { var v = zigText_(item[k], 80); if (v) out[k] = v; });
  ['caseQty', 'par', 'dailyUsage', 'price', 'unitsPerCase', 'cubicFeet'].concat(list === 'milk' ? ['parWed', 'parFri'] : []).forEach(function (k) {
    var v = zigAmount_(item[k], where + k);
    if (v !== null) out[k] = v;
  });
  ['cafeOnly', 'deliveredOnly', 'coldFoam', 'prairieFarms', 'edited'].forEach(function (k) { if (item[k] === true) out[k] = true; });
  if (item.holidayCup === true || item.holidayCup === false) out.holidayCup = item.holidayCup;
  if (Array.isArray(item.revelNames) && item.revelNames.length) out.revelNames = item.revelNames.slice(0, 10).map(function (n) { return zigText_(n); });
  return out;
}

function zigCleanCatalog_(input) {
  var catalog = {};
  var seen = {};
  var total = 0;
  ZIG_LISTS_.forEach(function (list) {
    var rows = input && Array.isArray(input[list]) ? input[list] : [];
    if (rows.length > INVENTORY_MAX_ITEMS_) throw fail_('That file has too many ' + list + ' items.', 'bad-request');
    catalog[list] = rows.map(function (item, i) {
      var clean = zigCleanItem_(list, item, i);
      if (seen[clean.id]) throw fail_(list + ' row ' + (i + 1) + ': id ' + clean.id + ' is used twice.', 'bad-request');
      seen[clean.id] = true;
      return clean;
    });
    total += rows.length;
  });
  if (!total) throw fail_('That file has no items.', 'bad-request');
  return catalog;
}

function zigCatalog_(store) {
  var saved = zigGet_(store, 'catalog') || {};
  var out = {};
  ZIG_LISTS_.forEach(function (list) { out[list] = Array.isArray(saved[list]) ? saved[list] : []; });
  return out;
}

function importZiggisCatalog_(body, user) {
  var store = requireZigStore_(user, body.store);
  var input = body.catalog || {};
  if (input.store && String(input.store).toUpperCase() !== store) throw fail_('That file is for ' + input.store + ', not ' + store + '.', 'bad-request');
  var catalog = zigCleanCatalog_(input);
  zigPut_(store, 'catalog', catalog, user);
  if (Array.isArray(input.monthlyHistory) && input.monthlyHistory.length) {
    zigPut_(store, 'history', { months: input.monthlyHistory.filter(function (m) { return /^\d{4} (0[1-9]|1[0-2])$/.test(String(m.period)); }).slice(0, 36).map(function (m) {
      var t = m.totals || {};
      var b = inventoryNumber_(t.beverage) || 0, f = inventoryNumber_(t.food) || 0, r = inventoryNumber_(t.retail) || 0;
      return { period: String(m.period), totals: { beverage: b, food: f, retail: r, total: Math.round((b + f + r) * 100) / 100 } };
    }) }, user);
  }
  zigPut_(store, 'load', { note: '' }, user);
  var counts = {};
  ZIG_LISTS_.forEach(function (list) { counts[list] = catalog[list].length; });
  return { ok: true, store: store, counts: counts };
}

function zigNameKey_(name) {
  return String(name || '').trim().toLowerCase();
}

// The On Floor walk order for Monthly Inventory, kept per store in its own
// record so catalog imports, item edits, and settings saves never touch it.
// ids is the saved order; removed lists items a manager took off the floor list.
function zigFloorOrder_(store) {
  var saved = zigGet_(store, 'floor');
  if (!saved || !Array.isArray(saved.ids)) return null;
  return {
    ids: saved.ids.map(String),
    removed: Array.isArray(saved.removed) ? saved.removed.map(String) : []
  };
}

function saveZiggisFloorOrder_(body, user) {
  var store = requireZigStore_(user, body.store);
  if (!Array.isArray(body.ids)) throw fail_('Send the On Floor order.', 'bad-request');
  var clean = function (list) {
    var seen = {};
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (id) {
      id = String(id);
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || seen[id]) return;
      seen[id] = true;
      out.push(id);
    });
    return out;
  };
  if (body.ids.length > INVENTORY_MAX_ITEMS_) throw fail_('Too many items at once.', 'bad-request');
  var ids = clean(body.ids);
  var removed = clean(body.removed).filter(function (id) { return ids.indexOf(id) === -1; });
  zigPut_(store, 'floor', { ids: ids, removed: removed }, user);
  return { ok: true, store: store, floorOrder: { ids: ids, removed: removed } };
}

// Names managers give storage units, one record per store, separate from the
// catalog, settings, floor order, and every count. The unit number never changes.
function zigUnitNameRecord_(store) {
  var entry = zigFind_(store + ':unitNames');
  var saved = entry ? zigData_(entry) : null;
  var names = {};
  var source = saved && saved.names && typeof saved.names === 'object' ? saved.names : {};
  Object.keys(source).forEach(function (unit) {
    var name = source[unit];
    if (/^(0|[1-9][0-9]?)$/.test(unit) && typeof name === 'string' && name.trim()) names[unit] = name.trim();
  });
  return { names: names, revision: entry ? Number(entry.revision) || 0 : 0 };
}

function saveZiggisUnitName_(body, user) {
  var store = requireZigStore_(user, body.store);
  var rawUnit = typeof body.unit === 'number' || typeof body.unit === 'string' ? String(body.unit).trim() : '';
  if (!/^\d{1,2}$/.test(rawUnit) || Number(rawUnit) < 0 || Number(rawUnit) > 99) throw fail_('Unit should be 0 to 99.', 'bad-request');
  if (typeof body.name !== 'string') throw fail_('Send the name for this unit.', 'bad-request');
  var unit = String(Number(rawUnit));
  var name = body.name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (Array.from(name).length > 30) throw fail_('A unit name can be up to 30 characters.', 'bad-request');
  var saved = zigUnitNameRecord_(store);
  if ((saved.names[unit] || '') !== name) {
    if (name) saved.names[unit] = name;
    else delete saved.names[unit];
    var written = zigPut_(store, 'unitNames', { names: saved.names }, user);
    saved.revision = written ? Number(written.revision) || saved.revision + 1 : saved.revision + 1;
  }
  return { ok: true, store: store, unitNames: saved.names, unitNamesRevision: saved.revision };
}

// Extra storage locations for Monthly Inventory items, one record per store,
// separate from the catalog and every count. Keyed by item id. Each extra has
// a stable slot id (x1, x2, ...) so its count stays with it when it moves.
// unit0 is the saved order of Unit 0 when extra locations sit there.
function zigExtraLocationRecord_(store) {
  var entry = zigFind_(store + ':extraLocations');
  var saved = entry ? zigData_(entry) : null;
  var items = {};
  var source = saved && saved.items && typeof saved.items === 'object' ? saved.items : {};
  Object.keys(source).forEach(function (id) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || !Array.isArray(source[id])) return;
    var seen = {};
    var list = [];
    source[id].forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      var slot = String(x.slot || '');
      var unit = Number(x.unit), shelf = Number(x.shelf), pos = Number(x.pos);
      if (!/^x[0-9]{1,4}$/.test(slot) || seen[slot]) return;
      if (!Number.isInteger(unit) || unit < 0 || unit > 99) return;
      if (!Number.isInteger(shelf) || shelf < 0 || shelf > 9) return;
      if (!Number.isInteger(pos) || pos < 0 || pos > 99) pos = 0;
      seen[slot] = true;
      list.push({ slot: slot, unit: unit, shelf: shelf, pos: pos });
    });
    if (list.length) items[id] = list;
  });
  var unit0 = [];
  (saved && Array.isArray(saved.unit0) ? saved.unit0 : []).forEach(function (key) {
    key = String(key);
    if (/^[A-Za-z0-9_-]{1,40}(~x[0-9]{1,4})?$/.test(key) && unit0.indexOf(key) === -1) unit0.push(key);
  });
  // Count boxes: per item, per spot ("FLOOR", an area code, or area~slot for an
  // extra location), a list of boxes with stable ids and optional labels.
  var boxes = {};
  var boxSource = saved && saved.boxes && typeof saved.boxes === 'object' ? saved.boxes : {};
  Object.keys(boxSource).forEach(function (id) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || !boxSource[id] || typeof boxSource[id] !== 'object') return;
    var spots = {};
    Object.keys(boxSource[id]).forEach(function (spot) {
      var list = boxSource[id][spot];
      if (!/^(FLOOR|[0-9]{3}(~x[0-9]{1,4})?)$/.test(spot) || !Array.isArray(list)) return;
      var seen = {};
      var clean = [];
      list.forEach(function (b) {
        if (!b || typeof b !== 'object') return;
        var bid = String(b.id || '');
        if (!/^b[0-9]{1,3}$/.test(bid) || seen[bid]) return;
        seen[bid] = true;
        clean.push({ id: bid, label: typeof b.label === 'string' ? b.label.trim().slice(0, 15) : '' });
      });
      if (clean.length >= 2) spots[spot] = clean;
    });
    if (Object.keys(spots).length) boxes[id] = spots;
  });
  // Default counts: per item, per spot, per box id ("" when the spot has one box).
  // A default is { c } or, for two-unit counting, the raw boxes { sc, sp }.
  var defaults = {};
  var defSource = saved && saved.defaults && typeof saved.defaults === 'object' ? saved.defaults : {};
  Object.keys(defSource).forEach(function (id) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || !defSource[id] || typeof defSource[id] !== 'object') return;
    var spots = {};
    Object.keys(defSource[id]).forEach(function (spot) {
      var map = defSource[id][spot];
      if (!/^(FLOOR|[0-9]{3}(~x[0-9]{1,4})?)$/.test(spot) || !map || typeof map !== 'object') return;
      var clean = {};
      Object.keys(map).forEach(function (bid) {
        var d = map[bid];
        if ((bid !== '' && !/^b[0-9]{1,3}$/.test(bid)) || !d || typeof d !== 'object') return;
        var one = {};
        ['c', 'sc', 'sp'].forEach(function (k) {
          if (d[k] !== undefined && d[k] !== null && d[k] !== '' && isFinite(Number(d[k])) && Number(d[k]) >= 0) one[k] = Number(d[k]);
        });
        if (Object.keys(one).length) clean[bid] = one;
      });
      if (Object.keys(clean).length) spots[spot] = clean;
    });
    if (Object.keys(spots).length) defaults[id] = spots;
  });
  return { items: items, unit0: unit0, boxes: boxes, defaults: defaults, revision: entry ? Number(entry.revision) || 0 : 0 };
}

function zigBoxSpotKey_(item, spot) {
  return spot;
}

// Sum of the boxes for one side, in the sheet's unit. Null when no box has an entry.
function zigBoxesSum_(list, split) {
  var total = 0;
  var any = false;
  (Array.isArray(list) ? list : Object.keys(list || {}).map(function (k) { return list[k]; })).forEach(function (b) {
    if (!b || typeof b !== 'object') return;
    var v = split ? zigSideCases_(b, 'storage', split) : b.c;
    if (zigBlank_(v)) return;
    any = true;
    total += zigN_(v);
  });
  if (!any) return null;
  return split ? zigRound4_(total) : Math.round(total * 1000000) / 1000000;
}

function zigBoxList_(map, defs) {
  var out = [];
  (defs || []).forEach(function (d) { if (map && map[d.id]) out.push(map[d.id]); });
  return out;
}

function zigExtraItem_(catalog, id) {
  var found = null;
  (catalog.monthly || []).concat(catalog.local || []).forEach(function (item) {
    if (!found && String(item.id) === id) found = item;
  });
  return found;
}

// Removes the counts of dropped extra locations from open monthly drafts.
// Only that location's entry is dropped; the primary Storage and On Floor stay.
function zigDropExtraCounts_(store, drops, user) {
  if (!drops.length) return;
  zigSessions_(store).forEach(function (session) {
    if (session.status !== 'draft' || session.workflow !== 'monthly') return;
    var data = zigData_(session);
    var counts = data.counts || {};
    var changed = false;
    drops.forEach(function (d) {
      var entry = counts[d.id];
      if (!entry || !entry.x || !Object.prototype.hasOwnProperty.call(entry.x, d.slot)) return;
      entry = Object.assign({}, entry);
      entry.x = Object.assign({}, entry.x);
      delete entry.x[d.slot];
      if (!Object.keys(entry.x).length) delete entry.x;
      if (!entry.x && zigBlank_(entry.c) && zigBlank_(entry.e)) delete counts[d.id];
      else counts[d.id] = entry;
      changed = true;
    });
    if (!changed) return;
    data.counts = counts;
    zigWrite_(session, { revision: (Number(session.revision) || 0) + 1, updatedAt: now_().toISOString(), updatedBy: String((user && user.email) || ''), updatedByName: String((user && user.name) || '') }, data);
  });
}

function saveZiggisExtraLocations_(body, user) {
  var store = requireZigStore_(user, body.store);
  var changes = Array.isArray(body.changes) ? body.changes : [];
  if (!changes.length && !Array.isArray(body.unit0)) throw fail_('Nothing to save.', 'bad-request');
  if (changes.length > INVENTORY_MAX_ITEMS_) throw fail_('Too many items at once.', 'bad-request');
  var catalog = zigCatalog_(store);
  var saved = zigExtraLocationRecord_(store);
  var drops = [];
  var dirty = false;
  changes.forEach(function (change) {
    var id = String(change && change.id || '');
    if (!zigExtraItem_(catalog, id)) throw fail_('That item was not recognized.', 'bad-request');
    if (!Array.isArray(change.extras)) throw fail_('Send the extra locations for this item.', 'bad-request');
    if (change.extras.length > 8) throw fail_('An item can have up to 8 extra locations.', 'bad-request');
    var before = saved.items[id] || [];
    var used = {};
    before.forEach(function (x) { used[x.slot] = true; });
    var nextSlot = 1;
    var seen = {};
    var list = [];
    change.extras.forEach(function (x) {
      x = x || {};
      var unit = Number(x.unit), shelf = Number(x.shelf), pos = x.pos === undefined || x.pos === null || x.pos === '' ? 0 : Number(x.pos);
      if (!Number.isInteger(unit) || unit < 0 || unit > 99) throw fail_('Unit should be 0 to 99.', 'bad-request');
      if (!Number.isInteger(shelf) || shelf < 0 || shelf > 9) throw fail_('Shelf should be 0 to 9.', 'bad-request');
      if (!Number.isInteger(pos) || pos < 0 || pos > 99) throw fail_('Position should be 0 to 99.', 'bad-request');
      var slot = x.slot === undefined || x.slot === null || x.slot === '' ? '' : String(x.slot);
      if (slot) {
        if (!/^x[0-9]{1,4}$/.test(slot) || !used[slot]) throw fail_('That extra location was not recognized. Refresh and try again.', 'bad-request');
      } else {
        while (used['x' + nextSlot] || seen['x' + nextSlot]) nextSlot++;
        slot = 'x' + nextSlot;
        used[slot] = true;
      }
      if (seen[slot]) throw fail_('That extra location was listed twice.', 'bad-request');
      seen[slot] = true;
      list.push({ slot: slot, unit: unit, shelf: shelf, pos: pos });
    });
    before.forEach(function (x) { if (!seen[x.slot]) drops.push({ id: id, slot: x.slot }); });
    if (JSON.stringify(before) !== JSON.stringify(list)) {
      dirty = true;
      if (list.length) saved.items[id] = list;
      else delete saved.items[id];
    }
  });
  if (Array.isArray(body.unit0)) {
    var unit0 = [];
    body.unit0.forEach(function (key) {
      key = String(key);
      if (/^[A-Za-z0-9_-]{1,40}(~x[0-9]{1,4})?$/.test(key) && unit0.indexOf(key) === -1) unit0.push(key);
    });
    if (unit0.length > INVENTORY_MAX_ITEMS_ * 2) throw fail_('Too many items at once.', 'bad-request');
    if (JSON.stringify(unit0) !== JSON.stringify(saved.unit0)) { saved.unit0 = unit0; dirty = true; }
  }
  // Forget Unit 0 order entries for extra locations that no longer exist.
  var live = {};
  Object.keys(saved.items).forEach(function (id) { saved.items[id].forEach(function (x) { live[id + '~' + x.slot] = true; }); });
  var kept = saved.unit0.filter(function (key) { return key.indexOf('~') === -1 || live[key]; });
  if (kept.length !== saved.unit0.length) { saved.unit0 = kept; dirty = true; }
  if (dirty) {
    var written = zigPut_(store, 'extraLocations', { items: saved.items, unit0: saved.unit0, boxes: saved.boxes, defaults: saved.defaults }, user);
    saved.revision = written ? Number(written.revision) || saved.revision + 1 : saved.revision + 1;
  }
  zigDropExtraCounts_(store, drops, user);
  return { ok: true, store: store, extraLocations: saved.items, unit0Order: saved.unit0, countBoxes: saved.boxes, countDefaults: saved.defaults, extraLocationsRevision: saved.revision, dropped: drops };
}

// Saves the count boxes for one item at one spot. Removed boxes lose only
// their own entry in open monthly drafts.
function saveZiggisCountBoxes_(body, user) {
  var store = requireZigStore_(user, body.store);
  var id = String(body.id || '');
  var spot = String(body.spot || '');
  if (!zigExtraItem_(zigCatalog_(store), id)) throw fail_('That item was not recognized.', 'bad-request');
  if (!/^(FLOOR|[0-9]{3}(~x[0-9]{1,4})?)$/.test(spot)) throw fail_('That spot was not recognized.', 'bad-request');
  if (!Array.isArray(body.boxes) && body.defaults === undefined) throw fail_('Send the count boxes.', 'bad-request');
  if (body.boxes !== undefined && !Array.isArray(body.boxes)) throw fail_('Send the count boxes.', 'bad-request');
  if (Array.isArray(body.boxes) && body.boxes.length > 6) throw fail_('An item can have up to 6 count boxes at one spot.', 'bad-request');
  var saved = zigExtraLocationRecord_(store);
  var before = (saved.boxes[id] && saved.boxes[id][spot]) || [];
  var boxesSent = Array.isArray(body.boxes);
  var used = {};
  before.forEach(function (b) { used[b.id] = true; });
  var next = 1;
  var seen = {};
  var list = [];
  (boxesSent ? body.boxes : before.map(function (b) { return { id: b.id, label: b.label }; })).forEach(function (b) {
    b = b || {};
    var label = typeof b.label === 'string' ? b.label.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '';
    if (Array.from(label).length > 15) throw fail_('A box label can be up to 15 characters.', 'bad-request');
    var bid = b.id === undefined || b.id === null ? '' : String(b.id);
    if (bid) {
      if (!/^b[0-9]{1,3}$/.test(bid)) throw fail_('That count box was not recognized. Refresh and try again.', 'bad-request');
      used[bid] = true;
    } else {
      while (used['b' + next] || seen['b' + next]) next++;
      bid = 'b' + next;
      used[bid] = true;
    }
    if (seen[bid]) throw fail_('That count box was listed twice.', 'bad-request');
    seen[bid] = true;
    list.push({ id: bid, label: label });
  });
  var collapseTo = list.length === 1 ? list[0].id : '';
  if (list.length === 1) list = [];
  var removed = before.filter(function (b) { return !seen[b.id] || b.id === collapseTo; }).map(function (b) { return b.id; }).filter(function (bid) { return bid !== collapseTo; });
  if (!saved.boxes[id]) saved.boxes[id] = {};
  if (list.length) saved.boxes[id][spot] = list; else delete saved.boxes[id][spot];
  if (!Object.keys(saved.boxes[id]).length) delete saved.boxes[id];
  if (body.defaults !== undefined) {
    var defs = {};
    if (body.defaults && typeof body.defaults === 'object') {
      Object.keys(body.defaults).forEach(function (bid) {
        var d = body.defaults[bid];
        if ((bid !== '' && !/^b[0-9]{1,3}$/.test(bid)) || !d || typeof d !== 'object') return;
        if (list.length ? !seen[bid] : bid !== '') return;
        var one = {};
        ['c', 'sc', 'sp'].forEach(function (k) {
          if (d[k] === undefined || d[k] === null || d[k] === '') return;
          var n = zigAmount_(d[k], 'Default count');
          if (n !== null) one[k] = n;
        });
        if (Object.keys(one).length) defs[bid] = one;
      });
    }
    if (!saved.defaults[id]) saved.defaults[id] = {};
    if (Object.keys(defs).length) saved.defaults[id][spot] = defs; else delete saved.defaults[id][spot];
    if (!Object.keys(saved.defaults[id]).length) delete saved.defaults[id];
  } else if (saved.defaults[id] && saved.defaults[id][spot]) {
    // Boxes that were removed lose their default.
    var keptDefs = {};
    Object.keys(saved.defaults[id][spot]).forEach(function (bid) {
      if (list.length ? seen[bid] : bid === '') keptDefs[bid] = saved.defaults[id][spot][bid];
    });
    if (Object.keys(keptDefs).length) saved.defaults[id][spot] = keptDefs; else delete saved.defaults[id][spot];
  }
  var written = zigPut_(store, 'extraLocations', { items: saved.items, unit0: saved.unit0, boxes: saved.boxes, defaults: saved.defaults }, user);
  zigDropBoxCounts_(store, id, spot, removed, list, user, collapseTo);
  return { ok: true, store: store, extraLocations: saved.items, unit0Order: saved.unit0, countBoxes: saved.boxes, countDefaults: saved.defaults, extraLocationsRevision: written ? Number(written.revision) || saved.revision + 1 : saved.revision + 1 };
}

function zigDropBoxCounts_(store, id, spot, removed, list, user, collapseTo) {
  zigSessions_(store).forEach(function (session) {
    if (session.status !== 'draft' || session.workflow !== 'monthly') return;
    var data = zigData_(session);
    var counts = data.counts || {};
    var entry = counts[id];
    if (!entry || typeof entry !== 'object') return;
    var splits = {};
    try { splits = zigCaseSplitRecord_(store).items; } catch (err) { splits = {}; }
    var split = zigCaseSplitFor_(splits, id);
    var next = Object.assign({}, entry);
    var changed = false;
    var fix = function (holder, key, sumKey) {
      var map = holder[key];
      if (!map || typeof map !== 'object') return holder;
      var copy = Object.assign({}, holder);
      map = Object.assign({}, map);
      removed.forEach(function (bid) { delete map[bid]; });
      if (!list.length) {
        // Back to one box: the box that stayed becomes the plain entry.
        var keptBox = collapseTo && map[collapseTo] && typeof map[collapseTo] === 'object' ? map[collapseTo] : null;
        delete copy[key];
        if (keptBox) {
          copy[sumKey] = keptBox.c === undefined ? null : keptBox.c;
          var raw = sumKey === 'e' ? ['fc', 'fp', 'fv'] : ['sc', 'sp', 'sv'];
          var src = ['sc', 'sp', 'sv'];
          raw.forEach(function (k, i) {
            if (keptBox[src[i]] !== undefined) copy[k] = keptBox[src[i]]; else delete copy[k];
          });
        } else if (collapseTo) {
          copy[sumKey] = null;
        }
      } else {
        copy[key] = map;
        copy[sumKey] = zigBoxesSum_(zigBoxList_(map, list), split);
      }
      return copy;
    };
    var slotAt = spot.indexOf('~');
    if (slotAt !== -1) {
      var slot = spot.slice(slotAt + 1);
      if (next.x && next.x[slot]) {
        next.x = Object.assign({}, next.x);
        var before = JSON.stringify(next.x[slot]);
        next.x[slot] = fix(next.x[slot], 'b', 'c');
        changed = JSON.stringify(next.x[slot]) !== before;
      }
    } else if (spot === 'FLOOR') {
      var b1 = JSON.stringify(next);
      next = fix(next, 'fb', 'e');
      changed = JSON.stringify(next) !== b1;
    } else {
      var b2 = JSON.stringify(next);
      next = fix(next, 'b', 'c');
      changed = JSON.stringify(next) !== b2;
    }
    if (!changed) return;
    counts[id] = next;
    data.counts = counts;
    zigWrite_(session, { revision: (Number(session.revision) || 0) + 1 }, data);
  });
}

// Monthly Inventory items counted as cases plus a smaller unit (such as
// sleeves), one record per store, separate from the catalog and every count.
// The sheet keeps the item's own UOM unless a manager explicitly changes it.
// Case-type UOMs are the larger unit; every other UOM is the smaller unit.
function zigDefaultSheetUnit_(item) {
  var u = String(item && item.uom != null ? item.uom : '').trim().toLowerCase().replace(/[\.]$/, '').trim();
  return /^(case|cs|cases|box|bx|carton|ctn)$/.test(u) ? 'larger' : 'smaller';
}

function zigSplitItem_(catalog, id) {
  var found = null;
  (catalog.monthly || []).concat(catalog.local || []).forEach(function (item) {
    if (!found && String(item.id) === id) found = item;
  });
  return found;
}

// Settings saved before larger-unit labels existed are read with defaults.
// Reading never writes them back.
function zigCaseSplitRecord_(store, catalog) {
  var entry = zigFind_(store + ':caseSplit');
  var saved = entry ? zigData_(entry) : null;
  var items = {};
  var source = saved && saved.items && typeof saved.items === 'object' ? saved.items : {};
  var cat = catalog || null;
  Object.keys(source).forEach(function (id) {
    var s = source[id];
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || !s || typeof s !== 'object') return;
    var label = typeof s.label === 'string' ? s.label.trim() : '';
    var caseLabel = typeof s.caseLabel === 'string' && s.caseLabel.trim() ? s.caseLabel.trim() : 'Case';
    var perCase = Number(s.perCase);
    var whole = Math.floor(perCase) === perCase && perCase > 0;
    var legacy = s.sheetUnit !== 'larger' && s.sheetUnit !== 'smaller';
    var chosen = s.sheetUnitChosen === true && !legacy;
    var itemLookup = function () {
      cat = cat || zigCatalog_(store);
      return zigSplitItem_(cat, id);
    };
    var sheetUnit = s.sheetUnit;
    if (!chosen) {
      var item = itemLookup();
      if (item) sheetUnit = zigDefaultSheetUnit_(item);
      else if (legacy) sheetUnit = 'larger';
    }
    var out = { on: s.on === true && !!label && whole, caseLabel: caseLabel, label: label, perCase: whole ? perCase : null, sheetUnit: sheetUnit };
    if (legacy) out.legacy = true;
    if (chosen) out.sheetUnitChosen = true;
    Object.defineProperty(out, 'itemLookup', { value: itemLookup, enumerable: false });
    var previousUnit = legacy ? 'larger' : s.sheetUnit;
    if (!chosen && previousUnit !== sheetUnit) Object.defineProperty(out, 'staleSheetUnit', { value: previousUnit, enumerable: false });
    items[id] = out;
  });
  return { items: items, revision: entry ? Number(entry.revision) || 0 : 0 };
}

function zigCaseSplitFor_(splits, id) {
  var s = splits && Object.prototype.hasOwnProperty.call(splits, id) ? splits[id] : null;
  return s && s.on && s.label && s.perCase > 0 ? s : null;
}

function zigRound4_(v) { return Math.round(v * 10000) / 10000; }

function zigBlank_(v) { return v === null || v === undefined || v === ''; }

// Raw two-unit entries for one side, or null when that side was never entered that way.
function zigRawSide_(entry, side) {
  var e = entry || {};
  var a = side === 'floor' ? 'fc' : 'sc';
  var b = side === 'floor' ? 'fp' : 'sp';
  if (e[a] === undefined && e[b] === undefined) return null;
  return { cases: zigBlank_(e[a]) ? null : inventoryNumber_(e[a]), parts: zigBlank_(e[b]) ? null : inventoryNumber_(e[b]) };
}

function zigSplitCases_(cases, parts, perCase) {
  if (zigBlank_(cases) && zigBlank_(parts)) return null;
  return zigRound4_(zigN_(cases) + zigN_(parts) / perCase);
}

// The quantity written to the sheet, in the unit chosen for this item.
function zigSplitQuantity_(cases, parts, split) {
  if (zigBlank_(cases) && zigBlank_(parts)) return null;
  if (split.sheetUnit === 'smaller') return zigRound4_(zigN_(cases) * split.perCase + zigN_(parts));
  return zigSplitCases_(cases, parts, split.perCase);
}

var ZIG_SPLIT_SIDES_ = [['storage', 'c', 'sc', 'sp', 'sv'], ['floor', 'e', 'fc', 'fp', 'fv']];

// The earlier two-unit screen labeled its first box with the item's own UOM.
// For an item counted in single pieces, move what that entry wrote into the
// smaller unit, so the written quantity stays the same.
function zigMigrateEntry_(entry, setting) {
  if (!entry || typeof entry !== 'object' || !setting || !setting.legacy || setting.sheetUnit !== 'smaller' || !(setting.perCase > 0)) return entry;
  var out = entry;
  ZIG_SPLIT_SIDES_.forEach(function (side) {
    var raw = zigRawSide_(entry, side[0]);
    if (!raw || entry[side[4]] === 2) return;
    if (out === entry) out = Object.assign({}, entry);
    out[side[2]] = null;
    out[side[3]] = zigSplitCases_(raw.cases, raw.parts, setting.perCase);
    out[side[4]] = 2;
  });
  return out;
}

// Recomputes the sheet quantity from the raw entries without changing them.
function zigCorrectEntry_(entry, setting) {
  var e = zigMigrateEntry_(entry, setting);
  if (!e || typeof e !== 'object' || !setting || !(setting.perCase > 0)) return e;
  var frozen = !setting.on || !setting.label;
  if (frozen && !setting.staleSheetUnit) return e;
  var out = e;
  ZIG_SPLIT_SIDES_.forEach(function (side) {
    var raw = zigRawSide_(e, side[0]);
    if (!raw) return;
    // Turned off earlier: correct only the quantity that the earlier setting froze.
    if (frozen && !zigSameAmount_(e[side[1]], zigSplitQuantity_(raw.cases, raw.parts, { perCase: setting.perCase, sheetUnit: setting.staleSheetUnit }))) return;
    var value = zigSplitQuantity_(raw.cases, raw.parts, setting);
    if (!zigSameAmount_(e[side[1]], value)) {
      if (out === e) out = Object.assign({}, e);
      out[side[1]] = value;
    }
  });
  return out;
}

function zigMigrateExtraSlots_(entry, setting) {
  if (!entry || typeof entry !== 'object' || !entry.x || typeof entry.x !== 'object') return entry;
  var x = entry.x;
  var changed = false;
  Object.keys(x).forEach(function (slot) {
    var next = zigMigrateEntry_(x[slot], setting);
    if (next !== x[slot]) {
      if (!changed) x = Object.assign({}, x);
      x[slot] = next;
      changed = true;
    }
  });
  return changed ? Object.assign({}, entry, { x: x }) : entry;
}

function zigMigrateCounts_(counts, splits) {
  var out = counts || {};
  var copied = false;
  Object.keys(out).forEach(function (id) {
    var setting = splits && Object.prototype.hasOwnProperty.call(splits, id) ? splits[id] : null;
    var next = zigMigrateExtraSlots_(zigCorrectEntry_(out[id], setting), setting);
    if (next !== out[id]) {
      if (!copied) { out = Object.assign({}, out); copied = true; }
      out[id] = next;
    }
  });
  return out;
}

function zigSideCases_(entry, side, split) {
  var e = zigMigrateEntry_(entry || {}, split);
  var stored = side === 'floor' ? e.e : e.c;
  var raw = split ? zigRawSide_(e, side) : null;
  if (!raw) return zigBlank_(stored) ? null : inventoryNumber_(stored);
  return zigSplitQuantity_(raw.cases, raw.parts, split);
}

function zigSameAmount_(a, b) {
  if (zigBlank_(a) || zigBlank_(b)) return zigBlank_(a) && zigBlank_(b);
  return Number(a) === Number(b);
}

// Puts a single sheet quantity into the box for the unit the sheet counts in.
function zigSetSingleSide_(entry, side, value, smaller, mark) {
  if (smaller) { entry[side[2]] = null; entry[side[3]] = value; }
  else { entry[side[2]] = value; entry[side[3]] = null; }
  if (mark) entry[side[4]] = 2;
}

// Keeps c and e in the sheet's unit after a setting changes, using the raw entries.
// Turning the setting off freezes the converted quantity and keeps the raw entries
// so turning it back on shows them again.
function zigRefreshCaseSplitDrafts_(store, id, before, after, user) {
  var was = zigCaseSplitFor_(before, id);
  var now = zigCaseSplitFor_(after, id);
  var migrating = !!(before[id] && (before[id].legacy || before[id].staleSheetUnit));
  if (!migrating && !!was === !!now && (!now || (was.perCase === now.perCase && was.sheetUnit === now.sheetUnit))) return;
  zigSessions_(store).forEach(function (session) {
    if (session.status !== 'draft' || session.workflow !== 'monthly') return;
    var data = zigData_(session);
    var counts = data.counts || {};
    var entry = counts[id];
    if (!entry || typeof entry !== 'object') return;
    var base = before[id] && before[id].on ? zigMigrateEntry_(entry, before[id]) : zigCorrectEntry_(entry, before[id]);
    var next = Object.assign({}, base);
    ZIG_SPLIT_SIDES_.forEach(function (side) {
      var key = side[1];
      var raw = zigRawSide_(base, side[0]);
      if (now) {
        if (raw) next[key] = zigSplitQuantity_(raw.cases, raw.parts, now);
        else if (!was && !zigBlank_(base[key])) {
          // Counted before the switch was on: that number is in the sheet's unit.
          zigSetSingleSide_(next, side, inventoryNumber_(base[key]), now.sheetUnit === 'smaller', false);
        }
      } else if (was && raw) {
        next[key] = zigSplitQuantity_(raw.cases, raw.parts, was);
      }
    });
    // Extra locations keep their own Storage entries; refresh them the same way.
    if (base.x && typeof base.x === 'object') {
      var nx = {};
      Object.keys(base.x).forEach(function (slot) {
        var part = base.x[slot];
        if (!part || typeof part !== 'object') { nx[slot] = part; return; }
        var np = Object.assign({}, part);
        var praw = zigRawSide_(part, 'storage');
        if (now) {
          if (praw) np.c = zigSplitQuantity_(praw.cases, praw.parts, now);
          else if (!was && !zigBlank_(part.c)) zigSetSingleSide_(np, ZIG_SPLIT_SIDES_[0], inventoryNumber_(part.c), now.sheetUnit === 'smaller', false);
        } else if (was && praw) {
          np.c = zigSplitQuantity_(praw.cases, praw.parts, was);
        }
        nx[slot] = np;
      });
      next.x = nx;
    }
    if (JSON.stringify(next) === JSON.stringify(entry)) return;
    counts[id] = next;
    data.counts = counts;
    zigWrite_(session, { revision: (Number(session.revision) || 0) + 1 }, data);
  });
}

function saveZiggisCaseSplit_(body, user) {
  var store = requireZigStore_(user, body.store);
  var id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) throw fail_('That item was not recognized.', 'bad-request');
  var catalog = zigCatalog_(store);
  var item = zigSplitItem_(catalog, id);
  if (!item) throw fail_('That item is not on the Monthly Inventory list.', 'bad-request');
  if (typeof body.on !== 'boolean') throw fail_('Choose on or off.', 'bad-request');
  var saved = zigCaseSplitRecord_(store, catalog);
  var existed = Object.prototype.hasOwnProperty.call(saved.items, id);
  var old = existed ? saved.items[id] : { on: false, caseLabel: 'Case', label: '', perCase: null, sheetUnit: zigDefaultSheetUnit_(item) };
  var clean = function (v) { return v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim(); };
  var label = old.label;
  if (body.label !== undefined) {
    if (typeof body.label !== 'string') throw fail_('Type a name for the smaller unit.', 'bad-request');
    label = clean(body.label);
  }
  if (Array.from(label).length > 20) throw fail_('The smaller unit name can be up to 20 characters.', 'bad-request');
  var caseLabel = old.caseLabel || 'Case';
  if (body.caseLabel !== undefined) {
    if (typeof body.caseLabel !== 'string') throw fail_('Type a name for the larger unit.', 'bad-request');
    caseLabel = clean(body.caseLabel) || 'Case';
  }
  if (Array.from(caseLabel).length > 20) throw fail_('The larger unit name can be up to 20 characters.', 'bad-request');
  var sheetUnit = old.sheetUnit;
  var sheetUnitChosen = old.sheetUnitChosen === true;
  if (body.sheetUnit !== undefined) {
    if (body.sheetUnit !== 'larger' && body.sheetUnit !== 'smaller') throw fail_('Choose which unit the sheet counts in.', 'bad-request');
    // Older screens always send their sheet unit. Only an explicit choice changes it.
    if (body.sheetUnitChosen === true) {
      sheetUnit = body.sheetUnit;
      sheetUnitChosen = true;
    }
  }
  var perCase = old.perCase;
  if (body.perCase !== undefined && body.perCase !== null && body.perCase !== '') {
    var n = typeof body.perCase === 'number' ? body.perCase : (/^\d+$/.test(String(body.perCase).trim()) ? Number(String(body.perCase).trim()) : NaN);
    if (!(Math.floor(n) === n && n > 0 && n <= 100000)) throw fail_('Enter how many make one case as a whole number, 1 or more.', 'bad-request');
    perCase = n;
  } else if (body.perCase === null || body.perCase === '') {
    perCase = null;
  }
  if (body.on && !label) throw fail_('Name the smaller unit, such as Sleeves.', 'bad-request');
  if (body.on && !(perCase > 0)) throw fail_('Enter how many ' + label + ' make one case.', 'bad-request');
  var next = { on: body.on, caseLabel: caseLabel, label: label, perCase: perCase, sheetUnit: sheetUnit };
  if (sheetUnitChosen) next.sheetUnitChosen = true;
  if (old.legacy || (old.sheetUnitChosen === true) !== sheetUnitChosen || old.on !== next.on || (existed && old.caseLabel !== next.caseLabel) || old.label !== next.label || old.perCase !== next.perCase || (existed && old.sheetUnit !== next.sheetUnit)) {
    var before = {};
    before[id] = old;
    var after = {};
    after[id] = next;
    // Migrate drafts before the setting stops being marked as old.
    zigRefreshCaseSplitDrafts_(store, id, before, after, user);
    saved.items[id] = next;
    var stored = {};
    Object.keys(saved.items).forEach(function (key) {
      var v = saved.items[key];
      // Other items keep their earlier form until they are saved, so their drafts still migrate correctly.
      stored[key] = v.legacy ? { on: v.on, label: v.label, perCase: v.perCase }
        : { on: v.on, caseLabel: v.caseLabel || 'Case', label: v.label, perCase: v.perCase, sheetUnit: v.sheetUnit };
      if (v.sheetUnitChosen === true) stored[key].sheetUnitChosen = true;
      // Keep other turned-off items recognizable until their own frozen counts are corrected.
      else if (key !== id && !v.on && v.staleSheetUnit && !v.legacy) stored[key].sheetUnit = v.staleSheetUnit;
    });
    var written = zigPut_(store, 'caseSplit', { items: stored }, user);
    saved.revision = written ? Number(written.revision) || saved.revision + 1 : saved.revision + 1;
  }
  return { ok: true, store: store, caseSplits: saved.items, caseSplitsRevision: saved.revision };
}

// Locations, Pars, and daily usage. A location follows the item's name into
// the other lists, so the monthly count walks the same shelves.
// Milk and Pepsi items can also be added, renamed, and removed.
var ZIG_VENDOR_LISTS_ = { milk: 'm', pepsi: 'p' };

function zigVendorFields_(item, change) {
  if (change.name !== undefined) {
    var name = zigText_(change.name);
    if (!name) throw fail_('Give the item a name.', 'bad-request');
    item.name = name;
  }
  ['uom', 'productId'].forEach(function (k) {
    if (change[k] === undefined) return;
    var v = zigText_(change[k], 80);
    if (v) item[k] = v; else delete item[k];
  });
  if (change.caseQty !== undefined) {
    var cq = zigAmount_(change.caseQty, 'Case size');
    if (cq === null || cq === 0) delete item.caseQty; else item.caseQty = cq;
  }
}

// Milk has two Pars: parWed for the Wednesday order (Friday delivery) and
// parFri for the Friday order (Tuesday delivery). A milk item without them
// uses its single Par for both.
var ZIG_MILK_PAR_LABELS_ = { parWed: 'Wed (Fri del.) Par', parFri: 'Fri (Tue del.) Par' };

function zigMilkPars_(item, input) {
  ['parWed', 'parFri'].forEach(function (k) {
    if (input[k] === undefined) return;
    var v = zigAmount_(input[k], ZIG_MILK_PAR_LABELS_[k]);
    if (v === null) delete item[k]; else item[k] = v;
    item.edited = true;
  });
}

function zigMilkPar_(item, window) {
  var own = inventoryNumber_(window === 'fri' ? item.parFri : item.parWed);
  return own !== null ? own : zigN_(item.par);
}

// The milk order window saved with the draft (1 = Wednesday, 2 = Friday), or
// the next upcoming order day in Central time: Sat-Wed -> Wednesday, Thu-Fri -> Friday.
function zigMilkWindow_(orders, when) {
  var saved = inventoryNumber_(orders && orders._milkWindow);
  if (saved === 1) return 'wed';
  if (saved === 2) return 'fri';
  var parts = Utilities.formatDate(when || now_(), 'America/Chicago', 'yyyy-MM-dd').split('-').map(Number);
  var day = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay(); // 0 = Sunday
  return day === 4 || day === 5 ? 'fri' : 'wed';
}

function saveZiggisItems_(body, user) {
  var store = requireZigStore_(user, body.store);
  var changes = Array.isArray(body.changes) ? body.changes : [];
  var add = Array.isArray(body.add) ? body.add : [];
  var remove = Array.isArray(body.remove) ? body.remove.map(String) : [];
  if (!changes.length && !add.length && !remove.length) throw fail_('Nothing to save.', 'bad-request');
  if (changes.length + add.length + remove.length > INVENTORY_MAX_ITEMS_) throw fail_('Too many items at once.', 'bad-request');
  var catalog = zigCatalog_(store);
  var byId = {};
  var listOf = {};
  ZIG_LISTS_.forEach(function (list) { catalog[list].forEach(function (item) { byId[item.id] = item; listOf[item.id] = list; }); });
  remove.forEach(function (id) {
    if (!byId[id]) throw fail_('That item was not recognized.', 'bad-request');
    var list = listOf[id];
    if (!ZIG_VENDOR_LISTS_[list]) throw fail_('Only Milk and Pepsi items can be removed here.', 'bad-request');
    catalog[list] = catalog[list].filter(function (item) { return item.id !== id; });
    delete byId[id];
  });
  var moved = {};
  changes.forEach(function (change) {
    var id = String(change && change.id);
    if (remove.indexOf(id) !== -1) return;
    var item = byId[id];
    if (!item) throw fail_('That item was not recognized.', 'bad-request');
    var vendorEdit = ['name', 'uom', 'productId', 'caseQty'].some(function (k) { return change[k] !== undefined; });
    if (vendorEdit) {
      if (!ZIG_VENDOR_LISTS_[listOf[id]]) throw fail_('Only Milk and Pepsi items can be changed that way here.', 'bad-request');
      zigVendorFields_(item, change);
      item.edited = true;
    }
    if (change.location !== undefined) {
      item.location = zigLocation_(change.location);
      moved[zigNameKey_(item.name)] = item.location;
    }
    ['par', 'dailyUsage'].forEach(function (k) {
      if (change[k] === undefined) return;
      var v = zigAmount_(change[k], k === 'par' ? 'Par' : 'Daily usage');
      if (v === null) delete item[k]; else item[k] = v;
      item.edited = true;
    });
    if (listOf[id] === 'milk') zigMilkPars_(item, change);
  });
  var added = [];
  add.forEach(function (input, i) {
    var list = String(input && input.list || '');
    if (!ZIG_VENDOR_LISTS_[list]) throw fail_('Only Milk and Pepsi items can be added here.', 'bad-request');
    if (catalog[list].length >= 200) throw fail_('That list is full.', 'bad-request');
    var name = zigText_(input.name);
    if (!name) throw fail_('Give the new item a name.', 'bad-request');
    var base = zigId_(ZIG_VENDOR_LISTS_[list] + '_', name + '|' + now_().getTime() + '|' + i);
    var id = base;
    for (var n = 2; byId[id]; n++) id = base + '_' + n;
    var item = { id: id, name: name, location: zigLocation_(input.location), edited: true };
    zigVendorFields_(item, { uom: input.uom, productId: input.productId, caseQty: input.caseQty });
    ['par', 'dailyUsage'].forEach(function (k) {
      var v = zigAmount_(input[k], k === 'par' ? 'Par' : 'Daily usage');
      if (v !== null) item[k] = v;
    });
    if (list === 'milk') zigMilkPars_(item, input);
    catalog[list].push(item);
    byId[id] = item;
    added.push(id);
  });
  Object.keys(ZIG_VENDOR_LISTS_).forEach(function (list) {
    var touched = add.some(function (a) { return a.list === list; }) || changes.some(function (c) { return c && c.name !== undefined && listOf[String(c.id)] === list; });
    if (!touched) return;
    var names = {};
    catalog[list].forEach(function (item) {
      var key = zigNameKey_(item.name);
      if (names[key]) throw fail_(item.name + ' is already on this list.', 'duplicate-item');
      names[key] = true;
    });
  });
  ZIG_LISTS_.forEach(function (list) {
    catalog[list].forEach(function (item) {
      var key = zigNameKey_(item.name);
      if (Object.prototype.hasOwnProperty.call(moved, key)) item.location = moved[key];
    });
  });
  zigPut_(store, 'catalog', catalog, user);
  return { ok: true, store: store, catalog: catalog, added: added };
}

function zigTab_(book, name) {
  var sheet = book.getSheetByName(name);
  if (!sheet) return null;
  return sheet.getRange(1, 1, Math.max(sheet.getLastRow(), 1), Math.max(sheet.getLastColumn(), 1)).getValues();
}

function zigId_(prefix, text) {
  var h = 5381;
  var s = zigNameKey_(text);
  for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return prefix + h.toString(36);
}

// Location Specific Items are entered by hand in columns P-U of the monthly tabs:
// P type, Q name, R quantity (not imported), S unit, T cost.
// Monthly tabs written by the app list them in A-J instead.
function zigReadLocalRows_(sheet) {
  var lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn();
  if (lastRow < 1) return null;
  if (lastCol >= 17) {
    var width = Math.min(6, lastCol - 15);
    var side = sheet.getRange(1, 16, lastRow, width).getValues();
    var start = -1;
    for (var i = 0; i < side.length; i++) {
      if (zigNameKey_(side[i][0]) === 'location specific items') { start = i + 1; break; }
    }
    if (start !== -1) {
      var rows = [];
      for (var j = start; j < side.length; j++) {
        var r = side[j];
        var name = zigText_(r[1]);
        if (!name) continue;
        if (zigNameKey_(name) === 'product description' && zigNameKey_(r[0]) === 'b/f/r') continue;
        rows.push({ type: zigText_(r[0], 80).toUpperCase(), name: name, uom: zigText_(r[3], 80), price: r[4] });
      }
      return rows;
    }
  }
  if (lastCol >= 9) {
    var main = sheet.getRange(1, 1, lastRow, 9).getValues();
    var generated = main.some(function (r) {
      return zigNameKey_(r[0]) === 'location #' && zigNameKey_(r[2]) === 'category' && zigNameKey_(r[3]) === 'display name';
    });
    if (generated) {
      var out = [];
      main.forEach(function (r) {
        if (zigNameKey_(r[2]) === 'location specific' && zigText_(r[3])) {
          out.push({ type: zigText_(r[1], 80).toUpperCase(), name: zigText_(r[3]), uom: zigText_(r[7], 80), price: r[8] });
        }
      });
      if (out.length) return out;
    }
  }
  return null;
}

function zigSyncLocal_(store, book, catalog) {
  var tabs = book.getSheets().map(function (sheet) {
    var m = /^(\d{4})[ -]?(0[1-9]|1[0-2])$/.exec(String(sheet.getName()).trim());
    return m ? { sheet: sheet, month: m[1] + m[2] } : null;
  }).filter(function (t) { return t; });
  tabs.sort(function (a, b) { return a.month < b.month ? 1 : a.month > b.month ? -1 : 0; });
  // The inventory form template is the master list for location-specific items.
  var templates = [];
  var primary = book.getSheetByName('2023 Inventory Form');
  if (primary) templates.push({ sheet: primary });
  book.getSheets().forEach(function (sheet) {
    var name = String(sheet.getName()).trim();
    if (name === '2023 Inventory Form') return;
    if (!/(^|\s)inventory form$/i.test(name) || /^copy of\s/i.test(name)) return;
    if (typeof sheet.isSheetHidden === 'function' && sheet.isSheetHidden()) return;
    templates.push({ sheet: sheet });
  });
  tabs = templates.concat(tabs);
  var rows = null;
  for (var i = 0; i < tabs.length && rows === null; i++) {
    rows = zigReadLocalRows_(tabs[i].sheet);
    // An empty template section falls through to the next source.
    if (i < templates.length && rows !== null && !rows.length) rows = null;
  }
  if (!rows || !rows.length) return;

  var old = Object.create(null);
  catalog.local.forEach(function (item) {
    var key = zigNameKey_(item.name);
    if (!old[key]) old[key] = item;
  });
  var used = Object.create(null);
  ZIG_LISTS_.forEach(function (list) { catalog[list].forEach(function (item) { used[item.id] = true; }); });
  var seen = Object.create(null);
  var matched = [];
  var updated = [];
  var added = [];
  rows.forEach(function (row) {
    var key = zigNameKey_(row.name);
    if (seen[key]) return;
    seen[key] = true;
    var prev = old[key];
    var item;
    if (prev) {
      item = Object.assign({}, prev);
      matched.push(prev);
    } else {
      var base = zigId_('l', row.name), id = base, n = 2;
      while (used[id]) id = base + '_' + (n++);
      used[id] = true;
      item = { id: id, name: row.name };
    }
    item.type = row.type;
    if (row.uom) item.uom = row.uom;
    var price = typeof row.price === 'string' ? inventoryNumber_(row.price.replace(/[$,]/g, '').trim()) : inventoryNumber_(row.price);
    if (price !== null && price >= 0 && price <= 1000000) item.price = price;
    if (prev) updated.push({ prev: prev, item: item }); else added.push(item);
  });

  var missing = catalog.local.filter(function (item) { return matched.indexOf(item) === -1; });
  var counted = Object.create(null);
  if (missing.length) {
    zigSessions_(store).forEach(function (entry) {
      if (entry.status !== 'draft') return;
      var counts = (zigData_(entry) || {}).counts || {};
      Object.keys(counts).forEach(function (id) {
        var c = counts[id] || {};
        if ((c.c !== null && c.c !== undefined && c.c !== '') || (c.e !== null && c.e !== undefined && c.e !== '')) counted[id] = true;
      });
    });
  }
  var result = [];
  catalog.local.forEach(function (item) {
    var at = -1;
    for (var k = 0; k < updated.length; k++) if (updated[k].prev === item) { at = k; break; }
    if (at !== -1) result.push(updated[at].item);
    else if (counted[item.id]) result.push(item);
  });
  result = result.concat(added);
  if (result.length > INVENTORY_MAX_ITEMS_) throw fail_('Too many location-specific items on the store sheet.', 'bad-request');
  catalog.local = result;
}

// Pulls fresh items and prices from the store's own sheet. Locations and any
// Par or usage changed in the app are kept.
function zigSyncSource_(store, user) {
  var id = tuesdayProp_('ZIGGIS_SOURCE_SHEET_' + store);
  if (!id) return '';
  var book;
  try { book = SpreadsheetApp.openById(id); } catch (err) { throw fail_('The app could not open this store\'s inventory sheet.', 'source-access'); }
  var catalog = zigCatalog_(store);
  var where = {};
  ZIG_LISTS_.forEach(function (list) { catalog[list].forEach(function (item) { if (item.location) where[zigNameKey_(item.name)] = item.location; }); });
  var locs = zigTab_(book, 'Locations');
  if (locs && locs.length) {
    var head = locs[0].map(function (v) { return String(v).trim().toLowerCase(); });
    var col = head.indexOf('location#');
    var nameCol = col === 8 ? 4 : 0;
    if (col !== -1) locs.slice(1).forEach(function (r) {
      var key = zigNameKey_(r[nameCol]);
      var text = String(r[col] || '').trim();
      if (key && !where[key] && /^\d{3,5}$/.test(text) && text !== '99999') where[key] = text;
    });
  }
  var master = zigTab_(book, 'DT Inventory Master');
  var prices = {};
  if (master) {
    var oldM = {};
    catalog.monthly.forEach(function (item) { oldM[zigNameKey_(item.name)] = item; });
    var monthly = [];
    var seenM = {};
    master.slice(6).forEach(function (r) {
      var name = zigText_(r[5]);
      var key = zigNameKey_(name);
      if (!name || seenM[key]) return;
      seenM[key] = true;
      var prev = oldM[key];
      var price = inventoryNumber_(r[9]);
      var item = { id: prev ? prev.id : zigId_('i', name), name: name, type: zigText_(r[2], 4), category: zigText_(r[3], 80), uom: zigText_(r[8], 80), location: prev ? prev.location : (where[key] || '') };
      if (price !== null && price >= 0) item.price = price;
      prices[key] = item;
      monthly.push(item);
    });
    if (monthly.length) catalog.monthly = monthly;
  }
  var pars = {};
  var parTab = zigTab_(book, 'Par Sheet');
  if (parTab) parTab.slice(1).forEach(function (r) {
    var key = zigNameKey_(r[2]);
    if (key) pars[key] = { type: zigText_(r[0], 4), par: inventoryNumber_(r[4]), dailyUsage: inventoryNumber_(r[5]) };
  });
  var guide = zigTab_(book, 'Gold Seal Order & Par Sheet');
  if (guide) {
    var oldD = {};
    catalog.dry.forEach(function (item) { oldD[String(item.productId)] = item; });
    var dry = [];
    var seenD = {};
    guide.slice(3).forEach(function (r) {
      var pid = String(r[0] === null || r[0] === undefined ? '' : r[0]).trim();
      var name = zigText_(r[4]);
      if (!/^\d+$/.test(pid) || !name || seenD[pid]) return;
      seenD[pid] = true;
      var key = zigNameKey_(name);
      var prev = oldD[pid];
      var p = pars[key] || { par: inventoryNumber_(r[7]), dailyUsage: inventoryNumber_(r[8]) };
      var item = prev ? JSON.parse(JSON.stringify(prev)) : { id: 'd' + pid, location: where[key] || '' };
      item.productId = pid;
      item.name = name;
      item.category = zigText_(r[2], 80);
      if (p.type) item.type = p.type;
      var cq = inventoryNumber_(r[6]);
      if (cq !== null && cq > 0) item.caseQty = cq;
      if (!item.edited) {
        ['par', 'dailyUsage'].forEach(function (k) {
          if (p[k] !== null && p[k] !== undefined && p[k] >= 0) item[k] = p[k]; else delete item[k];
        });
      }
      if (prices[key]) {
        if (prices[key].price !== undefined) item.price = prices[key].price;
        if (prices[key].uom) item.uom = prices[key].uom;
      }
      dry.push(item);
    });
    if (dry.length) catalog.dry = dry;
  }
  zigSyncLocal_(store, book, catalog);
  catalog.pepsi.forEach(function (item) {
    var hit = prices[zigNameKey_(item.name)];
    if (hit && hit.price !== undefined) item.price = hit.price;
  });
  zigPut_(store, 'catalog', catalog, user);
  zigSyncParSheet_(store, user, book);
  return 'Updated from the store sheet.';
}

// ---- Par Sheet (Daily Usage / Par Calculator) ------------------------------
// The store sheet's "Par Sheet to Find Daily Usage" tab holds the process that
// works out daily usage: F2 is the days between the two counts, column E the
// count after the order arrived, column F the count before the next order.
// It is copied into ZiggisInventory as <STORE>:parsheet so the calculator shows
// it from day one. Once someone saves the Par Sheet in the app, their edits win
// and a refresh from the store sheet leaves them alone.

var ZIG_PAR_SHEET_TAB_ = 'Par Sheet to Find Daily Usage';

function zigParNumber_(value) {
  if (value === '' || value === null || value === undefined) return null;
  var n = Number(value);
  return isFinite(n) ? n : null;
}

function zigParDay_(value) {
  var text = String(value === null || value === undefined ? '' : value).trim();
  if (!text) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw fail_('Dates should look like 2026-12-01.', 'bad-request');
  return text;
}

function zigReadParSheetTab_(book, catalog) {
  var tab = zigTab_(book, ZIG_PAR_SHEET_TAB_);
  if (!tab || tab.length < 4) return null;
  var days = zigParNumber_(tab[1] && tab[1][5]);
  if (days === null || days <= 0) days = 7;
  var byName = {};
  (catalog.dry || []).forEach(function (item) {
    var key = zigNameKey_(item.name);
    if (key && !byName[key]) byName[key] = String(item.id);
  });
  var rows = {};
  var matched = 0;
  for (var r = 3; r < tab.length; r++) {
    var id = byName[zigNameKey_(tab[r][2])];
    if (!id) continue;
    var start = zigParNumber_(tab[r][4]);
    var end = zigParNumber_(tab[r][5]);
    // A repeated item keeps the first row that has counts.
    if (rows[id] && (rows[id].start !== null || rows[id].end !== null || (start === null && end === null))) continue;
    if (!rows[id]) matched++;
    rows[id] = { start: start, received: null, end: end };
  }
  if (!matched) return null;
  return { startDate: '', endDate: '', days: days, rows: rows, edited: false, source: 'sheet' };
}

function zigOpenSource_(store) {
  var id = tuesdayProp_('ZIGGIS_SOURCE_SHEET_' + store);
  if (!id) return null;
  try { return SpreadsheetApp.openById(id); } catch (err) { return null; }
}

// Copies the store sheet's Par Sheet in unless the app has saved edits.
function zigSyncParSheet_(store, user, book) {
  var saved = zigGet_(store, 'parsheet');
  if (saved && saved.edited) return saved;
  var source = book || zigOpenSource_(store);
  if (!source) return saved;
  var parsed = null;
  try { parsed = zigReadParSheetTab_(source, zigCatalog_(store)); } catch (err) { parsed = null; }
  if (!parsed) return saved;
  zigPut_(store, 'parsheet', parsed, user, { source: 'sheet' });
  return parsed;
}

function zigParSheet_(store, user) {
  var saved = zigGet_(store, 'parsheet');
  if (saved) return saved;
  return zigSyncParSheet_(store, user, null) || { startDate: '', endDate: '', days: 7, rows: {}, edited: false, source: '' };
}

function saveZiggisParSheet_(body, user) {
  var store = requireZigStore_(user, body.store);
  var input = body.parSheet || {};
  var known = {};
  zigCatalog_(store).dry.forEach(function (item) { known[String(item.id)] = true; });
  var rows = {};
  var src = input.rows && typeof input.rows === 'object' ? input.rows : {};
  Object.keys(src).forEach(function (id) {
    if (!known[id]) return;
    var row = src[id] || {};
    var clean = {};
    ['start', 'received', 'end'].forEach(function (k) {
      var v = zigParNumber_(row[k]);
      if (v !== null && Math.abs(v) > 1000000) throw fail_('A count is out of range.', 'bad-request');
      clean[k] = v;
    });
    if (clean.start === null && clean.received === null && clean.end === null) return;
    rows[id] = clean;
  });
  var days = zigParNumber_(input.days);
  if (days !== null && (days <= 0 || days > 3660)) throw fail_('Days between counts should be more than 0.', 'bad-request');
  var data = {
    startDate: zigParDay_(input.startDate), endDate: zigParDay_(input.endDate),
    days: days === null ? 7 : days, rows: rows, edited: true, source: 'app'
  };
  zigPut_(store, 'parsheet', data, user, { source: 'app', items: Object.keys(rows).length });
  return { ok: true, store: store, parSheet: data };
}

// ---- outside feeds (Revel sales, invoice prices) --------------------------

function zigMatchKey_(name) {
  return String(name || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
}

function zigDay_(value) {
  var text = zigText_(value, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
}

// Groups dairy names from invoices and item lists.
function zigDairyKind_(name) {
  var k = ' ' + zigMatchKey_(name) + ' ';
  if (/ shelf stable /.test(k)) return '';
  if (/ egg ?nog /.test(k)) return 'eggnog';
  if (/ (half and half|h and h|half half|hh) /.test(k)) return 'halfandhalf';
  if (/ (heavy|uht|36|40) /.test(k) && / (whip|whipping|cream|crm) /.test(k)) return 'heavycream';
  if (/ (whipped|aero|whip) /.test(k) && / (cream|crm|aero) /.test(k)) return 'whipped';
  if (/ (choc|chocolate) /.test(k)) return 'chocolate';
  if (/ (skim|fat free|nonfat|non fat) /.test(k)) return 'skim';
  if (/ whole /.test(k)) return 'whole';
  return '';
}

function zigRevelFeed_(store, input, stamp) {
  var sold = {};
  var unmatched = [];
  Object.keys(input.sold || {}).slice(0, INVENTORY_MAX_ITEMS_).forEach(function (id) {
    var v = zigAmount_(input.sold[id], 'Units sold');
    if (v !== null && /^[A-Za-z0-9_-]+$/.test(id)) sold[id] = v;
  });
  if (Array.isArray(input.products)) {
    var lookup = {};
    zigCatalog_(store).frozen.forEach(function (item) {
      [item.name].concat(item.revelNames || []).forEach(function (alias) {
        var key = zigMatchKey_(alias);
        if (key && !lookup[key]) lookup[key] = item.id;
      });
    });
    var summed = {};
    input.products.slice(0, INVENTORY_MAX_ITEMS_ * 2).forEach(function (p) {
      var name = zigText_(p && p.name);
      var qty = zigAmount_(p && p.qty, 'Units sold');
      if (!name || qty === null) return;
      var id = lookup[zigMatchKey_(name)];
      if (!id) { if (unmatched.length < 50) unmatched.push(name); return; }
      summed[id] = (summed[id] || 0) + qty;
    });
    Object.keys(summed).forEach(function (id) { if (sold[id] === undefined) sold[id] = summed[id]; });
  }
  var out = { sold: sold, days: zigRange_(input.days || 30, 1, 365, 'Days in Revel', true), at: stamp };
  var from = zigDay_(input.from), to = zigDay_(input.to);
  if (from && to) { out.from = from; out.to = to; }
  return { feed: out, unmatched: unmatched };
}

// Invoice lines: [{ id?, code?, name?, price }]. Each price lands on the
// matching milk order item and location-specific monthly item.
function zigPrairieFeed_(store, input, feed, stamp) {
  var items = Array.isArray(input.items) ? input.items.slice(0, 200) : [];
  if (!items.length) throw fail_('That invoice has no items.', 'bad-request');
  var date = zigDay_(input.invoiceDate);
  if (input.invoiceDate && !date) throw fail_('Invoice date should look like 2026-01-31.', 'bad-request');
  if (date && feed.prairie && feed.prairie.invoiceDate && date < feed.prairie.invoiceDate) {
    throw fail_('A newer Prairie Farms invoice is already loaded.', 'stale-feed');
  }
  var catalog = zigCatalog_(store);
  var number = zigText_(input.invoiceNumber, 40);
  var matched = 0;
  var unmatched = [];
  feed.prices = feed.prices || {};
  items.forEach(function (line) {
    var price = zigAmount_(line && line.price, 'Price');
    if (price === null || price <= 0) return;
    var code = zigText_(line.code, 40);
    var name = zigText_(line.name);
    var kind = zigDairyKind_(name);
    var hits = [];
    if (line.id) {
      ['local', 'milk'].forEach(function (list) {
        catalog[list].forEach(function (item) { if (item.id === String(line.id)) hits.push(item); });
      });
      if (hits[0]) {
        var same = zigNameKey_(hits[0].name);
        ['local', 'milk'].forEach(function (list) {
          catalog[list].forEach(function (item) { if (hits.indexOf(item) === -1 && zigNameKey_(item.name) === same) hits.push(item); });
        });
      }
    } else {
      ['local', 'milk'].forEach(function (list) {
        var pool = catalog[list].filter(function (item) { return list === 'milk' || item.prairieFarms; });
        var hit = code ? pool.filter(function (item) { return String(item.productId || '') === code; }) : [];
        if (!hit.length && name) hit = pool.filter(function (item) { return zigMatchKey_(item.name) === zigMatchKey_(name); });
        if (!hit.length && kind) {
          hit = pool.filter(function (item) { return zigDairyKind_(item.name) === kind; });
          if (hit.length > 1) hit = [];
        }
        hits = hits.concat(hit);
      });
    }
    if (!hits.length) { unmatched.push(name || code || String(line.id || '')); return; }
    hits.forEach(function (item) {
      var entry = { price: price, at: stamp, source: 'prairie' };
      if (date) entry.invoiceDate = date;
      if (number) entry.invoiceNumber = number;
      feed.prices[item.id] = entry;
      matched++;
    });
  });
  feed.prairie = { at: stamp, invoiceDate: date, invoiceNumber: number, matched: matched };
  return { matched: matched, unmatched: unmatched };
}

function saveZiggisFeed_(body, user) {
  var store = requireZigStore_(user, body.store);
  if (!body.revel && !body.prices && !body.prairie) throw fail_('Nothing to save.', 'bad-request');
  var feed = zigGet_(store, 'feed') || {};
  var stamp = now_().toISOString();
  var result = { ok: true, store: store };
  if (body.revel) {
    var revel = zigRevelFeed_(store, body.revel, stamp);
    feed.revel = revel.feed;
    if (revel.unmatched.length) result.unmatchedProducts = revel.unmatched;
  }
  if (body.prices) {
    feed.prices = feed.prices || {};
    Object.keys(body.prices).slice(0, INVENTORY_MAX_ITEMS_).forEach(function (id) {
      var v = zigAmount_(body.prices[id], 'Price');
      if (v !== null && /^[A-Za-z0-9_-]+$/.test(id)) feed.prices[id] = { price: v, at: stamp };
    });
  }
  if (body.prairie) {
    var prairie = zigPrairieFeed_(store, body.prairie, feed, stamp);
    result.matchedPrices = prairie.matched;
    if (prairie.unmatched.length) result.unmatchedPrices = prairie.unmatched;
  }
  zigPut_(store, 'feed', feed, user);
  result.feed = feed;
  return result;
}

// ---- sessions -------------------------------------------------------------

function zigPublicSession_(entry) {
  var s = entry.summaryObj || {};
  var out = {
    id: String(entry.docId), store: String(entry.store), workflow: String(entry.workflow), status: String(entry.status),
    createdAt: String(entry.createdAt || ''), updatedAt: String(entry.updatedAt || ''), updatedByName: String(entry.updatedByName || ''),
    revision: Number(entry.revision) || 0, submittedAt: s.submittedAt || '', submittedByName: s.submittedByName || '',
    period: s.period || '', cases: s.cases || 0, totals: s.totals || null, portal: s.portal || '', emailedAt: s.emailedAt || ''
  };
  if (Array.isArray(s.receivedIds) && s.receivedIds.length) out.receivedIds = s.receivedIds.slice();
  return out;
}

function zigSessions_(store) {
  return zigIndex_().filter(function (e) { return e.kind === 'session' && String(e.store) === store; });
}

function zigSessionById_(user, id) {
  var entry = zigFind_(String(id || ''));
  if (!entry || entry.kind !== 'session') throw fail_('That count was not found.', 'not-found');
  requireZigStore_(user, String(entry.store));
  return entry;
}

function getZiggisInventory_(body, user) {
  var store = requireZigStore_(user, body.store);
  var sessions = zigSessions_(store);
  var drafts = {};
  sessions.forEach(function (e) { if (e.status === 'draft') drafts[e.workflow] = zigPublicSession_(e); });
  var done = sessions.filter(function (e) { return e.status === 'submitted'; }).sort(function (a, b) {
    return String(a.summaryObj.submittedAt) < String(b.summaryObj.submittedAt) ? 1 : -1;
  });
  var dryCounts = done.filter(function (e) { return e.workflow === 'dry'; }).slice(0, 12).map(function (e) {
    var d = zigData_(e);
    return { id: String(e.docId), at: e.summaryObj.submittedAt, counts: (d.snapshot && d.snapshot.counts) || {}, received: (d.snapshot && d.snapshot.received) || {} };
  });
  var lastFrozenEntry = done.filter(function (e) { return e.workflow === 'frozen'; })[0];
  var lastFrozen = null;
  if (lastFrozenEntry) {
    var fd = zigData_(lastFrozenEntry);
    lastFrozen = { at: lastFrozenEntry.summaryObj.submittedAt, inputs: (fd.snapshot && fd.snapshot.inputs) || {}, revelDays: fd.snapshot && fd.snapshot.revelDays };
  }
  var seeded = (zigGet_(store, 'history') || {}).months || [];
  var months = {};
  seeded.forEach(function (m) { months[m.period] = m; });
  done.filter(function (e) { return e.workflow === 'monthly'; }).reverse().forEach(function (e) {
    months[e.summaryObj.period] = { period: e.summaryObj.period, totals: e.summaryObj.totals, id: String(e.docId) };
  });
  var unitNames = { names: {}, revision: 0 };
  // Unit names are only labels. If they cannot be read, the count still opens.
  try { unitNames = zigUnitNameRecord_(store); } catch (err) { console.error('Ziggi unit names could not be read.'); unitNames = null; }
  var out = {
    ok: true, store: store, storeType: inventoryStoreConfig_(store).type, canManage: isAdmin_(user),
    catalog: zigCatalog_(store), settings: zigSettings_(store), feed: zigGet_(store, 'feed') || {},
    floorOrder: zigFloorOrder_(store),
    drafts: drafts, dryCounts: dryCounts, lastFrozen: lastFrozen, parSheet: zigParSheet_(store, user),
    monthlyHistory: Object.keys(months).sort().reverse().map(function (k) { return months[k]; }),
    history: done.slice(0, 40).map(zigPublicSession_),
    loadedAt: inventoryLoadedAt_(store),
    emailReady: !!tuesdayProp_('ZIGGIS_MONTHLY_EMAIL_TO')
  };
  if (unitNames) {
    out.unitNames = unitNames.names;
    out.unitNamesRevision = unitNames.revision;
  }
  // Two-unit settings are only used for items that have them. If they cannot be read, the count still opens.
  try {
    var caseSplits = zigCaseSplitRecord_(store, out.catalog);
    out.caseSplits = caseSplits.items;
    out.caseSplitsRevision = caseSplits.revision;
  } catch (err) { console.error('Ziggi two-unit settings could not be read.'); }
  // Extra locations are optional. If they cannot be read, the count still opens.
  try {
    var extras = zigExtraLocationRecord_(store);
    out.extraLocations = extras.items;
    out.unit0Order = extras.unit0;
    out.countBoxes = extras.boxes;
    out.countDefaults = extras.defaults;
    out.extraLocationsRevision = extras.revision;
  } catch (err) { console.error('Ziggi extra locations could not be read.'); }
  return out;
}

function getZiggisSession_(body, user) {
  var entry = zigSessionById_(user, body.sessionId);
  var data = zigData_(entry);
  var readCounts = data.counts || {};
  if (entry.status === 'draft' && entry.workflow === 'monthly' && Object.keys(readCounts).length) {
    try { readCounts = zigMigrateCounts_(readCounts, zigCaseSplitRecord_(String(entry.store)).items); }
    catch (err) { console.error('Ziggi two-unit counts could not be read with the current settings.'); }
  }
  var out = { ok: true, session: zigPublicSession_(entry), counts: readCounts, orders: data.orders || {}, snapshot: data.snapshot || null };
  if (entry.status === 'submitted' && ZIG_WORKFLOWS_[entry.workflow]) out.job = zigPublicJob_(zigJobForSession_(entry.docId));
  return out;
}

// Two-unit entries keep the raw larger and smaller units (sc/sp for Storage,
// fc/fp for On Floor). Screens send c/e as the quantity for the sheet.
function zigOldSingle_(setting) {
  if (!setting || typeof setting.itemLookup !== 'function') return false;
  var item = setting.itemLookup();
  return !!(item && zigDefaultSheetUnit_(item) === 'smaller');
}

function zigSplitFields_(before, entry, next, splits, id, currentClient) {
  var setting = splits && Object.prototype.hasOwnProperty.call(splits, id) ? splits[id] : null;
  var split = splits ? zigCaseSplitFor_(splits, id) : null;
  before = zigCorrectEntry_(before, setting);
  var aware = ['sc', 'sp', 'fc', 'fp'].some(function (k) { return entry[k] !== undefined; });
  var fromCurrent = currentClient === true && entry.legacySplitEntry !== true;
  var mark = !!(setting && setting.legacy && setting.sheetUnit === 'smaller');
  ZIG_SPLIT_SIDES_.forEach(function (side) {
    var a = side[2], b = side[3], key = side[1], marker = side[4];
    var oldRaw = before ? zigRawSide_(before, side[0]) : null;
    if (aware && (entry[a] !== undefined || entry[b] !== undefined)) {
      var incoming = {
        cases: zigBlank_(entry[a]) ? null : zigAmount_(entry[a], 'Count'),
        parts: zigBlank_(entry[b]) ? null : zigAmount_(entry[b], 'Count')
      };
      if (!fromCurrent && setting && setting.perCase > 0) {
        // The earlier two-unit screen: unchanged sides stay as they are now.
        if (oldRaw && zigSameAmount_(incoming.cases, oldRaw.cases) && zigSameAmount_(incoming.parts, oldRaw.parts)) {
          incoming = oldRaw;
        } else if (setting.sheetUnit === 'smaller' && zigOldSingle_(setting)) {
          incoming = { cases: null, parts: zigSplitCases_(incoming.cases, incoming.parts, setting.perCase) };
        }
      }
      next[a] = incoming.cases;
      next[b] = incoming.parts;
    } else if (oldRaw) {
      next[a] = oldRaw.cases;
      next[b] = oldRaw.parts;
    }
    if (next[a] === undefined && next[b] === undefined) return;
    if (!aware || !split) {
      if (!before || !zigSameAmount_(next[key], before[key])) {
        zigSetSingleSide_(next, side, next[key], !!(setting && setting.sheetUnit === 'smaller'), false);
      }
    }
    if (mark || (before && before[marker] === 2)) next[marker] = 2;
    if (split) next[key] = zigSplitQuantity_(next[a], next[b], split);
  });
  return next;
}

// Screen keys for an extra location end in ~slot, e.g. "000|i2~x1".
function zigCountKey_(key) {
  var id = key.indexOf('|') === -1 ? key : key.split('|')[1];
  var slot = '';
  var at = id.indexOf('~');
  if (at !== -1) { slot = id.slice(at + 1); id = id.slice(0, at); }
  return { id: id, slot: slot };
}


// Count boxes on one entry. holder.b (or holder.fb for On Floor) maps box id
// to that box's own entry { c, sc, sp }. The side's c (or e) is their sum, so
// screens that show one box see the sum.
function zigCleanBox_(b, splits, id, currentClient) {
  if (!b || typeof b !== 'object') return null;
  var c = zigAmount_(b.c, 'Count');
  var next = { c: c };
  if (splits && (b.sc !== undefined || b.sp !== undefined)) {
    var tempNext = { c: c, e: null };
    zigSplitFields_(null, { c: c, e: null, sc: b.sc, sp: b.sp }, tempNext, splits, id, currentClient);
    next.c = tempNext.c;
    ['sc', 'sp', 'sv'].forEach(function (k) { if (tempNext[k] !== undefined) next[k] = tempNext[k]; });
  } else {
    ['sc', 'sp', 'sv'].forEach(function (k) { if (b[k] !== undefined && b[k] !== null) next[k] = zigAmount_(b[k], 'Count'); });
  }
  return next;
}

function zigApplyBoxes_(oldHolder, entry, next, key, sumKey, splits, id, currentClient) {
  oldHolder = oldHolder && typeof oldHolder === 'object' ? oldHolder : {};
  var oldMap = oldHolder[key] && typeof oldHolder[key] === 'object' ? oldHolder[key] : null;
  if (entry[key] !== undefined && entry[key] !== null && typeof entry[key] === 'object') {
    var map = {};
    Object.keys(entry[key]).forEach(function (bid) {
      if (!/^b[0-9]{1,3}$/.test(bid)) return;
      var clean = zigCleanBox_(entry[key][bid], splits, id, currentClient);
      if (clean) map[bid] = clean;
    });
    next[key] = map;
    next[sumKey] = zigBoxesSum_(map, splits ? zigCaseSplitFor_(splits, id) : null);
    return;
  }
  if (!oldMap) return;
  // A screen that sends one number (older cached screens, or the plain box):
  // keep every box entry. If that number changed, the difference goes on the first box.
  var map = Object.assign({}, oldMap);
  var split = splits ? zigCaseSplitFor_(splits, id) : null;
  var oldSum = zigBoxesSum_(oldMap, split);
  var incoming = next[sumKey];
  if (!zigSameAmount_(incoming, oldSum)) {
    var ids = Object.keys(map).sort(function (a, b) { return Number(a.slice(1)) - Number(b.slice(1)); });
    var first = ids[0] || 'b1';
    var others = 0;
    ids.forEach(function (bid) {
      if (bid === first) return;
      var v = split ? zigSideCases_(map[bid], 'storage', split) : map[bid].c;
      others += zigN_(v);
    });
    var rest = zigBlank_(incoming) ? null : Math.round((zigN_(incoming) - others) * 10000) / 10000;
    var fb = { c: rest };
    if (split && rest !== null) zigSetSingleSide_(fb, ZIG_SPLIT_SIDES_[0], rest, split.sheetUnit === 'smaller', false);
    map[first] = fb;
  }
  next[key] = map;
  var sum = zigBoxesSum_(map, split);
  if (zigBlank_(incoming) && sum !== null) next[sumKey] = sum;
}

// Saves one extra location's Storage entry. It keeps its own raw two-unit
// boxes (sc/sp), handled like the Storage side of the item.
function zigMergeExtraCount_(current, id, slot, entry, splits, currentClient) {
  if (!/^x[0-9]{1,4}$/.test(slot)) throw fail_('That item was not recognized.', 'bad-request');
  var before = current[id] && typeof current[id] === 'object' ? current[id] : null;
  var x = before && before.x && typeof before.x === 'object' ? Object.assign({}, before.x) : {};
  var old = x[slot] && typeof x[slot] === 'object' ? x[slot] : null;
  var c = zigAmount_(entry.c, 'Count');
  var aware = entry.sc !== undefined || entry.sp !== undefined;
  if (c === null && !aware && entry.b === undefined) {
    delete x[slot];
  } else {
    var next = { c: c };
    if (splits) {
      var tempBefore = old ? { c: old.c === undefined ? null : old.c } : null;
      if (old && old.sc !== undefined) tempBefore.sc = old.sc;
      if (old && old.sp !== undefined) tempBefore.sp = old.sp;
      if (old && old.sv !== undefined) tempBefore.sv = old.sv;
      var tempNext = { c: c, e: null };
      zigSplitFields_(tempBefore, { c: c, e: null, sc: entry.sc, sp: entry.sp }, tempNext, splits, id, currentClient);
      next.c = tempNext.c;
      ['sc', 'sp', 'sv'].forEach(function (k) { if (tempNext[k] !== undefined) next[k] = tempNext[k]; });
    } else if (old) {
      ['sc', 'sp', 'sv'].forEach(function (k) { if (old[k] !== undefined) next[k] = old[k]; });
    }
    zigApplyBoxes_(old, entry, next, 'b', 'c', splits, id, currentClient);
    if (!next.b && zigBlank_(next.c) && zigBlank_(next.sc) && zigBlank_(next.sp)) delete x[slot];
    else x[slot] = next;
  }
  if (c === null && !aware && old && old.b) {
    // Clearing from a screen that shows one box keeps the per-box entries.
    x[slot] = Object.assign({}, old);
  }
  var out = before ? Object.assign({}, before) : { c: null, e: null };
  if (Object.keys(x).length) out.x = x; else delete out.x;
  if (!out.x && zigBlank_(out.c) && zigBlank_(out.e)) delete current[id];
  else current[id] = out;
}

function zigMergeCounts_(current, patch, splits, currentClient) {
  var keys = Object.keys(patch || {});
  if (keys.length > INVENTORY_MAX_ITEMS_) throw fail_('Too many items at once.', 'bad-request');
  keys.forEach(function (key) {
    var parsed = zigCountKey_(key);
    var id = parsed.id;
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) throw fail_('That item was not recognized.', 'bad-request');
    var entry = patch[key] || {};
    if (parsed.slot) { zigMergeExtraCount_(current, id, parsed.slot, entry, splits, currentClient); return; }
    var c = zigAmount_(entry.c, 'Count');
    var e = zigAmount_(entry.e, 'Count');
    var keptX = current[id] && current[id].x && typeof current[id].x === 'object' && Object.keys(current[id].x).length ? current[id].x : null;
    // Clearing the primary Storage and On Floor keeps other locations' entries.
    var keptBoxes = current[id] && (current[id].b || current[id].fb);
    if (c === null && e === null && !keptX && !keptBoxes) { delete current[id]; return; }
    var before = current[id];
    // Entries saved with the marker by an earlier build lose it.
    if (before && before.caseSplit !== undefined) { before = Object.assign({}, before); delete before.caseSplit; }
    var next = { c: c, e: e };
    if (splits) zigSplitFields_(before, entry, next, splits, id, currentClient);
    else if (before) ['sc', 'sp', 'fc', 'fp'].forEach(function (k) { if (before[k] !== undefined) next[k] = before[k]; });
    // Per-location entries are only changed by their own keys, so older screens
    // that send one Storage number never drop them.
    if (keptX) {
      // Extra locations that have count boxes keep them unless their own key changes them.
      next.x = keptX;
    }
    zigApplyBoxes_(before, entry, next, 'b', 'c', splits, id, currentClient);
    zigApplyBoxes_(before, entry, next, 'fb', 'e', splits, id, currentClient);
    current[id] = next;
  });
  return current;
}


// Older counting screens show a location-specific item as one quantity (c)
// and send e as null. Keep the On Floor count they did not show.
function zigMergeSessionCounts_(entry, current, patch, currentClient) {
  if (entry.workflow !== 'monthly' || !patch || typeof patch !== 'object') return zigMergeCounts_(current, patch);
  var splits = null;
  try { splits = zigCaseSplitRecord_(String(entry.store)).items; } catch (err) { splits = {}; }
  var keys = Object.keys(patch);
  if (keys.length > INVENTORY_MAX_ITEMS_) return zigMergeCounts_(current, patch, splits, currentClient);
  var copy = null;
  keys.forEach(function (key) {
    // 998 is the earlier code for Unit 0 (000). Both refer to the same items.
    if (key.indexOf('998|') !== 0 && key.indexOf('000|') !== 0) return;
    var incoming = patch[key] || {};
    var before = current[key.split('|')[1]];
    if (incoming.localSplit === true || !before || before.e === null || before.e === undefined) return;
    copy = copy || Object.assign({}, patch);
    copy[key] = Object.assign({}, incoming, { e: before.e });
  });
  return zigMergeCounts_(current, copy || patch, splits, currentClient);
}

function zigMergeOrders_(current, patch) {
  var keys = Object.keys(patch || {});
  if (keys.length > INVENTORY_MAX_ITEMS_ * 2) throw fail_('Too many items at once.', 'bad-request');
  keys.forEach(function (key) {
    if (!/^((s|p):)?[A-Za-z0-9_-]{1,40}$/.test(key)) throw fail_('That item was not recognized.', 'bad-request');
    var v = zigAmount_(patch[key], 'That number');
    if (v === null) delete current[key]; else current[key] = v;
  });
  return current;
}

function zigPeriod_(when) {
  return Utilities.formatDate(when, 'America/Chicago', 'yyyy-MM-dd').slice(0, 7).replace('-', ' ');
}

function saveZiggisDraft_(body, user) {
  var stamp = now_().toISOString();
  if (!body.sessionId) {
    var store = requireZigStore_(user, body.store);
    var workflow = String(body.workflow || '');
    if (!Object.prototype.hasOwnProperty.call(ZIG_WORKFLOWS_, workflow)) throw fail_('Pick what you are doing.', 'bad-request');
    var open = zigSessions_(store).filter(function (e) { return e.status === 'draft' && e.workflow === workflow; })[0];
    if (open) return { ok: true, resumed: true, session: zigPublicSession_(open) };
    if (!zigCatalog_(store)[workflow].length) throw fail_('This store has no items for that yet. An Admin can add them.', 'no-items');
    var summary = {};
    if (workflow === 'monthly') {
      var period = body.period ? String(body.period) : zigPeriod_(now_());
      if (!/^\d{4} (0[1-9]|1[0-2])$/.test(period)) throw fail_('Pick a month.', 'bad-request');
      summary.period = period;
    }
    var made = zigWrite_(null, {
      docId: Utilities.getUuid(), store: store, kind: 'session', workflow: workflow, status: 'draft', createdAt: stamp,
      updatedAt: stamp, updatedBy: String(user.email || ''), updatedByName: String(user.name || ''), revision: 1, summary: JSON.stringify(summary)
    }, { counts: {}, orders: {} });
    return { ok: true, resumed: false, session: zigPublicSession_(made) };
  }
  var entry = zigSessionById_(user, body.sessionId);
  if (entry.status === 'submitted') throw fail_('This count was already submitted.', 'already-submitted');
  if (entry.status !== 'draft') throw fail_('This count was thrown away. Start a new one.', 'session-closed');
  var data = zigData_(entry);
  var fields = { updatedAt: stamp, updatedBy: String(user.email || ''), updatedByName: String(user.name || '') };
  if (body.discard === true) {
    fields.status = 'discarded';
    zigWrite_(entry, fields, {});
    return { ok: true, discarded: true };
  }
  var before = Number(entry.revision) || 0;
  data.counts = zigMergeReceivedClient_(entry, data, body, false);
  data.orders = zigMergeOrders_(data.orders || {}, body.orders);
  fields.revision = before + 1;
  var saved = zigWrite_(entry, fields, data);
  var result = { ok: true, session: zigPublicSession_(saved) };
  if (Number(body.revision) !== before || zigRecvLedger_(data).length) {
    result.counts = data.counts;
    if (entry.workflow === 'monthly') {
      try { result.counts = zigMigrateCounts_(data.counts, zigCaseSplitRecord_(String(entry.store)).items); } catch (err) {}
    }
    result.orders = data.orders;
  }
  return result;
}

// ---- the same math as js/ziggis-inventory-math.js -------------------------

function zigN_(v) { return inventoryNumber_(v) || 0; }
function zigUp_(v) { return Math.max(0, Math.ceil(Math.round(v * 1000000) / 1000000)); }

function zigHolidayStage_(settings, when) {
  var h = settings.holiday;
  if (h.override) return h.override;
  var today = Utilities.formatDate(when, 'America/Chicago', 'yyyy-MM-dd').slice(5);
  var marks = ['rundown', 'holiday', 'regular'].map(function (id) { return { id: id, at: h[id] }; }).sort(function (a, b) { return a.at < b.at ? -1 : 1; });
  var stage = marks[marks.length - 1].id;
  marks.forEach(function (m) { if (today >= m.at) stage = m.id; });
  return stage;
}

function zigCupKey_(item) {
  if (item.cupKey) return String(item.cupKey);
  var name = String(item.name || '').toLowerCase();
  if (/\blids?\b/.test(name)) return '';
  if (/cup sleeve/.test(name)) return 'sleeve';
  var m = /\b(cold|hot)\s*cup\s*-?\s*(\d+)\s*oz/.exec(name);
  return m ? m[1] + '-' + m[2] : '';
}

function zigIsHolidayCup_(item) {
  if (item.holidayCup === true || item.holidayCup === false) return item.holidayCup;
  return /holiday/i.test(String(item.name || ''));
}

function zigDryItems_(catalog, settings, when) {
  var frozen = {};
  catalog.frozen.forEach(function (f) { if (f.productId) frozen[String(f.productId)] = true; });
  var items = catalog.dry.filter(function (item) { return /^\d+$/.test(String(item.productId || '')) && (settings.includeFrozenInDry || !frozen[String(item.productId)]); });
  var stage = zigHolidayStage_(settings, when);
  var pairs = {};
  items.forEach(function (item) {
    var key = zigCupKey_(item);
    if (!key) return;
    pairs[key] = pairs[key] || {};
    var side = zigIsHolidayCup_(item) ? 'holiday' : 'regular';
    if (!pairs[key][side]) pairs[key][side] = item;
  });
  var out = [];
  items.forEach(function (item) {
    var pair = pairs[zigCupKey_(item)];
    if (!pair || !pair.regular || !pair.holiday) { out.push(item); return; }
    if (item === pair.holiday) return;
    if (item !== pair.regular) { if (!zigIsHolidayCup_(item)) out.push(item); return; }
    if (stage === 'holiday') {
      var h = JSON.parse(JSON.stringify(pair.holiday));
      h.location = item.location;
      if (!inventoryNumber_(h.par)) h.par = item.par;
      if (!inventoryNumber_(h.dailyUsage)) h.dailyUsage = item.dailyUsage;
      out.push(h);
      return;
    }
    if (stage === 'rundown') { var r = JSON.parse(JSON.stringify(item)); r.cupStage = 'rundown'; out.push(r); return; }
    out.push(item);
  });
  return out;
}

function zigFrozenItems_(catalog, store) {
  var config = inventoryStoreConfig_(store);
  return catalog.frozen.filter(function (item) { return (!item.cafeOnly || config.cafeItems) && (!item.deliveredOnly || config.deliveredItems); });
}

function zigLine_(item, suggested, manual) {
  var typed = inventoryNumber_(manual);
  return { id: item.id, productId: item.productId || '', name: item.name, suggested: suggested, orderQty: typed === null ? suggested : zigUp_(typed) };
}

function zigCents_(v) { return Math.round(v * 100) / 100; }

function zigSnapshot_(store, workflow, catalog, settings, feed, counts, orders, period) {
  var onHand = function (id) { return zigN_((counts[id] || {}).c); };
  var snap = { workflow: workflow, counts: {}, lines: [] };
  if (workflow === 'dry') {
    snap.received = {};
    zigDryItems_(catalog, settings, now_()).forEach(function (item) {
      var cq = inventoryNumber_(item.caseQty);
      var buffer = item.cupStage === 'rundown' ? settings.holiday.rundownBufferPct : settings.bufferPct;
      var hand = onHand(item.id);
      var need = zigN_(item.par) + zigN_(item.dailyUsage) * settings.daysToSecondDelivery - hand;
      var line = zigLine_(item, cq > 0 ? zigUp_((need / cq) * (1 + buffer / 100)) : 0, orders[item.id]);
      line.onHand = hand;
      snap.counts[item.id] = hand;
      if (line.orderQty > 0 && cq > 0) snap.received[item.id] = line.orderQty * cq;
      snap.lines.push(line);
    });
  } else if (workflow === 'frozen') {
    var revel = feed.revel || {};
    var days = inventoryNumber_(orders._days) || revel.days || settings.revelDays;
    var target = inventoryNumber_(orders._weeks) || settings.targetWeeks;
    snap.revelDays = days;
    snap.targetWeeks = target;
    snap.inputs = {};
    snap.cubicFeet = 0;
    zigFrozenItems_(catalog, store).forEach(function (item) {
      var typedSold = inventoryNumber_(orders['s:' + item.id]);
      var sold = typedSold === null ? zigN_((revel.sold || {})[item.id]) : typedSold;
      var hand = onHand(item.id);
      var perCase = inventoryNumber_(item.unitsPerCase);
      var perWeek = perCase > 0 && days > 0 ? ((sold / perCase) / days) * 7 : 0;
      var suggested = perWeek > 0 ? zigUp_((target - hand / perWeek) * perWeek) : 0;
      var line = zigLine_(item, suggested, orders[item.id]);
      line.onHand = hand;
      line.unitsSold = sold;
      snap.counts[item.id] = hand;
      snap.inputs[item.id] = { unitsSold: sold, casesOnHand: hand, ordered: line.orderQty };
      snap.cubicFeet += line.orderQty * zigN_(item.cubicFeet);
      snap.lines.push(line);
    });
    snap.cubicFeet = zigCents_(snap.cubicFeet);
  } else if (workflow === 'milk' || workflow === 'pepsi') {
    var cover = workflow === 'milk' ? settings.milkDays : settings.pepsiDays;
    var milkWindow = workflow === 'milk' ? zigMilkWindow_(orders, now_()) : '';
    if (milkWindow) snap.milkWindow = milkWindow;
    catalog[workflow].forEach(function (item) {
      var cq = inventoryNumber_(item.caseQty) > 0 ? inventoryNumber_(item.caseQty) : 1;
      var hand = onHand(item.id);
      var par = milkWindow ? zigMilkPar_(item, milkWindow) : zigN_(item.par);
      var line = zigLine_(item, zigUp_((par + zigN_(item.dailyUsage) * cover - hand) / cq), orders[item.id]);
      line.onHand = hand;
      if (item.uom) line.uom = item.uom;
      snap.counts[item.id] = hand;
      snap.lines.push(line);
    });
  } else {
    var totals = { beverage: 0, food: 0, retail: 0 };
    var add = function (type, v) {
      var k = { B: 'beverage', F: 'food', R: 'retail' }[type];
      if (k) totals[k] += v;
    };
    snap.period = period;
    // Items counted in two units: cases come from the raw entries and the current per-case.
    var splits = {};
    try { splits = zigCaseSplitRecord_(store, catalog).items; } catch (err) { splits = {}; }
    var sideQty = function (item, e, side) {
      var split = zigCaseSplitFor_(splits, item.id);
      var savedSplit = !split && splits && Object.prototype.hasOwnProperty.call(splits, item.id) ? splits[item.id] : null;
      var frozenEntry = savedSplit && savedSplit.staleSheetUnit ? zigCorrectEntry_(e, savedSplit) : e;
      var v = split ? zigSideCases_(e, side, split) : (side === 'floor' ? frozenEntry.e : frozenEntry.c);
      var total = zigN_(v);
      // Storage is the sum of the primary location and every extra location,
      // each converted on its own when the item is counted in two units.
      if (side === 'storage' && e && e.x && typeof e.x === 'object') {
        Object.keys(e.x).forEach(function (slot) {
          var part = e.x[slot];
          if (!part || typeof part !== 'object') return;
          var frozenPart = savedSplit && savedSplit.staleSheetUnit ? zigCorrectEntry_(part, savedSplit) : part;
          total += zigN_(split ? zigSideCases_(part, 'storage', split) : frozenPart.c);
        });
        total = split ? zigRound4_(total) : Math.round(total * 1000000) / 1000000;
      }
      return total;
    };
    var sumQty = function (item, storage, floor) {
      return (zigCaseSplitFor_(splits, item.id) ? zigRound4_ : function (v) { return Math.round(v * 1000000) / 1000000; })(storage + floor);
    };
    snap.rows = catalog.monthly.map(function (item) {
      var e = counts[item.id] || {};
      var storage = sideQty(item, e, 'storage'), floor = sideQty(item, e, 'floor'), price = zigN_(item.price);
      var qty = sumQty(item, storage, floor);
      add(item.type, qty * price);
      return { id: item.id, location: item.location || '', type: item.type || '', category: item.category || '', name: item.name, storage: storage, floor: floor, qty: qty, uom: item.uom || '', price: price, value: zigCents_(qty * price) };
    });
    snap.local = catalog.local.map(function (item) {
      var e = counts[item.id] || {};
      var storage = sideQty(item, e, 'storage'), floor = sideQty(item, e, 'floor');
      var qty = sumQty(item, storage, floor);
      var typed = inventoryNumber_(orders['p:' + item.id]);
      var fed = (feed.prices || {})[item.id];
      var source = typed !== null ? 'manual' : fed ? 'invoice' : 'catalog';
      var price = typed !== null ? typed : fed ? zigN_(fed.price) : zigN_(item.price);
      add(item.type, qty * price);
      return { id: item.id, type: item.type || '', name: item.name, storage: storage, floor: floor, qty: qty, uom: item.uom || '', price: price, source: source, value: zigCents_(qty * price) };
    });
    Object.keys(totals).forEach(function (k) { totals[k] = zigCents_(totals[k]); });
    totals.total = zigCents_(totals.beverage + totals.food + totals.retail);
    snap.totals = totals;
  }
  return snap;
}


function zigPrimarySpot_(item, local) {
  if (local) return '000';
  var text = String(item.location || '').replace(/\.0+$/, '');
  if (!text || text === '99999') return '999';
  if (/^\d{3}$/.test(text)) return '000';
  if (/^\d{4}$/.test(text)) return '00' + text.charAt(0);
  if (/^\d{5}$/.test(text)) return '0' + text.slice(0, 2);
  return '999';
}

function zigDefaultValue_(d, split) {
  if (!d || typeof d !== 'object') return null;
  if (split && (d.sc !== undefined || d.sp !== undefined)) return { c: zigSplitQuantity_(d.sc, d.sp, split), sc: d.sc === undefined ? null : d.sc, sp: d.sp === undefined ? null : d.sp };
  if (d.c === undefined || d.c === null) return null;
  return { c: d.c };
}

// Fills blank entries from the saved default counts. Only for new screens,
// and only when the count is submitted.
function zigApplyCountDefaults_(store, catalog, counts) {
  var rec;
  try { rec = zigExtraLocationRecord_(store); } catch (err) { return counts; }
  var defaults = rec.defaults || {};
  if (!Object.keys(defaults).length) return counts;
  var splits = {};
  try { splits = zigCaseSplitRecord_(store).items; } catch (err) { splits = {}; }
  var extras = rec.items || {};
  var boxes = rec.boxes || {};
  var out = Object.assign({}, counts);
  var locals = {};
  (catalog.local || []).forEach(function (item) { locals[String(item.id)] = true; });
  (catalog.monthly || []).concat(catalog.local || []).forEach(function (item) {
    var id = String(item.id);
    var defs = defaults[id];
    if (!defs) return;
    var split = zigCaseSplitFor_(splits, id);
    var entry = out[id] && typeof out[id] === 'object' ? Object.assign({}, out[id]) : { c: null, e: null };
    var fillSide = function (holder, mapKey, sumKey, spot) {
      var spotDefs = defs[spot];
      if (!spotDefs) return holder;
      var list = boxes[id] && boxes[id][spot];
      var copy = Object.assign({}, holder);
      if (list && list.length >= 2) {
        var map = copy[mapKey] && typeof copy[mapKey] === 'object' ? Object.assign({}, copy[mapKey]) : {};
        var changed = false;
        list.forEach(function (b) {
          var cur = map[b.id];
          var filled = cur && typeof cur === 'object' && (!zigBlank_(cur.c) || !zigBlank_(cur.sc) || !zigBlank_(cur.sp));
          if (filled) return;
          var dv = zigDefaultValue_(spotDefs[b.id], split);
          if (!dv) return;
          map[b.id] = dv;
          changed = true;
        });
        if (changed) {
          copy[mapKey] = map;
          copy[sumKey] = zigBoxesSum_(zigBoxList_(map, list), split);
        }
        return copy;
      }
      if (copy[mapKey]) return copy;
      var blankSide = zigBlank_(copy[sumKey]) && zigBlank_(copy[sumKey === 'e' ? 'fc' : 'sc']) && zigBlank_(copy[sumKey === 'e' ? 'fp' : 'sp']);
      if (!blankSide) return copy;
      var dv = zigDefaultValue_(spotDefs[''], split);
      if (!dv) return copy;
      copy[sumKey] = dv.c;
      if (dv.sc !== undefined) copy[sumKey === 'e' ? 'fc' : 'sc'] = dv.sc;
      if (dv.sp !== undefined) copy[sumKey === 'e' ? 'fp' : 'sp'] = dv.sp;
      return copy;
    };
    entry = fillSide(entry, 'b', 'c', zigPrimarySpot_(item, !!locals[id]));
    entry = fillSide(entry, 'fb', 'e', 'FLOOR');
    (extras[id] || []).forEach(function (x) {
      var spot = String(Number(x.unit)).padStart(3, '0') + '~' + x.slot;
      if (!defs[spot]) return;
      var xmap = entry.x && typeof entry.x === 'object' ? Object.assign({}, entry.x) : {};
      var part = xmap[x.slot] && typeof xmap[x.slot] === 'object' ? xmap[x.slot] : { c: null };
      xmap[x.slot] = fillSide(part, 'b', 'c', spot);
      entry.x = xmap;
    });
    out[id] = entry;
  });
  return out;
}

function submitZiggisSession_(body, user) {
  var entry = zigSessionById_(user, body.sessionId);
  if (entry.status === 'submitted') return { ok: true, alreadySubmitted: true, session: zigPublicSession_(entry), snapshot: zigData_(entry).snapshot };
  if (entry.status !== 'draft') throw fail_('This count was thrown away. Start a new one.', 'session-closed');
  var store = String(entry.store);
  var workflow = String(entry.workflow);
  var data = zigData_(entry);
  var counts = zigMergeReceivedClient_(entry, data, body, true);
  var orders = zigMergeOrders_(data.orders || {}, body.orders);
  if (workflow === 'monthly' && body.countDefaults === 1) counts = zigApplyCountDefaults_(store, zigCatalog_(store), counts);
  var summary = entry.summaryObj || {};
  var snap = zigSnapshot_(store, workflow, zigCatalog_(store), zigSettings_(store), zigGet_(store, 'feed') || {}, counts, orders, summary.period);
  var stamp = now_().toISOString();
  summary.submittedAt = stamp;
  summary.submittedByName = String(user.name || '');
  summary.cases = snap.lines.reduce(function (sum, line) { return sum + line.orderQty; }, 0);
  if (snap.totals) summary.totals = snap.totals;
  snap.lines = snap.lines.filter(function (line) { return line.orderQty > 0; });
  var saved = zigWrite_(entry, {
    status: 'submitted', updatedAt: stamp, updatedBy: String(user.email || ''), updatedByName: String(user.name || ''),
    revision: (Number(entry.revision) || 0) + 1, summary: JSON.stringify(summary)
  }, zigRecvLedger_(data).length ? { counts: counts, orders: orders, snapshot: snap, receivedReceipts: data.receivedReceipts } : { counts: counts, orders: orders, snapshot: snap });
  var tabNote = workflow === 'monthly' ? zigWriteMonthlyTab_(store, snap) : '';
  return { ok: true, session: zigPublicSession_(saved), snapshot: snap, tabNote: tabNote };
}

function zigWriteMonthlyTab_(store, snap) {
  var id = tuesdayProp_('ZIGGIS_SOURCE_SHEET_' + store);
  if (!id || tuesdayProp_('ZIGGIS_WRITE_MONTHLY_TAB') !== 'yes') return '';
  try {
    var book = SpreadsheetApp.openById(id);
    if (book.getSheetByName(snap.period)) return 'The store sheet already has a ' + snap.period + ' tab, so it was left alone.';
    var rows = [
      ['MONTHLY INVENTORY FORM', '', '', '', '', '', '', '', 'This Month'],
      ['Beverage Total', '', '', '', '', '', '', '', snap.totals.beverage],
      ['Food and Snacks Total', '', '', '', '', '', '', '', snap.totals.food],
      ['Retail Total', '', '', '', '', '', '', '', snap.totals.retail],
      ['GRAND TOTAL', '', '', '', '', '', '', '', snap.totals.total],
      ['Location #', 'Product Type', 'Category', 'Display Name', 'Storage', 'On Floor', 'Quantity', 'UOM', 'Cost', 'Total']
    ];
    snap.rows.forEach(function (r) { rows.push([r.location, r.type, r.category, r.name, r.storage, r.floor, r.qty, r.uom, r.price, r.value]); });
    snap.local.forEach(function (r) { rows.push(['', r.type, 'Location Specific', r.name, r.storage !== undefined ? r.storage : r.qty, r.storage !== undefined ? r.floor : 0, r.qty, r.uom, r.price, r.value]); });
    rows = rows.map(function (r) { while (r.length < 10) r.push(''); return r; });
    var sheet = book.insertSheet(snap.period);
    sheet.getRange(1, 1, rows.length, 10).setValues(rows);
    return 'Added the ' + snap.period + ' tab to the store sheet.';
  } catch (err) {
    return 'Saved in the app, but the store sheet tab could not be added.';
  }
}

// ---- vendor portals -------------------------------------------------------

// Each send is one row in ZiggisOrderJobs: queued -> processing -> confirmed
// or failed. A worker claims the row, places the order on the vendor site,
// and reports back while the page waits.

var ZIG_JOB_SHEET_ = 'ZiggisOrderJobs';
var ZIG_JOB_CHUNKS_ = ['d1', 'd2', 'd3', 'd4'];
var ZIG_JOB_HEADERS_ = ['jobId', 'sessionId', 'store', 'workflow', 'vendor', 'status', 'createdAt', 'claimedAt', 'completedAt',
  'requestedByName', 'workerId', 'claimToken', 'confirmation', 'error', 'receipt'].concat(ZIG_JOB_CHUNKS_);
var ZIG_JOB_QUEUE_MINUTES_ = 10;
var ZIG_JOB_WORK_MINUTES_ = 30;
var ZIG_WEBHOOKS_ = [];

var ZIG_PORTALS_ = {
  goldseal: { name: 'Gold Seal', format: 'csv' },
  prairie: { name: 'Prairie Farms', format: 'lines' },
  pepsi: { name: 'Pepsi', format: 'lines' }
};

function zigJobSheet_() {
  if (!SCHEMA_READONLY_ && !activeSpreadsheet_().getSheetByName(ZIG_JOB_SHEET_)) ensureCertSheet_(ZIG_JOB_SHEET_, ZIG_JOB_HEADERS_);
  return getSheet_(ZIG_JOB_SHEET_);
}

function zigJobs_() {
  var matrix = readSheetMatrix_(zigJobSheet_(), ZIG_JOB_CHUNKS_);
  var head = trimHeaders_(matrix[0] || []);
  var out = [];
  for (var r = 1; r < matrix.length; r++) {
    var row = {};
    for (var c = 0; c < head.length; c++) row[head[c]] = matrix[r][c] === undefined || matrix[r][c] === null ? '' : String(matrix[r][c]);
    if (!row.jobId) continue;
    row.rowNumber = r + 1;
    out.push(row);
  }
  return out;
}

function zigJobById_(id) {
  var all = zigJobs_();
  for (var i = all.length - 1; i >= 0; i--) if (all[i].jobId === String(id || '')) return all[i];
  return null;
}

function zigJobForSession_(sessionId) {
  var all = zigJobs_();
  for (var i = all.length - 1; i >= 0; i--) if (all[i].sessionId === String(sessionId)) return all[i];
  return null;
}

function zigJobOrder_(job) {
  var sheet = zigJobSheet_();
  var values = sheet.getRange(job.rowNumber, ZIG_JOB_HEADERS_.length - ZIG_JOB_CHUNKS_.length + 1, 1, ZIG_JOB_CHUNKS_.length).getValues()[0];
  return inventoryJson_(values.map(function (v) { return String(v || ''); }).join(''));
}

function zigJobWrite_(job, fields, order) {
  var sheet = zigJobSheet_();
  var row = {};
  ZIG_JOB_HEADERS_.forEach(function (name) { row[name] = job && job[name] !== undefined ? job[name] : ''; });
  Object.keys(fields).forEach(function (name) { row[name] = fields[name]; });
  var width = ZIG_JOB_HEADERS_.length - ZIG_JOB_CHUNKS_.length;
  if (order) {
    var json = JSON.stringify(order);
    if (json.length > INVENTORY_CELL_CHARS_ * ZIG_JOB_CHUNKS_.length) throw fail_('That order is too large to send.', 'too-large');
    ZIG_JOB_CHUNKS_.forEach(function (name, i) { row[name] = json.slice(i * INVENTORY_CELL_CHARS_, (i + 1) * INVENTORY_CELL_CHARS_); });
    width = ZIG_JOB_HEADERS_.length;
  }
  var at = job ? job.rowNumber : sheet.getLastRow() + 1;
  if (!job && sheet.getMaxRows && sheet.getMaxRows() < at) sheet.insertRowsAfter(sheet.getMaxRows(), 50);
  var range = sheet.getRange(at, 1, 1, width);
  range.setNumberFormat('@');
  range.setValues([ZIG_JOB_HEADERS_.slice(0, width).map(function (name) { return row[name] === null || row[name] === undefined ? '' : String(row[name]); })]);
  forgetSheet_(ZIG_JOB_SHEET_);
  return zigJobById_(row.jobId);
}

// A job nobody picked up, or one a worker dropped, counts as failed. Reads
// report it that way and the next write stores it.
function zigJobStale_(job) {
  var t = now_().getTime();
  if (job.status === 'queued' && t - Date.parse(job.createdAt) > ZIG_JOB_QUEUE_MINUTES_ * 60000) {
    return 'The ordering service did not pick this order up. Nothing was sent.';
  }
  if (job.status === 'processing' && t - Date.parse(job.claimedAt) > ZIG_JOB_WORK_MINUTES_ * 60000) {
    return 'No confirmation came back from the vendor site. Check the vendor site before sending this order again.';
  }
  return '';
}

function zigJobExpire_(job) {
  var why = job && zigJobStale_(job);
  if (!why) return job;
  var done = zigJobWrite_(job, { status: 'failed', completedAt: now_().toISOString(), error: why });
  zigJobMirror_(done);
  return done;
}

function zigPublicJob_(job) {
  if (!job) return null;
  var stale = zigJobStale_(job);
  var status = stale ? 'failed' : job.status;
  var portal = ZIG_PORTALS_[job.vendor] || { name: job.vendor };
  var message = status === 'failed' ? (stale || job.error || 'The order was not confirmed.')
    : status === 'queued' ? 'Waiting for the ' + portal.name + ' connection…'
    : status === 'processing' ? 'Sending to ' + portal.name + '… please wait for confirmation.'
    : 'Confirmed by ' + portal.name + '.';
  return {
    id: job.jobId, sessionId: job.sessionId, store: job.store, workflow: job.workflow, vendor: job.vendor, status: status,
    createdAt: job.createdAt, claimedAt: job.claimedAt, completedAt: job.completedAt, requestedByName: job.requestedByName,
    confirmation: job.confirmation, error: status === 'failed' ? message : '', message: message,
    receipt: status === 'confirmed' ? inventoryJson_(job.receipt) : null
  };
}

function zigJobReply_(job) {
  var pub = zigPublicJob_(job);
  return { ok: true, status: pub.status, vendor: pub.vendor, confirmation: pub.confirmation, message: pub.message, job: pub };
}

function zigJobMirror_(job) {
  var entry = zigFind_(job.sessionId);
  if (!entry) return;
  var summary = entry.summaryObj || {};
  summary.portal = job.status;
  summary.portalRef = job.jobId;
  summary.confirmation = job.confirmation || '';
  zigWrite_(entry, { summary: JSON.stringify(summary) }, zigData_(entry));
}

// Same CSV as goldSealCsv in js/ziggis-inventory-math.js.
function zigGoldSealCsv_(lines) {
  var order = [];
  var totals = {};
  lines.forEach(function (line) {
    var id = String(line.productId || '');
    if (!(line.orderQty > 0) || !/^\d+$/.test(id)) return;
    if (!totals[id]) { totals[id] = 0; order.push(id); }
    totals[id] += line.orderQty;
  });
  return ['Product ID,NumUnits'].concat(order.map(function (id) { return id + ',' + totals[id]; })).join('\r\n') + '\r\n';
}

function zigPortalAdapter_(vendor) {
  var portal = ZIG_PORTALS_[vendor];
  if (!portal) return null;
  return {
    vendor: vendor, name: portal.name,
    build: function (entry, lines) {
      var order = {
        store: String(entry.store), workflow: String(entry.workflow), vendor: vendor,
        lines: lines.map(function (l) { return { id: l.id, productId: l.productId || '', name: l.name, uom: l.uom || '', qty: l.orderQty }; }),
        total: lines.reduce(function (sum, l) { return sum + l.orderQty; }, 0)
      };
      if (portal.format === 'csv') {
        var missing = lines.filter(function (l) { return !/^\d+$/.test(String(l.productId || '')); }).map(function (l) { return l.name; });
        if (missing.length) throw fail_('No Gold Seal product ID for ' + missing.slice(0, 5).join(', ') + (missing.length > 5 ? ' and more' : '') + '. Nothing was sent.', 'missing-product-id');
        order.csv = zigGoldSealCsv_(lines);
        order.csvName = entry.store + '-Gold-Seal-' + (entry.workflow === 'frozen' ? 'Frozen' : 'Dry') + '-' + Utilities.formatDate(now_(), 'America/Chicago', 'yyyy-MM-dd') + '.csv';
      }
      return order;
    },
    send: function (entry, lines, user) {
      var order = this.build(entry, lines);
      var job = zigJobWrite_(null, {
        jobId: Utilities.getUuid(), sessionId: String(entry.docId), store: String(entry.store), workflow: String(entry.workflow),
        vendor: vendor, status: 'queued', createdAt: now_().toISOString(), requestedByName: String(user.name || '')
      }, order);
      zigJobMirror_(job);
      ZIG_WEBHOOKS_.push({ event: 'ziggis.order.queued', jobId: job.jobId, store: job.store, workflow: job.workflow, vendor: vendor, sentAt: job.createdAt });
      return job;
    }
  };
}

// Runs after the script lock is released. The worker claims the job itself,
// so the webhook only says that one is waiting.
function zigFlushWebhooks_() {
  var pending = ZIG_WEBHOOKS_;
  ZIG_WEBHOOKS_ = [];
  if (!pending.length) return;
  var url = tuesdayProp_('ZIGGIS_PORTAL_WEBHOOK_URL');
  if (!/^https:\/\//i.test(url)) return;
  var secret = tuesdayProp_('ZIGGIS_PORTAL_WEBHOOK_SECRET');
  pending.forEach(function (event) {
    var payload = JSON.stringify(event);
    var headers = { 'X-B6-Event': event.event };
    if (secret) {
      var stamp = String(Math.floor(now_().getTime() / 1000));
      var hex = Utilities.computeHmacSha256Signature(stamp + '.' + payload, secret).map(function (b) {
        var h = (b < 0 ? b + 256 : b).toString(16);
        return h.length === 1 ? '0' + h : h;
      }).join('');
      headers['X-Hub-Signature-256'] = 't=' + stamp + ',v1=' + hex;
      headers.Authorization = 'Bearer ' + secret;
    }
    try {
      UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: payload, headers: headers, muteHttpExceptions: true });
    } catch (err) {
      try { console.error('Ziggi\'s order webhook failed: ' + err.message); } catch (e) {}
    }
  });
}

function submitZiggisPortal_(body, user) {
  var entry = zigSessionById_(user, body.sessionId);
  if (entry.status !== 'submitted') throw fail_('Save the order first.', 'bad-request');
  var vendor = ZIG_WORKFLOWS_[entry.workflow];
  var adapter = vendor ? zigPortalAdapter_(vendor) : null;
  if (!adapter) throw fail_('This count is not an order.', 'bad-request');
  var last = zigJobExpire_(zigJobForSession_(entry.docId));
  if (last && last.status !== 'failed') return zigJobReply_(last);
  var summary = entry.summaryObj || {};
  if (!last && summary.portal === 'confirmed') return { ok: true, status: 'confirmed', vendor: vendor, confirmation: summary.confirmation || '' };
  var data = zigData_(entry);
  var lines = ((data.snapshot && data.snapshot.lines) || []).filter(function (l) { return l.orderQty > 0; });
  if (!lines.length) throw fail_('There is nothing to order.', 'bad-request');
  return zigJobReply_(adapter.send(entry, lines, user));
}

function getZiggisOrderJob_(body, user) {
  var job = null;
  if (body.jobId) {
    job = zigJobById_(body.jobId);
    if (!job) throw fail_('That order send was not found.', 'not-found');
    requireZigStore_(user, job.store);
  } else {
    var entry = zigSessionById_(user, body.sessionId);
    job = zigJobForSession_(entry.docId);
    if (!job) return { ok: true, status: 'none', job: null };
  }
  return zigJobReply_(job);
}

function claimZiggisOrderJob_(body, user) {
  var vendor = String(body.vendor || '');
  if (vendor && !ZIG_PORTALS_[vendor]) throw fail_('That vendor is not known.', 'bad-request');
  var jobs = zigJobs_().map(function (job) { return zigJobStale_(job) ? zigJobExpire_(job) : job; });
  var job = null;
  if (body.jobId) {
    job = jobs.filter(function (j) { return j.jobId === String(body.jobId); })[0] || null;
    if (!job) throw fail_('That order send was not found.', 'not-found');
    if (job.status !== 'queued') throw fail_('That order is already ' + job.status + '.', 'not-queued');
  } else {
    job = jobs.filter(function (j) { return j.status === 'queued' && (!vendor || j.vendor === vendor); })[0] || null;
    if (!job) return { ok: true, job: null };
  }
  var token = Utilities.getUuid();
  var claimed = zigJobWrite_(job, {
    status: 'processing', claimedAt: now_().toISOString(), claimToken: token,
    workerId: zigText_(body.workerId, 60) || String(user.name || 'worker')
  });
  zigJobMirror_(claimed);
  return { ok: true, job: zigPublicJob_(claimed), claimToken: token, order: zigJobOrder_(claimed) };
}

function completeZiggisOrderJob_(body, user) {
  var job = zigJobById_(body.jobId);
  if (!job) throw fail_('That order send was not found.', 'not-found');
  var status = String(body.status || '');
  if (status !== 'confirmed' && status !== 'failed') throw fail_('Status should be confirmed or failed.', 'bad-request');
  if (!job.claimToken || !constantTimeEqual_(String(body.claimToken || ''), job.claimToken)) throw fail_('That claim does not match this order.', 'bad-claim');
  if (job.status === status && job.completedAt) return zigJobReply_(job);
  // A late confirmation still counts when nothing was sent again since.
  var late = job.status === 'failed' && status === 'confirmed' && job.error.indexOf('No confirmation came back') === 0 && zigJobForSession_(job.sessionId).jobId === job.jobId;
  if (job.status !== 'processing' && !late) throw fail_('That order is already ' + job.status + '.', 'not-processing');
  var confirmation = zigText_(body.confirmation, 120);
  var error = zigText_(body.error, 500);
  if (status === 'confirmed' && !confirmation) throw fail_('A confirmation number or note is needed.', 'bad-request');
  if (status === 'failed' && !error) error = 'The vendor site did not accept the order.';
  var receipt = {};
  var given = body.receipt && typeof body.receipt === 'object' ? body.receipt : {};
  ['deliveryDate', 'total', 'items', 'note', 'cartId'].forEach(function (k) {
    var v = zigText_(given[k], 200);
    if (v) receipt[k] = v;
  });
  var done = zigJobWrite_(job, {
    status: status, completedAt: now_().toISOString(),
    confirmation: status === 'confirmed' ? confirmation : '', error: status === 'failed' ? error : '',
    receipt: JSON.stringify(receipt)
  });
  zigJobMirror_(done);
  return zigJobReply_(done);
}

// The box worker signs in with ZIGGIS_WORKER_KEY instead of a person's login.
function zigWorker_(body) {
  var expected = tuesdayProp_('ZIGGIS_WORKER_KEY');
  if (!expected) throw fail_('The Ziggi\'s worker key is not set up.', 'not-configured');
  if (!constantTimeEqual_(String(body.workerKey || ''), expected)) throw fail_('Invalid worker key.', 'unauthorized');
  return { email: 'ziggis-worker', name: 'Ziggi\'s worker', zigWorker: true };
}

function zigWorkerDispatch_(action, body) {
  var worker = zigWorker_(body);
  if (action === 'claimZiggisOrderJob') return claimZiggisOrderJob_(body, worker);
  if (action === 'completeZiggisOrderJob') return completeZiggisOrderJob_(body, worker);
  if (action === 'saveZiggisFeed') return saveZiggisFeed_(body, worker);
  if (action === 'getZiggisWorkerCatalog') return getZiggisWorkerCatalog_(body, worker);
  if (action === 'addZiggisReceived') return addZiggisReceived_(body, worker);
  if (action === 'getZiggisOpenSession') return getZiggisOpenSession_(body, worker);
  return null;
}

function getZiggisWorkerCatalog_(body, user) {
  var store = requireZigStore_(user, body.store);
  var catalog = zigCatalog_(store);
  var out = { ok: true, store: store, catalog: { frozen: catalog.frozen, milk: catalog.milk, pepsi: catalog.pepsi, local: catalog.local },
    settings: zigSettings_(store), feed: zigGet_(store, 'feed') || {} };
  if (body.includeMonthly === true) {
    out.catalog.monthly = catalog.monthly;
    out.catalog.dry = catalog.dry;
    out.caseSplits = zigCaseSplitRecord_(store, catalog).items;
  }
  return out;
}

// ---- received deliveries ---------------------------------------------------
// The delivered amount is added to the draft so every screen shows one total.
// The receipt ledger stays on the session: a screen that saves a count from
// before the delivery gets the delivery added back by the server.

function zigRecvCopy_(v) { return v === undefined ? v : JSON.parse(JSON.stringify(v)); }
function zigRecvOwn_(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
function zigRecvRound_(v) { return Math.round(v * 1000000) / 1000000; }

function zigRecvPeriod_(value) {
  var p = String(value === undefined || value === null ? '' : value).trim().replace(/^(\d{4})-(\d{2})$/, '$1 $2');
  if (!/^\d{4} (0[1-9]|1[0-2])$/.test(p)) throw fail_('Pick a month, like 2026 12 or 2026-12.', 'bad-request');
  return p;
}

function zigRecvOpen_(store, period) {
  var monthly = zigSessions_(store).filter(function (e) {
    return e.workflow === 'monthly' && String((e.summaryObj || {}).period || '') === period;
  });
  var open = monthly.filter(function (e) { return e.status === 'draft'; });
  if (!open.length) {
    var submitted = monthly.some(function (e) { return e.status === 'submitted'; });
    throw fail_(submitted
      ? 'The ' + store + ' Monthly Inventory for ' + period + ' was already submitted. There is no open draft, and submitted counts are never changed.'
      : 'There is no open ' + store + ' Monthly Inventory draft for ' + period + '.', submitted ? 'already-submitted' : 'no-open-session');
  }
  if (open.length > 1) throw fail_('There are ' + open.length + ' open ' + store + ' Monthly Inventory drafts for ' + period + '. Keep only one before adding a delivery.', 'multiple-open-sessions');
  return open[0];
}

function zigRecvLedger_(data) {
  return data && Array.isArray(data.receivedReceipts) ? data.receivedReceipts : [];
}

function zigRecvContext_(entry) {
  var store = String(entry.store);
  var catalog = zigCatalog_(store);
  var locals = {};
  (catalog.local || []).forEach(function (item) { locals[String(item.id)] = true; });
  return { store: store, catalog: catalog, locals: locals, splits: zigCaseSplitRecord_(store, catalog).items, extra: zigExtraLocationRecord_(store) };
}

function zigRecvItem_(ctx, id) {
  var item = zigSplitItem_(ctx.catalog, id);
  var split = zigCaseSplitFor_(ctx.splits, id);
  var setting = zigRecvOwn_(ctx.splits, id) ? ctx.splits[id] : null;
  var spot = item ? zigPrimarySpot_(item, !!ctx.locals[id]) : '999';
  var defs = ctx.extra.boxes[id] && ctx.extra.boxes[id][spot];
  var defaults = ctx.extra.defaults[id] && ctx.extra.defaults[id][spot];
  return { item: item, split: split, setting: setting, spot: spot, defs: defs && defs.length >= 2 ? defs : null, defaults: defaults || {} };
}

function zigRecvUnitLabel_(info) {
  var item = info.item, split = info.split;
  if (split && split.sheetUnitChosen && split.sheetUnit !== zigDefaultSheetUnit_(item)) {
    return split.sheetUnit === 'smaller' ? split.label : (split.caseLabel || 'Case');
  }
  return String(item && item.uom || '');
}

// Converts a recorded delivery into the unit this item's count uses now.
function zigRecvConvert_(line, info) {
  var before = line.basis;
  if (!before) return line.qty;
  var split = info.split;
  var fromUnit = before.split ? before.sheetUnit : zigDefaultSheetUnit_({ uom: before.uom });
  var toUnit = split ? split.sheetUnit : zigDefaultSheetUnit_(info.item);
  if (fromUnit === toUnit) return line.qty;
  var per = Number(before.perCase) || (split ? split.perCase : 0) || (info.setting ? Number(info.setting.perCase) || 0 : 0);
  if (!per) throw fail_('The unit for ' + info.item.name + ' changed after a delivery was added. Reopen the count and check this item.', 'unit-changed');
  return zigRecvRound_(fromUnit === 'larger' ? line.qty * per : line.qty / per);
}

function zigRecvBlank_(h) {
  return !h || (zigBlank_(h.c) && zigBlank_(h.sc) && zigBlank_(h.sp));
}

function zigRecvPrimaryQty_(entry, split) {
  if (!entry || typeof entry !== 'object') return null;
  if (entry.b && typeof entry.b === 'object') return zigBoxesSum_(entry.b, split);
  if (split) return zigSideCases_(entry, 'storage', split);
  return zigBlank_(entry.c) ? null : inventoryNumber_(entry.c);
}

// Adds qty to one value holder (the item itself or one count box).
function zigRecvAddHolder_(holder, qty, info) {
  var h = Object.assign({}, holder || { c: null });
  var split = info.split, setting = info.setting;
  if (setting) h = Object.assign({}, zigCorrectEntry_(h, setting));
  if (split) {
    var raw = zigRawSide_(h, 'storage');
    var sc, sp;
    if (raw) {
      sc = raw.cases; sp = raw.parts;
    } else if (!zigBlank_(h.c)) {
      sc = split.sheetUnit === 'larger' ? inventoryNumber_(h.c) : null;
      sp = split.sheetUnit === 'smaller' ? inventoryNumber_(h.c) : null;
    } else {
      sc = null; sp = null;
    }
    if (split.sheetUnit === 'smaller') sp = zigRecvRound_(zigN_(sp) + qty);
    else sc = zigRecvRound_(zigN_(sc) + qty);
    h.sc = sc;
    h.sp = sp;
    if (setting && setting.legacy) h.sv = 2;
    h.c = zigSplitQuantity_(sc, sp, split);
  } else {
    var oldRaw = setting && setting.perCase > 0 ? zigRawSide_(h, 'storage') : null;
    h.c = zigRecvRound_(zigN_(h.c) + qty);
    if (oldRaw) {
      // Keep frozen two-unit entries in step, in case two-unit counting is turned back on.
      if (setting.sheetUnit === 'smaller') h.sp = zigRecvRound_(zigN_(oldRaw.parts) + qty);
      else h.sc = zigRecvRound_(zigN_(oldRaw.cases) + qty);
      if (setting.legacy && setting.sheetUnit === 'smaller') h.sv = 2;
    }
  }
  zigAmount_(h.c, 'Count');
  if (!zigBlank_(h.sc)) zigAmount_(h.sc, 'Count');
  if (!zigBlank_(h.sp)) zigAmount_(h.sp, 'Count');
  return h;
}

function zigRecvAdd_(counts, id, qty, info) {
  var entry = Object.assign({ c: null, e: null }, zigRecvCopy_(counts[id]) || {});
  if (info.setting) entry = Object.assign({}, zigCorrectEntry_(entry, info.setting));
  var hasBoxes = !!(info.defs || (entry.b && typeof entry.b === 'object'));
  var first = '';
  if (hasBoxes) {
    var map;
    if (entry.b && typeof entry.b === 'object') map = Object.assign({}, entry.b);
    else {
      // The first time this location uses count boxes, its existing count moves into the first box.
      map = {};
    }
    if (info.defs) first = info.defs[0].id;
    else first = Object.keys(map).sort(function (a, b) { return Number(a.slice(1)) - Number(b.slice(1)); })[0] || 'b1';
    var initial = !(entry.b && typeof entry.b === 'object');
    if (initial && !zigRecvBlank_(entry)) {
      map[first] = { c: entry.c === undefined ? null : entry.c };
      ['sc', 'sp', 'sv'].forEach(function (k) { if (entry[k] !== undefined) map[first][k] = entry[k]; });
    }
    var box = map[first];
    if (zigRecvBlank_(box)) {
      var bd = zigDefaultValue_(info.defaults[first], info.split);
      if (bd) box = bd;
    }
    map[first] = zigRecvAddHolder_(box || { c: null }, qty, info);
    entry.b = map;
    entry.c = zigBoxesSum_(info.defs ? zigBoxList_(map, info.defs) : map, info.split);
    // The submitted snapshot reads the primary total from these fields too.
    if (info.split) {
      var scSum = null, spSum = null;
      (info.defs ? zigBoxList_(map, info.defs) : Object.keys(map).map(function (k) { return map[k]; })).forEach(function (b) {
        if (!b) return;
        var corrected = info.setting ? zigCorrectEntry_(b, info.setting) : b;
        var rawBox = zigRawSide_(corrected, 'storage');
        var a = null, z = null;
        if (rawBox) { a = rawBox.cases; z = rawBox.parts; }
        else if (!zigBlank_(corrected.c)) {
          if (info.split.sheetUnit === 'smaller') z = inventoryNumber_(corrected.c);
          else a = inventoryNumber_(corrected.c);
        }
        if (!zigBlank_(a)) scSum = zigRecvRound_(zigN_(scSum) + Number(a));
        if (!zigBlank_(z)) spSum = zigRecvRound_(zigN_(spSum) + Number(z));
      });
      entry.sc = scSum;
      entry.sp = spSum;
      if (info.setting && info.setting.legacy) entry.sv = 2;
    } else if (entry.sc !== undefined || entry.sp !== undefined) {
      zigSetSingleSide_(entry, ZIG_SPLIT_SIDES_[0], entry.c, !!(info.setting && info.setting.sheetUnit === 'smaller'), !!(info.setting && info.setting.legacy));
    }
  } else {
    if (zigRecvBlank_(entry)) {
      var d = zigDefaultValue_(info.defaults[''], info.split);
      if (d) {
        entry.c = d.c;
        if (d.sc !== undefined) entry.sc = d.sc;
        if (d.sp !== undefined) entry.sp = d.sp;
      }
    }
    entry = zigRecvAddHolder_(entry, qty, info);
  }
  counts[id] = entry;
  return { entry: entry, box: first };
}

function zigRecvSummary_(entry, info) {
  entry = entry || {};
  var split = info.split;
  var primary = zigRecvPrimaryQty_(entry, split);
  var first = entry, boxId = '', usedDefault = false;
  if (info.defs || (entry.b && typeof entry.b === 'object')) {
    boxId = info.defs ? info.defs[0].id : (Object.keys(entry.b || {}).sort(function (a, b) { return Number(a.slice(1)) - Number(b.slice(1)); })[0] || 'b1');
    first = entry.b && typeof entry.b === 'object' ? (entry.b[boxId] || {}) : entry;
    if (zigRecvBlank_(first)) {
      var bd = zigDefaultValue_(info.defaults[boxId], split);
      if (bd) { first = bd; usedDefault = true; }
    }
  } else if (zigRecvBlank_(entry)) {
    var plainDefault = zigDefaultValue_(info.defaults[''], split);
    if (plainDefault) { first = plainDefault; usedDefault = true; }
  }
  var firstQty = split ? zigSideCases_(first, 'storage', split) : (zigBlank_(first.c) ? null : inventoryNumber_(first.c));
  if (primary === null && first !== entry) primary = firstQty;
  var extra = 0;
  if (entry.x && typeof entry.x === 'object') Object.keys(entry.x).forEach(function (slot) {
    var part = entry.x[slot] || {};
    extra += zigN_(part.b && typeof part.b === 'object' ? zigBoxesSum_(part.b, split) : (split ? zigSideCases_(part, 'storage', split) : part.c));
  });
  var floor = zigN_(entry.fb && typeof entry.fb === 'object' ? zigBoxesSum_(entry.fb, split) : (split ? zigSideCases_(entry, 'floor', split) : entry.e));
  var out = {
    storage: primary, firstBox: zigRecvRound_(zigN_(firstQty)),
    extraLocations: zigRecvRound_(extra), floor: zigRecvRound_(floor),
    total: zigRecvRound_(zigN_(primary) + extra + floor)
  };
  if (usedDefault) out.usesDefault = true;
  if (boxId) out.box = boxId;
  if (split) out.raw = { sc: zigBlank_(first.sc) ? null : first.sc, sp: zigBlank_(first.sp) ? null : first.sp };
  return out;
}

function addZiggisReceived_(body, user) {
  var store = requireZigStore_(user, body.store);
  var period = zigRecvPeriod_(body.period);
  var receiptId = typeof body.receiptId === 'string' ? body.receiptId.trim() : '';
  if (!/^[A-Za-z0-9_.:-]{1,100}$/.test(receiptId)) throw fail_('A delivery needs a receipt id (letters, numbers, and . _ : -).', 'bad-request');
  if (body.dryRun !== undefined && typeof body.dryRun !== 'boolean') throw fail_('dryRun must be true or false.', 'bad-request');
  var dryRun = body.dryRun === true;
  if (!Array.isArray(body.lines) || !body.lines.length) throw fail_('Add at least one delivered item.', 'bad-request');
  if (body.lines.length > INVENTORY_MAX_ITEMS_) throw fail_('Too many items at once.', 'bad-request');
  var seen = {};
  var lines = body.lines.map(function (line) {
    if (!line || typeof line !== 'object') throw fail_('A delivered item was not recognized.', 'bad-request');
    var id = typeof line.itemId === 'string' ? line.itemId : '';
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) throw fail_('A delivered item was not recognized.', 'bad-request');
    if (seen[id]) throw fail_('Item ' + id + ' is on this delivery more than once.', 'bad-request');
    seen[id] = true;
    if (typeof line.qty !== 'number' || !isFinite(line.qty) || line.qty < 0 || line.qty > 1000000) throw fail_('Enter a delivered quantity of 0 or more for ' + id + '.', 'bad-request');
    if (line.unit !== 'sheet') throw fail_('Delivered quantities must be converted to the sheet unit.', 'bad-request');
    return { itemId: id, qty: line.qty, unit: 'sheet', uom: line.uom };
  });
  var signature = JSON.stringify(lines.map(function (l) { return [l.itemId, l.qty]; }).sort(function (a, b) { return a[0] < b[0] ? -1 : (a[0] > b[0] ? 1 : 0); }));

  // A retry stays harmless even if the draft has since been submitted.
  var sessions = zigSessions_(store);
  for (var i = 0; i < sessions.length; i++) {
    var s = sessions[i];
    if (s.workflow !== 'monthly' || s.status === 'discarded') continue;
    var known = (s.summaryObj || {}).receivedIds;
    if (Array.isArray(known) && known.indexOf(receiptId) === -1) continue;
    if (!Array.isArray(known) || !known.length) continue;
    var prior = zigRecvLedger_(zigData_(s)).filter(function (r) { return r.receiptId === receiptId; })[0];
    if (!prior) continue;
    if (s.status !== 'draft' && s.status !== 'submitted') continue;
    var priorPeriod = String((s.summaryObj || {}).period || '');
    if (priorPeriod !== period || prior.signature !== signature) {
      throw fail_('Delivery ' + receiptId + ' was already applied with different items, quantities, or month. Nothing was changed.', 'receipt-conflict');
    }
    return { ok: true, alreadyApplied: true, dryRun: dryRun, store: store, period: period, receiptId: receiptId,
      session: zigPublicSession_(s), status: String(s.status), appliedAt: prior.appliedAt, lines: [] };
  }

  var entry = zigRecvOpen_(store, period);
  if (body.sessionId && String(body.sessionId) !== String(entry.docId)) throw fail_('The open draft changed. Run the preview again.', 'session-changed');
  var ctx = zigRecvContext_(entry);
  var data = zigData_(entry) || {};
  var counts = data.counts || {};
  var recorded = [];
  var result = lines.map(function (line) {
    var info = zigRecvItem_(ctx, line.itemId);
    if (!info.item) throw fail_('Item ' + line.itemId + ' is not on the Monthly Inventory list. Nothing was changed.', 'bad-request');
    var label = zigRecvUnitLabel_(info);
    if (line.uom !== undefined && String(line.uom) !== label) {
      throw fail_('The sheet unit for ' + info.item.name + ' changed from ' + String(line.uom) + ' to ' + label + '. Check the conversion again. Nothing was changed.', 'unit-changed');
    }
    var before = zigRecvSummary_(counts[line.itemId], info);
    var added = { box: '' };
    if (line.qty > 0) {
      added = zigRecvAdd_(counts, line.itemId, line.qty, info);
      recorded.push({ itemId: line.itemId, qty: line.qty, basis: {
        split: !!info.split, sheetUnit: info.split ? info.split.sheetUnit : zigDefaultSheetUnit_(info.item),
        perCase: info.split ? info.split.perCase : (info.setting && info.setting.perCase || 0), uom: String(info.item.uom || '')
      } });
    }
    return { itemId: line.itemId, name: info.item.name, unit: 'sheet', sheetUnit: label, qty: line.qty,
      box: added.box || '', before: before, after: line.qty > 0 ? zigRecvSummary_(counts[line.itemId], info) : before };
  });
  if (dryRun) {
    return { ok: true, dryRun: true, alreadyApplied: false, store: store, period: period, receiptId: receiptId,
      session: zigPublicSession_(entry), lines: result };
  }
  if (!recorded.length) throw fail_('Every delivered quantity is 0. Nothing was changed.', 'bad-request');
  var stamp = now_().toISOString();
  var revision = (Number(entry.revision) || 0) + 1;
  data.counts = counts;
  data.receivedReceipts = zigRecvLedger_(data).concat([{ receiptId: receiptId, appliedAt: stamp, revision: revision, signature: signature, lines: recorded }]);
  var summary = Object.assign({}, entry.summaryObj || {});
  summary.receivedIds = data.receivedReceipts.map(function (r) { return r.receiptId; });
  var saved = zigWrite_(entry, {
    updatedAt: stamp, updatedBy: String(user.email || ''), updatedByName: String(user.name || ''),
    revision: revision, summary: JSON.stringify(summary)
  }, data);
  return { ok: true, dryRun: false, alreadyApplied: false, store: store, period: period, receiptId: receiptId,
    session: zigPublicSession_(saved), lines: result };
}

function getZiggisOpenSession_(body, user) {
  var store = requireZigStore_(user, body.store);
  var period = zigRecvPeriod_(body.period);
  var entry = zigRecvOpen_(store, period);
  var data = zigData_(entry) || {};
  var original = data.counts || {};
  var counts = original;
  try { counts = zigMigrateCounts_(original, zigCaseSplitRecord_(store).items); } catch (err) { counts = original; }
  var ids = Object.keys(counts);
  var filled = 0, storage = 0, floor = 0;
  ids.forEach(function (id) {
    var e = counts[id];
    if (e && typeof e === 'object') {
      filled++;
      storage += zigN_(e.b && typeof e.b === 'object' ? zigBoxesSum_(e.b, null) : e.c);
      floor += zigN_(e.fb && typeof e.fb === 'object' ? zigBoxesSum_(e.fb, null) : e.e);
      if (e.x && typeof e.x === 'object') Object.keys(e.x).forEach(function (slot) { storage += zigN_((e.x[slot] || {}).c); });
    }
  });
  var pub = zigPublicSession_(entry);
  return {
    ok: true, store: store, period: period, sessionId: pub.id, id: pub.id, status: pub.status,
    revision: pub.revision, updatedAt: pub.updatedAt,
    countsSummary: { items: ids.length, entered: filled, storage: zigRecvRound_(storage), floor: zigRecvRound_(floor), total: zigRecvRound_(storage + floor) },
    receivedReceipts: zigRecvLedger_(data).map(function (r) {
      return { receiptId: r.receiptId, appliedAt: r.appliedAt, revision: r.revision,
        lines: r.lines.map(function (l) { return { itemId: l.itemId, qty: l.qty }; }) };
    })
  };
}

// Merges a device's changes and keeps deliveries that device had not seen.
// Only primary item keys write primary Storage; extra-location keys leave it alone.
function zigMergeReceivedClient_(entry, data, body, submitting) {
  var current = data.counts || {};
  var ledger = entry.workflow === 'monthly' ? zigRecvLedger_(data) : [];
  if (!ledger.length || !body.counts || typeof body.counts !== 'object') {
    return zigMergeSessionCounts_(entry, current, body.counts, body.splitVersion === 2);
  }
  var patch = body.counts;
  var touched = {};
  Object.keys(patch).forEach(function (key) {
    var parsed = zigCountKey_(key);
    if (!parsed.slot) (touched[parsed.id] = touched[parsed.id] || []).push(key);
  });
  var previous = null;
  var pending = {};
  var clientRevision = body.revision === undefined || body.revision === null || body.revision === '' ? NaN : Number(body.revision);
  var meta = body.receivedSeen && typeof body.receivedSeen === 'object' ? body.receivedSeen : null;
  ledger.forEach(function (receipt) {
    receipt.lines.forEach(function (line) {
      var keys = zigRecvOwn_(touched, line.itemId) ? touched[line.itemId] : null;
      if (!keys) return;
      var missing = false;
      keys.forEach(function (key) {
        if (meta && zigRecvOwn_(meta, key) && Array.isArray(meta[key])) {
          if (meta[key].indexOf(receipt.receiptId) === -1) missing = true;
        } else if (isFinite(clientRevision)) {
          if (clientRevision < receipt.revision) missing = true;
        } else if (submitting) {
          throw fail_('A delivery was added to this count. Close and reopen the app, check the counts, and submit again.', 'delivery-conflict');
        } else {
          missing = true;
        }
      });
      if (missing) (pending[line.itemId] = pending[line.itemId] || []).push(line);
    });
  });
  previous = {};
  Object.keys(pending).forEach(function (id) { previous[id] = zigRecvCopy_(current[id]); });
  var merged = zigMergeSessionCounts_(entry, current, patch, body.splitVersion === 2);
  if (!Object.keys(pending).length) return merged;
  var ctx = zigRecvContext_(entry);
  Object.keys(pending).forEach(function (id) {
    var info = zigRecvItem_(ctx, id);
    if (!info.item) {
      // The item left the list; keep the stored count rather than lose the delivery.
      if (previous[id] !== undefined) merged[id] = previous[id];
      return;
    }
    pending[id].forEach(function (line) {
      zigRecvAdd_(merged, id, zigRecvConvert_(line, info), info);
    });
  });
  return merged;
}



function emailZiggisMonthly_(body, user) {
  var entry = zigSessionById_(user, body.sessionId);
  if (entry.workflow !== 'monthly' || entry.status !== 'submitted') throw fail_('Save the monthly inventory first.', 'bad-request');
  if (body.confirmed !== true) throw fail_('Confirm before emailing.', 'confirm-needed');
  var to = tuesdayProp_('ZIGGIS_MONTHLY_EMAIL_TO');
  if (!to) throw fail_('Monthly inventory email recipients are not set up yet.', 'not-configured');
  var b64 = String(body.xlsx || '');
  if (!b64 || b64.length > 5000000) throw fail_('The workbook is missing or too large.', 'bad-request');
  var bytes = Utilities.base64Decode(b64);
  if (bytes[0] !== 80 || bytes[1] !== 75) throw fail_('That is not a workbook.', 'bad-request');
  var summary = entry.summaryObj;
  var label = PHYSICAL_STORE_LABELS[entry.store] || entry.store;
  var name = entry.store + '-Monthly-Inventory-' + String(summary.period).replace(' ', '-') + '.xlsx';
  var t = summary.totals || {};
  var msg = {
    to: to, subject: label + ' Monthly Inventory ' + summary.period,
    body: label + ' monthly inventory for ' + summary.period + ' is attached.\n\nBeverage: $' + Number(t.beverage || 0).toFixed(2) +
      '\nFood and Snacks: $' + Number(t.food || 0).toFixed(2) + '\nRetail: $' + Number(t.retail || 0).toFixed(2) +
      '\nTotal: $' + Number(t.total || 0).toFixed(2) + '\n\nSent by ' + String(user.name || user.email || '') + '.',
    attachments: [Utilities.newBlob(bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', name)]
  };
  var cc = tuesdayProp_('ZIGGIS_MONTHLY_EMAIL_CC');
  if (cc) msg.cc = cc;
  MailApp.sendEmail(msg);
  summary.emailedAt = now_().toISOString();
  zigWrite_(entry, { summary: JSON.stringify(summary) }, zigData_(entry));
  return { ok: true, emailedAt: summary.emailedAt };
}

// ---------------------------------------------------------------------------
// Drink Quiz
//
// QuizAttempts holds one row per finished quiz. The questions are in
// ziggis-quiz/data/questions.json on the website, so the page does the
// grading. This script works out the score from the ids and decides who may
// see it. Keep quizAccess_ in step with quizStoresFor, canUseDrinkQuiz, and
// quizTeamStoresFor in js/roles.js.

function quizAccess_(user) {
  var admin = isAdmin_(user);
  var stores = ZIGGIS_STORES.filter(function (code) { return admin || userCanAccessStore_(user, code); });
  return {
    allowed: admin || stores.length > 0 || gmStoreCodes_(user).length > 0,
    stores: stores,
    teamStores: stores.filter(function (code) {
      return admin || STORE_LEVEL_RANK_[roleAtStore_(user, code)] >= STORE_LEVEL_RANK_.manager;
    })
  };
}

function requireQuizAccess_(user) {
  var access = quizAccess_(user);
  if (!access.allowed) throw fail_("Drink Quiz is for Ziggi's stores.", 'forbidden');
  return access;
}

// A save makes the tab the first time it is needed. A read never does.
function quizRows_() {
  if (!SCHEMA_READONLY_ && !activeSpreadsheet_().getSheetByName(QUIZ_ATTEMPTS_SHEET)) ensureCertSheet_(QUIZ_ATTEMPTS_SHEET, QUIZ_HEADERS_);
  return rowsToObjectsSkipping_(getSheet_(QUIZ_ATTEMPTS_SHEET), []);
}

function quizIdList_(value) {
  return String(value || '').split(',').filter(function (id) { return !!id; });
}

function publicQuizAttempt_(row) {
  return {
    id: String(row.id || ''),
    userId: String(row.userId || ''),
    userName: String(row.userName || ''),
    store: String(row.store || ''),
    mode: String(row.mode || ''),
    category: String(row.category || ''),
    score: Number(row.score) || 0,
    total: Number(row.total) || 0,
    pct: Number(row.pct) || 0,
    passed: isTruthyActive_(row.passed),
    missedIds: quizIdList_(row.missedIds),
    questionIds: quizIdList_(row.questionIds),
    completedAt: String(row.completedAt || '')
  };
}

function readQuizIds_(value, label) {
  if (Object.prototype.toString.call(value) !== '[object Array]') throw fail_(label + ' could not be read.', 'bad-request');
  if (value.length > QUIZ_MAX_QUESTIONS_) throw fail_('That quiz has too many questions.', 'bad-request');
  var seen = {};
  return value.map(function (raw) {
    var id = String(raw || '');
    if (!/^[a-z][a-z0-9-]{1,59}$/i.test(id) || seen[id]) throw fail_(label + ' could not be read.', 'bad-request');
    seen[id] = true;
    return id;
  });
}

function saveQuizAttempt_(body, user) {
  var access = requireQuizAccess_(user);
  var id = String(body.id || '');
  if (!/^q-[a-z0-9-]{6,60}$/.test(id)) throw fail_('That quiz could not be read.', 'bad-request');
  var mode = String(body.mode || '');
  if (QUIZ_MODES_[mode] !== true) throw fail_('Pick a quiz from the list.', 'bad-request');
  var category = mode === 'category' ? String(body.category || '') : '';
  if (mode === 'category' && QUIZ_CATEGORIES_.indexOf(category) === -1) throw fail_('Pick a category from the list.', 'bad-request');
  var store = normalizePhysicalStore_(body.store);
  if (store ? access.stores.indexOf(store) === -1 : access.stores.length > 0) {
    throw fail_("Pick one of your Ziggi's stores.", 'bad-store');
  }
  var questionIds = readQuizIds_(body.questionIds, 'The questions');
  if (!questionIds.length) throw fail_('That quiz has no answers.', 'bad-request');
  var missedIds = readQuizIds_(body.missedIds, 'The missed questions');
  missedIds.forEach(function (missed) {
    if (questionIds.indexOf(missed) === -1) throw fail_('The missed questions could not be read.', 'bad-request');
  });
  // A retry after a dropped connection sends the same id, so it is saved once.
  var saved = quizRows_().filter(function (row) {
    return String(row.id) === id && String(row.userId) === String(user.userId);
  })[0];
  if (saved) return { ok: true, attempt: publicQuizAttempt_(saved) };
  if (body.mastered !== true) throw fail_('Keep going until every question is right.', 'bad-request');
  var score = questionIds.length - missedIds.length;
  var row = {
    id: id, userId: String(user.userId), userName: String(user.name || ''), store: store, mode: mode, category: category,
    score: score, total: questionIds.length, pct: Math.round(100 * score / questionIds.length),
    passed: true,
    missedIds: missedIds.join(','), completedAt: now_().toISOString(), questionIds: questionIds.join(',')
  };
  appendRowByHeaders_(getSheet_(QUIZ_ATTEMPTS_SHEET), row);
  return { ok: true, attempt: publicQuizAttempt_(row) };
}

function getQuizData_(user) {
  var access = requireQuizAccess_(user);
  var attempts = quizRows_().map(publicQuizAttempt_).sort(function (a, b) {
    return b.completedAt < a.completedAt ? -1 : b.completedAt > a.completedAt ? 1 : 0;
  });
  var own = attempts.filter(function (a) { return a.userId === String(user.userId); });
  return {
    ok: true,
    passPct: QUIZ_PASS_PCT_,
    attempts: own.slice(0, QUIZ_OWN_LIMIT_),
    attemptCount: own.length,
    bestPct: own.reduce(function (best, a) { return Math.max(best, a.pct); }, 0),
    team: access.teamStores.length ? quizTeam_(access.teamStores, attempts) : null
  };
}

// Admins oversee every store, so they are not counted as someone who still owes a quiz.
function quizTeam_(stores, attempts) {
  var onRoster = {};
  var roster = listUsers().filter(function (person) {
    return isTruthyActive_(person.active) && !isBotUser_(person) && !isAdmin_(person);
  }).map(function (person) {
    return {
      userId: String(person.userId || ''),
      name: String(person.name || ''),
      stores: stores.filter(function (code) { return userCanAccessStore_(person, code); })
    };
  }).filter(function (person) { return person.userId && person.stores.length; });
  roster.forEach(function (person) { onRoster[person.userId] = true; });
  var since = new Date(now_().getTime() - QUIZ_TEAM_DAYS_ * 86400000).toISOString();
  return {
    stores: stores,
    roster: roster,
    attempts: attempts.filter(function (a) {
      return onRoster[a.userId] && stores.indexOf(a.store) !== -1 && a.completedAt >= since;
    })
  };
}

// --- Team Member Tuesday (native form) ---
// The Google Form "Team Member Tuesday - Team Version" asks for a Google
// sign-in before it accepts a response (its formResponse address sends a
// signed-out request to the Google sign-in page), so the app cannot post to
// it from the server. Instead each submission is added as a new row on the
// "Team Member Version" tab of the same response spreadsheet the form writes
// to, and the app emails the notification that Google Forms would have sent.
// The spreadsheet id and the notification address live in Script Properties,
// never in this file.
var TUESDAY_SHEET_ID_PROP_ = 'TUESDAY_RESPONSES_SHEET_ID';
var TUESDAY_NOTIFY_PROP_ = 'TUESDAY_NOTIFY_EMAIL';
var TUESDAY_TAB_PROP_ = 'TUESDAY_RESPONSES_TAB';
var TUESDAY_DEFAULT_TAB_ = 'Team Member Version';
var TUESDAY_STORES_ = ['Wentzville', 'Cottleville', 'Both'];
var TUESDAY_RANCH_CODES_ = ['WPR', 'CPR'];
var TUESDAY_LIMITS_ = { email: 254, fullName: 200, likes: 5000, future: 5000, favoritePizza: 500 };
var TUESDAY_FORM_TITLE_ = 'Team Member Tuesday - Team Version';

function tuesdayProp_(key) {
  try {
    return String(PropertiesService.getScriptProperties().getProperty(key) || '').trim();
  } catch (err) {
    return '';
  }
}

// Pizza Ranch only: Admins, and anyone who can access WPR or CPR.
// Ziggi's-only people, including Ziggi's Senior Management, are refused.
function canUseTeamMemberTuesday_(user) {
  if (!user) return false;
  if (isAdmin_(user)) return true;
  return TUESDAY_RANCH_CODES_.some(function (code) { return userCanAccessStore_(user, code); });
}

function tuesdayText_(value, max, label) {
  var text = String(value == null ? '' : value).replace(/\r\n/g, '\n').trim();
  if (text.length > max) throw fail_(label + ' can be up to ' + max + ' characters.', 'bad-request');
  return text;
}

// Keep typed answers as plain text. A leading = + - or @ would otherwise be
// read as a formula when the row is written.
function tuesdayCell_(text) {
  var value = String(text == null ? '' : text);
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}

function tuesdayStartDate_(body) {
  var month = Number(body.startMonth);
  var day = Number(body.startDay);
  var year = Number(body.startYear);
  if (!body.startMonth || !body.startDay || !body.startYear ||
      !Number.isInteger(month) || !Number.isInteger(day) || !Number.isInteger(year)) {
    throw fail_('Enter the month, day, and year you started working for PR.', 'bad-request');
  }
  if (month < 1 || month > 12) throw fail_('The start month must be from 1 to 12.', 'bad-request');
  if (year < 1950 || year > 2100) throw fail_('Enter a 4-digit start year.', 'bad-request');
  var daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > daysInMonth) throw fail_('That start day is not in that month.', 'bad-request');
  return month + '/' + day + '/' + year;
}

// Stores this person is assigned to, from their own Users record.
function tuesdayAssignedCodes_(user) {
  var explicit = explicitStoreRoleMap_(user);
  if (explicit) {
    return Object.keys(explicit).filter(function (code) { return !!explicit[code]; });
  }
  return PHYSICAL_STORE_CODES.filter(function (code) {
    try { return userCoversPhysicalStore_(user && user.store, code); } catch (err) { return false; }
  });
}

function tuesdayIsSeniorManagement_(user) {
  var map = explicitStoreRoleMap_(user) || legacyStoreRoleMap_(user);
  return Object.keys(map).some(function (code) { return map[code] === 'gm'; });
}

// Returns the fixed store choice when the person is assigned to specific
// Pizza Ranch store(s), or '' when they may choose (Admins and Senior
// Management who are not limited to specific stores, or no ranch store).
function tuesdayLockedStore_(user) {
  var codes = tuesdayAssignedCodes_(user);
  var ranch = TUESDAY_RANCH_CODES_.filter(function (code) { return codes.indexOf(code) !== -1; });
  var leadership = isAdmin_(user) || tuesdayIsSeniorManagement_(user);
  var unrestricted = leadership && PHYSICAL_STORE_CODES.every(function (code) { return codes.indexOf(code) !== -1; });
  if (unrestricted || !ranch.length) return '';
  if (ranch.length === 2) return 'Both';
  return ranch[0] === 'WPR' ? 'Wentzville' : 'Cottleville';
}

// Email and full name always come from the signed-in account, never from the
// phone, because nobody fills this out for someone else.
function validateTeamMemberTuesday_(body, user) {
  body = body || {};
  var email = String(user && user.email || '').trim();
  var fullName = String(user && user.name || '').trim() || String(user && user.username || '').trim();
  if (!email) throw fail_('Your account has no email address. Ask an admin to add one.', 'bad-request');
  if (!fullName) throw fail_('Your account has no name. Ask an admin to add one.', 'bad-request');
  var lockedStore = tuesdayLockedStore_(user);
  var store = lockedStore || String(body.store == null ? '' : body.store).trim();
  if (TUESDAY_STORES_.indexOf(store) === -1) throw fail_('Choose which Pizza Ranch you work at.', 'bad-request');
  var startDate = tuesdayStartDate_(body);
  var likes = tuesdayText_(body.likes, TUESDAY_LIMITS_.likes, 'Why you like working at PR');
  if (!likes) throw fail_('Tell us why you like working at PR.', 'bad-request');
  var future = tuesdayText_(body.future, TUESDAY_LIMITS_.future, 'Your future plans');
  if (!future) throw fail_('Tell us what you want to do in the future.', 'bad-request');
  var favoritePizza = tuesdayText_(body.favoritePizza, TUESDAY_LIMITS_.favoritePizza, 'Your favorite pizza');
  if (!favoritePizza) throw fail_('Enter your favorite pizza.', 'bad-request');
  return { email: email, fullName: fullName, store: store, startDate: startDate, likes: likes, future: future, favoritePizza: favoritePizza };
}

function tuesdayHeaderKey_(header) {
  return String(header == null ? '' : header).replace(/\s+/g, ' ').trim().toLowerCase();
}

// Finds each column by its heading, so a moved column still gets the right answer.
function tuesdayColumns_(headers) {
  var cols = {};
  headers.forEach(function (header, index) {
    var key = tuesdayHeaderKey_(header);
    if (!key) return;
    if (key === 'timestamp' && cols.timestamp == null) cols.timestamp = index;
    else if (key === 'email address' && cols.email == null) cols.email = index;
    else if (key.indexOf('talent release') !== -1 && cols.release == null) cols.release = index;
    else if (key === 'what is your full name?' && cols.fullName == null) cols.fullName = index;
    else if (key === 'what pizza ranch do you work at?' && cols.store == null) cols.store = index;
    else if (key.indexOf('when did you start working for pr') === 0 && cols.startDate == null) cols.startDate = index;
    else if (key === 'why do you like working at pr?' && cols.likes == null) cols.likes = index;
    else if (key.indexOf('what do you want do in the future') === 0 && cols.future == null) cols.future = index;
    else if (key === 'what is your favorite pizza?' && cols.favoritePizza == null) cols.favoritePizza = index;
  });
  var missing = ['timestamp', 'email', 'fullName', 'store', 'startDate', 'likes', 'future', 'favoritePizza'].filter(function (name) {
    return cols[name] == null;
  });
  if (missing.length) {
    throw fail_('The Team Member Tuesday response sheet is missing a column this form needs.', 'tuesday-sheet-columns');
  }
  return cols;
}

function tuesdayResponseSheet_() {
  var id = tuesdayProp_(TUESDAY_SHEET_ID_PROP_);
  if (!id) throw fail_('Team Member Tuesday is not connected to its response sheet yet. Ask an admin to finish setup.', 'tuesday-not-configured');
  var book;
  try {
    book = SpreadsheetApp.openById(id);
  } catch (err) {
    throw fail_('The app could not open the Team Member Tuesday response sheet. Ask an admin to share it with the app account as an Editor.', 'tuesday-sheet-access');
  }
  var tab = tuesdayProp_(TUESDAY_TAB_PROP_) || TUESDAY_DEFAULT_TAB_;
  var sheet = book.getSheetByName(tab);
  if (!sheet) throw fail_('The Team Member Tuesday response sheet has no "' + tab + '" tab.', 'tuesday-sheet-tab');
  return { book: book, sheet: sheet };
}

function tuesdayTimestamp_(book) {
  var tz = 'America/Chicago';
  try {
    if (book && book.getSpreadsheetTimeZone && book.getSpreadsheetTimeZone()) tz = book.getSpreadsheetTimeZone();
  } catch (err) {}
  // Built by hand so the stamp matches the sheet's M/D/YYYY HH:MM:SS style.
  var parts = Utilities.formatDate(now_(), tz, 'yyyy-MM-dd HH:mm:ss').split(/[- :]/);
  return Number(parts[1]) + '/' + Number(parts[2]) + '/' + parts[0] + ' ' + parts[3] + ':' + parts[4] + ':' + parts[5];
}

function tuesdayNotify_(answer, submittedBy, stamp) {
  var to = tuesdayProp_(TUESDAY_NOTIFY_PROP_);
  if (!to) return { sent: false, reason: 'not-configured' };
  var lines = [
    'A new Team Member Tuesday response was submitted in the B6 Management app.',
    '',
    'Timestamp: ' + stamp,
    'Email Address: ' + answer.email,
    'What is your full name? ' + answer.fullName,
    'What Pizza Ranch do you work at? ' + answer.store,
    'When did you start working for PR? ' + answer.startDate,
    'Why do you like working at PR? ' + answer.likes,
    'What do you want to do in the future? ' + answer.future,
    'What is your favorite pizza? ' + answer.favoritePizza,
    '',
    'Submitted by app account: ' + submittedBy,
    '',
    'It was added to the Team Member Tuesday (Responses) sheet.'
  ];
  var html = '<div style="font-family:Arial,Helvetica,sans-serif;color:#4C2310">' +
    '<h2 style="color:#AD1F2A;margin:0 0 8px">New Team Member Tuesday response</h2>' +
    '<p>' + escapeMailHtml_(answer.fullName) + ' (' + escapeMailHtml_(answer.store) + ') submitted the Team Member Tuesday form in the B6 Management app.</p>' +
    '<table cellpadding="6" style="border-collapse:collapse">' +
    [
      ['Timestamp', stamp],
      ['Email Address', answer.email],
      ['Full name', answer.fullName],
      ['Pizza Ranch', answer.store],
      ['Started working for PR', answer.startDate],
      ['Why do you like working at PR?', answer.likes],
      ['Future plans', answer.future],
      ['Favorite pizza', answer.favoritePizza],
      ['Submitted by app account', submittedBy]
    ].map(function (pair) {
      return '<tr><td style="border:1px solid #D6A471;font-weight:bold;vertical-align:top">' + escapeMailHtml_(pair[0]) +
        '</td><td style="border:1px solid #D6A471;white-space:pre-wrap">' + escapeMailHtml_(pair[1]) + '</td></tr>';
    }).join('') +
    '</table><p>It was added to the Team Member Tuesday (Responses) sheet.</p></div>';
  try {
    MailApp.sendEmail({
      to: to,
      subject: 'New Team Member Tuesday response: ' + answer.fullName + ' (' + answer.store + ')',
      body: lines.join('\n'),
      htmlBody: html,
      name: 'B6 Management App'
    });
    return { sent: true, reason: '' };
  } catch (err) {
    try { console.error('tuesday notify: ' + (err && err.message)); } catch (e) {}
    return { sent: false, reason: 'send-failed' };
  }
}

function submitTeamMemberTuesday_(body, user) {
  if (!canUseTeamMemberTuesday_(user)) {
    throw fail_('Team Member Tuesday is for Pizza Ranch team members.', 'forbidden');
  }
  var answer = validateTeamMemberTuesday_(body, user);
  var target = tuesdayResponseSheet_();
  var sheet = target.sheet;
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var cols = tuesdayColumns_(headers);
  var stamp = tuesdayTimestamp_(target.book);
  var row = [];
  for (var i = 0; i < headers.length; i += 1) row.push('');
  row[cols.timestamp] = stamp;
  row[cols.email] = tuesdayCell_(answer.email);
  row[cols.fullName] = tuesdayCell_(answer.fullName);
  row[cols.store] = answer.store;
  row[cols.startDate] = answer.startDate;
  row[cols.likes] = tuesdayCell_(answer.likes);
  row[cols.future] = tuesdayCell_(answer.future);
  row[cols.favoritePizza] = tuesdayCell_(answer.favoritePizza);
  // The old Talent Release upload column stays blank, like recent form responses.
  try {
    sheet.appendRow(row);
  } catch (err) {
    throw fail_('The app could not save to the Team Member Tuesday response sheet. Ask an admin to share it with the app account as an Editor.', 'tuesday-sheet-access');
  }
  var submittedBy = String(user && (user.email || user.username) || '').trim();
  var notify = tuesdayNotify_(answer, submittedBy, stamp);
  return { ok: true, submittedAt: stamp, notified: notify.sent, notifyStatus: notify.sent ? 'sent' : notify.reason };
}

// ---- Ziggi's Daily Recap ----------------------------------------------------
// Script properties (never in the repo):
//   ZIGGIS_RECAP_SHEET_WZ    Wentzville's Daily Recap sheet
//   ZIGGIS_RECAP_SHEET_SPZ   St. Peters's Daily Recap sheet
// Each weekly tab is named for its Sunday (12/6/26). Days run Sunday to
// Saturday in columns C, F, I, L, O, R, U with labels one column to the left.
// Only rows 17 and 18 are ever written.

var RECAP_DAY_COLUMNS_ = [3, 6, 9, 12, 15, 18, 21];
var RECAP_NOTES_ROW_ = 17;
var RECAP_VARIANCE_ROW_ = 18;
var RECAP_NOTES_LABEL_ = 'Manager Notes (Wins & Opportunities)';
var RECAP_VARIANCE_LABEL_ = 'Deposit / Sales Variance & Explanation';
var RECAP_TEXT_LIMIT_ = 2000;
var RECAP_SCAN_ROWS_ = 30;
var RECAP_METRIC_ROWS_ = {
  spmhGoal: [4, /^spmh goal/],
  spmh: [5, /^spmh actual/],
  spmhHigh: [6, /^spmh high/],
  spmhLow: [7, /^spmh low/],
  greet: [9, /^greet/],
  window: [10, /^window average/],
  windowHigh: [11, /^window high/],
  lane: [12, /^lane average/],
  laneHigh: [13, /^longest lane/],
  deposit: [14, /^total deposit/],
  netSales: [15, /^net sales/]
};
var RECAP_TIMERS_ = { greet: true, window: true, windowHigh: true, lane: true, laneHigh: true };
var RECAP_VARIANCE_KINDS_ = {
  deposit: { title: 'Deposit', first: { id: 'counted', label: 'Bank / Counted Deposit' }, second: { id: 'revel', label: 'Revel Cash Total' } },
  sales: { title: 'Sales', first: { id: 'recap', label: 'Daily Recap Net Sales' }, second: { id: 'compare', label: 'Sales Dashboard Net Sales' } }
};

function recapStores_(user) {
  if (!user) return [];
  if (isAdmin_(user)) return ZIGGIS_STORES.slice();
  return ZIGGIS_STORES.filter(function (code) {
    return STORE_LEVEL_RANK_[roleAtStore_(user, code)] >= STORE_LEVEL_RANK_.manager &&
      userHasCapabilityAtStore_(user, code, 'sales');
  });
}

function recapRequireStore_(user, store) {
  var code = String(store || '').toUpperCase().trim();
  var allowed = recapStores_(user);
  if (!allowed.length) throw fail_("Daily Recap is for Ziggi's managers.", 'forbidden');
  if (!code && allowed.length === 1) return allowed[0];
  if (ZIGGIS_STORES.indexOf(code) === -1) throw fail_("Pick a Ziggi's store.", 'bad-request');
  if (allowed.indexOf(code) === -1) throw fail_('Your account cannot open Daily Recap at ' + code + '.', 'forbidden');
  return code;
}

function recapUtc_(key) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!m) return null;
  var date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return date.toISOString().slice(0, 10) === key ? date : null;
}

function recapShift_(key, days) {
  var date = recapUtc_(key);
  if (!date) return '';
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function recapWeekday_(key) {
  var date = recapUtc_(key);
  return date ? date.getUTCDay() : -1;
}

function recapColumn_(key) {
  return RECAP_DAY_COLUMNS_[recapWeekday_(key)] || 0;
}

function recapWeekStart_(key) {
  return recapShift_(key, -recapWeekday_(key));
}

function recapTabName_(key) {
  var p = recapWeekStart_(key).split('-').map(Number);
  var yy = p[0] % 100;
  return p[1] + '/' + p[2] + '/' + (yy < 10 ? '0' : '') + yy;
}

function recapToday_() {
  return Utilities.formatDate(now_(), 'America/Chicago', 'yyyy-MM-dd');
}

function recapRequireDate_(value) {
  var key = String(value || '').trim();
  if (!recapUtc_(key)) throw fail_('Pick a valid date.', 'bad-request');
  if (key > recapToday_()) throw fail_('That day has not happened yet.', 'bad-request');
  return key;
}

function recapBook_(store) {
  var id = tuesdayProp_('ZIGGIS_RECAP_SHEET_' + store);
  if (!id) throw fail_('Daily Recap is not connected to this store\'s sheet yet. Ask an admin to finish setup.', 'recap-not-configured');
  var book;
  try {
    book = SpreadsheetApp.openById(id);
  } catch (err) {
    throw fail_('The app could not open this store\'s Daily Recap sheet. Ask an admin to share it with the app account as an Editor.', 'recap-sheet-access');
  }
  var tz = 'America/Chicago';
  try { tz = book.getSpreadsheetTimeZone() || tz; } catch (err) {}
  return { store: store, book: book, tz: tz, weeks: {}, dash: undefined, goals: undefined, recon: {} };
}

function recapLabel_(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').replace(/:\s*$/, '').trim().toLowerCase();
}

function recapIsDate_(value) {
  return Object.prototype.toString.call(value) === '[object Date]';
}

function recapNumber_(value) {
  if (typeof value === 'number') return isFinite(value) ? value : null;
  var text = String(value == null ? '' : value).trim().replace(/[$,\s]/g, '');
  if (!/^-?\d+(\.\d+)?$|^-?\.\d+$/.test(text)) return null;
  return Number(text);
}

function recapTimerText_(value) {
  var m = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(String(value == null ? '' : value).trim());
  if (!m) return null;
  if (m[3] != null) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return Number(m[1]) * 60 + Number(m[2]);
}

// Weekly tabs hold m:ss typed as h:mm, so 1:31 is stored as 1 hour 31 minutes.
function recapTimer_(value, shown, tz) {
  if (shown != null && String(shown).trim() !== '') {
    var fromShown = recapTimerText_(shown);
    if (fromShown != null) return fromShown;
  }
  if (value === '' || value == null) return null;
  if (recapIsDate_(value)) {
    var p = Utilities.formatDate(value, tz, 'yyyy-MM-dd HH:mm:ss').slice(11).split(':').map(Number);
    return p[0] * 60 + p[1];
  }
  if (typeof value === 'number') {
    if (!isFinite(value) || value < 0) return null;
    if (value < 1) return Math.round(value * 1440);
    return Math.round(value);
  }
  var text = recapTimerText_(value);
  if (text != null) return text;
  var n = recapNumber_(value);
  return n == null ? null : Math.round(n);
}

function recapDateCell_(value, tz) {
  if (recapIsDate_(value)) return Utilities.formatDate(value, tz, 'yyyy-MM-dd');
  if (typeof value === 'number' && value > 20000) {
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000).toISOString().slice(0, 10);
  }
  var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(value || '').trim());
  if (m) return m[3] + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2);
  return '';
}

function recapWeek_(ctx, key) {
  var start = recapWeekStart_(key);
  if (ctx.weeks[start] !== undefined) return ctx.weeks[start];
  var p = start.split('-');
  var candidates = [recapTabName_(key), p[1] + '/' + p[2] + '/' + p[0].slice(2), Number(p[1]) + '/' + Number(p[2]) + '/' + p[0]];
  var sheet = null;
  for (var i = 0; i < candidates.length && !sheet; i++) sheet = ctx.book.getSheetByName(candidates[i]);
  var week = null;
  if (sheet) {
    var rows = Math.min(RECAP_SCAN_ROWS_, Math.max(sheet.getLastRow(), RECAP_VARIANCE_ROW_));
    var range = sheet.getRange(1, 1, rows, 21);
    week = {
      sheet: sheet,
      tab: sheet.getName(),
      values: range.getValues(),
      shown: range.getDisplayValues ? range.getDisplayValues() : null
    };
  }
  ctx.weeks[start] = week;
  return week;
}

function recapRowFor_(week, col, pattern, from, to) {
  for (var r = from; r <= to && r <= week.values.length; r++) {
    if (pattern.test(recapLabel_(week.values[r - 1][col - 2]))) return r;
  }
  return 0;
}

function recapWritable_(week, col) {
  if (!week || week.values.length < RECAP_VARIANCE_ROW_) return false;
  return recapLabel_(week.values[RECAP_NOTES_ROW_ - 1][col - 2]) === recapLabel_(RECAP_NOTES_LABEL_) &&
    recapLabel_(week.values[RECAP_VARIANCE_ROW_ - 1][col - 2]) === recapLabel_(RECAP_VARIANCE_LABEL_);
}

function recapText_(value) {
  if (value == null) return '';
  return String(value).replace(/\r\n/g, '\n').trim();
}

// A counted deposit typed in the app is kept as the first line of row 18,
// above any variance answers. It is not itself a variance answer.
var RECAP_COUNTED_PREFIX_ = 'Bank / Counted Deposit:';

function recapSplitVariance_(text) {
  var raw = recapText_(text);
  var m = /^Bank \/ Counted Deposit: \$(\d[\d,]*\.\d{2})(?:\n|$)/.exec(raw);
  if (!m) return { counted: null, text: raw };
  return { counted: recapNumber_(m[1]), text: recapText_(raw.slice(m[0].length)) };
}

function recapJoinVariance_(counted, text) {
  var rest = recapText_(text);
  if (counted == null) return rest;
  var line = RECAP_COUNTED_PREFIX_ + ' ' + recapMoney_(counted);
  return rest ? line + '\n\n' + rest : line;
}

function recapDay_(ctx, key) {
  var week = recapWeek_(ctx, key);
  if (!week) return null;
  var col = recapColumn_(key);
  var at = function (row) { return week.values[row - 1][col - 1]; };
  var metrics = {};
  Object.keys(RECAP_METRIC_ROWS_).forEach(function (name) {
    var spec = RECAP_METRIC_ROWS_[name];
    var row = recapRowFor_(week, col, spec[1], 1, 15) || spec[0];
    var raw = at(row);
    metrics[name] = RECAP_TIMERS_[name]
      ? recapTimer_(raw, week.shown ? week.shown[row - 1][col - 1] : null, ctx.tz)
      : recapNumber_(raw);
  });
  var extra = function (pattern) {
    var row = recapRowFor_(week, col, pattern, RECAP_VARIANCE_ROW_ + 1, RECAP_SCAN_ROWS_);
    return row ? recapNumber_(at(row)) : null;
  };
  var writable = recapWritable_(week, col);
  var legacy = recapText_(at(16));
  var variance = recapSplitVariance_(writable ? at(RECAP_VARIANCE_ROW_) : '');
  var hasData = (metrics.netSales != null && metrics.netSales > 0) || (metrics.deposit != null && metrics.deposit > 0);
  return {
    date: key,
    tab: week.tab,
    column: col,
    metrics: metrics,
    hasData: hasData,
    closed: !hasData && /^closed\b/i.test(legacy + '') ,
    writable: writable,
    notes: writable ? recapText_(at(RECAP_NOTES_ROW_)) : '',
    varianceText: variance.text,
    savedCounted: variance.counted,
    extraRevel: extra(/^revel cash/),
    extraCounted: extra(/^(bank|counted)/),
    extraSales: extra(/^(reported|compare|comparison|alternate) (net )?sales/)
  };
}

function recapDash_(ctx) {
  if (ctx.dash !== undefined) return ctx.dash;
  var map = {};
  try {
    var data = readSalesDashboardFile_();
    var store = data && data.stores && data.stores[ctx.store];
    ((store && store.daily) || []).forEach(function (d) {
      var n = recapNumber_(d && d.netSales);
      if (d && d.date && n != null && n > 0) map[d.date] = n;
    });
  } catch (err) { map = {}; }
  ctx.dash = map;
  return map;
}

// An optional "YYYY Recon" tab keeps bank deposits beside each month.
function recapRecon_(ctx, key) {
  var p = key.split('-').map(Number);
  var year = p[0];
  if (ctx.recon[year] === undefined) {
    var sheet = ctx.book.getSheetByName(year + ' Recon');
    ctx.recon[year] = sheet ? sheet.getRange(1, 1, 33, 25).getValues() : null;
  }
  var grid = ctx.recon[year];
  if (!grid) return null;
  var head = grid[1] || [];
  for (var c = 1; c < head.length - 1; c++) {
    if (recapNumber_(head[c]) === p[1] && /recon/i.test(String(head[c + 1]))) {
      var row = grid[p[2] + 1];
      if (!row || recapNumber_(row[0]) !== p[2]) return null;
      var n = recapNumber_(row[c + 1]);
      return n != null && n > 0 ? n : null;
    }
  }
  return null;
}

function recapFigures_(ctx, day, countedInput) {
  var m = day.metrics;
  var revel = day.extraRevel != null ? day.extraRevel : m.deposit;
  var counted = day.extraCounted;
  var source = counted != null ? 'sheet' : '';
  if (counted == null && day.extraRevel != null && m.deposit != null) { counted = m.deposit; source = 'sheet'; }
  if (counted == null) { counted = recapRecon_(ctx, day.date); if (counted != null) source = 'recon'; }
  if (counted == null && countedInput != null) { counted = countedInput; source = 'entered'; }
  if (counted == null && day.savedCounted != null) { counted = day.savedCounted; source = 'saved'; }
  if (counted == null) {
    recapParseVariance_(day.varianceText).forEach(function (saved) {
      if (saved.kind === 'deposit' && counted == null) { counted = saved.first; source = 'saved'; }
    });
  }
  var compare = day.extraSales;
  var compareLabel = compare != null ? 'Reported Net Sales' : '';
  if (compare == null) {
    var dash = recapDash_(ctx)[day.date];
    if (dash != null) { compare = dash; compareLabel = RECAP_VARIANCE_KINDS_.sales.second.label; }
  }
  return {
    revelCash: revel,
    countedDeposit: counted,
    countedSource: source,
    netSales: m.netSales,
    compareSales: compare,
    compareSalesLabel: compareLabel
  };
}

function recapMoney_(value) {
  var cents = Math.round(Math.abs(value) * 100);
  var dollars = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  var rest = cents % 100;
  return (value < 0 && cents ? '-$' : '$') + dollars + '.' + (rest < 10 ? '0' : '') + rest;
}

function recapMatch_(a, b) {
  var left = Math.round(a * 100);
  var right = Math.round(b * 100);
  var gap = Math.abs(left - right);
  if (gap <= 1) return true;
  return (left % 100 === 0) !== (right % 100 === 0) && gap <= 50;
}

function recapVariance_(kind, first, second, secondLabel) {
  if (typeof first !== 'number' || typeof second !== 'number' || !isFinite(first) || !isFinite(second)) return null;
  if (recapMatch_(first, second)) return null;
  var spec = RECAP_VARIANCE_KINDS_[kind];
  return {
    kind: kind,
    title: spec.title,
    difference: Math.round((first - second) * 100) / 100,
    choices: [
      { id: spec.first.id, label: spec.first.label, amount: first },
      { id: spec.second.id, label: secondLabel || spec.second.label, amount: second },
      { id: 'other', label: 'Other / Corrected Figure', amount: null }
    ]
  };
}

function recapDetect_(f) {
  f = f || {};
  return [
    recapVariance_('deposit', f.countedDeposit, f.revelCash),
    recapVariance_('sales', f.netSales, f.compareSales, f.compareSalesLabel)
  ].filter(Boolean);
}

function recapFormatVariance_(found, answer, by, stamp) {
  var a = answer || {};
  var choice = null;
  found.choices.forEach(function (item) { if (item.id === a.choice) choice = item; });
  if (!choice) throw fail_('Choose which figure is correct.', 'bad-request');
  var amount = choice.amount;
  if (choice.id === 'other') {
    amount = recapNumber_(a.corrected);
    if (amount == null || amount < 0) throw fail_('Enter the corrected amount.', 'bad-request');
  }
  var explanation = recapText_(a.explanation);
  if (!explanation) throw fail_('Write an explanation.', 'bad-request');
  if (explanation.length > RECAP_TEXT_LIMIT_) throw fail_('Keep the explanation under ' + RECAP_TEXT_LIMIT_ + ' characters.', 'bad-request');
  var first = found.choices[0];
  var second = found.choices[1];
  return [
    found.title + ' variance: ' + recapMoney_(Math.abs(found.difference)) + ' (' + first.label + ' ' + recapMoney_(first.amount) + ' vs ' + second.label + ' ' + recapMoney_(second.amount) + ')',
    'Correct figure: ' + choice.label + ' (' + recapMoney_(amount) + ')',
    'Explanation: ' + explanation,
    'Resolved by: ' + by + ' on ' + stamp
  ].join('\n');
}

function recapParseVariance_(text) {
  var raw = String(text || '');
  var out = [];
  var pattern = /(Deposit|Sales) variance: \S+ \((.+?) (-?\$[\d,]+\.\d{2}) vs (.+?) (-?\$[\d,]+\.\d{2})\)\nCorrect figure: (.+?) \((-?\$[\d,]+\.\d{2})\)\nExplanation: ([\s\S]*?)\nResolved by: ([^\n]*)/g;
  var m;
  while ((m = pattern.exec(raw))) {
    out.push({ kind: m[1].toLowerCase(), first: recapNumber_(m[3]), second: recapNumber_(m[5]), block: m[0] });
  }
  return out;
}

function recapUnresolved_(found, savedText) {
  var text = recapText_(savedText);
  if (!text) return found.slice();
  var saved = recapParseVariance_(text);
  if (!saved.length) return [];
  return found.filter(function (item) {
    return !saved.some(function (s) {
      return s.kind === item.kind &&
        Math.round(s.first * 100) === Math.round(item.choices[0].amount * 100) &&
        Math.round(s.second * 100) === Math.round(item.choices[1].amount * 100);
    });
  });
}

// Done means: counted deposit entered, Wins & Opportunities saved, and every
// mismatch answered. The menu dot and the auto-open use this same rule.
function recapNeedsReview_(ctx, day) {
  if (!day || !day.hasData || !day.writable) return false;
  if (!day.notes) return true;
  var figures = recapFigures_(ctx, day);
  if (figures.countedDeposit == null) return true;
  return recapUnresolved_(recapDetect_(figures), day.varianceText).length > 0;
}

function recapAverages_(ctx, key) {
  var sums = {};
  var counts = {};
  var weeks = 0;
  for (var w = 1; w <= 4; w++) {
    var prior = recapDay_(ctx, recapShift_(key, -7 * w));
    if (!prior || !prior.hasData) continue;
    weeks++;
    Object.keys(prior.metrics).forEach(function (name) {
      var v = prior.metrics[name];
      if (name === 'spmhGoal' || v == null || v <= 0 && !RECAP_TIMERS_[name]) return;
      sums[name] = (sums[name] || 0) + v;
      counts[name] = (counts[name] || 0) + 1;
    });
  }
  var averages = {};
  Object.keys(sums).forEach(function (name) { averages[name] = Math.round((sums[name] / counts[name]) * 100) / 100; });
  return { averages: averages, weeks: weeks };
}

// Weekly sales goal and window goal from the WklySum tab, when present.
function recapGoals_(ctx, key) {
  var goals = { weeklySales: null, window: null };
  try {
    var sheet = ctx.book.getSheetByName('WklySum');
    if (!sheet) return goals;
    var last = sheet.getLastRow();
    var head = sheet.getRange(1, 1, 1, 3).getValues()[0];
    if (recapLabel_(head[2]) === 'goal' && last > 1) {
      var start = recapWeekStart_(key);
      var rows = sheet.getRange(2, 1, last - 1, 3).getValues();
      for (var i = 0; i < rows.length; i++) {
        if (recapDateCell_(rows[i][0], ctx.tz) === start) {
          var g = recapNumber_(rows[i][2]);
          if (g != null && g > 0) goals.weeklySales = g;
          break;
        }
      }
    }
    if (sheet.getLastColumn() >= 34) {
      var side = sheet.getRange(4, 34, 2, 1);
      var vals = side.getValues();
      if (recapLabel_(vals[0][0]) === 'window goal') {
        var shown = side.getDisplayValues ? side.getDisplayValues()[1][0] : '';
        var t = recapTimerText_(shown);
        var raw = vals[1][0];
        if (t == null && typeof raw === 'number' && raw > 0 && raw < 1) t = Math.round(raw * 86400);
        else if (t == null && recapIsDate_(raw)) {
          var p = Utilities.formatDate(raw, ctx.tz, 'yyyy-MM-dd HH:mm:ss').slice(11).split(':').map(Number);
          t = p[0] * 3600 + p[1] * 60 + p[2];
        } else if (t == null) t = recapTimerText_(raw);
        if (t) goals.window = t;
      }
    }
  } catch (err) {}
  return goals;
}

function recapDefaultDate_(ctx) {
  var yesterday = recapShift_(recapToday_(), -1);
  for (var back = 0; back < 3; back++) {
    var key = recapShift_(yesterday, -back);
    var day = recapDay_(ctx, key);
    if (day && day.hasData) return key;
  }
  return yesterday;
}

function getDailyRecap_(body, user) {
  var store = recapRequireStore_(user, body.store);
  var ctx = recapBook_(store);
  var date = body.date ? recapRequireDate_(body.date) : recapDefaultDate_(ctx);
  var day = recapDay_(ctx, date);
  var base = { ok: true, store: store, stores: recapStores_(user), date: date, today: recapToday_() };
  if (!day) {
    base.found = false;
    base.tab = recapTabName_(date);
    return base;
  }
  var figures = recapFigures_(ctx, day);
  var history = recapAverages_(ctx, date);
  var goals = recapGoals_(ctx, date);
  var weekToDate = 0;
  var weekDays = 0;
  var start = recapWeekStart_(date);
  for (var i = 0; i <= recapWeekday_(date); i++) {
    var d = recapDay_(ctx, recapShift_(start, i));
    if (d && d.metrics.netSales > 0) { weekToDate += d.metrics.netSales; weekDays++; }
  }
  var metrics = {};
  Object.keys(day.metrics).forEach(function (name) { if (name !== 'spmhGoal') metrics[name] = day.metrics[name]; });
  base.found = true;
  base.tab = day.tab;
  base.hasData = day.hasData;
  base.closed = day.closed || (!day.hasData && /^closed\b/i.test(day.notes));
  base.writable = day.writable;
  base.metrics = metrics;
  base.averages = history.averages;
  base.averageWeeks = history.weeks;
  base.targets = { spmh: day.metrics.spmhGoal, weeklySales: goals.weeklySales, window: goals.window };
  base.weekToDate = Math.round(weekToDate * 100) / 100;
  base.weekDays = weekDays;
  base.figures = figures;
  base.variances = recapDetect_(figures);
  base.notes = day.notes;
  base.varianceText = day.varianceText;
  base.needsReview = recapNeedsReview_(ctx, day);
  return base;
}

function recapStatusKey_(store) {
  return 'recap-status-v2:' + store + ':' + recapToday_();
}

function recapForgetStatus_(store) {
  try { CacheService.getScriptCache().remove(recapStatusKey_(store)); } catch (err) {}
}

// Auto-open after closing: how many days back a missing recap is looked for.
var RECAP_DUE_DAYS_ = 7;
// Default closing times (Chicago). Admins change each store's time in Settings;
// that saves the Apps Script property ZIGGIS_RECAP_CLOSE_<STORE>.
// To add a store with Daily Recap (such as the food truck), add it to
// ZIGGIS_STORES, RECAP_STORES in js/daily-recap-logic.js, and this table.
// Every store in ZIGGIS_STORES appears in the admin settings card.
var RECAP_DEFAULT_CLOSING_ = {
  WZ: '21:00',
  SPZ: '18:00'
};
var RECAP_FALLBACK_CLOSE_ = '21:00';

function recapHasOwn_(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function recapDefaultClose_(store) {
  return recapHasOwn_(RECAP_DEFAULT_CLOSING_, store) ? RECAP_DEFAULT_CLOSING_[store] : RECAP_FALLBACK_CLOSE_;
}

function recapValidClose_(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function recapCloseTime_(store) {
  var raw = tuesdayProp_('ZIGGIS_RECAP_CLOSE_' + store);
  var m = /^(\d{1,2}):(\d{2})$/.exec(raw);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return recapDefaultClose_(store);
  return ('0' + m[1]).slice(-2) + ':' + m[2];
}

function getDailyRecapClosingTimes_(user) {
  requireAdmin_(user);
  if (VIEW_AS_ACTIVE_) throw fail_(VIEW_AS_READONLY_MESSAGE_, 'view-as-readonly');
  return {
    ok: true,
    timeZone: 'America/Chicago',
    stores: ZIGGIS_STORES.map(function (store) {
      return { store: store, closingTime: recapCloseTime_(store), defaultTime: recapDefaultClose_(store) };
    })
  };
}

function saveDailyRecapClosingTimes_(body, user) {
  requireAdmin_(user);
  if (VIEW_AS_ACTIVE_) throw fail_(VIEW_AS_READONLY_MESSAGE_, 'view-as-readonly');
  var times = body && body.closingTimes;
  if (!times || typeof times !== 'object' || Object.prototype.toString.call(times) === '[object Array]') {
    throw fail_('Enter a closing time for each store.', 'bad-request');
  }
  var stores = Object.keys(times);
  if (!stores.length) throw fail_('Enter a closing time for each store.', 'bad-request');
  // Check every value before saving any of them.
  var values = {};
  stores.forEach(function (store) {
    if (ZIGGIS_STORES.indexOf(store) === -1) throw fail_('Daily Recap does not have a store named ' + store + '.', 'bad-request');
    if (!recapValidClose_(times[store])) throw fail_('Enter a valid closing time (hours and minutes) for ' + store + '.', 'bad-request');
    values['ZIGGIS_RECAP_CLOSE_' + store] = times[store];
  });
  var props = PropertiesService.getScriptProperties();
  Object.keys(values).forEach(function (key) { props.setProperty(key, values[key]); });
  return getDailyRecapClosingTimes_(user);
}

// Stores where this person is a Manager (AM) or Senior Management (GM).
// Admins are left out: the auto-open is for the store's own managers.
function recapAutoOpenStores_(user) {
  if (!user || isAdmin_(user)) return [];
  return recapStores_(user).filter(function (code) {
    var level = roleAtStore_(user, code);
    return level === 'manager' || level === 'gm';
  });
}

// Days whose recap can be done now: the last RECAP_DUE_DAYS_ days, oldest
// first. Today counts only once the store's closing time has passed.
function recapClosedDays_(store, today) {
  var close = recapCloseTime_(store);
  var nowHm = Utilities.formatDate(now_(), 'America/Chicago', 'yyyy-MM-dd HH:mm:ss').slice(11, 16);
  var days = [];
  for (var back = RECAP_DUE_DAYS_; back >= 1; back--) days.push(recapShift_(today, -back));
  if (nowHm >= close) days.push(today);
  return days;
}

function getDailyRecapDue_(body, user) {
  var stores = recapAutoOpenStores_(user);
  var today = recapToday_();
  var due = [];
  var closingTimes = {};
  stores.forEach(function (store) {
    closingTimes[store] = recapCloseTime_(store);
    var ctx;
    try { ctx = recapBook_(store); } catch (err) { return; }
    recapClosedDays_(store, today).forEach(function (date) {
      try {
        if (recapNeedsReview_(ctx, recapDay_(ctx, date))) due.push({ store: store, date: date });
      } catch (err) {}
    });
  });
  due.sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return stores.indexOf(a.store) - stores.indexOf(b.store);
  });
  return { ok: true, today: today, due: due, oldest: due.length ? due[0] : null, closingTimes: closingTimes, windowDays: RECAP_DUE_DAYS_ };
}

function getDailyRecapStatus_(body, user) {
  var stores = recapStores_(user);
  if (!stores.length) throw fail_("Daily Recap is for Ziggi's managers.", 'forbidden');
  var today = recapToday_();
  var pending = [];
  stores.forEach(function (store) {
    var key = recapStatusKey_(store);
    var dates = null;
    try {
      var hit = CacheService.getScriptCache().get(key);
      if (hit) dates = JSON.parse(hit);
    } catch (err) { dates = null; }
    if (!dates) {
      dates = [];
      try {
        var ctx = recapBook_(store);
        [recapShift_(today, -1), today].forEach(function (date) {
          if (recapNeedsReview_(ctx, recapDay_(ctx, date))) dates.push(date);
        });
        CacheService.getScriptCache().put(key, JSON.stringify(dates), 600);
      } catch (err) { dates = []; }
    }
    dates.forEach(function (date) { pending.push({ store: store, date: date }); });
  });
  return { ok: true, needsReview: pending.length > 0, pending: pending };
}

function recapWriteTarget_(body, user) {
  var store = recapRequireStore_(user, body.store);
  var date = recapRequireDate_(body.date);
  var ctx = recapBook_(store);
  var day = recapDay_(ctx, date);
  if (!day) throw fail_('There is no Daily Recap tab for that week yet.', 'recap-missing-tab');
  if (!day.writable) throw fail_('That week\'s tab does not have the Manager Notes and Variance rows.', 'recap-layout');
  var week = recapWeek_(ctx, date);
  var stamp = recapDateCell_(week.values[2][day.column - 1], ctx.tz);
  if (stamp && stamp !== date) throw fail_('That tab\'s dates do not match the day you picked.', 'recap-layout');
  return { store: store, date: date, ctx: ctx, day: day, sheet: week.sheet };
}

function recapWriteCell_(target, row, text) {
  if (row !== RECAP_NOTES_ROW_ && row !== RECAP_VARIANCE_ROW_) throw fail_('That row cannot be changed here.', 'forbidden');
  try {
    // The leading apostrophe keeps typed text as plain text.
    target.sheet.getRange(row, target.day.column).setValue("'" + text);
  } catch (err) {
    throw fail_('The app could not save to the Daily Recap sheet. Ask an admin to share it with the app account as an Editor.', 'recap-sheet-access');
  }
  recapForgetStatus_(target.store);
}

function recapCheckPrevious_(body, current) {
  if (body.previous != null && recapText_(body.previous) !== current) {
    throw fail_('Someone else changed this entry. Reload the day to see their update.', 'recap-conflict');
  }
}

function recapCountedInput_(body) {
  if (body.countedDeposit == null || body.countedDeposit === '') return null;
  var counted = recapNumber_(body.countedDeposit);
  if (counted == null || counted < 0) throw fail_('Enter a valid counted deposit.', 'bad-request');
  return counted;
}

function saveDailyRecapNotes_(body, user) {
  var target = recapWriteTarget_(body, user);
  var notes = recapText_(body.notes);
  if (!notes) throw fail_('Write a note before saving.', 'bad-request');
  if (notes.length > RECAP_TEXT_LIMIT_) throw fail_('Keep the note under ' + RECAP_TEXT_LIMIT_ + ' characters.', 'bad-request');
  recapCheckPrevious_(body, target.day.notes);
  var input = recapCountedInput_(body);
  var figures = recapFigures_(target.ctx, target.day, input);
  if (target.day.hasData && figures.countedDeposit == null) {
    throw fail_('Enter the bank or counted deposit before saving.', 'bad-request');
  }
  if (target.day.hasData && (figures.countedSource === 'entered' || figures.countedSource === 'saved')) {
    if (target.day.savedCounted !== figures.countedDeposit) {
      recapWriteCell_(target, RECAP_VARIANCE_ROW_, recapJoinVariance_(figures.countedDeposit, target.day.varianceText));
    }
    figures.countedSource = 'saved';
  }
  recapWriteCell_(target, RECAP_NOTES_ROW_, notes);
  return { ok: true, store: target.store, date: target.date, notes: notes, figures: figures, variances: recapDetect_(figures), savedAt: now_().toISOString() };
}

function recapStamp_() {
  var p = Utilities.formatDate(now_(), 'America/Chicago', 'yyyy-MM-dd HH:mm:ss').split(/[- :]/).map(Number);
  var hour = p[3] % 12 || 12;
  return p[1] + '/' + p[2] + '/' + p[0] + ' ' + hour + ':' + (p[4] < 10 ? '0' : '') + p[4] + ' ' + (p[3] >= 12 ? 'PM' : 'AM') + ' CT';
}

function saveDailyRecapVariance_(body, user) {
  var target = recapWriteTarget_(body, user);
  recapCheckPrevious_(body, target.day.varianceText);
  var counted = null;
  if (body.countedDeposit != null && body.countedDeposit !== '') {
    counted = recapNumber_(body.countedDeposit);
    if (counted == null || counted < 0) throw fail_('Enter a valid counted deposit.', 'bad-request');
  }
  var figures = recapFigures_(target.ctx, target.day, counted);
  var found = recapDetect_(figures);
  if (!found.length) throw fail_('These figures match, so there is no variance to resolve.', 'bad-request');
  var answers = Array.isArray(body.resolutions) ? body.resolutions : [];
  var by = String(user.name || user.username || user.email || 'Manager').replace(/\s+/g, ' ').trim();
  var stamp = recapStamp_();
  var saved = recapParseVariance_(target.day.varianceText);
  var blocks = found.map(function (item) {
    var answer = null;
    answers.forEach(function (a) { if (a && a.kind === item.kind) answer = a; });
    if (!answer) {
      var kept = saved.filter(function (s) { return s.kind === item.kind; })[0];
      if (kept && !recapUnresolved_([item], kept.block).length) return kept.block;
      throw fail_('Choose which figure is correct.', 'bad-request');
    }
    return recapFormatVariance_(item, answer, by, stamp);
  });
  var text = blocks.join('\n\n');
  var keepCounted = target.day.savedCounted;
  if (figures.countedSource === 'entered') {
    keepCounted = figures.countedDeposit;
    figures.countedSource = 'saved';
  }
  recapWriteCell_(target, RECAP_VARIANCE_ROW_, recapJoinVariance_(keepCounted, text));
  return { ok: true, store: target.store, date: target.date, varianceText: text, figures: figures, variances: found, savedAt: now_().toISOString() };
}

// --- Store Snapshots ---
// The weekly Store Management Snapshot. Each brand's responses live on the
// "Form Responses 1" tab of its own spreadsheet. The sheet IDs are Apps Script
// properties (SNAPSHOT_SHEET_PR, SNAPSHOT_SHEET_Z), never in this file.
// Keep in step with js/store-snapshots-logic.js.

var SNAPSHOT_TAB_ = 'Form Responses 1';
var SNAPSHOT_OVERVIEW_TAB_ = "This Week's Results";
var SNAPSHOT_TEXT_LIMIT_ = 4000;
var SNAPSHOT_NOTE_PREFIX_ = 'B6 Store Snapshot store: ';

var SNAPSHOT_BRANDS_ = {
  PR: {
    prop: 'SNAPSHOT_SHEET_PR',
    label: 'Pizza Ranch',
    stores: ['WPR', 'CPR'],
    towns: { WPR: 'wentzville', CPR: 'cottleville' },
    weekDay: 0,
    weekDayName: 'Sunday',
    ratings: ['sales', 'labor', 'communication', 'guest', 'training', 'tasks', 'financial', 'admin', 'cleanliness', 'morale'],
    required: ['exceeded', 'underperformed', 'commitment'],
    optional: ['storeTopics', 'combinedTopics'],
    columns: ['timestamp', 'name', 'weekEnding', 'sales', 'labor', 'communication', 'guest', 'training', 'tasks', 'financial', 'admin', 'cleanliness', 'morale', 'exceeded', 'commitment', 'storeTopics', 'combinedTopics', 'email', 'underperformed']
  },
  Z: {
    prop: 'SNAPSHOT_SHEET_Z',
    label: "Ziggi's",
    stores: ['WZ', 'SPZ'],
    towns: { WZ: 'wentzville', SPZ: 'st peters' },
    weekDay: 6,
    weekDayName: 'Saturday',
    ratings: ['sales', 'labor', 'communication', 'speed', 'marketing', 'guest', 'training', 'tasks', 'admin', 'cleanliness', 'morale'],
    required: ['exceeded', 'underperformed', 'commitment'],
    optional: ['discussionTopics'],
    columns: ['timestamp', 'name', 'weekEnding', 'sales', 'labor', 'communication', 'speed', 'marketing', 'guest', 'training', 'tasks', 'admin', 'cleanliness', 'morale', 'exceeded', 'underperformed', 'commitment', 'discussionTopics']
  }
};

var SNAPSHOT_HEADERS_ = {
  timestamp: 'timestamp', name: 'my name', weekEnding: 'week ending', email: 'email address',
  sales: 'sales', labor: 'labor', communication: 'communication', speed: 'speed', marketing: 'marketing',
  guest: 'guest satisfaction', training: 'training (multiplication)', tasks: 'task management',
  financial: 'financial management', admin: 'store administration', cleanliness: 'cleanliness', morale: 'morale',
  exceeded: 'honest reflection', underperformed: 'honest reflection', commitment: 'commitment',
  storeTopics: 'store meeting topics', combinedTopics: 'combined meeting topics', discussionTopics: 'discussion topics'
};

function snapshotStores_(user) {
  if (!user) return [];
  return PHYSICAL_STORE_CODES.filter(function (code) { return userHasCapabilityAtStore_(user, code, 'snapshots'); });
}

function snapshotResultStores_(user) {
  var stores = snapshotStores_(user);
  if (isAdmin_(user)) return stores;
  return stores.filter(function (code) { return roleAtStore_(user, code) === 'gm'; });
}

function snapshotBrandOf_(store) {
  if (SNAPSHOT_BRANDS_.PR.stores.indexOf(store) !== -1) return 'PR';
  if (SNAPSHOT_BRANDS_.Z.stores.indexOf(store) !== -1) return 'Z';
  return '';
}

function snapshotBrandsFor_(stores) {
  var out = [];
  stores.forEach(function (code) {
    var b = snapshotBrandOf_(code);
    if (b && out.indexOf(b) === -1) out.push(b);
  });
  return out;
}

function snapshotSnapWeek_(brandId, key) {
  var day = recapWeekday_(key);
  if (day < 0) return '';
  var diff = (SNAPSHOT_BRANDS_[brandId].weekDay - day + 7) % 7;
  if (diff > 3) diff -= 7;
  return recapShift_(key, diff);
}

function snapshotNameKey_(name) {
  return String(name == null ? '' : name).toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
}

// "Pat Q" and "Pat Quinn" are the same person.
function snapshotSamePerson_(a, b) {
  var x = snapshotNameKey_(a);
  var y = snapshotNameKey_(b);
  if (!x || !y) return false;
  if (x === y) return true;
  var p = x.split(' ');
  var q = y.split(' ');
  if (p.length < 2 || q.length < 2 || p[0] !== q[0]) return false;
  var l1 = p[p.length - 1];
  var l2 = q[q.length - 1];
  if (l1.length === 1) return l2.charAt(0) === l1;
  if (l2.length === 1) return l1.charAt(0) === l2;
  return false;
}

function snapshotUserName_(user) {
  return String((user && (user.name || user.username)) || '').replace(/\s+/g, ' ').trim();
}

function snapshotBook_(brandId) {
  var spec = SNAPSHOT_BRANDS_[brandId];
  var id = tuesdayProp_(spec.prop);
  if (!id) throw fail_('Store Snapshot is not connected to the ' + spec.label + ' sheet yet. Ask an admin to finish setup.', 'snapshot-not-configured');
  var book;
  try {
    book = SpreadsheetApp.openById(id);
  } catch (err) {
    throw fail_('The app could not open the ' + spec.label + ' Store Snapshot sheet. Ask an admin to share it with the app account as an Editor.', 'snapshot-sheet-access');
  }
  var sheet = book.getSheetByName(SNAPSHOT_TAB_);
  if (!sheet) throw fail_('The ' + spec.label + ' Store Snapshot sheet has no "' + SNAPSHOT_TAB_ + '" tab.', 'snapshot-sheet-tab');
  var tz = 'America/Chicago';
  try { tz = book.getSpreadsheetTimeZone() || tz; } catch (err) {}
  var width = spec.columns.length;
  var lastRow = Math.max(sheet.getLastRow(), 1);
  var values = sheet.getRange(1, 1, lastRow, width).getValues();
  var headers = values[0] || [];
  spec.columns.forEach(function (key, i) {
    var raw = String(headers[i] == null ? '' : headers[i]);
    var first = raw.split('\n')[0].replace(/\s+/g, ' ').trim().toLowerCase();
    var ok = first === SNAPSHOT_HEADERS_[key];
    if (ok && key === 'exceeded' && /underperform/i.test(raw)) ok = false;
    if (ok && key === 'underperformed' && /exceed/i.test(raw) && !/underperform/i.test(raw)) ok = false;
    if (!ok) throw fail_('The ' + spec.label + ' "' + SNAPSHOT_TAB_ + '" columns are not in the expected order.', 'snapshot-layout');
  });
  return { brand: brandId, spec: spec, book: book, sheet: sheet, tz: tz, values: values, gms: snapshotGmTable_(book, spec) };
}

// The overview tab keeps a small Store / GM table that ties each name to a store.
function snapshotGmTable_(book, spec) {
  var out = [];
  var tab = null;
  try { tab = book.getSheetByName(SNAPSHOT_OVERVIEW_TAB_); } catch (err) { tab = null; }
  if (!tab) return out;
  var rows = Math.min(Math.max(tab.getLastRow(), 1), 120);
  var grid = tab.getRange(1, 1, rows, 2).getValues();
  for (var i = 0; i < grid.length; i++) {
    if (snapshotNameKey_(grid[i][0]) !== 'store' || snapshotNameKey_(grid[i][1]) !== 'gm') continue;
    for (var j = i + 1; j < grid.length; j++) {
      var town = snapshotNameKey_(grid[j][0]);
      var gm = String(grid[j][1] == null ? '' : grid[j][1]).replace(/\s+/g, ' ').trim();
      if (!town) break;
      var code = '';
      spec.stores.forEach(function (c) {
        if (town === spec.towns[c] || town === c.toLowerCase()) code = c;
      });
      if (code && gm && gm !== '--') out.push({ store: code, name: gm });
    }
    break;
  }
  return out;
}

function snapshotPeople_() {
  var people = [];
  try {
    listUsers().forEach(function (u) {
      if (!u || isAdmin_(u)) return;
      var name = snapshotUserName_(u);
      if (!name) return;
      var map = explicitStoreRoleMap_(u) || legacyStoreRoleMap_(u);
      people.push({ name: name, roles: map });
    });
  } catch (err) {}
  return people;
}

function snapshotStoreForName_(ctx, name, people) {
  var key = snapshotNameKey_(name);
  var i;
  for (i = 0; i < ctx.gms.length; i++) if (snapshotNameKey_(ctx.gms[i].name) === key) return ctx.gms[i].store;
  for (i = 0; i < ctx.gms.length; i++) if (snapshotSamePerson_(ctx.gms[i].name, name)) return ctx.gms[i].store;
  var found = [];
  (people || []).forEach(function (p) {
    if (!snapshotSamePerson_(p.name, name)) return;
    ctx.spec.stores.forEach(function (code) {
      if (p.roles[code] === 'gm' && found.indexOf(code) === -1) found.push(code);
    });
  });
  return found.length === 1 ? found[0] : '';
}

function snapshotStampCell_(value, tz) {
  if (recapIsDate_(value)) return isNaN(value.getTime()) ? '' : Utilities.formatDate(value, tz, 'yyyy-MM-dd HH:mm:ss');
  if (typeof value === 'number' && value > 20000) {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(value * 86400) * 1000).toISOString().slice(0, 19).replace('T', ' ');
  }
  var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(String(value == null ? '' : value).trim());
  if (!m) return '';
  function two(v) { return ('0' + (v || '0')).slice(-2); }
  return m[3] + '-' + two(m[1]) + '-' + two(m[2]) + ' ' + two(m[4]) + ':' + two(m[5]) + ':' + two(m[6]);
}

function snapshotCellText_(value) {
  if (value == null) return '';
  if (recapIsDate_(value)) return Utilities.formatDate(value, 'America/Chicago', 'yyyy-MM-dd');
  var text = String(value).replace(/\r\n/g, '\n');
  if (text.charAt(0) === "'") text = text.slice(1);
  return text.trim();
}

function snapshotNotes_(ctx) {
  var count = ctx.values.length - 1;
  if (count < 1) return [];
  try {
    var range = ctx.sheet.getRange(2, 1, count, 1);
    if (!range.getNotes) return [];
    return range.getNotes().map(function (r) { return String(r[0] || ''); });
  } catch (err) {
    return [];
  }
}

function snapshotRows_(ctx, people) {
  var notes = snapshotNotes_(ctx);
  var out = [];
  for (var r = 1; r < ctx.values.length; r++) {
    var row = ctx.values[r];
    var name = snapshotCellText_(row[1]);
    var week = recapDateCell_(row[2], ctx.tz);
    if (!name || !recapUtc_(week)) continue;
    var note = notes[r - 1] || '';
    var store = '';
    if (note.indexOf(SNAPSHOT_NOTE_PREFIX_) === 0) {
      var tagged = note.slice(SNAPSHOT_NOTE_PREFIX_.length).split(/\s/)[0];
      if (ctx.spec.stores.indexOf(tagged) !== -1) store = tagged;
    }
    if (!store) store = snapshotStoreForName_(ctx, name, people);
    var scores = {};
    var answers = {};
    ctx.spec.columns.forEach(function (key, i) {
      if (ctx.spec.ratings.indexOf(key) !== -1) {
        var n = recapNumber_(row[i]);
        scores[key] = n != null && n >= 1 && n <= 10 ? n : null;
      } else if (ctx.spec.required.indexOf(key) !== -1 || ctx.spec.optional.indexOf(key) !== -1) {
        answers[key] = snapshotCellText_(row[i]);
      }
    });
    out.push({ brand: ctx.brand, store: store, name: name, weekEnding: week, submittedAt: snapshotStampCell_(row[0], ctx.tz), scores: scores, answers: answers });
  }
  snapshotInferStores_(ctx, out);
  return out;
}

// Older names that are no longer in the Store / GM table belong to whichever
// store was left open in the weeks they submitted.
function snapshotInferStores_(ctx, rows) {
  var taken = {};
  rows.forEach(function (row) {
    if (!row.store) return;
    var week = snapshotSnapWeek_(ctx.brand, row.weekEnding);
    taken[week] = taken[week] || {};
    taken[week][row.store] = true;
  });
  var votes = {};
  rows.forEach(function (row) {
    if (row.store) return;
    var key = snapshotNameKey_(row.name);
    var week = snapshotSnapWeek_(ctx.brand, row.weekEnding);
    var open = ctx.spec.stores.filter(function (code) { return !(taken[week] && taken[week][code]); });
    votes[key] = votes[key] || {};
    if (open.length === 1) votes[key][open[0]] = true;
  });
  rows.forEach(function (row) {
    if (row.store) return;
    var picks = Object.keys(votes[snapshotNameKey_(row.name)] || {});
    if (picks.length !== 1) return;
    var week = snapshotSnapWeek_(ctx.brand, row.weekEnding);
    if (taken[week] && taken[week][picks[0]]) return;
    row.store = picks[0];
  });
}

// What gets written in "My Name". The overview sheet looks rows up by the GM
// name in its Store / GM table, so the same person keeps that spelling.
function snapshotSheetName_(ctx, user, store) {
  var name = snapshotUserName_(user);
  for (var i = 0; i < ctx.gms.length; i++) {
    if (ctx.gms[i].store === store && snapshotSamePerson_(ctx.gms[i].name, name)) return ctx.gms[i].name;
  }
  return name;
}

function getSnapshotForm_(body, user) {
  var stores = snapshotStores_(user);
  if (!stores.length) throw fail_('Store Snapshot is for Senior Management.', 'forbidden');
  var people = snapshotPeople_();
  var existing = [];
  var names = {};
  var unavailable = {};
  snapshotBrandsFor_(stores).forEach(function (brandId) {
    var mine = SNAPSHOT_BRANDS_[brandId].stores.filter(function (c) { return stores.indexOf(c) !== -1; });
    var ctx;
    try {
      ctx = snapshotBook_(brandId);
    } catch (err) {
      mine.forEach(function (c) { unavailable[c] = err.message; });
      return;
    }
    mine.forEach(function (c) { names[c] = snapshotSheetName_(ctx, user, c); });
    var cutoff = recapShift_(recapToday_(), -120);
    snapshotRows_(ctx, people).forEach(function (row) {
      if (mine.indexOf(row.store) !== -1 && row.weekEnding >= cutoff) {
        existing.push({ store: row.store, weekEnding: row.weekEnding, submittedAt: row.submittedAt, name: row.name });
      }
    });
  });
  return { ok: true, stores: stores, resultStores: snapshotResultStores_(user), name: snapshotUserName_(user), sheetNames: names, today: recapToday_(), existing: existing, unavailable: unavailable };
}

function getSnapshotResults_(body, user) {
  var stores = snapshotResultStores_(user);
  if (!stores.length) throw fail_('Store Snapshot results are for Admins and Senior Management.', 'forbidden');
  var people = snapshotPeople_();
  var responses = [];
  var unavailable = {};
  snapshotBrandsFor_(stores).forEach(function (brandId) {
    var spec = SNAPSHOT_BRANDS_[brandId];
    var mine = spec.stores.filter(function (c) { return stores.indexOf(c) !== -1; });
    var ctx;
    try {
      ctx = snapshotBook_(brandId);
    } catch (err) {
      mine.forEach(function (c) { unavailable[c] = err.message; });
      return;
    }
    var wholeBrand = mine.length === spec.stores.length;
    snapshotRows_(ctx, people).forEach(function (row) {
      if (mine.indexOf(row.store) !== -1 || (!row.store && wholeBrand)) responses.push(row);
    });
  });
  return { ok: true, stores: stores, today: recapToday_(), responses: responses, unavailable: unavailable };
}

function snapshotCell_(text) {
  var value = String(text == null ? '' : text);
  return value ? "'" + value : '';
}

function submitSnapshot_(body, user) {
  var stores = snapshotStores_(user);
  if (!stores.length) throw fail_('Store Snapshot is for Senior Management.', 'forbidden');
  var store = String(body.store || '').toUpperCase().trim();
  if (!store && stores.length === 1) store = stores[0];
  var brandId = snapshotBrandOf_(store);
  if (!brandId) throw fail_('Pick a store.', 'bad-request');
  if (stores.indexOf(store) === -1) throw fail_('Your account cannot submit a Store Snapshot for ' + store + '.', 'forbidden');
  var spec = SNAPSHOT_BRANDS_[brandId];
  var week = String(body.weekEnding || '').trim();
  if (!recapUtc_(week)) throw fail_('Pick the Week Ending date.', 'bad-request');
  if (recapWeekday_(week) !== spec.weekDay) throw fail_('Week Ending must be a ' + spec.weekDayName + '.', 'bad-request');
  if (week > recapToday_()) throw fail_("Week Ending can't be in the future.", 'bad-request');
  if (!snapshotUserName_(user)) throw fail_('Your account has no name. Ask an admin to add one.', 'bad-request');

  var scoresIn = body.scores && typeof body.scores === 'object' ? body.scores : {};
  var answersIn = body.answers && typeof body.answers === 'object' ? body.answers : {};
  var cells = {};
  spec.ratings.forEach(function (key) {
    var n = recapNumber_(scoresIn[key]);
    if (n == null || Math.floor(n) !== n || n < 1 || n > 10) throw fail_('Rate every area from 1 to 10.', 'bad-request');
    cells[key] = n;
  });
  spec.required.concat(spec.optional).forEach(function (key) {
    var text = recapText_(answersIn[key]);
    if (!text && spec.required.indexOf(key) !== -1) throw fail_('Fill in Exceeded, Underperformed, and Commitment.', 'bad-request');
    if (text.length > SNAPSHOT_TEXT_LIMIT_) throw fail_('Keep each answer under ' + SNAPSHOT_TEXT_LIMIT_ + ' characters.', 'bad-request');
    cells[key] = snapshotCell_(text);
  });

  var ctx = snapshotBook_(brandId);
  var name = snapshotSheetName_(ctx, user, store);
  var duplicate = snapshotRows_(ctx, snapshotPeople_()).filter(function (row) {
    return row.store === store && snapshotSnapWeek_(brandId, row.weekEnding) === week;
  })[0];
  if (duplicate && body.allowDuplicate !== true) {
    throw fail_(store + ' already has a Store Snapshot for that week.', 'snapshot-duplicate');
  }

  var p = week.split('-').map(Number);
  cells.timestamp = tuesdayTimestamp_(ctx.book);
  cells.name = snapshotCell_(name);
  cells.weekEnding = p[1] + '/' + p[2] + '/' + p[0];
  cells.email = '';
  var row = spec.columns.map(function (key) { return cells[key] == null ? '' : cells[key]; });
  try {
    ctx.sheet.appendRow(row);
  } catch (err) {
    throw fail_('The app could not save to the ' + spec.label + ' Store Snapshot sheet. Ask an admin to share it with the app account as an Editor.', 'snapshot-sheet-access');
  }
  // The sheet has no store column. A note on the timestamp remembers which store this row is for.
  try {
    var cell = ctx.sheet.getRange(ctx.sheet.getLastRow(), 1);
    if (cell.setNote) cell.setNote(SNAPSHOT_NOTE_PREFIX_ + store);
  } catch (err) {}
  return { ok: true, store: store, weekEnding: week, name: name, submittedAt: snapshotStampCell_(cells.timestamp, ctx.tz) };
}
