// One red-dot / review mark for any menu item. Hidden items do not count.
// A marked item also marks its group header and the menu button.

const marks = new Map();

function toggleButton(doc) {
  return doc && doc.getElementById ? doc.getElementById("navToggle") : null;
}

export function setMenuIndicator(doc, nav, on, label) {
  const name = String(nav || "");
  if (!name) return;
  if (on) marks.set(name, label || "Needs review");
  else marks.delete(name);
  paintMenuIndicators(doc);
}

export function clearMenuIndicators(doc) {
  marks.clear();
  paintMenuIndicators(doc);
}

export function menuIndicatorOn(nav) {
  return marks.has(String(nav || ""));
}

export function paintMenuIndicators(doc) {
  if (!doc || typeof doc.querySelectorAll !== "function") return;
  const visibleMarks = [];
  doc.querySelectorAll("[data-nav]").forEach((node) => {
    const nav = node.getAttribute("data-nav") || "";
    // A collapsed group or a closed drawer hides the row on screen, but the
    // item is still available. Only an item hidden by permission is skipped.
    const hidden = !!node.hidden;
    const on = !hidden && marks.has(nav);
    if (on) {
      node.setAttribute("data-menu-indicator", "1");
      const base = node.getAttribute("data-label") || node.getAttribute("aria-label") || "";
      if (base) node.setAttribute("aria-label", base.replace(/, Needs review$/, "") + ", " + marks.get(nav));
      visibleMarks.push(nav);
    } else if (node.getAttribute("data-menu-indicator")) {
      node.removeAttribute("data-menu-indicator");
      const base = node.getAttribute("data-label");
      if (base) node.setAttribute("aria-label", base);
    }
  });
  doc.querySelectorAll("#navDrawer [data-group]").forEach((group) => {
    const id = group.getAttribute("data-group") || "";
    const childOn = Array.from(group.querySelectorAll("[data-nav]")).some((node) => {
      const nav = node.getAttribute("data-nav") || "";
      return marks.has(nav) && !node.hidden;
    });
    const header = group.querySelector("[data-group-toggle]");
    if (childOn) {
      group.setAttribute("data-menu-indicator", "1");
      if (header) header.setAttribute("data-menu-indicator", "1");
    } else {
      group.removeAttribute("data-menu-indicator");
      if (header) header.removeAttribute("data-menu-indicator");
    }
    void id;
  });
  const toggle = toggleButton(doc);
  if (toggle) {
    if (visibleMarks.length) toggle.setAttribute("data-menu-indicator", "1");
    else toggle.removeAttribute("data-menu-indicator");
    toggle.removeAttribute("data-recap-review");
  }
}
