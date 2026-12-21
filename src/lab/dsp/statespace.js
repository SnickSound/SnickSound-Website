/**
 * Minimal state-space model of an R/C network, with any transconductances
 * (mna.js), capacitor voltages as physical states, and its trapezoidal
 * discretization (AudioWorklet-safe, preallocated, no DOM access). The
 * resistive solves use LU with partial pivoting, so a non-symmetric G
 * (a transconductance) needs nothing more.
 *
 * Continuous reduction (capacitor-port method, K capacitors):
 *   C_k · dv_k/dt = j_k(v, u)  ⇒  dv/dt = A·v + B·u,  y = Cy·v + Dy·u
 *   obtained via K + 1 solves of the factored resistive MNA system.
 *
 * Capacitor loops (a loop of capacitors only, e.g. a cap across a grid
 * stopper between a cap to ground on each side): the capacitors that close
 * a loop ("links", taken in netlist order) are not states. Each link's
 * voltage is a ± sum of state voltages around its loop, v_L = T·v, and its
 * current C_L·dv_L/dt circulates through those capacitors, which gives
 *   (C + Tᵀ·C_L·T) · dv/dt = j(v, u)
 * with links left open in the resistive solve (their current moves no node
 * voltage). Exact, with one state fewer per loop. Without loops, T is empty
 * and the reduction is the plain one.
 *
 * Trapezoidal discretization (h = T/2 = 1 / (2·fs)):
 *   x[n] = Ad·x[n−1] + Bd·(u[n−1] + u[n]),   y[n] = Cy·x[n] + Dy·u[n]
 *   Ad = (I − hA)⁻¹ (I + hA),   Bd = (I − hA)⁻¹ h·B
 * Matches the bilinear transform of H(s) while preserving capacitor voltages
 * across knob/part updates (spec §4.B).
 */

import { luFactor, luSolve } from "./linalg.js";

/**
 * Split a circuit's capacitors into states (a spanning forest of the
 * capacitor graph, ground included) and links (each closes a loop), in
 * netlist order. `loops[l]` holds, per state, the sign it takes in link l's
 * voltage (0 when not on the loop).
 */
function capacitorForest(circuit) {
  const parent = Int32Array.from({ length: circuit.nodeCount + 1 }, (_, i) => i);
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const states = [], links = [];
  for (let i = 0; i < circuit.capacitance.length; i++) {
    const a = find(circuit.capacitorA[i]), b = find(circuit.capacitorB[i]);
    if (a === b) { links.push(i); continue; }
    parent[a] = b;
    states.push(i);
  }
  const loops = links.map((l) => {
    // Depth-first along state capacitors from the link's node a to its node b;
    // stepping from a cap's node a to its node b adds +v, the other way −v.
    const sign = new Float64Array(states.length);
    const from = circuit.capacitorA[l], to = circuit.capacitorB[l];
    const walk = (node, cameBy) => {
      if (node === to) return true;
      for (let s = 0; s < states.length; s++) {
        if (s === cameBy) continue;
        const ca = circuit.capacitorA[states[s]], cb = circuit.capacitorB[states[s]];
        const next = ca === node ? cb : cb === node ? ca : -1;
        if (next < 0) continue;
        sign[s] = ca === node ? 1 : -1;
        if (walk(next, s)) return true;
        sign[s] = 0;
      }
      return false;
    };
    walk(from, -1);
    return sign;
  });
  return { states, links, loops };
}

export class StateSpaceModel {
  /** @param {import('./mna.js').Circuit} circuit */
  constructor(circuit) {
    this.circuit = circuit;
    const n = circuit.nodeCount;
    const { states, links, loops } = capacitorForest(circuit);
    const k = states.length;
    const m = n + k;
    this.order = k;
    /** Capacitor index of each state, and of each link (with its loop's signs). */
    this.states = Int32Array.from(states);
    this.links = Int32Array.from(links);
    this._loops = loops;
    this._mass = links.length ? new Float64Array(k * k) : null;
    this._pivMass = links.length ? new Int32Array(k) : null;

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
    const k = this.order;
    const m = this._m;
    const aug = this._aug, st = this.states;
    aug.fill(0);
    c.stampConductance(aug, m);

    // State capacitor i → ideal voltage source between its nodes; unknown
    // n + i is the current leaving node a through the source (= capacitor
    // current). Links stay open here.
    for (let i = 0; i < k; i++) {
      const a = c.capacitorA[st[i]], b = c.capacitorB[st[i]], col = n + i;
      if (a > 0) { aug[(a - 1) * m + col] += 1; aug[col * m + (a - 1)] += 1; }
      if (b > 0) { aug[(b - 1) * m + col] -= 1; aug[col * m + (b - 1)] -= 1; }
    }
    if (!luFactor(aug, m, this._piv)) return false;

    const rhs = this._rhs, sol = this._sol, out = c.output - 1;
    const mass = this._mass;
    // Columns of A and Cy: response to a unit voltage on state j (without
    // loops, divided by each capacitance; with loops, the currents j(v) first).
    for (let j = 0; j < k; j++) {
      rhs.fill(0);
      rhs[n + j] = 1;
      luSolve(aug, m, this._piv, rhs, sol);
      if (mass) for (let i = 0; i < k; i++) this.A[i * k + j] = sol[n + i];
      else for (let i = 0; i < k; i++) this.A[i * k + j] = sol[n + i] / c.capacitance[st[i]];
      this.Cy[j] = sol[out];
    }
    // B and Dy: response to u = 1 (Norton injection 1/R_src at the input).
    rhs.fill(0);
    rhs[c.input - 1] = 1 / c.sourceResistance;
    luSolve(aug, m, this._piv, rhs, sol);
    if (mass) for (let i = 0; i < k; i++) this.B[i] = sol[n + i];
    else for (let i = 0; i < k; i++) this.B[i] = sol[n + i] / c.capacitance[st[i]];
    this.Dy = sol[out];
    return mass ? this._solveMass() : true;
  }

  /** With capacitor loops: A ← M⁻¹·A, B ← M⁻¹·B, M = C + Tᵀ·C_L·T. */
  _solveMass() {
    const c = this.circuit, k = this.order, M = this._mass, piv = this._pivMass;
    M.fill(0);
    for (let i = 0; i < k; i++) M[i * k + i] = c.capacitance[this.states[i]];
    for (let l = 0; l < this.links.length; l++) {
      const cl = c.capacitance[this.links[l]], t = this._loops[l];
      for (let i = 0; i < k; i++) {
        if (t[i] === 0) continue;
        for (let j = 0; j < k; j++) M[i * k + j] += cl * t[i] * t[j];
      }
    }
    if (!luFactor(M, k, piv)) return false;
    const colIn = this._colIn, colOut = this._colOut;
    for (let j = 0; j < k; j++) {
      for (let i = 0; i < k; i++) colIn[i] = this.A[i * k + j];
      luSolve(M, k, piv, colIn, colOut);
      for (let i = 0; i < k; i++) this.A[i * k + j] = colOut[i];
    }
    colIn.set(this.B);
    luSolve(M, k, piv, colIn, this.B);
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
