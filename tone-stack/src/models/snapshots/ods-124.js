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
 *   4 × 6L6 → Fender Twin transformer (125A129A), 4 Ω (the cabs: see `power`).
 * At rest the OD relay grounds the OD channel's input, so its stages neither
 * load V1B nor feed the master. With nothing in the FX jacks the loop is a
 * wire: the 220k ∥ 250 pF only feeds the Send jack.
 *
 * The OD channel (the OD relay energized; ODS-7 step 1, approved):
 *   V1B → 0.05 µF → 220k → OD trimmer 345.5k (top lug to ground) → its wiper →
 *   68k → OD1 → 0.01 µF → 100k → Level 250k audio → 180k → OD2 → 0.005 µF →
 *   150k → Ratio 100k linear → its wiper → the master's top → as CLEAN.
 * OD1 and OD2 (V2): 12AX7 (7025), 100k plate at 200 V, 1.5k / 4.7 µF, 270 pF
 * from plate to cathode: to ground in the audio band, the cathode bypassed.
 * V1B no longer feeds the master; its plate sees the 220k and the trimmer.
 *
 * From the sheet: every part below. Estimated: the PI's balance trimmer and
 * the OD trimmer centred; the PT's and choke's resistances (as the AB763's,
 * the same Fender Twin PT); the preamp draw; the PI's Miller capacitance (as
 * the other amps'). Computed from the stack (planning/ODS/calcs/ods4/
 * stack-impedances.mjs): its input impedance (V1A's load) and the impedance
 * at V1B's grid. Each supply node solved for its stage's plate volts on the
 * sheet. Bias: 60 % of 30 W at 440 V. Generic, as the other amps: V1A's and
 * V1B's plate low-passes, the transformer low-pass. Left out: the shielded
 * leads at the Level's and Ratio's lugs (≤ 0.4 dB at 15 kHz on the OD level).
 * Tuned by ear: each level's master, presence, Level and Ratio (`controls`: not
 * stack parts, so their knobs are the listening amp's).
 */

import { TUBE_12AX7, TUBE_6L6GC, triodeSmallSignal, solveIncreasing, ltpBias, tubePoint } from "../../../../src/lab/dsp/tubes.js";
import { RECT_SILICON } from "../../../../src/lab/dsp/supply.js";
import { taper } from "../../../../src/lab/models/tapers.js";
import {
  DI_VOLTS_PER_FS, tubeTriode, feedbackGridLoad, plateImpedance, ltpCurve, ltpInputImpedance, wholeTail, powerSection, bPlusForPlate,
  CAPS_12AX7, GRID_R_12AX7, par, PENTODE_Z_OPEN, PUSH_PULL_MISMATCH, PUSH_PULL_ROUND,
} from "../../../../src/lab/models/snapshots/stages.js";
import { rcDivider, rcLadder, Z } from "../../../../src/lab/models/snapshots/rc-networks.js";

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

/** OD1's and OD2's own parts (the schematic gives both the same). */
export const ODS_OD_STAGE = Object.freeze({
  tube: TUBE_12AX7,
  rPlate: 100e3,
  rk: 1.5e3,
  ck: 4.7e-6,
  /** Plate volts at idle (the schematic). */
  plateV: 200,
  /** Plate to cathode; the cathode bypassed, so to ground in the audio band. */
  plateCap: 270e-12,
});

/** A triode's Miller capacitance at its AC plate load: Cgk + (1 + A)·Cgp, as V1B's `CM`. */
function millerCap({ tube, bPlus, rPlate, rk }, rLoad) {
  const { mu, rp } = triodeSmallSignal({ tube, bPlus, rPlate, rk });
  const rl = par(rPlate, rLoad);
  return CAPS_12AX7.cgk + (1 + (mu * rl) / (rl + rp)) * CAPS_12AX7.cgp;
}

export { bPlusForPlate };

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
export const ODS_SUPPLY = {
  rectifier: RECT_SILICON, bridge: false, mainsV: 120, mainsHz: 60, rSec: 25, rPri: 1,
  c1: 150e-6, rChoke: 100, c2: 20e-6, rScreen: 470, iPre: 6e-3,
};

export const ODS_PARTS = {
  inputStopper: 33e3,
  v1bCoupling: 0.05e-6,
  // Audio pots: 15A (not marked on the sheet).
  master: { track: 1e6, taper: "A15", bright: 15e-12 },
  piCoupling: 0.02e-6,
  // PI: 7025, 820 Ω shared cathode, 24k tail to the feedback node, 1M grid
  // leaks; plates 110k / 120k with the 5k balance trimmer between them
  // (centred). Its B+ is solved for the sheet's 280 V on the 110k side.
  pi: { tube: TUBE_12AX7, rk: 820, rTail: 24e3, rg: 1e6, rl1: 112.5e3, rl2: 122.5e3 },
  piPlateV: 280,
  powerCoupling: 0.1e-6, biasFeed: 220e3, gridStopper: 5.1e3,
  // 4 × 6L6GC at 440 V (≈ 437 V screens), the Twin's transformer (2k plate to
  // plate), 41 mA idle: 60 % of 30 W. `perSide` is the 50/100 switch.
  // Every cab is taken as matched to its tap (the EVM12L 1x12, one 8 Ω driver,
  // as on an 8 Ω tap: on the sheet's 4 Ω jack it would be a 2:1 mismatch), the
  // feedback still from the 4 Ω tap: the plate load and the loop are the sheet's.
  power: { bPlus: 440, screenV: 437, raa: 2e3, idleMa: 40.9 },
  // Feedback: 4.7k from the 4 Ω tap into 390 Ω; presence, a 2k pot (taper
  // unmarked: linear) in series with 1 µF across the 390 Ω.
  feedback: { rSeries: 4.7e3, rShunt: 390, tapOhm: 4 },
  presence: { track: 2e3, taper: "B", cap: 1e-6 },
  // The OD channel: V1B's 0.05 µF → feed → trimmer → stopper → OD1 →
  // coupling → feed → Level → stopper → OD2 → coupling → feed → Ratio.
  od: {
    feed: 220e3, trimmer: 345.5e3, od1Stopper: 68e3,
    od1Coupling: 0.01e-6, levelFeed: 100e3, level: { track: 250e3, taper: "A15" }, od2Stopper: 180e3,
    od2Coupling: 0.005e-6, ratioFeed: 150e3, ratio: { track: 100e3, taper: "B" },
  },
};

const ODS_ESTIMATES = {
  stackLoad: 159e3,    // the stack's input impedance at 1 kHz (217k at 100 Hz)
  gridSource: 250e3,   // at V1B's grid, volume 5: 233k at 1 kHz, 266k at 100 Hz
  millerPi: 50e-12,    // the PI's grid, as the other amps'
  odTrimmer: 0.5,      // the OD trimmer's wiper (not on the sheet): centred
};

const ODS_OD_BLOCKS = ["V1A", "STACK", "V1B", "OD1", "LEVEL", "OD2", "RATIO", "MASTER", "PI", "POWER"];

/** The master's knob (8/3: its wiper at 8 % of the track on 15A), to the last digit so the shipped tube curves match. */
const ODS_MASTER = 2.666666666666667;
const ODS_RATIO = 4;

/** Volts rounded to 1 mV: a solved B+ is part of shipped tube-curve keys (engines differ in the last bits). */
const mV = (v) => Math.round(v * 1e3) / 1e3;

/** A coupling cap `c` against the resistance `r` it sees, as a first-order high-pass. */
const hp = (c, r) => ({ type: "hp", hz: 1 / (2 * Math.PI * c * r) });

/**
 * The OD channel, from V1B's plate (its impedance `rsV1b`) to the master:
 * `rRatio`, the Ratio wiper's resistance (what drives the master's top), and
 * `stages(master)`, the chain from V1B's plate to the PI's grid, through the
 * master `{ upper, load, input }` (its upper track, its wiper's load, the
 * resistance into its top). Each network exact (`rcLadder`), each coupling
 * cap its own high-pass, each grid's Miller cap from its stage's gain. OD1
 * and OD2 block on the coupling cap ahead of them (as the JCM800's V2A).
 * ADAA on both: every clipper here follows the stack, and without it the PI
 * and power stage re-clip their harmonics into the band (measured with
 * planning/ODS/calcs/ods7/adaa-trial.mjs). Neither alone is enough.
 */
function odChannel(lv, rsV1b) {
  const P = ODS_PARTS, O = P.od, S = ODS_OD_STAGE;
  const bPlus = mV(bPlusForPlate(S));
  const pot = (track, share) => ({ upper: (1 - share) * track, lower: Math.max(share * track, 1) });
  const trim = pot(O.trimmer, ODS_ESTIMATES.odTrimmer);
  const level = pot(O.level.track, taper(O.level.taper, lv.odLevel / 10));
  const ratio = pot(O.ratio.track, taper(O.ratio.taper, lv.ratio / 10));
  const odStage = (label, rLoad, rSource) => ({ label, tube: S.tube, bPlus, rPlate: S.rPlate, rk: S.rk, ck: S.ck, rLoad, rSource });
  // OD1 and OD2 have the same parts and B+: the same plate impedance.
  const rsOd = plateImpedance(odStage("OD", Infinity, 0));
  // OD1's plate: the 100k into the Level's track (OD2's grid draws nothing).
  const od1 = odStage("OD1", O.levelFeed + O.level.track, par(trim.lower, trim.upper + O.feed + rsV1b) + O.od1Stopper);
  const rRatio = par(ratio.lower, ratio.upper + O.ratioFeed + rsOd);
  const stages = ({ upper, load, input }) => {
    const od2Load = O.ratioFeed + ratio.upper + par(ratio.lower, input);
    const od2 = odStage("OD2", od2Load, par(level.lower, level.upper + O.levelFeed + rsOd) + O.od2Stopper);
    return [
      hp(P.v1bCoupling, rsV1b + O.feed + O.trimmer),
      ...rcLadder([
        { series: Z.r(rsV1b + O.feed + trim.upper) }, { shunt: Z.r(trim.lower) },
        { series: Z.r(O.od1Stopper) }, { shunt: Z.c(millerCap(od1, od1.rLoad)) },
      ]),
      ...tubeTriode({
        ...od1, adaa: true,
        block: {
          c: P.v1bCoupling,
          rCharge: rsV1b + O.feed + trim.upper + par(trim.lower, O.od1Stopper + GRID_R_12AX7),
          rRelease: rsV1b + O.feed + O.trimmer,
        },
      }),
      hp(O.od1Coupling, rsOd + O.levelFeed + O.level.track),
      ...rcLadder([
        { series: Z.r(rsOd) }, { shunt: Z.c(S.plateCap) },
        { series: Z.r(O.levelFeed + level.upper) }, { shunt: Z.r(level.lower) },
        { series: Z.r(O.od2Stopper) }, { shunt: Z.c(millerCap(od2, od2Load)) },
      ]),
      ...tubeTriode({
        ...od2, adaa: true,
        block: {
          c: O.od1Coupling,
          rCharge: rsOd + O.levelFeed + level.upper + par(level.lower, O.od2Stopper + GRID_R_12AX7),
          rRelease: rsOd + O.levelFeed + O.level.track,
        },
      }),
      hp(O.od2Coupling, rsOd + od2Load),
      ...rcLadder([
        { series: Z.r(rsOd) }, { shunt: Z.c(S.plateCap) },
        { series: Z.r(O.ratioFeed + ratio.upper) }, { shunt: Z.r(ratio.lower) },
        { series: Z.par(Z.r(upper), Z.c(P.master.bright)) }, { shunt: Z.par(Z.r(load), Z.c(ODS_ESTIMATES.millerPi)) },
      ]),
    ];
  };
  return { rRatio, stages };
}

/** The PI's B+ that puts its 110k side's plate at the sheet's 280 V. */
function piBPlus() {
  const tail = wholeTail(ODS_PARTS.pi, ODS_PARTS.feedback);
  return solveIncreasing((b) => ltpBias({ ...tail, bPlus: b }).vpa0 - ODS_PARTS.piPlateV, ODS_PARTS.piPlateV, 1000);
}

/** The PI, driven from `rSource`. */
const odsPi = (rSource) => ({ ...ODS_PARTS.pi, bPlus: mV(piBPlus()), rSource });

/** The PI and power stage: driven from `rSource`, its presence knob at `presence` (0–10), `perSide` 6L6s a side. */
export function odsPower(speaker, { rSource, presence, perSide }) {
  const P = ODS_PARTS, r = (1 - taper(P.presence.taper, presence / 10)) * P.presence.track;
  return powerSection({
    pi: odsPi(rSource),
    couplingHz: 1 / (2 * Math.PI * P.powerCoupling * P.biasFeed), otLpHz: 9000,
    load: { zOpen: PENTODE_Z_OPEN, speaker },
    supply: ODS_SUPPLY,
    adaa: true,
    blocking: { rLeak: P.biasFeed, rStopper: P.gridStopper },
    tubes: { tube: TUBE_6L6GC, count: perSide, ...P.power, mismatch: PUSH_PULL_MISMATCH, round: PUSH_PULL_ROUND },
    feedback: { ...P.feedback, presence: { r, c: P.presence.cap } },
  });
}

export const ODS_124 = {
  blocks: ["V1A", "STACK", "V1B", "MASTER", "PI", "POWER"],
  caption: "Stack early, from V1A's plate to V1B's grid (volume, stopper, V1B's own feedback); V1B drives the master, or the two OD stages, into the phase inverter",
  bypassMakeupDb: 23.8,
  // master, presence: knob positions (0–10); perSide: 6L6s a side (2 = 100 W).
  // channel "od": the OD relay energized; odLevel, ratio: the Level and Ratio
  // knobs (0–10), out of the circuit on CLEAN. The master is the same on every level (one knob on the amp).
  levels: [
    { id: "clean", label: "CLEAN", odLevel: 2, ratio: ODS_RATIO, master: ODS_MASTER, presence: 4, perSide: 2, default: true, makeupDb: -10.1 },
    { id: "od", label: "OD", channel: "od", odLevel: 2, ratio: ODS_RATIO, master: ODS_MASTER, presence: 4, perSide: 2, makeupDb: -7.8, blocks: ODS_OD_BLOCKS },
  ],
  controls: [
    { id: "level", label: () => "LEVEL", hint: "Second OD stage drive, loudness matched", idleHint: "OD only", when: (lv) => lv.channel === "od", at: (lv) => lv.odLevel, set: (v) => ({ odLevel: v }) },
    { id: "ratio", label: () => "RATIO", hint: "OD output, loudness matched", idleHint: "OD only", when: (lv) => lv.channel === "od", at: (lv) => lv.ratio, set: (v) => ({ ratio: v }) },
    { id: "master", label: () => "MASTER", hint: "Power amp drive, loudness matched", at: (lv) => lv.master, set: (v) => ({ master: v }) },
    { id: "presence", label: () => "PRESENCE", hint: "Power amp treble", at: (lv) => lv.presence, set: (v) => ({ presence: v }) },
  ],
  build: (lv, speaker) => {
    const P = ODS_PARTS, E = ODS_ESTIMATES;
    const od = lv.channel === "od";
    const bPlus = mV(bPlusForPlate(ODS_V1A));
    const stage = (label, v, rLoad, rSource) => ({
      label, tube: v.tube, bPlus, rPlate: v.rPlate, rk: v.rk, ck: v.ck, rLoad, rSource,
    });
    const v1a = stage("V1A", ODS_V1A, E.stackLoad, P.inputStopper);
    const v1b = stage("V1B", ODS_V1B, od ? ODS_V1B.loads.od : P.master.track, E.gridSource);
    const rsV1b = plateImpedance(v1b);

    // The master: its top fed from V1B's plate (CLEAN) or the Ratio's wiper
    // (OD), its upper track with the 15 pF across it, its wiper loaded by its
    // lower track, the PI's input and the PI's Miller cap.
    const masterAt = (dial) => { const lower = taper(P.master.taper, dial / 10) * P.master.track; return { lower, upper: P.master.track - lower }; };
    const wiperAt = ({ lower, upper }, channel) => par(lower, upper + (channel ? channel.rRatio : rsV1b));
    const { lower, upper } = masterAt(lv.master);
    const odc = od ? odChannel(lv, rsV1b) : null;
    const rWiper = wiperAt({ lower, upper }, odc);

    // The PI, driven from the wiper; its input impedance is the grid leak
    // bootstrapped by the tail. Its curve keeps the source impedance of the levels' Master and
    // Ratio (only its grid current sees it): each of their steps would solve the feedback's anew.
    const rSource = wiperAt(masterAt(ODS_MASTER), od ? odChannel({ ...lv, ratio: ODS_RATIO }, rsV1b) : null);
    const tail = wholeTail(odsPi(rSource), P.feedback);
    const { mu, rp } = tubePoint(ltpCurve(tail, P.biasFeed));
    const zin = ltpInputImpedance({ mu, rp, ...P.pi, rTail: tail.rTail });
    const masterLoad = par(Math.max(lower, 1), zin);
    const toPi = od
      ? odc.stages({ upper: Math.max(upper, 1), load: masterLoad, input: upper + masterLoad })
      : [
        hp(P.v1bCoupling, rsV1b + P.master.track),
        ...rcDivider([
          { r: rsV1b },
          { r: Math.max(upper, 1), c: P.master.bright },
          { r: masterLoad, c: E.millerPi },
        ]),
      ];
    return {
      pre: [
        { type: "gain", g: DI_VOLTS_PER_FS },
        ...tubeTriode({ ...v1a, lpHz: 20000 }),
      ],
      post: [
        ...tubeTriode({ ...v1b, lpHz: 16000 }),
        ...toPi,
        hp(P.piCoupling, rWiper + zin),
        ...odsPower(speaker, { rSource, presence: lv.presence, perSide: lv.perSide }),
      ],
    };
  },
};
