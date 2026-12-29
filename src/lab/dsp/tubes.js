/**
 * Tube stage curves solved once per spec and cached for `shape` lookup tables.
 *
 * Plate & grid models (analytic fits or datasheet tables):
 *   triode   E1 = (Ep/kp)·ln(1 + e^(kp·(1/μ + Eg/√(kvb + Ep²)))),  Ip = 2·E1^ex / kg1
 *   pentode  the datasheet laws of power-tubes.js (EL34, 6L6GC, EL84, 6V6GT): plate and screen current
 *   grid     Ig = Gg·(ln(1 + e^(Cg·Vgk)) / Cg)^ξ
 *
 * Curve kinds (plain data):
 *   triode       common-cathode stage along AC load line (norm. to small-signal gain)
 *   follower     cathode follower driven from `gridV` (norm. to small-signal gain)
 *   ltp          long-tail-pair PI; half plate-swing difference (norm. to small-signal gain)
 *   cathodyne    split-load PI (`rPlate` up, `rBias` + `rTail` down, the grid leak bootstrapped to
 *                their junction); half the outputs' swing difference (norm. to small-signal gain)
 *   pentodeSide  one push-pull grid side (`count` tubes, optional `rScreen`/`round`), norm. to `vFull`
 *   pentodePlate push-pull plate knee: the plates' swing against what their current would give with the
 *                plates held at B+ (`ratedLoad`), at `load`
 *   nfb          closed-loop output Y = C(x − beta·Y) over `pi`, `side`, `pentodePlate`
 *
 * Solver: sweeps grid voltage on a non-uniform grid; each point is one monotone 1-D
 * solve for current, with input reconstructed via grid-current drop and fit by monotone cubic.
 */

import { TUBE_POINTS } from "./tube-points.js";
import { LAWS } from "./power-tube-data.js";
import { pentode, prepareLaw } from "./power-tubes.js";

export const TUBE_12AX7 = Object.freeze({
  mu: 100, ex: 1.4, kg1: 1060, kp: 600, kvb: 300,
  grid: Object.freeze({ gg: 6.06e-4, cg: 13.9, xi: 1.354 }),
});

/**
 * 12AY7 fitted to its datasheet point (250 V, −4 V:
 * 3.0 mA, gm 1.75 mA/V, μ 44), kvb as the 12AX7's; rp comes out 22.7k
 * (datasheet 25k). Grid current: the 12AX7's (an estimate: a similar
 * grid structure).
 */
export const TUBE_12AY7 = Object.freeze({
  mu: 44, ex: 1.35, kg1: 1589, kp: 228, kvb: 300,
  grid: TUBE_12AX7.grid,
});

/**
 * 12AT7 fitted to its datasheet point (250 V, −2 V:
 * 10 mA, gm 5.5 mA/V, μ 60), kvb as the 12AX7's; rp comes out 10.2k
 * (datasheet 10.9k), and at 100 V with a 270 Ω cathode it gives 2.9 mA,
 * gm 4.0 mA/V (datasheet 3.7 mA, 4.0). Grid current: the 12AX7's (an estimate).
 */
export const TUBE_12AT7 = Object.freeze({
  mu: 60, ex: 1.35, kg1: 597, kp: 278.3, kvb: 300,
  grid: TUBE_12AX7.grid,
});

/** Grid current scaled for a power tube's larger grid (≈ 0.5 mA at +1 V, ≈ 6 mA at +5 V): an estimate. */
const POWER_GRID = Object.freeze({ gg: 5e-4, cg: 13.9, xi: 1.5 });
/**
 * A power tube: its fitted law (power-tube-data.js) and its grid current. Plain data: the law is part of
 * every curve key that uses the tube.
 */
const powerTube = (id, grid = POWER_GRID) => Object.freeze({ ...LAWS[id], grid });

/** Also for the 5881: electrically the same but for its dissipation ratings, which each amp's idle current carries. */
export const TUBE_6L6GC = powerTube("6L6GC");
export const TUBE_EL34 = powerTube("EL34");
export const TUBE_EL84 = powerTube("EL84");
/**
 * Grid current from GE's +5 / +10 / +15 V curves with the plate near its knee (≈ 30 V), where a
 * conducting grid goes positive (3.8 / 9.3 / 15.7 mA against the chart's ≈ 3.7 / 10 / 15); with the
 * plate above 100 V they read 3.0 / 7.5 / 11.2, and 2–3 × more with the plate bottomed. Its softness
 * near 0 V is the other tubes' (not charted).
 */
export const TUBE_6V6GT = powerTube("6V6GT", Object.freeze({ gg: 4.75e-4, cg: 13.9, xi: 1.292 }));

/** ln(1 + e^z), without overflow. */
const softplus = (z) => (z > 0 ? z + Math.log1p(Math.exp(-z)) : Math.log1p(Math.exp(z)));

export function triodeCurrent(t, eg, ep) {
  if (!(ep > 0)) return 0;
  const e1 = (ep / t.kp) * softplus(t.kp * (1 / t.mu + eg / Math.sqrt(t.kvb + ep * ep)));
  return e1 > 0 ? (2 * e1 ** t.ex) / t.kg1 : 0;
}

const PREPARED = new WeakMap(), AT = new Float64Array(8);

/** `pentode`'s currents and slopes for a power tube, or one read back from a curve's key. Overwritten by the next call. */
function pentodeAt(t, eg1, eg2, ep) {
  let law = PREPARED.get(t);
  if (!law) { law = prepareLaw(t); PREPARED.set(t, law); }
  pentode(law, eg1, eg2, ep, AT);
  return AT;
}

export function pentodeCurrent(t, eg1, eg2, ep) {
  return pentodeAt(t, eg1, eg2, ep)[0];
}

export function screenCurrent(t, eg1, eg2, ep) {
  return pentodeAt(t, eg1, eg2, ep)[4];
}

export function gridCurrent(g, vgk) {
  return g.gg * (softplus(g.cg * vgk) / g.cg) ** g.xi;
}

/**
 * Root of an increasing function g on [lo, hi] (g(lo) ≤ 0 ≤ g(hi)):
 * Illinois false position, which keeps the bracket, with a bisection step
 * whenever it stops halving it (a tube's current can be so steep in its
 * unknown, e.g. a cathode follower's, that false position alone crawls).
 * `guess` (the sweep's previous point) narrows the bracket first.
 */
export function solveIncreasing(g, lo, hi, guess) {
  let a = lo, b = hi, fa = g(a), fb = g(b);
  if (fa >= 0) return a;
  if (fb <= 0) return b;
  if (guess > a && guess < b) {
    const fg = g(guess);
    if (fg === 0) return guess;
    const step = Math.max(1e-12, Math.abs(guess) * 1e-3);
    if (fg < 0) { a = guess; fa = fg; const c = Math.min(b, guess + step), fc = g(c); if (fc >= 0) { b = c; fb = fc; } else { a = c; fa = fc; } }
    else { b = guess; fb = fg; const c = Math.max(a, guess - step), fc = g(c); if (fc <= 0) { a = c; fa = fc; } else { b = c; fb = fc; } }
  }
  let side = 0, stall = 0, width = b - a;
  for (let it = 0; it < 300; it++) {
    let c = (a * fb - b * fa) / (fb - fa);
    if (!(c > a && c < b) || stall >= 2) { c = 0.5 * (a + b); stall = 0; }
    const fc = g(c);
    if (fc === 0) return c;
    if (fc < 0) { a = c; fa = fc; if (side === -1) fb /= 2; side = -1; }
    else { b = c; fb = fc; if (side === 1) fa /= 2; side = 1; }
    const w = b - a;
    if (w <= 1e-14 * Math.max(1e-9, Math.abs(c))) return 0.5 * (a + b);
    stall = w > 0.5 * width ? stall + 1 : 0;
    width = w;
  }
  return 0.5 * (a + b);
}

function monotoneCubic(X, Y) {
  const n = X.length, d = new Float64Array(n), del = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) del[i] = (Y[i + 1] - Y[i]) / (X[i + 1] - X[i]);
  d[0] = del[0];
  d[n - 1] = del[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (del[i - 1] * del[i] <= 0) { d[i] = 0; continue; }
    const h0 = X[i] - X[i - 1], h1 = X[i + 1] - X[i];
    const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
    d[i] = (w1 + w2) / (w1 / del[i - 1] + w2 / del[i]);
  }
  const find = (x) => {
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (X[m] <= x) lo = m; else hi = m; }
    return lo;
  };
  return {
    f(x) {
      if (!(x > X[0])) return Y[0];
      if (x >= X[n - 1]) return Y[n - 1];
      const k = find(x), h = X[k + 1] - X[k], t = (x - X[k]) / h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * Y[k] + (t3 - 2 * t2 + t) * h * d[k] + (-2 * t3 + 3 * t2) * Y[k + 1] + (t3 - t2) * h * d[k + 1];
    },
    df(x) {
      if (!(x > X[0]) || x >= X[n - 1]) return 0;
      const k = find(x), h = X[k + 1] - X[k], t = (x - X[k]) / h, t2 = t * t;
      return ((6 * t2 - 6 * t) * Y[k] + (6 * t2 - 6 * t) * -Y[k + 1]) / h + (3 * t2 - 4 * t + 1) * d[k] + (3 * t2 - 2 * t) * d[k + 1];
    },
  };
}

/** Sweep points; denser near rest: grid voltage = scale·s / (1 − |s|). */
const SWEEP_POINTS = 8193;
const SWEEP_EDGE = 1 / 4096;

export function triodeBias(c) {
  const t = c.tube;
  const top = c.bPlus / (c.rPlate + c.rk);
  const i0 = solveIncreasing((i) => i - triodeCurrent(t, -i * c.rk, c.bPlus - i * (c.rPlate + c.rk)), 0, top);
  return { i0, vk0: i0 * c.rk, vp0: c.bPlus - i0 * c.rPlate };
}

const par = (a, b) => (Number.isFinite(b) ? (a * b) / (a + b) : a);

/**
 * A long-tail pair's DC operating point (`ltp`): both grids at the tail's
 * top vt0, the joined cathodes at vk0, each side's current and plate.
 */
export function ltpBias(c) {
  const t = c.tube, rt = c.rk + c.rTail;
  const side = (vgk, rl, vk) => solveIncreasing((i) => i - triodeCurrent(t, vgk, c.bPlus - i * rl - vk), 0, Math.max(0, c.bPlus - vk) / rl);
  const sum = (vk) => { const vgk = (-vk * c.rk) / rt; return side(vgk, c.rl1, vk) + side(vgk, c.rl2, vk); };
  const vk0 = solveIncreasing((v) => v - sum(v) * rt, 0, c.bPlus);
  const vgk0 = (-vk0 * c.rk) / rt;
  const ia0 = side(vgk0, c.rl1, vk0), ib0 = side(vgk0, c.rl2, vk0);
  return { vk0, vt0: (vk0 * c.rTail) / rt, ia0, ib0, vpa0: c.bPlus - ia0 * c.rl1, vpb0: c.bPlus - ib0 * c.rl2 };
}

/**
 * A cathodyne's DC operating point: its one current through `rPlate`, `rBias`
 * and `rTail`, the grid leak returned to the junction of the last two, so the
 * grid sits `rBias`'s drop under the cathode.
 */
export function cathodyneBias(c) {
  const rDc = c.rPlate + c.rBias + c.rTail;
  const i0 = solveIncreasing((i) => i - triodeCurrent(c.tube, -i * c.rBias, c.bPlus - i * rDc), 0, c.bPlus / rDc);
  return { i0, vgk0: -i0 * c.rBias, vk0: i0 * (c.rBias + c.rTail), vp0: c.bPlus - i0 * c.rPlate };
}

export function triodeSmallSignal(c) {
  const t = c.tube, { vk0, vp0 } = triodeBias(c), h = 1e-4;
  const gm = (triodeCurrent(t, -vk0 + h, vp0 - vk0) - triodeCurrent(t, -vk0 - h, vp0 - vk0)) / (2 * h);
  const gp = (triodeCurrent(t, -vk0, vp0 - vk0 + h) - triodeCurrent(t, -vk0, vp0 - vk0 - h)) / (2 * h);
  return { rp: 1 / gp, mu: gm / gp };
}

/**
 * A push-pull side (`pentodeSide`) at grid voltage eg1, its plates at B+: `i` its current (A, all its
 * tubes) and `screenV`. With a screen resistor, each screen sits at the side's screenV at idle and
 * moves by the resistor's drop, solved.
 */
function sidePoint(side, eg1) {
  const t = side.tube, b = side.bPlus, r = side.rScreen ?? 0;
  let v = side.screenV;
  if (r) {
    const top = v + r * screenCurrent(t, side.bias, v, b);
    v = solveIncreasing((x) => x - top + r * screenCurrent(t, eg1, x, b), 0, top, v);
  }
  return { i: side.count * pentodeCurrent(t, eg1, v, b), screenV: v };
}

export const sideCurrent = (side, eg1) => sidePoint(side, eg1).i;

/** Grid voltage of a pentode side for an idle current (A per tube), plate at B+. */
export function pentodeBiasFor(tube, { bPlus, screenV }, idleA) {
  return solveIncreasing((v) => pentodeCurrent(tube, v, screenV, bPlus) - idleA, -screenV, 0);
}

/**
 * Cathode volts of `tubes` pentodes sharing one cathode resistor `rk`, grids
 * at ground: it carries their plate and screen currents, plates and screens at
 * bPlus and screenV (to ground) less the cathode's rise.
 */
export function pentodeCathodeBias(tube, { bPlus, screenV, rk, tubes }) {
  const ik = (vk) => { const o = pentodeAt(tube, -vk, screenV - vk, bPlus - vk); return tubes * (o[0] + o[4]); };
  return solveIncreasing((vk) => vk - rk * ik(vk), 0, screenV);
}

/**
 * A push-pull pair of sides on its rated load (a quarter of raa a side), its grids driven `e` volts
 * apart from the bias, one up and one down:
 *   u   the unclipped swing: what the load would get from both sides with their plates at B+
 *   v   the plates' swing, solved on the tubes' own curves: the side pulling its plates down meets
 *       their knee, the other's rise by as much
 * `a`: the side driven up, at B+ (`sidePoint`).
 */
export function ratedLoad(side, e) {
  const t = side.tube, r = side.raa / 4, n = side.count, b = side.bPlus, up = side.bias + e, down = side.bias - e;
  const a = sidePoint(side, up), o = sidePoint(side, down), u = r * (a.i - o.i);
  const v = solveIncreasing((x) => x - r * n * (pentodeCurrent(t, up, a.screenV, b - x) - pentodeCurrent(t, down, o.screenV, b + x)), 0, b);
  return { u, v, a };
}

/** The same at full power: the side driven up at grid 0 V. */
export function fullPower(side) {
  const { u, v } = ratedLoad(side, -side.bias);
  return { uFull: u, vFull: v };
}

/**
 * Where the side pulling its plates down stands at an unclipped swing `u`, as shares of its plate
 * current at B+: `lost`, what its plates no longer take, and `gained`, what its screens draw on top of
 * their current at B+. Only part of what the plates leave reaches the screens (power-tubes.js).
 */
export function plateLoss(side, u) {
  const t = side.tube, b = side.bPlus;
  const swing = (e) => (side.raa / 4) * (sideCurrent(side, side.bias + e) - sideCurrent(side, side.bias - e));
  let top = -side.bias;
  while (swing(top) < u) top *= 2;
  const e = solveIncreasing((x) => swing(x) - u, 0, top), { v, a } = ratedLoad(side, e), eg1 = side.bias + e;
  const [i, , , , is] = Float64Array.from(pentodeAt(t, eg1, a.screenV, b)), low = pentodeAt(t, eg1, a.screenV, b - v);
  return { lost: 1 - low[0] / i, gained: (low[4] - is) / i };
}

/**
 * The `pentodePlate` curve: `ratedLoad`'s v against u, both in units of `load` · vFull. Its `pos` /
 * `neg`: the input at 1 dB of compression.
 */
function plateCurve(c) {
  const { side } = c, { uFull, vFull } = fullPower(side), s = c.load * vFull, half = SWEEP_POINTS >> 1;
  const X = new Float64Array(SWEEP_POINTS), Y = new Float64Array(SWEEP_POINTS);
  for (let k = 1; k <= half; k++) {
    const d = (k * (1 - SWEEP_EDGE)) / half, { u, v } = ratedLoad(side, (-side.bias * d) / (1 - d));
    X[half + k] = u / s; Y[half + k] = v / s;
    X[half - k] = -u / s; Y[half - k] = -v / s;
  }
  const curve = monotoneCubic(X, Y), hi = Y[SWEEP_POINTS - 1];
  const g1dB = 10 ** (-1 / 20) * curve.df(0);
  let k = half + 1;
  while (k < SWEEP_POINTS - 1 && Y[k] > g1dB * X[k]) k++;
  const knee = solveIncreasing((x) => g1dB * x - curve.f(x), X[k - 1], X[k]);
  return { f: curve.f, df: curve.df, hi, lo: -hi, pos: knee, neg: knee, uFull, vFull };
}

/**
 * The `nfb` curve, explicit in the PI's input u: the chain's output is
 * Y = C(u) and the input that gives it x = u + beta·C(u), so no solve per
 * point (x rises with u: C does not fall). Every curve of the chain is
 * read at its idle supply and bias.
 */
function nfbCurve(c) {
  const pi = tubeCurve(c.pi), side = tubeCurve(c.side);
  const knee = tubeCurve({ kind: "pentodePlate", side: c.side, load: c.load });
  const kB = 1 - c.mismatch, g = pi.gain, beta = c.beta;
  const C = (u) => { const v = g * pi.f(u); return knee.f(side.f(v) - kB * side.f(-v)); };
  const h = 1e-4 * pi.pos, c0 = (C(h) - C(-h)) / (2 * h), slope0 = c0 / (1 + beta * c0);
  const N = SWEEP_POINTS, X = new Float64Array(N), Y = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    const s = -1 + SWEEP_EDGE + (k * 2 * (1 - SWEEP_EDGE)) / (N - 1);
    const u = (pi.pos * s) / (1 - Math.abs(s)), y = C(u);
    X[k] = u + beta * y; Y[k] = y;
  }
  for (let k = 1; k < N; k++) if (Y[k] < Y[k - 1]) Y[k] = Y[k - 1];
  const curve = monotoneCubic(X, Y);
  // 1 dB of compression against the closed loop's slope at rest, either way.
  const g1dB = 10 ** (-1 / 20);
  const knee1dB = (dir) => {
    for (let k = 0; k < N; k++) {
      const j = dir > 0 ? (N >> 1) + k : (N >> 1) - k;
      if (j < 0 || j >= N) break;
      if (dir * X[j] > 0 && Y[j] / (slope0 * X[j]) <= g1dB) return dir * X[j];
    }
    return NaN;
  };
  return { f: curve.f, df: curve.df, hi: Y[N - 1], lo: Y[0], pos: knee1dB(1), neg: knee1dB(-1), feedback: 1 + beta * c0 };
}

function sweep(c) {
  const N = SWEEP_POINTS, X = new Float64Array(N), Y = new Float64Array(N), VGK = new Float64Array(N), I = new Float64Array(N), IB = new Float64Array(N);
  let point, scale, i0, iTop;
  if (c.kind === "triode") {
    const t = c.tube, { i0: q, vk0, vp0 } = triodeBias(c);
    i0 = q;
    const rac = Number.isFinite(c.rLoad) ? (c.rPlate * c.rLoad) / (c.rPlate + c.rLoad) : c.rPlate;
    // Plate voltage along the AC load line; the current that brings the plate to 0 V bounds it.
    iTop = c.bypassed ? i0 + (vp0 - vk0) / rac : (vp0 + i0 * rac) / (rac + c.rk);
    scale = Math.max(0.5, vk0);
    point = (vg, guess) => {
      const vk = (i) => (c.bypassed ? vk0 : i * c.rk);
      const i = solveIncreasing((i) => i - triodeCurrent(t, vg - vk(i), vp0 - (i - i0) * rac - vk(i)), 0, iTop, guess);
      const vgk = vg - vk(i);
      return { i, vgk, x: vg + c.rSource * gridCurrent(t.grid, vgk), y: -(i - i0) * rac };
    };
  } else if (c.kind === "follower") {
    const t = c.tube;
    // DC: the grid at gridV, the cathode where the current through rk puts it.
    i0 = solveIncreasing((i) => i - triodeCurrent(t, c.gridV - i * c.rk, c.bPlus - i * c.rk), 0, c.bPlus / c.rk);
    const vk0 = i0 * c.rk, rac = Number.isFinite(c.rLoad) ? (c.rk * c.rLoad) / (c.rk + c.rLoad) : c.rk;
    iTop = i0 + (c.bPlus - vk0) / rac;   // the cathode up at the plate
    scale = 0.25 * c.gridV;
    point = (vg, guess) => {
      const grid = c.gridV + vg, vk = (i) => vk0 + (i - i0) * rac;
      const i = solveIncreasing((i) => i - triodeCurrent(t, grid - vk(i), c.bPlus - vk(i)), 0, iTop, guess);
      const vgk = grid - vk(i);
      return { i, vgk, x: vg + c.rSource * gridCurrent(t.grid, vgk), y: (i - i0) * rac };
    };
  } else if (c.kind === "ltp") {
    const t = c.tube, op = ltpBias(c);
    const ra = par(c.rl1, c.rLoad), rb = par(c.rl2, c.rLoad), rt = c.rk + c.rTail;
    i0 = op.ia0;
    scale = Math.max(0.5, op.vk0 - op.vt0);   // its grid bias
    // A side's current for its grid-to-cathode voltage, its plate on its AC load line.
    const side = (vgk, vp0, i0s, r, vk, guess) => solveIncreasing(
      (i) => i - triodeCurrent(t, vgk, vp0 - (i - i0s) * r - vk), 0, i0s + (vp0 - vk) / r, guess);
    let ga = op.ia0, gb = op.ib0;
    point = (vg) => {
      // The cathode where the tail carries what both sides draw.
      const currents = (vk) => {
        ga = side(op.vt0 + vg - vk, op.vpa0, op.ia0, ra, vk, ga);
        gb = side(op.vt0 - vk, op.vpb0, op.ib0, rb, vk, gb);
        return ga + gb;
      };
      const vk = solveIncreasing((v) => v - currents(v) * rt, 0, c.bPlus);
      currents(vk);
      const vgk = op.vt0 + vg - vk;
      return {
        i: ga, ib: gb, vgk, x: vg + c.rSource * gridCurrent(t.grid, vgk),
        y: ((ga - op.ia0) * ra - (gb - op.ib0) * rb) / 2,
      };
    };
  } else if (c.kind === "cathodyne") {
    // One current through both outputs: the cathode follows it on rBias + rTail, the plate falls
    // on rPlate, each in parallel with `rLoad` (the next grids' leaks, through their caps).
    const t = c.tube, op = cathodyneBias(c);
    const rp = par(c.rPlate, c.rLoad), rk = par(c.rBias + c.rTail, c.rLoad), vpk0 = op.vp0 - op.vk0;
    i0 = op.i0;
    iTop = i0 + vpk0 / (rp + rk);   // the plate down at the cathode
    scale = 0.25 * vpk0;            // it clips tens of volts out, either way
    point = (vg, guess) => {
      const i = solveIncreasing((i) => i - triodeCurrent(t, op.vgk0 + vg - (i - i0) * rk, vpk0 - (i - i0) * (rp + rk)), 0, iTop, guess);
      const vgk = op.vgk0 + vg - (i - i0) * rk;
      return { i, vgk, x: vg + c.rSource * gridCurrent(t.grid, vgk), y: ((i - i0) * (rp + rk)) / 2 };
    };
  } else if (c.kind === "pentodeSide") {
    const t = c.tube;
    const side = (eg1) => sideCurrent(c, eg1);
    i0 = side(c.bias);
    scale = -c.bias;
    point = (vg) => {
      const eg1 = c.bias + vg, i = side(eg1);
      return { i, vgk: eg1, x: vg + c.rSource * c.count * gridCurrent(t.grid, eg1), y: i - i0 };
    };
  } else {
    throw new Error(`unknown tube curve "${c.kind}"`);
  }
  let guess = 0;
  for (let k = 0; k < N; k++) {
    const s = -1 + SWEEP_EDGE + (k * 2 * (1 - SWEEP_EDGE)) / (N - 1);
    const p = point((scale * s) / (1 - Math.abs(s)), guess);
    X[k] = p.x; Y[k] = p.y; VGK[k] = p.vgk; I[k] = p.i; IB[k] = p.ib ?? 0;
    guess = p.i;
  }
  // The current only rises with the grid; deep in cutoff the solver's
  // tolerance can wobble it by a hair, so hold it monotone.
  for (let k = 1; k < N; k++) {
    if (I[k] < I[k - 1]) { I[k] = I[k - 1]; Y[k] = Y[k - 1]; }
  }
  return { X, Y, VGK, I, IB, i0, point };
}

const CURVES = new Map();
let solves = 0;

export function tubeCurveSolves() {
  return solves;
}

/*
 * Operating points solved ahead of time (dsp/tube-points.js, written by
 * `npm run tube-tables` with the tables): building a snapshot spec on the
 * main thread needs only these numbers, not the curve's table.
 */
let shippedPoints = TUBE_POINTS;

/**
 * A curve's numbers without its table, as `tubeCurve` gives them (pos, neg,
 * hi, lo, and gain, mu, rp / zout / idle, full by kind): the shipped ones
 * when the curve is among them, else solved.
 */
export function tubePoint(c) {
  return shippedPoints[JSON.stringify(c)] ?? curvePoint(tubeCurve(c));
}

export function curvePoint(curve) {
  return Object.fromEntries(Object.entries(curve).filter(([, v]) => typeof v === "number"));
}

/** Solve every point from here on: for the generator and its test, which must not read old data. */
export function ignoreShippedTubePoints() {
  shippedPoints = {};
}

/**
 * Solve and cache a tube curve: returns { f, df, hi, lo, pos, neg } plus kind-specific
 * operating metrics (triode: gain/mu/rp; ltp, cathodyne: gain/mu/rp/idle; follower: gain/zout;
 * pentodeSide: idle/full/vFull; pentodePlate: uFull/vFull; nfb: feedback).
 */
export function tubeCurve(c) {
  const key = JSON.stringify(c);
  let out = CURVES.get(key);
  if (out) return out;
  solves++;
  if (c.kind === "pentodePlate" || c.kind === "nfb") {
    out = c.kind === "nfb" ? nfbCurve(c) : plateCurve(c);
    CURVES.set(key, out);
    return out;
  }
  const { X, Y, VGK, I, IB, i0, point } = sweep(c);
  const N = X.length;
  // Crossings, interpolated between sweep points.
  const crossing = (arr, level) => {
    for (let k = 1; k < N; k++) {
      if ((arr[k - 1] - level) * (arr[k] - level) <= 0 && arr[k] !== arr[k - 1]) {
        return X[k - 1] + ((level - arr[k - 1]) / (arr[k] - arr[k - 1])) * (X[k] - X[k - 1]);
      }
    }
    return NaN;
  };
  const pos = crossing(VGK, 0);
  const neg = -crossing(I, 0.01 * i0);
  if (c.kind === "triode") {
    const raw = monotoneCubic(X, Y);
    const gain = -raw.df(0);
    const y0 = raw.f(0);
    const F = Float64Array.from(Y, (y) => -(y - y0) / gain);
    const curve = monotoneCubic(X, F);
    out = { f: curve.f, df: curve.df, hi: F[N - 1], lo: F[0], pos, neg, gain, ...triodeSmallSignal(c) };
  } else if (c.kind === "ltp") {
    const raw = monotoneCubic(X, Y);
    const gain = raw.df(0), y0 = raw.f(0);
    const F = Float64Array.from(Y, (y) => (y - y0) / gain);
    const curve = monotoneCubic(X, F);
    // Its knee up: grid A conducting or side B cut off, whichever comes first.
    const op = ltpBias(c), bOff = crossing(IB, 0.01 * op.ib0);
    const t = c.tube, vgk0 = op.vt0 - op.vk0, vpk0 = op.vpa0 - op.vk0, h = 1e-4;
    const gm = (triodeCurrent(t, vgk0 + h, vpk0) - triodeCurrent(t, vgk0 - h, vpk0)) / (2 * h);
    const gp = (triodeCurrent(t, vgk0, vpk0 + h) - triodeCurrent(t, vgk0, vpk0 - h)) / (2 * h);
    out = {
      f: curve.f, df: curve.df, hi: F[N - 1], lo: F[0], pos: Math.min(pos, bOff), neg, gain,
      rp: 1 / gp, mu: gm / gp, idle: op.ia0,
    };
  } else if (c.kind === "cathodyne") {
    const raw = monotoneCubic(X, Y);
    const gain = raw.df(0), y0 = raw.f(0);
    const F = Float64Array.from(Y, (y) => (y - y0) / gain);
    const curve = monotoneCubic(X, F);
    // Its knee up is the grid conducting, once the plate has come down to the cathode.
    const op = cathodyneBias(c), t = c.tube, vpk0 = op.vp0 - op.vk0, h = 1e-4;
    const gm = (triodeCurrent(t, op.vgk0 + h, vpk0) - triodeCurrent(t, op.vgk0 - h, vpk0)) / (2 * h);
    const gp = (triodeCurrent(t, op.vgk0, vpk0 + h) - triodeCurrent(t, op.vgk0, vpk0 - h)) / (2 * h);
    out = { f: curve.f, df: curve.df, hi: F[N - 1], lo: F[0], pos, neg, gain, rp: 1 / gp, mu: gm / gp, idle: op.i0 };
  } else if (c.kind === "follower") {
    const raw = monotoneCubic(X, Y);
    const gain = raw.df(0), y0 = raw.f(0);
    const F = Float64Array.from(Y, (y) => (y - y0) / gain);
    const curve = monotoneCubic(X, F);
    // Output impedance at rest (the plate at a fixed supply): 1 / (gm + gp + 1/rk).
    const t = c.tube, vk0 = i0 * c.rk, h = 1e-4;
    const gm = (triodeCurrent(t, c.gridV - vk0 + h, c.bPlus - vk0) - triodeCurrent(t, c.gridV - vk0 - h, c.bPlus - vk0)) / (2 * h);
    const gp = (triodeCurrent(t, c.gridV - vk0, c.bPlus - vk0 + h) - triodeCurrent(t, c.gridV - vk0, c.bPlus - vk0 - h)) / (2 * h);
    out = { f: curve.f, df: curve.df, hi: F[N - 1], lo: F[0], pos, neg, gain, zout: 1 / (gm + gp + 1 / c.rk) };
  } else {
    const full = point(-c.bias).i, { vFull } = fullPower(c);
    const q = c.raa / 4 / vFull;
    const F = Float64Array.from(Y, (y) => y * q);
    const curve = c.round ? roundedSide(X, F, c.round * Math.min(pos, neg), Math.max(pos, neg)) : monotoneCubic(X, F);
    out = { f: curve.f, df: curve.df, hi: curve.hi ?? F[N - 1], lo: curve.lo ?? F[0], pos, neg, idle: i0, full, vFull };
  }
  CURVES.set(key, out);
  return out;
}

/** `roundedSide`'s grid step and the Gaussian's reach, in σ. */
const ROUND_STEP = 1 / 32;
const ROUND_REACH = 8;

/**
 * Gaussian-convolved `pentodeSide` curve (width `sigma` over step σ/32 within `reach` + 12σ)
 * that softens crossover/grid knees without moving rest gain or offset.
 * Returns { f, df, hi, lo }.
 */
function roundedSide(X, F, sigma, reach) {
  const base = monotoneCubic(X, F), h = sigma * ROUND_STEP;
  const K = Math.round(ROUND_REACH / ROUND_STEP), M = Math.ceil((reach + 12 * sigma) / h);
  const w = new Float64Array(2 * K + 1);
  let sw = 0;
  for (let j = -K; j <= K; j++) sw += (w[j + K] = Math.exp(-0.5 * (j * ROUND_STEP) ** 2));
  for (let j = 0; j < w.length; j++) w[j] /= sw;
  // Samples of the curve and its slope from −(M + K) to M + K grid steps.
  const S = M + K, fx = new Float64Array(2 * S + 1), dx = new Float64Array(2 * S + 1);
  for (let i = -S; i <= S; i++) { fx[i + S] = base.f(i * h); dx[i + S] = base.df(i * h); }
  const avg = (arr, i) => { let s = 0; for (let j = -K; j <= K; j++) s += w[j + K] * arr[i + j + S]; return s; };
  const g0 = avg(dx, 0) / base.df(0), y0 = avg(fx, 0) - base.f(0) * g0;
  const xs = [], ys = [];
  for (let k = 0; k < X.length && X[k] < -M * h; k++) { xs.push(X[k]); ys.push((F[k] - y0) / g0); }
  for (let i = -M; i <= M; i++) { xs.push(i * h); ys.push((avg(fx, i) - y0) / g0); }
  for (let k = 0; k < X.length; k++) if (X[k] > M * h) { xs.push(X[k]); ys.push((F[k] - y0) / g0); }
  const curve = monotoneCubic(Float64Array.from(xs), Float64Array.from(ys));
  return { f: curve.f, df: curve.df, hi: ys[ys.length - 1], lo: ys[0] };
}
