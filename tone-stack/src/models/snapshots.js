/**
 * Amp snapshots: fixed gain stages around the tone stack (plain data built by
 * `Snapshot` in dsp/snapshot-chain.js). Linear filters are exact from circuit
 * parts; nonlinear stages use tube load-line curves so stack position and
 * insertion loss drive downstream clipping accurately.
 *
 * Layout (`models/snapshots/`): `stages.js` (shared builders, `DI_VOLTS_PER_FS`,
 * `speakerLoad`), `rc-networks.js` (`rcDivider`, `rcLadder`, `Z`), and one file
 * per amp. Units: volts throughout; power stage normalizes to ±1 into a
 * resistive load, and `makeupDb` (from `npm run voicing`) sets playback level.
 * Stack R_src, output pot/load, and PI Miller cap stay in the stack model.
 */

import { CAB_SPECS } from "../../../src/lab/models/cabs.js";
import { PRESETS } from "./presets.js";
import { BASSMAN_5F6A } from "./snapshots/bassman-5f6a.js";
import { SUPER_LEAD_1959 } from "./snapshots/super-lead-1959.js";
import { TWIN_AB763 } from "./snapshots/twin-ab763.js";
import { JCM800_2203 } from "./snapshots/jcm800-2203.js";
import { SLO_100 } from "./snapshots/slo-100.js";
import { ODS_124 } from "./snapshots/ods-124.js";
import { AC30_TOP_BOOST } from "./snapshots/ac30-tb.js";
import { TWEED_5E3 } from "./snapshots/tweed-5e3.js";

export { DI_VOLTS_PER_FS, speakerLoad } from "../../../src/lab/models/snapshots/stages.js";
export { rcDivider, Z, rcLadder } from "../../../src/lab/models/snapshots/rc-networks.js";

/*
 * Snapshot schema (`SNAPSHOTS`):
 *   blocks          chain strip in signal order ("STACK", drive LEDs, fixed VOL/GAIN)
 *   caption         one-line summary under the strip
 *   levels          drive levels with `makeupDb` (optional `default`, `blocks`, `masterLabel`)
 *   build           (lv, speaker, { bright }) => { pre, post } around the stack
 *   bright          optional Bright toggle (`hasAmpBright`) with `{ title(level) }`
 *   bypassMakeupDb  playback gain for stack-only bypass (`bypassSpec`)
 */

export const SNAPSHOTS = Object.freeze({
  "5f6a": BASSMAN_5F6A,
  "1959": SUPER_LEAD_1959,
  ab763: TWIN_AB763,
  jcm800: JCM800_2203,
  slo100: SLO_100,
  ods124: ODS_124,
  ac30tb: AC30_TOP_BOOST,
  "5e3": TWEED_5E3,
});

export function defaultLevel(presetId) {
  const levels = SNAPSHOTS[presetId].levels;
  return (levels.find((l) => l.default) ?? levels[0]).id;
}

export function levelOf(presetId, levelId) {
  const levels = SNAPSHOTS[presetId].levels;
  return levels.find((l) => l.id === levelId) ?? levels.find((l) => l.id === defaultLevel(presetId));
}

export function blocksOf(presetId, levelId) {
  return levelOf(presetId, levelId).blocks ?? SNAPSHOTS[presetId].blocks;
}

/**
 * Speaker driven by the power stage (falls back to preset's own cab for "off" / user IR).
 * @returns {{ cabId: string, speaker: object }}
 */
export function speakerFor(presetId, cabId) {
  const own = CAB_SPECS[cabId]?.speaker;
  const id = own ? cabId : PRESETS[presetId].cab;
  return { cabId: id, speaker: CAB_SPECS[id].speaker };
}

export function hasAmpBright(presetId) {
  return !!SNAPSHOTS[presetId]?.bright;
}

export function ampBrightTitle(presetId, levelId) {
  return hasAmpBright(presetId) ? SNAPSHOTS[presetId].bright.title(levelOf(presetId, levelId)) : null;
}

const BRIGHT_OFF_TAG = ":bright-off";

/**
 * Structured-cloneable snapshot spec (`amp/level[:bright-off][@cab]`).
 * @param {string} presetId
 * @param {string} [levelId]
 * @param {string} [cabId]
 * @param {{bright?: boolean}} [opts]
 * @returns {import('../../../src/lab/dsp/snapshot-chain.js').SnapshotSpec}
 */
export function snapshotSpec(presetId, levelId, cabId, { bright = true } = {}) {
  const lv = levelOf(presetId, levelId);
  const load = speakerFor(presetId, cabId);
  const off = !bright && hasAmpBright(presetId);
  const { pre, post } = SNAPSHOTS[presetId].build(lv, load.speaker, { bright: !off });
  const suffix = load.cabId === PRESETS[presetId].cab ? "" : `@${load.cabId}`;
  return { id: `${presetId}/${lv.id}${off ? BRIGHT_OFF_TAG : ""}${suffix}`, pre, post, makeupDb: lv.makeupDb };
}

/**
 * Amp bypass spec: stack alone with `bypassMakeupDb` and no snapshot stages.
 * @param {string} presetId
 * @returns {{id: string, bypass: true, makeupDb: number}}
 */
export function bypassSpec(presetId) {
  return { id: `bypass/${presetId}`, bypass: true, makeupDb: SNAPSHOTS[presetId].bypassMakeupDb };
}
