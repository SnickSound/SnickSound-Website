/**
 * Pure test-signal builders and level math at −26 dBFS RMS (`NOMINAL_DI_RMS_DB`,
 * matching DI clips; no Web Audio API). Covers noise (FFT, 20 Hz–20 kHz),
 * tunable sine/harmonic/twoTone oscillators, and a 50 ms-seamed log sweep.
 */

import { NOMINAL_DI_RMS_DB } from "./calibration.js";
import { mulberry32, ifft } from "../dsp/fft.js";

export const SIGNAL_BAND_HZ = Object.freeze([20, 20000]);

const dbToGain = (db) => 10 ** (db / 20);

export function noiseLength(fs) {
  return 2 ** Math.ceil(Math.log2(5 * fs));
}

/**
 * Slope of a noise colour in dB per octave (white 0, pink −3), per unit
 * bandwidth: what the output spectrum shows for each with a flat circuit.
 */
export function noiseSlopeDbPerOctave(color) {
  return color === "pink" ? -10 * Math.log10(2) : 0;
}

/**
 * One loop of noise at an exact RMS.
 * @param {"white"|"pink"} color
 * @param {number} fs
 * @param {{levelDb?: number, seed?: number, length?: number}} [opts]
 * @returns {Float32Array}
 */
export function noiseSamples(color, fs, { levelDb = NOMINAL_DI_RMS_DB, seed = 1, length = noiseLength(fs) } = {}) {
  const n = length, re = new Float64Array(n), im = new Float64Array(n);
  const rand = mulberry32(seed);
  const [lo, hi] = SIGNAL_BAND_HZ;
  for (let k = 1; k < n / 2; k++) {
    const f = (k * fs) / n;
    if (f < lo || f > hi) continue;
    const mag = color === "pink" ? 1 / Math.sqrt(f) : 1;
    const ph = 2 * Math.PI * rand();
    re[k] = mag * Math.cos(ph); im[k] = mag * Math.sin(ph);
    re[n - k] = re[k]; im[n - k] = -im[k];
  }
  ifft(re, im);
  let p = 0;
  for (let i = 0; i < n; i++) p += re[i] * re[i];
  const g = dbToGain(levelDb) / Math.sqrt(p / n);
  return Float32Array.from(re, (v) => v * g);
}

export const SWEEP = Object.freeze({ f0: 20, f1: 20000, octavesPerSecond: 1, seamMs: 50 });

export function sweepLength(fs, s = SWEEP) {
  return Math.round((Math.log2(s.f1 / s.f0) / s.octavesPerSecond) * fs);
}

export function sweepFrequencyAt(t, s = SWEEP) {
  return s.f0 * 2 ** (s.octavesPerSecond * t);
}

/**
 * One pass of the sweep, as a sine of the nominal RMS, faded in and out
 * over half the seam each (raised cosine) so the loop's jump from 20 kHz
 * back to 20 Hz is click-free.
 * @returns {Float32Array}
 */
export function sweepSamples(fs, { levelDb = NOMINAL_DI_RMS_DB } = {}, s = SWEEP) {
  const n = sweepLength(fs, s), r = s.octavesPerSecond * Math.LN2;
  const a = Math.SQRT2 * dbToGain(levelDb);
  const fade = Math.round((s.seamMs / 2) * 1e-3 * fs);
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    // Phase of f0·e^(r·t), integrated: 2π·f0·(e^(r·t) − 1) / r.
    let v = a * Math.sin((2 * Math.PI * s.f0 * Math.expm1(r * t)) / r);
    const edge = Math.min(i, n - 1 - i);
    if (edge < fade) v *= 0.5 - 0.5 * Math.cos((Math.PI * edge) / fade);
    x[i] = v;
  }
  return x;
}

export const TONE_DEFAULT_HZ = Object.freeze({ sine: 1000, harmonic: 110, twoTone: 440 * 2 ** (-29 / 12) });

/**
 * Which tunable signal a `gen` is ("sine" | "harmonic" | "twoTone"), or null
 * for one that isn't tuned (noise, sweep). Each keeps its own frequency.
 */
export function toneKey(gen) {
  if (gen?.kind === "tone") return gen.wave;
  return gen?.kind === "twoTone" ? "twoTone" : null;
}

/** Partials of the harmonic tone: 64 carry all but ≈ 1 % of a sawtooth's power. */
export const HARMONIC_PARTIALS = 64;

/**
 * The harmonic tone's sine amplitudes, as a PeriodicWave's `imag` (index =
 * partial number, 0 unused). Play it with `disableNormalization: true`, so
 * these amplitudes are what plays and `toneGain` is exact.
 */
export function harmonicPartials(count = HARMONIC_PARTIALS) {
  const imag = new Float32Array(count + 1);
  for (let k = 1; k <= count; k++) imag[k] = 1 / k;
  return imag;
}

/**
 * RMS of a tone at amplitude 1 (sine) or as `harmonicPartials` (harmonic),
 * counting only the partials below Nyquist: the browser leaves out the rest
 * (spec: a PeriodicWave is band-limited to avoid aliasing).
 */
export function toneRms(wave, hz, fs) {
  if (wave === "sine") return Math.SQRT1_2;
  let p = 0;
  for (let k = 1; k <= HARMONIC_PARTIALS && k * hz < fs / 2; k++) p += 1 / (k * k);
  return Math.sqrt(p / 2);
}

export function toneGain(wave, hz, fs, levelDb = NOMINAL_DI_RMS_DB) {
  return dbToGain(levelDb) / toneRms(wave, hz, fs);
}

/**
 * The two-tone: a note and the equal-tempered fifth above it (7 semitones),
 * each 3 dB below the nominal level, so the pair's RMS is nominal.
 */
export const TWO_TONE = Object.freeze({
  intervalSemitones: 7,
  levelDb: NOMINAL_DI_RMS_DB - 10 * Math.log10(2),
});

/** The two-tone's frequencies for its lower note, e.g. E2 → [82.41, 123.47] (B2). */
export function twoToneHz(low) {
  return [low, low * 2 ** (TWO_TONE.intervalSemitones / 12)];
}

export function twoToneAmplitude() {
  return Math.SQRT2 * dbToGain(TWO_TONE.levelDb);
}

const NOTE_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

export function snapToSemitone(hz) {
  return 440 * 2 ** (Math.round(12 * Math.log2(hz / 440)) / 12);
}

/** Note name of the nearest semitone, e.g. 110 → "A2". */
export function noteName(hz) {
  const m = Math.round(12 * Math.log2(hz / 440)) + 69;
  return `${NOTE_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
}

export function clampHz(hz) {
  return Math.min(SIGNAL_BAND_HZ[1], Math.max(SIGNAL_BAND_HZ[0], hz));
}

/** Note range E1–E6 for harmonic/twoTone: above 7 kHz browsers drop Nyquist
 * partials, breaking `toneGain` accuracy (e.g. Chrome reads 0.37 dB low). */
export const NOTE_RANGE_HZ = Object.freeze([440 * 2 ** (-41 / 12), 440 * 2 ** (19 / 12)]);

export function playsNotes(key) {
  return key === "harmonic" || key === "twoTone";
}

export function clampToneHz(key, hz) {
  if (!playsNotes(key)) return clampHz(hz);
  return Math.min(NOTE_RANGE_HZ[1], Math.max(NOTE_RANGE_HZ[0], hz));
}

export function tuneTarget(key, hz) {
  return clampToneHz(key, playsNotes(key) ? snapToSemitone(hz) : hz);
}
