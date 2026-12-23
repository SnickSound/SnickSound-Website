/**
 * Tone Stack Lab's network for the shared engine (src/lab/dsp/network-engine.js):
 * its knobs and circuits, and `StackEngine`, the engine on them (AudioWorklet-safe).
 */

import { NetworkEngine, ENGINE_DEFAULTS } from "../../../src/lab/dsp/network-engine.js";
import { ToneStackCircuit, STACK_VALUE_IDS, LONGEST_WARMUP } from "../models/topologies.js";

export { ENGINE_DEFAULTS };

/** @typedef {import('../../../src/lab/dsp/network-engine.js').NetworkSpec} StackSpec  (built by `audioSpec` in models/config.js) */

/** Tone Stack Lab's knobs in AudioParam order and their pot-fraction keys (the 5E3's last). */
export const KNOB_IDS = Object.freeze(["treble", "mid", "bass", "volume", "brightVolume", "normalVolume", "tone"]);
export const FRACTION_OF = Object.freeze(["t", "m", "l", "v", "vb", "vn", "tn"]);

/** @type {import('../../../src/lab/dsp/network-engine.js').Network} */
export const TONE_STACK = Object.freeze({
  knobs: KNOB_IDS, fractions: FRACTION_OF, values: STACK_VALUE_IDS, longestWarmup: LONGEST_WARMUP,
  create: (topology, options) => new ToneStackCircuit(topology, options),
});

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
