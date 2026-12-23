/**
 * Tube stage curves solved once per spec and cached for `shape` lookup tables.
 *
 * Plate & grid models (analytic fits or datasheet tables):
 *   triode   E1 = (Ep/kp)·ln(1 + e^(kp·(1/μ + Eg/√(kvb + Ep²)))),  Ip = 2·E1^ex / kg1
 *   pentode  E1 = (Eg2/kp)·ln(1 + e^(kp·(1/μ + Eg1/Eg2))),  Ip = 2·E1^ex / kg1 · atan(Ep/kvb)
 *   datasheet pentode (EL34, 6L6GC, EL84, 6V6GT)  Ip = G(Eg1/Eg2) · Eg2^ex · P(Ep)
 *            P(Ep) = atan(Ep/kvb), or the tube's `plate` table (its datasheet knee)
 *   grid     Ig = Gg·(ln(1 + e^(Cg·Vgk)) / Cg)^ξ
 *
 * Curve kinds (plain data):
 *   triode       common-cathode stage along AC load line (norm. to small-signal gain)
 *   follower     cathode follower driven from `gridV` (norm. to small-signal gain)
 *   ltp          long-tail-pair PI; half plate-swing difference (norm. to small-signal gain)
 *   cathodyne    split-load PI (`rPlate` up, `rBias` + `rTail` down, the grid leak bootstrapped to
 *                their junction); half the outputs' swing difference (norm. to small-signal gain)
 *   pentodeSide  one push-pull grid side (`count` tubes, optional `rScreen`/`round`), norm. to `vFull`
 *   pentodePlate push-pull plate knee V = u·P(Ep)/P(B+) at `load`
 *   nfb          closed-loop output Y = C(x − beta·Y) over `pi`, `side`, `pentodePlate`
 *
 * Solver: sweeps grid voltage on a non-uniform grid; each point is one monotone 1-D
 * solve for current, with input reconstructed via grid-current drop and fit by monotone cubic.
 */

import { TUBE_POINTS } from "./tube-points.js";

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

/**
 * 6L6GC from its datasheet, also for the 5881 (electrically equivalent
 * except for dissipation ratings: 30 W against the 5881's 23 W, which
 * each amp's idle current carries). Fitted to transfer curves at 400 V
 * plate / 250–400 V screens and 250 V plate / 50–250 V screens, plus
 * 400 V / 250 V plate families.
 *   table   ln G at grid / screen voltage u (−0.18 … +0.02, step 0.005):
 *           smoothed as the EL34's (penalty λ 30); data from u ≈ −0.16,
 *           the positive end from +4 and +8 V lines
 *   ex, kvb from a fit to the same points
 * Against the charts: the 400 V plate transfer curves within 2 % above
 * 100 mA, ≈ 11 % rms below. Grid current as the EL34's (an estimate).
 */
export const TUBE_6L6GC = Object.freeze({
  ex: 1.257, kvb: 29.5,
  table: Object.freeze({
    u: Object.freeze([-0.18, -0.175, -0.17, -0.165, -0.16, -0.155, -0.15, -0.145, -0.14, -0.135, -0.13, -0.125, -0.12, -0.115,
      -0.11, -0.105, -0.1, -0.095, -0.09, -0.085, -0.08, -0.075, -0.07, -0.065, -0.06, -0.055, -0.05, -0.045, -0.04, -0.035,
      -0.03, -0.025, -0.02, -0.015, -0.01, -0.005, 0, 0.005, 0.01, 0.015, 0.02]),
    lnG: Object.freeze([-14.772448, -14.488867, -14.205286, -13.921706, -13.638125, -13.354544, -13.072624, -12.797929,
      -12.537034, -12.292674, -12.065829, -11.856605, -11.663568, -11.485716, -11.319755, -11.162267, -11.01353, -10.869815,
      -10.73238, -10.601158, -10.476167, -10.354998, -10.236791, -10.122809, -10.011677, -9.905101, -9.803152, -9.704887,
      -9.610437, -9.519683, -9.431989, -9.347971, -9.267855, -9.191398, -9.11682, -9.043543, -8.969388, -8.894533,
      -8.819869, -8.746287, -8.673248]),
  }),
  grid: Object.freeze({ gg: 5e-4, cg: 13.9, xi: 1.5 }),
});

/**
 * EL34 from its datasheet: plate current against grid voltage at 250 /
 * 375 / 425 V screens, and plate families at 250 and 360 V screens.
 *   table   ln G at grid / screen voltage u (−0.14 … 0, step 0.005):
 *           smoothed by least squares with a second-difference penalty;
 *           data from u ≈ −0.123, the knees below that extend the foot
 *   ex      how the current scales with the screen, and
 *   kvb     the plate's knee: both from a fit to the same points
 *           (the knee's points at half weight)
 * Against the charts: the 425 V screen curve within 2–10 %, the plate
 * families within ≈ 8 % above 100 mA. Grid current is scaled for a power
 * tube's larger grid (≈ 0.5 mA at +1 V, ≈ 6 mA at +5 V). The table is
 * part of every curve key that uses the tube.
 */
export const TUBE_EL34 = Object.freeze({
  ex: 1.268, kvb: 28.5,
  table: Object.freeze({
    u: Object.freeze([-0.14, -0.135, -0.13, -0.125, -0.12, -0.115, -0.11, -0.105, -0.1, -0.095, -0.09, -0.085, -0.08, -0.075,
      -0.07, -0.065, -0.06, -0.055, -0.05, -0.045, -0.04, -0.035, -0.03, -0.025, -0.02, -0.015, -0.01, -0.005, 0]),
    lnG: Object.freeze([-15.329029, -14.903279, -14.477529, -14.051779, -13.62603, -13.202197, -12.791274, -12.404644,
      -12.053848, -11.743767, -11.465383, -11.207896, -10.965293, -10.743031, -10.530313, -10.323862, -10.127135,
      -9.950995, -9.782338, -9.61558, -9.460031, -9.324832, -9.201763, -9.088932, -8.986053, -8.889347, -8.799837,
      -8.71752, -8.6388]),
  }),
  grid: Object.freeze({ gg: 5e-4, cg: 13.9, xi: 1.5 }),
});

/**
 * EL84 from its datasheet (Philips 1955/57): plate current against grid
 * voltage at a 250 V plate with 250 / 210 V screens, and plate families
 * at 250 and 300 V screens.
 *   table   ln G at grid / screen voltage u (−0.08 … 0, step 0.0025):
 *           smoothed as the EL34's (penalty λ 30); data from u ≈ −0.068
 *   ex, kvb from a fit to the same points (the knee's at half weight)
 *   plate   the knee from the 250 V screen family (its 0, −2, −4 V curves,
 *           against their own current at 250 V) below 200 V; atan(Ep / kvb)
 *           from 200 V, where the grid table was fitted. Sharper than atan's:
 *           at 20 / 40 / 60 V, 0.66 / 0.80 / 0.86 of the current at 250 V
 *           (atan 0.46 / 0.69 / 0.80)
 * Against the charts: the transfer curves within ≈ 2 % rms above 30 mA,
 * the 300 V plate family within ≈ 6 % from 150 V; the class A table points
 * within +2 to +4 %. Below 100 V the knee follows the 250 V family (mean
 * −1 %; atan −13 %) and runs above the 300 V family (+16 %; atan +2 %):
 * the two charts disagree there, and the push-pull sheet sides with the
 * 250 V one. In push-pull (two at 300 V, 8k, 130 Ω, sheet J), 17 W on the
 * sheet's 9.9 V rms drive within ≈ 1 %, its screens ≈ 27 % high (atan's
 * knee: 20 % more drive, screens 76 % high). Grid current as the EL34's
 * (an estimate).
 */
export const TUBE_EL84 = Object.freeze({
  ex: 1.145, kvb: 25.3,
  table: Object.freeze({
    u: Object.freeze([-0.08, -0.0775, -0.075, -0.0725, -0.07, -0.0675, -0.065, -0.0625, -0.06, -0.0575, -0.055, -0.0525,
      -0.05, -0.0475, -0.045, -0.0425, -0.04, -0.0375, -0.035, -0.0325, -0.03, -0.0275, -0.025, -0.0225,
      -0.02, -0.0175, -0.015, -0.0125, -0.01, -0.0075, -0.005, -0.0025, 0]),
    lnG: Object.freeze([-15.602589, -15.273107, -14.943626, -14.614145, -14.284663, -13.955182, -13.6257, -13.296219,
      -12.966738, -12.637608, -12.310172, -11.987051, -11.671644, -11.36784, -11.078965, -10.808724,
      -10.559651, -10.332223, -10.124221, -9.934471, -9.762546, -9.607911, -9.468826, -9.342375,
      -9.226609, -9.120715, -9.022793, -8.930762, -8.844521, -8.763165, -8.684753, -8.608887,
      -8.53446]),
  }),
  plate: Object.freeze({
    ep: Object.freeze([0, 20, 25, 30, 40, 50, 60, 70, 80, 100, 125, 150, 200, 250, 300, 400, 600, 1000, 2000]),
    p: Object.freeze([0, 0.964658, 1.03941, 1.095425, 1.172073, 1.225606, 1.263081, 1.29234, 1.315276, 1.350353,
      1.381723, 1.405654, 1.444965, 1.46994, 1.486662, 1.50763, 1.528655, 1.545502, 1.558147]),
  }),
  grid: TUBE_EL34.grid,
});

/**
 * 6V6GT from its datasheet (GE ET-T914, 3-55): plate current against grid
 * voltage at a 250 V plate with 250 / 200 / 150 / 100 V screens, and plate
 * families at a 250 V screen (grids +15 … −30 V) and at grid 0 V with those
 * four screens.
 *   table   ln G at grid / screen voltage u (−0.14 … +0.06, step 0.005):
 *           smoothed as the EL34's (penalty λ 30); data from u ≈ −0.134, the
 *           positive end from the +5 … +15 V curves
 *   ex, kvb from a fit to the same points (the knee's at half weight)
 *   plate   the knee: page 3's 0 / −2.5 / −5 V curves below 200 V, atan(Ep / kvb)
 *           from 200 V up (planning/tone-stack/datasheet-fits/6v6/plate_G.json);
 *           sharper than atan below 40 V, lower from 50 V. Chosen by ear over
 *           atan's knee on the whole 5E3 (TD-8); atan meets GE's class AB1 rows
 *           a little closer (14 W on 38.4 V of drive, the table 40.4, GE 38)
 * Against the charts: the transfer curves within 1 % rms above 30 mA, the
 * plate families within 2 % from 150 V; the table's class A and class AB1
 * idle points within −3 to +7 % (285 V, −19 V: 35.5 mA, table 35), its
 * transconductance within −3 to +4 %. Screens near 300 V are beyond the
 * charts: the triode connection (screen tied to the plate, up to 460 V)
 * agrees within +0.7 % mean (4.3 % rms) above 20 mA. The positive grids'
 * knees move up with their current (+15 V turns near 45 V); this form draws
 * one knee for every current. Grid current: the +5 / +10 / +15 V curves
 * with the plate near its knee (≈ 30 V), where a conducting grid goes
 * positive (3.8 / 9.3 / 15.7 mA against the chart's ≈ 3.7 / 10 / 15); with
 * the plate above 100 V they read 3.0 / 7.5 / 11.2, and 2–3 × more with the
 * plate bottomed. Its softness near 0 V is the EL34's (not charted).
 */
export const TUBE_6V6GT = Object.freeze({
  ex: 1.284, kvb: 14,
  table: Object.freeze({
    u: Object.freeze([-0.14, -0.135, -0.13, -0.125, -0.12, -0.115, -0.11, -0.105, -0.1, -0.095, -0.09, -0.085, -0.08, -0.075,
      -0.07, -0.065, -0.06, -0.055, -0.05, -0.045, -0.04, -0.035, -0.03, -0.025, -0.02, -0.015, -0.01, -0.005, 0, 0.005,
      0.01, 0.015, 0.02, 0.025, 0.03, 0.035, 0.04, 0.045, 0.05, 0.055, 0.06]),
    lnG: Object.freeze([-14.197141, -13.940989, -13.684837, -13.428686, -13.173504, -12.924807, -12.683964, -12.453083,
      -12.232072, -12.016284, -11.809695, -11.615139, -11.432896, -11.264457, -11.110641, -10.971523, -10.841827,
      -10.718376, -10.600585, -10.488798, -10.382144, -10.280675, -10.183483, -10.090629, -10.001874, -9.918114,
      -9.839576, -9.767526, -9.699943, -9.634864, -9.572131, -9.511584, -9.453063, -9.396409, -9.341568, -9.288482,
      -9.237097, -9.187356, -9.13885, -9.091165, -9.043892]),
  }),
  plate: Object.freeze({
    ep: Object.freeze([0, 15, 20, 25, 30, 40, 50, 60, 70, 80, 100, 125, 150, 200, 250, 300, 400, 600, 1000, 2000]),
    p: Object.freeze([0, 1.053476, 1.100608, 1.146735, 1.210267, 1.270284, 1.29418, 1.308705, 1.324045, 1.342549,
      1.377777, 1.414491, 1.444976, 1.50091, 1.514855, 1.524163, 1.535811, 1.547467, 1.556797, 1.563796]),
  }),
  grid: Object.freeze({ gg: 4.75e-4, cg: 13.9, xi: 1.292 }),
});

/** ln(1 + e^z), without overflow. */
const softplus = (z) => (z > 0 ? z + Math.log1p(Math.exp(-z)) : Math.log1p(Math.exp(z)));

export function triodeCurrent(t, eg, ep) {
  if (!(ep > 0)) return 0;
  const e1 = (ep / t.kp) * softplus(t.kp * (1 / t.mu + eg / Math.sqrt(t.kvb + ep * ep)));
  return e1 > 0 ? (2 * e1 ** t.ex) / t.kg1 : 0;
}

export function pentodeCurrent(t, eg1, eg2, ep) {
  if (!(ep > 0)) return 0;
  if (t.table) return tableG(t.table, eg1 / eg2) * eg2 ** t.ex * plateTerm(t, ep);
  const e1 = (eg2 / t.kp) * softplus(t.kp * (1 / t.mu + eg1 / eg2));
  return ((2 * e1 ** t.ex) / t.kg1) * plateTerm(t, ep);
}

const PLATE_CURVES = new WeakMap();

/**
 * A pentode's plate term P(Ep): atan(Ep / kvb), or its `plate` table
 * ({ ep, p }: P at plate volts, through the knots as a monotone cubic, held
 * at its ends), which draws the datasheet's knee.
 */
function plateTerm(t, ep) {
  if (!t.plate) return Math.atan(ep / t.kvb);
  let c = PLATE_CURVES.get(t.plate);
  if (!c) { c = monotoneCubic(t.plate.ep, t.plate.p); PLATE_CURVES.set(t.plate, c); }
  return c.f(ep);
}

const TABLE_SLOPES = new WeakMap();

/**
 * A datasheet pentode's G(u) (see the header), u the grid / screen voltage:
 * ln G through the table's knots as a monotone cubic spline, so
 * the current's slope is continuous. Below the first knot ln G goes on at
 * its end slope (an exponential tail toward cutoff); above the last (a
 * positive grid), G goes on at its end slope.
 */
function tableG(tb, u) {
  const X = tb.u, Y = tb.lnG, n = X.length;
  let d = TABLE_SLOPES.get(tb);
  if (!d) {
    const del = new Float64Array(n - 1);
    for (let i = 0; i < n - 1; i++) del[i] = (Y[i + 1] - Y[i]) / (X[i + 1] - X[i]);
    d = new Float64Array(n);
    d[0] = del[0];
    d[n - 1] = del[n - 2];
    for (let i = 1; i < n - 1; i++) {
      if (del[i - 1] * del[i] <= 0) continue;
      const h0 = X[i] - X[i - 1], h1 = X[i + 1] - X[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
      d[i] = (w1 + w2) / (w1 / del[i - 1] + w2 / del[i]);
    }
    TABLE_SLOPES.set(tb, d);
  }
  if (u <= X[0]) return Math.exp(Y[0] + d[0] * (u - X[0]));
  if (u >= X[n - 1]) return Math.exp(Y[n - 1]) * (1 + d[n - 1] * (u - X[n - 1]));
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (X[m] <= u) lo = m; else hi = m; }
  const h = X[lo + 1] - X[lo], s = (u - X[lo]) / h, s2 = s * s, s3 = s2 * s;
  return Math.exp((2 * s3 - 3 * s2 + 1) * Y[lo] + (s3 - 2 * s2 + s) * h * d[lo] + (-2 * s3 + 3 * s2) * Y[lo + 1] + (s3 - s2) * h * d[lo + 1]);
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
 * A push-pull side's current (A, all its tubes; `pentodeSide`) at grid
 * voltage eg1, its plate at B+: with a screen resistor, the screen sits at
 * screenV at idle and moves by its resistor's drop, rScreen ·
 * screenRatio · (each tube's current less its idle one), solved.
 */
export function sideCurrent(side, eg1) {
  const t = side.tube, n = side.count, b = side.bPlus;
  const k = ((side.rScreen ?? 0) * (side.screenRatio ?? 0)) / n;
  if (!k) return n * pentodeCurrent(t, eg1, side.screenV, b);
  const i0 = n * pentodeCurrent(t, side.bias, side.screenV, b);
  const top = n * pentodeCurrent(t, eg1, side.screenV + k * i0, b);
  return solveIncreasing((i) => i - n * pentodeCurrent(t, eg1, Math.max(1e-6, side.screenV + k * (i0 - i)), b), 0, top);
}

/** Grid voltage of a pentode side for an idle current (A per tube), plate at B+. */
export function pentodeBiasFor(tube, { bPlus, screenV }, idleA) {
  return solveIncreasing((v) => pentodeCurrent(tube, v, screenV, bPlus) - idleA, -screenV, 0);
}

/**
 * Cathode volts of `tubes` pentodes sharing one cathode resistor `rk`, grids
 * at ground: each draws its plate current plus `screenRatio` of it for its
 * screen, with its plate and screen at bPlus and screenV (to ground) less
 * the cathode's rise.
 */
export function pentodeCathodeBias(tube, { bPlus, screenV, rk, tubes, screenRatio }) {
  const ik = (vk) => tubes * (1 + screenRatio) * pentodeCurrent(tube, -vk, screenV - vk, bPlus - vk);
  return solveIncreasing((vk) => vk - rk * ik(vk), 0, screenV);
}

/**
 * A push-pull side's plate knee (`pentodePlate`): `ratio(V)`, the plate
 * term g at a swing V (|V| < B+) against its value at B+; and `vFull`, the
 * plate swing at full power on the rated load, where an unclipped swing
 * `uFull` (one side at grid 0 V, the other at twice its bias, on a quarter
 * of raa) meets the knee: V = uFull·g(B+ − V).
 */
export function pentodeKnee(side) {
  const t = side.tube, b = side.bPlus, top = plateTerm(t, b);
  const ratio = (v) => plateTerm(t, b - Math.abs(v)) / top;
  const current = (eg1) => sideCurrent(side, eg1);
  const uFull = ((current(0) - current(2 * side.bias)) * side.raa) / 4;
  const vFull = solveIncreasing((v) => v - uFull * ratio(v), 0, b);
  return { ratio, uFull, vFull };
}

/**
 * The `pentodePlate` curve, explicit in the plate swing: each V in
 * (−B+, B+) comes from the unclipped swing u = V / g, so no solve per
 * point. Its `pos` / `neg`: the input at 1 dB of compression.
 */
function plateCurve(c) {
  const { ratio, uFull, vFull } = pentodeKnee(c.side);
  const b = c.side.bPlus, s = c.load * vFull, N = SWEEP_POINTS;
  const X = new Float64Array(N), Y = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    const v = b * (-1 + SWEEP_EDGE + (k * 2 * (1 - SWEEP_EDGE)) / (N - 1));
    X[k] = v / ratio(v) / s;
    Y[k] = v / s;
  }
  const curve = monotoneCubic(X, Y);
  const g1dB = 10 ** (-1 / 20);
  const vKnee = solveIncreasing((v) => g1dB - ratio(v), 0, b);
  const knee = vKnee / ratio(vKnee) / s;
  return { f: curve.f, df: curve.df, hi: b / s, lo: -b / s, pos: knee, neg: knee, uFull, vFull };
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
    const full = point(-c.bias).i, { vFull } = pentodeKnee(c);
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
