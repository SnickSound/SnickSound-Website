/** Level calibration for DI clips (scaled to nominal pickup RMS) and cab IRs
 * (0 dB average guitar-band gain, replacing ConvolverNode normalization).
 * Pure sample-array functions (no Web Audio API) so Node tests cover them. */

/** Gated RMS level every DI clip is scaled to (dBFS). The built-in Strat DI sits at −25.7. */
export const NOMINAL_DI_RMS_DB = -26;
/** Windows quieter than this are left out of the clip's RMS (silence, pauses). */
export const GATE_DB = -60;

export function downmix(channels) {
  const n = channels[0].length;
  const out = new Float32Array(n);
  const g = 1 / channels.length;
  for (const ch of channels) for (let i = 0; i < n; i++) out[i] += ch[i] * g;
  return out;
}

/**
 * RMS over 50 ms windows louder than `GATE_DB`, so silence before, after and
 * between notes doesn't make a clip look quieter than it plays.
 * @returns {number} linear RMS (0 if every window is below the gate)
 */
export function gatedRms(samples, fs) {
  const win = Math.max(1, Math.round(0.05 * fs));
  const gate = 10 ** (GATE_DB / 10);
  let sum = 0, count = 0;
  for (let start = 0; start < samples.length; start += win) {
    const end = Math.min(samples.length, start + win);
    let p = 0;
    for (let i = start; i < end; i++) p += samples[i] * samples[i];
    p /= end - start;
    if (p >= gate) { sum += p * (end - start); count += end - start; }
  }
  return count ? Math.sqrt(sum / count) : 0;
}

/** Gain that brings a clip to the nominal DI level (1 for silent clips). */
export function clipGain(samples, fs) {
  const rms = gatedRms(samples, fs);
  return rms > 0 ? 10 ** (NOMINAL_DI_RMS_DB / 20) / rms : 1;
}

/**
 * Power-average |H(f)|² of an impulse response over log-spaced frequencies
 * in [f0, f1] (direct DTFT, no FFT size constraints).
 * @returns {number} average power gain (linear)
 */
export function bandPower(ir, fs, f0 = 100, f1 = 4000, points = 48) {
  let total = 0;
  for (let k = 0; k < points; k++) {
    const f = f0 * (f1 / f0) ** (k / (points - 1));
    const w = (2 * Math.PI * f) / fs;
    // Rotating phasor; renormalized each step so it can't drift.
    const cw = Math.cos(w), sw = Math.sin(w);
    let re = 0, im = 0, c = 1, s = 0;
    for (let n = 0; n < ir.length; n++) {
      re += ir[n] * c;
      im -= ir[n] * s;
      const c2 = c * cw - s * sw;
      s = s * cw + c * sw;
      c = c2;
      if ((n & 1023) === 1023) { const r = Math.hypot(c, s); c /= r; s /= r; }
    }
    total += re * re + im * im;
  }
  return total / points;
}

export function irGain(ir, fs) {
  const p = bandPower(ir, fs);
  return p > 0 ? 1 / Math.sqrt(p) : 1;
}

export const MAX_USER_IR_S = 0.25;

/** Truncate a mono IR to MAX_USER_IR_S (10 ms fade-out), verify band energy, and compute 0 dB gain.
 * @returns {{ ir: Float32Array, gain: number, truncated: boolean }} */
export function prepareIr(samples, fs) {
  const maxLen = Math.max(1, Math.round(MAX_USER_IR_S * fs));
  const truncated = samples.length > maxLen;
  const len = Math.min(samples.length, maxLen);
  const ir = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const v = samples[i];
    ir[i] = Number.isFinite(v) ? v : 0;
  }
  if (truncated) {
    const fade = Math.min(len, Math.max(1, Math.round(0.01 * fs)));
    const start = len - fade;
    for (let i = 0; i < fade; i++) {
      ir[start + i] *= 0.5 + 0.5 * Math.cos((Math.PI * i) / fade);
    }
  }
  const p = bandPower(ir, fs);
  if (!(p > 0) || !Number.isFinite(p)) throw new Error("IR is silent");
  return { ir, gain: 1 / Math.sqrt(p), truncated };
}
