/**
 * Gmail ingestion for Pizza Ranch request forms and brand newsletters.
 * Time-driven triggers call ingestEmailInbox and hideExpiredNews.
 * Run installEmailIngestTriggers once from the Apps Script editor after
 * authorizing Gmail.
 */

var EMAIL_PROCESSED_LABEL_ = 'B6/Processed';
var EMAIL_REJECTED_LABEL_ = 'B6/Rejected';
var EMAIL_REQUEST_QUERY_ = '(subject:"Donation / Sponsorship Request Form Submission" OR subject:"Fundraiser Request Form Submission" OR subject:"Catering Request Form Submission") -label:B6/Processed -label:B6/Rejected';
var EMAIL_NEWS_QUERY_ = '(subject:"Weekly Buzz" OR subject:"Pizza Ranch News") -label:B6/Processed -label:B6/Rejected';
var NEWS_VISIBLE_KEY_ = 'newsVisibleToManagers';
var NEWS_LIFETIME_KEY_ = 'newsDefaultLifetimeWeeks';
var NEWS_ARTICLES_SHEET_ = 'NewsArticles';
var NEWS_READS_SHEET_ = 'NewsReads';
var NEWS_EXPIRED_SHEET_ = 'NewsExpired';
var EMAIL_LOG_SHEET_ = 'EmailIngestLog';
var NEWS_ARTICLE_HEADERS_ = [
  'articleId', 'brand', 'title', 'bodyText', 'issueDate', 'expiresAt', 'expirySource', 'expiryReviewedAt',
  'titleKey', 'html', 'textHash', 'firstSeenAt', 'lastSeenAt', 'hidden', 'deleted',
  'expired', 'sourceMessageId', 'sourceStores', 'updatedAt'
];
var NEWS_READ_HEADERS_ = ['articleId', 'email', 'name', 'readAt'];
var NEWS_EXPIRED_HEADERS_ = ['brand', 'titleKey', 'textHash', 'expiredAt', 'reason'];
var EMAIL_LOG_HEADERS_ = ['messageId', 'kind', 'processedAt', 'result'];

function newsVisibleToManagers_() {
  try {
    var row = findAppSettingRow_(NEWS_VISIBLE_KEY_);
    if (!row) return false;
    return isTruthyActive_(row.value);
  } catch (err) {
    return false;
  }
}

function newsDefaultLifetimeWeeks_() {
  try {
    var row = findAppSettingRow_(NEWS_LIFETIME_KEY_);
    var n = row ? Number(row.value) : NEWS_DEFAULT_WEEKS_;
    if (!n || n < 1 || n > 52) return NEWS_DEFAULT_WEEKS_;
    return n;
  } catch (err) {
    return NEWS_DEFAULT_WEEKS_;
  }
}

function userIsManagerPlus_(user) {
  if (!user) return false;
  if (isAdmin_(user)) return true;
  var stores = [];
  try { stores = listMyStores_(user); } catch (err) { stores = []; }
  for (var i = 0; i < stores.length; i++) {
    var role = String(stores[i].role || '').toLowerCase();
    if (role === 'manager' || role === 'gm' || role === 'admin') return true;
  }
  return false;
}

function userHasBrandRole_(user, brand, roles) {
  if (!user) return false;
  var stores = [];
  try { stores = listMyStores_(user); } catch (err) { stores = []; }
  for (var i = 0; i < stores.length; i++) {
    var role = String(stores[i].role || '').toLowerCase();
    if (roles.indexOf(role) === -1) continue;
    var code = String(stores[i].code || '').toUpperCase();
    if (brand === 'ranch' && RANCH_STORES.indexOf(code) !== -1) return true;
    if (brand === 'ziggis' && ZIGGIS_STORES.indexOf(code) !== -1) return true;
  }
  return false;
}

function userNewsBrands_(user) {
  if (!user) return [];
  if (isAdmin_(user)) return ['ranch', 'ziggis'];
  var brands = [];
  if (userHasBrandRole_(user, 'ranch', ['manager', 'gm'])) brands.push('ranch');
  if (userHasBrandRole_(user, 'ziggis', ['manager', 'gm'])) brands.push('ziggis');
  return brands;
}

function userCanSeeNews_(user) {
  if (!user) return false;
  if (isAdmin_(user)) return true;
  if (!newsVisibleToManagers_()) return false;
  return userNewsBrands_(user).length > 0;
}

function newsAccessPayload_(user) {
  return {
    canSeeNews: userCanSeeNews_(user),
    newsVisibleToManagers: newsVisibleToManagers_(),
    newsDefaultLifetimeWeeks: newsDefaultLifetimeWeeks_(),
    newsBrands: userNewsBrands_(user),
    newsAdmin: isAdmin_(user)
  };
}

function ensureNewsSheets_() {
  ensureCertSheet_(NEWS_ARTICLES_SHEET_, NEWS_ARTICLE_HEADERS_);
  ensureCertSheet_(NEWS_READS_SHEET_, NEWS_READ_HEADERS_);
  ensureCertSheet_(NEWS_EXPIRED_SHEET_, NEWS_EXPIRED_HEADERS_);
  ensureCertSheet_(EMAIL_LOG_SHEET_, EMAIL_LOG_HEADERS_);
  ensureLogSheet_('AppSettings', APP_SETTINGS_HEADERS);
}

function newsArticleRows_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(NEWS_ARTICLES_SHEET_);
  if (!sheet) return [];
  return rowsToObjects_(sheet);
}

function newsReadRows_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(NEWS_READS_SHEET_);
  if (!sheet) return [];
  return rowsToObjects_(sheet);
}

function newsExpiredRows_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(NEWS_EXPIRED_SHEET_);
  if (!sheet) return [];
  return rowsToObjects_(sheet);
}

function emailAlreadyProcessed_(messageId) {
  var id = String(messageId || '').trim();
  if (!id) return false;
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(EMAIL_LOG_SHEET_);
  if (!sheet) return false;
  var rows = rowsToObjects_(sheet);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].messageId) === id) return true;
  }
  return false;
}

function latestEmailLogByMessage_() {
  var latest = {};
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(EMAIL_LOG_SHEET_);
  if (!sheet) return latest;
  rowsToObjects_(sheet).forEach(function (row) {
    var id = String(row.messageId || '').trim();
    if (id) latest[id] = row;
  });
  return latest;
}

function emailLogIsRejected_(messageId) {
  var row = latestEmailLogByMessage_()[String(messageId || '').trim()];
  return !!(row && String(row.kind || '') === 'rejected');
}

function existingRequestTodoId_(messageId) {
  var id = String(messageId || '').trim();
  if (!id) return '';
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Todos');
  if (!sheet) return '';
  var rows = rowsToObjects_(sheet);
  for (var i = 0; i < rows.length; i++) {
    var kind = String(rows[i].kind || '');
    if ((kind === 'request' || kind === 'request_review') && String(rows[i].questionId || '') === id) {
      return String(rows[i].todoId || '');
    }
  }
  return '';
}

function markEmailProcessed_(messageId, kind, result) {
  ensureNewsSheets_();
  appendRowByHeaders_(getSheet_(EMAIL_LOG_SHEET_), {
    messageId: String(messageId || ''),
    kind: String(kind || ''),
    processedAt: now_().toISOString(),
    result: String(result || '')
  });
}

function findNewsByTitle_(brand, titleKey) {
  var rows = newsArticleRows_();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].brand) === String(brand) && String(rows[i].titleKey) === String(titleKey)) return rows[i];
  }
  return null;
}

function newsTitleExpired_(brand, titleKey) {
  var rows = newsExpiredRows_();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].brand) === String(brand) && String(rows[i].titleKey) === String(titleKey)) return true;
  }
  var article = findNewsByTitle_(brand, titleKey);
  return !!(article && (isTruthyActive_(article.expired) || isTruthyActive_(article.deleted)));
}

function clipNewsHtml_(html) {
  var s = String(html || '');
  if (s.length > NEWS_CELL_MAX_) return s.slice(0, NEWS_CELL_MAX_);
  return s;
}

function newsExpiresAt_(row) {
  return String((row && (row.expiresAt || row.expiresOn)) || '');
}

function newsExpiryLocked_(row) {
  var source = String(row && row.expirySource || '').toLowerCase();
  return source === 'reviewed' || source === 'admin';
}

function clipNewsBodyText_(article) {
  var text = '';
  if (article && article.html) text = stripTags_(article.html);
  if (!text && article && article.text) text = String(article.text);
  if (text.length > NEWS_CELL_MAX_) text = text.slice(0, NEWS_CELL_MAX_);
  return text;
}

function nextNewsExpiry_(existing, article, today) {
  if (existing && newsExpiryLocked_(existing)) {
    return {
      expiresAt: newsExpiresAt_(existing),
      expirySource: String(existing.expirySource || ''),
      expiryReviewedAt: existing.expiryReviewedAt || ''
    };
  }
  var ruleDate = article && article.expiresOn ? String(article.expiresOn) : '';
  return {
    expiresAt: ruleDate || defaultNewsExpiry_(today, newsDefaultLifetimeWeeks_()),
    expirySource: ruleDate ? 'rule' : 'default',
    expiryReviewedAt: ''
  };
}

function userIsSeniorManagement_(user) {
  if (!user || isAdmin_(user)) return false;
  var stores = [];
  try { stores = listMyStores_(user); } catch (err) { stores = []; }
  for (var i = 0; i < stores.length; i++) {
    if (String(stores[i].role || '').toLowerCase() === 'gm') return true;
  }
  return String(user.role || '').toLowerCase() === 'gm';
}

function userCanSeeNewsReadReport_(user, brand) {
  if (!user) return false;
  if (isAdmin_(user)) return true;
  var stores = [];
  try { stores = listMyStores_(user); } catch (err) { stores = []; }
  for (var i = 0; i < stores.length; i++) {
    if (String(stores[i].role || '').toLowerCase() !== 'gm') continue;
    var code = String(stores[i].code || '').toUpperCase();
    if (brand === 'ranch' && RANCH_STORES.indexOf(code) !== -1) return true;
    if (brand === 'ziggis' && ZIGGIS_STORES.indexOf(code) !== -1) return true;
  }
  return false;
}

function newsReadersForBrand_(brand) {
  return listUsers().filter(function (person) {
    if (!isTruthyActive_(person.active) || isAdmin_(person)) return false;
    var stores = [];
    try { stores = listMyStores_(person); } catch (err) { stores = []; }
    for (var i = 0; i < stores.length; i++) {
      var role = String(stores[i].role || '').toLowerCase();
      if (role !== 'manager' && role !== 'gm') continue;
      var code = String(stores[i].code || '').toUpperCase();
      if (brand === 'ranch' && RANCH_STORES.indexOf(code) !== -1) return true;
      if (brand === 'ziggis' && ZIGGIS_STORES.indexOf(code) !== -1) return true;
    }
    return false;
  });
}

function eligibleNewsManagers_(brand) {
  return newsReadersForBrand_(brand);
}

function createNewsReadTodos_(article) {
  if (!newsVisibleToManagers_()) return 0;
  if (!article || isTruthyActive_(article.hidden) || isTruthyActive_(article.deleted) || isTruthyActive_(article.expired)) return 0;
  ensureNamedColumns_('Todos', TODO_MARKER_COLUMNS.concat(TODO_CREATED_COLUMNS));
  var created = 0;
  var due = newsExpiresAt_(article) || defaultNewsExpiry_(calendarTodayParts_().key, newsDefaultLifetimeWeeks_());
  newsReadersForBrand_(article.brand).forEach(function (person) {
    var email = String(person.email || '').trim();
    if (!email) return;
    var alreadyRead = newsReadRows_().some(function (row) {
      return String(row.articleId) === String(article.articleId) &&
        normalizeEmailKey_(row.email) === normalizeEmailKey_(email);
    });
    if (alreadyRead) return;
    var existingOpen = rowsToObjects_(getSheet_('Todos')).some(function (todo) {
      return String(todo.kind || '') === 'news_read' &&
        String(todo.questionId || '') === String(article.articleId) &&
        normalizeEmailKey_(todo.assignedTo) === normalizeEmailKey_(email) &&
        !isClosedTodoStatus_(todo.status);
    });
    if (existingOpen) return;
    var store = '';
    var stores = listMyStores_(person);
    for (var i = 0; i < stores.length; i++) {
      var code = stores[i].code;
      if (article.brand === 'ranch' && RANCH_STORES.indexOf(code) !== -1) { store = code; break; }
      if (article.brand === 'ziggis' && ZIGGIS_STORES.indexOf(code) !== -1) { store = code; break; }
    }
    appendRowByHeaders_(getSheet_('Todos'), {
      todoId: Utilities.getUuid(),
      auditId: '',
      questionId: article.articleId,
      title: 'Read: ' + String(article.title || '').slice(0, 130),
      details: 'Open News and mark this article read.',
      assignedTo: email,
      assignedBy: 'news',
      store: store,
      dueDate: due,
      due_date_locked: false,
      status: 'todo',
      mediaUrls: '',
      createdAt: now_().toISOString(),
      created_by: 'news',
      created_by_name: 'News',
      completedAt: '',
      lastDueDateChange: '',
      kind: 'news_read'
    });
    created++;
  });
  return created;
}

function closeNewsReadTodos_(articleId, reason) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Todos');
  if (!sheet) return;
  var info = sheetIndex_(sheet);
  if (info.map.todoId == null) return;
  for (var i = 1; i < info.data.length; i++) {
    var kind = info.map.kind != null ? String(info.data[i][info.map.kind] || '') : '';
    var qid = info.map.questionId != null ? String(info.data[i][info.map.questionId] || '') : '';
    if (kind !== 'news_read' || qid !== String(articleId)) continue;
    if (isClosedTodoStatus_(info.data[i][info.map.status])) continue;
    writeCell_(info, i, 'status', 'complete');
    if (info.map.completedAt != null) writeCell_(info, i, 'completedAt', now_().toISOString());
    if (info.map.cantDoReason != null && reason) writeCell_(info, i, 'cantDoReason', '');
  }
}

function completeNewsReadTodoForUser_(articleId, user) {
  var email = normalizeEmailKey_(user && user.email);
  var todos = rowsToObjects_(getSheet_('Todos'));
  todos.forEach(function (todo) {
    if (String(todo.kind || '') !== 'news_read') return;
    if (String(todo.questionId || '') !== String(articleId)) return;
    if (normalizeEmailKey_(todo.assignedTo) !== email) return;
    if (isClosedTodoStatus_(todo.status)) return;
    setTodoFieldById_(todo.todoId, 'status', 'complete');
    setTodoFieldById_(todo.todoId, 'completedAt', now_().toISOString());
  });
}

function upsertNewsArticle_(brand, article, issueDate, messageId, sourceStores) {
  ensureNewsSheets_();
  if (newsTitleExpired_(brand, article.titleKey)) return { action: 'skip-expired' };
  var existing = findNewsByTitle_(brand, article.titleKey);
  var decision = newsDedupeDecision_(existing, { hash: article.hash });
  var today = calendarTodayParts_().key;
  var expiry = nextNewsExpiry_(existing, article, today);
  var stores = brand === 'ranch' ? mergeNewsSourceStores_(existing && existing.sourceStores, sourceStores) : '';
  var bodyText = clipNewsBodyText_(article);
  if (decision.action === 'skip-unchanged') {
    writeSheetFields_(NEWS_ARTICLES_SHEET_, 'articleId', existing.articleId, {
      lastSeenAt: now_().toISOString(),
      issueDate: issueDate || existing.issueDate,
      bodyText: bodyText || existing.bodyText || '',
      expiresAt: expiry.expiresAt,
      expirySource: expiry.expirySource,
      expiryReviewedAt: expiry.expiryReviewedAt,
      sourceStores: stores || existing.sourceStores || '',
      updatedAt: now_().toISOString()
    });
    return { action: 'skip-unchanged', articleId: existing.articleId };
  }
  if (decision.action === 'update') {
    writeSheetFields_(NEWS_ARTICLES_SHEET_, 'articleId', existing.articleId, {
      title: article.title,
      bodyText: bodyText,
      html: clipNewsHtml_(article.html),
      textHash: article.hash,
      issueDate: issueDate || existing.issueDate,
      lastSeenAt: now_().toISOString(),
      expiresAt: expiry.expiresAt,
      expirySource: expiry.expirySource,
      expiryReviewedAt: expiry.expiryReviewedAt,
      hidden: existing.hidden || '',
      sourceMessageId: messageId || existing.sourceMessageId,
      sourceStores: stores || existing.sourceStores || '',
      updatedAt: now_().toISOString()
    });
    return { action: 'update', articleId: existing.articleId };
  }
  var id = Utilities.getUuid();
  appendRowByHeaders_(getSheet_(NEWS_ARTICLES_SHEET_), {
    articleId: id,
    brand: brand,
    title: article.title,
    bodyText: bodyText,
    titleKey: article.titleKey,
    html: clipNewsHtml_(article.html),
    textHash: article.hash,
    issueDate: issueDate || today,
    firstSeenAt: now_().toISOString(),
    lastSeenAt: now_().toISOString(),
    expiresAt: expiry.expiresAt,
    expirySource: expiry.expirySource,
    expiryReviewedAt: '',
    hidden: '',
    deleted: '',
    expired: '',
    sourceMessageId: messageId || '',
    sourceStores: stores,
    updatedAt: now_().toISOString()
  });
  createNewsReadTodos_(findNewsByTitle_(brand, article.titleKey));
  return { action: 'insert', articleId: id };
}

var REQUEST_ASSIGN_KEY_ = 'requestAssignees';
var REQUEST_STORES_ = ['WPR', 'CPR'];
var REQUEST_KINDS_ = [
  { kind: 'donation', label: 'Donation / Sponsorship' },
  { kind: 'fundraiser', label: 'Fundraiser' },
  { kind: 'catering', label: 'Catering' }
];

function requestStoreLevel_(user, store) {
  if (!user) return '';
  var map = explicitStoreRoleMap_(user) || legacyStoreRoleMap_(user);
  return String((map && map[store]) || '').toLowerCase();
}

function requestPersonEligible_(person, store) {
  if (!person || !isTruthyActive_(person.active)) return false;
  var level = requestStoreLevel_(person, store);
  return level === 'manager' || level === 'gm';
}

function requestStoreGms_(store) {
  return listUsers().filter(function (person) {
    return isTruthyActive_(person.active) && requestStoreLevel_(person, store) === 'gm';
  });
}

function requestCandidates_(store) {
  return listUsers().filter(function (person) {
    return requestPersonEligible_(person, store);
  }).map(function (person) {
    var level = requestStoreLevel_(person, store);
    return {
      email: String(person.email || ''),
      name: String(person.name || ''),
      role: level,
      roleLabel: level === 'gm' ? 'Senior Management' : 'Manager',
      gm: level === 'gm'
    };
  }).sort(function (a, b) {
    return String(a.name || a.email).localeCompare(String(b.name || b.email));
  });
}

function readRequestAssigneeMap_() {
  var row = findAppSettingRow_(REQUEST_ASSIGN_KEY_);
  if (!row || !row.value) return {};
  try {
    var parsed = JSON.parse(String(row.value));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (err) {
    return {};
  }
}

function savedRequestEmails_(store, kind) {
  var map = readRequestAssigneeMap_();
  var storeMap = map[store] && typeof map[store] === 'object' ? map[store] : {};
  var list = storeMap[kind];
  if (!Array.isArray(list)) return [];
  return list.map(function (email) { return String(email || '').trim(); }).filter(Boolean);
}

function requestTodoAssignees_(store, kind) {
  var gms = requestStoreGms_(store);
  var chosen = [];
  savedRequestEmails_(store, kind).forEach(function (email) {
    var person = findUserByEmail_(email);
    if (!requestPersonEligible_(person, store)) return;
    var key = normalizeEmailKey_(person.email);
    if (chosen.indexOf(key) === -1) chosen.push(key);
  });
  var emails = [];
  chosen.forEach(function (key) {
    var person = findUserByEmail_(key);
    if (person && emails.indexOf(person.email) === -1) emails.push(String(person.email));
  });
  gms.forEach(function (person) {
    var email = String(person.email || '');
    if (email && emails.map(normalizeEmailKey_).indexOf(normalizeEmailKey_(email)) === -1) emails.push(email);
  });
  if (emails.length) return emails.join(',');
  if (!gms.length && !chosen.length) return '';
  return '';
}

function requestDueDateFromReceived_(receivedAt) {
  var start = receivedAt ? new Date(receivedAt) : now_();
  if (isNaN(start.getTime())) start = now_();
  var due = new Date(start.getTime() + 48 * 60 * 60 * 1000);
  return Utilities.formatDate(due, getScriptTimeZone_() || 'America/Chicago', 'yyyy-MM-dd');
}

function requestSettingsStoresFor_(user) {
  if (isAdmin_(user)) return REQUEST_STORES_.slice();
  return REQUEST_STORES_.filter(function (store) {
    return requestStoreLevel_(user, store) === 'gm';
  });
}

function requireRequestSettings_(user) {
  var stores = requestSettingsStoresFor_(user);
  if (!stores.length) throw fail_('Only Senior Management and admins can change store request assignments.', 'forbidden');
  return stores;
}

function getRequestAssignmentSettings_(user) {
  var stores = requireRequestSettings_(user);
  return {
    ok: true,
    stores: stores.map(function (store) {
      var candidates = requestCandidates_(store);
      return {
        code: store,
        gms: requestStoreGms_(store).map(function (person) {
          return { email: String(person.email || ''), name: String(person.name || '') };
        }),
        candidates: candidates,
        types: REQUEST_KINDS_.map(function (type) {
          var saved = savedRequestEmails_(store, type.kind).filter(function (email) {
            return candidates.some(function (person) {
              return normalizeEmailKey_(person.email) === normalizeEmailKey_(email) && !person.gm;
            });
          });
          return { kind: type.kind, label: type.label, assignees: saved };
        })
      };
    })
  };
}

function setRequestAssignmentSettings_(body, user) {
  var allowed = requireRequestSettings_(user);
  var incoming = body && body.stores && typeof body.stores === 'object' ? body.stores : null;
  if (!incoming) throw fail_('Choose store request assignments.', 'bad-request');
  var next = readRequestAssigneeMap_();
  Object.keys(incoming).forEach(function (store) {
    if (REQUEST_STORES_.indexOf(store) === -1) throw fail_('Unknown store.', 'bad-store');
    if (allowed.indexOf(store) === -1) throw fail_('You cannot change store requests for ' + store + '.', 'forbidden');
    var kinds = incoming[store] && typeof incoming[store] === 'object' ? incoming[store] : {};
    if (!next[store] || typeof next[store] !== 'object') next[store] = {};
    REQUEST_KINDS_.forEach(function (type) {
      if (!Object.prototype.hasOwnProperty.call(kinds, type.kind)) return;
      var raw = kinds[type.kind];
      if (!Array.isArray(raw)) throw fail_('Choose people for each request type.', 'bad-request');
      var emails = [];
      raw.forEach(function (email) {
        var person = findUserByEmail_(email);
        if (!requestPersonEligible_(person, store)) throw fail_('That person cannot be assigned store requests at ' + store + '.', 'bad-assignee');
        if (requestStoreLevel_(person, store) === 'gm') return;
        var key = normalizeEmailKey_(person.email);
        if (emails.map(normalizeEmailKey_).indexOf(key) === -1) emails.push(String(person.email));
      });
      next[store][type.kind] = emails;
    });
  });
  ensureLogSheet_('AppSettings', APP_SETTINGS_HEADERS);
  var fields = {
    value: JSON.stringify(next),
    updatedAt: now_().toISOString(),
    updatedBy: user && user.email ? String(user.email) : ''
  };
  if (findAppSettingRow_(REQUEST_ASSIGN_KEY_)) writeSheetFields_('AppSettings', 'key', REQUEST_ASSIGN_KEY_, fields);
  else {
    fields.key = REQUEST_ASSIGN_KEY_;
    appendRowByHeaders_(getSheet_('AppSettings'), fields);
  }
  return getRequestAssignmentSettings_(user);
}

function createRequestTodo_(parsed, messageId) {
  ensureNamedColumns_('Todos', TODO_MARKER_COLUMNS.concat(TODO_CREATED_COLUMNS));
  var existingId = existingRequestTodoId_(messageId);
  if (existingId) return existingId;
  var store = parsed.store || '';
  if (!store) store = 'WPR';
  var todoId = Utilities.getUuid();
  appendRowByHeaders_(getSheet_('Todos'), {
    todoId: todoId,
    auditId: '',
    questionId: String(messageId || ''),
    title: parsed.title,
    details: parsed.details,
    assignedTo: requestTodoAssignees_(store, parsed.kind),
    assignedBy: 'email',
    store: store,
    dueDate: requestDueDateFromReceived_(parsed.receivedAt),
    dueTime: defaultTodoDueTime_(parsed.receivedAt ? new Date(parsed.receivedAt) : null),
    due_date_locked: false,
    status: 'todo',
    mediaUrls: '',
    createdAt: now_().toISOString(),
    created_by: 'email',
    created_by_name: 'Store request email',
    completedAt: '',
    lastDueDateChange: '',
    kind: parsed.needsReview ? 'request_review' : 'request'
  });
  return todoId;
}

function gmailMessageToPayload_(message) {
  var date = message.getDate();
  return {
    id: message.getId(),
    from: message.getFrom(),
    to: message.getTo(),
    cc: message.getCc(),
    deliveredTo: '',
    subject: message.getSubject(),
    html: message.getBody(),
    text: message.getPlainBody(),
    date: date ? date.toISOString() : '',
    receivedKey: date ? Utilities.formatDate(date, Session.getScriptTimeZone() || 'America/Chicago', 'yyyy-MM-dd') : ''
  };
}

function processedLabel_() {
  var label = GmailApp.getUserLabelByName(EMAIL_PROCESSED_LABEL_);
  if (!label) label = GmailApp.createLabel(EMAIL_PROCESSED_LABEL_);
  return label;
}

function markGmailProcessed_(message) {
  try {
    var label = processedLabel_();
    message.getThread().addLabel(label);
  } catch (err) {}
}

function rejectedLabel_() {
  var label = GmailApp.getUserLabelByName(EMAIL_REJECTED_LABEL_);
  if (!label) label = GmailApp.createLabel(EMAIL_REJECTED_LABEL_);
  return label;
}

function markGmailRejected_(message) {
  try {
    message.getThread().addLabel(rejectedLabel_());
  } catch (err) {}
}

function requestSubjectMail_(payload) {
  return !!requestKindFromSubject_(payload && payload.subject);
}

function ingestOnePayload_(payload) {
  var messageId = String(payload.id || '');
  if (messageId && emailAlreadyProcessed_(messageId)) return { skipped: true, reason: 'duplicate' };
  var news = parseNewsEmail_(payload);
  if (!news.ignore) {
    var saved = 0;
    var sourceStores = news.brand === 'ranch' ? newsSourceStoresFromPayload_(payload) : [];
    var articles = news.articles || [];
    for (var n = 0; n < articles.length; n++) {
      if (typeof B6_TEST_NEWS_UPSERT_LIMIT === 'number' && B6_TEST_NEWS_UPSERT_LIMIT > 0 && saved >= B6_TEST_NEWS_UPSERT_LIMIT) {
        throw fail_('News import interrupted.', 'interrupted');
      }
      var upserted = upsertNewsArticle_(news.brand, articles[n], news.issueDate, messageId, sourceStores);
      if (upserted.action === 'insert' || upserted.action === 'update' || upserted.action === 'skip-unchanged') saved++;
    }
    if (messageId) markEmailProcessed_(messageId, 'news', 'articles:' + saved);
    return { kind: 'news', saved: saved };
  }
  var request = parseStoreRequestEmail_(payload);
  if (!request.ignore) {
    if (!request.store) {
      request.needsReview = true;
      request.title = 'Needs review: Store request';
      request.details = formatRequestDetails_(request).slice(0, 4000);
    }
    var todoId = createRequestTodo_(request, messageId);
    if (messageId) markEmailProcessed_(messageId, 'request', todoId);
    return { kind: 'request', todoId: todoId, store: request.store };
  }
  var reason = request.reason || news.reason || 'ignored';
  if (requestSubjectMail_(payload) && reason !== 'reply' && reason !== 'ezcater') {
    if (messageId) markEmailProcessed_(messageId, 'rejected', reason);
    return { kind: 'rejected', reason: reason };
  }
  if (messageId) markEmailProcessed_(messageId, 'ignored', reason);
  return { kind: 'ignored', reason: reason };
}

function searchGmailMessages_(query) {
  var threads = GmailApp.search(query, 0, 40);
  var messages = [];
  threads.forEach(function (thread) {
    thread.getMessages().forEach(function (message) {
      messages.push(message);
    });
  });
  return messages;
}

function ingestEmailInbox() {
  ensureNewsSheets_();
  var processed = 0;
  var queries = [EMAIL_REQUEST_QUERY_, EMAIL_NEWS_QUERY_];
  queries.forEach(function (query) {
    searchGmailMessages_(query).forEach(function (message) {
      var payload = gmailMessageToPayload_(message);
      if (emailAlreadyProcessed_(payload.id)) {
        markGmailProcessed_(message);
        return;
      }
      var result = ingestOnePayload_(payload);
      if (result && result.kind === 'rejected') markGmailRejected_(message);
      else markGmailProcessed_(message);
      processed++;
    });
  });
  hideExpiredNews();
  return 'Processed ' + processed + ' message(s).';
}

function hideExpiredNews() {
  ensureNewsSheets_();
  var today = calendarTodayParts_().key;
  var rows = newsArticleRows_();
  rows.forEach(function (row) {
    if (isTruthyActive_(row.expired) || isTruthyActive_(row.deleted)) return;
    var expires = newsExpiresAt_(row);
    if (!expires || expires > today) return;
    writeSheetFields_(NEWS_ARTICLES_SHEET_, 'articleId', row.articleId, {
      expired: 'true',
      hidden: 'true',
      updatedAt: now_().toISOString()
    });
    appendRowByHeaders_(getSheet_(NEWS_EXPIRED_SHEET_), {
      brand: row.brand,
      titleKey: row.titleKey,
      textHash: row.textHash,
      expiredAt: now_().toISOString(),
      reason: 'expired'
    });
    closeNewsReadTodos_(row.articleId, 'expired');
  });
  return 'Expired articles hidden.';
}

function installEmailIngestTriggers() {
  var handlers = ScriptApp.getProjectTriggers();
  handlers.forEach(function (tr) {
    var name = tr.getHandlerFunction();
    if (name === 'ingestEmailInbox' || name === 'hideExpiredNews') ScriptApp.deleteTrigger(tr);
  });
  ScriptApp.newTrigger('ingestEmailInbox').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('hideExpiredNews').timeBased().atHour(5).nearMinute(10).everyDays(1).create();
  return 'Email ingest trigger installed (every 15 minutes) and daily news expiry around 5:10am.';
}

function removeEmailIngestTriggers() {
  var handlers = ScriptApp.getProjectTriggers();
  var removed = 0;
  handlers.forEach(function (tr) {
    var name = tr.getHandlerFunction();
    if (name === 'ingestEmailInbox' || name === 'hideExpiredNews') {
      ScriptApp.deleteTrigger(tr);
      removed++;
    }
  });
  return 'Removed ' + removed + ' email ingest trigger(s).';
}

function threadStillHasRejected_(thread) {
  var messages = thread.getMessages();
  for (var i = 0; i < messages.length; i++) {
    if (emailLogIsRejected_(messages[i].getId())) return true;
  }
  return false;
}

function retryRejectedMessage_(payload) {
  var messageId = String(payload.id || '');
  if (!messageId || !emailLogIsRejected_(messageId)) return { skipped: true, reason: 'not-rejected' };
  var request = parseStoreRequestEmail_(payload);
  if (!request.ignore) {
    if (!request.store) {
      request.needsReview = true;
      request.title = 'Needs review: Store request';
      request.details = formatRequestDetails_(request).slice(0, 4000);
    }
    var todoId = createRequestTodo_(request, messageId);
    markEmailProcessed_(messageId, 'request', todoId);
    return { kind: 'request', todoId: todoId, store: request.store };
  }
  var reason = request.reason || 'ignored';
  markEmailProcessed_(messageId, 'rejected', reason);
  return { kind: 'rejected', reason: reason };
}

function reprocessRejectedEmails() {
  ensureNewsSheets_();
  var label = GmailApp.getUserLabelByName(EMAIL_REJECTED_LABEL_);
  if (!label) return 'No rejected mail.';
  var threads = GmailApp.search('label:B6/Rejected', 0, 40);
  var again = 0;
  threads.forEach(function (thread) {
    thread.getMessages().forEach(function (message) {
      var messageId = String(message.getId() || '');
      if (!emailLogIsRejected_(messageId)) return;
      retryRejectedMessage_(gmailMessageToPayload_(message));
      again++;
    });
    if (!threadStillHasRejected_(thread)) thread.removeLabel(label);
  });
  return 'Reprocessed ' + again + ' rejected message(s).';
}

function authorizeGmail() {
  GmailApp.getInboxThreads(0, 1);
  processedLabel_();
  return 'Gmail access works.';
}

function listNews_(body, user) {
  if (!userCanSeeNews_(user)) throw fail_('News is not available for this account.', 'forbidden');
  if (!SCHEMA_READONLY_) ensureNewsSheets_();
  var brands = userNewsBrands_(user);
  var wantBrand = String(body && body.brand || '').toLowerCase();
  var reads = newsReadRows_();
  var myEmail = normalizeEmailKey_(user.email);
  var articles = newsArticleRows_().filter(function (row) {
    if (isTruthyActive_(row.deleted) || isTruthyActive_(row.expired)) return false;
    if (isTruthyActive_(row.hidden) && !isAdmin_(user)) return false;
    if (brands.indexOf(String(row.brand)) === -1) return false;
    if (wantBrand && wantBrand !== 'all' && String(row.brand) !== wantBrand) return false;
    return true;
  }).map(function (row) {
    var readers = reads.filter(function (item) { return String(item.articleId) === String(row.articleId); });
    var mine = readers.some(function (item) { return normalizeEmailKey_(item.email) === myEmail; });
    var unread = [];
    var readBy = [];
    var canSeeReadReport = userCanSeeNewsReadReport_(user, row.brand);
    if (canSeeReadReport) {
      newsReadersForBrand_(row.brand).forEach(function (person) {
        var key = normalizeEmailKey_(person.email);
        var entry = { name: String(person.name || person.email), email: String(person.email || '') };
        var has = readers.some(function (item) { return normalizeEmailKey_(item.email) === key; });
        if (has) readBy.push(entry);
        else unread.push(entry);
      });
    }
    return {
      articleId: String(row.articleId || ''),
      brand: String(row.brand || ''),
      title: String(row.title || ''),
      html: String(row.html || ''),
      issueDate: String(row.issueDate || ''),
      expiresAt: newsExpiresAt_(row),
      expiresOn: newsExpiresAt_(row),
      expirySource: String(row.expirySource || ''),
      expiryReviewedAt: String(row.expiryReviewedAt || ''),
      bodyText: String(row.bodyText || ''),
      lastSeenAt: String(row.lastSeenAt || ''),
      sourceStores: String(row.sourceStores || ''),
      hidden: isTruthyActive_(row.hidden),
      read: mine,
      canSeeReadReport: canSeeReadReport,
      readBy: readBy,
      unread: unread
    };
  });
  articles.sort(function (a, b) {
    return String(b.issueDate || b.lastSeenAt).localeCompare(String(a.issueDate || a.lastSeenAt));
  });
  return {
    ok: true,
    articles: articles,
    brands: brands,
    admin: isAdmin_(user),
    newsVisibleToManagers: newsVisibleToManagers_(),
    newsDefaultLifetimeWeeks: newsDefaultLifetimeWeeks_(),
    canSeeReadReport: isAdmin_(user) || userIsSeniorManagement_(user)
  };
}

function markNewsRead_(body, user) {
  if (!userCanSeeNews_(user)) throw fail_('News is not available for this account.', 'forbidden');
  ensureNewsSheets_();
  var id = String(body && body.articleId || '').trim();
  if (!id) throw fail_('Article id is required.', 'bad-request');
  var already = newsReadRows_().some(function (row) {
    return String(row.articleId) === id && normalizeEmailKey_(row.email) === normalizeEmailKey_(user.email);
  });
  if (!already) {
    appendRowByHeaders_(getSheet_(NEWS_READS_SHEET_), {
      articleId: id,
      email: String(user.email || ''),
      name: String(user.name || ''),
      readAt: now_().toISOString()
    });
  }
  completeNewsReadTodoForUser_(id, user);
  return listNews_(body, user);
}

function hideNewsArticle_(body, user) {
  requireAdmin_(user);
  ensureNewsSheets_();
  var id = String(body && body.articleId || '').trim();
  writeSheetFields_(NEWS_ARTICLES_SHEET_, 'articleId', id, { hidden: 'true', updatedAt: now_().toISOString() });
  closeNewsReadTodos_(id, 'hidden');
  return listNews_(body, user);
}

function deleteNewsArticle_(body, user) {
  requireAdmin_(user);
  ensureNewsSheets_();
  var id = String(body && body.articleId || '').trim();
  var row = newsArticleRows_().filter(function (item) { return String(item.articleId) === id; })[0];
  if (!row) throw fail_('Article not found.', 'not-found');
  writeSheetFields_(NEWS_ARTICLES_SHEET_, 'articleId', id, {
    deleted: 'true',
    hidden: 'true',
    expired: 'true',
    updatedAt: now_().toISOString()
  });
  appendRowByHeaders_(getSheet_(NEWS_EXPIRED_SHEET_), {
    brand: row.brand,
    titleKey: row.titleKey,
    textHash: row.textHash,
    expiredAt: now_().toISOString(),
    reason: 'deleted'
  });
  closeNewsReadTodos_(id, 'deleted');
  return listNews_(body, user);
}

function updateNewsExpiry_(body, user) {
  requireAdmin_(user);
  ensureNewsSheets_();
  var id = String(body && body.articleId || '').trim();
  var expires = String((body && (body.expiresAt || body.expiresOn)) || '').trim();
  if (expires && !/^\d{4}-\d{2}-\d{2}$/.test(expires)) throw fail_('Use a date like 2027-01-31.', 'bad-request');
  writeSheetFields_(NEWS_ARTICLES_SHEET_, 'articleId', id, {
    expiresAt: expires,
    expirySource: expires ? 'admin' : 'default',
    expiryReviewedAt: '',
    updatedAt: now_().toISOString()
  });
  return listNews_(body, user);
}

function getNewsSettings_(user) {
  requireAdmin_(user);
  return {
    ok: true,
    newsVisibleToManagers: newsVisibleToManagers_(),
    newsDefaultLifetimeWeeks: newsDefaultLifetimeWeeks_()
  };
}

function setNewsSettings_(body, user) {
  requireAdmin_(user);
  ensureNewsSheets_();
  if (body && Object.prototype.hasOwnProperty.call(body, 'newsVisibleToManagers')) {
    var enabled = !!(body.newsVisibleToManagers === true || String(body.newsVisibleToManagers).toLowerCase() === 'true');
    var fields = {
      value: enabled ? 'true' : 'false',
      updatedAt: now_().toISOString(),
      updatedBy: user && user.email ? String(user.email) : ''
    };
    var wasOn = newsVisibleToManagers_();
    if (findAppSettingRow_(NEWS_VISIBLE_KEY_)) writeSheetFields_('AppSettings', 'key', NEWS_VISIBLE_KEY_, fields);
    else {
      fields.key = NEWS_VISIBLE_KEY_;
      appendRowByHeaders_(getSheet_('AppSettings'), fields);
    }
    if (enabled && !wasOn) {
      newsArticleRows_().forEach(function (row) {
        if (!isTruthyActive_(row.hidden) && !isTruthyActive_(row.deleted) && !isTruthyActive_(row.expired)) {
          createNewsReadTodos_(row);
        }
      });
    } else if (!enabled) {
      newsArticleRows_().forEach(function (row) { closeNewsReadTodos_(row.articleId, 'hidden-feature'); });
    }
  }
  if (body && body.newsDefaultLifetimeWeeks != null && body.newsDefaultLifetimeWeeks !== '') {
    var weeks = Number(body.newsDefaultLifetimeWeeks);
    if (!weeks || weeks < 1 || weeks > 52) throw fail_('Default lifetime must be between 1 and 52 weeks.', 'bad-request');
    var life = {
      value: String(Math.round(weeks)),
      updatedAt: now_().toISOString(),
      updatedBy: user && user.email ? String(user.email) : ''
    };
    if (findAppSettingRow_(NEWS_LIFETIME_KEY_)) writeSheetFields_('AppSettings', 'key', NEWS_LIFETIME_KEY_, life);
    else {
      life.key = NEWS_LIFETIME_KEY_;
      appendRowByHeaders_(getSheet_('AppSettings'), life);
    }
  }
  return getNewsSettings_(user);
}

function ingestEmailPayloadForTests_(payload) {
  ensureNewsSheets_();
  return ingestOnePayload_(payload || {});
}
