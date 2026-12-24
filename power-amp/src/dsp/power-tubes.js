/**
 * The lab's power tubes: plate and screen current with their slopes, for one tube, volts to the
 * cathode, in A. The laws are fitted to the datasheets' plate, screen and triode charts
 * (power-tube-data.js); the sheets' power, distortion and full-signal currents check them
 * (tests/power-amp/datasheets.test.js).
 *
 *   i  = G(u)·Eg2^ex,  u = (Eg1 + (Ep − eref) / mua) / Eg2     what the grids and the plate's field draw
 *   W  = a·e^(−x) + (1 − a)·e^(−x / b),  x = Ep / (ek·(i / 0.1 A)^eq)     the share the plate leaves near its knee
 *   T  = d0·e^(−i / di)·(1 − e^(−(Ep / p1)²)) / (1 + (Ep / p2)^pq)     what the plate gives back to the
 *        screen at low current, some 10 to 120 V up: the dip in the sheets' curves
 *   Ip = i·(1 − W − T)
 *   Is = i·(r0·(i / 0.1 A)^ri·(2 / (1 + Ep / Eg2))^rb + rd·W + st·T)
 *
 * The corners at 0 plate and 0 screen volts are rounded, so a Newton solve doesn't cycle on them.
 */

import { LAWS } from "./power-tube-data.js";

/** Rounding of the corner at 0 plate volts (V²) and 0 screen volts. */
const PLATE_EDGE = 0.25;
const SCREEN_EDGE = 1;
/** The knee's scale stops moving under this ln G (no current to speak of) and over this u (past every sheet). */
export const KNEE_LOW = -25;
export const KNEE_HIGH = 0.35;
/** The knee's scale takes the screen as √(Eg2² + this²): it levels off near nothing. */
export const KNEE_FLOOR = 4;

/** Slopes of the monotone cubic through ln G's knots, and ln G at `KNEE_HIGH`. */
function prepare(law) {
  const { u: X, lnG: Y } = law.table, n = X.length, slopes = new Float64Array(n);
  const secant = (i) => (Y[i + 1] - Y[i]) / (X[i + 1] - X[i]);
  slopes[0] = secant(0);
  slopes[n - 1] = secant(n - 2);
  for (let i = 1; i < n - 1; i++) {
    const a = secant(i - 1), b = secant(i);
    if (a * b <= 0) continue;
    const h0 = X[i] - X[i - 1], h1 = X[i + 1] - X[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
    slopes[i] = (w1 + w2) / (w1 / a + w2 / b);
  }
  const tube = { ...law, table: { ...law.table, slopes } };
  const o = [0, 0];
  lnG(tube.table, KNEE_HIGH, o);
  tube.kneeTop = o[0];
  return Object.freeze(tube);
}

/** ln G and its slope at u: past the last knots, a straight line in ln G below and in G above. */
export function lnG({ u: X, lnG: Y, slopes: d }, u, o) {
  const n = X.length;
  if (u <= X[0]) { o[0] = Y[0] + d[0] * (u - X[0]); o[1] = d[0]; return; }
  if (u >= X[n - 1]) {
    const a = 1 + d[n - 1] * (u - X[n - 1]);
    o[0] = Y[n - 1] + Math.log(a);
    o[1] = d[n - 1] / a;
    return;
  }
  const k = Math.min(n - 2, Math.floor(((u - X[0]) * (n - 1)) / (X[n - 1] - X[0])));   // evenly spaced knots
  const w = X[k + 1] - X[k], s = (u - X[k]) / w, s2 = s * s, s3 = s2 * s;
  o[0] = (2 * s3 - 3 * s2 + 1) * Y[k] + (s3 - 2 * s2 + s) * w * d[k] + (3 * s2 - 2 * s3) * Y[k + 1] + (s3 - s2) * w * d[k + 1];
  o[1] = ((6 * s2 - 6 * s) * (Y[k] - Y[k + 1])) / w + (3 * s2 - 4 * s + 1) * d[k] + (3 * s2 - 2 * s) * d[k + 1];
}

export const POWER_TUBES = Object.freeze(Object.fromEntries(Object.entries(LAWS).map(([id, law]) => [id, prepare(law)])));

const g = [0, 0];

/**
 * @param {object} t  one of `POWER_TUBES`
 * @param {Float64Array} o  o[0..3]: Ip and its slopes against Eg1, Eg2, Ep; o[4..7]: the same for Is
 */
export function pentode(t, eg1, eg2, ep, o) {
  const hs = Math.sqrt(eg2 * eg2 + SCREEN_EDGE), hp = Math.sqrt(ep * ep + PLATE_EDGE);
  const vs = eg2 > 0 ? 0.5 * (eg2 + hs) : (0.5 * SCREEN_EDGE) / (hs - eg2), dvs = vs / hs;
  const vp = ep > 0 ? 0.5 * (ep + hp) : (0.5 * PLATE_EDGE) / (hp - ep), dvp = vp / hp;

  // i and its slopes.
  const u = (eg1 + (vp - t.eref) / t.mua) / vs;
  lnG(t.table, u, g);
  const G = Math.exp(Math.max(-80, g[0])), dG = G * g[1], S = vs ** t.ex;
  const i = G * S, ig = (dG * S) / vs, is = (dvs * (i * t.ex - dG * S * u)) / vs, ip = (dvp * ig) / t.mua;

  // x = vp·z: how far up its knee the plate is.
  const held = g[0] < KNEE_LOW || g[0] > t.kneeTop;
  const level = Math.min(t.kneeTop, Math.max(KNEE_LOW, g[0])), vs2 = vs * vs + KNEE_FLOOR * KNEE_FLOOR;
  const z = (Math.exp(-t.eq * level) * (10 * Math.sqrt(vs2) ** t.ex) ** -t.eq) / t.ek;
  const zu = held ? 0 : -t.eq * g[1] * z, zg = zu / vs, zs = dvs * ((-t.eq * t.ex * z * vs) / vs2 - (zu * u) / vs);
  const x = vp * z, xg = vp * zg, xs = vp * zs, xp = dvp * (z + (vp * zg) / t.mua);
  const fast = t.a * Math.exp(-x), slow = (1 - t.a) * Math.exp(-x / t.b), W = fast + slow, dW = -fast - slow / t.b;

  // The dip.
  const D = t.d0 * Math.exp(-i / t.di), rise = Math.exp(-((vp / t.p1) ** 2)), q = (vp / t.p2) ** t.pq;
  const bump = (1 - rise) / (1 + q), dBump = ((2 * vp * rise) / (t.p1 * t.p1) - (bump * t.pq * q) / vp) / (1 + q);
  const T = D * bump, Ti = -T / t.di, Tp = dvp * D * dBump;

  // The screen's own share.
  const y = 1 / (1 + vp / vs), own = t.r0 * 0.1 * (i / 0.1) ** (1 + t.ri), share = (2 * y) ** t.rb;
  const dOwn = i > 0 ? ((1 + t.ri) * own) / i : 0, dShare = (t.rb * share) / y;

  const plate = 1 - W - T, screen = dOwn * share + t.rd * W + t.st * T;
  const put = (at, di, dx, dt) => {
    const w = dW * dx, b = Ti * di + dt;
    o[at] = di * plate - i * (w + b);
    o[at + 4] = di * screen + i * (t.rd * w + t.st * b);
  };
  put(1, ig, xg, 0);
  put(2, is, xs, 0);
  put(3, ip, xp, Tp);
  o[0] = i * plate;
  o[4] = own * share + i * (t.rd * W + t.st * T);
  o[6] += (dvs * own * dShare * y * y * vp) / (vs * vs);
  o[7] -= (dvp * own * dShare * y * y) / vs;
}

/**
 * A Newton step's new plate volts, held to the side of the knee it came from: one thrown below
 * 0 V stops in its knee, one coming back up stops there too.
 */
export function limitPlate(old, next) {
  if (old > 0 && next < 0) return old > 48 ? 12 : old > 2 ? 0.25 * old : next;
  return old < 0 && next > 12 ? 12 : next;
}

/** The same for the screen, which drops to a third at most. */
export const limitScreen = (old, next) => (old > 3 && next < old / 3 ? old / 3 : next);
