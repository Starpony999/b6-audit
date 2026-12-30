// Employee handbooks. Each brand points at one private PDF snapshot.
// Staff never receive a public Drive link. Reads return that snapshot after
// checking the session and brand. Google Docs are exported once, at save time.

var HANDBOOK_ACCOUNT_ = 'noreply.b6ranch@gmail.com';
var HANDBOOK_MAX_BYTES_ = 20 * 1024 * 1024;
var HANDBOOK_CHUNK_ = 4 * 1024 * 1024;
var HANDBOOK_UPLOAD_CHUNK_ = 3 * 1024 * 1024;
var HANDBOOK_UPLOAD_TTL_MS_ = 2 * 60 * 60 * 1000;
var HANDBOOK_SHARE_MESSAGE_ = 'The app could not open that file. Share the file or its Handbooks folder with the app\'s Google account, ' + HANDBOOK_ACCOUNT_ + ', as a Viewer. The file does not need to be public.';

function handbookKey_(brand) {
  return brand === 'ziggis' ? 'handbook.ziggis' : 'handbook.ranch';
}

function handbookUploadKey_(uploadId) {
  return 'handbook.upload.' + String(uploadId || '');
}

function normalizeHandbookBrand_(brand) {
  var value = String(brand || '').trim().toLowerCase();
  if (value === 'ziggis' || value === 'ziggi' || value === 'z') return 'ziggis';
  if (value === 'ranch' || value === 'pr' || value === 'pizza-ranch' || value === 'pizza ranch') return 'ranch';
  return '';
}

function handbookFileIdFromLink_(raw) {
  var text = String(raw || '').trim();
  if (!text) return '';
  var match = text.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (match) return match[1];
  match = text.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (match) return match[1];
  if (/^[a-zA-Z0-9_-]{16,}$/.test(text)) return text;
  return '';
}

function readHandbookRecord_(brand) {
  var row = findAppSettingRow_(handbookKey_(brand));
  if (!row || !row.value) return null;
  try {
    var parsed = JSON.parse(String(row.value));
    if (!parsed || !parsed.fileId) return null;
    return parsed;
  } catch (err) {
    return null;
  }
}

function publicHandbookInfo_(record) {
  if (!record || !record.fileId) return { ready: false };
  return {
    ready: true,
    label: String(record.label || ''),
    effectiveDate: String(record.effectiveDate || ''),
    source: String(record.source || ''),
    versionId: String(record.versionId || record.fileId || '')
  };
}

function handbookBrandsForUser_(user) {
  if (isAdmin_(user)) return ['ranch', 'ziggis'];
  var stores = [];
  try { stores = listMyStores_(user) || []; } catch (err) { stores = []; }
  var codes = stores.map(function (store) { return String(store && store.code || store || '').toUpperCase(); });
  var brands = [];
  if (codes.indexOf('WPR') !== -1 || codes.indexOf('CPR') !== -1) brands.push('ranch');
  if (codes.indexOf('WZ') !== -1 || codes.indexOf('SPZ') !== -1) brands.push('ziggis');
  return brands;
}

function handbookStatusFor_(user) {
  var out = {};
  handbookBrandsForUser_(user).forEach(function (brand) {
    out[brand] = publicHandbookInfo_(readHandbookRecord_(brand));
  });
  return out;
}

function requireHandbookBrand_(user, brand) {
  var id = normalizeHandbookBrand_(brand);
  if (!id) throw fail_('Pick Pizza Ranch or Ziggi\'s.', 'bad-brand');
  if (handbookBrandsForUser_(user).indexOf(id) === -1) {
    throw fail_('That handbook is for another brand.', 'forbidden');
  }
  return id;
}

function handbookMime_(file) {
  try { return String(file.getMimeType() || ''); } catch (err) { return ''; }
}

function handbookPdfBlob_(file) {
  var mime = handbookMime_(file);
  var googleDoc = mime === 'application/vnd.google-apps.document' || (typeof MimeType !== 'undefined' && mime === MimeType.GOOGLE_DOCS);
  var pdf = mime === 'application/pdf' || mime === 'application/x-pdf' || (typeof MimeType !== 'undefined' && mime === MimeType.PDF);
  if (googleDoc) {
    try {
      return file.getAs(MimeType.PDF);
    } catch (err) {
      throw fail_(HANDBOOK_SHARE_MESSAGE_, 'handbook-unreadable');
    }
  }
  if (!pdf) throw fail_('That Drive file is not a PDF or a Google Doc.', 'handbook-type');
  try {
    return file.getBlob();
  } catch (err) {
    throw fail_(HANDBOOK_SHARE_MESSAGE_, 'handbook-unreadable');
  }
}

function openHandbookFile_(fileId) {
  var file;
  try {
    file = DriveApp.getFileById(fileId);
  } catch (err) {
    throw fail_(HANDBOOK_SHARE_MESSAGE_, 'handbook-unreadable');
  }
  var mime = '';
  try { mime = String(file.getMimeType() || ''); } catch (err2) { mime = ''; }
  if (!mime) throw fail_(HANDBOOK_SHARE_MESSAGE_, 'handbook-unreadable');
  return file;
}

function handbookBytes_(blob) {
  var bytes = blob.getBytes();
  var size = bytes && bytes.length ? bytes.length : 0;
  if (!size) throw fail_('That handbook file is empty.', 'handbook-empty');
  if (size > HANDBOOK_MAX_BYTES_) throw fail_('That handbook is larger than 20 MB.', 'handbook-size');
  return bytes;
}

function handbookLooksLikePdf_(bytes) {
  if (!bytes || bytes.length < 5) return false;
  return String.fromCharCode(bytes[0] & 255, bytes[1] & 255, bytes[2] & 255, bytes[3] & 255) === '%PDF';
}

function handbookFolder_() {
  var name = 'B6 Employee Handbooks';
  var folders = DriveApp.getFoldersByName(name);
  if (folders && folders.hasNext()) return folders.next();
  return DriveApp.createFolder(name);
}

function saveHandbookRecord_(brand, record, user) {
  ensureLogSheet_('AppSettings', APP_SETTINGS_HEADERS);
  var fields = {
    value: JSON.stringify(record),
    updatedAt: now_().toISOString(),
    updatedBy: user && user.email ? String(user.email) : ''
  };
  if (findAppSettingRow_(handbookKey_(brand))) {
    writeSheetFields_('AppSettings', 'key', handbookKey_(brand), fields);
  } else {
    fields.key = handbookKey_(brand);
    appendRowByHeaders_(getSheet_('AppSettings'), fields);
  }
}

function savePrivatePdf_(bytes, name) {
  if (!handbookLooksLikePdf_(bytes)) throw fail_('That handbook is not a PDF.', 'handbook-type');
  if (bytes.length > HANDBOOK_MAX_BYTES_) throw fail_('That handbook is larger than 20 MB.', 'handbook-size');
  var blob = Utilities.newBlob(bytes, 'application/pdf', name || 'handbook.pdf');
  return handbookFolder_().createFile(blob);
}

function snapshotHandbookBytes_(file) {
  var bytes = handbookBytes_(handbookPdfBlob_(file));
  if (!handbookLooksLikePdf_(bytes)) throw fail_('That handbook is not a PDF.', 'handbook-type');
  return bytes;
}

function getHandbookStatus_(user) {
  return Object.assign({ ok: true }, handbookStatusFor_(user));
}

function getHandbookSettings_(user) {
  requireAdmin_(user);
  var status = {
    ranch: publicHandbookInfo_(readHandbookRecord_('ranch')),
    ziggis: publicHandbookInfo_(readHandbookRecord_('ziggis'))
  };
  ['ranch', 'ziggis'].forEach(function (brand) {
    var record = readHandbookRecord_(brand);
    if (record) {
      status[brand].fileId = record.fileId;
      status[brand].driveLink = record.driveLink || '';
    }
  });
  return Object.assign({ ok: true }, status);
}

function commitHandbook_(brand, record, user) {
  var previous = readHandbookRecord_(brand);
  try {
    saveHandbookRecord_(brand, record, user);
  } catch (err) {
    if (previous) saveHandbookRecord_(brand, previous, user);
    throw fail_('The handbook could not be saved. The previous version is still in place.', 'handbook-save');
  }
}

function setHandbook_(body, user) {
  requireAdmin_(user);
  var brand = normalizeHandbookBrand_(body && body.brand);
  if (!brand) throw fail_('Pick Pizza Ranch or Ziggi\'s.', 'bad-brand');
  var label = String(body && body.label || '').trim();
  var effectiveDate = String(body && body.effectiveDate || '').trim();
  if (!label) throw fail_('Add a version label, such as Pizza Ranch Team Member Handbook v2.6.', 'handbook-label');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) throw fail_('Add an effective date.', 'handbook-date');
  if (body && body.pdfBase64) throw fail_('Upload the PDF in parts.', 'handbook-upload');

  var driveLink = String(body && body.driveLink || '').trim();
  var sourceId = handbookFileIdFromLink_(driveLink);
  if (!sourceId) throw fail_('Paste a Google Drive link to the PDF or Google Doc, or upload a PDF.', 'handbook-link');
  var file = openHandbookFile_(sourceId);
  var bytes = snapshotHandbookBytes_(file);
  var created = savePrivatePdf_(bytes, brand + '-handbook.pdf');
  var next = {
    fileId: created.getId(),
    versionId: created.getId(),
    sourceFileId: sourceId,
    label: label,
    effectiveDate: effectiveDate,
    source: 'drive',
    driveLink: driveLink,
    updatedAt: now_().toISOString()
  };
  commitHandbook_(brand, next, user);
  return getHandbookSettings_(user);
}

function readUploadSession_(uploadId) {
  var row = findAppSettingRow_(handbookUploadKey_(uploadId));
  if (!row || !row.value) return null;
  try { return JSON.parse(String(row.value)); } catch (err) { return null; }
}

function writeUploadSession_(session, user) {
  ensureLogSheet_('AppSettings', APP_SETTINGS_HEADERS);
  var key = handbookUploadKey_(session.uploadId);
  var fields = {
    value: JSON.stringify(session),
    updatedAt: now_().toISOString(),
    updatedBy: user && user.email ? String(user.email) : ''
  };
  if (findAppSettingRow_(key)) writeSheetFields_('AppSettings', 'key', key, fields);
  else {
    fields.key = key;
    appendRowByHeaders_(getSheet_('AppSettings'), fields);
  }
}

function trashFileQuiet_(fileId) {
  try { DriveApp.getFileById(fileId).setTrashed(true); } catch (err) {}
}

function cleanupHandbookUploads_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('AppSettings');
  if (!sheet) return;
  var rows = rowsToObjects_(sheet);
  var now = Date.now();
  rows.forEach(function (row) {
    var key = String(row.key || '');
    if (key.indexOf('handbook.upload.') !== 0) return;
    var session;
    try { session = JSON.parse(String(row.value || '')); } catch (err) { session = null; }
    var created = session && session.createdAt ? Date.parse(session.createdAt) : 0;
    if (session && created && now - created < HANDBOOK_UPLOAD_TTL_MS_) return;
    if (session && session.chunks) {
      Object.keys(session.chunks).forEach(function (index) { trashFileQuiet_(session.chunks[index]); });
    }
    writeSheetFields_('AppSettings', 'key', key, { value: '', updatedAt: now_().toISOString() });
  });
}

function startHandbookUpload_(body, user) {
  requireAdmin_(user);
  cleanupHandbookUploads_();
  var brand = normalizeHandbookBrand_(body && body.brand);
  if (!brand) throw fail_('Pick Pizza Ranch or Ziggi\'s.', 'bad-brand');
  var size = Number(body && body.size) || 0;
  if (size < 5 || size > HANDBOOK_MAX_BYTES_) throw fail_('That handbook is larger than 20 MB.', 'handbook-size');
  var uploadId = Utilities.getUuid();
  var session = {
    uploadId: uploadId,
    brand: brand,
    fileName: String(body && body.fileName || 'handbook.pdf'),
    size: size,
    chunks: {},
    createdAt: now_().toISOString(),
    owner: user && user.email ? String(user.email) : ''
  };
  writeUploadSession_(session, user);
  return { ok: true, uploadId: uploadId, chunkSize: HANDBOOK_UPLOAD_CHUNK_ };
}

function uploadHandbookChunk_(body, user) {
  requireAdmin_(user);
  var uploadId = String(body && body.uploadId || '').trim();
  var session = readUploadSession_(uploadId);
  if (!session) throw fail_('That upload is no longer open. Start the upload again.', 'handbook-upload');
  var index = Number(body && body.index);
  if (!isFinite(index) || index < 0 || Math.floor(index) !== index) throw fail_('That upload part is not valid.', 'handbook-upload');
  var raw = String(body && body.data || '');
  var decoded;
  try { decoded = Utilities.base64Decode(raw); } catch (err) {
    throw fail_('That upload part was not readable.', 'handbook-type');
  }
  if (!decoded || !decoded.length) throw fail_('That upload part was empty.', 'handbook-upload');
  if (decoded.length > HANDBOOK_UPLOAD_CHUNK_ + 1024) throw fail_('That upload part is too large.', 'handbook-size');
  if (session.chunks[String(index)]) trashFileQuiet_(session.chunks[String(index)]);
  var blob = Utilities.newBlob(decoded, 'application/octet-stream', uploadId + '-' + index);
  var created = handbookFolder_().createFile(blob);
  session.chunks[String(index)] = created.getId();
  writeUploadSession_(session, user);
  return { ok: true, uploadId: uploadId, index: index };
}

function finishHandbookUpload_(body, user) {
  requireAdmin_(user);
  var brand = normalizeHandbookBrand_(body && body.brand);
  var label = String(body && body.label || '').trim();
  var effectiveDate = String(body && body.effectiveDate || '').trim();
  if (!brand) throw fail_('Pick Pizza Ranch or Ziggi\'s.', 'bad-brand');
  if (!label) throw fail_('Add a version label, such as Pizza Ranch Team Member Handbook v2.6.', 'handbook-label');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) throw fail_('Add an effective date.', 'handbook-date');
  var uploadId = String(body && body.uploadId || '').trim();
  var session = readUploadSession_(uploadId);
  if (!session || session.brand !== brand) throw fail_('That upload is no longer open. Start the upload again.', 'handbook-upload');
  var expected = Math.ceil(session.size / HANDBOOK_UPLOAD_CHUNK_);
  var bytes = [];
  for (var i = 0; i < expected; i++) {
    var fileId = session.chunks[String(i)];
    if (!fileId) throw fail_('The upload is missing a part. Try saving again.', 'handbook-upload');
    var part = DriveApp.getFileById(fileId).getBlob().getBytes();
    for (var j = 0; j < part.length; j++) bytes.push(part[j]);
  }
  if (bytes.length !== session.size) throw fail_('The upload did not arrive intact. Try saving again.', 'handbook-upload');
  if (!handbookLooksLikePdf_(bytes)) throw fail_('Upload a PDF file.', 'handbook-type');
  var created = savePrivatePdf_(bytes, session.fileName || (brand + '-handbook.pdf'));
  var next = {
    fileId: created.getId(),
    versionId: created.getId(),
    label: label,
    effectiveDate: effectiveDate,
    source: 'upload',
    driveLink: '',
    updatedAt: now_().toISOString()
  };
  commitHandbook_(brand, next, user);
  Object.keys(session.chunks).forEach(function (index) { trashFileQuiet_(session.chunks[index]); });
  writeUploadSession_({ uploadId: uploadId, chunks: {}, createdAt: session.createdAt, done: true }, user);
  return getHandbookSettings_(user);
}

function abortHandbookUpload_(body, user) {
  requireAdmin_(user);
  var uploadId = String(body && body.uploadId || '').trim();
  var session = readUploadSession_(uploadId);
  if (session && session.chunks) {
    Object.keys(session.chunks).forEach(function (index) { trashFileQuiet_(session.chunks[index]); });
  }
  if (session) writeUploadSession_({ uploadId: uploadId, chunks: {}, createdAt: session.createdAt, done: true }, user);
  return { ok: true };
}

function handbookServeBytes_(record) {
  var file = openHandbookFile_(record.fileId);
  var mime = handbookMime_(file);
  var pdf = mime === 'application/pdf' || mime === 'application/x-pdf' || mime === 'application/octet-stream' || (typeof MimeType !== 'undefined' && mime === MimeType.PDF);
  if (!pdf) {
    // Older saves pointed at the source file. Export once and keep serving that snapshot next time.
    return snapshotHandbookBytes_(file);
  }
  return handbookBytes_(file.getBlob());
}

function getHandbookFile_(body, user) {
  var brand = requireHandbookBrand_(user, body && body.brand);
  var record = readHandbookRecord_(brand);
  if (!record) throw fail_('No handbook is set for that brand yet.', 'handbook-missing');
  var versionId = String(record.versionId || record.fileId || '');
  var requested = String(body && body.versionId || '').trim();
  if (requested && requested !== versionId) {
    throw fail_('The handbook was updated. Open it again.', 'handbook-changed');
  }
  var bytes = handbookServeBytes_(record);
  if (body && body.metaOnly) {
    return {
      ok: true,
      brand: brand,
      label: record.label || '',
      effectiveDate: record.effectiveDate || '',
      size: bytes.length,
      chunkSize: HANDBOOK_CHUNK_,
      versionId: versionId,
      mimeType: 'application/pdf'
    };
  }
  var offset = Math.max(0, Number(body && body.offset) || 0);
  var length = Math.max(1, Math.min(HANDBOOK_CHUNK_, Number(body && body.length) || HANDBOOK_CHUNK_));
  var slice = [];
  var end = Math.min(bytes.length, offset + length);
  for (var i = offset; i < end; i++) slice.push(bytes[i]);
  return {
    ok: true,
    brand: brand,
    versionId: versionId,
    offset: offset,
    data: Utilities.base64Encode(slice),
    done: end >= bytes.length
  };
}
