/**
 * The cabs: their SM57 IRs, by where the mic sits (`MICS`), and the speaker each loads the amp with
 * (speakers.js).
 */

import { SPEAKERS } from "./speakers.js";

export const USER_IR_ID = "user-ir";

/** Medium: where the cap meets the cone. Bright: closer to the center. Dark: further out. */
export const MICS = Object.freeze([
  Object.freeze({ id: "dark", label: "Dark" }),
  Object.freeze({ id: "medium", label: "Medium" }),
  Object.freeze({ id: "bright", label: "Bright" }),
]);
export const DEFAULT_MIC = "medium";

/** What each cab loads the amp with. */
export const CAB_SPECS = Object.freeze(Object.fromEntries(Object.entries(SPEAKERS).map(([id, speaker]) => [id, Object.freeze({ speaker })])));

/** A cab with an IR for each mic position: assets/cabs/<id>-<mic>.wav. */
const miked = (id, label) => Object.freeze({ id, label, irs: Object.freeze(Object.fromEntries(MICS.map((m) => [m.id, `${id}-${m.id}.wav`]))) });

export const CABS = Object.freeze([
  miked("bassman-4x10", "Bassman 4×10"),
  miked("greenback-4x12", "Greenback 4×12"),
  miked("g12t75-4x12", "G12T-75 4×12"),
  miked("v30-4x12", "Vintage 30 4×12"),
  miked("twin-2x12", "Twin 2×12"),
  miked("deluxe-1x12", "Deluxe 1×12"),
  miked("evm12l-2x12", "EVM12L 2×12"),
  miked("blue-2x12", "Alnico Blue 2×12"),
  miked("champ-1x8", "Champ 1×8"),
  Object.freeze({ id: "off", label: "Cab off" }),
]);

export const DEFAULT_CAB = "bassman-4x10";

/** Whether a cab has the mic positions to choose from. */
export const hasMics = (id) => CABS.some((c) => c.id === id && !!c.irs);
/** Whether two sides' mics differ: only where both cabs have a choice. */
export const micsDiffer = (a, b) => hasMics(a.cab) && hasMics(b.cab) && a.mic !== b.mic;

/** Cabs that older links name, and the one each plays now. */
const RENAMED = Object.freeze({ "evm12l-1x12": "evm12l-2x12", "g1265-2x12": "evm12l-2x12" });
/** A link's cab, or null: a visitor's own IR is never in one. */
export function linkedCab(id) {
  const now = RENAMED[id] ?? id;
  return CABS.some((c) => c.id === now) ? now : null;
}
/** A link's mic position, or the default. */
export const linkedMic = (id) => (MICS.some((m) => m.id === id) ? id : DEFAULT_MIC);
