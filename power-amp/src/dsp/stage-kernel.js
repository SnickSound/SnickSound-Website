/**
 * Runs a power stage in real time (AudioWorklet-safe): stage programs (stage-program.js) in the
 * WebAssembly kernel's memory. Two slots: a part change is laid out in the idle one, then takes over
 * the running stage's state, the volts on every capacitor and the current in every inductor, and
 * plays on from there as the circuit would with the part changed under it.
 */

import { KERNEL } from "./kernel-bytes.js";
import { PARAMS } from "./stage-program.js";

/** The longest block, in samples at the stage's rate. */
export const LONGEST = 4096;
/** Trace points kept a block, every sample's at most: volts and amps in each. */
const TRACE = LONGEST;
const SLOT = 128 * 1024;
const MOST_STEPS = 24;
/** Where the header (kernel.ts, `run`) keeps what is read back or set here. */
const H = { n0: 9, set: 10, late: 11, y: 12, v: 19, steps: 37, walks: 40, trace: 41, every: 42, watched: 43, wait: 44 };

let module = null;
/** Worklets have no `atob`. */
function decode(text) {
  const code = new Uint8Array(128), out = new Uint8Array((text.length * 3) >> 2);
  for (let k = 0; k < 64; k++) code["ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".charCodeAt(k)] = k;
  let n = 0;
  for (let k = 0; k < text.length; k += 4) {
    const q = (code[text.charCodeAt(k)] << 18) | (code[text.charCodeAt(k + 1)] << 12) | (code[text.charCodeAt(k + 2)] << 6) | code[text.charCodeAt(k + 3)];
    out[n++] = q >> 16; out[n++] = q >> 8; out[n++] = q;
  }
  return out.subarray(0, n - (text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0));
}

/** Whether this browser runs the kernel: its vector instructions came to WebAssembly in 2021 to 2023. */
export function kernelRuns() {
  try { return WebAssembly.validate(decode(KERNEL)); } catch { return false; }
}

export class StageKernel {
  constructor() {
    module ??= new WebAssembly.Module(decode(KERNEL));
    this.wasm = new WebAssembly.Instance(module, { env: { abort: () => { throw new Error("the stage's kernel stopped"); } } }).exports;
    this.top = this.wasm.base();
    this.io = this.reserve(8 * LONGEST);
    this.traced = this.reserve(16 * TRACE);
    this.slots = [0, 1].map(() => ({ at: this.reserve(SLOT), program: null }));
    /** Tables by id, in doubles from the first one's address. */
    this.tables = new Map();
    this.base = this.top;
    this.active = 0;
    this.next = null;
    this.view();
  }

  reserve(bytes) {
    const at = this.top, memory = this.wasm.memory;
    this.top += (bytes + 31) & ~15;
    if (this.top > memory.buffer.byteLength) memory.grow(Math.ceil((this.top - memory.buffer.byteLength) / 65536));
    return at;
  }

  /** Fresh views: growing the memory takes the old ones away. */
  view() {
    const { buffer } = this.wasm.memory;
    if (this.f64?.buffer === buffer) return;
    this.f64 = new Float64Array(buffer);
    this.i32 = new Int32Array(buffer);
  }

  /** A tube's tables, once each. */
  learn(tables) {
    for (const [id, data] of tables) {
      if (this.tables.has(id)) continue;
      const at = this.reserve(8 * data.length);
      this.view();
      this.f64.set(data, at / 8);
      this.tables.set(id, (at - this.base) / 8);
    }
  }

  get program() { return this.slots[this.active].program; }
  /** Samples that ended before they settled, and those that had to walk to their input. */
  get late() { return this.i32[this.slots[this.active].at / 4 + H.late]; }
  get walks() { return this.i32[this.slots[this.active].at / 4 + H.walks]; }

  /** A program laid out in slot `s`, at rest. */
  lay(s, p) {
    this.learn(p.tables);
    this.view();
    const slot = this.slots[s], { N, K, A, Y, R } = p, up = (n) => Math.ceil(n / 4), NG = up(N), RG = up(R);
    let at = slot.at + 4 * 48;
    const room = (bytes) => { const a = at; at += (bytes + 31) & ~15; return a; };
    const f = (a, n = a.length) => { const to = room(8 * n); this.f64.fill(0, to / 8, to / 8 + n); this.f64.set(a, to / 8); return to; };
    const i = (a) => { const to = room(4 * a.length); this.i32.set(a, to / 4); return to; };
    const none = [], rows = p.rows.slice();
    for (const [k, id] of p.uses) rows[k] += this.tables.get(id);
    const curve = f(p.rectifier.values);
    const header = [
      N, K, NG, RG, p.tubes, 1, 4 * up(A), 4 * up(Y), A, 0, -1, 0,
      f(p.y), f(p.P), f(p.Pc), f(p.Kd), f(p.S), f(p.Sc), f(none, 4 * RG), f(p.v), f(none, 4 * NG), f(none, 4 * NG), f(none, 4 * NG), f(none, Math.max(4 * NG, N + 4)),
      f(none, 3 * N), f(none, N * (N + 2)), i(new Int32Array(N + 2)), i(p.kind), i(p.at), i(p.kinds), i(p.first), i(p.wide), f(rows, PARAMS * p.tubes), this.base,
      f(none, 4 * NG * N), f(none, N * N), f([p.rectifier.lo, p.rectifier.k, p.rectifier.values.length - 1, curve]), i(new Int32Array(MOST_STEPS + 1)), f(none, 4 * NG), f(none, 4 * NG), 0,
      0, 1, p.watched, 0,
    ];
    if (at > slot.at + SLOT) throw new Error("the stage is larger than its slot");
    this.i32.set(header, slot.at / 4);
    slot.program = p;
  }

  /** Starts `program` from rest. */
  load(program) {
    this.next = null;
    this.active = 1 - this.active;
    this.lay(this.active, program);
  }

  /** Whether `program` can take the running stage's place in the middle of a note: the same tubes at the same ports. */
  follows(program) { return this.program?.ports === program.ports; }

  /** The running stage with other parts, from the end of the next block. */
  change(program) {
    this.lay(1 - this.active, program);
    this.next = program;
  }

  /**
   * `n` samples of drive (V) into the speaker's volts, in place in `buffer`.
   * @param {number} every  trace one sample in so many, 0 for none; read with `trace`
   * @returns the points traced
   */
  run(buffer, n, every = 0) {
    if (n > LONGEST) throw new Error(`blocks go up to ${LONGEST} samples`);
    const { f64, i32, io, wasm } = this, at = this.slots[this.active].at, h = at / 4, scale = this.program.turns;
    f64.set(n === buffer.length ? buffer : buffer.subarray(0, n), io / 8);
    i32[h + H.trace] = every ? this.traced : 0;
    i32[h + H.every] = every;
    // Its wait goes on from block to block.
    if (this.next) {
      const y = i32[h + H.y] / 8, K = this.program.K;
      if (n > 1) wasm.run(at, io, io, n - 1, scale);
      const before = f64.slice(y, y + K);
      wasm.run(at, io + 8 * (n - 1), io + 8 * (n - 1), 1, scale);
      this.handOver(before);
    } else wasm.run(at, io, io, n, scale);
    for (let k = 0; k < n; k++) buffer[k] = f64[io / 8 + k];
    return every ? (i32[h + H.trace] - this.traced) / 16 : 0;
  }

  /** The points of the last `run`: volts, amps, volts, amps … (a view, good until the next). */
  trace(points) { return this.f64.subarray(this.traced / 8, this.traced / 8 + 2 * points); }

  /** A probe of the running stage after its last sample, by its place in the circuit's list. */
  probe(k) { const p = this.program; return this.f64[this.i32[this.slots[this.active].at / 4 + 18] / 8 + p.K + 1 + k]; }

  /**
   * The state goes from the running stage to the one laid out. From two histories in a row a store's
   * volts and current follow, whatever its conductance; the new stage writes them its own way. A
   * store the old one lacks starts from the new one's rest.
   */
  handOver(before) {
    const from = this.slots[this.active], to = this.slots[1 - this.active], { f64, i32 } = this, a = from.program, b = to.program;
    const ya = i32[from.at / 4 + H.y] / 8, yb = i32[to.at / 4 + H.y] / 8, va = i32[from.at / 4 + H.v] / 8, vb = i32[to.at / 4 + H.v] / 8;
    b.stores.forEach((name, k) => {
      const j = a.stores.indexOf(name);
      if (j < 0) return;
      const h0 = before[j], h1 = f64[ya + j], g = a.g[j];
      const volts = (a.caps[j] ? h1 + h0 : h0 - h1) / (2 * g), amps = a.caps[j] ? (h1 - h0) / 2 : -(h0 + h1) / 2;
      f64[yb + k] = b.caps[k] ? b.g[k] * volts + amps : -(b.g[k] * volts + amps);
    });
    f64[yb + b.K + 1] = f64[ya + a.K + 1];
    for (let k = 0; k < b.N; k++) { f64[yb + b.A + k] = f64[ya + a.A + k]; f64[vb + k] = f64[va + k]; }
    this.active = 1 - this.active;
    this.next = null;
  }
}
