/** Power Amp Lab's audio: the shared graph and transport (src/lab/audio/lab-audio.js) with its worklet, clips, cabs and front ends. */

import { createAudio } from "../../../src/lab/audio/lab-audio.js";
import { CLIPS, TEST_SIGNALS, CABS, DEFAULT_CLIP } from "../../../src/lab/audio/assets.js";
import { createTubeDataLoader, tubeDataFilesFor as gainControlFiles } from "../../../gain-control/src/audio/tube-data.js";
import { tubeDataFilesFor as toneStackFiles } from "../../../tone-stack/src/audio/tube-data-loader.js";
import { FRONT_NETWORK } from "../dsp/front-network.js";
import { cabOf } from "../models/front-ends.js";

/** Specs by snapshot, as audio starts: what plays first is built ahead of the first block. */
const opening = new Map();

/** @type {import('../../../src/lab/audio/lab-audio.js').AudioLab} */
const POWER_AMP_AUDIO = Object.freeze({
  workletUrl: new URL("../dsp/power-worklet.js", import.meta.url), processor: "power-amp", knobs: FRONT_NETWORK.knobs,
  clips: CLIPS, testSignals: TEST_SIGNALS, defaultClip: DEFAULT_CLIP, cabs: CABS, defaultCab: cabOf("jcm800"),
  ampOf: (spec) => { opening.set(spec.snapshot.id, spec); return spec.snapshot.id; },
  prepareSpecsOf: (id) => [opening.get(id)],
  warmupAmps: [], stockTubeDataFiles: () => [],
  // Gain Control Lab's loader has Tone Stack Lab's files too, and solves what is in none. Its circuits are the ones with a grid on them.
  createTubeDataLoader, tubeDataFilesFor: (spec) => (spec.gridLoad ? gainControlFiles : toneStackFiles)(spec),
});

/** @param {Object} hooks  as `createAudio`'s */
export const createLabAudio = (hooks) => createAudio(POWER_AMP_AUDIO, hooks);
