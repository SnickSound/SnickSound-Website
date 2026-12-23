/**
 * This lab's own listening amps, from V2's grid to the stack: the 5150 (Lead)
 * and a modded Plexi. Lighter than the circuits they come from, and tuned by
 * ear. Their power sections are Tone Stack Lab's: the SLO's for the 5150 (same
 * inverter, coupling, leaks and feedback resistors), the Super Lead's for the Plexi.
 *
 * 5150: V1B → V2A (39k cold clipper) → V2B → V5B → V5A → stack → V3 → PI. V5A has
 *   1M from its output back to its grid: about unity gain, given here as its curve
 *   driven to that gain. V3's follower and recovery stage stay 20 dB clear of
 *   clipping: a plain gain. 330 V and 350 V supplies are estimates.
 * Plexi: V1B (2.7k ∥ 10 µF, 470 pF across its plate) → V2A (820 Ω) → CF → stack.
 */

import { TUBE_12AX7, triodeSmallSignal } from "../../../src/lab/dsp/tubes.js";
import { Circuit } from "../../../src/lab/dsp/mna.js";
import { taper } from "../../../src/lab/models/tapers.js";
import { tubeTriode, tubeFollower, plateImpedance, attenuate, par, decimatorGuard, GRID_R_12AX7 } from "../../../src/lab/models/snapshots/stages.js";
import { Z, rcLadder } from "../../../src/lab/models/snapshots/rc-networks.js";

const GUARD_HZ = 14000;
const highPass = (c, r) => ({ type: "hp", hz: 1 / (2 * Math.PI * c * r) });
const triode = (label, bPlus, { rl, rk, ck }, rLoad, rSource) => ({ label, tube: TUBE_12AX7, bPlus, rPlate: rl, rLoad, rk, ...(ck && { ck }), rSource });
/** Grid-to-plate gain into the AC load `rl`, an unbypassed cathode's feedback included. */
const gainInto = (t, rl) => { const { mu, rp } = triodeSmallSignal(t); return (mu * rl) / (rl + rp + (t.ck ? 0 : (mu + 1) * t.rk)); };

const P5150 = Object.freeze({
  bPlusV1: 330, bPlusV2: 350,
  v1b: { rl: 100e3, rk: 1.82e3, ck: 1e-6 }, v2aFeed: 470e3, v2aLeak: 1e6,
  v2a: { rl: 100e3, rk: 39e3 }, v2bShunt: 330e3, v2bShuntCap: 1e-9, v2bStopper: 220e3,
  v2b: { rl: 220e3, rk: 1.82e3, ck: 1e-6 }, v5bFeed: 1e6, v5bLeak: 100e3,
  v5b: { rl: 220e3, rk: 2.2e3 }, v5aFeed: 1e6, v5aFeedback: 1e6, v5aLeak: 1e6,
  v5a: { rl: 100e3, rk: 2.2e3 }, stackFeed: 470e3,
  v3a: { rl: 68e3, rk: 3.3e3 }, v3aCathodeCap: 4.7e-9, v3aLoad: 1e6, followerGain: 0.97,
  coupling: 22e-9,
  // Grid–cathode and Miller capacitance plus wiring, estimated as the SLO's.
  miller: { v2a: 10e-12, v2b: 130e-12, v5b: 60e-12 },
  piStopper: 100e3, piMiller: 50e-12,
});

/** V5A's closed loop: its gain from V5B's open plate to its own, and its output impedance. */
function v5aLoop(rsV5b) {
  const P = P5150, ri = rsV5b + P.v5aFeed, load = 1 / (1 / P.v5aFeedback + 1 / P.stackFeed);
  const v5a = triode("V5A", P.bPlusV2, P.v5a, load, 1 / (1 / ri + 1 / P.v5aFeedback + 1 / P.v5aLeak));
  const a = gainInto(v5a, 1 / (1 / P.v5a.rl + 1 / load)), node = 1 / ri + 1 / P.v5aFeedback + 1 / P.v5aLeak;
  const z = plateImpedance(v5a), open = gainInto(v5a, P.v5a.rl);
  return { v5a, gain: a / ri / (node + a / P.v5aFeedback), zOut: z / (1 + open / (P.v5aFeedback * node)) };
}

/** V1B's grid to the feed of the tone stack. */
export function peavey5150FromV1b() {
  const P = P5150, M = P.miller;
  const v1b = triode("V1B", P.bPlusV1, P.v1b, P.v2aFeed + P.v2aLeak, 0), z1 = plateImpedance(v1b);
  const v2a = triode("V2A", P.bPlusV1, P.v2a, P.v2bShunt, par(z1 + P.v2aFeed, P.v2aLeak)), z2 = plateImpedance(v2a);
  const v2b = triode("V2B", P.bPlusV2, P.v2b, P.v5bFeed + P.v5bLeak, P.v2bStopper + par(z2, P.v2bShunt)), z3 = plateImpedance(v2b);
  const v5b = triode("V5B", P.bPlusV2, P.v5b, P.v5aFeed, par(z3 + P.v5bFeed, P.v5bLeak)), z4 = plateImpedance(v5b);
  const { v5a, gain } = v5aLoop(z4);
  // V2B's blocking: V2A's coupling cap charges through its plate and the 220k stopper.
  const block = { c: P.coupling, rCharge: z2 + par(P.v2bShunt, P.v2bStopper + GRID_R_12AX7), rRelease: z2 + P.v2bShunt };
  const last = tubeTriode({ ...v5a, lpHz: 16000, adaa: true });
  return [
    ...tubeTriode({ ...v1b, lpHz: 16000 }),
    highPass(P.coupling, z1 + P.v2aFeed + P.v2aLeak),
    ...rcLadder([{ series: Z.r(z1 + P.v2aFeed) }, { shunt: Z.par(Z.r(P.v2aLeak), Z.c(M.v2a)) }]),
    ...tubeTriode({ ...v2a, adaa: true }),
    highPass(P.coupling, z2 + P.v2bShunt),
    ...rcLadder([{ series: Z.r(z2) }, { shunt: Z.par(Z.r(P.v2bShunt), Z.c(P.v2bShuntCap)) }, { series: Z.r(P.v2bStopper) }, { shunt: Z.c(M.v2b) }]),
    ...tubeTriode({ ...v2b, lpHz: 16000, adaa: true, block }),
    highPass(P.coupling, z3 + P.v5bFeed + P.v5bLeak),
    ...rcLadder([{ series: Z.r(z3 + P.v5bFeed) }, { shunt: Z.par(Z.r(P.v5bLeak), Z.c(M.v5b)) }]),
    ...tubeTriode({ ...v5b, lpHz: 16000, adaa: true }),
    highPass(P.coupling, z4 + P.v5aFeed),
    // Drives V5A's curve so its output is the closed loop's.
    attenuate(gain / Math.abs(last.find((s) => s.type === "gain").g)),
    ...last,
    ...decimatorGuard(GUARD_HZ),
  ];
}

/** The stack's pots as drawn; the mid pot has 47k across it. `shunt` loads the 470k that feeds it, and `shelf` is in parallel with that. */
const STACK_5150 = Object.freeze({
  shunt: 33e3, shelf: { c: 10e-9, r: 47e3 }, slope: 47e3, trebleCap: 570e-12, bassCap: 22e-9, midCap: 22e-9,
  treble: { value: 250e3, taper: "B" }, bass: { value: 1e6, taper: "A05" }, mid: { value: 50e3, taper: "B" }, midShunt: 47e3,
  master: { value: 1e6, taper: "A15" }, otherMaster: 1e6, wiperLoad: 2.2e6,
});

/**
 * The 5150's stack and Ultra Post, Treble and Bass at 5, fed from V5A through 470k.
 * @returns {Circuit}
 */
export function peavey5150Stack({ scoop, master }) {
  const S = STACK_5150, end = 1, at = (pot, dial) => taper(pot.taper, dial / 10) * pot.value;
  const treble = at(S.treble, 5), mid = at(S.mid, 10 - scoop), vol = at(S.master, master);
  const zV5b = plateImpedance(triode("V5B", P5150.bPlusV2, P5150.v5b, P5150.v5aFeed, 0));
  const r = [
    ["RL", "in", "0", S.shunt], ["RX", "x", "0", S.shelf.r], ["RS", "in", "s", S.slope],
    ["RTu", "t", "out", S.treble.value - treble + end], ["RTl", "out", "b", treble + end], ["RB", "b", "m", at(S.bass, 5) + end],
    ["RMu", "m", "mw", S.mid.value - mid + end], ["RMl", "mw", "0", mid + end], ["RMs", "m", "0", S.midShunt],
    ["RO", "out", "0", S.otherMaster], ["RVu", "out", "vol", S.master.value - vol + end], ["RVl", "vol", "0", vol + end], ["RW", "vol", "0", S.wiperLoad],
  ];
  const c = [["CX", "in", "x", S.shelf.c], ["CT", "in", "t", S.trebleCap], ["CB", "s", "b", S.bassCap], ["CM", "s", "mw", S.midCap]];
  const ids = (list) => list.map(([id, a, b]) => ({ id, a, b }));
  const circuit = new Circuit({ nodes: ["in", "x", "s", "t", "out", "b", "m", "mw", "vol"], resistors: ids(r), capacitors: ids(c), input: "in", output: "vol" });
  r.forEach(([, , , v], i) => { circuit.resistance[i] = v; });
  c.forEach(([, , , v], i) => { circuit.capacitance[i] = v; });
  circuit.sourceResistance = P5150.stackFeed + v5aLoop(zV5b).zOut;
  circuit.validate();
  return circuit;
}

/** After the Post: V3's follower and recovery stage, into the inverter's grid through its 100k. */
export function peavey5150Recovery() {
  const P = P5150, v3a = triode("V3A", P.bPlusV2, P.v3a, P.v3aLoad, 0), { mu, rp } = triodeSmallSignal(v3a);
  const rl = par(P.v3a.rl, P.v3aLoad), k = par(P.v3a.rk, (rp + rl) / (mu + 1)), hz = (r) => 1 / (2 * Math.PI * r * P.v3aCathodeCap);
  return [
    attenuate(-P.followerGain * gainInto(v3a, rl)),
    { type: "tilt", zeroHz: hz(P.v3a.rk), poleHz: hz(k) },   // its 4.7 nF cathode cap
    { type: "lp", hz: 1 / (2 * Math.PI * (P.piStopper + plateImpedance(v3a)) * P.piMiller) },
  ];
}

const PLEXI = Object.freeze({
  bPlusV1: 260, bPlusV2: 275,
  v1b: { rl: 100e3, rk: 2.7e3, ck: 10e-6 }, plateCap: 470e-12, feed: 220e3, leak: 470e3,
  v2a: { rl: 100e3, rk: 820 }, millerV2a: 80e-12, coupling: 22e-9,
  cfRk: 100e3, stackLoad: 50e3,
});

/** V1B's grid to the cathode follower's output. */
export function plexiFromV1b() {
  const P = PLEXI, v1b = triode("V1B", P.bPlusV1, P.v1b, P.feed + P.leak, 0), z1 = plateImpedance(v1b);
  const v2a = triode("V2A", P.bPlusV2, P.v2a, null, par(z1 + P.feed, P.leak));
  return [
    ...tubeTriode({ ...v1b, lpHz: 16000 }),
    highPass(P.coupling, z1 + P.feed + P.leak),
    ...rcLadder([{ series: Z.par(Z.r(z1), Z.c(P.plateCap)) }, { series: Z.r(P.feed) }, { shunt: Z.par(Z.r(P.leak), Z.c(P.millerV2a)) }]),
    ...tubeTriode({ ...v2a, lpHz: 16000, adaa: true, block: { c: P.coupling, rCharge: z1 + P.feed + GRID_R_12AX7, rRelease: z1 + P.feed + P.leak } }),
    ...tubeFollower({ tube: TUBE_12AX7, bPlus: P.bPlusV2, rk: P.cfRk, rLoad: P.stackLoad, from: v2a }),
    ...decimatorGuard(GUARD_HZ),
  ];
}
