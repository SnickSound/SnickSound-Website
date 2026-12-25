/**
 * A single-ended amp's drawing (models/single-circuit.js): the whole amp, since it is all in the stage's circuit. The
 * supply and what comes after the power tube are placed as on the push-pull drawings (schematic.js); ahead of it, the input
 * jack, two triodes with the volume between them, and a tone control or a tone stack where the amp has one. The preamp's
 * parts are drawn with their values: the chips are the power stage's.
 */

import { s, resistorV, resistorH, groundAt, nodeDot, capH, capV } from "../../../src/lab/ui/schematic-svg.js";
import { FEED, OT, TUBE, X_CPI, X_CT, X_LEAK, X_NODE_V, X_STOP, X_TAP, X_V1, X_V2, Y_RAIL, Y_RAIL_CAP, createPen, hopping } from "./schematic-pen.js";

/** Without the feedback under it all, there is less to show. */
export const singleHeight = ({ feedback }) => (feedback ? 632 : 520);
/** The plates' signal line, the triodes' grids', their cathodes', the end of those' resistors, and the feedback under all. */
const Y_P = 228, Y_G = 335, Y_K = 384, Y_J = 446, Y_FB = 550;
const R = 28, CHOKE = Object.freeze({ x0: 992, x1: 1056 }), X_SCREENS = 948;
const X_IN = 22, X_A = 140, X_B = 430, X_NODE = 470;
const VOL = Object.freeze({ x: 262, y0: 262, y1: 352, out: 296 });
/** The 5F2-A's Tone, its wiper on the volume's top. */
const TONE = Object.freeze({ x0: 326, x1: 380, y: 262, high: 316, low: 392 });
/** The P1's tone stack: the slope resistor's line, the caps' and the pots'. */
const STACK = Object.freeze({ slope: 512, cap: 540, pots: 572, out: 604, treble: [244, 292], b: 312, bass: [320, 364], middle: [376, 420], mid: 388 });
const OUT = Object.freeze({ y0: 275, y1: 415 });
/** The grid's leak and its stopper; and with a cap ahead of them, which a tone stack only has with a fixed bias. */
const GRID = Object.freeze({ leak: X_LEAK, stop: X_STOP }), CAPPED = Object.freeze({ cap: 634, leak: 664, stop: Object.freeze([692, 740]) });
/** The power tube's cathode resistor and cap, and their chips. */
const BIAS = Object.freeze({ xc: 861, y0: 352, y1: 426, chips: 478 });

/**
 * @param {SVGGElement} g
 * @param {(g: SVGGElement, id: string, x: number, y: number, name: string, describe: string) => SVGGElement} addChip
 * @param {{ cathode: boolean, stopper: boolean, choke: boolean, suppressor: boolean, resistive: boolean, plates: boolean, filtered: boolean, tone: boolean, stack: boolean,
 *           feedback: "on" | "open" | null }} layout  `feedback` open where it is switched off,  `cathode` the power tube's bias, `plates` the preamp fed from the plates' node, `filtered` that node a resistor after the reservoir
 * @param {Object<string, string>} values  what is drawn with its value; a part an amp lacks has none
 */
export function drawSingle(g, addChip, { cathode, stopper, choke, suppressor, resistive, plates, filtered, tone, stack, feedback }, values) {
  const { chip, wire, part, text, label, reading, drop, across, railCap, terminal, rectifier, screenFeed, preampFeed, turned, wiper, triode, pentode, output, fromTap, done } = createPen(g, addChip, 1);
  const cyTube = Y_P - TUBE.grid, capped = stack && !cathode, { leak: xLeak, stop } = capped ? CAPPED : GRID;

  // --- The supply ------------------------------------------------------------------------
  if (filtered) {
    rectifier(1214);
    railCap(1232);
    chip("CRES", 1292, 122, "RESERVOIR");
    part(resistorH(1172, 1214, Y_RAIL, 4));
    label(1204, Y_RAIL - 11, values.supplyR, "middle");
    wire(`M 1172 ${Y_RAIL} L ${CHOKE.x1} ${Y_RAIL}`);
    railCap(1130);
    label(1150, Y_RAIL_CAP + 4, values.supplyCap);
  } else {
    rectifier(CHOKE.x1);
    railCap(X_V1);
    chip("CRES", X_V1 + 66, 122, "RESERVOIR");
  }
  screenFeed(CHOKE, choke, plates ? 993 : undefined);   // clear of the wire up from the plates' node
  wire(`M ${CHOKE.x0} ${Y_RAIL} L ${plates ? X_V2 : FEED.x1} ${Y_RAIL}`);
  // From the plates' node, over what feeds the screen.
  if (plates) wire(`M ${X_CT} ${Y_RAIL} L ${X_CT} 6 L 726 6 L 726 ${Y_RAIL} L ${FEED.x1} ${Y_RAIL}`);
  preampFeed("PREAMP CAP", X_NODE);
  wire(`M ${FEED.x0} ${Y_RAIL} L ${X_A} ${Y_RAIL}`);
  nodeDot(g, X_B, Y_RAIL);
  reading("supply", X_CT + 6, Y_RAIL - 9);
  reading("screens", X_SCREENS + 6, Y_RAIL - 9);
  reading("preamp", X_NODE_V, Y_RAIL - 9, "middle");

  // --- The jack and the two triodes ---------------------------------------------------------
  text("lbl-term", X_IN - 8, Y_G - 16, "IN");
  terminal(X_IN, Y_G, "amber");
  wire(`M ${X_IN + 5} ${Y_G} L 56 ${Y_G} M 102 ${Y_G} L ${X_A - R} ${Y_G}`, true);
  nodeDot(g, 42, Y_G, true);
  drop(42, Y_G, 421, 351, 407);
  groundAt(g, 42, 431);
  label(55, 383, values.jack);
  part(resistorH(56, 102, Y_G, 4), true);
  label(79, Y_G - 17, values.stopper1, "middle");
  /** A triode with its plate resistor from the rail, and its cathode's resistor and cap, a `shunt` under them. */
  const stage = (x, id, { plate, rk, ck, shunt }) => {
    triode(x, Y_G, R, -1);
    label(x + R + 8, Y_G + 4, values.triode);
    drop(x, Y_RAIL, Y_P, 104, 164);
    label(x - 14, 138, plate, "end");
    wire(`M ${x} ${Y_P} L ${x} ${Y_G - R}`, true);
    nodeDot(g, x, Y_P, true);
    reading(id, x - 8, Y_P + 4, "end");
    drop(x, Y_G + R, Y_J, 394, 438);
    label(x - 13, 438, rk, "end");
    if (shunt) {
      nodeDot(g, x, Y_J);
      drop(x, Y_J, 508, Y_J + 10, 502);
      label(x - 13, 486, shunt, "end");
    }
    groundAt(g, x, shunt ? 518 : 456);
    if (!ck) return;
    nodeDot(g, x, Y_K);
    wire(`M ${x} ${Y_K} L ${x + 40} ${Y_K}`);
    across(x + 40, Y_K, Y_J);
    if (shunt) wire(`M ${x + 40} ${Y_J} L ${x} ${Y_J}`); else groundAt(g, x + 40, 456);
    label(x + 58, 419, ck);
  };
  stage(X_A, "plateA", { plate: values.plate1, rk: values.rk1, ck: values.ck1 });
  stage(X_B, "plateB", { plate: values.plate2, rk: values.rk2, ck: values.ck2, shunt: values.shunt });

  // --- The volume between them ----------------------------------------------------------------
  const { x: xv, y0, y1, out } = VOL;
  wire(`M ${X_A} ${Y_P} L 193 ${Y_P} M 203 ${Y_P} L ${xv} ${Y_P} L ${xv} ${y0}`, true);
  capH(g, 198, Y_P, true);
  label(198, Y_P - 20, values.out1, "middle");
  part(resistorV(xv, y0, y1, 5), true);
  wire(`M ${xv} ${y1} L ${xv} ${y1 + 14}`);
  groundAt(g, xv, y1 + 24);
  label(xv, y1 + 52, "VOLUME", "middle");
  label(xv, y1 + 67, values.volume, "middle");
  const xg = X_B - R;
  turned("volume", wiper(xv, y0, y1, true, (y) => `L ${out} ${y} L ${out} ${Y_G} L ${values.stopper2 ? 318 : xg} ${Y_G}`, true));
  if (values.bright1) {
    // From the pot's top to its wiper, clear of the arrow at full.
    const y = 240;
    nodeDot(g, xv, y, true);
    nodeDot(g, out, Y_G, true);
    wire(`M ${xv} ${y} L 274 ${y} M 284 ${y} L ${out} ${y} L ${out} ${Y_G}`, true);
    capH(g, 279, y, true);
    label(282, y - 20, values.bright1, "middle");
  }
  if (tone) {
    const { x0, x1, y, high, low } = TONE;
    nodeDot(g, xv, Y_P, true);
    part(resistorH(x0, x1, y, 5));
    wire(`M ${x0} ${y} L ${high} ${y} M ${x1} ${y} L ${low} ${y}`);
    across(high, y, Y_G, 298);
    nodeDot(g, high, Y_G, true);
    label(high + 18, 302, values.toneHigh);
    across(low, y, 288, 276);
    groundAt(g, low, 298);
    label(low - 18, 285, values.toneLow, "end");
    label((x0 + x1) / 2, Y_P - 28, "TONE", "middle");
    label((x0 + x1) / 2, Y_P - 13, values.tone, "middle");
    const arrow = s("path", { class: "wiper" }, g), lead = wire("", true);
    // Full up, at the end of the cap to the volume's wiper.
    turned("tone", (share) => {
      const x = x1 - share * (x1 - x0);
      arrow.setAttribute("d", `M ${x} ${y - 8} L ${x - 6} ${y - 19} L ${x + 6} ${y - 19} Z`);
      lead.setAttribute("d", `M ${xv} ${Y_P} L ${x} ${Y_P} L ${x} ${y - 19}`);
    });
  }
  if (values.stopper2) {
    part(resistorH(318, 364, Y_G, 4), true);
    wire(`M 364 ${Y_G} L ${xg} ${Y_G}`, true);
    label(341, values.bright2 ? Y_G + 22 : Y_G - 17, values.stopper2, "middle");
  }
  if (values.bright2) {
    const y = Y_G - 32;
    for (const x of [308, 374]) nodeDot(g, x, Y_G, true);
    wire(`M 308 ${Y_G} L 308 ${y} L 336 ${y} M 346 ${y} L 374 ${y} L 374 ${Y_G}`, true);
    capH(g, 341, y, true);
    label(341, y - 19, values.bright2, "middle");
  }
  if (values.leak2) {
    nodeDot(g, 384, Y_G, true);
    drop(384, Y_G, 397, 343, 387);
    groundAt(g, 384, 407);
    label(371, 380, values.leak2, "end");
  }

  // --- Into the power tube ------------------------------------------------------------------------
  if (stack) {
    // A cap to the top of Treble; the slope resistor, then a cap to where Treble and Bass meet and one to Middle's wiper.
    const { slope, cap, pots: xp, out: xo, treble, b, bass, middle, mid } = STACK, side = xp - 19;
    wire(`M ${X_B} ${Y_P} L ${cap - 5} ${Y_P} M ${cap + 5} ${Y_P} L ${xp} ${Y_P} L ${xp} ${treble[0]}`, true);
    capH(g, cap, Y_P, true);
    label(cap, Y_P - 20, values.stackCap, "middle");
    nodeDot(g, slope, Y_P, true);
    drop(slope, Y_P, mid, 252, 302, true);
    label(slope - 13, 280, values.slope, "end");
    nodeDot(g, slope, b, true);
    for (const [y, x, value] of [[b, xp, values.bassCap], [mid, side - 4, values.middleCap]]) {
      wire(`M ${slope} ${y} L ${cap - 5} ${y} M ${cap + 5} ${y} L ${x} ${y}`, true);
      capH(g, cap, y, true);
      label(cap - 7, y + 27, value, "middle");
    }
    for (const [name, [top, end], value] of [["treble", treble], ["bass", bass, values.bass], ["middle", middle, values.middle]]) {
      part(resistorV(xp, top, end, 4), true);
      if (!value) continue;
      label(xp + 14, top + 20, name.toUpperCase());
      label(xp + 14, top + 35, value);
    }
    const xName = xp + (capped ? 13 : 24);
    label(xName, Y_P - 32, "TREBLE", "middle");
    label(xName, Y_P - 17, values.treble, "middle");
    wire(`M ${xp} ${treble[1]} L ${xp} ${bass[0]} M ${xp} ${bass[1]} L ${xp} ${middle[0]}`, true);
    wire(`M ${xp} ${middle[1]} L ${xp} ${middle[1] + 8}`);
    groundAt(g, xp, middle[1] + 18);
    for (const x of [side, xp]) nodeDot(g, x, b, true);
    turned("treble", wiper(xp, ...treble, true, (y) => `L ${xo} ${y} L ${xo} ${Y_P} L ${capped ? CAPPED.cap - 5 : stop[0]} ${Y_P}`, true));
    if (capped) {
      // The pots would take the bias to ground.
      wire(`M ${CAPPED.cap + 5} ${Y_P} L ${stop[0]} ${Y_P}`, true);
      capH(g, CAPPED.cap, Y_P, true);
      chip("CPI", CAPPED.cap + 11, 192, "COUPLING");
    }
    // A rheostat: what is in the circuit is below the wiper.
    turned("bass", wiper(xp, ...bass, false, () => `L ${side} ${b}`, true));
    turned("middle", wiper(xp, ...middle, false, (y) => `L ${side - 4} ${y} L ${side - 4} ${mid}`, true));
  } else {
    wire(`M ${X_B} ${Y_P} L ${X_CPI - 5} ${Y_P} M ${X_CPI + 5} ${Y_P} L ${X_STOP[0]} ${Y_P}`, true);
    capH(g, X_CPI, Y_P, true);
    chip("CPI", X_CPI, 192, "COUPLING");
  }
  part(resistorH(stop[0], stop[1], Y_P, 4), true);
  wire(`M ${stop[1]} ${Y_P} L ${TUBE.x - TUBE.r} ${Y_P}`, true);
  chip("RGS", (stop[0] + stop[1]) / 2 - 2, 192, "STOPPER");
  nodeDot(g, xLeak, Y_P, true);
  drop(xLeak, Y_P, 304, 242, 298);
  chip("RGL", xLeak + 58, 290, "GRID LEAK");
  if (cathode) groundAt(g, xLeak, 314);
  else {
    terminal(xLeak, 309, "steel");
    label(xLeak + 12, 322, "BIAS");
    reading("bias", xLeak + 46, 322);
    chip("IDLE", X_LEAK + 58, 404, "IDLE");
  }
  reading("drive", X_LEAK + 26, 346);
  label(X_LEAK + 26, 361, "for full power");

  // --- The power tube -------------------------------------------------------------------------------
  const { x, r } = TUBE, { xc, y0: yk, y1: ye, chips } = BIAS;
  pentode(cyTube, 1, { suppressor });
  if (cathode) {
    wire(`M ${x} ${cyTube + r} L ${x} ${yk} L ${xc} ${yk}`);
    nodeDot(g, x, yk);
    drop(x, yk, ye, yk + 12, ye - 6);
    across(xc, yk, ye);
    for (const at of [x, xc]) groundAt(g, at, ye + 10);
    reading("cathode", x + 8, yk - 7);
    chip("RK", x, chips, "CATHODE R");
    chip("CK", xc + 6, chips, "BYPASS");
  } else {
    wire(`M ${x} ${cyTube + r} L ${x} 300`);
    groundAt(g, x, 310);
  }
  if (stopper) {
    wire(`M ${x + r} ${cyTube} L ${x + r + 18} ${cyTube} M ${x + r + 72} ${cyTube} L ${X_SCREENS} ${cyTube}`);
    part(resistorH(x + r + 18, x + r + 72, cyTube, 4));
  } else wire(`M ${x + r} ${cyTube} L ${X_SCREENS} ${cyTube}`);
  nodeDot(g, X_SCREENS, Y_RAIL);
  wire(`M ${X_SCREENS} ${Y_RAIL} L ${X_SCREENS} ${cyTube}`);
  chip("RSG", X_SCREENS + 62, 228, "SCREEN R");
  chip("TUBE", X_SCREENS + 62, 300, "POWER TUBE");
  chip("BIAS", X_SCREENS + 62, 360, "BIAS");
  // Its plate to one end of the primary, the supply to the other.
  wire(`M ${x} ${cyTube - r} L ${x} 162 ${hopping(162, x, OT.x, [X_SCREENS, X_CT]).replace("M", "L")} L ${OT.x} ${OUT.y0}`, true);
  nodeDot(g, X_CT, Y_RAIL);
  wire(`M ${X_CT} ${Y_RAIL} L ${X_CT} ${OUT.y1} L ${OT.x} ${OUT.y1}`);
  reading("plate", x + 14, 154);
  output(OUT.y0, OUT.y1, false, resistive);

  // --- The feedback, from the speaker to the second cathode, or under its resistor ---------------------------
  if (feedback) {
    const y = values.shunt ? Y_J : Y_K;
    nodeDot(g, X_TAP, OUT.y0, true);
    nodeDot(g, X_B, y);
    fromTap(OUT.y0, Y_FB, feedback === "open");
    wire(`M ${X_TAP} ${Y_FB} L ${X_STOP[1]} ${Y_FB} M ${X_STOP[0]} ${Y_FB} L 500 ${Y_FB} L 500 ${y} L ${X_B} ${y}`);
    part(resistorH(X_STOP[0], X_STOP[1], Y_FB, 4));
    chip("RFB", (X_STOP[0] + X_STOP[1]) / 2, Y_FB + 44, "FEEDBACK");
    reading("feedback", X_STOP[1] + 14, Y_FB - 10);
  }

  return done(cyTube);
}
