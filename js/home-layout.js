export const HOME_LAYOUTS = [
  {
    id: "scorecard",
    title: "Store Scorecard",
    blurb: "A card for each store, This Week's To-Do's, and certification progress.",
  },
  {
    id: "today",
    title: "Today Dashboard",
    blurb: "See today's checklists, This Week's To-Do's, audits, and past due work.",
  },
  {
    id: "launcher",
    title: "Action-First Launcher",
    blurb: "Large buttons for audits, certifications, past due, and Quick apps.",
  },
  {
    id: "feed",
    title: "Alert Feed",
    blurb: "One list sorted by what is most urgent, with a store filter.",
  },
];

export const DEFAULT_HOME_LAYOUT_ID = "scorecard";
export const MAX_CUSTOM_LAYOUTS = 3;
export const MAX_LAYOUT_NAME = 40;
export const CUSTOM_LAYOUT_CAP_MESSAGE = "You can save up to 3 custom layouts. Delete one to add another.";
export const HOME_WIDGET_SIZES = ["half", "one", "two"];
export const HOME_WIDGET_COLUMNS = HOME_WIDGET_SIZES;
export const HOME_WIDGET_SIZE_LABELS = {
  half: "Small",
  one: "Medium",
  two: "Large",
};
export const DEFAULT_WIDGET_STYLE = "default";
export const DEFAULT_CUSTOM_STARTER = "scorecard";
export const PINNED_HOME_WIDGETS = ["salesLabor"];
export const HOME_STARTERS = [
  { id: "scorecard", title: "Store Scorecard", blurb: "A card for each store, This Week's To-Do's, and certification progress." },
  { id: "today", title: "Today Dashboard", blurb: "See today's checklists, This Week's To-Do's, audits, and past due work." },
  { id: "launcher", title: "Action-First Launcher", blurb: "Large buttons for audits, certifications, past due, and Quick apps." },
  { id: "feed", title: "Alert Feed", blurb: "One list sorted by what is most urgent, with a store filter." },
  { id: "scratch", title: "Start from scratch", blurb: "Turn on only the widgets you want." },
];
export const HOME_WIDGET_DESIGN_WIDTH = 440;
export const HOME_DESKTOP_MIN_WIDTH = 800;
export const HOME_WIDGET_SIZE_SCALE = { half: 1, one: 1, two: 1 };
export const HOME_WIDGET_TYPE_MIN = 0.85;
export const HOME_WIDGET_TYPE_MAX = 1.2;
export const HOME_WIDGET_TYPE_DAMPING = 0.3;
export const HOME_WIDGET_GRID_GAP = 16;
// Designed size from the default Store Scorecard starter, or the size used
// consistently by the other starters when a widget is off that default board.
export const HOME_WIDGET_DEFAULT_SIZE = {
  salesLabor: "two",
  scorecards: "two",
  summaryTiles: "two",
  checklists: "one",
  weekTodos: "one",
  audits: "one",
  pastDue: "one",
  quickActions: "two",
  recentActivity: "one",
  certifications: "one",
  alertFeed: "two",
  shortcuts: "one",
  links: "two",
  myShifts: "two",
};
export const HOME_WIDGETS = [
  { id: "salesLabor", title: "Sales & Labor" },
  { id: "scorecards", title: "Store Scorecards" },
  { id: "summaryTiles", title: "Summary tiles" },
  { id: "checklists", title: "Checklists" },
  { id: "weekTodos", title: "This Week's To-Do's" },
  { id: "audits", title: "Today's audits" },
  { id: "pastDue", title: "Past due" },
  { id: "quickActions", title: "Quick actions" },
  { id: "recentActivity", title: "Recent activity" },
  { id: "certifications", title: "Certifications" },
  { id: "alertFeed", title: "Alert feed" },
  { id: "shortcuts", title: "Shortcuts" },
  { id: "links", title: "Quick apps" },
  { id: "myShifts", title: "My Shifts" },
];

const LAYOUT_IDS = HOME_LAYOUTS.map((item) => item.id);
const LEGACY_LAYOUT_IDS = { today: true, launcher: true, feed: true };
const STARTER_IDS = HOME_STARTERS.map((item) => item.id);
const WIDGET_IDS = HOME_WIDGETS.map((item) => item.id);
const RANCH = { WPR: true, CPR: true };
const ZIGGIS = { WZ: true, SPZ: true };

export function defaultHomeLayout() {
  return DEFAULT_HOME_LAYOUT_ID;
}

export function emptyHomeLayoutConfig() {
  return { activeId: DEFAULT_HOME_LAYOUT_ID, layouts: [] };
}

export function homeLayoutKey(email) {
  return "b6audit.homeLayout." + String(email || "").trim().toLowerCase();
}

export function homeLayoutConfigKey(email) {
  return "b6audit.homeLayoutConfig." + String(email || "").trim().toLowerCase();
}

function starterWidget(id, enabled, column) {
  return {
    id,
    enabled: isPinnedWidget(id) ? true : !!enabled,
    column: cleanColumn(column),
    style: DEFAULT_WIDGET_STYLE,
  };
}

function withSalesLabor(widgets) {
  return ensurePinnedWidgets([starterWidget("salesLabor", true, "two")].concat(widgets || []));
}

export function starterWidgets(starter) {
  const kind = STARTER_IDS.indexOf(starter) === -1 ? "scratch" : starter;
  if (kind === "today") {
    return withSalesLabor([
      starterWidget("summaryTiles", true, "two"),
      starterWidget("checklists", true, "one"),
      starterWidget("weekTodos", true, "one"),
      starterWidget("audits", true, "one"),
      starterWidget("pastDue", true, "one"),
      starterWidget("links", true, "two"),
      starterWidget("scorecards", false, "two"),
      starterWidget("quickActions", false, "two"),
      starterWidget("recentActivity", false, "one"),
      starterWidget("certifications", false, "one"),
      starterWidget("alertFeed", false, "two"),
      starterWidget("shortcuts", false, "one"),
    ]);
  }
  if (kind === "launcher") {
    return withSalesLabor([
      starterWidget("quickActions", true, "two"),
      starterWidget("weekTodos", true, "one"),
      starterWidget("recentActivity", true, "one"),
      starterWidget("summaryTiles", false, "two"),
      starterWidget("checklists", false, "one"),
      starterWidget("audits", false, "one"),
      starterWidget("pastDue", false, "one"),
      starterWidget("scorecards", false, "two"),
      starterWidget("certifications", false, "one"),
      starterWidget("alertFeed", false, "two"),
      starterWidget("shortcuts", false, "one"),
      starterWidget("links", false, "two"),
    ]);
  }
  if (kind === "feed") {
    return withSalesLabor([
      starterWidget("alertFeed", true, "two"),
      starterWidget("weekTodos", true, "two"),
      starterWidget("links", true, "two"),
      starterWidget("summaryTiles", false, "two"),
      starterWidget("checklists", false, "one"),
      starterWidget("audits", false, "one"),
      starterWidget("pastDue", false, "one"),
      starterWidget("quickActions", false, "two"),
      starterWidget("recentActivity", false, "one"),
      starterWidget("scorecards", false, "two"),
      starterWidget("certifications", false, "one"),
      starterWidget("shortcuts", false, "one"),
    ]);
  }
  if (kind === "scorecard") {
    return withSalesLabor([
      starterWidget("scorecards", true, "two"),
      starterWidget("weekTodos", true, "one"),
      starterWidget("certifications", true, "one"),
      starterWidget("shortcuts", true, "one"),
      starterWidget("links", true, "two"),
      starterWidget("summaryTiles", false, "two"),
      starterWidget("checklists", false, "one"),
      starterWidget("audits", false, "one"),
      starterWidget("pastDue", false, "one"),
      starterWidget("quickActions", false, "two"),
      starterWidget("recentActivity", false, "one"),
      starterWidget("alertFeed", false, "two"),
    ]);
  }
  return ensurePinnedWidgets(WIDGET_IDS.map((id) => starterWidget(id, id === "salesLabor", "two")));
}

export function widgetAllowed(widgetId, model) {
  const access = (model && model.access) || {};
  if (widgetId === "salesLabor") return !!(access.sales || (model && model.canSales));
  if (widgetId === "scorecards" || widgetId === "quickActions" || widgetId === "alertFeed" || widgetId === "links") return true;
  if (widgetId === "summaryTiles") return !!(access.todos || access.audits || access.certs || access.logs);
  if (widgetId === "checklists") return !!access.logs;
  if (widgetId === "weekTodos" || widgetId === "pastDue") return !!access.todos;
  if (widgetId === "audits") return !!access.audits;
  if (widgetId === "recentActivity") return !!(access.certs || access.audits);
  if (widgetId === "certifications") return !!access.certs;
  if (widgetId === "shortcuts") return !!(access.people || (model && model.isAdmin));
  if (widgetId === "myShifts") return ((model && model.stores) || []).some((store) => RANCH[String((store && store.code) || store || "").toUpperCase()]);
  return false;
}

export function allowedWidgets(model) {
  return HOME_WIDGETS.filter((item) => widgetAllowed(item.id, model));
}

function cleanName(value) {
  return String(value == null ? "" : value).trim();
}

export function validateLayoutName(name) {
  const trimmed = cleanName(name);
  if (!trimmed) return "Give this layout a name.";
  if (trimmed.length > MAX_LAYOUT_NAME) return "Use 40 characters or fewer for the name.";
  return "";
}

export function cleanColumn(value) {
  const column = String(value || "").trim().toLowerCase();
  if (column === "left" || column === "right" || column === "1" || column === "1 col" || column === "col" || column === "one" || column === "medium") return "one";
  if (column === "full" || column === "2" || column === "2 cols" || column === "two" || column === "large") return "two";
  if (column === "half" || column === "1/2" || column === "1/2 col" || column === "small") return "half";
  return "two";
}

export function homeWidgetDefaultSize(widgetId) {
  return HOME_WIDGET_DEFAULT_SIZE[widgetId] || "one";
}

export function homeWidgetDesignWidth(widgetId) {
  return homeWidgetDefaultSize(widgetId);
}

export function homeWidgetColumnWidth(column, canvasWidth, gap) {
  const size = cleanColumn(column);
  const tracks = size === "half" ? 1 : size === "one" ? 2 : 4;
  const width = Number(canvasWidth);
  const space = Number(gap);
  const gutter = Number.isFinite(space) ? space : HOME_WIDGET_GRID_GAP;
  if (!Number.isFinite(width) || width <= 0) return 0;
  const track = (width - gutter * 3) / 4;
  return track * tracks + gutter * (tracks - 1);
}

export function homeWidgetBoxScale(actualWidth, defaultWidth) {
  const actual = Number(actualWidth);
  const design = Number(defaultWidth);
  if (!Number.isFinite(actual) || actual <= 0 || !Number.isFinite(design) || design <= 0) return 1;
  return actual / design;
}

export function homeWidgetTypeScale(boxScale) {
  const box = Number(boxScale);
  if (!Number.isFinite(box) || box <= 0) return 1;
  const raw = 1 + (box - 1) * HOME_WIDGET_TYPE_DAMPING;
  return Math.min(HOME_WIDGET_TYPE_MAX, Math.max(HOME_WIDGET_TYPE_MIN, raw));
}

export function homeWidgetScale(actualWidth, options) {
  const opts = options || {};
  const viewport = opts.viewportWidth;
  if (viewport != null && Number(viewport) < HOME_DESKTOP_MIN_WIDTH) return 1;
  const defaultWidth = Number(opts.designWidth) > 0
    ? Number(opts.designWidth)
    : homeWidgetColumnWidth(homeWidgetDefaultSize(opts.widgetId), opts.canvasWidth);
  return homeWidgetBoxScale(actualWidth, defaultWidth);
}

export function homeWidgetScaledHeight(designHeight, scale) {
  const height = Number(designHeight);
  const factor = Number(scale);
  if (!Number.isFinite(height) || height < 0) return 0;
  if (!Number.isFinite(factor) || factor <= 0) return height;
  return height * factor;
}

export function homeWidgetScaleForSize(size, widgetId) {
  const chosen = cleanColumn(size);
  const designed = homeWidgetDefaultSize(widgetId);
  const chosenTracks = chosen === "half" ? 1 : chosen === "one" ? 2 : 4;
  const designedTracks = designed === "half" ? 1 : designed === "one" ? 2 : 4;
  return chosenTracks / designedTracks;
}

export function homeWidgetUsesOwnLayout(widgetId) {
  // Quick apps choose columns from the rendered width so names stay readable.
  return widgetId === "links";
}

export function cleanStyle(value) {
  const style = String(value == null ? "" : value).trim();
  if (!style) return DEFAULT_WIDGET_STYLE;
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(style)) return DEFAULT_WIDGET_STYLE;
  return style;
}

export function isPinnedWidget(widgetId) {
  return PINNED_HOME_WIDGETS.indexOf(String(widgetId || "")) !== -1;
}

function cleanWidget(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = String(raw.id || "").trim();
  if (WIDGET_IDS.indexOf(id) === -1) return null;
  return {
    id,
    enabled: isPinnedWidget(id) ? true : (raw.enabled === true || raw.enabled === "true" || raw.enabled === 1),
    column: cleanColumn(raw.column),
    style: cleanStyle(raw.style),
  };
}

export function ensurePinnedWidgets(widgets) {
  const list = (widgets || []).map((item) => Object.assign({}, item));
  PINNED_HOME_WIDGETS.forEach((id) => {
    const index = list.findIndex((item) => item && item.id === id);
    if (index === -1) {
      list.unshift({ id, enabled: true, column: "two", style: DEFAULT_WIDGET_STYLE });
      return;
    }
    list[index] = Object.assign({}, list[index], {
      enabled: true,
      column: cleanColumn(list[index].column),
      style: cleanStyle(list[index].style),
    });
  });
  return list;
}

function cleanLayoutId(value) {
  const id = String(value || "").trim();
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return "";
  if (id === DEFAULT_HOME_LAYOUT_ID || LEGACY_LAYOUT_IDS[id] || id === "scratch") return "";
  return id;
}

function cleanStarter(value) {
  const starter = String(value || "").trim();
  return STARTER_IDS.indexOf(starter) === -1 ? "scratch" : starter;
}

function mergeWidgets(saved, starter) {
  const byId = {};
  (saved || []).forEach((item) => {
    const widget = cleanWidget(item);
    if (widget && !byId[widget.id]) byId[widget.id] = widget;
  });
  const ordered = [];
  (saved || []).forEach((item) => {
    const widget = cleanWidget(item);
    if (!widget || ordered.some((row) => row.id === widget.id)) return;
    ordered.push(widget);
  });
  starterWidgets(starter).forEach((item) => {
    if (isPinnedWidget(item.id)) return;
    if (!ordered.some((row) => row.id === item.id)) {
      ordered.push(Object.assign({}, item, { enabled: false }));
    }
  });
  return ensurePinnedWidgets(ordered);
}

function cleanLayout(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = cleanLayoutId(raw.id);
  const name = cleanName(raw.name);
  if (!id || !name || name.length > MAX_LAYOUT_NAME) return null;
  const starter = cleanStarter(raw.starter);
  return {
    id,
    name,
    starter,
    widgets: mergeWidgets(raw.widgets, starter),
  };
}

export function parseHomeLayoutConfig(raw) {
  const fallback = emptyHomeLayoutConfig();
  let value = raw;
  if (typeof raw === "string") {
    const text = raw.trim();
    if (!text) return fallback;
    try { value = JSON.parse(text); } catch (err) { return fallback; }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return fallback;
  const layouts = [];
  const seen = {};
  (Array.isArray(value.layouts) ? value.layouts : []).forEach((item) => {
    if (layouts.length >= MAX_CUSTOM_LAYOUTS) return;
    const layout = cleanLayout(item);
    if (!layout || seen[layout.id]) return;
    seen[layout.id] = true;
    layouts.push(layout);
  });
  let activeId = String(value.activeId || "").trim();
  if (activeId !== DEFAULT_HOME_LAYOUT_ID && !seen[activeId]) activeId = DEFAULT_HOME_LAYOUT_ID;
  if (LEGACY_LAYOUT_IDS[activeId] || LAYOUT_IDS.indexOf(activeId) === -1 && !seen[activeId]) {
    activeId = DEFAULT_HOME_LAYOUT_ID;
  }
  return { activeId, layouts };
}

export function validateHomeLayoutConfig(raw) {
  const parsed = parseHomeLayoutConfig(raw);
  if (raw && typeof raw === "object" && Array.isArray(raw.layouts) && raw.layouts.length > MAX_CUSTOM_LAYOUTS) {
    return { ok: false, message: CUSTOM_LAYOUT_CAP_MESSAGE, config: parsed };
  }
  const layouts = Array.isArray(raw && raw.layouts) ? raw.layouts : [];
  for (let i = 0; i < layouts.length; i += 1) {
    const nameError = validateLayoutName(layouts[i] && layouts[i].name);
    if (nameError) return { ok: false, message: nameError, config: parsed };
    if (!cleanLayoutId(layouts[i] && layouts[i].id)) {
      return { ok: false, message: "That layout could not be saved.", config: parsed };
    }
    const widgets = Array.isArray(layouts[i] && layouts[i].widgets) ? layouts[i].widgets : [];
    for (let w = 0; w < widgets.length; w += 1) {
      if (!cleanWidget(widgets[w])) {
        return { ok: false, message: "That layout could not be saved.", config: parsed };
      }
    }
  }
  return { ok: true, message: "", config: parsed };
}

export function findCustomLayout(config, layoutId) {
  const id = String(layoutId || "").trim();
  return ((config && config.layouts) || []).find((item) => item.id === id) || null;
}

export function resolveActiveLayoutId(config) {
  const parsed = parseHomeLayoutConfig(config);
  if (parsed.activeId === DEFAULT_HOME_LAYOUT_ID) return DEFAULT_HOME_LAYOUT_ID;
  return findCustomLayout(parsed, parsed.activeId) ? parsed.activeId : DEFAULT_HOME_LAYOUT_ID;
}

function readLegacyLayoutId(storage, email) {
  if (!storage || !email) return "";
  try { return storage.getItem(homeLayoutKey(email)) || ""; } catch (err) { return ""; }
}

export function readHomeLayoutConfig(storage, user) {
  const fallback = emptyHomeLayoutConfig();
  if (user && user.homeLayoutConfig) return parseHomeLayoutConfig(user.homeLayoutConfig);
  if (!storage || !user || !user.email) return fallback;
  let saved = "";
  try { saved = storage.getItem(homeLayoutConfigKey(user.email)) || ""; } catch (err) { saved = ""; }
  if (saved) return parseHomeLayoutConfig(saved);
  const legacy = readLegacyLayoutId(storage, user.email);
  if (legacy === DEFAULT_HOME_LAYOUT_ID) return { activeId: DEFAULT_HOME_LAYOUT_ID, layouts: [] };
  return fallback;
}

export function writeHomeLayoutConfig(storage, email, config) {
  if (!storage || !email) return false;
  const parsed = parseHomeLayoutConfig(config);
  try {
    storage.setItem(homeLayoutConfigKey(email), JSON.stringify(parsed));
    storage.setItem(homeLayoutKey(email), parsed.activeId);
    return true;
  } catch (err) {
    return false;
  }
}

export function readHomeLayout(storage, user, stores) {
  void stores;
  return resolveActiveLayoutId(readHomeLayoutConfig(storage, user));
}

export function writeHomeLayout(storage, email, layoutId) {
  if (!storage || !email) return false;
  const current = readHomeLayoutConfig(storage, { email });
  const nextId = String(layoutId || "").trim();
  if (nextId !== DEFAULT_HOME_LAYOUT_ID && !findCustomLayout(current, nextId)) return false;
  current.activeId = nextId;
  return writeHomeLayoutConfig(storage, email, current);
}

export function newCustomLayoutId() {
  return "custom-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

export function moveWidget(widgets, widgetId, direction) {
  const list = (widgets || []).map((item) => Object.assign({}, item));
  const index = list.findIndex((item) => item.id === widgetId);
  if (index < 0) return list;
  const next = direction < 0 ? index - 1 : index + 1;
  if (next < 0 || next >= list.length) return list;
  const swap = list[index];
  list[index] = list[next];
  list[next] = swap;
  return list;
}

export function placeWidget(widgets, widgetId, targetId) {
  const list = (widgets || []).map((item) => Object.assign({}, item));
  const from = list.findIndex((item) => item.id === widgetId);
  const to = list.findIndex((item) => item.id === targetId);
  if (from < 0 || to < 0 || from === to) return list;
  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved);
  return list;
}

export function placedWidgets(widgets) {
  return (widgets || []).filter((item) => item && item.enabled);
}

export function unusedWidgets(widgets, model) {
  const placed = {};
  placedWidgets(widgets).forEach((item) => { placed[item.id] = true; });
  return allowedWidgets(model).filter((item) => !placed[item.id] && !isPinnedWidget(item.id));
}

export function addWidget(widgets, widgetId, targetId) {
  const id = String(widgetId || "").trim();
  if (WIDGET_IDS.indexOf(id) === -1) return (widgets || []).map((item) => Object.assign({}, item));
  const list = (widgets || []).map((item) => Object.assign({}, item));
  let item = list.find((row) => row.id === id);
  if (!item) {
    item = { id, enabled: true, column: isPinnedWidget(id) ? "two" : "one", style: DEFAULT_WIDGET_STYLE };
    list.push(item);
  }
  item.enabled = true;
  if (!item.column) item.column = isPinnedWidget(id) ? "two" : "one";
  item.column = cleanColumn(item.column);
  item.style = cleanStyle(item.style);
  if (targetId && targetId !== id) return placeWidget(list, id, targetId);
  return ensurePinnedWidgets(list);
}

export function removeWidget(widgets, widgetId) {
  const id = String(widgetId || "").trim();
  const list = (widgets || []).map((item) => Object.assign({}, item));
  if (isPinnedWidget(id)) return ensurePinnedWidgets(list);
  const item = list.find((row) => row.id === id);
  if (item) item.enabled = false;
  return ensurePinnedWidgets(list);
}

export function resizeWidget(widgets, widgetId, size) {
  const id = String(widgetId || "").trim();
  const list = (widgets || []).map((item) => Object.assign({}, item));
  const item = list.find((row) => row.id === id);
  if (item) item.column = cleanColumn(size);
  return ensurePinnedWidgets(list);
}

export function movePlacedWidget(widgets, widgetId, direction) {
  const list = (widgets || []).map((item) => Object.assign({}, item));
  const placed = list.filter((item) => item.enabled);
  const index = placed.findIndex((item) => item.id === widgetId);
  if (index < 0) return ensurePinnedWidgets(list);
  const next = direction < 0 ? index - 1 : index + 1;
  if (next < 0 || next >= placed.length) return ensurePinnedWidgets(list);
  const from = list.findIndex((item) => item.id === placed[index].id);
  const to = list.findIndex((item) => item.id === placed[next].id);
  const swap = list[from];
  list[from] = list[to];
  list[to] = swap;
  return ensurePinnedWidgets(list);
}

function padDatePart(value) {
  return (value < 10 ? "0" : "") + value;
}

export function localCalendarDate(now) {
  const date = now == null ? new Date() : (now instanceof Date ? now : new Date(now));
  if (Number.isNaN(date.getTime())) return "";
  return date.getFullYear() + "-" + padDatePart(date.getMonth() + 1) + "-" + padDatePart(date.getDate());
}

export function salesLaborCollapseKey(user, viewingAs) {
  const email = String(user && user.email || "").trim().toLowerCase();
  if (!email) return "";
  let scope = email;
  if (viewingAs) {
    if (viewingAs.userId) scope += ".viewas." + String(viewingAs.userId);
    else if (viewingAs.role) scope += ".viewas-role." + String(viewingAs.role);
    else scope += ".viewas";
  }
  return "b6audit.salesLaborCollapsed." + scope;
}

export function isSalesLaborCollapsed(storage, user, viewingAs, now) {
  const key = salesLaborCollapseKey(user, viewingAs);
  if (!storage || !key) return false;
  let saved = "";
  try { saved = storage.getItem(key) || ""; } catch (err) { saved = ""; }
  const today = localCalendarDate(now);
  if (!saved) return false;
  if (saved !== today) {
    try {
      if (typeof storage.removeItem === "function") storage.removeItem(key);
      else storage.setItem(key, "");
    } catch (err) {}
    return false;
  }
  return true;
}

export function setSalesLaborCollapsed(storage, user, viewingAs, collapsed, now) {
  const key = salesLaborCollapseKey(user, viewingAs);
  if (!storage || !key) return false;
  try {
    if (collapsed) storage.setItem(key, localCalendarDate(now));
    else if (typeof storage.removeItem === "function") storage.removeItem(key);
    else storage.setItem(key, "");
    return true;
  } catch (err) {
    return false;
  }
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
    dueTime: String(todo.dueTime || ""),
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
    dueTime: String(item.dueTime || ""),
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
    sales: !!input.canSales,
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
    dueTime: item.dueTime || "",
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
    canSales: access.sales,
    access,
  };
}

export function filterByStore(items, storeCode) {
  const code = String(storeCode || "").toUpperCase();
  if (!code || code === "ALL") return items || [];
  return (items || []).filter((item) => String(item.store || "").toUpperCase().split(/[,|]/).map((part) => part.trim()).indexOf(code) !== -1);
}
