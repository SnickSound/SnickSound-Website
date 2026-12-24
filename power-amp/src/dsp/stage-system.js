/**
 * A power stage's circuit (models/stage-circuit.js) as one system: linear elements by trapezoidal
 * companions, the tubes as ports solved together at every sample. It gives the kernel its matrices
 * (stage-program.js) and its state at rest, and runs on its own, slowly and with the tubes' laws
 * themselves, as the reference the kernel is tested against.
 *
 * circuit: element lists, nodes by name, "0" ground:
 *   r [a, b, Ω], c [a, b, F], l [a, b, H]
 *   w [p, q, e, k]   an ideal winding: V(p) − V(q) = k·V(e), its current back into e
 *   v [node, volts | "in"]   sources to ground       draw [node, A]   constant currents to ground
 *   rectifier { node, vLo, vHi, table }   current into the reservoir at its last volts
 *   tubes { kind: "triode" | "pentode", law, grid, count, scale, g, k, p, s, rest }   `rest` port volts to start from
 *   probes: nodes read out
 */

import { pentode } from "./power-tubes.js";
import { GRID, PLATE, SCREEN, gridLaw, limitPort, triodeLaw } from "./port-laws.js";

/** Conductance from every node to ground that keeps the matrix regular (S). */
const FLOOR = 1e-12;

export class StageSystem {
  constructor(circuit, fs) {
    this.circuit = circuit;
    this.fs = fs;
    const ids = new Map([["0", -1]]), id = (n) => { if (!ids.has(n)) ids.set(n, ids.size - 1); return ids.get(n); };
    for (const list of [circuit.r, circuit.c, circuit.l]) for (const [a, b] of list) { id(a); id(b); }
    for (const [p, q, e] of circuit.w) { id(p); id(q); id(e); }
    for (const [n] of circuit.v) id(n);
    this.id = id;
    this.ports = [];
    this.kinds = [];
    this.tubes = circuit.tubes.map((t) => {
      const at = this.ports.length, five = t.kind === "pentode";
      this.ports.push([t.g, t.k], ...(five ? [[t.s, t.k]] : []), [t.p, t.k]);
      this.kinds.push(GRID, ...(five ? [SCREEN] : []), PLATE);
      return { ...t, at, m: t.count * t.scale };
    });
    for (const [a, b] of this.ports) { id(a); id(b); }
    this.nodes = ids.size - 1;
    /** The elements with a memory, capacitors first. */
    this.stores = [...circuit.c.map((e) => ({ cap: true, e })), ...circuit.l.map((e) => ({ cap: false, e }))];
    this.sources = [...circuit.v.map(([n, x]) => ({ node: n, volts: x === "in" ? 0 : x })), ...circuit.draw.map(([n, x]) => ({ node: n, amps: x }))];
    this.input = circuit.v.findIndex((e) => e[1] === "in");
    this.src = Float64Array.from(this.sources, (s) => s.volts ?? s.amps);
    this.N = this.ports.length;
    this.K = this.stores.length;
    this.v = Float64Array.from(this.tubes.flatMap((t) => t.rest));
    this.i = new Float64Array(this.N);
    this.hist = new Float64Array(this.K);
    this.charge = 0;               // the rectifier's current, from the last sample's reservoir
    this.out = new Float64Array(circuit.probes.length);
    this.unsettled = 0;
    this.rest();
  }

  /** The response maps for the stores' companion conductances `g`: ports, stores, probes and reservoir from histories, sources, rectifier and port currents. */
  build(g, extra = null) {
    const { circuit: c, nodes: nn, id, K, N } = this, nw = c.w.length, volts = c.v.length, M = nn + nw + volts, A = new Float64Array(M * M);
    const stamp = (a, b, y) => {
      const i = id(a), j = id(b);
      if (i >= 0) A[i * M + i] += y;
      if (j >= 0) A[j * M + j] += y;
      if (i >= 0 && j >= 0) { A[i * M + j] -= y; A[j * M + i] -= y; }
    };
    for (const [a, b, ohms] of c.r) stamp(a, b, 1 / ohms);
    this.stores.forEach(({ e }, k) => stamp(e[0], e[1], g[k]));
    if (extra) stamp(extra.node, "0", extra.g);
    for (let i = 0; i < nn; i++) A[i * M + i] += FLOOR;
    const tie = (row, node, k) => { const i = id(node); if (i >= 0) { A[i * M + row] += k; A[row * M + i] += k; } };
    c.w.forEach(([p, q, e, k], j) => { tie(nn + j, p, 1); tie(nn + j, q, -1); tie(nn + j, e, -k); });
    c.v.forEach(([n], j) => tie(nn + nw + j, n, 1));
    const Z = inverse(A, M);
    const across = ([a, b], col) => (id(a) >= 0 ? Z[id(a) * M + col] : 0) - (id(b) >= 0 ? Z[id(b) * M + col] : 0);
    const from = (row, [a, b]) => (id(a) >= 0 ? across(row, id(a)) : 0) - (id(b) >= 0 ? across(row, id(b)) : 0);
    const map = (rows) => ({
      rows: rows.length,
      h: fill(rows, K, (r, k) => from(r, this.stores[k].e)),
      s: fill(rows, this.sources.length, (r, k) => (k < volts ? across(r, nn + nw + k) : -from(r, [this.sources[k].node, "0"]))),
      t: fill(rows, 1, (r) => (c.rectifier ? from(r, [c.rectifier.node, "0"]) : 0)),
      i: fill(rows, N, (r, k) => -from(r, this.ports[k])),
    });
    this.g = g;
    this.maps = {
      ports: map(this.ports), stores: map(this.stores.map(({ e }) => e)), probes: map(c.probes.map((n) => [n, "0"])),
      reservoir: map([[c.rectifier?.node ?? "0", "0"]]),
    };
  }

  /** The trapezoidal rule's maps at the stage's own rate. */
  run() { this.build(Float64Array.from(this.stores, ({ cap, e }) => (cap ? 2 * this.fs * e[2] : 1 / (2 * this.fs * e[2])))); }

  apply(m, out) {
    const { K, N, hist, src, i } = this, S = src.length;
    for (let r = 0; r < m.rows; r++) {
      let a = m.t[r] * this.charge;
      for (let k = 0; k < K; k++) a += m.h[r * K + k] * hist[k];
      for (let k = 0; k < S; k++) a += m.s[r * S + k] * src[k];
      for (let k = 0; k < N; k++) a += m.i[r * N + k] * i[k];
      out[r] = a;
    }
  }

  /** Port currents at volts `v`, and their slopes (three a port, against the tube's own ports). */
  laws(v, i, D) {
    const o = (this._o ??= new Float64Array(8));
    for (const { kind, law, grid, count, m, at: a } of this.tubes) {
      gridLaw(grid, v[a], o);
      i[a] = count * o[0];
      D[3 * a] = count * o[1]; D[3 * a + 1] = D[3 * a + 2] = 0;
      if (kind === "triode") {
        triodeLaw(law, v[a], v[a + 1], o);
        i[a + 1] = m * o[0];
        D[3 * a + 3] = m * o[1]; D[3 * a + 4] = m * o[2]; D[3 * a + 5] = 0;
      } else {
        pentode(law, v[a], v[a + 1], v[a + 2], o);
        i[a + 1] = m * o[4]; i[a + 2] = m * o[0];
        for (let k = 0; k < 3; k++) { D[3 * a + 3 + k] = m * o[5 + k]; D[3 * a + 6 + k] = m * o[1 + k]; }
      }
    }
  }

  /** Newton on v = p + K·i(v). @returns whether it settled */
  solve(tolerance = 1e-8, most = 80) {
    const { N, v, i, kinds } = this, Ki = this.maps.ports.i, p = (this._p ??= new Float64Array(N)), D = (this._D ??= new Float64Array(3 * N)), J = (this._J ??= new Float64Array(N * (N + 1)));
    const first = (this._first ??= this.tubes.flatMap((t) => Array(t.kind === "pentode" ? 3 : 2).fill(t.at)));
    i.fill(0);
    this.apply(this.maps.ports, p);
    for (let it = 0; it < most; it++) {
      this.laws(v, i, D);
      J.fill(0);
      for (let r = 0; r < N; r++) {
        let f = p[r] - v[r];
        for (let k = 0; k < N; k++) {
          const y = Ki[r * N + k];
          f += y * i[k];
          for (let c = 0; c < 3 && first[k] + c < N; c++) J[r * (N + 1) + first[k] + c] -= y * D[3 * k + c];
        }
        J[r * (N + 1) + r] += 1;
        J[r * (N + 1) + N] = f;
      }
      const d = eliminate(J, N), share = it < 12 ? 1 : it < 30 ? 0.6 : 0.3;
      let worst = 0;
      for (let k = 0; k < N; k++) { v[k] = limitPort(kinds[k], v[k], v[k] + share * d[k]); worst = Math.max(worst, Math.abs(d[k])); }
      if (worst < tolerance) { this.laws(v, i, D); return true; }
    }
    this.laws(v, i, D);
    return false;
  }

  /** One sample of the inverter's drive (V). @returns the probes' volts */
  step(u) {
    if (this.input >= 0) this.src[this.input] = u;
    if (!this.solve()) this.unsettled++;
    this.apply(this.maps.probes, this.out);
    const w = (this.across ??= new Float64Array(this.K));
    this.apply(this.maps.stores, w);
    const at = [0];
    this.apply(this.maps.reservoir, at);
    for (let k = 0; k < this.K; k++) this.hist[k] = (this.stores[k].cap ? 1 : -1) * (2 * this.g[k] * w[k] - this.hist[k]);
    if (this.circuit.rectifier) this.charge = chargeAt(this.circuit.rectifier, at[0]);
    return this.out;
  }

  /** The state at rest: capacitors open, inductors shorted, the rectifier on its curve's tangent. */
  rest() {
    const { rectifier } = this.circuit, OPEN = 1e-13, SHORT = 1e6;
    let volts = rectifier?.rest ?? 0;
    const at = [0], own = this.src;
    for (let k = 0; k < 6; k++) {
      let extra = null;
      if (rectifier) {
        const i0 = chargeAt(rectifier, volts), slope = (chargeAt(rectifier, volts + 0.01) - i0) / 0.01;
        extra = { node: rectifier.node, g: -slope };
        this.charge = i0 - slope * volts;
      }
      this.build(Float64Array.from(this.stores, ({ cap }) => (cap ? OPEN : SHORT)), extra);
      this.hist.fill(0);
      if (!this.solve(1e-10, 200)) throw new Error("the stage has no resting point");
      this.apply(this.maps.reservoir, at);
      const still = Math.abs(at[0] - volts) < 1e-9;
      volts = at[0];
      if (still) break;
    }
    const w = new Float64Array(this.K), probes = new Float64Array(this.out.length);
    this.apply(this.maps.stores, w);
    this.apply(this.maps.probes, probes);
    if (rectifier) this.charge = chargeAt(rectifier, volts);
    this.src = own;
    this.run();
    this.stores.forEach(({ cap }, k) => { this.hist[k] = cap ? this.g[k] * w[k] : -SHORT * w[k]; });
    this.idle = { v: this.v.slice(), i: this.i.slice(), probes };
  }
}

/** The rectifier's current into the reservoir at `v` volts, none past its curve's end. */
export function chargeAt({ vLo, vHi, table }, v) {
  const last = table.length - 1, x = ((v - vLo) * last) / (vHi - vLo);
  if (x >= last) return 0;
  const j = Math.max(0, Math.floor(x));
  return Math.min(2, Math.max(0, table[j] + (x - j) * (table[j + 1] - table[j])));
}

const fill = (rows, cols, f) => Float64Array.from({ length: rows.length * cols }, (_, x) => f(rows[(x / cols) | 0], x % cols));

/** Dense inverse by Gauss–Jordan, partial pivoting, row by row in one array. */
function inverse(a, n) {
  const w = 2 * n, m = new Float64Array(n * w);
  for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) m[i * w + j] = a[i * n + j]; m[i * w + n + i] = 1; }
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(m[k * w + i]) > Math.abs(m[p * w + i])) p = k;
    if (!(Math.abs(m[p * w + i]) > 1e-300)) throw new Error("the stage's circuit is singular");
    if (p !== i) for (let j = 0; j < w; j++) { const t = m[i * w + j]; m[i * w + j] = m[p * w + j]; m[p * w + j] = t; }
    const d = 1 / m[i * w + i];
    for (let j = i; j < w; j++) m[i * w + j] *= d;
    for (let k = 0; k < n; k++) {
      const f = m[k * w + i];
      if (k === i || f === 0) continue;
      for (let j = i; j < w; j++) m[k * w + j] -= f * m[i * w + j];
    }
  }
  const out = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out[i * n + j] = m[i * w + n + j];
  return out;
}

/** J's last column solved for, by elimination with partial pivoting. */
function eliminate(J, n) {
  const w = n + 1, x = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(J[k * w + i]) > Math.abs(J[p * w + i])) p = k;
    if (p !== i) for (let j = i; j <= n; j++) { const t = J[i * w + j]; J[i * w + j] = J[p * w + j]; J[p * w + j] = t; }
    for (let k = i + 1; k < n; k++) {
      const f = J[k * w + i] / J[i * w + i];
      if (f) for (let j = i; j <= n; j++) J[k * w + j] -= f * J[i * w + j];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    let a = J[i * w + n];
    for (let j = i + 1; j < n; j++) a -= J[i * w + j] * x[j];
    x[i] = a / J[i * w + i];
  }
  return x;
}
