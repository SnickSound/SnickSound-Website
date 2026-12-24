/** A solved stage as the plate plot draws it (lab/ui/plate-plot.js): one tube of side A. */

import { pentode } from "../dsp/power-tubes.js";
import { niceStep } from "../../../src/lab/ui/plate-plot.js";

const POINTS = 160;
const o = new Float64Array(8);
const plateCurrent = (tube, grid, screen, plate) => { pentode(tube, grid, screen, plate, o); return o[0]; };

/** The grid volts that give `i` at `v` plate volts, or null past 0 V. */
function gridFor(tube, screen, v, i) {
  if (plateCurrent(tube, 0, screen, v) < i) return null;
  let lo = -screen, hi = 0;
  for (let k = 0; k < 40; k++) {
    const m = 0.5 * (lo + hi);
    if (plateCurrent(tube, m, screen, v) < i) lo = m; else hi = m;
  }
  return hi;
}

/** Even grid steps from 0 V to where the tube is all but cut off at `plate`. */
function gridSteps(tube, screen, plate) {
  const step = niceStep(-gridFor(tube, screen, plate, 1e-3), 8);
  return Array.from({ length: 10 }, (_, k) => -k * step).filter((g) => plateCurrent(tube, g, screen, plate) > 1e-3);
}

/**
 * The textbook load lines, at the idle volts. A pair: through idle, half the primary's load while both
 * sides conduct (class A), and a quarter of it from the supply once one is cut off (class B). A single
 * tube: the DC line down the windings and the cathode's resistor, and the load through idle.
 */
function loadLines(stage, idle, vMax) {
  const { circuit: { load, perSide }, pair } = stage, { a, supplyV, cathodeV } = idle;
  const line = (label, v, i, ohms, more) => ({ label, points: [[0, i + v / ohms], [Math.min(vMax, v + i * ohms), Math.max(0, i - (Math.min(vMax, v + i * ohms) - v) / ohms)]], ...more });
  if (pair) {
    return [
      line("Class A load", a.plateV, a.plateA, (load / 2) * perSide),
      line("Class B load", supplyV - cathodeV, 0, (load / 4) * perSide, { dashed: true }),
    ];
  }
  return [
    line("Load", a.plateV, a.plateA, load),
    { label: "DC load", points: [[supplyV, 0], [a.plateV, a.plateA]], dashed: true },
  ];
}

/**
 * @param {import("../dsp/static-stage.js").StaticStage} stage
 * @param {ReturnType<typeof import("../models/readouts.js").readouts>} read
 * @param {{ plateW: number }} ratings
 * @param {boolean} [heard]  whether the stage has a sound, and so a live trace
 * @returns {import("../../../src/lab/ui/plate-plot.js").PlateView}
 */
export function plateView(stage, read, ratings, heard) {
  const { circuit: { tube } } = stage, { idle, full } = read, { plateV, plateA, screenV } = idle.a, { wave } = full;
  const top = (max, count) => { const s = niceStep(max, count); return Math.ceil(max / s) * s; };
  const vMax = top(1.04 * Math.max(...wave.plateV, idle.supplyV), 9), iMax = top(1.1 * Math.max(...wave.plateA, 2 * plateA), 6);
  const volts = Float64Array.from({ length: POINTS }, (_, k) => vMax * (k / (POINTS - 1)) ** 1.6);   // closer together at the knee
  return {
    vMax, iMax,
    family: { volts, curves: gridSteps(tube, screenV, plateV).map((g) => ({ label: `${g ? `−${-g}` : 0} V`, amps: volts.map((v) => plateCurrent(tube, g, screenV, v)) })) },
    limit: { watts: ratings.plateW, label: `${ratings.plateW} W max` },
    lines: loadLines(stage, idle, vMax),
    idle: { v: plateV, i: plateA, label: "Idle" },
    path: { volts: wave.plateV, amps: wave.plateA, label: "At full power" },
    ...(heard && { live: "As it plays" }),
    gridAt: (v, i) => gridFor(tube, screenV, v, i),
    summary: `Plate curves with the screen at ${Math.round(screenV)} V. Idle: ${Math.round(plateV)} V, ${(1e3 * plateA).toFixed(1)} mA. At full power one tube swings from ${Math.round(Math.min(...wave.plateV))} to ${Math.round(Math.max(...wave.plateV))} V and peaks at ${Math.round(1e3 * Math.max(...wave.plateA))} mA.`,
  };
}
