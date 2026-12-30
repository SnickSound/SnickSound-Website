/**
 * The audio spec of one side of the lab: its network (`networkSpec`), V1 ahead
 * of it, with a pedal or not, and a listening amp after it. Structured-cloneable, for the worklet.
 */

import { networkSpec } from "./config.js";
import { PRESETS, SPARE_PARTS } from "./presets.js";
import { topologyKey } from "./topologies.js";
import { v1Stages, v1Load } from "./v1.js";
import { ampStages, ampCab, masterLoudness, playedSettings, settingsKey, v2Grid } from "./amps.js";
import { CAB_SPECS } from "../../../src/lab/models/cabs.js";

/** Playback gain (dB) by amp: the default clip through the stock preset at Gain 5, near −20 dBFS after its cab (calcs/p5/levels.mjs), the Mark's at its own Volume 1. */
const MAKEUP_DB = Object.freeze({ jcm800: -12.0, slo100: -16.3, peavey5150: -13.8, plexi: -15.5, mark2c: -13.9 });
/** The same with the feedback open, on the Dual Rectifier. */
const OPEN_MAKEUP_DB = Object.freeze({ slo100: -17.7 });
/** By circuit, with the amp bypassed. */
const BYPASS_MAKEUP_DB = Object.freeze({ jcm800: 13.4, slo100: 15.9, peavey5150: 11.8, peavey5150ii: 16.4, dualrec: 19.2, "dualrec-tight": 22.7, plexi: 16.5, mark2cplus: 22.5 });

/**
 * @typedef {Object} AmpChoice
 * @property {string} amp  a listening amp (amps.js)
 * @property {Object<string, number|boolean>} [settings]  the amp's own (amps.js), and `nfb`; any left out at its default
 * @property {string} [cab]     its own (`ownCab`) by default, also for a cab without a speaker load
 * @property {boolean} [bypass]  the network and the cab alone
 * @property {import('./sides.js').PlayedPedal | null} [pedal]  in front of V1. Bypassed, there is no V1 for it to push
 */

/** The playback gain a side's trim adds to (dB), level-matched over the Master's steps. */
export function makeupDb(amp, settings) {
  const s = playedSettings(amp, settings);
  return (s.nfb ? MAKEUP_DB : OPEN_MAKEUP_DB)[amp] - masterLoudness(amp, s);
}
export const bypassMakeupDb = (preset) => BYPASS_MAKEUP_DB[preset];

/** The cab an amp plays through on a preset: a Dual Rectifier brings its own to the SLO it plays through. */
export const ownCab = (preset, amp) => (PRESETS[preset].amp === amp && PRESETS[preset].cab) || ampCab(amp);

/** What bypasses V1's cathode (F): its cap, and the Bass Shift's once closed, which leaves nothing in series with it. */
function cathodeBypass({ values: { CK, CK2 }, options }) {
  return options.bassShift ? (CK ?? 0) + CK2 : CK;
}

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
  const s = playedSettings(amp, settings), cabId = CAB_SPECS[cab]?.speaker ? cab : ownCab(config.preset, amp);
  const { RP, RK } = network.values, CK = cathodeBypass(network), source = PRESETS[config.preset].inputSource;
  const v1 = { RP, RK, CK, bPlus: config.bPlus, load: v1Load(config.preset, RP), source };
  const post = ampStages(amp, s, CAB_SPECS[cabId].speaker);
  return {
    ...network,
    gridLoad: v2Grid(post),
    snapshot: {
      id: `${amp}/${settingsKey(amp, s)}@${cabId}/v1:${RP}:${RK}:${CK ?? "open"}:${config.bPlus}:${v1.load}${source ? `:from${source}` : ""}${pedal ? `/pedal:${pedal.id}:${Object.values(pedal.knobs).join("-")}@${pedal.pickup}` : ""}`,
      pre: v1Stages(v1, pedal), post, makeupDb: makeupDb(amp, s),
    },
    makeupTrimDb,
  };
}

const NEIGHBOUR = Object.freeze({ gain: Object.freeze({ branch: "dullCap", part: "CD" }), stack: Object.freeze({ branch: "volumeFeed", part: "RSV" }) });
/** The same spec with one part more or less: another circuit on the same amp, for the rehearsal. */
export function neighbourSpec(spec) {
  const { branch, part } = NEIGHBOUR[spec.topology], options = { ...spec.options, [branch]: !spec.options[branch] };
  return { ...spec, key: topologyKey(spec.topology, options), options, values: { [part]: SPARE_PARTS[part], ...spec.values } };
}
