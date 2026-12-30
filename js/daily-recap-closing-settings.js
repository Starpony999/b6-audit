// Admin-only Settings card: when each Ziggi's store closes. After that time,
// that day's Daily Recap opens for the store's GMs and AMs.
import { isAdmin, STORE_CHOICES } from "./roles.js";
import { friendlyClock } from "./log-rules.js";

export function isClosingTime(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function storeName(code) {
  const found = STORE_CHOICES.find((store) => store.code === code);
  return found ? found.label : code;
}

export function renderRecapClosingSettingsCard(user, ctx) {
  if (!user || !isAdmin(user) || !ctx || ctx.viewingAs || typeof ctx.api !== "function") return null;
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  const card = make("section", "card");
  card.id = "settings-recap-closing";
  const title = make("h2", "", "Daily Recap closing times");
  const note = make("p", "muted", "Central Time. Once a store closes, its managers see any unfinished Daily Recap the next time they open the app.");
  const list = make("div", "settings-closing-list");
  const save = make("button", "", "Save closing times");
  save.type = "button";
  save.id = "recapClosingSave";
  save.disabled = true;
  const status = make("p", "muted", "Loading closing times…");
  status.id = "recapClosingStatus";
  status.setAttribute("role", "status");
  save.hidden = true;
  card.append(title, note, list, save, status);
  let fields = [];

  const setStatus = (text, error) => {
    status.textContent = text;
    status.className = error ? "error" : "muted";
  };

  const paint = (settings) => {
    while (list.firstChild) list.removeChild(list.firstChild);
    fields = [];
    ((settings && settings.stores) || []).forEach((item) => {
      const row = make("div", "settings-closing-row");
      const id = "recapClosing-" + item.store;
      const label = make("label", "", storeName(item.store));
      label.htmlFor = id;
      label.setAttribute("for", id);
      const input = make("input");
      input.type = "time";
      input.id = id;
      input.value = item.closingTime;
      input.setAttribute("step", "60");
      row.append(label, input);
      list.appendChild(row);
      fields.push({ store: item.store, input });
    });
    save.hidden = fields.length === 0;
    save.disabled = fields.length === 0;
  };

  const load = async () => {
    setStatus("Loading closing times…", false);
    try {
      paint(await ctx.api("getDailyRecapClosingTimes", {}));
      setStatus("", false);
    } catch (err) {
      setStatus((err && err.message) || "Could not load closing times.", true);
      if (!list.querySelector(".settings-closing-retry")) {
        const retry = make("button", "secondary settings-closing-retry", "Try again");
        retry.type = "button";
        retry.addEventListener("click", () => { retry.remove(); load(); });
        list.appendChild(retry);
      }
    }
  };

  save.addEventListener("click", async () => {
    if (save.disabled) return;
    const closingTimes = {};
    for (const field of fields) {
      const value = String(field.input.value || "");
      if (!isClosingTime(value)) {
        setStatus("Enter a valid closing time for " + storeName(field.store) + ".", true);
        return;
      }
      closingTimes[field.store] = value;
    }
    save.disabled = true;
    fields.forEach((field) => { field.input.disabled = true; });
    try {
      const saved = await ctx.api("saveDailyRecapClosingTimes", { closingTimes });
      paint(saved);
      setStatus("Saved. " + saved.stores.map((item) => storeName(item.store) + " closes at " + friendlyClock(item.closingTime)).join(". ") + ".", false);
    } catch (err) {
      setStatus((err && err.message) || "Could not save closing times.", true);
    } finally {
      fields.forEach((field) => { field.input.disabled = false; });
      save.disabled = fields.length === 0;
    }
  });

  load();
  return card;
}
