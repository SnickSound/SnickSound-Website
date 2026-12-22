/**
 * A network whose output drives a tube's grid that conducts (AudioWorklet-safe):
 * the grid current is a load on the output node, solved with the network at each
 * sample. So the drop across every resistor on its way, a grid stopper included,
 * and the charge it leaves on every capacitor (grid blocking) are the
 * network's own, at any knob position and part value.
 *
 * `GridLoadedModel` is a `StateSpaceModel` with a second input, the current i
 * out of the output node:
 *   dv/dt = A·v + B·u + E·i,   y = Cy·v + Dy·u + F·i
 * Trapezoidal as the rest, so at each sample y = open − r·i(y): `open` is the
 * output with no current in this sample, r = −(Cy·Ed + F) the network's
 * resistance over one sample. i(y) only rises, so there is one solution: Newton
 * on a table of i. Without a load, or below conduction, it is the linear model.
 *
 * The load is a triode's curve data (`tubeCurve`'s, `kind: "triode"`), its grid
 * current read along its AC load line: an unbypassed cathode follows the grid, a
 * bypassed one stays at its bias (its drift under drive is left out).
 */

import { StateSpaceModel } from "./statespace.js";
import { luSolve } from "./linalg.js";
import { gridCurrent, triodeBias, triodeCurrent, solveIncreasing } from "./tubes.js";
import { installedTable, installTubeTables } from "./snapshot-chain.js";

const TABLE_SIZE = 4096;
/** The table starts this far (V, grid to cathode) below conduction: under 1e-12 A there. */
const TAIL_V = 1;
/** And ends this far (grid volts) above it; its last slope goes on. */
const SPAN_V = 40;
/** Grid-to-cathode volts between the points solved for the table. */
const SWEEP_V = 0.02;
const MAX_STEPS = 16;

/** The table's name in the tube data (`installTubeTables`). */
export const gridLoadKey = (curve) => `grid|${JSON.stringify({ ...curve, rSource: 0 })}`;

/** Grid current (A) against grid volts from rest, evenly spaced: { y: currents, m: [first volts, spacing] }. */
export function gridLoadTable({ tube, bPlus, rPlate, rLoad, rk, bypassed }) {
  const { i0, vk0, vp0 } = triodeBias({ tube, bPlus, rPlate, rk });
  const rac = Number.isFinite(rLoad) ? (rPlate * rLoad) / (rPlate + rLoad) : rPlate;
  // The grid's volts for a grid-to-cathode voltage: an unbypassed cathode carries the plate's current and the grid's.
  const gridVolts = (vgk) => {
    if (bypassed) return vgk + vk0;
    const ig = gridCurrent(tube.grid, vgk), top = (vp0 + i0 * rac) / (rac + rk);
    const ip = solveIncreasing((i) => i - triodeCurrent(tube, vgk, vp0 - (i - i0) * rac - (i + ig) * rk), 0, top);
    return vgk + (ip + ig) * rk;
  };
  const lo = gridVolts(-TAIL_V), step = (gridVolts(0) + SPAN_V - lo) / TABLE_SIZE, y = new Float64Array(TABLE_SIZE + 1);
  for (let i = 0, a = -TAIL_V, va = lo, b = a, vb = va; i <= TABLE_SIZE; i++) {
    const v = lo + i * step;
    while (vb < v) { a = b; va = vb; b += SWEEP_V; vb = gridVolts(b); }
    y[i] = gridCurrent(tube.grid, vb > va ? a + ((v - va) / (vb - va)) * (b - a) : a);
  }
  y[0] = 0;
  return { y, m: Float64Array.of(lo, step) };
}

function tableOf(curve) {
  const key = gridLoadKey(curve);
  if (!installedTable(key)) installTubeTables({ plain: { [key]: gridLoadTable(curve) }, adaa: {} });
  return installedTable(key);
}

export class GridLoadedModel extends StateSpaceModel {
  /** @param {import('./mna.js').Circuit} circuit */
  constructor(circuit) {
    super(circuit);
    const k = this.order;
    this.E = new Float64Array(k);
    this.F = 0;
    this.Ed = new Float64Array(k);
    this._fromEd = new Float64Array(k);
    this._toEd = new Float64Array(k);
    this._dEd = new Float64Array(k);
    this._fromF = 0;
    this._toF = 0;
    this._dF = 0;
    /** Grid current at the last sample (A). */
    this.current = 0;
    this._table = null;
    this._lo = 0;
    this._inv = 0;
  }

  /** The grid's triode (its curve data), or null for no load. */
  setLoad(curve) {
    const t = curve ? tableOf(curve) : null;
    this._table = t && t.y;
    this._lo = t ? t.m[0] : 0;
    this._inv = t ? 1 / t.m[1] : 0;
    this.current = 0;
  }

  update() {
    if (!super.update()) return false;
    // One more solve of the system `super.update` factored: 1 A out of the output node.
    const c = this.circuit, k = this.order, n = c.nodeCount, sol = this._sol, E = this.E;
    this._rhs.fill(0);
    this._rhs[c.output - 1] = -1;
    luSolve(this._aug, this._m, this._piv, this._rhs, sol);
    this.F = sol[c.output - 1];
    if (this._mass) {
      for (let i = 0; i < k; i++) this._colIn[i] = sol[n + i];
      luSolve(this._mass, k, this._pivMass, this._colIn, E);
    } else {
      for (let i = 0; i < k; i++) E[i] = sol[n + i] / c.capacitance[this.states[i]];
    }
    return true;
  }

  discretize(fs) {
    if (!super.discretize(fs)) return false;
    const h = 1 / (2 * fs);
    for (let i = 0; i < this.order; i++) this._colIn[i] = h * this.E[i];
    luSolve(this._mk, this.order, this._pivK, this._colIn, this.Ed);
    return true;
  }

  reset() {
    super.reset();
    this.current = 0;
  }

  snapshot() {
    super.snapshot();
    this._fromEd.set(this.Ed);
    this._fromF = this.F;
  }

  restoreSnapshot() {
    super.restoreSnapshot();
    this.Ed.set(this._fromEd);
    this.F = this._fromF;
  }

  beginRamp(samples) {
    for (let i = 0; i < this.order; i++) {
      this._toEd[i] = this.Ed[i];
      this._dEd[i] = (this.Ed[i] - this._fromEd[i]) / samples;
    }
    this._toF = this.F;
    this._dF = (this.F - this._fromF) / samples;
    super.beginRamp(samples);
  }

  process(input, output, start = 0, end = input.length) {
    if (!this._table) { super.process(input, output, start, end); return; }
    if (this._rampLeft > 0) {
      const stop = Math.min(end, start + this._rampLeft);
      this._processLoaded(input, output, start, stop, true);
      this._rampLeft -= stop - start;
      if (this._rampLeft <= 0) {
        this._rampLeft = 0;
        this.Ad.set(this._toAd); this.Bd.set(this._toBd); this.Cy.set(this._toCy); this.Dy = this._toDy;
        this.Ed.set(this._toEd); this.F = this._toF;
      }
      start = stop;
    }
    if (start < end) this._processLoaded(input, output, start, end, false);
  }

  _processLoaded(input, output, start, end, ramp) {
    const k = this.order, Ad = this.Ad, Bd = this.Bd, Cy = this.Cy, Ed = this.Ed, x = this.x, xn = this._xNext;
    const table = this._table, lo = this._lo, inv = this._inv, last = table.length - 2;
    let uPrev = this._uPrev, cur = this.current, r = -this.F;
    for (let i = 0; i < k; i++) r -= Cy[i] * Ed[i];
    for (let s = start; s < end; s++) {
      if (ramp) {
        const dAd = this._dAd, dBd = this._dBd, dCy = this._dCy, dEd = this._dEd;
        for (let i = 0; i < k * k; i++) Ad[i] += dAd[i];
        this.Dy += this._dDy;
        this.F += this._dF;
        r = -this.F;
        for (let i = 0; i < k; i++) { Bd[i] += dBd[i]; Cy[i] += dCy[i]; Ed[i] += dEd[i]; r -= Cy[i] * Ed[i]; }
      }
      const u = input[s], us = uPrev + u;
      let y = this.Dy * u;
      for (let i = 0; i < k; i++) {
        let acc = Bd[i] * us + Ed[i] * cur;
        const row = i * k;
        for (let j = 0; j < k; j++) acc += Ad[row + j] * x[j];
        xn[i] = acc;
        y += Cy[i] * acc;
      }
      cur = 0;
      if (y > lo) {
        // y + r·i(y) = open: on the table's straight segments, done once a step stays in its segment.
        const open = y;
        for (let it = 0, seg = -1; it < MAX_STEPS; it++) {
          const p = (y - lo) * inv, q = p >= last ? last : p > 0 ? p | 0 : 0;
          if (q === seg) break;
          seg = q;
          const slope = table[q + 1] - table[q];
          // i(y) = table[q] + (p − q)·slope on this segment.
          y = (open - r * (table[q] - (q + lo * inv) * slope)) / (1 + r * slope * inv);
        }
        cur = (open - y) / r;
        if (!(cur > 0)) { cur = 0; y = open; }
        for (let i = 0; i < k; i++) x[i] = xn[i] + Ed[i] * cur;
      } else {
        for (let i = 0; i < k; i++) x[i] = xn[i];
      }
      output[s] = y;
      uPrev = u;
    }
    this._uPrev = uPrev;
    this.current = cur;
  }
}
