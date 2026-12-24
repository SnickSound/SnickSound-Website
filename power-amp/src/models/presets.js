/**
 * Stock power stages. The push-pull ones take their values from Tone Stack Lab's snapshots, so the
 * labs can't drift apart; what this lab adds is the output transformer (output-transformers.js), with
 * its own primary where the snapshot's differs. The 5F1s and the 5F2-A have Amp Workbench's values.
 * Screen and plate volts come out of the parts here: only the plates' node is given, or its winding.
 *
 * Preset shape (SI units):
 *   tube, sides, perSide   sides: 2 push-pull, 1 single-ended
 *   match       side B's current against side A's
 *   bias        { kind: "fixed", idleMa } (a tube) or { kind: "cathode", rk } (one bypassed resistor under every tube)
 *   bPlus       the plates' node at idle, to ground: the power transformer's winding is solved for it; or
 *   winding     the winding itself (VAC a side, unloaded), and B+ is what it gives
 *   supply      { rectifier, bridge, mainsV, mainsHz, rSec, rPri, c1 } (lab/dsp/supply.js), then `r` to the
 *               plates' node and the current `draw` it gives the preamp
 *   screen      { feed, draw, stopper }: the choke or resistor from the plates' node, the preamp's draw after it, each tube's own resistor
 *   transformer, primary (Ω), tap (Ω), speaker (Ω)
 *   drive       the inverter, the power grids' network and the feedback (drives.js); null on a single tube
 */

import { DRIVES } from "./drives.js";
import { PUSH_PULL_MISMATCH } from "../../../src/lab/models/snapshots/stages.js";
import { RECT_5Y3, RECT_GZ34, RECT_SILICON } from "../../../src/lab/dsp/supply.js";
import { TUBE_12AX7, solveIncreasing, triodeBias } from "../../../src/lab/dsp/tubes.js";
import { AC30_PARTS, AC30_SUPPLY } from "../../../tone-stack/src/models/snapshots/ac30-tb.js";
import { BASSMAN_PARTS, BASSMAN_SUPPLY } from "../../../tone-stack/src/models/snapshots/bassman-5f6a.js";
import { JCM800_PARTS } from "../../../tone-stack/src/models/snapshots/jcm800-2203.js";
import { ODS_PARTS, ODS_SUPPLY } from "../../../tone-stack/src/models/snapshots/ods-124.js";
import { SLO_PARTS, SLO_SUPPLY } from "../../../tone-stack/src/models/snapshots/slo-100.js";
import { PLEXI_PARTS, PLEXI_SUPPLY } from "../../../tone-stack/src/models/snapshots/super-lead-1959.js";
import { TWEED_5E3_PARTS, TWEED_5E3_SUPPLY } from "../../../tone-stack/src/models/snapshots/tweed-5e3.js";
import { TWIN_PARTS, TWIN_SUPPLY } from "../../../tone-stack/src/models/snapshots/twin-ab763.js";

export const RECTIFIERS = Object.freeze({ silicon: RECT_SILICON, gz34: RECT_GZ34, "5y3": RECT_5Y3 });
const rectifierId = (r) => Object.keys(RECTIFIERS).find((id) => RECTIFIERS[id] === r);

/** A snapshot's power section: its `power` parts and its supply. */
function fromSnapshot(id, name, tube, { power, supply, bPlus = power.bPlus, perSide = power.count, primary = power.raa, transformer }) {
  const { rectifier, rChoke, rScreen, iPre, c1, c2, ...winding } = supply;
  return Object.freeze({
    id, name, tube, sides: 2, perSide, match: 1 - PUSH_PULL_MISMATCH, bPlus,
    bias: Object.freeze(power.cathode ? { kind: "cathode", rk: power.cathode.rk } : { kind: "fixed", idleMa: power.idleMa }),
    supply: Object.freeze({ ...winding, rectifier: rectifierId(rectifier), c1, r: 0, draw: 0 }),
    screen: Object.freeze({ feed: rChoke, draw: iPre, stopper: rScreen }),
    transformer, primary, tap: 8, speaker: 8, drive: DRIVES[id],
  });
}

/** What a 5F1's two triodes (100k plates, 1.5k cathodes) draw behind `dropper` from the screens' node at `volts`. */
function tweedPreampDraw(volts, dropper) {
  const draw = (v) => 2 * triodeBias({ tube: TUBE_12AX7, bPlus: v, rPlate: 100e3, rk: 1.5e3 }).i0;
  return draw(solveIncreasing((v) => v + dropper * draw(v) - volts, 1, volts));
}

/** The 5F1's power stage, the 5F2-A's too: one 6V6 on 470 Ω, a 5Y3 into 22 µF, 10k to the screen; 345 V a side at 120 V, on 110 V mains. */
const TWEED_SINGLE = Object.freeze({
  tube: "6V6GT", sides: 1, perSide: 1, match: 1, winding: (345 * 110) / 120,
  bias: Object.freeze({ kind: "cathode", rk: 470 }),
  supply: Object.freeze({ rectifier: "5y3", bridge: false, mainsV: 110, mainsHz: 60, rSec: 138.5, rPri: 3.9, c1: 22e-6, r: 0, draw: 0 }),
  screen: Object.freeze({ feed: 10e3, draw: tweedPreampDraw(311, 22e3), stopper: 0 }),
  transformer: "se5", primary: 8000, tap: 4, speaker: 4, drive: null,
});

export const PRESETS = Object.freeze({
  "5e3": fromSnapshot("5e3", "5E3 Deluxe", "6V6GT", { power: TWEED_5E3_PARTS.power, bPlus: TWEED_5E3_PARTS.b1, supply: TWEED_5E3_SUPPLY, primary: 8500, transformer: "pp12" }),
  "5f6a": fromSnapshot("5f6a", "5F6-A Bassman", "5881", { power: BASSMAN_PARTS.power, supply: BASSMAN_SUPPLY, primary: 4000, transformer: "pp45" }),   // the snapshot still has 2k
  ab763: fromSnapshot("ab763", "AB763 Twin Reverb", "6L6GC", { power: TWIN_PARTS.power, supply: TWIN_SUPPLY, transformer: "pp100w" }),
  ac30tb: fromSnapshot("ac30tb", "AC30/6 Top Boost", "EL84", { power: AC30_PARTS.power, supply: AC30_SUPPLY, transformer: "pp30" }),
  1959: fromSnapshot("1959", "1959 Super Lead (Plexi)", "EL34", { power: PLEXI_PARTS.power, supply: PLEXI_SUPPLY, transformer: "pp100" }),
  jcm800: fromSnapshot("jcm800", "JCM800 2203", "EL34", { power: JCM800_PARTS.power, supply: PLEXI_SUPPLY, transformer: "pp100" }),
  // 2.2k plate to plate here; the snapshot still has 1.9k.
  slo100: fromSnapshot("slo100", "SLO-100", "6L6GC", { power: SLO_PARTS.power, supply: SLO_SUPPLY, primary: 2200, transformer: "pp100hifi" }),
  ods124: fromSnapshot("ods124", "Overdrive Special #124", "6L6GC", { power: ODS_PARTS.power, supply: ODS_SUPPLY, perSide: 2, transformer: "pp100w" }),
  "5f1": Object.freeze({ id: "5f1", name: "5F1 Featherweight", ...TWEED_SINGLE }),
  "5f2a": Object.freeze({ id: "5f2a", name: "5F2-A Ivy League", ...TWEED_SINGLE }),
  // The 5F1 with a 6L6GC, a Tweed Deluxe's power transformer and a GZ34, on 117 V mains.
  "5f1hw": Object.freeze({
    id: "5f1hw", name: "5F1 Heavyweight", ...TWEED_SINGLE, tube: "6L6GC", winding: (350 * 117) / 120,
    bias: Object.freeze({ kind: "cathode", rk: 330 }),
    supply: Object.freeze({ ...TWEED_SINGLE.supply, rectifier: "gz34", mainsV: 117, rSec: 56.25, rPri: 3.26, c1: 33e-6 }),
    screen: Object.freeze({ feed: 2.2e3, draw: tweedPreampDraw(408, 47e3), stopper: 470 }),
    transformer: "se15", primary: 5000, tap: 8, speaker: 8,
  }),
  // The schematic (rev 11, 1999): one EL84 on 130 Ω, two 1N4007 on a centre-tapped winding, 47 µF,
  // 100 Ω, 47 µF at 250 V; the preamp (1.7 mA) and a 220k bleeder on that node; the screen behind
  // 1k + 1k. The winding's resistances are estimates: a 5 W Champ-type unit's, scaled to its volts.
  axp1: Object.freeze({
    id: "axp1", name: "AX84 P1", tube: "EL84", sides: 1, perSide: 1, match: 1, bPlus: 250,
    bias: Object.freeze({ kind: "cathode", rk: 130 }),
    supply: Object.freeze({ rectifier: "silicon", bridge: false, mainsV: 115, mainsHz: 60, rSec: 50, rPri: 3.9, c1: 47e-6, r: 100, draw: 1.7e-3 + 250 / 220e3 }),
    screen: Object.freeze({ feed: 1e3, draw: 0, stopper: 1e3 }),
    transformer: "se5", primary: 5000, tap: 8, speaker: 8, drive: null,
  }),
});
