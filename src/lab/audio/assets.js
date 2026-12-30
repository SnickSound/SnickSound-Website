/** What a lab plays through and with: built-in DI clips and test signals (`models/clips.js`), and the cabinet
 *  catalog (`models/cabs.js`, with single-slot `USER_IR_ID` override). */

export { CABS, DEFAULT_CAB, DEFAULT_MIC, USER_IR_ID } from "../models/cabs.js";
/** A cab IR's address, whatever page plays it. */
export const cabIrUrl = (file) => new URL(`../../../assets/cabs/${file}`, import.meta.url).href;
export { CLIPS, DEFAULT_CLIP, TEST_SIGNALS } from "../models/clips.js";
