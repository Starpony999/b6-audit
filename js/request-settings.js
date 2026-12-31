import { isAdmin } from "./roles.js";

const STORE_LABELS = {
  WPR: "Pizza Ranch Wentzville",
  CPR: "Pizza Ranch Cottleville",
};

export function canSeeRequestSettings(user) {
  if (!user) return false;
  if (isAdmin(user)) return true;
  const roles = user.storeRoles && typeof user.storeRoles === "object" ? user.storeRoles : {};
  return roles.WPR === "gm" || roles.CPR === "gm";
}

export function renderRequestAssignmentCard(user, ctx) {
  if (!canSeeRequestSettings(user)) return null;
  const card = document.createElement("section");
  card.className = "card";
  card.id = "settings-store-requests";
  const title = document.createElement("h2");
  title.textContent = "Store requests";
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "Choose who gets donation, fundraiser, and catering To-Dos. The store GM is always included. New requests are due 48 hours after the email arrives.";
  const body = document.createElement("div");
  body.id = "requestAssignmentBody";
  const save = document.createElement("button");
  save.type = "button";
  save.textContent = "Save store requests";
  const status = document.createElement("p");
  status.className = "muted";
  status.id = "requestAssignmentStatus";
  const readOnly = !!(ctx && ctx.viewingAs);
  if (readOnly) {
    save.disabled = true;
    status.textContent = "You're looking at the app as someone else, so this can't be saved.";
  }
  card.append(title, note, body, save, status);

  const api = ctx && ctx.api;
  if (!api) return card;
  api("getRequestAssignmentSettings").then((settings) => {
    paintRequestStores(body, settings, readOnly);
  }).catch((err) => {
    status.textContent = err.message || "Could not load store request settings.";
  });

  save.addEventListener("click", async () => {
    if (readOnly) return;
    save.disabled = true;
    try {
      const saved = await api("setRequestAssignmentSettings", { stores: readRequestStores(body) });
      paintRequestStores(body, saved, false);
      status.textContent = "Saved.";
    } catch (err) {
      status.textContent = err.message || "Could not save store request settings.";
    }
    save.disabled = false;
  });
  return card;
}

function paintRequestStores(root, settings, readOnly) {
  root.textContent = "";
  (settings.stores || []).forEach((store) => {
    const block = document.createElement("div");
    block.className = "request-store";
    block.dataset.store = store.code;
    const heading = document.createElement("h3");
    heading.textContent = STORE_LABELS[store.code] || store.code;
    block.appendChild(heading);
    const gm = document.createElement("p");
    gm.className = "muted request-gm";
    const gmNames = (store.gms || []).map((person) => person.name || person.email).filter(Boolean);
    gm.textContent = gmNames.length
      ? "GM, always included: " + gmNames.join(", ")
      : "No GM is set for this store.";
    block.appendChild(gm);
    (store.types || []).forEach((type) => {
      const group = document.createElement("div");
      group.className = "request-type";
      group.dataset.kind = type.kind;
      const label = document.createElement("h4");
      label.textContent = type.label;
      group.appendChild(label);
      (store.candidates || []).forEach((person) => {
        const row = document.createElement("label");
        row.className = "settings-option";
        const box = document.createElement("input");
        box.type = "checkbox";
        box.value = person.email;
        box.checked = (type.assignees || []).indexOf(person.email) !== -1 || person.gm === true;
        box.disabled = readOnly || person.gm === true;
        const copy = document.createElement("span");
        const name = document.createElement("strong");
        name.textContent = person.name || person.email;
        const detail = document.createElement("span");
        detail.className = "muted";
        detail.textContent = person.gm ? "GM, always included" : (person.roleLabel || "Manager");
        copy.append(name, detail);
        row.append(box, copy);
        group.appendChild(row);
      });
      block.appendChild(group);
    });
    root.appendChild(block);
  });
}

function readRequestStores(root) {
  const stores = {};
  root.querySelectorAll(".request-store").forEach((block) => {
    const code = block.dataset.store;
    stores[code] = {};
    block.querySelectorAll(".request-type").forEach((group) => {
      const emails = [];
      group.querySelectorAll("input[type=checkbox]").forEach((box) => {
        if (box.checked && !box.disabled) emails.push(box.value);
      });
      stores[code][group.dataset.kind] = emails;
    });
  });
  return stores;
}
