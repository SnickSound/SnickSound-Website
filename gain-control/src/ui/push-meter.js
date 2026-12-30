/**
 * How hard V1 is hit, in the pedal's row: the guitar's own level and what reaches V1's grid, on one
 * scale with the voltage V1 clips from, and how much louder the pedal makes the one than the other.
 * From the engine's meter messages (about 30 a second), so only while playing.
 */

import { DI_VOLTS_PER_FS } from "../../../src/lab/models/snapshots/stages.js";
import { createRecentReadings } from "./recent-readings.js";

/** The bars' ends, in dB from V1's clipping voltage (styles.css marks 0 on them). */
const FLOOR_DB = -24, CEILING_DB = 8;
const FALL_DB_S = 20;
const TEXT_MS = 250;
/** Under this the guitar is too quiet to compare with (volts, on average). */
const QUIET = 0.005;

const toDb = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const volts = (v) => `${v.toFixed(v < 9.95 ? 1 : 0)}V`;
const signed = (db) => { const n = Math.round(db); return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}dB`; };
/** A peak as a share of the clipping voltage, in words: at half of it V1 only colours the sound, at all of it 2 to 7 dB of the peak is gone. */
const verdict = (share) => (share >= 1 ? "Clipping" : share >= 0.5 ? "On the edge" : "Mostly clean");

function el(tag, className, ...children) {
  const e = document.createElement(tag);
  e.className = className;
  e.append(...children);
  return e;
}

/** @param {HTMLElement} root */
export function createPushMeter(root) {
  const row = (name, kind) => {
    const fill = el("span", "push-fill"), value = el("span", "push-volts"), bar = el("span", "push-bar", fill);
    bar.dataset.kind = kind;
    bar.setAttribute("aria-hidden", "true");
    return { fill, value, shown: -Infinity, element: el("div", "push-line", el("span", "push-name", name), bar, value) };
  };
  const guitar = row("GUITAR", "guitar"), grid = row("V1 GRID", "grid");
  const gain = el("span", "push-gain"), state = el("strong", "push-state"), clipText = el("span", "push-clip");
  root.append(
    el("div", "push-head", el("span", "field-label", "Into V1"), gain),
    guitar.element, grid.element, el("p", "push-note", state, clipText),
  );

  let clip = null, pedal = false, playing = false, key = "", last = 0, textAt = 0;
  /** The guitar's and the grid's peaks, in volts. */
  const recent = createRecentReadings();

  function setBar(line, v, dt) {
    const db = clip ? toDb(v / clip) : -Infinity;
    line.shown = Math.max(db, line.shown - FALL_DB_S * dt);
    const share = Math.min(1, Math.max(0, (line.shown - FLOOR_DB) / (CEILING_DB - FLOOR_DB)));
    line.fill.style.clipPath = `inset(0 ${(100 * (1 - share)).toFixed(1)}% 0 0)`;
  }

  function write() {
    clipText.textContent = clip ? ` · V1 clips from ${volts(clip)}` : "";
    const { rows } = recent, heard = rows.length > 0 && !!clip;
    if (playing && !heard) return;   // the last readings stay until there are new ones
    const peak = (i) => rows.reduce((m, r) => Math.max(m, r[i]), 0), mean = (i) => rows.reduce((sum, r) => sum + r[i], 0) / rows.length;
    guitar.value.textContent = heard ? volts(peak(1)) : "";
    grid.value.textContent = heard ? volts(peak(2)) : "";
    gain.textContent = pedal && heard && mean(1) > QUIET ? `PUSH ${signed(toDb(mean(2) / mean(1)))}` : "";
    state.textContent = heard ? verdict(peak(2) / clip) : "Press PLAY";
    root.dataset.state = heard && peak(2) >= clip ? "clipping" : "";
  }

  function clear() {
    recent.clear();
    last = textAt = 0;
    for (const line of [guitar, grid]) { line.shown = -Infinity; setBar(line, 0, 0); }
    write();
  }
  clear();

  return {
    /**
     * @param {{ clip: number|null, pedal: boolean, key: string }} o  `clip`: V1's clipping voltage at its grid, null with V1 bypassed.
     *        `key`: what the level depends on; a new one starts the readings over
     */
    render(o) {
      root.hidden = o.clip === null;
      if (o.key !== key) {
        recent.restart();
        textAt = performance.now();
      }
      ({ clip, pedal, key } = o);
      write();
    },
    setPlaying(on) {
      if (on === playing) return;
      playing = on;
      state.textContent = "";
      clear();
    },
    /** @param {{ inputPeak?: number, drive?: Object<string, number> }} m  a meter message: V1's drive is its peak over its clipping voltage */
    meter({ inputPeak = 0, drive }) {
      if (!playing || !clip || drive?.V1 === undefined) return;
      const now = performance.now(), dt = last ? (now - last) / 1000 : 0, atGuitar = inputPeak * DI_VOLTS_PER_FS, atGrid = drive.V1 * clip;
      last = now;
      setBar(guitar, atGuitar, dt);
      setBar(grid, atGrid, dt);
      if (recent.add(atGuitar, atGrid) && now - textAt > TEXT_MS) { textAt = now; write(); }
    },
  };
}
