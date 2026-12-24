/** A stage's parts (presets.js's shape, `winding` added) into the circuit `StaticStage` solves. */

import { StaticStage } from "../dsp/static-stage.js";
import { chargeTable, rectifierFor } from "../../../src/lab/dsp/supply.js";
import { inverterNodeDraw } from "./stage-circuit.js";
import { OUTPUT_TRANSFORMERS, windingsAt } from "./output-transformers.js";
import { PRESETS, RECTIFIERS } from "./presets.js";
import { TUBES } from "./tubes.js";

/** What the rectifier's table is drawn up to (A a tube): more than any of them averages at full power. */
const TUBE_DRAW = 0.2;

const rectifierParts = (s) => ({ ...s, rectifier: RECTIFIERS[s.rectifier] });

const stageOf = (config, supply) => {
  const { tube, sides, perSide, match, bias, screen, transformer, primary, tap, speaker } = config;
  const rs = OUTPUT_TRANSFORMERS[transformer].secondary[tap];
  return {
    tube: TUBES[tube].law, sides, perSide, match, supply,
    bias: bias.kind === "cathode" ? { rk: bias.rk } : { idleA: bias.idleMa / 1e3 },
    screen: { r: screen.feed, draw: screen.draw }, stopper: screen.stopper,
    primary: windingsAt(transformer, primary),
    load: (primary / tap) * (rs + speaker),
  };
};

/** The high-voltage winding (VAC a side, unloaded) that puts the plates' node at `bPlus` with the stage idling. */
export function windingFor(config, bPlus) {
  const { supply, screen, sides, perSide, match } = config;
  const { a, b } = new StaticStage(stageOf(config, { volts: bPlus })).idle;
  const load = perSide * (a.plateA + a.screenA + (b ? b.plateA + b.screenA : 0)) + supply.draw + screen.draw;
  return rectifierFor(rectifierParts(supply), load, bPlus + supply.r * load).vPk / Math.SQRT2;
}

const tables = new Map();

/** The rectifier's curve (lab/dsp/supply.js), kept by its parts. */
function chargeOf(config) {
  const { supply, winding, screen, sides, perSide } = config, most = sides * perSide * TUBE_DRAW + supply.draw + screen.draw;
  const key = JSON.stringify([supply, winding, most]);
  if (!tables.has(key)) {
    if (tables.size > 200) tables.clear();
    tables.set(key, chargeTable(rectifierFor({ ...rectifierParts(supply), hvAc: winding }), most));
  }
  return tables.get(key);
}

export const circuitOf = (config) => stageOf(config, { ich: chargeOf(config), r: config.supply.r, draw: config.supply.draw });

/** The speaker's share of what the primary's reflected load takes: the rest is lost in the secondary. */
export const delivered = ({ transformer, tap, speaker }) => speaker / (speaker + OUTPUT_TRANSFORMERS[transformer].secondary[tap]);

const stock = new Map();

/**
 * A preset's parts, to edit. What the stock stage sets stays through an edit, so its volts move as
 * they would in the amp: the power transformer's winding, and what else hangs on the inverter's supply.
 */
export function configFromPreset(id) {
  if (!stock.has(id)) {
    const preset = PRESETS[id], config = structuredClone({ ...preset, winding: preset.winding ?? windingFor(preset, preset.bPlus) });
    if (config.drive) config.drive.nodeDraw = inverterNodeDraw(config.drive, new StaticStage(circuitOf(config)).idle.screenNodeV);
    stock.set(id, config);
  }
  return structuredClone(stock.get(id));
}
