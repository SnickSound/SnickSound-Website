/**
 * Gain Control Lab's sound outside its page: a lab link's query in, the audio the lab plays for it
 * out. The lab's own graph, worklet, clip, pickup level and amps; only the clips' addresses change,
 * as the lab's depend on the page.
 */

import { createAudio } from '../lab/audio/lab-audio.js';
import { CLIPS } from '../lab/audio/assets.js';
import { clipPickup, pickupGain } from '../lab/models/pickups.js';
import { DEFAULT_CLIP, GAIN_CONTROL_AUDIO } from '../../gain-control/src/audio/lab-audio.js';
import { sideSpec } from '../../gain-control/src/models/sides.js';
import { decodeLab } from '../../gain-control/src/ui/url-state.js';
import { labPlayer } from './lab-player.js';

const LAB = new URL('../../gain-control/', import.meta.url);

const AUDIO = Object.freeze({
  ...GAIN_CONTROL_AUDIO,
  clips: CLIPS.map((c) => ({ ...c, url: new URL(c.url, LAB).href })), testSignals: [],
});

/**
 * What a query plays: its active side, as the lab hands it to its audio.
 * @param {string} query
 * @returns {{ spec: Object, cab: string, preset: string }}
 */
export function setupOf(query) {
  const lab = decodeLab(query), side = lab.sides[lab.active];
  return { cab: side.cab, spec: sideSpec(side, clipPickup(DEFAULT_CLIP)), preset: side.config.preset };
}

function create(hooks) {
  const audio = createAudio(AUDIO, hooks);
  for (const { id } of CLIPS) audio.setClipLevel(id, pickupGain(clipPickup(id)));
  return audio;
}

/** @param {Object} hooks  as `createAudio`'s */
export const createLabPlayer = (hooks) => labPlayer({ create, setupOf, circuitOf: ({ preset }) => preset, ampOut: ', gain control only' }, hooks);
