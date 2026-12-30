/** A solved stage as its drawing shows it (schematic.js, schematic-single.js): its layout, its fixed values, its readings, its wipers. */

import { CROSS_LINE, DUAL_GANG, TRUE_MASTER, masterAt, wiringOf } from "../models/masters.js";
import { driverOf, loopOf } from "../models/drives.js";
import { feedAmps, inverterIdle, nodeLoad, nodeVolts, preampIdle } from "../models/preamp-node.js";
import { BLOCKING } from "../models/stage-circuit.js";
import { TAPERS, taper } from "../../../src/lab/models/tapers.js";
import { formatCapacitance, formatResistance } from "../../../src/lab/models/units.js";
import { feedbackText } from "./readout-strip.js";

/** What the drawing's volts are taken at. */
export const STATES = Object.freeze([{ id: "idle", label: "Idle" }, { id: "full", label: "Full power" }]);

const V = (v) => `${v.toFixed(Math.abs(v) < 100 ? 1 : 0).replace("-", "−")} V`;
const pot = ({ pot: ohms, taper: law }) => `${formatResistance(ohms)} ${TAPERS[law].label}`;
const mA = (amps) => `${(1e3 * amps).toFixed(1)} mA`;
/** A lighter load than this on a node (S, 0.5 mA at 250 V) is what the sheet's volts and the tubes don't agree on, not something fed from it. */
const FED = 2e-6;
/** The input jack's own resistor to ground, the same on every amp here. It only loads what is plugged in. */
const JACK = "1M";
/** How a loop is drawn: `on`, `open` where it is switched off, null with none in the circuit. */
const loopDrawn = (loop) => loop && (loop.on ? "on" : "open");
/** What both drawings read off a stage. */
const common = (read, now, state, drive) => {
  const plate = 1e3 * now.a.plateA;
  return {
    feed: mA(feedAmps(drive, now)),
    supply: V(now.supplyV), screens: V(now.screenNodeV), cathode: now.cathodeV ? V(now.cathodeV) : "", bias: V(read.idle.gridV),
    plate: `${plate.toFixed(plate < 100 ? 1 : 0)} mA${state === "full" ? " average" : read.idle.b ? " each" : ""}`,
    drive: `${read.full.amp.toFixed(1)} V peak`, feedback: read.loop.feedbackDb ? `${feedbackText(read.loop)} of feedback at 1 kHz` : "No feedback at 1 kHz",
  };
};

/**
 * @param {object} config
 * @param {ReturnType<typeof import("../models/readouts.js").readouts>} read  with its `loop`
 * @param {object} controls  the front panel's
 * @param {"idle" | "full"} state
 */
export const schematicView = (config, read, controls, state) => (config.sides === 1 ? singleView : pairView)(config, read, controls, state);

/** A single-ended amp's. */
function singleView(config, read, controls, state) {
  const { drive, screen, supply } = config, { preamp: p, volume, tone, stack } = drive, feedback = loopOf(drive), now = read[state];
  const node = nodeVolts(drive, now), { triodes: [a, b] } = preampIdle(drive, node), { first, second } = p, R = (v) => (v ? formatResistance(v) : null), C = (v) => (v ? formatCapacitance(v) : null);
  const pots = { volume, ...(tone && { tone }), ...(stack && { treble: stack.treble, bass: stack.bass, middle: stack.middle }) };
  return {
    layout: {
      single: true, cathode: config.bias.kind === "cathode", stopper: screen.stopper > 0, choke: screen.kind === "choke", suppressor: /^EL/.test(config.tube), resistive: config.load === "resistor",
      plates: drive.node.from === "plates", filtered: supply.r > 0, tone: Boolean(tone), stack: Boolean(stack), feedback: loopDrawn(feedback),
    },
    values: {
      supplyR: R(supply.r), supplyCap: C(supply.c2), triode: p.tube,
      jack: JACK, stopper1: R(first.stopper), plate1: R(first.plate), rk1: R(first.rk), ck1: C(first.ck), out1: C(first.out),
      stopper2: R(second.stopper), bright2: C(second.bright), leak2: R(second.leak), plate2: R(second.plate), rk2: R(second.rk), ck2: C(second.ck), shunt: R(feedback?.shunt),
      ...Object.fromEntries(Object.entries(pots).map(([id, control]) => [id, pot(control)])), bright1: C(volume.bright),
      ...(tone && { toneHigh: C(tone.high), toneLow: C(tone.low) }),
      ...(stack && { stackCap: C(stack.cap), slope: R(stack.slope), bassCap: C(stack.bassCap), middleCap: C(stack.middleCap) }),
    },
    readings: { ...common(read, now, state, drive), preamp: V(node), plateA: V(a.plateV), plateB: V(b.plateV) },
    wipers: Object.fromEntries(Object.entries(pots).map(([id, { taper: law }]) => [id, taper(law, controls[id] / 10)])),
  };
}

function pairView(config, read, controls, state) {
  const { drive, screen, perSide } = config, { inverter: p, cut } = drive, feedback = loopOf(drive), driver = driverOf(drive), now = read[state], node = nodeVolts(drive, now), { beside } = drive.node, load = nodeLoad(drive);
  const wiring = wiringOf(drive, controls), master = { own: drive.master, true: TRUE_MASTER, dual: DUAL_GANG, cross: CROSS_LINE }[wiring], { presence, depth, more } = feedback ?? {};
  const { outs: [outA, outB], driver: driven } = inverterIdle(drive, node), split = p.kind === "cathodyne", cathode = config.bias.kind === "cathode";
  return {
    layout: {
      inverter: p.kind, cathode, cut: Boolean(cut), feedback: loopDrawn(feedback), driver: Boolean(driver), two: perSide === 2, stopper: screen.stopper > 0, choke: screen.kind === "choke", suppressor: /^EL/.test(config.tube), resistive: config.load === "resistor", wiring, presence: presence?.wiring ?? null,
      preamp: load >= FED, beside: beside >= FED,
    },
    values: {
      master: master && pot(master), bright: wiring === "own" && master.bright ? formatCapacitance(master.bright) : null, safety: formatResistance(DUAL_GANG.safety), into: formatCapacitance(p.into), triode: p.tube,
      ...(split ? { plateA: formatResistance(p.plate), rk: formatResistance(p.bias) }
        : { plateA: formatResistance(p.plates[0]), plateB: formatResistance(p.plates[1]), rk: formatResistance(p.rk), second: formatCapacitance(p.second), leakB: formatResistance(p.leakB ?? p.leak), plateCap: p.plateCap && formatCapacitance(p.plateCap) }),
      tail: formatResistance(p.tail), leak: formatResistance(p.leak), across: p.across && formatCapacitance(p.across),
      ...(driver && { driverPlate: formatResistance(driver.plate), driverRk: formatResistance(driver.rk), driverCk: formatCapacitance(driver.ck), blocking: formatCapacitance(BLOCKING) }),
      ...(cut && { cut: pot(cut), cutCap: formatCapacitance(cut.cap) }),
      ...(feedback && { feedbackTap: `${feedback.tap} Ω tap`, shunt: formatResistance(feedback.shunt) }),
      ...(more && { end: formatResistance(more.ends), seriesCap: formatCapacitance(more.seriesCap), shuntCap: formatCapacitance(more.shuntCap) }),
      ...(presence && { presenceCap: presence.cap && formatCapacitance(presence.cap), presence: pot({ pot: feedback.shunt, ...presence }) }),
      ...(depth && { depthCap: formatCapacitance(depth.cap), depth: pot(depth) }),
    },
    readings: {
      ...common(read, now, state, drive), inverter: V(node), preamp: mA(load * node), beside: mA(beside * now.screenNodeV), outA: V(outA), outB: V(outB), driver: driven ? V(driven.plateV) : "",
    },
    wipers: {
      master: master ? taper(master.taper, masterAt(drive, controls) / 10) : 0,
      presence: presence ? taper(presence.taper, controls.presence / 10) : 0,
      cut: cut ? taper(cut.taper, 1 - controls.cut / 10) : 0,
      depth: depth ? taper(depth.taper, controls.depth / 10) : 0,
    },
  };
}
