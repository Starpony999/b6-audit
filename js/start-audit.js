import {
  checklistHash,
  readRecentStart,
  rememberStart,
  resolveStart,
  storeLabel,
} from "./start-link.js";

async function templatesForUser(api, stores) {
  const lists = await Promise.all((stores || []).map((store) => (
    api("listTemplatesForStore", { store: store.code }).catch(() => null)
  )));
  const byId = new Map();
  lists.forEach((data) => {
    (data && data.templates || []).forEach((template) => {
      if (!byId.has(template.templateId)) byId.set(template.templateId, template);
    });
  });
  return Array.from(byId.values());
}

function message(root, title, text) {
  root.innerHTML = "";
  const heading = document.createElement("h1");
  heading.textContent = title;
  const note = document.createElement("p");
  note.textContent = text;
  const row = document.createElement("p");
  row.className = "nav-row";
  const home = document.createElement("a");
  home.className = "button";
  home.href = "#/home";
  home.dataset.nav = "home";
  home.textContent = "Home";
  const audits = document.createElement("a");
  audits.className = "button secondary";
  audits.href = "#/audits";
  audits.dataset.nav = "templates";
  audits.textContent = "Start Audit";
  row.append(home, audits);
  root.append(heading, note, row);
}

let busyHash = "";

export async function openChecklistLink(route, ctx) {
  const root = document.getElementById("startRoot");
  if (!root) return;
  const hash = checklistHash(route.templateId, route.store);
  const reused = readRecentStart(ctx.storage, hash, Date.now());
  if (reused) {
    ctx.openAudit(reused);
    return;
  }
  if (busyHash === hash) return;
  busyHash = hash;
  root.innerHTML = "<p class=\"muted\">Opening checklist…</p>";
  try {
    const stores = ctx.stores || [];
    let templates = [];
    if (route.store) {
      try {
        const data = await ctx.api("listTemplatesForStore", { store: route.store });
        templates = data.templates || [];
      } catch (err) {
        const denied = err && (err.code === "forbidden" || err.code === "bad-store");
        message(root, "Can't open that checklist", denied
          ? "That store is not on your account."
          : (err.message || "That checklist could not be opened."));
        return;
      }
    } else {
      templates = await templatesForUser(ctx.api, stores);
    }
    const plan = resolveStart(route, stores, templates);
    if (!plan.ok) {
      message(root, "Can't open that checklist", reasonText(plan.reason));
      return;
    }
    if (plan.action === "pick") {
      paintPick(root, plan, ctx, hash);
      return;
    }
    await begin(plan.template.templateId, plan.store, ctx, hash);
  } finally {
    if (busyHash === hash) busyHash = "";
  }
}

function reasonText(reason) {
  if (reason === "store-denied") return "That store is not on your account.";
  if (reason === "store-mismatch") return "This checklist is not used at that store.";
  if (reason === "no-store") return "Your account does not cover a store for this checklist.";
  return "That checklist was not found, or it is not one you can start.";
}

function paintPick(root, plan, ctx, hash) {
  root.innerHTML = "";
  const heading = document.createElement("h1");
  heading.textContent = plan.template.name || "Checklist";
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "Which store is this checklist for?";
  root.append(heading, note);
  plan.stores.forEach((store) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = store.code + " — " + storeLabel(store.code, ctx.stores);
    button.addEventListener("click", () => {
      button.disabled = true;
      begin(plan.template.templateId, store.code, ctx, hash);
    });
    root.appendChild(button);
  });
}

async function begin(templateId, store, ctx, hash) {
  const root = document.getElementById("startRoot");
  if (root) root.innerHTML = "<p class=\"muted\">Starting checklist…</p>";
  try {
    const payload = await ctx.api("beginAudit", { templateId, store });
    rememberStart(ctx.storage, hash, payload.auditId, Date.now());
    ctx.start(payload, { replace: true });
  } catch (err) {
    if (root) {
      message(root, "Can't open that checklist", err.message || "That checklist could not be started.");
    }
  }
}
