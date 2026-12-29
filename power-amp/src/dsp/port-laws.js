/**
 * The tubes as ports of the stage's circuit: every current with its slopes. Power tubes by
 * lab/dsp/power-tubes.js; the inverter's triodes and every grid by the labs' fits (lab/dsp/tubes.js), the
 * corner at 0 plate volts rounded as the power tubes' is.
 */

import { TUBE_EL34, TUBE_6L6GC, TUBE_EL84, TUBE_6V6GT } from "../../../src/lab/dsp/tubes.js";
import { limitPlate, limitScreen } from "../../../src/lab/dsp/power-tubes.js";

/** Grid current's law, by power tube. */
export const POWER_GRIDS = Object.freeze({ EL34: TUBE_EL34.grid, "6L6GC": TUBE_6L6GC.grid, 5881: TUBE_6L6GC.grid, EL84: TUBE_EL84.grid, "6V6GT": TUBE_6V6GT.grid, "6V6S": TUBE_6V6GT.grid });

const EDGE = 0.25;
export const softplus = (z) => (z > 0 ? z + Math.log1p(Math.exp(-z)) : Math.log1p(Math.exp(z)));
const sigmoid = (z) => 1 / (1 + Math.exp(-z));

/** o[0..1]: grid current and its slope at `v` to the cathode. */
export function gridLaw(g, v, o) {
  const s = softplus(g.cg * v) / g.cg, p = g.gg * s ** (g.xi - 1);
  o[0] = p * s;
  o[1] = p * g.xi * sigmoid(g.cg * v);
}

/** o[0..2]: plate current and its slopes against the grid and the plate. */
export function triodeLaw(t, vg, vp, o) {
  const h = Math.sqrt(vp * vp + EDGE), v = vp > 0 ? 0.5 * (vp + h) : (0.5 * EDGE) / (h - vp), dv = v / h;
  const q = 1 / Math.sqrt(t.kvb + v * v), z = t.kp * (1 / t.mu + vg * q), s = softplus(z), e = (v / t.kp) * s, w = sigmoid(z);
  const p = (2 / t.kg1) * e ** (t.ex - 1), d = p * t.ex;
  o[0] = p * e;
  o[1] = d * v * w * q;
  o[2] = dv * d * (s / t.kp - v * w * vg * v * q * q * q);
}

/** A port's kind: how a Newton step on it is held (`limitPort`). */
export const GRID = 0, SCREEN = 1, PLATE = 2;
/** A Newton step's new volts for a port. A grid coming into conduction stops at 1 V. */
export function limitPort(kind, old, next) {
  if (kind === PLATE) return limitPlate(old, next);
  if (kind === SCREEN) return limitScreen(old, next);
  return old < 0.5 && next > 1 ? 1 : next;
}
