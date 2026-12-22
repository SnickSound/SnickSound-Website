/**
 * Whole-amp DSP engine (each lab's AudioWorklet processor):
 *   DI → up → pre-stack snapshot → NetworkEngine → post-stack snapshot → down
 * Runs in one oversampled domain (176.4–192 kHz) and outputs playback plus a
 * stack tap (volts / `TAP_VOLTS_FS`, or full-scale DI→stack when bypassed).
 *
 * Dual lanes keep knob/part changes smoothed inside the active lane, while
 * snapshot or family switches load the idle lane, run a silent `leadMs` lead-in,
 * and crossfade over `crossfadeMs` (raised-cosine) with old-lane knobs held.
 * `bypassSpec` runs without snapshot stages using fixed makeup; AudioWorklet-safe.
 * Each lane applies its spec's `makeupTrimDb` last (after the makeup and the
 * tap), smoothed within a lane and switched with it, so an A/B level match
 * changes with the sound. `LabAmpEngine` runs any lab's network in the stack's place
 * (`Network` in network-engine.js). A snapshot whose stages follow the stack's load (a
 * curve `family`) gets it each block, and at once when its lane loads.
 */

import { NetworkEngine, ENGINE_DEFAULTS } from "./network-engine.js";
import { Snapshot, Oversampler, oversamplingFactor } from "./snapshot-chain.js";

export const AMP_DEFAULTS = Object.freeze({
  /**
   * Silent run-in of a new lane before it fades in. After 50 ms the
   * slowest stack mode (AB763 bass network, plate-driven) is within −50 dB
   * of settled, and the fade hides the rest. The snapshot's 5–8 Hz filters
   * and 8 Hz DC blocker have 20–33 ms time constants: they matter after an
   * asymmetric clipper, whose DC shift they carry. The JCM800's cold clipper
   * feeds a 7 Hz coupling cap: its HI LOW → HI HIGH switch on nominal DI is
   * −35 dB from an ideal fade after 50 ms, −62 dB after 100 ms.
   */
  leadMs: 100,
  crossfadeMs: 30,
  /** Makeup trim changes within a lane: one-pole, as the stack's own part changes. */
  trimSmoothingMs: ENGINE_DEFAULTS.smoothingMs,
  maxBlock: ENGINE_DEFAULTS.maxBlock,
  /** Verification only: run stack alone without snapshot stages/makeup (`bypassSpec` is user bypass). */
  bypassSnapshot: false,
  /** Snapshots a lane keeps, the last used ones, for a lab with more versions of an amp than it can hold. */
  maxSnapshots: Infinity,
  engine: {},
});

/**
 * Knob arrays for a lane that holds its knob targets (a lane fading out):
 * an empty object rather than null, so the knob argument keeps one type.
 */
const HOLD = Object.freeze({});

/** Volts at the stack output that read as digital full scale on the tap. */
export const TAP_VOLTS_FS = 100;

class Lane {
  constructor(fs, network, o) {
    this.fs = fs;
    this.factor = oversamplingFactor(fs);
    this.maxBlock = o.maxBlock;
    this.bypass = o.bypassSnapshot;
    /** Up at the DI and down at the output (separate filter states). */
    this.os = new Oversampler(fs);
    /** Down for the tap. Not needed when bypassed: the tap is the output. */
    this.osTap = new Oversampler(fs);
    // The stack runs at the oversampled rate; knob AudioParam arrays stay at
    // the context rate, one value per `factor` stack samples.
    this.stack = new NetworkEngine(this.factor * fs, network,
      { maxBlock: this.factor * o.maxBlock, knobStride: this.factor, ...o.engine });
    /** Snapshots built by this lane, by id (switching back reuses them). */
    this.snapshots = new Map();
    this.maxSnapshots = o.maxSnapshots;
    this.snapshot = null;
    this.id = null;
    /** Playback gain of a bypass lane (after the tap); 1 otherwise. */
    this.gain = 1;
    /** Makeup trim (linear): the spec's target and the gain applied now. */
    this.trim = 1;
    this.trimGain = 1;
    this.trimCoef = 1 - Math.exp(-1 / (o.trimSmoothingMs * 1e-3 * fs));
    this._alloc(o.maxBlock);
  }

  /** The verification-only bypass is the exact stack: no makeup, no trim. */
  _trimOf(spec) {
    const db = spec.makeupTrimDb ?? 0;
    return this.bypass || !Number.isFinite(db) ? 1 : 10 ** (db / 20);
  }

  /**
   * A spec for the circuit this lane already runs: the stack smooths to it,
   * and so does the trim (`snap`: at once, for a lane not heard yet).
   */
  retarget(spec, snap = false) {
    this.stack.setSpec(spec);
    this.trim = this._trimOf(spec);
    if (snap) this.trimGain = this.trim;
  }

  _applyTrim(out, n) {
    const t = this.trim;
    let g = this.trimGain;
    if (g === t) {
      if (t !== 1) for (let i = 0; i < n; i++) out[i] *= t;
      return;
    }
    const a = this.trimCoef;
    for (let i = 0; i < n; i++) {
      g += a * (t - g);
      out[i] *= g;
    }
    // Settled within −120 dB: hold the target exactly (1 skips the loop).
    this.trimGain = Math.abs(t - g) <= 1e-6 * t ? t : g;
  }

  _alloc(n) {
    this.block = n;
    this._in = new Float64Array(this.factor * n);    // oversampled DI → stack input
    this._st = new Float64Array(this.factor * n);    // stack output → power stage output
    this.os.alloc(n);
    this.osTap.alloc(n);
    for (const snap of this.snapshots.values()) snap.alloc(n);
  }

  load(spec) {
    this.os.reset();
    this.osTap.reset();
    this.gain = 1;
    this.trim = this.trimGain = this._trimOf(spec);
    if (this.bypass) {
      this.snapshot = null;
      this.id = "bypass";
    } else if (spec.snapshot.bypass) {
      this.snapshot = null;
      this.id = spec.snapshot.id;
      this.gain = 10 ** (spec.snapshot.makeupDb / 20);
    } else {
      const s = spec.snapshot;
      let snap = this.snapshots.get(s.id);
      if (!snap) {
        snap = new Snapshot(s, this.fs, Math.max(this.maxBlock, this.block));
      } else {
        this.snapshots.delete(s.id);
      }
      // Last used last: the first is the one to drop.
      this.snapshots.set(s.id, snap);
      if (this.snapshots.size > this.maxSnapshots) this.snapshots.delete(this.snapshots.keys().next().value);
      snap.reset();
      this.snapshot = snap;
      this.id = s.id;
    }
    this.stack.restart(spec);
    if (this.snapshot?.follows) this.snapshot.followLoad(this.stack.probedLoad, true, this.stack.probedDrift);
  }

  /**
   * @param input  DI block (full scale)
   * @param out    playback output
   * @param tap    stack output, volts / TAP_VOLTS_FS (or exact when bypassed,
   *               before the bypass makeup); never trimmed
   * @param knobs  AudioParam arrays by name; HOLD (no arrays) keeps the knob targets
   */
  process(input, out, tap, n, knobs) {
    if (n > this.block) this._alloc(n);
    const snap = this.snapshot, x = this._in, st = this._st, m = this.factor * n;
    this.os.up(input, x, n);
    if (!snap) {
      this.stack.process(x, st, m, knobs);
      this.os.down(st, out, n);
      for (let i = 0; i < n; i++) tap[i] = out[i];
      const g = this.gain;
      if (g !== 1) for (let i = 0; i < n; i++) out[i] *= g;
      this._applyTrim(out, n);
      return;
    }
    // Stages before the stack that follow its load read the last block's (control rate, as the knobs).
    if (snap.follows) snap.followLoad(this.stack.probedLoad, false, this.stack.probedDrift);
    snap.processPre(x, m);
    this.stack.process(x, st, m, knobs);
    this.osTap.down(st, tap, n);
    const k = 1 / TAP_VOLTS_FS;
    for (let i = 0; i < n; i++) tap[i] *= k;
    snap.processPost(st, m);
    this.os.down(st, out, n);
    snap.finish(out, n);
    this._applyTrim(out, n);
  }
}

export class LabAmpEngine {
  /**
   * @param {number} fs  context sample rate
   * @param {import('./network-engine.js').Network} network  the lab's modeled circuits and knobs
   * @param {Partial<typeof AMP_DEFAULTS>} [options]
   */
  constructor(fs, network, options = {}) {
    const o = { ...AMP_DEFAULTS, ...options };
    this.fs = fs;
    this.lanes = [new Lane(fs, network, o), new Lane(fs, network, o)];
    this.active = 0;
    /** Index of the lane in its lead-in, or −1. */
    this.next = -1;
    this.leadLength = Math.max(1, Math.round(o.leadMs * 1e-3 * fs));
    this.leadPos = 0;
    this.fadeLength = Math.max(1, Math.round(o.crossfadeMs * 1e-3 * fs));
    this.fadePos = -1;
    this.incoming = null;
    this.pending = null;
    this.bypass = o.bypassSnapshot;
    this.maxBlock = o.maxBlock;
    this._alloc(o.maxBlock);
    this.inputPeak = 0;
    this.stats = { switches: 0, resets: 0 };
  }

  _alloc(n) {
    this._a = new Float64Array(n); this._b = new Float64Array(n);
    this._ta = new Float64Array(n); this._tb = new Float64Array(n);
    this._zeros = new Float64Array(n);
    this._clean = new Float64Array(n);
  }

  /**
   * Pre-compile and exercise `specs` in both lanes before audio starts so the
   * first switch doesn't build tables or compile circuits on the audio thread.
   * @param {Array<Object>} specs
   */
  prepare(specs) {
    if (this.bypass) return;
    const n = this.maxBlock, z = this._zeros;
    for (const lane of this.lanes) {
      for (const spec of specs) {
        lane.load(spec);
        lane.process(z, this._a, this._ta, n, HOLD);
        lane.process(z, this._a, this._ta, n, HOLD);
      }
      lane.snapshot = null;
      lane.id = null;
    }
  }

  setSpec(spec) { this.incoming = spec; }

  takeInputPeak() {
    const p = this.inputPeak;
    this.inputPeak = 0;
    return p;
  }

  /** Peak input / smaller clip limit per chain-strip `led` block since last call (empty when bypassed). */
  takeDrive() {
    const out = {};
    const snap = this.lane.snapshot;
    if (!snap) return out;
    for (const chain of [snap.pre, snap.post]) {
      for (const d of chain.takeDrive()) out[d.led] = Math.max(out[d.led] ?? 0, d.drive);
    }
    return out;
  }

  get switching() { return this.next >= 0 || this.fadePos >= 0; }
  get lane() { return this.lanes[this.active]; }

  _laneId(spec) { return this.bypass ? "bypass" : spec.snapshot.id; }

  _applySpec(spec) {
    const id = this._laneId(spec);
    const cur = this.lane;
    if (cur.id === null) {
      cur.load(spec);
      return;
    }
    if (this.next >= 0) {
      // A lane is in its lead-in and not heard yet: retarget it freely.
      const nx = this.lanes[this.next];
      if (id === cur.id) {
        this.next = -1;
        cur.retarget(spec);
      } else if (id === nx.id) {
        nx.retarget(spec, true);
      } else {
        nx.load(spec);
        this.leadPos = 0;
      }
      return;
    }
    if (this.fadePos >= 0) {
      // During a fade only the incoming lane takes changes; another switch
      // waits for the fade, and then only the latest spec counts.
      if (id === cur.id && !this.pending) cur.retarget(spec);
      else this.pending = spec;
      return;
    }
    if (id === cur.id) {
      cur.retarget(spec);
      return;
    }
    this.next = 1 - this.active;
    this.lanes[this.next].load(spec);
    this.leadPos = 0;
    this.stats.switches++;
  }

  /**
   * Run one block.
   * @param {Float32Array|Float64Array|null} input  DI, null = silence
   * @param {Float32Array|Float64Array} out  playback signal
   * @param {Float32Array|Float64Array|null} tap  stack output (may be null)
   * @param {number} n
   * @param {Object<string, Float32Array>} [knobs]  AudioParam arrays by name
   */
  process(input, out, tap, n, knobs) {
    if (n > this._a.length) this._alloc(n);
    if (!input) input = this._zeros;
    if (this.pending && !this.switching) {
      const spec = this.pending;
      this.pending = null;
      this._applySpec(spec);
    }
    if (this.incoming) {
      const spec = this.incoming;
      this.incoming = null;
      this._applySpec(spec);
    }

    let peak = this.inputPeak, finiteIn = true;
    for (let i = 0; i < n; i++) {
      const a = input[i] < 0 ? -input[i] : input[i];
      if (a > peak) peak = a;
      if (!(a < Infinity)) finiteIn = false;
    }
    if (!finiteIn) {
      // A bad input sample would poison the filter states: treat it as silence.
      const clean = this._clean;
      peak = this.inputPeak;
      for (let i = 0; i < n; i++) {
        clean[i] = Number.isFinite(input[i]) ? input[i] : 0;
        const a = Math.abs(clean[i]);
        if (a > peak) peak = a;
      }
      input = clean;
    }
    this.inputPeak = peak;

    const A = this._a, TA = this._ta, B = this._b, TB = this._tb;
    const cur = this.lane;
    // The knob params belong to the latest spec. While one for another lane
    // waits for this fade to end (an A/B switch straight back), they are that
    // lane's positions: the lane fading in keeps its own.
    const own = this.pending && this._laneId(this.pending) !== cur.id ? HOLD : knobs;
    if (this.next >= 0) {
      // Lead-in: the new lane runs unheard; the old one plays on, knobs held.
      this.lanes[this.next].process(input, B, TB, n, knobs);
      cur.process(input, A, TA, n, HOLD);
      this.leadPos += n;
      if (this.leadPos >= this.leadLength) {
        this.active = this.next;
        this.next = -1;
        this.fadePos = 0;
      }
    } else if (cur.id !== null) {
      cur.process(input, A, TA, n, own);
    } else {
      A.fill(0, 0, n); TA.fill(0, 0, n);
    }

    if (this.fadePos >= 0 && this.lane === cur) {
      this.lanes[1 - this.active].process(input, B, TB, n, HOLD);
      const len = this.fadeLength;
      let pos = this.fadePos;
      for (let i = 0; i < n; i++) {
        // Raised cosine, weights sum to one (both lanes carry the same DI).
        const w = pos >= len ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * pos) / len);
        out[i] = w * A[i] + (1 - w) * B[i];
        if (tap) tap[i] = w * TA[i] + (1 - w) * TB[i];
        pos++;
      }
      this.fadePos = pos >= len ? -1 : pos;
    } else {
      for (let i = 0; i < n; i++) out[i] = A[i];
      if (tap) for (let i = 0; i < n; i++) tap[i] = TA[i];
    }

    let finite = true;
    for (let i = 0; i < n; i++) if (!Number.isFinite(out[i]) || (tap && !Number.isFinite(tap[i]))) { finite = false; break; }
    if (!finite) {
      out.fill(0, 0, n);
      if (tap) tap.fill(0, 0, n);
      for (const lane of this.lanes) if (lane.id !== null) lane.load(lane.stack.current.spec);
      this.stats.resets++;
    }
  }
}

/** Quick switches a rehearsal makes, one block each: two already do most of it. */
const REHEARSED_SWITCHES = 6;

/**
 * Switches a throwaway engine between two circuits, before the audio starts: the
 * first load of another circuit runs slow until the JS engine has compiled its code,
 * and would fall in the block of the first switch heard. `spec` and `other` share
 * their snapshot and differ in their circuit's key.
 */
export function rehearseSwitches(fs, network, [spec, other], options) {
  const e = new LabAmpEngine(fs, network, options), n = e.maxBlock, z = new Float64Array(n), out = new Float64Array(n), tap = new Float64Array(n);
  for (let i = 0; i <= REHEARSED_SWITCHES; i++) {
    e.setSpec(i % 2 ? other : spec);
    e.process(z, out, tap, n);
  }
}
