/*
 * 1959 Super Lead (Marshall, 1968+): jumpered Normal + Lead channels → V2A (820 Ω
 * unbypassed) → CF → STACK → LTP PI (1M load, 50 pF CM) → 4×EL34 (470 V, 35 mA idle).
 *
 * Normal: 820 Ω / 330 µF, no bright caps (shunted by Lead mixer cap). Lead: 2.7k /
 * 0.68 µF (cathode drifts within cycle below ~230 Hz), 500 pF bright & mixer caps.
 * 100k plates, 1M vols, 470k mixers, 22 nF / 220k PI coupling.
 *
 * `PLEXI_SUPPLY`: silicon bridge into 50 µF, choke into 50 µF screens, 1k screen
 * resistors. PI: 12AX7 (82k/100k, 470 Ω, 10k tail via 5k ∥ 100k); feedback ~5.1 dB
 * from 4 Ω tap with presence at 5 (+2.1 dB from ~650–830 Hz).
 * Estimates: `PLEXI_ESTIMATES` (120 pF V2A Miller, 50k stackOut). Pre-stack ends on
 * `decimatorGuard`; power curves use `PUSH_PULL_ROUND`. Not modelled: wiper Z in mixer.
 *
 * Gain Control Lab's modded Plexi plays through the same power section (`plexiPower`).
 */

import { taper, inverseTaper } from "../../../../src/lab/models/tapers.js";
import { TUBE_12AX7, TUBE_EL34 } from "../../../../src/lab/dsp/tubes.js";
import { RECT_SILICON } from "../../../../src/lab/dsp/supply.js";
import { DI_VOLTS_PER_FS, tubeTriode, tubeFollower, plateImpedance, attenuate, par, volumePot, mixingNetwork, powerSection, PUSH_PULL_MISMATCH, PUSH_PULL_ROUND, PENTODE_Z_OPEN, decimatorGuard, potMixerBlock, offStops } from "../../../../src/lab/models/snapshots/stages.js";

export const PLEXI_PARTS = {
  rPlate: 100e3, volTrack: 1e6, volTaper: "A", rMix: 470e3,
  normal: { rk: 820, ck: 330e-6 },
  lead: { rk: 2.7e3, ck: 0.68e-6, bright: 500e-12, mixCap: 500e-12 },
  v2a: { rk: 820 },   // unbypassed (by ear: the 0.68 µF bypass was harsh on high notes, Cranked)
  piCoupling: 22e-9, gridLeak: 220e3,
  // V1's 0.022 µF coupling caps into the volume pots; 5.6k grid stoppers on the EL34s.
  v1Coupling: 22e-9, gridStopper: 5.6e3,
  // Supply nodes: V1 260 V, V2 (V2a's plate resistor and cathode follower) 275 V, PI 320 V.
  bPlusV1: 260, bPlusV2: 275, bPlusPi: 320,
  // PI: 12AX7 long-tail pair, 82k / 100k plates, 470 Ω bias resistor, 10k tail, 1M grid leaks.
  pi: { tube: TUBE_12AX7, rl1: 82e3, rl2: 100e3, rk: 470, rTail: 10e3 },
  inputStopper: 34e3, cfRk: 100e3, stackLoad: 50e3,
  power: { count: 2, bPlus: 470, screenV: 460, raa: 1.7e3, idleMa: 35 },
  // Feedback: 100k from the 4 Ω tap into a 5k linear presence pot (shunt to
  // ground, wiper to ground through 0.1 µF), at 5 unless set.
  feedback: { rSeries: 100e3, rShunt: 5e3, tapOhm: 4 },
  presence: { taper: "B", at: 0.5, cap: 0.1e-6 },
};
// Supply (see dsp/supply.js): silicon bridge into 50 µF; 240 V transformer
// (4.8 Ω primary, 21 Ω HT secondary); ≈ 80 Ω choke into 50 µF screen node;
// 1k screen resistors; ≈ 6 mA preamp/PI draw. HT volts solved for 470 V
// plates at idle (≈ 358 V AC).
export const PLEXI_SUPPLY = {
  rectifier: RECT_SILICON, bridge: true, mainsV: 240, mainsHz: 50, rSec: 21, rPri: 4.8,
  c1: 50e-6, rChoke: 80, c2: 50e-6, rScreen: 1e3, iPre: 6e-3,
};
const PLEXI_ESTIMATES = {
  // What drives the PI's grid (only its grid current sees it): the stack's
  // output impedance at stock knobs (≈ 50k, an estimate).
  stackOut: 50e3,
  millerV2a: 120e-12,   // Cgk + (1 + gain)·Cgp + wiring
};
const PLEXI_GUARD_HZ = 14000;
const SUPER_LEAD_LOAD = { zOpen: PENTODE_Z_OPEN };

function plexiV1({ rk, ck }) {
  const P = PLEXI_PARTS;
  return { tube: TUBE_12AX7, bPlus: P.bPlusV1, rPlate: P.rPlate, rLoad: P.volTrack, rk, ck, rSource: P.inputStopper };
}

/** The levels' mix of a channel: 0.5 as wired. */
const mixOf = (lv, channel) => (channel === "lead" ? lv.lead : 1 - lv.lead);
/** The wiper position that gives a channel, as wired, the level its volume and mix give it. */
const wiredShare = (lv, channel) => 2 * mixOf(lv, channel) * lv.vol;

/**
 * A channel's wiper `a` and mix `share` for its volume knob, a wiper position as wired
 * (`lv.normalVol`, `lv.leadVol`), or the level's own. `2·share·a` is the knob's position,
 * so the balance is what the two knobs say; the split between them starts at the level's,
 * voiced by ear, and reaches the amp's wiring (0.5) at 10. It only moves the bright cap's
 * corner and the wiper's impedance.
 */
function channelVolume(lv, channel) {
  const mix = mixOf(lv, channel), knob = lv[`${channel}Vol`];
  if (knob === undefined) return { a: lv.vol, share: mix };
  const own = wiredShare(lv, channel), t = Math.max(0, Math.log(knob / own) / Math.log(1 / own));
  const share = mix + (0.5 - mix) * t;
  return { a: offStops(knob / (2 * share)), share };
}

function plexiChannel({ a, share }, { label, rk, ck, bright, mix }) {
  const P = PLEXI_PARTS, tri = plexiV1({ rk, ck });
  return [
    ...tubeTriode({ label, led: "V1", ...tri, lpHz: 20000, hpHz: 7 }),
    ...volumePot({ a, track: P.volTrack, rs: plateImpedance(tri), bright }),
    ...mix,
    attenuate(2 * share),
  ];
}

/** The PI and power stage, its presence at `presenceAt` (0–1). */
export function plexiPower(speaker, presenceAt = PLEXI_PARTS.presence.at) {
  const P = PLEXI_PARTS;
  return powerSection({
    pi: { ...P.pi, bPlus: P.bPlusPi, rSource: PLEXI_ESTIMATES.stackOut },
    otLpHz: 9000,
    couplingHz: 1 / (2 * Math.PI * P.piCoupling * P.gridLeak),
    load: { ...SUPER_LEAD_LOAD, speaker },
    supply: PLEXI_SUPPLY,
    adaa: true,
    blocking: { rLeak: P.gridLeak, rStopper: P.gridStopper },
    tubes: { tube: TUBE_EL34, ...P.power, mismatch: PUSH_PULL_MISMATCH, round: PUSH_PULL_ROUND },
    feedback: {
      ...P.feedback,
      // The track the cap bypasses: wiper to ground, more as presence rises. At 0, the pot's end stop.
      presence: { lower: Math.max(1, taper(P.presence.taper, presenceAt) * P.feedback.rShunt), c: P.presence.cap },
    },
  });
}

export const SUPER_LEAD_1959 = {
  blocks: ["V1", "VOL", "V2A", "CF", "STACK", "PI", "POWER"],
  caption: "Normal and Lead channels jumpered into V2A; the stack after the cathode follower loads the phase inverter",
  bypassMakeupDb: 5.4,
  // vol: both volume pots' wiper position (share of the track).
  // lead: the Lead channel's share of the mix (0.5 = as wired).
  levels: [
    { id: "clean", label: "CLEAN", vol: 0.015, lead: 0.2, makeupDb: -9.3 },
    { id: "crunch", label: "CRUNCH", vol: 0.05, lead: 0.35, default: true, makeupDb: -13.4 },
    { id: "cranked", label: "CRANKED", vol: 0.35, lead: 0.5, makeupDb: -15.4 },
  ],
  controls: [
    {
      id: "normal", label: () => "NORMAL VOLUME", hint: "Preamp gain, loudness matched",
      at: (lv) => 10 * inverseTaper(PLEXI_PARTS.volTaper, wiredShare(lv, "normal")), set: (v) => ({ normalVol: offStops(taper(PLEXI_PARTS.volTaper, v / 10)) }),
    },
    {
      id: "lead", label: () => "LEAD VOLUME", hint: "Preamp gain, loudness matched",
      at: (lv) => 10 * inverseTaper(PLEXI_PARTS.volTaper, wiredShare(lv, "lead")), set: (v) => ({ leadVol: offStops(taper(PLEXI_PARTS.volTaper, v / 10)) }),
    },
    { id: "presence", label: () => "PRESENCE", hint: "Power amp treble", at: () => 10 * PLEXI_PARTS.presence.at, set: (v) => ({ presence: v }) },
  ],
  build: (lv, speaker) => {
    const P = PLEXI_PARTS, E = PLEXI_ESTIMATES;
    const [mixNormal, mixLead] = mixingNetwork({ r: P.rMix, caps: [0, P.lead.mixCap], miller: E.millerV2a });
    // V2A's blocking, through one channel's cap, pot and 470k; the other
    // channel's 470k and wiper are the grid's other path to ground. Both
    // channels' caps charge alike (same pot position): twice the cap through
    // half the resistance, the same time constants.
    const rsN = plateImpedance(plexiV1(P.normal)), rsL = plateImpedance(plexiV1(P.lead));
    const normal = { rs: rsN, ...channelVolume(lv, "normal") }, lead = { rs: rsL, ...channelVolume(lv, "lead") };
    const wiper = ({ rs, a }) => { const lower = a * P.volTrack; return par(lower, P.volTrack - lower + rs); };
    // With the volumes apart, through the higher one's.
    const [through, other] = lead.a > normal.a ? [lead, normal] : [normal, lead];
    const v2aBlock = potMixerBlock({
      a: through.a, track: P.volTrack, rs: through.rs, rMix: P.rMix, c: P.v1Coupling,
      rShunt: P.rMix + wiper(other),
    });
    // What drives V2A's grid: both wipers through their 470k. DC-coupled to
    // the cathode follower: no load beyond its plate resistor.
    const v2a = {
      label: "V2A", tube: TUBE_12AX7, bPlus: P.bPlusV2, rPlate: P.rPlate, rLoad: null, rk: P.v2a.rk,
      rSource: par(wiper(normal) + P.rMix, wiper(lead) + P.rMix),
    };
    return {
      pre: [
        attenuate(DI_VOLTS_PER_FS),
        {
          type: "split",
          branches: [
            plexiChannel(normal, { label: "V1 NORMAL", ...P.normal, mix: mixNormal }),
            plexiChannel(lead, { label: "V1 LEAD", ...P.lead, mix: mixLead }),
          ],
        },
        ...tubeTriode({ ...v2a, lpHz: 16000, block: v2aBlock }),
        ...tubeFollower({ tube: TUBE_12AX7, bPlus: P.bPlusV2, rk: P.cfRk, rLoad: P.stackLoad, from: v2a }),
        ...decimatorGuard(PLEXI_GUARD_HZ),
      ],
      post: plexiPower(speaker, (lv.presence ?? 10 * P.presence.at) / 10),
    };
  },
};
