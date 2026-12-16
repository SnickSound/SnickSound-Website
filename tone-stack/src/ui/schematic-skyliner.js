/**
 * Skyliner stack drawing (models/topology-skyliner.js): the treble caps
 * and Mid Boost, the three pots, the Rock/Jazz and PAB poles, the volume
 * with its bright cap, and what the volume drives: the shielded lead, V1B's
 * grid stopper and its equivalent grid load.
 *
 * Every part is drawn in every switch position; a switch moves its blades
 * and dims what it takes out of the circuit.
 */

import {
  s, resistorV, resistorH, groundAt, nodeDot, capH, capV, arrowPath,
} from "./schematic-svg.js";

const W = 1032;
const H = 670;
const DIM = "0.28";

// Input line, treble caps and Mid Boost (a contact across C1B).
const Y0 = 96;
const X_IN = 136, X_C1 = 186, X_Q = 238, X_C1B = 314;
const MB = Object.freeze({ xl: 282, xr: 346, y: 136 });

// Treble pot; the out line from its wiper to the volume.
const X_T = 400, T_TOP = 120, T_BOT = 210, Y_OUT = 108, X_OUTW = 434;

// Path A, down from the treble pot's bottom lug: PAB pole (22M across it),
// then a Rock/Jazz pole: Rock to the bass pot's top, Jazz to CJ.
const PA = Object.freeze({ top: 216, c0: 224, c1: 248, bot: 256, x22: 372 });
const RJA = Object.freeze({ common: 266, throws: 290, dx: 14 });
const X_CJ = 352;

// n1 and the bass pot (a rheostat on Rock), CX across it, RT below.
const Y_B = 370, X_B = 300, B_TOP = 382, B_BOT = 462, Y_BL = 474;
const X_CX = 256, X_C2 = 196;
const X_WB = 334;   // the bass wiper's lead down to path B

// Path B, from the bass wiper: PAB pole (22M across it), then a Rock/Jazz
// pole: Rock back up to the bass pot's top, Jazz through RJ to the treble wiper.
const Y_PB = 590;
const PB = Object.freeze({ c0: 352, c1: 378, y22: 564 });
const RJB = Object.freeze({ common: 424, throws: 450, dy: 18 });
const X_RISE_B = 480;
const RJ = Object.freeze({ x0: 490, x1: 554 });
const X_RISE_J = 612;

// Mid pot: C3 on the wiper, top lug not connected.
const X_M = 176, M_TOP = 500, M_BOT = 576, Y_C3 = 430;

// Volume, bright cap; the shielded lead, the grid stopper and V1B's grid.
const XV = 676, V_TOP = 152, V_BOT = 232, Y_VOL = 192;
const X_VOLW = XV + 40;
const X_BR = XV - 46, Y_BR = 80;
const X_CW = 826;
const RG = Object.freeze({ x0: 854, x1: 914, yCap: 160 });
const X_G = 930, X_OUT = 1008;

// V1B's equivalent grid load, hung from a bus below the grid.
const Y_BUS = 420;
const X_RF0 = 716, X_RFX = 826;
const BOX = Object.freeze({ x: 694, y: 392, w: 336, h: 196 });

const KNOBS = Object.freeze({
  treble: Object.freeze({ x: 480, y: 170 }),
  bass: Object.freeze({ x: 397, y: 436 }),
  mid: Object.freeze({ x: 70, y: 540 }),
  volume: Object.freeze({ x: XV + 10, y: 328 }),
});

/**
 * @param {SVGGElement} g
 * @param {(g: SVGGElement, id: string, x: number, y: number, name: string, describe: string) => SVGGElement} chip
 * @param {{bright: boolean, miller: boolean, outputLabel?: string}} layout
 * @returns {import('./schematic.js').Drawing}
 */
export function drawSkyliner(g, chip, layout) {
  const refs = {};
  const wire = (d, signal = false, parent = g) => s("path", { class: signal ? "wire signal" : "wire", d }, parent);
  const part = (d, signal = false, parent = g) => s("path", { class: signal ? "part signal" : "part", d }, parent);
  const contact = (x, y, attrs = {}) => s("circle", { cx: x, cy: y, r: 2.6, class: "node", ...attrs }, g);
  const label = (x, y, text, anchor = "start", parent = g) => {
    const t = s("text", { class: "lbl", x, y, "text-anchor": anchor }, parent);
    t.textContent = text;
    return t;
  };
  // Markers for what the switches and knobs move.
  const blade = (sw) => s("path", { class: "part", "data-blade": sw }, g);
  const group = (sw) => s("g", { "data-switched": sw }, g);
  const wiper = (pot) => s("path", { class: "wiper", "data-wiper": pot }, g);

  // --- Input, source impedance, treble caps ---------------------------------
  s("text", { class: "lbl-term", x: 14, y: Y0 + 26 }, g).textContent = "IN";
  s("circle", { cx: 22, cy: Y0, r: 5, fill: "none", stroke: "var(--amber)", "stroke-width": 2 }, g);
  wire(`M 27 ${Y0} L 44 ${Y0}`, true);
  part(resistorH(44, 102, Y0), true);
  wire(`M 102 ${Y0} L ${X_C1 - 5} ${Y0}`, true);
  nodeDot(g, X_IN, Y0, true);
  capH(g, X_C1, Y0, true);
  wire(`M ${X_C1 + 5} ${Y0} L ${X_C1B - 5} ${Y0}`, true);
  nodeDot(g, X_Q, Y0, true);
  refs.c1b = group("midBoost");
  capH(refs.c1b, X_C1B, Y0, true);
  wire(`M ${X_C1B + 5} ${Y0} L ${X_T} ${Y0} L ${X_T} ${T_TOP}`, true);
  chip(g, "RS", 73, 56, "R_SRC", "Source impedance");
  chip(g, "C1", X_C1, 56, "C1 TREBLE CAP", "Treble capacitor C1");
  chip(g, "C1B", X_C1B, 56, "C1B SERIES CAP", "Series treble capacitor C1B");

  // Bleed between the treble caps (fixed part: no chip).
  wire(`M ${X_Q} ${Y0} L ${X_Q} 118`);
  part(resistorV(X_Q, 118, 170, 4));
  wire(`M ${X_Q} 170 L ${X_Q} 186`);
  groundAt(g, X_Q, 196);
  label(X_Q - 12, 148, "4.7M", "end");

  nodeDot(g, MB.xl, Y0, true);
  nodeDot(g, MB.xr, Y0, true);
  wire(`M ${MB.xl} ${Y0} L ${MB.xl} ${MB.y} L ${MB.xl + 14} ${MB.y}`);
  wire(`M ${MB.xr - 14} ${MB.y} L ${MB.xr} ${MB.y} L ${MB.xr} ${Y0}`);
  contact(MB.xl + 17, MB.y);
  contact(MB.xr - 17, MB.y);
  refs.mbBlade = blade("midBoost");
  label((MB.xl + MB.xr) / 2, MB.y + 22, "MID BOOST", "middle");

  // --- Treble pot -------------------------------------------------------------
  part(resistorV(X_T, T_TOP, T_BOT), true);
  refs.trebleArrow = wiper("treble");
  refs.outWire = wire("", true);
  wire(`M ${X_OUTW} ${Y_OUT} L ${XV} ${Y_OUT} L ${XV} ${V_TOP}`, true);
  chip(g, "R1", 566, 170, "R1 TREBLE", "Treble pot R1");

  // --- Path A ------------------------------------------------------------------
  wire(`M ${X_T} ${T_BOT} L ${X_T} ${PA.c0 - 3}`);
  nodeDot(g, X_T, PA.top);
  contact(X_T, PA.c0);
  contact(X_T, PA.c1);
  refs.paBlade = blade("pab");
  wire(`M ${X_T} ${PA.c1 + 3} L ${X_T} ${RJA.common - 3}`);
  nodeDot(g, X_T, PA.bot);
  refs.pa22 = group("pab");
  wire(`M ${X_T} ${PA.top} L ${PA.x22} ${PA.top} L ${PA.x22} ${PA.top + 4}`, false, refs.pa22);
  part(resistorV(PA.x22, PA.top + 4, PA.bot - 4, 3, 6), false, refs.pa22);
  wire(`M ${PA.x22} ${PA.bot - 4} L ${PA.x22} ${PA.bot} L ${X_T} ${PA.bot}`, false, refs.pa22);
  label(PA.x22 - 10, (PA.top + PA.bot) / 2 + 4, "22M", "end", refs.pa22);
  label(X_T + 20, (PA.c0 + PA.c1) / 2 + 4, "PAB");

  const xJ = X_T - RJA.dx, xR = X_T + RJA.dx;
  contact(X_T, RJA.common);
  contact(xJ, RJA.throws, { "data-throw": "jazz" });
  contact(xR, RJA.throws, { "data-throw": "rock" });
  refs.rjaBlade = blade("jazz");
  label(xJ - 6, RJA.throws - 2, "J", "end");
  label(xR + 6, RJA.throws + 14, "R");
  label(X_T + 10, RJA.common + 2, "ROCK/JAZZ");
  wire(`M ${xR} ${RJA.throws + 3} L ${xR} ${Y_B}`);

  // Jazz: CJ to ground.
  refs.cj = group("jazz");
  wire(`M ${xJ} ${RJA.throws + 3} L ${xJ} ${RJA.throws + 8} L ${X_CJ} ${RJA.throws + 8} L ${X_CJ} ${RJA.throws + 16}`, false, refs.cj);
  capV(refs.cj, X_CJ, RJA.throws + 21);
  wire(`M ${X_CJ} ${RJA.throws + 26} L ${X_CJ} ${RJA.throws + 32}`, false, refs.cj);
  groundAt(refs.cj, X_CJ, RJA.throws + 42);
  chip(g, "CJ", 290, 290, "CJ JAZZ CAP", "Jazz capacitor CJ");

  // --- n1: slope resistor, bass cap, mid cap ----------------------------------
  wire(`M ${X_IN} ${Y0} L ${X_IN} 130`);
  part(resistorV(X_IN, 130, 230));
  wire(`M ${X_IN} 230 L ${X_IN} ${Y_B}`);
  nodeDot(g, X_IN, Y_B);
  chip(g, "R4", 72, 200, "R4 SLOPE", "Slope resistor R4");

  wire(`M ${X_IN} ${Y_B} L ${X_C2 - 5} ${Y_B}`);
  capH(g, X_C2, Y_B, false);
  wire(`M ${X_C2 + 5} ${Y_B} L ${X_RISE_B} ${Y_B}`);
  chip(g, "C2", X_C2, 338, "C2 BASS CAP", "Bass capacitor C2");

  // --- Bass pot: CX across its outer lugs, RT to ground -------------------------
  nodeDot(g, X_CX, Y_B);
  nodeDot(g, X_B, Y_B);
  nodeDot(g, xR, Y_B);
  wire(`M ${X_B} ${Y_B} L ${X_B} ${B_TOP}`);
  part(resistorV(X_B, B_TOP, B_BOT, 5));
  wire(`M ${X_B} ${B_BOT} L ${X_B} ${Y_BL + 12}`);
  refs.bassArrow = wiper("bass");
  refs.bassLead = wire("");
  chip(g, "R2", 536, 436, "R2 BASS", "Bass pot R2");

  const yCX = (B_TOP + B_BOT) / 2;
  wire(`M ${X_CX} ${Y_B} L ${X_CX} ${yCX - 5}`);
  capV(g, X_CX, yCX);
  wire(`M ${X_CX} ${yCX + 5} L ${X_CX} ${Y_BL} L ${X_B} ${Y_BL}`);
  nodeDot(g, X_B, Y_BL);
  chip(g, "CX", 196, 422, "CX POT CAP", "Bass pot capacitor CX");

  part(resistorV(X_B, Y_BL + 12, Y_BL + 52, 3));
  wire(`M ${X_B} ${Y_BL + 52} L ${X_B} ${Y_BL + 64}`);
  groundAt(g, X_B, Y_BL + 74);
  chip(g, "RT", 246, 506, "RT TAIL", "Bass tail resistor RT");

  // --- Path B ------------------------------------------------------------------
  wire(`M ${X_WB} ${Y_PB} L ${PB.c0 - 3} ${Y_PB}`);
  contact(PB.c0, Y_PB);
  contact(PB.c1, Y_PB);
  refs.pbBlade = blade("pab");
  wire(`M ${PB.c1 + 3} ${Y_PB} L ${RJB.common - 3} ${Y_PB}`);
  const xb0 = PB.c0 - 10, xb1 = PB.c1 + 10;
  nodeDot(g, xb0, Y_PB);
  nodeDot(g, xb1, Y_PB);
  refs.pb22 = group("pab");
  wire(`M ${xb0} ${Y_PB} L ${xb0} ${PB.y22} L ${xb0 + 4} ${PB.y22}`, false, refs.pb22);
  part(resistorH(xb0 + 4, xb1 - 4, PB.y22, 3, 6), false, refs.pb22);
  wire(`M ${xb1 - 4} ${PB.y22} L ${xb1} ${PB.y22} L ${xb1} ${Y_PB}`, false, refs.pb22);
  label((xb0 + xb1) / 2, PB.y22 - 12, "22M", "middle", refs.pb22);
  label((PB.c0 + PB.c1) / 2, Y_PB + 32, "PAB", "middle");

  const yR = Y_PB - RJB.dy, yJ = Y_PB + RJB.dy;
  contact(RJB.common, Y_PB);
  contact(RJB.throws, yR, { "data-throw": "rock" });
  contact(RJB.throws, yJ, { "data-throw": "jazz" });
  refs.rjbBlade = blade("jazz");
  label(RJB.throws, yR - 7, "R", "middle");
  label(RJB.throws, yJ + 18, "J", "middle");
  label(RJB.throws + 12, Y_PB + 4, "ROCK/JAZZ");
  wire(`M ${RJB.throws + 3} ${yR} L ${X_RISE_B} ${yR} L ${X_RISE_B} ${Y_B}`);
  nodeDot(g, X_RISE_B, Y_B);

  // Jazz: RJ to the treble wiper.
  refs.rj = group("jazz");
  wire(`M ${RJB.throws + 3} ${yJ} L ${RJ.x0} ${yJ}`, false, refs.rj);
  part(resistorH(RJ.x0, RJ.x1, yJ), false, refs.rj);
  wire(`M ${RJ.x1} ${yJ} L ${X_RISE_J} ${yJ} L ${X_RISE_J} ${Y_OUT}`, false, refs.rj);
  nodeDot(g, X_RISE_J, Y_OUT, true);
  chip(g, "RJ", (RJ.x0 + RJ.x1) / 2, yJ + 42, "RJ JAZZ", "Jazz resistor RJ");

  // --- Mid ---------------------------------------------------------------------
  wire(`M ${X_IN} ${Y_B} L ${X_IN} ${Y_C3 - 5}`);
  capV(g, X_IN, Y_C3);
  refs.midLead = wire("");
  part(resistorV(X_M, M_TOP, M_BOT, 5));
  wire(`M ${X_M} ${M_TOP} L ${X_M} ${M_TOP - 10}`);
  contact(X_M, M_TOP - 13);
  label(X_M + 10, M_TOP - 9, "NC");
  wire(`M ${X_M} ${M_BOT} L ${X_M} ${M_BOT + 14}`);
  groundAt(g, X_M, M_BOT + 24);
  refs.midArrow = wiper("mid");
  chip(g, "C3", 64, Y_C3, "C3 MID CAP", "Mid capacitor C3");
  chip(g, "R3", X_M, 640, "R3 MID", "Mid pot R3");

  // --- Volume, bright cap ------------------------------------------------------
  part(resistorV(XV, V_TOP, V_BOT, 6), true);
  wire(`M ${XV} ${V_BOT} L ${XV} 244`);
  groundAt(g, XV, 254);
  refs.volArrow = wiper("volume");
  refs.volWire = wire("", true);
  const outputLabel = layout.outputLabel ?? "VOLUME";
  chip(g, "RV", XV + 92, 328, `RV ${outputLabel}`, `${outputLabel[0]}${outputLabel.slice(1).toLowerCase()} pot`);

  if (layout.bright) {
    nodeDot(g, X_BR, Y_OUT, true);
    wire(`M ${X_BR} ${Y_OUT} L ${X_BR} ${Y_BR} L ${XV - 11} ${Y_BR}`);
    capH(g, XV - 6, Y_BR, false);
    wire(`M ${XV - 1} ${Y_BR} L ${XV + 68} ${Y_BR}`);
    contact(XV + 71, Y_BR);
    contact(XV + 101, Y_BR);
    refs.brightBlade = blade("bright");
    wire(`M ${XV + 104} ${Y_BR} L ${XV + 122} ${Y_BR} L ${XV + 122} ${Y_VOL}`);
    nodeDot(g, XV + 122, Y_VOL, true);
    chip(g, "CB", XV - 6, 42, "CB BRIGHT CAP", "Bright capacitor CB");
    chip(g, "BR", XV + 102, 42, "BRIGHT SW", "Bright switch");
  }

  // --- Shielded lead, grid stopper, V1B's grid -----------------------------------
  wire(`M ${X_VOLW} ${Y_VOL} L ${RG.x0} ${Y_VOL}`, true);
  nodeDot(g, X_VOLW, Y_VOL, true);
  nodeDot(g, X_CW, Y_VOL, true);
  wire(`M ${X_CW} ${Y_VOL} L ${X_CW} 231`);
  capV(g, X_CW, 236);
  wire(`M ${X_CW} 241 L ${X_CW} 256`);
  groundAt(g, X_CW, 266);
  chip(g, "CW", 872, 306, "CW LEAD (EST.)", "Shielded lead CW, estimated");

  nodeDot(g, RG.x0, Y_VOL, true);
  part(resistorH(RG.x0, RG.x1, Y_VOL, 4), true);
  wire(`M ${RG.x0} ${Y_VOL} L ${RG.x0} ${RG.yCap} L ${(RG.x0 + RG.x1) / 2 - 5} ${RG.yCap}`);
  capH(g, (RG.x0 + RG.x1) / 2, RG.yCap, false);
  wire(`M ${(RG.x0 + RG.x1) / 2 + 5} ${RG.yCap} L ${RG.x1} ${RG.yCap} L ${RG.x1} ${Y_VOL}`);
  nodeDot(g, RG.x1, Y_VOL, true);
  chip(g, "RG", (RG.x0 + RG.x1) / 2, 232, "RG STOPPER", "Grid stopper RG");
  chip(g, "CG", (RG.x0 + RG.x1) / 2, 118, "CG STOPPER CAP", "Grid stopper capacitor CG");

  wire(`M ${RG.x1} ${Y_VOL} L ${X_OUT - 5} ${Y_VOL}`, true);
  nodeDot(g, X_G, Y_VOL, true);
  s("text", { class: "lbl-term", x: X_OUT - 14, y: Y_VOL - 14 }, g).textContent = "OUT";
  label(W - 6, Y_VOL + 24, "V1B grid", "end");

  // --- V1B's equivalent grid load: feedback (RF0 ∥ RFX + CFX), Miller ----------
  s("rect", { class: "leader", x: BOX.x, y: BOX.y, width: BOX.w, height: BOX.h, fill: "none" }, g);
  label(BOX.x + 8, BOX.y + 16, "V1B GRID LOAD (EQUIVALENT)");
  wire(`M ${X_G} ${Y_VOL} L ${X_G} ${Y_BUS} L ${X_RF0} ${Y_BUS}`);
  nodeDot(g, X_RFX, Y_BUS);

  wire(`M ${X_RF0} ${Y_BUS} L ${X_RF0} ${Y_BUS + 26}`);
  part(resistorV(X_RF0, Y_BUS + 26, Y_BUS + 86, 4));
  wire(`M ${X_RF0} ${Y_BUS + 86} L ${X_RF0} ${Y_BUS + 122}`);
  groundAt(g, X_RF0, Y_BUS + 132);
  chip(g, "RF0", X_RF0 + 56, Y_BUS + 56, "RF0 FEEDBACK", "Feedback load RF0");

  wire(`M ${X_RFX} ${Y_BUS} L ${X_RFX} ${Y_BUS + 20}`);
  part(resistorV(X_RFX, Y_BUS + 20, Y_BUS + 68, 4));
  wire(`M ${X_RFX} ${Y_BUS + 68} L ${X_RFX} ${Y_BUS + 95}`);
  capV(g, X_RFX, Y_BUS + 100);
  wire(`M ${X_RFX} ${Y_BUS + 105} L ${X_RFX} ${Y_BUS + 122}`);
  groundAt(g, X_RFX, Y_BUS + 132);
  chip(g, "RFX", X_RFX + 56, Y_BUS + 44, "RFX FEEDBACK", "Feedback load, bypass resistor RFX");
  chip(g, "CFX", X_RFX + 56, Y_BUS + 100, "CFX FEEDBACK", "Feedback load, bypass capacitor CFX");

  if (layout.miller) {
    nodeDot(g, X_G, Y_BUS);
    wire(`M ${X_G} ${Y_BUS} L ${X_G} ${Y_BUS + 14}`);
    contact(X_G, Y_BUS + 17);
    contact(X_G, Y_BUS + 45);
    refs.millerBlade = blade("miller");
    refs.miller = group("miller");
    wire(`M ${X_G} ${Y_BUS + 48} L ${X_G} ${Y_BUS + 87}`, false, refs.miller);
    capV(refs.miller, X_G, Y_BUS + 92);
    wire(`M ${X_G} ${Y_BUS + 97} L ${X_G} ${Y_BUS + 122}`, false, refs.miller);
    groundAt(refs.miller, X_G, Y_BUS + 132);
    chip(g, "ML", X_G + 56, Y_BUS + 30, "MILLER", "Miller capacitance switch");
    chip(g, "CM", X_G + 56, Y_BUS + 92, "CM MILLER", "Miller capacitance CM");
  }

  /**
   * @param {Object} view
   * @param {{midBoost: boolean, jazz: boolean, pab: boolean}} view.switches
   * @param {boolean} view.brightOn
   * @param {boolean} view.millerOn
   * @param {import('../models/topologies.js').StackParams} view.params
   */
  function render(view) {
    const { t, l, m, v } = view.params;
    const sw = view.switches;
    const setBlade = (el, d, closed) => {
      el.setAttribute("d", d);
      el.setAttribute("class", closed ? "part signal" : "part");
    };

    // Wipers: t, l, m, v = 1 at the top.
    const yT = T_BOT - t * (T_BOT - T_TOP);
    refs.trebleArrow.setAttribute("d", arrowPath(X_T + 8, yT, true));
    refs.outWire.setAttribute("d", `M ${X_T + 19} ${yT} L ${X_OUTW} ${yT} L ${X_OUTW} ${Y_OUT}`);

    const yB = B_BOT - l * (B_BOT - B_TOP);
    refs.bassArrow.setAttribute("d", arrowPath(X_B + 8, yB, true));
    refs.bassLead.setAttribute("d", `M ${X_B + 19} ${yB} L ${X_WB} ${yB} L ${X_WB} ${Y_PB}`);

    const yM = M_BOT - m * (M_BOT - M_TOP);
    refs.midArrow.setAttribute("d", arrowPath(X_M - 8, yM, false));
    refs.midLead.setAttribute("d", `M ${X_IN} ${Y_C3 + 5} L ${X_IN} ${yM} L ${X_M - 19} ${yM}`);

    const yV = V_BOT - v * (V_BOT - V_TOP);
    refs.volArrow.setAttribute("d", arrowPath(XV + 8, yV, true));
    refs.volWire.setAttribute("d", `M ${XV + 19} ${yV} L ${X_VOLW} ${yV} L ${X_VOLW} ${Y_VOL}`);

    // Mid Boost shorts C1B.
    const mb0 = MB.xl + 17, mb1 = MB.xr - 17;
    setBlade(refs.mbBlade, sw.midBoost ? `M ${mb0} ${MB.y} L ${mb1} ${MB.y}` : `M ${mb0} ${MB.y} L ${mb1 - 4} ${MB.y - 16}`, sw.midBoost);
    refs.c1b.setAttribute("opacity", sw.midBoost ? DIM : "1");

    // PAB opens both relay contacts: the 22M across each is then in circuit.
    setBlade(refs.paBlade, sw.pab ? `M ${X_T} ${PA.c0} L ${X_T + 14} ${PA.c1 - 4}` : `M ${X_T} ${PA.c0} L ${X_T} ${PA.c1}`, !sw.pab);
    setBlade(refs.pbBlade, sw.pab ? `M ${PB.c0} ${Y_PB} L ${PB.c1 - 4} ${Y_PB + 16}` : `M ${PB.c0} ${Y_PB} L ${PB.c1} ${Y_PB}`, !sw.pab);
    refs.pa22.setAttribute("opacity", sw.pab ? "1" : DIM);
    refs.pb22.setAttribute("opacity", sw.pab ? "1" : DIM);

    // Rock/Jazz: both poles throw together.
    setBlade(refs.rjaBlade, `M ${X_T} ${RJA.common} L ${X_T + (sw.jazz ? -RJA.dx : RJA.dx)} ${RJA.throws - 3}`, true);
    setBlade(refs.rjbBlade, `M ${RJB.common} ${Y_PB} L ${RJB.throws - 3} ${sw.jazz ? yJ : yR}`, true);
    refs.cj.setAttribute("opacity", sw.jazz ? "1" : DIM);
    refs.rj.setAttribute("opacity", sw.jazz ? "1" : DIM);

    if (refs.brightBlade) {
      const bx = XV + 71;
      setBlade(refs.brightBlade, view.brightOn ? `M ${bx} ${Y_BR} L ${bx + 30} ${Y_BR}` : `M ${bx} ${Y_BR} L ${bx + 26} ${Y_BR - 16}`, view.brightOn);
    }
    if (refs.millerBlade) {
      const y0 = Y_BUS + 17, y1 = Y_BUS + 45;
      setBlade(refs.millerBlade, view.millerOn ? `M ${X_G} ${y0} L ${X_G} ${y1}` : `M ${X_G} ${y0} L ${X_G - 14} ${y1 - 4}`, view.millerOn);
      refs.miller.setAttribute("opacity", view.millerOn ? "1" : DIM);
    }
  }

  return { width: W, height: H, knobs: KNOBS, render };
}
