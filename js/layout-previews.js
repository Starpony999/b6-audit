// Still pictures of the four home layouts, one set for each brand theme.
// Settings shows the set that matches the colors on this phone.

export const LAYOUT_PREVIEW_THEMES = ["b6", "pizza-ranch", "ziggis"];

export function layoutPreviewTheme(themeId) {
  const id = String(themeId || "").trim();
  return LAYOUT_PREVIEW_THEMES.indexOf(id) === -1 ? "b6" : id;
}

export function layoutPreviewSrc(themeId, layoutId) {
  return "assets/layout-previews/" + layoutPreviewTheme(themeId) + "-" + String(layoutId || "") + ".png";
}
