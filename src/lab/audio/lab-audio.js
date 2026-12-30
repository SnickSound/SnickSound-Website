/**
 * A lab's audio graph and transport (`createAudio`, on an `AudioLab`):
 *
 *   clip (AudioBufferSource, looped) or test signal (audio/generator-nodes.js)
 *     → clip gain (DI calibration + fades)
 *     → the lab's worklet: amp snapshot around its network (LabAmpEngine)
 *         output 0, the amp:
 *     → cab paths: ConvolverNode (normalize = false) → IR gain → fader
 *                  or the dry "Cab off" fader
 *     → mix → low cut (or straight past it when off) → high cut
 *       (BiquadFilterNodes, models/low-cut.js and high-cut.js)
 *     │ ──→ AnalyserNode: the output spectrum (ui/spectrum.js), what you
 *     │     hear before Output Level
 *     → "output-stage" worklet (Output Level + safety limiter) → destination
 *
 * AudioContext is created lazily on the first `play()` user gesture at the device rate.
 * Changes are click-free (smoothed/crossfaded in the worklet or via GainNode ramps).
 * Tube data loads only for the amps selected (active and standby A/B sides),
 * plus at audio start the warm-up amps' (`warmupAmps`); a
 * spec only posts to the worklet once its tube data arrives, and the amp before
 * it keeps playing meanwhile. A cab's IR loads the same way, on first selection,
 * and goes in with the spec for its speaker load. The cuts play as set with the user's
 * own IR, at stock with the other cabs, and not at all with the cab off.
 */

import { DEFAULT_MIC, USER_IR_ID, cabIrUrl } from "./assets.js";
import { createSignalSource, signalBuffer } from "./generator-nodes.js";
import { TONE_DEFAULT_HZ, toneKey, sweepFrequencyAt } from "./generators.js";
import { downmix, clipGain, irGain, prepareIr } from "./calibration.js";
import { HIGH_CUT_Q_DB, HIGH_CUT_STOCK, highCutHz } from "../models/high-cut.js";
import { LOW_CUT_Q_DB, LOW_CUT_REST_HZ, LOW_CUT_STOCK, lowCutHz } from "../models/low-cut.js";
import { analyserSize } from "../ui/spectrum.js";

/**
 * @typedef {Object} AudioLab  what a lab gives its audio
 * @property {URL} workletUrl       its worklet module, which also registers "output-stage"
 * @property {string} processor     its amp processor's name there
 * @property {readonly string[]} knobs  one AudioParam each
 * @property {readonly Object[]} clips  DI clips; `defaultClip`, the one selected at first
 * @property {readonly Object[]} testSignals
 * @property {string} defaultClip
 * @property {readonly Object[]} cabs   `defaultCab`, the one selected at first
 * @property {string} defaultCab
 * @property {(spec: Object) => string} ampOf  id of the amp a spec plays
 * @property {(ampId: string) => Object[]} prepareSpecsOf  specs that build all of an amp ahead of use
 * @property {(spec: Object) => [Object, Object]} [rehearse]  the opening spec and one with another circuit, to switch
 *           between unheard before the audio starts (`rehearseSwitches`); left out, there is no rehearsal
 * @property {readonly string[]} warmupAmps    amps prepared at audio start whatever is selected
 * @property {() => { load: (name: string) => Promise<ArrayBuffer|null> }} createTubeDataLoader
 * @property {(spec: Object) => string[]} tubeDataFilesFor  tube data files a spec needs
 * @property {(ampIds: string[]) => string[]} stockTubeDataFiles
 */

const FADE_S = 0.03;
const CAB_FADE_S = 0.04;
const CUT_GLIDE_S = 0.015;    // the low and high cuts' time constant to a new frequency
const LOW_CUT_FADE_S = 0.04;  // into and out of the low cut
const SUSPEND_AFTER_MS = 400; // stop → suspend the context (tails, then save power)

/**
 * @param {Object} hooks
 * @param {(state: {state: "stopped"|"loading"|"playing", sampleRate: number|null}) => void} hooks.onState
 * @param {(m: {inputPeak?: number, drive?: Object<string, number>, peak?: number, gain?: number, level?: number, autoReduced?: boolean}) => void} hooks.onMeter
 *        `drive`: per clipping stage of the snapshot, peak input / its clip
 *        knee since the last meter message (1 = at the knee)
 *        `autoReduced`: the output stage lowered the Output Level to `level`
 *        (linear) because the limiter would have acted
 * @param {(message: string) => void} hooks.onError
 * @param {(clipId: string) => void} hooks.onClipReset  an upload failed to
 *        decode and was dropped; `clipId` is the clip now selected
 * @param {(cabId: string) => void} [hooks.onCabReset]  a user IR upload failed
 *        to decode or was silent and was dropped; `cabId` is the cab now selected
 * @param {(cabId: string) => void} [hooks.onCab]  the cab selected, each time it is set
 * @param {(busy: boolean) => void} [hooks.onBusy]  while running, the selected
 *        amp waits for its tube data or the selected clip loads (what plays
 *        before carries on meanwhile)
 * @param {(message: Object) => void} [hooks.onMessage]  what else the lab's processor posts, its meters aside
 */
function holdParam(param, t) {
  if (typeof param.cancelAndHoldAtTime === "function") {
    param.cancelAndHoldAtTime(t);
  } else {
    const v = param.value;
    param.cancelScheduledValues(t);
    param.setValueAtTime(v, t);
  }
}

/** The specs to prepare, with the one that plays first when it isn't one of them (another cab, or an amp's knobs moved). */
export function withOpening(specs, first) {
  return !first || specs.some((s) => s.snapshot.id === first.snapshot.id) ? specs : [...specs, first];
}

/** @param {AudioLab} lab  @param {Object} hooks  as listed above */
export function createAudio(lab, { onState, onMeter, onError, onClipReset, onCabReset, onCab, onBusy, onMessage }) {
  let ctx = null;
  let graph = null;
  let building = null;
  let state = "stopped";
  let generation = 0;          // invalidates stale stop → suspend timers

  let spec = null, specJson = "", specVersion = 0;
  /** What a lab sends with its spec (`setStack`), made for the context's rate as it goes out. */
  let extra = null, extraSent = null;
  const takeExtra = (fresh = false) => { extraSent = extra; return extra && { extra: extra(ctx.sampleRate, fresh) }; };
  let standby = null;          // the other A/B side's spec: its amp is prepared too
  let standbyCab = null;       // { id, mic }
  let cabHeld = false;         // a cab change waits for the spec that goes with it
  let irWait = null;           // the cab path (`pathKey`) whose IR loads, to be played next
  const tubeData = lab.createTubeDataLoader();
  let sentData = new Set();    // tube data files the current worklet has
  let knobs = {};
  let cabId = lab.defaultCab;
  let fallbackCabId = lab.defaultCab;
  let mic = DEFAULT_MIC;       // where the mic sits, on the cabs that have a choice
  let clipId = lab.defaultClip;
  let level = 1;
  let lowHz = lowCutHz(LOW_CUT_STOCK);
  let cutHz = highCutHz(HIGH_CUT_STOCK);
  let cutsFor = lab.defaultCab;   // the cab path that plays, which decides what the cuts do
  const clipLevels = new Map();   // a DI clip's gain over the nominal level, for its pickup

  /** id → { label, url?, file?, gen?, buffer?, gain? } (DI clips and test signals) */
  const clips = new Map([...lab.clips, ...lab.testSignals].map((c) => [c.id, { ...c }]));
  /** Each tunable signal's frequency (Hz, by `toneKey`): kept while stopped, used at the next start. */
  const toneHz = { ...TONE_DEFAULT_HZ };
  /** id → { id, label, irs?, file?, buffer?, gain? } */
  const cabs = new Map(lab.cabs.map((c) => [c.id, { ...c }]));
  const irLoads = new Map();   // a miked cab's IR by `pathKey`: a promise, then { buffer, gain }
  let playing = null;          // { src, gain, clipId, gen, t0, duration }
  let uploads = 0;
  let userIrGen = 0;
  let userIrPending = null;
  let loadedUserIr = null;
  let specWait = 0;            // version of the spec waiting for its tube data
  let clipWait = null;         // clip loading to replace the one playing
  let busy = false;

  function setState(next) {
    state = next;
    onState({ state, sampleRate: ctx?.sampleRate ?? null });
  }

  function updateBusy() {
    const next = specWait !== 0 || clipWait !== null || irWait !== null;
    if (next === busy) return;
    busy = next;
    onBusy?.(busy);
  }

  async function decode(arrayBuffer) {
    return ctx.decodeAudioData(arrayBuffer);
  }

  async function fetchBytes(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return res.arrayBuffer();
  }

  async function loadClip(id) {
    const clip = clips.get(id);
    if (clip.gen) {
      clip.buffer ??= signalBuffer(ctx, clip.gen);
      clip.gain = 1;
      return clip;
    }
    if (clip.buffer) return clip;
    const data = clip.file ? await clip.file.arrayBuffer() : await fetchBytes(clip.url);
    let decoded;
    try {
      decoded = await decode(data);
    } catch {
      // An upload that can't be decoded is forgotten. The selection goes back
      // to the clip that is playing, or to the default clip when stopped.
      if (clip.file) {
        clips.delete(id);
        if (clipId === id) clipId = playing?.clipId ?? lab.defaultClip;
        onClipReset(clipId);
      }
      throw new Error(`Could not decode "${clip.label}". Try WAV, MP3 or FLAC.`);
    }
    const chans = [];
    for (let c = 0; c < decoded.numberOfChannels; c++) chans.push(decoded.getChannelData(c));
    const mono = downmix(chans);
    const buffer = new AudioBuffer({ length: mono.length, numberOfChannels: 1, sampleRate: decoded.sampleRate });
    buffer.copyToChannel(mono, 0);
    clip.buffer = buffer;
    clip.gain = clipGain(mono, decoded.sampleRate);
    return clip;
  }

  async function decodeUserIr(file) {
    const decoded = await decode(await file.arrayBuffer());
    const { ir, gain } = prepareIr(decoded.getChannelData(0), decoded.sampleRate);
    const buffer = new AudioBuffer({ length: ir.length, numberOfChannels: 1, sampleRate: decoded.sampleRate });
    buffer.copyToChannel(ir, 0);
    return { buffer, gain };
  }

  /** A cab's path by its id, and by its mic where it has a choice. */
  const pathKey = (id, at) => (cabs.get(id)?.irs ? `${id} ${at}` : id);
  const wantedPath = () => pathKey(cabId, mic);
  const irReady = (key) => { const ir = irLoads.get(key); return !!ir && !(ir instanceof Promise); };

  /** A miked cab's IR, fetched once; one that fails is asked for again next time. Null for the other cabs. */
  function loadIr(id, at) {
    const file = cabs.get(id)?.irs?.[at];
    if (!file) return null;
    const key = pathKey(id, at);
    if (!irLoads.has(key)) {
      const load = fetchBytes(cabIrUrl(file)).then(decode).then((decoded) => {
        const ir = { buffer: decoded, gain: irGain(decoded.getChannelData(0), decoded.sampleRate) };
        irLoads.set(key, ir);
        return ir;
      });
      irLoads.set(key, load);
      load.catch(() => irLoads.delete(key));
    }
    return Promise.resolve(irLoads.get(key));
  }

  function buildCabPath(buffer, gain, outputNode) {
    const fader = new GainNode(ctx, { gain: 0 });
    fader.connect(outputNode);
    let head = fader;
    if (buffer) {
      const conv = new ConvolverNode(ctx, { disableNormalization: true });
      conv.buffer = buffer;
      const trim = new GainNode(ctx, { gain });
      conv.connect(trim).connect(fader);
      head = conv;
    }
    return { head, fader, connected: false, timer: 0 };
  }

  function retireCabPath(p) {
    clearTimeout(p.timer);
    const t = ctx.currentTime;
    holdParam(p.fader.gain, t);
    p.fader.gain.linearRampToValueAtTime(0, t + CAB_FADE_S);
    setTimeout(() => {
      if (p.connected) {
        try { graph?.stack.disconnect(p.head, 0); } catch {}
        p.connected = false;
      }
      try { p.fader.disconnect(); } catch {}
    }, (CAB_FADE_S + 0.1) * 1000);
  }

  async function build() {
    ctx = new AudioContext({ latencyHint: "interactive" });
    await ctx.audioWorklet.addModule(lab.workletUrl);
    // The initial circuit and knob positions go in at construction, so the
    // first block already runs them (see the worklet's constructor).
    specVersion = 0;
    const parameterData = { specVersion: 0 };
    for (const name of lab.knobs) if (knobs[name] !== undefined) parameterData[name] = knobs[name];
    // The opening amps' tube data, and only those amps prepared, with the
    // warm-up amps (`warmupAmps`) when their data loads. A spec that
    // changes meanwhile goes out at the end, after its own data (`postSpec`).
    const startSpec = spec;
    const other = startSpec && standby && lab.ampOf(standby) !== lab.ampOf(startSpec) ? standby : null;
    const opening = [startSpec, other].filter(Boolean);
    const warmup = lab.warmupAmps.filter((id) => !opening.some((s) => lab.ampOf(s) === id));
    const warmupFiles = lab.stockTubeDataFiles(warmup);
    const startFiles = [...new Set([...opening.flatMap((s) => lab.tubeDataFilesFor(s)), ...warmupFiles])];
    const startData = await Promise.all(startFiles.map((f) => tubeData.load(f)));
    sentData = new Set(startFiles.filter((f, i) => startData[i]));
    // Without its data a warm-up amp would solve its tube curves here: skipped.
    const warmed = warmup.filter((id) => lab.stockTubeDataFiles([id]).every((f) => sentData.has(f)));
    const stack = new AudioWorkletNode(ctx, lab.processor, {
      numberOfInputs: 1, numberOfOutputs: 2, outputChannelCount: [1, 1],
      channelCount: 1, channelCountMode: "explicit", channelInterpretation: "speakers",
      parameterData,
      processorOptions: {
        ...(startSpec ? { spec: startSpec } : {}), specVersion: 0, ...takeExtra(true),
        tubeData: startData.filter(Boolean),
        prepare: withOpening([...opening.map((s) => lab.ampOf(s)), ...warmed].flatMap((id) => lab.prepareSpecsOf(id)), startSpec),
        ...(startSpec && lab.rehearse && { rehearse: lab.rehearse(startSpec) }),
      },
    });
    if (startSpec) specJson = JSON.stringify({ ...startSpec, knobs: undefined });
    const output = new AudioWorkletNode(ctx, "output-stage", {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
      channelCount: 1, channelCountMode: "explicit", channelInterpretation: "speakers",
      processorOptions: { output: { level } },
    });
    stack.port.onmessage = (e) => {
      if (e.data?.type === "meter") onMeter({ inputPeak: e.data.inputPeak, drive: e.data.drive });
      else if (e.data) onMessage?.(e.data);
    };
    output.port.onmessage = (e) => {
      const d = e.data;
      if (d?.type !== "meter") return;
      // An automatic reduction lives in the worklet; mirror it so a later
      // rebuild starts from the reduced level.
      if (d.autoReduced) level = d.level;
      onMeter({ peak: d.peak, gain: d.gain, level: d.level, autoReduced: d.autoReduced });
    };
    output.connect(ctx.destination);

    // The cab paths meet here, before the two cuts and Output Level: the output
    // spectrum's analyser listens to what you hear, and turning OUT doesn't move it.
    const mix = new GainNode(ctx);
    cutsFor = wantedPath();
    const cut = new BiquadFilterNode(ctx, { type: "lowpass", frequency: cutFrequency(), Q: HIGH_CUT_Q_DB });
    const lowCut = new BiquadFilterNode(ctx, { type: "highpass", frequency: lowCutFrequency(), Q: LOW_CUT_Q_DB });
    const lowIsOn = lowNow() > 0, lowOn = new GainNode(ctx, { gain: lowIsOn ? 1 : 0 }), lowOff = new GainNode(ctx, { gain: lowIsOn ? 0 : 1 });
    mix.connect(lowCut).connect(lowOn).connect(cut);
    mix.connect(lowOff).connect(cut);
    cut.connect(output);
    const analyser = new AnalyserNode(ctx, {
      fftSize: analyserSize(ctx.sampleRate), smoothingTimeConstant: 0.8, minDecibels: -200, maxDecibels: 0,
    });
    cut.connect(analyser);

    // IRs are decoded at this context's rate.
    irLoads.clear();

    // If a custom user IR was queued while stopped, decode it now (falling
    // back cleanly to the previous built-in cab on invalid files).
    if (userIrPending) {
      const pendingFile = userIrPending;
      const gen = userIrGen;
      try {
        const { buffer, gain } = await decodeUserIr(pendingFile);
        if (gen === userIrGen) {
          loadedUserIr = { label: pendingFile.name, buffer, gain };
          cabs.set(USER_IR_ID, { id: USER_IR_ID, ...loadedUserIr });
          userIrPending = null;
        }
      } catch {
        if (gen === userIrGen) {
          cabs.delete(USER_IR_ID);
          userIrPending = null;
          if (cabId === USER_IR_ID) cabId = cabs.has(fallbackCabId) ? fallbackCabId : lab.defaultCab;
          onCab?.(cabId);
          onCabReset?.(cabId);
          onError(`Could not decode IR "${pendingFile.name}". Try WAV, FLAC or MP3.`);
        }
      }
    }

    // The cab that plays first: one picked meanwhile loads in its turn.
    for (let key = null; key !== wantedPath();) {
      key = wantedPath();
      await loadIr(cabId, mic);
    }

    graph = { stack, output, mix, lowCut, lowOn, lowOff, lowIsOn, cut, analyser, paths: new Map() };
    const changed = postSpec(false);   // only if the spec changed while the IRs loaded
    postExtra();
    applyKnobs(changed);
    applyLevel();
    cabHeld = false;
    irWait = null;
    switchCab(wantedPath(), true);
    readyStandbyCab();
  }

  /** The cab's path into the mix, built on first use; null for an IR not here yet. */
  function cabPath(key) {
    let p = graph.paths.get(key);
    if (p) return p;
    const [id, at] = key.split(" ");
    if (at) {
      if (!irReady(key)) return null;
      const { buffer, gain } = irLoads.get(key);
      p = buildCabPath(buffer, gain, graph.mix);
      graph.paths.set(key, p);
      return p;
    }
    const cab = cabs.get(id);
    if (!cab || (id === USER_IR_ID && !cab.buffer)) return null;
    p = buildCabPath(cab.buffer, cab.gain ?? 1, graph.mix);
    graph.paths.set(id, p);
    return p;
  }

  /** The standby side's cab, built ahead of a flip. */
  function readyStandbyCab() {
    if (!graph || !standbyCab) return;
    const { id, mic: at } = standbyCab, key = pathKey(id, at), load = loadIr(id, at);
    if (!load || irReady(key)) cabPath(key);
    else load.then(() => { if (graph) cabPath(key); }, () => {});   // asked for again, and reported, at the flip
  }

  /** Another cab, or mic: it plays once its IR is here, with the spec that goes with it. */
  function holdCab() {
    const key = wantedPath(), load = irReady(key) ? null : loadIr(cabId, mic);
    cabHeld = true;
    irWait = load && key;
    updateBusy();
    load?.then(() => irDone(key), (err) => irDone(key, err));
  }

  /** The IR of the cab picked last is here, or failed: what waited for it goes in. */
  function irDone(key, failed) {
    if (irWait !== key) return;
    irWait = null;
    if (failed) onError(failed.message ?? String(failed));
    updateBusy();
    if (specWait !== 0) return;   // the spec's own wait does the rest
    postExtra();
    releaseCab();
  }

  function sendTubeData(name, data) {
    if (!graph || !data || sentData.has(name)) return;
    graph.stack.port.postMessage({ type: "tubeData", data });
    sentData.add(name);
  }

  /**
   * The spec to the worklet, after the tube data it needs (port messages
   * arrive in order). One that a newer spec replaced while its data loaded
   * is dropped. Returns whether the spec changed (its version advanced).
   */
  function postSpec(force) {
    if (!graph || !spec) return false;
    const json = JSON.stringify({ ...spec, knobs: undefined });
    if (!force && json === specJson) return false;
    specJson = json;
    specVersion++;
    const version = specVersion, s = spec, stack = graph.stack;
    const missing = lab.tubeDataFilesFor(s).filter((f) => !sentData.has(f));
    if (!missing.length && !irWait) {
      stack.port.postMessage({ type: "spec", spec: s, version, ...takeExtra() });
      specWait = 0;
      updateBusy();
      releaseCab();
      return true;
    }
    specWait = version;
    updateBusy();
    const ir = irWait && Promise.resolve(irLoads.get(irWait)).catch(() => {});
    Promise.all([...missing.map((f) => tubeData.load(f)), ir]).then((data) => {
      if (specWait === version) { specWait = 0; updateBusy(); }
      if (graph?.stack !== stack) return;
      missing.forEach((f, i) => sendTubeData(f, data[i]));
      if (version !== specVersion) return;
      stack.port.postMessage({ type: "spec", spec: s, version, ...takeExtra() });
      releaseCab();
    });
    return true;
  }

  /** The lab's extra on its own, when the spec it goes with is already there. */
  function postExtra() {
    if (graph && specWait === 0 && !irWait && extra !== extraSent) graph.stack.port.postMessage({ type: "extra", ...takeExtra() });
  }

  /** A held cab change goes in with its spec. */
  function releaseCab() {
    if (!cabHeld) return;
    if (irWait) return;           // `irDone` releases it
    cabHeld = false;
    switchCab(wantedPath(), false);
  }

  function applyKnobs(updateVersion = false) {
    if (!graph) return;
    const t = ctx.currentTime;
    for (const name of lab.knobs) {
      if (knobs[name] === undefined) continue;
      graph.stack.parameters.get(name).setValueAtTime(knobs[name], t);
    }
    if (updateVersion) graph.stack.parameters.get("specVersion").setValueAtTime(specVersion, t);
  }

  function applyLevel() {
    if (!graph) return;
    graph.output.port.postMessage({ type: "level", gain: level });
  }

  /** A cut's frequency with the cab that plays: as `set` with the user's IR, `none` with the cab off. */
  const cutNow = (set, stock, none) => (cutsFor === USER_IR_ID ? set : cutsFor === "off" ? none : stock);
  const lowNow = () => cutNow(lowHz, lowCutHz(LOW_CUT_STOCK), 0);
  const highNow = () => cutNow(cutHz, highCutHz(HIGH_CUT_STOCK), Infinity);

  /** Off goes around the filter: even at rest, its phase shift would raise the peaks the limiter sees. */
  const lowCutFrequency = () => Math.max(lowNow(), LOW_CUT_REST_HZ);

  function applyLowCut() {
    if (!graph) return;
    const t = ctx.currentTime, on = lowNow() > 0;
    graph.lowCut.frequency.setTargetAtTime(lowCutFrequency(), t, CUT_GLIDE_S);
    if (on === graph.lowIsOn) return;
    graph.lowIsOn = on;
    for (const [node, gain] of [[graph.lowOn, on ? 1 : 0], [graph.lowOff, on ? 0 : 1]]) {
      holdParam(node.gain, t);
      node.gain.linearRampToValueAtTime(gain, t + LOW_CUT_FADE_S);
    }
  }

  /** Off is the filter at half the sample rate, where it passes everything. */
  const cutFrequency = () => Math.min(highNow(), ctx.sampleRate / 2);

  function applyHighCut() {
    if (!graph) return;
    graph.cut.frequency.setTargetAtTime(cutFrequency(), ctx.currentTime, CUT_GLIDE_S);
  }

  function switchCab(key, instant) {
    if (!graph) return;
    // An IR that didn't load leaves the cab before it playing.
    if (!cabPath(key) && key.includes(" ")) return;
    cutsFor = key;
    applyLowCut();
    applyHighCut();
    const t = ctx.currentTime;
    for (const [pid, p] of graph.paths) {
      const on = pid === key;
      clearTimeout(p.timer);
      if (on && !p.connected) {
        // A path is only fed (and convolving) while it is audible.
        graph.stack.connect(p.head, 0);
        p.connected = true;
      }
      holdParam(p.fader.gain, t);
      p.fader.gain.linearRampToValueAtTime(on ? 1 : 0, t + (instant ? 0.005 : CAB_FADE_S));
      if (!on && p.connected) {
        p.timer = setTimeout(() => {
          graph.stack.disconnect(p.head, 0);
          p.connected = false;
        }, (CAB_FADE_S + 0.1) * 1000);
      }
    }
  }

  function clipSource(buffer) {
    const src = new AudioBufferSourceNode(ctx, { buffer, loop: true });
    const handle = { output: src, start: (t) => src.start(t), stop: (t) => src.stop(t), onended: null };
    src.onended = () => handle.onended?.();
    return handle;
  }

  const playGain = (clip) => clip.gain * (clipLevels.get(clip.id) ?? 1);

  function startClip(clip) {
    const t = ctx.currentTime;
    const gain = new GainNode(ctx, { gain: 0 });
    const src = clip.gen
      ? createSignalSource(ctx, clip.gen, { buffer: clip.buffer, hz: toneHz[toneKey(clip.gen)] })
      : clipSource(clip.buffer);
    src.output.connect(gain).connect(graph.stack);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(playGain(clip), t + FADE_S);
    src.start(t);
    const old = playing;
    playing = { src, gain, clipId: clip.id, gen: clip.gen ?? null, t0: t, duration: clip.buffer?.duration ?? 0 };
    if (old) fadeOut(old);
  }

  function fadeOut(p) {
    const t = ctx.currentTime;
    holdParam(p.gain.gain, t);
    p.gain.gain.linearRampToValueAtTime(0, t + FADE_S);
    p.src.stop(t + FADE_S + 0.01);
    p.src.onended = () => p.gain.disconnect();
  }

  async function play() {
    if (state === "playing" || state === "loading") return;
    const gen = ++generation;
    setState("loading");
    try {
      if (!graph) {
        building ??= build();
        try {
          await building;
        } catch (err) {
          // Let the next PLAY start over with a fresh context.
          building = null;
          graph = null;
          ctx?.close().catch(() => {});
          ctx = null;
          throw err;
        }
      }
      if (gen !== generation) return;   // stopped while it was built: the context stays suspended
      await ctx.resume();
      let clip;
      const requestedClip = clipId;
      try {
        clip = await loadClip(clipId);
      } catch (err) {
        if (clipId === requestedClip) throw err;
        onError(err?.message ?? String(err));
        clip = await loadClip(clipId);
      }
      if (gen !== generation) return;
      startClip(clip);
      setState("playing");
    } catch (err) {
      if (gen === generation) setState("stopped");
      onError(err?.message ?? String(err));
    }
  }

  function stop() {
    if (state === "stopped") return;
    const gen = ++generation;
    if (playing) { fadeOut(playing); playing = null; }
    setState("stopped");
    setTimeout(() => {
      if (gen === generation && ctx && state === "stopped") ctx.suspend();
    }, SUSPEND_AFTER_MS);
  }

  // Out of sight (screen off, another tab) it stops: a phone slows the page down there, and the sound breaks up.
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });

  return {
    play,
    stop,
    get state() { return state; },
    get sampleRate() { return ctx?.sampleRate ?? null; },
    get analyser() { return graph?.analyser ?? null; },

    /**
     * @param {(sampleRate: number, fresh: boolean) => Object} [nextExtra]  more for the lab's own processor, in step with the spec: a new
     *        function each time it changes, called as it goes out. `fresh`: to a new processor, which has had nothing yet
     */
    setStack(nextSpec, nextExtra = null) {
      spec = nextSpec;
      extra = nextExtra;
      knobs = nextSpec.knobs;
      for (const f of lab.tubeDataFilesFor(nextSpec)) tubeData.load(f);
      const changed = postSpec(false);
      postExtra();
      applyKnobs(changed);
    },

    /**
     * The standby A/B side: its tube data goes to the worklet ahead of a flip
     * (its amp is prepared too when audio starts), its cab's path is built.
     */
    setStandby(nextSpec, nextCabId, nextMic = DEFAULT_MIC) {
      standby = nextSpec;
      standbyCab = nextCabId ? { id: nextCabId, mic: nextMic } : null;
      for (const f of lab.tubeDataFilesFor(nextSpec)) tubeData.load(f).then((data) => sendTubeData(f, data));
      readyStandbyCab();
    },

    setKnobs(nextKnobs) {
      knobs = { ...nextKnobs };
      applyKnobs(false);
    },

    /** A DI clip's gain (linear) over its nominal level, for a hotter pickup. */
    setClipLevel(id, gain) {
      clipLevels.set(id, gain);
      if (playing?.clipId !== id) return;
      const t = ctx.currentTime;
      holdParam(playing.gain.gain, t);
      playing.gain.gain.linearRampToValueAtTime(playGain(clips.get(id)), t + FADE_S);
    },

    /** Output Level, linear gain (0 = mute). */
    setLevel(gain) {
      level = gain;
      applyLevel();
    },

    /** The low cut after the cab, Hz (0 = off), with the user's IR. */
    setLowCut(hz) {
      lowHz = hz;
      applyLowCut();
    },

    /** The high cut after the cab, Hz (Infinity = off), with the user's IR. */
    setHighCut(hz) {
      cutHz = hz;
      applyHighCut();
    },

    /** The cab, and where its mic sits on one that has a choice. */
    setCab(id, at = DEFAULT_MIC) {
      if (!cabs.has(id)) return;
      cabId = id;
      mic = at;
      onCab?.(id);
      if (id !== USER_IR_ID) fallbackCabId = id;
      if (!graph) return;
      // The spec for the new cab's speaker load follows in the same task: the
      // IR switches with it, after its tube data (the amp before keeps its cab).
      holdCab();
      queueMicrotask(() => { if (specWait === 0) releaseCab(); });
    },

    get cabId() { return cabId; },

    cabLabel(id) { return cabs.get(id)?.label ?? ""; },

    /**
     * Load a single user-uploaded cab IR into the USER_IR_ID slot, replacing
     * any previous custom IR. On failure, restores the previous working cab.
     */
    async setUserIr(file) {
      const gen = ++userIrGen;
      const prevCabId = cabId !== USER_IR_ID ? cabId : (loadedUserIr ? USER_IR_ID : fallbackCabId);
      if (cabId !== USER_IR_ID) fallbackCabId = cabId;
      cabs.set(USER_IR_ID, { id: USER_IR_ID, label: file.name, file });
      cabId = USER_IR_ID;
      onCab?.(cabId);
      irWait = null;
      updateBusy();
      userIrPending = file;

      if (building && !graph) {
        try { await building; } catch { return; }
      }
      if (!graph || gen !== userIrGen) return;

      let decoded;
      try {
        decoded = await decodeUserIr(file);
      } catch {
        if (gen !== userIrGen) return;
        userIrPending = null;
        if (loadedUserIr) cabs.set(USER_IR_ID, { id: USER_IR_ID, ...loadedUserIr });
        else cabs.delete(USER_IR_ID);
        cabId = prevCabId;
        onCab?.(cabId);
        holdCab();   // its own IR may not have come in yet
        if (specWait === 0) releaseCab();
        onCabReset?.(cabId);
        onError(`Could not decode IR "${file.name}". Try WAV, FLAC or MP3.`);
        return;
      }
      if (gen !== userIrGen) return;
      userIrPending = null;
      loadedUserIr = { label: file.name, buffer: decoded.buffer, gain: decoded.gain };
      cabs.set(USER_IR_ID, { id: USER_IR_ID, ...loadedUserIr });

      const oldPath = graph.paths.get(USER_IR_ID);
      const nextPath = buildCabPath(decoded.buffer, decoded.gain, graph.mix);
      graph.paths.set(USER_IR_ID, nextPath);
      if (oldPath) retireCabPath(oldPath);
      if (cabId === USER_IR_ID) switchCab(USER_IR_ID, false);
    },

    async setClip(id) {
      if (!clips.has(id)) return;
      clipId = id;
      clipWait = null;
      if (state !== "playing") { updateBusy(); return; }
      const gen = generation;
      const c = clips.get(id);
      if (!c.buffer && !c.gen) clipWait = id;
      updateBusy();
      try {
        const clip = await loadClip(id);
        if (gen === generation && state === "playing" && clipId === id) startClip(clip);
      } catch (err) {
        onError(err?.message ?? String(err));
      } finally {
        if (clipWait === id) { clipWait = null; updateBusy(); }
      }
    },

    get clipId() { return clipId; },

    get playingId() { return playing?.clipId ?? null; },

    /** Set a tunable signal's frequency (`toneKey`); glides if playing, saved for next start otherwise. */
    setToneHz(key, hz) {
      toneHz[key] = hz;
      if (playing?.gen && toneKey(playing.gen) === key) playing.src.setFrequency(hz, ctx.currentTime);
    },

    toneHz(key) { return toneHz[key]; },

    /** Current audible sweep frequency (latency-compensated), or null if not playing a sweep. */
    sweepHz() {
      if (playing?.gen?.kind !== "sweep" || !playing.duration) return null;
      const t = ctx.currentTime - playing.t0 - (ctx.outputLatency || 0) - (ctx.baseLatency || 0);
      if (t < 0) return null;
      return sweepFrequencyAt(t % playing.duration);
    },

    addUpload(file) {
      const id = `upload-${++uploads}`;
      clips.set(id, { id, label: file.name, file });
      return id;
    },

    clipLabel(id) { return clips.get(id)?.label ?? ""; },
  };
}
