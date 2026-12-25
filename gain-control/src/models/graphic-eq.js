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
const mul = (a, b) => { const out = new Array(a.length + b.length - 1).fill(0); a.forEach((x, i) => b.forEach((y, j) => { out[i + j] += x * y; })); return out; };

/** 1 + RF·Σ share·Y over the bands' common denominator, highest power first, its first coefficient 1. */
function polynomial(bands, share) {
  const own = bands.map(({ z, l, c }) => [1, (z * c) / (l * c * W0), 1 / (l * c * W0 * W0)]);
  const product = (skip) => own.reduce((p, q, i) => (i === skip ? p : mul(p, q)), [1]);
  const sum = product(-1);
  bands.forEach((band, i) => {
    // s·C / (LC) over the band's own quadratic.
    product(i).forEach((v, j) => { sum[j + 1] += ((FEED * share(band.x)) / (band.l * W0)) * v; });
  });
  return sum;
}

/** The complex roots of a polynomial, highest power first with a first coefficient of 1 (Aberth's iteration). */
function rootsOf(p) {
  const n = p.length - 1;
  let z = Array.from({ length: n }, (_, k) => { const r = 0.05 * 200 ** (k / (n - 1)), a = 1.9 + 0.01 * k; return [r * Math.cos(a * (k % 2 ? -1 : 1)), r * Math.sin(a * (k % 2 ? -1 : 1))]; });
  for (let it = 0; it < 200; it++) {
    let step = 0;
    z = z.map(([x, y], k) => {
      let f = [1, 0], d = [0, 0];
      for (let i = 1; i <= n; i++) { d = [d[0] * x - d[1] * y + f[0], d[0] * y + d[1] * x + f[1]]; f = [f[0] * x - f[1] * y + p[i], f[0] * y + f[1] * x]; }
      const m = d[0] ** 2 + d[1] ** 2, q = m ? [(f[0] * d[0] + f[1] * d[1]) / m, (f[1] * d[0] - f[0] * d[1]) / m] : [0, 0];
      let s = [0, 0];
      z.forEach(([u, v], j) => { if (j !== k) { const a = x - u, b = y - v, h = a * a + b * b; s = [s[0] + a / h, s[1] - b / h]; } });
      const e = [1 - (q[0] * s[0] - q[1] * s[1]), -(q[0] * s[1] + q[1] * s[0])], h = e[0] ** 2 + e[1] ** 2;
      const w = [(q[0] * e[0] + q[1] * e[1]) / h, (q[1] * e[0] - q[0] * e[1]) / h];
      step = Math.max(step, Math.hypot(...w) / Math.hypot(x, y));
      return [x - w[0], y - w[1]];
    });
    if (step < 1e-14) break;
  }
  return z;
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
