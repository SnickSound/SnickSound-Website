/**
 * V1 as every circuit here has it: its plate resistor and cathode resistor, and the tube between them.
 *
 *   in  the input u: V1's open-circuit plate voltage with its cathode fully
 *       bypassed: 0 dB on the plot with the preset's own V1. Only the source's conductance is on it, so
 *       it sits at u
 *   p   V1's plate: RP to AC ground, rp to k
 *   k   V1's cathode: RK
 *
 * A transconductance gm = μ / rp from plate to cathode, rp alongside. `G` is
 * its grid drive, controlled by v(in): −gm / G0, G0 = μ·RP / (rp + RP) its gain
 * with the cathode bypassed. `GK` is its cathode term, gm·(0 − v(k)). So the
 * network owns the loaded gain and the cathode caps' shelf.
 *
 * Values: RP, RK, and V1's MU1 and RP1. The transconductances are derived from MU1,
 * RP1 and RP, never smoothed themselves (the engine smooths only positive values).
 *
 * No DOM access (AudioWorklet-safe).
 */

/** Any value gives the same response: nothing else is on `in`. */
const SOURCE_RESISTANCE = 1;

export const V1_ELEMENTS = Object.freeze(["RP", "rp", "RK", "G", "GK"]);
export const V1_VALUES = Object.freeze(["RP", "RK", "MU1", "RP1"]);
export const V1_RESISTORS = Object.freeze([
  Object.freeze({ id: "RP", a: "p", b: "0" }),
  Object.freeze({ id: "rp", a: "p", b: "k" }),
  Object.freeze({ id: "RK", a: "k", b: "0" }),
]);
export const V1_TRANSCONDUCTANCES = Object.freeze([
  Object.freeze({ id: "G", a: "p", b: "k", c: "in", d: "0" }),
  Object.freeze({ id: "GK", a: "p", b: "k", c: "0", d: "k" }),
]);

/** @param {import('./topologies.js').GainCircuit} s */
export function applyV1(s, p) {
  const r = s.circuit.resistance, g = s.circuit.transconductance, i = s._i;
  r[i.RP] = p.RP;
  r[i.rp] = p.RP1;
  r[i.RK] = p.RK;
  const gm = p.MU1 / p.RP1, g0 = (p.MU1 * p.RP) / (p.RP1 + p.RP);
  g[i.G] = -gm / g0;
  g[i.GK] = gm;
  s.circuit.sourceResistance = SOURCE_RESISTANCE;
}
