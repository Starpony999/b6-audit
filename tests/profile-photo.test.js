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

  assert.equal(forcedSessionRoute(null, { name: "links" }), null);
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
  assert.deepEqual(iphone, { phone: true, webcam: false });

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
  assert.deepEqual(computer, { phone: false, webcam: true });

  const noCamera = detectPhotoEnvironment({
    matchMedia: () => ({ matches: false }),
    navigator: { maxTouchPoints: 0, userAgent: "Mozilla/5.0", mediaDevices: {} },
  });
  assert.deepEqual(noCamera, { phone: false, webcam: false });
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
