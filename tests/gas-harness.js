import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

function u8(b) {
  let n = Number(b) || 0;
  n %= 256;
  if (n < 0) n += 256;
  return n;
}

function toBuf(data) {
  if (typeof data === 'string') return Buffer.from(data, 'utf8');
  if (Buffer.isBuffer(data)) return data;
  if (Array.isArray(data) || ArrayBuffer.isView(data)) return Buffer.from(Array.from(data, u8));
  throw new Error('bad byte input');
}

export function createHarness() {
  const sheets = {};
  const props = {};
  const cache = new Map();
  const emails = [];
  const docs = [];
  const spreadsheets = [];
  const externalBooks = new Map();
  const driveFiles = new Map();
  let lockHeld = false;
  let uuidN = 0;
  let mailError = null;

  function lastCol(rows) {
    let max = 1;
    rows.forEach((row) => {
      let end = row.length;
      while (end > 0 && (row[end - 1] === '' || row[end - 1] == null)) end -= 1;
      if (end > max) max = end;
    });
    return max;
  }

  function ensureRow(rows, r) {
    while (rows.length < r) rows.push([]);
  }

  function bytesOf(entry) {
    if (!entry) return [];
    if (entry.bytes) return entry.bytes;
    return Array.from(Buffer.from(String(entry.content || ''), 'utf8'), (b) => (b > 127 ? b - 256 : b));
  }

  function fileHandle(id) {
    const entry = driveFiles.get(id);
    return {
      getId: () => id,
      getName: () => (entry && entry.name) || '',
      getMimeType: () => (entry && entry.mimeType) || '',
      getBlob() {
        if (!entry) throw new Error('file not found: ' + id);
        const bytes = bytesOf(entry);
        return {
          getBytes: () => bytes,
          getDataAsString: () => entry.content || Buffer.from(bytes.map((b) => (b < 0 ? b + 256 : b))).toString('utf8'),
          getContentType: () => entry.mimeType || '',
        };
      },
      getAs(mime) {
        if (!entry) throw new Error('file not found: ' + id);
        if (entry.unreadable) throw new Error('cannot open');
        const pdf = entry.pdfBytes || bytesOf(entry);
        return {
          getBytes: () => pdf,
          getContentType: () => mime || 'application/pdf',
        };
      },
      setContent(next) {
        if (!entry) throw new Error('file not found: ' + id);
        entry.content = String(next || '');
      },
      moveTo() {},
      setTrashed(trashed) { if (entry) entry._trashed = !!trashed; },
      setSharing() { entry._sharingChanged = true; },
    };
  }

  function folderHandle(entry) {
    return {
      getId: () => entry.id,
      createFile(blob) {
        const fileId = 'file-' + (driveFiles.size + 1);
        const bytes = blob && blob.getBytes ? blob.getBytes() : [];
        driveFiles.set(fileId, {
          id: fileId,
          name: blob && blob.getName ? blob.getName() : 'file',
          bytes,
          mimeType: blob && blob.getContentType ? blob.getContentType() : 'application/pdf',
          content: '',
        });
        return fileHandle(fileId);
      },
    };
  }

  function makeSheet(name, rows) {
    const sheet = {
      getName() { return name; },
      getLastColumn() { return lastCol(rows); },
      getLastRow() { return Math.max(rows.length, 1); },
      getRange(row, col, numRows, numCols) {
        const r1 = row;
        const c1 = col;
        const rCount = numRows == null ? 1 : numRows;
        const cCount = numCols == null ? 1 : numCols;
        return {
          getValues() {
            const out = [];
            for (let r = 0; r < rCount; r += 1) {
              const line = [];
              for (let c = 0; c < cCount; c += 1) {
                const src = rows[r1 - 1 + r];
                const value = src && src[c1 - 1 + c] != null ? src[c1 - 1 + c] : '';
                line.push(value);
              }
              out.push(line);
            }
            return out;
          },
          setValue(value) {
            ensureRow(rows, r1);
            const line = rows[r1 - 1];
            while (line.length < c1) line.push('');
            line[c1 - 1] = value;
          },
          setValues(values) {
            if (values.length !== rCount || values.some((line) => line.length !== cCount)) {
              throw new Error('setValues size does not match the range');
            }
            values.forEach((line, r) => {
              ensureRow(rows, r1 + r);
              const target = rows[r1 - 1 + r];
              while (target.length < c1 - 1 + cCount) target.push('');
              line.forEach((value, c) => { target[c1 - 1 + c] = value; });
            });
          },
          clearContent() {
            for (let r = 0; r < rCount; r += 1) {
              const target = rows[r1 - 1 + r];
              for (let c = 0; target && c < cCount; c += 1) target[c1 - 1 + c] = '';
            }
            while (rows.length && rows[rows.length - 1].every((cell) => cell === '' || cell == null)) rows.pop();
          },
          setDataValidation() {},
          setNumberFormat() {},
        };
      },
      getMaxRows() { return Math.max(rows.length, 100); },
      insertRowsAfter() {},
      getDataRange() {
        return sheet.getRange(1, 1, Math.max(rows.length, 1), lastCol(rows));
      },
      appendRow(row) {
        rows.push(row.slice());
      },
      deleteRow(rowNumber) {
        rows.splice(rowNumber - 1, 1);
      },
      _rows: rows,
    };
    return sheet;
  }

  function seed(name, headers, dataRows) {
    const rows = [headers.slice()];
    (dataRows || []).forEach((row) => rows.push(row.slice()));
    sheets[name] = makeSheet(name, rows);
    return sheets[name];
  }

  const ss = {
    timeZone: 'America/Chicago',
    getSpreadsheetTimeZone() { return ss.timeZone || 'America/Chicago'; },
    getSheetByName(name) { return sheets[name] || null; },
    insertSheet(name) {
      if (sheets[name]) throw new Error('sheet exists: ' + name);
      sheets[name] = makeSheet(name, []);
      return sheets[name];
    },
  };

  function formatDate(date, tz, fmt) {
    const d = new Date(date);
    const bag = {};
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(d).forEach((part) => { bag[part.type] = part.value; });
    const y = bag.year;
    const mNum = Number(bag.month);
    const dNum = Number(bag.day);
    const monthName = new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short' }).format(d);
    if (fmt === 'yyyy|M|d') return y + '|' + mNum + '|' + dNum;
    if (fmt === 'yyyy-MM-dd') {
      return y + '-' + String(mNum).padStart(2, '0') + '-' + String(dNum).padStart(2, '0');
    }
    if (fmt === 'yyyy-MM-dd HH:mm:ss') {
      return y + '-' + String(mNum).padStart(2, '0') + '-' + String(dNum).padStart(2, '0') +
        ' ' + String(bag.hour).padStart(2, '0') + ':' + String(bag.minute).padStart(2, '0') + ':' + String(bag.second).padStart(2, '0');
    }
    if (fmt === 'MMM d, yyyy') return monthName + ' ' + dNum + ', ' + y;
    if (fmt === 'H|m') return String(Number(bag.hour)) + '|' + String(Number(bag.minute));
    throw new Error('unsupported format ' + fmt);
  }

  const context = {
    console,
    B6_TEST_NOW: null,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      openById(id) {
        const book = externalBooks.get(String(id));
        if (!book) throw new Error('spreadsheet not found or no access: ' + id);
        return book;
      },
      newDataValidation() {
        const builder = {
          requireCheckbox() { return builder; },
          build() { return { checkbox: true }; },
        };
        return builder;
      },
      create(title) {
        const id = 'sheet-' + spreadsheets.length;
        const grid = [];
        const styles = {};
        function ensure(row, col) {
          while (grid.length < row) grid.push([]);
          const line = grid[row - 1];
          while (line.length < col) line.push('');
          return line;
        }
        const sheet = {
          _name: 'Sheet1',
          _frozen: 0,
          _resized: [],
          setName(next) { sheet._name = String(next); },
          getRange(row, col, numRows, numCols) {
            const rCount = numRows == null ? 1 : numRows;
            const cCount = numCols == null ? 1 : numCols;
            const range = {
              setValue(value) {
                ensure(row, col)[col - 1] = value;
                return range;
              },
              setValues(values) {
                (values || []).forEach((line, r) => {
                  (line || []).forEach((value, c) => {
                    ensure(row + r, col + c)[col + c - 1] = value;
                  });
                });
                return range;
              },
              getValues() {
                const out = [];
                for (let r = 0; r < rCount; r += 1) {
                  const line = [];
                  for (let c = 0; c < cCount; c += 1) {
                    const src = grid[row - 1 + r];
                    line.push(src && src[col - 1 + c] != null ? src[col - 1 + c] : '');
                  }
                  out.push(line);
                }
                return out;
              },
              setFontWeight(value) { styles.headerWeight = value; return range; },
              setFontSize(value) { styles.titleSize = value; return range; },
              setBackground(value) { styles.headerBackground = value; return range; },
              setFontColor(value) { styles.headerColor = value; return range; },
            };
            return range;
          },
          setFrozenRows(count) { sheet._frozen = count; },
          autoResizeColumns(start, count) { sheet._resized.push([start, count]); },
          autoResizeColumn(col) { sheet._resized.push([col, 1]); },
        };
        const book = {
          getId: () => id,
          getUrl: () => 'https://docs.google.com/spreadsheets/d/' + id + '/edit',
          getName: () => String(title || ''),
          getActiveSheet: () => sheet,
          addEditor(email) { book._editors.push(String(email || '')); },
          _title: String(title || ''),
          _editors: [],
          _sheet: sheet,
          _grid: grid,
          _styles: styles,
          _sharing: null,
        };
        spreadsheets.push(book);
        return book;
      },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key) => (Object.prototype.hasOwnProperty.call(props, key) ? props[key] : null),
        setProperty: (key, value) => { props[key] = String(value); },
        deleteProperty: (key) => { delete props[key]; },
        getProperties: () => Object.assign({}, props),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (key) => {
          const hit = cache.get(key);
          if (!hit) return null;
          return hit.v;
        },
        put: (key, value) => { cache.set(key, { v: String(value) }); },
        remove: (key) => { cache.delete(key); },
      }),
    },
    LockService: {
      getScriptLock: () => ({
        waitLock() {
          if (lockHeld) throw new Error('lock busy');
          lockHeld = true;
        },
        tryLock() {
          if (lockHeld) return false;
          lockHeld = true;
          return true;
        },
        releaseLock() { lockHeld = false; },
      }),
    },
    GmailApp: {
      search() { return []; },
      getInboxThreads() { return []; },
      getUserLabelByName() { return { getName: () => 'B6/Processed' }; },
      createLabel(name) { return { getName: () => name }; },
    },
    MailApp: {
      sendEmail(msg) {
        if (mailError) throw mailError;
        emails.push({ to: msg.to, subject: msg.subject, body: msg.body, htmlBody: msg.htmlBody || '', ...(msg.attachments ? { attachments: msg.attachments, cc: msg.cc || '' } : {}) });
      },
    },
    Session: {
      getScriptTimeZone: () => 'America/Chicago',
      getEffectiveUser() {
        throw new Error('Specified permissions are not sufficient to call Session.getEffectiveUser. Required permissions: https://www.googleapis.com/auth/userinfo.email');
      },
      getActiveUser() {
        throw new Error('Specified permissions are not sufficient to call Session.getActiveUser. Required permissions: https://www.googleapis.com/auth/userinfo.email');
      },
    },
    ContentService: {
      MimeType: { JSON: 'JSON' },
      createTextOutput(text) {
        const out = {
          setMimeType() { return out; },
          getContent() { return text; },
        };
        return out;
      },
    },
    DocumentApp: {
      create(title) {
        const id = 'doc-' + docs.length;
        const paragraphs = [];
        const tables = [];
        const doc = {
          getId: () => id,
          getUrl: () => 'https://docs.google.com/document/d/' + id + '/edit',
          getBody() {
            return {
              clear() {
                paragraphs.splice(0, paragraphs.length);
                tables.splice(0, tables.length);
              },
              setText(text) { paragraphs[0] = String(text); },
              appendParagraph(text) { paragraphs.push(String(text)); },
              appendTable(rows) { tables.push(rows); },
            };
          },
          setName(next) { doc._title = String(next); },
          _title: title,
          _paragraphs: paragraphs,
          _tables: tables,
          _folder: '',
        };
        docs.push(doc);
        return doc;
      },
      openById(id) {
        const doc = docs.find((item) => item.getId() === id && !item._trashed);
        if (!doc) throw new Error('document not found');
        return doc;
      },
    },
    MimeType: { PDF: 'application/pdf', GOOGLE_DOCS: 'application/vnd.google-apps.document', JSON: 'JSON' },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' },
      Permission: { VIEW: 'VIEW' },
      _files: driveFiles,
      getFolderById(id) {
        if (!id || id === 'missing-folder') throw new Error('folder not found');
        return { _id: id };
      },
      getFoldersByName(name) {
        const found = [];
        driveFiles.forEach((entry) => {
          if (entry.folder && entry.name === name) found.push(folderHandle(entry));
        });
        let i = 0;
        return {
          hasNext: () => i < found.length,
          next: () => found[i++],
        };
      },
      createFolder(name) {
        const id = 'folder-' + (driveFiles.size + 1);
        const folder = {
          id,
          name: String(name || ''),
          folder: true,
          createFile(blob) {
            const fileId = 'file-' + (driveFiles.size + 1);
            const bytes = blob && blob.getBytes ? blob.getBytes() : [];
            const entry = {
              id: fileId,
              name: blob && blob.getName ? blob.getName() : 'file',
              bytes,
              mimeType: blob && blob.getContentType ? blob.getContentType() : 'application/pdf',
              content: '',
            };
            driveFiles.set(fileId, entry);
            return fileHandle(fileId);
          },
        };
        driveFiles.set(id, folder);
        return folderHandle(folder);
      },
      createFile(name, content, mimeType) {
        const id = 'file-' + (driveFiles.size + 1);
        const entry = { id, name: String(name || ''), content: String(content || ''), mimeType: String(mimeType || 'text/plain'), _sharing: null };
        driveFiles.set(id, entry);
        return {
          getId: () => id,
          getName: () => entry.name,
          getBlob: () => ({ getDataAsString: () => entry.content }),
          setContent(next) { entry.content = String(next || ''); },
        };
      },
      getFileById(id) {
        const entry = driveFiles.get(id);
        if (entry && (entry.bytes || entry.mimeType === 'application/pdf' || entry.mimeType === 'application/vnd.google-apps.document')) {
          return fileHandle(id);
        }
        return {
          getId: () => id,
          getBlob() {
            if (!entry) throw new Error('file not found: ' + id);
            return { getDataAsString: () => entry.content };
          },
          setContent(next) {
            if (!entry) throw new Error('file not found: ' + id);
            entry.content = String(next || '');
          },
          moveTo(folder) {
            if (folder._id === 'no-edit') throw new Error('cannot add files');
            const doc = docs.find((item) => item.getId() === id);
            if (doc) doc._folder = folder._id;
          },
          setTrashed(trashed) {
            const doc = docs.find((item) => item.getId() === id);
            if (doc) doc._trashed = !!trashed;
          },
          setSharing(access, permission) {
            const doc = docs.find((item) => item.getId() === id);
            if (doc) doc._sharing = { access, permission };
            const book = spreadsheets.find((item) => item.getId() === id);
            if (book) book._sharing = { access, permission };
          },
        };
      },
    },
    ScriptApp: {
      getProjectTriggers: () => [],
      deleteTrigger() {},
      newTrigger() {
        const chain = {
          timeBased() { return chain; },
          atHour() { return chain; },
          nearMinute() { return chain; },
          everyDays() { return chain; },
          everyHours() { return chain; },
          everyMinutes() { return chain; },
          create() { return {}; },
        };
        return chain;
      },
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      getUuid() {
        uuidN += 1;
        return '00000000-0000-4000-8000-' + String(uuidN).padStart(12, '0');
      },
      formatDate,
      computeDigest(alg, value) {
        const buf = crypto.createHash('sha256').update(toBuf(value)).digest();
        return Array.from(buf, (b) => (b > 127 ? b - 256 : b));
      },
      computeHmacSha256Signature(value, key) {
        const mac = crypto.createHmac('sha256', toBuf(key)).update(toBuf(value)).digest();
        return Array.from(mac, (b) => (b > 127 ? b - 256 : b));
      },
      base64Encode(data) {
        return toBuf(data).toString('base64');
      },
      newBlob(data, type, name) {
        const bytes = Array.isArray(data) ? data : Array.from(Buffer.from(String(data || ''), 'utf8'));
        return { data, type, name, getName: () => name, getContentType: () => type, getBytes: () => bytes };
      },
      base64Decode(text) {
        return Array.from(Buffer.from(String(text), 'base64'), (b) => (b > 127 ? b - 256 : b));
      },
    },
  };
  context.globalThis = context;

  // clasp push uploads every .gs file in apps-script/, so tests load the same set.
  const scriptDir = fileURLToPath(new URL('../apps-script/', import.meta.url));
  const scriptFiles = fs.readdirSync(scriptDir).filter((name) => name.endsWith('.gs')).sort((a, b) => {
    if (a === 'Code.gs') return -1;
    if (b === 'Code.gs') return 1;
    return a.localeCompare(b);
  });
  vm.createContext(context);
  scriptFiles.forEach((name) => {
    const code = fs.readFileSync(path.join(scriptDir, name), 'utf8');
    vm.runInContext(code, context, { filename: name });
  });
  context.PASSWORD_ITERATIONS = 200;

  function raw(body) {
    const out = context.doPost({ postData: { contents: JSON.stringify(body || {}) } });
    return JSON.parse(out.getContent());
  }

  // People in the older tests sign in before they have a profile photo.
  // The script now stops those calls. This adds a photo and tries once,
  // so those tests can keep checking the thing they were written for.
  // Tests about the photo rule itself use raw() and see the real refusal.
  const TEST_AVATAR = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAA==';
  function call(body) {
    const out = raw(body);
    if (out && out.error === 'needs-profile-photo' && body && body.token) {
      const stamped = raw({ action: 'setProfilePhoto', token: body.token, avatarDataUrl: TEST_AVATAR });
      if (stamped && stamped.ok) return raw(body);
    }
    return out;
  }

  function resetSheets() {
    Object.keys(sheets).forEach((name) => { delete sheets[name]; });
    seed('Users', ['userId', 'name', 'email', 'role', 'store', 'active']);
    seed('Templates', ['templateId', 'name', 'description', 'createdByEmail', 'createdAt', 'appliesTo']);
    seed('Questions', ['questionId', 'templateId', 'order', 'section', 'text', 'type', 'options', 'points', 'todoIfImperfect', 'fullPointsAnswer']);
    seed('Audits', ['auditId', 'templateId', 'store', 'auditorEmail', 'startedAt', 'completedAt', 'score', 'maxScore']);
    seed('Answers', ['answerId', 'auditId', 'questionId', 'answer', 'pointsEarned', 'note', 'mediaUrls']);
    seed('Todos', ['todoId', 'auditId', 'questionId', 'title', 'details', 'assignedTo', 'assignedBy', 'store', 'dueDate', 'status', 'mediaUrls', 'createdAt', 'completedAt', 'lastDueDateChange']);
    emails.length = 0;
    mailError = null;
    docs.length = 0;
    spreadsheets.length = 0;
    externalBooks.clear();
    driveFiles.clear();
    cache.clear();
    lockHeld = false;
    context.B6_TEST_NOW = '2026-04-01T15:00:00.000Z';
  }

  resetSheets();
  props.BOOTSTRAP_SECRET = 'setup-phrase-for-tests-only';
  props.APP_URL = 'https://app.b6management.com/';

  return {
    context, sheets, props, emails, docs, spreadsheets, driveFiles, cache, seed, call, raw, resetSheets,
    addDriveFile(id, spec) {
      const bytes = spec.bytes || Array.from(Buffer.from(String(spec.content || '%PDF-1.4 test'), 'utf8'));
      driveFiles.set(id, {
        id,
        name: spec.name || id,
        bytes,
        pdfBytes: spec.pdfBytes || bytes,
        mimeType: spec.mimeType || 'application/pdf',
        content: spec.content || '',
        unreadable: !!spec.unreadable,
      });
    },
    // A separate spreadsheet the script opens by id (for example a form's response sheet).
    addExternalBook(id, tabs) {
      const bookSheets = {};
      Object.keys(tabs || {}).forEach((name) => { bookSheets[name] = makeSheet(name, tabs[name].map((row) => row.slice())); });
      const book = {
        timeZone: 'America/Chicago',
        getId: () => String(id),
        getSpreadsheetTimeZone() { return book.timeZone; },
        getSheetByName(name) { return bookSheets[name] || null; },
        getSheets() { return Object.keys(bookSheets).map((name) => bookSheets[name]); },
      };
      externalBooks.set(String(id), book);
      return bookSheets;
    },
    failMail(message) { mailError = new Error(message || 'mailbox unavailable'); },
    clearMailFail() { mailError = null; },
  };
}

export function objectsFrom(sheet) {
  const rows = sheet._rows;
  const headers = rows[0].map((h) => String(h || '').trim());
  return rows.slice(1).filter((row) => row[0] !== '' && row[0] != null).map((row) => {
    const obj = {};
    headers.forEach((h, i) => { if (h) obj[h] = row[i]; });
    return obj;
  });
}
