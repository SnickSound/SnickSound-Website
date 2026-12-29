/**
 * The parts the schematic edits (ui/schematic.js): where each sits in a config, and what its editor offers.
 *
 * Part shape: { id, kind, name, path, values, limits }, in SI units, `kind` one of "R", "C", "H", "V" (volts),
 * "wire" (a winding's Ω), "mA", or "choice" with `options` [value, label]. A value of 0 is the part left out, where the limits allow it.
 * `values` and `limits` can go by the stock config: read them with `offered` and `limitsOf`. `one`: its name
 * on a single tube (`nameOf`). Limits with `none` take a 0 as well, for a part left out. The feedback's own switch is on the front panel.
 */

import { biasLike, windingFor } from "./circuit.js";
import { transformerOf } from "./output-transformers.js";
import { TUBE_ORDER } from "./tubes.js";

const TAPS = [2, 4, 8, 16].map((v) => [v, `${v} Ω`]);
const part = (id, kind, name, path, values, min, max, more) => Object.freeze({ id, kind, name, path: path.split("."), values, limits: { min, max }, ...more });
const choice = (id, name, path, options, more) => Object.freeze({ id, kind: "choice", name, path: path.split("."), options, ...more });

const E6 = [1, 1.5, 2.2, 3.3, 4.7, 6.8], E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
const RAIL_CAPS = [8e-6, 16e-6, 22e-6, 32e-6, 50e-6, 100e-6, 220e-6];
const single = ({ sides }) => sides === 1;
/** A feedback resistor straight onto a cathode, no shunt with it. */
const onCathode = ({ drive: { feedback } }) => !feedback.shunt;
/** The `series` values from `r` / `under` to `over` times it. */
const around = (r, series, under, over) => [1, 2, 3, 4, 5, 6].flatMap((n) => series.map((e) => Number(`${e}e${n}`))).filter((v) => v >= r / under && v <= over * r);

/**
 * The other kind of bias, at the idle current there is. Straight back from one matched here and left alone, it is what that
 * was matched to: a standard resistor is never quite the same current.
 */
function setBias(config, kind) {
  const { bias } = config, [from, to] = kind === "cathode" ? ["idleMa", "rk"] : ["rk", "idleMa"];
  if (bias.kind === kind) return;
  const back = bias.matched?.[from] === bias[from], value = back ? bias[to] : biasLike(config, kind);
  config.bias = { ...bias, kind, [to]: value, matched: back ? null : { [to]: value } };
}

export const PARTS = Object.freeze([
  choice("TUBE", "Power tubes", "tube", TUBE_ORDER.map((id) => [id, id]), { one: "Power tube" }),
  choice("COUNT", "Tubes per side", "perSide", [[1, "1"], [2, "2"]]),
  choice("BIAS", "Bias", "bias.kind", [["fixed", "Fixed"], ["cathode", "Cathode"]], { set: setBias }),
  // A fixed bias's: what is set and stays. The bias chip's editor picks it by the plate's dissipation (ui/bias-panel.js).
  part("IDLE", "mA", "Idle current", "bias.idleMa", [], 2, 150),
  // 50 Ω under an AC30's four, 250 Ω under a 5E3's two.
  part("RK", "R", "Cathode resistor", "bias.rk", (stock) => around(stock.bias.rk, E12, 2, 2), 0, 0, { limits: ({ bias: { rk } }) => ({ min: rk / 5, max: 10 * rk }) }),
  part("CK", "C", "Cathode bypass cap", "drive.bypass", [10e-6, 25e-6, 50e-6, 100e-6, 250e-6, 470e-6], 1e-6, 1e-3),
  // The reservoir's idle volts with the parts as they are: what is set, and stays, is the winding.
  part("BPLUS", "V", "B+ at idle", "winding", (stock) => (single(stock) ? [200, 250, 300, 325, 350, 375, 400, 425, 450] : [300, 350, 400, 425, 450, 470, 500, 550]), 100, 700, {
    get: (c, { idle }) => idle.supplyV, set: (c, v) => { c.winding = windingFor(c, v); },
  }),
  part("RSG", "R", "Screen resistor", "screen.stopper", [0, 100, 470, 1e3, 1.5e3, 2.2e3, 4.7e3], 0, 10e3),
  part("RAA", "R", "Output transformer", "primary", (stock) => (single(stock) ? [2.5e3, 3.5e3, 5e3, 7e3, 8e3, 10e3] : [1.7e3, 1.9e3, 2.2e3, 3.4e3, 4e3, 6.6e3, 8e3]), 500, 15e3),
  choice("TAP", "Secondary tap", "tap", TAPS),
  choice("LOAD", "Speaker load", "speaker", TAPS),
  choice("LKIND", "Type of load", "load", [["speaker", "Speaker"], ["resistor", "Resistive"]]),
  choice("RECT", "Rectifier", "supply.rectifier", [["silicon", "Silicon"], ["gz34", "GZ34"], ["5y3", "5Y3"]]),
  part("CRES", "C", "Reservoir cap", "supply.c1", [16e-6, 22e-6, 32e-6, 50e-6, 100e-6, 220e-6], 4e-6, 500e-6),
  choice("FEED", "Choke or resistor", "screen.kind", [["choke", "Choke"], ["resistor", "Resistor"]]),
  part("LCH", "H", "Choke", "screen.henries", [1.5, 3, 4, 5, 8, 10, 20, 30], 0.5, 50),
  part("DCR", "R", "Choke's DC resistance", "screen.dcr", [40, 80, 100, 150, 220, 330, 500], 5, 2e3),
  part("RSN", "R", "Screens' dropping resistor", "screen.ohms", (stock) => (single(stock) ? [470, 1e3, 2.2e3, 4.7e3, 10e3, 22e3] : [100, 250, 470, 1e3, 2.2e3, 4.7e3, 10e3]), 10, 0, {
    one: "Screen's dropping resistor", limits: (stock) => ({ min: 10, max: single(stock) ? 47e3 : 20e3 }),
  }),
  part("CSN", "C", "Screens' filter cap", "drive.filter", RAIL_CAPS, 1e-6, 500e-6, { one: "Screen's filter cap" }),
  // From 1k on a Twin to 47k on a 5F1 Heavyweight.
  part("RPI", "R", "Phase inverter's dropping resistor", "drive.node.feed", (stock) => around(stock.drive.node.feed, E6, 5, 5), 100, 220e3, { one: "Preamp's dropping resistor" }),
  part("CPN", "C", "Phase inverter's filter cap", "drive.node.filter", RAIL_CAPS, 1e-6, 500e-6, { one: "Preamp's filter cap" }),
  part("CPI", "C", "Coupling caps", "drive.grids.coupling", [2.2e-9, 4.7e-9, 10e-9, 22e-9, 47e-9, 100e-9, 220e-9], 1e-9, 1e-6, { one: "Coupling cap" }),
  part("RGL", "R", "Grid leaks", "drive.grids.leak", (stock) => (single(stock) ? [100e3, 220e3, 470e3, 1e6, 2.2e6] : [68e3, 100e3, 150e3, 220e3, 330e3, 470e3]), 47e3, 0, {
    one: "Grid leak", limits: (stock) => ({ min: 47e3, max: single(stock) ? 4.7e6 : 1e6 }),
  }),
  part("RGS", "R", "Grid stoppers", "drive.grids.stopper", [1e3, 1.5e3, 2.2e3, 5.6e3, 10e3, 22e3, 47e3], 100, 100e3, { one: "Grid stopper" }),
  // From 820 Ω on a Twin to 100k on a Marshall: each amp's own range.
  part("RFB", "R", "Feedback resistor", "drive.feedback.series", (stock) => (onCathode(stock) ? [10e3, 15e3, 22e3, 33e3, 47e3, 100e3] : around(stock.drive.feedback.series, E6, 4, 5)), 0, 0, {
    limits: (stock) => { const { series } = stock.drive.feedback; return onCathode(stock) ? { min: 4.7e3, max: 470e3 } : { min: series / 5, max: 10 * series }; },
  }),
]);

/** Round, for a limit. */
const about = (v) => Number(v.toPrecision(1));
/** A detail of the output transformer, `key` in `transformerOf`: in the config only once it is set by hand. Up to 20 times over or under the amp's own. */
const detail = (id, kind, name, key, more) => part(id, kind, name, `ot.${key}`, [], 0, 0, {
  get: (c) => transformerOf(c)[key],
  set: (c, v) => { delete c.ot[key]; if (!near(v, transformerOf(c)[key])) c.ot[key] = v; },
  limits: (stock) => { const own = transformerOf(stock)[key]; return { min: about(own / 20), max: about(20 * own) }; },
  ...more,
});
/** The output transformer in full (ui/transformer-panel.js), its primary's impedance first: that one is a chip's too. */
export const TRANSFORMER = Object.freeze([
  PARTS.find((p) => p.id === "RAA"),
  detail("OTLP", "H", "Inductance", "lm"),
  detail("OTLL", "H", "Leakage inductance", "ll"),
  detail("OTCP", "C", "Capacitance", "cp"),
  detail("OTRA", "wire", "DC resistance, side A", "ra", { one: "DC resistance" }),
  detail("OTRB", "wire", "DC resistance, side B", "rb"),
  ...TAPS.map(([tap]) => detail(`OTS${tap}`, "wire", `DC resistance, ${tap} Ω tap`, `s${tap}`)),
  detail("OTDC", "mA", "Recommended DC, each side", "dcMa", { one: "Recommended DC", limits: { min: 1, max: 1000, none: true } }),
]);

const BY_ID = new Map([...PARTS, ...TRANSFORMER].map((p) => [p.id, p]));
export const partOf = (id) => BY_ID.get(id);
const WITH = Object.freeze({ RAA: TRANSFORMER.map((p) => p.id), LOAD: ["LOAD", "LKIND"], BIAS: ["BIAS", "IDLE"] });
/** All that a chip's editor sets, by id: its own part, and what goes with it. The chip is amber with any of them. */
export const setBy = (id) => WITH[id] ?? [id];
export const nameOf = (id, sides) => { const { one, name } = BY_ID.get(id); return sides === 1 ? one ?? name : name; };

const at = (config, path) => path.reduce((o, key) => o[key], config);
const put = (config, path, value) => { at(config, path.slice(0, -1))[path.at(-1)] = value; };
export const near = (a, b) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));

export const offered = (id, stock) => { const { values } = partOf(id); return typeof values === "function" ? values(stock) : values; };
export const limitsOf = (id, stock) => { const { limits } = partOf(id); return typeof limits === "function" ? limits(stock) : limits; };

/** A part's value in a config solved to `read` (readouts.js). */
export const partValue = (config, read, id) => { const p = partOf(id); return p.get ? p.get(config, read) : at(config, p.path); };
export const setPart = (config, id, value) => { const p = partOf(id); if (p.set) p.set(config, value); else put(config, p.path, value); };
/** Against the stock config by what is set: a B+ that only follows another part isn't modified. */
export const isModified = (config, stock, id) => { const { path } = partOf(id); return !near(at(config, path), at(stock, path)); };
/** Whether anything a chip's editor sets isn't stock. The idle current only counts with a fixed bias: a cathode resistor finds its own. */
export const isEdited = (config, stock, id) => setBy(id).some((part) => (part !== "IDLE" || config.bias.kind === "fixed") && isModified(config, stock, part));
export const resetPart = (config, stock, id) => { const { path } = partOf(id); put(config, path, at(stock, path)); };
