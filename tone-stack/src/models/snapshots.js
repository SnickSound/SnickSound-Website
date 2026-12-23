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
import { matchDb } from "./snapshots/loudness.js";

export { DI_VOLTS_PER_FS, speakerLoad } from "../../../src/lab/models/snapshots/stages.js";
export { rcDivider, Z, rcLadder } from "../../../src/lab/models/snapshots/rc-networks.js";

/*
 * Snapshot schema (`SNAPSHOTS`):
 *   blocks          chain strip in signal order ("STACK", drive LEDs, fixed VOL/GAIN)
 *   caption         one-line summary under the strip
 *   levels          drive levels with `makeupDb` (optional `default`, `blocks`, `masterLabel`)
 *   build           (lv, speaker, { bright }) => { pre, post } around the stack
 *   controls        optional knobs of the amp's own outside the stack, 0–10 (`ampControls`):
 *                   { id, label(lv), hint, when?(lv), idleHint?, at(lv), set(v, lv) }, `at` the
 *                   level's position, `set` the level fields a position stands for, `when` the
 *                   levels it does something on
 *   bright          optional Bright switch (`hasAmpBright`): `{ title(level, on), stock }`, `stock` false where it is off by default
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

/** Where an amp's Bright switch is by default (an amp without one counts as on). */
export function ampBrightStock(presetId) {
  return SNAPSHOTS[presetId]?.bright?.stock ?? true;
}

export function ampBrightTitle(presetId, levelId, on = ampBrightStock(presetId)) {
  return hasAmpBright(presetId) ? SNAPSHOTS[presetId].bright.title(levelOf(presetId, levelId), on) : null;
}

/** The amp knobs' step: each position is a version of the amp, crossfaded to. A level's own can sit between two. */
export const AMP_KNOB_STEP = 0.5;

/** Knob positions of the amp's own controls, to the knobs' resolution. */
const dial = (v) => Math.round(v * 100) / 100;

/**
 * The knobs an amp has outside its stack at a drive level, `stock` their positions there;
 * `idle` ones are out of the circuit on it.
 * @returns {{ id: string, label: string, hint: string, stock: number, idle: boolean }[]}
 */
export function ampControls(presetId, levelId) {
  const lv = levelOf(presetId, levelId);
  return (SNAPSHOTS[presetId].controls ?? []).map((c) => {
    const idle = !(c.when?.(lv) ?? true);
    return { id: c.id, label: c.label(lv), hint: idle ? c.idleHint : c.hint, stock: dial(c.at(lv)), idle };
  });
}

/** The settings away from the level's own, in the controls' order. @returns {[string, number][]} */
function changedSettings(presetId, levelId, settings = {}) {
  return ampControls(presetId, levelId).filter((c) => !c.idle && settings[c.id] !== undefined && settings[c.id] !== c.stock).map((c) => [c.id, settings[c.id]]);
}

/** Every knob's position at a level: `settings` over the level's own. @returns {Object<string, number>} */
export function ampSettings(presetId, levelId, settings = {}) {
  return Object.fromEntries(ampControls(presetId, levelId).map((c) => [c.id, settings[c.id] ?? c.stock]));
}

/** The playback gain of a level (dB), loudness matched over its gain and volume knobs. */
export function levelMakeupDb(presetId, levelId, settings) {
  const lv = levelOf(presetId, levelId);
  return changedSettings(presetId, levelId, settings).length
    ? lv.makeupDb + matchDb(presetId, lv.id, ampSettings(presetId, levelId), ampSettings(presetId, levelId, settings)) : lv.makeupDb;
}

/** In a snapshot's id when its Bright switch isn't where it is by default. */
const brightTag = (on) => `:bright-${on ? "on" : "off"}`;

/**
 * Structured-cloneable snapshot spec (`amp/level[:bright-off|:bright-on][~knob:position,…][@cab]`).
 * A volume or gain away from the level's drives the next grid from another impedance, which
 * moves its curve: the shipped files don't have it (audio/tube-data-loader.js).
 * @param {string} presetId
 * @param {string} [levelId]
 * @param {string} [cabId]
 * @param {{bright?: boolean, settings?: Object<string, number>}} [opts]  `bright`: by default, the amp's own
 * @returns {import('../../../src/lab/dsp/snapshot-chain.js').SnapshotSpec}
 */
export function snapshotSpec(presetId, levelId, cabId, { bright, settings } = {}) {
  const lv = levelOf(presetId, levelId);
  const load = speakerFor(presetId, cabId);
  const stockBright = ampBrightStock(presetId), on = hasAmpBright(presetId) ? bright ?? stockBright : stockBright;
  const build = (level) => SNAPSHOTS[presetId].build(level, load.speaker, { bright: on });
  const suffix = load.cabId === PRESETS[presetId].cab ? "" : `@${load.cabId}`, stem = `${presetId}/${lv.id}${on === stockBright ? "" : brightTag(on)}`;
  const changed = changedSettings(presetId, lv.id, settings);
  if (!changed.length) return { id: `${stem}${suffix}`, ...build(lv), makeupDb: lv.makeupDb };
  const set = Object.fromEntries(SNAPSHOTS[presetId].controls.map((c) => [c.id, c.set]));
  return {
    id: `${stem}~${changed.map(([id, v]) => `${id}:${v}`).join()}${suffix}`,
    ...build(Object.assign({ ...lv }, ...changed.map(([id, v]) => set[id](v, lv)))), makeupDb: levelMakeupDb(presetId, lv.id, settings),
  };
}

/** The spec of the drive level a snapshot's knobs started from, or null when none moved. */
export function levelSpecOf({ id }) {
  const parts = /^([^/]+)\/([^:~@]+)(:bright-(?:on|off))?~[^@]*(?:@(.+))?$/.exec(id);
  return parts && snapshotSpec(parts[1], parts[2], parts[4], parts[3] && { bright: parts[3] === brightTag(true) });
}

/**
 * Amp bypass spec: stack alone with `bypassMakeupDb` and no snapshot stages.
 * @param {string} presetId
 * @returns {{id: string, bypass: true, makeupDb: number}}
 */
export function bypassSpec(presetId) {
  return { id: `bypass/${presetId}`, bypass: true, makeupDb: SNAPSHOTS[presetId].bypassMakeupDb };
}
