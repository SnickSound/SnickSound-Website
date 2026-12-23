/**
 * V1's clipping ahead of the gain control: the DI into a 12AX7 on its load
 * line, its output the plate's open-circuit voltage with the cathode fully
 * bypassed, which is the network's input u (topology-gain.js). The network owns
 * V1's loaded gain and its cathode cap's shelf, so here only the curve's shape
 * is V1's: slope 1 at rest, then the open-circuit gain once.
 */

import { PRESETS } from "./presets.js";
import { TUBE_12AX7, triodeSmallSignal, tubePoint } from "../../../src/lab/dsp/tubes.js";
import { DI_VOLTS_PER_FS, CAPS_12AX7, attenuate, par } from "../../../src/lab/models/snapshots/stages.js";

/** Grid stopper at the input jack, and wiring at V1's grid (an estimate). */
const INPUT = Object.freeze({ stopper: 68e3, wiring: 5e-12 });

/**
 * @param {{ RP: number, RK: number, CK?: number, bPlus: number, load: number }} v1
 *        `CK` left out: the cathode unbypassed. `load`: the plate's AC load (Ω), RP included
 */
export function v1Stages({ RP, RK, CK, bPlus, load }) {
  const curve = {
    kind: "triode", tube: TUBE_12AX7, bPlus, rPlate: RP, rLoad: 1 / (1 / load - 1 / RP), rk: RK, bypassed: !!CK, rSource: INPUT.stopper,
  };
  const op = tubePoint(curve), { mu, rp } = triodeSmallSignal({ tube: TUBE_12AX7, bPlus, rPlate: RP, rk: RK });
  const open = (mu * RP) / (rp + RP);
  // The cathode cap's bias drift: the curve's units to plate current, into RK ∥ the cathode's own impedance.
  const rkEff = par(RK, (op.rp + load) / (op.mu + 1));
  const cathode = CK && { ms: CK * rkEff * 1e3, k: (op.gain * rkEff) / load };
  const cin = CAPS_12AX7.cgk + (1 + (mu * load) / (load + rp)) * CAPS_12AX7.cgp + INPUT.wiring;
  return [
    attenuate(DI_VOLTS_PER_FS),
    { type: "lp", hz: 1 / (2 * Math.PI * INPUT.stopper * cin) },
    { type: "shape", label: "V1", pos: op.pos, neg: op.neg, curve, ...(cathode && { cathode }) },
    { type: "gain", g: -open },
    { type: "lp", hz: 20000 },
  ];
}

/** The AC plate load V1's curve is solved on: fixed, since it moves too little over Gain's turn to hear. */
export function v1Load(preset, RP) {
  return PRESETS[preset].loadShare * RP;
}
