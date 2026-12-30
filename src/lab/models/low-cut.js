/**
 * The low cut after the cab: a 12 dB/oct Butterworth high-pass over all a lab plays, beside the high cut (high-cut.js).
 * Its dial, 0..10, goes from 20 to 320 Hz, an octave every 2.5 divisions, so 4.77 is the stock 75 Hz; at 0 it is off.
 */

export const LOW_CUT_STOCK = 4.77;

/** The dial's frequency (Hz), 0 for off. */
export const lowCutHz = (dial) => (dial <= 0 ? 0 : 20 * 2 ** (dial / 2.5));

/** Where the filter rests while off (Hz), bypassed: close enough to the direct path to fade between the two. */
export const LOW_CUT_REST_HZ = 5;

/** A `highpass` BiquadFilterNode reads its Q in dB: this is 1/√2, flat down to the cutoff. */
export const LOW_CUT_Q_DB = 20 * Math.log10(Math.SQRT1_2);
