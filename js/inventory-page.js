// Opens Inventory / Order. The code and styles are fetched the first time
// someone opens the page, so no other page waits for them.

let app = null;
let loading = null;
let pending = null;

function loadStyles() {
  const href = new URL("../css/inventory.css", import.meta.url).href;
  return new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => {
      link.remove();
      reject(new Error("Inventory styles did not load."));
    };
    document.head.appendChild(link);
  });
}

function loadApp() {
  if (!loading) {
    loading = Promise.all([import("./inventory-app.js"), loadStyles()]).then(([module]) => {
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
  title.textContent = "Inventory / Order";
  const note = document.createElement("p");
  note.className = "muted";
  note.setAttribute("role", "status");
  note.textContent = text;
  host.append(title, note);
}

export function renderInventoryPage(host, route, context) {
  if (!host) return Promise.resolve();
  pending = { route, context };
  if (app) {
    app.renderInventory(host, route, context);
    return Promise.resolve();
  }
  showNote(host, "Loading…");
  return loadApp().then(() => {
    if (!pending) return;
    app.renderInventory(host, pending.route, pending.context);
  }).catch(() => {
    if (pending) showNote(host, "Inventory did not load. Check the connection, then open this page again.");
  });
}

export function resetInventoryPage() {
  pending = null;
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const key = localStorage.key(i);
      if (key && key.indexOf("b6inventory.load.v1:") === 0) localStorage.removeItem(key);
    }
  } catch (err) {}
  if (app) app.resetInventory();
  const host = document.getElementById("inventoryRoot");
  if (host) host.textContent = "";
}

// Leaving Inventory / Order for another page hides it; stop reading the count.
export function pauseInventoryPageRefresh() {
  if (app) app.pauseInventoryRefresh();
}
