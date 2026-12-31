import { api } from "./api.js";
import { readScreenCache, writeScreenCache, skeletonHtml } from "./screen-cache.js";
import { focusedControl, sameJson } from "./refresh-guard.js";
import { calendarDayKey, formatChicagoWhen } from "./dates.js";
import { fillBuilderAreaNav } from "./builder.js";
import { openChecklistPoster } from "./checklist-qr.js";
import { readHomeStore, writeHomeStore } from "./home-layout.js";
import { uploadLogPhoto } from "./media.js";
import {
  LOG_TYPES,
  WASTE_REASONS,
  clockInputValue,
  formatClock,
  logTypeLabel,
  parseClock,
  scheduleSummary,
  money,
  rangeLabel,
  readingState,
  scheduleSlots,
  statusLabel,
  wasteDollars,
} from "./log-rules.js";
import { appendRecordDelete, canDeleteRecords, setHashQuiet } from "./record-delete.js";
import { hasCapability, hasCapabilityAtStore, isAdmin } from "./roles.js";
import { hashForRoute } from "./routes.js";
import { logOpenUrl, storeLabel, storesForPoster } from "./start-link.js";

let renderToken = 0;
let lastLogsToday = null;

export function invalidateLogsView() {
  renderToken += 1;
  lastLogsToday = null;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function go(route) {
  location.hash = hashForRoute(route);
}

function whenLabel(iso) {
  return formatChicagoWhen(iso);
}

function pageStores(extras) {
  return (extras && extras.stores) || [];
}

function pickStore(route, stores, storage, email) {
  const allowed = stores.map((store) => String(store.code || "").toUpperCase());
  const asked = String(route.store || "").toUpperCase();
  if (allowed.indexOf(asked) !== -1) return asked;
  const saved = readHomeStore(storage, email, stores);
  if (saved && saved !== "ALL" && allowed.indexOf(saved) !== -1) return saved;
  return allowed[0] || "";
}

function storePicker(stores, current, onChange) {
  if (stores.length < 2) return null;
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Store");
  stores.forEach((store) => {
    const option = document.createElement("option");
    option.value = String(store.code || "").toUpperCase();
    option.textContent = (store.code || "") + " — " + (store.label || storeLabel(store.code));
    select.appendChild(option);
  });
  select.value = current;
  select.addEventListener("change", () => onChange(select.value));
  return select;
}

function back(href, text) {
  const row = el("p", "nav-row");
  const link = el("a", "button", text);
  link.href = href;
  row.appendChild(link);
  return row;
}

function photoControl(store, keys, statusNode) {
  const wrap = el("div", "log-photo");
  const button = el("button", "secondary", keys.length ? "Add another photo" : "Add photo");
  button.type = "button";
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.className = "visually-hidden";
  const count = el("p", "muted", keys.length ? keys.length + " photo" + (keys.length === 1 ? "" : "s") + " attached" : "");
  button.addEventListener("click", () => input.click());
  input.addEventListener("change", async () => {
    const file = input.files && input.files[0];
    input.value = "";
    if (!file) return;
    button.disabled = true;
    statusNode.textContent = "Uploading photo…";
    try {
      const saved = await uploadLogPhoto(api, file, store);
      keys.push(saved.objectKey);
      count.textContent = keys.length + " photo" + (keys.length === 1 ? "" : "s") + " attached";
      button.textContent = "Add another photo";
      statusNode.textContent = "Photo added.";
    } catch (err) {
      statusNode.textContent = err.message || "That photo did not upload.";
    } finally {
      button.disabled = false;
    }
  });
  wrap.append(button, input, count);
  return wrap;
}

export async function renderLogs(route, user, extras) {
  const root = document.getElementById("logsRoot");
  if (!root) return;
  const token = ++renderToken;
  const name = route && route.name;
  if (name && name !== "logs") root.innerHTML = skeletonHtml("Loading checklists…", 3);
  try {
    if (name === "logs-open") await openFromQr(root, route, user, extras, token);
    else if (name === "logs-fill") await paintFill(root, route, user, token);
    else if (name === "logs-history") await paintHistory(root, route, user, extras, token);
    else if (name === "logs-template") await paintEditor(root, route, user, extras, token);
    else if (name === "logs-templates") await paintTemplateList(root, route, user, extras, token);
    else await paintToday(root, route, user, extras, token);
  } catch (err) {
    if (token !== renderToken) return;
    root.innerHTML = "";
    root.append(el("h1", "", "Checklists"), el("p", "error", err.message || "Checklists could not be opened."));
  }
}

export async function renderBuilderChecklists(route, user, extras) {
  const root = document.getElementById("builderChecklistsRoot");
  if (!root) return;
  const token = ++renderToken;
  const name = route && route.name;
  if (name === "builder-checklist" || !readScreenCache(user, "logTemplates")) {
    root.innerHTML = "";
    root.appendChild(el("p", "muted", "Loading checklists…"));
  }
  try {
    if (name === "builder-checklist") await paintEditor(root, route, user, extras, token);
    else await paintTemplateList(root, route, user, extras, token);
  } catch (err) {
    if (token !== renderToken) return;
    root.innerHTML = "";
    root.append(el("h1", "", "Checklist templates"), el("p", "error", err.message || "Checklists could not be opened."));
  }
}

function todayWithoutEntry(data, entryId) {
  const id = String(entryId || "");
  if (!data || !Array.isArray(data.items)) return null;
  return Object.assign({}, data, {
    items: data.items.map((item) => {
      if (!id || String(item.entryId || "") !== id) return item;
      const status = item.status === "done" || item.status === "done_issues" ? "due" : item.status;
      return Object.assign({}, item, { entryId: "", completedByName: "", completedAt: "", status });
    }),
  });
}

function showLogsToday(root, data, user, store) {
  renderToken += 1;
  setHashQuiet(hashForRoute({ name: "logs", store }));
  const stores = (data && data.stores) || [];
  drawToday(root, data, user, { stores, storage: localStorage }, store);
}

async function paintToday(root, route, user, extras, token) {
  const stores = pageStores(extras);
  const store = pickStore(route, stores, extras && extras.storage, user && user.email);
  if (!store) {
    root.innerHTML = "";
    root.append(el("h1", "", "Checklists"), el("p", "muted", "Your account is not on a store yet."));
    return;
  }
  // Repeat visits draw the last checklist list for this store right away.
  const cached = readScreenCache(user, "logsToday", store);
  let painted = false;
  if (cached) {
    try {
      lastLogsToday = cached;
      drawToday(root, cached, user, extras, store);
      painted = true;
    } catch (err) { painted = false; }
  }
  if (!painted) {
    root.innerHTML = skeletonHtml("Loading checklists…", 3);
  }
  let data;
  try {
    data = await loadLogsToday(store, extras);
  } catch (err) {
    if (painted) return;
    throw err;
  }
  if (token !== renderToken) return;
  lastLogsToday = data;
  writeScreenCache(user, "logsToday", data, store);
  if (!(painted && (focusedControl(root) || sameJson(cached, data)))) {
    drawToday(root, data, user, extras, store);
  }
  // Reminder email and overdue scans used to run inside listLogsToday and
  // held the first Checklists paint. Kick them off after the list is on screen.
  if (!(extras && extras.viewingAs)) {
    api("runChecklistReminders").catch(() => {});
  }
}

async function loadLogsToday(store, extras) {
  let data = await api("listLogsToday", { store });
  if (data && data.needsSetup && !(extras && extras.viewingAs)) {
    await api("ensureChecklistSheets");
    data = await api("listLogsToday", { store }, { fresh: true });
  }
  return data;
}

function drawToday(root, data, user, extras, store) {
  const stores = pageStores(extras);
  root.textContent = "";
  root.appendChild(back("#/home", "← Home"));
  root.appendChild(el("h1", "", "Checklists"));
  root.appendChild(el("p", "muted", "Today's logs for this store. These are separate from scored audits."));
  const tools = el("div", "log-toolbar");
  const picker = storePicker(stores, store, (next) => {
    writeHomeStore(extras && extras.storage, user && user.email, next);
    go({ name: "logs", store: next });
  });
  if (picker) tools.appendChild(picker);
  if (hasCapability(user, "logs.report") && !onStoreIpad()) {
    const history = el("a", "button secondary", "History");
    history.href = hashForRoute({ name: "logs-history", store });
    tools.appendChild(history);
  }
  if (hasCapability(user, "logs.edit")) {
    const edit = el("a", "button secondary", "Edit templates");
    edit.href = "#/logs/templates";
    tools.appendChild(edit);
  }
  root.appendChild(tools);
  const waste = data.waste && data.waste[store];
  if (waste && (data.items || []).some((item) => item.kind === "waste")) {
    const totals = el("div", "log-waste-banner");
    totals.append(el("strong", "", "Food waste"));
    totals.append(el("span", "", "Today " + money(waste.today)));
    totals.append(el("span", "", "This week " + money(waste.week)));
    root.appendChild(totals);
  }
  const followUps = data.followUps || [];
  if (followUps.length) {
    const flag = el("div", "log-flag");
    const followCount = followUps.length;
    const followWord = followCount === 1 ? "temperature still needs" : "temperatures still need";
    flag.append(el("strong", "", followCount + " " + followWord + " a follow-up"));
    followUps.slice(0, 3).forEach((item) => {
      flag.append(el("p", "", item.label + " · " + item.reading + "°F · " + (item.slotLabel || item.dayKey)));
    });
    if (hasCapabilityAtStore(user, store, "logs.report") && !onStoreIpad()) {
      const link = el("a", "", "Review follow-ups");
      link.href = hashForRoute({ name: "logs-history", store });
      flag.appendChild(link);
    }
    root.appendChild(flag);
  }
  const items = data.items || [];
  if (!items.length) root.appendChild(el("p", "muted", "Nothing is scheduled for this store today."));
  items.forEach((item) => {
    const card = el("a", "log-card");
    card.href = hashForRoute({
      name: "logs-fill",
      templateId: item.templateId,
      store: item.store,
      dayKey: item.dayKey,
      slotKey: item.slotKey,
    });
    const copy = el("div", "");
    copy.append(el("strong", "", item.name));
    const bits = [logTypeLabel(item), item.dueLabel || item.slotLabel];
    if (item.completedByName) bits.push(item.completedByName);
    if (item.jobSignoff) bits.push(item.jobsDone + " of " + item.jobsTotal + " done · " + item.jobsLeft + " left");
    copy.append(el("p", "muted", bits.filter(Boolean).join(" · ")));
    card.append(copy, el("span", "log-pill " + item.status, statusLabel(item.status)));
    root.appendChild(card);
  });
}

async function paintFill(root, route, user, token) {
  const data = await api("getLogForm", {
    templateId: route.templateId,
    store: route.store,
    dayKey: calendarDayKey(route.dayKey) || route.dayKey,
    slotKey: route.slotKey,
  });
  if (token !== renderToken) return;
  drawFill(root, data, user, route.store);
}

function onStoreIpad() {
  return typeof document !== "undefined" && document.documentElement.classList.contains("store-ipad-person");
}

function jobWhen(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function jobProgressBox(data) {
  const box = el("div", "log-job-progress");
  box.append(el("strong", "log-job-counts", data.jobsDone + " done · " + data.jobsLeft + " left"));
  const total = Number(data.jobsTotal) || 0;
  const bar = el("div", "log-job-bar");
  const fill = el("span", "");
  fill.style.width = (total ? Math.round((data.jobsDone / total) * 100) : 0) + "%";
  bar.appendChild(fill);
  box.appendChild(bar);
  if (data.periodEnded) {
    box.appendChild(el("p", "muted", data.jobsLeft ? data.jobsLeft + (data.jobsLeft === 1 ? " job was" : " jobs were") + " missed." : "Every job was done."));
  } else {
    box.appendChild(el("p", "muted", "Each job saves as soon as it is checked. Jobs done so far stay checked until " + (data.weekly ? "the week ends." : "the day ends.")));
  }
  const open = data.openJobs || [];
  if (open.length) {
    const details = document.createElement("details");
    details.className = "log-job-open";
    details.open = !!data.canManageJobs;
    const summary = document.createElement("summary");
    summary.textContent = (data.periodEnded ? "Missed jobs (" : "Still open (") + open.length + ")";
    details.appendChild(summary);
    const list = document.createElement("ul");
    open.forEach((label) => list.appendChild(el("li", "", label)));
    details.appendChild(list);
    box.appendChild(details);
  }
  return box;
}

function drawJobFill(root, data, user, store) {
  root.innerHTML = "";
  root.appendChild(back(hashForRoute({ name: "logs", store: store || data.store }), "← Today's checklists"));
  root.appendChild(el("h1", "", data.template.name || "Checklist"));
  root.appendChild(el("p", "log-when", [data.storeLabel || data.store, data.slotLabel].filter(Boolean).join(" · ")));
  const progress = jobProgressBox(data);
  root.appendChild(progress);
  const status = el("p", "muted", "");
  status.setAttribute("role", "status");
  const list = el("div", "log-job-list");
  (data.items || []).forEach((item) => {
    const line = el("div", "log-line log-job" + (item.checked ? " is-done" : "") + (item.missed ? " is-missed" : ""));
    const card = el("label", "log-check");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = !!item.checked;
    box.dataset.itemId = String(item.itemId);
    if (data.periodEnded || (item.checked && !item.canUncheck)) box.disabled = true;
    const copy = el("span", "");
    copy.append(el("strong", "", item.label));
    if (item.help) copy.append(el("small", "muted", item.help));
    if (item.checked) {
      copy.append(el("small", "log-job-credit", "✓ " + (item.checkedByName || "Checked") + (item.checkedAt ? " · " + jobWhen(item.checkedAt) : "")));
    } else if (item.missed) {
      copy.append(el("small", "log-job-missed", "Missed"));
    }
    card.append(box, copy);
    line.appendChild(card);
    box.addEventListener("change", async () => {
      const want = box.checked;
      box.disabled = true;
      status.textContent = "Saving…";
      try {
        const saved = await api("saveLogJob", {
          templateId: data.template.templateId,
          store: data.store,
          dayKey: data.dayKey,
          slotKey: data.slotKey,
          itemId: item.itemId,
          checked: want,
        });
        drawJobFill(root, saved, user, data.store);
        const note = root.querySelector(".log-job-list ~ [role=status]");
        if (note) note.textContent = want ? "Saved." : "Unchecked.";
      } catch (err) {
        box.checked = !want;
        box.disabled = false;
        status.textContent = err.message || "Could not save.";
      }
    });
    list.appendChild(line);
  });
  root.append(list, status);
}

function drawFill(root, data, user, store) {
  if (data.jobSignoff) {
    drawJobFill(root, data, user, store);
    return;
  }
  root.innerHTML = "";
  const backHref = hashForRoute({ name: "logs", store: store || data.store });
  root.appendChild(back(backHref, "← Today's checklists"));
  root.appendChild(el("h1", "", data.template.name || "Checklist"));
  const intro = el("p", "muted", "");
  const kind = data.template.kind || data.template.logType;
  if (kind === "temp") intro.textContent = "Type each temperature in °F. A number outside the safe range turns red. Write what you did, add a photo if you have one, and take it again.";
  else if (kind === "waste") intro.textContent = "Enter the quantity wasted. The dollar amount uses the cost set on the template.";
  else intro.textContent = "Check each line when it is done. A note or photo is optional.";
  root.appendChild(intro);
  root.appendChild(el("p", "log-when", [data.storeLabel || data.store, data.slotLabel].filter(Boolean).join(" · ")));
  if (data.occurrence && data.occurrence.completedByName) {
    root.appendChild(el("p", "muted", "Last saved by " + data.occurrence.completedByName + (data.occurrence.completedAt ? " · " + whenLabel(data.occurrence.completedAt) : "")));
  }
  const form = document.createElement("form");
  form.className = "log-form";
  const status = el("p", "muted", "");
  status.setAttribute("role", "status");
  const answers = {};
  (data.items || []).forEach((item) => {
    answers[item.itemId] = {
      checked: !!item.checked,
      note: item.note || "",
      mediaKeys: (item.mediaKeys || []).slice(),
      reading: item.reading || "",
      correctiveNote: item.correctiveNote || "",
      correctiveMedia: (item.correctiveMedia || []).slice(),
      recheckReading: item.recheckReading || "",
      reason: item.reason || "",
      quantity: item.reading || "",
    };
  });
  if (kind === "temp") data.items.forEach((item) => form.appendChild(tempBlock(item, answers[item.itemId], data.store, status)));
  else if (kind === "waste") {
    const total = el("p", "log-total", "");
    data.items.forEach((item) => form.appendChild(wasteBlock(item, answers[item.itemId], () => {
      const sum = data.items.reduce((acc, row) => acc + wasteDollars(answers[row.itemId].quantity, row.costPerUnit), 0);
      total.textContent = "This log " + money(sum);
    })));
    form.appendChild(total);
  } else data.items.forEach((item) => form.appendChild(checkBlock(item, answers[item.itemId], data.store, status)));
  const save = el("button", "log-save", "Save checklist");
  save.type = "submit";
  form.append(status, el("div", "log-submit-bar", null) );
  const submitBar = form.querySelector(".log-submit-bar");
  submitBar.appendChild(save);
  if (data.occurrence && data.occurrence.entryId) {
    appendRecordDelete(submitBar, user, {
      kind: "log",
      label: [data.template && data.template.name, data.store, data.dayKey].filter(Boolean).join(" · "),
      action: "deleteLogEntry",
      payload: { entryId: data.occurrence.entryId },
    }, (saved) => {
      const storeCode = data.store || store;
      const entryId = data.occurrence && data.occurrence.entryId;
      const next = (saved && Array.isArray(saved.items)) ? saved : todayWithoutEntry(lastLogsToday, entryId);
      if (!next) {
        go({ name: "logs", store: storeCode });
        return;
      }
      lastLogsToday = next;
      showLogsToday(root, next, user, storeCode);
    });
  }
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    save.disabled = true;
    status.textContent = "Saving…";
    try {
      const payload = (data.items || []).map((item) => {
        const row = answers[item.itemId];
        if (kind === "temp") {
          return {
            itemId: item.itemId,
            reading: row.reading,
            correctiveNote: row.correctiveNote,
            correctiveMedia: row.correctiveMedia,
            recheckReading: row.recheckReading,
          };
        }
        if (kind === "waste") {
          return { itemId: item.itemId, quantity: row.quantity, reason: row.reason };
        }
        return { itemId: item.itemId, checked: row.checked, note: row.note, mediaKeys: row.mediaKeys };
      });
      const saved = await api("submitLog", {
        templateId: data.template.templateId,
        store: data.store,
        dayKey: data.dayKey,
        slotKey: data.slotKey,
        answers: payload,
      });
      drawFill(root, saved, user, data.store);
      const note = root.querySelector(".log-form [role=status]");
      if (note) note.textContent = saved.emailMessage || "Saved.";
    } catch (err) {
      status.textContent = err.message || "Could not save.";
      save.disabled = false;
    }
  });
  root.appendChild(form);
}

function checkBlock(item, row, store, status) {
  const card = el("label", "log-check");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = !!row.checked;
  box.addEventListener("change", () => { row.checked = box.checked; });
  const copy = el("span", "");
  copy.append(el("strong", "", item.label));
  if (item.help) copy.append(el("small", "muted", item.help));
  card.append(box, copy);
  const extra = el("div", "log-extra");
  const note = document.createElement("textarea");
  note.rows = 2;
  note.placeholder = "Note (optional)";
  note.value = row.note || "";
  note.addEventListener("input", () => { row.note = note.value; });
  extra.append(note, photoControl(store, row.mediaKeys, status));
  const wrap = el("div", "log-line");
  wrap.append(card, extra);
  return wrap;
}

function tempBlock(item, row, store, status) {
  const card = el("div", "log-temp");
  const top = el("div", "log-temp-top");
  top.append(el("strong", "", item.label), el("span", "muted", item.rangeLabel || rangeLabel(item.minF, item.maxF)));
  const field = el("label", "", "Temperature °F");
  const input = document.createElement("input");
  input.type = "number";
  input.inputMode = "decimal";
  input.step = "0.1";
  input.className = "log-number";
  input.value = row.reading;
  input.setAttribute("aria-label", item.label + " temperature");
  const fix = el("div", "log-correct");
  const alert = el("p", "log-alert", "Outside the safe range. Write what you did, then take the temperature again.");
  const note = document.createElement("textarea");
  note.rows = 3;
  note.placeholder = "What did you do?";
  note.value = row.correctiveNote || "";
  note.addEventListener("input", () => { row.correctiveNote = note.value; });
  const againLabel = el("label", "", "Recheck °F");
  const again = document.createElement("input");
  again.type = "number";
  again.inputMode = "decimal";
  again.step = "0.1";
  again.className = "log-number";
  again.value = row.recheckReading;
  again.setAttribute("aria-label", item.label + " recheck");
  again.addEventListener("input", () => {
    row.recheckReading = again.value;
    paintRecheck();
  });
  const recheckNote = el("p", "muted", "");
  function paintRecheck() {
    const state = readingState(again.value, item.minF, item.maxF);
    again.classList.toggle("is-bad", !state.missing && state.outOfRange);
    if (!again.value) recheckNote.textContent = "";
    else if (state.outOfRange) recheckNote.textContent = "Still outside the range. This stays as a follow-up until it is back in range or a manager resolves it.";
    else recheckNote.textContent = "Recheck is back in range.";
  }
  function paint() {
    const state = readingState(input.value, item.minF, item.maxF);
    const bad = !state.missing && state.outOfRange;
    card.classList.toggle("is-bad", bad);
    fix.hidden = !bad;
    input.classList.toggle("is-bad", bad);
  }
  input.addEventListener("input", () => {
    row.reading = input.value;
    paint();
  });
  againLabel.appendChild(again);
  fix.append(alert, note, photoControl(store, row.correctiveMedia, status), againLabel, recheckNote);
  field.appendChild(input);
  card.append(top, field, fix);
  paint();
  paintRecheck();
  return card;
}

function wasteBlock(item, row, onChange) {
  const card = el("div", "log-waste-item");
  card.append(el("strong", "", item.label));
  card.append(el("p", "muted", money(item.costPerUnit) + " per " + (item.unit || "unit")));
  const qtyLabel = el("label", "", "Quantity (" + (item.unit || "units") + ")");
  const qty = document.createElement("input");
  qty.type = "number";
  qty.min = "0";
  qty.step = "0.01";
  qty.inputMode = "decimal";
  qty.className = "log-number";
  qty.value = row.quantity === "" || row.quantity == null ? "" : row.quantity;
  qty.setAttribute("aria-label", item.label + " quantity");
  const reasonLabel = el("label", "", "Reason");
  const reason = document.createElement("select");
  reason.appendChild(new Option("No waste", ""));
  WASTE_REASONS.forEach((name) => reason.appendChild(new Option(name, name)));
  if (row.reason && WASTE_REASONS.indexOf(row.reason) === -1) reason.appendChild(new Option(row.reason, row.reason));
  reason.value = row.reason || "";
  const line = el("p", "log-line-total", "");
  function paint() {
    row.quantity = qty.value;
    row.reason = reason.value;
    const dollars = wasteDollars(qty.value, item.costPerUnit);
    line.textContent = money(dollars);
    reasonLabel.hidden = !(Number(qty.value) > 0);
    onChange();
  }
  qty.addEventListener("input", paint);
  reason.addEventListener("change", paint);
  qtyLabel.appendChild(qty);
  reasonLabel.appendChild(reason);
  card.append(qtyLabel, reasonLabel, line);
  paint();
  return card;
}

function qrStoreChoices(template, extras) {
  const mine = pageStores(extras);
  if (template) return storesForPoster(template, mine);
  return mine;
}

async function openFromQr(root, route, user, extras, token) {
  let store = String(route.store || "").toUpperCase();
  if (!store) {
    const listed = await api("openLog", { templateId: route.templateId });
    if (token !== renderToken) return;
    const stores = qrStoreChoices(listed.template, extras).filter((item) => {
      const allowed = (listed.stores || []).map((row) => String(row.code || "").toUpperCase());
      if (!allowed.length) return true;
      return allowed.indexOf(String(item.code || "").toUpperCase()) !== -1;
    });
    const choices = stores.length ? stores : (listed.stores || []);
    if (choices.length === 1) store = String(choices[0].code || "").toUpperCase();
    else {
      root.innerHTML = "";
      root.append(el("h1", "", "Which store?"), el("p", "muted", "This checklist can be used at more than one store."));
      choices.forEach((item) => {
        const button = el("button", "log-card-btn", item.code + " — " + (item.label || ""));
        button.type = "button";
        button.addEventListener("click", () => go({ name: "logs-open", templateId: route.templateId, store: item.code }));
        root.appendChild(button);
      });
      if (!choices.length) root.appendChild(el("p", "muted", "This checklist is not used at your stores."));
      return;
    }
  }
  const data = await api("openLog", { templateId: route.templateId, store });
  if (token !== renderToken) return;
  const occ = data.occurrence;
  const dayKey = calendarDayKey(occ.dayKey) || occ.dayKey;
  const hash = hashForRoute({
    name: "logs-fill",
    templateId: occ.templateId,
    store: occ.store,
    dayKey,
    slotKey: occ.slotKey,
  });
  history.replaceState(null, "", hash);
  await paintFill(root, { templateId: occ.templateId, store: occ.store, dayKey, slotKey: occ.slotKey }, user, token);
}

async function paintHistory(root, route, user, extras, token) {
  const data = await api("listLogReport", {
    store: route.store || "",
    templateId: route.templateId || "",
    from: calendarDayKey(route.from) || route.from || "",
    to: calendarDayKey(route.to) || route.to || "",
  });
  if (token !== renderToken) return;
  root.innerHTML = "";
  root.appendChild(back(hashForRoute({ name: "logs", store: route.store || pickStore(route, pageStores(extras), extras && extras.storage, user && user.email) }), "← Today's checklists"));
  root.appendChild(el("h1", "", "Checklist history"));
  root.appendChild(el("p", "muted", "Completed logs, temperatures outside the safe range, and waste totals."));
  const filters = document.createElement("form");
  filters.className = "log-filters card";
  filters.append(
    labeled("Store", selectOf([{ code: "", label: "All my stores" }].concat(data.stores || []), route.store || "", "store")),
    labeled("Checklist", selectOf([{ templateId: "", name: "All checklists" }].concat(data.templates || []), route.templateId || "", "template")),
    labeled("From", dateInput("from", calendarDayKey(data.from) || data.from)),
    labeled("To", dateInput("to", calendarDayKey(data.to) || data.to)),
  );
  const apply = el("button", "", "Show");
  apply.type = "submit";
  filters.appendChild(apply);
  filters.addEventListener("submit", (event) => {
    event.preventDefault();
    const body = new FormData(filters);
    go({
      name: "logs-history",
      store: String(body.get("store") || ""),
      templateId: String(body.get("template") || ""),
      from: String(body.get("from") || ""),
      to: String(body.get("to") || ""),
    });
  });
  root.appendChild(filters);
  root.appendChild(el("h2", "", "Yesterday"));
  const summary = el("div", "log-summary");
  (data.summary || []).forEach((row) => {
    const card = el("article", "log-summary-card" + (row.missed ? " is-hot" : ""));
    card.append(el("strong", "", row.store));
    card.append(el("p", "", row.done + " done · " + row.missed + " missed"));
    card.append(el("p", "", row.issues + " out of range"));
    card.append(el("p", "", "Waste " + row.wasteLabel));
    summary.appendChild(card);
  });
  if (!summary.childElementCount) summary.appendChild(el("p", "muted", "No stores to summarize."));
  root.appendChild(summary);
  if ((data.followUps || []).length) {
    const followHead = el("h2", "", "Follow-ups");
    followHead.id = "logFollowUpsHead";
    root.appendChild(followHead);
    data.followUps.forEach((item) => root.appendChild(followUpCard(item, user, route, root)));
  }
  root.appendChild(el("h2", "", "Waste in this date range · " + (data.wasteLabel || money(0))));
  if ((data.wasteDays || []).length) {
    data.wasteDays.forEach((row) => {
      root.appendChild(el("p", "log-report-row", (calendarDayKey(row.dayKey) || row.dayKey) + " · " + row.store + " · " + money(row.total)));
    });
  } else root.appendChild(el("p", "muted", "No waste recorded in this range."));
  root.appendChild(el("h2", "", "Out of range"));
  if ((data.issues || []).length) {
    data.issues.forEach((item) => {
      const card = el("article", "log-issue");
      card.append(el("strong", "", item.label + " · " + item.reading + "°F"));
      card.append(el("p", "muted", [item.store, calendarDayKey(item.dayKey) || item.dayKey, item.templateName, item.rangeLabel].filter(Boolean).join(" · ")));
      card.append(el("p", "", "Corrective action: " + (item.correctiveNote || "")));
      card.append(el("p", "", "Recheck: " + (item.recheckReading ? item.recheckReading + "°F" : "missing") + (item.followUp === "open" ? " · Follow-up open" : "")));
      if (item.resolvedNote) card.append(el("p", "muted", "Resolved: " + item.resolvedNote));
      root.appendChild(card);
    });
  } else root.appendChild(el("p", "muted", "No out-of-range temperatures in this range."));
  const jobRows = (data.entries || []).filter((row) => row.jobSignoff);
  if (jobRows.length) {
    root.appendChild(el("h2", "", "Job checklists"));
    root.appendChild(el("p", "muted", "Checklists where each job is signed off. Open one to see who did each job and when."));
    jobRows.forEach((row) => root.appendChild(jobHistoryCard(row)));
  }
  root.appendChild(el("h2", "", "Completed logs"));
  const done = (data.entries || []).filter((row) => !row.jobSignoff && (row.status === "done" || row.status === "done_issues"));
  if (!done.length) root.appendChild(el("p", "muted", "Nothing completed in this range."));
  done.forEach((row) => root.appendChild(logRunCard(row, user)));
  if (canDeleteRecords(user)) {
    const other = (data.entries || []).filter((row) => {
      return row.entryId && !row.jobSignoff && row.status !== "done" && row.status !== "done_issues";
    });
    if (other.length) {
      root.appendChild(el("h2", "", "Other saved runs"));
      root.appendChild(el("p", "muted", "Started, but not marked done. An admin can delete a test run here."));
      other.forEach((row) => root.appendChild(logRunCard(row, user)));
    }
  }
}

function jobHistoryCard(row) {
  const card = el("article", "log-card log-job-history");
  const open = el("a", "log-card-open");
  open.href = hashForRoute({ name: "logs-fill", templateId: row.templateId, store: row.store, dayKey: calendarDayKey(row.dayKey) || row.dayKey, slotKey: row.slotKey });
  const copy = el("div", "");
  copy.append(el("strong", "", row.name));
  copy.append(el("p", "muted", [row.store, row.weekly ? row.slotLabel : (calendarDayKey(row.dayKey) || row.dayKey)].filter(Boolean).join(" · ")));
  copy.append(el("p", "log-job-counts", row.jobsDone + " done · " + row.jobsLeft + " left" + (row.missedJobs ? " · " + row.missedJobs + " missed" : "")));
  const jobs = row.jobs || [];
  if (jobs.length) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Jobs";
    details.appendChild(summary);
    const list = document.createElement("ul");
    list.className = "log-job-detail-list";
    jobs.forEach((job) => {
      const text = job.checked
        ? job.label + " — " + (job.checkedByName || "Checked") + (job.checkedAt ? " · " + jobWhen(job.checkedAt) : "")
        : job.label + " — " + (job.missed ? "Missed" : "Still open");
      list.appendChild(el("li", job.missed ? "is-missed" : "", text));
    });
    details.appendChild(list);
    copy.appendChild(details);
  }
  open.appendChild(copy);
  const label = row.status === "missed" ? "Missed" : statusLabel(row.status);
  card.append(open, el("span", "log-pill " + (row.status || ""), label));
  return card;
}

function logRunCard(row, user) {
  const card = el("article", "log-card");
  const open = el("a", "log-card-open");
  open.href = hashForRoute({
    name: "logs-fill",
    templateId: row.templateId,
    store: row.store,
    dayKey: calendarDayKey(row.dayKey) || row.dayKey,
    slotKey: row.slotKey,
  });
  const copy = el("div", "");
  copy.append(el("strong", "", row.name));
  const bits = [row.store, calendarDayKey(row.dayKey) || row.dayKey, row.slotLabel, row.completedByName];
  if (row.logType === "waste") bits.push(money(row.wasteTotal));
  copy.append(el("p", "muted", bits.filter(Boolean).join(" · ")));
  open.appendChild(copy);
  card.append(open, el("span", "log-pill " + (row.status || ""), statusLabel(row.status)));
  appendRecordDelete(card, user, {
    kind: "log",
    label: [row.name || "checklist", row.store, calendarDayKey(row.dayKey) || row.dayKey].filter(Boolean).join(" · "),
    action: "deleteLogEntry",
    payload: { entryId: row.entryId },
  }, () => {
    // Already on this history page. The run card is gone, so don't reload
    // the report and sit on Loading while the sheet finishes the delete.
  });
  return card;
}

function followUpCard(item, user, route, root) {
  const card = el("article", "log-issue log-follow-up");
  card.dataset.answerId = String(item.answerId || "");
  card.append(el("strong", "", item.label + " · " + item.reading + "°F"));
  card.append(el("p", "muted", [item.store, calendarDayKey(item.dayKey) || item.dayKey, item.templateName, item.correctiveNote].filter(Boolean).join(" · ")));
  if (hasCapabilityAtStore(user, item.store, "logs.report")) {
    const note = document.createElement("input");
    note.type = "text";
    note.placeholder = "What fixed it?";
    const button = el("button", "", "Mark resolved");
    button.type = "button";
    const status = el("p", "muted", "");
    button.addEventListener("click", async () => {
      button.disabled = true;
      status.textContent = "Saving…";
      try {
        await api("resolveLogFollowUp", { answerId: item.answerId, note: note.value });
        card.remove();
        const host = root || null;
        if (host && !host.querySelector("article.log-follow-up")) {
          const head = host.querySelector("#logFollowUpsHead");
          if (head) head.remove();
        }
      } catch (err) {
        status.textContent = err.message || "Could not resolve that.";
        button.disabled = false;
      }
    });
    card.append(note, button, status);
  }
  return card;
}

function labeled(text, control) {
  const label = el("label", "", text);
  label.appendChild(control);
  return label;
}

function selectOf(options, current, name) {
  const select = document.createElement("select");
  select.name = name;
  options.forEach((item) => {
    const option = document.createElement("option");
    option.value = item.code != null ? item.code : (item.templateId || "");
    option.textContent = item.label || item.name || "All";
    select.appendChild(option);
  });
  select.value = current || "";
  return select;
}

function dateInput(name, value) {
  const input = document.createElement("input");
  input.type = "date";
  input.name = name;
  input.value = calendarDayKey(value) || value || "";
  return input;
}

function templatePlace(route) {
  const name = route && route.name;
  if (name === "builder-checklists" || name === "builder-checklist") {
    return {
      builder: true,
      listRoute: { name: "builder-checklists" },
      editorRoute(templateId, store) {
        return { name: "builder-checklist", templateId: templateId || "new", store: store || "" };
      },
      backFromList: { href: "#/home", text: "← Home" },
    };
  }
  return {
    builder: false,
    listRoute: { name: "logs-templates" },
    editorRoute(templateId, store) {
      return { name: "logs-template", templateId: templateId || "new", store: store || "" };
    },
    backFromList: { href: "#/logs", text: "← Checklists" },
  };
}

function appendTemplateChrome(root, route, user) {
  const place = templatePlace(route);
  if (place.builder) {
    const nav = el("p", "nav-row builder-area-nav");
    nav.setAttribute("aria-label", "Builder");
    fillBuilderAreaNav(nav, "builder-checklists", user);
    root.appendChild(nav);
  }
  const listing = route && (route.name === "logs-templates" || route.name === "builder-checklists");
  if (listing) root.appendChild(back(place.backFromList.href, place.backFromList.text));
  else root.appendChild(back(hashForRoute(place.listRoute), "← Templates"));
  return place;
}

async function paintTemplateList(root, route, user, extras, token) {
  const cached = readScreenCache(user, "logTemplates");
  let painted = false;
  if (cached && Array.isArray(cached.templates)) {
    const cachedExtras = Object.assign({}, extras || {}, {
      incompleteChecklistEmails: cached.incompleteChecklistEmails === true,
    });
    drawLogTemplateList(root, cached.templates, user, cachedExtras, route || { name: "logs-templates" });
    painted = true;
  }
  const data = await api("listLogTemplates");
  if (token !== renderToken) return;
  writeScreenCache(user, "logTemplates", data);
  if (painted && (focusedControl(root) || sameJson(cached, data))) return;
  const nextExtras = Object.assign({}, extras || {}, {
    incompleteChecklistEmails: data.incompleteChecklistEmails === true,
  });
  drawLogTemplateList(root, data.templates || [], user, nextExtras, route || { name: "logs-templates" });
}

function incompleteEmailCard(user, extras) {
  if (!isAdmin(user)) return null;
  const card = el("section", "card");
  card.id = "incomplete-checklist-emails";
  const title = el("h2", "", "Incomplete checklist emails");
  const note = el("p", "muted", "This starts off while the app is still being tested. When it is off, nobody gets an email about a checklist that was not finished. That includes the overdue checklist email and the morning note about what was missed yesterday. A temperature outside the safe range still sends an email. Turn this on later when you want those incomplete-checklist emails again.");
  const on = !!(extras && extras.incompleteChecklistEmails);
  const label = el("label", "choice");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.id = "incompleteChecklistEmails";
  box.setAttribute("role", "switch");
  label.append(box, document.createTextNode(" Send emails when a checklist is incomplete"));
  const status = el("p", "muted", "");
  status.id = "incompleteChecklistEmailStatus";
  function paint(enabled, extra) {
    box.checked = !!enabled;
    box.setAttribute("aria-checked", enabled ? "true" : "false");
    status.textContent = (enabled
      ? "On. Managers are emailed when a checklist is not finished."
      : "Off. Nobody is emailed about an unfinished checklist.") + (extra ? " " + extra : "");
  }
  paint(on);
  box.addEventListener("change", async () => {
    const next = box.checked;
    box.disabled = true;
    status.textContent = "Saving…";
    try {
      const result = await api("setIncompleteChecklistEmails", { enabled: next });
      paint(result.incompleteChecklistEmails === true, "Saved.");
    } catch (err) {
      paint(!next, err.message || "Could not save that.");
    } finally {
      box.disabled = false;
    }
  });
  card.append(title, note, label, status);
  return card;
}

function timeFieldValue(value, fallback) {
  const minutes = parseClock(value);
  if (minutes == null) return fallback;
  return clockInputValue(minutes);
}

export function drawLogTemplateList(root, templates, user, extras, route) {
  const place = templatePlace(route);
  root.innerHTML = "";
  appendTemplateChrome(root, route, user);
  root.appendChild(el("h1", "", "Checklist templates"));
  root.appendChild(el("p", "muted", "Senior Management and admins build these. Starter lists are already here for Pizza Ranch and Ziggi's. Change the lines, the stores, or the times, then print a QR code for the line."));
  if (place.builder) {
    const emailCard = incompleteEmailCard(user, extras);
    if (emailCard) root.appendChild(emailCard);
  }
  const create = el("a", "button", "New checklist");
  create.href = hashForRoute(place.editorRoute("new"));
  root.appendChild(create);
  (templates || []).forEach((template) => {
    const card = el("article", "log-card log-card-static");
    const copy = el("div", "");
    copy.append(el("strong", "", template.name));
    const schedule = scheduleSummary(template);
    copy.append(el("p", "muted", [logTypeLabel(template), appliesLabel(template.appliesTo), schedule, template.active ? "" : "Off"].filter(Boolean).join(" · ")));
    const actions = el("div", "log-toolbar");
    const edit = el("a", "button secondary", template.canEdit ? "Edit" : "View");
    edit.href = hashForRoute(place.editorRoute(template.templateId, themeStore(template)));
    const qr = el("button", "secondary", "QR code");
    qr.type = "button";
    qr.addEventListener("click", () => openChecklistPoster(template, posterStores(template, extras), {
      urlFor: logOpenUrl,
      help: "Scan with your phone camera to open this checklist",
    }));
    actions.append(edit, qr);
    card.append(copy, actions);
    root.appendChild(card);
  });
}

function posterStores(template, extras) {
  const known = {
    WPR: "Pizza Ranch Wentzville",
    CPR: "Pizza Ranch Cottleville",
    WZ: "Ziggi's Coffee Wentzville",
    SPZ: "Ziggi's Coffee St. Peters",
  };
  const mine = pageStores(extras);
  const codes = template.appliesStores || [];
  const list = (mine.length ? mine : codes.map((code) => ({ code, label: known[code] || code })))
    .filter((store) => !codes.length || codes.indexOf(String(store.code || "").toUpperCase()) !== -1);
  return list;
}

function themeStore(template) {
  const applies = String(template && template.appliesTo || "");
  if (applies === "RANCH" || applies === "WPR") return "WPR";
  if (applies === "CPR") return "CPR";
  if (applies === "ZIGGIS" || applies === "WZ") return "WZ";
  if (applies === "SPZ") return "SPZ";
  const codes = applies.split(",").filter(Boolean);
  if (codes.length && codes.every((code) => code === "WPR" || code === "CPR")) return "WPR";
  if (codes.length && codes.every((code) => code === "WZ" || code === "SPZ")) return "WZ";
  return "";
}

function appliesLabel(value) {
  if (value === "RANCH") return "Pizza Ranch";
  if (value === "ZIGGIS") return "Ziggi's";
  if (!value || value === "ALL") return "All stores";
  return value;
}

async function paintEditor(root, route, user, extras, token) {
  const data = await api("listLogTemplates");
  if (token !== renderToken) return;
  const id = route.templateId === "new" ? "" : route.templateId;
  const existing = id ? (data.templates || []).find((item) => item.templateId === id) : null;
  if (id && !existing) {
    root.innerHTML = "";
    appendTemplateChrome(root, route, user);
    root.append(el("h1", "", "Checklist templates"), el("p", "error", "That checklist was not found."));
    return;
  }
  drawLogTemplateEditor(root, existing, user, extras, route);
}

export function drawLogTemplateEditor(root, existing, user, extras, route) {
  const template = existing || {
    name: "",
    kind: "opening",
    appliesTo: "ALL",
    scheduleKind: "daily",
    dueTime: "10:00",
    windowEveryHours: 2,
    windowFrom: "10:00",
    windowTo: "20:00",
    active: true,
    canEdit: true,
    items: [{ label: "" }],
  };
  const locked = existing && existing.canEdit === false;
  const place = templatePlace(route);
  root.innerHTML = "";
  appendTemplateChrome(root, route, user);
  root.appendChild(el("h1", "", existing ? template.name : "New checklist"));
  if (existing && template.active === false) {
    root.appendChild(el("p", "muted", "Archived. Check In use and save to put it back on today's list."));
  }
  if (locked) {
    root.appendChild(el("p", "muted", "This checklist is shared with a store where you are not Senior Management. An admin, or Senior Management at every store it covers, can change it. You can still print the QR code."));
  }
  const form = document.createElement("form");
  form.className = "card log-editor";
  const name = document.createElement("input");
  name.type = "text";
  name.required = true;
  name.value = template.name || "";
  name.placeholder = "Checklist name";
  const kind = document.createElement("select");
  LOG_TYPES.forEach((item) => kind.appendChild(new Option(item.label, item.id, false, item.id === (template.kind || "opening"))));
  kind.value = template.kind || "opening";
  const applies = document.createElement("select");
  [["ALL", "All stores"], ["RANCH", "Pizza Ranch only (WPR + CPR)"], ["ZIGGIS", "Ziggi's only (WZ + SPZ)"], ["SELECTED", "Selected stores…"]].forEach(([value, text]) => {
    applies.appendChild(new Option(text, value));
  });
  const picked = String(template.appliesTo || "ALL");
  applies.value = picked === "ALL" || picked === "RANCH" || picked === "ZIGGIS" ? picked : "SELECTED";
  const storePick = el("div", "store-picks");
  ["WPR", "CPR", "WZ", "SPZ"].forEach((code) => {
    const label = el("label", "choice");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = code;
    box.checked = applies.value === "SELECTED" && picked.split(",").indexOf(code) !== -1;
    label.append(box, document.createTextNode(" " + code));
    storePick.appendChild(label);
  });
  const schedule = document.createElement("select");
  schedule.append(new Option("Once a day, due by a time", "daily"), new Option("Repeating through the day", "windows"), new Option("Once a week, complete by a day", "weekly"));
  schedule.value = template.scheduleKind === "windows" || template.scheduleKind === "weekly" ? template.scheduleKind : "daily";
  const weeklyDay = document.createElement("select");
  ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].forEach((dayName, index) => weeklyDay.appendChild(new Option(dayName, String(index))));
  weeklyDay.value = template.weeklyDay === "" || template.weeklyDay == null ? "4" : String(template.weeklyDay);
  const signoff = document.createElement("input");
  signoff.type = "checkbox";
  signoff.checked = template.jobSignoff === undefined ? template.scheduleKind === "weekly" : !!template.jobSignoff;
  const signoffLabel = el("label", "choice");
  signoffLabel.append(signoff, document.createTextNode(" Sign off each job (saves who did it and when)"));
  let signoffTouched = !!existing;
  const due = document.createElement("input");
  due.type = "time";
  due.value = timeFieldValue(template.dueTime, "10:00");
  const every = document.createElement("input");
  every.type = "number";
  every.min = "1";
  every.max = "12";
  every.value = String(template.windowEveryHours || 2);
  const from = document.createElement("input");
  from.type = "time";
  from.value = timeFieldValue(template.windowFrom, "10:00");
  const to = document.createElement("input");
  to.type = "time";
  to.value = timeFieldValue(template.windowTo, "20:00");
  const active = document.createElement("input");
  active.type = "checkbox";
  active.checked = template.active !== false;
  const activeLabel = el("label", "choice");
  activeLabel.append(active, document.createTextNode(" In use"));
  const items = el("div", "log-edit-items");
  function refreshMoves() {
    const rows = Array.from(items.children).filter((child) => child.classList && child.classList.contains("log-edit-item"));
    rows.forEach((row, index) => {
      const up = row.querySelector("[data-move=up]");
      const down = row.querySelector("[data-move=down]");
      if (up) up.disabled = !!locked || index === 0;
      if (down) down.disabled = !!locked || index === rows.length - 1;
    });
  }
  (template.items && template.items.length ? template.items : [{ label: "" }]).forEach((item) => items.appendChild(itemRow(item, refreshMoves)));
  const add = el("button", "secondary", "Add a line");
  add.type = "button";
  add.addEventListener("click", () => {
    items.appendChild(itemRow({ label: "" }, refreshMoves));
    sync();
  });
  const preview = el("p", "muted", "");
  const status = el("p", "muted", "");
  status.setAttribute("role", "status");
  function sync() {
    const windows = schedule.value === "windows";
    const weekly = schedule.value === "weekly";
    weeklyDay.parentElement.hidden = !weekly;
    signoffLabel.hidden = kind.value === "temp" || kind.value === "waste";
    due.parentElement.hidden = windows || weekly;
    every.parentElement.hidden = !windows;
    from.parentElement.hidden = !windows;
    to.parentElement.hidden = !windows;
    storePick.hidden = applies.value !== "SELECTED";
    items.querySelectorAll(".log-edit-item").forEach((row) => tuneItem(row, kind.value));
    const slots = scheduleSlots({
      scheduleKind: schedule.value,
      dueTime: due.value,
      windowEveryHours: every.value,
      windowFrom: from.value,
      windowTo: to.value,
    });
    if (weekly) {
      const dayName = weeklyDay.options[Number(weeklyDay.value)].text;
      const startName = weeklyDay.options[(Number(weeklyDay.value) + 1) % 7].text;
      preview.textContent = "Each week runs " + startName + " through " + dayName + ". A new copy starts every " + startName + ", and last week's results stay in history.";
    } else preview.textContent = slots.length
      ? slots.map((slot) => slot.label).join(", ")
      : "Enter a start, an end, and how many hours apart.";
    refreshMoves();
  }
  kind.addEventListener("change", sync);
  schedule.addEventListener("change", () => {
    if (!signoffTouched) signoff.checked = schedule.value === "weekly";
    sync();
  });
  weeklyDay.addEventListener("change", sync);
  signoff.addEventListener("change", () => { signoffTouched = true; });
  applies.addEventListener("change", sync);
  [due, every, from, to].forEach((input) => input.addEventListener("input", sync));
  const save = el("button", "", existing ? "Save checklist" : "Create checklist");
  save.type = "submit";
  let archive = null;
  if (existing && template.active !== false) {
    archive = el("button", "secondary", "Archive");
    archive.type = "button";
    archive.setAttribute("data-action", "archive");
  }
  const qr = el("button", "secondary", "QR code");
  qr.type = "button";
  qr.hidden = !existing;
  qr.addEventListener("click", () => openChecklistPoster(existing, posterStores(existing, extras), {
    urlFor: logOpenUrl,
    help: "Scan with your phone camera to open this checklist",
  }));
  if (locked) {
    [name, kind, applies, schedule, weeklyDay, signoff, due, every, from, to, active, add, save, archive].forEach((node) => {
      if (node) node.disabled = true;
    });
    items.querySelectorAll("input, button").forEach((node) => { node.disabled = true; });
  }
  form.append(
    labeled("Name", name),
    labeled("Type", kind),
    labeled("Applies to", applies),
    storePick,
    labeled("Schedule", schedule),
    labeled("Complete by", weeklyDay),
    signoffLabel,
    labeled("Due by", due),
    labeled("Every how many hours?", every),
    labeled("From", from),
    labeled("To", to),
    preview,
    activeLabel,
    el("h2", "", "Lines"),
    items,
    add,
    el("p", "muted", existing
      ? "Move up and Move down set the line order. Remove deletes a line. Archive keeps the checklist and takes it off today's list."
      : "Move up and Move down set the line order. Remove deletes a line."),
    status,
  );
  const actions = el("div", "log-toolbar");
  actions.append(save);
  if (archive) actions.appendChild(archive);
  actions.appendChild(qr);
  form.appendChild(actions);
  async function persist(nextActive) {
    if (locked) return;
    const appliesTo = applies.value === "SELECTED"
      ? Array.from(storePick.querySelectorAll("input:checked")).map((box) => box.value).join(",")
      : applies.value;
    const body = readEditor(items, kind.value);
    save.disabled = true;
    if (archive) archive.disabled = true;
    status.textContent = "Saving…";
    try {
      const saved = await api("saveLogTemplate", {
        templateId: existing ? existing.templateId : "",
        name: name.value,
        kind: kind.value,
        appliesTo,
        scheduleKind: schedule.value,
        dueTime: due.value,
        windowEveryHours: every.value,
        windowFrom: from.value,
        windowTo: to.value,
        weeklyDay: weeklyDay.value,
        jobSignoff: signoff.checked,
        active: nextActive,
        items: body,
      });
      status.textContent = nextActive ? "Saved." : "Archived.";
      active.checked = !!nextActive;
      go(place.editorRoute(saved.template.templateId, themeStore(saved.template)));
    } catch (err) {
      status.textContent = err.message || "Could not save.";
      active.checked = template.active !== false;
      save.disabled = !!locked;
      if (archive) archive.disabled = !!locked;
    }
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    persist(active.checked);
  });
  if (archive) {
    archive.addEventListener("click", () => {
      if (archive.disabled) return;
      active.checked = false;
      persist(false);
    });
  }
  root.appendChild(form);
  sync();
}

function moveItem(row, direction) {
  const parent = row.parentElement;
  if (!parent) return;
  const rows = Array.from(parent.children).filter((child) => child.classList && child.classList.contains("log-edit-item"));
  const index = rows.indexOf(row);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= rows.length) return;
  if (direction < 0) parent.insertBefore(row, rows[target]);
  else {
    const after = rows[target + 1];
    if (after) parent.insertBefore(row, after);
    else parent.appendChild(row);
  }
}

function itemRow(item, refresh) {
  const row = el("div", "log-edit-item card");
  if (item.itemId) row.dataset.id = item.itemId;
  const label = document.createElement("input");
  label.type = "text";
  label.dataset.field = "label";
  label.placeholder = "Line name";
  label.value = item.label || "";
  const min = document.createElement("input");
  min.type = "number";
  min.step = "0.1";
  min.dataset.field = "minF";
  min.placeholder = "At least °F";
  if (item.minF != null) min.value = String(item.minF);
  const max = document.createElement("input");
  max.type = "number";
  max.step = "0.1";
  max.dataset.field = "maxF";
  max.placeholder = "At most °F";
  if (item.maxF != null) max.value = String(item.maxF);
  const unit = document.createElement("input");
  unit.type = "text";
  unit.dataset.field = "unit";
  unit.placeholder = "Unit (slice, each, lb)";
  unit.value = item.unit || "";
  const cost = document.createElement("input");
  cost.type = "number";
  cost.min = "0";
  cost.step = "0.01";
  cost.dataset.field = "cost";
  cost.placeholder = "Cost per unit";
  if (item.costPerUnit != null) cost.value = String(item.costPerUnit);
  const tools = el("div", "log-edit-tools");
  const up = el("button", "secondary", "Move up");
  up.type = "button";
  up.dataset.move = "up";
  up.addEventListener("click", () => {
    if (up.disabled) return;
    moveItem(row, -1);
    if (refresh) refresh();
  });
  const down = el("button", "secondary", "Move down");
  down.type = "button";
  down.dataset.move = "down";
  down.addEventListener("click", () => {
    if (down.disabled) return;
    moveItem(row, 1);
    if (refresh) refresh();
  });
  const remove = el("button", "secondary", "Remove");
  remove.type = "button";
  remove.addEventListener("click", () => {
    if (remove.disabled) return;
    row.remove();
    if (refresh) refresh();
  });
  tools.append(up, down, remove);
  row.append(label, min, max, unit, cost, tools);
  return row;
}

function tuneItem(row, kind) {
  const show = (field, on) => {
    const node = row.querySelector("[data-field=" + field + "]");
    if (node) node.hidden = !on;
  };
  show("minF", kind === "temp");
  show("maxF", kind === "temp");
  show("unit", kind === "waste");
  show("cost", kind === "waste");
}

function readEditor(box, kind) {
  return Array.from(box.querySelectorAll(".log-edit-item")).map((row) => {
    const value = (field) => {
      const node = row.querySelector("[data-field=" + field + "]");
      return node ? node.value : "";
    };
    return {
      itemId: row.dataset.id || "",
      label: value("label"),
      minF: kind === "temp" ? value("minF") : "",
      maxF: kind === "temp" ? value("maxF") : "",
      unit: kind === "waste" ? value("unit") : "",
      costPerUnit: kind === "waste" ? value("cost") : "",
    };
  });
}
