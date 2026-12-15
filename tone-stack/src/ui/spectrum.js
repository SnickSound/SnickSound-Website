/**
 * Output spectrum read by an AnalyserNode after the cab (before Output Level).
 * Pure math for Node testability; drawn behind the Bode curve in true dBFS.
 *
 * Sums power across the Blackman window's ±3-bin main lobe scaled by its mean
 * square so steady tones read true dBFS between bins and noise reads its
 * ~41 Hz lobe power. Caps each bin at `ownPower * BIN_CAP` (2 × 7 bins) so
 * tones stay narrow (±15 Hz base) without pulling noise down (>0.05 dB).
 */

/** Mean square of the Blackman window (a0=0.42, a1=0.5, a2=0.08). */
export const BLACKMAN_MEAN_SQ = 0.42 ** 2 + 0.5 ** 2 / 2 + 0.08 ** 2 / 2;
export const LOBE_BINS = 3;
/** Per-bin cap (2 × 7 lobe bins) to keep tones narrow without depressing noise. */
const BIN_CAP = 2 * (2 * LOBE_BINS + 1);

/** FFT size for sample rate `fs` (171–186 ms window: ~5.4–5.9 Hz/bin). */
export function analyserSize(fs) {
  return fs > 50000 ? 16384 : 8192;
}

/**
 * Analyser bins (getFloatFrequencyData: 20·log10 |X|/N) → dBFS per bin,
 * a full-scale sine reading 0 dBFS (into `out`, which it returns).
 * @param {Float32Array} binDb
 * @param {Float32Array|Float64Array} out  same length
 */
export function binLevelsDb(binDb, out) {
  const n = binDb.length, p = new Float64Array(n);
  for (let k = 0; k < n; k++) p[k] = binDb[k] > -1000 ? 10 ** (binDb[k] / 10) : 0;
  // Power of a sine of amplitude A over its lobe: A²·mean(w²)/4; full scale: mean(w²)/4.
  const scale = 4 / BLACKMAN_MEAN_SQ;
  let s = 0;
  for (let k = 0; k <= LOBE_BINS && k < n; k++) s += p[k];
  for (let k = 0; k < n; k++) {
    const c = Math.min(s, p[k] * BIN_CAP);
    out[k] = c > 0 ? 10 * Math.log10(c * scale) : -Infinity;
    const add = k + LOBE_BINS + 1, drop = k - LOBE_BINS;
    if (add < n) s += p[add];
    if (drop >= 0) s -= p[drop];
    if (s < 0) s = 0;
  }
  return out;
}
