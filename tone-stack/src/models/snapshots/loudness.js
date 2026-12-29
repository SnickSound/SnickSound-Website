/**
 * Loudness match over the amps' gain and volume knobs (`ampControls`): the playback gain
 * (dB) that brings each position to the level voicing sets for the drive levels, -20 dBFS
 * RMS on the Strat DI with its peaks capped, so a cleaner position can play a little
 * quieter. Measured by `npm run loudness`; only differences are used, over a drive level's
 * own makeup. Run it again after revoicing an amp's preamp or power stage.
 * Presence, Cut and Depth move it by about 1 dB at most and are left out.
 */

import { taper, inverseTaper } from "../../../../src/lab/models/tapers.js";

/** Knob positions of the tables' columns; between two, linear in dB over the position's log. */
export const MATCH_DIALS = Object.freeze([0.25, 0.5, 1, 1.5, 2, 3, 4, 5, 5.5, 6, 7, 8, 9, 10]);

const JCM800_HI = [-7.4, -8.1, -10.4, -11.7, -12.5, -13.4, -13.9, -14.3, -14.9, -15.1, -15.3, -15.4, -15.4, -15.5];
const ODS_MASTER_OD = [11.3, 5.3, -0.6, -4.0, -6.4, -9.6, -11.8, -13.4, -16.0, -17.2, -18.3, -18.8, -19.1, -19.3];
/** LEVEL into OD2, where the inverter is still clean: OD2's output against it. */
const ODS_LEVEL_OD = [22.9, 17.2, 12.9, 11.7, 11.2, 10.7, 10.5, 10.4, 10.2, 10.1, 10.0, 9.9, 10.0, 10.1];

/** The 1959, both volumes together. */
const PLEXI_VOLUMES = [-7.9, -10.3, -12.8, -13.8, -14.4, -14.9, -15.2, -15.4, -15.7, -15.8, -15.9, -15.9, -15.9, -15.9];

/** By amp, then by drive level where its channel has a table of its own ("*": all of them). */
const TABLES = Object.freeze({
  "5f6a": { "*": { gain: [8.0, 2.1, -3.3, -5.9, -7.3, -8.4, -9.5, -10.6, -12.8, -13.8, -14.7, -15.3, -15.7, -16.0] } },
  jcm800: {
    lo: { gain: [20.4, 14.4, 7.2, 3.8, 1.5, -1.3, -2.9, -3.9, -5.7, -5.9, -6.3, -6.6, -6.8, -7.0] },
    "hi-low": { gain: JCM800_HI }, "hi-high": { gain: JCM800_HI },
  },
  slo100: {
    clean: { gain: [21.7, 15.7, 9.7, 6.3, 3.9, 0.6, -1.4, -2.9, -6.1, -7.1, -7.9, -9.2, -10.4, -11.3] },
    crunch: { gain: [-0.5, -4.9, -7.2, -7.8, -8.5, -10.5, -11.7, -12.5, -14.1, -14.7, -15.2, -15.5, -15.6, -15.7] },
    od: { gain: [-12.6, -14.1, -15.0, -15.3, -15.5, -15.7, -15.8, -15.8, -16.0, -16.0, -16.1, -16.2, -16.2, -16.2] },
  },
  ods124: { clean: { master: [4.0, -1.8, -7.0, -9.3, -10.3, -11.3, -13.0, -14.1, -15.9, -16.8, -17.7, -18.2, -18.6, -18.8] } },
  ac30tb: { "*": { gain: [-11.7, -15.3, -17.5, -18.3, -18.8, -19.2, -19.3, -19.4, -19.5, -19.5, -19.6, -19.6, -19.6, -19.6] } },
});

/** A table at a knob position; under its first column, that one's (0 is silent). */
function at(table, dial) {
  const last = MATCH_DIALS.length - 1, d = Math.min(MATCH_DIALS[last], Math.max(MATCH_DIALS[0], dial));
  let i = 0;
  while (i < last - 1 && MATCH_DIALS[i + 1] < d) i++;
  const lo = MATCH_DIALS[i], hi = MATCH_DIALS[i + 1];
  return table[i] + ((table[i + 1] - table[i]) * Math.log(d / lo)) / Math.log(hi / lo);
}

/** Where ODS_MASTER_OD was measured: the OD's Level and Ratio, and the master's taper (snapshots/ods-124.js). */
const ODS_AT = Object.freeze({ level: 2, ratio: 4, masterTaper: "A15" });

/**
 * The ODS's OD: past OD2, LEVEL, RATIO and MASTER are one drive into the inverter, so the
 * three together stand for one position of the master. Below the table it is linear.
 */
function odsOd({ level, ratio, master }) {
  const least = MATCH_DIALS[0], up = at(ODS_LEVEL_OD, ODS_AT.level) - at(ODS_LEVEL_OD, level);
  const share = taper(ODS_AT.masterTaper, Math.max(master, least) / 10) * (Math.max(ratio, least) / ODS_AT.ratio) * 10 ** (up / 20);
  const dial = 10 * inverseTaper(ODS_AT.masterTaper, share);
  return at(ODS_MASTER_OD, dial) + Math.max(0, 20 * Math.log10(least / dial));
}

/** The 1959's channels add up at V2A's grid: the two volumes count as one at their mean share of the track. */
function plexi({ normal, lead }) {
  const share = (taper("A", normal / 10) + taper("A", lead / 10)) / 2;
  return at(PLEXI_VOLUMES, 10 * inverseTaper("A", share));
}

function gainDb(presetId, levelId, settings) {
  if (presetId === "1959") return plexi(settings);
  if (presetId === "ods124" && levelId === "od") return odsOd(settings);
  const own = TABLES[presetId], tables = own?.[levelId] ?? own?.["*"] ?? {};
  return Object.entries(tables).reduce((db, [id, table]) => db + at(table, settings[id]), 0);
}

/** The playback gain (dB) that `settings` need over a level's own (`stock`): every knob's position in both. */
export function matchDb(presetId, levelId, stock, settings) {
  return gainDb(presetId, levelId, settings) - gainDb(presetId, levelId, stock);
}
