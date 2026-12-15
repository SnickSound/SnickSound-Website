/**
 * Potentiometer taper curves: knob rotation (0..1) → resistance fraction
 * between the counter-clockwise end and the wiper (0..1).
 *
 * Real carbon "audio" (A / log) pots are not exponential. The resistive
 * track is made of two linear segments of different carbon mixes, which
 * gives a piecewise-linear curve with a knee at mid-rotation. The common
 * "10% A" taper reaches 10% of its resistance at 50% rotation. We model that
 * two-slope curve rather than an idealized exponential, because it is what
 * real amps contain. That matters near the knee, where tone stacks are
 * often set.
 *
 * Linear (B) pots are linear.
 *
 * No DOM access (AudioWorklet-safe).
 */

export const AUDIO_TAPER_KNEE = 0.1;

export const TAPERS = Object.freeze({
  A: Object.freeze({ id: "A", label: "Audio (A)", description: "Two-slope audio taper, 10% at mid rotation" }),
  B: Object.freeze({ id: "B", label: "Linear (B)", description: "Linear taper" }),
});

/**
 * @param {"A"|"B"} type
 * @param {number} rotation 0..1 (clamped)
 * @returns {number} resistance fraction 0..1
 */
export function taper(type, rotation) {
  const p = rotation <= 0 ? 0 : rotation >= 1 ? 1 : rotation;
  switch (type) {
    case "A":
      return p <= 0.5
        ? p * (2 * AUDIO_TAPER_KNEE)
        : AUDIO_TAPER_KNEE + (p - 0.5) * (2 * (1 - AUDIO_TAPER_KNEE));
    case "B":
      return p;
    default:
      throw new RangeError(`Unknown taper "${type}"`);
  }
}

export function inverseTaper(type, fraction) {
  const f = fraction <= 0 ? 0 : fraction >= 1 ? 1 : fraction;
  switch (type) {
    case "A":
      return f <= AUDIO_TAPER_KNEE
        ? f / (2 * AUDIO_TAPER_KNEE)
        : 0.5 + (f - AUDIO_TAPER_KNEE) / (2 * (1 - AUDIO_TAPER_KNEE));
    case "B":
      return f;
    default:
      throw new RangeError(`Unknown taper "${type}"`);
  }
}
