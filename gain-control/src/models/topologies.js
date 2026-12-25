/**
 * Gain Control Lab's topologies, each as `topologyRegistry` describes, and
 * `GainCircuit`, one compiled. No DOM access (AudioWorklet-safe).
 */

import { NetworkCircuit, topologyRegistry, POT_END_RESISTANCE } from "../../../src/lab/models/network-circuit.js";
import { GAIN } from "./topology-gain.js";
import { STACK } from "./topology-stack.js";

export { POT_END_RESISTANCE };

const TOPOLOGIES = topologyRegistry({ gain: GAIN, stack: STACK });

/** Component values a circuit may read, over every topology (the engine's smoothed values). */
export const GAIN_VALUE_IDS = TOPOLOGIES.values;

/** The longest own preroll and warm-up over every topology: the engine sizes its buffers for them. */
export const LONGEST_WARMUP = TOPOLOGIES.longestWarmup;

export function topologyKey(topology, options) {
  const def = TOPOLOGIES.def(topology);
  return def.key(def.normalize(options));
}

/** Component values the circuit reads with these options (each must be set). */
export function requiredValues(topology, options) {
  const def = TOPOLOGIES.def(topology);
  return def.required(def.normalize(options));
}

/** A compiled gain control. */
export class GainCircuit extends NetworkCircuit {
  /**
   * @param {"gain"|"stack"} topology
   * @param {Object & { potEndResistance?: number }} [options]  the topology's options
   */
  constructor(topology, options) {
    super(topology, TOPOLOGIES.def(topology), options);
  }
}
