/*
 * Fender 5E3 Deluxe (factory drawing, 1957), the Bright channel's Hi input. Its power stage:
 *   V2A's plate → 0.02µF → V2B, a cathodyne (56K plate load; 1.5K, then 56K to ground; its 1M
 *   grid leak to their junction) → 0.1µF from its cathode and from its plate / 220K grid leaks →
 *   1.5K → 2 × 6V6GT (one 250Ω ∥ 25µF, screens straight on B+2) → about 8k plate to plate → 8Ω.
 *   No global feedback.
 * Not registered in snapshots.js yet: the stages before the stack come with the snapshot (TD-8);
 * V1B's curve family is built (`tweed5e3V1`).
 *
 * The supply: a 5Y3GT into 16µF (B+1, the plates), 5K into 16µF (B+2, the screens), 22K into
 * 16µF (B+3, the preamp and the cathodyne). B+1 is the published 370 V; B+2 follows from it
 * through the 5K, every draw from the lab's tubes (B+3 would sit near 240 V: the published 295
 * and 250 V can't sit on these droppers). The preamp stages, as the stack, sit on B+3 250 V.
 *
 * From the schematic: every part above. Computed: the cathodyne's operating point, the
 * preamp's draw, B+2 and the 6V6s' idle. Estimated: the power transformer's resistances (its
 * winding solved for B+1 at idle). Generic, as the other amps: the transformer low-pass,
 * `PENTODE_Z_OPEN`.
 */

import { TUBE_12AX7, TUBE_12AY7, TUBE_6V6GT, triodeBias, triodeSmallSignal, cathodyneBias, pentodeCathodeBias, pentodeCurrent, solveIncreasing } from "../../dsp/tubes.js";
import { RECT_5Y3, screenRatio } from "../../dsp/supply.js";
import { plateImpedance, powerSection, triodeFamily, par, PENTODE_Z_OPEN, PUSH_PULL_MISMATCH, PUSH_PULL_ROUND } from "./stages.js";

/** B+3 (published 250 V): V1, V2A and the cathodyne, as the stack's operating points. */
export const TWEED_5E3_B3 = 250;

/** V1, both triodes (12AY7): 100K plates, one 820Ω under both (1640Ω each at DC). */
export const TWEED_5E3_V1 = Object.freeze({ tube: TUBE_12AY7, bPlus: TWEED_5E3_B3, rPlate: 100e3, rk: 1640 });

/**
 * V1B's curve family: the 12AY7 on these AC loads, |Z| at its plate at 1 kHz (the 100K ∥ the
 * network, as the stack probes it: 66.6k at the stock knobs, 16.9k with both volumes at 10, 22k
 * at Bright 0.5), ×1.5 apart. Literals: they key the shipped tables.
 */
export const TWEED_5E3_V1_LOADS = Object.freeze([16e3, 24e3, 36e3, 54e3, 81e3]);

/**
 * V1B, its curve following the knobs (`triodeFamily`, gliding over 20 ms): the Hi input's 34K
 * before its grid; its share of the 820Ω (1640 Ω) for its bias; its drift on the whole cathode,
 * 820Ω ∥ 25µF with the idle V1A across it, (rp + 100K) / (μ + 1). It starts at the stock load
 * until its stack reports one. The stack holds the loaded gain and the cathode's shelf.
 */
export function tweed5e3V1() {
  const v = TWEED_5E3_V1, { mu, rp } = triodeSmallSignal(v);
  return triodeFamily({
    label: "V1", ...v, ck: 25e-6, rkNode: par(820, (rp + v.rPlate) / (mu + 1)), rSource: 34e3,
    loads: TWEED_5E3_V1_LOADS, load: 66.6e3, smoothMs: 20,
  });
}

/** V2A (12AX7): 100K plate, 1.5K ∥ 25µF. */
export const TWEED_5E3_V2A = Object.freeze({ tube: TUBE_12AX7, bPlus: TWEED_5E3_B3, rPlate: 100e3, rk: 1.5e3, ck: 25e-6 });

/** V2B, the cathodyne (12AX7): 56K plate load; 1.5K, then 56K to ground; its grid leak to their junction. */
export const TWEED_5E3_PI = Object.freeze({ kind: "cathodyne", tube: TUBE_12AX7, bPlus: TWEED_5E3_B3, rPlate: 56e3, rBias: 1.5e3, rTail: 56e3 });

const PARTS = {
  b1: 370,                                   // published, at the first filter cap: the plates (the primary's drop left out)
  powerCoupling: 0.1e-6, biasFeed: 220e3, gridStopper: 1.5e3,
  power: { count: 1, raa: 8e3, cathode: { rk: 250, ck: 25e-6 } },
};

/** The preamp's draw from B+3 (A): V1's two triodes, V2A and the cathodyne, from the lab's tubes. */
function preampDraw() {
  return 2 * triodeBias(TWEED_5E3_V1).i0 + triodeBias(TWEED_5E3_V2A).i0 + cathodyneBias(TWEED_5E3_PI).i0;
}

// Estimated: the HT winding 100 Ω a side and the primary 2.5 Ω (120 V, 60 Hz): a small
// transformer. The winding's AC is solved for B+1 at idle.
export const TWEED_5E3_SUPPLY = Object.freeze({
  rectifier: RECT_5Y3, bridge: false, mainsV: 120, mainsHz: 60, rSec: 100, rPri: 2.5,
  c1: 16e-6, rChoke: 5e3, c2: 16e-6, rScreen: 0, iPre: preampDraw(),
});

/** Volts rounded to 1 mV: a solved screen voltage is part of shipped tube-curve keys. */
const mV = (v) => Math.round(v * 1e3) / 1e3;

/**
 * B+2, the screens: B+1 less the 5K's drop, the screens' idle current (at their own volts, on
 * the cathode they bias) and the preamp's.
 */
export function tweed5e3ScreenVolts() {
  const { b1, power } = PARTS, s = TWEED_5E3_SUPPLY, t = TUBE_6V6GT, r = screenRatio(t);
  const screens = (v) => {
    const vk = pentodeCathodeBias(t, { bPlus: b1, screenV: v, rk: power.cathode.rk, tubes: 2, screenRatio: r });
    return 2 * r * pentodeCurrent(t, -vk, v - vk, b1 - vk);
  };
  return mV(solveIncreasing((v) => v + s.rChoke * (screens(v) + s.iPre) - b1, 0, b1));
}

/** V2A's plate impedance: the cathodyne grid's source when it conducts. */
export function tweed5e3PiSource() {
  return plateImpedance(TWEED_5E3_V2A);
}

/** The power stage, from the cathodyne's grid to the speaker. */
export function tweed5e3Power(speaker) {
  const P = PARTS;
  return powerSection({
    pi: { ...TWEED_5E3_PI, rSource: tweed5e3PiSource() },
    couplingHz: 1 / (2 * Math.PI * P.powerCoupling * P.biasFeed), otLpHz: 9000,
    load: { zOpen: PENTODE_Z_OPEN, speaker },
    supply: TWEED_5E3_SUPPLY,
    adaa: true,
    blocking: { rLeak: P.biasFeed, rStopper: P.gridStopper },
    tubes: {
      tube: TUBE_6V6GT, ...P.power, bPlus: P.b1, screenV: tweed5e3ScreenVolts(),
      mismatch: PUSH_PULL_MISMATCH, round: PUSH_PULL_ROUND,
    },
  });
}
