/**
 * What drives each stock stage's power tubes: the phase inverter with its supply, the caps and leaks
 * into the power grids, the feedback and its controls. From the snapshots where they have the part;
 * the inverters' own caps, leaks and supply feeds from each amp's drawing.
 *
 * Drive shape (SI units):
 *   inverter  { kind: "ltp", tube, plates: [first, second], rk, tail, leak, into, second, across } or
 *             { kind: "cathodyne", tube, plate, bias, tail, leak, into }: `into` its input cap,
 *             `second` the second grid's cap (to the feedback node, or ground without feedback),
 *             `across` a cap from plate to plate. With both: { volts, feed, filter }, the inverter's
 *             supply at idle, its resistor from the screens' node and its filter cap
 *   grids     { coupling, leak, stopper } (`stopper` one tube's)
 *   filter    the screens' node's cap; `bypass` the cathode resistor's
 *   feedback  { series, shunt, tap (Ω), presence, depth } or null.
 *             presence: { wiring, taper, cap, at } with wiring "rheostat" (`pot` in series with the cap,
 *             across the shunt) or "wiper" (the shunt is the pot, the cap from its wiper to ground)
 *             depth: { pot, taper, cap, at }, in series with the feedback resistor
 *   cut       { pot, taper, cap, at }: a rheostat and a cap from one power grid line to the other
 *   source    what the stock front end drives the stage from (Ω): its Master's top lug, or the inverter's input cap
 *   master    the amp's own Master, ahead of that cap: { pot, taper, bright (a cap from top lug to wiper), at }, or null (masters.js)
 * `at` is a control's stock position, 0 to 10.
 */

import { TUBE_12AT7, TUBE_12AX7, ltpBias, solveIncreasing } from "../../../src/lab/dsp/tubes.js";
import { plateImpedance } from "../../../src/lab/models/snapshots/stages.js";
import { inverseTaper } from "../../../src/lab/models/tapers.js";
import { AC30_PARTS, AC30_PI } from "../../../tone-stack/src/models/snapshots/ac30-tb.js";
import { BASSMAN_PARTS } from "../../../tone-stack/src/models/snapshots/bassman-5f6a.js";
import { JCM800_ESTIMATES, JCM800_PARTS } from "../../../tone-stack/src/models/snapshots/jcm800-2203.js";
import { ODS_PARTS, ODS_V1A, ODS_V1B, bPlusForPlate } from "../../../tone-stack/src/models/snapshots/ods-124.js";
import { SLO_ESTIMATES, SLO_PARTS } from "../../../tone-stack/src/models/snapshots/slo-100.js";
import { PLEXI_PARTS } from "../../../tone-stack/src/models/snapshots/super-lead-1959.js";
import { TWEED_5E3_PARTS, TWEED_5E3_PI } from "../../../tone-stack/src/models/snapshots/tweed-5e3.js";
import { TWIN_PARTS } from "../../../tone-stack/src/models/snapshots/twin-ab763.js";

export const TRIODES = Object.freeze({ "12AX7": TUBE_12AX7, "12AT7": TUBE_12AT7 });
/**
 * Each triode's own capacitances, grid to cathode and grid to plate (F). The front ends leave them
 * out: a grid's Miller effect comes out of the circuit, loop and all.
 */
export const TRIODE_C = Object.freeze({ "12AX7": Object.freeze({ cgk: 1.6e-12, cgp: 1.7e-12 }), "12AT7": Object.freeze({ cgk: 2.2e-12, cgp: 1.5e-12 }) });
const triodeId = (tube) => Object.keys(TRIODES).find((id) => TRIODES[id] === tube);

const MEG = 1e6;
/** A long-tail pair from a snapshot's `pi`, with the parts its drawing adds. */
const ltp = (pi, parts) => Object.freeze({
  kind: "ltp", tube: triodeId(pi.tube), plates: Object.freeze([pi.rl1, pi.rl2]), rk: pi.rk, tail: pi.rTail, leak: MEG, across: null, ...parts,
});
/** The supply that puts a long-tail pair's first plate at the volts its sheet prints. */
const voltsFor = (pi, tail, plateV) => solveIncreasing((b) => ltpBias({ ...pi, rTail: tail, bPlus: b }).vpa0 - plateV, plateV, 1000);
const par = (a, b) => (a * b) / (a + b);

const drive = ({ inverter, coupling, leak, stopper, filter, bypass = null, feedback = null, cut = null, source, master = null }) => Object.freeze({
  inverter, grids: Object.freeze({ coupling, leak, stopper }), filter, bypass, feedback: feedback && Object.freeze(feedback), cut: cut && Object.freeze(cut), source, master: master && Object.freeze(master),
});
const rheostat = ({ pot, taper, cap }, at) => Object.freeze({ wiring: "rheostat", pot, taper, cap, at });
const wiper = ({ taper, cap }, at) => Object.freeze({ wiring: "wiper", taper, cap, at });
const loop = ({ rSeries, rShunt, tapOhm }, more = {}) => ({ series: rSeries, shunt: rShunt, tap: tapOhm, presence: null, depth: null, ...more });

export const DRIVES = Object.freeze({
  // The cathodyne on B+3, behind 22k and 16 µF.
  "5e3": drive({
    inverter: Object.freeze({
      kind: "cathodyne", tube: "12AX7", plate: TWEED_5E3_PI.rPlate, bias: TWEED_5E3_PI.rBias, tail: TWEED_5E3_PI.rTail,
      leak: TWEED_5E3_PARTS.piGridLeak, into: TWEED_5E3_PARTS.piCoupling, volts: TWEED_5E3_PI.bPlus, feed: 22e3, filter: 16e-6,
    }),
    coupling: TWEED_5E3_PARTS.powerCoupling, leak: TWEED_5E3_PARTS.biasFeed, stopper: TWEED_5E3_PARTS.gridStopper,
    filter: 16e-6, bypass: TWEED_5E3_PARTS.power.cathode.ck, source: 34.5e3,
  }),
  // Fender's 5F6-A sheet, but for the grid stoppers: it draws none.
  "5f6a": drive({
    inverter: ltp(BASSMAN_PARTS.pi, { into: 20e-9, second: 0.1e-6, across: 47e-12, volts: BASSMAN_PARTS.bPlusPi, feed: 4.7e3, filter: 20e-6 }),
    coupling: 0.1e-6, leak: BASSMAN_PARTS.biasFeed, stopper: BASSMAN_PARTS.gridStopper, filter: 20e-6,
    feedback: loop(BASSMAN_PARTS.feedback, { presence: wiper(BASSMAN_PARTS.presence, 5) }), source: 50e3,
  }),
  // Fender's AB763 sheet. No presence.
  ab763: drive({
    inverter: ltp(TWIN_PARTS.pi, { into: TWIN_PARTS.mixer.cPi, second: 0.1e-6, volts: TWIN_PARTS.bPlusPi, feed: 1e3, filter: 20e-6 }),
    coupling: TWIN_PARTS.powerCoupling, leak: TWIN_PARTS.biasFeed, stopper: TWIN_PARTS.gridStopper, filter: 20e-6,
    feedback: loop(TWIN_PARTS.feedback), source: 125e3,
  }),
  // OS/065: the second grid goes to ground through the other channel's 0.047 µF, 22k and 8 µF to the inverter. No feedback.
  ac30tb: drive({
    inverter: ltp(AC30_PI, { into: 47e-9, second: 47e-9, volts: voltsFor(AC30_PI, AC30_PI.rTail, AC30_PI.plateV), feed: 22e3, filter: 8e-6 }),
    coupling: AC30_PARTS.powerCoupling, leak: AC30_PARTS.biasFeed, stopper: AC30_PARTS.gridStopper, filter: 16e-6, bypass: AC30_PARTS.power.cathode.ck,
    cut: { pot: AC30_PARTS.cut.least, taper: AC30_PARTS.cut.taper, cap: AC30_PARTS.cut.c, at: 10 * (1 - inverseTaper(AC30_PARTS.cut.taper, 124e3 / AC30_PARTS.cut.least)) },
    source: 143e3,
  }),
  // Unicord's 1970 drawing, on the JCM800's supply feed.
  1959: drive({
    inverter: ltp(PLEXI_PARTS.pi, { into: 22e-9, second: 0.1e-6, across: 47e-12, volts: PLEXI_PARTS.bPlusPi, feed: 10e3, filter: 50e-6 }),
    coupling: PLEXI_PARTS.piCoupling, leak: PLEXI_PARTS.gridLeak, stopper: PLEXI_PARTS.gridStopper, filter: 50e-6,
    feedback: loop(PLEXI_PARTS.feedback, { presence: wiper(PLEXI_PARTS.presence, 5) }), source: 50e3,
  }),
  // Marshall's 2203 sheet (output stage and PSU, 1988).
  jcm800: drive({
    inverter: ltp(JCM800_PARTS.pi, { into: 22e-9, second: 0.1e-6, across: 47e-12, volts: JCM800_PARTS.bPlusPi, feed: 10e3, filter: 50e-6 }),
    coupling: JCM800_PARTS.piCoupling, leak: JCM800_PARTS.gridLeak, stopper: JCM800_PARTS.gridStopper, filter: 50e-6,
    feedback: loop(JCM800_PARTS.feedback, { presence: rheostat(JCM800_PARTS.presence, 5) }),
    source: JCM800_ESTIMATES.stackOut, master: { pot: JCM800_ESTIMATES.masterTrack, taper: JCM800_ESTIMATES.masterTaper, at: 3 },
  }),
  // The revised 1996 drawing: 2.2k stoppers, taken as one a tube like its 475 Ω screen resistors (the snapshot has 1.5k).
  slo100: drive({
    inverter: ltp(SLO_PARTS.pi, { into: 20e-9, second: 0.1e-6, across: 47e-12, volts: SLO_PARTS.bPlusPi, feed: 10e3, filter: 40e-6 }),
    coupling: SLO_PARTS.piCoupling, leak: SLO_PARTS.gridLeak, stopper: 2.2e3, filter: 50e-6,
    feedback: loop(SLO_PARTS.feedback, { presence: rheostat(SLO_PARTS.presence, 5), depth: Object.freeze({ pot: 1e6, taper: "A", cap: SLO_PARTS.depth.cap, at: 0 }) }),
    source: SLO_ESTIMATES.stackOut, master: { pot: SLO_ESTIMATES.masterTrack, taper: SLO_ESTIMATES.masterTaper, at: 5 },
  }),
  // The 1988 sheet; the plates' balance trimmer centred.
  ods124: drive({
    inverter: ltp(ODS_PARTS.pi, {
      into: ODS_PARTS.piCoupling, second: 0.1e-6, feed: 2.2e3, filter: 20e-6,
      volts: voltsFor(ODS_PARTS.pi, ODS_PARTS.pi.rTail + par(ODS_PARTS.feedback.rShunt, ODS_PARTS.feedback.rSeries), ODS_PARTS.piPlateV),
    }),
    coupling: ODS_PARTS.powerCoupling, leak: ODS_PARTS.biasFeed, stopper: ODS_PARTS.gridStopper, filter: 20e-6,
    feedback: loop(ODS_PARTS.feedback, { presence: rheostat({ ...ODS_PARTS.presence, pot: ODS_PARTS.presence.track }, 4) }),
    // V1B's plate; on the OD channel, the Ratio's wiper would drive it. The Master where the snapshot has it: 8 % of its track.
    source: plateImpedance({ ...ODS_V1B, bPlus: bPlusForPlate(ODS_V1A) }),
    master: { pot: ODS_PARTS.master.track, taper: ODS_PARTS.master.taper, bright: ODS_PARTS.master.bright, at: 10 * inverseTaper(ODS_PARTS.master.taper, 0.08) },
  }),
});
