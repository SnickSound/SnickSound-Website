/**
 * Potentiometer taper curves: knob rotation (0..1) → resistance fraction
 * between the counter-clockwise end and the wiper (0..1).
 *
 * Real carbon "audio" (A / log) pots are not exponential. The resistive
 * track is made of two linear segments of different carbon mixes, which
 * gives a piecewise-linear curve with a knee at mid-rotation. The audio
 * taper is named after the resistance fraction at the knee: "10A" reaches
 * 10% of its resistance at 50% rotation, "20A" 20%, and so on from 05A to
 * 30A. We model that
 * two-slope curve rather than an idealized exponential, because it is what
 * real amps contain. That matters near the knee, where tone stacks are
 * often set.
 *
 * Linear (B) pots are linear.
 *
 * Ids: "A" is the 10A taper (the id predates the other audio options; kept so
 * presets, snapshots, and shared URLs keep their meaning).
 *
 * No DOM access (AudioWorklet-safe).
 */

/** Resistance fraction at mid-rotation, per audio taper id. */
const AUDIO_KNEE = Object.freeze({ A05: 0.05, A: 0.1, A15: 0.15, A20: 0.2, A25: 0.25, A30: 0.3 });

const audio = (id, label, pct) =>
  Object.freeze({ id, label, description: `Audio taper, ${pct}% at mid rotation` });

/** In display order (the taper selector lists them this way). */
export const TAPERS = Object.freeze({
  A05: audio("A05", "05A", 5),
  A: audio("A", "10A", 10),
  A15: audio("A15", "15A", 15),
  A20: audio("A20", "20A", 20),
  A25: audio("A25", "25A", 25),
  A30: audio("A30", "30A", 30),
  B: Object.freeze({ id: "B", label: "B", description: "Linear taper" }),
});

function kneeOf(type) {
  const k = AUDIO_KNEE[type];
  if (k === undefined) throw new RangeError(`Unknown taper "${type}"`);
  return k;
}

/**
 * @param {"A05"|"A"|"A15"|"A20"|"A25"|"A30"|"B"} type
 * @param {number} rotation 0..1 (clamped)
 * @returns {number} resistance fraction 0..1
 */
export function taper(type, rotation) {
  const p = rotation <= 0 ? 0 : rotation >= 1 ? 1 : rotation;
  if (type === "B") return p;
  const k = kneeOf(type);
  return p <= 0.5 ? p * (2 * k) : k + (p - 0.5) * (2 * (1 - k));
}

export function inverseTaper(type, fraction) {
  const f = fraction <= 0 ? 0 : fraction >= 1 ? 1 : fraction;
  if (type === "B") return f;
  const k = kneeOf(type);
  return f <= k ? f / (2 * k) : 0.5 + (f - k) / (2 * (1 - k));
}
