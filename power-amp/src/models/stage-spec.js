/** A stage's config, solved for the bench, as what the sound engine plays (dsp/power-engine.js). */

import { StageResponse, magnitude } from "../dsp/stage-response.js";
import { StageSystem } from "../dsp/stage-system.js";
import { stageProgram } from "../dsp/stage-program.js";
import { driverOf } from "./drives.js";
import { madeOnPot } from "./front-ends.js";
import { levelGain } from "./masters.js";
import { singleCircuit } from "./single-circuit.js";
import { stageCircuit } from "./stage-circuit.js";

const circuitWith = (config, ...rest) => (config.sides === 1 ? singleCircuit : stageCircuit)(config, ...rest);

/** Speakers wound for other ohms than their own, by speaker, then ohms: `sourceOf` knows them apart by the object. */
const wound = new WeakMap();
const resistors = new Map();
/** What the stage drives, of the config's nominal impedance: a cab's speaker, the same cone with its coil wound for it, or a plain resistor. */
export function speakerFor({ speaker: ohms, load }, speaker) {
  if (load === "resistor") {
    if (!resistors.has(ohms)) resistors.set(ohms, Object.freeze({ ohms }));
    return resistors.get(ohms);
  }
  const k = ohms / (speaker.nominalOhm ?? ohms);
  if (k === 1) return speaker;
  if (!wound.has(speaker)) wound.set(speaker, new Map());
  const all = wound.get(speaker);
  if (!all.has(ohms)) all.set(ohms, Object.freeze({ ...speaker, nominalOhm: ohms, reOhm: k * speaker.reOhm, leH: k * speaker.leH, rlOhm: k * speaker.rlOhm }));
  return all.get(ohms);
}

/** The stage's small-signal behaviour, with its inverter and loop. Continuous time: the rate only builds the system. */
export const stageResponse = (config, bench, speaker, controls) => new StageResponse(new StageSystem(circuitWith(config, bench, speaker, controls), 192000));

/**
 * Feedback (dB) and output impedance (Ω) at 1 kHz, on the load's nominal ohms. With a Master after the
 * inverter all but shut, what is left at the speaker comes round through the feedback's own resistors, and
 * would count as less than none.
 */
export function loopFigures(config, bench, cabSpeaker, controls) {
  const speaker = speakerFor(config, cabSpeaker), r = stageResponse(config, bench, speaker, controls);
  return { feedbackDb: Math.max(0, r.feedbackDb(1000)), outputOhm: magnitude(r.outputZ(1000, speaker)), loadOhm: config.speaker };
}

/** Parts whose change jolts the transformer, or the gain, as the feedback's switch does: the sound dips around it. */
const ABRUPT = ["tube", "perSide", "tap", "speaker", "load", "primary"];
export const isAbrupt = (from, to) => ABRUPT.some((k) => from[k] !== to[k]) || from.drive.feedback.on !== to.drive.feedback.on;

/** By bench: `sourceOf`'s last answer. */
const sources = new WeakMap();

/**
 * What the circuit's own source must give for each of the front end's volts (`lift`), and which way the
 * stage turns them (`sign`). Both from the stage as the front end sees it with every control at stock, the
 * Master full up: the source stays put while a knob turns, so what the knob does is heard. A single-ended
 * amp is driven at its jack, in volts, and its two triodes leave them the right way up.
 */
function sourceOf(system, config, bench, speaker, onPot) {
  if (config.sides === 1) return { lift: 1, sign: 1 };
  const had = sources.get(bench);
  if (had?.speaker === speaker && had.onPot === onPot) return had;
  const r = new StageResponse(system, stageCircuit(config, bench, speaker, { wiring: onPot ? "true" : "level", master: 10 }));
  const now = { speaker, onPot, lift: 1 / r.reach(driverOf(config.drive) ? "gd" : onPot ? "mt" : "ga", 1000), sign: Math.sign(r.gain(1000)[0]) };
  sources.set(bench, now);
  return now;
}

/**
 * @param {object} config
 * @param {import("../dsp/static-stage.js").StaticStage} bench  the same config's
 * @param {number} fullV  the speaker's peak volts at the stock stage's full power: digital full scale before `makeupDb`. An edited stage
 *        keeps it, so that one with less power is heard with less
 * @param {{ speaker: object, fs: number, controls?: object, makeupDb?: number, front?: string }} o  `fs` the stage's own rate,
 *        `front` the front end that feeds it, its own amp's where left out
 * @returns { stage, master }  what the engine plays (`setStage`, `setMaster`)
 */
export function stageSpec(config, bench, fullV, { speaker, fs, controls, makeupDb = 0, front = config.id }) {
  const wired = speakerFor(config, speaker), system = new StageSystem(circuitWith(config, bench, wired, controls), fs);
  const { lift, sign } = sourceOf(system, config, bench, wired, madeOnPot(front, config.drive, controls));
  return {
    stage: { program: stageProgram(system), lift, level: (sign * 10 ** (makeupDb / 20)) / fullV },
    master: levelGain(config.drive, controls),
  };
}
