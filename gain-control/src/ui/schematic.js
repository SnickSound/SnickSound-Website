/**
 * The gain control's drawing (models/topology-gain.js), signal left to right:
 * the pedal in front, V1, the coupling cap, the bleed, the peaker, the Gain pot with the bright
 * branch over it, then what loads its wiper, up to V2's grid.
 *
 * An on/off branch is always drawn, faint while out of the circuit, with a chip
 * to put it in. The peaker and the bright branch have a chip for what they are
 * made of; their parts have chips only while in use. The pedal is a switch itself, with a chip for which one.
 *
 * Each drawn part carries its netlist id (`data-el`), each of V1's leads its
 * pin, V1's supply `data-rail` (AC ground) and what is out of the circuit
 * `data-out`: the browser checks rebuild the drawn nets and compare them with
 * the netlist.
 */

import {
  s, resistorV, resistorH, groundAt, nodeDot, capH, capV, arrowPath, createChips,
} from "../../../src/lab/ui/schematic-svg.js";
import { B_PLUS, partOf } from "../models/parts.js";

const W = 1030, H = 466;
const FAINT = "0.28";

const Y_S = 190;                       // the signal, plate to pot
const Y_W = 250;                       // the wiper's line, to V2's grid
const X_V1 = 110, Y_V1 = 300, R_V1 = 32;
const Y_RAIL = 100, Y_K = 356, X_BY = 185;   // X_BY: the caps across RP and RK
const PEDAL = Object.freeze({ x: 37, y: 280, w: 30, h: 38, chip: 353 });   // on the wire into V1's grid
const X_CC = 300;
const DROP = Object.freeze({ y0: 215, y1: 275, gnd: 295, chip: 340 });    // parts from the signal to ground
const WDROP = Object.freeze({ y0: 275, y1: 335, gnd: 355, chip: 407 });   // and from the wiper's line
const X_RB = 365, X_RPAR = 548, X_CT = 640;
const PEAK = Object.freeze({ x0: 396, x1: 516, y: 130 });
const X_POT = 725, POT = Object.freeze({ y0: 200, y1: 300 }), X_WIPER = 762;
const BRIGHT = Object.freeze({ x0: 690, x1: 846, y: 70, yR: 122, sw0: 792, sw1: 820 });
const X_RSH = 794, X_CD = 880;
const RG = Object.freeze({ x0: 896, x1: 956 }), X_CM = 970, X_OUT = 1016;

/** The chip for which pedal: not a part of the circuit, unlike the rest. */
export const PEDAL_CHIP = "PEDAL";
const MODE_NAMES = Object.freeze({ PK: "Peaker", BR: "Bright", [PEDAL_CHIP]: "Pedal" });
/** A chip's name for screen readers. */
const spoken = (id) => MODE_NAMES[id] ?? (id === B_PLUS ? partOf(id).name : `${partOf(id).name} ${id}`);

/**
 * @param {SVGGElement} g
 * @param {(g: SVGGElement, id: string, x: number, y: number, name: string, describe: string) => SVGGElement} addChip
 * @param {() => void} onPedal  the pedal clicked
 * @param {{branches: Object<string, boolean>, peaker: string, bright: string}} layout
 */
function draw(g, addChip, onPedal, { branches, peaker, bright }) {
  const chip = (parent, id, x, y, name) => addChip(parent, id, x, y, name, spoken(id));
  const wire = (d, signal = false, parent = g) => s("path", { class: signal ? "wire signal" : "wire", d }, parent);
  const partPath = (id, d, signal, parent) => s("path", { class: signal ? "part signal" : "part", d, "data-el": id }, parent);
  const cap = (id, path) => { path.dataset.el = id; return path; };
  /** What is left out is drawn faint, in its own group. */
  const branch = (on) => (on ? g : s("g", { opacity: FAINT, "data-out": "" }, g));
  const label = (x, y, text, anchor = "start") => {
    const t = s("text", { class: "lbl", x, y, "text-anchor": anchor }, g);
    t.textContent = text;
    return t;
  };

  /** A part from a signal line to ground, its chip under it. */
  function drop(id, kind, on, x, yLine, at, name) {
    const p = branch(on), mid = (at.y0 + at.y1) / 2;
    if (on) nodeDot(g, x, yLine, true);
    if (kind === "R") {
      wire(`M ${x} ${yLine} L ${x} ${at.y0}`, false, p);
      partPath(id, resistorV(x, at.y0, at.y1, 4), false, p);
      wire(`M ${x} ${at.y1} L ${x} ${at.gnd - 10}`, false, p);
    } else {
      wire(`M ${x} ${yLine} L ${x} ${mid - 5}`, false, p);
      cap(id, capV(p, x, mid));
      wire(`M ${x} ${mid + 5} L ${x} ${at.gnd - 10}`, false, p);
    }
    groundAt(p, x, at.gnd);
    chip(g, id, x, at.chip, name);
  }

  // --- V1: its grid is the input --------------------------------------------------
  s("text", { class: "lbl-term", x: 14, y: Y_V1 - 16 }, g).textContent = "IN";
  s("circle", { cx: 22, cy: Y_V1, r: 5, fill: "none", stroke: "var(--amber)", "stroke-width": 2 }, g);
  wire(`M 27 ${Y_V1} L ${X_V1 - R_V1} ${Y_V1}`, true);
  // The pedal, a box with its light and footswitch: on the wire, or switched off and the wire through it.
  const xPedal = PEDAL.x + PEDAL.w / 2;
  const pedalBox = s("g", { class: "pedal", role: "button", tabindex: "0", "data-pedal": "" }, g), pedalTip = s("title", {}, pedalBox);
  s("rect", { class: "pedal-hit", x: PEDAL.x - 5, y: PEDAL.y - 5, width: PEDAL.w + 10, height: PEDAL.h + 10 }, pedalBox);
  s("rect", { class: "pedal-box", x: PEDAL.x, y: PEDAL.y, width: PEDAL.w, height: PEDAL.h, rx: 3 }, pedalBox);
  s("circle", { class: "pedal-light", cx: xPedal, cy: PEDAL.y + 8, r: 2.8 }, pedalBox);
  s("circle", { class: "pedal-switch", cx: xPedal, cy: PEDAL.y + 29, r: 5 }, pedalBox);
  pedalBox.addEventListener("click", onPedal);
  pedalBox.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPedal(); } });
  const pedalChip = chip(g, PEDAL_CHIP, 50, PEDAL.chip, "PEDAL");
  const tube = s("g", { "data-tube": "V1" }, g);
  s("circle", { class: "part", cx: X_V1, cy: Y_V1, r: R_V1 }, tube);
  s("path", { class: "part signal", d: `M ${X_V1 - 12} ${Y_V1 - 16} L ${X_V1 + 12} ${Y_V1 - 16} M ${X_V1} ${Y_V1 - 16} L ${X_V1} ${Y_V1 - R_V1}`, "data-pin": "plate" }, tube);
  s("path", { class: "part signal", d: `M ${X_V1 - R_V1} ${Y_V1} L ${X_V1 - 15} ${Y_V1}`, "data-pin": "grid" }, tube);
  s("path", { class: "part signal", d: `M ${X_V1 - 13} ${Y_V1} L ${X_V1 + 13} ${Y_V1}`, "stroke-dasharray": "4 3" }, tube);
  s("path", { class: "part", d: `M ${X_V1 - 12} ${Y_V1 + 20} L ${X_V1 - 12} ${Y_V1 + 16} L ${X_V1 + 12} ${Y_V1 + 16} L ${X_V1 + 12} ${Y_V1 + 20} M ${X_V1} ${Y_V1 + 16} L ${X_V1} ${Y_V1 + R_V1}`, "data-pin": "cathode" }, tube);
  label(X_V1 + R_V1 + 10, Y_V1 - 3, "V1");
  label(X_V1 + R_V1 + 10, Y_V1 + 13, "12AX7");
  const plate = label(X_V1 + 10, 238, "");
  plate.classList.add("lbl-reading");
  plate.dataset.note = "plate";

  // Its plate resistor and the cap across it, to the supply.
  wire(`M ${X_V1} ${Y_V1 - R_V1} L ${X_V1} ${Y_S}`, true);
  nodeDot(g, X_V1, Y_S, true);
  wire(`M ${X_V1} ${Y_S} L ${X_V1} 178`);
  partPath("RP", resistorV(X_V1, 178, 118, 4), false, g);
  wire(`M ${X_V1} 118 L ${X_V1} ${Y_RAIL - 8}`).dataset.rail = "B+";
  chip(g, "RP", 50, 150, "RP PLATE");
  chip(g, "BPLUS", X_V1, 60, "V1 B+");
  const cp = branch(branches.plateCap);
  if (branches.plateCap) { nodeDot(g, X_BY, Y_S, true); nodeDot(g, X_V1, Y_RAIL); }
  wire(`M ${X_BY} ${Y_S} L ${X_BY} 153`, false, cp);
  cap("CP", capV(cp, X_BY, 148));
  wire(`M ${X_BY} 143 L ${X_BY} ${Y_RAIL} L ${X_V1} ${Y_RAIL}`, false, cp);
  chip(g, "CP", 246, 150, "CP PLATE CAP");

  // Its cathode.
  wire(`M ${X_V1} ${Y_V1 + R_V1} L ${X_V1} 368`);
  partPath("RK", resistorV(X_V1, 368, 426, 4), false, g);
  wire(`M ${X_V1} 426 L ${X_V1} 436`);
  groundAt(g, X_V1, 446);
  chip(g, "RK", 50, 400, "RK CATHODE");
  const ck = branch(branches.cathodeCap);
  if (branches.cathodeCap) nodeDot(g, X_V1, Y_K);
  wire(`M ${X_V1} ${Y_K} L ${X_BY} ${Y_K} L ${X_BY} 392`, false, ck);
  cap("CK", capV(ck, X_BY, 397));
  wire(`M ${X_BY} 402 L ${X_BY} 436`, false, ck);
  groundAt(ck, X_BY, 446);
  chip(g, "CK", 246, 400, "CK BYPASS");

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
  const arrow = s("path", { class: "wiper", "data-wiper": "gain" }, g), lead = wire("", true);

  // --- The bright branch, from the pot's top to its wiper ------------------------------
  const hasCap = bright === "cap" || bright === "series" || bright === "parallel", hasR = bright === "parallel" || bright === "resistor";
  chip(g, "BR", 876, 32, "BRIGHT");
  let blade = null;
  const rung = branch(hasCap || hasR);
  if (hasCap || hasR) for (const [x, y] of [[BRIGHT.x0, Y_S], [BRIGHT.x1, Y_W]]) nodeDot(g, x, y, true);
  if (hasCap || !hasR) {
    // The cap, its switch, and the series resistor on the way down to the wiper.
    wire(`M ${BRIGHT.x0} ${Y_S} L ${BRIGHT.x0} ${BRIGHT.y} L 740 ${BRIGHT.y}`, false, rung);
    cap("CB", capH(rung, 745, BRIGHT.y, false));
    wire(`M 750 ${BRIGHT.y} L ${BRIGHT.sw0 - 3} ${BRIGHT.y}`, false, rung);
    for (const x of [BRIGHT.sw0, BRIGHT.sw1]) s("circle", { cx: x, cy: BRIGHT.y, r: 2.6, class: "node" }, rung);
    blade = s("path", { class: "part", "data-blade": "bright" }, rung);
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
  drop("RSH", "R", branches.wiperLoad, X_RSH, Y_W, WDROP, "RSH SHUNT");
  drop("CD", "C", branches.dullCap, X_CD, Y_W, WDROP, "CD DULL CAP");
  if (branches.stopper) partPath("RG", resistorH(RG.x0, RG.x1, Y_W, 4), true, g);
  else wire(`M ${RG.x0} ${Y_W} L ${RG.x1} ${Y_W}`, true);
  chip(g, "RG", (RG.x0 + RG.x1) / 2 - 10, 206, "RG STOPPER");
  wire(`M ${RG.x1} ${Y_W} L ${X_OUT - 5} ${Y_W}`, true);
  drop("CM", "C", branches.miller, X_CM, Y_W, WDROP, "CM MILLER");
  s("circle", { cx: X_OUT, cy: Y_W, r: 5, fill: "none", stroke: "var(--amber)", "stroke-width": 2 }, g);
  s("text", { class: "lbl-term", x: W - 2, y: Y_W - 14, "text-anchor": "end" }, g).textContent = "OUT";
  label(W - 2, Y_W - 32, "V2 grid", "end");

  const level = label(322, 448, "");
  level.dataset.note = "level";

  return {
    /**
     * @param {{ gain: number, brightOn: boolean, pedal: { on: boolean, idle: boolean, name: string, tip: string }, levelNote: string, plateNote: string }} view
     *        `gain`: the pot's fraction, ground to wiper. `pedal.idle`: nothing for it to push, so neither it nor its chip answers
     */
    render({ gain, brightOn, pedal, levelNote, plateNote }) {
      pedalBox.toggleAttribute("data-out", !pedal.on);
      pedalBox.setAttribute("aria-pressed", String(pedal.on));
      pedalBox.setAttribute("aria-label", `${pedal.name} in front of V1`);
      for (const e of [pedalBox, pedalChip]) e.setAttribute("aria-disabled", String(pedal.idle));
      if (pedalTip.textContent !== pedal.tip) pedalTip.textContent = pedal.tip;
      const y = POT.y1 - gain * (POT.y1 - POT.y0);
      arrow.setAttribute("d", arrowPath(X_POT + 8, y, true));
      lead.setAttribute("d", `M ${X_POT + 19} ${y} L ${X_WIPER} ${y} L ${X_WIPER} ${Y_W}`);
      if (blade) {
        const on = brightOn && hasCap;
        blade.setAttribute("d", on ? `M ${BRIGHT.sw0} ${BRIGHT.y} L ${BRIGHT.sw1} ${BRIGHT.y}` : `M ${BRIGHT.sw0} ${BRIGHT.y} L ${BRIGHT.sw1 - 4} ${BRIGHT.y - 15}`);
        blade.setAttribute("class", on ? "part signal" : "part");
      }
      if (level.textContent !== levelNote) level.textContent = levelNote;
      if (plate.textContent !== plateNote) plate.textContent = plateNote;
    },
  };
}

/**
 * @param {HTMLElement} host
 * @param {{ onChip: (id: string, chip: SVGGElement) => void, onPedal: () => void, label: string }} o
 */
export function createSchematic(host, { onChip, onPedal, label }) {
  const svg = s("svg", { class: "schematic", viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": label });
  host.prepend(svg);
  host.style.setProperty("--schem-w", String(W));
  const { chip, setChip, map: chips } = createChips(onChip);
  let layoutKey = "", drawing = null;

  return {
    /**
     * @param {Object} view  `draw`'s, with
     * @param {Object} view.layout  what is in the circuit: redrawn only when it changes
     * @param {Object<string, {text: string, modified: boolean, differs: string|false}>} [view.labels]  by chip id
     */
    render(view) {
      const key = JSON.stringify(view.layout);
      if (key !== layoutKey) {
        layoutKey = key;
        svg.replaceChildren();
        chips.clear();
        drawing = draw(s("g", {}, svg), chip, onPedal, view.layout);
      }
      drawing.render(view);
      for (const [id, l] of Object.entries(view.labels ?? {})) setChip(id, l.text, l.modified, l.differs);
    },
    setExpanded(id, on) { chips.get(id)?.grp.setAttribute("aria-expanded", String(on)); },
    chip: (id) => chips.get(id)?.grp ?? null,
  };
}
