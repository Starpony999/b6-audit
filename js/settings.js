import { HOME_LAYOUTS, readHomeLayout, writeHomeLayout } from "./home-layout.js";
import {
  companyChoices,
  companyLabel,
  fileToAvatarDataUrl,
  initialsFor,
  isAvatarDataUrl,
  readCompany,
} from "./profile.js";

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

export function renderSettings(root, ctx) {
  if (!root) return;
  const previous = {
    current: (root.querySelector("#settingsCurrentPassword") || {}).value || "",
    next: (root.querySelector("#settingsNewPassword") || {}).value || "",
    confirm: (root.querySelector("#settingsNewPassword2") || {}).value || "",
  };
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

  root.appendChild(photoCard(user, ctx));
  const companies = companyChoices(stores);
  if (companies.length > 1) root.appendChild(companyCard(user, stores, companies, ctx));
  root.appendChild(layoutCard(user, ctx));
  root.appendChild(passwordCard(previous, ctx));
  const logout = document.createElement("button");
  logout.type = "button";
  logout.className = "secondary settings-logout";
  logout.textContent = "Log out";
  logout.addEventListener("click", () => { if (ctx.onLogout) ctx.onLogout(); });
  root.appendChild(logout);

  if (ctx.section === "password") {
    const card = root.querySelector("#settings-password");
    const field = root.querySelector("#settingsCurrentPassword");
    if (card && card.scrollIntoView) card.scrollIntoView({ block: "start" });
    if (field) field.focus();
  }
}

function photoCard(user, ctx) {
  const card = document.createElement("section");
  card.className = "card";
  card.id = "settings-photo";
  const title = document.createElement("h2");
  title.textContent = "Profile picture";
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "This picture shows in the circle at the top of the page. If you don't add one, your initials show instead.";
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

function layoutCard(user, ctx) {
  const card = document.createElement("section");
  card.className = "card";
  card.id = "settings-layout";
  const title = document.createElement("h2");
  title.textContent = "Page layout";
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "Choose how your home page is arranged. This stays on this phone and updates Home right away.";
  const current = readHomeLayout(ctx.storage, user, ctx.stores);
  const status = document.createElement("p");
  status.className = "muted";
  status.setAttribute("role", "status");
  card.append(title, note);
  HOME_LAYOUTS.forEach((item) => {
    const row = optionRow("settingsLayout", item.id, item.title, item.blurb, item.id === current);
    row.querySelector("input").addEventListener("change", () => {
      const saved = writeHomeLayout(ctx.storage, user.email, item.id);
      card.querySelectorAll(".settings-option").forEach((label) => {
        const input = label.querySelector("input");
        label.classList.toggle("is-current", !!(input && input.checked));
      });
      status.textContent = saved ? "Saved. Home is using " + item.title + "." : "That layout could not be saved.";
      if (!saved) status.className = "error";
      else status.className = "muted";
      if (ctx.onLayout) ctx.onLayout(item.id);
    });
    card.appendChild(row);
  });
  card.appendChild(status);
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
