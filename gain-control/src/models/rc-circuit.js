/** An R / C circuit from lists of parts with their values, for a listening amp's fixed networks. */

import { Circuit } from "../../../src/lab/dsp/mna.js";

const ids = (list) => list.map(([id, a, b]) => ({ id, a, b }));

/**
 * @param {Object} o
 * @param {string[]} o.nodes  all but ground, "0"
 * @param {[string, string, string, number][]} o.r  id, its two nodes, Ω
 * @param {[string, string, string, number][]} o.c  and F
 * @param {string} o.input  the node driven, through `source` (Ω)
 * @param {string} o.output
 * @returns {Circuit}
 */
export function rcCircuit({ nodes, r, c, input, output, source }) {
  const circuit = new Circuit({ nodes, resistors: ids(r), capacitors: ids(c), input, output });
  r.forEach(([, , , v], i) => { circuit.resistance[i] = v; });
  c.forEach(([, , , v], i) => { circuit.capacitance[i] = v; });
  circuit.sourceResistance = source;
  circuit.validate();
  return circuit;
}
