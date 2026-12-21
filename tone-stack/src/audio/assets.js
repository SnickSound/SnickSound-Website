/** Built-in DI clips, test signals (`gen`), and cabinet catalog (`models/cabs.js`,
 *  with single-slot `USER_IR_ID` override). URLs are relative to index.html. */

export { CABS, DEFAULT_CAB, USER_IR_ID } from "../../../src/lab/models/cabs.js";

export const CLIPS = Object.freeze([
  Object.freeze({ id: "strat-neck", label: "Strat neck DI", url: "../assets/demos/strat-neck-di.mp3" }),
  Object.freeze({ id: "lp-bridge-rhythm", label: "Les Paul bridge rhythm DI", url: "../assets/demos/les-paul-bridge-rhythm-di.mp3" }),
  Object.freeze({ id: "lp-neck-slow", label: "Les Paul neck slow DI", url: "../assets/demos/les-paul-neck-slow-di.mp3" }),
]);

export const DEFAULT_CLIP = "strat-neck";

/** Test signals for INPUT (`gen.kind`: noise | tone | sweep | twoTone; default −26 dBFS RMS). */
export const TEST_SIGNALS = Object.freeze([
  Object.freeze({ id: "white-noise", label: "White noise", gen: Object.freeze({ kind: "noise", color: "white" }) }),
  Object.freeze({ id: "pink-noise", label: "Pink noise", gen: Object.freeze({ kind: "noise", color: "pink" }) }),
  Object.freeze({ id: "sine", label: "Sine", gen: Object.freeze({ kind: "tone", wave: "sine" }) }),
  Object.freeze({ id: "harmonic", label: "Harmonic", gen: Object.freeze({ kind: "tone", wave: "harmonic" }) }),
  Object.freeze({ id: "sweep", label: "Log sweep", gen: Object.freeze({ kind: "sweep" }) }),
  Object.freeze({ id: "two-tone", label: "Two-tone", gen: Object.freeze({ kind: "twoTone" }) }),
]);
