// A small document stand-in so settings can be rendered under node --test.

function matchSimple(el, sel) {
  const raw = String(sel || "").trim();
  if (!raw || !el || !el.tagName) return false;
  if (raw.charAt(0) === "#" && raw.indexOf(".") === -1 && raw.indexOf("[") === -1) {
    return el.id === raw.slice(1);
  }
  let rest = raw;
  let tag = "";
  const tagMatch = rest.match(/^([A-Za-z][\w-]*)/);
  if (tagMatch) {
    tag = tagMatch[1].toUpperCase();
    rest = rest.slice(tagMatch[0].length);
  }
  if (tag && el.tagName !== tag) return false;
  while (rest.charAt(0) === ".") {
    const classMatch = rest.match(/^\.([^.#[\]]+)/);
    if (!classMatch) return false;
    if (!el.classList.contains(classMatch[1])) return false;
    rest = rest.slice(classMatch[0].length);
  }
  if (rest.charAt(0) === "[") {
    const attr = rest.match(/^\[([^\]=~|^$*]+)(?:([~|^$*]?=)"?([^"\]]*)"?)?\]$/);
    if (!attr) return false;
    const value = el.getAttribute(attr[1]);
    if (attr[2] == null) return value != null;
    return value === attr[3];
  }
  return rest === "";
}

class Element {
  constructor(tag) {
    this.tagName = String(tag || "div").toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.id = "";
    this.hidden = false;
    this._text = "";
    this._classes = new Set();
    this._attrs = {};
    this._listeners = {};
    this._checked = false;
    this.type = "";
    this.name = "";
    this.value = "";
    this.alt = "";
    this.src = "";
    this.htmlFor = "";
    this.required = false;
    this.autocomplete = "";
    this.disabled = false;
    this.open = false;
    this.files = null;
    this.placeholder = "";
    this._tabIndex = null;
    this.style = {
      setProperty() {},
      getPropertyValue() { return ""; },
    };
    const el = this;
    this.classList = {
      contains(name) { return el._classes.has(name); },
      add(name) { el._classes.add(name); },
      remove(name) { el._classes.delete(name); },
      toggle(name, force) {
        const on = force == null ? !el._classes.has(name) : !!force;
        if (on) el._classes.add(name);
        else el._classes.delete(name);
        return on;
      },
    };
  }

  get className() { return Array.from(this._classes).join(" "); }
  set className(value) {
    this._classes = new Set(String(value || "").split(/\s+/).filter(Boolean));
  }

  get textContent() {
    return this._text + this.children.map((child) => child.textContent || "").join("");
  }
  set textContent(value) {
    this.children.forEach((child) => { child.parentElement = null; });
    this.children = [];
    this._text = value == null ? "" : String(value);
  }

  get firstChild() { return this.children[0] || null; }
  get childElementCount() { return this.children.length; }
  get childNodes() { return this.children; }

  setAttribute(name, value) {
    this._attrs[name] = String(value);
    if (name === "id") this.id = String(value);
    if (name === "for") this.htmlFor = String(value);
    if (name === "tabindex") this._tabIndex = Number(value);
  }
  getAttribute(name) { return Object.prototype.hasOwnProperty.call(this._attrs, name) ? this._attrs[name] : null; }
  removeAttribute(name) {
    delete this._attrs[name];
    if (name === "tabindex") this._tabIndex = null;
  }

  get tabIndex() {
    if (this._tabIndex != null && !Number.isNaN(this._tabIndex)) return this._tabIndex;
    if (this.getAttribute("tabindex") != null) return Number(this.getAttribute("tabindex"));
    const tag = this.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || tag === "BUTTON" || tag === "SUMMARY" || tag === "A") return 0;
    return -1;
  }
  set tabIndex(value) {
    this._tabIndex = Number(value);
    this._attrs.tabindex = String(value);
  }

  get checked() { return this._checked; }
  set checked(value) {
    const on = !!value;
    this._checked = on;
    if (!on || this.type !== "radio" || !this.name || this._silencing) return;
    let top = this;
    while (top.parentElement) top = top.parentElement;
    const self = this;
    walk(top, (el) => {
      if (el === self || el.type !== "radio" || el.name !== self.name || !el._checked) return;
      el._silencing = true;
      el.checked = false;
      el._silencing = false;
    });
  }

  get dataset() {
    if (this._dataset) return this._dataset;
    const el = this;
    this._dataset = new Proxy({}, {
      get(_target, key) {
        if (typeof key !== "string") return undefined;
        const name = "data-" + key.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
        return el.getAttribute(name) || "";
      },
      set(_target, key, value) {
        const name = "data-" + String(key).replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
        if (value == null) el.removeAttribute(name);
        else el.setAttribute(name, String(value));
        return true;
      },
    });
    return this._dataset;
  }

  appendChild(child) {
    if (!child || child.nodeType === 3) return child;
    if (child.parentElement) child.parentElement.removeChild(child);
    child.parentElement = this;
    child.ownerDocument = this.ownerDocument;
    this.children.push(child);
    this._text = "";
    return child;
  }

  insertBefore(child, before) {
    if (!child || child.nodeType === 3) return child;
    if (child.parentElement) child.parentElement.removeChild(child);
    child.parentElement = this;
    child.ownerDocument = this.ownerDocument;
    const index = before ? this.children.indexOf(before) : -1;
    if (index === -1) this.children.push(child);
    else this.children.splice(index, 0, child);
    this._text = "";
    return child;
  }

  remove() {
    if (this.parentElement) this.parentElement.removeChild(this);
  }

  append() {
    Array.from(arguments).forEach((child) => this.appendChild(child));
  }

  removeChild(child) {
    const index = this.children.indexOf(child);
    if (index === -1) throw new Error("not a child");
    this.children.splice(index, 1);
    child.parentElement = null;
    return child;
  }

  addEventListener(type, fn) {
    if (!this._listeners[type]) this._listeners[type] = [];
    this._listeners[type].push(fn);
  }

  dispatchEvent(event) {
    const list = this._listeners[event.type] || [];
    const saved = event.currentTarget;
    try { event.currentTarget = this; } catch (err) {}
    list.slice().forEach((fn) => fn(event));
    try { event.currentTarget = saved; } catch (err) {}
    return true;
  }

  closest(sel) {
    let node = this;
    while (node) {
      if (matchSimple(node, sel)) return node;
      node = node.parentElement;
    }
    return null;
  }

  contains(node) {
    let current = node;
    while (current) {
      if (current === this) return true;
      current = current.parentElement;
    }
    return false;
  }

  querySelector(sel) {
    return this.querySelectorAll(sel)[0] || null;
  }

  querySelectorAll(sel) {
    const parts = String(sel || "").trim().split(/\s+/).filter(Boolean);
    const out = [];
    if (!parts.length) return out;
    walk(this, (el) => {
      if (el === this) return;
      if (!matchSimple(el, parts[parts.length - 1])) return;
      let needed = parts.length - 2;
      let node = el.parentElement;
      while (node && needed >= 0) {
        if (matchSimple(node, parts[needed])) needed -= 1;
        node = node.parentElement;
      }
      if (needed < 0) out.push(el);
    });
    return out;
  }

  click() {
    const event = makeEvent("click", this);
    let node = this;
    while (node && !event.stopped) {
      node.dispatchEvent(event);
      node = node.parentElement;
    }
    if (!event.defaultPrevented && !(this.closest && this.closest("button"))) {
      const label = this.tagName === "LABEL" ? this : this.closest("label");
      const input = label ? label.querySelector("input") : null;
      if (input && input.type === "radio") {
        input.checked = true;
        input.dispatchEvent(makeEvent("change", input));
      }
    }
    return event;
  }

  focus() {
    if (this.ownerDocument) this.ownerDocument.activeElement = this;
  }

  scrollIntoView() {}
}

function walk(node, fn) {
  if (!node || !node.children) return;
  node.children.forEach((child) => {
    fn(child);
    walk(child, fn);
  });
}

function makeEvent(type, target) {
  return {
    type,
    target,
    currentTarget: target,
    key: "",
    defaultPrevented: false,
    stopped: false,
    preventDefault() { this.defaultPrevented = true; },
    stopPropagation() { this.stopped = true; },
  };
}

export function installDom() {
  const documentElement = new Element("html");
  const body = new Element("body");
  const document = {
    documentElement,
    body,
    activeElement: null,
    _listeners: {},
    createElement(tag) {
      const el = new Element(tag);
      el.ownerDocument = document;
      return el;
    },
    createTextNode(text) {
      return { nodeType: 3, textContent: text == null ? "" : String(text), parentElement: null };
    },
    getElementById(id) {
      return documentElement.querySelector("#" + id);
    },
    querySelector(sel) { return documentElement.querySelector(sel); },
    querySelectorAll(sel) { return documentElement.querySelectorAll(sel); },
    addEventListener(type, fn) {
      if (!document._listeners[type]) document._listeners[type] = [];
      document._listeners[type].push(fn);
    },
    removeEventListener(type, fn) {
      document._listeners[type] = (document._listeners[type] || []).filter((listener) => listener !== fn);
    },
    dispatchEvent(event) {
      (document._listeners[event.type] || []).forEach((fn) => fn(event));
    },
  };
  documentElement.ownerDocument = document;
  body.ownerDocument = document;
  documentElement.appendChild(body);
  globalThis.document = document;
  return document;
}

export function keydown(key) {
  const event = makeEvent("keydown", document);
  event.key = key;
  document.dispatchEvent(event);
  return event;
}
