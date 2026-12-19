/**
 * Top Boost tone stack (Vox AC30/6, JMI drawing OS/010 issue 3, 1965), with
 * what it drives: its mixing resistor into the phase inverter's grid (OS/065
 * issue 4). Registered in topologies.js as "topboost".
 *
 * Nodes and parts:
 *   in   the cathode follower's cathode, driven through RS
 *   a    treble pot R1, top lug: C1 (in–a); R1u a–out, R1l out–z
 *   out  treble wiper (point B)
 *   z    treble pot's bottom lug = bass pot's top lug; C2 (m–z)
 *   m    R4 (in–m), C2 and C3
 *   w    bass wiper: C3 (m–w); R2u z–w, R2l w–0; RM to ground in the mid
 *        control's place
 *   g    the phase inverter's grid, the output: RX (out–g, this channel's
 *        mixing resistor); RL to ground, the grid's bootstrapped 1M in
 *        parallel with the Normal channel's mixing resistor (its volume at
 *        0); the grid's Miller capacitance CM
 *
 * The coupling cap between the mixing resistors and the grid (C5, 0.047µF)
 * is left out: with the grid's 1.91M its corner is under 2 Hz.
 *
 * Pot sense: treble 10 puts the wiper at the 50pF lug (t measured from z,
 * as on the TMB stack). Bass 10 puts the wiper at the grounded lug: the
 * taper's share l is the section z–w. Reversed, the 10K across the lower
 * section would short the bass at 0, and the knob would cut bass as it
 * turns up.
 *
 * No capacitor loop: 4 states, 3 with Miller off.
 *
 * Options: `miller` (CM).
 *
 * No DOM access (AudioWorklet-safe).
 */

const ELEMENTS = Object.freeze(["R1u", "R1l", "R4", "R2u", "R2l", "RM", "RX", "RL", "C1", "C2", "C3", "CM"]);

const VALUES = Object.freeze(["R1", "R2", "R4", "RM", "RX", "RL", "C1", "C2", "C3", "CM", "RS"]);

function normalize(options = {}) {
  return { miller: !!options.miller };
}

function key(o) {
  return `topboost${o.miller ? "+miller" : ""}`;
}

function netlist({ miller }) {
  const nodes = ["in", "a", "out", "z", "m", "w", "g"];
  const resistors = [
    { id: "R1u", a: "a", b: "out" },
    { id: "R1l", a: "out", b: "z" },
    { id: "R4", a: "in", b: "m" },
    { id: "R2u", a: "z", b: "w" },
    { id: "R2l", a: "w", b: "0" },
    { id: "RM", a: "w", b: "0" },
    { id: "RX", a: "out", b: "g" },
    { id: "RL", a: "g", b: "0" },
  ];
  const capacitors = [
    { id: "C1", a: "in", b: "a" },
    { id: "C2", a: "m", b: "z" },
    { id: "C3", a: "m", b: "w" },
    ...(miller ? [{ id: "CM", a: "g", b: "0" }] : []),
  ];
  return { nodes, resistors, capacitors, input: "in", output: "g" };
}

function required(o) {
  return VALUES.filter((id) => id !== "CM" || o.miller);
}

/** @param {import('./topologies.js').ToneStackCircuit} s */
function apply(s, p) {
  const r = s.circuit.resistance, c = s.circuit.capacitance, i = s._i, e = s.potEnd;
  r[i.R1u] = (1 - p.t) * p.R1 + e;
  r[i.R1l] = p.t * p.R1 + e;
  r[i.R4] = p.R4;
  r[i.R2u] = p.l * p.R2 + e;
  r[i.R2l] = (1 - p.l) * p.R2 + e;
  r[i.RM] = p.RM;
  r[i.RX] = p.RX;
  r[i.RL] = p.RL;
  c[i.C1] = p.C1;
  c[i.C2] = p.C2;
  c[i.C3] = p.C3;
  if (s.miller) c[i.CM] = p.CM;
  s.circuit.sourceResistance = p.RS;
}

export const TOPBOOST = Object.freeze({
  label: "Top Boost", normalize, key, netlist, required, apply, elements: ELEMENTS, values: VALUES,
});
