// Store Daily Sales & Labor dashboard panel embedded on the B6 Hub Home page.
// Zero real financial or guest data lives in this file; all numbers and guest
// comments are fetched from the private Apps Script backend (getSalesDashboard) behind login.

export const STORE_ORDER = ["WPR", "CPR", "WZ", "SPZ"];

export const STORE_META = {
  WPR: { code: "WPR", name: "Pizza Ranch Wentzville", shortName: "WPR", brand: "ranch" },
  CPR: { code: "CPR", name: "Pizza Ranch Cottleville", shortName: "CPR", brand: "ranch" },
  WZ: { code: "WZ", name: "Ziggi's Wentzville", shortName: "WZ", brand: "ziggis" },
  SPZ: { code: "SPZ", name: "Ziggi's St. Peters", shortName: "SPZ", brand: "ziggis" },
};

// Combined views. A viewer only gets one when they can see BOTH member stores.
export const COMBINED_META = {
  PR: { code: "PR", name: "Pizza Ranch (WPR + CPR)", shortName: "PR", brand: "ranch", members: ["WPR", "CPR"] },
  Z: { code: "Z", name: "Ziggi's (WZ + SPZ)", shortName: "Z", brand: "ziggis", members: ["WZ", "SPZ"] },
};

export const SELECTOR_ORDER = ["PR", "WPR", "CPR", "Z", "WZ", "SPZ"];

export function selectorCodes(authorizedStores, stores) {
  const auth = Array.isArray(authorizedStores) ? authorizedStores : [];
  return SELECTOR_ORDER.filter((code) => {
    const combo = COMBINED_META[code];
    if (!combo) return auth.indexOf(code) !== -1;
    return combo.members.every((m) => auth.indexOf(m) !== -1 && Boolean(stores && stores[m]));
  });
}

export const QUALTRICS_LABELS = {
  gli: "GLI (Guest Loyalty Index)",
  osat: "OSAT (Overall Satisfaction)",
  value: "Value",
  buffet_fully_stocked: "Buffet Fully Stocked",
  cleanliness: "Cleanliness",
  byw: "BYW (Buffet Your Way)",
  welcomed_and_appreciated: "Welcomed & Appreciated",
  food_quality: "Food Quality",
  otd_accuracy: "OTD Accuracy",
  food_variety: "Food Variety",
};

const PRESET_ORDER = ["mtd", "lastWeek", "lastMonth", "last3Months"];
const COMMENT_AUTO_ADVANCE_MS = 7000;
const LATEST_COMMENTS_COUNT = 20;

function isFiniteNum(v) {
  return typeof v === "number" && Number.isFinite(v);
}

export function formatUsd(n) {
  if (!isFiniteNum(n)) return "—";
  return "$" + Math.round(n).toLocaleString("en-US");
}

export function formatUsd2(n) {
  if (!isFiniteNum(n)) return "—";
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatPct(n) {
  if (!isFiniteNum(n)) return "—";
  return n.toFixed(1) + "%";
}

export function formatHours(n) {
  if (!isFiniteNum(n)) return "—";
  return n.toFixed(1) + " hrs";
}

export function formatInt(n) {
  if (!isFiniteNum(n)) return "—";
  return Math.round(n).toLocaleString("en-US");
}

export function pctChange(cur, prev) {
  if (!isFiniteNum(cur) || !isFiniteNum(prev) || prev <= 0) return null;
  return ((cur / prev) - 1) * 100;
}

export function formatDeltaPct(delta) {
  if (!isFiniteNum(delta)) return "";
  return (delta >= 0 ? "+" : "") + delta.toFixed(1) + "% vs LY";
}

export function formatPtsDelta(pts, suffix) {
  if (!isFiniteNum(pts)) return "";
  const sign = pts >= 0 ? "+" : "";
  return sign + pts.toFixed(1) + " pts" + (suffix ? " " + suffix : "");
}

export function formatShortDate(iso) {
  const s = String(iso || "").slice(0, 10);
  const parts = s.split("-").map(Number);
  if (parts.length !== 3 || parts.some((p) => !p)) return s || "—";
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])));
}

export function formatRangeLabel(startIso, endIso) {
  const a = String(startIso || "").slice(0, 10);
  const b = String(endIso || "").slice(0, 10);
  if (!a && !b) return "—";
  const fmt = (iso) => {
    const p = iso.split("-").map(Number);
    if (p.length !== 3 || p.some((x) => !x)) return iso;
    return p[1] + "/" + p[2];
  };
  return a === b || !b ? fmt(a) : fmt(a) + "–" + fmt(b);
}

export function formatUpdatedAtCT(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
  return formatted + " CT";
}

// Shows only a reviewer's first name, matching firstNameOnly_ in apps-script/Code.gs.
const GENERIC_REVIEWER_NAMES = ["anonymous", "guest", "valued guest", "verified guest", "google user", "a google user"];

export function firstNameOnly(name) {
  const s = String(name == null ? "" : name).replace(/\s+/g, " ").trim();
  if (!s || GENERIC_REVIEWER_NAMES.indexOf(s.toLowerCase()) !== -1) return s;
  const parts = s.split(" ");
  let first = parts[0];
  if (/^(dr|mr|mrs|ms)\.?$/i.test(first) && parts.length > 1) first = parts[1];
  if (/,$/.test(first) && parts.length > 1) first = parts[1];
  first = first.replace(/,$/, "");
  const initials = first.match(/^([^\s.]\.)[^\s.]+\.$/);
  return initials ? initials[1] : first;
}

export function sanitizeDisplayText(text) {
  const s = String(text == null ? "" : text).trim();
  if (!s) return "";
  return s
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted]")
    .replace(/(?:\+?1[-.\s]?)?(?:\(\d{3}\)|\d{3})[-.\s]?\d{3}[-.\s]?\d{4}\b/g, "[redacted]");
}

export function computeMetrics(row) {
  if (!row || typeof row !== "object") {
    return {
      netSales: null,
      laborDollars: null,
      laborHours: null,
      otHours: null,
      tCount: null,
      laborPending: false,
      laborPct: null,
      spmh: null,
      avgTicket: null,
      ly: null,
    };
  }
  const netSales = isFiniteNum(row.netSales) ? row.netSales : null;
  const laborDollars = isFiniteNum(row.laborDollars) ? row.laborDollars : null;
  const laborHours = isFiniteNum(row.laborHours) ? row.laborHours : null;
  const otHours = isFiniteNum(row.otHours) ? row.otHours : null;
  const tCount = isFiniteNum(row.tCount) && row.tCount > 0 ? row.tCount : null;
  const laborPending = Boolean(row.laborPending) || (netSales !== null && netSales > 0 && (laborHours === null || laborHours <= 0) && (laborDollars === null || laborDollars <= 0));

  const laborPct = !laborPending && netSales !== null && netSales > 0 && laborDollars !== null
    ? (laborDollars / netSales) * 100
    : null;
  const spmh = !laborPending && netSales !== null && laborHours !== null && laborHours > 0
    ? netSales / laborHours
    : null;
  const avgTicket = netSales !== null && tCount !== null && tCount > 0
    ? netSales / tCount
    : null;

  let ly = null;
  if (row.ly && typeof row.ly === "object") {
    const lySales = isFiniteNum(row.ly.netSales) && row.ly.netSales > 0 ? row.ly.netSales : null;
    const lyLabor = isFiniteNum(row.ly.laborDollars) && row.ly.laborDollars >= 0 ? row.ly.laborDollars : null;
    const lyHours = isFiniteNum(row.ly.laborHours) && row.ly.laborHours > 0 ? row.ly.laborHours : null;
    const lyTCount = isFiniteNum(row.ly.tCount) && row.ly.tCount > 0 ? row.ly.tCount : null;
    const lySpmh = lySales !== null && lyHours !== null ? lySales / lyHours : null;
    const lyLaborPct = lySales !== null && lyLabor !== null ? (lyLabor / lySales) * 100 : null;
    const lyAvgTicket = lySales !== null && lyTCount !== null ? lySales / lyTCount : null;
    ly = {
      netSales: lySales,
      netSalesPct: pctChange(netSales, lySales),
      spmh: lySpmh,
      spmhPct: pctChange(spmh, lySpmh),
      laborPct: lyLaborPct,
      laborPctPts: isFiniteNum(laborPct) && isFiniteNum(lyLaborPct) ? laborPct - lyLaborPct : null,
      tCount: lyTCount,
      tCountPct: pctChange(tCount, lyTCount),
      avgTicket: lyAvgTicket,
      avgTicketPct: pctChange(avgTicket, lyAvgTicket),
    };
  }

  return {
    netSales,
    laborDollars,
    laborHours,
    otHours,
    tCount,
    laborPending,
    laborPct,
    spmh,
    avgTicket,
    ly,
  };
}

// ---------------------------------------------------------------------------
// Four-week comparisons and combined (two-store) views
// ---------------------------------------------------------------------------

const TREND_WEEKS = 4;
// How far back to look for four open periods when some were closed or not reported.
const TREND_LOOKBACK_WEEKS = 10;
const TREND_MIN_POINTS = 2;
const TREND_FLAT_PCT = 0.05;
const ALL_WEEK_OFFSETS = [0, 1, 2, 3, 4, 5, 6];
const SUM_FIELDS = ["netSales", "laborDollars", "laborHours", "otHours", "tCount"];
const LABOR_FIELDS = ["laborDollars", "laborHours", "otHours"];

function isoDay(v) {
  return String(v || "").slice(0, 10);
}

// Calendar-only math in UTC, so daylight saving changes can never shift a day.
export function shiftIsoDate(iso, days) {
  const p = isoDay(iso).split("-").map(Number);
  if (p.length !== 3 || p.some((x) => !x)) return "";
  return new Date(Date.UTC(p[0], p[1] - 1, p[2] + days)).toISOString().slice(0, 10);
}

function weekdayShort(iso) {
  return formatShortDate(iso).slice(0, 3);
}

function rowsFor(store, view) {
  const rows = store && (view === "weekly" ? store.weekly : store.daily);
  return Array.isArray(rows) ? rows.filter(Boolean) : [];
}

function rowKey(row, view) {
  return isoDay(view === "weekly" ? row.weekStart : row.date);
}

function findReported(store, view, key) {
  return rowsFor(store, view).find((r) => rowKey(r, view) === key && isFiniteNum(r.netSales)) || null;
}

// Which days (0-6 from weekStart) a weekly row covers. Null when that is unknown.
function weekOffsets(store, week) {
  const reported = isFiniteNum(week.daysReported) ? week.daysReported : (week.partial ? null : 7);
  if (reported === null) return null;
  if (reported >= 7) return ALL_WEEK_OFFSETS;
  const start = isoDay(week.weekStart);
  if (Array.isArray(week.missingDates)) {
    const missing = week.missingDates.map(isoDay);
    const left = ALL_WEEK_OFFSETS.filter((o) => missing.indexOf(shiftIsoDate(start, o)) === -1);
    if (left.length === reported) return left;
  }
  const seen = ALL_WEEK_OFFSETS.filter((o) => findReported(store, "daily", shiftIsoDate(start, o)));
  return seen.length === reported ? seen : null;
}

// Adds rows together. A field is null unless every row has it, and labor is
// pending if any row's labor is pending, so sales and labor always cover the same stores and days.
function sumRows(rows) {
  const metrics = rows.map(computeMetrics);
  const laborPending = metrics.some((m) => m.laborPending);
  const out = { laborPending };
  SUM_FIELDS.forEach((f) => {
    const usable = metrics.length > 0
      && metrics.every((m) => isFiniteNum(m[f]))
      && !(laborPending && LABOR_FIELDS.indexOf(f) !== -1);
    out[f] = usable ? metrics.reduce((sum, m) => sum + m[f], 0) : null;
  });
  return out;
}

// The rows of a prior week that match the selected week's days. Null when they can't be matched.
function matchingWeekRows(store, priorWeek, offsets) {
  const priorOffsets = weekOffsets(store, priorWeek);
  if (!priorOffsets || !offsets.every((o) => priorOffsets.indexOf(o) !== -1)) return null;
  if (priorOffsets.length === offsets.length) return [priorWeek];
  const days = offsets.map((o) => findReported(store, "daily", shiftIsoDate(priorWeek.weekStart, o)));
  return days.every(Boolean) ? days : null;
}

function makeTrend(pct, count, lowerIsGood, labelFor) {
  if (!isFiniteNum(pct)) return null;
  const flat = Math.abs(pct) < TREND_FLAT_PCT;
  const good = lowerIsGood ? pct < 0 : pct > 0;
  return {
    pct,
    count,
    tone: flat ? "neutral" : good ? "good" : "bad",
    text: flat ? "0.0%" : (pct > 0 ? "+" : "") + pct.toFixed(1) + "%",
    label: labelFor(count),
  };
}

// Compares one day with the same weekday, or one week with the weeks before it, over the four
// most recent open periods. A closed holiday (no row, or no sales) is skipped and an earlier week takes
// its place. Pass one store, or both stores of a combined view. A prior period only counts when
// exactly the same stores (and, for weeks, the same days) reported.
export function computeTrends(stores, view, periodKey) {
  const none = { netSales: null, laborDollars: null, laborHours: null, tCount: null, avgTicket: null };
  const list = (Array.isArray(stores) ? stores : [stores]).filter(Boolean);
  const key = isoDay(periodKey);
  if (!key || !shiftIsoDate(key, 0)) return none;

  const weekly = view === "weekly";
  const selected = list.map((store) => findReported(store, view, key));
  if (!selected.some(Boolean)) return none;
  const offsets = weekly ? list.map((store, i) => (selected[i] ? weekOffsets(store, selected[i]) : null)) : [];
  if (weekly && selected.some((row, i) => row && !offsets[i])) return none;

  const priors = [];
  for (let k = 1; k <= TREND_LOOKBACK_WEEKS && priors.length < TREND_WEEKS; k += 1) {
    const priorKey = shiftIsoDate(key, -7 * k);
    const found = list.map((store) => findReported(store, view, priorKey));
    if (!found.every((row, i) => Boolean(row) === Boolean(selected[i]))) continue;
    if (!found.every((row) => !row || row.netSales > 0)) continue;
    const matched = found.map((row, i) => {
      if (!row) return [];
      return weekly ? matchingWeekRows(list[i], row, offsets[i]) : [row];
    });
    if (matched.every(Boolean)) priors.push(sumRows(matched.flat()));
  }

  const current = sumRows(selected.filter(Boolean));
  const sameDays = weekly && offsets.some((o) => o && o.length < 7);
  const labelFor = (count) => weekly
    ? "vs. prior " + count + "-wk avg" + (sameDays ? " (same days)" : "")
    : "vs. " + count + "-" + weekdayShort(key) + " avg";
  const positive = (v) => isFiniteNum(v) && v > 0;

  const additive = (field, lowerIsGood) => {
    const vals = priors.map((p) => p[field]).filter(positive);
    if (!positive(current[field]) || vals.length < TREND_MIN_POINTS) return null;
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    return makeTrend(pctChange(current[field], avg), vals.length, lowerIsGood, labelFor);
  };

  // Ratio of sums, so a busy day counts for more than a slow one.
  const ticketPriors = priors.filter((p) => positive(p.netSales) && positive(p.tCount));
  let avgTicket = null;
  if (positive(current.netSales) && positive(current.tCount) && ticketPriors.length >= TREND_MIN_POINTS) {
    const base = ticketPriors.reduce((a, p) => a + p.netSales, 0) / ticketPriors.reduce((a, p) => a + p.tCount, 0);
    avgTicket = makeTrend(pctChange(current.netSales / current.tCount, base), ticketPriors.length, false, labelFor);
  }

  return {
    netSales: additive("netSales", false),
    laborDollars: additive("laborDollars", true),
    laborHours: additive("laborHours", true),
    tCount: additive("tCount", false),
    avgTicket,
  };
}

function combineLy(rows) {
  if (!rows.every((r) => r.ly && typeof r.ly === "object")) return null;
  const ly = {};
  ["netSales", "laborDollars", "laborHours", "tCount"].forEach((f) => {
    const vals = rows.map((r) => r.ly[f]);
    ly[f] = vals.every((v) => isFiniteNum(v) && v > 0) ? vals.reduce((a, b) => a + b, 0) : null;
  });
  return ly;
}

function combineRows(parts, view) {
  const keys = new Set();
  parts.forEach((p) => rowsFor(p.store, view).forEach((r) => {
    if (isFiniteNum(r.netSales) && rowKey(r, view)) keys.add(rowKey(r, view));
  }));
  return Array.from(keys).sort().map((key) => {
    const present = parts
      .map((p) => ({ code: p.code, store: p.store, row: findReported(p.store, view, key) }))
      .filter((p) => p.row);
    const rows = present.map((p) => p.row);
    const out = Object.assign(sumRows(rows), {
      storesPresent: present.map((p) => p.code),
      storeCount: present.length,
      missingStores: parts.map((p) => p.code).filter((c) => !present.some((p) => p.code === c)),
      pendingStores: present.filter((p) => computeMetrics(p.row).laborPending).map((p) => p.code),
      complete: present.length === parts.length,
      ly: combineLy(rows),
    });
    if (view === "weekly") {
      const covered = present.map((p) => weekOffsets(p.store, p.row));
      out.weekStart = key;
      out.weekEnd = isoDay(rows[0].weekEnd) || shiftIsoDate(key, 6);
      out.partial = rows.some((r) => Boolean(r.partial));
      out.daysByStore = present.map((p) => ({ code: p.code, days: isFiniteNum(p.row.daysReported) ? p.row.daysReported : null }));
      out.complete = out.complete && covered.every((c) => c && c.join() === (covered[0] || []).join());
    } else {
      out.date = key;
    }
    return out;
  });
}

function combineRollingYear(parts) {
  const all = parts.map((p) => p.store.rollingYear);
  if (!all.every((ry) => ry && Array.isArray(ry.series))) return null;
  const granularity = all[0].granularity;
  if (!all.every((ry) => ry.granularity === granularity)) return null;
  const series = all.map((ry) => ry.series.filter((p) => p && p.period && isFiniteNum(p.netSales)));
  if (!series.every((s) => s.length)) return null;

  const shared = [];
  series[0].forEach((pt) => {
    const pts = series.map((s) => s.find((x) => x.period === pt.period));
    if (!pts.every(Boolean)) return;
    const lys = pts.map((x) => x.lyNetSales);
    shared.push({
      period: pt.period,
      label: pt.label,
      netSales: pts.reduce((a, x) => a + x.netSales, 0),
      lyNetSales: lys.every((v) => isFiniteNum(v) && v > 0) ? lys.reduce((a, b) => a + b, 0) : null,
    });
  });

  let caption = "";
  if (shared.length && series.some((s) => s.length > shared.length)) {
    const firsts = series.map((s) => s[0].period);
    const lasts = series.map((s) => s[s.length - 1].period);
    const latestStart = firsts.slice().sort().pop();
    const earliestEnd = lasts.slice().sort()[0];
    const bits = [];
    parts.forEach((p, i) => {
      const s = series[i];
      if (firsts[i] === latestStart && firsts.some((f) => f < latestStart)) bits.push(p.code + " starts " + (s[0].label || firsts[i]));
      if (lasts[i] === earliestEnd && lasts.some((l) => l > earliestEnd)) bits.push(p.code + " ends " + (s[s.length - 1].label || lasts[i]));
    });
    caption = "Only periods where both stores have sales are shown" + (bits.length ? " (" + bits.join("; ") + ")" : "") + ".";
  }

  // Explain a missing prior-year line using the store that has no prior year.
  const note = parts.filter((p, i) => !series[i].some((x) => isFiniteNum(x.lyNetSales) && x.lyNetSales > 0))
    .map((p) => {
      const ry = p.store.rollingYear;
      const txt = String(ry.note || "").trim() || (ry.yoyStarts ? "YoY starts " + ry.yoyStarts : "");
      return txt ? p.code + ": " + txt : "";
    })
    .filter(Boolean)
    .join(" ");

  return { granularity, series: shared, note, yoyStarts: null, caption };
}

export function buildCombinedStore(comboCode, stores) {
  const combo = COMBINED_META[comboCode];
  if (!combo || !stores || !combo.members.every((m) => stores[m])) return null;
  const parts = combo.members.map((code) => ({ code, store: stores[code] }));
  const targets = {};
  ["spmh", "laborPct"].forEach((k) => {
    const vals = parts.map((p) => (p.store.targets || {})[k]);
    targets[k] = vals.every((v) => isFiniteNum(v) && v === vals[0]) ? vals[0] : null;
  });
  return {
    code: combo.code,
    name: combo.name,
    brand: combo.brand,
    parts,
    targets,
    daily: combineRows(parts, "daily"),
    weekly: combineRows(parts, "weekly"),
    rollingYear: combineRollingYear(parts),
  };
}

// Combined views open on the newest period where both stores reported the same days.
export function latestCompleteIndex(rows) {
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    if (rows[i].complete) return i;
  }
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    if (rows[i].storeCount > 1) return i;
  }
  return rows.length - 1;
}

function combinedNotes(combined, view, row, openedOnLatestShared, hasNewer) {
  const noun = view === "weekly" ? "week" : "date";
  const key = rowKey(row, view);
  const notes = [];
  row.missingStores.forEach((code) => {
    const part = combined.parts.find((p) => p.code === code);
    const hasLater = rowsFor(part.store, view).some((r) => isFiniteNum(r.netSales) && rowKey(r, view) > key);
    notes.push("Showing " + row.storesPresent.join(" + ") + " only — " + code
      + (hasLater ? " has no data for this " : " data not yet available for this ") + noun + ".");
  });
  if (row.partial) {
    notes.push("Partial week (" + row.daysByStore
      .map((d) => d.code + ": " + (d.days === null ? "some" : d.days) + " of 7 days")
      .join(", ") + ").");
  }
  if (row.laborPending) {
    notes.push("Labor is pending for " + row.pendingStores.join(" and ") + ", so combined labor is not shown yet.");
  }
  if (openedOnLatestShared && hasNewer && row.complete) {
    notes.push("Showing the latest " + (view === "weekly" ? "week" : "day") + " where both stores have matching data.");
  }
  return notes;
}

// Target status evaluators (strictly null-safe: return null if target or actual is absent).
export function evaluateLaborPctTarget(laborPct, target) {
  if (!isFiniteNum(laborPct) || !isFiniteNum(target)) return null;
  const diff = laborPct - target;
  const targetStr = target.toFixed(1) + "%";
  if (diff <= 0) {
    return {
      status: "good",
      diff,
      label: "On target (goal " + targetStr + ")",
    };
  }
  const status = diff <= 1.5 ? "warn" : "bad";
  return {
    status,
    diff,
    label: "+" + diff.toFixed(1) + " pts vs " + targetStr,
  };
}

export function evaluateSpmhTarget(spmh, target) {
  if (!isFiniteNum(spmh) || !isFiniteNum(target)) return null;
  const diff = spmh - target;
  const goalStr = "$" + (Number.isInteger(target) ? String(target) : target.toFixed(2));
  if (diff >= 0) {
    return {
      status: "good",
      diff,
      label: "Above " + goalStr + " goal",
    };
  }
  const status = diff >= -3 ? "warn" : "bad";
  return {
    status,
    diff,
    label: "-$" + Math.abs(diff).toFixed(2) + " vs " + goalStr,
  };
}

// Rolling-year YoY variance & recent momentum summary.
export function computeRollingYearSummary(rollingYear) {
  const ry = rollingYear && typeof rollingYear === "object" ? rollingYear : {};
  const series = Array.isArray(ry.series) ? ry.series.filter((p) => p && isFiniteNum(p.netSales)) : [];
  const granularity = ry.granularity === "weekly" ? "weekly" : "monthly";

  let curOverlapSum = 0;
  let lyOverlapSum = 0;
  let overlapCount = 0;
  series.forEach((p) => {
    if (isFiniteNum(p.lyNetSales) && p.lyNetSales > 0) {
      curOverlapSum += p.netSales;
      lyOverlapSum += p.lyNetSales;
      overlapCount++;
    }
  });
  const yoyPct = overlapCount > 0 ? pctChange(curOverlapSum, lyOverlapSum) : null;

  const windowSize = granularity === "weekly" ? 4 : 3;
  let momentum = null;
  if (series.length >= windowSize * 2) {
    const recentSlice = series.slice(-windowSize);
    const priorSlice = series.slice(-windowSize * 2, -windowSize);
    const recentSum = recentSlice.reduce((s, p) => s + p.netSales, 0);
    const priorSum = priorSlice.reduce((s, p) => s + p.netSales, 0);
    const pct = pctChange(recentSum, priorSum);
    if (isFiniteNum(pct)) {
      const direction = pct >= 1.5 ? "up" : pct <= -1.5 ? "down" : "flat";
      const label = direction === "up" ? "Improving" : direction === "down" ? "Softening" : "Steady";
      const periodLabel = granularity === "weekly" ? "4-wk" : "3-mo";
      momentum = { pct, direction, label, periodLabel };
    }
  }

  const rawNote = String(ry.note || "").trim();
  const yoyStarts = String(ry.yoyStarts || "").trim();
  const note = rawNote || (yoyStarts ? "YoY starts " + yoyStarts : "");

  return {
    granularity,
    totalPeriods: series.length,
    overlapCount,
    yoyPct,
    momentum,
    note,
    yoyStarts,
  };
}

// Qualtrics per-metric benchmark & rank context (merges preset-level over top-level, strictly null-safe).
export function computeQualtricsMetricContext(key, val, selected, qualtrics) {
  const sel = selected && typeof selected === "object" ? selected : {};
  const q = qualtrics && typeof qualtrics === "object" ? qualtrics : {};

  const rawPeer = (sel.peerAvg && key in sel.peerAvg) ? sel.peerAvg[key]
    : (q.peerAvg && key in q.peerAvg) ? q.peerAvg[key]
    : null;
  const peerAvg = isFiniteNum(rawPeer) ? rawPeer : null;

  const rawStore = (sel.storeAvg && key in sel.storeAvg) ? sel.storeAvg[key]
    : (q.storeAvg && key in q.storeAvg) ? q.storeAvg[key]
    : null;
  const storeAvg = isFiniteNum(rawStore) ? rawStore : null;

  const rawRank = (sel.ranks && key in sel.ranks) ? sel.ranks[key]
    : (q.ranks && key in q.ranks) ? q.ranks[key]
    : null;
  const rank = isFiniteNum(rawRank) && rawRank > 0 ? Math.round(rawRank) : null;

  const rawPeerCount = isFiniteNum(sel.peerCount) && sel.peerCount > 0 ? sel.peerCount
    : (isFiniteNum(q.peerCount) && q.peerCount > 0 ? q.peerCount : null);
  const peerCount = rawPeerCount !== null ? Math.round(rawPeerCount) : null;

  const peerGroupLabel = String(sel.peerGroupLabel || q.peerGroupLabel || "").trim()
    || (peerCount ? peerCount + "-store peer avg" : "Peer avg");

  const peerDeltaPts = isFiniteNum(val) && peerAvg !== null ? val - peerAvg : null;
  const storeDeltaPts = isFiniteNum(val) && storeAvg !== null ? val - storeAvg : null;

  return {
    peerAvg,
    storeAvg,
    rank,
    peerCount,
    peerGroupLabel,
    peerDeltaPts,
    storeDeltaPts,
  };
}

// Guest comments filtering by store (or list of stores) + selected Day or Week, plus Recent fallback list.
export function filterGuestComments(comments, storeCode, view, activeRow) {
  const codes = (Array.isArray(storeCode) ? storeCode : [storeCode])
    .map((c) => String(c || "").toUpperCase().trim())
    .filter(Boolean);
  const list = Array.isArray(comments) ? comments : [];
  const storeComments = list
    .filter((c) => c && codes.indexOf(String(c.store || "").toUpperCase().trim()) !== -1 && String(c.comment || "").trim())
    .slice()
    .sort((a, b) => {
      const da = String(a.date || "").slice(0, 10);
      const db = String(b.date || "").slice(0, 10);
      if (da !== db) return da < db ? 1 : -1;
      const ia = String(a.ingestedAt || "");
      const ib = String(b.ingestedAt || "");
      if (ia !== ib) return ia < ib ? 1 : -1;
      return 0;
    });

  let period = [];
  if (activeRow && typeof activeRow === "object") {
    if (view === "weekly") {
      const start = String(activeRow.weekStart || "").slice(0, 10);
      const end = String(activeRow.weekEnd || "").slice(0, 10);
      if (start && end) {
        period = storeComments.filter((c) => {
          const d = String(c.date || "").slice(0, 10);
          return d && d >= start && d <= end;
        });
      }
    } else {
      const day = String(activeRow.date || "").slice(0, 10);
      if (day) {
        period = storeComments.filter((c) => String(c.date || "").slice(0, 10) === day);
      }
    }
  }

  return {
    period,
    recent: storeComments.slice(0, 30),
  };
}

export function formatStars(rating, ratingMax) {
  if (!isFiniteNum(rating)) return "";
  const max = isFiniteNum(ratingMax) && ratingMax > 0 ? Math.round(ratingMax) : 5;
  const filled = Math.max(0, Math.min(max, Math.round(rating)));
  const stars = "★".repeat(filled) + "☆".repeat(Math.max(0, max - filled));
  const numStr = Number.isInteger(rating) ? String(rating) : rating.toFixed(1);
  return stars + " " + numStr + "/" + max;
}

export function validateSalesPayload(payload) {
  const errors = [];
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, errors: ["Payload must be a JSON object."] };
  }
  if (payload.schemaVersion !== 1) {
    errors.push("schemaVersion must be 1.");
  }
  if (!payload.stores || typeof payload.stores !== "object" || Array.isArray(payload.stores)) {
    errors.push("stores must be an object keyed by store code.");
    return { ok: false, errors };
  }
  const keys = Object.keys(payload.stores);
  if (!keys.length) errors.push("stores must include at least one store.");
  keys.forEach((code) => {
    if (STORE_ORDER.indexOf(code) === -1) {
      errors.push("Unknown store code: " + code);
      return;
    }
    const store = payload.stores[code];
    if (!store || typeof store !== "object") {
      errors.push(code + ": store entry must be an object.");
      return;
    }
    if (store.daily != null && !Array.isArray(store.daily)) {
      errors.push(code + ": daily must be an array.");
    }
    if (store.weekly != null && !Array.isArray(store.weekly)) {
      errors.push(code + ": weekly must be an array.");
    }
    if (store.rollingYear != null) {
      if (typeof store.rollingYear !== "object" || !Array.isArray(store.rollingYear.series)) {
        errors.push(code + ": rollingYear.series must be an array.");
      }
    }
  });
  return { ok: errors.length === 0, errors };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function svgEl(tag, attrs) {
  const node = typeof document.createElementNS === "function" ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
  Object.keys(attrs || {}).forEach((k) => {
    if (attrs[k] != null) {
      node.setAttribute(k, String(attrs[k]));
      if (k === "class" && node.classList) {
        String(attrs[k]).split(/\s+/).filter(Boolean).forEach((c) => node.classList.add(c));
      }
    }
  });
  return node;
}

function prefersReducedMotion() {
  try {
    return typeof window !== "undefined"
      && typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function makeDeltaBadge(delta, invertGood) {
  if (!isFiniteNum(delta)) return null;
  const good = invertGood ? delta <= 0 : delta >= 0;
  return el("span", "sales-delta " + (good ? "is-up" : "is-down"), formatDeltaPct(delta));
}

function makeTargetPill(evaluation) {
  if (!evaluation) return null;
  return el("span", "sales-target-pill is-" + evaluation.status, evaluation.label);
}

function makeTrendLine(trend) {
  if (!trend) return null;
  const line = el("div", "sales-kpi-trend");
  line.append(
    el("span", "sales-trend-pill is-" + trend.tone, trend.text),
    el("span", "sales-trend-label", " " + trend.label)
  );
  return line;
}

function buildKpiCard(label, value, subNodes, isPrimary, trend) {
  const card = el("div", "sales-kpi-card" + (isPrimary ? " is-primary" : ""));
  card.appendChild(el("span", "sales-kpi-label", label));
  card.appendChild(el("strong", "sales-kpi-value", value));
  if (subNodes && subNodes.length) {
    const sub = el("div", "sales-kpi-sub");
    subNodes.forEach((n) => {
      if (typeof n === "string") sub.appendChild(document.createTextNode(n));
      else if (n) sub.appendChild(n);
    });
    card.appendChild(sub);
  }
  const trendLine = makeTrendLine(trend);
  if (trendLine) card.appendChild(trendLine);
  return card;
}

function buildRollingYearChart(store) {
  const ry = store && store.rollingYear;
  const series = (ry && Array.isArray(ry.series)) ? ry.series.filter((p) => p && isFiniteNum(p.netSales)) : [];
  const card = el("div", "sales-subcard");
  const head = el("div", "sales-subcard-head");
  const title = ry && ry.granularity === "weekly"
    ? "Rolling-year weekly net sales"
    : "Rolling 12-month net sales";
  head.appendChild(el("h3", "", title));

  if (!series.length) {
    card.appendChild(head);
    card.appendChild(el("p", "muted sales-dash-empty", store && store.parts
      ? "These stores have no matching periods to combine yet."
      : "No rolling-year series available yet."));
    return card;
  }

  const summary = computeRollingYearSummary(ry);
  const hasLy = summary.overlapCount > 0;

  const legend = el("div", "sales-legend");
  const curItem = el("span", "sales-legend-item");
  curItem.append(el("i", "sales-legend-dot is-cur"), document.createTextNode("Current"));
  legend.appendChild(curItem);
  if (hasLy) {
    const lyItem = el("span", "sales-legend-item");
    lyItem.append(el("i", "sales-legend-dot is-ly"), document.createTextNode("Prior year"));
    legend.appendChild(lyItem);
  }
  head.appendChild(legend);
  card.appendChild(head);

  // Context strip: YoY headline pill + recent momentum + optional no-LY note (e.g. Ziggi's WZ)
  if (summary.yoyPct !== null || summary.momentum !== null || (!hasLy && summary.note)) {
    const ctx = el("div", "sales-ry-context");
    if (summary.yoyPct !== null) {
      const sign = summary.yoyPct >= 0 ? "+" : "";
      const yoyText = sign + summary.yoyPct.toFixed(1) + "% vs. last year";
      const yoyPill = el("span", "sales-ry-yoy " + (summary.yoyPct >= 0 ? "is-up" : "is-down"), yoyText);
      ctx.appendChild(yoyPill);
    } else if (summary.note) {
      ctx.appendChild(el("span", "sales-ry-note", summary.note));
    }

    if (summary.momentum) {
      const m = summary.momentum;
      const arrow = m.direction === "up" ? "↗ " : m.direction === "down" ? "↘ " : "→ ";
      const sign = m.pct >= 0 ? "+" : "";
      const txt = arrow + m.label + " (" + sign + m.pct.toFixed(1) + "% " + m.periodLabel + ")";
      ctx.appendChild(el("span", "sales-ry-momentum is-" + m.direction, txt));
    }
    card.appendChild(ctx);
  }

  const W = 600;
  const H = 190;
  const padL = 52;
  const padR = 12;
  const padT = 14;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxVal = Math.max(
    1,
    ...series.map((p) => Math.max(p.netSales || 0, isFiniteNum(p.lyNetSales) ? p.lyNetSales : 0))
  );
  const ceilStep = maxVal >= 50000 ? 25000 : maxVal >= 10000 ? 5000 : 1000;
  const yMax = Math.ceil(maxVal / ceilStep) * ceilStep;

  const svg = svgEl("svg", {
    class: "sales-chart-svg",
    viewBox: "0 0 " + W + " " + H,
    role: "img",
    "aria-label": title,
  });

  // Horizontal grid lines & Y axis labels
  [0, 0.5, 1].forEach((frac) => {
    const y = padT + plotH * (1 - frac);
    const val = yMax * frac;
    svg.appendChild(svgEl("line", {
      x1: padL, y1: y, x2: W - padR, y2: y,
      stroke: "var(--line)", "stroke-width": 1,
    }));
    const lbl = svgEl("text", {
      x: padL - 6, y: y + 4,
      "text-anchor": "end", "font-size": 10, fill: "var(--ink)", opacity: 0.7,
    });
    lbl.textContent = val >= 1000 ? "$" + Math.round(val / 1000) + "k" : "$" + Math.round(val);
    svg.appendChild(lbl);
  });

  const tooltip = el("div", "sales-chart-tooltip");
  const showPoint = (pt) => {
    tooltip.textContent = "";
    const left = el("strong", "", (pt.label || pt.period || "") + ": " + formatUsd(pt.netSales));
    tooltip.appendChild(left);
    if (isFiniteNum(pt.lyNetSales) && pt.lyNetSales > 0) {
      const delta = pctChange(pt.netSales, pt.lyNetSales);
      const right = el("span", "");
      right.append(
        document.createTextNode("LY " + formatUsd(pt.lyNetSales) + " "),
        makeDeltaBadge(delta, false) || document.createTextNode("")
      );
      tooltip.appendChild(right);
    }
  };

  const n = series.length;
  const slot = plotW / n;
  const barW = Math.max(3, Math.min(28, slot * 0.66));
  const lyPoints = [];
  const labelEvery = n > 14 ? Math.ceil(n / 8) : n > 8 ? 2 : 1;

  series.forEach((pt, idx) => {
    const cx = padL + slot * idx + slot / 2;
    const h = Math.max(1, (pt.netSales / yMax) * plotH);
    const y = padT + plotH - h;
    const rect = svgEl("rect", {
      x: (cx - barW / 2).toFixed(1),
      y: y.toFixed(1),
      width: barW.toFixed(1),
      height: h.toFixed(1),
      rx: Math.min(3, barW / 2).toFixed(1),
      fill: "var(--maroon)",
      opacity: 0.88,
      tabindex: 0,
    });
    rect.addEventListener("mouseenter", () => showPoint(pt));
    rect.addEventListener("focus", () => showPoint(pt));
    rect.addEventListener("click", () => showPoint(pt));
    svg.appendChild(rect);

    if (isFiniteNum(pt.lyNetSales) && pt.lyNetSales > 0) {
      const lyY = padT + plotH - (pt.lyNetSales / yMax) * plotH;
      lyPoints.push(cx.toFixed(1) + "," + lyY.toFixed(1));
    }

    if (idx % labelEvery === 0 || idx === n - 1) {
      const xLbl = svgEl("text", {
        x: cx.toFixed(1),
        y: H - 8,
        "text-anchor": "middle",
        "font-size": 10,
        fill: "var(--ink)",
        opacity: 0.72,
      });
      xLbl.textContent = pt.label || pt.period || "";
      svg.appendChild(xLbl);
    }
  });

  if (lyPoints.length >= 2) {
    svg.appendChild(svgEl("polyline", {
      points: lyPoints.join(" "),
      fill: "none",
      stroke: "var(--accent)",
      "stroke-width": 2.4,
      "stroke-dasharray": "5 3",
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
    }));
  }

  const wrap = el("div", "sales-chart-wrap");
  wrap.appendChild(svg);
  showPoint(series[series.length - 1]);
  wrap.appendChild(tooltip);
  card.appendChild(wrap);
  if (ry.caption) card.appendChild(el("p", "muted sales-ry-caption", ry.caption));
  return card;
}

// Combined views show each store's own Qualtrics card, since scores and peer ranks can't be added.
function buildCombinedQualtrics(combined, state, redraw) {
  const pair = el("div", "sales-q-pair");
  combined.parts.forEach((p) => {
    if (!state.qModes[p.code]) state.qModes[p.code] = { qMode: "" };
    const mode = state.qModes[p.code];
    const card = buildQualtricsCard(p.store, mode, () => {
      combined.parts.forEach((o) => {
        if (o.code === p.code || !state.qModes[o.code]) return;
        const match = matchQualtricsMode(mode.qMode, p.store.qualtrics, o.store.qualtrics);
        if (match) state.qModes[o.code].qMode = match;
      });
      redraw();
    }, p.code);
    if (card) {
      pair.appendChild(card);
      return;
    }
    const empty = el("div", "sales-subcard");
    empty.append(
      el("h3", "", p.code + " guest sentiment (Qualtrics)"),
      el("p", "muted sales-dash-empty", "No Qualtrics reports loaded for " + p.code + " yet.")
    );
    pair.appendChild(empty);
  });
  return pair;
}

// Finds the same Qualtrics period in the other store, so both cards stay on the same dates.
function matchQualtricsMode(mode, from, to) {
  if (!from || !to) return "";
  if (mode.startsWith("preset:")) return (to.presets || {})[mode.slice(7)] ? mode : "";
  const iv = (from.intervals || [])[Number(mode.slice(9))];
  const idx = iv ? (to.intervals || []).findIndex((x) => x.start === iv.start && x.end === iv.end) : -1;
  return idx === -1 ? "" : "interval:" + idx;
}

function buildQualtricsCard(store, state, redraw, storeLabel) {
  const q = store && store.qualtrics;
  if (!q || typeof q !== "object") return null;

  const card = el("div", "sales-subcard");
  const head = el("div", "sales-subcard-head");
  const titleGroup = el("div", "sales-q-head-title");
  titleGroup.appendChild(el("h3", "", storeLabel ? storeLabel + " guest sentiment (Qualtrics)" : "Guest sentiment (Qualtrics)"));
  head.appendChild(titleGroup);
  if (q.throughDate) {
    head.appendChild(el("span", "muted", "Through " + formatShortDate(q.throughDate)));
  }
  card.appendChild(head);

  const presets = q.presets && typeof q.presets === "object" ? q.presets : {};
  const presetKeys = PRESET_ORDER.filter((k) => presets[k]).concat(
    Object.keys(presets).filter((k) => PRESET_ORDER.indexOf(k) === -1)
  );
  const intervals = Array.isArray(q.intervals) ? q.intervals : [];

  if (!presetKeys.length && !intervals.length) {
    card.appendChild(el("p", "muted sales-dash-empty", "No Qualtrics reports loaded yet."));
    return card;
  }

  if (!state.qMode) {
    state.qMode = presetKeys.length ? "preset:" + presetKeys[0] : "interval:" + (intervals.length - 1);
  }

  const controls = el("div", "sales-qualtrics-controls");
  presetKeys.forEach((key) => {
    const p = presets[key];
    const active = state.qMode === "preset:" + key;
    const btn = el("button", active ? "is-active" : "", p.label || key);
    btn.type = "button";
    btn.addEventListener("click", () => {
      state.qMode = "preset:" + key;
      redraw();
    });
    controls.appendChild(btn);
  });

  if (intervals.length) {
    const sel = document.createElement("select");
    sel.setAttribute("aria-label", "Qualtrics interval");
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Weekly interval…";
    sel.appendChild(placeholder);
    intervals.forEach((iv, idx) => {
      const opt = document.createElement("option");
      opt.value = "interval:" + idx;
      opt.textContent = formatRangeLabel(iv.start, iv.end) + (isFiniteNum(iv.responses) ? " (n=" + iv.responses + ")" : "");
      sel.appendChild(opt);
    });
    sel.value = state.qMode.startsWith("interval:") ? state.qMode : "";
    sel.addEventListener("change", () => {
      if (sel.value) {
        state.qMode = sel.value;
        redraw();
      }
    });
    controls.appendChild(sel);
  }
  card.appendChild(controls);

  let selected = null;
  if (state.qMode.startsWith("preset:")) {
    selected = presets[state.qMode.slice(7)] || presets[presetKeys[0]];
  } else if (state.qMode.startsWith("interval:")) {
    selected = intervals[Number(state.qMode.slice(9))] || intervals[intervals.length - 1];
  }
  if (!selected) return card;

  const metrics = selected.metrics && typeof selected.metrics === "object" ? selected.metrics : {};
  const gliCtx = computeQualtricsMetricContext("gli", metrics.gli, selected, q);
  const osatCtx = computeQualtricsMetricContext("osat", metrics.osat, selected, q);

  if (gliCtx.rank !== null) {
    const rankLabel = gliCtx.peerCount ? "#" + gliCtx.rank + " of " + gliCtx.peerCount : "#" + gliCtx.rank;
    titleGroup.appendChild(el("span", "sales-q-rank-chip", rankLabel + " GLI"));
  }

  const summary = el("div", "sales-q-summary");
  const gliBox = el("div", "sales-q-stat");
  gliBox.append(el("strong", "", formatPct(metrics.gli)), el("span", "", "GLI"));
  if (gliCtx.rank !== null) {
    gliBox.appendChild(el("em", "sales-q-stat-sub", gliCtx.peerCount ? "#" + gliCtx.rank + " of " + gliCtx.peerCount : "#" + gliCtx.rank));
  }
  const osatBox = el("div", "sales-q-stat");
  osatBox.append(el("strong", "", formatPct(metrics.osat)), el("span", "", "OSAT"));
  if (osatCtx.rank !== null) {
    osatBox.appendChild(el("em", "sales-q-stat-sub", osatCtx.peerCount ? "#" + osatCtx.rank + " of " + osatCtx.peerCount : "#" + osatCtx.rank));
  }
  const nBox = el("div", "sales-q-stat");
  nBox.append(el("strong", "", formatInt(selected.responses)), el("span", "", "Responses"));
  summary.append(gliBox, osatBox, nBox);
  card.appendChild(summary);

  const metricKeys = Object.keys(QUALTRICS_LABELS).filter((k) => k in metrics).concat(
    Object.keys(metrics).filter((k) => !(k in QUALTRICS_LABELS))
  );

  const anyPeerAvg = metricKeys.some((k) => {
    const val = metrics[k];
    if (!isFiniteNum(val)) return false;
    return computeQualtricsMetricContext(k, val, selected, q).peerAvg !== null;
  });
  if (anyPeerAvg) {
    const legendRow = el("div", "sales-q-bench-legend");
    const marker = el("span", "sales-q-tick-sample");
    legendRow.append(marker, document.createTextNode(" = " + gliCtx.peerGroupLabel));
    card.appendChild(legendRow);
  }

  const bars = el("div", "sales-q-bars");
  metricKeys.forEach((k) => {
    const val = metrics[k];
    if (!isFiniteNum(val)) return;
    const ctx = computeQualtricsMetricContext(k, val, selected, q);

    const row = el("div", "sales-q-bar-row");
    const labelWrap = el("span", "sales-q-label");
    labelWrap.appendChild(document.createTextNode(QUALTRICS_LABELS[k] || k));
    if (ctx.rank !== null) {
      const rankTxt = ctx.peerCount ? "#" + ctx.rank + " of " + ctx.peerCount : "#" + ctx.rank;
      labelWrap.appendChild(el("span", "sales-q-rank-chip is-sm", rankTxt));
    }
    row.appendChild(labelWrap);

    const valWrap = el("span", "sales-q-val-wrap");
    valWrap.appendChild(el("strong", "", formatPct(val)));
    if (ctx.peerDeltaPts !== null) {
      const cls = ctx.peerDeltaPts >= 0 ? "is-up" : "is-down";
      valWrap.appendChild(el("span", "sales-delta " + cls, formatPtsDelta(ctx.peerDeltaPts, "vs peer")));
    }
    row.appendChild(valWrap);

    const track = el("div", "sales-q-track");
    const fill = el("div", "sales-q-fill");
    fill.style.width = Math.max(0, Math.min(100, val)).toFixed(1) + "%";
    track.appendChild(fill);
    if (ctx.peerAvg !== null) {
      const tick = el("span", "sales-q-peer-tick");
      const pos = Math.max(0, Math.min(100, ctx.peerAvg));
      tick.style.left = pos.toFixed(1) + "%";
      tick.setAttribute("title", ctx.peerGroupLabel + ": " + formatPct(ctx.peerAvg));
      tick.setAttribute("aria-label", ctx.peerGroupLabel + " " + formatPct(ctx.peerAvg));
      track.appendChild(tick);
    }
    row.appendChild(track);

    if (ctx.peerAvg !== null || ctx.storeAvg !== null) {
      const metaRow = el("div", "sales-q-meta");
      if (ctx.peerAvg !== null) {
        metaRow.appendChild(el("span", "sales-q-meta-item", "Peer avg " + formatPct(ctx.peerAvg)));
      }
      if (ctx.storeAvg !== null) {
        const deltaBit = ctx.storeDeltaPts !== null
          ? " (" + formatPtsDelta(ctx.storeDeltaPts, "") + ")"
          : "";
        const cls = ctx.storeDeltaPts !== null
          ? (ctx.storeDeltaPts >= 0 ? " is-up" : " is-down")
          : "";
        metaRow.appendChild(el("span", "sales-q-meta-item" + cls, "vs your avg " + formatPct(ctx.storeAvg) + deltaBit));
      }
      row.appendChild(metaRow);
    }

    bars.appendChild(row);
  });
  card.appendChild(bars);

  const noteText = String(selected.note || q.note || "").trim();
  if (noteText) {
    card.appendChild(el("p", "sales-q-note", noteText));
  }
  return card;
}

function sourceSlug(source) {
  const s = String(source || "").toLowerCase();
  if (s.indexOf("qualtrics") !== -1) return "qualtrics";
  if (s.indexOf("google") !== -1) return "google";
  if (s.indexOf("facebook") !== -1) return "facebook";
  return "other";
}

function buildGuestCommentsCarousel(comments, storeCode, view, activeRow, state, redraw, scheduleTimer) {
  const filtered = filterGuestComments(comments, storeCode, view, activeRow);
  // People without Sales & Labor have no date picker, so they always get the latest comments.
  const latestOnly = view === "latest";
  if (latestOnly) filtered.recent = filtered.recent.slice(0, LATEST_COMMENTS_COUNT);
  const hasPeriod = filtered.period.length > 0;
  const hasRecent = filtered.recent.length > 0;

  let activeScope = latestOnly ? "recent" : state.commentScope;
  let autoFallback = false;
  if (activeScope === "auto") {
    if (hasPeriod) {
      activeScope = "period";
    } else if (hasRecent) {
      activeScope = "recent";
      autoFallback = true;
    } else {
      activeScope = "period";
    }
  } else if (activeScope === "period" && !hasPeriod && hasRecent) {
    // Allow explicit empty period view, or show clean message
  }

  const activeList = activeScope === "recent" ? filtered.recent : filtered.period;

  const box = el("div", "sales-comments-card");
  box.setAttribute("aria-label", "Guest comments");

  const head = el("div", "sales-comments-head");
  const titleWrap = el("div", "sales-comments-title-wrap");
  titleWrap.appendChild(el("h3", "", "Guest Comments"));
  if (autoFallback) {
    const periodNoun = view === "weekly" ? "this week" : "this day";
    titleWrap.appendChild(el("span", "sales-comments-hint", "None on " + periodNoun + " — showing recent"));
  }
  head.appendChild(titleWrap);

  if (hasRecent && !latestOnly) {
    const pills = el("div", "sales-comments-scope");
    const periodLabel = (view === "weekly" ? "This week" : "This day") + " (" + filtered.period.length + ")";
    const recentLabel = "Recent (" + filtered.recent.length + ")";

    const pBtn = el("button", activeScope === "period" ? "is-active" : "", periodLabel);
    pBtn.type = "button";
    pBtn.addEventListener("click", () => {
      state.commentScope = "period";
      state.commentIndex = 0;
      redraw();
    });

    const rBtn = el("button", activeScope === "recent" ? "is-active" : "", recentLabel);
    rBtn.type = "button";
    rBtn.addEventListener("click", () => {
      state.commentScope = "recent";
      state.commentIndex = 0;
      redraw();
    });

    pills.append(pBtn, rBtn);
    head.appendChild(pills);
  }
  box.appendChild(head);

  if (!hasRecent) {
    box.appendChild(el("p", "muted sales-comments-empty", "No guest comments loaded for " + (Array.isArray(storeCode) ? "these stores" : "this store") + " yet."));
    return box;
  }

  if (!activeList.length) {
    const periodNoun = view === "weekly" ? "this week" : "this day";
    box.appendChild(el("p", "muted sales-comments-empty", "No guest comments for " + periodNoun + ". Switch to Recent to browse latest feedback."));
    return box;
  }

  if (state.commentIndex < 0 || state.commentIndex >= activeList.length) {
    state.commentIndex = 0;
  }
  const item = activeList[state.commentIndex];

  const body = el("div", "sales-comment-body");
  const meta = el("div", "sales-comment-meta");
  if (Array.isArray(storeCode)) {
    const code = String(item.store || "").toUpperCase().trim();
    const brand = (STORE_META[code] || {}).brand || "";
    meta.appendChild(el("span", "store-badge sales-comment-store " + brand, code));
  }
  const srcText = String(item.source || "Other").trim() || "Other";
  meta.appendChild(el("span", "sales-comment-source is-" + sourceSlug(srcText), srcText));

  const starsTxt = formatStars(item.rating, item.ratingMax);
  if (starsTxt) {
    const starEl = el("span", "sales-comment-stars", starsTxt);
    starEl.setAttribute("aria-label", item.rating + " out of " + (item.ratingMax || 5) + " stars");
    meta.appendChild(starEl);
  }

  if (item.date) {
    meta.appendChild(el("span", "sales-comment-date", formatShortDate(item.date)));
  }

  const cleanReviewer = firstNameOnly(sanitizeDisplayText(item.reviewerName));
  if (cleanReviewer) {
    meta.appendChild(el("span", "sales-comment-reviewer", "— " + cleanReviewer));
  }
  body.appendChild(meta);

  const quote = el("blockquote", "sales-comment-quote", "“" + sanitizeDisplayText(item.comment) + "”");
  body.appendChild(quote);
  box.appendChild(body);

  // Controls footer: Prev / Next, Pause/Play, "1 of N", dots
  const footer = el("div", "sales-comments-footer");
  const nav = el("div", "sales-comments-nav");

  const goDelta = (delta) => {
    if (!activeList.length) return;
    state.commentIndex = (state.commentIndex + delta + activeList.length) % activeList.length;
    redraw();
  };

  const prevBtn = el("button", "sales-comment-btn", "‹");
  prevBtn.type = "button";
  prevBtn.setAttribute("aria-label", "Previous comment");
  prevBtn.disabled = activeList.length <= 1;
  prevBtn.addEventListener("click", () => goDelta(-1));

  const nextBtn = el("button", "sales-comment-btn", "›");
  nextBtn.type = "button";
  nextBtn.setAttribute("aria-label", "Next comment");
  nextBtn.disabled = activeList.length <= 1;
  nextBtn.addEventListener("click", () => goDelta(1));

  const pauseBtn = el("button", "sales-comment-pause", state.commentsPaused ? "Play" : "Pause");
  pauseBtn.type = "button";
  pauseBtn.setAttribute("aria-pressed", state.commentsPaused ? "true" : "false");
  pauseBtn.disabled = activeList.length <= 1;
  pauseBtn.addEventListener("click", () => {
    state.commentsPaused = !state.commentsPaused;
    redraw();
  });

  nav.append(prevBtn, nextBtn, pauseBtn);
  footer.appendChild(nav);

  const status = el("div", "sales-comments-status");
  status.appendChild(el("span", "sales-comments-count", (state.commentIndex + 1) + " of " + activeList.length));

  if (activeList.length > 1) {
    const dots = el("div", "sales-comments-dots");
    const maxDots = Math.min(activeList.length, 8);
    for (let i = 0; i < maxDots; i++) {
      const targetIdx = activeList.length <= 8
        ? i
        : Math.round((i / (maxDots - 1)) * (activeList.length - 1));
      const isCurrent = activeList.length <= 8
        ? i === state.commentIndex
        : Math.round((state.commentIndex / (activeList.length - 1)) * (maxDots - 1)) === i;
      const dot = el("button", "sales-comment-dot" + (isCurrent ? " is-active" : ""), "");
      dot.type = "button";
      dot.setAttribute("aria-label", "Show comment " + (targetIdx + 1));
      dot.addEventListener("click", () => {
        state.commentIndex = targetIdx;
        redraw();
      });
      dots.appendChild(dot);
    }
    status.appendChild(dots);
  }
  footer.appendChild(status);
  box.appendChild(footer);

  // Pause on hover / focus / touch + touch swipe left/right for iPhone
  let touchStartX = null;
  let touchStartY = null;
  box.addEventListener("mouseenter", () => { state.commentsHoverPaused = true; });
  box.addEventListener("mouseleave", () => { state.commentsHoverPaused = false; });
  box.addEventListener("focusin", () => { state.commentsHoverPaused = true; });
  box.addEventListener("focusout", () => { state.commentsHoverPaused = false; });
  box.addEventListener("touchstart", (e) => {
    state.commentsHoverPaused = true;
    const t = e && e.changedTouches && e.changedTouches[0];
    if (t) {
      touchStartX = t.clientX;
      touchStartY = t.clientY;
    }
  });
  box.addEventListener("touchend", (e) => {
    state.commentsHoverPaused = false;
    const t = e && e.changedTouches && e.changedTouches[0];
    if (t && touchStartX !== null && touchStartY !== null && activeList.length > 1) {
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;
      if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy)) {
        goDelta(dx < 0 ? 1 : -1);
      }
    }
    touchStartX = null;
    touchStartY = null;
  });

  if (activeList.length > 1 && !state.commentsPaused) {
    scheduleTimer(() => {
      if (!state.commentsPaused && !state.commentsHoverPaused) {
        state.commentIndex = (state.commentIndex + 1) % activeList.length;
        redraw();
      }
    });
  }

  return box;
}

// Home page for people without Sales & Labor: the latest guest comments and nothing else.
// --- Session snapshot for the Home top panel (stale-while-revalidate) ---
// js/home.js writes the current viewer scope (email + View-As + stores) before
// mounting this panel, and clears every snapshot on invalidateHome().
export const PANEL_SCOPE_KEY = "b6audit.homePanelScope.v1";
export const PANEL_CACHE_PREFIX = "b6audit.homePanel.v1:";
const PANEL_CACHE_TTL_MS = 5 * 60 * 1000;

function panelSessionStore() {
  try {
    return typeof sessionStorage !== "undefined" && sessionStorage ? sessionStorage : null;
  } catch (err) {
    return null;
  }
}

function panelCacheKey(action) {
  const store = panelSessionStore();
  if (!store) return "";
  let scope = "";
  try { scope = store.getItem(PANEL_SCOPE_KEY) || ""; } catch (err) { scope = ""; }
  if (!scope) return "";
  return PANEL_CACHE_PREFIX + action + ":" + scope;
}

function readPanelCache(action) {
  const key = panelCacheKey(action);
  if (!key) return null;
  try {
    const raw = panelSessionStore().getItem(key);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || typeof entry !== "object" || !entry.data || typeof entry.data !== "object") return null;
    const age = Date.now() - Number(entry.savedAt || 0);
    if (!(age >= 0 && age <= PANEL_CACHE_TTL_MS)) return null;
    return entry.data;
  } catch (err) {
    return null;
  }
}

function writePanelCache(action, data) {
  if (!data || typeof data !== "object" || data.ok === false) return;
  const key = panelCacheKey(action);
  if (!key) return;
  try {
    panelSessionStore().setItem(key, JSON.stringify({ savedAt: Date.now(), data }));
  } catch (err) {}
}

function skeletonBox(className) {
  const box = el("div", "b6-skel " + className);
  box.setAttribute("aria-hidden", "true");
  return box;
}

// Cold first load: header is already drawn; show subtle placeholder boxes
// instead of an empty panel.
function buildPanelSkeleton(commentsOnly) {
  const wrap = el("div", "sales-dash-skeleton");
  wrap.setAttribute("role", "status");
  wrap.setAttribute("aria-label", commentsOnly ? "Loading guest comments" : "Loading Sales & Labor");
  if (!commentsOnly) {
    wrap.appendChild(skeletonBox("sales-skel-controls"));
    const grid = el("div", "sales-skel-kpis");
    for (let i = 0; i < 7; i += 1) grid.appendChild(skeletonBox("sales-skel-kpi"));
    wrap.appendChild(grid);
  }
  wrap.appendChild(skeletonBox("sales-skel-comments"));
  return wrap;
}

export function renderGuestCommentsOnly(host, options) {
  return renderSalesDashboard(host, Object.assign({}, options, { commentsOnly: true }));
}

export function renderSalesDashboard(host, options) {
  const opts = options || {};
  if (!host) return { reload: () => {}, paint: () => {}, destroy: () => {} };

  const commentsOnly = Boolean(opts.commentsOnly);
  const panelTitle = commentsOnly ? "Guest Comments" : "Sales & Labor";
  let autoTimer = null;
  let retryTimer = null;
  let retryWake = null;
  let destroyed = false;
  let loadSeq = 0;
  const RETRY_DELAYS_MS = [900, 2200];
  const TRANSIENT_ERROR_CODES = ["offline", "busy", "bad-response"];
  const CONNECTION_HICCUP_MESSAGE =
    "Connection hiccup while loading " + panelTitle + ". Wait a moment and tap Try again.";
  function clearAutoTimer() {
    if (autoTimer !== null) {
      clearInterval(autoTimer);
      autoTimer = null;
    }
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (retryWake) {
      const wake = retryWake;
      retryWake = null;
      wake();
    }
  }
  function destroy() {
    destroyed = true;
    loadSeq += 1;
    clearAutoTimer();
  }
  function scheduleAutoTimer(fn) {
    clearAutoTimer();
    const timer = setInterval(fn, COMMENT_AUTO_ADVANCE_MS);
    if (timer && typeof timer.unref === "function") timer.unref();
    autoTimer = timer;
  }

  const state = {
    loading: !opts.data,
    error: "",
    forbidden: false,
    data: opts.data || null,
    view: opts.initialView === "weekly" ? "weekly" : "daily",
    storeCode: opts.initialStore || "",
    dailyIndex: -1,
    weeklyIndex: -1,
    expanded: Boolean(opts.initialExpanded),
    qMode: "",
    qModes: {},
    commentScope: "auto",
    commentIndex: 0,
    commentsPaused: prefersReducedMotion(),
    commentsHoverPaused: false,
    // Refresh now: keep showing the current numbers while fresh ones load.
    refreshing: false,
    refreshNote: "",
    refreshError: "",
    // Until someone steps or picks a day/week, the panel follows the newest one.
    dailyPinned: false,
    weeklyPinned: false,
    dailyPinnedKey: "",
    weeklyPinnedKey: "",
  };

  function pinnedRowKey(row, weekly) {
    if (!row) return "";
    return String((weekly ? row.weekStart : row.date) || "");
  }

  function pinPeriod(weekly, row) {
    if (weekly) {
      state.weeklyPinned = true;
      state.weeklyPinnedKey = pinnedRowKey(row, true);
    } else {
      state.dailyPinned = true;
      state.dailyPinnedKey = pinnedRowKey(row, false);
    }
  }

  function unpinPeriods() {
    state.dailyPinned = false;
    state.weeklyPinned = false;
    state.dailyPinnedKey = "";
    state.weeklyPinnedKey = "";
  }

  // After fresh data arrives: a day/week the user picked stays selected (found
  // again by its date, in case rows moved); otherwise jump to the newest one.
  function settlePeriodAfterRefresh(weekly, rows) {
    const pinned = weekly ? state.weeklyPinned : state.dailyPinned;
    const key = weekly ? state.weeklyPinnedKey : state.dailyPinnedKey;
    let next = -1;
    if (pinned && key) {
      next = rows.findIndex((row) => pinnedRowKey(row, weekly) === key);
    }
    if (weekly) state.weeklyIndex = next;
    else state.dailyIndex = next;
  }

  function rowsForSelection(weekly) {
    const d = state.data || {};
    const combined = COMBINED_META[state.storeCode] ? combinedStore(state.storeCode) : null;
    const store = combined || (d.stores && d.stores[state.storeCode]) || null;
    if (!store) return [];
    const rows = weekly ? store.weekly : store.daily;
    return Array.isArray(rows) ? rows : [];
  }

  async function refreshNow() {
    if (state.refreshing || destroyed) return;
    if (typeof opts.api !== "function") return;
    state.refreshing = true;
    state.refreshNote = "";
    state.refreshError = "";
    paint();
    const seq = ++loadSeq;
    try {
      const res = await opts.api("getSalesDashboard", { forceRefresh: true });
      if (destroyed || seq !== loadSeq) return;
      state.data = res;
      state.error = "";
      writePanelCache("getSalesDashboard", res);
      settlePeriodAfterRefresh(false, rowsForSelection(false));
      settlePeriodAfterRefresh(true, rowsForSelection(true));
      const label = res && res.updatedAt ? formatUpdatedAtCT(res.updatedAt) : "";
      state.refreshNote = label ? "Checked just now · latest published " + label : "Checked just now";
    } catch (err) {
      if (destroyed || seq !== loadSeq) return;
      if (err && (err.code === "forbidden" || err.code === "unauthorized")) {
        state.refreshing = false;
        state.forbidden = err.code === "forbidden";
        if (!state.forbidden) {
          state.error = (err && err.message) || "Unable to load " + panelTitle + ".";
        }
        paint();
        return;
      }
      state.refreshError = isTransientError(err)
        ? "Couldn't refresh right now. Check your connection and tap Refresh again."
        : (err && err.message) || "Couldn't refresh Sales & Labor right now.";
    } finally {
      if (!destroyed && seq === loadSeq) {
        state.refreshing = false;
        paint();
      }
    }
  }

  function buildFreshnessRow(updatedLabel) {
    const row = el("div", "sales-dash-freshness-row");
    row.appendChild(el("p", "sales-dash-freshness", updatedLabel));
    if (typeof opts.api === "function") {
      // Quiet inline "· Refresh" link: an optional exception, not a step to take first.
      const sep = el("span", "sales-dash-refresh-sep", "·");
      sep.setAttribute("aria-hidden", "true");
      row.appendChild(sep);
      const btn = el("button", "sales-dash-refresh", state.refreshing ? "Refreshing…" : "Refresh");
      btn.type = "button";
      btn.disabled = state.refreshing;
      btn.setAttribute("aria-label", "Refresh Sales & Labor");
      if (state.refreshing) btn.setAttribute("aria-busy", "true");
      btn.addEventListener("click", () => { refreshNow(); });
      row.appendChild(btn);
    }
    if (state.refreshError) {
      const note = el("p", "sales-dash-refresh-note is-error", state.refreshError);
      note.setAttribute("role", "alert");
      row.appendChild(note);
    } else if (state.refreshNote && !state.refreshing) {
      const note = el("p", "sales-dash-refresh-note", state.refreshNote);
      note.setAttribute("role", "status");
      row.appendChild(note);
    }
    return row;
  }

  function orderedStoreCodes() {
    const d = state.data;
    if (!d) return [];
    const auth = Array.isArray(d.authorizedStores) ? d.authorizedStores : Object.keys(d.stores || {});
    const visible = Array.isArray(opts.stores)
      ? opts.stores.map((store) => String((store && store.code) || store || "").trim().toUpperCase()).filter(Boolean)
      : [];
    return STORE_ORDER.filter((code) => auth.indexOf(code) !== -1 && (!visible.length || visible.indexOf(code) !== -1));
  }

  let combinedCache = { data: null, byCode: {} };
  function combinedStore(code) {
    if (combinedCache.data !== state.data) combinedCache = { data: state.data, byCode: {} };
    if (!combinedCache.byCode[code]) combinedCache.byCode[code] = buildCombinedStore(code, state.data.stores);
    return combinedCache.byCode[code];
  }

  function ensureStoreSelected() {
    const codes = orderedStoreCodes();
    if (!codes.length) {
      state.storeCode = "";
      return;
    }
    if (selectorCodes(codes, state.data.stores).indexOf(state.storeCode) === -1) {
      const preferred = String(opts.activeStore || "").toUpperCase();
      state.storeCode = codes.indexOf(preferred) !== -1 ? preferred : codes[0];
    }
  }

  // Follows the Home store filter. With no filter, every assigned store is merged and badged.
  function paintCommentsOnly(comments, codes) {
    if (!codes.length) {
      host.hidden = true;
      return;
    }
    const preferred = String(opts.activeStore || "").toUpperCase();
    const scope = codes.length === 1 ? codes[0] : codes.indexOf(preferred) !== -1 ? preferred : codes;
    host.appendChild(buildGuestCommentsCarousel(comments, scope, "latest", null, state, paint, scheduleAutoTimer));
  }

  function paint() {
    clearAutoTimer();
    host.textContent = "";
    host.className = "home-panel sales-dash-panel";

    if (state.forbidden) {
      host.hidden = true;
      return;
    }
    host.hidden = false;

    const head = el("div", "sales-dash-head");
    const titleWrap = el("div", "sales-dash-title-wrap");
    titleWrap.appendChild(el("h2", "", panelTitle));
    if (state.loading) {
      titleWrap.appendChild(el("p", "sales-dash-freshness", commentsOnly ? "Loading latest comments…" : "Loading latest store numbers…"));
      head.appendChild(titleWrap);
      host.appendChild(head);
      host.appendChild(buildPanelSkeleton(commentsOnly));
      host.setAttribute("aria-busy", "true");
      return;
    }
    host.removeAttribute("aria-busy");

    if (state.error) {
      titleWrap.appendChild(el("p", "sales-dash-freshness", "Could not load " + panelTitle + " right now."));
      head.appendChild(titleWrap);
      host.appendChild(head);
      host.appendChild(el("p", "sales-dash-error", state.error));
      const retry = el("button", "secondary", "Try again");
      retry.type = "button";
      retry.addEventListener("click", () => load());
      host.appendChild(retry);
      return;
    }

    const d = state.data || {};
    const codes = orderedStoreCodes();
    if (commentsOnly) {
      paintCommentsOnly(d.comments, codes);
      return;
    }
    ensureStoreSelected();

    const updatedLabel = d.updatedAt
      ? "Updated " + formatUpdatedAtCT(d.updatedAt)
      : "Waiting for first daily refresh";
    titleWrap.appendChild(buildFreshnessRow(updatedLabel));
    head.appendChild(titleWrap);

    if (d.configured === false || !codes.length || !d.stores || !Object.keys(d.stores).length) {
      host.appendChild(head);
      host.appendChild(el(
        "p",
        "muted sales-dash-empty",
        "No sales and labor snapshot has been published yet. Once the daily 11:15 AM CT refresh runs, store numbers will appear here automatically."
      ));
      return;
    }

    // Daily / Weekly toggle
    const seg = el("div", "sales-dash-seg");
    seg.setAttribute("role", "tablist");
    seg.setAttribute("aria-label", "Timeframe");
    ["daily", "weekly"].forEach((mode) => {
      const btn = el("button", state.view === mode ? "is-active" : "", mode === "daily" ? "Daily" : "Weekly");
      btn.type = "button";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", state.view === mode ? "true" : "false");
      btn.addEventListener("click", () => {
        state.view = mode;
        state.commentScope = "auto";
        state.commentIndex = 0;
        paint();
      });
      seg.appendChild(btn);
    });
    head.appendChild(seg);
    host.appendChild(head);

    // Controls: Store selector (only when >1 store!) + Date/Week stepper
    const controls = el("div", "sales-dash-controls");
    const combined = COMBINED_META[state.storeCode] ? combinedStore(state.storeCode) : null;
    const activeStore = combined || d.stores[state.storeCode] || null;
    const meta = COMBINED_META[state.storeCode] || STORE_META[state.storeCode] || { code: state.storeCode, name: state.storeCode, shortName: state.storeCode, brand: "ranch" };

    if (codes.length > 1) {
      const strip = el("div", "sales-dash-stores");
      strip.setAttribute("role", "group");
      strip.setAttribute("aria-label", "Store selector");
      selectorCodes(codes, d.stores).forEach((code) => {
        const m = COMBINED_META[code] || STORE_META[code];
        const btn = el("button", "sales-store-chip" + (code === state.storeCode ? " is-active" : ""), m.shortName);
        btn.type = "button";
        btn.dataset.salesStore = code;
        btn.setAttribute("aria-label", COMBINED_META[code] ? m.name : code + " — " + m.name);
        btn.setAttribute("title", m.name);
        btn.setAttribute("aria-pressed", code === state.storeCode ? "true" : "false");
        btn.addEventListener("click", () => {
          state.storeCode = code;
          state.dailyIndex = -1;
          state.weeklyIndex = -1;
          unpinPeriods();
          state.qMode = "";
          state.qModes = {};
          state.commentScope = "auto";
          state.commentIndex = 0;
          paint();
        });
        strip.appendChild(btn);
      });
      controls.appendChild(strip);
    } else {
      const single = el("div", "sales-store-single");
      single.appendChild(el("span", "store-badge " + meta.brand, meta.code));
      single.appendChild(el("span", "", (activeStore && activeStore.name) || meta.name));
      controls.appendChild(single);
    }

    const rows = state.view === "weekly"
      ? (activeStore && Array.isArray(activeStore.weekly) ? activeStore.weekly : [])
      : (activeStore && Array.isArray(activeStore.daily) ? activeStore.daily : []);

    let idx = state.view === "weekly" ? state.weeklyIndex : state.dailyIndex;
    if (idx < 0 || idx >= rows.length) idx = combined ? latestCompleteIndex(rows) : rows.length - 1;
    if (state.view === "weekly") state.weeklyIndex = idx;
    else state.dailyIndex = idx;

    if (rows.length) {
      const stepper = el("div", "sales-dash-stepper");
      const prevBtn = el("button", "", "‹");
      prevBtn.type = "button";
      prevBtn.setAttribute("aria-label", state.view === "weekly" ? "Previous week" : "Previous day");
      prevBtn.disabled = idx <= 0;
      prevBtn.addEventListener("click", () => {
        const weekly = state.view === "weekly";
        const next = Math.max(0, idx - 1);
        if (weekly) state.weeklyIndex = next;
        else state.dailyIndex = next;
        pinPeriod(weekly, rows[next]);
        state.commentScope = "auto";
        state.commentIndex = 0;
        paint();
      });

      const select = document.createElement("select");
      select.setAttribute("aria-label", state.view === "weekly" ? "Select week" : "Select day");
      rows.forEach((r, i) => {
        const opt = document.createElement("option");
        opt.value = String(i);
        if (state.view === "weekly") {
          opt.textContent = formatRangeLabel(r.weekStart, r.weekEnd) + (r.partial ? " (partial)" : "");
        } else {
          opt.textContent = formatShortDate(r.date);
        }
        if (combined && r.missingStores.length) opt.textContent += " (" + r.storesPresent.join(" + ") + " only)";
        select.appendChild(opt);
      });
      select.value = String(idx);
      select.addEventListener("change", () => {
        const next = Number(select.value);
        const weekly = state.view === "weekly";
        if (weekly) state.weeklyIndex = next;
        else state.dailyIndex = next;
        pinPeriod(weekly, rows[next]);
        state.commentScope = "auto";
        state.commentIndex = 0;
        paint();
      });

      const nextBtn = el("button", "", "›");
      nextBtn.type = "button";
      nextBtn.setAttribute("aria-label", state.view === "weekly" ? "Next week" : "Next day");
      nextBtn.disabled = idx >= rows.length - 1;
      nextBtn.addEventListener("click", () => {
        const weekly = state.view === "weekly";
        const next = Math.min(rows.length - 1, idx + 1);
        if (weekly) state.weeklyIndex = next;
        else state.dailyIndex = next;
        pinPeriod(weekly, rows[next]);
        state.commentScope = "auto";
        state.commentIndex = 0;
        paint();
      });

      stepper.append(prevBtn, select, nextBtn);
      controls.appendChild(stepper);
    }
    host.appendChild(controls);

    if (!activeStore || !rows.length) {
      host.appendChild(el("p", "muted sales-dash-empty", "No " + state.view + " rows reported yet for " + meta.name + "."));
      return;
    }

    const row = rows[idx];
    const m = computeMetrics(row);
    const targets = (activeStore && activeStore.targets) || {};

    const trends = computeTrends(
      combined ? combined.parts.map((p) => p.store) : [activeStore],
      state.view,
      rowKey(row, state.view)
    );

    if (combined) {
      const isDefault = idx === latestCompleteIndex(rows);
      combinedNotes(combined, state.view, row, isDefault, idx < rows.length - 1).forEach((txt) => {
        host.appendChild(el("p", "sales-dash-meta-banner", txt));
      });
    } else if (state.view === "weekly" && row.partial) {
      const daysTxt = isFiniteNum(row.daysReported) ? row.daysReported + " of 7 days reported" : "Partial week";
      host.appendChild(el("p", "sales-dash-meta-banner", "Partial week (" + daysTxt + ")."));
    } else if (m.laborPending) {
      host.appendChild(el("p", "sales-dash-meta-banner", "Net sales reported; labor hours and dollars are pending the weekly payroll report."));
    }

    // KPI Grid
    const grid = el("div", "sales-kpi-grid");

    const salesSub = [];
    if (m.ly && isFiniteNum(m.ly.netSalesPct)) {
      salesSub.push(makeDeltaBadge(m.ly.netSalesPct, false));
    }
    grid.appendChild(buildKpiCard("Net Sales", formatUsd(m.netSales), salesSub, true, trends.netSales));

    const laborSub = [];
    if (m.laborPending) laborSub.push("Weekly report pending");
    grid.appendChild(buildKpiCard("Labor $", m.laborPending ? "Pending" : formatUsd(m.laborDollars), laborSub, false, trends.laborDollars));

    const lpSub = [];
    if (!m.laborPending) {
      const lpEval = evaluateLaborPctTarget(m.laborPct, targets.laborPct);
      if (lpEval) lpSub.push(makeTargetPill(lpEval));
      if (m.ly && isFiniteNum(m.ly.laborPctPts)) {
        const pts = m.ly.laborPctPts;
        lpSub.push(el("span", "sales-delta " + (pts <= 0 ? "is-up" : "is-down"), (pts >= 0 ? "+" : "") + pts.toFixed(1) + " pts LY"));
      }
    }
    grid.appendChild(buildKpiCard("Labor %", m.laborPending ? "Pending" : formatPct(m.laborPct), lpSub, false));

    const spmhSub = [];
    if (!m.laborPending) {
      const spmhEval = evaluateSpmhTarget(m.spmh, targets.spmh);
      if (spmhEval) spmhSub.push(makeTargetPill(spmhEval));
      if (m.ly && isFiniteNum(m.ly.spmhPct)) {
        spmhSub.push(makeDeltaBadge(m.ly.spmhPct, false));
      }
    }
    grid.appendChild(buildKpiCard("SPMH", m.laborPending ? "Pending" : formatUsd2(m.spmh), spmhSub, false));

    const hrsSub = [];
    if (!m.laborPending && isFiniteNum(m.otHours)) {
      hrsSub.push("OT: " + m.otHours.toFixed(1) + " hrs");
    }
    grid.appendChild(buildKpiCard("Labor Hours", m.laborPending ? "Pending" : formatHours(m.laborHours), hrsSub, false, trends.laborHours));

    const tcSub = [];
    if (m.ly && isFiniteNum(m.ly.tCountPct)) {
      tcSub.push(makeDeltaBadge(m.ly.tCountPct, false));
    }
    grid.appendChild(buildKpiCard("T-Counts", formatInt(m.tCount), tcSub, false, trends.tCount));

    const atSub = [];
    if (m.ly && isFiniteNum(m.ly.avgTicketPct)) {
      atSub.push(makeDeltaBadge(m.ly.avgTicketPct, false));
    }
    grid.appendChild(buildKpiCard("Avg Ticket", formatUsd2(m.avgTicket), atSub, false, trends.avgTicket));

    host.appendChild(grid);

    // Guest Comments Carousel (directly visible under KPIs for selected Day or Week)
    const commentsCard = buildGuestCommentsCarousel(
      d.comments,
      combined ? combined.parts.map((p) => p.code) : state.storeCode,
      state.view,
      row,
      state,
      paint,
      scheduleAutoTimer
    );
    host.appendChild(commentsCard);

    // Expandable Trends & Guest Sentiment drawer
    const hasRolling = Boolean(activeStore.rollingYear && Array.isArray(activeStore.rollingYear.series) && activeStore.rollingYear.series.length);
    const hasQualtrics = combined
      ? combined.parts.some((p) => p.store.qualtrics)
      : Boolean(activeStore.qualtrics);

    if (hasRolling || hasQualtrics) {
      const bar = el("div", "sales-dash-expand-bar");
      const labelBits = [];
      if (hasRolling) labelBits.push("Rolling-year trends");
      if (hasQualtrics) labelBits.push("Guest sentiment");
      const toggleBtn = el(
        "button",
        "sales-expand-btn",
        (state.expanded ? "Hide " : "View ") + labelBits.join(" & ") + (state.expanded ? " ▴" : " ▾")
      );
      toggleBtn.type = "button";
      toggleBtn.setAttribute("aria-expanded", state.expanded ? "true" : "false");
      toggleBtn.addEventListener("click", () => {
        state.expanded = !state.expanded;
        paint();
      });
      bar.appendChild(toggleBtn);
      if (combined) {
        const through = combined.parts
          .filter((p) => p.store.throughDate)
          .map((p) => p.code + " through " + formatShortDate(p.store.throughDate));
        if (through.length) bar.appendChild(el("span", "muted", through.join(" · ")));
      } else if (activeStore.throughDate) {
        bar.appendChild(el("span", "muted", "Data through " + formatShortDate(activeStore.throughDate)));
      }
      host.appendChild(bar);

      if (state.expanded) {
        const details = el("div", "sales-dash-details");
        if (hasRolling) details.appendChild(buildRollingYearChart(activeStore));
        if (hasQualtrics && combined) {
          details.appendChild(buildCombinedQualtrics(combined, state, paint));
        } else if (hasQualtrics) {
          const qCard = buildQualtricsCard(activeStore, state, paint);
          if (qCard) details.appendChild(qCard);
        }
        host.appendChild(details);
      }
    }
  }

  function isTransientError(err) {
    return Boolean(err && TRANSIENT_ERROR_CODES.indexOf(err.code) !== -1);
  }

  function waitForRetry(ms) {
    return new Promise((resolve) => {
      retryWake = resolve;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        retryWake = null;
        resolve();
      }, ms);
    });
  }

  async function load() {
    const seq = ++loadSeq;
    clearAutoTimer();
    const stale = () => destroyed || seq !== loadSeq;
    if (opts.data) {
      state.loading = false;
      state.data = opts.data;
      paint();
      return;
    }
    if (typeof opts.api !== "function") {
      state.loading = false;
      state.error = commentsOnly ? "Guest comments are not connected." : "Dashboard service is not connected.";
      paint();
      return;
    }
    const panelAction = commentsOnly ? "getGuestComments" : "getSalesDashboard";
    // Repeat opens paint the last saved answer right away, then refresh quietly.
    const cachedPanel = readPanelCache(panelAction);
    let showingCached = false;
    if (cachedPanel) {
      state.loading = false;
      state.data = cachedPanel;
      showingCached = true;
      paint();
    } else {
      state.loading = true;
      state.error = "";
      paint();
    }
    for (let attempt = 0; ; attempt += 1) {
      try {
        const res = await opts.api(panelAction, {});
        if (stale()) return;
        state.loading = false;
        state.data = res;
        writePanelCache(panelAction, res);
        paint();
        return;
      } catch (err) {
        if (stale()) return;
        // Phones and slow deploys sometimes drop one request. Retry a couple of
        // times quietly, keeping the loading state instead of flashing an error.
        if (isTransientError(err) && attempt < RETRY_DELAYS_MS.length) {
          state.loading = true;
          await waitForRetry(RETRY_DELAYS_MS[attempt]);
          if (stale()) return;
          continue;
        }
        if (showingCached && !(err && (err.code === "forbidden" || err.code === "unauthorized"))) {
          // Keep the saved panel on screen when the quiet refresh fails.
          return;
        }
        state.loading = false;
        if (err && (err.code === "forbidden" || err.code === "unauthorized" || (commentsOnly && err.code === "unknown-action"))) {
          state.forbidden = true;
          paint();
          return;
        }
        state.error = isTransientError(err)
          ? CONNECTION_HICCUP_MESSAGE
          : (err && err.message) || "Unable to load " + panelTitle + ".";
        paint();
        return;
      }
    }
  }

  load();
  return { reload: load, refreshNow, paint, destroy };
}
