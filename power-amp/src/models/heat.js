/**
 * A tube's plate dissipation as it plays, averaged so that a pick's attack doesn't count and a held chord
 * does. The time is a choice, not a tube's measured one: plates take longer to heat, but a readout that
 * slow would seem stuck.
 */
export const HEAT_SECONDS = 3;

export function createHeat(seconds = HEAT_SECONDS) {
  let watts = null, last = 0;
  return {
    /** The average (W), or null with nothing playing. */
    get watts() { return watts; },
    /** @param {Float32Array} points  one tube's plate volts and amps in turn  @param {number} now  ms  @param {number} idleW  where it starts from */
    take(points, now, idleW) {
      const n = points.length >> 1;
      if (!n) return;
      let sum = 0;
      for (let k = 0; k < n; k++) sum += points[2 * k] * points[2 * k + 1];
      if (watts === null) watts = idleW;
      else watts += (1 - Math.exp(-Math.min(500, now - last) / (1e3 * seconds))) * (sum / n - watts);
      last = now;
    },
    stop() { watts = null; },
  };
}
