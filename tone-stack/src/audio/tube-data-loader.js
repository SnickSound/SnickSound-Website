/**
 * Fetches shipped tube tables (`assets/tube-data/`) on demand for the AudioWorklet
 * (worklets cannot fetch). Each file is cached once fetched; failed loads resolve to
 * null and retry on the next request (worklet falls back to solving curves directly).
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

export function allTubeDataFiles() {
  const index = Object.values(TUBE_DATA_FILES);
  return [...index.map((f) => f.stock), ...index.flatMap((f) => (f.cabs ? [f.cabs] : []))];
}

/**
 * @param {typeof fetch} [fetchImpl]
 * @returns {{ load: (name: string) => Promise<ArrayBuffer|null> }}
 */
export function createTubeDataLoader(fetchImpl = (url) => fetch(url)) {
  const files = new Map();
  return {
    load(name) {
      let p = files.get(name);
      if (!p) {
        p = Promise.resolve()
          .then(() => fetchImpl(new URL(name, BASE)))
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .catch(() => null)
          .then((data) => { if (!data) files.delete(name); return data; });
        files.set(name, p);
      }
      return p;
    },
  };
}
