/*
 * Vox AC30/6 with the Top Boost: JMI drawings OS/010 issue 3 (the Top Boost unit) and
 * OS/065 issue 4 (the AC30/6), the Brilliant channel. Traced and approved part by part
 * (planning/AC30 Top Boost/ac30-topboost-plan.md, TB-5 step 1):
 *   Brilliant input (R1 ∥ R2 68K) → V1 (220K) → C3 500pF → VR2 500K log, 100pF from its
 *   top lug to its wiper → the Top Boost stage (100K, 1.5K ∥ 25µF) → its cathode follower
 *   (56K) → STACK (to V2's grid, through R9) → the PI (V2: 100K / 100K, 1.2K, 47K to ground)
 *   → C6, C9 0.047µF / R20, R21 220K → the Cut (VR3 + C10 0.0047µF across the grid lines) →
 *   1.5K → 4 × EL84 (100Ω screen resistors, one 50Ω ∥ 250µF) → T1 4K → speaker.
 * No global feedback. The Normal and Vib-Trem volumes at 0: R7 joins the stack's `RL`, and
 * the PI's grid 2 sits at AC ground.
 *
 * From the sheets: every part above but C6 and C9 (OS/065 has 0.15µF; 0.047µF, the Treble
 * model's in OS/056, is our choice), and the plate volts each stage's B+ is solved for
 * (V1 170 V, the Top Boost stage 180 V, the PI 230 V). The follower's plate on the 290 V
 * node. Computed: the Top Boost grid's Miller capacitance; the stack's input impedance (the
 * follower's load) and its impedance at the PI's grid (planning/AC30 Top Boost/calcs/tb5/
 * chain-points.mjs). Estimated: the supply's winding, choke and preamp draw (the plates
 * above the sheet's 320 V by the choke's drop), the screens' share. Generic, as the other
 * amps: the plate low-passes, the transformer low-pass, `PENTODE_Z_OPEN`. Set by ear: the
 * follower's rest (its grid 1 V under its cathode, not on the Top Boost stage's 180 V
 * plate, where the 12AX7 would rest in grid current), and each level's volume and Cut.
 * VR2's taper is unmarked: 30A, as the stack's pots.
 */

import { TUBE_12AX7, TUBE_EL84, triodeCurrent, triodeSmallSignal, solveIncreasing, ltpBias, tubePoint } from "../../../../src/lab/dsp/tubes.js";
import { RECT_GZ34 } from "../../../../src/lab/dsp/supply.js";
import { taper, inverseTaper } from "../../../../src/lab/models/tapers.js";
import {
  DI_VOLTS_PER_FS, tubeTriode, plateImpedance, ltpCurve, ltpInputImpedance, powerSection, bPlusForPlate, decimatorGuard,
  CAPS_12AX7, GRID_R_12AX7, par, PENTODE_Z_OPEN, PUSH_PULL_MISMATCH, PUSH_PULL_ROUND,
} from "../../../../src/lab/models/snapshots/stages.js";
import { rcLadder, Z } from "../../../../src/lab/models/snapshots/rc-networks.js";

/** V1's Brilliant triode: its share of the cathode it shares with the Normal triode (R4 1.5K ∥ C1 25µF). */
export const AC30_V1 = Object.freeze({ tube: TUBE_12AX7, rPlate: 220e3, rk: 2 * 1.5e3, ck: 25e-6 / 2, plateV: 170 });

/** The Top Boost gain stage (OS/010, pins 1-2-3). */
export const AC30_TB = Object.freeze({ tube: TUBE_12AX7, rPlate: 100e3, rk: 1.5e3, ck: 25e-6, plateV: 180 });

/** The cathode follower (pins 6-7-8): 56K, its plate on the 290 V node; its cathode 180 V on the sheet. */
export const AC30_CF = Object.freeze({ tube: TUBE_12AX7, rk: 56e3, bPlus: 290, cathodeV: 180 });

/** V2, the long-tail-pair PI: grid leaks (R8, R17) to the tail's top; 230 V plates on the sheet. */
export const AC30_PI = Object.freeze({ tube: TUBE_12AX7, rl1: 100e3, rl2: 100e3, rk: 1.2e3, rTail: 47e3, rg: 1e6, plateV: 230 });

export const AC30_PARTS = {
  inputStopper: 34e3,                  // R1 ∥ R2 68K: the full-level jack (the other empty)
  c3: 500e-12,
  vr2: { track: 500e3, taper: "A30", bright: 100e-12 },
  mixer: 220e3,                        // R7, the Normal channel's mixing resistor (its volume at 0)
  powerCoupling: 47e-9, biasFeed: 220e3, gridStopper: 1.5e3,
  cut: { least: 250e3, taper: "A", c: 4.7e-9 },    // VR3 250K log, a rheostat, and C10
  // 4 × EL84 on one 50Ω ∥ 250µF, T1 4K. The plates sit on the reservoir: the sheet's 320 V
  // (C40, after the choke) plus the choke's drop (150 Ω × the screens' ≈ 22 mA and the
  // preamp's 15 mA); the screens 320 V less their 100Ω's drop (≈ 5.5 mA a tube).
  power: { count: 2, bPlus: 325.6, screenV: 319.4, raa: 4e3, cathode: { rk: 50, ck: 250e-6 } },
};

const AC30_ESTIMATES = {
  followerVgk: -1,      // the follower's grid under its cathode at rest (set by ear: TB-5 step 1)
  stackLoad: 110e3,     // the stack's input impedance at 1 kHz (139k at 100 Hz, 102k at 5 kHz)
  stackOut: 143e3,      // the stack at the PI's grid, 1 kHz (148k at 100 Hz, 136k at 5 kHz)
};

// The supply: a GZ34 into C39 16µF (the plates); CH1 into C40 16µF, the sheet's 320 V (the
// screens, the preamp). Estimated: the HT winding 60 Ω a side, the primary 2 Ω (240 V, 50 Hz),
// the choke 150 Ω, the preamp's draw 15 mA (V1, the Top Boost stage and follower, the PI and
// the Vib-Trem channel). The winding's AC is solved for the plates' volts at idle.
export const AC30_SUPPLY = {
  rectifier: RECT_GZ34, bridge: false, mainsV: 240, mainsHz: 50, rSec: 60, rPri: 2,
  c1: 16e-6, rChoke: 150, c2: 16e-6, rScreen: 100, iPre: 15e-3,
};

const AC30_GUARD_HZ = 14000;
/**
 * The Volume past the highest level's, where the Top Boost stage is a square wave: it and
 * the follower are antialiased, and its grid's cap charges no faster than this (s; 27 µs at
 * 10, a few samples), or harmonics past 170 kHz fold down to within 47 dB of the note.
 */
const AC30_HOT = Object.freeze({ above: 4, leastCharge: 0.2e-3 });

/** Volts rounded to 1 mV: a solved B+ is part of shipped tube-curve keys (engines differ in the last bits). */
const mV = (v) => Math.round(v * 1e3) / 1e3;

/** The PI's B+ for the sheet's 230 V plates (its tail to ground: no feedback node). */
function piBPlus() {
  return solveIncreasing((b) => ltpBias({ ...AC30_PI, bPlus: b }).vpa0 - AC30_PI.plateV, AC30_PI.plateV, 1000);
}

/**
 * The follower's output impedance at the sheet's operating point (its grid and cathode at
 * 180 V), 1 / (gm + gp + 1/rk): the stack's `RS`. The snapshot's follower rests lower (set
 * by ear); against this its 403 Ω moves the stack by under 0.01 dB.
 */
export function topBoostSourceImpedance() {
  const { tube, rk, bPlus, cathodeV } = AC30_CF;
  const curve = { kind: "follower", tube, bPlus, rk, rLoad: Infinity, gridV: cathodeV, rSource: 0 };
  return tubePoint(curve).zout;
}

/**
 * The PI's grid load, the stack's `RL` and `CM`: R8 bootstrapped by the tail
 * (`ltpInputImpedance`) in parallel with R7, and Cgk·(1 − Ak) + (1 + A)·Cgp with the Cut
 * at `cut` (by default the drive levels', which all share one), its plates loaded by the
 * power grids' leaks and half of VR3 (above C10's corner). The preset's `CM` rounds it.
 */
export function ac30PiGridLoad(cut = AC30_TOP_BOOST.levels[0].cut) {
  const P = AC30_PARTS, pi = { ...AC30_PI, bPlus: mV(piBPlus()) };
  const { mu, rp } = tubePoint(ltpCurve(pi, P.biasFeed));
  const rl = par(par(pi.rl1, P.biasFeed), cut / 2);
  const a = 1 / (rp + rl);
  const ak = (mu * a) / ((mu + 1) * 2 * a + 1 / (pi.rk + pi.rTail));
  const gain = rl * a * (mu - (mu + 1) * ak);
  const zin = ltpInputImpedance({ mu, rp, rl1: rl, rl2: rl, rk: pi.rk, rTail: pi.rTail, rg: pi.rg });
  return { gain, ak, rl: par(P.mixer, zin), cm: CAPS_12AX7.cgk * (1 - ak) + (1 + gain) * CAPS_12AX7.cgp };
}

/**
 * The follower with its grid `vgk` under its cathode at rest (its plate at `bPlus`), its
 * output the cathode's open-circuit voltage scaled by 1 + Zout / rLoad, as `tubeFollower`'s.
 */
function followerAt({ tube, bPlus, rk, rLoad, vgk, rSource, adaa }) {
  const i = solveIncreasing((x) => x - triodeCurrent(tube, vgk, bPlus - x * rk), 0, bPlus / rk);
  const curve = { kind: "follower", tube, bPlus, rk, rLoad, gridV: mV(i * rk + vgk), rSource };
  const cf = tubePoint(curve);
  return [
    { type: "shape", label: "CF", pos: cf.pos, neg: cf.neg, curve, ...(adaa && { adaa }) },
    { type: "gain", g: cf.gain * (1 + cf.zout / rLoad) },
  ];
}

/** The PI and power stage, the Cut's rheostat at `cut` (Ω). */
export function ac30Power(speaker, cut) {
  const P = AC30_PARTS;
  return powerSection({
    pi: { ...AC30_PI, bPlus: mV(piBPlus()), rSource: AC30_ESTIMATES.stackOut },
    couplingHz: 1 / (2 * Math.PI * P.powerCoupling * P.biasFeed), otLpHz: 9000,
    load: { zOpen: PENTODE_Z_OPEN, speaker },
    supply: AC30_SUPPLY,
    adaa: true,
    blocking: { rLeak: P.biasFeed, rStopper: P.gridStopper },
    tubes: { tube: TUBE_EL84, ...P.power, mismatch: PUSH_PULL_MISMATCH, round: PUSH_PULL_ROUND },
    cut: { r: cut, c: P.cut.c },
  });
}

export const AC30_TOP_BOOST = {
  blocks: ["V1", "VOL", "TB", "CF", "STACK", "PI", "POWER"],
  caption: "Top Boost: a gain stage and a cathode follower drive the stack, which feeds the phase inverter; no global feedback",
  bypassMakeupDb: 24.2,
  // volume: VR2's knob (0–10, 30A); cut: VR3's resistance (250K at its least cut). Volume and
  // Cut set by ear, VR3 at 124K on all three (about half its resistance, near the least cut;
  // the stack's CM is computed there). On Strat peaks, dB past each stage's knee
  // (planning/AC30 Top Boost/calcs/tb5-2/out-voicing-final.txt):
  //   CLEAN    (1.98 % of VR2's track)  Top Boost stage −3.3, follower +1.5, PI +1.3, power grids +7.8
  //   CHIME    (4.80 %)                 Top Boost stage +3.3, follower +5.2, PI +6.5, power grids +9.8
  //   CRANKED  (24.0 %)                 Top Boost stage +13.9, follower +5.9, PI +10.8, power grids +11.9
  // No feedback: the plates pass their knee on the speaker's resonance first. Makeups from
  // `npm run voicing`.
  levels: [
    { id: "clean", label: "CLEAN", volume: 0.33, cut: 124e3, makeupDb: -12.2 },
    { id: "chime", label: "CHIME", volume: 0.8, cut: 124e3, default: true, makeupDb: -15.4 },
    { id: "cranked", label: "CRANKED", volume: 4, cut: 124e3, makeupDb: -18.4 },
  ],
  // Cut: 0 is VR3's whole track (the least cut), 25K half way. The stack keeps the levels' `CM`.
  controls: [
    { id: "gain", label: () => "VOLUME", hint: "Preamp gain, loudness matched", at: (lv) => lv.volume, set: (v) => ({ volume: v }) },
    {
      id: "cut", label: () => "CUT", hint: "Power amp treble cut",
      at: (lv) => 10 * (1 - inverseTaper(AC30_PARTS.cut.taper, lv.cut / AC30_PARTS.cut.least)),
      set: (v) => ({ cut: Math.max(1, taper(AC30_PARTS.cut.taper, 1 - v / 10) * AC30_PARTS.cut.least) }),
    },
  ],
  build: (lv, speaker) => {
    const P = AC30_PARTS, E = AC30_ESTIMATES, T = TUBE_12AX7;
    const v1 = { label: "V1", ...AC30_V1, bPlus: mV(bPlusForPlate(AC30_V1)), rLoad: P.vr2.track, rSource: P.inputStopper };
    const rsV1 = plateImpedance(v1);

    // VR2: C3 from V1's plate into its top, 100pF across its upper track, its wiper on the
    // Top Boost grid (its lower track and the grid's Miller capacitance).
    const lower = Math.max(taper(P.vr2.taper, lv.volume / 10) * P.vr2.track, 1);
    const upper = Math.max(P.vr2.track - lower, 1);
    const tbBPlus = mV(bPlusForPlate(AC30_TB));
    const { mu, rp } = triodeSmallSignal({ tube: T, bPlus: tbBPlus, rPlate: AC30_TB.rPlate, rk: AC30_TB.rk });
    const tbMiller = CAPS_12AX7.cgk + (1 + (mu * AC30_TB.rPlate) / (AC30_TB.rPlate + rp)) * CAPS_12AX7.cgp;
    const tb = {
      label: "TB", ...AC30_TB, bPlus: tbBPlus, rLoad: null, rSource: par(lower, upper + rsV1),
    };
    const adaa = lv.volume > AC30_HOT.above;
    return {
      pre: [
        { type: "gain", g: DI_VOLTS_PER_FS },
        ...tubeTriode({ ...v1, lpHz: 20000 }),
        ...rcLadder([
          { series: Z.r(rsV1) }, { series: Z.c(P.c3) },
          { series: Z.par(Z.r(upper), Z.c(P.vr2.bright)) }, { shunt: Z.par(Z.r(lower), Z.c(tbMiller)) },
        ]),
        ...tubeTriode({
          ...tb, lpHz: 16000, ...(adaa && { adaa }),
          block: { c: P.c3, rCharge: Math.max(AC30_HOT.leastCharge / P.c3, rsV1 + upper + par(lower, GRID_R_12AX7)), rRelease: rsV1 + P.vr2.track },
        }),
        ...followerAt({ tube: T, bPlus: AC30_CF.bPlus, rk: AC30_CF.rk, rLoad: E.stackLoad, vgk: E.followerVgk, rSource: plateImpedance(tb), adaa }),
        ...decimatorGuard(AC30_GUARD_HZ),
      ],
      post: ac30Power(speaker, lv.cut),
    };
  },
};
