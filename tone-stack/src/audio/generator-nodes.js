/** Web Audio sources for test signals (`audio/generators.js` holds the math), using native
 * nodes only (BufferSource for noise/sweep, Oscillators for tone/twoTone) for AudioContext
 * and OfflineAudioContext. */

import {
  noiseSamples, sweepSamples, harmonicPartials, toneGain, twoToneAmplitude, twoToneHz, clampToneHz,
} from "./generators.js";

/** Time constant of a retune glide: ≈ 30 ms to settle within 5 %. */
export const GLIDE_TAU_S = 0.01;

export function signalBuffer(ctx, gen) {
  let x = null;
  if (gen.kind === "noise") x = noiseSamples(gen.color, ctx.sampleRate, { levelDb: gen.levelDb });
  else if (gen.kind === "sweep") x = sweepSamples(ctx.sampleRate, { levelDb: gen.levelDb });
  if (!x) return null;
  const buffer = new AudioBuffer({ length: x.length, numberOfChannels: 1, sampleRate: ctx.sampleRate });
  buffer.copyToChannel(x, 0);
  return buffer;
}

/**
 * A playing source for a test signal. Connect `output`, then `start(t)`;
 * `stop(t)` ends it and `onended` fires once it has.
 * @param {BaseAudioContext} ctx
 * @param {{kind: string, color?: string, wave?: string, levelDb?: number}} gen
 * @param {{buffer?: AudioBuffer, hz?: number}} [opts]  buffer: from
 *        `signalBuffer` (built here if left out); hz: a tone's frequency, or
 *        the two-tone's lower note
 * @returns {{output: AudioNode, start(t: number): void, stop(t: number): void,
 *   setFrequency?(hz: number, t: number): void, onended: (() => void) | null}}
 */
export function createSignalSource(ctx, gen, { buffer, hz } = {}) {
  const fs = ctx.sampleRate;
  let sources, output, setFrequency;
  if (gen.kind === "noise" || gen.kind === "sweep") {
    const src = new AudioBufferSourceNode(ctx, { buffer: buffer ?? signalBuffer(ctx, gen), loop: true });
    sources = [src];
    output = src;
  } else if (gen.kind === "tone") {
    const f = clampToneHz(gen.wave, hz);
    const osc = gen.wave === "sine"
      ? new OscillatorNode(ctx, { type: "sine", frequency: f })
      : new OscillatorNode(ctx, {
        frequency: f,
        periodicWave: new PeriodicWave(ctx, {
          real: new Float32Array(harmonicPartials().length), imag: harmonicPartials(), disableNormalization: true,
        }),
      });
    output = new GainNode(ctx, { gain: toneGain(gen.wave, f, fs, gen.levelDb) });
    osc.connect(output);
    sources = [osc];
    setFrequency = (next, t) => {
      const g = clampToneHz(gen.wave, next);
      osc.frequency.setTargetAtTime(g, t, GLIDE_TAU_S);
      output.gain.setTargetAtTime(toneGain(gen.wave, g, fs, gen.levelDb), t, GLIDE_TAU_S);
    };
  } else if (gen.kind === "twoTone") {
    output = new GainNode(ctx, { gain: twoToneAmplitude() });
    sources = twoToneHz(clampToneHz("twoTone", hz)).map((f) => {
      const osc = new OscillatorNode(ctx, { type: "sine", frequency: f });
      osc.connect(output);
      return osc;
    });
    setFrequency = (next, t) => {
      twoToneHz(clampToneHz("twoTone", next)).forEach((f, i) => sources[i].frequency.setTargetAtTime(f, t, GLIDE_TAU_S));
    };
  } else {
    throw new Error(`Unknown test signal "${gen.kind}"`);
  }
  const handle = {
    output,
    start: (t) => { for (const s of sources) s.start(t); },
    stop: (t) => { for (const s of sources) s.stop(t); },
    setFrequency,
    onended: null,
  };
  sources[0].onended = () => handle.onended?.();
  return handle;
}
