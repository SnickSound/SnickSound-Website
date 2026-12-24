/**
 * Output transformers, based on known specs rather than exact models of real units: a maker's sheet
 * where there is one, estimates where not. Every unit has 2, 4, 8 and 16 Ω secondaries.
 *
 *   sides      2 push-pull (centre-tapped primary), 1 single-ended
 *   primaries  by rated impedance (Ω, plate to plate): `winding` each side's DC resistance, `lm` the
 *              inductance at low frequency, `ll` the leakage, both across the whole primary, `cp` its capacitance
 *   secondary  winding resistance (Ω) by tap
 *   dcA        the primary DC recommended at a steady operating point, a side (A): a note, not a rating
 */

const TAPS = [2, 4, 8, 16];

/**
 * The taps a source leaves out, from the ones it lists. Down: the same winding's first turns in the
 * same wire, 1 / √2 a step. Up: the unit's own step where two taps are known, or √2.
 */
export function secondaries(known) {
  const listed = TAPS.filter((t) => known[t]), out = { ...known };
  const step = listed.length > 1 ? known[listed.at(-1)] / known[listed.at(-2)] : Math.SQRT2;
  for (const t of TAPS.toReversed()) if (!out[t] && t < listed[0]) out[t] = out[2 * t] / Math.SQRT2;
  for (const t of TAPS) if (!out[t]) out[t] = out[t / 2] * step;
  return Object.freeze(out);
}

const unit = ({ secondary, ...rest }) => Object.freeze({ ...rest, secondary: secondaries(secondary) });

export const OUTPUT_TRANSFORMERS = Object.freeze({
  // The 5E3's: a paper-layer 15 W unit, measured.
  pp12: unit({
    sides: 2, dcA: 0.08, secondary: { 8: 0.55 },
    primaries: { 8500: { winding: [182, 238], lm: 75, ll: 32.5e-3, cp: 280e-12 } },
  }),
  // The AC30's: estimates on a paper-wound 30 W unit's winding resistances.
  pp30: unit({
    sides: 2, dcA: 0.15, secondary: { 8: 0.18, 16: 0.26 },
    primaries: { 4000: { winding: [70.3, 70.37], lm: 22, ll: 5.14e-3, cp: 1.2e-9 } },
  }),
  // The 5F6-A's: estimates.
  pp45: unit({
    sides: 2, dcA: 0.14, secondary: { 2: 0.12, 4: 0.18, 8: 0.27 },
    primaries: { 4000: { winding: [51.5, 53.5], lm: 28, ll: 14e-3, cp: 1.8e-9 } },
  }),
  // The 100 W Marshalls': a Hammond 1750U-class unit.
  pp100: unit({
    sides: 2, dcA: 0.3, secondary: { 4: 0.16, 8: 0.226, 16: 0.32 },
    primaries: { 1700: { winding: [15.36, 16.56], lm: 20, ll: 7.97e-3, cp: 1e-9 } },
  }),
  // The Twin's and the ODS's: Hammond 1760W.
  pp100w: unit({
    sides: 2, dcA: null, secondary: { 4: 0.11, 8: 0.175, 16: 0.279 },
    primaries: { 2000: { winding: [13.24, 14.44], lm: 20, ll: 1.28e-3, cp: 0.2e-9 } },   // `cp`: its response, flat to 30 kHz, allows 0.3 nF at most
  }),
  // The SLO-100's: a published primary and inductance; the rest assumed, a quarter under the 1760W's scaled to 2.2k.
  pp100hifi: unit({
    sides: 2, dcA: null, secondary: { 4: 0.11, 8: 0.175, 16: 0.279 },
    primaries: { 2200: { winding: [12, 12], lm: 18.5, ll: 1e-3, cp: 0.2e-9 } },
  }),
  // 5 W single-ended: the Hammond 1760C, its lowest tap taken as 4 Ω.
  se5: unit({
    sides: 1, dcA: 0.05, secondary: { 4: 0.3, 8: 0.45 },
    primaries: {
      5000: { winding: [250], lm: 14, ll: 54e-3, cp: 220e-12 },
      8000: { winding: [330], lm: 20.4, ll: 74e-3, cp: 330e-12 },
    },
  }),
  // The 5F1 Heavyweight's: a Champ transformer scaled up for 15 W.
  se15: unit({
    sides: 1, dcA: 0.15, secondary: { 4: 0.18, 8: 0.25 },
    primaries: {
      2500: { winding: [72], lm: 10, ll: 14e-3, cp: 380e-12 },
      3500: { winding: [92], lm: 14, ll: 18e-3, cp: 320e-12 },
      5000: { winding: [115], lm: 18, ll: 24e-3, cp: 290e-12 },
    },
  }),
});

/**
 * A unit's windings at a primary of `ohms`, one of its own or any other: the nearest one's resistance,
 * scaled with the impedance (as many more turns, in as much thinner wire).
 */
export function windingsAt(id, ohms) {
  const { primaries } = OUTPUT_TRANSFORMERS[id];
  const near = Object.keys(primaries).map(Number).reduce((a, b) => (Math.abs(Math.log(b / ohms)) < Math.abs(Math.log(a / ohms)) ? b : a));
  return primaries[near].winding.map((r) => (r * ohms) / near);
}
