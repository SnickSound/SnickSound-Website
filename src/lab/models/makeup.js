/**
 * Makeup trim: a per-side offset over the snapshot's calibrated makeup, after
 * every stage, so it sets loudness only (A/B level matching). Boosts stop at
 * +6 dB: the peak-capped levels have little headroom before the automatic
 * Output Level cut.
 */
export const MAKEUP_TRIM = Object.freeze({ min: -12, max: 6, step: 0.5 });

/** A trim in range, on the step; anything not a number is 0. */
export function clampTrim(db) {
  const v = typeof db === "number" ? db : Number.NaN;
  if (!Number.isFinite(v)) return 0;
  const { min, max, step } = MAKEUP_TRIM;
  return Math.min(max, Math.max(min, Math.round(v / step) * step)) || 0;   // no −0
}
