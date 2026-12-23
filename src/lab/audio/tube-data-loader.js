/**
 * Fetches shipped tube tables (a lab's assets/tube-data/) on demand for the AudioWorklet
 * (worklets cannot fetch). Each file is cached once fetched; a failed fetch is tried
 * once more, then resolves to null and retries on the next request (the worklet falls
 * back to solving curves directly).
 */

/**
 * @param {typeof fetch} [fetchImpl]
 * @param {{ base: URL, retryMs?: number }} opts  the folder the files are in; wait before the second attempt
 * @returns {{ load: (name: string) => Promise<ArrayBuffer|null> }}
 */
export function createTubeDataLoader(fetchImpl = (url) => fetch(url), { base, retryMs = 500 }) {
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
