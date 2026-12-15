/**
 * Exact solvers for the passive RC networks between stages (amp snapshots,
 * models/snapshots.js): `rcDivider`, a divider of R ∥ C elements in series,
 * and `rcLadder`, a ladder of any R / C branches built with `Z`. Both return
 * first-order stages (shelves, low-passes and a gain).
 */

import { attenuate } from "./stages.js";

/**
 * A divider of R ∥ C elements in series, from an ideal source to ground,
 * the output taken across the last one. `elements` lists { r, c } from the
 * source (its own impedance first; `c` 0 or left out for a resistor).
 * Exact: H = Z_last / ΣZ_k, Z_k = r_k / (1 + s·r_k·c_k). Its zeros are the
 * series elements' own corners; its poles are the real roots of the
 * denominator (an RC network has no complex poles). Returned as first-order
 * stages: a shelf per zero (paired with a pole), a low-pass for each pole
 * left over, and the gain.
 */
export function rcDivider(elements) {
  const mul = (a, b) => a.flatMap((x, i) => b.map((y, j) => [i + j, x * y]))
    .reduce((out, [k, v]) => { out[k] = (out[k] ?? 0) + v; return out; }, []);
  const factor = (e) => [1, e.r * (e.c ?? 0)];    // 1 + s·τ, ascending powers
  const last = elements.length - 1;
  let den = [];
  elements.forEach((e, k) => {
    const term = elements.reduce((acc, f, j) => (j === k ? acc : mul(acc, factor(f))), [1]);
    term.forEach((v, i) => { den[i] = (den[i] ?? 0) + e.r * v; });
  });
  while (den.length > 1 && den[den.length - 1] === 0) den.pop();
  const toHz = (w) => w / (2 * Math.PI);
  const zeros = elements.slice(0, last).filter((e) => e.r > 0 && e.c > 0).map((e) => toHz(1 / (e.r * e.c))).sort((a, b) => a - b);
  const poles = negativeRealRoots(den).map((s) => toHz(-s)).sort((a, b) => a - b);
  const total = elements.reduce((sum, e) => sum + e.r, 0);
  return poleZeroStages(elements[last].r / total, zeros, poles);
}

/** Build first-order shelf/lp/gain stages from DC gain `g` and sorted real zeros/poles (Hz). */
function poleZeroStages(g, zeros, poles) {
  const stages = [];
  zeros.forEach((z, i) => {
    stages.push({ type: "shelf", hz: poles[i], dcDb: 20 * Math.log10(z / poles[i]) });
    g *= poles[i] / z;
  });
  for (const p of poles.slice(zeros.length)) stages.push({ type: "lp", hz: p });
  stages.push(attenuate(g));
  return stages;
}

/**
 * Roots of a polynomial (ascending coefficients) whose roots are all real
 * and negative, as an RC network's. Newton from 0, right of every root,
 * converges monotonically to the one nearest 0; deflate and repeat.
 */
function negativeRealRoots(asc) {
  let p = [...asc].reverse();
  const roots = [];
  while (p.length > 1) {
    let x = 0;
    for (let it = 0; it < 200; it++) {
      let f = 0, df = 0;
      for (const c of p) { df = df * x + f; f = f * x + c; }
      const step = f / df;
      x -= step;
      if (Math.abs(step) <= 1e-13 * Math.abs(x)) break;
    }
    roots.push(x);
    const q = [p[0]];
    for (let i = 1; i < p.length - 1; i++) q.push(p[i] + q[i - 1] * x);
    p = q;
  }
  return roots;
}

/*
 * RC ladders (`rcLadder`): impedances are rational functions of x = s/ω0,
 * { n, d } with ascending coefficients. ω0 = 2π·1 kHz keeps the
 * coefficients near 1 for audio-range time constants.
 */
const LADDER_W0 = 2 * Math.PI * 1000;
const polyMul = (a, b) => {
  const out = new Array(a.length + b.length - 1).fill(0);
  a.forEach((x, i) => b.forEach((y, j) => { out[i + j] += x * y; }));
  return out;
};
const polyAdd = (a, b) => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? 0) + (b[i] ?? 0));
const polyTrim = (p) => { const q = [...p]; while (q.length > 1 && q[q.length - 1] === 0) q.pop(); return q; };

export const Z = Object.freeze({
  r: (r) => ({ n: [r], d: [1] }),
  c: (c) => ({ n: [1], d: [0, c * LADDER_W0] }),
  ser: (...zs) => zs.reduce((a, b) => ({ n: polyAdd(polyMul(a.n, b.d), polyMul(b.n, a.d)), d: polyMul(a.d, b.d) })),
  par: (...zs) => zs.reduce((a, b) => ({ n: polyMul(a.n, b.n), d: polyAdd(polyMul(a.n, b.d), polyMul(b.n, a.d)) })),
});

export const zAtDc = (z) => z.n[0] / z.d[0];

/**
 * Exact solver for an unloaded RC ladder of `{ series: Z }` and `{ shunt: Z }`
 * steps from an ideal source: H = 1/A from the chain matrix, with real negative
 * zeros (branch open/short roots) and poles (A's roots). Series capacitors are
 * disallowed (use a separate high-pass stage).
 */
export function rcLadder(steps) {
  let A = [1], B = [0], num = [1];
  const zeros = [];
  const rootsHz = (p) => (polyTrim(p).length > 1 ? negativeRealRoots(polyTrim(p)).map((x) => (-x * LADDER_W0) / (2 * Math.PI)) : []);
  for (const st of steps) {
    if (st.series) {
      const { n, d } = st.series;
      if (d[0] === 0) throw new Error("rcLadder: a series capacitor; give it as a high-pass");
      [A, B] = [polyMul(A, d), polyAdd(polyMul(A, n), polyMul(B, d))];
      num = polyMul(num, d);
      zeros.push(...rootsHz(d));
    } else {
      const { n, d } = st.shunt;
      [A, B] = [polyAdd(polyMul(A, n), polyMul(B, d)), polyMul(B, n)];
      num = polyMul(num, n);
      zeros.push(...rootsHz(n));
    }
  }
  const poles = rootsHz(A).sort((a, b) => a - b);
  return poleZeroStages(num[0] / A[0], zeros.sort((a, b) => a - b), poles);
}
