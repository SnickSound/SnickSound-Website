/**
 * The listening amps: everything after V2's grid, from Tone Stack Lab's amps
 * (the JCM800 and SLO) or this one's own (amps-high-gain.js, amps-mark.js). For hearing the
 * gain control in context, tuned by ear and never plotted.
 *
 * Each but the Mark has four settings (0–10, `AMP_SETTINGS`), stepped, none of which needs a
 * new tube curve:
 *   scoop     the Mid control reversed, in the amp's own tone stack
 *   presence  the feedback's presence control
 *   depth     a 1M pot ∥ 4.7 nF in series with the feedback resistor: less
 *             feedback, so more output, below its corner
 *   master    the master volume after the stack. The phase inverter's source
 *             impedance stays the one at 5
 *
 * `nfb` (true or false) opens the SLO's feedback, for the Dual Rectifier's Red
 * channel. Presence is then Red's own, a treble cut from the treble pot's wiper to
 * ground (22k, 3 nF and a 25k pot), and Depth does nothing.
 *
 * The Mark has its own (`MARK_SETTINGS`) beside Presence: the lead channel's controls, its
 * Master and the graphic EQ. No Scoop, its tone stack being the gain control itself.
 * A side keeps every amp's settings, each amp playing its own (`ampSettings`).
 */

import { taper } from "../../../src/lab/models/tapers.js";
import { networkStage } from "../../../src/lab/models/snapshots/rc-networks.js";
import { withDepth } from "../../../src/lab/models/snapshots/stages.js";
import { ToneStackCircuit } from "../../../tone-stack/src/models/topologies.js";
import { PRESETS as STACKS } from "../../../tone-stack/src/models/presets.js";
import { jcm800FromV1b, jcm800Power } from "../../../tone-stack/src/models/snapshots/jcm800-2203.js";
import { sloFromV2a, sloPower } from "../../../tone-stack/src/models/snapshots/slo-100.js";
import { plexiPower } from "../../../tone-stack/src/models/snapshots/super-lead-1959.js";
import { peavey5150FromV1b, peavey5150Stack, peavey5150Recovery, plexiFromV1b } from "./amps-high-gain.js";
import { MARK_SETTINGS, markStages, masterVolumeDb } from "./amps-mark.js";

const AMP_SETTINGS = Object.freeze({ scoop: 5, presence: 5, depth: 0, master: 5 });
/** Every amp's settings at their defaults: numbers, or true and false for a switch. */
export const STOCK_SETTINGS = Object.freeze({ ...AMP_SETTINGS, ...MARK_SETTINGS });

const PRESENCE_5150 = Object.freeze({ pot: 10e3, taper: "A", cap: 133e-9 });

/**
 * V2's curve is solved on no source resistance: its grid current is a load on the
 * gain control's network (`v2Grid`), which gives the drop and the blocking.
 *
 * `blocks`: the chain strip after the gain control, each with a drive light but the stack.
 * `fromV2`: V2's grid to the stack. `stack`: the stack and master, a `Circuit`.
 * `afterStack`: what is between them and the inverter.
 * `depth`: the feedback resistor and its shunt, in series as the depth network sees them, and its cap.
 * `tubeData`: Tone Stack Lab's amp whose files hold its power section's tables, and `solves`
 *   the curves they don't, by label (audio/tube-data.js). Without it, every curve is solved.
 * `miller`: V2's input capacitance, the network's CM when this amp plays another circuit.
 * `masterDb`: loudness at each Master step against 5 (K-weighted, the mean of Gain 2, 5
 * and 8: calcs/p5/levels.mjs), taken back out so Master changes the tone alone.
 * Step 0 is silent; it takes step 1's. `masterDbOpen`: the same with the feedback open,
 * for the amps with the switch.
 * The Mark comes whole instead, V2's grid to the speaker (`stages`), its `settings` by id, and
 * `volumeDb` the same loudness against the level its two masters pass on: [dB, dB of loudness], rising.
 */
const AMPS = Object.freeze({
  jcm800: Object.freeze({
    label: "Cold clipper (JCM800)", blocks: Object.freeze(["V1B", "V2A", "CF", "STACK", "PI", "POWER"]), miller: 20e-12,
    masterDb: Object.freeze([-8.7, -8.7, -3.7, -1.5, -0.6, 0, 1.2, 1.7, 2.1, 2.3, 2.4]),
    fromV2: () => jcm800FromV1b({ rSource: 0 }), stack: (s) => labStack(STACKS.jcm800, s), power: jcm800Power,
    depth: Object.freeze({ series: 104.7e3, cap: 4.7e-9 }), cab: "g12t75-4x12", tubeData: "jcm800", solves: Object.freeze(["V1B"]),
  }),
  slo100: Object.freeze({
    label: "Saturated lead (SLO)", blocks: Object.freeze(["V2A", "V2B", "V4B", "CF", "STACK", "PI", "POWER"]), miller: 110e-12,
    masterDb: Object.freeze([-9.6, -9.6, -4.2, -1.7, -0.6, 0, 0.7, 0.9, 0.9, 1.0, 1.0]),
    masterDbOpen: Object.freeze([-6.9, -6.9, -2.6, -1.0, -0.3, 0, 0.6, 0.7, 0.8, 0.8, 0.9]),
    fromV2: () => sloFromV2a({ rSource: 0 }), stack: (s) => labStack(STACKS.slo100, s), power: (speaker, presenceAt, nfb) => sloPower(speaker, presenceAt, { nfb }),
    depth: Object.freeze({ series: 43.7e3, cap: 4.7e-9 }), cab: "g12t75-4x12", tubeData: "slo100", solves: Object.freeze(["V2A"]),
  }),
  peavey5150: Object.freeze({
    label: "Tight high gain (5150)", blocks: Object.freeze(["V1B", "V2A", "V2B", "V5B", "V5A", "STACK", "PI", "POWER"]), miller: 110e-12,
    masterDb: Object.freeze([-12.6, -12.6, -6.8, -3.6, -1.5, 0, 2.8, 3.2, 3.3, 3.3, 3.3]),
    fromV2: peavey5150FromV1b, stack: peavey5150Stack, afterStack: peavey5150Recovery,
    power: (speaker, presenceAt) => sloPower(speaker, presenceAt, { presence: PRESENCE_5150 }),
    depth: Object.freeze({ series: 43.7e3, cap: 6.8e-9 }), cab: "greenback-4x12", tubeData: "slo100", solves: Object.freeze(["V1B", "V2A", "V2B", "V5B", "V5A"]),
  }),
  plexi: Object.freeze({
    label: "Warm second stage (Plexi)", blocks: Object.freeze(["V1B", "V2A", "CF", "STACK", "PI", "POWER"]), miller: 96e-12,
    masterDb: Object.freeze([-8.5, -8.5, -3.4, -1.4, -0.5, 0, 0.7, 0.9, 0.9, 1.0, 1.0]),
    // The JCM800's stack, its slope resistor 47k.
    fromV2: plexiFromV1b, stack: (s) => labStack(STACKS.jcm800, s, { R4: 47e3 }), power: plexiPower,
    depth: Object.freeze({ series: 105e3, cap: 4.7e-9 }), cab: "greenback-4x12", tubeData: "1959", solves: Object.freeze(["V1B", "V2A"]),
  }),
  mark2c: Object.freeze({
    label: "Cascaded lead (Mark IIC+)", blocks: Object.freeze(["V1B", "V3B", "V4A", "V2B", "V2A", "EQ", "PI", "POWER"]), miller: 110e-12,
    settings: Object.freeze(["presence", ...Object.keys(MARK_SETTINGS)]),
    stages: markStages, volumeDb: Object.freeze([
      [-38.6, -1.6], [-35.2, 0], [-33.4, 0.6], [-32.2, 1.2], [-30, 1.6], [-28.3, 2], [-26.9, 2.1], [-25.4, 2.3], [-23.7, 2.4], [-20.5, 2.5], [-9.3, 2.6],
    ]), cab: "v30-4x12",
  }),
});

export const AMP_IDS = Object.freeze(Object.keys(AMPS));

/** Only the SLO: the Dual Rectifier plays through it with its feedback open. */
export const hasNfbSwitch = (id) => !!AMPS[id].masterDbOpen;

const CLASSIC = Object.freeze(Object.keys(AMP_SETTINGS));
/** The settings an amp has, by id, but for the NFB switch. */
export const ampSettings = (id) => AMPS[id].settings ?? CLASSIC;

/** The settings as the amp plays them: its own, feedback closed without the switch, no Depth with it open. */
export function playedSettings(id, settings) {
  const all = { ...STOCK_SETTINGS, ...settings }, s = Object.fromEntries(ampSettings(id).map((k) => [k, all[k]]));
  s.nfb = settings?.nfb ?? true;
  if (!hasNfbSwitch(id)) s.nfb = true;
  if (!s.nfb) s.depth = 0;
  return s;
}

/** One of Tone Stack Lab's stacks and its master volume, Treble and Bass at 5. */
function labStack(p, { scoop, master }, parts) {
  const v = { ...p.parts, ...parts }, o = p.output, at = (pot, dial) => taper(pot.taper, dial / 10);
  const s = new ToneStackCircuit(p.topology, {
    midWiring: p.midWiring, output: o.kind, parallelLoad: o.parallelLoad, wiperLoad: o.wiperLoad, miller: o.miller,
  });
  s.apply({
    R1: v.R1.value, R2: v.R2.value, R3: v.R3.value, RV: v.RV.value, R4: v.R4, C1: v.C1, C2: v.C2, C3: v.C3, RL2: v.RL2, RW: v.RW, CM: v.CM,
    RS: STACK_SOURCE, t: at(v.R1, 5), l: at(v.R2, 5), m: at(v.R3, 10 - scoop), v: at(v.RV, master),
  });
  return s.circuit;
}
/** The cathode follower's output impedance (Tone Stack Lab's `SOURCES.cf`). */
const STACK_SOURCE = 1.3e3;

/** The Dual Rectifier's Red presence, on the treble pot's wiper ("out" in the stack). */
const RED_PRESENCE = Object.freeze({ r: 22e3, c: 3e-9, pot: 25e3 });
function withRedPresence(stage, wiper, presence) {
  const node = stage.nodes + 1, { r, c, pot } = RED_PRESENCE;
  return { ...stage, nodes: node, r: [...stage.r, [node, 0, r + (pot * presence) / 10]], c: [...stage.c, [wiper, node, c]] };
}
function stackStage(a, s) {
  const circuit = a.stack(s), stage = networkStage(circuit);
  return s.nfb ? stage : withRedPresence(stage, circuit.nodeNames.indexOf("out") + 1, s.presence);
}

/** The played settings as text, for a snapshot's id. */
export function settingsKey(id, s) {
  if (AMPS[id].settings) return ampSettings(id).map((k) => Number(s[k])).join(":");
  return `${s.scoop}-${s.presence}-${s.depth}-${s.master}${s.nfb ? "" : "-open"}`;
}

/** From V2's grid to the speaker. */
export function ampStages(id, settings, speaker) {
  const a = AMPS[id], s = playedSettings(id, settings);
  if (a.stages) return a.stages(s, speaker);
  return [
    ...a.fromV2(), stackStage(a, s), ...(a.afterStack?.() ?? []),
    ...withDepth(a.power(speaker, s.presence / 10, s.nfb), a.depth, s.depth),
  ];
}

/** V2 as the network's load (`GridLoadedModel`): its curve's data. */
export function v2Grid(stages) {
  return stages.find((s) => s.type === "shape").curve;
}

export const ampLabel = (id) => AMPS[id].label;
export const ampBlocks = (id) => AMPS[id].blocks;
export const ampMiller = (id) => AMPS[id].miller;
/** A curve through `points`, [x, y] by rising x, at `x`: straight between them, and level past its ends. */
function through(points, x) {
  const next = points.findIndex(([at]) => at > x);
  if (next <= 0) return points[next === 0 ? 0 : points.length - 1][1];
  const [[x0, y0], [x1, y1]] = points.slice(next - 1, next + 1);
  return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
}
/** How much louder its master volumes make the amp than their defaults do (dB). @param {Object} s  `playedSettings` */
export function masterLoudness(id, s) {
  const a = AMPS[id];
  return a.volumeDb ? through(a.volumeDb, masterVolumeDb(s)) : (s.nfb ? a.masterDb : a.masterDbOpen)[s.master];
}
export const ampCab = (id) => AMPS[id].cab;
/** @returns {{ files?: string, solves?: readonly string[] }} */
export const ampTubeData = (id) => ({ files: AMPS[id].tubeData, solves: AMPS[id].solves });
