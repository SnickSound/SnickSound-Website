/**
 * Component value parsing and formatting (SI prefixes), plus the standard
 * value lists offered in the component chips.
 */

// Decimal exponents, so "100n" parses as Number("100e-9") — exactly the
// double nearest 1e-7 — instead of 100 * 1e-9 (which is 1.0000000000000001e-7).
const PREFIX = {
  p: -12, n: -9, u: -6, "µ": -6, "μ": -6, m: -3, r: 0, R: 0,
  k: 3, K: 3, M: 6, meg: 6, MEG: 6, G: 9,
};
const scaled = (mantissa, prefix) => Number(`${mantissa}e${PREFIX[prefix]}`);

/**
 * Parse an engineering value: "56k", "4k7", "4.7k", "1M", "1meg", "470p",
 * "0.022u", "22nF", "250 pF", "1e-9", "33000". Units (Ω, ohm, F) are ignored.
 * RKM notation ("4k7" = 4.7k, "1M5" = 1.5M, "2n2" = 2.2n) is supported.
 * @returns {number} NaN if the text is not a valid value
 */
export function parseValue(text) {
  if (typeof text !== "string") return NaN;
  let s = text.trim().replace(/\s+/g, "").replace(/(ohms?|Ω|F)$/i, "");
  if (s === "") return NaN;
  if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return Number(s);
  let m = /^(\d+\.?\d*|\.\d+)(meg|MEG|[pnuµμmrRkKMG])$/.exec(s);
  if (m) return scaled(m[1], m[2]);
  m = /^(\d+)([pnuµμrRkKMG])(\d+)$/.exec(s);
  if (m) return scaled(`${m[1]}.${m[3]}`, m[2]);
  return NaN;
}

function sig(x, digits = 4) {
  return Number(x.toPrecision(digits));
}

/**
 * Format a resistance the way the Amp Workbench plugin labels parts:
 * RKM style, e.g. 470R, 1k5, 56k, 220k, 1M, 2M2.
 */
export function formatResistance(ohms) {
  if (!Number.isFinite(ohms)) return "—";
  const rounded = sig(ohms);
  const steps = [[1e6, "M"], [1e3, "k"], [1, "R"]];
  for (const [scale, sym] of steps) {
    if (rounded >= scale || scale === 1) {
      const v = sig(rounded / scale);
      const [int, frac] = String(v).split(".");
      return frac ? `${int}${sym}${frac}` : `${int}${sym === "R" ? "R" : sym}`;
    }
  }
  return String(ohms);
}

/** Format a capacitance with pF / nF / µF, e.g. 250pF, 22nF, 100nF, 4.7µF. */
export function formatCapacitance(farads) {
  if (!Number.isFinite(farads)) return "—";
  const steps = [[1e-6, "µF"], [1e-9, "nF"], [1e-12, "pF"]];
  for (const [scale, sym] of steps) {
    if (farads >= scale * 0.9999 || scale === 1e-12) {
      return `${sig(farads / scale)}${sym}`;
    }
  }
  return String(farads);
}

export function formatValue(value, kind) {
  return kind === "C" ? formatCapacitance(value) : formatResistance(value);
}

/**
 * Compact, URL-safe encoding of a value (no µ, no units): 56k, 2.2M, 470p,
 * 22n, 0.1u. Round-trips through {@link parseValue}.
 */
export function encodeValue(value) {
  const steps = [[1e6, "M"], [1e3, "k"], [1, ""], [1e-6, "u"], [1e-9, "n"], [1e-12, "p"]];
  const a = Math.abs(value);
  for (const [scale, sym] of steps) {
    if (a >= scale * 0.9999) return `${sig(value / scale, 6)}${sym}`;
  }
  return `${sig(value / 1e-12, 6)}p`;
}

export const LIMITS = Object.freeze({
  R: Object.freeze({ min: 10, max: 10e6 }),
  POT: Object.freeze({ min: 1e3, max: 5e6 }),
  C: Object.freeze({ min: 1e-12, max: 10e-6 }),
});

/** Clamp value to physical limits, returning NaN for non-positive or non-finite input. */
export function clampValue(value, kind) {
  const lim = LIMITS[kind];
  if (!Number.isFinite(value) || value <= 0) return NaN;
  return Math.min(lim.max, Math.max(lim.min, value));
}

/**
 * Value lists offered in the chips: E12 values over the useful range plus
 * the historical non-E12 values found in vintage amps (250p, 500p, 20n),
 * the lab's estimated Miller capacitance of a phase inverter (50p), and two
 * 0.01µF in series (5n).
 */
export const STANDARD_VALUES = Object.freeze({
  slope: [10e3, 15e3, 22e3, 27e3, 33e3, 39e3, 47e3, 56e3, 68e3, 82e3, 100e3, 120e3, 150e3],
  trebleCap: [47e-12, 100e-12, 120e-12, 150e-12, 180e-12, 220e-12, 250e-12, 270e-12,
    330e-12, 390e-12, 470e-12, 500e-12, 560e-12, 680e-12, 820e-12, 1e-9],
  bassMidCap: [4.7e-9, 10e-9, 15e-9, 20e-9, 22e-9, 33e-9, 47e-9, 68e-9, 100e-9, 150e-9, 220e-9],
  pot: [5e3, 10e3, 20e3, 25e3, 50e3, 100e3, 220e3, 250e3, 500e3, 1e6, 2e6],
  brightCap: [22e-12, 47e-12, 68e-12, 100e-12, 120e-12, 150e-12, 220e-12, 330e-12,
    470e-12, 500e-12, 680e-12, 1e-9, 2.2e-9],
  load: [100e3, 150e3, 220e3, 330e3, 470e3, 680e3, 1e6, 1.5e6, 2.2e6, 2.7e6, 3.3e6, 4.7e6, 10e6],
  miller: [10e-12, 22e-12, 47e-12, 50e-12, 68e-12, 100e-12, 120e-12, 150e-12, 220e-12, 330e-12, 470e-12],
  bassPotCap: [220e-12, 470e-12, 680e-12, 1e-9, 1.5e-9, 2.2e-9, 3.3e-9, 4.7e-9],
  tail: [1e3, 2.2e3, 4.7e3, 6.8e3, 10e3, 15e3, 22e3, 33e3, 47e3],
  leadCap: [10e-12, 15e-12, 22e-12, 25e-12, 33e-12, 47e-12, 68e-12, 100e-12],
  jumperCable: [4.7e-12, 10e-12, 15e-12, 22e-12, 33e-12, 47e-12, 100e-12, 150e-12, 220e-12],
  gridStopper: [47e3, 68e3, 100e3, 150e3, 220e3, 330e3, 470e3, 1e6],
  jazzCap: [1e-9, 2.2e-9, 3.3e-9, 4.7e-9, 5e-9, 6.8e-9, 10e-9, 22e-9],
  jazzResistor: [22e3, 47e3, 68e3, 100e3, 150e3, 220e3, 330e3, 470e3],
});
