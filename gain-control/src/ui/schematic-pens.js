/**
 * What the drawings share: their pens, V1 with the pedal in front of it, and the wiper's line to V2's grid.
 *
 * Each drawn part carries its netlist id (`data-el`), each pot's wiper `data-wiper`, each switch's
 * blade `data-blade`, each of V1's leads its pin, V1's supply `data-rail` (AC ground) and what is out
 * of the circuit `data-out`: the browser checks rebuild the drawn nets and compare them with
 * the netlist.
 */

import { s, resistorV, groundAt, nodeDot, capV, arrowPath } from "../../../src/lab/ui/schematic-svg.js";
import { B_PLUS, partName } from "../models/parts.js";

const FAINT = "0.28";
export const W = 1030;

/** The signal, plate to pot, and the wiper's line, to V2's grid. */
export const Y_S = 190, Y_W = 250;
export const X_V1 = 110;
const Y_V1 = 300, R_V1 = 32;
const Y_RAIL = 100;
export const Y_K = 356;               // the cathode's line
const X_BY = 185;                      // the caps across RP and RK
const PEDAL = Object.freeze({ x: 37, y: 280, w: 30, h: 38, chip: 353 });   // on the wire into V1's grid
const WDROP = Object.freeze({ y0: 275, y1: 335, gnd: 355, chip: 407 });    // parts from the wiper's line to ground
const X_OUT = 1016;

/** The chip for which pedal: not a part of the circuit, unlike the rest. */
export const PEDAL_CHIP = "PEDAL";
const MODE_NAMES = Object.freeze({ PK: "Peaker", BR: "Bright", [PEDAL_CHIP]: "Pedal" });

const setText = (e, text) => { if (e.textContent !== text) e.textContent = text; };

/**
 * @param {SVGGElement} g
 * @param {(g: SVGGElement, id: string, x: number, y: number, name: string, describe: string) => SVGGElement} addChip
 * @param {string} topology  the parts go by their names there
 */
export function createPens(g, addChip, topology) {
  /** A chip's name for screen readers. */
  const spoken = (id) => MODE_NAMES[id] ?? (id === B_PLUS ? partName(topology, id) : `${partName(topology, id)} ${id}`);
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

  /** A part from the wiper's line to ground. */
  const wiperDrop = (id, kind, on, x, name) => drop(id, kind, on, x, Y_W, WDROP, name);

  /**
   * A switch between two contacts in line, `x0`, `y0` to `x1`, `y1`, its own wires stopping 3 short of each.
   * @returns {(on: boolean) => void} works its blade
   */
  function contacts(id, [x0, y0, x1, y1], parent = g) {
    for (const [x, y] of [[x0, y0], [x1, y1]]) s("circle", { cx: x, cy: y, r: 2.6, class: "node" }, parent);
    const blade = s("path", { class: "part", "data-blade": id }, parent);
    const open = y0 === y1 ? `L ${x1 - 4} ${y1 - 15}` : `L ${x1 + 15} ${y1 - 4}`;
    return (on) => {
      blade.setAttribute("d", `M ${x0} ${y0} ${on ? `L ${x1} ${y1}` : open}`);
      blade.setAttribute("class", on ? "part signal" : "part");
    };
  }

  return { chip, wire, partPath, cap, branch, label, drop, wiperDrop, contacts };
}

/**
 * The pedal and V1, its grid the input, its plate the line at `Y_S`.
 * @param {SVGGElement} g
 * @param {ReturnType<typeof createPens>} pens
 * @param {() => void} onPedal  the pedal clicked
 * @param {Object} o
 * @param {Object<string, boolean>} o.branches
 * @param {boolean} [o.hasPlateCap]  a place for CP across the plate resistor
 * @param {number} [o.cathodeTo]  where the cathode's line runs on to, for what else hangs there
 */
export function drawV1(g, { chip, wire, partPath, cap, branch, label }, onPedal, { branches, hasPlateCap = false, cathodeTo }) {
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
  if (hasPlateCap) {
    const cp = branch(branches.plateCap);
    if (branches.plateCap) { nodeDot(g, X_BY, Y_S, true); nodeDot(g, X_V1, Y_RAIL); }
    wire(`M ${X_BY} ${Y_S} L ${X_BY} 153`, false, cp);
    cap("CP", capV(cp, X_BY, 148));
    wire(`M ${X_BY} 143 L ${X_BY} ${Y_RAIL} L ${X_V1} ${Y_RAIL}`, false, cp);
    chip(g, "CP", 246, 150, "CP PLATE CAP");
  }

  // Its cathode.
  wire(`M ${X_V1} ${Y_V1 + R_V1} L ${X_V1} 368`);
  partPath("RK", resistorV(X_V1, 368, 426, 4), false, g);
  wire(`M ${X_V1} 426 L ${X_V1} 436`);
  groundAt(g, X_V1, 446);
  chip(g, "RK", 50, 400, "RK CATHODE");
  const ck = branch(branches.cathodeCap), from = cathodeTo ? X_BY : X_V1;
  if (cathodeTo) {
    nodeDot(g, X_V1, Y_K);
    wire(`M ${X_V1} ${Y_K} L ${cathodeTo} ${Y_K}`);
  }
  if (branches.cathodeCap) nodeDot(g, from, Y_K);
  wire(`M ${from} ${Y_K} L ${X_BY} ${Y_K} L ${X_BY} 392`, false, ck);
  cap("CK", capV(ck, X_BY, 397));
  wire(`M ${X_BY} 402 L ${X_BY} 436`, false, ck);
  groundAt(ck, X_BY, 446);
  chip(g, "CK", 246, 400, "CK BYPASS");

  return {
    /** @param {{ on: boolean, idle: boolean, name: string, tip: string }} pedal  @param {string} plateNote */
    render(pedal, plateNote) {
      pedalBox.toggleAttribute("data-out", !pedal.on);
      pedalBox.setAttribute("aria-pressed", String(pedal.on));
      pedalBox.setAttribute("aria-label", `${pedal.name} in front of V1`);
      for (const e of [pedalBox, pedalChip]) e.setAttribute("aria-disabled", String(pedal.idle));
      setText(pedalTip, pedal.tip);
      setText(plate, plateNote);
    },
  };
}

/** The end of the wiper's line, from `x`: V2's grid, the output. */
export function drawOut(g, { wire, label }, x) {
  wire(`M ${x} ${Y_W} L ${X_OUT - 5} ${Y_W}`, true);
  s("circle", { cx: X_OUT, cy: Y_W, r: 5, fill: "none", stroke: "var(--amber)", "stroke-width": 2 }, g);
  s("text", { class: "lbl-term", x: W - 2, y: Y_W - 14, "text-anchor": "end" }, g).textContent = "OUT";
  label(W - 2, Y_W - 32, "V2 grid", "end");
}

/** What 0 dB is, in a corner. @returns {(text: string) => void} */
export function levelNote({ label }, x, y, anchor) {
  const note = label(x, y, "", anchor);
  note.dataset.note = "level";
  return (text) => setText(note, text);
}

/**
 * The gain pot's wiper, from the pot down to its line.
 * @returns {(fraction: number) => void}  moves it: 0 at the pot's lower end
 */
export function gainWiper(g, { wire }, { x, y0, y1, to }) {
  const arrow = s("path", { class: "wiper", "data-wiper": "gain" }, g), lead = wire("", true);
  return (fraction) => {
    const y = y1 - fraction * (y1 - y0);
    arrow.setAttribute("d", arrowPath(x + 8, y, true));
    lead.setAttribute("d", `M ${x + 19} ${y} L ${to} ${y} L ${to} ${Y_W}`);
  };
}
