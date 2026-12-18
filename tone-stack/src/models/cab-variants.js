/**
 * Listening variants of the EVM12L 1×12, to voice it by ear. Offered in the
 * page only when its address ends in `#ev-variants`: outside `CAB_SPECS` and
 * `CABS`, so no tube data, makeup or test depends on them. Each changes the IR
 * alone; the power stage drives the EV's own speaker (`speakerCabOf`).
 */

import { CAB_SPECS } from "./cabs.js";

export const CAB_VARIANTS_FLAG = "ev-variants";

const EV_ID = "evm12l-1x12";
const EV = CAB_SPECS[EV_ID], TWIN = CAB_SPECS["twin-2x12"];

/*
 * The low end heard from 1 m on axis, the vantage of EV's curve that the top
 * is fitted to: the cone, plus the back board's port ≈ 1.5 m away round the
 * cab (port to the back edge, along the 324 mm side, to the mic), so 3.5 dB
 * down by distance and 1.46 ms late. The close mic hears it 18 dB down.
 */
const PORT_PATH_M = 1.5;
const LOWS_AT_1M = Object.freeze({
  ported: Object.freeze({ ...EV.ported, leakDb: 20 * Math.log10(1 / PORT_PATH_M), leakMs: ((PORT_PATH_M - 1) / 343) * 1e3 }),
});
/** The Twin 2×12's open-back low end (its high-passes and 112 Hz band) in place of the ported box. */
const TWIN_LOWS = Object.freeze({
  ported: undefined, hpHz: TWIN.hpHz, hpQ: TWIN.hpQ, subHpHz: TWIN.subHpHz, bands: Object.freeze([...EV.bands, TWIN.bands[0]]),
});
/** The 3.2 kHz presence peak at half its fitted height (+10.3 → +5.2 dB). */
const halfPeak = (bands) => Object.freeze(bands.map((b) => (b.hz === 3220 ? Object.freeze({ ...b, db: b.db / 2 }) : b)));

const variant = (id, label, changes) =>
  Object.freeze({ id: `${EV_ID}-${id}`, label: `EV test: ${label}`, synth: Object.freeze({ ...EV, ...changes }), speakerOf: EV_ID });

export const CAB_VARIANTS = Object.freeze([
  variant("lows1m", "lows at 1 m", LOWS_AT_1M),
  variant("twinlows", "Twin lows", TWIN_LOWS),
  variant("peak5", "3.2k peak −5 dB", { bands: halfPeak(EV.bands) }),
  variant("lows1m-peak5", "lows at 1 m, 3.2k −5 dB", { ...LOWS_AT_1M, bands: halfPeak(EV.bands) }),
]);

const SPEAKER_OF = new Map(CAB_VARIANTS.map((v) => [v.id, v.speakerOf]));

/** The cab whose speaker the power stage drives: a variant's base cab, else the cab itself. */
export function speakerCabOf(cabId) {
  return SPEAKER_OF.get(cabId) ?? cabId;
}
