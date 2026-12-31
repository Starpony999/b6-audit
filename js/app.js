import { api, apiBatch, apiWithToken, batchResult, clearToken, getToken, scriptConfigured, sendKeepalive, setToken } from "./api.js";
import { createStoreIpadController } from "./store-ipad-controller.js";
import { canSeeMyShifts, canSeeStoreSchedule, mountMyShifts, renderMyShiftsPage, resetMyShiftsMemo } from "./my-shifts.js";
import { captureValuesById, focusedControl, restoreValuesById, sameJson } from "./refresh-guard.js";
import { dateInputValue, formatCalendarDay, formatChicagoWhen, formatTodoDueShort, effectiveTodoDueTime } from "./dates.js";
import {
  auditQuestionHtml,
  defaultDueDate,
  escapeHtml,
  groupQuestionsBySection,
  mergeSectionAnswers,
  stepSection,
} from "./audit-ui.js";
import { bindBuilderControls, loadBuilderHome, openBuilderTemplate, registerBuilder } from "./builder.js";
import { canUseCerts, clearCertViewCache, renderCertBuilder, renderCerts } from "./certs.js";
import { appendRecordDelete, savedAuditList } from "./record-delete.js";
import { renderUsers } from "./users.js";
import { STORE_CHOICES, STORE_LEVELS, canManagePeople, canOpenScreen, hasCapability, isAdmin, storeChoiceLabel } from "./roles.js";
import { AUTOSAVE_INTERVAL_MS, buildPausePayload, createAutosaveController, shouldSaveAudit } from "./autosave.js";
import {
  DEFAULT_PAST_DUE_FILTERS,
  DUE_MODES,
  TODO_STATUSES,
  applySavedViewFilters,
  cloneFilters,
  filterChips,
  filterPastDueItems,
  groupPastDueItems,
  loadPastDueFilters,
  normalizeTodoStatus,
  removeFilterChip,
  savePastDueFilters,
  savedViewMatches,
  serializeSavedViewFilters,
} from "./past-due-filters.js";
import {
  buildClosedUndoNotice,
  openCantDoPrompt,
  todoLeavesActiveList,
} from "./todo-status.js";
import {
  buildReportsExport,
  downloadReportsExcel,
  printReportsPdf,
  renderReportsPdfHtml,
  reportsSheetPayload,
} from "./past-due-export.js";
import { isAppNavClick, renderStoreSocials } from "./links.js";
import {
  bannerText,
  clearViewAs,
  noteViewAsBlocked,
  readViewAs,
  setViewAsBlockedHandler,
  shouldForceLoginSteps,
  writeViewAs,
} from "./view-as.js";
import { mediaPickerSpecs, uploadAuditFile } from "./media.js";
import { invalidateHome, renderHome } from "./home.js";
import { invalidateLogsView, renderBuilderChecklists, renderLogs } from "./logs.js";
import { parseHomeLayoutConfig, readHomeLayout, settleHomeStore, writeHomeLayoutConfig } from "./home-layout.js";
import { renderRecurringTodos } from "./schedules.js";
import { closeChecklistPoster, openChecklistPoster } from "./checklist-qr.js";
import { buildAuditReport, renderAuditReportHtml } from "./audit-report.js";
import { printAuditReport } from "./audit-report-print.js";
import { openChecklistLink } from "./start-audit.js";
import { startInstallOffer } from "./install.js";
import { brandEntryUrl, homeBrandForUser, rememberUserHomeBrand, redirectToBrandEntry } from "./home-brand.js";
import { loadGuestTips } from "./home-tips.js";
import {
  applyBrandTheme,
  saveThemeMemory,
  screenStore,
  themeForAccount,
  themeStoreCode,
} from "./theme.js";
import { markAdminNavCurrent } from "./admin-nav.js";
import { bindAccountMenu, closeAccountMenu, paintAccountMenu } from "./account-menu.js";
import {
  bindHeaderChrome,
  closeHeaderChrome,
  markPrimaryNavCurrent,
  paintDrawerMenu,
  syncPrimaryNavVisibility,
} from "./header-chrome.js";
import { renderFunZonePage, renderSocialPage } from "./funzone.js";
import { handbookStatusFrom, renderHandbookPage } from "./handbook.js";
import { canSeeFunZone, canSeeHandbook } from "./menu.js";
import {
  companyLabel,
  filterToStores,
  needsProfilePhoto,
  readCompany,
  visibleStores,
  writeCompany,
} from "./profile.js";
import {
  applyTodoStoreFilter,
  emptyTodoMessage,
  paintTodoStoreFilter,
  readTodoStoreFilter,
  todoMarksRow,
  writeTodoStoreFilter,
} from "./todo-store-filter.js";
import {
  canSeeOtherTodos,
  canSeeRecurringTodos,
  emptyTodoTabMessage,
  filterTodosByStatus,
  isMineTodo,
  isTodoDueDateLocked,
  paintTodoStatusFilter,
  paintTodoTabs,
  resolveTodoStatusFilter,
  resolveTodoTab,
  formatTodoCreatedLine,
  showAssignedByYou,
  todoDueDateCanEdit,
  todoDueDateLockedHtml,
  todoDueDateText,
  applyTodoDueDate,
  canSaveTodoDueDate,
  createTodoDueDateConfirmController,
  todoDueDateChangeDecision,
  todoStillOpenOnList,
  todoTabCounts,
  todosForTab,
  recurringBadgeCount,
  todosListStillLoading,
  myTodosResumeAfterEdit,
  createTodoStatusControl,
  MISSING_SCHEDULE_MESSAGE,
  MISSING_TODO_MESSAGE,
  missingFocusNotice,
  planTodoDeepLink,
  revealScheduleCard,
  revealTodoCard,
} from "./todos.js";
import {
  canPostTodoUpdate,
  renderReportTodoUpdates,
  renderTodoUpdates,
  shouldShowTodoUpdates,
} from "./todo-updates.js";
import {
  applyPastDueItemStatus,
  dropPastDueItem,
  pastDueItemMatchesFilters,
  pastDueResultSummary,
} from "./pastdue.js";
import {
  bindTodoCreatePeoplePicker,
  bindTodoCreateRepeat,
  bindTodoCreateStorePicker,
  canCreateStandaloneTodo,
  closeTodoCreatePeoplePicker,
  closeTodoCreateStorePicker,
  formatTodoAssignees,
  isTodoCreatePeoplePickerOpen,
  isTodoCreateStorePickerOpen,
  paintMyTodosHeader,
  paintReportsHeader,
  paintTodoCreateForm,
  readTodoCreateForm,
  resetTodoCreateForm,
  restoreTodoCreateDraft,
  captureTodoCreateDraft,
  schedulePayloadFromTodoCreate,
  mountTodoAssigneePicker,
  storesForTodoCreate,
} from "./todo-create.js";
import { detectPhotoEnvironment, mountRequiredPhoto } from "./profile-photo.js";
import { bindPhotoModal, paintSettingsChrome, renderSettings, settingsPeopleRefreshNeeded } from "./settings.js";
import { renderFeedback } from "./feedback.js";
import { renderTeamMemberTuesday, showTeamMemberTuesdayMenu } from "./team-member-tuesday.js";
import { renderBillsPage, resetBillsPage } from "./bills-page.js";
import { renderInventoryPage, resetInventoryPage, pauseInventoryPageRefresh } from "./inventory-page.js";
import { renderZiggisQuizPage, resetZiggisQuizPage } from "./ziggis-quiz-page.js";
import { renderDailyRecapPage, resetDailyRecapPage, refreshRecapIndicator } from "./daily-recap.js";
import { confirmRecapLeave, maybeAutoOpenRecap, recapLeaveGuardActive, resetRecapAutoOpen } from "./daily-recap-auto-open.js";
import { maybeShowTodoPopup, resetTodoPopup, todoPopupRoute } from "./todo-popup.js";
import {
  applyTodoAlerts,
  clearTodoAlerts,
  refreshTodoAlerts,
  renderTodoPushCard,
  syncExistingPushSubscription,
} from "./todo-alerts.js";
import { renderSnapshotsPage, resetSnapshotsPage } from "./store-snapshots.js";
import { renderStoreSchedulePage } from "./store-schedule.js";
import { canSeeNewsLink, renderNewsPage, renderNewsSettingsCard } from "./news.js";
import { createCompletedRequestStore } from "./completed-requests.js";
import {
  clearScreenCaches,
  readMeCache,
  applyTodoListPatches,
  dropCachedTodo,
  mergeTodoListPatch,
  patchCachedTodo,
  readScreenCache,
  reconcileTodoListPatches,
  scopedTodosMemoryPaint,
  screenScope,
  skeletonHtml,
  upsertCachedTodo,
  writeMeCache,
  writeScreenCache,
} from "./screen-cache.js";
import {
  NEXT_KEY,
  canonicalIssuesHash,
  canonicalReportsHash,
  canonicalSchedulesHash,
  clearDraft,
  draftForUser,
  forcedSessionRoute,
  hashForRoute,
  routeFromHash,
  saveDraft,
} from "./routes.js";
import {
  resetLoginSubmit,
  restoreLoginSubmitForLoginScreen,
  submitLogin,
} from "./login-submit.js";
import { bindForgotPassword, isResetRoute, resetParamsFromHash } from "./forgot-password.js";

const VIEWS = ["store-ipad", "store-ipad-schedule", "login", "password", "photo", "settings", "feedback", "home", "social", "funzone", "handbook", "templates", "users", "audit", "todos", "mytodos", "pastdue", "start", "builder", "builder-detail", "builder-checklists", "certs", "cert-builder", "logs", "bills", "inventory", "ziggis-quiz", "daily-recap", "snapshots", "schedule", "team-member-tuesday", "news"];

let photoModal = { open() {}, close() {}, isOpen() { return false; } };
let photoGate = null;

let forgotPassword = { show() {}, hide() {} };
const state = {
  user: null,
  stores: [],
  sections: [],
  sectionIndex: 0,
  answers: {},
  media: {},
  audit: null,
  submitting: false,
  todosLocked: false,
  lastResult: null,
  builderTemplateId: null,
  builderQuestionIds: [],
  saveAllBusy: false,
  ready: false,
  pendingHashRoute: false,
  focusedStore: "",
  storeFocusSet: false,
  viewingAs: null,
  actorAdmin: false,
};

registerBuilder({
  state,
  showView,
  setStatus,
});

function setStatus(id, message, isError) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = message || "";
  el.className = isError ? "error" : "muted";
}

function accountStores() {
  return state.stores || [];
}

function currentCompany() {
  if (!state.user) return "all";
  return readCompany(localStorage, state.user.email, accountStores());
}

function viewingStores() {
  if (!state.user) return [];
  if (currentCompany() === "all") return accountStores();
  return visibleStores(localStorage, state.user.email, accountStores());
}

function storeCodeOf(store) {
  if (store && store.code != null) return String(store.code || "").trim().toUpperCase();
  return String(store || "").trim().toUpperCase();
}

function reportsRouteStore() {
  const route = routeFromHash(location.hash || "");
  return route && route.name === "pastdue" ? String(route.store || "").toUpperCase() : "";
}

function reportsVisibleStores() {
  const code = reportsRouteStore();
  if (!code) return viewingStores();
  const allowed = accountStores().filter((store) => storeCodeOf(store) === code);
  return allowed.length ? allowed : viewingStores();
}

function reportsSourceItems(report) {
  const code = reportsRouteStore();
  if (code) return filterToStores(pastDueItems(report), reportsVisibleStores());
  const company = currentCompany();
  return company === "all" ? pastDueItems(report) : filterToStores(pastDueItems(report), viewingStores());
}

function pastDueFiltersPanelVisible() {
  const host = document.getElementById("pastDueFilters");
  return !!(host && host.querySelector && host.querySelector(".saved-views"));
}

function auditStoreCode(route) {
  const id = route && route.auditId || "";
  if (!id) return "";
  if (state.audit && state.audit.auditId === id) return state.audit.store || "";
  const draft = draftForUser(localStorage, state.user && state.user.email);
  if (draft && draft.audit && draft.audit.auditId === id) return draft.audit.store || "";
  return "";
}

function storeForTheme(route) {
  if (!state.user) return "";
  const name = route && route.name || "";
  const homeStore = name === "home"
    ? settleHomeStore(localStorage, state.user.email, viewingStores())
    : "";
  const code = screenStore({
    name,
    routeStore: route && route.store,
    auditStore: name === "audit" || name === "todos" ? auditStoreCode(route) : "",
    homeStore,
    homeLayout: name === "home" ? readHomeLayout(localStorage, state.user, viewingStores()) : "",
    focusSet: state.storeFocusSet,
    focus: state.focusedStore,
  });
  return themeStoreCode(code, {
    routeName: name,
    visible: viewingStores(),
    account: accountStores(),
  });
}

function syncTheme(route) {
  const current = route || routeFromHash(location.hash || "#/home");
  if (!state.user) {
    applyBrandTheme("b6");
    return;
  }
  const company = currentCompany();
  const store = storeForTheme(current);
  const themeId = themeForAccount(state.user, viewingStores(), {
    company,
    store,
    routeName: current.name,
  });
  applyBrandTheme(themeId);
  const memory = {
    company,
    layout: readHomeLayout(localStorage, state.user, viewingStores()),
  };
  // A Ziggi's equipment report must not repaint the next Pizza Ranch page.
  if (current.name !== "report") memory.theme = themeId;
  if (current.name === "home") memory.homeStore = store;
  saveThemeMemory(localStorage, memory);
}

function refreshTheme() {
  syncTheme(routeFromHash(location.hash || "#/home"));
}

function resetThemeMemory() {
  saveThemeMemory(localStorage, { company: "all", homeStore: "", layout: "", theme: "b6" });
  applyBrandTheme("b6");
}

function showView(name, extra) {
  extra = extra || {};
  if (name === "settings") {
    go({ name: "settings", section: extra.section || "" });
    return;
  }
  if (name === "builder-detail" && extra.templateId) state.builderTemplateId = extra.templateId;
  const route = {
    name,
    store: name === "templates" ? (extra.store != null ? extra.store : storeValue()) : "",
    auditId: name === "todos"
      ? ((state.lastResult && state.lastResult.auditId) || (state.audit && state.audit.auditId) || "")
      : (state.audit && state.audit.auditId) || "",
    section: state.sectionIndex || 0,
    templateId: extra.templateId || state.builderTemplateId || "",
  };
  go(route);
}

function storeValue() {
  const select = document.getElementById("auditStore");
  return select ? select.value.trim() : "";
}

function rememberDraft() {
  if (state.audit && state.user) saveDraft(localStorage, state, state.user.email);
  autosave.touch();
}

function auditViewIsActive() {
  const view = document.getElementById("view-audit");
  return !!(view && view.classList.contains("active"));
}

function pauseSnapshot() {
  if (!shouldSaveAudit(state, auditViewIsActive())) return null;
  return buildPausePayload(state.audit, state.answers, state.media, state.sectionIndex);
}

function captureAuditDom() {
  const view = document.getElementById("view-audit");
  if (!view || !view.classList.contains("active") || !state.audit) return;
  captureSection();
  if (state.audit && state.user) saveDraft(localStorage, state, state.user.email);
}

const autosave = createAutosaveController({
  intervalMs: AUTOSAVE_INTERVAL_MS,
  capture: captureAuditDom,
  snapshot: pauseSnapshot,
  post: (payload) => api("pauseAudit", payload),
  keepalive: (payload) => sendKeepalive("pauseAudit", payload),
  onStatus: (text) => {
    const el = document.getElementById("autosaveStatus");
    if (el) el.textContent = text || "";
  },
  onSaved: () => {
    refreshContinueList();
  },
});

function closeSiteNav() {
  closeHeaderChrome();
}

function rememberDestination(route) {
  try { sessionStorage.setItem(NEXT_KEY, hashForRoute(route)); } catch (err) {}
}

function readDestination() {
  let next = "";
  try { next = sessionStorage.getItem(NEXT_KEY) || ""; } catch (err) { next = ""; }
  return next;
}

function clearDestination() {
  try { sessionStorage.removeItem(NEXT_KEY); } catch (err) {}
}

function holdDestination(next) {
  if (next && next !== "#/login" && next !== "#/password" && next !== "#/photo") {
    try { sessionStorage.setItem(NEXT_KEY, next); } catch (err) {}
    return true;
  }
  return false;
}

function go(route, opts) {
  let next = route;
  const forced = storeIpad && storeIpad.isDevice() ? null : forcedSessionRoute(state.user, route, state.viewingAs);
  if (forced) {
    if (forced.remember) rememberDestination(route);
    next = { name: forced.name };
  }
  const hash = hashForRoute(next);
  const current = location.hash || "#/home";
  if (current === hash) {
    applyRoute(routeFromHash(hash));
    return;
  }
  if (opts && opts.replace) {
    history.replaceState(null, "", hash);
    applyRoute(routeFromHash(hash));
    return;
  }
  location.hash = hash;
}

function viewIdFor(name) {
  if (name === "reset-password") return "login";
  if (String(name || "").indexOf("logs") === 0) return "logs";
  if (name === "builder-checklist") return "builder-checklists";
  return name;
}

function builderFamily(viewName) {
  return viewName === "builder" || viewName === "builder-detail" || viewName === "cert-builder" || viewName === "builder-checklists";
}

function showShell(name) {
  const viewName = viewIdFor(name);
  VIEWS.forEach((view) => {
    const el = document.getElementById("view-" + view);
    if (el) el.classList.toggle("active", view === viewName);
  });
  document.documentElement.classList.remove("is-guest");
}

function activate(name, route) {
  closeAccountMenu();
  const viewName = viewIdFor(name);
  if (viewName !== "inventory") pauseInventoryPageRefresh();
  VIEWS.forEach((view) => {
    const el = document.getElementById("view-" + view);
    if (el) el.classList.toggle("active", view === viewName);
  });
  markPrimaryNavCurrent(viewName);
  paintHome();
  markAdminNavCurrent(viewName);
  document.documentElement.classList.toggle("is-guest", viewName === "login");
  paintSiteFooter();
  if (viewName === "login") {
    restoreLoginSubmitForLoginScreen(document, !!state.user);
    loadGuestTips(document, { api });
  }
  if (name === "reset-password") forgotPassword.show(resetParamsFromHash(location.hash));
  else if (viewName === "login") forgotPassword.hide();
  todoPopupRoute(todoPopupContext(state.user));
  const keepTodoPlace = viewName === "mytodos" && route && (route.todoId || route.scheduleId);
  if (!keepTodoPlace) window.scrollTo(0, 0);
}

function rewriteLegacyReportsHash() {
  const current = String(location.hash || "");
  if (!current) return;
  const canonical = canonicalReportsHash(current);
  if (!canonical || current === canonical) return;
  history.replaceState(null, "", canonical);
}

function rewriteLegacySchedulesHash() {
  const current = String(location.hash || "");
  if (!current) return;
  const canonical = canonicalSchedulesHash(current);
  if (!canonical || current === canonical) return;
  history.replaceState(null, "", canonical);
}

function rewriteLegacyHashes() {
  rewriteLegacyReportsHash();
  rewriteLegacySchedulesHash();
  rewriteLegacyIssuesHash();
  rewriteLegacyLinksHash();
}

function rewriteLegacyLinksHash() {
  const current = String(location.hash || "");
  if (current === "#/links" || current === "#links") {
    history.replaceState(null, "", "#/home");
  }
}

function rewriteLegacyIssuesHash() {
  const current = String(location.hash || "");
  if (!current) return;
  const canonical = canonicalIssuesHash(current);
  if (!canonical || current === canonical) return;
  history.replaceState(null, "", canonical);
}

// Daily Recap auto-open: the hash of the screen on display, so leaving an
// unfinished auto-opened recap can be held back until the person answers.
let shownHash = "";
let recapLeaveAsking = false;
let recapLeaveAllowed = "";

function holdRecapLeave(nextHash) {
  if (recapLeaveAsking) return true;
  if (recapLeaveAllowed && recapLeaveAllowed === nextHash) {
    recapLeaveAllowed = "";
    return false;
  }
  const from = shownHash;
  if (!from || !state.user) return false;
  const fromName = routeFromHash(from).name;
  const toName = routeFromHash(nextHash).name;
  if (fromName !== "daily-recap" || toName === "daily-recap") return false;
  if (!recapLeaveGuardActive() || state.viewingAs) return false;
  recapLeaveAsking = true;
  history.replaceState(null, "", from);
  confirmRecapLeave(from, nextHash, { doc: document, viewingAs: state.viewingAs }).then((ok) => {
    recapLeaveAsking = false;
    if (!ok) return;
    recapLeaveAllowed = nextHash;
    history.replaceState(null, "", nextHash);
    applyRoute(routeFromHash(nextHash));
  });
  return true;
}

function brandRedirectPending() {
  try {
    const brand = homeBrandForUser(state.user, state.stores || []);
    return !!brandEntryUrl(brand, window.location, window, { viewingAs: !!state.viewingAs });
  } catch (err) {
    return false;
  }
}

// Runs after a sign-in or app open lands on Home.
function scheduleRecapAutoOpen() {
  if (state.user && state.viewingAs) maybeShowTodoPopup(todoPopupContext(state.user), false);
  if (!state.user || state.viewingAs || brandRedirectPending()) return;
  const user = state.user;
  setTimeout(() => {
    if (state.user !== user) return;
    const recap = maybeAutoOpenRecap({
      user: state.user,
      viewingAs: state.viewingAs,
      api,
      go,
      doc: document,
      getHash: () => location.hash || "",
    });
    maybeShowTodoPopup(todoPopupContext(user), recap);
  }, 0);
}

function todoPopupContext(user) {
  return {
    user,
    isViewingAs: () => !!state.viewingAs,
    isCurrent: () => state.user === user,
    api,
    go,
    doc: document,
    getHash: () => {
      const home = document.getElementById("view-home");
      if (home && !home.classList.contains("active")) return location.hash && location.hash !== "#/home" ? location.hash : "#/away";
      return location.hash || "";
    },
  };
}

function applyRoute(route) {
  closeChecklistPoster();
  rewriteLegacyReportsHash();
  rewriteLegacySchedulesHash();
  rewriteLegacyIssuesHash();
  rewriteLegacyLinksHash();
  if (storeIpad && storeIpad.isDevice()) {
    const wanted = routeFromHash(location.hash || "#/home");
    if (storeIpad.guardRoute(wanted)) return;
  }
  if (holdRecapLeave(location.hash || "#/home")) return;
  route = routeFromHash(location.hash || "#/home");
  state.focusedStore = "";
  state.storeFocusSet = false;
  const forced = storeIpad && storeIpad.isDevice() ? null : forcedSessionRoute(state.user, route, state.viewingAs);
  if (forced) {
    if (forced.remember) rememberDestination(route);
    const hash = hashForRoute({ name: forced.name });
    if ((location.hash || "") !== hash) history.replaceState(null, "", hash);
    applyRoute(routeFromHash(hash));
    return;
  }
  if (state.user && route.name === "funzone" && !canSeeFunZone(state.user, viewingStores())) {
    if ((location.hash || "") !== "#/home") history.replaceState(null, "", "#/home");
    activate("home");
    showHome();
    return;
  }
  if (state.user && route.name === "handbook" && !canSeeHandbook(state.user, viewingStores(), state.user.handbook)) {
    if ((location.hash || "") !== "#/home") history.replaceState(null, "", "#/home");
    activate("home");
    showHome();
    return;
  }
  if (state.user && route.name === "schedule" && !canSeeMyShifts(state.user, viewingStores())) {
    if ((location.hash || "") !== "#/home") history.replaceState(null, "", "#/home");
    activate("home");
    showHome();
    return;
  }
  const kioskChecklist = storeIpad && storeIpad.isPerson() && ["logs", "logs-fill", "logs-open"].indexOf(route.name) !== -1;
  if (state.user && !kioskChecklist && !canOpenScreen(state.user, route.name)) {
    if ((location.hash || "") !== "#/home") history.replaceState(null, "", "#/home");
    activate("home");
    showHome();
    return;
  }
  const onAudit = document.getElementById("view-audit").classList.contains("active");
  if (onAudit && state.audit && route.auditId === state.audit.auditId && (route.name === "audit" || route.name === "todos")) {
    captureSection();
    rememberDraft();
  } else if (onAudit && state.audit && route.name !== "audit" && route.name !== "todos") {
    captureSection();
    rememberDraft();
    autosave.flush();
  }
  activate(route.name, route);
  shownHash = location.hash || "#/home";
  if (storeIpad && storeIpad.isDevice()) storeIpad.onRoute(route);
  if (route.name === "home") showHome();
  if (route.name === "photo") renderPhotoGate();
  if (route.name === "settings") renderSettingsPage(route);
  if (route.name === "feedback") renderFeedbackPage();
  if (route.name === "team-member-tuesday") renderTeamMemberTuesdayPage();
  if (route.name === "social") {
    renderSocialPage(document.getElementById("socialRoot"), {
      user: state.user,
      stores: viewingStores(),
      renderSocials: renderStoreSocials,
    });
  }
  if (route.name === "funzone") {
    renderFunZonePage(document.getElementById("funzoneRoot"), {
      user: state.user,
      stores: viewingStores(),
    });
  }
  if (route.name === "handbook") {
    renderHandbookPage(document.getElementById("handbookRoot"), {
      user: state.user,
      stores: viewingStores(),
      api,
    });
  }
  if (route.name === "templates") {
    fillStores();
    const select = document.getElementById("auditStore");
    if (route.store && Array.from(select.options).some((option) => option.value === route.store)) {
      select.value = route.store;
    }
    loadTemplates();
  }
  if (route.name === "audit") restoreAudit(route);
  if (route.name === "todos") restoreReview(route);
  if (route.name === "users") loadUsers();
  if (route.name === "mytodos") loadMyTodos(route);
  if (route.name === "pastdue") loadPastDue();
  if (String(route.name || "").indexOf("logs") === 0) {
    renderLogs(route, state.user, { stores: viewingStores(), storage: localStorage, viewingAs: !!state.viewingAs });
  }
  if (route.name === "start") openChecklistLink(route, {
    api,
    stores: state.stores || [],
    storage: sessionStorage,
    start: openStartedAudit,
    openAudit: (auditId) => go({ name: "audit", auditId, section: 0 }, { replace: true }),
  });
  if (route.name === "builder") loadBuilderHome();
  if (route.name === "builder-detail") openBuilderTemplate(route.templateId);
  if (route.name === "builder-checklists" || route.name === "builder-checklist") {
    renderBuilderChecklists(route, state.user, { stores: viewingStores(), storage: localStorage });
  }
  if (route.name === "certs") renderCerts(route, state.user);
  if (route.name === "bills") renderBillsPage(document.getElementById("billsRoot"), route, { viewingAs: state.viewingAs });
  if (route.name === "inventory") {
    renderInventoryPage(document.getElementById("inventoryRoot"), route, { user: state.user, viewingAs: state.viewingAs, go });
  }
  if (route.name === "daily-recap") {
    renderDailyRecapPage(document.getElementById("dailyRecapRoot"), route, {
      user: state.user,
      viewingAs: state.viewingAs,
      go,
      api,
      onAuthError: (err) => {
        if (err && (err.code === "unauthorized" || err.code === "session-expired")) showView("login");
      },
    });
  }
  if (route.name === "news") {
    renderNewsPage(document.getElementById("newsRoot"), {
      user: state.user,
      viewingAs: state.viewingAs,
      onAuthError: (err) => {
        if (err && (err.code === "unauthorized" || err.code === "session-expired")) showView("login");
      },
    });
  }
  if (route.name === "schedule") {
    const root = document.getElementById("scheduleRoot");
    if (canSeeStoreSchedule(state.user, viewingStores())) {
      renderStoreSchedulePage(root, route, {
        api,
        onAuthError: (err) => {
          if (err && (err.code === "unauthorized" || err.code === "session-expired")) showView("login");
        },
      });
    } else {
      renderMyShiftsPage(root, { user: state.user, stores: viewingStores(), viewingAs: state.viewingAs, api });
    }
  }
  if (route.name === "snapshots") {
    renderSnapshotsPage(document.getElementById("snapshotsRoot"), route, {
      user: state.user,
      viewingAs: state.viewingAs,
      go,
      api,
      onAuthError: (err) => {
        if (err && (err.code === "unauthorized" || err.code === "session-expired")) showView("login");
      },
    });
  }
  if (route.name === "ziggis-quiz") {
    renderZiggisQuizPage(document.getElementById("ziggisQuizRoot"), route, { user: state.user, viewingAs: state.viewingAs, go });
  }
  if (route.name === "cert-builder") {
    if (!hasCapability(state.user, "certs.edit")) {
      const root = document.getElementById("certBuilderBox");
      if (root) root.innerHTML = "<h1>Manage certifications</h1><p class=\"muted\">Only an admin can edit certification templates.</p>";
      return;
    }
    renderCertBuilder(route, state.user);
  }
}

function adoptDraft(draft) {
  state.audit = draft.audit;
  state.answers = draft.answers || {};
  state.media = {};
  Object.keys(draft.media || {}).forEach((id) => {
    state.media[id] = (draft.media[id] || []).map((file) => ({
      objectKey: file.objectKey,
      fileName: file.fileName,
      mimeType: file.mimeType,
      previewUrl: "",
    }));
  });
  state.sections = groupQuestionsBySection((draft.audit && draft.audit.questions) || []);
  state.lastResult = draft.lastResult || null;
  state.todosLocked = !!draft.todosLocked;
  state.submitting = false;
}

function clampSection(index) {
  const max = state.sections.length;
  if (!max) return 0;
  const n = Number(index) || 0;
  return Math.min(Math.max(0, n), max - 1);
}

function applyResumePayload(data) {
  state.audit = {
    auditId: data.auditId,
    store: data.store,
    storeLabel: data.storeLabel || "",
    templateName: data.templateName || "",
    questions: data.questions || [],
  };
  state.answers = {};
  state.media = {};
  state.sections = groupQuestionsBySection(state.audit.questions);
  (state.audit.questions || []).forEach((q) => {
    state.answers[q.questionId] = { answer: "", note: "" };
  });
  (data.answers || []).forEach((item) => {
    state.answers[item.questionId] = { answer: item.answer || "", note: item.note || "" };
    const keys = Array.isArray(item.mediaUrls)
      ? item.mediaUrls
      : String(item.mediaUrls || "").split("|").filter(Boolean);
    if (keys.length) {
      state.media[item.questionId] = keys.map((objectKey) => ({
        objectKey,
        fileName: String(objectKey).split("/").pop() || "file",
        mimeType: "",
        previewUrl: "",
      }));
    }
  });
  state.lastResult = null;
  state.todosLocked = false;
  state.submitting = false;
  state.sectionIndex = clampSection(data.sectionIndex);
}

async function restoreAudit(route) {
  const box = document.getElementById("auditBox");
  if (state.audit && state.audit.auditId === route.auditId) {
    state.sectionIndex = clampSection(route.section);
    renderAuditSection();
    refreshTheme();
    return;
  }
  const draft = draftForUser(localStorage, state.user && state.user.email);
  if (draft && draft.audit.auditId === route.auditId) {
    adoptDraft(draft);
    state.sectionIndex = clampSection(route.section);
    renderAuditSection();
    autosave.flush();
    refreshTheme();
    return;
  }
  box.textContent = "Loading paused audit…";
  try {
    const data = await api("resumePausedAudit", { auditId: route.auditId });
    applyResumePayload(data);
    state.sectionIndex = clampSection(route.section != null ? route.section : data.sectionIndex);
    autosave.resume();
    rememberDraft();
    autosave.acknowledge();
    renderAuditSection();
    refreshTheme();
  } catch (err) {
    state.audit = null;
    const denied = err.code === "forbidden";
    box.innerHTML = '<p><a class="button" href="#/audits">← Audits</a></p>' +
      "<h2>Doing audit</h2>" +
      '<p class="muted">' + escapeHtml(denied
        ? err.message
        : "This audit is not saved for you. Start it again from Audits, or ask the person who paused it.") + "</p>";
  }
}

function formatPausedWhen(iso) {
  return formatChicagoWhen(iso);
}

function renderPausedList(container, items, emptyText) {
  container.innerHTML = "";
  if (!items.length) {
    if (emptyText) {
      const note = document.createElement("p");
      note.className = "muted";
      note.textContent = emptyText;
      container.appendChild(note);
    }
    return;
  }
  const heading = document.createElement("h2");
  heading.textContent = "Continue audit";
  container.appendChild(heading);
  items.forEach((item) => {
    const card = document.createElement("div");
    card.className = "card";
    const who = isAdmin(state.user)
      ? (item.auditorName || item.auditorEmail || "Someone")
      : "";
    card.innerHTML =
      "<strong>" + escapeHtml(item.templateName || "Checklist") + "</strong>" +
      '<p class="muted">' + escapeHtml(item.store || "") +
      (item.storeLabel ? " — " + escapeHtml(item.storeLabel) : "") +
      (who ? " · Started by " + escapeHtml(who) : "") +
      (item.updatedAt ? " · Saved " + escapeHtml(formatPausedWhen(item.updatedAt)) : "") +
      "</p>";
    const row = document.createElement("div");
    row.className = "nav-row";
    const resume = document.createElement("button");
    resume.type = "button";
    resume.textContent = "Continue";
    resume.addEventListener("click", () => resumePaused(item.auditId));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "secondary";
    remove.textContent = "Delete";
    remove.addEventListener("click", () => deletePaused(item.auditId, container));
    row.append(resume, remove);
    card.appendChild(row);
    container.appendChild(card);
  });
}

async function loadPausedHome() {
  const box = document.getElementById("continueAudits");
  if (!box) return;
  box.innerHTML = "";
  try {
    const data = await api("listPausedAudits", {});
    renderPausedList(box, data.paused || [], "");
  } catch (err) {
    box.textContent = err.message;
  }
}

async function resumePaused(auditId) {
  try {
    const data = await api("resumePausedAudit", { auditId });
    applyResumePayload(data);
    autosave.resume();
    rememberDraft();
    autosave.acknowledge();
    go({ name: "audit", auditId: data.auditId, section: state.sectionIndex });
  } catch (err) {
    window.alert(err.message);
  }
}

async function deletePaused(auditId, container) {
  const label = state.audit && state.audit.auditId === auditId ? "this audit" : "this paused audit";
  if (!window.confirm("Delete " + label + "? Saved answers that were only in the pause will be removed.")) return;
  const deletingCurrent = !!(state.audit && state.audit.auditId === auditId);
  if (deletingCurrent) autosave.suspend();
  try {
    await autosave.whenIdle();
    await api("deletePausedAudit", { auditId });
    if (state.audit && state.audit.auditId === auditId) {
      clearDraft(localStorage);
      state.audit = null;
      state.answers = {};
      state.media = {};
      state.lastResult = null;
    } else {
      const draft = draftForUser(localStorage, state.user && state.user.email);
      if (draft && draft.audit.auditId === auditId) clearDraft(localStorage);
    }
    if (container && container.id === "continueAudits") await loadPausedHome();
    else await loadTemplates();
  } catch (err) {
    if (deletingCurrent) autosave.resume();
    window.alert(err.message);
  }
}

function restoreReview(route) {
  if (state.lastResult && state.lastResult.auditId === route.auditId) {
    autosave.suspend();
    showTodoReview(state.lastResult);
    refreshTheme();
    return;
  }
  const draft = draftForUser(localStorage, state.user && state.user.email);
  if (draft && draft.audit.auditId === route.auditId && draft.lastResult) {
    adoptDraft(draft);
    autosave.suspend();
    showTodoReview(draft.lastResult);
    refreshTheme();
    return;
  }
  if (draft && draft.audit.auditId === route.auditId) {
    adoptDraft(draft);
    autosave.resume();
    go({ name: "audit", auditId: route.auditId, section: draft.sectionIndex || 0 }, { replace: true });
    return;
  }
  document.getElementById("todosBox").innerHTML =
    '<p><a class="button" href="#/audits">← Audits</a></p>' +
    "<h2>Review to-dos</h2>" +
    '<p class="muted">This review is not on this phone anymore. If to-dos were already created, they are under My to-dos.</p>';
}

function showHome() {
  const root = document.getElementById("homeRoot");
  if (!root || !state.user) return;
  const admin = isAdmin(state.user);
  const company = currentCompany();
  renderHome(root, {
    api,
    storage: localStorage,
    user: state.user,
    stores: viewingStores(),
    narrow: company !== "all",
    scopeLabel: company === "all" ? "" : companyLabel(company),
    isAdmin: admin,
    canManageUsers: canManagePeople(state.user),
    canCerts: canUseCerts(state.user),
    canAudits: hasCapability(state.user, "audits"),
    canTodos: hasCapability(state.user, "todos"),
    canLogs: hasCapability(state.user, "logs"),
    canPastDue: hasCapability(state.user, "pastdue"),
    canBuilder: hasCapability(state.user, "builder"),
    canSales: hasCapability(state.user, "sales"),
    resume: resumePaused,
    startAudit: startScheduledAudit,
    onStore: () => refreshTheme(),
    onLayout: () => refreshTheme(),
    homeLayoutConfig: state.user && state.user.homeLayoutConfig,
    viewingAs: state.viewingAs,
  });
}

let settingsRenderGen = 0;

function currentSettingsRoute() {
  const current = routeFromHash(location.hash || "");
  return current.name === "settings" ? current : null;
}

function paintSettingsPage(route, people, peopleError, peopleLoading) {
  const root = document.getElementById("settingsRoot");
  const current = currentSettingsRoute();
  if (!root || !current) return;
  // A delayed refresh must not redraw a Settings page the person already left.
  if (String((route && route.section) || "") !== String(current.section || "")) return;
  paintSettingsChrome(current);
  const canViewAs = state.actorAdmin && !state.viewingAs;
  renderSettings(root, {
    user: state.user,
    stores: accountStores(),
    storage: localStorage,
    api,
    viewingAs: state.viewingAs,
    section: current.section,
    theme: document.documentElement.getAttribute("data-theme") || "",
    canViewAs,
    people,
    peopleError,
    peopleLoading: peopleLoading === true,
    levels: STORE_LEVELS,
    storeChoices: STORE_CHOICES,
    onViewAsRole: (choice) => beginViewAs({ mode: "role", role: choice.role, stores: choice.stores }),
    onViewAsUser: (person) => beginViewAs({ mode: "user", userId: person.userId }),
    onCompany: setCompany,
    onLayout: () => refreshTheme(),
    onLogout: () => logout(),
    storeIpad: Object.assign({ api }, storeIpad ? storeIpad.settingsContext() : {}),
    onPhoto: () => photoModal.open(),
    onRemovePhoto: removeProfilePhoto,
    onUser: (user) => {
      state.user = user;
      paintAccount();
    },
    onAuthError: (err) => {
      if (err && (err.code === "unauthorized" || err.code === "session-expired")) showView("login");
    },
  });
  markAdminNavCurrent("settings");
}

async function renderSettingsPage(route) {
  const gen = ++settingsRenderGen;
  const canViewAs = state.actorAdmin && !state.viewingAs;
  const cachedPeople = canViewAs ? readScreenCache(state.user, "viewAsTargets") : null;
  let people = [];
  let peopleError = "";
  let peopleLoaded = !canViewAs;
  if (cachedPeople && Array.isArray(cachedPeople.users)) {
    const selfId = state.user && state.user.userId;
    people = cachedPeople.users.filter((person) => !selfId || String(person.userId) !== String(selfId));
    peopleLoaded = true;
  }
  // Paint Settings from the signed-in account right away. People and layout
  // refresh in the same trip and redraw when they arrive.
  paintSettingsPage(route, people, peopleError, canViewAs && !peopleLoaded);
  const reads = [];
  if (canViewAs) reads.push({ action: "listViewAsTargets" });
  if (state.user && !state.viewingAs) reads.push({ action: "getHomeLayoutConfig" });
  if (!reads.length) return;
  const beforePeople = JSON.stringify(people);
  const beforeLayout = JSON.stringify((state.user && state.user.homeLayoutConfig) || null);
  const beforePeopleLoaded = peopleLoaded;
  try {
    const results = await apiBatch(reads);
    let index = 0;
    if (canViewAs) {
      const listed = results[index++];
      if (listed && listed.ok !== false) {
        const selfId = state.user && state.user.userId;
        people = (listed.users || []).filter((person) => !selfId || String(person.userId) !== String(selfId));
        writeScreenCache(state.user, "viewAsTargets", { users: listed.users || [] });
        peopleError = "";
        peopleLoaded = true;
      } else {
        peopleError = (listed && listed.message) || "People could not be loaded.";
        peopleLoaded = true;
      }
    }
    if (state.user && !state.viewingAs) {
      const config = results[index];
      if (config && config.ok !== false) rememberHomeLayoutConfig(config);
    }
  } catch (err) {
    if (canViewAs && !people.length) peopleError = err.message || "People could not be loaded.";
    if (canViewAs) peopleLoaded = true;
  }
  const afterLayout = JSON.stringify((state.user && state.user.homeLayoutConfig) || null);
  if (gen !== settingsRenderGen) return;
  const current = currentSettingsRoute();
  if (!current) return;
  if (!settingsPeopleRefreshNeeded(
    { peopleJson: beforePeople, layoutJson: beforeLayout, peopleLoaded: beforePeopleLoaded },
    { peopleJson: JSON.stringify(people), layoutJson: afterLayout, peopleError, peopleLoaded },
  )) return;
  paintSettingsPage(current, people, peopleError, canViewAs && !peopleLoaded);
}

function setCompany(companyId) {
  if (!state.user) return;
  writeCompany(localStorage, state.user.email, companyId, accountStores());
  closeAccountMenu();
  settleHomeStore(localStorage, state.user.email, viewingStores());
  invalidateHome();
  applyRoute(routeFromHash(location.hash || "#/home"));
}

async function saveProfilePhoto(dataUrl) {
  const result = await api("setProfilePhoto", { avatarDataUrl: dataUrl });
  state.user = result.user;
  paintAccount();
  return result.user;
}

async function removeProfilePhoto() {
  if (!state.user || !window.confirm("Remove your photo? You'll need to add a new one before you can continue.")) return;
  try {
    await saveProfilePhoto("");
    if (photoGate) {
      photoGate.destroy();
      photoGate = null;
    }
    go({ name: "photo" }, { replace: true });
  } catch (err) {
    window.alert(err.message || "Could not remove that photo.");
  }
}

function renderPhotoGate() {
  const root = document.getElementById("photoGateRoot");
  if (!root || !state.user) return;
  const id = state.user.userId || state.user.email || "";
  if (photoGate && photoGate.userId === id) return;
  if (photoGate) photoGate.destroy();
  photoGate = mountRequiredPhoto(root, {
    user: state.user,
    environment: detectPhotoEnvironment(window),
    savePhoto: (dataUrl) => saveProfilePhoto(dataUrl),
    onSaved: (user) => finishAfterPhoto(user),
  });
  photoGate.userId = id;
}

function finishAfterPhoto(user) {
  state.user = user || state.user;
  paintAccount();
  if (photoGate) {
    photoGate.destroy();
    photoGate = null;
  }
  const next = readDestination();
  clearDestination();
  if (next && next !== "#/login" && next !== "#/password" && next !== "#/photo") {
    history.replaceState(null, "", next);
    applyRoute(routeFromHash(next));
    scheduleRecapAutoOpen();
    return;
  }
  go({ name: "home" }, { replace: true });
  scheduleRecapAutoOpen();
}

function paintAccount() {
  paintAccountMenu(state.user, accountStores(), localStorage, {
    canViewAs: state.actorAdmin && !state.viewingAs,
  });
  paintSiteFooter();
}

function paintSiteFooter() {
  const footer = document.getElementById("siteFooter");
  if (!footer) return;
  footer.hidden = false;
  const signedIn = !!state.user;
  footer.querySelectorAll(".site-footer-links a").forEach((link) => {
    link.hidden = !signedIn;
  });
  const links = footer.querySelector(".site-footer-links");
  if (links) links.hidden = !signedIn;
}

function renderFeedbackPage() {
  const root = document.getElementById("feedbackRoot");
  renderFeedback(root, {
    user: state.user,
    viewingAs: state.viewingAs,
    api,
    onAuthError: (err) => {
      if (err && (err.code === "unauthorized" || err.code === "session-expired")) showView("login");
    },
  });
}

function renderTeamMemberTuesdayPage() {
  const root = document.getElementById("teamMemberTuesdayRoot");
  renderTeamMemberTuesday(root, {
    user: state.user,
    stores: state.user ? viewingStores() : [],
    viewingAs: state.viewingAs,
    api,
    onAuthError: (err) => {
      if (err && (err.code === "unauthorized" || err.code === "session-expired")) showView("login");
    },
  });
}

function paintViewAsBanner() {
  if (state.viewingAs) todoPopupRoute(todoPopupContext(state.user));
  const banner = document.getElementById("viewAsBanner");
  const text = document.getElementById("viewAsBannerText");
  const note = document.getElementById("viewAsBannerNote");
  if (!banner) return;
  if (!state.viewingAs || !state.user) {
    banner.hidden = true;
    if (text) text.textContent = "";
    if (note) {
      note.hidden = true;
      note.textContent = "";
    }
    return;
  }
  banner.hidden = false;
  if (text) text.textContent = bannerText(state.user, state.viewingAs);
}

function paintLinks() {
  paintDrawerMenu({
    user: state.user,
    stores: state.user ? viewingStores() : [],
    handbook: state.user && state.user.handbook,
    storeIpad: !!(storeIpad && storeIpad.isPerson()),
  });
}

function rememberHomeLayoutConfig(data) {
  if (!data || !state.user || !state.user.email) return;
  if (data.homeLayoutConfig) {
    const config = parseHomeLayoutConfig(data.homeLayoutConfig);
    state.user.homeLayoutConfig = config;
    writeHomeLayoutConfig(localStorage, state.user.email, config);
  }
}

function withNewsFlags(user, data) {
  if (!user) return user;
  const next = Object.assign({}, user);
  if (data && Object.prototype.hasOwnProperty.call(data, "canSeeNews")) {
    next.canSeeNews = data.canSeeNews === true;
    next.newsVisibleToManagers = data.newsVisibleToManagers === true;
    next.newsDefaultLifetimeWeeks = data.newsDefaultLifetimeWeeks || 4;
    next.newsBrands = data.newsBrands || [];
    next.newsAdmin = data.newsAdmin === true;
  }
  if (data && data.handbook) next.handbook = handbookStatusFrom(data);
  return next;
}

function applyMe(data) {
  state.user = withNewsFlags(data.user, data);
  state.stores = data.stores || [];
  // Home-screen icon follows this person's company (Pizza Ranch, Ziggi's, or B6).
  try {
    const homeBrand = rememberUserHomeBrand(data.user, state.stores, document, localStorage);
    // iPhone Safari reads the icon from the address bar's page, so move a
    // single-brand person from / to /pr/ or /ziggis/ (not while viewing as someone).
    redirectToBrandEntry(homeBrand, window, { viewingAs: !!data.viewingAs });
  } catch (err) {}
  state.viewingAs = data.viewingAs || null;
  state.actorAdmin = !!(data.actorAdmin || (isAdmin(data.user) && !data.viewingAs));
  rememberHomeLayoutConfig(data);
  if (!data.viewingAs) clearViewAs(sessionStorage);
  paintViewAsBanner();
  paintLinks();
}

function dropInProgressAudit() {
  autosave.suspend();
  state.audit = null;
  state.answers = {};
  state.media = {};
  state.lastResult = null;
  state.todosLocked = false;
  state.submitting = false;
}

function invalidateSignedInViews() {
  clearScreenCaches();
  invalidateHome();
  clearCertViewCache();
  invalidateLogsView();
  resetBillsPage();
  resetInventoryPage();
  resetZiggisQuizPage();
  resetDailyRecapPage();
  resetSnapshotsPage();
  myTodosRequest += 1;
  clearMyTodosMemory();
  const todosBox = document.getElementById("myTodosList");
  const todosBar = document.getElementById("myTodosStore");
  const todosTabs = document.getElementById("myTodosTabs");
  const todosStatus = document.getElementById("myTodosStatus");
  if (todosBar) todosBar.textContent = "";
  if (todosTabs) todosTabs.textContent = "";
  if (todosStatus) todosStatus.textContent = "";
  if (todosBox) todosBox.textContent = "Loading…";
  const homeRoot = document.getElementById("homeRoot");
  if (homeRoot) homeRoot.innerHTML = "<p class=\"muted\">Loading home…</p>";
}

async function beginViewAs(spec) {
  closeChecklistPoster();
  dropInProgressAudit();
  if (!writeViewAs(sessionStorage, getToken(), spec)) {
    autosave.resume();
    throw new Error("That preview didn't start.");
  }
  try {
    const me = await api("me");
    if (!me.viewingAs) throw new Error("That preview didn't start.");
    applyMe(me);
    invalidateSignedInViews();
    go({ name: "home" }, { replace: true });
  } catch (err) {
    clearViewAs(sessionStorage);
    state.viewingAs = null;
    autosave.resume();
    paintViewAsBanner();
    throw err;
  }
}

async function exitViewAs() {
  closeChecklistPoster();
  const previous = readViewAs(sessionStorage, getToken());
  clearViewAs(sessionStorage);
  dropInProgressAudit();
  try {
    const me = await api("me");
    applyMe(me);
    invalidateSignedInViews();
    autosave.resume();
    go({ name: "home" }, { replace: true });
  } catch (err) {
    if (previous) writeViewAs(sessionStorage, getToken(), previous);
    autosave.resume();
    throw err;
  }
}

function paintHome() {
  syncTheme(routeFromHash(location.hash || "#/home"));
  paintViewAsBanner();
  paintLinks();
  paintAccount();
  const loggedOutHidden = { certs: true, people: true, builder: true, pastdue: true, "certs.edit": true, logs: true, "logs.edit": true, todos: true, bills: true, inventory: true };
  document.querySelectorAll("[data-cap]").forEach((el) => {
    const cap = el.dataset.cap;
    el.hidden = state.user ? !hasCapability(state.user, cap) : !!loggedOutHidden[cap];
  });
  document.querySelectorAll('a[data-nav="mytodos"]').forEach((todosLink) => {
    todosLink.hidden = !state.user;
  });
  document.querySelectorAll('a[data-nav="ziggis-quiz"]').forEach((quizLink) => {
    quizLink.hidden = !canOpenScreen(state.user, "ziggis-quiz");
  });
  document.querySelectorAll('a[data-nav="team-member-tuesday"]').forEach((tuesdayLink) => {
    tuesdayLink.hidden = !state.user || !showTeamMemberTuesdayMenu(state.user, viewingStores());
  });
  document.querySelectorAll('a[data-nav="daily-recap"]').forEach((recapLink) => {
    recapLink.hidden = !canOpenScreen(state.user, "daily-recap");
  });
  document.querySelectorAll('a[data-nav="snapshots"]').forEach((snapshotLink) => {
    snapshotLink.hidden = !canOpenScreen(state.user, "snapshots");
  });
  document.querySelectorAll('a[data-nav="news"]').forEach((newsLink) => {
    newsLink.hidden = !canSeeNewsLink(state.user);
  });
  const alertUser = state.user && !state.user.mustChangePassword && (state.viewingAs || !needsProfilePhoto(state.user)) ? state.user : null;
  refreshRecapIndicator(alertUser, api);
  refreshTodoAlerts(alertUser, api, todoAlertsOpts());
  if (alertUser && !state.viewingAs) syncExistingPushSubscription({ user: alertUser, api, isViewingAs: false });
  paintLinks();
  syncPrimaryNavVisibility();
  paintMyTodosHeader(state.user);
  paintReportsHeader(state.user);
}

function acceptSession(data) {
  clearViewAs(sessionStorage);
  myTodosRequest += 1;
  clearMyTodosMemory();
  resetRecapAutoOpen();
  resetTodoPopup();
  setToken(data.token);
  if (storeIpad && storeIpad.isDevice()) {
    storeIpad.afterPasswordLogin(data);
    return;
  }
  state.viewingAs = null;
  state.user = withNewsFlags(data.user, data);
  state.stores = data.stores || [];
  state.actorAdmin = !!(data.actorAdmin || isAdmin(data.user));
  rememberHomeLayoutConfig(data);
  paintViewAsBanner();
  paintLinks();
  if (!draftForUser(localStorage, data.user.email)) clearDraft(localStorage);
  const next = readDestination();
  clearDestination();
  const needsPassword = !!(data.mustChangePassword || (data.user && data.user.mustChangePassword));
  if (needsPassword || needsProfilePhoto(data.user)) holdDestination(next);
  if (needsPassword) {
    go({ name: "password" }, { replace: true });
    return;
  }
  if (needsProfilePhoto(data.user)) {
    go({ name: "photo" }, { replace: true });
    return;
  }
  if (next && next !== "#/login" && next !== "#/password" && next !== "#/photo") {
    history.replaceState(null, "", next);
    applyRoute(routeFromHash(next));
    scheduleRecapAutoOpen();
    return;
  }
  go({ name: "home" }, { replace: true });
  scheduleRecapAutoOpen();
}

function fillStores() {
  const select = document.getElementById("auditStore");
  const current = select.value;
  const stores = viewingStores();
  select.innerHTML = '<option value="">Select a store…</option>';
  stores.forEach((store) => {
    const option = document.createElement("option");
    option.value = store.code;
    option.textContent = storeChoiceLabel(store);
    select.appendChild(option);
  });
  if (Array.from(select.options).some((option) => option.value === current)) select.value = current;
  else if (stores.length === 1) select.value = stores[0].code;
}

function drawSavedAudits(host, audits) {
  if (!host) return;
  const draw = (rows) => {
    host.innerHTML = "";
    host.appendChild(savedAuditList(rows, state.user, (result) => {
      const id = result && result.auditId;
      if (!id) return;
      draw((rows || []).filter((row) => row.auditId !== id));
    }));
  };
  draw(audits || []);
}

async function loadSavedAudits(store) {
  const host = document.getElementById("savedAudits");
  if (!host) return;
  host.innerHTML = "";
  if (!store || !isAdmin(state.user)) return;
  try {
    const data = await api("listSavedAudits", { store });
    drawSavedAudits(host, data.audits || []);
  } catch (err) {
    host.textContent = err.message;
  }
}

async function loadTemplates() {
  const box = document.getElementById("templates");
  const store = document.getElementById("auditStore").value.trim();
  if (!store) {
    const pausedBox = document.getElementById("pausedForStore");
    if (pausedBox) pausedBox.innerHTML = "";
    const savedBox = document.getElementById("savedAudits");
    if (savedBox) savedBox.innerHTML = "";
    const stores = viewingStores();
    box.textContent = stores.length
      ? "Select a store to see checklists…"
      : (accountStores().length
        ? "No stores for this company."
        : "Your account does not cover a store yet. Ask an admin.");
    return;
  }
  const cachedTemplates = readScreenCache(state.user, "templates", store);
  let templatesPainted = false;
  if (cachedTemplates && Array.isArray(cachedTemplates.templates) && cachedTemplates.templates.length) {
    drawTemplateCards(box, cachedTemplates.templates);
    templatesPainted = true;
  } else {
    box.innerHTML = skeletonHtml("Loading checklists for " + store + "…", 3);
  }
  const pausedBox = document.getElementById("pausedForStore");
  if (pausedBox) pausedBox.innerHTML = "";
  const savedBox = document.getElementById("savedAudits");
  if (savedBox) savedBox.innerHTML = "";
  const cachedPaused = readScreenCache(state.user, "pausedAudits", store);
  if (cachedPaused && Array.isArray(cachedPaused.paused) && pausedBox) {
    renderPausedList(pausedBox, cachedPaused.paused, "");
  }
  const cachedSaved = isAdmin(state.user) ? readScreenCache(state.user, "savedAudits", store) : null;
  if (cachedSaved && Array.isArray(cachedSaved.audits) && savedBox) {
    drawSavedAudits(savedBox, cachedSaved.audits);
  }
  // Templates, paused audits, and saved audits share one Apps Script trip.
  const reads = [
    { action: "listTemplatesForStore", store },
    { action: "listPausedAudits", store },
  ];
  if (isAdmin(state.user)) reads.push({ action: "listSavedAudits", store });
  try {
    const results = await apiBatch(reads);
    const data = batchResult(results[0]);
    writeScreenCache(state.user, "templates", { templates: data.templates || [] }, store);
    const templates = data.templates || [];
    if (!templates.length) {
      box.textContent = "No checklists apply to " + store + ". Ask an admin to set Applies to.";
    } else {
      drawTemplateCards(box, templates);
    }
    try {
      const paused = batchResult(results[1]);
      writeScreenCache(state.user, "pausedAudits", { paused: paused.paused || [] }, store);
      if (pausedBox) renderPausedList(pausedBox, paused.paused || [], "");
    } catch (pausedErr) {
      if (pausedBox) pausedBox.textContent = pausedErr.message;
    }
    if (isAdmin(state.user) && savedBox) {
      try {
        const saved = batchResult(results[2]);
        writeScreenCache(state.user, "savedAudits", { audits: saved.audits || [] }, store);
        drawSavedAudits(savedBox, saved.audits || []);
      } catch (savedErr) {
        savedBox.textContent = savedErr.message;
      }
    }
  } catch (err) {
    if (!templatesPainted) box.textContent = err.message;
  }
}

function drawTemplateCards(box, templates) {
  box.innerHTML = "";
  templates.forEach((template) => {
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML =
      "<strong>" + escapeHtml(template.name) + "</strong>" +
      '<p class="muted">' + escapeHtml(template.description || "") + "</p>" +
      '<p class="muted">Applies to: ' + escapeHtml(template.appliesTo || "ALL") + "</p>";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Select";
    button.addEventListener("click", () => startAudit(template.templateId));
    card.appendChild(button);
    if (canUseCerts(state.user)) {
      const qr = document.createElement("button");
      qr.type = "button";
      qr.className = "secondary";
      qr.textContent = "QR code";
      qr.addEventListener("click", () => openChecklistPoster(template, viewingStores()));
      card.append(document.createTextNode(" "), qr);
    }
    box.appendChild(card);
  });
}

async function openStartedAudit(payload, opts) {
  state.audit = payload;
  state.answers = {};
  state.media = {};
  state.sectionIndex = 0;
  state.submitting = false;
  state.todosLocked = false;
  state.lastResult = null;
  state.sections = groupQuestionsBySection(payload.questions || []);
  (payload.questions || []).forEach((q) => {
    state.answers[q.questionId] = { answer: "", note: "" };
  });
  autosave.resume();
  rememberDraft();
  go({ name: "audit", auditId: payload.auditId, section: 0 }, opts && opts.replace ? { replace: true } : undefined);
}

async function startScheduledAudit(templateId, store) {
  try {
    const payload = await api("beginAudit", { templateId, store });
    openStartedAudit(payload);
  } catch (err) {
    window.alert(err.message);
  }
}

async function startAudit(templateId) {
  const store = document.getElementById("auditStore").value.trim();
  if (!store) {
    window.alert("Pick a store for this audit before starting.");
    return;
  }
  const box = document.getElementById("templates");
  const previous = box.textContent;
  box.textContent = "Starting audit…";
  try {
    const payload = await api("beginAudit", { templateId, store });
    openStartedAudit(payload);
  } catch (err) {
    box.textContent = err.message || previous;
  }
}

async function pauseCurrentAudit() {
  if (!state.audit) return;
  captureSection();
  rememberDraft();
  setStatus("status", "Pausing…");
  const outcome = await autosave.flush();
  if (outcome.error) {
    setStatus("status", outcome.error.message, true);
    return;
  }
  if (!outcome.saved && outcome.skip !== "unchanged") {
    setStatus("status", "Not saved yet", true);
    return;
  }
  showView("home");
}

async function refreshContinueList() {
  const route = routeFromHash(location.hash || "");
  if (route.name === "home") return loadPausedHome();
  if (route.name !== "templates") return;
  const box = document.getElementById("pausedForStore");
  const store = storeValue();
  if (!box || !store) return;
  try {
    const paused = await api("listPausedAudits", { store });
    renderPausedList(box, paused.paused || [], "");
  } catch (err) {
    box.textContent = err.message;
  }
}

function captureSection() {
  const section = state.sections[state.sectionIndex];
  if (!section) return;
  state.answers = mergeSectionAnswers(section.questions, state.answers, (questionId) => {
    const picked = document.querySelector('input[name="' + CSS.escape(questionId) + '"]:checked');
    const note = document.getElementById("note-" + questionId);
    return { answer: picked ? picked.value : "", note: note ? note.value : null };
  });
}

function renderAuditSection() {
  const box = document.getElementById("auditBox");
  if (!state.audit) {
    box.textContent = "No audit in progress.";
    return;
  }
  if (state.todosLocked) {
    box.innerHTML = '<p><a class="button" href="#/my-todos">My to-dos</a></p>' +
      "<h2>Doing audit</h2>" +
      '<p class="muted">To-dos were already created for this audit, so the answers stay as they were sent. Open My to-dos to work the tasks, or start a new audit.</p>';
    return;
  }
  if (!state.sections.length) {
    box.innerHTML = '<p><button type="button" id="backLists">← Back</button></p><h2>Doing audit</h2><p class="muted">This checklist has no questions.</p>';
    document.getElementById("backLists").addEventListener("click", () => showView("templates"));
    return;
  }
  captureHolder();
  const section = state.sections[state.sectionIndex];
  const total = state.sections.length;
  const storeLine = (state.audit.store || "") + (state.audit.storeLabel ? " — " + state.audit.storeLabel : "");
  box.innerHTML =
    '<p><button type="button" id="leaveAudit">← Back to checklists</button></p>' +
    "<h2>Doing audit</h2>" +
    '<p class="muted">Store: ' + escapeHtml(storeLine) + "</p>" +
    '<p class="muted">Audit id: ' + escapeHtml(state.audit.auditId) + "</p>" +
    '<div class="card"><strong>Section ' + (state.sectionIndex + 1) + " of " + total + ": " + escapeHtml(section.name) +
    "</strong><p class=\"muted\">Answer these items, then continue. Point values stay hidden until you submit. This audit saves to the sheet as you go.</p>" +
    '<p id="autosaveStatus" class="muted autosave-status" role="status">' + escapeHtml(autosave.label()) + "</p></div>";
  document.getElementById("leaveAudit").addEventListener("click", () => {
    captureSection();
    rememberDraft();
    showView("templates");
  });
  section.questions.forEach((q) => {
    const card = document.createElement("div");
    card.className = "card";
    const saved = state.answers[q.questionId] || { answer: "", note: "" };
    card.innerHTML = auditQuestionHtml(q, saved) +
      '<p><input type="text" id="note-' + q.questionId + '" placeholder="Optional note" value="' + escapeHtml(saved.note || "") + '"></p>';
    addMediaControls(card, q);
    box.appendChild(card);
  });
  const nav = document.createElement("div");
  nav.className = "nav-row";
  const pause = document.createElement("button");
  pause.type = "button";
  pause.className = "secondary";
  pause.textContent = "Pause";
  pause.addEventListener("click", pauseCurrentAudit);
  nav.appendChild(pause);
  const pdf = document.createElement("button");
  pdf.type = "button";
  pdf.className = "secondary";
  pdf.textContent = "Download PDF";
  pdf.addEventListener("click", () => downloadAuditPdf());
  nav.appendChild(pdf);
  if (state.sectionIndex > 0) {
    const back = document.createElement("button");
    back.type = "button";
    back.textContent = "← Back";
    back.addEventListener("click", () => {
      captureSection();
      state.sectionIndex = stepSection(state.sectionIndex, state.sections.length, -1);
      rememberDraft();
      autosave.flush();
      go({ name: "audit", auditId: state.audit.auditId, section: state.sectionIndex });
    });
    nav.appendChild(back);
  }
  if (state.sectionIndex < total - 1) {
    const next = document.createElement("button");
    next.type = "button";
    next.textContent = "Next section →";
    next.addEventListener("click", () => {
      captureSection();
      state.sectionIndex = stepSection(state.sectionIndex, state.sections.length, 1);
      rememberDraft();
      autosave.flush();
      go({ name: "audit", auditId: state.audit.auditId, section: state.sectionIndex });
    });
    nav.appendChild(next);
  } else {
    const save = document.createElement("button");
    save.type = "button";
    save.id = "saveBtn";
    save.textContent = "Save answers & continue";
    save.addEventListener("click", saveAndFinish);
    nav.appendChild(save);
  }
  box.appendChild(nav);
  const status = document.createElement("p");
  status.id = "status";
  status.className = "muted";
  box.appendChild(status);
}

function captureHolder() {
  // Answers are captured by the buttons before this render replaces the inputs.
}

function mediaList(questionId) {
  if (!state.media[questionId]) state.media[questionId] = [];
  return state.media[questionId];
}

function addMediaControls(card, q) {
  const wrap = document.createElement("div");
  wrap.className = "media-block";
  const required = q.requiresMedia === true;
  const heading = document.createElement("strong");
  heading.textContent = required ? "Photo/video evidence (Required)" : "Photo/video evidence (Optional)";
  const help = document.createElement("p");
  help.className = "muted";
  help.textContent = "Choose Photo opens this phone’s camera, photo library, or files. You can pick more than one. Photos are compressed here before upload. Videos must be under about 8 MB. Up to 5 files.";
  const status = document.createElement("p");
  status.className = "muted";
  const list = document.createElement("div");
  const actions = document.createElement("div");
  actions.className = "media-actions";
  const pickers = mediaPickerSpecs().map((spec) => fileInput(spec));
  pickers.forEach((picker) => actions.appendChild(picker.label));
  wrap.append(heading, help, actions, status, list);

  function renderList() {
    list.innerHTML = "";
    const files = mediaList(q.questionId);
    if (!files.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "No media attached yet.";
      list.appendChild(empty);
      return;
    }
    files.forEach((media, index) => {
      const row = document.createElement("div");
      row.className = "media-row";
      if (media.previewUrl && String(media.mimeType || "").startsWith("image/")) {
        const img = document.createElement("img");
        img.src = media.previewUrl;
        img.alt = media.fileName || "photo";
        row.appendChild(img);
      }
      const name = document.createElement("span");
      name.textContent = media.fileName || "file";
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "secondary";
      remove.textContent = "Remove";
      remove.addEventListener("click", () => {
        if (media.previewUrl) URL.revokeObjectURL(media.previewUrl);
        state.media[q.questionId] = mediaList(q.questionId).filter((_, i) => i !== index);
        rememberDraft();
        status.textContent = "Removed from this audit. The stored file, if the upload finished, is left in place.";
        renderList();
      });
      row.append(name, document.createTextNode(" "), remove);
      list.appendChild(row);
    });
  }

  async function onFile(file) {
    if (!file) return;
    const checkCount = mediaList(q.questionId).length;
    if (checkCount >= 5) {
      status.textContent = "Limit of 5 media files per question.";
      return;
    }
    status.textContent = String(file.type || "").startsWith("image/") ? "Compressing photo…" : "Preparing video…";
    setPickersEnabled(false);
    try {
      const saved = await uploadAuditFile(api, file, {
        auditId: state.audit.auditId,
        questionId: q.questionId,
        store: state.audit.store,
        existingKeys: mediaList(q.questionId).map((item) => item.objectKey),
      });
      mediaList(q.questionId).push(saved);
      rememberDraft();
      status.textContent = "Upload finished.";
      renderList();
    } catch (err) {
      status.textContent = err.message || "Upload failed.";
    } finally {
      setPickersEnabled(true);
    }
  }

  async function onFiles(fileList) {
    const files = Array.from(fileList || []);
    for (let i = 0; i < files.length; i += 1) {
      if (mediaList(q.questionId).length >= 5) {
        status.textContent = "Limit of 5 media files per question.";
        return;
      }
      await onFile(files[i]);
    }
  }

  function setPickersEnabled(on) {
    pickers.forEach((picker) => { picker.input.disabled = !on; });
  }

  pickers.forEach((picker) => {
    picker.input.addEventListener("change", () => {
      const files = Array.from(picker.input.files || []);
      picker.input.value = "";
      onFiles(files);
    });
  });
  renderList();
  card.appendChild(wrap);
}

function fileInput(spec) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = spec.accept;
  input.className = "visually-hidden";
  if (spec.multiple) input.multiple = true;
  const label = document.createElement("label");
  label.className = "button";
  label.appendChild(document.createTextNode(spec.label));
  label.appendChild(input);
  return { input, label };
}

async function downloadAuditPdf() {
  if (!state.audit) return;
  const auditView = document.getElementById("view-audit");
  if (auditView && auditView.classList.contains("active")) captureSection();
  const result = state.lastResult && state.lastResult.auditId === state.audit.auditId ? state.lastResult : null;
  const keys = [];
  Object.keys(state.media || {}).forEach((id) => {
    (state.media[id] || []).forEach((file) => {
      if (file && file.objectKey && !file.previewUrl) keys.push(file.objectKey);
    });
  });
  ((result && result.reportLines) || []).forEach((line) => {
    String(line.mediaUrls || "").split("|").filter(Boolean).forEach((key) => keys.push(key));
  });
  const photoUrls = {};
  const unique = keys.filter((key, index) => key && keys.indexOf(key) === index);
  if (unique.length) {
    try {
      const signed = await api("signMediaRead", { keys: unique });
      (signed.files || []).forEach((file) => { photoUrls[file.objectKey] = file.url; });
    } catch (err) {
      // The report still prints. Missing photos say they are unavailable.
    }
  }
  const report = buildAuditReport({
    audit: state.audit,
    auditorName: (state.user && state.user.name) || "",
    answers: state.answers,
    media: state.media,
    photoUrls,
    result,
    todosCreated: !!state.todosLocked,
    now: new Date(),
  });
  await printAuditReport(report, renderAuditReportHtml(report));
}

async function saveAndFinish() {
  if (state.submitting) return;
  if (state.sectionIndex !== state.sections.length - 1 && state.sections.length) {
    setStatus("status", "Finish every section before submitting.", true);
    return;
  }
  captureSection();
  rememberDraft();
  await autosave.whenIdle();
  autosave.suspend();
  const submittedPayload = buildPausePayload(state.audit, state.answers, state.media, state.sectionIndex);
  const questions = state.audit.questions || [];
  const missing = questions.filter((q) => q.requiresMedia && !(state.media[q.questionId] || []).length);
  if (missing.length) {
    autosave.resume();
    setStatus("status", "Required photo/video evidence is missing for: " + missing.map((q) => q.text).join(", "), true);
    return;
  }
  const mediaWithoutAnswer = questions.filter((q) => {
    const files = state.media[q.questionId] || [];
    const answer = (state.answers[q.questionId] || {}).answer;
    return files.length && !answer;
  });
  if (mediaWithoutAnswer.length) {
    autosave.resume();
    setStatus("status", "Pick an answer for each question that has a photo or video, or remove the file: " + mediaWithoutAnswer.map((q) => q.text).join(", "), true);
    return;
  }
  const button = document.getElementById("saveBtn");
  if (button) {
    button.disabled = true;
    button.textContent = "Saving…";
  }
  state.submitting = true;
  setStatus("status", "Saving…");
  try {
    const result = await api("submitAuditAnswers", {
      auditId: state.audit.auditId,
      answers: questions.map((q) => ({
        questionId: q.questionId,
        answer: (state.answers[q.questionId] || {}).answer || "",
        note: (state.answers[q.questionId] || {}).note || "",
        mediaUrls: (state.media[q.questionId] || []).map((file) => file.objectKey),
      })),
    });
    state.lastResult = result;
    autosave.acknowledge(submittedPayload);
    rememberDraft();
    showView("todos");
  } catch (err) {
    state.submitting = false;
    autosave.resume();
    setStatus("status", err.message, true);
    if (button) {
      button.disabled = false;
      button.textContent = "Save answers & continue";
    }
  }
}

async function showTodoReview(result) {
  const box = document.getElementById("todosBox");
  let html =
    "<h2>Review to-dos</h2>" +
    '<p class="muted">Store: ' + escapeHtml(result.store || "") + " · Score: " + escapeHtml(result.score) + " / " + escapeHtml(result.maxScore) + "</p>" +
    '<p><button type="button" id="downloadPdf">Download PDF</button></p>';
  if (!state.todosLocked) {
    html += '<p><button type="button" id="backToAudit">← Fix answers</button></p>' +
      '<p class="muted">You can go back and correct answers or notes for this same audit. After you create to-dos, answer editing locks so the tasks stay in sync.</p>';
  } else {
    html += '<p class="muted">To-dos already created for this audit. Answer editing is locked.</p>';
  }
  const candidates = result.todoCandidates || [];
  if (!candidates.length) {
    html += '<div class="card">No imperfect answers. Nothing to assign.</div><button type="button" id="doneHome">Back to home</button>';
    box.innerHTML = html;
    const back = document.getElementById("backToAudit");
    if (back) back.addEventListener("click", backToAudit);
    const pdf = document.getElementById("downloadPdf");
    if (pdf) pdf.addEventListener("click", () => downloadAuditPdf());
    document.getElementById("doneHome").addEventListener("click", () => showView("home"));
    mountCurrentAuditDelete(result);
    return;
  }
  html += '<p class="muted">Edit each to-do, pick who owns it, then create them. Leaving one unassigned is OK.</p><div id="todoCards"></div>';
  if (!state.todosLocked) html += '<button type="button" id="createTodosBtn">Create to-dos</button>';
  html += '<p id="todoStatus" class="muted"></p>';
  box.innerHTML = html;
  const back = document.getElementById("backToAudit");
  if (back) back.addEventListener("click", backToAudit);
  const pdf = document.getElementById("downloadPdf");
  if (pdf) pdf.addEventListener("click", () => downloadAuditPdf());
  const create = document.getElementById("createTodosBtn");
  if (create) create.addEventListener("click", createReviewedTodos);
  try {
    const payload = await api("listEligibleAssignees", { auditId: result.auditId });
    await renderTodoCards(candidates, payload.users || [], payload.store);
  } catch (err) {
    setStatus("todoStatus", err.message, true);
    await renderTodoCards(candidates, [], result.store);
  }
  mountCurrentAuditDelete(result);
}

function mountCurrentAuditDelete(result) {
  const box = document.getElementById("todosBox");
  if (!box || !result || !result.auditId || box.querySelector("[data-delete-audit]")) return;
  const host = document.createElement("p");
  host.className = "nav-row";
  host.setAttribute("data-delete-audit", "1");
  const name = (state.audit && state.audit.templateName) || "this audit";
  const store = result.store || (state.audit && state.audit.store) || "";
  appendRecordDelete(host, state.user, {
    kind: "audit",
    label: store ? name + " at " + store : name,
    action: "deleteAudit",
    payload: { auditId: result.auditId },
  }, async () => {
    if (state.audit && state.audit.auditId === result.auditId) {
      state.audit = null;
      state.answers = {};
      state.media = {};
      state.lastResult = null;
      state.todosLocked = false;
      state.submitting = false;
    }
    clearDraft(localStorage);
    showView("home");
  });
  if (host.childElementCount) box.appendChild(host);
}

function backToAudit() {
  if (state.todosLocked) {
    window.alert("To-dos already exist for this audit. Changing answers would leave those tasks out of date. Manage tasks under My to-dos, or start a new audit.");
    return;
  }
  const ids = {};
  ((state.lastResult && state.lastResult.todoCandidates) || []).forEach((c) => { ids[String(c.questionId)] = true; });
  let target = 0;
  for (let i = 0; i < state.sections.length; i += 1) {
    if (state.sections[i].questions.some((q) => ids[String(q.questionId)])) {
      target = i;
      break;
    }
  }
  state.sectionIndex = target;
  state.submitting = false;
  autosave.resume();
  rememberDraft();
  go({ name: "audit", auditId: state.audit.auditId, section: target });
}

async function renderTodoCards(candidates, users, storeCode) {
  const wrap = document.getElementById("todoCards");
  wrap.innerHTML = "";
  if (!users.length) {
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent = "No active people cover store " + (storeCode || "") + ". You can still leave to-dos unassigned.";
    wrap.appendChild(note);
  }
  const keys = [];
  candidates.forEach((c) => String(c.mediaUrls || "").split("|").filter(Boolean).forEach((key) => keys.push(key)));
  let signed = {};
  if (keys.length) {
    try {
      const files = await api("signMediaRead", { keys });
      (files.files || []).forEach((file) => { signed[file.objectKey] = file.url; });
    } catch (err) {
      signed = { error: err.message };
    }
  }
  candidates.forEach((c, i) => {
    const card = document.createElement("div");
    card.className = "card";
    const mediaKeys = String(c.mediaUrls || "").split("|").filter(Boolean);
    let mediaHtml = "";
    if (mediaKeys.length) {
      mediaHtml = '<p class="muted">📎 ' + mediaKeys.length + " file(s)</p>";
      if (signed.error) mediaHtml += '<p class="muted">' + escapeHtml(signed.error) + "</p>";
      mediaKeys.forEach((key) => {
        if (signed[key]) {
          mediaHtml += '<p><a href="' + escapeHtml(signed[key]) + '" target="_blank" rel="noopener noreferrer">Open file</a></p>';
        }
      });
    }
    let options = '<option value="">Leave unassigned</option>';
    users.forEach((user) => {
      options += '<option value="' + escapeHtml(user.email) + '">' + escapeHtml(user.name) + " (" + escapeHtml(user.email) + ")</option>";
    });
    card.innerHTML =
      '<p class="muted">' + escapeHtml(c.questionText) + " · " + escapeHtml(c.pointsEarned) + "/" + escapeHtml(c.maxPoints) + "</p>" +
      mediaHtml +
      '<p><input type="text" id="todo-title-' + i + '" value="' + escapeHtml(c.title || "") + '"></p>' +
      '<p><input type="text" id="todo-details-' + i + '" value="' + escapeHtml(c.details || "") + '" placeholder="Details"></p>' +
      '<p><select id="todo-assign-' + i + '">' + options + "</select></p>" +
      '<div class="todo-due-edit"><input type="date" id="todo-due-' + i + '" value="' + defaultDueDate() + '"><input type="time" id="todo-due-time-' + i + '" value="' + defaultTodoDueTime() + '" aria-label="Due time"></div>';
    wrap.appendChild(card);
  });
}

async function createReviewedTodos() {
  const result = state.lastResult;
  if (!result) return;
  const todos = (result.todoCandidates || []).map((c, i) => ({
    questionId: c.questionId,
    title: document.getElementById("todo-title-" + i).value.trim(),
    details: document.getElementById("todo-details-" + i).value.trim(),
    assignedTo: document.getElementById("todo-assign-" + i).value,
    dueDate: document.getElementById("todo-due-" + i).value,
    dueTime: (document.getElementById("todo-due-time-" + i) || {}).value || defaultTodoDueTime(),
    mediaUrls: c.mediaUrls || "",
  }));
  const button = document.getElementById("createTodosBtn");
  if (button) button.disabled = true;
  setStatus("todoStatus", "Creating…");
  try {
    const payload = await api("createTodosFromReview", { auditId: result.auditId, store: result.store, todos });
    state.todosLocked = true;
    clearDraft(localStorage);
    const back = document.getElementById("backToAudit");
    if (back) back.remove();
    if (button) button.remove();
    let message = "Created " + payload.count + " to-do(s). Answer editing is now locked for this audit.";
    if (payload.emailMessage) message += " " + payload.emailMessage;
    setStatus("todoStatus", message, payload.emailStatus === "failed" || payload.emailStatus === "partial");
    const home = document.createElement("p");
    const go = document.createElement("button");
    go.type = "button";
    go.textContent = "Back to home";
    go.addEventListener("click", () => showView("home"));
    home.appendChild(go);
    document.getElementById("todosBox").appendChild(home);
  } catch (err) {
    setStatus("todoStatus", err.message, true);
    if (button) button.disabled = false;
  }
}

async function loadUsers() {
  await renderUsers(document.getElementById("usersList"), state.user, { viewingAs: !!state.viewingAs });
}

let myTodosRequest = 0;
let myTodosLoadInFlight = 0;
let myTodosTab = "mine";
let myTodosStatus = "all";
let myRecurringCount = 0;
let myTodosCache = [];
let myTodosReady = false;
let myTodosScope = "";
let myTodosPending = {};
let myTodoUndos = [];
let pastDueUndos = [];
let pendingTodoFocus = "";
let pendingScheduleFocus = "";
let applyingTodoFocus = false;

function todoAlertsOpts() {
  return {
    isViewingAs: !!state.viewingAs,
    onOpenPastDue() { go({ name: "mytodos", status: "past" }); },
  };
}

function ensureMyTodosPushHost() {
  let host = document.getElementById("myTodosPushHost");
  if (host) return host;
  const statusBar = document.getElementById("myTodosStatus");
  if (!statusBar || !statusBar.parentNode) return null;
  host = document.createElement("div");
  host.id = "myTodosPushHost";
  host.hidden = true;
  statusBar.parentNode.insertBefore(host, statusBar);
  return host;
}

async function loadMyTodos(route) {
  const box = document.getElementById("myTodosList");
  const bar = document.getElementById("myTodosStore");
  const tabs = document.getElementById("myTodosTabs");
  const statusBar = document.getElementById("myTodosStatus");
  if (!box) return;
  const request = ++myTodosRequest;
  const requestScope = screenScope(state.user);
  myTodosLoadInFlight = request;
  const current = route || routeFromHash(location.hash || "#/my-todos");
  pendingTodoFocus = String(current && current.todoId || "").trim();
  pendingScheduleFocus = String(current && current.scheduleId || "").trim();
  if (current && current.tab) myTodosTab = current.tab;
  else if (pendingScheduleFocus) myTodosTab = "recurring";
  else myTodosTab = "mine";
  if (current && current.status) myTodosStatus = resolveTodoStatusFilter(current.status);
  renderTodoPushCard(ensureMyTodosPushHost(), { user: state.user, api, isViewingAs: !!state.viewingAs });
  paintMyTodosHeader(state.user);
  const cachedSchedules = canSeeRecurringTodos(state.user) ? readScreenCache(state.user, "schedules") : null;
  myRecurringCount = recurringBadgeCount(cachedSchedules, null, myRecurringCount);
  // Repeat visits draw the last to-do list right away and refresh quietly.
  // After create or edit the screen cache is empty, so the in-memory list
  // from that save paints immediately instead of a blank Loading screen.
  let todosPainted = false;
  const cachedTodos = myTodosTab === "recurring" ? null : readScreenCache(state.user, "myTodos");
  if (myTodosReady && myTodosScope !== screenScope(state.user)) clearMyTodosMemory();
  const paintedTodos = myTodosTab === "recurring"
    ? null
    : scopedTodosMemoryPaint(cachedTodos, myTodosMemory(), state.user);
  const instantTodos = paintedTodos
    ? applyTodoListPatches(paintedTodos, myTodosPending)
    : (Object.keys(myTodosPending).length ? applyTodoListPatches([], myTodosPending) : null);
  const instantDrafts = captureMyTodosDrafts(box);
  const instantFocus = focusedControl(box);
  const instantFocusId = instantFocus && instantFocus.id;
  if (instantTodos) {
    try {
      myTodosCache = instantTodos;
      myTodosScope = screenScope(state.user);
      myTodosReady = !!myTodosScope;
      renderMyTodos(myTodosCache);
      restoreValuesById(box, instantDrafts);
      if (instantFocusId) {
        const again = box.querySelector("#" + instantFocusId);
        if (again && again.focus) again.focus();
      }
      todosPainted = true;
    } catch (err) { todosPainted = false; }
  } else if (myTodosTab === "recurring" && cachedSchedules && Array.isArray(cachedSchedules.schedules)) {
    try {
      renderMyTodos(myTodosCache);
      restoreValuesById(box, instantDrafts);
      todosPainted = true;
    } catch (err) { todosPainted = false; }
  }
  if (!todosPainted) box.innerHTML = skeletonHtml("Loading…", 3);
  try {
    // My to-dos and the recurring count load together, including on #/todos.
    const wantsRecurring = canSeeRecurringTodos(state.user);
    const reads = [{ action: "listMyTodos" }];
    if (wantsRecurring) reads.push({ action: "listSchedules" });
    const results = await apiBatch(reads);
    if (request !== myTodosRequest) return;
    const data = batchResult(results[0]);
    rememberMyTodosFromServer(data.todos || []);
    rememberCompletedRequests(data.completedRequests || [], requestScope);
    const listed = wantsRecurring && results[1] && results[1].ok !== false ? results[1] : null;
    if (listed) writeScreenCache(state.user, "schedules", listed);
    myRecurringCount = recurringBadgeCount(cachedSchedules, listed, myRecurringCount);
    const todoModal = document.getElementById("todoCreateModal");
    const todoBusy = !!(todoModal && !todoModal.hidden) || !!focusedControl(box);
    const todoUnchanged = !!(todosPainted && cachedTodos && sameJson(cachedTodos.todos, myTodosCache));
    const stillLoading = todosListStillLoading(box);
    if (stillLoading || !(todosPainted && (todoBusy || todoUnchanged))) redrawMyTodosPreservingDrafts();
    else if (myTodosTab !== "recurring" && tabs && tabs.isConnected !== false && !todoBusy) redrawMyTodosPreservingDrafts();
  } catch (err) {
    if (request !== myTodosRequest) return;
    if (todosPainted && !todosListStillLoading(box)) return;
    if (bar) bar.textContent = "";
    if (tabs) tabs.textContent = "";
    if (statusBar) statusBar.textContent = "";
    box.textContent = err.message;
  } finally {
    if (myTodosLoadInFlight === request) myTodosLoadInFlight = 0;
  }
}

function captureMyTodosDrafts(box) {
  const todoDrafts = {};
  if (box) {
    Array.from(box.querySelectorAll("textarea")).forEach((field) => {
      if (field.id) todoDrafts[field.id] = field.value;
    });
  }
  return todoDrafts;
}

function redrawMyTodosPreservingDrafts() {
  const box = document.getElementById("myTodosList");
  const todoDrafts = captureMyTodosDrafts(box);
  const todoFocus = focusedControl(box);
  const todoFocusId = todoFocus && todoFocus.id;
  renderMyTodos(myTodosCache);
  restoreValuesById(box, todoDrafts);
  if (todoFocusId) {
    const again = box.querySelector("#" + todoFocusId);
    if (again && again.focus) again.focus();
  }
}

function myTodosMemory() {
  return { scope: myTodosScope, ready: myTodosReady, todos: myTodosCache };
}

function clearMyTodosMemory() {
  myTodosCache = [];
  myTodosReady = false;
  myTodosScope = "";
  myTodosPending = {};
  completedRequests.clear();
  paintCompletedRequests();
}

function rememberMyTodos(todos) {
  myTodosCache = applyTodoListPatches(Array.isArray(todos) ? todos : [], myTodosPending);
  myTodosScope = screenScope(state.user);
  myTodosReady = !!myTodosScope;
  if (state.user) {
    writeScreenCache(state.user, "myTodos", { todos: myTodosCache });
    applyTodoAlerts(myTodosCache, state.user, todoAlertsOpts());
  }
}

const completedRequests = createCompletedRequestStore();

function rememberCompletedRequests(rows, loadedFor) {
  completedRequests.remember(rows, loadedFor || screenScope(state.user), screenScope(state.user));
  paintCompletedRequests();
}

function paintCompletedRequests() {
  const box = document.getElementById("completedRequests");
  const list = document.getElementById("completedRequestsList");
  if (!box || !list) return;
  list.textContent = "";
  const visible = completedRequests.visible(screenScope(state.user));
  if (!visible.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  visible.forEach((todo) => {
    const row = document.createElement("p");
    row.className = "muted";
    const when = formatChicagoWhen(todo.completedAt) || "";
    const who = todo.completedByName || "someone";
    row.textContent = (todo.title || "Request") + " · Completed by " + who + (when ? " · " + when : "");
    list.appendChild(row);
  });
}

function rememberMyTodosFromServer(todos) {
  const incoming = Array.isArray(todos) ? todos : [];
  myTodosPending = reconcileTodoListPatches(incoming, myTodosPending);
  rememberMyTodos(incoming);
}

function notePendingMyTodo(todoId, patch) {
  const id = String(todoId || "");
  if (!id) return;
  myTodosPending[id] = mergeTodoListPatch(myTodosPending[id], patch);
}

function myTodosViewOpen() {
  const view = document.getElementById("view-mytodos");
  return !!(view && view.classList && view.classList.contains("active"));
}

function homeViewOpen() {
  const view = document.getElementById("view-home");
  return !!(view && view.classList && view.classList.contains("active"));
}

// Drop any in-flight listMyTodos that started before this edit. If To-Dos is
// open, start a fresh load so a discarded refresh cannot leave a stale status
// on screen. Unsent note drafts are restored by loadMyTodos.
function noteMyTodosEdit() {
  const discardedInFlight = myTodosLoadInFlight !== 0;
  myTodosRequest += 1;
  try { invalidateHome(); } catch (err) {}
  if (homeViewOpen()) {
    try { showHome(); } catch (err) {}
  }
  const box = document.getElementById("myTodosList");
  const action = myTodosResumeAfterEdit({
    discardedInFlight,
    viewOpen: myTodosViewOpen(),
    stillLoading: todosListStillLoading(box),
  });
  if (action !== "reload") return;
  loadMyTodos(routeFromHash(location.hash || "#/my-todos"));
}

// A save clears the screen cache. Write the edited list back immediately so
// Home → To-Dos paints the new status, due date, or notes, and drop any
// in-flight listMyTodos that started before this edit.
function rememberMyTodosAfterEdit(todos) {
  rememberMyTodos(todos);
  noteMyTodosEdit();
}

function cachedMyTodosOrMemory() {
  if (myTodosReady && Array.isArray(myTodosCache)) return myTodosCache;
  const cached = state.user ? readScreenCache(state.user, "myTodos") : null;
  if (cached && Array.isArray(cached.todos)) return cached.todos;
  return null;
}

function patchMyTodosAfterEdit(todoId, patch) {
  notePendingMyTodo(todoId, patch);
  const current = cachedMyTodosOrMemory();
  if (!current) {
    noteMyTodosEdit();
    return;
  }
  rememberMyTodosAfterEdit(patchCachedTodo(current, todoId, patch));
}

function dropMyTodoAfterEdit(todoId) {
  notePendingMyTodo(todoId, { drop: true });
  const current = cachedMyTodosOrMemory();
  if (!current) {
    noteMyTodosEdit();
    return;
  }
  rememberMyTodosAfterEdit(dropCachedTodo(current, todoId));
}

function upsertMyTodoAfterEdit(todo) {
  notePendingMyTodo(todo && todo.todoId, { todo: todo });
  const current = cachedMyTodosOrMemory();
  if (!current) {
    noteMyTodosEdit();
    return;
  }
  rememberMyTodosAfterEdit(upsertCachedTodo(current, todo));
}

function syncMyTodosCacheFromItem(todo, saved) {
  if (!todo || !todo.todoId) {
    noteMyTodosEdit();
    return;
  }
  if (!todoStillOpenOnList(todo)) {
    dropMyTodoAfterEdit(todo.todoId);
    return;
  }
  const patch = { status: todo.status };
  if (todo.cantDoReason || (saved && saved.cantDoReason)) {
    patch.cantDoReason = (saved && saved.cantDoReason) || todo.cantDoReason;
  }
  if (Array.isArray(todo.updates)) patch.updates = todo.updates;
  if (todo.dueDate != null) patch.dueDate = todo.dueDate;
  if (todo.dueState != null) patch.dueState = todo.dueState;
  if (todo.assignedTo != null) patch.assignedTo = todo.assignedTo;
  patchMyTodosAfterEdit(todo.todoId, patch);
}

function rememberMyTodoUndo(entry) {
  myTodoUndos = myTodoUndos.filter((item) => String(item.todo.todoId) !== String(entry.todo.todoId));
  myTodoUndos.push(entry);
}

function forgetMyTodoUndo(todoId) {
  const id = String(todoId || "");
  myTodoUndos = myTodoUndos.filter((item) => String(item.todo.todoId) !== id);
}

function visibleMyTodoUndos() {
  const email = state.user && state.user.email;
  const company = currentCompany();
  const stores = viewingStores();
  return myTodoUndos.filter((entry) => {
    const scoped = company === "all" ? [entry.todo] : filterToStores([entry.todo], stores);
    if (!scoped.length) return false;
    return todosForTab(scoped, myTodosTab, email).length > 0;
  });
}

function appendMyTodoUndos(box) {
  visibleMyTodoUndos().forEach((entry) => {
    box.appendChild(buildMyTodoUndoNotice(entry));
  });
}

function buildMyTodoUndoNotice(entry) {
  return buildClosedUndoNotice({
    todo: entry.todo,
    status: entry.closedStatus,
    async onUndo() {
      await api("setTodoStatus", { todoId: entry.todo.todoId, status: entry.previousStatus });
      forgetMyTodoUndo(entry.todo.todoId);
      const restored = Object.assign({}, entry.todo, { status: entry.previousStatus });
      upsertMyTodoAfterEdit(restored);
      const card = buildMyTodoCard(restored, myTodosCache);
      const notice = document.querySelector('[data-todo-closed="' + restored.todoId + '"]');
      if (notice) replaceClosedNotice(notice, card);
      else renderMyTodos(myTodosCache);
    },
  });
}

function replaceClosedNotice(notice, card) {
  if (!notice || !card) return;
  const parent = notice.parentElement;
  if (!parent) return;
  parent.insertBefore(card, notice);
  notice.remove();
}

function renderMyTodos(all) {
  const box = document.getElementById("myTodosList");
  const bar = document.getElementById("myTodosStore");
  const tabs = document.getElementById("myTodosTabs");
  const statusBar = document.getElementById("myTodosStatus");
  if (!box) return;
  myTodosCache = Array.isArray(all) ? all : [];
  const company = currentCompany();
  const stores = viewingStores();
  const scoped = company === "all" ? myTodosCache : filterToStores(myTodosCache, stores);
  const email = state.user && state.user.email;
  myTodosTab = resolveTodoTab(myTodosTab, state.user);
  myTodosStatus = resolveTodoStatusFilter(myTodosStatus);
  if (pendingTodoFocus && myTodosTab === "recurring") myTodosTab = resolveTodoTab("mine", state.user);
  if (pendingTodoFocus && !applyingTodoFocus) {
    const plan = planTodoDeepLink({
      todos: scoped,
      todoId: pendingTodoFocus,
      email,
      user: state.user,
      stores,
      storeChoice: readTodoStoreFilter(localStorage, email, stores),
      statusFilter: myTodosStatus,
    });
    if (plan.found) {
      const choiceNow = readTodoStoreFilter(localStorage, email, stores);
      if (plan.tab !== myTodosTab || plan.storeChoice !== choiceNow || plan.statusFilter !== myTodosStatus) {
        applyingTodoFocus = true;
        myTodosTab = plan.tab;
        myTodosStatus = plan.statusFilter;
        if (email) writeTodoStoreFilter(localStorage, email, plan.storeChoice, stores);
        applyingTodoFocus = false;
        renderMyTodos(all);
        return;
      }
    }
  }
  const tabList = todosForTab(scoped, myTodosTab, email);
  const choice = readTodoStoreFilter(localStorage, email, stores);
  const view = applyTodoStoreFilter(tabList, stores, choice);
  const todos = filterTodosByStatus(view.todos, myTodosStatus);
  const counts = todoTabCounts(
    applyTodoStoreFilter(scoped, stores, choice).todos,
    email,
    myRecurringCount,
  );
  if (tabs) {
    paintTodoTabs(tabs, {
      user: state.user,
      tab: myTodosTab,
      counts,
      onChange(next) {
        myTodosTab = next;
        const hash = hashForRoute({ name: "mytodos", tab: next === "mine" ? "" : next });
        if ((location.hash || "") !== hash) history.replaceState(null, "", hash);
        renderMyTodos(all);
      },
    });
  }
  if (myTodosTab === "recurring") {
    if (statusBar) statusBar.textContent = "";
    if (bar) bar.textContent = "";
    const scheduleFocus = pendingScheduleFocus;
    pendingScheduleFocus = "";
    renderRecurringTodos(box, state.user, {
      scheduleId: scheduleFocus,
      onChange(listed) {
        myRecurringCount = ((listed && listed.schedules) || []).length;
        if (tabs) {
          paintTodoTabs(tabs, {
            user: state.user,
            tab: "recurring",
            counts: todoTabCounts(applyTodoStoreFilter(scoped, stores, choice).todos, email, myRecurringCount),
            onChange(next) {
              myTodosTab = next;
              const hash = hashForRoute({ name: "mytodos", tab: next === "mine" ? "" : next });
              if ((location.hash || "") !== hash) history.replaceState(null, "", hash);
              renderMyTodos(all);
            },
          });
        }
      },
    });
    return;
  }
  if (statusBar) {
    paintTodoStatusFilter(statusBar, {
      choice: myTodosStatus,
      onChange(next) {
        myTodosStatus = next;
        renderMyTodos(all);
      },
    });
  }
  if (bar) {
    paintTodoStoreFilter(bar, {
      stores,
      choice: view.choice,
      counts: view.counts,
      onChange(next) {
        if (email) writeTodoStoreFilter(localStorage, email, next, stores);
        renderMyTodos(all);
        const button = bar.querySelector(".todo-store-btn");
        if (button) button.focus();
      },
    });
  }
  if (!todos.length) {
    const fallback = emptyTodoMessage({
      allCount: tabList.length,
      scopedCount: tabList.length,
      companyNarrowed: company !== "all",
      choice: view.choice,
      label: view.label,
    });
    box.innerHTML = "";
    if (!visibleMyTodoUndos().length) {
      box.innerHTML = '<p class="muted">' + escapeHtml(emptyTodoTabMessage(myTodosTab, fallback, tabList.length)) + "</p>";
    }
    appendMyTodoUndos(box);
    finishTodoDeepLink(box);
    return;
  }
  box.innerHTML = "";
  todos.forEach((todo) => {
    box.appendChild(buildMyTodoCard(todo, myTodosCache));
  });
  appendMyTodoUndos(box);
  finishTodoDeepLink(box);
}

function finishTodoDeepLink(box) {
  if (!pendingTodoFocus) return;
  const found = revealTodoCard(box, pendingTodoFocus);
  if (!found && box) box.insertBefore(missingFocusNotice(MISSING_TODO_MESSAGE), box.firstChild);
  pendingTodoFocus = "";
}

function placeTodoMarks(card, todo) {
  if (!card) return;
  const host = card.querySelector(".todo-card-top-main") || card;
  const oldMarks = card.querySelector(".todo-card-badges");
  const marks = todoMarksRow(todo);
  if (oldMarks && marks) oldMarks.replaceWith(marks);
  else if (oldMarks && !marks) oldMarks.remove();
  else if (!oldMarks && marks) host.appendChild(marks);
}

function buildMyTodoCard(todo, all) {
  const email = state.user && state.user.email;
  const card = document.createElement("div");
  card.className = "card todo-card";
  card.setAttribute("data-todo-id", todo.todoId);
  const assignedByYou = myTodosTab === "other" && showAssignedByYou(todo, email)
    ? ' <span class="todo-assigned-by">Assigned by you</span>'
    : "";
  const createdLine = formatTodoCreatedLine(todo);
  const dueLocked = isTodoDueDateLocked(todo);
  const dueText = formatTodoDueShort(todo.dueDate, todo.dueTime) || "No due date";

  const top = document.createElement("div");
  top.className = "todo-card-top";
  const topMain = document.createElement("div");
  topMain.className = "todo-card-top-main";
  if (todo.kind === "manual") {
    const manual = document.createElement("p");
    manual.className = "muted todo-card-source";
    manual.textContent = "Added on To-Dos";
    topMain.appendChild(manual);
  }
  const marks = todoMarksRow(todo);
  if (marks) topMain.appendChild(marks);
  const statusWrap = document.createElement("div");
  statusWrap.className = "todo-card-status";
  statusWrap.appendChild(statusMenu(todo, "todos"));
  top.append(topMain, statusWrap);
  card.appendChild(top);

  const title = document.createElement("strong");
  title.className = "todo-card-title";
  title.textContent = todo.title || "";
  card.appendChild(title);
  if (todo.details) {
    const details = document.createElement("p");
    details.className = "muted todo-details";
    details.textContent = todo.details;
    card.appendChild(details);
  }

  const meta = document.createElement("div");
  meta.className = "todo-card-meta";
  const assigned = document.createElement("p");
  assigned.className = "muted todo-card-assigned";
  assigned.innerHTML = "Assigned to: " + escapeHtml(formatTodoAssignees(todo.assignedTo)) + assignedByYou;
  if (todoCanReassign(todo) && !state.viewingAs && !(storeIpad && storeIpad.isPerson())) {
    meta.appendChild(todoAssigneeDropdown(todo, "Assigned to:", (saved) => {
      todoAssigneeChoicesCache.delete(todo.todoId);
      if (saved && Array.isArray(saved.todos)) {
        rememberMyTodosFromServer(saved.todos);
        noteMyTodosEdit();
      } else rememberMyTodosAfterEdit(myTodosCache || all);
      renderMyTodos(myTodosCache || all);
    }));
    if (assignedByYou) {
      const by = document.createElement("p");
      by.className = "muted todo-card-assigned";
      by.innerHTML = assignedByYou.trim();
      meta.appendChild(by);
    }
  } else {
    meta.appendChild(assigned);
  }
  if (createdLine) {
    const created = document.createElement("p");
    created.className = "muted todo-created";
    created.textContent = createdLine;
    meta.appendChild(created);
  }
  const due = document.createElement("div");
  due.className = "todo-card-due";
  // On a store iPad the due date and time are shown, but read-only.
  const dueEditable = todoDueDateCanEdit(todo) && !(storeIpad && storeIpad.isPerson());
  if (dueLocked) due.innerHTML = todoDueDateLockedHtml(todo, dueText, escapeHtml);
  else if (!dueEditable) due.innerHTML = '<p class="muted todo-due-label">Due: ' + escapeHtml(dueText) + "</p>";
  if (dueEditable) {
    // "Due:" sits on the same line as the editable date.
    due.classList.add("todo-card-due-inline");
    const dueLabel = document.createElement("span");
    dueLabel.className = "muted todo-due-label";
    dueLabel.textContent = "Due:";
    due.appendChild(dueLabel);
    due.appendChild(todoDueDateEditor(todo));
  }
  meta.appendChild(due);

  const statusNote = document.createElement("p");
  statusNote.id = "status-" + todo.todoId;
  statusNote.className = "muted todo-card-status-note";

  const actions = document.createElement("div");
  actions.className = "todo-card-actions";
  if (todo.kind === "audit" && todo.templateId) {
    const start = document.createElement("button");
    start.type = "button";
    start.textContent = "Start audit";
    start.addEventListener("click", () => startScheduledAudit(todo.templateId, todo.store));
    actions.appendChild(start);
  }
  if (todo.kind === "cert_report" && todo.builderLink) {
    const openQuestion = document.createElement("a");
    openQuestion.className = "button secondary";
    openQuestion.href = todo.builderLink;
    openQuestion.textContent = "Open question";
    actions.appendChild(openQuestion);
  }
  appendRecordDelete(actions, state.user, {
    kind: "todo",
    label: todo.title || "this task",
    alsoReport: todo.kind === "cert_report",
    action: "deleteTodo",
    payload: { todoId: todo.todoId },
  }, () => {
    dropMyTodoAfterEdit(todo.todoId);
    renderMyTodos(myTodosCache);
  });
  String(todo.mediaUrls || "").split("|").filter(Boolean).forEach((key) => {
    const open = document.createElement("button");
    open.type = "button";
    open.className = "secondary";
    open.textContent = "View file";
    open.addEventListener("click", async () => {
      try {
        const signed = await api("signMediaRead", { keys: [key] });
        const url = signed.files && signed.files[0] && signed.files[0].url;
        if (url) window.open(url, "_blank", "noopener");
      } catch (err) {
        setStatus("status-" + todo.todoId, err.message, true);
      }
    });
    actions.appendChild(open);
  });
  if (actions.childNodes.length) meta.appendChild(actions);
  card.appendChild(meta);
  card.appendChild(statusNote);
  if (shouldShowTodoUpdates(todo, state.user, state.viewingAs)) {
    const updates = renderTodoUpdates(todo, {
      canPost: canPostTodoUpdate(todo, state.user, state.viewingAs),
      async onPost(text) {
        const saved = await api("addTodoUpdate", { todoId: todo.todoId, text });
        todo.updates = (todo.updates || []).concat(saved.update ? [saved.update] : []);
        patchMyTodosAfterEdit(todo.todoId, { updates: todo.updates });
        renderMyTodos(myTodosCache);
      },
    });
    if (updates) card.appendChild(updates);
  }
  return card;
}

let todoCreateFormData = null;
let todoCreateOpenId = 0;

function todoCreateModal() {
  return document.getElementById("todoCreateModal");
}

function closeTodoCreateModal() {
  const modal = todoCreateModal();
  const form = document.getElementById("todoCreateForm");
  if (form) {
    closeTodoCreateStorePicker(form);
    closeTodoCreatePeoplePicker(form);
  }
  if (!modal) return;
  modal.hidden = true;
}

async function openTodoCreateModal() {
  if (!canCreateStandaloneTodo(state.user)) return;
  const modal = todoCreateModal();
  const form = document.getElementById("todoCreateForm");
  const status = document.getElementById("todoCreateStatus");
  if (!modal || !form) return;
  const openId = ++todoCreateOpenId;
  resetTodoCreateForm(form);
  paintTodoCreateForm(form, {
    user: state.user,
    stores: storesForTodoCreate(state.user, viewingStores()),
    assigneesByStore: {},
    templates: [],
  });
  if (status) {
    status.textContent = "Loading…";
    status.className = "muted";
  }
  modal.hidden = false;
  const title = document.getElementById("todoCreateTitleInput");
  if (title && title.focus) title.focus();
  try {
    const payload = await api("listTodoCreateForm");
    if (openId !== todoCreateOpenId || modal.hidden) return;
    const draft = captureTodoCreateDraft(form);
    const stores = storesForTodoCreate(state.user, payload.stores || viewingStores());
    todoCreateFormData = {
      stores,
      assigneesByStore: payload.assigneesByStore || {},
    };
    paintTodoCreateForm(form, {
      user: state.user,
      stores,
      assigneesByStore: todoCreateFormData.assigneesByStore,
      templates: payload.templates || [],
      preserve: true,
    });
    restoreTodoCreateDraft(form, draft);
    if (status) status.textContent = stores.length ? "" : "Your account cannot add a to-do at any store.";
  } catch (err) {
    if (openId !== todoCreateOpenId) return;
    if (status) {
      status.textContent = err.message;
      status.className = "error";
    }
  }
}

async function submitTodoCreate(event) {
  event.preventDefault();
  const form = document.getElementById("todoCreateForm");
  const status = document.getElementById("todoCreateStatus");
  const button = document.getElementById("todoCreateSave");
  const fields = readTodoCreateForm(form);
  if (fields.kind !== "audit" && !fields.title) {
    if (status) {
      status.textContent = "A task title is required.";
      status.className = "error";
    }
    return;
  }
  if (fields.kind === "audit" && !fields.templateId) {
    if (status) {
      status.textContent = "Pick a checklist.";
      status.className = "error";
    }
    return;
  }
  if (!fields.stores.length) {
    if (status) {
      status.textContent = "Pick at least one store.";
      status.className = "error";
    }
    return;
  }
  if (button) button.disabled = true;
  if (status) {
    status.textContent = "Creating…";
    status.className = "muted";
  }
  try {
    const notice = document.getElementById("myTodosNotice");
    if (fields.createsSchedule) {
      const saved = await api("saveSchedule", schedulePayloadFromTodoCreate(fields));
      const generated = await api("generateSchedules");
      closeTodoCreateModal();
      myTodosTab = "recurring";
      myRecurringCount = (saved.schedules || []).length;
      const created = Number(generated.created) || 0;
      let message = "Saved repeating work";
      if (fields.title) message += " “" + fields.title + "”";
      message += ".";
      if (created) message += " Created " + created + " item" + (created === 1 ? "" : "s") + " that " + (created === 1 ? "is" : "are") + " due.";
      if (notice) {
        notice.hidden = false;
        notice.textContent = message;
        notice.className = "muted";
      }
      const hash = hashForRoute({ name: "mytodos", tab: "recurring" });
      if ((location.hash || "") !== hash) history.replaceState(null, "", hash);
      await loadMyTodos({ tab: "recurring" });
      return;
    }
    const payload = await api("createStandaloneTodo", fields);
    closeTodoCreateModal();
    const createdCount = Number(payload.count) || ((payload.created && payload.created.length) || 1);
    let message = createdCount > 1
      ? "Created " + createdCount + " to-dos for “" + fields.title + "”."
      : "Created “" + (payload.todo && payload.todo.title ? payload.todo.title : fields.title) + "”.";
    if (payload.todo && payload.todo.assignedTo && createdCount === 1) {
      message += " Assigned to " + formatTodoAssignees(payload.todo.assignedTo) + ".";
    }
    if (payload.emailMessage) message += " " + payload.emailMessage;
    if (notice) {
      notice.hidden = false;
      notice.textContent = message;
      notice.className = payload.emailStatus === "failed" || payload.emailStatus === "partial" ? "error" : "muted";
    }
    if (payload.todos) {
      const email = state.user && state.user.email;
      if (payload.todo && canSeeOtherTodos(state.user) && !isMineTodo(payload.todo, email)) {
        myTodosTab = "other";
      }
      rememberMyTodosFromServer(payload.todos);
      noteMyTodosEdit();
      renderMyTodos(myTodosCache);
    } else await loadMyTodos();
  } catch (err) {
    if (status) {
      status.textContent = err.message;
      status.className = "error";
    }
  } finally {
    if (button) button.disabled = false;
  }
}

let todoDueConfirm = null;
let todoDueConfirmBusy = false;

function todoDueConfirmController() {
  if (!todoDueConfirm) {
    todoDueConfirm = createTodoDueDateConfirmController(document.getElementById("todoDueConfirmModal"));
  }
  return todoDueConfirm;
}

function bindTodoDueDateConfirm() {
  const modal = document.getElementById("todoDueConfirmModal");
  const yes = document.getElementById("todoDueConfirmYes");
  const cancel = document.getElementById("todoDueConfirmCancel");
  const confirm = todoDueConfirmController();
  if (yes) yes.addEventListener("click", () => confirm.accept());
  if (cancel) cancel.addEventListener("click", () => confirm.cancel());
  if (modal) {
    modal.addEventListener("click", (event) => {
      if (event.target === modal) confirm.cancel();
    });
  }
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !confirm.isOpen()) return;
    confirm.cancel();
  });
}

// On an existing to-do, "Assigned to" is the same people dropdown as the new
// to-do form, for anyone who can change that to-do. Changes save when the
// dropdown closes, and each change is recorded in the to-do's Updates.
const todoAssigneeChoicesCache = new Map();

function todoAssigneeEmailsOf(todo) {
  return String((todo && todo.assignedTo) || "").split(/[,|]/).map((x) => x.trim()).filter(Boolean);
}

function todoAssigneeDropdown(todo, label, onSaved) {
  const wrap = document.createElement("div");
  wrap.className = "todo-assigned-edit";
  const caption = document.createElement("span");
  caption.className = "muted todo-assigned-label";
  caption.textContent = label;
  const picker = document.createElement("span");
  picker.className = "todo-people-picker todo-assignee-picker";
  picker.setAttribute("role", "group");
  picker.setAttribute("aria-label", "Assigned to");
  const note = document.createElement("p");
  note.className = "muted todo-assigned-note";
  note.setAttribute("role", "status");
  note.hidden = true;
  wrap.append(caption, picker, note);

  const current = todoAssigneeEmailsOf(todo);
  let savedKey = current.map((e) => e.toLowerCase()).sort().join(",");
  let loaded = false;
  let saving = false;

  function say(text, bad) {
    note.textContent = text || "";
    note.className = (bad ? "error" : "muted") + " todo-assigned-note";
    note.hidden = !text;
  }

  // Until the choices load, show the current assignees by email, as the card did before.
  const placeholderPeople = current.map((email) => ({ email, name: email }));
  let control = null;

  async function saveIfChanged() {
    if (!control || saving) return;
    const picked = control.selected();
    const key = picked.map((e) => e.toLowerCase()).sort().join(",");
    if (key === savedKey) return;
    saving = true;
    say("Saving…");
    try {
      const saved = await api("reassignTodo", { todoId: todo.todoId, assignees: picked });
      savedKey = String(saved.assignedTo || "").split(/[,|]/).map((x) => x.trim().toLowerCase()).filter(Boolean).sort().join(",");
      todo.assignedTo = saved.assignedTo;
      patchMyTodosAfterEdit(todo.todoId, { assignedTo: todo.assignedTo });
      say("");
      if (onSaved) onSaved(saved);
    } catch (err) {
      say(err.message || "Could not change who this to-do is assigned to.", true);
      control.setPeople(control._people || placeholderPeople, todoAssigneeEmailsOf(todo));
    } finally {
      saving = false;
    }
  }

  async function loadChoices() {
    if (loaded) return;
    loaded = true;
    try {
      let choices = todoAssigneeChoicesCache.get(todo.todoId);
      if (!choices) {
        choices = await api("listTodoReassignChoices", { todoId: todo.todoId });
        todoAssigneeChoicesCache.set(todo.todoId, choices);
      }
      const people = (choices.people || []).slice();
      const known = new Set(people.map((p) => String(p.email || "").toLowerCase()));
      current.forEach((email) => { if (!known.has(email.toLowerCase())) people.push({ email, name: email }); });
      control._people = people;
      control.setPeople(people, todoAssigneeEmailsOf(todo));
    } catch (err) {
      loaded = false;
      say(err.message || "Could not load people.", true);
    }
  }

  control = mountTodoAssigneePicker(picker, {
    people: placeholderPeople,
    selected: current,
    onClose() { saveIfChanged(); },
  });
  // Load the people right away so the closed dropdown shows names, not emails.
  loadChoices();
  if (state.viewingAs) {
    const trigger = picker.querySelector(".todo-people-trigger");
    if (trigger) trigger.disabled = true;
  }
  return wrap;
}

function todoCanReassign(todo) {
  return !!(todo && todo.todoId !== "" && todo.canReassign === true);
}

function todoDueDateEditor(todo) {
  const wrap = document.createElement("div");
  wrap.className = "todo-due-edit";
  const input = document.createElement("input");
  input.type = "date";
  input.id = "due-" + todo.todoId;
  input.value = dateInputValue(todo.dueDate);
  input.setAttribute("aria-label", "Due date");
  const timeInput = document.createElement("input");
  timeInput.type = "time";
  timeInput.id = "due-time-" + todo.todoId;
  timeInput.value = effectiveTodoDueTime(todo.dueTime);
  timeInput.setAttribute("aria-label", "Due time");
  if (!canSaveTodoDueDate(todo, state.viewingAs)) {
    input.disabled = true;
    timeInput.disabled = true;
  } else {
    input.addEventListener("change", () => {
      onTodoDueDatePicked(todo, input);
    });
    timeInput.addEventListener("change", () => {
      if (!timeInput.value) {
        timeInput.value = effectiveTodoDueTime(todo.dueTime);
        return;
      }
      saveDueDate(todo, dateInputValue(todo.dueDate), input, timeInput.value);
    });
  }
  wrap.append(input, timeInput);
  return wrap;
}

function refreshTodoDueOnCard(todo) {
  const card = document.querySelector('#myTodosList [data-todo-id="' + todo.todoId + '"]');
  if (!card) return;
  const dueText = formatTodoDueShort(todo.dueDate, todo.dueTime) || "No due date";
  const label = card.querySelector(".todo-due-label");
  if (label) label.textContent = "Due: " + dueText;
  const input = card.querySelector("#due-" + todo.todoId);
  if (input) input.value = dateInputValue(todo.dueDate);
  const timeInput = card.querySelector("#due-time-" + todo.todoId);
  if (timeInput) timeInput.value = effectiveTodoDueTime(todo.dueTime);
  placeTodoMarks(card, todo);
}

function applyTodoDueDateInPlace(todo, dueDate, dueTime) {
  applyTodoDueDate(todo, dueDate, undefined, dueTime);
  patchMyTodosAfterEdit(todo.todoId, { dueDate: todo.dueDate, dueTime: todo.dueTime, dueState: todo.dueState });
  refreshTodoDueOnCard(todo);
  const visible = refreshMyTodosChrome();
  const stillShown = visible.some((row) => String(row.todoId) === String(todo.todoId));
  if (!stillShown) {
    const card = document.querySelector('#myTodosList [data-todo-id="' + todo.todoId + '"]');
    if (card) card.remove();
    showMyTodosEmptyIfNeeded(visible);
  }
}

async function onTodoDueDatePicked(todo, input) {
  if (!input) return;
  const decision = todoDueDateChangeDecision(todo, input.value, state.viewingAs);
  if (decision.action === "ignore") {
    input.value = decision.previous;
    return;
  }
  if (decision.action === "reset") {
    input.value = decision.previous;
    if (decision.reason === "empty") setStatus("status-" + todo.todoId, "Pick a due date.", true);
    else if (decision.reason === "view-as") noteViewAsBlocked();
    else setStatus("status-" + todo.todoId, "This To-Do's due date is locked and cannot be edited.", true);
    return;
  }
  if (todoDueConfirmBusy) {
    input.value = decision.previous;
    return;
  }
  todoDueConfirmBusy = true;
  try {
    const accepted = await todoDueConfirmController().ask(decision.previous, decision.next);
    if (!accepted) {
      input.value = decision.previous;
      return;
    }
    await saveDueDate(todo, decision.next, input);
  } finally {
    todoDueConfirmBusy = false;
  }
}

function bindTodoCreate() {
  const add = document.getElementById("addTodoBtn");
  const form = document.getElementById("todoCreateForm");
  const cancel = document.getElementById("todoCreateCancel");
  const modal = todoCreateModal();
  if (add) add.addEventListener("click", () => openTodoCreateModal());
  if (form) form.addEventListener("submit", submitTodoCreate);
  if (cancel) cancel.addEventListener("click", () => closeTodoCreateModal());
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !modal || modal.hidden) return;
    if (form && isTodoCreateStorePickerOpen(form)) {
      closeTodoCreateStorePicker(form);
      return;
    }
    if (form && isTodoCreatePeoplePickerOpen(form)) {
      closeTodoCreatePeoplePicker(form);
      return;
    }
    closeTodoCreateModal();
  });
  if (form) {
    bindTodoCreatePeoplePicker(form);
    bindTodoCreateStorePicker(form);
    bindTodoCreateRepeat(form);
  }
  if (modal) {
    modal.addEventListener("click", (event) => {
      if (event.target === modal) closeTodoCreateModal();
    });
  }
}

async function saveDueDate(todo, dueDate, input, dueTime) {
  const todoId = todo && todo.todoId;
  const field = input || document.getElementById("due-" + todoId);
  const timeField = document.getElementById("due-time-" + todoId);
  const nextTime = dueTime || (timeField && timeField.value) || effectiveTodoDueTime(todo && todo.dueTime);
  if (!canSaveTodoDueDate(todo, state.viewingAs)) {
    if (field) field.value = dateInputValue(todo && todo.dueDate);
    if (timeField) timeField.value = effectiveTodoDueTime(todo && todo.dueTime);
    if (state.viewingAs) noteViewAsBlocked();
    else setStatus("status-" + todoId, "This To-Do's due date is locked and cannot be edited.", true);
    return false;
  }
  setStatus("status-" + todoId, "Saving…");
  try {
    const saved = await api("updateTodoDueDate", { todoId, dueDate, dueTime: nextTime });
    applyTodoDueDateInPlace(todo, (saved && saved.dueDate) || dueDate, (saved && saved.dueTime) || nextTime);
    setStatus("status-" + todoId, "Due date updated.");
    return true;
  } catch (err) {
    if (field) field.value = dateInputValue(todo && todo.dueDate);
    if (timeField) timeField.value = effectiveTodoDueTime(todo && todo.dueTime);
    setStatus("status-" + todoId, err.message, true);
    return false;
  }
}

async function completeTodo(todoId) {
  setStatus("status-" + todoId, "Updating…");
  try {
    await api("markTodoDone", { todoId });
    await loadMyTodos();
  } catch (err) {
    setStatus("status-" + todoId, err.message, true);
  }
}

let pastDueReport = null;
let pastDueFilters = null;
let pastDueOpenPanel = "";
let pastDueExportPayload = null;
let pastDueSheetBusy = false;
let pastDueViews = [];
let pastDueSaveOpen = false;
let pastDueSaveDraft = "";

function forgetPastDueTodo(todoId) {
  if (!pastDueReport) return;
  const id = String(todoId || "");
  const keep = (row) => String(row && row.todoId || "") !== id;
  const groups = Array.isArray(pastDueReport.groups)
    ? pastDueReport.groups.map((group) => {
      const items = (group.items || []).filter(keep);
      return Object.assign({}, group, { items, count: items.length });
    }).filter((group) => group.items.length)
    : pastDueReport.groups;
  pastDueReport = Object.assign({}, pastDueReport, {
    items: Array.isArray(pastDueReport.items) ? pastDueReport.items.filter(keep) : pastDueReport.items,
    groups,
  });
}

function showTodoStatusError(todo, err) {
  const message = (err && err.message) || "Could not update that status.";
  const note = document.getElementById("status-" + (todo && todo.todoId));
  if (note) {
    note.textContent = message;
    note.className = "error";
    return;
  }
  window.alert(message);
}

function clearTodoStatusNote(todo) {
  const note = document.getElementById("status-" + (todo && todo.todoId));
  if (!note) return;
  note.textContent = "";
  note.className = "muted";
}

function refreshMyTodosChrome() {
  const bar = document.getElementById("myTodosStore");
  const tabs = document.getElementById("myTodosTabs");
  const statusBar = document.getElementById("myTodosStatus");
  const company = currentCompany();
  const stores = viewingStores();
  const scoped = company === "all" ? myTodosCache : filterToStores(myTodosCache, stores);
  const email = state.user && state.user.email;
  myTodosTab = resolveTodoTab(myTodosTab, state.user);
  myTodosStatus = resolveTodoStatusFilter(myTodosStatus);
  const tabList = todosForTab(scoped, myTodosTab, email);
  const choice = readTodoStoreFilter(localStorage, email, stores);
  const view = applyTodoStoreFilter(tabList, stores, choice);
  const counts = todoTabCounts(
    applyTodoStoreFilter(scoped, stores, choice).todos,
    email,
    myRecurringCount,
  );
  if (tabs) {
    paintTodoTabs(tabs, {
      user: state.user,
      tab: myTodosTab,
      counts,
      onChange(next) {
        myTodosTab = next;
        const hash = hashForRoute({ name: "mytodos", tab: next === "mine" ? "" : next });
        if ((location.hash || "") !== hash) history.replaceState(null, "", hash);
        renderMyTodos(myTodosCache);
      },
    });
  }
  if (statusBar) {
    paintTodoStatusFilter(statusBar, {
      choice: myTodosStatus,
      onChange(next) {
        myTodosStatus = next;
        renderMyTodos(myTodosCache);
      },
    });
  }
  if (bar) {
    paintTodoStoreFilter(bar, {
      stores,
      choice: view.choice,
      counts: view.counts,
      onChange(next) {
        if (email) writeTodoStoreFilter(localStorage, email, next, stores);
        renderMyTodos(myTodosCache);
        const button = bar.querySelector(".todo-store-btn");
        if (button) button.focus();
      },
    });
  }
  return filterTodosByStatus(view.todos, myTodosStatus);
}

function showMyTodosEmptyIfNeeded(visible) {
  const box = document.getElementById("myTodosList");
  if (!box || (visible && visible.length)) return;
  if (visibleMyTodoUndos().length) {
    if (!box.querySelector(".todo-closed-notice")) appendMyTodoUndos(box);
    return;
  }
  const company = currentCompany();
  const stores = viewingStores();
  const scoped = company === "all" ? myTodosCache : filterToStores(myTodosCache, stores);
  const email = state.user && state.user.email;
  const tabList = todosForTab(scoped, myTodosTab, email);
  const choice = readTodoStoreFilter(localStorage, email, stores);
  const view = applyTodoStoreFilter(tabList, stores, choice);
  const fallback = emptyTodoMessage({
    allCount: tabList.length,
    scopedCount: tabList.length,
    companyNarrowed: company !== "all",
    choice: view.choice,
    label: view.label,
  });
  box.innerHTML = '<p class="muted">' + escapeHtml(emptyTodoTabMessage(myTodosTab, fallback, tabList.length)) + "</p>";
}

function applyMyTodoStatusInPlace(todo, previousStatus, saved) {
  clearTodoStatusNote(todo);
  if (saved && saved.cantDoReason) todo.cantDoReason = saved.cantDoReason;
  if (saved && saved.update) todo.updates = (todo.updates || []).concat([saved.update]);
  if (!todoStillOpenOnList(todo)) {
    const previous = previousStatus || "todo";
    rememberMyTodoUndo({
      todo: Object.assign({}, todo, { status: previous }),
      previousStatus: previous,
      closedStatus: normalizeTodoStatus(todo.status),
    });
    dropMyTodoAfterEdit(todo.todoId);
    const card = document.querySelector('#myTodosList [data-todo-id="' + todo.todoId + '"]');
    if (card) replaceClosedNotice(card, buildMyTodoUndoNotice(myTodoUndos[myTodoUndos.length - 1]));
    refreshMyTodosChrome();
    return;
  }
  syncMyTodosCacheFromItem(todo, saved);
  const visible = refreshMyTodosChrome();
  const stillShown = visible.some((row) => String(row.todoId) === String(todo.todoId));
  if (!stillShown) {
    const card = document.querySelector('#myTodosList [data-todo-id="' + todo.todoId + '"]');
    if (card) card.remove();
    showMyTodosEmptyIfNeeded(visible);
  }
}

function pastDueCompanyNote() {
  const store = reportsRouteStore();
  if (store) return "Showing " + store + ". ";
  const company = currentCompany();
  return company === "all" ? "" : ("Showing " + companyLabel(company) + ". ");
}

function refreshPastDueExportPayload() {
  pastDueExportPayload = buildReportsExport(pastDueReport || {}, pastDueFilters, reportsExportOptions());
}

function showPastDueEmptyState() {
  const box = document.getElementById("pastDueBox");
  if (!box) return;
  box.innerHTML = "";
  if (pastDueUndos.length) {
    appendPastDueUndos(box);
    return;
  }
  const empty = document.createElement("div");
  empty.className = "card past-due-empty";
  const title = document.createElement("strong");
  title.textContent = "No results";
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "No results – try different filters.";
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "secondary";
  reset.textContent = "Remove all filters";
  reset.addEventListener("click", () => changePastDueFilters(DEFAULT_PAST_DUE_FILTERS));
  empty.append(title, note, reset);
  box.appendChild(empty);
}

function applyPastDueStatusInPlace(todo, previousStatus, saved) {
  clearTodoStatusNote(todo);
  if (saved && saved.cantDoReason) todo.cantDoReason = saved.cantDoReason;
  if (saved && saved.update) todo.updates = (todo.updates || []).concat([saved.update]);
  applyPastDueItemStatus(pastDueReport, todo && todo.todoId, todo && todo.status);
  syncMyTodosCacheFromItem(todo, saved);
  const today = (pastDueReport && pastDueReport.today) || "";
  const row = document.querySelector('#pastDueBox [data-todo-id="' + (todo && todo.todoId) + '"]');
  if (!pastDueItemMatchesFilters(todo, pastDueFilters, today)) {
    const closed = todoLeavesActiveList(todo && todo.status);
    if (closed && row) {
      const previous = previousStatus || "todo";
      const snapshot = Object.assign({}, todo, {
        status: todo.status,
        cantDoReason: (saved && saved.cantDoReason) || todo.cantDoReason || "",
      });
      rememberPastDueUndo({ todo: snapshot, previousStatus: previous, closedStatus: normalizeTodoStatus(todo.status) });
      markPastDueTodoStatus(todo.todoId, todo.status, snapshot);
      replaceClosedNotice(row, buildPastDueUndoNotice(pastDueUndos[pastDueUndos.length - 1]));
    } else {
      dropPastDueItem(pastDueReport, todo && todo.todoId);
      if (row) {
        const card = row.parentElement;
        row.remove();
        if (card) {
          const remaining = card.querySelectorAll(".past-due-item");
          const count = card.querySelector(".past-due-group-count");
          if (!remaining.length) card.remove();
          else if (count) count.textContent = remaining.length + " task" + (remaining.length === 1 ? "" : "s");
        }
      }
    }
    const box = document.getElementById("pastDueBox");
    if (box && !box.querySelector(".past-due-item") && !box.querySelector(".todo-closed-notice")) showPastDueEmptyState();
  }
  const report = pastDueReport || {};
  const company = currentCompany();
  const sourceItems = reportsSourceItems(report);
  const items = filterPastDueItems(sourceItems, pastDueFilters, today);
  setStatus("pastDueAuth", pastDueResultSummary(items.length, today, report.timezone, pastDueCompanyNote()));
  refreshPastDueExportPayload();
}

function statusMenu(todo, page) {
  const control = createTodoStatusControl(todo, {
    async saveStatus(todoId, status, item, extra) {
      const payload = { todoId, status };
      if (extra && extra.comment) payload.comment = extra.comment;
      const saved = await api("setTodoStatus", payload);
      control._lastSaved = saved;
      return saved;
    },
    requestCantDo(item, previous, wrap) {
      const host = (wrap && wrap.closest && (wrap.closest(".card") || wrap.closest(".past-due-item"))) || (wrap && wrap.parentElement);
      openCantDoPrompt(host, {
        todo: item,
        async onConfirm(comment) {
          await wrap.chooseStatus("cant_do", { confirmed: true, comment });
        },
      });
    },
    onSaving(item, next) {
      clearTodoStatusNote(item);
      // Write the new status into memory and the screen cache before the save
      // returns, so Home → To-Dos cannot paint the pre-edit copy.
      syncMyTodosCacheFromItem(Object.assign({}, item, { status: next }));
    },
    onApplied(item, next, previous) {
      const saved = control._lastSaved;
      if (page === "pastdue") applyPastDueStatusInPlace(item, previous, saved);
      else applyMyTodoStatusInPlace(item, previous, saved);
    },
    onError(err, item) {
      showTodoStatusError(item, err);
      const id = String((item && item.todoId) || "");
      if (id) delete myTodosPending[id];
      if (item && todoStillOpenOnList(item)) upsertMyTodoAfterEdit(item);
      else if (item && item.todoId) dropMyTodoAfterEdit(item.todoId);
    },
  });
  return control;
}

function pastDueItems(report) {
  if (report && Array.isArray(report.items)) return report.items;
  const items = [];
  ((report && report.groups) || []).forEach((group) => {
    (group.items || []).forEach((item) => {
      items.push(Object.assign({}, item, {
        status: "todo",
        assignedTo: group.email || "",
        email: group.email || "",
        displayName: group.displayName || "",
        unassigned: !!group.unassigned,
        inactiveUser: !!group.inactiveUser,
        daysFromToday: item.daysOverdue ? -Number(item.daysOverdue) : null,
      }));
    });
  });
  return items;
}

function rememberPastDueFilters() {
  if (!state.user) return;
  savePastDueFilters(localStorage, pastDueFiltersEmail(), pastDueFilters);
}

function changePastDueFilters(next) {
  const open = document.querySelector("#pastDueFilters details[open]");
  if (open) pastDueOpenPanel = open.dataset.panel || "";
  pastDueFilters = cloneFilters(next);
  rememberPastDueFilters();
  renderPastDuePage();
}

function viewingPastDueAsOther() {
  return !!state.viewingAs;
}

function blockPastDueViewAsWrite() {
  if (!viewingPastDueAsOther()) return false;
  noteViewAsBlocked();
  return true;
}

function pastDueFiltersEmail() {
  return String((state.user && state.user.email) || "");
}

async function loadPastDue() {
  paintReportsHeader(state.user);
  // Repeat visits draw the last report right away and refresh quietly.
  let pastDuePainted = false;
  const cachedReport = readScreenCache(state.user, "pastDue");
  if (cachedReport && cachedReport.report) {
    try {
      pastDueReport = cachedReport.report;
      pastDueViews = Array.isArray(cachedReport.views) ? cachedReport.views : [];
      pastDueFilters = loadPastDueFilters(localStorage, pastDueFiltersEmail());
      pastDueUndos = [];
      renderPastDuePage();
      pastDuePainted = true;
    } catch (err) { pastDuePainted = false; }
  }
  if (!pastDuePainted) {
    setStatus("pastDueAuth", "Loading Reports…");
    const box = document.getElementById("pastDueBox");
    if (box) box.innerHTML = skeletonHtml("Loading Reports…", 3);
    if (!pastDueFiltersPanelVisible()) renderPastDueFilters(pastDueReport || {}, 0);
  }
  try {
    const results = await apiBatch([
      { action: "getPastDueReport" },
      { action: "listReportViews" },
    ]);
    pastDueReport = batchResult(results[0]);
    const listed = results[1];
    if (listed && listed.ok !== false && Array.isArray(listed.views)) pastDueViews = listed.views;
    else if (!Array.isArray(pastDueViews)) pastDueViews = [];
    pastDueFilters = loadPastDueFilters(localStorage, pastDueFiltersEmail());
    pastDueUndos = [];
    writeScreenCache(state.user, "pastDue", { report: pastDueReport, views: pastDueViews });
    const reportRoot = document.getElementById("view-pastdue");
    const unchanged = !!(pastDuePainted && (focusedControl(reportRoot) || (cachedReport && sameJson(cachedReport.report, pastDueReport) && sameJson(cachedReport.views, pastDueViews))));
    if (!unchanged || !pastDueFiltersPanelVisible()) {
      renderPastDuePage();
    }
  } catch (err) {
    if (pastDuePainted && pastDueFiltersPanelVisible()) return;
    if (pastDueReport) {
      renderPastDuePage();
      return;
    }
    setStatus("pastDueAuth", err.message, true);
  }
}

function applySavedReportView(view) {
  const report = pastDueReport || {};
  const next = applySavedViewFilters(view && view.filters, (report && report.people) || []);
  if (next.store && state.user) {
    writeCompany(localStorage, state.user.email, next.store, accountStores());
    refreshTheme();
    paintAccount();
  }
  changePastDueFilters(next);
}

async function saveCurrentReportView() {
  if (blockPastDueViewAsWrite()) return;
  const name = String(pastDueSaveDraft || "").trim();
  if (!name) return;
  try {
    const saved = await api("saveReportView", {
      name,
      filters: serializeSavedViewFilters(pastDueFilters, currentCompany()),
    });
    pastDueViews = Array.isArray(saved.views) ? saved.views : pastDueViews;
    pastDueSaveOpen = false;
    pastDueSaveDraft = "";
    renderPastDuePage();
  } catch (err) {
    window.alert(err.message || "Could not save that view.");
  }
}

async function deleteSavedReportView(view) {
  if (blockPastDueViewAsWrite()) return;
  const name = (view && view.name) || "this view";
  if (!window.confirm('Delete saved view "' + name + '"?')) return;
  try {
    const deleted = await api("deleteReportView", { id: view.id });
    pastDueViews = Array.isArray(deleted.views) ? deleted.views : pastDueViews.filter((item) => item.id !== view.id);
    renderPastDuePage();
  } catch (err) {
    window.alert(err.message || "Could not delete that view.");
  }
}

function activeSavedReportViewName() {
  const filters = pastDueFilters || cloneFilters(DEFAULT_PAST_DUE_FILTERS);
  const match = (pastDueViews || []).find((view) => savedViewMatches(view, filters, currentCompany()));
  return match && match.name ? String(match.name) : "";
}

function reportsExportOptions() {
  const company = currentCompany();
  const store = reportsRouteStore();
  return {
    company,
    store,
    stores: reportsVisibleStores(),
    storeLabel: store || (company === "all" ? "" : companyLabel(company)),
    savedViewName: activeSavedReportViewName(),
  };
}

function renderPastDuePage() {
  const report = pastDueReport || {};
  const today = report.today || "";
  const company = currentCompany();
  const sourceItems = reportsSourceItems(report);
  const items = filterPastDueItems(sourceItems, pastDueFilters, today);
  const groups = groupPastDueItems(items);
  pastDueExportPayload = buildReportsExport(report, pastDueFilters, reportsExportOptions());
  renderPastDueFilters(report, items.length);
  const storeNote = reportsRouteStore() ? ("Showing " + reportsRouteStore() + ". ") : "";
  const companyNote = storeNote || (company === "all" ? "" : ("Showing " + companyLabel(company) + ". "));
  setStatus("pastDueAuth", companyNote + "As of " + (today || "") + " (" + (report.timezone || "America/Chicago") + "). " +
    items.length + " result" + (items.length === 1 ? "" : "s") + ".");
  const box = document.getElementById("pastDueBox");
  if (!groups.length) {
    box.innerHTML = "";
    if (!pastDueUndos.length) {
      const empty = document.createElement("div");
      empty.className = "card past-due-empty";
      const title = document.createElement("strong");
      title.textContent = "No results";
      const note = document.createElement("p");
      note.className = "muted";
      note.textContent = "No results – try different filters.";
      const reset = document.createElement("button");
      reset.type = "button";
      reset.className = "secondary";
      reset.textContent = "Remove all filters";
      reset.addEventListener("click", () => changePastDueFilters(DEFAULT_PAST_DUE_FILTERS));
      empty.append(title, note, reset);
      box.appendChild(empty);
    }
    appendPastDueUndos(box);
    return;
  }
  box.innerHTML = "";
  groups.forEach((group) => {
    const card = document.createElement("div");
    card.className = "card";
    const heading = document.createElement("strong");
    heading.textContent = group.unassigned ? "Unassigned" : (group.displayName || group.email || "Unassigned");
    card.appendChild(heading);
    if (group.email && !group.unassigned) {
      const email = document.createElement("span");
      email.className = "muted";
      email.textContent = " (" + group.email + ")";
      card.appendChild(email);
    }
    if (group.inactiveUser) {
      const inactive = document.createElement("span");
      inactive.className = "muted";
      inactive.textContent = " · inactive user";
      card.appendChild(inactive);
    }
    const count = document.createElement("p");
    count.className = "muted past-due-group-count";
    count.textContent = group.count + " task" + (group.count === 1 ? "" : "s");
    card.appendChild(count);
    (group.items || []).forEach((item) => {
      card.appendChild(buildPastDueItemRow(item));
    });
    box.appendChild(card);
  });
  appendPastDueUndos(box);
}

function pastDueStatusLeaves(item, nextStatus) {
  const today = (pastDueReport && pastDueReport.today) || "";
  const next = Object.assign({}, item, { status: nextStatus });
  return filterPastDueItems([next], pastDueFilters, today).length === 0;
}

function markPastDueTodoStatus(todoId, status, extra) {
  if (!pastDueReport || !Array.isArray(pastDueReport.items)) return;
  pastDueReport = Object.assign({}, pastDueReport, {
    items: pastDueReport.items.map((item) => {
      if (String(item.todoId) !== String(todoId)) return item;
      return Object.assign({}, item, extra || {}, { status });
    }),
  });
}

function rememberPastDueUndo(entry) {
  pastDueUndos = pastDueUndos.filter((item) => String(item.todo.todoId) !== String(entry.todo.todoId));
  pastDueUndos.push(entry);
}

function forgetPastDueUndo(todoId) {
  const id = String(todoId || "");
  pastDueUndos = pastDueUndos.filter((item) => String(item.todo.todoId) !== id);
}

function buildPastDueUndoNotice(entry) {
  return buildClosedUndoNotice({
    todo: entry.todo,
    status: entry.closedStatus,
    row: true,
    async onUndo() {
      await api("setTodoStatus", { todoId: entry.todo.todoId, status: entry.previousStatus });
      forgetPastDueUndo(entry.todo.todoId);
      const restored = Object.assign({}, entry.todo, { status: entry.previousStatus });
      markPastDueTodoStatus(restored.todoId, restored.status, restored);
      upsertMyTodoAfterEdit(restored);
      const row = buildPastDueItemRow(restored);
      const notice = document.querySelector('[data-todo-closed="' + restored.todoId + '"]');
      if (notice) replaceClosedNotice(notice, row);
      else renderPastDuePage();
    },
  });
}

function appendPastDueUndos(box) {
  if (!pastDueUndos.length) return;
  const missing = pastDueUndos.filter((entry) => !box.querySelector('[data-todo-closed="' + entry.todo.todoId + '"]'));
  if (!missing.length) return;
  const card = document.createElement("div");
  card.className = "card past-due-undos";
  missing.forEach((entry) => card.appendChild(buildPastDueUndoNotice(entry)));
  box.appendChild(card);
}

function buildPastDueItemRow(item) {
  const row = document.createElement("div");
  row.className = "past-due-item";
  if (item.todoId) row.setAttribute("data-todo-id", item.todoId);
  const copy = document.createElement("div");
  copy.className = "past-due-copy";
  const title = document.createElement("div");
  const name = document.createElement("strong");
  name.textContent = item.title || "To-do";
  title.appendChild(name);
  const meta = document.createElement("p");
  meta.className = "muted";
  const dueText = formatTodoDueShort(item.dueDate, item.dueTime) || item.dueLabel || "No due date";
  const when = item.daysFromToday < 0
    ? (item.daysOverdue + " day" + (item.daysOverdue === 1 ? "" : "s") + " overdue")
    : dueText;
  if (isTodoDueDateLocked(item)) {
    meta.classList.add("todo-due-locked");
    const lock = document.createElement("span");
    lock.className = "todo-due-lock-icon";
    lock.setAttribute("aria-hidden", "true");
    meta.appendChild(lock);
    meta.appendChild(document.createTextNode("Store: " + (item.store || "—") + " · " + todoDueDateText(item, dueText) + " · " + when));
  } else {
    meta.textContent = "Store: " + (item.store || "—") + " · " + todoDueDateText(item, dueText) + " · " + when;
  }
  copy.append(title, meta);
  if (item.closed && item.completedByName) {
    const doneBy = document.createElement("p");
    doneBy.className = "muted";
    doneBy.textContent = "Completed by " + item.completedByName;
    copy.appendChild(doneBy);
  }
  if (item.details) {
    const details = document.createElement("p");
    details.className = "muted todo-details";
    details.textContent = item.details;
    copy.appendChild(details);
  }
  if (item.cantDoReason) {
    const reason = document.createElement("p");
    reason.className = "muted todo-cant-do-reason";
    reason.textContent = "Can't do: " + item.cantDoReason;
    copy.appendChild(reason);
  }
  const reportUpdates = renderReportTodoUpdates(item);
  if (reportUpdates) copy.appendChild(reportUpdates);
  if (item.todoId) {
    const statusNote = document.createElement("p");
    statusNote.id = "status-" + item.todoId;
    statusNote.className = "muted past-due-status-note";
    copy.appendChild(statusNote);
  }
  const actions = document.createElement("div");
  actions.className = "past-due-actions";
  if (item.kind === "audit" && item.templateId) {
    const start = document.createElement("button");
    start.type = "button";
    start.textContent = "Start audit";
    start.addEventListener("click", () => startScheduledAudit(item.templateId, item.store));
    actions.appendChild(start);
  }
  if (item.builderLink) {
    const openQuestion = document.createElement("a");
    openQuestion.className = "button secondary";
    openQuestion.href = item.builderLink;
    openQuestion.textContent = "Open question";
    actions.appendChild(openQuestion);
  }
  actions.appendChild(statusMenu(item, "pastdue"));
  if (todoCanReassign(item) && !state.viewingAs) {
    copy.appendChild(todoAssigneeDropdown(item, "Assigned to:", () => { todoAssigneeChoicesCache.delete(item.todoId); loadPastDue(); }));
  }
  if (item.todoId) {
    appendRecordDelete(actions, state.user, {
      kind: "todo",
      label: item.title || "this task",
      alsoReport: item.kind === "cert_report",
      action: "deleteTodo",
      payload: { todoId: item.todoId },
    }, () => {
      forgetPastDueTodo(item.todoId);
      dropMyTodoAfterEdit(item.todoId);
      renderPastDuePage();
    });
  }
  row.append(copy, actions);
  return row;
}

function setPastDueExportStatus(message, isError) {
  const note = document.getElementById("pastDueExportStatus");
  if (!note) return;
  note.className = isError ? "error" : "muted";
  if (message && typeof message !== "string") {
    note.textContent = "";
    note.appendChild(message);
    return;
  }
  note.textContent = message || "";
}

function closePastDueExportMenu() {
  const button = document.getElementById("pastDueExportBtn");
  const menu = document.getElementById("pastDueExportMenu");
  if (menu) menu.hidden = true;
  if (button) button.setAttribute("aria-expanded", "false");
}

function currentPastDueExport() {
  if (pastDueExportPayload) return pastDueExportPayload;
  return buildReportsExport(pastDueReport || {}, pastDueFilters, reportsExportOptions());
}

async function exportPastDue(kind) {
  closePastDueExportMenu();
  const payload = currentPastDueExport();
  if (!payload.resultCount) {
    setPastDueExportStatus("0 results matching filters. The export still includes the active filters.");
  } else {
    setPastDueExportStatus("");
  }
  if (kind === "pdf") {
    await printReportsPdf(payload, renderReportsPdfHtml(payload));
    return;
  }
  if (kind === "excel") {
    downloadReportsExcel(payload);
    setPastDueExportStatus("Downloaded " + payload.fileName + ".");
    return;
  }
  if (kind !== "sheet" || pastDueSheetBusy) return;
  pastDueSheetBusy = true;
  const exportBtn = document.getElementById("pastDueExportBtn");
  if (exportBtn) exportBtn.disabled = true;
  setPastDueExportStatus("Creating Google Sheet…");
  try {
    const result = await api("exportReportsSheet", reportsSheetPayload(payload));
    const wrap = document.createElement("span");
    wrap.appendChild(document.createTextNode("Google Sheet ready. "));
    const link = document.createElement("a");
    link.href = result.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Open Google Sheet";
    wrap.appendChild(link);
    setPastDueExportStatus(wrap);
    if (result.url) window.open(result.url, "_blank", "noopener");
  } catch (err) {
    setPastDueExportStatus(err.message, true);
  } finally {
    pastDueSheetBusy = false;
    if (exportBtn) exportBtn.disabled = false;
  }
}

function bindPastDueExport() {
  const button = document.getElementById("pastDueExportBtn");
  const menu = document.getElementById("pastDueExportMenu");
  const host = document.getElementById("pastDueExport");
  if (!button || !menu || !host) return;
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    const open = menu.hidden;
    menu.hidden = !open;
    button.setAttribute("aria-expanded", open ? "true" : "false");
  });
  menu.querySelectorAll("[data-export]").forEach((item) => {
    item.addEventListener("click", () => exportPastDue(item.getAttribute("data-export")));
  });
  document.addEventListener("click", (event) => {
    if (!host.contains(event.target)) closePastDueExportMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closePastDueExportMenu();
  });
}

function renderSavedViewsBar() {
  const wrap = document.createElement("div");
  wrap.className = "saved-views";
  const heading = document.createElement("p");
  heading.className = "saved-views-label";
  heading.textContent = "Saved Views";
  wrap.appendChild(heading);
  const row = document.createElement("div");
  row.className = "saved-views-row";
  const filters = pastDueFilters || cloneFilters(DEFAULT_PAST_DUE_FILTERS);
  (pastDueViews || []).forEach((view) => {
    const pill = document.createElement("span");
    pill.className = "saved-view-pill" + (savedViewMatches(view, filters, currentCompany()) ? " active" : "");
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "saved-view-apply";
    apply.textContent = view.name || "Saved view";
    apply.addEventListener("click", () => applySavedReportView(view));
    const del = document.createElement("button");
    del.type = "button";
    del.className = "saved-view-delete";
    del.textContent = "×";
    del.setAttribute("aria-label", "Delete view " + (view.name || "Saved view"));
    if (viewingPastDueAsOther()) {
      del.setAttribute("aria-disabled", "true");
      del.classList.add("is-view-as-blocked");
      del.title = "You're looking at the app as someone else, so this can't be saved. Tap Exit to go back to your own account.";
    }
    del.addEventListener("click", (event) => {
      if (event && event.stopPropagation) event.stopPropagation();
      deleteSavedReportView(view);
    });
    pill.append(apply, del);
    row.appendChild(pill);
  });
  wrap.appendChild(row);
  if (pastDueSaveOpen) {
    const form = document.createElement("div");
    form.className = "saved-view-form";
    const input = document.createElement("input");
    input.type = "text";
    input.id = "pastDueSaveViewName";
    input.placeholder = "View name…";
    input.maxLength = 80;
    input.value = pastDueSaveDraft;
    input.setAttribute("aria-label", "View name");
    input.addEventListener("input", () => { pastDueSaveDraft = input.value; });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        saveCurrentReportView();
      } else if (event.key === "Escape") {
        event.preventDefault();
        pastDueSaveOpen = false;
        pastDueSaveDraft = "";
        renderPastDuePage();
      }
    });
    const save = document.createElement("button");
    save.type = "button";
    save.textContent = "Save";
    save.addEventListener("click", () => saveCurrentReportView());
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "secondary";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => {
      pastDueSaveOpen = false;
      pastDueSaveDraft = "";
      renderPastDuePage();
    });
    form.append(input, save, cancel);
    wrap.appendChild(form);
  }
  return wrap;
}

function renderPastDueFilters(report, resultCount) {
  const host = document.getElementById("pastDueFilters");
  if (!host) return;
  const filters = pastDueFilters || cloneFilters(DEFAULT_PAST_DUE_FILTERS);
  host.innerHTML = "";
  const bar = document.createElement("div");
  bar.className = "card filter-bar";
  bar.appendChild(renderSavedViewsBar());

  const row = document.createElement("div");
  row.className = "filter-controls";
  row.appendChild(peopleFilter(report, filters));
  row.appendChild(dueFilter(filters));
  row.appendChild(statusFilter(filters));
  const hideLabel = document.createElement("label");
  hideLabel.className = "hide-closed";
  const hide = document.createElement("input");
  hide.type = "checkbox";
  hide.checked = filters.hideClosed !== false;
  hide.addEventListener("change", () => {
    changePastDueFilters(Object.assign({}, filters, { hideClosed: hide.checked }));
  });
  hideLabel.append(hide, document.createTextNode(" Hide closed"));
  row.appendChild(hideLabel);
  const count = document.createElement("p");
  count.className = "filter-count";
  count.textContent = resultCount + " result" + (resultCount === 1 ? "" : "s");
  row.appendChild(count);
  bar.appendChild(row);

  const chips = document.createElement("div");
  chips.className = "filter-chips";
  filterChips(filters, (report && report.people) || []).forEach((chip) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "filter-chip";
    button.textContent = chip.label + " ×";
    button.setAttribute("aria-label", "Remove " + chip.label);
    button.addEventListener("click", () => changePastDueFilters(removeFilterChip(filters, chip.id)));
    chips.appendChild(button);
  });
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "secondary filter-reset";
  reset.textContent = "Remove all filters";
  reset.addEventListener("click", () => changePastDueFilters(DEFAULT_PAST_DUE_FILTERS));
  chips.appendChild(reset);
  const saveView = document.createElement("button");
  saveView.type = "button";
  saveView.className = "secondary filter-reset";
  saveView.textContent = "Save view";
  if (viewingPastDueAsOther()) {
    saveView.setAttribute("aria-disabled", "true");
    saveView.classList.add("is-view-as-blocked");
    saveView.title = "You're looking at the app as someone else, so this can't be saved. Tap Exit to go back to your own account.";
  }
  saveView.addEventListener("click", () => {
    if (blockPastDueViewAsWrite()) return;
    pastDueSaveOpen = true;
    renderPastDuePage();
    const input = document.getElementById("pastDueSaveViewName");
    if (input) input.focus();
  });
  chips.appendChild(saveView);
  bar.appendChild(chips);
  host.appendChild(bar);
  if (pastDueOpenPanel) {
    const reopen = host.querySelector('details[data-panel="' + pastDueOpenPanel + '"]');
    if (reopen) reopen.open = true;
  }
}

function peopleFilter(report, filters) {
  const details = document.createElement("details");
  details.className = "filter-pop";
  details.dataset.panel = "people";
  const summary = document.createElement("summary");
  summary.textContent = filters.people.length ? ("Person (" + filters.people.length + ")") : "Person";
  details.appendChild(summary);
  const box = document.createElement("div");
  box.className = "filter-pop-menu";
  const options = [{ id: "__unassigned__", label: "Unassigned" }].concat(((report && report.people) || []).map((person) => ({
    id: String(person.email || "").toLowerCase(),
    label: person.name || person.email,
  })));
  options.forEach((option) => {
    if (!option.id) return;
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = filters.people.indexOf(option.id) !== -1;
    input.addEventListener("change", () => {
      const people = filters.people.slice();
      const index = people.indexOf(option.id);
      if (input.checked && index === -1) people.push(option.id);
      if (!input.checked && index !== -1) people.splice(index, 1);
      changePastDueFilters(Object.assign({}, filters, { people }));
    });
    label.append(input, document.createTextNode(" " + option.label));
    box.appendChild(label);
  });
  details.appendChild(box);
  return details;
}

function dueFilter(filters) {
  const wrap = document.createElement("div");
  wrap.className = "filter-due";
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Due date");
  DUE_MODES.forEach((mode) => {
    const option = document.createElement("option");
    option.value = mode.id;
    option.textContent = mode.label;
    if (mode.id === filters.due) option.selected = true;
    select.appendChild(option);
  });
  select.addEventListener("change", () => {
    changePastDueFilters(Object.assign({}, filters, { due: select.value }));
  });
  wrap.appendChild(select);
  if (filters.due === "before" || filters.due === "after") {
    const input = document.createElement("input");
    input.type = "date";
    input.value = filters.due === "before" ? (filters.before || "") : (filters.after || "");
    input.setAttribute("aria-label", filters.due === "before" ? "Before date" : "After date");
    input.addEventListener("change", () => {
      const next = Object.assign({}, filters);
      if (filters.due === "before") next.before = input.value;
      else next.after = input.value;
      changePastDueFilters(next);
    });
    wrap.appendChild(input);
  }
  if (filters.due === "range") {
    const from = document.createElement("input");
    from.type = "date";
    from.value = filters.from || "";
    from.setAttribute("aria-label", "From date");
    const to = document.createElement("input");
    to.type = "date";
    to.value = filters.to || "";
    to.setAttribute("aria-label", "To date");
    const apply = () => changePastDueFilters(Object.assign({}, filters, { from: from.value, to: to.value }));
    from.addEventListener("change", apply);
    to.addEventListener("change", apply);
    wrap.append(from, to);
  }
  return wrap;
}

function statusFilter(filters) {
  const details = document.createElement("details");
  details.className = "filter-pop";
  details.dataset.panel = "status";
  const summary = document.createElement("summary");
  summary.textContent = filters.statuses.length ? ("Status (" + filters.statuses.length + ")") : "Status";
  details.appendChild(summary);
  const box = document.createElement("div");
  box.className = "filter-pop-menu";
  TODO_STATUSES.forEach((status) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = filters.statuses.indexOf(status.id) !== -1;
    input.addEventListener("change", () => {
      const statuses = filters.statuses.slice();
      const index = statuses.indexOf(status.id);
      if (input.checked && index === -1) statuses.push(status.id);
      if (!input.checked && index !== -1) statuses.splice(index, 1);
      changePastDueFilters(Object.assign({}, filters, { statuses }));
    });
    label.append(input, document.createTextNode(" " + status.label));
    box.appendChild(label);
  });
  details.appendChild(box);
  return details;
}

async function onLogin(event) {
  await submitLogin(event, {
    document,
    api,
    acceptSession,
    setStatus,
  });
}

async function onPassword(event) {
  event.preventDefault();
  setStatus("passwordStatus", "Saving…");
  try {
    const result = await api("changeOwnPassword", {
      currentPassword: document.getElementById("currentPassword").value,
      newPassword: document.getElementById("newPassword").value,
      passwordConfirm: document.getElementById("newPassword2").value,
    });
    state.user = result.user;
    document.getElementById("currentPassword").value = "";
    document.getElementById("newPassword").value = "";
    document.getElementById("newPassword2").value = "";
    const next = readDestination();
    clearDestination();
    if (needsProfilePhoto(state.user)) {
      holdDestination(next);
      go({ name: "photo" }, { replace: true });
      return;
    }
    if (next && next !== "#/login" && next !== "#/password" && next !== "#/photo") {
      history.replaceState(null, "", next);
      applyRoute(routeFromHash(next));
    } else {
      showView("home");
    }
    scheduleRecapAutoOpen();
  } catch (err) {
    setStatus("passwordStatus", err.message, true);
    if (err.code === "unauthorized" || err.code === "session-expired") showView("login");
  }
}

async function logout() {
  closeChecklistPoster();
  if (storeIpad && storeIpad.isDevice() && storeIpad.mode() !== "admin-login") {
    storeIpad.signOutPerson("");
    return;
  }
  const previewing = !!state.viewingAs;
  clearViewAs(sessionStorage);
  state.viewingAs = null;
  if (previewing) dropInProgressAudit();
  else if (shouldSaveAudit(state, auditViewIsActive())) {
    captureAuditDom();
    await autosave.flush();
  }
  autosave.suspend();
  try { await api("logout"); } catch (err) {}
  clearToken();
  clearScreenCaches();
  myTodosRequest += 1;
  clearMyTodosMemory();
  clearTodoAlerts();
  resetBillsPage();
  resetInventoryPage();
  resetZiggisQuizPage();
  resetDailyRecapPage();
  resetRecapAutoOpen();
  resetTodoPopup();
  resetSnapshotsPage();
  clearDraft(localStorage);
  clearDestination();
  if (photoGate) {
    photoGate.destroy();
    photoGate = null;
  }
  resetThemeMemory();
  state.user = null;
  state.viewingAs = null;
  state.actorAdmin = false;
  paintViewAsBanner();
  state.focusedStore = "";
  state.storeFocusSet = false;
  state.stores = [];
  state.audit = null;
  state.answers = {};
  state.media = {};
  state.lastResult = null;
  state.todosLocked = false;
  paintLinks();
  resetLoginSubmit(document);
  go({ name: "login" }, { replace: true });
}

function openCurrentRoute() {
  rewriteLegacyHashes();
  const route = routeFromHash(location.hash || "#/home");
  if (!location.hash) {
    history.replaceState(null, "", hashForRoute(route));
  }
  applyRoute(route);
}

function leaveForFaqPage() {
  if ((location.hash || "") !== "#faq") return false;
  // Signed-out visitors never reach the FAQ, including the old #faq hash.
  if (!getToken()) return false;
  location.replace("faq.html");
  return true;
}

async function init() {
  if (leaveForFaqPage()) return;
  rewriteLegacyHashes();
  startInstallOffer(window);
  bindHeaderChrome({
    onOpenDrawer: () => closeAccountMenu(),
  });
  if (!getToken()) paintLinks();
  document.body.addEventListener("click", (event) => {
    const nav = event.target.closest("[data-nav]");
    if (nav && isAppNavClick(nav)) {
      event.preventDefault();
      closeSiteNav();
      closeAccountMenu();
      if (nav.dataset.nav === "settings") {
        const href = typeof nav.getAttribute === "function" ? String(nav.getAttribute("href") || "") : "";
        if (href.charAt(0) === "#") {
          go(routeFromHash(href));
          return;
        }
        go({ name: "settings", section: nav.dataset.section || "" });
        return;
      }
      const href = typeof nav.getAttribute === "function" ? String(nav.getAttribute("href") || "") : "";
      if (href.charAt(0) === "#") {
        go(routeFromHash(href));
        return;
      }
      showView(nav.dataset.nav);
      return;
    }
    if (!event.target.closest(".profile-menu") && !event.target.closest("#photoModal")) {
      closeAccountMenu();
    }
    if (event.target.closest("#navDrawerNav a[data-nav], #navDrawerApps a[data-app], #siteNav a[data-nav]")) {
      closeSiteNav();
    }
  });
  window.addEventListener("hashchange", () => {
    closeChecklistPoster();
    if (leaveForFaqPage()) return;
    rewriteLegacyHashes();
    if (!state.ready) {
      state.pendingHashRoute = true;
      return;
    }
    applyRoute(routeFromHash(location.hash || "#/home"));
  });
  window.addEventListener("b6-session-expired", () => {
    clearMyTodosMemory();
  });
  window.addEventListener("b6-needs-photo", () => {
    if (!state.ready || !state.user || state.viewingAs || state.user.mustChangePassword) return;
    state.user = Object.assign({}, state.user, { avatarDataUrl: "" });
    paintAccount();
    if (photoGate) {
      photoGate.destroy();
      photoGate = null;
    }
    const current = routeFromHash(location.hash || "");
    if (current.name === "photo") renderPhotoGate();
    else go({ name: "photo" }, { replace: true });
  });
  document.addEventListener("b6-store-focus", (event) => {
    const detail = event.detail || {};
    state.storeFocusSet = true;
    state.focusedStore = String(detail.store || "").trim().toUpperCase();
    if (!state.ready) return;
    refreshTheme();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden") return;
    if (!state.audit || !state.user) return;
    captureAuditDom();
    autosave.flush();
  });
  window.addEventListener("pagehide", () => {
    if (!state.audit || !state.user) return;
    captureAuditDom();
    autosave.flushKeepalive();
  });
  autosave.start();
  document.getElementById("loginForm").addEventListener("submit", onLogin);
  forgotPassword = bindForgotPassword(document, {
    api,
    goLogin: (email, message) => {
      // A reset signs out every device, so drop any saved sign-in on this one.
      if (getToken()) {
        clearToken();
        clearScreenCaches();
        state.user = null;
      }
      const emailInput = document.getElementById("loginEmail");
      if (emailInput && email) emailInput.value = email;
      const pw = document.getElementById("loginPassword");
      if (pw) pw.value = "";
      resetLoginSubmit(document);
      go({ name: "login" }, { replace: true });
      setStatus("loginStatus", message || "", false);
      if (pw && pw.focus) pw.focus({ preventScroll: true });
    },
  });
  document.getElementById("passwordForm").addEventListener("submit", onPassword);
  bindTodoCreate();
  bindTodoDueDateConfirm();
  photoModal = bindPhotoModal({
    getUser: () => state.user,
    savePhoto: saveProfilePhoto,
    onSaved: (user) => {
      const route = routeFromHash(location.hash || "");
      if (route.name === "photo") {
        finishAfterPhoto(user);
        return;
      }
      if (route.name === "settings") renderSettingsPage(route);
    },
  });
  bindAccountMenu({
    onToggle: (willOpen) => { if (willOpen) closeSiteNav(); },
    onCompany: setCompany,
    onLogout: () => logout(),
    onPhoto: () => photoModal.open(),
    onEscape: () => {
      if (photoModal.isOpen()) {
        photoModal.close();
        return true;
      }
      return false;
    },
  });
  const guestLogin = document.getElementById("guestLogin");
  if (guestLogin) {
    guestLogin.addEventListener("click", () => {
      const form = document.getElementById("loginForm");
      const email = document.getElementById("loginEmail");
      if (form && form.scrollIntoView) form.scrollIntoView({ behavior: "smooth", block: "center" });
      if (email) window.setTimeout(() => email.focus({ preventScroll: true }), 280);
    });
  }
  document.getElementById("logoutBtn").addEventListener("click", () => {
    closeSiteNav();
    closeAccountMenu();
    if (!state.user) {
      if (getToken()) {
        resumeSignedIn();
        return;
      }
      go({ name: "login" });
      return;
    }
    logout();
  });
  const viewAsExit = document.getElementById("viewAsExit");
  if (viewAsExit) {
    viewAsExit.addEventListener("click", () => {
      exitViewAs().catch((err) => {
        const note = document.getElementById("viewAsBannerNote");
        if (!note) return;
        note.hidden = false;
        note.textContent = err.message || "Couldn't leave that view.";
      });
    });
  }
  setViewAsBlockedHandler((message) => {
    const note = document.getElementById("viewAsBannerNote");
    if (!note) return;
    note.hidden = false;
    note.textContent = message;
  });
  document.getElementById("auditStore").addEventListener("change", () => {
    go({ name: "templates", store: storeValue() });
  });
  document.getElementById("refreshPastDue").addEventListener("click", loadPastDue);
  bindPastDueExport();
  bindBuilderControls();
  if (storeIpad && storeIpad.isDevice() && scriptConfigured()) {
    state.ready = true;
    await storeIpad.boot();
    return;
  }
  if (!scriptConfigured()) {
    state.ready = true;
    go({ name: "login" }, { replace: true });
    setStatus("loginStatus", "This copy of the app does not have its Apps Script link yet. Paste the /exec URL into js/config.js, then commit that change so GitHub Pages picks it up.", true);
    return;
  }
  if (!getToken()) {
    state.ready = true;
    clearViewAs(sessionStorage);
    const requested = routeFromHash(location.hash || "#/home");
    if (requested.name === "links") {
      go({ name: "login" }, { replace: true });
      return;
    }
    if (requested.name === "reset-password") {
      // Keep the email, code, and token from the reset link in the address.
      applyRoute(requested);
      return;
    }
    if (requested.name !== "login" && requested.name !== "home") {
      try { sessionStorage.setItem(NEXT_KEY, hashForRoute(requested)); } catch (err) {}
    }
    go({ name: "login" }, { replace: true });
    return;
  }
  const requested = routeFromHash(location.hash || "#/home");
  showShell(requested.name === "login" ? "home" : requested.name);
  const loginBtn = document.getElementById("logoutBtn");
  if (loginBtn) loginBtn.textContent = "Signing in…";
  // A repeat load in this tab can paint from the last "me" right away while
  // the real "me" is checked. Only a finished account (password set, photo
  // added, not viewing as someone else) is painted early, so the password and
  // profile-photo steps still wait for the server.
  let paintedEarly = false;
  const cachedMe = readMeCache();
  if (cachedMe && cachedMe.user && !cachedMe.viewingAs && !readViewAs(sessionStorage, getToken())
      && !shouldForceLoginSteps(cachedMe.user, false) && !needsProfilePhoto(cachedMe.user)) {
    paintedEarly = true;
    enterSignedIn(cachedMe);
  }
  try {
    let me;
    try {
      me = await loadSession();
    } catch (err) {
      if (err.code === "forbidden" && readViewAs(sessionStorage, getToken())) {
        clearViewAs(sessionStorage);
        me = await loadSession();
      } else {
        throw err;
      }
    }
    writeMeCache(me);
    if (paintedEarly) reconcileEarlyPaint(cachedMe, me);
    else enterSignedIn(me);
  } catch (err) {
    if (paintedEarly && err.code !== "unauthorized" && err.code !== "session-expired" && err.code !== "needs-profile-photo") {
      // Busy or offline: keep showing the cached screen.
      return;
    }
    state.ready = true;
    if (loginBtn) loginBtn.textContent = "Login";
    const expired = err.code === "unauthorized" || err.code === "session-expired";
    if (expired) {
      clearToken();
      clearViewAs(sessionStorage);
      clearMyTodosMemory();
      resetThemeMemory();
      state.user = null;
      state.stores = [];
      paintLinks();
      go({ name: "login" }, { replace: true });
      setStatus("loginStatus", err.message, true);
      return;
    }
    // A busy or timed-out "me" does not mean the saved sign-in is gone.
    // The header stays Login so the next click tries that saved sign-in again.
    const root = document.getElementById("homeRoot");
    if (root && (requested.name === "home" || requested.name === "login" || !location.hash)) {
      root.innerHTML = "<p class=\"error\">" + escapeHtml(err.message || "Couldn't open home.") + "</p>";
    }
  }
}

function meSignature(me) {
  const user = (me && me.user) || {};
  const copy = Object.assign({}, user);
  delete copy.avatarDataUrl;
  return JSON.stringify([copy, (me && me.stores) || [], (me && me.viewingAs) || null, !!(me && me.actorAdmin)]);
}

// After an early paint from the cached "me", apply the fresh answer. If the
// account, stores, or permissions changed, redraw the current screen.
function reconcileEarlyPaint(cachedMe, me) {
  const loginBtn = document.getElementById("logoutBtn");
  if (shouldForceLoginSteps(me.user, me.viewingAs) || (!me.viewingAs && needsProfilePhoto(me.user))) {
    enterSignedIn(me);
    return;
  }
  const changed = meSignature(cachedMe) !== meSignature(me);
  applyMe(me);
  if (me.user && cachedMe.user && me.user.avatarDataUrl == null && cachedMe.user.avatarDataUrl) {
    state.user = Object.assign({}, state.user, { avatarDataUrl: cachedMe.user.avatarDataUrl });
  }
  paintHome();
  if (loginBtn) loginBtn.textContent = "Login";
  if (changed) {
    invalidateSignedInViews();
    openCurrentRoute();
  }
}

function applyPendingHashRoute() {
  if (!state.pendingHashRoute) return false;
  state.pendingHashRoute = false;
  openCurrentRoute();
  return true;
}

function enterSignedIn(me) {
  applyMe(me);
  state.ready = true;
  if (shouldForceLoginSteps(me.user, me.viewingAs)) {
    const requested = routeFromHash(location.hash || "#/home");
    if (requested.name === "reset-password") {
      openCurrentRoute();
      return;
    }
    if (requested.name !== "password" && requested.name !== "login") rememberDestination(requested);
    go({ name: "password" }, { replace: true });
    return;
  }
  if (!me.viewingAs && needsProfilePhoto(me.user)) {
    const requested = routeFromHash(location.hash || "#/home");
    if (requested.name === "reset-password") {
      openCurrentRoute();
      return;
    }
    if (requested.name !== "photo" && requested.name !== "login" && requested.name !== "password") {
      rememberDestination(requested);
    }
    go({ name: "photo" }, { replace: true });
    return;
  }
  const next = readDestination();
  if (next) {
    clearDestination();
    history.replaceState(null, "", next);
    applyRoute(routeFromHash(next));
    scheduleRecapAutoOpen();
    return;
  }
  if (!location.hash || location.hash === "#/login") {
    go({ name: "home" }, { replace: true });
    scheduleRecapAutoOpen();
    return;
  }
  if (applyPendingHashRoute()) {
    scheduleRecapAutoOpen();
    return;
  }
  openCurrentRoute();
  scheduleRecapAutoOpen();
}

async function resumeSignedIn() {
  const loginBtn = document.getElementById("logoutBtn");
  if (loginBtn) loginBtn.textContent = "Signing in…";
  try {
    enterSignedIn(await loadSession());
  } catch (err) {
    state.ready = true;
    if (loginBtn) loginBtn.textContent = "Login";
    const expired = err.code === "unauthorized" || err.code === "session-expired";
    if (expired) {
      clearToken();
      clearViewAs(sessionStorage);
      clearMyTodosMemory();
      resetThemeMemory();
      state.user = null;
      state.stores = [];
      paintLinks();
      go({ name: "login" }, { replace: true });
      setStatus("loginStatus", err.message, true);
      return;
    }
    setStatus("loginStatus", err.message, true);
    const root = document.getElementById("homeRoot");
    if (root) root.innerHTML = "<p class=\"error\">" + escapeHtml(err.message || "Couldn't open home.") + "</p>";
  }
}

async function loadSession() {
  try {
    return await api("me");
  } catch (err) {
    if (err.code !== "busy" && err.code !== "offline" && err.code !== "bad-response") throw err;
    await new Promise((resolve) => setTimeout(resolve, 700));
    return api("me");
  }
}


// ---------- Store iPad mode ----------
function clearStoreIpadPersonState() {
  clearScreenCaches();
  myTodosRequest += 1;
  clearMyTodosMemory();
  resetMyShiftsMemo();
  clearDraft(localStorage);
  clearDestination();
}

function renderStoreIpadSchedule(root) {
  if (!root) return;
  root.textContent = "";
  const title = document.createElement("h1");
  title.textContent = "My Schedule";
  root.appendChild(title);
  const device = storeIpad && storeIpad.device();
  const store = device ? String(device.store || "") : "";
  if (store === "WZ" || store === "SPZ") {
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent = "Your schedule isn't connected to the app yet. Check When I Work for your shifts.";
    root.appendChild(note);
    return;
  }
  const host = document.createElement("div");
  host.className = "my-shifts-host store-ipad-schedule";
  root.appendChild(host);
  resetMyShiftsMemo();
  mountMyShifts(host, { user: state.user, stores: state.stores, api });
}

var storeIpad = typeof document !== "undefined" ? createStoreIpadController({
  api,
  apiWithToken,
  state,
  go,
  applyMe,
  routeFromHash,
  openCurrentRoute: () => openCurrentRoute(),
  clearPersonState: clearStoreIpadPersonState,
  renderSchedule: renderStoreIpadSchedule,
  showLogin: (message) => {
    state.user = null;
    go({ name: "login" }, { replace: true });
    setStatus("loginStatus", message || "", false);
  },
}) : null;

if (typeof window !== "undefined") {
  window.addEventListener("b6-store-ipad-signed-out", () => { if (storeIpad) storeIpad.sessionEnded(); });
  window.addEventListener("b6-store-ipad-revoked", () => { if (storeIpad) storeIpad.deviceRevoked(); });
}

init();
