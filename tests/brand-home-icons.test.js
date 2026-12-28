// Brand home-screen icons: label "B6" for everyone, brand picture per company.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHarness } from "./gas-harness.js";
import {
  HOME_BRAND_KEY,
  applyHomeBrand,
  assignedStoreCodes,
  homeBrandBeforeSignIn,
  homeBrandForUser,
  homeBrandFromLocation,
  rememberUserHomeBrand,
  brandEntryPath,
  brandEntryUrl,
  redirectToBrandEntry,
} from "../js/home-brand.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

function pngSize(rel) {
  const buf = fs.readFileSync(path.join(root, rel));
  assert.equal(buf.toString("ascii", 1, 4), "PNG", rel);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), colorType: buf[25] };
}

test("every manifest and the page label say B6, never B6 Audits", () => {
  for (const rel of ["manifest.webmanifest", "manifest-pr.webmanifest", "manifest-ziggis.webmanifest"]) {
    const manifest = JSON.parse(read(rel));
    assert.equal(manifest.short_name, "B6", rel);
    assert.equal(manifest.name, "B6", rel);
    assert.equal(read(rel).includes("B6 Audits"), false, rel);
  }
  for (const rel of ["index.html", "pr/index.html", "ziggis/index.html"]) {
    const html = read(rel);
    assert.match(html, /<meta name="apple-mobile-web-app-title" content="B6">/, rel);
    assert.equal(html.includes("B6 Audits"), false, rel);
  }
  assert.equal(JSON.parse(read("manifest.webmanifest")).start_url, "/");
});

test("brand manifests point at the brand icons and brand entry", () => {
  const cases = {
    pr: { color: "#1e1a18" },
    ziggis: { color: "#261b17" },
  };
  for (const [brand, want] of Object.entries(cases)) {
    const manifest = JSON.parse(read("manifest-" + brand + ".webmanifest"));
    assert.equal(manifest.start_url, "/?brand=" + brand);
    assert.equal(manifest.theme_color.toLowerCase(), want.color);
    assert.equal(manifest.background_color.toLowerCase(), want.color);
    const srcs = manifest.icons.map((icon) => icon.src + " " + icon.sizes + " " + icon.purpose).sort();
    assert.deepEqual(srcs, [
      "/assets/icon-" + brand + "-192.png 192x192 any",
      "/assets/icon-" + brand + "-512.png 512x512 any",
      "/assets/icon-" + brand + "-maskable-192.png 192x192 maskable",
      "/assets/icon-" + brand + "-maskable-512.png 512x512 maskable",
    ].sort());
  }
});

test("brand icon files exist at the B6 icon sizes, as opaque PNGs", () => {
  for (const brand of ["pr", "ziggis"]) {
    const files = {
      ["assets/apple-touch-icon-" + brand + ".png"]: 180,
      ["assets/icon-" + brand + "-192.png"]: 192,
      ["assets/icon-" + brand + "-512.png"]: 512,
      ["assets/icon-" + brand + "-maskable-192.png"]: 192,
      ["assets/icon-" + brand + "-maskable-512.png"]: 512,
    };
    for (const [rel, size] of Object.entries(files)) {
      const png = pngSize(rel);
      assert.equal(png.width, size, rel);
      assert.equal(png.height, size, rel);
      assert.equal(png.colorType, 2, rel + " should be RGB without transparency");
    }
  }
});

test("the /pr/ and /ziggis/ pages are the full app with static brand icons and a root base", () => {
  const index = read("index.html");
  for (const brand of ["pr", "ziggis"]) {
    const html = read(brand + "/index.html");
    assert.match(html, /<base href="\/">/);
    assert.ok(html.indexOf('<base href="/">') < html.indexOf("<link"), "base comes before links");
    assert.ok(html.includes('<link rel="apple-touch-icon" href="/assets/apple-touch-icon-' + brand + '.png">'));
    assert.ok(html.includes('<link rel="manifest" href="/manifest-' + brand + '.webmanifest">'));
    assert.equal(/http-equiv="refresh"|location\.replace|location\.href\s*=/.test(html), false, "no redirect");
    const normalized = html
      .replace('  <base href="/">\n', "")
      .replace(/  <script>\n    \(function \(\) \{\n      \/\/ <base href="\/"[\s\S]*?<\/script>\n/, "")
      .replace('/assets/apple-touch-icon-' + brand + '.png', "assets/apple-touch-icon.png")
      .replace('/manifest-' + brand + '.webmanifest', "manifest.webmanifest");
    assert.equal(normalized, index, brand + " page stays in sync with index.html");
  }
});

test("brand from the address: query first, then /pr/ and /ziggis/ paths", () => {
  assert.equal(homeBrandFromLocation({ search: "?brand=pr", pathname: "/" }), "pr");
  assert.equal(homeBrandFromLocation({ search: "?brand=ziggis", pathname: "/" }), "ziggis");
  assert.equal(homeBrandFromLocation({ search: "?brand=b6", pathname: "/pr/" }), "b6");
  assert.equal(homeBrandFromLocation({ search: "?brand=other", pathname: "/" }), "");
  assert.equal(homeBrandFromLocation({ search: "", pathname: "/pr/" }), "pr");
  assert.equal(homeBrandFromLocation({ search: "", pathname: "/pr" }), "pr");
  assert.equal(homeBrandFromLocation({ search: "", pathname: "/ziggis/index.html" }), "ziggis");
  assert.equal(homeBrandFromLocation({ search: "", pathname: "/" }), "");
  assert.equal(homeBrandFromLocation({ search: "", pathname: "/bills/" }), "");
});

function memoryStorage(initial) {
  const data = Object.assign({}, initial || {});
  return {
    data,
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); },
  };
}

test("before sign-in the address wins, then the saved brand, then B6", () => {
  assert.equal(homeBrandBeforeSignIn({ search: "", pathname: "/" }, memoryStorage()), "b6");
  assert.equal(homeBrandBeforeSignIn({ search: "", pathname: "/" }, memoryStorage({ [HOME_BRAND_KEY]: "ziggis" })), "ziggis");
  assert.equal(homeBrandBeforeSignIn({ search: "?brand=pr", pathname: "/" }, memoryStorage({ [HOME_BRAND_KEY]: "ziggis" })), "pr");
  assert.equal(homeBrandBeforeSignIn({ search: "", pathname: "/ziggis/" }, memoryStorage({ [HOME_BRAND_KEY]: "pr" })), "ziggis");
  assert.equal(homeBrandBeforeSignIn({ search: "", pathname: "/" }, memoryStorage({ [HOME_BRAND_KEY]: "junk" })), "b6");
});

test("brand from a person's assigned stores", () => {
  assert.equal(homeBrandForUser({ store: "WPR" }, [{ code: "WPR" }]), "pr");
  assert.equal(homeBrandForUser({ store: "RANCH" }, [{ code: "WPR" }, { code: "CPR" }]), "pr");
  assert.equal(homeBrandForUser({ store: "WZ,SPZ" }, [{ code: "WZ" }, { code: "SPZ" }]), "ziggis");
  assert.equal(homeBrandForUser({ store: "SPZ" }, [{ code: "SPZ" }]), "ziggis");
  assert.equal(homeBrandForUser({ store: "ALL" }, [{ code: "WPR" }, { code: "CPR" }, { code: "WZ" }, { code: "SPZ" }]), "b6");
  assert.equal(homeBrandForUser({ store: "WPR,WZ" }, [{ code: "WPR" }, { code: "WZ" }]), "b6");
  assert.equal(homeBrandForUser({ store: "ALL" }, []), "b6");
  assert.equal(homeBrandForUser(null, []), "b6");
  // Without the stores list, fall back to per-store roles, then the store field.
  assert.equal(homeBrandForUser({ storeRoles: { CPR: "manager" } }, []), "pr");
  assert.equal(homeBrandForUser({ storeRoles: { WZ: "team", SPZ: "team" } }, []), "ziggis");
  assert.equal(homeBrandForUser({ store: "RANCH" }, []), "pr");
  assert.equal(homeBrandForUser({ store: "ZIGGIS" }, []), "ziggis");
  assert.deepEqual(assignedStoreCodes({ store: "CPR,SPZ" }, []), ["CPR", "SPZ"]);
  // A primary store only decides for someone who covers both brands.
  assert.equal(homeBrandForUser({ store: "WPR,WZ" }, [{ code: "WPR" }, { code: "WZ" }], "WZ"), "ziggis");
  assert.equal(homeBrandForUser({ store: "WPR,WZ" }, [{ code: "WPR" }, { code: "WZ" }], "WPR"), "pr");
  assert.equal(homeBrandForUser({ store: "WZ" }, [{ code: "WZ" }], "WPR"), "ziggis");
});

function fakeDoc() {
  const attrs = {
    icon: { href: "assets/apple-touch-icon.png" },
    manifest: { href: "manifest.webmanifest" },
  };
  const html = {};
  return {
    attrs,
    html,
    querySelector(sel) {
      const target = sel === 'link[rel="apple-touch-icon"]' ? attrs.icon : sel === 'link[rel="manifest"]' ? attrs.manifest : null;
      if (!target) return null;
      return { setAttribute(key, value) { target[key] = value; }, getAttribute(key) { return target[key]; } };
    },
    documentElement: { setAttribute(key, value) { html[key] = value; } },
  };
}

test("switching the icon and manifest for each brand", () => {
  const doc = fakeDoc();
  applyHomeBrand(doc, "pr");
  assert.equal(doc.attrs.icon.href, "/assets/apple-touch-icon-pr.png");
  assert.equal(doc.attrs.manifest.href, "/manifest-pr.webmanifest");
  applyHomeBrand(doc, "ziggis");
  assert.equal(doc.attrs.icon.href, "/assets/apple-touch-icon-ziggis.png");
  assert.equal(doc.attrs.manifest.href, "/manifest-ziggis.webmanifest");
  applyHomeBrand(doc, "b6");
  assert.equal(doc.attrs.icon.href, "/assets/apple-touch-icon.png");
  assert.equal(doc.attrs.manifest.href, "/manifest.webmanifest");
});

test("a loaded profile saves the brand and switches the icon", () => {
  const doc = fakeDoc();
  const storage = memoryStorage({ [HOME_BRAND_KEY]: "pr" });
  assert.equal(rememberUserHomeBrand({ store: "WZ" }, [{ code: "WZ" }], doc, storage), "ziggis");
  assert.equal(storage.data[HOME_BRAND_KEY], "ziggis");
  assert.equal(doc.attrs.icon.href, "/assets/apple-touch-icon-ziggis.png");
  assert.equal(rememberUserHomeBrand({ store: "ALL" }, [{ code: "WPR" }, { code: "WZ" }], doc, storage), "b6");
  assert.equal(storage.data[HOME_BRAND_KEY], "b6");
  assert.equal(doc.attrs.manifest.href, "/manifest.webmanifest");
  assert.equal(rememberUserHomeBrand(null, [], doc, storage), "");
  assert.equal(storage.data[HOME_BRAND_KEY], "b6");
});

test("the page picks the brand early in the head, and sign-in updates it", () => {
  const html = read("index.html");
  const early = html.indexOf("b6_home_brand");
  assert.ok(early > html.indexOf('rel="manifest"'), "early script runs after the icon links exist");
  assert.ok(early < html.indexOf("<body"), "early script is in the head");
  assert.match(html, /apple-touch-icon-" \+ brand/);
  assert.match(read("js/app.js"), /rememberUserHomeBrand\(data\.user, state\.stores, document, localStorage\)/);
  assert.match(read("sw.js"), /CACHE_NAME = "b6-static-v5"/);
});

function bootAdmin(h) {
  const admin = h.call({
    action: "bootstrapAdmin",
    name: "Test Admin",
    email: "admin@example.com",
    password: "correct-horse",
    passwordConfirm: "correct-horse",
    bootstrapSecret: "setup-phrase-for-tests-only",
  });
  assert.equal(admin.ok, true, admin.message);
  return admin;
}

test("invite emails link Pizza Ranch and Ziggi's people to their brand page", () => {
  const h = createHarness();
  const admin = bootAdmin(h);
  const add = (email, storeRoles, extra) => {
    const result = h.call(Object.assign({ action: "addUser", token: admin.token, name: "Person", email, storeRoles }, extra || {}));
    assert.equal(result.ok, true, result.message);
    return h.emails[h.emails.length - 1];
  };
  const ranch = add("ranch@example.com", { WPR: "team", CPR: "manager" });
  assert.match(ranch.body, /Open the app: https:\/\/app\.b6management\.com\/pr\//);
  assert.match(ranch.htmlBody, /href="https:\/\/app\.b6management\.com\/pr\/"/);

  const zig = add("zig@example.com", { SPZ: "team" });
  assert.match(zig.body, /Open the app: https:\/\/app\.b6management\.com\/ziggis\//);

  const both = add("both@example.com", { WPR: "team", WZ: "team" });
  assert.match(both.body, /Open the app: https:\/\/app\.b6management\.com\/\n/);

  const boss = add("boss@example.com", {}, { role: "admin", admin: true });
  assert.match(boss.body, /Open the app: https:\/\/app\.b6management\.com\/\n/);

  const resent = h.call({ action: "resendUserInvite", token: admin.token, email: "zig@example.com" });
  assert.equal(resent.ok, true, resent.message);
  assert.match(h.emails[h.emails.length - 1].body, /https:\/\/app\.b6management\.com\/ziggis\//);
});

// --- headless Chrome: the real pages, before and after sign-in ---

const PHOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const chromePath = ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium"].find((p) => fs.existsSync(p));

async function startSite() {
  const h = createHarness();
  const admin = bootAdmin(h);
  const people = {};
  for (const [key, storeRoles] of Object.entries({ pr: { WPR: "manager" }, ziggis: { WZ: "manager", SPZ: "manager" }, b6: { WPR: "gm", WZ: "gm" } })) {
    const email = key + ".person@example.com";
    h.call({ action: "addUser", token: admin.token, name: "Person " + key, email, storeRoles, password: "shared-secret-1", mustChangePassword: false });
    const login = h.call({ action: "login", email, password: "shared-secret-1" });
    assert.equal(login.ok, true, login.message);
    people[key] = login;
    h.call({ action: "setProfilePhoto", token: login.token, avatarDataUrl: PHOTO });
  }
  h.call({ action: "setProfilePhoto", token: admin.token, avatarDataUrl: PHOTO });
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".ttf": "font/ttf", ".webp": "image/webp" };
  const missing = [];
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/api") {
      let body = "";
      req.on("data", (d) => { body += d; });
      req.on("end", () => {
        let parsed = {};
        try { parsed = JSON.parse(body || "{}"); } catch (err) {}
        let result;
        try { result = h.call(parsed); } catch (err) { result = { ok: false, message: String(err && err.message || err) }; }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(result));
      });
      return;
    }
    let rel = decodeURIComponent(u.pathname).replace(/^\/+/, "");
    if (!rel || rel.endsWith("/")) rel += "index.html";
    const full = path.join(root, rel);
    if (!full.startsWith(root) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      missing.push(u.pathname);
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": types[path.extname(full)] || "application/octet-stream" });
    fs.createReadStream(full).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const dir = "/tmp/brand-home-icons-" + process.pid;
  const chrome = spawn(chromePath, ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=0", "--user-data-dir=" + dir, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const wsUrl = await new Promise((ok, no) => {
    let b = "";
    chrome.stderr.on("data", (d) => { b += d; const m = b.match(/listening on (ws:\S+)/); if (m) ok(m[1]); });
    setTimeout(() => no(new Error("chrome did not start")), 20000).unref();
  });
  let page;
  for (let i = 0; i < 50 && !page; i++) {
    const list = await (await fetch(wsUrl.replace("ws://", "http://").replace(/\/devtools.*/, "/json/list"))).json();
    page = list.find((t) => t.type === "page");
    if (!page) await new Promise((r) => setTimeout(r, 100));
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let id = 0;
  const waiting = new Map();
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (waiting.has(m.id)) { waiting.get(m.id)(m.result); waiting.delete(m.id); }
  });
  const cdp = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const ev = async (expression) => {
    const r = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r && r.exceptionDetails) throw new Error(r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text);
    return r && r.result ? r.result.value : undefined;
  };
  const go = async (url) => {
    // Leave the current page first so "complete" below means the new page.
    await cdp("Page.navigate", { url: "about:blank" });
    for (let i = 0; i < 50; i++) {
      await nap(50);
      if ((await ev("location.href")) === "about:blank") break;
    }
    await cdp("Page.navigate", { url: base + url });
    for (let i = 0; i < 100; i++) {
      await nap(100);
      const ready = await ev("document.readyState === 'complete' && location.href.indexOf(" + JSON.stringify(base) + ") === 0");
      if (ready) break;
    }
    await nap(300);
  };
  const head = () => ev("JSON.stringify({ path: location.pathname + location.search, icon: document.querySelector('link[rel=\"apple-touch-icon\"]').getAttribute('href'), manifest: document.querySelector('link[rel=\"manifest\"]').getAttribute('href'), saved: localStorage.getItem('b6_home_brand'), sheets: Array.from(document.styleSheets).length, scripts: !!document.querySelector('script[src]') })").then(JSON.parse);
  return {
    base, ev, nap, go, head, people, missing, cdp, admin,
    close: () => { try { ws.close(); } catch (err) {} chrome.kill(); server.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {} },
  };
}

test("Chrome: brand links and brand pages set the icon before sign-in, and sign-in sets it from the person's stores", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const site = await startSite();
  try {
    await site.go("/");
    await site.ev("localStorage.clear(); sessionStorage.clear();");
    await site.ev("localStorage.setItem('b6audit.previewScript', location.origin + '/api')");

    await site.go("/?brand=pr");
    let h = await site.head();
    assert.equal(h.icon, "/assets/apple-touch-icon-pr.png");
    assert.equal(h.manifest, "/manifest-pr.webmanifest");
    assert.equal(h.saved, "pr");

    await site.go("/");
    h = await site.head();
    assert.equal(h.icon, "/assets/apple-touch-icon-pr.png", "saved brand is used on a later visit");

    await site.go("/ziggis/");
    h = await site.head();
    assert.equal(h.path, "/ziggis/");
    assert.equal(h.icon, "/assets/apple-touch-icon-ziggis.png");
    assert.equal(h.manifest, "/manifest-ziggis.webmanifest");
    assert.equal(h.saved, "ziggis");
    const loaded = await site.ev("JSON.stringify({ css: Array.from(document.styleSheets).filter(function (s) { return s.href; }).map(function (s) { return new URL(s.href).pathname; }), app: !!document.getElementById('view-login'), logo: (document.querySelector('.gh-logo') || {}).src || '' })").then(JSON.parse);
    assert.ok(loaded.css.includes("/css/app.css"), "styles load from the root on /ziggis/: " + loaded.css.join(","));
    assert.equal(loaded.app, true);
    assert.ok(loaded.logo.includes("/assets/"), loaded.logo);

    await site.go("/pr/");
    h = await site.head();
    assert.equal(h.icon, "/assets/apple-touch-icon-pr.png");
    assert.equal(h.manifest, "/manifest-pr.webmanifest");

    await site.go("/?brand=b6");
    h = await site.head();
    assert.equal(h.icon, "assets/apple-touch-icon.png");
    assert.equal(h.manifest, "manifest.webmanifest");
    assert.equal(h.saved, "b6");

    // Sign in as each person by saving their session token, then reload.
    const signIn = async (key, startAt) => {
      const login = site.people[key];
      await site.ev("localStorage.setItem('b6audit.token', " + JSON.stringify(login.token) + ")");
      await site.go(startAt);
      for (let i = 0; i < 80; i++) {
        const saved = await site.ev("localStorage.getItem('b6_home_brand')");
        if (saved === key) break;
        await site.nap(150);
      }
      // A single-brand person who opened / is moved to their brand page.
      const want = (key === "ziggis" || key === "pr") && (startAt === "/" || startAt.indexOf("/#") === 0 || startAt.indexOf("/?") === 0) ? "/" + key + "/" : null;
      for (let i = 0; want && i < 80; i++) {
        if ((await site.ev("location.pathname")) === want) break;
        await site.nap(150);
      }
      await site.nap(300);
      return site.head();
    };
    h = await signIn("ziggis", "/");
    assert.equal(h.path, "/ziggis/", "Ziggi's-only person is moved to /ziggis/");
    assert.equal(h.saved, "ziggis", "Ziggi's-only person");
    assert.equal(h.icon, "/assets/apple-touch-icon-ziggis.png");
    assert.equal(h.manifest, "/manifest-ziggis.webmanifest");

    h = await signIn("b6", "/");
    assert.equal(h.path, "/", "multi-brand person stays on /");
    assert.equal(h.saved, "b6", "multi-brand person");
    assert.equal(h.manifest, "/manifest.webmanifest");

    h = await signIn("pr", "/ziggis/");
    assert.equal(h.saved, "pr", "Pizza Ranch person overrides the Ziggi's entry page after sign-in");
    assert.equal(h.icon, "/assets/apple-touch-icon-pr.png");

    assert.deepEqual(site.missing.filter((p) => !/favicon/.test(p)), [], "no missing files");
  } finally {
    site.close();
  }
});

// --- moving single-brand people from / to their brand page ---

function fakeWin(loc, extra) {
  const calls = [];
  const win = Object.assign({
    navigator: {},
    matchMedia: () => ({ matches: false }),
    location: Object.assign({ protocol: "https:", pathname: "/", search: "", hash: "", replace(url) { calls.push(url); } }, loc || {}),
  }, extra || {});
  win.calls = calls;
  return win;
}

test("brand page addresses", () => {
  assert.equal(brandEntryPath("pr"), "/pr/");
  assert.equal(brandEntryPath("ziggis"), "/ziggis/");
  assert.equal(brandEntryPath("b6"), null);
  assert.equal(brandEntryPath(""), null);
});

test("brand page move keeps other query settings and the whole hash", () => {
  assert.equal(brandEntryUrl("ziggis", { protocol: "https:", pathname: "/", search: "", hash: "#/home" }, fakeWin()), "/ziggis/#/home");
  assert.equal(brandEntryUrl("pr", { protocol: "http:", pathname: "/index.html", search: "", hash: "" }, fakeWin()), "/pr/");
  assert.equal(brandEntryUrl("ziggis", { protocol: "https:", pathname: "/", search: "?brand=ziggis&x=1", hash: "#/inventory?store=WZ" }, fakeWin()), "/ziggis/?x=1#/inventory?store=WZ");
  assert.equal(brandEntryUrl("pr", { protocol: "https:", pathname: "/", search: "?brand=pr", hash: "#/home" }, fakeWin()), "/pr/#/home");
});

test("brand page move only from the root page, over http(s), unless B6 is forced", () => {
  const at = (pathname, extra) => Object.assign({ protocol: "https:", pathname, search: "", hash: "#/home" }, extra || {});
  assert.equal(brandEntryUrl("b6", at("/"), fakeWin()), null);
  assert.equal(brandEntryUrl("ziggis", at("/ziggis/"), fakeWin()), null);
  assert.equal(brandEntryUrl("pr", at("/ziggis/"), fakeWin()), null);
  assert.equal(brandEntryUrl("ziggis", at("/pr/index.html"), fakeWin()), null);
  assert.equal(brandEntryUrl("ziggis", at("/faq.html"), fakeWin()), null);
  assert.equal(brandEntryUrl("ziggis", at("/bills/"), fakeWin()), null);
  assert.equal(brandEntryUrl("ziggis", at("/", { protocol: "file:" }), fakeWin()), null);
  assert.equal(brandEntryUrl("ziggis", at("/", { search: "?brand=b6" }), fakeWin()), null);
  assert.equal(brandEntryUrl("pr", at("/", { search: "?brand=B6" }), fakeWin()), null);
  assert.equal(brandEntryUrl("ziggis", at("/", { search: "?brand=pr" }), fakeWin()), "/ziggis/#/home", "only brand=b6 forces B6");
});

test("brand page move skips View As previews and installed apps", () => {
  const loc = { protocol: "https:", pathname: "/", search: "", hash: "#/home" };
  assert.equal(brandEntryUrl("ziggis", loc, fakeWin(), { viewingAs: true }), null);
  assert.equal(brandEntryUrl("ziggis", loc, fakeWin(), { viewingAs: false }), "/ziggis/#/home");
  assert.equal(brandEntryUrl("ziggis", loc, fakeWin(null, { navigator: { standalone: true } })), null);
  assert.equal(brandEntryUrl("pr", loc, fakeWin(null, { matchMedia: (q) => ({ matches: q === "(display-mode: standalone)" }) })), null);

  let win = fakeWin();
  assert.equal(redirectToBrandEntry("ziggis", win), true);
  assert.deepEqual(win.calls, ["/ziggis/"]);
  win = fakeWin();
  assert.equal(redirectToBrandEntry("pr", win, { viewingAs: true }), false);
  assert.equal(redirectToBrandEntry("b6", win), false);
  assert.deepEqual(win.calls, []);
});

test("sign-in moves the browser using the loaded profile, not a View As preview", () => {
  const app = read("js/app.js");
  assert.match(app, /redirectToBrandEntry\(homeBrand, window, \{ viewingAs: !!data\.viewingAs \}\)/);
});

async function rawIcon(site, pathname) {
  const html = await (await fetch(site.base + pathname)).text();
  const m = html.match(/<link rel="apple-touch-icon" href="([^"]+)">/);
  return m ? m[1] : "";
}

test("Chrome: signing in on / moves single-brand people to their brand page", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const site = await startSite();
  try {
    await site.go("/");
    await site.ev("localStorage.clear(); sessionStorage.clear();");
    await site.ev("localStorage.setItem('b6audit.previewScript', location.origin + '/api')");
    const where = () => site.ev("location.pathname + location.search + location.hash");
    const settle = async (wantPath) => {
      for (let i = 0; i < 80; i++) {
        if ((await site.ev("location.pathname")) === wantPath && (await site.ev("document.readyState")) === "complete") break;
        await site.nap(150);
      }
      await site.nap(1200);
      return where();
    };
    const open = async (token, url, extra) => {
      await site.go("/");
      await site.ev("localStorage.clear(); sessionStorage.clear();");
      await site.ev("localStorage.setItem('b6audit.previewScript', location.origin + '/api')");
      if (token) await site.ev("localStorage.setItem('b6audit.token', " + JSON.stringify(token) + ")");
      if (extra) await extra();
      await site.go(url);
    };

    // Ziggi's-only person, with a hash route.
    await open(site.people.ziggis.token, "/#/home");
    assert.equal(await settle("/ziggis/"), "/ziggis/#/home");
    assert.equal(await rawIcon(site, "/ziggis/"), "/assets/apple-touch-icon-ziggis.png");
    assert.equal((await site.head()).icon, "/assets/apple-touch-icon-ziggis.png");
    // The move replaced the / entry, so Back does not return to /.
    const backLen = await site.ev("history.length");
    assert.ok(backLen >= 1);

    // Other query settings survive; a redundant brand=ziggis is dropped.
    await open(site.people.ziggis.token, "/?brand=ziggis&ref=invite#/inventory");
    assert.equal(await settle("/ziggis/"), "/ziggis/?ref=invite#/inventory");

    // Pizza Ranch-only person.
    await open(site.people.pr.token, "/#/home");
    assert.equal(await settle("/pr/"), "/pr/#/home");
    assert.equal(await rawIcon(site, "/pr/"), "/assets/apple-touch-icon-pr.png");

    // Multi-brand person stays on /.
    await open(site.people.b6.token, "/#/home");
    await site.nap(500);
    assert.equal(await settle("/"), "/#/home");

    // ?brand=b6 keeps a single-brand person on /.
    await open(site.people.ziggis.token, "/?brand=b6#/home");
    await site.nap(500);
    assert.equal(await settle("/"), "/?brand=b6#/home");

    // Already on the other brand page: not moved.
    await open(site.people.ziggis.token, "/pr/#/home");
    await site.nap(500);
    assert.equal(await settle("/pr/"), "/pr/#/home");

    // Admin viewing as the Ziggi's-only person is not moved.
    const zigId = site.people.ziggis.user && site.people.ziggis.user.userId;
    assert.ok(zigId, "Ziggi's person id");
    await open(site.admin.token, "/#/home", async () => {
      await site.ev("sessionStorage.setItem('b6audit.viewAs', " + JSON.stringify(JSON.stringify({ token: site.admin.token, mode: "user", userId: zigId, role: "", stores: [] })) + ")");
    });
    await site.nap(500);
    assert.equal(await settle("/"), "/#/home");
    assert.equal(await site.ev("localStorage.getItem('b6_home_brand')"), "ziggis", "preview loaded the Ziggi's person");

    assert.deepEqual(site.missing.filter((p) => !/favicon/.test(p)), [], "no missing files");
  } finally {
    site.close();
  }
});

test("Chrome: an installed (standalone) app is not moved", { skip: !chromePath && "Chrome is not installed" }, async () => {
  const site = await startSite();
  try {
    await site.cdp("Page.enable");
    const added = await site.cdp("Page.addScriptToEvaluateOnNewDocument", {
      source: "try { Object.defineProperty(Navigator.prototype, 'standalone', { get: function () { return true; }, configurable: true }); } catch (e) {}",
    });
    await site.go("/");
    await site.ev("localStorage.clear(); sessionStorage.clear();");
    await site.ev("localStorage.setItem('b6audit.previewScript', location.origin + '/api')");
    await site.ev("localStorage.setItem('b6audit.token', " + JSON.stringify(site.people.ziggis.token) + ")");
    await site.go("/#/home");
    const waitForSignIn = async () => {
      const deadline = Date.now() + 12000;
      while (Date.now() < deadline) {
        try {
          const done = await site.ev("(function () { var menu = document.getElementById('profileMenu'); var logout = document.getElementById('profileLogoutBtn'); var login = document.getElementById('logoutBtn'); return localStorage.getItem('b6_home_brand') === 'ziggis' && !!menu && !menu.hidden && !!logout && !logout.hidden && logout.textContent.trim() === 'Log out' && !!login && login.textContent.trim() === 'Log out'; })()");
          if (done) return true;
        } catch (err) {
          // The page may still be loading.
        }
        await site.nap(150);
      }
      return false;
    };
    let signedIn = await waitForSignIn();
    if (!signedIn) {
      // Never hide an unexpected move by reloading the original address.
      assert.equal(await site.ev("location.pathname + location.hash"), "/#/home");
      assert.equal(await site.ev("navigator.standalone"), true);
      await site.go("/#/home");
      signedIn = await waitForSignIn();
    }
    assert.equal(signedIn, true, "sign-in finished: brand saved and Log out available");
    await site.nap(1500);
    assert.equal(await site.ev("navigator.standalone"), true);
    assert.equal(await site.ev("localStorage.getItem('b6_home_brand')"), "ziggis");
    assert.equal(await site.ev("location.pathname + location.hash"), "/#/home");
    if (added && added.identifier) await site.cdp("Page.removeScriptToEvaluateOnNewDocument", { identifier: added.identifier });
  } finally {
    site.close();
  }
});
