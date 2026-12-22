/**
 * The tube tables a spec needs, so the audio thread solves none:
 *   the listening amp's power section, and its preamp when it is one of Tone Stack
 *   Lab's, in the files that lab ships;
 *   V1's, V2's and the other curves those files don't have (`solves` in amps.js), and
 *   V2's grid current, solved here when first asked for: V1's follow its edited parts.
 * A solved table goes by its key, which holds the whole curve; one of an
 * antialiased stage has both its tables.
 */

import { createTubeDataLoader as createFileLoader } from "../../../src/lab/audio/tube-data-loader.js";
import { StageChain, builtTubeTables, tubeTableKeys } from "../../../src/lab/dsp/snapshot-chain.js";
import { gridLoadKey, gridLoadTable } from "../../../src/lab/dsp/grid-load.js";
import { encodeTubeData } from "../../../src/lab/dsp/tube-data.js";
import { TUBE_DATA_FILES } from "../../../tone-stack/src/dsp/tube-data-files.js";
import { PRESETS as STACKS } from "../../../tone-stack/src/models/presets.js";
import { ampTubeData } from "../models/amps.js";
import { PRESETS } from "../models/presets.js";

const BASE = new URL("../../../tone-stack/assets/tube-data/", import.meta.url);
const SOLVED = "tube|", GRID = "grid|", ANTIALIASED = "adaa|";

/** The keys of the curves solved here: V1's, and the amp's `solves`. */
function solvedKeys({ pre, post }, solves) {
  const stages = [pre.find((d) => d.type === "shape"), ...post.filter((d) => d.type === "shape" && solves.includes(d.label))];
  return stages.flatMap((d) => [...tubeTableKeys([d])].map((k) => (d.adaa ? ANTIALIASED + k : k)));
}

/** @param {Object} spec  from `audioSpec`  @returns {string[]} */
export function tubeDataFilesFor(spec) {
  const [head, preset] = spec.snapshot.id.split("/"), { bypass } = spec.snapshot;
  // Bypassed, the preset's own amp: the one most likely to come back.
  const { files: owner, solves } = ampTubeData(bypass ? PRESETS[preset].amp : head), files = TUBE_DATA_FILES[owner];
  if (bypass) return [files.stock];
  const cabId = spec.snapshot.id.split("@")[1].split("/")[0];
  return [files.stock, ...(cabId !== STACKS[owner].cab ? [files.cabs] : []), ...solvedKeys(spec.snapshot, solves), gridLoadKey(spec.gridLoad)];
}

/** One curve's tables as tube data, by its key: `tube|pos|neg|curve`, `adaa|` ahead of it for an antialiased stage, or `grid|curve`. */
export function solveTubeTable(name) {
  if (name.startsWith(GRID)) return encodeTubeData({ plain: { [name]: gridLoadTable(JSON.parse(name.slice(GRID.length))) }, adaa: {} }).buffer;
  const adaa = name.startsWith(ANTIALIASED), key = adaa ? name.slice(ANTIALIASED.length) : name;
  const [, pos, neg] = key.split("|", 3), curve = JSON.parse(key.slice(`${SOLVED}${pos}|${neg}|`.length));
  new StageChain([{ type: "shape", pos: Number(pos), neg: Number(neg), curve, ...(adaa && { adaa }) }], 48000);
  const built = builtTubeTables(), pick = (tables) => (tables[key] ? { [key]: tables[key] } : {});
  if (!(adaa ? built.adaa : built.plain)[key]) throw new Error("the curve built another table than its key's");
  return encodeTubeData({ plain: pick(built.plain), adaa: pick(built.adaa) }).buffer;
}

export function createTubeDataLoader(fetchImpl, opts) {
  const files = createFileLoader(fetchImpl, { base: BASE, ...opts });
  return { load: (name) => ([SOLVED, GRID, ANTIALIASED].some((p) => name.startsWith(p)) ? Promise.resolve().then(() => solveTubeTable(name)) : files.load(name)) };
}
