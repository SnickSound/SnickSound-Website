/**
 * What a pedal does to the guitar's spectrum, for its curve: from the DI to its output, the pickup's load
 * included. Its filters and gains as set, the clipping left out, as a small signal gets them.
 */

import { pedalStages } from "./pedals.js";
import { Circuit } from "../../../src/lab/dsp/mna.js";
import { analogDirect } from "../../../src/lab/dsp/response.js";

/** A first-order stage as (a + b·s) / (1 + c·s), the time constants in seconds. */
const FIRST_ORDER = Object.freeze({
  hp: ({ hz }) => { const t = 1 / (2 * Math.PI * hz); return [0, t, t]; },
  lp: ({ hz }) => [1, 0, 1 / (2 * Math.PI * hz)],
  tilt: ({ zeroHz, poleHz }) => [1, 1 / (2 * Math.PI * zeroHz), 1 / (2 * Math.PI * poleHz)],
});

function networkResponse({ nodes, input, output, rs, r, c }, freqs) {
  const parts = (list, id) => list.map(([a, b], i) => ({ id: `${id}${i}`, a: String(a), b: String(b) }));
  const circuit = new Circuit({
    nodes: Array.from({ length: nodes }, (_, i) => String(i + 1)), input: String(input), output: String(output), resistors: parts(r, "R"), capacitors: parts(c, "C"),
  });
  circuit.resistance.set(r.map((e) => e[2]));
  circuit.capacitance.set(c.map((e) => e[2]));
  circuit.sourceResistance = rs;
  return analogDirect(circuit, freqs);
}

/** A linear stage's complex response at `freqs[i]`, as a function of i. */
function linear(def, freqs) {
  if (def.type === "gain") return () => [def.g, 0];
  if (def.type === "network") { const { re, im } = networkResponse(def, freqs); return (i) => [re[i], im[i]]; }
  if (def.type === "resonance") {
    return (i) => {
      const x = freqs[i] / def.hz, a = 1 - x * x, n = x / def.qn, d = x / def.qd, m = a * a + d * d;
      return [(a * a + n * d) / m, (a * (n - d)) / m];
    };
  }
  const [a, b, c] = FIRST_ORDER[def.type](def);
  return (i) => { const w = 2 * Math.PI * freqs[i], m = 1 + w * w * c * c; return [(a + w * w * b * c) / m, (w * (b - a * c)) / m]; };
}

/** The response `h` after `stages`. The clipping stage has a gain of 1 below its knee. */
function run(stages, freqs, h) {
  for (const def of stages) {
    if (def.type === "shape") continue;
    if (def.type === "split") {
      const branches = def.branches.map((b) => run(b, freqs, { re: h.re.slice(), im: h.im.slice() }));
      for (const part of ["re", "im"]) for (let i = 0; i < freqs.length; i++) h[part][i] = branches.reduce((sum, b) => sum + b[part][i], 0);
      continue;
    }
    const stage = linear(def, freqs);
    for (let i = 0; i < freqs.length; i++) {
      const [a, b] = stage(i), x = h.re[i], y = h.im[i];
      h.re[i] = x * a - y * b;
      h.im[i] = x * b + y * a;
    }
  }
  return h;
}

/**
 * @param {string} id  @param {Object<string, number>} knobs  @param {string} pickup  as `pedalStages`'
 * @returns {Float64Array}  dB at each of `freqs`, 0 for the guitar as it is
 */
export function pedalResponse(id, knobs, pickup, freqs) {
  const { re, im } = run(pedalStages(id, knobs, pickup), freqs, { re: new Float64Array(freqs.length).fill(1), im: new Float64Array(freqs.length) });
  return re.map((x, i) => 10 * Math.log10(Math.max(1e-12, x * x + im[i] * im[i])));
}
