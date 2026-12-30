/** What the stages' circuits (stage-circuit.js, single-circuit.js) are put together from: element lists as `StageSystem` takes them. */

import { taper } from "../../../src/lab/models/tapers.js";
import { transformerOf } from "./output-transformers.js";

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

/** The speaker's impedance (lab/models/speakers.js) from `m` to ground, `q` times: the coil's sections, then the cones' resonances. A plain `ohms` for a resistor. */
function load(c, speaker, q) {
  if (speaker.ohms) { c.r.push(["m", "0", speaker.ohms * q]); return; }
  const { reOhm, coils, resonances } = speaker, named = (list, name) => list.map((_, k) => (k ? `${name}${k + 1}` : name));
  const nodes = [...named(coils, "coil"), ...named(resonances, "cone"), "0"];
  c.r.push(["m", nodes[0], reOhm * q]);
  [...coils, ...resonances].forEach((part, k) => {
    const ends = nodes.slice(k, k + 2);
    c.r.push([...ends, part.r * q]);
    c.l.push([...ends, part.l * q]);
    if (part.c) c.c.push([...ends, part.c / q]);
  });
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
export function output(c, config, plates, speaker) {
  const { primary, tap } = config, { lm, ll, cp, ra, rb, [`s${tap}`]: rs } = transformerOf(config), q = primary / tap, share = 1 / plates.length;
  const side = ["a", "b"].slice(0, plates.length);
  side.forEach((s, k) => c.w.push(["v1", `h${s}`, "e", k ? -share : share]));
  side.forEach((s, k) => c.r.push([`h${s}`, plates[k], k ? rb : ra]));
  c.r.push(["l", "m", rs * q]);
  c.l.push(["e", "0", lm], ["e", "l", ll]);
  c.c.push(["e", "0", cp]);
  load(c, speaker, q);
  /** Speaker volts for a volt at the probe `m`. */
  c.turns = Math.sqrt(tap / primary);
}
