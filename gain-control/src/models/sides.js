/**
 * A/B comparison: two complete setups, one heard and edited, the other drawn
 * on the plot and marked on the schematic. Until A/B is used, B follows A.
 * Each side has its own circuit, listening amp, amp settings, cab and makeup
 * trim. The clip is shared.
 */

import { cloneConfig, configFromPreset } from "./config.js";
import { PRESETS } from "./presets.js";
import { AMP_SETTINGS, ampCab, ampMiller, hasNfbSwitch } from "./amps.js";
import { audioSpec } from "./audio-spec.js";
import { differences, modCount, resetPart, sameNetwork } from "./parts.js";
import { clampTrim } from "../../../src/lab/models/makeup.js";

export const SIDES = Object.freeze(["a", "b"]);
/** The listening amp left out: the network and the cab alone. */
export const BYPASS = "bypass";

/**
 * @typedef {Object} Side
 * @property {import('./config.js').GainConfig} config
 * @property {string} amp  a listening amp (amps.js), or `BYPASS`
 * @property {typeof AMP_SETTINGS & { nfb: boolean }} settings  `nfb`: the feedback closed, on the amps with a switch for it
 * @property {string} cab
 * @property {number} makeupTrimDb
 */

/**
 * @typedef {Object} LabState
 * @property {{a: Side, b: Side}} sides
 * @property {"a"|"b"} active  the side heard and edited
 * @property {boolean} engaged  A/B in use; until then B follows A
 * @property {boolean} knobSync  Gain moves on both sides together
 * @property {boolean} ampLock  a new preset keeps the listening amp and the trim
 * @property {boolean} cabLock  a new preset keeps the cab
 * @property {string|null} clip  the clip or test signal selected; null, the default one
 */

export const matchingAmp = (preset) => PRESETS[preset].amp;

/** The cab goes with the preset: its own amp's, whatever amp plays. */
export const defaultCab = ({ config }) => ampCab(matchingAmp(config.preset));

/** How the preset's own amp plays: its feedback closed, but for the Dual Rectifiers. */
export const stockSettings = (preset) => ({ ...AMP_SETTINGS, nfb: PRESETS[preset].nfb ?? true });
/** Whether the NFB switch is a control of this side: its amp has one, or is only bypassed. */
export const nfbApplies = ({ amp }) => amp === BYPASS || hasNfbSwitch(amp);
/** The feedback goes with the preset, unlike the knobs. An amp without the switch leaves it there. */
function fitNfb(side, keep) {
  if (!keep || !nfbApplies(side)) side.settings.nfb = stockSettings(side.config.preset).nfb;
}

export function newSide(preset) {
  const config = configFromPreset(preset), amp = matchingAmp(config.preset);
  return { config, amp, settings: stockSettings(config.preset), cab: ampCab(amp), makeupTrimDb: 0 };
}

export function cloneSide(side) {
  return { ...side, config: cloneConfig(side.config), settings: { ...side.settings } };
}

export function newLab(a = newSide()) {
  return { sides: { a, b: cloneSide(a) }, active: "a", engaged: false, knobSync: false, ampLock: false, cabLock: false, clip: null };
}

export const otherOf = (id) => (id === "a" ? "b" : "a");

export function engage(lab) {
  if (lab.engaged) return;
  lab.sides.b = cloneSide(lab.sides.a);
  lab.engaged = true;
}

/** The side compared with: the one shown until A/B is used. */
export function comparedSide(lab) {
  return lab.sides[lab.engaged ? otherOf(lab.active) : lab.active];
}

export function copyActive(lab) {
  lab.sides[otherOf(lab.active)] = cloneSide(lab.sides[lab.active]);
  lab.engaged = true;
}

/** The side's Gain onto the other. @returns {boolean} whether it moved */
export function syncGain(lab) {
  const from = lab.sides[lab.active].config.knobs, to = lab.sides[otherOf(lab.active)].config.knobs;
  if (from.gain === to.gain) return false;
  to.gain = from.gain;
  return true;
}

/**
 * V2 is the listening amp's, so its input capacitance is too: CM's default is the
 * amp's, or the preset's own with its matching amp or none. A new default replaces the value.
 */
function fitMiller({ config, amp }) {
  const { preset } = config, cm = amp === BYPASS || amp === matchingAmp(preset) ? PRESETS[preset].parts.CM : ampMiller(amp);
  if (config.defaults.CM === cm) return;
  config.defaults.CM = cm;
  resetPart(config, "CM");
}

/** Loads a preset, with its matching amp and its cab, but for the one locked. */
export function loadPreset(side, preset, { ampLock = false, cabLock = false } = {}) {
  side.config = configFromPreset(preset);
  if (!ampLock) {
    if (side.amp !== BYPASS) side.amp = matchingAmp(preset);
    side.makeupTrimDb = 0;   // a level match made for the old amp means nothing here
  }
  if (!cabLock) side.cab = defaultCab(side);
  fitNfb(side, ampLock);
  fitMiller(side);
}

/** Every part back to its default; the front panel stays. */
export function resetParts(side) {
  const { preset, knobs, brightOn } = side.config;
  side.config = { ...configFromPreset(preset), knobs, brightOn };
  fitMiller(side);
}

/** Another listening amp: its V2's CM. The cab stays, going with the preset. */
export function setAmp(side, amp) {
  side.amp = amp;
  fitNfb(side, true);
  fitMiller(side);
}

export function setTrim(side, db) {
  side.makeupTrimDb = clampTrim(db);
}

export function settingsModified({ config, settings }) {
  const stock = stockSettings(config.preset);
  return Object.keys(stock).some((k) => settings[k] !== stock[k]);
}

/** The controls outside the circuit that differ: "amp", "settings", "trim", "cab". @returns {Set<string>} */
export function rigDifferences(a, b) {
  const out = new Set();
  if (a.amp !== b.amp) out.add("amp");
  if (Object.keys(AMP_SETTINGS).some((k) => a.settings[k] !== b.settings[k]) || (nfbApplies(a) && nfbApplies(b) && a.settings.nfb !== b.settings.nfb)) out.add("settings");
  if (a.makeupTrimDb !== b.makeupTrimDb) out.add("trim");
  if (a.cab !== b.cab) out.add("cab");
  return out;
}

export function sameSide(a, b) {
  return sameNetwork(a.config, b.config) && !differences(b.config, a.config).size && !rigDifferences(a, b).size;
}

/** What the audio plays for a side. */
export function sideSpec(side) {
  const { config, amp, settings, cab, makeupTrimDb } = side;
  const bypass = amp === BYPASS;
  return audioSpec(config, { amp: bypass ? matchingAmp(config.preset) : amp, settings, cab, bypass }, { makeupTrimDb });
}

export const fullName = (preset) => `${PRESETS[preset].maker} ${PRESETS[preset].name}`;

/** A side's name for the plot, with shorter forms for a narrow one (`drawTag` in bode-plot.js). */
export function sideLabel(id, side) {
  const { preset } = side.config, { name } = PRESETS[preset], n = modCount(side.config), letter = id.toUpperCase();
  const mods = n ? ` · ${n} mod${n > 1 ? "s" : ""}` : "";
  return { label: `${letter} · ${fullName(preset)}${mods}`, short: `${letter} · ${name}${mods}`, side: `${letter} · `, name, mods };
}
