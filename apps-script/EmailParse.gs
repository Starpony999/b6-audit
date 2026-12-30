/**
 * Email parsers for store request forms and brand newsletters.
 * Pure functions only: no Gmail, Sheets, or XmlService. Node tests load this
 * file the same way Apps Script does.
 */

var REQUEST_FORM_SENDER_ = 'no-reply@mailgun.clickrain.net';
var REQUEST_SUBJECTS_ = {
  donation: 'Donation / Sponsorship Request Form Submission',
  fundraiser: 'Fundraiser Request Form Submission',
  catering: 'Catering Request Form Submission'
};
var NEWS_CELL_MAX_ = 49000;
var NEWS_DEFAULT_WEEKS_ = 4;

function decodeHtmlEntities_(text) {
  var s = String(text == null ? '' : text);
  s = s.replace(/&nbsp;/gi, ' ');
  s = s.replace(/&amp;/gi, '&');
  s = s.replace(/&lt;/gi, '<');
  s = s.replace(/&gt;/gi, '>');
  s = s.replace(/&quot;/gi, '"');
  s = s.replace(/&#39;|&apos;/gi, "'");
  s = s.replace(/&#(\d+);/g, function (_, n) {
    var code = Number(n);
    return code ? String.fromCharCode(code) : '';
  });
  s = s.replace(/&#x([0-9a-f]+);/gi, function (_, n) {
    var code = parseInt(n, 16);
    return code ? String.fromCharCode(code) : '';
  });
  return s;
}

function stripTags_(html) {
  return decodeHtmlEntities_(String(html || '').replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function collapseSpace_(text) {
  return String(text || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function cleanEmailSubject_(subject) {
  var s = collapseSpace_(subject);
  var reply = false;
  while (/^(fw|fwd|re)\s*:/i.test(s)) {
    if (/^re\s*:/i.test(s)) reply = true;
    s = collapseSpace_(s.replace(/^(fw|fwd|re)\s*:\s*/i, ''));
  }
  return { reply: reply, subject: s };
}

function stripForwardingChrome_(raw) {
  var html = String(raw || '');
  html = html.replace(/<!--[\s\S]*?-->/g, ' ');
  var markers = [
    /-{2,}\s*Forwarded message\s*-{2,}/i,
    /Begin forwarded message:/i,
    /-----Original Message-----/i,
    /________________________________/,
    /From:\s*.+\nSent:\s*.+\nTo:\s*.+\nSubject:\s*.+/i
  ];
  var cut = -1;
  for (var i = 0; i < markers.length; i++) {
    var m = html.search(markers[i]);
    if (m !== -1 && (cut === -1 || m < cut)) cut = m;
  }
  if (cut !== -1) {
    var after = html.slice(cut);
    var htmlStart = after.search(/<html|<body|<p\b|<h2\b|<div\b/i);
    if (htmlStart !== -1) html = after.slice(htmlStart);
    else {
      var blank = after.search(/\n\s*\n/);
      html = blank !== -1 ? after.slice(blank) : after;
    }
  }
  html = html.replace(/<div[^>]*class="[^"]*gmail_signature[\s\S]*$/i, '');
  return html;
}

function extractEmailAddress_(value) {
  var s = String(value || '');
  var angles = [];
  s.replace(/<([^>]+)>/g, function (_, inner) {
    angles.push(String(inner || '').replace(/^mailto:/i, '').trim());
    return '';
  });
  for (var i = angles.length - 1; i >= 0; i--) {
    if (angles[i].indexOf('@') !== -1) return angles[i].toLowerCase();
  }
  var unquoted = s.replace(/"[^"]*"/g, ' ');
  var plain = unquoted.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return plain ? plain[0].toLowerCase() : '';
}

function storeFromRestaurantName_(value) {
  var t = String(value || '').toLowerCase().replace(/pizza\s*ranch/g, ' ');
  if (t.indexOf('cottleville') !== -1) return 'CPR';
  if (t.indexOf('wentzville') !== -1) return 'WPR';
  return '';
}

function storeFromMailboxBlob_(blob) {
  var t = String(blob || '').toLowerCase();
  if (t.indexOf('cottleville@pizzaranch.com') !== -1) return 'CPR';
  if (t.indexOf('wentzville@pizzaranch.com') !== -1) return 'WPR';
  if (/\bcottleville\b/.test(t) && t.indexOf('pizza') !== -1) return 'CPR';
  if (/\bwentzville\b/.test(t) && t.indexOf('pizza ranch') !== -1) return 'WPR';
  return '';
}

function envelopeAddresses_(msg) {
  msg = msg || {};
  return [msg.from, msg.to, msg.cc, msg.deliveredTo].map(extractEmailAddress_).filter(Boolean);
}

function storeMailboxFrom_(email) {
  var address = String(email || '').toLowerCase();
  if (address === 'wentzville@pizzaranch.com') return 'WPR';
  if (address === 'cottleville@pizzaranch.com') return 'CPR';
  return '';
}

function newsSourceStoresFromPayload_(payload) {
  var stores = [];
  envelopeAddresses_(payload).forEach(function (email) {
    var store = storeMailboxFrom_(email);
    if (store && stores.indexOf(store) === -1) stores.push(store);
  });
  return stores;
}

function messagePlainText_(msg) {
  msg = msg || {};
  var raw = String(msg.text || '');
  if (!raw) raw = String(msg.html || msg.body || '');
  raw = raw.replace(/<br\s*\/?>/gi, '\n');
  raw = raw.replace(/<\/(p|div|tr|li|h[1-6]|blockquote)>/gi, '\n');
  raw = decodeHtmlEntities_(raw).replace(/\u00a0/g, ' ');
  raw = raw.replace(/<\s*mailto:([^>]+)>/gi, ' <$1>');
  raw = raw.replace(/<([^<>\s]+@[^<>\s]+)>/g, '\u0001$1\u0002');
  raw = raw.replace(/<[^>]+>/g, '');
  raw = raw.replace(/\u0001/g, '<').replace(/\u0002/g, '>');
  return raw;
}

function firstForwardBlock_(msg) {
  var text = messagePlainText_(msg);
  var fromAt = text.search(/(?:^|\n)\s*From:/i);
  if (fromAt === -1) return null;
  var before = text.slice(0, fromAt);
  if (/\b(First Name|Organization Name|Pizza Ranch Restaurant)\b/i.test(before)) return null;
  var raw = String((msg && (msg.html || msg.body || msg.text)) || '');
  var rawFrom = raw.search(/From:/i);
  var rawBefore = rawFrom === -1 ? '' : raw.slice(0, rawFrom);
  var marked = /-{2,}\s*Forwarded message\s*-{2,}|_{8,}|-----Original Message-----/i.test(before) ||
    /border-top:\s*solid|gmail_quote|Forwarded message|Original Message/i.test(rawBefore);
  if (collapseSpace_(before) && !marked) return null;
  var lines = text.slice(fromAt).split(/\n/);
  var headers = {};
  var started = false;
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    var match = String(line).match(/^\s*(From|Sent|Date|To|Cc|Subject):\s*(.*)$/i);
    if (!match) {
      if (!started) continue;
      if (!collapseSpace_(line)) continue;
      break;
    }
    started = true;
    var key = match[1].toLowerCase();
    if (!headers[key]) headers[key] = match[2];
    if (headers.from && headers.subject && headers.to && (headers.sent || headers.date) && key === 'subject' && headers.to) {
      // keep reading only while header lines continue
    }
  }
  if (!headers.from || !headers.subject || !headers.to || !(headers.sent || headers.date)) return null;
  return {
    from: extractEmailAddress_(headers.from),
    subject: collapseSpace_(headers.subject)
  };
}

function forwardedHeaderFrom_(msg) {
  var block = firstForwardBlock_(msg);
  return block ? block.from : '';
}

function mergeNewsSourceStores_(existing, incoming) {
  var out = [];
  String(existing || '').split(/[,\s]+/).concat(incoming || []).forEach(function (code) {
    var store = String(code || '').toUpperCase();
    if ((store === 'WPR' || store === 'CPR') && out.indexOf(store) === -1) out.push(store);
  });
  out.sort();
  return out.join(',');
}

function parseRequestDateTime_(value) {
  var s = collapseSpace_(value);
  var iso = s.match(/\b(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (iso) {
    return {
      key: iso[1] + '-' + iso[2] + '-' + iso[3],
      time: iso[4] ? ((iso[4].length < 2 ? '0' : '') + iso[4] + ':' + iso[5]) : '',
      label: iso[1] + '-' + iso[2] + '-' + iso[3] + (iso[4] ? ' ' + iso[4] + ':' + iso[5] : '')
    };
  }
  var us = s.match(/\b(\d{1,2})-(\d{1,2})-(\d{4})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (us) {
    var mm = (us[1].length < 2 ? '0' : '') + us[1];
    var dd = (us[2].length < 2 ? '0' : '') + us[2];
    return {
      key: us[3] + '-' + mm + '-' + dd,
      time: us[4] ? ((us[4].length < 2 ? '0' : '') + us[4] + ':' + us[5]) : '',
      label: mm + '-' + dd + '-' + us[3] + (us[4] ? ' ' + us[4] + ':' + us[5] : '')
    };
  }
  return null;
}

function emptyIfNoResponse_(value) {
  var s = collapseSpace_(value);
  if (!s || /^no response\.?$/i.test(s)) return '';
  return s;
}

function parseRequestFieldsFromHtml_(html) {
  var fields = [];
  var re = /<p\b[^>]*>\s*<strong\b[^>]*>([\s\S]*?)<\/strong>\s*<br\s*\/?>\s*([\s\S]*?)<\/p>/gi;
  var match;
  while ((match = re.exec(html))) {
    var label = collapseSpace_(stripTags_(match[1])).replace(/:$/, '');
    var valueHtml = match[2];
    var after = html.slice(match.index + match[0].length);
    var list = after.match(/^\s*<ul\b[^>]*>([\s\S]*?)<\/ul>/i);
    if (list && (!collapseSpace_(stripTags_(valueHtml)) || /desired menu items/i.test(label))) {
      var items = [];
      list[1].replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, function (_, item) {
        var text = emptyIfNoResponse_(stripTags_(item));
        if (text) items.push(text);
        return '';
      });
      if (items.length) valueHtml = items.join(', ');
    }
    fields.push({ label: label, value: emptyIfNoResponse_(stripTags_(valueHtml)) });
  }
  return fields;
}

function parseRequestFieldsFromText_(text) {
  var lines = String(text || '').split(/\r?\n/).map(function (line) { return collapseSpace_(line); });
  var fields = [];
  var i = 0;
  while (i < lines.length) {
    if (!lines[i]) { i++; continue; }
    var label = lines[i].replace(/:$/, '');
    var value = '';
    if (i + 1 < lines.length) value = lines[i + 1];
    if (label && value && label.length < 90 && !/^source store:|^from:|^subject:|^received:/i.test(label)) {
      fields.push({ label: label, value: emptyIfNoResponse_(value) });
      i += 2;
      continue;
    }
    i++;
  }
  return fields;
}

function fieldValue_(fields, names) {
  var wanted = (names || []).map(function (n) { return String(n).toLowerCase(); });
  for (var i = 0; i < fields.length; i++) {
    var label = String(fields[i].label || '').toLowerCase();
    for (var j = 0; j < wanted.length; j++) {
      if (label === wanted[j] || label.indexOf(wanted[j]) !== -1) return fields[i].value;
    }
  }
  return '';
}

function requestKindFromSubject_(subject) {
  var s = cleanEmailSubject_(subject).subject.toLowerCase();
  if (s.indexOf('donation') !== -1 && s.indexOf('sponsorship') !== -1) return 'donation';
  if (s.indexOf('fundraiser request') !== -1) return 'fundraiser';
  if (s.indexOf('catering request') !== -1) return 'catering';
  return '';
}

function looksLikeRequestForm_(msg) {
  var from = extractEmailAddress_(msg && msg.from);
  var blob = [msg && msg.from, msg && msg.html, msg && msg.text, msg && msg.body].join('\n').toLowerCase();
  var senderOk = from === REQUEST_FORM_SENDER_ || blob.indexOf(REQUEST_FORM_SENDER_) !== -1;
  var kind = requestKindFromSubject_(msg && msg.subject);
  return !!(senderOk && kind);
}

function shouldIgnoreRequestEmail_(msg) {
  var cleaned = cleanEmailSubject_(msg && msg.subject);
  if (cleaned.reply) return true;
  var from = extractEmailAddress_(msg && msg.from);
  var blob = [msg && msg.from, msg && msg.subject, msg && msg.html, msg && msg.text].join('\n').toLowerCase();
  if (from.indexOf('ezcater.com') !== -1 || blob.indexOf('ezcater') !== -1) return true;
  if (!looksLikeRequestForm_(msg) && !requestKindFromSubject_(msg && msg.subject)) return true;
  return false;
}

function requestDueDateKey_(receivedKey, eventKey) {
  var received = receivedKey || '';
  var plus3 = received;
  if (/^\d{4}-\d{2}-\d{2}$/.test(received)) {
    var parts = received.split('-');
    var dt = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
    dt.setUTCDate(dt.getUTCDate() + 3);
    plus3 = dt.toISOString().slice(0, 10);
  }
  if (eventKey && /^\d{4}-\d{2}-\d{2}$/.test(eventKey) && eventKey < plus3) return eventKey;
  return plus3;
}

function formatRequestDetails_(parsed) {
  var lines = [];
  if (parsed.needsReview) lines.push('Needs review');
  lines.push('Type: ' + (parsed.kindLabel || parsed.kind || 'Request'));
  if (parsed.store) lines.push('Store: ' + parsed.store);
  (parsed.fields || []).forEach(function (field) {
    lines.push(field.label + ': ' + (field.value || '—'));
  });
  if (parsed.needsReview && parsed.rawText) {
    lines.push('');
    lines.push('Original message:');
    lines.push(parsed.rawText);
  }
  return lines.join('\n');
}

function parseStoreRequestEmail_(msg) {
  msg = msg || {};
  var cleaned = cleanEmailSubject_(msg.subject);
  if (cleaned.reply) return { ignore: true, reason: 'reply' };
  var from = extractEmailAddress_(msg.from);
  if (from.indexOf('ezcater.com') !== -1 || /ezcater order/i.test(String(msg.subject || ''))) {
    return { ignore: true, reason: 'ezcater' };
  }
  var kind = requestKindFromSubject_(cleaned.subject);
  var store = storeMailboxFrom_(from);
  var block = firstForwardBlock_(msg);
  if (!kind) return { ignore: true, reason: 'out-of-scope' };
  if (!store) return { ignore: true, reason: 'sender' };
  if (!block) return { ignore: true, reason: 'forward-header' };
  if (block.from !== REQUEST_FORM_SENDER_) return { ignore: true, reason: 'original-sender' };
  if (requestKindFromSubject_(block.subject) !== kind) return { ignore: true, reason: 'forward-subject' };

  var html = stripForwardingChrome_(msg.html || msg.body || '');
  var text = stripForwardingChrome_(msg.text || '');
  var fields = html.indexOf('<') !== -1 ? parseRequestFieldsFromHtml_(html) : [];
  if (!fields.length) fields = parseRequestFieldsFromText_(text || stripTags_(html));

  var restaurant = fieldValue_(fields, ['pizza ranch restaurant', 'restaurant', 'store']);
  var first = fieldValue_(fields, ['first name']);
  var last = fieldValue_(fields, ['last name']);
  var name = collapseSpace_([first, last].filter(Boolean).join(' '));
  var org = fieldValue_(fields, ['organization name', 'organization']);
  var eventRaw = fieldValue_(fields, ['date & time of event', 'date and time of event', 'desired month/timeframe', 'event date']);
  var event = parseRequestDateTime_(eventRaw);
  var guests = fieldValue_(fields, ['estimated number of guests', 'guests']);
  var receivedKey = '';
  if (msg.date) {
    var d = new Date(msg.date);
    if (!isNaN(d.getTime())) receivedKey = d.toISOString().slice(0, 10);
  }
  if (!receivedKey && msg.receivedKey) receivedKey = msg.receivedKey;

  var parsedOk = fields.length >= 4 && !!store;
  var kindLabel = kind === 'donation' ? 'Donation' : (kind === 'fundraiser' ? 'Fundraiser' : 'Catering');
  var title = '';
  if (kind === 'donation') {
    title = 'Donation request: ' + (org || name || 'Unknown') + (event ? ' (' + event.key + ')' : '');
  } else if (kind === 'fundraiser') {
    title = 'Fundraiser request: ' + (org || name || 'Unknown');
  } else {
    title = 'Catering request: ' + (name || org || 'Unknown') + (guests ? ', ' + guests + ' guests' : '') + (event ? ', ' + event.key : '');
  }
  if (!parsedOk) title = 'Needs review: ' + (kindLabel + ' request');

  var rawText = stripTags_(html || text).slice(0, 3500);
  var parsed = {
    ignore: false,
    kind: kind,
    kindLabel: kindLabel,
    store: store,
    receivedAt: msg.date || '',
    fields: fields,
    title: title.slice(0, 140),
    eventDate: event ? event.key : '',
    dueDate: requestDueDateKey_(receivedKey, event ? event.key : ''),
    needsReview: !parsedOk,
    rawText: rawText
  };
  parsed.details = formatRequestDetails_(parsed).slice(0, 4000);
  return parsed;
}

function newsContentHash_(text) {
  var s = String(text || '');
  var h = 2166136261;
  for (var i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ('00000000' + (h >>> 0).toString(16)).slice(-8);
}

function normalizeNewsTitle_(title) {
  return collapseSpace_(String(title || '')
    .toLowerCase()
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' '));
}

function normalizeNewsText_(html) {
  return collapseSpace_(stripTags_(html).toLowerCase());
}

function decodeNewsText_(text) {
  var s = String(text || '');
  s = s.replace(/&nbsp;/gi, ' ');
  s = s.replace(/&quot;/gi, '"');
  s = s.replace(/&#39;|&apos;/gi, "'");
  s = s.replace(/&lt;/gi, '<');
  s = s.replace(/&gt;/gi, '>');
  s = s.replace(/&#(\d+);/g, function (_, n) {
    var code = Number(n);
    return code ? String.fromCharCode(code) : '';
  });
  s = s.replace(/&#x([0-9a-f]+);/gi, function (_, n) {
    var code = parseInt(n, 16);
    return code ? String.fromCharCode(code) : '';
  });
  s = s.replace(/&amp;/gi, '&');
  return s;
}

function escapeNewsText_(text) {
  return decodeNewsText_(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function newsAttr_(attrs, name) {
  var pattern = String(name || '').toLowerCase() === 'src'
    ? /\bsrc\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i
    : /\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i;
  var match = String(attrs || '').match(pattern);
  if (!match) return '';
  return decodeHtmlEntities_(match[2] || match[3] || match[4] || '').trim();
}

function sanitizeNewsHtml_(html) {
  var src = String(html || '');
  var out = '';
  var re = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g;
  var last = 0;
  var match;
  var allowed = { p: 1, br: 1, strong: 1, b: 1, em: 1, i: 1, ul: 1, ol: 1, li: 1, h3: 1, h4: 1, a: 1, img: 1 };
  var skipUntil = '';
  while ((match = re.exec(src))) {
    if (!skipUntil) out += escapeNewsText_(src.slice(last, match.index));
    last = match.index + match[0].length;
    var name = match[1].toLowerCase();
    var closing = match[0].charAt(1) === '/';
    if (skipUntil) {
      if (closing && name === skipUntil) skipUntil = '';
      continue;
    }
    if (name === 'script' || name === 'style' || name === 'iframe' || name === 'object' || name === 'svg') {
      if (!closing) skipUntil = name;
      continue;
    }
    if (!allowed[name]) continue;
    if (name === 'br') {
      out += '<br>';
      continue;
    }
    if (closing) {
      out += '</' + name + '>';
      continue;
    }
    if (name === 'a') {
      var href = newsAttr_(match[2], 'href');
      if (/^https?:\/\//i.test(href)) out += '<a href="' + escapeNewsText_(href) + '" rel="noopener" target="_blank">';
      else out += '<a rel="noopener" target="_blank">';
      continue;
    }
    if (name === 'img') {
      var img = newsAttr_(match[2], 'src');
      if (/^https:\/\//i.test(img)) out += '<img src="' + escapeNewsText_(img) + '">';
      continue;
    }
    out += '<' + name + '>';
  }
  if (!skipUntil) out += escapeNewsText_(src.slice(last));
  out = tidyNewsHtml_(out);
  if (out.length > NEWS_CELL_MAX_) out = out.slice(0, NEWS_CELL_MAX_);
  return out;
}

function tidyNewsHtml_(html) {
  var s = String(html || '');
  s = s.replace(/<img\b[^>]*src="[^"]*\/S\.gif"[^>]*>/gi, '');
  var i;
  for (i = 0; i < 10; i++) {
    s = s.replace(/<table\b[^>]*>\s*(?:<tbody>\s*)?(?:<tr\b[^>]*>\s*)?(?:<td\b[^>]*>\s*<\/td>\s*)*(?:<\/tr>\s*)?(?:<\/tbody>\s*)?<\/table>/gi, '');
    s = s.replace(/<(div|p|span|td|tr|tbody|thead|table)>\s*<\/\1>/gi, '');
  }
  s = s.replace(/(<br>\s*){3,}/gi, '<br><br>');
  s = s.replace(/^(?:\s|<br>|<\/?(?:p|div)>)+/i, '');
  s = s.replace(/(?:\s|<\/(?:p|div)>)+$/i, '');
  return s.trim();
}

var MONTHS_ = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12
};

function pad2_(n) {
  return (n < 10 ? '0' : '') + n;
}

function inferYear_(month, day, issueKey) {
  var issue = String(issueKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  var year = issue ? Number(issue[1]) : 2026;
  if (!issue) return year;
  var issueMonth = Number(issue[2]);
  var issueDay = Number(issue[3]);
  if (month < issueMonth || (month === issueMonth && day < issueDay)) return year + 1;
  return year;
}

function parseLooseDate_(text, issueKey) {
  var s = collapseSpace_(text);
  var iso = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return iso[1] + '-' + iso[2] + '-' + iso[3];
  var named = s.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?/i);
  if (named) {
    var month = MONTHS_[named[1].toLowerCase()];
    var day = Number(named[2]);
    var year = named[3] ? Number(named[3]) : inferYear_(month, day, issueKey);
    if (month && day) return year + '-' + pad2_(month) + '-' + pad2_(day);
  }
  var slash = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/);
  if (slash) {
    var y = Number(slash[3]);
    if (y < 100) y += 2000;
    return y + '-' + pad2_(Number(slash[1])) + '-' + pad2_(Number(slash[2]));
  }
  return '';
}

function extractNewsExpiry_(text, issueKey) {
  var s = collapseSpace_(stripTags_(text));
  var closes = s.match(/\bCloses:\s*([^.]{3,48})/i);
  if (closes) {
    var closeDate = parseLooseDate_(closes[1], issueKey);
    if (closeDate) return { date: closeDate, source: 'phrase' };
  }
  var phrase = s.match(/\b(ends|expires|until|through|will close on)\s+((?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+)?((?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s*\d{4})?|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})/i);
  if (phrase) {
    var dated = parseLooseDate_(phrase[0], issueKey);
    if (dated) return { date: dated, source: 'phrase' };
  }
  return { date: '', source: '' };
}

function addDaysKey_(key, days) {
  var parts = String(key || '').split('-');
  if (parts.length !== 3) return '';
  var dt = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  dt.setUTCDate(dt.getUTCDate() + Number(days || 0));
  return dt.toISOString().slice(0, 10);
}

function defaultNewsExpiry_(fromKey, weeks) {
  var n = Number(weeks);
  if (!n || n < 1) n = NEWS_DEFAULT_WEEKS_;
  return addDaysKey_(fromKey, Math.round(n * 7));
}

function issueDateFromNewsSubject_(subject) {
  var cleaned = cleanEmailSubject_(subject).subject;
  var buzz = cleaned.match(/Weekly Buzz\s*[-–]\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i);
  if (buzz) return buzz[3] + '-' + pad2_(Number(buzz[1])) + '-' + pad2_(Number(buzz[2]));
  var pr = cleaned.match(/Pizza Ranch News\s+(\d{1,2})-(\d{1,2})-(\d{4})/i);
  if (pr) return pr[3] + '-' + pad2_(Number(pr[1])) + '-' + pad2_(Number(pr[2]));
  return '';
}

function newsOriginOk_(msg, brand) {
  var from = extractEmailAddress_(msg && msg.from);
  if (brand === 'ziggis') {
    return from === 'hqcommunication@ziggiscoffee.com' || from === 'chad.brenneman@ziggiscoffee.com';
  }
  if (brand === 'ranch') {
    return from === 'andreas-pizzaranch.com@shared1.ccsend.com' ||
      from === 'b6ranch@pizzaranch.com' ||
      from === 'wentzville@pizzaranch.com' ||
      from === 'cottleville@pizzaranch.com';
  }
  return false;
}

function newsBrandFromMessage_(msg) {
  var cleaned = cleanEmailSubject_(msg && msg.subject);
  var brand = '';
  if (/weekly buzz/i.test(cleaned.subject)) brand = 'ziggis';
  else if (/pizza ranch news/i.test(cleaned.subject)) brand = 'ranch';
  if (!brand || !newsOriginOk_(msg, brand)) return '';
  return brand;
}

function pizzaRanchTitleMatch_(html, fromIndex) {
  var slice = html.slice(fromIndex);
  var re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  var match;
  while ((match = re.exec(slice))) {
    var inner = match[1] || '';
    var span = inner.match(/<span\b([^>]*)>([\s\S]*?)<\/span>/i);
    if (!span) continue;
    var style = '';
    var styleMatch = String(span[1] || '').match(/\bstyle\s*=\s*("([^"]*)"|'([^']*)')/i);
    if (styleMatch) style = (styleMatch[2] || styleMatch[3] || '').toLowerCase();
    var hasSize = /font-size\s*:\s*20px/.test(style);
    var hasBold = /font-weight\s*:\s*bold/.test(style);
    if (hasSize && hasBold) {
      return {
        index: fromIndex + match.index,
        end: fromIndex + match.index + match[0].length,
        title: collapseSpace_(stripTags_(span[2]))
      };
    }
  }
  return null;
}

function parsePizzaRanchNews_(html, issueDate) {
  var body = stripForwardingChrome_(html);
  var footer = body.search(/Pizza Ranch Inc\.\s*\|/i);
  if (footer !== -1) body = body.slice(0, footer);
  var articles = [];
  var cursor = 0;
  var first = pizzaRanchTitleMatch_(body, 0);
  while (first) {
    var next = pizzaRanchTitleMatch_(body, first.end);
    var chunk = body.slice(first.end, next ? next.index : body.length);
    var title = first.title;
    if (title) {
      var expiry = extractNewsExpiry_(title + ' ' + chunk, issueDate);
      articles.push({
        title: title,
        html: sanitizeNewsHtml_(chunk),
        text: normalizeNewsText_(chunk),
        titleKey: normalizeNewsTitle_(title),
        hash: newsContentHash_(normalizeNewsText_(title + ' ' + chunk)),
        expiresOn: expiry.date,
        expirySource: expiry.source
      });
    }
    if (!next) break;
    first = next;
    cursor = first.end;
  }
  return articles;
}

function parseZiggisWeeklyBuzz_(html, issueDate) {
  var body = stripForwardingChrome_(html);
  var footer = body.search(/\*This information is for internal communications/i);
  if (footer !== -1) body = body.slice(0, footer);
  var articles = [];
  var re = /<h2\b[^>]*class="[^"]*mc-toc-title[^"]*"[^>]*>([\s\S]*?)<\/h2>/gi;
  var match;
  var found = [];
  while ((match = re.exec(body))) {
    found.push({ index: match.index, end: match.index + match[0].length, title: collapseSpace_(stripTags_(match[1])) });
  }
  for (var i = 0; i < found.length; i++) {
    var chunk = body.slice(found[i].end, i + 1 < found.length ? found[i + 1].index : body.length);
    var title = found[i].title;
    if (!title) continue;
    var expiry = extractNewsExpiry_(title + ' ' + chunk, issueDate);
    articles.push({
      title: title,
      html: sanitizeNewsHtml_(chunk),
      text: normalizeNewsText_(chunk),
      titleKey: normalizeNewsTitle_(title),
      hash: newsContentHash_(normalizeNewsText_(title + ' ' + chunk)),
      expiresOn: expiry.date,
      expirySource: expiry.source
    });
  }
  return articles;
}

function parseNewsEmail_(msg) {
  msg = msg || {};
  var cleaned = cleanEmailSubject_(msg.subject);
  if (cleaned.reply) return { ignore: true, reason: 'reply', articles: [] };
  var brand = newsBrandFromMessage_(msg);
  if (!brand) return { ignore: true, reason: 'out-of-scope', articles: [] };
  var html = msg.html || msg.body || msg.text || '';
  var issueDate = issueDateFromNewsSubject_(cleaned.subject) || (msg.receivedKey || '');
  var articles = brand === 'ziggis' ? parseZiggisWeeklyBuzz_(html, issueDate) : parsePizzaRanchNews_(html, issueDate);
  return {
    ignore: false,
    brand: brand,
    issueDate: issueDate,
    subject: cleaned.subject,
    articles: articles
  };
}

function newsDedupeDecision_(existing, incoming) {
  if (!incoming) return { action: 'skip' };
  if (existing && (existing.expired === true || existing.expired === 'true' || existing.deleted === true || existing.deleted === 'true')) {
    return { action: 'skip-expired' };
  }
  if (!existing) return { action: 'insert' };
  var existingHash = existing.textHash || existing.hash || '';
  if (String(existingHash) === String(incoming.hash || '')) return { action: 'skip-unchanged' };
  return { action: 'update' };
}
