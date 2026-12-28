// Team Member Tuesday, rebuilt inside the app so it looks like the rest of
// Pizza Ranch. The questions, choices, and required marks match the Google
// Form "Team Member Tuesday - Team Version". Answers are saved by the app
// backend to the same response sheet that form writes to.

import { accessForLinks } from "./links.js";
import { isAdmin } from "./roles.js";

export const TUESDAY_TITLE = "Team Member Tuesday - Team Version";
export const TUESDAY_DESCRIPTION =
  "Don't be afraid to give some description! This is what will be going on social media, and some answers will be copy-pasted word-for-word.";
export const TUESDAY_STORES = ["Wentzville", "Cottleville", "Both"];
export const TUESDAY_DONE_MESSAGE = "Your response has been recorded";
export const TUESDAY_NO_ACCESS_MESSAGE = "Team Member Tuesday is for Pizza Ranch team members.";

export const TUESDAY_QUESTIONS = [
  { key: "email", label: "Email", type: "email", required: true },
  { key: "fullName", label: "What is your full name?", type: "short", required: true },
  { key: "store", label: "What Pizza Ranch do you work at?", type: "choice", required: true, options: TUESDAY_STORES },
  {
    key: "startDate",
    label: "When did you start working for PR? If you don't know the exact date, just put the first of the month.",
    type: "date",
    required: true,
  },
  { key: "likes", label: "Why do you like working at PR?", type: "paragraph", required: true },
  {
    key: "future",
    label: "What do you want do in the future (Like careers goals or fun things like jumping out of a plane)",
    type: "paragraph",
    required: true,
  },
  { key: "favoritePizza", label: "What is your favorite pizza?", type: "short", required: true },
];

const RANCH = ["WPR", "CPR"];

function storeRoles(user) {
  return user && user.storeRoles && typeof user.storeRoles === "object" ? user.storeRoles : null;
}

// Same people as the backend: Admins, and anyone assigned to a Pizza Ranch
// store (WPR or CPR). Ziggi's-only people, including Ziggi's Senior
// Management, cannot use it. This is about the person's own stores, not the
// company filter on screen.
export function canUseTeamMemberTuesday(user, stores) {
  if (!user) return false;
  if (isAdmin(user)) return true;
  const assigned = assignedCodes(user);
  if (assigned.length) return assigned.some((code) => RANCH.indexOf(code) !== -1);
  const access = accessForLinks(user, stores);
  return access.codes.some((code) => RANCH.indexOf(code) !== -1);
}

// The stores this person is actually assigned to, from their own account
// (not the company filter, and not the "admin sees everything" rule).
function assignedCodes(user) {
  const roles = storeRoles(user);
  if (roles) {
    return Object.keys(roles)
      .filter((code) => roles[code])
      .map((code) => String(code).toUpperCase());
  }
  const raw = Array.isArray(user.store) ? user.store.join(",") : String(user.store || "");
  const out = [];
  raw.split(",").map((part) => part.trim().toUpperCase()).filter(Boolean).forEach((scope) => {
    const add = scope === "ALL" ? ["WPR", "CPR", "WZ", "SPZ"]
      : scope === "RANCH" ? ["WPR", "CPR"]
      : scope === "ZIGGIS" ? ["WZ", "SPZ"]
      : [scope];
    add.forEach((code) => { if (out.indexOf(code) === -1) out.push(code); });
  });
  return out;
}

function viewedCodes(stores) {
  return (Array.isArray(stores) ? stores : [])
    .map((store) => String(store && typeof store === "object" ? store.code || "" : store || "").trim().toUpperCase())
    .filter(Boolean);
}

// Main-menu visibility. People who cannot use it never see it. Admins and
// people who cover both brands also lose it while the company filter (the
// brand theme) is set to Ziggi's, the same way FunZone Inventory and 7shifts
// follow the stores on screen. The direct address still works for them.
export function showTeamMemberTuesdayMenu(user, viewedStores) {
  if (!canUseTeamMemberTuesday(user, viewedStores)) return false;
  const codes = viewedCodes(viewedStores);
  if (!codes.length) return true;
  return codes.some((code) => RANCH.indexOf(code) !== -1);
}

function isSeniorManagement(user) {
  const roles = storeRoles(user);
  if (roles) return Object.keys(roles).some((code) => String(roles[code] || "").toLowerCase() === "gm");
  return String(user.role || "").toLowerCase() === "gm";
}

// Store choice for the signed-in person.
// locked: true when they are assigned to specific Pizza Ranch store(s), so the
// choice is fixed to Wentzville, Cottleville, or Both. Admins and Senior
// Management who are not limited to specific stores can pick for themselves.
export function tuesdayStoreChoice(user) {
  if (!user) return { value: "", locked: false };
  const codes = assignedCodes(user);
  const ranch = RANCH.filter((code) => codes.indexOf(code) !== -1);
  const leadership = isAdmin(user) || isSeniorManagement(user);
  const unrestricted = leadership && ["WPR", "CPR", "WZ", "SPZ"].every((code) => codes.indexOf(code) !== -1);
  if (unrestricted || !ranch.length) return { value: "", locked: false };
  if (ranch.length === 2) return { value: "Both", locked: true };
  return { value: ranch[0] === "WPR" ? "Wentzville" : "Cottleville", locked: true };
}

export function defaultTuesdayStore(user) {
  return tuesdayStoreChoice(user).value;
}

export function validateTuesdayAnswers(values) {
  const v = values || {};
  const text = (key) => String(v[key] == null ? "" : v[key]).trim();
  const errors = {};
  const email = text("email");
  if (!email) errors.email = "Enter your email address.";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter a valid email address.";
  if (!text("fullName")) errors.fullName = "Enter your full name.";
  if (TUESDAY_STORES.indexOf(text("store")) === -1) errors.store = "Choose which Pizza Ranch you work at.";
  const month = text("startMonth");
  const day = text("startDay");
  const year = text("startYear");
  if (!month || !day || !year) {
    errors.startDate = "Enter the month, day, and year you started.";
  } else {
    const m = Number(month);
    const d = Number(day);
    const y = Number(year);
    if (!/^\d{1,2}$/.test(month) || m < 1 || m > 12) errors.startDate = "The month must be from 1 to 12.";
    else if (!/^\d{4}$/.test(year) || y < 1950 || y > 2100) errors.startDate = "Enter a 4-digit year.";
    else if (!/^\d{1,2}$/.test(day) || d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate()) errors.startDate = "That day is not in that month.";
  }
  if (!text("likes")) errors.likes = "Tell us why you like working at PR.";
  if (!text("future")) errors.future = "Tell us what you want to do in the future.";
  if (!text("favoritePizza")) errors.favoritePizza = "Enter your favorite pizza.";
  return errors;
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function questionTitle(doc, question, forId) {
  const title = el(doc, "label", "tmt-question");
  if (forId) title.htmlFor = forId;
  title.appendChild(doc.createTextNode(question.label));
  if (question.required) {
    const star = el(doc, "span", "tmt-required", " *");
    star.setAttribute("aria-label", "Required question");
    title.appendChild(star);
  }
  return title;
}

export function renderTeamMemberTuesday(root, ctx) {
  if (!root) return;
  const doc = root.ownerDocument || document;
  const context = ctx || {};
  const user = context.user;
  while (root.firstChild) root.removeChild(root.firstChild);

  if (!user) {
    root.appendChild(el(doc, "p", "muted", "Sign in to fill out Team Member Tuesday."));
    return;
  }

  const page = el(doc, "div", "tmt-page");
  root.appendChild(page);

  if (!canUseTeamMemberTuesday(user, context.stores)) {
    const card = el(doc, "section", "card tmt-card");
    card.appendChild(el(doc, "h1", "tmt-title", "Team Member Tuesday"));
    const note = el(doc, "p", "muted", TUESDAY_NO_ACCESS_MESSAGE);
    note.id = "tmtNoAccess";
    card.appendChild(note);
    page.appendChild(card);
    return;
  }

  const head = el(doc, "section", "card tmt-card tmt-head");
  const band = el(doc, "div", "tmt-band");
  band.setAttribute("aria-hidden", "true");
  head.appendChild(band);
  const title = el(doc, "h1", "tmt-title", TUESDAY_TITLE);
  head.appendChild(title);
  head.appendChild(el(doc, "p", "tmt-description", TUESDAY_DESCRIPTION));
  head.appendChild(el(doc, "p", "tmt-required-note", "* Indicates required question"));
  page.appendChild(head);

  const viewing = !!context.viewingAs;
  const form = el(doc, "form", "tmt-form");
  form.id = "tmtForm";
  form.noValidate = true;
  const fields = {};
  const errorNodes = {};

  function card(question, control, forId) {
    const box = el(doc, "section", "card tmt-card tmt-field");
    box.dataset.field = question.key;
    box.appendChild(questionTitle(doc, question, forId));
    box.appendChild(control);
    const err = el(doc, "p", "tmt-error");
    err.id = "tmtError-" + question.key;
    err.hidden = true;
    errorNodes[question.key] = err;
    box.appendChild(err);
    form.appendChild(box);
    return box;
  }

  TUESDAY_QUESTIONS.forEach((question) => {
    if (question.type === "choice") {
      const group = el(doc, "div", "tmt-choices");
      group.setAttribute("role", "radiogroup");
      group.setAttribute("aria-label", question.label);
      const choice = tuesdayStoreChoice(user);
      const preset = choice.value;
      question.options.forEach((option) => {
        const label = el(doc, "label", "tmt-choice");
        const input = doc.createElement("input");
        input.type = "radio";
        input.name = "tmt-store";
        input.value = option;
        if (option === preset) {
          input.checked = true;
          input.setAttribute("checked", "");
        }
        if (choice.locked) {
          input.disabled = true;
          label.classList.add("tmt-choice-locked");
        }
        label.append(input, el(doc, "span", "tmt-choice-text", option));
        group.appendChild(label);
      });
      fields.store = group;
      const storeBox = card(question, group);
      if (choice.locked) {
        group.setAttribute("aria-disabled", "true");
        storeBox.appendChild(el(doc, "p", "tmt-help", "Set from the Pizza Ranch store on your account."));
      }
      return;
    }
    if (question.type === "date") {
      const row = el(doc, "div", "tmt-date");
      [["startMonth", "Month", "MM", 2], ["startDay", "Day", "DD", 2], ["startYear", "Year", "YYYY", 4]].forEach(([key, label, placeholder, max]) => {
        const wrap = el(doc, "label", "tmt-date-part");
        const input = doc.createElement("input");
        input.type = "text";
        input.inputMode = "numeric";
        input.id = "tmt-" + key;
        input.name = key;
        input.placeholder = placeholder;
        input.maxLength = max;
        input.autocomplete = "off";
        fields[key] = input;
        wrap.append(input, el(doc, "span", "tmt-date-label", label));
        row.appendChild(wrap);
      });
      card(question, row, "tmt-startMonth");
      return;
    }
    const id = "tmt-" + question.key;
    let input;
    if (question.type === "paragraph") {
      input = doc.createElement("textarea");
      input.rows = 4;
    } else {
      input = doc.createElement("input");
      input.type = question.type === "email" ? "email" : "text";
    }
    input.id = id;
    input.name = question.key;
    input.className = "tmt-input";
    input.setAttribute("aria-required", "true");
    if (question.type !== "paragraph") input.placeholder = "Your answer";
    else input.placeholder = "Your answer";
    const fromAccount = question.key === "email" || question.key === "fullName";
    if (question.key === "email") {
      input.value = String(user.email || "").trim();
      input.autocomplete = "email";
      input.autocapitalize = "off";
    }
    if (question.key === "fullName") {
      input.value = String(user.name || "").trim();
      input.autocomplete = "name";
    }
    if (fromAccount) {
      // Nobody fills this out for someone else, so these stay as the account has them.
      input.readOnly = true;
      input.setAttribute("readonly", "");
      input.setAttribute("aria-readonly", "true");
      input.className = "tmt-input tmt-readonly";
      input.tabIndex = -1;
    }
    fields[question.key] = input;
    const box = card(question, input, id);
    if (fromAccount) {
      box.appendChild(el(doc, "p", "tmt-help", "Taken from your account."));
    }
  });

  const actions = el(doc, "div", "tmt-actions");
  const submit = el(doc, "button", "tmt-submit", "Submit");
  submit.type = "submit";
  submit.id = "tmtSubmit";
  const clear = el(doc, "button", "tmt-clear", "Clear form");
  clear.type = "button";
  clear.id = "tmtClear";
  actions.append(submit, clear);
  form.appendChild(actions);
  const status = el(doc, "p", "muted tmt-status");
  status.id = "tmtStatus";
  status.setAttribute("role", "status");
  form.appendChild(status);
  page.appendChild(form);

  const success = el(doc, "section", "card tmt-card tmt-success");
  success.id = "tmtSuccess";
  success.hidden = true;
  success.appendChild(el(doc, "h2", "tmt-title", TUESDAY_TITLE));
  const thanks = el(doc, "p", "tmt-thanks", TUESDAY_DONE_MESSAGE);
  success.appendChild(thanks);
  const again = el(doc, "button", "tmt-submit", "Submit another response");
  again.type = "button";
  again.id = "tmtAgain";
  success.appendChild(again);
  page.appendChild(success);

  function readValues() {
    const values = {};
    ["email", "fullName", "likes", "future", "favoritePizza", "startMonth", "startDay", "startYear"].forEach((key) => {
      values[key] = fields[key] ? String(fields[key].value || "") : "";
    });
    const picked = Array.from(fields.store.querySelectorAll("input")).filter((input) => input.checked)[0];
    values.store = picked ? picked.value : "";
    return values;
  }

  function showErrors(errors) {
    let first = null;
    Object.keys(errorNodes).forEach((key) => {
      const node = errorNodes[key];
      const box = node.parentNode;
      if (errors[key]) {
        node.textContent = errors[key];
        node.hidden = false;
        if (box && box.classList) box.classList.add("tmt-invalid");
        if (!first) first = key;
      } else {
        node.textContent = "";
        node.hidden = true;
        if (box && box.classList) box.classList.remove("tmt-invalid");
      }
    });
    if (first) {
      const target = first === "startDate" ? fields.startMonth : first === "store" ? fields.store.querySelectorAll("input")[0] : fields[first];
      if (target && target.focus) target.focus();
      const box = errorNodes[first].parentNode;
      if (box && box.scrollIntoView) box.scrollIntoView({ block: "center" });
    }
  }

  function resetForm() {
    form.reset();
    showErrors({});
    status.className = "muted tmt-status";
    status.textContent = "";
    submit.disabled = viewing;
    submit.textContent = "Submit";
  }

  clear.addEventListener("click", () => {
    if (typeof form.reset === "function") form.reset();
    showErrors({});
    status.textContent = "";
  });

  again.addEventListener("click", () => {
    success.hidden = true;
    head.hidden = false;
    form.hidden = false;
    resetForm();
  });

  if (viewing) {
    status.textContent = "Team Member Tuesday can't be submitted while previewing as another user.";
    submit.disabled = true;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (viewing) return;
    const values = readValues();
    const errors = validateTuesdayAnswers(values);
    showErrors(errors);
    if (Object.keys(errors).length) {
      status.className = "error tmt-status";
      status.textContent = "Answer every required question before submitting.";
      return;
    }
    status.className = "muted tmt-status";
    status.textContent = "Submitting…";
    submit.disabled = true;
    submit.textContent = "Submitting…";
    try {
      await context.api("submitTeamMemberTuesday", {
        email: values.email.trim(),
        fullName: values.fullName.trim(),
        store: values.store,
        startMonth: Number(values.startMonth),
        startDay: Number(values.startDay),
        startYear: Number(values.startYear),
        likes: values.likes.trim(),
        future: values.future.trim(),
        favoritePizza: values.favoritePizza.trim(),
      });
      head.hidden = true;
      form.hidden = true;
      success.hidden = false;
      if (again.focus) again.focus();
      if (typeof window !== "undefined" && window.scrollTo) window.scrollTo(0, 0);
    } catch (err) {
      status.className = "error tmt-status";
      status.textContent = (err && err.message) || "Could not submit Team Member Tuesday. Try again.";
      submit.disabled = false;
      submit.textContent = "Submit";
      if (context.onAuthError) context.onAuthError(err);
    }
  });
}
