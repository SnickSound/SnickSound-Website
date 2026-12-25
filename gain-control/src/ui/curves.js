/**
 * The plotted curves: H(jω) of a config's network, from V1's open-circuit plate voltage to V2's grid.
 * That voltage follows V1's parts, so on the plot 0 dB stays at the preset's default V1, and a
 * gain change shows as level.
 */

import { GainCircuit } from "../models/topologies.js";
import { configFromPreset, resolveParams, resolveV1, topologyKeyFor, topologyOf, topologyOptions } from "../models/config.js";
import { TUBE_12AX7, triodeBias } from "../../../src/lab/dsp/tubes.js";
import { analogDirect, logFrequencies, toDb, toPhaseDeg } from "../../../src/lab/dsp/response.js";

export const FREQS = logFrequencies(20, 20000, 480);
/** The Gain positions of the sweep's curves. */
export const SWEEP = Object.freeze([2, 5, 8, 10]);

const circuits = new Map();

/** The network alone. @returns {{ db: Float64Array, phase: Float64Array }} */
export function curveOf(config, freqs = FREQS) {
  const key = topologyKeyFor(config);
  if (!circuits.has(key)) circuits.set(key, new GainCircuit(topologyOf(config), topologyOptions(config)));
  const network = circuits.get(key);
  network.apply(resolveParams(config));
  const H = analogDirect(network.circuit, freqs);
  return { db: toDb(H), phase: toPhaseDeg(H) };
}

/** V1's gain unloaded, with its cathode fully bypassed (dB): what the network's input is over V1's grid. */
export function v1GainDb(config) {
  const { mu, rp } = resolveV1(config), { RP } = config.parts;
  return 20 * Math.log10((mu * RP) / (rp + RP));
}

/** What 0 dB on the plot is over V1's grid (dB). */
export const referenceDb = (preset) => v1GainDb(configFromPreset(preset));

/** The curve as plotted: against the preset's default V1. */
export function plottedCurve(config, freqs = FREQS) {
  const { db, phase } = curveOf(config, freqs), lift = v1GainDb(config) - referenceDb(config.preset);
  return { db: db.map((v) => v + lift), phase };
}

/** `make`'s last result, kept until the config it read changes. */
function kept(make, keyOf) {
  let key = null, value;
  return (config) => {
    const next = JSON.stringify(keyOf(config));
    if (next !== key) { key = next; value = make(config); }
    return value;
  };
}

const SWEEP_LABELS = Object.freeze({ gain: "Gain", stack: "Vol 1 at" });
/** One curve per `SWEEP` position; turning Gain doesn't change them, a tone stack's other knobs do. */
const sweepCurves = kept(
  (config) => SWEEP.map((gain) => ({ gain, label: `${SWEEP_LABELS[topologyOf(config)]} ${gain}`, db: plottedCurve({ ...config, knobs: { ...config.knobs, gain } }).db })),
  ({ knobs: { gain, ...others }, ...rest }) => ({ ...rest, others }),
);
/** The sweep without the position Gain is at: the main curve is drawn there. */
export const sweepOf = (config) => sweepCurves(config).filter(({ gain }) => Math.abs(gain - config.knobs.gain) > 0.1);

export const otherCurveOf = kept(plottedCurve, (config) => config);

/** V1's plate voltage at idle (V DC). */
export const plateVolts = ({ bPlus, parts }) => triodeBias({ tube: TUBE_12AX7, bPlus, rPlate: parts.RP, rk: parts.RK }).vp0;
