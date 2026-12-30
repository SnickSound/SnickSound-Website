/**
 * A lab's audio dock: PLAY, the IN and OUT meters, the low and high cuts after the cab (their block is made here, and shows with the user's own IR only),
 * Output Level with its automatic cut and its warning, the loading note, and the output spectrum on the plot.
 * Give `hooks` to the lab's audio, then `attach` it.
 */

import { createKnob } from "./knobs.js";
import { binLevelsDb } from "./spectrum.js";
import { createLoadingNote } from "./loading-note.js";
import { HIGH_CUT_STOCK, highCutHz } from "../models/high-cut.js";
import { USER_IR_ID } from "../models/cabs.js";
import { LOW_CUT_STOCK, lowCutHz } from "../models/low-cut.js";

const OUT_STOCK = 8;             // 0 dB
const METER_FLOOR_DB = -60;
const METER_FALL_DB_S = 20;
/** How long the message of a cut shows, and how long until the next cut is a new one. The warning itself stays. */
const CUT_TOAST_MS = 8000, NEW_CUT_MS = 4000;
/** The dial, 0..10, to −48..+12 dB in 6 dB steps per division; 0 mutes. */
const levelDb = (v) => (v <= 0 ? -Infinity : -48 + 6 * v);
const dialOf = (db) => (Number.isFinite(db) ? Math.max(0, Math.floor(((db + 48) / 6) * 100) / 100) : 0);
const toDb = (gain) => (gain > 0 ? 20 * Math.log10(gain) : -Infinity);

const lowCutText = (dial) => { const hz = lowCutHz(dial); return hz > 0 ? `${Math.round(hz)}Hz` : "OFF"; };
const LOW_CUT_TITLE = "Low cut: a 12 dB per octave high-pass after the cab, on everything you hear. It takes off boom and mud. "
  + "All the way down turns it off. Double-click for the default, 75 Hz.";
const highCutText = (dial) => { const hz = highCutHz(dial); return Number.isFinite(hz) ? `${(hz / 1000).toFixed(1)}kHz` : "OFF"; };
const HIGH_CUT_TITLE = "High cut: a 12 dB per octave low-pass after the cab, on everything you hear. It takes off fizz. "
  + "All the way up turns it off. Double-click for the default, 10 kHz.";

export const dbText = (db) => (Number.isFinite(db) ? `${db > 0 ? "+" : db < 0 ? "−" : ""}${Math.abs(db).toFixed(1)}dB` : "−∞");

/**
 * @param {Object} o
 * @param {Object<string, HTMLElement>} o.el  play, playLabel, badge, loading, inValue, inMeter, outBlock,
 *        outKnob (replaced by the knob), outValue, outMeter, outAuto (the warning, a button around a `[data-text]`)
 * @param {{ setSpectrum: Function }} o.plot
 * @param {(text: string, ms?: number) => void} o.toast
 * @param {(state: string) => void} [o.onState]  after the dock follows a state change
 * @param {(drive: Object<string, number>) => void} [o.onDrive]  each clipping stage's drive; {} once stopped
 */
export function createTransport({ el, plot, toast, onState, onDrive }) {
  let audio = null;
  const loadingNote = createLoadingNote(el.loading);
  let busy = false, loadingTimer = 0;
  const syncLoading = () => loadingNote(audio.state === "loading" || (audio.state === "playing" && busy));

  // --- Output Level ---
  let userDial = OUT_STOCK, userLevelDb = levelDb(OUT_STOCK), levelNowDb = userLevelDb, lastCut = -Infinity;
  const outKnob = createKnob({
    label: "OUTPUT LEVEL", value: OUT_STOCK, className: "knob-mini", format: (v) => dbText(levelDb(v)), getStock: () => OUT_STOCK,
    onInput: (v) => {
      userDial = v;
      userLevelDb = levelDb(v);
      showLevel(userLevelDb);
      sendLevel();
    },
  });
  el.outKnob.replaceWith(outKnob.element);
  // One click undoes the cut: back to 0 dB, or to where it was set by hand when that is lower.
  el.outAuto.addEventListener("click", (e) => {
    if (userLevelDb > 0) { userDial = OUT_STOCK; userLevelDb = levelDb(OUT_STOCK); }
    outKnob.setValue(userDial);
    showLevel(userLevelDb);
    sendLevel();
    if (e.detail === 0) outKnob.element.querySelector("[role=slider]").focus({ preventScroll: true });   // from the keyboard: the button is gone
  });
  const sendLevel = () => audio.setLevel(Number.isFinite(levelNowDb) ? 10 ** (levelNowDb / 20) : 0);
  /** The level now, with the warning while it is under the one set by hand. */
  function showLevel(db) {
    levelNowDb = db;
    el.outValue.textContent = dbText(db);
    el.outAuto.querySelector("[data-text]").textContent = `⚠ OUT LOWERED ${dbText(db - userLevelDb)}`;
    el.outAuto.hidden = db === userLevelDb;
  }
  /**
   * The worklet lowered the level: shown, not sent back, which could undo a deeper cut. It never comes back
   * up by itself, since the speakers may have been turned up meanwhile: the warning stays until it is clicked
   * or OUT is turned.
   */
  function showAutoReduction(gain) {
    const db = toDb(gain), now = performance.now();
    outKnob.setValue(dialOf(db));   // ends a drag on it
    showLevel(db);
    if (now - lastCut > NEW_CUT_MS) {
      toast("OUT lowered", CUT_TOAST_MS);
      for (const a of el.outAuto.getAnimations()) { a.cancel(); a.play(); }   // its pulse, again if it was already there
    }
    lastCut = now;
  }

  // --- Low and high cuts ---
  /** One cut: its knob, with its reading under its label. */
  function createCut({ name, text, title, stock, format, onInput }) {
    const [cut, side, label, value] = ["div", "span", "span", "span"].map((tag) => document.createElement(tag));
    const show = (dial) => { value.textContent = format(dial); };
    const knob = createKnob({
      label: name, value: stock, className: "knob-mini", format, getStock: () => stock,
      onInput: (dial) => { show(dial); onInput(dial); },
    });
    cut.className = "cut";
    cut.title = title;
    side.className = "cut-text";
    label.className = "hw-label";
    label.textContent = text;
    value.className = "hw-value";
    show(stock);
    side.append(label, value);
    cut.append(knob.element, side);
    return cut;
  }
  function createCutBlock() {
    const block = document.createElement("div");
    block.className = "hw-block dock-cut";
    block.hidden = true;
    block.append(
      createCut({
        name: "LOW CUT", text: "LO CUT", title: LOW_CUT_TITLE, stock: LOW_CUT_STOCK, format: lowCutText,
        onInput: (dial) => audio.setLowCut(lowCutHz(dial)),
      }),
      createCut({
        name: "HIGH CUT", text: "HI CUT", title: HIGH_CUT_TITLE, stock: HIGH_CUT_STOCK, format: highCutText,
        onInput: (dial) => audio.setHighCut(highCutHz(dial)),
      }),
    );
    return block;
  }
  const cutBlock = createCutBlock();

  // --- Meters ---
  const meters = { in: { peak: 0, shown: -Infinity, fill: el.inMeter }, out: { peak: 0, shown: -Infinity, fill: el.outMeter } };
  let limitUntil = 0, last = 0, textAt = 0, meterFrame = 0;
  const scheduleMeters = () => { meterFrame ||= requestAnimationFrame(drawMeters); };
  function drawMeters(now) {
    meterFrame = 0;
    const dt = last ? (now - last) / 1000 : 0;
    last = now;
    let moving = now < limitUntil;
    for (const m of Object.values(meters)) {
      m.shown = Math.max(toDb(m.peak), m.shown - METER_FALL_DB_S * dt);
      m.peak = 0;
      if (m.shown < METER_FLOOR_DB) m.shown = -Infinity; else moving = true;
      const share = Number.isFinite(m.shown) ? Math.min(1, 1 - m.shown / METER_FLOOR_DB) : 0;
      m.fill.style.height = `${Math.round(share * 100)}%`;
    }
    if (now - textAt > 120 || !moving) {
      textAt = now;
      el.inValue.textContent = dbText(meters.in.shown);
    }
    el.outBlock.dataset.limiting = String(now < limitUntil);
    if (moving) scheduleMeters(); else last = 0;
  }

  // --- Output spectrum: about 30 frames a second while playing ---
  let following = false, bins = null, levels = null;
  function followSpectrum() {
    if (following) return;
    following = true;
    const tick = () => {
      const an = audio.analyser;
      if (audio.state !== "playing" || !an) { following = false; plot.setSpectrum(null); return; }
      if (bins?.length !== an.frequencyBinCount) {
        bins = new Float32Array(an.frequencyBinCount);
        levels = new Float32Array(an.frequencyBinCount);
      }
      an.getFloatFrequencyData(bins);
      plot.setSpectrum({ levels: binLevelsDb(bins, levels), binHz: audio.sampleRate / an.fftSize });
      setTimeout(() => requestAnimationFrame(tick), 33);
    };
    tick();
  }

  const hooks = {
    onState: ({ state }) => {
      syncLoading();
      el.play.dataset.state = state;
      clearTimeout(loadingTimer);
      // A short load keeps "PLAY": it changes only after 200 ms.
      if (state === "loading") loadingTimer = setTimeout(() => { if (audio.state === "loading") el.playLabel.textContent = "…"; }, 200);
      else el.playLabel.textContent = state === "playing" ? "STOP" : "PLAY";
      el.badge.dataset.state = state;
      el.badge.textContent = { stopped: "AUDIO OFF", loading: "LOADING", playing: "PLAYING" }[state];
      if (state === "playing") followSpectrum();
      else { plot.setSpectrum(null); onDrive?.({}); }
      onState?.(state);
    },
    onMeter: (m) => {
      if (m.inputPeak !== undefined) meters.in.peak = Math.max(meters.in.peak, m.inputPeak);
      if (m.peak !== undefined) meters.out.peak = Math.max(meters.out.peak, m.peak);
      if (m.gain !== undefined && m.gain < 0.989) limitUntil = performance.now() + 400;   // over 0.1 dB
      if (m.drive) onDrive?.(m.drive);
      if (m.autoReduced) showAutoReduction(m.level);
      scheduleMeters();
    },
    onCab: (id) => { cutBlock.hidden = id !== USER_IR_ID; },
    onBusy: (now) => { busy = now; syncLoading(); },
  };

  return {
    hooks,
    attach(a) {
      audio = a;
      const dock = el.play.closest(".lab-dock");
      dock.querySelector(".dock-meters").before(cutBlock);
      new ResizeObserver(() => document.documentElement.style.setProperty("--dock-height", `${dock.offsetHeight}px`)).observe(dock);
      el.play.addEventListener("click", () => { if (audio.state === "stopped") audio.play(); else audio.stop(); });
    },
  };
}
