export const HOME_LAYOUTS = [
  {
    id: "today",
    title: "Today Dashboard",
    blurb: "See today's checklists, This Week's To-Do's, audits, and past due work.",
  },
  {
    id: "launcher",
    title: "Action-First Launcher",
    blurb: "Large buttons for audits, certifications, past due, and links.",
  },
  {
    id: "feed",
    title: "Alert Feed",
    blurb: "One list sorted by what is most urgent, with a store filter.",
  },
  {
    id: "scorecard",
    title: "Store Scorecard",
    blurb: "A card for each store, This Week's To-Do's, and certification progress.",
  },
];

const LAYOUT_IDS = HOME_LAYOUTS.map((item) => item.id);
const RANCH = { WPR: true, CPR: true };
const ZIGGIS = { WZ: true, SPZ: true };

export function defaultHomeLayout(user, stores) {
  const admin = String(user && user.role || "").toLowerCase() === "admin";
  const count = (stores || []).length;
  if (admin || count > 1) return "scorecard";
  return "today";
}

export function homeLayoutKey(email) {
  return "b6audit.homeLayout." + String(email || "").trim().toLowerCase();
}

export function readHomeLayout(storage, user, stores) {
  const fallback = defaultHomeLayout(user, stores);
  if (!storage || !user || !user.email) return fallback;
  let saved = "";
  try { saved = storage.getItem(homeLayoutKey(user.email)) || ""; } catch (err) { saved = ""; }
  return LAYOUT_IDS.includes(saved) ? saved : fallback;
}

export function writeHomeLayout(storage, email, layoutId) {
  if (!storage || !email || !LAYOUT_IDS.includes(layoutId)) return false;
  storage.setItem(homeLayoutKey(email), layoutId);
  return true;
}

export function chicagoDateKey(now) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now || new Date());
  const pick = (type) => parts.find((part) => part.type === type).value;
  return pick("year") + "-" + pick("month") + "-" + pick("day");
}

export function chicagoHour(now) {
  const text = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    hour: "numeric",
    hourCycle: "h23",
  }).format(now || new Date());
  return Number(text);
}

export function greetingForHour(hour) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function formatDayLabel(dateKey) {
  const bits = String(dateKey || "").split("-").map(Number);
  if (bits.length !== 3 || bits.some((n) => !n)) return "";
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(bits[0], bits[1] - 1, bits[2])));
}

export function chicagoWeek(dateKey) {
  const bits = String(dateKey || "").split("-").map(Number);
  const utc = new Date(Date.UTC(bits[0], bits[1] - 1, bits[2]));
  const day = utc.getUTCDay();
  const monday = new Date(utc);
  monday.setUTCDate(utc.getUTCDate() + (day === 0 ? -6 : 1 - day));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  const iso = (date) => date.toISOString().slice(0, 10);
  return { start: iso(monday), end: iso(sunday) };
}

export function inWeek(dateKey, week) {
  const key = String(dateKey || "").slice(0, 10);
  return !!(week && key && key >= week.start && key <= week.end);
}

export function storeBrand(code) {
  const name = String(code || "").toUpperCase();
  if (RANCH[name]) return "ranch";
  if (ZIGGIS[name]) return "ziggis";
  return "other";
}

function knownHomeStore(code) {
  const name = String(code || "").trim().toUpperCase();
  return RANCH[name] || ZIGGIS[name] ? name : "";
}

export function homeStoreKey(email) {
  return "b6audit.homeStore." + String(email || "").trim().toLowerCase();
}

export function readHomeStore(storage, email, stores) {
  let saved = "";
  try { saved = (storage && storage.getItem(homeStoreKey(email))) || ""; } catch (err) { saved = ""; }
  const code = knownHomeStore(saved);
  if (!code) return "ALL";
  if (Array.isArray(stores)) {
    const allowed = stores.map((store) => {
      const raw = store && store.code != null ? store.code : store;
      return String(raw || "").trim().toUpperCase();
    }).filter(Boolean);
    if (allowed.indexOf(code) === -1) return "ALL";
  }
  return code;
}

export function writeHomeStore(storage, email, code) {
  const value = knownHomeStore(code) || "ALL";
  if (!storage || !email) return value;
  try { storage.setItem(homeStoreKey(email), value); } catch (err) {}
  return value;
}

export function settleHomeStore(storage, email, stores) {
  const resolved = readHomeStore(storage, email, stores);
  let raw = "";
  try { raw = (storage && storage.getItem(homeStoreKey(email))) || ""; } catch (err) { raw = ""; }
  if (String(raw).trim().toUpperCase() !== resolved) writeHomeStore(storage, email, resolved);
  return resolved;
}

function firstName(user) {
  const name = String(user && user.name || "").trim();
  if (!name) return "there";
  // A level preview is not a person. Keep the whole label, such as Team Member.
  if (user && user.userId === "view-as-role") return name;
  return name.split(/\s+/)[0];
}

function todoFromMine(todo) {
  return {
    id: String(todo.todoId || ""),
    title: String(todo.title || "To-do"),
    store: String(todo.store || "").toUpperCase(),
    due: String(todo.dueDate || ""),
    dueState: String(todo.dueState || "none"),
    who: "",
    kind: String(todo.kind || ""),
    templateId: String(todo.templateId || ""),
    scheduleId: String(todo.scheduleId || ""),
    assignedTo: String(todo.assignedTo || ""),
  };
}

function todoFromReport(item) {
  let dueState = "none";
  if (item.closed) dueState = "closed";
  else if (Number(item.daysFromToday) < 0) dueState = "past";
  else if (Number(item.daysFromToday) === 0) dueState = "today";
  else if (Number(item.daysFromToday) > 0) dueState = "upcoming";
  return {
    id: String(item.todoId || ""),
    title: String(item.title || "To-do"),
    store: String(item.store || "").toUpperCase(),
    due: String(item.dueDate || ""),
    dueState,
    who: String(item.displayName || ""),
    kind: String(item.kind || ""),
    templateId: String(item.templateId || ""),
    scheduleId: String(item.scheduleId || ""),
    assignedTo: String(item.assignedTo || ""),
  };
}

function byDue(a, b) {
  if (a.due === b.due) return a.title.localeCompare(b.title);
  return a.due < b.due ? -1 : 1;
}

// This Week's To-Do's is a personal list. Unassigned store work and other
// people's tasks stay on To-Dos, including Other To-Dos.
function assignedPersonally(item, email) {
  const me = String(email || "").trim().toLowerCase();
  if (!me) return false;
  return String(item && item.assignedTo || "")
    .split(/[,|]/)
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
    .indexOf(me) !== -1;
}

export function buildHomeModel(input) {
  const user = input.user || {};
  const stores = input.stores || [];
  const today = input.today || chicagoDateKey();
  const week = chicagoWeek(today);
  const admin = String(user.role || "").toLowerCase() === "admin" || user.admin === true;
  const role = String(user.role || "").toLowerCase();
  const canCerts = input.canCerts === true || (
    input.canCerts !== false && ["admin", "gm", "manager", "trainer"].includes(role)
  );
  const access = {
    audits: input.canAudits !== false,
    todos: input.canTodos !== false,
    certs: !!canCerts,
    people: input.canManageUsers === true,
    links: true,
    logs: !!input.canLogs,
    pastdue: input.canPastDue != null ? !!input.canPastDue : admin,
    builder: input.canBuilder != null ? !!input.canBuilder : admin,
  };
  const reportItems = input.pastDueReport && input.pastDueReport.items;
  const todos = (access.todos
    ? (access.pastdue && reportItems ? reportItems.map(todoFromReport) : (input.todos || []).map(todoFromMine))
    : []
  ).filter((item) => item.id || item.title);
  const open = todos.filter((item) => item.dueState !== "closed");
  const pastDue = open.filter((item) => item.dueState === "past").sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.title.localeCompare(b.title)));
  const dueToday = open.filter((item) => item.dueState === "today").sort(byDue);
  const upcoming = open.filter((item) => item.dueState === "upcoming").sort(byDue);
  const certs = access.certs ? (input.certs || []).map((session) => ({
    id: String(session.sessionId || ""),
    name: (String(session.employeeFirst || "") + " " + String(session.employeeLast || "")).trim(),
    cert: String(session.certName || "Certification"),
    store: String(session.store || "").toUpperCase(),
    status: String(session.status || ""),
    score: Number(session.scorePct) || 0,
    date: String(session.latestDate || session.initialDate || ""),
  })) : [];
  const recentCerts = certs.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.name.localeCompare(b.name)));
  const passedThisWeek = recentCerts.filter((item) => item.status === "passed" && inWeek(item.date, week));
  const certsThisWeek = recentCerts.filter((item) => inWeek(item.date, week));
  const paused = (access.audits ? (input.paused || []) : []).map((item) => ({
    id: String(item.auditId || ""),
    title: String(item.templateName || "Audit"),
    store: String(item.store || "").toUpperCase(),
    storeLabel: String(item.storeLabel || item.store || ""),
    when: String(item.updatedAt || item.startedAt || ""),
    who: String(item.auditorName || ""),
  }));
  const storeLine = stores.length === 1
    ? (stores[0].label || stores[0].code)
    : (input.scopeLabel || (stores.length ? "All stores" : "No store assigned"));
  const activity = []
    .concat(recentCerts.slice(0, 8).map((item) => ({
      title: item.status === "passed"
        ? item.name + " passed " + item.cert
        : item.name + " needs a retake in " + item.cert,
      detail: item.store + (item.score ? " · " + item.score + "%" : ""),
      when: item.date,
      store: item.store,
    })))
    .concat(paused.slice(0, 8).map((item) => ({
      title: item.who ? item.who + " is working on " + item.title : item.title + " is in progress",
      detail: item.storeLabel || item.store,
      when: item.when.slice(0, 10),
      store: item.store,
    })));
  activity.sort((a, b) => (a.when < b.when ? 1 : a.when > b.when ? -1 : 0));
  const scheduledAudits = open.filter((item) => item.kind === "audit" && item.templateId && (item.dueState === "today" || item.dueState === "past"));
  const logs = access.logs ? (input.logs || []).map((item) => ({
    templateId: String(item.templateId || ""),
    name: String(item.name || "Checklist"),
    store: String(item.store || "").toUpperCase(),
    status: String(item.status || "due"),
    slotLabel: String(item.slotLabel || item.dueLabel || ""),
    dayKey: String(item.dayKey || ""),
    slotKey: String(item.slotKey || ""),
    phase: String(item.phase || ""),
  })) : [];
  const logsOverdue = logs.filter((item) => item.status === "overdue");
  const logsDue = logs.filter((item) => item.status === "due");
  const feed = []
    .concat(logsOverdue.map((item) => ({ rank: 0, when: item.dayKey, kind: "log", title: item.name, detail: item.store + " · Overdue · " + item.slotLabel, store: item.store, action: "log", templateId: item.templateId, dayKey: item.dayKey, slotKey: item.slotKey, id: item.templateId })))
    .concat(pastDue.map((item) => ({ rank: 0, when: item.due, kind: "past", title: item.title, detail: item.store + (item.who ? " · " + item.who : ""), store: item.store, action: item.kind === "audit" ? "audit" : "todo", templateId: item.templateId, id: item.id })))
    .concat(logsDue.filter((item) => item.phase !== "later").map((item) => ({ rank: 1, when: item.dayKey, kind: "log", title: item.name, detail: item.store + " · Due · " + item.slotLabel, store: item.store, action: "log", templateId: item.templateId, dayKey: item.dayKey, slotKey: item.slotKey, id: item.templateId })))
    .concat(dueToday.map((item) => ({ rank: 1, when: item.due, kind: "today", title: item.title, detail: item.store, store: item.store, action: item.kind === "audit" ? "audit" : "todo", templateId: item.templateId, id: item.id })))
    .concat(recentCerts.filter((item) => item.status === "needs_retake").map((item) => ({
      rank: 2, when: item.date, kind: "retake", title: item.cert + " needs a retake", detail: item.name + " · " + item.store, store: item.store, action: "cert", id: item.id,
    })))
    .concat(upcoming.map((item) => ({ rank: 3, when: item.due, kind: "upcoming", title: item.title, detail: item.store, store: item.store, action: item.kind === "audit" ? "audit" : "todo", templateId: item.templateId, id: item.id })))
    .concat(passedThisWeek.map((item) => ({
      rank: 4, when: item.date, kind: "done", title: item.name + " passed " + item.cert, detail: item.store + " · " + item.score + "%", store: item.store, action: "cert", id: item.id,
    })));
  feed.sort((a, b) => a.rank - b.rank || (a.when < b.when ? -1 : a.when > b.when ? 1 : a.title.localeCompare(b.title)));
  const labels = {};
  stores.forEach((store) => { labels[String(store.code || "").toUpperCase()] = store.label || store.code; });
  const scorecards = stores.map((store) => {
    const code = String(store.code || "").toUpperCase();
    const mine = recentCerts.filter((item) => item.store === code);
    const latest = mine[0];
    return {
      code,
      label: store.label || code,
      brand: storeBrand(code),
      pastDue: pastDue.filter((item) => String(item.store || "").toUpperCase().split(/[,|]/).map((part) => part.trim()).indexOf(code) !== -1).length,
      logOpen: logs.filter((item) => item.store === code && (item.status === "due" || item.status === "overdue")).length,
      lastScore: latest ? latest.score : null,
      lastCert: latest ? latest.cert : "",
    };
  });
  const certBars = [];
  const byCert = {};
  recentCerts.forEach((item) => {
    if (!byCert[item.cert]) byCert[item.cert] = { name: item.cert, passed: 0, total: 0 };
    byCert[item.cert].total += 1;
    if (item.status === "passed") byCert[item.cert].passed += 1;
  });
  Object.keys(byCert).sort().forEach((key) => certBars.push(byCert[key]));
  const weekLineFrom = (item, state) => ({
    title: item.title + " · " + item.store,
    state,
    id: item.id,
    store: item.store,
    kind: item.kind,
    templateId: item.templateId,
    scheduleId: item.scheduleId || "",
    assignedTo: item.assignedTo || "",
    due: item.due,
    dueState: item.dueState,
  });
  const personalOpen = open.filter((item) => assignedPersonally(item, user.email));
  const personalPastDue = personalOpen.filter((item) => item.dueState === "past").sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.title.localeCompare(b.title)));
  const personalDueToday = personalOpen.filter((item) => item.dueState === "today").sort(byDue);
  const personalUpcoming = personalOpen.filter((item) => item.dueState === "upcoming").sort(byDue);
  const weekLines = personalPastDue.slice(0, 2).map((item) => weekLineFrom(item, "overdue"))
    .concat(personalDueToday.concat(personalUpcoming).filter((item) => inWeek(item.due, week)).slice(0, 4).map((item) => (
      weekLineFrom(item, item.dueState)
    )));
  return {
    firstName: firstName(user),
    greeting: greetingForHour(input.hour == null ? chicagoHour() : input.hour),
    dateLabel: formatDayLabel(today),
    storeLine,
    today,
    counts: {
      dueToday: dueToday.length,
      pastDue: pastDue.length,
      doneThisWeek: passedThisWeek.length,
      certsThisWeek: certsThisWeek.length,
      logsDue: logsDue.length,
      logsOverdue: logsOverdue.length,
    },
    logs,
    paused,
    scheduledAudits,
    pastDue,
    dueToday,
    upcoming,
    recentCerts: recentCerts.slice(0, 8),
    activity: activity.slice(0, 6),
    upNext: dueToday.concat(upcoming).slice(0, 5),
    feed,
    stores,
    scorecards,
    certBars,
    weekLines: weekLines.slice(0, 4),
    labels,
    isAdmin: admin,
    canCerts: access.certs,
    canManageUsers: access.people,
    access,
  };
}

export function filterByStore(items, storeCode) {
  const code = String(storeCode || "").toUpperCase();
  if (!code || code === "ALL") return items || [];
  return (items || []).filter((item) => String(item.store || "").toUpperCase().split(/[,|]/).map((part) => part.trim()).indexOf(code) !== -1);
}
