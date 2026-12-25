/**
 * A push-pull stage's parts (presets.js, drives.js) as the circuit `StageSystem` solves, from what
 * feeds the inverter's input cap to the speaker. The transformer and the speaker are referred to the
 * whole primary; two tubes on a side are one with twice the current, exact while they are identical.
 * The bench's idle point (`StaticStage`) sets the bias and where every node rests: both layers stand
 * on one operating point.
 */

import { cathodyneBias, ltpBias, solveIncreasing } from "../../../src/lab/dsp/tubes.js";
import { taper } from "../../../src/lab/models/tapers.js";
import { POWER_GRIDS } from "../dsp/port-laws.js";
import { TRIODES, TRIODE_C } from "./drives.js";
import { CROSS_LINE, DUAL_GANG, masterAt, potAhead, wiringOf } from "./masters.js";
import { OUTPUT_TRANSFORMERS, windingsAt } from "./output-transformers.js";
import { TUBES } from "./tubes.js";

/** Wiring at each side's grids (F, an estimate: the snapshots'). */
const WIRING = 10e-12;
/** A rheostat's or a wiper's end stop (Ω). */
const END_STOP = 1;

const par = (a, b) => (a * b) / (a + b);

/** A pot as its two resistors, top lug to wiper and wiper to bottom, each an end stop at least. */
const pot = (top, wiper, bottom, { pot: track, taper: law }, turned) => {
  const lower = Math.min(track - END_STOP, Math.max(END_STOP, taper(law, turned) * track));
  return [[top, wiper, track - lower], [wiper, bottom, lower]];
};

/** The inverter's DC point on `volts`: its current, its triodes' grid and plate volts to the cathode, and its plates' to ground. */
export function inverterIdle(drive, volts) {
  const { inverter: p, feedback } = drive, tube = TRIODES[p.tube];
  if (p.kind === "cathodyne") {
    const b = cathodyneBias({ tube, bPlus: volts, rPlate: p.plate, rBias: p.bias, rTail: p.tail });
    return { amps: b.i0, triodes: [[b.vgk0, b.vp0 - b.vk0]], plates: [b.vp0] };
  }
  const tail = p.tail + (feedback ? par(feedback.shunt, feedback.series) : 0);
  const b = ltpBias({ tube, bPlus: volts, rl1: p.plates[0], rl2: p.plates[1], rk: p.rk, rTail: tail }), vgk = b.vt0 - b.vk0;
  return { amps: b.ia0 + b.ib0, triodes: [[vgk, b.vpa0 - b.vk0], [vgk, b.vpb0 - b.vk0]], plates: [b.vpa0, b.vpb0] };
}

/** The inverter's node, behind its feed from the screens' at `screenNodeV`. */
export const inverterVolts = (drive, screenNodeV) => solveIncreasing((v) => v + drive.inverter.feed * (inverterIdle(drive, v).amps + drive.nodeDraw) - screenNodeV, 1, screenNodeV);

/** What else the inverter's node feeds (A), with the stock stage at rest on the inverter's approved volts. */
export function inverterNodeDraw(drive, screenNodeV) {
  const { volts, feed } = drive.inverter;
  return (screenNodeV - volts) / feed - inverterIdle(drive, volts).amps;
}

/** The speaker's impedance (lab/models/cabs.js) from `m` to ground, `q` times: coil, then the cone's resonance. A plain `ohms` for a resistor. */
function load(c, speaker, q) {
  if (speaker.ohms) { c.r.push(["m", "0", speaker.ohms * q]); return; }
  const { reOhm, leH, rlOhm, fHz, qms, qes } = speaker, w = 2 * Math.PI * fHz, rm = (reOhm * qms) / qes;
  c.r.push(["m", "coil", reOhm * q], ["coil", "cone", rlOhm * q], ["cone", "0", rm * q]);
  c.l.push(["coil", "cone", leH * q], ["cone", "0", (rm / (w * qms)) * q]);
  c.c.push(["cone", "0", qms / (w * rm) / q]);
}

/**
 * @param {object} config  a preset's shape, `winding` and `drive.nodeDraw` added (circuit.js)
 * @param {import("../dsp/static-stage.js").StaticStage} bench  the same config's
 * @param {object} speaker  a cab's `speaker`, or { ohms }
 * @param {{ presence?: number, depth?: number, cut?: number, master?: number, wiring?: string }} [at]  controls, 0 to 10, and
 *        the Master's wiring (masters.js); stock where left out
 */
export function stageCircuit(config, bench, speaker, at = {}) {
  const { drive, perSide: n, match, transformer, primary, tap, supply, screen, bias } = config, { inverter: p, grids, feedback, cut } = drive;
  const { idle } = bench, tube = TUBES[config.tube], unit = OUTPUT_TRANSFORMERS[transformer], c = { r: [], c: [], l: [], w: [], v: [["in", "in"]], draw: [], tubes: [] };
  const knob = (control, id) => at[id] ?? control.at;

  // Into the inverter.
  const f = feedback ? "f" : "0", cathode = bias.kind === "cathode" ? "vk" : "0", rest = bias.kind === "cathode" ? "0" : "bias";
  const ahead = potAhead(drive, at), wiring = wiringOf(drive, at), turned = masterAt(drive, at) / 10;
  if (ahead) {
    // Its top lug on "mt", its wiper on the input cap.
    c.r.push(["in", "mt", drive.source], ...pot("mt", "i1", "0", ahead, turned));
    if (ahead.bright) c.c.push(["mt", "i1", ahead.bright]);
  } else c.r.push(["in", "i1", drive.source]);
  c.c.push(["i1", "ga", p.into]);
  const outs = p.kind === "ltp" ? ["pa", "pb"] : ["pa", "k"], { cgk, cgp } = TRIODE_C[p.tube];
  c.c.push(["ga", "k", cgk], ["ga", "pa", cgp]);
  if (p.kind === "ltp") {
    c.r.push(["ga", "t", p.leak], ["gb", "t", p.leak], ["k", "t", p.rk], ["t", f, p.tail], ["bp", "pa", p.plates[0]], ["bp", "pb", p.plates[1]]);
    c.c.push(["gb", f, p.second], ["gb", "k", cgk], ["gb", "pb", cgp]);
    if (p.across) c.c.push(["pa", "pb", p.across]);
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
  const [ra, rb] = windingsAt(transformer, primary), z = Object.values(unit.primaries)[0], q = primary / tap;
  const near = unit.primaries[primary] ?? z;
  c.w.push(["v1", "ha", "e", 0.5], ["v1", "hb", "e", -0.5]);
  c.r.push(["ha", "qa", ra], ["hb", "qb", rb], ["l", "m", unit.secondary[tap] * q]);
  c.l.push(["e", "0", near.lm], ["e", "l", near.ll]);
  c.c.push(["e", "0", near.cp]);
  load(c, speaker, q);
  if (bias.kind === "cathode") { c.r.push(["vk", "0", bias.rk]); c.c.push(["vk", "0", drive.bypass]); }

  // Feedback from its tap: as many volts as the turns give it of the speaker's.
  if (feedback) {
    c.w.push(["fb", "0", "m", -Math.sqrt(feedback.tap / primary)]);
    if (feedback.depth) {
      // In the circuit at 0 too, on its end stop: turned up, it finds its cap in place.
      const { taper: law, pot, cap } = feedback.depth;
      c.r.push(["fb", "d", Math.max(END_STOP, taper(law, knob(feedback.depth, "depth") / 10) * pot)], ["d", f, feedback.series]);
      c.c.push(["fb", "d", cap]);
    } else c.r.push(["fb", f, feedback.series]);
    const { presence } = feedback, turn = presence && taper(presence.taper, knob(presence, "presence") / 10);
    if (presence?.wiring === "wiper") {
      const lower = Math.min(feedback.shunt - END_STOP, Math.max(END_STOP, turn * feedback.shunt));
      c.r.push([f, "pr", feedback.shunt - lower], ["pr", "0", lower]);
      c.c.push(["pr", "0", presence.cap]);
    } else {
      c.r.push([f, "0", feedback.shunt]);
      if (presence) { c.c.push([f, "pr", presence.cap]); c.r.push(["pr", "0", Math.max(END_STOP, (1 - turn) * presence.pot)]); }
    }
  }

  // Supply: the reservoir, the screens' node, the inverter's. Its draws keep every node where the bench has it.
  const volts = inverterVolts(drive, idle.screenNodeV), quiet = inverterIdle(drive, volts);
  c.r.push(["v1", "v2", screen.feed], ["v2", "bp", p.feed]);
  c.c.push(["v1", "0", supply.c1], ["v2", "0", drive.filter], ["bp", "0", p.filter]);
  c.draw.push(["bp", drive.nodeDraw], ["v2", screen.draw - (idle.screenNodeV - volts) / p.feed]);
  if (supply.draw) c.draw.push(["v1", supply.draw]);
  c.rectifier = { node: "v1", ...bench.circuit.supply.ich, rest: idle.supplyV };

  const triode = TRIODES[p.tube];
  quiet.triodes.forEach((v, k) => c.tubes.push({ kind: "triode", law: triode, grid: triode.grid, count: 1, scale: 1, g: k ? "gb" : "ga", k: "k", p: k ? "pb" : "pa", rest: v }));
  [["a", 1, idle.a], ["b", match, idle.b]].forEach(([s, scale, i]) => {
    if (screen.stopper) c.r.push(["v2", `s${s}`, screen.stopper / n]);
    c.tubes.push({
      kind: "pentode", law: tube.law, grid: POWER_GRIDS[config.tube], count: n, scale, g: `g${s}p`, k: cathode, p: `q${s}`, s: screen.stopper ? `s${s}` : "v2",
      rest: [idle.gridV, i.screenV, i.plateV],
    });
  });
  c.probes = ["m", "v1", "v2", "bp", cathode];
  /** Speaker volts for a volt at the probe `m`. */
  c.turns = Math.sqrt(tap / primary);
  return c;
}
