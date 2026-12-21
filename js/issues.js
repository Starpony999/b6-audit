import { api } from "./api.js";
import { escapeHtml } from "./audit-ui.js";
import { storeBrand } from "./home-layout.js";
import { uploadIssuePhoto } from "./media.js";
import { hashForRoute } from "./routes.js";
import { qrSvg, reportLink } from "./qr.js";
import { appendRecordDelete, setHashQuiet } from "./record-delete.js";
import { hasCapability } from "./roles.js";
import { scopeViewData } from "./profile.js";
import { formatCalendarDay, formatChicagoWhen } from "./dates.js";
import { announceStoreFocus } from "./theme.js";

const CATEGORIES = ["Equipment", "Maintenance", "Safety", "Cleanliness", "Other"];
const URGENCIES = ["Low", "Medium", "High"];
let issuesEpoch = 0;

function box(id) {
  return document.getElementById(id);
}

function goHash(hash) {
  if ((location.hash || "") === hash) return;
  location.hash = hash;
}

function when(iso) {
  return formatChicagoWhen(iso);
}

function statusLabel(status) {
  if (status === "in_progress") return "In progress";
  if (status === "resolved") return "Resolved";
  return "Open";
}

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

export async function renderReport(route, user) {
  const root = box("reportRoot");
  if (!root) return;
  if (!user) {
    root.innerHTML = "<h1>Report a problem</h1><p class=\"muted\">Sign in to report a problem.</p>";
    return;
  }
  if (!hasCapability(user, "issues")) {
    root.innerHTML = "<h1>Report a problem</h1><p class=\"muted\">Your account cannot report problems.</p>";
    return;
  }
  root.innerHTML = "<h1>Report a problem</h1><p class=\"muted\">Loading…</p>";
  try {
    const data = scopeViewData(localStorage, user, await api("listIssues"), { pinStore: route && route.store });
    paintReport(root, data, route || {});
  } catch (err) {
    root.innerHTML = "<h1>Report a problem</h1><p class=\"error\">" + escapeHtml(err.message) + "</p>";
  }
}

function paintReport(root, data, route) {
  const stores = data.stores || [];
  const presetStore = String(route.store || "").toUpperCase();
  const presetEquipment = String(route.equipmentId || "");
  const knownEquipment = (data.equipment || []).find((item) => item.equipmentId === presetEquipment);
  const storeValue = (knownEquipment && knownEquipment.store) || (stores.some((store) => store.code === presetStore) ? presetStore : (stores.length === 1 ? stores[0].code : ""));
  root.innerHTML = "";
  const title = document.createElement("h1");
  title.textContent = "Report a problem";
  const intro = document.createElement("p");
  intro.className = "muted";
  intro.textContent = "Broken equipment, a safety hazard, or something that needs maintenance. This is separate from an audit.";
  const form = document.createElement("form");
  form.className = "card";
  const store = document.createElement("select");
  store.required = true;
  store.appendChild(option("", stores.length === 1 ? stores[0].code : "Pick a store", !storeValue));
  stores.forEach((item) => store.appendChild(option(item.code, item.code + " — " + (item.label || ""), item.code === storeValue)));
  if (stores.length === 1) {
    store.value = stores[0].code;
    store.disabled = true;
  } else if (storeValue) store.value = storeValue;
  const name = document.createElement("input");
  name.type = "text";
  name.required = true;
  name.maxLength = 140;
  name.placeholder = "Walk-in door not closing";
  const category = document.createElement("select");
  CATEGORIES.forEach((item) => category.appendChild(option(item, item, item === "Equipment")));
  const urgency = document.createElement("select");
  URGENCIES.forEach((item) => urgency.appendChild(option(item, item, item === "Medium")));
  const equipment = document.createElement("select");
  const description = document.createElement("textarea");
  description.rows = 4;
  const photo = document.createElement("input");
  photo.type = "file";
  photo.accept = "image/*";
  const status = document.createElement("p");
  status.className = "muted";
  status.setAttribute("role", "status");
  function fillEquipment() {
    const code = store.value;
    const previous = equipment.value || presetEquipment;
    equipment.innerHTML = "";
    equipment.appendChild(option("", "None", !previous));
    (data.equipment || []).filter((item) => item.store === code && (item.active || item.equipmentId === previous)).forEach((item) => {
      const label = item.name + (item.location ? " · " + item.location : "") + (item.active ? "" : " (inactive)");
      equipment.appendChild(option(item.equipmentId, label, item.equipmentId === previous));
    });
    if (previous) equipment.value = previous;
  }
  store.addEventListener("change", () => {
    announceStoreFocus(store.value);
    fillEquipment();
  });
  fillEquipment();
  announceStoreFocus(store.value);
  const save = document.createElement("button");
  save.type = "submit";
  save.textContent = "Submit report";
  form.append(
    field("Store", store),
    field("What's wrong?", name),
    field("Category", category),
    field("Urgency", urgency),
    field("Equipment (optional)", equipment),
    field("Details", description),
    field("Photo (optional)", photo),
    save,
    status,
  );
  root.append(title, intro, form);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const chosenStore = store.value || (stores[0] && stores[0].code) || "";
    if (!chosenStore) {
      status.textContent = "Pick a store.";
      return;
    }
    save.disabled = true;
    status.textContent = "Saving…";
    let photoUrl = "";
    let skippedPhoto = false;
    const file = photo.files && photo.files[0];
    if (file) {
      try {
        const uploaded = await uploadIssuePhoto(api, file, chosenStore);
        photoUrl = uploaded.objectKey;
      } catch (err) {
        if (err && err.code === "media-not-configured") {
          skippedPhoto = true;
        } else {
          status.textContent = err.message;
          save.disabled = false;
          return;
        }
      }
    }
    try {
      await api("createIssue", {
        store: chosenStore,
        title: name.value,
        description: description.value,
        category: category.value,
        urgency: urgency.value,
        equipmentId: equipment.value,
        photoUrl,
      });
      root.innerHTML = "";
      const done = document.createElement("div");
      done.className = "card";
      const heading = document.createElement("h1");
      heading.textContent = "Problem reported";
      const note = document.createElement("p");
      note.textContent = skippedPhoto
        ? "Saved without a photo because photo storage is not set up yet."
        : "The issue is on the Issues list.";
      const link = document.createElement("a");
      link.className = "button";
      link.href = "#/issues";
      link.dataset.nav = "issues";
      link.textContent = "View issues";
      done.append(heading, note, link);
      root.appendChild(done);
    } catch (err) {
      status.textContent = err.message;
      save.disabled = false;
    }
  });
}

export async function renderIssues(route, user) {
  const root = box("issuesRoot");
  if (!root) return;
  if (!user) {
    root.innerHTML = "<h1>Issues</h1><p class=\"muted\">Sign in to see reported problems.</p>";
    return;
  }
  if (!hasCapability(user, "issues")) {
    root.innerHTML = "<h1>Issues</h1><p class=\"muted\">Your account cannot open issues.</p>";
    return;
  }
  const epoch = ++issuesEpoch;
  root.innerHTML = "<h1>Issues</h1><p class=\"muted\">Loading…</p>";
  try {
    const data = await api("listIssues");
    if (epoch !== issuesEpoch) return;
    if (route && route.issueId) paintDetail(root, data, route.issueId, user);
    else paintList(root, scopeViewData(localStorage, user, data), user);
  } catch (err) {
    if (epoch !== issuesEpoch) return;
    root.innerHTML = "<h1>Issues</h1><p class=\"error\">" + escapeHtml(err.message) + "</p>";
  }
}

function issueListFromDelete(data, issueId, saved) {
  if (saved && Array.isArray(saved.issues)) return saved;
  return Object.assign({}, data, {
    issues: (data.issues || []).filter((item) => item.issueId !== issueId),
  });
}

function showIssueList(user, payload) {
  issuesEpoch += 1;
  setHashQuiet("#/issues");
  const root = box("issuesRoot");
  if (!root) return;
  paintList(root, scopeViewData(localStorage, user, payload), user);
}

function paintList(root, data, user) {
  announceStoreFocus("");
  root.innerHTML = "";
  const head = document.createElement("div");
  head.className = "nav-row no-print";
  const title = document.createElement("h1");
  title.textContent = "Issues";
  title.style.marginRight = "auto";
  const report = document.createElement("a");
  report.className = "button";
  report.href = "#/report";
  report.dataset.nav = "report";
  report.textContent = "Report a problem";
  head.append(title, report);
  if (data.canManage) {
    const equipment = document.createElement("button");
    equipment.type = "button";
    equipment.className = "secondary";
    equipment.textContent = "Equipment";
    equipment.addEventListener("click", () => paintEquipment(root, data, user));
    head.appendChild(equipment);
  }
  const filters = document.createElement("div");
  filters.className = "card issue-filters no-print";
  const store = document.createElement("select");
  store.appendChild(option("", "All stores", true));
  (data.stores || []).forEach((item) => store.appendChild(option(item.code, item.code)));
  const status = document.createElement("select");
  [["", "Open"], ["in_progress", "In progress"], ["resolved", "Resolved"], ["all", "All"]].forEach(([value, text]) => {
    status.appendChild(option(value, text, value === ""));
  });
  filters.append(field("Store", store), field("Status", status));
  const list = document.createElement("div");
  function draw() {
    const wantedStore = store.value;
    const wantedStatus = status.value;
    list.innerHTML = "";
    const rows = (data.issues || []).filter((issue) => {
      if (wantedStore && issue.store !== wantedStore) return false;
      if (!wantedStatus) return issue.status === "open";
      if (wantedStatus === "all") return true;
      return issue.status === wantedStatus;
    });
    if (!rows.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "No issues in this list.";
      list.appendChild(empty);
      return;
    }
    rows.forEach((issue) => list.appendChild(issueCard(issue)));
  }
  store.addEventListener("change", () => {
    announceStoreFocus(store.value);
    draw();
  });
  status.addEventListener("change", draw);
  root.append(head, filters, list);
  draw();
  signPhotos(list);
}

function issueCard(issue) {
  const card = document.createElement("a");
  card.className = "card";
  card.href = hashForRoute({ name: "issues", issueId: issue.issueId });
  const badges = document.createElement("div");
  badges.className = "issue-badges";
  const store = document.createElement("span");
  store.className = "store-badge " + storeBrand(issue.store);
  store.textContent = issue.store || "";
  const urgency = document.createElement("span");
  urgency.className = "urgency " + String(issue.urgency || "").toLowerCase();
  urgency.textContent = issue.urgency || "";
  const state = document.createElement("span");
  state.className = "muted";
  state.textContent = statusLabel(issue.status);
  badges.append(store, urgency, state);
  const heading = document.createElement("strong");
  heading.textContent = issue.title || "Problem";
  const meta = document.createElement("p");
  meta.className = "muted";
  meta.textContent = (issue.reportedByName || "Someone") + (issue.createdAt ? " · " + when(issue.createdAt) : "") + (issue.equipmentName ? " · " + issue.equipmentName : "");
  card.append(badges, heading, meta);
  if (issue.photoUrl) {
    const img = document.createElement("img");
    img.className = "issue-photo";
    img.alt = "";
    img.dataset.photo = issue.photoUrl;
    card.appendChild(img);
  }
  return card;
}

async function signPhotos(scope) {
  const images = Array.from(scope.querySelectorAll("[data-photo]"));
  const keys = images.map((img) => img.dataset.photo).filter(Boolean);
  if (!keys.length) return;
  try {
    const signed = await api("signMediaRead", { keys });
    const urls = {};
    (signed.files || []).forEach((file) => { urls[file.objectKey] = file.url; });
    images.forEach((img) => {
      if (urls[img.dataset.photo]) img.src = urls[img.dataset.photo];
    });
  } catch (err) {
    images.forEach((img) => img.remove());
  }
}

function paintDetail(root, data, issueId, user) {
  const issue = (data.issues || []).find((item) => item.issueId === issueId);
  root.innerHTML = "";
  const back = document.createElement("p");
  back.className = "no-print";
  const link = document.createElement("a");
  link.href = "#/issues";
  link.dataset.nav = "issues";
  link.textContent = "← Issues";
  back.appendChild(link);
  root.appendChild(back);
  if (!issue) {
    announceStoreFocus("");
    const missing = document.createElement("p");
    missing.className = "muted";
    missing.textContent = "That issue was not found.";
    root.appendChild(missing);
    return;
  }
  announceStoreFocus(issue.store);
  const card = document.createElement("div");
  card.className = "card";
  card.appendChild(issueCard(issue));
  if (issue.description) {
    const copy = document.createElement("p");
    copy.textContent = issue.description;
    card.appendChild(copy);
  }
  if (issue.resolutionNotes) {
    const notes = document.createElement("p");
    notes.className = "muted";
    notes.textContent = "Notes: " + issue.resolutionNotes;
    card.appendChild(notes);
  }
  const manager = !!data.canManage;
  const reporter = String(issue.reportedBy || "").toLowerCase() === String(user.email || "").toLowerCase();
  const canUpdate = manager || (reporter && issue.status === "open");
  if (canUpdate) card.appendChild(statusForm(issue, data, user));
  const remove = document.createElement("div");
  remove.className = "nav-row no-print";
  appendRecordDelete(remove, user, {
    kind: "issue",
    label: issue.title || "this report",
    action: "deleteIssue",
    payload: { issueId: issue.issueId },
  }, (saved) => {
    showIssueList(user, issueListFromDelete(data, issue.issueId, saved));
  });
  if (remove.childElementCount) card.appendChild(remove);
  if (issue.linkedTodoId) {
    const linked = document.createElement("p");
    const todo = issue.linkedTodo || {};
    linked.textContent = "Already a to-do" + (todo.assignedTo ? " for " + todo.assignedTo : "") + (todo.dueDate ? " · due " + (formatCalendarDay(todo.dueDate) || todo.dueDate) : "") + ".";
    const todoLink = document.createElement("a");
    todoLink.href = "#/my-todos";
    todoLink.dataset.nav = "mytodos";
    todoLink.textContent = " Open to-dos";
    linked.appendChild(todoLink);
    card.appendChild(linked);
  } else if (manager) {
    card.appendChild(todoForm(issue, data, user));
  }
  root.appendChild(card);
  signPhotos(card);
}

function statusForm(issue, data, user) {
  const form = document.createElement("form");
  form.className = "no-print";
  const status = document.createElement("select");
  [["open", "Open"], ["in_progress", "In progress"], ["resolved", "Resolved"]].forEach(([value, text]) => {
    status.appendChild(option(value, text, issue.status === value));
  });
  const notes = document.createElement("textarea");
  notes.rows = 3;
  notes.value = issue.resolutionNotes || "";
  notes.placeholder = "What was done, or what still needs doing";
  const button = document.createElement("button");
  button.type = "submit";
  button.textContent = "Save status";
  const message = document.createElement("p");
  message.className = "muted";
  message.setAttribute("role", "status");
  form.append(field("Status", status), field("Resolution notes", notes), button, message);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = true;
    message.textContent = "Saving…";
    try {
      const saved = await api("updateIssue", {
        issueId: issue.issueId,
        status: status.value,
        resolutionNotes: notes.value,
      });
      paintDetail(box("issuesRoot"), saved, issue.issueId, user);
    } catch (err) {
      message.textContent = err.message;
      button.disabled = false;
    }
  });
  return form;
}

function todoForm(issue, data, user) {
  const form = document.createElement("form");
  form.className = "no-print";
  const heading = document.createElement("strong");
  heading.textContent = "Turn into a to-do";
  const assignee = document.createElement("select");
  assignee.appendChild(option("", "Unassigned", true));
  (data.assignees || []).filter((person) => (person.stores || []).indexOf(issue.store) !== -1).forEach((person) => {
    assignee.appendChild(option(person.email, person.name || person.email, false));
  });
  const due = document.createElement("input");
  due.type = "date";
  const button = document.createElement("button");
  button.type = "submit";
  button.textContent = "Create to-do";
  const message = document.createElement("p");
  message.className = "muted";
  message.setAttribute("role", "status");
  form.append(heading, field("Assign to", assignee), field("Due date", due), button, message);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = true;
    message.textContent = "Creating…";
    try {
      await api("issueToTodo", {
        issueId: issue.issueId,
        assigneeEmail: assignee.value,
        dueDate: due.value,
      });
      const fresh = await api("listIssues");
      paintDetail(box("issuesRoot"), fresh, issue.issueId, user);
    } catch (err) {
      message.textContent = err.message;
      button.disabled = false;
    }
  });
  return form;
}

function paintEquipment(root, data, user) {
  root.innerHTML = "";
  const head = document.createElement("div");
  head.className = "nav-row no-print";
  const title = document.createElement("h1");
  title.textContent = "Equipment";
  title.style.marginRight = "auto";
  const back = document.createElement("button");
  back.type = "button";
  back.className = "secondary";
  back.textContent = "Issues";
  back.addEventListener("click", () => paintList(root, data, user));
  head.append(title, back);
  root.appendChild(head);
  const form = document.createElement("form");
  form.className = "card no-print";
  const name = document.createElement("input");
  name.type = "text";
  name.required = true;
  name.placeholder = "Espresso Machine #1";
  const location = document.createElement("input");
  location.type = "text";
  location.placeholder = "Walk-in or Kitchen";
  const notes = document.createElement("textarea");
  notes.rows = 2;
  const store = document.createElement("select");
  (data.stores || []).forEach((item, index) => store.appendChild(option(item.code, item.code + " — " + (item.label || ""), index === 0)));
  store.addEventListener("change", () => announceStoreFocus(store.value));
  announceStoreFocus(store.value);
  const message = document.createElement("p");
  message.className = "muted";
  const save = document.createElement("button");
  save.type = "submit";
  save.textContent = "Add equipment";
  form.append(field("Store", store), field("Name", name), field("Location", location), field("Notes", notes), save, message);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    save.disabled = true;
    try {
      const saved = await api("saveEquipment", {
        store: store.value,
        name: name.value,
        location: location.value,
        notes: notes.value,
        active: true,
      });
      paintEquipment(root, saved, user);
    } catch (err) {
      message.textContent = err.message;
      save.disabled = false;
    }
  });
  root.appendChild(form);
  const list = document.createElement("div");
  (data.equipment || []).forEach((item) => {
    const card = document.createElement("div");
    card.className = "card";
    const heading = document.createElement("strong");
    heading.textContent = item.name + (item.active ? "" : " (inactive)");
    const meta = document.createElement("p");
    meta.className = "muted";
    meta.textContent = item.store + (item.location ? " · " + item.location : "") + (item.notes ? " · " + item.notes : "");
    const actions = document.createElement("div");
    actions.className = "issue-actions no-print";
    const history = document.createElement("button");
    history.type = "button";
    history.textContent = "Repair history";
    history.addEventListener("click", () => showHistory(root, data, item, user));
    const qr = document.createElement("button");
    qr.type = "button";
    qr.className = "secondary";
    qr.textContent = "Print QR code";
    qr.addEventListener("click", () => showQr(root, data, item, user));
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "secondary";
    toggle.textContent = item.active ? "Deactivate" : "Activate";
    toggle.addEventListener("click", async () => {
      const saved = await api("saveEquipment", {
        equipmentId: item.equipmentId,
        name: item.name,
        location: item.location,
        notes: item.notes,
        active: !item.active,
      });
      paintEquipment(root, saved, user);
    });
    actions.append(history, qr, toggle);
    appendRecordDelete(actions, user, {
      kind: "equipment",
      label: item.name || "this equipment",
      action: "deleteEquipment",
      payload: { equipmentId: item.equipmentId },
    }, (saved) => paintEquipment(root, saved, user));
    card.append(heading, meta, actions);
    list.appendChild(card);
  });
  if (!(data.equipment || []).length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No equipment yet.";
    list.appendChild(empty);
  }
  root.appendChild(list);
}

async function showHistory(root, data, item, user) {
  root.innerHTML = "<h1>Repair history</h1><p class=\"muted\">Loading…</p>";
  try {
    const payload = await api("getEquipment", { equipmentId: item.equipmentId });
    root.innerHTML = "";
    const back = document.createElement("p");
    back.className = "no-print";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary";
    button.textContent = "← Equipment";
    button.addEventListener("click", () => paintEquipment(root, data, user));
    back.appendChild(button);
    const title = document.createElement("h1");
    title.textContent = payload.equipment.name;
    const meta = document.createElement("p");
    meta.className = "muted";
    meta.textContent = payload.equipment.store + (payload.equipment.location ? " · " + payload.equipment.location : "");
    root.append(back, title, meta);
    const issues = payload.issues || [];
    if (!issues.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "No problems have been reported for this equipment.";
      root.appendChild(empty);
      return;
    }
    issues.forEach((issue) => root.appendChild(issueCard(issue)));
  } catch (err) {
    root.innerHTML = "<p class=\"error\">" + escapeHtml(err.message) + "</p>";
  }
}

function showQr(root, data, item, user) {
  root.innerHTML = "";
  const back = document.createElement("p");
  back.className = "no-print";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "secondary";
  button.textContent = "← Equipment";
  button.addEventListener("click", () => paintEquipment(root, data, user));
  back.appendChild(button);
  const sheet = document.createElement("div");
  sheet.className = "card qr-sheet";
  const title = document.createElement("h1");
  title.textContent = item.name;
  const meta = document.createElement("p");
  meta.textContent = item.store + (item.location ? " · " + item.location : "");
  const help = document.createElement("p");
  help.textContent = "Scan to report a problem with this equipment.";
  const link = reportLink(item.store, item.equipmentId);
  const code = document.createElement("div");
  code.innerHTML = qrSvg(link);
  const address = document.createElement("p");
  address.className = "muted";
  const anchor = document.createElement("a");
  anchor.href = hashForRoute({ name: "report", store: item.store, equipmentId: item.equipmentId });
  anchor.textContent = link;
  address.appendChild(anchor);
  const print = document.createElement("button");
  print.type = "button";
  print.className = "no-print";
  print.textContent = "Print";
  print.addEventListener("click", () => window.print());
  sheet.append(title, meta, help, code, address, print);
  root.append(back, sheet);
}
