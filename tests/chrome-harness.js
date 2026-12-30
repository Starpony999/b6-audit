// Shared headless Chrome launcher for browser tests.
// DevTools calls used to wait forever, and a failed startup left Chrome
// running, which kept `node --test` alive until the Actions job was cancelled.
import { spawn } from "node:child_process";
import fs from "node:fs";

export const chromePath = ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium"].find((p) => fs.existsSync(p));

const START_MS = 45000;
const PAGE_TRIES = 50;
const CDP_MS = 15000;

// node --test runs files in parallel. Several Chromes starting together on the
// Actions runner often miss the DevTools URL before the startup wait ends.
let launchChain = Promise.resolve();
function withChromeLaunch(start) {
  const run = launchChain.then(start, start);
  launchChain = run.then(() => {}, () => {});
  return run;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function killChrome(chrome) {
  if (!chrome || !chrome.pid) return;
  try { process.kill(-chrome.pid, "SIGKILL"); } catch (err) {
    try { chrome.kill("SIGKILL"); } catch (killErr) {}
  }
}

export function closeServer(server) {
  if (!server) return;
  try { if (typeof server.closeAllConnections === "function") server.closeAllConnections(); } catch (err) {}
  try { server.close(); } catch (err) {}
}

function waitForWsUrl(chrome) {
  return new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => {
      const detail = buf.trim().split("\n").slice(-4).join(" ");
      reject(new Error("chrome did not start" + (detail ? ": " + detail : "")));
    }, START_MS);
    chrome.stderr.on("data", (chunk) => {
      buf += chunk;
      const match = buf.match(/listening on (ws:\S+)/);
      if (!match) return;
      clearTimeout(timer);
      resolve(match[1]);
    });
    chrome.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    chrome.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error("chrome exited before DevTools started (" + code + ")"));
    });
  });
}

async function waitForPageTarget(wsUrl) {
  const listUrl = wsUrl.replace("ws://", "http://").replace(/\/devtools.*/, "/json/list");
  for (let i = 0; i < PAGE_TRIES; i++) {
    try {
      const list = await (await fetch(listUrl)).json();
      const page = list.find((target) => target.type === "page" && target.webSocketDebuggerUrl);
      if (page) return page;
    } catch (err) {}
    await delay(100);
  }
  throw new Error("chrome page target not found");
}

function openSocket(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      try { ws.close(); } catch (err) {}
      reject(new Error("chrome DevTools socket timed out"));
    }, START_MS);
    timer.unref();
    ws.addEventListener("open", () => {
      clearTimeout(timer);
      resolve(ws);
    });
    ws.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new Error("chrome DevTools socket failed"));
    });
  });
}

function attachCdp(ws) {
  let nextId = 0;
  const waiting = new Map();
  const failAll = (err) => {
    waiting.forEach((pending) => {
      clearTimeout(pending.timer);
      pending.reject(err);
    });
    waiting.clear();
  };
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (!message.id || !waiting.has(message.id)) return;
    const pending = waiting.get(message.id);
    waiting.delete(message.id);
    clearTimeout(pending.timer);
    if (message.error) pending.reject(new Error(message.error.message || "CDP call failed"));
    else pending.resolve(message.result);
  });
  ws.addEventListener("close", () => failAll(new Error("chrome DevTools connection closed")));
  return (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => {
      waiting.delete(id);
      reject(new Error("CDP " + method + " timed out"));
    }, CDP_MS);
    waiting.set(id, { resolve, reject, timer });
    try {
      ws.send(JSON.stringify({ id, method, params }));
    } catch (err) {
      clearTimeout(timer);
      waiting.delete(id);
      reject(err);
    }
  });
}

async function openChromePageNow(dirPrefix) {
  if (!chromePath) throw new Error("Chrome is not installed");
  const dir = "/tmp/" + String(dirPrefix || "b6-chrome") + "-" + process.pid + "-" + Math.random().toString(36).slice(2);
  const chrome = spawn(chromePath, [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-first-run",
    "--disable-extensions",
    "--remote-debugging-port=0",
    "--user-data-dir=" + dir,
    "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"], detached: true });

  const close = () => {
    try { if (chrome.stderr) chrome.stderr.destroy(); } catch (err) {}
    killChrome(chrome);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {}
  };

  try {
    const wsUrl = await waitForWsUrl(chrome);
    const page = await waitForPageTarget(wsUrl);
    const ws = await openSocket(page.webSocketDebuggerUrl);
    const cdp = attachCdp(ws);
    return {
      chrome,
      ws,
      cdp,
      close: () => {
        try { ws.close(); } catch (err) {}
        close();
      },
    };
  } catch (err) {
    close();
    throw err;
  }
}

export async function openChromePage(dirPrefix) {
  try {
    return await withChromeLaunch(() => openChromePageNow(dirPrefix));
  } catch (err) {
    return withChromeLaunch(() => openChromePageNow(dirPrefix));
  }
}
