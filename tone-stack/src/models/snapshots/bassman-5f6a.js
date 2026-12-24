/*
 * 5F6-A Bassman (Fender, 1958–60): V1 (12AY7) → VOL → V2A (unbypassed 820 Ω) → CF →
 * STACK → LTP PI (1M load, 50 pF CM) → 2×5881 (`6L6GC`, 432 V, 34.6 mA idle, 2k P-P).
 *
 * One channel plays, Normal or Bright (`bright`: 100 pF across its volume); the other's volume
 * at 0 shunts V2A's 270k mixer. V1's shared cathode
 * (1.64k / 125 µF per triode) drifts via `cathode` (~130 ms). `BASSMAN_SUPPLY`: GZ34
 * into 40 µF, choke into 20 µF screens, 470 Ω screen resistors.
 *
 * PI: 12AX7 (82k/100k, 470 Ω, 10k tail returning via 5k ∥ 27k); feedback ~4.7 dB
 * from 2 Ω tap with presence at 5 (+1.8 dB from ~690–850 Hz).
 * Estimates: `BASSMAN_ESTIMATES` (80 pF V2A Miller, 80k CF load, 50k stackOut).
 * Pre-stack ends on `decimatorGuard`; power curves use `PUSH_PULL_ROUND`.
 */

import { taper, inverseTaper } from "../../../../src/lab/models/tapers.js";
import { TUBE_12AX7, TUBE_12AY7, TUBE_6L6GC } from "../../../../src/lab/dsp/tubes.js";
import { RECT_GZ34 } from "../../../../src/lab/dsp/supply.js";
import { DI_VOLTS_PER_FS, tubeTriode, tubeFollower, plateImpedance, attenuate, par, powerSection, PUSH_PULL_MISMATCH, PUSH_PULL_ROUND, PENTODE_Z_OPEN, decimatorGuard, potMixerBlock, offStops } from "../../../../src/lab/models/snapshots/stages.js";
import { rcLadder, Z } from "../../../../src/lab/models/snapshots/rc-networks.js";

// The supply (see dsp/supply.js): a GZ34 into 40 µF; the transformer's HT
// winding 70 Ω end to end (35 Ω a side), primary 1.25 Ω (120 V); a choke
// (≈ 100 Ω) into the 20 µF screen node; 470 Ω screen resistors; ≈ 5 mA
// preamp/PI draw. The winding's AC is solved so that the plates sit at
// 432 V at idle (no `hvAc`), folding leakage inductance into the solve.
export const BASSMAN_SUPPLY = {
  rectifier: RECT_GZ34, bridge: false, mainsV: 120, mainsHz: 60, rSec: 35, rPri: 1.25,
  c1: 40e-6, rChoke: 100, c2: 20e-6, rScreen: 470, iPre: 5e-3,
};
// The power stage's open-loop output impedance (`speakerLoad`); the feedback
// that lowers it is solved from BASSMAN_PARTS.feedback.
const BASSMAN_LOAD = { zOpen: PENTODE_Z_OPEN };
const BASSMAN_GUARD_HZ = 14000;
export const BASSMAN_PARTS = {
  rPlate: 100e3, volTrack: 1e6, volTaper: "A", rMix: 270e3, brightCap: 100e-12,
  v1Coupling: 20e-9, biasFeed: 220e3, gridStopper: 1.5e3,
  // V1: 12AY7, two triodes sharing one 820 Ω / 250 µF cathode (each share at
  // equal currents: 1.64k / 125 µF); inputs 68k ∥ 68k; V2a 820 Ω unbypassed;
  // follower 100k cathode resistor (≈ 80k mid-band load into the 56k slope).
  v1: { rk: 2 * 820, ck: 250e-6 / 2 }, inputStopper: 34e3,
  v2a: { rk: 820 },
  cfRk: 100e3, stackLoad: 80e3,
  bPlusV1V2: 325, bPlusPi: 385,
  pi: { tube: TUBE_12AX7, rl1: 82e3, rl2: 100e3, rk: 470, rTail: 10e3 },
  // Power stage: one 5881 per side, 432 V plates, 430 V screens, 2k P-P,
  // biased at 65 % of 23 W (34.6 mA idle, 14.95 W).
  power: { count: 1, bPlus: 432, screenV: 430, raa: 2e3, idleMa: 34.6 },
  // Feedback: 27k from the 2 Ω tap into a 5k linear presence pot (shunt to
  // ground, wiper to ground through 0.1 µF), at 5 unless set.
  feedback: { rSeries: 27e3, rShunt: 5e3, tapOhm: 2 },
  presence: { taper: "B", at: 0.5, cap: 0.1e-6 },
};
const BASSMAN_ESTIMATES = {
  // What drives the PI's grid (only its grid current sees it): the stack's
  // output impedance at stock knobs (≈ 50k, an estimate).
  stackOut: 50e3,
  // Cgk·(1 − Ak) + (1 + A)·Cgp + wiring with A ≈ 40, Ak ≈ 0.34 (unbypassed 820 Ω):
  // 1.1 + 70 + 10 pF, as the JCM800's V2A.
  millerV2a: 80e-12,
};

/**
 * Tweed channel mixer: volume wiper (`a` of `track`, source `rs`) into `rMix`
 * against the other channel's `rMix` to ground and `miller` cap. `bright`: a cap
 * from the volume's top lug to its wiper.
 */
function tweedMixer({ a, track, rs, rMix, miller, bright }) {
  const lower = a * track, upper = (1 - a) * track;
  if (bright) {
    return rcLadder([
      { series: Z.r(rs) }, { series: Z.par(Z.r(upper), Z.c(bright)) }, { shunt: Z.r(lower) },
      { series: Z.r(rMix) }, { shunt: Z.par(Z.r(rMix), Z.c(miller)) },
    ]);
  }
  const rw = par(lower, upper + rs);
  return [
    { type: "lp", hz: 1 / (2 * Math.PI * miller * par(rw + rMix, rMix)) },
    attenuate((lower / (rs + track)) * (rMix / (rw + 2 * rMix))),
  ];
}

/** The PI and power stage, its presence at `presenceAt` (0–1). */
export function bassmanPower(speaker, presenceAt = BASSMAN_PARTS.presence.at) {
  const P = BASSMAN_PARTS;
  return powerSection({
    pi: { ...P.pi, bPlus: P.bPlusPi, rSource: BASSMAN_ESTIMATES.stackOut },
    couplingHz: 20, otLpHz: 9000,
    load: { ...BASSMAN_LOAD, speaker },
    supply: BASSMAN_SUPPLY,
    adaa: true,
    blocking: { rLeak: P.biasFeed, rStopper: P.gridStopper },
    tubes: { tube: TUBE_6L6GC, ...P.power, mismatch: PUSH_PULL_MISMATCH, round: PUSH_PULL_ROUND },
    feedback: {
      ...P.feedback,
      // The track the cap bypasses: wiper to ground, more as presence rises.
      presence: { lower: Math.max(1, taper(P.presence.taper, presenceAt) * P.feedback.rShunt), c: P.presence.cap },
    },
  });
}

export const BASSMAN_5F6A = {
  blocks: ["V1", "VOL", "V2A", "CF", "STACK", "PI", "POWER"],
  caption: "Stack after two gain stages and a cathode follower; it loads the phase inverter",
  bypassMakeupDb: 8.6,
  bright: { stock: false, title: (lv, on) => (on ? "Plugged into the Bright channel: 100 pF across its Volume pot." : "Plugged into the Normal channel.") },
  // vol: the playing channel's volume, its wiper position (share of the track).
  levels: [
    { id: "clean", label: "CLEAN", vol: 0.033, makeupDb: -6.3 },
    { id: "crunch", label: "CRUNCH", vol: 0.29, default: true, makeupDb: -12.4 },
    { id: "cranked", label: "CRANKED", vol: 0.82, makeupDb: -14.5 },
  ],
  controls: [
    {
      id: "gain", label: () => "VOLUME", hint: "Preamp gain, loudness matched",
      at: (lv) => 10 * inverseTaper(BASSMAN_PARTS.volTaper, lv.vol), set: (v) => ({ vol: offStops(taper(BASSMAN_PARTS.volTaper, v / 10)) }),
    },
    { id: "presence", label: () => "PRESENCE", hint: "Power amp treble", at: () => 10 * BASSMAN_PARTS.presence.at, set: (v) => ({ presence: v }) },
  ],
  build: (lv, speaker, { bright = false } = {}) => {
    const P = BASSMAN_PARTS, E = BASSMAN_ESTIMATES;
    const v1 = {
      label: "V1", tube: TUBE_12AY7, bPlus: P.bPlusV1V2, rPlate: P.rPlate, rLoad: P.volTrack,
      ...P.v1, rSource: P.inputStopper,
    };
    const rs = plateImpedance(v1);
    const pot = { a: lv.vol, track: P.volTrack, rs, rMix: P.rMix };
    // V2a's grid: the wiper through its 270k, against the Bright channel's
    // 270k to ground. DC-coupled to the follower.
    const lower = lv.vol * P.volTrack, rw = par(lower, P.volTrack - lower + rs);
    const v2a = {
      label: "V2A", tube: TUBE_12AX7, bPlus: P.bPlusV1V2, rPlate: P.rPlate, rLoad: null,
      ...P.v2a, rSource: par(rw + P.rMix, P.rMix),
    };
    return {
      pre: [
        attenuate(DI_VOLTS_PER_FS),
        ...tubeTriode({ ...v1, lpHz: 20000, hpHz: 7 }),
        ...tweedMixer({ ...pot, miller: E.millerV2a, bright: bright && P.brightCap }),
        ...tubeTriode({ ...v2a, lpHz: 16000, block: potMixerBlock({ ...pot, rShunt: P.rMix, c: P.v1Coupling }) }),
        ...tubeFollower({ tube: TUBE_12AX7, bPlus: P.bPlusV1V2, rk: P.cfRk, rLoad: P.stackLoad, from: v2a }),
        ...decimatorGuard(BASSMAN_GUARD_HZ),
      ],
      post: bassmanPower(speaker, (lv.presence ?? 10 * P.presence.at) / 10),
    };
  },
};
