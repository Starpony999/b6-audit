import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  clampPhotoZoom,
  cropSourceRect,
  needsProfilePhoto,
  settledPan,
} from "../js/profile.js";
import { detectPhotoEnvironment, photoSourceButtons } from "../js/profile-photo.js";
import { forcedSessionRoute, hashForRoute, routeFromHash } from "../js/routes.js";

const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAA==";

test("a profile photo is required only when the saved picture is missing", () => {
  assert.equal(needsProfilePhoto(null), false);
  assert.equal(needsProfilePhoto({ name: "Sam" }), true);
  assert.equal(needsProfilePhoto({ avatarDataUrl: "" }), true);
  assert.equal(needsProfilePhoto({ avatarDataUrl: "javascript:alert(1)" }), true);
  assert.equal(needsProfilePhoto({ avatarDataUrl: PHOTO }), false);
});

test("the photo step is the only screen until a picture is saved", () => {
  const blank = { name: "Sam Ortiz", avatarDataUrl: "" };
  assert.deepEqual(forcedSessionRoute(blank, { name: "home" }), { name: "photo", remember: true });
  assert.deepEqual(forcedSessionRoute(blank, { name: "users" }), { name: "photo", remember: true });
  assert.deepEqual(forcedSessionRoute(blank, { name: "links" }), { name: "photo", remember: true });
  assert.deepEqual(forcedSessionRoute(blank, { name: "settings" }), { name: "photo", remember: true });
  assert.equal(forcedSessionRoute(blank, { name: "photo" }), null);
  assert.deepEqual(forcedSessionRoute(blank, { name: "login" }), { name: "photo", remember: false });

  const fresh = { mustChangePassword: true, avatarDataUrl: "" };
  assert.deepEqual(forcedSessionRoute(fresh, { name: "home" }), { name: "password", remember: true });
  assert.deepEqual(forcedSessionRoute(fresh, { name: "photo" }), { name: "password", remember: true });
  assert.equal(forcedSessionRoute(fresh, { name: "password" }), null);

  const ready = { avatarDataUrl: PHOTO, mustChangePassword: false };
  assert.equal(forcedSessionRoute(ready, { name: "home" }), null);
  assert.equal(forcedSessionRoute(ready, { name: "users" }), null);
  assert.deepEqual(forcedSessionRoute(ready, { name: "photo" }), { name: "home", remember: false });

  assert.deepEqual(forcedSessionRoute(null, { name: "links" }), { name: "login", remember: true });
  assert.deepEqual(forcedSessionRoute(null, { name: "users" }), { name: "login", remember: true });
  assert.equal(hashForRoute({ name: "photo" }), "#/photo");
  assert.equal(routeFromHash("#/photo").name, "photo");
  assert.equal(routeFromHash("#/users").name, "users");
});

test("phones offer the camera and the library, and a computer offers a webcam when it can", () => {
  const phone = photoSourceButtons({ phone: true, webcam: true });
  assert.deepEqual(phone.map((item) => item.id), ["camera", "library"]);
  assert.equal(phone[0].label, "Take a photo");
  assert.equal(phone[0].retakeLabel, "Retake");
  assert.equal(phone[0].accept, "image/*");
  assert.equal(phone[0].capture, "user");
  assert.equal(phone[0].primary, true);
  assert.equal(phone[1].label, "Choose a photo");
  assert.equal(phone[1].retakeLabel, "Choose again");
  assert.equal(phone[1].capture, undefined);
  assert.equal(phone[1].primary, false);

  const desk = photoSourceButtons({ phone: false, webcam: true });
  assert.deepEqual(desk.map((item) => item.id), ["webcam", "library"]);
  assert.equal(desk[0].label, "Take a photo");
  assert.equal(desk[0].input, "webcam");
  assert.equal(desk[1].capture, undefined);

  const filesOnly = photoSourceButtons({ phone: false, webcam: false });
  assert.deepEqual(filesOnly.map((item) => item.id), ["library"]);
  assert.equal(filesOnly[0].label, "Choose a photo");
  assert.equal(filesOnly[0].primary, true);

  const iphone = detectPhotoEnvironment({
    matchMedia: () => ({ matches: false }),
    navigator: {
      maxTouchPoints: 0,
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
      mediaDevices: { getUserMedia() {} },
    },
  });
  assert.deepEqual(iphone, { phone: true, webcam: false, ipad: false });

  const android = detectPhotoEnvironment({
    matchMedia: () => ({ matches: true }),
    navigator: {
      maxTouchPoints: 5,
      userAgent: "Mozilla/5.0 (Linux; Android 14)",
      mediaDevices: { getUserMedia() {} },
    },
  });
  assert.equal(android.phone, true);
  assert.equal(android.webcam, false);

  const computer = detectPhotoEnvironment({
    matchMedia: () => ({ matches: false }),
    navigator: {
      maxTouchPoints: 10,
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
      mediaDevices: { getUserMedia() {} },
    },
  });
  assert.deepEqual(computer, { phone: false, webcam: true, ipad: false });

  const noCamera = detectPhotoEnvironment({
    matchMedia: () => ({ matches: false }),
    navigator: { maxTouchPoints: 0, userAgent: "Mozilla/5.0", mediaDevices: {} },
  });
  assert.deepEqual(noCamera, { phone: false, webcam: false, ipad: false });
});

test("the crop stays centered, then drag and zoom stay inside the photo", () => {
  assert.equal(clampPhotoZoom(0), 1);
  assert.equal(clampPhotoZoom(9), 3);
  assert.equal(clampPhotoZoom("nope"), 1);

  const wide = cropSourceRect(800, 400, 200, 1, 0, 0);
  assert.equal(wide.size, 400);
  assert.ok(Math.abs(wide.sx - 200) < 0.001);
  assert.equal(wide.sy, 0);

  const left = cropSourceRect(800, 400, 200, 1, 9999, 0);
  assert.equal(left.sx, 0);
  const right = cropSourceRect(800, 400, 200, 1, -9999, 0);
  assert.ok(Math.abs(right.sx + right.size - 800) < 0.001);

  const zoomed = cropSourceRect(800, 400, 200, 2, 0, 0);
  assert.ok(zoomed.size < wide.size);
  assert.ok(zoomed.sx > wide.sx && zoomed.sx + zoomed.size < 800);

  const square = cropSourceRect(500, 500, 200, 1, 40, -30);
  assert.equal(square.sx, 0);
  assert.equal(square.sy, 0);
  assert.equal(square.size, 500);

  const shoved = settledPan(800, 400, 200, 1, -9999, 0);
  const again = settledPan(800, 400, 200, 1, shoved.panX, shoved.panY);
  assert.deepEqual(again, shoved);
  const edge = cropSourceRect(800, 400, 200, 1, shoved.panX, shoved.panY);
  assert.ok(Math.abs(edge.sx + edge.size - 800) < 0.001);
});

test("the photo step is on the page and does not offer a skip", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf('id="view-photo"');
  assert.ok(start > 0);
  const end = html.indexOf("<section", start);
  const block = html.slice(start, end === -1 ? html.length : end);
  assert.match(block, /Add your profile photo/);
  assert.equal(/skip/i.test(block), false);
  const source = fs.readFileSync(new URL("../js/profile-photo.js", import.meta.url), "utf8");
  assert.match(source, /capture/);
  assert.match(source, /image\/\*/);
  assert.match(source, /Save photo/);
});

const IPAD_MAC_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

function desktopPointerMedia(query) {
  // Fine pointer with hover, as an iPad with a trackpad or a real Mac reports.
  return { matches: false, media: query };
}

test("an iPad reporting itself as a Mac uses the iPad chooser, not the webcam", () => {
  const ipad = detectPhotoEnvironment({
    matchMedia: desktopPointerMedia,
    navigator: {
      maxTouchPoints: 5,
      userAgent: IPAD_MAC_UA,
      mediaDevices: { getUserMedia() {} },
    },
  });
  assert.deepEqual(ipad, { phone: true, webcam: false, ipad: true });
  const buttons = photoSourceButtons(ipad);
  assert.deepEqual(buttons.map((item) => item.id), ["library"]);
  assert.equal(buttons[0].input, "library");
  assert.equal(buttons[0].capture, undefined);
  assert.equal(buttons[0].label, "Add a photo");
});

test("an iPad that says iPad in its user agent also gets the chooser without capture", () => {
  const ipad = detectPhotoEnvironment({
    matchMedia: desktopPointerMedia,
    navigator: { maxTouchPoints: 5, userAgent: "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1", mediaDevices: { getUserMedia() {} } },
  });
  assert.equal(ipad.ipad, true);
  const buttons = photoSourceButtons(ipad);
  assert.deepEqual(buttons.map((item) => item.capture), [undefined]);
});


test("a real Mac with no touch points keeps the webcam", () => {
  const mac = detectPhotoEnvironment({
    matchMedia: desktopPointerMedia,
    navigator: {
      maxTouchPoints: 0,
      userAgent: IPAD_MAC_UA,
      mediaDevices: { getUserMedia() {} },
    },
  });
  assert.deepEqual(mac, { phone: false, webcam: true, ipad: false });
});

async function withWebcamGate(play, run) {
  const { installDom } = await import("./dom-harness.js");
  const { mountRequiredPhoto } = await import("../js/profile-photo.js");
  const document = installDom();
  const hadNavigator = Object.prototype.hasOwnProperty.call(globalThis, "navigator");
  const savedNavigator = hadNavigator
    ? Object.getOwnPropertyDescriptor(globalThis, "navigator")
    : null;
  const tracks = [{ stopped: false, stop() { this.stopped = true; } }];
  const stream = { getTracks: () => tracks };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { mediaDevices: { async getUserMedia() { return stream; } } },
  });
  const root = document.createElement("section");
  document.body.appendChild(root);
  const gate = mountRequiredPhoto(root, {
    user: { name: "Sam" },
    environment: { phone: false, webcam: true },
  });
  try {
    const video = root.querySelector("video");
    assert.ok(video, "video element exists");
    const seen = { hiddenAtPlay: null, calls: 0 };
    video.play = () => {
      seen.calls += 1;
      seen.hiddenAtPlay = video.hidden;
      return play();
    };
    const webcamButton = root.querySelector('button[data-source="webcam"]');
    assert.ok(webcamButton, "webcam button exists");
    webcamButton.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await run({ video, seen, tracks });
  } finally {
    gate.destroy();
    if (savedNavigator) Object.defineProperty(globalThis, "navigator", savedNavigator);
    else delete globalThis.navigator;
  }
}

test("the webcam video is visible before it plays and is inline, muted and autoplay", async () => {
  await withWebcamGate(() => Promise.resolve(), async ({ video, seen }) => {
    assert.equal(seen.calls, 1);
    assert.equal(seen.hiddenAtPlay, false);
    assert.equal(video.hidden, false);
    assert.equal(video.getAttribute("playsinline"), "");
    assert.equal(video.getAttribute("muted"), "");
    assert.equal(video.getAttribute("autoplay"), "");
  });
});

test("if the webcam video cannot play, it hides again and the camera stops", async () => {
  await withWebcamGate(() => Promise.reject(new Error("play failed")), async ({ video, seen, tracks }) => {
    assert.equal(seen.calls, 1);
    assert.equal(seen.hiddenAtPlay, false);
    assert.equal(video.hidden, true);
    assert.equal(tracks.every((track) => track.stopped), true);
  });
});
