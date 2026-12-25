/**
 * What the shared engine runs ahead of the stage (AudioWorklet-safe): Tone Stack Lab's circuits, and a plain
 * wire for an amp whose whole circuit is the stage's (models/single-circuit.js).
 */

import { NetworkCircuit } from "../../../src/lab/models/network-circuit.js";
import { TONE_STACK } from "../../../tone-stack/src/dsp/stack-engine.js";

export const WIRE = "wire";
const OPEN = 1e9;
const NONE = Object.freeze([]);
const DEF = Object.freeze({
  normalize: () => ({}), key: () => WIRE, elements: Object.freeze(["RL"]), values: NONE,
  netlist: () => ({ nodes: ["in"], resistors: [{ id: "RL", a: "in", b: "0" }], capacitors: NONE, input: "in", output: "in" }),
  apply: (stack) => { stack.circuit.resistance[0] = OPEN; },
});

/** @type {import("../../../src/lab/dsp/network-engine.js").Network} */
export const FRONT_NETWORK = Object.freeze({
  ...TONE_STACK, create: (topology, options) => (topology === WIRE ? new NetworkCircuit(WIRE, DEF) : TONE_STACK.create(topology, options)),
});
