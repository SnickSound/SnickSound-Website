/**
 * Gain Control Lab's network for the shared engine (src/lab/dsp/network-engine.js):
 * its knob and circuits, and V2's grid current as a load on them (AudioWorklet-safe).
 */

import { GridLoadedModel } from "../../../src/lab/dsp/grid-load.js";
import { GainCircuit, GAIN_VALUE_IDS, LONGEST_WARMUP } from "../models/topologies.js";

/** @type {import('../../../src/lab/dsp/network-engine.js').Network} */
export const GAIN_CONTROL = Object.freeze({
  knobs: Object.freeze(["gain"]), fractions: Object.freeze(["gain"]), values: GAIN_VALUE_IDS, longestWarmup: LONGEST_WARMUP, Model: GridLoadedModel,
  create: (topology, options) => new GainCircuit(topology, options),
});
