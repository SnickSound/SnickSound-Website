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
 *
 * The clean channel's snapshot (`ODS_124`), traced from the 1988 sheet and
 * approved part by part (planning/ODS/ods-skyliner-plan.md, ODS-4 step 1):
 *   Normal jack (1M) → 33k → V1A → STACK (to V1B's grid) → V1B → 0.05 µF →
 *   OD relay at rest → Master 1M audio, 15 pF from its top lug to its wiper →
 *   the Return jack's closed contact → 0.02 µF → PI → 0.1 µF / 220k → 5.1k →
 *   4 × 6L6 → Fender Twin transformer (125A129A), 4 Ω.
 * At rest the OD relay grounds the OD channel's input, so its stages neither
 * load V1B nor feed the master. With nothing in the FX jacks the loop is a
 * wire: the 220k ∥ 250 pF only feeds the Send jack.
 *
 * From the sheet: every part below. Estimated: the PI's balance trimmer
 * centred; the PT's and choke's resistances (as the AB763's, the same Fender
 * Twin PT); the preamp draw; the PI's Miller capacitance (as the other amps').
 * Computed from the stack (planning/ODS/calcs/ods4/stack-impedances.mjs): its
 * input impedance (V1A's load) and the impedance at V1B's grid. Bias: 60 % of
 * 30 W at 440 V. Generic, as the other amps: the plate and transformer
 * low-passes. Tuned by ear: the level's master and presence (fixed: not
 * stack parts, so no knobs).
 */

import { TUBE_12AX7, TUBE_6L6GC, triodeBias, triodeSmallSignal, solveIncreasing, ltpBias, tubePoint } from "../../dsp/tubes.js";
import { RECT_SILICON } from "../../dsp/supply.js";
import { taper } from "../tapers.js";
import {
  DI_VOLTS_PER_FS, tubeTriode, feedbackGridLoad, plateImpedance, ltpCurve, ltpInputImpedance, wholeTail, powerSection,
  CAPS_12AX7, par, PENTODE_Z_OPEN, PUSH_PULL_MISMATCH, PUSH_PULL_ROUND,
} from "./stages.js";
import { rcDivider } from "./rc-networks.js";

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

// The supply: the Fender Twin PT, silicon (6 × 1N4007) into 2 × 300 µF in
// series (150 µF) for the plates, a choke into the 20 µF screen node, 470 Ω
// screen resistors; then 2.2k / 22k / 2.2k into 20 µF for the PI, the OD
// stages and V1 (their ≈ 6 mA as the preamp draw). HT solved for 440 V.
const ODS_SUPPLY = {
  rectifier: RECT_SILICON, bridge: false, mainsV: 120, mainsHz: 60, rSec: 25, rPri: 1,
  c1: 150e-6, rChoke: 100, c2: 20e-6, rScreen: 470, iPre: 6e-3,
};

const ODS_PARTS = {
  inputStopper: 33e3,
  v1bCoupling: 0.05e-6,
  master: { track: 1e6, taper: "A", bright: 15e-12 },
  piCoupling: 0.02e-6,
  // PI: 7025, 820 Ω shared cathode, 24k tail to the feedback node, 1M grid
  // leaks; plates 110k / 120k with the 5k balance trimmer between them
  // (centred). Its B+ is solved for the sheet's 280 V on the 110k side.
  pi: { tube: TUBE_12AX7, rk: 820, rTail: 24e3, rg: 1e6, rl1: 112.5e3, rl2: 122.5e3 },
  piPlateV: 280,
  powerCoupling: 0.1e-6, biasFeed: 220e3, gridStopper: 5.1e3,
  // 4 × 6L6GC at 440 V (≈ 437 V screens), the Twin's transformer (2k plate to
  // plate), 41 mA idle: 60 % of 30 W. `perSide` is the 50/100 switch.
  power: { bPlus: 440, screenV: 437, raa: 2e3, idleMa: 40.9 },
  // Feedback: 4.7k from the 4 Ω tap into 390 Ω; presence, a 2k pot (taper
  // unmarked: linear) in series with 1 µF across the 390 Ω.
  feedback: { rSeries: 4.7e3, rShunt: 390, tapOhm: 4 },
  presence: { track: 2e3, taper: "B", cap: 1e-6 },
};

const ODS_ESTIMATES = {
  stackLoad: 150e3,    // the stack's input impedance at 1 kHz (185k at 100 Hz)
  gridSource: 200e3,   // at V1B's grid, volume 5: 183k at 1 kHz, 213k at 100 Hz
  millerPi: 50e-12,    // the PI's grid, as the other amps'
};

/** Volts rounded to 1 mV: a solved B+ is part of shipped tube-curve keys (engines differ in the last bits). */
const mV = (v) => Math.round(v * 1e3) / 1e3;

/** The PI's B+ that puts its 110k side's plate at the sheet's 280 V. */
function piBPlus() {
  const tail = wholeTail(ODS_PARTS.pi, ODS_PARTS.feedback);
  return solveIncreasing((b) => ltpBias({ ...tail, bPlus: b }).vpa0 - ODS_PARTS.piPlateV, ODS_PARTS.piPlateV, 1000);
}

export const ODS_124 = {
  blocks: ["V1A", "STACK", "V1B", "MASTER", "PI", "POWER"],
  caption: "Stack early, from V1A's plate to V1B's grid (volume, stopper, V1B's own feedback); V1B drives the master into the phase inverter",
  bypassMakeupDb: 38.4,
  // master, presence: knob positions (0–10); perSide: 6L6s a side (2 = 100 W).
  levels: [
    { id: "clean", label: "CLEAN", master: 5, presence: 5, perSide: 2, default: true, makeupDb: -3.0 },
  ],
  build: (lv, speaker) => {
    const P = ODS_PARTS, E = ODS_ESTIMATES;
    const bPlus = mV(bPlusForPlate(ODS_V1A));
    const stage = (label, v, rLoad, rSource) => ({
      label, tube: v.tube, bPlus, rPlate: v.rPlate, rk: v.rk, ck: v.ck, rLoad, rSource,
    });
    const v1a = stage("V1A", ODS_V1A, E.stackLoad, P.inputStopper);
    const v1b = stage("V1B", ODS_V1B, P.master.track, E.gridSource);
    const rsV1b = plateImpedance(v1b);

    // The master: V1B's plate → its upper track (15 pF across it) → wiper,
    // loaded by its lower track, the PI's input and the PI's Miller cap.
    const lower = taper(P.master.taper, lv.master / 10) * P.master.track;
    const upper = P.master.track - lower;
    const rWiper = par(lower, upper + rsV1b);

    // The PI, driven from the wiper; its input impedance is the grid leak
    // bootstrapped by the tail.
    const pi = { ...P.pi, bPlus: mV(piBPlus()), rSource: rWiper };
    const tail = wholeTail(pi, P.feedback);
    const { mu, rp } = tubePoint(ltpCurve(tail, P.biasFeed));
    const zin = ltpInputImpedance({ mu, rp, ...P.pi, rTail: tail.rTail });
    const master = rcDivider([
      { r: rsV1b },
      { r: Math.max(upper, 1), c: P.master.bright },
      { r: par(Math.max(lower, 1), zin), c: E.millerPi },
    ]);
    const presence = (1 - taper(P.presence.taper, lv.presence / 10)) * P.presence.track;
    return {
      pre: [
        { type: "gain", g: DI_VOLTS_PER_FS },
        ...tubeTriode({ ...v1a, lpHz: 20000 }),
      ],
      post: [
        ...tubeTriode({ ...v1b, lpHz: 16000 }),
        { type: "hp", hz: 1 / (2 * Math.PI * P.v1bCoupling * (rsV1b + P.master.track)) },
        ...master,
        { type: "hp", hz: 1 / (2 * Math.PI * P.piCoupling * (rWiper + zin)) },
        ...powerSection({
          pi,
          couplingHz: 1 / (2 * Math.PI * P.powerCoupling * P.biasFeed), otLpHz: 9000,
          load: { zOpen: PENTODE_Z_OPEN, speaker },
          supply: ODS_SUPPLY,
          adaa: true,
          blocking: { rLeak: P.biasFeed, rStopper: P.gridStopper },
          tubes: { tube: TUBE_6L6GC, count: lv.perSide, ...P.power, mismatch: PUSH_PULL_MISMATCH, round: PUSH_PULL_ROUND },
          feedback: { ...P.feedback, presence: { r: presence, c: P.presence.cap } },
        }),
      ],
    };
  },
};
