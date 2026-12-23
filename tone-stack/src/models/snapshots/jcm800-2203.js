/*
 * JCM800 2203 (Marshall, 1981–89):
 *   HI: V1A (2.7k/0.68 µF) → 22 nF → 470k∥470pF peaker → GAIN (1M A, 1 nF Bright) →
 *       V1B (10k unbypassed cold clipper) → 22 nF → 470k∥470pF / 470k → V2A (820 Ω) →
 *       CF → STACK → Master (in stack) → LTP PI → 4×EL34.
 *   LO: enters after V1A's coupling cap (bypasses V1A).
 *
 * Exact interstage networks via `rcDivider`; ADAA on V2A, PI, and power stage plus
 * `decimatorGuard` (100 ms engine lead-in settles V1B's 7 Hz coupling-cap DC shift).
 * Supply: `PLEXI_SUPPLY` (470 V plates, 35 mA idle) with `PUSH_PULL_ROUND`.
 * PI: 12AX7 (82k/100k, 470 Ω, 10k tail via 4.7k ∥ 100k); feedback ~4.9 dB from 4 Ω
 * tap with 22k presence at 5 (+1.15 dB from ~110 Hz).
 * Bright toggle switches the 1 nF gain-pot bright cap. Estimates: `JCM800_ESTIMATES`.
 *
 * Gain Control Lab's cold clipper amp is the same amp from V1B's grid on
 * (`jcm800FromV1b`, `jcm800Power`), its stack and master aside.
 */

import { taper } from "../../../../src/lab/models/tapers.js";
import { TUBE_12AX7, TUBE_EL34 } from "../../../../src/lab/dsp/tubes.js";
import { DI_VOLTS_PER_FS, tubeTriode, tubeFollower, plateImpedance, GRID_R_12AX7, masterSource, attenuate, par, powerSection, PUSH_PULL_MISMATCH, PUSH_PULL_ROUND, PENTODE_Z_OPEN, decimatorGuard, offStops } from "../../../../src/lab/models/snapshots/stages.js";
import { rcDivider } from "../../../../src/lab/models/snapshots/rc-networks.js";
import { PLEXI_SUPPLY } from "./super-lead-1959.js";

export const JCM800_PARTS = {
  rPlate: 100e3,
  v1a: { rk: 2.7e3, ck: 0.68e-6 },
  v1aCoupling: 22e-9,
  peaker: { r: 470e3, c: 470e-12 },               // ahead of the gain pot, on both inputs
  gainPot: { track: 1e6, taper: "A", bright: 1000e-12 },
  v1b: { rk: 10e3 },                              // the cold clipper, unbypassed
  v1bCoupling: 22e-9,
  v2aFeed: { r: 470e3, c: 470e-12 }, v2aLeak: 470e3,
  v2a: { rk: 820 },                               // unbypassed, DC-coupled to the CF
  piCoupling: 22e-9, gridLeak: 220e3,
  gridStopper: 5.6e3,
  // Supply nodes: V1 (V1A and V1B) 280 V, V2 (V2A and cathode follower) 290 V, PI 330 V.
  bPlusV1: 280, bPlusV2: 290, bPlusPi: 330,
  // PI: 12AX7 long-tail pair, 82k / 100k plates, 470 Ω bias resistor, 10k tail, 1M grid leaks.
  pi: { tube: TUBE_12AX7, rl1: 82e3, rl2: 100e3, rk: 470, rTail: 10e3 },
  inputStopper: 68e3, cfRk: 100e3, stackLoad: 50e3,
  power: { count: 2, bPlus: 470, screenV: 460, raa: 1.7e3, idleMa: 35 },
  // Feedback: 100k from the 4 Ω tap into 4.7k to ground; presence (22k
  // linear rheostat in series with 0.1 µF) across the 4.7k, at 5 unless set.
  feedback: { rSeries: 100e3, rShunt: 4.7e3, tapOhm: 4 },
  presence: { pot: 22e3, taper: "B", at: 0.5, cap: 0.1e-6 },
};
export const JCM800_ESTIMATES = {
  // What drives the PI's grid (only its grid current sees it): the master's
  // wiper at its stock 5 (1M, 15A as the stack's), the stack's output
  // (≈ 50k, an estimate) above it.
  stackOut: 50e3, masterTrack: 1e6, masterTaper: "A15", masterAt: 0.5,
  // Cgk·(1 − Ak) + (1 + A)·Cgp + wiring, A the stage's gain to its plate.
  millerV1b: 20e-12,  // A ≈ 8
  millerV2a: 80e-12,  // A ≈ 41
};
const JCM800_GUARD_HZ = 14000;
const JCM800_LOAD = { zOpen: PENTODE_Z_OPEN };
const highPass = (c, r) => ({ type: "hp", hz: 1 / (2 * Math.PI * c * r) });

/** V1B, driven from `rSource`: 10k unbypassed, into V2A's feed. `block`: its grid blocking (`tubeTriode`). */
function v1bStage(rSource, block) {
  const P = JCM800_PARTS;
  return {
    label: "V1B", tube: TUBE_12AX7, bPlus: P.bPlusV1, rPlate: P.rPlate, rLoad: P.v2aFeed.r + P.v2aLeak,
    ...P.v1b, rSource, ...(block && { block }),
  };
}

/** From V1B's grid to the cathode follower's output: V1B, V2A and the follower. */
export function jcm800FromV1b({ rSource, block }) {
  const P = JCM800_PARTS, E = JCM800_ESTIMATES;
  const v1b = v1bStage(rSource, block), rsV1b = plateImpedance(v1b);
  // V2A's grid: V1B's plate and the 470k feed, against the 470k leak. DC-coupled to the follower.
  const v2a = {
    label: "V2A", tube: TUBE_12AX7, bPlus: P.bPlusV2, rPlate: P.rPlate, rLoad: null,
    ...P.v2a, rSource: par(rsV1b + P.v2aFeed.r, P.v2aLeak),
  };
  return [
    ...tubeTriode({ ...v1b, lpHz: 16000 }),
    highPass(P.v1bCoupling, rsV1b + P.v2aFeed.r + P.v2aLeak),
    ...rcDivider([{ r: rsV1b }, P.v2aFeed, { r: P.v2aLeak, c: E.millerV2a }]),
    // Blocking: V1B's coupling cap charges through V1B's plate and the
    // 470k feed (its 470 pF passes the treble, not the charge).
    ...tubeTriode({
      ...v2a, lpHz: 16000, adaa: true,
      block: {
        c: P.v1bCoupling, rCharge: rsV1b + P.v2aFeed.r + GRID_R_12AX7, rRelease: rsV1b + P.v2aFeed.r + P.v2aLeak,
      },
    }),
    ...tubeFollower({ tube: TUBE_12AX7, bPlus: P.bPlusV2, rk: P.cfRk, rLoad: P.stackLoad, from: v2a }),
    ...decimatorGuard(JCM800_GUARD_HZ),
  ];
}

/** The PI and power stage, its presence at `presenceAt` (0–1). */
export function jcm800Power(speaker, presenceAt = JCM800_PARTS.presence.at) {
  const P = JCM800_PARTS, E = JCM800_ESTIMATES;
  return powerSection({
    pi: { ...P.pi, bPlus: P.bPlusPi, rSource: masterSource(E) },
    otLpHz: 9000,
    couplingHz: 1 / (2 * Math.PI * P.piCoupling * P.gridLeak),
    load: { ...JCM800_LOAD, speaker },
    supply: PLEXI_SUPPLY,
    adaa: true,
    blocking: { rLeak: P.gridLeak, rStopper: P.gridStopper },
    tubes: { tube: TUBE_EL34, ...P.power, mismatch: PUSH_PULL_MISMATCH, round: PUSH_PULL_ROUND },
    feedback: {
      ...P.feedback,
      presence: { r: (1 - taper(P.presence.taper, presenceAt)) * P.presence.pot, c: P.presence.cap },
    },
  });
}

export const JCM800_2203 = {
  blocks: ["V1A", "GAIN", "V1B", "V2A", "CF", "STACK", "PI", "POWER"],
  caption: "Cold-clipper cascade ahead of the stack; the master feeds the phase inverter",
  bypassMakeupDb: 22.9,
  bright: { title: () => "1 nF bright cap across the Gain pot: more treble, most at low Gain." },
  // input: the jack. gain: the GAIN knob's position (0–10, audio taper).
  levels: [
    {
      id: "lo", label: "LO", input: "lo", gain: 8, makeupDb: -6.0,
      blocks: ["GAIN", "V1B", "V2A", "CF", "STACK", "PI", "POWER"],
    },
    { id: "hi-low", label: "HI LOW", input: "hi", gain: 4.5, makeupDb: -13.1 },
    { id: "hi-high", label: "HI HIGH", input: "hi", gain: 7.5, default: true, makeupDb: -14.8 },
  ],
  controls: [
    { id: "gain", label: () => "GAIN", hint: "Preamp gain, loudness matched", at: (lv) => lv.gain, set: (v) => ({ gain: v }) },
    { id: "presence", label: () => "PRESENCE", hint: "Power amp treble", at: () => 10 * JCM800_PARTS.presence.at, set: (v) => ({ presence: v }) },
  ],
  build: (lv, speaker, { bright = true } = {}) => {
    const P = JCM800_PARTS, E = JCM800_ESTIMATES;
    const hi = lv.input === "hi";
    const a = offStops(taper(P.gainPot.taper, lv.gain / 10));
    // V1A into the peaker and the gain pot (its wiper drives V1B unloaded).
    const v1a = {
      label: "V1A", tube: TUBE_12AX7, bPlus: P.bPlusV1, rPlate: P.rPlate, rLoad: P.peaker.r + P.gainPot.track,
      ...P.v1a, rSource: P.inputStopper,
    };
    const rsV1a = hi ? plateImpedance(v1a) : 0;   // the LO jack: the DI as an ideal source
    // V1B's grid sits on the wiper: the lower track ∥ the upper track, the peaker and what feeds it.
    const lower = a * P.gainPot.track;
    const rSource = par(lower, P.gainPot.track - lower + P.peaker.r + rsV1a);
    return {
      pre: [
        attenuate(DI_VOLTS_PER_FS),
        ...(hi
          ? [
            ...tubeTriode({ ...v1a, lpHz: 20000 }),
            highPass(P.v1aCoupling, rsV1a + P.peaker.r + P.gainPot.track),
          ]
          : []),
        ...rcDivider([
          { r: rsV1a },
          P.peaker,
          { r: (1 - a) * P.gainPot.track, ...(bright && { c: P.gainPot.bright }) },
          { r: lower, c: E.millerV1b },
        ]),
        ...jcm800FromV1b({ rSource }),
      ],
      post: jcm800Power(speaker, (lv.presence ?? 10 * P.presence.at) / 10),
    };
  },
};
