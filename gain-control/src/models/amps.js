/**
 * The listening amps: everything after V2's grid, from Tone Stack Lab's amps
 * where they exist. For hearing the gain control in context, tuned by ear and
 * never plotted.
 *
 * Each has four settings (0–10, `AMP_SETTINGS`), stepped, none of which needs a
 * new tube curve:
 *   scoop     the Mid control reversed, in the amp's own tone stack
 *   presence  the feedback's presence control
 *   depth     a 1M pot ∥ 4.7 nF in series with the feedback resistor: less
 *             feedback, so more output, below its corner
 *   master    the master volume after the stack. The phase inverter's source
 *             impedance stays the one at 5
 */

import { tubePoint } from "../../../src/lab/dsp/tubes.js";
import { taper } from "../../../src/lab/models/tapers.js";
import { networkStage } from "../../../src/lab/models/snapshots/rc-networks.js";
import { ToneStackCircuit } from "../../../tone-stack/src/models/topologies.js";
import { PRESETS as STACKS } from "../../../tone-stack/src/models/presets.js";
import { jcm800FromV1b, jcm800Power } from "../../../tone-stack/src/models/snapshots/jcm800-2203.js";
import { sloFromV2a, sloPower } from "../../../tone-stack/src/models/snapshots/slo-100.js";

export const AMP_SETTINGS = Object.freeze({ scoop: 5, presence: 5, depth: 0, master: 5 });

const DEPTH = Object.freeze({ pot: 1e6, taper: "A", cap: 4.7e-9 });
/** Feedback resistor and its shunt, 100k / 4.7k and 39k / 4.7k, in series as the depth network sees them. */
const FEEDBACK_SERIES = Object.freeze({ jcm800: 104.7e3, slo100: 43.7e3 });

/**
 * `blocks`: the chain strip after the gain control, each with a drive light but the stack.
 * `miller`: V2's input capacitance, the network's CM when this amp plays another circuit.
 * `masterDb`: loudness at each Master step against 5 (K-weighted, the mean of Gain 2, 5
 * and 8: calcs/p4/master-levels.mjs), taken back out so Master changes the tone alone.
 * Step 0 is silent; it takes step 1's.
 */
const AMPS = Object.freeze({
  jcm800: Object.freeze({
    label: "Cold clipper (JCM800)", blocks: Object.freeze(["V1B", "V2A", "CF", "STACK", "PI", "POWER"]), miller: 20e-12,
    masterDb: Object.freeze([-8.7, -8.7, -3.7, -1.5, -0.6, 0, 1.2, 1.7, 2.1, 2.3, 2.4]),
    fromV2: jcm800FromV1b, power: jcm800Power, cab: "greenback-4x12",
  }),
  slo100: Object.freeze({
    label: "Saturated lead (SLO)", blocks: Object.freeze(["V2A", "V2B", "V4B", "CF", "STACK", "PI", "POWER"]), miller: 110e-12,
    masterDb: Object.freeze([-9.6, -9.6, -4.2, -1.7, -0.6, 0, 0.7, 0.9, 0.9, 1.0, 1.0]),
    fromV2: sloFromV2a, power: sloPower, cab: "v30-4x12",
  }),
});

export const AMP_IDS = Object.freeze(Object.keys(AMPS));

/** The amp's tone stack and master volume, Treble and Bass at 5. */
function stackStage(id, { scoop, master }) {
  const p = STACKS[id], v = p.parts, o = p.output, at = (pot, dial) => taper(pot.taper, dial / 10);
  const s = new ToneStackCircuit(p.topology, {
    midWiring: p.midWiring, output: o.kind, parallelLoad: o.parallelLoad, wiperLoad: o.wiperLoad, miller: o.miller,
  });
  s.apply({
    R1: v.R1.value, R2: v.R2.value, R3: v.R3.value, RV: v.RV.value, R4: v.R4, C1: v.C1, C2: v.C2, C3: v.C3, RL2: v.RL2, RW: v.RW, CM: v.CM,
    RS: STACK_SOURCE, t: at(v.R1, 5), l: at(v.R2, 5), m: at(v.R3, 10 - scoop), v: at(v.RV, master),
  });
  return networkStage(s.circuit);
}
/** The cathode follower's output impedance (Tone Stack Lab's `SOURCES.cf`). */
const STACK_SOURCE = 1.3e3;

/**
 * Depth: Z = R ∥ C in series with the feedback divider scales β by
 * (1 + sτ) / (1 + xsτ)·x, x = Rt / (Rt + R), τ = R·C, so the closed loop, with F
 * its feedback factor, rises below the corner by F / (1 + (F − 1)·x): a shelf.
 */
function depthStage(id, depth, feedbackFactor) {
  const r = taper(DEPTH.taper, depth / 10) * DEPTH.pot;
  if (!(r > 0)) return [];
  const rt = FEEDBACK_SERIES[id], x = rt / (rt + r), tau = r * DEPTH.cap, f = feedbackFactor, closed = 1 + (f - 1) * x;
  return [{ type: "shelf", hz: closed / (f * x * tau) / (2 * Math.PI), dcDb: 20 * Math.log10(f / closed) }];
}

/**
 * From V2's grid to the speaker. V2's curve is solved on no source resistance:
 * its grid current is a load on the gain control's network (`v2Grid`), which gives
 * the drop and the blocking.
 */
export function ampStages(id, settings, speaker) {
  const a = AMPS[id], s = { ...AMP_SETTINGS, ...settings };
  const power = a.power(speaker, s.presence / 10);
  const f = tubePoint(power.find((d) => d.type === "nfb").curve).feedback;
  return [...a.fromV2({ rSource: 0 }), stackStage(id, s), ...depthStage(id, s.depth, f), ...power];
}

/** V2 as the network's load (`GridLoadedModel`): its curve's data. */
export function v2Grid(stages) {
  return stages.find((s) => s.type === "shape").curve;
}

export const ampLabel = (id) => AMPS[id].label;
export const ampBlocks = (id) => AMPS[id].blocks;
export const ampMiller = (id) => AMPS[id].miller;
export const masterLoudness = (id, master) => AMPS[id].masterDb[master];

export function ampCab(id) {
  return AMPS[id].cab;
}
