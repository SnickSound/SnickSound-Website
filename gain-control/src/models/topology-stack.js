/**
 * V1 straight into a tone stack and its volume pot, up to V2's grid: the Mark
 * IIC+, whose whole Treble, Bass, Middle and Volume 1 is its gain control.
 * Registered in topologies.js as "stack".
 *
 * The stack is Tone Stack Lab's TMB, taken from its own netlist: "vr" middle, a
 * volume pot whose wiper drives the grid directly. Its parts keep their names:
 *   R1 treble pot, R2 bass pot, R3 mid pot, R4 slope resistor,
 *   C1 treble cap, C2 bass cap, C3 mid cap, CB bright cap, CM Miller capacitance.
 * Its input is V1's plate, with no coupling cap: its own three block the DC. The
 * volume pot is the lab's RGP, fraction `gain`, as on the other circuits.
 *
 * Added to it (optional ones in brackets):
 *   p    V1's plate: CTS to ts, and RTS from there to a, the treble cap's other
 *        side. Treble Shift shorts RTS: CTS is then across C1
 *   k    V1's cathode: RK, [CK], and CK2 to ks, RK2 from there to ground. Bass
 *        Shift shorts RK2: CK2 is then across RK
 *   top  the volume pot's top, only with RSV between it and the treble wiper
 *
 * Options, each in or out of the netlist: trebleShift and bassShift (a closed one
 * takes its resistor out), bright (CB), cathodeCap (CK), volumeFeed (RSV), miller (CM).
 *
 * No DOM access (AudioWorklet-safe).
 */

import { ToneStackCircuit } from "../../../tone-stack/src/models/topologies.js";
import { V1_ELEMENTS, V1_RESISTORS, V1_TRANSCONDUCTANCES, V1_VALUES, applyV1 } from "./topology-v1.js";
import { WARMUP } from "./topology-gain.js";

/** The front panel's switches between V1 and V2, besides Bright: each option, and the resistor it shorts. */
export const SHIFTS = Object.freeze({ trebleShift: "RTS", bassShift: "RK2" });
/** The on/off branches: each option and the part it puts in. */
export const STACK_BRANCHES = Object.freeze({ cathodeCap: "CK", volumeFeed: "RSV", miller: "CM" });

const FLAGS = Object.freeze([...Object.keys(SHIFTS), "bright", ...Object.keys(STACK_BRANCHES)]);

const ELEMENTS = Object.freeze([...V1_ELEMENTS, "RK2", "RTS", "RSV", "CK", "CK2", "CTS"]);
const VALUES = Object.freeze([...V1_VALUES, "CK", "CK2", "RK2", "R1", "R2", "R3", "R4", "C1", "C2", "C3", "CTS", "RTS", "RSV", "RGP", "CB", "CM"]);

const normalize = (options = {}) => Object.fromEntries(FLAGS.map((id) => [id, !!options[id]]));
const key = (o) => `stack${FLAGS.filter((id) => o[id]).map((id) => `+${id}`).join("")}`;

/** Tone Stack Lab's circuit for these options, `potEndResistance` its pots' end stops. */
const toneStack = ({ bright, miller }, potEndResistance) => new ToneStackCircuit("tmb", {
  midWiring: "vr", output: "volume", wiperLoad: "grid", bright, miller, potEndResistance,
});

function netlist(o) {
  const { circuit } = toneStack(o);
  const nameOf = (i) => (i === 0 ? "0" : i === circuit.input ? "p" : circuit.nodeNames[i - 1]);
  // With RSV, what hangs on the treble wiper but the treble pot itself moves behind it.
  const behindFeed = (id) => o.volumeFeed && (id === "RVu" || id === "CB");
  const stack = (ids, from, to) => ids.map((id, i) => ({ id, a: behindFeed(id) ? "top" : nameOf(from[i]), b: nameOf(to[i]) }));
  const nodes = ["in", "p", "k", ...(o.bassShift ? [] : ["ks"]), ...(o.trebleShift ? [] : ["ts"]),
    ...circuit.nodeNames.filter((n, i) => i + 1 !== circuit.input), ...(o.volumeFeed ? ["top"] : [])];
  const resistors = [
    ...V1_RESISTORS,
    ...(o.bassShift ? [] : [{ id: "RK2", a: "ks", b: "0" }]),
    ...(o.trebleShift ? [] : [{ id: "RTS", a: "ts", b: "a" }]),
    ...(o.volumeFeed ? [{ id: "RSV", a: "out", b: "top" }] : []),
    ...stack(circuit.resistorIds, circuit.resistorA, circuit.resistorB),
  ];
  const capacitors = [
    ...(o.cathodeCap ? [{ id: "CK", a: "k", b: "0" }] : []),
    { id: "CK2", a: "k", b: o.bassShift ? "0" : "ks" },
    { id: "CTS", a: "p", b: o.trebleShift ? "a" : "ts" },
    ...stack(circuit.capacitorIds, circuit.capacitorA, circuit.capacitorB),
  ];
  return { nodes, resistors, capacitors, transconductances: V1_TRANSCONDUCTANCES, input: "in", output: nameOf(circuit.output) };
}

function required(o) {
  return [
    ...V1_VALUES, "CK2", "CTS", "R1", "R2", "R3", "R4", "C1", "C2", "C3", "RGP",
    ...(o.bright ? ["CB"] : []),
    ...Object.entries(SHIFTS).filter(([id]) => !o[id]).map(([, part]) => part),
    ...Object.entries(STACK_BRANCHES).filter(([id]) => o[id]).map(([, part]) => part),
  ];
}

/** The stack `s` is built on, the parameters it takes, and each of its elements' slots in `s`. */
function innerStack(s) {
  const stack = toneStack(s, s.potEnd), { slot } = s.circuit, at = (ids) => ids.map((id) => slot.get(id).i);
  return { stack, params: { RS: 1 }, r: at(stack.circuit.resistorIds), c: at(stack.circuit.capacitorIds) };
}

/** @param {import('./topologies.js').GainCircuit} s */
function apply(s, p) {
  const r = s.circuit.resistance, c = s.circuit.capacitance, i = s._i, inner = (s._inner ??= innerStack(s)), q = inner.params;
  applyV1(s, p);
  q.R1 = p.R1; q.R2 = p.R2; q.R3 = p.R3; q.R4 = p.R4; q.C1 = p.C1; q.C2 = p.C2; q.C3 = p.C3;
  q.RV = p.RGP; q.CB = p.CB; q.CM = p.CM;
  q.t = p.t; q.l = p.l; q.m = p.m; q.v = p.gain;
  inner.stack.apply(q);
  const from = inner.stack.circuit;
  for (let j = 0; j < inner.r.length; j++) r[inner.r[j]] = from.resistance[j];
  for (let j = 0; j < inner.c.length; j++) c[inner.c[j]] = from.capacitance[j];
  c[i.CK2] = p.CK2;
  c[i.CTS] = p.CTS;
  if (s.cathodeCap) c[i.CK] = p.CK;
  if (!s.bassShift) r[i.RK2] = p.RK2;
  if (!s.trebleShift) r[i.RTS] = p.RTS;
  if (s.volumeFeed) r[i.RSV] = p.RSV;
}

export const STACK = Object.freeze({
  label: "Tone stack and volume", normalize, key, netlist, required, apply, elements: ELEMENTS, values: VALUES, warmup: WARMUP,
});
