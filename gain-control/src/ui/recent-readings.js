/**
 * The engine's meter messages of the last 2 seconds, long enough to span a riff's gaps: what the pedal
 * panel's meter and curve are read from, over the same stretch.
 */

const HOLD_MS = 2000;
/** After a change, the sound before it still plays out (the engine's crossfade). */
const SETTLE_MS = 200;

export function createRecentReadings() {
  let rows = [], settled = 0;
  return {
    get rows() { return rows; },
    clear() { rows = []; settled = 0; },
    /** Starts over, for another sound. */
    restart() { rows = []; settled = performance.now() + SETTLE_MS; },
    /** @param {number[]} values  @returns {boolean} whether they count */
    add(...values) {
      const now = performance.now();
      if (now < settled) return false;
      rows.push([now, ...values]);
      while (now - rows[0][0] > HOLD_MS) rows.shift();
      return true;
    },
  };
}
