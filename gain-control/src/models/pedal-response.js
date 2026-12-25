/**
 * What a pedal does to the guitar's spectrum, for its curve: from the DI to its output, the pickup's load
 * included. Its filters are taken as they are. Its clipping stage counts as a gain, 1 for a quiet
 * note and less the harder it is hit: what is left of the signal itself, the distortion it adds left out.
 */

import { pedalStages } from "./pedals.js";
import { Circuit } from "../../../src/lab/dsp/mna.js";
import { analogDirect } from "../../../src/lab/dsp/response.js";
import { shapeCurve } from "../../../src/lab/dsp/snapshot-chain.js";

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

const zeros = (n) => ({ re: new Float64Array(n), im: new Float64Array(n) });
function multiply({ re, im }, h) {
  for (let i = 0; i < re.length; i++) { const [a, b] = h(i), x = re[i]; re[i] = x * a - im[i] * b; im[i] = x * b + im[i] * a; }
}
function add(to, from) {
  for (let i = 0; i < to.re.length; i++) { to.re[i] += from.re[i]; to.im[i] += from.im[i]; }
}
const copy = ({ re, im }) => ({ re: re.slice(), im: im.slice() });

/** Runs `stages` on what came past the clipping stage (`through`) and beside it (`around`). A pedal has one such stage. */
function run(stages, freqs, { through, around }) {
  let shape = null;
  for (const def of stages) {
    if (def.type === "shape") { shape = def; add(through, around); around = zeros(freqs.length); continue; }
    if (def.type === "split") {
      const sum = { through: zeros(freqs.length), around: zeros(freqs.length) };
      for (const branch of def.branches) {
        const out = run(branch, freqs, { through: copy(through), around: copy(around) });
        add(sum.through, out.through);
        add(sum.around, out.around);
        shape ??= out.shape;
      }
      ({ through, around } = sum);
      continue;
    }
    const h = linear(def, freqs);
    multiply(through, h);
    multiply(around, h);
  }
  return { through, around, shape };
}

/**
 * @param {string} id  @param {Object<string, number>} knobs  @param {string} pickup  as `pedalStages`'
 * @returns {{ shape: Object, db: (clipGain?: number) => Float64Array }}  `shape`: the clipping stage. `db`: the curve with
 *          that stage's gain (`clipGainAt`), 1 for a quiet note
 */
export function pedalResponse(id, knobs, pickup, freqs) {
  const n = freqs.length, around = zeros(n);
  around.re.fill(1);
  const out = run(pedalStages(id, knobs, pickup), freqs, { through: zeros(n), around });
  return {
    shape: out.shape,
    db: (clipGain = 1) => out.around.re.map((a, i) => 10 * Math.log10(Math.max(1e-12, (a + clipGain * out.through.re[i]) ** 2 + (out.around.im[i] + clipGain * out.through.im[i]) ** 2))),
  };
}

/**
 * A guitar's peak across a meter reading (1/30 s) over the level its clipping goes by. Fitted to what the five
 * pedals leave of the three DI clips at four gain settings, 200 Hz to 2 kHz: within 1.4 dB rms, 5 dB at worst.
 */
const CREST = 3.1;

/**
 * What a clipping stage leaves of a signal that peaks at `drive` times its nearer limit, as a gain:
 * E[x·f(x)] / E[x²], x noise of that level.
 */
export function clipGainAt(shape, drive) {
  const f = shapeCurve(shape), sigma = (drive * Math.min(shape.pos, shape.neg)) / CREST;
  if (!(sigma > 0)) return 1;
  let kept = 0, all = 0;
  for (let u = -4; u <= 4; u += 0.125) { const w = Math.exp((-u * u) / 2), x = u * sigma; kept += w * x * f(x); all += w * x * x; }
  return kept / all;
}
