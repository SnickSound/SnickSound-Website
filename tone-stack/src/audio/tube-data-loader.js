/**
 * Fetches shipped tube tables (`assets/tube-data/`) on demand for the AudioWorklet
 * (worklets cannot fetch). Each file is cached once fetched; a failed fetch is tried
 * once more, then resolves to null and retries on the next request (the worklet falls
 * back to solving curves directly).
 */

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

/**
 * @param {typeof fetch} [fetchImpl]
 * @param {{ retryMs?: number, base?: URL }} [opts]  wait before the second attempt; the folder the files are in
 * @returns {{ load: (name: string) => Promise<ArrayBuffer|null> }}
 */
export function createTubeDataLoader(fetchImpl = (url) => fetch(url), { retryMs = 500, base = BASE } = {}) {
  const files = new Map();
  const attempt = (name) => Promise.resolve()
    .then(() => fetchImpl(new URL(name, base)))
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .catch(() => null);
  return {
    load(name) {
      let p = files.get(name);
      if (!p) {
        p = attempt(name)
          .then((data) => data ?? new Promise((r) => setTimeout(r, retryMs)).then(() => attempt(name)))
          .then((data) => { if (!data) files.delete(name); return data; });
        files.set(name, p);
      }
      return p;
    },
  };
}
