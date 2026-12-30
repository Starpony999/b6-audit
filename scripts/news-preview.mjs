// Local stand-in for the Apps Script web app so News and request to-dos can be
// clicked through on this computer. It does not talk to Google or the live sheet.
//
//   node scripts/news-preview.mjs
//   open http://127.0.0.1:4174/#/login
//   email preview@b6.example  password preview-pass

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHarness } from "../tests/gas-harness.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.PORT || 4174);
const h = createHarness();

function sample(name) {
  return fs.readFileSync(path.join(root, "tests/fixtures/email-samples", name), "utf8");
}

function seed() {
  h.context.B6_TEST_NOW = "2026-12-29T18:00:00.000Z";
  const admin = h.call({
    action: "bootstrapAdmin",
    name: "Preview Admin",
    email: "preview@b6.example",
    password: "preview-pass",
    passwordConfirm: "preview-pass",
    bootstrapSecret: "setup-phrase-for-tests-only",
    store: "ALL",
  });
  if (!admin.ok) throw new Error(admin.message || "preview admin failed");
  h.call({
    action: "addUser",
    token: admin.token,
    name: "Riley Manager",
    email: "riley@b6.example",
    password: "preview-pass",
    mustChangePassword: false,
    role: "manager",
    store: "CPR",
  });
  h.context.ingestEmailPayloadForTests_({
    id: "preview-donation",
    from: "Pizza Ranch Admin <no-reply@mailgun.clickrain.net>",
    to: "Cottleville@pizzaranch.com",
    subject: "Donation / Sponsorship Request Form Submission",
    html: sample("donation-form.html"),
    date: "2026-12-29T18:00:00.000Z",
    receivedKey: "2026-12-29",
  });
  h.context.ingestEmailPayloadForTests_({
    id: "preview-pr-news",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    to: "wentzville@pizzaranch.com",
    subject: "Pizza Ranch News 12-28-2026",
    html: sample("pizza-ranch-news-2026-12-28.html"),
    receivedKey: "2026-12-28",
  });
  h.context.ingestEmailPayloadForTests_({
    id: "preview-pr-news-cpr",
    from: "andreas-pizzaranch.com@shared1.ccsend.com",
    to: "Cottleville@pizzaranch.com",
    subject: "Pizza Ranch News 12-28-2026",
    html: sample("pizza-ranch-news-2026-12-28.html"),
    receivedKey: "2026-12-28",
  });
  h.context.ingestEmailPayloadForTests_({
    id: "preview-zig-news",
    from: "hqcommunication@ziggiscoffee.com",
    subject: "Weekly Buzz - 12/28/2026",
    html: sample("ziggis-weekly-buzz-2026-12-28.html"),
    receivedKey: "2026-12-28",
  });
  h.call({ action: "me", token: admin.token });
  const manager = h.call({ action: "login", email: "riley@b6.example", password: "preview-pass" });
  if (manager.ok) h.call({ action: "me", token: manager.token });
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
  const boot = `<script>try{localStorage.setItem("b6audit.previewScript",location.origin+"/exec");localStorage.setItem("b6audit.activeCompany","ranch");}catch(e){}</script>`;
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
  console.log("News preview at http://127.0.0.1:" + port + "/#/login");
  console.log("Sign in as preview@b6.example / preview-pass");
});
