/**
 * What drives each stock stage's power tubes: the phase inverter with its supply, the caps and leaks
 * into the power grids, the feedback and its controls. From the snapshots where they have the part;
 * the inverters' own caps, leaks and supply feeds from each amp's drawing. A single-ended amp's is its
 * whole preamp (below).
 *
 * Drive shape (SI units):
 *   inverter  { kind: "ltp", tube, plates: [first, second], rk, tail, leak, leakB, into, second, across, plateCap } or
 *             { kind: "cathodyne", tube, plate, bias, tail, leak, into }: `into` its input cap,
 *             `second` the second grid's cap (to the feedback node, or ground without feedback),
 *             `leakB` the second grid's own leak where it isn't `leak`, `across` a cap from plate to plate, `plateCap` one across the second plate's resistor
 *   node      the inverter's supply: { feed, filter, volts or others, shares }: its dropping resistor from the screens'
 *             node and its cap; `volts` there at idle, from the amp's sheet, or `others`, what the rest of the preamp
 *             draws there at idle (A), and the volts are what comes of it; `shares` where some of the preamp is fed from
 *             the screens' node by another way. A config has the rest of the preamp as `load` and `beside` (circuit.js)
 *   grids     { coupling, leak, stopper } (`stopper` one tube's)
 *   filter    the screens' node's cap; `bypass` the cathode resistor's
 *   feedback  { on, added, series, shunt, tap (Ω), presence, depth, more }: `on` its switch, `added` where the amp has no loop of its
 *             own and the lab adds one (`loopOf`).
 *             presence: { wiring, taper, cap, at } with wiring "rheostat" (`pot` in series with the cap,
 *             across the shunt), "wiper" (the shunt is the pot, the cap from its wiper to ground) or "series"
 *             (`pot` in series with the feedback resistor, no cap of its own)
 *             more, with "series": { ends, seriesCap, shuntCap }: a resistor of `ends` (Ω) before the feedback resistor and one after it, and a
 *             cap across it and across the shunt. The tail is on the near side of the second, the second grid's cap and the shunt on the far one
 *             depth: { pot, taper, cap, at }, in series with the feedback resistor
 *   driver    { plate, rk, ck, source }: the triode ahead of a cathodyne, which has no input of its own for a loop. In the circuit
 *             with the feedback on (`driverOf`), into its cathode: the shunt is under `rk` and its cap. `source` is then what drives its grid
 *   cut       { pot, taper, cap, at }: a rheostat and a cap from one power grid line to the other
 *   source    what the stock front end drives the stage from (Ω): its Master's top lug, or the inverter's input cap
 *   master    the amp's own Master, ahead of that cap: { pot, taper, bright (a cap from top lug to wiper), at }, or null (masters.js)
 * `at` is a control's stock position, 0 to 10.
 *
 * A single tube's has `grids`, `filter` and `bypass` too, and in the inverter's place:
 *   node      the preamp's supply: `feed` and `filter` as above, `from` the "plates'" node or the "screens'", and no more on it
 *   preamp    { tube, first, second }: first { stopper, plate, rk, ck, out }, second { stopper, bright, leak, plate, rk, ck }: `ck` 0 for none, `out` the
 *             first plate's cap, `bright` a cap across the stopper, `leak` the grid's own to ground, 0 for none
 *   volume    between the two: { pot, taper, bright, at }, `bright` a cap from top lug to wiper
 *   tone      { pot, taper, high, low, at } or null: a pot with its wiper on the volume's top, `high` a cap to the volume's wiper, `low` to ground
 *   stack     { cap, slope, bassCap, middleCap, treble, bass, middle } or null: a tone stack from the second plate to the power
 *             grid. `grids.coupling` then only comes in with a fixed bias, after the stack: its pots would take that to ground
 *   feedback  { on, added, series, shunt }: from the speaker to the second cathode, or to a `shunt` under its resistor and cap
 */

import { TUBE_12AT7, TUBE_12AX7, ltpBias, solveIncreasing } from "../../../src/lab/dsp/tubes.js";
import { plateImpedance } from "../../../src/lab/models/snapshots/stages.js";
import { inverseTaper } from "../../../src/lab/models/tapers.js";
import { MARK_FEEDBACK, MARK_PARTS, MARK_SUPPLY } from "../../../gain-control/src/models/amps-mark.js";
import { AC30_PARTS, AC30_PI } from "../../../tone-stack/src/models/snapshots/ac30-tb.js";
import { BASSMAN_PARTS } from "../../../tone-stack/src/models/snapshots/bassman-5f6a.js";
import { JCM800_ESTIMATES, JCM800_PARTS } from "../../../tone-stack/src/models/snapshots/jcm800-2203.js";
import { ODS_PARTS, ODS_V1A, ODS_V1B, bPlusForPlate } from "../../../tone-stack/src/models/snapshots/ods-124.js";
import { SLO_ESTIMATES, SLO_PARTS } from "../../../tone-stack/src/models/snapshots/slo-100.js";
import { PLEXI_PARTS } from "../../../tone-stack/src/models/snapshots/super-lead-1959.js";
import { TWEED_5E3_PARTS, TWEED_5E3_PI, TWEED_5E3_V2A } from "../../../tone-stack/src/models/snapshots/tweed-5e3.js";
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

/** A loop as an amp comes: its own is on. */
const loopFrom = (feedback) => Object.freeze({ on: !feedback.added, added: false, ...feedback });
const drive = ({ inverter, node, coupling, leak, stopper, filter, bypass = null, feedback, driver = null, cut = null, source, master = null }) => Object.freeze({
  inverter, node: Object.freeze({ load: 0, beside: 0, ...node }), grids: Object.freeze({ coupling, leak, stopper }), filter, bypass, feedback: loopFrom(feedback), driver: driver && Object.freeze(driver),
  cut: cut && Object.freeze(cut), source, master: master && Object.freeze(master),
});
const rheostat = ({ pot, taper, cap }, at) => Object.freeze({ wiring: "rheostat", pot, taper, cap, at });
const wiper = ({ taper, cap }, at) => Object.freeze({ wiring: "wiper", taper, cap, at });
const loop = ({ rSeries, rShunt, tapOhm }, more = {}) => ({ series: rSeries, shunt: rShunt, tap: tapOhm, presence: null, depth: null, ...more });

const knob = (pot, taper, at, more = {}) => Object.freeze({ pot, taper, at, ...more });
const single = ({ from = "screens", feed, filter, first, second, volume, tone = null, stack = null, grids, screens, bypass, feedback }) => Object.freeze({
  node: Object.freeze({ from, feed, filter, load: 0, beside: 0 }), preamp: Object.freeze({ tube: "12AX7", first: Object.freeze(first), second: Object.freeze({ stopper: 0, bright: 0, leak: 0, ck: 0, ...second }) }),
  volume, tone, stack: stack && Object.freeze(stack), grids: Object.freeze(grids), filter: screens, bypass, feedback: loopFrom(feedback),
});
/** The 5F1's, the 5F2-A's with its tone control added. The volume on the 5E3's taper. */
const tweedSingle = (tone = null) => single({
  feed: 22e3, filter: 16e-6, screens: 16e-6, bypass: 22e-6,
  first: { stopper: 68e3, plate: 100e3, rk: 1.5e3, ck: 22e-6, out: 22e-9 }, volume: knob(MEG, "A30", 4), tone, second: { plate: 100e3, rk: 1.5e3 },
  grids: { coupling: 22e-9, leak: 220e3, stopper: 1.5e3 }, feedback: { series: 22e3 },
});

export const DRIVES = Object.freeze({
  // The cathodyne on B+3, behind 22k and 16 µF. No feedback: the lab's goes into V2A as a Princeton Reverb's does (AA1164), Fender's
  // other cathodyne with two 6V6s, with its parts. `source` there is the tone network's, from the snapshot.
  "5e3": drive({
    inverter: Object.freeze({
      kind: "cathodyne", tube: "12AX7", plate: TWEED_5E3_PI.rPlate, bias: TWEED_5E3_PI.rBias, tail: TWEED_5E3_PI.rTail,
      leak: TWEED_5E3_PARTS.piGridLeak, into: TWEED_5E3_PARTS.piCoupling,
    }),
    node: { volts: TWEED_5E3_PI.bPlus, feed: 22e3, filter: 16e-6 },
    coupling: TWEED_5E3_PARTS.powerCoupling, leak: TWEED_5E3_PARTS.biasFeed, stopper: TWEED_5E3_PARTS.gridStopper,
    filter: 16e-6, bypass: TWEED_5E3_PARTS.power.cathode.ck, source: 34.5e3,
    feedback: { added: true, series: 2.7e3, shunt: 47, tap: 8 }, driver: { plate: TWEED_5E3_V2A.rPlate, rk: TWEED_5E3_V2A.rk, ck: TWEED_5E3_V2A.ck, source: 139e3 },
  }),
  // Fender's 5F6-A sheet, but for the grid stoppers: it draws none.
  "5f6a": drive({
    inverter: ltp(BASSMAN_PARTS.pi, { into: 20e-9, second: 0.1e-6, across: 47e-12 }), node: { volts: BASSMAN_PARTS.bPlusPi, feed: 4.7e3, filter: 20e-6 },
    coupling: 0.1e-6, leak: BASSMAN_PARTS.biasFeed, stopper: BASSMAN_PARTS.gridStopper, filter: 20e-6,
    feedback: loop(BASSMAN_PARTS.feedback, { presence: wiper(BASSMAN_PARTS.presence, 5) }), source: 50e3,
  }),
  // Fender's AB763 sheet. No presence.
  ab763: drive({
    inverter: ltp(TWIN_PARTS.pi, { into: TWIN_PARTS.mixer.cPi, second: 0.1e-6 }), node: { volts: TWIN_PARTS.bPlusPi, feed: 1e3, filter: 20e-6, shares: true },
    coupling: TWIN_PARTS.powerCoupling, leak: TWIN_PARTS.biasFeed, stopper: TWIN_PARTS.gridStopper, filter: 20e-6,
    feedback: loop(TWIN_PARTS.feedback), source: 125e3,
  }),
  // OS/065: the second grid goes to ground through the other channel's 0.047 µF, 22k and 8 µF to the inverter. No feedback:
  // the lab's has a Twin's 100 Ω under the tail, and a resistor for about as much feedback as the other amps have.
  ac30tb: drive({
    inverter: ltp(AC30_PI, { into: 47e-9, second: 47e-9 }), node: { volts: voltsFor(AC30_PI, AC30_PI.rTail, AC30_PI.plateV), feed: 22e3, filter: 8e-6, shares: true },
    coupling: AC30_PARTS.powerCoupling, leak: AC30_PARTS.biasFeed, stopper: AC30_PARTS.gridStopper, filter: 16e-6, bypass: AC30_PARTS.power.cathode.ck,
    cut: { pot: AC30_PARTS.cut.least, taper: AC30_PARTS.cut.taper, cap: AC30_PARTS.cut.c, at: 10 * (1 - inverseTaper(AC30_PARTS.cut.taper, 124e3 / AC30_PARTS.cut.least)) },
    feedback: { added: true, series: 4.7e3, shunt: 100, tap: 8 }, source: 143e3,
  }),
  // Unicord's 1970 drawing, on the JCM800's supply feed. The snapshot's volts for the inverter would take twice what the
  // amp's tubes draw through it: V1's two (1.1 and 0.6 mA), V2A (1.1) and the follower (1.6) are counted here instead.
  1959: drive({
    inverter: ltp(PLEXI_PARTS.pi, { into: 22e-9, second: 0.1e-6, across: 47e-12 }), node: { others: 4.4e-3, feed: 10e3, filter: 50e-6 },
    coupling: PLEXI_PARTS.piCoupling, leak: PLEXI_PARTS.gridLeak, stopper: PLEXI_PARTS.gridStopper, filter: 50e-6,
    feedback: loop(PLEXI_PARTS.feedback, { presence: wiper(PLEXI_PARTS.presence, 5) }), source: 50e3,
  }),
  // Marshall's 2203 sheet (output stage and PSU, 1988). The rest of the preamp counted as the 1959's: 0.7, 0.3, 1.2 and 1.7 mA.
  jcm800: drive({
    inverter: ltp(JCM800_PARTS.pi, { into: 22e-9, second: 0.1e-6, across: 47e-12 }), node: { others: 3.8e-3, feed: 10e3, filter: 50e-6 },
    coupling: JCM800_PARTS.piCoupling, leak: JCM800_PARTS.gridLeak, stopper: JCM800_PARTS.gridStopper, filter: 50e-6,
    feedback: loop(JCM800_PARTS.feedback, { presence: rheostat(JCM800_PARTS.presence, 5) }),
    source: JCM800_ESTIMATES.stackOut, master: { pot: JCM800_ESTIMATES.masterTrack, taper: JCM800_ESTIMATES.masterTaper, at: 3 },
  }),
  // The revised 1996 drawing: 2.2k stoppers, taken as one a tube like its 475 Ω screen resistors (the snapshot has 1.5k).
  slo100: drive({
    inverter: ltp(SLO_PARTS.pi, { into: 20e-9, second: 0.1e-6, across: 47e-12 }), node: { volts: SLO_PARTS.bPlusPi, feed: 10e3, filter: 40e-6 },
    coupling: SLO_PARTS.piCoupling, leak: SLO_PARTS.gridLeak, stopper: 2.2e3, filter: 50e-6,
    feedback: loop(SLO_PARTS.feedback, { presence: rheostat(SLO_PARTS.presence, 5), depth: Object.freeze({ pot: 1e6, taper: "A", cap: SLO_PARTS.depth.cap, at: 0 }) }),
    source: SLO_ESTIMATES.stackOut, master: { pot: SLO_ESTIMATES.masterTrack, taper: SLO_ESTIMATES.masterTaper, at: 5 },
  }),
  // The drawing (assets/schematics), the later board's parts where it gives two, as Gain Control Lab has them: that lab's tail is this one
  // with what is under it. The graphic EQ's output drives it: its Master is ahead of the EQ, so it is one of the preamp's knobs (preamps.js).
  mark2cplus: drive({
    inverter: ltp({ ...MARK_PARTS.pi, rTail: 22e3 }, { leak: MARK_PARTS.piLeak, leakB: 150e3, into: MARK_PARTS.piCoupling, second: 0.1e-6, plateCap: 120e-12 }),
    node: { volts: MARK_PARTS.bPlus.c, feed: 1e3, filter: 30e-6 },
    coupling: MARK_PARTS.coupling, leak: MARK_PARTS.gridLeak, stopper: MARK_PARTS.gridStopper, filter: MARK_SUPPLY.c2,
    feedback: {
      series: MARK_FEEDBACK.r, shunt: MARK_FEEDBACK.shunt, tap: MARK_FEEDBACK.tapOhm, depth: null,
      presence: Object.freeze({ wiring: "series", pot: MARK_FEEDBACK.presence.value, taper: MARK_FEEDBACK.presence.taper, at: 5 }),
      more: Object.freeze({ ends: MARK_FEEDBACK.fixed / 2, seriesCap: MARK_FEEDBACK.c, shuntCap: MARK_FEEDBACK.shuntCap }),
    },
    source: MARK_PARTS.piSource,
  }),
  // The 1988 sheet; the plates' balance trimmer centred. V1's two and the overdrive's two draw 0.9 mA each: through the
  // sheet's 2.2k the inverter's plates come to 6 % over the 280 V it prints.
  ods124: drive({
    inverter: ltp(ODS_PARTS.pi, { into: ODS_PARTS.piCoupling, second: 0.1e-6 }), node: { others: 3.7e-3, feed: 2.2e3, filter: 20e-6 },
    coupling: ODS_PARTS.powerCoupling, leak: ODS_PARTS.biasFeed, stopper: ODS_PARTS.gridStopper, filter: 20e-6,
    feedback: loop(ODS_PARTS.feedback, { presence: rheostat({ ...ODS_PARTS.presence, pot: ODS_PARTS.presence.track }, 4) }),
    // V1B's plate; on the OD channel, the Ratio's wiper drives it (preamps.js). The Master where the snapshot has it: 8 % of its track.
    source: plateImpedance({ ...ODS_V1B, bPlus: bPlusForPlate(ODS_V1A) }),
    master: { pot: ODS_PARTS.master.track, taper: ODS_PARTS.master.taper, bright: ODS_PARTS.master.bright, at: 10 * inverseTaper(ODS_PARTS.master.taper, 0.08) },
  }),
  // The single-ended Fenders and the Heavyweight: Amp Workbench's.
  "5f1": tweedSingle(),
  "5f2a": tweedSingle(knob(MEG, "B", 6, { high: 470e-12, low: 4.7e-9 })),
  "5f1hw": single({
    feed: 47e3, filter: 33e-6, screens: 33e-6, bypass: 100e-6,
    first: { stopper: 68e3, plate: 100e3, rk: 1.5e3, ck: 22e-6, out: 22e-9 }, volume: knob(MEG, "A30", 3, { bright: 100e-12 }), second: { stopper: 100e3, plate: 100e3, rk: 1.5e3 },
    // The amp has it disconnected. The 5F1's resistor.
    grids: { coupling: 47e-9, leak: 220e3, stopper: 5.6e3 }, feedback: { on: false, series: 22e3 },
  }),
  // The schematic (rev 11, 1999). It says log, no more: 15A, as the JCM800's. No feedback: the lab's goes round the tone stack too.
  axp1: single({
    from: "plates", feed: 10e3, filter: 47e-6, screens: 47e-6, bypass: 100e-6,
    first: { stopper: 68e3, plate: 100e3, rk: 1.5e3, ck: 1e-6, out: 22e-9 }, volume: knob(MEG, "A15", 5),
    second: { stopper: 470e3, bright: 470e-12, leak: 470e3, plate: 100e3, rk: 820, ck: 1e-6 },
    stack: { cap: 270e-12, slope: 100e3, bassCap: 15e-9, middleCap: 15e-9, treble: knob(250e3, "B", 5), bass: knob(MEG, "A15", 5), middle: knob(25e3, "B", 5) },
    grids: { coupling: 22e-9, leak: 2.2e6, stopper: 5.6e3 }, feedback: { added: true, series: 3.3e3, shunt: 100 },
  }),
});

/** The loop's parts in the circuit. Switched off, an amp's own is cut at its winding and they stay; one the lab adds goes out whole: null. */
export const loopOf = ({ feedback }) => (feedback.on || !feedback.added ? feedback : null);
/** The triode ahead of the cathodyne, where it is in the circuit; null where the front end has it. */
export const driverOf = ({ driver, feedback }) => (feedback?.on && driver ? driver : null);
