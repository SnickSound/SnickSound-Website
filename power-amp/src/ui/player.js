/**
 * The bench's sound: the dock (lab/ui/transport.js), the clip and the cab, and the stage on the page
 * played behind its amp's own front end. A stage with no inverter has no sound yet.
 */

import { CABS, CLIPS, DEFAULT_CLIP, TEST_SIGNALS } from "../../../src/lab/audio/assets.js";
import { oversamplingFactor } from "../../../src/lab/dsp/snapshot-chain.js";
import { CAB_SPECS } from "../../../src/lab/models/cabs.js";
import { createCabSelect } from "../../../src/lab/ui/cab-select.js";
import { createInputSelect } from "../../../src/lab/ui/input-select.js";
import { createPickupSelect } from "../../../src/lab/ui/pickup-select.js";
import { createTransport } from "../../../src/lab/ui/transport.js";
import { createLabAudio } from "../audio/lab-audio.js";
import { kernelRuns } from "../dsp/stage-kernel.js";
import { cabOf, frontFromPreset, frontOnto, frontSpec } from "../models/front-ends.js";
import { MAKEUP_DB } from "../models/loudness.js";
import { levelGain, wiringOf } from "../models/masters.js";
import { isAbrupt, stageSpec } from "../models/stage-spec.js";

const $ = (id) => document.getElementById(id);
/** The plate curves have no frequency axis for a spectrum or a tone's marker. */
const NO_PLOT = { setSpectrum() {}, setMarkers() {}, setTuning() {} };
const SILENT = {
  browser: "Sound needs a newer browser. The curves and readouts work without it.",
  stage: "Single-ended stages have no sound yet: curves and readouts only.",
};

/**
 * @param {Object} o
 * @param {(text: string, ms?: number) => void} o.toast
 * @param {Object} o.editor  lab/ui/chip-editor.js, for the pickup's question
 * @param {(points: Float32Array | null) => void} o.onTrace
 * @param {() => void} o.onLoad  another cab, so another load on the stage
 */
export function createPlayer({ toast, editor, onTrace, onLoad }) {
  const runs = kernelRuns(), fronts = new Map();
  /** What the page shows, { config, controls, bench, fullW }, and what the worklet was last given. */
  let shown = null, sent = null, clip = DEFAULT_CLIP;
  /** The tube tables the worklet has, by id: they are most of a stage's size, and a turning knob sends one a frame. */
  const learnt = new Set();
  /** The cab the stage is loaded by: with the cab off, the last one. */
  let loadedBy = cabOf("jcm800");

  const transport = createTransport({
    el: {
      play: $("play-btn"), playLabel: $("play-label"), badge: $("audio-badge"), loading: $("lab-loading"),
      inValue: $("in-value"), inMeter: $("in-meter"),
      outBlock: $("out-block"), outKnob: $("out-knob-host"), outValue: $("out-value"), outMeter: $("out-meter"), outAuto: $("out-auto"),
    },
    plot: NO_PLOT, toast, onState: (state) => { input.refresh(); if (state !== "playing") onTrace(null); },
  });
  const audio = createLabAudio({
    ...transport.hooks,
    onError: (message) => toast(message),
    onClipReset: (id) => { pickup.dismiss(); input.syncClipSelect(id); },
    onCabReset: (id) => { cabs.reset(id); load(id); },
    onMessage: ({ type, points }) => { if (type === "trace" && audio.state === "playing") onTrace(points); },
  });
  transport.attach(audio);

  const cabs = createCabSelect({ select: $("cab-select"), fileInput: $("cab-file"), audio, cabs: CABS, toast, onPick: load });
  const pickup = createPickupSelect({
    block: $("pickup-block"), select: $("pickup-select"), clipSelect: $("clip-select"), editor, audio, clips: CLIPS, currentClip: () => clip,
    effect: "It sets how hard the clip drives V1.",
  });
  const input = createInputSelect({
    select: $("clip-select"), fileInput: $("clip-file"), audio, plot: NO_PLOT, toast, clips: CLIPS, testSignals: TEST_SIGNALS, defaultClip: clip,
    onChoose: (id) => { clip = id; pickup.show(); }, onUpload: pickup.ask,
  });

  function load(id) {
    if (!CAB_SPECS[id]?.speaker || id === loadedBy) return;
    loadedBy = id;
    onLoad();
  }

  /** The stage as the engine plays it at the context's rate. `fresh`: for a worklet that has nothing yet. */
  function stageAt(sampleRate, fresh) {
    if (fresh) { sent = null; learnt.clear(); }
    const { config, controls, bench, fullW } = shown, { speaker } = CAB_SPECS[loadedBy], wiring = wiringOf(config.drive, controls);
    // Lab level is a gain: turning it leaves the circuit as it is.
    const circuit = JSON.stringify(wiring === "level" ? { ...controls, master: 0 } : controls);
    if (sent?.bench === bench && sent.loadedBy === loadedBy && sent.circuit === circuit) return { master: levelGain(config.drive, controls) };
    const { stage, master } = stageSpec(config, bench, Math.sqrt(2 * fullW * config.speaker), {
      speaker, controls, fs: oversamplingFactor(sampleRate) * sampleRate, makeupDb: MAKEUP_DB[config.id],
    });
    const abrupt = !!sent && (sent.loadedBy !== loadedBy || isAbrupt(sent.config, config)), rewired = !!sent && sent.wiring !== wiring;
    const tables = new Map([...stage.program.tables].filter(([id]) => !learnt.has(id)));
    for (const id of tables.keys()) learnt.add(id);
    sent = { config, bench, loadedBy, wiring, circuit };
    return { stage: { ...stage, program: { ...stage.program, tables }, abrupt, fresh: rewired }, master };
  }

  /** The amp's front end, ready to feed the stage's Master. */
  function frontFor({ id, drive }, controls) {
    const own = frontFromPreset(id), onto = frontOnto(own, drive, controls), key = onto === own ? id : `${id} on a pot`;
    if (!fronts.has(key)) fronts.set(key, frontSpec(onto));
    return fronts.get(key);
  }

  return {
    /** Whether a stage can be heard here. */
    plays: (config) => runs && !!config.drive,
    get speaker() { return CAB_SPECS[loadedBy].speaker; },
    /** Another amp's own cab, ahead of its stage. */
    useCabOf(id) {
      if (!(id in MAKEUP_DB)) return;
      loadedBy = cabOf(id);
      cabs.set(loadedBy);
    },
    /** Plays the stage on the page: { config, controls, bench, fullW }. */
    show(next) {
      const on = runs && !!next.config.drive;
      $("play-btn").disabled = !on;
      $("sound-note").hidden = on;
      $("sound-note").textContent = on ? "" : SILENT[runs ? "stage" : "browser"];
      if (!on) { audio.stop(); return; }
      shown = next;
      audio.setStack(frontFor(next.config, next.controls), stageAt.bind(null));
    },
  };
}
