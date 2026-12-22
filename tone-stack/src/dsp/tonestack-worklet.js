/**
 * AudioWorklet adapters for the DSP classes (`LabAmpEngine` and `OutputStage`):
 *   "tonestack"     `LabProcessor` on Tone Stack Lab's network. Params: one per knob (0..10), specVersion; messages:
 *                   { type: "spec" | "tubeData" | "stats" }. Out 0: amp, Out 1: stack tap.
 *   "output-stage"  Output Level + safety limiter; message { type: "level", gain }.
 * Both post { type: "meter", ... } at ~30 Hz.
 */

import { TONE_STACK } from "./stack-engine.js";
import { LabAmpEngine } from "./amp-engine.js";
import { OutputStage } from "../../../src/lab/dsp/output-stage.js";
import { installTubeTables } from "../../../src/lab/dsp/snapshot-chain.js";
import { decodeTubeData } from "../../../src/lab/dsp/tube-data.js";
import { tubeCurveSolves } from "../../../src/lab/dsp/tubes.js";

/* Pre-solved tube tables sent via message so building snapshots doesn't solve on the audio thread. */
const installTubeData = (data) => installTubeTables(decodeTubeData(data));

const METER_HZ = 30;
const HOLD = Object.freeze({});

/** The amp engine on a lab's network: each lab registers a subclass with its own `network`. */
class LabProcessor extends AudioWorkletProcessor {
  /** @type {import('./stack-engine.js').Network} */
  static network;

  static get parameterDescriptors() {
    return [
      ...this.network.knobs.map((name) => ({
        name, defaultValue: 5, minValue: 0, maxValue: 10, automationRate: "a-rate",
      })),
      { name: "specVersion", defaultValue: 0, minValue: 0, maxValue: 16777216, automationRate: "k-rate" },
    ];
  }

  /**
   * processorOptions: { amp?, spec?, specVersion?, tubeData?, prepare? }.
   * Pass initial `spec` and `parameterData` here so block 0 is already configured.
   */
  constructor(options) {
    super();
    for (const data of options?.processorOptions?.tubeData ?? []) installTubeData(data);
    this.engine = new LabAmpEngine(sampleRate, new.target.network, options?.processorOptions?.amp);
    // Build and run every snapshot and circuit once now, while nothing plays
    // yet, so a first switch never pays for it inside an audio block.
    const prepare = options?.processorOptions?.prepare;
    if (prepare) this.engine.prepare(prepare);
    this.specVersion = options?.processorOptions?.specVersion ?? 0;
    if (options?.processorOptions?.spec) this.engine.setSpec(options.processorOptions.spec);
    this.meterEvery = Math.round(sampleRate / METER_HZ);
    this.meterCount = 0;
    this.port.onmessage = (e) => {
      if (e.data?.type === "spec") {
        if (e.data.version !== undefined) this.specVersion = e.data.version;
        this.engine.setSpec(e.data.spec);
      } else if (e.data?.type === "tubeData") {
        installTubeData(e.data.data);
      } else if (e.data?.type === "stats") {
        this.port.postMessage({ type: "stats", solves: tubeCurveSolves() });
      }
    };
  }

  process(inputs, outputs, parameters) {
    const out = outputs[0]?.[0];
    if (!out) return true;
    const tap = outputs[1]?.[0] ?? null;
    const input = inputs[0]?.[0] ?? null;
    const synced = parameters.specVersion[0] === this.specVersion;
    this.engine.process(input, out, tap, out.length, synced ? parameters : HOLD);
    for (const o of outputs) for (let c = 1; c < o.length; c++) o[c].set(o[0]);
    this.meterCount += out.length;
    if (this.meterCount >= this.meterEvery) {
      this.meterCount = 0;
      this.port.postMessage({ type: "meter", inputPeak: this.engine.takeInputPeak(), drive: this.engine.takeDrive() });
    }
    return true;
  }
}

class ToneStackProcessor extends LabProcessor {
  static network = TONE_STACK;
}

class OutputStageProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.stage = new OutputStage(sampleRate, options?.processorOptions?.output);
    this.meterEvery = Math.round(sampleRate / METER_HZ);
    this.meterCount = 0;
    this.port.onmessage = (e) => {
      if (e.data?.type === "level") this.stage.setLevel(e.data.gain);
    };
    this.port.postMessage({ type: "latency", samples: this.stage.latency });
  }

  process(inputs, outputs) {
    const out = outputs[0]?.[0];
    if (!out) return true;
    const input = inputs[0]?.[0] ?? null;
    this.stage.process(input, out, out.length);
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    this.meterCount += out.length;
    if (this.meterCount >= this.meterEvery) {
      this.meterCount = 0;
      const m = this.stage.takeMeters();
      this.port.postMessage({ type: "meter", peak: m.peak, gain: m.gain, level: m.level, autoReduced: m.autoReduced });
    }
    return true;
  }
}

registerProcessor("tonestack", ToneStackProcessor);
registerProcessor("output-stage", OutputStageProcessor);
