/**
 * The lab's sound (AudioWorklet-safe): a listening front end in the shared amp engine, with that
 * engine's own crossfades, then one power stage in the kernel at four times the rate, always one.
 *
 * A part changes in place, in the middle of a note (`StageKernel.change`). Where that would thump
 * (another tube, another tap), the sound dips for a few milliseconds around it. A stage the running
 * one can't hand over to, or one with its Master or its bias wired another way, starts from rest behind the same dip, once the front end's crossfade is over.
 */

import { LabAmpEngine } from "../../../src/lab/dsp/amp-engine.js";
import { Oversampler, oversamplingFactor } from "../../../src/lab/dsp/snapshot-chain.js";
import { FRONT_NETWORK } from "./front-network.js";
import { StageKernel } from "./stage-kernel.js";

export const POWER_DEFAULTS = Object.freeze({
  dipMs: 5,
  riseMs: 8,
  /** How fast the drive and the playback gain move. */
  smoothingMs: 15,
  maxBlock: 128,
});

/**
 * @typedef {Object} StageSpec
 * @property {object} program  dsp/stage-program.js
 * @property {number} lift     drive over the front end's loaded volts: the circuit loads its own source again
 * @property {number} level    playback gain on the speaker's volts, its sign the stage's
 * @property {boolean} [abrupt]  the change would thump in place
 * @property {boolean} [fresh]   the circuit is wired another way: it starts from rest, behind the dip
 * @property {number} [master]  the drive's gain with this stage (`setMaster`)
 */

export class PowerEngine {
  constructor(fs, options = {}) {
    const o = { ...POWER_DEFAULTS, ...options };
    this.fs = fs;
    this.factor = oversamplingFactor(fs);
    this.front = new LabAmpEngine(fs, FRONT_NETWORK, { maxBlock: o.maxBlock, maxSnapshots: 40, ...o.front });
    this.kernel = new StageKernel();
    this.os = new Oversampler(fs);
    this.fall = 1 / Math.max(1, Math.round((o.dipMs / 1e3) * fs));
    this.rise = 1 / Math.max(1, Math.round((o.riseMs / 1e3) * fs));
    this.ease = 1 - Math.exp(-1 / ((o.smoothingMs / 1e3) * fs));
    /** @type {StageSpec | null} */
    this.stage = null;
    this.next = null;
    this.sign = 1;
    this.master = this.masterNow = 1;
    this.lift = this.level = 1;
    /** The dip: 1 open, 0 shut. */
    this.open = 0;
    this.points = 0;
    /** Counts what is heard of another kind: a front end faded in, a stage behind its dip. */
    this.changes = 0;
    this.fading = false;
    this.resets = 0;
    this.alloc(o.maxBlock);
  }

  alloc(n) {
    this.block = n;
    this.volts = new Float64Array(n);
    this.tap = new Float64Array(n);
    this.high = new Float64Array(this.factor * n);
    this.os.alloc(n);
    this.traced = new Float32Array(2 * this.factor * n);
    this.speaker = new Float32Array(this.factor * n);
    this.fed = new Float32Array(this.factor * n);
  }

  /** Another channel can come out the other way up. The stage takes that as it would another stage: behind its dip, once the channel is heard. */
  setFront(spec) {
    this.front.setSpec(spec);
    this.nextSign = spec.sign;
    if (!this.stage || spec.sign === this.sign) return;
    if (this.next) this.next.abrupt = true; else this.next = { ...this.stage, abrupt: true, fresh: false, master: this.master };
  }

  /** @param {StageSpec} spec  one still waiting for its dip leaves it to this one */
  setStage(spec) {
    this.kernel.learn(spec.program.tables);   // now: a stage that is replaced before its turn may be the only one with them
    this.next = { ...spec, abrupt: spec.abrupt || !!this.next?.abrupt, fresh: spec.fresh || !!this.next?.fresh, master: spec.master ?? this.next?.master };
  }

  /** The Lab level master: a plain gain on the drive, no pot in the circuit. With a stage waiting, it goes in with that one. */
  setMaster(gain) {
    const g = Number.isFinite(gain) ? gain : 0;
    if (this.next) this.next.master = g; else this.master = g;
  }

  /** Whether the next stage goes in without a dip. */
  get smooth() { return this.stage && !this.next.abrupt && !this.next.fresh && this.kernel.follows(this.next.program); }

  take() {
    const spec = this.next, inPlace = this.stage && !spec.fresh && this.kernel.follows(spec.program);
    this.master = spec.master ?? this.master;
    if (!inPlace || spec.abrupt) this.changes++;
    if (inPlace) this.kernel.change(spec.program);
    else {
      this.kernel.load(spec.program);
      this.os.reset();
      this.masterNow = 0;   // the drive fades in: a step would thump
      this.level = spec.level;
      this.lift = spec.lift;
    }
    if (this.nextSign !== undefined && this.nextSign !== this.sign) {
      this.sign = this.nextSign;
      this.masterNow = 0;   // as above
    }
    this.stage = spec;
    this.next = null;
  }

  /**
   * One block. What it traced, at `factor` times the rate, `points` of each: `traced` one power tube's plate volts and amps in
   * turn, `speaker` the volts on the speaker and `fed` the front end's that made them, the way up the sound is. @param {Object<string, Float32Array>} knobs  the front end's
   * `tap`: the drive into the inverter's input, volts.
   */
  process(input, out, n, knobs) {
    if (n > this.block) this.alloc(n);
    const { volts, high, factor, front, kernel } = this;
    front.process(input, volts, this.tap, n, knobs);
    if (this.fading && !front.switching) this.changes++;
    this.fading = front.switching;
    // A stage for another front end waits for that one to be heard, and behind the dip for the one before to be gone:
    // its volts are not this stage's, least of all at a single-ended amp's jack.
    if (this.next && front.next < 0 && (this.smooth || (this.open === 0 && !front.switching))) this.take();
    const { stage } = this;
    if (!stage) { out.fill(0, 0, n); this.points = 0; return; }

    const { ease } = this;
    let { masterNow: m, lift, level, open } = this;
    for (let i = 0; i < n; i++) {
      m += ease * (this.master - m);
      lift += ease * (stage.lift - lift);
      volts[i] *= this.sign * m * lift;
    }
    this.masterNow = m;
    this.lift = lift;
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(volts[i]));
    this.peak = Math.max(this.peak ?? 0, peak);

    this.os.up(volts, high, n);
    for (let k = 0; k < factor * n; k++) this.fed[k] = (this.sign / lift) * high[k];
    const changing = !!kernel.next;   // in place, at this block's end: until then it is the stage before
    const points = kernel.run(high, factor * n, 1);
    // The kernel's current is a side's: one tube's is what the plate curves show.
    const trace = kernel.trace(points), { perSide } = kernel.program, up = this.sign * Math.sign(stage.level);
    for (let k = 0; k < 2 * points; k += 2) { this.traced[k] = trace[k]; this.traced[k + 1] = trace[k + 1] / perSide; }
    for (let k = 0; k < points; k++) this.speaker[k] = up * high[k];
    this.points = points;
    this.os.down(high, volts, n);

    const step = this.next && !this.smooth && front.next < 0 ? -this.fall : changing ? 0 : this.rise;
    let finite = true;
    for (let i = 0; i < n; i++) {
      level += ease * (stage.level - level);
      open = Math.min(1, Math.max(0, open + step));
      const x = volts[i] * this.sign * level * (0.5 - 0.5 * Math.cos(Math.PI * open));
      out[i] = x;
      if (!Number.isFinite(x)) finite = false;
    }
    this.level = level;
    this.open = open;
    if (!finite) {
      out.fill(0, 0, n);
      kernel.load(stage.program);
      this.os.reset();
      this.open = 0;
      this.resets++;
    }
  }

  /** What the supply and the bias are doing now: the circuit's probes after the last sample, in volts. */
  takeMeters() {
    const { kernel, stage } = this, peak = this.peak ?? 0;
    this.peak = 0;
    if (!stage) return null;
    return { drive: peak, supply: kernel.probe(1), screens: kernel.probe(2), inverter: kernel.probe(3), cathode: kernel.probe(4), late: kernel.late };
  }
}
