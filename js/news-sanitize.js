const ALLOWED = {
  p: true, br: true, strong: true, b: true, em: true, i: true,
  ul: true, ol: true, li: true, h3: true, h4: true, a: true, img: true,
};
const DROP_WITH_CONTENT = { script: true, style: true, iframe: true, object: true, svg: true };

function safeHref(value) {
  const href = String(value || "").trim();
  return /^https?:\/\//i.test(href) ? href : "";
}

function safeSrc(value) {
  const src = String(value || "").trim();
  return /^https:\/\//i.test(src) ? src : "";
}

function decodeText(text) {
  return String(text || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n) || 0))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16) || 0))
    .replace(/&amp;/gi, "&");
}

function escapeText(text) {
  return decodeText(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function attr(attrs, name) {
  const match = String(attrs || "").match(new RegExp("\\b" + name + "\\s*=\\s*(\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i"));
  return match ? String(match[2] || match[3] || match[4] || "").trim() : "";
}

export function sanitizeNewsHtml(html) {
  const src = String(html || "");
  let out = "";
  const re = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g;
  let last = 0;
  let match;
  let skipUntil = "";
  while ((match = re.exec(src))) {
    if (!skipUntil) out += escapeText(src.slice(last, match.index));
    last = match.index + match[0].length;
    const name = match[1].toLowerCase();
    const closing = match[0].charAt(1) === "/";
    if (skipUntil) {
      if (closing && name === skipUntil) skipUntil = "";
      continue;
    }
    if (DROP_WITH_CONTENT[name]) {
      if (!closing) skipUntil = name;
      continue;
    }
    if (!ALLOWED[name]) continue;
    if (name === "br") {
      out += "<br>";
      continue;
    }
    if (closing) {
      out += "</" + name + ">";
      continue;
    }
    if (name === "a") {
      const href = safeHref(attr(match[2], "href"));
      out += href
        ? '<a href="' + escapeText(href) + '" rel="noopener" target="_blank">'
        : '<a rel="noopener" target="_blank">';
      continue;
    }
    if (name === "img") {
      const srcAttr = safeSrc(attr(match[2], "src"));
      if (srcAttr) out += '<img src="' + escapeText(srcAttr) + '">';
      continue;
    }
    out += "<" + name + ">";
  }
  if (!skipUntil) out += escapeText(src.slice(last));
  return out;
}

function copySafe(node, doc) {
  if (!node) return null;
  if (node.nodeType === 3) return doc.createTextNode(node.nodeValue || "");
  if (node.nodeType !== 1) return null;
  const name = String(node.tagName || "").toLowerCase();
  if (DROP_WITH_CONTENT[name]) return null;
  if (!ALLOWED[name]) {
    const frag = doc.createDocumentFragment();
    Array.from(node.childNodes || []).forEach((child) => {
      const kept = copySafe(child, doc);
      if (kept) frag.appendChild(kept);
    });
    return frag;
  }
  const clean = doc.createElement(name);
  if (name === "a") {
    const href = safeHref(node.getAttribute("href"));
    if (href) clean.setAttribute("href", href);
    clean.setAttribute("rel", "noopener");
    clean.setAttribute("target", "_blank");
  }
  if (name === "img") {
    const src = safeSrc(node.getAttribute("src"));
    if (!src) return null;
    clean.setAttribute("src", src);
  }
  if (name !== "br" && name !== "img") {
    Array.from(node.childNodes || []).forEach((child) => {
      const kept = copySafe(child, doc);
      if (kept) clean.appendChild(kept);
    });
  }
  return clean;
}

export function sanitizeNewsFragment(html, doc) {
  const documentRef = doc || (typeof document !== "undefined" ? document : null);
  if (!documentRef || typeof DOMParser === "undefined") return null;
  const parsed = new DOMParser().parseFromString("<div>" + sanitizeNewsHtml(html) + "</div>", "text/html");
  const root = documentRef.createElement("div");
  const source = parsed.body && parsed.body.firstChild ? parsed.body.firstChild : parsed.body;
  Array.from(source.childNodes || []).forEach((child) => {
    const kept = copySafe(child, documentRef);
    if (kept) root.appendChild(kept);
  });
  return root;
}
