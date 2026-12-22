// Add to Home Screen. The button hides when the page is already opened
// from the home screen. Android can use the browser's install prompt.
// Everywhere else, we show short steps in plain language.

export const INSTALL_NAME = "B6 Audits";
export const INSTALL_BUTTON_LABEL = "Add to Home Screen";

const GUIDE_TITLE = "Add B6 Audits to your home screen";
const GUIDE_INTRO = "It will sit with your other apps and open full screen, in one tap.";

export const INSTALL_GUIDES = {
  ios: {
    steps: [
      { icon: "share", text: "Tap the Share button at the bottom of Safari." },
      { icon: "add", text: "Scroll down and tap \"Add to Home Screen\"." },
      { icon: "check", text: "Tap \"Add\"." },
    ],
    tip: "If you opened this link inside another app, like Messages, WhatsApp, or Mail, tap the Safari icon first.",
  },
  android: {
    steps: [
      { icon: "menu", text: "Tap the three-dot menu in the corner of Chrome." },
      { icon: "add", text: "Tap \"Add to Home screen\" or \"Install app\"." },
    ],
    tip: "If you don't see those choices, open this page in Chrome and try again.",
  },
  desktop: {
    steps: [
      { icon: "install", text: "Look for the install icon in the address bar." },
      { icon: "menu", text: "Or open the browser menu and choose Install." },
    ],
    tip: "",
  },
};

const OTHER_IOS_BROWSER = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA|FBAN|FBAV|Instagram|Line\//i;

export function installEnvironment(win) {
  const nav = (win && win.navigator) || {};
  let displayMode = "browser";
  try {
    if (win && typeof win.matchMedia === "function") {
      if (win.matchMedia("(display-mode: standalone)").matches) displayMode = "standalone";
      else if (win.matchMedia("(display-mode: fullscreen)").matches) displayMode = "fullscreen";
      else if (win.matchMedia("(display-mode: minimal-ui)").matches) displayMode = "minimal-ui";
    }
  } catch (err) {
    displayMode = "browser";
  }
  return {
    userAgent: String(nav.userAgent || ""),
    platform: String(nav.platform || ""),
    maxTouchPoints: Number(nav.maxTouchPoints || 0),
    standalone: nav.standalone === true,
    displayMode: displayMode,
  };
}

export function isInstalledDisplay(env) {
  if (!env) return false;
  if (env.standalone === true) return true;
  return env.displayMode === "standalone"
    || env.displayMode === "fullscreen"
    || env.displayMode === "minimal-ui";
}

export function installPlatform(env) {
  const source = env || {};
  const ua = String(source.userAgent || "");
  const platform = String(source.platform || "");
  const touch = Number(source.maxTouchPoints || 0);
  const ios = /iPad|iPhone|iPod/i.test(ua) || (platform === "MacIntel" && touch > 1);
  if (ios) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

export function isIosSafari(env) {
  if (installPlatform(env) !== "ios") return false;
  const ua = String((env && env.userAgent) || "");
  if (OTHER_IOS_BROWSER.test(ua)) return false;
  return true;
}

export function installGuide(env) {
  const platform = installPlatform(env);
  const source = INSTALL_GUIDES[platform];
  const guide = {
    platform: platform,
    title: GUIDE_TITLE,
    intro: GUIDE_INTRO,
    steps: source.steps.map(function (step) {
      return { icon: step.icon, text: step.text };
    }),
    tip: source.tip,
  };
  if (platform === "ios" && !isIosSafari(env)) {
    guide.intro = "On an iPhone or iPad this works in Safari. Open this page in Safari, then follow the steps below.";
  }
  return guide;
}

export function chooseInstallAction(env, promptEvent) {
  if (isInstalledDisplay(env)) return { type: "hide" };
  if (promptEvent && typeof promptEvent.prompt === "function") return { type: "prompt" };
  return { type: "guide", guide: installGuide(env) };
}

function markedInstalled(win) {
  const doc = win && win.document;
  const root = doc && doc.documentElement;
  return !!(root && root.classList && root.classList.contains("is-installed"));
}

export function offersInstall(win) {
  if (markedInstalled(win)) return false;
  return !isInstalledDisplay(installEnvironment(win));
}

export function createInstallLink(doc) {
  const win = doc && doc.defaultView;
  if (win && !offersInstall(win)) return null;
  if (!win && doc && doc.documentElement && doc.documentElement.classList && doc.documentElement.classList.contains("is-installed")) {
    return null;
  }
  if (!doc || typeof doc.createElement !== "function") return null;
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "link-card";
  button.setAttribute("data-install", "");
  button.setAttribute("data-install-trigger", "");
  button.textContent = INSTALL_BUTTON_LABEL;
  return button;
}

function hideInstallOffers(doc) {
  if (!doc) return;
  if (doc.documentElement && doc.documentElement.classList) {
    doc.documentElement.classList.add("is-installed");
  }
  if (typeof doc.querySelectorAll === "function") {
    doc.querySelectorAll("[data-install]").forEach(function (el) {
      el.hidden = true;
    });
  }
}

function closeNav(doc) {
  const drawer = doc.getElementById("navDrawer");
  const backdrop = doc.getElementById("navDrawerBackdrop");
  const toggle = doc.getElementById("navToggle");
  if (drawer) drawer.hidden = true;
  if (backdrop) backdrop.hidden = true;
  if (toggle) toggle.setAttribute("aria-expanded", "false");
  if (doc.documentElement && doc.documentElement.classList) {
    doc.documentElement.classList.remove("nav-drawer-open");
  }
}

function closeInstallDialog(doc) {
  const dialog = doc.getElementById("installDialog");
  if (!dialog) return;
  if (typeof dialog.close === "function" && dialog.open) dialog.close();
  if (typeof dialog.removeAttribute === "function") dialog.removeAttribute("open");
  if (dialog.classList) dialog.classList.remove("install-dialog-fallback");
}

const SVG_NS = "http://www.w3.org/2000/svg";
const STEP_PATHS = {
  share: [
    "M12 15V4",
    "M8 8l4-4 4 4",
    "M6 12H5a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6a1 1 0 0 0-1-1h-1",
  ],
  add: [
    "M8 4h8a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z",
    "M12 8v8",
    "M8 12h8",
  ],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  install: [
    "M12 4v9",
    "M8 9l4 4 4-4",
    "M5 15v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4",
  ],
};

function stepIcon(doc, name) {
  if (!doc.createElementNS) return doc.createElement("span");
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "28");
  svg.setAttribute("height", "28");
  svg.setAttribute("aria-hidden", "true");
  if (name === "menu") {
    [6, 12, 18].forEach(function (cy) {
      const dot = doc.createElementNS(SVG_NS, "circle");
      dot.setAttribute("cx", "12");
      dot.setAttribute("cy", String(cy));
      dot.setAttribute("r", "1.7");
      dot.setAttribute("fill", "currentColor");
      svg.appendChild(dot);
    });
    return svg;
  }
  (STEP_PATHS[name] || STEP_PATHS.check).forEach(function (d) {
    const path = doc.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.8");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
  });
  return svg;
}

function fillGuide(doc, guide) {
  const title = doc.getElementById("installDialogTitle");
  const intro = doc.getElementById("installDialogIntro");
  const steps = doc.getElementById("installDialogSteps");
  const tip = doc.getElementById("installDialogTip");
  if (title) title.textContent = guide.title;
  if (intro) intro.textContent = guide.intro;
  if (tip) {
    tip.textContent = guide.tip || "";
    tip.hidden = !guide.tip;
  }
  if (!steps) return;
  while (steps.firstChild) steps.removeChild(steps.firstChild);
  guide.steps.forEach(function (step, index) {
    const item = doc.createElement("li");
    item.className = "install-step";
    const mark = doc.createElement("span");
    mark.className = "install-step-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.appendChild(stepIcon(doc, step.icon));
    const copy = doc.createElement("p");
    const label = doc.createElement("strong");
    label.textContent = "Step " + (index + 1);
    copy.appendChild(label);
    copy.appendChild(doc.createTextNode(step.text));
    item.appendChild(mark);
    item.appendChild(copy);
    steps.appendChild(item);
  });
}

function showInstallDialog(dialog) {
  if (typeof dialog.showModal === "function") {
    try {
      if (!dialog.open) dialog.showModal();
      return;
    } catch (err) {}
  }
  dialog.setAttribute("open", "");
  if (dialog.classList) dialog.classList.add("install-dialog-fallback");
}

function openGuide(win) {
  const doc = win.document;
  const guide = installGuide(installEnvironment(win));
  fillGuide(doc, guide);
  const dialog = doc.getElementById("installDialog");
  if (!dialog) return;
  showInstallDialog(dialog);
  const title = doc.getElementById("installDialogTitle");
  if (title && typeof title.focus === "function") title.focus();
}

function registerPassThroughWorker(nav) {
  if (!nav || !nav.serviceWorker || typeof nav.serviceWorker.register !== "function") return;
  try {
    const script = new URL("../sw.js", import.meta.url);
    nav.serviceWorker.register(script, { updateViaCache: "none" }).catch(function () {});
  } catch (err) {}
}

export function startInstallOffer(win) {
  if (!win || !win.document || typeof win.addEventListener !== "function") return;
  const doc = win.document;
  let deferred = null;
  if (!offersInstall(win)) hideInstallOffers(doc);

  win.addEventListener("beforeinstallprompt", function (event) {
    if (event && typeof event.preventDefault === "function") event.preventDefault();
    deferred = event;
  });
  win.addEventListener("appinstalled", function () {
    deferred = null;
    hideInstallOffers(doc);
    closeInstallDialog(doc);
  });

  doc.addEventListener("click", function (event) {
    const target = event.target;
    const trigger = target && typeof target.closest === "function"
      ? target.closest("[data-install-trigger]")
      : null;
    if (!trigger) return;
    event.preventDefault();
    closeNav(doc);
    if (markedInstalled(win) || !offersInstall(win)) {
      hideInstallOffers(doc);
      return;
    }
    const action = chooseInstallAction(installEnvironment(win), deferred);
    if (action.type === "hide") {
      hideInstallOffers(doc);
      return;
    }
    if (action.type === "prompt") {
      const promptEvent = deferred;
      deferred = null;
      Promise.resolve()
        .then(function () { return promptEvent.prompt(); })
        .then(function () { return promptEvent.userChoice; })
        .then(function (choice) {
          if (choice && choice.outcome === "accepted") hideInstallOffers(doc);
        })
        .catch(function () {
          openGuide(win);
        });
      return;
    }
    openGuide(win);
  });

  const close = doc.getElementById("installDialogClose");
  if (close) close.addEventListener("click", function () { closeInstallDialog(doc); });
  const dialog = doc.getElementById("installDialog");
  if (dialog) {
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) closeInstallDialog(doc);
    });
    dialog.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeInstallDialog(doc);
    });
  }
  registerPassThroughWorker(win.navigator);
}
