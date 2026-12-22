// Store Daily Sales & Labor dashboard panel embedded on the B6 Hub Home page.
// Zero real financial or guest data lives in this file; all numbers are fetched
// from the private Apps Script backend (getSalesDashboard) behind login.

export const STORE_ORDER = ["WPR", "CPR", "WZ", "SPZ"];

export const STORE_META = {
  WPR: { code: "WPR", name: "Pizza Ranch Wentzville", shortName: "WPR", brand: "ranch" },
  CPR: { code: "CPR", name: "Pizza Ranch Cottleville", shortName: "CPR", brand: "ranch" },
  WZ: { code: "WZ", name: "Ziggi's Wentzville", shortName: "Ziggi's WZ", brand: "ziggis" },
  SPZ: { code: "SPZ", name: "Ziggi's St. Peters", shortName: "Ziggi's SP", brand: "ziggis" },
};

export const QUALTRICS_LABELS = {
  gli: "GLI (Guest Loyalty Index)",
  osat: "OSAT (Overall Satisfaction)",
  value: "Value",
  buffet_fully_stocked: "Buffet Fully Stocked",
  cleanliness: "Cleanliness",
  byw: "BYW (Best You've Had)",
  welcomed_and_appreciated: "Welcomed & Appreciated",
};

const PRESET_ORDER = ["mtd", "lastWeek", "lastMonth", "last3Months"];

function isFiniteNum(v) {
  return typeof v === "number" && Number.isFinite(v);
}

export function formatUsd(n) {
  if (!isFiniteNum(n)) return "—";
  return "$" + Math.round(n).toLocaleString("en-US");
}

export function formatUsd2(n) {
  if (!isFiniteNum(n)) return "—";
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatPct(n) {
  if (!isFiniteNum(n)) return "—";
  return n.toFixed(1) + "%";
}

export function formatHours(n) {
  if (!isFiniteNum(n)) return "—";
  return n.toFixed(1) + " hrs";
}

export function formatInt(n) {
  if (!isFiniteNum(n)) return "—";
  return Math.round(n).toLocaleString("en-US");
}

export function pctChange(cur, prev) {
  if (!isFiniteNum(cur) || !isFiniteNum(prev) || prev <= 0) return null;
  return ((cur / prev) - 1) * 100;
}

export function formatDeltaPct(delta) {
  if (!isFiniteNum(delta)) return "";
  return (delta >= 0 ? "+" : "") + delta.toFixed(1) + "% vs LY";
}

export function formatShortDate(iso) {
  const s = String(iso || "").slice(0, 10);
  const parts = s.split("-").map(Number);
  if (parts.length !== 3 || parts.some((p) => !p)) return s || "—";
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])));
}

export function formatRangeLabel(startIso, endIso) {
  const a = String(startIso || "").slice(0, 10);
  const b = String(endIso || "").slice(0, 10);
  if (!a && !b) return "—";
  const fmt = (iso) => {
    const p = iso.split("-").map(Number);
    if (p.length !== 3 || p.some((x) => !x)) return iso;
    return p[1] + "/" + p[2];
  };
  return a === b || !b ? fmt(a) : fmt(a) + "–" + fmt(b);
}

export function formatUpdatedAtCT(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
  return formatted + " CT";
}

export function computeMetrics(row) {
  if (!row || typeof row !== "object") {
    return {
      netSales: null,
      laborDollars: null,
      laborHours: null,
      otHours: null,
      tCount: null,
      laborPending: false,
      laborPct: null,
      spmh: null,
      avgTicket: null,
      ly: null,
    };
  }
  const netSales = isFiniteNum(row.netSales) ? row.netSales : null;
  const laborDollars = isFiniteNum(row.laborDollars) ? row.laborDollars : null;
  const laborHours = isFiniteNum(row.laborHours) ? row.laborHours : null;
  const otHours = isFiniteNum(row.otHours) ? row.otHours : null;
  const tCount = isFiniteNum(row.tCount) && row.tCount > 0 ? row.tCount : null;
  const laborPending = Boolean(row.laborPending) || (netSales !== null && netSales > 0 && (laborHours === null || laborHours <= 0) && (laborDollars === null || laborDollars <= 0));

  const laborPct = !laborPending && netSales !== null && netSales > 0 && laborDollars !== null
    ? (laborDollars / netSales) * 100
    : null;
  const spmh = !laborPending && netSales !== null && laborHours !== null && laborHours > 0
    ? netSales / laborHours
    : null;
  const avgTicket = netSales !== null && tCount !== null && tCount > 0
    ? netSales / tCount
    : null;

  let ly = null;
  if (row.ly && typeof row.ly === "object") {
    const lySales = isFiniteNum(row.ly.netSales) && row.ly.netSales > 0 ? row.ly.netSales : null;
    const lyLabor = isFiniteNum(row.ly.laborDollars) && row.ly.laborDollars >= 0 ? row.ly.laborDollars : null;
    const lyHours = isFiniteNum(row.ly.laborHours) && row.ly.laborHours > 0 ? row.ly.laborHours : null;
    const lyTCount = isFiniteNum(row.ly.tCount) && row.ly.tCount > 0 ? row.ly.tCount : null;
    const lySpmh = lySales !== null && lyHours !== null ? lySales / lyHours : null;
    const lyLaborPct = lySales !== null && lyLabor !== null ? (lyLabor / lySales) * 100 : null;
    const lyAvgTicket = lySales !== null && lyTCount !== null ? lySales / lyTCount : null;
    ly = {
      netSales: lySales,
      netSalesPct: pctChange(netSales, lySales),
      spmh: lySpmh,
      spmhPct: pctChange(spmh, lySpmh),
      laborPct: lyLaborPct,
      laborPctPts: isFiniteNum(laborPct) && isFiniteNum(lyLaborPct) ? laborPct - lyLaborPct : null,
      tCount: lyTCount,
      tCountPct: pctChange(tCount, lyTCount),
      avgTicket: lyAvgTicket,
      avgTicketPct: pctChange(avgTicket, lyAvgTicket),
    };
  }

  return {
    netSales,
    laborDollars,
    laborHours,
    otHours,
    tCount,
    laborPending,
    laborPct,
    spmh,
    avgTicket,
    ly,
  };
}

export function validateSalesPayload(payload) {
  const errors = [];
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, errors: ["Payload must be a JSON object."] };
  }
  if (payload.schemaVersion !== 1) {
    errors.push("schemaVersion must be 1.");
  }
  if (!payload.stores || typeof payload.stores !== "object" || Array.isArray(payload.stores)) {
    errors.push("stores must be an object keyed by store code.");
    return { ok: false, errors };
  }
  const keys = Object.keys(payload.stores);
  if (!keys.length) errors.push("stores must include at least one store.");
  keys.forEach((code) => {
    if (STORE_ORDER.indexOf(code) === -1) {
      errors.push("Unknown store code: " + code);
      return;
    }
    const store = payload.stores[code];
    if (!store || typeof store !== "object") {
      errors.push(code + ": store entry must be an object.");
      return;
    }
    if (store.daily != null && !Array.isArray(store.daily)) {
      errors.push(code + ": daily must be an array.");
    }
    if (store.weekly != null && !Array.isArray(store.weekly)) {
      errors.push(code + ": weekly must be an array.");
    }
    if (store.rollingYear != null) {
      if (typeof store.rollingYear !== "object" || !Array.isArray(store.rollingYear.series)) {
        errors.push(code + ": rollingYear.series must be an array.");
      }
    }
  });
  return { ok: errors.length === 0, errors };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function svgEl(tag, attrs) {
  const node = typeof document.createElementNS === "function" ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
  Object.keys(attrs || {}).forEach((k) => {
    if (attrs[k] != null) {
      node.setAttribute(k, String(attrs[k]));
      if (k === "class" && node.classList) {
        String(attrs[k]).split(/\s+/).filter(Boolean).forEach((c) => node.classList.add(c));
      }
    }
  });
  return node;
}

function makeDeltaBadge(delta, invertGood) {
  if (!isFiniteNum(delta)) return null;
  const good = invertGood ? delta <= 0 : delta >= 0;
  return el("span", "sales-delta " + (good ? "is-up" : "is-down"), formatDeltaPct(delta));
}

function buildKpiCard(label, value, subNodes, isPrimary) {
  const card = el("div", "sales-kpi-card" + (isPrimary ? " is-primary" : ""));
  card.appendChild(el("span", "sales-kpi-label", label));
  card.appendChild(el("strong", "sales-kpi-value", value));
  if (subNodes && subNodes.length) {
    const sub = el("div", "sales-kpi-sub");
    subNodes.forEach((n) => {
      if (typeof n === "string") sub.appendChild(document.createTextNode(n));
      else if (n) sub.appendChild(n);
    });
    card.appendChild(sub);
  }
  return card;
}

function buildRollingYearChart(store) {
  const ry = store && store.rollingYear;
  const series = (ry && Array.isArray(ry.series)) ? ry.series.filter((p) => p && isFiniteNum(p.netSales)) : [];
  const card = el("div", "sales-subcard");
  const head = el("div", "sales-subcard-head");
  const title = ry && ry.granularity === "weekly"
    ? "Rolling-year weekly net sales"
    : "Rolling 12-month net sales";
  head.appendChild(el("h3", "", title));

  if (!series.length) {
    card.appendChild(head);
    card.appendChild(el("p", "muted sales-dash-empty", "No rolling-year series available yet."));
    return card;
  }

  const hasLy = series.some((p) => isFiniteNum(p.lyNetSales) && p.lyNetSales > 0);
  const legend = el("div", "sales-legend");
  const curItem = el("span", "sales-legend-item");
  curItem.append(el("i", "sales-legend-dot is-cur"), document.createTextNode("Current"));
  legend.appendChild(curItem);
  if (hasLy) {
    const lyItem = el("span", "sales-legend-item");
    lyItem.append(el("i", "sales-legend-dot is-ly"), document.createTextNode("Prior year"));
    legend.appendChild(lyItem);
  }
  head.appendChild(legend);
  card.appendChild(head);

  const W = 600;
  const H = 190;
  const padL = 52;
  const padR = 12;
  const padT = 14;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxVal = Math.max(
    1,
    ...series.map((p) => Math.max(p.netSales || 0, isFiniteNum(p.lyNetSales) ? p.lyNetSales : 0))
  );
  const ceilStep = maxVal >= 50000 ? 25000 : maxVal >= 10000 ? 5000 : 1000;
  const yMax = Math.ceil(maxVal / ceilStep) * ceilStep;

  const svg = svgEl("svg", {
    class: "sales-chart-svg",
    viewBox: "0 0 " + W + " " + H,
    role: "img",
    "aria-label": title,
  });

  // Horizontal grid lines & Y axis labels
  [0, 0.5, 1].forEach((frac) => {
    const y = padT + plotH * (1 - frac);
    const val = yMax * frac;
    svg.appendChild(svgEl("line", {
      x1: padL, y1: y, x2: W - padR, y2: y,
      stroke: "var(--line)", "stroke-width": 1,
    }));
    const lbl = svgEl("text", {
      x: padL - 6, y: y + 4,
      "text-anchor": "end", "font-size": 10, fill: "var(--ink)", opacity: 0.7,
    });
    lbl.textContent = val >= 1000 ? "$" + Math.round(val / 1000) + "k" : "$" + Math.round(val);
    svg.appendChild(lbl);
  });

  const tooltip = el("div", "sales-chart-tooltip");
  const showPoint = (pt) => {
    tooltip.innerHTML = "";
    const left = el("strong", "", (pt.label || pt.period || "") + ": " + formatUsd(pt.netSales));
    tooltip.appendChild(left);
    if (isFiniteNum(pt.lyNetSales) && pt.lyNetSales > 0) {
      const delta = pctChange(pt.netSales, pt.lyNetSales);
      const right = el("span", "");
      right.append(
        document.createTextNode("LY " + formatUsd(pt.lyNetSales) + " "),
        makeDeltaBadge(delta, false) || document.createTextNode("")
      );
      tooltip.appendChild(right);
    }
  };

  const n = series.length;
  const slot = plotW / n;
  const barW = Math.max(3, Math.min(28, slot * 0.66));
  const lyPoints = [];
  const labelEvery = n > 14 ? Math.ceil(n / 8) : n > 8 ? 2 : 1;

  series.forEach((pt, idx) => {
    const cx = padL + slot * idx + slot / 2;
    const h = Math.max(1, (pt.netSales / yMax) * plotH);
    const y = padT + plotH - h;
    const rect = svgEl("rect", {
      x: (cx - barW / 2).toFixed(1),
      y: y.toFixed(1),
      width: barW.toFixed(1),
      height: h.toFixed(1),
      rx: Math.min(3, barW / 2).toFixed(1),
      fill: "var(--maroon)",
      opacity: 0.88,
      tabindex: 0,
    });
    rect.addEventListener("mouseenter", () => showPoint(pt));
    rect.addEventListener("focus", () => showPoint(pt));
    rect.addEventListener("click", () => showPoint(pt));
    svg.appendChild(rect);

    if (isFiniteNum(pt.lyNetSales) && pt.lyNetSales > 0) {
      const lyY = padT + plotH - (pt.lyNetSales / yMax) * plotH;
      lyPoints.push(cx.toFixed(1) + "," + lyY.toFixed(1));
    }

    if (idx % labelEvery === 0 || idx === n - 1) {
      const xLbl = svgEl("text", {
        x: cx.toFixed(1),
        y: H - 8,
        "text-anchor": "middle",
        "font-size": 10,
        fill: "var(--ink)",
        opacity: 0.72,
      });
      xLbl.textContent = pt.label || pt.period || "";
      svg.appendChild(xLbl);
    }
  });

  if (lyPoints.length >= 2) {
    svg.appendChild(svgEl("polyline", {
      points: lyPoints.join(" "),
      fill: "none",
      stroke: "var(--accent)",
      "stroke-width": 2.2,
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
    }));
  }

  const wrap = el("div", "sales-chart-wrap");
  wrap.appendChild(svg);
  showPoint(series[series.length - 1]);
  wrap.appendChild(tooltip);
  card.appendChild(wrap);
  return card;
}

function buildQualtricsCard(store, state, redraw) {
  const q = store && store.qualtrics;
  if (!q || typeof q !== "object") return null;

  const card = el("div", "sales-subcard");
  const head = el("div", "sales-subcard-head");
  head.appendChild(el("h3", "", "Guest sentiment (Qualtrics)"));
  if (q.throughDate) {
    head.appendChild(el("span", "muted", "Through " + formatShortDate(q.throughDate)));
  }
  card.appendChild(head);

  const presets = q.presets && typeof q.presets === "object" ? q.presets : {};
  const presetKeys = PRESET_ORDER.filter((k) => presets[k]).concat(
    Object.keys(presets).filter((k) => PRESET_ORDER.indexOf(k) === -1)
  );
  const intervals = Array.isArray(q.intervals) ? q.intervals : [];

  if (!presetKeys.length && !intervals.length) {
    card.appendChild(el("p", "muted sales-dash-empty", "No Qualtrics reports loaded yet."));
    return card;
  }

  if (!state.qMode) {
    state.qMode = presetKeys.length ? "preset:" + presetKeys[0] : "interval:" + (intervals.length - 1);
  }

  const controls = el("div", "sales-qualtrics-controls");
  presetKeys.forEach((key) => {
    const p = presets[key];
    const active = state.qMode === "preset:" + key;
    const btn = el("button", active ? "is-active" : "", p.label || key);
    btn.type = "button";
    btn.addEventListener("click", () => {
      state.qMode = "preset:" + key;
      redraw();
    });
    controls.appendChild(btn);
  });

  if (intervals.length) {
    const sel = document.createElement("select");
    sel.setAttribute("aria-label", "Qualtrics interval");
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Weekly interval…";
    sel.appendChild(placeholder);
    intervals.forEach((iv, idx) => {
      const opt = document.createElement("option");
      opt.value = "interval:" + idx;
      opt.textContent = formatRangeLabel(iv.start, iv.end) + (isFiniteNum(iv.responses) ? " (n=" + iv.responses + ")" : "");
      sel.appendChild(opt);
    });
    sel.value = state.qMode.startsWith("interval:") ? state.qMode : "";
    sel.addEventListener("change", () => {
      if (sel.value) {
        state.qMode = sel.value;
        redraw();
      }
    });
    controls.appendChild(sel);
  }
  card.appendChild(controls);

  let selected = null;
  if (state.qMode.startsWith("preset:")) {
    selected = presets[state.qMode.slice(7)] || presets[presetKeys[0]];
  } else if (state.qMode.startsWith("interval:")) {
    selected = intervals[Number(state.qMode.slice(9))] || intervals[intervals.length - 1];
  }
  if (!selected) return card;

  const metrics = selected.metrics && typeof selected.metrics === "object" ? selected.metrics : {};
  const summary = el("div", "sales-q-summary");
  const gliBox = el("div", "sales-q-stat");
  gliBox.append(el("strong", "", formatPct(metrics.gli)), el("span", "", "GLI"));
  const osatBox = el("div", "sales-q-stat");
  osatBox.append(el("strong", "", formatPct(metrics.osat)), el("span", "", "OSAT"));
  const nBox = el("div", "sales-q-stat");
  nBox.append(el("strong", "", formatInt(selected.responses)), el("span", "", "Responses"));
  summary.append(gliBox, osatBox, nBox);
  card.appendChild(summary);

  const bars = el("div", "sales-q-bars");
  const metricKeys = Object.keys(QUALTRICS_LABELS).filter((k) => k in metrics).concat(
    Object.keys(metrics).filter((k) => !(k in QUALTRICS_LABELS))
  );
  metricKeys.forEach((k) => {
    const val = metrics[k];
    if (!isFiniteNum(val)) return;
    const row = el("div", "sales-q-bar-row");
    row.appendChild(el("span", "", QUALTRICS_LABELS[k] || k));
    row.appendChild(el("strong", "", formatPct(val)));
    const track = el("div", "sales-q-track");
    const fill = el("div", "sales-q-fill");
    fill.style.width = Math.max(0, Math.min(100, val)).toFixed(1) + "%";
    track.appendChild(fill);
    row.appendChild(track);
    bars.appendChild(row);
  });
  card.appendChild(bars);

  if (q.note) {
    card.appendChild(el("p", "sales-q-note", q.note));
  }
  return card;
}

export function renderSalesDashboard(host, options) {
  const opts = options || {};
  if (!host) return { reload: () => {} };

  const state = {
    loading: !opts.data,
    error: "",
    forbidden: false,
    data: opts.data || null,
    view: opts.initialView === "weekly" ? "weekly" : "daily",
    storeCode: opts.initialStore || "",
    dailyIndex: -1,
    weeklyIndex: -1,
    expanded: Boolean(opts.initialExpanded),
    qMode: "",
  };

  function orderedStoreCodes() {
    const d = state.data;
    if (!d) return [];
    const auth = Array.isArray(d.authorizedStores) ? d.authorizedStores : Object.keys(d.stores || {});
    return STORE_ORDER.filter((code) => auth.indexOf(code) !== -1);
  }

  function ensureStoreSelected() {
    const codes = orderedStoreCodes();
    if (!codes.length) {
      state.storeCode = "";
      return;
    }
    if (codes.indexOf(state.storeCode) === -1) {
      const preferred = String(opts.activeStore || "").toUpperCase();
      state.storeCode = codes.indexOf(preferred) !== -1 ? preferred : codes[0];
    }
  }

  function paint() {
    host.innerHTML = "";
    host.className = "home-panel sales-dash-panel";

    if (state.forbidden) {
      host.hidden = true;
      return;
    }
    host.hidden = false;

    const head = el("div", "sales-dash-head");
    const titleWrap = el("div", "sales-dash-title-wrap");
    titleWrap.appendChild(el("h2", "", "Sales & Labor"));
    if (state.loading) {
      titleWrap.appendChild(el("p", "sales-dash-freshness", "Loading latest store numbers…"));
      head.appendChild(titleWrap);
      host.appendChild(head);
      return;
    }

    if (state.error) {
      titleWrap.appendChild(el("p", "sales-dash-freshness", "Could not load Sales & Labor right now."));
      head.appendChild(titleWrap);
      host.appendChild(head);
      host.appendChild(el("p", "sales-dash-error", state.error));
      const retry = el("button", "secondary", "Try again");
      retry.type = "button";
      retry.addEventListener("click", () => load());
      host.appendChild(retry);
      return;
    }

    const d = state.data || {};
    const codes = orderedStoreCodes();
    ensureStoreSelected();

    const updatedLabel = d.updatedAt
      ? "Last updated " + formatUpdatedAtCT(d.updatedAt)
      : "Waiting for first daily refresh";
    titleWrap.appendChild(el("p", "sales-dash-freshness", updatedLabel));
    head.appendChild(titleWrap);

    if (d.configured === false || !codes.length || !d.stores || !Object.keys(d.stores).length) {
      host.appendChild(head);
      host.appendChild(el(
        "p",
        "muted sales-dash-empty",
        "No sales and labor snapshot has been published yet. Once the daily 11:15 AM CT refresh runs, store numbers will appear here automatically."
      ));
      return;
    }

    // Daily / Weekly toggle
    const seg = el("div", "sales-dash-seg");
    seg.setAttribute("role", "tablist");
    seg.setAttribute("aria-label", "Timeframe");
    ["daily", "weekly"].forEach((mode) => {
      const btn = el("button", state.view === mode ? "is-active" : "", mode === "daily" ? "Daily" : "Weekly");
      btn.type = "button";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", state.view === mode ? "true" : "false");
      btn.addEventListener("click", () => {
        state.view = mode;
        paint();
      });
      seg.appendChild(btn);
    });
    head.appendChild(seg);
    host.appendChild(head);

    // Controls: Store selector (only when >1 store!) + Date/Week stepper
    const controls = el("div", "sales-dash-controls");
    const activeStore = d.stores[state.storeCode] || null;
    const meta = STORE_META[state.storeCode] || { code: state.storeCode, name: state.storeCode, shortName: state.storeCode, brand: "ranch" };

    if (codes.length > 1) {
      const strip = el("div", "sales-dash-stores");
      strip.setAttribute("role", "group");
      strip.setAttribute("aria-label", "Store selector");
      codes.forEach((code) => {
        const m = STORE_META[code] || { code, shortName: code };
        const btn = el("button", "sales-store-chip" + (code === state.storeCode ? " is-active" : ""), m.shortName);
        btn.type = "button";
        btn.dataset.salesStore = code;
        btn.setAttribute("aria-pressed", code === state.storeCode ? "true" : "false");
        btn.addEventListener("click", () => {
          state.storeCode = code;
          state.dailyIndex = -1;
          state.weeklyIndex = -1;
          state.qMode = "";
          paint();
        });
        strip.appendChild(btn);
      });
      controls.appendChild(strip);
    } else {
      const single = el("div", "sales-store-single");
      single.appendChild(el("span", "store-badge " + meta.brand, meta.code));
      single.appendChild(el("span", "", (activeStore && activeStore.name) || meta.name));
      controls.appendChild(single);
    }

    const rows = state.view === "weekly"
      ? (activeStore && Array.isArray(activeStore.weekly) ? activeStore.weekly : [])
      : (activeStore && Array.isArray(activeStore.daily) ? activeStore.daily : []);

    let idx = state.view === "weekly" ? state.weeklyIndex : state.dailyIndex;
    if (idx < 0 || idx >= rows.length) idx = rows.length - 1;
    if (state.view === "weekly") state.weeklyIndex = idx;
    else state.dailyIndex = idx;

    if (rows.length) {
      const stepper = el("div", "sales-dash-stepper");
      const prevBtn = el("button", "", "‹");
      prevBtn.type = "button";
      prevBtn.setAttribute("aria-label", state.view === "weekly" ? "Previous week" : "Previous day");
      prevBtn.disabled = idx <= 0;
      prevBtn.addEventListener("click", () => {
        if (state.view === "weekly") state.weeklyIndex = Math.max(0, idx - 1);
        else state.dailyIndex = Math.max(0, idx - 1);
        paint();
      });

      const select = document.createElement("select");
      select.setAttribute("aria-label", state.view === "weekly" ? "Select week" : "Select day");
      rows.forEach((r, i) => {
        const opt = document.createElement("option");
        opt.value = String(i);
        if (state.view === "weekly") {
          opt.textContent = formatRangeLabel(r.weekStart, r.weekEnd) + (r.partial ? " (partial)" : "");
        } else {
          opt.textContent = formatShortDate(r.date);
        }
        select.appendChild(opt);
      });
      select.value = String(idx);
      select.addEventListener("change", () => {
        const next = Number(select.value);
        if (state.view === "weekly") state.weeklyIndex = next;
        else state.dailyIndex = next;
        paint();
      });

      const nextBtn = el("button", "", "›");
      nextBtn.type = "button";
      nextBtn.setAttribute("aria-label", state.view === "weekly" ? "Next week" : "Next day");
      nextBtn.disabled = idx >= rows.length - 1;
      nextBtn.addEventListener("click", () => {
        if (state.view === "weekly") state.weeklyIndex = Math.min(rows.length - 1, idx + 1);
        else state.dailyIndex = Math.min(rows.length - 1, idx + 1);
        paint();
      });

      stepper.append(prevBtn, select, nextBtn);
      controls.appendChild(stepper);
    }
    host.appendChild(controls);

    if (!activeStore || !rows.length) {
      host.appendChild(el("p", "muted sales-dash-empty", "No " + state.view + " rows reported yet for " + meta.name + "."));
      return;
    }

    const row = rows[idx];
    const m = computeMetrics(row);
    const targets = (activeStore && activeStore.targets) || {};

    if (state.view === "weekly" && row.partial) {
      const daysTxt = isFiniteNum(row.daysReported) ? row.daysReported + " of 7 days reported" : "Partial week";
      host.appendChild(el("p", "sales-dash-meta-banner", "Partial week (" + daysTxt + ")."));
    } else if (m.laborPending) {
      host.appendChild(el("p", "sales-dash-meta-banner", "Net sales reported; labor hours and dollars are pending the weekly payroll report."));
    }

    // KPI Grid
    const grid = el("div", "sales-kpi-grid");

    const salesSub = [];
    if (m.ly && isFiniteNum(m.ly.netSalesPct)) {
      salesSub.push(makeDeltaBadge(m.ly.netSalesPct, false));
    }
    grid.appendChild(buildKpiCard("Net Sales", formatUsd(m.netSales), salesSub, true));

    const laborSub = [];
    if (m.laborPending) laborSub.push("Weekly report pending");
    grid.appendChild(buildKpiCard("Labor $", m.laborPending ? "Pending" : formatUsd(m.laborDollars), laborSub, false));

    const lpSub = [];
    if (!m.laborPending && isFiniteNum(targets.laborPct)) {
      lpSub.push("Target " + targets.laborPct + "%");
    }
    if (!m.laborPending && m.ly && isFiniteNum(m.ly.laborPctPts)) {
      const pts = m.ly.laborPctPts;
      lpSub.push(el("span", "sales-delta " + (pts <= 0 ? "is-up" : "is-down"), (pts >= 0 ? "+" : "") + pts.toFixed(1) + " pts LY"));
    }
    grid.appendChild(buildKpiCard("Labor %", m.laborPending ? "Pending" : formatPct(m.laborPct), lpSub, false));

    const spmhSub = [];
    if (!m.laborPending && isFiniteNum(targets.spmh)) {
      spmhSub.push("Target $" + targets.spmh);
    }
    if (!m.laborPending && m.ly && isFiniteNum(m.ly.spmhPct)) {
      spmhSub.push(makeDeltaBadge(m.ly.spmhPct, false));
    }
    grid.appendChild(buildKpiCard("SPMH", m.laborPending ? "Pending" : formatUsd2(m.spmh), spmhSub, false));

    const hrsSub = [];
    if (!m.laborPending && isFiniteNum(m.otHours)) {
      hrsSub.push("OT: " + m.otHours.toFixed(1) + " hrs");
    }
    grid.appendChild(buildKpiCard("Labor Hours", m.laborPending ? "Pending" : formatHours(m.laborHours), hrsSub, false));

    const tcSub = [];
    if (m.ly && isFiniteNum(m.ly.tCountPct)) {
      tcSub.push(makeDeltaBadge(m.ly.tCountPct, false));
    }
    grid.appendChild(buildKpiCard("T-Counts", formatInt(m.tCount), tcSub, false));

    const atSub = [];
    if (m.ly && isFiniteNum(m.ly.avgTicketPct)) {
      atSub.push(makeDeltaBadge(m.ly.avgTicketPct, false));
    }
    grid.appendChild(buildKpiCard("Avg Ticket", formatUsd2(m.avgTicket), atSub, false));

    host.appendChild(grid);

    // Expandable Trends & Guest Sentiment drawer
    const hasRolling = Boolean(activeStore.rollingYear && Array.isArray(activeStore.rollingYear.series) && activeStore.rollingYear.series.length);
    const hasQualtrics = Boolean(activeStore.qualtrics);

    if (hasRolling || hasQualtrics) {
      const bar = el("div", "sales-dash-expand-bar");
      const labelBits = [];
      if (hasRolling) labelBits.push("Rolling-year trends");
      if (hasQualtrics) labelBits.push("Guest sentiment");
      const toggleBtn = el(
        "button",
        "sales-expand-btn",
        (state.expanded ? "Hide " : "View ") + labelBits.join(" & ") + (state.expanded ? " ▴" : " ▾")
      );
      toggleBtn.type = "button";
      toggleBtn.setAttribute("aria-expanded", state.expanded ? "true" : "false");
      toggleBtn.addEventListener("click", () => {
        state.expanded = !state.expanded;
        paint();
      });
      bar.appendChild(toggleBtn);
      if (activeStore.throughDate) {
        bar.appendChild(el("span", "muted", "Data through " + formatShortDate(activeStore.throughDate)));
      }
      host.appendChild(bar);

      if (state.expanded) {
        const details = el("div", "sales-dash-details");
        if (hasRolling) details.appendChild(buildRollingYearChart(activeStore));
        if (hasQualtrics) {
          const qCard = buildQualtricsCard(activeStore, state, paint);
          if (qCard) details.appendChild(qCard);
        }
        host.appendChild(details);
      }
    }
  }

  async function load() {
    if (opts.data) {
      state.loading = false;
      state.data = opts.data;
      paint();
      return;
    }
    if (typeof opts.api !== "function") {
      state.loading = false;
      state.error = "Dashboard service is not connected.";
      paint();
      return;
    }
    state.loading = true;
    state.error = "";
    paint();
    try {
      const res = await opts.api("getSalesDashboard", {});
      state.loading = false;
      state.data = res;
      paint();
    } catch (err) {
      state.loading = false;
      if (err && (err.code === "forbidden" || err.code === "unauthorized")) {
        state.forbidden = true;
        paint();
        return;
      }
      state.error = (err && err.message) || "Unable to load sales dashboard.";
      paint();
    }
  }

  load();
  return { reload: load, paint };
}
