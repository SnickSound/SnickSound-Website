/**
 * Interactive SVG schematic of the TMB tone stack with clickable value chips
 * and live wiper positions. Rebuilds only when mid-pot wiring or output
 * topology changes; knob changes only update wiper paths.
 */

const NS = "http://www.w3.org/2000/svg";
const VIEW_H = 510;

const KNOB_COORDS = Object.freeze({
  treble: Object.freeze({ x: 378, y: 176 }),
  bass: Object.freeze({ x: 378, y: 316 }),
  mid: Object.freeze({ x: 378, y: 436 }),
});

function s(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.append(e);
  return e;
}

function resistorV(x, y0, y1, zig = 6, amp = 7) {
  const step = (y1 - y0) / (zig * 2);
  let d = `M ${x} ${y0}`;
  for (let i = 0; i < zig * 2; i++) d += ` L ${x + (i % 2 === 0 ? amp : -amp)} ${y0 + step * (i + 0.5)}`;
  return `${d} L ${x} ${y1}`;
}

function resistorH(x0, x1, y, zig = 5, amp = 7) {
  const step = (x1 - x0) / (zig * 2);
  let d = `M ${x0} ${y}`;
  for (let i = 0; i < zig * 2; i++) d += ` L ${x0 + step * (i + 0.5)} ${y + (i % 2 === 0 ? -amp : amp)}`;
  return `${d} L ${x1} ${y}`;
}

function groundAt(g, x, y) {
  s("path", { class: "gnd", d: `M ${x} ${y - 10} L ${x} ${y} M ${x - 12} ${y} L ${x + 12} ${y} M ${x - 7} ${y + 5} L ${x + 7} ${y + 5} M ${x - 3} ${y + 10} L ${x + 3} ${y + 10}` }, g);
}

function nodeDot(g, x, y, signal = false) {
  s("circle", { class: signal ? "node signal" : "node", cx: x, cy: y, r: 3.6 }, g);
}

function capH(g, cx, y, signal) {
  const cls = signal ? "part signal" : "part";
  s("path", { class: cls, d: `M ${cx - 5} ${y - 13} L ${cx - 5} ${y + 13} M ${cx + 5} ${y - 13} L ${cx + 5} ${y + 13}` }, g);
}

function capV(g, x, cy) {
  s("path", { class: "part", d: `M ${x - 13} ${cy - 5} L ${x + 13} ${cy - 5} M ${x - 13} ${cy + 5} L ${x + 13} ${cy + 5}` }, g);
}

function leader(g, d) {
  s("path", { class: "leader", d }, g);
}

function arrowPath(tipX, y, pointsLeft) {
  const d = pointsLeft ? 1 : -1;
  return `M ${tipX} ${y} L ${tipX + 11 * d} ${y - 6} L ${tipX + 11 * d} ${y + 6} Z`;
}

/**
 * @param {HTMLElement} host
 * @param {{ onChip: (partId: string, chip: SVGGElement) => void }} handlers
 */
export function createSchematic(host, { onChip }) {
  let viewW = 950;
  const svg = s("svg", {
    class: "schematic",
    viewBox: `0 0 ${viewW} ${VIEW_H}`,
    role: "group",
    "aria-label": "Tone stack schematic with editable component values",
  });
  host.prepend(svg);

  let layout = null, layoutKey = "";
  let refs = {};
  const chips = new Map();

  function chip(g, id, x, y, name, describe) {
    const grp = s("g", {
      class: "chip",
      role: "button",
      tabindex: "0",
      "aria-haspopup": "dialog",
      "aria-expanded": "false",
      "data-part": id,
    }, g);
    const nameEl = s("text", { class: "chip-name", x, y: y - 17, "text-anchor": "middle" }, grp);
    nameEl.textContent = name;
    const rect = s("rect", { x: x - 40, y: y - 13, width: 80, height: 24, rx: 3 }, grp);
    const text = s("text", { x: x - 6, y: y + 4, "text-anchor": "middle" }, grp);
    const caret = s("path", { class: "caret", d: `M ${x + 26} ${y - 3} l 8 0 l -4 6 z` }, grp);
    const activate = () => onChip(id, grp);
    grp.addEventListener("click", activate);
    grp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(); }
    });
    chips.set(id, { grp, rect, text, caret, x, y, name, describe });
    return grp;
  }

  function setChip(id, label, modified, differs = false) {
    const c = chips.get(id);
    if (!c) return;
    c.text.textContent = label;
    const w = Math.max(64, label.length * 7.4 + 30);
    c.rect.setAttribute("x", c.x - w / 2);
    c.rect.setAttribute("width", w);
    c.text.setAttribute("x", c.x - 7);
    c.caret.setAttribute("d", `M ${c.x + w / 2 - 15} ${c.y - 3} l 8 0 l -4 6 z`);
    c.grp.dataset.modified = String(modified);
    c.grp.dataset.differs = String(!!differs);
    c.grp.setAttribute("aria-label",
      `${c.describe}: ${label}${modified ? " (modified)" : ""}${differs ? ` (differs from ${differs})` : ""}. Edit`);
  }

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

  /**
   * @param {{midWiring:"vr"|"pot", output:"load"|"volume", outputLabel?:string,
   *          bright:boolean, parallelLoad:boolean, wiperLoad?:"resistor"|"grid",
   *          miller?:boolean}} next
   */
  function build(next) {
    layout = next;
    layoutKey = JSON.stringify(next);
    const wiring = next.midWiring;
    svg.replaceChildren();
    refs = {};
    chips.clear();
    const g = s("g", {}, svg);
    const wire = (d, signal = false) => s("path", { class: signal ? "wire signal" : "wire", d }, g);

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
    refs.trebleArrow = s("path", { class: "wiper" }, g);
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
      refs.volArrow = s("path", { class: "wiper" }, g);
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
    svg.setAttribute("viewBox", `0 0 ${viewW} ${VIEW_H}`);
    host.style.setProperty("--schem-w", String(viewW));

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
    refs.bassArrow = s("path", { class: "wiper" }, g);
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
      refs.midArrow = s("path", { class: "wiper" }, g);
      refs.midTie = wire("");
    } else {
      wire("M 300 378 L 300 396");
      s("path", { class: "part", d: resistorV(300, 396, 464, 5) }, g);
      wire("M 300 464 L 300 478");
      groundAt(g, 300, 488);
      refs.midArrow = s("path", { class: "wiper" }, g);
      refs.midTie = wire("");
    }
    chip(g, "C3", 72, 326, "C3 MID CAP", "Mid capacitor C3");
    chip(g, "R3", 454, 436, "R3 MID", "Mid pot R3");
    chip(g, "MW", 454, 488, "MID WIRING", "Mid pot wiring");
  }

  /**
   * @param {Object} view
   * @param {Object} view.layout   structure (see build); rebuilt only on change
   * @param {boolean} view.brightOn
   * @param {boolean} view.millerOn
   * @param {import('../models/topologies.js').StackParams} view.params
   * @param {Object} view.labels  chip id → { text, modified, differs }:
   *        `differs`, the other A/B side's name ("A") where it differs, else false
   */
  function render(view) {
    if (JSON.stringify(view.layout) !== layoutKey) build(view.layout);
    const wiring = layout.midWiring;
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

    // Bass rheostat: wiper tied to the bottom end (mt).
    const yB = 350 - l * 76;
    refs.bassArrow.setAttribute("d", arrowPath(308, yB, true));
    refs.bassTie.setAttribute("d", `M 319 ${yB} L 334 ${yB} L 334 368 L 300 368`);

    if (wiring === "vr") {
      const yM = 458 - m * 62;
      refs.midArrow.setAttribute("d", arrowPath(308, yM, true));
      refs.midTie.setAttribute("d", `M 319 ${yM} L 334 ${yM} L 334 472 L 300 472`);
    } else {
      const yM = 464 - m * 68;
      refs.midArrow.setAttribute("d", arrowPath(292, yM, false));
      refs.midTie.setAttribute("d", `M 136 338 L 136 ${yM} L 281 ${yM}`);
    }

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
      const xV = layout?.parallelLoad ? 652 : 546;
      const volume = layout?.bright ? { x: xV + 10, y: 328 } : { x: xV + 74, y: 120 };
      const coords = { ...KNOB_COORDS, volume };
      return Object.fromEntries(
        Object.entries(coords).map(([k, pt]) => [k, { x: (pt.x / viewW) * 100, y: (pt.y / VIEW_H) * 100 }]),
      );
    },
  };
}
