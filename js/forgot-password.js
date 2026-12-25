// Self-service "Forgot password?" flow on the signed-out page.
// Step 1 asks for the email. Step 2 takes the 6-digit code (or the link token
// from the email) plus a new password. The reset link in the email opens
// #/reset-password?email=...&token=... and lands straight on step 2.

export const RESET_NEUTRAL_MESSAGE = "If an account exists for that email, we sent a reset link and 6-digit code.";
export const PASSWORD_MIN_LENGTH = 10;

export function isResetRoute(route) {
  return !!route && route.name === "reset-password";
}

// Reads email, code, and token from the current hash.
export function resetParamsFromHash(hash) {
  const raw = String(hash || "");
  const q = raw.indexOf("?");
  const out = { email: "", code: "", token: "" };
  if (q === -1) return out;
  raw.slice(q + 1).split("&").forEach((pair) => {
    if (!pair) return;
    const eq = pair.indexOf("=");
    const key = (eq === -1 ? pair : pair.slice(0, eq)).toLowerCase();
    let value = eq === -1 ? "" : pair.slice(eq + 1);
    try { value = decodeURIComponent(value.replace(/\+/g, " ")); } catch (err) {}
    if (key === "email") out.email = value.trim();
    if (key === "code") out.code = value.replace(/\D/g, "").slice(0, 6);
    if (key === "token") out.token = value.trim();
  });
  return out;
}

export function checkNewPassword(password, confirm) {
  const p = String(password == null ? "" : password);
  if (p.length < PASSWORD_MIN_LENGTH) return "Use at least " + PASSWORD_MIN_LENGTH + " characters.";
  if (p.length > 200) return "That password is too long.";
  if (/^\s|\s$/.test(p)) return "Do not start or end the password with a space.";
  if (p !== String(confirm == null ? "" : confirm)) return "The two passwords do not match.";
  return "";
}

export function bindForgotPassword(doc, deps) {
  const api = deps.api;
  const goLogin = deps.goLogin;
  const byId = (id) => doc.getElementById(id);
  const panel = byId("resetPanel");
  if (!panel) return { show: () => {}, hide: () => {} };
  const loginForm = byId("loginForm");
  const requestForm = byId("resetRequestForm");
  const completeForm = byId("resetCompleteForm");
  let linkToken = "";
  let busy = false;

  function status(id, message, isError) {
    const el = byId(id);
    if (!el) return;
    el.textContent = message || "";
    el.className = isError ? "error" : "muted";
  }

  function showStep(step) {
    requestForm.hidden = step !== "request";
    completeForm.hidden = step !== "complete";
  }

  function setTokenMode(on) {
    const wrap = byId("resetCodeWrap");
    const note = byId("resetConfirmNote");
    if (wrap) wrap.hidden = !!on;
    if (note) {
      note.textContent = on
        ? "You're using the reset link from your email. Choose a new password below."
        : "Enter the 6-digit code from your email, then choose a new password.";
    }
  }

  function show(params) {
    params = params || {};
    if (loginForm) loginForm.hidden = true;
    panel.hidden = false;
    linkToken = params.token || "";
    const email = params.email || (byId("loginEmail") && byId("loginEmail").value.trim()) || "";
    if (linkToken || params.code) {
      byId("resetCodeEmail").value = email;
      byId("resetCode").value = params.code || "";
      setTokenMode(!!linkToken);
      status("resetCompleteStatus", "");
      byId("resetNeutral").hidden = true;
      showStep("complete");
      // Drop the token from the address bar once it is held in memory.
      try {
        if (typeof history !== "undefined" && history.replaceState && (params.token || params.code)) {
          history.replaceState(null, "", "#/reset-password");
        }
      } catch (err) {}
      const focus = byId(linkToken ? "resetNewPassword" : "resetCode");
      if (focus && !email && byId("resetCodeEmail")) byId("resetCodeEmail").focus();
      else if (focus) focus.focus();
      return;
    }
    setTokenMode(false);
    if (email && !byId("resetEmail").value) byId("resetEmail").value = email;
    status("resetRequestStatus", "");
    showStep("request");
  }

  function hide() {
    panel.hidden = true;
    if (loginForm) loginForm.hidden = false;
  }

  async function sendCode(email, statusId) {
    if (busy) return false;
    busy = true;
    status(statusId, "Sending…");
    try {
      const result = await api("requestPasswordReset", { email });
      status(statusId, "");
      return (result && result.message) || RESET_NEUTRAL_MESSAGE;
    } catch (err) {
      status(statusId, (err && err.message) || "Couldn't send the reset email. Try again.", true);
      return false;
    } finally {
      busy = false;
    }
  }

  requestForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = byId("resetEmail").value.trim();
    if (!email) {
      status("resetRequestStatus", "Enter your email address.", true);
      return;
    }
    const message = await sendCode(email, "resetRequestStatus");
    if (!message) return;
    linkToken = "";
    setTokenMode(false);
    byId("resetCodeEmail").value = email;
    byId("resetCode").value = "";
    byId("resetNewPassword").value = "";
    byId("resetNewPassword2").value = "";
    const neutral = byId("resetNeutral");
    neutral.textContent = message + " Enter the 6-digit code below.";
    neutral.hidden = false;
    status("resetCompleteStatus", "");
    showStep("complete");
    byId("resetCode").focus();
  });

  byId("resetResend").addEventListener("click", async () => {
    const email = byId("resetCodeEmail").value.trim() || byId("resetEmail").value.trim();
    if (!email) {
      status("resetCompleteStatus", "Enter your email address first.", true);
      return;
    }
    const message = await sendCode(email, "resetCompleteStatus");
    if (!message) return;
    // A resent email has a new code and link, so the old link token no longer works.
    linkToken = "";
    setTokenMode(false);
    const neutral = byId("resetNeutral");
    neutral.textContent = message + " Use the newest code.";
    neutral.hidden = false;
    status("resetCompleteStatus", "");
  });

  completeForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy) return;
    const email = byId("resetCodeEmail").value.trim();
    const code = byId("resetCode").value.replace(/\D/g, "");
    const password = byId("resetNewPassword").value;
    const confirm = byId("resetNewPassword2").value;
    if (!email) {
      status("resetCompleteStatus", "Enter your email address.", true);
      return;
    }
    if (!linkToken && code.length !== 6) {
      status("resetCompleteStatus", "Enter the 6-digit code from your email.", true);
      return;
    }
    const problem = checkNewPassword(password, confirm);
    if (problem) {
      status("resetCompleteStatus", problem, true);
      return;
    }
    busy = true;
    status("resetCompleteStatus", "Saving…");
    try {
      const payload = { email, newPassword: password, passwordConfirm: confirm };
      if (linkToken) payload.token = linkToken;
      else payload.code = code;
      const result = await api("completePasswordReset", payload);
      linkToken = "";
      byId("resetCode").value = "";
      byId("resetNewPassword").value = "";
      byId("resetNewPassword2").value = "";
      busy = false;
      goLogin((result && result.email) || email, (result && result.message) || "Your password was updated. Sign in with your new password.");
    } catch (err) {
      busy = false;
      status("resetCompleteStatus", (err && err.message) || "Couldn't save the new password. Try again.", true);
    }
  });

  ["resetHaveCode"].forEach((id) => {
    const el = byId(id);
    if (!el) return;
    el.addEventListener("click", () => {
      const email = byId("resetEmail").value.trim();
      if (email) byId("resetCodeEmail").value = email;
      linkToken = "";
      setTokenMode(false);
      byId("resetNeutral").hidden = true;
      showStep("complete");
    });
  });

  return { show, hide };
}
