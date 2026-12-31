// Screen addresses are hashes (#/reports). The site is static and is served
// from the root of https://app.b6management.com/ (not under /b6-audit/).
// A path like /reports would 404. The hash stays in the browser, so refresh,
// Back, Forward, and bookmarks work with the one index.html file.

import { calendarDayKey } from "./dates.js";
import { needsProfilePhoto } from "./profile.js";

export const DRAFT_KEY = "b6audit.draft";
export const NEXT_KEY = "b6audit.next";

const ADMIN_SCREENS = { users: true, builder: true, "builder-detail": true, pastdue: true, "cert-builder": true };

// Pages inside Bills. A bill and an approval link also carry a bill id.
const BILLS_VIEWS = ["approvals", "new", "books", "alerts", "workflows"];
const BILLS_RECORD_VIEWS = ["bill", "approve"];

// Pages inside Inventory / Order. The first page has no view in its address.
const INVENTORY_VIEWS = ["count", "review", "history", "record", "settings", "usage"];

// Tabs inside Drink Quiz. Take Quiz has no tab in its address.
const QUIZ_TABS = ["history", "team"];

export function canUseCerts(role) {
  const name = String(role || "").toLowerCase();
  return name === "admin" || name === "gm" || name === "manager" || name === "trainer";
}

export function isAdminScreen(name) {
  return !!ADMIN_SCREENS[name];
}

function queryFromHash(raw) {
  const query = {};
  const qIndex = raw.indexOf("?");
  const path = qIndex === -1 ? raw : raw.slice(0, qIndex);
  if (qIndex !== -1) {
    raw.slice(qIndex + 1).split("&").forEach((pair) => {
      if (!pair) return;
      const eq = pair.indexOf("=");
      const key = eq === -1 ? pair : pair.slice(0, eq);
      const value = eq === -1 ? "" : pair.slice(eq + 1);
      try { query[decodeURIComponent(key)] = decodeURIComponent(value.replace(/\+/g, " ")); }
      catch (err) { query[key] = value; }
    });
  }
  return { path, query };
}

export function routeFromHash(hash) {
  const raw = String(hash || "").replace(/^#/, "");
  const split = queryFromHash(raw);
  const path = split.path.replace(/^\//, "").replace(/\/+$/, "");
  const query = split.query;
  const parts = path.split("/").filter(Boolean).map((part) => {
    try { return decodeURIComponent(part); } catch (err) { return part; }
  });
  const head = (parts[0] || "home").toLowerCase();
  if (head === "home") return { name: "home" };
  if (head === "links") return { name: "links" };
  if (head === "social") return { name: "social" };
  if (head === "funzone") return { name: "funzone" };
  if (head === "handbook") return { name: "handbook" };
  if (head === "schedule") return { name: "schedule" };
  if (head === "store-ipad") return { name: "store-ipad" };
  if (head === "my-schedule") return { name: "store-ipad-schedule" };
  if (head === "login") return { name: "login" };
  if (head === "reset-password") return { name: "reset-password", query };
  if (head === "password") return { name: "password" };
  if (head === "photo") return { name: "photo" };
  if (head === "settings") {
    const page = String(parts[1] || "").toLowerCase();
    if (["view-as", "store-requests", "daily-recap", "store-ipads", "handbook"].includes(page)) {
      return { name: "settings", section: page };
    }
    const section = ["password", "view-as", "mobile"].includes(query.section) ? query.section : "";
    return { name: "settings", section: section };
  }
  if (head === "feedback") return { name: "feedback" };
  if (head === "news") return { name: "news" };
  if (head === "team-member-tuesday") return { name: "team-member-tuesday" };
  if (head === "snapshots") return { name: "snapshots", tab: query.tab === "submit" || query.tab === "results" ? query.tab : "" };
  if (head === "daily-recap") {
    return {
      name: "daily-recap",
      store: /^[A-Za-z]{2,4}$/.test(query.store || "") ? query.store.toUpperCase() : "",
      date: /^\d{4}-\d{2}-\d{2}$/.test(query.date || "") ? query.date : "",
    };
  }
  if (head === "audits") return { name: "templates", store: String(parts[1] || "").toUpperCase() };
  if (head === "audit" && parts[1]) {
    if ((parts[2] || "").toLowerCase() === "review") return { name: "todos", auditId: parts[1] };
    const section = Number(parts[3]);
    return {
      name: "audit",
      auditId: parts[1],
      section: Number.isFinite(section) && section >= 0 ? Math.floor(section) : 0,
    };
  }
  if (head === "my-todos" || head === "todos") {
    const tab = String(query.tab || "").toLowerCase();
    const scheduleId = String(query.schedule || "").trim();
    let resolvedTab = tab === "recurring" || tab === "other" ? tab : "";
    if (scheduleId && !resolvedTab) resolvedTab = "recurring";
    return {
      name: "mytodos",
      tab: resolvedTab,
      todoId: String(query.todo || "").trim(),
      scheduleId,
      status: String(query.status || "").trim(),
    };
  }
  if (head === "builder" && String(parts[1] || "").toLowerCase() === "certifications") {
    return {
      name: "cert-builder",
      certId: String(query.cert || ""),
      questionId: String(query.question || ""),
    };
  }
  if (head === "builder" && String(parts[1] || "").toLowerCase() === "checklists") {
    if (parts[2]) return { name: "builder-checklist", templateId: parts[2] };
    return { name: "builder-checklists" };
  }
  if (head === "builder" && parts[1]) return { name: "builder-detail", templateId: parts[1] };
  if (head === "builder") return { name: "builder" };
  if (head === "certifications") {
    if (!parts[1]) return { name: "certs", certScreen: "list" };
    if (parts[1] === "start") return { name: "certs", certScreen: "start" };
    if (parts[1] === "session" && parts[2]) {
      return {
        name: "certs",
        certScreen: String(parts[3] || "").toLowerCase() === "results" ? "results" : "run",
        sessionId: parts[2],
      };
    }
  }
  if (head === "users") return { name: "users" };
  if (head === "bills") {
    const view = String(parts[1] || "").toLowerCase();
    if (BILLS_RECORD_VIEWS.indexOf(view) !== -1 && parts[2]) return { name: "bills", billsView: view, billId: parts[2] };
    return { name: "bills", billsView: BILLS_VIEWS.indexOf(view) !== -1 ? view : "home", billId: "" };
  }
  if (head === "inventory") {
    const view = INVENTORY_VIEWS.indexOf(query.view) !== -1 ? query.view : "home";
    return {
      name: "inventory",
      store: /^[A-Za-z]{2,4}$/.test(query.store || "") ? query.store.toUpperCase() : "",
      inventoryView: view,
      sessionId: query.session || "",
    };
  }
  if (head === "ziggis-quiz" || head === "drink-quiz") {
    return { name: "ziggis-quiz", quizTab: QUIZ_TABS.indexOf(query.tab) !== -1 ? query.tab : "take" };
  }
  if (head === "reports" || head === "past-due" || head === "pastdue") {
    const store = /^[A-Za-z]{2,4}$/.test(query.store || "") ? String(query.store).toUpperCase() : "";
    return { name: "pastdue", store, query };
  }
  if (head === "schedules") return { name: "mytodos", tab: "recurring", legacySchedules: true };
  if (head === "report" || head === "issues") return { name: "home", legacyIssues: true };
  if (head === "logs") {
    const store = String(query.store || "").toUpperCase();
    const screen = String(parts[1] || "").toLowerCase();
    if (!screen) return { name: "logs", store };
    if (screen === "fill") {
      return {
        name: "logs-fill",
        templateId: String(query.template || ""),
        store,
        dayKey: calendarDayKey(query.day) || String(query.day || ""),
        slotKey: String(query.slot || ""),
      };
    }
    if (screen === "history") {
      return {
        name: "logs-history",
        store,
        templateId: String(query.template || ""),
        from: calendarDayKey(query.from) || String(query.from || ""),
        to: calendarDayKey(query.to) || String(query.to || ""),
      };
    }
    if (screen === "templates" && parts[2]) return { name: "logs-template", templateId: parts[2], store };
    if (screen === "templates") return { name: "logs-templates" };
    if (screen === "open") {
      return { name: "logs-open", templateId: String(query.template || ""), store };
    }
    return { name: "logs", store };
  }
  if (head === "start") {
    return {
      name: "start",
      templateId: String(query.template || ""),
      store: String(query.store || "").toUpperCase(),
    };
  }
  return { name: "home" };
}

function hashForLog(route) {
  const name = route && route.name;
  const params = [];
  const store = String(route.store || "").toUpperCase();
  const templateId = String(route.templateId || "").trim();
  if (name === "logs-template") {
    const base = "#/logs/templates/" + encodeURIComponent(templateId || "new");
    if (store && /^[A-Z0-9]+$/.test(store)) return base + "?store=" + encodeURIComponent(store);
    return base;
  }
  if (name === "logs-templates") return "#/logs/templates";
  if (store && /^[A-Z0-9]+$/.test(store)) params.push("store=" + encodeURIComponent(store));
  if (templateId) params.push("template=" + encodeURIComponent(templateId));
  if (name === "logs-fill") {
    if (route.dayKey) params.push("day=" + encodeURIComponent(calendarDayKey(route.dayKey) || route.dayKey));
    if (route.slotKey) params.push("slot=" + encodeURIComponent(route.slotKey));
    return "#/logs/fill" + (params.length ? "?" + params.join("&") : "");
  }
  if (name === "logs-history") {
    if (route.from) params.push("from=" + encodeURIComponent(calendarDayKey(route.from) || route.from));
    if (route.to) params.push("to=" + encodeURIComponent(calendarDayKey(route.to) || route.to));
    return "#/logs/history" + (params.length ? "?" + params.join("&") : "");
  }
  if (name === "logs-open") return "#/logs/open" + (params.length ? "?" + params.join("&") : "");
  return "#/logs" + (params.length ? "?" + params.join("&") : "");
}

export function hashForRoute(route) {
  const name = route && route.name;
  if (name === "login") return "#/login";
  if (name === "reset-password") return "#/reset-password";
  if (name === "links") return "#/links";
  if (name === "social") return "#/social";
  if (name === "funzone") return "#/funzone";
  if (name === "handbook") return "#/handbook";
  if (name === "schedule") return "#/schedule";
  if (name === "store-ipad") return "#/store-ipad";
  if (name === "store-ipad-schedule") return "#/my-schedule";
  if (name === "password") return "#/password";
  if (name === "photo") return "#/photo";
  if (name === "settings") {
    if (route.section === "password") return "#/settings?section=password";
    if (route.section === "mobile") return "#/settings?section=mobile";
    if (route.section === "view-as") return "#/settings/view-as";
    if (route.section === "store-requests") return "#/settings/store-requests";
    if (route.section === "daily-recap") return "#/settings/daily-recap";
    if (route.section === "store-ipads") return "#/settings/store-ipads";
    if (route.section === "handbook") return "#/settings/handbook";
    return "#/settings";
  }
  if (name === "feedback") return "#/feedback";
  if (name === "news") return "#/news";
  if (name === "team-member-tuesday") return "#/team-member-tuesday";
  if (name === "snapshots") return "#/snapshots" + (route.tab === "submit" || route.tab === "results" ? "?tab=" + route.tab : "");
  if (name === "daily-recap") {
    const params = [];
    if (route.store) params.push("store=" + encodeURIComponent(route.store));
    if (route.date) params.push("date=" + encodeURIComponent(route.date));
    return "#/daily-recap" + (params.length ? "?" + params.join("&") : "");
  }
  if (name === "templates") {
    const store = String(route.store || "").toUpperCase();
    return /^[A-Z0-9]+$/.test(store) ? "#/audits/" + store : "#/audits";
  }
  if (name === "audit") {
    return "#/audit/" + encodeURIComponent(route.auditId || "missing") + "/section/" + (Number(route.section) || 0);
  }
  if (name === "todos") {
    return "#/audit/" + encodeURIComponent(route.auditId || "missing") + "/review";
  }
  if (name === "mytodos") {
    const params = [];
    const scheduleId = String(route.scheduleId || "").trim();
    const todoId = String(route.todoId || "").trim();
    const tab = route.tab === "recurring" || route.tab === "other"
      ? route.tab
      : (scheduleId ? "recurring" : "");
    if (tab) params.push("tab=" + tab);
    if (todoId) params.push("todo=" + encodeURIComponent(todoId));
    if (route.status) params.push("status=" + encodeURIComponent(String(route.status).trim()));
    if (scheduleId && tab === "recurring") params.push("schedule=" + encodeURIComponent(scheduleId));
    const path = tab ? "#/todos" : "#/my-todos";
    return path + (params.length ? "?" + params.join("&") : "");
  }
  if (name === "builder-detail") return "#/builder/" + encodeURIComponent(route.templateId || "missing");
  if (name === "builder") return "#/builder";
  if (name === "builder-checklists") return "#/builder/checklists";
  if (name === "builder-checklist") {
    return "#/builder/checklists/" + encodeURIComponent(route.templateId || "new");
  }
  if (name === "cert-builder") {
    const params = [];
    if (route.certId) params.push("cert=" + encodeURIComponent(route.certId));
    if (route.questionId) params.push("question=" + encodeURIComponent(route.questionId));
    return "#/builder/certifications" + (params.length ? "?" + params.join("&") : "");
  }
  if (name === "certs") {
    if (route.certScreen === "start") return "#/certifications/start";
    if (route.sessionId && route.certScreen === "results") {
      return "#/certifications/session/" + encodeURIComponent(route.sessionId) + "/results";
    }
    if (route.sessionId) return "#/certifications/session/" + encodeURIComponent(route.sessionId);
    return "#/certifications";
  }
  if (name === "users") return "#/users";
  if (name === "bills") {
    if (BILLS_RECORD_VIEWS.indexOf(route.billsView) !== -1 && route.billId) {
      return "#/bills/" + route.billsView + "/" + encodeURIComponent(route.billId);
    }
    return BILLS_VIEWS.indexOf(route.billsView) !== -1 ? "#/bills/" + route.billsView : "#/bills";
  }
  if (name === "inventory") {
    const params = [];
    if (route.store) params.push("store=" + encodeURIComponent(route.store));
    if (INVENTORY_VIEWS.indexOf(route.inventoryView) !== -1) params.push("view=" + route.inventoryView);
    if (route.sessionId) params.push("session=" + encodeURIComponent(route.sessionId));
    return "#/inventory" + (params.length ? "?" + params.join("&") : "");
  }
  if (name === "ziggis-quiz") {
    return "#/ziggis-quiz" + (QUIZ_TABS.indexOf(route.quizTab) !== -1 ? "?tab=" + route.quizTab : "");
  }
  if (name === "pastdue") {
    const params = [];
    const query = route.query && typeof route.query === "object" ? route.query : null;
    if (query) {
      Object.keys(query).forEach((key) => {
        if (!key) return;
        const value = key === "store" ? String(query[key] || "").toUpperCase() : (query[key] == null ? "" : query[key]);
        params.push(encodeURIComponent(key) + "=" + encodeURIComponent(value));
      });
    } else if (route.store) {
      params.push("store=" + encodeURIComponent(String(route.store).toUpperCase()));
    }
    return "#/reports" + (params.length ? "?" + params.join("&") : "");
  }
  if (name === "logs" || name === "logs-fill" || name === "logs-history" || name === "logs-open" || name === "logs-templates" || name === "logs-template") {
    return hashForLog(route);
  }
  if (name === "start") {
    const params = [];
    const templateId = String(route.templateId || "").trim();
    if (templateId) params.push("template=" + encodeURIComponent(templateId));
    const store = String(route.store || "").toUpperCase();
    if (/^[A-Z0-9]+$/.test(store)) params.push("store=" + encodeURIComponent(store));
    return "#/start" + (params.length ? "?" + params.join("&") : "");
  }
  return "#/home";
}

export function hashQuerySuffix(hash) {
  const raw = String(hash || "");
  const qIndex = raw.indexOf("?");
  return qIndex === -1 ? "" : raw.slice(qIndex);
}

export function canonicalReportsHash(hash) {
  const raw = String(hash || "");
  if (!raw) return raw;
  if (routeFromHash(raw).name !== "pastdue") return raw;
  return "#/reports" + hashQuerySuffix(raw);
}

export function canonicalSchedulesHash(hash) {
  const raw = String(hash || "");
  if (!raw) return raw;
  const route = routeFromHash(raw);
  if (!route.legacySchedules) return raw;
  return hashForRoute({ name: "mytodos", tab: "recurring" });
}

export function canonicalIssuesHash(hash) {
  const raw = String(hash || "");
  if (!raw) return raw;
  const path = raw.replace(/^#/, "").split("?")[0].replace(/^\//, "").replace(/\/+$/, "");
  const head = String(path.split("/")[0] || "").toLowerCase();
  if (head === "issues" || head === "report") return "#/home";
  return raw;
}

// Signed-out people go to sign-in, except the reset-password link.
// Old #/links bookmarks are rewritten to Home before this runs.
export function forcedSessionRoute(user, route, viewing) {
  const name = (route && route.name) || "home";
  if (viewing) {
    if (name === "photo" || name === "password") return { name: "home", remember: false };
    return null;
  }
  if (!user) {
    if (name === "login" || name === "reset-password") return null;
    return { name: "login", remember: true };
  }
  if (name === "reset-password") return null;
  if (user.mustChangePassword) {
    if (name === "password") return null;
    return { name: "password", remember: name !== "login" };
  }
  if (needsProfilePhoto(user)) {
    if (name === "photo") return null;
    return { name: "photo", remember: name !== "login" && name !== "password" };
  }
  if (name === "photo") return { name: "home", remember: false };
  return null;
}

export function draftFromState(state, ownerEmail) {
  const media = {};
  Object.keys(state.media || {}).forEach((id) => {
    media[id] = (state.media[id] || []).map((file) => ({
      objectKey: file.objectKey || "",
      fileName: file.fileName || "",
      mimeType: file.mimeType || "",
    })).filter((file) => file.objectKey);
  });
  return {
    ownerEmail: String(ownerEmail || ""),
    audit: state.audit ? {
      auditId: state.audit.auditId,
      store: state.audit.store || "",
      storeLabel: state.audit.storeLabel || "",
      templateName: state.audit.templateName || "",
      questions: state.audit.questions || [],
    } : null,
    sectionIndex: Number(state.sectionIndex) || 0,
    answers: state.answers || {},
    media,
    lastResult: state.lastResult || null,
    todosLocked: !!state.todosLocked,
  };
}

export function saveDraft(storage, state, ownerEmail) {
  if (!storage || !state || !state.audit || !state.audit.auditId) return;
  storage.setItem(DRAFT_KEY, JSON.stringify(draftFromState(state, ownerEmail)));
}

export function loadDraft(storage) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !data.audit || !data.audit.auditId) return null;
    return data;
  } catch (err) {
    return null;
  }
}

export function clearDraft(storage) {
  if (!storage) return;
  try { storage.removeItem(DRAFT_KEY); } catch (err) {}
}

export function draftForUser(storage, email) {
  const draft = loadDraft(storage);
  if (!draft) return null;
  if (String(draft.ownerEmail || "").toLowerCase() !== String(email || "").toLowerCase()) return null;
  return draft;
}
