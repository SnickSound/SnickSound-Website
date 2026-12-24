/** A stage's config, solved for the bench, as what the sound engine plays (dsp/power-engine.js). */

import { StageResponse } from "../dsp/stage-response.js";
import { StageSystem } from "../dsp/stage-system.js";
import { stageProgram } from "../dsp/stage-program.js";
import { stageCircuit } from "./stage-circuit.js";

/** Parts whose change jolts the transformer: the sound dips around it. */
const ABRUPT = ["tube", "perSide", "tap", "speaker", "primary"];
export const isAbrupt = (from, to) => ABRUPT.some((k) => from[k] !== to[k]);

/**
 * @param {object} config
 * @param {import("../dsp/static-stage.js").StaticStage} bench  the same config's
 * @param {number} fullV  the speaker's peak volts at full power: digital full scale before `makeupDb`
 * @param {{ speaker: object, fs: number, controls?: object, makeupDb?: number }} o  `fs` the stage's own rate
 */
export function stageSpec(config, bench, fullV, { speaker, fs, controls, makeupDb = 0 }) {
  const system = new StageSystem(stageCircuit(config, bench, speaker, controls), fs), response = new StageResponse(system);
  return {
    stage: {
      program: stageProgram(system),
      lift: 1 / response.reach("ga", 1000),
      level: (Math.sign(response.gain(1000)[0]) * 10 ** (makeupDb / 20)) / fullV,
    },
    response,
  };
}
