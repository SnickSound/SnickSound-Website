/**
 * Lab configuration: the complete state of one gain control (preset, part
 * values, branches, peaker and bright modes, V1's supply, knobs), and its
 * resolution into circuit parameters for the engine.
 */

import { PRESETS, DEFAULT_PRESET, SPARE_PARTS } from "./presets.js";
import { BRANCHES } from "./topology-gain.js";
import { topologyKey, requiredValues } from "./topologies.js";
import { taper } from "../../../src/lab/models/tapers.js";
import { TUBE_12AX7, triodeSmallSignal } from "../../../src/lab/dsp/tubes.js";

/** Each knob's pot and its pot-fraction key in the topology. */
export const KNOB_POTS = Object.freeze({ gain: Object.freeze({ part: "RGP", fraction: "gain" }) });

/**
 * @typedef {Object} GainConfig
 * @property {string} preset
 * @property {number} bPlus  V1's supply (V)
 * @property {Object<string, number|{value:number,taper:string}>} parts  every part, in the circuit or not
 * @property {Object<string, boolean>} branches  each on/off branch (`BRANCHES`)
 * @property {"rc"|"r"|"c"|"off"} peaker
 * @property {"off"|"cap"|"series"|"parallel"|"resistor"} bright  what the bright branch is made of
 * @property {boolean} brightOn  the front panel's Bright switch, on the cap: a resistor across it stays in (`brightMode`)
 * @property {Object<string, number>} knobs  0..10
 * @property {{CM: number}} defaults  parts whose default isn't always the preset's: CM goes with the listening amp (sides.js)
 */

const copyPart = (v) => (typeof v === "object" ? { ...v } : v);
const copyParts = (parts) => Object.fromEntries(Object.entries(parts).map(([id, v]) => [id, copyPart(v)]));

/** @returns {GainConfig} */
export function configFromPreset(id = DEFAULT_PRESET) {
  const p = Object.hasOwn(PRESETS, id) ? PRESETS[id] : PRESETS[DEFAULT_PRESET];
  return {
    preset: p.id,
    bPlus: p.bPlus,
    parts: copyParts({ ...SPARE_PARTS, ...p.parts }),
    branches: Object.fromEntries(Object.keys(BRANCHES).map((b) => [b, p.branches.includes(b)])),
    peaker: p.peaker,
    bright: p.bright,
    brightOn: p.brightOn,
    knobs: { ...p.knobs },
    defaults: { CM: p.parts.CM },
  };
}

/** @param {GainConfig} c */
export function cloneConfig(c) {
  return { ...c, parts: copyParts(c.parts), branches: { ...c.branches }, knobs: { ...c.knobs }, defaults: { ...c.defaults } };
}

export function topologyOf(config) {
  return PRESETS[config.preset].topology;
}

/** The bright branch as the switch leaves it: off opens the cap, so only a resistor across it still conducts. */
export function brightMode({ bright, brightOn }) {
  if (brightOn || bright === "resistor") return bright;
  return bright === "parallel" ? "resistor" : "off";
}

export function topologyOptions(config) {
  return { ...config.branches, peaker: config.peaker, bright: brightMode(config) };
}

export function topologyKeyFor(config) {
  return topologyKey(topologyOf(config), topologyOptions(config));
}

/** V1's small-signal μ and rp at its operating point (its DC load is the plate resistor alone). */
export function resolveV1({ bPlus, parts }) {
  return triodeSmallSignal({ tube: TUBE_12AX7, bPlus, rPlate: parts.RP, rk: parts.RK });
}

/** Component values the circuit reads (SI units): the parts in it, pots by value, and V1's μ and rp. */
export function resolveValues(config) {
  const { mu, rp } = resolveV1(config), all = { ...config.parts, MU1: mu, RP1: rp };
  return Object.fromEntries(requiredValues(topologyOf(config), topologyOptions(config))
    .map((id) => [id, typeof all[id] === "object" ? all[id].value : all[id]]));
}

/** Each pot's taper by its fraction key. */
export function resolveTapers(config) {
  return Object.fromEntries(Object.values(KNOB_POTS).map(({ part, fraction }) => [fraction, config.parts[part].taper]));
}

/** Values and pot fractions, as the topology's `apply` takes them. */
export function resolveParams(config) {
  const params = resolveValues(config);
  for (const [knob, { part, fraction }] of Object.entries(KNOB_POTS)) {
    params[fraction] = taper(config.parts[part].taper, config.knobs[knob] / 10);
  }
  return params;
}

/**
 * The network's part of the audio spec: structured-cloneable; `values` smooth,
 * `key`, `preset` or taper changes crossfade.
 * @param {GainConfig} config
 * @returns {import('../../../src/lab/dsp/network-engine.js').NetworkSpec}
 */
export function networkSpec(config) {
  return {
    key: topologyKeyFor(config),
    topology: topologyOf(config),
    options: topologyOptions(config),
    preset: config.preset,
    values: resolveValues(config),
    tapers: resolveTapers(config),
    knobs: { ...config.knobs },
  };
}
