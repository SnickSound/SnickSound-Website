/**
 * The stack's own switches on the schematic (`SWITCH_CONTROLS`): each chip's
 * label and what its part editor offers.
 */

import { PRESETS, SWITCH_CONTROLS, hasSwitch, isSwitchModified } from "../models/config.js";

/** Editor text and the label of each position, by switch id. */
const EDITORS = Object.freeze({
  midBoost: Object.freeze({
    title: "MID BOOST",
    subtitle: "Shorts C1B, the 300pF in series with the treble cap: C1 alone is 2nF instead of 261pF. "
      + "The treble pot then passes the mids as well and fills the scoop, more as the treble turns up. "
      + "The amp's panel labels it Deep.",
    positions: Object.freeze([[false, "OFF"], [true, "ON"]]),
  }),
});

const positionLabel = (id, on) => EDITORS[id].positions.find(([v]) => v === on)[1];

/** The stack switch whose chip is `chipId`, or undefined. */
export function switchOfChip(chipId) {
  return Object.keys(SWITCH_CONTROLS).find((id) => SWITCH_CONTROLS[id].chip === chipId);
}

/**
 * Chip labels for the switches the preset has.
 * @param {import('../models/config.js').LabConfig} config
 * @returns {Object<string, {text: string, modified: boolean}>} by chip id
 */
export function switchChipLabels(config) {
  const labels = {};
  for (const [id, { chip }] of Object.entries(SWITCH_CONTROLS)) {
    if (hasSwitch(config, id)) labels[chip] = { text: positionLabel(id, !!config[id]), modified: isSwitchModified(config, id) };
  }
  return labels;
}

/**
 * The part editor's content for switch `id` (chip-editor.js `open`, less its
 * id and anchoring); `onChange` runs after a pick or a reset.
 * @param {import('../models/config.js').LabConfig} config
 * @param {string} id
 * @param {() => void} onChange
 */
export function switchEditor(config, id, onChange) {
  const stock = PRESETS[config.preset].switches[id];
  const set = (on) => { config[id] = on; onChange(); };
  return {
    title: EDITORS[id].title,
    subtitle: EDITORS[id].subtitle,
    options: EDITORS[id].positions.map(([value, label]) => ({
      label, value, pressed: !!config[id] === value, stock: stock === value,
    })),
    onPick: set,
    onReset: () => set(stock),
    isModified: isSwitchModified(config, id),
  };
}
