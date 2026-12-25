/**
 * The parts the schematic edits (ui/schematic.js): where each sits in a config, and what its editor offers.
 *
 * Part shape: { id, kind, name, path, values, limits }, in SI units, `kind` one of "R", "C", "V" (volts),
 * "mA", or "choice" with `options` [value, label]. A value of 0 is the part left out, where the limits allow it.
 * `values` and `limits` can go by the stock config: read them with `offered` and `limitsOf`.
 */

import { windingFor } from "./circuit.js";
import { TUBES } from "./tubes.js";

const TAPS = [2, 4, 8, 16].map((v) => [v, `${v} Ω`]);
const part = (id, kind, name, path, values, min, max, more) => Object.freeze({ id, kind, name, path: path.split("."), values, limits: { min, max }, ...more });
const choice = (id, name, path, options) => Object.freeze({ id, kind: "choice", name, path: path.split("."), options });

const E6 = [1, 1.5, 2.2, 3.3, 4.7, 6.8];
/** The E6 values from a quarter of `r` to five times it. */
const around = (r) => [1, 2, 3, 4, 5, 6].flatMap((n) => E6.map((e) => Number(`${e}e${n}`))).filter((v) => v >= r / 4 && v <= 5 * r);

export const PARTS = Object.freeze([
  choice("TUBE", "Power tubes", "tube", ["6V6GT", "EL84", "5881", "6L6GC", "EL34"].filter((id) => TUBES[id]).map((id) => [id, id])),
  choice("COUNT", "Tubes per side", "perSide", [[1, "1"], [2, "2"]]),
  part("IDLE", "mA", "Idle current", "bias.idleMa", [20, 25, 30, 35, 40, 45, 50, 60], 2, 150),
  // The reservoir's idle volts with the parts as they are: what is set, and stays, is the winding.
  part("BPLUS", "V", "B+ at idle", "winding", [300, 350, 400, 425, 450, 470, 500, 550], 100, 700, {
    get: (c, { idle }) => idle.supplyV, set: (c, v) => { c.winding = windingFor(c, v); },
  }),
  part("RSG", "R", "Screen resistor", "screen.stopper", [0, 100, 470, 1e3, 1.5e3, 2.2e3, 4.7e3], 0, 10e3),
  part("RAA", "R", "Output transformer primary", "primary", [1.7e3, 1.9e3, 2.2e3, 3.4e3, 4e3, 6.6e3, 8e3], 500, 15e3),
  choice("TAP", "Secondary tap", "tap", TAPS),
  choice("LOAD", "Speaker load", "speaker", TAPS),
  choice("RECT", "Rectifier", "supply.rectifier", [["silicon", "Silicon"], ["gz34", "GZ34"], ["5y3", "5Y3"]]),
  part("CRES", "C", "Reservoir cap", "supply.c1", [16e-6, 22e-6, 32e-6, 50e-6, 100e-6, 220e-6], 4e-6, 500e-6),
  part("LCH", "R", "Choke or resistor", "screen.feed", [80, 100, 250, 470, 1e3, 2.2e3, 4.7e3], 10, 20e3),
  part("CPI", "C", "Coupling caps", "drive.grids.coupling", [2.2e-9, 4.7e-9, 10e-9, 22e-9, 47e-9, 100e-9, 220e-9], 1e-9, 1e-6),
  part("RGL", "R", "Grid leaks", "drive.grids.leak", [68e3, 100e3, 150e3, 220e3, 330e3, 470e3], 47e3, 1e6),
  part("RGS", "R", "Grid stoppers", "drive.grids.stopper", [1e3, 1.5e3, 2.2e3, 5.6e3, 10e3, 22e3, 47e3], 100, 100e3),
  // From 820 Ω on a Twin to 100k on a Marshall: each amp's own range.
  part("RFB", "R", "Feedback resistor", "drive.feedback.series", (stock) => around(stock.drive.feedback.series), 0, 0, {
    limits: ({ drive: { feedback: { series } } }) => ({ min: series / 5, max: 10 * series }),
  }),
]);

const BY_ID = new Map(PARTS.map((p) => [p.id, p]));
export const partOf = (id) => BY_ID.get(id);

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
export const resetPart = (config, stock, id) => { const { path } = partOf(id); put(config, path, at(stock, path)); };
