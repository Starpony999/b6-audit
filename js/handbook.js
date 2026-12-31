import { isAdmin } from "./roles.js";
import { handbookBrandsFor } from "./menu.js";

export const HANDBOOK_ACCOUNT = "noreply.b6ranch@gmail.com";
export const HANDBOOK_MAX_BYTES = 20 * 1024 * 1024;

const BRAND_LABEL = { ranch: "Pizza Ranch", ziggis: "Ziggi's" };

let handbookPaint = 0;
let handbookBlobUrl = "";

function revokeHandbookBlob() {
  if (!handbookBlobUrl) return;
  try { URL.revokeObjectURL(handbookBlobUrl); } catch (err) {}
  handbookBlobUrl = "";
}

function removeHandbookView(root) {
  revokeHandbookBlob();
  [".handbook-viewer", ".handbook-meta", ".handbook-open", ".handbook-pages"].forEach((sel) => {
    Array.from(root.querySelectorAll(sel)).forEach((node) => node.remove());
  });
}

function clear(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

function brandName(brand) {
  return BRAND_LABEL[brand] || brand;
}

export function handbookStatusFrom(data) {
  const src = data && data.handbook ? data.handbook : data;
  return {
    ranch: (src && src.ranch) || { ready: false },
    ziggis: (src && src.ziggis) || { ready: false },
  };
}

export function renderHandbookSettingsCard(user, ctx) {
  if (!user || !isAdmin(user) || (ctx && ctx.viewingAs)) return null;
  const card = document.createElement("section");
  card.className = "card";
  card.id = "settings-handbook";
  const title = document.createElement("h2");
  title.textContent = "Employee Handbook";
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "Set the current handbook for each brand. Paste a Google Drive link to a PDF or Google Doc, or upload a PDF. Staff see the file in the app. They do not need Drive access, and the file is not made public.";
  card.append(title, note);
  ["ranch", "ziggis"].forEach((brand) => {
    card.appendChild(handbookBrandForm(brand, ctx));
  });
  loadHandbookSettings(card, ctx);
  return card;
}

function handbookBrandForm(brand, ctx) {
  const box = document.createElement("div");
  box.className = "handbook-settings-brand";
  box.setAttribute("data-handbook-brand", brand);
  const heading = document.createElement("h3");
  heading.textContent = brandName(brand);
  const current = document.createElement("p");
  current.className = "muted handbook-current";
  current.textContent = "Loading current handbook…";
  const label = document.createElement("label");
  label.textContent = "Version label";
  const labelInput = document.createElement("input");
  labelInput.type = "text";
  labelInput.id = "handbookLabel-" + brand;
  labelInput.placeholder = brand === "ranch" ? "Pizza Ranch Team Member Handbook v2.6" : "Ziggi's Employee Handbook Missouri v2.1";
  const dateLabel = document.createElement("label");
  dateLabel.textContent = "Effective date";
  const dateInput = document.createElement("input");
  dateInput.type = "date";
  dateInput.id = "handbookDate-" + brand;
  const linkLabel = document.createElement("label");
  linkLabel.textContent = "Google Drive link";
  const linkInput = document.createElement("input");
  linkInput.type = "url";
  linkInput.id = "handbookLink-" + brand;
  linkInput.placeholder = "https://drive.google.com/file/d/…";
  const fileLabel = document.createElement("label");
  fileLabel.textContent = "Or upload a PDF";
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "application/pdf,.pdf";
  fileInput.id = "handbookFile-" + brand;
  const save = document.createElement("button");
  save.type = "button";
  save.textContent = "Save " + brandName(brand) + " handbook";
  const status = document.createElement("p");
  status.className = "muted";
  status.setAttribute("role", "status");
  save.addEventListener("click", () => saveHandbookBrand(brand, box, ctx));
  box.append(heading, current, label, labelInput, dateLabel, dateInput, linkLabel, linkInput, fileLabel, fileInput, save, status);
  return box;
}

async function loadHandbookSettings(card, ctx) {
  if (!ctx || typeof ctx.api !== "function") return;
  try {
    const data = await ctx.api("getHandbookSettings", {});
    ["ranch", "ziggis"].forEach((brand) => {
      const box = card.querySelector('[data-handbook-brand="' + brand + '"]');
      if (!box) return;
      const current = box.querySelector(".handbook-current");
      const info = data && data[brand];
      if (info && info.ready) {
        current.textContent = (info.label || brandName(brand)) + (info.effectiveDate ? " · Effective " + info.effectiveDate : "");
        const labelInput = box.querySelector("#handbookLabel-" + brand);
        const dateInput = box.querySelector("#handbookDate-" + brand);
        if (labelInput && info.label) labelInput.value = info.label;
        if (dateInput && info.effectiveDate) dateInput.value = info.effectiveDate;
      } else {
        current.textContent = "No handbook is set for this brand yet.";
      }
    });
  } catch (err) {
    card.querySelectorAll(".handbook-current").forEach((node) => {
      node.textContent = (err && err.message) || "Could not load handbook settings.";
    });
  }
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      const comma = text.indexOf(",");
      resolve(comma === -1 ? text : text.slice(comma + 1));
    };
    reader.onerror = () => reject(new Error("Could not read that PDF."));
    reader.readAsDataURL(file);
  });
}

async function saveHandbookBrand(brand, box, ctx) {
  const status = box.querySelector("[role=status]");
  const label = (box.querySelector("#handbookLabel-" + brand) || {}).value || "";
  const effectiveDate = (box.querySelector("#handbookDate-" + brand) || {}).value || "";
  const driveLink = (box.querySelector("#handbookLink-" + brand) || {}).value || "";
  const fileInput = box.querySelector("#handbookFile-" + brand);
  const file = fileInput && fileInput.files && fileInput.files[0];
  if (status) {
    status.className = "muted";
    status.textContent = "Saving…";
  }
  try {
    let result;
    if (file) {
      if (file.size > HANDBOOK_MAX_BYTES) throw new Error("That PDF is larger than 20 MB.");
      result = await uploadHandbookPdf(ctx.api, { brand, label, effectiveDate, file });
    } else {
      result = await ctx.api("setHandbook", { brand, label, effectiveDate, driveLink });
    }
    if (status) {
      status.className = "muted";
      status.textContent = "Saved. Staff see this version now.";
    }
    if (ctx.onHandbookSaved) ctx.onHandbookSaved(result);
    const current = box.querySelector(".handbook-current");
    if (current && result && result[brand]) {
      current.textContent = (result[brand].label || brandName(brand)) + (result[brand].effectiveDate ? " · Effective " + result[brand].effectiveDate : "");
    }
  } catch (err) {
    if (status) {
      status.className = "error";
      status.textContent = (err && err.message) || "Could not save that handbook.";
    }
  }
}

async function uploadHandbookPdf(api, spec) {
  const started = await api("startHandbookUpload", {
    brand: spec.brand,
    fileName: spec.file.name || "handbook.pdf",
    size: spec.file.size,
    label: spec.label,
    effectiveDate: spec.effectiveDate,
  });
  const chunkSize = Number(started && started.chunkSize) || 3 * 1024 * 1024;
  const uploadId = started.uploadId;
  try {
    let offset = 0;
    let index = 0;
    while (offset < spec.file.size) {
      const slice = spec.file.slice(offset, offset + chunkSize);
      const data = await fileToBase64(slice);
      let lastError = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          await api("uploadHandbookChunk", { uploadId, index, data });
          lastError = null;
          break;
        } catch (err) {
          lastError = err;
        }
      }
      if (lastError) throw lastError;
      offset += chunkSize;
      index += 1;
    }
    return await api("finishHandbookUpload", {
      uploadId,
      brand: spec.brand,
      label: spec.label,
      effectiveDate: spec.effectiveDate,
    });
  } catch (err) {
    try { await api("abortHandbookUpload", { uploadId }); } catch (abortErr) {}
    throw err;
  }
}

function bytesFromBase64(text) {
  const raw = atob(String(text || ""));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

export async function fetchHandbookPdf(api, brand) {
  const meta = await api("getHandbookFile", { brand, metaOnly: true });
  const size = Number(meta && meta.size) || 0;
  const chunk = Number(meta && meta.chunkSize) || 4 * 1024 * 1024;
  const versionId = meta && meta.versionId;
  const parts = [];
  let offset = 0;
  while (offset < size) {
    const piece = await api("getHandbookFile", { brand, offset, length: chunk, versionId });
    if (piece && piece.versionId && versionId && piece.versionId !== versionId) {
      throw new Error("The handbook was updated. Open it again.");
    }
    parts.push(bytesFromBase64(piece && piece.data));
    offset += chunk;
  }
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const bytes = new Uint8Array(total);
  let at = 0;
  parts.forEach((part) => {
    bytes.set(part, at);
    at += part.length;
  });
  return { meta, blob: new Blob([bytes], { type: "application/pdf" }) };
}

export async function renderHandbookPage(root, ctx) {
  if (!root) return;
  handbookPaint += 1;
  revokeHandbookBlob();
  clear(root);
  const user = ctx && ctx.user;
  const stores = (ctx && ctx.stores) || [];
  const heading = document.createElement("h1");
  heading.textContent = "Employee Handbook";
  root.appendChild(heading);
  if (!user) {
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent = "Sign in to open the handbook.";
    root.appendChild(note);
    return;
  }
  let status = handbookStatusFrom(user);
  try {
    status = handbookStatusFrom(await ctx.api("getHandbookStatus", {}));
  } catch (err) {
    const note = document.createElement("p");
    note.className = "error";
    note.textContent = (err && err.message) || "Could not load the handbook.";
    root.appendChild(note);
    return;
  }
  const brands = handbookBrandsFor(user, stores).filter((brand) => isAdmin(user) || (status[brand] && status[brand].ready));
  if (!brands.length) {
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent = isAdmin(user)
      ? "No handbook is set yet. Open Settings, Employee Handbook to add one."
      : "Your handbook is not available yet.";
    root.appendChild(note);
    if (isAdmin(user)) {
      const link = document.createElement("a");
      link.className = "button";
      link.href = "#/settings/handbook";
      link.setAttribute("data-nav", "settings");
      link.textContent = "Open Employee Handbook";
      root.appendChild(link);
    }
    return;
  }
  let brand = brands[0];
  if (brands.length > 1) {
    const pick = document.createElement("p");
    pick.className = "handbook-brand-pick";
    brands.forEach((id) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = id === brand ? "" : "secondary";
      button.textContent = brandName(id);
      button.addEventListener("click", () => {
        brand = id;
        paintHandbookViewer(root, ctx, status, brand, brands);
      });
      pick.appendChild(button);
    });
    root.appendChild(pick);
  }
  await paintHandbookViewer(root, ctx, status, brand, brands);
}

async function paintHandbookViewer(root, ctx, status, brand, brands) {
  const gen = ++handbookPaint;
  removeHandbookView(root);
  const info = status[brand] || {};
  const meta = document.createElement("p");
  meta.className = "handbook-meta";
  meta.textContent = info.ready
    ? ((info.label || brandName(brand)) + (info.effectiveDate ? " · Effective " + info.effectiveDate : ""))
    : "No handbook is set for " + brandName(brand) + " yet.";
  root.appendChild(meta);
  if (!info.ready) {
    if (isAdmin(ctx.user)) {
      const link = document.createElement("a");
      link.className = "button handbook-open";
      link.href = "#/settings/handbook";
      link.setAttribute("data-nav", "settings");
      link.textContent = "Set this handbook in Settings";
      root.appendChild(link);
    }
    return;
  }
  const open = document.createElement("a");
  open.className = "button handbook-open";
  open.href = "#";
  open.textContent = "Open full handbook";
  root.appendChild(open);
  const pages = document.createElement("div");
  pages.className = "handbook-pages";
  root.appendChild(pages);
  try {
    const file = await fetchHandbookPdf(ctx.api, brand);
    if (gen !== handbookPaint) return;
    const url = URL.createObjectURL(file.blob);
    if (gen !== handbookPaint) {
      URL.revokeObjectURL(url);
      return;
    }
    handbookBlobUrl = url;
    open.href = url;
    open.target = "_blank";
    open.rel = "noopener";
    await renderHandbookPages(pages, file.blob, () => gen === handbookPaint);
  } catch (err) {
    if (gen !== handbookPaint) return;
    meta.className = "error handbook-meta";
    meta.textContent = (err && err.message) || "Could not open the handbook.";
    pages.remove();
  }
  void brands;
}

function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
    script.onload = () => {
      if (!window.pdfjsLib) {
        reject(new Error("Could not load the handbook viewer."));
        return;
      }
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      resolve(window.pdfjsLib);
    };
    script.onerror = () => reject(new Error("Could not load the handbook viewer."));
    document.head.appendChild(script);
  });
}

async function renderHandbookPages(root, blob, stillCurrent) {
  const current = typeof stillCurrent === "function" ? stillCurrent : () => true;
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "Loading pages…";
  root.appendChild(note);
  try {
    const pdfjs = await loadPdfJs();
    if (!current()) return;
    const data = new Uint8Array(await blob.arrayBuffer());
    if (!current()) return;
    const pdf = await pdfjs.getDocument({ data }).promise;
    if (!current()) return;
    note.remove();
    for (let number = 1; number <= pdf.numPages; number += 1) {
      if (!current()) return;
      const page = await pdf.getPage(number);
      if (!current()) return;
      const viewport = page.getViewport({ scale: 1.2 });
      const canvas = document.createElement("canvas");
      canvas.className = "handbook-page";
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.setAttribute("aria-label", "Page " + number);
      root.appendChild(canvas);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    }
  } catch (err) {
    if (!current()) return;
    note.textContent = "Use Open full handbook to read every page.";
  }
}
