/**
 * Lab configuration: the complete state of one gain control (preset, part
 * values, branches, peaker and bright modes, switches, V1's supply, knobs), and its
 * resolution into circuit parameters for the engine.
 */

import { PRESETS, DEFAULT_PRESET, SPARE_PARTS } from "./presets.js";
import { BRANCHES as GAIN_BRANCHES } from "./topology-gain.js";
import { STACK_BRANCHES } from "./topology-stack.js";
import { topologyKey, requiredValues } from "./topologies.js";
import { taper } from "../../../src/lab/models/tapers.js";
import { TUBE_12AX7, triodeSmallSignal } from "../../../src/lab/dsp/tubes.js";

/** The on/off branches of every topology: each option and the part it puts in. */
export const BRANCHES = Object.freeze({ ...GAIN_BRANCHES, ...STACK_BRANCHES });

const pot = (part, fraction) => Object.freeze({ part, fraction });
/** Each knob's pot and its pot-fraction key in the topology. A circuit has those in its preset's `knobs`. */
export const KNOB_POTS = Object.freeze({ gain: pot("RGP", "gain"), treble: pot("R1", "t"), mid: pot("R3", "m"), bass: pot("R2", "l") });
const potsOf = ({ knobs }) => Object.entries(KNOB_POTS).filter(([knob]) => Object.hasOwn(knobs, knob));

/**
 * @typedef {Object} GainConfig
 * @property {string} preset
 * @property {number} bPlus  V1's supply (V)
 * @property {Object<string, number|{value:number,taper:string}>} parts  every part, in the circuit or not
 * @property {Object<string, boolean>} branches  each on/off branch (`BRANCHES`)
 * @property {"rc"|"r"|"c"|"off"} peaker
 * @property {"off"|"cap"|"series"|"parallel"|"resistor"} bright  what the bright branch is made of
 * @property {boolean} brightOn  the front panel's Bright switch, on the cap: a resistor across it stays in (`brightMode`)
 * @property {Object<string, boolean>} switches  the circuit's others, by id, closed or not
 * @property {Object<string, number>} knobs  0..10: `gain`, and the tone stack's where it is one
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
    switches: { ...p.switches },
    knobs: { ...p.knobs },
    defaults: { CM: p.parts.CM },
  };
}

/** @param {GainConfig} c */
export function cloneConfig(c) {
  return { ...c, parts: copyParts(c.parts), branches: { ...c.branches }, switches: { ...c.switches }, knobs: { ...c.knobs }, defaults: { ...c.defaults } };
}

export function topologyOf(config) {
  return PRESETS[config.preset].topology;
}

/** The bright branch as the switch leaves it: off opens the cap, so only a resistor across it still conducts. */
export function brightMode({ bright, brightOn }) {
  if (brightOn || bright === "resistor") return bright;
  return bright === "parallel" ? "resistor" : "off";
}

/** Each topology takes the ones it has. */
export function topologyOptions(config) {
  const bright = brightMode(config);
  if (topologyOf(config) === "stack") return { ...config.branches, ...config.switches, bright: bright !== "off" };
  return { ...config.branches, peaker: config.peaker, bright };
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
  return Object.fromEntries(potsOf(config).map(([, { part, fraction }]) => [fraction, config.parts[part].taper]));
}

/** Where each pot's wiper is, by its fraction key: 0 at its lower end. */
export function potFractions(config) {
  return Object.fromEntries(potsOf(config).map(([knob, { part, fraction }]) => [fraction, taper(config.parts[part].taper, config.knobs[knob] / 10)]));
}

/** Values and pot fractions, as the topology's `apply` takes them. */
export const resolveParams = (config) => ({ ...resolveValues(config), ...potFractions(config) });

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
