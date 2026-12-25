/**
 * The stage's Master. An amp's own is a pot ahead of its inverter (drives.js, `master`). An amp
 * without one has a choice of four:
 *   level   Lab level: a gain on the drive, no pot in the circuit
 *   true    a pot ahead of the inverter, loading what drives it. On the 5E3 that is a plate: the cap that
 *           would keep its volts off the pot is taken as large enough not to be heard
 *   dual    after the inverter: a dual-gang pot in place of the power grids' leaks
 *   cross   after the inverter: one pot from grid line to grid line
 * Every one is at 10 to start with, an amp's own where its front end was voiced. A single-ended amp has
 * none: its whole preamp is in the circuit, and what its front panel has is its own volume and tone.
 */

import { taper } from "../../../src/lab/models/tapers.js";

export const WIRINGS = Object.freeze(["level", "true", "dual", "cross"]);
export const TRUE_MASTER = Object.freeze({ pot: 1e6, taper: "A15" });
/** `safety`: from each wiper to the bias, so a wiper that lifts leaves the grid its bias. */
export const DUAL_GANG = Object.freeze({ pot: 250e3, taper: "A15", safety: 2.2e6 });
/** A rheostat, 0 Ω with the knob down. */
export const CROSS_LINE = Object.freeze({ pot: 250e3, taper: "A" });

/** @returns {"own" | "level" | "true" | "dual" | "cross"} */
export const wiringOf = (drive, at = {}) => (drive.master || drive.preamp ? "own" : at.wiring ?? "level");
/** The pot ahead of the inverter, if there is one: { pot, taper, bright? }. */
export const potAhead = (drive, at) => drive.master ?? (wiringOf(drive, at) === "true" ? TRUE_MASTER : null);
export const masterAt = (drive, at = {}) => at.master ?? drive.master?.at ?? 10;
/** Lab level's gain on the drive, on the true master's taper: between the two, only the pot's loading is heard. */
export const levelGain = (drive, at) => (wiringOf(drive, at) === "level" ? taper(TRUE_MASTER.taper, masterAt(drive, at) / 10) : 1);

/** The knobs that do nothing with the feedback off: those in its own line. A Presence across the shunt still takes it out from under the tail. */
export const idleControls = ({ feedback: { on, presence, depth } }) => (on ? [] : [...(presence?.wiring === "series" ? ["presence"] : []), ...(depth ? ["depth"] : [])]);

/** Every control the stage has, at its stock position: 0 to 10, and the Master's `wiring`. */
export function stockControls(drive) {
  const { feedback, cut, volume, tone, stack } = drive;
  if (drive.preamp) {
    return { wiring: wiringOf(drive), volume: volume.at, ...(tone && { tone: tone.at }), ...(stack && { treble: stack.treble.at, bass: stack.bass.at, middle: stack.middle.at }) };
  }
  return {
    wiring: wiringOf(drive), master: masterAt(drive),
    ...(feedback?.presence && { presence: feedback.presence.at }), ...(feedback?.depth && { depth: feedback.depth.at }), ...(cut && { cut: cut.at }),
  };
}
