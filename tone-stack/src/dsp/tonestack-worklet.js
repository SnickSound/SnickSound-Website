/**
 * Tone Stack Lab's worklet module: registers "tonestack", the shared amp processor on
 * its network, and "output-stage" (both described in src/lab/dsp/lab-worklet.js).
 */

import { LabProcessor } from "../../../src/lab/dsp/lab-worklet.js";
import { TONE_STACK } from "./stack-engine.js";

class ToneStackProcessor extends LabProcessor {
  static network = TONE_STACK;
}

registerProcessor("tonestack", ToneStackProcessor);
