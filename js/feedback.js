// Signed-in Feedback page. Username and email come from the session user
// and are shown read-only. The server reads those fields again from the
// Users tab and ignores any identity the phone might send.

export const FEEDBACK_TYPES = [
  "Suggestions",
  "Visual improvements",
  "Bugs",
  "Other",
];

export const FEEDBACK_MAX_CHARS = 5000;

export const FEEDBACK_VIEW_AS_MESSAGE =
  "Feedback can't be submitted while previewing as another user. Tap Exit to go back to your own account.";

export function feedbackUsername(user) {
  const named = String((user && user.username) || "").trim();
  if (named) return named;
  return String((user && user.email) || "").trim();
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function identityRow(label, value) {
  const row = document.createElement("p");
  row.className = "feedback-identity-row";
  const name = document.createElement("span");
  name.className = "feedback-identity-label";
  name.textContent = label;
  const text = document.createElement("strong");
  text.textContent = value || "—";
  row.append(name, text);
  return row;
}

export function renderFeedback(root, ctx) {
  if (!root) return;
  clear(root);
  const user = ctx && ctx.user;
  if (!user) {
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent = "Sign in to send feedback.";
    root.appendChild(note);
    return;
  }

  const viewing = !!(ctx && ctx.viewingAs);
  const card = document.createElement("section");
  card.className = "card feedback-card";
  card.id = "feedbackCard";

  const intro = document.createElement("p");
  intro.className = "muted";
  intro.textContent = viewing
    ? "Feedback is paused while you look at the app as someone else."
    : "Tell us what would help. Your username and email are saved with this note automatically.";

  const identity = document.createElement("div");
  identity.className = "feedback-identity";
  identity.id = "feedbackIdentity";
  if (viewing) {
    identity.hidden = true;
  } else {
    identity.append(
      identityRow("Username", feedbackUsername(user)),
      identityRow("Email", String(user.email || "").trim()),
    );
  }

  const form = document.createElement("form");
  form.id = "feedbackForm";
  form.className = "feedback-form";
  form.noValidate = true;

  const typeLabel = document.createElement("label");
  typeLabel.htmlFor = "feedbackType";
  typeLabel.textContent = "Feedback type";
  const type = document.createElement("select");
  type.id = "feedbackType";
  type.name = "feedbackType";
  type.required = true;
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Choose a type…";
  type.appendChild(placeholder);
  FEEDBACK_TYPES.forEach((label) => {
    const option = document.createElement("option");
    option.value = label;
    option.textContent = label;
    type.appendChild(option);
  });

  const textLabel = document.createElement("label");
  textLabel.htmlFor = "feedbackText";
  textLabel.textContent = "Feedback";
  const text = document.createElement("textarea");
  text.id = "feedbackText";
  text.name = "feedback";
  text.rows = 7;
  text.required = true;
  text.maxLength = FEEDBACK_MAX_CHARS;
  text.setAttribute("aria-required", "true");

  const submit = document.createElement("button");
  submit.type = "submit";
  submit.id = "feedbackSubmit";
  submit.textContent = "Submit feedback";

  const status = document.createElement("p");
  status.id = "feedbackStatus";
  status.className = "muted";
  status.setAttribute("role", "status");

  form.append(typeLabel, type, textLabel, text, submit, status);
  card.append(intro, identity, form);

  if (viewing) {
    const blocked = document.createElement("p");
    blocked.className = "muted";
    blocked.id = "feedbackViewAsNote";
    blocked.textContent = FEEDBACK_VIEW_AS_MESSAGE;
    card.appendChild(blocked);
    type.disabled = true;
    text.disabled = true;
    submit.disabled = true;
  }

  const success = document.createElement("div");
  success.id = "feedbackSuccess";
  success.className = "feedback-success";
  success.hidden = true;
  const thanks = document.createElement("p");
  thanks.className = "feedback-thanks";
  thanks.textContent = "Thanks! Your feedback was sent.";
  const again = document.createElement("button");
  again.type = "button";
  again.id = "feedbackAgain";
  again.textContent = "Send another";
  success.append(thanks, again);

  root.append(card, success);

  function showForm() {
    success.hidden = true;
    card.hidden = false;
    form.hidden = false;
    type.value = "";
    text.value = "";
    status.className = "muted";
    status.textContent = "";
    submit.disabled = viewing;
    submit.textContent = "Submit feedback";
    if (!viewing && type.focus) type.focus();
  }

  again.addEventListener("click", showForm);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (viewing) {
      status.className = "error";
      status.textContent = FEEDBACK_VIEW_AS_MESSAGE;
      return;
    }
    const feedbackType = String(type.value || "").trim();
    const feedback = String(text.value || "").trim();
    if (FEEDBACK_TYPES.indexOf(feedbackType) === -1) {
      status.className = "error";
      status.textContent = "Choose a feedback type.";
      if (type.focus) type.focus();
      return;
    }
    if (!feedback) {
      status.className = "error";
      status.textContent = "Write your feedback before sending.";
      if (text.focus) text.focus();
      return;
    }
    status.className = "muted";
    status.textContent = "Sending…";
    submit.disabled = true;
    submit.textContent = "Sending…";
    try {
      await ctx.api("submitFeedback", { feedbackType, feedback });
      card.hidden = true;
      success.hidden = false;
      if (again.focus) again.focus();
    } catch (err) {
      status.className = "error";
      status.textContent = (err && err.message) || "Could not send that feedback.";
      submit.disabled = false;
      submit.textContent = "Submit feedback";
      if (ctx.onAuthError) ctx.onAuthError(err);
    }
  });
}
