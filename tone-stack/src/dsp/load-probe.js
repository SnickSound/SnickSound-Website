/**
 * The impedance a stack's network presents at one node, at one frequency: what a
 * tube's plate there sees as its AC load (`probe` in a topology: the 5E3's V1B).
 * The tube itself is taken out: its resistors `open` and its transconductances
 * `off` are left out of the solve, never written in the circuit. Everything
 * else is stamped as the engine stamps it, the source's own conductance
 * included (its drive off). A complex nodal solve with 1 A into `node`:
 * |Z| there. Preallocated (AudioWorklet-safe).
 */

import { stampAdmittance, stampTransconductance } from "./mna.js";
import { complexSolveInPlace } from "./linalg.js";

export class LoadProbe {
  /**
   * @param {import('./mna.js').Circuit} circuit
   * @param {{ node: string, open: string[], off: string[], hz: number }} probe
   */
  constructor(circuit, { node, open, off, hz }) {
    this.circuit = circuit;
    this.row = circuit.nodeNames.indexOf(node);
    if (this.row < 0) throw new Error(`no node "${node}" to probe`);
    this.omega = 2 * Math.PI * hz;
    const mask = (ids, kind) => {
      const on = new Uint8Array(kind === "R" ? circuit.resistance.length : circuit.transconductance.length).fill(1);
      for (const id of ids) {
        const s = circuit.slot.get(id);
        if (!s || s.kind !== kind) throw new Error(`no ${kind === "R" ? "resistor" : "transconductance"} "${id}" to leave out`);
        on[s.i] = 0;
      }
      return on;
    };
    this.rOn = mask(open, "R");
    this.gOn = mask(off, "G");
    const n = circuit.nodeCount;
    this.ar = new Float64Array(n * n);
    this.ai = new Float64Array(n * n);
    this.br = new Float64Array(n);
    this.bi = new Float64Array(n);
  }

  /** |Z| at the node (ohms) with the circuit's present values; NaN if the solve fails. */
  solve() {
    const c = this.circuit, n = c.nodeCount, ar = this.ar, ai = this.ai, br = this.br, bi = this.bi;
    ar.fill(0); ai.fill(0); br.fill(0); bi.fill(0);
    for (let i = 0; i < c.resistance.length; i++) {
      if (this.rOn[i]) stampAdmittance(ar, n, c.resistorA[i], c.resistorB[i], 1 / c.resistance[i]);
    }
    const k = c.input - 1;
    ar[k * n + k] += 1 / c.sourceResistance;
    for (let i = 0; i < c.transconductance.length; i++) {
      if (this.gOn[i]) {
        stampTransconductance(ar, n, c.transconductanceA[i], c.transconductanceB[i],
          c.transconductanceC[i], c.transconductanceD[i], c.transconductance[i]);
      }
    }
    c.stampSusceptance(ai, n, this.omega);
    br[this.row] = 1;
    if (!complexSolveInPlace(ar, ai, n, br, bi)) return NaN;
    const z = Math.hypot(br[this.row], bi[this.row]);
    return Number.isFinite(z) ? z : NaN;
  }
}

/**
 * Two tubes driven at once from the stack's input (the 5E3's V1 pair, jumpered): each plate's
 * AC load with both playing, |v_p / i_p|, i_p the tube's own current (its drive, its cathode
 * term, its rp), and the two mixed for the one curve that stands for both: their logs weighted
 * by each tube's share of the output, |its part| / (|one| + |other|). Each part comes from a
 * solve with only its own drive on. The drives' controls (the grids) are on the input's side,
 * which the stack doesn't load, so on the stack's side the two solves add up to the circuit as
 * it is. With neither reaching the output, the `guitar` tube's load. `loads` and `levels` (its
 * control's |v| for 1 V at the source) hold each tube's last figures. Preallocated
 * (AudioWorklet-safe).
 */
export class DrivenLoadProbe {
  /**
   * @param {import('./mna.js').Circuit} circuit
   * @param {{ triodes: { plate: string, rp: string, drive: string, cathode: string }[],
   *           output: string, guitar: number, hz: number }} probe
   */
  constructor(circuit, { triodes, output, guitar, hz }) {
    this.circuit = circuit;
    if (triodes.length !== 2) throw new Error("a driven probe takes two tubes");
    const node = (name) => {
      const i = circuit.nodeNames.indexOf(name);
      if (i < 0) throw new Error(`no node "${name}" to probe`);
      return i + 1;
    };
    const el = (id, kind) => {
      const s = circuit.slot.get(id);
      if (!s || s.kind !== kind) throw new Error(`no ${kind === "R" ? "resistor" : "transconductance"} "${id}" to probe`);
      return s.i;
    };
    this.tubes = triodes.map((t) => {
      const plate = node(t.plate), rp = el(t.rp, "R"), drive = el(t.drive, "G"), cathode = el(t.cathode, "G");
      const ra = circuit.resistorA[rp], rb = circuit.resistorB[rp];
      if (circuit.transconductanceA[drive] !== plate || circuit.transconductanceA[cathode] !== plate || (ra !== plate && rb !== plate)) {
        throw new Error(`"${t.drive}", "${t.cathode}" and "${t.rp}" must leave "${t.plate}"`);
      }
      return Object.freeze({ plate, rp, rpOther: ra === plate ? rb : ra, drive, cathode });
    });
    this.out = node(output);
    this.guitar = guitar;
    this.omega = 2 * Math.PI * hz;
    const n = circuit.nodeCount;
    this.ar = new Float64Array(n * n);
    this.ai = new Float64Array(n * n);
    this.vr = [new Float64Array(n), new Float64Array(n)];
    this.vi = [new Float64Array(n), new Float64Array(n)];
    this.loads = new Float64Array(2);
    this.levels = new Float64Array(2);
  }

  /** The mixed load (ohms) with the circuit's present values; NaN if a solve fails. */
  solve() {
    const c = this.circuit, t = this.tubes;
    for (let j = 0; j < 2; j++) {
      const other = t[1 - j].drive, g = c.transconductance[other];
      c.transconductance[other] = 0;
      const ok = this._solve(this.vr[j], this.vi[j]);
      c.transconductance[other] = g;
      if (!ok) return NaN;
    }
    const out = this.out - 1;
    const w0 = Math.hypot(this.vr[0][out], this.vi[0][out]), w1 = Math.hypot(this.vr[1][out], this.vi[1][out]);
    for (let j = 0; j < 2; j++) {
      const tube = t[j], vr = this.vr[j], vi = this.vi[j];
      // Its drive, on its own control: the same in either solve.
      const d = tube.drive, dc = c.transconductanceC[d], dd = c.transconductanceD[d], gd = c.transconductance[d];
      const cr = (dc > 0 ? vr[dc - 1] : 0) - (dd > 0 ? vr[dd - 1] : 0), ci = (dc > 0 ? vi[dc - 1] : 0) - (dd > 0 ? vi[dd - 1] : 0);
      let re = gd * cr, im = gd * ci;
      // Its cathode term and its rp, on the stack's side: both solves.
      const e = tube.cathode, ge = c.transconductance[e], ec = c.transconductanceC[e], ed = c.transconductanceD[e];
      re += ge * (this._re(ec) - this._re(ed));
      im += ge * (this._im(ec) - this._im(ed));
      const gr = 1 / c.resistance[tube.rp];
      re += gr * (this._re(tube.plate) - this._re(tube.rpOther));
      im += gr * (this._im(tube.plate) - this._im(tube.rpOther));
      this.loads[j] = Math.hypot(this._re(tube.plate), this._im(tube.plate)) / Math.hypot(re, im);
      this.levels[j] = Math.hypot(cr, ci);
    }
    const sum = w0 + w1, z0 = this.loads[0], z1 = this.loads[1];
    let z;
    if (!(sum > 0 && sum < Infinity)) z = this.loads[this.guitar];
    else if (w1 === 0) z = z0;
    else if (w0 === 0) z = z1;
    else z = Math.exp((w0 / sum) * Math.log(z0) + (w1 / sum) * Math.log(z1));
    return z > 0 && z < Infinity ? z : NaN;
  }

  /** A stack-side node's voltage with both playing (real part); 0 for ground. */
  _re(node) { return node > 0 ? this.vr[0][node - 1] + this.vr[1][node - 1] : 0; }
  _im(node) { return node > 0 ? this.vi[0][node - 1] + this.vi[1][node - 1] : 0; }

  /** One solve of the circuit as stamped, 1 V behind the source's resistance: into `vr`, `vi`. */
  _solve(vr, vi) {
    const c = this.circuit, n = c.nodeCount, ar = this.ar, ai = this.ai;
    ar.fill(0); ai.fill(0); vr.fill(0); vi.fill(0);
    c.stampConductance(ar, n);
    c.stampSusceptance(ai, n, this.omega);
    vr[c.input - 1] = 1 / c.sourceResistance;
    return complexSolveInPlace(ar, ai, n, vr, vi);
  }
}
