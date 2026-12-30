/**
 * The high cut after the cab: a 12 dB/oct Butterworth low-pass over all a lab plays, as a modeller's IR block has.
 * Its dial, 0..10, goes from 2 kHz up, an octave every three divisions, so 6.97 is the stock 10 kHz; at 10 it is off.
 */

export const HIGH_CUT_STOCK = 6.97;

/** The dial's frequency (Hz), Infinity for off. */
export const highCutHz = (dial) => (dial >= 10 ? Infinity : 2000 * 2 ** (dial / 3));

/** A `lowpass` BiquadFilterNode reads its Q in dB: this is 1/√2, flat up to the cutoff. */
export const HIGH_CUT_Q_DB = 20 * Math.log10(Math.SQRT1_2);
