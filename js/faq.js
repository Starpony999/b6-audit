// Pizza Ranch answers come from the signed-in getFaqData call.
// Ziggi's Coffee and B6 Management keep the F3 theme with no invented policy.

import { api, clearToken, getToken } from "./api.js";
import { readMeCache, readScreenCache, writeMeCache, writeScreenCache } from "./screen-cache.js";

const EMPTY_FAQS = { docs: [] };
let pizzaRanchFaqs = EMPTY_FAQS;

export function currentPizzaRanchFaqs() {
  return pizzaRanchFaqs;
}

export function setPizzaRanchFaqs(data) {
  pizzaRanchFaqs = data && Array.isArray(data.docs) ? data : EMPTY_FAQS;
  return pizzaRanchFaqs;
}

export const FAQ_SIGN_IN_HREF = "index.html";

export const COMING_SOON_NOTE = "Answer coming soon — check with your manager on shift in the meantime.";
export const UNIFORM_CHART_SRC = "assets/faq/uniform-guide.webp";
export const UNIFORM_CHART_ALT = "Team Member Uniform Guide and Jeans Color Chart";
export const LOGO_SRC = "assets/home/b6-logo-clean.png";

const SVG_NS = "http://www.w3.org/2000/svg";

const ICONS = {
  search: [["circle", { cx: "11", cy: "11", r: "8" }], ["path", { d: "m21 21-4.3-4.3" }]],
  arrow: [["path", { d: "M19 12H5" }], ["path", { d: "m12 19-7-7 7-7" }]],
  cal: [["rect", { x: "3", y: "4", width: "18", height: "18", rx: "2" }], ["path", { d: "M16 2v4M8 2v4M3 10h18" }]],
  shirt: [["path", { d: "M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z" }]],
  pay: [["rect", { x: "2", y: "5", width: "20", height: "14", rx: "2" }], ["path", { d: "M2 10h20" }]],
  fun: [["polygon", { points: "12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" }]],
};

export const CATEGORIES = [
  { id: "scheduling", title: "Scheduling & Attendance", blurb: "Availability, time-off requests, late arrivals, and missed shifts", icon: "cal" },
  { id: "uniform", title: "Uniform, Appearance & Hygiene", blurb: "Dress code, ordering extra gear, hair, and fingernail standards", icon: "shirt" },
  { id: "pay", title: "Pay & Perks", blurb: "Pay schedule, shift meals, and off-duty team discounts", icon: "pay" },
  { id: "funzone", title: "FunZone", blurb: "Staff rules and expectations for the FunZone arcade", icon: "fun" },
];

export const BRANDS = [
  {
    id: "pizza-ranch",
    label: "Pizza Ranch",
    badge: "11",
    ready: true,
    theme: "#AD1F2A",
    eyebrow: "B6 Team Member Help Center · Pizza Ranch",
    subtitle: "Everything you need to know about shifts, uniforms, pay, and FunZone at Pizza Ranch.",
    search: "Search Pizza Ranch FAQs (uniform, pay schedule, day off, FunZone)...",
  },
  {
    id: "ziggis",
    label: "Ziggi's Coffee",
    badge: "Coming soon",
    ready: false,
    theme: "#4B96AB",
    eyebrow: "B6 Team Member Help Center · Ziggi's Coffee",
    subtitle: "Answers for Ziggi's Coffee team members are coming soon.",
    search: "Search Ziggi's Coffee FAQs...",
    soonTitle: "Ziggi's Coffee FAQs are coming soon",
    soonBody: "We're still writing these answers. Check with your manager on shift if you need something today.",
  },
  {
    id: "b6",
    label: "B6 Management",
    badge: "Coming soon",
    ready: false,
    theme: "#451C1D",
    eyebrow: "B6 Team Member Help Center · B6 Management",
    subtitle: "Company-wide answers for B6 Management are coming soon.",
    search: "Search B6 Management FAQs...",
    soonTitle: "B6 Management FAQs are coming soon",
    soonBody: "We're still writing these answers. Check with your manager on shift if you need something today.",
  },
];

export function brandById(id) {
  return BRANDS.find((brand) => brand.id === id) || null;
}

export function questionHeading(doc) {
  const lines = String((doc && doc.contentMarkdown) || "").split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const bold = lines[i].trim().match(/^\*\*(.+?)\*\*\s*$/);
    if (bold) return bold[1].trim();
  }
  return String((doc && doc.title) || "").replace(/^FAQ:\s*/, "").trim();
}

export function bodyBlocks(doc) {
  const heading = questionHeading(doc);
  return String((doc && doc.contentMarkdown) || "").split(/\n[ \t]*\n/).map((part) => {
    const lines = part.split("\n").filter((line) => {
      const bold = line.trim().match(/^\*\*(.+?)\*\*\s*$/);
      return !(bold && bold[1].trim() === heading);
    });
    return lines.join("\n").trim();
  }).filter(Boolean);
}

export function normalizeSearch(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export function docSearchText(doc) {
  const cells = [];
  (doc.tables || []).forEach((table) => {
    (table.cells || []).forEach((cell) => cells.push(cell));
  });
  return normalizeSearch([questionHeading(doc), doc.contentMarkdown || "", cells.join(" ")].join("\n"));
}

export function filterDocs(docs, query) {
  const needle = normalizeSearch(query);
  const list = docs || [];
  if (!needle) return list.slice();
  return list.filter((doc) => docSearchText(doc).includes(needle));
}

export function tableUsesHeader(doc) {
  return questionHeading(doc) === "When Do I Get Paid?";
}

export function cleanCell(value) {
  return String(value == null ? "" : value).replace(/[ \t]{2,}/g, " ").trim();
}

export function groupByCategory(docs) {
  return CATEGORIES.map((category) => ({
    ...category,
    docs: (docs || []).filter((doc) => doc.category === category.title),
  })).filter((category) => category.docs.length);
}

function countLabel(count) {
  return count + " FAQ" + (count === 1 ? "" : "s");
}

function el(doc, tag, className) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  return node;
}

function clear(node) {
  while (node.children && node.children.length) node.removeChild(node.children[0]);
}

function icon(doc, name) {
  const span = el(doc, "span", "ic");
  span.setAttribute("aria-hidden", "true");
  const parts = ICONS[name];
  if (!parts || typeof doc.createElementNS !== "function") return span;
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2.1");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  parts.forEach((part) => {
    const shape = doc.createElementNS(SVG_NS, part[0]);
    Object.keys(part[1]).forEach((key) => shape.setAttribute(key, part[1][key]));
    svg.appendChild(shape);
  });
  span.appendChild(svg);
  return span;
}

function appendInline(doc, parent, text) {
  String(text || "").split("**").forEach((part, index) => {
    if (!part) return;
    const node = el(doc, index % 2 === 1 ? "strong" : "span");
    node.textContent = part;
    parent.appendChild(node);
  });
}

function isTableBlock(block) {
  const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
  return lines.length > 0 && lines.every((line) => line.charAt(0) === "|");
}

function isImageBlock(block) {
  return /^!\[[^\]]*\]\([^)]+\)\s*$/.test(block.trim());
}

function isListBlock(block) {
  const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
  return lines.length > 0 && lines.every((line) => /^\d+[.)]\s+/.test(line));
}

function subsectionParts(block) {
  if (block.indexOf("\n") !== -1) return null;
  const match = block.match(/^\*\*([^*]+)\*\*\s+(\S[\s\S]*)$/);
  if (!match) return null;
  const label = match[1].trim();
  if (label.indexOf("?") !== -1 || label.length > 48) return null;
  return { label, body: match[2].trim() };
}

function isWarning(plain) {
  return /immediate termination/i.test(plain) || /will be terminated/i.test(plain);
}

function plainOf(text) {
  return String(text || "").replace(/\*\*/g, "").replace(/^#+\s+/, "").trim();
}

function paragraphEl(doc, line) {
  const text = String(line || "").trim().replace(/^#+\s+/, "");
  const plain = plainOf(text);
  if (!plain) return null;
  if (isWarning(plain)) {
    const box = el(doc, "div", "warn-box");
    const mark = el(doc, "span", "warn-mark");
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = "!";
    const copy = el(doc, "div");
    appendInline(doc, copy, text);
    box.appendChild(mark);
    box.appendChild(copy);
    return box;
  }
  const only = text.match(/^\*\*(.+)\*\*$/);
  if (only) {
    const heading = el(doc, "h3", /\?\s*$/.test(only[1]) ? "faq-subq" : "faq-h");
    heading.textContent = only[1].trim();
    return heading;
  }
  const p = el(doc, "p", "faq-p");
  appendInline(doc, p, text);
  return p;
}

function listEl(doc, block) {
  const root = el(doc, "ol", "num-list");
  const stack = [{ ol: root, indent: 0 }];
  block.split("\n").forEach((raw) => {
    const match = raw.match(/^(\s*)(\d+)[.)]\s+(.*)$/);
    if (!match) return;
    const indent = match[1].length;
    while (stack.length > 1 && indent < stack[stack.length - 1].indent) stack.pop();
    let top = stack[stack.length - 1];
    if (indent > top.indent) {
      const nested = el(doc, "ol", "num-list");
      const last = top.ol.children[top.ol.children.length - 1];
      (last || top.ol).appendChild(nested);
      stack.push({ ol: nested, indent });
      top = stack[stack.length - 1];
    }
    const item = el(doc, "li");
    appendInline(doc, item, match[3].trim());
    top.ol.appendChild(item);
  });
  return root;
}

function chartButton(doc) {
  const button = el(doc, "button", "chart-open");
  button.type = "button";
  button.setAttribute("data-chart", "uniform");
  button.setAttribute("aria-label", "View the team member uniform guide full size");
  const img = el(doc, "img");
  img.setAttribute("src", UNIFORM_CHART_SRC);
  img.setAttribute("alt", UNIFORM_CHART_ALT);
  img.setAttribute("width", "810");
  img.setAttribute("height", "1242");
  const cap = el(doc, "span", "chart-cap");
  cap.textContent = "Tap to view full size";
  button.appendChild(img);
  button.appendChild(cap);
  return button;
}

function cellsTable(doc, table, header) {
  const wrap = el(doc, "div", "tbl-wrap");
  const grid = el(doc, "table", "faq-tbl");
  grid.setAttribute("data-header", header ? "true" : "false");
  const cells = (table && table.cells) || [];
  const rows = [];
  for (let i = 0; i < cells.length; i += 2) rows.push([cells[i] || "", cells[i + 1] || ""]);
  let start = 0;
  if (header && rows.length) {
    const head = el(doc, "thead");
    const row = el(doc, "tr");
    rows[0].forEach((value) => {
      const cell = el(doc, "th");
      cell.textContent = cleanCell(value);
      row.appendChild(cell);
    });
    head.appendChild(row);
    grid.appendChild(head);
    start = 1;
  }
  const body = el(doc, "tbody");
  for (let r = start; r < rows.length; r += 1) {
    const row = el(doc, "tr");
    rows[r].forEach((value) => {
      const cell = el(doc, "td");
      cell.textContent = cleanCell(value);
      row.appendChild(cell);
    });
    body.appendChild(row);
  }
  grid.appendChild(body);
  wrap.appendChild(grid);
  return wrap;
}

export function fillAnswer(docEl, parent, doc) {
  if (doc.isEmptyStub) {
    const note = el(docEl, "p", "soon-note");
    note.textContent = COMING_SOON_NOTE;
    parent.appendChild(note);
    return;
  }
  const tables = (doc.tables || []).slice();
  bodyBlocks(doc).forEach((block) => {
    if (isTableBlock(block)) {
      const table = tables.shift();
      if (table) parent.appendChild(cellsTable(docEl, table, tableUsesHeader(doc)));
      return;
    }
    if (isImageBlock(block)) {
      parent.appendChild(chartButton(docEl));
      return;
    }
    const parts = subsectionParts(block);
    if (parts) {
      const grid = el(docEl, "div", "sub-grid");
      const item = el(docEl, "div", "sub-item");
      const label = el(docEl, "b");
      label.textContent = parts.label + " ";
      const copy = el(docEl, "span");
      appendInline(docEl, copy, parts.body);
      item.appendChild(label);
      item.appendChild(copy);
      grid.appendChild(item);
      parent.appendChild(grid);
      return;
    }
    if (isListBlock(block)) {
      parent.appendChild(listEl(docEl, block));
      return;
    }
    block.split("\n").forEach((line) => {
      const node = paragraphEl(docEl, line);
      if (node) parent.appendChild(node);
    });
  });
  // Consecutive uniform cards were emitted as separate grids. Join them.
  joinSubgrids(parent);
}

function joinSubgrids(parent) {
  const kids = Array.prototype.slice.call(parent.children);
  let index = 0;
  while (index < kids.length) {
    const node = kids[index];
    if (!node.classList || !node.classList.contains("sub-grid")) {
      index += 1;
      continue;
    }
    let next = index + 1;
    while (next < kids.length && kids[next].classList && kids[next].classList.contains("sub-grid")) {
      while (kids[next].children.length) node.appendChild(kids[next].children[0]);
      parent.removeChild(kids[next]);
      next += 1;
    }
    index = next;
  }
}

function questionArticle(docEl, doc, open) {
  const article = el(docEl, "article", open ? "qa open" : "qa");
  article.setAttribute("data-id", doc.driveId);
  const button = el(docEl, "button", "qa-q");
  button.type = "button";
  button.setAttribute("aria-expanded", open ? "true" : "false");
  const answerId = "faq-a-" + doc.driveId;
  button.setAttribute("aria-controls", answerId);
  const label = el(docEl, "span", "q-text");
  label.textContent = questionHeading(doc);
  button.appendChild(label);
  if (doc.isEmptyStub) {
    const badge = el(docEl, "span", "q-soon");
    badge.textContent = "Coming soon";
    button.appendChild(badge);
  }
  const chev = el(docEl, "span", "qa-chev");
  chev.setAttribute("aria-hidden", "true");
  button.appendChild(chev);
  const panel = el(docEl, "div", "qa-a");
  panel.id = answerId;
  panel.setAttribute("role", "region");
  panel.hidden = !open;
  if (!open) panel.setAttribute("hidden", "");
  fillAnswer(docEl, panel, doc);
  article.appendChild(button);
  article.appendChild(panel);
  return article;
}

function hubCard(docEl, category) {
  const link = el(docEl, "a", "hub-card");
  const href = "#cat-" + category.id;
  link.setAttribute("href", href);
  link.setAttribute("data-jump", href);
  const top = el(docEl, "div", "hub-top");
  const ic = el(docEl, "span", "hub-ic");
  ic.appendChild(icon(docEl, category.icon));
  const count = el(docEl, "span", "hub-ct");
  count.textContent = countLabel(category.docs.length);
  top.appendChild(ic);
  top.appendChild(count);
  const title = el(docEl, "h3");
  title.textContent = category.title;
  const blurb = el(docEl, "p");
  blurb.textContent = category.blurb;
  const go = el(docEl, "span", "hub-go");
  go.textContent = "Jump to section →";
  link.appendChild(top);
  link.appendChild(title);
  link.appendChild(blurb);
  link.appendChild(go);
  return link;
}

function categorySection(docEl, category, state) {
  const section = el(docEl, "section", "cat-sec");
  section.id = "cat-" + category.id;
  const head = el(docEl, "div", "cat-head");
  const left = el(docEl, "div", "cat-head-l");
  const ic = el(docEl, "span", "cat-ic");
  ic.appendChild(icon(docEl, category.icon));
  const title = el(docEl, "h2");
  title.textContent = category.title;
  left.appendChild(ic);
  left.appendChild(title);
  const count = el(docEl, "span", "cat-ct");
  count.textContent = countLabel(category.docs.length);
  head.appendChild(left);
  head.appendChild(count);
  const list = el(docEl, "div", "qa-list");
  const searching = normalizeSearch(state.query).length > 0;
  category.docs.forEach((doc) => {
    const open = searching || state.open.has(doc.driveId);
    list.appendChild(questionArticle(docEl, doc, open));
  });
  section.appendChild(head);
  section.appendChild(list);
  return section;
}

function noResults(docEl, query) {
  const box = el(docEl, "div", "faq-empty");
  const copy = el(docEl, "p");
  copy.textContent = "No FAQs match “" + String(query || "").trim() + "”.";
  const button = el(docEl, "button", "faq-reset");
  button.type = "button";
  button.textContent = "Clear search";
  box.appendChild(copy);
  box.appendChild(button);
  return box;
}

function soonCard(docEl, brand) {
  const box = el(docEl, "section", "soon-card");
  const title = el(docEl, "h2");
  title.textContent = brand.soonTitle;
  const copy = el(docEl, "p");
  copy.textContent = brand.soonBody;
  box.appendChild(title);
  box.appendChild(copy);
  return box;
}

function seam(doc, brand, desktop, phone) {
  const wrap = el(doc, "div", "faq-seam");
  wrap.setAttribute("data-seam", brand);
  if (!desktop) {
    wrap.appendChild(el(doc, "div", "gold-rule"));
    return wrap;
  }
  const wide = el(doc, "img", "seam-d");
  wide.setAttribute("src", desktop);
  wide.setAttribute("alt", "");
  const narrow = el(doc, "img", "seam-p");
  narrow.setAttribute("src", phone);
  narrow.setAttribute("alt", "");
  wrap.appendChild(wide);
  wrap.appendChild(narrow);
  return wrap;
}

function buildShell(doc, host) {
  const header = el(doc, "header", "topbar");
  header.id = "top";
  const bar = el(doc, "div", "topbar-in");
  const logo = el(doc, "img", "logo");
  logo.setAttribute("src", LOGO_SRC);
  logo.setAttribute("alt", "B6 Management Group");
  const acts = el(doc, "div", "top-acts");
  const home = el(doc, "a", "home-btn");
  home.setAttribute("href", "index.html#/home");
  home.textContent = "← Home";
  acts.appendChild(home);
  bar.appendChild(logo);
  bar.appendChild(acts);
  header.appendChild(bar);

  const hero = el(doc, "section", "hero-band");
  const heroIn = el(doc, "div", "hero-in");
  const eye = el(doc, "p", "hero-eyebrow");
  eye.id = "faqEyebrow";
  const title = el(doc, "h1");
  title.textContent = "Frequently Asked Questions";
  const sub = el(doc, "p", "h-sub");
  sub.id = "faqSub";
  const search = el(doc, "label", "h-search");
  search.appendChild(icon(doc, "search"));
  const input = el(doc, "input");
  input.id = "faqSearch";
  input.setAttribute("type", "search");
  input.setAttribute("autocomplete", "off");
  input.setAttribute("enterkeyhint", "search");
  input.setAttribute("aria-label", "Search frequently asked questions");
  search.appendChild(input);
  const pills = el(doc, "div", "brand-pills");
  pills.setAttribute("role", "group");
  pills.setAttribute("aria-label", "Brand");
  BRANDS.forEach((brand) => {
    const pill = el(doc, "button", "bp");
    pill.type = "button";
    pill.setAttribute("data-brand-pick", brand.id);
    pill.setAttribute("aria-pressed", "false");
    const dot = el(doc, "span", "dot");
    dot.setAttribute("aria-hidden", "true");
    const name = el(doc, "span");
    name.textContent = brand.label + " ";
    const badge = el(doc, "em");
    badge.textContent = brand.badge;
    pill.appendChild(dot);
    pill.appendChild(name);
    pill.appendChild(badge);
    pills.appendChild(pill);
  });
  heroIn.appendChild(eye);
  heroIn.appendChild(title);
  heroIn.appendChild(sub);
  heroIn.appendChild(search);
  heroIn.appendChild(pills);
  hero.appendChild(heroIn);

  const main = el(doc, "main");
  main.id = "faqMain";
  const body = el(doc, "div");
  body.id = "faqBody";
  body.setAttribute("aria-live", "polite");
  const help = el(doc, "div", "help-banner");
  const mark = el(doc, "div", "hb-ic");
  mark.setAttribute("aria-hidden", "true");
  mark.textContent = "?";
  const helpText = el(doc, "div", "hb-txt");
  const helpTitle = el(doc, "h3");
  helpTitle.textContent = "Still have a question?";
  const helpCopy = el(doc, "p");
  helpCopy.textContent = "Ask your manager or an admin on shift — they can help with store-specific policies or login questions.";
  helpText.appendChild(helpTitle);
  helpText.appendChild(helpCopy);
  help.appendChild(mark);
  help.appendChild(helpText);
  main.appendChild(body);
  main.appendChild(help);

  const rule = el(doc, "div", "foot-rule");
  const footer = el(doc, "footer");
  const foot = el(doc, "div", "foot-in");
  const left = el(doc, "div", "foot-l");
  const footLogo = el(doc, "img", "flogo");
  footLogo.setAttribute("src", LOGO_SRC);
  footLogo.setAttribute("alt", "B6 Management Group");
  const places = el(doc, "p");
  places.appendChild(el(doc, "span")).textContent = "For B6 team members.";
  places.appendChild(el(doc, "br"));
  places.appendChild(el(doc, "span")).textContent = "Pizza Ranch: Cottleville, Wentzville";
  places.appendChild(el(doc, "br"));
  places.appendChild(el(doc, "span")).textContent = "Ziggi's Coffee: St. Peters, Wentzville";
  left.appendChild(footLogo);
  left.appendChild(places);
  const right = el(doc, "div", "foot-r");
  const links = el(doc, "p", "foot-links");
  const faqLink = el(doc, "a", "faq-link");
  faqLink.setAttribute("href", "faq.html");
  faqLink.textContent = "FAQ";
  const feedbackLink = el(doc, "a", "faq-link");
  feedbackLink.setAttribute("href", "index.html#/feedback");
  feedbackLink.textContent = "Feedback";
  links.appendChild(faqLink);
  links.appendChild(feedbackLink);
  const need = el(doc, "p");
  need.textContent = "Need help? Ask your manager or an admin.";
  const copy = el(doc, "p", "copy");
  copy.textContent = "© 2026 B6 Management";
  right.appendChild(links);
  right.appendChild(need);
  right.appendChild(copy);
  foot.appendChild(left);
  foot.appendChild(right);
  footer.appendChild(foot);

  host.appendChild(header);
  host.appendChild(hero);
  host.appendChild(seam(doc, "pizza-ranch", "assets/faq/seams/pr-torn-d.svg", "assets/faq/seams/pr-torn-p.svg"));
  host.appendChild(seam(doc, "ziggis", "assets/faq/seams/zg-curve-d.svg", "assets/faq/seams/zg-curve-p.svg"));
  host.appendChild(seam(doc, "b6"));
  host.appendChild(main);
  host.appendChild(rule);
  host.appendChild(footer);
}

function setEyebrow(doc, eye, text) {
  clear(eye);
  const parts = String(text || "").split(" · ");
  const kicker = el(doc, "span", "eye-kicker");
  kicker.textContent = parts[0] || "";
  eye.appendChild(kicker);
  if (!parts[1]) return;
  const sep = el(doc, "span", "eye-sep");
  sep.textContent = " · ";
  const brand = el(doc, "span", "eye-brand");
  brand.textContent = parts[1];
  eye.appendChild(sep);
  eye.appendChild(brand);
}

function setHidden(node, hidden) {
  node.hidden = hidden;
  if (hidden) node.setAttribute("hidden", "");
  else node.removeAttribute("hidden");
}

function chartIsOpen(dialog) {
  if (!dialog) return false;
  if (dialog.hidden) return false;
  if (dialog.hasAttribute && dialog.hasAttribute("hidden")) return false;
  return dialog.open === true || (dialog.getAttribute && dialog.getAttribute("open") != null);
}

function openChart(doc) {
  const dialog = doc.getElementById("chartDialog");
  const img = doc.getElementById("chartFull");
  if (img) {
    img.setAttribute("src", UNIFORM_CHART_SRC);
    img.setAttribute("alt", UNIFORM_CHART_ALT);
  }
  if (!dialog || chartIsOpen(dialog)) return;
  dialog.hidden = false;
  dialog.removeAttribute("hidden");
  try {
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  } catch (err) {
    dialog.setAttribute("open", "");
  }
  const close = doc.getElementById("chartClose");
  if (close && close.focus) close.focus();
}

function closeChart(doc) {
  const dialog = doc.getElementById("chartDialog");
  if (!dialog) return;
  try {
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
  } catch (err) {}
  dialog.open = false;
  dialog.removeAttribute("open");
  dialog.hidden = true;
  dialog.setAttribute("hidden", "");
}

function paint(doc, state) {
  const brand = brandById(state.brand) || BRANDS[0];
  if (doc.documentElement) doc.documentElement.setAttribute("data-brand", brand.id);
  const meta = doc.querySelector ? doc.querySelector('meta[name="theme-color"]') : null;
  if (meta) meta.setAttribute("content", brand.theme);
  if (doc.title != null) doc.title = "Frequently Asked Questions · " + brand.label;
  const eye = doc.getElementById("faqEyebrow");
  const sub = doc.getElementById("faqSub");
  const input = doc.getElementById("faqSearch");
  if (eye) setEyebrow(doc, eye, brand.eyebrow);
  if (sub) sub.textContent = brand.subtitle;
  if (input) input.setAttribute("placeholder", brand.search);
  doc.querySelectorAll("[data-brand-pick]").forEach((pill) => {
    const on = pill.getAttribute("data-brand-pick") === brand.id;
    pill.classList.toggle("active", on);
    pill.setAttribute("aria-pressed", on ? "true" : "false");
  });
  const body = doc.getElementById("faqBody");
  clear(body);
  if (!brand.ready) {
    body.appendChild(normalizeSearch(state.query) ? noResults(doc, state.query) : soonCard(doc, brand));
    return;
  }
  const matched = filterDocs(pizzaRanchFaqs.docs, state.query);
  if (!matched.length) {
    body.appendChild(noResults(doc, state.query));
    return;
  }
  const groups = groupByCategory(matched);
  const hubLabel = el(doc, "div", "hub-lbl");
  hubLabel.textContent = "Browse by topic";
  const hub = el(doc, "div", "hub-grid");
  groups.forEach((category) => hub.appendChild(hubCard(doc, category)));
  body.appendChild(hubLabel);
  body.appendChild(hub);
  groups.forEach((category) => body.appendChild(categorySection(doc, category, state)));
}

function scrollToId(doc, href) {
  const id = String(href || "").replace(/^#/, "");
  const target = id && doc.getElementById(id);
  if (target && target.scrollIntoView) target.scrollIntoView({ behavior: "smooth", block: "start" });
}

function clearNode(node) {
  if (!node) return;
  while (node.children && node.children.length) node.removeChild(node.children[0]);
}

export function mountFaq(doc, faqs) {
  const host = doc.getElementById("faqRoot");
  if (!host) return null;
  if (faqs) setPizzaRanchFaqs(faqs);
  if (host._faqState && doc.getElementById("faqMain")) {
    paint(doc, host._faqState);
    return host._faqState;
  }
  if (!doc.getElementById("faqMain")) {
    clearNode(host);
    buildShell(doc, host);
  }
  if (!doc.getElementById("chartDialog")) {
    const dialog = el(doc, "dialog", "chart-dialog");
    dialog.id = "chartDialog";
    dialog.setAttribute("aria-label", UNIFORM_CHART_ALT);
    const close = el(doc, "button", "chart-close");
    close.id = "chartClose";
    close.type = "button";
    close.textContent = "Close";
    const img = el(doc, "img");
    img.id = "chartFull";
    img.setAttribute("alt", UNIFORM_CHART_ALT);
    dialog.appendChild(close);
    dialog.appendChild(img);
    host.appendChild(dialog);
  }
  let hashBrand = "";
  try {
    const hash = String((typeof location !== "undefined" && location && location.hash) || "").replace(/^#/, "");
    if (brandById(hash)) hashBrand = hash;
  } catch (err) {}
  const state = { brand: hashBrand || "pizza-ranch", query: "", open: new Set() };
  const input = doc.getElementById("faqSearch");
  const redraw = () => paint(doc, state);
  const onType = () => {
    state.query = input ? input.value : "";
    redraw();
  };
  if (input) {
    input.addEventListener("input", onType);
    input.addEventListener("search", onType);
  }
  doc.querySelectorAll("[data-brand-pick]").forEach((pill) => {
    pill.addEventListener("click", () => {
      const id = pill.getAttribute("data-brand-pick");
      if (!brandById(id) || id === state.brand) return;
      state.brand = id;
      state.query = "";
      state.open = new Set();
      if (input) input.value = "";
      try {
        if (typeof history !== "undefined" && history.replaceState) history.replaceState(null, "", "#" + id);
      } catch (err) {}
      redraw();
    });
  });
  doc.getElementById("faqMain").addEventListener("click", (event) => {
    const reset = event.target && event.target.closest && event.target.closest(".faq-reset");
    if (reset) {
      state.query = "";
      if (input) input.value = "";
      redraw();
      return;
    }
    const jump = event.target && event.target.closest && event.target.closest("[data-jump]");
    if (jump) {
      if (event.preventDefault) event.preventDefault();
      scrollToId(doc, jump.getAttribute("href"));
      return;
    }
    const chart = event.target && event.target.closest && event.target.closest("[data-chart]");
    if (chart) {
      openChart(doc);
      return;
    }
    const button = event.target && event.target.closest && event.target.closest(".qa-q");
    if (!button) return;
    const article = button.closest(".qa");
    if (!article) return;
    const willOpen = !article.classList.contains("open");
    article.classList.toggle("open", willOpen);
    button.setAttribute("aria-expanded", willOpen ? "true" : "false");
    const panel = article.querySelector(".qa-a");
    if (panel) setHidden(panel, !willOpen);
    const id = article.getAttribute("data-id");
    if (willOpen) state.open.add(id);
    else state.open.delete(id);
  });
  const close = doc.getElementById("chartClose");
  if (close) {
    close.addEventListener("click", (event) => {
      if (event) {
        if (event.preventDefault) event.preventDefault();
        if (event.stopPropagation) event.stopPropagation();
      }
      closeChart(doc);
    });
  }
  const dialog = doc.getElementById("chartDialog");
  if (dialog) {
    dialog.addEventListener("click", (event) => {
      if (!event || event.target !== dialog) return;
      closeChart(doc);
    });
    dialog.addEventListener("cancel", (event) => {
      if (event && event.preventDefault) event.preventDefault();
      closeChart(doc);
    });
  }
  doc.addEventListener("keydown", (event) => {
    if (!event || event.key !== "Escape") return;
    if (!chartIsOpen(doc.getElementById("chartDialog"))) return;
    if (event.preventDefault) event.preventDefault();
    closeChart(doc);
  });
  redraw();
  host._faqState = state;
  return state;
}

function signInHref() {
  return FAQ_SIGN_IN_HREF;
}

function goToSignIn(opts) {
  const href = signInHref();
  if (opts && typeof opts.replace === "function") {
    opts.replace(href);
    return;
  }
  try {
    if (typeof location !== "undefined" && location && typeof location.replace === "function") {
      location.replace(href);
    }
  } catch (err) {}
}

function sessionRejected(err) {
  const code = err && err.code;
  return code === "unauthorized" || code === "session-expired" || code === "not-configured";
}

function retryableSessionError(err) {
  const code = err && err.code;
  return code === "busy" || code === "offline" || code === "bad-response";
}

async function loadFaqData() {
  try {
    return await api("getFaqData");
  } catch (err) {
    if (!retryableSessionError(err)) throw err;
    await new Promise((resolve) => setTimeout(resolve, 700));
    return api("getFaqData");
  }
}

function revealFaq(doc) {
  if (doc && doc.documentElement && doc.documentElement.classList) {
    doc.documentElement.classList.remove("faq-checking");
  }
  const host = doc && doc.getElementById ? doc.getElementById("faqRoot") : null;
  if (!host) return;
  host.hidden = false;
  if (host.removeAttribute) host.removeAttribute("hidden");
}

function hideFaq(doc) {
  if (doc && doc.documentElement && doc.documentElement.classList) {
    doc.documentElement.classList.add("faq-checking");
  }
  const host = doc && doc.getElementById ? doc.getElementById("faqRoot") : null;
  if (!host) return;
  host._faqState = null;
  clearNode(host);
  host.hidden = true;
  if (host.setAttribute) host.setAttribute("hidden", "");
}

function showFaqStatus(doc, kind, message, onRetry) {
  const host = doc && doc.getElementById ? doc.getElementById("faqRoot") : null;
  if (!host) return;
  revealFaq(doc);
  host._faqState = null;
  clearNode(host);
  const box = el(doc, "div", kind === "error" ? "faq-status faq-status-error" : "faq-status");
  box.setAttribute("role", kind === "error" ? "alert" : "status");
  box.setAttribute("aria-live", "polite");
  const copy = el(doc, "p");
  copy.textContent = message;
  box.appendChild(copy);
  if (kind === "error" && typeof onRetry === "function") {
    const button = el(doc, "button", "faq-retry");
    button.type = "button";
    button.textContent = "Try again";
    button.addEventListener("click", () => { onRetry(); });
    box.appendChild(button);
  }
  host.appendChild(box);
}

function cachedFaqPaint(doc) {
  const me = readMeCache();
  if (!me || !me.user) return null;
  const cached = readScreenCache(me.user, "faq");
  if (!cached || !Array.isArray(cached.docs) || !cached.docs.length) return null;
  revealFaq(doc);
  return mountFaq(doc, cached);
}

function rememberFaq(data) {
  if (!data || !data.user) return;
  const me = {
    ok: true,
    user: data.user,
    stores: data.stores,
    actorAdmin: data.actorAdmin,
    homeLayoutConfig: data.homeLayoutConfig,
  };
  if (data.viewingAs) me.viewingAs = data.viewingAs;
  try { writeMeCache(me); } catch (err) {}
  if (data.faqs) {
    try { writeScreenCache(data.user, "faq", data.faqs); } catch (cacheErr) {}
  }
}

// A stored token is not enough: getFaqData checks the live session and
// returns the FAQ copy in that same call. FAQ answers stay unmounted until
// that answer comes back, unless this tab already cached them.
export async function ensureFaqSession(opts) {
  const options = opts || {};
  if (!getToken()) {
    goToSignIn(options);
    return false;
  }
  try {
    const data = await loadFaqData();
    if (!data || !data.user) {
      try { clearToken(); } catch (err) {}
      goToSignIn(options);
      return false;
    }
    rememberFaq(data);
    setPizzaRanchFaqs(data.faqs);
    return true;
  } catch (err) {
    if (sessionRejected(err)) {
      try { clearToken(); } catch (clearErr) {}
    }
    goToSignIn(options);
    return false;
  }
}

export async function bootFaq(doc, opts) {
  const host = doc && doc.getElementById ? doc.getElementById("faqRoot") : null;
  if (!host) return null;
  const options = opts || {};
  if (!getToken()) {
    goToSignIn(options);
    return null;
  }
  let painted = cachedFaqPaint(doc);
  if (!painted) showFaqStatus(doc, "loading", "Loading FAQ…");
  try {
    const data = await loadFaqData();
    if (!data || !data.user || !data.faqs || !Array.isArray(data.faqs.docs)) {
      try { clearToken(); } catch (err) {}
      hideFaq(doc);
      goToSignIn(options);
      return null;
    }
    rememberFaq(data);
    revealFaq(doc);
    return mountFaq(doc, data.faqs);
  } catch (err) {
    if (sessionRejected(err) || (err && err.code === "not-configured")) {
      if (sessionRejected(err)) {
        try { clearToken(); } catch (clearErr) {}
      }
      hideFaq(doc);
      goToSignIn(options);
      return null;
    }
    if (painted) return painted;
    showFaqStatus(doc, "error", "Couldn't load the FAQ. Check your connection and try again.", () => {
      bootFaq(doc, options);
    });
    return null;
  }
}

const boot = typeof document !== "undefined" && document.getElementById && document.getElementById("faqRoot");
if (boot) bootFaq(document);
