// Helpers so a background refresh can update a screen without wiping
// what someone has already started typing or editing.

export function sameJson(a, b) {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch (err) {
    return false;
  }
}

export function focusedControl(root) {
  if (!root) return null;
  const doc = root.ownerDocument || (typeof document !== "undefined" ? document : null);
  const active = doc && doc.activeElement;
  if (!active || active === doc.body || active === doc.documentElement) return null;
  if (typeof root.contains === "function" && !root.contains(active)) return null;
  const tag = String(active.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return active;
  return null;
}

export function rootIsBusy(root) {
  return !!focusedControl(root);
}

export function captureFieldState(root) {
  const state = { fields: [], focusId: "", focusName: "", selectionStart: null, selectionEnd: null };
  if (!root || typeof root.querySelectorAll !== "function") return state;
  ["input", "textarea", "select"].forEach((tag) => {
    Array.from(root.querySelectorAll(tag)).forEach((el) => {
      state.fields.push({
        id: el.id || "",
        name: el.name || "",
        type: String(el.type || "").toLowerCase(),
        value: el.value,
        checked: !!el.checked,
      });
    });
  });
  const active = focusedControl(root);
  if (active) {
    state.focusId = active.id || "";
    state.focusName = active.name || "";
    if (typeof active.selectionStart === "number") {
      state.selectionStart = active.selectionStart;
      state.selectionEnd = active.selectionEnd;
    }
  }
  return state;
}

function fieldMatch(el, saved) {
  if (saved.id && el.id === saved.id) return true;
  if (saved.id || !saved.name || el.name !== saved.name) return false;
  if (String(el.type || "").toLowerCase() !== saved.type) return false;
  // Radios and checkboxes share a name. Match the option itself, not the first
  // input in the group, so a redraw keeps the selected company, layout, and View as choice.
  if (saved.type === "radio" || saved.type === "checkbox") return String(el.value) === String(saved.value);
  return true;
}

export function restoreFieldState(root, state) {
  if (!root || !state) return;
  const nodes = ["input", "textarea", "select"].flatMap((tag) => Array.from(root.querySelectorAll(tag)));
  (state.fields || []).forEach((saved) => {
    const el = nodes.find((node) => fieldMatch(node, saved));
    if (!el) return;
    if (saved.type === "checkbox" || saved.type === "radio") el.checked = !!saved.checked;
    else if (saved.value != null) el.value = saved.value;
  });
  const focus = (state.focusId && root.querySelector("#" + state.focusId))
    || (state.focusName && root.querySelector('[name="' + state.focusName + '"]'));
  if (focus && typeof focus.focus === "function") {
    focus.focus();
    if (state.selectionStart != null && typeof focus.setSelectionRange === "function") {
      try { focus.setSelectionRange(state.selectionStart, state.selectionEnd); } catch (err) {}
    }
  }
}

export function captureValuesById(root, ids) {
  const out = {};
  (ids || []).forEach((id) => {
    const el = root && root.querySelector ? root.querySelector("#" + id) : null;
    if (el) out[id] = el.value;
  });
  return out;
}

export function restoreValuesById(root, values) {
  Object.keys(values || {}).forEach((id) => {
    const el = root && root.querySelector ? root.querySelector("#" + id) : null;
    if (el && values[id] != null) el.value = values[id];
  });
}
