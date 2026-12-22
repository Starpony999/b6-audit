import { paintProfileAdmin } from "./admin-nav.js";
import { companyChoices, initialsFor, isAvatarDataUrl, readCompany } from "./profile.js";
import { storeRoleSummary } from "./roles.js";

function byId(id) {
  return document.getElementById(id);
}

export function closeAccountMenu() {
  const drop = byId("profileDrop");
  const button = byId("profileBtn");
  if (drop) drop.hidden = true;
  if (button) button.setAttribute("aria-expanded", "false");
}

export function paintAccountMenu(user, stores, storage, extras) {
  const menu = byId("profileMenu");
  const login = byId("logoutBtn");
  const who = byId("whoami");
  if (login) {
    login.hidden = !!user;
    login.textContent = user ? "Log out" : "Login";
  }
  if (!menu) return;
  if (!user) {
    menu.hidden = true;
    closeAccountMenu();
    paintProfileAdmin(null);
    if (who) who.textContent = "";
    return;
  }
  menu.hidden = false;
  if (who) {
    const access = storeRoleSummary(user);
    who.textContent = user.name + (access ? " · " + access : "");
  }
  const button = byId("profileBtn");
  const initials = byId("profileInitials");
  const img = byId("profileAvatarImg");
  const letters = initialsFor(user);
  if (initials) initials.textContent = letters;
  const photo = isAvatarDataUrl(user.avatarDataUrl) ? user.avatarDataUrl : "";
  if (img) {
    if (photo) {
      img.src = photo;
      img.hidden = false;
      if (initials) initials.hidden = true;
    } else {
      img.removeAttribute("src");
      img.hidden = true;
      if (initials) initials.hidden = false;
    }
  }
  const label = user.name || user.email || "your account";
  if (button) button.setAttribute("aria-label", "Account menu for " + label);
  const name = byId("profileName");
  const email = byId("profileEmail");
  if (name) name.textContent = user.name || "Your account";
  if (email) email.textContent = user.email || "";
  const viewAs = byId("viewAsMenu");
  if (viewAs) viewAs.hidden = !(extras && extras.canViewAs);
  paintProfileAdmin(user);
  const companies = byId("profileCompanies");
  const choices = byId("profileCompanyChoices");
  const options = companyChoices(stores);
  if (companies && choices) {
    companies.hidden = options.length < 2;
    const selected = readCompany(storage, user.email, stores);
    choices.innerHTML = "";
    options.forEach((company) => {
      const row = document.createElement("label");
      row.className = "choice";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "companyScope";
      input.value = company.id;
      input.checked = company.id === selected;
      row.append(input, document.createTextNode(" " + company.label));
      choices.appendChild(row);
    });
  }
}

export function bindAccountMenu(handlers) {
  const button = byId("profileBtn");
  const drop = byId("profileDrop");
  const companies = byId("profileCompanies");
  const logout = byId("profileLogoutBtn");
  const photo = byId("changePhotoBtn");
  if (button && drop) {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      const willOpen = drop.hidden;
      if (handlers.onToggle) handlers.onToggle(willOpen);
      drop.hidden = !willOpen;
      button.setAttribute("aria-expanded", willOpen ? "true" : "false");
    });
  }
  if (companies) {
    companies.addEventListener("change", (event) => {
      const input = event.target;
      if (!input || input.name !== "companyScope" || !handlers.onCompany) return;
      handlers.onCompany(input.value);
    });
  }
  if (logout) {
    logout.addEventListener("click", () => {
      closeAccountMenu();
      if (handlers.onLogout) handlers.onLogout();
    });
  }
  if (photo) {
    photo.addEventListener("click", () => {
      closeAccountMenu();
      if (handlers.onPhoto) handlers.onPhoto();
    });
  }
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (handlers.onEscape && handlers.onEscape()) return;
    if (drop && !drop.hidden) {
      closeAccountMenu();
      if (button) button.focus();
    }
  });
}
