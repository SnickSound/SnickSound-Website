/**
 * The end of the supply that is in the circuit: the phase inverter's node, or a single-ended amp's preamp's
 * (`drive.node` in drives.js). Its tubes' DC point, its volts behind the dropping resistor, and what the whole
 * preamp takes from the nodes before it, which goes by their volts.
 */

import { cathodyneBias, ltpBias, solveIncreasing, triodeBias } from "../../../src/lab/dsp/tubes.js";
import { par } from "./circuit-parts.js";
import { TRIODES, driverOf, loopOf } from "./drives.js";

/** What the loop puts under a tail or a cathode at rest (Ω): its resistors, its winding a short, a Depth or a Presence among them at 0. */
const underTail = ({ on, shunt, series, more }) => {
  const ends = more?.ends ?? 0;
  return on ? par(shunt + ends, series + ends) : shunt + ends;
};

/** A cathodyne's driver at rest on `volts`, the feedback's shunt under its cathode: its current, its cathode's and its plate's volts to ground. */
function driverIdle({ inverter: p, driver, feedback }, volts) {
  const { i0, vp0 } = triodeBias({ tube: TRIODES[p.tube], bPlus: volts, rPlate: driver.plate, rk: driver.rk + underTail(feedback) });
  return { amps: i0, cathodeV: i0 * (driver.rk + underTail(feedback)), plateV: vp0 };
}

/**
 * The inverter's DC point on `volts`: its current, its triodes' grid and plate volts to the cathode, and its two outputs' to ground.
 * With a `driver` in the circuit (`driverIdle`), its current too.
 */
export function inverterIdle(drive, volts) {
  const { inverter: p } = drive, tube = TRIODES[p.tube], loop = loopOf(drive);
  if (p.kind === "cathodyne") {
    const b = cathodyneBias({ tube, bPlus: volts, rPlate: p.plate, rBias: p.bias, rTail: p.tail }), driver = driverOf(drive) && driverIdle(drive, volts);
    return { amps: b.i0 + (driver?.amps ?? 0), triodes: [[b.vgk0, b.vp0 - b.vk0]], outs: [b.vp0, b.vk0], driver };
  }
  const tail = p.tail + (loop ? underTail(loop) : 0);
  const b = ltpBias({ tube, bPlus: volts, rl1: p.plates[0], rl2: p.plates[1], rk: p.rk, rTail: tail }), vgk = b.vt0 - b.vk0;
  return { amps: b.ia0 + b.ib0, triodes: [[vgk, b.vpa0 - b.vk0], [vgk, b.vpb0 - b.vk0]], outs: [b.vpa0, b.vpb0] };
}

/** A single-ended amp's preamp on `volts`: its current, and each triode's cathode and plate volts to ground. */
export function preampIdle({ preamp: p, feedback }, volts) {
  // The feedback's winding is a short at rest: its resistor is across the second cathode's, or the shunt under it.
  const { on, series, shunt } = feedback, { rk } = p.second, seconds = !on ? rk : shunt ? rk + par(shunt, series) : par(rk, series);
  const [a, b] = [[p.first.plate, p.first.rk], [p.second.plate, seconds]].map(([rPlate, rk]) => triodeBias({ tube: TRIODES[p.tube], bPlus: volts, rPlate, rk }));
  return { amps: a.i0 + b.i0, triodes: [a, b].map(({ vk0, vp0 }) => ({ cathodeV: vk0, plateV: vp0 })) };
}

const idleOf = (drive, volts) => (drive.inverter ? inverterIdle : preampIdle)(drive, volts);
const above = ({ node }, { supplyV, screenNodeV }) => (node.from === "plates" ? supplyV : screenNodeV);

/** What else hangs on the node (S): the rest of the preamp, without the driver where that one is in the circuit. */
export const nodeLoad = (drive) => drive.node.load - (driverOf(drive) ? drive.node.driver : 0);
/** The driver's part of a stock node's `load` (S): what it takes there at `volts` with the feedback off, its cathode's resistor its own. */
export const driverLoad = ({ inverter: p, driver }, volts) => (driver ? triodeBias({ tube: TRIODES[p.tube], bPlus: volts, rPlate: driver.plate, rk: driver.rk }).i0 / volts : 0);

/** The node's volts, with the nodes before it `at` theirs. @param {{ supplyV: number, screenNodeV: number }} at */
export function nodeVolts(drive, at) {
  const { feed } = drive.node, load = nodeLoad(drive), from = above(drive, at);
  return solveIncreasing((v) => v + feed * (idleOf(drive, v).amps + load * v) - from, 0, from);
}
/** What goes through its dropping resistor (A). */
export const feedAmps = (drive, at) => (above(drive, at) - nodeVolts(drive, at)) / drive.node.feed;

/** Volts between the points a draw is solved at: it is all but straight. */
const STEP = 20;
/** `f` of a node's volts (A) as the bench takes it: onto `o`, with its slope. Its points are solved as they are asked for, and kept. */
function lined(f) {
  const points = [0], at = (k) => (points[k] ??= f(k * STEP));
  return (v, o) => {
    const k = Math.max(0, Math.floor(v / STEP)), a = at(k), rise = at(k + 1) - a;
    o[0] = a + (v / STEP - k) * rise;
    o[1] = rise / STEP;
  };
}

const kept = new Map();
/** What the preamp takes from the plates' node (`supply`) and from the screens' (`screen`), as `StaticStage` has them; null for nothing. */
export function drawsOf({ drive, supply: { bleeder } }) {
  const key = JSON.stringify([drive, bleeder]);
  if (!kept.has(key)) {
    if (kept.size > 200) kept.clear();
    const { node } = drive, plates = node.from === "plates", through = (v) => feedAmps(drive, { supplyV: v, screenNodeV: v });
    kept.set(key, {
      supply: plates || bleeder ? lined((v) => (plates ? through(v) : 0) + (bleeder ? v / bleeder : 0)) : null,
      screen: plates ? null : lined((v) => through(v) + node.beside * v),
    });
  }
  return kept.get(key);
}
