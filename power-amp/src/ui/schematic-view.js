/** A solved stage as the drawing shows it (schematic.js): its layout, its fixed values, its readings. */

import { CROSS_LINE, DUAL_GANG, TRUE_MASTER, masterAt, wiringOf } from "../models/masters.js";
import { inverterIdle, inverterVolts } from "../models/stage-circuit.js";
import { TAPERS, taper } from "../../../src/lab/models/tapers.js";
import { formatCapacitance, formatResistance } from "../../../src/lab/models/units.js";
import { feedbackText } from "./readout-strip.js";

/** What the drawing's volts are taken at. */
export const STATES = Object.freeze([{ id: "idle", label: "Idle" }, { id: "full", label: "Full power" }]);

/** Under this a choke is likelier than a resistor (Ω). */
const CHOKE_OHMS = 400;
const V = (v) => `${v.toFixed(Math.abs(v) < 100 ? 1 : 0).replace("-", "−")} V`;
const pot = ({ pot: ohms, taper: law }) => `${formatResistance(ohms)} ${TAPERS[law].label}`;

/**
 * @param {object} config
 * @param {ReturnType<typeof import("../models/readouts.js").readouts>} read  with its `loop`
 * @param {object} controls  the front panel's
 * @param {"idle" | "full"} state
 */
export function schematicView(config, read, controls, state) {
  const { drive, screen, perSide } = config, { inverter: p, feedback } = drive, now = read[state], node = inverterVolts(drive, now.screenNodeV);
  const wiring = wiringOf(drive, controls), master = { own: drive.master, true: TRUE_MASTER, dual: DUAL_GANG, cross: CROSS_LINE }[wiring], { presence, depth } = feedback;
  const [plateA, plateB] = inverterIdle(drive, node).plates, mA = 1e3 * now.a.plateA;
  return {
    layout: { two: perSide === 2, stopper: screen.stopper > 0, choke: screen.feed < CHOKE_OHMS, suppressor: /^EL/.test(config.tube), wiring, presence: presence?.wiring ?? null },
    values: {
      screenCap: formatCapacitance(drive.filter), feed: formatResistance(p.feed), inverterCap: formatCapacitance(p.filter),
      master: master && pot(master), bright: wiring === "own" && master.bright ? formatCapacitance(master.bright) : null, safety: formatResistance(DUAL_GANG.safety), into: formatCapacitance(p.into), triode: p.tube, plateA: formatResistance(p.plates[0]), plateB: formatResistance(p.plates[1]),
      rk: formatResistance(p.rk), tail: formatResistance(p.tail), leak: formatResistance(p.leak), second: formatCapacitance(p.second), across: p.across && formatCapacitance(p.across),
      feedbackTap: `${feedback.tap} Ω tap`, shunt: formatResistance(feedback.shunt),
      ...(presence && { presenceCap: formatCapacitance(presence.cap), presence: pot({ pot: feedback.shunt, ...presence }) }),
      ...(depth && { depthCap: formatCapacitance(depth.cap), depth: pot(depth) }),
    },
    readings: {
      supply: V(now.supplyV), screens: V(now.screenNodeV), inverter: V(node), plateA: V(plateA), plateB: V(plateB), bias: V(read.idle.gridV),
      plate: `${mA.toFixed(mA < 100 ? 1 : 0)} mA ${state === "idle" ? "each" : "average"}`,
      drive: `${read.full.amp.toFixed(1)} V peak`,
      feedback: read.loop.feedbackDb ? `${feedbackText(read.loop)} of feedback at 1 kHz` : "No feedback at 1 kHz",
    },
    master: master ? taper(master.taper, masterAt(drive, controls) / 10) : 0,
    presence: presence ? taper(presence.taper, controls.presence / 10) : 0,
    depth: depth ? taper(depth.taper, controls.depth / 10) : 0,
  };
}
