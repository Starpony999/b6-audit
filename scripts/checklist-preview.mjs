// Local stand-in for the Apps Script web app so Checklists can be clicked
// through on this computer. It does not talk to Google or the live sheet.
//
//   node scripts/checklist-preview.mjs
//   open http://127.0.0.1:4173/#/login
//   email preview@b6.example  password preview-pass

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHarness } from "../tests/gas-harness.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.PORT || 4173);
const h = createHarness();

function seed() {
  h.context.B6_TEST_NOW = "2026-12-14T19:30:00.000Z";
  const admin = h.call({
    action: "bootstrapAdmin",
    name: "Preview Admin",
    email: "preview@b6.example",
    password: "preview-pass",
    passwordConfirm: "preview-pass",
    bootstrapSecret: "setup-phrase-for-tests-only",
  });
  if (!admin.ok) throw new Error(admin.message || "preview admin failed");
  const templates = h.call({ action: "listLogTemplates", token: admin.token });
  const bySeed = {};
  (templates.templates || []).forEach((item) => { bySeed[item.seedKey] = item; });
  const opening = h.call({
    action: "getLogForm",
    token: admin.token,
    templateId: bySeed["ranch-opening"].templateId,
    store: "WPR",
    dayKey: "2026-12-14",
    slotKey: "daily",
  });
  h.call({
    action: "submitLog",
    token: admin.token,
    templateId: bySeed["ranch-opening"].templateId,
    store: "WPR",
    dayKey: "2026-12-14",
    slotKey: "daily",
    answers: opening.items.map((item) => ({ itemId: item.itemId, checked: true })),
  });
  const temps = h.call({
    action: "openLog",
    token: admin.token,
    templateId: bySeed["ranch-temps"].templateId,
    store: "WPR",
  });
  const tempForm = h.call({
    action: "getLogForm",
    token: admin.token,
    templateId: bySeed["ranch-temps"].templateId,
    store: "WPR",
    dayKey: temps.occurrence.dayKey,
    slotKey: temps.occurrence.slotKey,
  });
  const tempSaved = h.call({
    action: "submitLog",
    token: admin.token,
    templateId: bySeed["ranch-temps"].templateId,
    store: "WPR",
    dayKey: temps.occurrence.dayKey,
    slotKey: temps.occurrence.slotKey,
    answers: tempForm.items.map((item) => {
      if (item.label === "Pizza hot hold") {
        return { itemId: item.itemId, reading: 120, correctiveNote: "Reheated and stirred the pan", recheckReading: 128 };
      }
      if (item.maxF != null && item.minF == null) return { itemId: item.itemId, reading: 38 };
      return { itemId: item.itemId, reading: 150 };
    }),
  });
  if (!tempSaved.ok) throw new Error(tempSaved.message || "temp seed failed");
  const wasteForm = h.call({
    action: "getLogForm",
    token: admin.token,
    templateId: bySeed["ranch-waste"].templateId,
    store: "WPR",
    dayKey: "2026-12-14",
    slotKey: "daily",
  });
  const wasteSaved = h.call({
    action: "submitLog",
    token: admin.token,
    templateId: bySeed["ranch-waste"].templateId,
    store: "WPR",
    dayKey: "2026-12-14",
    slotKey: "daily",
    answers: wasteForm.items.map((item) => ({
      itemId: item.itemId,
      quantity: item.label === "Pizza" ? 4 : item.label === "Salad bar" ? 1.5 : 0,
      reason: item.label === "Pizza" ? "Over-prep" : item.label === "Salad bar" ? "Expired / spoiled" : "",
    })),
  });
  if (!wasteSaved.ok) throw new Error(wasteSaved.message || "waste seed failed");
  h.context.B6_TEST_NOW = "2026-12-15T22:30:00.000Z";
  h.emails.length = 0;
}

seed();

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
  ".json": "application/json",
};

function inject(html) {
  const boot = `<script>try{localStorage.setItem("b6audit.previewScript",location.origin+"/exec");localStorage.setItem("b6audit.activeCompany","ranch");localStorage.setItem("b6audit.activeStore","WPR");localStorage.setItem("b6audit.homeStore.preview@b6.example","WPR");}catch(e){}</script>`;
  return html.replace("<head>", "<head>" + boot);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1:" + port);
  if (req.method === "POST" && url.pathname === "/exec") {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const out = h.context.doPost({ postData: { contents: Buffer.concat(chunks).toString("utf8") } });
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(out.getContent());
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, message: err.message || "preview failed" }));
      }
    });
    return;
  }
  let filePath = path.normalize(path.join(root, decodeURIComponent(url.pathname)));
  if (!filePath.startsWith(root)) {
    res.writeHead(403);
    res.end("no");
    return;
  }
  if (url.pathname === "/" || url.pathname.endsWith("/")) filePath = path.join(root, "index.html");
  fs.readFile(filePath, (err, buf) => {
    if (err) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream" });
    if (ext === ".html") res.end(inject(buf.toString("utf8")));
    else res.end(buf);
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log("Checklist preview at http://127.0.0.1:" + port + "/#/login");
  console.log("Sign in as preview@b6.example / preview-pass");
});
