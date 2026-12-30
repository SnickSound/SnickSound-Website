/**
 * The Mark IIC+ in Lead mode as a listening amp, from V1B's grid to the speaker. Lighter than
 * the circuit it comes from: the networks between its tubes are solved exactly, each tube on its own.
 *
 *   V1B → Lead Drive → V3B → V4A → V2B → Lead Master → V2A → Master → graphic EQ → PI → 4 × 6L6
 *
 * Parts are the drawing's, the later board's where it gives two, with none of the "++" mods. Left out:
 *   the reverb, but for its load on V2B; the rhythm path from V1B to V2B (3.3M ∥ 10 pF), 34 dB down on
 *   the lead's; the effects loop, its send taken as plugged into its return; the Simul-Class sockets.
 *
 * Its transformers are the SLO-100's, as Power Amp Lab has them, the Mark's own being unknown: the supply behind 497 V
 * plates, and an output transformer of 2.2k. The idle current is that amp's too.
 * The preamp's supplies, 483 V at the inverter and 473 V and 467 V after it, are calculated: those plates
 * through the later board's three 1k dropping resistors, with every tube's draw, the reverb's two included.
 * The same sum at 525 V plates comes within 3 V of those measured on a 1984 amp (507, 497 and 491 V:
 * boogieforum.com/threads/mkiic-voltages.85224). The EQ's ±27 V, half of its supply, and every pot's taper are estimates.
 */

import { TUBE_12AX7, TUBE_6L6GC, tubePoint, triodeSmallSignal } from "../../../src/lab/dsp/tubes.js";
import { taper } from "../../../src/lab/models/tapers.js";
import {
  CAPS_12AX7, GRID_R_12AX7, PENTODE_Z_OPEN, PUSH_PULL_MISMATCH, PUSH_PULL_ROUND, attenuate, decimatorGuard, ltpInputImpedance, par, plateImpedance, powerSection, tubeTriode,
} from "../../../src/lab/models/snapshots/stages.js";
import { networkStage } from "../../../src/lab/models/snapshots/rc-networks.js";
import { SLO_PARTS, SLO_SUPPLY } from "../../../tone-stack/src/models/snapshots/slo-100.js";
import { EQ_BANDS, eqStages } from "./graphic-eq.js";
import { rcCircuit } from "./rc-circuit.js";

const P = Object.freeze({
  bPlus: Object.freeze({ dPlus: 467, d: 473, c: 483 }),
  wiring: 5e-12,                                             // at each grid, an estimate
  v1b: { rl: 100e3, rk: 1.5e3, ck: 22e-6 }, v1bCoupling: 0.1e-6, v1bLeak: 100e3,
  leadFeedCap: 20e-9, leadFeed: 680e3, leadDrive: { value: 1e6, taper: "A" }, v3bLeak: 475e3, v3bGridCap: 120e-12,
  v3b: { rl: 82e3, rk: 1.5e3, ck: 2.2e-6 }, v3bCoupling: 22e-9, v4aFeed: 270e3, v4aLeak: 68e3, v4aGridCap: 1e-9,
  v4a: { rl: 274e3, rk: 3.3e3 }, v4aPlateCap: 1e-9, v4aCathode: { c: 0.22e-6, r: 6.8e3 },
  v4aCoupling: 47e-9, v2bFeed: { r: 220e3, c: 250e-12 }, v2bLeak: { r: 100e3, c: 500e-12 }, v2bGrid: { r: 680e3, c: 47e-12 }, v2bRhythm: 3.3e6,
  v2b: { rl: 100e3, rk: 1.5e3 }, v2bCoupling: 47e-9, v2bSeries: 47e3, leadMaster: { value: 250e3, taper: "A" },
  sendTop: 150e3, sendFoot: 4.7e3, reverbLoad: 1.22e6, loop: 2.2e3, v2aLeak: 47e3,
  v2a: { rl: 120e3, rk: 1e3 }, v2aCathodeCap: 0.47e-6, deepCap: 22e-6,   // the deep cap's own 68k, open, leaves it out
  v2aCoupling: 47e-9, v2aSeries: 15e3, master: { value: 1e6, taper: "A" },
  eqLeak: 1e6, eqCoupling: 0.1e-6, eqBias: 235e3, eqSwing: 27,
  piSource: 100, piCoupling: 0.1e-6, piLeak: 100e3,
  pi: { tube: TUBE_12AX7, rl1: 82.5e3, rl2: 90.9e3, rk: 470 }, tail: 26400,   // the tail: 22k and what is under it
  coupling: 0.1e-6, gridLeak: 220e3, gridStopper: 2.2e3, raa: 2.2e3,
});

/** `iPre`: the inverter's, preamp's and reverb's draw, from the same sum as the supplies. `c2` the screens' cap. */
const SUPPLY = Object.freeze({ ...SLO_SUPPLY, c2: 30e-6, iPre: 14.3e-3 });

const GUARD_HZ = 14000;
const END = 1;   // a pot's end stop (Ω)
const at = ({ value, taper: t }, dial) => taper(t, dial / 10) * value;
const parallel = (...rs) => 1 / rs.reduce((sum, r) => sum + 1 / r, 0);

const triode = (label, bPlus, { rl, rk, ck }, rLoad, rSource) => ({ label, tube: TUBE_12AX7, bPlus, rPlate: rl, rLoad, rk, ...(ck && { ck }), rSource, adaa: true });
/** What a triode's grid adds to its network: its input capacitance, with its gain to its own plate. */
function gridCap(t) {
  const { mu, rp } = triodeSmallSignal(t), rl = par(t.rPlate, t.rLoad), rk = t.ck ? 0 : t.rk;
  return CAPS_12AX7.cgk + (1 + (mu * rl) / (rl + rp + (mu + 1) * rk)) * CAPS_12AX7.cgp + P.wiring;
}
const network = (o) => networkStage(rcCircuit(o));

/** V4A's cathode with Pull Bright off: its cap in series with the 6.8k, against the 3.3k alone at DC. */
function partialBypass(t, { c, r }) {
  const { mu, rp } = triodeSmallSignal(t), plate = par(t.rPlate, t.rLoad) + rp, rk = (mu + 1) * t.rk, whole = c * (t.rk + r);
  const hz = (tau) => 1 / (2 * Math.PI * tau);
  return { type: "tilt", zeroHz: hz(whole), poleHz: hz((plate * whole + rk * c * r) / (plate + rk)) };
}

/** V1B's grid to the graphic EQ's input. V1B's own source is the gain control's network, which has its grid current. */
function leadPreamp({ leadDrive, leadMaster, pullBright, pullDeep, mainMaster }) {
  const V = P.bPlus, drive = at(P.leadDrive, leadDrive), upper = P.leadDrive.value - drive + END, lower = drive + END;
  const lm = at(P.leadMaster, leadMaster) + END, mv = at(P.master, mainMaster) + END;
  // Each tube, and what drives its grid at mid-band.
  const v1b = triode("V1B", V.dPlus, P.v1b, par(P.v1bLeak, P.leadFeed + upper + par(lower, P.v3bLeak)), 0), z1 = plateImpedance(v1b);
  const ahead3 = z1 + P.leadFeed + upper, foot3 = par(lower, P.v3bLeak);
  const v3b = triode("V3B", V.dPlus, P.v3b, P.v4aFeed + P.v4aLeak, par(ahead3, foot3)), z3 = plateImpedance(v3b);
  const foot2 = parallel(P.v2bLeak.r, P.v2bGrid.r, P.v2bRhythm);
  const v4a = triode("V4A", V.dPlus, { ...P.v4a, ...(pullBright && { ck: P.v4aCathode.c }) }, P.v2bFeed.r + foot2, par(z3 + P.v4aFeed, P.v4aLeak));
  const z4 = plateImpedance(v4a);
  const master2 = parallel(lm, P.sendTop + P.sendFoot, P.reverbLoad);
  const v2b = triode("V2B", V.d, P.v2b, P.v2bSeries + master2, par(z4 + P.v2bFeed.r, foot2)), z2 = plateImpedance(v2b);
  const v2a = triode("V2A", V.d, { ...P.v2a, ck: P.v2aCathodeCap + (pullDeep ? P.deepCap : 0) }, P.v2aSeries + parallel(mv, P.eqLeak, P.eqBias), par(P.sendFoot, P.sendTop) + P.loop);
  const za = plateImpedance(v2a);
  const blocking = (c, ahead, foot, stop = 0) => ({ c, rCharge: ahead + par(foot, stop + GRID_R_12AX7), rRelease: ahead + foot });
  return [
    ...tubeTriode(v1b),
    network({
      nodes: ["p", "a", "b", "t", "g"], input: "p", output: "g", source: z1,
      r: [["R9", "a", "0", P.v1bLeak], ["R21", "b", "t", P.leadFeed], ["LDu", "t", "g", upper], ["LDl", "g", "0", lower], ["R22", "g", "0", P.v3bLeak]],
      c: [["C7", "p", "a", P.v1bCoupling], ["C21", "a", "b", P.leadFeedCap], ["C22", "g", "0", P.v3bGridCap + gridCap(v3b)]],
    }),
    ...tubeTriode({ ...v3b, block: blocking(P.leadFeedCap, ahead3, foot3) }),
    network({
      nodes: ["p", "a", "g"], input: "p", output: "g", source: z3,
      r: [["R25", "a", "g", P.v4aFeed], ["R24", "g", "0", P.v4aLeak]],
      c: [["C25", "p", "a", P.v3bCoupling], ["C24", "g", "0", P.v4aGridCap + gridCap(v4a)]],
    }),
    ...(pullBright ? [] : [partialBypass(v4a, P.v4aCathode)]),
    ...tubeTriode({ ...v4a, block: blocking(P.v3bCoupling, z3 + P.v4aFeed, P.v4aLeak) }),
    network({
      nodes: ["p", "a", "g"], input: "p", output: "g", source: z4,
      r: [["R31", "a", "g", P.v2bFeed.r], ["R32", "g", "0", foot2]],
      c: [["C27", "p", "0", P.v4aPlateCap], ["C30", "p", "a", P.v4aCoupling], ["C31", "a", "g", P.v2bFeed.c], ["C32", "g", "0", P.v2bLeak.c + P.v2bGrid.c + gridCap(v2b)]],
    }),
    ...tubeTriode({ ...v2b, block: blocking(P.v4aCoupling, z4 + P.v2bFeed.r, foot2) }),
    network({
      nodes: ["p", "a", "m", "s", "g"], input: "p", output: "g", source: z2,
      r: [["R105", "p", "a", P.v2bSeries], ["LM", "m", "0", lm], ["RV", "m", "0", P.reverbLoad], ["R102", "m", "s", P.sendTop], ["R101", "s", "0", P.sendFoot], ["R12", "s", "g", P.loop], ["R103", "g", "0", P.v2aLeak]],
      c: [["C9", "a", "m", P.v2bCoupling], ["CG", "g", "0", gridCap(v2a)]],
    }),
    ...decimatorGuard(GUARD_HZ),
    ...tubeTriode(v2a),
    network({
      nodes: ["p", "a", "m", "e"], input: "p", output: "e", source: za,
      r: [["R106", "a", "m", P.v2aSeries], ["MV", "m", "0", mv], ["R41", "m", "0", P.eqLeak], ["R42", "e", "0", P.eqBias]],
      c: [["C12", "p", "a", P.v2aCoupling], ["C41", "m", "e", P.eqCoupling]],
    }),
  ];
}

/** Its transistors run from one supply, resting at half of it: the follower ahead of the sliders and the op-amp's output each stop there. */
const eqClip = Object.freeze({ type: "shape", label: "EQ", pos: P.eqSwing, neg: P.eqSwing, kPos: 8, kNeg: 8, adaa: true });
/** The EQ switched out leaves its amplifier in the signal, flat. */
const graphicEq = (s) => (s.eq ? [eqClip, ...eqStages(s), eqClip] : [eqClip]);

/**
 * The feedback, from the 8 Ω tap: Presence, 1.5k, 56k ∥ 4.7 nF, 1.5k, into 3.3k ∥ 47 nF at the
 * inverter's other grid. Presence is resistance in series, so it lowers the feedback at every
 * frequency, and the treble rises most: the 47 nF takes that out of the feedback anyway.
 */
const FEEDBACK = Object.freeze({ fixed: 3e3, r: 56e3, c: 4.7e-9, shunt: 3.3e3, shuntCap: 47e-9, tapOhm: 8, presence: { value: 250e3, taper: "A" } });

/** What the two caps in the feedback do around `factor`, the feedback at DC (1 + βA): 1 at DC, up to all of it back. */
function feedbackLift({ series, factor }) {
  const F = FEEDBACK, t1 = F.r * F.c, t2 = F.shunt * F.shuntCap, d0 = F.shunt + series + F.r;
  const d1 = (F.shunt * t1 + series * (t1 + t2) + F.r * t2) / d0, d2 = (series * t1 * t2) / d0;
  // 1 + b·s + c·s² = (1 + s·τa)(1 + s·τb): both real, as an R / C network's.
  const taus = (b, c) => { const root = Math.sqrt(Math.max(0, b * b - 4 * c)); return [(b + root) / 2, (b - root) / 2]; };
  const zeros = taus(d1, d2), poles = taus((d1 + (factor - 1) * t1) / factor, d2 / factor), hz = (tau) => 1 / (2 * Math.PI * tau);
  return zeros.map((z, i) => ({ type: "tilt", zeroHz: hz(z), poleHz: hz(poles[i]) }));
}

/** The EQ's output to the speaker. */
export function markPower(speaker, presence) {
  const series = FEEDBACK.fixed + at(FEEDBACK.presence, presence), feedback = { rSeries: series + FEEDBACK.r, rShunt: FEEDBACK.shunt, tapOhm: FEEDBACK.tapOhm };
  // `powerSection` adds the feedback's resistors to the tail: taken off here, so Presence leaves the inverter's curve alone.
  const pi = { ...P.pi, bPlus: P.bPlus.c, rSource: P.piSource, rTail: P.tail - par(feedback.rShunt, feedback.rSeries) };
  const power = powerSection({
    pi, feedback, supply: SUPPLY, adaa: true, otLpHz: 9000,
    load: { speaker, zOpen: PENTODE_Z_OPEN },
    couplingHz: 1 / (2 * Math.PI * P.coupling * P.gridLeak),
    blocking: { rLeak: P.gridLeak, rStopper: P.gridStopper },
    tubes: { tube: TUBE_6L6GC, ...SLO_PARTS.power, raa: P.raa, mismatch: PUSH_PULL_MISMATCH, round: PUSH_PULL_ROUND },
  });
  const inverter = tubePoint(power.find((d) => d.label === "PI").curve), { feedback: factor } = tubePoint(power.find((d) => d.type === "nfb").curve);
  const rIn = ltpInputImpedance({ mu: inverter.mu, rp: inverter.rp, rl1: P.pi.rl1, rl2: P.pi.rl2, rk: P.pi.rk, rTail: P.tail, rg: P.piLeak });
  return [{ type: "hp", hz: 1 / (2 * Math.PI * P.piCoupling * rIn) }, ...feedbackLift({ series, factor }), ...power];
}

/** Its power section's parts, for Power Amp Lab, which solves them as one circuit. */
export { P as MARK_PARTS, SUPPLY as MARK_SUPPLY, FEEDBACK as MARK_FEEDBACK };

/** From V1B's grid to the speaker. */
export const markStages = (settings, speaker) => [...leadPreamp(settings), ...graphicEq(settings), ...markPower(speaker, settings.presence)];

/**
 * Its own settings, beside Presence: a lead sound's, the EQ in a V as published for the amp (Guitar World, 2023).
 * Its two masters are low, where the power amp is driven about as hard as the other amps': turned up, its
 * clipping flattens what the EQ ahead of it does.
 */
export const MARK_SETTINGS = Object.freeze({
  leadDrive: 6, leadMaster: 1, mainMaster: 2, pullBright: false, pullDeep: false, eq: true,
  ...Object.fromEntries(EQ_BANDS.map(({ id }, i) => [id, [4, -2, -8, -2, 4][i]])),
});

/** The two master volumes' levels against each other's settings (dB): V2A stays linear between them, so what follows hears only their sum. */
export function masterVolumeDb({ leadMaster, mainMaster }) {
  const lm = parallel(at(P.leadMaster, leadMaster) + END, P.sendTop + P.sendFoot, P.reverbLoad), mv = parallel(at(P.master, mainMaster) + END, P.eqLeak, P.eqBias);
  const z2 = plateImpedance(triode("V2B", P.bPlus.d, P.v2b, P.v2bSeries + lm, 0)) + P.v2bSeries;
  const za = plateImpedance(triode("V2A", P.bPlus.d, { ...P.v2a, ck: P.v2aCathodeCap }, P.v2aSeries + mv, 0)) + P.v2aSeries;
  return 20 * Math.log10((lm / (lm + z2)) * (mv / (mv + za)));
}
