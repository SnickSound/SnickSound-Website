/**
 * V1's clipping ahead of the gain control: the DI, through a pedal if one is on, into a 12AX7 on its load
 * line, its output the plate's open-circuit voltage with the cathode fully
 * bypassed, which is the network's input u (topology-v1.js). The network owns
 * V1's loaded gain and its cathode cap's shelf, so here only the curve's shape
 * is V1's: slope 1 at rest, then the open-circuit gain once.
 */

import { PRESETS } from "./presets.js";
import { PEDALS, pedalStages } from "./pedals.js";
import { TUBE_12AX7, triodeSmallSignal, tubePoint } from "../../../src/lab/dsp/tubes.js";
import { DI_VOLTS_PER_FS, CAPS_12AX7, GRID_R_12AX7, attenuate, par } from "../../../src/lab/models/snapshots/stages.js";

/**
 * Grid stopper and grid leak at the input jack, and wiring at V1's grid (an estimate). An amp without
 * the stopper has the guitar's own few kΩ in its place (`inputSource` in presets.js).
 */
const INPUT = Object.freeze({ stopper: 68e3, leak: 1e6, wiring: 5e-12 });

/** V1's grid current charging a pedal's output cap, which then pushes V1 toward cutoff until it drains. */
const blocking = (cap, pos, source) => ({ type: "block", pos, chargeMs: cap * (source + GRID_R_12AX7) * 1e3, releaseMs: cap * INPUT.leak * 1e3 });

/**
 * @param {{ RP: number, RK: number, CK?: number, bPlus: number, load: number, source?: number }} v1
 *        `CK` left out: the cathode unbypassed. `load`: the plate's AC load (Ω), RP included. `source`: what drives the grid (Ω)
 * @param {import('./sides.js').PlayedPedal | null} [pedal]  the one in front
 */
export function v1Stages({ RP, RK, CK, bPlus, load, source = INPUT.stopper }, pedal = null) {
  const curve = {
    kind: "triode", tube: TUBE_12AX7, bPlus, rPlate: RP, rLoad: 1 / (1 / load - 1 / RP), rk: RK, bypassed: !!CK, rSource: source,
  };
  const op = tubePoint(curve), { mu, rp } = triodeSmallSignal({ tube: TUBE_12AX7, bPlus, rPlate: RP, rk: RK });
  const open = (mu * RP) / (rp + RP);
  // The cathode cap's bias drift: the curve's units to plate current, into RK ∥ the cathode's own impedance.
  const rkEff = par(RK, (op.rp + load) / (op.mu + 1));
  const cathode = CK && { ms: CK * rkEff * 1e3, k: (op.gain * rkEff) / load };
  const cin = CAPS_12AX7.cgk + (1 + (mu * load) / (load + rp)) * CAPS_12AX7.cgp + INPUT.wiring;
  const outCap = pedal && PEDALS[pedal.id].outCap;
  return [
    attenuate(DI_VOLTS_PER_FS),
    ...(pedal ? pedalStages(pedal.id, pedal.knobs, pedal.pickup) : []),
    ...(outCap ? [blocking(outCap, op.pos, source)] : []),
    { type: "lp", hz: 1 / (2 * Math.PI * source * cin) },
    { type: "shape", label: "V1", pos: op.pos, neg: op.neg, curve, ...(cathode && { cathode }) },
    { type: "gain", g: -open },
    { type: "lp", hz: 20000 },
  ];
}

/**
 * Where V1 starts to clip (volts at its grid), from a side's snapshot: the nearer of grid current and cutoff.
 * By then the wave's other half has lost as much, so it holds both ways. Null with V1 bypassed.
 */
export function v1ClipVolts({ pre }) {
  const v1 = pre?.find((stage) => stage.label === "V1");
  return v1 ? Math.min(v1.pos, v1.neg) : null;
}

/** The AC plate load V1's curve is solved on: fixed, since it moves too little over Gain's turn to hear. */
export function v1Load(preset, RP) {
  return PRESETS[preset].loadShare * RP;
}
