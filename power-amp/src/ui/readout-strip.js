/**
 * The readouts: what the stage gives, how hard its tubes are run against their ratings, and, for a stage
 * with no drawing yet (schematic.js), the operating point the drawing would show. Then what is run over.
 */

import { LEVELS, ratingFlags, ratingLevel, worstLoad } from "../models/readouts.js";

const mA = (a) => `${(1e3 * a).toFixed(1)} mA`;
const V = (v) => `${Math.round(v)} V`;
const W = (w) => `${w.toFixed(1)} W`;
const share = (x) => `${Math.round(100 * x)} %`;

/** By rating: its bar's name, the same on the drawing, its unit, and the electrode it is for. */
const RATINGS = {
  plateV: ["Plate voltage", "plate V", V, "plate"],
  screenV: ["Screen voltage", "screen V", V, "screen"],
  plateW: ["Plate dissipation", "plate W", W, "plate"],
  screenW: ["Screen dissipation", "screen W", W, "screen"],
  cathodeA: ["Cathode current", "cath. mA", mA, "cathode"],
};
const WHEN = { idle: "at idle", signal: "driven", live: "as it plays" };

/** A bar's right end, percent. */
const BAR_END = 150;
const along = (percent) => `${(100 * Math.min(percent, BAR_END)) / BAR_END}%`;

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "style") e.style.cssText = v; else e.setAttribute(k, v);
  e.append(...children);
  return e;
}

/** Feedback and what the speaker sees, at 1 kHz: a stage with its inverter only. */
export const feedbackText = ({ feedbackDb }) => (feedbackDb ? `${feedbackDb.toFixed(1)} dB` : "None");

/** [label, value, detail] */
function headline({ full, limit, fullW, classAW, allClassA, loop }) {
  return [
    ["Full power", W(fullW), `${(100 * full.distortion).toFixed(1)} % distortion, ${limit === "grid" ? "grids at 0 V" : "its limit"}`],
    ["Class A up to", W(classAW), allClassA ? "all of it" : `${share(classAW / fullW)} of full power`],
    ...(loop ? [["Damping factor", (loop.loadOhm / loop.outputOhm).toFixed(loop.loadOhm < loop.outputOhm ? 2 : 1), `${loop.loadOhm} Ω over ${loop.outputOhm.toFixed(1)} Ω, at 1 kHz`]] : []),
  ];
}

function operatingPoint({ idle, full, loop }) {
  const { a } = idle;
  return [
    ["Idle current", mA(a.plateA), `screen ${mA(a.screenA)}`],
    ["Grid bias", `${idle.gridV.toFixed(1).replace("-", "−")} V`, idle.cathodeV ? `cathode ${idle.cathodeV.toFixed(1)} V` : "fixed"],
    ["Drive for full power", `${full.amp.toFixed(1)} V`, "peak, each grid"],
    ["B+", V(idle.supplyV), `${V(full.supplyV)} at full power`],
    ["Screen node", V(idle.screenNodeV), `${V(full.screenNodeV)} at full power`],
    ...(loop ? [["Feedback", feedbackText(loop), "at 1 kHz"]] : []),
  ];
}

const cells = (list) => list.map(([label, value, detail]) => el("div", {}, el("dt", {}, label), el("dd", {}, value, el("small", {}, detail))));

/** A bar for each rating: idle solid, what the drive adds lighter. */
function bars(loads) {
  return Object.entries(RATINGS).flatMap(([what, [name, , unit]]) => {
    const own = loads.filter((l) => l.what === what);
    if (!own.length) return [];
    const top = own.reduce((a, b) => (b.percent > a.percent ? b : a)), rest = own.find((l) => l !== top && l.percent < top.percent);
    const fill = (l, kind) => el("span", { class: "load-fill", "data-kind": kind, style: `width: ${along(l.percent)}` });
    return [el("li", { "data-level": ratingLevel(top.percent), "data-what": what },
      el("span", { class: "load-name" }, name),
      el("span", { class: "load-bar", "aria-hidden": "true" },
        fill(top, rest ? "top" : "solid"), ...(rest ? [fill(rest, "solid")] : []),
        ...LEVELS.slice(0, -1).map(([, at]) => el("i", { style: `left: ${along(at)}` }))),
      el("span", { class: "load-value" }, `${top.percent} %`),
      el("small", {}, own.every((l) => l.max === top.max) ? `${own.map((l) => `${unit(l.value)} ${WHEN[l.at]}`).join(", ")} · max ${unit(top.max)}`
        : own.map((l) => `${unit(l.value)} of ${unit(l.max)} ${WHEN[l.at]}`).join(", ")))];
  });
}

/** The words for a load over its rating. `asStock`: the amp runs it over with its own parts too. */
function sentence({ what, at, value, max, percent }, asStock) {
  const [name, , unit] = RATINGS[what];
  const text = `${name} ${unit(value)} ${WHEN[at]}: ${percent} % of the ${unit(max)} rating`;
  if (ratingLevel(percent) === "red") return `Well over spec. ${text}.`;
  return `Running over spec. ${text}${asStock ? ", as this amp does stock" : ""}.`;
}

/** What the tubes show on the drawing: each electrode run over a rating, by the one it is furthest over. */
export function electrodesOver(loads) {
  const over = ratingFlags(loads);
  return ["plate", "screen", "cathode"].flatMap((electrode) => {
    const own = over.filter((l) => RATINGS[l.what][3] === electrode);
    if (!own.length) return [];
    const worst = worstLoad(own);
    return [{ electrode, level: ratingLevel(worst.percent), text: `${worst.percent}% ${RATINGS[worst.what][1]}`, detail: own.map((l) => sentence(l)).join(" ") }];
  });
}

/** The bars and the notes under them. @param {object[]} stockLoads  the stock stage's (`ratingLoads`) */
export function renderLoads({ limits, flags }, loads, stockLoads, note) {
  limits.replaceChildren(...bars(loads));
  const items = ratingFlags(loads).map((l) => el("li", { "data-level": ratingLevel(l.percent), "data-flag": `${l.what}-${l.at}` },
    sentence(l, stockLoads.some((o) => o.what === l.what && o.percent > 100 && o.percent >= l.percent))));
  if (note) items.push(el("li", { "data-kind": "note" }, `Transformer DC ${mA(note.side)} a side: over the recommended ${mA(note.dcA)}`));
  flags.replaceChildren(...items);
}

/** @param {boolean} drawn  the operating point is on the drawing */
export function renderReadouts({ output, operating }, read, drawn) {
  output.replaceChildren(...cells(headline(read)));
  operating.hidden = drawn;
  operating.replaceChildren(...(drawn ? [] : cells(operatingPoint(read))));
}
