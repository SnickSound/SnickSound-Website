/** What the stages' circuits (stage-circuit.js, single-circuit.js) are put together from: element lists as `StageSystem` takes them. */

import { taper } from "../../../src/lab/models/tapers.js";
import { OUTPUT_TRANSFORMERS, windingsAt } from "./output-transformers.js";

/** Wiring at a grid (F, an estimate: the snapshots'). */
export const WIRING = 10e-12;
/** A rheostat's or a wiper's end stop (Ω). */
export const END_STOP = 1;

export const par = (a, b) => (a * b) / (a + b);

/** A pot as its two resistors, top lug to wiper and wiper to bottom, each an end stop at least. */
export const pot = (top, wiper, bottom, { pot: track, taper: law }, turned) => {
  const lower = Math.min(track - END_STOP, Math.max(END_STOP, taper(law, turned) * track));
  return [[top, wiper, track - lower], [wiper, bottom, lower]];
};

/** The speaker's impedance (lab/models/cabs.js) from `m` to ground, `q` times: coil, then the cone's resonance. A plain `ohms` for a resistor. */
function load(c, speaker, q) {
  if (speaker.ohms) { c.r.push(["m", "0", speaker.ohms * q]); return; }
  const { reOhm, leH, rlOhm, fHz, qms, qes } = speaker, w = 2 * Math.PI * fHz, rm = (reOhm * qms) / qes;
  c.r.push(["m", "coil", reOhm * q], ["coil", "cone", rlOhm * q], ["cone", "0", rm * q]);
  c.l.push(["coil", "cone", leH * q], ["cone", "0", (rm / (w * qms)) * q]);
  c.c.push(["cone", "0", qms / (w * rm) / q]);
}

/** From the plates' node to the screens' (Ω): a choke's wire, or a resistor. */
export const screenOhms = ({ kind, dcr, ohms }) => (kind === "choke" ? dcr : ohms);
/** The choke or the resistor from the plates' node `v1` to the screens' `v2`. */
export function screenFeed(c, screen) {
  const choke = screen.kind === "choke";
  if (choke) c.l.push(["v1", "lc", screen.henries]);
  c.r.push([choke ? "lc" : "v1", "v2", screenOhms(screen)]);
}

/** The transformer from the plates' node `v1` to each side's plate (`plates`, one or two), and the speaker, on `m` as the whole primary sees it. */
export function output(c, { transformer, primary, tap }, plates, speaker) {
  const windings = windingsAt(transformer, primary), unit = OUTPUT_TRANSFORMERS[transformer], q = primary / tap;
  const near = unit.primaries[primary] ?? Object.values(unit.primaries)[0], share = 1 / plates.length;
  const side = ["a", "b"].slice(0, plates.length);
  side.forEach((s, k) => c.w.push(["v1", `h${s}`, "e", k ? -share : share]));
  side.forEach((s, k) => c.r.push([`h${s}`, plates[k], windings[k]]));
  c.r.push(["l", "m", unit.secondary[tap] * q]);
  c.l.push(["e", "0", near.lm], ["e", "l", near.ll]);
  c.c.push(["e", "0", near.cp]);
  load(c, speaker, q);
  /** Speaker volts for a volt at the probe `m`. */
  c.turns = Math.sqrt(tap / primary);
}
