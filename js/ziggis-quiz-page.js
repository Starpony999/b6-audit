// Opens Drink Quiz inside the main app. The code, styles, and questions are
// fetched the first time someone opens the page, so no other page waits for them.

let app = null;
let loading = null;
let pending = null;

function loadStyles() {
  const href = new URL("../css/ziggis-quiz.css", import.meta.url).href;
  return new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => {
      link.remove();
      reject(new Error("Drink Quiz styles did not load."));
    };
    document.head.appendChild(link);
  });
}

function loadApp() {
  if (!loading) {
    loading = Promise.all([import("./ziggis-quiz-app.js"), loadStyles()]).then(([module]) => {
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
  title.textContent = "Drink Quiz";
  const note = document.createElement("p");
  note.className = "muted";
  note.setAttribute("role", "status");
  note.textContent = text;
  host.append(title, note);
}

export function renderZiggisQuizPage(host, route, context) {
  if (!host) return Promise.resolve();
  pending = { route, context };
  if (app) {
    app.renderZiggisQuiz(host, route, context);
    return Promise.resolve();
  }
  showNote(host, "Loading…");
  return loadApp().then(() => {
    if (!pending) return;
    app.renderZiggisQuiz(host, pending.route, pending.context);
  }).catch(() => {
    if (pending) showNote(host, "Drink Quiz did not load. Check the connection, then open this page again.");
  });
}

export function resetZiggisQuizPage() {
  pending = null;
  if (app) app.resetZiggisQuiz();
  const host = document.getElementById("ziggisQuizRoot");
  if (host) host.textContent = "";
}
