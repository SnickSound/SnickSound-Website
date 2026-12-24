/**
 * The lab's worklet module: "power-amp", the engine of power-engine.js, and "output-stage"
 * (lab/dsp/lab-worklet.js). Params: the front ends' knobs, specVersion. Messages in: { type: "spec" }
 * the front end, { type: "stage" } the power stage, { type: "master" }, { type: "tubeData" }. Out: { type: "meter" } and
 * { type: "trace" }, the power tube's plate volts and amps, about 30 times a second.
 */

import "../../../src/lab/dsp/lab-worklet.js";
import { installTubeTables } from "../../../src/lab/dsp/snapshot-chain.js";
import { decodeTubeData } from "../../../src/lab/dsp/tube-data.js";
import { TONE_STACK } from "../../../tone-stack/src/dsp/stack-engine.js";
import { PowerEngine } from "./power-engine.js";

const METER_HZ = 30;
const HOLD = Object.freeze({});
/** Points a trace message holds at most. */
const TRACE = 2048;

class PowerProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      ...TONE_STACK.knobs.map((name) => ({ name, defaultValue: 5, minValue: 0, maxValue: 10, automationRate: "a-rate" })),
      { name: "specVersion", defaultValue: 0, minValue: 0, maxValue: 16777216, automationRate: "k-rate" },
    ];
  }

  constructor({ processorOptions: o = {} }) {
    super();
    for (const data of o.tubeData ?? []) installTubeTables(decodeTubeData(data));
    this.engine = new PowerEngine(sampleRate);
    if (o.prepare) this.engine.front.prepare(o.prepare);
    this.specVersion = o.specVersion ?? 0;
    if (o.spec) this.engine.setFront(o.spec);
    if (o.stage) this.engine.setStage(o.stage);
    if (o.master !== undefined) this.engine.setMaster(o.master);
    this.every = Math.round(sampleRate / METER_HZ);
    this.count = 0;
    this.trace = new Float32Array(2 * TRACE);
    this.held = 0;
    this.port.onmessage = ({ data }) => {
      if (data?.type === "spec") {
        if (data.version !== undefined) this.specVersion = data.version;
        this.engine.setFront(data.spec);
      } else if (data?.type === "stage") this.engine.setStage(data.stage);
      else if (data?.type === "master") this.engine.setMaster(data.gain);
      else if (data?.type === "tubeData") installTubeTables(decodeTubeData(data.data));
    };
  }

  process([input], outputs, parameters) {
    const out = outputs[0]?.[0];
    if (!out) return true;
    const n = out.length, { engine } = this;
    engine.process(input?.[0] ?? null, out, n, parameters.specVersion[0] === this.specVersion ? parameters : HOLD);
    for (const o of outputs) for (let c = o === outputs[0] ? 1 : 0; c < o.length; c++) o[c].set(out);
    const room = Math.min(engine.points, TRACE - this.held);
    this.trace.set(engine.traced.subarray(0, 2 * room), 2 * this.held);
    this.held += room;
    this.count += n;
    if (this.count >= this.every) {
      this.count = 0;
      this.port.postMessage({ type: "meter", inputPeak: engine.front.takeInputPeak(), drive: engine.front.takeDrive(), stage: engine.takeMeters() });
      if (this.held) this.port.postMessage({ type: "trace", points: this.trace.slice(0, 2 * this.held) });
      this.held = 0;
    }
    return true;
  }
}

registerProcessor("power-amp", PowerProcessor);
