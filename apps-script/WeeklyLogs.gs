// Weekly checklists and per-job sign-off.
//
// A weekly checklist (scheduleKind 'weekly') has a "complete by" weekday
// (weeklyDay, 0 = Sunday ... 6 = Saturday). Its week runs from the day after
// the complete-by day through the complete-by day, Chicago time. The entry for
// a week is stored under the week's complete-by date (dayKey) with slotKey
// 'week', so each week is its own copy and earlier weeks stay in history.
//
// Per-job sign-off (jobSignoff) is on by default for weekly checklists and can
// be turned on for other checklists. Each job is saved as it is checked, with
// who checked it and when (LogAnswers columns checkedByUserId, checkedByName,
// checkedAt). The checklist stays open, keeping the jobs done so far, until
// the day or week ends. Jobs still open after that show as missed in history.
//
// New columns are added at the end of their tabs the first time a checklist is
// saved or a job is checked. Older rows read as blank: daily/windows schedule,
// sign-off off.

var LOG_WEEKDAY_NAMES_ = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
var LOG_MAX_LINES_ = 80;

function logIsWeekly_(template) {
  return String(template && template.scheduleKind || '').toLowerCase() === 'weekly';
}

function logWeeklyDay_(template) {
  var n = Number(template && template.weeklyDay);
  if (!isFinite(n) || n < 0 || n > 6 || String(template.weeklyDay == null ? '' : template.weeklyDay).trim() === '') return 4;
  return Math.floor(n);
}

function logJobSignoff_(template) {
  if (!template) return false;
  var raw = template.jobSignoff;
  if (raw == null || String(raw).trim() === '') return logIsWeekly_(template);
  return logFlag_(raw);
}

function logWeekdayOfKey_(key) {
  var p = String(key).split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
}

function logAddDays_(key, days) {
  return addCalendarDaysKey_(parseDueCalendarDay_(key), days).key;
}

// The complete-by date of the week that contains dayKey.
function logWeekEndFor_(dayKey, weeklyDay) {
  var add = (weeklyDay - logWeekdayOfKey_(dayKey) + 7) % 7;
  return logAddDays_(dayKey, add);
}

function logWeekLabel_(startKey, endKey) {
  return 'Week of ' + logShortDay_(startKey) + ' – ' + logShortDay_(endKey);
}

function logShortDay_(key) {
  var p = String(key).split('-').map(Number);
  var names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return names[p[1] - 1] + ' ' + p[2];
}

function logWeeklySlot_(template, weekEndKey) {
  var day = logWeeklyDay_(template);
  return {
    start: 0,
    due: 24 * 60,
    key: 'week',
    label: 'Complete by ' + LOG_WEEKDAY_NAMES_[day] + ', ' + logShortDay_(weekEndKey)
  };
}

// Where a checklist stands for a given day: the day itself, or for weekly
// checklists the week that contains that day.
function logPeriodFor_(template, dayKey) {
  if (!logIsWeekly_(template)) {
    return { dayKey: dayKey, weekly: false, startKey: dayKey, endKey: dayKey };
  }
  var end = logWeekEndFor_(dayKey, logWeeklyDay_(template));
  return { dayKey: end, weekly: true, startKey: logAddDays_(end, -6), endKey: end };
}

function logPeriodEnded_(period, clock) {
  return period.endKey < clock.key;
}

function logCanManageJobs_(user, store) {
  if (isAdmin_(user)) return true;
  var level = String(roleAtStore_(user, store) || '').toLowerCase();
  return (STORE_LEVEL_RANK_[level] || 0) >= STORE_LEVEL_RANK_.manager;
}

function logEnsureJobColumns_() {
  if (SCHEMA_READONLY_) return;
  ensureNamedColumns_('LogAnswers', ['checkedByUserId', 'checkedByName', 'checkedAt']);
  ensureNamedColumns_('LogTemplates', ['weeklyDay', 'jobSignoff']);
}

// Adds progress to an occurrence for sign-off checklists.
function logJobProgress_(template, store, occurrence, entry, answersByEntry, clock) {
  if (!logJobSignoff_(template)) return occurrence;
  var items = logItemsFor_(template.templateId);
  var answers = {};
  if (entry && entry.entryId) {
    var rows = answersByEntry ? (answersByEntry[String(entry.entryId)] || []) : logAnswersFor_(entry.entryId);
    rows.forEach(function (row) { answers[String(row.itemId)] = row; });
  }
  var done = 0;
  var open = [];
  items.forEach(function (item) {
    var a = answers[String(item.itemId)];
    if (a && logFlag_(a.checked)) done++;
    else open.push(String(item.label || ''));
  });
  var period = logPeriodFor_(template, occurrence.dayKey);
  var ended = logPeriodEnded_(period, clock);
  occurrence.jobSignoff = true;
  occurrence.jobsTotal = items.length;
  occurrence.jobsDone = done;
  occurrence.jobsLeft = items.length - done;
  occurrence.openJobs = open;
  occurrence.periodEnded = ended;
  occurrence.missedJobs = ended ? open.length : 0;
  if (logIsWeekly_(template)) {
    occurrence.weekly = true;
    occurrence.weekStart = period.startKey;
    occurrence.weekEnd = period.endKey;
    occurrence.slotLabel = logWeeklySlot_(template, period.endKey).label;
    occurrence.dueLabel = occurrence.slotLabel;
  }
  if (items.length && done === items.length) occurrence.status = 'done';
  else if (ended) occurrence.status = 'missed';
  else occurrence.status = 'due';
  return occurrence;
}

// Today's list: replace the per-day rows for weekly templates with this week's row.
function logWeeklyTodayItems_(store, templates, clock, byWindow, answersByEntry) {
  var out = [];
  templates.forEach(function (template) {
    if (!logIsWeekly_(template)) return;
    if (!templateAppliesToStore_(template, store)) return;
    var period = logPeriodFor_(template, clock.key);
    var slot = logWeeklySlot_(template, period.endKey);
    var key = logWindowKey_(template.templateId, store, period.dayKey, slot.key);
    var occ = logOccurrence_(template, store, period.dayKey, slot, clock, byWindow[key] || null, answersByEntry);
    out.push(logJobProgress_(template, store, occ, byWindow[key] || null, answersByEntry, clock));
  });
  return out;
}

function logDecorateToday_(payload, user) {
  if (!payload || !Array.isArray(payload.items)) return payload;
  var clock = chicagoNowClock_();
  var templates = {};
  logTemplates_().forEach(function (t) { templates[String(t.templateId)] = t; });
  var byWindow = logEntriesByWindow_(logEntries_());
  var answersByEntry = logAnswersByEntry_();
  var items = payload.items.filter(function (item) {
    var t = templates[String(item.templateId)];
    return !(t && logIsWeekly_(t));
  }).map(function (item) {
    var t = templates[String(item.templateId)];
    if (!t) return item;
    var key = logWindowKey_(t.templateId, item.store, item.dayKey, item.slotKey);
    return logJobProgress_(t, item.store, item, byWindow[key] || null, answersByEntry, clock);
  });
  var stores = (payload.stores || []).map(function (s) { return s.code; });
  var active = logTemplates_().filter(function (row) { return logRowActive_(row.active); });
  stores.forEach(function (store) {
    items = items.concat(logWeeklyTodayItems_(store, active, clock, byWindow, answersByEntry));
  });
  payload.items = items;
  return payload;
}

// Form: weekly day keys snap to the week; add per-job credit and permissions.
function logResolveFormDay_(template, dayKey) {
  if (!logIsWeekly_(template)) return { dayKey: dayKey, slotKey: null };
  var asked = dayKey || chicagoNowClock_().key;
  var key = logDayKey_(asked);
  var period = logPeriodFor_(template, key);
  var current = logPeriodFor_(template, chicagoNowClock_().key);
  if (period.endKey > current.endKey) throw fail_('That checklist is not open yet.', 'bad-request');
  return { dayKey: period.endKey, slotKey: 'week' };
}

function logDecorateForm_(form, user) {
  var template = findLogTemplate_(form.template.templateId);
  form.template.scheduleKind = String(template.scheduleKind || 'daily');
  form.template.weeklyDay = logIsWeekly_(template) ? logWeeklyDay_(template) : '';
  form.template.jobSignoff = logJobSignoff_(template);
  if (!logJobSignoff_(template)) return form;
  var clock = chicagoNowClock_();
  var period = logPeriodFor_(template, form.dayKey);
  var ended = logPeriodEnded_(period, clock);
  var key = logWindowKey_(template.templateId, form.store, form.dayKey, form.slotKey);
  var entry = logEntryByWindow_(key);
  var answers = {};
  logAnswersFor_(entry && entry.entryId).forEach(function (row) { answers[String(row.itemId)] = row; });
  var manager = logCanManageJobs_(user, form.store);
  var done = 0;
  form.items.forEach(function (item) {
    var a = answers[String(item.itemId)];
    var checked = !!(a && logFlag_(a.checked));
    item.checked = checked;
    item.checkedByName = checked && a ? String(a.checkedByName || '') : '';
    item.checkedByUserId = checked && a ? String(a.checkedByUserId || '') : '';
    item.checkedAt = checked && a ? String(a.checkedAt || '') : '';
    item.missed = !checked && ended;
    item.canUncheck = checked && !ended && (manager || String(a.checkedByUserId || '') === String(user.userId || ''));
    if (checked) done++;
  });
  form.jobSignoff = true;
  form.jobsTotal = form.items.length;
  form.jobsDone = done;
  form.jobsLeft = form.items.length - done;
  form.openJobs = form.items.filter(function (i) { return !i.checked; }).map(function (i) { return i.label; });
  form.periodEnded = ended;
  form.canManageJobs = manager;
  form.weekly = logIsWeekly_(template);
  if (form.weekly) {
    form.weekStart = period.startKey;
    form.weekEnd = period.endKey;
    form.slotLabel = logWeekLabel_(period.startKey, period.endKey) + ' · ' + logWeeklySlot_(template, period.endKey).label;
  }
  if (form.occurrence) logJobProgress_(template, form.store, form.occurrence, entry, null, clock);
  return form;
}

function saveLogJob_(body, user) {
  ensureLogSheets_();
  logEnsureJobColumns_();
  var store = requireCapabilityAtStore_(user, body.store, 'logs');
  var template = findLogTemplate_(body.templateId);
  if (!logRowActive_(template.active)) throw fail_('That checklist is turned off.', 'bad-request');
  if (!templateAppliesToStore_(template, store)) throw fail_('That checklist is not used at ' + store + '.', 'bad-store');
  if (!logJobSignoff_(template)) throw fail_('This checklist is saved all at once.', 'bad-request');
  var clock = chicagoNowClock_();
  var asked = logDayKey_(body.dayKey || clock.key);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asked)) throw fail_('That date was not understood.', 'bad-request');
  var resolved = logResolveFormDay_(template, asked);
  var dayKey = resolved.dayKey;
  var slot = logIsWeekly_(template) ? logWeeklySlot_(template, dayKey) : logFindSlot_(template, body.slotKey);
  var period = logPeriodFor_(template, dayKey);
  if (!logIsWeekly_(template) && dayKey > clock.key) throw fail_('That checklist is not open yet.', 'bad-request');
  if (logPeriodEnded_(period, clock)) throw fail_(logIsWeekly_(template) ? 'That week has ended.' : 'That day has ended.', 'bad-request');
  var item = null;
  logItemsFor_(template.templateId).forEach(function (row) { if (String(row.itemId) === String(body.itemId || '')) item = row; });
  if (!item) throw fail_('That job is not on this checklist.', 'bad-request');
  var want = logFlag_(body.checked);

  var windowKey = logWindowKey_(template.templateId, store, dayKey, slot.key);
  var entry = logEntryByWindow_(windowKey);
  var stamp = now_().toISOString();
  var entryId = entry ? String(entry.entryId) : Utilities.getUuid();
  if (!entry) {
    appendRowByHeaders_(getSheet_('LogEntries'), {
      entryId: entryId,
      templateId: String(template.templateId),
      templateName: String(template.name || ''),
      logType: String(template.logType || 'check'),
      store: store,
      dayKey: dayKey,
      windowKey: windowKey,
      slotKey: slot.key,
      slotLabel: slot.label,
      dueMinutes: slot.due,
      status: 'open',
      createdAt: stamp
    });
  }
  var existing = null;
  logAnswersFor_(entryId).forEach(function (row) { if (String(row.itemId) === String(item.itemId)) existing = row; });
  var wasChecked = !!(existing && logFlag_(existing.checked));
  if (!want && wasChecked) {
    var mine = String(existing.checkedByUserId || '') === String(user.userId || '');
    if (!mine && !logCanManageJobs_(user, store)) {
      throw fail_('Only ' + (String(existing.checkedByName || '') || 'the person who checked it') + ' or a manager can uncheck this job.', 'forbidden');
    }
  }
  if (want && wasChecked) {
    // Already credited to whoever checked it first. Leave that credit alone.
  } else {
    var fields = {
      checked: want ? 'true' : 'false',
      checkedByUserId: want ? String(user.userId || '') : '',
      checkedByName: want ? String(user.name || '') : '',
      checkedAt: want ? stamp : ''
    };
    if (body.note !== undefined) fields.note = clipText_(body.note, 2000, 'Note');
    if (existing) {
      writeSheetFields_('LogAnswers', 'answerId', existing.answerId, fields);
    } else {
      fields.answerId = Utilities.getUuid();
      fields.entryId = entryId;
      fields.itemId = String(item.itemId);
      fields.label = String(item.label || '');
      fields.followUp = 'none';
      appendRowByHeaders_(getSheet_('LogAnswers'), fields);
    }
  }
  // Done when every job is checked; otherwise still open.
  var answers = {};
  logAnswersFor_(entryId).forEach(function (row) { answers[String(row.itemId)] = row; });
  var items = logItemsFor_(template.templateId);
  var allDone = items.length > 0 && items.every(function (row) {
    var a = answers[String(row.itemId)];
    return a && logFlag_(a.checked);
  });
  writeSheetFields_('LogEntries', 'entryId', entryId, allDone ? {
    status: 'done',
    completedByUserId: String(user.userId || ''),
    completedByName: String(user.name || ''),
    completedByEmail: String(user.email || ''),
    completedAt: stamp
  } : { status: 'open', completedByUserId: '', completedByName: '', completedByEmail: '', completedAt: '' });
  return logDecorateForm_(logFormPayload_(template, store, dayKey, slot, user), user);
}

// History: add job counts, missed jobs, and weekly rows (including weeks
// nobody touched). Managers and up only, same as the rest of history.
function logDecorateReport_(report, user, body) {
  if (!report || !Array.isArray(report.entries)) return report;
  var clock = chicagoNowClock_();
  var templates = {};
  logTemplates_().forEach(function (t) { templates[String(t.templateId)] = t; });
  var entriesById = {};
  logEntries_().forEach(function (e) { entriesById[String(e.entryId)] = e; });
  var answersByEntry = logAnswersByEntry_();
  report.entries.forEach(function (row) {
    var t = templates[String(row.templateId)];
    if (!t || !logJobSignoff_(t)) return;
    var entry = entriesById[String(row.entryId)];
    var occ = logJobProgress_(t, row.store, { dayKey: row.dayKey, status: row.status }, entry, answersByEntry, clock);
    row.jobSignoff = true;
    row.jobsTotal = occ.jobsTotal;
    row.jobsDone = occ.jobsDone;
    row.jobsLeft = occ.jobsLeft;
    row.openJobs = occ.openJobs;
    row.missedJobs = occ.missedJobs;
    row.status = occ.status;
    if (occ.weekly) {
      row.weekly = true;
      row.weekStart = occ.weekStart;
      row.slotLabel = logWeekLabel_(occ.weekStart, occ.weekEnd);
    }
    row.jobs = logJobDetails_(t, entry, answersByEntry, occ.periodEnded);
  });
  // Weekly occurrences that have no entry at all still belong in history.
  var stores = report.stores.map(function (s) { return s.code; });
  var storeFilter = String(body && body.store || '').trim().toUpperCase();
  if (storeFilter && storeFilter !== 'ALL') stores = stores.filter(function (s) { return s === storeFilter; });
  var templateFilter = String(body && body.templateId || '').trim();
  var have = {};
  logEntries_().forEach(function (e) { have[String(e.windowKey)] = true; });
  var extra = [];
  logTemplates_().forEach(function (t) {
    if (!logIsWeekly_(t) || !logRowActive_(t.active)) return;
    if (templateFilter && String(t.templateId) !== templateFilter) return;
    stores.forEach(function (store) {
      if (!templateAppliesToStore_(t, store)) return;
      var end = logWeekEndFor_(report.from, logWeeklyDay_(t));
      for (var guard = 0; guard < 60 && logAddDays_(end, -6) <= report.to; guard++) {
        var key = logWindowKey_(t.templateId, store, end, 'week');
        var period = logPeriodFor_(t, end);
        if (!have[key] && period.startKey <= clock.key && logSlotLive_(t, end, { due: 24 * 60 }) && period.startKey >= String(logDayKey_(t.createdAt) || '0000')) {
          var occ = logJobProgress_(t, store, { dayKey: end, status: '' }, null, answersByEntry, clock);
          extra.push({
            entryId: '',
            templateId: String(t.templateId),
            name: String(t.name || ''),
            logType: String(t.logType || 'check'),
            store: store,
            dayKey: end,
            slotKey: 'week',
            slotLabel: logWeekLabel_(period.startKey, end),
            status: occ.status,
            completedByName: '',
            completedAt: '',
            issueCount: 0,
            wasteTotal: 0,
            jobSignoff: true,
            weekly: true,
            weekStart: period.startKey,
            jobsTotal: occ.jobsTotal,
            jobsDone: 0,
            jobsLeft: occ.jobsTotal,
            openJobs: occ.openJobs,
            missedJobs: occ.missedJobs,
            jobs: logJobDetails_(t, null, answersByEntry, occ.periodEnded)
          });
        }
        end = logAddDays_(end, 7);
      }
    });
  });
  report.entries = report.entries.concat(extra);
  report.entries.sort(function (a, b) {
    if (a.dayKey === b.dayKey) return String(a.name).localeCompare(String(b.name));
    return a.dayKey < b.dayKey ? 1 : -1;
  });
  return report;
}

function logJobDetails_(template, entry, answersByEntry, ended) {
  var answers = {};
  if (entry && entry.entryId) (answersByEntry[String(entry.entryId)] || []).forEach(function (a) { answers[String(a.itemId)] = a; });
  return logItemsFor_(template.templateId).map(function (item) {
    var a = answers[String(item.itemId)];
    var checked = !!(a && logFlag_(a.checked));
    return {
      itemId: String(item.itemId),
      label: String(item.label || ''),
      checked: checked,
      checkedByName: checked && a ? String(a.checkedByName || '') : '',
      checkedAt: checked && a ? String(a.checkedAt || '') : '',
      missed: !checked && !!ended
    };
  });
}

// Template fields for weekly and sign-off, from the Builder form.
function logNormalizeWeekly_(body, schedule) {
  var kind = String(body.scheduleKind || 'daily').toLowerCase().trim();
  if (kind !== 'weekly') return schedule;
  var raw = body.weeklyDay;
  var day = Number(raw);
  if (String(raw == null ? '' : raw).trim() === '' || !isFinite(day) || day < 0 || day > 6) {
    throw fail_('Pick the day this weekly checklist must be complete by.', 'bad-request');
  }
  return { scheduleKind: 'weekly', dueTime: '', windowEveryHours: '', windowFrom: '', windowTo: '', weeklyDay: String(Math.floor(day)) };
}

function logNormalizeSignoff_(body, scheduleKind) {
  if (body.jobSignoff === undefined || body.jobSignoff === null || body.jobSignoff === '') return scheduleKind === 'weekly' ? 'true' : 'false';
  return logFlag_(body.jobSignoff) ? 'true' : 'false';
}

function logWeeklyOccurrence_(template, store, clock) {
  var period = logPeriodFor_(template, clock.key);
  var slot = logWeeklySlot_(template, period.endKey);
  var key = logWindowKey_(template.templateId, store, period.dayKey, slot.key);
  var entry = logEntryByWindow_(key);
  return logJobProgress_(template, store, logOccurrence_(template, store, period.dayKey, slot, clock, entry), entry, null, clock);
}
