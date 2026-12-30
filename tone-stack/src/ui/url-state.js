/**
 * URL query-string serialization (`v=1` single config, `v=2` A/B lab state).
 *
 * v=2 (`encodeLab`/`decodeLab`): writes Side A with v=1 keys plus `d` (drive),
 * `bright` (the amp's Bright switch, 0 or 1, away from its default), the amp's own knobs moved from the drive
 * level (`AMP_KNOB_KEYS`), `cab` (if non-default built-in), `mic` (its mic position, away from Medium), `mk`
 * (makeup trim in dB, when not 0); Side B with `b.` prefix when A/B is engaged
 * and B differs; `ab=b`, `bp=1` (bypass) and `clip` (a built-in clip or test signal other than the
 * default). A link without `clip` means the Strat neck DI, even if the default changes. A user's own
 * files are never in a link.
 *
 * v=1 (`encodeConfig`/`decodeConfig`): `v`, `p` (preset), knobs (`t,m,b,vol`,
 * the 5E3's `vb,vn,tn`: those the preset has, so no `m` on a Top Boost), modified
 * parts (`r1..r4,c1..c3,rl,rl2,rw,cb,cm`, the Skyliner's, the Top Boost's and the
 * 5E3's), tapers (`r*t`), switches (`br,ml,mw`, and the stack's own in
 * `SWITCH_CONTROLS`: `mb,jz,pab`, the 5E3's `ni` and `jp`), `src`/`rs` (only with a source: none on the 5E3).
 * Decoding clamps/validates all values to safe defaults.
 */

import {
  configFromPreset, isModified, isSourceModified, partsFor, knobsFor, hasBright, hasMiller, hasSource,
  hasSwitch, isSwitchModified, setSourcePreset, setSourceResistance, familyOf, isLivePreset,
  PRESETS, SOURCES, MID_WIRINGS, TAPERS, SWITCH_CONTROLS,
} from "../models/config.js";
import { DEFAULT_PRESET } from "../models/presets.js";
import { parseValue, encodeValue, clampValue } from "../../../src/lab/models/units.js";
import { AMP_KNOB_STEP, SNAPSHOTS, ampBrightStock, ampControls } from "../models/snapshots.js";
import { DEFAULT_MIC, USER_IR_ID, hasMics, linkedCab, linkedMic } from "../../../src/lab/models/cabs.js";
import { CLIPS, TEST_SIGNALS } from "../../../src/lab/models/clips.js";
import {
  newSide, cloneSide, sameSide, levelOfSide, presetCab, ampBrightOf, setAmpBright, setAmpSetting, setMakeupTrim,
} from "../models/ab.js";

export const URL_FORMAT_VERSION = 1;
export const LAB_FORMAT_VERSION = 2;
const B_PREFIX = "b.";
/** Each knob's link key. */
export const KNOB_KEYS = Object.freeze({
  treble: "t", mid: "m", bass: "b", volume: "vol", brightVolume: "vb", normalVolume: "vn", tone: "tn",
});

/** Each of the amps' own knobs' link key (`ampControls`): none is a part's, a taper's or a switch's. */
export const AMP_KNOB_KEYS = Object.freeze({
  gain: "ag", normal: "an", lead: "ad", level: "al", ratio: "ar", master: "am", presence: "pr", cut: "ac", depth: "dp",
});

/** @param {import('../models/config.js').LabConfig} config */
export function encodeConfig(config) {
  const q = new URLSearchParams();
  const preset = PRESETS[config.preset];
  q.set("v", String(URL_FORMAT_VERSION));
  q.set("p", config.preset);
  for (const k of knobsFor(config.preset)) q.set(KNOB_KEYS[k], String(round(config.knobs[k], 2)));
  for (const part of partsFor(config.preset)) {
    if (!isModified(config, part.id)) continue;
    const key = part.id.toLowerCase();
    const stock = preset.parts[part.id];
    if (part.kind === "pot") {
      if (Math.abs(stock.value - config.parts[part.id].value) > 1e-9 * stock.value) {
        q.set(key, encodeValue(config.parts[part.id].value));
      }
      if (stock.taper !== config.parts[part.id].taper) q.set(`${key}t`, config.parts[part.id].taper);
    } else {
      q.set(key, encodeValue(config.parts[part.id]));
    }
  }
  if (hasBright(config) && config.bright !== !!preset.output.brightOn) q.set("br", config.bright ? "1" : "0");
  if (hasMiller(config) && config.miller !== !!preset.output.millerOn) q.set("ml", config.miller ? "1" : "0");
  for (const [id, { key }] of Object.entries(SWITCH_CONTROLS)) {
    if (isSwitchModified(config, id)) q.set(key, config[id] ? "1" : "0");
  }
  if (config.midWiring !== preset.midWiring) q.set("mw", config.midWiring);
  // A preset's own source impedance (`preset.rs`) is stock: written only when
  // changed, and `src` when a source type replaces it.
  if (config.rs !== undefined) {
    if (isSourceModified(config)) q.set("rs", encodeValue(config.rs));
  } else if (config.source !== preset.source || preset.rs !== undefined) q.set("src", config.source);
  return q.toString();
}

/**
 * @param {string | URLSearchParams} search  e.g. location.search
 * @returns {import('../models/config.js').LabConfig}
 */
export function decodeConfig(search) {
  const q = typeof search === "string" ? new URLSearchParams(search) : search;
  // Only amps in the menu: a preset still being built has no snapshot.
  const asked = q.get("p") ?? "";
  const presetId = Object.hasOwn(PRESETS, asked) && isLivePreset(asked) ? asked : DEFAULT_PRESET;
  const config = configFromPreset(presetId);

  for (const k of knobsFor(presetId)) {
    const raw = q.get(KNOB_KEYS[k]);
    if (raw === null || raw.trim() === "") continue;
    const v = Number(raw);
    if (Number.isFinite(v)) config.knobs[k] = Math.min(10, Math.max(0, v));
  }
  for (const part of partsFor(presetId)) {
    const key = part.id.toLowerCase();
    const raw = q.get(key);
    if (raw !== null) {
      const v = clampValue(parseValue(raw), part.kind === "pot" ? "POT" : part.kind);
      if (Number.isFinite(v)) {
        if (part.kind === "pot") config.parts[part.id].value = v;
        else config.parts[part.id] = v;
      }
    }
    if (part.kind === "pot") {
      const t = q.get(`${key}t`);
      if (t !== null && Object.hasOwn(TAPERS, t)) config.parts[part.id].taper = t;
    }
  }
  const br = q.get("br");
  if (hasBright(config) && (br === "1" || br === "0")) config.bright = br === "1";
  const ml = q.get("ml");
  if (hasMiller(config) && (ml === "1" || ml === "0")) config.miller = ml === "1";
  // A stack switch only on a preset that has it.
  for (const [id, { key }] of Object.entries(SWITCH_CONTROLS)) {
    const v = q.get(key);
    if (hasSwitch(config, id) && (v === "1" || v === "0")) config[id] = v === "1";
  }
  // Only a TMB stack has a mid wiring: the key is ignored on the others.
  const mw = q.get("mw");
  if (mw !== null && config.midWiring !== undefined && Object.hasOwn(MID_WIRINGS, mw)) config.midWiring = mw;
  // A source only on a preset that has one: the 5E3's is inside its stack.
  const src = q.get("src");
  if (src !== null && hasSource(config) && Object.hasOwn(SOURCES, src)) setSourcePreset(config, src);
  const rs = q.get("rs");
  if (rs !== null && hasSource(config)) {
    const v = clampValue(parseValue(rs), "R");
    if (Number.isFinite(v)) setSourceResistance(config, v);
  }
  return config;
}

function round(x, digits) {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}

function appendSide(q, prefix, side) {
  for (const [k, v] of new URLSearchParams(encodeConfig(side.config))) if (k !== "v") q.append(prefix + k, v);
  q.append(`${prefix}d`, levelOfSide(side));
  if (ampBrightOf(side) !== ampBrightStock(side.config.preset)) q.append(`${prefix}bright`, ampBrightOf(side) ? "1" : "0");
  for (const [id, key] of Object.entries(AMP_KNOB_KEYS)) if (side.settings[id] !== undefined) q.append(prefix + key, String(side.settings[id]));
  if (side.cab !== presetCab(side.config.preset) && side.cab !== USER_IR_ID) q.append(`${prefix}cab`, side.cab);
  if (side.mic !== DEFAULT_MIC && hasMics(side.cab)) q.append(`${prefix}mic`, side.mic);
  if (side.makeupTrimDb) q.append(`${prefix}mk`, String(side.makeupTrimDb));
}

const isShareableClip = (id) => [...CLIPS, ...TEST_SIGNALS].some((c) => c.id === id);

/** @param {import('../models/ab.js').LabState} lab */
export function encodeLab(lab) {
  const q = new URLSearchParams();
  q.set("v", String(LAB_FORMAT_VERSION));
  appendSide(q, "", lab.sides.a);
  if (lab.engaged && !sameSide(lab.sides.a, lab.sides.b)) appendSide(q, B_PREFIX, lab.sides.b);
  if (lab.active === "b") q.set("ab", "b");
  if (lab.bypass) q.set("bp", "1");
  if (isShareableClip(lab.clip)) q.set("clip", lab.clip);
  return q.toString();
}

function decodeSide(q, prefix, fallbackPreset) {
  const sub = new URLSearchParams();
  for (const [k, v] of q) {
    if (prefix ? k.startsWith(prefix) : !k.includes(".")) sub.append(k.slice(prefix.length), v);
  }
  if (fallbackPreset && !sub.has("p")) sub.set("p", fallbackPreset);
  const side = newSide(decodeConfig(sub));
  const preset = side.config.preset;
  const d = sub.get("d");
  if (d !== null && SNAPSHOTS[preset].levels.some((l) => l.id === d)) side.drive[familyOf(preset).id] = d;
  const bright = sub.get("bright");
  if (bright === "0" || bright === "1") setAmpBright(side, bright === "1");
  // The amp's own knobs, on their steps; those its drive level has.
  for (const { id, idle } of ampControls(preset, levelOfSide(side))) {
    if (idle) continue;
    const raw = sub.get(AMP_KNOB_KEYS[id]), v = Number(raw);
    if (raw !== null && raw.trim() !== "" && Number.isFinite(v)) setAmpSetting(side, id, Math.round(Math.min(10, Math.max(0, v)) / AMP_KNOB_STEP) * AMP_KNOB_STEP);
  }
  side.cab = linkedCab(sub.get("cab")) ?? side.cab;
  side.mic = linkedMic(sub.get("mic"));
  const mk = sub.get("mk");
  if (mk !== null && mk.trim() !== "") setMakeupTrim(side, Number(mk));
  return side;
}

/** @param {string | URLSearchParams} search @returns {import('../models/ab.js').LabState} */
export function decodeLab(search) {
  const q = typeof search === "string" ? new URLSearchParams(search) : search;
  const a = decodeSide(q, "");
  const hasB = [...q.keys()].some((k) => k.startsWith(B_PREFIX));
  const b = hasB ? decodeSide(q, B_PREFIX, a.config.preset) : cloneSide(a);
  const active = q.get("ab") === "b" ? "b" : "a", clip = q.get("clip");
  return {
    sides: { a, b }, active, bypass: q.get("bp") === "1", engaged: hasB || active === "b", knobSync: false, cabLock: false,
    clip: isShareableClip(clip) ? clip : null,
  };
}

/** Debounced `history.replaceState` writer for the lab URL (`v=2`).
 * Rate-limited by browsers (e.g. WebKit), so writes only after pauses and
 * ignores refusal errors. */
export function createUrlWriter(quietMs = 300) {
  let timer = 0;
  return (lab) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        history.replaceState(null, "", `${location.pathname}?${encodeLab(lab)}${location.hash}`);
      } catch {}
    }, quietMs);
  };
}
