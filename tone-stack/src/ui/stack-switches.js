/**
 * The stack's own switches on the schematic (`SWITCH_CONTROLS`): each chip's
 * label and what its part editor offers.
 */

import { PRESETS, SWITCH_CONTROLS, hasSwitch, isSwitchModified } from "../models/config.js";

/**
 * Editor text and the label of each position, by switch id. A subtitle may be
 * a function of the config, for text that follows another switch.
 */
const EDITORS = Object.freeze({
  midBoost: Object.freeze({
    title: "MID BOOST",
    subtitle: "Shorts C1B, the 300pF in series with the treble cap: C1 alone is 2nF instead of 261pF. "
      + "The treble pot then passes the mids as well and fills the scoop, more as the treble turns up. "
      + "The amp's panel labels it Deep.",
    positions: Object.freeze([[false, "OFF"], [true, "ON"]]),
  }),
  jazz: Object.freeze({
    title: "ROCK/JAZZ",
    subtitle: "Jazz throws both poles: the treble pot's bottom lug goes to CJ (5nF to ground) instead of the bass pot, "
      + "and the bass pot becomes a divider whose wiper feeds the treble wiper through RJ (100k). "
      + "Thinner and quieter than Rock: at the knobs at 5, −14 dB at 100 Hz and −9 dB at 1 kHz. Turn the bass up to bring the lows back.",
    positions: Object.freeze([[false, "ROCK"], [true, "JAZZ"]]),
  }),
  pab: Object.freeze({
    title: "PAB",
    subtitle: "The relay opens its two contacts, at the treble pot's bottom lug and at the bass wiper, and the bass and mid network drops out: "
      + "the signal reaches the volume through C1 and the treble pot's upper section, the treble knob setting a series resistance. "
      + "At the knobs at 5, about +12 dB in the mids and less bass (−13 dB at 50 Hz). "
      + "Bass, mid and Rock/Jazz barely act with it on: about 1 dB at most above 300 Hz, through V1A's load and the 22M across each contact.",
    positions: Object.freeze([[false, "OFF"], [true, "ON"]]),
  }),
  normalInput: Object.freeze({
    title: "INPUT",
    // Jumpered, both triodes play on either input, so the text follows the jumper.
    subtitle: (config) => (config.jumper
      ? "Which Hi jack the guitar is in. With the jumper, both triodes play either way: "
        + "INPUT only picks which grid the guitar reaches directly; the other gets it through the jumper."
      : "Which Hi jack the guitar is in: Bright plays V1B, Normal plays V1A. "
        + "The idle triode's grid goes to ground through its empty jacks, and its volume still loads V2A's grid."),
    positions: Object.freeze([[false, "BRIGHT HI"], [true, "NORMAL HI"]]),
  }),
  jumper: Object.freeze({
    title: "JUMPER",
    subtitle: "A short patch cable from the played channel's Lo jack to the other channel's Hi jack. "
      + "Both triodes run and both volumes blend at V2A's grid, giving a louder, fuller signal than either input alone. "
      + "The 68k jack resistors combine with V1's input capacitance and the cable capacitance to shave off a little top end.",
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
  const { subtitle } = EDITORS[id];
  return {
    title: EDITORS[id].title,
    subtitle: typeof subtitle === "function" ? subtitle(config) : subtitle,
    options: EDITORS[id].positions.map(([value, label]) => ({
      label, value, pressed: !!config[id] === value, stock: stock === value,
    })),
    onPick: set,
    onReset: () => set(stock),
    isModified: isSwitchModified(config, id),
  };
}
