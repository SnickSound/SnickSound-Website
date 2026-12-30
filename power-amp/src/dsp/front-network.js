/**
 * What the shared engine runs ahead of the stage (AudioWorklet-safe): Tone Stack Lab's circuits, Gain Control
 * Lab's tone stack with the next tube's grid on it, and a plain wire for an amp whose whole circuit is the
 * stage's (models/single-circuit.js).
 */

import { GAIN_CONTROL } from "../../../gain-control/src/dsp/gain-engine.js";
import { NetworkCircuit } from "../../../src/lab/models/network-circuit.js";
import { TONE_STACK } from "../../../tone-stack/src/dsp/stack-engine.js";

export const WIRE = "wire";
/** Gain Control Lab's topology for a tone stack that is the gain control: the Mark IIC+'s. */
const GAIN_STACK = "stack";
const OPEN = 1e9;
const NONE = Object.freeze([]);
const DEF = Object.freeze({
  normalize: () => ({}), key: () => WIRE, elements: Object.freeze(["RL"]), values: NONE,
  netlist: () => ({ nodes: ["in"], resistors: [{ id: "RL", a: "in", b: "0" }], capacitors: NONE, input: "in", output: "in" }),
  apply: (stack) => { stack.circuit.resistance[0] = OPEN; },
});

const LABS = [TONE_STACK, GAIN_CONTROL];
/** Every knob of either lab's, with its pot's fraction: one they share has the same name in both. */
const POTS = new Map(LABS.flatMap(({ knobs, fractions }) => knobs.map((knob, i) => [knob, fractions[i]])));
const longest = (key) => Math.max(...LABS.map((lab) => lab.longestWarmup[key]));

function create(topology, options) {
  if (topology === WIRE) return new NetworkCircuit(WIRE, DEF);
  return (topology === GAIN_STACK ? GAIN_CONTROL : TONE_STACK).create(topology, options);
}

/** @type {import("../../../src/lab/dsp/network-engine.js").Network} */
export const FRONT_NETWORK = Object.freeze({
  knobs: Object.freeze([...POTS.keys()]), fractions: Object.freeze([...POTS.values()]),
  values: Object.freeze([...new Set(LABS.flatMap((lab) => lab.values))]),
  longestWarmup: Object.freeze({ prerollMs: longest("prerollMs"), warmupMs: longest("warmupMs") }),
  Model: GAIN_CONTROL.Model,   // the plain one, for a spec without a `gridLoad`
  create,
});
