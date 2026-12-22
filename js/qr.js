import { qrcode } from "./vendor/qrcode-generator.js";

const ORIGIN = "https://app.b6management.com/";

export function reportLink(store, equipmentId) {
  const params = [];
  const code = String(store || "").toUpperCase();
  const equipment = String(equipmentId || "");
  if (/^[A-Z0-9]+$/.test(code)) params.push("store=" + encodeURIComponent(code));
  if (equipment) params.push("equipment=" + encodeURIComponent(equipment));
  return ORIGIN + "#/report" + (params.length ? "?" + params.join("&") : "");
}

export function qrMatrix(text) {
  if (qrcode.stringToBytesFuncs && qrcode.stringToBytesFuncs["UTF-8"]) {
    qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];
  }
  const qr = qrcode(0, "M");
  qr.addData(String(text || ""));
  qr.make();
  const count = qr.getModuleCount();
  const rows = [];
  for (let row = 0; row < count; row += 1) {
    const line = [];
    for (let col = 0; col < count; col += 1) line.push(qr.isDark(row, col) ? 1 : 0);
    rows.push(line);
  }
  return rows;
}

export function qrSvg(text) {
  const matrix = qrMatrix(text);
  const count = matrix.length;
  const cell = 4;
  const quiet = 4;
  const size = (count + quiet * 2) * cell;
  let marks = "";
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (!matrix[row][col]) continue;
      const x = (col + quiet) * cell;
      const y = (row + quiet) * cell;
      marks += '<rect x="' + x + '" y="' + y + '" width="' + cell + '" height="' + cell + '"/>';
    }
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + " " + size + '" role="img" aria-label="QR code">' + marks + "</svg>";
}
