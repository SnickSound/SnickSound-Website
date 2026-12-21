/**
 * A/B comparison: two sides (A and B), where the active side is heard/edited
 * and the other is plotted/marked on the schematic. Until engaged (selected or
 * copied), B follows A. Each side stores config, per-family drive, per-preset
 * amp Bright state, cab id, and makeup trim; INPUT, Output Level, phase view,
 * and Amp bypass are shared.
 */

import {
  configFromPreset, cloneConfig, partsFor, knobsFor, familyOf, resolveSourceRS,
  hasBright, hasMiller, hasSource, hasSwitch, modCount, PRESETS, STACK_SWITCHES, SWITCH_CONTROLS,
} from "./config.js";
import { FAMILIES, fullName } from "./presets.js";
import { defaultLevel, hasAmpBright } from "./snapshots.js";
import { DEFAULT_CAB } from "../../../src/lab/models/cabs.js";

export const SIDES = Object.freeze(["a", "b"]);

/**
 * @typedef {Object} Side
 * @property {import('./config.js').LabConfig} config
 * @property {Object<string, string>} drive  drive level id by family id
 * @property {Object<string, boolean>} ampBright  the amp's Bright switch by preset id (absent: on)
 * @property {string} cab
 * @property {number} makeupTrimDb  playback gain over the calibrated makeup (dB, `MAKEUP_TRIM`)
 */

/**
 * @typedef {Object} LabState
 * @property {{a: Side, b: Side}} sides
 * @property {"a"|"b"} active  the side heard and edited
 * @property {boolean} bypass  Amp bypass, shared by both sides
 * @property {boolean} engaged  A/B in use; until then B follows A (and A is shown)
 * @property {boolean} knobSync  the knobs move together on both sides (`syncKnobPositions`)
 */

export function defaultDrives() {
  return Object.fromEntries(FAMILIES.map((f) => [f.id, defaultLevel(f.presets[0])]));
}

export function presetCab(presetId) {
  return PRESETS[presetId].cab ?? DEFAULT_CAB;
}

/**
 * Makeup trim: a per-side offset over the snapshot's calibrated makeup, after
 * every stage, so it sets loudness only (A/B level matching). Boosts stop at
 * +6 dB: the peak-capped levels have little headroom before the automatic
 * Output Level cut.
 */
export const MAKEUP_TRIM = Object.freeze({ min: -12, max: 6, step: 0.5 });

/** A trim in range, on the step; anything not a number is 0. */
export function clampTrim(db) {
  const v = typeof db === "number" ? db : Number.NaN;
  if (!Number.isFinite(v)) return 0;
  const { min, max, step } = MAKEUP_TRIM;
  return Math.min(max, Math.max(min, Math.round(v / step) * step)) || 0;   // no −0
}

export function newSide(config = configFromPreset(), cab = presetCab(config.preset)) {
  return { config, drive: defaultDrives(), ampBright: {}, cab, makeupTrimDb: 0 };
}

export function cloneSide(side) {
  return {
    config: cloneConfig(side.config), drive: { ...side.drive }, ampBright: { ...side.ampBright }, cab: side.cab,
    makeupTrimDb: side.makeupTrimDb,
  };
}

export function setMakeupTrim(side, db) {
  side.makeupTrimDb = clampTrim(db);
}

export function ampBrightOf(side) {
  const id = side.config.preset;
  return !hasAmpBright(id) || side.ampBright[id] !== false;
}

export function setAmpBright(side, on) {
  const id = side.config.preset;
  if (hasAmpBright(id)) side.ampBright[id] = !!on;
}

export function newLab(a = newSide()) {
  return { sides: { a, b: cloneSide(a) }, active: "a", bypass: false, engaged: false, knobSync: false };
}

export const otherOf = (id) => (id === "a" ? "b" : "a");

export function engage(lab) {
  if (lab.engaged) return;
  lab.sides.b = cloneSide(lab.sides.a);
  lab.engaged = true;
}

export function comparedSide(lab) {
  return lab.engaged ? lab.sides[otherOf(lab.active)] : lab.sides[lab.active];
}

export function levelOfSide(side) {
  return side.drive[familyOf(side.config.preset).id];
}

/**
 * Sync knobs: the side shown's knob positions onto the other side, for every
 * knob both amps have (Volume / Master only when both have that pot).
 * @returns {boolean} whether any position changed
 */
export function syncKnobPositions(lab) {
  const from = lab.sides[lab.active].config, to = lab.sides[otherOf(lab.active)].config;
  const theirs = knobsFor(to.preset);
  let changed = false;
  for (const k of knobsFor(from.preset)) {
    if (!theirs.includes(k) || to.knobs[k] === from.knobs[k]) continue;
    to.knobs[k] = from.knobs[k];
    changed = true;
  }
  return changed;
}

export function copyActive(lab) {
  lab.sides[otherOf(lab.active)] = cloneSide(lab.sides[lab.active]);
  lab.engaged = true;
}

const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));

function samePart(a, b) {
  if (typeof a === "object") return typeof b === "object" && near(a.value, b.value) && a.taper === b.taper;
  return typeof b !== "object" && near(a, b);
}

/** The same source impedance, or neither has a source (the 5E3's is inside its stack). */
function sameSource(a, b) {
  const ra = resolveSourceRS(a), rb = resolveSourceRS(b);
  return ra === undefined || rb === undefined ? ra === rb : near(ra, rb);
}

export function sameStack(a, b) {
  if (a.preset !== b.preset || a.midWiring !== b.midWiring || a.bright !== b.bright || a.miller !== b.miller) return false;
  if (STACK_SWITCHES.some((id) => !!a[id] !== !!b[id])) return false;
  if (!sameSource(a, b)) return false;
  for (const p of partsFor(a.preset)) if (!samePart(a.parts[p.id], b.parts[p.id])) return false;
  for (const k of knobsFor(a.preset)) if (!near(a.knobs[k], b.knobs[k])) return false;
  return true;
}

export function sameSide(a, b) {
  return sameStack(a.config, b.config) && levelOfSide(a) === levelOfSide(b) && ampBrightOf(a) === ampBrightOf(b)
    && a.cab === b.cab && a.makeupTrimDb === b.makeupTrimDb;
}

/**
 * What differs on the side shown (`cfg`) from the other side (`other`):
 * schematic chip ids (parts, RS, MW, BR, ML, the stack switches' chips) and
 * knob names. A part, switch or source the other amp doesn't have counts as different.
 * @returns {{chips: Set<string>, knobs: Set<string>}}
 */
export function differences(cfg, other) {
  const chips = new Set(), knobs = new Set();
  for (const p of partsFor(cfg.preset)) {
    const b = other.parts[p.id];
    if (b === undefined || !samePart(cfg.parts[p.id], b)) chips.add(p.id);
  }
  if (hasSource(cfg) && !sameSource(cfg, other)) chips.add("RS");
  if (cfg.midWiring !== other.midWiring) chips.add("MW");
  if (hasBright(cfg) && (!hasBright(other) || cfg.bright !== other.bright)) chips.add("BR");
  if (hasMiller(cfg) && (!hasMiller(other) || cfg.miller !== other.miller)) chips.add("ML");
  for (const [id, { chip }] of Object.entries(SWITCH_CONTROLS)) {
    if (hasSwitch(cfg, id) && (!hasSwitch(other, id) || !!cfg[id] !== !!other[id])) chips.add(chip);
  }
  for (const k of knobsFor(cfg.preset)) {
    if (other.knobs[k] === undefined || !knobsFor(other.preset).includes(k) || !near(cfg.knobs[k], other.knobs[k])) knobs.add(k);
  }
  return { chips, knobs };
}

/**
 * Formatted side label and shortened variants for narrow plots.
 * @returns {{label: string, short: string, side: string, name: string, mods: string}}
 */
export function sideLabel(id, side) {
  const p = PRESETS[side.config.preset];
  const n = modCount(side.config);
  const mods = n ? ` · ${n} mod${n > 1 ? "s" : ""}` : "";
  const letter = id.toUpperCase();
  return {
    label: `${letter} · ${fullName(p)}${mods}`,
    short: `${letter} · ${p.name}${mods}`,
    side: `${letter} · `, name: p.name, mods,
  };
}
