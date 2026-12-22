/**
 * Real-time engine for a lab's modeled network (AudioWorklet-safe, Node-testable; spec §4.C):
 * `NetworkEngine` runs whatever `Network` it is given, `StackEngine` is Tone Stack Lab's.
 *
 * - Knob dials (0..10) and component values are one-pole smoothed at control rate
 *   (linear for dials, log-domain for parts); matrices rebuild only while moving,
 *   carrying over physical capacitor-voltage state.
 * - Topology, preset, or taper changes load a second slot and warm its state
 *   on the last 100 ms of input, spread over the next `warmupMs` (the old
 *   circuit plays on, knobs held), then crossfade with unity-sum gains. A
 *   stack with slower modes sets its own preroll and warm-up (its topology's
 *   `warmup`).
 * - Buffers preallocated; circuits compile on first use per topology key.
 */

import { ToneStackCircuit, STACK_VALUE_IDS, LONGEST_WARMUP } from "../models/topologies.js";
import { taper } from "../../../src/lab/models/tapers.js";
import { StateSpaceModel } from "../../../src/lab/dsp/statespace.js";

/**
 * @typedef {Object} StackSpec  (built by `audioSpec` in models/config.js)
 * @property {string} key       topology key; a change forces a crossfade
 * @property {string} topology  the stack's topology ("tmb", "skyliner")
 * @property {Object} options   ToneStackCircuit options for that key
 * @property {string} preset    preset id; a change forces a crossfade
 * @property {number} [makeupDb]  gain after the stack (default 0 dB). The
 *           lab leaves it out: playback makeup belongs to the snapshot, after
 *           the post-stack stages (`AmpEngine`)
 * @property {Object<string, number>} values  component values (SI units)
 * @property {Object<string, string>} tapers  pot tapers by fraction key (`FRACTION_OF`),
 *           only for the pots the stack has (the other knobs are held)
 * @property {Object<string, number>} knobs  dial positions by knob (`KNOB_IDS`) to
 *           start a new circuit at (0..10)
 */

/**
 * @typedef {Object} Network  what a lab gives the engine
 * @property {readonly string[]} knobs      knob ids, in AudioParam order
 * @property {readonly string[]} fractions  each knob's pot-fraction key, in the same order
 * @property {readonly string[]} values     every component value its topologies read
 * @property {{prerollMs: number, warmupMs: number}} longestWarmup  over its topologies (0 without any)
 * @property {(topology: string, options: Object) => import('../models/topologies.js').NetworkCircuit} create
 */

/** Tone Stack Lab's knobs in AudioParam order and their pot-fraction keys (the 5E3's last). */
export const KNOB_IDS = Object.freeze(["treble", "mid", "bass", "volume", "brightVolume", "normalVolume", "tone"]);
export const FRACTION_OF = Object.freeze(["t", "m", "l", "v", "vb", "vn", "tn"]);

/** @type {Network} */
export const TONE_STACK = Object.freeze({
  knobs: KNOB_IDS, fractions: FRACTION_OF, values: STACK_VALUE_IDS, longestWarmup: LONGEST_WARMUP,
  create: (topology, options) => new ToneStackCircuit(topology, options),
});

export const ENGINE_DEFAULTS = Object.freeze({
  smoothingMs: 25,
  crossfadeMs: 30,
  /**
   * Input history replayed on switch to warm capacitors (−69 dB worst-case at 100 ms).
   */
  prerollMs: 100,
  /**
   * Real time the preroll's replay is spread over, catching up with the live
   * input: each block then runs (1 + prerollMs / warmupMs) blocks' worth
   * through the new circuit, never the whole preroll at once.
   */
  warmupMs: 20,
  controlRateHz: 3000,
  maxBlock: 128,
  /** Per-sample matrix ramp between rebuilds (off in some tests). */
  ramp: true,
  /**
   * Stack samples per knob AudioParam sample: the oversampling factor when
   * the engine runs at the oversampled rate (`AmpEngine`), 1 otherwise.
   */
  knobStride: 1,
});

const SNAP_ROT = 1e-6;      // dial units
const SNAP_LOG = 1e-9;      // |ln(target / current)|

class Slot {
  /** @param {Network} network */
  constructor(network) {
    this.network = network;
    const { knobs, fractions, values } = network;
    this.circuits = new Map();
    this.stack = null;
    this.model = null;
    this.spec = null;
    this.ok = false;
    this.gain = 1;
    // Engine parameters handed to `apply`. All keys exist from the start so
    // the object keeps one shape.
    this.params = {};
    for (const id of fractions) this.params[id] = 0;
    for (const id of values) this.params[id] = 0;
    this.has = new Uint8Array(values.length);
    this.value = new Float64Array(values.length);
    this.valueTarget = new Float64Array(values.length);
    this.dial = new Float64Array(knobs.length);
    this.dialTarget = new Float64Array(knobs.length);
    this.tapers = knobs.map(() => "B");
    // Knobs the stack has (a taper in its spec). The others are held: their
    // params may move (the worklet has one per knob), but the stack doesn't read them.
    this.hasKnob = new Uint8Array(knobs.length);
    /** The load at its topology's probe (ohms), solved on each rebuild; NaN without one. */
    this.probed = NaN;
    /**
     * With a driven probe (two tubes played at once): each tube's load and its grid's level,
     * [load0, level0, load1, level1], from the last solve that held (`drives`).
     */
    this.drift = new Float64Array(4);
    this.drives = false;
  }

  load(spec) {
    const { knobs, fractions } = this.network;
    let entry = this.circuits.get(spec.key);
    if (!entry) {
      const stack = this.network.create(spec.topology, spec.options);
      entry = { stack, model: new StateSpaceModel(stack.circuit) };
      this.circuits.set(spec.key, entry);
    }
    this.stack = entry.stack;
    this.model = entry.model;
    this.spec = spec;
    this.probed = NaN;
    this.drives = false;
    this.gain = 10 ** ((spec.makeupDb ?? 0) / 20);
    for (let j = 0; j < knobs.length; j++) {
      const id = fractions[j];
      this.hasKnob[j] = spec.tapers[id] !== undefined ? 1 : 0;
      this.tapers[j] = spec.tapers[id] ?? "B";
      const d = clampDial(spec.knobs[knobs[j]] ?? 10);
      this.dial[j] = d;
      this.dialTarget[j] = d;
    }
    this.setTargets(spec, true);
    this.model.reset();
    this.ok = this.rebuild();
  }

  setTargets(spec, snap) {
    const ids = this.network.values;
    this.spec = spec;
    for (let i = 0; i < ids.length; i++) {
      const v = spec.values[ids[i]];
      const present = typeof v === "number" && v > 0 && Number.isFinite(v);
      this.has[i] = present ? 1 : 0;
      if (!present) continue;
      this.valueTarget[i] = v;
      if (snap || !(this.value[i] > 0)) this.value[i] = v;
    }
  }

  smooth(a) {
    let moved = false;
    for (let j = 0; j < this.dial.length; j++) {
      if (!this.hasKnob[j]) continue;
      const d = this.dialTarget[j] - this.dial[j];
      if (d === 0) continue;
      moved = true;
      this.dial[j] = Math.abs(d) < SNAP_ROT ? this.dialTarget[j] : this.dial[j] + a * d;
    }
    for (let i = 0; i < this.value.length; i++) {
      if (!this.has[i] || this.value[i] === this.valueTarget[i]) continue;
      moved = true;
      const r = Math.log(this.valueTarget[i] / this.value[i]);
      this.value[i] = Math.abs(r) < SNAP_LOG ? this.valueTarget[i] : this.value[i] * Math.exp(a * r);
    }
    return moved;
  }

  /**
   * Rebuild discrete model from current values (ramping over `rampSamples` if > 0);
   * keeps prior matrices on singularity and returns false.
   */
  rebuild(rampSamples = 0) {
    const p = this.params, { fractions, values } = this.network;
    for (let i = 0; i < values.length; i++) if (this.has[i]) p[values[i]] = this.value[i];
    for (let j = 0; j < fractions.length; j++) {
      if (!this.hasKnob[j]) continue;
      p[fractions[j]] = taper(this.tapers[j], this.dial[j] / 10);
    }
    this.stack.apply(p);
    if (this.stack.probe) {
      // A failed solve keeps the last load.
      const probe = this.stack.probe, z = probe.solve();
      if (z > 0 && z < Infinity) {
        this.probed = z;
        if (probe.loads) {
          const d = this.drift;
          d[0] = probe.loads[0]; d[1] = probe.levels[0]; d[2] = probe.loads[1]; d[3] = probe.levels[1];
          this.drives = true;
        }
      }
    }
    const m = this.model;
    if (rampSamples > 0) m.snapshot();
    if (m.update() && m.discretize(this.fs)) {
      if (rampSamples > 0) m.beginRamp(rampSamples);
      return true;
    }
    if (rampSamples > 0) m.restoreSnapshot();
    return false;
  }
}

function clampDial(v) {
  return v >= 10 ? 10 : v > 0 ? v : 0;
}

function sameTapers(a, b, fractions) {
  for (let j = 0; j < fractions.length; j++) if (a[fractions[j]] !== b[fractions[j]]) return false;
  return true;
}

/** Same compiled circuit: a change of key, preset or tapers needs a new slot. */
function sameCircuit(a, b, { fractions }) {
  return a.key === b.key && a.preset === b.preset && sameTapers(a.tapers, b.tapers, fractions);
}

export class NetworkEngine {
  /**
   * @param {number} fs sample rate (Hz)
   * @param {Network} network
   * @param {Partial<typeof ENGINE_DEFAULTS>} [options]
   */
  constructor(fs, network, options = {}) {
    const o = { ...ENGINE_DEFAULTS, ...options };
    this.fs = fs;
    this.network = network;
    this.controlPeriod = Math.max(1, Math.round(fs / o.controlRateHz));
    this.smoothA = 1 - Math.exp(-this.controlPeriod / (o.smoothingMs * 1e-3 * fs));
    this.fadeLength = Math.max(1, Math.round(o.crossfadeMs * 1e-3 * fs));
    this.ramp = !!o.ramp;
    this.knobStride = Math.max(1, Math.round(o.knobStride));

    this.slots = [new Slot(network), new Slot(network)];
    for (const s of this.slots) s.fs = fs;
    this.active = 0;
    this.fadePos = -1;          // samples into the current crossfade, −1 if none
    this.incoming = null;       // latest spec not yet applied
    this.pending = null;        // a crossfade-type spec waiting for the current fade
    this.knobTarget = new Float64Array(network.knobs.length).fill(5);
    this.untilControl = 0;

    const preroll = Math.max(1, Math.round(o.prerollMs * 1e-3 * fs));
    const warmup = Math.max(1, Math.round(o.warmupMs * 1e-3 * fs));
    this._preroll0 = preroll;
    this._warmup0 = warmup;
    // The input history holds the longest preroll any stack asks for.
    this.history = new Float64Array(Math.max(preroll, Math.round(network.longestWarmup.prerollMs * 1e-3 * fs)));
    this.historyPos = 0;
    this._warmupMax = Math.max(warmup, Math.round(network.longestWarmup.warmupMs * 1e-3 * fs));

    // Warm-up of a new circuit: the last `prerollLength` samples of input,
    // oldest first, then each block's input as it arrives; `warmPos` samples
    // of it already run through. The lengths are the last switch's: the
    // engine's, or the incoming stack's own (`_useWarmup`).
    this.prerollLength = preroll;
    this.warmupLength = warmup;
    this.warmRatio = preroll / warmup;
    this.warming = false;
    this.warmPos = 0;
    this.warmEnd = 0;

    this._alloc(o.maxBlock);
    this.inputPeak = 0;
    this.stats = { rebuilds: 0, fades: 0, resets: 0 };
  }

  _alloc(n) {
    this._bufA = new Float64Array(n);
    this._bufB = new Float64Array(n);
    this._zeros = new Float32Array(n);
    // The warm-up catches up within its warm-up length + one block of input.
    const warm = new Float64Array(this.history.length + this._warmupMax + 2 * n);
    if (this.warming) warm.set(this._warmBuf.subarray(0, this.warmEnd));
    this._warmBuf = warm;
  }

  setSpec(spec) { this.incoming = spec; }

  /**
   * Start over on `spec` at once, with no crossfade and empty capacitors:
   * for an engine that is not being heard yet (`AmpEngine` warms it on the
   * recent input before fading it in).
   */
  restart(spec) {
    this.fadePos = -1;
    this.warming = false;
    this.incoming = null;
    this.pending = null;
    this.history.fill(0);
    this.historyPos = 0;
    this.inputPeak = 0;
    const cur = this.current;
    cur.load(spec);
    this._syncKnobs(spec);
    cur.dialTarget.set(this.knobTarget);
    this.untilControl = 0;
  }

  setKnob(name, value) {
    const j = this.network.knobs.indexOf(name);
    if (j >= 0) this.knobTarget[j] = clampDial(value);
  }

  takeInputPeak() {
    const p = this.inputPeak;
    this.inputPeak = 0;
    return p;
  }

  get fading() { return this.fadePos >= 0; }

  get current() { return this.slots[this.active]; }

  /**
   * The load at the playing stack's probe (ohms; NaN without one): through a
   * crossfade, the incoming stack's; while a new one warms, the one heard.
   */
  get probedLoad() { return this.current.probed; }

  /**
   * With two tubes driven at once (a driven probe), the same stack's [load0, level0, load1,
   * level1] for the curve's cathode drift; null otherwise.
   */
  get probedDrift() { const c = this.current; return c.drives ? c.drift : null; }

  _applySpec(spec) {
    const cur = this.current;
    if (!cur.spec) {
      cur.load(spec);
      this._prime(cur);
      this._syncKnobs(spec);
      this.untilControl = 0;
      return;
    }
    const crossfade = !sameCircuit(spec, cur.spec, this.network);
    if (this.warming) {
      // The warming circuit isn't heard yet: retarget it freely.
      const warm = this.slots[1 - this.active];
      if (!crossfade) {
        this.warming = false;
        this._syncKnobs(spec);
        cur.setTargets(spec, false);
      } else if (sameCircuit(spec, warm.spec, this.network)) {
        warm.setTargets(spec, false);
      } else {
        this._startWarmup(spec);
      }
      return;
    }
    // During a fade, a circuit change waits for it to finish. Once one is
    // waiting, every later spec replaces it (each spec is the full state, so
    // applying an older one afterwards would undo the newer).
    if (this.fading && (crossfade || this.pending)) { this.pending = spec; return; }
    if (!crossfade) {
      cur.setTargets(spec, false);
      return;
    }
    this._startWarmup(spec);
  }

  /** Load `spec` in the idle slot and start warming it on the history. */
  _startWarmup(spec) {
    this.warming = false;     // a retarget starts over
    const next = this.slots[1 - this.active];
    next.load(spec);
    this._syncKnobs(spec);
    // A circuit without valid matrices has nothing to warm: it fades in silent.
    if (!next.ok) { this._fadeToNext(); return; }
    this._useWarmup(next);
    this._recent(this._warmBuf, this.prerollLength);
    this.warmPos = 0;
    this.warmEnd = this.prerollLength;
    this.warming = true;
  }

  /** The preroll and warm-up for a switch into `slot`: its stack's own, or the engine's. */
  _useWarmup(slot) {
    const own = slot.stack.warmup;
    this.prerollLength = own ? Math.max(1, Math.round(own.prerollMs * 1e-3 * this.fs)) : this._preroll0;
    this.warmupLength = own ? Math.max(1, Math.round(own.warmupMs * 1e-3 * this.fs)) : this._warmup0;
    this.warmRatio = this.prerollLength / this.warmupLength;
  }

  /** The last `len` samples of input, oldest first, into `dst` from 0. */
  _recent(dst, len) {
    const h = this.history, p = this.historyPos;
    if (len <= p) {
      dst.set(h.subarray(p - len, p), 0);
    } else {
      const older = len - p;
      dst.set(h.subarray(h.length - older), 0);
      dst.set(h.subarray(0, p), older);
    }
  }

  /**
   * After a block: append its input to the warm-up and run this block's share
   * through the new circuit; once it has caught up, start the crossfade.
   */
  _warmStep(input, n) {
    const slot = this.slots[1 - this.active], w = this._warmBuf;
    for (let s = 0; s < n; s++) w[this.warmEnd + s] = input[s];
    this.warmEnd += n;
    const stop = Math.min(this.warmEnd, this.warmPos + n + Math.ceil(this.warmRatio * n));
    slot.model.process(w, w, this.warmPos, stop);    // in place: the output isn't heard
    this.warmPos = stop;
    if (stop === this.warmEnd) {
      this.warming = false;
      this._fadeToNext();
    }
  }

  _fadeToNext() {
    this.active = 1 - this.active;
    this.fadePos = 0;
    this.stats.fades++;
  }

  /** Knob targets jump with a new circuit: it starts at its own positions. */
  _syncKnobs(spec) {
    const ids = this.network.knobs;
    for (let j = 0; j < ids.length; j++) {
      const v = spec.knobs[ids[j]];
      if (v !== undefined) this.knobTarget[j] = clampDial(v);
    }
  }

  /** The first circuit, at once: run its preroll of the history through it (in place: the output isn't heard). */
  _prime(slot) {
    if (!slot.ok) return;
    this._useWarmup(slot);
    const w = this._warmBuf, len = this.prerollLength;
    this._recent(w, len);
    slot.model.process(w, w, 0, len);
  }

  _control(knobs, i) {
    if (knobs) {
      const ids = this.network.knobs;
      for (let j = 0; j < ids.length; j++) {
        const arr = knobs[ids[j]];
        if (arr && arr.length) this.knobTarget[j] = clampDial(arr.length > 1 ? arr[(i / this.knobStride) | 0] : arr[0]);
      }
    }
    const cur = this.current;
    // While a new circuit warms, the one playing holds its knobs; the new one
    // takes the latest targets once it fades in.
    if (!this.warming) cur.dialTarget.set(this.knobTarget);
    const ramp = this.ramp ? this.controlPeriod : 0;
    if (cur.stack && cur.smooth(this.smoothA)) {
      // A slot that never got valid matrices has nothing to ramp from.
      if (cur.rebuild(cur.ok ? ramp : 0)) cur.ok = true;
      this.stats.rebuilds++;
    }
    if (this.fading) {
      // The outgoing circuit keeps its last targets; it may still be settling.
      const old = this.slots[1 - this.active];
      if (old.ok && old.smooth(this.smoothA)) {
        old.rebuild(ramp);
        this.stats.rebuilds++;
      }
    }
  }

  /**
   * Run one block.
   * @param {Float32Array|Float64Array|null} input  null = silence
   * @param {Float32Array|Float64Array} output
   * @param {number} n  samples
   * @param {Object<string, Float32Array>} [knobs]  per-block knob values by
   *        name (AudioParam arrays: length n, or 1 when constant)
   */
  process(input, output, n, knobs) {
    if (n > this._bufA.length) this._alloc(n);
    if (!input) input = this._zeros;
    // Specs apply at block boundaries, where the input history is complete.
    if (this.pending && !this.fading) {
      const spec = this.pending;
      this.pending = null;
      this._applySpec(spec);
    }
    if (this.incoming) {
      const spec = this.incoming;
      this.incoming = null;
      this._applySpec(spec);
    }

    let peak = this.inputPeak;
    for (let s = 0; s < n; s++) {
      const a = input[s] < 0 ? -input[s] : input[s];
      if (a > peak) peak = a;
    }
    this.inputPeak = peak;

    const A = this._bufA, B = this._bufB;
    let i = 0;
    while (i < n) {
      if (this.untilControl === 0) {
        this._control(knobs, i);
        this.untilControl = this.controlPeriod;
      }
      const end = Math.min(n, i + this.untilControl);
      const cur = this.current;
      if (cur.ok) cur.model.process(input, A, i, end);
      else A.fill(0, i, end);

      if (this.fading) {
        const old = this.slots[1 - this.active];
        if (old.ok) old.model.process(input, B, i, end);
        else B.fill(0, i, end);
        const gNew = cur.gain, gOld = old.gain, len = this.fadeLength;
        let pos = this.fadePos;
        for (let s = i; s < end; s++) {
          // Raised cosine: wNew + wOld = 1 at every sample.
          const w = pos >= len ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * pos) / len);
          output[s] = w * gNew * A[s] + (1 - w) * gOld * B[s];
          pos++;
        }
        this.fadePos = pos >= len ? -1 : pos;
      } else {
        const g = cur.gain;
        for (let s = i; s < end; s++) output[s] = g * A[s];
      }
      this.untilControl -= end - i;
      i = end;
    }

    let finite = true;
    for (let s = 0; s < n; s++) if (!Number.isFinite(output[s])) { finite = false; break; }
    if (!finite) {
      output.fill(0, 0, n);
      for (const slot of this.slots) if (slot.model) slot.model.reset();
      this.stats.resets++;
    }

    const h = this.history;
    let p = this.historyPos;
    for (let s = 0; s < n; s++) {
      h[p] = input[s];
      if (++p === h.length) p = 0;
    }
    this.historyPos = p;

    if (this.warming) this._warmStep(input, n);
  }
}

/** The engine on Tone Stack Lab's circuits and knobs. */
export class StackEngine extends NetworkEngine {
  /**
   * @param {number} fs sample rate (Hz)
   * @param {Partial<typeof ENGINE_DEFAULTS>} [options]
   */
  constructor(fs, options) {
    super(fs, TONE_STACK, options);
  }
}
