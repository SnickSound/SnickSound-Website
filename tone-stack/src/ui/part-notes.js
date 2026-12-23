/**
 * What a part does, under its editor's title: one shared line per part, in
 * terms of what a larger or smaller value changes. A preset's own note
 * (`partNotes` in models/presets.js) comes first, and a line follows the
 * switches and the mid wiring where they change what the part does. Each holds
 * on every amp that shows it.
 */

import { PRESETS, hasBright } from "../models/config.js";

const MID_VR = "Wired as a variable resistor to ground. Its value sets how much mids you can get: a smaller one still leaves more of a scoop on 10.";
const MID_POT = "C3 feeds its wiper, and the whole pot sits under the Bass pot. A larger one gives more mids on 10, and also leaves more bass with the Bass knob near 0.";

const LOADS = "Loads the stack, and its wiper feeds the next grid.";
const VOLUME = `${LOADS} A larger one loses more treble to the Miller capacitance, most a little above the middle of the knob.`;
const VOLUME_BRIGHT = `${LOADS} With Bright on, a larger one adds treble at low settings.`;

/** By part id: a line, or a function of the config where it depends on a switch or the wiring. */
const SHARED = Object.freeze({
  R1: "Its wiper goes between the treble from C1 and the bass and mids below. A larger one gives a wider sweep: near 10 it cuts more bass and brings up more upper mids, near 0 little changes.",
  R2: "Works as a high-pass filter: more resistance lets lower bass through. Its value and taper only set where on the knob that happens. The larger the bass cap, the sooner a bigger pot only adds bass below the guitar's range.",
  // Without a wiring to choose, the mid pot is a variable resistor (the Skyliner's).
  R3: ({ midWiring }) => (midWiring === "pot" ? MID_POT : MID_VR),
  R4: "Feeds the bass and mid caps. A larger one takes off bass and low mids, and moves the mid scoop lower.",
  C1: "Passes treble around the slope resistor. A larger one adds treble and reaches further down into the upper mids.",
  C2: "From the slope resistor to the Bass pot. A smaller one takes off low bass, mostly with the Bass knob turned down.",
  C3: "Shunts bass and low mids toward ground. A larger one takes off more, and moves the mid scoop lower.",
  RV: (config) => (hasBright(config) && config.bright ? VOLUME_BRIGHT : VOLUME),
  CB: "Lets treble past the upper part of the Volume pot. Strongest at low Volume, gone at 10. A larger one reaches further down into the mids.",
  CM: "The next grid's input capacitance: its Miller effect and the wiring. A larger one takes off treble.",
});

const PAB_OUT = "PAB takes the bass and mid network out of the signal, so this part barely acts while it's on.";
const WITH_PAB = Object.freeze({
  R1: "With PAB on, it's a resistance in series with the signal. A larger one takes off more treble as you turn the knob down.",
  R2: PAB_OUT, R3: PAB_OUT, R4: PAB_OUT, C2: PAB_OUT, C3: PAB_OUT,
});
const WITH_JAZZ = Object.freeze({
  R2: "On Jazz it's a divider, and its wiper feeds the treble wiper through RJ. A larger one takes off a little bass in the middle of the knob.",
});

/**
 * @param {import('../models/config.js').LabConfig} config
 * @param {string} id  one of its parts
 * @returns {string|undefined}
 */
export function partNote(config, id) {
  const note = (config.pab && WITH_PAB[id]) || (config.jazz && WITH_JAZZ[id]) || PRESETS[config.preset].partNotes?.[id] || SHARED[id];
  return typeof note === "function" ? note(config) : note;
}
