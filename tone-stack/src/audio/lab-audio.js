/** Tone Stack Lab's audio: the shared graph and transport (src/lab/audio/lab-audio.js) with its worklet, clips, cabs and amps. */

import { createAudio } from "../../../src/lab/audio/lab-audio.js";
import { CLIPS, TEST_SIGNALS, CABS, DEFAULT_CAB, DEFAULT_CLIP } from "../../../src/lab/audio/assets.js";
import { KNOB_IDS } from "../dsp/stack-engine.js";
import { prepareSpecsOf, WARMUP_PRESETS } from "../models/config.js";
import { createTubeDataLoader, tubeDataFilesFor, stockTubeDataFiles } from "./tube-data-loader.js";

/** @type {import('../../../src/lab/audio/lab-audio.js').AudioLab} */
const TONE_STACK_AUDIO = Object.freeze({
  workletUrl: new URL("../dsp/tonestack-worklet.js", import.meta.url), processor: "tonestack", knobs: KNOB_IDS,
  clips: CLIPS, testSignals: TEST_SIGNALS, defaultClip: DEFAULT_CLIP, cabs: CABS, defaultCab: DEFAULT_CAB,
  ampOf: (spec) => spec.preset, prepareSpecsOf, warmupAmps: WARMUP_PRESETS,
  createTubeDataLoader, tubeDataFilesFor, stockTubeDataFiles,
});

/** @param {Object} hooks  as `createAudio`'s */
export const createLabAudio = (hooks) => createAudio(TONE_STACK_AUDIO, hooks);
