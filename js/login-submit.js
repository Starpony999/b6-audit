// Logged-out Sign in button: one submit at a time, with a busy label.

export const LOGIN_IDLE_LABEL = "Sign in";
export const LOGIN_BUSY_LABEL = "Signing in…";

let loginAwaiting = false;
let loginHeldBusy = false;

export function loginSubmitInFlight() {
  return loginAwaiting;
}

export function loginSubmitHeldBusy() {
  return loginHeldBusy;
}

export function loginSubmitButton(doc) {
  if (!doc) return null;
  const byId = doc.getElementById ? doc.getElementById("loginSubmit") : null;
  if (byId) return byId;
  const form = doc.getElementById ? doc.getElementById("loginForm") : null;
  if (!form || !form.querySelector) return null;
  return form.querySelector('button[type="submit"]');
}

function ownerDocument(button, doc) {
  return (button && button.ownerDocument) || doc || (typeof document !== "undefined" ? document : null);
}

function ensureLoginSubmitParts(button, doc) {
  const owner = ownerDocument(button, doc);
  let spinner = button.querySelector ? button.querySelector(".login-spinner") : null;
  let label = button.querySelector ? button.querySelector(".login-submit-label") : null;
  if (!owner || !owner.createElement) return { spinner, label };
  if (!label) {
    const idle = String(button.textContent || LOGIN_IDLE_LABEL).trim() || LOGIN_IDLE_LABEL;
    button.textContent = "";
    spinner = owner.createElement("span");
    spinner.className = "login-spinner";
    spinner.setAttribute("aria-hidden", "true");
    label = owner.createElement("span");
    label.className = "login-submit-label";
    label.textContent = idle === LOGIN_BUSY_LABEL ? LOGIN_IDLE_LABEL : idle;
    button.appendChild(spinner);
    button.appendChild(label);
  } else if (!spinner) {
    spinner = owner.createElement("span");
    spinner.className = "login-spinner";
    spinner.setAttribute("aria-hidden", "true");
    if (button.insertBefore) button.insertBefore(spinner, label);
    else button.appendChild(spinner);
  }
  return { spinner, label };
}

export function setLoginSubmitBusy(doc, busy) {
  const button = loginSubmitButton(doc);
  if (!button) return null;
  const parts = ensureLoginSubmitParts(button, doc);
  const on = !!busy;
  button.disabled = on;
  if (on) {
    button.setAttribute("disabled", "");
    button.setAttribute("aria-busy", "true");
    button.classList.add("is-busy");
    if (parts.label) parts.label.textContent = LOGIN_BUSY_LABEL;
    else button.textContent = LOGIN_BUSY_LABEL;
  } else {
    button.disabled = false;
    button.removeAttribute("disabled");
    button.removeAttribute("aria-busy");
    button.classList.remove("is-busy");
    if (parts.label) parts.label.textContent = LOGIN_IDLE_LABEL;
    else button.textContent = LOGIN_IDLE_LABEL;
  }
  return button;
}

export function beginLoginSubmit(doc) {
  if (loginAwaiting) return false;
  const button = loginSubmitButton(doc);
  if (button && button.disabled) return false;
  loginAwaiting = true;
  loginHeldBusy = false;
  setLoginSubmitBusy(doc, true);
  return true;
}

export function failLoginSubmit(doc) {
  loginAwaiting = false;
  loginHeldBusy = false;
  setLoginSubmitBusy(doc, false);
}

export function succeedLoginSubmit(doc) {
  loginAwaiting = false;
  loginHeldBusy = true;
  setLoginSubmitBusy(doc, true);
}

export function resetLoginSubmit(doc) {
  loginAwaiting = false;
  loginHeldBusy = false;
  setLoginSubmitBusy(doc, false);
}

export function restoreLoginSubmitForLoginScreen(doc, signedIn) {
  if (loginAwaiting || (loginHeldBusy && signedIn)) {
    setLoginSubmitBusy(doc, true);
    return;
  }
  resetLoginSubmit(doc);
}

function fieldValue(doc, id) {
  const el = doc && doc.getElementById ? doc.getElementById(id) : null;
  return el ? String(el.value || "") : "";
}

export async function submitLogin(event, deps) {
  if (event && typeof event.preventDefault === "function") event.preventDefault();
  const doc = (deps && deps.document) || (typeof document !== "undefined" ? document : null);
  if (!beginLoginSubmit(doc)) return { ignored: true };

  const email = fieldValue(doc, "loginEmail").trim();
  const password = fieldValue(doc, "loginPassword");
  const setStatus = deps && deps.setStatus;
  if (!email || !password) {
    if (setStatus) setStatus("loginStatus", "Enter your email and password.", true);
    failLoginSubmit(doc);
    return { ok: false, reason: "validation" };
  }

  if (setStatus) setStatus("loginStatus", "Signing in…");
  try {
    const data = await deps.api("login", { email, password });
    const passwordEl = doc.getElementById("loginPassword");
    if (passwordEl) passwordEl.value = "";
    succeedLoginSubmit(doc);
    deps.acceptSession(data);
    succeedLoginSubmit(doc);
    return { ok: true };
  } catch (err) {
    if (setStatus) setStatus("loginStatus", (err && err.message) || "Could not sign in.", true);
    failLoginSubmit(doc);
    return { ok: false, reason: "error", error: err };
  }
}
