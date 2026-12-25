/**
 * What the drawings of a push-pull stage (schematic.js) and of a single-ended amp (schematic-single.js) share: the
 * places of the supply, the power tube and what comes after it, and the pen that draws their parts, keeps their
 * readings and turns their wipers.
 */

import { s, resistorV, resistorH, groundAt, nodeDot, capV, arrowPath } from "../../../src/lab/ui/schematic-svg.js";
import { nameOf } from "../models/parts.js";

export const W = 1340;
export const Y_RAIL = 82, Y_RAIL_CAP = 110, Y_RAIL_GND = 148;
export const X_CPI = 566, X_LEAK = 622, X_STOP = Object.freeze([654, 706]);
export const TUBE = Object.freeze({ x: 790, r: 38, grid: 13 });
export const X_CT = 1072, OT = Object.freeze({ x: 1112, x2: 1156 }), X_TAP = 1192, X_SPK = 1268, X_V1 = 1160;
const X_DIODE = 1262;
export const X_V2 = 752, FEED = Object.freeze({ x0: 640, x1: 704 }), X_NODE_V = 560;
const HOP = 6;

/** A wire along `y` from `x0` to `x1`, over each crossing in `over`. */
export const hopping = (y, x0, x1, over) => `M ${x0} ${y} ${over.map((x) => `L ${x - HOP} ${y} a ${HOP} ${HOP} 0 0 1 ${2 * HOP} 0`).join(" ")} L ${x1} ${y}`;
/** A winding's turns down `x`, bulging to `side` (1 right, −1 left). */
function winding(x, y0, y1, turns, side) {
  const h = (y1 - y0) / turns;
  return `M ${x} ${y0} ${Array.from({ length: turns }, () => `a ${h / 2} ${h / 2} 0 0 ${side > 0 ? 1 : 0} 0 ${h}`).join(" ")}`;
}

/**
 * @param {SVGGElement} g
 * @param {(g: SVGGElement, id: string, x: number, y: number, name: string, describe: string) => SVGGElement} addChip
 * @param {1 | 2} sides  the stage's
 */
export function createPen(g, addChip, sides) {
  const chip = (id, x, y, name) => addChip(g, id, x, y, name, nameOf(id, sides));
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
  const railCap = (x) => { nodeDot(g, x, Y_RAIL); across(x, Y_RAIL, Y_RAIL_GND - 10, Y_RAIL_CAP); groundAt(g, x, Y_RAIL_GND); };
  const terminal = (x, y, color) => s("circle", { cx: x, cy: y, r: 5, fill: "none", stroke: `var(--${color})`, "stroke-width": 2 }, g);

  /** The rail's right end: what comes in, the rectifier, and the wire on to `to`. */
  const rectifier = (to) => {
    text("lbl-term", W - 4, Y_RAIL - 12, "AC", "end");
    terminal(1320, Y_RAIL, "steel");
    wire(`M 1315 ${Y_RAIL} L ${X_DIODE + 9} ${Y_RAIL} M ${X_DIODE - 9} ${Y_RAIL} L ${to} ${Y_RAIL}`);
    part(`M ${X_DIODE + 9} ${Y_RAIL - 9} L ${X_DIODE + 9} ${Y_RAIL + 9} L ${X_DIODE - 9} ${Y_RAIL} Z M ${X_DIODE - 9} ${Y_RAIL - 9} L ${X_DIODE - 9} ${Y_RAIL + 9}`);
    chip("RECT", X_DIODE, 44, "RECTIFIER");
    chip("BPLUS", X_V1, 44, "B+ AT IDLE");
  };
  /** The resistor to the preamp's node, with what goes through it, and that node's cap (`cap` its name) at `x`: clear of the coupling cap under the rail. */
  const preampFeed = (cap, x) => {
    const mid = (FEED.x0 + FEED.x1) / 2;
    part(resistorH(FEED.x0, FEED.x1, Y_RAIL));
    chip("RPI", mid, 44, "DROPPING R");
    reading("feed", mid, Y_RAIL + 22, "middle");
    railCap(x);
    chip("CPN", x + 66, 122, cap);
  };
  /** What the rest of the preamp, which isn't drawn, takes from the rail at `x`. */
  const toPreamp = (id, x) => {
    nodeDot(g, x, Y_RAIL);
    wire(`M ${x} ${Y_RAIL} L ${x} 36 M ${x - 5} 44 L ${x} 36 L ${x + 5} 44`);
    label(x + 13, 44, "REST OF THE PREAMP");
    reading(id, x + 13, 59);
  };
  /** The choke or the resistor from the plates' node to the screens', and that node's cap. `xc` the middle of the choke's two chips. */
  const screenFeed = ({ x0, x1 }, choke, xc = (x0 + x1) / 2) => {
    const mid = (x0 + x1) / 2;
    if (choke) {
      part(`M ${x0} ${Y_RAIL} ${Array.from({ length: 4 }, () => "a 8 8 0 0 1 16 0").join(" ")}`);
      chip("LCH", xc - 37, 44, "CHOKE");
      chip("DCR", xc + 37, 44, "DCR");
    } else {
      part(resistorH(x0, x1, Y_RAIL));
      chip("RSN", mid, 44, "RESISTOR");
    }
    chip("FEED", mid - 5, 122, "SCREEN FEED");
    railCap(X_V2);
    chip("CSN", X_V2 + 66, 122, "SCREEN CAP");
  };

  /** What the front panel turns, by control: each a call with its share of the track. */
  const turns = {};
  const turned = (id, turn) => { (turns[id] ??= []).push(turn); };
  /** A wiper on a track down `x`, pointing `left` from its right side or the other way, and its lead by `path` from where the arrow ends. */
  const wiper = (x, y0, y1, left, path, signal = false) => {
    const arrow = s("path", { class: "wiper" }, g), lead = wire("", signal);
    return (share) => {
      const y = y1 - share * (y1 - y0), side = left ? 1 : -1;
      arrow.setAttribute("d", arrowPath(x + 8 * side, y, left));
      lead.setAttribute("d", `M ${x + 19 * side} ${y} ${path(y)}`);
    };
  };

  /** A triode, its grid's lead to the left (`side` −1) or the right. */
  const triode = (x, y, r, side) => {
    s("circle", { class: "part", cx: x, cy: y, r }, g);
    part(`M ${x - 11} ${y - 14} L ${x + 11} ${y - 14} M ${x} ${y - 14} L ${x} ${y - r}`, true);
    part(`M ${x + side * r} ${y} L ${x + side * 13} ${y}`, side < 0);
    part(`M ${x - 12} ${y} L ${x + 12} ${y}`).setAttribute("stroke-dasharray", "4 3");
    part(`M ${x - 11} ${y + 18} L ${x - 11} ${y + 14} L ${x + 11} ${y + 14} L ${x + 11} ${y + 18} M ${x} ${y + 14} L ${x} ${y + r}`);
  };

  const electrodes = [];
  /** A power tube about `cy`. `up`: 1 upright, −1 its plate at the bottom. */
  const pentode = (cy, up, { suppressor, two = false }) => {
    const { x, r } = TUBE, at = (dy) => cy + up * dy, dashed = (path) => path.setAttribute("stroke-dasharray", "4 4");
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

  /** The transformer from `y0` to `y1`, its supply on a centre tap or not, and the speaker, or the resistor in its place. */
  const output = (y0, y1, centreTap, resistive) => {
    const mid = (y0 + y1) / 2, { x, x2 } = OT, half = resistive ? 28 : 16;
    part(winding(x, y0, y1, 8, 1), true);
    part(`M ${x + 19} ${y0 - 2} L ${x + 19} ${y1 + 2} M ${x + 25} ${y0 - 2} L ${x + 25} ${y1 + 2}`);
    part(winding(x2, y0, y1, 8, -1), true);
    if (centreTap) nodeDot(g, x, mid);
    wire(`M ${x2} ${y0} L ${X_SPK} ${y0} L ${X_SPK} ${mid - half}`, true);
    wire(`M ${x2} ${y1} L ${x2} ${y1 + 12}`);
    groundAt(g, x2, y1 + 22);
    chip("RAA", x + 74, y0 - 77, "OUTPUT TRANSFORMER");
    chip("TAP", x + 114, y0 - 21, "SECONDARY TAP");
    part(resistive ? resistorV(X_SPK, mid - half, mid + half, 4) : `M ${X_SPK - 8} ${mid - 16} L ${X_SPK + 4} ${mid - 16} L ${X_SPK + 4} ${mid + 16} L ${X_SPK - 8} ${mid + 16} Z M ${X_SPK + 4} ${mid - 16} L ${X_SPK + 22} ${mid - 32} L ${X_SPK + 22} ${mid + 32} L ${X_SPK + 4} ${mid + 16}`, true);
    wire(`M ${X_SPK} ${mid + half} L ${X_SPK} ${mid + 40}`);
    groundAt(g, X_SPK, mid + 50);
    chip("LOAD", X_SPK, mid + 97, resistive ? "RESISTIVE LOAD" : "SPEAKER");
  };

  /** The feedback's line down from its tap at `y0` to `y1`, a gap in it with the loop `open`. */
  const fromTap = (y0, y1, open) => {
    if (!open) { wire(`M ${X_TAP} ${y0} L ${X_TAP} ${y1}`); return; }
    const top = y0 + 66, end = top + 32;
    wire(`M ${X_TAP} ${y0} L ${X_TAP} ${top - 5} M ${X_TAP} ${end + 5} L ${X_TAP} ${y1}`);
    for (const y of [top, end]) terminal(X_TAP, y, "steel");
    part(`M ${X_TAP - 3} ${end - 4} L ${X_TAP - 17} ${top + 3}`);
  };

  /** The drawing done, `cy` the power tube's middle: what is over its ratings is listed under it. @returns what moves on it */
  const done = (cy) => {
    const badges = s("g", {}, g);
    let badgesKey = "";
    return {
      /** @param {{ readings: Object<string, string>, wipers: Object<string, number> }} view */
      render({ readings: values, wipers }) {
        for (const [id, t] of Object.entries(readings)) if (t.textContent !== (values[id] ?? "")) t.textContent = values[id] ?? "";
        for (const [id, all] of Object.entries(turns)) for (const turn of all) turn(wipers[id]);
      },
      /** @param {{ electrode: string, level: string, text: string, detail: string }[]} over  the electrodes over a rating, plate first */
      load(over) {
        const key = JSON.stringify(over);
        if (key === badgesKey) return;
        badgesKey = key;
        for (const e of electrodes) e.dataset.level = over.find((o) => o.electrode === e.dataset.electrode)?.level ?? "ok";
        badges.replaceChildren();
        over.forEach(({ level, text: words, detail }, k) => {
          const badge = s("g", { class: "load-badge", "data-level": level }, badges), y = cy + TUBE.r + 8 + 23 * k;
          s("title", {}, badge).textContent = detail;
          s("rect", { x: TUBE.x + 14, y, width: 12 + 6.7 * words.length, height: 20, rx: 3 }, badge);
          s("text", { x: TUBE.x + 20, y: y + 14 }, badge).textContent = words;
        });
      },
    };
  };

  return { g, chip, wire, part, text, label, reading, drop, across, railCap, terminal, rectifier, screenFeed, preampFeed, toPreamp, turned, wiper, triode, pentode, output, fromTap, done };
}
