/**
 * The cabs' impedance, which loads the power stage: the voice coils' resistance, then in series each
 * coil section (an inductor with a resistor across it) and each resonance (a parallel RLC). The figures
 * are for the whole cab, at its own nominal ohms.
 */

/**
 * @typedef {Object} Speaker
 * @property {number} nominalOhm
 * @property {number} reOhm
 * @property {readonly {l: number, r: number}[]} coils
 * @property {readonly {r: number, l: number, c: number}[]} resonances  from the lowest up
 */

const speaker = (nominalOhm, reOhm, coils, resonances) => Object.freeze({
  nominalOhm, reOhm,
  coils: Object.freeze(coils.map(([l, r]) => Object.freeze({ l, r }))),
  resonances: Object.freeze(resonances.map(([r, l, c]) => Object.freeze({ r, l, c }))),
});

export const SPEAKERS = Object.freeze({
  "g12t75-4x12": speaker(16, 12.9, [[0.95e-3, 13], [0.5e-3, 69]], [[38.4, 14.7e-3, 151e-6]]),
  "greenback-4x12": speaker(16, 13.1, [[0.95e-3, 13], [0.5e-3, 69]], [[42.2, 16.2e-3, 142e-6]]),
  "v30-4x12": speaker(8, 7.3, [[0.475e-3, 6.5], [0.25e-3, 34.5]], [[30.3, 12.4e-3, 185e-6]]),
  "deluxe-1x12": speaker(8, 6.05, [[0.43e-3, 5.8], [0.22e-3, 31]], [[21.7, 6.52e-3, 861e-6]]),
  // The oval port's box: two resonances, 46 and 150 Hz.
  "evm12l-2x12": speaker(4, 2.7, [[0.645e-3, 3.55], [0.386e-3, 38.8]], [[28.1, 30.4e-3, 391e-6], [5.5, 1.412e-3, 823e-6]]),
  "twin-2x12": speaker(4, 3.25, [[0.554e-3, 3.6], [0.238e-3, 26.6]], [[13.6, 4.72e-3, 677e-6]]),
  // Its own two resonances, 58 and 214 Hz.
  "blue-2x12": speaker(16, 12.8, [[0.95e-3, 13], [0.5e-3, 69]], [[118, 70.7e-3, 107e-6], [8.1, 2.83e-3, 203e-6]]),
  "champ-1x8": speaker(4, 3.3, [[0.187e-3, 1.36], [0.089e-3, 12.3]], [[4.88, 1.2e-3, 1341e-6]]),
  "bassman-4x10": speaker(2, 1.675, [[0.153e-3, 1.23], [0.073e-3, 9.6]], [[6.67, 1.934e-3, 2802e-6]]),
});

/** The same cab wound for other ohms. @param {Speaker} s @returns {Speaker} */
export function rewound(s, ohms) {
  const k = ohms / s.nominalOhm;
  return speaker(ohms, k * s.reOhm, s.coils.map(({ l, r }) => [k * l, k * r]), s.resonances.map(({ r, l, c }) => [k * r, k * l, c / k]));
}

/** Where a cab's impedance peaks, by its first resonance (Hz). */
export const resonanceHz = ({ resonances: [{ l, c }] }) => 1 / (2 * Math.PI * Math.sqrt(l * c));
