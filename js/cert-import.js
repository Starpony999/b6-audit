function decodeXml(text) {
  return String(text || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'");
}

function needsTextValue(raw) {
  const s = String(raw == null ? "" : raw).trim().toLowerCase();
  return s === "true" || s === "yes" || s === "y" || s === "1";
}

function cleanQuestion(question, answer, needsText) {
  const q = String(question || "").replace(/\s+/g, " ").trim();
  const a = String(answer || "").replace(/\s+/g, " ").trim();
  if (!q) return null;
  return { question: q, answer: a, needsText: needsTextValue(needsText) };
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  const src = String(text || "").replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === "\"" && src[i + 1] === "\"") {
        cell += "\"";
        i += 1;
      } else if (ch === "\"") quoted = false;
      else cell += ch;
    } else if (ch === "\"") quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((line) => line.some((part) => String(part).trim()));
}

export function parseCertCsv(text) {
  const rows = parseCsvRows(text);
  if (!rows.length) return [];
  const head = rows[0].map((cell) => String(cell || "").trim().toLowerCase());
  let qCol = head.indexOf("question");
  let aCol = head.indexOf("answer");
  let nCol = head.findIndex((cell) => cell === "needs text" || cell === "needs_text" || cell === "needstext");
  let start = 1;
  if (qCol < 0) {
    qCol = 0;
    aCol = 1;
    nCol = rows[0].length > 2 ? 2 : -1;
    start = 0;
  }
  if (aCol < 0) aCol = 1;
  const out = [];
  for (let i = start; i < rows.length; i += 1) {
    const item = cleanQuestion(rows[i][qCol], rows[i][aCol], nCol >= 0 ? rows[i][nCol] : "");
    if (item) out.push(item);
  }
  return out;
}

export function parseCertText(text) {
  const lines = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const blocks = [];
  let current = [];
  lines.forEach((line) => {
    if (!String(line).trim()) {
      if (current.length) blocks.push(current);
      current = [];
    } else current.push(line.trim());
  });
  if (current.length) blocks.push(current);
  const out = [];
  blocks.forEach((block) => {
    let question = "";
    let answer = "";
    let needs = false;
    let mode = "";
    block.forEach((line) => {
      const q = /^(?:q|question)\s*[:.)-]\s*(.*)$/i.exec(line);
      const a = /^(?:a|answer)\s*[:.)-]\s*(.*)$/i.exec(line);
      const n = /^(?:needs?\s*text(?:\s*box)?)\s*[:.)-]?\s*(.*)$/i.exec(line);
      const numbered = /^(?:\d+|[a-z])[.)]\s+(.*)$/i.exec(line);
      if (n) {
        needs = needsTextValue(n[1] || "yes");
        return;
      }
      if (q) {
        mode = "q";
        question = q[1];
        return;
      }
      if (a) {
        mode = "a";
        answer = a[1];
        return;
      }
      if (!question && numbered) {
        mode = "q";
        question = numbered[1];
        return;
      }
      if (mode === "a") answer = answer ? answer + " " + line : line;
      else if (question) {
        mode = "a";
        answer = line;
      } else {
        question = line;
        mode = "q";
      }
    });
    const item = cleanQuestion(question, answer, needs);
    if (item) out.push(item);
  });
  return out;
}

export function textFromDocumentXml(xml) {
  return String(xml || "").split(/<\/w:p>/i).map((para) => {
    const bits = [];
    const re = /<w:t[^>]*>([^<]*)<\/w:t>/gi;
    let match = re.exec(para);
    while (match) {
      bits.push(decodeXml(match[1]));
      match = re.exec(para);
    }
    return bits.join("");
  }).map((line) => line.trim()).filter(Boolean).join("\n");
}

function findZipEntry(bytes, wanted) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  while (offset + 30 <= bytes.length) {
    if (view.getUint32(offset, true) !== 0x04034b50) break;
    const flags = view.getUint16(offset + 6, true);
    const method = view.getUint16(offset + 8, true);
    const compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const name = new TextDecoder().decode(bytes.subarray(nameStart, nameStart + nameLen));
    const dataStart = nameStart + nameLen + extraLen;
    if (flags & 0x8) {
      throw new Error("That Word file is saved in a way this app cannot read. Save it again from Word or upload a CSV.");
    }
    const data = bytes.subarray(dataStart, dataStart + compSize);
    if (name === wanted) return { method, data };
    offset = dataStart + compSize;
  }
  return null;
}

export async function textFromDocx(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const entry = findZipEntry(bytes, "word/document.xml");
  if (!entry) throw new Error("Could not find the document text in that Word file.");
  let xml = "";
  if (entry.method === 0) xml = new TextDecoder().decode(entry.data);
  else if (entry.method === 8) {
    if (typeof DecompressionStream !== "function") {
      throw new Error("This browser cannot open Word files. Upload a CSV or text file instead.");
    }
    const stream = new Blob([entry.data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    xml = await new Response(stream).text();
  } else {
    throw new Error("That Word file uses a compression this app cannot read. Upload a CSV or text file instead.");
  }
  return textFromDocumentXml(xml);
}

export async function parseCertUpload(fileName, bufferOrText) {
  const name = String(fileName || "").toLowerCase();
  if (name.endsWith(".csv")) return parseCertCsv(typeof bufferOrText === "string" ? bufferOrText : new TextDecoder().decode(bufferOrText));
  if (name.endsWith(".docx")) return parseCertText(await textFromDocx(bufferOrText));
  return parseCertText(typeof bufferOrText === "string" ? bufferOrText : new TextDecoder().decode(bufferOrText));
}
