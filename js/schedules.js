// Recurring to-dos and scheduled audits live on the To-Dos page.
// Saved rows stay on the Schedules sheet tab. The daily reminder still
// creates due work from that tab.

import { api } from "./api.js";
import { readScreenCache, writeScreenCache } from "./screen-cache.js";
import { focusedControl, sameJson } from "./refresh-guard.js";
import { escapeHtml } from "./audit-ui.js";
import { hasCapability } from "./roles.js";
import { storesForScheduleEdit } from "./profile.js";
import { storeChoiceLabel } from "./roles.js";
import { MISSING_SCHEDULE_MESSAGE, missingFocusNotice, revealScheduleCard } from "./todos.js";

let scheduleUser = null;
let scheduleRoot = null;
let scheduleNotice = "";
let scheduleOnChange = null;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function field(labelText, control) {
  const label = document.createElement("label");
  label.append(document.createTextNode(labelText), control);
  return label;
}

function option(value, text, selected) {
  const node = document.createElement("option");
  node.value = value;
  node.textContent = text;
  if (selected) node.selected = true;
  return node;
}

export function canManageRecurring(user) {
  return hasCapability(user, "todos");
}

export function generateNowNotice(result) {
  const info = result || {};
  const count = Number(info.created) || 0;
  if (count && info.restored) {
    return "Restored " + count + " missing item" + (count === 1 ? "" : "s") + " for this period.";
  }
  if (count) return "Created " + count + " item" + (count === 1 ? "" : "s") + ".";
  if (info.alreadyPresent) return "This period's task is already on To-Dos.";
  if (info.alreadyDone) return "This one-time item already created its task.";
  if (info.nextRunDate) return "Nothing is due until " + info.nextRunDate + ".";
  return "Nothing is due yet.";
}

export async function renderRecurringTodos(root, user, spec) {
  const info = spec || {};
  scheduleRoot = root || null;
  scheduleOnChange = typeof info.onChange === "function" ? info.onChange : null;
  if (!scheduleRoot) return;
  if (!canManageRecurring(user)) {
    scheduleRoot.innerHTML = "<p class=\"muted\">Only a manager, Senior Management, or admin can manage repeating work.</p>";
    return;
  }
  const cached = readScreenCache(user, "schedules");
  let painted = false;
  if (cached && Array.isArray(cached.schedules)) {
    scheduleUser = user || null;
    paint(scheduleRoot, cached, info.editing || null);
    painted = true;
    if (scheduleOnChange) scheduleOnChange(cached);
  } else {
    scheduleRoot.innerHTML = "<p class=\"muted\">Loading…</p>";
  }
  try {
    scheduleUser = user || null;
    const data = await api("listSchedules");
    writeScreenCache(user, "schedules", data);
    if (info.notice) data.notice = info.notice;
    const editingOpen = !!(scheduleRoot.querySelector && scheduleRoot.querySelector("form.schedule-form"));
    if (painted && (editingOpen || focusedControl(scheduleRoot) || sameJson(cached, data))) {
      if (scheduleOnChange) scheduleOnChange(data);
      return data;
    }
    paint(scheduleRoot, data, info.editing || null);
    if (scheduleOnChange) scheduleOnChange(data);
    focusSchedule(info.scheduleId);
    return data;
  } catch (err) {
    if (painted) return cached;
    scheduleRoot.innerHTML = "<p class=\"error\">" + escapeHtml(err.message) + "</p>";
    return null;
  }
}

function focusSchedule(scheduleId) {
  const id = String(scheduleId || "").trim();
  if (!id || !scheduleRoot) return;
  if (revealScheduleCard(scheduleRoot, id)) return;
  scheduleRoot.insertBefore(missingFocusNotice(MISSING_SCHEDULE_MESSAGE), scheduleRoot.firstChild);
}

function paint(root, data, editing) {
  const view = storesForScheduleEdit(localStorage, scheduleUser, data, editing);
  root.innerHTML = "";
  const intro = document.createElement("p");
  intro.className = "muted";
  intro.textContent = "Repeating to-dos and scheduled audits. Use + Add To-Do to create one. Active items are created automatically with the daily reminder.";
  if (data.notice || scheduleNotice) {
    const notice = document.createElement("p");
    notice.className = "muted";
    notice.setAttribute("role", "status");
    notice.textContent = data.notice || scheduleNotice;
    root.append(intro, notice);
  } else {
    root.append(intro);
  }
  if (editing) root.appendChild(buildForm(view, editing, data));
  root.appendChild(buildList(view, editing, data));
}

function buildForm(data, editing, source) {
  source = source || data;
  const form = document.createElement("form");
  form.className = "card schedule-form";
  const heading = document.createElement("strong");
  heading.textContent = "Edit repeating work";
  form.appendChild(heading);

  const kind = document.createElement("select");
  kind.append(option("task", "Repeating or one-time task", !editing || editing.kind !== "audit"), option("audit", "Scheduled audit", editing && editing.kind === "audit"));
  const frequency = document.createElement("select");
  [["once", "One-time"], ["daily", "Every day"], ["weekly", "Weekly"], ["monthly", "Monthly"]].forEach(([value, text]) => {
    frequency.appendChild(option(value, text, editing && editing.frequency === value));
  });
  const weekday = document.createElement("select");
  WEEKDAYS.forEach((name, index) => weekday.appendChild(option(String(index), name, editing && String(editing.weekday) === String(index))));
  const monthDay = document.createElement("select");
  for (let day = 1; day <= 28; day++) monthDay.appendChild(option(String(day), ordinal(day), editing && String(editing.monthDay) === String(day)));
  monthDay.appendChild(option("last", "Last day of the month", editing && editing.monthDay === "last"));
  const titleInput = document.createElement("input");
  titleInput.type = "text";
  titleInput.required = true;
  titleInput.value = editing ? editing.title : "";
  titleInput.placeholder = "1st of Month FOH To Do's";
  const details = document.createElement("textarea");
  details.rows = 5;
  details.value = editing ? editing.details : "";
  const template = document.createElement("select");
  template.appendChild(option("", "Pick a checklist", !editing || !editing.templateId));
  (data.templates || []).forEach((item) => {
    template.appendChild(option(item.templateId, item.name, editing && editing.templateId === item.templateId));
  });
  const assignee = document.createElement("select");
  assignee.appendChild(option("", "Unassigned", !editing || !editing.assigneeEmail));
  (data.assignees || []).forEach((person) => {
    assignee.appendChild(option(person.email, person.name || person.email, editing && String(editing.assigneeEmail || "").split(",")[0] === person.email));
  });
  if (editing && editing.assigneeEmail && !(data.assignees || []).some((person) => person.email === String(editing.assigneeEmail).split(",")[0])) {
    assignee.appendChild(option(editing.assigneeEmail, editing.assigneeName || "Deleted user", true));
  }
  const due = document.createElement("input");
  due.type = "number";
  due.min = "0";
  due.max = "90";
  due.value = editing ? String(editing.dueInDays || 0) : "0";
  const start = document.createElement("input");
  start.type = "date";
  start.value = editing ? (editing.startDate || "") : "";
  const locked = document.createElement("input");
  locked.type = "checkbox";
  locked.checked = !!(editing && (editing.dueDateLocked || editing.due_date_locked));
  const stores = document.createElement("div");
  stores.className = "store-picks";
  (data.stores || []).forEach((store) => {
    const label = document.createElement("label");
    label.className = "choice";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = store.code;
    box.checked = !!(editing && (editing.stores || []).indexOf(store.code) !== -1);
    const words = document.createElement("span");
    words.textContent = storeChoiceLabel(store);
    label.append(box, words);
    stores.appendChild(label);
  });
  const status = document.createElement("p");
  status.className = "muted";
  status.setAttribute("role", "status");

  const weekdayLabel = field("Day of the week", weekday);
  const monthLabel = field("Day of the month", monthDay);
  const templateLabel = field("Checklist", template);
  const titleLabel = field("Title", titleInput);

  function sync() {
    const audit = kind.value === "audit";
    templateLabel.hidden = !audit;
    titleInput.required = !audit;
    titleInput.placeholder = audit ? "Optional. Uses the checklist name if blank." : "1st of Month FOH To Do's";
    weekdayLabel.hidden = frequency.value !== "weekly";
    monthLabel.hidden = frequency.value !== "monthly";
  }
  kind.addEventListener("change", sync);
  frequency.addEventListener("change", sync);
  if (editing) {
    kind.value = editing.kind === "audit" ? "audit" : "task";
    const freq = String(editing.frequency || "once");
    frequency.value = freq === "one-time" || freq === "onetime" ? "once" : freq;
    if (editing.weekday != null && editing.weekday !== "") weekday.value = String(editing.weekday);
    if (editing.monthDay) monthDay.value = String(editing.monthDay);
  }

  const actions = document.createElement("div");
  actions.className = "schedule-actions";
  const save = document.createElement("button");
  save.type = "submit";
  save.textContent = "Save changes";
  actions.appendChild(save);
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "secondary";
  cancel.textContent = "Cancel";
  cancel.addEventListener("click", () => paint(scheduleRoot, source, null));
  actions.appendChild(cancel);

  const lockLabel = document.createElement("label");
  lockLabel.className = "choice";
  lockLabel.append(locked, document.createTextNode(" Lock due date (cannot be edited)"));

  form.append(
    field("What should this create?", kind),
    field("How often?", frequency),
    weekdayLabel,
    monthLabel,
    titleLabel,
    field("Notes", details),
    templateLabel,
    field("Stores", stores),
    field("Assign to", assignee),
    field("Due this many days after it is created", due),
    field("First date (leave blank for today)", start),
    lockLabel,
    actions,
    status,
  );
  sync();
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const picked = Array.from(stores.querySelectorAll("input:checked")).map((box) => box.value);
    if (!picked.length) {
      status.textContent = "Pick at least one store.";
      return;
    }
    save.disabled = true;
    status.textContent = "Saving…";
    try {
      const saved = await api("saveSchedule", {
        scheduleId: editing ? editing.scheduleId : "",
        kind: kind.value,
        frequency: frequency.value,
        weekday: weekday.value,
        monthDay: monthDay.value,
        title: titleInput.value,
        details: details.value,
        templateId: template.value,
        stores: picked,
        assigneeEmail: assignee.value || (editing && editing.assigneeEmail) || "",
        dueInDays: Number(due.value || 0),
        startDate: start.value,
        due_date_locked: !!locked.checked,
        peopleMode: editing && editing.peopleMode ? editing.peopleMode : "anyone",
        active: editing ? editing.active : true,
      });
      paint(scheduleRoot, saved, null);
      if (scheduleOnChange) scheduleOnChange(saved);
    } catch (err) {
      status.textContent = err.message;
      save.disabled = false;
    }
  });
  return form;
}

function buildList(data, editing, source) {
  source = source || data;
  const list = document.createElement("div");
  const heading = document.createElement("h2");
  heading.textContent = "Repeating work";
  list.appendChild(heading);
  const rows = data.schedules || [];
  if (!rows.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No recurring to-dos or scheduled audits.";
    list.appendChild(empty);
    return list;
  }
  rows.forEach((row) => list.appendChild(scheduleCard(data, row, editing, source)));
  return list;
}

function scheduleCard(data, row, editing, source) {
  const card = document.createElement("div");
  card.className = "card";
  const title = document.createElement("strong");
  title.textContent = row.title || "Untitled";
  const summary = document.createElement("p");
  summary.textContent = row.summary || "";
  const meta = document.createElement("p");
  meta.className = "muted";
  const who = row.assigneeName || row.assigneeEmail || "Unassigned";
  const kind = row.kind === "audit" ? "Scheduled audit" : "Task";
  meta.textContent = kind + " · " + who + (row.dueInDays ? " · Due " + row.dueInDays + " day" + (row.dueInDays === 1 ? "" : "s") + " later" : " · Due the day it is created");
  if (row.details) {
    const notes = document.createElement("p");
    notes.className = "muted";
    notes.textContent = row.details;
    card.append(title, summary, meta, notes);
  } else {
    card.append(title, summary, meta);
  }
  const actions = document.createElement("div");
  actions.className = "schedule-actions";
  const note = document.createElement("p");
  note.className = "muted";
  note.setAttribute("role", "status");
  if (row.completed) {
    const done = document.createElement("span");
    done.className = "muted";
    done.textContent = "Complete";
    actions.appendChild(done);
  } else {
    actions.appendChild(button(row.active ? "Pause" : "Resume", "secondary", () => run(note, () => api("setScheduleActive", { scheduleId: row.scheduleId, active: !row.active }))));
  }
  actions.append(
    button("Edit", "secondary", () => paint(scheduleRoot, source || data, row)),
    button("Delete", "secondary", () => {
      if (!window.confirm("Delete this repeating item? Tasks already created stay in To-Dos.")) return;
      run(note, () => api("deleteSchedule", { scheduleId: row.scheduleId }));
    }),
    button("Generate now", "", () => run(note, async () => {
      const result = await api("generateSchedules", { scheduleId: row.scheduleId });
      const fresh = await api("listSchedules");
      fresh.notice = generateNowNotice(result);
      return fresh;
    })),
  );
  card.dataset.schedule = row.scheduleId;
  card.append(actions, note);
  if (editing && editing.scheduleId === row.scheduleId) card.classList.add("is-current");
  return card;

  function button(text, className, onClick) {
    const node = document.createElement("button");
    node.type = "button";
    node.textContent = text;
    if (className) node.className = className;
    node.addEventListener("click", onClick);
    return node;
  }

  async function run(status, job) {
    status.textContent = "Working…";
    try {
      const next = await job();
      if (next) {
        paint(scheduleRoot, next, null);
        if (scheduleOnChange) scheduleOnChange(next);
      }
    } catch (err) {
      status.textContent = err.message;
    }
  }
}

function ordinal(n) {
  const teen = n % 100;
  if (teen >= 11 && teen <= 13) return n + "th";
  const last = n % 10;
  if (last === 1) return n + "st";
  if (last === 2) return n + "nd";
  if (last === 3) return n + "rd";
  return n + "th";
}
