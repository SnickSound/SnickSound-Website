/**
 * The tube tables a spec needs, so the audio thread solves none:
 *   the listening amp's, in the files Tone Stack Lab ships for the same amp;
 *   V1's and V2's, and V2's grid current, solved here when first asked for:
 *   V1's follow its edited parts.
 * A solved table goes by its key, which holds the whole curve.
 */

import { createTubeDataLoader as createFileLoader } from "../../../src/lab/audio/tube-data-loader.js";
import { StageChain, builtTubeTables, tubeTableKeys } from "../../../src/lab/dsp/snapshot-chain.js";
import { gridLoadKey, gridLoadTable } from "../../../src/lab/dsp/grid-load.js";
import { encodeTubeData } from "../../../src/lab/dsp/tube-data.js";
import { TUBE_DATA_FILES } from "../../../tone-stack/src/dsp/tube-data-files.js";
import { ampCab } from "../models/amps.js";

const BASE = new URL("../../../tone-stack/assets/tube-data/", import.meta.url);
const SOLVED = "tube|", GRID = "grid|";

/** V1's and V2's curves: the first `shape` of each half. */
const solvedStages = ({ pre, post }) => [pre, post].map((defs) => defs.find((d) => d.type === "shape"));

/** @param {Object} spec  from `audioSpec`  @returns {string[]} */
export function tubeDataFilesFor(spec) {
  const [head, amp] = spec.snapshot.id.split("/");
  if (spec.snapshot.bypass) return [TUBE_DATA_FILES[amp].stock];
  const files = TUBE_DATA_FILES[head], cabId = spec.snapshot.id.split("@")[1].split("/")[0];
  return [files.stock, ...(cabId !== ampCab(head) ? [files.cabs] : []), ...tubeTableKeys(solvedStages(spec.snapshot)), gridLoadKey(spec.gridLoad)];
}

/** One curve's table as tube data, by its key: `tube|pos|neg|curve`, or `grid|curve`. */
export function solveTubeTable(key) {
  if (key.startsWith(GRID)) return encodeTubeData({ plain: { [key]: gridLoadTable(JSON.parse(key.slice(GRID.length))) }, adaa: {} }).buffer;
  const [, pos, neg] = key.split("|", 3), curve = JSON.parse(key.slice(`${SOLVED}${pos}|${neg}|`.length));
  new StageChain([{ type: "shape", pos: Number(pos), neg: Number(neg), curve }], 48000);
  const table = builtTubeTables().plain[key];
  if (!table) throw new Error("the curve built another table than its key's");
  return encodeTubeData({ plain: { [key]: table }, adaa: {} }).buffer;
}

export function createTubeDataLoader(fetchImpl, opts) {
  const files = createFileLoader(fetchImpl, { base: BASE, ...opts });
  return { load: (name) => (name.startsWith(SOLVED) || name.startsWith(GRID) ? Promise.resolve().then(() => solveTubeTable(name)) : files.load(name)) };
}
