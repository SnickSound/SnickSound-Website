/**
 * A lab's audio dock: PLAY, the IN and OUT meters, Output Level with its
 * automatic cut, the loading note, and the output spectrum on the plot.
 * Give `hooks` to the lab's audio, then `attach` it.
 */

import { createKnob } from "./knobs.js";
import { binLevelsDb } from "./spectrum.js";
import { createLoadingNote } from "./loading-note.js";

const OUT_STOCK = 8;             // 0 dB
const METER_FLOOR_DB = -60;
const METER_FALL_DB_S = 20;
/** From an amp taking over from Bypass until nothing of the bypassed sound is left: the engine's crossfade and the cab's tail. */
const HANDOVER_MS = 400;
/** The dial, 0..10, to −48..+12 dB in 6 dB steps per division; 0 mutes. */
const levelDb = (v) => (v <= 0 ? -Infinity : -48 + 6 * v);
const dialOf = (db) => (Number.isFinite(db) ? Math.max(0, Math.floor(((db + 48) / 6) * 100) / 100) : 0);
const toDb = (gain) => (gain > 0 ? 20 * Math.log10(gain) : -Infinity);

export const dbText = (db) => (Number.isFinite(db) ? `${db > 0 ? "+" : db < 0 ? "−" : ""}${Math.abs(db).toFixed(1)}dB` : "−∞");

/**
 * @param {Object} o
 * @param {Object<string, HTMLElement>} o.el  play, playLabel, badge, loading, inValue, inMeter, outBlock,
 *        outKnob (replaced by the knob), outValue, outMeter, outAuto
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
  let userDial = OUT_STOCK, userLevelDb = levelDb(OUT_STOCK), levelNowDb = userLevelDb, lastAutoToast = -Infinity;
  const outKnob = createKnob({
    label: "OUTPUT LEVEL", value: OUT_STOCK, className: "knob-mini", format: (v) => dbText(levelDb(v)), getStock: () => OUT_STOCK,
    onInput: (v) => {
      userDial = v;
      userLevelDb = levelDb(v);
      beforeCutDb = null;
      showLevel(userLevelDb);
      sendLevel();
    },
  });
  el.outKnob.replaceWith(outKnob.element);
  el.outAuto.addEventListener("click", () => {
    toast("Output Level was lowered automatically when a peak hit the limiter. Turn OUT up to raise it again.", 5000);
  });
  const sendLevel = () => audio.setLevel(Number.isFinite(levelNowDb) ? 10 ** (levelNowDb / 20) : 0);
  /** The level now, with the warning while it is under the one set by hand. */
  function showLevel(db) {
    levelNowDb = db;
    el.outValue.textContent = dbText(db);
    el.outAuto.textContent = `⚠ AUTO ${dbText(db - userLevelDb)}`;
    el.outAuto.hidden = db === userLevelDb;
  }
  /** Not from the knob itself: setting it ends a drag on it. */
  function moveKnob(db) {
    outKnob.setValue(db === userLevelDb ? userDial : dialOf(db));
    showLevel(db);
  }
  /** The worklet lowered the level: shown, not sent back, which could undo a deeper cut. */
  function showAutoReduction(gain) {
    const db = toDb(gain), now = performance.now();
    if (bypassHeard) beforeCutDb ??= levelNowDb;
    moveKnob(db);
    if (now - lastAutoToast <= 4000) return;
    lastAutoToast = now;
    toast(`Output Level lowered automatically to ${dbText(db)}: a peak hit the limiter`);
  }

  // --- Bypass: far louder than an amp with Gain up, so what it cut from the level comes back with the amp ---
  let bypassed = false, bypassHeard = false, beforeCutDb = null, handover = 0;
  function followHandover() {
    clearTimeout(handover);
    if (bypassed || !bypassHeard || busy || audio.state !== "playing") return;
    handover = setTimeout(() => {
      bypassHeard = false;
      if (beforeCutDb === null) return;
      moveKnob(beforeCutDb);
      beforeCutDb = null;
      sendLevel();
    }, HANDOVER_MS);
  }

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
      followHandover();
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
    onBusy: (now) => { busy = now; syncLoading(); followHandover(); },
  };

  return {
    hooks,
    /** Whether the side playing has its amp bypassed. Call it after the audio has the change. */
    setBypassed(on) {
      if (on === bypassed) return;
      bypassed = on;
      if (on) bypassHeard = true;
      followHandover();
    },
    attach(a) {
      audio = a;
      el.play.addEventListener("click", () => { if (audio.state === "stopped") audio.play(); else audio.stop(); });
    },
  };
}
