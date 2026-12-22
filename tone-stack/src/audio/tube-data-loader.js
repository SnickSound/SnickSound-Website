/** Tone Stack Lab's tube data files: which ones a spec needs, and their loader (src/lab/audio/tube-data-loader.js). */

import { createTubeDataLoader as createLoader } from "../../../src/lab/audio/tube-data-loader.js";
import { TUBE_DATA_FILES } from "../dsp/tube-data-files.js";

const BASE = new URL("../../assets/tube-data/", import.meta.url);

/** Tube data files needed by `spec` (bypassed amps still fetch stock tables for unbypassing).
 * @returns {string[]} */
export function tubeDataFilesFor(spec) {
  const [head, rest = ""] = spec.snapshot.id.split("/");
  const presetId = spec.snapshot.bypass ? rest : head;
  const files = TUBE_DATA_FILES[presetId];
  if (!files) return [];
  return [files.stock, ...(rest.includes("@") && files.cabs ? [files.cabs] : [])];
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
export const createTubeDataLoader = (fetchImpl, opts) => createLoader(fetchImpl, { base: BASE, ...opts });
