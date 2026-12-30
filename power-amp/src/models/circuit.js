/** A stage's parts (presets.js's shape, `winding` added) into the circuit `StaticStage` solves. */

import { StaticStage, Unsettled } from "../dsp/static-stage.js";
import { chargeTable, rectifierFor } from "../../../src/lab/dsp/supply.js";
import { solveIncreasing } from "../../../src/lab/dsp/tubes.js";
import { screenOhms } from "./circuit-parts.js";
import { transformerOf } from "./output-transformers.js";
import { drawsOf, driverLoad, inverterIdle } from "./preamp-node.js";
import { PRESETS, RECTIFIERS } from "./presets.js";
import { idlePlateW } from "./readouts.js";
import { TUBES } from "./tubes.js";

/** What the rectifier's table is drawn up to (A), a tube and for the preamp: more than any of them averages at full power. */
const TUBE_DRAW = 0.2, PREAMP_DRAW = 0.02;

const rectifierParts = (s) => ({ ...s, rectifier: RECTIFIERS[s.rectifier] });

const stageOf = (config, supply) => {
  const { tube, sides, perSide, match, bias, screen, primary, tap, speaker } = config;
  const { ra, rb, [`s${tap}`]: rs } = transformerOf(config), draws = drawsOf(config);
  return {
    tube: TUBES[tube].law, sides, perSide, match, supply: { ...supply, draw: draws.supply },
    bias: bias.kind === "cathode" ? { rk: bias.rk } : { idleA: bias.idleMa / 1e3 },
    screen: { r: screenOhms(screen), draw: draws.screen }, stopper: screen.stopper,
    primary: rb === null ? [ra] : [ra, rb],
    load: (primary / tap) * (rs + speaker),
  };
};

/** The high-voltage winding (VAC a side, unloaded) that puts the plates' node at `bPlus` with the stage idling. */
export function windingFor(config, bPlus) {
  const { supply } = config, { loadA } = new StaticStage(stageOf(config, { volts: bPlus })).idle;
  return rectifierFor(rectifierParts(supply), loadA, bPlus + supply.r * loadA).vPk / Math.SQRT2;
}

const tables = new Map();

/** The rectifier's curve (lab/dsp/supply.js), kept by its parts. */
function chargeOf(config) {
  const { supply, winding, sides, perSide } = config, most = sides * perSide * TUBE_DRAW + PREAMP_DRAW;
  const key = JSON.stringify([supply, winding, most]);
  if (!tables.has(key)) {
    if (tables.size > 200) tables.clear();
    tables.set(key, chargeTable(rectifierFor({ ...rectifierParts(supply), hvAc: winding }), most));
  }
  return tables.get(key);
}

export const circuitOf = (config) => stageOf(config, { ich: chargeOf(config), r: config.supply.r });

/** The speaker's share of what the primary's reflected load takes: the rest is lost in the secondary. */
export const delivered = (config) => config.speaker / (config.speaker + transformerOf(config)[`s${config.tap}`]);

const E24 = [1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2, 2.2, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1, 10];
/** The nearest standard resistor (E24). */
function standard(r) {
  const n = Math.floor(Math.log10(r)), off = (v) => Math.abs(Math.log(v / r));
  return E24.map((e) => Number(`${e}e${n}`)).reduce((a, b) => (off(b) < off(a) ? b : a));
}

/**
 * What idles the stage as it does now with the other `kind` of bias: a cathode resistor (Ω, the nearest standard
 * one), or a tube's fixed current (mA, to the nearest whole one).
 */
export function biasLike(config, kind) {
  const { idle: { a, b }, vg } = new StaticStage(circuitOf(config));
  if (kind === "fixed") return Math.round(1e3 * a.plateA);
  // The cathodes' own volts come off the plates' and the screens', so the resistor is under what the bias alone would ask for.
  const most = -vg / (config.perSide * (a.plateA + a.screenA + (b ? b.plateA + b.screenA : 0)));
  return standard(solveIncreasing((rk) => a.plateA - new StaticStage(circuitOf({ ...config, bias: { kind, rk } })).idle.a.plateA, most / 3, most));
}

/** The stage at rest with a fixed bias, each tube at `mA`. */
export const fixedIdle = (config, mA) => new StaticStage(circuitOf({ ...config, bias: { kind: "fixed", idleMa: mA } })).idle;

/**
 * The fixed idle current (mA, to the tenth the page shows) that has a tube's plate dissipate `watts`: null if that is outside `min` to `max`.
 * The plate's volts only fall as the current rises, so each step from `min` lands short of the answer or on it: a point is only
 * unsettled on the way up where there is no answer.
 */
export function idleFor(config, watts, { min, max }) {
  for (let k = 0, mA = min; k < 200; k++) {
    const next = (mA * watts) / idlePlateW(fixedIdle(config, mA));
    if (next < min || next > max) return null;
    if (next - mA < 1e-3) return Math.round(10 * next) / 10;
    mA = next;
  }
  throw new Unsettled("no idle current for that dissipation");
}

/**
 * The rest of a push-pull amp's preamp, which isn't in the circuit, as resistors to ground (S): on the inverter's node (`load`)
 * what its volts leave for it with the stock stage at rest, on the screens' (`beside`) what `shares` that. So it draws less as they sag.
 */
function loadPreamp(config) {
  const { drive, screen } = config, { node } = drive;
  // What it draws goes by the screens' volts, and they by what it draws.
  for (let k = 0; k < 8; k++) {
    const { screenNodeV } = new StaticStage(stageOf(config, { volts: config.bPlus })).idle;
    const volts = node.volts ?? solveIncreasing((v) => v + node.feed * (inverterIdle(drive, v).amps + node.others) - screenNodeV, 0, screenNodeV);
    const through = (screenNodeV - volts) / node.feed;
    node.load = (through - inverterIdle(drive, volts).amps) / volts;
    node.driver = driverLoad(drive, volts);
    node.beside = node.shares ? (screen.draw - through) / screenNodeV : 0;
  }
}

/** The cathode resistor's cap in an amp that had no use for one (F). */
const BYPASS = 100e-6;
const stock = new Map();

/**
 * A preset's parts, to edit. What the stock stage sets stays through an edit, so its volts move as
 * they would in the amp: the power transformer's winding, and what else hangs on the inverter's supply.
 * `bias` has what either kind takes, the one the amp hasn't matched to its own idle current; `ot` what is set by hand of the
 * output transformer (`transformerOf`), the rest its unit's; `load` "speaker", or "resistor" for one that stays the same at every frequency.
 */
export function configFromPreset(id) {
  if (!stock.has(id)) {
    const config = { ...structuredClone(PRESETS[id]), load: "speaker", ot: {} };
    if (config.drive.inverter) loadPreamp(config);
    config.winding ??= windingFor(config, config.bPlus);
    const fixed = config.bias.kind === "fixed";
    config.bias[fixed ? "rk" : "idleMa"] = biasLike(config, fixed ? "cathode" : "fixed");
    config.drive.bypass ??= BYPASS;
    stock.set(id, config);
  }
  return structuredClone(stock.get(id));
}
