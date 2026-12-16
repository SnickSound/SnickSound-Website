/*
 * Dumble Overdrive Special #124, 1988 "Skyliner" version (schematic sheet 1.6).
 *
 * V1A (CL1) drives the stack from its plate; V1B (CL2) is the stage after it.
 * Both: 12AX7 (7025), 100k plate at 190 V, 1.5k / 10 µF cathode.
 * V1B has 4 × 10M from its plate back to its grid (the 0.05 µF in that path
 * is a short in the audio band: 0.08 Hz against 40M). On the clean channel
 * its plate drives the 1M master; on OD, the 220k into the 345.5k OD trimmer.
 *
 * The stack (topology-skyliner.js) starts at V1A's plate and ends at V1B's
 * grid, so both stages set parts of it: V1A's plate impedance is its source
 * (`v1aSourceImpedance`, the preset's RS), and V1B's grid load is its load:
 * its feedback and Miller capacitance from V1B's gain (`v1bGridLoad`). The
 * stack keeps the clean values: it is the same at every drive level.
 */

import { TUBE_12AX7, triodeBias, triodeSmallSignal, solveIncreasing } from "../../dsp/tubes.js";
import { feedbackGridLoad, plateImpedance, CAPS_12AX7, par } from "./stages.js";

/** V1A's and V1B's own parts (the schematic gives both the same). */
const V1_STAGE = Object.freeze({
  tube: TUBE_12AX7,
  rPlate: 100e3,
  rk: 1.5e3,
  ck: 10e-6,
  /** Plate volts at idle (the schematic). */
  plateV: 190,
});

export const ODS_V1A = V1_STAGE;

export const ODS_V1B = Object.freeze({
  ...V1_STAGE,
  rFeedback: 4 * 10e6,
  /** Its plate's load: the 1M master (clean), or 220k + the 345.5k trimmer (OD). */
  loads: Object.freeze({ clean: 1e6, od: 220e3 + 345.5e3 }),
});

/** Supply volts that put a triode's plate at `plateV` at idle. */
export function bPlusForPlate({ tube, rPlate, rk, plateV }) {
  const vp = (bPlus) => triodeBias({ tube, bPlus, rPlate, rk }).vp0;
  return solveIncreasing((b) => vp(b) - plateV, plateV, 4 * plateV);
}

/**
 * V1A's plate output impedance at its operating point, its cathode bypassed
 * (`plateImpedance`): 100k ∥ rp, the stack's source impedance.
 */
export function v1aSourceImpedance() {
  const v = ODS_V1A;
  return plateImpedance({ tube: v.tube, bPlus: bPlusForPlate(v), rPlate: v.rPlate, rk: v.rk, ck: v.ck });
}

/**
 * V1B's grid load at its operating point (`feedbackGridLoad`), on the
 * clean channel or OD: { aLow, aHigh, r0, rx, cx, cm } plus `bPlus`.
 */
export function v1bGridLoad(channel = "clean") {
  const v = ODS_V1B;
  const bPlus = bPlusForPlate(v);
  const { mu, rp } = triodeSmallSignal({ tube: v.tube, bPlus, rPlate: v.rPlate, rk: v.rk });
  const rl = par(v.rPlate, v.loads[channel]);
  return { bPlus, ...feedbackGridLoad({ mu, rp, rl, rk: v.rk, ck: v.ck, rFeedback: v.rFeedback, ...CAPS_12AX7 }) };
}
