import { api } from "./api.js";
import { readScreenCache, writeScreenCache, skeletonHtml } from "./screen-cache.js";
import { formatChicagoCreatedWhen } from "./dates.js";
import { fileToAvatarDataUrl, initialsFor, isAvatarDataUrl } from "./profile.js";
import {
  CAPABILITY_COPY,
  STORE_CHOICES,
  STORE_LEVELS,
  canCustomizePermissions,
  canManagePeople,
  effectiveCapabilities,
  grantableCapabilities,
  hasCustomPermissions,
  normalizeOverrides,
  permissionLocked,
  roleLabel,
  storeRoleParts,
} from "./roles.js";

export function canShowDelete(editor, person) {
  if (!editor || editor.admin !== true) return false;
  if (!person || !person.userId) return false;
  if (editor.userId && String(editor.userId) === String(person.userId)) return false;
  return true;
}

export function deleteConfirmCopy(name) {
  const who = String(name || "").trim() || "this person";
  return {
    title: "Are you sure?",
    remove: "Delete " + who + " permanently? This removes them and can't be undone.",
    keep: "Deactivate turns off their login but keeps them.",
    confirm: "Delete permanently",
    deactivate: "Deactivate instead",
    cancel: "Cancel",
  };
}

function brandFor(code) {
  const found = STORE_CHOICES.find((store) => store.code === code);
  return found ? found.brand : "other";
}

function roleChoices(selected) {
  const select = document.createElement("select");
  [["", "None"]].concat(STORE_LEVELS.map((level) => [level.id, level.label])).forEach(([value, text]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    if (String(selected || "") === value) option.selected = true;
    select.appendChild(option);
  });
  return select;
}

function badgeRow(person) {
  const row = document.createElement("p");
  row.className = "role-badges";
  if (person.admin) {
    const admin = document.createElement("span");
    admin.className = "role-badge admin";
    admin.textContent = "Admin";
    row.appendChild(admin);
  } else {
    storeRoleParts(person).forEach((part) => {
      const badge = document.createElement("span");
      badge.className = "role-badge";
      const code = document.createElement("span");
      code.className = "store-badge " + brandFor(part.code);
      code.textContent = part.code;
      badge.append(code, document.createTextNode(roleLabel(part.role) || part.role));
      row.appendChild(badge);
    });
  }
  if (hasCustomPermissions(person)) {
    const custom = document.createElement("span");
    custom.className = "role-badge custom";
    custom.textContent = "Custom";
    row.appendChild(custom);
  }
  if (!row.childNodes.length) {
    const none = document.createElement("span");
    none.className = "muted";
    none.textContent = "No store access yet";
    row.appendChild(none);
  }
  return row;
}

function draftUserFromForm(root, person, adminBox) {
  const admin = adminBox ? adminBox.checked : !!(person && person.admin);
  return {
    userId: person && person.userId,
    admin,
    role: admin ? "admin" : "",
    storeRoles: admin ? {} : readStoreRoles(root),
    extraPermissions: person && person.extraPermissions,
    removedPermissions: person && person.removedPermissions,
  };
}

function permissionState(section) {
  return section._permissionState || { extraPermissions: [], removedPermissions: [] };
}

function focusedPermissionCap(section) {
  const active = typeof document !== "undefined" ? document.activeElement : null;
  if (!active || !section.contains(active)) return "";
  return (active.dataset && active.dataset.cap) || "";
}

function restorePermissionFocus(section, cap) {
  if (!cap) return;
  const again = section.querySelector('input[data-cap="' + cap + '"]');
  if (again && typeof again.focus === "function") again.focus();
}

function syncCustomPermissionChrome(section, count) {
  const empty = count === 0;
  section.hidden = empty;
  if (section._help) section._help.hidden = empty;
  if (section._reset) section._reset.hidden = empty;
  if (section._empty) section._empty.hidden = !empty;
}

function paintPermissionRows(section, editor, person, draft) {
  const list = section.querySelector(".custom-permission-list");
  if (!list) return;
  const focusedCap = focusedPermissionCap(section);
  list.textContent = "";
  const grantable = (editor.grantablePermissions && editor.grantablePermissions.length)
    ? editor.grantablePermissions
    : grantableCapabilities(editor.admin ? { admin: true, role: "admin" } : editor);
  const state = permissionState(section);
  const shaped = Object.assign({}, draft, state);
  const overrides = normalizeOverrides(shaped, state.extraPermissions, state.removedPermissions);
  section._permissionState = overrides;
  const effective = effectiveCapabilities(Object.assign({}, draft, overrides));
  let painted = 0;
  grantable.forEach((cap) => {
    const copy = CAPABILITY_COPY[cap];
    if (!copy) return;
    painted += 1;
    const row = document.createElement("label");
    row.className = "choice custom-permission";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.dataset.cap = cap;
    box.checked = effective.indexOf(cap) !== -1;
    box.disabled = permissionLocked(editor, person, cap);
    const text = document.createElement("span");
    text.className = "custom-permission-copy";
    const title = document.createElement("strong");
    title.textContent = copy.label;
    const hint = document.createElement("span");
    hint.className = "muted";
    hint.textContent = copy.description;
    text.append(title, hint);
    row.append(box, text);
    if (overrides.extraPermissions.indexOf(cap) !== -1) {
      const tag = document.createElement("span");
      tag.className = "perm-tag added";
      tag.textContent = "Added";
      row.appendChild(tag);
    } else if (overrides.removedPermissions.indexOf(cap) !== -1) {
      const tag = document.createElement("span");
      tag.className = "perm-tag removed";
      tag.textContent = "Removed";
      row.appendChild(tag);
    }
    box.addEventListener("change", () => {
      const nextDraft = Object.assign({}, draftUserFromForm(section._formRoot, person, section._adminBox), {
        extraPermissions: [],
        removedPermissions: [],
      });
      const checked = [];
      section.querySelectorAll("input[data-cap]").forEach((input) => {
        if (input.checked) checked.push(input.dataset.cap);
      });
      const base = effectiveCapabilities(nextDraft);
      const extra = checked.filter((item) => base.indexOf(item) === -1);
      const removed = base.filter((item) => grantable.indexOf(item) !== -1 && checked.indexOf(item) === -1);
      const keptExtra = (state.extraPermissions || []).filter((item) => grantable.indexOf(item) === -1);
      const keptRemoved = (state.removedPermissions || []).filter((item) => grantable.indexOf(item) === -1);
      section._permissionState = normalizeOverrides(
        Object.assign({}, nextDraft, { extraPermissions: extra.concat(keptExtra), removedPermissions: removed.concat(keptRemoved) }),
        extra.concat(keptExtra),
        removed.concat(keptRemoved),
      );
      paintPermissionRows(section, editor, person, draftUserFromForm(section._formRoot, person, section._adminBox));
    });
    list.appendChild(row);
  });
  syncCustomPermissionChrome(section, painted);
  restorePermissionFocus(section, focusedCap);
}

function createCustomPermissions(editor, person, form, adminBox) {
  if (!canCustomizePermissions(editor, person)) return null;
  const section = document.createElement("details");
  section.className = "custom-permissions";
  section._formRoot = form;
  section._adminBox = adminBox;
  const start = normalizeOverrides(person || { storeRoles: {} }, person && person.extraPermissions, person && person.removedPermissions);
  section._permissionState = start;
  const summary = document.createElement("summary");
  summary.textContent = "Custom permissions";
  const help = document.createElement("p");
  help.className = "muted";
  help.textContent = "These start from the role at each store. Turn one off to take it away, or turn one on to add it for this person only.";
  const list = document.createElement("div");
  list.className = "custom-permission-list";
  const empty = document.createElement("p");
  empty.className = "muted custom-permissions-empty";
  empty.hidden = true;
  empty.textContent = "There are no extra permissions to change for this person.";
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "secondary";
  reset.textContent = "Reset to role defaults";
  reset.addEventListener("click", () => {
    section._permissionState = { extraPermissions: [], removedPermissions: [] };
    paintPermissionRows(section, editor, person, draftUserFromForm(form, person, adminBox));
  });
  section._help = help;
  section._reset = reset;
  section._empty = empty;
  section.append(summary, help, list, empty, reset);
  const refresh = () => paintPermissionRows(section, editor, person, draftUserFromForm(form, person, adminBox));
  section.resetPermissions = () => {
    section._permissionState = { extraPermissions: [], removedPermissions: [] };
    section.open = false;
    refresh();
  };
  form.addEventListener("change", (event) => {
    const target = event.target;
    if (!target) return;
    if (target.dataset && target.dataset.store) refresh();
    if (adminBox && target === adminBox) refresh();
  });
  if (adminBox) adminBox.addEventListener("change", refresh);
  form.querySelectorAll("select[data-store]").forEach((select) => {
    select.addEventListener("change", refresh);
  });
  refresh();
  return section;
}

export function permissionPayload(section) {
  if (!section) return {};
  const state = permissionState(section);
  return {
    extraPermissions: state.extraPermissions || [],
    removedPermissions: state.removedPermissions || [],
  };
}

function storeFields(editor, currentRoles, idPrefix) {
  const grid = document.createElement("div");
  grid.className = "store-role-grid";
  (editor.stores || STORE_CHOICES).forEach((store) => {
    const code = store.code;
    const row = document.createElement("div");
    row.className = "store-role-row";
    const name = document.createElement("span");
    name.className = "store-role-name";
    const pill = document.createElement("span");
    pill.className = "store-badge " + brandFor(code);
    pill.textContent = code;
    const words = document.createElement("span");
    words.textContent = store.label || code;
    name.append(pill, words);
    row.appendChild(name);
    if (store.canEdit === false) {
      const held = document.createElement("span");
      held.className = "muted";
      const level = currentRoles[code] ? roleLabel(currentRoles[code]) : "None";
      held.textContent = level + " · ask an admin to change this store";
      row.appendChild(held);
    } else {
      const select = roleChoices(currentRoles[code] || "");
      select.dataset.store = code;
      select.id = idPrefix + "-store-" + code;
      select.setAttribute("aria-label", (store.label || code) + " access");
      row.appendChild(select);
    }
    grid.appendChild(row);
  });
  return grid;
}

function readStoreRoles(root) {
  const storeRoles = {};
  root.querySelectorAll("select[data-store]").forEach((select) => {
    let value = select.value;
    if (!value) {
      const picked = Array.prototype.slice.call(select.querySelectorAll("option")).find((option) => option.selected);
      if (picked) value = picked.value;
    }
    if (value) storeRoles[select.dataset.store] = value;
  });
  return storeRoles;
}

function storeRoleSection(editor, currentRoles, idPrefix, withHeading) {
  const section = document.createElement("div");
  section.className = "store-role-section";
  if (withHeading) {
    const levels = document.createElement("p");
    levels.className = "muted";
    levels.textContent = "What they can do at each store";
    section.appendChild(levels);
  }
  section.appendChild(storeFields(editor, currentRoles, idPrefix));
  return section;
}

function clearStoreRoleSelects(root) {
  if (!root) return;
  root.querySelectorAll("select[data-store]").forEach((select) => {
    select.value = "";
    Array.prototype.slice.call(select.querySelectorAll("option")).forEach((option) => {
      option.selected = !option.value;
    });
  });
}

function syncAdminStoreSection(section, adminBox) {
  if (!section) return;
  const hide = !!(adminBox && adminBox.checked);
  section.hidden = hide;
  section.querySelectorAll("select[data-store]").forEach((select) => {
    select.disabled = hide;
    select.tabIndex = hide ? -1 : 0;
  });
  if (hide) clearStoreRoleSelects(section);
}

function submittedStoreRoles(root, adminBox) {
  if (adminBox && adminBox.checked) return {};
  return readStoreRoles(root);
}

export function canSetProfilePhoto(editor) {
  return !!(editor && editor.admin === true);
}

// next is null until the admin picks or clears a picture.
// A saved picture stays put until next is a new photo or "".
export function profilePhotoChange(current, next) {
  const saved = isAvatarDataUrl(current) ? current : "";
  if (next == null) return { photo: saved, changed: false, value: undefined };
  const photo = isAvatarDataUrl(next) ? next : "";
  const changed = photo !== saved;
  return { photo, changed, value: changed ? photo : undefined };
}

export function profilePhotoPayload(editor, change) {
  if (!canSetProfilePhoto(editor) || !change || change.changed !== true) return {};
  return { avatarDataUrl: change.value == null ? "" : change.value };
}

const photoInflight = new WeakMap();

export function settleProfilePhoto(root) {
  return photoInflight.get(root) || Promise.resolve();
}

export function createProfilePhotoField(doc, options) {
  const documentRef = doc || document;
  const opts = options || {};
  const readFile = opts.readFile || fileToAvatarDataUrl;
  let next = null;
  let busy = false;

  const root = documentRef.createElement("div");
  root.className = "user-photo-field";

  const title = documentRef.createElement("p");
  const strong = documentRef.createElement("strong");
  strong.textContent = "Profile picture";
  const optional = documentRef.createElement("span");
  optional.className = "muted";
  optional.textContent = " (optional)";
  title.append(strong, optional);

  const hint = documentRef.createElement("p");
  hint.className = "muted";
  hint.textContent = opts.hint || "Leave it blank and they add their own photo the first time they sign in.";

  const preview = documentRef.createElement("div");
  preview.className = "avatar-preview";
  const initials = documentRef.createElement("span");
  const img = documentRef.createElement("img");
  img.alt = "";
  preview.append(img, initials);

  const status = documentRef.createElement("p");
  status.className = "muted";
  status.setAttribute("role", "status");

  const actions = documentRef.createElement("p");
  actions.className = "nav-row";
  const choose = documentRef.createElement("button");
  choose.type = "button";
  choose.textContent = "Choose a photo";
  choose.setAttribute("aria-label", "Choose a profile picture");
  const clear = documentRef.createElement("button");
  clear.type = "button";
  clear.className = "secondary";
  clear.textContent = "Remove photo";

  const file = documentRef.createElement("input");
  file.type = "file";
  file.accept = "image/*";
  file.className = "user-photo-file visually-hidden";
  file.tabIndex = -1;
  file.setAttribute("aria-hidden", "true");

  actions.append(choose, clear);
  root.append(title, hint, preview, actions, status, file);

  function savedPhoto() {
    return isAvatarDataUrl(opts.current) ? opts.current : "";
  }

  function personName() {
    if (typeof opts.nameOf === "function") return opts.nameOf() || "";
    return opts.name || "";
  }

  function setStatus(message, failed) {
    status.textContent = message || "";
    status.className = failed ? "error" : "muted";
  }

  function paintField() {
    const change = profilePhotoChange(opts.current, next);
    initials.textContent = initialsFor({ name: personName() });
    if (change.photo) {
      img.src = change.photo;
      img.hidden = false;
      initials.hidden = true;
    } else {
      img.src = "";
      img.hidden = true;
      initials.hidden = false;
    }
    const pendingPick = next != null && isAvatarDataUrl(next);
    const markedClear = next === "" && !!savedPhoto();
    const showingSaved = next == null && !!savedPhoto();
    clear.hidden = !(pendingPick || showingSaved || markedClear);
    clear.textContent = pendingPick ? "Clear" : (markedClear ? "Undo" : "Remove photo");
    choose.disabled = busy;
    clear.disabled = busy;
  }

  function onClear() {
    if (busy) return;
    const saved = savedPhoto();
    if (next != null && isAvatarDataUrl(next)) next = null;
    else if (saved && next == null) {
      next = "";
      setStatus("This photo will be removed when you save.");
      paintField();
      return;
    } else next = null;
    setStatus("");
    paintField();
  }

  async function applyPick(picked) {
    if (!picked) return;
    busy = true;
    paintField();
    setStatus("Preparing photo…");
    try {
      const dataUrl = await readFile(picked);
      if (!isAvatarDataUrl(dataUrl)) throw new Error("Choose a photo.");
      next = dataUrl;
      setStatus("");
    } catch (err) {
      setStatus((err && err.message) || "Could not read that photo.", true);
    } finally {
      busy = false;
      paintField();
    }
  }

  choose.addEventListener("click", () => file.click());
  clear.addEventListener("click", onClear);
  file.addEventListener("change", () => {
    const picked = file.files && file.files[0];
    file.value = "";
    photoInflight.set(root, applyPick(picked));
  });

  paintField();
  return {
    root,
    isBusy() { return busy; },
    read() { return profilePhotoChange(opts.current, next); },
    refresh() { paintField(); },
    reset() {
      next = null;
      busy = false;
      file.value = "";
      file.files = null;
      setStatus("");
      paintField();
    },
  };
}

function note(id) {
  const node = document.createElement("p");
  node.className = "muted";
  node.id = id;
  node.setAttribute("role", "status");
  return node;
}

function setNote(id, message, failed, warning, success) {
  const node = document.getElementById(id);
  if (!node) return;
  node.textContent = message || "";
  node.className = failed ? "error" : (warning ? "warning" : (success ? "success" : "muted"));
}

function labeledField(id, text, input) {
  const wrap = document.createElement("p");
  wrap.className = "field";
  const label = document.createElement("label");
  label.htmlFor = id;
  label.setAttribute("for", id);
  label.textContent = text;
  input.id = id;
  wrap.append(label, input);
  return wrap;
}

function clearLiveAddFormIdentity() {
  const status = document.getElementById("userStatus");
  const liveForm = status && status.closest ? status.closest("form") : null;
  if (!liveForm) return;
  const liveName = liveForm.querySelector("#newUserName");
  const liveEmail = liveForm.querySelector("#newUserEmail");
  if (liveName) liveName.value = "";
  if (liveEmail) liveEmail.value = "";
}

export function lastSignedInLabel(person) {
  const stamp = formatChicagoCreatedWhen(person && person.last_login_at);
  return stamp ? "Last signed in: " + stamp : "Never signed in";
}

export function addUserInviteNote(result, name, email) {
  const who = String(name || "").trim() || "This person";
  const address = String(email || (result && result.user && result.user.email) || "").trim();
  if (result && result.invite_sent === false) {
    let text = who + " was added, but the invite email could not be sent";
    if (address) text += " to " + address;
    text += ".";
    if (result.temporaryPassword) {
      text += " Temporary password (shown once): " + result.temporaryPassword + ".";
    } else {
      text += " Share the temporary password with them so they can sign in.";
    }
    if (result.invite_error) text += " " + result.invite_error;
    return { text, warning: true };
  }
  return { text: "Added " + who + " and sent their invite email.", warning: false };
}

export function resendInviteConfirm(name) {
  const who = String(name || "").trim() || "this person";
  return "Send a new invite email to " + who + " with a fresh temporary password? This will replace their current password.";
}

export function resendInviteNote(result, email) {
  const address = String(email || (result && result.user && result.user.email) || "").trim();
  if (result && result.invite_sent === false) {
    let text = "The password was reset, but the invite email could not be sent";
    if (address) text += " to " + address;
    text += ".";
    if (result.temporaryPassword) {
      text += " Temporary password (shown once): " + result.temporaryPassword + ".";
    }
    if (result.invite_error) text += " " + result.invite_error;
    return { text, warning: true };
  }
  return { text: address ? "Invite resent to " + address : "Invite resent.", warning: false };
}

function passwordModeField() {
  const box = document.createElement("fieldset");
  box.className = "password-mode";
  const legend = document.createElement("legend");
  legend.textContent = "Temporary password";
  box.appendChild(legend);

  const generateLabel = document.createElement("label");
  generateLabel.className = "password-mode-choice";
  const generate = document.createElement("input");
  generate.type = "radio";
  generate.name = "newUserPasswordMode";
  generate.value = "generate";
  generate.checked = true;
  const generateText = document.createElement("span");
  generateText.textContent = "Generate a temporary password";
  generateLabel.append(generate, generateText);

  const chooseLabel = document.createElement("label");
  chooseLabel.className = "password-mode-choice";
  const choose = document.createElement("input");
  choose.type = "radio";
  choose.name = "newUserPasswordMode";
  choose.value = "choose";
  const chooseText = document.createElement("span");
  chooseText.textContent = "Choose a temporary password";
  chooseLabel.append(choose, chooseText);

  const hint = document.createElement("p");
  hint.className = "muted";
  hint.textContent = "The app can make a password and email it with their sign-in instructions.";

  const password = document.createElement("input");
  password.type = "text";
  password.id = "newUserPassword";
  password.name = "newUserPassword";
  password.placeholder = "Temporary password (10+ characters)";
  password.autocomplete = "off";
  password.setAttribute("aria-label", "Temporary password");
  password.tabIndex = -1;
  const passwordWrap = labeledField("newUserPassword", "Temporary password", password);
  passwordWrap.hidden = true;
  password.required = false;

  function sync() {
    const custom = choose.checked;
    passwordWrap.hidden = !custom;
    password.required = custom;
    password.tabIndex = custom ? 0 : -1;
    password.disabled = !custom;
    if (!custom) password.value = "";
  }
  generate.addEventListener("change", sync);
  choose.addEventListener("change", sync);
  box.append(generateLabel, chooseLabel, hint, passwordWrap);
  sync();
  return {
    root: box,
    generate,
    choose,
    password,
    isCustom() { return choose.checked; },
    reset() {
      generate.checked = true;
      choose.checked = false;
      password.value = "";
      sync();
    },
  };
}

// iPadOS (Safari and Chrome, both WebKit) does not move focus on Tab from a
// hardware keyboard unless Settings > Accessibility > Keyboards > Full Keyboard
// Access is on, so Tab in the Name field appears to do nothing. Move focus
// ourselves through the form's visible, enabled controls. Desktop browsers get
// the same order, and Tab still leaves the form from its first/last control.
const TAB_CONTROL_TAGS = { INPUT: true, SELECT: true, TEXTAREA: true, BUTTON: true, SUMMARY: true, A: true };

function tabControlHidden(el, form) {
  for (let node = el; node; node = node.parentElement) {
    if (node.hidden) return true;
    if (node.getAttribute && node.getAttribute("aria-hidden") === "true") return true;
    // Contents of a closed <details> are not shown; its <summary> still is.
    if (node !== el && node.tagName === "DETAILS" && !node.open && !(el.tagName === "SUMMARY" && el.parentElement === node)) return true;
    if (node === form) break;
  }
  // offsetParent is null for display:none elements (and for position:fixed, which the form does not use).
  if (el.offsetParent === null && el.tagName !== "BODY") return true;
  return false;
}

export function addFormTabControls(form) {
  if (!form || !form.querySelectorAll) return [];
  const all = [];
  (function collect(node) {
    Array.prototype.slice.call(node.children || []).forEach((child) => {
      if (TAB_CONTROL_TAGS[child.tagName]) all.push(child);
      collect(child);
    });
  })(form);
  const usable = all.filter((el) => {
    if (!TAB_CONTROL_TAGS[el.tagName]) return false;
    if (el.disabled) return false;
    if (el.tagName === "INPUT" && String(el.type || "").toLowerCase() === "hidden") return false;
    if (el.tagName === "A" && !el.getAttribute("href")) return false;
    const tabindex = el.getAttribute ? el.getAttribute("tabindex") : null;
    if (tabindex != null && Number(tabindex) < 0) return false;
    if (typeof el.tabIndex === "number" && el.tabIndex < 0) return false;
    return !tabControlHidden(el, form);
  });
  // A radio group is one Tab stop: the checked radio, or the first one if none is checked.
  return usable.filter((el) => {
    if (el.tagName !== "INPUT" || String(el.type || "").toLowerCase() !== "radio" || !el.name) return true;
    const group = usable.filter((other) => other.tagName === "INPUT" && String(other.type || "").toLowerCase() === "radio" && other.name === el.name);
    const checked = group.find((other) => other.checked);
    return el === (checked || group[0]);
  });
}

export function handleAddFormTab(event, form) {
  if (!event || event.key !== "Tab" || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return false;
  const doc = form.ownerDocument || document;
  const active = doc.activeElement;
  if (!active || !form.contains(active)) return false;
  const controls = addFormTabControls(form);
  let index = controls.indexOf(active);
  if (index < 0 && active.tagName === "INPUT" && String(active.type || "").toLowerCase() === "radio" && active.name) {
    index = controls.findIndex((el) => el.tagName === "INPUT" && el.name === active.name && String(el.type || "").toLowerCase() === "radio");
  }
  if (index < 0) return false;
  const next = event.shiftKey ? index - 1 : index + 1;
  // First control + Shift+Tab, or last control + Tab: let the browser leave the form.
  if (next < 0 || next >= controls.length) return false;
  event.preventDefault();
  const target = controls[next];
  target.focus();
  return true;
}

export function renderPeople(box, data, reload, options) {
  const request = (options && options.request) || api;
  const readFile = options && options.readFile;
  const viewingAs = !!(options && options.viewingAs);
  const editor = data.editor || { admin: false, stores: [] };
  const keptForm = box.querySelector("form.add-person-form");
  const keepForm = !!(keptForm && keptForm.parentElement === box && addSomeoneFormInUse(keptForm));
  if (keepForm) {
    Array.prototype.slice.call(box.children).forEach((child) => {
      if (child !== keptForm) box.removeChild(child);
    });
    (data.users || []).forEach((person) => paintPerson(box, person, editor, reload, request, readFile, viewingAs));
    return;
  } else {
    box.innerHTML = "";
  }
  const form = document.createElement("form");
  form.className = "card add-person-form";
  form.setAttribute("autocomplete", "off");
  form.autocomplete = "off";
  form.addEventListener("keydown", (event) => handleAddFormTab(event, form));
  const title = document.createElement("strong");
  title.textContent = "Add someone";
  const intro = document.createElement("p");
  intro.className = "muted";
  const senior = roleLabel("gm") || "Senior Management";
  intro.textContent = editor.admin
    ? "Pick None, Team Member, Trainer, Manager, or " + senior + " at each store. Admin can open every store, checklists, and people."
    : "You can set Team Member, Trainer, Manager, or " + senior + " at stores where you are " + senior + ".";
  form.append(title, intro);

  const name = document.createElement("input");
  name.type = "text";
  name.name = "newUserName";
  name.placeholder = "Name";
  name.autocomplete = "off";
  name.required = true;
  const email = document.createElement("input");
  email.type = "email";
  email.name = "newUserEmail";
  email.placeholder = "Email";
  email.autocomplete = "off";
  email.required = true;
  const passwordMode = passwordModeField();
  form.append(labeledField("newUserName", "Name", name), labeledField("newUserEmail", "Email", email), passwordMode.root);

  let botBox = null;
  if (editor.admin) {
    const botLabel = document.createElement("label");
    botLabel.className = "choice";
    botBox = document.createElement("input");
    botBox.type = "checkbox";
    botBox.id = "newUserBot";
    botBox.name = "newUserBot";
    botLabel.append(botBox, document.createTextNode(" This is a bot — it never signs in, and an Admin can pick it as a Bills approver"));
    form.appendChild(botLabel);
  }

  let photoField = null;
  if (canSetProfilePhoto(editor)) {
    photoField = createProfilePhotoField(document, {
      current: "",
      nameOf: () => name.value,
      readFile,
      hint: "Leave it blank and they add their own photo the first time they sign in.",
    });
    form.appendChild(photoField.root);
    name.addEventListener("input", () => photoField.refresh());
  }

  let adminBox = null;
  if (editor.admin) {
    const label = document.createElement("label");
    label.className = "choice";
    adminBox = document.createElement("input");
    adminBox.type = "checkbox";
    adminBox.id = "newUserAdmin";
    adminBox.name = "newUserAdmin";
    label.append(adminBox, document.createTextNode(" Admin — can open every store, checklists, and people"));
    form.appendChild(label);
  }

  const addStoreSection = storeRoleSection(editor, {}, "new-user", true);
  form.appendChild(addStoreSection);
  let botStoreNote = null;
  if (botBox) {
    // Shown only while "This is a bot" is checked.
    botStoreNote = note("botStoreNote");
    botStoreNote.className = "muted bot-store-note";
    botStoreNote.textContent = "Leave every store unset (None) to give this bot all companies, including B6 Management Group. Pick stores to limit the bot to those stores.";
    botStoreNote.hidden = true;
    addStoreSection.appendChild(botStoreNote);
    const emailField = email.closest(".field") || email;
    const adminLabel = adminBox ? adminBox.closest("label") : null;
    botBox.addEventListener("change", () => {
      const on = botBox.checked;
      email.required = !on;
      email.disabled = on;
      emailField.hidden = on;
      botStoreNote.hidden = !on;
      if (on) email.value = "";
      passwordMode.root.hidden = on;
      if (photoField) photoField.root.hidden = on;
      mustChange.hidden = on;
      if (adminBox) { adminBox.disabled = on; if (on) adminBox.checked = false; if (adminLabel) adminLabel.hidden = on; syncAdminStoreSection(addStoreSection, adminBox); }
      save.textContent = on ? "Add bot" : "Add person";
    });
  }
  if (adminBox) {
    adminBox.addEventListener("change", () => syncAdminStoreSection(addStoreSection, adminBox));
    syncAdminStoreSection(addStoreSection, adminBox);
  }
  const addPermissions = createCustomPermissions(editor, null, form, adminBox);
  if (addPermissions) form.appendChild(addPermissions);

  const mustChange = document.createElement("label");
  mustChange.className = "choice";
  const mustBox = document.createElement("input");
  mustBox.type = "checkbox";
  mustBox.id = "newUserMustChange";
  mustBox.name = "newUserMustChange";
  mustBox.checked = true;
  mustChange.append(mustBox, document.createTextNode(" They choose a new password the first time they sign in"));
  const save = document.createElement("button");
  save.type = "submit";
  save.textContent = "Add person";
  form.append(mustChange, save, note("userStatus"));

  function resetAddSomeoneForm() {
    name.value = "";
    email.value = "";
    passwordMode.reset();
    if (photoField && typeof photoField.reset === "function") photoField.reset();
    if (adminBox) adminBox.checked = false;
    if (botBox && botBox.checked) { botBox.checked = false; botBox.dispatchEvent(new Event("change")); }
    syncAdminStoreSection(addStoreSection, adminBox);
    clearStoreRoleSelects(form);
    if (addPermissions && typeof addPermissions.resetPermissions === "function") {
      addPermissions.resetPermissions();
    }
    mustBox.checked = true;
    save.disabled = false;
    if (photoField) photoField.refresh();
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (photoField && photoField.isBusy()) {
      setNote("userStatus", "Wait for the photo to finish.", true);
      return;
    }
    setNote("userStatus", "Saving…");
    save.disabled = true;
    try {
      const payload = {
        name: name.value.trim(),
        email: email.value.trim(),
        generate_temp_password: !passwordMode.isCustom(),
        mustChangePassword: mustBox.checked,
        storeRoles: submittedStoreRoles(form, adminBox),
      };
      if (passwordMode.isCustom()) payload.password = passwordMode.password.value;
      if (adminBox) payload.admin = adminBox.checked;
      if (botBox && botBox.checked) payload.admin = false;
      Object.assign(payload, permissionPayload(addPermissions));
      const isBot = !!(botBox && botBox.checked);
      if (isBot) {
        payload.bot = true;
        delete payload.email;
        delete payload.password;
        payload.generate_temp_password = false;
      } else {
        Object.assign(payload, profilePhotoPayload(editor, photoField && photoField.read()));
      }
      const result = await request("addUser", payload);
      const flash = isBot
        ? { text: "Added " + payload.name + " as a bot. It can be picked as a Bills approver.", warning: false }
        : addUserInviteNote(result, payload.name, payload.email);
      resetAddSomeoneForm();
      await reload();
      clearLiveAddFormIdentity();
      setNote("userStatus", flash.text, false, flash.warning, !flash.warning);
      const status = document.getElementById("userStatus");
      if (status && typeof status.scrollIntoView === "function") status.scrollIntoView({ block: "nearest" });
    } catch (err) {
      setNote("userStatus", err.message, true);
      save.disabled = false;
    }
  });
  box.appendChild(form);

  (data.users || []).forEach((person) => paintPerson(box, person, editor, reload, request, readFile, viewingAs));
}

function fieldWrap(input) {
  const wrap = document.createElement("p");
  wrap.appendChild(input);
  return wrap;
}

export function personAvatarModel(person) {
  const photo = isAvatarDataUrl(person && person.avatarDataUrl) ? person.avatarDataUrl : "";
  return { initials: initialsFor(person || {}), photo };
}

export function createPersonAvatar(person) {
  const model = personAvatarModel(person);
  const avatar = document.createElement("span");
  avatar.className = "person-avatar";
  avatar.setAttribute("aria-hidden", "true");
  const initials = document.createElement("span");
  initials.className = "person-initials";
  initials.textContent = model.initials;
  const img = document.createElement("img");
  img.alt = "";
  if (model.photo) {
    img.src = model.photo;
    initials.hidden = true;
    img.addEventListener("error", () => {
      img.hidden = true;
      initials.hidden = false;
    });
  } else {
    img.hidden = true;
  }
  avatar.append(initials, img);
  return avatar;
}

function personIdentity(person, heading, email) {
  const row = document.createElement("div");
  row.className = "person-row";
  const id = document.createElement("div");
  id.className = "person-id";
  id.append(heading, email);
  row.append(createPersonAvatar(person), id);
  return row;
}

function paintPerson(box, person, editor, reload, request, readFile, viewingAs) {
  const call = request || api;
  const card = document.createElement("div");
  card.className = "card";
  const heading = document.createElement("strong");
  heading.textContent = person.name || "Person";
  const email = document.createElement("p");
  email.className = "muted";
  const flags = [
    person.active ? "Active" : "Inactive",
    person.hasPassword ? "" : "No password yet",
    person.mustChangePassword ? "Must change password" : "",
    person.locked ? "Sign-in locked" : "",
  ].filter(Boolean).join(" · ");
  email.textContent = person.bot ? "Bot · never signs in" + (flags ? " · " + flags : "") : person.email + (flags ? " · " + flags : "");
  const lastLogin = document.createElement("p");
  lastLogin.className = "muted last-login";
  lastLogin.textContent = lastSignedInLabel(person);
  card.append(personIdentity(person, heading, email), lastLogin, badgeRow(person));

  const actions = document.createElement("p");
  actions.className = "schedule-actions";
  const edit = document.createElement("button");
  edit.type = "button";
  edit.textContent = "Edit access";
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "secondary";
  reset.textContent = "Reset password";
  const resend = document.createElement("button");
  resend.type = "button";
  resend.className = "secondary";
  resend.textContent = "Resend invite";
  if (viewingAs) {
    resend.disabled = true;
    resend.hidden = true;
  }
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "secondary";
  toggle.textContent = person.active ? "Deactivate" : "Activate";
  actions.append(edit, reset, resend, toggle);
  if (canShowDelete(editor, person)) {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger";
    remove.textContent = "Delete";
    remove.addEventListener("click", () => openDeleteDialog(person, reload, call));
    actions.appendChild(remove);
  }
  card.append(actions, note("user-note-" + person.userId));

  const panel = document.createElement("form");
  panel.className = "card";
  panel.hidden = true;
  const panelTitle = document.createElement("strong");
  panelTitle.textContent = "Access for " + (person.name || "this person");
  const help = document.createElement("p");
  help.className = "muted";
  help.textContent = editor.admin
    ? "Admin can open every store, checklists, and people."
    : "You can change the stores where you are " + (roleLabel("gm") || "Senior Management") + ". Other stores stay as they are.";
  panel.append(panelTitle, help);

  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.value = person.name || "";
  nameInput.setAttribute("aria-label", "Name");
  panel.appendChild(fieldWrap(nameInput));

  let photoField = null;
  if (canSetProfilePhoto(editor)) {
    photoField = createProfilePhotoField(document, {
      current: person.avatarDataUrl || "",
      nameOf: () => nameInput.value,
      readFile,
      hint: "Shows on their account and on this page. Remove it and they are asked for a new one the next time they sign in.",
    });
    panel.appendChild(photoField.root);
    nameInput.addEventListener("input", () => photoField.refresh());
  }

  let adminBox = null;
  if (editor.admin) {
    const label = document.createElement("label");
    label.className = "choice";
    adminBox = document.createElement("input");
    adminBox.type = "checkbox";
    adminBox.id = "user-admin-" + person.userId;
    adminBox.checked = !!person.admin;
    label.append(adminBox, document.createTextNode(" Admin — can open every store, checklists, and people"));
    panel.appendChild(label);
  }
  const editStoreSection = storeRoleSection(editor, person.storeRoles || {}, "user-" + person.userId, true);
  panel.appendChild(editStoreSection);
  if (adminBox) {
    adminBox.addEventListener("change", () => syncAdminStoreSection(editStoreSection, adminBox));
    syncAdminStoreSection(editStoreSection, adminBox);
  }
  const editPermissions = createCustomPermissions(editor, person, panel, adminBox);
  if (editPermissions) panel.appendChild(editPermissions);
  const save = document.createElement("button");
  save.type = "submit";
  save.textContent = "Save access";
  panel.append(save, note("user-edit-" + person.userId));
  panel.addEventListener("submit", async (event) => {
    event.preventDefault();
    const statusId = "user-edit-" + person.userId;
    if (photoField && photoField.isBusy()) {
      setNote(statusId, "Wait for the photo to finish.", true);
      return;
    }
    setNote(statusId, "Saving…");
    save.disabled = true;
    try {
      const payload = {
        userId: person.userId,
        name: nameInput.value.trim(),
        storeRoles: submittedStoreRoles(panel, adminBox),
      };
      if (adminBox) payload.admin = adminBox.checked;
      Object.assign(payload, permissionPayload(editPermissions));
      Object.assign(payload, profilePhotoPayload(editor, photoField && photoField.read()));
      await call("updateUser", payload);
      await reload();
    } catch (err) {
      setNote(statusId, err.message, true);
      save.disabled = false;
    }
  });
  card.appendChild(panel);
  edit.addEventListener("click", () => { panel.hidden = !panel.hidden; });

  reset.addEventListener("click", async () => {
    if (!window.confirm("Set a new temporary password for " + (person.name || "this person") + "?")) return;
    const statusId = "user-note-" + person.userId;
    try {
      const result = await call("resetUserPassword", { userId: person.userId });
      setNote(statusId, "Temporary password (shown once): " + result.temporaryPassword + ". Tell them in person. It is not saved in the sheet.");
    } catch (err) {
      setNote(statusId, err.message, true);
    }
  });
  resend.addEventListener("click", async () => {
    if (viewingAs || resend.disabled) return;
    if (!window.confirm(resendInviteConfirm(person.name))) return;
    const statusId = "user-note-" + person.userId;
    resend.disabled = true;
    try {
      const result = await call("resendUserInvite", { userId: person.userId });
      const flash = resendInviteNote(result, person.email);
      setNote(statusId, flash.text, false, flash.warning);
    } catch (err) {
      setNote(statusId, err.message, true);
    } finally {
      if (!viewingAs) resend.disabled = false;
    }
  });
  toggle.addEventListener("click", async () => {
    const statusId = "user-note-" + person.userId;
    try {
      await call("setUserActive", { userId: person.userId, active: !person.active });
      await reload();
    } catch (err) {
      setNote(statusId, err.message, true);
    }
  });
  box.appendChild(card);
}

function openDeleteDialog(person, reload, request) {
  const call = request || api;
  const copy = deleteConfirmCopy(person.name);
  const modal = document.createElement("div");
  modal.className = "modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-labelledby", "deleteUserTitle");
  const card = document.createElement("div");
  card.className = "modal-card";
  const title = document.createElement("h2");
  title.id = "deleteUserTitle";
  title.tabIndex = -1;
  title.textContent = copy.title;
  const remove = document.createElement("p");
  remove.id = "deleteUserRemove";
  remove.textContent = copy.remove;
  const keep = document.createElement("p");
  keep.id = "deleteUserKeep";
  keep.textContent = copy.keep;
  const actions = document.createElement("div");
  actions.className = "nav-row";
  const confirm = document.createElement("button");
  confirm.type = "button";
  confirm.className = "danger";
  confirm.textContent = copy.confirm;
  const deactivate = document.createElement("button");
  deactivate.type = "button";
  deactivate.className = "secondary";
  deactivate.textContent = copy.deactivate;
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "secondary";
  cancel.textContent = copy.cancel;
  const status = document.createElement("p");
  status.className = "muted";
  status.setAttribute("role", "status");
  modal.setAttribute("aria-describedby", "deleteUserRemove deleteUserKeep");
  actions.append(confirm, deactivate, cancel);
  card.append(title, remove, keep, actions, status);
  modal.appendChild(card);

  const opener = document.activeElement;
  function setBusy(on) {
    confirm.disabled = on;
    deactivate.disabled = on;
    cancel.disabled = on;
  }
  function close(restore) {
    document.removeEventListener("keydown", onKey);
    modal.remove();
    if (restore && opener && typeof opener.focus === "function") opener.focus();
  }
  function onKey(event) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    close(true);
  }
  async function run(task) {
    setBusy(true);
    status.className = "muted";
    status.textContent = "Saving…";
    try {
      await task();
      close(false);
      await reload();
    } catch (err) {
      status.textContent = err.message || "That did not work.";
      status.className = "error";
      setBusy(false);
    }
  }
  document.addEventListener("keydown", onKey);
  modal.addEventListener("click", (event) => {
    if (event.target === modal) close(true);
  });
  cancel.addEventListener("click", () => close(true));
  deactivate.addEventListener("click", () => {
    run(() => call("setUserActive", { userId: person.userId, active: false }));
  });
  confirm.addEventListener("click", () => {
    run(() => call("deleteUser", { userId: person.userId }));
  });
  document.body.appendChild(modal);
  title.focus();
}

// The Users screen paints the cached people list first, then repaints when the
// fresh list arrives. If the admin is already filling in "Add someone", that
// repaint must not rebuild the form: replacing it drops keyboard focus (so Tab
// stops moving between fields) and wipes whatever was typed.
function addSomeoneFormInUse(form) {
  if (!form) return false;
  const doc = form.ownerDocument;
  const active = doc ? doc.activeElement : null;
  if (active && active !== form && typeof form.contains === "function" && form.contains(active)) return true;
  const filled = (selector) => {
    const input = form.querySelector(selector);
    return !!(input && String(input.value || "").trim());
  };
  if (filled("#newUserName") || filled("#newUserEmail") || filled("#newUserPassword")) return true;
  const choose = form.querySelector('input[name="newUserPasswordMode"][value="choose"]');
  if (choose && choose.checked) return true;
  const bot = form.querySelector("#newUserBot");
  if (bot && bot.checked) return true;
  const admin = form.querySelector("#newUserAdmin");
  if (admin && admin.checked) return true;
  const must = form.querySelector("#newUserMustChange");
  if (must && must.checked === false) return true;
  const stores = form.querySelectorAll("select[data-store]");
  for (let i = 0; i < stores.length; i += 1) if (stores[i].value) return true;
  const details = form.querySelector(".custom-permissions");
  if (details && details.open) return true;
  const photo = form.querySelector(".user-photo-field img");
  if (photo && !photo.hidden) return true;
  return false;
}

export async function renderUsers(box, user, options) {
  if (!box) return;
  if (!canManagePeople(user)) {
    box.innerHTML = "<p class=\"muted\">Only an admin, or " + (roleLabel("gm") || "Senior Management") + " for their stores, can change people.</p>";
    return;
  }
  const reload = () => renderUsers(box, user, options);
  // Repeat visits show the last people list right away and refresh quietly.
  const cached = readScreenCache(user, "users");
  let painted = false;
  if (cached) {
    try { renderPeople(box, cached, reload, options); painted = true; } catch (err) { painted = false; }
  }
  if (!painted) box.innerHTML = skeletonHtml("Loading people…", 4);
  try {
    const fresh = await api("listUsers");
    writeScreenCache(user, "users", fresh);
    renderPeople(box, fresh, reload, options);
  } catch (err) {
    if (!painted) box.textContent = err.message || "People could not be loaded.";
  }
}
