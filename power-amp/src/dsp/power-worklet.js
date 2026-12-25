/**
 * The lab's worklet module: "power-amp", the engine of power-engine.js, and "output-stage"
 * (lab/dsp/lab-worklet.js). Params: the front ends' knobs, specVersion. Messages in: { type: "spec", spec }
 * the front end, { type: "extra" }, { type: "tubeData" }. The first two carry `extra`, { stage, master }: the power
 * stage and the drive's gain, for a new front end with it. A program lists only the tube tables not sent before. Out, about 30 times a second: { type: "meter" } and
 * { type: "trace", rate, points, speaker, fed, changes }, all since the last one at the stage's own rate: one power tube's plate volts and amps in turn, the volts on the speaker, and the front end's that made them; `changes`, the engine's.
 */

import "../../../src/lab/dsp/lab-worklet.js";
import { installTubeTables } from "../../../src/lab/dsp/snapshot-chain.js";
import { decodeTubeData } from "../../../src/lab/dsp/tube-data.js";
import { TONE_STACK } from "../../../tone-stack/src/dsp/stack-engine.js";
import { PowerEngine } from "./power-engine.js";

const METER_HZ = 30;
const HOLD = Object.freeze({});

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
    this.take(o.extra);
    this.every = Math.round(sampleRate / METER_HZ);
    this.count = 0;
    this.rate = this.engine.factor * sampleRate;
    /** Room for a message's points: up to a block over. */
    this.room = this.engine.factor * (this.every + 1024);
    this.trace = new Float32Array(2 * this.room);
    this.speaker = new Float32Array(this.room);
    this.fed = new Float32Array(this.room);
    this.held = 0;
    this.port.onmessage = ({ data }) => {
      if (data?.type === "spec") {
        if (data.version !== undefined) this.specVersion = data.version;
        this.engine.setFront(data.spec);
        this.take(data.extra);
      } else if (data?.type === "extra") this.take(data.extra);
      else if (data?.type === "tubeData") installTubeTables(decodeTubeData(data.data));
    };
  }

  take({ stage, master } = {}) {
    if (stage) this.engine.setStage({ ...stage, master });
    else if (master !== undefined) this.engine.setMaster(master);
  }

  process([input], outputs, parameters) {
    const out = outputs[0]?.[0];
    if (!out) return true;
    const n = out.length, { engine } = this;
    engine.process(input?.[0] ?? null, out, n, parameters.specVersion[0] === this.specVersion ? parameters : HOLD);
    for (const o of outputs) for (let c = o === outputs[0] ? 1 : 0; c < o.length; c++) o[c].set(out);
    const more = Math.min(engine.points, this.room - this.held);
    this.trace.set(engine.traced.subarray(0, 2 * more), 2 * this.held);
    this.speaker.set(engine.speaker.subarray(0, more), this.held);
    this.fed.set(engine.fed.subarray(0, more), this.held);
    this.held += more;
    this.count += n;
    if (this.count >= this.every) {
      this.count = 0;
      this.port.postMessage({ type: "meter", inputPeak: engine.front.takeInputPeak(), drive: engine.front.takeDrive(), stage: engine.takeMeters() });
      if (this.held) {
        const points = this.trace.slice(0, 2 * this.held), speaker = this.speaker.slice(0, this.held), fed = this.fed.slice(0, this.held);
        this.port.postMessage({ type: "trace", rate: this.rate, points, speaker, fed, changes: engine.changes }, [points.buffer, speaker.buffer, fed.buffer]);
      }
      this.held = 0;
    }
    return true;
  }
}

registerProcessor("power-amp", PowerProcessor);
