// The required profile photo step. The picture is still saved with
// setProfilePhoto, the same way Settings saves one.

import {
  PHOTO_ZOOM_MAX,
  PHOTO_ZOOM_MIN,
  avatarDataUrlFromImage,
  clampPhotoZoom,
  cropSourceRect,
  initialsFor,
  loadAvatarImage,
  settledPan,
} from "./profile.js";

const PREVIEW_PX = 320;

export function photoSourceButtons(env) {
  const phone = !!(env && env.phone);
  const webcam = !!(env && env.webcam);
  const ipad = !!(env && env.ipad);
  const buttons = [];
  if (ipad) {
    // iPad: one button with no capture attribute. iPadOS then shows its own
    // chooser (Photo Library, Take Photo, Choose File). The earlier fix sent
    // "Take a photo" straight into the native camera with capture="user", and
    // on iPad that camera preview can come up fully black.
    buttons.push({
      id: "library",
      label: "Add a photo",
      retakeLabel: "Choose again",
      input: "library",
      accept: "image/*",
    });
  } else if (phone) {
    buttons.push({
      id: "camera",
      label: "Take a photo",
      retakeLabel: "Retake",
      input: "camera",
      accept: "image/*",
      capture: "user",
    });
  } else if (webcam) {
    buttons.push({
      id: "webcam",
      label: "Take a photo",
      retakeLabel: "Retake",
      input: "webcam",
      accept: "image/*",
    });
  }
  if (!ipad) buttons.push({
    id: "library",
    label: "Choose a photo",
    retakeLabel: "Choose again",
    input: "library",
    accept: "image/*",
  });
  buttons.forEach((button, index) => { button.primary = index === 0; });
  return buttons;
}

export function detectPhotoEnvironment(win) {
  const w = win || (typeof window !== "undefined" ? window : null);
  if (!w || !w.navigator) return { phone: false, webcam: false };
  let coarse = false;
  let noHover = false;
  try {
    coarse = !!(w.matchMedia && w.matchMedia("(pointer: coarse)").matches);
    noHover = !!(w.matchMedia && w.matchMedia("(hover: none)").matches);
  } catch (err) {
    coarse = false;
    noHover = false;
  }
  const nav = w.navigator;
  const ua = String(nav.userAgent || "");
  const mobileUa = /Android|iPhone|iPad|iPod/i.test(ua) || /\bMobile\b/i.test(ua);
  // A phone or tablet. A touch-screen laptop still has a mouse, so it keeps
  // the computer buttons (choose a file, and the webcam when it is there).
  // iPadOS Safari sends a desktop Macintosh user agent, but it is a touch tablet.
  const ipadOs = /Macintosh/i.test(ua) && Number(nav.maxTouchPoints || 0) > 1;
  const phone = mobileUa || ipadOs || (coarse && noHover);
  const webcam = !!(nav.mediaDevices && typeof nav.mediaDevices.getUserMedia === "function");
  const ipad = ipadOs || /iPad/i.test(ua);
  return { phone, webcam: webcam && !phone, ipad };
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function button(label, primary) {
  const el = document.createElement("button");
  el.type = "button";
  el.textContent = label;
  if (!primary) el.className = "secondary";
  return el;
}

export function mountRequiredPhoto(root, options) {
  const opts = options || {};
  const user = opts.user || {};
  const environment = opts.environment || detectPhotoEnvironment(window);
  const sources = photoSourceButtons(environment);
  clear(root);
  root.classList.add("photo-gate");

  let image = null;
  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let busy = false;
  let stream = null;
  let dead = false;
  let drag = null;

  const stage = document.createElement("div");
  stage.className = "photo-gate-stage";
  const frame = document.createElement("div");
  frame.className = "photo-gate-frame is-empty";
  const empty = document.createElement("div");
  empty.className = "photo-gate-empty";
  const initials = document.createElement("span");
  initials.className = "photo-gate-initials";
  initials.textContent = initialsFor(user);
  empty.appendChild(initials);
  const canvas = document.createElement("canvas");
  canvas.width = PREVIEW_PX;
  canvas.height = PREVIEW_PX;
  canvas.hidden = true;
  canvas.setAttribute("aria-label", "Profile photo preview");
  const video = document.createElement("video");
  video.hidden = true;
  video.autoplay = true;
  video.muted = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  video.setAttribute("muted", "");
  video.setAttribute("autoplay", "");
  frame.append(canvas, video, empty);
  stage.appendChild(frame);

  const hint = document.createElement("p");
  hint.className = "muted photo-gate-hint";
  hint.textContent = "Drag the photo to center it. Use the slider to zoom.";
  hint.hidden = true;

  const zoomLabel = document.createElement("label");
  zoomLabel.className = "photo-zoom";
  zoomLabel.hidden = true;
  zoomLabel.appendChild(document.createTextNode("Zoom"));
  const zoomInput = document.createElement("input");
  zoomInput.type = "range";
  zoomInput.min = String(PHOTO_ZOOM_MIN);
  zoomInput.max = String(PHOTO_ZOOM_MAX);
  zoomInput.step = "0.01";
  zoomInput.value = "1";
  zoomInput.setAttribute("aria-label", "Zoom photo");
  zoomLabel.appendChild(zoomInput);

  const actions = document.createElement("div");
  actions.className = "photo-gate-actions";
  const snapRow = document.createElement("div");
  snapRow.className = "photo-gate-actions";
  snapRow.hidden = true;
  const useShot = button("Use this photo", true);
  const cancelShot = button("Cancel", false);
  snapRow.append(useShot, cancelShot);

  const save = button("Save photo", true);
  save.classList.add("photo-gate-save");
  save.hidden = true;

  const status = document.createElement("p");
  status.className = "muted";
  status.setAttribute("role", "status");

  const inputs = {};
  sources.forEach((spec) => {
    const el = button(spec.label, spec.primary);
    el.dataset.source = spec.id;
    actions.appendChild(el);
    if (spec.input === "camera" || spec.input === "library") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = spec.accept;
      input.className = "visually-hidden";
      input.tabIndex = -1;
      input.setAttribute("aria-hidden", "true");
      if (spec.capture) input.setAttribute("capture", spec.capture);
      input.addEventListener("change", () => {
        const picked = input.files && input.files[0];
        input.value = "";
        if (picked) useFile(picked);
      });
      inputs[spec.input] = input;
      el.addEventListener("click", () => input.click());
    } else {
      el.addEventListener("click", () => openWebcam());
    }
  });

  const ipadNote = document.createElement("p");
  ipadNote.className = "muted photo-gate-ipad-note";
  ipadNote.textContent = "Pick a photo from your library, or take one. If the camera preview is black, close it and pick a photo from your library instead.";
  ipadNote.hidden = !environment.ipad;

  root.append(stage, hint, zoomLabel, actions, snapRow, ipadNote, save, status);
  Object.keys(inputs).forEach((key) => root.appendChild(inputs[key]));

  function setStatus(message, isError) {
    status.textContent = message || "";
    status.className = isError ? "error" : "muted";
  }

  function paintActions() {
    const hasImage = !!image;
    actions.querySelectorAll("button").forEach((el) => {
      const spec = sources.find((item) => item.id === el.dataset.source);
      if (!spec) return;
      el.textContent = hasImage ? spec.retakeLabel : spec.label;
      el.disabled = busy;
    });
    const cameraOpen = !snapRow.hidden;
    save.hidden = !hasImage || cameraOpen;
    save.disabled = busy || !hasImage;
    save.textContent = busy && hasImage && status.textContent === "Saving…" ? "Saving…" : "Save photo";
    zoomInput.disabled = busy;
    useShot.disabled = busy;
    cancelShot.disabled = busy;
  }

  function showEmpty() {
    frame.classList.add("is-empty");
    frame.classList.remove("is-ready");
    empty.hidden = false;
    canvas.hidden = true;
    video.hidden = true;
    hint.hidden = true;
    zoomLabel.hidden = true;
    actions.hidden = false;
    snapRow.hidden = true;
    paintActions();
  }

  function showPreview() {
    frame.classList.remove("is-empty");
    frame.classList.add("is-ready");
    empty.hidden = true;
    canvas.hidden = false;
    video.hidden = true;
    hint.hidden = false;
    zoomLabel.hidden = false;
    actions.hidden = false;
    snapRow.hidden = true;
    zoomInput.value = String(zoom);
    draw();
    paintActions();
  }

  function showWebcam() {
    frame.classList.remove("is-empty", "is-ready");
    empty.hidden = true;
    canvas.hidden = true;
    video.hidden = false;
    hint.hidden = true;
    zoomLabel.hidden = true;
    actions.hidden = true;
    snapRow.hidden = false;
    save.hidden = true;
  }

  function draw() {
    const ctx = canvas.getContext("2d");
    if (!ctx || !image) return;
    const edge = canvas.width;
    const rect = cropSourceRect(image.naturalWidth || image.width, image.naturalHeight || image.height, edge, zoom, panX, panY);
    ctx.clearRect(0, 0, edge, edge);
    ctx.save();
    ctx.beginPath();
    ctx.arc(edge / 2, edge / 2, edge / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = "#F0E5D1";
    ctx.fillRect(0, 0, edge, edge);
    ctx.drawImage(image, rect.sx, rect.sy, rect.size, rect.size, 0, 0, edge, edge);
    ctx.restore();
  }

  function settle() {
    if (!image) return;
    const next = settledPan(image.naturalWidth || image.width, image.naturalHeight || image.height, canvas.width, zoom, panX, panY);
    panX = next.panX;
    panY = next.panY;
  }

  async function useFile(file) {
    stopCamera();
    busy = true;
    paintActions();
    setStatus("Preparing photo…");
    try {
      const next = await loadAvatarImage(file);
      if (dead) return;
      image = next;
      zoom = 1;
      panX = 0;
      panY = 0;
      showPreview();
      setStatus("");
    } catch (err) {
      if (dead) return;
      if (image) showPreview();
      else showEmpty();
      setStatus(err.message || "Could not read that photo.", true);
    } finally {
      busy = false;
      if (!dead) paintActions();
    }
  }

  function stopCamera() {
    if (stream) {
      stream.getTracks().forEach((track) => {
        try { track.stop(); } catch (err) {}
      });
      stream = null;
    }
    video.srcObject = null;
  }

  async function openWebcam() {
    if (busy || dead) return;
    const media = navigator.mediaDevices;
    if (!media || typeof media.getUserMedia !== "function") {
      setStatus("The camera isn't available. Choose a photo instead.", true);
      return;
    }
    busy = true;
    paintActions();
    setStatus("Opening the camera…");
    let opened = null;
    try {
      try {
        opened = await media.getUserMedia({
          audio: false,
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 1280 } },
        });
      } catch (err) {
        opened = await media.getUserMedia({ audio: false, video: true });
      }
      if (dead) {
        opened.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = opened;
      video.srcObject = stream;
      // Show the video before playing it; Safari can render a black frame
      // if play() starts while the element is still hidden.
      showWebcam();
      await video.play();
      setStatus("Look at the camera, then tap Use this photo.");
    } catch (err) {
      if (opened) opened.getTracks().forEach((track) => track.stop());
      if (dead) return;
      if (image) showPreview();
      else showEmpty();
      setStatus("The camera isn't available. Choose a photo instead.", true);
    } finally {
      busy = false;
      if (!dead) paintActions();
    }
  }

  function snapshotVideo() {
    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    const shot = document.createElement("canvas");
    shot.width = width;
    shot.height = height;
    const ctx = shot.getContext("2d");
    if (!ctx) throw new Error("Could not read that photo.");
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, width, height);
    return new Promise((resolve, reject) => {
      shot.toBlob((blob) => {
        if (!blob) {
          reject(new Error("Could not read that photo."));
          return;
        }
        resolve(new File([blob], "profile.jpg", { type: "image/jpeg" }));
      }, "image/jpeg", 0.92);
    });
  }

  useShot.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    paintActions();
    setStatus("Preparing photo…");
    try {
      const file = await snapshotVideo();
      stopCamera();
      await useFile(file);
    } catch (err) {
      if (!dead) setStatus(err.message || "Could not read that photo.", true);
    } finally {
      busy = false;
      if (!dead) paintActions();
    }
  });

  cancelShot.addEventListener("click", () => {
    stopCamera();
    if (image) showPreview();
    else showEmpty();
    setStatus("");
  });

  zoomInput.addEventListener("input", () => {
    zoom = clampPhotoZoom(zoomInput.value);
    settle();
    draw();
  });

  canvas.addEventListener("pointerdown", (event) => {
    if (!image || busy) return;
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      panX,
      panY,
    };
    try { canvas.setPointerCapture(event.pointerId); } catch (err) {}
    frame.classList.add("is-dragging");
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const bounds = canvas.getBoundingClientRect();
    const scaleX = canvas.width / (bounds.width || canvas.width);
    const scaleY = canvas.height / (bounds.height || canvas.height);
    panX = drag.panX + (event.clientX - drag.x) * scaleX;
    panY = drag.panY + (event.clientY - drag.y) * scaleY;
    settle();
    draw();
  });
  function endDrag(event) {
    if (!drag || (event && drag.id !== event.pointerId)) return;
    drag = null;
    frame.classList.remove("is-dragging");
  }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  save.addEventListener("click", async () => {
    if (!image || busy) return;
    busy = true;
    setStatus("Saving…");
    paintActions();
    try {
      const dataUrl = avatarDataUrlFromImage(image, {
        zoom,
        panX,
        panY,
        frame: canvas.width,
      });
      const saved = await opts.savePhoto(dataUrl);
      if (dead) return;
      setStatus("Photo saved.");
      if (opts.onSaved) opts.onSaved(saved);
    } catch (err) {
      if (dead) return;
      setStatus(err.message || "Could not save that photo.", true);
    } finally {
      busy = false;
      if (!dead) paintActions();
    }
  });

  showEmpty();

  return {
    destroy() {
      dead = true;
      stopCamera();
      clear(root);
    },
  };
}
