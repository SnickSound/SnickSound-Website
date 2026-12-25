/**
 * The listening front ends: each amp's preamp and tone stack from Tone Stack Lab, up to its phase
 * inverter, as the shared amp engine plays them (lab/dsp/amp-engine.js). Approximate, for hearing the
 * power stage in context; nothing here is plotted. They put out volts, as loaded by the inverter, or at
 * the top lug of the Master ahead of it where there is one: the pot is in the stage's circuit. A
 * single-ended amp is in the stage's circuit whole: its front end is the clip itself, in volts at the jack.
 * A sine can also leave the preamp out (`direct`).
 */

import { toneGain } from "../../../src/lab/audio/generators.js";
import { polarity } from "../../../src/lab/dsp/snapshot-chain.js";
import { DI_VOLTS_PER_FS } from "../../../src/lab/models/snapshots/stages.js";
import { audioSpec, configFromPreset } from "../../../tone-stack/src/models/config.js";
import { PRESETS } from "../../../tone-stack/src/models/presets.js";
import { WIRE } from "../dsp/front-network.js";
import { TRUE_MASTER, wiringOf } from "./masters.js";

/**
 * The stages ahead of a snapshot's inverter that belong to its old power section, or that this lab's
 * circuit has itself: the presence tilt and the feedback, the inverter's plate low-pass, and its input
 * cap (a high-pass, with a grid's blocking on the 5E3).
 */
const REPLACED = Object.freeze({
  "5e3": ["hp", "block"], "5f6a": ["tilt", "nfb"], ab763: ["hp", "lp", "nfb"], ac30tb: [], 1959: ["tilt", "nfb"],
  jcm800: ["tilt", "nfb"], slo100: ["tilt", "nfb"], ods124: ["hp", "tilt", "nfb"],
});
/** A first-order treble loss ahead of the inverter (Hz), set by ear on a power stage that keeps its top end. */
export const ROLL_OFF_HZ = 6000;
/** The stacks that feed the inverter themselves: its input capacitance is the circuit's here, not theirs. */
const INTO_INVERTER = Object.freeze(["5f6a", "1959", "ac30tb", "jcm800", "slo100"]);
/** Those with no Master: the inverter is their load `RL`, and a true master joins it there. */
const ONTO_LOAD = Object.freeze(["5f6a", "1959", "ac30tb"]);
/** The Masters of the amps that have one, full up: from its top lug on, the pot is the stage's. */
const OWN_MASTER = Object.freeze({ jcm800: { volume: 10 }, slo100: { volume: 10 }, ods124: null });

export const FRONT_ENDS = Object.freeze(Object.keys(REPLACED));

/** The cab each single-ended amp plays through: the lab has no 1×8 for the 5F1 and the 5F2-A. */
const SINGLE_CABS = Object.freeze({ "5f1": "deluxe-1x12", "5f2a": "deluxe-1x12", "5f1hw": "deluxe-1x12", axp1: "deluxe-1x12" });

/** The cab each amp is voiced with. */
export const cabOf = (id) => SINGLE_CABS[id] ?? PRESETS[id].cab;

/** A sine straight into each power amp (V, peak): three times what its gain at 1 kHz makes full power of, the Master full up. */
const DIRECT_VOLTS = Object.freeze({ "5e3": 53, "5f6a": 11, ab763: 16, ac30tb: 1.5, 1959: 8, jcm800: 8, slo100: 14, ods124: 9 });

/** No preamp: a wire, `g` volts for full scale. */
const wire = (id, name, g, sign) => ({
  key: WIRE, topology: WIRE, options: {}, preset: id, values: {}, tapers: {}, knobs: {}, makeupTrimDb: 0, sign,
  snapshot: { id: name, pre: [{ type: "gain", g }], post: [], makeupDb: 0 },
});

export function frontFromPreset(id) {
  const c = configFromPreset(id);
  return {
    ...c, ...(INTO_INVERTER.includes(id) && { miller: false }), knobs: { ...c.knobs, ...OWN_MASTER[id] },
    level: undefined, settings: id === "ods124" ? { master: 10 } : undefined, ampBright: undefined,
  };
}

/** A front end that feeds a stage's Master wired `at` (masters.js), its stack loaded by a true one. */
export function frontOnto(front, drive, at) {
  if (wiringOf(drive, at) !== "true" || !ONTO_LOAD.includes(front.preset)) return front;
  return { ...front, parts: { ...front.parts, RL: 1 / (1 / front.parts.RL + 1 / TRUE_MASTER.pot) } };
}
/** Whether the front end's volts already have the Master's track on them, or only the bare inverter. */
export const madeOnPot = (id, drive, at) => !!drive.master || (wiringOf(drive, at) === "true" && ONTO_LOAD.includes(id));

/**
 * @param {object} front  a Tone Stack Lab config with its amp's `level`, `settings` and `ampBright`
 * @returns the engine's spec, its snapshot cut at the inverter and played as above, and `sign`: −1 where the front end inverts
 */
export function frontSpec(front) {
  const spec = audioSpec(front, front.level, undefined, { ampBright: front.ampBright, ampSettings: front.settings }), { pre, post } = spec.snapshot;
  const at = post.findIndex((d) => d.label === "PI"), own = REPLACED[front.preset], cut = post.slice(at - own.length, at).map((d) => d.type);
  if (at < 0 || cut.join() !== own.join()) throw new Error(`${front.preset}: its front end no longer ends where this lab takes over (${cut})`);
  const kept = [...post.slice(0, at - own.length), { type: "lp", hz: ROLL_OFF_HZ }];
  return { ...spec, snapshot: { ...spec.snapshot, post: kept, makeupDb: 0 }, sign: polarity(pre) * polarity(kept) };
}

/**
 * An amp's front end, ready to feed the stage's Master as it is wired: its `spec`, to build, and a `key` that is the same for the same one.
 * `direct`: the lab's sine without the preamp, the same way up as through it.
 */
export function frontOf({ id, drive }, at, direct = false) {
  if (drive.preamp) return { key: id, spec: () => wire(id, id, DI_VOLTS_PER_FS, 1) };
  const own = frontFromPreset(id), name = `${id} direct`;
  if (direct) return { key: name, spec: () => wire(id, name, DIRECT_VOLTS[id] / toneGain("sine"), frontSpec(own).sign) };
  const onto = frontOnto(own, drive, at);
  return { key: onto === own ? id : `${id} on a pot`, spec: () => frontSpec(onto) };
}
