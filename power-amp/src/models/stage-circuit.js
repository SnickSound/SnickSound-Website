/**
 * A push-pull stage's parts (presets.js, drives.js) as the circuit `StageSystem` solves, from what
 * feeds the inverter's input cap to the speaker. The transformer and the speaker are referred to the
 * whole primary; two tubes on a side are one with twice the current, exact while they are identical.
 * The bench's idle point (`StaticStage`) sets the bias and where every node rests: both layers stand
 * on one operating point.
 */

import { taper } from "../../../src/lab/models/tapers.js";
import { POWER_GRIDS } from "../dsp/port-laws.js";
import { END_STOP, WIRING, output, pot, screenFeed } from "./circuit-parts.js";
import { TRIODES, TRIODE_C, driverOf, loopOf } from "./drives.js";
import { CROSS_LINE, DUAL_GANG, masterAt, potAhead, wiringOf } from "./masters.js";
import { inverterIdle, nodeLoad, nodeVolts } from "./preamp-node.js";
import { TUBES } from "./tubes.js";

/** Between a driver's plate and a true master: large enough not to be heard (F). */
export const BLOCKING = 1e-6;

/**
 * @param {object} config  a preset's shape, as `configFromPreset` completes it (circuit.js)
 * @param {import("../dsp/static-stage.js").StaticStage} bench  the same config's
 * @param {object} speaker  a cab's `speaker`, or { ohms }
 * @param {{ presence?: number, depth?: number, cut?: number, master?: number, wiring?: string }} [at]  controls, 0 to 10, and
 *        the Master's wiring (masters.js); stock where left out
 */
export function stageCircuit(config, bench, speaker, at = {}) {
  const { drive, perSide: n, match, primary, supply, screen, bias } = config, { inverter: p, node, grids, cut } = drive, feedback = loopOf(drive), driver = driverOf(drive);
  const { idle } = bench, tube = TUBES[config.tube], c = { r: [], c: [], l: [], w: [], v: [["in", "in"]], tubes: [] };
  const knob = (control, id) => at[id] ?? control.at;

  // Into the inverter.
  const f = feedback ? "f" : "0", cathode = bias.kind === "cathode" ? "vk" : "0", rest = bias.kind === "cathode" ? "0" : "bias";
  const ahead = potAhead(drive, at), wiring = wiringOf(drive, at), turned = masterAt(drive, at) / 10;
  if (driver) {
    // From its grid, the feedback under its cathode's resistor and cap. The network ahead of it has its Miller capacitance.
    c.r.push(["in", "gd", driver.source], ["bp", ahead ? "pd" : "i1", driver.plate], ["kd", f, driver.rk]);
    c.c.push(["kd", f, driver.ck]);
    if (ahead) c.c.push(["pd", "mt", BLOCKING]);
  } else c.r.push(["in", ahead ? "mt" : "i1", drive.source]);
  if (ahead) {
    // Its top lug on "mt", its wiper on the input cap.
    c.r.push(...pot("mt", "i1", "0", ahead, turned));
    if (ahead.bright) c.c.push(["mt", "i1", ahead.bright]);
  }
  c.c.push(["i1", "ga", p.into]);
  const outs = p.kind === "ltp" ? ["pa", "pb"] : ["pa", "k"], { cgk, cgp } = TRIODE_C[p.tube];
  c.c.push(["ga", "k", cgk], ["ga", "pa", cgp]);
  if (p.kind === "ltp") {
    c.r.push(["ga", "t", p.leak], ["gb", "t", p.leakB ?? p.leak], ["k", "t", p.rk], ["t", feedback?.more ? "ft" : f, p.tail], ["bp", "pa", p.plates[0]], ["bp", "pb", p.plates[1]]);
    c.c.push(["gb", f, p.second], ["gb", "k", cgk], ["gb", "pb", cgp]);
    if (p.across) c.c.push(["pa", "pb", p.across]);
    if (p.plateCap) c.c.push(["bp", "pb", p.plateCap]);
  } else {
    c.r.push(["ga", "j", p.leak], ["k", "j", p.bias], ["j", "0", p.tail], ["bp", "pa", p.plate]);
  }

  // Into the power grids.
  if (rest === "bias") c.v.push(["bias", bench.vg]);
  ["a", "b"].forEach((s, k) => {
    c.c.push([outs[k], `x${s}`, grids.coupling]);
    if (wiring === "dual") c.r.push(...pot(`x${s}`, `w${s}`, rest, DUAL_GANG, turned), [`w${s}`, rest, DUAL_GANG.safety]);
    else c.r.push([`x${s}`, rest, grids.leak]);
    c.r.push([wiring === "dual" ? `w${s}` : `x${s}`, `g${s}p`, grids.stopper / n]);
    c.c.push([`g${s}p`, cathode, n * tube.cin + WIRING], [`g${s}p`, `q${s}`, n * tube.cga]);
  });
  if (wiring === "cross") c.r.push(["xa", "xb", Math.max(END_STOP, taper(CROSS_LINE.taper, turned) * CROSS_LINE.pot)]);
  if (cut) {
    c.c.push(["xa", "cc", cut.cap]);
    c.r.push(["cc", "xb", Math.max(END_STOP, (taper(cut.taper, 1 - knob(cut, "cut") / 10)) * cut.pot)]);
  }

  // Tubes, transformer, speaker.
  output(c, config, ["qa", "qb"], speaker);
  if (bias.kind === "cathode") { c.r.push(["vk", "0", bias.rk]); c.c.push(["vk", "0", drive.bypass]); }

  // Feedback from its tap: as many volts as the turns give it of the speaker's. A driver turns the signal over once more, so the winding is too.
  if (feedback) {
    if (feedback.on) c.w.push(["fb", "0", "m", (driver ? 1 : -1) * Math.sqrt(feedback.tap / primary)]);
    const { presence, more } = feedback, turn = presence && taper(presence.taper, knob(presence, "presence") / 10);
    if (presence?.wiring === "series") {
      // The rheostat with the first of the ends.
      c.r.push(["fb", "d", Math.max(END_STOP, turn * presence.pot) + more.ends], ["d", "ft", feedback.series], ["ft", f, more.ends]);
      c.c.push(["d", "ft", more.seriesCap], [f, "0", more.shuntCap]);
    } else if (feedback.depth) {
      // In the circuit at 0 too, on its end stop: turned up, it finds its cap in place.
      const { taper: law, pot, cap } = feedback.depth;
      c.r.push(["fb", "d", Math.max(END_STOP, taper(law, knob(feedback.depth, "depth") / 10) * pot)], ["d", f, feedback.series]);
      c.c.push(["fb", "d", cap]);
    } else c.r.push(["fb", f, feedback.series]);
    if (presence?.wiring === "wiper") {
      const lower = Math.min(feedback.shunt - END_STOP, Math.max(END_STOP, turn * feedback.shunt));
      c.r.push([f, "pr", feedback.shunt - lower], ["pr", "0", lower]);
      c.c.push(["pr", "0", presence.cap]);
    } else {
      c.r.push([f, "0", feedback.shunt]);
      if (presence?.wiring === "rheostat") { c.c.push([f, "pr", presence.cap]); c.r.push(["pr", "0", Math.max(END_STOP, (1 - turn) * presence.pot)]); }
    }
  }

  // Supply: the reservoir, the screens' node, the inverter's, and the rest of the preamp as a resistor on either.
  const quiet = inverterIdle(drive, nodeVolts(drive, idle)), others = nodeLoad(drive);
  screenFeed(c, screen);
  c.r.push(["v2", "bp", node.feed]);
  if (others) c.r.push(["bp", "0", 1 / others]);
  if (node.beside) c.r.push(["v2", "0", 1 / node.beside]);
  c.c.push(["v1", "0", supply.c1], ["v2", "0", drive.filter], ["bp", "0", node.filter]);
  c.rectifier = { node: "v1", ...bench.circuit.supply.ich, rest: idle.supplyV };

  const triode = TRIODES[p.tube];
  if (driver) c.tubes.push({ kind: "triode", law: triode, grid: triode.grid, count: 1, scale: 1, g: "gd", k: "kd", p: ahead ? "pd" : "i1", rest: [-quiet.driver.cathodeV, quiet.driver.plateV - quiet.driver.cathodeV] });
  quiet.triodes.forEach((v, k) => c.tubes.push({ kind: "triode", law: triode, grid: triode.grid, count: 1, scale: 1, g: k ? "gb" : "ga", k: "k", p: k ? "pb" : "pa", rest: v }));
  [["a", 1, idle.a], ["b", match, idle.b]].forEach(([s, scale, i]) => {
    if (screen.stopper) c.r.push(["v2", `s${s}`, screen.stopper / n]);
    c.tubes.push({
      kind: "pentode", law: tube.law, grid: POWER_GRIDS[config.tube], count: n, scale, g: `g${s}p`, k: cathode, p: `q${s}`, s: screen.stopper ? `s${s}` : "v2",
      rest: [idle.gridV, i.screenV, i.plateV],
    });
  });
  c.probes = ["m", "v1", "v2", "bp", cathode];
  return c;
}
