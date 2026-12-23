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
import { labPlayer } from './lab-player.js';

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
      bypass: lab.bypass, ampBright: ampBrightOf(side), ampSettings: side.settings, makeupTrimDb: side.makeupTrimDb,
    }),
  };
}

/** @param {Object} hooks  as `createAudio`'s */
export const createLabPlayer = (hooks) => labPlayer({
  create: (h) => createAudio(AUDIO, h), setupOf, circuitOf: ({ spec }) => spec.preset, ampOut: ', tone stack only',
}, hooks);
