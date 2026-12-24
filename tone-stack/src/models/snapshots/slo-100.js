/*
 * SLO-100 (Soldano, 1987+; V3 FX loop omitted, V4B/V4A CF follows mixer):
 *   Input → 68k → V1B (1.8k/1 µF) → 20 nF → split (both channels load split via `rcLadder`):
 *   Normal (CLEAN/CRUNCH): 470k (Bright 470 pF) [+ 470k / 39k shunt on CLEAN] → VOL (500k A) →
 *       V1A (2.2k unbypassed) → 20 nF → 2.2M∥120pF → mixer (330k).
 *   OD: 470k∥2nF → OD VOL (500k A, 1 nF Bright) → 470k → V2A (1.8k/1 µF) → 20 nF → 470k / 1M →
 *       V2B (39k cold clipper, 100k∥1nF plate) → 20 nF / 2.2M → mixer.
 *   Mixer → 220k → V4B (1.8k/1 µF, coupling-cap grid blocking) → V4A CF → STACK → Masters → PI → 4×5881.
 *
 * `SLO_SUPPLY`: silicon bridge into 110 µF, choke into 50 µF screens; 2×6L6GC/side
 * (497 V, 36 mA idle, 1.9k P-P) with `PUSH_PULL_ROUND`. Feedback: 39k / 4.7k from 4 Ω tap
 * (~8.1 dB) with 25k presence at 5 (+1.4 dB from ~100 Hz).
 * Bright toggle switches active channel's bright cap. Estimates: `SLO_ESTIMATES`.
 *
 * Gain Control Lab's SLO amp is the OD channel from V2A's grid on
 * (`sloFromV2a`, `sloPower`), its stack and masters aside. Its 5150 plays
 * through `sloPower` too.
 */

import { taper } from "../../../../src/lab/models/tapers.js";
import { TUBE_12AX7, TUBE_6L6GC } from "../../../../src/lab/dsp/tubes.js";
import { RECT_SILICON } from "../../../../src/lab/dsp/supply.js";
import { DI_VOLTS_PER_FS, tubeTriode, tubeFollower, plateImpedance, GRID_R_12AX7, masterSource, attenuate, par, powerSection, PUSH_PULL_MISMATCH, PUSH_PULL_ROUND, PENTODE_Z_OPEN, decimatorGuard, wholeTail, withDepth, offStops } from "../../../../src/lab/models/snapshots/stages.js";
import { Z, zAtDc, rcLadder } from "../../../../src/lab/models/snapshots/rc-networks.js";

// Supply (see dsp/supply.js): silicon bridge into 110 µF, choke (≈ 80 Ω)
// into 50 µF screen node, 470 Ω screen resistors, 120 V HT winding (≈ 20 Ω,
// ≈ 1.5 Ω primary), ≈ 8 mA preamp/PI draw. HT volts solved for 497 V plates
// at idle (≈ 378 V AC).
export const SLO_SUPPLY = {
  rectifier: RECT_SILICON, bridge: true, mainsV: 120, mainsHz: 60, rSec: 20, rPri: 1.5,
  c1: 110e-6, rChoke: 80, c2: 50e-6, rScreen: 470, iPre: 8e-3,
};
export const SLO_PARTS = {
  inputStopper: 68e3,
  v1b: { rl: 220e3, rk: 1.8e3, ck: 1e-6 },
  v1bCoupling: 20e-9,
  normal: { r: 470e3, bright: 470e-12, cleanR: 470e3, cleanShunt: 39e3, pot: 500e3 },
  od: { peakR: 470e3, peakC: 2e-9, pot: 500e3, bright: 1000e-12, stopper: 470e3 },
  potTaper: "A",
  v1a: { rl: 100e3, rk: 2.2e3 },
  v1aCoupling: 20e-9, v1aFeed: { r: 2.2e6, c: 120e-12 },
  v2a: { rl: 100e3, rk: 1.8e3, ck: 1e-6 },
  v2aCoupling: 20e-9, v2bFeed: 470e3, v2bLeak: 1e6,
  v2b: { rl: 100e3, rk: 39e3, plateCap: 1e-9 },    // cold clipper, unbypassed
  v2bCoupling: 20e-9, v2bShunt: 2.2e6,
  mixShunt: 330e3, v4bStopper: 220e3,
  v4b: { rl: 220e3, rk: 1.8e3, ck: 1e-6 },
  piCoupling: 47e-9, gridLeak: 220e3,
  gridStopper: 1.5e3,
  // Supply nodes: V1 (V1B, V1A) 359 V, V2 (V2A, V2B) 350 V, V4 (V4B and
  // V4A follower) 378 V, shared with PI; 100k follower cathode, ≈ 65k stack load.
  bPlusV1: 359, bPlusV2: 350, bPlusV4: 378, bPlusPi: 378,
  cfRk: 100e3, stackLoad: 65e3,
  // PI: 12AX7 long-tail pair, 82k / 100k plates, 470 Ω bias resistor, 10k tail, 1M grid leaks.
  pi: { tube: TUBE_12AX7, rl1: 82e3, rl2: 100e3, rk: 470, rTail: 10e3 },
  // Power stage: 2 × 6L6GC per side (5881s as 30 W 6L6GCs), 497 V plates,
  // 495 V screens, 1.9k P-P, 36 mA idle (60 % of 30 W, ≈ −57.7 V).
  power: { count: 2, bPlus: 497, screenV: 495, raa: 1.9e3, idleMa: 36 },
  // Feedback: 39k from the 4 Ω tap into 4.7k to ground; presence (25k
  // linear rheostat in series with 0.1 µF) across the 4.7k, at 5 unless set.
  feedback: { rSeries: 39e3, rShunt: 4.7e3, tapOhm: 4 },
  presence: { pot: 25e3, taper: "B", at: 0.5, cap: 0.1e-6 },
  // The later amps' Depth, not on the original: out of the circuit at 0 (`withDepth`).
  depth: { series: 39e3 + 4.7e3, cap: 4.7e-9 },
};
export const SLO_ESTIMATES = {
  // What drives the PI's grid (only its grid current sees it): the master's
  // wiper at its stock 5 (1M, 15A as the stack's), the stack's output
  // (≈ 50k, an estimate) above it.
  stackOut: 50e3, masterTrack: 1e6, masterTaper: "A15", masterAt: 0.5,
  // Cgk·(1 − Ak) + (1 + A)·Cgp + wiring, A the stage's gain to its plate.
  miller: { v1b: 130e-12, v1a: 50e-12, v2a: 110e-12, v2b: 10e-12, v4b: 130e-12 },
};

/**
 * The Thevenin resistance at the end of an `rcLadder`'s steps at DC
 * (capacitors open): what drives a grid, for its grid current. Taken at DC,
 * so a cap across a series resistor (a peaker, a bright cap) is left out:
 * those sit upstream of a volume wiper's lower track, which dominates.
 */
function ladderSourceAtDc(steps) {
  return steps.reduce((r, st) => {
    if (st.series) return r + zAtDc(st.series);
    const z = zAtDc(st.shunt);
    return Number.isFinite(z) ? par(r, z) : r;
  }, 0);
}
// The idle channel's network still loads the split, set as here, its bright
// cap in whatever the Bright toggle (which switches the playing channel's).
// The Normal Volume stays at 5 on OD although CLEAN / CRUNCH play at 6.5.
const SLO_NORMAL_ON_OD = { mode: "crunch", vol: 5, bright: true };
const SLO_OD_ON_NORMAL = { gain: 5, bright: true };
const SLO_GUARD_HZ = 14000;
const SLO_LOAD = { zOpen: PENTODE_Z_OPEN };

function sloBranches() {
  const P = SLO_PARTS, E = SLO_ESTIMATES;
  return {
    normal: ({ mode, vol, bright }) => {
      const a = offStops(taper(P.potTaper, vol / 10)), N = P.normal;
      const peak = bright ? Z.par(Z.r(N.r), Z.c(N.bright)) : Z.r(N.r);
      const series = mode === "clean" ? [Z.r(N.cleanR), peak] : [peak];
      const topShunt = mode === "clean" ? [Z.r(N.cleanShunt)] : [];
      return { series, topShunt, upper: Z.r((1 - a) * N.pot), lower: Z.r(a * N.pot), gridLoad: Z.c(E.miller.v1a) };
    },
    od: ({ gain, bright }) => {
      const a = offStops(taper(P.potTaper, gain / 10)), O = P.od;
      const upper = Z.r((1 - a) * O.pot);
      return {
        series: [Z.par(Z.r(O.peakR), Z.c(O.peakC))], topShunt: [],
        upper: bright ? Z.par(upper, Z.c(O.bright)) : upper, lower: Z.r(a * O.pot),
        gridLoad: Z.ser(Z.r(O.stopper), Z.c(E.miller.v2a)), stopper: O.stopper,
      };
    },
  };
}

function branchImpedance(b) {
  const wiper = Z.par(b.lower, b.gridLoad);
  const pot = Z.ser(b.upper, wiper);
  const top = b.topShunt.length ? Z.par(...b.topShunt, pot) : pot;
  return Z.ser(...b.series, top);
}

function branchSteps(b) {
  const steps = [...b.series.map((z) => ({ series: z })), ...b.topShunt.map((z) => ({ shunt: z })),
    { series: b.upper }, { shunt: b.lower }];
  if (b.stopper) steps.push({ series: Z.r(b.stopper) }, { shunt: Z.c(SLO_ESTIMATES.miller.v2a) });
  else steps.push({ shunt: b.gridLoad });
  return steps;
}

const highPass = (c, r) => ({ type: "hp", hz: 1 / (2 * Math.PI * c * r) });
const triode = (label, bPlus, { rl, rk, ck }, rSource, rLoad) => ({
  label, tube: TUBE_12AX7, bPlus, rPlate: rl, rLoad, rk, ...(ck && { ck }), rSource,
});
/** From the mixer node (or what feeds it) to V4B's grid. */
const toV4b = () => [{ series: Z.r(SLO_PARTS.v4bStopper) }, { shunt: Z.c(SLO_ESTIMATES.miller.v4b) }];

/**
 * V4B and its follower. V4B's grid: the mixer node, through the 220k stopper;
 * `mixSource` the node's source resistance. Its blocking: the coupling cap `c`
 * ahead of the mixer charges via what feeds it (`ahead`) and the stopper
 * (parallel mixer shunt), and discharges via the shunt (`mixShuntDc`).
 */
function fromV4b({ mixSource, c, ahead, mixShuntDc }) {
  const P = SLO_PARTS;
  const v4b = triode("V4B", P.bPlusV4, P.v4b, mixSource + P.v4bStopper, null);
  const block = {
    c,
    rCharge: ahead + par(mixShuntDc, P.v4bStopper + GRID_R_12AX7),
    rRelease: ahead + mixShuntDc,
  };
  return [
    ...tubeTriode({ ...v4b, lpHz: 16000, adaa: true, block }),
    ...tubeFollower({ tube: TUBE_12AX7, bPlus: P.bPlusV4, rk: P.cfRk, rLoad: P.stackLoad, from: v4b }),
    ...decimatorGuard(SLO_GUARD_HZ),
  ];
}

/**
 * The OD channel from V2A's grid, driven from `rSource` (its stopper
 * included), to the cathode follower's output. `rsV1a`: the idle Normal
 * channel's V1A, which loads the mixer node. `block`: V2A's grid blocking.
 */
export function sloFromV2a({ rSource, rsV1a = plateImpedance(triode("V1A", SLO_PARTS.bPlusV1, SLO_PARTS.v1a, 0, SLO_PARTS.v1aFeed.r + SLO_PARTS.mixShunt)), block }) {
  const P = SLO_PARTS, E = SLO_ESTIMATES;
  // The mixer node's own loads: V2B's 2.2M, 330k, and the Normal
  // channel's 2.2M ∥ 120 pF back to V1A's plate.
  const mixFromOd = Z.par(Z.r(P.v2bShunt), Z.r(P.mixShunt), Z.ser(Z.par(Z.r(P.v1aFeed.r), Z.c(P.v1aFeed.c)), Z.r(rsV1a)));
  const v2a = triode("V2A", P.bPlusV2, P.v2a, rSource, P.v2bFeed + P.v2bLeak);
  const rsV2a = plateImpedance(v2a);
  // V2B, the cold clipper: V2A's plate and the 470k feed against the 1M leak.
  const v2b = triode("V2B", P.bPlusV2, P.v2b, par(rsV2a + P.v2bFeed, P.v2bLeak), zAtDc(mixFromOd));
  const rsV2b = plateImpedance(v2b);   // unbypassed 39k: ≈ the plate resistor
  return [
    ...tubeTriode({ ...v2a, lpHz: 16000, ...(block && { block }) }),
    highPass(P.v2aCoupling, rsV2a + P.v2bFeed + P.v2bLeak),
    ...rcLadder([{ series: Z.r(rsV2a) }, { series: Z.r(P.v2bFeed) },
      { shunt: Z.par(Z.r(P.v2bLeak), Z.c(E.miller.v2b)) }]),
    // The 0.001 µF across V2B's plate resistor: a low-pass on its
    // open-circuit output and an R ∥ C source impedance.
    ...tubeTriode({ ...v2b, lpHz: 1 / (2 * Math.PI * rsV2b * P.v2b.plateCap), adaa: true }),
    highPass(P.v2bCoupling, rsV2b + zAtDc(mixFromOd)),
    ...rcLadder([{ series: Z.par(Z.r(rsV2b), Z.c(P.v2b.plateCap)) }, { shunt: mixFromOd }, ...toV4b()]),
    // ~4 ms charge / 7 ms release at V4B.
    ...fromV4b({ mixSource: par(rsV2b, zAtDc(mixFromOd)), c: P.v2bCoupling, ahead: rsV2b, mixShuntDc: zAtDc(mixFromOd) }),
  ];
}

/**
 * The PI and power stage, its presence at `presenceAt` (0–1). `presence`: another
 * amp's pot and cap. `nfb` false opens the feedback resistor; the PI's tail is kept
 * as with it (0.5k of 14k), so it stays on the same curve.
 */
export function sloPower(speaker, presenceAt = SLO_PARTS.presence.at, { presence = SLO_PARTS.presence, nfb = true } = {}) {
  const P = SLO_PARTS, pi = { ...P.pi, bPlus: P.bPlusPi, rSource: masterSource(SLO_ESTIMATES) };
  return powerSection({
    pi: nfb ? pi : wholeTail(pi, P.feedback),
    otLpHz: 9000,
    load: { ...SLO_LOAD, speaker },
    couplingHz: 1 / (2 * Math.PI * P.piCoupling * P.gridLeak),
    supply: SLO_SUPPLY,
    adaa: true,
    blocking: { rLeak: P.gridLeak, rStopper: P.gridStopper },
    tubes: { tube: TUBE_6L6GC, ...P.power, mismatch: PUSH_PULL_MISMATCH, round: PUSH_PULL_ROUND },
    ...(nfb && {
      feedback: {
        ...P.feedback,
        presence: { r: (1 - taper(presence.taper, presenceAt)) * presence.pot, c: presence.cap },
      },
    }),
  });
}

const SLO_NORMAL_BLOCKS = ["V1B", "VOL", "V1A", "V4B", "CF", "STACK", "PI", "POWER"];
// On the Normal levels the Normal master is the stack's output and the OD
// master is RL2: the same circuit (both 1M audio), the other knob.
const SLO_NORMAL_MASTER = "NORMAL MASTER";

export const SLO_100 = {
  blocks: ["V1B", "GAIN", "V2A", "V2B", "V4B", "CF", "STACK", "PI", "POWER"],
  caption: "Normal or overdrive channel into V4B and its cathode follower; the stack feeds the masters and the phase inverter",
  bypassMakeupDb: 24.9,
  bright: {
    title: (lv) => (lv.channel === "od"
      ? "1 nF bright cap on the OD Gain pot: more treble into the overdrive."
      : "The Normal channel's Bright switch: 470 pF across the 470k ahead of its Gain pot."),
  },
  // channel: the path after V1B. mode: the Normal channel's Crunch switch.
  // vol: the Normal Volume, gain: the OD Volume (knob positions, audio taper).
  levels: [
    { id: "clean", label: "CLEAN", channel: "normal", mode: "clean", vol: 6.5, makeupDb: -5.7, blocks: SLO_NORMAL_BLOCKS, masterLabel: SLO_NORMAL_MASTER },
    { id: "crunch", label: "CRUNCH", channel: "normal", mode: "crunch", vol: 6.5, makeupDb: -13.5, blocks: SLO_NORMAL_BLOCKS, masterLabel: SLO_NORMAL_MASTER },
    { id: "od", label: "OD", channel: "od", gain: 5, default: true, makeupDb: -14.9 },
  ],
  controls: [
    {
      id: "gain", label: (lv) => (lv.channel === "od" ? "OD GAIN" : "NORMAL GAIN"), hint: "Preamp gain, loudness matched",
      at: (lv) => (lv.channel === "od" ? lv.gain : lv.vol), set: (v, lv) => (lv.channel === "od" ? { gain: v } : { vol: v }),
    },
    { id: "presence", label: () => "PRESENCE", hint: "Power amp treble", at: () => 10 * SLO_PARTS.presence.at, set: (v) => ({ presence: v }) },
    { id: "depth", label: () => "DEPTH", hint: "Power amp bass", at: () => 0, set: (v) => ({ depth: v }) },
  ],
  build: (lv, speaker, { bright = true } = {}) => {
    const P = SLO_PARTS, E = SLO_ESTIMATES;
    const od = lv.channel === "od";
    const br = sloBranches();
    const own = od ? br.od({ ...lv, bright }) : br.normal({ ...lv, bright });
    const other = od ? br.normal(SLO_NORMAL_ON_OD) : br.od(SLO_OD_ON_NORMAL);
    const splitLoad = Z.par(branchImpedance(own), branchImpedance(other));
    const v1b = triode("V1B", P.bPlusV1, P.v1b, P.inputStopper, zAtDc(splitLoad));
    const rsV1b = plateImpedance(v1b);
    // V1B's plate to the playing channel's first grid (V1A, or V2A through its stopper).
    const toChannel = [{ series: Z.r(rsV1b) }, { shunt: branchImpedance(other) }, ...branchSteps(own)];
    // V1A's coupling cap feeds 2.2M into the mixer node's 330k (V4B's grid
    // beyond its stopper draws nothing); its plate also loads the mixer node
    // on OD, through the 2.2M ∥ 120 pF.
    const v1a = triode("V1A", P.bPlusV1, P.v1a, ladderSourceAtDc(toChannel), P.v1aFeed.r + P.mixShunt);
    const rsV1a = plateImpedance(v1a);
    return {
      pre: [
        attenuate(DI_VOLTS_PER_FS),
        { type: "lp", hz: 1 / (2 * Math.PI * P.inputStopper * E.miller.v1b) },
        ...tubeTriode({ ...v1b, lpHz: 20000 }),
        highPass(P.v1bCoupling, rsV1b + zAtDc(splitLoad)),
        ...rcLadder(toChannel),
        ...(od
          ? sloFromV2a({ rSource: ladderSourceAtDc(toChannel), rsV1a })
          : [
            ...tubeTriode({ ...v1a, lpHz: 16000 }),
            highPass(P.v1aCoupling, rsV1a + P.v1aFeed.r + P.mixShunt),
            ...rcLadder([{ series: Z.r(rsV1a) }, { series: Z.par(Z.r(P.v1aFeed.r), Z.c(P.v1aFeed.c)) },
              { shunt: Z.r(P.mixShunt) }, ...toV4b()]),
            ...fromV4b({
              mixSource: par(rsV1a + P.v1aFeed.r, P.mixShunt), c: P.v1aCoupling, ahead: rsV1a + P.v1aFeed.r, mixShuntDc: P.mixShunt,
            }),
          ]),
      ],
      post: withDepth(sloPower(speaker, (lv.presence ?? 10 * P.presence.at) / 10), P.depth, lv.depth ?? 0),
    };
  },
};
