/** Tone Stack Lab's tube data files: which ones a spec needs, and their loader (src/lab/audio/tube-data-loader.js). */

import { createTubeDataLoader as createLoader } from "../../../src/lab/audio/tube-data-loader.js";
import { solvingLoader, tableNames } from "../../../src/lab/audio/tube-solver.js";
import { levelSpecOf } from "../models/snapshots.js";
import { TUBE_DATA_FILES } from "../dsp/tube-data-files.js";

const BASE = new URL("../../assets/tube-data/", import.meta.url);

/** The last few answers of `solvesFor`: both A/B sides ask several times a change. */
const solved = new Map();
/** The tables of an amp whose knobs moved that its drive level's don't include. @returns {string[]} */
function solvesFor({ id, pre, post }) {
  if (!id.includes("~")) return [];
  if (!solved.has(id)) {
    const own = levelSpecOf({ id }), shipped = new Set(tableNames([...own.pre, ...own.post]));
    solved.set(id, tableNames([...pre, ...post]).filter((n) => !shipped.has(n)));
    if (solved.size > 8) solved.delete(solved.keys().next().value);
  }
  return solved.get(id);
}

/** Tube data `spec` needs: files, and tables to solve for an amp whose knobs moved (bypassed amps still fetch stock tables for unbypassing).
 * @returns {string[]} */
export function tubeDataFilesFor(spec) {
  const [head, rest = ""] = spec.snapshot.id.split("/");
  const presetId = spec.snapshot.bypass ? rest : head;
  const files = TUBE_DATA_FILES[presetId];
  if (!files) return [];
  return [files.stock, ...(rest.includes("@") && files.cabs ? [files.cabs] : []), ...(spec.snapshot.bypass ? [] : solvesFor(spec.snapshot))];
}

/** Each preset's stock tube data file. @returns {string[]} */
export function stockTubeDataFiles(presetIds) {
  return presetIds.flatMap((id) => (TUBE_DATA_FILES[id] ? [TUBE_DATA_FILES[id].stock] : []));
}

export function allTubeDataFiles() {
  const index = Object.values(TUBE_DATA_FILES);
  return [...index.map((f) => f.stock), ...index.flatMap((f) => (f.cabs ? [f.cabs] : []))];
}

/** @param {typeof fetch} [fetchImpl]  @param {{ retryMs?: number }} [opts] */
export const createTubeDataLoader = (fetchImpl, opts) => solvingLoader(createLoader(fetchImpl, { base: BASE, ...opts }));
