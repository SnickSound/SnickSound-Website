/**
 * Frequency response evaluation ({ re, im } Float64Arrays) via three cross-checked paths:
 *  - analogDirect:      full MNA complex solve (G + jωC)·x = b
 *  - analogStateSpace:  Cy·(jωI − A)⁻¹·B + Dy
 *  - digitalStateSpace: Cy·(zI − Ad)⁻¹·Bd·(1 + z) + Dy, z = e^{jωT}
 * Satisfies bilinear warping: H_d(e^{jωT}) = H_a(j·2fs·tan(ωT / 2)).
 */

import { complexSolveInPlace } from "./linalg.js";

export function logFrequencies(f0, f1, n) {
  const out = new Float64Array(n);
  const l0 = Math.log(f0), step = (Math.log(f1) - l0) / (n - 1);
  for (let i = 0; i < n; i++) out[i] = Math.exp(l0 + step * i);
  out[n - 1] = f1;
  return out;
}

export function analogDirect(circuit, freqs) {
  const n = circuit.nodeCount;
  const g = new Float64Array(n * n);
  circuit.stampConductance(g, n);
  const ar = new Float64Array(n * n), ai = new Float64Array(n * n);
  const br = new Float64Array(n), bi = new Float64Array(n);
  const re = new Float64Array(freqs.length), im = new Float64Array(freqs.length);
  const inRow = circuit.input - 1, outRow = circuit.output - 1;
  for (let f = 0; f < freqs.length; f++) {
    ar.set(g);
    ai.fill(0);
    circuit.stampSusceptance(ai, n, 2 * Math.PI * freqs[f]);
    br.fill(0); bi.fill(0);
    br[inRow] = 1 / circuit.sourceResistance;
    if (!complexSolveInPlace(ar, ai, n, br, bi)) { re[f] = NaN; im[f] = NaN; continue; }
    re[f] = br[outRow];
    im[f] = bi[outRow];
  }
  return { re, im };
}

/**
 * Evaluate Cy·(pI − M)⁻¹·vec·scale + Dy for complex p, per frequency.
 * Shared by the continuous and discrete state-space evaluators.
 */
function evalStateSpace(model, M, vec, freqs, pointAt) {
  const k = model.order;
  const ar = new Float64Array(k * k), ai = new Float64Array(k * k);
  const br = new Float64Array(k), bi = new Float64Array(k);
  const re = new Float64Array(freqs.length), im = new Float64Array(freqs.length);
  const p = { re: 0, im: 0, sre: 1, sim: 0 };
  for (let f = 0; f < freqs.length; f++) {
    pointAt(freqs[f], p);
    for (let i = 0; i < k * k; i++) { ar[i] = -M[i]; ai[i] = 0; }
    for (let i = 0; i < k; i++) { ar[i * k + i] += p.re; ai[i * k + i] += p.im; }
    for (let i = 0; i < k; i++) { br[i] = vec[i] * p.sre; bi[i] = vec[i] * p.sim; }
    if (!complexSolveInPlace(ar, ai, k, br, bi)) { re[f] = NaN; im[f] = NaN; continue; }
    let yr = model.Dy, yi = 0;
    for (let i = 0; i < k; i++) { yr += model.Cy[i] * br[i]; yi += model.Cy[i] * bi[i]; }
    re[f] = yr;
    im[f] = yi;
  }
  return { re, im };
}

export function analogStateSpace(model, freqs) {
  return evalStateSpace(model, model.A, model.B, freqs, (f, p) => {
    p.re = 0; p.im = 2 * Math.PI * f; p.sre = 1; p.sim = 0;
  });
}

export function digitalStateSpace(model, freqs) {
  const fs = model.fs;
  if (!(fs > 0)) throw new Error("Model has not been discretized");
  return evalStateSpace(model, model.Ad, model.Bd, freqs, (f, p) => {
    const w = (2 * Math.PI * f) / fs;
    p.re = Math.cos(w); p.im = Math.sin(w);
    p.sre = 1 + p.re; p.sim = p.im;
  });
}

export function toDb({ re, im }) {
  const out = new Float64Array(re.length);
  for (let i = 0; i < re.length; i++) out[i] = 10 * Math.log10(re[i] * re[i] + im[i] * im[i]);
  return out;
}

/** Unwrapped phase (deg). */
export function toPhaseDeg({ re, im }) {
  const out = new Float64Array(re.length);
  let offset = 0, prev = 0;
  for (let i = 0; i < re.length; i++) {
    let ph = (Math.atan2(im[i], re[i]) * 180) / Math.PI;
    if (i > 0) {
      const d = ph + offset - prev;
      if (d > 180) offset -= 360;
      else if (d < -180) offset += 360;
    }
    ph += offset;
    out[i] = ph;
    prev = ph;
  }
  return out;
}
