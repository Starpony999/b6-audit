// Counting screen choices and the Focus keypad. No page code here, so the
// tests can check them directly.

export const COUNT_LAYOUTS = ["list", "focus"];

function layoutKey(user) {
  return "b6inventory.countLayout." + String((user && user.email) || "").toLowerCase();
}

function store(storage) {
  if (storage) return storage;
  try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (err) { return null; }
}

// Each person picks List or Focus. List is the default.
export function readCountLayout(user, storage) {
  try {
    const saved = store(storage) && store(storage).getItem(layoutKey(user));
    return saved === "focus" ? "focus" : "list";
  } catch (err) { return "list"; }
}

export function writeCountLayout(user, layout, storage) {
  const value = layout === "focus" ? "focus" : "list";
  try { const s = store(storage); if (s) s.setItem(layoutKey(user), value); } catch (err) {}
  return value;
}

// The boxes in List order: Cases, then Each when the pack has more than one.
export function listStops(items, splits) {
  const stops = [];
  items.forEach((item) => {
    const key = item.area + "|" + (item.extraLoc ? item.itemNo + "~" + item.extraLoc : item.itemNo);
    if (item.countBoxes && item.countBoxes.length >= 2) {
      const two = !!(item.caseSplit && (item.floorOnly || item.storageOnly));
      item.countBoxes.forEach((box) => {
        stops.push({ key, field: "bx~" + box.id, area: item.area });
        if (two) stops.push({ key, field: "bx~" + box.id + "~p", area: item.area });
      });
      return;
    }
    if (item.floorOnly) {
      stops.push({ key, field: "e", area: item.area });
      if (item.caseSplit) stops.push({ key, field: "fp", area: item.area });
      return;
    }
    stops.push({ key, field: "c", area: item.area });
    if (item.caseSplit && item.storageOnly) { stops.push({ key, field: "sp", area: item.area }); return; }
    if (splits(item)) stops.push({ key, field: "e", area: item.area });
  });
  return stops;
}

// The item before this one in shelf order, which can be in the previous area.
// Null on the very first item.
export function previousItemIndex(index) {
  return index > 0 ? index - 1 : null;
}

// The box after this one. Null after the last box.
export function nextListStop(items, splits, key, field) {
  const stops = listStops(items, splits);
  const at = stops.findIndex((stop) => stop.key === key && stop.field === field);
  if (at === -1) return stops[0] || null;
  return stops[at + 1] || null;
}

// Focus keypad Next: Cases -> Each on the same item when it has an Each,
// otherwise the next item's Cases (into the next area at the end of an area).
// Null after the last box.
export function nextFocusStop(items, splits, key, field) {
  return nextListStop(items, splits, key, field);
}

// Focus keypad Previous: Each -> Cases on the same item; from Cases, the
// previous item's Each when it has one, otherwise its Cases (back into the
// previous area at the first item of an area). Null on the very first box.
export function previousFocusStop(items, splits, key, field) {
  const stops = listStops(items, splits);
  let at = stops.findIndex((stop) => stop.key === key && stop.field === field);
  if (at === -1) at = stops.findIndex((stop) => stop.key === key);
  return at > 0 ? stops[at - 1] : null;
}

// One keypad press on the text in the active box. The first press after
// picking a box replaces what was there, like selecting the text.
export function keypadPress(text, key, replace) {
  let value = replace ? "" : String(text || "");
  if (key === "back") return String(text || "").slice(0, -1);
  if (key === ".") {
    if (value.indexOf(".") !== -1) return value;
    return (value || "0") + ".";
  }
  if (!/^\d$/.test(key)) return value;
  if (value === "0") return key;
  if (value.replace(".", "").length >= 6) return value;
  return value + key;
}

// What to save for a typed box. A lone "." or blank is not a count.
export function keypadValue(text) {
  const raw = String(text || "").trim();
  if (!raw || raw === ".") return null;
  const n = Number(raw.endsWith(".") ? raw.slice(0, -1) : raw);
  return Number.isFinite(n) ? n : null;
}
