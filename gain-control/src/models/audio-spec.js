/**
 * The audio spec of one side of the lab: its network (`networkSpec`), V1 ahead
 * of it and a listening amp after it. Structured-cloneable, for the worklet.
 */

import { networkSpec } from "./config.js";
import { v1Stages, v1Load } from "./v1.js";
import { ampStages, ampCab, masterLoudness, v2Grid, AMP_SETTINGS } from "./amps.js";
import { CAB_SPECS } from "../../../src/lab/models/cabs.js";

/** Playback gain (dB) by amp: the default clip through the stock preset at Gain 5, near −20 dBFS after its cab (calcs/p4/levels.mjs). */
const MAKEUP_DB = Object.freeze({ jcm800: -12.7, slo100: -15.5 });
/** The same by circuit, with the amp bypassed. */
const BYPASS_MAKEUP_DB = Object.freeze({ jcm800: 12.1, slo100: 11.7 });

/**
 * @typedef {Object} AmpChoice
 * @property {"jcm800"|"slo100"} amp
 * @property {Partial<typeof AMP_SETTINGS>} [settings]
 * @property {string} [cab]     the amp's own by default, also for a cab without a speaker load
 * @property {boolean} [bypass]  the network and the cab alone
 */

/** The playback gain a side's trim adds to (dB), level-matched over the Master's steps. */
export const makeupDb = (amp, master) => MAKEUP_DB[amp] - masterLoudness(amp, master);
export const bypassMakeupDb = (preset) => BYPASS_MAKEUP_DB[preset];

/**
 * The snapshot's id names all it is built from: V1's parts, the amp, its settings
 * and the speaker. A change of any of them switches lanes with a crossfade; the
 * network's own changes don't touch it. `gridLoad`: V2's grid current on the
 * network, left out in bypass, which is linear.
 * @param {import('./config.js').GainConfig} config
 * @param {AmpChoice} choice
 */
export function audioSpec(config, { amp, settings, cab, bypass = false }, { makeupTrimDb = 0 } = {}) {
  const network = networkSpec(config);
  if (bypass) return { ...network, snapshot: { id: `bypass/${config.preset}`, bypass: true, makeupDb: bypassMakeupDb(config.preset) }, makeupTrimDb };
  const s = { ...AMP_SETTINGS, ...settings }, cabId = CAB_SPECS[cab]?.speaker ? cab : ampCab(amp);
  const { RP, RK, CK } = network.values;
  const v1 = { RP, RK, CK, bPlus: config.bPlus, load: v1Load(config.preset, RP) };
  const post = ampStages(amp, s, CAB_SPECS[cabId].speaker);
  return {
    ...network,
    gridLoad: v2Grid(post),
    snapshot: {
      id: `${amp}/${s.scoop}-${s.presence}-${s.depth}-${s.master}@${cabId}/v1:${RP}:${RK}:${CK ?? "open"}:${config.bPlus}:${v1.load}`,
      pre: v1Stages(v1), post, makeupDb: makeupDb(amp, s.master),
    },
    makeupTrimDb,
  };
}
