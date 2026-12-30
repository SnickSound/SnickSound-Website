/**
 * A/B comparison: two complete setups, one heard and edited, the other drawn
 * on the plot and marked on the schematic. Until A/B is used, B follows A.
 * Each side has its own circuit, pedal, listening amp, amp settings, cab and makeup
 * trim. The clip is shared.
 */

import { cloneConfig, configFromPreset } from "./config.js";
import { PRESETS } from "./presets.js";
import { STOCK_SETTINGS, ampMiller, ampSettings, hasNfbSwitch } from "./amps.js";
import { audioSpec, ownCab } from "./audio-spec.js";
import { DEFAULT_PEDAL, PEDAL_IDS, stockKnobs } from "./pedals.js";
import { differences, modCount, resetPart, sameNetwork } from "./parts.js";
import { DEFAULT_MIC, micsDiffer } from "../../../src/lab/models/cabs.js";
import { clampTrim } from "../../../src/lab/models/makeup.js";
import { DEFAULT_PICKUP } from "../../../src/lab/models/pickups.js";

export const SIDES = Object.freeze(["a", "b"]);
/** The listening amp left out: the network and the cab alone. */
export const BYPASS = "bypass";

/**
 * @typedef {{ id: string, knobs: Object<string, number>, pickup: string }} PlayedPedal  one in front of V1, its knobs 0..10 (pedals.js),
 *          and the pickup on the guitar it loads
 *
 * @typedef {Object} Pedal
 * @property {boolean} on
 * @property {string} id  the one selected, on or not
 * @property {Object<string, Object<string, number>>} knobs  every pedal's own, by its id: each keeps its place while another is tried
 */

/**
 * @typedef {Object} Side
 * @property {import('./config.js').GainConfig} config
 * @property {string} amp  a listening amp (amps.js), or `BYPASS`
 * @property {typeof STOCK_SETTINGS & { nfb: boolean }} settings  every amp's own. `nfb`: the feedback closed, on the amps with a switch for it
 * @property {string} cab
 * @property {string} mic  where the cab's mic sits (`MICS`): kept from one cab, or preset, to another
 * @property {number} makeupTrimDb
 * @property {Pedal} pedal  a new preset keeps it, as a guitarist's own
 */

/**
 * @typedef {Object} LabState
 * @property {{a: Side, b: Side}} sides
 * @property {"a"|"b"} active  the side heard and edited
 * @property {boolean} engaged  A/B in use; until then B follows A
 * @property {boolean} knobSync  the gain control's knobs move on both sides together
 * @property {boolean} ampLock  a new preset keeps the listening amp and the trim
 * @property {boolean} cabLock  a new preset keeps the cab
 * @property {string|null} clip  the clip or test signal selected; null, the default one
 */

export const matchingAmp = (preset) => PRESETS[preset].amp;

/** The cab goes with the preset: its own, whatever amp plays. */
export const defaultCab = ({ config }) => ownCab(config.preset, matchingAmp(config.preset));

/** How the preset's own amp plays: its feedback closed, but for the Dual Rectifiers. */
export const stockSettings = (preset) => ({ ...STOCK_SETTINGS, nfb: PRESETS[preset].nfb ?? true });
/** The settings of the amp a side plays, or of its own while bypassed, but for the NFB switch. */
export const settingsOf = ({ amp, config }) => ampSettings(amp === BYPASS ? matchingAmp(config.preset) : amp);
/** Whether the NFB switch is a control of this side: its amp has one, or is only bypassed. */
export const nfbApplies = ({ amp }) => amp === BYPASS || hasNfbSwitch(amp);
/** The feedback goes with the preset, unlike the knobs. An amp without the switch leaves it there. */
function fitNfb(side, keep) {
  if (!keep || !nfbApplies(side)) side.settings.nfb = stockSettings(side.config.preset).nfb;
}

const newPedal = () => ({ on: false, id: DEFAULT_PEDAL, knobs: Object.fromEntries(PEDAL_IDS.map((id) => [id, stockKnobs(id)])) });
const clonePedal = ({ on, id, knobs }) => ({ on, id, knobs: Object.fromEntries(Object.entries(knobs).map(([k, v]) => [k, { ...v }])) });

export function newSide(preset) {
  const config = configFromPreset(preset), amp = matchingAmp(config.preset);
  return { config, amp, settings: stockSettings(config.preset), cab: ownCab(config.preset, amp), mic: DEFAULT_MIC, makeupTrimDb: 0, pedal: newPedal() };
}

export function cloneSide(side) {
  return { ...side, config: cloneConfig(side.config), settings: { ...side.settings }, pedal: clonePedal(side.pedal) };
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

/** The side's knobs onto the other, those it has too. @returns {boolean} whether any moved */
export function syncKnobs(lab) {
  const from = lab.sides[lab.active].config.knobs, to = lab.sides[otherOf(lab.active)].config.knobs;
  const moved = Object.keys(to).filter((k) => Object.hasOwn(from, k) && from[k] !== to[k]);
  for (const k of moved) to[k] = from[k];
  return moved.length > 0;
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
  const { preset, knobs, brightOn, switches } = side.config;
  side.config = { ...configFromPreset(preset), knobs, brightOn, switches };
  fitMiller(side);
}

/** Another listening amp: its V2's CM. The cab stays, going with the preset. */
export function setAmp(side, amp) {
  side.amp = amp;
  fitNfb(side, true);
  fitMiller(side);
}

/** Picks a pedal, and switches it on. */
export function setPedal(side, id) {
  side.pedal.id = id;
  side.pedal.on = true;
}

/** The selected pedal's knobs. */
export const pedalKnobs = ({ pedal }) => pedal.knobs[pedal.id];

/** The pedal V1 hears, or null: switched off, or the amp bypassed and V1 with it. @returns {PlayedPedal | null} */
export function playedPedal(side, pickup = DEFAULT_PICKUP) {
  return side.pedal.on && side.amp !== BYPASS ? { id: side.pedal.id, knobs: pedalKnobs(side), pickup } : null;
}

export function setTrim(side, db) {
  side.makeupTrimDb = clampTrim(db);
}

export function settingsModified(side) {
  const { config, settings } = side, stock = stockSettings(config.preset);
  return [...settingsOf(side), "nfb"].some((k) => settings[k] !== stock[k]);
}

/** The controls outside the circuit that differ: "amp", "settings", "trim", "cab", "mic", "pedal". @returns {Set<string>} */
export function rigDifferences(a, b) {
  const out = new Set();
  if (a.amp !== b.amp) out.add("amp");
  if (settingsOf(a).some((k) => a.settings[k] !== b.settings[k]) || (nfbApplies(a) && nfbApplies(b) && a.settings.nfb !== b.settings.nfb)) out.add("settings");
  if (a.makeupTrimDb !== b.makeupTrimDb) out.add("trim");
  if (a.cab !== b.cab) out.add("cab");
  if (micsDiffer(a, b)) out.add("mic");
  const p = a.pedal, q = b.pedal, knobs = pedalKnobs(b);
  if (p.on !== q.on || p.id !== q.id || Object.entries(pedalKnobs(a)).some(([k, v]) => knobs[k] !== v)) out.add("pedal");
  return out;
}

export function sameSide(a, b) {
  return sameNetwork(a.config, b.config) && !differences(b.config, a.config).size && !rigDifferences(a, b).size;
}

/** What the audio plays for a side. `pickup`: the clip's, for a pedal to load; left out, as for a test signal, the nominal one. */
export function sideSpec(side, pickup) {
  const { config, amp, settings, cab, makeupTrimDb } = side;
  const bypass = amp === BYPASS;
  return audioSpec(config, { amp: bypass ? matchingAmp(config.preset) : amp, settings, cab, bypass, pedal: playedPedal(side, pickup) }, { makeupTrimDb });
}

export const fullName = (preset) => `${PRESETS[preset].maker} ${PRESETS[preset].name}`;

/** A side's name for the plot, with shorter forms for a narrow one (`drawTag` in bode-plot.js). */
export function sideLabel(id, side) {
  const { preset } = side.config, { name } = PRESETS[preset], n = modCount(side.config), letter = id.toUpperCase();
  const mods = n ? ` · ${n} mod${n > 1 ? "s" : ""}` : "";
  return { label: `${letter} · ${fullName(preset)}${mods}`, short: `${letter} · ${name}${mods}`, side: `${letter} · `, name, mods };
}
