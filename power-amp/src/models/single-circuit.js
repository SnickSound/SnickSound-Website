/**
 * A single-ended amp's parts (presets.js, drives.js) as the circuit `StageSystem` solves: the whole amp,
 * from its input jack to the speaker, since its two triodes and their controls are all there is ahead of
 * the power tube. Each grid loads what drives it, and a feedback resistor goes round into the second
 * cathode, or under its resistor. As in stage-circuit.js, the bench's idle point sets where every node rests.
 */

import { taper } from "../../../src/lab/models/tapers.js";
import { POWER_GRIDS } from "../dsp/port-laws.js";
import { END_STOP, WIRING, output, pot, screenFeed } from "./circuit-parts.js";
import { TRIODES, TRIODE_C, loopOf } from "./drives.js";
import { nodeVolts, preampIdle } from "./preamp-node.js";
import { TUBES } from "./tubes.js";

/**
 * @param {object} config  a preset's shape, as `configFromPreset` completes it (circuit.js)
 * @param {import("../dsp/static-stage.js").StaticStage} bench  the same config's
 * @param {object} speaker  a cab's `speaker`, or { ohms }
 * @param {Object<string, number>} [at]  the front panel's knobs, 0 to 10; stock where left out
 */
export function singleCircuit(config, bench, speaker, at = {}) {
  const { drive, primary, tap, supply, screen, bias } = config, { preamp: p, node, volume, tone, stack, grids } = drive, feedback = loopOf(drive);
  const { idle } = bench, tube = TUBES[config.tube], c = { r: [], c: [], l: [], w: [], v: [["in", "in"]], tubes: [] };
  const turned = (control, id) => (at[id] ?? control.at) / 10, fixed = bias.kind === "fixed", cathode = fixed ? "0" : "vk", rest = fixed ? "bias" : "0";
  const quiet = preampIdle(drive, nodeVolts(drive, idle));

  /** A triode from its grid's node: its own capacitances, its plate and cathode resistors, those on `under`. */
  const triode = (n, g, { plate, rk, ck }, under = "0") => {
    const { cgk, cgp } = TRIODE_C[p.tube], law = TRIODES[p.tube], { cathodeV, plateV } = quiet.triodes[n - 1];
    c.r.push(["bp", `p${n}`, plate], [`k${n}`, under, rk]);
    if (ck) c.c.push([`k${n}`, under, ck]);
    c.c.push([g, `k${n}`, cgk], [g, `p${n}`, cgp], [g, "0", WIRING]);
    c.tubes.push({ kind: "triode", law, grid: law.grid, count: 1, scale: 1, g, k: `k${n}`, p: `p${n}`, rest: [-cathodeV, plateV - cathodeV] });
  };

  // The jack to the volume. The jack's own 1M only loads what is plugged in: left out.
  c.r.push(["in", "g1", p.first.stopper]);
  triode(1, "g1", p.first);
  c.c.push(["p1", "vt", p.first.out]);
  c.r.push(...pot("vt", "vw", "0", volume, turned(volume, "volume")));
  if (volume.bright) c.c.push(["vt", "vw", volume.bright]);
  if (tone) {
    // Its wiper on the volume's top: one way a cap to the volume's wiper, the other a cap to ground.
    c.r.push(...pot("th", "vt", "tl", tone, turned(tone, "tone")));
    c.c.push(["th", "vw", tone.high], ["tl", "0", tone.low]);
  }

  // The second triode.
  const g2 = p.second.stopper ? "g2" : "vw";
  if (p.second.stopper) c.r.push(["vw", g2, p.second.stopper]);
  if (p.second.bright) c.c.push(["vw", g2, p.second.bright]);
  if (p.second.leak) c.r.push([g2, "0", p.second.leak]);
  triode(2, g2, p.second, feedback?.shunt ? "f" : "0");
  if (stack) {
    const { treble, bass, middle } = stack, wiper = fixed ? "xs" : "x";
    c.c.push(["p2", "tt", stack.cap], ["sl", "tb", stack.bassCap], ["sl", "mw", stack.middleCap]);
    c.r.push(["p2", "sl", stack.slope], ...pot("tt", wiper, "tb", treble, turned(treble, "treble")),
      ["tb", "mt", Math.max(END_STOP, taper(bass.taper, turned(bass, "bass")) * bass.pot)], ...pot("mt", "mw", "0", middle, turned(middle, "middle")));
    if (fixed) c.c.push([wiper, "x", grids.coupling]);
  } else c.c.push(["p2", "x", grids.coupling]);

  // The power tube, its transformer, the speaker.
  c.r.push(["x", rest, grids.leak], ["x", "gp", grids.stopper]);
  c.c.push(["gp", cathode, tube.cin + WIRING], ["gp", "qa", tube.cga]);
  if (fixed) c.v.push(["bias", bench.vg]);
  else { c.r.push(["vk", "0", bias.rk]); c.c.push(["vk", "0", drive.bypass]); }
  output(c, config, ["qa"], speaker);
  if (screen.stopper) c.r.push(["v2", "s", screen.stopper]);
  c.tubes.push({
    kind: "pentode", law: tube.law, grid: POWER_GRIDS[config.tube], count: 1, scale: 1, g: "gp", k: cathode, p: "qa", s: screen.stopper ? "s" : "v2",
    rest: [idle.gridV, idle.a.screenV, idle.a.plateV],
  });
  if (feedback?.shunt) c.r.push(["f", "0", feedback.shunt]);
  if (feedback?.on) {
    c.w.push(["fb", "0", "m", -Math.sqrt(tap / primary)]);
    c.r.push(["fb", feedback.shunt ? "f" : "k2", feedback.series]);
  }

  // Supply: its reservoir, a resistor and a second cap where it has them, the screen's node, the preamp's.
  if (supply.r) {
    c.r.push(["v0", "v1", supply.r]);
    c.c.push(["v0", "0", supply.c1], ["v1", "0", supply.c2]);
  } else c.c.push(["v1", "0", supply.c1]);
  if (supply.bleeder) c.r.push(["v1", "0", supply.bleeder]);
  screenFeed(c, screen);
  c.r.push([node.from === "plates" ? "v1" : "v2", "bp", node.feed]);
  c.c.push(["v2", "0", drive.filter], ["bp", "0", node.filter]);
  c.rectifier = { node: supply.r ? "v0" : "v1", ...bench.circuit.supply.ich, rest: idle.supplyV + supply.r * idle.loadA };
  c.probes = ["m", "v1", "v2", "bp", cathode];
  return c;
}
