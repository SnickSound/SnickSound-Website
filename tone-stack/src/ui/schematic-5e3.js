/**
 * 5E3 Deluxe stack drawing (models/topology-5e3.js), laid out as the factory
 * drawing: V1B (Bright) above the shared cathode, V1A (Normal) below it,
 * mirrored. Each plate's coupling cap feeds its volume's wiper; both volumes
 * meet V2A's grid on one line, the Bright's grounded lug on top and the
 * Normal's at the bottom. The Tone pot's wiper is on that line: its top end
 * through CB to the Bright wiper, its bottom end through CT to ground.
 *
 * The played input (the INPUT chip: Bright or Normal Hi) reaches its
 * triode's grid through 34K; the other channel's jacks are empty, so the
 * idle grid goes to ground through 34K: each is the channel's two 68K grid
 * resistors in parallel, and neither is in the stack (the input is the
 * played triode's drive). The signal path is lit on the played side. Fixed
 * parts carry plain labels, their values from the preset; editable ones
 * carry chips. A note says what 0 dB is: the played triode's plate, unloaded.
 *
 * Wipers: the Bright volume's falls as it turns up (10: at the grid end, on
 * the bottom lug). The Normal volume's and the Tone's rise (10: at the grid
 * end; at CB's end).
 *
 * Each drawn part carries its netlist id (`data-el`), each triode's leads
 * their pin (`data-pin`), and the plate resistors' B+ ends `data-rail`
 * (AC ground in the stack): the browser checks rebuild the drawn nets from
 * them and compare them with the stack's netlist.
 */

import {
  s, resistorH, resistorV, groundAt, nodeDot, capH, capV, arrowPath,
} from "./schematic-svg.js";
import { formatResistance, formatCapacitance } from "../models/units.js";

const W = 1000;
const H = 600;
const DIM = "0.28";

// V1: both triodes on one x, mirrored about the shared cathode's line.
const X_TUBE = 200, R_TUBE = 32;
const Y_V1B = 196, Y_V1A = 404, Y_K = 300;
// Plate lines (pB, pA): each plate resistor to B+, each coupling cap.
const Y_PB = 110, Y_PA = 490;
const RA = Object.freeze({ b0: 96, b1: 44, a0: 504, a1: 556 });
const X_CC = 300;
// The input's 34K into the played grid; the idle grid's 34K to ground; the
// INPUT chip between the triodes, in one place for both inputs.
const R_IN = Object.freeze({ x0: 44, x1: 102 });
const X_GA = 120;
const IN_CHIP = Object.freeze({ x: 62, y: 300 });
// The shared cathode: RK1 over CK1, to ground.
const K = Object.freeze({ x0: 240, x1: 320, yR: 280, yC: 320 });
// The Tone pot (tt at its top, tb at its bottom), CB above it, CT below;
// its wiper's lead to V2A's grid line.
const X_TN = 500, TN_TOP = 230, TN_BOT = 330, Y_CB = 170, Y_CT = 370;
const X_TW = 540;
// The volumes on the grid line (x): the Bright's grounded lug on top, the
// Normal's at the bottom; each wiper's lead from its coupling cap's line.
const X_V = 700, VB_TOP = 70, VB_BOT = 170, VN_TOP = 390, VN_BOT = 490;
const X_VW = 660;
// V2A's grid: its line, the Miller switch and CM, the output; the note on
// the plot's 0 dB (first line, line spacing).
const Y_G = 280;
const X_ML = 860, X_OUT = 980;
const ML = Object.freeze({ c0: Y_G + 26, c1: Y_G + 54, cap: Y_G + 94, gnd: Y_G + 142 });
const NOTE = Object.freeze({ x: 736, y: 548, dy: 18 });

const KNOBS = Object.freeze({
  brightVolume: Object.freeze({ x: 770, y: 120 }),
  normalVolume: Object.freeze({ x: 770, y: 440 }),
  tone: Object.freeze({ x: 436, y: 280 }),
});

/** A ground symbol drawn upwards: its bars at y and above, its lead from y + 10. */
function groundUp(g, x, y) {
  s("path", { class: "gnd", d: `M ${x} ${y + 10} L ${x} ${y} M ${x - 12} ${y} L ${x + 12} ${y} M ${x - 7} ${y - 5} L ${x + 7} ${y - 5} M ${x - 3} ${y - 10} L ${x + 3} ${y - 10}` }, g);
}

/**
 * A triode: envelope, plate, dashed grid and cathode. `flip` puts the plate
 * at the bottom. `signal` marks its grid and plate as on the signal path.
 * Its leads leave the envelope at the top and bottom (x) and on the left (grid).
 */
function triode(g, x, y, { flip = false, signal = false, name }) {
  const d = flip ? -1 : 1;
  const yP = y - 16 * d, yC = y + 16 * d;
  const sig = signal ? "part signal" : "part";
  const grp = s("g", { "data-tube": name }, g);
  s("circle", { class: "part", cx: x, cy: y, r: R_TUBE }, grp);
  s("path", { class: sig, d: `M ${x - 12} ${yP} L ${x + 12} ${yP} M ${x} ${yP} L ${x} ${y - R_TUBE * d}`, "data-pin": "plate" }, grp);
  s("path", { class: sig, d: `M ${x - R_TUBE} ${y} L ${x - 15} ${y}`, "data-pin": "grid" }, grp);
  s("path", { class: sig, d: `M ${x - 13} ${y} L ${x + 13} ${y}`, "stroke-dasharray": "4 3" }, grp);
  s("path", { class: "part", d: `M ${x - 12} ${yC + 4 * d} L ${x - 12} ${yC} L ${x + 12} ${yC} L ${x + 12} ${yC + 4 * d} M ${x} ${yC} L ${x} ${y + R_TUBE * d}`, "data-pin": "cathode" }, grp);
}

/**
 * @param {SVGGElement} g
 * @param {(g: SVGGElement, id: string, x: number, y: number, name: string, describe: string) => SVGGElement} chip
 * @param {{miller: boolean, drive?: "normal"}} layout  `drive` the stack's option: absent, the Bright input
 * @returns {import('./schematic.js').Drawing}
 */
export function drawTweed5e3(g, chip, layout) {
  const refs = {};
  const wire = (d, signal = false, parent = g) => s("path", { class: signal ? "wire signal" : "wire", d }, parent);
  const part = (d, signal = false, parent = g) => s("path", { class: signal ? "part signal" : "part", d }, parent);
  const label = (x, y, text, anchor = "start", parent = g) => {
    const t = s("text", { class: "lbl", x, y, "text-anchor": anchor }, parent);
    t.textContent = text;
    return t;
  };
  // A fixed part's value, set from the preset on render.
  const fixedLabel = (id, x, y, anchor) => {
    const t = label(x, y, "", anchor);
    t.dataset.fixed = id;
    return t;
  };
  const wiper = (pot) => s("path", { class: "wiper", "data-wiper": pot }, g);
  // A drawn part's element id in the stack's netlist (a pot: its own id).
  const tag = (e, id) => { e.dataset.el = id; return e; };

  // The played triode (its grid takes the input) and the idle one: V1B on the Bright input.
  const normal = layout.drive === "normal", bright = !normal;
  const yIn = normal ? Y_V1A : Y_V1B, yIdle = normal ? Y_V1B : Y_V1A;

  // --- The played input, its 34K; the INPUT chip -------------------------------------
  s("text", { class: "lbl-term", x: 14, y: yIn + 26 }, g).textContent = "IN";
  label(14, yIn + 44, normal ? "Normal Hi" : "Bright Hi");
  s("circle", { cx: 22, cy: yIn, r: 5, fill: "none", stroke: "var(--amber)", "stroke-width": 2 }, g);
  wire(`M 27 ${yIn} L ${R_IN.x0} ${yIn}`, true);
  part(resistorH(R_IN.x0, R_IN.x1, yIn), true);
  label((R_IN.x0 + R_IN.x1) / 2, yIn - 14, "68k ∥ 68k", "middle");
  wire(`M ${R_IN.x1} ${yIn} L ${X_TUBE - R_TUBE} ${yIn}`, true);
  chip(g, "NI", IN_CHIP.x, IN_CHIP.y, "INPUT", "Input switch");

  // --- V1B above the cathode, V1A below it -----------------------------------------
  triode(g, X_TUBE, Y_V1B, { signal: bright, name: "V1B" });
  label(X_TUBE + R_TUBE + 8, Y_V1B - 4, "V1B");
  label(X_TUBE + R_TUBE + 8, Y_V1B + 12, "BRIGHT");
  triode(g, X_TUBE, Y_V1A, { flip: true, signal: normal, name: "V1A" });
  label(X_TUBE + R_TUBE + 8, Y_V1A - 4, "V1A");
  label(X_TUBE + R_TUBE + 8, Y_V1A + 12, "NORMAL");
  label(X_TUBE - 12, Y_K + 4, "12AY7", "end");

  // --- The idle grid, to ground through 34K: away from the cathode (down from V1A, up from V1B) ---
  const dy = normal ? -1 : 1;
  wire(`M ${X_TUBE - R_TUBE} ${yIdle} L ${X_GA} ${yIdle} L ${X_GA} ${yIdle + 16 * dy}`);
  part(resistorV(X_GA, yIdle + 16 * dy, yIdle + 66 * dy, 4));
  wire(`M ${X_GA} ${yIdle + 66 * dy} L ${X_GA} ${yIdle + 76 * dy}`);
  if (normal) groundUp(g, X_GA, yIdle - 86);
  else groundAt(g, X_GA, yIdle + 86);
  label(X_GA - 14, yIdle + 41 * dy + 4, "68k ∥ 68k", "end");

  // --- The shared cathode: RK1 ∥ CK1 -----------------------------------------------
  wire(`M ${X_TUBE} ${Y_V1B + R_TUBE} L ${X_TUBE} ${Y_V1A - R_TUBE}`);
  nodeDot(g, X_TUBE, Y_K);
  wire(`M ${X_TUBE} ${Y_K} L ${K.x0} ${Y_K}`);
  nodeDot(g, K.x0, Y_K);
  wire(`M ${K.x0} ${K.yR} L ${K.x0} ${K.yC}`);
  const xKm = (K.x0 + K.x1) / 2;
  wire(`M ${K.x0} ${K.yR} L ${K.x0 + 14} ${K.yR}`);
  tag(part(resistorH(K.x0 + 14, K.x1 - 14, K.yR, 4, 6)), "RK1");
  wire(`M ${K.x1 - 14} ${K.yR} L ${K.x1} ${K.yR} L ${K.x1} ${K.yC + 16}`);
  fixedLabel("RK1", xKm, K.yR - 14, "middle");
  wire(`M ${K.x0} ${K.yC} L ${xKm - 5} ${K.yC}`);
  tag(capH(g, xKm, K.yC, false), "CK1");
  wire(`M ${xKm + 5} ${K.yC} L ${K.x1} ${K.yC}`);
  nodeDot(g, K.x1, K.yC);
  groundAt(g, K.x1, K.yC + 26);
  fixedLabel("CK1", xKm, K.yC + 30, "middle");

  // --- Plates: each plate resistor to B+ -------------------------------------------
  wire(`M ${X_TUBE} ${Y_V1B - R_TUBE} L ${X_TUBE} ${Y_PB}`, bright);
  nodeDot(g, X_TUBE, Y_PB, bright);
  wire(`M ${X_TUBE} ${Y_PB} L ${X_TUBE} ${RA.b0}`);
  tag(part(resistorV(X_TUBE, RA.b0, RA.b1, 4)), "RAB");
  wire(`M ${X_TUBE} ${RA.b1} L ${X_TUBE} ${RA.b1 - 10}`).dataset.rail = "B+";
  label(X_TUBE, RA.b1 - 16, "B+", "middle");
  fixedLabel("RA1", X_TUBE - 14, (RA.b0 + RA.b1) / 2 + 4, "end");

  wire(`M ${X_TUBE} ${Y_V1A + R_TUBE} L ${X_TUBE} ${Y_PA}`, normal);
  nodeDot(g, X_TUBE, Y_PA, normal);
  wire(`M ${X_TUBE} ${Y_PA} L ${X_TUBE} ${RA.a0}`);
  tag(part(resistorV(X_TUBE, RA.a0, RA.a1, 4)), "RAA");
  wire(`M ${X_TUBE} ${RA.a1} L ${X_TUBE} ${RA.a1 + 10}`).dataset.rail = "B+";
  label(X_TUBE, RA.a1 + 26, "B+", "middle");
  fixedLabel("RA1", X_TUBE - 14, (RA.a0 + RA.a1) / 2 + 4, "end");

  // --- The coupling caps; the Bright wiper's line (xB), CB's tap on it --------------
  wire(`M ${X_TUBE} ${Y_PB} L ${X_CC - 5} ${Y_PB}`, bright);
  tag(capH(g, X_CC, Y_PB, bright), "CCB");
  wire(`M ${X_CC + 5} ${Y_PB} L ${X_VW} ${Y_PB}`, bright);
  chip(g, "CCB", X_CC, 72, "CCB BRIGHT COUPLING", "Bright coupling capacitor CCB");

  wire(`M ${X_TUBE} ${Y_PA} L ${X_CC - 5} ${Y_PA}`, normal);
  tag(capH(g, X_CC, Y_PA, normal), "CCN");
  wire(`M ${X_CC + 5} ${Y_PA} L ${X_VW} ${Y_PA}`, normal);
  chip(g, "CCN", X_CC, 534, "CCN NORMAL COUPLING", "Normal coupling capacitor CCN");

  // --- The Tone network: CB from xB to tt, the pot, CT from tb to ground --------------
  nodeDot(g, X_TN, Y_PB, bright);
  wire(`M ${X_TN} ${Y_PB} L ${X_TN} ${Y_CB - 5}`);
  tag(capV(g, X_TN, Y_CB), "CB");
  wire(`M ${X_TN} ${Y_CB + 5} L ${X_TN} ${TN_TOP}`);
  chip(g, "CB", 420, Y_CB, "CB BRIGHT CAP", "Bright capacitor CB");

  tag(part(resistorV(X_TN, TN_TOP, TN_BOT, 5)), "RTN");
  refs.toneArrow = wiper("tone");
  refs.toneLead = wire("");
  wire(`M ${X_TW} ${Y_G} L ${X_V} ${Y_G}`);
  chip(g, "RTN", 614, 336, "RTN TONE", "Tone pot RTN");

  wire(`M ${X_TN} ${TN_BOT} L ${X_TN} ${Y_CT - 5}`);
  tag(capV(g, X_TN, Y_CT), "CT");
  wire(`M ${X_TN} ${Y_CT + 5} L ${X_TN} ${Y_CT + 22}`);
  groundAt(g, X_TN, Y_CT + 32);
  chip(g, "CT", 420, 380, "CT SHUNT CAP", "Tone shunt capacitor CT");

  // --- The volumes on V2A's grid line ----------------------------------------------
  wire(`M ${X_V} ${VB_TOP} L ${X_V} ${VB_TOP - 8}`);
  groundUp(g, X_V, VB_TOP - 18);
  tag(part(resistorV(X_V, VB_TOP, VB_BOT, 6), bright), "RVB");
  refs.brightArrow = wiper("brightVolume");
  refs.brightLead = wire("", bright);
  chip(g, "RVB", 590, 150, "RVB BRIGHT VOL", "Bright volume pot RVB");

  wire(`M ${X_V} ${VB_BOT} L ${X_V} ${Y_G}`, bright);
  nodeDot(g, X_V, Y_G, true);
  wire(`M ${X_V} ${Y_G} L ${X_V} ${VN_TOP}`, normal);

  tag(part(resistorV(X_V, VN_TOP, VN_BOT, 6), normal), "RVN");
  wire(`M ${X_V} ${VN_BOT} L ${X_V} ${VN_BOT + 12}`);
  groundAt(g, X_V, VN_BOT + 22);
  refs.normalArrow = wiper("normalVolume");
  refs.normalLead = wire("", normal);
  chip(g, "RVN", 590, 440, "RVN NORMAL VOL", "Normal volume pot RVN");

  // --- V2A's grid --------------------------------------------------------------------
  wire(`M ${X_V} ${Y_G} L ${X_OUT - 5} ${Y_G}`, true);
  s("text", { class: "lbl-term", x: X_OUT - 29, y: Y_G - 14 }, g).textContent = "OUT";
  s("circle", { cx: X_OUT, cy: Y_G, r: 5, fill: "none", stroke: "var(--amber)", "stroke-width": 2 }, g);
  label(X_OUT - 37, Y_G - 14, "V2A grid", "end");

  // --- Its Miller capacitance -------------------------------------------------------
  if (layout.miller) {
    nodeDot(g, X_ML, Y_G, true);
    wire(`M ${X_ML} ${Y_G} L ${X_ML} ${ML.c0 - 3}`);
    s("circle", { cx: X_ML, cy: ML.c0, r: 2.6, class: "node" }, g);
    s("circle", { cx: X_ML, cy: ML.c1, r: 2.6, class: "node" }, g);
    refs.millerBlade = s("path", { class: "part", "data-blade": "miller" }, g);
    refs.miller = s("g", { "data-switched": "miller" }, g);
    wire(`M ${X_ML} ${ML.c1 + 3} L ${X_ML} ${ML.cap - 5}`, false, refs.miller);
    tag(capV(refs.miller, X_ML, ML.cap), "CM");
    wire(`M ${X_ML} ${ML.cap + 5} L ${X_ML} ${ML.gnd - 10}`, false, refs.miller);
    groundAt(refs.miller, X_ML, ML.gnd);
    chip(g, "ML", X_ML + 56, (ML.c0 + ML.c1) / 2, "MILLER", "Miller capacitance switch");
    chip(g, "CM", X_ML + 56, ML.cap + 2, "CM MILLER", "Miller capacitance CM");
  }

  // --- What 0 dB is on the plot ----------------------------------------------------
  [`0 dB on the plot is ${normal ? "V1A" : "V1B"}'s`, "plate, unloaded: about 30 dB", "above its grid."]
    .forEach((line, i) => label(NOTE.x, NOTE.y + i * NOTE.dy, line).setAttribute("data-note", "level"));

  const fixed = [...g.querySelectorAll("[data-fixed]")];

  /**
   * @param {Object} view
   * @param {boolean} view.millerOn
   * @param {import('../models/topologies.js').StackParams} view.params
   */
  function render(view) {
    const p = view.params;

    // Bright volume: vb is the share from its grounded (top) lug, so 1 at the grid end.
    const yB = VB_TOP + p.vb * (VB_BOT - VB_TOP);
    refs.brightArrow.setAttribute("d", arrowPath(X_V - 8, yB, false));
    refs.brightLead.setAttribute("d", `M ${X_VW} ${Y_PB} L ${X_VW} ${yB} L ${X_V - 19} ${yB}`);

    // Normal volume: vn from its grounded (bottom) lug.
    const yN = VN_BOT - p.vn * (VN_BOT - VN_TOP);
    refs.normalArrow.setAttribute("d", arrowPath(X_V - 8, yN, false));
    refs.normalLead.setAttribute("d", `M ${X_VW} ${Y_PA} L ${X_VW} ${yN} L ${X_V - 19} ${yN}`);

    // Tone: tn from CT's (bottom) end, so 1 at CB's end.
    const yT = TN_BOT - p.tn * (TN_BOT - TN_TOP);
    refs.toneArrow.setAttribute("d", arrowPath(X_TN + 8, yT, true));
    refs.toneLead.setAttribute("d", `M ${X_TN + 19} ${yT} L ${X_TW} ${yT} L ${X_TW} ${Y_G}`);

    for (const t of fixed) {
      const id = t.dataset.fixed;
      t.textContent = id === "CK1" ? formatCapacitance(p[id]) : formatResistance(p[id]);
    }

    if (refs.millerBlade) {
      const on = view.millerOn;
      refs.millerBlade.setAttribute("d", on ? `M ${X_ML} ${ML.c0} L ${X_ML} ${ML.c1}` : `M ${X_ML} ${ML.c0} L ${X_ML - 14} ${ML.c1 - 4}`);
      refs.millerBlade.setAttribute("class", on ? "part signal" : "part");
      refs.miller.setAttribute("opacity", on ? "1" : DIM);
    }
  }

  return { width: W, height: H, knobs: KNOBS, render };
}
