/**
 * Interactive SVG schematic with clickable value chips and live wiper
 * positions. Each stack topology has its own drawing (TMB here, the
 * Skyliner in schematic-skyliner.js, the Top Boost in schematic-topboost.js,
 * the 5E3 in schematic-5e3.js). A drawing is rebuilt only when its
 * layout changes; knobs and switches only update wipers and blades.
 */

import {
  s, resistorV, resistorH, groundAt, nodeDot, capH, capV, leader, arrowPath, createChips,
} from "../../../src/lab/ui/schematic-svg.js";
import { drawSkyliner } from "./schematic-skyliner.js";
import { drawTopBoost } from "./schematic-topboost.js";
import { drawTweed5e3 } from "./schematic-5e3.js";

const VIEW_H = 510;

const KNOB_COORDS = Object.freeze({
  treble: Object.freeze({ x: 378, y: 176 }),
  bass: Object.freeze({ x: 378, y: 316 }),
  mid: Object.freeze({ x: 378, y: 436 }),
});

/**
 * A topology's drawing, from `draw…(g, chip, layout)`: its view box, its
 * knobs' centres (view-box units), and `render(view)` for wipers and blades.
 * @typedef {{ width: number, height: number, knobs: Object<string, {x: number, y: number}>,
 *   render: (view: Object) => void }} Drawing
 */

/** The TMB stack's pot knobs (also before the first render). */
function tmbKnobs(layout) {
  const xV = layout?.parallelLoad ? 652 : 546;
  const volume = layout?.bright ? { x: xV + 10, y: 328 } : { x: xV + 74, y: 120 };
  return { ...KNOB_COORDS, volume };
}

/**
 * The TMB stack.
 * @param {SVGGElement} g
 * @param {(g: SVGGElement, id: string, x: number, y: number, name: string, describe: string) => SVGGElement} chip
 * @param {{midWiring:"vr"|"pot", output:"load"|"volume", outputLabel?:string,
 *          bright:boolean, parallelLoad:boolean, wiperLoad?:"resistor"|"grid",
 *          miller?:boolean}} next
 * @returns {Drawing}
 */
function drawTmb(g, chip, next) {
  const layout = next;
  const wiring = next.midWiring;
  const refs = {};
  let viewW = 950;
  const wire = (d, signal = false) => s("path", { class: signal ? "wire signal" : "wire", d }, g);
  const wiper = (pot) => s("path", { class: "wiper", "data-wiper": pot }, g);

  function millerBranch(g, x, yTop) {
    nodeDot(g, x, yTop, true);
    s("path", { class: "wire", d: `M ${x} ${yTop} L ${x} ${yTop + 26}` }, g);
    s("circle", { cx: x, cy: yTop + 26, r: 2.6, class: "node" }, g);
    s("circle", { cx: x, cy: yTop + 54, r: 2.6, class: "node" }, g);
    refs.millerBlade = s("path", { class: "part" }, g);
    refs.millerCoords = { x, y0: yTop + 26, y1: yTop + 54 };
    refs.millerGroup = s("g", {}, g);
    s("path", { class: "wire", d: `M ${x} ${yTop + 54} L ${x} ${yTop + 88} M ${x} ${yTop + 100} L ${x} ${yTop + 132}` }, refs.millerGroup);
    capV(refs.millerGroup, x, yTop + 94);
    groundAt(refs.millerGroup, x, yTop + 142);
    chip(g, "ML", x + 56, yTop + 40, "MILLER", "Miller capacitance switch");
    chip(g, "CM", x + 56, yTop + 96, "CM MILLER", "Miller capacitance CM");
  }

  s("text", { class: "lbl-term", x: 14, y: 110 }, g).textContent = "IN";
  s("circle", { cx: 22, cy: 84, r: 5, fill: "none", stroke: "var(--amber)", "stroke-width": 2 }, g);
  wire("M 27 84 L 44 84", true);
  s("path", { class: "part signal", d: resistorH(44, 102, 84) }, g);
  wire("M 102 84 L 300 84", true);
  nodeDot(g, 136, 84, true);
  capH(g, 218, 84, true);
  // Gap in the wire under the cap.
  s("rect", { x: 214, y: 78, width: 8, height: 12, fill: "var(--navy)" }, g);
  chip(g, "RS", 73, 46, "R_SRC", "Source impedance");
  chip(g, "C1", 218, 46, "C1 TREBLE CAP", "Treble capacitor C1");

  wire("M 300 84 L 300 108", true);
  s("path", { class: "part signal", d: resistorV(300, 108, 204) }, g);
  wire("M 300 204 L 300 250");
  refs.trebleArrow = wiper("treble");
  refs.outWire = wire("", true);
  chip(g, "R1", 454, 176, "R1 TREBLE", "Treble pot R1");

  if (next.output === "load") {
    viewW = 824;
    wire("M 334 112 L 796 112", true);
    nodeDot(g, 540, 112, true);
    wire("M 540 112 L 540 144");
    s("path", { class: "part", d: resistorV(540, 144, 204, 5) }, g);
    wire("M 540 204 L 540 224");
    groundAt(g, 540, 234);
    chip(g, "RL", 592, 174, "RL LOAD", "Load resistor RL");
    if (next.miller) millerBranch(g, 670, 112);
    s("text", { class: "lbl-term", x: 772, y: 98 }, g).textContent = "OUT";
    s("circle", { cx: 801, cy: 112, r: 5, fill: "none", stroke: "var(--amber)", "stroke-width": 2 }, g);
  } else {
    const xV = next.parallelLoad ? 652 : 546;
    viewW = next.parallelLoad ? 950 : 846;
    refs.volX = xV;
    wire(`M 334 112 L ${xV} 112 L ${xV} 144`, true);
    if (next.parallelLoad) {
      nodeDot(g, 540, 112, true);
      wire("M 540 112 L 540 144");
      s("path", { class: "part", d: resistorV(540, 144, 204, 5) }, g);
      wire("M 540 204 L 540 222");
      groundAt(g, 540, 232);
      chip(g, "RL2", 590, 174, "RL2 LOAD", "Parallel load RL2");
    }

    s("path", { class: "part signal", d: resistorV(xV, 144, 224, 6) }, g);
    wire(`M ${xV} 224 L ${xV} 242`);
    groundAt(g, xV, 252);
    refs.volArrow = wiper("volume");
    refs.volWire = wire("", true);
    if (next.bright) {
      leader(g, `M ${xV} 266 L ${xV} 282`);
      chip(g, "RV", xV + 92, 328, `RV ${next.outputLabel ?? "VOLUME"}`, `${next.outputLabel ?? "Volume"} pot`);
    } else {
      chip(g, "RV", xV + 162, 120, `RV ${next.outputLabel ?? "VOLUME"}`, `${next.outputLabel ?? "Volume"} pot`);
    }

    wire(`M ${xV + 40} 184 L ${xV + 276} 184`, true);
    nodeDot(g, xV + 40, 184, true);

    if (next.wiperLoad === "resistor") {
      wire(`M ${xV + 132} 184 L ${xV + 132} 252`);
      nodeDot(g, xV + 132, 184, true);
      s("path", { class: "part", d: resistorV(xV + 132, 252, 308, 4) }, g);
      wire(`M ${xV + 132} 308 L ${xV + 132} 326`);
      groundAt(g, xV + 132, 336);
      chip(g, "RW", xV + 72, 280, "RW WIPER LOAD", "Wiper load RW");
      if (next.miller) millerBranch(g, xV + 194, 184);
    } else {
      // The wiper drives the next triode's grid directly; its Miller
      // capacitance, from the wiper to ground, is the only load.
      s("text", { class: "lbl", x: xV + 128, y: 174 }, g).textContent = "grid";
      millerBranch(g, xV + 194, 184);
    }
    s("text", { class: "lbl-term", x: xV + 252, y: 170 }, g).textContent = "OUT";
    s("circle", { cx: xV + 281, cy: 184, r: 5, fill: "none", stroke: "var(--amber)", "stroke-width": 2 }, g);

    if (next.bright) {
      nodeDot(g, xV - 46, 112, true);
      wire(`M ${xV - 46} 112 L ${xV - 46} 74 L ${xV - 11} 74`);
      capH(g, xV - 6, 74, false);
      s("rect", { x: xV - 10, y: 68, width: 8, height: 12, fill: "var(--navy)" }, g);
      wire(`M ${xV - 1} 74 L ${xV + 68} 74`);
      s("circle", { cx: xV + 71, cy: 74, r: 2.6, class: "node" }, g);
      s("circle", { cx: xV + 101, cy: 74, r: 2.6, class: "node" }, g);
      refs.brightX = xV + 71;
      refs.brightBlade = s("path", { class: "part" }, g);
      wire(`M ${xV + 104} 74 L ${xV + 122} 74 L ${xV + 122} 184`);
      nodeDot(g, xV + 122, 184, true);
      chip(g, "CB", xV - 6, 36, "CB BRIGHT CAP", "Bright capacitor CB");
      chip(g, "BR", xV + 102, 36, "BRIGHT SW", "Bright switch");
    }
  }

  wire("M 136 84 L 136 118");
  s("path", { class: "part", d: resistorV(136, 118, 202) }, g);
  wire("M 136 202 L 136 250");
  nodeDot(g, 136, 250);
  chip(g, "R4", 72, 160, "R4 SLOPE", "Slope resistor R4");

  wire("M 136 250 L 300 250");
  capH(g, 218, 250, false);
  s("rect", { x: 214, y: 244, width: 8, height: 12, fill: "var(--navy)" }, g);
  nodeDot(g, 300, 250);
  chip(g, "C2", 218, 212, "C2 BASS CAP", "Bass capacitor C2");

  wire("M 300 250 L 300 274");
  s("path", { class: "part", d: resistorV(300, 274, 350, 5) }, g);
  wire("M 300 350 L 300 378");
  refs.bassArrow = wiper("bass");
  refs.bassTie = wire("");
  nodeDot(g, 300, 378);
  chip(g, "R2", 454, 316, "R2 BASS", "Bass pot R2");

  wire("M 136 250 L 136 314");
  capV(g, 136, 326);
  if (wiring === "vr") {
    wire("M 136 338 L 136 378 L 300 378");
    wire("M 300 378 L 300 396");
    s("path", { class: "part", d: resistorV(300, 396, 458, 4) }, g);
    wire("M 300 458 L 300 478");
    groundAt(g, 300, 488);
    refs.midArrow = wiper("mid");
    refs.midTie = wire("");
  } else {
    wire("M 300 378 L 300 396");
    s("path", { class: "part", d: resistorV(300, 396, 464, 5) }, g);
    wire("M 300 464 L 300 478");
    groundAt(g, 300, 488);
    refs.midArrow = wiper("mid");
    refs.midTie = wire("");
  }
  chip(g, "C3", 72, 326, "C3 MID CAP", "Mid capacitor C3");
  chip(g, "R3", 454, 436, "R3 MID", "Mid pot R3");
  chip(g, "MW", 454, 488, "MID WIRING", "Mid pot wiring");

  /**
   * @param {Object} view
   * @param {boolean} view.brightOn
   * @param {boolean} view.millerOn
   * @param {import('../models/topologies.js').StackParams} view.params
   */
  function render(view) {
    const { t, l, m } = view.params;

    // Treble wiper: t = 1 at the top (towards C1).
    const yT = 204 - t * 96;
    refs.trebleArrow.setAttribute("d", arrowPath(308, yT, true));
    refs.outWire.setAttribute("d", `M 319 ${yT} L 334 ${yT} L 334 112`);

    if (layout.output === "volume") {
      const xV = refs.volX;
      const yV = 224 - view.params.v * 80;
      refs.volArrow.setAttribute("d", arrowPath(xV + 8, yV, true));
      refs.volWire.setAttribute("d", `M ${xV + 19} ${yV} L ${xV + 40} ${yV} L ${xV + 40} 184`);
      if (layout.bright) {
        const bx = refs.brightX;
        refs.brightBlade.setAttribute("d", view.brightOn ? `M ${bx} 74 L ${bx + 30} 74` : `M ${bx} 74 L ${bx + 26} 58`);
        refs.brightBlade.setAttribute("class", view.brightOn ? "part signal" : "part");
      }
    }
    if (refs.millerBlade && refs.millerCoords) {
      const { x, y0, y1 } = refs.millerCoords;
      refs.millerBlade.setAttribute("d", view.millerOn ? `M ${x} ${y0} L ${x} ${y1}` : `M ${x} ${y0} L ${x - 14} ${y1 - 4}`);
      refs.millerBlade.setAttribute("class", view.millerOn ? "part signal" : "part");
    }
    if (refs.millerGroup) refs.millerGroup.setAttribute("opacity", view.millerOn ? "1" : "0.28");

    // Rheostats: the wiper rises with the knob and is tied to the top lug's
    // lead, so the section from the wiper down is in circuit (l·R2, m·R3).
    const yB = 350 - l * 76;
    refs.bassArrow.setAttribute("d", arrowPath(308, yB, true));
    refs.bassTie.setAttribute("d", `M 319 ${yB} L 334 ${yB} L 334 262 L 300 262`);

    if (wiring === "vr") {
      const yM = 458 - m * 62;
      refs.midArrow.setAttribute("d", arrowPath(308, yM, true));
      refs.midTie.setAttribute("d", `M 319 ${yM} L 334 ${yM} L 334 387 L 300 387`);
    } else {
      const yM = 464 - m * 68;
      refs.midArrow.setAttribute("d", arrowPath(292, yM, false));
      refs.midTie.setAttribute("d", `M 136 338 L 136 ${yM} L 281 ${yM}`);
    }
  }

  return { width: viewW, height: VIEW_H, knobs: tmbKnobs(layout), render };
}

const DRAWINGS = Object.freeze({ tmb: drawTmb, skyliner: drawSkyliner, topboost: drawTopBoost, tweed5e3: drawTweed5e3 });

/**
 * @param {HTMLElement} host
 * @param {{ onChip: (partId: string, chip: SVGGElement) => void }} handlers
 */
export function createSchematic(host, { onChip }) {
  const svg = s("svg", {
    class: "schematic",
    viewBox: `0 0 950 ${VIEW_H}`,
    role: "group",
    "aria-label": "Tone stack schematic with editable component values",
  });
  host.prepend(svg);

  let layoutKey = "";
  /** @type {Drawing | null} */
  let drawing = null;
  const { chip, setChip, map: chips } = createChips(onChip);

  function build(layout) {
    layoutKey = JSON.stringify(layout);
    svg.replaceChildren();
    chips.clear();
    const g = s("g", {}, svg);
    drawing = DRAWINGS[layout.topology ?? "tmb"](g, chip, layout);
    svg.setAttribute("viewBox", `0 0 ${drawing.width} ${drawing.height}`);
    host.style.setProperty("--schem-w", String(drawing.width));
  }

  /**
   * @param {Object} view
   * @param {Object} view.layout   structure, with `topology` ("tmb" when absent);
   *        rebuilt only on change. The rest of the view is the drawing's (see
   *        `drawTmb`, `drawSkyliner`)
   * @param {Object} view.labels  chip id → { text, modified, differs }:
   *        `differs`, the other A/B side's name ("A") where it differs, else false
   */
  function render(view) {
    if (JSON.stringify(view.layout) !== layoutKey) build(view.layout);
    drawing.render(view);
    if (view.labels) for (const [id, { text, modified, differs }] of Object.entries(view.labels)) setChip(id, text, modified, differs);
  }

  return {
    render,
    setExpanded(id, expanded) {
      const c = chips.get(id);
      if (c) c.grp.setAttribute("aria-expanded", String(expanded));
    },
    chip(id) { return chips.get(id)?.grp ?? null; },
    /** Normalized (%) overlay coordinates for the pot knobs inside the schematic. */
    knobAnchors() {
      const { knobs, width, height } = drawing ?? { knobs: tmbKnobs(null), width: 950, height: VIEW_H };
      return Object.fromEntries(
        Object.entries(knobs).map(([k, pt]) => [k, { x: (pt.x / width) * 100, y: (pt.y / height) * 100 }]),
      );
    },
  };
}
