/**
 * The listening front ends: each amp's preamp and tone stack from Tone Stack Lab, up to its phase
 * inverter, as the shared amp engine plays them (lab/dsp/amp-engine.js). Approximate, for hearing the
 * power stage in context; nothing here is plotted. They put out volts, as loaded by the inverter.
 */

import { polarity } from "../../../src/lab/dsp/snapshot-chain.js";
import { audioSpec, configFromPreset } from "../../../tone-stack/src/models/config.js";
import { PRESETS } from "../../../tone-stack/src/models/presets.js";

/**
 * The stages ahead of a snapshot's inverter that belong to its old power section, or that this lab's
 * circuit has itself: the presence tilt and the feedback, the inverter's plate low-pass, and its input
 * cap (a high-pass, with a grid's blocking on the 5E3).
 */
const REPLACED = Object.freeze({
  "5e3": ["hp", "block"], "5f6a": ["tilt", "nfb"], ab763: ["hp", "lp", "nfb"], ac30tb: [], 1959: ["tilt", "nfb"],
  jcm800: ["tilt", "nfb"], slo100: ["tilt", "nfb"], ods124: ["hp", "tilt", "nfb"],
});
export const FRONT_ENDS = Object.freeze(Object.keys(REPLACED));

/** The cab each front end's amp is voiced with. */
export const cabOf = (id) => PRESETS[id].cab;

export const frontFromPreset = (id) => ({ ...configFromPreset(id), level: undefined, settings: undefined, ampBright: undefined });

/**
 * @param {object} front  a Tone Stack Lab config with its amp's `level`, `settings` and `ampBright`
 * @returns the engine's spec, its snapshot cut at the inverter, and `sign`: −1 where the front end inverts
 */
export function frontSpec(front) {
  const spec = audioSpec(front, front.level, undefined, { ampBright: front.ampBright, ampSettings: front.settings }), { pre, post } = spec.snapshot;
  const at = post.findIndex((d) => d.label === "PI"), own = REPLACED[front.preset], cut = post.slice(at - own.length, at).map((d) => d.type);
  if (at < 0 || cut.join() !== own.join()) throw new Error(`${front.preset}: its front end no longer ends where this lab takes over (${cut})`);
  const kept = post.slice(0, at - own.length);
  return { ...spec, snapshot: { ...spec.snapshot, post: kept, makeupDb: 0 }, sign: polarity(pre) * polarity(kept) };
}
