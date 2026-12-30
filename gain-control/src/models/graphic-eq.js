/**
 * The Mark's five-band graphic EQ, from its parts: five sliders between an op-amp's two
 * inputs, each wiper to ground through its own coil, cap and resistor in series.
 *
 *   in ── RI ──┬── + input, the sliders' lower ends
 *   out ── RF ─┴── − input, their upper ends
 *
 * With the slider's wiper a share x of its track from the lower end, each band draws
 * Y = 1 / (R + sL + 1/sC + P·x·(1 − x)) from a node pair at one voltage, x of it from the − side:
 *   H = (1 + RF·Σ x·Y) / (1 + RI·Σ (1 − x)·Y)
 * So the bands lean on each other, and a band is broad near its middle and narrow at its ends.
 *
 * The 50k sliders have a special taper nobody publishes. So a slider reads in dB
 * here: what its band alone does at its own resonance, and x is solved from it.
 *
 * `eqStages` gives H exactly, as first- and second-order stages (snapshot-chain.js).
 */

import { multiply, rootsOf } from "../../../src/lab/dsp/polynomial.js";

const FEED = 3.32e3, TRACK = 50e3;

/** In signal order: the panel's name and the parts, from which each band's true centre follows (88, 372, 723, 1576 and 4823 Hz). */
export const EQ_BANDS = Object.freeze([
  { id: "eq60", label: "60", r: 470, l: 1.0, c: 3.3e-6 },
  { id: "eq240", label: "240", r: 470, l: 0.39, c: 0.47e-6 },
  { id: "eq750", label: "750", r: 470, l: 0.22, c: 0.22e-6 },
  { id: "eq2200", label: "2200", r: 1e3, l: 0.068, c: 0.15e-6 },
  { id: "eq6600", label: "6600", r: 1e3, l: 0.033, c: 0.033e-6 },
].map(Object.freeze));

/** The sliders' range either way (dB): just inside what the upper two bands can do. */
export const EQ_RANGE_DB = 12;

/** The wiper's share from the lower end for `db` at the band's resonance, the others flat. H there only rises with x. */
function sliderAt({ r }, db) {
  const target = 10 ** (db / 20);
  const gain = (x) => { const z = r + TRACK * x * (1 - x); return (1 + (FEED * x) / z) / (1 + (FEED * (1 - x)) / z); };
  let lo = 0, hi = 1;
  for (let i = 0; i < 60; i++) { const x = (lo + hi) / 2; if (gain(x) < target) lo = x; else hi = x; }
  return (lo + hi) / 2;
}

/** Frequencies in units of 1 kHz keep the polynomials' coefficients near each other. */
const W0 = 2 * Math.PI * 1000;

/** 1 + RF·Σ share·Y over the bands' common denominator, highest power first, its first coefficient 1. */
function polynomial(bands, share) {
  const own = bands.map(({ z, l, c }) => [1, (z * c) / (l * c * W0), 1 / (l * c * W0 * W0)]);
  const product = (skip) => own.reduce((p, q, i) => (i === skip ? p : multiply(p, q)), [1]);
  const sum = product(-1);
  bands.forEach((band, i) => {
    // s·C / (LC) over the band's own quadratic.
    product(i).forEach((v, j) => { sum[j + 1] += ((FEED * share(band.x)) / (band.l * W0)) * v; });
  });
  return sum;
}

/** A polynomial as quadratics s² + s·ω/q + ω², by rising ω: conjugate roots together, real ones two by two. @returns {{ hz: number, q: number }[]} */
function quadratics(p) {
  const roots = rootsOf(p), real = [], out = [];
  for (const [x, y] of roots) {
    if (Math.abs(y) < 1e-9 * Math.hypot(x, y)) real.push(x);
    else if (y > 0) out.push({ sum: -2 * x, product: x * x + y * y });
  }
  real.sort((a, b) => a - b);
  for (let i = 0; i + 1 < real.length; i += 2) out.push({ sum: -(real[i] + real[i + 1]), product: real[i] * real[i + 1] });
  return out.map(({ sum, product }) => ({ hz: 1000 * Math.sqrt(product), q: Math.sqrt(product) / sum })).sort((a, b) => a.hz - b.hz);
}

/**
 * (s² + s·ωn/qn + ωn²) / (s² + s·ωd/qd + ωd²), 1 at DC, exactly: a resonance where the two share a
 * frequency, else one at each with a double real root between them, moved by two tilts.
 */
function pairStages(zero, pole) {
  if (Math.abs(zero.hz / pole.hz - 1) < 1e-9) return [{ type: "resonance", hz: pole.hz, qn: zero.q, qd: pole.q }];
  const move = { type: "tilt", zeroHz: zero.hz, poleHz: pole.hz };
  return [{ type: "resonance", hz: zero.hz, qn: zero.q, qd: 0.5 }, move, move, { type: "resonance", hz: pole.hz, qn: 0.5, qd: pole.q }];
}

/** @param {Object<string, number>} settings  each band's dB, by its id  @returns {Object[]} none with every slider in the middle */
export function eqStages(settings) {
  if (EQ_BANDS.every(({ id }) => !settings[id])) return [];
  const bands = EQ_BANDS.map((b) => { const x = settings[b.id] ? sliderAt(b, settings[b.id]) : 0.5; return { ...b, x, z: b.r + TRACK * x * (1 - x) }; });
  const zeros = quadratics(polynomial(bands, (x) => x)), poles = quadratics(polynomial(bands, (x) => 1 - x));
  return zeros.flatMap((z, i) => pairStages(z, poles[i]));
}
