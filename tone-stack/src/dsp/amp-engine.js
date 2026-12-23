/** Tone Stack Lab's amp engine: the shared one (src/lab/dsp/amp-engine.js) around its stacks. */

import { LabAmpEngine, AMP_DEFAULTS, TAP_VOLTS_FS } from "../../../src/lab/dsp/amp-engine.js";
import { TONE_STACK } from "./stack-engine.js";

export { AMP_DEFAULTS, TAP_VOLTS_FS };

export class AmpEngine extends LabAmpEngine {
  /**
   * @param {number} fs  context sample rate
   * @param {Partial<typeof AMP_DEFAULTS>} [options]
   */
  constructor(fs, options) {
    super(fs, TONE_STACK, options);
  }
}
