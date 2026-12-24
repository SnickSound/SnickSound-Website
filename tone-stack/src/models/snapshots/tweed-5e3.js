/*
 * Fender 5E3 Deluxe (factory drawing, 1957), the Bright or the Normal channel's Hi input, jumpered
 * or not (the stack's switches). Traced and approved part by part (planning/5E3 Tweed Deluxe/5e3-tweed-deluxe-plan.md,
 * TD-8 step 1), the Bright input:
 *   DI → 34K → V1B (12AY7, its curve following the stack's load) → STACK (both V1 triodes on
 *   their shared 820Ω ∥ 25µF, both volumes fed on the wiper, the Tone network, V2A's Miller cap)
 *   → V2A (12AX7, 100K, 1.5K ∥ 25µF) → 0.02µF → V2B, a cathodyne (56K plate load; 1.5K, then 56K
 *   to ground; its 1M grid leak to their junction) → 0.1µF from its cathode and from its plate /
 *   220K grid leaks → 1.5K → 2 × 6V6GT (one 250Ω ∥ 25µF, screens straight on B+2) → about 8k
 *   plate to plate → 8Ω. No global feedback.
 * Registered in snapshots.js; its family is "tweed-deluxe".
 *
 * The supply: a 5Y3GT into 16µF (B+1, the plates), 5K into 16µF (B+2, the screens), 22K into
 * 16µF (B+3, the preamp and the cathodyne). B+1 is the published 370 V; B+2 follows from it
 * through the 5K, every draw from the lab's tubes (B+3 would sit near 240 V: the published 295
 * and 250 V can't sit on these droppers). The preamp stages, as the stack, sit on B+3 250 V.
 *
 * From the schematic: every part above. Computed: the cathodyne's operating point and its
 * bootstrapped input (V2A's load, the 0.02µF's corner and release), the preamp's draw, B+2 and
 * the 6V6s' idle. Estimated: the power transformer's resistances (its winding solved for B+1 at
 * idle); V2A's source and grid blocking, from the stack at the stock knobs (fixed there: only
 * V1's curve follows the knobs). Generic, as the other amps: the plate low-passes, the
 * transformer low-pass, `PENTODE_Z_OPEN`.
 */

import { TUBE_12AX7, TUBE_12AY7, TUBE_6V6GT, triodeBias, triodeSmallSignal, cathodyneBias, pentodeCathodeBias, pentodeCurrent, solveIncreasing, tubePoint } from "../../../../src/lab/dsp/tubes.js";
import { RECT_5Y3, screenRatio } from "../../../../src/lab/dsp/supply.js";
import {
  DI_VOLTS_PER_FS, attenuate, tubeTriode, plateImpedance, powerSection, triodeFamily, cathodyneCurve, cathodyneOutputImpedance,
  GRID_R_12AX7, par, PENTODE_Z_OPEN, PUSH_PULL_MISMATCH, PUSH_PULL_ROUND,
} from "../../../../src/lab/models/snapshots/stages.js";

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
 * V1's played triode (V1B on the Bright input, V1A on the Normal: alike), its curve following
 * the knobs (`triodeFamily`, gliding over 20 ms): the Hi input's 34K before its grid; its share of
 * the 820Ω (1640 Ω) for its bias; its drift on the whole cathode, 820Ω ∥ 25µF with the idle
 * triode across it, (rp + 100K) / (μ + 1). It starts at the Bright input's stock load (V1A's is
 * 69.0k) until its stack reports one. The stack holds the loaded gain and the cathode's shelf.
 * Jumpered, the one curve plays both triodes: the stack mixes their loads by each one's share at
 * V2A's grid and reports a drift scale for both triodes' DC (`setDrift`); the curve stays on 34K.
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
  piCoupling: 0.02e-6, piGridLeak: 1e6,      // V2A's plate to the cathodyne's grid; its leak to the junction
  powerCoupling: 0.1e-6, biasFeed: 220e3, gridStopper: 1.5e3,
  power: { count: 1, raa: 8e3, cathode: { rk: 250, ck: 25e-6 } },
};
export { PARTS as TWEED_5E3_PARTS };

/**
 * From the stack at the stock knobs (planning/5E3 Tweed Deluxe/calcs/td8/chain-points.mjs), held
 * there: V2A's grid sees the network, which the knobs move (20k at Bright 10).
 *   stackOut  |Z| at V2A's grid at 1 kHz, its own CM left out (207k at 100 Hz, 135k at 5 kHz)
 *   v2aBlock  V2A's grid blocking on the coupling caps: the stack's slowest mode with the grid
 *             conducting (2k to its cathode), 28.4 ms, and with it free, 37.1 ms, as one 0.1µF
 */
const TWEED_5E3_ESTIMATES = {
  stackOut: 139e3,
  v2aBlock: { c: 0.1e-6, rCharge: 284e3, rRelease: 371e3 },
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

/** The cathodyne's curve, as `powerSection` solves it. */
const piCurve = () => cathodyneCurve({ ...TWEED_5E3_PI, rSource: tweed5e3PiSource() }, PARTS.biasFeed);

/**
 * The cathodyne's grid input: its 1M leak returns to the junction of the 1.5K and the 56K,
 * which follows the grid, so the leak looks larger: rg / (1 − Aj), Aj = Ak·rTail / (rBias +
 * rTail), Ak the cathode's gain μ·RK / (rp + RP + (μ + 1)·RK). RP and RK are the plate's and
 * the cathode's loads, each ∥ its power grid's leak `rLeak` (Infinity below the coupling caps'
 * corner). The leak's own current into the junction is left out (0.2 %).
 */
export function tweed5e3PiInput(rLeak = PARTS.biasFeed) {
  const P = TWEED_5E3_PI, { mu, rp } = tubePoint(piCurve());
  const load = (r) => (Number.isFinite(rLeak) ? par(r, rLeak) : r);
  const rP = load(P.rPlate), rK = load(P.rBias + P.rTail);
  const ak = (mu * rK) / (rp + rP + (mu + 1) * rK);
  return PARTS.piGridLeak / (1 - (ak * P.rTail) / (P.rBias + P.rTail));
}

/**
 * The 0.02µF into the cathodyne: its high-pass (V2A's plate into the bootstrapped leak, the
 * power grids' caps open at its corner), and its grid's blocking. The block charges through
 * V2A's plate, the grid's conduction and the cathode's own impedance, and releases through the
 * bootstrapped leak (360 ms; chosen by ear over the 1M alone, 20.7 ms, and no block, TD-8).
 * Its knee is the PI curve's, with no gain between them.
 */
function piCoupling() {
  const c = PARTS.piCoupling, rs = tweed5e3PiSource(), zin = tweed5e3PiInput(Infinity);
  const pi = tubePoint(piCurve());
  const zk = cathodyneOutputImpedance({ mu: pi.mu, rp: pi.rp, ...TWEED_5E3_PI }, PARTS.biasFeed).cathode;
  return [
    { type: "hp", hz: 1 / (2 * Math.PI * c * (rs + zin)) },
    { type: "block", pos: pi.pos, chargeMs: c * (rs + GRID_R_12AX7 + zk) * 1e3, releaseMs: c * (rs + zin) * 1e3 },
  ];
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

/** From the DI to the stack's input: V1B's open plate. */
export function tweed5e3Pre() {
  return [attenuate(DI_VOLTS_PER_FS), ...tweed5e3V1(), { type: "lp", hz: 20000 }];
}

/** From V2A's grid to the speaker. */
export function tweed5e3Post(speaker) {
  const E = TWEED_5E3_ESTIMATES;
  return [
    ...tubeTriode({ label: "V2A", ...TWEED_5E3_V2A, rLoad: tweed5e3PiInput(), rSource: E.stackOut, lpHz: 16000, block: E.v2aBlock }),
    ...piCoupling(),
    ...tweed5e3Power(speaker),
  ];
}

export const TWEED_5E3 = {
  blocks: ["V1", "STACK", "V2A", "PI", "POWER"],
  caption: "Both input triodes in the stack: the volumes and the Tone meet at V2A's grid, which drives a cathodyne phase inverter; no global feedback",
  // The volumes, knobs in the stack, set the drive, and the inputs are stack switches (INPUT and
  // JUMPER change only the stack and how V1's load is read): one level, named for V1's tube.
  // Makeups from `npm run voicing` at the stock knobs, the Bright input, unjumpered
  // (planning/5E3 Tweed Deluxe/calcs/td8/out-voicing.txt; unchanged by TN-3 and TJ-3).
  bypassMakeupDb: 8.8,
  levels: [
    { id: "12ay7", label: "12AY7 V1", default: true, makeupDb: -16.1 },
  ],
  build: (lv, speaker) => ({ pre: tweed5e3Pre(), post: tweed5e3Post(speaker) }),
};
