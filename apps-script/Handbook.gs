// Employee handbooks. Each brand points at one Drive file (PDF or Google Doc).
// Staff never receive a public Drive link. The script reads the file and
// returns PDF bytes after checking the session and brand.

var HANDBOOK_ACCOUNT_ = 'noreply.b6ranch@gmail.com';
var HANDBOOK_MAX_BYTES_ = 20 * 1024 * 1024;
var HANDBOOK_CHUNK_ = 512 * 1024;
var HANDBOOK_SHARE_MESSAGE_ = 'The app could not open that file. Share the file or its Handbooks folder with the app\'s Google account, ' + HANDBOOK_ACCOUNT_ + ', as a Viewer. The file does not need to be public.';

function handbookKey_(brand) {
  return brand === 'ziggis' ? 'handbook.ziggis' : 'handbook.ranch';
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
    source: String(record.source || '')
  };
}

function handbookStatusFor_(user) {
  return {
    ranch: publicHandbookInfo_(readHandbookRecord_('ranch')),
    ziggis: publicHandbookInfo_(readHandbookRecord_('ziggis'))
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

function getHandbookStatus_(user) {
  return Object.assign({ ok: true }, handbookStatusFor_(user));
}

function getHandbookSettings_(user) {
  requireAdmin_(user);
  var status = handbookStatusFor_(user);
  ['ranch', 'ziggis'].forEach(function (brand) {
    var record = readHandbookRecord_(brand);
    if (record) {
      status[brand].fileId = record.fileId;
      status[brand].driveLink = record.driveLink || '';
    }
  });
  return Object.assign({ ok: true }, status);
}

function setHandbook_(body, user) {
  requireAdmin_(user);
  var brand = normalizeHandbookBrand_(body && body.brand);
  if (!brand) throw fail_('Pick Pizza Ranch or Ziggi\'s.', 'bad-brand');
  var label = String(body && body.label || '').trim();
  var effectiveDate = String(body && body.effectiveDate || '').trim();
  if (!label) throw fail_('Add a version label, such as Pizza Ranch Team Member Handbook v2.6.', 'handbook-label');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) throw fail_('Add an effective date.', 'handbook-date');

  var previous = readHandbookRecord_(brand);
  var fileId = '';
  var source = '';
  var driveLink = String(body && body.driveLink || '').trim();
  var uploaded = String(body && body.pdfBase64 || '').trim();

  if (uploaded) {
    var decoded;
    try { decoded = Utilities.base64Decode(uploaded); } catch (err) {
      throw fail_('That upload was not a readable PDF.', 'handbook-type');
    }
    if (!decoded || decoded.length > HANDBOOK_MAX_BYTES_) throw fail_('That handbook is larger than 20 MB.', 'handbook-size');
    if (decoded.length < 5 || String.fromCharCode(decoded[0], decoded[1], decoded[2], decoded[3]) !== '%PDF') {
      throw fail_('Upload a PDF file.', 'handbook-type');
    }
    var blob = Utilities.newBlob(decoded, 'application/pdf', (body.fileName || (brand + '-handbook.pdf')));
    var created = handbookFolder_().createFile(blob);
    fileId = created.getId();
    source = 'upload';
    driveLink = '';
  } else {
    fileId = handbookFileIdFromLink_(driveLink);
    if (!fileId) throw fail_('Paste a Google Drive link to the PDF or Google Doc, or upload a PDF.', 'handbook-link');
    var file = openHandbookFile_(fileId);
    handbookBytes_(handbookPdfBlob_(file));
    source = 'drive';
  }

  var next = {
    fileId: fileId,
    label: label,
    effectiveDate: effectiveDate,
    source: source,
    driveLink: driveLink,
    updatedAt: now_().toISOString()
  };
  try {
    saveHandbookRecord_(brand, next, user);
  } catch (err) {
    if (previous) saveHandbookRecord_(brand, previous, user);
    throw fail_('The handbook could not be saved. The previous version is still in place.', 'handbook-save');
  }
  return getHandbookSettings_(user);
}

function getHandbookFile_(body, user) {
  var brand = requireHandbookBrand_(user, body && body.brand);
  var record = readHandbookRecord_(brand);
  if (!record) throw fail_('No handbook is set for that brand yet.', 'handbook-missing');
  var file = openHandbookFile_(record.fileId);
  var bytes = handbookBytes_(handbookPdfBlob_(file));
  if (body && body.metaOnly) {
    return {
      ok: true,
      brand: brand,
      label: record.label || '',
      effectiveDate: record.effectiveDate || '',
      size: bytes.length,
      chunkSize: HANDBOOK_CHUNK_,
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
    offset: offset,
    data: Utilities.base64Encode(slice),
    done: end >= bytes.length
  };
}
