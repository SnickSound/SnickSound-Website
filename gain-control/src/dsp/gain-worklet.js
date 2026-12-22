/**
 * Gain Control Lab's worklet module: registers "gaincontrol", the shared amp processor on
 * its network, and "output-stage" (both described in src/lab/dsp/lab-worklet.js).
 */

import { LabProcessor } from "../../../src/lab/dsp/lab-worklet.js";
import { GAIN_CONTROL } from "./gain-engine.js";

/** The amp's stepped settings make thousands of versions: each lane keeps the last few. */
const AMP = Object.freeze({ maxSnapshots: 24 });

class GainControlProcessor extends LabProcessor {
  static network = GAIN_CONTROL;

  constructor(options) {
    super({ ...options, processorOptions: { ...options?.processorOptions, amp: { ...AMP, ...options?.processorOptions?.amp } } });
  }
}

registerProcessor("gaincontrol", GainControlProcessor);
