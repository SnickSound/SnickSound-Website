/**
 * A push-pull stage's drawing (models/stage-circuit.js): the supply along the top, right to left, over the
 * signal, left to right: a long-tail pair, the power tubes, the transformer and the speaker, with the
 * feedback back along the bottom. The Master is drawn where its wiring puts it (models/masters.js). The two sides are the same, so only the upper one has chips.
 * What has no chip is drawn with its value.
 *
 * Volts and currents are readings (blue). An electrode run over one of its ratings glows in its level's
 * colour (`LEVELS` in models/readouts.js), with the percent under the tube: amber alone is taken, by the
 * signal and by what isn't at stock.
 */

import { s, resistorV, resistorH, groundAt, nodeDot, capH, capV, arrowPath, createChips } from "../../../src/lab/ui/schematic-svg.js";
import { partOf } from "../models/parts.js";

/** The presets this drawing fits. */
export const DRAWN = Object.freeze(["jcm800", "1959", "5f6a", "ab763", "slo100", "ods124"]);

const W = 1340, H = 690;
const Y_RAIL = 82, Y_RAIL_CAP = 110, Y_RAIL_GND = 148;
/** The signal lines of the two sides, the bias between them, and the feedback under all. */
const Y_A = 228, Y_B = 462, Y_MID = 345, Y_FB = 584;
const X_IN = 22, X_POT = 74, X_CIN = 146, X_GA = 192;
const PI = Object.freeze({ xa: 250, xb: 360, y: 335, r: 28, plateA: Y_A, plateB: 266, k: 384, t: 446 });
const X_GB = 418, X_C2 = 470, X_ACROSS = 440, X_OUTB = 524;
const X_CPI = 566, X_LEAK = 622, X_STOP = Object.freeze([654, 706]);
const TUBE = Object.freeze({ x: 790, r: 38, grid: 13 });
const Y_TUBE = Object.freeze({ a: Y_A - TUBE.grid, b: Y_B + TUBE.grid });
const Y_PLATE = Object.freeze({ a: 162, b: 528 });
const X_SCREENS = 912, X_CT = 1072;
const OT = Object.freeze({ x: 1112, x2: 1156, y0: 275, y1: 415 });
const DEPTH = Object.freeze({ x0: 966, x1: 1042 });
const X_PRES = 228, X_TAP = 1192, X_SPK = 1268, X_V1 = 1160, X_DIODE = 1262;
const CHOKE = Object.freeze({ x0: 962, x1: 1026 }), X_V2 = 752, FEED = Object.freeze({ x0: 640, x1: 704 }), X_BP = 560;
const HOP = 6;

/** The grids' own Masters: the dual gang's wipers and the resistor that keeps a lifted one biased, the cross-line pot. */
const X_GANG = 650, X_SAFETY = 690, X_CROSS = 690;

/** A wire along `y` from `x0` to `x1`, over each crossing in `over`. */
const hopping = (y, x0, x1, over) => `M ${x0} ${y} ${over.map((x) => `L ${x - HOP} ${y} a ${HOP} ${HOP} 0 0 1 ${2 * HOP} 0`).join(" ")} L ${x1} ${y}`;
/** A winding's turns down `x`, bulging to `side` (1 right, −1 left). */
function winding(x, y0, y1, turns, side) {
  const h = (y1 - y0) / turns;
  return `M ${x} ${y0} ${Array.from({ length: turns }, () => `a ${h / 2} ${h / 2} 0 0 ${side > 0 ? 1 : 0} 0 ${h}`).join(" ")}`;
}

/**
 * @param {SVGGElement} g
 * @param {(g: SVGGElement, id: string, x: number, y: number, name: string, describe: string) => SVGGElement} addChip
 * @param {{ two: boolean, stopper: boolean, choke: boolean, suppressor: boolean, wiring: string, presence: "rheostat" | "wiper" | null }} layout  `wiring` the Master's
 * @param {Object<string, string>} values  what is drawn with its value; a part an amp lacks has none
 */
function draw(g, addChip, { two, stopper, choke, suppressor, wiring, presence: presenceWiring }, values) {
  const chip = (id, x, y, name) => addChip(g, id, x, y, name, partOf(id).name);
  const wire = (d, signal = false) => s("path", { class: signal ? "wire signal" : "wire", d }, g);
  const part = (d, signal = false, parent = g) => s("path", { class: signal ? "part signal" : "part", d }, parent);
  const text = (cls, x, y, content, anchor = "start") => {
    const t = s("text", { class: cls, x, y, "text-anchor": anchor }, g);
    t.textContent = content;
    return t;
  };
  const label = (x, y, content, anchor) => text("lbl", x, y, content, anchor);
  const readings = {};
  const reading = (id, x, y, anchor) => { readings[id] = text("lbl lbl-reading", x, y, "", anchor); };
  /** A vertical resistor on a wire from `y0` to `y1`. */
  const drop = (x, y0, y1, r0, r1, signal = false) => {
    wire(`M ${x} ${y0} L ${x} ${r0} M ${x} ${r1} L ${x} ${y1}`, signal);
    part(resistorV(x, r0, r1, 4), signal);
  };
  /** A cap from a line at `y0` to one at `y1`. */
  const across = (x, y0, y1, at = (y0 + y1) / 2) => {
    wire(`M ${x} ${y0} L ${x} ${at - 5} M ${x} ${at + 5} L ${x} ${y1}`);
    capV(g, x, at);
  };

  // --- The supply ------------------------------------------------------------------------
  text("lbl-term", W - 4, Y_RAIL - 12, "AC", "end");
  s("circle", { cx: 1320, cy: Y_RAIL, r: 5, fill: "none", stroke: "var(--steel)", "stroke-width": 2 }, g);
  wire(`M 1315 ${Y_RAIL} L ${X_DIODE + 9} ${Y_RAIL} M ${X_DIODE - 9} ${Y_RAIL} L ${CHOKE.x1} ${Y_RAIL}`);
  part(`M ${X_DIODE + 9} ${Y_RAIL - 9} L ${X_DIODE + 9} ${Y_RAIL + 9} L ${X_DIODE - 9} ${Y_RAIL} Z M ${X_DIODE - 9} ${Y_RAIL - 9} L ${X_DIODE - 9} ${Y_RAIL + 9}`);
  chip("RECT", X_DIODE, 44, "RECTIFIER");
  chip("BPLUS", X_V1, 44, "B+ AT IDLE");
  const railCap = (x) => { nodeDot(g, x, Y_RAIL); across(x, Y_RAIL, Y_RAIL_GND - 10, Y_RAIL_CAP); groundAt(g, x, Y_RAIL_GND); };
  railCap(X_V1);
  chip("CRES", X_V1 + 66, 122, "RESERVOIR");
  if (choke) part(`M ${CHOKE.x0} ${Y_RAIL} ${Array.from({ length: 4 }, () => "a 8 8 0 0 1 16 0").join(" ")}`);
  else part(resistorH(CHOKE.x0, CHOKE.x1, Y_RAIL));
  chip("LCH", (CHOKE.x0 + CHOKE.x1) / 2, 44, choke ? "CHOKE" : "RESISTOR");
  wire(`M ${CHOKE.x0} ${Y_RAIL} L ${FEED.x1} ${Y_RAIL}`);
  railCap(X_V2);
  label(X_V2 - 20, Y_RAIL_CAP + 4, values.screenCap, "end");
  part(resistorH(FEED.x0, FEED.x1, Y_RAIL));
  label((FEED.x0 + FEED.x1) / 2, Y_RAIL - 14, values.feed, "middle");
  wire(`M ${FEED.x0} ${Y_RAIL} L ${PI.xa} ${Y_RAIL}`);
  railCap(X_BP);
  label(X_BP - 20, Y_RAIL_CAP + 4, values.inverterCap, "end");
  reading("supply", X_CT + 6, Y_RAIL - 9);
  reading("screens", X_SCREENS + 6, Y_RAIL - 9);
  reading("inverter", X_BP, Y_RAIL - 9, "middle");

  // --- In, and a Master ahead of the inverter -------------------------------------------------
  const { xa, xb, y: yT, r: rT, k: yK, t: yTail } = PI, ahead = wiring === "own" || wiring === "true", POT = { y0: 300, y1: 372 }, yIn = ahead ? POT.y0 - 8 : yT;
  /** What the front panel turns: each a call with the Master's share of its track, wiper to bottom, or the Presence's or the Depth's. */
  const masters = [], presences = [], depths = [];
  /** A wiper on a track down `x`, and its lead by `path` from where the arrow ends. */
  const wiper = (x, y0, y1, left, path, signal = false) => {
    const arrow = s("path", { class: "wiper" }, g), lead = wire("", signal);
    return (share) => {
      const y = y1 - share * (y1 - y0), side = left ? 1 : -1;
      arrow.setAttribute("d", arrowPath(x + 8 * side, y, left));
      lead.setAttribute("d", `M ${x + 19 * side} ${y} ${path(y)}`);
    };
  };
  text("lbl-term", X_IN - 8, yIn - 16, "IN");
  s("circle", { cx: X_IN, cy: yIn, r: 5, fill: "none", stroke: "var(--amber)", "stroke-width": 2 }, g);
  if (ahead) {
    wire(`M ${X_IN + 5} ${yIn} L ${X_POT} ${yIn} L ${X_POT} ${POT.y0}`, true);
    part(resistorV(X_POT, POT.y0, POT.y1, 5), true);
    wire(`M ${X_POT} ${POT.y1} L ${X_POT} ${POT.y1 + 14}`);
    groundAt(g, X_POT, POT.y1 + 24);
    label(X_POT, POT.y1 + 52, "MASTER", "middle");
    label(X_POT, POT.y1 + 67, values.master, "middle");
    masters.push(wiper(X_POT, POT.y0, POT.y1, true, (y) => `L 112 ${y} L 112 ${yT} L ${X_CIN - 5} ${yT}`, true));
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
  capH(g, X_CIN, yT, true);
  label(X_CIN, yT - 20, values.into, "middle");
  wire(`M ${X_CIN + 5} ${yT} L ${xa - rT} ${yT}`, true);
  nodeDot(g, X_GA, yT, true);
  /** A triode, its grid's lead to the left or the right. */
  const triode = (x, side) => {
    s("circle", { class: "part", cx: x, cy: yT, r: rT }, g);
    part(`M ${x - 11} ${yT - 14} L ${x + 11} ${yT - 14} M ${x} ${yT - 14} L ${x} ${yT - rT}`, true);
    part(`M ${x + side * rT} ${yT} L ${x + side * 13} ${yT}`, side < 0);
    part(`M ${x - 12} ${yT} L ${x + 12} ${yT}`).setAttribute("stroke-dasharray", "4 3");
    part(`M ${x - 11} ${yT + 18} L ${x - 11} ${yT + 14} L ${x + 11} ${yT + 14} L ${x + 11} ${yT + 18} M ${x} ${yT + 14} L ${x} ${yT + rT}`);
  };
  triode(xa, -1);
  triode(xb, 1);
  const xk = (xa + xb) / 2;
  label(xk, yT + 4, values.triode, "middle");
  label(xk - 16, yTail + 24, "PHASE INVERTER", "end");
  // Plates: each to the node through its own resistor.
  drop(xa, Y_RAIL, PI.plateA, 104, 164);
  drop(xb, Y_RAIL, PI.plateB, 104, 164);
  nodeDot(g, xb, Y_RAIL);
  label(xa - 14, 138, values.plateA, "end");
  label(xb + 14, 138, values.plateB);
  wire(`M ${xa} ${PI.plateA} L ${xa} ${yT - rT} M ${xb} ${PI.plateB} L ${xb} ${yT - rT}`, true);
  nodeDot(g, xa, PI.plateA, true);
  nodeDot(g, xb, PI.plateB, true);
  reading("plateA", xa - 8, PI.plateA + 4, "end");
  reading("plateB", xb - 8, PI.plateB + 4, "end");
  // Cathodes, and what they share down to the feedback.
  wire(`M ${xa} ${yT + rT} L ${xa} ${yK} L ${xb} ${yK} L ${xb} ${yT + rT}`);
  nodeDot(g, xk, yK);
  drop(xk, yK, yTail, yK + 8, yTail - 8);
  label(xk + 14, (yK + yTail) / 2 + 4, values.rk);
  nodeDot(g, xk, yTail);
  drop(xk, yTail, Y_FB, yTail + 34, yTail + 94);
  label(xk + 14, yTail + 68, values.tail);
  // The grids' leaks to the tail's top; the second grid's cap to the feedback.
  for (const x of [X_GA, X_GB]) drop(x, yT, yTail, yT + 28, yT + 84);
  wire(`M ${X_GA} ${yTail} L ${X_GB} ${yTail}`);
  label(X_GA - 13, yT + 60, values.leak, "end");
  label(X_GB - 13, yT + 60, values.leak, "end");
  wire(`M ${xb + rT} ${yT} L ${X_C2} ${yT}`);
  nodeDot(g, X_GB, yT);
  across(X_C2, yT, Y_FB, 500);
  label(X_C2 - 20, 504, values.second, "end");

  // --- Out of the inverter, into the power grids ---------------------------------------------------
  wire(hopping(Y_A, xa, X_CPI - 5, [xb]), true);
  wire(`M ${xb} ${PI.plateB} L ${X_OUTB} ${PI.plateB} L ${X_OUTB} ${Y_B} L ${X_CPI - 5} ${Y_B}`, true);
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
  drop(X_LEAK, Y_MID, Y_B, 378, 438, wiring === "dual");
  if (wiring === "dual") {
    for (const [y, r0, r1, at] of [[Y_A, 252, 312, 246], [Y_B, 438, 378, 444]]) {
      masters.push(wiper(X_LEAK, r0, r1, true, (w) => `L ${X_GANG} ${w} L ${X_GANG} ${y} L ${X_STOP[0]} ${y}`, true));
      nodeDot(g, X_GANG, at, true);
      const [top, end] = at < Y_MID ? [272, 326] : [364, 418];
      wire(`M ${X_GANG} ${at} L ${X_SAFETY} ${at} L ${X_SAFETY} ${at < Y_MID ? top : end} M ${X_SAFETY} ${at < Y_MID ? end : top} L ${X_SAFETY} ${Y_MID}`);
      part(resistorV(X_SAFETY, top, end, 4));
      label(X_SAFETY + 13, (top + end) / 2 + 4, values.safety);
    }
    nodeDot(g, X_SAFETY, Y_MID);
    wire(`M ${X_LEAK} ${Y_MID} L ${X_SAFETY} ${Y_MID}`);
    label(X_LEAK - 14, 268, "MASTER", "end");
    label(X_LEAK - 14, 283, values.master, "end");
    label(X_LEAK - 14, 298, "dual", "end");
  } else if (wiring === "cross") {
    const x = X_CROSS, y0 = 300, y1 = 390;
    for (const y of [Y_A, Y_B]) nodeDot(g, x - 50, y, true);
    wire(`M ${x - 50} ${Y_A} L ${x - 50} 262 L ${x} 262 L ${x} ${y0} M ${x} ${y1} L ${x} 428 L ${x - 50} 428 L ${x - 50} ${Y_B}`);
    part(resistorV(x, y0, y1, 6));
    // A rheostat: what is in the circuit is above the wiper, none of it with the knob down.
    masters.push(wiper(x, y1, y0, true, (y) => `L ${x + 28} ${y} L ${x + 28} ${y1 + 12} L ${x} ${y1 + 12}`));
    nodeDot(g, x, y1 + 12);
    label(x + 34, 340, "MASTER");
    label(x + 34, 355, values.master);
  }
  nodeDot(g, X_LEAK, Y_MID);
  wire(`M ${X_LEAK} ${Y_MID} L ${X_LEAK - 22} ${Y_MID}`);
  s("circle", { cx: X_LEAK - 27, cy: Y_MID, r: 5, fill: "none", stroke: "var(--steel)", "stroke-width": 2 }, g);
  label(X_LEAK - 40, Y_MID - 5, "BIAS", "end");
  reading("bias", X_LEAK - 40, Y_MID + 10, "end");
  chip("CPI", X_CPI, 192, "COUPLING");
  if (wiring !== "dual") chip("RGL", X_LEAK - 52, 292, "GRID LEAK");
  chip("RGS", (X_STOP[0] + X_STOP[1]) / 2 - 2, 192, "STOPPER");
  chip("IDLE", X_LEAK - 52, 404, "IDLE, EACH");
  reading("drive", X_LEAK + 4, Y_B + 28);
  label(X_LEAK + 4, Y_B + 43, "for full power");

  // --- The power tubes ------------------------------------------------------------------------------
  const { x, r } = TUBE;
  /** `up`: 1 upright, −1 its plate at the bottom. */
  const pentode = (cy, up) => {
    const at = (dy) => cy + up * dy, dashed = (path) => path.setAttribute("stroke-dasharray", "4 4");
    s("circle", { class: "part", cx: x, cy, r }, g);
    /** An electrode with ratings, its glow behind it. */
    const electrode = (id, d, signal = false) => {
      const e = s("g", { class: "electrode", "data-electrode": id }, g);
      s("path", { class: "electrode-glow", d }, e);
      electrodes.push(e);
      return part(d, signal, e);
    };
    part(`M ${x} ${at(-23)} L ${x} ${at(-r)}`, true);
    electrode("plate", `M ${x - 17} ${at(-23)} L ${x + 17} ${at(-23)}`, true);
    if (suppressor) dashed(part(`M ${x - 17} ${at(-12)} L ${x + 17} ${at(-12)}`));
    part(`M ${x + 19} ${cy} L ${x + r} ${cy}`);
    dashed(electrode("screen", `M ${x - 17} ${cy} L ${x + 17} ${cy}`));
    dashed(part(`M ${x - 17} ${at(TUBE.grid)} L ${x + 17} ${at(TUBE.grid)}`, true));
    part(`M ${x - r} ${at(TUBE.grid)} L ${x - 19} ${at(TUBE.grid)}`, true);
    part(`M ${x} ${at(22)} L ${x} ${at(r)}`);
    electrode("cathode", `M ${x - 14} ${at(27)} L ${x - 14} ${at(22)} L ${x + 14} ${at(22)} L ${x + 14} ${at(27)}`);
    if (two) label(x - r + 2, at(-r) + (up > 0 ? 6 : 2), "×2", "end");
  };
  const electrodes = [];
  pentode(Y_TUBE.a, 1);
  pentode(Y_TUBE.b, -1);
  wire(`M ${x} ${Y_TUBE.a + r} L ${x} ${Y_TUBE.b - r} M ${x} ${Y_MID} L ${x + 34} ${Y_MID} L ${x + 34} ${Y_MID + 12}`);
  nodeDot(g, x, Y_MID);
  groundAt(g, x + 34, Y_MID + 22);
  // Screens.
  for (const y of [Y_TUBE.a, Y_TUBE.b]) {
    if (stopper) {
      wire(`M ${x + r} ${y} L ${x + r + 18} ${y} M ${X_SCREENS - 12} ${y} L ${X_SCREENS} ${y}`);
      part(resistorH(x + r + 18, X_SCREENS - 12, y, 4));
    } else wire(`M ${x + r} ${y} L ${X_SCREENS} ${y}`);
  }
  nodeDot(g, X_SCREENS, Y_RAIL);
  nodeDot(g, X_SCREENS, Y_TUBE.a);
  wire(`M ${X_SCREENS} ${Y_RAIL} L ${X_SCREENS} ${Y_TUBE.b}`);
  chip("RSG", X_SCREENS + 62, 228, "SCREEN R");
  chip("TUBE", X_SCREENS + 62, 318, "POWER TUBES");
  chip("COUNT", X_SCREENS + 62, 378, "PER SIDE");
  // Plates to the transformer, the supply to its centre tap.
  wire(`M ${x} ${Y_TUBE.a - r} L ${x} ${Y_PLATE.a} ${hopping(Y_PLATE.a, x, OT.x, [X_SCREENS, X_CT]).replace("M", "L")} L ${OT.x} ${OT.y0}`, true);
  wire(`M ${x} ${Y_TUBE.b + r} L ${x} ${Y_PLATE.b} L ${OT.x} ${Y_PLATE.b} L ${OT.x} ${OT.y1}`, true);
  nodeDot(g, X_CT, Y_RAIL);
  wire(`M ${X_CT} ${Y_RAIL} L ${X_CT} ${Y_MID} L ${OT.x} ${Y_MID}`);
  reading("plate", x + 14, Y_PLATE.a - 8);

  // --- The transformer and the speaker ---------------------------------------------------------------
  part(winding(OT.x, OT.y0, OT.y1, 8, 1), true);
  part(`M ${OT.x + 19} ${OT.y0 - 2} L ${OT.x + 19} ${OT.y1 + 2} M ${OT.x + 25} ${OT.y0 - 2} L ${OT.x + 25} ${OT.y1 + 2}`);
  part(winding(OT.x2, OT.y0, OT.y1, 8, -1), true);
  nodeDot(g, OT.x, Y_MID);
  wire(`M ${OT.x2} ${OT.y0} L ${X_SPK} ${OT.y0} L ${X_SPK} ${Y_MID - 20}`, true);
  wire(`M ${OT.x2} ${OT.y1} L ${OT.x2} ${OT.y1 + 12}`);
  groundAt(g, OT.x2, OT.y1 + 22);
  chip("RAA", OT.x + 72, 198, "PRIMARY");
  chip("TAP", OT.x + 114, 254, "SECONDARY TAP");
  part(`M ${X_SPK - 8} ${Y_MID - 16} L ${X_SPK + 4} ${Y_MID - 16} L ${X_SPK + 4} ${Y_MID + 16} L ${X_SPK - 8} ${Y_MID + 16} Z M ${X_SPK + 4} ${Y_MID - 16} L ${X_SPK + 22} ${Y_MID - 32} L ${X_SPK + 22} ${Y_MID + 32} L ${X_SPK + 4} ${Y_MID + 16}`, true);
  wire(`M ${X_SPK} ${Y_MID - 20} L ${X_SPK} ${Y_MID - 16} M ${X_SPK} ${Y_MID + 16} L ${X_SPK} ${Y_MID + 40}`);
  groundAt(g, X_SPK, Y_MID + 50);
  chip("LOAD", X_SPK, 442, "SPEAKER");

  // --- The feedback, from its own tap ------------------------------------------------------------------
  const yTap = OT.y0 + 5 * (OT.y1 - OT.y0) / 8;
  nodeDot(g, OT.x2, yTap);
  wire(`M ${OT.x2} ${yTap} L ${X_TAP} ${yTap} L ${X_TAP} ${Y_FB} ${values.depth ? `L ${DEPTH.x1} ${Y_FB} M ${DEPTH.x0} ${Y_FB}` : ""} L ${X_STOP[1]} ${Y_FB} M ${X_STOP[0]} ${Y_FB} L ${presenceWiring === "rheostat" ? X_PRES : xk} ${Y_FB}`);
  label(X_TAP + 7, yTap + 30, values.feedbackTap);
  part(resistorH(X_STOP[0], X_STOP[1], Y_FB, 4));
  chip("RFB", (X_STOP[0] + X_STOP[1]) / 2, Y_FB + 44, "FEEDBACK");
  reading("feedback", X_STOP[1] + 14, Y_FB - 10);
  for (const at of [xk, X_C2]) nodeDot(g, at, Y_FB);
  drop(xk, Y_FB, Y_FB + 64, Y_FB + 10, Y_FB + 56);
  groundAt(g, xk, Y_FB + 74);
  if (values.depth) {
    // A rheostat with a cap across it: what is in the circuit is left of the wiper, none of it with the knob down.
    const { x0, x1 } = DEPTH, mid = (x0 + x1) / 2, yCap = Y_FB - 28, yLead = Y_FB + 28;
    part(resistorH(x0, x1, Y_FB, 6));
    for (const at of [x0 - 12, x1 + 12]) nodeDot(g, at, Y_FB);
    wire(`M ${x0 - 12} ${Y_FB} L ${x0 - 12} ${yCap} L ${mid - 5} ${yCap} M ${mid + 5} ${yCap} L ${x1 + 12} ${yCap} L ${x1 + 12} ${yLead}`);
    capH(g, mid, yCap);
    label(x1 + 20, yCap + 4, values.depthCap);
    label(mid, yLead + 18, "DEPTH", "middle");
    label(mid, yLead + 33, values.depth, "middle");
    const arrow = s("path", { class: "wiper" }, g), lead = wire("");
    depths.push((share) => {
      const at = x0 + share * (x1 - x0);
      arrow.setAttribute("d", `M ${at} ${Y_FB + 8} L ${at - 6} ${Y_FB + 19} L ${at + 6} ${Y_FB + 19} Z`);
      lead.setAttribute("d", `M ${at} ${Y_FB + 19} L ${at} ${yLead} L ${x1 + 12} ${yLead}`);
    });
  }
  const xp = X_PRES;
  if (!presenceWiring) label(xk + 14, Y_FB + 37, values.shunt);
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
    presences.push(wiper(xp, y0, y1, false, (y) => `L ${xp - 28} ${y} L ${xp - 28} ${y1 + 4} L ${xp} ${y1 + 4}`));
  } else {
    // The shunt is the pot, a cap from its wiper to ground.
    label(xk + 14, Y_FB + 29, "PRESENCE");
    label(xk + 14, Y_FB + 44, values.presence);
    across(xp, Y_FB + 33, Y_FB + 64, Y_FB + 48);
    groundAt(g, xp, Y_FB + 74);
    label(xp - 20, Y_FB + 52, values.presenceCap, "end");
    presences.push(wiper(xk, Y_FB + 10, Y_FB + 56, false, (y) => `L ${xk - 32} ${y} L ${xk - 32} ${Y_FB + 33} L ${xp} ${Y_FB + 33}`));
  }

  // --- What the tubes are run over ------------------------------------------------------------------------
  const badges = s("g", {}, g);
  let badgesKey = "";

  return {
    render({ readings: values, master: m, presence: p, depth: d }) {
      for (const [id, t] of Object.entries(readings)) if (t.textContent !== (values[id] ?? "")) t.textContent = values[id] ?? "";
      for (const turn of masters) turn(m);
      for (const turn of presences) turn(p);
      for (const turn of depths) turn(d);
    },
    /** @param {{ electrode: string, level: string, text: string, detail: string }[]} over  the electrodes over a rating, plate first */
    load(over) {
      const key = JSON.stringify(over);
      if (key === badgesKey) return;
      badgesKey = key;
      for (const e of electrodes) e.dataset.level = over.find((o) => o.electrode === e.dataset.electrode)?.level ?? "ok";
      badges.replaceChildren();
      over.forEach(({ level, text: words, detail }, k) => {
        const badge = s("g", { class: "load-badge", "data-level": level }, badges), y = Y_TUBE.a + r + 8 + 23 * k;
        s("title", {}, badge).textContent = detail;
        s("rect", { x: x + 14, y, width: 12 + 6.7 * words.length, height: 20, rx: 3 }, badge);
        s("text", { x: x + 20, y: y + 14 }, badge).textContent = words;
      });
    },
  };
}

/**
 * @param {HTMLElement} host
 * @param {{ onChip: (id: string, chip: SVGGElement) => void, label: string }} o
 */
export function createSchematic(host, { onChip, label }) {
  const svg = s("svg", { class: "schematic", viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": label });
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
        drawing = draw(s("g", {}, svg), chip, view.layout, view.values);
      }
      drawing.render(view);
      for (const [id, l] of Object.entries(view.labels)) setChip(id, l.text, l.modified);
    },
    load: (over) => drawing?.load(over),
    setExpanded(id, on) { chips.get(id)?.grp.setAttribute("aria-expanded", String(on)); },
    chip: (id) => chips.get(id)?.grp ?? null,
  };
}
