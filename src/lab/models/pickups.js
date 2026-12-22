/**
 * Pickup types and how much hotter each plays than the reference, the single
 * coil (dB). DI clips are normalized to one level (`clipGain`), the built-in
 * Strat's; a clip's pickup type then raises it from there. One table for
 * built-in and uploaded clips. Test signals keep their own level.
 *
 * Passive types: typical models on one maker's output scale. The active ones
 * are a judgment, from a hot passive's level to well above it.
 */

const type = (id, label, db) => Object.freeze({ id, label, db });

export const PICKUPS = Object.freeze({
  single: type("single", "Single coil", 0),
  hotsingle: type("hotsingle", "Hot single coil", 3),
  paf: type("paf", "PAF-style humbucker", 5),
  active: type("active", "Active humbucker", 8),
  hot: type("hot", "Hot humbucker", 10),
  hotactive: type("hotactive", "Extra hot active", 16),
});

export const DEFAULT_PICKUP = "single";
const CLIP_PICKUPS = Object.freeze({ "strat-neck": "single", "lp-bridge-rhythm": "paf", "lp-neck-slow": "paf" });

/** A built-in clip's type. */
export const clipPickup = (clipId) => CLIP_PICKUPS[clipId];
/** A type's level as a linear gain. */
export const pickupGain = (id) => 10 ** (PICKUPS[id].db / 20);
