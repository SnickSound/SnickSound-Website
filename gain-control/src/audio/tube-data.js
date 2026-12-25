/**
 * The tube tables a spec needs, so the audio thread solves none:
 *   the listening amp's power section, and its preamp when it is one of Tone Stack
 *   Lab's, in the files that lab ships, but for the Mark, whose own are in none;
 *   V1's, V2's and the other curves those files don't have (`solves` in amps.js), and
 *   V2's grid current, solved here when first asked for: V1's follow its edited parts.
 * A solved table goes by its key, which holds the whole curve; one of an
 * antialiased stage has both its tables.
 */

import { createTubeDataLoader as createFileLoader } from "../../../src/lab/audio/tube-data-loader.js";
import { solvingLoader, solveTubeTable as solveCurve, tableNames } from "../../../src/lab/audio/tube-solver.js";
import { gridLoadKey, gridLoadTable } from "../../../src/lab/dsp/grid-load.js";
import { encodeTubeData } from "../../../src/lab/dsp/tube-data.js";
import { TUBE_DATA_FILES } from "../../../tone-stack/src/dsp/tube-data-files.js";
import { PRESETS as STACKS } from "../../../tone-stack/src/models/presets.js";
import { ampTubeData } from "../models/amps.js";
import { PRESETS } from "../models/presets.js";

const BASE = new URL("../../../tone-stack/assets/tube-data/", import.meta.url);
const GRID = "grid|";

/** The keys of the curves solved here: V1's, and the amp's `solves`, or all of them. */
function solvedKeys({ pre, post }, solves) {
  const amp = solves ? post.filter((d) => d.type === "shape" && solves.includes(d.label)) : post;
  return tableNames([pre.find((d) => d.label === "V1"), ...amp]);
}

/** @param {Object} spec  from `audioSpec`  @returns {string[]} */
export function tubeDataFilesFor(spec) {
  const [head, preset] = spec.snapshot.id.split("/"), { bypass } = spec.snapshot;
  // Bypassed, the preset's own amp: the one most likely to come back.
  const { files: owner, solves } = ampTubeData(bypass ? PRESETS[preset].amp : head), files = TUBE_DATA_FILES[owner];
  const stock = files ? [files.stock] : [];
  if (bypass) return stock;
  const cabId = spec.snapshot.id.split("@")[1].split("/")[0];
  return [...stock, ...(files && cabId !== STACKS[owner].cab ? [files.cabs] : []), ...solvedKeys(spec.snapshot, solves), gridLoadKey(spec.gridLoad)];
}

/** One curve's tables as tube data, by its name: a tube table's, or `grid|curve`. */
export function solveTubeTable(name) {
  if (name.startsWith(GRID)) return encodeTubeData({ plain: { [name]: gridLoadTable(JSON.parse(name.slice(GRID.length))) }, adaa: {} }).buffer;
  return solveCurve(name);
}

export function createTubeDataLoader(fetchImpl, opts) {
  const files = createFileLoader(fetchImpl, { base: BASE, ...opts });
  const solving = solvingLoader(files);
  return { load: (name) => (name.startsWith(GRID) ? Promise.resolve().then(() => solveTubeTable(name)) : solving.load(name)) };
}
