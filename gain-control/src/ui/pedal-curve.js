/**
 * The pedal's own frequency curve, in its row: what it does to the guitar's signal, which is the 0 dB
 * line. One for quiet notes, and while playing one as played, lower where the pedal clips. The
 * lab's plot stays the gain control's alone.
 */

import { PEDALS, PEDAL_LED } from "../models/pedals.js";
import { clipGainAt, pedalResponse } from "../models/pedal-response.js";
import { createRecentReadings } from "./recent-readings.js";
import { logFrequencies } from "../../../src/lab/dsp/response.js";
import { s } from "../../../src/lab/ui/schematic-svg.js";

const F0 = 50, F1 = 10000, FREQS = logFrequencies(F0, F1, 96);
const TOP_DB = 40, BOTTOM_DB = -20;
const W = 340, H = 104, PLOT = Object.freeze({ x: 28, y: 5, w: 306, h: 82 });
const DRAW_MS = 100;

const xOf = (hz) => (PLOT.w * Math.log(hz / F0)) / Math.log(F1 / F0);
const yOf = (db) => (PLOT.h * (TOP_DB - db)) / (TOP_DB - BOTTOM_DB);
const XS = Array.from(FREQS, (f) => xOf(f).toFixed(1));
const pathOf = (db) => `M ${XS.map((x, i) => `${x} ${yOf(db[i]).toFixed(1)}`).join(" L ")}`;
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
  const keyed = (kind, name) => { const value = el("span", "curve-value"), item = el("span", "curve-key", name, value); item.dataset.kind = kind; return { item, value }; };
  const quietKey = keyed("quiet", "quiet notes"), playedKey = keyed("played", "as played");
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
  root.append(el("div", "push-head", el("span", "field-label", "Response"), el("span", "curve-keys", quietKey.item, playedKey.item)), svg);

  for (const db of [40, 20, 0, -20]) {
    const y = PLOT.y + yOf(db);
    s("path", { class: db === 0 ? "curve-zero" : "curve-grid", d: `M ${PLOT.x} ${y} h ${PLOT.w}` }, svg);
    s("text", { class: "curve-label", x: PLOT.x - 5, y: y + 3, "text-anchor": "end" }, svg).textContent = db > 0 ? `+${db}` : db < 0 ? `−${-db}` : "0dB";
  }
  for (const [hz, text] of [[100, "100"], [1000, "1k"], [10000, "10kHz"]]) {
    const x = PLOT.x + xOf(hz);
    s("path", { class: "curve-grid", d: `M ${x} ${PLOT.y} v ${PLOT.h}` }, svg);
    s("text", { class: "curve-label", x, y: H - 4, "text-anchor": hz === F1 ? "end" : "middle" }, svg).textContent = text;
  }
  // Its own viewport, which cuts off what runs out of the scale.
  const plot = s("svg", { x: PLOT.x, y: PLOT.y, width: PLOT.w, height: PLOT.h }, svg);
  const quietPath = s("path", { class: "curve-quiet" }, plot), playedPath = s("path", { class: "curve-played" }, plot);
  const cursor = s("g", { visibility: "hidden" }, svg), hair = s("path", { class: "curve-hair", d: `M 0 ${PLOT.y} v ${PLOT.h}` }, cursor);
  const at = s("text", { class: "curve-label curve-at", y: PLOT.y + 9 }, cursor);

  const recent = createRecentReadings();
  let response = null, madeFor = "", key = "", on = false, playing = false, clipGain = null, quiet = null, played = null, hover = -1, drawnAt = 0;

  function readout() {
    const i = hover;
    cursor.setAttribute("visibility", i < 0 ? "hidden" : "visible");
    quietKey.value.textContent = i < 0 ? "" : dbText(quiet[i]);
    playedKey.value.textContent = i < 0 || !played ? "" : dbText(played[i]);
    if (i < 0) return;
    const x = PLOT.x + Number(XS[i]), left = i > FREQS.length / 2;
    hair.setAttribute("transform", `translate(${x} 0)`);
    at.setAttribute("x", x + (left ? -5 : 5));
    at.setAttribute("text-anchor", left ? "end" : "start");
    at.textContent = hzText(FREQS[i]);
  }

  /** The curve as played, once there is a level to draw it for. */
  function drawPlayed() {
    played = on && playing && clipGain !== null ? response.db(clipGain) : null;
    playedPath.setAttribute("d", played ? pathOf(played) : "");
    playedKey.item.hidden = !played;
    readout();
  }

  const point = (e) => {
    const box = svg.getBoundingClientRect(), x = ((e.clientX - box.left) * W) / box.width - PLOT.x;
    hover = quiet && x >= 0 && x <= PLOT.w ? Math.round((x / PLOT.w) * (FREQS.length - 1)) : -1;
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
     * @param {boolean} o.on  whether it plays
     * @param {string} o.key  what its level depends on
     */
    render({ id, knobs, pickup, on: plays, key: next }) {
      const make = JSON.stringify([id, knobs, pickup]);
      if (make !== madeFor) {
        madeFor = make;
        response = pedalResponse(id, knobs, pickup, FREQS);
        quiet = response.db();
        quietPath.setAttribute("d", pathOf(quiet));
        const top = quiet.indexOf(Math.max(...quiet));
        svg.setAttribute("aria-label", `${PEDALS[id].label}'s frequency response: for quiet notes, ${dbText(quiet[top])} at most, near ${hzText(FREQS[top])}`);
      }
      if (next !== key) { key = next; recent.restart(); }
      if (!plays) clipGain = null;
      on = plays;
      drawPlayed();
    },
    setPlaying(now) {
      if (now === playing) return;
      playing = now;
      clipGain = null;
      recent.clear();
      if (response) drawPlayed();
    },
    /** @param {{ inputPeak?: number, drive?: Object<string, number> }} m  a meter message. A louder moment counts for more, by its power */
    meter({ inputPeak = 0, drive }) {
      const hit = drive?.[PEDAL_LED];
      if (!on || !playing || hit === undefined || !recent.add(inputPeak ** 2, clipGainAt(response.shape, hit))) return;
      const now = performance.now();
      if (now - drawnAt < DRAW_MS) return;
      drawnAt = now;
      let kept = 0, all = 0;
      for (const [, power, gain] of recent.rows) { kept += power * gain; all += power; }
      if (all > 0) { clipGain = kept / all; drawPlayed(); }
    },
  };
}
