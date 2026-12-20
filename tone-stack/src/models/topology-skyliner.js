/**
 * Skyliner tone stack (Dumble Overdrive Special #124 as modified in 1988),
 * with what it drives: the volume pot, the shielded lead and grid stopper to
 * V1B, and V1B's grid load. Registered in topologies.js as "skyliner".
 *
 * Stock switch positions: Mid Boost off (both treble caps in series), Rock,
 * PAB off (both relay contacts closed).
 *
 * Nodes and parts:
 *   in   V1A plate, driven through RS
 *   q    between the treble caps: C1 (in–q), C1B (q–a), bleed RQ to ground
 *   a    treble pot R1, top lug; R1u a–out, R1l out–tb
 *   out  treble wiper = volume pot top lug; RVu out–vol, RVl vol–0
 *   tb   treble pot, bottom lug; relay contact PA to b
 *   n1   slope resistor R4 (in–n1), bass cap C2 (n1–b), mid cap C3 (n1–mw)
 *   b    bass pot R2, top lug; R2u b–bw, R2l bw–bl; CX across b–bl
 *   bw   bass wiper; relay contact PB to b (Rock: the pot is a rheostat)
 *   bl   bass pot, bottom lug; tail RT to ground
 *   mw   mid pot R3 wiper: m·R3 to ground (top lug unconnected)
 *   vol  volume wiper; the shielded lead's CW to ground
 *   g    V1B grid, the output: stopper RG ∥ CG from vol; feedback load
 *        RF0 to ground and RFX (g–x) + CFX (x–0); Miller capacitance CM
 *   x    between RFX and CFX
 *
 * Switches:
 *   midBoost  the 300pF shorted (panel label "Deep"): no node q, C1 from
 *             in to a, RQ from a to ground
 *   jazz      Rock/Jazz on Jazz: PA goes tb–j, with CJ (two 0.01µF in
 *             series) from j to ground; PB goes bw–k, with RJ from k to out
 *   pab       PAB relay energized: both contacts open, so PA and PB are the
 *             22M resistors across them (RPA, RPB). Same netlist: a closed
 *             contact is CONTACT_RESISTANCE (its 22M in parallel changes it
 *             by 5e-8, left out)
 *
 * V1B's grid load: its plate-to-grid feedback resistor R_fb, seen at the
 * grid (Miller theorem), is R_fb / (1 + A) with A its gain from grid to
 * plate. A rises from its unbypassed to its bypassed value across the
 * cathode cap's corner, which RF0 ∥ (RFX + CFX) follows exactly. CM is
 * Cgk + (1 + A)·Cgp at the bypassed gain. Values: `v1bGridLoad`
 * (models/snapshots/ods-124.js).
 *
 * CW, CG and CM form a loop of capacitors (vol–0, vol–g, g–0): the model
 * has one state fewer than capacitors (see dsp/statespace.js).
 *
 * Options: `midBoost`, `jazz`, `pab` (the amp's switches), `bright` (CB
 * from out to vol), `miller` (CM).
 *
 * No DOM access (AudioWorklet-safe).
 */

/** A closed relay or switch contact, in ohms (as a pot's end stop: keeps the matrices regular). */
export const CONTACT_RESISTANCE = 1;

const ELEMENTS = Object.freeze(["R1u", "R1l", "R2u", "R2l", "R3", "R4", "RQ", "RT", "PA", "PB", "RJ",
  "RVu", "RVl", "RG", "RF0", "RFX", "C1", "C1B", "C2", "CX", "C3", "CJ", "CB", "CW", "CG", "CFX", "CM"]);

const VALUES = Object.freeze(["R1", "R2", "R3", "R4", "RQ", "RT", "RPA", "RPB", "RJ", "RV", "RG", "RF0", "RFX",
  "C1", "C1B", "C2", "CX", "C3", "CJ", "CB", "CW", "CG", "CFX", "CM", "RS"]);

function normalize(options = {}) {
  return {
    midBoost: !!options.midBoost,
    jazz: !!options.jazz,
    pab: !!options.pab,
    bright: !!options.bright,
    miller: !!options.miller,
  };
}

function key(o) {
  return `skyliner${o.midBoost ? "+midboost" : ""}${o.jazz ? "+jazz" : ""}${o.pab ? "+pab" : ""}`
    + `${o.bright ? "+bright" : ""}${o.miller ? "+miller" : ""}`;
}

function netlist({ midBoost, jazz, bright, miller }) {
  // The treble caps' input: node q between them, or the pot's top lug once the 300pF is shorted.
  const top = midBoost ? "a" : "q";
  const nodes = ["in", ...(midBoost ? [] : ["q"]), "a", "out", "tb", "n1", "b", "bw", "bl", "mw",
    ...(jazz ? ["j", "k"] : []), "vol", "g", "x"];
  const resistors = [
    { id: "RQ", a: top, b: "0" },
    { id: "R1u", a: "a", b: "out" },
    { id: "R1l", a: "out", b: "tb" },
    { id: "R4", a: "in", b: "n1" },
    { id: "R2u", a: "b", b: "bw" },
    { id: "R2l", a: "bw", b: "bl" },
    { id: "RT", a: "bl", b: "0" },
    { id: "R3", a: "mw", b: "0" },
    ...(jazz
      ? [{ id: "PA", a: "tb", b: "j" }, { id: "PB", a: "bw", b: "k" }, { id: "RJ", a: "k", b: "out" }]
      : [{ id: "PA", a: "tb", b: "b" }, { id: "PB", a: "bw", b: "b" }]),
    { id: "RVu", a: "out", b: "vol" },
    { id: "RVl", a: "vol", b: "0" },
    { id: "RG", a: "vol", b: "g" },
    { id: "RF0", a: "g", b: "0" },
    { id: "RFX", a: "g", b: "x" },
  ];
  // CM last: of the loop CW–CG–CM it is the capacitor that is not a state.
  const capacitors = [
    { id: "C1", a: "in", b: top },
    ...(midBoost ? [] : [{ id: "C1B", a: "q", b: "a" }]),
    { id: "C2", a: "n1", b: "b" },
    { id: "CX", a: "b", b: "bl" },
    { id: "C3", a: "n1", b: "mw" },
    ...(jazz ? [{ id: "CJ", a: "j", b: "0" }] : []),
    ...(bright ? [{ id: "CB", a: "out", b: "vol" }] : []),
    { id: "CW", a: "vol", b: "0" },
    { id: "CG", a: "vol", b: "g" },
    { id: "CFX", a: "x", b: "0" },
    ...(miller ? [{ id: "CM", a: "g", b: "0" }] : []),
  ];
  return { nodes, resistors, capacitors, input: "in", output: "g" };
}

/** Value ids `apply` reads with these options. */
const READ_WHEN = Object.freeze({
  C1B: (o) => !o.midBoost,
  CJ: (o) => o.jazz,
  RJ: (o) => o.jazz,
  RPA: (o) => o.pab,
  RPB: (o) => o.pab,
  CB: (o) => o.bright,
  CM: (o) => o.miller,
});

function required(o) {
  return VALUES.filter((id) => READ_WHEN[id]?.(o) ?? true);
}

/** @param {import('./topologies.js').ToneStackCircuit} s */
function apply(s, p) {
  const r = s.circuit.resistance, c = s.circuit.capacitance, i = s._i, e = s.potEnd;
  r[i.R1u] = (1 - p.t) * p.R1 + e;
  r[i.R1l] = p.t * p.R1 + e;
  r[i.R2u] = (1 - p.l) * p.R2 + e;
  r[i.R2l] = p.l * p.R2 + e;
  r[i.R3] = p.m * p.R3 + e;
  r[i.R4] = p.R4;
  r[i.RQ] = p.RQ;
  r[i.RT] = p.RT;
  r[i.PA] = s.pab ? p.RPA : CONTACT_RESISTANCE;
  r[i.PB] = s.pab ? p.RPB : CONTACT_RESISTANCE;
  if (s.jazz) r[i.RJ] = p.RJ;
  r[i.RVu] = (1 - p.v) * p.RV + e;
  r[i.RVl] = p.v * p.RV + e;
  r[i.RG] = p.RG;
  r[i.RF0] = p.RF0;
  r[i.RFX] = p.RFX;
  c[i.C1] = p.C1;
  if (!s.midBoost) c[i.C1B] = p.C1B;
  c[i.C2] = p.C2;
  c[i.CX] = p.CX;
  c[i.C3] = p.C3;
  if (s.jazz) c[i.CJ] = p.CJ;
  if (s.bright) c[i.CB] = p.CB;
  c[i.CW] = p.CW;
  c[i.CG] = p.CG;
  c[i.CFX] = p.CFX;
  if (s.miller) c[i.CM] = p.CM;
  s.circuit.sourceResistance = p.RS;
}

export const SKYLINER = Object.freeze({
  label: "Skyliner", normalize, key, netlist, required, apply, elements: ELEMENTS, values: VALUES,
});
