/**
 * Shareable links: the whole lab state in the query string, `v=1`.
 *
 * Side A's keys are plain, side B's start with `b.` and are written only when
 * A/B is in use and B differs. Anything at its preset or default value is left
 * out, apart from `p` and `g`.
 *
 *   p             circuit preset
 *   g             Gain, 0..10
 *   vb            V1's supply (V)
 *   tr, md, ba    Treble, Middle and Bass, 0..10, where the gain control is a tone stack
 *   rp, rk, ck …  a part's value: its id in lower case (`PARTS` in models/parts.js)
 *   rgpt, r1t …   a pot's taper: its part's key and a t
 *   on, off       parts in or out of the circuit against the preset: ids joined by "-"
 *   pk, br        what the peaker and the bright branch are made of
 *   bs            the Bright switch, 0 or 1
 *   tsh, bsh      the Treble Shift and the Bass Shift
 *   amp           listening amp, or `bypass`
 *   sc, pr, dp, ms  its Scoop, Presence, Depth and Master, 0..10
 *   ld, lm, mm    the Mark's Lead Drive, Lead Master and Master
 *   e1 … e5       its graphic EQ's sliders (dB), low to high
 *   lb, de, eq    its Lead Bright, Deep and EQ switches, 0 or 1
 *   nf            its NFB switch, 0 or 1, on the amps that have one
 *   cab           cab, when not the preset's
 *   mic           its mic position, when not Medium
 *   mk            makeup trim (dB)
 *   pd            the pedal in front of V1
 *   ps            its switch, 0 when it is off
 *   pg, pt, pl    its gain, tone and level, 0..10, whatever the pedal calls them
 * Shared:
 *   ab=b          side B shown
 *   clip          input clip or test signal
 *
 * A user's own files are never in a link, nor their pickup type. Decoding checks every value, falls
 * back to the preset's, and ignores keys it doesn't know, so new ones can be
 * added without a new version.
 */

import { PRESETS, DEFAULT_PRESET } from "../models/presets.js";
import { PEAKER_MODES, BRIGHT_MODES } from "../models/topology-gain.js";
import { BRANCHES } from "../models/config.js";
import { B_PLUS, hasPart, modeChipsOf, partsOf, samePart, stockValue, partValue } from "../models/parts.js";
import { AMP_IDS } from "../models/amps.js";
import { EQ_BANDS, EQ_RANGE_DB } from "../models/graphic-eq.js";
import { DEFAULT_PEDAL, PEDAL_IDS, PEDAL_STEP, stockKnobs } from "../models/pedals.js";
import { BYPASS, cloneSide, defaultCab, matchingAmp, newLab, newSide, nfbApplies, pedalKnobs, sameSide, setAmp, setPedal, setTrim, settingsOf, stockSettings } from "../models/sides.js";
import { CLIPS, TEST_SIGNALS, USER_IR_ID } from "../../../src/lab/audio/assets.js";
import { DEFAULT_MIC, hasMics, linkedCab, linkedMic } from "../../../src/lab/models/cabs.js";
import { TAPERS } from "../../../src/lab/models/tapers.js";
import { parseValue, encodeValue } from "../../../src/lab/models/units.js";

export const URL_FORMAT_VERSION = 1;
const B_PREFIX = "b.";
const V1_SUPPLY_KEY = "vb", NFB_KEY = "nf";
const KNOB_KEYS = Object.freeze({ gain: "g", treble: "tr", mid: "md", bass: "ba" });
const SWITCH_KEYS = Object.freeze({ trebleShift: "tsh", bassShift: "bsh" });
const MODES = Object.freeze({ peaker: { key: "pk", values: PEAKER_MODES }, bright: { key: "br", values: BRIGHT_MODES } });
const SETTING_KEYS = Object.freeze({
  scoop: "sc", presence: "pr", depth: "dp", master: "ms", leadDrive: "ld", leadMaster: "lm", mainMaster: "mm", pullBright: "lb", pullDeep: "de", eq: "eq",
  ...Object.fromEntries(EQ_BANDS.map(({ id }, i) => [id, `e${i + 1}`])),
});
const isBand = (setting) => EQ_BANDS.some(({ id }) => id === setting);
const PEDAL_KEY = "pd", PEDAL_SWITCH_KEY = "ps", PEDAL_KNOB_KEYS = Object.freeze({ gain: "pg", tone: "pt", level: "pl" });

const keyOf = (id) => (id === B_PLUS ? V1_SUPPLY_KEY : id.toLowerCase());
const taperKey = (id) => `${keyOf(id)}t`;
const branchKeys = Object.freeze(Object.fromEntries(Object.entries(BRANCHES).map(([branch, id]) => [keyOf(id), branch])));
const round = (x, digits) => Math.round(x * 10 ** digits) / 10 ** digits;

function writeSide(q, prefix, side) {
  const set = (k, v) => q.append(prefix + k, String(v)), { config } = side, preset = PRESETS[config.preset];
  set("p", config.preset);
  for (const [knob, v] of Object.entries(config.knobs)) if (knob === "gain" || v !== preset.knobs[knob]) set(KNOB_KEYS[knob], round(v, 2));
  for (const { id, kind } of partsOf(config)) {
    const now = partValue(config, id), stock = stockValue(config, id);
    if (samePart(now, stock)) continue;
    if (kind === "V") set(keyOf(id), round(now, 1));
    else if (kind !== "pot") set(keyOf(id), encodeValue(now));
    else {
      if (!samePart(now.value, stock.value)) set(keyOf(id), encodeValue(now.value));
      if (now.taper !== stock.taper) set(taperKey(id), now.taper);
    }
  }
  const changed = (on) => Object.entries(branchKeys).filter(([, b]) => hasPart(config, BRANCHES[b]) && config.branches[b] === on && preset.branches.includes(b) !== on).map(([k]) => k);
  for (const [key, on] of [["on", true], ["off", false]]) if (changed(on).length) set(key, changed(on).join("-"));
  for (const [, option] of modeChipsOf(config)) if (config[option] !== preset[option]) set(MODES[option].key, config[option]);
  if (config.brightOn !== preset.brightOn) set("bs", config.brightOn ? 1 : 0);
  for (const [id, on] of Object.entries(config.switches)) if (on !== preset.switches[id]) set(SWITCH_KEYS[id], on ? 1 : 0);
  if (side.amp !== matchingAmp(config.preset)) set("amp", side.amp);
  const stockAmp = stockSettings(config.preset);
  for (const s of settingsOf(side)) if (side.settings[s] !== stockAmp[s]) set(SETTING_KEYS[s], Number(side.settings[s]));
  if (side.settings.nfb !== stockAmp.nfb) set(NFB_KEY, side.settings.nfb ? 1 : 0);
  if (side.cab !== defaultCab(side) && side.cab !== USER_IR_ID) set("cab", side.cab);
  if (side.mic !== DEFAULT_MIC && hasMics(side.cab)) set("mic", side.mic);
  if (side.makeupTrimDb) set("mk", side.makeupTrimDb);
  const { on, id } = side.pedal, stock = stockKnobs(id), turned = Object.entries(pedalKnobs(side)).filter(([k, v]) => v !== stock[k]);
  if (on || id !== DEFAULT_PEDAL || turned.length) {
    set(PEDAL_KEY, id);
    if (!on) set(PEDAL_SWITCH_KEY, 0);
    for (const [k, v] of turned) set(PEDAL_KNOB_KEYS[k], v);
  }
}

/** A switch from a link, or undefined. */
const switchIn = (text) => (text === "0" || text === "1" ? text === "1" : undefined);
/** A number in range from a link, or undefined. */
function numberIn(text, min, max) {
  if (text === null || text.trim() === "") return undefined;
  const v = Number(text);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined;
}

function readSide(q, prefix, fallbackPreset) {
  const get = (k) => q.get(prefix + k);
  const asked = get("p") ?? fallbackPreset, side = newSide(Object.hasOwn(PRESETS, asked) ? asked : fallbackPreset), { config } = side;
  if (get("amp") === BYPASS || AMP_IDS.includes(get("amp"))) setAmp(side, get("amp"));   // first: CM's default goes with it
  for (const knob of Object.keys(config.knobs)) config.knobs[knob] = numberIn(get(KNOB_KEYS[knob]), 0, 10) ?? config.knobs[knob];
  for (const { id, kind, limits } of partsOf(config)) {
    const taper = kind === "pot" ? get(taperKey(id)) : null;
    if (taper !== null && Object.hasOwn(TAPERS, taper)) config.parts[id].taper = taper;
    const text = get(keyOf(id)), v = text === null ? NaN : parseValue(text);
    if (!(v > 0) || !Number.isFinite(v)) continue;
    const value = Math.min(limits.max, Math.max(limits.min, v));
    if (id === B_PLUS) config.bPlus = value;
    else if (kind === "pot") config.parts[id].value = value;
    else config.parts[id] = value;
  }
  for (const [key, on] of [["on", true], ["off", false]]) {
    for (const k of (get(key) ?? "").split("-")) if (Object.hasOwn(branchKeys, k) && hasPart(config, BRANCHES[branchKeys[k]])) config.branches[branchKeys[k]] = on;
  }
  for (const [, option] of modeChipsOf(config)) if (MODES[option].values.includes(get(MODES[option].key))) config[option] = get(MODES[option].key);
  config.brightOn = switchIn(get("bs")) ?? config.brightOn;
  for (const id of Object.keys(config.switches)) config.switches[id] = switchIn(get(SWITCH_KEYS[id])) ?? config.switches[id];

  for (const s of settingsOf(side)) {
    const text = get(SETTING_KEYS[s]), now = side.settings[s], [min, max] = isBand(s) ? [-EQ_RANGE_DB, EQ_RANGE_DB] : [0, 10];
    side.settings[s] = typeof now === "boolean" ? switchIn(text) ?? now : Math.round(numberIn(text, min, max) ?? now);
  }
  if (nfbApplies(side)) side.settings.nfb = switchIn(get(NFB_KEY)) ?? side.settings.nfb;
  side.cab = linkedCab(get("cab")) ?? defaultCab(side);
  side.mic = linkedMic(get("mic"));
  setTrim(side, numberIn(get("mk"), -Infinity, Infinity) ?? 0);
  if (PEDAL_IDS.includes(get(PEDAL_KEY))) {
    setPedal(side, get(PEDAL_KEY));
    side.pedal.on = get(PEDAL_SWITCH_KEY) !== "0";
    const knobs = pedalKnobs(side);
    for (const k of Object.keys(knobs)) knobs[k] = Math.round((numberIn(get(PEDAL_KNOB_KEYS[k]), 0, 10) ?? knobs[k]) / PEDAL_STEP) * PEDAL_STEP;
  }
  return side;
}

/** @param {import('../models/sides.js').LabState} lab */
export function encodeLab(lab) {
  const q = new URLSearchParams({ v: String(URL_FORMAT_VERSION) }), { a, b } = lab.sides;
  writeSide(q, "", a);
  if (lab.engaged && !sameSide(a, b)) writeSide(q, B_PREFIX, b);
  if (lab.active === "b") q.set("ab", "b");
  if (isShareableClip(lab.clip)) q.set("clip", lab.clip);
  return q.toString();
}

const isShareableClip = (id) => [...CLIPS, ...TEST_SIGNALS].some((c) => c.id === id);

/** @param {string | URLSearchParams} search  @returns {import('../models/sides.js').LabState} */
export function decodeLab(search) {
  const q = typeof search === "string" ? new URLSearchParams(search) : search;
  const a = readSide(q, "", DEFAULT_PRESET), hasB = [...q.keys()].some((k) => k.startsWith(B_PREFIX));
  const lab = newLab(a);
  if (hasB) lab.sides.b = readSide(q, B_PREFIX, a.config.preset);
  else lab.sides.b = cloneSide(a);
  lab.active = q.get("ab") === "b" ? "b" : "a";
  lab.engaged = hasB || lab.active === "b";
  if (isShareableClip(q.get("clip"))) lab.clip = q.get("clip");
  return lab;
}
