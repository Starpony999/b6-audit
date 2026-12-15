import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import {
  INSTALL_BUTTON_LABEL,
  INSTALL_NAME,
  chooseInstallAction,
  createInstallLink,
  installGuide,
  installPlatform,
  isInstalledDisplay,
  isIosSafari,
  offersInstall,
} from "../js/install.js";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function pngImage(rel) {
  const buf = fs.readFileSync(path.join(root, rel));
  assert.equal(buf.toString("ascii", 1, 4), "PNG");
  assert.equal(buf.toString("ascii", 12, 16), "IHDR");
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  assert.equal(buf[24], 8, rel + " bit depth");
  assert.equal(buf[25], 2, rel + " should be RGB without transparency");
  assert.equal(buf[28], 0, rel + " should not be interlaced");
  const channels = 3;
  const idat = [];
  let offset = 8;
  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    if (type === "IDAT") idat.push(buf.subarray(offset + 8, offset + 8 + len));
    if (type === "IEND") break;
    offset += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const rows = [];
  let pos = 0;
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[pos];
    pos += 1;
    const row = Buffer.from(raw.subarray(pos, pos + stride));
    pos += stride;
    if (filter === 1 || filter === 3 || filter === 4) {
      for (let i = 0; i < stride; i += 1) {
        const left = i >= channels ? row[i - channels] : 0;
        const up = prev[i];
        const ul = i >= channels ? prev[i - channels] : 0;
        let add = 0;
        if (filter === 1) add = left;
        else if (filter === 3) add = Math.floor((left + up) / 2);
        else add = paeth(left, up, ul);
        row[i] = (row[i] + add) & 255;
      }
    } else if (filter === 2) {
      for (let i = 0; i < stride; i += 1) row[i] = (row[i] + prev[i]) & 255;
    } else if (filter !== 0) {
      throw new Error(rel + " uses PNG filter " + filter);
    }
    rows.push(row);
    prev = row;
  }
  return {
    width,
    height,
    pixel(x, y) {
      const row = rows[y];
      const i = x * channels;
      return [row[i], row[i + 1], row[i + 2]];
    },
  };
}

function near(actual, expected, slop) {
  actual.forEach(function (channel, index) {
    assert.ok(Math.abs(channel - expected[index]) <= slop, actual.join(",") + " vs " + expected.join(","));
  });
}

test("the install manifest names B6 Audits and uses the cream and burgundy colors", () => {
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.equal(manifest.name, "B6 Audits");
  assert.equal(manifest.short_name, "B6 Audits");
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.background_color.toLowerCase(), "#f0e5d1");
  assert.equal(manifest.theme_color.toLowerCase(), "#451c1d");
  const icons = manifest.icons;
  assert.equal(icons.length, 4);
  const expected = {
    "assets/icon-192.png": { sizes: "192x192", purpose: "any" },
    "assets/icon-512.png": { sizes: "512x512", purpose: "any" },
    "assets/icon-maskable-192.png": { sizes: "192x192", purpose: "maskable" },
    "assets/icon-maskable-512.png": { sizes: "512x512", purpose: "maskable" },
  };
  icons.forEach(function (icon) {
    const want = expected[icon.src];
    assert.ok(want, icon.src);
    assert.equal(icon.sizes, want.sizes);
    assert.equal(icon.type, "image/png");
    assert.equal(icon.purpose, want.purpose);
    delete expected[icon.src];
  });
  assert.equal(Object.keys(expected).length, 0);
});

// Edge color of the branding-iron image. The header theme stays #451C1D.
const IRON = [70, 27, 31];

function looksLikeMedallion(pixel) {
  const lum = pixel[0] + pixel[1] + pixel[2];
  assert.ok(lum > 200, "expected the silver medallion, got " + pixel.join(","));
}

test("the app icons are the B6 branding iron at the right sizes", () => {
  const files = {
    "favicon-16x16.png": 16,
    "favicon-32x32.png": 32,
    "assets/icon-192.png": 192,
    "assets/icon-512.png": 512,
    "assets/apple-touch-icon.png": 180,
  };
  Object.entries(files).forEach(function ([rel, size]) {
    const image = pngImage(rel);
    assert.equal(image.width, size);
    assert.equal(image.height, size);
    near(image.pixel(0, 0), IRON, 2);
    near(image.pixel(size - 1, size - 1), IRON, 2);
    looksLikeMedallion(image.pixel(Math.round(size / 2), Math.round(size / 2)));
  });

  ["assets/icon-maskable-192.png", "assets/icon-maskable-512.png"].forEach(function (rel) {
    const image = pngImage(rel);
    const size = rel.includes("512") ? 512 : 192;
    assert.equal(image.width, size);
    assert.equal(image.height, size);
    near(image.pixel(0, 0), IRON, 2);
    near(image.pixel(size - 1, 0), IRON, 2);
    near(image.pixel(0, size - 1), IRON, 2);
    near(image.pixel(size - 1, size - 1), IRON, 2);
    const inset = Math.round(size * 0.04);
    const mid = Math.round(size / 2);
    near(image.pixel(mid, inset), IRON, 2);
    near(image.pixel(inset, mid), IRON, 2);
    near(image.pixel(size - 1 - inset, mid), IRON, 2);
    near(image.pixel(mid, size - 1 - inset), IRON, 2);
    looksLikeMedallion(image.pixel(mid, mid));
    looksLikeMedallion(image.pixel(mid, Math.round(size * 0.20)));
  });
});

test("favicon.ico contains the 16 and 32 branding icons", () => {
  const buf = fs.readFileSync(path.join(root, "favicon.ico"));
  assert.equal(buf.readUInt16LE(0), 0);
  assert.equal(buf.readUInt16LE(2), 1);
  const count = buf.readUInt16LE(4);
  const widths = [];
  for (let i = 0; i < count; i += 1) {
    widths.push(buf[6 + i * 16] || 256);
  }
  assert.ok(widths.includes(16));
  assert.ok(widths.includes(32));
});

test("the page links the manifest, icons, and Apple install tags", () => {
  const html = read("index.html");
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(html, /<link rel="icon" href="favicon\.ico" sizes="any">/);
  assert.match(html, /<link rel="icon" href="favicon-32x32\.png" type="image\/png" sizes="32x32">/);
  assert.match(html, /<link rel="icon" href="favicon-16x16\.png" type="image\/png" sizes="16x16">/);
  assert.match(html, /<link rel="apple-touch-icon" href="assets\/apple-touch-icon\.png">/);
  assert.match(html, /<img src="assets\/b6-logo\.png" alt="B6 Management Group">/);
  assert.equal(html.includes("favicon.svg"), false);
  assert.equal(html.includes("assets/icon-192.png"), false);
  assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes">/);
  assert.match(html, /<meta name="apple-mobile-web-app-title" content="B6 Audits">/);
  assert.match(html, /<meta name="theme-color" content="#451C1D">/);
  assert.match(html, /Add to Home Screen/);
  assert.match(html, /id="installDialog"/);
  assert.match(html, /data-install-trigger/);
  assert.match(html, /navigator\.standalone/);
  assert.match(html, /display-mode: standalone/);
  const app = read("js/app.js");
  const home = read("js/home.js");
  const links = read("js/links.js");
  assert.match(app, /startInstallOffer\(window\)/);
  assert.equal(home.includes("install.js"), false);
  assert.equal(home.includes("Add to Home Screen"), false);
  assert.match(links, /createInstallLink/);
  assert.equal(html.includes("install-nav"), false);
  const login = html.slice(html.indexOf('id="view-login"'), html.indexOf('id="view-settings"'));
  assert.match(login, /data-install-trigger>Add to Home Screen</);
  assert.equal((html.match(/Add to Home Screen/g) || []).length, 1);
});

test("the service worker always loads fresh files and does not cache API calls", () => {
  const worker = read("sw.js");
  assert.match(worker, /addEventListener\("fetch"/);
  assert.match(worker, /addEventListener\("install"/);
  assert.match(worker, /skipWaiting\(/);
  assert.match(worker, /cache:\s*"no-store"/);
  assert.match(worker, /url\.origin !== self\.location\.origin/);
  assert.match(worker, /caches\.delete/);
  assert.equal(worker.includes("caches.open"), false);
  assert.equal(worker.includes("caches.match"), false);
  assert.equal(worker.includes(".put("), false);
  assert.equal(worker.includes(".add("), false);
  assert.equal(worker.includes("addAll"), false);
  assert.match(read("js/install.js"), /sw\.js/);
});

test("an installed app hides the offer, in the browser or from the home screen", () => {
  assert.equal(isInstalledDisplay(null), false);
  assert.equal(isInstalledDisplay({ standalone: false, displayMode: "browser" }), false);
  assert.equal(isInstalledDisplay({ standalone: true, displayMode: "browser" }), true);
  assert.equal(isInstalledDisplay({ standalone: false, displayMode: "standalone" }), true);
  assert.equal(isInstalledDisplay({ standalone: false, displayMode: "fullscreen" }), true);
  assert.equal(isInstalledDisplay({ standalone: false, displayMode: "minimal-ui" }), true);
  assert.equal(chooseInstallAction({ standalone: true, displayMode: "browser" }, { prompt() {} }).type, "hide");
});

test("the button picks the native prompt or plain steps for this phone", () => {
  const iphone = {
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1",
    platform: "iPhone",
    maxTouchPoints: 5,
    standalone: false,
    displayMode: "browser",
  };
  const ipadDesktop = {
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.5 Safari/605.1.15",
    platform: "MacIntel",
    maxTouchPoints: 5,
    standalone: false,
    displayMode: "browser",
  };
  const mac = Object.assign({}, ipadDesktop, { maxTouchPoints: 0 });
  const android = {
    userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36",
    platform: "Linux armv8l",
    maxTouchPoints: 5,
    standalone: false,
    displayMode: "browser",
  };
  const desktop = {
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
    platform: "Win32",
    maxTouchPoints: 0,
    standalone: false,
    displayMode: "browser",
  };
  const iosChrome = Object.assign({}, iphone, {
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1",
  });

  assert.equal(installPlatform(iphone), "ios");
  assert.equal(installPlatform(ipadDesktop), "ios");
  assert.equal(installPlatform(mac), "desktop");
  assert.equal(installPlatform(android), "android");
  assert.equal(installPlatform(desktop), "desktop");
  assert.equal(isIosSafari(iphone), true);
  assert.equal(isIosSafari(iosChrome), false);

  const prompt = { prompt() {} };
  assert.equal(chooseInstallAction(android, prompt).type, "prompt");
  assert.equal(chooseInstallAction(android, null).type, "guide");
  assert.equal(chooseInstallAction(iphone, null).guide.platform, "ios");

  const ios = installGuide(iphone);
  assert.equal(ios.title, "Add B6 Audits to your home screen");
  assert.match(ios.steps[0].text, /Share button at the bottom of Safari/);
  assert.match(ios.steps[1].text, /Add to Home Screen/);
  assert.match(ios.steps[2].text, /Tap "Add"/);
  assert.match(ios.tip, /Messages/);
  assert.match(ios.tip, /WhatsApp/);
  assert.match(ios.tip, /Mail/);
  assert.match(ios.tip, /Safari icon first/);

  const chromeOnIphone = installGuide(iosChrome);
  assert.match(chromeOnIphone.intro, /Open this page in Safari/);
  assert.match(chromeOnIphone.tip, /WhatsApp/);

  const androidGuide = installGuide(android);
  assert.match(androidGuide.steps[0].text, /three-dot menu/);
  assert.match(androidGuide.steps[1].text, /Add to Home screen/);
  assert.match(androidGuide.steps[1].text, /Install app/);

  const desktopGuide = installGuide(desktop);
  assert.match(desktopGuide.steps[0].text, /address bar/);
  assert.match(desktopGuide.steps[1].text, /browser menu/);
  assert.equal(INSTALL_NAME, "B6 Audits");
  assert.equal(INSTALL_BUTTON_LABEL, "Add to Home Screen");
});

test("the home screen link is only offered when the page is in the browser", () => {
  const installed = {
    defaultView: {
      navigator: { standalone: true, userAgent: "", platform: "", maxTouchPoints: 0 },
      matchMedia() { return { matches: false }; },
      document: { documentElement: { classList: { contains() { return false; } } } },
    },
    createElement() { throw new Error("installed phones should not get the link"); },
  };
  assert.equal(createInstallLink(installed), null);
  assert.equal(offersInstall(installed.defaultView), false);

  const button = createInstallLink({
    defaultView: null,
    documentElement: { classList: { contains() { return false; } } },
    createElement() {
      return {
        attrs: {},
        setAttribute(key, value) { this.attrs[key] = value; },
      };
    },
  });
  assert.equal(button.textContent, "Add to Home Screen");
  assert.equal(button.type, "button");
  assert.equal(button.className, "link-card");
  assert.equal(button.attrs["data-install"], "");
  assert.equal(button.attrs["data-install-trigger"], "");
});
