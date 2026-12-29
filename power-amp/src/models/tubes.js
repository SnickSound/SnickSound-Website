/**
 * The power tubes: their law (lab/dsp/power-tubes.js) and the maximum ratings of one tube, read from the
 * datasheets. `signal` holds the higher ones a sheet gives for full signal. The model never clamps to any of them: a stage past one
 * keeps running and says so (`ratingFlags` in readouts.js).
 *
 *   plateV, screenV   to the cathode (V)     plateW, screenW   dissipation (W)
 *   cathodeA          mean cathode current (A), where the sheet has one
 * `cin`, `cga`: the control grid's capacitance to everything but the plate, and to the plate (F), from the same sheets.
 */

import { POWER_TUBES } from "../../../src/lab/dsp/power-tubes.js";

const tube = (law, cin, cga, ratings) => Object.freeze({ law: POWER_TUBES[law], cin: cin * 1e-12, cga: cga * 1e-12, ratings: Object.freeze(ratings) });

export const TUBES = Object.freeze({
  // Mullard issue 2, page 4; Telefunken's are the same. 27.5 W with speech and music at full signal.
  EL34: tube("EL34", 15.2, 1.1, { plateV: 800, screenV: 425, plateW: 25, screenW: 8, cathodeA: 0.15, signal: { plateW: 27.5 } }),
  // GE ET-T1515A, design-maximum.
  "6L6GC": tube("6L6GC", 10, 0.6, { plateV: 500, screenV: 450, plateW: 30, screenW: 5 }),
  // RCA (2-57), design-center. The 6L6GC's law: the 5881's own rows check it.
  5881: tube("6L6GC", 10, 0.6, { plateV: 400, screenV: 400, plateW: 23, screenW: 3 }),
  // Philips 1955, page 6. Its Wg2p, 4 W, is taken as the screen's at full signal: the sheet doesn't define it.
  EL84: tube("EL84", 10.8, 0.5, { plateV: 300, screenV: 300, plateW: 12, screenW: 2, cathodeA: 0.065, signal: { screenW: 4 } }),
  // GE ET-T914, design-center.
  "6V6GT": tube("6V6GT", 9, 0.7, { plateV: 315, screenV: 285, plateW: 12, screenW: 2 }),
  // JJ's sheet, limiting values as a pentode. The 6V6GT's law and capacitances (the sheet's are the same). It gives no screen
  // dissipation: the 6V6GT's.
  "6V6S": tube("6V6GT", 9, 0.7, { plateV: 500, screenV: 450, plateW: 14, screenW: 2 }),
});
/** The tubes a stage can take, in the order they are offered. */
export const TUBE_ORDER = Object.freeze(["6V6GT", "6V6S", "EL84", "5881", "6L6GC", "EL34"]);
