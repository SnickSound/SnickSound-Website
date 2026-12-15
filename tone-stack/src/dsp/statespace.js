/**
 * Minimal state-space model of a passive R/C network (capacitor voltages as
 * physical states) and its trapezoidal discretization (AudioWorklet-safe,
 * preallocated, no DOM access).
 *
 * Continuous reduction (capacitor-port method, K capacitors):
 *   C_k · dv_k/dt = j_k(v, u)  ⇒  dv/dt = A·v + B·u,  y = Cy·v + Dy·u
 *   obtained via K + 1 solves of the factored resistive MNA system.
 *
 * Trapezoidal discretization (h = T/2 = 1 / (2·fs)):
 *   x[n] = Ad·x[n−1] + Bd·(u[n−1] + u[n]),   y[n] = Cy·x[n] + Dy·u[n]
 *   Ad = (I − hA)⁻¹ (I + hA),   Bd = (I − hA)⁻¹ h·B
 * Matches the bilinear transform of H(s) while preserving capacitor voltages
 * across knob/part updates (spec §4.B).
 */

import { luFactor, luSolve } from "./linalg.js";

export class StateSpaceModel {
  /** @param {import('./mna.js').Circuit} circuit */
  constructor(circuit) {
    this.circuit = circuit;
    const n = circuit.nodeCount;
    const k = circuit.order;
    const m = n + k;
    this.order = k;

    // Augmented resistive MNA system (node voltages + capacitor-source currents).
    this._m = m;
    this._aug = new Float64Array(m * m);
    this._piv = new Int32Array(m);
    this._rhs = new Float64Array(m);
    this._sol = new Float64Array(m);

    this.A = new Float64Array(k * k);
    this.B = new Float64Array(k);
    this.Cy = new Float64Array(k);
    this.Dy = 0;

    this.Ad = new Float64Array(k * k);
    this.Bd = new Float64Array(k);
    this.fs = 0;

    this._mk = new Float64Array(k * k);
    this._pivK = new Int32Array(k);
    this._colIn = new Float64Array(k);
    this._colOut = new Float64Array(k);

    this.x = new Float64Array(k);
    this._xNext = new Float64Array(k);
    this._uPrev = 0;

    this._fromAd = new Float64Array(k * k);
    this._fromBd = new Float64Array(k);
    this._fromCy = new Float64Array(k);
    this._fromDy = 0;
    this._toAd = new Float64Array(k * k);
    this._toBd = new Float64Array(k);
    this._toCy = new Float64Array(k);
    this._toDy = 0;
    this._dAd = new Float64Array(k * k);
    this._dBd = new Float64Array(k);
    this._dCy = new Float64Array(k);
    this._dDy = 0;
    this._rampLeft = 0;
  }

  /**
   * Recompute A, B, Cy, Dy from the circuit's current element values.
   * @returns {boolean} false if the resistive network is singular
   */
  update() {
    const c = this.circuit;
    const n = c.nodeCount;
    const k = c.order;
    const m = this._m;
    const aug = this._aug;
    aug.fill(0);
    c.stampConductance(aug, m);

    // Capacitor k → ideal voltage source between its nodes; unknown n + k is
    // the current leaving node a through the source (= capacitor current).
    for (let i = 0; i < k; i++) {
      const a = c.capacitorA[i], b = c.capacitorB[i], col = n + i;
      if (a > 0) { aug[(a - 1) * m + col] += 1; aug[col * m + (a - 1)] += 1; }
      if (b > 0) { aug[(b - 1) * m + col] -= 1; aug[col * m + (b - 1)] -= 1; }
    }
    if (!luFactor(aug, m, this._piv)) return false;

    const rhs = this._rhs, sol = this._sol, out = c.output - 1;
    // Columns of A and Cy: response to a unit voltage on capacitor j.
    for (let j = 0; j < k; j++) {
      rhs.fill(0);
      rhs[n + j] = 1;
      luSolve(aug, m, this._piv, rhs, sol);
      for (let i = 0; i < k; i++) this.A[i * k + j] = sol[n + i] / c.capacitance[i];
      this.Cy[j] = sol[out];
    }
    // B and Dy: response to u = 1 (Norton injection 1/R_src at the input).
    rhs.fill(0);
    rhs[c.input - 1] = 1 / c.sourceResistance;
    luSolve(aug, m, this._piv, rhs, sol);
    for (let i = 0; i < k; i++) this.B[i] = sol[n + i] / c.capacitance[i];
    this.Dy = sol[out];
    return true;
  }

  /**
   * Trapezoidal discretization at sample rate fs. Call after `update`.
   * @returns {boolean} false if (I − hA) is singular
   */
  discretize(fs) {
    const k = this.order;
    const h = 1 / (2 * fs);
    const mk = this._mk, A = this.A;
    for (let i = 0; i < k * k; i++) mk[i] = -h * A[i];
    for (let i = 0; i < k; i++) mk[i * k + i] += 1;
    if (!luFactor(mk, k, this._pivK)) return false;

    const colIn = this._colIn, colOut = this._colOut;
    for (let j = 0; j < k; j++) {
      for (let i = 0; i < k; i++) colIn[i] = h * A[i * k + j] + (i === j ? 1 : 0);
      luSolve(mk, k, this._pivK, colIn, colOut);
      for (let i = 0; i < k; i++) this.Ad[i * k + j] = colOut[i];
    }
    for (let i = 0; i < k; i++) colIn[i] = h * this.B[i];
    luSolve(mk, k, this._pivK, colIn, this.Bd);
    this.fs = fs;
    this._rampLeft = 0;   // explicitly set matrices end any ramp in progress
    return true;
  }

  reset() {
    this.x.fill(0);
    this._uPrev = 0;
  }

  /** Save current discrete matrices before a rebuild for `beginRamp`. */
  snapshot() {
    this._fromAd.set(this.Ad);
    this._fromBd.set(this.Bd);
    this._fromCy.set(this.Cy);
    this._fromDy = this.Dy;
  }

  restoreSnapshot() {
    this.Ad.set(this._fromAd);
    this.Bd.set(this._fromBd);
    this.Cy.set(this._fromCy);
    this.Dy = this._fromDy;
  }

  /**
   * Linearly ramp discrete matrices from the saved snapshot to the new target
   * over `samples` samples to eliminate control-rate zipper noise on Cy/Dy.
   */
  beginRamp(samples) {
    const k = this.order, inv = 1 / samples;
    for (let i = 0; i < k * k; i++) {
      this._toAd[i] = this.Ad[i];
      this._dAd[i] = (this.Ad[i] - this._fromAd[i]) * inv;
    }
    for (let i = 0; i < k; i++) {
      this._toBd[i] = this.Bd[i];
      this._dBd[i] = (this.Bd[i] - this._fromBd[i]) * inv;
      this._toCy[i] = this.Cy[i];
      this._dCy[i] = (this.Cy[i] - this._fromCy[i]) * inv;
    }
    this._toDy = this.Dy;
    this._dDy = (this.Dy - this._fromDy) * inv;
    this.restoreSnapshot();
    this._rampLeft = samples;
  }

  process(input, output, start = 0, end = input.length) {
    if (this._rampLeft > 0) {
      const stop = Math.min(end, start + this._rampLeft);
      this._processRamp(input, output, start, stop);
      start = stop;
    }
    if (start < end) this._processStatic(input, output, start, end);
  }

  _processRamp(input, output, start, end) {
    const k = this.order, Ad = this.Ad, Bd = this.Bd, Cy = this.Cy;
    const dAd = this._dAd, dBd = this._dBd, dCy = this._dCy, dDy = this._dDy;
    const x = this.x, xn = this._xNext;
    let uPrev = this._uPrev, Dy = this.Dy;
    for (let s = start; s < end; s++) {
      for (let i = 0; i < k * k; i++) Ad[i] += dAd[i];
      for (let i = 0; i < k; i++) { Bd[i] += dBd[i]; Cy[i] += dCy[i]; }
      Dy += dDy;
      const u = input[s];
      const us = uPrev + u;
      let y = Dy * u;
      for (let i = 0; i < k; i++) {
        let acc = Bd[i] * us;
        const row = i * k;
        for (let j = 0; j < k; j++) acc += Ad[row + j] * x[j];
        xn[i] = acc;
        y += Cy[i] * acc;
      }
      for (let i = 0; i < k; i++) x[i] = xn[i];
      output[s] = y;
      uPrev = u;
    }
    this._uPrev = uPrev;
    this.Dy = Dy;
    this._rampLeft -= end - start;
    if (this._rampLeft <= 0) {
      // Land exactly on the target (no accumulated rounding).
      this._rampLeft = 0;
      this.Ad.set(this._toAd);
      this.Bd.set(this._toBd);
      this.Cy.set(this._toCy);
      this.Dy = this._toDy;
    }
  }

  _processStatic(input, output, start, end) {
    const k = this.order, Ad = this.Ad, Bd = this.Bd, Cy = this.Cy, Dy = this.Dy;
    const x = this.x, xn = this._xNext;
    let uPrev = this._uPrev;
    for (let s = start; s < end; s++) {
      const u = input[s];
      const us = uPrev + u;
      let y = Dy * u;
      for (let i = 0; i < k; i++) {
        let acc = Bd[i] * us;
        const row = i * k;
        for (let j = 0; j < k; j++) acc += Ad[row + j] * x[j];
        xn[i] = acc;
        y += Cy[i] * acc;
      }
      for (let i = 0; i < k; i++) x[i] = xn[i];
      output[s] = y;
      uPrev = u;
    }
    this._uPrev = uPrev;
  }
}
