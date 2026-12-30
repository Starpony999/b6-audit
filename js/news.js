import { api } from "./api.js";
import { sanitizeNewsFragment, sanitizeNewsHtml } from "./news-sanitize.js";
import { isAdmin } from "./roles.js";

function clear(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

function brandLabel(brand) {
  if (brand === "ranch") return "Pizza Ranch";
  if (brand === "ziggis") return "Ziggi's";
  return brand || "";
}

function sourceStoreLabel(raw) {
  return String(raw || "").split(/[,\s]+/).filter(Boolean).map((code) => {
    if (code === "WPR") return "Wentzville";
    if (code === "CPR") return "Cottleville";
    return code;
  }).join(", ");
}

function formatDay(key) {
  const match = String(key || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return key || "";
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function canSeeNewsLink(user, me) {
  if (!user) return false;
  if (me && me.canSeeNews === true) return true;
  if (user.canSeeNews === true) return true;
  if (me && me.canSeeNews === false) return false;
  if (user.canSeeNews === false) return false;
  return isAdmin(user);
}

export async function renderNewsPage(root, ctx) {
  if (!root) return;
  clear(root);
  const heading = document.createElement("h1");
  heading.textContent = "News";
  root.appendChild(heading);
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "Manager updates from Pizza Ranch and Ziggi's. Newest first.";
  root.appendChild(note);

  const status = document.createElement("p");
  status.className = "muted";
  status.id = "newsStatus";
  status.textContent = "Loading news…";
  root.appendChild(status);

  let data;
  try {
    data = await api("listNews", ctx && ctx.brand ? { brand: ctx.brand } : {});
  } catch (err) {
    status.textContent = err.message || "Could not load news.";
    if (ctx && ctx.onAuthError) ctx.onAuthError(err);
    return;
  }
  status.remove();

  const toolbar = document.createElement("div");
  toolbar.className = "news-toolbar";
  if (data.admin && (data.brands || []).length > 1) {
    const filter = document.createElement("label");
    filter.className = "news-filter";
    filter.append("Brand ");
    const select = document.createElement("select");
    select.id = "newsBrandFilter";
    [["all", "All brands"], ["ranch", "Pizza Ranch"], ["ziggis", "Ziggi's"]].forEach(([value, label]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      if ((ctx && ctx.brand) === value || (!ctx.brand && value === "all")) option.selected = true;
      select.appendChild(option);
    });
    select.addEventListener("change", () => {
      renderNewsPage(root, Object.assign({}, ctx, { brand: select.value === "all" ? "" : select.value }));
    });
    filter.appendChild(select);
    toolbar.appendChild(filter);
  }
  if (!data.newsVisibleToManagers && data.admin) {
    const hidden = document.createElement("p");
    hidden.className = "news-admin-note";
    hidden.textContent = "News is hidden from managers until an admin turns on “News visible to managers” in Settings.";
    toolbar.appendChild(hidden);
  }
  root.appendChild(toolbar);

  const list = document.createElement("div");
  list.className = "news-list";
  list.id = "newsList";
  const articles = data.articles || [];
  if (!articles.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No articles yet.";
    list.appendChild(empty);
  }
  articles.forEach((article) => {
    list.appendChild(articleCard(article, data, root, ctx));
  });
  root.appendChild(list);
}

function articleCard(article, data, root, ctx) {
  const card = document.createElement("article");
  card.className = "card news-card" + (article.read ? " is-read" : "");
  card.dataset.articleId = article.articleId;

  const top = document.createElement("button");
  top.type = "button";
  top.className = "news-card-toggle";
  const title = document.createElement("strong");
  title.textContent = article.title || "Untitled";
  const meta = document.createElement("span");
  meta.className = "muted news-card-meta";
  const bits = [brandLabel(article.brand)];
  if (article.issueDate) bits.push("Issue " + formatDay(article.issueDate));
  if (article.expiresAt || article.expiresOn) bits.push("Expires " + formatDay(article.expiresAt || article.expiresOn));
  const stores = sourceStoreLabel(article.sourceStores);
  if (stores) bits.push("From " + stores);
  bits.push(article.read ? "Read" : "Unread");
  if (article.hidden) bits.push("Hidden");
  meta.textContent = bits.join(" · ");
  top.append(title, meta);
  card.appendChild(top);

  const body = document.createElement("div");
  body.className = "news-card-body";
  body.hidden = true;
  const html = document.createElement("div");
  html.className = "news-article-html";
  const safe = sanitizeNewsFragment(article.html || "", document);
  if (safe) html.appendChild(safe);
  else html.textContent = sanitizeNewsHtml(article.html || "");
  body.appendChild(html);

  const actions = document.createElement("p");
  actions.className = "nav-row news-card-actions";
  if (!article.read) {
    const readBtn = document.createElement("button");
    readBtn.type = "button";
    readBtn.textContent = "Mark read";
    readBtn.addEventListener("click", async () => {
      readBtn.disabled = true;
      try {
        await api("markNewsRead", { articleId: article.articleId });
        await renderNewsPage(root, ctx);
      } catch (err) {
        readBtn.disabled = false;
        window.alert(err.message || "Could not mark that article read.");
      }
    });
    actions.appendChild(readBtn);
  }
  body.appendChild(actions);

  if (article.canSeeReadReport) {
    const report = document.createElement("div");
    report.className = "news-unread";
    const readBy = document.createElement("p");
    readBy.className = "muted";
    readBy.textContent = (article.readBy || []).length
      ? "Read: " + article.readBy.map((person) => person.name || person.email).join(", ")
      : "Read: nobody yet";
    const unread = document.createElement("p");
    unread.className = "muted";
    unread.textContent = (article.unread || []).length
      ? "Not read yet: " + article.unread.map((person) => person.name || person.email).join(", ")
      : "Not read yet: nobody";
    report.append(readBy, unread);
    body.appendChild(report);
  }

  if (data.admin) {
    const admin = document.createElement("div");
    admin.className = "news-admin-tools";
    const expiryLabel = document.createElement("label");
    expiryLabel.textContent = "Expiry date ";
    const expiry = document.createElement("input");
    expiry.type = "date";
    expiry.value = article.expiresAt || article.expiresOn || "";
    expiry.addEventListener("change", async () => {
      try {
        await api("updateNewsExpiry", { articleId: article.articleId, expiresAt: expiry.value });
        await renderNewsPage(root, ctx);
      } catch (err) {
        window.alert(err.message || "Could not save that expiry date.");
      }
    });
    expiryLabel.appendChild(expiry);
    admin.appendChild(expiryLabel);
    const hideBtn = document.createElement("button");
    hideBtn.type = "button";
    hideBtn.className = "secondary";
    hideBtn.textContent = article.hidden ? "Hidden" : "Hide";
    hideBtn.disabled = !!article.hidden;
    hideBtn.addEventListener("click", async () => {
      if (!window.confirm("Hide this article from News?")) return;
      await api("hideNewsArticle", { articleId: article.articleId });
      await renderNewsPage(root, ctx);
    });
    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "secondary";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", async () => {
      if (!window.confirm("Delete this article? It will not come back from a later email.")) return;
      await api("deleteNewsArticle", { articleId: article.articleId });
      await renderNewsPage(root, ctx);
    });
    admin.append(hideBtn, deleteBtn);
    body.appendChild(admin);
  }

  top.addEventListener("click", () => {
    body.hidden = !body.hidden;
    card.classList.toggle("is-open", !body.hidden);
  });
  card.appendChild(body);
  return card;
}

export function renderNewsSettingsCard(user, ctx) {
  if (!user || !isAdmin(user) || (ctx && ctx.viewingAs)) return null;
  const card = document.createElement("section");
  card.className = "card";
  card.id = "settings-news";
  const title = document.createElement("h2");
  title.textContent = "News";
  const note = document.createElement("p");
  note.className = "muted";
  note.textContent = "News stays admin-only until this switch is on. After that, managers and up can read articles for their brand.";
  const visibleLabel = document.createElement("label");
  visibleLabel.className = "settings-option";
  const visible = document.createElement("input");
  visible.type = "checkbox";
  visible.id = "newsVisibleToManagers";
  visible.checked = !!(ctx && ctx.newsVisibleToManagers);
  const visibleCopy = document.createElement("span");
  visibleCopy.innerHTML = "<strong>News visible to managers</strong><span class=\"muted\">When this is off, only admins see News and no read to-dos are created.</span>";
  visibleLabel.append(visible, visibleCopy);
  const weeksLabel = document.createElement("label");
  weeksLabel.textContent = "Default article lifetime (weeks)";
  const weeks = document.createElement("input");
  weeks.type = "number";
  weeks.min = "1";
  weeks.max = "52";
  weeks.id = "newsDefaultLifetimeWeeks";
  weeks.value = String((ctx && ctx.newsDefaultLifetimeWeeks) || 4);
  const save = document.createElement("button");
  save.type = "button";
  save.textContent = "Save news settings";
  const status = document.createElement("p");
  status.className = "muted";
  status.id = "newsSettingsStatus";
  save.addEventListener("click", async () => {
    save.disabled = true;
    try {
      const saved = await api("setNewsSettings", {
        newsVisibleToManagers: visible.checked,
        newsDefaultLifetimeWeeks: Number(weeks.value),
      });
      status.textContent = "Saved.";
      if (ctx && ctx.onNewsSettings) ctx.onNewsSettings(saved);
    } catch (err) {
      status.textContent = err.message || "Could not save news settings.";
    }
    save.disabled = false;
  });
  card.append(title, note, visibleLabel, weeksLabel, weeks, save, status);
  api("getNewsSettings").then((settings) => {
    visible.checked = settings.newsVisibleToManagers === true;
    weeks.value = String(settings.newsDefaultLifetimeWeeks || 4);
  }).catch(() => {});
  return card;
}
