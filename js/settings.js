import { renderStoreIpadSettingsCard } from "./store-ipad.js";
import {
  CUSTOM_LAYOUT_CAP_MESSAGE,
  DEFAULT_HOME_LAYOUT_ID,
  HOME_LAYOUTS,
  MAX_CUSTOM_LAYOUTS,
  findCustomLayout,
  parseHomeLayoutConfig,
  readHomeLayout,
  readHomeLayoutConfig,
  writeHomeLayoutConfig,
} from "./home-layout.js";
import { layoutPreviewSrc, layoutPreviewTheme } from "./layout-previews.js";
import {
  companyChoices,
  companyLabel,
  fileToAvatarDataUrl,
  initialsFor,
  isAvatarDataUrl,
  readCompany,
} from "./profile.js";
import { renderAdminSettingsCard } from "./admin-nav.js";
import { renderNewsSettingsCard } from "./news.js";
import { renderRequestAssignmentCard } from "./request-settings.js";
import { renderRecapClosingSettingsCard } from "./daily-recap-closing-settings.js";
import { renderHandbookSettingsCard } from "./handbook.js";
import { VIEW_AS_BLOCKED_MESSAGE, renderViewAsCard } from "./view-as.js";
import { captureFieldState, restoreFieldState } from "./refresh-guard.js";

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function avatarPreview(user, pending) {
  const box = document.createElement("div");
  box.className = "avatar-preview";
  const initials = document.createElement("span");
  initials.textContent = initialsFor(user);
  const img = document.createElement("img");
  img.alt = "";
  const photo = pending || (isAvatarDataUrl(user && user.avatarDataUrl) ? user.avatarDataUrl : "");
  if (photo) {
    img.src = photo;
    initials.hidden = true;
  } else {
    img.hidden = true;
  }
  box.append(img, initials);
  return box;
}

function optionRow(name, value, title, blurb, checked) {
  const label = document.createElement("label");
  label.className = "settings-option" + (checked ? " is-current" : "");
  const input = document.createElement("input");
  input.type = "radio";
  input.name = name;
  input.value = value;
  input.checked = !!checked;
  const copy = document.createElement("span");
  const strong = document.createElement("strong");
  strong.textContent = title;
  copy.appendChild(strong);
  if (blurb) {
    const note = document.createElement("span");
    note.className = "muted";
    note.textContent = blurb;
    copy.appendChild(note);
  }
  label.append(input, copy);
  return label;
}

// A first paint can show "Loading people…" with an empty list. When the
// fetch then returns that same empty list, the page still has to redraw so
// the empty-state text replaces the loading message.
export function settingsPeopleRefreshNeeded(before, after) {
  const prev = before || {};
  const next = after || {};
  if (String(prev.peopleJson || "") !== String(next.peopleJson || "")) return true;
  if (String(prev.layoutJson || "") !== String(next.layoutJson || "")) return true;
  if (next.peopleError) return true;
  if (!!prev.peopleLoaded !== !!next.peopleLoaded) return true;
  return false;
}

export function renderSettings(root, ctx) {
  if (!root) return;
  const previous = {
    current: (root.querySelector("#settingsCurrentPassword") || {}).value || "",
    next: (root.querySelector("#settingsNewPassword") || {}).value || "",
    confirm: (root.querySelector("#settingsNewPassword2") || {}).value || "",
  };
  const draft = captureFieldState(root);
  clear(root);
  const user = ctx.user;
  const stores = ctx.stores || [];
  if (!user) {
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent = "Sign in to change your settings.";
    root.appendChild(note);
    return;
  }

  if (ctx.canViewAs) {
    const doc = root.ownerDocument || (typeof document !== "undefined" ? document : null);
    if (doc) root.appendChild(renderViewAsCard(doc, ctx));
  }
  const adminCard = renderAdminSettingsCard(user);
  if (adminCard) root.appendChild(adminCard);
  const newsCard = renderNewsSettingsCard(user, ctx);
  if (newsCard) root.appendChild(newsCard);
  const requestCard = renderRequestAssignmentCard(user, ctx);
  if (requestCard) root.appendChild(requestCard);
  const closingCard = renderRecapClosingSettingsCard(user, ctx);
  if (closingCard) root.appendChild(closingCard);
  const handbookCard = renderHandbookSettingsCard(user, ctx);
  const storeIpadCard = ctx.storeIpad ? renderStoreIpadSettingsCard(user, Object.assign({}, ctx, ctx.storeIpad)) : null;
  if (handbookCard) root.appendChild(handbookCard);
  if (storeIpadCard) root.appendChild(storeIpadCard);
  root.appendChild(photoCard(user, ctx));
  root.appendChild(mobileCard(user, ctx));
  const companies = companyChoices(stores);
  if (companies.length > 1) root.appendChild(companyCard(user, stores, companies, ctx));
  root.appendChild(layoutCard(user, ctx));
  root.appendChild(passwordCard(previous, ctx));
  root.appendChild(feedbackCard());
  const logout = document.createElement("button");
  logout.type = "button";
  logout.className = "secondary settings-logout";
  logout.textContent = "Log out";
  logout.addEventListener("click", () => { if (ctx.onLogout) ctx.onLogout(); });
  root.appendChild(logout);

  restoreFieldState(root, draft);
  const search = root.querySelector("#viewAsSearch");
  if (search && search.value) search.dispatchEvent(new Event("input", { bubbles: true }));

  if (draft.focusId || draft.focusName) return;
  if (ctx.section === "password") {
    const card = root.querySelector("#settings-password");
    const field = root.querySelector("#settingsCurrentPassword");
    if (card && card.scrollIntoView) card.scrollIntoView({ block: "start" });
    if (field) field.focus();
  } else if (ctx.section === "mobile") {
    const card = root.querySelector("#settings-mobile");
    const field = root.querySelector("#settingsMobile");
    if (card && card.scrollIntoView) card.scrollIntoView({ block: "start" });
    if (field) field.focus();
  } else if (ctx.section === "view-as") {
    const card = root.querySelector("#settings-view-as");
    const field = root.querySelector("#viewAsSearch");
    if (card && card.scrollIntoView) card.scrollIntoView({ block: "start" });
    if (field) field.focus();
  }
}

function feedbackCard() {
  const card = document.createElement("section");
  card.className = "card";
  card.id = "settings-feedback";
  const title = document.createElement("h2");
  title.textContent = "Feedback";
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "Send a suggestion, a visual note, a bug, or anything else. Your username and email are saved with it.";
  const actions = document.createElement("p");
  actions.className = "nav-row";
  const link = document.createElement("a");
  link.className = "button";
  link.setAttribute("href", "#/feedback");
  link.setAttribute("data-nav", "feedback");
  link.textContent = "Send feedback";
  actions.appendChild(link);
  card.append(title, note, actions);
  return card;
}

function photoCard(user, ctx) {
  const card = document.createElement("section");
  card.className = "card";
  card.id = "settings-photo";
  const title = document.createElement("h2");
  title.textContent = "Profile picture";
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "This picture shows in the circle at the top of the page and on the Users page.";
  const actions = document.createElement("p");
  actions.className = "nav-row";
  const choose = document.createElement("button");
  choose.type = "button";
  choose.textContent = "Choose a photo";
  choose.addEventListener("click", () => { if (ctx.onPhoto) ctx.onPhoto(); });
  actions.appendChild(choose);
  if (isAvatarDataUrl(user.avatarDataUrl)) {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "secondary";
    remove.textContent = "Remove photo";
    remove.addEventListener("click", () => { if (ctx.onRemovePhoto) ctx.onRemovePhoto(); });
    actions.appendChild(remove);
  }
  card.append(title, note, avatarPreview(user), actions);
  return card;
}


// Profile mobile number. Bills text notifications use this number.
function mobileCard(user, ctx) {
  const doc = document;
  const card = doc.createElement("section");
  card.className = "card";
  card.id = "settings-mobile";
  const title = doc.createElement("h2");
  title.textContent = "Mobile number";
  const note = doc.createElement("p");
  note.className = "muted";
  note.textContent = "Bills text (SMS) notifications are sent to this number.";
  const label = doc.createElement("label");
  label.className = "field";
  label.htmlFor = "settingsMobile";
  label.textContent = "Mobile number";
  const input = doc.createElement("input");
  input.type = "tel";
  input.id = "settingsMobile";
  input.name = "settingsMobile";
  input.autocomplete = "tel";
  input.placeholder = "(555) 010-0100";
  input.value = String(user.mobile || "");
  const save = doc.createElement("button");
  save.type = "button";
  save.id = "settingsMobileSave";
  save.textContent = "Save mobile number";
  const status = doc.createElement("p");
  status.className = "muted";
  status.id = "settingsMobileStatus";
  status.setAttribute("role", "status");
  save.addEventListener("click", async () => {
    save.disabled = true;
    status.textContent = "Saving…";
    try {
      const result = await ctx.api("setOwnMobile", { mobile: input.value.trim() });
      if (result && result.user && ctx.onUser) ctx.onUser(result.user);
      status.textContent = input.value.trim() ? "Mobile number saved." : "Mobile number removed.";
    } catch (err) {
      status.textContent = (err && err.message) || "Could not save the mobile number.";
    }
    save.disabled = false;
  });
  const row = doc.createElement("p");
  row.className = "nav-row";
  row.appendChild(save);
  card.append(title, note, label, input, row, status);
  return card;
}

function companyCard(user, stores, companies, ctx) {
  const card = document.createElement("section");
  card.className = "card";
  card.id = "settings-company";
  const title = document.createElement("h2");
  title.textContent = "Switch company";
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "Choose which company you want to see. This stays on this phone until you change it.";
  const selected = readCompany(ctx.storage, user.email, stores);
  card.append(title, note);
  companies.forEach((company) => {
    const row = optionRow("settingsCompany", company.id, company.label, "", company.id === selected);
    row.querySelector("input").addEventListener("change", () => {
      if (ctx.onCompany) ctx.onCompany(company.id);
    });
    card.appendChild(row);
  });
  const showing = document.createElement("p");
  showing.className = "muted";
  showing.textContent = "Showing " + companyLabel(selected) + ".";
  card.appendChild(showing);
  return card;
}

function previewThemeFor(ctx) {
  if (ctx && ctx.theme) return layoutPreviewTheme(ctx.theme);
  let fromDoc = "";
  if (typeof document !== "undefined" && document.documentElement && document.documentElement.getAttribute) {
    fromDoc = document.documentElement.getAttribute("data-theme") || "";
  }
  return layoutPreviewTheme(fromDoc);
}

function bindLayoutLightbox() {
  if (typeof document === "undefined" || document.getElementById("layoutLightbox")) return;
  const modal = document.createElement("div");
  modal.id = "layoutLightbox";
  modal.className = "modal layout-lightbox";
  modal.hidden = true;
  const card = document.createElement("div");
  card.className = "modal-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "layoutLightboxTitle");
  const title = document.createElement("h2");
  title.id = "layoutLightboxTitle";
  const img = document.createElement("img");
  img.id = "layoutLightboxImage";
  img.alt = "";
  const note = document.createElement("p");
  note.id = "layoutLightboxNote";
  note.className = "muted";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "secondary";
  close.id = "layoutLightboxClose";
  close.textContent = "Close";
  card.append(title, img, note, close);
  modal.appendChild(card);
  const host = document.body || document.documentElement;
  if (host) host.appendChild(modal);

  let returnFocus = null;
  function closeLightbox() {
    modal.hidden = true;
    if (returnFocus && returnFocus.focus) returnFocus.focus();
    returnFocus = null;
  }
  close.addEventListener("click", closeLightbox);
  modal.addEventListener("click", (event) => {
    if (event.target === modal) closeLightbox();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modal.hidden) closeLightbox();
  });
  modal.openPreview = function (item, src, opener) {
    title.textContent = item.title;
    note.textContent = item.blurb || "";
    img.src = src;
    img.alt = item.title + " preview";
    returnFocus = opener || null;
    modal.hidden = false;
    close.focus();
  };
}

function openLayoutLightbox(item, src, opener) {
  bindLayoutLightbox();
  const modal = document.getElementById("layoutLightbox");
  if (modal && modal.openPreview) modal.openPreview(item, src, opener);
}

function layoutChoice(item, theme, checked, onPick) {
  const choice = document.createElement("article");
  choice.className = "layout-choice" + (checked ? " is-current" : "");
  const label = document.createElement("label");
  const input = document.createElement("input");
  input.type = "radio";
  input.name = "settingsLayout";
  input.value = item.id;
  input.checked = !!checked;
  const frame = document.createElement("span");
  frame.className = "layout-frame";
  const img = document.createElement("img");
  const src = layoutPreviewSrc(theme, item.id);
  img.src = src;
  img.alt = "";
  frame.appendChild(img);
  const heading = document.createElement("span");
  heading.className = "layout-title";
  const strong = document.createElement("strong");
  strong.textContent = item.title;
  const mark = document.createElement("span");
  mark.className = "layout-mark";
  mark.textContent = "Current";
  heading.append(strong, mark);
  const blurb = document.createElement("span");
  blurb.className = "muted";
  blurb.textContent = item.blurb;
  label.append(input, frame, heading, blurb);
  const zoom = document.createElement("button");
  zoom.type = "button";
  zoom.className = "layout-zoom";
  zoom.textContent = "View larger";
  zoom.setAttribute("aria-label", "View larger: " + item.title);
  zoom.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openLayoutLightbox(item, src, zoom);
  });
  input.addEventListener("change", () => {
    if (!input.checked) return;
    onPick(item);
  });
  choice.append(label, zoom);
  return choice;
}

function markLayoutChoice(list, layoutId) {
  list.querySelectorAll(".layout-choice").forEach((choice) => {
    const input = choice.querySelector("input");
    const on = !!(input && input.value === layoutId);
    if (input) input.checked = on;
    choice.classList.toggle("is-current", on);
  });
}

function setLayoutStatus(status, message, isError) {
  status.textContent = message || "";
  status.className = isError ? "error" : "muted";
}

async function saveSettingsLayout(user, ctx, layoutId, title, list, status) {
  const previous = readHomeLayout(ctx.storage, user, ctx.stores);
  if (ctx.viewingAs) {
    markLayoutChoice(list, previous);
    setLayoutStatus(status, VIEW_AS_BLOCKED_MESSAGE, true);
    return false;
  }
  const config = readHomeLayoutConfig(ctx.storage, user);
  if (layoutId !== DEFAULT_HOME_LAYOUT_ID && !findCustomLayout(config, layoutId)) {
    markLayoutChoice(list, previous);
    setLayoutStatus(status, "That layout could not be saved.", true);
    return false;
  }
  const next = { activeId: layoutId, layouts: config.layouts };
  setLayoutStatus(status, "Saving…", false);
  try {
    if (!ctx.api) throw new Error("That layout could not be saved.");
    const saved = await ctx.api("saveHomeLayoutConfig", { homeLayoutConfig: next });
    const parsed = parseHomeLayoutConfig((saved && saved.homeLayoutConfig) || next);
    user.homeLayoutConfig = parsed;
    writeHomeLayoutConfig(ctx.storage, user.email, parsed);
    if (ctx.onUser) ctx.onUser(user);
    markLayoutChoice(list, parsed.activeId);
    setLayoutStatus(status, "Saved. Home is using " + title + ".", false);
    if (ctx.onLayout) ctx.onLayout(parsed.activeId);
    return true;
  } catch (err) {
    markLayoutChoice(list, previous);
    if (ctx.onAuthError) ctx.onAuthError(err);
    const blocked = err && err.code === "view-as-readonly";
    setLayoutStatus(
      status,
      blocked ? VIEW_AS_BLOCKED_MESSAGE : ((err && err.message) || "That layout could not be saved."),
      true,
    );
    return false;
  }
}

function layoutCard(user, ctx) {
  const card = document.createElement("section");
  card.className = "card";
  card.id = "settings-layout";
  const title = document.createElement("h2");
  title.textContent = "Page layout";
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "Store Scorecard is the starting Home for everyone. You can also save up to 3 custom layouts. Open Home and tap Home layout to create, edit, rename, or delete them. Saved layouts follow your account on your phone, iPad, and computer.";
  const theme = previewThemeFor(ctx);
  const config = readHomeLayoutConfig(ctx.storage, user);
  const current = readHomeLayout(ctx.storage, user, ctx.stores);
  const list = document.createElement("div");
  list.className = "layout-choices";
  list.setAttribute("role", "radiogroup");
  list.setAttribute("aria-label", "Page layout");
  const status = document.createElement("p");
  status.className = "muted";
  status.setAttribute("role", "status");
  bindLayoutLightbox();
  const scorecard = HOME_LAYOUTS.find((item) => item.id === DEFAULT_HOME_LAYOUT_ID);
  list.appendChild(layoutChoice(scorecard, theme, current === DEFAULT_HOME_LAYOUT_ID, (picked) => {
    saveSettingsLayout(user, ctx, picked.id, picked.title, list, status);
  }));
  config.layouts.forEach((layout) => {
    const choice = document.createElement("article");
    choice.className = "layout-choice" + (current === layout.id ? " is-current" : "");
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "settingsLayout";
    input.value = layout.id;
    input.checked = current === layout.id;
    const heading = document.createElement("span");
    heading.className = "layout-title";
    const strong = document.createElement("strong");
    strong.textContent = layout.name;
    const mark = document.createElement("span");
    mark.className = "layout-mark";
    mark.textContent = "Current";
    heading.append(strong, mark);
    const blurb = document.createElement("span");
    blurb.className = "muted";
    blurb.textContent = "Your custom layout";
    label.append(input, heading, blurb);
    input.addEventListener("change", () => {
      if (!input.checked) return;
      saveSettingsLayout(user, ctx, layout.id, layout.name, list, status);
    });
    choice.append(label);
    list.appendChild(choice);
  });
  if (config.layouts.length >= MAX_CUSTOM_LAYOUTS) {
    const cap = document.createElement("p");
    cap.className = "muted";
    cap.textContent = CUSTOM_LAYOUT_CAP_MESSAGE;
    card.append(title, note, list, cap, status);
    return card;
  }
  card.append(title, note, list, status);
  return card;
}

function passwordCard(previous, ctx) {
  const card = document.createElement("form");
  card.className = "card";
  card.id = "settings-password";
  const title = document.createElement("h2");
  title.textContent = "Change password";
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "Use at least 10 characters. You'll use the new password the next time you sign in.";
  const currentLabel = document.createElement("label");
  currentLabel.htmlFor = "settingsCurrentPassword";
  currentLabel.textContent = "Current password";
  const current = document.createElement("input");
  current.id = "settingsCurrentPassword";
  current.type = "password";
  current.autocomplete = "current-password";
  current.required = true;
  current.value = previous.current || "";
  const nextLabel = document.createElement("label");
  nextLabel.htmlFor = "settingsNewPassword";
  nextLabel.textContent = "New password";
  const next = document.createElement("input");
  next.id = "settingsNewPassword";
  next.type = "password";
  next.autocomplete = "new-password";
  next.required = true;
  next.value = previous.next || "";
  const confirmLabel = document.createElement("label");
  confirmLabel.htmlFor = "settingsNewPassword2";
  confirmLabel.textContent = "Type the new password again";
  const confirm = document.createElement("input");
  confirm.id = "settingsNewPassword2";
  confirm.type = "password";
  confirm.autocomplete = "new-password";
  confirm.required = true;
  confirm.value = previous.confirm || "";
  const save = document.createElement("button");
  save.type = "submit";
  save.textContent = "Save password";
  const status = document.createElement("p");
  status.className = "muted";
  status.setAttribute("role", "status");
  card.append(title, note, currentLabel, current, nextLabel, next, confirmLabel, confirm, save, status);
  card.addEventListener("submit", async (event) => {
    event.preventDefault();
    status.className = "muted";
    status.textContent = "Saving…";
    save.disabled = true;
    try {
      const result = await ctx.api("changeOwnPassword", {
        currentPassword: current.value,
        newPassword: next.value,
        passwordConfirm: confirm.value,
      });
      current.value = "";
      next.value = "";
      confirm.value = "";
      status.textContent = "Password saved.";
      if (ctx.onUser) ctx.onUser(result.user);
    } catch (err) {
      status.className = "error";
      status.textContent = err.message || "Could not save that password.";
      if (ctx.onAuthError) ctx.onAuthError(err);
    } finally {
      save.disabled = false;
    }
  });
  return card;
}

let photoReturn = null;
let pendingPhoto = "";

export function bindPhotoModal(handlers) {
  const modal = document.getElementById("photoModal");
  const choose = document.getElementById("photoChoose");
  const file = document.getElementById("photoFile");
  const save = document.getElementById("photoSave");
  const remove = document.getElementById("photoRemove");
  const cancel = document.getElementById("photoCancel");
  if (!modal || !choose || !file || !save || !remove || !cancel) return { open() {}, close() {} };

  function paint() {
    const user = handlers.getUser ? handlers.getUser() : null;
    const preview = document.getElementById("photoModalPreview");
    if (preview) {
      preview.innerHTML = "";
      preview.appendChild(avatarPreview(user || {}, pendingPhoto));
    }
    const hasPhoto = !!(user && isAvatarDataUrl(user.avatarDataUrl));
    remove.hidden = !hasPhoto && !pendingPhoto;
    save.hidden = !pendingPhoto;
    remove.textContent = pendingPhoto ? "Undo" : "Remove photo";
  }

  function close() {
    modal.hidden = true;
    pendingPhoto = "";
    file.value = "";
    setStatus("");
    if (photoReturn && photoReturn.focus) photoReturn.focus();
    photoReturn = null;
  }

  function open() {
    pendingPhoto = "";
    file.value = "";
    setStatus("");
    paint();
    photoReturn = document.activeElement;
    modal.hidden = false;
    choose.focus();
  }

  function setStatus(message, isError) {
    const status = document.getElementById("photoModalStatus");
    if (!status) return;
    status.textContent = message || "";
    status.className = isError ? "error" : "muted";
  }

  choose.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const picked = file.files && file.files[0];
    file.value = "";
    if (!picked) return;
    setStatus("Preparing photo…");
    try {
      pendingPhoto = await fileToAvatarDataUrl(picked);
      setStatus("Ready to save.");
      paint();
    } catch (err) {
      pendingPhoto = "";
      setStatus(err.message || "Could not read that photo.", true);
      paint();
    }
  });
  save.addEventListener("click", async () => {
    if (!pendingPhoto) return;
    save.disabled = true;
    setStatus("Saving…");
    try {
      const user = await handlers.savePhoto(pendingPhoto);
      pendingPhoto = "";
      setStatus("Photo saved.");
      paint();
      if (handlers.onSaved) handlers.onSaved(user);
      close();
    } catch (err) {
      setStatus(err.message || "Could not save that photo.", true);
    } finally {
      save.disabled = false;
    }
  });
  remove.addEventListener("click", async () => {
    if (pendingPhoto) {
      pendingPhoto = "";
      setStatus("");
      paint();
      return;
    }
    remove.disabled = true;
    setStatus("Removing…");
    try {
      const user = await handlers.savePhoto("");
      setStatus("");
      if (handlers.onSaved) handlers.onSaved(user);
      close();
    } catch (err) {
      setStatus(err.message || "Could not remove that photo.", true);
    } finally {
      remove.disabled = false;
    }
  });
  cancel.addEventListener("click", close);
  modal.addEventListener("click", (event) => {
    if (event.target === modal) close();
  });
  return {
    open,
    close,
    isOpen() { return !modal.hidden; },
  };
}
