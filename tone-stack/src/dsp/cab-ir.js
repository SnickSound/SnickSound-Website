/**
 * Procedural mono speaker cabinet IR generator (44.1–96 kHz, zero dependencies).
 * Pipeline: continuous-time magnitude (enclosure HPF or ported box, open-back dipole/axial modes,
 * cone ripple, HF roll-off, Nyquist taper) → real-cepstrum min-phase → early
 * reflections + diffuse velvet-noise tail → raised-cosine window.
 */

import { mulberry32, fft, ifft } from "./fft.js";

const SPEED_OF_SOUND = 343;

function hp2MagSq(f, hz, q) {
  if (f <= 0) return 0;
  const u = f / hz;
  const u2 = u * u;
  const d = 1 - u2;
  return (u2 * u2) / (d * d + (u / q) * (u / q));
}

/*
 * Ported box as a mic in front of it hears it (vented-box model, voltage
 * drive, s = jω): the cone's output s²Ts²·(s²Tb² + s·Tb/QL + 1) / D(s), held
 * back at the port's tuning, plus the port's output (total − cone) reaching
 * the mic `leakDb` down and `leakMs` late, round the cab. `count` drivers
 * share the box (`boxL / count` each).
 */
function portedMagSq(f, { fsHz, qts, vasL, boxL, count = 1, fbHz, ql, leakDb, leakMs }) {
  if (f <= 0) return 0;
  const ts = 1 / (2 * Math.PI * fsHz), tb = 1 / (2 * Math.PI * fbHz);
  const w = 2 * Math.PI * f, w2 = w * w;
  const dRe = w2 * w2 * tb * tb * ts * ts - w2 * ((vasL / (boxL / count) + 1) * tb * tb + (tb * ts) / (qts * ql) + ts * ts) + 1;
  const dIm = w * (tb / ql + ts / qts) - w2 * w * ((tb * tb * ts) / qts + (tb * ts * ts) / ql);
  const coneRe = -w2 * ts * ts * (1 - w2 * tb * tb), coneIm = (-w2 * ts * ts * w * tb) / ql;
  const portRe = w2 * w2 * tb * tb * ts * ts - coneRe, portIm = -coneIm;
  const g = 10 ** (leakDb / 20), c = Math.cos(w * leakMs * 1e-3), s = -Math.sin(w * leakMs * 1e-3);
  const re = coneRe + g * (portRe * c - portIm * s), im = coneIm + g * (portRe * s + portIm * c);
  return (re * re + im * im) / (dRe * dRe + dIm * dIm);
}

function hp1MagSq(f, hz) {
  if (f <= 0) return 0;
  const u2 = (f / hz) ** 2;
  return u2 / (1 + u2);
}

function lp2MagSq(f, hz, q) {
  const u = f / hz;
  const d = 1 - u * u;
  return 1 / (d * d + (u / q) * (u / q));
}

function peakMagSq(f, hz, db, q) {
  if (db === 0 || f <= 0) return 1;
  const a = 10 ** (db / 40);
  const u = f / hz;
  const d = 1 - u * u;
  const num = d * d + ((a * u) / q) ** 2;
  const den = d * d + (u / (a * q)) ** 2;
  return num / den;
}

function shelfMagSq(f, type, hz, db) {
  if (db === 0) return 1;
  const a = 10 ** (db / 40);
  const u = f / hz;
  const u2 = u * u;
  if (type === "lowShelf") {
    return (u2 + a * a) / (u2 + 1 / (a * a));
  }
  return (a * a * u2 + 1) / (u2 / (a * a) + 1);
}

function buildEnclosureBands(enc) {
  if (!enc) return [];
  const bands = [];
  const [wMm, hMm, dMm] = enc.dimsMm;
  const w = wMm * 1e-3, h = hMm * 1e-3, d = dMm * 1e-3;

  if (enc.type === "open") {
    // Front-to-rear acoustic path length around nearest baffle edge + cab depth.
    const path = 0.5 * Math.min(w, h) + d;
    const fDip = enc.dipoleHz ?? SPEED_OF_SOUND / (2 * path);
    const depth = enc.dipoleDepthDb ?? -2.5;
    if (depth !== 0) bands.push({ hz: fDip, db: depth, q: enc.dipoleQ ?? 1.5 });
  }

  const boxDb = enc.boxDb ?? 0;
  if (boxDb !== 0) {
    const rawModes = [
      { hz: SPEED_OF_SOUND / (2 * w), db: boxDb * 0.85, q: 3.0 },
      { hz: SPEED_OF_SOUND / (2 * h), db: -boxDb * 0.75, q: 3.2 },
      { hz: SPEED_OF_SOUND / (2 * d), db: boxDb * 0.9, q: 2.8 },
      { hz: SPEED_OF_SOUND / w, db: -boxDb * 0.6, q: 3.6 },
      { hz: (3 * SPEED_OF_SOUND) / (4 * d), db: boxDb * 0.5, q: 3.4 },
    ];
    for (const m of rawModes) {
      if (m.hz >= 200 && m.hz <= 1800) bands.push(m);
    }
  }
  return bands;
}

function buildRippleBands(ripple) {
  if (!ripple || !ripple.count || ripple.maxDb === 0) return [];
  const rand = mulberry32(ripple.seed ?? 1);
  const bands = [];
  const { count, minHz, maxHz, maxDb } = ripple;
  const ratio = maxHz / minHz;
  for (let i = 0; i < count; i++) {
    const frac = (i + 0.25 + 0.5 * rand()) / count;
    const hz = minHz * ratio ** frac;
    const sign = i % 2 === 0 ? 1 : -1;
    const db = sign * maxDb * (0.45 + 0.55 * rand());
    const q = 4.0 + 5.0 * rand();
    bands.push({ hz, db, q });
  }
  return bands;
}

function onePoleLp(x, n, lpHz, fs) {
  const out = new Float64Array(n);
  if (!lpHz || lpHz >= fs * 0.49) {
    out.set(x.subarray(0, n));
    return out;
  }
  const a = Math.exp((-2 * Math.PI * lpHz) / fs);
  const b = 1 - a;
  let y = 0;
  for (let i = 0; i < n; i++) {
    y = b * x[i] + a * y;
    out[i] = y;
  }
  return out;
}

/*
 * Diffuse cabinet/room tail: continuous-time velvet noise (1 tap/cell across
 * [onsetMs, endMs]), applied in the frequency domain for rate independence.
 * Decays faster in treble (`hfDecayMs` above `hfDecayHz`) than bass (`decayMs`);
 * `db` sets tail energy relative to direct sound.
 */
/** Age step of the tail's decay table (s); see `applyDiffuseTail`. */
const TAIL_SLICE_S = 0.15e-3;

const TAIL_DEFAULTS = { density: 10, hfDecayRatio: 0.35, hfDecayHz: 1200, hpHz: 240, lpHz: 3800 };

/** Tap times (s) and signed levels of a `diffuseTail`, normalized to its `db`. */
function diffuseTailTaps(dt) {
  const rand = mulberry32(dt.seed ?? 1);
  const density = dt.density ?? TAIL_DEFAULTS.density;
  const cellMs = 1 / density;
  const count = Math.max(1, Math.round((dt.endMs - dt.onsetMs) * density));
  const sec = new Float64Array(count);
  const amp = new Float64Array(count);
  let sumSq = 0;
  for (let i = 0; i < count; i++) {
    const ms = dt.onsetMs + (i + rand()) * cellMs;
    const sign = rand() < 0.5 ? 1 : -1;
    sec[i] = ms * 1e-3;
    amp[i] = sign * (0.7 + 0.6 * rand());
    const env = amp[i] * Math.exp(-(ms - dt.onsetMs) / dt.decayMs);
    sumSq += env * env;
  }
  const scale = 10 ** (dt.db / 20) / Math.sqrt(sumSq);
  for (let i = 0; i < count; i++) amp[i] *= scale;
  return { sec, amp, onset: dt.onsetMs * 1e-3 };
}

function tailShape(dt, f) {
  const loRate = 1e3 / dt.decayMs;
  const hiRate = 1e3 / (dt.hfDecayMs ?? dt.decayMs * TAIL_DEFAULTS.hfDecayRatio);
  const u2 = (f / (dt.hfDecayHz ?? TAIL_DEFAULTS.hfDecayHz)) ** 2;
  const hpHz = dt.hpHz ?? TAIL_DEFAULTS.hpHz;
  const lpHz = dt.lpHz ?? TAIL_DEFAULTS.lpHz;
  // Second-order (Butterworth) below `hpHz`: in a close-miked cab the bass is
  // the box's own resonance, not a diffuse field. A first-order edge left
  // ±1 dB of random ripple at 150–250 Hz, on top of the box resonance.
  const v2 = (f / hpHz) ** 2;
  const hp = v2 / Math.sqrt(1 + v2 * v2);
  const lp = 1 / Math.hypot(1, f / lpHz);
  return { rate: loRate + (hiRate - loRate) * (u2 / (1 + u2)), filt: hp * lp };
}

/** Frequency-domain tail transfer function K(f) = 1 + Σ aₘ(f)·e^(−jωtₘ) (for tests). */
export function diffuseTailResponse(dt, freqs) {
  const { sec, amp, onset } = diffuseTailTaps(dt);
  const re = new Float64Array(freqs.length).fill(1);
  const im = new Float64Array(freqs.length);
  freqs.forEach((f, k) => {
    const { rate, filt } = tailShape(dt, f);
    const w = 2 * Math.PI * f;
    for (let m = 0; m < sec.length; m++) {
      const a = amp[m] * filt * Math.exp(-(sec[m] - onset) * rate);
      re[k] += a * Math.cos(w * sec[m]);
      im[k] -= a * Math.sin(w * sec[m]);
    }
  });
  return { re, im };
}

function applyDiffuseTail(ir, outLen, fs, dt) {
  let M = 4096;
  while (M < outLen * 2) M <<= 1;
  const half = M >> 1;
  const { sec, amp, onset } = diffuseTailTaps(dt);

  const rate = new Float64Array(half + 1);
  const filt = new Float64Array(half + 1);
  for (let k = 0; k <= half; k++) {
    const s = tailShape(dt, (k * fs) / M);
    rate[k] = s.rate;
    filt[k] = s.filt;
  }

  // Sum taps per bin via phase-rotation recurrence (renormalized every 256 bins)
  // and slice-quantized decay table with 2nd-order interpolation (error < 2e-5).
  const slices = Math.floor((sec[sec.length - 1] - onset) / TAIL_SLICE_S) + 1;
  const decay = new Float64Array(slices * (half + 1));
  for (let s = 0; s < slices; s++) {
    for (let k = 0; k <= half; k++) decay[s * (half + 1) + k] = Math.exp(-s * TAIL_SLICE_S * rate[k]);
  }
  const kr = new Float64Array(half + 1).fill(1);
  const ki = new Float64Array(half + 1);
  const dw = (2 * Math.PI * fs) / M;
  for (let m = 0; m < sec.length; m++) {
    const t = sec[m], age = t - onset, a = amp[m];
    const s = Math.floor(age / TAIL_SLICE_S), d = age - s * TAIL_SLICE_S, row = s * (half + 1);
    const cr = Math.cos(dw * t), ci = -Math.sin(dw * t);
    let zr = 1, zi = 0;
    for (let k = 0; k <= half; k++) {
      const x = d * rate[k];
      const g = a * filt[k] * decay[row + k] * (1 - x + 0.5 * x * x);
      kr[k] += g * zr;
      ki[k] += g * zi;
      const nr = zr * cr - zi * ci;
      zi = zr * ci + zi * cr;
      zr = nr;
      if ((k & 255) === 255) { const n = 1 / Math.hypot(zr, zi); zr *= n; zi *= n; }
    }
  }

  const hRe = new Float64Array(M);
  const hIm = new Float64Array(M);
  hRe.set(ir.subarray(0, outLen));
  fft(hRe, hIm);
  for (let k = 0; k <= half; k++) {
    const r = hRe[k] * kr[k] - hIm[k] * ki[k];
    const im = hRe[k] * ki[k] + hIm[k] * kr[k];
    hRe[k] = r;
    hIm[k] = im;
    if (k > 0 && k < half) {
      hRe[M - k] = r;
      hIm[M - k] = -im;
    }
  }
  ifft(hRe, hIm);
  ir.set(hRe.subarray(0, outLen));
}

/**
 * Synthesize a deterministic mono cabinet impulse response at sample rate `fs`.
 * @param {object} spec  Cab specification (see `models/cabs.js`)
 * @param {number} fs    Sample rate in Hz
 * @returns {Float32Array}
 */
export function synthesizeCabIr(spec, fs) {
  // FFT length >= 80 ms to avoid cepstral circular wrap-around.
  let N = 2048;
  while (N / fs < 0.08) N <<= 1;
  const half = N >> 1;

  const allBands = [
    ...(spec.bands ?? []),
    ...buildEnclosureBands(spec.enclosure),
    ...buildRippleBands(spec.coneRipple),
  ];

  // Stage 1: |H(f)| magnitude and log(|H|).
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const nyqStart = 0.45 * fs;
  const nyqEnd = 0.5 * fs;
  const nyqSpan = nyqEnd - nyqStart;
  const MIN_MAG = 1e-6;

  for (let k = 0; k <= half; k++) {
    const f = (k * fs) / N;
    let magSq = spec.ported ? portedMagSq(f, spec.ported) : hp2MagSq(f, spec.hpHz, spec.hpQ);
    if (spec.subHpHz) magSq *= hp1MagSq(f, spec.subHpHz);
    if (spec.lp1Hz) magSq *= lp2MagSq(f, spec.lp1Hz, spec.lp1Q ?? 0.707);
    if (spec.lp2Hz) magSq *= lp2MagSq(f, spec.lp2Hz, spec.lp2Q ?? 0.707);

    for (let b = 0; b < allBands.length; b++) {
      const band = allBands[b];
      if (band.type === "lowShelf" || band.type === "highShelf") {
        magSq *= shelfMagSq(f, band.type, band.hz, band.db);
      } else {
        magSq *= peakMagSq(f, band.hz, band.db, band.q);
      }
    }

    let mag = Math.sqrt(Math.max(0, magSq));
    if (f > nyqStart) {
      const t = Math.min(1, (f - nyqStart) / nyqSpan);
      const taperDb = -90 * (0.5 - 0.5 * Math.cos(Math.PI * t));
      mag *= 10 ** (taperDb / 20);
    }
    const logMag = Math.log(Math.max(MIN_MAG, mag));
    re[k] = logMag;
    if (k > 0 && k < half) re[N - k] = logMag;
  }

  // Stage 2: Cepstral minimum-phase reconstruction.
  ifft(re, im);
  for (let n = 1; n < half; n++) re[n] *= 2;
  for (let n = half + 1; n < N; n++) re[n] = 0;
  im.fill(0);

  fft(re, im);
  for (let k = 0; k < N; k++) {
    const e = Math.exp(re[k]);
    const phase = im[k];
    re[k] = e * Math.cos(phase);
    im[k] = e * Math.sin(phase);
  }
  ifft(re, im);

  // Stage 3: Early reflections.
  const outLen = Math.max(1, Math.round((spec.lengthMs ?? 32) * 1e-3 * fs));
  const workLen = Math.min(N, outLen + 16);
  const ir = new Float64Array(outLen);
  ir.set(re.subarray(0, Math.min(N, outLen)));

  for (const tap of spec.reflections ?? []) {
    const delaySamples = tap.ms * 1e-3 * fs;
    const baseIdx = Math.floor(delaySamples);
    if (baseIdx >= outLen) continue;
    const frac = delaySamples - baseIdx;
    const gain = (tap.invert ? -1 : 1) * 10 ** (tap.db / 20);
    const filtered = onePoleLp(re, workLen, tap.lpHz, fs);
    for (let i = baseIdx; i < outLen; i++) {
      const s = i - baseIdx;
      const v0 = s < workLen ? filtered[s] : 0;
      const v1 = s > 0 && s - 1 < workLen ? filtered[s - 1] : 0;
      ir[i] += gain * ((1 - frac) * v0 + frac * v1);
    }
  }

  // Stage 3b: Diffuse tail.
  if (spec.diffuseTail) applyDiffuseTail(ir, outLen, fs, spec.diffuseTail);

  // Stage 4: Fade-out window and DC trim.
  const fadeSamples = Math.min(outLen, Math.round((spec.fadeMs ?? 6) * 1e-3 * fs));
  const fadeStart = outLen - fadeSamples;
  let sum = 0, envSum = 0;
  for (let i = 0; i < outLen; i++) {
    const w = i >= fadeStart && fadeSamples > 0
      ? 0.5 + 0.5 * Math.cos((Math.PI * (i - fadeStart)) / fadeSamples)
      : 1;
    ir[i] *= w;
    sum += ir[i];
    envSum += w;
  }
  if (envSum > 0) {
    const dcPerEnv = sum / envSum;
    for (let i = 0; i < outLen; i++) {
      const w = i >= fadeStart && fadeSamples > 0
        ? 0.5 + 0.5 * Math.cos((Math.PI * (i - fadeStart)) / fadeSamples)
        : 1;
      ir[i] -= dcPerEnv * w;
    }
  }

  return Float32Array.from(ir);
}
