// Store Snapshots: the weekly Store Management Snapshot form for both brands,
// and the rules behind the Admin Results view.
// Keep the brand columns and access rules in step with snapshot*_ in apps-script/Code.gs.

import { STORE_CHOICES, isAdmin, snapshotStoresFor, snapshotResultStoresFor } from "./roles.js";

export const SNAPSHOT_TEXT_LIMIT = 4000;
export const SNAPSHOT_BONUS_NOTE = "A Store Snapshot not completed by the deadline is a $25 bonus reduction.";

export const SNAPSHOT_RUBRIC = {
  "title": "10-Point Scoring Rubric",
  "intro": "Without a rubric, our 10-point scale will slowly collapse into a 3-point scale (6 = bad week, 8 = normal, 10 = unicorn). A rubric restores honesty and gives us shared language.\n\nI would highly recommend that you print this page to reference as you rate yourself on the following page.",
  "sections": [
    {
      "title": "9–10 — Exceptional / Model Week",
      "body": "• All expectations were met without reminders\n• Systems worked as designed\n• Issues were identified and addressed early\n• Results were measurably strong, not just “felt good”\n• This week could be shown as an example to another manager\n\nIf every week were like this, the business would compound forward."
    },
    {
      "title": "7–8 — Solid / Expected Performance",
      "body": "• Core expectations were met\n• Minor issues occurred but were handled appropriately\n• No fires, no surprises, no scrambling\n• Results align with plan and historical norms\n\nThis is what a good, reliable leader produces most weeks.\n\n⚠️ Important:\nThis is where most honest weeks should land."
    },
    {
      "title": "5–6 — Inconsistent / Needs Attention",
      "body": "• Some expectations were met, others were missed\n• Problems required follow-up, reminders, or owner involvement\n• Systems existed but were not consistently used\n• Results were uneven or trending the wrong direction\n\nNothing catastrophic—but momentum is at risk if this repeats."
    },
    {
      "title": "3–4 — Reactive / Below Standard",
      "body": "• Multiple missed expectations\n• Firefighting dominated the week\n•.Tasks were late, skipped, or rediscovered after the fact\n• Team or guests felt the impact\n\nThis week created future problems instead of preventing them."
    },
    {
      "title": "1–2 — Unacceptable / Breakdown",
      "body": "• Core responsibilities were not fulfilled\n• Issues were hidden, ignored, or discovered by others\n• Systems failed due to neglect, not complexity\n• Trust was damaged with team, guests, or ownership\n\nImmediate correction and support are required."
    },
    {
      "title": "Level-Setting",
      "body": "• An 8 is not ‘barely acceptable’ and a 10 is not ‘I worked really hard.’\n• A 7–8 is a good week where systems worked and nothing required heroics.\n• 9–10 weeks should be rare and obvious.\n\nScoring yourself a 9 or 10 means you’re ready to explain why it was truly exceptional.\nNo punishment—just accountability."
    }
  ]
};

export const SNAPSHOT_BRANDS = {
  "PR": {
    "id": "PR",
    "label": "Pizza Ranch",
    "stores": [
      "WPR",
      "CPR"
    ],
    "weekDay": 0,
    "weekDayName": "Sunday",
    "dueDayName": "Tuesday",
    "intro": "Please complete this form every week on Monday or Tuesday for us to review together on our weekly call.  We may not review every week, but the form should still be completed every week regardless.",
    "weekHelp": "Select last Sunday's Date (yesterday's date if you're doing this on Monday)",
    "rateIntro": "Please rate your performance honestly in each area specifically for the last week (Monday-Sunday)",
    "summaryIntro": "A restaurant GM’s administrative job is to turn chaos into repeatable results using numbers, systems, and people—not heroics.",
    "ratings": [
      {
        "id": "sales",
        "label": "Sales",
        "short": "Sales",
        "description": "Accurately forecasted sales and executed controllable actions to achieve YOY sales targets.\n\nDedicated time was spent last week on marketing/community connection.\n\nFood for thought: You can’t control traffic, but you are fully accountable for preparation, execution, and response."
      },
      {
        "id": "labor",
        "label": "Labor",
        "short": "Labor",
        "description": "Consistently met labor goals daily and weekly. Every MOD and Senior Manager actively managed labor in real time and adjusted staffing appropriately.\n\nFood for thought: Overstaffing to “keep the peace” slowly kills margins. Understaffing burns out your best people. Management must be comfortable making unpopular but necessary labor decisions."
      },
      {
        "id": "communication",
        "label": "Communication",
        "short": "Communication",
        "description": "My owners and team would say I communicated clearly, consistently, and proactively. Expectations were understood. Daily communication was positive. WhatsApp responses were timely (or properly covered), including days off. Email was reviewed daily and responded to within one business day.\n\nFood for thought: Silence from upper management usually means problems are being hidden—or ignored."
      },
      {
        "id": "guest",
        "label": "Guest Satisfaction",
        "short": "Guest Satisfaction",
        "description": "All Qualtrics scores met or exceeded PRI goals and were stable or improving. Google rating remains above 4.5. All reviews across all platforms have been responded to."
      },
      {
        "id": "training",
        "label": "Training (Multiplication)",
        "short": "Training",
        "description": "Post-MIT managers are trained and growing. Managers were actively training team members to multiply leadership impact. PRI training protocols were followed. Shift focus was held every shift.\n\nFood for thought: If Senior Management spends all their time “putting out fires,” it’s usually because training admin was done lazily months earlier."
      },
      {
        "id": "tasks",
        "label": "Task Management",
        "short": "Task Management",
        "description": "Tasks assigned to me or my team were tracked, owned, and completed on time without repeated reminders (FreshCheq, Safety Culture, MeazureUp, WhatsApp).\n\nFood for thought: Missed tasks are rarely about time—they’re about ownership."
      },
      {
        "id": "financial",
        "label": "Financial Management",
        "short": "Financial Management",
        "description": "Financial controls are current and accurate: receivables, deposit validations, deposits/change runs, CIFNs submitted in ApprovalMax, spending within budget, and all voids/discounts/comps/refunds reviewed. Nothing is past due.\n\nFood for thought: Financial discipline prevents tomorrow’s emergencies—it doesn’t create today’s praise."
      },
      {
        "id": "admin",
        "label": "Store Administration",
        "short": "Store Administration",
        "description": "Management and Team Schedules were submitted for review and posted on time.\n\nInventory and Ordering were completed accurately and on time.  Food Cost report has been reviewed and variances investigated.\n\nSubmitted payroll timely (if appropriate).\n\nMaintained positive vendor relationships.\n\nDisciplinary procedures (coaching, marks, write-ups) were followed and documented timely.\n\nFood for thought: Weak Managers rely on memory. Strong Managers rely on systems."
      },
      {
        "id": "cleanliness",
        "label": "Cleanliness",
        "short": "Cleanliness",
        "description": "Cleaning assignments are clearly owned, delegated, and verified by management. All areas were cleaned last week. Office is clean and organized.\n\nAre we demonstrating a level of cleanliness that brings glory to God?"
      },
      {
        "id": "morale",
        "label": "Morale",
        "short": "Morale",
        "description": "Manager morale is high. Team morale is high. Guests and team members comment positively on our culture and attitude.\n\nFood for thought: Morale is rarely about perks—it’s about clarity, fairness, and follow-through."
      }
    ],
    "questions": [
      {
        "id": "exceeded",
        "title": "Honest Reflection",
        "prompt": "What is one area you exceeded in this week, if any, and why?",
        "required": true,
        "multiline": false
      },
      {
        "id": "underperformed",
        "title": "Honest Reflection",
        "prompt": "What is one area you underperformed in this week, if any, and why?",
        "required": true,
        "multiline": false
      },
      {
        "id": "commitment",
        "title": "Commitment",
        "prompt": "What is one specific action you will take this week to improve?",
        "required": true,
        "multiline": false
      },
      {
        "id": "storeTopics",
        "title": "Store Meeting Topics",
        "prompt": "Topics (if any) I would like to cover in our store meeting:",
        "required": false,
        "multiline": true
      },
      {
        "id": "combinedTopics",
        "title": "Combined Meeting Topics",
        "prompt": "Topics (if any) I would like to cover in our combined meeting:",
        "required": false,
        "multiline": true
      }
    ]
  },
  "Z": {
    "id": "Z",
    "label": "Ziggi's",
    "stores": [
      "WZ",
      "SPZ"
    ],
    "weekDay": 6,
    "weekDayName": "Saturday",
    "dueDayName": "Monday",
    "intro": "Please complete this form every week on Sunday or Monday for us to review together on our weekly call.",
    "weekHelp": "Select last Saturday's Date (yesterday if you're doing this on Sunday)",
    "rateIntro": "Please rate your performance honestly in each area specifically for the last week (Sunday-Saturday).",
    "summaryIntro": "A GM’s administrative job is to turn chaos into repeatable results using numbers, systems, and people—not heroics.",
    "ratings": [
      {
        "id": "sales",
        "label": "Sales",
        "short": "Sales",
        "description": "Executed controllable actions to achieve targets.\n\nGoals: YOY Transactions >10%\nYOY Sales >10%\nIf year 1, then MOM > 2%\n\nFood for thought: You can’t fully control traffic, but you are fully accountable for preparation, execution, and response."
      },
      {
        "id": "labor",
        "label": "Labor",
        "short": "Labor",
        "description": "Consistently met labor goals daily and weekly ($70-75 SPMH). Managers and Shift Leads actively managed labor in real time and adjusted staffing appropriately.\n\nFood for thought: Overstaffing to “keep the peace” slowly kills margins. Understaffing burns out your best people. Management must be comfortable making unpopular but necessary labor decisions."
      },
      {
        "id": "communication",
        "label": "Communication",
        "short": "Communication",
        "description": "My owners and team would say I communicated clearly, consistently, and proactively. Expectations were understood. Daily communication was positive. WhatsApp responses were timely (or properly covered), including days off. Emails and voicemails were reviewed daily and responded to within one business day.\n\nFood for thought: Silence from management usually means problems are being hidden—or ignored."
      },
      {
        "id": "speed",
        "label": "Speed",
        "short": "Speed",
        "description": "We achieved an 85% success rate or better for the week."
      },
      {
        "id": "marketing",
        "label": "Marketing",
        "short": "Marketing",
        "description": "I spent at least 2-3 of my 45 hours directly focused on marketing activities, such as drink drops, community connection, in-store sampling, coupon distribution, event preparation and participation, etc."
      },
      {
        "id": "guest",
        "label": "Guest Satisfaction",
        "short": "Guest Satisfaction",
        "description": "Achieved a perfect score on mystery shop (if applicable).  Google rating remains above 4.5. Positive reviews on 3rd party platforms."
      },
      {
        "id": "training",
        "label": "Training (Multiplication)",
        "short": "Training",
        "description": "Managers were actively training team members to multiply impact. All ZCF training protocols were followed."
      },
      {
        "id": "tasks",
        "label": "Task Management",
        "short": "Task Management",
        "description": "Tasks assigned to me or my team were tracked, owned, and completed on time without repeated reminders (Safety Culture, WhatsApp, ZCF-assinged tasks).\n\nFood for thought: Missed tasks are rarely about time—they’re about ownership."
      },
      {
        "id": "admin",
        "label": "Store Administration",
        "short": "Store Administration",
        "description": "Schedules were posted on time.\n\nInventory and Ordering were completed accurately and on time.  We did not run out of any product.\n\nDaily tasks were completed daily: Recap, deposits, discount review.\n\nAccountability Checklist is being managed daily, and the team is keeping up with responsibilities.\n\nDisciplinary procedures (coaching, marks, write-ups) were followed and documented timely.\n\nFood for thought: Weak Managers rely on memory. Strong Managers rely on systems."
      },
      {
        "id": "cleanliness",
        "label": "Cleanliness",
        "short": "Cleanliness",
        "description": "Cleaning assignments are clearly owned, delegated, and verified by management. All areas were cleaned last week. Office area is clean and organized."
      },
      {
        "id": "morale",
        "label": "Morale",
        "short": "Morale",
        "description": "Morale is high. Customers and team members comment positively on our culture and attitude.\n\nFood for thought: Morale is rarely about perks—it’s about clarity, fairness, and follow-through."
      }
    ],
    "questions": [
      {
        "id": "exceeded",
        "title": "Honest Reflection",
        "prompt": "What is one area you exceeded in this week, and why?",
        "required": true,
        "multiline": false
      },
      {
        "id": "underperformed",
        "title": "Honest Reflection",
        "prompt": "What is one area you underperformed in this week, and why?",
        "required": true,
        "multiline": false
      },
      {
        "id": "commitment",
        "title": "Commitment",
        "prompt": "What is one specific action you will take this week to improve?",
        "required": true,
        "multiline": false
      },
      {
        "id": "discussionTopics",
        "title": "Discussion Topics",
        "prompt": "Please list any topics you would like to add to the agenda for our weekly meeting.",
        "required": false,
        "multiline": true
      }
    ]
  }
};

// Column order of each brand's "Form Responses 1" tab.
export const SNAPSHOT_COLUMNS = {
  PR: ["timestamp", "name", "weekEnding", "sales", "labor", "communication", "guest", "training", "tasks", "financial", "admin", "cleanliness", "morale", "exceeded", "commitment", "storeTopics", "combinedTopics", "email", "underperformed"],
  Z: ["timestamp", "name", "weekEnding", "sales", "labor", "communication", "speed", "marketing", "guest", "training", "tasks", "admin", "cleanliness", "morale", "exceeded", "underperformed", "commitment", "discussionTopics"],
};

export const SNAPSHOT_STORE_CODES = ["WPR", "CPR", "WZ", "SPZ"];

export const SNAPSHOT_FILTERS = [
  { id: "all", label: "All 4 Stores", stores: ["WPR", "CPR", "WZ", "SPZ"] },
  { id: "PR", label: "Pizza Ranch (WPR + CPR)", stores: ["WPR", "CPR"] },
  { id: "Z", label: "Ziggi's (WZ + SPZ)", stores: ["WZ", "SPZ"] },
  { id: "WPR", label: "WPR — Pizza Ranch Wentzville", stores: ["WPR"] },
  { id: "CPR", label: "CPR — Pizza Ranch Cottleville", stores: ["CPR"] },
  { id: "WZ", label: "WZ — Ziggi's Wentzville", stores: ["WZ"] },
  { id: "SPZ", label: "SPZ — Ziggi's St. Peters", stores: ["SPZ"] },
];

export function snapshotStoreLabel(code) {
  const found = STORE_CHOICES.find((s) => s.code === code);
  return found ? found.label : code;
}

export function brandForStore(code) {
  const c = String(code || "").toUpperCase();
  if (c === "WPR" || c === "CPR") return SNAPSHOT_BRANDS.PR;
  if (c === "WZ" || c === "SPZ") return SNAPSHOT_BRANDS.Z;
  return null;
}

export function snapshotTabs(user) {
  const tabs = [];
  if (snapshotStoresFor(user).length) tabs.push("submit");
  if (snapshotResultStoresFor(user).length) tabs.push("results");
  return tabs;
}

// Admins land on Admin Results unless they run one store themselves.
export function defaultSnapshotTab(user) {
  const tabs = snapshotTabs(user);
  if (isAdmin(user) && tabs.indexOf("results") !== -1) {
    const roles = (user && user.storeRoles) || {};
    const runs = SNAPSHOT_STORE_CODES.filter((code) => String(roles[code] || "").toLowerCase() === "gm");
    return runs.length === 1 ? "submit" : "results";
  }
  return tabs[0] || "";
}

// --- dates ---

function utc(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === key ? d : null;
}

export function isDateKey(key) { return !!utc(key); }

export function shiftDate(key, days) {
  const d = utc(key);
  if (!d) return "";
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function weekday(key) {
  const d = utc(key);
  return d ? d.getUTCDay() : -1;
}

export function chicagoToday(now) {
  const parts = {};
  new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(now ? new Date(now) : new Date()).forEach((p) => { parts[p.type] = p.value; });
  return parts.year + "-" + parts.month + "-" + parts.day;
}

// The most recent week-ending day on or before today.
export function defaultWeekEnding(store, today) {
  const brand = brandForStore(store);
  if (!brand || !isDateKey(today)) return "";
  return shiftDate(today, -((weekday(today) - brand.weekDay + 7) % 7));
}

// Nearest week-ending day of that brand, for a date typed on the wrong day.
export function snapWeekEnding(brandId, key) {
  const brand = SNAPSHOT_BRANDS[brandId];
  if (!brand || !isDateKey(key)) return "";
  let diff = (brand.weekDay - weekday(key) + 7) % 7;
  if (diff > 3) diff -= 7;
  return shiftDate(key, diff);
}

// Both brands share one results week, keyed by Pizza Ranch's Sunday.
// Ziggi's Saturday falls the day before.
export function resultsWeekKey(brandId, weekEnding) {
  const end = snapWeekEnding(brandId, weekEnding);
  if (!end) return "";
  return brandId === "Z" ? shiftDate(end, 1) : end;
}

export function brandWeekEnding(brandId, weekKey) {
  return brandId === "Z" ? shiftDate(weekKey, -1) : weekKey;
}

// Pizza Ranch is due Tuesday night and Ziggi's Monday night: two days after the week ends.
export function snapshotDeadline(brandId, weekEnding) {
  return shiftDate(snapWeekEnding(brandId, weekEnding), 2);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function formatDay(key) {
  const d = utc(key);
  if (!d) return "";
  return DAYS[d.getUTCDay()] + ", " + MONTHS[d.getUTCMonth()] + " " + d.getUTCDate() + ", " + d.getUTCFullYear();
}

export function shortDay(key) {
  const d = utc(key);
  return d ? MONTHS[d.getUTCMonth()] + " " + d.getUTCDate() : "";
}

// submittedAt is the sheet's local "YYYY-MM-DD HH:MM:SS".
export function formatSubmitted(stamp) {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(String(stamp || ""));
  if (!m) return isDateKey(stamp) ? formatDay(stamp) : "";
  const h = Number(m[2]);
  return DAYS[weekday(m[1])] + ", " + shortDay(m[1]) + " " + (h % 12 || 12) + ":" + m[3] + " " + (h >= 12 ? "PM" : "AM");
}

export function resultsWeekLabel(weekKey, stores) {
  const brands = brandsIn(stores);
  if (brands.length === 1) return formatDay(brandWeekEnding(brands[0], weekKey));
  return "Sat " + shortDay(shiftDate(weekKey, -1)) + " / " + formatDay(weekKey);
}

function brandsIn(stores) {
  const out = [];
  (stores || []).forEach((code) => {
    const b = brandForStore(code);
    if (b && out.indexOf(b.id) === -1) out.push(b.id);
  });
  return out;
}

// --- submission ---

export function validateSnapshot(store, draft, today) {
  const brand = brandForStore(store);
  const errors = [];
  if (!brand) return [{ field: "store", message: "Pick a store." }];
  const d = draft || {};
  if (!isDateKey(d.weekEnding)) errors.push({ field: "weekEnding", message: "Pick the Week Ending date." });
  else if (weekday(d.weekEnding) !== brand.weekDay) errors.push({ field: "weekEnding", message: "Week Ending must be a " + brand.weekDayName + "." });
  else if (today && d.weekEnding > today) errors.push({ field: "weekEnding", message: "Week Ending can't be in the future." });
  const scores = d.scores || {};
  brand.ratings.forEach((r) => {
    const n = Number(scores[r.id]);
    if (!Number.isInteger(n) || n < 1 || n > 10) errors.push({ field: r.id, message: "Rate " + r.label + " from 1 to 10." });
  });
  const answers = d.answers || {};
  brand.questions.forEach((q) => {
    const text = String(answers[q.id] == null ? "" : answers[q.id]).trim();
    if (q.required && !text) errors.push({ field: q.id, message: "Answer: " + q.prompt });
    else if (text.length > SNAPSHOT_TEXT_LIMIT) errors.push({ field: q.id, message: q.title + " can be up to " + SNAPSHOT_TEXT_LIMIT + " characters." });
  });
  return errors;
}

export function snapshotPayload(store, draft, allowDuplicate) {
  const brand = brandForStore(store);
  const scores = {};
  const answers = {};
  brand.ratings.forEach((r) => { scores[r.id] = Number(draft.scores[r.id]); });
  brand.questions.forEach((q) => { answers[q.id] = String((draft.answers || {})[q.id] || "").trim(); });
  const payload = { store, weekEnding: draft.weekEnding, scores, answers };
  if (allowDuplicate) payload.allowDuplicate = true;
  return payload;
}

export function existingFor(existing, store, weekEnding) {
  const brand = brandForStore(store);
  if (!brand || !isDateKey(weekEnding)) return null;
  const end = snapWeekEnding(brand.id, weekEnding);
  return (existing || []).find((e) => e.store === store && snapWeekEnding(brand.id, e.weekEnding) === end) || null;
}

// --- results ---

export function scoreBand(score) {
  const n = Number(score);
  if (score == null || score === "" || !isFinite(n)) return "";
  if (n < 5) return "red";
  if (n < 7) return "yellow";
  return "green";
}

export function averageScore(response) {
  const brand = SNAPSHOT_BRANDS[response && response.brand];
  if (!brand) return null;
  const values = brand.ratings.map((r) => (response.scores || {})[r.id]).filter((v) => typeof v === "number" && isFinite(v));
  if (!values.length) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
}

export function filterOptions(allowed) {
  const have = (allowed || []).slice();
  return SNAPSHOT_FILTERS.filter((f) => {
    if (f.id === "all") return true;
    return f.stores.some((s) => have.indexOf(s) !== -1);
  }).map((f) => (f.id === "all" && have.length < 4 ? Object.assign({}, f, { label: "All my stores" }) : f));
}

export function filterStores(filterId, allowed) {
  const f = SNAPSHOT_FILTERS.find((x) => x.id === filterId) || SNAPSHOT_FILTERS[0];
  return f.stores.filter((s) => (allowed || []).indexOf(s) !== -1);
}

export function responseWeeks(responses) {
  const seen = {};
  (responses || []).forEach((r) => {
    const k = resultsWeekKey(r.brand, r.weekEnding);
    if (k) seen[k] = true;
  });
  return Object.keys(seen).sort().reverse();
}

export function latestResultsWeek(responses, today) {
  const weeks = responseWeeks(responses);
  if (weeks.length) return weeks[0];
  return defaultWeekEnding("WPR", today);
}

// Weeks offered in the picker: every week with a response, the current week, and the selected one.
export function weekChoices(responses, today, selected) {
  const set = {};
  responseWeeks(responses).forEach((k) => { set[k] = true; });
  const current = defaultWeekEnding("WPR", today);
  if (current) set[current] = true;
  if (isDateKey(selected)) set[selected] = true;
  return Object.keys(set).sort().reverse();
}

export function weekResponses(responses, weekKey) {
  return (responses || []).filter((r) => resultsWeekKey(r.brand, r.weekEnding) === weekKey);
}

// The spreadsheet reads the first matching row, so the app does too.
export function storeWeekResponse(responses, store, weekKey) {
  const list = weekResponses(responses, weekKey).filter((r) => r.store === store);
  return { response: list[0] || null, count: list.length };
}

export function submissionStatus(store, weekKey, responses, today) {
  const brand = brandForStore(store);
  const end = brandWeekEnding(brand.id, weekKey);
  const due = snapshotDeadline(brand.id, end);
  const found = storeWeekResponse(responses, store, weekKey);
  if (found.response) {
    const day = String(found.response.submittedAt || "").slice(0, 10);
    const late = isDateKey(day) && day > due;
    return { store, status: late ? "late" : "submitted", label: late ? "Late" : "Submitted", due, weekEnding: end, submittedAt: found.response.submittedAt || "", response: found.response, count: found.count };
  }
  if (today && today <= due) return { store, status: "pending", label: "Due " + DAYS[weekday(due)] + " night", due, weekEnding: end, submittedAt: "", response: null, count: 0 };
  return { store, status: "missing", label: "Missing", due, weekEnding: end, submittedAt: "", response: null, count: 0 };
}

// Categories across the brands in view, in each brand's order.
export function resultCategories(stores) {
  const brands = brandsIn(stores);
  if (brands.length === 1) return SNAPSHOT_BRANDS[brands[0]].ratings.map((r) => ({ id: r.id, label: r.short }));
  if (!brands.length) return [];
  const order = ["sales", "labor", "communication", "speed", "marketing", "guest", "training", "tasks", "financial", "admin", "cleanliness", "morale"];
  const all = {};
  brands.forEach((b) => SNAPSHOT_BRANDS[b].ratings.forEach((r) => { all[r.id] = r.short; }));
  return order.filter((id) => all[id]).map((id) => ({ id, label: all[id] }));
}

export function resultRows(responses, weekKey, stores, includeUnassigned) {
  const rows = [];
  stores.forEach((store) => {
    const found = storeWeekResponse(responses, store, weekKey);
    if (found.response) rows.push(Object.assign({}, found.response, { count: found.count, average: averageScore(found.response) }));
  });
  if (includeUnassigned) {
    const brands = brandsIn(stores);
    weekResponses(responses, weekKey).forEach((r) => {
      if (!r.store && brands.indexOf(r.brand) !== -1) rows.push(Object.assign({}, r, { count: 1, average: averageScore(r) }));
    });
  }
  return rows;
}

export function topicGroups(rows) {
  const groups = [
    { id: "storeTopics", title: "Store Meeting Topics", brand: "PR", items: [] },
    { id: "combinedTopics", title: "Combined Meeting Topics", brand: "PR", items: [] },
    { id: "discussionTopics", title: "Discussion Topics", brand: "Z", items: [] },
  ];
  (rows || []).forEach((r) => {
    groups.forEach((g) => {
      if (g.brand !== r.brand) return;
      const text = String((r.answers || {})[g.id] || "").trim();
      if (text) g.items.push({ store: r.store, name: r.name, text });
    });
  });
  return groups.filter((g) => (rows || []).some((r) => r.brand === g.brand));
}
