/**
 * Tone Stack Lab's worklet module: registers "tonestack", the shared amp processor on
 * its network, and "output-stage" (both described in src/lab/dsp/lab-worklet.js).
 */

import { LabProcessor } from "../../../src/lab/dsp/lab-worklet.js";
import { TONE_STACK } from "./stack-engine.js";

/** The amps' stepped settings make thousands of versions: each lane keeps the last few, above what `prepare` builds. */
const AMP = Object.freeze({ maxSnapshots: 40 });

class ToneStackProcessor extends LabProcessor {
  static network = TONE_STACK;

  constructor(options) {
    super({ ...options, processorOptions: { ...options?.processorOptions, amp: { ...AMP, ...options?.processorOptions?.amp } } });
  }
}

registerProcessor("tonestack", ToneStackProcessor);
