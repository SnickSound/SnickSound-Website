/**
 * Tone Stack Lab's sound outside its page: a lab link's query in, the audio the lab plays for it
 * out. The lab's own graph, worklet, clip and levels, with two differences: clip addresses don't
 * depend on the page, and no amp is warmed up beyond the ones played.
 */

import { createAudio } from '../lab/audio/lab-audio.js';
import { CLIPS, CABS, DEFAULT_CAB, DEFAULT_CLIP } from '../lab/audio/assets.js';
import { KNOB_IDS } from '../../tone-stack/src/dsp/stack-engine.js';
import { audioSpec, prepareSpecsOf } from '../../tone-stack/src/models/config.js';
import { ampBrightOf, levelOfSide } from '../../tone-stack/src/models/ab.js';
import { decodeLab } from '../../tone-stack/src/ui/url-state.js';
import { createTubeDataLoader, stockTubeDataFiles, tubeDataFilesFor } from '../../tone-stack/src/audio/tube-data-loader.js';

const LAB = new URL('../../tone-stack/', import.meta.url);

/** @type {import('../lab/audio/lab-audio.js').AudioLab} */
const AUDIO = Object.freeze({
  workletUrl: new URL('src/dsp/tonestack-worklet.js', LAB), processor: 'tonestack', knobs: KNOB_IDS,
  clips: CLIPS.map((c) => ({ ...c, url: new URL(c.url, LAB).href })), testSignals: [], defaultClip: DEFAULT_CLIP,
  cabs: CABS, defaultCab: DEFAULT_CAB,
  ampOf: (spec) => spec.preset, prepareSpecsOf, warmupAmps: [],
  createTubeDataLoader, tubeDataFilesFor, stockTubeDataFiles,
});

/**
 * What a query plays: its active side, as the lab hands it to its audio.
 * @param {string} query
 * @returns {{ spec: Object, cab: string }}
 */
export function setupOf(query) {
  const lab = decodeLab(query), side = lab.sides[lab.active];
  return {
    cab: side.cab,
    spec: audioSpec(side.config, levelOfSide(side), side.cab, {
      bypass: lab.bypass, ampBright: ampBrightOf(side), makeupTrimDb: side.makeupTrimDb,
    }),
  };
}

/** Silence kept after another amp comes in: its first blocks are the ones a phone may not keep up with. */
const SETTLE_MS = 200;

/** @param {Object} hooks  as `createAudio`'s */
export function createLabPlayer(hooks) {
  let preset = null, busy = false, hushed = false, settling = 0;
  const audio = createAudio(AUDIO, {
    ...hooks,
    onBusy(now) {
      busy = now;
      if (hushed) settle();
      hooks.onState({ state: audio.state });
    },
  });

  /** From one amp to another the sound stops until the new one plays: the old one would play on under its name. */
  function hush() {
    hushed = true;
    audio.setLevel(0);
    settle();
  }
  function settle() {
    clearTimeout(settling);
    if (!busy) settling = setTimeout(() => { hushed = false; audio.setLevel(1); }, SETTLE_MS);
  }

  return {
    play: audio.play,
    stop: audio.stop,
    get state() { return audio.state; },
    /** Playing, but what was asked last still loads. */
    get busy() { return busy; },
    get clipLabel() { return audio.clipLabel(audio.clipId); },
    /** The browser holds the sound back until the page is tapped again. */
    get blocked() { return audio.state === 'loading' && !!audio.analyser && audio.analyser.context.state !== 'running'; },
    /** Whether two queries sound the same. */
    same: (a, b) => JSON.stringify(setupOf(a)) === JSON.stringify(setupOf(b)),
    /** Plays `query` from now on, with `next` made ready for a switch. */
    load(query, next) {
      const now = setupOf(query), then = setupOf(next), other = preset !== null && preset !== now.spec.preset;
      preset = now.spec.preset;
      if (other) hush();
      audio.setCab(now.cab);
      audio.setStack(now.spec);
      audio.setStandby(then.spec, then.cab);
    },
  };
}
