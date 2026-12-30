/**
 * The bench's sound: the dock (lab/ui/transport.js), the clip and the cab, and the stage on the page
 * played behind its amp's own front end.
 */

import { CABS, CLIPS, DEFAULT_CLIP, TEST_SIGNALS } from "../../../src/lab/audio/assets.js";
import { toneKey } from "../../../src/lab/audio/generators.js";
import { oversamplingFactor } from "../../../src/lab/dsp/snapshot-chain.js";
import { CAB_SPECS, DEFAULT_MIC } from "../../../src/lab/models/cabs.js";
import { createCabSelect } from "../../../src/lab/ui/cab-select.js";
import { segmented } from "../../../src/lab/ui/controls.js";
import { createInputSelect } from "../../../src/lab/ui/input-select.js";
import { createMicSelect } from "../../../src/lab/ui/mic-select.js";
import { createPickupSelect } from "../../../src/lab/ui/pickup-select.js";
import { createTransport } from "../../../src/lab/ui/transport.js";
import { createLabAudio } from "../audio/lab-audio.js";
import { kernelRuns } from "../dsp/stage-kernel.js";
import { cabOf, frontOf } from "../models/front-ends.js";
import { MAKEUP_DB } from "../models/loudness.js";
import { levelGain, wiringOf } from "../models/masters.js";
import { isAbrupt, stageSpec } from "../models/stage-spec.js";
import { createToneKnob } from "./tone-knob.js";

const $ = (id) => document.getElementById(id);
/** The plate curves have no frequency axis for a spectrum or a tone's marker. */
const NO_PLOT = { setSpectrum() {}, setMarkers() {}, setTuning() {} };
/** The one input that can leave the preamp out, and where it goes in. */
const SINE = "sine", ENTRIES = [{ id: "jack", label: "Guitar jack" }, { id: "power", label: "Power amp" }];
const SILENT = "Sound needs a newer browser. The curves and readouts work without it.";

/**
 * @param {Object} o
 * @param {(text: string, ms?: number) => void} o.toast
 * @param {Object} o.editor  lab/ui/chip-editor.js, for the pickup's question
 * @param {(trace: { rate: number, points: Float32Array, speaker: Float32Array, fed: Float32Array, of: string } | null) => void} o.onTrace  dsp/power-worklet.js's, `of` what is heard, null once it stops
 * @param {(tone: { key: string, hz: number } | null) => void} o.onInput  another input: which tone, if it is a steady one
 * @param {(hz: number) => void} o.onTune  that tone's frequency turned
 * @param {() => void} o.onEntry  the sine goes in elsewhere (`direct`)
 * @param {() => void} o.onLoad  another cab, so another load on the stage
 */
export function createPlayer({ toast, editor, onTrace, onInput, onTune, onEntry, onLoad }) {
  const runs = kernelRuns(), fronts = new Map();
  /** What the page shows, { config, controls, preamp, bench, fullV }, and what the worklet was last given. */
  let shown = null, sent = null, clip = DEFAULT_CLIP, entry = "jack";
  /** The tube tables the worklet has, by id: they are most of a stage's size, and a turning knob sends one a frame. */
  const learnt = new Set();
  /** The cab the stage is loaded by: with the cab off, the last one. */
  let loadedBy = cabOf("jcm800");
  let mic = DEFAULT_MIC;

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
    onClipReset: (id) => { pickup.dismiss(); input.syncClipSelect(id); choose(id); },
    onCabReset: (id) => { cabs.reset(id); picked(id); },
    onMessage: (message) => { if (message.type === "trace" && audio.state === "playing") onTrace({ ...message, of: `${audio.playingId} ${message.changes}` }); },
  });
  transport.attach(audio);

  const cabs = createCabSelect({ select: $("cab-select"), fileInput: $("cab-file"), audio, cabs: CABS, toast, mic: () => mic, onPick: picked });
  const micSelect = createMicSelect({ select: $("mic-select"), onPick: (at) => { mic = at; audio.setCab(audio.cabId, mic); } });
  micSelect.show({ cab: loadedBy, mic });
  const pickup = createPickupSelect({
    block: $("pickup-block"), select: $("pickup-select"), clipSelect: $("clip-select"), editor, audio, clips: CLIPS, currentClip: () => clip,
    effect: "It sets how hard the clip drives V1.",
  });
  const input = createInputSelect({
    select: $("clip-select"), fileInput: $("clip-file"), audio, plot: NO_PLOT, toast, clips: CLIPS, testSignals: TEST_SIGNALS, defaultClip: clip,
    onChoose: choose, onUpload: pickup.ask,
  });
  const tone = createToneKnob({ block: $("tone-block"), audio, onTune });
  const showEntry = segmented($("entry-pick"), ENTRIES, (id) => id === entry, (id) => { entry = id; showEntry(); feed(); onEntry(); });
  showEntry();

  function choose(id) {
    const key = toneKey(TEST_SIGNALS.find((s) => s.id === id)?.gen);
    clip = id;
    pickup.show();
    tone.show(key);
    onInput(key ? { key, hz: audio.toneHz(key) } : null);
    feed();
    onEntry();
  }

  /** Whether there is a preamp to leave out: a single-ended amp's is the stage's own. */
  const hasEntries = () => clip === SINE && !!shown && !shown.config.drive.preamp;
  const direct = () => hasEntries() && entry === "power";

  /** The stage on the page behind what feeds it now. */
  function feed() {
    $("entry-block").hidden = !hasEntries();
    if (shown) audio.setStack(frontFor(shown), stageAt.bind(null));
  }

  function picked(id) {
    micSelect.show({ cab: id, mic });
    load(id);
  }

  function load(id) {
    if (!CAB_SPECS[id]?.speaker || id === loadedBy) return;
    loadedBy = id;
    onLoad();
  }

  /** The stage as the engine plays it at the context's rate. `fresh`: for a worklet that has nothing yet. */
  function stageAt(sampleRate, fresh) {
    if (fresh) { sent = null; learnt.clear(); }
    const { config, controls, bench, fullV } = shown, { speaker } = CAB_SPECS[loadedBy], wiring = wiringOf(config.drive, controls);
    // Lab level is a gain: turning it leaves the circuit as it is.
    const circuit = JSON.stringify(wiring === "level" ? { ...controls, master: 0 } : controls);
    if (sent?.bench === bench && sent.loadedBy === loadedBy && sent.circuit === circuit) return { master: levelGain(config.drive, controls) };
    const { stage, master } = stageSpec(config, bench, fullV, {
      speaker, controls, fs: oversamplingFactor(sampleRate) * sampleRate, makeupDb: MAKEUP_DB[config.id],
    });
    const abrupt = !!sent && (sent.loadedBy !== loadedBy || isAbrupt(sent.config, config)), rewired = !!sent && (sent.wiring !== wiring || sent.config.bias.kind !== config.bias.kind);
    const tables = new Map([...stage.program.tables].filter(([id]) => !learnt.has(id)));
    for (const id of tables.keys()) learnt.add(id);
    sent = { config, bench, loadedBy, wiring, circuit };
    return { stage: { ...stage, program: { ...stage.program, tables }, abrupt, fresh: rewired }, master };
  }

  /** The amp's front end, or the wire in its place, ready to feed the stage's Master. */
  function frontFor({ config, controls, preamp }) {
    const { key, spec, knobs } = frontOf(config, controls, { state: preamp, direct: direct() });
    if (!fronts.has(key)) {
      if (fronts.size > 100) fronts.clear();
      fronts.set(key, spec());
    }
    return { ...fronts.get(key), knobs };
  }

  $("play-btn").disabled = !runs;
  $("sound-note").hidden = runs;
  $("sound-note").textContent = runs ? "" : SILENT;

  return {
    /** Whether the stages can be heard here. */
    plays: runs,
    get speaker() { return CAB_SPECS[loadedBy].speaker; },
    /** Whether a sine plays straight into the power amp. */
    get direct() { return direct(); },
    /** Another amp's own cab, ahead of its stage. */
    useCabOf(id) {
      loadedBy = cabOf(id);
      cabs.set(loadedBy);
      micSelect.show({ cab: loadedBy, mic });
    },
    /** Plays the stage on the page: { config, controls, preamp, bench, fullV }, `preamp` a state of models/preamps.js, `fullV` as `stageSpec`'s. */
    show(next) {
      if (!runs) return;
      shown = next;
      feed();
    },
  };
}
