/**
 * A settled `StageSystem` as what the kernel runs: flat arrays, ready to post to the audio thread.
 * Built off it: this is where the time goes. A tube's laws become tables, made once and shared by
 * every stage with that tube.
 *
 * The kernel's one vector y: the stores' histories (K), the drive, the rectifier's current, then
 * the port currents (N).
 */

import { KNEE_FLOOR, KNEE_HIGH, KNEE_LOW, knee, lnG } from "../../../src/lab/dsp/power-tubes.js";
import { softplus } from "./port-laws.js";

/** Numbers in a tube's row (kernel.ts, ROW); `FIRST` those that say where a table starts, by tube kind. */
export const PARAMS = 37;
const FIRST = { triode: [6, 10], pentode: [6, 10, 14, 18, 22, 26] };
const GRID_FIRST = 2;

/** Tables end to end: value and step to the next, straight between points. An entry reads [first, low end, steps per unit, last]. */
class Tables {
  constructor() { this.parts = []; this.size = 0; }

  keep(t, lo, h, n) {
    const at = this.size;
    this.parts.push(t);
    this.size += t.length;
    return [at, lo, 1 / h, n];
  }

  /** `stays`: past the end the value holds, else it goes on straight. */
  add(f, lo, hi, n, stays = false) {
    const h = (hi - lo) / n, t = new Float64Array(2 * n + 2);
    for (let i = 0; i <= n; i++) t[2 * i] = f(lo + i * h);
    for (let i = 0; i < n; i++) t[2 * i + 1] = t[2 * i + 2] - t[2 * i];
    t[2 * n + 1] = stays ? 0 : t[2 * n - 1];
    return this.keep(t, lo, h, n);
  }

  /** Two functions side by side on one grid. Past the end the first goes on straight, the second stays: it falls, and must not cross zero. */
  pair(f, g, lo, hi, n) {
    const h = (hi - lo) / n, t = new Float64Array(4 * n + 4);
    for (let i = 0; i <= n; i++) { t[4 * i] = f(lo + i * h); t[4 * i + 2] = g(lo + i * h); }
    for (let i = 0; i < n; i++) { t[4 * i + 1] = t[4 * i + 4] - t[4 * i]; t[4 * i + 3] = t[4 * i + 6] - t[4 * i + 2]; }
    t[4 * n + 1] = t[4 * n - 3];
    return this.keep(t, lo, h, n);
  }

  /** Three side by side, as `pair` has two; the last two stay past the end. */
  triple(f, g, q, lo, hi, n) {
    const h = (hi - lo) / n, t = new Float64Array(8 * n + 8);
    for (let i = 0; i <= n; i++) { const x = lo + i * h; t[8 * i] = f(x); t[8 * i + 2] = g(x); t[8 * i + 4] = q(x); }
    for (let i = 0; i < n; i++) for (const k of [0, 2, 4]) t[8 * i + k + 1] = t[8 * i + k + 8] - t[8 * i + k];
    t[8 * n + 1] = t[8 * n - 7];
    return this.keep(t, lo, h, n);
  }

  all() {
    const a = new Float64Array(this.size);
    let at = 0;
    for (const p of this.parts) { a.set(p, at); at += p.length; }
    return a;
  }
}

function pentodeTables(t) {
  const T = new Tables(), o = [0, 0], G = (u) => { lnG(t.table, u, o); return o[0]; }, W = (x) => { knee(t, x, o); return o[0]; };
  // A beam tube's knee is one table, its corner tens of points wide, as far up as its slow part goes; the others' is two exponentials off one. The dip fades with the current or with u: the other is 1.
  // Its growth with the screen, Eg2^dk, is (i / G)^(dk / ex): a power of i in one, of G in the other. Too steep at nothing for a table, so both start from `few` A at 400 V: under 1 mA the dip is that screen's.
  const beam = t.n !== undefined, byGrid = t.gd !== undefined, grow = t.dk / t.ex, few = 5e-4;
  const row = [
    ...T.triple((u) => Math.exp(Math.max(-80, G(u))), (u) => Math.exp(-t.eq * Math.max(KNEE_LOW, G(u))), (u) => (byGrid ? Math.exp(-Math.exp(G(u)) / t.gd - grow * Math.log(Math.exp(G(u)) + few / 400 ** t.ex)) : 1), t.table.u[0] - 0.1, KNEE_HIGH, 4096),
    // Fine enough for a triode-connected screen near nothing.
    ...T.pair((v) => Math.max(0, v) ** t.ex, (v) => (10 * Math.sqrt(v * v + KNEE_FLOOR * KNEE_FLOOR) ** t.ks) ** -t.eq / t.ek, 0, 1600, 16384),
    ...(beam ? T.add(W, 0, Math.max(80, 13 * t.b), 16384) : T.add((x) => Math.exp(-x), 0, 20, 2048)),
    ...T.pair((i) => t.r0 * 0.1 * (Math.max(0, i) / 0.1) ** (1 + t.ri), (i) => (byGrid ? t.d0 * (i + few) ** grow : t.d0 * Math.exp(-i / t.di)), 0, 2, 4096),
    ...T.add((y) => (2 * Math.max(0, y)) ** t.rb, 0, 1, 1024),
    ...T.add((e) => (e >= 2000 ? 0 : -Math.expm1(-((e / t.p1) ** 2)) / (1 + (e / t.p2) ** t.pq)), 0, 2000, 8192, true),
    1 / t.mua, t.eref, t.rd, t.st, beam ? 1 : t.a, beam ? 1e9 : 1 / t.b, byGrid ? 1 : 0,
  ];
  return { row, data: T.all() };
}

function triodeTables(t) {
  const T = new Tables();
  // Fine enough for a quiet signal's gain: it stays between a few points, on their slope, and a single-ended amp's two triodes multiply what is off.
  const row = [...T.add((z) => softplus(z) ** t.ex, -30, 130, 16384), ...T.add((v) => (2 / t.kg1) * (Math.max(0, v) / t.kp) ** t.ex, 0, 2400, 3072), t.kp, 1 / t.mu, t.kvb];
  return { row, data: T.all() };
}

function gridTables(g) {
  const T = new Tables(), row = T.add((v) => g.gg * (softplus(g.cg * v) / g.cg) ** g.xi, -1.6, 24, 4096);
  return { row, data: T.all() };
}

/** Every law's tables, by the law itself. `id` names them to the audio thread. */
const made = new Map();
function tablesOf(law, make) {
  let t = made.get(law);
  if (!t) made.set(law, (t = { id: made.size, ...make(law) }));
  return t;
}

/** `rows` × `cols` in groups of four rows, column by column inside a group. */
function grouped(rows, cols, at) {
  const width = 4 * Math.ceil(cols / 4), a = new Float64Array(4 * Math.ceil(rows / 4) * width);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) a[(r >> 2) * 4 * width + 4 * c + (r & 3)] = at(r, c);
  return a;
}
const padded = (n, values = []) => { const a = new Float64Array(4 * Math.ceil(n / 4)); a.set(values); return a; };

/**
 * @param {import("./stage-system.js").StageSystem} system  at rest
 * @returns a structured-cloneable program; `tables` lists what its tubes read, for a receiver that lacks them
 */
export function stageProgram(system) {
  const { N, K, src, input, hist, charge, maps, g, stores, tubes, circuit } = system, S = src.length, A = K + 2, Y = A + N;
  // A map's row over y: histories, drive, rectifier, port currents; the fixed sources in its constant.
  const cell = (m, r, c) => (c < K ? m.h[r * K + c] : c === K ? (input >= 0 ? m.s[r * S + input] : 0) : c === K + 1 ? m.t[r] : m.i[r * N + c - A]);
  const fixed = (m, r) => { let a = 0; for (let k = 0; k < S; k++) if (k !== input) a += m.s[r * S + k] * src[k]; return a; };

  // After a sample: the new histories, ±(2·g·w − history), the reservoir's volts, the probes'.
  const probes = circuit.probes.length, R = K + 1 + probes, sign = stores.map((s) => (s.cap ? 1 : -1));
  const after = (r, c) => {
    if (r < K) return sign[r] * (2 * g[r] * cell(maps.stores, r, c) - (c === r ? 1 : 0));
    return r === K ? cell(maps.reservoir, 0, c) : cell(maps.probes, r - K - 1, c);
  };
  const afterFixed = (r) => (r < K ? sign[r] * 2 * g[r] * fixed(maps.stores, r) : r === K ? fixed(maps.reservoir, 0) : fixed(maps.probes, r - K - 1));

  const rows = new Float64Array(PARAMS * tubes.length), tables = new Map(), uses = [];
  tubes.forEach((t, q) => {
    const five = t.kind === "pentode", grid = tablesOf(t.grid, gridTables), law = tablesOf(t.law, five ? pentodeTables : triodeTables);
    rows.set([t.m, t.count, ...grid.row, ...law.row], q * PARAMS);
    for (const { id, data } of [grid, law]) tables.set(id, data);
    uses.push([q * PARAMS + GRID_FIRST, grid.id], ...FIRST[t.kind].map((k) => [q * PARAMS + k, law.id]));
  });
  const y = padded(Y);
  y.set(hist);
  y[K + 1] = charge;
  y.set(system.i, A);
  const { vLo, vHi, table } = circuit.rectifier, wide = new Int32Array(N), first = new Int32Array(N);
  for (const t of tubes) for (let k = 0, ports = t.kind === "pentode" ? 3 : 2; k < ports; k++) { first[t.at + k] = t.at; wide[t.at + k] = ports === 3 && k ? 1 : 0; }
  const power = tubes.find((t) => t.kind === "pentode");
  return {
    // Two stages with the same tubes at the same ports: one can take over the other's state, store by store (their names).
    ports: tubes.map((t) => `${t.kind} ${t.at}`).join(), stores: stores.map(({ e, cap }) => `${cap ? "C" : "L"} ${e[0]} ${e[1]}`),
    N, K, A, Y, R, tubes: tubes.length, turns: circuit.turns, watched: power.at + 2, perSide: power.count,
    y, P: grouped(N, A, (r, c) => cell(maps.ports, r, c)), Pc: padded(N, Array.from({ length: N }, (_, r) => fixed(maps.ports, r))), Kd: Float64Array.from(maps.ports.i),
    S: grouped(R, Y, after), Sc: padded(R, Array.from({ length: R }, (_, r) => afterFixed(r))), v: padded(N, system.v),
    kind: Int32Array.from(tubes, (t) => (t.kind === "pentode" ? 1 : 0)), at: Int32Array.from(tubes, (t) => t.at), kinds: Int32Array.from(system.kinds), first, wide, rows, uses,
    rectifier: { lo: vLo, k: (table.length - 1) / (vHi - vLo), values: Float64Array.from(table) },
    g: Float64Array.from(g), caps: Uint8Array.from(stores, (s) => (s.cap ? 1 : 0)),
    tables,
  };
}
