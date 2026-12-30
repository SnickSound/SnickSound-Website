/**
 * V1, its coupling cap and the gain control after it, up to V2's grid.
 * Registered in topologies.js as "gain".
 *
 * Nodes and parts (optional ones in brackets):
 *   in  the input u, V1's open-circuit plate voltage (topology-v1.js, with V1 itself)
 *   p   V1's plate: [CP] to ground, CC to c
 *   k   V1's cathode: [CK]
 *   c   after the coupling cap: [RB] to ground, the peaker to t
 *   t   the pot's top: [RPAR] and [CT] to ground, RU and the bright branch to w
 *   s   inside the bright branch, only with its series resistor
 *   w   the wiper: RL, [RSH] and [CD] to ground
 *   g   V2's grid, only with a grid stopper RG
 *   The output is g, or w without a stopper; [CM] from it to ground.
 *
 * Options, each a branch in or out of the netlist:
 *   cathodeCap CK, plateCap CP, bleed RB, potLoad RPAR, topCap CT,
 *   wiperLoad RSH, dullCap CD, stopper RG, miller CM
 *   peaker: "rc" (RPK ∥ CPK), "r" (RPK alone), "c" (CPK alone) or "off" (c and t are
 *     one node). CPK alone with no bleed is in series with CC, nothing else between
 *     them: one capacitor, "CC", from p to t, and no node c
 *   bright, across the pot's upper section: "off", "cap" (CB),
 *     "series" (CB with RBS in series), "parallel" (CB ∥ RBP) or "resistor"
 *     (RBP alone)
 *
 * Values: the parts above, RGP (the gain pot, fraction `gain` from ground to
 * the wiper), and V1's.
 *
 * Capacitor loops: CP, CC, CPK and CT close one; CB, CD, CM and CT others.
 *
 * No DOM access (AudioWorklet-safe).
 */

import { V1_RESISTORS, V1_TRANSCONDUCTANCES, applyV1 } from "./topology-v1.js";

/**
 * Its own warm-up for a branch or preset switch (NetworkEngine). The slowest
 * mode is the coupling cap into the peaker and the pot: 35 ms stock on the
 * JCM800, and at 100 nF, the largest offered, 155 ms there and 207 ms on the
 * Plexi, with its 1M peaker. Five of the longest of them or more, replayed at about ten blocks'
 * worth per block, from the block after the load, which is heavy by itself.
 */
export const WARMUP = Object.freeze({ prerollMs: 1010, warmupMs: 103, afterLoad: true });

export const PEAKER_MODES = Object.freeze(["rc", "r", "c", "off"]);
const hasPeakerR = (mode) => mode === "rc" || mode === "r";
const hasPeakerC = (mode) => mode === "rc" || mode === "c";
/** CC and CPK as one. */
const seriesCaps = (o) => o.peaker === "c" && !o.bleed;
export const BRIGHT_MODES = Object.freeze(["off", "cap", "series", "parallel", "resistor"]);
/** The bright modes with the cap in. */
const hasBrightCap = (mode) => mode !== "off" && mode !== "resistor";
/** The bright modes with a resistor from the pot's top to its wiper. */
const hasBrightShunt = (mode) => mode === "parallel" || mode === "resistor";

/** The on/off branches: each option and the part it puts in. */
export const BRANCHES = Object.freeze({
  cathodeCap: "CK", plateCap: "CP", bleed: "RB", potLoad: "RPAR", topCap: "CT",
  wiperLoad: "RSH", dullCap: "CD", stopper: "RG", miller: "CM",
});
const BRANCH_IDS = Object.freeze(Object.keys(BRANCHES));

const ELEMENTS = Object.freeze(["RP", "rp", "RK", "RB", "RPK", "RPAR", "RU", "RL", "RBS", "RBP", "RSH", "RG",
  "CK", "CP", "CC", "CPK", "CT", "CB", "CD", "CM", "G", "GK"]);

const VALUES = Object.freeze(["RP", "RK", "CK", "CP", "MU1", "RP1", "CC", "RB", "RPK", "CPK", "RGP", "RPAR", "CT",
  "CB", "RBS", "RBP", "RSH", "CD", "RG", "CM"]);

function oneOf(modes, value, what) {
  if (!modes.includes(value)) throw new RangeError(`Unknown ${what} "${value}"`);
  return value;
}

function normalize(options = {}) {
  const o = {
    peaker: oneOf(PEAKER_MODES, options.peaker ?? "off", "peaker"),
    bright: oneOf(BRIGHT_MODES, options.bright ?? "off", "bright mode"),
  };
  for (const id of BRANCH_IDS) o[id] = !!options[id];
  return o;
}

function key(o) {
  return `gain/peaker-${o.peaker}/bright-${o.bright}${BRANCH_IDS.filter((id) => o[id]).map((id) => `+${id}`).join("")}`;
}

function netlist(o) {
  const t = o.peaker === "off" ? "c" : "t", output = o.stopper ? "g" : "w", one = seriesCaps(o);
  const nodes = ["in", "p", "k", ...(one ? [] : ["c"]), ...(t === "t" ? ["t"] : []), ...(o.bright === "series" ? ["s"] : []), "w", ...(o.stopper ? ["g"] : [])];
  const resistors = [
    ...V1_RESISTORS,
    ...(o.bleed ? [{ id: "RB", a: "c", b: "0" }] : []),
    ...(hasPeakerR(o.peaker) ? [{ id: "RPK", a: "c", b: "t" }] : []),
    ...(o.potLoad ? [{ id: "RPAR", a: t, b: "0" }] : []),
    { id: "RU", a: t, b: "w" },
    { id: "RL", a: "w", b: "0" },
    ...(o.bright === "series" ? [{ id: "RBS", a: "s", b: "w" }] : []),
    ...(hasBrightShunt(o.bright) ? [{ id: "RBP", a: t, b: "w" }] : []),
    ...(o.wiperLoad ? [{ id: "RSH", a: "w", b: "0" }] : []),
    ...(o.stopper ? [{ id: "RG", a: "w", b: "g" }] : []),
  ];
  const capacitors = [
    ...(o.cathodeCap ? [{ id: "CK", a: "k", b: "0" }] : []),
    { id: "CC", a: "p", b: one ? t : "c" },
    ...(hasPeakerC(o.peaker) && !one ? [{ id: "CPK", a: "c", b: "t" }] : []),
    ...(hasBrightCap(o.bright) ? [{ id: "CB", a: t, b: o.bright === "series" ? "s" : "w" }] : []),
    ...(o.plateCap ? [{ id: "CP", a: "p", b: "0" }] : []),
    ...(o.topCap ? [{ id: "CT", a: t, b: "0" }] : []),
    ...(o.dullCap ? [{ id: "CD", a: "w", b: "0" }] : []),
    ...(o.miller ? [{ id: "CM", a: output, b: "0" }] : []),
  ];
  return { nodes, resistors, capacitors, transconductances: V1_TRANSCONDUCTANCES, input: "in", output };
}

function required(o) {
  return [
    "RP", "RK", "MU1", "RP1", "CC", "RGP",
    ...(hasPeakerR(o.peaker) ? ["RPK"] : []),
    ...(hasPeakerC(o.peaker) ? ["CPK"] : []),
    ...(hasBrightCap(o.bright) ? ["CB"] : []),
    ...(o.bright === "series" ? ["RBS"] : []),
    ...(hasBrightShunt(o.bright) ? ["RBP"] : []),
    ...BRANCH_IDS.filter((id) => o[id]).map((id) => BRANCHES[id]),
  ];
}

/** @param {import('./topologies.js').GainCircuit} s */
function apply(s, p) {
  const r = s.circuit.resistance, c = s.circuit.capacitance, i = s._i, e = s.potEnd;
  applyV1(s, p);
  if (s.cathodeCap) c[i.CK] = p.CK;
  if (s.plateCap) c[i.CP] = p.CP;
  const one = seriesCaps(s);
  c[i.CC] = one ? (p.CC * p.CPK) / (p.CC + p.CPK) : p.CC;
  if (s.bleed) r[i.RB] = p.RB;
  if (hasPeakerR(s.peaker)) r[i.RPK] = p.RPK;
  if (hasPeakerC(s.peaker) && !one) c[i.CPK] = p.CPK;
  if (s.potLoad) r[i.RPAR] = p.RPAR;
  if (s.topCap) c[i.CT] = p.CT;
  r[i.RU] = (1 - p.gain) * p.RGP + e;
  r[i.RL] = p.gain * p.RGP + e;
  if (hasBrightCap(s.bright)) c[i.CB] = p.CB;
  if (s.bright === "series") r[i.RBS] = p.RBS;
  if (hasBrightShunt(s.bright)) r[i.RBP] = p.RBP;
  if (s.wiperLoad) r[i.RSH] = p.RSH;
  if (s.dullCap) c[i.CD] = p.CD;
  if (s.stopper) r[i.RG] = p.RG;
  if (s.miller) c[i.CM] = p.CM;
}

export const GAIN = Object.freeze({
  label: "Gain control", normalize, key, netlist, required, apply, elements: ELEMENTS, values: VALUES, warmup: WARMUP,
});
