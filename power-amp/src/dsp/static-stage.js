/**
 * A power stage in steady state on a resistive load: its idle point, and one cycle of a sine at the
 * power grids with everything the stage's own currents move (the supply, the screens, a cathode
 * resistor, the core's DC). The capacitors and the primary's inductance hold still over a cycle, so
 * the stage has no memory within it: half a cycle is solved, point by point.
 *
 * circuit (SI units, volts to ground):
 *   tube       one of `POWER_TUBES`, `perSide` of them on each of `sides` (2 push-pull, 1 single-ended)
 *   match      side B's current against side A's (1 = matched)
 *   bias       { volts } (the grids' DC), { idleA } (a tube's idle plate current: the volts are
 *              solved) or { rk } (one bypassed resistor under every tube)
 *   supply     the plates' node: { volts } held, or { ich: { vLo, vHi, table }, r, draw }: the
 *              rectifier's current into the reservoir (lab/dsp/supply.js), then `r`; `draw(v, o)` what
 *              else the node feeds at `v`: onto `o`, its current and its slope, null for nothing
 *   screen     the screens' node: { r, draw } from the plates' through `r`, or from its own supply
 *              with { volts }; `draw` as the supply's; `stopper` each tube's screen resistor
 *   primary    [rA, rB]: each side's winding resistance; single-ended [r]
 *   load       reflected to the whole primary, the secondary's resistance included (Ω)
 */

import { pentode, limitPlate, limitScreen } from "../../../src/lab/dsp/power-tubes.js";

/** Points per half cycle, evenly spaced in time from the trough to the peak. */
const POINTS = 48;
const HARMONICS = 10;
const TOLERANCE = 1e-7;

const COS = Array.from({ length: HARMONICS }, (_, k) => Float64Array.from({ length: POINTS }, (_, j) => Math.cos((k * Math.PI * (j + 0.5)) / POINTS)));
/** The sine's value at each point. */
const PHASE = COS[1].map((c) => -c);

/** The unknown DC state: the reservoir, the screen node, the cathodes (or the grids' bias), the core's DC. */
const VB = 0, VS = 1, VK = 2, DC = 3, STATE = 4;

/** Rectifier current into the reservoir at `v`, and its slope; its table's end segments carry on past it. */
function charge({ vLo, vHi, table }, v, o) {
  const last = table.length - 1, k = last / (vHi - vLo), at = (v - vLo) * k;
  const j = Math.min(last - 1, Math.max(0, Math.floor(at))), d = table[j + 1] - table[j];
  o[0] = table[j] + (at - j) * d;
  o[1] = d * k;
}

/** The parts have no steady state: an idle current past what the tubes can draw, or a load line that jumps. */
export class Unsettled extends Error {}

/** One side of the stage: its tubes behind their screen stoppers and half of the primary. */
class Side {
  constructor(tube, count, scale, primary, stopper) {
    Object.assign(this, { tube, m: count * scale, primary, stopper: stopper / count });
    this.o = new Float64Array(8);
    this.p = 0; this.s = 0;       // plate and screen, to the cathode
    this.i = 0; this.j = 0;       // plate and screen current
    this.rp = 0; this.rs = 0;     // residuals
  }

  /** Currents and residuals with `vp` before the primary, `vs` before the stopper; the 2 × 2 inverse with them. */
  evaluate(vg, vp, vs) {
    const { o, m, primary: rw, stopper: r } = this;
    pentode(this.tube, vg, this.s, this.p, o);
    this.i = m * o[0]; this.j = m * o[4];
    this.rp = vp - this.p - rw * this.i;
    this.rs = vs - this.s - r * this.j;
    const a = 1 + rw * m * o[3], b = rw * m * o[2], c = r * m * o[7], d = 1 + r * m * o[6], det = 1 / (a * d - b * c);
    this.pp = d * det; this.ps = -b * det; this.sp = -c * det; this.ss = a * det;
  }

  /** What the plate's current does when the volts before the primary, before the stopper and at the grid move by `dp`, `ds`, `dg`; `this.dj` the screen's. */
  respond(dp, ds, dg) {
    const { o, m } = this, x = dp - this.primary * m * o[1] * dg, y = ds - this.stopper * m * o[5] * dg;
    const p = this.pp * x + this.ps * y, s = this.sp * x + this.ss * y;
    this.dp = p; this.ds = s;
    this.dj = m * (o[7] * p + o[6] * s + o[5] * dg);
    return m * (o[3] * p + o[2] * s + o[1] * dg);
  }

  move() {
    const p = limitPlate(this.p, this.p + this.dp), s = limitScreen(this.s, this.s + this.ds);
    this.p = p; this.s = s;
  }
}

export class StaticStage {
  constructor(circuit) {
    this.circuit = circuit;
    const { tube, perSide, sides, match = 1, primary, stopper } = circuit;
    this.pair = sides === 2;
    this.a = new Side(tube, perSide, 1, primary[0], stopper);
    this.b = this.pair ? new Side(tube, perSide, match, primary[1], stopper) : null;
    this.r = this.pair ? circuit.load / 4 : circuit.load;     // half the primary's emf over the sides' difference
    this.memory = null;                                       // the last cycle's points: where the next one starts
    this.state = new Float64Array(STATE);
    this.wave = { e: new Float64Array(POINTS), ia: new Float64Array(POINTS), pa: new Float64Array(POINTS), sa: new Float64Array(POINTS), ja: new Float64Array(POINTS), ib: new Float64Array(POINTS), pb: new Float64Array(POINTS), jb: new Float64Array(POINTS) };
    this.idle = this.rest();
  }

  /**
   * One point: the emf and both sides at the grids' volts, by Newton from `side.p`, `side.s` and `e`.
   * `still` holds the emf at `e`. @returns the emf
   */
  point(ga, gb, vp, vs, dc, e, still = false) {
    const { a, b, r } = this;
    for (let k = 0; k < (still ? 200 : 40); k++) {
      a.evaluate(ga, vp - e, vs);
      let worst = Math.max(Math.abs(a.rp), Math.abs(a.rs)), net = a.i;
      if (b) {
        b.evaluate(gb, vp + e, vs);
        net -= b.i;
        worst = Math.max(worst, Math.abs(b.rp), Math.abs(b.rs));
      }
      const miss = still ? 0 : r * (net - dc) - e;
      if (Math.max(worst, Math.abs(miss)) < TOLERANCE) return e;
      const da = a.respond(a.rp, a.rs, 0), pa = a.dp, sa = a.ds;
      let de = 0;
      if (!still) {
        const slope = a.respond(1, 0, 0) + (b ? b.respond(1, 0, 0) : 0);
        de = (miss + r * (da - (b ? b.respond(b.rp, b.rs, 0) : 0))) / (1 + r * slope);
      }
      const damp = k < 12 ? 1 : 0.5;
      a.dp = damp * (pa - a.pp * de); a.ds = damp * (sa - a.sp * de);
      a.move();
      if (b) {
        b.dp = damp * (b.pp * (b.rp + de) + b.ps * b.rs); b.ds = damp * (b.sp * (b.rp + de) + b.ss * b.rs);
        b.move();
      }
      e += damp * de;
    }
    if (still) throw new Unsettled("the stage's point did not settle");
    return this.search(ga, gb, vp, vs, dc);
  }

  /** The same by bisection on the emf: where the load line is flatter than the dip in the tube's curve, it crosses it more than once. */
  search(ga, gb, vp, vs, dc) {
    const { a, b, r } = this;
    let hi = 2 * vp + r * Math.abs(dc), lo = -hi;
    for (let k = 0; k < 60; k++) {
      const e = 0.5 * (lo + hi);
      this.point(ga, gb, vp, vs, dc, e, true);
      if (r * (a.i - (b ? b.i : 0) - dc) > e) lo = e; else hi = e;
    }
    return 0.5 * (lo + hi);
  }

  /**
   * The DC state's residuals and Jacobian from the means of a cycle's currents: `mean` [plates, screens,
   * the sides' difference, side A's plates], `slope` the same against each state variable.
   */
  balance(mean, slope, mode, F, J) {
    const { supply, screen, bias } = this.circuit, x = this.state, own = screen.volts !== undefined;
    J.fill(0);
    const row = (k, value, set) => { F[k] = value; for (let c = 0; c < STATE; c++) J[k * STATE + c] = set(c); };
    const unit = (k, c) => (k === c ? 1 : 0), p = [0, 0], s = [0, 0];
    supply.draw?.(x[VB], p);
    screen.draw?.(x[VS], s);
    const screens = mean[1] + s[0], load = mean[0] + p[0] + (own ? 0 : screens);
    const more = (c) => slope[c][1] + s[1] * unit(VS, c);
    this.loadA = load;
    if (supply.ich) {
      const o = [0, 0], r = supply.r ?? 0;
      charge(supply.ich, x[VB] + r * load, o);
      row(VB, o[0] - load, (c) => o[1] * unit(VB, c) + (o[1] * r - 1) * (slope[c][0] + p[1] * unit(VB, c) + (own ? 0 : more(c))));
    } else {
      row(VB, x[VB] - supply.volts, (c) => unit(VB, c));
    }
    row(VS, x[VS] - (own ? screen.volts : x[VB]) + screen.r * screens, (c) => unit(VS, c) - (own ? 0 : unit(VB, c)) + screen.r * more(c));
    if (mode === "cathode") row(VK, x[VK] - bias.rk * (mean[0] + mean[1]), (c) => unit(VK, c) - bias.rk * (slope[c][0] + slope[c][1]));
    else if (mode === "idle") row(VK, mean[3] - this.circuit.perSide * bias.idleA, (c) => slope[c][3]);
    else row(VK, 0, (c) => unit(VK, c));
    row(DC, x[DC] - mean[2], (c) => unit(DC, c) - slope[c][2]);
  }

  /** A Newton step on the DC state, no variable moving more than `reach` of itself. True once it is still. */
  step(F, J, reach) {
    const d = solveLinear(J, F, STATE), x = this.state;
    let scale = 1;
    for (const k of [VB, VS, VK]) if (d[k]) scale = Math.min(scale, (reach * Math.max(8, Math.abs(x[k]))) / Math.abs(d[k]));
    for (let k = 0; k < STATE; k++) x[k] -= scale * d[k];
    return Math.abs(d[VB]) + Math.abs(d[VS]) + Math.abs(d[VK]) + 100 * Math.abs(d[DC]) < 1e-5;
  }

  /** Idle: no signal, no emf. The cathodes' volts or the grids' bias are solved with the supply. */
  rest() {
    const { circuit: c, a, b, state: x } = this, own = c.screen.volts;
    const mode = c.bias.rk ? "cathode" : c.bias.idleA ? "idle" : "fixed", first = c.supply.volts ?? 0.5 * (c.supply.ich.vLo + c.supply.ich.vHi);
    x[VB] = first; x[VS] = own ?? 0.95 * first; x[DC] = 0;
    // From the hot side: the current bends upward with the grid's volts, so Newton comes down to the point without passing it.
    x[VK] = mode === "cathode" ? 0.04 * x[VS] : mode === "idle" ? -0.05 * x[VS] : 0;
    for (const s of [a, b]) if (s) { s.p = x[VB]; s.s = x[VS]; }
    const F = new Float64Array(STATE), J = new Float64Array(STATE * STATE), slope = Array.from({ length: STATE }, () => new Float64Array(4)), mean = new Float64Array(4);
    for (let k = 0; ; k++) {
      if (k === 200) throw new Unsettled("the stage did not settle at idle");
      const vk = mode === "cathode" ? x[VK] : 0, vg = mode === "fixed" ? c.bias.volts : mode === "idle" ? x[VK] : -vk;
      this.point(vg, vg, x[VB] - vk, x[VS] - vk, 0, 0, true);
      mean.set([a.i + (b ? b.i : 0), a.j + (b ? b.j : 0), a.i - (b ? b.i : 0), a.i]);
      for (let v = 0; v < STATE; v++) {
        const dg = v === VK && mode !== "fixed" ? (mode === "idle" ? 1 : -1) : 0, dk = v === VK && mode === "cathode" ? -1 : 0;
        const dp = (v === VB ? 1 : 0) + dk, ds = (v === VS ? 1 : 0) + dk;
        const ia = a.respond(dp, ds, dg), ja = a.dj, ib = b ? b.respond(dp, ds, dg) : 0, jb = b ? b.dj : 0;
        slope[v].set([ia + ib, ja + jb, ia - ib, ia]);
      }
      this.balance(mean, slope, mode, F, J);
      if (this.step(F, J, 0.3)) break;
    }
    const vk = mode === "cathode" ? x[VK] : 0;
    this.vg = mode === "fixed" ? c.bias.volts : mode === "idle" ? x[VK] : 0;
    // A grid over its cathode draws current, which has no place here: the tube can't idle that hot on these volts.
    if (this.vg > 0) throw new Unsettled("the idle current is past what the tubes draw at 0 V");
    if (mode === "idle") x[VK] = 0;
    this.rested = x.slice();
    const n = c.perSide, tube = (s) => ({ plateA: s.i / n, screenA: s.j / n, plateV: s.p, screenV: s.s, plateW: (s.i * s.p) / n, screenW: (s.j * s.s) / n });
    return { supplyV: x[VB], screenNodeV: x[VS], cathodeV: vk, gridV: this.vg - vk, dcA: x[DC], loadA: this.loadA, a: tube(a), b: b ? tube(b) : null };
  }

  /**
   * A sine of `amp` volts peak at each power grid, or "grid": the one whose peaks bring the grids to
   * 0 V against their cathodes, wherever the drive has moved those.
   */
  drive(amp) {
    const { circuit: c, a, b, state: x, wave: w } = this, mode = c.bias.rk ? "cathode" : "fixed", tied = amp === "grid" && mode === "cathode";
    if (amp === "grid" && !tied) amp = -this.vg;
    if (!this.memory) this.recall();
    const m = this.memory, F = new Float64Array(STATE), J = new Float64Array(STATE * STATE), mean = new Float64Array(4);
    const slope = Array.from({ length: STATE }, () => new Float64Array(4));
    for (let k = 0; ; k++) {
      if (k === 60) throw new Unsettled("the stage did not settle under drive");
      const vk = x[VK], peak = tied ? vk : amp;
      mean.fill(0);
      for (const s of slope) s.fill(0);
      for (let j = 0; j < POINTS; j++) {
        const at = j * 5, u = PHASE[j];
        a.p = m[at + 1]; a.s = m[at + 2];
        if (b) { b.p = m[at + 3]; b.s = m[at + 4]; }
        const e = this.point(this.vg - vk + peak * u, this.vg - vk - peak * u, x[VB] - vk, x[VS] - vk, x[DC], m[at]);
        m[at] = w.e[j] = e; m[at + 1] = w.pa[j] = a.p; m[at + 2] = w.sa[j] = a.s; w.ia[j] = a.i; w.ja[j] = a.j;
        if (b) { m[at + 3] = w.pb[j] = b.p; m[at + 4] = b.s; w.ib[j] = b.i; w.jb[j] = b.j; }
        const ib = b ? b.i : 0;
        mean[0] += a.i + ib; mean[1] += a.j + (b ? b.j : 0); mean[2] += a.i - ib; mean[3] += a.i;
        const load = this.r / (1 + this.r * (a.respond(1, 0, 0) + (b ? b.respond(1, 0, 0) : 0)));
        for (let v = 0; v < STATE; v++) {
          const dk = v === VK ? -1 : 0, dp = (v === VB ? 1 : 0) + dk, ds = (v === VS ? 1 : 0) + dk, ga = dk + (tied && dk ? u : 0), gb = dk - (tied && dk ? u : 0);
          const de = load * (a.respond(dp, ds, ga) - (b ? b.respond(dp, ds, gb) : 0) - (v === DC ? 1 : 0));
          const ia = a.respond(dp - de, ds, ga), ja = a.dj, iB = b ? b.respond(dp + de, ds, gb) : 0, jb = b ? b.dj : 0, s = slope[v];
          s[0] += ia + iB; s[1] += ja + jb; s[2] += ia - iB; s[3] += ia;
        }
      }
      for (let q = 0; q < 4; q++) { mean[q] /= POINTS; for (const s of slope) s[q] /= POINTS; }
      this.balance(mean, slope, mode, F, J);
      if (this.step(F, J, 0.3)) return this.report(tied ? x[VK] : amp);
    }
  }

  /** Every point of the next cycle starts from idle. */
  recall() {
    const { a, b } = this.idle;
    this.memory = new Float64Array(POINTS * 5);
    for (let j = 0; j < POINTS; j++) this.memory.set([0, a.plateV, a.screenV, b?.plateV ?? 0, b?.screenV ?? 0], j * 5);
    this.state.set(this.rested);
  }

  report(amp) {
    const { wave: w, state: x, r, pair } = this, n = this.circuit.perSide;
    const mean = (f) => { let s = 0; for (let j = 0; j < POINTS; j++) s += f(j); return s / POINTS; };
    const harmonics = COS.map((c, k) => (k ? 2 : 1) * mean((j) => w.e[j] * c[j]));
    let over = 0;
    for (let k = 2; k < HARMONICS; k++) over += harmonics[k] ** 2;
    const tube = (i, p, s, j) => ({ plateA: mean((k) => i[k]) / n, screenA: mean((k) => j[k]) / n, plateW: mean((k) => i[k] * p[k]) / n, screenW: mean((k) => j[k] * s[k]) / n, troughA: Math.min(...i) / n, peakA: Math.max(...i) / n });
    const sb = pair ? w.jb.map((j) => x[VS] - x[VK] - (j * this.circuit.stopper) / n) : null;
    return {
      amp, supplyV: x[VB], screenNodeV: x[VS], cathodeV: x[VK], dcA: x[DC],
      primaryW: mean((j) => w.e[j] ** 2) / r,      // into the reflected load, the secondary's own resistance included
      fundamentalW: harmonics[1] ** 2 / (2 * r),
      harmonics: harmonics.map((h) => h / harmonics[1]), distortion: Math.sqrt(over) / Math.abs(harmonics[1]),
      a: tube(w.ia, w.pa, w.sa, w.ja), b: pair ? tube(w.ib, w.pb, sb, w.jb) : null,
      wave: { phase: PHASE, emf: w.e.slice(), plateV: w.pa.slice(), plateA: w.ia.map((i) => i / n), screenV: w.sa.slice() },
    };
  }
}

/** A·x = b by elimination with partial pivoting; both are overwritten. */
function solveLinear(A, b, n) {
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(A[k * n + i]) > Math.abs(A[p * n + i])) p = k;
    if (p !== i) {
      for (let j = 0; j < n; j++) [A[i * n + j], A[p * n + j]] = [A[p * n + j], A[i * n + j]];
      [b[i], b[p]] = [b[p], b[i]];
    }
    for (let k = i + 1; k < n; k++) {
      const f = A[k * n + i] / A[i * n + i];
      if (!f) continue;
      for (let j = i; j < n; j++) A[k * n + j] -= f * A[i * n + j];
      b[k] -= f * b[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let j = i + 1; j < n; j++) b[i] -= A[i * n + j] * b[j];
    b[i] /= A[i * n + i];
  }
  return b;
}
