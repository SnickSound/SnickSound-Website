/**
 * The audio spec of one side of the lab: its network (`networkSpec`), V1 ahead
 * of it, with a pedal or not, and a listening amp after it. Structured-cloneable, for the worklet.
 */

import { networkSpec } from "./config.js";
import { SPARE_PARTS } from "./presets.js";
import { topologyKey } from "./topologies.js";
import { v1Stages, v1Load } from "./v1.js";
import { ampStages, ampCab, masterLoudness, playedSettings, v2Grid } from "./amps.js";
import { CAB_SPECS } from "../../../src/lab/models/cabs.js";

/** Playback gain (dB) by amp: the default clip through the stock preset at Gain 5, near −20 dBFS after its cab (calcs/p5/levels.mjs). */
const MAKEUP_DB = Object.freeze({ jcm800: -12.7, slo100: -15.5, peavey5150: -13.1, plexi: -15.4 });
/** The same with the feedback open, on the Dual Rectifier. */
const OPEN_MAKEUP_DB = Object.freeze({ slo100: -16.8 });
/** By circuit, with the amp bypassed. */
const BYPASS_MAKEUP_DB = Object.freeze({ jcm800: 12.1, slo100: 11.7, peavey5150: 7.1, peavey5150ii: 12.0, dualrec: 16.6, "dualrec-tight": 20.4, plexi: 14.9 });

/**
 * @typedef {Object} AmpChoice
 * @property {string} amp  a listening amp (amps.js)
 * @property {{ scoop?: number, presence?: number, depth?: number, master?: number, nfb?: boolean }} [settings]
 * @property {string} [cab]     the amp's own by default, also for a cab without a speaker load
 * @property {boolean} [bypass]  the network and the cab alone
 * @property {import('./sides.js').PlayedPedal | null} [pedal]  in front of V1. Bypassed, there is no V1 for it to push
 */

/** The playback gain a side's trim adds to (dB), level-matched over the Master's steps. */
export function makeupDb(amp, settings) {
  const { master, nfb } = playedSettings(amp, settings);
  return (nfb ? MAKEUP_DB : OPEN_MAKEUP_DB)[amp] - masterLoudness(amp, master, nfb);
}
export const bypassMakeupDb = (preset) => BYPASS_MAKEUP_DB[preset];

/**
 * The snapshot's id names all it is built from: V1's parts, the pedal and the pickup into it, the amp, its settings
 * and the speaker. A change of any of them switches lanes with a crossfade; the
 * network's own changes don't touch it. `gridLoad`: V2's grid current on the
 * network, left out in bypass, which is linear.
 * @param {import('./config.js').GainConfig} config
 * @param {AmpChoice} choice
 */
export function audioSpec(config, { amp, settings, cab, bypass = false, pedal = null }, { makeupTrimDb = 0 } = {}) {
  const network = networkSpec(config);
  if (bypass) return { ...network, snapshot: { id: `bypass/${config.preset}`, bypass: true, makeupDb: bypassMakeupDb(config.preset) }, makeupTrimDb };
  const s = playedSettings(amp, settings), cabId = CAB_SPECS[cab]?.speaker ? cab : ampCab(amp);
  const { RP, RK, CK } = network.values;
  const v1 = { RP, RK, CK, bPlus: config.bPlus, load: v1Load(config.preset, RP) };
  const post = ampStages(amp, s, CAB_SPECS[cabId].speaker);
  return {
    ...network,
    gridLoad: v2Grid(post),
    snapshot: {
      id: `${amp}/${s.scoop}-${s.presence}-${s.depth}-${s.master}${s.nfb ? "" : "-open"}@${cabId}/v1:${RP}:${RK}:${CK ?? "open"}:${config.bPlus}:${v1.load}${pedal ? `/pedal:${pedal.id}:${Object.values(pedal.knobs).join("-")}@${pedal.pickup}` : ""}`,
      pre: v1Stages(v1, pedal), post, makeupDb: makeupDb(amp, s),
    },
    makeupTrimDb,
  };
}

/** The same spec with one part more or less, the dull cap: another circuit on the same amp, for the rehearsal. */
export function neighbourSpec(spec) {
  const options = { ...spec.options, dullCap: !spec.options.dullCap };
  return { ...spec, key: topologyKey(spec.topology, options), options, values: { CD: SPARE_PARTS.CD, ...spec.values } };
}
