/*
 * AB763 Twin Reverb (Fender, 1963–67):
 *   Normal (LO/HI): V1A → STACK (plate-driven) → VOL → V1B → 47 nF / 220k mixer → PI.
 *   Vibrato: V2A → STACK → VOL → V2B → 20 nF → 1M / 3.3M (10 pF bleed) / 470k∥220k → V4B → 100 nF / 220k → PI.
 * Reverb & tremolo off; LO is −6 dB divider.
 *
 * 12AX7 preamps on 410 V (V1A 1.5k/25 µF; V1B/V2B 820 Ω/25 µF; V4B shared 1.64k/12.5 µF),
 * 100k plates, cathode drift via `cathode`. PI: 12AT7 on 450 V (470 Ω, 22k tail, 1M leak
 * bootstrapped via `ltpInputImpedance` ~2M, 1 nF input HP ~75 Hz), ADAA enabled.
 *
 * `TWIN_SUPPLY`: silicon into 35 µF, choke into 20 µF screens, 470 Ω screen resistors;
 * 4×6L6GC (460 V, 39 mA idle, 2k P-P) with `PUSH_PULL_ROUND`. Feedback: 820 Ω / 100 Ω
 * from 4 Ω tap (~6.6 dB, no presence). Estimates: `TWIN_ESTIMATES`.
 */

import { TUBE_12AX7, TUBE_12AT7, TUBE_6L6GC, tubePoint } from "../../dsp/tubes.js";
import { RECT_SILICON } from "../../dsp/supply.js";
import { DI_VOLTS_PER_FS, tubeTriode, plateImpedance, ltpCurve, wholeTail, attenuate, par, powerSection, PENTODE_Z_OPEN, PUSH_PULL_MISMATCH, PUSH_PULL_ROUND } from "./stages.js";

// The supply (see dsp/supply.js): silicon into 35 µF, a choke (≈ 100 Ω)
// into the 20 µF screen node, 470 Ω screen resistors, 120 V centre-tapped
// HT winding (≈ 25 Ω a side, ≈ 1 Ω primary), ≈ 10 mA preamp/reverb/PI draw.
// HT volts solved for 460 V plates at idle (≈ 353 V AC).
const TWIN_SUPPLY = {
  rectifier: RECT_SILICON, bridge: false, mainsV: 120, mainsHz: 60, rSec: 25, rPri: 1,
  c1: 35e-6, rChoke: 100, c2: 20e-6, rScreen: 470, iPre: 10e-3,
};
const TWIN_PARTS = {
  rPlate: 100e3,
  v1a: { rk: 1.5e3, ck: 25e-6 },
  v1b: { rk: 820, ck: 25e-6 },            // V1B, V2B and V4B alike
  mixer: { rMix: 220e3, cPi: 1e-9 },
  normalCoupling: 47e-9,
  vibrato: { coupling: 20e-9, rShunt: 1e6, rSeries: 3.3e6, bleed: 10e-12, rLeg: par(470e3, 220e3), v4bCoupling: 0.1e-6 },
  pi: { tube: TUBE_12AT7, rk: 470, rTail: 22e3, rg: 1e6, rl1: 82e3, rl2: 100e3 },
  powerCoupling: 0.1e-6, biasFeed: 220e3, gridStopper: 1.5e3,
  loInput: 0.5,
  // Preamp (V1, V2, V4) on 410 V, PI on 450 V; V4A (reverb recovery, idling)
  // and V4B share one 820 Ω / 25 µF cathode (1.64k / 12.5 µF each); inputs
  // 68k ∥ 68k (Lo jack divider has the same 34k).
  bPlusPre: 410, bPlusPi: 450, inputStopper: 34e3,
  v4b: { rk: 2 * 820, ck: 25e-6 / 2 },
  // Power stage: 2 × 6L6GC per side, 460 V plates, 458 V screens, 2k P-P,
  // 39 mA idle (60 % of 30 W, ≈ −50.9 V).
  power: { count: 2, bPlus: 460, screenV: 458, raa: 2e3, idleMa: 39 },
  // Feedback: 820 Ω from the 4 Ω tap into 100 Ω to ground (no presence).
  feedback: { rSeries: 820, rShunt: 100, tapOhm: 4 },
};
const TWIN_LOAD = { zOpen: PENTODE_Z_OPEN };
const TWIN_ESTIMATES = {
  millerV4b: 100e-12,             // Cgk + (1 + gain)·Cgp, as V1B's CM
  // The stack's load on V1A / V2A at mid frequencies (its 100k slope
  // resistor), and the volume wiper driving V1B / V2B (1M audio: ≈ 130k at
  // the stock 5, ≈ 90k at 10, with the stack behind it).
  stackLoad: 100e3, wiperSource: 100e3,
};

/**
 * Input impedance of a long-tail-pair PI whose grid leak `rg` returns to the
 * top of the tail (below the shared cathode resistor `rk`), the other grid
 * at AC ground. The cathode follows the grid at about a half, the tail's
 * top a little less, and the grid leak sees only the difference:
 * Z = rg / (1 − v_tail / v_grid).
 */
function ltpInputImpedance({ mu, rp, rl1, rl2, rk, rTail, rg }) {
  const a1 = 1 / (rp + rl1), a2 = 1 / (rp + rl2);
  const vK = (mu * a1) / ((mu + 1) * (a1 + a2) + 1 / (rk + rTail));
  return rg / (1 - (vK * rTail) / (rk + rTail));
}

/**
 * A Fender channel mixer at the PI input: the stage's plate (Thevenin
 * source `rs`) → coupling cap → `rMix` → mixer node, where the other
 * channel's `rMix` returns through its plate (`rsOther`) and `cPi` feeds the
 * PI's input impedance `zin`. Returns the mid-band divider and the two
 * high-passes.
 */
function fenderMixer({ rs, coupling, rMix, rsOther, cPi, zin }) {
  const shunt = par(rMix + rsOther, zin);
  return [
    attenuate(shunt / (rs + rMix + shunt)),
    { type: "hp", hz: 1 / (2 * Math.PI * coupling * (rs + rMix + shunt)) },
    { type: "hp", hz: 1 / (2 * Math.PI * cPi * (par(rs + rMix, rMix + rsOther) + zin)) },
  ];
}

/**
 * The Vibrato channel's dry path after V2B: coupling cap and 1M shunt
 * (node A), then `rSeries` with its `bleed` cap across it into V4B's grid,
 * where `rLeg` and V4B's Miller capacitance go to ground. The two caps make
 * a capacitive divider: `bleed` / (`bleed` + `miller`) at high frequencies
 * against `rLeg` / (`rSeries` + `rLeg`) below. A bleed of `rLeg`·`miller` /
 * `rSeries` would make it flat; a larger one lifts the treble (a shelf from
 * 1/(2π·rSeries·bleed) up). First order, exact with node A as the source.
 */
function vibratoDivider({ rs, coupling, rShunt, rSeries, rLeg, bleed, miller }) {
  const zA = par(rShunt, rSeries + rLeg);
  const low = rLeg / (rSeries + rLeg), high = bleed / (bleed + miller);
  return [
    attenuate(zA / (rs + zA)),
    { type: "hp", hz: 1 / (2 * Math.PI * coupling * (rs + zA)) },
    { type: "shelf", hz: 1 / (2 * Math.PI * par(rSeries, rLeg) * (bleed + miller)), dcDb: 20 * Math.log10(low / high) },
    attenuate(high),
  ];
}

export const TWIN_AB763 = {
  blocks: ["V1A", "STACK", "V1B", "PI", "POWER"],
  caption: "Stack early, driven from V1A's plate; the volume drives V1B, then the 220k mixer feeds the phase inverter",
  bypassMakeupDb: 38.3,
  // input: the guitar's level at V1A's grid. channel: the path after the volume.
  levels: [
    { id: "lo", label: "LO INPUT", input: TWIN_PARTS.loInput, channel: "normal", makeupDb: -4.8 },
    { id: "hi", label: "HI INPUT", input: 1, channel: "normal", default: true, makeupDb: -7.8 },
    {
      id: "vibrato", label: "VIBRATO", input: 1, channel: "vibrato", makeupDb: -10.8,
      blocks: ["V2A", "STACK", "V2B", "V4B", "PI", "POWER"],
    },
  ],
  build: (lv, speaker) => {
    const P = TWIN_PARTS, E = TWIN_ESTIMATES;
    const vib = lv.channel === "vibrato";
    const V = P.vibrato;
    const tri = (label, cathode, rSource, rLoad) => ({
      label, tube: TUBE_12AX7, bPlus: P.bPlusPre, rPlate: P.rPlate, rLoad, ...cathode, rSource,
    });
    // The plates at the mixer: V1B (Normal) and V4B (Vibrato) each return the
    // other channel's 220k to ground. V2B has V1B's parts.
    const rsV1b = plateImpedance(tri("V1B", P.v1b, 0, null)), rsV4b = plateImpedance(tri("V4B", P.v4b, 0, null));
    // The PI: its grid sits on the mixer node, the two channels' 220k each
    // back to their plates (only its grid current sees it).
    const [rsOn, rsOff] = vib ? [rsV4b, rsV1b] : [rsV1b, rsV4b];
    const pi = { ...P.pi, bPlus: P.bPlusPi, rSource: par(rsOn + P.mixer.rMix, P.mixer.rMix + rsOff) };
    const tail = wholeTail(pi, P.feedback);
    const { mu, rp } = tubePoint(ltpCurve(tail, P.biasFeed));
    const zin = ltpInputImpedance({ mu, rp, ...P.pi, rTail: tail.rTail });
    const mixLoad = (rsOther) => P.mixer.rMix + par(P.mixer.rMix + rsOther, zin);
    const mixer = (rs, coupling, rsOther) => fenderMixer({ rs, coupling, rsOther, zin, ...P.mixer });
    const first = tri(vib ? "V2A" : "V1A", P.v1a, P.inputStopper, E.stackLoad);
    // V2B feeds the vibrato divider's node A: the 1M shunt ∥ (3.3M + the leg).
    const second = tri(vib ? "V2B" : "V1B", P.v1b, E.wiperSource, vib ? par(V.rShunt, V.rSeries + V.rLeg) : mixLoad(rsV4b));
    // V4B's grid: the leg against 3.3M from node A (V2B's plate ∥ the 1M shunt).
    const v4b = tri("V4B", P.v4b, par(V.rLeg, V.rSeries + par(V.rShunt, rsV1b)), mixLoad(rsV1b));
    return {
      pre: [
        attenuate(DI_VOLTS_PER_FS * lv.input),
        ...tubeTriode({ ...first, lpHz: 20000 }),
      ],
      post: [
        ...tubeTriode({ ...second, lpHz: 16000 }),
        ...(vib
          ? [
            ...vibratoDivider({ rs: rsV1b, miller: E.millerV4b, ...V }),
            ...tubeTriode({ ...v4b, lpHz: 16000 }),
            ...mixer(rsV4b, V.v4bCoupling, rsV1b),
          ]
          : mixer(rsV1b, P.normalCoupling, rsV4b)),
        ...powerSection({
          pi, piLpHz: 10000, otLpHz: 9000,
          load: { ...TWIN_LOAD, speaker },
          couplingHz: 1 / (2 * Math.PI * P.powerCoupling * P.biasFeed),
          supply: TWIN_SUPPLY,
          adaa: true,
          blocking: { rLeak: P.biasFeed, rStopper: P.gridStopper },
          tubes: { tube: TUBE_6L6GC, ...P.power, mismatch: PUSH_PULL_MISMATCH, round: PUSH_PULL_ROUND },
          feedback: P.feedback,
        }),
      ],
    };
  },
};
