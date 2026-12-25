/**
 * The end of the supply that is in the circuit: the phase inverter's node, or a single-ended amp's preamp's
 * (`drive.node` in drives.js). Its tubes' DC point, its volts behind the dropping resistor, and what the whole
 * preamp takes from the nodes before it, which goes by their volts.
 */

import { cathodyneBias, ltpBias, solveIncreasing, triodeBias } from "../../../src/lab/dsp/tubes.js";
import { par } from "./circuit-parts.js";
import { TRIODES } from "./drives.js";

/** What is under a long-tail pair's tail at rest (Ω): the feedback's resistors, its winding a short, a Depth or a Presence among them at 0. */
const underTail = ({ shunt, series, more }) => (more ? par(shunt + more.ends, series + more.ends) : par(shunt, series));

/** The inverter's DC point on `volts`: its current, its triodes' grid and plate volts to the cathode, and its two outputs' to ground. */
export function inverterIdle(drive, volts) {
  const { inverter: p, feedback } = drive, tube = TRIODES[p.tube];
  if (p.kind === "cathodyne") {
    const b = cathodyneBias({ tube, bPlus: volts, rPlate: p.plate, rBias: p.bias, rTail: p.tail });
    return { amps: b.i0, triodes: [[b.vgk0, b.vp0 - b.vk0]], outs: [b.vp0, b.vk0] };
  }
  const tail = p.tail + (feedback ? underTail(feedback) : 0);
  const b = ltpBias({ tube, bPlus: volts, rl1: p.plates[0], rl2: p.plates[1], rk: p.rk, rTail: tail }), vgk = b.vt0 - b.vk0;
  return { amps: b.ia0 + b.ib0, triodes: [[vgk, b.vpa0 - b.vk0], [vgk, b.vpb0 - b.vk0]], outs: [b.vpa0, b.vpb0] };
}

/** A single-ended amp's preamp on `volts`: its current, and each triode's cathode and plate volts to ground. */
export function preampIdle({ preamp: p, feedback }, volts) {
  // The feedback's winding is a short at rest: its resistor is across the second cathode's.
  const seconds = feedback?.series ? par(p.second.rk, feedback.series) : p.second.rk;
  const [a, b] = [[p.first.plate, p.first.rk], [p.second.plate, seconds]].map(([rPlate, rk]) => triodeBias({ tube: TRIODES[p.tube], bPlus: volts, rPlate, rk }));
  return { amps: a.i0 + b.i0, triodes: [a, b].map(({ vk0, vp0 }) => ({ cathodeV: vk0, plateV: vp0 })) };
}

const idleOf = (drive, volts) => (drive.inverter ? inverterIdle : preampIdle)(drive, volts);
const above = ({ node }, { supplyV, screenNodeV }) => (node.from === "plates" ? supplyV : screenNodeV);

/** The node's volts, with the nodes before it `at` theirs. @param {{ supplyV: number, screenNodeV: number }} at */
export function nodeVolts(drive, at) {
  const { feed, load } = drive.node, from = above(drive, at);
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
