/**
 * Lab configuration: the complete user-facing state of one tone stack
 * (preset, component mods, mid wiring, source drive, bright switch, knobs,
 * plot rate), and its resolution into circuit parameters for the engine.
 */

import { PRESETS, SOURCES, MID_WIRINGS, FAMILIES, DEFAULT_PRESET } from "./presets.js";
import { taper, TAPERS } from "../../../src/lab/models/tapers.js";
import { STANDARD_VALUES } from "../../../src/lab/models/units.js";
import { topologyKey, requiredValues } from "./topologies.js";
import { snapshotSpec, bypassSpec, hasAmpBright, ampBrightStock, SNAPSHOTS } from "./snapshots.js";
import { CAB_SPECS } from "../../../src/lab/models/cabs.js";

/**
 * User-editable parts. kind: "pot" (value + taper), "R" (fixed resistor),
 * "C" (capacitor). Output-section parts exist only on presets whose output
 * uses them (see `partsFor`).
 */
export const PARTS = Object.freeze([
  Object.freeze({ id: "R1", kind: "pot", name: "Treble pot", knob: "treble", values: STANDARD_VALUES.pot }),
  Object.freeze({ id: "R2", kind: "pot", name: "Bass pot", knob: "bass", values: STANDARD_VALUES.pot }),
  Object.freeze({ id: "R3", kind: "pot", name: "Mid pot", knob: "mid", values: STANDARD_VALUES.pot }),
  Object.freeze({ id: "R4", kind: "R", name: "Slope resistor", values: STANDARD_VALUES.slope }),
  Object.freeze({ id: "C1", kind: "C", name: "Treble cap", values: STANDARD_VALUES.trebleCap }),
  Object.freeze({ id: "C2", kind: "C", name: "Bass cap", values: STANDARD_VALUES.bassMidCap }),
  Object.freeze({ id: "C3", kind: "C", name: "Mid cap", values: STANDARD_VALUES.bassMidCap }),
  Object.freeze({ id: "RL", kind: "R", name: "Load resistor", values: STANDARD_VALUES.load }),
  Object.freeze({ id: "RV", kind: "pot", name: "Volume pot", knob: "volume", values: STANDARD_VALUES.pot }),
  Object.freeze({ id: "CB", kind: "C", name: "Bright cap", values: STANDARD_VALUES.brightCap }),
  Object.freeze({ id: "RL2", kind: "R", name: "Parallel load", values: STANDARD_VALUES.load }),
  Object.freeze({ id: "RW", kind: "R", name: "Wiper load", values: STANDARD_VALUES.load }),
  Object.freeze({ id: "CM", kind: "C", name: "Miller capacitance", values: STANDARD_VALUES.miller }),
  // Skyliner stack (topology-skyliner.js).
  Object.freeze({ id: "C1B", kind: "C", name: "Series treble cap", values: STANDARD_VALUES.trebleCap }),
  Object.freeze({ id: "CX", kind: "C", name: "Bass pot cap", values: STANDARD_VALUES.bassPotCap }),
  Object.freeze({ id: "RT", kind: "R", name: "Bass tail resistor", values: STANDARD_VALUES.tail }),
  Object.freeze({ id: "CW", kind: "C", name: "Shielded lead", values: STANDARD_VALUES.leadCap }),
  Object.freeze({ id: "RG", kind: "R", name: "Grid stopper", values: STANDARD_VALUES.gridStopper }),
  Object.freeze({ id: "CG", kind: "C", name: "Grid stopper cap", values: STANDARD_VALUES.brightCap }),
  Object.freeze({ id: "CJ", kind: "C", name: "Jazz cap", values: STANDARD_VALUES.jazzCap }),
  Object.freeze({ id: "RJ", kind: "R", name: "Jazz resistor", values: STANDARD_VALUES.jazzResistor }),
  // Top Boost stack (topology-topboost.js).
  Object.freeze({ id: "RM", kind: "R", name: "Mid resistor", values: STANDARD_VALUES.tail }),
  Object.freeze({ id: "RX", kind: "R", name: "Mixing resistor", values: STANDARD_VALUES.load }),
  // 5E3 stack (topology-5e3.js); its bright cap is CB.
  Object.freeze({ id: "RVB", kind: "pot", name: "Bright volume pot", knob: "brightVolume", values: STANDARD_VALUES.pot }),
  Object.freeze({ id: "RVN", kind: "pot", name: "Normal volume pot", knob: "normalVolume", values: STANDARD_VALUES.pot }),
  Object.freeze({ id: "RTN", kind: "pot", name: "Tone pot", knob: "tone", values: STANDARD_VALUES.pot }),
  Object.freeze({ id: "CCB", kind: "C", name: "Bright coupling cap", values: STANDARD_VALUES.bassMidCap }),
  Object.freeze({ id: "CCN", kind: "C", name: "Normal coupling cap", values: STANDARD_VALUES.bassMidCap }),
  Object.freeze({ id: "CT", kind: "C", name: "Tone shunt cap", values: STANDARD_VALUES.jazzCap }),
  Object.freeze({ id: "CJP", kind: "C", name: "Jumper cable", values: STANDARD_VALUES.jumperCable }),
]);

/**
 * Switches on the stack itself (Skyliner: topology-skyliner.js; the 5E3's
 * Normal input and jumper: topology-5e3.js). A preset
 * lists those it has in `switches`, at their stock positions; the config
 * carries only those.
 */
export const STACK_SWITCHES = Object.freeze(["midBoost", "jazz", "pab", "normalInput", "jumper"]);

/**
 * The stack switches the page controls: each one's schematic chip and link
 * key. One not listed stays at its stock position.
 */
export const SWITCH_CONTROLS = Object.freeze({
  midBoost: Object.freeze({ chip: "MB", key: "mb" }),
  jazz: Object.freeze({ chip: "JZ", key: "jz" }),
  pab: Object.freeze({ chip: "PAB", key: "pab" }),
  normalInput: Object.freeze({ chip: "NI", key: "ni" }),
  jumper: Object.freeze({ chip: "JP", key: "jp" }),
});

export function partsFor(presetId) {
  const stock = PRESETS[presetId].parts;
  return PARTS.filter((p) => stock[p.id] !== undefined);
}

/** Every knob, in panel order (the 5E3's Bright Volume, Normal Volume and Tone after the others). */
export const KNOBS = Object.freeze(["treble", "mid", "bass", "volume", "brightVolume", "normalVolume", "tone"]);

/** Each knob's pot (R1, R3, R2, RV, …). */
export const KNOB_PART = Object.freeze(Object.fromEntries(PARTS.filter((p) => p.knob).map((p) => [p.knob, p.id])));

/**
 * Each knob's pot-fraction key, as the engine pairs them (`KNOB_IDS`,
 * `FRACTION_OF` in stack-engine.js), in the order specs list them.
 */
export const KNOB_FRACTIONS = Object.freeze([
  ["treble", "t"], ["bass", "l"], ["mid", "m"], ["volume", "v"],
  ["brightVolume", "vb"], ["normalVolume", "vn"], ["tone", "tn"],
].map((pair) => Object.freeze(pair)));

const knobSets = new Map();

/**
 * The preset's knobs, in panel order: one for each pot it has, so a Mid
 * only with a mid pot (the Top Boost has none) and a Volume only with a
 * volume pot.
 */
export function knobsFor(presetId) {
  let set = knobSets.get(presetId);
  if (!set) {
    const stock = PRESETS[presetId].parts;
    set = Object.freeze(KNOBS.filter((k) => stock[KNOB_PART[k]] !== undefined));
    knobSets.set(presetId, set);
  }
  return set;
}

/**
 * @typedef {Object} LabConfig
 * @property {string} preset
 * @property {Object<string, number|{value:number,taper:string}>} parts
 * @property {"vr"|"pot"} midWiring
 * @property {"cf"|"plate"} source
 * @property {number} [rs]  custom source impedance Ω (some presets have their own: `PRESETS[id].rs`)
 * @property {boolean} bright  bright switch (only meaningful if the preset has CB)
 * @property {boolean} miller  Miller capacitance switch (only if the preset has CM)
 * @property {boolean} [midBoost]  Mid Boost, Rock/Jazz on Jazz, PAB, the 5E3's Normal
 * @property {boolean} [jazz]      input and jumper: the stack's own switches
 * @property {boolean} [pab]       (`STACK_SWITCHES`), present only on a preset that
 * @property {boolean} [normalInput]  has them
 * @property {boolean} [jumper]
 * @property {Object<string, number>} knobs  0..10, one per knob the preset has (`knobsFor`)
 */

const copyPart = (v) => (typeof v === "object" ? { ...v } : v);

export function configFromPreset(id = DEFAULT_PRESET) {
  const p = PRESETS[id] ?? PRESETS[DEFAULT_PRESET];
  return {
    preset: p.id,
    parts: Object.fromEntries(Object.entries(p.parts).map(([k, v]) => [k, copyPart(v)])),
    midWiring: p.midWiring,
    source: p.source,
    ...(p.rs !== undefined && { rs: p.rs }),
    bright: !!p.output.brightOn,
    miller: !!p.output.millerOn,
    ...p.switches,
    knobs: { ...p.knobs },
  };
}

export function cloneConfig(c) {
  return {
    ...c,
    parts: Object.fromEntries(Object.entries(c.parts).map(([k, v]) => [k, copyPart(v)])),
    knobs: { ...c.knobs },
  };
}

export function partValue(config, id) {
  const v = config.parts[id];
  return typeof v === "object" ? v.value : v;
}

export function isModified(config, id) {
  const stock = PRESETS[config.preset].parts[id];
  const cur = config.parts[id];
  if (stock === undefined || cur === undefined) return false;
  if (typeof stock === "object") {
    return !sameValue(stock.value, cur.value) || stock.taper !== cur.taper;
  }
  return !sameValue(stock, cur);
}

export function isWiringModified(config) {
  return config.midWiring !== PRESETS[config.preset].midWiring;
}

/** Whether the preset has a source ahead of its stack (the 5E3's is inside it): an RS chip, `src` and `rs` in links. */
export function hasSource(config) {
  return PRESETS[config.preset].source !== undefined;
}

/** The stack's source impedance; undefined for a preset without a source (the 5E3's is inside its stack). */
export function resolveSourceRS(config) {
  return config.rs ?? SOURCES[config.source]?.RS;
}

export function setSourcePreset(config, sourceId) {
  config.source = sourceId;
  delete config.rs;
}

/** Back to the preset's own source (its type, and its impedance when it has one). */
export function resetSource(config) {
  const preset = PRESETS[config.preset];
  setSourcePreset(config, preset.source);
  if (preset.rs !== undefined) config.rs = preset.rs;
}

export function setSourceResistance(config, ohms) {
  const match = Object.values(SOURCES).find((s) => sameValue(s.RS, ohms));
  if (match) {
    setSourcePreset(config, match.id);
    return;
  }
  config.source = PRESETS[config.preset].source;
  config.rs = ohms;
}

export function isSourceModified(config) {
  const preset = PRESETS[config.preset];
  const sameRs = config.rs === undefined ? preset.rs === undefined : preset.rs !== undefined && sameValue(config.rs, preset.rs);
  return !sameRs || config.source !== preset.source;
}

export function hasBright(config) {
  return !!PRESETS[config.preset].output.bright;
}

export function isBrightModified(config) {
  return hasBright(config) && config.bright !== !!PRESETS[config.preset].output.brightOn;
}

export function hasMiller(config) {
  return !!PRESETS[config.preset].output.miller;
}

export function isMillerModified(config) {
  return hasMiller(config) && config.miller !== !!PRESETS[config.preset].output.millerOn;
}

/** Whether the preset has stack switch `id` (one of `STACK_SWITCHES`). */
export function hasSwitch(config, id) {
  const stock = PRESETS[config.preset].switches;
  return !!stock && Object.hasOwn(stock, id);
}

export function isSwitchModified(config, id) {
  return hasSwitch(config, id) && !!config[id] !== PRESETS[config.preset].switches[id];
}

export function modCount(config) {
  return partsFor(config.preset).filter((p) => isModified(config, p.id)).length
    + (isWiringModified(config) ? 1 : 0)
    + (isSourceModified(config) ? 1 : 0)
    + (isBrightModified(config) ? 1 : 0)
    + (isMillerModified(config) ? 1 : 0)
    + STACK_SWITCHES.filter((id) => isSwitchModified(config, id)).length;
}

function sameValue(a, b) {
  return Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));
}

/** The preset's stack topology ("tmb", "skyliner", "topboost" or "tweed5e3", models/topologies.js). */
export function topologyOf(config) {
  return PRESETS[config.preset].topology;
}

export function topologyOptions(config) {
  const out = PRESETS[config.preset].output;
  if (topologyOf(config) === "topboost") return { miller: !!out.miller && config.miller };
  if (topologyOf(config) === "tweed5e3") {
    // The Bright input, unjumpered, is the topology's default: its options carry no `drive` and no `jumper`.
    const on = (id) => hasSwitch(config, id) && !!config[id];
    const o = { miller: !!out.miller && config.miller };
    if (on("normalInput")) o.drive = "normal";
    if (on("jumper")) o.jumper = true;
    return o;
  }
  if (topologyOf(config) === "skyliner") {
    const on = (id) => hasSwitch(config, id) && !!config[id];
    return {
      midBoost: on("midBoost"), jazz: on("jazz"), pab: on("pab"),
      bright: !!out.bright && config.bright, miller: !!out.miller && config.miller,
    };
  }
  return {
    midWiring: config.midWiring,
    output: out.kind,
    bright: out.kind === "volume" && !!out.bright && config.bright,
    parallelLoad: out.kind === "volume" && !!out.parallelLoad,
    wiperLoad: out.kind === "volume" ? out.wiperLoad : undefined,
    miller: !!out.miller && config.miller,
  };
}

export function topologyKeyFor(config) {
  return topologyKey(topologyOf(config), topologyOptions(config));
}

/** Component values (SI units): every part (pots by value), the fixed parts, and RS (with a source). */
export function resolveValues(config) {
  const values = {};
  for (const [id, v] of Object.entries(config.parts)) values[id] = typeof v === "object" ? v.value : v;
  Object.assign(values, PRESETS[config.preset].fixed);
  const rs = resolveSourceRS(config);
  if (rs !== undefined) values.RS = rs;
  return values;
}

/** Ids the stack reads with this config's switches that `resolveValues` lacks (none for a sound preset). */
export function missingValues(config) {
  const values = resolveValues(config);
  return requiredValues(topologyOf(config), topologyOptions(config)).filter((id) => !(values[id] > 0));
}

/** Each pot's taper by its fraction key, for the knobs' pots the preset has (no m without R3, no v without RV). */
export function resolveTapers(config) {
  const tapers = {};
  for (const [knob, key] of KNOB_FRACTIONS) {
    const pot = config.parts[KNOB_PART[knob]];
    if (pot) tapers[key] = pot.taper;
  }
  return tapers;
}

/** @returns {import('./topologies.js').StackParams} */
export function resolveParams(config) {
  const params = resolveValues(config);
  const tapers = resolveTapers(config);
  for (const [knob, key] of KNOB_FRACTIONS) {
    if (tapers[key]) params[key] = taper(tapers[key], (config.knobs[knob] ?? 10) / 10);
  }
  return params;
}

/**
 * The stack's part of the audio spec (`StackEngine`): structured-cloneable;
 * `values` smooth, `key`, `preset` or taper changes crossfade.
 * @param {LabConfig} config
 * @returns {import('../dsp/stack-engine.js').StackSpec}
 */
export function stackSpec(config) {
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

/**
 * Structured-cloneable spec for the AudioWorklet: the stack's (`stackSpec`)
 * and the amp's snapshot around it (a snapshot change crossfades too).
 * @param {LabConfig} config
 * @param {string} [level]
 * @param {string} [cabId]  defaults to the preset's cab (also for "off" / user IR)
 * @param {{bypass?: boolean, ampBright?: boolean, ampSettings?: Object<string, number>, makeupTrimDb?: number}} [opts]
 *        `ampSettings`: the amp's own knobs (`ampControls`) away from the drive level's positions;
 *        `makeupTrimDb`: playback gain over the snapshot's (or bypass) makeup,
 *        applied by `AmpEngine` per lane; not part of the snapshot or its id
 * @returns {import('../dsp/stack-engine.js').StackSpec & {snapshot: import('../../../src/lab/dsp/snapshot-chain.js').SnapshotSpec, makeupTrimDb: number}}
 */
export function audioSpec(config, level, cabId, { bypass = false, ampBright, ampSettings, makeupTrimDb = 0 } = {}) {
  const id = config.preset;
  return {
    ...stackSpec(config),
    snapshot: bypass ? bypassSpec(id) : snapshotSpec(id, level, cabId, { bright: ampBright, settings: ampSettings }),
    makeupTrimDb,
  };
}

function ampBrightStates(presetId, all) {
  const stock = ampBrightStock(presetId);
  return all && hasAmpBright(presetId) ? [stock, !stock] : [stock];
}

/** Audio specs for a preset at stock across all drive levels (`allSwitches`: include Bright switched). */
export function audioSpecsOf(presetId, { allSwitches = false } = {}) {
  return ampBrightStates(presetId, allSwitches).flatMap((ampBright) =>
    SNAPSHOTS[presetId].levels.map((lv) => audioSpec(configFromPreset(presetId), lv.id, undefined, { ampBright })));
}

/** Specs pre-built by `AmpEngine.prepare`: all drive levels (both Bright states) plus bypass. */
export function prepareSpecsOf(presetId) {
  return [
    ...audioSpecsOf(presetId, { allSwitches: true }),
    audioSpec(configFromPreset(presetId), undefined, undefined, { bypass: true }),
  ];
}

/**
 * Amps also prepared when audio starts, whatever is selected. A first switch to
 * an amp whose stage types the worklet hasn't run yet makes the JIT drop the
 * shared audio path's optimized code and rebuild it over the next few blocks,
 * over budget on a phone. In the worklet the AC30's stages (cathode-biased
 * EL84s, followers) cover the 5E3's (single-ended, cathode-biased 6V6) as
 * well; the phone bench's loading section checks a new amp against this list.
 */
export const WARMUP_PRESETS = Object.freeze(["ac30tb"]);

/** Stock audio specs of every live amp, at every drive level. */
export function allAudioSpecs() {
  return LIVE_PRESETS.flatMap((id) => audioSpecsOf(id));
}

/** Stock specs across all drive levels into each non-default speaker cab (`allSwitches`: include Bright switched). */
export function cabAudioSpecsOf(presetId, { allSwitches = false } = {}) {
  const own = PRESETS[presetId].cab;
  const cabs = Object.keys(CAB_SPECS).filter((id) => id !== own && CAB_SPECS[id].speaker);
  return ampBrightStates(presetId, allSwitches).flatMap((ampBright) => SNAPSHOTS[presetId].levels.flatMap((lv) =>
    cabs.map((cab) => audioSpec(configFromPreset(presetId), lv.id, cab, { ampBright }))));
}

export function familyOf(presetId) {
  return FAMILIES.find((f) => f.presets.includes(presetId));
}

/**
 * Presets in the amp menu (`FAMILIES`), each with its snapshot. Others
 * exist as stacks only (e.g. one being built), out of reach of the page.
 */
export const LIVE_PRESETS = Object.freeze(FAMILIES.flatMap((f) => f.presets));

export function isLivePreset(presetId) {
  return LIVE_PRESETS.includes(presetId);
}

export { PRESETS, SOURCES, MID_WIRINGS, TAPERS };
