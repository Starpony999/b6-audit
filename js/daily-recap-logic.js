// Ziggi's Daily Recap: sheet layout, variance checks, and nudge questions.
// The layout and variance rules are repeated in apps-script/Code.gs.
// tests/daily-recap-gas.test.js fails if the two drift.

export const RECAP_STORES = [
  { code: "WZ", label: "Wentzville" },
  { code: "SPZ", label: "St. Peters" },
];

// Sunday first. Each day has a label column and a value column beside it.
export const RECAP_DAY_COLUMNS = ["C", "F", "I", "L", "O", "R", "U"];
export const RECAP_LABEL_COLUMNS = ["B", "E", "H", "K", "N", "Q", "T"];
export const RECAP_NOTES_ROW = 17;
export const RECAP_VARIANCE_ROW = 18;
export const RECAP_NOTES_LABEL = "Manager Notes (Wins & Opportunities)";
export const RECAP_VARIANCE_LABEL = "Deposit / Sales Variance & Explanation";
export const RECAP_TEXT_LIMIT = 2000;
export const VARIANCE_TOLERANCE_CENTS = 1;

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function toUtc(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
  if (!m) return null;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return date.toISOString().slice(0, 10) === key ? date : null;
}

export function isDateKey(key) {
  return !!toUtc(key);
}

export function shiftDate(key, days) {
  const date = toUtc(key);
  if (!date) return "";
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weekdayIndex(key) {
  const date = toUtc(key);
  return date ? date.getUTCDay() : -1;
}

export function weekdayName(key) {
  return DAY_NAMES[weekdayIndex(key)] || "";
}

export function dayColumn(key) {
  return RECAP_DAY_COLUMNS[weekdayIndex(key)] || "";
}

export function weekStart(key) {
  return shiftDate(key, -weekdayIndex(key));
}

// Weekly tabs are named for their Sunday: 12/6/26.
export function weekTabName(key) {
  const start = weekStart(key);
  if (!start) return "";
  const [y, m, d] = start.split("-").map(Number);
  return m + "/" + d + "/" + String(y % 100).padStart(2, "0");
}

export function findWeekTab(names, key) {
  const want = weekStart(key);
  if (!want) return "";
  for (const name of names || []) {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(String(name).trim());
    if (!m) continue;
    const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const found = year + "-" + m[1].padStart(2, "0") + "-" + m[2].padStart(2, "0");
    if (found === want) return name;
  }
  return "";
}

export function recapCell(key, row) {
  const col = dayColumn(key);
  return col ? col + row : "";
}

export function chicagoToday(now) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now || new Date());
  const pick = (type) => parts.find((part) => part.type === type).value;
  return pick("year") + "-" + pick("month") + "-" + pick("day");
}

export function defaultRecapDate(now) {
  return shiftDate(chicagoToday(now), -1);
}

export function formatRecapDate(key) {
  const date = toUtc(key);
  if (!date) return "";
  return DAY_NAMES[date.getUTCDay()] + ", " + MONTHS[date.getUTCMonth()] + " " + date.getUTCDate() + ", " + date.getUTCFullYear();
}

export function hasNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export function parseMoney(value) {
  if (hasNumber(value)) return value;
  const text = String(value == null ? "" : value).trim().replace(/[$,\s]/g, "");
  if (!/^-?\d+(\.\d+)?$|^-?\.\d+$/.test(text)) return null;
  return Number(text);
}

export function formatMoney(value) {
  if (!hasNumber(value)) return "—";
  const cents = Math.round(Math.abs(value) * 100);
  const dollars = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (value < 0 && cents ? "-$" : "$") + dollars + "." + String(cents % 100).padStart(2, "0");
}

export function formatTimer(seconds) {
  if (!hasNumber(seconds)) return "—";
  const total = Math.round(seconds);
  return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
}

export function percentChange(value, base) {
  if (!hasNumber(value) || !hasNumber(base) || base <= 0) return null;
  return ((value - base) / base) * 100;
}

export function formatPercent(pct) {
  if (!hasNumber(pct)) return "";
  const rounded = Math.round(pct);
  return (rounded > 0 ? "+" : "") + rounded + "%";
}

// Two figures match within a cent. The sheet and the sales dashboard round
// some figures to whole dollars, so a whole-dollar figure also matches the
// cents figure it was rounded from.
export function figuresMatch(a, b) {
  const left = Math.round(a * 100);
  const right = Math.round(b * 100);
  const gap = Math.abs(left - right);
  if (gap <= VARIANCE_TOLERANCE_CENTS) return true;
  const wholeLeft = left % 100 === 0;
  const wholeRight = right % 100 === 0;
  return wholeLeft !== wholeRight && gap <= 50;
}

export const VARIANCE_KINDS = {
  deposit: {
    title: "Deposit",
    first: { id: "counted", label: "Bank / Counted Deposit" },
    second: { id: "revel", label: "Revel Cash Total" },
  },
  sales: {
    title: "Sales",
    first: { id: "recap", label: "Daily Recap Net Sales" },
    second: { id: "compare", label: "Sales Dashboard Net Sales" },
  },
};

function variance(kind, first, second, secondLabel) {
  if (!hasNumber(first) || !hasNumber(second) || figuresMatch(first, second)) return null;
  const spec = VARIANCE_KINDS[kind];
  return {
    kind,
    title: spec.title,
    difference: Math.round((first - second) * 100) / 100,
    choices: [
      { id: spec.first.id, label: spec.first.label, amount: first },
      { id: spec.second.id, label: secondLabel || spec.second.label, amount: second },
      { id: "other", label: "Other / Corrected Figure", amount: null },
    ],
  };
}

export function detectVariances(figures) {
  const f = figures || {};
  return [
    variance("deposit", f.countedDeposit, f.revelCash),
    variance("sales", f.netSales, f.compareSales, f.compareSalesLabel),
  ].filter(Boolean);
}

export function validateResolution(found, answer) {
  const a = answer || {};
  const errors = [];
  const choice = found.choices.find((item) => item.id === a.choice);
  if (!choice) errors.push("Choose which figure is correct.");
  let corrected = null;
  if (choice && choice.id === "other") {
    corrected = parseMoney(a.corrected);
    if (corrected == null || corrected < 0) errors.push("Enter the corrected amount.");
  }
  const explanation = String(a.explanation == null ? "" : a.explanation).replace(/\r\n/g, "\n").trim();
  if (!explanation) errors.push("Write an explanation.");
  else if (explanation.length > RECAP_TEXT_LIMIT) errors.push("Keep the explanation under " + RECAP_TEXT_LIMIT + " characters.");
  return {
    ok: errors.length === 0,
    errors,
    value: errors.length ? null : { kind: found.kind, choice: choice.id, corrected, explanation },
  };
}

export function formatVarianceResolution(found, answer, by, stamp) {
  const check = validateResolution(found, answer);
  if (!check.ok) throw new Error(check.errors[0]);
  const v = check.value;
  const choice = found.choices.find((item) => item.id === v.choice);
  const amount = choice.id === "other" ? v.corrected : choice.amount;
  const [first, second] = found.choices;
  return [
    found.title + " variance: " + formatMoney(Math.abs(found.difference)) + " (" + first.label + " " + formatMoney(first.amount) + " vs " + second.label + " " + formatMoney(second.amount) + ")",
    "Correct figure: " + choice.label + " (" + formatMoney(amount) + ")",
    "Explanation: " + v.explanation,
    "Resolved by: " + by + " on " + stamp,
  ].join("\n");
}

export function parseVarianceResolution(text) {
  const raw = String(text || "");
  const out = [];
  const pattern = /(Deposit|Sales) variance: \S+ \((.+?) (-?\$[\d,]+\.\d{2}) vs (.+?) (-?\$[\d,]+\.\d{2})\)\nCorrect figure: (.+?) \((-?\$[\d,]+\.\d{2})\)\nExplanation: ([\s\S]*?)\nResolved by: ([^\n]*)/g;
  let m;
  while ((m = pattern.exec(raw))) {
    const kind = m[1].toLowerCase();
    const spec = VARIANCE_KINDS[kind];
    const choice = m[6] === spec.first.label ? spec.first.id : m[6] === "Other / Corrected Figure" ? "other" : spec.second.id;
    out.push({
      kind,
      first: parseMoney(m[3]),
      second: parseMoney(m[5]),
      choice,
      amount: parseMoney(m[7]),
      explanation: m[8],
      resolvedBy: m[9],
    });
  }
  return out;
}

// A saved answer covers a mismatch only while both figures are unchanged.
// Text typed straight into the sheet by hand also counts as answered.
export function unresolvedVariances(found, savedText) {
  const text = String(savedText || "").trim();
  if (!text) return found.slice();
  const saved = parseVarianceResolution(text);
  if (!saved.length) return [];
  return found.filter((item) => !saved.some((s) => s.kind === item.kind &&
    Math.round(s.first * 100) === Math.round(item.choices[0].amount * 100) &&
    Math.round(s.second * 100) === Math.round(item.choices[1].amount * 100)));
}

export function normalizeNotes(text) {
  return String(text == null ? "" : text).replace(/\r\n/g, "\n").trim();
}

export function recapNeedsReview(day) {
  if (!day || !day.hasData) return false;
  if (!normalizeNotes(day.notes)) return true;
  if (!day.figures || !hasNumber(day.figures.countedDeposit)) return true;
  return unresolvedVariances(detectVariances(day.figures), day.varianceText).length > 0;
}

function pct(value) {
  return Math.round(Math.abs(value)) + "%";
}

// Two or three optional questions drawn from the day's own numbers.
export function buildNudges(recap) {
  const r = recap || {};
  const day = r.metrics || {};
  const avg = r.averages || {};
  const goals = r.targets || {};
  const list = [];
  const add = (id, weight, text, starter) => list.push({ id, weight, text, starter });

  (r.variances || detectVariances(r.figures)).forEach((v) => {
    const gap = formatMoney(Math.abs(v.difference));
    if (v.kind === "deposit") add("deposit-variance", 100, "The counted deposit and Revel cash are " + gap + " apart — what happened at the drawer today?", "Deposit difference of " + gap + ": ");
    else add("sales-variance", 95, "Net sales are off by " + gap + " between reports — any voids, refunds, or late adjustments?", "Sales difference of " + gap + ": ");
  });

  const sales = percentChange(day.netSales, avg.netSales);
  if (sales != null && sales <= -8) {
    add("sales-down", 80 + Math.min(15, -sales / 2), "Net sales were down " + pct(sales) + " vs. the 4-week average — weather, staffing, or a slow rush?", "Sales down " + pct(sales) + " vs. 4-week average: ");
  } else if (sales != null && sales >= 8) {
    add("sales-up", 80 + Math.min(15, sales / 2), "Net sales were up " + pct(sales) + " vs. the 4-week average — what went well that the team should repeat?", "Sales up " + pct(sales) + " vs. 4-week average: ");
  }

  const timers = [
    { key: "window", name: "Window average", short: "Window" },
    { key: "lane", name: "Lane average", short: "Lane" },
    { key: "greet", name: "Greet average", short: "Greet" },
  ];
  let timerAdded = false;
  timers.forEach((t) => {
    const change = percentChange(day[t.key], avg[t.key]);
    const diff = hasNumber(day[t.key]) && hasNumber(avg[t.key]) ? day[t.key] - avg[t.key] : 0;
    const floor = t.key === "greet" ? 3 : 10;
    if (timerAdded || change == null) return;
    if (change >= 15 && diff >= floor) {
      timerAdded = true;
      add("timer-spike", 75 + Math.min(15, change / 4), t.name + " was " + formatTimer(day[t.key]) + ", " + formatTimer(diff) + " slower than the 4-week average — any bottleneck to note?", t.short + " slower than usual (" + formatTimer(day[t.key]) + "): ");
    } else if (change <= -15 && -diff >= floor) {
      timerAdded = true;
      add("timer-faster", 60, t.name + " improved to " + formatTimer(day[t.key]) + " — what helped the line move?", t.short + " faster than usual (" + formatTimer(day[t.key]) + "): ");
    }
  });
  if (!timerAdded && hasNumber(day.window) && hasNumber(goals.window) && goals.window > 0 && day.window > goals.window * 1.1) {
    add("window-goal", 65, "Window average was " + formatTimer(day.window) + " against a " + formatTimer(goals.window) + " goal — where did the time go?", "Window average " + formatTimer(day.window) + " vs. " + formatTimer(goals.window) + " goal: ");
  }

  if (hasNumber(day.spmh) && hasNumber(goals.spmh) && goals.spmh > 0) {
    if (day.spmh < goals.spmh * 0.95) {
      add("spmh-low", 70, "SPMH came in at " + formatMoney(day.spmh) + ", under the " + formatMoney(goals.spmh) + " goal — was the schedule heavier than the traffic?", "SPMH " + formatMoney(day.spmh) + " vs. " + formatMoney(goals.spmh) + " goal: ");
    } else if (day.spmh >= goals.spmh * 1.15) {
      add("spmh-high", 55, "SPMH reached " + formatMoney(day.spmh) + ", well above goal — did the team have enough hands during the rush?", "SPMH " + formatMoney(day.spmh) + ": ");
    }
  }

  const laneHigh = percentChange(day.laneHigh, avg.laneHigh);
  if (laneHigh != null && laneHigh >= 40 && day.laneHigh - avg.laneHigh >= 120) {
    add("lane-high", 50, "The longest lane time hit " + formatTimer(day.laneHigh) + " — do you know what held that car up?", "Longest lane time " + formatTimer(day.laneHigh) + ": ");
  }

  if (hasNumber(goals.weeklySales) && goals.weeklySales > 0 && hasNumber(r.weekToDate) && r.weekDays > 0) {
    const pace = (goals.weeklySales / 7) * r.weekDays;
    const change = percentChange(r.weekToDate, pace);
    if (change != null && change <= -10) {
      add("weekly-pace", 45, "Week-to-date sales are " + pct(change) + " behind the weekly goal pace — anything you can try for the rest of the week?", "Week-to-date sales pace: ");
    }
  }

  list.sort((a, b) => b.weight - a.weight);
  const picked = list.slice(0, 3);

  const fallbacks = [];
  const has = (prefix) => picked.some((p) => p.id.indexOf(prefix) === 0);
  if (hasNumber(day.netSales) && !has("sales-")) {
    fallbacks.push({ id: "sales-steady", text: sales != null
      ? "Net sales were " + formatMoney(day.netSales) + ", close to the 4-week average — what kept the day steady?"
      : "Net sales came in at " + formatMoney(day.netSales) + " — what stood out about today's traffic?", starter: "Sales: " });
  }
  if (hasNumber(day.window) && !has("timer-") && !has("window-")) fallbacks.push({ id: "drive-thru", text: "Drive-thru window average was " + formatTimer(day.window) + " — how did the rush feel at the window?", starter: "Drive-thru: " });
  if (hasNumber(day.spmhHigh) && !has("spmh-")) fallbacks.push({ id: "spmh-peak", text: "SPMH peaked at " + formatMoney(day.spmhHigh) + " — who or what made that hour work?", starter: "Busiest hour: " });
  fallbacks.push({ id: "win", text: "What was one win for the team today?", starter: "Win: " });
  fallbacks.push({ id: "opportunity", text: "What's one thing you'd like to improve tomorrow?", starter: "Opportunity: " });
  for (const f of fallbacks) {
    if (picked.length >= 2) break;
    picked.push(f);
  }
  return picked.map(({ id, text, starter }) => ({ id, text, starter }));
}

export function applyNudge(current, nudge) {
  const text = String(current || "");
  if (text.indexOf(nudge.starter.trim()) !== -1) return text;
  const base = text.replace(/\s+$/, "");
  return (base ? base + "\n" : "") + nudge.starter;
}
