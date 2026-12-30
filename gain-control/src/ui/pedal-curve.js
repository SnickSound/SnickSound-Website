/**
 * The pedal's own frequency curve, in its row: the boost or cut it applies as its knobs are set, from the
 * guitar's signal, which is the 0 dB line. The lab's plot stays the gain control's alone.
 */

import { PEDALS } from "../models/pedals.js";
import { pedalResponse } from "../models/pedal-response.js";
import { logFrequencies } from "../../../src/lab/dsp/response.js";
import { s } from "../../../src/lab/ui/schematic-svg.js";

const F0 = 50, F1 = 10000, FREQS = logFrequencies(F0, F1, 96);
/** The scale: +40 to −20 dB, moved by whole steps for a curve that peaks outside +40 to 0. */
const SPAN_DB = 60, STEP_DB = 20, TOP_DB = 40;
const W = 340, H = 104, PLOT = Object.freeze({ x: 28, y: 5, w: 306, h: 82 });

const xOf = (hz) => (PLOT.w * Math.log(hz / F0)) / Math.log(F1 / F0);
const yOf = (db, top) => (PLOT.h * (top - db)) / SPAN_DB;
const topFor = (peak) => (peak > 0 && peak <= TOP_DB ? TOP_DB : Math.max(0, STEP_DB * Math.ceil(peak / STEP_DB) + (peak > 0 ? 0 : STEP_DB)));
const XS = Array.from(FREQS, (f) => xOf(f).toFixed(1));
const pathOf = (db, top) => `M ${XS.map((x, i) => `${x} ${yOf(db[i], top).toFixed(1)}`).join(" L ")}`;
const hzText = (hz) => (hz >= 1000 ? `${(hz / 1000).toFixed(1)}kHz` : `${Math.round(hz / 10) * 10}Hz`);
const dbText = (db) => { const n = Math.round(db); return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}dB`; };

function el(tag, className, ...children) {
  const e = document.createElement(tag);
  e.className = className;
  e.append(...children);
  return e;
}

/** @param {HTMLElement} root */
export function createPedalCurve(root) {
  const value = el("span", "curve-value"), svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
  root.append(el("div", "push-head", el("span", "field-label", "Response"), value), svg);

  const levels = Array.from({ length: SPAN_DB / STEP_DB + 1 }, (_, i) => {
    const y = PLOT.y + (PLOT.h * i * STEP_DB) / SPAN_DB;
    return { line: s("path", { d: `M ${PLOT.x} ${y} h ${PLOT.w}` }, svg), label: s("text", { class: "curve-label", x: PLOT.x - 5, y: y + 3, "text-anchor": "end" }, svg) };
  });
  for (const [hz, text] of [[100, "100"], [1000, "1k"], [10000, "10kHz"]]) {
    const x = PLOT.x + xOf(hz);
    s("path", { class: "curve-grid", d: `M ${x} ${PLOT.y} v ${PLOT.h}` }, svg);
    s("text", { class: "curve-label", x, y: H - 4, "text-anchor": hz === F1 ? "end" : "middle" }, svg).textContent = text;
  }
  // Its own viewport, which cuts off what runs out of the scale.
  const plot = s("svg", { x: PLOT.x, y: PLOT.y, width: PLOT.w, height: PLOT.h }, svg);
  const traces = ["curve-glow", "curve-trace"].map((name) => s("path", { class: name }, plot));
  const cursor = s("g", { visibility: "hidden" }, svg), hair = s("path", { class: "curve-hair", d: `M 0 ${PLOT.y} v ${PLOT.h}` }, cursor);
  const at = s("text", { class: "curve-label curve-at", y: PLOT.y + 9 }, cursor);

  let db = null, madeFor = "", top = null, hover = -1;

  function setScale(next) {
    if (next === top) return;
    top = next;
    levels.forEach(({ line, label }, i) => {
      const level = top - i * STEP_DB;
      line.setAttribute("class", level === 0 ? "curve-zero" : "curve-grid");
      label.textContent = level > 0 ? `+${level}` : level < 0 ? `−${-level}` : "0dB";
    });
  }

  function readout() {
    const i = hover;
    cursor.setAttribute("visibility", i < 0 ? "hidden" : "visible");
    value.textContent = i < 0 ? "" : dbText(db[i]);
    if (i < 0) return;
    const x = PLOT.x + Number(XS[i]), left = i > FREQS.length / 2;
    hair.setAttribute("transform", `translate(${x} 0)`);
    at.setAttribute("x", x + (left ? -5 : 5));
    at.setAttribute("text-anchor", left ? "end" : "start");
    at.textContent = hzText(FREQS[i]);
  }

  const point = (e) => {
    const box = svg.getBoundingClientRect(), x = ((e.clientX - box.left) * W) / box.width - PLOT.x;
    hover = db && x >= 0 && x <= PLOT.w ? Math.round((x / PLOT.w) * (FREQS.length - 1)) : -1;
    readout();
  };
  const leave = () => { hover = -1; readout(); };
  svg.addEventListener("pointermove", point);
  svg.addEventListener("pointerdown", point);
  svg.addEventListener("pointerleave", leave);
  svg.addEventListener("pointercancel", leave);

  return {
    /**
     * @param {Object} o
     * @param {string} o.id  the pedal selected, on or not  @param {Object<string, number>} o.knobs  @param {string} o.pickup
     */
    render({ id, knobs, pickup }) {
      const make = JSON.stringify([id, knobs, pickup]);
      if (make === madeFor) return;
      madeFor = make;
      db = pedalResponse(id, knobs, pickup, FREQS);
      const peak = db.indexOf(Math.max(...db));
      setScale(topFor(db[peak]));
      for (const path of traces) path.setAttribute("d", pathOf(db, top));
      svg.setAttribute("aria-label", `${PEDALS[id].label}'s frequency response: ${dbText(db[peak])} at most, near ${hzText(FREQS[peak])}`);
      readout();
    },
  };
}
