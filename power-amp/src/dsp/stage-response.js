/**
 * A stage's small-signal behaviour at rest, from its circuit (models/stage-circuit.js) with every
 * tube as its slopes there: response to the speaker, output impedance, feedback.
 */

import { complexSolveInPlace } from "../../../src/lab/dsp/linalg.js";

/** The speaker's own impedance at `hz` (Ω), as `load` in models/stage-circuit.js has it. */
export function speakerZ(s, hz) {
  if (s.ohms) return [s.ohms, 0];
  const w = 2 * Math.PI * hz, rm = (s.reOhm * s.qms) / s.qes, x = w / (2 * Math.PI * s.fHz) - (2 * Math.PI * s.fHz) / w;
  const coil = div([0, w * s.leH * s.rlOhm], [s.rlOhm, w * s.leH]), cone = div([rm, 0], [1, s.qms * x]);
  return [s.reOhm + coil[0] + cone[0], coil[1] + cone[1]];
}

const div = ([a, b], [c, d]) => { const m = c * c + d * d; return [(a * c + b * d) / m, (b * c - a * d) / m]; };
export const magnitude = ([a, b]) => Math.hypot(a, b);

export class StageResponse {
  /**
   * @param {import("./stage-system.js").StageSystem} system  settled at rest
   * @param {object} [c]  the same circuit with other resistors and caps, on nodes the system has: at rest it is the same
   */
  constructor(system, c = system.circuit) {
    const { nodes, id, tubes, idle } = system, M = nodes + c.w.length + c.v.length, G = new Float64Array(M * M);
    Object.assign(this, { M, G, C: new Float64Array(M * M), L: [], id, out: id("m"), drive: nodes + c.w.length + system.input, circuit: c });
    this.back = [];                       // the feedback winding's own terms, dropped with the loop open
    const stamp = (m, a, b, y) => {
      const i = id(a), j = id(b);
      if (i >= 0) m[i * M + i] += y;
      if (j >= 0) m[j * M + j] += y;
      if (i >= 0 && j >= 0) { m[i * M + j] -= y; m[j * M + i] -= y; }
    };
    for (const [a, b, r] of c.r) stamp(G, a, b, 1 / r);
    for (const [a, b, f] of c.c) stamp(this.C, a, b, f);
    for (const [a, b, h] of c.l) this.L.push([id(a), id(b), h]);
    for (let i = 0; i < nodes; i++) G[i * M + i] += 1e-12;
    c.w.forEach(([p, q, e, k], j) => {
      const row = nodes + j;
      for (const [n, x] of [[p, 1], [q, -1], [e, -k]]) {
        const i = id(n);
        if (i < 0) continue;
        G[i * M + row] += x; G[row * M + i] += x;
        if (p === "fb" && n === e) this.back.push(i * M + row, row * M + i);
      }
    });
    c.v.forEach(([n], j) => { const i = id(n), row = nodes + c.w.length + j; G[i * M + row] += 1; G[row * M + i] += 1; });
    const D = new Float64Array(3 * system.N);
    system.laws(idle.v, new Float64Array(system.N), D);
    for (const t of tubes) {
      const ends = t.kind === "pentode" ? [t.g, t.s, t.p] : [t.g, t.p], k = id(t.k);
      ends.forEach((n, row) => {
        // A current from this end to the cathode, set by each end's volts.
        const i = id(n);
        ends.forEach((m, col) => {
          const y = D[3 * (t.at + row) + col], j = id(m);
          for (const [r, sr] of [[i, 1], [k, -1]]) for (const [q, sq] of [[j, 1], [k, -1]]) if (r >= 0 && q >= 0) G[r * M + q] += sr * sq * y;
        });
      });
    }
  }

  /** Volts at `node` (the speaker's, to the whole primary) for `rhs`, one entry of 1. */
  solve(hz, rhs, open, node = this.out) {
    const { M, G, C, L } = this, w = 2 * Math.PI * hz, ar = G.slice(), ai = new Float64Array(M * M), br = new Float64Array(M), bi = new Float64Array(M);
    for (let k = 0; k < M * M; k++) ai[k] = w * C[k];
    for (const [i, j, h] of L) {
      const y = -1 / (w * h);
      if (i >= 0) ai[i * M + i] += y;
      if (j >= 0) ai[j * M + j] += y;
      if (i >= 0 && j >= 0) { ai[i * M + j] -= y; ai[j * M + i] -= y; }
    }
    if (open) for (const k of this.back) ar[k] = 0;
    br[rhs] = 1;
    complexSolveInPlace(ar, ai, M, br, bi);
    return [br[node], bi[node]];
  }

  /** The share of the drive's volts that gets to a node. */
  reach(node, hz) { return magnitude(this.solve(hz, this.drive, false, this.id(node))); }

  /** Speaker volts per volt of drive. `open`: the loop cut at its winding, its resistors still in place. */
  gain(hz, open = false) { const [a, b] = this.solve(hz, this.drive, open), k = this.circuit.turns; return [a * k, b * k]; }

  /** What the speaker sees looking back into the stage (Ω), `speaker` the one it is built with. */
  outputZ(hz, speaker, open = false) {
    const k = this.circuit.turns, [a, b] = this.solve(hz, this.out, open), all = div([1, 0], [a * k * k, b * k * k]), own = div([1, 0], speakerZ(speaker, hz));
    return div([1, 0], [all[0] - own[0], all[1] - own[1]]);
  }

  /** How much the feedback takes off the gain (dB). */
  feedbackDb(hz = 1000) { return this.back.length ? 20 * Math.log10(magnitude(this.gain(hz, true)) / magnitude(this.gain(hz))) : 0; }

  /** The loop's gain: open over closed, less one. */
  loop(hz) { const [a, b] = div(this.gain(hz, true), this.gain(hz)); return [a - 1, b]; }
}
