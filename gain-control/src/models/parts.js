/**
 * The editable parts: each one's name, offered values and limits, whether it
 * is in the circuit, and how it compares with the preset.
 *
 * A part belongs to an on/off branch (`branch`), to a mode of the peaker or
 * the bright branch (`modes`), or is always in the circuit. One left out keeps
 * its value, for when it goes back in. One with `topology` is only that one's.
 */

import { PRESETS, SPARE_PARTS } from "./presets.js";
import { LIMITS } from "../../../src/lab/models/units.js";

/** V1's supply: a part of the preset, not of the network. */
export const B_PLUS = "BPLUS";

const limits = (min, max) => Object.freeze({ min, max });
/**
 * V1's three, inside the range its operating point is checked over. CC ends
 * where the warm-up does (`WARMUP` in topology-gain.js).
 */
const V1_LIMITS = Object.freeze({ RP: limits(10e3, 1e6), RK: limits(100, 100e3), [B_PLUS]: limits(100, 500) });
const CC_LIMITS = limits(100e-12, 100e-9), CK_LIMITS = limits(1e-9, 100e-6);
/** The tone stack's bass and mid caps, up to where the same warm-up still settles them. */
const STACK_C_LIMITS = limits(100e-12, 330e-9);

const part = (id, kind, name, values, more) => Object.freeze({ id, kind, name, values: Object.freeze(values), limits: LIMITS[kind === "pot" ? "POT" : kind], ...more });
const inMode = (option, ...modes) => Object.freeze({ option, modes: Object.freeze(modes) });
const GAIN = "gain", STACK = "stack";

/** kind: "R", "C", "pot" (value and taper) or "V" (volts). In signal order. Each `name` has its schematic chip's word in it. */
export const PARTS = Object.freeze([
  part(B_PLUS, "V", "V1 supply", [200, 225, 250, 280, 300, 325, 350, 375, 400, 425, 450], { limits: V1_LIMITS[B_PLUS] }),
  part("RP", "R", "Plate resistor", [47e3, 68e3, 82e3, 100e3, 120e3, 150e3, 180e3, 220e3, 270e3, 330e3, 470e3], { limits: V1_LIMITS.RP }),
  part("CP", "C", "Plate cap", [47e-12, 100e-12, 150e-12, 220e-12, 330e-12, 470e-12, 680e-12, 1e-9], { topology: GAIN, branch: "plateCap" }),
  part("RK", "R", "Cathode resistor", [470, 680, 820, 1e3, 1.2e3, 1.5e3, 1.8e3, 2.2e3, 2.7e3, 3.3e3, 4.7e3, 10e3], { limits: V1_LIMITS.RK }),
  part("CK", "C", "Bypass cap", [0.1e-6, 0.22e-6, 0.47e-6, 0.68e-6, 1e-6, 2.2e-6, 4.7e-6, 10e-6, 22e-6, 25e-6], { branch: "cathodeCap", limits: CK_LIMITS }),
  part("CK2", "C", "Bass Shift cap", [1e-6, 2.2e-6, 4.7e-6, 10e-6, 15e-6, 22e-6, 47e-6], { topology: STACK, limits: CK_LIMITS }),
  part("RK2", "R", "Bass Shift resistor", [1e3, 2.2e3, 4.7e3, 10e3, 15e3, 22e3, 47e3, 100e3], { topology: STACK }),
  part("C1", "C", "Treble cap", [47e-12, 100e-12, 120e-12, 250e-12, 330e-12, 500e-12, 750e-12, 1e-9], { topology: STACK }),
  part("CTS", "C", "Treble Shift cap", [100e-12, 250e-12, 330e-12, 500e-12, 750e-12, 1e-9, 1.5e-9, 2.2e-9], { topology: STACK }),
  part("RTS", "R", "Treble Shift resistor", [1e6, 2.2e6, 4.7e6, 10e6], { topology: STACK }),
  part("R4", "R", "Slope resistor", [33e3, 47e3, 56e3, 68e3, 100e3, 120e3, 150e3, 220e3], { topology: STACK }),
  part("C2", "C", "Bass cap", [10e-9, 22e-9, 47e-9, 68e-9, 100e-9, 150e-9, 220e-9], { topology: STACK, limits: STACK_C_LIMITS }),
  part("C3", "C", "Mid cap", [10e-9, 22e-9, 33e-9, 47e-9, 68e-9, 100e-9], { topology: STACK, limits: STACK_C_LIMITS }),
  part("R1", "pot", "Treble pot", [100e3, 220e3, 250e3, 500e3, 1e6], { topology: STACK }),
  part("R2", "pot", "Bass pot", [100e3, 250e3, 500e3, 1e6], { topology: STACK }),
  part("R3", "pot", "Middle pot", [5e3, 10e3, 20e3, 25e3, 50e3], { topology: STACK }),
  part("RSV", "R", "Series resistor", [47e3, 68e3, 100e3, 150e3, 220e3, 470e3], { topology: STACK, branch: "volumeFeed" }),
  part("CC", "C", "Coupling cap", [100e-12, 220e-12, 470e-12, 1e-9, 2.2e-9, 4.7e-9, 6.8e-9, 10e-9, 15e-9, 20e-9, 22e-9, 33e-9, 47e-9, 68e-9, 100e-9], { topology: GAIN, limits: CC_LIMITS }),
  part("RB", "R", "Bleed resistor", [470e3, 680e3, 820e3, 1e6, 1.5e6, 2.2e6, 3.3e6, 4.7e6], { topology: GAIN, branch: "bleed" }),
  part("RPK", "R", "Peaker resistor", [100e3, 150e3, 220e3, 330e3, 470e3, 680e3, 1e6, 2.2e6], { topology: GAIN, mode: inMode("peaker", "rc", "r") }),
  part("CPK", "C", "Peaker cap", [100e-12, 220e-12, 330e-12, 470e-12, 680e-12, 1e-9, 2e-9, 2.2e-9, 4.7e-9, 10e-9], { topology: GAIN, mode: inMode("peaker", "rc", "c") }),
  part("RPAR", "R", "Load resistor", [100e3, 220e3, 330e3, 470e3, 680e3, 1e6, 2.2e6], { topology: GAIN, branch: "potLoad" }),
  part("CT", "C", "Top cap", [22e-12, 47e-12, 100e-12, 150e-12, 220e-12, 330e-12, 470e-12, 1e-9], { topology: GAIN, branch: "topCap" }),
  part("RGP", "pot", "Gain pot", [100e3, 220e3, 250e3, 500e3, 1e6, 2e6], { names: Object.freeze({ [STACK]: "Volume 1 pot" }) }),
  part("CB", "C", "Bright cap", [47e-12, 100e-12, 120e-12, 220e-12, 330e-12, 470e-12, 680e-12, 1e-9, 2.2e-9, 4.7e-9], { mode: inMode("bright", "cap", "series", "parallel") }),
  part("RBS", "R", "Bright series resistor", [10e3, 22e3, 47e3, 100e3, 150e3, 220e3, 330e3, 470e3], { topology: GAIN, mode: inMode("bright", "series") }),
  part("RBP", "R", "Bright parallel resistor", [100e3, 220e3, 330e3, 470e3, 680e3, 1e6, 2.2e6, 4.7e6], { topology: GAIN, mode: inMode("bright", "parallel", "resistor") }),
  part("RSH", "R", "Shunt resistor", [47e3, 100e3, 220e3, 330e3, 470e3, 680e3, 1e6], { topology: GAIN, branch: "wiperLoad" }),
  part("CD", "C", "Dull cap", [22e-12, 47e-12, 100e-12, 150e-12, 220e-12, 330e-12, 470e-12, 1e-9], { topology: GAIN, branch: "dullCap" }),
  part("RG", "R", "Grid stopper", [10e3, 22e3, 33e3, 47e3, 68e3, 100e3, 220e3, 330e3, 470e3, 1e6], { topology: GAIN, branch: "stopper" }),
  part("CM", "C", "Miller capacitance", [10e-12, 20e-12, 47e-12, 68e-12, 100e-12, 110e-12, 130e-12, 150e-12, 220e-12, 330e-12], { branch: "miller" }),
]);

const BY_ID = new Map(PARTS.map((p) => [p.id, p]));

/** The chips that set a mode rather than a value, each with its config key. */
export const MODE_CHIPS = Object.freeze({ PK: "peaker", BR: "bright" });

export const partOf = (id) => BY_ID.get(id);
/** A part's name on a topology's circuit. */
export const partName = (topology, id) => partOf(id).names?.[topology] ?? partOf(id).name;

const topologyOf = (config) => PRESETS[config.preset].topology;
/** Whether a circuit has a place for a part, in or out. */
export const hasPart = (config, id) => [undefined, topologyOf(config)].includes(partOf(id).topology);
/** The parts a circuit has a place for. */
export const partsOf = (config) => PARTS.filter(({ id }) => hasPart(config, id));
/** And its mode chips. */
export const modeChipsOf = (config) => (topologyOf(config) === GAIN ? Object.entries(MODE_CHIPS) : []);

const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));
export const samePart = (a, b) => (typeof a === "object" ? near(a.value, b.value) && a.taper === b.taper : near(a, b));

/** A part's value: a number, or a pot's { value, taper }. */
export const partValue = (config, id) => (id === B_PLUS ? config.bPlus : config.parts[id]);

/** A part's default: the preset's own value, or the starting one of a part it doesn't have. */
export function stockValue(config, id) {
  const p = PRESETS[config.preset];
  return id === B_PLUS ? p.bPlus : config.defaults[id] ?? p.parts[id] ?? SPARE_PARTS[id];
}

export function inCircuit(config, id) {
  const { branch, mode } = partOf(id);
  if (!hasPart(config, id)) return false;
  if (branch) return config.branches[branch];
  return mode ? mode.modes.includes(config[mode.option]) : true;
}

const stockBranch = (config, branch) => PRESETS[config.preset].branches.includes(branch);

/** Sets a part's value (a pot's keeps its taper); one in a branch goes in the circuit. */
export function setPart(config, id, value) {
  const { kind, branch } = partOf(id);
  if (id === B_PLUS) config.bPlus = value;
  else if (kind === "pot") config.parts[id].value = value;
  else config.parts[id] = value;
  if (branch) config.branches[branch] = true;
}

export function removePart(config, id) {
  config.branches[partOf(id).branch] = false;
}

/** Back to the preset: the value, and the branch in or out. */
export function resetPart(config, id) {
  const stock = stockValue(config, id), { branch } = partOf(id);
  if (id === B_PLUS) config.bPlus = stock;
  else config.parts[id] = typeof stock === "object" ? { ...stock } : stock;
  if (branch) config.branches[branch] = stockBranch(config, branch);
}

/** Whether a part differs from the preset: in or out, or its value while it is in. */
export function isPartModified(config, id) {
  const { branch } = partOf(id), on = inCircuit(config, id);
  if (branch && on !== stockBranch(config, branch)) return true;
  return on && !samePart(partValue(config, id), stockValue(config, id));
}

export const isModeModified = (config, chip) => config[MODE_CHIPS[chip]] !== PRESETS[config.preset][MODE_CHIPS[chip]];

/** How many of the schematic's chips differ from the preset. */
export function modCount(config) {
  return partsOf(config).filter((p) => isPartModified(config, p.id)).length + modeChipsOf(config).filter(([c]) => isModeModified(config, c)).length;
}

/** The same network at the same knob positions: the same curve. */
export function sameNetwork(a, b) {
  return a.preset === b.preset && differences(a, b).size === 0;
}

/**
 * What differs on `config` from `other`: part and mode chip ids, its knobs' and
 * switches' (`config.js`), and "bright" for that switch, which counts only with a cap to switch.
 * @returns {Set<string>}
 */
export function differences(config, other) {
  const out = new Set();
  for (const { id } of partsOf(config)) {
    const on = inCircuit(config, id);
    if (on !== inCircuit(other, id) || (on && !samePart(partValue(config, id), partValue(other, id)))) out.add(id);
  }
  for (const [chip, key] of modeChipsOf(config)) if (config[key] !== other[key]) out.add(chip);
  for (const [knob, v] of Object.entries(config.knobs)) if (!near(v, other.knobs[knob] ?? NaN)) out.add(knob);
  for (const [id, on] of Object.entries(config.switches)) if (on !== other.switches[id]) out.add(id);
  if (hasBrightSwitch(config) && (!hasBrightSwitch(other) || config.brightOn !== other.brightOn)) out.add("bright");
  return out;
}

/** The front panel has a Bright switch when there is a cap for it to switch. */
export const hasBrightSwitch = (config) => inCircuit(config, "CB");
