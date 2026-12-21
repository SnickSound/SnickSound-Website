/**
 * Top Boost stack drawing (models/topology-topboost.js): the treble cap and
 * pot, the 100K and the two 0.022µF caps, the bass pot (a full pot, its
 * bottom lug grounded) with the 10K from its wiper to ground, and what the
 * stack drives: its mixing resistor (RX) into the phase inverter's grid,
 * the grid's load (RL) and its Miller capacitance.
 *
 * RL is the grid's bootstrapped 1M in parallel with the Normal channel's
 * mixing resistor, its volume at 0: a note says so. The coupling cap before
 * the grid is left out, as on the other amps, unmentioned.
 *
 * Wipers: the treble's rises as Treble turns up (10: at the 50pF lug). The
 * bass's falls as Bass turns up: Bass 10 puts it at the grounded lug.
 */

import {
  s, resistorH, resistorV, groundAt, nodeDot, capH, capV, arrowPath,
} from "../../../src/lab/ui/schematic-svg.js";

const W = 824;
const H = 540;
const DIM = "0.28";

// Input line from the cathode follower; the treble cap.
const Y0 = 84;
const X_IN = 136, X_C1 = 218;

// Treble pot; the out line from its wiper to the phase inverter's grid.
const X_T = 300, T_TOP = 108, T_BOT = 204, Y_OUT = 112, X_OUTW = 334;

// The 100K's foot (m), C2 to the treble pot's bottom lug (z).
const Y_M = 250, X_C2 = 218;

// Bass pot (z at its top lug, the bottom lug grounded), its wiper's lead
// down to w; C3 from m to w; the 10K from w to ground.
const X_B = 300, B_TOP = 274, B_BOT = 350;
const X_W = 260, Y_W = 420, Y_C3 = 326;
const RM_TOP = 444, RM_BOT = 492;

// The mixing resistor on the out line; the grid's load and its Miller
// capacitance; the note on what RL stands for.
const RX = Object.freeze({ x0: 396, x1: 456 });
const X_RL = 540, X_ML = 670, X_OUT = 801;
const ML = Object.freeze({ c0: Y_OUT + 26, c1: Y_OUT + 54, cap: Y_OUT + 94, gnd: Y_OUT + 142 });
const NOTE = Object.freeze({ x: 520, y: 326, dy: 18 });

const KNOBS = Object.freeze({
  treble: Object.freeze({ x: 378, y: 176 }),
  bass: Object.freeze({ x: 378, y: 336 }),
});

/**
 * @param {SVGGElement} g
 * @param {(g: SVGGElement, id: string, x: number, y: number, name: string, describe: string) => SVGGElement} chip
 * @param {{miller: boolean}} layout
 * @returns {import('./schematic.js').Drawing}
 */
export function drawTopBoost(g, chip, layout) {
  const refs = {};
  const wire = (d, signal = false, parent = g) => s("path", { class: signal ? "wire signal" : "wire", d }, parent);
  const part = (d, signal = false, parent = g) => s("path", { class: signal ? "part signal" : "part", d }, parent);
  const label = (x, y, text, anchor = "start") => {
    const t = s("text", { class: "lbl", x, y, "text-anchor": anchor }, g);
    t.textContent = text;
    return t;
  };
  const wiper = (pot) => s("path", { class: "wiper", "data-wiper": pot }, g);

  // --- Input (the cathode follower's cathode), source impedance, treble cap ---
  s("text", { class: "lbl-term", x: 14, y: Y0 + 26 }, g).textContent = "IN";
  label(14, Y0 + 44, "CF cathode");
  s("circle", { cx: 22, cy: Y0, r: 5, fill: "none", stroke: "var(--amber)", "stroke-width": 2 }, g);
  wire(`M 27 ${Y0} L 44 ${Y0}`, true);
  part(resistorH(44, 102, Y0), true);
  wire(`M 102 ${Y0} L ${X_C1 - 5} ${Y0}`, true);
  nodeDot(g, X_IN, Y0, true);
  capH(g, X_C1, Y0, true);
  wire(`M ${X_C1 + 5} ${Y0} L ${X_T} ${Y0} L ${X_T} ${T_TOP}`, true);
  chip(g, "RS", 73, 46, "R_SRC", "Source impedance");
  chip(g, "C1", X_C1, 46, "C1 TREBLE CAP", "Treble capacitor C1");

  // --- Treble pot ---------------------------------------------------------------
  part(resistorV(X_T, T_TOP, T_BOT), true);
  refs.trebleArrow = wiper("treble");
  refs.outWire = wire("", true);
  chip(g, "R1", 454, 176, "R1 TREBLE", "Treble pot R1");

  // --- The 100K to m; C2 from m to the treble pot's bottom lug -----------------
  wire(`M ${X_IN} ${Y0} L ${X_IN} 118`);
  part(resistorV(X_IN, 118, 202));
  wire(`M ${X_IN} 202 L ${X_IN} ${Y_M}`);
  nodeDot(g, X_IN, Y_M);
  chip(g, "R4", 72, 178, "R4 SLOPE", "Slope resistor R4");

  wire(`M ${X_IN} ${Y_M} L ${X_C2 - 5} ${Y_M}`);
  capH(g, X_C2, Y_M, false);
  wire(`M ${X_C2 + 5} ${Y_M} L ${X_T} ${Y_M}`);
  chip(g, "C2", X_C2, 212, "C2 BASS CAP", "Bass capacitor C2");

  // --- Bass pot: z at the top lug (with the treble pot's bottom lug), bottom lug grounded
  wire(`M ${X_T} ${T_BOT} L ${X_B} ${B_TOP}`);
  nodeDot(g, X_B, Y_M);
  part(resistorV(X_B, B_TOP, B_BOT, 5));
  wire(`M ${X_B} ${B_BOT} L ${X_B} 370`);
  groundAt(g, X_B, 380);
  refs.bassArrow = wiper("bass");
  refs.bassLead = wire("");
  chip(g, "R2", 454, 336, "R2 BASS", "Bass pot R2");

  // --- C3 from m to the bass wiper (w); the 10K from w to ground ---------------
  wire(`M ${X_IN} ${Y_M} L ${X_IN} ${Y_C3 - 5}`);
  capV(g, X_IN, Y_C3);
  wire(`M ${X_IN} ${Y_C3 + 5} L ${X_IN} ${Y_W} L ${X_W} ${Y_W}`);
  nodeDot(g, X_W, Y_W);
  chip(g, "C3", 72, Y_C3, "C3 MID CAP", "Mid capacitor C3");

  wire(`M ${X_W} ${Y_W} L ${X_W} ${RM_TOP}`);
  part(resistorV(X_W, RM_TOP, RM_BOT, 4));
  wire(`M ${X_W} ${RM_BOT} L ${X_W} ${RM_BOT + 12}`);
  groundAt(g, X_W, RM_BOT + 22);
  chip(g, "RM", 186, 470, "RM MID RES", "Mid resistor RM");

  // --- The mixing resistor, then the phase inverter's grid and its load --------
  wire(`M ${X_OUTW} ${Y_OUT} L ${RX.x0} ${Y_OUT}`, true);
  part(resistorH(RX.x0, RX.x1, Y_OUT), true);
  wire(`M ${RX.x1} ${Y_OUT} L ${X_OUT - 5} ${Y_OUT}`, true);
  chip(g, "RX", (RX.x0 + RX.x1) / 2, 72, "RX MIXING", "Mixing resistor RX");
  nodeDot(g, X_RL, Y_OUT, true);
  wire(`M ${X_RL} ${Y_OUT} L ${X_RL} 144`);
  part(resistorV(X_RL, 144, 204, 5));
  wire(`M ${X_RL} 204 L ${X_RL} 224`);
  groundAt(g, X_RL, 234);
  chip(g, "RL", 592, 174, "RL LOAD", "Load resistor RL");
  s("text", { class: "lbl-term", x: X_OUT - 29, y: Y_OUT - 14 }, g).textContent = "OUT";
  s("circle", { cx: X_OUT, cy: Y_OUT, r: 5, fill: "none", stroke: "var(--amber)", "stroke-width": 2 }, g);
  label(X_OUT - 37, Y_OUT - 14, "PI grid", "end");

  // --- Its Miller capacitance ---------------------------------------------------
  if (layout.miller) {
    nodeDot(g, X_ML, Y_OUT, true);
    wire(`M ${X_ML} ${Y_OUT} L ${X_ML} ${ML.c0 - 3}`);
    s("circle", { cx: X_ML, cy: ML.c0, r: 2.6, class: "node" }, g);
    s("circle", { cx: X_ML, cy: ML.c1, r: 2.6, class: "node" }, g);
    refs.millerBlade = s("path", { class: "part", "data-blade": "miller" }, g);
    refs.miller = s("g", { "data-switched": "miller" }, g);
    wire(`M ${X_ML} ${ML.c1 + 3} L ${X_ML} ${ML.cap - 5}`, false, refs.miller);
    capV(refs.miller, X_ML, ML.cap);
    wire(`M ${X_ML} ${ML.cap + 5} L ${X_ML} ${ML.gnd - 10}`, false, refs.miller);
    groundAt(refs.miller, X_ML, ML.gnd);
    chip(g, "ML", X_ML + 56, (ML.c0 + ML.c1) / 2, "MILLER", "Miller capacitance switch");
    chip(g, "CM", X_ML + 56, ML.cap + 2, "CM MILLER", "Miller capacitance CM");
  }

  // --- What RL stands for --------------------------------------------------------
  ["RL is the PI's bootstrapped input", "(1.91M) in parallel with the Normal", "channel's 220k mixing resistor, its",
    "volume at 0."]
    .forEach((line, i) => label(NOTE.x, NOTE.y + i * NOTE.dy, line).setAttribute("data-note", "load"));

  /**
   * @param {Object} view
   * @param {boolean} view.millerOn
   * @param {import('../models/topologies.js').StackParams} view.params
   */
  function render(view) {
    const { t, l } = view.params;

    // Treble: t = 1 at the top lug (the 50pF).
    const yT = T_BOT - t * (T_BOT - T_TOP);
    refs.trebleArrow.setAttribute("d", arrowPath(X_T + 8, yT, true));
    refs.outWire.setAttribute("d", `M ${X_T + 19} ${yT} L ${X_OUTW} ${yT} L ${X_OUTW} ${Y_OUT}`);

    // Bass: l is the share from the top lug (z), so l = 1 at the grounded lug.
    const yB = B_TOP + l * (B_BOT - B_TOP);
    refs.bassArrow.setAttribute("d", arrowPath(X_B - 8, yB, false));
    refs.bassLead.setAttribute("d", `M ${X_B - 19} ${yB} L ${X_W} ${yB} L ${X_W} ${Y_W}`);

    if (refs.millerBlade) {
      const on = view.millerOn;
      refs.millerBlade.setAttribute("d", on ? `M ${X_ML} ${ML.c0} L ${X_ML} ${ML.c1}` : `M ${X_ML} ${ML.c0} L ${X_ML - 14} ${ML.c1 - 4}`);
      refs.millerBlade.setAttribute("class", on ? "part signal" : "part");
      refs.miller.setAttribute("opacity", on ? "1" : DIM);
    }
  }

  return { width: W, height: H, knobs: KNOBS, render };
}
