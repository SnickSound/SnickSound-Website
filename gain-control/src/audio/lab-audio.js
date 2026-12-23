/** Gain Control Lab's audio: the shared graph and transport (src/lab/audio/lab-audio.js) with its worklet, clips, cabs and amps. */

import { createAudio } from "../../../src/lab/audio/lab-audio.js";
import { CLIPS, TEST_SIGNALS, CABS } from "../../../src/lab/audio/assets.js";
import { GAIN_CONTROL } from "../dsp/gain-engine.js";
import { ampCab } from "../models/amps.js";
import { neighbourSpec } from "../models/audio-spec.js";
import { createTubeDataLoader, tubeDataFilesFor } from "./tube-data.js";

/** Humbuckers into high gain, rather than the shared default's neck single coil. */
export const DEFAULT_CLIP = "lp-bridge-rhythm";

/** Specs by snapshot, as audio starts: what plays first is built ahead of the first block. */
const opening = new Map();

/** @type {import('../../../src/lab/audio/lab-audio.js').AudioLab} */
export const GAIN_CONTROL_AUDIO = Object.freeze({
  workletUrl: new URL("../dsp/gain-worklet.js", import.meta.url), processor: "gaincontrol", knobs: GAIN_CONTROL.knobs,
  clips: CLIPS, testSignals: TEST_SIGNALS, defaultClip: DEFAULT_CLIP, cabs: CABS, defaultCab: ampCab("jcm800"),
  ampOf: (spec) => { opening.set(spec.snapshot.id, spec); return spec.snapshot.id; },
  prepareSpecsOf: (id) => [opening.get(id)],
  // Switching parts is what this lab is for: the first one should be as light as the rest.
  rehearse: (spec) => [spec, neighbourSpec(spec)],
  warmupAmps: [], stockTubeDataFiles: () => [],
  createTubeDataLoader, tubeDataFilesFor,
});

/** @param {Object} hooks  as `createAudio`'s */
export const createLabAudio = (hooks) => createAudio(GAIN_CONTROL_AUDIO, hooks);
