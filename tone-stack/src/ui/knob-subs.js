/**
 * The line under each stack knob: the wiper's share of the pot's track, or
 * the resistance in circuit for a pot wired as a variable resistor (the TMB's
 * bass and mid; the Top Boost's bass keeps the same reading).
 */

import { knobsFor } from "../models/config.js";
import { formatResistance } from "../../../src/lab/models/units.js";

const wiper = (x) => `wiper ${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;

/** Each knob's sub-label from the stack's params (`resolveParams`: pot fractions and values). */
const SUB = Object.freeze({
  treble: (p) => wiper(p.t),
  mid: (p) => `R ${formatResistance(p.m * p.R3)}`,
  bass: (p) => `R ${formatResistance(p.l * p.R2)}`,
  volume: (p) => wiper(p.v),
  // The 5E3: each volume's share from its ground end, the Tone's from its shunt cap's end.
  brightVolume: (p) => wiper(p.vb),
  normalVolume: (p) => wiper(p.vn),
  tone: (p) => wiper(p.tn),
});

/** The sub-label of each knob the preset has. @returns {Object<string, string>} */
export function knobSubLabels(presetId, params) {
  return Object.fromEntries(knobsFor(presetId).map((k) => [k, SUB[k](params)]));
}
