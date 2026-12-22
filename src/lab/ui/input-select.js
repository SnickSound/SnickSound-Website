/**
 * INPUT select (DI clips, test signals, local file upload) and plot markers/tuning:
 * - tone / two-tone: marker(s) with curve dB; click/drag/keys tune on the plot
 * - sweep: marker tracking the live sweep frequency
 */

import { noteName, toneKey, tuneTarget, playsNotes, twoToneHz } from "../audio/generators.js";

const UPLOAD_CLIP_OPT = "__upload_clip__";
const tuneHint = () => (matchMedia("(pointer: fine)").matches ? "click the plot to tune" : "tap the plot to tune");

export function formatHz(f) {
  if (f >= 1000) return `${(f / 1000).toFixed(f >= 10000 ? 1 : 2)} kHz`;
  return `${f.toFixed(f < 100 ? 1 : 0)} Hz`;
}

/**
 * @param {{select: HTMLSelectElement, fileInput: HTMLInputElement, audio: object,
 *   plot: object, toast: (msg: string) => void, clips: readonly object[],
 *   testSignals: readonly object[], defaultClip: string, onChoose?: (id: string) => void,
 *   onUpload?: (id: string) => void}} deps
 *   `onChoose`: the clip selected changed; `onUpload`: right after it, for a file just loaded
 */
export function createInputSelect({ select, fileInput, audio, plot, toast, clips, testSignals, defaultClip, onChoose, onUpload }) {
  const group = (label) => {
    const g = document.createElement("optgroup");
    g.label = label;
    select.append(g);
    return g;
  };
  const diGroup = group("DI clips");
  for (const c of clips) diGroup.append(new Option(c.label, c.id));
  const signalGroup = group("Test signals");
  for (const s of testSignals) signalGroup.append(new Option(s.label, s.id));
  select.append(new Option("+ Load your own DI…", UPLOAD_CLIP_OPT));
  let lastClipId = defaultClip;
  select.value = defaultClip;

  const genOf = (id) => testSignals.find((s) => s.id === id)?.gen ?? null;
  const playingGen = () => (audio.state === "playing" ? genOf(audio.playingId) : null);

  function choose(id) {
    lastClipId = id;
    select.value = id;
    audio.setClip(id).then(refresh);
    refresh();
    onChoose?.(id);
  }

  select.addEventListener("change", () => {
    if (select.value === UPLOAD_CLIP_OPT) {
      select.value = lastClipId;
      fileInput.click();
      return;
    }
    choose(select.value);
  });

  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (!file) return;
    const id = audio.addUpload(file);
    diGroup.append(new Option(file.name, id));
    choose(id);
    if (audio.state === "stopped") toast("Press PLAY to hear your DI");
    onUpload?.(id);
  });

  let tuned = false;

  function tune(key, hz) {
    tuned = true;
    audio.setToneHz(key, tuneTarget(key, hz));
    refresh();
  }

  function toneMarkers(key) {
    const hz = audio.toneHz(key);
    const freqs = key === "twoTone" ? twoToneHz(hz) : [hz];
    return freqs.map((f, i) => ({
      hz: f,
      label: playsNotes(key) ? `${noteName(f)} · ${formatHz(f)}` : formatHz(f),
      ...(tuned || i > 0 ? {} : { hint: tuneHint() }),
    }));
  }

  // About 30 times a second, as the output spectrum: every animation frame
  // would redraw the plot up to 120 times a second on a phone.
  let sweepLoop = 0;   // active loop token (0 = stopped)
  function followSweep(token) {
    if (token !== sweepLoop) return;
    if (playingGen()?.kind !== "sweep") { sweepLoop = 0; return; }
    const hz = audio.sweepHz();
    plot.setMarkers(hz ? [{ hz, label: formatHz(hz) }] : null);
    setTimeout(() => requestAnimationFrame(() => followSweep(token)), 33);
  }

  /** Sync plot markers and tuning to current audio state. */
  function refresh() {
    const gen = playingGen();
    if (gen?.kind !== "sweep") sweepLoop = 0;
    const key = toneKey(gen);
    if (key) {
      plot.setMarkers(toneMarkers(key));
      plot.setTuning({ hz: () => audio.toneHz(key), onTune: (f) => tune(key, f) });
      return;
    }
    plot.setTuning(null);
    if (gen?.kind === "sweep") {
      if (!sweepLoop) followSweep(sweepLoop = performance.now() || 1);
    } else {
      plot.setMarkers(null);
    }
  }

  return {
    refresh,
    /** Drop options for uploads the engine discarded, then select `id`. */
    syncClipSelect(id) {
      for (const o of [...select.options]) {
        if (o.value !== UPLOAD_CLIP_OPT && !audio.clipLabel(o.value)) o.remove();
      }
      lastClipId = id;
      select.value = id;
      refresh();
      onChoose?.(id);
    },
  };
}
