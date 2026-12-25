/**
 * A push-pull stage's drawing (models/stage-circuit.js): the supply along the top, right to left, over the
 * signal, left to right: a long-tail pair, the power tubes, the transformer and the speaker, with the
 * feedback back along the bottom. The Master is drawn where its wiring puts it (models/masters.js). The two sides are the same, so only the upper one has chips.
 * What has no chip is drawn with its value. The preamp ahead of the inverter isn't: only what it takes from the supply, and a
 * cathodyne's driver while the feedback goes into it.
 * A cathode-biased stage's sides are further apart, for the resistor and the cap between them, and so are those with a
 * Cut between their grids.
 *
 * Volts and currents are readings (blue). An electrode run over one of its ratings glows in its level's
 * colour (`LEVELS` in models/readouts.js), with the percent under the tube: amber alone is taken, by the
 * signal and by what isn't at stock.
 */

import { s, resistorV, resistorH, groundAt, nodeDot, capH, capV, createChips } from "../../../src/lab/ui/schematic-svg.js";
import {
  FEED, OT, TUBE, W, X_CPI, X_CT, X_LEAK, X_NODE_V, X_STOP, X_TAP, X_V1, X_V2, Y_RAIL, createPen, hopping,
} from "./schematic-pen.js";
import { drawSingle, singleHeight } from "./schematic-single.js";

/** The upper side's signal line. */
const Y_A = 228;
/** With the sides close or apart: the lower one's signal line, the middle, the feedback under all, and what the room for a cathode resistor moves. */
const PLACES = Object.freeze({
  close: Object.freeze({ Y_B: 462, Y_MID: 345, Y_FB: 584, X_OUTB: 524, X_SCREENS: 912, CHOKE: Object.freeze({ x0: 962, x1: 1026 }) }),
  apart: Object.freeze({ Y_B: 548, Y_MID: 388, Y_FB: 670, X_OUTB: 500, X_SCREENS: 948, CHOKE: Object.freeze({ x0: 992, x1: 1056 }) }),
});
const placesOf = ({ cathode, cut }) => PLACES[cathode || cut ? "apart" : "close"];
/** Under the feedback's own parts, or under the lower tube without any. */
const heightOf = (layout) => (layout.feedback ? placesOf(layout).Y_FB + 106 : 690);
/** The inverter's node: its cap, and what goes on to the preamp. */
const X_NODE = 440;
const X_IN = 22, X_POT = 74, X_CIN = 146, X_GA = 192;
const PI = Object.freeze({ xa: 250, xb: 360, y: 335, r: 28, plateA: Y_A, plateB: 266, k: 384, t: 446 });
const X_GB = 418, X_C2 = 470, X_ACROSS = 440;
/** A cathodyne: its triode, its grid's node, its cathode's and the junction under its bias resistor. */
const SPLIT = Object.freeze({ x: 330, grid: 240, k: 392, j: 466 });
/** The driver ahead of it: its triode, the junction under its cathode's resistor, a true master after it, the inverter's input cap, and the feedback's way up. */
const DRIVER = Object.freeze({ x: 96, ck: 56, j: 466, pot: 160, y0: 262, y1: 330, wiper: 198, cap: 214, fb: 180 });
const X_CUT = 602;
/** The cathodes' own resistor and cap, and their chips. */
const BIAS = Object.freeze({ xr: 832, xc: 903, y0: 352, y1: 426, chips: 478 });
/** A rheostat in the feedback's own line: a Depth, or a Presence wired that way. */
const IN_LINE = Object.freeze({ x0: 966, x1: 1042 });
/** Where the feedback has more in it: the resistors after its own and before it, the tail's end between, and the cap across the shunt. */
const ENDS = Object.freeze([[484, 530], [866, 912]]), X_TAIL = 548, X_SHUNT_C = 400;
/** The cap across the second plate's resistor. */
const X_PLATE_C = 322;
const X_PRES = 228;

/** The grids' own Masters: the dual gang's wipers and the resistor that keeps a lifted one biased, the cross-line pot. */
const X_GANG = 650, X_SAFETY = 690, X_CROSS = 690;

/**
 * @param {SVGGElement} g
 * @param {(g: SVGGElement, id: string, x: number, y: number, name: string, describe: string) => SVGGElement} addChip
 * @param {{ inverter: "ltp" | "cathodyne", cathode: boolean, cut: boolean, feedback: "on" | "open" | null, driver: boolean, two: boolean, stopper: boolean, choke: boolean,
 *           suppressor: boolean, resistive: boolean, wiring: string, presence: "rheostat" | "wiper" | "series" | null, preamp: boolean, beside: boolean }} layout  `cathode` the power
 *           tubes' bias, `feedback` open where it is switched off, `driver` a cathodyne's own in the circuit, `wiring` the Master's, `preamp` and `beside` whether the rest of the preamp takes from the inverter's node, from the screens'
 * @param {Object<string, string>} values  what is drawn with its value; a part an amp lacks has none
 */
function draw(g, addChip, layout, values) {
  const { inverter, cathode, cut, feedback, driver, two, stopper, choke, suppressor, resistive, wiring, presence: presenceWiring, preamp, beside } = layout;
  const { Y_B, Y_MID, Y_FB, X_OUTB, X_SCREENS, CHOKE } = placesOf(layout), split = inverter === "cathodyne";
  const Y_TUBE = { a: Y_A - TUBE.grid, b: Y_B + TUBE.grid }, Y_PLATE = { a: 162, b: Y_B + 66 };
  const OUT = { y0: Y_MID - 70, y1: Y_MID + 70 }, xg = split ? SPLIT.grid : X_GA;
  const { chip, wire, part, text, label, reading, drop, across, railCap, terminal, rectifier, screenFeed, preampFeed, toPreamp, turned, wiper, triode, pentode, output, fromTap, done } = createPen(g, addChip, 2);

  // --- The supply ------------------------------------------------------------------------
  rectifier(CHOKE.x1);
  railCap(X_V1);
  chip("CRES", X_V1 + 66, 122, "RESERVOIR");
  screenFeed(CHOKE, choke);
  wire(`M ${CHOKE.x0} ${Y_RAIL} L ${FEED.x1} ${Y_RAIL}`);
  preampFeed("INVERTER CAP", X_NODE);
  if (preamp) toPreamp("preamp", X_NODE);
  if (beside) toPreamp("beside", X_V2);
  wire(`M ${FEED.x0} ${Y_RAIL} L ${driver ? DRIVER.x : split ? SPLIT.x : PI.xa} ${Y_RAIL}`);
  if (driver) nodeDot(g, SPLIT.x, Y_RAIL);
  reading("supply", X_CT + 6, Y_RAIL - 9);
  reading("screens", X_SCREENS + 6, Y_RAIL - 9);
  reading("inverter", X_NODE_V, Y_RAIL - 9, "middle");

  // --- In, and a Master ahead of the inverter -------------------------------------------------
  const { xb, y: yT, r: rT } = PI, xa = split ? SPLIT.x : PI.xa, xk = (xa + xb) / 2, ahead = wiring === "own" || wiring === "true", POT = { y0: 300, y1: 372 }, yIn = ahead && !driver ? POT.y0 - 8 : yT;
  /** A pot ahead of the inverter: its track down `x`, its name under it, its wiper's lead by `path`. */
  const master = (x, y0, y1, path) => {
    part(resistorV(x, y0, y1, 5), true);
    wire(`M ${x} ${y1} L ${x} ${y1 + 14}`);
    groundAt(g, x, y1 + 24);
    label(x, y1 + 52, "MASTER", "middle");
    label(x, y1 + 67, values.master, "middle");
    turned("master", wiper(x, y0, y1, true, path, true));
  };
  text("lbl-term", X_IN - 8, yIn - 16, "IN");
  terminal(X_IN, yIn, "amber");
  if (driver) {
    // Its triode as the inverter's, the feedback under its cathode's resistor and cap.
    const { x, ck, j, pot, y0, y1, wiper: xw, cap, fb } = DRIVER, yK = SPLIT.k;
    wire(`M ${X_IN + 5} ${yT} L ${x - rT} ${yT}`, true);
    triode(x, yT, rT, -1);
    label(x - 14, yT + 46, values.triode, "end");
    label(x + 14, j + 24, "DRIVER");
    drop(x, Y_RAIL, Y_A, 104, 164);
    label(x - 14, 138, values.driverPlate, "end");
    wire(`M ${x} ${Y_A} L ${x} ${yT - rT}`, true);
    nodeDot(g, x, Y_A, true);
    reading("driver", x - 8, Y_A + 4, "end");
    drop(x, yT + rT, j, yK + 12, j - 14);
    label(x + 14, (yK + j) / 2 + 3, values.driverRk);
    wire(`M ${x} ${yK} L ${ck} ${yK} M ${ck} ${j} L ${x} ${j}`);
    across(ck, yK, j);
    label(ck - 18, (yK + j) / 2 + 4, values.driverCk, "end");
    for (const y of [yK, j]) nodeDot(g, x, y);
    drop(x, j, j + 90, j + 16, j + 76);
    label(x - 14, j + 50, values.shunt, "end");
    groundAt(g, x, j + 100);
    wire(`M ${x} ${j} L ${fb} ${j} L ${fb} ${Y_FB}`);
    if (ahead) {
      // A cap keeps the plate's volts off the pot.
      wire(`M ${x} ${Y_A} L 123 ${Y_A} M 133 ${Y_A} L ${pot} ${Y_A} L ${pot} ${y0}`, true);
      capH(g, 128, Y_A, true);
      label(128, Y_A - 20, values.blocking, "middle");
      master(pot, y0, y1, (y) => `L ${xw} ${y} L ${xw} ${yT} L ${cap - 5} ${yT}`);
    } else wire(`M ${x} ${Y_A} L ${pot} ${Y_A} L ${pot} ${yT} L ${cap - 5} ${yT}`, true);
    if (wiring === "level") {
      label(X_IN - 8, j + 134, "LAB LEVEL");
      label(X_IN - 8, j + 149, "not in the circuit");
    }
  } else if (ahead) {
    wire(`M ${X_IN + 5} ${yIn} L ${X_POT} ${yIn} L ${X_POT} ${POT.y0}`, true);
    master(X_POT, POT.y0, POT.y1, (y) => `L 112 ${y} L 112 ${yT} L ${X_CIN - 5} ${yT}`);
    if (values.bright) {
      // From the pot's top to its wiper, clear of the arrow at full.
      const y = yIn - 28;
      nodeDot(g, X_POT, yIn, true);
      nodeDot(g, 112, yT, true);
      wire(`M ${X_POT} ${yIn} L ${X_POT} ${y} L 88 ${y} M 98 ${y} L 112 ${y} L 112 ${yT}`, true);
      capH(g, 93, y, true);
      label(93, y - 20, values.bright, "middle");
    }
  } else {
    wire(`M ${X_IN + 5} ${yIn} L ${X_CIN - 5} ${yT}`, true);
    if (wiring === "level") {
      label(X_IN - 8, yT + 34, "LAB LEVEL");
      label(X_IN - 8, yT + 49, "not in the circuit");
    }
  }

  // --- The phase inverter ----------------------------------------------------------------------
  const xIn = driver ? DRIVER.cap : X_CIN;
  capH(g, xIn, yT, true);
  label(xIn, driver ? yT + 29 : yT - 20, values.into, "middle");
  wire(`M ${xIn + 5} ${yT} L ${xa - rT} ${yT}`, true);
  nodeDot(g, xg, yT, true);
  triode(xa, yT, rT, -1);
  if (split) {
    // One triode, an output from its plate and one from its cathode, its grid's leak to the junction under its bias resistor.
    const { k: yK, j: yJ } = SPLIT;
    label(xa + rT + 10, yT + 4, values.triode);
    label(xa - 16, yJ + 24, "PHASE INVERTER", "end");
    drop(xa, Y_RAIL, Y_A, 104, 164);
    label(xa - 14, 138, values.plateA, "end");
    wire(`M ${xa} ${Y_A} L ${xa} ${yT - rT} M ${xa} ${yT + rT} L ${xa} ${yK}`, true);
    for (const y of [Y_A, yK]) nodeDot(g, xa, y, true);
    reading("outA", xa - 8, Y_A + 4, "end");
    reading("outB", xa - 8, yK + 4, "end");
    drop(xa, yK, yJ, yK + 12, yJ - 14);
    label(xa + 14, (yK + yJ) / 2 + 3, values.rk);
    drop(xg, yT, yJ, yT + 36, yT + 92);
    label(xg - 13, yT + 68, values.leak, "end");
    wire(`M ${xg} ${yJ} L ${xa} ${yJ}`);
    nodeDot(g, xa, yJ);
    drop(xa, yJ, yJ + 90, yJ + 16, yJ + 76);
    label(xa + 14, yJ + 50, values.tail);
    groundAt(g, xa, yJ + 100);
  } else {
    const { k: yK, t: yTail } = PI;
    triode(xb, yT, rT, 1);
    label(xk, yT + 4, values.triode, "middle");
    label(xk - 16, yTail + 24, "PHASE INVERTER", "end");
    // Plates: each to the node through its own resistor.
    drop(xa, Y_RAIL, PI.plateA, 104, 164);
    drop(xb, Y_RAIL, PI.plateB, 104, 164);
    nodeDot(g, xb, Y_RAIL);
    label(xa - 14, 138, values.plateA, "end");
    label(xb + 14, 138, values.plateB);
    if (values.plateCap) {
      nodeDot(g, X_PLATE_C, Y_RAIL);
      across(X_PLATE_C, Y_RAIL, 190, 134);
      wire(`M ${X_PLATE_C} 190 L ${xb} 190`);
      nodeDot(g, xb, 190);
      label(X_PLATE_C - 20, 138, values.plateCap, "end");
    }
    wire(`M ${xa} ${PI.plateA} L ${xa} ${yT - rT} M ${xb} ${PI.plateB} L ${xb} ${yT - rT}`, true);
    nodeDot(g, xa, PI.plateA, true);
    nodeDot(g, xb, PI.plateB, true);
    reading("outA", xa - 8, PI.plateA + 4, "end");
    reading("outB", xb - 8, PI.plateB + 4, "end");
    // Cathodes, and what they share down to the feedback.
    wire(`M ${xa} ${yT + rT} L ${xa} ${yK} L ${xb} ${yK} L ${xb} ${yT + rT}`);
    nodeDot(g, xk, yK);
    drop(xk, yK, yTail, yK + 8, yTail - 8);
    label(xk + 14, (yK + yTail) / 2 + 4, values.rk);
    nodeDot(g, xk, yTail);
    if (values.end) {
      // Past the second grid's cap, to the far side of the last resistor in the feedback's line.
      const y = Y_FB - 34;
      drop(xk, yTail, y, yTail + 24, yTail + 84);
      wire(`${hopping(y, xk, X_TAIL, [X_C2])} L ${X_TAIL} ${Y_FB}`);
      nodeDot(g, X_TAIL, Y_FB);
    } else drop(xk, yTail, feedback ? Y_FB : yTail + 104, yTail + 34, yTail + 94);
    label(xk + 14, yTail + (values.end ? 58 : 68), values.tail);
    // The grids' leaks to the tail's top; the second grid's cap to the feedback, or to ground without any.
    for (const x of [X_GA, X_GB]) drop(x, yT, yTail, yT + 28, yT + 84);
    wire(`M ${X_GA} ${yTail} L ${X_GB} ${yTail}`);
    label(X_GA - 13, yT + 60, values.leak, "end");
    label(X_GB - 13, yT + 60, values.leakB, "end");
    wire(`M ${xb + rT} ${yT} L ${X_C2} ${yT}`);
    nodeDot(g, X_GB, yT);
    across(X_C2, yT, feedback ? Y_FB : 524, 500);
    label(X_C2 - 20, 504, values.second, "end");
    if (!feedback) {
      groundAt(g, xk, yTail + 114);
      groundAt(g, X_C2, 534);
    }
  }

  // --- Out of the inverter, into the power grids ---------------------------------------------------
  wire(hopping(Y_A, xa, X_CPI - 5, split ? [] : [xb]), true);
  const [xOut, yOut] = split ? [xa, SPLIT.k] : [xb, PI.plateB];
  wire(`M ${xOut} ${yOut} L ${X_OUTB} ${yOut} L ${X_OUTB} ${Y_B} L ${X_CPI - 5} ${Y_B}`, true);
  if (values.across) {
    nodeDot(g, X_ACROSS, Y_A, true);
    nodeDot(g, X_ACROSS, PI.plateB, true);
    across(X_ACROSS, Y_A, PI.plateB);
    label(X_ACROSS + 18, (Y_A + PI.plateB) / 2 + 4, values.across);
  }
  for (const y of [Y_A, Y_B]) {
    capH(g, X_CPI, y, true);
    wire(`M ${X_CPI + 5} ${y} L ${wiring === "dual" ? X_LEAK : X_STOP[0]} ${y} M ${X_STOP[1]} ${y} L ${TUBE.x - TUBE.r} ${y}`, true);
    part(resistorH(X_STOP[0], X_STOP[1], y, 4), true);
    if (wiring !== "dual") nodeDot(g, X_LEAK, y, true);
  }
  // Each grid's leak, or a gang of the Master in its place.
  drop(X_LEAK, Y_A, Y_MID, 252, 312, wiring === "dual");
  drop(X_LEAK, Y_MID, Y_B, Y_B - 84, Y_B - 24, wiring === "dual");
  if (wiring === "dual") {
    for (const [y, r0, r1, at] of [[Y_A, 252, 312, 246], [Y_B, Y_B - 24, Y_B - 84, Y_B - 18]]) {
      turned("master", wiper(X_LEAK, r0, r1, true, (w) => `L ${X_GANG} ${w} L ${X_GANG} ${y} L ${X_STOP[0]} ${y}`, true));
      nodeDot(g, X_GANG, at, true);
      const [top, end] = at < Y_MID ? [272, 326] : [Y_B - 98, Y_B - 44];
      wire(`M ${X_GANG} ${at} L ${X_SAFETY} ${at} L ${X_SAFETY} ${at < Y_MID ? top : end} M ${X_SAFETY} ${at < Y_MID ? end : top} L ${X_SAFETY} ${Y_MID}`);
      part(resistorV(X_SAFETY, top, end, 4));
      label(X_SAFETY + 13, (top + end) / 2 + 4, values.safety);
    }
    nodeDot(g, X_SAFETY, Y_MID);
    wire(`M ${X_LEAK} ${Y_MID} L ${X_SAFETY} ${Y_MID}`);
    const xName = (cut ? X_CUT : X_LEAK) - 14;
    label(xName, 268, "MASTER", "end");
    label(xName, 283, values.master, "end");
    label(xName, 298, "dual", "end");
  } else if (wiring === "cross") {
    const x = X_CROSS, y0 = Y_MID - 45, y1 = Y_MID + 45;
    for (const y of [Y_A, Y_B]) nodeDot(g, x - 50, y, true);
    wire(`M ${x - 50} ${Y_A} L ${x - 50} 262 L ${x} 262 L ${x} ${y0} M ${x} ${y1} L ${x} ${Y_B - 34} L ${x - 50} ${Y_B - 34} L ${x - 50} ${Y_B}`);
    part(resistorV(x, y0, y1, 6));
    // A rheostat: what is in the circuit is above the wiper, none of it with the knob down.
    turned("master", wiper(x, y1, y0, true, (y) => `L ${x + 28} ${y} L ${x + 28} ${y1 + 12} L ${x} ${y1 + 12}`));
    nodeDot(g, x, y1 + 12);
    label(x + 34, Y_MID - 5, "MASTER");
    label(x + 34, Y_MID + 10, values.master);
  }
  nodeDot(g, X_LEAK, Y_MID);
  if (cathode) {
    const x = X_LEAK + 22;
    wire(`M ${X_LEAK} ${Y_MID} L ${x} ${Y_MID} L ${x} ${Y_MID + 10}`);
    if (wiring === "dual") nodeDot(g, x, Y_MID);
    groundAt(g, x, Y_MID + 20);
  } else if (cut) {
    // The Cut has the leaks' left: under the middle, then.
    const x = X_LEAK + 28;
    wire(`M ${X_LEAK} ${Y_MID} L ${x} ${Y_MID} L ${x} ${Y_MID + 12}`);
    if (wiring === "dual") nodeDot(g, x, Y_MID);
    terminal(x, Y_MID + 17, "steel");
    label(X_LEAK + 9, Y_MID + 44, "BIAS");
    reading("bias", X_LEAK + 9, Y_MID + 59);
  } else {
    wire(`M ${X_LEAK} ${Y_MID} L ${X_LEAK - 22} ${Y_MID}`);
    terminal(X_LEAK - 27, Y_MID, "steel");
    label(X_LEAK - 40, Y_MID - 5, "BIAS", "end");
    reading("bias", X_LEAK - 40, Y_MID + 10, "end");
  }
  if (cut) {
    // From one side's grids to the other's: a cap and a rheostat. What is in the circuit is above the wiper, all of it with the knob down.
    const x = X_CUT, yc = Y_MID - 52, y0 = Y_MID - 30, y1 = Y_MID + 40;
    for (const y of [Y_A, Y_B]) nodeDot(g, x, y, true);
    wire(`M ${x} ${Y_A} L ${x} ${yc - 5} M ${x} ${yc + 5} L ${x} ${y0} M ${x} ${y1} L ${x} ${Y_B}`);
    capV(g, x, yc);
    label(x - 20, yc + 4, values.cutCap, "end");
    part(resistorV(x, y0, y1, 5));
    turned("cut", wiper(x, y1, y0, false, (y) => `L ${x - 28} ${y} L ${x - 28} ${y1 + 12} L ${x} ${y1 + 12}`));
    nodeDot(g, x, y1 + 12);
    label(x - 36, Y_MID + 1, "CUT", "end");
    label(x - 36, Y_MID + 16, values.cut, "end");
  }
  chip("CPI", X_CPI, 192, "COUPLING");
  if (wiring !== "dual") chip("RGL", cut ? X_CUT - 50 : X_LEAK - 52, 292, "GRID LEAK");
  chip("RGS", (X_STOP[0] + X_STOP[1]) / 2 - 2, 192, "STOPPER");
  if (!cathode) chip("IDLE", cut ? X_CUT - 50 : X_LEAK - 52, cut ? 480 : 404, "IDLE, EACH");
  reading("drive", X_LEAK + 4, Y_B + 28);
  label(X_LEAK + 4, Y_B + 43, "for full power");

  // --- The power tubes ------------------------------------------------------------------------------
  const { x, r } = TUBE;
  pentode(Y_TUBE.a, 1, { suppressor, two });
  pentode(Y_TUBE.b, -1, { suppressor, two });
  if (cathode) {
    const { xr, xc, y0, y1, chips } = BIAS;
    wire(`M ${x} ${Y_TUBE.a + r} L ${x} ${Y_TUBE.b - r} M ${x} ${y0} L ${xc} ${y0}`);
    for (const at of [x, xr]) nodeDot(g, at, y0);
    drop(xr, y0, y1, y0 + 12, y1 - 6);
    across(xc, y0, y1);
    for (const at of [xr, xc]) groundAt(g, at, y1 + 10);
    reading("cathode", x + 8, y0 - 7);
    chip("RK", xr, chips, "CATHODE R");
    chip("CK", xc, chips, "BYPASS");
  } else {
    wire(`M ${x} ${Y_TUBE.a + r} L ${x} ${Y_TUBE.b - r} M ${x} ${Y_MID} L ${x + 34} ${Y_MID} L ${x + 34} ${Y_MID + 12}`);
    nodeDot(g, x, Y_MID);
    groundAt(g, x + 34, Y_MID + 22);
  }
  // Screens.
  for (const y of [Y_TUBE.a, Y_TUBE.b]) {
    if (stopper) {
      wire(`M ${x + r} ${y} L ${x + r + 18} ${y} M ${x + r + 72} ${y} L ${X_SCREENS} ${y}`);
      part(resistorH(x + r + 18, x + r + 72, y, 4));
    } else wire(`M ${x + r} ${y} L ${X_SCREENS} ${y}`);
  }
  nodeDot(g, X_SCREENS, Y_RAIL);
  nodeDot(g, X_SCREENS, Y_TUBE.a);
  wire(`M ${X_SCREENS} ${Y_RAIL} L ${X_SCREENS} ${Y_TUBE.b}`);
  chip("RSG", X_SCREENS + 62, 228, "SCREEN R");
  chip("TUBE", X_SCREENS + 62, Y_MID - 27, "POWER TUBES");
  chip("COUNT", X_SCREENS + 62, Y_MID + 33, "PER SIDE");
  chip("BIAS", X_SCREENS + 62, Y_MID + 93, "BIAS");
  // Plates to the transformer, the supply to its centre tap.
  wire(`M ${x} ${Y_TUBE.a - r} L ${x} ${Y_PLATE.a} ${hopping(Y_PLATE.a, x, OT.x, [X_SCREENS, X_CT]).replace("M", "L")} L ${OT.x} ${OUT.y0}`, true);
  wire(`M ${x} ${Y_TUBE.b + r} L ${x} ${Y_PLATE.b} L ${OT.x} ${Y_PLATE.b} L ${OT.x} ${OUT.y1}`, true);
  nodeDot(g, X_CT, Y_RAIL);
  wire(`M ${X_CT} ${Y_RAIL} L ${X_CT} ${Y_MID} L ${OT.x} ${Y_MID}`);
  reading("plate", x + 14, Y_PLATE.a - 8);

  // --- The transformer and the speaker ---------------------------------------------------------------
  output(OUT.y0, OUT.y1, true, resistive);

  // --- The feedback, from its own tap ------------------------------------------------------------------
  if (feedback) {
    const yTap = OUT.y0 + 5 * (OUT.y1 - OUT.y0) / 8, inLine = values.depth ? "depth" : presenceWiring === "series" ? "presence" : null;
    // From the tap leftwards, around what is in its line.
    const breaks = [...(inLine ? [[IN_LINE.x0, IN_LINE.x1]] : []), ...(values.end ? [ENDS[1]] : []), X_STOP, ...(values.end ? [ENDS[0]] : [])];
    nodeDot(g, OT.x2, yTap);
    wire(`M ${OT.x2} ${yTap} L ${X_TAP} ${yTap} M ${X_TAP} ${Y_FB} ${breaks.map(([x0, x1]) => `L ${x1} ${Y_FB} M ${x0} ${Y_FB}`).join(" ")} L ${driver ? DRIVER.fb : presenceWiring === "rheostat" ? X_PRES : xk} ${Y_FB}`);
    fromTap(yTap, Y_FB, feedback === "open");
    label(X_TAP + 7, yTap + 30, values.feedbackTap);
    part(resistorH(X_STOP[0], X_STOP[1], Y_FB, 4));
    chip("RFB", (X_STOP[0] + X_STOP[1]) / 2, Y_FB + 44, "FEEDBACK");
    reading("feedback", X_STOP[1] + (values.seriesCap ? 26 : 14), Y_FB - (values.end ? 16 : 10));
    if (values.end) for (const [x0, x1] of ENDS) { part(resistorH(x0, x1, Y_FB, 4)); label((x0 + x1) / 2, Y_FB + 21, values.end, "middle"); }
    if (values.seriesCap) {
      const [x0, x1] = [X_STOP[0] - 14, X_STOP[1] + 14], mid = (x0 + x1) / 2, y = Y_FB - 26;
      for (const at of [x0, x1]) nodeDot(g, at, Y_FB);
      wire(`M ${x0} ${Y_FB} L ${x0} ${y} L ${mid - 5} ${y} M ${mid + 5} ${y} L ${x1} ${y} L ${x1} ${Y_FB}`);
      capH(g, mid, y);
      label(mid, y - 16, values.seriesCap, "middle");
    }
    if (values.shuntCap) {
      nodeDot(g, X_SHUNT_C, Y_FB);
      across(X_SHUNT_C, Y_FB, Y_FB + 64, Y_FB + 33);
      groundAt(g, X_SHUNT_C, Y_FB + 74);
      label(X_SHUNT_C + 20, Y_FB + 37, values.shuntCap);
    }
    if (!split) {
      for (const at of [xk, X_C2]) nodeDot(g, at, Y_FB);
      drop(xk, Y_FB, Y_FB + 64, Y_FB + 10, Y_FB + 56);
      groundAt(g, xk, Y_FB + 74);
    }
    if (inLine) {
      // A rheostat, the Depth's with a cap across it: what is in the circuit is left of the wiper, none of it with the knob down.
      const { x0, x1 } = IN_LINE, mid = (x0 + x1) / 2, yCap = Y_FB - 28, yLead = Y_FB + 28;
      part(resistorH(x0, x1, Y_FB, 6));
      nodeDot(g, x1 + 12, Y_FB);
      if (inLine === "depth") {
        nodeDot(g, x0 - 12, Y_FB);
        wire(`M ${x0 - 12} ${Y_FB} L ${x0 - 12} ${yCap} L ${mid - 5} ${yCap} M ${mid + 5} ${yCap} L ${x1 + 12} ${yCap} L ${x1 + 12} ${yLead}`);
        capH(g, mid, yCap);
        label(x1 + 20, yCap + 4, values.depthCap);
      } else wire(`M ${x1 + 12} ${Y_FB} L ${x1 + 12} ${yLead}`);
      label(mid, yLead + 18, inLine.toUpperCase(), "middle");
      label(mid, yLead + 33, values[inLine], "middle");
      const arrow = s("path", { class: "wiper" }, g), lead = wire("");
      turned(inLine, (share) => {
        const at = x0 + share * (x1 - x0);
        arrow.setAttribute("d", `M ${at} ${Y_FB + 8} L ${at - 6} ${Y_FB + 19} L ${at + 6} ${Y_FB + 19} Z`);
        lead.setAttribute("d", `M ${at} ${Y_FB + 19} L ${at} ${yLead} L ${x1 + 12} ${yLead}`);
      });
    }
    const xp = X_PRES;
    if (!presenceWiring || presenceWiring === "series") { if (!split) label(xk + 14, Y_FB + 37, values.shunt); }
    else if (presenceWiring === "rheostat") {
      // A cap and a rheostat across the shunt.
      const y0 = Y_FB + 30, y1 = Y_FB + 78;
      label(xk + 14, Y_FB + 37, values.shunt);
      across(xp, Y_FB, y0, Y_FB + 15);
      label(xp - 20, Y_FB + 19, values.presenceCap, "end");
      part(resistorV(xp, y0, y1, 4));
      wire(`M ${xp} ${y1} L ${xp} ${y1 + 4}`);
      groundAt(g, xp, y1 + 14);
      label(xp - 38, y0 + 22, "PRESENCE", "end");
      label(xp - 38, y0 + 37, values.presence, "end");
      turned("presence", wiper(xp, y0, y1, false, (y) => `L ${xp - 28} ${y} L ${xp - 28} ${y1 + 4} L ${xp} ${y1 + 4}`));
    } else {
      // The shunt is the pot, a cap from its wiper to ground.
      label(xk + 14, Y_FB + 29, "PRESENCE");
      label(xk + 14, Y_FB + 44, values.presence);
      across(xp, Y_FB + 33, Y_FB + 64, Y_FB + 48);
      groundAt(g, xp, Y_FB + 74);
      label(xp - 20, Y_FB + 52, values.presenceCap, "end");
      turned("presence", wiper(xk, Y_FB + 10, Y_FB + 56, false, (y) => `L ${xk - 32} ${y} L ${xk - 32} ${Y_FB + 33} L ${xp} ${Y_FB + 33}`));
    }
  }

  return done(Y_TUBE.a);
}

/**
 * @param {HTMLElement} host
 * @param {{ onChip: (id: string, chip: SVGGElement) => void, label: string }} o
 */
export function createSchematic(host, { onChip, label }) {
  const svg = s("svg", { class: "schematic", role: "group", "aria-label": label });
  host.prepend(svg);
  host.style.setProperty("--schem-w", String(W));
  const { chip, setChip, map: chips } = createChips(onChip);
  let drawnKey = "", drawing = null;

  return {
    /** @param {Object} view  `layout` and `values` as `draw`'s, redrawn only when they change; `labels` by chip id; the rest as its `render` */
    render(view) {
      const key = JSON.stringify([view.layout, view.values]);
      if (key !== drawnKey) {
        drawnKey = key;
        svg.replaceChildren();
        chips.clear();
        const { single } = view.layout;
        svg.setAttribute("viewBox", `0 0 ${W} ${(single ? singleHeight : heightOf)(view.layout)}`);
        drawing = (single ? drawSingle : draw)(s("g", {}, svg), chip, view.layout, view.values);
      }
      drawing.render(view);
      for (const [id, l] of Object.entries(view.labels)) setChip(id, l.text, l.modified);
    },
    load: (over) => drawing?.load(over),
    setExpanded(id, on) { chips.get(id)?.grp.setAttribute("aria-expanded", String(on)); },
    chip: (id) => chips.get(id)?.grp ?? null,
  };
}
