/**
 * The listening front ends: each amp's preamp and tone stack from Tone Stack Lab, the Mark IIC+'s from Gain
 * Control Lab, up to its phase inverter, as the shared amp engine plays them (lab/dsp/amp-engine.js). Approximate, for hearing the
 * power stage in context; nothing here is plotted. They put out volts, as loaded by the inverter, or at
 * the top lug of the Master ahead of it where there is one: the pot is in the stage's circuit. A
 * single-ended amp is in the stage's circuit whole: its front end is the clip itself, in volts at the jack. The 5E3's ends one
 * triode sooner with its feedback on: that one is then in the circuit too (`driverOf` in drives.js).
 * A sine can also leave the preamp out (`direct`). Its channel, knobs and switches: preamps.js.
 */

import { toneGain } from "../../../src/lab/audio/generators.js";
import { polarity } from "../../../src/lab/dsp/snapshot-chain.js";
import { DI_VOLTS_PER_FS } from "../../../src/lab/models/snapshots/stages.js";
import { ampCab } from "../../../gain-control/src/models/amps.js";
import { audioSpec as gainControlSpec } from "../../../gain-control/src/models/audio-spec.js";
import { configFromPreset as gainControlConfig } from "../../../gain-control/src/models/config.js";
import { PRESETS as GAIN_CONTROLS } from "../../../gain-control/src/models/presets.js";
import { audioSpec, configFromPreset } from "../../../tone-stack/src/models/config.js";
import { PRESETS } from "../../../tone-stack/src/models/presets.js";
import { WIRE } from "../dsp/front-network.js";
import { driverOf } from "./drives.js";
import { TRUE_MASTER, wiringOf } from "./masters.js";
import { preampFront, stockPreamp } from "./preamps.js";

/**
 * The stages ahead of a snapshot's inverter that belong to its old power section, or that this lab's
 * circuit has itself: the presence tilt and the feedback, the inverter's plate low-pass, and its input
 * cap (a high-pass, with a grid's blocking on the 5E3).
 */
const REPLACED = Object.freeze({
  "5e3": ["hp", "block"], "5f6a": ["tilt", "nfb"], ab763: ["hp", "lp", "nfb"], ac30tb: [], 1959: ["tilt", "nfb"],
  jcm800: ["tilt", "nfb"], slo100: ["tilt", "nfb"], mark2cplus: ["hp", "tilt", "tilt", "nfb"], ods124: ["hp", "tilt", "nfb"],
});
/** The triode ahead of a cathodyne, by its snapshot's name for it. */
const DRIVERS = Object.freeze({ "5e3": "V2A" });
/** Gain Control Lab's listening amp behind its circuit, for the amps that come from there. */
const GAIN_CONTROL_AMPS = Object.freeze({ mark2cplus: GAIN_CONTROLS.mark2cplus.amp });
/** Whether an amp's front end is Gain Control Lab's. */
const isGainControl = (id) => Object.hasOwn(GAIN_CONTROL_AMPS, id);
/** The stacks that feed the inverter themselves: its input capacitance is the circuit's here, not theirs. */
const INTO_INVERTER = Object.freeze(["5f6a", "1959", "ac30tb", "jcm800", "slo100"]);
/** Those with no Master: the inverter is their load `RL`, and a true master joins it there. */
const ONTO_LOAD = Object.freeze(["5f6a", "1959", "ac30tb"]);
/** The Masters at the end of a stack, full up: from its top lug on, the pot is the stage's. The ODS's is in its snapshot (preamps.js). */
const OWN_MASTER = Object.freeze({ jcm800: { volume: 10 }, slo100: { volume: 10 } });
/** The 1959's two channels, as its snapshot has them side by side. */
const PLEXI_CHANNELS = Object.freeze(["normal", "lead"]);

export const FRONT_ENDS = Object.freeze(Object.keys(REPLACED));

/** The cab each single-ended amp plays through: the lab has no 1×8 for the 5F1 and the 5F2-A. */
const SINGLE_CABS = Object.freeze({ "5f1": "deluxe-1x12", "5f2a": "deluxe-1x12", "5f1hw": "deluxe-1x12", axp1: "deluxe-1x12" });

/** The cab each amp is voiced with. */
export const cabOf = (id) => SINGLE_CABS[id] ?? (isGainControl(id) ? ampCab(GAIN_CONTROL_AMPS[id]) : PRESETS[id].cab);

/** A sine straight into each power amp (V, peak): three times what its gain at 1 kHz makes full power of, the Master full up. */
const DIRECT_VOLTS = Object.freeze({ "5e3": 53, "5f6a": 11, ab763: 16, ac30tb: 1.5, 1959: 8, jcm800: 8, slo100: 14, mark2cplus: 11, ods124: 9 });
/** The same with the driver in the circuit, at its grid: what makes as much of it at the inverter with the loop open. */
const DRIVER_VOLTS = Object.freeze({ "5e3": 0.9 });

/** No preamp: a wire, `g` volts for full scale. */
const wire = (id, name, g, sign) => ({
  key: WIRE, topology: WIRE, options: {}, preset: id, values: {}, tapers: {}, knobs: {}, makeupTrimDb: 0, sign,
  snapshot: { id: name, pre: [{ type: "gain", g }], post: [], makeupDb: 0 },
});

/** An amp's front end with its preamp in a `state` (preamps.js). */
export function frontFromPreset(id, state = stockPreamp(id)) {
  const c = (isGainControl(id) ? gainControlConfig : configFromPreset)(id), { knobs, ...rest } = preampFront(id, state);
  return { ...c, ...(INTO_INVERTER.includes(id) && { miller: false }), ...rest, knobs: { ...c.knobs, ...knobs, ...OWN_MASTER[id] } };
}

/** A front end that feeds a stage's Master wired `at` (masters.js), its stack loaded by a true one. */
export function frontOnto(front, drive, at) {
  if (wiringOf(drive, at) !== "true" || !ONTO_LOAD.includes(front.preset)) return front;
  return { ...front, parts: { ...front.parts, RL: 1 / (1 / front.parts.RL + 1 / TRUE_MASTER.pot) } };
}
/** Whether the front end's volts already have the Master's track on them, or only the bare inverter. */
export const madeOnPot = (id, drive, at) => !!drive.master || (wiringOf(drive, at) === "true" && ONTO_LOAD.includes(id));

/** A snapshot's id for another version of it: the engine keeps them by it. */
const tagged = (id, tag) => `${id}${id.includes("~") ? "," : "~"}${tag}`;

/** A 1959 snapshot with the guitar in one channel alone: the other plays nothing. */
function pluggedInto(channel, { id, pre, ...rest }) {
  const played = (d) => (d.type === "split" ? { ...d, branches: [d.branches[PLEXI_CHANNELS.indexOf(channel)]] } : d);
  return { ...rest, id: tagged(id, `in:${channel}`), pre: pre.map(played) };
}

/** What stays of the stages ahead of a `driver` that is in the circuit: its grid's blocking, on the network's caps. Its cathode's shelf is the circuit's. */
function upToDriver(driver, post) {
  const at = post.findIndex((d) => d.label === driver);
  if (at < 0) throw new Error(`no ${driver} in the front end`);
  return post.slice(0, at).filter((d) => d.type !== "shelf");
}

/**
 * @param {object} front  a Tone Stack Lab config with its amp's `level`, `settings` and `ampBright`, the one channel `plugged`, and the
 *        `driver` that is in the circuit; or a Gain Control Lab one with its amp's `settings`
 * @returns the engine's spec, its snapshot cut at the inverter and played as above, and `sign`: −1 where the front end inverts
 */
export function frontSpec(front) {
  const spec = isGainControl(front.preset) ? gainControlSpec(front, { amp: GAIN_CONTROL_AMPS[front.preset], settings: front.settings })
    : audioSpec(front, front.level, undefined, { ampBright: front.ampBright, ampSettings: front.settings });
  if (front.plugged) spec.snapshot = pluggedInto(front.plugged, spec.snapshot);
  const { id, pre, post } = spec.snapshot, { driver } = front;
  const at = post.findIndex((d) => d.label === "PI"), own = REPLACED[front.preset], cut = post.slice(at - own.length, at).map((d) => d.type);
  if (at < 0 || cut.join() !== own.join()) throw new Error(`${front.preset}: its front end no longer ends where this lab takes over (${cut})`);
  const kept = driver ? upToDriver(driver, post) : post.slice(0, at - own.length);
  return { ...spec, snapshot: { ...spec.snapshot, id: driver ? tagged(id, `to:${driver}`) : id, post: kept, makeupDb: 0 }, sign: polarity(pre) * polarity(kept) };
}

/**
 * An amp's front end, its preamp in a `state`, ready to feed the stage's Master as it is wired: its `spec`, to build, a `key` that is
 * the same for the same one, and where its stack's `knobs` are, which the engine turns within it.
 * `direct`: the lab's sine without the preamp, the same way up as through it.
 */
export function frontOf({ id, drive }, at, { state, direct = false } = {}) {
  if (drive.preamp) return { key: id, spec: () => wire(id, id, DI_VOLTS_PER_FS, 1), knobs: {} };
  const driver = driverOf(drive) ? DRIVERS[id] : null, own = { ...frontFromPreset(id, state), ...(driver && { driver }) }, name = `${id} direct${driver ? ` to ${driver}` : ""}`, keyOf = (front) => JSON.stringify({ ...front, knobs: undefined });
  if (direct) return { key: `${name} ${keyOf(own)}`, spec: () => wire(id, name, (driver ? DRIVER_VOLTS : DIRECT_VOLTS)[id] / toneGain("sine"), frontSpec(own).sign), knobs: {} };
  const onto = frontOnto(own, drive, at);
  return { key: keyOf(onto), spec: () => frontSpec(onto), knobs: onto.knobs };
}
