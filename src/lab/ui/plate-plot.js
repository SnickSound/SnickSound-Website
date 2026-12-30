/**
 * A power tube's plate curves on a canvas: plate current against plate volts at even grid steps, the
 * dissipation limit, straight load lines and the idle point, with a heat map of what plays over them (`trace`) and the
 * highest volts it reaches. A crosshair reads volts, current, watts and the grid volts under the pointer.
 */

import { createDwellMap } from "./dwell-map.js";

export const COLORS = {
  field: "#0f1d2c",
  border: "rgba(100,125,148,0.45)",
  grid: "rgba(100,125,148,0.16)",
  label: "#8ea3b7",
  family: "rgba(142,163,183,0.62)",
  line: "rgba(237,232,220,0.75)",
  idle: "#e68a3e",
  limit: "#e0604a",
  over: "rgba(224,96,74,0.09)",
  live: "#7fb4e0",
  cursor: "rgba(237,232,220,0.55)",
  tipBg: "rgba(9,17,26,0.92)",
  tipText: "#ede8dc",
};
export const FONT = "500 10.5px 'IBM Plex Mono', ui-monospace, monospace";
/** What is this near the volts' axis (px) is a tube cut off. In class B that is half its time. */
const CUT_OFF = 6;
/** How long the highest volts stay marked (s). */
const PEAK_HELD = 2;
/** Room kept for them at the end of their axis (px). */
const PEAK_WIDE = 92;
export const PAD = { left: 48, right: 14, top: 12, bottom: 34 };

/** An axis step of 1, 2 or 5 times a power of ten, for about `count` of them up to `max`. */
export function niceStep(max, count) {
  const raw = max / count, base = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].find((k) => k * base >= raw * 0.999) * base;
}

/**
 * @typedef {Object} PlateView  volts to the cathode, currents of one tube in A
 * @property {number} vMax
 * @property {number} iMax
 * @property {{ volts: ArrayLike<number>, curves: { label: string, amps: ArrayLike<number> }[] }} family
 * @property {{ watts: number, label: string }} limit
 * @property {{ label: string, points: [number, number][], dashed?: boolean }[]} lines  straight, two points each
 * @property {{ v: number, i: number, label: string }} idle
 * @property {string} [live]  the live trace's name in the key, where there is one
 * @property {(v: number, i: number) => number | null} gridAt  the grid volts that give `i` at `v`
 * @property {string} summary  the plot in words, for its accessible name
 */

const SWATCHES = {
  line: `<path d="M1 6h24" stroke="${COLORS.line}" stroke-width="1.3"/>`,
  dashed: `<path d="M1 6h24" stroke="${COLORS.line}" stroke-width="1.3" stroke-dasharray="2 4"/>`,
  live: `<path d="M1 6h24" stroke="${COLORS.live}" stroke-width="3" opacity="0.45"/><path d="M8 6h10" stroke="#fff" stroke-width="3"/>`,
  limit: `<path d="M1 6h24" stroke="${COLORS.limit}" stroke-width="1.6" stroke-dasharray="6 4"/>`,
};

/** The plot's key, a list item for each kind of line. */
export function renderPlateLegend(list, { live, lines, limit }) {
  const items = [...(live ? [["live", live]] : []), ...lines.map((l) => [l.dashed ? "dashed" : "line", l.label]), ["limit", limit.label]];
  list.replaceChildren(...items.map(([kind, label]) => {
    const li = document.createElement("li");
    li.innerHTML = `<svg width="26" height="12" viewBox="0 0 26 12" aria-hidden="true">${SWATCHES[kind]}</svg>`;
    li.append(label);
    return li;
  }));
}

export function createPlatePlot(canvas) {
  /** @type {PlateView | null} */
  let view = null;
  let hover = null;
  /** The curves on their own, painted once, clear between them: the heat map goes under, the crosshair over. */
  const still = document.createElement("canvas");
  let painted = null;
  /** What plays: where the tube has been, and the highest volts of each of the last traces, [volts, seconds]. */
  const heat = createDwellMap();
  let peaks = [], frame = 0;

  /** The plot's own places on a canvas `w` by `h`. */
  function places(w, h) {
    const right = w - PAD.right, bottom = h - PAD.bottom;
    return { right, bottom, X: (v) => PAD.left + (v / view.vMax) * (right - PAD.left), Y: (i) => bottom - (i / view.iMax) * (bottom - PAD.top) };
  }

  function draw() {
    if (!view) return;
    const dpr = Math.max(1, window.devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight, wide = Math.round(w * dpr), high = Math.round(h * dpr);
    if (!w || !h) return;
    if (canvas.width !== wide || canvas.height !== high) {
      canvas.width = still.width = wide;
      canvas.height = still.height = high;
      painted = null;
    }
    if (painted !== view) {
      paint(still.getContext("2d"), dpr, w, h);
      painted = view;
    }
    const ctx = canvas.getContext("2d"), { right, bottom, X, Y } = places(w, h);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, wide, high);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = FONT;
    ctx.fillStyle = COLORS.field;
    ctx.fillRect(PAD.left, PAD.top, right - PAD.left, bottom - PAD.top);
    if (peaks.length) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAD.left, PAD.top, right - PAD.left, bottom - PAD.top);
      ctx.clip();
      heat.draw(ctx, bottom - CUT_OFF);
      ctx.restore();
    }
    ctx.drawImage(still, 0, 0, w, h);
    if (peaks.length) highest(ctx, { right, bottom, X });
    if (hover) crosshair(ctx, { right, bottom, X, Y });
  }

  /** The highest volts lately, marked on their axis, at its end if they are past it. */
  function highest(ctx, { right, bottom, X }) {
    const v = Math.max(...peaks.map(([volts]) => volts)), past = v > view.vMax, x = past ? right : X(v), text = `Peak ${Math.round(v)} V${past ? " →" : ""}`;
    ctx.fillStyle = COLORS.live;
    if (!past) { ctx.beginPath(); ctx.moveTo(x, bottom); ctx.lineTo(x - 4, bottom - 7); ctx.lineTo(x + 4, bottom - 7); ctx.fill(); }
    const tw = ctx.measureText(text).width + 8, tx = Math.min(right - tw - 2, Math.max(PAD.left + 2, x - tw / 2));
    ctx.fillStyle = COLORS.tipBg;
    ctx.fillRect(tx, bottom - 25, tw, 16);
    ctx.fillStyle = COLORS.live;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(text, tx + 4, bottom - 17);
  }

  function paint(ctx, dpr, w, h) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.font = FONT;
    ctx.lineJoin = "round";

    const { vMax, iMax } = view, { right, bottom, X, Y } = places(w, h);
    const stroke = (volts, amps, color, width) => {
      ctx.beginPath();
      for (let k = 0; k < volts.length; k++) ctx[k ? "lineTo" : "moveTo"](X(volts[k]), Y(amps[k]));
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    const boxes = [];
    /** A label on its own patch of field, moved up until it is clear of the others. */
    const tag = (text, x, y, color = COLORS.label) => {
      const tw = ctx.measureText(text).width + 6;
      const clear = () => !boxes.some((b) => Math.abs(b.y - y) < 13 && x < b.x + b.w && b.x < x + tw);
      x = Math.min(right - tw - 1, Math.max(PAD.left + 1, x));
      for (let k = 0; k < 12 && !clear(); k++) y -= 13;
      y = Math.min(bottom - 8, Math.max(PAD.top + 8, y));
      boxes.push({ x, y, w: tw });
      ctx.fillStyle = COLORS.field;
      ctx.fillRect(x, y - 7, tw, 14);
      ctx.fillStyle = color;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(text, x + 3, y);
    };

    // Frame and axes.
    ctx.lineWidth = 1;
    ctx.fillStyle = COLORS.label;
    const vStep = niceStep(vMax, w < 480 ? 5 : 9), iStep = niceStep(iMax, 6);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let v = 0; v <= vMax * 1.0001; v += vStep) {
      const x = Math.round(X(v)) + 0.5;
      ctx.strokeStyle = COLORS.grid;
      ctx.beginPath(); ctx.moveTo(x, PAD.top); ctx.lineTo(x, bottom); ctx.stroke();
      ctx.fillText(`${Math.round(v)}`, X(v), bottom + 5);
    }
    ctx.fillText("Plate to cathode (V)", (PAD.left + right) / 2, bottom + 19);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let i = 0; i <= iMax * 1.0001; i += iStep) {
      const y = Math.round(Y(i)) + 0.5;
      ctx.beginPath(); ctx.moveTo(PAD.left, y); ctx.lineTo(right, y); ctx.stroke();
      ctx.fillText(`${Math.round(1e3 * i)}`, PAD.left - 6, y);
    }
    ctx.save();
    ctx.translate(11, (PAD.top + bottom) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.fillText("Plate current, one tube (mA)", 0, 0);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.left, PAD.top, right - PAD.left, bottom - PAD.top);
    ctx.clip();

    // Past the dissipation limit.
    const { watts } = view.limit, edge = Array.from({ length: 120 }, (_, k) => (watts / iMax) * (vMax * iMax / watts) ** (k / 119));
    ctx.beginPath();
    edge.forEach((v, k) => ctx[k ? "lineTo" : "moveTo"](X(v), Y(watts / v)));
    ctx.lineTo(right, PAD.top);
    ctx.closePath();
    ctx.fillStyle = COLORS.over;
    ctx.fill();
    ctx.setLineDash([6, 4]);
    stroke(edge, edge.map((v) => watts / v), COLORS.limit, 1.4);
    ctx.setLineDash([]);

    for (const { amps } of view.family.curves) stroke(view.family.volts, amps, COLORS.family, 1);
    for (const { points, dashed } of view.lines) {
      ctx.setLineDash(dashed ? [2, 4] : []);
      stroke(points.map((p) => p[0]), points.map((p) => p[1]), COLORS.line, 1.1);
    }
    ctx.setLineDash([]);

    const { idle } = view;
    ctx.beginPath(); ctx.arc(X(idle.v), Y(idle.i), 7, 0, 2 * Math.PI); ctx.fillStyle = COLORS.field; ctx.fill();
    ctx.beginPath(); ctx.arc(X(idle.v), Y(idle.i), 5, 0, 2 * Math.PI); ctx.fillStyle = COLORS.idle; ctx.fill();
    ctx.restore();

    // Labels last, the ones that matter most first.
    tag(idle.label, X(idle.v) + 10, Y(idle.i) - 12, COLORS.tipText);
    const at = Math.min(vMax * 0.92, watts / (iMax * 0.09));
    tag(view.limit.label, X(at) - 20, Y(watts / at) - 11, COLORS.tipText);
    boxes.push({ x: right - PEAK_WIDE, y: bottom - 17, w: PEAK_WIDE });
    const { volts, curves } = view.family;
    for (const { label, amps } of curves) {
      let k = volts.length - 1;
      while (k > 0 && amps[k] > iMax) k--;
      const y = Y(amps[k]);
      if (y > bottom - 9) continue;
      const tw = ctx.measureText(label).width + 6, x = Math.min(right - tw - 1, X(volts[k]) - tw);
      if (!boxes.some((b) => Math.abs(b.y - y) < 13 && x < b.x + b.w && b.x < x + tw)) tag(label, x, y);
    }

    ctx.strokeStyle = COLORS.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(PAD.left + 0.5, PAD.top + 0.5, right - PAD.left - 1, bottom - PAD.top - 1);
  }

  function crosshair(ctx, { right, bottom, X, Y }) {
    const x = Math.min(right, Math.max(PAD.left, hover.x)), y = Math.min(bottom, Math.max(PAD.top, hover.y));
    const v = ((x - PAD.left) / (right - PAD.left)) * view.vMax, i = ((bottom - y) / (bottom - PAD.top)) * view.iMax, grid = view.gridAt(v, i);
    ctx.strokeStyle = COLORS.cursor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(X(v), PAD.top); ctx.lineTo(X(v), bottom);
    ctx.moveTo(PAD.left, Y(i)); ctx.lineTo(right, Y(i));
    ctx.stroke();
    const lines = [`${Math.round(v)} V · ${(1e3 * i).toFixed(1)} mA`, `${(v * i).toFixed(1)} W${grid === null ? "" : ` · grid ${grid.toFixed(1)} V`}`];
    const tw = Math.max(...lines.map((t) => ctx.measureText(t).width)) + 16, th = 38;
    const tx = x + 12 + tw > right ? x - 12 - tw : x + 12, ty = y - 12 - th < PAD.top ? y + 12 : y - 12 - th;
    ctx.fillStyle = COLORS.tipBg;
    ctx.fillRect(tx, ty, tw, th);
    ctx.fillStyle = COLORS.tipText;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    lines.forEach((t, k) => ctx.fillText(t, tx + 8, ty + 12 + 15 * k));
  }

  const point = (e) => {
    const box = canvas.getBoundingClientRect();
    hover = { x: e.clientX - box.left, y: e.clientY - box.top };
    draw();
  };
  const leave = () => { hover = null; draw(); };
  canvas.addEventListener("pointermove", point);
  canvas.addEventListener("pointerdown", point);
  canvas.addEventListener("pointerleave", leave);
  canvas.addEventListener("pointercancel", leave);
  new ResizeObserver(draw).observe(canvas);
  document.fonts?.load(FONT).then(() => { painted = null; draw(); });   // the first draw may be ahead of it

  return {
    /** @param {PlateView} next */
    update(next) {
      if (next.vMax !== view?.vMax || next.iMax !== view.iMax) heat.clear();
      view = next;
      canvas.setAttribute("aria-label", next.summary);
      draw();
    },
    /** What the tube does as it plays, all since the last time: plate volts and amps in turn, `rate` of them a second. Null once it stops. */
    trace(points, rate) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!points) { peaks = []; heat.clear(); }
      else if (view) {
        let most = 0;
        for (let k = 0; k < points.length; k += 2) most = Math.max(most, points[k]);
        peaks.push([most, points.length / 2 / rate]);
        for (let held = peaks.reduce((s, [, t]) => s + t, 0); peaks.length > 1 && held - peaks[0][1] >= PEAK_HELD;) held -= peaks.shift()[1];
        if (w && h) {
          const { X, Y } = places(w, h);
          heat.size(w, h);
          heat.add(points, 1 / rate, X, Y);
        } else heat.clear();   // out of sight nothing is followed
      }
      frame ||= requestAnimationFrame(() => { frame = 0; draw(); });
    },
  };
}
