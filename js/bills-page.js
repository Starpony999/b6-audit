// Opens Bills inside the main app. The Bills code and styles are fetched the
// first time someone opens the page, so no other page waits for them.

let app = null;
let loading = null;
let pending = null;

function loadStyles() {
  const href = new URL("../bills/css/bills.css", import.meta.url).href;
  return new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => {
      link.remove();
      reject(new Error("Bills styles did not load."));
    };
    document.head.appendChild(link);
  });
}

function loadApp() {
  if (!loading) {
    loading = Promise.all([import("../bills/js/app.js"), loadStyles()]).then(([module]) => {
      app = module;
      return module;
    }).catch((err) => {
      loading = null;
      throw err;
    });
  }
  return loading;
}

function showNote(host, text) {
  host.textContent = "";
  const title = document.createElement("h1");
  title.textContent = "Bills";
  const note = document.createElement("p");
  note.className = "muted";
  note.setAttribute("role", "status");
  note.textContent = text;
  host.append(title, note);
}

export function renderBillsPage(host, route, ctx) {
  if (!host) return Promise.resolve();
  // Bills signs in with the admin's own account, so a preview would show and
  // change the admin's bills instead of the viewed person's.
  if (ctx && ctx.viewingAs) {
    resetBillsPage();
    showNote(host, "Bills can't be previewed while you're viewing the app as someone else. Tap Exit to use Bills with your own account.");
    return Promise.resolve();
  }
  if (app) {
    app.openBills(host, route);
    return Promise.resolve();
  }
  pending = { host, route };
  showNote(host, "Loading bills…");
  return loadApp().then((module) => {
    const next = pending;
    pending = null;
    if (next) module.openBills(next.host, next.route);
  }).catch((err) => {
    console.warn("Bills did not open", err);
    if (!pending) return;
    pending = null;
    showNote(host, "Bills didn't load. Check your connection, then reload the page.");
  });
}

// Forget the loaded bills when the account changes.
export function resetBillsPage() {
  pending = null;
  if (app) app.resetBills();
}
