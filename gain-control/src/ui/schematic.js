/**
 * The gain control's drawing, signal left to right: the pedal in front, V1, the network, V2's grid.
 * Here that of most circuits (models/topology-gain.js): the coupling cap, the bleed, the peaker, the
 * Gain pot with the bright branch over it, then what loads its wiper. The Mark's is in schematic-stack.js.
 *
 * An on/off branch is always drawn, faint while out of the circuit, with a chip
 * to put it in. The peaker and the bright branch have a chip for what they are
 * made of; their parts have chips only while in use. The pedal is a switch itself, with a chip for which one.
 */

import { s, resistorV, resistorH, groundAt, nodeDot, capH, createChips } from "../../../src/lab/ui/schematic-svg.js";
import { W, X_V1, Y_S, Y_W, createPens, drawOut, drawV1, gainWiper, levelNote } from "./schematic-pens.js";
import { drawStack } from "./schematic-stack.js";

export { PEDAL_CHIP } from "./schematic-pens.js";

const H = 466;
const X_CC = 300;
const DROP = Object.freeze({ y0: 215, y1: 275, gnd: 295, chip: 340 });    // parts from the signal to ground
const X_RB = 365, X_RPAR = 548, X_CT = 640;
const PEAK = Object.freeze({ x0: 396, x1: 516, y: 130 });
const X_POT = 725, POT = Object.freeze({ y0: 200, y1: 300 }), X_WIPER = 762;
const BRIGHT = Object.freeze({ x0: 690, x1: 846, y: 70, yR: 122, sw0: 792, sw1: 820 });
const X_RSH = 794, X_CD = 880;
const RG = Object.freeze({ x0: 896, x1: 956 }), X_CM = 970;

/**
 * A circuit's drawing: its size, and `render(view)` for its wipers, blades and readings.
 * @typedef {{ width: number, height: number, render: (view: Object) => void }} Drawing
 */

/**
 * @param {SVGGElement} g
 * @param {(g: SVGGElement, id: string, x: number, y: number, name: string, describe: string) => SVGGElement} addChip
 * @param {() => void} onPedal  the pedal clicked
 * @param {{ topology: string, branches: Object<string, boolean>, peaker: string, bright: string }} layout
 * @returns {Drawing}
 */
function drawGain(g, addChip, onPedal, { topology, branches, peaker, bright }) {
  const pens = createPens(g, addChip, topology), { chip, wire, partPath, cap, branch, drop, wiperDrop, contacts } = pens;
  const v1 = drawV1(g, pens, onPedal, { branches, hasPlateCap: true });

  // --- The coupling cap and the bleed -----------------------------------------------
  wire(`M ${X_V1} ${Y_S} L ${X_CC - 5} ${Y_S}`, true);
  cap("CC", capH(g, X_CC, Y_S, true));
  wire(`M ${X_CC + 5} ${Y_S} L ${PEAK.x0} ${Y_S}`, true);
  chip(g, "CC", X_CC - 6, 240, "CC COUPLING");
  drop("RB", "R", branches.bleed, X_RB, Y_S, DROP, "RB BLEED");

  // --- The peaker -------------------------------------------------------------------
  const xMid = (PEAK.x0 + PEAK.x1) / 2;
  chip(g, "PK", xMid, 32, "PEAKER");
  const alone = peaker === "c", peakerCap = peaker === "rc" || alone;   // alone, the cap carries the signal
  if (peaker === "off") wire(`M ${PEAK.x0} ${Y_S} L ${PEAK.x1} ${Y_S}`, true);
  else {
    const rk = branch(!alone);
    wire(`M ${PEAK.x0} ${Y_S} L ${PEAK.x0 + 24} ${Y_S}`, !alone, rk);
    partPath("RPK", resistorH(PEAK.x0 + 24, PEAK.x1 - 24, Y_S), !alone, rk);
    wire(`M ${PEAK.x1 - 24} ${Y_S} L ${PEAK.x1} ${Y_S}`, !alone, rk);
    if (!alone) chip(g, "RPK", xMid, 236, "RPK PEAKER");
  }
  const pk = branch(peakerCap);
  if (peaker === "rc") for (const x of [PEAK.x0, PEAK.x1]) nodeDot(g, x, Y_S, true);
  if (peakerCap) chip(g, "CPK", xMid, 90, "CPK PEAKER");
  wire(`M ${PEAK.x0} ${Y_S} L ${PEAK.x0} ${PEAK.y} L ${xMid - 5} ${PEAK.y}`, alone, pk);
  cap("CPK", capH(pk, xMid, PEAK.y, alone));
  wire(`M ${xMid + 5} ${PEAK.y} L ${PEAK.x1} ${PEAK.y} L ${PEAK.x1} ${Y_S}`, alone, pk);

  // --- The pot, and what sits across it ---------------------------------------------
  wire(`M ${PEAK.x1} ${Y_S} L ${X_POT} ${Y_S} L ${X_POT} ${POT.y0}`, true);
  drop("RPAR", "R", branches.potLoad, X_RPAR, Y_S, DROP, "RPAR LOAD");
  drop("CT", "C", branches.topCap, X_CT, Y_S, DROP, "CT TOP CAP");
  partPath("RGP", resistorV(X_POT, POT.y0, POT.y1, 6), true, g);
  wire(`M ${X_POT} ${POT.y1} L ${X_POT} 312`);
  groundAt(g, X_POT, 322);
  chip(g, "RGP", X_POT - 10, 366, "RGP GAIN");
  const setGain = gainWiper(g, pens, { x: X_POT, ...POT, to: X_WIPER });

  // --- The bright branch, from the pot's top to its wiper ------------------------------
  const hasCap = bright === "cap" || bright === "series" || bright === "parallel", hasR = bright === "parallel" || bright === "resistor";
  chip(g, "BR", 876, 32, "BRIGHT");
  let setBright = null;
  const rung = branch(hasCap || hasR);
  if (hasCap || hasR) for (const [x, y] of [[BRIGHT.x0, Y_S], [BRIGHT.x1, Y_W]]) nodeDot(g, x, y, true);
  if (hasCap || !hasR) {
    // The cap, its switch, and the series resistor on the way down to the wiper.
    wire(`M ${BRIGHT.x0} ${Y_S} L ${BRIGHT.x0} ${BRIGHT.y} L 740 ${BRIGHT.y}`, false, rung);
    cap("CB", capH(rung, 745, BRIGHT.y, false));
    wire(`M 750 ${BRIGHT.y} L ${BRIGHT.sw0 - 3} ${BRIGHT.y}`, false, rung);
    setBright = contacts("bright", [BRIGHT.sw0, BRIGHT.y, BRIGHT.sw1, BRIGHT.y], rung);
    if (bright === "series") {
      wire(`M ${BRIGHT.sw1 + 3} ${BRIGHT.y} L ${BRIGHT.x1} ${BRIGHT.y} L ${BRIGHT.x1} 96`);
      partPath("RBS", resistorV(BRIGHT.x1, 96, 160, 4), false, g);
      wire(`M ${BRIGHT.x1} 160 L ${BRIGHT.x1} ${Y_W}`);
      chip(g, "RBS", 904, 132, "RBS SERIES");
    } else wire(`M ${BRIGHT.sw1 + 3} ${BRIGHT.y} L ${BRIGHT.x1} ${BRIGHT.y} L ${BRIGHT.x1} ${Y_W}`, false, rung);
    if (hasCap) chip(g, "CB", 745, 32, "CB BRIGHT CAP");
  }
  if (hasR) {
    if (hasCap) for (const x of [BRIGHT.x0, BRIGHT.x1]) nodeDot(g, x, BRIGHT.yR);
    wire(`M ${BRIGHT.x0} ${hasCap ? BRIGHT.yR : Y_S} L ${BRIGHT.x0} ${BRIGHT.yR} L 735 ${BRIGHT.yR}`);
    partPath("RBP", resistorH(735, 805, BRIGHT.yR, 4), false, g);
    wire(`M 805 ${BRIGHT.yR} L ${BRIGHT.x1} ${BRIGHT.yR} L ${BRIGHT.x1} ${hasCap ? BRIGHT.yR : Y_W}`);
    chip(g, "RBP", 784, 164, "RBP PARALLEL");
  }

  // --- The wiper's line to V2's grid ---------------------------------------------------
  wire(`M ${X_WIPER} ${Y_W} L ${RG.x0} ${Y_W}`, true);
  wiperDrop("RSH", "R", branches.wiperLoad, X_RSH, "RSH SHUNT");
  wiperDrop("CD", "C", branches.dullCap, X_CD, "CD DULL CAP");
  if (branches.stopper) partPath("RG", resistorH(RG.x0, RG.x1, Y_W, 4), true, g);
  else wire(`M ${RG.x0} ${Y_W} L ${RG.x1} ${Y_W}`, true);
  chip(g, "RG", (RG.x0 + RG.x1) / 2 - 10, 206, "RG STOPPER");
  drawOut(g, pens, RG.x1);
  wiperDrop("CM", "C", branches.miller, X_CM, "CM MILLER");
  const setLevel = levelNote(pens, 322, 448);

  return {
    width: W, height: H,
    /**
     * @param {Object} view
     * @param {Object<string, number>} view.pots  each pot's fraction (config.js), ground to wiper
     * @param {boolean} view.brightOn
     * @param {{ on: boolean, idle: boolean, name: string, tip: string }} view.pedal
     *        `idle`: nothing for it to push, so neither it nor its chip answers
     * @param {string} view.levelNote  @param {string} view.plateNote
     */
    render({ pots, brightOn, pedal, levelNote: level, plateNote }) {
      v1.render(pedal, plateNote);
      setGain(pots.gain);
      setBright?.(brightOn && hasCap);
      setLevel(level);
    },
  };
}

const DRAWINGS = Object.freeze({ gain: drawGain, stack: drawStack });

/**
 * @param {HTMLElement} host
 * @param {{ onChip: (id: string, chip: SVGGElement) => void, onPedal: () => void, label: string }} o
 */
export function createSchematic(host, { onChip, onPedal, label }) {
  const svg = s("svg", { class: "schematic", viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": label });
  host.prepend(svg);
  const { chip, setChip, map: chips } = createChips(onChip);
  let layoutKey = "";
  /** @type {Drawing | null} */
  let drawing = null;

  return {
    /**
     * @param {Object} view  a drawing's, with
     * @param {Object} view.layout  the circuit and what is in it: redrawn only when it changes
     * @param {Object<string, {text: string, modified: boolean, differs: string|false}>} [view.labels]  by chip id
     */
    render(view) {
      const key = JSON.stringify(view.layout);
      if (key !== layoutKey) {
        layoutKey = key;
        svg.replaceChildren();
        chips.clear();
        drawing = DRAWINGS[view.layout.topology](s("g", {}, svg), chip, onPedal, view.layout);
        svg.setAttribute("viewBox", `0 0 ${drawing.width} ${drawing.height}`);
        host.style.setProperty("--schem-w", String(drawing.width));
      }
      drawing.render(view);
      for (const [id, l] of Object.entries(view.labels ?? {})) setChip(id, l.text, l.modified, l.differs);
    },
    setExpanded(id, on) { chips.get(id)?.grp.setAttribute("aria-expanded", String(on)); },
    chip: (id) => chips.get(id)?.grp ?? null,
  };
}
