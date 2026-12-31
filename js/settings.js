import { renderStoreIpadSettingsCard, canManageStoreIpads } from "./store-ipad.js";
import {
  companyChoices,
  companyLabel,
  fileToAvatarDataUrl,
  initialsFor,
  isAvatarDataUrl,
  readCompany,
} from "./profile.js";
import { isAdmin } from "./roles.js";
import { renderAdminSettingsCard } from "./admin-nav.js";
import { renderNewsSettingsCard } from "./news.js";
import { canSeeRequestSettings, renderRequestAssignmentCard } from "./request-settings.js";
import { renderRecapClosingSettingsCard } from "./daily-recap-closing-settings.js";
import { renderHandbookSettingsCard } from "./handbook.js";
import { renderViewAsCard } from "./view-as.js";
import { captureFieldState, restoreFieldState } from "./refresh-guard.js";

export const SETTINGS_SUBPAGES = [
  { id: "view-as", title: "View as", blurb: "See the app as another level or person." },
  { id: "store-requests", title: "Store requests", blurb: "Choose who gets donation, fundraiser, and catering To-Dos." },
  { id: "daily-recap", title: "Daily Recap", blurb: "Set when each Ziggi's store closes." },
  { id: "store-ipads", title: "Store iPads", blurb: "Turn a store iPad on or manage the ones already set up." },
  { id: "handbook", title: "Employee Handbook", blurb: "Set the current handbook for each brand." },
];

const SETTINGS_SUBPAGE_IDS = SETTINGS_SUBPAGES.map((page) => page.id);

export function settingsSubpage(section) {
  const id = String(section || "");
  return SETTINGS_SUBPAGES.find((page) => page.id === id) || null;
}

export function canOpenSettingsSubpage(user, ctx, pageId) {
  if (!user) return false;
  const id = String(pageId || "");
  if (id === "view-as") return !!(ctx && ctx.canViewAs);
  if (id === "store-requests") return canSeeRequestSettings(user);
  if (id === "daily-recap") return isAdmin(user) && !(ctx && ctx.viewingAs);
  if (id === "store-ipads") {
    return !!(ctx && ctx.storeIpad) && !(ctx && ctx.viewingAs) && canManageStoreIpads(user);
  }
  if (id === "handbook") return isAdmin(user) && !(ctx && ctx.viewingAs);
  return false;
}

export function settingsSubpagesFor(user, ctx) {
  return SETTINGS_SUBPAGES.filter((page) => canOpenSettingsSubpage(user, ctx, page.id));
}

export function paintSettingsChrome(route, doc) {
  const documentRef = doc || (typeof document !== "undefined" ? document : null);
  if (!documentRef) return;
  const back = documentRef.getElementById("settingsBack");
  const title = documentRef.getElementById("settingsTitle");
  const page = settingsSubpage(route && route.section);
  if (back) {
    if (page) {
      back.setAttribute("href", "#/settings");
      back.setAttribute("data-nav", "settings");
      back.textContent = "← Settings";
    } else {
      back.setAttribute("href", "#/home");
      back.setAttribute("data-nav", "home");
      back.textContent = "← Home";
    }
  }
  if (title) title.textContent = page ? page.title : "Settings";
}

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

function noAccessCard() {
  const card = document.createElement("section");
  card.className = "card settings-no-access";
  card.id = "settings-no-access";
  const title = document.createElement("h2");
  title.textContent = "This page isn't available";
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "You don't have access to this Settings page.";
  card.append(title, note);
  return card;
}

function adminPageRow(page) {
  const link = document.createElement("a");
  link.className = "settings-admin-page";
  link.setAttribute("href", "#/settings/" + page.id);
  link.setAttribute("data-nav", "settings");
  link.setAttribute("data-settings-page", page.id);
  const copy = document.createElement("span");
  copy.className = "settings-admin-page-copy";
  const strong = document.createElement("strong");
  strong.textContent = page.title;
  const note = document.createElement("span");
  note.className = "muted";
  note.textContent = page.blurb;
  copy.append(strong, note);
  const chevron = document.createElement("span");
  chevron.className = "settings-admin-page-go";
  chevron.setAttribute("aria-hidden", "true");
  chevron.textContent = "›";
  link.append(copy, chevron);
  return link;
}

function adminArea(user, ctx) {
  const shortcuts = renderAdminSettingsCard(user);
  const pages = settingsSubpagesFor(user, ctx);
  const newsCard = renderNewsSettingsCard(user, ctx);
  if (!shortcuts && !pages.length && !newsCard) return [];
  const nodes = [];
  const card = document.createElement("section");
  card.className = "card";
  card.id = "settings-admin";
  const title = document.createElement("h2");
  title.textContent = "Admin";
  card.appendChild(title);
  if (shortcuts) {
    const note = shortcuts.querySelector("p.muted");
    const row = shortcuts.querySelector(".settings-admin-links");
    if (note) card.appendChild(note);
    if (row) card.appendChild(row);
  } else {
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent = "Tools for the permissions on this account.";
    card.appendChild(note);
  }
  if (pages.length) {
    const list = document.createElement("div");
    list.className = "settings-admin-pages";
    pages.forEach((page) => list.appendChild(adminPageRow(page)));
    card.appendChild(list);
  }
  if (newsCard) {
    const news = document.createElement("div");
    news.id = "settings-news";
    news.className = "settings-admin-news";
    while (newsCard.firstChild) {
      const child = newsCard.firstChild;
      if (child.tagName === "H2") {
        const sub = document.createElement("h3");
        sub.textContent = child.textContent;
        news.appendChild(sub);
        newsCard.removeChild(child);
      } else {
        news.appendChild(child);
      }
    }
    card.appendChild(news);
  }
  nodes.push(card);
  return nodes;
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

  const section = String(ctx.section || "");
  if (SETTINGS_SUBPAGE_IDS.indexOf(section) !== -1) {
    if (!canOpenSettingsSubpage(user, ctx, section)) {
      root.appendChild(noAccessCard());
      restoreFieldState(root, draft);
      return;
    }
    const pageCard = subpageCard(section, user, ctx);
    if (pageCard) root.appendChild(pageCard);
    else root.appendChild(noAccessCard());
    restoreFieldState(root, draft);
    const search = root.querySelector("#viewAsSearch");
    if (search && search.value) search.dispatchEvent(new Event("input", { bubbles: true }));
    if (draft.focusId || draft.focusName) return;
    if (section === "view-as") {
      const field = root.querySelector("#viewAsSearch");
      if (field) field.focus();
    }
    return;
  }

  adminArea(user, ctx).forEach((node) => root.appendChild(node));
  root.appendChild(photoCard(user, ctx));
  root.appendChild(mobileCard(user, ctx));
  root.appendChild(passwordCard(previous, ctx));
  const companies = companyChoices(stores);
  if (companies.length > 1) root.appendChild(companyCard(user, stores, companies, ctx));
  const logout = document.createElement("button");
  logout.type = "button";
  logout.className = "secondary settings-logout";
  logout.textContent = "Log out";
  logout.addEventListener("click", () => { if (ctx.onLogout) ctx.onLogout(); });
  root.appendChild(logout);

  restoreFieldState(root, draft);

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
  }
}

function subpageCard(section, user, ctx) {
  if (section === "view-as") {
    const doc = (typeof document !== "undefined" ? document : null);
    return doc ? renderViewAsCard(doc, ctx) : null;
  }
  if (section === "store-requests") return renderRequestAssignmentCard(user, ctx);
  if (section === "daily-recap") return renderRecapClosingSettingsCard(user, ctx);
  if (section === "handbook") return renderHandbookSettingsCard(user, ctx);
  if (section === "store-ipads") {
    return ctx.storeIpad ? renderStoreIpadSettingsCard(user, Object.assign({}, ctx, ctx.storeIpad)) : null;
  }
  return null;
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
