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
